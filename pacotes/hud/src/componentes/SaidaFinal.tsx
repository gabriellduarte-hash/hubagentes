/**
 * Uma saída da execução concluída: prévia do jeito certo para o formato (tabela para
 * planilha, e-mails para e-mail) e os arquivos para baixar (.xlsx, .csv, .docx, .eml...).
 * Os arquivos são gerados aqui mesmo, no navegador, com o mesmo código do servidor.
 */
import { type Arquivo, arquivosDaSaida, emailDaSaida, extrairEmails, extrairTabelas, type Formato } from "@hubagentes/nucleo";
import { Download, FolderOpen, Mail, Send, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { BotaoCopiar, TextoLongo } from "./Textos";
import { FORMATOS } from "./util";
import { useMotores } from "../motores/conexoes";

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
  const [conectada, setConectada] = useState(false);
  useEffect(() => {
    if (modo !== "hub") return;
    fetch("/api/email")
      .then((r) => (r.ok ? r.json() : { conectada: false }))
      .then((d: { conectada?: boolean }) => setConectada(!!d.conectada))
      .catch(() => setConectada(false));
  }, [modo]);
  return conectada;
}

function EnviarPorEmail({
  saida,
  tarefa,
  onde,
  emailsDoPedido = [],
}: {
  saida: DadosSaida;
  tarefa: string;
  onde?: { tarefaId: string; execucaoId: string } | undefined;
  emailsDoPedido?: readonly string[];
}) {
  // D36: o destino do pedido vem preenchido; um endereço diferente pede confirmação.
  const doPedido = emailsDoPedido[0] ?? "";
  const [para, setPara] = useState(saida.enviar_para || doPedido);
  const [aberto, setAberto] = useState(!!saida.enviar_para || !!doPedido);
  const pelaConta = useEnvioPeloHub() && !!onde;
  const [envio, setEnvio] = useState<{ tom: "ok" | "erro" | "indo"; texto: string } | null>(null);

  async function enviarAgora() {
    if (!onde) return;
    setEnvio({ tom: "indo", texto: "Enviando…" });
    const r = await fetch("/api/email/enviar-saida", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tarefa: onde.tarefaId, execucao_id: onde.execucaoId, no_id: saida.no_id, para: para.trim() }),
    }).catch(() => undefined);
    const dados = (await r?.json().catch(() => ({}))) as { erro?: string } | undefined;
    setEnvio(r?.ok ? { tom: "ok", texto: `Enviado para ${para.trim()}.` } : { tom: "erro", texto: dados?.erro ?? "O hub não respondeu." });
  }
  const pronto = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para.trim());
  if (saida.formato === "email") return null;
  if (!aberto) {
    return (
      <button type="button" className="link enviar-email-abrir" onClick={() => setAberto(true)}>
        <Send size={12} /> Enviar por e-mail…
      </button>
    );
  }
  const pacote = pronto ? emailDaSaida(saida, tarefa, para.trim()) : undefined;
  const corpo = pacote?.email.corpo ?? "";
  const mailto = pacote
    ? `mailto:${encodeURIComponent(para.trim())}?subject=${encodeURIComponent(pacote.email.assunto)}&body=${encodeURIComponent(
        corpo.length > LIMITE_MAILTO ? `${corpo.slice(0, LIMITE_MAILTO)}\n\n(continua no arquivo)` : corpo,
      )}`
    : undefined;
  const destino = para.trim().toLowerCase();
  const divergente = pronto && emailsDoPedido.length > 0 && !emailsDoPedido.includes(destino);
  return (
    <div className="enviar-email">
      <span className="rotulo-mono">Enviar por e-mail</span>
      <div className="enviar-email-linha">
        <input type="email" placeholder="para@email.com" value={para} onChange={(e) => setPara(e.target.value)} aria-label="Enviar para" />
        {pelaConta && (
          <button
            type="button"
            className={divergente ? "botao botao-p" : "botao botao-primario botao-p"}
            disabled={!pacote || envio?.tom === "indo"}
            onClick={() => void enviarAgora()}
          >
            <Send size={13} /> {divergente ? "Enviar mesmo assim" : "Enviar agora"}
          </button>
        )}
        <button type="button" className={pelaConta ? "botao botao-p" : "botao botao-primario botao-p"} disabled={!pacote} onClick={() => pacote && baixar(pacote.arquivo)}>
          <Send size={13} /> Rascunho com anexo (.eml)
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
      {divergente && (
        <p className="permissao-alerta" role="alert">
          <TriangleAlert size={14} /> O pedido pedia para mandar para {emailsDoPedido.join(", ")}, e este endereço é outro.{" "}
          <button type="button" className="link" onClick={() => setPara(doPedido)}>
            Usar {doPedido}
          </button>
        </p>
      )}
      {pacote && <small className="dica">Assunto: {pacote.email.assunto}</small>}
      {envio && <small className={envio.tom === "erro" ? "dica dica-aviso" : "dica"}>{envio.texto}</small>}
      <small className="dica">
        {pelaConta
          ? `"Enviar agora" manda pela sua conta, com ${pacote?.anexos[0]?.nome ?? "o arquivo"} anexado. O rascunho .eml abre no seu programa de e-mail.`
          : `O rascunho .eml abre no seu programa de e-mail já com ${pacote?.anexos[0]?.nome ?? "o arquivo"} anexado: é só clicar em Enviar. Para enviar daqui, conecte o e-mail em Ferramentas.`}
      </small>
    </div>
  );
}

export function SaidaFinal({
  saida,
  salvos,
  tarefa,
  onde,
  emailsDoPedido,
}: {
  saida: DadosSaida;
  salvos: readonly string[];
  tarefa: string;
  /** Para enviar pelo hub: a tarefa e a execução deste resultado. */
  onde?: { tarefaId: string; execucaoId: string } | undefined;
  /** Os endereços que a pessoa escreveu no pedido (D36). */
  emailsDoPedido?: readonly string[];
}) {
  const arquivos = useMemo(() => arquivosDaSaida(saida), [saida]);
  const salvosDaqui = salvos.filter((caminho) => arquivos.some((a) => caminho.endsWith(a.nome)));
  const pasta = salvosDaqui[0]?.replace(/[\\/][^\\/]+$/, "");

  return (
    <div className="saida-final">
      <div className="saida-final-topo">
        <strong>{saida.rotulo}</strong>
        <span className="pilula">{FORMATOS[saida.formato]?.rotulo ?? saida.formato}</span>
        <div className="saida-acoes">
          {arquivos.map((a) => (
            <button key={a.nome} type="button" className="botao botao-p" onClick={() => baixar(a)} title={`Baixar ${a.nome}`}>
              <Download size={13} /> {rotuloDoArquivo(a, arquivos)}
            </button>
          ))}
          <BotaoCopiar texto={saida.conteudo} />
        </div>
      </div>
      {saida.formato === "planilha" ? (
        <PreviaPlanilha conteudo={saida.conteudo} />
      ) : saida.formato === "email" ? (
        <PreviaEmails conteudo={saida.conteudo} />
      ) : (
        <TextoLongo texto={saida.conteudo} linhas={6} markdown />
      )}
      {/* D38: a saída "Envio por e-mail" do fluxo da equipe é a confirmação do envio, não algo a enviar. */}
      {saida.no_id !== "envio" && <EnviarPorEmail saida={saida} tarefa={tarefa} onde={onde} emailsDoPedido={emailsDoPedido ?? []} />}
      {pasta && (
        <small className="dica salvo-em">
          <FolderOpen size={12} /> Também salvo no computador, em {pasta}
        </small>
      )}
    </div>
  );
}
