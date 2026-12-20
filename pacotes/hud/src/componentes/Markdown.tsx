/**
 * O Markdown de uma resposta ou entrega, no estilo do painel (o núcleo escapa o HTML). D115: os
 * arquivos da conversa, citados em qualquer texto, abrem com um clique no programa do computador.
 */
import { type ArquivosConhecidos, markdownParaHtml, separarArquivos } from "@hubagentes/nucleo";
import { createContext, type MouseEvent, type ReactNode, useContext, useMemo } from "react";
import { useLoja } from "../loja";

const NENHUM: ArquivosConhecidos = new Map();
/** Os arquivos da conversa aberta, pelo nome (arquivosDaConversa, em transcricao.ts). */
export const ArquivosDaConversa = createContext<ArquivosConhecidos>(NENHUM);

export function Markdown(props: { texto: string; className?: string }) {
  const arquivos = useContext(ArquivosDaConversa);
  const html = useMemo(() => markdownParaHtml(props.texto, { email: false, arquivos }), [props.texto, arquivos]);
  const clicar = (e: MouseEvent<HTMLDivElement>) => {
    const arquivo = (e.target as HTMLElement).closest<HTMLElement>("[data-arquivo]")?.dataset.arquivo;
    if (arquivo) void useLoja.getState().abrirArquivo(arquivo);
  };
  // biome-ignore lint/security/noDangerouslySetInnerHtml: o núcleo escapa o texto e só deixa links http/mailto
  return <div className={`md${props.className ? ` ${props.className}` : ""}`} onClick={clicar} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Um arquivo que abre com um clique. */
export function Arquivo(props: { caminho: string; children?: ReactNode }) {
  return (
    <button type="button" className="link-arquivo" title={`Abrir ${props.caminho}`} onClick={() => void useLoja.getState().abrirArquivo(props.caminho)}>
      {props.children ?? props.caminho}
    </button>
  );
}

/** Uma frase simples, com os arquivos da conversa clicáveis. */
export function ComArquivos(props: { texto: string }) {
  const arquivos = useContext(ArquivosDaConversa);
  const partes = useMemo(() => separarArquivos(props.texto, arquivos), [props.texto, arquivos]);
  return partes.map((p, i) =>
    p.arquivo ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: os pedaços de uma frase fixa
      <Arquivo key={i} caminho={p.arquivo}>
        {p.texto}
      </Arquivo>
    ) : (
      p.texto
    ),
  );
}
