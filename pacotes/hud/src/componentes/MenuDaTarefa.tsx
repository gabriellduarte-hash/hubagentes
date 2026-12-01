/**
 * D53: o "⋯" de cada tarefa, para gerenciar sem abrir: editar (o fluxo), executar agora (ou parar
 * a execução em andamento), pausar ou retomar a agenda, e excluir (com confirmação).
 *
 * O menu fica em posição fixa, calculada pelo botão: o menu da esquerda rola, e um menu preso a
 * ele seria cortado. Fecha com Esc, com clique fora e quando a página rola.
 */
import { rodadaAberta } from "@hubagentes/nucleo";
import { Ellipsis, Pause, Pencil, Play, Square, Trash } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLoja } from "../estado/loja";
import type { TarefaHud } from "../estado/tipos";
import { cx } from "./util";

const LARGURA = 210;
const ALTURA = 170;

export function MenuDaTarefa({ tarefa, className }: { tarefa: TarefaHud; className?: string }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const vida = useLoja((s) => s.vidas[tarefa.id]);
  const aberta = vida ? rodadaAberta(vida) : undefined;
  const agendada = tarefa.agendamento.tipo !== "manual";
  const acoes = useLoja.getState;
  const aberto = pos !== null;

  useEffect(() => {
    if (!aberto) return;
    const fechar = () => setPos(null);
    const fora = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (!lista.current?.contains(alvo) && !botao.current?.contains(alvo)) fechar();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        fechar();
        botao.current?.focus();
      }
    };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", tecla);
    window.addEventListener("resize", fechar);
    document.addEventListener("scroll", fechar, true);
    lista.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", tecla);
      window.removeEventListener("resize", fechar);
      document.removeEventListener("scroll", fechar, true);
    };
  }, [aberto]);

  function alternar() {
    if (aberto || !botao.current) return setPos(null);
    const r = botao.current.getBoundingClientRect();
    const embaixo = r.bottom + 4 + ALTURA < window.innerHeight;
    setPos({
      top: embaixo ? r.bottom + 4 : Math.max(8, r.top - 4 - ALTURA),
      left: Math.min(Math.max(8, r.right - LARGURA), window.innerWidth - LARGURA - 8),
    });
  }

  const fazer = (acao: () => void) => () => {
    setPos(null);
    acao();
  };

  function executar() {
    const a = acoes();
    a.executar(tarefa.id);
    // Precisa de material (uma entrada)? A conversa abre para a pessoa mandar. Senão, roda sem abrir.
    const v = useLoja.getState().vidas[tarefa.id];
    const nova = v ? rodadaAberta(v) : undefined;
    if (nova?.estado === "coletando") a.navegar({ pagina: "tarefa", id: tarefa.id, aba: "conversa" });
    else if (nova) a.avisar(`"${tarefa.nome}" começou a execução #${nova.numero}.`);
  }

  return (
    <>
      <button
        ref={botao}
        type="button"
        className={cx("menu-tarefa-botao", aberto && "aberto", className)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label={`Opções da tarefa ${tarefa.nome}`}
        title="Opções"
        onClick={alternar}
      >
        <Ellipsis size={14} />
      </button>
      {pos && (
        <div ref={lista} className="menu-tarefa" role="menu" aria-label={`Opções da tarefa ${tarefa.nome}`} style={{ top: pos.top, left: pos.left, width: LARGURA }}>
          <button type="button" role="menuitem" onClick={fazer(() => acoes().navegar({ pagina: "tarefa", id: tarefa.id, aba: "fluxo" }))}>
            <Pencil size={14} /> Editar
          </button>
          {aberta && aberta.estado !== "coletando" ? (
            <button type="button" role="menuitem" onClick={fazer(() => acoes().cancelarExecucao(tarefa.id))}>
              <Square size={13} /> Parar a execução #{aberta.numero}
            </button>
          ) : aberta ? (
            <button type="button" role="menuitem" onClick={fazer(() => acoes().navegar({ pagina: "tarefa", id: tarefa.id, aba: "conversa" }))}>
              <Play size={14} /> Mandar o material
            </button>
          ) : (
            <button type="button" role="menuitem" onClick={fazer(executar)}>
              <Play size={14} /> Executar agora
            </button>
          )}
          {agendada && (
            <button type="button" role="menuitem" onClick={fazer(() => acoes().alternarAtiva(tarefa.id))}>
              {tarefa.ativa ? <Pause size={14} /> : <Play size={14} />}
              {tarefa.ativa ? "Pausar a agenda" : "Retomar a agenda"}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="menu-perigo"
            onClick={fazer(() => {
              if (window.confirm(`Excluir a tarefa "${tarefa.nome}"? A conversa e o registro dela também somem.`)) acoes().excluirTarefa(tarefa.id);
            })}
          >
            <Trash size={14} /> Excluir
          </button>
        </div>
      )}
    </>
  );
}
