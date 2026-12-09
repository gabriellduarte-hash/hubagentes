// Os tipos do hubagentes-mcp.mjs (SDK do hubagentes, Etapa 14). O editor usa este arquivo para
// completar e conferir o código do pacote; o hub não lê.

/** O que cada chamada recebe, além da entrada. */
export interface Contexto {
  /** O id do pacote (com.empresa.tool.nome). */
  readonly pacote: string;
  /** A pasta de dados do pacote: o único lugar onde o código pode escrever. */
  readonly pasta: string;
  /** Os endereços que o codigo.yaml declara (o resto da rede é bloqueado). */
  readonly rede: readonly string[];
  /** Cancelada quando o hub cancela a chamada ou fecha a conversa. */
  readonly sinal: AbortSignal;
  /**
   * O valor de uma credencial, pela variável declarada no codigo.yaml. Sem valor, a chamada para
   * com uma mensagem dizendo onde guardar.
   */
  credencial(variavel: string): string;
  /** Avisa o andamento (só chega se o hub pediu progresso). */
  progresso(feito: number, total?: number, mensagem?: string): void;
  /** Escreve na saída de erro (a saída padrão é o canal do protocolo). */
  log(...partes: unknown[]): void;
}

/** Um esquema JSON simples, como o MCP usa para a entrada das ferramentas. */
export interface Esquema {
  type?: "string" | "number" | "integer" | "boolean" | "array" | "object" | "null" | readonly string[];
  description?: string;
  properties?: Record<string, Esquema>;
  required?: readonly string[];
  additionalProperties?: boolean;
  enum?: readonly unknown[];
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  items?: Esquema;
  minItems?: number;
  maxItems?: number;
  [outra: string]: unknown;
}

export interface Ferramenta<Entrada = any> {
  titulo?: string;
  descricao: string;
  /** O esquema da entrada (type: "object"). O ajudante confere antes de chamar. */
  entrada?: Esquema;
  /**
   * Faz o trabalho. Devolva um texto (ou um objeto, que vira JSON). Para um erro que a pessoa
   * vai ler, lance ErroDaFerramenta.
   */
  executar(entrada: Entrada, contexto: Contexto): unknown | Promise<unknown>;
}

export interface OpcoesDoServidor {
  nome: string;
  versao: string;
  ferramentas: Record<string, Ferramenta>;
  /** Um texto para o cliente MCP sobre o servidor (opcional). */
  instrucoes?: string;
  /** Para testes: de onde ler e para onde escrever (padrão: a entrada e a saída padrão). */
  entrada?: NodeJS.ReadableStream;
  saida?: NodeJS.WritableStream;
}

export declare const VERSAO_DO_AJUDANTE: string;

/** Um erro para a pessoa ler: a mensagem vai como está. */
export declare class ErroDaFerramenta extends Error {
  constructor(mensagem: string);
}

/** Confere um valor contra o esquema. Devolve os problemas (vazio: está certo). */
export declare function validarEntrada(esquema: Esquema | undefined, valor: unknown, onde?: string): string[];

/** Liga o servidor MCP do pacote, pela entrada e saída padrão. */
export declare function servir(opcoes: OpcoesDoServidor): { fechar(): void };
