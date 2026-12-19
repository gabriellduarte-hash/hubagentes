/**
 * A versão do hubagentes (D46): uma só para o hub, o painel, o app desktop e o instalador.
 * Muda com `npm run versao -- 0.2.0-beta.2`, que atualiza também os package.json; um teste
 * confere que todos batem. Pré-lançamento ("-beta.N") = canal beta.
 */
export const VERSAO = "0.2.0-beta.11";

/** O canal da versão: "beta" (pré-lançamento) ou "estavel". */
export const canalDaVersao = (versao: string = VERSAO): "beta" | "estavel" => (/-beta\b/.test(versao) ? "beta" : "estavel");
