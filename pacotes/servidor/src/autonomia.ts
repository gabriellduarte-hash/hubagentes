/**
 * A regra da D55, no hub (Etapa 18): quando uma execução de uma tarefa agendada termina, o hub
 * aprende o que a pessoa permitiu (tudo permitido, sem erro) ou desfaz o que tinha aprendido
 * (erro, cancelada, algo negado). Funciona para as execuções que terminam pelo hub ou pelo painel:
 * o hub confere a cada revisão nova, como a contagem dos dados de uso.
 *
 * As execuções que já tinham terminado quando o hub abriu não contam (o hub não estava olhando).
 */
import { aprenderAprovacoes, type Catalogo, descreverAprovacao, registrarNaTarefa, type Vida } from "@hubagentes/nucleo";
import type { Armazem } from "./armazem";

export function criarAprendiz(armazem: Armazem, catalogo: Catalogo, agora: () => Date = () => new Date()) {
  const vistas = new Set<string>();
  let primeira = true;
  return function aprender(): void {
    const r = armazem.retrato();
    const novas: { tarefaId: string; execucaoId: string }[] = [];
    for (const t of r.espaco.tarefas) {
      const vida = r.vidas[t.id];
      if (!vida) continue;
      for (const e of vida.eventos) {
        if ((e.tipo !== "concluida" && e.tipo !== "cancelada") || !e.execucao_id) continue;
        const chave = `${t.id}:${e.execucao_id}`;
        if (vistas.has(chave)) continue;
        vistas.add(chave);
        // Só tarefas agendadas aprendem: na manual, a pessoa está sempre olhando.
        if (!primeira && t.agendamento.tipo !== "manual") novas.push({ tarefaId: t.id, execucaoId: e.execucao_id });
      }
    }
    primeira = false;
    if (!novas.length) return;
    armazem.transacao((atual) => {
      const vidas: Record<string, Vida> = {};
      for (const { tarefaId, execucaoId } of novas) {
        const tarefa = atual.espaco.tarefas.find((t) => t.id === tarefaId);
        let vida = vidas[tarefaId] ?? atual.vidas[tarefaId];
        if (!tarefa || !vida) continue;
        const a = aprenderAprovacoes(vida, execucaoId, agora());
        if (!a.novas.length && !a.desfeitas.length) continue;
        const numero = vida.rodadas.find((x) => x.id === execucaoId)?.numero;
        const lista = (xs: typeof a.novas) => xs.map(descreverAprovacao).join("; ");
        const texto = a.novas.length
          ? `Tudo o que você permitiu na execução${numero ? ` #${numero}` : ""} deu certo. Da próxima vez, no horário, segue sem perguntar: ${lista(a.novas)}. Para desfazer, veja a aba Agendamento.`
          : `A execução${numero ? ` #${numero}` : ""} teve erro, ou algo não foi permitido: na próxima, o hub volta a perguntar (${lista(a.desfeitas)}).`;
        const ctx = { agora: agora(), novoId: () => crypto.randomUUID(), catalogo, tarefa, caderno: atual.espaco.caderno, agentes: atual.espaco.agentes };
        vida = registrarNaTarefa({ ...vida, aprovacoes: a.aprovacoes }, ctx, "nota", texto, { execucao_id: execucaoId, dados: { aprovacoes: a.novas.length ? "aprendidas" : "desfeitas" } });
        vidas[tarefaId] = vida;
      }
      return { vidas, resultado: undefined };
    });
  };
}
