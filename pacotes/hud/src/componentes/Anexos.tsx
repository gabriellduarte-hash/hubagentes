/**
 * Anexar arquivos: o botão, a área para soltar e a lista do que foi anexado. Usado no
 * pedido direto da página inicial e no campo da conversa.
 */
import { FileText, LoaderCircle, Paperclip, X } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { ACEITOS, type Anexo, lerArquivoNoNavegador } from "../arquivos/ler";
import { useLoja } from "../estado/loja";
import { useMotores } from "../motores/conexoes";

/**
 * Com o hub ligado, o original também vai para ele (D35): assim o agente anexa o arquivo num
 * e-mail ou consulta a planilha sem procurar nas pastas. Hub antigo ou falha: segue só o texto.
 */
async function guardarOriginal(arquivo: File): Promise<Anexo["original"]> {
  if (useMotores.getState().modo !== "hub") return undefined;
  try {
    const r = await fetch("/api/anexos", {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "X-Nome": encodeURIComponent(arquivo.name) },
      body: arquivo,
    });
    if (!r.ok) return undefined;
    const { id, tamanho } = (await r.json()) as { id?: string; tamanho?: number };
    return typeof id === "string" && typeof tamanho === "number" ? { id, tamanho } : undefined;
  } catch {
    return undefined;
  }
}

export function useAnexos(inicial: Anexo[] = []) {
  const [anexos, setAnexos] = useState<Anexo[]>(inicial);
  const [lendo, setLendo] = useState(0);
  const [arrastando, setArrastando] = useState(false);

  async function adicionar(arquivos: Iterable<File>) {
    for (const arquivo of arquivos) {
      setLendo((n) => n + 1);
      try {
        const anexo = await lerArquivoNoNavegador(arquivo);
        if (anexo.aviso) useLoja.getState().avisar(anexo.aviso, anexo.texto ? "ok" : "erro");
        if (anexo.texto) {
          const original = await guardarOriginal(arquivo);
          setAnexos((atuais) => [...atuais, original ? { ...anexo, original } : anexo]);
        }
      } catch (erro) {
        useLoja.getState().avisar(erro instanceof Error ? erro.message : `Não deu para ler "${arquivo.name}".`, "erro");
      } finally {
        setLendo((n) => n - 1);
      }
    }
  }

  /** Para pôr numa área que aceita arquivos soltos. */
  const soltar = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setArrastando(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!(e.currentTarget as Node).contains(e.relatedTarget as Node | null)) setArrastando(false);
    },
    onDrop: (e: DragEvent) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      setArrastando(false);
      void adicionar(e.dataTransfer.files);
    },
  };

  return {
    anexos,
    lendo: lendo > 0,
    arrastando,
    soltar,
    adicionar,
    definir: setAnexos,
    remover: (i: number) => setAnexos((atuais) => atuais.filter((_, j) => j !== i)),
    limpar: () => setAnexos([]),
    /** Etapa 48: os arquivos de uma pergunta voltam para o campo ("Fazer como tarefa"). */
    trocar: (lista: readonly Anexo[]) => setAnexos([...lista]),
  };
}

export function BotaoAnexar(props: { aoEscolher: (arquivos: FileList) => void; rotulo?: string }) {
  const entrada = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={props.rotulo === "" ? "botao botao-icone botao-fantasma botao-p" : "botao botao-fantasma botao-p"}
        onClick={() => entrada.current?.click()}
        title="Anexar arquivo"
        aria-label="Anexar arquivo"
      >
        <Paperclip size={14} /> {props.rotulo === "" ? null : (props.rotulo ?? "Anexar")}
      </button>
      <input
        ref={entrada}
        type="file"
        multiple
        hidden
        accept={ACEITOS}
        onChange={(e) => {
          if (e.target.files?.length) props.aoEscolher(e.target.files);
          e.target.value = "";
        }}
      />
    </>
  );
}

export function ListaAnexos(props: { anexos: readonly Anexo[]; lendo: boolean; remover: (i: number) => void }) {
  if (!props.anexos.length && !props.lendo) return null;
  return (
    <ul className="anexos" aria-label="Arquivos anexados">
      {props.anexos.map((a, i) => (
        <li key={`${a.nome}-${i}`} className="anexo" title={`${a.texto.length.toLocaleString("pt-BR")} caracteres`}>
          <FileText size={13} />
          <span>{a.nome}</span>
          <button type="button" aria-label={`Tirar ${a.nome}`} onClick={() => props.remover(i)}>
            <X size={12} />
          </button>
        </li>
      ))}
      {props.lendo && (
        <li className="anexo anexo-lendo">
          <LoaderCircle size={13} className="girando" /> lendo arquivo…
        </li>
      )}
    </ul>
  );
}
