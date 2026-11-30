/**
 * Conectar a conta da Tavily (D44): os três passos, o campo da chave e o teste. Fica em
 * Ferramentas > Busca na web e no primeiro uso. A chave vai para o cofre do sistema, pelo hub.
 */
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";

export function ConectarTavily({ aoConectar }: { aoConectar?: () => void }) {
  const [chave, setChave] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function conectar() {
    setOcupado(true);
    setErro(null);
    try {
      const r = await fetch("/api/busca/conectar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chave: chave.trim() }) });
      const dados = (await r.json().catch(() => ({}))) as { erro?: string };
      if (!r.ok) throw new Error(r.status === 404 && !dados.erro ? "Este hub é de uma versão anterior: reinicie o hub." : (dados.erro ?? "O hub recusou."));
      setChave("");
      aoConectar?.();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu certo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="conectar-tavily">
      <p className="dica">
        A Tavily é um serviço de busca feito para agentes: os resultados chegam com o trecho que importa (preços, datas, números), e a sua conta
        grátis dá 1.000 buscas por mês, sem cartão.
      </p>
      <ol className="ia-passos">
        <li>Abra a Tavily e crie a conta (Google, GitHub ou e-mail).</li>
        <li>No painel, copie a API key (começa com tvly-).</li>
        <li>Cole aqui e conecte: o hub faz uma busca de teste.</li>
      </ol>
      <a className="botao ia-abrir" href="https://app.tavily.com" target="_blank" rel="noreferrer">
        Abrir a Tavily <ArrowUpRight size={14} />
      </a>
      <form
        className="nova-pasta"
        onSubmit={(e) => {
          e.preventDefault();
          void conectar();
        }}
      >
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="Cole a chave (tvly-…)"
          value={chave}
          onChange={(e) => setChave(e.target.value)}
          aria-label="Chave da Tavily"
        />
        <button type="submit" className="botao botao-primario" disabled={ocupado || !chave.trim()}>
          {ocupado ? "Testando…" : "Conectar e testar"}
        </button>
      </form>
      {erro && <p className="dica dica-aviso">{erro}</p>}
    </div>
  );
}
