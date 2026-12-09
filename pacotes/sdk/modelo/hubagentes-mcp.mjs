// hubagentes-mcp.mjs: o ajudante de servidor MCP do SDK do hubagentes (Etapa 14).
//
// Um arquivo só, sem dependências, para o código de pacotes tool e integration. O
// `hubagentes criar` copia este arquivo para a pasta do pacote; o seu servidor importa daqui:
//
//   import { servir, ErroDaFerramenta } from "./hubagentes-mcp.mjs";
//
//   servir({
//     nome: "meu-pacote",
//     versao: "1.0.0",
//     ferramentas: {
//       contar_palavras: {
//         descricao: "Conta as palavras de um texto.",
//         entrada: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] },
//         executar: ({ texto }) => `${texto.split(/\s+/).filter(Boolean).length} palavras`,
//       },
//     },
//   });
//
// O hub roda o pacote num processo separado: o Node em modo de permissões (lê só a pasta do
// pacote, escreve só na pasta de dados dele), sem outros programas, com limite de tempo e de
// memória, e com a rede só para os endereços do codigo.yaml. Este arquivo cuida do protocolo
// (MCP por stdio: JSON-RPC 2.0, uma mensagem por linha), confere a entrada pelo esquema e
// transforma o que a ferramenta devolve na resposta que o hub mostra ao agente.
//
// A saída padrão é o canal do protocolo: console.log vai para a saída de erro, que o hub guarda
// para mostrar por que o código parou.
import { createInterface } from "node:readline";

export const VERSAO_DO_AJUDANTE = "1.0.0";

/** As versões do protocolo MCP que este ajudante fala (a primeira é a preferida). */
const PROTOCOLOS = ["2025-06-18", "2025-03-26", "2024-11-05", "2025-11-25"];

/** Um erro para a pessoa ler: a mensagem vai como está, sem "Falhou:" na frente. */
export class ErroDaFerramenta extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = "ErroDaFerramenta";
  }
}

const TIPOS = {
  string: (v) => typeof v === "string",
  number: (v) => typeof v === "number" && Number.isFinite(v),
  integer: (v) => Number.isInteger(v),
  boolean: (v) => typeof v === "boolean",
  array: (v) => Array.isArray(v),
  object: (v) => typeof v === "object" && v !== null && !Array.isArray(v),
  null: (v) => v === null,
};

const NOMES_DOS_TIPOS = {
  string: "um texto",
  number: "um número",
  integer: "um número inteiro",
  boolean: "verdadeiro ou falso",
  array: "uma lista",
  object: "um objeto",
  null: "nulo",
};

/**
 * Confere um valor contra um esquema JSON simples: type, properties, required,
 * additionalProperties, enum, minLength, maxLength, minimum, maximum, items, minItems, maxItems.
 * Devolve os problemas (vazio: está certo).
 */
export function validarEntrada(esquema, valor, onde = "entrada") {
  const problemas = [];
  if (!esquema || typeof esquema !== "object") return problemas;
  const tipos = esquema.type === undefined ? [] : Array.isArray(esquema.type) ? esquema.type : [esquema.type];
  if (tipos.length && !tipos.some((t) => TIPOS[t]?.(valor))) {
    problemas.push(`${onde}: esperava ${tipos.map((t) => NOMES_DOS_TIPOS[t] ?? t).join(" ou ")}`);
    return problemas;
  }
  if (Array.isArray(esquema.enum) && !esquema.enum.some((e) => e === valor)) {
    problemas.push(`${onde}: use um destes: ${esquema.enum.map((e) => JSON.stringify(e)).join(", ")}`);
  }
  if (typeof valor === "string") {
    if (typeof esquema.minLength === "number" && valor.length < esquema.minLength) problemas.push(`${onde}: precisa de pelo menos ${esquema.minLength} caractere(s)`);
    if (typeof esquema.maxLength === "number" && valor.length > esquema.maxLength) problemas.push(`${onde}: passa de ${esquema.maxLength} caracteres`);
  }
  if (typeof valor === "number") {
    if (typeof esquema.minimum === "number" && valor < esquema.minimum) problemas.push(`${onde}: o mínimo é ${esquema.minimum}`);
    if (typeof esquema.maximum === "number" && valor > esquema.maximum) problemas.push(`${onde}: o máximo é ${esquema.maximum}`);
  }
  if (Array.isArray(valor)) {
    if (typeof esquema.minItems === "number" && valor.length < esquema.minItems) problemas.push(`${onde}: precisa de pelo menos ${esquema.minItems} item(ns)`);
    if (typeof esquema.maxItems === "number" && valor.length > esquema.maxItems) problemas.push(`${onde}: passa de ${esquema.maxItems} itens`);
    if (esquema.items) valor.forEach((item, i) => problemas.push(...validarEntrada(esquema.items, item, `${onde}[${i}]`)));
  }
  if (TIPOS.object(valor)) {
    const propriedades = esquema.properties && typeof esquema.properties === "object" ? esquema.properties : {};
    for (const nome of Array.isArray(esquema.required) ? esquema.required : []) {
      if (valor[nome] === undefined) problemas.push(`${onde === "entrada" ? "" : `${onde}.`}${nome}: obrigatório`);
    }
    for (const [nome, v] of Object.entries(valor)) {
      const caminho = onde === "entrada" ? nome : `${onde}.${nome}`;
      if (propriedades[nome]) problemas.push(...validarEntrada(propriedades[nome], v, caminho));
      else if (esquema.additionalProperties === false) problemas.push(`${caminho}: não existe nesta ferramenta`);
    }
  }
  return problemas;
}

/** O que a ferramenta devolveu, como conteúdo MCP (texto). */
function comoConteudo(valor) {
  if (valor === undefined || valor === null || valor === "") return [{ type: "text", text: "(feito, sem resposta)" }];
  if (typeof valor === "string") return [{ type: "text", text: valor }];
  if (typeof valor === "number" || typeof valor === "boolean") return [{ type: "text", text: String(valor) }];
  return [{ type: "text", text: JSON.stringify(valor, null, 2) }];
}

const mensagemDe = (erro) => {
  if (erro instanceof ErroDaFerramenta) return erro.message;
  const causa = erro?.cause?.message ? ` (${erro.cause.message})` : "";
  return `Falhou: ${erro?.message ?? String(erro)}${causa}`;
};

/**
 * Liga o servidor MCP do pacote. As ferramentas daqui são as que o hub encontra; os agentes
 * recebem só as que o codigo.yaml declara, com o título e a descrição de lá.
 */
export function servir(opcoes) {
  const { nome, versao, ferramentas, instrucoes } = opcoes ?? {};
  if (!nome || !versao || !ferramentas || typeof ferramentas !== "object") {
    throw new Error("servir() precisa de nome, versao e ferramentas");
  }
  for (const [id, f] of Object.entries(ferramentas)) {
    if (!/^[a-z][a-z0-9_]{0,40}$/.test(id)) throw new Error(`O nome da ferramenta "${id}" não serve: use minúsculas, números e sublinhado.`);
    if (typeof f?.executar !== "function") throw new Error(`A ferramenta ${id} precisa de executar(entrada, contexto).`);
  }
  const entrada = opcoes.entrada ?? process.stdin;
  const saida = opcoes.saida ?? process.stdout;
  const usandoOProcesso = !opcoes.saida;
  if (usandoOProcesso) {
    // A saída padrão é do protocolo: o que o código escrever com console.log vai para a de erro.
    const paraErro = (...partes) => console.error(...partes);
    console.log = paraErro;
    console.info = paraErro;
    console.debug = paraErro;
  }

  const emAndamento = new Map();
  let fechado = false;
  const escrever = (mensagem) => {
    if (!fechado) saida.write(`${JSON.stringify({ jsonrpc: "2.0", ...mensagem })}\n`);
  };

  const rede = (() => {
    try {
      return JSON.parse(process.env.HUBAGENTES_REDE ?? "[]");
    } catch {
      return [];
    }
  })();

  function contexto(pedido, sinal) {
    const token = pedido.params?._meta?.progressToken;
    return {
      pacote: process.env.HUBAGENTES_PACOTE ?? nome,
      pasta: process.cwd(),
      rede,
      sinal,
      credencial(variavel) {
        const valor = process.env[variavel];
        if (!valor) throw new ErroDaFerramenta(`Falta a credencial ${variavel}: guarde na página Extensões do hub (no teste, use --credencial).`);
        return valor;
      },
      progresso(feito, total, mensagem) {
        if (token === undefined || sinal.aborted) return;
        escrever({ method: "notifications/progress", params: { progressToken: token, progress: feito, ...(total !== undefined ? { total } : {}), ...(mensagem ? { message: String(mensagem) } : {}) } });
      },
      log: (...partes) => console.error(...partes),
    };
  }

  async function chamar(pedido) {
    const { name, arguments: argumentos = {} } = pedido.params ?? {};
    const f = Object.hasOwn(ferramentas, name) ? ferramentas[name] : undefined;
    if (!f) return { content: comoConteudo(`Ferramenta desconhecida: ${name}`), isError: true };
    const problemas = validarEntrada(f.entrada ?? { type: "object" }, argumentos);
    if (problemas.length) return { content: comoConteudo(`Entrada inválida: ${problemas.join("; ")}`), isError: true };
    const controle = new AbortController();
    emAndamento.set(pedido.id, controle);
    try {
      const valor = await f.executar(argumentos, contexto(pedido, controle.signal));
      return { content: comoConteudo(valor) };
    } catch (erro) {
      return { content: comoConteudo(mensagemDe(erro)), isError: true };
    } finally {
      emAndamento.delete(pedido.id);
    }
  }

  /** Pedidos cancelados pelo hub: a resposta deles não sai (é o que o protocolo pede). */
  const cancelados = new Set();

  async function responder(pedido) {
    const { id, method, params } = pedido;
    if (id === undefined) return; // notificações, como notifications/initialized
    if (method === "initialize") {
      const pedida = params?.protocolVersion;
      return escrever({
        id,
        result: {
          protocolVersion: PROTOCOLOS.includes(pedida) ? pedida : PROTOCOLOS[0],
          capabilities: { tools: {} },
          serverInfo: { name: nome, version: versao },
          ...(instrucoes ? { instructions: instrucoes } : {}),
        },
      });
    }
    if (method === "ping") return escrever({ id, result: {} });
    if (method === "tools/list") {
      const lista = Object.entries(ferramentas).map(([nomeDaFerramenta, f]) => ({
        name: nomeDaFerramenta,
        ...(f.titulo ? { title: f.titulo } : {}),
        description: f.descricao ?? "",
        inputSchema: f.entrada ?? { type: "object", properties: {} },
      }));
      return escrever({ id, result: { tools: lista } });
    }
    if (method === "tools/call") {
      const resultado = await chamar(pedido);
      if (cancelados.delete(id)) return;
      return escrever({ id, result: resultado });
    }
    escrever({ id, error: { code: -32601, message: `Método desconhecido: ${method}` } });
  }

  const leitor = createInterface({ input: entrada });
  leitor.on("line", (linha) => {
    if (!linha.trim()) return;
    let pedido;
    try {
      pedido = JSON.parse(linha);
    } catch {
      return escrever({ id: null, error: { code: -32700, message: "Mensagem que não é JSON" } });
    }
    if (pedido?.method === "notifications/cancelled") {
      const alvo = pedido.params?.requestId;
      const controle = emAndamento.get(alvo);
      if (controle) {
        cancelados.add(alvo);
        controle.abort(new Error("cancelado pelo hub"));
      }
      return;
    }
    responder(pedido).catch((erro) => {
      if (pedido?.id !== undefined) escrever({ id: pedido.id, error: { code: -32603, message: mensagemDe(erro) } });
    });
  });

  const fechar = () => {
    if (fechado) return;
    fechado = true;
    for (const c of emAndamento.values()) c.abort(new Error("o hub fechou a conversa"));
    leitor.close();
  };
  leitor.on("close", () => {
    fechar();
    // O hub fechou a conversa: o processo sai, mesmo com algo pendente segurando.
    if (usandoOProcesso) setTimeout(() => process.exit(0), 200).unref();
  });
  return { fechar };
}
