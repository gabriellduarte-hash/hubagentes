/**
 * Etapa 20 (D54, D62): as conexões numa página só. Cada uma mostra o estado, as permissões que o
 * serviço deu, as ferramentas e as tarefas que a usam, o diagnóstico (com o motivo e o que fazer),
 * o teste de saúde e desconectar. Abaixo, o registro das ferramentas (a categoria de cada uma) e
 * a auditoria das chamadas, com filtro.
 *
 * Configurar (colar uma chave, entrar com o Google, autorizar uma pasta) continua em Ferramentas.
 */
import { Activity, ArrowUpRight, CircleCheck, Plug, RefreshCw, TriangleAlert, Unplug } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { useLoja } from "../estado/loja";
import { cx } from "./util";

type Estado = "conectada" | "desconectada" | "falta_permissao_servico" | "sem_permissao_hub" | "precisa_aprovar";

interface Conexao {
  id: string;
  nome: string;
  tipo: "email" | "busca" | "github" | "mcp" | "pastas" | "google";
  conectada: boolean;
  conta?: string;
  permissoes: string[];
  ferramentas: string[];
  /** As tarefas que usam (D82: sem agentes). */
  tarefas: string[];
  diagnostico: { estado: Estado; motivo: string; fazer: string; onde?: string };
}

interface Ferramenta {
  id: string;
  nome: string;
  categoria: "leitura" | "escrita" | "envio" | "destrutiva";
  tarefas: string[];
  origem: string;
}

interface Linha {
  em: string;
  tarefa_id: string;
  tarefa: string;
  /** A parte que usou (o título dela). */
  parte: string;
  ferramenta: string;
  categoria: Ferramenta["categoria"];
  texto: string;
  ok: boolean;
  permissao?: "permitida" | "negada" | "antes";
}

const ESTADO: Record<Estado, { rotulo: string; classe: string }> = {
  conectada: { rotulo: "conectada", classe: "pilula-ok" },
  desconectada: { rotulo: "desconectada", classe: "" },
  falta_permissao_servico: { rotulo: "falta permissão do serviço", classe: "pilula-aviso" },
  sem_permissao_hub: { rotulo: "sem permissão no hub", classe: "pilula-aviso" },
  precisa_aprovar: { rotulo: "precisa aprovar", classe: "pilula-aviso" },
};

const CATEGORIA: Record<Ferramenta["categoria"], string> = { leitura: "leitura", escrita: "escrita", envio: "envio externo", destrutiva: "pode apagar" };

/** Desconectar pela rota de sempre de cada uma: a chave sai do cofre e todas as tarefas perdem o acesso. */
async function desconectar(c: Conexao): Promise<void> {
  const rota =
    c.tipo === "google" ? ["/api/google/desconectar", {}] : c.tipo === "email" ? ["/api/email/desconectar", {}] : c.tipo === "github" ? ["/api/github/desconectar", {}] : c.tipo === "busca" ? ["/api/busca/desconectar", {}] : c.tipo === "mcp" ? ["/api/mcp/remover", { nome: c.nome }] : undefined;
  if (!rota) return;
  const r = await fetch(rota[0] as string, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rota[1]) });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? "Não deu para desconectar.");
}

function CartaoConexao({ c, aoMudar }: { c: Conexao; aoMudar: () => void }) {
  const [teste, setTeste] = useState<{ ok: boolean; detalhe: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const acoes = useLoja.getState;
  const estado = ESTADO[c.diagnostico.estado];

  async function testar() {
    setOcupado(true);
    try {
      const r = await fetch(`/api/conexoes/${encodeURIComponent(c.id)}/testar`, { method: "POST" });
      setTeste((await r.json()) as { ok: boolean; detalhe: string });
      aoMudar();
    } catch {
      setTeste({ ok: false, detalhe: "O hub não respondeu." });
    } finally {
      setOcupado(false);
    }
  }

  async function cortar() {
    const extra = c.tipo === "busca" ? " A busca volta a ser sem conta." : "";
    if (!window.confirm(`Desconectar ${c.nome}? Todas as tarefas perdem o acesso.${extra}`)) return;
    setOcupado(true);
    try {
      await desconectar(c);
      acoes().avisar(`${c.nome} desconectada.`);
      aoMudar();
    } catch (falha) {
      acoes().avisar(falha instanceof Error ? falha.message : String(falha), "erro");
    } finally {
      setOcupado(false);
    }
  }

  const podeCortar = c.conectada && c.tipo !== "pastas" && (c.tipo !== "busca" || c.conta?.startsWith("Tavily, com"));
  return (
    <li className="cartao conexao-cartao">
      <div className="operacao-topo">
        <div>
          <strong>{c.nome}</strong>
          {c.conta && <small>{c.conta}</small>}
        </div>
        <span className={cx("pilula", estado.classe)}>{estado.rotulo}</span>
      </div>
      <p className={cx("conexao-diagnostico", c.diagnostico.estado !== "conectada" && "atencao")}>
        {c.diagnostico.estado === "conectada" ? <CircleCheck size={14} /> : <TriangleAlert size={14} />}
        <span>
          {c.diagnostico.motivo}
          {c.diagnostico.fazer && <> {c.diagnostico.fazer}</>}{" "}
          {c.diagnostico.onde === "ferramentas" && (
            <button type="button" className="link" onClick={() => acoes().navegar({ pagina: "ferramentas" })}>
              Abrir Ferramentas
            </button>
          )}
        </span>
      </p>
      <dl className="operacao-regras">
        {c.permissoes.length > 0 && (
          <div>
            <dt>Permissões</dt>
            <dd>{c.permissoes.join(" · ")}</dd>
          </div>
        )}
        <div>
          <dt>Ferramentas</dt>
          <dd>{c.ferramentas.length ? c.ferramentas.join(", ") : "nenhuma"}</dd>
        </div>
        <div>
          <dt>Tarefas que usam</dt>
          <dd>{c.tarefas.length ? c.tarefas.join(", ") : "nenhuma ainda"}</dd>
        </div>
      </dl>
      {teste && (
        <p className={cx("conexao-teste", teste.ok ? "ok" : "falhou")} role="status">
          {teste.ok ? <CircleCheck size={13} /> : <TriangleAlert size={13} />} {teste.detalhe}
        </p>
      )}
      <div className="acoes-balao">
        <button type="button" className="botao botao-p" disabled={ocupado || (!c.conectada && c.tipo !== "busca")} onClick={() => void testar()}>
          <Activity size={13} /> Testar
        </button>
        {podeCortar && (
          <button type="button" className="botao botao-fantasma botao-p" disabled={ocupado} onClick={() => void cortar()}>
            <Unplug size={13} /> Desconectar
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * D64: conectar o Google pelos servidores MCP oficiais, com o cliente da própria pessoa. Três
 * passos: criar o cliente na configuração rápida do Google, colar no hub e entrar.
 */
export function ConectarGoogle({ aoConectar }: { aoConectar: () => void }) {
  const [estado, setEstado] = useState<{ cliente_configurado: boolean; configuracao_rapida: string } | null>(null);
  const [id, setId] = useState("");
  const [segredo, setSegredo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [esperando, setEsperando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const campo = useId();
  const acoes = useLoja.getState;

  useEffect(() => {
    fetch("/api/google")
      .then((r) => r.json())
      .then((d: { cliente_configurado: boolean; configuracao_rapida: string }) => setEstado(d))
      .catch(() => setErro("O hub não respondeu."));
  }, []);

  async function pedir<T>(caminho: string, corpo: unknown = {}): Promise<T> {
    const r = await fetch(`/api/google${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = (await r.json().catch(() => ({}))) as T & { erro?: string };
    if (!r.ok) throw new Error(d.erro ?? "O hub não respondeu.");
    return d;
  }

  async function salvar() {
    setOcupado(true);
    setErro(null);
    try {
      setEstado(await pedir<{ cliente_configurado: boolean; configuracao_rapida: string }>("/cliente", { id, segredo }));
      setSegredo("");
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setOcupado(false);
    }
  }

  async function entrar() {
    setErro(null);
    try {
      const { url } = await pedir<{ url: string }>("/entrar");
      setEsperando(true);
      window.open(url, "_blank", "noopener");
      // Espera a volta do login: confere a cada 2 s, por até 5 minutos.
      for (let i = 0; i < 150; i++) {
        await new Promise((pronto) => setTimeout(pronto, 2000));
        const d = (await (await fetch("/api/google")).json()) as { conectado: boolean; conta?: { email: string } };
        if (d.conectado) {
          setEsperando(false);
          acoes().avisar(`Google conectado: ${d.conta?.email ?? ""}.`);
          aoConectar();
          return;
        }
      }
      setEsperando(false);
      setErro("O login não voltou. Tente Entrar com o Google de novo.");
    } catch (falha) {
      setEsperando(false);
      setErro(falha instanceof Error ? falha.message : String(falha));
    }
  }

  if (!estado) return null;
  return (
    <section className="cartao conectar-google" aria-label="Conectar o Google">
      <h2 className="cartao-titulo">
        <Plug size={15} /> Conectar o Google (Gmail, Agenda, Drive)
      </h2>
      <p className="dica">
        Pelos servidores oficiais do Google, com um cliente só seu: o Google não pede verificação, não cobra dentro das cotas e nenhum serviço intermediário vê os seus
        dados. Uns 5 minutos, uma vez.
      </p>
      <ol className="passos-google">
        <li>
          <strong>Crie o seu cliente no Google.</strong> Na página, escolha ou crie um projeto (por exemplo, hubagentes), dê um nome ao cliente, deixe marcado{" "}
          <em>Use this client for an AI-powered agent</em>, aceite a política e clique em <em>Continue</em>. Copie o <em>Client ID</em> e o <em>Client Secret</em>.
          <div>
            <button type="button" className="botao botao-p" onClick={() => window.open(estado.configuracao_rapida, "_blank", "noopener")}>
              Abrir a configuração do Google <ArrowUpRight size={13} />
            </button>
          </div>
        </li>
        <li>
          <strong>Cole os dois aqui.</strong> O segredo vai para o cofre do sistema.
          <div className="novo-projeto-campos">
            <div className="campo">
              <label htmlFor={`${campo}-id`}>Client ID</label>
              <input id={`${campo}-id`} value={id} onChange={(e) => setId(e.target.value)} placeholder="…apps.googleusercontent.com" spellCheck={false} />
            </div>
            <div className="campo">
              <label htmlFor={`${campo}-segredo`}>Client Secret</label>
              <input id={`${campo}-segredo`} type="password" value={segredo} onChange={(e) => setSegredo(e.target.value)} spellCheck={false} autoComplete="off" />
            </div>
          </div>
          <div>
            <button type="button" className="botao botao-p" disabled={ocupado || !id.trim() || !segredo.trim()} onClick={() => void salvar()}>
              {estado.cliente_configurado ? "Trocar o cliente" : "Salvar"}
            </button>
            {estado.cliente_configurado && <small className="dica"> O cliente já está salvo.</small>}
          </div>
        </li>
        <li>
          <strong>Entre com a sua conta.</strong> Na tela do Google, permita o Gmail, a Agenda e o Drive.
          <div>
            <button type="button" className="botao botao-primario botao-p" disabled={!estado.cliente_configurado || esperando} onClick={() => void entrar()}>
              {esperando ? "Esperando o login…" : "Entrar com o Google"}
            </button>
          </div>
        </li>
      </ol>
      {erro && (
        <p className="erro-linha" role="alert">
          <TriangleAlert size={14} /> {erro}
        </p>
      )}
    </section>
  );
}

function Auditoria({ ferramentas }: { ferramentas: Ferramenta[] }) {
  const [dias, setDias] = useState(7);
  const [resultado, setResultado] = useState("");
  const [ferramenta, setFerramenta] = useState("");
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const id = useId();
  const acoes = useLoja.getState;

  useEffect(() => {
    const q = new URLSearchParams({ dias: String(dias), ...(resultado ? { resultado } : {}), ...(ferramenta ? { ferramenta } : {}) });
    let vivo = true;
    fetch(`/api/auditoria?${q}`)
      .then((r) => r.json())
      .then((d: { linhas?: Linha[] }) => vivo && setLinhas(d.linhas ?? []))
      .catch(() => vivo && setLinhas([]));
    return () => {
      vivo = false;
    };
  }, [dias, resultado, ferramenta]);

  return (
    <section className="secao-projeto" aria-label="Auditoria">
      <h2 className="secao-titulo">Auditoria</h2>
      <p className="dica">Cada ferramenta que as IAs usaram, em todas as tarefas, com a resposta à permissão quando pediram.</p>
      <div className="auditoria-filtros">
        <label htmlFor={`${id}-dias`}>Período</label>
        <select id={`${id}-dias`} value={dias} onChange={(e) => setDias(Number(e.target.value))}>
          <option value={1}>hoje</option>
          <option value={7}>7 dias</option>
          <option value={30}>30 dias</option>
          <option value={90}>90 dias</option>
        </select>
        <label htmlFor={`${id}-resultado`}>Resultado</label>
        <select id={`${id}-resultado`} value={resultado} onChange={(e) => setResultado(e.target.value)}>
          <option value="">todos</option>
          <option value="ok">deu certo</option>
          <option value="falhou">falhou ou negado</option>
        </select>
        <label htmlFor={`${id}-ferramenta`}>Ferramenta</label>
        <select id={`${id}-ferramenta`} value={ferramenta} onChange={(e) => setFerramenta(e.target.value)}>
          <option value="">todas</option>
          {ferramentas.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nome}
            </option>
          ))}
        </select>
      </div>
      {linhas === null ? (
        <p className="dica">Lendo…</p>
      ) : linhas.length === 0 ? (
        <p className="dica">Nenhuma chamada com esse filtro.</p>
      ) : (
        <div className="tabela-rolavel">
          <table className="desempenho-tabela auditoria-tabela">
            <thead>
              <tr>
                <th scope="col">Quando</th>
                <th scope="col">Tarefa</th>
                <th scope="col">Parte</th>
                <th scope="col">O quê</th>
                <th scope="col">Permissão</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, i) => (
                <tr key={`${l.em}-${i}`} className={cx(!l.ok && "falhou")}>
                  <td>{new Date(l.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                  <td>
                    <button type="button" className="link" onClick={() => acoes().navegar({ pagina: "tarefa", id: l.tarefa_id, aba: "conversa" })}>
                      {l.tarefa}
                    </button>
                  </td>
                  <td>{l.parte}</td>
                  <td>
                    <span className="pilula">{CATEGORIA[l.categoria]}</span> {l.texto}
                  </td>
                  <td>{l.permissao === "permitida" ? "você permitiu" : l.permissao === "negada" ? "você negou" : l.permissao === "antes" ? "aprovado antes" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function PaginaConexoes() {
  const conexao = useLoja((s) => s.conexao);
  const [dados, setDados] = useState<{ conexoes: Conexao[]; ferramentas: Ferramenta[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const ler = useCallback(async () => {
    try {
      const r = await fetch("/api/conexoes");
      if (!r.ok) throw new Error("O hub não respondeu.");
      setDados((await r.json()) as { conexoes: Conexao[]; ferramentas: Ferramenta[] });
      setErro(null);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    }
  }, []);

  useEffect(() => {
    if (conexao !== "local") void ler();
  }, [ler, conexao]);

  return (
    <div className="pagina pagina-conexoes">
      <header className="pagina-topo">
        <div>
          <span className="sobretitulo">Contas, servidores e pastas</span>
          <h1>Conexões</h1>
          <p className="dica">O que liga o hub a outros serviços e ao seu computador: o estado de cada um, que tarefas usam, o que fazer quando algo falha, e o registro de tudo o que as IAs usaram.</p>
        </div>
        <button type="button" className="botao botao-fantasma botao-p" onClick={() => void ler()}>
          <RefreshCw size={13} /> Atualizar
        </button>
      </header>
      {conexao === "local" ? (
        <p className="cartao dica">As conexões ficam no hub: abra pelo app do HUD de Criação (ou npm run hub).</p>
      ) : (
        <div className="pilha">
          {erro && (
            <p className="erro-linha" role="alert">
              <TriangleAlert size={14} /> {erro}
            </p>
          )}
          {dados && !dados.conexoes.find((c) => c.id === "google")?.conectada && <ConectarGoogle aoConectar={() => void ler()} />}
          {dados && (
            <ul className="lista-operacoes" aria-label="Conexões">
              {dados.conexoes.map((c) => (
                <CartaoConexao key={c.id} c={c} aoMudar={() => void ler()} />
              ))}
            </ul>
          )}
          {dados && (
            <section className="secao-projeto" aria-label="Registro das ferramentas">
              <h2 className="secao-titulo">
                Ferramentas <span>{dados.ferramentas.length}</span>
              </h2>
              <p className="dica">A categoria diz o que pede a sua aprovação: leitura é livre nas pastas autorizadas; envio externo pergunta; o que pode apagar sempre pergunta.</p>
              <div className="tabela-rolavel">
                <table className="desempenho-tabela">
                  <thead>
                    <tr>
                      <th scope="col">Ferramenta</th>
                      <th scope="col">Categoria</th>
                      <th scope="col">Tarefas que usam</th>
                      <th scope="col">De onde</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.ferramentas.map((f) => (
                      <tr key={f.id}>
                        <th scope="row">
                          <Plug size={12} /> {f.nome}
                        </th>
                        <td>
                          <span className={cx("pilula", f.categoria === "destrutiva" && "pilula-aviso")}>{CATEGORIA[f.categoria]}</span>
                        </td>
                        <td>{f.tarefas.length ? f.tarefas.join(", ") : "—"}</td>
                        <td>{f.origem}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {dados && <Auditoria ferramentas={dados.ferramentas} />}
        </div>
      )}
    </div>
  );
}
