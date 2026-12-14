/**
 * Permissões do HPS 1.0. O manifesto só PEDE; quem concede é o motor de permissões do hub
 * (arquitetura §8.13). Cada ferramenta nativa exige uma permissão: um agente que usa a
 * ferramenta precisa declarar a permissão dela.
 */
export const PERMISSOES = {
  "files.read": "Ler arquivos e pastas autorizadas",
  "files.write": "Criar e mudar arquivos nas pastas autorizadas",
  "artifacts.create": "Criar resultados (texto, documento, planilha, e-mail)",
  "data.query": "Consultar planilhas e tabelas com SQL",
  "network.web": "Buscar e ler páginas na web",
  "commands.run": "Rodar comandos no terminal, com a política do hub",
  "git.use": "Usar o Git do projeto; commit sempre com aprovação",
  "email.send": "Enviar e-mail pela conta conectada, com aprovação",
  "github.api": "Ler e publicar no GitHub; publicar com aprovação",
  "agents.delegate": "Pedir ajuda a outra IA",
  "python.run": "Rodar Python isolado",
  "mcp.external": "Usar ferramentas de servidores MCP de fora",
  "credentials.use": "Usar uma credencial do cofre, só a declarada",
  "code.run": "Rodar o código do pacote num processo separado, com limites",
} as const;

export type Permissao = keyof typeof PERMISSOES;
export const LISTA_PERMISSOES = Object.keys(PERMISSOES) as [Permissao, ...Permissao[]];

/** A permissão que cada ferramenta nativa exige (inclui as previstas, como python). */
export const PERMISSAO_DA_FERRAMENTA: Readonly<Record<string, Permissao>> = {
  ler_arquivo: "files.read",
  listar_pasta: "files.read",
  ler_codigo: "files.read",
  buscar_codigo: "files.read",
  salvar_arquivo: "files.write",
  editar_codigo: "files.write",
  consultar_dados: "data.query",
  fazer_grafico: "data.query",
  buscar_web: "network.web",
  ler_pagina: "network.web",
  terminal: "commands.run",
  git: "git.use",
  enviar_email: "email.send",
  github: "github.api",
  pedir_ajuda: "agents.delegate",
  python: "python.run",
};

/** As permissões que uma lista de ferramentas exige, sem repetir, na ordem da tabela. */
export function permissoesDasFerramentas(ferramentas: readonly string[]): Permissao[] {
  const precisa = new Set(ferramentas.flatMap((f) => (PERMISSAO_DA_FERRAMENTA[f] ? [PERMISSAO_DA_FERRAMENTA[f]] : [])));
  return LISTA_PERMISSOES.filter((p) => precisa.has(p));
}
