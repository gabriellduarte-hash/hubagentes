/**
 * Etapa 45: a execução como no terminal, no jeito do protótipo aprovado. Em cima, o pedido (›).
 * Cada etapa abre com uma linha (✓ Etapa 1 · Ler a planilha · Codex · gpt-5 · 41 s) e embaixo o
 * que a IA fez (⎿ Leu, Editou +12 −3, Rodou), a lista de afazeres dela (☒ ▣ ☐), o "pensando"
 * animado e o texto dela (●). No fim, o rodapé: IA · modelo · contexto · arquivos mudados.
 *
 * O que pede a pessoa (a permissão, a falha, a revisão, a aprovação) vem do bloco da execução, o
 * mesmo das Etapas: aqui só muda o desenho.
 */
import { textoDasLinhas } from "@hubagentes/nucleo";
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import type { Atividade, BlocoExecucao as Bloco } from "../estado/atividade";
import { type AcaoNoTerminal, type EtapaNoTerminal, etapasNoTerminal, rodapeDoTerminal } from "../estado/terminal";
import { fazendoAgora, type PedidoPermissao, type Trabalho } from "../motores/conexoes";
import { rotuloDoMotor } from "../motores/provedores";
import { TextoLongo } from "./Textos";
import { cx } from "./util";

/** O giro do "pensando", como nos CLIs. */
const GIRO = ["·", "✢", "✳", "✶", "✻", "✽", "✻", "✶", "✳", "✢"];

function Giro() {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setI((n) => (n + 1) % GIRO.length), 120);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="term-giro" aria-hidden="true">
      {GIRO[i]}
    </span>
  );
}

const SINAL: Record<Atividade["status"], string> = {
  feito: "✓",
  trabalhando: "●",
  esperando_voce: "?",
  pendente: "○",
  interrompido: "✗",
};

const MARCA_DO_AFAZER = { feito: "☒", fazendo: "▣", falta: "☐" } as const;

/** As ações à vista (as últimas); as de antes ficam recolhidas. */
const ACOES_A_VISTA = 12;

/** "Rodou `npm test`": o comando entre crases fica com cara de comando. */
function TextoDaAcao({ texto }: { texto: string }) {
  const partes = texto.split(/`([^`]+)`/);
  return (
    <>
      {partes.map((p, i) =>
        i % 2 ? (
          <code key={i} className="term-cmd">
            {p}
          </code>
        ) : (
          p
        ),
      )}
    </>
  );
}

/** O diff com as linhas novas em verde e as que saíram em vermelho. */
function LinhasDoDiff({ texto }: { texto: string }) {
  return (
    <>
      {texto.replace(/\n+$/, "").split("\n").map((l, i) => (
        <span key={i} className={cx(/^\+(?!\+\+)/.test(l) && "term-diff-mais", /^-(?!--)/.test(l) && "term-diff-menos", l.startsWith("@@") && "term-diff-trecho")}>
          {l}
          {"\n"}
        </span>
      ))}
    </>
  );
}

function LinhaDaAcao({ acao, aoAbrirArquivo }: { acao: AcaoNoTerminal; aoAbrirArquivo: (caminho: string) => void }) {
  // Etapa 46: o recado da pessoa, como a mensagem dela no meio do trabalho.
  if (acao.recado) {
    return (
      <li className="term-acao term-recado">
        <span className="term-ramo" aria-hidden="true">
          ›
        </span>
        <span className="term-acao-texto">
          <span className="term-recado-quem">Seu recado:</span> {acao.texto}
        </span>
      </li>
    );
  }
  const linhas = textoDasLinhas(acao);
  const resto = (
    <>
      {linhas && (
        <span className="term-linhas">
          {acao.mais ? <span className="term-mais">+{acao.mais}</span> : null}
          {acao.menos ? <span className="term-menos">−{acao.menos}</span> : null}
        </span>
      )}
      {acao.estado !== "ok" && <span className="term-acao-estado">{acao.estado === "falhou" ? "falhou" : acao.estado === "bloqueado" ? "bloqueado" : "não feito"}</span>}
    </>
  );
  return (
    <li className={cx("term-acao", `term-acao-${acao.estado}`)}>
      <span className="term-ramo" aria-hidden="true">
        ⎿
      </span>
      {/* Com o diff ou a saída, a própria linha abre e fecha (como o ctrl+o dos CLIs). */}
      {acao.detalhe && !acao.arquivo ? (
        <details className="term-detalhe">
          <summary title={`Ver ${acao.detalhe.rotulo.toLowerCase()}`}>
            <span className="term-acao-texto">
              <TextoDaAcao texto={acao.texto} />
              {resto}
            </span>
          </summary>
          <pre aria-label={acao.detalhe.rotulo}>{acao.detalhe.rotulo === "Diff" ? <LinhasDoDiff texto={acao.detalhe.texto} /> : acao.detalhe.texto}</pre>
        </details>
      ) : (
        <span className="term-acao-texto">
          {acao.arquivo ? (
            <button type="button" className="link" onClick={() => aoAbrirArquivo(acao.arquivo!)}>
              {acao.texto}
            </button>
          ) : (
            <TextoDaAcao texto={acao.texto} />
          )}
          {resto}
        </span>
      )}
    </li>
  );
}

function SecaoDaEtapa(props: {
  etapa: EtapaNoTerminal;
  atividade: Atividade;
  agora: Date;
  trabalho?: Trabalho | undefined;
  pedido?: PedidoPermissao | undefined;
  acoesDoPedido: (p: PedidoPermissao) => ReactNode;
  extras: ReactNode;
  aoParar: () => void;
  aoAbrirArquivo: (caminho: string) => void;
  vivo: (texto: string) => ReactNode;
}) {
  const { etapa, trabalho, pedido } = props;
  const [todas, setTodas] = useState(false);
  const antes = todas ? [] : etapa.acoes.slice(0, -ACOES_A_VISTA);
  const vistas = todas ? etapa.acoes : etapa.acoes.slice(-ACOES_A_VISTA);
  const segundos = trabalho ? Math.max(0, Math.round((props.agora.getTime() - Date.parse(trabalho.inicio)) / 1000)) : 0;
  const titulo =
    etapa.tipo === "parte"
      ? `Etapa ${etapa.numero} · ${etapa.titulo}`
      : etapa.tipo === "aprovacao"
        ? etapa.status === "feito"
          ? `Aprovado por você · ${etapa.titulo}`
          : `Sua aprovação · ${etapa.titulo}`
        : etapa.tipo === "saida"
          ? etapa.titulo === "Resultado"
            ? "Resultado"
            : `Resultado · ${etapa.titulo}`
          : `Material · ${etapa.titulo}`;
  const fazendo = etapa.afazeres.filter((a) => a.estado !== "feito").length;
  return (
    <section className={cx("term-etapa", `term-${etapa.status}`)} aria-label={titulo}>
      <p className="term-cabeca">
        <span className="term-sinal" aria-hidden="true">
          {etapa.status === "trabalhando" ? <Giro /> : SINAL[etapa.status]}
        </span>
        <strong>{titulo}</strong>
        {(etapa.via || etapa.tempo || etapa.status === "pendente") && (
          <span className="term-meta">{[etapa.via, etapa.status === "pendente" ? "na fila" : undefined, etapa.tempo].filter(Boolean).join(" · ")}</span>
        )}
      </p>
      {(antes.length > 0 || vistas.length > 0) && (
        <ul className="term-acoes">
          {antes.length > 0 && (
            <li className="term-acao term-acao-antes">
              <span className="term-ramo" aria-hidden="true">
                ⎿
              </span>
              <button type="button" className="link" onClick={() => setTodas(true)}>
                {antes.length === 1 ? "mais 1 ação antes" : `mais ${antes.length} ações antes`}
              </button>
            </li>
          )}
          {vistas.map((a) => (
            <LinhaDaAcao key={a.id} acao={a} aoAbrirArquivo={props.aoAbrirArquivo} />
          ))}
        </ul>
      )}
      {etapa.afazeres.length > 0 && (
        <div className="term-afazeres">
          <p>{trabalho ? (fazendo ? `Trabalhando em ${etapa.afazeres.length} itens · faltam ${fazendo}` : `${etapa.afazeres.length} itens, todos feitos`) : `Lista da IA · ${etapa.afazeres.length} itens`}</p>
          <ul>
            {etapa.afazeres.map((a, i) => (
              <li key={`${i}-${a.texto}`} className={`term-afazer-${a.estado}`}>
                <span aria-hidden="true">{MARCA_DO_AFAZER[a.estado]}</span> {a.texto}
              </li>
            ))}
          </ul>
        </div>
      )}
      {etapa.texto && !trabalho && (
        <div className="term-texto">
          <span className="term-bola" aria-hidden="true">
            ●
          </span>
          <TextoLongo texto={etapa.texto} linhas={6} markdown />
        </div>
      )}
      {trabalho?.parcial?.trim() && <div className="term-extras">{props.vivo(trabalho.parcial)}</div>}
      {trabalho &&
        (pedido ? (
          <div className="term-permissao" role="alert">
            <p>
              <strong>? {pedido.parte} quer {pedido.verbo ?? (pedido.acao === "executar" ? "rodar um comando em" : pedido.acao === "editar" ? "editar" : pedido.acao === "escrever" ? "salvar" : "abrir")} {pedido.caminho}</strong>
            </p>
            {pedido.detalhe && <pre>{pedido.detalhe}</pre>}
            <small className="dica">{pedido.motivo}</small>
            {props.acoesDoPedido(pedido)}
          </div>
        ) : (
          <p className="term-pensando" role="status">
            <Giro />
            <span className="brilho-texto">{fazendoAgora(trabalho)}…</span>
            <small>
              {segundos}s ·{" "}
              <button type="button" className="link" onClick={props.aoParar} title="Interrompe só esta etapa. Ela fica parada, com Tentar de novo.">
                parar (Esc)
              </button>
            </small>
          </p>
        ))}
      {props.extras && <div className="term-extras">{props.extras}</div>}
    </section>
  );
}

export function TerminalDaExecucao(props: {
  bloco: Bloco;
  agora: Date;
  /** O pedido desta execução (o material que a pessoa mandou). */
  pedido: string;
  trabalhoDe: (noId: string) => Trabalho | undefined;
  pedidoDe: (noId: string) => PedidoPermissao | undefined;
  acoesDoPedido: (p: PedidoPermissao) => ReactNode;
  /** O que pede a pessoa nesta etapa (a falha, a revisão, a aprovação, o "fazer à mão", a cópia). */
  extrasDa: (a: Atividade) => ReactNode;
  aoParar: (noId: string) => void;
  aoAbrirArquivo: (caminho: string) => void;
  vivo: (texto: string) => ReactNode;
}) {
  const { bloco } = props;
  const etapas = useMemo(
    () =>
      etapasNoTerminal(bloco, props.agora, (noId) => {
        const t = props.trabalhoDe(noId);
        return t ? { via: rotuloDoMotor(t.provedor, t.modelo), afazeres: t.afazeres, contexto: t.contexto } : undefined;
      }),
    [bloco, props.agora, props.trabalhoDe],
  );
  const rodape = rodapeDoTerminal(bloco, etapas);
  const trabalhando = etapas.find((e) => e.status === "trabalhando" && props.trabalhoDe(e.noId));

  function teclas(e: KeyboardEvent) {
    if (e.key === "Escape" && trabalhando) {
      e.preventDefault();
      props.aoParar(trabalhando.noId);
    }
  }

  // O pedido vai em cima, como a linha do prompt; o material que ainda falta fica na seção dele.
  const mostradas = etapas.filter((e) => !(e.tipo === "entrada" && e.status === "feito"));
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: o Esc para a etapa com o foco no terminal
    <div className="term" role="log" aria-label="O andamento, como no terminal" tabIndex={0} onKeyDown={teclas}>
      {props.pedido.trim() && (
        <div className="term-prompt">
          <span aria-hidden="true">›</span>
          <TextoLongo texto={props.pedido} linhas={3} />
        </div>
      )}
      {mostradas.map((e) => {
        const a = bloco.atividades.find((x) => x.noId === e.noId)!;
        return (
          <SecaoDaEtapa
            key={e.noId}
            etapa={e}
            atividade={a}
            agora={props.agora}
            trabalho={e.status === "trabalhando" ? props.trabalhoDe(e.noId) : undefined}
            pedido={props.pedidoDe(e.noId)}
            acoesDoPedido={props.acoesDoPedido}
            extras={props.extrasDa(a)}
            aoParar={() => props.aoParar(e.noId)}
            aoAbrirArquivo={props.aoAbrirArquivo}
            vivo={props.vivo}
          />
        );
      })}
      {(rodape.via || rodape.contexto || rodape.arquivos > 0) && (
        <footer className="term-rodape">
          {[rodape.via, rodape.contexto, rodape.arquivos ? (rodape.arquivos === 1 ? "1 arquivo mudado" : `${rodape.arquivos} arquivos mudados`) : undefined].filter(Boolean).join(" · ")}
        </footer>
      )}
    </div>
  );
}
