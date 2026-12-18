/**
 * Etapa 46 (D106): as peças da conversa, no início e na tarefa.
 *
 * - **A troca no campo:** o hub lê a intenção pelas palavras e marca "Responder" ou "Fazer como
 *   tarefa"; um clique troca antes de enviar.
 * - **A resposta da IA:** o texto, quem respondeu e o "Fazer como tarefa" (em destaque quando a IA
 *   percebeu um pedido de trabalho, já com o pedido escrito).
 * - **A resposta chegando:** o texto ao vivo, com "parar".
 */
import { type Intencao, markdownParaHtml, type MensagemGuardada } from "@hubagentes/nucleo";
import { ArrowRight, Square } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { RespostaAoVivo } from "../motores/conexoes";
import { TextoLongo } from "./Textos";
import { cx } from "./util";

/** O que o campo vai fazer com a mensagem: responder ou fazer como tarefa (com a troca a um clique). */
export function IntencaoDoCampo(props: {
  /** O que o hub leu nas palavras. */
  lida: Intencao;
  /** O que a pessoa escolheu (manda sobre a leitura). */
  escolhida?: Intencao | undefined;
  aoEscolher: (i: Intencao) => void;
  /** Rótulos: na tarefa, "Fazer" continua o trabalho; no início, monta o plano. */
  fazer?: string;
}) {
  const atual = props.escolhida ?? props.lida;
  const conversa = atual === "conversa";
  return (
    <div className="intencao segmentado segmentado-p" role="group" aria-label="O que fazer com a mensagem" title={props.escolhida ? "Você escolheu" : "O hub leu pelas palavras: um clique troca"}>
      <button type="button" aria-pressed={conversa} onClick={() => props.aoEscolher("conversa")}>
        Responder
      </button>
      <button type="button" aria-pressed={!conversa} onClick={() => props.aoEscolher("tarefa")}>
        {props.fazer ?? "Fazer como tarefa"}
      </button>
    </div>
  );
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** A pergunta da pessoa. */
export function PerguntaNaConversa({ m }: { m: Pick<MensagemGuardada, "texto" | "em" | "anexos"> }) {
  return (
    <div className="mensagem mensagem-voce conversa-pergunta">
      <div className="balao">
        <div className="balao-topo">
          <strong>Você</strong>
          <time>{hora(m.em)}</time>
        </div>
        <p className="conversa-texto">{m.texto}</p>
        {m.anexos?.length ? <small className="dica">com {m.anexos.join(", ")}</small> : null}
      </div>
    </div>
  );
}

/** A resposta da IA, com o "Fazer como tarefa". */
export function RespostaNaConversa(props: { m: MensagemGuardada; aoFazerComoTarefa?: ((pedido: string | undefined) => void) | undefined }) {
  const { m } = props;
  const parada = m.erro === "parada";
  const falhou = !!m.erro && !parada;
  return (
    <div className={cx("mensagem mensagem-ia conversa-resposta", falhou && "conversa-falhou")}>
      <div className="balao">
        <div className="balao-topo">
          <strong>{m.via ?? "IA"}</strong>
          <time>{hora(m.em)}</time>
        </div>
        {falhou ? <p className="conversa-erro">{m.texto}</p> : <TextoLongo texto={m.texto} linhas={16} markdown />}
        {parada && <small className="dica">Você parou a resposta aqui.</small>}
        {props.aoFazerComoTarefa && !falhou && (
          <div className="conversa-acoes">
            {m.tarefa ? (
              <>
                <button type="button" className="botao botao-primario botao-p" onClick={() => props.aoFazerComoTarefa?.(m.tarefa)} title={m.tarefa}>
                  Fazer como tarefa <ArrowRight size={13} />
                </button>
                <span className="conversa-sugestao" title={m.tarefa}>
                  {m.tarefa}
                </span>
              </>
            ) : (
              <button type="button" className="link" onClick={() => props.aoFazerComoTarefa?.(undefined)}>
                Fazer como tarefa
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const CURSOR = '<span class="cursor-vivo" aria-hidden="true"></span>';

/** O texto chegando já formatado, com o cursor no fim da última linha (dentro do último bloco). */
export function htmlChegando(parcial: string): string {
  const html = markdownParaHtml(parcial, { email: false });
  return /((?:<\/[a-z0-9]+>\s*)+)$/.test(html) ? html.replace(/((?:<\/[a-z0-9]+>\s*)+)$/, `${CURSOR}$1`) : `${html}${CURSOR}`;
}

/** A resposta chegando, ao vivo. */
export function RespostaChegando(props: { r: RespostaAoVivo; aoParar: () => void }) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const segundos = Math.max(0, Math.round((agora - Date.parse(props.r.inicio)) / 1000));
  const parcial = props.r.parcial?.trim() ? props.r.parcial : "";
  const html = useMemo(() => (parcial ? htmlChegando(parcial) : ""), [parcial]);
  return (
    <div className="mensagem mensagem-ia conversa-resposta conversa-chegando" role="status">
      <div className="balao">
        <div className="balao-topo">
          <strong>{props.r.via}</strong>
          <span className="dica">
            {segundos}s ·{" "}
            <button type="button" className="link" onClick={props.aoParar}>
              <Square size={10} /> parar
            </button>
          </span>
        </div>
        {html ? (
          // biome-ignore lint/security/noDangerouslySetInnerHtml: o núcleo escapa tudo e só gera marcas conhecidas
          <div className="texto-corpo md conversa-vivo" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <p className="conversa-texto">
            <span className="brilho-texto">Pensando…</span>
          </p>
        )}
      </div>
    </div>
  );
}

/** Uma conversa inteira (a do início): as mensagens e a resposta chegando. */
export function MensagensDaConversa(props: {
  mensagens: readonly MensagemGuardada[];
  respondendo?: RespostaAoVivo | undefined;
  aoFazerComoTarefa: (pedido: string | undefined, resposta: MensagemGuardada) => void;
  aoParar: () => void;
}) {
  return (
    <div className="conversa-lista">
      {props.mensagens.map((m) =>
        m.autor === "voce" ? <PerguntaNaConversa key={m.id} m={m} /> : <RespostaNaConversa key={m.id} m={m} aoFazerComoTarefa={(p) => props.aoFazerComoTarefa(p, m)} />,
      )}
      {props.respondendo && <RespostaChegando r={props.respondendo} aoParar={props.aoParar} />}
    </div>
  );
}

/**
 * "Fazer como tarefa" a partir de uma conversa: o pedido (o que a IA sugeriu, ou a última pergunta)
 * e, embaixo, o que foi conversado, para a tarefa começar sabendo.
 */
export function pedidoDaConversa(mensagens: readonly Pick<MensagemGuardada, "autor" | "texto" | "erro">[], sugerido?: string): string {
  const validas = mensagens.filter((m) => !m.erro);
  const ultimaPergunta = validas.findLast((m) => m.autor === "voce")?.texto ?? "";
  const pedido = (sugerido ?? ultimaPergunta).trim();
  const antes = validas.slice(-8);
  if (antes.length <= 1) return pedido;
  const conversa = antes.map((m) => `${m.autor === "voce" ? "Eu" : "IA"}: ${m.texto.trim().slice(0, 1200)}`).join("\n\n");
  return `${pedido}\n\n## O que conversamos antes\n${conversa}`;
}
