import {
  Background,
  BackgroundVariant,
  Controls,
  type IsValidConnection,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  useReactFlow,
  type XYPosition,
} from "@xyflow/react";
import { ListChecks, MousePointerClick } from "lucide-react";
import { type DragEvent, useCallback, useEffect } from "react";
import { useShallow } from "zustand/react/shallow";
import { motivoParaNaoLigar } from "../estado/conversao";
import { tarefaAtual, useLoja } from "../estado/loja";
import type { LigacaoCanvas, NoCanvas } from "../estado/tipos";
import { lerArraste, temArraste } from "./arraste";
import { tiposDeBloco } from "./Blocos";

const opcoesDeLigacao = {
  type: "smoothstep",
  markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
} as const;

const LARGURA_NOVO = 248;
const ALTURA_NOVO = 150;

/**
 * Lugar para um bloco adicionado por clique: o centro da área visível ou, se já houver
 * bloco ali, o primeiro espaço livre descendo e depois indo para a direita.
 */
export function useCentroDoCanvas() {
  const { screenToFlowPosition, getNodes } = useReactFlow<NoCanvas, LigacaoCanvas>();
  return useCallback((): XYPosition => {
    const area = document.querySelector(".area-canvas")?.getBoundingClientRect();
    const centro = area
      ? screenToFlowPosition({ x: area.left + area.width / 2, y: area.top + area.height / 2 })
      : { x: 0, y: 0 };
    const ocupados = getNodes().map((n) => ({
      x: n.position.x,
      y: n.position.y,
      w: n.measured?.width ?? LARGURA_NOVO,
      h: n.measured?.height ?? ALTURA_NOVO,
    }));
    const livre = (x: number, y: number) =>
      ocupados.every(
        (o) => x + LARGURA_NOVO + 16 < o.x || o.x + o.w + 16 < x || y + ALTURA_NOVO + 16 < o.y || o.y + o.h + 16 < y,
      );
    const inicio = { x: centro.x - LARGURA_NOVO / 2, y: centro.y - ALTURA_NOVO / 2 };
    for (let coluna = 0; coluna < 6; coluna++) {
      for (let linha = 0; linha < 6; linha++) {
        const x = inicio.x + coluna * (LARGURA_NOVO + 40);
        const y = inicio.y + linha * (ALTURA_NOVO + 30);
        if (livre(x, y)) return { x, y };
      }
    }
    return inicio;
  }, [screenToFlowPosition, getNodes]);
}

/**
 * Quando um bloco é selecionado, o painel da direita abre por cima do canvas.
 * Se o bloco ficou escondido (atrás do painel ou fora da tela), deslizamos a vista até ele.
 */
function useManterSelecaoVisivel() {
  const selecao = useLoja((s) => s.selecao);
  const { getNode, getViewport, setViewport, flowToScreenPosition } = useReactFlow<NoCanvas, LigacaoCanvas>();
  useEffect(() => {
    if (selecao.tipo !== "no") return;
    const quadro = requestAnimationFrame(() => {
      const no = getNode(selecao.id);
      const area = document.querySelector(".area-canvas")?.getBoundingClientRect();
      const painel = document.querySelector(".inspetor[data-aberto='true']")?.getBoundingClientRect();
      if (!no || !area) return;
      const folga = 32;
      const direitaVisivel = painel && painel.width < area.width * 0.8 ? painel.left - folga : area.right - folga;
      const canto = flowToScreenPosition(no.position);
      const fim = flowToScreenPosition({
        x: no.position.x + (no.measured?.width ?? 240),
        y: no.position.y + (no.measured?.height ?? 120),
      });
      const dx = fim.x > direitaVisivel ? direitaVisivel - fim.x : canto.x < area.left + folga ? area.left + folga - canto.x : 0;
      const dy = fim.y > area.bottom - folga ? area.bottom - folga - fim.y : canto.y < area.top + folga ? area.top + folga - canto.y : 0;
      if (!dx && !dy) return;
      const v = getViewport();
      void setViewport({ ...v, x: v.x + dx, y: v.y + dy }, { duration: 300 });
    });
    return () => cancelAnimationFrame(quadro);
  }, [selecao, getNode, getViewport, setViewport, flowToScreenPosition]);
}

const SEM_NOS: NoCanvas[] = [];
const SEM_LIGACOES: LigacaoCanvas[] = [];

/** Margens do enquadramento automático: à esquerda, o espaço do painel "Peças" quando aberto. */
const margens = (pecasAbertas: boolean) =>
  ({ top: "48px", right: "48px", bottom: "72px", left: pecasAbertas ? "300px" : "48px" }) as const;

export function Canvas() {
  const { nos, ligacoes, carga, painelAberto, pecasAbertas } = useLoja(
    useShallow((s) => {
      const tarefa = tarefaAtual(s);
      return {
        nos: tarefa?.nos ?? SEM_NOS,
        ligacoes: tarefa?.ligacoes ?? SEM_LIGACOES,
        carga: s.carga,
        painelAberto: s.selecao.tipo !== "nada",
        pecasAbertas: s.pecasAbertas,
      };
    }),
  );
  const loja = useLoja.getState;
  const { screenToFlowPosition, fitView } = useReactFlow<NoCanvas, LigacaoCanvas>();
  useManterSelecaoVisivel();

  // Planta nova ou importada: enquadra tudo na tela.
  useEffect(() => {
    if (carga === 0) return;
    const quadro = requestAnimationFrame(() =>
      fitView({ padding: margens(useLoja.getState().pecasAbertas), maxZoom: 1, duration: 300 }),
    );
    return () => cancelAnimationFrame(quadro);
  }, [carga, fitView]);

  const aoArrastarPorCima = useCallback((e: DragEvent) => {
    if (!temArraste(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const aoSoltar = useCallback(
    (e: DragEvent) => {
      const dado = lerArraste(e);
      if (!dado) return;
      e.preventDefault();
      const ponto = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const posicao = { x: ponto.x - 120, y: ponto.y - 40 };
      if (dado.tipo === "cargo") loja().chamar(dado.id, posicao);
      else if (dado.tipo === "agente") loja().colocarAgente(dado.id, posicao);
      else loja().adicionarBloco(dado.bloco, posicao);
    },
    [screenToFlowPosition, loja],
  );

  const ligacaoValida = useCallback<IsValidConnection<LigacaoCanvas>>(
    (c) => motivoParaNaoLigar(tarefaAtual(loja()) ?? { nos: [], ligacoes: [] }, c.source, c.target) === null,
    [loja],
  );

  return (
    <>
      <ReactFlow<NoCanvas, LigacaoCanvas>
        nodes={nos}
        edges={ligacoes}
        nodeTypes={tiposDeBloco}
        defaultEdgeOptions={opcoesDeLigacao}
        onNodesChange={(m) => loja().aoMudarNos(m)}
        onEdgesChange={(m) => loja().aoMudarLigacoes(m)}
        onConnect={(c) => loja().aoConectar(c)}
        isValidConnection={ligacaoValida}
        onNodeClick={(_, no) => loja().selecionar({ tipo: "no", id: no.id })}
        onPaneClick={() => loja().selecionar({ tipo: "nada" })}
        onDragOver={aoArrastarPorCima}
        onDrop={aoSoltar}
        deleteKeyCode={["Backspace", "Delete"]}
        fitView
        fitViewOptions={{ padding: margens(pecasAbertas), maxZoom: 1 }}
        minZoom={0.25}
        maxZoom={1.75}
      >
        <Background variant={BackgroundVariant.Lines} gap={32} lineWidth={1} />
        <Controls showInteractive={false} position="bottom-center" orientation="horizontal" />
        <MiniMap pannable zoomable position="bottom-right" className="minimapa" />
        {!painelAberto && (
          <Panel position="top-right">
            <button type="button" className="botao botao-flutuante" onClick={() => loja().selecionar({ tipo: "geral" })}>
              <ListChecks size={14} /> Visão geral
            </button>
          </Panel>
        )}
      </ReactFlow>
      {nos.length === 0 && (
        <div className="canvas-vazio">
          <MousePointerClick size={20} />
          <strong>O canvas está vazio</strong>
          <span>Abra "Peças" e arraste alguém da equipe para cá, ou clique no personagem.</span>
        </div>
      )}
    </>
  );
}
