/**
 * D118: uma execução como no terminal. Cada etapa traz o sinal (✓, girando, ?, !), o nome, a IA e o
 * tempo, e embaixo o que ela fez, na ordem: os comandos e as saídas, os arquivos, os afazeres e o
 * texto ao vivo. Os recados e as notas entram no lugar em que aconteceram. Falhou? A etapa espera a
 * pessoa: tentar de novo, noutra IA, ou parar. No fim, a entrega e os arquivos. A outra forma de ver
 * são as etapas em cards (Etapas.tsx).
 */
import { type EstadoDaEtapa, type EstadoDaExecucao, iasDoPlano, mudancasDaEtapa } from "@hubagentes/nucleo";
import { useEffect, useState } from "react";
import { nomeDaIa } from "../ias";
import { useLoja } from "../loja";
import type { AoVivo, TrabalhoAoVivo } from "../tipos";
import { arquivosDaExecucao, arquivosMudados, type BlocoDaConversa, duracao, type EtapaNaTela, etapasFinais, juntoCom, primeiraFrase, quemFez } from "../transcricao";
import { Girando, Simbolo } from "./icones";
import { Arquivo, ComArquivos, Markdown } from "./Markdown";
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

/** Quantas linhas do registro uma etapa mostra sem abrir (as últimas). */
const LINHAS = 12;

/** O estado de uma etapa na tela: trabalhando com um pedido sem resposta é "espera". */
export type Situacao = EstadoDaEtapa["estado"] | "espera";

const SINAL: Record<Exclude<Situacao, "trabalhando">, { texto: string; tom: string; nome: string }> = {
  feita: { texto: "✓", tom: "vivo", nome: "feita" },
  espera: { texto: "?", tom: "espera", nome: "esperando você" },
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

/** O tempo da etapa, ou o que ela espera. */
export function tempoDaEtapa(e: EstadoDaEtapa, situacao: Situacao, x: EstadoDaExecucao, trabalho: TrabalhoAoVivo | undefined, agora: number): string {
  if (situacao === "espera") return "espera você";
  if (situacao === "trabalhando") return duracao(agora - Date.parse(trabalho?.inicio ?? e.inicio ?? x.inicio));
  if (situacao === "feita") return e.ms !== undefined ? duracao(e.ms) : "feita";
  if (situacao === "falhou") return "não terminou";
  if (situacao === "parada") return "parada";
  return x.fim ? "não rodou" : "na fila";
}

export function Execucao(props: {
  bloco: BlocoExecucao;
  vivo: AoVivo | null;
  /** As cópias já desfeitas (o "Desfazer" some). */
  desfeitas: ReadonlySet<string>;
  /** Uma vez antiga de uma tarefa que repete: começa fechada. */
  antiga?: boolean | undefined;
}) {
  const { bloco, vivo, desfeitas } = props;
  const x = bloco.execucao;
  const pedidos = vivo?.pedidos ?? [];
  const trabalhos = Object.values(vivo?.trabalhos ?? {}).filter((t) => t.execucao === x.id);
  const agora = useAgora(trabalhos.length > 0);
  const [aberta, setAberta] = useState(!props.antiga);
  const [revisar, setRevisar] = useState(false);
  const ias = useBaseDasIas();
  const vao = x.plano && ias && !x.fim ? iasDoPlano(x.plano, ias.base, ias.conectadas) : undefined;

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

  const feitas = x.etapas.filter((e) => e.estado === "feita").length;
  const falhou = x.etapas.some((e) => e.estado === "falhou");
  const tempo = x.fim ? duracao(x.fim.ms) : trabalhos.length ? duracao(agora - Date.parse(x.inicio)) : undefined;
  const placar = [x.etapas.length > 1 ? `${feitas} de ${x.etapas.length}` : undefined, tempo].filter(Boolean).join(" · ");
  const sub = [x.motivo !== "voce" || x.n > 1 ? `execução ${x.n}` : undefined, MOTIVO[x.motivo], x.motivo !== "voce" || x.n > 1 ? diaEHora(x.inicio) : undefined].filter(Boolean).join(", ");
  const naTela = new Set(bloco.partes.flatMap((p) => (p.tipo === "etapa" ? [p.etapa] : [])));
  const mudados = arquivosMudados(x, desfeitas);
  const quem = quemFez(x.etapas);
  const contextos = trabalhos.flatMap((t) => (t.contexto?.janela ? [`${trabalhos.length > 1 ? `${nomeDaIa(t.provedor)}: ` : ""}${Math.round((t.contexto.usados / t.contexto.janela) * 100)}% do contexto`] : []));

  const etapa = (id: string, parte?: EtapaNaTela) => {
    const i = x.etapas.findIndex((e) => e.id === id);
    const e = x.etapas[i];
    if (!e) return null;
    return (
      <EtapaNoTerminal
        key={parte?.id ?? id}
        n={i + 1}
        etapa={e}
        parte={parte}
        bloco={bloco}
        trabalho={vivo?.trabalhos[id]?.execucao === x.id ? vivo.trabalhos[id] : undefined}
        agora={agora}
        vai={vao?.get(id)?.provedor}
        vaiModelo={vao?.get(id)?.modelo}
        desfeitas={desfeitas}
        pendentes={pedidos}
      />
    );
  };

  return (
    <>
      <section className="terminal" aria-label={`Execução ${x.n}: ${x.plano?.titulo ?? ""}`} id={`execucao-${x.id}`}>
        <div className="t-topo">
          <h2>
            {x.plano?.titulo ?? "Execução"}
            {sub ? <small>{sub}</small> : null}
          </h2>
          <span>{placar}</span>
        </div>

        {bloco.partes.map((p) => {
          switch (p.tipo) {
            case "etapa":
              return etapa(p.etapa, p);
            case "recado":
              return (
                <div key={p.id} className="t-recado">
                  <span aria-hidden="true">›</span> <span className="sr">Seu recado: </span>
                  {p.texto}
                </div>
              );
            case "pedido":
              return <PedidoNoRegistro key={p.id} evento={p.pedido} resposta={p.resposta} pendente={pedidos.includes(p.pedido.pedido)} />;
            case "nota":
              return (
                <div key={p.id} className="r-nota">
                  {p.texto}
                </div>
              );
          }
        })}
        {x.etapas.filter((e) => !naTela.has(e.id)).map((e) => etapa(e.id))}

        {trabalhos.length ? (
          <div className="t-agora" role="status">
            <Simbolo tam={16} vivo />
            <strong>{trabalhos.length > 1 && !trabalhos.every((t) => t.fase === "permissao") ? `${trabalhos.length} etapas trabalhando…` : fazendo(trabalhos[0]!)}</strong>
            <span className="fraco">{[...new Set(trabalhos.map((t) => nomeDaIa(t.provedor)))].join(" e ")}, esc para parar</span>
          </div>
        ) : x.fim ? (
          <div className="t-fim">
            <span aria-hidden="true">■</span> {x.fim.estado === "feita" ? `Pronto em ${duracao(x.fim.ms)}.` : x.fim.estado === "parada" ? `Parada depois de ${duracao(x.fim.ms)}.` : `Não terminou, depois de ${duracao(x.fim.ms)}.`}{" "}
            {quem ? <span className="fraco">{quem}</span> : null}
          </div>
        ) : null}

        {contextos.length || mudados ? (
          <div className="t-rodape">
            {contextos.map((c) => (
              <span key={c}>{c}</span>
            ))}
            {mudados ? (
              <span>
                {mudados === 1 ? "1 arquivo mudado" : `${mudados} arquivos mudados`}{" "}
                <button type="button" className="link" aria-expanded={revisar} onClick={() => setRevisar(!revisar)}>
                  {revisar ? "esconder" : "revisar"}
                </button>
              </span>
            ) : null}
          </div>
        ) : null}
        {revisar ? (
          <div className="registro">
            {x.etapas
              .map((e) => ({ e, mudancas: mudancasDaEtapa(e) }))
              .filter((m) => m.mudancas.length)
              .map(({ e, mudancas }) => (
                <div key={e.id}>
                  <div>{e.titulo}</div>
                  {mudancas.map((m) => (
                    <Mudancas key={m.copia} mudancas={m} desfeitas={desfeitas} />
                  ))}
                </div>
              ))}
          </div>
        ) : null}
      </section>
      {x.fim || (!trabalhos.length && falhou) ? <Fim bloco={bloco} desfeitas={desfeitas} /> : null}
    </>
  );
}

function EtapaNoTerminal(props: {
  n: number;
  etapa: EstadoDaEtapa;
  parte: EtapaNaTela | undefined;
  bloco: BlocoExecucao;
  trabalho: TrabalhoAoVivo | undefined;
  agora: number;
  vai: EstadoDaEtapa["provedor"];
  vaiModelo?: string | undefined;
  desfeitas: ReadonlySet<string>;
  pendentes: readonly string[];
}) {
  const { etapa: e, parte, trabalho } = props;
  const x = props.bloco.execucao;
  const doPlano = x.plano?.etapas.find((p) => p.id === e.id);
  const loja = useLoja.getState;
  const [tudo, setTudo] = useState(false);
  const [entrega, setEntrega] = useState(false);
  const linhas = parte?.linhas ?? [];
  const pedindo = linhas.some((l) => l.tipo === "pedido" && l.resposta === undefined && props.pendentes.includes(l.pedido.pedido));
  const viva = e.estado === "trabalhando";
  const situacao: Situacao = viva && (trabalho?.fase === "permissao" || pedindo) ? "espera" : e.estado;
  const naFila = e.estado === "na_fila" && !x.fim;
  const junto = (naFila || viva) && !x.fim && x.plano ? juntoCom(x.plano.etapas, e.id) : "";
  const visiveis = tudo ? linhas : linhas.slice(-LINHAS);
  const escondidas = linhas.length - visiveis.length;
  const afazeres = viva ? (trabalho?.afazeres ?? parte?.afazeres) : undefined;
  const parcial = viva ? trabalho?.parcial?.trim() : undefined;
  // A entrega de uma etapa final já aparece inteira embaixo do terminal.
  const final = !!x.fim && etapasFinais(x).some((f) => f.id === e.id);
  const temRegistro = viva || linhas.length > 0 || !!e.entrega || (e.mudancas?.total ?? 0) > 0;

  return (
    <div className={`t-etapa ${situacao}`} id={`etapa-${x.id}-${e.id}`}>
      <div className="t-cab">
        <Sinal situacao={situacao} />
        <span className="t-nome">
          Etapa {props.n}: {e.titulo} {junto ? <span className="junto">{junto}</span> : null}
        </span>
        {naFila && x.plano && doPlano ? (
          <SeletorDeIa provedor={doPlano.ia} modelo={doPlano.modelo} aoMudar={(ia, modelo) => void loja().ajustar(x.plano!.id, e.id, ia, modelo)} rotulo={`da etapa ${props.n}`} vai={props.vai} vaiModelo={props.vaiModelo} />
        ) : (
          <NomeDaIa provedor={e.provedor ?? props.vai ?? doPlano?.ia ?? "auto"} modelo={e.provedor ? e.modelo : doPlano?.modelo} />
        )}
        <span className={`t-tempo${situacao === "falhou" ? " erro" : ""}`}>{tempoDaEtapa(e, situacao, x, trabalho, props.agora)}</span>
      </div>

      {temRegistro ? (
        <div className="registro">
          {escondidas ? (
            <button type="button" className="link" onClick={() => setTudo(true)}>
              mais {escondidas} {escondidas === 1 ? "ação" : "ações"}
            </button>
          ) : null}
          {visiveis.map((l) => (
            <Linha key={l.id} linha={l} pendentes={props.pendentes} desfeitas={props.desfeitas} />
          ))}
          {viva && trabalho?.fase === "ferramenta" && trabalho.ferramenta ? (
            <div className="r-linha">
              <span className="r-verbo">{trabalho.ferramenta}</span>
              <span className="r-resto">{trabalho.alvo ?? ""}</span>
              <span className="r-fixo">…</span>
            </div>
          ) : null}
          {parcial ? <div className="r-parcial">{parcial.length > 600 ? `…${parcial.slice(-600)}` : parcial}</div> : null}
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
          {e.estado === "feita" && e.entrega && !final ? (
            entrega ? (
              <>
                <Markdown className="prosa" texto={e.entrega} />
                <button type="button" className="link" onClick={() => setEntrega(false)}>
                  esconder a entrega
                </button>
              </>
            ) : (
              <div className="r-nota">
                <ComArquivos texto={primeiraFrase(e.entrega)} />{" "}
                <button type="button" className="link" onClick={() => setEntrega(true)}>
                  ver a entrega
                </button>
              </div>
            )
          ) : null}
          {!viva && e.mudancas && e.mudancas.total > 0 ? <Mudancas mudancas={e.mudancas} desfeitas={props.desfeitas} /> : null}
        </div>
      ) : null}
      {e.estado === "falhou" && !x.fim ? <AcoesDaFalha etapa={e} n={props.n} /> : null}
    </div>
  );
}

/** A etapa que falhou espera a pessoa: de novo, noutra IA, ou parar tudo. */
export function AcoesDaFalha(props: { etapa: EstadoDaEtapa; n: number }) {
  const { etapa: e, n } = props;
  const loja = useLoja.getState;
  return (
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
        rotulo={`para tentar de novo a etapa ${n}`}
        aoMudar={(provedor, modelo) => {
          if (provedor !== "auto") void loja().tentar(e.id, { provedor, modelo });
        }}
      />
      <button type="button" className="botao" onClick={() => void loja().parar()}>
        Parar a execução
      </button>
    </div>
  );
}

/** O fim: a entrega (das etapas que fecham o plano) e os arquivos. */
function Fim(props: { bloco: BlocoExecucao; desfeitas: ReadonlySet<string> }) {
  const x = props.bloco.execucao;
  const [todos, setTodos] = useState(false);
  const finais = x.fim ? etapasFinais(x) : [];
  const arquivos = arquivosDaExecucao(x, props.desfeitas);
  const lista = todos ? arquivos : arquivos.slice(0, 8);
  if (!finais.length && !lista.length) return null;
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
    </div>
  );
}
