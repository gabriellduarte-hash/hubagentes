/**
 * D117: uma execução numa lista de etapas: o sinal (✓, girando, ?, !), o nome, a IA e o tempo. A etapa
 * que trabalha mostra as últimas ações; "+" abre o registro inteiro de qualquer uma. Falhou? Ela
 * espera a pessoa: tentar de novo, noutra IA, ou parar. No fim, a entrega e os arquivos.
 */
import { type EstadoDaEtapa, iasDoPlano, mudancasDaEtapa } from "@hubagentes/nucleo";
import { useEffect, useState } from "react";
import { useLoja } from "../loja";
import type { AoVivo, TrabalhoAoVivo } from "../tipos";
import { arquivosDaExecucao, arquivosMudados, type BlocoDaConversa, duracao, type EtapaNaTela, etapasFinais, juntoCom, quemFez } from "../transcricao";
import { Girando } from "./icones";
import { Arquivo, Markdown } from "./Markdown";
import { Linha, Mudancas, PedidoNoRegistro } from "./Registro";
import { NomeDaIa, SeletorDeIa, useBaseDasIas } from "./Seletor";

export type BlocoExecucao = Extract<BlocoDaConversa, { tipo: "execucao" }>;

/** O relógio da tela: muda a cada segundo enquanto `ativo`. */
export function useAgora(ativo: boolean): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!ativo) return;
    setAgora(Date.now());
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ativo]);
  return agora;
}

export function fazendo(t: Pick<TrabalhoAoVivo, "fase" | "ferramenta" | "parcial">): string {
  if (t.fase === "permissao") return "Esperando você…";
  if (t.fase === "delegando") return "Delegando…";
  if (t.fase === "ferramenta") return "Trabalhando…";
  return t.parcial?.trim() ? "Escrevendo…" : "Pensando…";
}

const MOTIVO: Record<string, string> = { agenda: "começou sozinha, no horário", gatilho: "começou por um gatilho", mcp: "começou pelo MCP" };
const diaEHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** Quantas linhas do registro a etapa que trabalha mostra sem abrir. */
const AO_VIVO = 5;

/** O estado de uma etapa na tela: trabalhando com um pedido sem resposta é "espera". */
type Situacao = EstadoDaEtapa["estado"] | "espera";

export function Execucao(props: {
  bloco: BlocoExecucao;
  vivo: AoVivo | null;
  /** As cópias já desfeitas (o "Desfazer" some). */
  desfeitas: ReadonlySet<string>;
  /** Uma vez antiga de uma tarefa que repete: começa fechada. */
  antiga?: boolean | undefined;
}) {
  const { bloco, vivo } = props;
  const x = bloco.execucao;
  const trabalhos = Object.values(vivo?.trabalhos ?? {}).filter((t) => t.execucao === x.id);
  const trabalha = trabalhos.some((t) => t.fase !== "permissao");
  const agora = useAgora(trabalhos.length > 0);
  const [aberta, setAberta] = useState(!props.antiga);
  const ias = useBaseDasIas();
  const vao = x.plano && ias && !x.fim ? iasDoPlano(x.plano, ias.base, ias.conectadas) : undefined;
  const feitas = x.etapas.filter((e) => e.estado === "feita").length;
  const tempo = x.fim ? duracao(x.fim.ms) : trabalhos.length ? duracao(agora - Date.parse(x.inicio)) : undefined;
  const placar = [x.etapas.length > 1 ? `${feitas} de ${x.etapas.length}` : undefined, tempo].filter(Boolean).join(" · ");
  const sub = [x.motivo !== "voce" || x.n > 1 ? `execução ${x.n}` : undefined, MOTIVO[x.motivo], x.motivo !== "voce" || x.n > 1 ? diaEHora(x.inicio) : undefined].filter(Boolean).join(", ");
  const partes = new Map(bloco.partes.flatMap((p) => (p.tipo === "etapa" ? [[p.etapa, p] as const] : [])));

  if (!aberta && x.fim) {
    return (
      <div className="plano-linha">
        <span>
          Execução {x.n}, {diaEHora(x.inicio)}: {x.fim.estado === "feita" ? "feita" : x.fim.estado === "parada" ? "parada" : "não terminou"} em {duracao(x.fim.ms)}.
        </span>
        <button type="button" className="botao" onClick={() => setAberta(true)}>
          Ver
        </button>
      </div>
    );
  }

  return (
    <>
      <section className="lista" aria-label={`Execução ${x.n}: ${x.plano?.titulo ?? ""}`} id={`execucao-${x.id}`}>
        <div className="lista-cab">
          {trabalha ? <Girando tam={18} /> : null}
          <h2>
            {x.plano?.titulo ?? "Execução"}
            {sub ? <small>{sub}</small> : null}
          </h2>
          <span>{placar}</span>
        </div>
        <ol>
          {x.etapas.map((e, i) => (
            <Etapa
              key={e.id}
              n={i + 1}
              etapa={e}
              parte={partes.get(e.id)}
              bloco={bloco}
              trabalho={vivo?.trabalhos[e.id]?.execucao === x.id ? vivo.trabalhos[e.id] : undefined}
              agora={agora}
              vai={vao?.get(e.id)?.provedor}
              desfeitas={props.desfeitas}
              pendentes={vivo?.pedidos ?? []}
            />
          ))}
        </ol>
      </section>
      {bloco.partes.map((p) =>
        p.tipo === "recado" ? (
          <div key={p.id} className="voce sobe">
            {p.texto}
          </div>
        ) : p.tipo === "nota" ? (
          <div key={p.id} className="nota-conversa">
            {p.texto}
          </div>
        ) : p.tipo === "pedido" ? (
          <PedidoNoRegistro key={p.id} evento={p.pedido} resposta={p.resposta} pendente={(vivo?.pedidos ?? []).includes(p.pedido.pedido)} />
        ) : null,
      )}
      {x.fim || (!trabalhos.length && x.etapas.some((e) => e.estado === "falhou")) ? <Fim bloco={bloco} desfeitas={props.desfeitas} /> : null}
    </>
  );
}

const SINAL: Record<Exclude<Situacao, "trabalhando">, { texto: string; tom: string; nome: string }> = {
  feita: { texto: "✓", tom: "vivo", nome: "feita" },
  espera: { texto: "?", tom: "ambar", nome: "esperando você" },
  falhou: { texto: "!", tom: "erro", nome: "não terminou" },
  parada: { texto: "■", tom: "fraco", nome: "parada" },
  na_fila: { texto: "○", tom: "fraco", nome: "na fila" },
};

export function Sinal(props: { situacao: Situacao }) {
  if (props.situacao === "trabalhando")
    return (
      <span className="sinal" role="img" aria-label="trabalhando">
        <Girando />
      </span>
    );
  const s = SINAL[props.situacao];
  return (
    <span className={`sinal ${s.tom}`} role="img" aria-label={s.nome}>
      {s.texto}
    </span>
  );
}

function Etapa(props: {
  n: number;
  etapa: EstadoDaEtapa;
  parte: EtapaNaTela | undefined;
  bloco: BlocoExecucao;
  trabalho: TrabalhoAoVivo | undefined;
  agora: number;
  vai: EstadoDaEtapa["provedor"];
  desfeitas: ReadonlySet<string>;
  pendentes: readonly string[];
}) {
  const { etapa: e, parte, trabalho } = props;
  const x = props.bloco.execucao;
  const doPlano = x.plano?.etapas.find((p) => p.id === e.id);
  const loja = useLoja.getState;
  const [aberta, setAberta] = useState<boolean | undefined>(undefined);
  const linhas = parte?.linhas ?? [];
  const espera = e.estado === "trabalhando" && (trabalho?.fase === "permissao" || linhas.some((l) => l.tipo === "pedido" && l.resposta === undefined && props.pendentes.includes(l.pedido.pedido)));
  const situacao: Situacao = espera ? "espera" : e.estado;
  const viva = e.estado === "trabalhando";
  const falhou = e.estado === "falhou";
  const junto = (e.estado === "na_fila" || viva) && !x.fim && x.plano ? juntoCom(x.plano.etapas, e.id) : "";
  const ver = aberta ?? (viva || (falhou && !x.fim));
  const temRegistro = viva || linhas.length > 0 || !!e.entrega || !!e.falha;
  const tempo =
    situacao === "espera" ? "espera você" : viva ? duracao(props.agora - Date.parse(trabalho?.inicio ?? e.inicio ?? x.inicio)) : e.estado === "feita" ? (e.ms !== undefined ? duracao(e.ms) : "feita") : falhou ? "não terminou" : e.estado === "parada" ? "parada" : x.fim ? "não rodou" : "na fila";

  return (
    <li className={`etapa ${situacao}`} id={`etapa-${x.id}-${e.id}`}>
      <Sinal situacao={situacao} />
      <div className="etapa-corpo">
        <div className="etapa-topo">
          <div className="etapa-titulo">
            {e.titulo} {junto ? <span className="junto">{junto}</span> : null}
          </div>
          {e.estado === "na_fila" && !x.fim && x.plano && doPlano ? (
            <SeletorDeIa provedor={doPlano.ia} modelo={doPlano.modelo} aoMudar={(ia, modelo) => void loja().ajustar(x.plano!.id, e.id, ia, modelo)} rotulo={`da etapa ${props.n}`} vai={props.vai} />
          ) : (
            <NomeDaIa provedor={e.provedor ?? props.vai ?? doPlano?.ia ?? "auto"} modelo={e.provedor ? e.modelo : doPlano?.modelo} />
          )}
          {temRegistro ? (
            <button type="button" className={`etapa-tempo ${SINAL[situacao as "espera"]?.tom === "vivo" ? "" : (SINAL[situacao as "espera"]?.tom ?? "")}`} aria-expanded={ver} aria-label={`${ver ? "Esconder" : "Ver"} o que a etapa ${props.n} fez (${tempo})`} onClick={() => setAberta(!ver)}>
              {tempo}
              <span aria-hidden="true">{ver ? "−" : "+"}</span>
            </button>
          ) : (
            <span className="etapa-tempo fraco">
              {tempo}
              <span />
            </span>
          )}
        </div>
        {ver ? <RegistroDaEtapa {...props} linhas={linhas} viva={viva} inteiro={aberta === true || !viva} aoAbrir={() => setAberta(true)} /> : null}
        {falhou && !x.fim ? (
          <div className="etapa-acoes">
            <button type="button" className="botao-p" onClick={() => void loja().tentar(e.id)}>
              Tentar de novo
            </button>
            <span className="fraco">ou com</span>
            <SeletorDeIa
              provedor={e.provedor ?? "auto"}
              modelo={e.modelo ?? ""}
              comAuto={false}
              soIa
              rotulo={`para tentar de novo a etapa ${props.n}`}
              aoMudar={(provedor, modelo) => {
                if (provedor !== "auto") void loja().tentar(e.id, { provedor, modelo });
              }}
            />
            <span className="mola" />
            <button type="button" className="botao" onClick={() => void loja().parar()}>
              Parar a execução
            </button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function RegistroDaEtapa(props: {
  etapa: EstadoDaEtapa;
  parte: EtapaNaTela | undefined;
  trabalho: TrabalhoAoVivo | undefined;
  linhas: EtapaNaTela["linhas"];
  bloco: BlocoExecucao;
  viva: boolean;
  inteiro: boolean;
  aoAbrir: () => void;
  desfeitas: ReadonlySet<string>;
  pendentes: readonly string[];
}) {
  const { etapa: e, trabalho, linhas, viva, inteiro } = props;
  const visiveis = inteiro ? linhas : linhas.slice(-AO_VIVO);
  const escondidas = linhas.length - visiveis.length;
  const afazeres = viva ? (trabalho?.afazeres ?? props.parte?.afazeres) : undefined;
  const parcial = viva ? trabalho?.parcial?.trim() : undefined;
  const contexto = trabalho?.contexto?.janela ? Math.round((trabalho.contexto.usados / trabalho.contexto.janela) * 100) : undefined;
  // A entrega de uma etapa final já aparece inteira embaixo da lista.
  const final = !!props.bloco.execucao.fim && etapasFinais(props.bloco.execucao).some((f) => f.id === e.id);
  // O pedido sem resposta já diz que a etapa espera a pessoa.
  const pedindo = linhas.some((l) => l.tipo === "pedido" && l.resposta === undefined && props.pendentes.includes(l.pedido.pedido));
  return (
    <div className="registro">
      {escondidas ? (
        <button type="button" className="link" onClick={props.aoAbrir}>
          mais {escondidas} {escondidas === 1 ? "ação" : "ações"}
        </button>
      ) : null}
      {visiveis.map((l) => (
        <Linha key={l.id} linha={l} pendentes={props.pendentes} desfeitas={props.desfeitas} curta={!inteiro} />
      ))}
      {parcial ? <div className="r-parcial">{parcial.length > 400 ? `…${parcial.slice(-400)}` : parcial}</div> : null}
      {afazeres?.length ? (
        <ul className="afazeres">
          {afazeres.map((a, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a lista vem inteira a cada vez
            <li key={i} className={a.estado}>
              <span aria-hidden="true">{a.estado === "feito" ? "✓" : a.estado === "fazendo" ? "›" : "○"}</span> {a.texto}
            </li>
          ))}
        </ul>
      ) : null}
      {viva && trabalho && !pedindo ? (
        <div className="r-agora" role="status">
          {trabalho.fase === "ferramenta" && trabalho.ferramenta ? `${trabalho.ferramenta}${trabalho.alvo ? ` ${trabalho.alvo}` : ""}…` : fazendo(trabalho)}
          {contexto !== undefined ? ` · ${contexto}% do contexto` : ""}
        </div>
      ) : null}
      {!viva && e.entrega && !final ? <Markdown className="prosa" texto={e.entrega} /> : null}
      {!viva && e.mudancas && e.mudancas.total > 0 ? <Mudancas mudancas={e.mudancas} desfeita={props.desfeitas.has(e.mudancas.copia)} /> : null}
    </div>
  );
}

/** O fim: a entrega (das etapas que fecham o plano), os arquivos e quem fez cada parte. */
function Fim(props: { bloco: BlocoExecucao; desfeitas: ReadonlySet<string> }) {
  const x = props.bloco.execucao;
  const [todos, setTodos] = useState(false);
  const [revisar, setRevisar] = useState(false);
  const finais = x.fim ? etapasFinais(x) : [];
  const arquivos = arquivosDaExecucao(x, props.desfeitas);
  const lista = todos ? arquivos : arquivos.slice(0, 8);
  const mudados = arquivosMudados(x, props.desfeitas);
  const quem = quemFez(x.etapas);
  const comMudancas = x.etapas.map((e) => ({ e, mudancas: mudancasDaEtapa(e) })).filter((m) => m.mudancas.length);
  return (
    <div className="fim">
      {finais.map((e) => (
        <div key={e.id}>
          {finais.length > 1 ? <h3>{e.titulo}</h3> : null}
          <Markdown className="prosa" texto={e.entrega!} />
        </div>
      ))}
      {lista.length ? (
        <div className="fim-arquivos">
          {lista.map((a) => (
            <Arquivo key={a} caminho={a} />
          ))}
          {arquivos.length > lista.length ? (
            <button type="button" className="link" onClick={() => setTodos(true)}>
              mais {arquivos.length - lista.length}
            </button>
          ) : null}
          <button type="button" className="botao" onClick={() => void useLoja.getState().abrirArquivo("")}>
            Abrir a pasta
          </button>
        </div>
      ) : null}
      <div className="fim-nota">
        {x.fim ? <span>{x.fim.estado === "feita" ? `Pronto em ${duracao(x.fim.ms)}.` : x.fim.estado === "parada" ? `Parada depois de ${duracao(x.fim.ms)}.` : `Não terminou, depois de ${duracao(x.fim.ms)}.`}</span> : null}
        {x.fim && quem ? <span>{quem}</span> : null}
        {mudados ? (
          <button type="button" className="link" aria-expanded={revisar} onClick={() => setRevisar(!revisar)}>
            {mudados === 1 ? "1 arquivo mudado" : `${mudados} arquivos mudados`}: {revisar ? "esconder" : "revisar"}
          </button>
        ) : null}
      </div>
      {revisar ? (
        <div className="registro">
          {comMudancas.map(({ e, mudancas }) => (
            <div key={e.id}>
              <div>{e.titulo}</div>
              {mudancas.map((m) => (
                <Mudancas key={m.copia} mudancas={m} desfeita={props.desfeitas.has(m.copia)} />
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
