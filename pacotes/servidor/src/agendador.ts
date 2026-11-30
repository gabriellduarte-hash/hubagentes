/**
 * Agendador do servidor: com o hub ligado, os horários disparam mesmo com o navegador
 * fechado. A execução começa e espera o material (que a IA conectada ou o usuário entrega).
 */
import { type Catalogo, conferirAgenda, type Vida, vidaNova } from "@hubagentes/nucleo";
import type { Armazem } from "./armazem";

/** Confere todas as tarefas; devolve os nomes das que começaram agora. */
export function conferirAgendas(
  armazem: Armazem,
  catalogo: Catalogo,
  agora = new Date(),
  novoId: () => string = () => crypto.randomUUID(),
): string[] {
  return armazem.transacao((r) => {
    const vidas: Record<string, Vida> = {};
    const disparadas: string[] = [];
    for (const tarefa of r.espaco.tarefas) {
      const atual = r.vidas[tarefa.id] ?? vidaNova();
      try {
        const resultado = conferirAgenda(atual, {
          agora,
          novoId,
          catalogo,
          tarefa,
          caderno: r.espaco.caderno,
          agentes: r.espaco.agentes,
          // Quem faz é o executor do hub: ramos independentes podem rodar juntos (D38).
          paralelo: true,
        });
        if (resultado.vida !== atual) vidas[tarefa.id] = resultado.vida;
        if (resultado.disparou) disparadas.push(tarefa.nome);
      } catch (erro) {
        // Uma tarefa com rascunho estranho não pode parar o agendador das outras.
        console.error(`Agendador: falha na tarefa "${tarefa.id}":`, erro instanceof Error ? erro.message : erro);
      }
    }
    return { vidas, resultado: disparadas };
  });
}
