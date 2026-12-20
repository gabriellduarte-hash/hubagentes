/**
 * "Começa sozinha": o horário e os gatilhos de uma conversa. Os dois rodam o plano guardado dela
 * (o último agendado). Pausar para tudo sem apagar.
 */
import { descreverGatilhoDaSessao, type GatilhoDaSessao, planosDaSessao, quandoEmPalavras } from "@hubagentes/nucleo";
import { useEffect, useState } from "react";
import { useLoja } from "../loja";
import { Desenho } from "./icones";

type Tipo = GatilhoDaSessao["tipo"];

export function ComecaSozinha(props: { aoFechar: () => void }) {
  const aberta = useLoja((s) => s.aberta);
  const sessoes = useLoja((s) => s.sessoes);
  const loja = useLoja.getState;
  const [tipo, setTipo] = useState<Tipo>("arquivo");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  /** D124: a chave do webhook, mostrada uma vez (some ao fechar). */
  const [chave, setChave] = useState<{ id: string; chave: string } | undefined>();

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
  const temPlano = !!s.plano || [...planosDaSessao(aberta.eventos).values()].some((p) => p.estado === "aprovado");

  const criar = async () => {
    setErro(undefined);
    const g: GatilhoDaSessao | undefined =
      tipo === "arquivo"
        ? { tipo, pasta: a.trim(), padrao: b.trim() }
        : tipo === "commit"
          ? { tipo, repositorio: a.trim(), ramo: b.trim() }
          : tipo === "conversa"
            ? { tipo, sessao: a || outras[0]?.id || "", quando: (b || "feita") as "feita" | "falhou" | "qualquer" }
            : tipo === "email"
              ? { tipo, de: a.trim(), assunto: b.trim() }
              : tipo === "webhook"
                ? { tipo }
                : { tipo, falhas_acima_de: Number(a) || 3 };
    const antes = useLoja.getState().aviso;
    const nova = await loja().criarGatilho(g);
    const depois = useLoja.getState().aviso;
    if (depois && depois !== antes) setErro(depois);
    else {
      setA("");
      setB("");
      const criado = useLoja.getState().aberta?.gatilhos.at(-1);
      if (nova && criado) setChave({ id: criado.id, chave: nova });
    }
  };
  const trocarChave = async (id: string) => {
    const nova = await loja().novaChave(id);
    if (nova) setChave({ id, chave: nova });
  };

  return (
    <div className="veu" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && props.aoFechar()}>
      <div className="janela" role="dialog" aria-modal="true" aria-label="Começa sozinha">
        <div className="janela-cab">
          <h2>Começa sozinha</h2>
          <button type="button" className="botao-icone" aria-label="Fechar" onClick={props.aoFechar}>
            <Desenho nome="fechar" tam={16} />
          </button>
        </div>

        {!temPlano ? (
          <p className="prosa">
            Primeiro comece ou agende um plano nesta conversa: é ele que o horário e os gatilhos rodam. Para um horário, peça com ele ("toda segunda às 8h").
          </p>
        ) : (
          <>
            <div className="linha-lista">
              <div className="linha-nome">
                {s.agendamento ? quandoEmPalavras(s.agendamento) : "Sem horário"}
                <div className="linha-sub">{s.ativa ? "Ligada: roda sozinha no horário e nos gatilhos." : "Pausada: nada começa sozinho."}</div>
              </div>
              <button type="button" className="botao" onClick={() => void loja().mudar({ ativa: !s.ativa })}>
                {s.ativa ? "Pausar" : "Retomar"}
              </button>
              {s.agendamento ? (
                <button type="button" className="botao" onClick={() => void loja().desagendar()}>
                  Tirar o horário
                </button>
              ) : null}
            </div>

            <section>
              <h3>Gatilhos</h3>
              {aberta.gatilhos.length ? (
                <ul className="linhas">
                  {aberta.gatilhos.map((g) => (
                    <li key={g.id} className="linha-lista">
                        <div className="linha-nome">
                          {descreverGatilhoDaSessao(g.gatilho, nome)}
                          <div className="linha-sub">
                            {g.ativo ? "ligado" : "pausado"}
                            {g.fila?.length ? `, ${g.fila.length} na fila` : ""}
                            {g.ultimo ? <span className={g.ultimo.erro ? "erro" : undefined}>{`, ${g.ultimo.texto}`}</span> : null}
                          </div>
                          {g.gatilho.tipo === "webhook" ? <div className="linha-sub">{enderecoDoWebhook(g.id)}</div> : null}
                        </div>
                        {g.gatilho.tipo === "webhook" ? (
                          <button type="button" className="botao" onClick={() => void trocarChave(g.id)}>
                            Nova chave
                          </button>
                        ) : null}
                        <button type="button" className="botao" onClick={() => void loja().mudarGatilho(g.id, g.ativo ? "pausar" : "ativar")}>
                          {g.ativo ? "Pausar" : "Ligar"}
                        </button>
                        <button type="button" className="botao" onClick={() => void loja().mudarGatilho(g.id, "remover")}>
                          Tirar
                        </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="prosa">
                  Nenhum gatilho. O plano também pode começar quando algo acontecer:
                </p>
              )}
              <div className="formulario">
                <label className="campo">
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
                    <option value="email">chegar um e-mail</option>
                    <option value="webhook">outro programa chamar (webhook)</option>
                  </select>
                </label>
                {tipo === "arquivo" ? (
                  <>
                    <label className="campo">
                      Pasta
                      <input value={a} onChange={(e) => setA(e.target.value)} placeholder="~/Downloads" />
                    </label>
                    <label className="campo estreito">
                      Arquivos
                      <input value={b} onChange={(e) => setB(e.target.value)} placeholder="*.csv" />
                    </label>
                  </>
                ) : tipo === "commit" ? (
                  <>
                    <label className="campo">
                      Repositório (pasta)
                      <input value={a} onChange={(e) => setA(e.target.value)} placeholder="~/projetos/site" />
                    </label>
                    <label className="campo estreito">
                      Ramo
                      <input value={b} onChange={(e) => setB(e.target.value)} placeholder="main" />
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
                    <label className="campo estreito">
                      Quando ela
                      <select value={b || "feita"} onChange={(e) => setB(e.target.value)}>
                        <option value="feita">terminar</option>
                        <option value="falhou">falhar</option>
                        <option value="qualquer">terminar ou falhar</option>
                      </select>
                    </label>
                  </>
                ) : tipo === "email" ? (
                  <>
                    <label className="campo">
                      De
                      <input value={a} onChange={(e) => setA(e.target.value)} placeholder="fornecedor@empresa.com" />
                    </label>
                    <label className="campo">
                      Assunto contém
                      <input value={b} onChange={(e) => setB(e.target.value)} placeholder="pedido" />
                    </label>
                  </>
                ) : tipo === "webhook" ? (
                  <p className="prosa">O hub cria um endereço e uma chave. Só programas deste computador conseguem chamar, como um n8n ou um script.</p>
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
              {tipo === "email" ? (
                <p className="prosa fraco">
                  Pela conexão do Google em Ferramentas, só lendo. O texto do e-mail chega à IA como texto de fora, e o "Permitir tudo nesta conversa" não vale nessas execuções.
                </p>
              ) : null}
              {chave ? <ChaveNova id={chave.id} chave={chave.chave} aoFechar={() => setChave(undefined)} /> : null}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

/** O endereço do webhook de um gatilho, neste hub. */
const enderecoDoWebhook = (id: string) => `${window.location.origin}/api/gatilhos/${encodeURIComponent(id)}/chamar`;

/** D124: a chave nova do webhook, uma vez só, com um exemplo de chamada. */
function ChaveNova(props: { id: string; chave: string; aoFechar: () => void }) {
  const exemplo = [`curl -X POST ${enderecoDoWebhook(props.id)} \\`, `  -H "Authorization: Bearer ${props.chave}" \\`, `  -H "Content-Type: application/json" \\`, `  -d '{"texto": "o que a tarefa deve receber"}'`].join("\n");
  const copiar = (texto: string, aviso: string) => {
    void navigator.clipboard?.writeText(texto).catch(() => undefined);
    useLoja.getState().avisar(aviso);
  };
  return (
    <div className="chave-nova" role="status">
      <strong>Copie a chave agora: ela não aparece de novo.</strong>
      <pre>{exemplo}</pre>
      <div className="acoes">
        <button type="button" className="botao" onClick={() => copiar(props.chave, "A chave foi copiada.")}>
          Copiar a chave
        </button>
        <button type="button" className="botao" onClick={() => copiar(exemplo, "O exemplo foi copiado.")}>
          Copiar o exemplo
        </button>
        <button type="button" className="botao" onClick={props.aoFechar}>
          Pronto
        </button>
      </div>
    </div>
  );
}
