/**
 * O manifesto de um pacote (`manifest.json`), HPS 1.0 (arquitetura v0.3 §8.4, D34).
 *
 * O manifesto é só declaração: nunca executa código. As chaves seguem o documento de
 * arquitetura (em inglês, como o formato público); o conteúdo de cada tipo (por exemplo, a
 * definição do agente) fica nos arquivos que `entrypoint` aponta.
 *
 * Regras que valem para todo pacote:
 * - `id` = `<publisher.id>.<type>.<nome>` e nunca muda entre versões;
 * - `version` em Semantic Versioning; `schema_version` versiona o formato, não o pacote;
 * - dependências com faixa de versão; permissões são pedidos, não concessões;
 * - caminhos sempre relativos e dentro do pacote (sem "/", "..", "\" nem letra de disco).
 */
import { z } from "zod";
import { texto } from "./agente";
import { LISTA_PERMISSOES } from "./permissoes";
import { faixaValida, versaoValida } from "./semver";
import { VERSAO_HPS } from "./versao";

export const TIPOS_DE_PACOTE = ["agent", "skill", "tool", "integration", "workflow"] as const;
export type TipoDePacote = (typeof TIPOS_DE_PACOTE)[number];

/** O que cada tipo precisa em `entrypoint`. */
export const ENTRADAS_DO_TIPO: Record<TipoDePacote, readonly string[]> = {
  agent: ["definition"],
  skill: ["skill"],
  tool: ["definition"],
  integration: ["definition"],
  workflow: ["definition"],
};

/** Caminho relativo e preso dentro do pacote. */
export function caminhoSeguro(caminho: string): boolean {
  if (!caminho || caminho.length > 200 || caminho.includes("\0") || caminho.includes("\\")) return false;
  if (caminho.startsWith("/") || /^[A-Za-z]:/.test(caminho)) return false;
  return caminho.split("/").every((parte) => parte !== "" && parte !== "." && parte !== "..");
}

const Caminho = z.string().refine(caminhoSeguro, "use um caminho relativo, dentro do pacote (sem /, .., \\ nem letra de disco)");

/** Nome em domínio invertido, só minúsculas: "com.empresa". */
const IdPublicador = z
  .string()
  .regex(/^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/, "use um domínio invertido em minúsculas, como com.empresa");

/** "com.empresa.agent.analista-vendas". As regras de prefixo ficam no superRefine. */
const IdPacote = z
  .string()
  .max(128)
  .regex(/^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*){3,}$/, "use publicador.tipo.nome, como com.empresa.agent.analista-vendas");

const Versao = z.string().refine(versaoValida, "use uma versão semântica, como 1.0.0");
const Faixa = z.string().refine(faixaValida, 'use uma faixa de versão, como "^1.0.0" ou ">=0.1.0 <1.0.0"');

/** Dependências: id do pacote → faixa de versão aceita. */
const Dependencias = z.record(IdPacote, Faixa);

export const Manifesto = z
  .strictObject({
    /** Só para o editor achar o esquema; o hub ignora. */
    $schema: z.string().optional(),
    schema_version: z.literal(VERSAO_HPS),
    id: IdPacote,
    name: texto.max(80),
    version: Versao,
    type: z.enum(TIPOS_DE_PACOTE),
    description: texto.max(500).optional(),
    publisher: z.strictObject({ id: IdPublicador, name: texto.max(80) }),
    compatibility: z.strictObject({ hub: Faixa, sdk: Faixa.optional() }),
    entrypoint: z.record(z.string().regex(/^[a-z_]+$/), Caminho),
    dependencies: z
      .strictObject({
        skills: Dependencias.default({}),
        tools: Dependencias.default({}),
        integrations: Dependencias.default({}),
        agents: Dependencias.default({}),
      })
      .default({ skills: {}, tools: {}, integrations: {}, agents: {} }),
    /**
     * Como o pacote roda. Agentes e skills são declarativos. Tools e integrations rodam código
     * (Etapa 13): por enquanto só "node", sempre num processo separado, com limites.
     */
    runtime: z.strictObject({ type: z.enum(["declarative", "node", "python", "mcp"]) }).default({ type: "declarative" }),
    /** Permissões pedidas. Quem concede é o motor de permissões do hub. */
    permissions: z.array(z.enum(LISTA_PERMISSOES)).default([]),
    readme: Caminho.optional(),
  })
  .superRefine((m, ctx) => {
    const prefixo = `${m.publisher.id}.${m.type}.`;
    if (!m.id.startsWith(prefixo) || !/^[a-z0-9][a-z0-9-]*$/.test(m.id.slice(prefixo.length))) {
      ctx.addIssue({ code: "custom", path: ["id"], message: `o id precisa ser ${prefixo}<nome> (nome em minúsculas, números e hífen)` });
    }
    for (const chave of ENTRADAS_DO_TIPO[m.type]) {
      if (!m.entrypoint[chave]) ctx.addIssue({ code: "custom", path: ["entrypoint", chave], message: `um pacote ${m.type} precisa de entrypoint.${chave}` });
    }
    if (new Set(m.permissions).size !== m.permissions.length) {
      ctx.addIssue({ code: "custom", path: ["permissions"], message: "há permissões repetidas" });
    }
  });
export type Manifesto = z.infer<typeof Manifesto>;

/** O nome curto do pacote: o que vem depois de `<publicador>.<tipo>.` (no agente, é o papel). */
export const nomeDoPacote = (m: Pick<Manifesto, "id" | "publisher" | "type">) => m.id.slice(`${m.publisher.id}.${m.type}.`.length);
