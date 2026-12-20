/**
 * Codex como motor (rodada v5): usa o plano do ChatGPT da pessoa pelo Codex que ELA instalou.
 * O hub conversa com `codex app-server` (JSON-RPC em linhas, sem o cabeçalho "jsonrpc"), do
 * jeito da documentação oficial:
 *
 *   initialize → initialized
 *   account/read                     quem está logado (chatgpt, apiKey ou ninguém)
 *   account/login/start {chatgpt}    devolve authUrl; o login termina em account/login/completed
 *   thread/start {cwd, approvalPolicy, sandbox} → turn/start {threadId, input, model?}
 *   model/list {cursor, limit}        Etapa 44: os modelos da conta ({data, nextCursor}; cada um
 *                                    com model, displayName, hidden e isDefault)
 *   item/agentMessage/delta          o texto chegando (streaming)
 *   item/completed {agentMessage}    o texto final
 *   turn/completed                   fim (completed, interrupted ou failed)
 *   item/commandExecution/requestApproval, item/fileChange/requestApproval
 *                                    pedidos de aprovação → a mesma caixa de permissão do hub
 *   D50: as ferramentas do hub vão em thread/start {dynamicTools} (API experimental: o
 *   initialize declara capabilities.experimentalApi); o Codex as chama com item/tool/call
 *   {threadId, turnId, callId, tool, arguments}, e o hub responde {contentItems, success}.
 *   Conferido no esquema gerado pelo próprio Codex (codex app-server generate-json-schema).
 *   Etapa 23: numa nova tentativa da mesma etapa, outro turn/start no mesmo thread (a conversa
 *   continua), se o Codex do hub ainda está aberto e nada mudou (instruções, ferramentas, pasta e
 *   cautela). O thread é efêmero (não fica gravado): se ele sumiu, começa outro.
 *   Etapa 45: o que o Codex faz chega ao hub (conferido no protocolo v2 do app-server):
 *   item/started e item/completed {commandExecution: command, status, commandActions,
 *   aggregatedOutput, exitCode} e {fileChange: changes [{path, kind {type}, diff}], status};
 *   turn/plan/updated {plan [{step, status}]} (a lista de afazeres); thread/tokenUsage/updated
 *   {tokenUsage {last, modelContextWindow}} (o contexto ocupado).
 *
 * O login é do próprio Codex (fica em ~/.codex); o hub nunca vê a senha nem o token.
 */
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { type AcaoDoComando, type Afazer, comandoLimpo, type ContextoOcupado, ErroMotor, estadoDoAfazer, linhasDe, linhasDoDiff, pedidoAoRetomar, VERSAO } from "@hubagentes/nucleo";
import { comandoParaRodar, encerrarProcesso } from "./programas";

export interface PedidoDoCodex {
  /** acesso: ler ou escrever noutras pastas, ou usar a rede (item/permissions/requestApproval). */
  tipo: "comando" | "arquivos" | "acesso";
  motivo: string;
  detalhe: string;
  cwd: string;
  /** D115: o comando, já sem o terminal em volta (para o hub decidir pelas regras da conversa). */
  comando?: string;
  /** D115: os arquivos que ele quer mudar, ou as pastas que pede. Vazio: o Codex não disse. */
  caminhos?: { caminho: string; escrever: boolean }[];
  /** D115: pediu também um lugar sem caminho (o disco inteiro, por exemplo): pergunta. */
  incompleto?: boolean;
  /** D115: o Codex exige a resposta de uma pessoa (kind "humanCommand"): o hub nunca responde sozinho. */
  humano?: boolean;
}

/**
 * D115: o erro de um turno que falhou, com o tipo do hub (pelo codexErrorInfo, conferido no
 * protocolo v2): queda de conexão continua sozinha; limite da conta e login chamam a pessoa.
 */
export function erroDoTurno(turno: { status?: string; error?: unknown } | undefined): Error {
  const e = (turno?.error ?? {}) as { message?: unknown; codexErrorInfo?: unknown; additionalDetails?: unknown };
  const info = typeof e.codexErrorInfo === "string" ? e.codexErrorInfo : e.codexErrorInfo && typeof e.codexErrorInfo === "object" ? (Object.keys(e.codexErrorInfo)[0] ?? "") : "";
  const detalhe = typeof e.additionalDetails === "string" && e.additionalDetails.trim() ? ` (${e.additionalDetails.trim().slice(0, 400)})` : "";
  const mensagem = `${typeof e.message === "string" && e.message.trim() ? e.message.trim() : turno?.status === "interrupted" ? "O Codex parou a tarefa." : "O Codex não conseguiu terminar."}${detalhe}`;
  if (/usageLimit|sessionBudget|SpendLimit/i.test(info)) return new ErroMotor("cota", mensagem, undefined, { texto: "O limite da conta do ChatGPT acabou por agora: espere ou troque a IA da etapa." });
  if (/unauthorized/i.test(info)) return new ErroMotor("chave", mensagem, undefined, { texto: "Entre de novo no Codex em Conectar." });
  if (/overloaded|connection|disconnected|internalServer|tooManyFailed/i.test(info)) return new ErroMotor("resposta", mensagem);
  return new ErroMotor("config", mensagem);
}

/** As pastas e arquivos de um pedido de acesso (read, write e, nas versões novas, entries). */
function caminhosDoAcesso(permissoes: unknown): { caminhos: { caminho: string; escrever: boolean }[]; completo: boolean } {
  const fs = ((permissoes ?? {}) as { fileSystem?: Record<string, unknown> | null }).fileSystem ?? {};
  const lista = (v: unknown, escrever: boolean) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []).map((caminho) => ({ caminho, escrever }));
  const caminhos = [...lista(fs.read, false), ...lista(fs.write, true)];
  let completo = true;
  for (const bruto of Array.isArray(fs.entries) ? fs.entries : []) {
    const x = (bruto ?? {}) as { path?: { type?: unknown; path?: unknown }; access?: unknown };
    if (x.access === "deny") continue;
    if (x.path?.type === "path" && typeof x.path.path === "string") caminhos.push({ caminho: x.path.path, escrever: x.access !== "read" });
    else completo = false;
  }
  return { caminhos, completo };
}

export interface ContaCodex {
  tipo: "chatgpt" | "apiKey" | null;
  email?: string | null;
  plano?: string | null;
}

export interface CodexDoHub {
  /** O Codex está instalado? (roda `codex --version`) */
  detectar(): Promise<{ instalado: boolean; versao?: string }>;
  conta(): Promise<ContaCodex>;
  /** Começa o login com o ChatGPT; `aoTerminar` avisa quando a pessoa termina no navegador. */
  entrar(aoTerminar: (ok: boolean, erro?: string) => void): Promise<{ authUrl: string }>;
  sair(): Promise<void>;
  /** Etapa 44: os modelos que o Codex oferece para esta conta (sem os escondidos). */
  modelos(): Promise<ModeloDoCodex[]>;
  rodar(op: {
    instrucoes: string;
    pedido: string;
    cwd: string;
    sinal?: AbortSignal;
    aoTexto?: (pedaco: string) => void;
    /** `sinal` aborta quando o Codex desiste do pedido (resolvido por ele, ou o turno acabou). */
    perguntar: (p: PedidoDoCodex, sinal: AbortSignal) => Promise<boolean>;
    /** D50: as ferramentas do hub para esta etapa (o Codex as chama; o hub executa e responde). */
    ferramentas?: readonly FerramentaDoCodex[];
    executar?: (nome: string, argumentos: Record<string, unknown>) => Promise<string>;
    /**
     * Etapa 30: o quanto o Codex pode fazer sem perguntar. Sem nada: pergunta quando precisa
     * ("on-request") e escreve só na pasta da etapa. "untrusted": pergunta antes de todo comando
     * que não seja só leitura; "read-only": não escreve nada.
     */
    cautela?: { aprovacao: "on-request" | "untrusted"; sandbox: "workspace-write" | "read-only" };
    /** Etapa 23: o thread de uma tentativa anterior desta etapa, para continuar a conversa. */
    retomar?: string;
    /** Etapa 44: o modelo da etapa (vale deste turno em diante). "padrão" ou nada: o do plano. */
    modelo?: string;
    /** Etapa 23: o thread da etapa, assim que existe (`retomada`: é o de antes). */
    aoSessao?: (id: string, retomada: boolean) => void;
    /** Etapa 45: um comando ou uma mudança de arquivos do Codex (começou ou terminou). */
    aoItem?: (item: ItemDoCodex) => void;
    /** Etapa 45: a lista de afazeres do Codex (o plano dele), inteira a cada mudança. */
    aoAfazeres?: (itens: Afazer[]) => void;
    /** Etapa 45: o contexto ocupado pela conversa desta etapa. */
    aoContexto?: (contexto: ContextoOcupado) => void;
  }): Promise<{ texto: string; ms: number; sessao: string; retomada: boolean }>;
  fechar(): void;
}

/** Etapa 44: um modelo do Codex (o `model` é o que vai no turn/start). */
export interface ModeloDoCodex {
  id: string;
  nome: string;
  descricao?: string;
  padrao?: boolean;
}

/** Etapa 44: a resposta do model/list, lida com cuidado (o hub mostra só o que entende). */
export function modelosDoCodex(resposta: unknown): { modelos: ModeloDoCodex[]; proximo?: string } {
  const r = (resposta ?? {}) as { data?: unknown; nextCursor?: unknown };
  const lista = Array.isArray(r.data) ? r.data : [];
  const modelos: ModeloDoCodex[] = [];
  for (const item of lista) {
    const m = (item ?? {}) as { id?: unknown; model?: unknown; displayName?: unknown; description?: unknown; hidden?: unknown; isDefault?: unknown };
    const id = typeof m.model === "string" && m.model ? m.model : typeof m.id === "string" ? m.id : "";
    if (!id || m.hidden === true) continue;
    modelos.push({
      id,
      nome: typeof m.displayName === "string" && m.displayName ? m.displayName : id,
      ...(typeof m.description === "string" && m.description ? { descricao: m.description } : {}),
      ...(m.isDefault === true ? { padrao: true } : {}),
    });
  }
  return { modelos, ...(typeof r.nextCursor === "string" && r.nextCursor ? { proximo: r.nextCursor } : {}) };
}

/** Etapa 45: uma mudança de arquivo do Codex, com as linhas contadas. */
export interface ArquivoDoCodex {
  caminho: string;
  tipo: "criado" | "mudou" | "apagado";
  mais: number;
  menos: number;
  diff?: string;
}

/** Etapa 45: um comando ou uma mudança de arquivos do Codex, no formato do hub. `fim`: terminou. */
export type ItemDoCodex =
  | { tipo: "comando"; id: string; fim: boolean; comando: string; cwd?: string; ok: boolean; saida?: string; codigo?: number; acoes: AcaoDoComando[] }
  | { tipo: "arquivos"; id: string; fim: boolean; ok: boolean; mudancas: ArquivoDoCodex[] };

const textoOu = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

/** O que o comando fez, pelo `commandActions` (read, listFiles, search; o resto é "outro"). */
function acoesDoCodex(bruto: unknown): AcaoDoComando[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.flatMap((a): AcaoDoComando[] => {
    if (!a || typeof a !== "object") return [];
    const x = a as Record<string, unknown>;
    const tipo = x.type === "read" ? "ler" : x.type === "listFiles" || x.type === "list_files" ? "listar" : x.type === "search" ? "buscar" : "outro";
    return [{ tipo, ...(textoOu(x.path) ? { caminho: String(x.path) } : {}), ...(textoOu(x.name) ? { nome: String(x.name) } : {}), ...(textoOu(x.query) ? { busca: String(x.query) } : {}) }];
  });
}

/** O tipo da mudança: o `kind` vem como {type: "add"} (v2) ou, em versões antigas, como texto. */
function tipoDaMudanca(kind: unknown): ArquivoDoCodex["tipo"] {
  const t = typeof kind === "string" ? kind : kind && typeof kind === "object" ? (kind as { type?: unknown }).type : undefined;
  return t === "add" ? "criado" : t === "delete" ? "apagado" : "mudou";
}

/** As linhas de uma mudança: pelo diff, ou (arquivo novo ou apagado sem "@@") pelo conteúdo inteiro. */
function linhasDaMudanca(tipo: ArquivoDoCodex["tipo"], diff: string): { mais: number; menos: number } {
  if (/^@@ /m.test(diff) || tipo === "mudou") return linhasDoDiff(diff);
  return tipo === "criado" ? { mais: linhasDe(diff).length, menos: 0 } : { mais: 0, menos: linhasDe(diff).length };
}

/**
 * Etapa 45: um item do Codex que interessa à visão de terminal (os comandos e os arquivos). O
 * resto (o texto, o raciocínio, as ferramentas do hub) segue pelos caminhos de antes.
 */
export function itemDoCodex(bruto: unknown, fim: boolean): ItemDoCodex | undefined {
  if (!bruto || typeof bruto !== "object") return undefined;
  const i = bruto as Record<string, unknown>;
  const id = typeof i.id === "string" ? i.id : "";
  const status = String(i.status ?? "").replace(/_/g, "").toLowerCase();
  if (i.type === "commandExecution") {
    const comando = comandoLimpo(Array.isArray(i.command) ? i.command.map(String) : String(i.command ?? ""));
    const codigo = typeof i.exitCode === "number" ? i.exitCode : undefined;
    return {
      tipo: "comando",
      id,
      fim,
      comando,
      ...(textoOu(i.cwd) ? { cwd: String(i.cwd) } : {}),
      ok: fim ? status === "completed" && (codigo ?? 0) === 0 : true,
      ...(textoOu(i.aggregatedOutput) ? { saida: String(i.aggregatedOutput) } : {}),
      ...(codigo !== undefined ? { codigo } : {}),
      acoes: acoesDoCodex(i.commandActions),
    };
  }
  if (i.type === "fileChange") {
    const mudancas = (Array.isArray(i.changes) ? i.changes : []).flatMap((c): ArquivoDoCodex[] => {
      if (!c || typeof c !== "object") return [];
      const x = c as Record<string, unknown>;
      const caminho = textoOu(x.path);
      if (!caminho) return [];
      const tipo = tipoDaMudanca(x.kind);
      const diff = typeof x.diff === "string" ? x.diff : "";
      return [{ caminho, tipo, ...linhasDaMudanca(tipo, diff), ...(diff ? { diff: diff.slice(0, 4000) } : {}) }];
    });
    if (!mudancas.length) return undefined;
    return { tipo: "arquivos", id, fim, ok: fim ? status === "completed" : true, mudancas };
  }
  return undefined;
}

/** Etapa 45: o plano do Codex (turn/plan/updated) como a lista de afazeres. */
export function afazeresDoCodex(params: Record<string, unknown>): Afazer[] {
  const plano = Array.isArray(params.plan) ? params.plan : [];
  return plano.flatMap((p): Afazer[] => {
    const x = (p ?? {}) as { step?: unknown; status?: unknown };
    return typeof x.step === "string" && x.step.trim() ? [{ texto: x.step.trim(), estado: estadoDoAfazer(x.status) }] : [];
  });
}

/** Etapa 45: o contexto ocupado (o último pedido ao modelo) e a janela, do thread/tokenUsage/updated. */
export function contextoDoCodex(params: Record<string, unknown>): ContextoOcupado | undefined {
  const uso = (params.tokenUsage ?? {}) as { last?: Record<string, unknown>; total?: Record<string, unknown>; modelContextWindow?: unknown };
  const ultimo = uso.last ?? uso.total ?? {};
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const usados = num(ultimo.totalTokens) || num(ultimo.inputTokens) + num(ultimo.outputTokens);
  if (!usados) return undefined;
  const janela = num(uso.modelContextWindow);
  return { usados, ...(janela ? { janela } : {}) };
}

/** Uma ferramenta do hub, no formato do dynamicTools do Codex. */
export interface FerramentaDoCodex {
  nome: string;
  descricao: string;
  esquema: Record<string, unknown>;
}

type Mensagem = { id?: number | string; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { message?: string } };

/** O comando do Codex: `codex`, ou o que HUBAGENTES_CODEX disser (os testes usam um Codex de mentira). */
function comandoPadrao(): string[] {
  const env = process.env.HUBAGENTES_CODEX;
  return env ? (JSON.parse(env) as string[]) : ["codex"];
}

/**
 * Etapa 42: `comando` pode ser uma função (o arquivo que o hub escolheu, clis.ts). Se a cópia
 * mudar, o app-server aberto fecha e abre com a nova, quando estiver parado (sem etapa nem login).
 */
export function criarCodex(qual: string[] | (() => string[]) = comandoPadrao()): CodexDoHub {
  const comandoAgora = () => (typeof qual === "function" ? qual() : qual);
  let processo: ChildProcessWithoutNullStreams | null = null;
  let pronto: Promise<void> | null = null;
  /** O comando do app-server aberto, e quantas etapas estão rodando nele. */
  let doProcesso = "";
  let ativos = 0;
  let proximoId = 1;
  const esperando = new Map<number | string, { ok: (r: unknown) => void; falha: (e: Error) => void }>();
  const ouvintes = new Set<(m: Mensagem) => void>();
  /** Pedidos do Codex ao hub (aprovações), por thread. */
  const aprovadores = new Map<string, (m: Mensagem, sinal: AbortSignal) => Promise<unknown>>();
  /** D50: as ferramentas do hub que o Codex chama (item/tool/call), por thread. */
  const ferramentasDe = new Map<string, (m: Mensagem, sinal: AbortSignal) => Promise<unknown>>();
  /** Aprovações ainda sem resposta: o Codex pode desistir delas (serverRequest/resolved, fim do turno). */
  const abertas = new Map<string, { threadId: string; controle: AbortController }>();
  /** Etapa 23: os threads deste processo, com o que foi combinado no thread/start (para continuar só se nada mudou). */
  const threads = new Map<string, string>();

  const escrever = (m: Mensagem) => processo?.stdin.write(`${JSON.stringify(m)}\n`);

  function pedir<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    const id = proximoId++;
    return new Promise<T>((ok, falha) => {
      esperando.set(id, { ok: ok as (r: unknown) => void, falha });
      escrever({ id, method, params });
    });
  }

  function iniciar(): Promise<void> {
    const comando = comandoAgora();
    if (pronto && processo && doProcesso !== JSON.stringify(comando) && ativos === 0 && esperando.size === 0 && ouvintes.size === 0) {
      threads.clear();
      encerrarProcesso(processo);
      processo = null;
      pronto = null;
    }
    if (pronto) return pronto;
    doProcesso = JSON.stringify(comando);
    pronto = new Promise<void>((ok, falha) => {
      const [programa, ...args] = comandoParaRodar(comando);
      const filho = spawn(programa!, [...args, "app-server"], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
      processo = filho;
      filho.on("error", (e) => {
        pronto = null;
        processo = null;
        falha(new Error(/ENOENT/.test(e.message) ? "O Codex não está instalado." : e.message));
      });
      filho.on("exit", () => {
        pronto = null;
        processo = null;
        threads.clear();
        for (const e of esperando.values()) e.falha(new ErroMotor("resposta", "O Codex fechou no meio."));
        esperando.clear();
      });
      filho.stderr.on("data", () => undefined);
      createInterface({ input: filho.stdout }).on("line", (linha) => {
        let m: Mensagem;
        try {
          m = JSON.parse(linha) as Mensagem;
        } catch {
          return;
        }
        if (m.id !== undefined && m.method) {
          // Pedido do Codex para o hub: uma aprovação ou, desde a D50, uma ferramenta do hub.
          const threadId = String(m.params?.threadId ?? "");
          const ferramenta = m.method === "item/tool/call";
          const aprovador = ferramenta ? ferramentasDe.get(threadId) : aprovadores.get(threadId);
          if (!aprovador) {
            escrever({
              id: m.id,
              result: ferramenta ? { contentItems: [{ type: "inputText", text: "Esta ferramenta não está disponível nesta conversa." }], success: false } : { decision: "decline" },
            });
            return;
          }
          const controle = new AbortController();
          abertas.set(String(m.id), { threadId, controle });
          void aprovador(m, controle.signal).then((result) => {
            if (!abertas.delete(String(m.id))) return; // o Codex já desistiu: não responde
            escrever({ id: m.id, result });
          });
          return;
        }
        if (m.method === "serverRequest/resolved") {
          const id = String(m.params?.requestId ?? "");
          abertas.get(id)?.controle.abort();
          abertas.delete(id);
        }
        if (m.id !== undefined) {
          const e = esperando.get(m.id);
          esperando.delete(m.id);
          if (m.error) e?.falha(new Error(m.error.message ?? "erro do Codex"));
          else e?.ok(m.result);
          return;
        }
        for (const o of ouvintes) o(m);
      });
      pedir("initialize", { clientInfo: { name: "hubagentes", title: "hubagentes", version: VERSAO }, capabilities: { experimentalApi: true } })
        .then(() => {
          escrever({ method: "initialized", params: {} });
          ok();
        })
        .catch(falha);
    });
    return pronto;
  }

  return {
    async detectar() {
      const [programa, ...args] = comandoParaRodar(comandoAgora());
      return new Promise((ok) => {
        const filho = spawn(programa!, [...args, "--version"], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
        let saida = "";
        const relogio = setTimeout(() => encerrarProcesso(filho), 8_000);
        filho.stdout.on("data", (d: Buffer) => (saida += d.toString()));
        filho.on("error", () => (clearTimeout(relogio), ok({ instalado: false })));
        filho.on("close", (codigo) => {
          clearTimeout(relogio);
          ok(codigo === 0 ? { instalado: true, versao: saida.trim().split(/\s+/).at(-1) ?? "" } : { instalado: false });
        });
      });
    },

    async conta() {
      await iniciar();
      const r = await pedir<{ account: { type?: string; email?: string | null; planType?: string | null } | null }>("account/read", {});
      const tipo = r.account?.type === "chatgpt" || r.account?.type === "apiKey" ? r.account.type : null;
      return { tipo, email: r.account?.email ?? null, plano: r.account?.planType ?? null };
    },

    async entrar(aoTerminar) {
      await iniciar();
      const r = await pedir<{ loginId: string; authUrl: string }>("account/login/start", { type: "chatgpt" });
      const ouvir = (m: Mensagem) => {
        if (m.method !== "account/login/completed" || (m.params?.loginId && m.params.loginId !== r.loginId)) return;
        ouvintes.delete(ouvir);
        aoTerminar(m.params?.success === true, typeof m.params?.error === "string" ? m.params.error : undefined);
      };
      ouvintes.add(ouvir);
      return { authUrl: r.authUrl };
    },

    async sair() {
      await iniciar();
      await pedir("account/logout", {});
    },

    async modelos() {
      await iniciar();
      const todos: ModeloDoCodex[] = [];
      let cursor: string | undefined;
      // Poucas páginas bastam (a lista de uma conta é curta); o limite evita um laço sem fim.
      for (let pagina = 0; pagina < 5; pagina++) {
        const r = modelosDoCodex(await pedir("model/list", { limit: 100, ...(cursor ? { cursor } : {}) }));
        for (const m of r.modelos) if (!todos.some((t) => t.id === m.id)) todos.push(m);
        if (!r.proximo) break;
        cursor = r.proximo;
      }
      return todos;
    },

    async rodar(op) {
      ativos++;
      try {
        return await rodarJa(op);
      } finally {
        ativos--;
      }
    },

    fechar() {
      threads.clear();
      if (processo) encerrarProcesso(processo);
      processo = null;
      pronto = null;
    },
  };

  async function rodarJa(op: Parameters<CodexDoHub["rodar"]>[0]): ReturnType<CodexDoHub["rodar"]> {
      await iniciar();
      const inicio = Date.now();
      const assinatura = JSON.stringify({
        cwd: op.cwd,
        cautela: op.cautela ?? null,
        instrucoes: op.instrucoes,
        ferramentas: (op.ferramentas ?? []).map((f) => f.nome).sort(),
      });
      const novoThread = async () => {
        const { thread } = await pedir<{ thread: { id: string } }>("thread/start", {
          cwd: op.cwd,
          approvalPolicy: op.cautela?.aprovacao ?? "on-request",
          sandbox: op.cautela?.sandbox ?? "workspace-write",
          ephemeral: true,
          developerInstructions: op.instrucoes,
          ...(op.ferramentas?.length
            ? { dynamicTools: op.ferramentas.map((f) => ({ type: "function", name: f.nome, description: f.descricao, inputSchema: f.esquema })) }
            : {}),
        });
        threads.set(thread.id, assinatura);
        return thread.id;
      };
      // D115: os arquivos de cada mudança pedida (item/started vem antes do pedido de aprovação).
      const mudancasPedidas = new Map<string, string[]>();
      // Etapa 23: continua o thread de antes só se ele é deste Codex e nada mudou na etapa.
      let retomada = !!op.retomar && threads.get(op.retomar) === assinatura;
      let threadId = retomada ? op.retomar! : await novoThread();

      const ligar = (id: string) => {
        if (op.ferramentas?.length && op.executar) {
          const executar = op.executar;
          ferramentasDe.set(id, async (m) => {
            const p = m.params ?? {};
            const argumentos = p.arguments && typeof p.arguments === "object" ? (p.arguments as Record<string, unknown>) : {};
            try {
              const texto = await executar(String(p.tool ?? ""), argumentos);
              return { contentItems: [{ type: "inputText", text: texto }], success: true };
            } catch (erro) {
              return { contentItems: [{ type: "inputText", text: erro instanceof Error ? erro.message : String(erro) }], success: false };
            }
          });
        }
        aprovadores.set(id, async (m, sinal) => {
          const p = m.params ?? {};
          const motivo = textoOu(p.reason);
          if (m.method === "item/permissions/requestApproval") {
            // D115: o Codex pede acesso a pastas (ou à rede) antes de usar. Vale para o resto do turno.
            const { caminhos, completo } = caminhosDoAcesso(p.permissions);
            const ok = await op.perguntar(
              {
                tipo: "acesso",
                motivo: motivo ?? "o Codex pede acesso para continuar",
                detalhe: caminhos.map((c) => `${c.escrever ? "escrever em" : "ler"} ${c.caminho}`).join("\n"),
                cwd: textoOu(p.cwd) ?? op.cwd,
                caminhos,
                ...(completo ? {} : { incompleto: true }),
              },
              sinal,
            );
            const { network, fileSystem } = (p.permissions ?? {}) as { network?: unknown; fileSystem?: unknown };
            return { permissions: ok ? { ...(network ? { network } : {}), ...(fileSystem ? { fileSystem } : {}) } : {}, scope: "turn" };
          }
          if (m.method === "item/fileChange/requestApproval") {
            const raiz = textoOu(p.grantRoot);
            const caminhos = [...(mudancasPedidas.get(String(p.itemId ?? "")) ?? []), ...(raiz ? [raiz] : [])].map((caminho) => ({ caminho, escrever: true }));
            const ok = await op.perguntar({ tipo: "arquivos", motivo: motivo ?? "o Codex quer mudar arquivos", detalhe: caminhos.map((c) => c.caminho).join("\n"), cwd: op.cwd, caminhos }, sinal);
            return { decision: ok ? "accept" : "decline" };
          }
          const comando = comandoLimpo(Array.isArray(p.command) ? p.command.map(String) : String(p.command ?? ""));
          const humano = p.kind === "humanCommand";
          const ok = await op.perguntar(
            { tipo: "comando", motivo: motivo ?? "o Codex quer rodar um comando", detalhe: `$ ${comando}`, cwd: textoOu(p.cwd) ?? op.cwd, comando, ...(humano ? { humano: true } : {}) },
            sinal,
          );
          return { decision: ok ? "accept" : "decline" };
        });
        op.aoSessao?.(id, retomada);
      };
      const desligar = (id: string) => {
        aprovadores.delete(id);
        ferramentasDe.delete(id);
        // Turno acabou com aprovação sem resposta: some da caixa do hub.
        for (const [pedidoId, a] of abertas) {
          if (a.threadId !== id) continue;
          a.controle.abort();
          abertas.delete(pedidoId);
        }
      };
      ligar(threadId);
      try {
        return await new Promise<{ texto: string; ms: number; sessao: string; retomada: boolean }>((ok, falha) => {
          let parcial = "";
          let final = "";
          const ouvir = (m: Mensagem) => {
            const p = m.params ?? {};
            if (p.threadId !== threadId) return;
            if (m.method === "item/agentMessage/delta" && typeof p.delta === "string") {
              parcial += p.delta;
              op.aoTexto?.(p.delta);
            } else if (m.method === "item/started" || m.method === "item/completed") {
              // Etapa 45: os comandos e os arquivos do próprio Codex chegam ao hub (a conversa e o terminal).
              const doCodex = itemDoCodex(p.item, m.method === "item/completed");
              if (doCodex?.tipo === "arquivos" && !doCodex.fim) mudancasPedidas.set(doCodex.id, doCodex.mudancas.map((x) => x.caminho));
              if (doCodex) op.aoItem?.(doCodex);
              const item = p.item as { type?: string; text?: string; phase?: string } | undefined;
              if (m.method === "item/completed" && item?.type === "agentMessage" && item.text && (item.phase !== "commentary" || !final)) final = item.text;
            } else if (m.method === "turn/plan/updated") {
              op.aoAfazeres?.(afazeresDoCodex(p));
            } else if (m.method === "thread/tokenUsage/updated") {
              const c = contextoDoCodex(p);
              if (c) op.aoContexto?.(c);
            } else if (m.method === "turn/completed") {
              ouvintes.delete(ouvir);
              const turno = p.turn as { status?: string; error?: unknown } | undefined;
              if (turno?.status === "completed") ok({ texto: (final || parcial).trim(), ms: Date.now() - inicio, sessao: threadId, retomada });
              else falha(erroDoTurno(turno));
            }
          };
          ouvintes.add(ouvir);
          op.sinal?.addEventListener("abort", () => {
            ouvintes.delete(ouvir);
            void pedir("turn/interrupt", { threadId }).catch(() => undefined);
            falha(new DOMException("parado", "AbortError"));
          }, { once: true });
          const comecar = () =>
            pedir("turn/start", {
              threadId,
              input: [{ type: "text", text: retomada ? pedidoAoRetomar(op.pedido) : op.pedido }],
              ...(op.modelo && op.modelo !== "padrão" ? { model: op.modelo } : {}),
            }).catch(async (e: unknown) => {
              // O thread de antes não existe mais no Codex: começa outro, com o pedido de sempre.
              if (retomada && !op.sinal?.aborted) {
                threads.delete(threadId);
                desligar(threadId);
                retomada = false;
                try {
                  threadId = await novoThread();
                  ligar(threadId);
                  return void comecar();
                } catch (outro) {
                  e = outro;
                }
              }
              ouvintes.delete(ouvir);
              falha(e instanceof Error ? e : new Error(String(e)));
            });
          void comecar();
        });
      } finally {
        desligar(threadId);
      }
  }
}
