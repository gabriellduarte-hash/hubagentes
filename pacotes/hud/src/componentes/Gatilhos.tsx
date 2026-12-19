/**
 * "Começa sozinha": o horário e os gatilhos de uma conversa. Os dois rodam o plano guardado dela
 * (o último agendado). Pausar para tudo sem apagar.
 */
import { descreverGatilhoDaSessao, type GatilhoDaSessao, quandoEmPalavras } from "@hubagentes/nucleo";
import { useEffect, useState } from "react";
import { useLoja } from "../loja";
import { Fechar } from "./icones";

type Tipo = GatilhoDaSessao["tipo"];

export function ComecaSozinha(props: { aoFechar: () => void }) {
  const aberta = useLoja((s) => s.aberta);
  const sessoes = useLoja((s) => s.sessoes);
  const loja = useLoja.getState;
  const [tipo, setTipo] = useState<Tipo>("arquivo");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [erro, setErro] = useState<string | undefined>();

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.aoFechar();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [props.aoFechar]);

  if (!aberta) return null;
  const s = aberta.sessao;
  const nome = (id: string) => sessoes.find((x) => x.id === id)?.titulo ?? id;
  const outras = sessoes.filter((x) => x.id !== s.id);

  const criar = async () => {
    setErro(undefined);
    const g: GatilhoDaSessao | undefined =
      tipo === "arquivo"
        ? { tipo, pasta: a.trim(), padrao: b.trim() }
        : tipo === "commit"
          ? { tipo, repositorio: a.trim(), ramo: b.trim() }
          : tipo === "conversa"
            ? { tipo, sessao: a || outras[0]?.id || "", quando: (b || "feita") as "feita" | "falhou" | "qualquer" }
            : { tipo, falhas_acima_de: Number(a) || 3 };
    const antes = useLoja.getState().aviso;
    await loja().criarGatilho(g);
    const depois = useLoja.getState().aviso;
    if (depois && depois !== antes) setErro(depois);
    else {
      setA("");
      setB("");
    }
  };

  return (
    <div className="veu" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && props.aoFechar()}>
      <div className="janela" role="dialog" aria-modal="true" aria-label="Começa sozinha">
        <div className="janela-cab">
          <h2>Começa sozinha</h2>
          <button type="button" className="botao-icone" aria-label="Fechar" onClick={props.aoFechar}>
            <Fechar />
          </button>
        </div>

        {!s.plano ? (
          <p className="nota-conversa" style={{ margin: 0 }}>
            Primeiro agende um plano nesta conversa (peça com o horário, como "toda segunda às 8h", e clique em Agendar). O horário e os gatilhos rodam esse plano.
          </p>
        ) : (
          <>
            <div className="lista-linha">
              <div className="nome">
                <strong>{s.agendamento ? quandoEmPalavras(s.agendamento) : "Sem horário"}</strong>
                <span>{s.ativa ? "Ligada: roda sozinha no horário e nos gatilhos." : "Pausada: nada começa sozinho."}</span>
              </div>
              <button type="button" className="botao pequeno" onClick={() => void loja().mudar({ ativa: !s.ativa })}>
                {s.ativa ? "Pausar" : "Retomar"}
              </button>
              {s.agendamento ? (
                <button type="button" className="botao pequeno" onClick={() => void loja().desagendar()}>
                  Tirar o horário
                </button>
              ) : null}
            </div>

            <div className="secao">
              <h2 style={{ fontSize: 15 }}>Gatilhos</h2>
              {aberta.gatilhos.length ? (
                <ul className="lista-simples">
                  {aberta.gatilhos.map((g) => (
                    <li key={g.id}>
                      <div className="lista-linha">
                        <div className="nome">
                          <strong style={{ fontSize: 13.5, fontWeight: 500 }}>{descreverGatilhoDaSessao(g.gatilho, nome)}</strong>
                          <span>
                            {g.ativo ? "ligado" : "pausado"}
                            {g.ultimo ? ` · ${g.ultimo.texto}` : ""}
                          </span>
                        </div>
                        <button type="button" className="botao pequeno" onClick={() => void loja().mudarGatilho(g.id, g.ativo ? "pausar" : "ativar")}>
                          {g.ativo ? "Pausar" : "Ligar"}
                        </button>
                        <button type="button" className="botao pequeno" onClick={() => void loja().mudarGatilho(g.id, "remover")}>
                          Tirar
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="nota-conversa" style={{ margin: 0 }}>
                  Nenhum gatilho. O plano também pode começar quando algo acontecer:
                </p>
              )}
              <div className="linha-form">
                <label className="campo" style={{ flex: "0 0 auto" }}>
                  Quando
                  <select
                    value={tipo}
                    onChange={(e) => {
                      setTipo(e.target.value as Tipo);
                      setA("");
                      setB("");
                    }}
                  >
                    <option value="arquivo">chegar um arquivo numa pasta</option>
                    <option value="commit">houver um commit num repositório</option>
                    <option value="conversa">outra conversa terminar</option>
                    <option value="limite">as IAs falharem muito</option>
                  </select>
                </label>
                {tipo === "arquivo" ? (
                  <>
                    <label className="campo">
                      Pasta
                      <input className="mono" value={a} onChange={(e) => setA(e.target.value)} placeholder="~/Downloads" />
                    </label>
                    <label className="campo" style={{ flex: "0 1 140px" }}>
                      Arquivos
                      <input className="mono" value={b} onChange={(e) => setB(e.target.value)} placeholder="*.csv" />
                    </label>
                  </>
                ) : tipo === "commit" ? (
                  <>
                    <label className="campo">
                      Repositório (pasta)
                      <input className="mono" value={a} onChange={(e) => setA(e.target.value)} placeholder="~/projetos/site" />
                    </label>
                    <label className="campo" style={{ flex: "0 1 140px" }}>
                      Ramo
                      <input className="mono" value={b} onChange={(e) => setB(e.target.value)} placeholder="main" />
                    </label>
                  </>
                ) : tipo === "conversa" ? (
                  <>
                    <label className="campo">
                      Conversa
                      <select value={a || outras[0]?.id || ""} onChange={(e) => setA(e.target.value)}>
                        {outras.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.titulo}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="campo" style={{ flex: "0 1 150px" }}>
                      Quando ela
                      <select value={b || "feita"} onChange={(e) => setB(e.target.value)}>
                        <option value="feita">terminar</option>
                        <option value="falhou">falhar</option>
                        <option value="qualquer">terminar ou falhar</option>
                      </select>
                    </label>
                  </>
                ) : (
                  <label className="campo">
                    Mais de quantas falhas em 24 horas
                    <input type="number" min={1} value={a} onChange={(e) => setA(e.target.value)} placeholder="3" />
                  </label>
                )}
                <button type="button" className="botao-p" onClick={() => void criar()}>
                  Adicionar
                </button>
              </div>
              {erro ? <div className="erro-texto">{erro}</div> : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
