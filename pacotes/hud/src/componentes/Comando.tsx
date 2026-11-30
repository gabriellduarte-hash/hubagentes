/** Um comando para o terminal, com "copiar" (passos que a pessoa faz uma vez). */
import { Check, Copy } from "lucide-react";
import { useState } from "react";

export function Comando({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="comando">
      <span className="rotulo-mono">Terminal</span>
      <code>{texto}</code>
      <button
        type="button"
        className="botao botao-icone botao-fantasma botao-p"
        aria-label="Copiar o comando"
        title="Copiar"
        onClick={() => {
          void navigator.clipboard?.writeText(texto).then(() => {
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1500);
          });
        }}
      >
        {copiado ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </div>
  );
}
