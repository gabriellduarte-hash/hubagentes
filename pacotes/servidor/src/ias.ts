/**
 * D114: as IAs conectadas. O hub não limita a IA: ele conecta, testa, lista os modelos e entrega o
 * motor certo para cada uma (motores.ts). As chaves ficam no cofre do sistema; quem entra no Codex,
 * no Claude Code e no Antigravity é a própria pessoa, no programa dela.
 *
 * A IA principal (a que responde a conversa quando nada foi escolhido) fica nas configurações
 * deste computador (banco.ts), não mais no caderno.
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
import { type CriarClaude, type MotorDeExecucao, motorAcp, motorAntigravity, motorClaude, motorClaudeCode, motorCodex, motorDeChat } from "./motores";
import { criarBaixador, detectarOllama, type EstadoOllama } from "./ollama";

export interface IaEscolhidaNoHub {
  provedor: Provedor;
  modelo: string;
}

export interface EstadoDasIas {
  conexoes: ConexaoIa[];
  /** A IA principal (a da conversa quando nada foi escolhido). */
  principal?: IaEscolhidaNoHub | undefined;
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
  definirPrincipal(ia: IaEscolhidaNoHub | undefined): void;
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
const DE_TERMINAL = new Set<Provedor>(["codex", "claude_code", "antigravity", "acp"]);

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

  const principalGuardada = () => op.banco.config<IaEscolhidaNoHub>("ia_principal");

  function principal(): IaEscolhidaNoHub | undefined {
    const guardada = principalGuardada();
    if (guardada && chaveDe(guardada.provedor) !== undefined) return guardada;
    const primeira = ORDEM_PROVEDORES.find((p) => chaveDe(p) !== undefined);
    return primeira ? { provedor: primeira, modelo: "" } : undefined;
  }

  /** Sem IA principal ainda: esta passa a ser. */
  function virarPrincipal(provedor: Provedor, modelo: string): boolean {
    const atual = principalGuardada();
    if (atual && chaveDe(atual.provedor) !== undefined) return false;
    op.banco.gravarConfig("ia_principal", { provedor, modelo });
    return true;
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
    const ajuda = { texto: "Em Conectar, no Claude Code, clique em Entrar no navegador. Depois clique em Verificar.", link: PROVEDORES.claude_code.criarChave, rotulo: PROVEDORES.claude_code.rotuloCriar };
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
    return { modelo: modelo ?? "padrão", respondeu: r.modelo ?? "Claude Code", ms: r.ms, totalModelos: MODELOS_CLAUDE_CODE.length, ferramentas: !!op.gateway, streaming: pedacos > 0 };
  }

  async function testarAntigravity(modelo?: string): Promise<ResultadoTeste> {
    if (!op.antigravity) throw new ErroMotor("config", "O Antigravity não está disponível neste hub.");
    const d = await op.antigravity.detectar();
    if (!d.instalado) throw new ErroMotor("config", "O Antigravity (agy) não está instalado neste computador.", undefined, { texto: "Em Conectar, no Antigravity, clique em Instalar." });
    if (!d.logado) throw new ErroMotor("chave", "O Antigravity está instalado, mas ninguém entrou nele.", undefined, { texto: "Em Conectar, no Antigravity, clique em Entrar no navegador." });
    let pedacos = 0;
    const r = await op.antigravity.rodar({
      instrucoes: "Você testa uma conexão.",
      pedido: "Responda apenas com a palavra: pronto",
      modelo,
      sinal: AbortSignal.timeout(120_000),
      aoTexto: () => pedacos++,
    });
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

  async function testarCodex(): Promise<ResultadoTeste> {
    if (!op.codex) throw new ErroMotor("config", "O Codex não está disponível neste hub.");
    const r = await op.codex.rodar({ instrucoes: "Você testa uma conexão.", pedido: "Responda apenas com a palavra: pronto", cwd: pastaVazia(), perguntar: async () => false });
    return { modelo: "padrão", respondeu: "Codex", ms: r.ms, totalModelos: 1, ferramentas: true, streaming: true };
  }

  const conectou = (provedor: Provedor) => {
    virarPrincipal(provedor, "");
    avisar();
  };

  return {
    estado: () => ({ conexoes: op.cofre.conexoes(), principal: principal() }),
    conectadas: () => ORDEM_PROVEDORES.filter((p) => chaveDe(p) !== undefined),
    chaveDe,
    motorDe,
    principal,
    pastaVazia,

    async modeloPadrao(provedor) {
      if (DE_TERMINAL.has(provedor)) return "padrão";
      if (provedor === "claude") return MODELOS_CLAUDE[0]!.id;
      const extra = PROVEDORES[provedor].modeloExtra?.id;
      if (extra) return extra;
      return (await listaDe(provedor).catch(() => []))[0]?.id ?? "";
    },

    definirPrincipal(ia) {
      op.banco.gravarConfig("ia_principal", ia);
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
              : provedor === "acp"
                ? await testarAgenteAcp(limpa)
                : await testarIa(provedor, limpa, { buscar, completo: true, ...(modelo ? { modelo } : {}) });
      // Do agente ACP, o comando em partes (lido do mesmo jeito em cada etapa).
      const conexao = op.cofre.guardar(provedor, provedor === "acp" ? JSON.stringify(comandoDoAcp(limpa)) : limpa);
      listas.delete(provedor);
      const virou = virarPrincipal(provedor, DE_TERMINAL.has(provedor) ? "" : teste.modelo);
      avisar();
      return { conexao, teste, principal: virou };
    },

    desconectar(provedor) {
      op.cofre.apagar(provedor);
      listas.delete(provedor);
      if (provedor === "codex") void op.codex?.sair().catch(() => undefined);
      avisar();
    },

    async testar(provedor, modelo) {
      const chave = chaveDe(provedor);
      if (chave === undefined) throw new ErroMotor("chave", `${PROVEDORES[provedor].nome} não está conectado.`);
      if (provedor === "codex") return testarCodex();
      if (provedor === "claude") return testarClaude(chave, modelo);
      if (provedor === "claude_code") return testarClaudeCode(modelo);
      if (provedor === "antigravity") return testarAntigravity(modelo);
      if (provedor === "acp") return testarAgenteAcp(chave);
      return testarIa(provedor, chave, { buscar, completo: true, ...(modelo ? { modelo } : {}) });
    },

    async modelos(provedor) {
      // Os do Codex vêm do próprio Codex (model/list). Sem resposta, só o do plano.
      if (provedor === "codex" && op.codex) {
        const lista = await op.codex.modelos().catch(() => []);
        return [{ id: "padrão", nome: "Modelo do seu plano", recomendado: true }, ...lista.map((m) => ({ id: m.id, nome: m.nome }))];
      }
      if (provedor === "antigravity" && op.antigravity) {
        const lista = await op.antigravity.modelos().catch(() => []);
        return [{ id: "padrão", nome: "Modelo padrão do Antigravity", recomendado: true }, ...lista.map((m) => ({ id: m.id, nome: m.nome }))];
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
      if (clis) {
        deteccao.clis = clis.map((c) => ({
          ...c,
          logado: c.cli === "codex" ? (deteccao.codex.conta ? !!deteccao.codex.conta.tipo : undefined) : c.cli === "claude_code" ? deteccao.claudeCode.conta?.logado : antigravity?.logado,
        }));
      }
      return deteccao;
    },

    ollama: baixador,

    async entrarNoCodex() {
      if (!op.codex) throw new ErroMotor("config", "O Codex não está disponível neste hub.");
      const { instalado } = await op.codex.detectar();
      if (!instalado) {
        throw new ErroMotor("config", "O Codex não está instalado.", undefined, {
          texto: "Em Conectar, clique em Instalar no Codex: o hub baixa o instalador oficial. Depois, clique em Entrar no navegador.",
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
