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

/**
 * O texto do aviso: a tarefa e o que saiu (a primeira linha, ou os arquivos). Etapa 40: o arquivo
 * que a IA entregou (o PDF do report) vai junto, se a primeira linha não o cita.
 */
export function textoDoAviso(p: ProntaNova): { titulo: string; corpo: string } {
  const lista = (nomes: readonly string[]) => `${nomes.length === 1 ? "Arquivo" : "Arquivos"}: ${nomes.join(", ")}`;
  const entregues = (p.entregues ?? []).map((e) => e.nome).filter((n) => !p.resumo?.includes(n));
  const arquivos = p.arquivos.length ? lista(p.arquivos) : "";
  const corpo = p.resumo
    ? entregues.length
      ? `${p.resumo} (${lista(entregues)})`
      : p.resumo
    : entregues.length
      ? lista(entregues)
      : arquivos || "A entrega está na conversa da tarefa.";
  return { titulo: `"${p.tarefa.nome}" ficou pronta`, corpo };
}

// ───────────── Etapa 40 (§3, passo 5): quando algo falha ─────────────

/** Uma etapa parada, como o HUD recebe do hub (a falha da IA ou o pedido de permissão). */
export interface EtapaParada {
  noId: string;
  tentativa?: number;
  mensagem?: string;
  ajuda?: { texto: string } | undefined;
  /** No pedido de permissão: o título da parte e o que ela quer fazer. */
  parte?: string;
  motivo?: string;
}

export interface ParadaNova {
  /** Para não avisar duas vezes a mesma parada. */
  marca: string;
  tarefa: Pick<TarefaHud, "id" | "nome">;
  execucao_id: string;
  titulo: string;
  corpo: string;
}

/**
 * Etapa 40: as execuções que começaram sozinhas e pararam: a IA falhou e não há outra para assumir,
 * uma parte espera a sua permissão, ou a execução foi cancelada (o tempo acabou). O aviso diz o quê
 * e o que fazer. `falhas` e `pedidos`: os mapas do hub, pela chave da etapa (`tarefa::bloco`).
 */
export function paradasNovas(
  tarefas: readonly Pick<TarefaHud, "id" | "nome">[],
  vidas: Readonly<Record<string, Pick<Vida, "eventos" | "rodadas">>>,
  falhas: Readonly<Record<string, EtapaParada>>,
  pedidos: Readonly<Record<string, EtapaParada>>,
  vistas: ReadonlySet<string>,
  agora = Date.now(),
): ParadaNova[] {
  const novas: ParadaNova[] = [];
  for (const tarefa of tarefas) {
    const vida = vidas[tarefa.id];
    const rodada = vida?.rodadas.at(-1);
    if (!vida || !rodada || rodada.gatilho === "manual") continue;
    const dela = (mapa: Readonly<Record<string, EtapaParada>>) => Object.entries(mapa).filter(([chave]) => chave.startsWith(`${tarefa.id}::`)).map(([, v]) => v);
    if (rodada.estado === "em_andamento") {
      for (const f of dela(falhas)) {
        const marca = `falha#${rodada.id}#${f.noId}#${f.tentativa ?? 1}`;
        if (vistas.has(marca)) continue;
        const ajuda = f.ajuda?.texto ? ` ${f.ajuda.texto}` : " Abra a execução e clique em Tentar de novo.";
        novas.push({ marca, tarefa, execucao_id: rodada.id, titulo: `"${tarefa.nome}" parou`, corpo: `${(f.mensagem ?? "A IA não conseguiu fazer uma parte.").replace(/\.?$/, ".")}${ajuda}` });
      }
      for (const p of dela(pedidos)) {
        const marca = `pedido#${rodada.id}#${p.noId}#${p.motivo ?? ""}`;
        if (vistas.has(marca)) continue;
        novas.push({
          marca,
          tarefa,
          execucao_id: rodada.id,
          titulo: `"${tarefa.nome}" espera você`,
          corpo: `${p.parte ? `"${p.parte}" precisa` : "Uma parte precisa"} da sua permissão para continuar${p.motivo ? ` (${p.motivo})` : ""}.`,
        });
      }
    }
  }
  // A execução cancelada sozinha (o tempo da execução acabou, a tarefa foi pausada no meio…), há pouco.
  for (const tarefa of tarefas) {
    const vida = vidas[tarefa.id];
    if (!vida) continue;
    for (const s of oQueSaiu(vida, 3)) {
      if (s.estado !== "cancelada" || s.gatilho === "manual" || vistas.has(`cancelada#${s.execucao_id}`)) continue;
      const fim = s.terminada_em ? Date.parse(s.terminada_em) : Number.NaN;
      if (!(agora - fim <= JANELA_DO_AVISO_MS) || /\bpor voc[êe]/i.test(s.motivo ?? "")) continue;
      novas.push({ marca: `cancelada#${s.execucao_id}`, tarefa, execucao_id: s.execucao_id, titulo: `"${tarefa.nome}" não terminou`, corpo: s.motivo ?? "A execução foi cancelada." });
    }
  }
  return novas;
}

export const avisarNoComputadorLigado = () => armazenamento.ler(AVISAR_NO_COMPUTADOR) === "sim";

/** A notificação do computador, se a pessoa ligou e o sistema deixou. O clique abre a entrega. */
export function notificarNoComputador(p: ProntaNova | ParadaNova, abrir: () => void): void {
  if (!avisarNoComputadorLigado() || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const { titulo, corpo } = "marca" in p ? p : textoDoAviso(p);
  try {
    const n = new Notification(titulo, { body: corpo, tag: "marca" in p ? p.marca : p.execucao_id });
    n.onclick = () => {
      window.focus();
      abrir();
      n.close();
    };
  } catch {
    // Alguns navegadores só deixam notificar pelo service worker: fica o aviso da tela.
  }
}
