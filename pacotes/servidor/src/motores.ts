/**
 * Motores (D39): um contrato só para todas as IAs que fazem as etapas, e um adaptador por tipo.
 *
 * O executor do hub (ia.ts) monta a entrada (quem o agente é, o pedido, as ferramentas do cargo
 * e a função que as executa com permissão e registro) e chama `rodar`. Cada adaptador fala com
 * a sua IA do jeito dela e devolve o mesmo resultado: o texto, o modelo, o tempo, as ferramentas
 * usadas e os tokens.
 *
 * - chat: as IAs no formato compatível com a OpenAI (OpenRouter, Gemini, GitHub, Mistral,
 *   Ollama, OpenAI), pelo laço de agente do núcleo;
 * - claude: a API da Anthropic pelo SDK oficial (@anthropic-ai/sdk), com streaming e as
 *   ferramentas no formato do Claude (só no hub; a chave fica no cofre);
 * - codex e claude_code: programas que a pessoa instalou e em que ELA entrou. Trazem o próprio
 *   laço de agente; as ferramentas do hub chegam pelo dynamicTools (Codex, D50) ou pelo Tool
 *   Gateway (Claude Code, gateway.ts).
 *
 * Etapa 23 (D73), o contrato da v0.4: os quatro mandam os mesmos eventos (`aoEvento`, uma lista
 * única), declaram as capacidades (`capacidades`) e dão o id da sessão; o Codex e o Claude Code
 * continuam a conversa de antes quando a entrada traz `retomar`.
 */
import Anthropic from "@anthropic-ai/sdk";
import {
  type AdaptadorDeIa,
  type Buscar,
  CAPACIDADES_DOS_ADAPTADORES,
  type CapacidadesDoMotor,
  ErroMotor,
  type EventoDoMotor,
  type Ferramenta,
  NOME_DO_APP,
  PROVEDORES,
  paraOModelo,
  pedidoDaPropria,
  type Provedor,
  type ResultadoAgente,
  rodarAgente,
  type SessaoDoMotor,
  type UsoDeFerramenta,
} from "@hubagentes/nucleo";
import { comandoDoAcp, type LoginDoAgente, rodarNoAcp } from "./acp";
import type { AntigravityDoHub } from "./antigravity";
import type { ClaudeCodeDoHub } from "./claude-code";
import type { CodexDoHub, ItemDoCodex, PedidoDoCodex } from "./codex";
import type { DecisaoDoHub, Gateway, PedidoDoMotor } from "./gateway";

export interface EntradaDoMotor {
  provedor: Provedor;
  chave: string;
  modelo: string;
  /** Quem o agente é (as instruções montadas pelo hub). */
  instrucoes: string;
  /** O que fazer agora, com o material. */
  pedido: string;
  ferramentas: readonly Ferramenta[];
  /** Executa uma ferramenta do hub (permissão, registro e limites ficam aqui dentro). */
  executar: (id: string, argumentos: Record<string, unknown>) => Promise<string>;
  sinal: AbortSignal;
  /** Etapa 23: tudo o que acontece na IA, numa lista única (o texto chegando, as ferramentas...). */
  aoEvento?: ((evento: EventoDoMotor) => void) | undefined;
  buscar?: Buscar | undefined;
  /** Etapa 18: voltas com ferramentas nesta etapa (da política; sem nada, 8). */
  voltas?: number | undefined;
  /** Etapa 23: a sessão a continuar (o id que o motor deu na tentativa anterior desta etapa). */
  retomar?: string | undefined;
  /** Codex e Claude Code: a pasta em que o programa trabalha. */
  cwd?: string | undefined;
  /** Codex: as aprovações dos comandos e arquivos dele, decididas pelo hub (a caixa de permissão). */
  perguntar?: ((pedido: PedidoDoCodex, desistiu: AbortSignal) => Promise<boolean>) | undefined;
  /** Codex, Etapa 30: o quanto ele pode fazer sem perguntar. */
  cautela?: { aprovacao: "on-request" | "untrusted"; sandbox: "workspace-write" | "read-only" } | undefined;
  /** Etapa 34, Claude Code: as ferramentas próprias ligadas (Read, Edit, Bash...) e as outras pastas liberadas. */
  proprias?: { ferramentas: readonly string[]; pastas: readonly string[] } | undefined;
  /** Etapa 34: a decisão do hub para cada pedido de permissão das ferramentas próprias. */
  decidirPropria?: ((pedido: PedidoDoMotor) => Promise<DecisaoDoHub>) | undefined;
}

export interface SaidaDoMotor extends ResultadoAgente {
  /** Etapa 23: a sessão do motor (só nos que guardam a conversa). */
  sessao?: SessaoDoMotor | undefined;
}

export interface MotorDeExecucao {
  adaptador: AdaptadorDeIa;
  /** Etapa 23: o que este adaptador faz (as que dependem do modelo ficam em `capacidadesDaIa`). */
  capacidades: Omit<CapacidadesDoMotor, "imagem" | "contexto" | "proprias">;
  /** Como as ferramentas do hub chegam ao modelo: no formato do próprio motor, ou pelo Tool Gateway (MCP). */
  ferramentas: "nativas" | "gateway";
  rodar(entrada: EntradaDoMotor): Promise<SaidaDoMotor>;
}

/**
 * Etapa 23: o fim da lista de eventos, igual para os quatro: o uso e o fim quando dá certo, o
 * erro quando não (parar não é erro).
 */
function comFim(adaptador: AdaptadorDeIa, ferramentas: MotorDeExecucao["ferramentas"], rodar: MotorDeExecucao["rodar"]): MotorDeExecucao {
  return {
    adaptador,
    capacidades: CAPACIDADES_DOS_ADAPTADORES[adaptador],
    ferramentas,
    async rodar(e) {
      try {
        const r = await rodar(e);
        e.aoEvento?.({ tipo: "uso", modelo: r.modelo, entrada: r.tokens.entrada, saida: r.tokens.saida });
        e.aoEvento?.({ tipo: "fim", texto: r.texto });
        return r;
      } catch (erro) {
        if (!e.sinal.aborted) e.aoEvento?.({ tipo: "erro", mensagem: erro instanceof Error ? erro.message : String(erro) });
        throw erro;
      }
    },
  };
}

/** A ferramenta do hub com os eventos de pedida e feita (e o uso guardado, nos motores de laço próprio). */
function comEventosDeFerramenta(e: EntradaDoMotor, usos?: UsoDeFerramenta[]) {
  return async (id: string, argumentos: Record<string, unknown>): Promise<string> => {
    if (usos) e.aoEvento?.({ tipo: "ferramenta_pedida", ferramenta: id, argumentos });
    try {
      const resultado = await e.executar(id, argumentos);
      usos?.push({ ferramenta: id, argumentos, resultado, ok: true });
      e.aoEvento?.({ tipo: "ferramenta_feita", ferramenta: id, ok: true });
      return resultado;
    } catch (erro) {
      usos?.push({ ferramenta: id, argumentos, resultado: erro instanceof Error ? erro.message : String(erro), ok: false });
      e.aoEvento?.({ tipo: "ferramenta_feita", ferramenta: id, ok: false });
      throw erro;
    }
  };
}

/** As IAs no formato compatível com a OpenAI: o laço de agente do núcleo. */
export const motorDeChat: MotorDeExecucao = comFim("chat", "nativas", (e) =>
  rodarAgente({
    provedor: e.provedor,
    chave: e.chave,
    modelo: e.modelo,
    instrucoes: e.instrucoes,
    pedido: e.pedido,
    ferramentas: e.ferramentas,
    executar: comEventosDeFerramenta(e),
    sinal: e.sinal,
    ...(e.buscar ? { buscar: e.buscar } : {}),
    ...(e.aoEvento
      ? {
          aoTexto: (pedaco: string) => e.aoEvento?.({ tipo: "texto", pedaco }),
          aoMudar: (fase: Parameters<NonNullable<Parameters<typeof rodarAgente>[0]["aoMudar"]>>[0]) =>
            e.aoEvento?.(fase.tipo === "pensando" ? { tipo: "pensando" } : { tipo: "ferramenta_pedida", ferramenta: fase.id, argumentos: fase.argumentos }),
        }
      : {}),
    ...(e.voltas ? { voltas: e.voltas } : {}),
  }),
);

// ───────────────────────────── Claude (API, SDK oficial) ─────────────────────────────

/** Máximo de voltas com ferramentas antes de pedir a entrega (como no laço do núcleo). */
const VOLTAS = 8;
/** Espaço para a resposta da etapa (documentos inteiros cabem; o streaming evita o tempo esgotado). */
const MAX_TOKENS = 16_000;
const LIMITE_RESULTADO = 60_000;
const cortar = (texto: string) =>
  texto.length > LIMITE_RESULTADO ? `${texto.slice(0, LIMITE_RESULTADO)}\n\n[cortado: o resto tem ${texto.length - LIMITE_RESULTADO} caracteres]` : texto;

/** Os erros do SDK como erros do hub (com o que fazer). Pelas classes do SDK, nunca pelo texto. */
export function erroDoClaude(erro: unknown): unknown {
  const info = PROVEDORES.claude;
  const ajudaChave = { texto: "Confira a chave no Claude Console (e se a conta tem crédito).", link: info.criarChave, rotulo: info.rotuloCriar };
  if (erro instanceof Anthropic.APIUserAbortError) return erro;
  if (erro instanceof Anthropic.AuthenticationError) return new ErroMotor("chave", "A Anthropic recusou a chave.", 401, ajudaChave);
  if (erro instanceof Anthropic.PermissionDeniedError) return new ErroMotor("chave", "Esta chave não tem permissão para isso.", 403, ajudaChave);
  if (erro instanceof Anthropic.RateLimitError) return new ErroMotor("cota", "Limite de uso da API do Claude por agora.", 429, { texto: "Espere um pouco; o hub tenta de novo sozinho." });
  if (erro instanceof Anthropic.NotFoundError) return new ErroMotor("modelo", "Este modelo do Claude não está disponível para esta chave.", 404, { texto: "Escolha outro modelo na página IAs." });
  if (erro instanceof Anthropic.BadRequestError) return new ErroMotor("config", `A Anthropic recusou o pedido: ${erro.message}`, 400, ajudaChave);
  if (erro instanceof Anthropic.InternalServerError) return new ErroMotor("resposta", "A API do Claude está instável agora.", erro.status, { texto: "O hub tenta de novo sozinho." });
  if (erro instanceof Anthropic.APIConnectionError) return new ErroMotor("rede", "Sem conexão com a API do Claude.", undefined, { texto: "Confira a internet e tente de novo." });
  if (erro instanceof Anthropic.APIError) return new ErroMotor("resposta", erro.message, erro.status);
  return erro;
}

/** Quem cria o cliente (os testes trocam o `fetch`). Sem nada: o SDK com a chave do cofre. */
export type CriarClaude = (chave: string) => Anthropic;
const clientePadrao: CriarClaude = (chave) => new Anthropic({ apiKey: chave, maxRetries: 1 });

/**
 * A etapa pelo Claude (API). Laço manual com streaming (o texto chega ao painel enquanto o Claude
 * escreve) e as ferramentas do hub no formato do Claude. Como manda a documentação do SDK:
 * `eager_input_streaming` em cada ferramenta, entrada conferida antes de rodar, nada roda numa
 * resposta cortada (max_tokens) ou recusada, e o JSON torto de uma ferramenta refaz a volta.
 */
export function motorClaude(criar: CriarClaude = clientePadrao): MotorDeExecucao {
  return comFim("claude", "nativas", async (e) => {
    const cliente = criar(e.chave);
    const inicio = Date.now();
    const porId = new Map(e.ferramentas.map((f) => [f.id, f]));
    const tools: Anthropic.Tool[] = e.ferramentas.map((f) => {
      const { name, description, parameters } = paraOModelo(f).function;
      return { name, description, input_schema: parameters as Anthropic.Tool.InputSchema, eager_input_streaming: true };
    });
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: e.pedido }];
    const usos: UsoDeFerramenta[] = [];
    const tokens = { entrada: 0, saida: 0, chamadas: 0 };
    let modelo = e.modelo;
    let jsonTorto = 0;

    /** Uma volta: pede ao Claude (com streaming) e devolve a mensagem completa. */
    const pedir = async (semFerramentas = false): Promise<Anthropic.Message | undefined> => {
      e.aoEvento?.({ tipo: "pensando" });
      const stream = cliente.messages.stream(
        {
          model: e.modelo,
          max_tokens: MAX_TOKENS,
          system: e.instrucoes,
          messages,
          ...(tools.length ? { tools, ...(semFerramentas ? { tool_choice: { type: "none" as const } } : {}) } : {}),
        },
        { signal: e.sinal },
      );
      stream.on("text", (pedaco) => e.aoEvento?.({ tipo: "texto", pedaco }));
      try {
        const m = await stream.finalMessage();
        jsonTorto = 0;
        modelo = m.model;
        tokens.chamadas++;
        tokens.entrada += m.usage.input_tokens;
        tokens.saida += m.usage.output_tokens;
        return m;
      } catch (erro) {
        if (e.sinal.aborted) throw erro;
        // A entrada de uma ferramenta que não deu para ler (ou a conexão caiu no meio): refaz a volta.
        if (erro instanceof Anthropic.APIError || jsonTorto++ >= 2) throw erroDoClaude(erro);
        return undefined;
      }
    };

    const textoDe = (m: Anthropic.Message) =>
      m.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("");

    for (let volta = 1; volta <= (e.voltas ?? VOLTAS); volta++) {
      const m = await pedir();
      if (!m) {
        volta--;
        continue;
      }
      if (m.stop_reason === "refusal") {
        throw new ErroMotor("resposta", "O Claude recusou este pedido.", undefined, { texto: "Reformule o pedido, ou use outra IA nesta etapa." });
      }
      if (m.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: m.content });
        continue;
      }
      const chamadas = m.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (!chamadas.length) {
        const texto = textoDe(m).trim();
        if (!texto) throw new ErroMotor("resposta", "O Claude respondeu vazio.", undefined, { texto: "Tente de novo." });
        return { texto, modelo, ms: Date.now() - inicio, usos, tokens };
      }
      // Uma entrada cortada no max_tokens parece válida, mas está pela metade: não roda.
      if (m.stop_reason === "max_tokens") {
        throw new ErroMotor("resposta", "A resposta do Claude foi cortada no meio de uma ferramenta.", undefined, { texto: "Tente de novo." });
      }
      messages.push({ role: "assistant", content: m.content });
      const resultados: Anthropic.ToolResultBlockParam[] = [];
      for (const chamada of chamadas) resultados.push(await usar(chamada));
      messages.push({ role: "user", content: resultados });
    }

    // Voltas demais: pede a entrega com o que já tem, sem mais ferramentas.
    messages.push({ role: "user", content: "Chega de ferramentas: entregue agora o resultado da etapa com o que você já tem." });
    const final = await pedir(true);
    const texto = final ? textoDe(final).trim() : "";
    if (!texto) throw new ErroMotor("resposta", "O Claude não entregou depois de usar as ferramentas.");
    return { texto, modelo, ms: Date.now() - inicio, usos, tokens };

    async function usar(chamada: Anthropic.ToolUseBlock): Promise<Anthropic.ToolResultBlockParam> {
      const resultado = (texto: string, ok: boolean, argumentos: Record<string, unknown>): Anthropic.ToolResultBlockParam => {
        usos.push({ ferramenta: chamada.name, argumentos, resultado: texto, ok });
        return { type: "tool_result", tool_use_id: chamada.id, content: texto, ...(ok ? {} : { is_error: true }) };
      };
      const argumentos = (chamada.input && typeof chamada.input === "object" ? chamada.input : {}) as Record<string, unknown>;
      const ferramenta = porId.get(chamada.name);
      if (!ferramenta) return resultado(`Erro: a ferramenta "${chamada.name}" não existe aqui.`, false, argumentos);
      // O leitor tolerante do SDK pode devolver uma entrada pela metade: confere antes de rodar.
      const valido = ferramenta.entrada.safeParse(argumentos);
      if (!valido.success) {
        return resultado(JSON.stringify({ INVALID_JSON: JSON.stringify(chamada.input) }), false, argumentos);
      }
      const dados = valido.data as Record<string, unknown>;
      e.aoEvento?.({ tipo: "ferramenta_pedida", ferramenta: ferramenta.id, argumentos: dados });
      try {
        return resultado(cortar(await comEventosDeFerramenta(e)(ferramenta.id, dados)), true, dados);
      } catch (erro) {
        if (e.sinal.aborted) throw erro;
        return resultado(`Erro: ${erro instanceof Error ? erro.message : String(erro)}`, false, dados);
      }
    }
  });
}

/**
 * Conversa sem ferramentas pelo Claude (para o roteiro e o plano, que esperam um JSON). Devolve
 * só o texto. Mesmos erros do motor.
 */
export async function conversarComClaude(
  criar: CriarClaude,
  chave: string,
  modelo: string,
  mensagens: readonly { role: "system" | "user" | "assistant"; content: string }[],
  sinal?: AbortSignal,
): Promise<{ texto: string; modelo: string }> {
  const sistema = mensagens.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const conversa: Anthropic.MessageParam[] = mensagens
    .filter((m): m is { role: "user" | "assistant"; content: string } => m.role !== "system")
    .map((m) => ({ role: m.role, content: m.content }));
  try {
    const m = await criar(chave)
      .messages.stream({ model: modelo, max_tokens: 4_000, ...(sistema ? { system: sistema } : {}), messages: conversa }, sinal ? { signal: sinal } : {})
      .finalMessage();
    const texto = m.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    return { texto, modelo: m.model };
  } catch (erro) {
    throw erroDoClaude(erro);
  }
}

// ───────────────────────────── Codex e Claude Code (programas da pessoa) ─────────────────────────────

/**
 * O Codex faz a etapa inteira com o laço dele (Etapa 23: no contrato). As ferramentas do hub vão
 * pelo dynamicTools (D50) e passam pela mesma caixa de permissão; as aprovações dos comandos e
 * arquivos do próprio Codex também (`perguntar`). Com `retomar`, continua o thread de antes.
 */
export function motorCodex(codex: CodexDoHub | undefined): MotorDeExecucao {
  return comFim("codex", "nativas", async (e) => {
    if (!codex) throw new ErroMotor("config", "O Codex não está disponível neste hub.");
    const usos: UsoDeFerramenta[] = [];
    let sessao: SessaoDoMotor | undefined;
    e.aoEvento?.({ tipo: "pensando" });
    const r = await codex.rodar({
      instrucoes: e.instrucoes,
      pedido: e.pedido,
      cwd: e.cwd ?? process.cwd(),
      sinal: e.sinal,
      aoTexto: (pedaco) => e.aoEvento?.({ tipo: "texto", pedaco }),
      ferramentas: e.ferramentas.map((f) => {
        const m = paraOModelo(f);
        return { nome: m.function.name, descricao: m.function.description, esquema: m.function.parameters };
      }),
      executar: comEventosDeFerramenta(e, usos),
      ...(e.cautela ? { cautela: e.cautela } : {}),
      ...(e.retomar ? { retomar: e.retomar } : {}),
      ...(e.modelo ? { modelo: e.modelo } : {}),
      aoSessao: (id, retomada) => {
        sessao = { id, retomada };
        e.aoEvento?.({ tipo: "sessao", id, retomada });
      },
      perguntar: async (p, desistiu) => {
        e.aoEvento?.({ tipo: "aprovacao", acao: p.tipo, motivo: p.motivo });
        return e.perguntar ? e.perguntar(p, desistiu) : false;
      },
      // Etapa 45: os comandos e os arquivos do próprio Codex viram cartões (como as próprias do
      // Claude Code), e o plano e o contexto dele vão para a visão de terminal.
      aoItem: (item) => {
        for (const ev of eventosDoItem(item)) e.aoEvento?.(ev);
        if (item.fim) {
          if (item.tipo === "comando") usos.push({ ferramenta: "codex.comando", argumentos: { command: item.comando }, resultado: (item.saida ?? "").slice(0, 500), ok: item.ok });
          else for (const m of item.mudancas) usos.push({ ferramenta: "codex.arquivo", argumentos: { caminho: m.caminho, tipo: m.tipo }, resultado: "", ok: item.ok });
        }
      },
      aoAfazeres: (itens) => e.aoEvento?.({ tipo: "afazeres", itens }),
      aoContexto: (c) => e.aoEvento?.({ tipo: "contexto", ...c }),
    });
    if (!r.texto) throw new ErroMotor("resposta", "O Codex terminou sem resposta.");
    return { texto: r.texto, modelo: e.modelo || "padrão", ms: r.ms, usos, tokens: { entrada: 0, saida: 0, chamadas: 1 }, sessao };
  });
}

/**
 * Etapa 45: um item do Codex nos eventos do hub. Começou: a ferramenta pedida (a frase "Rodando…",
 * "Editando…"). Terminou: a feita e o uso próprio, que vira cartão na conversa (um por arquivo).
 */
export function eventosDoItem(item: ItemDoCodex): EventoDoMotor[] {
  if (item.tipo === "comando") {
    const argumentos = { command: item.comando, ...(item.cwd ? { cwd: item.cwd } : {}), acoes: item.acoes };
    const equivalente = pedidoDaPropria("codex.comando", argumentos)?.equivalente ?? "terminal";
    if (!item.fim) {
      const alvo = item.acoes[0]?.caminho;
      return [{ tipo: "ferramenta_pedida", ferramenta: equivalente, argumentos: alvo ? { caminho: alvo } : {} }];
    }
    return [
      { tipo: "ferramenta_feita", ferramenta: equivalente, ok: item.ok },
      { tipo: "ferramenta_propria", ferramenta: "codex.comando", argumentos, ok: item.ok, resultado: item.saida ?? (item.codigo ? `saiu com o código ${item.codigo}` : "") },
    ];
  }
  if (!item.fim) return [{ tipo: "ferramenta_pedida", ferramenta: "editar_codigo", argumentos: { caminho: item.mudancas[0]!.caminho } }];
  return [
    { tipo: "ferramenta_feita", ferramenta: "editar_codigo", ok: item.ok },
    ...item.mudancas.map(
      (m): EventoDoMotor => ({
        tipo: "ferramenta_propria",
        ferramenta: "codex.arquivo",
        argumentos: { caminho: m.caminho, tipo: m.tipo, mais: m.mais, menos: m.menos, ...(m.diff ? { diff: m.diff } : {}) },
        ok: item.ok,
      }),
    ),
  ];
}

/**
 * O Claude Code faz a etapa com o laço dele (D39). As ferramentas do hub chegam por um endereço MCP
 * desta etapa (o Tool Gateway): passam pela mesma caixa de permissão e entram no registro como as
 * das outras IAs. Com `retomar`, continua a sessão de antes (`--resume`).
 *
 * Etapa 34: com `proprias`, ele usa as ferramentas dele (editar, rodar comandos, web), e cada
 * pedido de permissão vem para o hub pela ferramenta `permissao` do mesmo endereço. Cada uso vira
 * um cartão na conversa (`ferramenta_propria`).
 */
export function motorClaudeCode(claudeCode: ClaudeCodeDoHub | undefined, gateway: Gateway | undefined): MotorDeExecucao {
  return comFim("claude_code", "gateway", async (e) => {
    if (!claudeCode) throw new ErroMotor("config", "O Claude Code não está disponível neste hub.");
    const usos: UsoDeFerramenta[] = [];
    let sessao: SessaoDoMotor | undefined;
    e.aoEvento?.({ tipo: "pensando" });
    const comProprias = !!(e.proprias?.ferramentas.length && e.decidirPropria);
    const aberto = e.ferramentas.length || comProprias ? gateway?.abrir(e.ferramentas, comEventosDeFerramenta(e, usos), comProprias ? e.decidirPropria : undefined) : undefined;
    const pedidas = new Map<string, { nome: string; entrada: Record<string, unknown> }>();
    try {
      const r = await claudeCode.rodar({
        instrucoes: e.instrucoes,
        pedido: e.pedido,
        cwd: e.cwd ?? process.cwd(),
        modelo: e.modelo,
        sinal: e.sinal,
        aoTexto: (pedaco) => e.aoEvento?.({ tipo: "texto", pedaco }),
        gateway: aberto ? { url: aberto.url, ferramentas: e.ferramentas.map((f) => f.id), permissao: comProprias } : undefined,
        ...(aberto && comProprias ? { proprias: e.proprias } : {}),
        aoFerramenta: (u) => {
          if (u.fase === "pedida") {
            pedidas.set(u.id, { nome: u.nome, entrada: u.entrada });
            const p = pedidoDaPropria(u.nome, u.entrada);
            if (p) e.aoEvento?.({ tipo: "ferramenta_pedida", ferramenta: p.equivalente, argumentos: p.alvo ? { caminho: p.alvo } : {} });
            return;
          }
          const p = pedidas.get(u.id);
          if (!p) return;
          pedidas.delete(u.id);
          e.aoEvento?.({ tipo: "ferramenta_feita", ferramenta: pedidoDaPropria(p.nome, p.entrada)?.equivalente ?? p.nome, ok: u.ok });
          e.aoEvento?.({ tipo: "ferramenta_propria", ferramenta: p.nome, argumentos: p.entrada, ok: u.ok, resultado: u.resultado });
          usos.push({ ferramenta: p.nome, argumentos: p.entrada, resultado: u.resultado.slice(0, 500), ok: u.ok });
        },
        retomar: e.retomar,
        aoSessao: (id, retomada) => {
          sessao = { id, retomada };
          e.aoEvento?.({ tipo: "sessao", id, retomada });
        },
        // Etapa 45: numa etapa de trabalho, a lista de afazeres; sempre, o contexto ocupado.
        lista: e.ferramentas.length > 0 || comProprias,
        aoAfazeres: (itens) => e.aoEvento?.({ tipo: "afazeres", itens }),
        aoContexto: (c) => e.aoEvento?.({ tipo: "contexto", ...c }),
      });
      return { texto: r.texto, modelo: r.modelo ?? "Claude Code", ms: r.ms, usos, tokens: { entrada: r.tokens.entrada, saida: r.tokens.saida, chamadas: 1 }, sessao };
    } finally {
      aberto?.fechar();
    }
  });
}

/**
 * Etapa 43 (D104): o Antigravity pelo `agy`, com a conta Google da pessoa. As ferramentas do hub
 * pelo Tool Gateway (um servidor MCP no workspace da rodada); as próprias dele (arquivos) ficam na
 * pasta do hub, e cada uso vira um cartão na conversa. Com `retomar`, continua a conversa de antes.
 */
export function motorAntigravity(antigravity: AntigravityDoHub | undefined, gateway: Gateway | undefined): MotorDeExecucao {
  return comFim("antigravity", "gateway", async (e) => {
    if (!antigravity) throw new ErroMotor("config", "O Antigravity não está disponível neste hub.");
    const usos: UsoDeFerramenta[] = [];
    let sessao: SessaoDoMotor | undefined;
    e.aoEvento?.({ tipo: "pensando" });
    const aberto = e.ferramentas.length && !e.cwd ? gateway?.abrir(e.ferramentas, comEventosDeFerramenta(e, usos)) : undefined;
    try {
      const r = await antigravity.rodar({
        ...(e.cwd ? { cwd: e.cwd } : {}),
        instrucoes: e.instrucoes,
        pedido: e.pedido,
        modelo: e.modelo,
        sinal: e.sinal,
        aoTexto: (pedaco) => e.aoEvento?.({ tipo: "texto", pedaco }),
        aoFerramenta: (u) => {
          e.aoEvento?.({ tipo: "ferramenta_propria", ferramenta: u.nome, argumentos: u.entrada, ok: u.ok, resultado: u.resultado });
          usos.push({ ferramenta: u.nome, argumentos: u.entrada, resultado: u.resultado.slice(0, 500), ok: u.ok });
        },
        gateway: aberto ? { url: aberto.url } : undefined,
        retomar: e.retomar,
        aoSessao: (id, retomada) => {
          sessao = { id, retomada };
          e.aoEvento?.({ tipo: "sessao", id, retomada });
        },
      });
      return { texto: r.texto, modelo: r.modelo, ms: r.ms, usos, tokens: { entrada: r.tokens.entrada, saida: r.tokens.saida, chamadas: 1 }, sessao };
    } finally {
      aberto?.fechar();
    }
  });
}

/** Um agente ACP que o hub conhece (D133): o comando vem do hub, não da pessoa. */
export interface AgenteConhecido {
  /** O nome na tela, quando o agente não diz o modelo. */
  nome: string;
  /** O comando para o modelo escolhido ("padrão": o do agente). */
  comando(modelo: string): string[];
  login: LoginDoAgente;
}

/**
 * Etapa 49 (D113): um agente que fala o ACP. A "chave" dele é o comando que a pessoa deu (fica no
 * cofre, como as outras conexões). O agente trabalha na pasta de trabalho do hub; as ferramentas do
 * hub vão pelo Tool Gateway; cada pedido de permissão dele passa pela decisão do hub.
 */
export function motorAcp(gateway: Gateway | undefined, pastaPadrao: () => string, conhecido?: AgenteConhecido): MotorDeExecucao {
  return comFim("acp", "gateway", async (e) => {
    const comando = conhecido ? conhecido.comando(e.modelo) : comandoDoAcp(e.chave);
    if (!comando.length) throw new ErroMotor("config", "Falta o comando do agente ACP. Conecte de novo na página IAs.");
    const usos: UsoDeFerramenta[] = [];
    let sessao: SessaoDoMotor | undefined;
    e.aoEvento?.({ tipo: "pensando" });
    const aberto = e.ferramentas.length ? gateway?.abrir(e.ferramentas, comEventosDeFerramenta(e, usos)) : undefined;
    try {
      const r = await rodarNoAcp({
        comando,
        ...conhecido?.login,
        cwd: e.cwd ?? pastaPadrao(),
        instrucoes: e.instrucoes,
        pedido: e.pedido,
        sinal: e.sinal,
        retomar: e.retomar,
        gateway: aberto ? { url: aberto.url } : undefined,
        ferramentasDoHub: e.ferramentas.map((f) => f.id),
        // Sem as próprias liberadas nesta etapa (ou na conversa), o hub nega todo pedido do agente.
        decidir: e.decidirPropria
          ? (p) => (e.proprias?.ferramentas.includes(p.ferramenta) ? e.decidirPropria!(p) : Promise.resolve({ ok: false, motivo: `O ${NOME_DO_APP} não liberou isso nesta etapa.` }))
          : undefined,
        aoTexto: (pedaco) => e.aoEvento?.({ tipo: "texto", pedaco }),
        aoAcao: (p, fim) => {
          e.aoEvento?.({ tipo: "ferramenta_propria", ferramenta: p.ferramenta, argumentos: p.entrada, ok: fim.ok, resultado: fim.resultado });
          usos.push({ ferramenta: p.ferramenta, argumentos: p.entrada, resultado: fim.resultado.slice(0, 500), ok: fim.ok });
        },
        aoAfazeres: (itens) => e.aoEvento?.({ tipo: "afazeres", itens }),
        aoContexto: (usados, janela) => e.aoEvento?.({ tipo: "contexto", usados, ...(janela ? { janela } : {}) }),
        aoSessao: (id, retomada) => {
          sessao = { id, retomada };
          e.aoEvento?.({ tipo: "sessao", id, retomada });
        },
      });
      return { texto: r.texto, modelo: r.modelo ?? conhecido?.nome ?? r.agente, ms: r.ms, usos, tokens: { entrada: 0, saida: 0, chamadas: 1 }, sessao };
    } finally {
      aberto?.fechar();
    }
  });
}

/** D133: o Grok Build usa o login que ele guardou; sem login, a pessoa entra pelo botão da página IAs. */
export const LOGIN_DO_GROK: LoginDoAgente = { autenticar: "cached_token", comoEntrar: "Em IAs, no Grok Build, clique em Entrar no navegador" };

/** O comando do Grok Build como agente ACP (`grok agent [--model <id>] stdio`). */
export function comandoDoGrok(programa: readonly string[], modelo: string): string[] {
  return [...programa, "agent", ...(modelo && modelo !== "padrão" ? ["--model", modelo] : []), "stdio"];
}

/**
 * D133: o Grok Build da xAI, o CLI oficial (`grok`), com a conta do grok.com da pessoa. Fala o
 * ACP: roda como o motor ACP, com o programa que o hub achou ou instalou e o modelo escolhido.
 */
export function motorGrok(programa: () => string[], gateway: Gateway | undefined, pastaPadrao: () => string): MotorDeExecucao {
  return motorAcp(gateway, pastaPadrao, { nome: "Grok Build", comando: (modelo) => comandoDoGrok(programa(), modelo), login: LOGIN_DO_GROK });
}
