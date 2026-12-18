/**
 * Etapa 15 (D54, D55): os projetos. Um projeto é uma pasta do computador; o que se sabe dele fica
 * em `.hubagentes/`, em arquivos .md que qualquer editor abre. As IAs das tarefas do projeto
 * leem essa pasta antes de trabalhar e registram nela (o estado na hora; o resto vira proposta
 * que a pessoa aceita ou descarta aqui).
 *
 * Os documentos vêm sempre do disco, pelo hub: editados em outro programa, aparecem atualizados.
 */
import { type AndamentoDoProjeto, andamentoDoProjeto, lerPropriedades, type Projeto, type PropostaDoProjeto, type SituacaoNoProjeto } from "@hubagentes/nucleo";
import { Check, FileText, FolderOpen, FolderPlus, MessagesSquare, Pencil, Plus, RefreshCw, Search, Trash, TriangleAlert, X } from "lucide-react";
import { type FormEvent, Fragment, useCallback, useEffect, useId, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { catalogo, nomeDoTrabalho } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { useVisualizador } from "../visualizador/Visualizador";
import { PedidoRapido } from "./PedidoRapido";
import { cx, plural } from "./util";

interface DocumentoDoProjeto {
  caminho: string;
  absoluto: string;
  titulo: string;
  tipo?: string;
  situacao?: string;
  tamanho: number;
  alterado_em: string;
  conflito: boolean;
}

async function pedir<T>(caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(`/api/projetos${caminho}`, {
    method: corpo === undefined ? "GET" : "POST",
    ...(corpo === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
  });
  const d = (await r.json().catch(() => ({}))) as T & { erro?: string };
  if (!r.ok) throw new Error(d.erro ?? "O hub não respondeu.");
  return d;
}

const quando = (iso: string) => {
  const d = new Date(iso);
  const hoje = new Date();
  return d.toDateString() === hoje.toDateString()
    ? `hoje, ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
    : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
};

/** Abre um documento no visualizador, sem as propriedades do topo (elas viram a linha de origem). */
async function abrirDocumento(doc: Pick<DocumentoDoProjeto, "absoluto" | "titulo" | "caminho">) {
  const abrir = useVisualizador.getState().abrir;
  try {
    const r = await fetch(`/api/arquivo?caminho=${encodeURIComponent(doc.absoluto)}`);
    const d = (await r.json().catch(() => ({}))) as { texto?: string; erro?: string };
    if (!r.ok) return abrir({ titulo: doc.titulo, conteudo: "", origem: `.hubagentes/${doc.caminho}`, aviso: d.erro ?? "O hub não abriu este documento." });
    const { propriedades, corpo } = lerPropriedades(d.texto ?? "");
    const extras = Object.entries(propriedades)
      .filter(([k]) => k !== "projeto")
      .map(([k, v]) => `${k}: ${v}`)
      .join(" · ");
    abrir({ titulo: doc.titulo, conteudo: corpo, origem: `.hubagentes/${doc.caminho}${extras ? ` · ${extras}` : ""}`, caminho: doc.absoluto });
  } catch {
    abrir({ titulo: doc.titulo, conteudo: "", origem: `.hubagentes/${doc.caminho}`, aviso: "O hub não respondeu." });
  }
}

/** Quem propôs: a IA de uma parte (pelo tipo de trabalho). D82: sem nomes de agente. */
const nomeDoAutor = (id: string) => (catalogo.has(id) ? `A IA (${nomeDoTrabalho(id).toLowerCase()})` : "A IA");

const oQueAProposta = (p: PropostaDoProjeto) =>
  p.documento.startsWith("decisoes/")
    ? `a decisão "${/^#\s+(.+)$/m.exec(lerPropriedades(p.conteudo).corpo)?.[1]?.trim() ?? p.documento}"`
    : `uma mudança em ${p.documento}`;

// ───────────────────────────── a lista ─────────────────────────────

function NovoProjeto({ aoCriar }: { aoCriar: (p: Projeto) => void }) {
  const [nome, setNome] = useState("");
  const [pasta, setPasta] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const idNome = useId();
  const idPasta = useId();

  async function criar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      const { projeto } = await pedir<{ projeto: Projeto }>("", { nome, pasta });
      setNome("");
      setPasta("");
      aoCriar(projeto);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="cartao novo-projeto" onSubmit={criar} aria-label="Novo projeto">
      <h2 className="cartao-titulo">
        <FolderPlus size={15} /> Novo projeto
      </h2>
      <div className="novo-projeto-campos">
        <div className="campo">
          <label htmlFor={idNome}>Nome</label>
          <input id={idNome} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Site da loja" maxLength={80} />
        </div>
        <div className="campo">
          <label htmlFor={idPasta}>Pasta no computador</label>
          <input id={idPasta} value={pasta} onChange={(e) => setPasta(e.target.value)} placeholder="~/projetos/loja" spellCheck={false} />
        </div>
      </div>
      <p className="dica">
        A pasta passa a ser autorizada para as IAs (ler e criar arquivos). O hub cria nela a <code>.hubagentes/</code> com o
        PROJETO.md, o ESTADO_ATUAL.md e o CONVENCOES.md; se ela já existir, os arquivos ficam como estão.
      </p>
      {erro && (
        <p className="erro-linha" role="alert">
          <TriangleAlert size={14} /> {erro}
        </p>
      )}
      <div>
        <button type="submit" className="botao botao-primario" disabled={enviando || !nome.trim() || !pasta.trim()}>
          {enviando ? "Criando…" : "Criar projeto"}
        </button>
      </div>
    </form>
  );
}

export function PaginaProjetos() {
  const { projetos, tarefas, conexao } = useLoja(useShallow((s) => ({ projetos: s.projetos, tarefas: s.tarefas, conexao: s.conexao })));
  const acoes = useLoja.getState;

  return (
    <div className="pagina pagina-projetos">
      <header className="pagina-topo">
        <div>
          <span className="sobretitulo">Pastas de trabalho</span>
          <h1>Projetos</h1>
          <p className="dica">
            Um projeto é uma pasta do computador. O que se sabe dele fica em <code>.hubagentes/</code>, em arquivos .md que qualquer
            editor abre, e as IAs das tarefas do projeto leem antes de trabalhar.
          </p>
        </div>
      </header>

      {conexao === "local" ? (
        <p className="cartao dica">Projetos precisam do hub, que mexe nas pastas do computador: abra pelo app do HUD de Criação (ou npm run hub).</p>
      ) : (
        <div className="pilha">
          {projetos.length > 0 && (
            <ul className="lista-linhas" aria-label="Projetos">
              {projetos.map((p) => {
                const n = tarefas.filter((t) => t.projeto === p.id).length;
                return (
                  <li key={p.id}>
                    <button type="button" className="lista-linhas-nome linha-clicavel" onClick={() => acoes().navegar({ pagina: "projeto", id: p.id })}>
                      <strong>{p.nome}</strong>
                      <small>
                        {p.pasta} · {n ? plural(n, "tarefa", "tarefas") : "sem tarefas"}
                      </small>
                    </button>
                    {p.propostas.length > 0 && <span className="pilula pilula-aviso">{plural(p.propostas.length, "proposta", "propostas")}</span>}
                  </li>
                );
              })}
            </ul>
          )}
          <NovoProjeto aoCriar={(p) => (acoes().avisar(`Projeto "${p.nome}" criado.`), acoes().navegar({ pagina: "projeto", id: p.id }))} />
        </div>
      )}
    </div>
  );
}

// ───────────────────────────── um projeto ─────────────────────────────

function Propostas({ projeto, aoDecidir }: { projeto: Projeto; aoDecidir: () => void }) {
  const [decidindo, setDecidindo] = useState<string | null>(null);
  const acoes = useLoja.getState;
  if (!projeto.propostas.length) return null;

  async function decidir(p: PropostaDoProjeto, aceitar: boolean) {
    setDecidindo(p.id);
    try {
      const r = await pedir<{ aceita: boolean; conflito?: string; curto?: string }>(`/${encodeURIComponent(projeto.id)}/propostas/${encodeURIComponent(p.id)}/${aceitar ? "aceitar" : "descartar"}`, {});
      if (!r.aceita) acoes().avisar("Proposta descartada.");
      else if (r.conflito) {
        acoes().avisar(`${p.documento} tinha mudado fora do hub: para não apagar essa edição, a proposta foi salva ao lado, em ${r.conflito.split(/[\\/]/).at(-1)}.`, "erro");
      } else acoes().avisar(`${p.documento} atualizado.`);
      aoDecidir();
    } catch (falha) {
      acoes().avisar(falha instanceof Error ? falha.message : String(falha), "erro");
    } finally {
      setDecidindo(null);
    }
  }

  return (
    <section className="secao-projeto" aria-label="Propostas das IAs">
      <h2 className="secao-titulo">
        Propostas das IAs <span>{projeto.propostas.length}</span>
      </h2>
      <p className="dica">Os documentos oficiais (a visão geral, as convenções e as decisões) só mudam quando você aceita.</p>
      <ul className="lista-linhas lista-propostas">
        {projeto.propostas.map((p) => (
          <li key={p.id}>
            <div className="lista-linhas-nome">
              <strong>
                {nomeDoAutor(p.autor)} propôs {oQueAProposta(p)}
              </strong>
              <small>
                {quando(p.em)}
                {p.motivo ? ` · ${p.motivo}` : ""}
              </small>
            </div>
            <button
              type="button"
              className="botao botao-p"
              onClick={() =>
                useVisualizador.getState().abrir({
                  titulo: `Proposta: ${p.documento}`,
                  conteudo: lerPropriedades(p.conteudo).corpo,
                  origem: `${nomeDoAutor(p.autor)}${p.motivo ? ` · ${p.motivo}` : ""}`,
                })
              }
            >
              <FileText size={13} /> Ver
            </button>
            <button type="button" className="botao botao-primario botao-p" disabled={decidindo === p.id} onClick={() => void decidir(p, true)}>
              <Check size={13} /> Aceitar
            </button>
            <button type="button" className="botao botao-fantasma botao-p" disabled={decidindo === p.id} onClick={() => void decidir(p, false)} aria-label="Descartar a proposta">
              <X size={13} /> Descartar
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Documentos({ documentos, carregando, erro, aoAtualizar }: { documentos: DocumentoDoProjeto[] | null; carregando: boolean; erro: string | null; aoAtualizar: () => void }) {
  return (
    <section className="secao-projeto" aria-label="Pasta de conhecimento">
      <h2 className="secao-titulo secao-titulo-acao">
        <span className="secao-titulo-rotulo">
          Pasta de conhecimento <span>{documentos?.length || ""}</span>
        </span>
        <button type="button" className="botao botao-fantasma botao-p" onClick={aoAtualizar} disabled={carregando} title="Ler de novo do disco">
          <RefreshCw size={13} className={cx(carregando && "girando")} /> Atualizar
        </button>
      </h2>
      {erro ? (
        <p className="erro-linha" role="alert">
          <TriangleAlert size={14} /> {erro}
        </p>
      ) : documentos === null ? (
        <p className="dica">Lendo a pasta…</p>
      ) : documentos.length === 0 ? (
        <p className="dica">A pasta .hubagentes está vazia.</p>
      ) : (
        <ul className="lista-linhas lista-documentos">
          {documentos.map((d) => (
            <li key={d.caminho}>
              <button type="button" className="lista-linhas-nome linha-clicavel" onClick={() => void abrirDocumento(d)}>
                <strong>{d.titulo}</strong>
                <small>
                  {d.caminho} · {quando(d.alterado_em)}
                </small>
              </button>
              {d.conflito ? (
                <span className="pilula pilula-aviso" title="O hub guardou esta cópia porque o original tinha mudado fora dele: junte os dois e apague a cópia.">
                  cópia de conflito
                </span>
              ) : d.situacao && d.situacao !== "ativo" && d.situacao !== "aceita" ? (
                <span className="pilula">{d.situacao}</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ───────────────────────────── andamento e busca (Etapa 16) ─────────────────────────────

const SITUACAO: Record<SituacaoNoProjeto, { rotulo: string; classe?: string }> = {
  feita: { rotulo: "feita", classe: "pilula-ok" },
  em_andamento: { rotulo: "em andamento" },
  esperando: { rotulo: "esperando você", classe: "pilula-aviso" },
  na_fila: { rotulo: "na fila" },
  rotina: { rotulo: "rotina" },
};

function Andamento({ andamento }: { andamento: AndamentoDoProjeto }) {
  const acoes = useLoja.getState;
  if (!andamento.tarefas.length) return null;
  const { feitas, total, percentual, por_situacao: n, pendencias } = andamento;
  const comPeso = andamento.tarefas.some((t) => t.situacao !== "rotina" && t.peso !== 1);
  const contagem = (["em_andamento", "esperando", "na_fila", "rotina"] as const).filter((k) => n[k] > 0).map((k) => `${n[k]} ${SITUACAO[k].rotulo}`);
  return (
    <section className="secao-projeto" aria-label="Andamento do projeto">
      <h2 className="secao-titulo">Andamento</h2>
      <div className="cartao andamento-cartao" title="Calculado pelo que o hub registrou nas tarefas, nunca por uma IA.">
        {percentual !== null ? (
          <>
            <div className="andamento-numeros">
              <strong>{percentual}%</strong>
              <span>{comPeso ? `${feitas} de ${total} pontos (pelo peso das tarefas)` : `${feitas} de ${total} ${total === 1 ? "tarefa feita" : "tarefas feitas"}`}</span>
            </div>
            <div className="andamento-barra" role="progressbar" aria-label="Progresso do projeto" aria-valuenow={percentual} aria-valuemin={0} aria-valuemax={100}>
              <span style={{ width: `${percentual}%` }} />
            </div>
          </>
        ) : (
          <p className="dica">Só rotinas por enquanto: as tarefas que se repetem não contam no progresso.</p>
        )}
        {contagem.length > 0 && <p className="andamento-contagem">{contagem.join(" · ")}</p>}
        {pendencias.length > 0 && (
          <div className="andamento-pendencias">
            <span className="rotulo-mono">Pendências dos últimos registros</span>
            <ul>
              {pendencias.slice(0, 8).map((p) => (
                <li key={p.tarefa_id}>
                  <button type="button" className="link" onClick={() => acoes().navegar({ pagina: "tarefa", id: p.tarefa_id, aba: "conversa" })}>
                    {p.tarefa}
                  </button>
                  : {p.texto}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

interface Achado {
  chave: string;
  tipo: "entrega" | "pedido" | "nota" | "documento";
  titulo: string;
  trecho: string;
  tarefa_id?: string;
  ref?: string;
  em: string;
}

/** «palavra» vira destaque. */
function Trecho({ texto }: { texto: string }) {
  const partes = texto.split(/«([^»]*)»/);
  return (
    <>
      {partes.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

function BuscaNoProjeto({ projeto }: { projeto: Projeto }) {
  const [consulta, setConsulta] = useState("");
  const [achados, setAchados] = useState<Achado[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const acoes = useLoja.getState;
  const idCampo = useId();

  async function buscar(e: FormEvent) {
    e.preventDefault();
    if (!consulta.trim()) return;
    setBuscando(true);
    try {
      const r = await fetch(`/api/historico?q=${encodeURIComponent(consulta)}&projeto=${encodeURIComponent(projeto.id)}`);
      const d = (await r.json().catch(() => ({}))) as { achados?: Achado[]; erro?: string };
      if (!r.ok) throw new Error(d.erro ?? "O hub não respondeu.");
      setAchados(d.achados ?? []);
      setErro(null);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setBuscando(false);
    }
  }

  function abrir(a: Achado) {
    if (a.tipo === "documento" && a.ref) {
      const caminho = /\(([^)]+)\)$/.exec(a.titulo)?.[1] ?? a.titulo;
      return void abrirDocumento({ absoluto: a.ref, titulo: a.titulo.replace(/\s*\([^)]+\)$/, ""), caminho });
    }
    if (a.tarefa_id) acoes().navegar({ pagina: "tarefa", id: a.tarefa_id, aba: "conversa" });
  }

  return (
    <section className="secao-projeto" aria-label="Buscar no histórico do projeto">
      <h2 className="secao-titulo">Buscar no histórico</h2>
      <form className="busca-historico" onSubmit={buscar} role="search">
        <label htmlFor={idCampo} className="visualmente-oculto">
          O que procurar no histórico do projeto
        </label>
        <Search size={14} aria-hidden="true" />
        <input id={idCampo} value={consulta} onChange={(e) => setConsulta(e.target.value)} placeholder="Uma decisão, uma entrega, um pedido…" />
        <button type="submit" className="botao botao-p" disabled={buscando || !consulta.trim()}>
          {buscando ? "Buscando…" : "Buscar"}
        </button>
      </form>
      {erro && (
        <p className="erro-linha" role="alert">
          <TriangleAlert size={14} /> {erro}
        </p>
      )}
      {achados && achados.length === 0 && <p className="dica">Nada com essas palavras nas entregas, pedidos, notas e documentos do projeto.</p>}
      {achados && achados.length > 0 && (
        <ul className="lista-linhas lista-achados" aria-label="Achados">
          {achados.map((a) => (
            <li key={a.chave}>
              <button type="button" className="lista-linhas-nome linha-clicavel" onClick={() => abrir(a)}>
                <strong>
                  {a.tipo === "documento" ? <FileText size={13} /> : <MessagesSquare size={13} />} {a.titulo}
                </strong>
                <small className="achado-trecho">
                  <Trecho texto={a.trecho} />
                </small>
              </button>
              <span className="pilula">{a.tipo}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PaginaProjeto({ id }: { id: string }) {
  const projeto = useLoja((s) => s.projetos.find((p) => p.id === id));
  const tarefas = useLoja(useShallow((s) => s.tarefas.filter((t) => t.projeto === id)));
  const vidas = useLoja((s) => s.vidas);
  const conexao = useLoja((s) => s.conexao);
  // Etapa 16: o andamento, só do que o hub registrou (nenhum número vem da IA).
  const andamento = useMemo(() => andamentoDoProjeto(tarefas, vidas, id), [tarefas, vidas, id]);
  const acoes = useLoja.getState;
  const [documentos, setDocumentos] = useState<DocumentoDoProjeto[] | null>(null);
  const [existe, setExiste] = useState(true);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const ler = useCallback(async () => {
    setCarregando(true);
    try {
      const d = await pedir<{ existe: boolean; documentos: DocumentoDoProjeto[] }>(`/${encodeURIComponent(id)}/documentos`);
      setDocumentos(d.documentos);
      setExiste(d.existe);
      setErro(null);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setCarregando(false);
    }
  }, [id]);

  // Lê ao abrir, quando as propostas mudam (uma aceita grava) e ao voltar para a janela (edição de fora).
  const propostas = projeto?.propostas.length ?? 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: as propostas mudando é o sinal para ler de novo
  useEffect(() => {
    if (conexao === "local" || !projeto) return;
    void ler();
  }, [ler, conexao, propostas, !!projeto]);
  useEffect(() => {
    const aoVoltar = () => void ler();
    window.addEventListener("focus", aoVoltar);
    return () => window.removeEventListener("focus", aoVoltar);
  }, [ler]);

  if (!projeto) {
    return (
      <div className="pagina pagina-estreita">
        <h1>Projeto não encontrado</h1>
        <p className="dica">Ele pode ter sido tirado do hub (a pasta continua no computador).</p>
        <button type="button" className="botao" onClick={() => acoes().navegar({ pagina: "projetos" })}>
          Ver os projetos
        </button>
      </div>
    );
  }

  async function renomear() {
    const nome = window.prompt("Novo nome do projeto:", projeto!.nome)?.trim();
    if (!nome || nome === projeto!.nome) return;
    try {
      await pedir(`/${encodeURIComponent(id)}/renomear`, { nome });
    } catch (falha) {
      acoes().avisar(falha instanceof Error ? falha.message : String(falha), "erro");
    }
  }

  async function remover() {
    if (!window.confirm(`Tirar "${projeto!.nome}" do hub? A pasta e os documentos continuam no computador; as tarefas ficam sem projeto.`)) return;
    try {
      await pedir(`/${encodeURIComponent(id)}/remover`, {});
      for (const t of tarefas) acoes().moverParaProjeto(t.id, undefined);
      acoes().navegar({ pagina: "projetos" });
      acoes().avisar("Projeto tirado do hub. A pasta continua no computador.");
    } catch (falha) {
      acoes().avisar(falha instanceof Error ? falha.message : String(falha), "erro");
    }
  }

  return (
    <div className="pagina pagina-projeto">
      <header className="pagina-topo">
        <div>
          <span className="sobretitulo">Projeto</span>
          <h1>{projeto.nome}</h1>
          <p className="dica pasta-do-projeto">
            <FolderOpen size={13} /> <code>{projeto.pasta}</code>
          </p>
        </div>
        <div className="acoes">
          <button type="button" className="botao botao-icone botao-fantasma" onClick={() => void renomear()} title="Renomear" aria-label="Renomear o projeto">
            <Pencil size={15} />
          </button>
          <button type="button" className="botao botao-icone botao-fantasma" onClick={() => void remover()} title="Tirar do hub" aria-label="Tirar o projeto do hub">
            <Trash size={15} />
          </button>
        </div>
      </header>

      {!existe && (
        <p className="cartao erro-linha" role="alert">
          <TriangleAlert size={14} /> A pasta do projeto não foi encontrada: ela foi movida ou apagada? As IAs trabalham sem a pasta de conhecimento até ela voltar.
        </p>
      )}

      <div className="pilha">
        <section className="secao-projeto" aria-label="Pedir neste projeto">
          <h2 className="secao-titulo">Pedir neste projeto</h2>
          <PedidoRapido key={projeto.id} projeto={projeto.id} conversa />
        </section>

        <Andamento andamento={andamento} />

        <Propostas projeto={projeto} aoDecidir={() => void ler()} />

        <section className="secao-projeto" aria-label="Tarefas do projeto">
          <h2 className="secao-titulo secao-titulo-acao">
            <span className="secao-titulo-rotulo">
              Tarefas <span>{tarefas.length || ""}</span>
            </span>
            <button type="button" className="botao botao-fantasma botao-p" onClick={() => acoes().abrirCriacao(undefined, projeto.id)}>
              <Plus size={13} /> Nova tarefa
            </button>
          </h2>
          {tarefas.length ? (
            <ul className="lista-linhas">
              {tarefas.map((t) => {
                const situacao = andamento.tarefas.find((x) => x.id === t.id)?.situacao ?? "na_fila";
                return (
                  <li key={t.id}>
                    <button type="button" className="lista-linhas-nome linha-clicavel" onClick={() => acoes().navegar({ pagina: "tarefa", id: t.id, aba: "conversa" })}>
                      <strong>{t.nome || "Tarefa sem nome"}</strong>
                      {t.descricao && <small>{t.descricao}</small>}
                    </button>
                    <span className={cx("pilula", SITUACAO[situacao].classe)}>{SITUACAO[situacao].rotulo}</span>
                    {situacao !== "rotina" && (
                      <label className="peso-tarefa" title="Quanto esta tarefa pesa no progresso do projeto">
                        peso
                        <select value={t.peso ?? 1} onChange={(e) => acoes().pesarTarefa(t.id, Number(e.target.value))} aria-label={`Peso de ${t.nome} no progresso`}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="dica">Nenhuma tarefa ainda. Peça acima, crie uma, ou mude o projeto de uma tarefa no cabeçalho dela.</p>
          )}
        </section>

        <BuscaNoProjeto projeto={projeto} />

        <Documentos documentos={documentos} carregando={carregando} erro={erro} aoAtualizar={() => void ler()} />
      </div>
    </div>
  );
}

/** No cabeçalho da tarefa: em qual projeto ela está (e trocar). */
export function ProjetoDaTarefa({ tarefaId, projetoId }: { tarefaId: string; projetoId: string | undefined }) {
  const projetos = useLoja((s) => s.projetos);
  const id = useId();
  if (!projetos.length && !projetoId) return null;
  const atual = projetos.find((p) => p.id === projetoId);
  return (
    <span className="meta meta-projeto">
      <FolderOpen size={13} />
      <label htmlFor={id} className="visualmente-oculto">
        Projeto da tarefa
      </label>
      <select id={id} value={atual?.id ?? ""} onChange={(e) => useLoja.getState().moverParaProjeto(tarefaId, e.target.value || undefined)}>
        <option value="">Sem projeto</option>
        {projetos.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nome}
          </option>
        ))}
      </select>
      {atual && (
        <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "projeto", id: atual.id })}>
          abrir
        </button>
      )}
    </span>
  );
}
