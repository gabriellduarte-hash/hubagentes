/**
 * Etapa 38: o aviso de pronto. Quando uma execução que começou sozinha (pelo horário ou por um
 * gatilho) termina, o HUD avisa com a entrega: um aviso na tela com "Ver" e, se a pessoa ligou,
 * uma notificação do computador. Só as que terminaram há pouco: ao abrir o HUD, as antigas não
 * viram aviso.
 */
import { oQueSaiu, type SaidaDaExecucao, type Vida } from "@hubagentes/nucleo";
import { armazenamento } from "./armazenamento";
import type { TarefaHud } from "./tipos";

/** A preferência (vale para todas as tarefas): "sim" liga a notificação do computador. */
export const AVISAR_NO_COMPUTADOR = "hubagentes:avisar-no-computador";

/** Até quanto tempo depois de terminar a execução ainda vira aviso (o HUD pode ter acabado de abrir). */
export const JANELA_DO_AVISO_MS = 2 * 60_000;

export interface ProntaNova extends SaidaDaExecucao {
  tarefa: Pick<TarefaHud, "id" | "nome">;
}

/** As execuções que começaram sozinhas, terminaram bem há pouco e ainda não foram avisadas. */
export function prontasNovas(
  tarefas: readonly Pick<TarefaHud, "id" | "nome">[],
  vidas: Readonly<Record<string, Pick<Vida, "eventos" | "rodadas">>>,
  vistas: ReadonlySet<string>,
  agora = Date.now(),
): ProntaNova[] {
  const novas: ProntaNova[] = [];
  for (const tarefa of tarefas) {
    const vida = vidas[tarefa.id];
    if (!vida) continue;
    for (const s of oQueSaiu(vida, 3)) {
      if (s.estado !== "concluida" || s.gatilho === "manual" || vistas.has(s.execucao_id)) continue;
      const fim = s.terminada_em ? Date.parse(s.terminada_em) : Number.NaN;
      if (!(agora - fim <= JANELA_DO_AVISO_MS)) continue;
      novas.push({ ...s, tarefa: { id: tarefa.id, nome: tarefa.nome } });
    }
  }
  return novas;
}

/** O texto do aviso: a tarefa e o que saiu (a primeira linha, ou os arquivos). */
export function textoDoAviso(p: ProntaNova): { titulo: string; corpo: string } {
  const arquivos = p.arquivos.length ? `${p.arquivos.length === 1 ? "Arquivo" : "Arquivos"}: ${p.arquivos.join(", ")}` : "";
  return { titulo: `"${p.tarefa.nome}" ficou pronta`, corpo: p.resumo ?? (arquivos || "A entrega está na conversa da tarefa.") };
}

export const avisarNoComputadorLigado = () => armazenamento.ler(AVISAR_NO_COMPUTADOR) === "sim";

/** A notificação do computador, se a pessoa ligou e o sistema deixou. O clique abre a entrega. */
export function notificarNoComputador(p: ProntaNova, abrir: () => void): void {
  if (!avisarNoComputadorLigado() || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const { titulo, corpo } = textoDoAviso(p);
  try {
    const n = new Notification(titulo, { body: corpo, tag: p.execucao_id });
    n.onclick = () => {
      window.focus();
      abrir();
      n.close();
    };
  } catch {
    // Alguns navegadores só deixam notificar pelo service worker: fica o aviso da tela.
  }
}
