/**
 * D114: as IAs conectadas. O hub não limita a IA: ele conecta, testa, lista os modelos e entrega o
 * motor certo para cada uma (motores.ts). As chaves ficam no cofre do sistema; quem entra no Codex,
 * no Claude Code e no Antigravity é a própria pessoa, no programa dela.
 *
 * D131: as IAs conectadas ficam numa ordem, guardada nas configurações deste computador (banco.ts):
 * a primeira é a principal (a que responde quando o seletor está no Automático) e, se ela falhar, a
 * seguinte assume. Cada uma guarda o seu modelo ("" = o automático dela).
 *
 * O hub também lembra o modelo de verdade que cada IA usou quando ninguém escolheu (o Claude Code
 * diz "claude-sonnet-5-5", o Codex marca o padrão na lista dele), para a tela mostrar o nome do
 * modelo em vez de "padrão".
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  type Buscar,
  ErroMotor,
  type Ferramenta,
  listarModelos,
  MODELOS_CLAUDE,
  MODELOS_CLAUDE_CODE,
  type ModeloIa,
  ORDEM_PROVEDORES,
  PROVEDORES,
  type Provedor,
  type ResultadoTeste,
  testarIa,
  adaptadorDaIa,
} from "@hubagentes/nucleo";
import { z } from "zod";
import { comandoDoAcp, testarAcp } from "./acp";
import type { AntigravityDoHub, DeteccaoAntigravity } from "./antigravity";
import type { Banco } from "./banco";
import type { ClaudeCodeDoHub, ContaClaudeCode } from "./claude-code";
import type { ClisDoHub, EstadoDoCli } from "./clis";
import type { CodexDoHub, ContaCodex } from "./codex";
import type { Cofre, ConexaoIa } from "./cofre";
import type { Gateway } from "./gateway";
import { comandoDoGrok, type CriarClaude, LOGIN_DO_GROK, type MotorDeExecucao, motorAcp, motorAntigravity, motorClaude, motorClaudeCode, motorCodex, motorDeChat, motorGrok } from "./motores";
import { criarBaixador, detectarOllama, type EstadoOllama } from "./ollama";

export interface IaEscolhidaNoHub {
  provedor: Provedor;
  modelo: string;
}

export interface EstadoDasIas {
  /** As conexões, na ordem em que as IAs assumem (D131). */
  conexoes: ConexaoIa[];
  /** A IA principal (a da conversa quando nada foi escolhido): a primeira da ordem. */
  principal?: IaEscolhidaNoHub | undefined;
  /** D131: as conectadas, na ordem em que assumem, cada uma com o seu modelo. */
  ordem: IaEscolhidaNoHub[];
  /** D131: o modelo que cada IA usou de verdade, por "<ia>:<o que foi pedido>" ("codex:padrão"). */
  reais: Record<string, string>;
}

export interface ResultadoConexao {
  conexao: ConexaoIa;
  teste: ResultadoTeste;
  /** Virou a IA principal (não havia outra). */
  principal: boolean;
}

export interface Deteccao {
  codex: { instalado: boolean; versao?: string | undefined; conta?: ContaCodex | undefined };
  claudeCode: { instalado: boolean; versao?: string | undefined; conta?: ContaClaudeCode | undefined };
  ollama: EstadoOllama;
  antigravity?: DeteccaoAntigravity | undefined;
  /** As IAs de terminal (onde estão, as outras cópias, se a pessoa já entrou). */
  clis?: (EstadoDoCli & { logado?: boolean | undefined })[] | undefined;
}

export interface OpcoesIas {
  banco: Banco;
  cofre: Cofre;
  buscar?: Buscar | undefined;
  /** O comando do Ollama (para saber se está instalado); os testes trocam. */
  comandoOllama?: string[] | undefined;
  codex?: CodexDoHub | undefined;
  claudeCode?: ClaudeCodeDoHub | undefined;
  antigravity?: AntigravityDoHub | undefined;
  clis?: ClisDoHub | undefined;
  gateway?: Gateway | undefined;
  criarClaude?: CriarClaude | undefined;
  /** Chamado quando uma conexão muda (o hub avisa o painel). */
  aoMudar?: (() => void) | undefined;
}

export interface IasDoHub {
  estado(): EstadoDasIas;
  /** As IAs conectadas, na ordem do hub. */
  conectadas(): Provedor[];
  chaveDe(provedor: Provedor): string | undefined;
  motorDe(provedor: Provedor): MotorDeExecucao;
  /** O modelo de uma IA quando ninguém escolheu ("padrão" nas de terminal; o recomendado nas outras). */
  modeloPadrao(provedor: Provedor): Promise<string>;
  principal(): IaEscolhidaNoHub | undefined;
  /** D131: as conectadas, na ordem em que assumem (a primeira é a principal). */
  fila(): IaEscolhidaNoHub[];
  /** D131: leva a IA para o topo da ordem (o modelo vazio mantém o que ela já tinha). */
  definirPrincipal(ia: IaEscolhidaNoHub | undefined): void;
  /** D131: o modelo de uma IA da ordem ("" = o automático dela). */
  definirModelo(provedor: Provedor, modelo: string): void;
  /** D131: o modelo que a IA usou de verdade quando o pedido foi `pedido` ("" ou "padrão": ninguém escolheu). */
  lembrarModelo(provedor: Provedor, pedido: string, usado: string | undefined): void;
  conectar(provedor: Provedor, chave: string, modelo?: string): Promise<ResultadoConexao>;
  desconectar(provedor: Provedor): void;
  testar(provedor: Provedor, modelo?: string): Promise<ResultadoTeste>;
  modelos(provedor: Provedor): Promise<ModeloIa[]>;
  detectar(): Promise<Deteccao>;
  entrarNoCodex(): Promise<{ authUrl: string }>;
  /** Baixa um modelo no Ollama do computador; o progresso vem em `ollama.progresso()`. */
  ollama: ReturnType<typeof criarBaixador>;
  /** Uma pasta do hub onde as IAs de terminal testam e respondem sem pasta escolhida. */
  pastaVazia(): string;
}

/** As IAs de terminal: o modelo "padrão" é o do plano da pessoa. */
const DE_TERMINAL = new Set<Provedor>(["codex", "claude_code", "antigravity", "grok", "acp"]);

export function criarIas(op: OpcoesIas): IasDoHub {
  const buscar = op.buscar ?? fetch;
  const avisar = () => op.aoMudar?.();
  const chaveDe = (p: Provedor) => op.cofre.chave(p);
  const baixador = criarBaixador({ buscar, aoMudar: avisar });

  const pastaVazia = () => {
    const p = join(op.banco.pasta, "vazia");
    mkdirSync(p, { recursive: true });
    return p;
  };

  /** Listas de modelos por IA, guardadas por uma hora. */
  const listas = new Map<Provedor, { quando: number; modelos: Promise<ModeloIa[]> }>();
  const listaDe = (provedor: Provedor): Promise<ModeloIa[]> => {
    const guardada = listas.get(provedor);
    if (guardada && Date.now() - guardada.quando < 60 * 60_000) return guardada.modelos;
    const modelos = listarModelos(provedor, chaveDe(provedor), buscar);
    modelos.catch(() => listas.delete(provedor));
    listas.set(provedor, { quando: Date.now(), modelos });
    return modelos;
  };

  function motorDe(provedor: Provedor): MotorDeExecucao {
    // D133: o Grok Build fala o ACP, com o programa que o hub achou ou instalou.
    if (provedor === "grok") return motorGrok(() => op.clis?.comando("grok") ?? ["grok"], op.gateway, pastaVazia);
    switch (adaptadorDaIa(provedor)) {
      case "claude":
        return motorClaude(op.criarClaude);
      case "codex":
        return motorCodex(op.codex);
      case "claude_code":
        return motorClaudeCode(op.claudeCode, op.gateway);
      case "antigravity":
        return motorAntigravity(op.antigravity, op.gateway);
      case "acp":
        return motorAcp(op.gateway, pastaVazia);
      default:
        return motorDeChat;
    }
  }

  // ───────────── D131: a ordem em que as IAs assumem ─────────────

  const conectada = (p: Provedor) => chaveDe(p) !== undefined;
  const valida = (x: unknown): x is IaEscolhidaNoHub =>
    !!x && typeof x === "object" && typeof (x as IaEscolhidaNoHub).provedor === "string" && (x as IaEscolhidaNoHub).provedor in PROVEDORES;

  /**
   * A ordem guardada, e depois as IAs que nunca entraram nela (na ordem do hub). Antes da D131 só
   * havia a principal: ela vem primeiro.
   */
  function ordem(): IaEscolhidaNoHub[] {
    const guardada = op.banco.config<unknown[]>("ias_ordem");
    const lista: IaEscolhidaNoHub[] = [];
    const por = (x: IaEscolhidaNoHub) => {
      if (!lista.some((l) => l.provedor === x.provedor)) lista.push({ provedor: x.provedor, modelo: typeof x.modelo === "string" ? x.modelo : "" });
    };
    if (Array.isArray(guardada)) {
      for (const x of guardada) if (valida(x)) por(x);
    } else {
      const antiga = op.banco.config<unknown>("ia_principal");
      if (valida(antiga)) por(antiga);
    }
    for (const p of ORDEM_PROVEDORES) por({ provedor: p, modelo: "" });
    return lista;
  }
  /** Guarda só as conectadas, na ordem (as outras voltam para o fim quando conectarem de novo). */
  const gravarOrdem = (lista: IaEscolhidaNoHub[]) => op.banco.gravarConfig("ias_ordem", lista.filter((x) => conectada(x.provedor)));
  const fila = () => ordem().filter((x) => conectada(x.provedor));

  function principal(): IaEscolhidaNoHub | undefined {
    return fila()[0];
  }

  /**
   * Uma IA acabou de conectar: entra no fim da ordem (sem outra conectada, vira a principal).
   * Devolve se virou a principal.
   */
  function entrarNaOrdem(provedor: Provedor, modelo: string): boolean {
    const outras = fila().filter((x) => x.provedor !== provedor);
    gravarOrdem([...outras, { provedor, modelo }]);
    return outras.length === 0;
  }

  // ───────────── D131: o modelo de verdade ─────────────

  /** Os nomes que não são modelo (o motor diz quem respondeu quando não sabe o modelo). */
  const NAO_E_MODELO = new Set(["", "padrão", "auto", "Codex", "Claude Code", "Antigravity", "Grok Build"]);
  const reais = (): Record<string, string> => {
    const r = op.banco.config<unknown>("ias_modelos_reais");
    return r && typeof r === "object" ? (r as Record<string, string>) : {};
  };
  function lembrarModelo(provedor: Provedor, pedido: string, usado: string | undefined) {
    const real = (usado ?? "").trim();
    if (NAO_E_MODELO.has(real) || real.length > 120 || provedor === "acp") return;
    const chave = `${provedor}:${!pedido || pedido === "auto" ? "padrão" : pedido}`;
    const atuais = reais();
    if (atuais[chave] === real) return;
    op.banco.gravarConfig("ias_modelos_reais", { ...atuais, [chave]: real });
    avisar();
  }

  async function testarClaude(chave: string, modelo = MODELOS_CLAUDE[0]!.id): Promise<ResultadoTeste> {
    const inicio = Date.now();
    let pedacos = 0;
    let usou = false;
    const eco: Ferramenta = { id: "eco", nome: "Eco", descricao: "Devolve o texto recebido (teste de conexão).", acesso: "ler", entrada: z.object({ texto: z.string() }) };
    const r = await motorClaude(op.criarClaude).rodar({
      provedor: "claude",
      chave,
      modelo,
      instrucoes: 'Você testa uma conexão. Chame a ferramenta eco uma vez com o texto "ok"; depois responda apenas com a palavra: pronto',
      pedido: "Responda apenas com a palavra: pronto",
      ferramentas: [eco],
      executar: async () => {
        usou = true;
        return "ok";
      },
      sinal: AbortSignal.timeout(90_000),
      aoEvento: (ev) => {
        if (ev.tipo === "texto") pedacos++;
      },
    });
    return { modelo, respondeu: r.modelo, ms: Date.now() - inicio, totalModelos: MODELOS_CLAUDE.length, ferramentas: usou, streaming: pedacos > 0 };
  }

  async function testarClaudeCode(modelo?: string): Promise<ResultadoTeste> {
    if (!op.claudeCode) throw new ErroMotor("config", "O Claude Code não está disponível neste hub.");
    const ajuda = { texto: "Em IAs, no Claude Code, clique em Entrar no navegador. Depois clique em Verificar.", link: PROVEDORES.claude_code.criarChave, rotulo: PROVEDORES.claude_code.rotuloCriar };
    const { instalado } = await op.claudeCode.detectar();
    if (!instalado) throw new ErroMotor("config", "O Claude Code não está instalado neste computador.", undefined, ajuda);
    const conta = await op.claudeCode.conta();
    if (!conta.logado) throw new ErroMotor("chave", "O Claude Code está instalado, mas ninguém entrou nele.", undefined, ajuda);
    let pedacos = 0;
    const r = await op.claudeCode.rodar({
      instrucoes: "Você testa uma conexão.",
      pedido: "Responda apenas com a palavra: pronto",
      cwd: pastaVazia(),
      modelo,
      sinal: AbortSignal.timeout(120_000),
      aoTexto: () => pedacos++,
      semSessao: true,
    });
    lembrarModelo("claude_code", modelo ?? "", r.modelo);
    return { modelo: modelo ?? "padrão", respondeu: r.modelo ?? "Claude Code", ms: r.ms, totalModelos: MODELOS_CLAUDE_CODE.length, ferramentas: !!op.gateway, streaming: pedacos > 0 };
  }

  async function testarAntigravity(modelo?: string): Promise<ResultadoTeste> {
    if (!op.antigravity) throw new ErroMotor("config", "O Antigravity não está disponível neste hub.");
    const d = await op.antigravity.detectar();
    if (!d.instalado) throw new ErroMotor("config", "O Antigravity (agy) não está instalado neste computador.", undefined, { texto: "Em IAs, no Antigravity, clique em Instalar." });
    if (!d.logado) throw new ErroMotor("chave", "O Antigravity está instalado, mas ninguém entrou nele.", undefined, { texto: "Em IAs, no Antigravity, clique em Entrar no navegador." });
    let pedacos = 0;
    const r = await op.antigravity.rodar({
      instrucoes: "Você testa uma conexão.",
      pedido: "Responda apenas com a palavra: pronto",
      modelo,
      sinal: AbortSignal.timeout(120_000),
      aoTexto: () => pedacos++,
    });
    lembrarModelo("antigravity", modelo ?? "", r.modelo);
    return { modelo: modelo ?? "padrão", respondeu: r.modelo, ms: r.ms, totalModelos: 1, ferramentas: !!op.gateway, streaming: pedacos > 0 };
  }

  /** Abre o agente pelo comando, confere a versão do protocolo e abre uma sessão (sem gastar pedido). */
  async function testarAgenteAcp(chave: string): Promise<ResultadoTeste> {
    const comando = comandoDoAcp(chave);
    if (!comando.length) throw new ErroMotor("chave", "Escreva o comando que abre o agente no modo ACP.");
    const inicio = Date.now();
    const t = await testarAcp(comando, pastaVazia());
    return { modelo: "padrão", respondeu: t.agente, ms: Date.now() - inicio, totalModelos: 1, ferramentas: t.ferramentasDoHub && !!op.gateway, streaming: true };
  }

  /** D133: os modelos do Grok Build (das configOptions da sessão), guardados por uma hora. */
  let doGrok: { quando: number; modelos: Promise<ModeloIa[]> } | undefined;

  /**
   * D133: o Grok Build instalado e com login: abre uma sessão ACP sem mandar pedido (não gasta a
   * cota da pessoa), lê o modelo e a lista de modelos.
   */
  async function abrirGrok(modelo?: string): Promise<{ agente: string; modelo?: string | undefined; modelos: ModeloIa[]; ferramentas: boolean }> {
    if (!op.clis) throw new ErroMotor("config", "O Grok Build não está disponível neste hub.");
    const logado = await op.clis.logado("grok");
    if (logado === undefined) throw new ErroMotor("config", "O Grok Build não está instalado neste computador.", undefined, { texto: "Em IAs, no Grok Build, clique em Instalar." });
    if (!logado) throw new ErroMotor("chave", "O Grok Build está instalado, mas ninguém entrou nele.", undefined, { texto: "Em IAs, no Grok Build, clique em Entrar no navegador." });
    const t = await testarAcp(comandoDoGrok(op.clis.comando("grok"), modelo ?? ""), pastaVazia(), LOGIN_DO_GROK);
    const modelos = (t.modelos ?? []).map((m) => ({ id: m.id, nome: m.nome }));
    if (modelos.length) doGrok = { quando: Date.now(), modelos: Promise.resolve(modelos) };
    lembrarModelo("grok", modelo ?? "", t.modelo);
    return { agente: t.agente, modelo: t.modelo, modelos, ferramentas: t.ferramentasDoHub };
  }

  async function testarGrok(modelo?: string): Promise<ResultadoTeste> {
    const inicio = Date.now();
    const t = await abrirGrok(modelo);
    return { modelo: modelo ?? "padrão", respondeu: t.modelo ?? "Grok Build", ms: Date.now() - inicio, totalModelos: Math.max(1, t.modelos.length), ferramentas: t.ferramentas && !!op.gateway, streaming: true };
  }

  const modelosDoGrok = (): Promise<ModeloIa[]> => {
    if (doGrok && Date.now() - doGrok.quando < 60 * 60_000) return doGrok.modelos;
    const modelos = abrirGrok().then((t) => t.modelos);
    const guardado = { quando: Date.now(), modelos };
    doGrok = guardado;
    // Sem lista (ou sem login), procura de novo na próxima vez.
    modelos.then(
      (l) => {
        if (!l.length && doGrok === guardado) doGrok = undefined;
      },
      () => {
        if (doGrok === guardado) doGrok = undefined;
      },
    );
    return modelos;
  };

  async function testarCodex(): Promise<ResultadoTeste> {
    if (!op.codex) throw new ErroMotor("config", "O Codex não está disponível neste hub.");
    const r = await op.codex.rodar({ instrucoes: "Você testa uma conexão.", pedido: "Responda apenas com a palavra: pronto", cwd: pastaVazia(), perguntar: async () => false });
    return { modelo: "padrão", respondeu: "Codex", ms: r.ms, totalModelos: 1, ferramentas: true, streaming: true };
  }

  const conectou = (provedor: Provedor) => {
    entrarNaOrdem(provedor, "");
    avisar();
  };

  return {
    estado: () => {
      const f = fila();
      const posicao = new Map(f.map((x, i) => [x.provedor, i]));
      const conexoes = [...op.cofre.conexoes()].sort((a, b) => (posicao.get(a.provedor) ?? 99) - (posicao.get(b.provedor) ?? 99));
      return { conexoes, principal: f[0], ordem: f, reais: reais() };
    },
    conectadas: () => fila().map((x) => x.provedor),
    fila,
    chaveDe,
    motorDe,
    principal,
    pastaVazia,
    lembrarModelo,

    async modeloPadrao(provedor) {
      if (DE_TERMINAL.has(provedor)) return "padrão";
      if (provedor === "claude") return MODELOS_CLAUDE[0]!.id;
      const extra = PROVEDORES[provedor].modeloExtra?.id;
      if (extra) return extra;
      return (await listaDe(provedor).catch(() => []))[0]?.id ?? "";
    },

    definirPrincipal(ia) {
      if (!ia) return;
      const atual = ordem();
      const antes = atual.find((x) => x.provedor === ia.provedor);
      gravarOrdem([{ provedor: ia.provedor, modelo: ia.modelo || antes?.modelo || "" }, ...atual.filter((x) => x.provedor !== ia.provedor)]);
      avisar();
    },

    definirModelo(provedor, modelo) {
      gravarOrdem(ordem().map((x) => (x.provedor === provedor ? { provedor, modelo: modelo === "auto" || modelo === "padrão" ? "" : modelo } : x)));
      avisar();
    },

    async conectar(provedor, chave, modelo) {
      const limpa = chave.trim();
      const conecta = PROVEDORES[provedor].conecta;
      if (!limpa && (conecta === "chave" || conecta === "oauth")) throw new ErroMotor("chave", "Cole a chave antes de conectar.");
      const teste =
        provedor === "claude"
          ? await testarClaude(limpa, modelo)
          : provedor === "claude_code"
            ? await testarClaudeCode(modelo)
            : provedor === "antigravity"
              ? await testarAntigravity(modelo)
              : provedor === "grok"
                ? await testarGrok(modelo)
                : provedor === "acp"
                ? await testarAgenteAcp(limpa)
                : await testarIa(provedor, limpa, { buscar, completo: true, ...(modelo ? { modelo } : {}) });
      // Do agente ACP, o comando em partes (lido do mesmo jeito em cada etapa).
      const conexao = op.cofre.guardar(provedor, provedor === "acp" ? JSON.stringify(comandoDoAcp(limpa)) : limpa);
      listas.delete(provedor);
      // D131: entra no fim da ordem, com o modelo automático (o teste mostra qual é).
      const virou = entrarNaOrdem(provedor, "");
      lembrarModelo(provedor, "", DE_TERMINAL.has(provedor) ? teste.respondeu : teste.modelo);
      avisar();
      return { conexao, teste, principal: virou };
    },

    desconectar(provedor) {
      op.cofre.apagar(provedor);
      listas.delete(provedor);
      if (provedor === "codex") void op.codex?.sair().catch(() => undefined);
      if (provedor === "grok") doGrok = undefined;
      avisar();
    },

    async testar(provedor, modelo) {
      const chave = chaveDe(provedor);
      if (chave === undefined) throw new ErroMotor("chave", `${PROVEDORES[provedor].nome} não está conectado.`);
      if (provedor === "codex") return testarCodex();
      if (provedor === "claude") return testarClaude(chave, modelo);
      if (provedor === "claude_code") return testarClaudeCode(modelo);
      if (provedor === "antigravity") return testarAntigravity(modelo);
      if (provedor === "grok") return testarGrok(modelo);
      if (provedor === "acp") return testarAgenteAcp(chave);
      return testarIa(provedor, chave, { buscar, completo: true, ...(modelo ? { modelo } : {}) });
    },

    async modelos(provedor) {
      // Os do Codex vêm do próprio Codex (model/list). Sem resposta, só o do plano.
      if (provedor === "codex" && op.codex) {
        const lista = await op.codex.modelos().catch(() => []);
        // D131: o Codex marca o modelo padrão do plano: é ele que roda no "Automático".
        const padrao = lista.find((m) => m.padrao);
        if (padrao) lembrarModelo("codex", "", padrao.id);
        return [{ id: "padrão", nome: "Modelo do seu plano", recomendado: true }, ...lista.map((m) => ({ id: m.id, nome: m.nome }))];
      }
      if (provedor === "antigravity" && op.antigravity) {
        const lista = await op.antigravity.modelos().catch(() => []);
        return [{ id: "padrão", nome: "Modelo padrão do Antigravity", recomendado: true }, ...lista.map((m) => ({ id: m.id, nome: m.nome }))];
      }
      if (provedor === "grok") {
        const lista = await modelosDoGrok().catch(() => []);
        return [{ id: "padrão", nome: "Modelo padrão do Grok Build", recomendado: true }, ...lista.filter((m) => m.id !== "padrão")];
      }
      if (provedor === "acp") return [{ id: "padrão", nome: "O modelo do agente", recomendado: true }];
      return listaDe(provedor);
    },

    async detectar() {
      const clis = op.clis ? await op.clis.procurarTodos().catch(() => undefined) : undefined;
      const [codex, ollama, claudeCode, antigravity] = await Promise.all([
        op.codex?.detectar().catch(() => ({ instalado: false as const })) ?? Promise.resolve({ instalado: false as const }),
        detectarOllama({ buscar, ...(op.comandoOllama ? { comando: op.comandoOllama } : {}) }),
        op.claudeCode?.detectar().catch(() => ({ instalado: false as const })) ?? Promise.resolve({ instalado: false as const }),
        op.antigravity?.detectar().catch(() => undefined) ?? Promise.resolve(undefined),
      ]);
      const deteccao: Deteccao = { codex, ollama, claudeCode, antigravity };
      // O Claude Code instalado e logado pela pessoa conta como conectado (o login é dele).
      if (claudeCode.instalado && op.claudeCode) {
        const conta = await op.claudeCode.conta().catch(() => undefined);
        deteccao.claudeCode.conta = conta;
        if (conta?.logado && chaveDe("claude_code") === undefined) {
          op.cofre.guardar("claude_code", "");
          conectou("claude_code");
        }
        if (conta && !conta.logado && chaveDe("claude_code") !== undefined) {
          op.cofre.apagar("claude_code");
          avisar();
        }
      }
      if (codex.instalado && op.codex) {
        const conta = await op.codex.conta().catch(() => undefined);
        deteccao.codex.conta = conta;
        if (conta?.tipo && chaveDe("codex") === undefined) {
          op.cofre.guardar("codex", "");
          conectou("codex");
        }
      }
      if (antigravity?.instalado && antigravity.logado !== undefined) {
        if (antigravity.logado && chaveDe("antigravity") === undefined) {
          op.cofre.guardar("antigravity", "");
          conectou("antigravity");
        }
        if (!antigravity.logado && chaveDe("antigravity") !== undefined) {
          op.cofre.apagar("antigravity");
          avisar();
        }
      }
      // D133: o Grok Build instalado e com login conta como conectado (o login é dele).
      let grokLogado: boolean | undefined;
      if (op.clis && clis?.find((c) => c.cli === "grok")?.caminho) {
        grokLogado = await op.clis.logado("grok").catch(() => undefined);
        if (grokLogado && chaveDe("grok") === undefined) {
          op.cofre.guardar("grok", "");
          conectou("grok");
        }
        if (grokLogado === false && chaveDe("grok") !== undefined) {
          op.cofre.apagar("grok");
          doGrok = undefined;
          avisar();
        }
      }
      if (clis) {
        const logadoEm: Record<string, boolean | undefined> = {
          codex: deteccao.codex.conta ? !!deteccao.codex.conta.tipo : undefined,
          claude_code: deteccao.claudeCode.conta?.logado,
          antigravity: antigravity?.logado,
          grok: grokLogado,
        };
        deteccao.clis = clis.map((c) => ({ ...c, logado: logadoEm[c.cli] }));
      }
      return deteccao;
    },

    ollama: baixador,

    async entrarNoCodex() {
      if (!op.codex) throw new ErroMotor("config", "O Codex não está disponível neste hub.");
      const { instalado } = await op.codex.detectar();
      if (!instalado) {
        throw new ErroMotor("config", "O Codex não está instalado.", undefined, {
          texto: "Em IAs, clique em Instalar no Codex: o hub baixa o instalador oficial. Depois, clique em Entrar no navegador.",
          link: PROVEDORES.codex.criarChave,
          rotulo: PROVEDORES.codex.rotuloCriar,
        });
      }
      return op.codex.entrar((ok) => {
        if (!ok) return avisar();
        op.cofre.guardar("codex", "");
        conectou("codex");
      });
    },
  };
}
