/**
 * D114: a conversa, como um CLI ou o chat de uma IA. O cabeçalho do protótipo Main (a tarefa, as
 * etapas em pílulas, Terminal | Etapas); embaixo, tudo na ordem: o pedido, a resposta, o plano, e
 * cada execução no terminal. Com uma execução rodando, o campo vira o recado dentro do terminal.
 */
import { type EstadoDaExecucao, type EventoDaSessao, execucaoAberta, iasDoPlano, type PlanoDaSessao, planoProposto, type Provedor, quandoEmPalavras } from "@hubagentes/nucleo";
import { useEffect, useMemo, useRef, useState } from "react";
import { type BaseDasIas, iaEModelo, nomeDaIa } from "../ias";
import { useLoja } from "../loja";
import type { AoVivo } from "../tipos";
import { arquivosDaConversa, blocosDaConversa, copiasDesfeitas, rotuloCurto, ultimaExecucao } from "../transcricao";
import { Entrada } from "./Entrada";
import { ComecaSozinha } from "./Gatilhos";
import { CheckPequeno, Hexagono, Info, Reticencias } from "./icones";
import { ArquivosDaConversa, Markdown } from "./Markdown";
import { CartaoDoPlano, colunasDoPlano } from "./Plano";
import { SeletoresDeIa, useBaseDasIas } from "./Seletor";
import { Pedido, Terminal, useAgora } from "./Terminal";

type Vista = "terminal" | "etapas";

/** As etapas das pílulas e da vista Etapas: as da última execução, ou as do plano proposto. */
interface EtapaResumo {
  id: string;
  titulo: string;
  descricao: string;
  estado: "na_fila" | "trabalhando" | "feita" | "falhou" | "parada";
  ia: string;
  provedor: EstadoDaExecucao["etapas"][number]["provedor"] | "auto";
  modelo: string;
  /** D116: no Automático, a IA que vai rodar. */
  vai?: Provedor | undefined;
  /** As etapas que terminam antes desta (as colunas da vista Etapas). */
  depois_de: string[];
}

export function etapasDoCabecalho(eventos: readonly EventoDaSessao[], ias?: BaseDasIas | undefined): { etapas: EtapaResumo[]; plano?: string | undefined; execucao?: EstadoDaExecucao | undefined } {
  const proposto = planoProposto(eventos);
  const x = ultimaExecucao(eventos);
  const doPlano = (plano: PlanoDaSessao | undefined) => (plano && ias ? iasDoPlano(plano, ias.base, ias.conectadas) : undefined);
  if (proposto && (!x || x.fim)) {
    const vao = doPlano(proposto);
    return {
      plano: proposto.id,
      etapas: proposto.etapas.map((e) => ({ id: e.id, titulo: e.titulo, descricao: e.descricao, estado: "na_fila", ia: iaEModelo(e.ia, e.modelo, vao?.get(e.id)?.provedor), provedor: e.ia, modelo: e.modelo, vai: vao?.get(e.id)?.provedor, depois_de: e.depois_de })),
    };
  }
  if (!x) return { etapas: [] };
  const vao = doPlano(x.plano);
  return {
    execucao: x,
    plano: x.plano?.id,
    etapas: x.etapas.map((e) => {
      const p = x.plano?.etapas.find((d) => d.id === e.id);
      const provedor = e.provedor ?? p?.ia ?? "auto";
      const modelo = e.provedor ? e.modelo || "padrão" : (p?.modelo ?? "");
      return { id: e.id, titulo: e.titulo, descricao: p?.descricao ?? "", estado: e.estado, ia: iaEModelo(provedor, modelo, vao?.get(e.id)?.provedor), provedor, modelo, vai: vao?.get(e.id)?.provedor, depois_de: p?.depois_de ?? [] };
    }),
  };
}

export function Conversa() {
  const rota = useLoja((s) => s.rota);
  const aberta = useLoja((s) => s.aberta);
  const semIa = useLoja((s) => s.ias.conexoes.length === 0);
  const [vista, setVista] = useState<Vista>("terminal");
  const [menu, setMenu] = useState(false);
  const [sozinha, setSozinha] = useState(false);
  const [exemplo, setExemplo] = useState<string | undefined>();
  const fim = useRef<HTMLDivElement>(null);
  const perto = useRef(true);

  const id = rota.tela === "conversa" ? rota.id : undefined;
  const carregada = aberta && aberta.sessao.id === id ? aberta : undefined;
  const eventos = carregada?.eventos ?? [];
  const vivo = carregada?.aoVivo ?? null;
  const blocos = useMemo(() => blocosDaConversa(eventos), [eventos]);
  const ias = useBaseDasIas();
  const cab = useMemo(() => etapasDoCabecalho(eventos, ias), [eventos, ias]);
  const aberto = useMemo(() => execucaoAberta(eventos), [eventos]);
  const desfeitas = useMemo(() => copiasDesfeitas(eventos), [eventos]);
  const pasta = carregada?.pasta;
  const arquivos = useMemo(() => arquivosDaConversa(eventos, pasta), [eventos, pasta]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: outra conversa começa no terminal, com o menu fechado
  useEffect(() => {
    setVista("terminal");
    setMenu(false);
  }, [id]);

  // Rola junto com a conversa, se a pessoa já estava lá embaixo.
  useEffect(() => {
    const olhar = () => {
      perto.current = window.innerHeight + window.scrollY >= document.body.scrollHeight - 160;
    };
    window.addEventListener("scroll", olhar, { passive: true });
    return () => window.removeEventListener("scroll", olhar);
  }, []);
  const tamanho = eventos.length + (vivo ? JSON.stringify(vivo).length : 0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: rola quando chega coisa nova
  useEffect(() => {
    if (perto.current) fim.current?.scrollIntoView({ block: "end" });
  }, [tamanho]);

  // Esc para parar (como no CLI), quando algo está rodando.
  const rodando = !!vivo && (Object.keys(vivo.trabalhos).length > 0 || !!vivo.resposta);
  useEffect(() => {
    if (!rodando || !aberto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector(".veu")) return;
      void useLoja.getState().parar();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [rodando, aberto]);

  if (id && !carregada) {
    return (
      <>
        <header className="cabeca">
          <div className="cabeca-titulo">
            <span>Conversa</span>
            <h1>Abrindo…</h1>
          </div>
        </header>
        <main className="corpo" />
      </>
    );
  }

  const s = carregada?.sessao;
  const subtitulo = s
    ? [s.agendamento ? `Tarefa · ${quandoEmPalavras(s.agendamento).replace(/^./, (c) => c.toLowerCase())}` : "Conversa", s.execucoes ? `execução #${s.execucoes}` : undefined, s.agendamento && !s.ativa ? "pausada" : undefined]
        .filter(Boolean)
        .join(" · ")
    : "Conversa nova";

  return (
    <ArquivosDaConversa.Provider value={arquivos}>
      <header className="cabeca">
        <div className="cabeca-titulo">
          <span>{subtitulo}</span>
          <h1>{s?.titulo ?? "Novo pedido"}</h1>
        </div>
        {cab.etapas.length > 1 || (cab.execucao && cab.etapas.length) ? <Pilulas etapas={cab.etapas} /> : null}
        {s && cab.etapas.length ? (
          <div className="alternador" role="group" aria-label="Como ver a execução">
            <button type="button" aria-pressed={vista === "terminal"} onClick={() => setVista("terminal")}>
              Terminal
            </button>
            <button type="button" aria-pressed={vista === "etapas"} onClick={() => setVista("etapas")}>
              Etapas
            </button>
          </div>
        ) : null}
        {s ? (
          <div className="menu-cab">
            <button type="button" className="botao-icone" aria-label="Mais opções da conversa" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <Reticencias />
            </button>
            {menu ? <MenuDaConversa aoFechar={() => setMenu(false)} aoComecaSozinha={() => setSozinha(true)} /> : null}
          </div>
        ) : null}
      </header>

      {vista === "etapas" && s ? (
        <VistaEtapas
          etapas={cab.etapas}
          plano={cab.plano}
          editavel={!cab.execucao || !cab.execucao.fim}
          aoVer={(etapa) => {
            setVista("terminal");
            requestAnimationFrame(() => {
              const alvo = cab.execucao ? document.getElementById(`etapa-${cab.execucao.id}-${etapa}`) : undefined;
              (alvo ?? document.querySelector(".cartao-plano, .plano-longo"))?.scrollIntoView({ block: "start", behavior: "smooth" });
            });
          }}
        />
      ) : (
        <main className="corpo">
          {!s ? (
            <div className="boas-vindas coluna">
              <h2>O que você quer fazer?</h2>
              <p>Converse como numa IA. Para uma tarefa, ela propõe um plano em etapas; você escolhe a IA de cada uma e começa. Tarefas longas podem rodar em mais de uma IA ao mesmo tempo.</p>
              {semIa ? (
                <div className="nota-caixa">
                  <Info />
                  <span>
                    Nenhuma IA conectada ainda.{" "}
                    <button type="button" className="link" onClick={() => useLoja.getState().irPara({ tela: "conectar" })}>
                      Conectar uma IA
                    </button>
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          {blocos.map((b, i) => {
            switch (b.tipo) {
              case "voce":
                return (
                  <div key={b.id} className="bloco-pedido coluna linha">
                    {i === 0 ? <span className="pedido-rotulo">O que você pediu</span> : null}
                    <div className="pedido-caixa">
                      › {b.texto}
                      {b.arquivos.length ? (
                        <div className="anexos">
                          {b.arquivos.map((n) => (
                            <span key={n} className="chip-escuro">
                              {n}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              case "ia":
                return (
                  <div key={b.id} className="coluna linha">
                    <div className="resposta-meta">{iaEModelo(b.provedor, b.modelo || "padrão")}</div>
                    {b.erro ? <div className="resposta erro">{b.texto || b.erro}</div> : <Markdown className="resposta" texto={b.texto} />}
                  </div>
                );
              case "plano":
                return <CartaoDoPlano key={b.id} plano={b.plano} ativo={b.ativo} guardado={s?.plano === b.plano.id && !!s?.agendamento} />;
              case "execucao":
                return <Terminal key={b.id} bloco={b} vivo={vivo} desfeitas={desfeitas} aberta={aberto?.id === b.id} liberada={s?.liberada} />;
              case "pedido":
                return (
                  <div key={b.id} className="terminal escuro coluna" style={{ padding: "12px 0" }}>
                    <PedidoSolto bloco={b} vivo={vivo} />
                  </div>
                );
              case "nota":
                return (
                  <div key={b.id} className="nota-conversa coluna linha">
                    {b.desfeito ? "↶ " : ""}
                    {b.texto}
                    {b.ir ? (
                      <>
                        {" "}
                        <button type="button" className="link" onClick={() => useLoja.getState().irPara({ tela: "conectar" })}>
                          Ir para Conectar
                        </button>
                      </>
                    ) : null}
                  </div>
                );
            }
          })}

          {vivo?.resposta ? <RespostaAoVivo resposta={vivo.resposta} /> : null}

          {!aberto ? (
            <>
              <Entrada inicial={exemplo} autoFocus={!s} placeholder={s ? "Responda ou peça outra coisa" : undefined} />
              {!s ? (
                <div className="exemplos coluna">
                  {["Resuma o contrato anexado e liste os prazos.", "Toda segunda às 8h, leia a planilha de vendas, compare com a semana anterior e monte um PDF.", "Crie uma planilha de controle de estoque com dados de exemplo."].map(
                    (t) => (
                      <button key={t} type="button" onClick={() => setExemplo(t)}>
                        {t}
                      </button>
                    ),
                  )}
                </div>
              ) : null}
            </>
          ) : null}
          <div ref={fim} />
        </main>
      )}
      {sozinha ? <ComecaSozinha aoFechar={() => setSozinha(false)} /> : null}
    </ArquivosDaConversa.Provider>
  );
}

function Pilulas(props: { etapas: readonly EtapaResumo[] }) {
  return (
    <ol className="pilulas" aria-label="Etapas">
      {props.etapas.map((e) => (
        <li key={e.id} className={`pilula ${e.estado}`} title={`${e.titulo} · ${e.ia}`}>
          {e.estado === "feita" ? <CheckPequeno /> : null}
          {e.estado === "trabalhando" ? <span className="bolinha-agora agora" /> : null}
          {e.estado === "falhou" ? <span aria-hidden="true">!</span> : null}
          {e.estado === "na_fila" || e.estado === "parada" ? <span className="bolinha-depois" /> : null}
          <span>{rotuloCurto(e.titulo)}</span>
        </li>
      ))}
    </ol>
  );
}

const ESTADO: Record<EtapaResumo["estado"], string> = { na_fila: "na fila", trabalhando: "trabalhando", feita: "feita", falhou: "falhou", parada: "parada" };

function VistaEtapas(props: { etapas: readonly EtapaResumo[]; plano?: string | undefined; editavel: boolean; aoVer: (etapa: string) => void }) {
  return (
    <main className="vista-etapas">
      <p>O mesmo andamento, em etapas. Clique numa etapa para ver o terminal dela.</p>
      <div className="vista-etapas-fila">
        {colunasDoPlano({ etapas: props.etapas }).map((coluna, c, todas) => (
          <div key={coluna[0]!.id} className="vista-etapas-coluna">
            <div className="canvas-coluna">
              {coluna.map((e) => {
                const i = props.etapas.indexOf(e);
                return (
                  <div key={e.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <button type="button" className={`etapa-grande ${e.estado}${e.estado === "trabalhando" ? " agora" : ""}`} onClick={() => props.aoVer(e.id)}>
                      <span className="estado">
                        {i + 1} · {ESTADO[e.estado]}
                      </span>
                      <strong>{e.titulo}</strong>
                      {e.descricao ? <span className="desc">{e.descricao}</span> : null}
                      <span className="chip-mono">{e.ia}</span>
                    </button>
                    {props.editavel && props.plano && e.estado === "na_fila" ? (
                      <SeletoresDeIa
                        provedor={e.provedor ?? "auto"}
                        modelo={e.modelo}
                        rotulo={`da etapa ${i + 1}`}
                        vai={e.vai}
                        aoMudar={(provedor, modelo) => void useLoja.getState().ajustar(props.plano!, e.id, provedor, modelo)}
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
            {c < todas.length - 1 ? <span className="ligacao" aria-hidden="true" /> : null}
          </div>
        ))}
      </div>
    </main>
  );
}

function RespostaAoVivo(props: { resposta: NonNullable<AoVivo["resposta"]> }) {
  const r = props.resposta;
  const agora = useAgora(true);
  const s = Math.max(0, Math.round((agora - Date.parse(r.inicio)) / 1000));
  return (
    <div className="coluna linha" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="resposta-meta">{iaEModelo(r.provedor, r.modelo || "padrão")}</div>
      {r.parcial?.trim() ? <Markdown className="resposta" texto={r.parcial} /> : null}
      <div className="status-claro" role="status">
        <Hexagono cor="#4cc38a" />
        <strong>{r.fase === "ferramenta" ? `Olhando ${r.ferramenta ?? "a pasta"}…` : r.fase === "permissao" ? "Esperando você…" : "Pensando…"}</strong>
        <span>
          {s} s · {nomeDaIa(r.provedor)}
        </span>
        <span className="faixa-clara" />
      </div>
    </div>
  );
}

function PedidoSolto(props: { bloco: Extract<ReturnType<typeof blocosDaConversa>[number], { tipo: "pedido" }>; vivo: AoVivo | null }) {
  return <Pedido evento={props.bloco.pedido} resposta={props.bloco.resposta} pendente={(props.vivo?.pedidos ?? []).includes(props.bloco.pedido.pedido)} />;
}

function MenuDaConversa(props: { aoFechar: () => void; aoComecaSozinha: () => void }) {
  const aberta = useLoja((s) => s.aberta);
  const caixa = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.parentElement?.contains(e.target as Node)) props.aoFechar();
    };
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && props.aoFechar();
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [props.aoFechar]);
  if (!aberta) return null;
  const s = aberta.sessao;
  const loja = useLoja.getState;
  const item = (texto: string, nota: string, fazer: () => void) => (
    <li>
      <button
        type="button"
        className="opcao"
        onClick={() => {
          props.aoFechar();
          fazer();
        }}
      >
        <span>{texto}</span>
        <span className="nota">{nota}</span>
      </button>
    </li>
  );
  return (
    <ul className="menu" ref={caixa} aria-label="Opções da conversa">
      {item("Começa sozinha…", s.agendamento ? "horário e gatilhos" : "gatilhos", props.aoComecaSozinha)}
      {item("Renomear", "", () => {
        const novo = window.prompt("Novo nome da conversa", s.titulo);
        if (novo?.trim()) void loja().mudar({ titulo: novo.trim() });
      })}
      {item("Abrir a pasta", "", () => void loja().abrirArquivo(""))}
      {item("Baixar o log", "tudo o que aconteceu", () => loja().baixarLog())}
      {s.liberada
        ? item("Voltar a pedir confirmação", "agora: tudo permitido", () => void loja().mudar({ liberada: false }))
        : item("Permitir tudo nesta conversa", "menos enviar", () => void loja().mudar({ liberada: true }))}
      {item("Copiar o caminho da pasta", "", () => {
        void navigator.clipboard?.writeText(aberta.pasta).catch(() => undefined);
        loja().avisar(`A pasta da conversa: ${aberta.pasta} (copiada).`);
      })}
      {item("Apagar a conversa", "", () => {
        if (window.confirm(`Apagar "${s.titulo}"? Os arquivos da pasta ficam onde estão.`)) void loja().apagar(s.id);
      })}
    </ul>
  );
}
