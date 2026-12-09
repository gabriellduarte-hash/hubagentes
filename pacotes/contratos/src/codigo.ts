/**
 * Etapa 13: pacotes com código (`tool` e `integration`), sempre fora do processo do hub
 * (arquitetura v0.3 §8.6 e §8.13).
 *
 * O código é um servidor MCP por stdio, em Node.js (`runtime.type: "node"`). A definição
 * (`entrypoint.definition`, um YAML) diz o arquivo que o hub roda e declara tudo o que o código
 * pode fazer; o hub só oferece o que foi declarado e aprovado:
 *
 * ```yaml
 * principal: servidor.mjs        # o arquivo que o hub roda, dentro do pacote
 * ferramentas:                   # o que os agentes recebem (outras que o servidor tiver ficam de fora)
 *   - nome: enviar_aviso
 *     titulo: Enviar um aviso
 *     descricao: Manda uma mensagem curta para o canal.
 *     acesso: enviar             # ler | escrever | enviar: escrever e enviar perguntam a cada uso
 * limites:
 *   tempo_s: 20                  # por chamada (até 120)
 *   memoria_mb: 128              # (até 1024)
 * rede:                          # os endereços que o código usa; sem a lista, sem rede
 *   - hooks.slack.com
 * credenciais:                   # só em integrações: a pessoa digita, o cofre guarda
 *   - id: webhook
 *     rotulo: Endereço do webhook
 *     variavel: AVISO_WEBHOOK_URL
 * ```
 *
 * Permissões que o manifesto precisa pedir: `code.run` sempre; `network.web` com rede;
 * `credentials.use` com credenciais.
 */
import { z } from "zod";
import { texto } from "./agente";
import { caminhoSeguro, type Manifesto } from "./manifesto";
import type { Permissao } from "./permissoes";
import { problemasDoZod, type OpcoesDeValidacao, type Resultado, validarManifesto } from "./validar";

/** Os tipos de pacote que trazem código. */
export const TIPOS_COM_CODIGO = ["tool", "integration"] as const;
export type TipoComCodigo = (typeof TIPOS_COM_CODIGO)[number];
export const temCodigo = (tipo: string): tipo is TipoComCodigo => (TIPOS_COM_CODIGO as readonly string[]).includes(tipo);

/** ler roda sozinho; escrever e enviar perguntam a cada uso. */
export const AcessoDaFerramenta = z.enum(["ler", "escrever", "enviar"]);
export type AcessoDaFerramenta = z.infer<typeof AcessoDaFerramenta>;

export const LIMITES_DE_CODIGO = { tempo_s: { padrao: 20, maximo: 120 }, memoria_mb: { padrao: 128, maximo: 1024 } } as const;

/** Variáveis que o código não pode receber por credencial (são do sistema ou do hub). */
const VARIAVEIS_RESERVADAS = /^(PATH|HOME|TMPDIR|TEMP|TMP|LANG|NODE_.*|ELECTRON_.*|HUBAGENTES_.*|SYSTEMROOT|WINDIR|LD_.*|DYLD_.*)$/i;

/** Um endereço de rede: nome (com * no começo para subdomínios) ou IP. */
const Endereco = z
  .string()
  .max(253)
  .regex(/^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/, "use um nome como api.empresa.com (ou *.empresa.com), sem http:// nem caminho");

export const FerramentaDeCodigo = z.strictObject({
  nome: z.string().regex(/^[a-z][a-z0-9_]{0,40}$/, "use minúsculas, números e sublinhado, como enviar_aviso"),
  titulo: texto.max(80),
  descricao: texto.max(500),
  acesso: AcessoDaFerramenta,
});
export type FerramentaDeCodigo = z.infer<typeof FerramentaDeCodigo>;

export const CredencialDeCodigo = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9_]{0,30}$/, "use minúsculas, números e sublinhado"),
  rotulo: texto.max(80),
  /** A variável de ambiente que o código lê. */
  variavel: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]{1,60}$/, "use maiúsculas, números e sublinhado, como EMPRESA_TOKEN")
    .refine((v) => !VARIAVEIS_RESERVADAS.test(v), "essa variável é do sistema ou do hub"),
});
export type CredencialDeCodigo = z.infer<typeof CredencialDeCodigo>;

export const DefinicaoDeCodigo = z
  .strictObject({
    principal: z.string().refine(caminhoSeguro, "use um caminho relativo, dentro do pacote").refine((c) => /\.(mjs|cjs|js)$/.test(c), "o arquivo principal é .mjs, .cjs ou .js"),
    ferramentas: z.array(FerramentaDeCodigo).min(1, "declare pelo menos uma ferramenta").max(20),
    limites: z
      .strictObject({
        tempo_s: z.number().int().min(1).max(LIMITES_DE_CODIGO.tempo_s.maximo).default(LIMITES_DE_CODIGO.tempo_s.padrao),
        memoria_mb: z.number().int().min(32).max(LIMITES_DE_CODIGO.memoria_mb.maximo).default(LIMITES_DE_CODIGO.memoria_mb.padrao),
      })
      .default({ tempo_s: LIMITES_DE_CODIGO.tempo_s.padrao, memoria_mb: LIMITES_DE_CODIGO.memoria_mb.padrao }),
    rede: z.array(Endereco).max(20).default([]),
    credenciais: z.array(CredencialDeCodigo).max(10).default([]),
  })
  .superRefine((d, ctx) => {
    const repetido = (lista: string[]) => lista.find((x, i) => lista.indexOf(x) !== i);
    const ferramenta = repetido(d.ferramentas.map((f) => f.nome));
    if (ferramenta) ctx.addIssue({ code: "custom", path: ["ferramentas"], message: `a ferramenta ${ferramenta} aparece duas vezes` });
    const credencial = repetido(d.credenciais.map((c) => c.id)) ?? repetido(d.credenciais.map((c) => c.variavel));
    if (credencial) ctx.addIssue({ code: "custom", path: ["credenciais"], message: `${credencial} aparece duas vezes` });
  });
export type DefinicaoDeCodigo = z.infer<typeof DefinicaoDeCodigo>;

/** As permissões que a definição exige no manifesto. */
export function permissoesDoCodigo(d: Pick<DefinicaoDeCodigo, "rede" | "credenciais">): Permissao[] {
  return ["code.run", ...(d.rede.length ? (["network.web"] as const) : []), ...(d.credenciais.length ? (["credentials.use"] as const) : [])];
}

export interface CodigoValidado {
  manifesto: Manifesto;
  definicao: DefinicaoDeCodigo;
}

/** Um pacote tool ou integration inteiro: o manifesto e a definição (já lida do YAML). */
export function validarPacoteDeCodigo(manifesto: unknown, definicao: unknown, opcoes: OpcoesDeValidacao = {}): Resultado<CodigoValidado> {
  const m = validarManifesto(manifesto, opcoes);
  if (!m.valor) return { ok: false, problemas: m.problemas, avisos: m.avisos };
  const problemas = [...m.problemas];
  const avisos = [...m.avisos];
  if (!temCodigo(m.valor.type)) return { ok: false, problemas: [...problemas, `manifest.json › type: esperado "tool" ou "integration", veio "${m.valor.type}"`], avisos };
  const onde = m.valor.entrypoint.definition ?? "definição";
  const d = DefinicaoDeCodigo.safeParse(definicao);
  if (!d.success) return { ok: false, problemas: [...problemas, ...problemasDoZod(d.error, onde)], avisos };
  const def = d.data;
  if (opcoes.existe && !opcoes.existe(def.principal)) problemas.push(`${onde} › principal: o arquivo ${def.principal} não está no pacote`);
  if (def.credenciais.length && m.valor.type !== "integration") {
    problemas.push(`${onde} › credenciais: credenciais são de pacotes do tipo integration (uma conta ou serviço de fora)`);
  }
  const pedidas = new Set(m.valor.permissions);
  const exigidas = permissoesDoCodigo(def);
  for (const p of exigidas) {
    if (!pedidas.has(p)) {
      const porque = p === "code.run" ? "o pacote roda código" : p === "network.web" ? "a definição usa rede" : "a definição usa credenciais";
      problemas.push(`manifest.json › permissions: ${porque}; peça ${p}`);
    }
  }
  for (const p of pedidas) {
    if (!exigidas.includes(p)) avisos.push(`manifest.json › permissions: ${p} foi pedida, mas o código não declara nada que use`);
  }
  return { ok: problemas.length === 0, problemas, avisos, valor: problemas.length ? undefined : { manifesto: m.valor, definicao: def } };
}
