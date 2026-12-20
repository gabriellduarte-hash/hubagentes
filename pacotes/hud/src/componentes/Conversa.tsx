/**
 * A conversa. Em cima, o nome, as etapas e as duas formas de ver a tarefa (D118): Terminal, com tudo o
 * que aconteceu e o mais novo embaixo, ou Etapas, só com um card por etapa (D119). Preso na base, o campo (com
 * uma execução rodando, ele manda um recado). Os pedidos de confirmação ficam logo em cima do campo,
 * para não se perderem no texto.
 */
import { type EstadoDaExecucao, type EventoDaSessao, type EventoDaSessaoDe, execucaoAberta, type PlanoDaSessao, planoProposto, planosDaSessao, type Provedor, type Sessao } from "@hubagentes/nucleo";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { nomeDaIa } from "../ias";
import { useLoja } from "../loja";
import { nomeDoProjeto } from "../projetos";
import type { AoVivo } from "../tipos";
import { arquivosDaConversa, type BlocoDaConversa, blocosDaConversa, copiasDesfeitas, duracao, rotuloCurto, ultimaExecucao } from "../transcricao";
import { Entrada } from "./Entrada";
import { Etapas } from "./Etapas";
import { Execucao, Sinal, useAgora } from "./Execucao";
import { ComecaSozinha } from "./Gatilhos";
import { Simbolo } from "./icones";
import { ArquivosDaConversa, Markdown } from "./Markdown";
import { Menu, NomeNoTitulo, Opcao } from "./Menu";
import { quandoComeca } from "./Paginas";
import { LinhaDoPlano, ListaDoPlano } from "./Plano";
import { IrPara, Pedido, PedidoNoRegistro } from "./Registro";
import { NomeDaIa } from "./Seletor";

/** As etapas do cabeçalho e da vista Etapas: as do plano proposto, as da última execução, ou as do plano que o horário vai rodar. */
export interface EtapaDoCabecalho {
  id: string;
  titulo: string;
  estado: EstadoDaExecucao["etapas"][number]["estado"];
}

export function etapasDoCabecalho(eventos: readonly EventoDaSessao[]): { etapas: EtapaDoCabecalho[]; plano?: PlanoDaSessao | undefined; execucao?: EstadoDaExecucao | undefined } {
  const proposto = planoProposto(eventos);
  const x = ultimaExecucao(eventos);
  const doPlano = proposto && (!x || x.fim) ? proposto : x ? undefined : [...planosDaSessao(eventos).values()].reverse().find((p) => p.estado === "aprovado");
  if (doPlano) return { plano: doPlano, etapas: doPlano.etapas.map((e) => ({ id: e.id, titulo: e.titulo, estado: "na_fila" })) };
  return x ? { execucao: x, etapas: x.etapas.map((e) => ({ id: e.id, titulo: e.titulo, estado: e.estado })) } : { etapas: [] };
}

/** Os pedidos que esperam a pessoa agora, na ordem em que chegaram. */
export function pedidosPendentes(eventos: readonly EventoDaSessao[], vivo: AoVivo | null): EventoDaSessaoDe<"pedido">[] {
  const esperando = new Set(vivo?.pedidos ?? []);
  return eventos.flatMap((e) => (e.tipo === "pedido" && esperando.has(e.pedido) ? [e] : []));
}

/**
 * Como cada plano aparece: "lista" (espera a pessoa), "linha" (o que o horário roda, ou um trocado)
 * ou nada (a execução dele já mostra as etapas).
 */
export function comoMostrarPlano(plano: PlanoDaSessao, p: { ativo: boolean; guardado: boolean; rodou: boolean }): "lista" | "linha" | undefined {
  if (p.ativo) return "lista";
  return p.guardado || !p.rodou ? "linha" : undefined;
}

export function Conversa() {
  const rota = useLoja((s) => s.rota);
  const aberta = useLoja((s) => s.aberta);
  const [sozinha, setSozinha] = useState(false);
  const [vista, setVista] = useState<"terminal" | "etapas">("terminal");
  const rolo = useRef<HTMLDivElement>(null);
  const perto = useRef(true);

  const id = rota.tela === "conversa" ? rota.id : undefined;
  const carregada = aberta && aberta.sessao.id === id ? aberta : undefined;
  const eventos = carregada?.eventos ?? SEM_EVENTOS;
  const vivo = carregada?.aoVivo ?? null;
  const blocos = useMemo(() => blocosDaConversa(eventos), [eventos]);
  const cab = useMemo(() => etapasDoCabecalho(eventos), [eventos]);
  const aberto = useMemo(() => execucaoAberta(eventos), [eventos]);
  const desfeitas = useMemo(() => copiasDesfeitas(eventos), [eventos]);
  const pasta = carregada?.pasta;
  const arquivos = useMemo(() => arquivosDaConversa(eventos, pasta), [eventos, pasta]);
  const pendentes = useMemo(() => pedidosPendentes(eventos, vivo), [eventos, vivo]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: outra conversa começa embaixo
  useEffect(() => {
    perto.current = true;
    setSozinha(false);
    setVista("terminal");
  }, [id]);

  // Uma mensagem nova volta ao terminal: é lá que a resposta aparece.
  const mensagens = eventos.filter((e) => e.tipo === "voce").length;
  const mensagensAntes = useRef({ id, mensagens });
  useEffect(() => {
    if (mensagensAntes.current.id === id && mensagens > mensagensAntes.current.mensagens) setVista("terminal");
    mensagensAntes.current = { id, mensagens };
  }, [id, mensagens]);

  // Acompanha o que chega, se a pessoa já estava lá embaixo.
  const tamanho = `${id} ${eventos.length} ${vivo ? JSON.stringify(vivo).length : 0} ${pendentes.length}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: rola quando chega coisa nova
  useLayoutEffect(() => {
    if (perto.current && rolo.current) rolo.current.scrollTop = rolo.current.scrollHeight;
  }, [tamanho, vista]);

  // Esc para parar (como no CLI), quando algo está rodando.
  const trabalhos = Object.values(vivo?.trabalhos ?? {});
  const rodando = trabalhos.length > 0 || !!vivo?.resposta;
  useEffect(() => {
    if (!rodando) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector(".veu")) return;
      void useLoja.getState().parar();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [rodando]);

  if (!carregada) return <div className="rolo" aria-busy="true" />;

  const s = carregada.sessao;
  const falhou = !!aberto && !trabalhos.length && aberto.etapas.some((e) => e.estado === "falhou");
  const ultimaDoPlano = new Map(blocos.flatMap((b) => (b.tipo === "execucao" && b.execucao.plano ? [[b.execucao.plano.id, b.id] as const] : [])));
  const proposto = blocos.some((b) => b.tipo === "plano" && b.ativo);

  const quando = quandoComeca(s, carregada.gatilhos, (x) => useLoja.getState().sessoes.find((o) => o.id === x)?.titulo ?? x);

  const emEtapas = vista === "etapas" && cab.etapas.length > 0;
  const irParaEtapa = (etapa: string) => {
    setVista("terminal");
    perto.current = false;
    requestAnimationFrame(() => {
      const alvo = cab.execucao ? document.getElementById(`etapa-${cab.execucao.id}-${etapa}`) : document.querySelector(".lista, .plano-linha");
      alvo?.scrollIntoView({ block: cab.execucao ? "start" : "center", behavior: "smooth" });
    });
  };

  const mostrar = (b: BlocoDaConversa): ReactNode => {
    switch (b.tipo) {
      case "voce":
        return (
          <div key={b.id} className="voce">
            <span aria-hidden="true">› </span>
            {b.texto}
            {b.arquivos.length ? <div className="voce-anexos">{b.arquivos.join(", ")}</div> : null}
          </div>
        );
      case "ia":
        return (
          <div key={b.id} className="ia">
            <NomeDaIa provedor={b.provedor} modelo={b.modelo} />
            {b.erro ? <div className="erro">{b.texto || b.erro}</div> : <Markdown className="prosa" texto={b.texto} />}
          </div>
        );
      case "plano": {
        const guardado = s.plano === b.plano.id && (!!s.agendamento || carregada.gatilhos.length > 0);
        const como = comoMostrarPlano(b.plano, { ativo: b.ativo, guardado, rodou: ultimaDoPlano.has(b.plano.id) });
        return (
          <div key={b.id} className="bloco-plano">
            {b.plano.resumo && b.plano.estado !== "trocado" ? <p className="prosa">{b.plano.resumo}</p> : null}
            {como === "lista" ? <ListaDoPlano plano={b.plano} /> : como === "linha" ? <LinhaDoPlano plano={b.plano} guardado={guardado} rodando={!!aberto} /> : null}
          </div>
        );
      }
      case "execucao":
        return <Execucao key={b.id} bloco={b} vivo={vivo} desfeitas={desfeitas} antiga={!!b.execucao.fim && !!b.execucao.plano && ultimaDoPlano.get(b.execucao.plano.id) !== b.id} />;
      case "pedido":
        return <PedidoNoRegistro key={b.id} evento={b.pedido} resposta={b.resposta} pendente={pendentes.includes(b.pedido)} />;
      case "nota":
        return (
          <div key={b.id} className="nota-conversa">
            {b.desfeito ? "↶ " : ""}
            {b.texto} <IrPara ir={b.ir} />
          </div>
        );
    }
  };

  return (
    <ArquivosDaConversa.Provider value={arquivos}>
      <header className="cabeca">
        <Titulo sessao={s} />
        {quando ? (
          <span className="cabeca-quando">
            {quando}
            {s.ativa ? "" : ", pausada"}
          </span>
        ) : null}
        {cab.etapas.length > 1 && !emEtapas ? (
          <ol className="pilulas" aria-label="Etapas">
            {cab.etapas.map((e) => {
              const situacao = e.estado === "trabalhando" && vivo?.trabalhos[e.id]?.fase === "permissao" ? "espera" : e.estado;
              return (
                <li key={e.id}>
                  <button type="button" className={situacao} title={e.titulo} onClick={() => irParaEtapa(e.id)}>
                    <Sinal situacao={situacao} />
                    {rotuloCurto(e.titulo)}
                  </button>
                </li>
              );
            })}
          </ol>
        ) : null}
        {cab.etapas.length ? (
          <div className="alternador" role="group" aria-label="Como ver a tarefa">
            <button type="button" aria-pressed={!emEtapas} onClick={() => setVista("terminal")}>
              Terminal
            </button>
            <button type="button" aria-pressed={emEtapas} onClick={() => setVista("etapas")}>
              Etapas
            </button>
          </div>
        ) : null}
        <MenuDaConversa aoComecaSozinha={() => setSozinha(true)} />
      </header>

      {emEtapas ? (
        <Etapas plano={cab.plano} proposto={cab.plano?.estado === "proposto"} execucao={cab.execucao} vivo={vivo} aoVer={irParaEtapa} />
      ) : (
        <div
          className="rolo"
          ref={rolo}
          onScroll={(e) => {
            const r = e.currentTarget;
            perto.current = r.scrollHeight - r.scrollTop - r.clientHeight < 160;
          }}
        >
          <div className="conversa">
            {blocos.map(mostrar)}
            {vivo?.resposta ? <RespostaAoVivo resposta={vivo.resposta} /> : null}
          </div>
        </div>
      )}

      <div className="base">
        <div className="base-dentro">
          {pendentes.map((p) => (
            <Pedido key={p.pedido} evento={p} />
          ))}
          <Entrada
            key={id}
            recado={!!aberto}
            autoFocus
            placeholder={
              falhou ? "Diga o que ajustar: a etapa tenta de novo com isso" : aberto ? "Mande um recado: a IA recebe na próxima ação" : proposto ? "Diga o que mudar no plano, ou clique em Começar" : "Responda ou peça outra coisa"
            }
            situacao={
              <>
                {emEtapas && trabalhos.length ? <QuemTrabalha trabalhos={trabalhos} /> : falhou ? <span className="base-nota">a etapa espera você</span> : null}
                {s.liberada ? (
                  <span className="base-nota">
                    tudo permitido nesta conversa{" "}
                    <button type="button" className="link" onClick={() => void useLoja.getState().mudar({ liberada: false })}>
                      voltar a pedir
                    </button>
                  </span>
                ) : null}
                {rodando ? (
                  <button type="button" className="texto-botao" title="Esc também para" onClick={() => void useLoja.getState().parar()}>
                    Parar
                  </button>
                ) : null}
              </>
            }
          />
        </div>
      </div>
      {sozinha ? <ComecaSozinha aoFechar={() => setSozinha(false)} /> : null}
    </ArquivosDaConversa.Provider>
  );
}

const SEM_EVENTOS: EventoDaSessao[] = [];

/** "Codex e Claude Code trabalhando · 41 s": quem trabalha agora, embaixo das etapas (o terminal já diz). */
export function QuemTrabalha(props: { trabalhos: readonly { provedor: Provedor; inicio: string; fase: string }[] }) {
  const agora = useAgora(true);
  const espera = props.trabalhos.every((t) => t.fase === "permissao");
  const nomes = [...new Set(props.trabalhos.map((t) => nomeDaIa(t.provedor)))].join(" e ");
  const inicio = Math.min(...props.trabalhos.map((t) => Date.parse(t.inicio)));
  return (
    <span className={`base-nota${espera ? " forte" : ""}`} role="status">
      {espera ? `${nomes} espera você` : `${nomes} trabalhando · ${duracao(agora - inicio)}`}
    </span>
  );
}

function RespostaAoVivo(props: { resposta: NonNullable<AoVivo["resposta"]> }) {
  const r = props.resposta;
  const agora = useAgora(true);
  return (
    <div className="ia">
      <NomeDaIa provedor={r.provedor} modelo={r.modelo} />
      {r.parcial?.trim() ? <Markdown className="prosa escrevendo" texto={r.parcial} /> : null}
      <div className="pensando" role="status">
        <Simbolo tam={16} vivo />
        {r.planejando ? "Montando o plano…" : r.fase === "ferramenta" ? `Olhando ${r.ferramenta ?? "a pasta"}…` : r.fase === "permissao" ? "Esperando você…" : "Pensando…"}
        <span className="fraco">{duracao(agora - Date.parse(r.inicio))}</span>
      </div>
    </div>
  );
}

/** O nome da conversa, com o do projeto antes (D120: volta para a página dele). */
function Titulo(props: { sessao: Sessao }) {
  const { titulo, pasta } = props.sessao;
  const renomeando = useLoja((s) => s.renomeando);
  const projetos = useLoja((s) => s.projetos);
  const loja = useLoja.getState;
  return (
    <div className="trilha">
      {pasta && !renomeando ? (
        <>
          <button type="button" title={`Projeto: ${pasta}`} onClick={() => loja().irPara({ tela: "projeto", pasta })}>
            {nomeDoProjeto(projetos, pasta)}
          </button>
          <span aria-hidden="true">/</span>
        </>
      ) : null}
      <NomeNoTitulo nome={titulo} rotulo="Nome da conversa" editando={renomeando} aoSalvar={(novo) => void loja().mudar({ titulo: novo })} aoFechar={() => useLoja.setState({ renomeando: false })} />
    </div>
  );
}

function MenuDaConversa(props: { aoComecaSozinha: () => void }) {
  const aberta = useLoja((s) => s.aberta);
  if (!aberta) return null;
  const s = aberta.sessao;
  const loja = useLoja.getState;
  return (
    <Menu rotulo="Mais opções da conversa">
      {(fechar) => {
        const item = (nome: string, nota: string, fazer: () => void) => (
          <Opcao
            nome={nome}
            nota={nota}
            aoEscolher={() => {
              fechar();
              fazer();
            }}
          />
        );
        return (
          <>
            {item("Começa sozinha…", s.agendamento ? "horário e gatilhos" : "gatilhos", props.aoComecaSozinha)}
            {item("Renomear", "", () => useLoja.setState({ renomeando: true }))}
            {item("Abrir a pasta", "", () => void loja().abrirArquivo(""))}
            {item("Copiar o caminho da pasta", "", () => loja().copiarPasta(aberta.pasta))}
            {item("Baixar o log", "tudo o que aconteceu", () => loja().baixarLog())}
            {s.liberada
              ? item("Voltar a pedir confirmação", "agora: tudo permitido", () => void loja().mudar({ liberada: false }))
              : item("Permitir tudo nesta conversa", "menos enviar", () => void loja().mudar({ liberada: true }))}
            <ApagarConversa id={s.id} aoFechar={fechar} />
          </>
        );
      }}
    </Menu>
  );
}

/** Apagar pede um segundo clique, no mesmo lugar. */
function ApagarConversa(props: { id: string; aoFechar: () => void }) {
  const [certeza, setCerteza] = useState(false);
  if (!certeza) return <Opcao nome="Apagar a conversa" aoEscolher={() => setCerteza(true)} />;
  return (
    <Opcao
      nome="Apagar mesmo"
      nota="os arquivos ficam na pasta"
      aoEscolher={() => {
        props.aoFechar();
        void useLoja.getState().apagar(props.id);
      }}
    />
  );
}
