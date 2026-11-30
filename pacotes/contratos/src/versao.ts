/**
 * Versões que os pacotes declaram compatibilidade (HPS 1.0).
 *
 * - VERSAO_HPS: o formato do manifesto (`schema_version`). Muda só quando o formato muda.
 * - VERSAO_HUB: a versão do hub que está rodando (`compatibility.hub`).
 * - VERSAO_SDK: a versão do contrato para quem desenvolve pacotes (`compatibility.sdk`).
 */
export const VERSAO_HPS = "1.0";
export const VERSAO_HUB = "0.1.0";
export const VERSAO_SDK = "0.1.0";

/**
 * Publicador dos pacotes nativos (os 8 da equipe). Pacote de fora com este publicador é
 * recusado: ninguém se passa por nativo (D34).
 */
export const PUBLICADOR_NATIVO = "com.hubagentes";
