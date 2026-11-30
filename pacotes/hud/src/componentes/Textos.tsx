/** Peças de texto usadas na conversa: copiar com um clique e texto longo recolhido. */
import { Check, Copy } from "lucide-react";
import { markdownParaHtml } from "@hubagentes/nucleo";
import { useMemo, useState } from "react";
import { useLoja } from "../estado/loja";
import { cx } from "./util";

export async function copiar(texto: string, aoCopiar: () => void) {
  try {
    await navigator.clipboard.writeText(texto);
    aoCopiar();
  } catch {
    useLoja.getState().avisar("O navegador não deixou copiar.", "erro");
  }
}

export function BotaoCopiar({ texto, rotulo = "Copiar" }: { texto: string; rotulo?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="botao"
      onClick={() =>
        copiar(texto, () => {
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        })
      }
    >
      {ok ? <Check size={14} /> : <Copy size={14} />}
      {ok ? "Copiado" : rotulo}
    </button>
  );
}

/**
 * Texto comprido aparece recolhido, com "Mostrar tudo". `markdown`: as entregas dos agentes vêm
 * em Markdown e aparecem formatadas (D36); o HTML sai do núcleo já escapado.
 */
export function TextoLongo({ texto, linhas = 8, markdown = false }: { texto: string; linhas?: number; markdown?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const longo = texto.split("\n").length > linhas || texto.length > linhas * 90;
  const html = useMemo(() => (markdown ? markdownParaHtml(texto, { email: false }) : ""), [markdown, texto]);
  return (
    <div className="texto-longo">
      {markdown ? (
        <div
          className={cx("texto-corpo md", longo && !aberto && "recolhido-md")}
          style={{ "--linhas": linhas } as React.CSSProperties}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: o núcleo escapa tudo e só gera marcas conhecidas
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <div className={cx("texto-corpo", longo && !aberto && "recolhido")} style={{ "--linhas": linhas } as React.CSSProperties}>
          {texto}
        </div>
      )}
      {longo && (
        <button type="button" className="mostrar" onClick={() => setAberto(!aberto)}>
          {aberto ? "Mostrar menos" : "Mostrar tudo"}
        </button>
      )}
    </div>
  );
}
