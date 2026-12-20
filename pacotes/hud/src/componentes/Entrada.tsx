/**
 * O campo do pedido, escuro como um prompt de terminal: o texto, os anexos, a IA e o modelo da
 * conversa e a pasta de trabalho. Enter envia; Shift+Enter quebra a linha.
 */
import type { AnexoDaConversa } from "@hubagentes/nucleo";
import { type DragEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { anexar } from "../anexos";
import { mensagemDe } from "../api";
import { useLoja } from "../loja";
import { Clipe, Fechar, Pasta } from "./icones";
import { EscolherPasta, pastaCurta } from "./Pastas";
import { baseDasIas } from "../ias";
import { SeletoresDeIa } from "./Seletor";

export function Entrada(props: { placeholder?: string | undefined; inicial?: string | undefined; autoFocus?: boolean | undefined }) {
  const aberta = useLoja((s) => s.aberta);
  const rascunho = useLoja((s) => s.rascunho);
  const focarCampo = useLoja((s) => s.focarCampo);
  const enviar = useLoja((s) => s.enviar);
  const [texto, setTexto] = useState(props.inicial ?? "");
  const [anexos, setAnexos] = useState<AnexoDaConversa[]>([]);
  const [lendo, setLendo] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [escolherPasta, setEscolherPasta] = useState(false);
  const [ajustando, setAjustando] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (props.inicial !== undefined) setTexto(props.inicial);
  }, [props.inicial]);

  // "Ajustar" / "Mudar o plano": o campo ganha foco e diz o que fazer.
  const focoInicial = useRef(focarCampo);
  useEffect(() => {
    if (focarCampo === focoInicial.current) return;
    setAjustando(true);
    campo.current?.focus();
    campo.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focarCampo]);

  // O campo cresce com o texto.
  useEffect(() => {
    const c = campo.current;
    if (!c) return;
    c.style.height = "auto";
    c.style.height = `${Math.min(c.scrollHeight, 260)}px`;
  }, [texto]);

  const sessao = aberta?.sessao;
  const ia = sessao ? sessao.ia : rascunho.ia;
  const principal = useLoja((s) => baseDasIas(undefined, s.ias)?.base.provedor);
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

  const mandar = async () => {
    const t = texto.trim();
    if ((!t && !anexos.length) || enviando || lendo) return;
    setEnviando(true);
    const ok = await enviar(t || "Veja os arquivos anexados.", anexos);
    setEnviando(false);
    if (ok) {
      setTexto("");
      setAnexos([]);
      setAjustando(false);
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
    void lerArquivos(e.dataTransfer.files);
  };

  const mudarIa = (provedor: Parameters<Parameters<typeof SeletoresDeIa>[0]["aoMudar"]>[0], modelo: string) => {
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
    <div className="entrada escuro coluna" onDragOver={(e) => e.preventDefault()} onDrop={soltar}>
      <label className="entrada-texto">
        <span className="prompt" aria-hidden="true">
          ›
        </span>
        <span className="sr">Seu pedido</span>
        <textarea
          ref={campo}
          rows={1}
          value={texto}
          autoFocus={props.autoFocus}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={tecla}
          placeholder={ajustando ? "Diga o que mudar no plano" : (props.placeholder ?? "Peça alguma coisa ou descreva uma tarefa")}
        />
      </label>
      {anexos.length || lendo ? (
        <div className="entrada-anexos">
          {anexos.map((a) => (
            <span key={a.nome} className="chip-escuro">
              {a.nome}
              <button type="button" aria-label={`Tirar ${a.nome}`} onClick={() => setAnexos(anexos.filter((x) => x !== a))}>
                <Fechar />
              </button>
            </span>
          ))}
          {lendo ? <span className="chip-escuro">lendo {lendo === 1 ? "1 arquivo" : `${lendo} arquivos`}…</span> : null}
        </div>
      ) : null}
      <div className="entrada-barra">
        <SeletoresDeIa provedor={ia?.provedor ?? "auto"} modelo={ia?.modelo ?? ""} aoMudar={mudarIa} paraCima rotulo="da conversa" vai={principal} />
        <button type="button" className="chip-botao" onClick={() => setEscolherPasta(true)} title={pasta ?? "A pasta da conversa, na pasta do hub"}>
          <Pasta /> <span>{pasta ? pastaCurta(pasta) : "pasta do hub"}</span>
        </button>
        <button type="button" className="chip-botao" aria-label="Anexar arquivos" onClick={() => arquivo.current?.click()}>
          <Clipe />
        </button>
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
        <span>↵ enviar · ⇧↵ nova linha</span>
        <button type="button" className="enviar" disabled={(!texto.trim() && !anexos.length) || enviando || lendo > 0} onClick={() => void mandar()}>
          {enviando ? "Enviando…" : "Enviar"}
        </button>
      </div>
      {escolherPasta ? <EscolherPasta inicial={pasta} aoEscolher={mudarPasta} aoFechar={() => setEscolherPasta(false)} /> : null}
    </div>
  );
}
