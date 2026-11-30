/**
 * "Enviar diagnóstico" (D49): a pessoa vê o pacote técnico (sem chaves, sem os pedidos, com os
 * caminhos e e-mails apagados), baixa e, se quiser, abre um e-mail para o contato do beta com o
 * arquivo para anexar. Nada sai sozinho.
 */
import { VERSAO } from "@hubagentes/nucleo";
import { Download, Mail } from "lucide-react";
import { useState } from "react";

const CONTATO = "gabrielduarty@hotmail.com";

export function CartaoDiagnostico() {
  const [texto, setTexto] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function montar() {
    setErro(null);
    try {
      const r = await fetch("/api/diagnostico");
      if (!r.ok) throw new Error(r.status === 404 ? "Este hub é de uma versão anterior: reinicie o hub." : "O hub não respondeu.");
      setTexto(JSON.stringify(await r.json(), null, 2));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu certo.");
    }
  }

  function baixar() {
    if (!texto) return;
    const url = URL.createObjectURL(new Blob([texto], { type: "application/json" }));
    const quando = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
    Object.assign(document.createElement("a"), { href: url, download: `hubagentes-diagnostico-${quando}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const email = `mailto:${CONTATO}?subject=${encodeURIComponent(`Diagnóstico do hubagentes ${VERSAO}`)}&body=${encodeURIComponent(
    "O que aconteceu (e o que você esperava):\n\n\nPassos para repetir:\n1. \n\n(Anexe o arquivo hubagentes-diagnostico-….json que você baixou.)",
  )}`;

  return (
    <details className="cartao ferramentas-pastas recolhivel" aria-label="Diagnóstico" id="diagnostico">
      <summary className="cartao-topo">
        <h2>Diagnóstico</h2>
      </summary>
      <p className="dica">
        Para relatar um problema: um arquivo só com o técnico (versão, sistema, quais IAs e ferramentas estão conectadas, erros recentes). Sem
        chaves e sem os seus pedidos; caminhos e e-mails saem apagados. Você vê tudo antes e decide se manda.
      </p>
      <div className="linha-botoes">
        <button type="button" className="botao botao-p" onClick={() => void montar()}>
          {texto ? "Montar de novo" : "Ver o diagnóstico"}
        </button>
        {texto && (
          <>
            <button type="button" className="botao botao-primario botao-p" onClick={baixar}>
              <Download size={13} /> Baixar (.json)
            </button>
            <a className="botao botao-p" href={email}>
              <Mail size={13} /> Abrir um e-mail para o suporte
            </a>
          </>
        )}
      </div>
      {texto && <pre className="diagnostico-previa">{texto}</pre>}
      {erro && <p className="dica dica-aviso">{erro}</p>}
    </details>
  );
}
