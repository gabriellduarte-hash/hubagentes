/**
 * D53: o visualizador de documentos. Abre por cima de tudo os resultados da equipe e os arquivos
 * que ela salvou, formatados, em três vistas:
 * - Documento: o texto formatado (títulos, listas, tabelas, citações, imagens e links);
 * - Tabela: as tabelas como planilha (uma aba por tabela, busca e ordem por coluna);
 * - Cartões: uma lista de itens com imagens e links vira uma vitrine (título, imagem, trecho, links).
 * Só aparecem as vistas que fazem sentido para o conteúdo; a primeira é a que mais combina.
 */
import { abasDaPlanilha, type Arquivo, extrairTabelas, markdownParaHtml } from "@hubagentes/nucleo";
import { ArrowDown, ArrowUp, ArrowUpRight, Download, FileText, LayoutGrid, Search, Table2, X } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { BotaoCopiar } from "../componentes/Textos";
import { cx } from "../componentes/util";
import { type Cartao, cartoesDoConteudo, dominio } from "./cartoes";

export interface DocVisto {
  titulo: string;
  conteudo: string;
  /** De onde veio ("Resultado da execução #3", o caminho do arquivo). */
  origem?: string | undefined;
  /** Os arquivos para baixar (os do resultado). */
  arquivos?: readonly Arquivo[] | undefined;
  /** Um arquivo salvo, para baixar o original pelo hub. */
  caminho?: string | undefined;
  aviso?: string | undefined;
  /** "planilha" abre na tabela. */
  formato?: string | undefined;
  /** D87: um gráfico (SVG) ou uma imagem salva, mostrada como imagem. */
  imagem?: boolean | undefined;
}

export const useVisualizador = create<{ doc: DocVisto | null; abrir: (doc: DocVisto) => void; fechar: () => void }>((set) => ({
  doc: null,
  abrir: (doc) => set({ doc }),
  fechar: () => set({ doc: null }),
}));

/** Abre um arquivo salvo pela equipe: o hub lê (Word, Excel, CSV, texto) e manda o texto. */
export async function abrirArquivoSalvo(caminho: string) {
  const nome = caminho.split(/[\\/]/).at(-1) ?? caminho;
  const abrir = useVisualizador.getState().abrir;
  try {
    const r = await fetch(`/api/arquivo?caminho=${encodeURIComponent(caminho)}`);
    const d = (await r.json().catch(() => ({}))) as { texto?: string; aviso?: string; erro?: string; imagem?: boolean };
    if (!r.ok) return abrir({ titulo: nome, conteudo: "", origem: caminho, aviso: d.erro ?? "O hub não abriu este arquivo." });
    abrir({
      titulo: nome,
      conteudo: d.texto ?? "",
      origem: caminho,
      caminho,
      aviso: d.aviso,
      formato: /\.(xlsx|csv)$/i.test(nome) ? "planilha" : undefined,
      imagem: d.imagem === true,
    });
  } catch {
    abrir({ titulo: nome, conteudo: "", origem: caminho, aviso: "O hub não respondeu." });
  }
}

type Vista = "documento" | "tabela" | "cartoes";

function baixar(a: Arquivo) {
  const url = URL.createObjectURL(new Blob([a.dados as BlobPart], { type: a.tipo }));
  Object.assign(document.createElement("a"), { href: url, download: a.nome }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Um valor de célula: link e imagem viram link e miniatura; o resto, texto. */
function Celula({ valor }: { valor: string }) {
  const md = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(valor.trim());
  const url = md?.[2] ?? (/^https?:\/\/\S+$/.test(valor.trim()) ? valor.trim() : undefined);
  if (url && /\.(png|jpe?g|gif|webp|avif)(\?\S*)?$/i.test(url)) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer">
        <img className="vis-miniatura" src={url} alt="" loading="lazy" referrerPolicy="no-referrer" />
      </a>
    );
  }
  if (url) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer">
        {md?.[1] ?? dominio(url)}
      </a>
    );
  }
  return <>{valor.replace(/\*\*([^*]+)\*\*/g, "$1")}</>;
}

/** "R$ 1.840,50" → 1840.5; texto → NaN (a ordem cai para a alfabética). */
const numero = (v: string) => {
  const limpo = v.replace(/[R$€\s%]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(limpo) ? Number(limpo) : Number.NaN;
};

function VistaTabela({ conteudo }: { conteudo: string }) {
  const abas = useMemo(() => abasDaPlanilha(conteudo), [conteudo]);
  const [aba, setAba] = useState(0);
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<{ coluna: number; desc: boolean } | null>(null);
  const atual = abas[Math.min(aba, abas.length - 1)];
  const [cabecalho, ...linhas] = atual?.cabecalho ? atual.linhas : [[], ...(atual?.linhas ?? [])];
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const achadas = q ? linhas.filter((l) => l.some((c) => String(c).toLowerCase().includes(q))) : linhas;
    if (!ordem) return achadas;
    return [...achadas].sort((a, b) => {
      const x = String(a[ordem.coluna] ?? "");
      const y = String(b[ordem.coluna] ?? "");
      const nx = numero(x);
      const ny = numero(y);
      const r = !Number.isNaN(nx) && !Number.isNaN(ny) ? nx - ny : x.localeCompare(y, "pt-BR", { numeric: true });
      return ordem.desc ? -r : r;
    });
  }, [linhas, busca, ordem]);
  if (!atual) return null;
  const ordenar = (coluna: number) => setOrdem((o) => (o?.coluna === coluna ? (o.desc ? null : { coluna, desc: true }) : { coluna, desc: false }));
  return (
    <div className="vis-tabela">
      <div className="vis-tabela-barra">
        {abas.length > 1 && (
          <div className="vis-abas" role="tablist" aria-label="Tabelas">
            {abas.map((a, i) => (
              <button key={`${i}-${a.nome}`} type="button" role="tab" aria-selected={i === aba} className={cx(i === aba && "ativo")} onClick={() => (setAba(i), setOrdem(null))}>
                {a.nome}
              </button>
            ))}
          </div>
        )}
        <label className="vis-busca">
          <Search size={13} />
          <input type="search" placeholder="Buscar na tabela" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar na tabela" />
        </label>
        <small className="dica">
          {filtradas.length} de {linhas.length} {linhas.length === 1 ? "linha" : "linhas"}
        </small>
      </div>
      <div className="vis-tabela-rolagem">
        <table>
          {cabecalho && cabecalho.length > 0 && (
            <thead>
              <tr>
                <th className="vis-num" aria-label="Linha" />
                {cabecalho.map((c, i) => (
                  <th key={`${i}-${String(c)}`} aria-sort={ordem?.coluna === i ? (ordem.desc ? "descending" : "ascending") : "none"}>
                    <button type="button" onClick={() => ordenar(i)} title="Ordenar por esta coluna">
                      {String(c)}
                      {ordem?.coluna === i && (ordem.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {filtradas.map((l, i) => (
              <tr key={i}>
                <td className="vis-num">{i + 1}</td>
                {l.map((c, j) => (
                  <td key={j}>
                    <Celula valor={String(c ?? "")} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {filtradas.length === 0 && <p className="dica vis-vazio">Nenhuma linha com "{busca}".</p>}
      </div>
    </div>
  );
}

function VistaCartoes({ cartoes }: { cartoes: readonly Cartao[] }) {
  return (
    <ul className="vis-cartoes">
      {cartoes.map((c, i) => (
        <li key={`${i}-${c.titulo}`} className="vis-cartao">
          {c.imagem && (
            <a className="vis-cartao-imagem" href={c.imagem} target="_blank" rel="noopener noreferrer">
              <img
                src={c.imagem}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget.parentElement as HTMLElement).hidden = true;
                }}
              />
            </a>
          )}
          <div className="vis-cartao-corpo">
            <strong>{c.titulo}</strong>
            {c.texto && <p>{c.texto}</p>}
            {c.links.length > 0 && (
              <div className="vis-cartao-links">
                {c.links.map((l) => (
                  <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" title={l.url}>
                    {l.rotulo || dominio(l.url)} <ArrowUpRight size={12} />
                  </a>
                ))}
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

const ROTULO: Record<Vista, { texto: string; icone: ReactNode }> = {
  documento: { texto: "Documento", icone: <FileText size={14} /> },
  tabela: { texto: "Tabela", icone: <Table2 size={14} /> },
  cartoes: { texto: "Cartões", icone: <LayoutGrid size={14} /> },
};

export function Visualizador() {
  const doc = useVisualizador((s) => s.doc);
  const fechar = useVisualizador((s) => s.fechar);
  const dialogo = useRef<HTMLDialogElement>(null);
  const conteudo = doc?.conteudo ?? "";
  const temTabela = useMemo(() => extrairTabelas(conteudo).tabelas.length > 0, [conteudo]);
  const cartoes = useMemo(() => cartoesDoConteudo(conteudo), [conteudo]);
  const html = useMemo(() => markdownParaHtml(conteudo, { email: false }), [conteudo]);
  const vistas: Vista[] = [
    ...(cartoes.length ? (["cartoes"] as const) : []),
    ...(temTabela && doc?.formato === "planilha" ? (["tabela"] as const) : []),
    "documento",
    ...(temTabela && doc?.formato !== "planilha" ? (["tabela"] as const) : []),
  ];
  const [escolhida, setEscolhida] = useState<Vista | null>(null);
  const vista = escolhida && vistas.includes(escolhida) ? escolhida : vistas[0]!;

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (doc && !d.open) {
      setEscolhida(null);
      d.showModal();
    } else if (!doc && d.open) d.close();
  }, [doc]);

  return (
    <dialog
      ref={dialogo}
      className="visualizador"
      aria-label={doc ? `Visualizador: ${doc.titulo}` : "Visualizador"}
      onClose={fechar}
      onClick={(e) => e.target === dialogo.current && fechar()}
    >
      {doc && (
        <div className="vis-caixa">
          <header className="vis-topo">
            <div className="vis-titulo">
              <strong>{doc.titulo}</strong>
              {doc.origem && <small title={doc.origem}>{doc.origem}</small>}
            </div>
            {vistas.length > 1 && (
              <div className="vis-vistas" role="tablist" aria-label="Como ver">
                {vistas.map((v) => (
                  <button key={v} type="button" role="tab" aria-selected={v === vista} className={cx(v === vista && "ativo")} onClick={() => setEscolhida(v)}>
                    {ROTULO[v].icone} {ROTULO[v].texto}
                    {v === "cartoes" ? ` (${cartoes.length})` : ""}
                  </button>
                ))}
              </div>
            )}
            <div className="vis-acoes">
              {conteudo && <BotaoCopiar texto={conteudo} />}
              {(doc.arquivos ?? []).map((a) => (
                <button key={a.nome} type="button" className="botao botao-p" onClick={() => baixar(a)} title={`Baixar ${a.nome}`}>
                  <Download size={13} /> {a.nome.split(".").at(-1)?.toUpperCase()}
                </button>
              ))}
              {doc.caminho && (
                <a className="botao botao-p" href={`/api/arquivo/bruto?caminho=${encodeURIComponent(doc.caminho)}`} download>
                  <Download size={13} /> Baixar
                </a>
              )}
              <button type="button" className="botao botao-icone botao-fantasma" onClick={fechar} aria-label="Fechar o visualizador" title="Fechar (Esc)">
                <X size={16} />
              </button>
            </div>
          </header>
          {doc.aviso && <p className="dica dica-aviso vis-aviso">{doc.aviso}</p>}
          <div className="vis-conteudo">
            {doc.imagem && doc.caminho ? (
              // Num <img>, o SVG não roda script nem abre nada: só aparece.
              <figure className="vis-imagem">
                <img src={`/api/arquivo/bruto?caminho=${encodeURIComponent(doc.caminho)}`} alt={doc.titulo} />
              </figure>
            ) : !conteudo.trim() ? (
              <p className="dica vis-vazio">Nada para mostrar aqui.</p>
            ) : vista === "tabela" ? (
              <VistaTabela conteudo={conteudo} />
            ) : vista === "cartoes" ? (
              <VistaCartoes cartoes={cartoes} />
            ) : (
              // biome-ignore lint/security/noDangerouslySetInnerHtml: o núcleo escapa tudo e só gera marcas conhecidas
              <article className="md vis-documento" dangerouslySetInnerHTML={{ __html: html }} />
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
