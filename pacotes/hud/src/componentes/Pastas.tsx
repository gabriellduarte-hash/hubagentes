/**
 * A pasta de trabalho da conversa: lá dentro a IA é livre (criar, editar, rodar comandos); fora
 * dela, o hub pergunta antes. Sem escolher, o hub usa uma pasta da conversa na pasta do hub.
 */
import { useCallback, useEffect, useState } from "react";
import { mensagemDe, pedir } from "../api";
import type { PastasDoHub } from "../tipos";
import { Fechar, Pasta } from "./icones";

export function EscolherPasta(props: { inicial?: string | undefined; aoEscolher: (caminho: string | null) => void; aoFechar: () => void }) {
  const [dados, setDados] = useState<PastasDoHub | null>(null);
  const [erro, setErro] = useState<string | undefined>();
  const [nova, setNova] = useState("");

  const abrir = useCallback(async (caminho?: string) => {
    try {
      setDados(await pedir<PastasDoHub>(`/api/pastas${caminho ? `?caminho=${encodeURIComponent(caminho)}` : ""}`));
      setErro(undefined);
    } catch (e) {
      setErro(mensagemDe(e));
    }
  }, []);

  useEffect(() => {
    void abrir(props.inicial);
  }, [abrir, props.inicial]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.aoFechar();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [props.aoFechar]);

  const criar = async () => {
    if (!dados || !nova.trim()) return;
    try {
      const { caminho } = await pedir<{ caminho: string }>("/api/pastas/criar", { pai: dados.caminho, nome: nova.trim() });
      setNova("");
      await abrir(caminho);
    } catch (e) {
      setErro(mensagemDe(e));
    }
  };

  return (
    <div className="veu" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && props.aoFechar()}>
      <div className="janela" role="dialog" aria-modal="true" aria-label="Pasta de trabalho">
        <div className="janela-cab">
          <h2>Pasta de trabalho</h2>
          <button type="button" className="botao-icone" aria-label="Fechar" onClick={props.aoFechar}>
            <Fechar />
          </button>
        </div>
        <p className="nota-conversa" style={{ margin: 0 }}>
          A IA trabalha à vontade dentro desta pasta. Para mexer fora dela ou enviar algo, o hub pergunta antes.
        </p>
        {dados ? (
          <>
            <div className="atalhos">
              {dados.atalhos.map((a) => (
                <button key={a.caminho} type="button" onClick={() => void abrir(a.caminho)}>
                  {a.nome}
                </button>
              ))}
            </div>
            <div className="caminho-atual">{dados.curto}</div>
            <ul className="pastas" aria-label="Pastas">
              {dados.pai ? (
                <li>
                  <button type="button" onClick={() => void abrir(dados.pai ?? undefined)}>
                    ↑ Voltar
                  </button>
                </li>
              ) : null}
              {dados.pastas.map((p) => (
                <li key={p.caminho}>
                  <button type="button" onClick={() => void abrir(p.caminho)}>
                    <Pasta /> {p.nome}
                  </button>
                </li>
              ))}
              {dados.pastas.length === 0 ? <li className="vazio-lateral">Nenhuma pasta aqui dentro.</li> : null}
            </ul>
            <div className="linha-form">
              <label className="campo">
                Nova pasta aqui
                <input value={nova} onChange={(e) => setNova(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void criar()} placeholder="Nome da pasta" />
              </label>
              <button type="button" className="botao" disabled={!nova.trim()} onClick={() => void criar()}>
                Criar
              </button>
            </div>
          </>
        ) : null}
        {erro ? <div className="erro-texto">{erro}</div> : null}
        <div className="acoes">
          <button type="button" className="botao" onClick={() => props.aoEscolher(null)}>
            Usar a pasta do hub
          </button>
          <span className="mola" />
          <button type="button" className="botao-p" disabled={!dados} onClick={() => dados && props.aoEscolher(dados.caminho)}>
            Usar esta pasta
          </button>
        </div>
      </div>
    </div>
  );
}

/** O fim de um caminho, para o botão ("Documentos/Vendas"). */
export function pastaCurta(caminho: string): string {
  const partes = caminho.split(/[\\/]/).filter(Boolean);
  return partes.slice(-2).join("/") || caminho;
}
