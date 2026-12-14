/**
 * Uma saída da execução concluída: prévia do jeito certo para o formato (tabela para
 * planilha, e-mails para e-mail) e os arquivos para baixar (.xlsx, .csv, .docx, .eml...).
 * Os arquivos são gerados aqui mesmo, no navegador, com o mesmo código do servidor.
 */
import {
  type Arquivo,
  arquivosDaSaida,
  assuntoDaSaida,
  emailDaSaida,
  type Evento,
  extrairEmails,
  extrairTabelas,
  type Formato,
  nomeDeArquivo,
  pedeAjuste,
} from "@hubagentes/nucleo";
import { Check, Download, FolderOpen, Mail, Maximize2, Send, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { BotaoCopiar, TextoLongo } from "./Textos";
import { useContaEmail } from "../estado/contaEmail";
import { useLoja } from "../estado/loja";
import { FormularioEmail } from "./Integracoes";
import { cx, FORMATOS } from "./util";
import { useMotores } from "../motores/conexoes";
import { useVisualizador } from "../visualizador/Visualizador";

export interface DadosSaida {
  no_id: string;
  rotulo: string;
  formato: Formato;
  conteudo: string;
  enviar_para?: string;
}

const LINHAS_NA_PREVIA = 8;

const NOME_DO_TIPO: Record<string, string> = {
  ".xlsx": "Excel",
  ".csv": "CSV",
  ".docx": "Word",
  ".md": "Markdown",
  ".eml": "E-mail",
  ".txt": "Texto",
};

function baixar(arquivo: Arquivo) {
  const url = URL.createObjectURL(new Blob([arquivo.dados as Uint8Array<ArrayBuffer>], { type: arquivo.tipo }));
  const link = Object.assign(document.createElement("a"), { href: url, download: arquivo.nome });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const extensao = (nome: string) => nome.slice(nome.lastIndexOf(".")).toLowerCase();

/** "Excel", "CSV"... e, quando há vários do mesmo tipo (vários e-mails), "E-mail 1", "E-mail 2". */
function rotuloDoArquivo(arquivo: Arquivo, todos: readonly Arquivo[]): string {
  const ext = extensao(arquivo.nome);
  const mesmos = todos.filter((a) => extensao(a.nome) === ext);
  const nome = NOME_DO_TIPO[ext] ?? ext;
  return mesmos.length > 1 ? `${nome} ${mesmos.indexOf(arquivo) + 1}` : nome;
}

function PreviaPlanilha({ conteudo }: { conteudo: string }) {
  const { tabelas } = useMemo(() => extrairTabelas(conteudo), [conteudo]);
  const [tabela] = tabelas;
  if (!tabela) return <TextoLongo texto={conteudo} linhas={6} markdown />;
  const visiveis = tabela.linhas.slice(0, LINHAS_NA_PREVIA);
  const restantes = tabela.linhas.length - visiveis.length;
  return (
    <div className="previa-tabela">
      <table>
        <thead>
          <tr>
            {tabela.colunas.map((c, i) => (
              <th key={i}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visiveis.map((linha, i) => (
            <tr key={i}>
              {tabela.colunas.map((_, j) => (
                <td key={j}>{linha[j] ?? ""}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {(restantes > 0 || tabelas.length > 1) && (
        <small className="dica">
          {restantes > 0 ? `+ ${restantes} linha(s) no arquivo. ` : ""}
          {tabelas.length > 1 ? `${tabelas.length} tabelas: cada uma vira uma aba.` : ""}
        </small>
      )}
    </div>
  );
}

function PreviaEmails({ conteudo }: { conteudo: string }) {
  const emails = useMemo(() => extrairEmails(conteudo), [conteudo]);
  if (!emails.length) return <TextoLongo texto={conteudo} linhas={6} />;
  return (
    <div className="previa-emails">
      {emails.map((e, i) => (
        <div key={i} className="previa-email">
          <div className="previa-email-topo">
            <span>
              {e.para && (
                <>
                  <small>Para</small> {e.para}
                </>
              )}
              <small>Assunto</small> <strong>{e.assunto}</strong>
            </span>
            <a
              className="botao botao-p"
              href={`mailto:${encodeURIComponent(e.para)}?subject=${encodeURIComponent(e.assunto)}&body=${encodeURIComponent(e.corpo)}`}
            >
              <Mail size={13} /> Abrir no e-mail
            </a>
          </div>
          <TextoLongo texto={e.corpo} linhas={4} />
        </div>
      ))}
    </div>
  );
}

/** O mailto tem limite de tamanho: corpo longo vai cortado (o .eml leva tudo, com anexo). */
const LIMITE_MAILTO = 1500;

/**
 * Mandar o resultado por e-mail (D19). Sem servidor, o painel não envia sozinho: ele monta o
 * rascunho .eml com o arquivo anexado (abre no Outlook, Thunderbird ou Apple Mail pronto para
 * enviar) ou abre o programa de e-mail com o texto.
 */
/** Envia pela conta conectada no hub (etapa 8): o clique é a aprovação. */
function useEnvioPeloHub() {
  const modo = useMotores((s) => s.modo);
  const conectada = useContaEmail((s) => s.conectada);
  useEffect(() => {
    if (modo === "hub") void useContaEmail.getState().recarregar();
  }, [modo]);
  return modo === "hub" && conectada;
}

/** D53: o hub imprime em PDF? (só no app desktop, com o Chromium dele.) */
const usePdf = create<{ disponivel: boolean | null; conferir: () => void }>((set, get) => ({
  disponivel: null,
  conferir() {
    if (get().disponivel !== null) return;
    set({ disponivel: false });
    fetch("/api/pdf")
      .then((r) => (r.ok ? r.json() : { disponivel: false }))
      .then((d: { disponivel?: boolean }) => set({ disponivel: !!d.disponivel }))
      .catch(() => set({ disponivel: false }));
  },
}));

/** Baixa o resultado em PDF, impresso pelo app. */
function BotaoPdf({ conteudo, rotulo, tarefaId }: { conteudo: string; rotulo: string; tarefaId?: string | undefined }) {
  const disponivel = usePdf((s) => s.disponivel);
  const [gerando, setGerando] = useState(false);
  useEffect(() => usePdf.getState().conferir(), []);
  if (!disponivel) return null;
  async function gerar() {
    setGerando(true);
    try {
      const r = await fetch("/api/pdf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conteudo, titulo: rotulo, tarefa: tarefaId }) });
      if (!r.ok) return;
      const url = URL.createObjectURL(await r.blob());
      Object.assign(document.createElement("a"), { href: url, download: `${rotulo || "resultado"}.pdf` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setGerando(false);
    }
  }
  return (
    <button type="button" className="botao botao-p" disabled={gerando} onClick={() => void gerar()} title="Baixar em PDF">
      <Download size={13} /> {gerando ? "Gerando…" : "PDF"}
    </button>
  );
}

/** Um envio que já aconteceu: pelo "Enviar agora" (uma nota do hub) ou pelo agente, com a ferramenta. */
export interface EnvioFeito {
  para: string;
  quem?: string | undefined;
}

/**
 * Enviar o resultado por e-mail. D44: quando o pedido disse para quem mandar, isto é a
 * confirmação do envio ("Você pediu para enviar este resultado para…"): o hub envia pela conta
 * da pessoa depois do clique, com o arquivo anexado. Sem a conta, dá para conectar aqui mesmo.
 * Depois de enviado, o botão some (nada de duas vezes sem querer); "Enviar de novo" traz de volta.
 */
export function EnviarPorEmail({
  saida,
  tarefa,
  onde,
  emailsDoPedido = [],
  pedido,
  enviados = [],
}: {
  saida: DadosSaida;
  tarefa: string;
  onde?: { tarefaId: string; execucaoId: string } | undefined;
  emailsDoPedido?: readonly string[];
  /** O texto do pedido daquela execução: o assunto vem dele quando o resultado não tem título. */
  pedido?: string | undefined;
  enviados?: readonly EnvioFeito[];
}) {
  // D36: o destino do pedido vem preenchido; um endereço diferente pede confirmação.
  const doPedido = emailsDoPedido.join(", ");
  const pediuEnvio = !!saida.enviar_para || emailsDoPedido.length > 0;
  const [para, setPara] = useState(saida.enviar_para || doPedido);
  const [aberto, setAberto] = useState(pediuEnvio);
  const modo = useMotores((s) => s.modo);
  const pelaConta = useEnvioPeloHub() && !!onde;
  const [conectando, setConectando] = useState(false);
  // Etapa 33: "duvida" = a conexão caiu no meio da outra vez; a pessoa confere e decide.
  const [envio, setEnvio] = useState<{ tom: "ok" | "erro" | "indo" | "duvida"; texto: string } | null>(null);
  const [deNovo, setDeNovo] = useState(false);
  const feito = envio?.tom === "ok" ? [{ para: para.trim() }] : enviados;
  // D53: anexar em PDF (o app imprime). Já vem marcado quando o pedido fala em PDF.
  const temPdf = usePdf((s) => s.disponivel);
  useEffect(() => usePdf.getState().conferir(), []);
  const podePdf = !!temPdf && pelaConta && (saida.formato === "documento" || saida.formato === "texto");
  const [emPdf, setEmPdf] = useState(() => /\bpdf\b/i.test(pedido ?? ""));
  const comoPdf = podePdf && emPdf;

  /**
   * Etapa 33: o hub não manda o mesmo resultado duas vezes para os mesmos endereços. "Enviar de
   * novo…" é a pessoa pedindo (força); na dúvida, ela escolhe entre enviar de novo e "já saiu".
   */
  async function enviarAgora(como: { forcar?: boolean; ja_saiu?: boolean } = {}) {
    if (!onde) return;
    setEnvio({ tom: "indo", texto: como.ja_saiu ? "Registrando…" : "Enviando…" });
    const r = await fetch("/api/email/enviar-saida", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tarefa: onde.tarefaId,
        execucao_id: onde.execucaoId,
        no_id: saida.no_id,
        para: para.trim(),
        pdf: comoPdf,
        ...(como.forcar || deNovo ? { forcar: true } : {}),
        ...(como.ja_saiu ? { ja_saiu: true } : {}),
      }),
    }).catch(() => undefined);
    const dados = (await r?.json().catch(() => ({}))) as { erro?: string; ja_enviado?: boolean; incerto?: boolean } | undefined;
    setDeNovo(false);
    if (r?.ok) return setEnvio({ tom: "ok", texto: como.ja_saiu ? "Registrado: o hub não enviou de novo." : `Enviado para ${para.trim()}.` });
    if (dados?.ja_enviado) return setEnvio({ tom: "ok", texto: dados.erro ?? "Este e-mail já saiu." });
    if (dados?.incerto) return setEnvio({ tom: "duvida", texto: dados.erro ?? "Não dá para saber se este e-mail saiu." });
    setEnvio({ tom: "erro", texto: dados?.erro ?? "O hub não respondeu." });
  }
  const enderecos = para.split(/[,;\s]+/).filter(Boolean);
  const pronto = enderecos.length > 0 && enderecos.every((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (saida.formato === "email") return null;
  // D53: a revisão pediu ajuste: nada a enviar até o ajuste.
  if (pedeAjuste(saida.conteudo)) {
    return (
      <p className="permissao-alerta" role="status">
        <TriangleAlert size={14} /> A revisão pediu ajuste antes de sair, então este resultado não é enviado. Peça o ajuste na conversa; a
        versão nova traz o envio de volta.
      </p>
    );
  }
  if (!aberto) {
    return (
      <button type="button" className="link enviar-email-abrir" onClick={() => setAberto(true)}>
        <Send size={13} /> Enviar por e-mail…
      </button>
    );
  }
  const pacote = pronto ? emailDaSaida(saida, tarefa, para.trim(), pedido) : undefined;
  const corpo = pacote?.email.corpo ?? "";
  const mailto = pacote
    ? `mailto:${encodeURIComponent(para.trim())}?subject=${encodeURIComponent(pacote.email.assunto)}&body=${encodeURIComponent(
        corpo.length > LIMITE_MAILTO ? `${corpo.slice(0, LIMITE_MAILTO)}\n\n(continua no arquivo)` : corpo,
      )}`
    : undefined;
  const divergente = pronto && emailsDoPedido.length > 0 && enderecos.some((e) => !emailsDoPedido.includes(e.toLowerCase()));
  const anexo = comoPdf ? `${nomeDeArquivo(assuntoDaSaida(saida, pedido))}.pdf` : pacote?.anexos[0]?.nome;

  // Já foi: mostra o que aconteceu, sem o botão (enviar de novo só se a pessoa pedir).
  if (feito.length && !deNovo) {
    return (
      <div className="enviar-email enviar-email-feito" role="status">
        <span className="enviar-email-ok">
          <Check size={14} /> Enviado para {feito.map((f) => f.para).filter(Boolean).join(", ") || "o destino do pedido"}
          {feito.some((f) => f.quem) ? ` por ${feito.find((f) => f.quem)?.quem}` : ""}.
        </span>
        <button type="button" className="link" onClick={() => setDeNovo(true)}>
          Enviar de novo…
        </button>
      </div>
    );
  }

  return (
    <div className={cx("enviar-email", pediuEnvio && "enviar-email-confirmar")}>
      {pediuEnvio ? (
        <div className="enviar-email-pedido">
          <strong>Confirme o envio</strong>
          <span>
            Você pediu para enviar este resultado para {doPedido || saida.enviar_para}
            {anexo ? `, com ${anexo} anexado` : ""}.
          </span>
        </div>
      ) : (
        <span className="rotulo-mono">Enviar por e-mail</span>
      )}
      <div className="enviar-email-linha">
        <input
          type="email"
          multiple
          placeholder="para@email.com"
          value={para}
          onChange={(e) => {
            setPara(e.target.value);
            // Outro endereço é outro envio: a dúvida era sobre o de antes.
            if (envio?.tom === "duvida") setEnvio(null);
          }}
          aria-label="Enviar para"
        />
        {pelaConta ? (
          <button
            type="button"
            className={divergente ? "botao botao-p" : "botao botao-primario botao-p"}
            disabled={!pacote || envio?.tom === "indo" || envio?.tom === "duvida"}
            onClick={() => void enviarAgora()}
          >
            <Send size={13} /> {envio?.tom === "indo" ? "Enviando…" : divergente ? "Enviar mesmo assim" : "Enviar agora"}
          </button>
        ) : (
          modo === "hub" &&
          !!onde && (
            <button type="button" className="botao botao-primario botao-p" aria-expanded={conectando} onClick={() => setConectando(!conectando)}>
              <Mail size={13} /> Conectar o e-mail
            </button>
          )
        )}
        <button type="button" className="botao botao-p" disabled={!pacote} onClick={() => pacote && baixar(pacote.arquivo)}>
          <Download size={13} /> Rascunho (.eml)
        </button>
        {mailto ? (
          <a className="botao botao-p" href={mailto}>
            <Mail size={13} /> Abrir no e-mail
          </a>
        ) : (
          <button type="button" className="botao botao-p" disabled>
            <Mail size={13} /> Abrir no e-mail
          </button>
        )}
      </div>
      {conectando && !pelaConta && (
        <div className="enviar-email-conectar">
          <p className="dica">Conecte o e-mail uma vez e envie daqui. Cada envio continua pedindo o seu clique.</p>
          <FormularioEmail aoConectar={() => setConectando(false)} />
        </div>
      )}
      {divergente && (
        <p className="permissao-alerta" role="alert">
          <TriangleAlert size={14} /> O pedido pedia para mandar para {doPedido}, e este endereço é outro.{" "}
          <button type="button" className="link" onClick={() => setPara(doPedido)}>
            Usar {doPedido}
          </button>
        </p>
      )}
      {podePdf && (
        <label className="enviar-email-pdf">
          <input type="checkbox" checked={emPdf} onChange={(e) => setEmPdf(e.target.checked)} /> Anexar em PDF
        </label>
      )}
      {pacote && (
        <small className="dica">
          Assunto: {pacote.email.assunto}
          {anexo ? ` · Anexo: ${anexo}` : " · Sem anexo (o resultado vai no corpo)"}
        </small>
      )}
      {envio?.tom === "duvida" ? (
        <div className="permissao-alerta enviar-email-duvida" role="alert">
          <p>
            <TriangleAlert size={14} /> {envio.texto}
          </p>
          <div className="acoes-balao">
            <button type="button" className="botao botao-p" onClick={() => void enviarAgora({ forcar: true })}>
              <Send size={13} /> Enviar de novo
            </button>
            <button type="button" className="botao botao-p" onClick={() => void enviarAgora({ ja_saiu: true })}>
              <Check size={13} /> Já saiu, não enviar
            </button>
          </div>
        </div>
      ) : (
        envio && <small className={envio.tom === "erro" ? "dica dica-aviso" : "dica"}>{envio.texto}</small>
      )}
      {!pelaConta && !conectando && (
        <small className="dica">
          {modo === "hub"
            ? "Sem a conta conectada, o rascunho .eml abre no seu programa de e-mail já com o anexo: é só clicar em Enviar."
            : `O rascunho .eml abre no seu programa de e-mail já com ${anexo ?? "o arquivo"} anexado.`}
        </small>
      )}
    </div>
  );
}

export function SaidaFinal({
  saida,
  salvos,
  tarefa,
  onde,
  emailsDoPedido,
  pedido,
  enviados,
}: {
  saida: DadosSaida;
  salvos: readonly string[];
  tarefa: string;
  /** Para enviar pelo hub: a tarefa e a execução deste resultado. */
  onde?: { tarefaId: string; execucaoId: string } | undefined;
  /** Os endereços que a pessoa escreveu no pedido (D36). */
  emailsDoPedido?: readonly string[];
  /** O pedido desta execução (o assunto do e-mail vem dele quando o resultado não tem título). */
  pedido?: string | undefined;
  /** Os envios que já aconteceram deste resultado (D44). */
  enviados?: readonly EnvioFeito[];
}) {
  const arquivos = useMemo(() => arquivosDaSaida(saida), [saida]);
  // D44: "planilha" que veio sem tabela (uma mensagem, um erro): não há planilha, e a tela diz.
  const semTabela = saida.formato === "planilha" && !extrairTabelas(saida.conteudo).tabelas.length;
  const salvosDaqui = salvos.filter((caminho) => arquivos.some((a) => caminho.endsWith(a.nome)));
  const pasta = salvosDaqui[0]?.replace(/[\\/][^\\/]+$/, "");

  return (
    <div className="saida-final">
      <div className="saida-final-topo">
        <strong>{saida.rotulo}</strong>
        <span className="pilula">{FORMATOS[saida.formato]?.rotulo ?? saida.formato}</span>
        <div className="saida-acoes">
          <button
            type="button"
            className="botao botao-p"
            title="Ver formatado, em tela cheia"
            onClick={() => useVisualizador.getState().abrir({ titulo: saida.rotulo, conteudo: saida.conteudo, origem: tarefa, arquivos, formato: saida.formato })}
          >
            <Maximize2 size={13} /> Ver
          </button>
          {arquivos.map((a) => (
            <button key={a.nome} type="button" className="botao botao-p" onClick={() => baixar(a)} title={`Baixar ${a.nome}`}>
              <Download size={13} /> {rotuloDoArquivo(a, arquivos)}
            </button>
          ))}
          {(saida.formato === "documento" || saida.formato === "texto") && <BotaoPdf conteudo={saida.conteudo} rotulo={saida.rotulo} tarefaId={onde?.tarefaId} />}
          <BotaoCopiar texto={saida.conteudo} />
        </div>
      </div>
      {semTabela ? (
        <>
          <p className="dica dica-aviso">
            <TriangleAlert size={12} /> A entrega não veio em tabela, então não há planilha para baixar. Peça um ajuste se esperava os dados.
          </p>
          <TextoLongo texto={saida.conteudo} linhas={6} markdown />
        </>
      ) : saida.formato === "planilha" ? (
        <PreviaPlanilha conteudo={saida.conteudo} />
      ) : saida.formato === "email" ? (
        <PreviaEmails conteudo={saida.conteudo} />
      ) : (
        <TextoLongo texto={saida.conteudo} linhas={6} markdown />
      )}
      {/* D38: a saída "Envio por e-mail" do fluxo da equipe é a confirmação do envio, não algo a enviar. */}
      {saida.no_id !== "envio" && (
        <EnviarPorEmail saida={saida} tarefa={tarefa} onde={onde} emailsDoPedido={emailsDoPedido ?? []} pedido={pedido} enviados={enviados ?? []} />
      )}
      {pasta && (
        <small className="dica salvo-em">
          <FolderOpen size={12} /> Também salvo no computador, em {pasta}
        </small>
      )}
    </div>
  );
}

/**
 * D44: a proposta de enviar o último resultado de uma tarefa ("envie a planilha para…" depois de
 * pronto). É a mesma confirmação do resultado, presa à execução de onde o arquivo sai.
 */
export function EnvioProposto({
  ev,
  proposta,
  tarefa,
}: {
  ev: { texto: string; em: string };
  proposta: { execucao_id: string; para: string };
  tarefa: { id: string; nome: string };
}) {
  const eventos = useLoja((s) => s.vidas[tarefa.id]?.eventos ?? SEM_EVENTOS);
  const concluida = eventos.find((e) => e.tipo === "concluida" && e.execucao_id === proposta.execucao_id);
  const saida = ((concluida?.dados?.saidas ?? []) as DadosSaida[]).find((x) => x.no_id !== "envio");
  const pedido = eventos.filter((e) => e.tipo === "entrada" && e.execucao_id === proposta.execucao_id).map((e) => e.texto).join("\n\n");
  const enviados = eventos.flatMap((e) => {
    const envio = e.tipo === "nota" && e.em > ev.em ? (e.dados?.envio as { execucao_id?: string; para?: string } | undefined) : undefined;
    return envio?.execucao_id === proposta.execucao_id ? [{ para: envio.para ?? "" }] : [];
  });
  return (
    <div className="envio-proposto">
      <p className="dica">
        <Send size={12} /> {ev.texto}
      </p>
      {saida ? (
        <EnviarPorEmail
          saida={{ ...saida, enviar_para: proposta.para || saida.enviar_para }}
          tarefa={tarefa.nome}
          onde={{ tarefaId: tarefa.id, execucaoId: proposta.execucao_id }}
          emailsDoPedido={extrairEnderecos(proposta.para)}
          pedido={pedido}
          enviados={enviados}
        />
      ) : (
        <p className="dica dica-aviso">Não achei o resultado dessa execução.</p>
      )}
    </div>
  );
}

const SEM_EVENTOS: readonly Evento[] = [];
const extrairEnderecos = (texto: string) => texto.split(/[,;\s]+/).map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@"));
