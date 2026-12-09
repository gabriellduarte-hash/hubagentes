/**
 * Os esquemas do HPS em JSON Schema, para editores (autocompletar no manifest.json e no
 * agent.yaml) e para quem valida fora do hub. Gerados dos esquemas Zod; um teste confere que
 * os arquivos em esquemas/ estão em dia (npm run esquemas -w @hubagentes/contratos).
 */
import { z } from "zod";
import { Arquetipo } from "./agente";
import { DefinicaoDeCodigo } from "./codigo";
import { Manifesto } from "./manifesto";
import { VERSAO_HPS } from "./versao";

export function gerarEsquemas(): Record<string, Record<string, unknown>> {
  const gerar = (esquema: z.ZodType, titulo: string, descricao: string) => ({
    ...(z.toJSONSchema(esquema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>),
    title: titulo,
    description: descricao,
  });
  return {
    "manifest.schema.json": gerar(
      Manifesto,
      `Hub Package Specification ${VERSAO_HPS}: manifest.json`,
      "Manifesto de um pacote do hubagentes (agente, skill, ferramenta, integração ou fluxo). O id é publicador.tipo.nome; permissões são pedidos, não concessões.",
    ),
    "agent.schema.json": gerar(
      Arquetipo,
      `Hub Package Specification ${VERSAO_HPS}: agent/agent.yaml`,
      "Definição de um agente: papel (id), personagem, instruções, limites, perguntas, capacidades exclusivas e ferramentas.",
    ),
    "code.schema.json": gerar(
      DefinicaoDeCodigo,
      `Hub Package Specification ${VERSAO_HPS}: a definição de uma tool ou integration`,
      "O servidor MCP (Node.js) de um pacote com código: o arquivo principal, as ferramentas declaradas (com o acesso), os limites, a rede e as credenciais.",
    ),
  };
}
