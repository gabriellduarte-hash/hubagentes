/**
 * Etapa 29 (wireframe v0.2, §4.3): o que o campo da conversa entende além do pedido.
 * - "mude o plano: …": o hub propõe um roteiro novo e, confirmado, ele vira o fluxo da tarefa.
 *
 * D82: o "@Agente" saiu junto com os agentes. Quem escolhe a IA de cada parte é o hub (ou a
 * pessoa, no editor da parte).
 */

/** "mude o plano: a tabela vem antes" → "a tabela vem antes" (Etapa 46: mora no núcleo, com a leitura da intenção). */
export { pedidoDeMudarPlano } from "@hubagentes/nucleo";
