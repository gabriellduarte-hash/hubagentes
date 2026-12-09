/**
 * O arquivo `.hubpkg` (Etapa 12, D78): um pacote HPS pronto para distribuir.
 *
 * É um zip comum, com os arquivos do pacote (o `manifest.json` na raiz) e mais dois:
 * - `hubpkg.json`: o formato, o id e a versão do pacote e o SHA-256 de cada arquivo;
 * - `hubpkg.sig` (opcional): a assinatura Ed25519 dos bytes exatos do `hubpkg.json` e a chave
 *   pública de quem assinou.
 *
 * Ler é desconfiado: o zip é lido pelo diretório central, sem ajuda de biblioteca, para conferir
 * tudo antes de descompactar. Caminhos só relativos e dentro do pacote; nada de link simbólico,
 * criptografia, zip64 ou nomes repetidos; limites de quantidade e tamanho conferidos no que sai
 * de verdade da descompactação (uma "bomba de zip" para no limite); todo arquivo precisa estar
 * na lista de hashes, com o hash certo, e todo arquivo da lista precisa estar no zip.
 *
 * Empacotar é reproduzível: arquivos em ordem, data fixa e a mesma compressão; o mesmo pacote
 * dá sempre os mesmos bytes (e o mesmo hash).
 */
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { inflateRawSync } from "node:zlib";
import { caminhoSeguro, Manifesto } from "@hubagentes/contratos";
import { ErroHub } from "@hubagentes/nucleo";
import { arquivosDaPasta } from "@hubagentes/nucleo/node";
import { zipSync } from "fflate";
import { z } from "zod";

export const ARQUIVO_DE_HASHES = "hubpkg.json";
export const ARQUIVO_DE_ASSINATURA = "hubpkg.sig";
export const EXTENSAO_HUBPKG = ".hubpkg";

export const LIMITES_HUBPKG = {
  /** Arquivos dentro do pacote. */
  arquivos: 300,
  /** Cada arquivo, descompactado. */
  porArquivo: 5 * 1024 * 1024,
  /** Tudo descompactado. */
  total: 25 * 1024 * 1024,
  /** O .hubpkg em si. */
  compactado: 25 * 1024 * 1024,
} as const;

const Hex64 = z.string().regex(/^[0-9a-f]{64}$/, "use o SHA-256 em hexadecimal minúsculo");

/** O `hubpkg.json`. As chaves seguem o manifesto (em inglês, como o formato público). */
export const Integridade = z.strictObject({
  format: z.literal(1),
  package: z.string().min(1).max(128),
  version: z.string().min(1).max(64),
  algorithm: z.literal("sha256"),
  files: z.record(z.string(), Hex64),
});
export type Integridade = z.infer<typeof Integridade>;

/** O `hubpkg.sig`. */
export const AssinaturaHubpkg = z.strictObject({
  algorithm: z.literal("ed25519"),
  /** A chave pública crua (32 bytes) em base64. */
  public_key: z.string().regex(/^[A-Za-z0-9+/]{43}=$/, "chave pública Ed25519 em base64"),
  signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/, "assinatura Ed25519 em base64"),
});
export type AssinaturaHubpkg = z.infer<typeof AssinaturaHubpkg>;

export interface HubpkgLido {
  /** Os arquivos do pacote (sem o hubpkg.json e o hubpkg.sig), pelo caminho. */
  arquivos: Map<string, Uint8Array>;
  integridade: Integridade;
  /** Os bytes exatos do hubpkg.json (é o que se assina). */
  bytesDaIntegridade: Uint8Array;
  /** SHA-256 do hubpkg.json: identifica o conteúdo do pacote. */
  hash: string;
  /** Presente quando o pacote veio assinado e a assinatura confere. */
  assinatura?: { chave: string; publica: string; bytes: Uint8Array } | undefined;
}

export const sha256 = (dados: Uint8Array | string) => createHash("sha256").update(dados).digest("hex");

/** Como a chave aparece para a pessoa: os 16 primeiros dígitos do SHA-256 da chave, em grupos. */
export function impressaoDaChave(publicaBase64: string): string {
  return sha256(Buffer.from(publicaBase64, "base64")).slice(0, 16).replace(/(.{4})(?!$)/g, "$1 ");
}

// A chave Ed25519 crua vira SPKI (DER) com este prefixo fixo.
const PREFIXO_SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");

export interface ChaveNova {
  /** A chave privada em PEM (PKCS#8): fica só com quem publica; nunca vai no pacote. */
  privada: string;
  /** A chave pública crua, em base64 (é o que vai no hubpkg.sig). */
  publica: string;
  /** Como a chave aparece no hub ("Assinado por ..."). */
  impressao: string;
}

/**
 * Etapa 14: uma chave Ed25519 nova para assinar pacotes, sem precisar do openssl
 * (`hubagentes chave`). Quem instala vê a impressão; uma atualização assinada com outra chave é
 * recusada (guarde a chave privada: sem ela, a próxima versão não atualiza a instalada).
 */
export function gerarChave(): ChaveNova {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const privada = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  const publica = Buffer.from(publicKey.export({ format: "der", type: "spki" }).subarray(PREFIXO_SPKI_ED25519.length)).toString("base64");
  return { privada, publica, impressao: impressaoDaChave(publica) };
}

interface EntradaDoZip {
  nome: string;
  metodo: number;
  compactado: number;
  tamanho: number;
  inicioLocal: number;
}

/** O diretório central do zip, conferido. */
function lerDiretorio(dados: Buffer): EntradaDoZip[] {
  const minimo = 22;
  if (dados.length < minimo) throw new ErroHub("O arquivo não é um .hubpkg: é pequeno demais para ser um zip.");
  let fim = -1;
  for (let i = dados.length - minimo; i >= Math.max(0, dados.length - minimo - 0xffff); i--) {
    if (dados.readUInt32LE(i) === 0x06054b50) {
      fim = i;
      break;
    }
  }
  if (fim < 0) throw new ErroHub("O arquivo não é um .hubpkg: não é um zip.");
  const total = dados.readUInt16LE(fim + 10);
  const tamanhoDoDiretorio = dados.readUInt32LE(fim + 12);
  let p = dados.readUInt32LE(fim + 16);
  if (total === 0xffff || p === 0xffffffff || tamanhoDoDiretorio === 0xffffffff) throw new ErroHub("O .hubpkg usa zip64, que o hub não aceita (o pacote é grande demais).");
  if (total > LIMITES_HUBPKG.arquivos + 2) throw new ErroHub(`O .hubpkg tem ${total} arquivos; o limite é ${LIMITES_HUBPKG.arquivos}.`);
  if (p + tamanhoDoDiretorio > fim) throw new ErroHub("O .hubpkg está corrompido (o diretório do zip aponta para fora do arquivo).");
  const entradas: EntradaDoZip[] = [];
  for (let n = 0; n < total; n++) {
    if (p + 46 > fim || dados.readUInt32LE(p) !== 0x02014b50) throw new ErroHub("O .hubpkg está corrompido (diretório do zip inválido).");
    const bandeiras = dados.readUInt16LE(p + 8);
    const metodo = dados.readUInt16LE(p + 10);
    const compactado = dados.readUInt32LE(p + 20);
    const tamanho = dados.readUInt32LE(p + 24);
    const nNome = dados.readUInt16LE(p + 28);
    const nExtra = dados.readUInt16LE(p + 30);
    const nComentario = dados.readUInt16LE(p + 32);
    const atributos = dados.readUInt32LE(p + 38);
    const inicioLocal = dados.readUInt32LE(p + 42);
    const nome = dados.subarray(p + 46, p + 46 + nNome).toString("utf8");
    p += 46 + nNome + nExtra + nComentario;
    if (bandeiras & 0x1) throw new ErroHub(`O .hubpkg tem um arquivo criptografado (${nome}), que o hub não aceita.`);
    if (compactado === 0xffffffff || tamanho === 0xffffffff || inicioLocal === 0xffffffff) throw new ErroHub("O .hubpkg usa zip64, que o hub não aceita.");
    const modo = (atributos >>> 16) & 0o170000;
    if (modo === 0o120000) throw new ErroHub(`O .hubpkg tem um link simbólico (${nome}); pacotes só podem ter arquivos comuns.`);
    if (nome.endsWith("/")) {
      if (tamanho !== 0) throw new ErroHub(`O .hubpkg está corrompido (a pasta ${nome} tem conteúdo).`);
      continue; // pasta: os arquivos dela vêm com o caminho inteiro
    }
    if (!caminhoSeguro(nome)) throw new ErroHub(`O .hubpkg tem um caminho que sai do pacote ou não é relativo: "${nome}".`);
    if (metodo !== 0 && metodo !== 8) throw new ErroHub(`O .hubpkg usa uma compressão que o hub não lê (${metodo}) em ${nome}.`);
    if (tamanho > LIMITES_HUBPKG.porArquivo) throw new ErroHub(`${nome} passa de ${LIMITES_HUBPKG.porArquivo / 1024 / 1024} MB.`);
    entradas.push({ nome, metodo, compactado, tamanho, inicioLocal });
  }
  return entradas;
}

/** Descompacta uma entrada, sem passar do tamanho declarado (nem do limite). */
function extrair(dados: Buffer, e: EntradaDoZip): Buffer {
  const p = e.inicioLocal;
  if (p + 30 > dados.length || dados.readUInt32LE(p) !== 0x04034b50) throw new ErroHub(`O .hubpkg está corrompido (${e.nome}).`);
  const inicio = p + 30 + dados.readUInt16LE(p + 26) + dados.readUInt16LE(p + 28);
  if (inicio + e.compactado > dados.length) throw new ErroHub(`O .hubpkg está corrompido (${e.nome} termina depois do fim do arquivo).`);
  const bruto = dados.subarray(inicio, inicio + e.compactado);
  let saida: Buffer;
  if (e.metodo === 0) saida = Buffer.from(bruto);
  else {
    try {
      // maxOutputLength: se o arquivo descompactado for maior do que diz, para ali (bomba de zip).
      saida = inflateRawSync(bruto, { maxOutputLength: Math.max(1, e.tamanho) });
    } catch {
      throw new ErroHub(`${e.nome}: não descompacta no tamanho que o zip declara (o arquivo pode estar corrompido ou ser uma bomba de zip).`);
    }
  }
  if (saida.length !== e.tamanho) throw new ErroHub(`${e.nome}: o tamanho descompactado não confere com o que o zip declara.`);
  return saida;
}

/**
 * Lê e confere um .hubpkg. Lança ErroHub (com cada problema numa linha) se algo não bater.
 * Não escreve nada no disco: quem instala decide para onde vão os arquivos.
 */
export function lerHubpkg(bytes: Uint8Array): HubpkgLido {
  if (bytes.length > LIMITES_HUBPKG.compactado) throw new ErroHub(`O .hubpkg passa de ${LIMITES_HUBPKG.compactado / 1024 / 1024} MB.`);
  const dados = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entradas = lerDiretorio(dados);
  const vistos = new Set<string>();
  for (const e of entradas) {
    // Repetido, ou igual tirando maiúsculas (no Windows e no macOS seria o mesmo arquivo).
    const chave = e.nome.toLowerCase();
    if (vistos.has(chave)) throw new ErroHub(`O .hubpkg tem o arquivo ${e.nome} repetido.`);
    vistos.add(chave);
  }
  const total = entradas.reduce((n, e) => n + e.tamanho, 0);
  if (total > LIMITES_HUBPKG.total) throw new ErroHub(`Descompactado, o .hubpkg passa de ${LIMITES_HUBPKG.total / 1024 / 1024} MB.`);

  const lidos = new Map<string, Uint8Array>();
  for (const e of entradas) lidos.set(e.nome, extrair(dados, e));

  const bytesDaIntegridade = lidos.get(ARQUIVO_DE_HASHES);
  if (!bytesDaIntegridade) throw new ErroHub(`O .hubpkg não tem o ${ARQUIVO_DE_HASHES} (a lista de hashes). Empacote com hubagentes empacotar.`);
  let integridade: Integridade;
  try {
    const r = Integridade.safeParse(JSON.parse(Buffer.from(bytesDaIntegridade).toString("utf8")));
    if (!r.success) throw ErroHub.deZod(`O ${ARQUIVO_DE_HASHES} está fora do formato`, r.error);
    integridade = r.data;
  } catch (erro) {
    if (erro instanceof ErroHub) throw erro;
    throw new ErroHub(`O ${ARQUIVO_DE_HASHES} não é um JSON válido.`);
  }

  const problemas: string[] = [];
  const arquivos = new Map<string, Uint8Array>();
  for (const [nome, conteudo] of lidos) {
    if (nome === ARQUIVO_DE_HASHES || nome === ARQUIVO_DE_ASSINATURA) continue;
    const esperado = integridade.files[nome];
    if (!esperado) problemas.push(`${nome} está no zip, mas não na lista de hashes`);
    else if (sha256(conteudo) !== esperado) problemas.push(`${nome}: o hash não confere (o arquivo foi mudado depois de empacotado)`);
    arquivos.set(nome, conteudo);
  }
  for (const nome of Object.keys(integridade.files)) {
    if (!caminhoSeguro(nome)) problemas.push(`a lista de hashes tem um caminho inválido: "${nome}"`);
    else if (!arquivos.has(nome)) problemas.push(`${nome} está na lista de hashes, mas não no zip`);
  }
  if (!arquivos.has("manifest.json")) problemas.push("falta o manifest.json na raiz do pacote");
  if (problemas.length) throw new ErroHub("O .hubpkg não passou na conferência de integridade", problemas);

  let assinatura: HubpkgLido["assinatura"];
  const bytesDaAssinatura = lidos.get(ARQUIVO_DE_ASSINATURA);
  if (bytesDaAssinatura) {
    let lida: AssinaturaHubpkg;
    try {
      const r = AssinaturaHubpkg.safeParse(JSON.parse(Buffer.from(bytesDaAssinatura).toString("utf8")));
      if (!r.success) throw ErroHub.deZod(`O ${ARQUIVO_DE_ASSINATURA} está fora do formato`, r.error);
      lida = r.data;
    } catch (erro) {
      if (erro instanceof ErroHub) throw erro;
      throw new ErroHub(`O ${ARQUIVO_DE_ASSINATURA} não é um JSON válido.`);
    }
    let confere = false;
    try {
      const chave = createPublicKey({ key: Buffer.concat([PREFIXO_SPKI_ED25519, Buffer.from(lida.public_key, "base64")]), format: "der", type: "spki" });
      confere = verify(null, bytesDaIntegridade, chave, Buffer.from(lida.signature, "base64"));
    } catch {
      confere = false;
    }
    if (!confere) throw new ErroHub("A assinatura do .hubpkg não confere: o pacote foi mudado depois de assinado, ou a assinatura está corrompida.");
    assinatura = { chave: impressaoDaChave(lida.public_key), publica: lida.public_key, bytes: bytesDaAssinatura };
  }
  return { arquivos, integridade, bytesDaIntegridade, hash: sha256(bytesDaIntegridade), assinatura };
}

/** Data fixa dentro do zip: o mesmo pacote dá os mesmos bytes. */
const DATA_FIXA = new Date(Date.UTC(2020, 0, 1, 0, 0, 0));

export interface Empacotado {
  bytes: Uint8Array;
  /** Nome sugerido: <id>-<versão>.hubpkg */
  nome: string;
  hash: string;
  manifesto: Manifesto;
  arquivos: string[];
  assinado: boolean;
}

/**
 * Empacota uma pasta de pacote num .hubpkg. Quem chama já validou o pacote (o hub valida de
 * novo ao instalar). Ficam de fora arquivos ocultos e outros .hubpkg. Com `chavePrivada` (PEM
 * Ed25519, como sai do `hubagentes chave` ou do `openssl genpkey -algorithm ed25519`), o pacote
 * sai assinado.
 */
export function empacotar(pasta: string, opcoes: { chavePrivada?: string } = {}): Empacotado {
  const base = resolve(pasta);
  if (!existsSync(base) || !statSync(base).isDirectory()) throw new ErroHub(`${pasta}: a pasta não existe.`);
  const leitor = arquivosDaPasta(base);
  const nomes = leitor
    .listar()
    .filter((n) => !n.toLowerCase().endsWith(EXTENSAO_HUBPKG) && n !== ARQUIVO_DE_HASHES && n !== ARQUIVO_DE_ASSINATURA)
    .sort();
  if (!nomes.includes("manifest.json")) throw new ErroHub(`${pasta}: falta o manifest.json.`);
  if (nomes.length > LIMITES_HUBPKG.arquivos) throw new ErroHub(`${pasta}: o pacote tem mais de ${LIMITES_HUBPKG.arquivos} arquivos.`);
  const conteudos = new Map<string, Uint8Array>();
  let total = 0;
  for (const nome of nomes) {
    const bytes = readFileSync(resolve(base, nome));
    if (bytes.length > LIMITES_HUBPKG.porArquivo) throw new ErroHub(`${nome} passa de ${LIMITES_HUBPKG.porArquivo / 1024 / 1024} MB.`);
    total += bytes.length;
    conteudos.set(nome, new Uint8Array(bytes));
  }
  if (total > LIMITES_HUBPKG.total) throw new ErroHub(`O pacote passa de ${LIMITES_HUBPKG.total / 1024 / 1024} MB.`);

  let manifesto: Manifesto;
  try {
    manifesto = Manifesto.parse(JSON.parse(Buffer.from(conteudos.get("manifest.json")!).toString("utf8")));
  } catch {
    throw new ErroHub(`${pasta}: o manifest.json não é válido. Rode hubagentes validar ${pasta} para ver o que falta.`);
  }
  const integridade: Integridade = {
    format: 1,
    package: manifesto.id,
    version: manifesto.version,
    algorithm: "sha256",
    files: Object.fromEntries(nomes.map((n) => [n, sha256(conteudos.get(n)!)])),
  };
  const bytesDaIntegridade = new Uint8Array(Buffer.from(`${JSON.stringify(integridade, null, 2)}\n`, "utf8"));
  const noZip: Record<string, Uint8Array> = { ...Object.fromEntries(conteudos), [ARQUIVO_DE_HASHES]: bytesDaIntegridade };
  if (opcoes.chavePrivada) {
    let privada;
    try {
      privada = createPrivateKey(opcoes.chavePrivada);
    } catch {
      throw new ErroHub("A chave para assinar não é uma chave privada PEM válida.");
    }
    if (privada.asymmetricKeyType !== "ed25519") throw new ErroHub("A chave para assinar precisa ser Ed25519. Para criar uma: hubagentes chave --saida chave.pem");
    const publica = createPublicKey(privada).export({ format: "der", type: "spki" }).subarray(PREFIXO_SPKI_ED25519.length);
    const assinatura: AssinaturaHubpkg = {
      algorithm: "ed25519",
      public_key: Buffer.from(publica).toString("base64"),
      signature: sign(null, bytesDaIntegridade, privada).toString("base64"),
    };
    noZip[ARQUIVO_DE_ASSINATURA] = new Uint8Array(Buffer.from(`${JSON.stringify(assinatura, null, 2)}\n`, "utf8"));
  }
  const ordenado = Object.fromEntries(Object.keys(noZip).sort().map((n) => [n, noZip[n]!]));
  const bytes = zipSync(ordenado, { level: 9, mtime: DATA_FIXA });
  return {
    bytes,
    nome: `${manifesto.id}-${manifesto.version}${EXTENSAO_HUBPKG}`,
    hash: sha256(bytesDaIntegridade),
    manifesto,
    arquivos: nomes,
    assinado: !!opcoes.chavePrivada,
  };
}
