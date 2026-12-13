/**
 * Mostra o texto que a IA vai receber, separado por camada e com a cor de cada uma.
 * É a parte "mágica" que o usuário leigo não precisa escrever: aqui ele vê como foi montada.
 */
import type { Camada, TextoMontado } from "@hubagentes/nucleo";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useLoja } from "../estado/loja";

export const ROTULO_CAMADA: Record<Camada, string> = {
  receita: "Tipo de trabalho",
  empresa: "Empresa",
  preferencias: "Preferências",
  limites: "Limites",
  tarefa: "Tarefa",
};

export function LegendaCamadas() {
  return (
    <div className="legenda" aria-label="Camadas das instruções">
      {(Object.keys(ROTULO_CAMADA) as Camada[]).map((c) => (
        <span key={c} className="legenda-item" data-camada={c}>
          {ROTULO_CAMADA[c]}
        </span>
      ))}
    </div>
  );
}

export function PreviaInstrucoes({ partes }: { partes: { titulo: string; texto: TextoMontado }[] }) {
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    const texto = partes.map((p) => p.texto.texto).join("\n\n---\n\n");
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      useLoja.getState().avisar("O navegador não deixou copiar.", "erro");
    }
  }

  return (
    <div className="previa">
      <div className="previa-topo">
        <LegendaCamadas />
        <button type="button" className="botao" onClick={copiar} title="Copiar para colar em qualquer IA">
          {copiado ? <Check size={14} /> : <Copy size={14} />}
          {copiado ? "Copiado" : "Copiar"}
        </button>
      </div>
      {partes.map((parte) => (
        <section key={parte.titulo} className="previa-parte">
          <h4>{parte.titulo}</h4>
          {parte.texto.secoes.map((secao, i) => (
            <div key={i} className="camada" data-camada={secao.camada}>
              <div className="camada-topo">
                <span className="camada-tag">{ROTULO_CAMADA[secao.camada]}</span>
                <strong>{secao.titulo}</strong>
              </div>
              <div className="camada-corpo">{secao.linhas.join("\n")}</div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
