/**
 * Motores (D39): um contrato só para todas as IAs que fazem as etapas, e um adaptador por tipo.
 *
 * O executor do hub (ia.ts) monta a entrada (quem o agente é, o pedido, as ferramentas do cargo
 * e a função que as executa com permissão e registro) e chama `rodar`. Cada adaptador fala com
 * a sua IA do jeito dela e devolve o mesmo resultado: o texto, o modelo, o tempo, as ferramentas
 * usadas e os tokens.
 *
 * - chat: as IAs no formato compatível com a OpenAI (OpenRouter, Gemini, Groq, GitHub, Mistral,
 *   Ollama, OpenAI), pelo laço de agente do núcleo;
 * - claude: a API da Anthropic pelo SDK oficial (@anthropic-ai/sdk), com streaming e as
 *   ferramentas no formato do Claude (só no hub; a chave fica no cofre);
 * - codex e claude_code: programas que a pessoa instalou e em que ELA entrou. Trazem o próprio
 *   laço de agente; as ferramentas do hub chegam pelo Tool Gateway (gateway.ts) ou, no Codex,
 *   pelas aprovações dele.
 */
import Anthropic from "@anthropic-ai/sdk";
import {
  type Buscar,
  ErroMotor,
  type Ferramenta,
  type OpcoesAgente,
  PROVEDORES,
  paraOModelo,
  type Provedor,
  type ResultadoAgente,
  rodarAgente,
  type UsoDeFerramenta,
} from "@hubagentes/nucleo";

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
  aoTexto?: ((pedaco: string) => void) | undefined;
  aoMudar?: OpcoesAgente["aoMudar"];
  buscar?: Buscar | undefined;
  /** Etapa 18: voltas com ferramentas nesta etapa (da política; sem nada, 8). */
  voltas?: number | undefined;
}

export type SaidaDoMotor = ResultadoAgente;

export interface MotorDeExecucao {
  /** Como as ferramentas do hub chegam ao modelo: no formato do próprio motor, ou pelo Tool Gateway (MCP). */
  ferramentas: "nativas" | "gateway";
  rodar(entrada: EntradaDoMotor): Promise<SaidaDoMotor>;
}

/** As IAs no formato compatível com a OpenAI: o laço de agente do núcleo. */
export const motorDeChat: MotorDeExecucao = {
  ferramentas: "nativas",
  rodar: (e) =>
    rodarAgente({
      provedor: e.provedor,
      chave: e.chave,
      modelo: e.modelo,
      instrucoes: e.instrucoes,
      pedido: e.pedido,
      ferramentas: e.ferramentas,
      executar: e.executar,
      sinal: e.sinal,
      ...(e.buscar ? { buscar: e.buscar } : {}),
      ...(e.aoTexto ? { aoTexto: e.aoTexto } : {}),
      ...(e.aoMudar ? { aoMudar: e.aoMudar } : {}),
      ...(e.voltas ? { voltas: e.voltas } : {}),
    }),
};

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
  if (erro instanceof Anthropic.NotFoundError) return new ErroMotor("modelo", "Este modelo do Claude não está disponível para esta chave.", 404, { texto: "Escolha outro modelo em IA da equipe." });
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
  return {
    ferramentas: "nativas",
    async rodar(e) {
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
        e.aoMudar?.({ tipo: "pensando" });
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
        stream.on("text", (pedaco) => e.aoTexto?.(pedaco));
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
        e.aoMudar?.({ tipo: "ferramenta", id: ferramenta.id, argumentos: dados });
        try {
          return resultado(cortar(await e.executar(ferramenta.id, dados)), true, dados);
        } catch (erro) {
          if (e.sinal.aborted) throw erro;
          return resultado(`Erro: ${erro instanceof Error ? erro.message : String(erro)}`, false, dados);
        }
      }
    },
  };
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
