/**
 * @hubagentes/sdk (Etapa 14, D80): o que quem cria pacotes para o hubagentes usa.
 *
 * - os contratos da HPS 1.0 (tipos, esquemas e validadores), os mesmos do hub;
 * - `validarPastas`: confere pacotes como o hub confere ao instalar;
 * - `criarPacote`: os modelos prontos (agent, skill, tool, integration);
 * - `testarPacote`: o simulador do hub (instruções do agente, skill, código com as barreiras);
 * - `empacotar`, `lerHubpkg` e `gerarChave`: o .hubpkg e a assinatura;
 * - `criarCodigoDasExtensoes`: como o hub roda o código dos pacotes (o mesmo nos dois lados).
 *
 * O código do pacote usa o ajudante `@hubagentes/sdk/servidor` (o arquivo hubagentes-mcp.mjs,
 * que o `criar` copia para a pasta do pacote). O SDK não depende do painel e não dá acesso ao
 * banco, ao cofre nem aos arquivos do hub.
 */
export * from "@hubagentes/contratos";
export { arquivosDoAjudante, criarPacote, type OpcoesDeCriar, type PacoteCriado, PUBLICADOR_PADRAO, TIPOS_DE_MODELO, type TipoDeModelo } from "./criar";
export {
  ARQUIVO_DE_ASSINATURA,
  ARQUIVO_DE_HASHES,
  AssinaturaHubpkg,
  type ChaveNova,
  type Empacotado,
  EXTENSAO_HUBPKG,
  empacotar,
  gerarChave,
  type HubpkgLido,
  impressaoDaChave,
  Integridade,
  LIMITES_HUBPKG,
  lerHubpkg,
  sha256,
} from "./hubpkg";
export {
  type CodigoDasExtensoes,
  criarCodigoDasExtensoes,
  type FerramentaDeExtensao,
  idDaFerramentaDeExtensao,
  type Isolamento,
  type OpcoesCodigo,
  type PacoteDeCodigoAtivo,
  sondarIsolamento,
} from "./isolado";
export { ehAgente, ehCodigo, ehSkill, type Linha, lerPacoteDaPasta, type PacoteLido, tipoDoPacote, type Validacao, validarPastas } from "./pasta";
export { CasoDeTeste, casosDoPacote, type OpcoesDoTeste, type RelatorioDoTeste, type ResultadoDoCaso, testarPacote } from "./testar";
