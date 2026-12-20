/**
 * @hubagentes/nucleo — o que o servidor e o painel dividem (tudo roda no navegador e no Node).
 *
 * D114: o hub é uma camada que une as IAs. Aqui ficam as conversas, os planos e as execuções
 * (sessao.ts), as IAs e os motores (ia.ts, motor.ts, agente.ts), as ferramentas próprias das IAs
 * de terminal (proprias.ts), o agendamento e os formatos de arquivo.
 */
export * from "./esquema";
export * from "./agendamento";
export * from "./quando";
export * from "./sessao";
export * from "./projeto";
export * from "./ia";
export * from "./motor";
export * from "./agente";
export * from "./proprias";
export * from "./formatos";
export * from "./graficos";
export * from "./markdown";
export * from "./leitura";
export * from "./linhas";
export * from "./xlsx";
export * from "./docx";
export * from "./nome";
export * from "./titulo";
export { ErroHub } from "./erros";
export { canalDaVersao, VERSAO } from "./versao";
