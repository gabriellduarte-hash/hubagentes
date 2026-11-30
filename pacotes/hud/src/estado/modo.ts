/**
 * Quem faz as etapas com IA (D38): o executor do hub (pode rodar ramos em paralelo) ou o do
 * navegador (uma etapa de cada vez). Fica fora da loja e dos motores para os dois lerem sem
 * um importar o outro.
 */
export const modoDeExecucao = { hub: false };
