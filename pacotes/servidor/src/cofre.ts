/**
 * Onde o hub guarda as chaves das IAs (D25).
 *
 * - **Cofre do sistema** (padrão): GNOME Keyring / KWallet no Linux, Credential Manager no
 *   Windows, Keychain no macOS, pelo @napi-rs/keyring (MIT).
 * - **Arquivo protegido** (reserva): `<pasta de dados>/chaves.json`, legível só pelo seu
 *   usuário (permissão 600), como fazem o gh e o npm. Usado quando o sistema não tem cofre,
 *   ou à força com HUBAGENTES_COFRE=arquivo (os testes usam assim, numa pasta temporária).
 *
 * As chaves nunca vão para o espaco.json, para o arquivo exportado nem para a API: o painel
 * só fica sabendo QUAIS IAs estão conectadas (`conexoes.json`, sem segredo).
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

/** IAs sem chave no hub: no computador (Ollama) ou pelo login do programa da pessoa (Codex, Claude Code, D39). */
const semChave = (provedor: string) => provedor === "ollama" || provedor === "codex" || provedor === "claude_code" || provedor === "antigravity" || provedor === "grok";
import { type Provedor, ProvedorMotor } from "@hubagentes/nucleo";

export type OndeGuarda = "sistema" | "arquivo";

/** O que o cofre guarda: as IAs e os serviços das ferramentas (a busca na web, etapa 6). */
/** D45: "google_cliente" é o segredo (opcional) do cliente OAuth do Google. */
/** D64: "google_mcp" é o refresh token do Google da pessoa; "google_mcp_segredo", o segredo do cliente dela. */
/** Etapa 13: "pacote:<id>:<credencial>" é uma credencial que a pessoa deu a uma integração instalada. */
/** D124: "webhook:<gatilho>" é o hash da chave do webhook de uma tarefa (a chave em si não fica guardada). */
export type IdCofre = Provedor | "tavily" | "email" | "github_api" | "google_cliente" | "google_mcp" | "google_mcp_segredo" | `pacote:${string}` | `mcp:${string}` | `webhook:${string}` | `fluxo:${string}`;
const SERVICOS = new Set(["tavily", "email", "github_api", "google_cliente", "google_mcp", "google_mcp_segredo"]);
const DE_PACOTE = /^pacote:[a-z0-9.-]+:[a-z0-9_]+$/;
/** Etapa 20 (D81): o login OAuth de um servidor MCP de fora (tokens e cliente). */
const DE_MCP = /^mcp:[a-z0-9_-]{1,24}:(acesso|renovar|cliente)$/;
const DE_WEBHOOK = /^webhook:[A-Za-z0-9_-]{1,64}$/;
/** D129: a chave de um fluxo do n8n (o que vai no cabeçalho Authorization). */
const DE_FLUXO = /^fluxo:[a-z0-9_]{1,40}$/;
const eIdCofre = (x: string): x is IdCofre => SERVICOS.has(x) || DE_PACOTE.test(x) || DE_MCP.test(x) || DE_WEBHOOK.test(x) || DE_FLUXO.test(x) || ProvedorMotor.safeParse(x).success;

/** Onde o cofre guarda a credencial `credencial` do pacote `pacote` (Etapa 13). */
export const chaveDaCredencial = (pacote: string, credencial: string): IdCofre => `pacote:${pacote}:${credencial}`;

/** Etapa 14: as credenciais dos pacotes, para o código das extensões (o SDK não vê o cofre). */
export const credencialDoCofre = (cofre: Pick<Cofre, "chave">) => (pacote: string, credencial: string) => cofre.chave(chaveDaCredencial(pacote, credencial));

export interface ConexaoIa {
  provedor: IdCofre;
  desde: string;
  onde: OndeGuarda;
}

export interface Cofre {
  /** A chave da IA, ou undefined se não está conectada. Local (Ollama): "". */
  chave(provedor: IdCofre): string | undefined;
  guardar(provedor: IdCofre, chave: string): ConexaoIa;
  apagar(provedor: IdCofre): void;
  /** Só as IAs (os serviços, como a busca, ficam de fora). */
  conexoes(): (ConexaoIa & { provedor: Provedor })[];
}

const SERVICO = "hubagentes";

/** D132: as IAs que saíram do hub. A conexão e a chave guardada delas somem quando o hub abre. */
const SAIRAM = new Set(["groq"]);

interface EntradaCofre {
  setPassword(senha: string): void;
  getPassword(): string | null | undefined;
  deletePassword(): boolean | void;
}
type ConstrutorEntrada = new (servico: string, conta: string) => EntradaCofre;

/** O cofre do sistema, se existir e responder. */
function cofreDoSistema(): ConstrutorEntrada | undefined {
  try {
    const { Entry } = createRequire(import.meta.url)("@napi-rs/keyring") as { Entry: ConstrutorEntrada };
    // Sonda: sem serviço de segredos (servidor sem tela, por exemplo), isto lança.
    new Entry(SERVICO, "sonda").getPassword();
    return Entry;
  } catch {
    return undefined;
  }
}

function lerJson<T>(caminho: string, vazio: T): T {
  try {
    return existsSync(caminho) ? (JSON.parse(readFileSync(caminho, "utf8")) as T) : vazio;
  } catch {
    return vazio;
  }
}

/** Grava trocando o arquivo de uma vez, já com a permissão certa. */
function gravarJson(caminho: string, valor: unknown, modo: number) {
  const tmp = `${caminho}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(valor, null, 2)}\n`, { mode: modo });
  renameSync(tmp, caminho);
  try {
    chmodSync(caminho, modo);
  } catch {
    // Windows ignora o modo; lá o arquivo fica na pasta do usuário.
  }
}

export function criarCofre(pasta: string, preferencia = process.env.HUBAGENTES_COFRE): Cofre {
  mkdirSync(pasta, { recursive: true });
  const arquivoConexoes = join(pasta, "conexoes.json");
  const arquivoChaves = join(pasta, "chaves.json");
  // O cofre do sistema só é procurado quando precisa (os testes nunca encostam nele).
  let procurado = false;
  let construtor: ConstrutorEntrada | undefined;
  const entrada = () => {
    if (!procurado) {
      procurado = true;
      construtor = preferencia === "arquivo" ? undefined : cofreDoSistema();
    }
    return construtor;
  };
  const memoria = new Map<IdCofre, string>();

  const lerConexoes = () => {
    const bruto = lerJson<Record<string, Omit<ConexaoIa, "provedor">>>(arquivoConexoes, {});
    return Object.entries(bruto)
      .filter(([p]) => eIdCofre(p))
      .map(([p, c]) => ({ provedor: p as IdCofre, desde: c.desde, onde: c.onde }));
  };
  const gravarConexoes = (lista: ConexaoIa[]) =>
    gravarJson(arquivoConexoes, Object.fromEntries(lista.map(({ provedor, ...c }) => [provedor, c])), 0o644);

  const chavesDoArquivo = () => lerJson<Record<string, string>>(arquivoChaves, {});

  const cofre: Cofre = {
    chave(provedor) {
      const conexao = lerConexoes().find((c) => c.provedor === provedor);
      if (!conexao) return undefined;
      if (semChave(provedor)) return ""; // no computador, ou pelo login do Codex / do Claude Code: não tem chave
      if (memoria.has(provedor)) return memoria.get(provedor);
      let chave: string | null | undefined;
      const Entrada = entrada();
      if (conexao.onde === "sistema" && Entrada) {
        try {
          chave = new Entrada(SERVICO, provedor).getPassword() ?? undefined;
        } catch {
          chave = undefined;
        }
      } else {
        chave = chavesDoArquivo()[provedor];
      }
      if (chave === undefined || chave === null) {
        // Sem a chave (o cofre do sistema perdeu, por exemplo num Linux sem GNOME Keyring,
        // onde vale o chaveiro do kernel, que some ao reiniciar): deixa de contar como conectada.
        gravarConexoes(lerConexoes().filter((c) => c.provedor !== provedor));
        return undefined;
      }
      memoria.set(provedor, chave);
      return chave;
    },

    guardar(provedor, chave) {
      let onde: OndeGuarda = "arquivo";
      if (semChave(provedor)) {
        const conexao: ConexaoIa = { provedor, desde: new Date().toISOString(), onde: "sistema" };
        gravarConexoes([...lerConexoes().filter((c) => c.provedor !== provedor), conexao]);
        return conexao;
      }
      const Entrada = entrada();
      if (Entrada) {
        try {
          new Entrada(SERVICO, provedor).setPassword(chave);
          onde = "sistema";
        } catch {
          onde = "arquivo";
        }
      }
      const chaves = chavesDoArquivo();
      if (onde === "arquivo") chaves[provedor] = chave;
      else delete chaves[provedor];
      if (Object.keys(chaves).length || existsSync(arquivoChaves)) gravarJson(arquivoChaves, chaves, 0o600);
      memoria.set(provedor, chave);
      const conexao: ConexaoIa = { provedor, desde: new Date().toISOString(), onde };
      gravarConexoes([...lerConexoes().filter((c) => c.provedor !== provedor), conexao]);
      return conexao;
    },

    apagar(provedor) {
      const Entrada = semChave(provedor) ? undefined : entrada();
      if (Entrada) {
        try {
          new Entrada(SERVICO, provedor).deletePassword();
        } catch {
          // não estava lá
        }
      }
      const chaves = chavesDoArquivo();
      if (provedor in chaves) {
        delete chaves[provedor];
        gravarJson(arquivoChaves, chaves, 0o600);
      }
      memoria.delete(provedor);
      gravarConexoes(lerConexoes().filter((c) => c.provedor !== provedor));
    },

    conexoes: () => lerConexoes().filter((c): c is ConexaoIa & { provedor: Provedor } => !SERVICOS.has(c.provedor) && !DE_PACOTE.test(c.provedor) && !DE_MCP.test(c.provedor) && !DE_WEBHOOK.test(c.provedor) && !DE_FLUXO.test(c.provedor)),
  };
  // D132: uma IA que saiu do hub não deixa a chave para trás (o cofre do sistema só é aberto se houver uma).
  for (const p of Object.keys(lerJson<Record<string, unknown>>(arquivoConexoes, {}))) if (SAIRAM.has(p)) cofre.apagar(p as IdCofre);
  for (const p of Object.keys(chavesDoArquivo())) if (SAIRAM.has(p)) cofre.apagar(p as IdCofre);
  return cofre;
}
