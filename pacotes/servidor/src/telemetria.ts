/**
 * Dados de uso para melhorar o hubagentes (D48), com a pessoa escolhendo.
 *
 * - Só existe quando há um destino configurado (o projeto no PostHog: HUBAGENTES_TELEMETRIA_URL
 *   e HUBAGENTES_TELEMETRIA_CHAVE, ou as constantes abaixo). Sem destino, nada é registrado e o
 *   painel não mostra nada; a política de privacidade continua dizendo "não envia".
 * - Com destino, fica desligado até a pessoa ligar. Anônimo: um ID aleatório da instalação.
 * - Sem conteúdo: cada evento tem uma lista fechada de campos, só números, sim/não e categorias.
 *   Nunca pedidos, arquivos, nomes, e-mails, resultados, chaves, caminhos ou endereços.
 * - A fila fica no banco (tabela `telemetria`); o envio sai em lotes, ao abrir e a cada 6 horas.
 *   A tela "O que é enviado" mostra os eventos de verdade, enviados ou não.
 */
import { randomUUID } from "node:crypto";
import { canalDaVersao, VERSAO } from "@hubagentes/nucleo";
import type { Armazem } from "./armazem";
import { lerConfig, mudarConfig } from "./integracoes";

/** O destino (PostHog). Vazio: a coleta não existe neste build. */
export const DESTINO_TELEMETRIA = {
  url: process.env.HUBAGENTES_TELEMETRIA_URL ?? "",
  chave: process.env.HUBAGENTES_TELEMETRIA_CHAVE ?? "",
};

type Valor = string | number | boolean;
type Campo = { tipo: "numero" } | { tipo: "sim_nao" } | { tipo: "opcao"; opcoes: readonly string[] } | { tipo: "versao" };

const TIPOS_DE_IA = ["local", "nuvem", "assinatura"] as const;
const PROVEDORES = ["codex", "claude_code", "claude", "openrouter", "gemini", "groq", "github", "mistral", "ollama", "openai", "antigravity"] as const;

/** Os eventos e os campos de cada um: o que não estiver aqui não sai do computador. */
export const EVENTOS = {
  app_aberto: { sistema: { tipo: "opcao", opcoes: ["windows", "linux", "mac", "outro"] }, desktop: { tipo: "sim_nao" } },
  primeiro_uso: { passo: { tipo: "opcao", opcoes: ["ia", "tavily", "email"] }, resultado: { tipo: "opcao", opcoes: ["conectado", "pulado"] } },
  ia_conectada: { tipo: { tipo: "opcao", opcoes: TIPOS_DE_IA }, provedor: { tipo: "opcao", opcoes: PROVEDORES } },
  execucao: {
    resultado: { tipo: "opcao", opcoes: ["concluida", "cancelada"] },
    nivel: { tipo: "opcao", opcoes: ["individual", "equipe"] },
    etapas: { tipo: "numero" },
    segundos: { tipo: "numero" },
  },
  erro_ia: { tipo: { tipo: "opcao", opcoes: ["chave", "cota", "rede", "modelo", "resposta", "config", "cancelado"] }, provedor: { tipo: "opcao", opcoes: PROVEDORES } },
  ferramenta: { id: { tipo: "opcao", opcoes: ["ler_arquivo", "listar_pasta", "salvar_arquivo", "consultar_dados", "fazer_grafico", "buscar_web", "ler_pagina", "enviar_email", "pedir_ajuda", "outra"] }, ok: { tipo: "sim_nao" } },
  envio: { resultado: { tipo: "opcao", opcoes: ["enviado", "falhou"] }, conta: { tipo: "opcao", opcoes: ["google", "smtp"] } },
} as const satisfies Record<string, Record<string, Campo>>;

export type NomeDoEvento = keyof typeof EVENTOS;

/** Só os campos previstos, com valores do tipo certo. O resto é jogado fora. */
export function limparEvento(nome: string, dados: Record<string, unknown>): { nome: NomeDoEvento; dados: Record<string, Valor> } | undefined {
  const campos = (EVENTOS as Record<string, Record<string, Campo>>)[nome];
  if (!campos) return undefined;
  const limpo: Record<string, Valor> = {};
  for (const [campo, regra] of Object.entries(campos)) {
    const v = dados[campo];
    if (regra.tipo === "numero" && typeof v === "number" && Number.isFinite(v)) limpo[campo] = Math.round(v);
    else if (regra.tipo === "sim_nao" && typeof v === "boolean") limpo[campo] = v;
    else if (regra.tipo === "opcao" && typeof v === "string") limpo[campo] = (regra.opcoes as readonly string[]).includes(v) ? v : "outra";
    else if (regra.tipo === "versao" && typeof v === "string" && /^\d+\.\d+\.\d+(-beta\.\d+)?$/.test(v)) limpo[campo] = v;
  }
  return { nome: nome as NomeDoEvento, dados: limpo };
}

interface ConfigTelemetria {
  ligada: boolean;
  perguntado: boolean;
  id: string;
}

export interface EventoGuardado {
  em: string;
  evento: string;
  dados: Record<string, Valor>;
  enviado: boolean;
}

export interface Telemetria {
  /** Há destino configurado neste build? Sem destino, a coleta não existe. */
  ativa: boolean;
  config(): ConfigTelemetria;
  mudar(m: Partial<Pick<ConfigTelemetria, "ligada" | "perguntado">>): ConfigTelemetria;
  novoId(): ConfigTelemetria;
  registrar(nome: NomeDoEvento | string, dados?: Record<string, unknown>): void;
  /** Os últimos eventos (enviados ou não), para a tela "O que é enviado". */
  ultimos(limite?: number): EventoGuardado[];
  enviar(): Promise<number>;
  parar(): void;
}

export function criarTelemetria(op: { armazem: Armazem; buscar?: typeof fetch; destino?: { url: string; chave: string } }): Telemetria {
  const destino = op.destino ?? DESTINO_TELEMETRIA;
  const ativa = !!destino.url && !!destino.chave;
  const buscar = op.buscar ?? fetch;
  const db = op.armazem.db;

  const config = (): ConfigTelemetria => {
    const c = lerConfig<{ telemetria?: Partial<ConfigTelemetria> }>(op.armazem.pasta).telemetria ?? {};
    if (!c.id) {
      const novo = { ligada: false, perguntado: false, ...c, id: randomUUID() };
      mudarConfig(op.armazem.pasta, { telemetria: novo });
      return novo;
    }
    return { ligada: !!c.ligada, perguntado: !!c.perguntado, id: c.id };
  };

  async function enviar(): Promise<number> {
    const c = config();
    if (!ativa || !c.ligada) return 0;
    const fila = db.prepare("SELECT id, em, evento, dados FROM telemetria WHERE enviado = 0 ORDER BY id LIMIT 500").all() as { id: number; em: string; evento: string; dados: string }[];
    if (!fila.length) return 0;
    const lote = fila.map((e) => ({
      event: e.evento,
      distinct_id: c.id,
      timestamp: e.em,
      properties: { ...JSON.parse(e.dados), versao: VERSAO, canal: canalDaVersao(), $process_person_profile: false },
    }));
    try {
      const r = await buscar(`${destino.url.replace(/\/+$/, "")}/batch/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: destino.chave, batch: lote }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) return 0;
    } catch {
      return 0; // sem internet: fica na fila para a próxima vez
    }
    const marcar = db.prepare("UPDATE telemetria SET enviado = 1 WHERE id = ?");
    for (const e of fila) marcar.run(e.id);
    // Guarda só os 500 mais novos já enviados (para a tela "O que é enviado").
    db.exec("DELETE FROM telemetria WHERE enviado = 1 AND id NOT IN (SELECT id FROM telemetria WHERE enviado = 1 ORDER BY id DESC LIMIT 500)");
    return fila.length;
  }

  const relogio = ativa ? setInterval(() => void enviar(), 6 * 60 * 60_000) : undefined;
  relogio?.unref?.();

  return {
    ativa,
    config,
    mudar(m) {
      const nova = { ...config(), ...m };
      mudarConfig(op.armazem.pasta, { telemetria: nova });
      // Desligou: o que estava na fila não sai mais.
      if (m.ligada === false) db.exec("DELETE FROM telemetria WHERE enviado = 0");
      return nova;
    },
    novoId() {
      const nova = { ...config(), id: randomUUID() };
      mudarConfig(op.armazem.pasta, { telemetria: nova });
      return nova;
    },
    registrar(nome, dados = {}) {
      if (!ativa || !config().ligada) return;
      const limpo = limparEvento(nome, dados);
      if (!limpo) return;
      db.prepare("INSERT INTO telemetria (em, evento, dados, enviado) VALUES (?, ?, ?, 0)").run(new Date().toISOString(), limpo.nome, JSON.stringify(limpo.dados));
    },
    ultimos(limite = 50) {
      return (db.prepare("SELECT em, evento, dados, enviado FROM telemetria ORDER BY id DESC LIMIT ?").all(limite) as { em: string; evento: string; dados: string; enviado: number }[]).map(
        (e) => ({ em: e.em, evento: e.evento, dados: JSON.parse(e.dados) as Record<string, Valor>, enviado: e.enviado === 1 }),
      );
    },
    enviar,
    parar() {
      if (relogio) clearInterval(relogio);
    },
  };
}
