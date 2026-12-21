/**
 * O campo do pedido, como um prompt de terminal: o texto, os anexos, a IA e a pasta. Fica preso na base,
 * na página inicial e na conversa (D118). Com uma execução rodando, o que se escreve vira um recado
 * para a IA que trabalha. Enter envia; Shift+Enter quebra a linha.
 */
import type { AnexoDaConversa } from "@hubagentes/nucleo";
import { type DragEvent, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { anexar } from "../anexos";
import { mensagemDe } from "../api";
import { baseDasIas } from "../ias";
import { useLoja } from "../loja";
import { nomeDoProjeto, projetosDe } from "../projetos";
import { Desenho } from "./icones";
import { Menu, Opcao } from "./Menu";
import { EscolherPasta } from "./Pastas";
import { SeletorDeIa } from "./Seletor";

export function Entrada(props: {
  placeholder?: string | undefined;
  inicial?: string | undefined;
  autoFocus?: boolean | undefined;
  /** Há uma execução aberta: o texto é um recado (sem IA, pasta nem anexo). */
  recado?: boolean | undefined;
  /** Na página de um projeto (D120): a conversa nasce nesta pasta, sem escolher outra. */
  projeto?: string | undefined;
  /** O que aparece no lugar dos seletores durante a execução (quem trabalha, há quanto tempo). */
  situacao?: ReactNode;
}) {
  const sessao = useLoja((s) => s.aberta?.sessao);
  const rascunho = useLoja((s) => s.rascunho);
  const focarCampo = useLoja((s) => s.focarCampo);
  const enviar = useLoja((s) => s.enviar);
  const [texto, setTexto] = useState(props.inicial ?? "");
  const [anexos, setAnexos] = useState<AnexoDaConversa[]>([]);
  const [lendo, setLendo] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [escolherPasta, setEscolherPasta] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (props.inicial === undefined) return;
    setTexto(props.inicial);
    campo.current?.focus();
  }, [props.inicial]);

  // "Mudar o plano": o campo ganha foco.
  const focoInicial = useRef(focarCampo);
  useEffect(() => {
    if (focarCampo !== focoInicial.current) campo.current?.focus();
  }, [focarCampo]);

  // O campo cresce com o texto.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a altura segue o texto
  useEffect(() => {
    const c = campo.current;
    if (!c) return;
    c.style.height = "auto";
    c.style.height = `${Math.min(c.scrollHeight, 240)}px`;
  }, [texto]);

  const ia = sessao ? sessao.ia : rascunho.ia;
  const principal = useLoja((s) => baseDasIas(undefined, s.ias)?.base.provedor);
  const modeloDaPrincipal = useLoja((s) => baseDasIas(undefined, s.ias)?.base.modelo);
  const pasta = sessao ? sessao.pasta : rascunho.pasta;

  const lerArquivos = async (lista: FileList | File[]) => {
    const arquivos = [...lista];
    setLendo((n) => n + arquivos.length);
    for (const a of arquivos) {
      try {
        const lido = await anexar(a);
        setAnexos((atual) => [...atual.filter((x) => x.nome !== lido.nome), lido]);
        if (lido.aviso) useLoja.getState().avisar(lido.aviso);
      } catch (e) {
        useLoja.getState().avisar(mensagemDe(e));
      } finally {
        setLendo((n) => n - 1);
      }
    }
  };

  const vazio = !texto.trim() && (props.recado || !anexos.length);
  const mandar = async () => {
    const t = texto.trim();
    if (vazio || enviando || lendo) return;
    setEnviando(true);
    const ok = await enviar(t || "Veja os arquivos anexados.", props.recado ? undefined : anexos);
    setEnviando(false);
    if (ok) {
      setTexto("");
      if (!props.recado) setAnexos([]);
    }
  };

  const tecla = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void mandar();
    }
  };

  const soltar = (e: DragEvent) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    if (props.recado) return useLoja.getState().avisar("Anexe depois que a execução terminar.");
    void lerArquivos(e.dataTransfer.files);
  };

  const mudarIa = (provedor: Parameters<Parameters<typeof SeletorDeIa>[0]["aoMudar"]>[0], modelo: string) => {
    const nova = provedor === "auto" ? undefined : { provedor, modelo };
    if (sessao) void useLoja.getState().mudar({ ia: nova ?? null });
    else useLoja.setState({ rascunho: { ...rascunho, ia: nova } });
  };

  const mudarPasta = (caminho: string | null) => {
    setEscolherPasta(false);
    if (sessao) void useLoja.getState().mudar({ pasta: caminho });
    else useLoja.setState({ rascunho: { ...rascunho, pasta: caminho ?? undefined } });
  };

  return (
    <div className="entrada" onDragOver={(e) => e.preventDefault()} onDrop={soltar}>
      <label className="entrada-texto">
        <span className="prompt" aria-hidden="true">
          ›
        </span>
        <span className="sr">{props.recado ? "Recado para a IA" : "Seu pedido"}</span>
        <textarea
          ref={campo}
          rows={1}
          value={texto}
          autoFocus={props.autoFocus}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={tecla}
          placeholder={props.placeholder ?? "Peça alguma coisa ou descreva uma tarefa"}
        />
      </label>
      {!props.recado && (anexos.length || lendo) ? (
        <div className="anexos">
          {anexos.map((a) => (
            <span key={a.nome} className="anexo">
              {a.nome}
              <button type="button" aria-label={`Tirar ${a.nome}`} onClick={() => setAnexos(anexos.filter((x) => x !== a))}>
                <Desenho nome="fechar" tam={12} />
              </button>
            </span>
          ))}
          {lendo ? <span className="anexo">lendo {lendo === 1 ? "1 arquivo" : `${lendo} arquivos`}…</span> : null}
        </div>
      ) : null}
      <div className="entrada-barra">
        {props.recado ? (
          props.situacao
        ) : (
          <>
            <SeletorDeIa provedor={ia?.provedor ?? "auto"} modelo={ia?.modelo ?? ""} aoMudar={mudarIa} rotulo="da conversa" vai={principal} vaiModelo={modeloDaPrincipal} />
            {props.projeto ? null : <SeletorDeProjeto pasta={pasta} aoMudar={mudarPasta} aoProcurar={() => setEscolherPasta(true)} />}
            <button type="button" className="texto-botao" onClick={() => arquivo.current?.click()}>
              anexar
            </button>
            {props.situacao}
          </>
        )}
        <input
          ref={arquivo}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) void lerArquivos(e.target.files);
            e.target.value = "";
          }}
        />
        <span className="mola" />
        <button type="button" className="texto-botao enviar" disabled={vazio || enviando || lendo > 0} onClick={() => void mandar()}>
          {enviando ? "Enviando…" : "Enviar ↵"}
        </button>
      </div>
      {escolherPasta ? <EscolherPasta inicial={pasta} aoEscolher={mudarPasta} aoFechar={() => setEscolherPasta(false)} /> : null}
    </div>
  );
}

const PROJETOS_NO_MENU = 7;

/** "projeto loja" ou "sem projeto": os projetos mais recentes, ou outra pasta do computador. */
function SeletorDeProjeto(props: { pasta: string | undefined; aoMudar: (pasta: string | null) => void; aoProcurar: () => void }) {
  const sessoes = useLoja((s) => s.sessoes);
  const guardados = useLoja((s) => s.projetos);
  const { pasta } = props;
  return (
    <Menu rotulo="Projeto da conversa" lado="para-cima" botao={{ texto: pasta ? `projeto ${nomeDoProjeto(guardados, pasta)}` : "sem projeto", titulo: pasta ?? "Os arquivos vão para uma pasta da conversa, na pasta do hub" }}>
      {(fechar) => {
        const escolher = (fazer: () => void) => () => {
          fechar();
          fazer();
        };
        return (
          <>
            {projetosDe(sessoes, guardados)
              .slice(0, PROJETOS_NO_MENU)
              .map((p) => (
                <Opcao key={p.pasta} nome={p.nome} atual={p.pasta === pasta} aoEscolher={escolher(() => props.aoMudar(p.pasta))} />
              ))}
            <Opcao nome="Outra pasta…" aoEscolher={escolher(props.aoProcurar)} />
            <Opcao nome="Sem projeto" atual={!pasta} aoEscolher={escolher(() => props.aoMudar(null))} />
          </>
        );
      }}
    </Menu>
  );
}
