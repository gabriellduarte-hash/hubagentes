/** O Markdown de uma resposta ou entrega, no estilo do painel (o núcleo escapa o HTML). */
import { markdownParaHtml } from "@hubagentes/nucleo";
import { useMemo } from "react";

export function Markdown(props: { texto: string; className?: string }) {
  const html = useMemo(() => markdownParaHtml(props.texto, { email: false }), [props.texto]);
  // biome-ignore lint/security/noDangerouslySetInnerHtml: o núcleo escapa o texto e só deixa links http/mailto
  return <div className={`md${props.className ? ` ${props.className}` : ""}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
