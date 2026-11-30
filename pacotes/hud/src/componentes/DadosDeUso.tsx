/**
 * Dados de uso (D48): ligar ou desligar, e ver o que é enviado. Só aparece quando este build tem
 * um destino configurado; sem ele, a coleta não existe. Também a pergunta do primeiro uso.
 */
import { useEffect, useState } from "react";

export interface EstadoDadosDeUso {
  ativa: boolean;
  ligada?: boolean;
  perguntado?: boolean;
  id?: string;
  eventos?: { em: string; evento: string; dados: Record<string, string | number | boolean>; enviado: boolean }[];
}

async function chamar(caminho = "", corpo?: unknown): Promise<EstadoDadosDeUso> {
  const r = await fetch(`/api/telemetria${caminho}`, corpo === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  return r.ok ? ((await r.json()) as EstadoDadosDeUso) : { ativa: false };
}

/** Registra um passo do primeiro uso (o hub só guarda se a pessoa aceitou). */
export const registrarPrimeiroUso = (passo: "ia" | "tavily" | "email", resultado: "conectado" | "pulado") =>
  void fetch("/api/telemetria/evento", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ evento: "primeiro_uso", dados: { passo, resultado } }) }).catch(
    () => undefined,
  );

export function useDadosDeUso() {
  const [estado, setEstado] = useState<EstadoDadosDeUso | null>(null);
  useEffect(() => {
    void chamar().then(setEstado).catch(() => setEstado({ ativa: false }));
  }, []);
  return {
    estado,
    mudar: async (m: { ligada?: boolean; perguntado?: boolean }) => setEstado(await chamar("", m)),
    novoId: async () => setEstado(await chamar("/novo-id", {})),
  };
}

/** A pergunta do primeiro uso: uma vez, sem marcar nada por padrão. */
export function PerguntaDadosDeUso() {
  const { estado, mudar } = useDadosDeUso();
  if (!estado?.ativa || estado.perguntado) return null;
  return (
    <div className="dados-de-uso-pergunta">
      <p>
        Quer ajudar a melhorar o hubagentes? O app envia contagens anônimas (quantas execuções, que tipo de IA, quais passos você pulou), nunca
        os seus pedidos, arquivos ou e-mails. Dá para ver tudo e desligar em Ferramentas.
      </p>
      <div className="linha-botoes">
        <button type="button" className="botao botao-p" onClick={() => void mudar({ ligada: true, perguntado: true })}>
          Sim, enviar dados de uso
        </button>
        <button type="button" className="botao botao-fantasma botao-p" onClick={() => void mudar({ ligada: false, perguntado: true })}>
          Agora não
        </button>
      </div>
    </div>
  );
}

/** O cartão em Ferramentas: ligar, desligar e ver o que é enviado. */
export function CartaoDadosDeUso() {
  const { estado, mudar, novoId } = useDadosDeUso();
  if (!estado?.ativa) return null;
  const eventos = estado.eventos ?? [];
  return (
    <details className="cartao ferramentas-pastas recolhivel" aria-label="Dados de uso">
      <summary className="cartao-topo">
        <h2>Dados de uso (opcional)</h2>
        <span className={estado.ligada ? "pilula pilula-ok" : "pilula"}>{estado.ligada ? "Ligado" : "Desligado"}</span>
      </summary>
      <p className="dica">
        Para melhorar o hubagentes: contagens e categorias, com um código aleatório desta instalação. Nunca os seus pedidos, arquivos, nomes,
        e-mails, resultados, chaves ou caminhos. Desligar apaga o que ainda não foi enviado.
      </p>
      <div className="linha-botoes">
        <button type="button" className={estado.ligada ? "botao botao-p" : "botao botao-primario botao-p"} onClick={() => void mudar({ ligada: !estado.ligada, perguntado: true })}>
          {estado.ligada ? "Desligar" : "Ligar"}
        </button>
        <button type="button" className="botao botao-fantasma botao-p" onClick={() => void novoId()}>
          Trocar o código desta instalação
        </button>
      </div>
      <h3 className="secao-titulo">O que é enviado</h3>
      {eventos.length ? (
        <ul className="dados-de-uso-lista">
          {eventos.map((e) => (
            <li key={`${e.em}-${e.evento}`}>
              <code>{e.evento}</code> {Object.entries(e.dados).map(([k, v]) => `${k}: ${String(v)}`).join(", ")}
              <small>{e.enviado ? "enviado" : "na fila"}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dica">{estado.ligada ? "Nada ainda." : "Desligado: nada é registrado."}</p>
      )}
    </details>
  );
}
