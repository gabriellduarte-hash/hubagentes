/**
 * O registro de uma etapa, como no terminal: cada ação numa linha (o comando e a saída abrem com um
 * clique), os arquivos criados e editados, os pedidos de confirmação e o que deu errado.
 */
import { type MudancasDaEtapa, type OndeResolver } from "@hubagentes/nucleo";
import { useState } from "react";
import { useLoja } from "../loja";
import { chaveDoDesfeito, type LinhaDaEtapa, type Resposta } from "../transcricao";
import { Arquivo, ComArquivos, Markdown } from "./Markdown";

/** Leva aonde a pessoa resolve: as IAs ou as ferramentas. */
export function IrPara(props: { ir: OndeResolver | undefined }) {
  if (!props.ir) return null;
  const tela = props.ir === "ferramentas" ? "ferramentas" : "ias";
  return (
    <button type="button" className="link" onClick={() => useLoja.getState().irPara({ tela })}>
      Abrir {tela === "ias" ? "IAs" : "Ferramentas"}
    </button>
  );
}

/** Uma ação: o verbo e uma linha. Um comando longo, ou uma saída com mais de três linhas, abre e fecha. */
function Acao(props: { linha: Extract<LinhaDaEtapa, { tipo: "acao" }> }) {
  const l = props.linha;
  const [aberta, setAberta] = useState(false);
  const saida = l.saida?.trimEnd().split("\n") ?? [];
  // Deu erro: o motivo costuma estar no fim da saída.
  const visiveis = aberta ? saida : l.ok ? saida.slice(0, 3) : saida.slice(-5);
  const escondidas = saida.length - visiveis.length;
  const abre = !!l.detalhe || saida.length > (l.ok ? 3 : 5) || l.resto.length > 70;
  const conteudo = (
    <>
      <span className={`r-verbo${l.ok ? "" : " erro"}`}>{l.verbo}</span>
      <span className={`r-resto${aberta ? " aberto" : ""}`}>{aberta && l.detalhe ? l.detalhe : l.arquivo ? <Arquivo caminho={l.arquivo}>{l.resto}</Arquivo> : l.resto}</span>
      {!aberta && l.mais ? (
        <span className="r-fixo">
          +{l.mais} {l.mais === 1 ? "linha" : "linhas"}
        </span>
      ) : null}
      {l.ok ? null : <span className="r-fixo erro">deu erro</span>}
      {abre ? (
        <span className="r-fixo" aria-hidden="true">
          {aberta ? "−" : "+"}
        </span>
      ) : null}
    </>
  );
  return (
    <>
      {abre && !l.arquivo ? (
        <button type="button" className="r-linha" aria-expanded={aberta} title={aberta ? "Fechar" : "Ver o comando e a saída inteiros"} onClick={() => setAberta(!aberta)}>
          {conteudo}
        </button>
      ) : (
        <div className="r-linha">{conteudo}</div>
      )}
      {visiveis.some((s) => s.trim()) ? (
        <div className={`r-saida${aberta ? " aberta" : ""}`}>
          {escondidas && !l.ok ? <div>… {escondidas} antes</div> : null}
          {visiveis.map((s, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: linhas fixas de uma saída
            <div key={i}>{s || " "}</div>
          ))}
          {escondidas && l.ok ? <div>… mais {escondidas}</div> : null}
        </div>
      ) : null}
    </>
  );
}

export function Linha(props: { linha: LinhaDaEtapa; pendentes: readonly string[]; desfeitas: ReadonlySet<string> }) {
  const l = props.linha;
  switch (l.tipo) {
    case "arquivo":
      return (
        <div className="r-linha">
          <span className="r-verbo">{l.verbo}</span>
          <span className="r-resto">{l.verbo === "Apagou" ? l.caminho : <Arquivo caminho={l.caminho} />}</span>
          {l.mais !== undefined ? <span className="r-fixo vivo">+{l.mais}</span> : null}
          {l.menos ? <span className="r-fixo">−{l.menos}</span> : null}
        </div>
      );
    case "acao":
      return <Acao linha={l} />;
    case "pedido":
      return <PedidoNoRegistro evento={l.pedido} resposta={l.resposta} pendente={props.pendentes.includes(l.pedido.pedido)} />;
    case "nota":
      return (
        <>
          <div className="r-nota">
            {l.texto} <IrPara ir={l.ir} />
          </div>
          {l.mudancas ? <Mudancas mudancas={l.mudancas} desfeitas={props.desfeitas} /> : null}
        </>
      );
    case "falha":
      return (
        <>
          {l.parcial ? <Markdown className="prosa" texto={l.parcial} /> : null}
          <div className="r-falha">
            Não terminou: <ComArquivos texto={l.texto} /> <IrPara ir={l.ir} />
          </div>
          {l.mudancas ? <Mudancas mudancas={l.mudancas} desfeitas={props.desfeitas} /> : null}
        </>
      );
    case "de_novo":
      return <div className="r-nota">↻ {l.texto}</div>;
  }
}

type EventoDoPedido = Extract<LinhaDaEtapa, { tipo: "pedido" }>["pedido"];

/** O pedido no registro: só o que foi perguntado e a resposta (os botões ficam perto do campo). */
export function PedidoNoRegistro(props: { evento: EventoDoPedido; resposta: Resposta; pendente: boolean }) {
  const { evento: e, resposta } = props;
  const disse = resposta === "tudo" ? "você permitiu tudo nesta conversa" : resposta === true ? "você permitiu" : resposta === false ? "você negou" : props.pendente ? "esperando você" : "não vale mais";
  return (
    <div className="r-linha">
      <span className="r-verbo">Pediu</span>
      <span className="r-resto">
        para {e.verbo} {e.caminho}
      </span>
      <span className={`r-fixo${resposta === undefined && props.pendente ? " forte" : ""}`}>{disse}</span>
    </div>
  );
}

/**
 * Um pedido esperando a pessoa (enviar, mexer fora da pasta), preso em cima do campo: Permitir,
 * Permitir tudo nesta conversa, ou Negar. O que sai do computador se responde um por um (D115).
 */
export function Pedido(props: { evento: EventoDoPedido }) {
  const e = props.evento;
  const loja = useLoja.getState;
  const [ocupado, setOcupado] = useState(false);
  const responder = async (permitir: boolean, tudo?: boolean) => {
    setOcupado(true);
    await loja().responder(e.pedido, permitir, tudo);
    setOcupado(false);
  };
  return (
    <div className="pedido sobe" role="alert">
      <div className="pedido-texto">
        <strong>
          Posso {e.verbo} {e.caminho}?
        </strong>
        {e.motivo ? <div>{e.motivo}</div> : null}
        {e.detalhe ? <pre>{e.detalhe}</pre> : null}
        {e.alerta ? <div className="forte">{e.alerta}</div> : null}
        <div className="fraco">{e.sai ? "Isto sai do computador: pergunto sempre." : "Enviar algo para fora continua perguntando."}</div>
      </div>
      <div className="pedido-botoes">
        <button type="button" className="botao-p" disabled={ocupado} onClick={() => void responder(true)}>
          Permitir
        </button>
        {e.sai ? null : (
          <button type="button" className="botao" disabled={ocupado} onClick={() => void responder(true, true)}>
            Permitir tudo nesta conversa
          </button>
        )}
        <button type="button" className="botao" disabled={ocupado} onClick={() => void responder(false)}>
          Negar
        </button>
      </div>
    </div>
  );
}

const VERBO_DA_MUDANCA = { criado: "Criou", mudou: "Editou", apagado: "Apagou" } as const;

/** O que uma tentativa mudou na pasta, com o "Desfazer" (D126: também de um arquivo só). */
export function Mudancas(props: { mudancas: MudancasDaEtapa; desfeitas: ReadonlySet<string> }) {
  const m = props.mudancas;
  const desfeita = props.desfeitas.has(m.copia);
  const [ver, setVer] = useState(false);
  return (
    <div className="mudancas">
      <div className="r-nota">
        {m.total === 1 ? "1 arquivo mudado" : `${m.total} arquivos mudados`} na pasta{" "}
        <button type="button" className="link" aria-expanded={ver} onClick={() => setVer(!ver)}>
          {ver ? "esconder" : "ver"}
        </button>{" "}
        {desfeita ? (
          "desfeito"
        ) : (
          <button type="button" className="link" onClick={() => void useLoja.getState().desfazer(m.copia)}>
            Desfazer
          </button>
        )}
      </div>
      {ver
        ? m.arquivos.map((a) => {
            const este = desfeita || props.desfeitas.has(chaveDoDesfeito(m.copia, a.caminho));
            return (
              <div key={a.caminho} className="r-linha">
                <span className="r-verbo">{VERBO_DA_MUDANCA[a.tipo]}</span>
                <span className="r-resto">{a.tipo === "apagado" || este ? a.caminho : <Arquivo caminho={a.caminho} />}</span>
                {a.mais !== undefined ? <span className="r-fixo vivo">+{a.mais}</span> : null}
                {a.menos ? <span className="r-fixo">−{a.menos}</span> : null}
                {este ? (
                  <span className="r-fixo fraco">desfeito</span>
                ) : (
                  <button type="button" className="link r-fixo" aria-label={`Desfazer só ${a.caminho}`} onClick={() => void useLoja.getState().desfazer(m.copia, a.caminho)}>
                    desfazer
                  </button>
                )}
              </div>
            );
          })
        : null}
    </div>
  );
}
