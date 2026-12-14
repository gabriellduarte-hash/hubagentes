/**
 * Etapa 36 (§5.3 do plano da v0.5): o que o pedido precisa, conferido junto com o plano. Cada
 * necessidade fica resolvida por uma IA conectada, por uma ferramenta do hub, por uma conexão que
 * falta ligar (o "Conectar" abre aqui mesmo, sem sair do plano) ou diz o que falta e o caminho.
 *
 * Só aparece com o hub ligado: é ele que conecta e que sabe o que está conectado.
 */
import { type AlvoDeConexao, type ConexoesDoPlano, conferirNecessidades, type NecessidadeDoPlano, ORDEM_PROVEDORES, type Roteiro } from "@hubagentes/nucleo";
import { CircleCheck, Plug, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { useContaEmail } from "../estado/contaEmail";
import { useMotores } from "../motores/conexoes";
import { ConectarServidorMcp, FormularioEmail } from "./Integracoes";
import { ConectarGoogle } from "./PaginaConexoes";
import { cx } from "./util";

type DoHub = Omit<ConexoesDoPlano, "ias">;

interface RespostaDasConexoes {
  conexoes?: { id: string; conectada: boolean }[];
  ferramentas?: { id: string; nome: string; origem: string }[];
}

/** O que o /api/conexoes (e o /api/pdf) dizem, no formato da conferência. */
export function conexoesDaResposta(d: RespostaDasConexoes, pdf?: boolean): DoHub {
  const conexoes = d.conexoes ?? [];
  const ligada = (id: string) => conexoes.some((c) => c.id === id && c.conectada);
  return {
    email: ligada("email"),
    google: ligada("google"),
    mcp: Object.fromEntries(conexoes.filter((c) => c.id.startsWith("mcp:")).map((c) => [c.id.slice(4), c.conectada])),
    outras: (d.ferramentas ?? []).filter((f) => f.origem !== "hub").flatMap((f) => [f.id, f.nome, f.origem]),
    ...(pdf === undefined ? {} : { pdf }),
  };
}

export const useConexoesDoPlano = create<{ doHub: DoHub | null; carregar: () => Promise<void> }>((set) => ({
  doHub: null,
  async carregar() {
    try {
      const [conexoes, pdf] = await Promise.all([
        fetch("/api/conexoes").then((r) => (r.ok ? (r.json() as Promise<RespostaDasConexoes>) : null)),
        fetch("/api/pdf")
          .then((r) => (r.ok ? (r.json() as Promise<{ disponivel?: boolean }>) : null))
          .catch(() => null),
      ]);
      if (conexoes) set({ doHub: conexoesDaResposta(conexoes, pdf?.disponivel) });
    } catch {
      // Sem o hub, a conferência não aparece (o plano segue igual).
    }
  },
}));

const ROTULO: Record<string, string> = { email: "Conectar o e-mail", google: "Conectar o Google", notion: "Conectar o Notion", slack: "Conectar o Slack" };
export const rotuloDoConectar = (alvo: AlvoDeConexao) => ROTULO[alvo] ?? `Entrar no ${alvo.replace(/^mcp:/, "")}`;

/** O formulário da conexão, dentro do plano. */
function PainelDeConexao({ alvo, aoConectar }: { alvo: AlvoDeConexao; aoConectar: () => void }) {
  if (alvo === "email") return <FormularioEmail aoConectar={aoConectar} />;
  if (alvo === "google") return <ConectarGoogle aoConectar={aoConectar} />;
  return <ConectarServidorMcp nome={alvo.replace(/^mcp:/, "")} aoConectar={aoConectar} />;
}

/** As pendências agrupadas: uma linha por conexão (o Google cobre Gmail, Agenda e Drive) e uma por falta. */
export function agruparPendencias(lista: readonly NecessidadeDoPlano[]) {
  const conectar = new Map<AlvoDeConexao, NecessidadeDoPlano[]>();
  for (const n of lista) if (n.situacao === "conectar" && n.conectar) conectar.set(n.conectar, [...(conectar.get(n.conectar) ?? []), n]);
  return {
    conectar: [...conectar.entries()].map(([alvo, itens]) => ({ alvo, itens })),
    faltam: lista.filter((n) => n.situacao === "falta"),
    prontas: lista.filter((n) => n.situacao === "ia" || n.situacao === "hub"),
  };
}

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * A conferência do plano: a lista, ou null enquanto não se sabe (sem o hub, ou carregando). Sem o
 * hub não há o que conectar: a lista fica vazia.
 */
export function useNecessidadesDoPlano(roteiro: Roteiro, pedido: string): NecessidadeDoPlano[] | null {
  const modo = useMotores((s) => s.modo);
  const ias = useMotores((s) => s.conexoes);
  const doHub = useConexoesDoPlano((s) => s.doHub);
  useEffect(() => {
    if (modo === "hub") void useConexoesDoPlano.getState().carregar();
  }, [modo]);
  if (modo !== "hub") return [];
  if (!doHub) return null;
  return conferirNecessidades(roteiro, pedido, { ...doHub, ias: ORDEM_PROVEDORES.filter((p) => ias[p]) });
}

export function NecessidadesDoPlano({ roteiro, pedido }: { roteiro: Roteiro; pedido: string }) {
  const modo = useMotores((s) => s.modo);
  const [aberta, setAberta] = useState<AlvoDeConexao | null>(null);
  const lista = useNecessidadesDoPlano(roteiro, pedido);
  if (modo !== "hub" || !lista?.length) return null;
  const { conectar, faltam, prontas } = agruparPendencias(lista);
  const conectou = () => {
    setAberta(null);
    void useConexoesDoPlano.getState().carregar();
    void useContaEmail.getState().recarregar();
  };

  return (
    <section className="roteiro-precisa" aria-label="O que o pedido precisa">
      <span className="rotulo">O que precisa</span>
      <ul>
        {conectar.map(({ alvo, itens }) => (
          <li key={alvo} className="precisa-item precisa-conectar">
            <div className="precisa-linha">
              <Plug size={13} />
              <span>
                <strong>{itens.map((n) => n.descricao).join(", ")}</strong>
                <small className="dica"> · falta conectar. Sem isso, {itens[0]!.semIsso}</small>
              </span>
              <button type="button" className={cx("botao botao-p", aberta !== alvo && "botao-primario")} aria-expanded={aberta === alvo} onClick={() => setAberta(aberta === alvo ? null : alvo)}>
                {aberta === alvo ? "Fechar" : rotuloDoConectar(alvo)}
              </button>
            </div>
            {aberta === alvo && (
              // O submit dos formulários da conexão não chega ao que está em volta do plano.
              <div className="precisa-painel" onSubmit={(e) => e.stopPropagation()}>
                <PainelDeConexao alvo={alvo} aoConectar={conectou} />
              </div>
            )}
          </li>
        ))}
        {faltam.map((n) => (
          <li key={n.id} className="precisa-item precisa-falta">
            <div className="precisa-linha">
              <TriangleAlert size={13} />
              <span>
                <strong>{n.descricao}</strong>
                {n.semIsso && <small className="dica"> · sem isso, {n.semIsso}</small>}
              </span>
            </div>
            {n.caminho && <p className="dica precisa-caminho">{n.caminho}</p>}
          </li>
        ))}
        {prontas.length > 0 && (
          <li className="precisa-item precisa-pronto">
            <div className="precisa-linha">
              <CircleCheck size={13} />
              <span>
                <strong>Pronto:</strong> {prontas.map((n) => `${minuscula(n.descricao)} (${n.quem})`).join("; ")}
              </span>
            </div>
          </li>
        )}
      </ul>
    </section>
  );
}
