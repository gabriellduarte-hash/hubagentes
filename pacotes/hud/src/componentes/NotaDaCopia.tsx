/**
 * Etapa 33, a rede de segurança: o que uma parte mudou nas pastas, com o "Desfazer" (um clique).
 * O hub guardou uma cópia antes da parte; desfazer volta só o que ainda está como a parte deixou.
 */
import type { Evento } from "@hubagentes/nucleo";
import { History, LoaderCircle, TriangleAlert, Undo2 } from "lucide-react";
import { useState } from "react";

type TipoDeMudanca = "criado" | "mudou" | "apagado";

interface PastaDaCopia {
  pasta: string;
  mudancas: { arquivo: string; tipo: TipoDeMudanca }[];
  total: number;
  fora?: number;
}

export interface DadosDaCopia {
  id: string;
  total: number;
  pastas: PastaDaCopia[];
}

const ROTULOS: Record<TipoDeMudanca, string> = { criado: "novo", mudou: "mudou", apagado: "apagado" };

/** A cópia de uma nota, se ela tiver uma (as notas antigas e as de outro tipo não têm). */
export function copiaDaNota(e: Evento): DadosDaCopia | undefined {
  const c = e.dados?.copia as Partial<DadosDaCopia> | undefined;
  return c && typeof c.id === "string" && Array.isArray(c.pastas) ? (c as DadosDaCopia) : undefined;
}

export function NotaDaCopia({ tarefaId, evento, desfeita }: { tarefaId: string; evento: Evento; desfeita: boolean }) {
  const copia = copiaDaNota(evento);
  const [desfazendo, setDesfazendo] = useState(false);
  const [erro, setErro] = useState<string>();
  if (!copia) return null;
  const varias = copia.pastas.length > 1;
  const mostradas = copia.pastas.reduce((n, p) => n + p.mudancas.length, 0);

  async function desfazer() {
    setDesfazendo(true);
    setErro(undefined);
    const r = await fetch("/api/copias/desfazer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tarefa: tarefaId, copia: copia!.id }),
    }).catch(() => undefined);
    const dados = (await r?.json().catch(() => ({}))) as { erro?: string } | undefined;
    setDesfazendo(false);
    // Deu certo: a nota "Você desfez…" chega pela sincronização e o botão some.
    if (!r?.ok) setErro(dados?.erro ?? "O hub não respondeu.");
  }

  return (
    <div className="revisao-volta nota-copia">
      <p>
        <History size={13} /> {evento.texto}
      </p>
      <details className="nota-copia-lista">
        <summary>{copia.total === 1 ? "O arquivo" : "Os arquivos"}</summary>
        <ul>
          {copia.pastas.flatMap((p) =>
            p.mudancas.map((m) => (
              <li key={`${p.pasta}\u0000${m.arquivo}`}>
                <span className={`nota-copia-tipo nota-copia-${m.tipo}`}>{ROTULOS[m.tipo]}</span>
                <code title={`${p.pasta}/${m.arquivo}`}>{varias ? `${p.pasta.split(/[\\/]/).at(-1)}/${m.arquivo}` : m.arquivo}</code>
              </li>
            )),
          )}
          {copia.total > mostradas && <li className="dica">e mais {(copia.total - mostradas).toLocaleString("pt-BR")}</li>}
        </ul>
      </details>
      {!desfeita && (
        <div className="acoes-balao">
          <button
            type="button"
            className="botao botao-p"
            disabled={desfazendo}
            onClick={() => void desfazer()}
            title="Volta os arquivos como estavam antes desta parte. O que mudou depois dela fica como está."
          >
            {desfazendo ? <LoaderCircle size={12} className="girando" /> : <Undo2 size={12} />} {desfazendo ? "Desfazendo…" : "Desfazer"}
          </button>
        </div>
      )}
      {erro && (
        <p className="permissao-alerta" role="alert">
          <TriangleAlert size={14} /> {erro}
        </p>
      )}
    </div>
  );
}
