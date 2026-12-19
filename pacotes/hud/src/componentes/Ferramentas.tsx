/**
 * As conexões das ferramentas (funcionam como antes): e-mail, Google (Gmail, Agenda e Drive),
 * GitHub, busca na web e servidores MCP. As IAs usam todas; enviar algo para fora sempre pede a
 * sua confirmação.
 */
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { abrirFora, mensagemDe, pedir } from "../api";

interface EstadoEmail {
  conectada: boolean;
  conta: { tipo?: string; usuario?: string; host?: string } | null;
  google: { configurado: boolean; embutido: boolean };
}
interface EstadoGoogle {
  conectado: boolean;
  conta: { email: string } | null;
  cliente_configurado: boolean;
  configuracao_rapida: string;
  ferramentas: { id: string; nome: string; servico: string }[];
}
interface EstadoMcp {
  servidores: { nome: string; tipo: "http" | "stdio"; url?: string; comando?: string; confiavel: boolean; ferramentas: string[]; precisa_entrar: boolean; cliente_proprio?: boolean }[];
  prontos: { nome: string; titulo: string; url: string; clienteProprio: boolean }[];
  entrar?: string;
}

function useEstado<T>(rota: string): [T | null, (novo?: T) => Promise<void>] {
  const [dados, setDados] = useState<T | null>(null);
  const carregar = useCallback(
    async (novo?: T) => {
      if (novo) return setDados(novo);
      try {
        setDados(await pedir<T>(rota));
      } catch {
        setDados(null);
      }
    },
    [rota],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);
  return [dados, carregar];
}

function Linha(props: { nome: string; descricao: ReactNode; selo?: ReactNode; children?: ReactNode; abaixo?: ReactNode }) {
  return (
    <li>
      <div className="lista-linha">
        <div className="nome">
          <strong>{props.nome}</strong>
          <span>{props.descricao}</span>
        </div>
        {props.selo}
        {props.children}
      </div>
      {props.abaixo}
    </li>
  );
}

export function Ferramentas() {
  return (
    <section className="secao" aria-label="Ferramentas das IAs">
      <h2>Ferramentas das IAs</h2>
      <p>O que as IAs podem usar além da pasta da conversa. Enviar algo para fora (e-mail, mensagem, publicar) sempre pede a sua confirmação antes.</p>
      <ul className="lista-simples">
        <Email />
        <Google />
        <GitHub />
        <Busca />
        <Mcp />
      </ul>
    </section>
  );
}

function useAcao() {
  const [erro, setErro] = useState<string | undefined>();
  const [ocupado, setOcupado] = useState(false);
  const fazer = async (acao: () => Promise<void>) => {
    setErro(undefined);
    setOcupado(true);
    try {
      await acao();
    } catch (e) {
      setErro(mensagemDe(e));
    }
    setOcupado(false);
  };
  return { erro, ocupado, fazer };
}

function Email() {
  const [e, carregar] = useEstado<EstadoEmail>("/api/email");
  const [forma, setForma] = useState<"" | "smtp" | "cliente">("");
  const [campos, setCampos] = useState({ host: "", porta: "465", usuario: "", senha: "", id: "", segredo: "" });
  const { erro, ocupado, fazer } = useAcao();
  const campo = (k: keyof typeof campos, rotulo: string, tipo = "text") => (
    <label className="campo">
      {rotulo}
      <input type={tipo} value={campos[k]} onChange={(ev) => setCampos({ ...campos, [k]: ev.target.value })} />
    </label>
  );
  if (!e) return null;
  return (
    <Linha
      nome="E-mail"
      descricao={e.conectada ? `Envia como ${e.conta?.usuario ?? "a sua conta"}${e.conta?.tipo === "google" ? " (Gmail)" : ""}` : "Para a IA mandar e-mails, sempre com a sua confirmação."}
      selo={e.conectada ? <span className="selo verde">conectado</span> : null}
      abaixo={
        <>
          {forma === "smtp" ? (
            <div className="linha-form">
              {campo("host", "Servidor SMTP")}
              {campo("porta", "Porta")}
              {campo("usuario", "Usuário")}
              {campo("senha", "Senha de app", "password")}
              <button
                type="button"
                className="botao-p"
                disabled={ocupado}
                onClick={() =>
                  void fazer(async () => {
                    await carregar(await pedir<EstadoEmail>("/api/email/conectar", { host: campos.host, porta: Number(campos.porta) || 465, usuario: campos.usuario, senha: campos.senha }));
                    setForma("");
                  })
                }
              >
                Conectar
              </button>
            </div>
          ) : null}
          {forma === "cliente" ? (
            <div className="linha-form">
              {campo("id", "ID do cliente OAuth (Google Cloud)")}
              {campo("segredo", "Segredo (se houver)", "password")}
              <button
                type="button"
                className="botao-p"
                disabled={ocupado}
                onClick={() =>
                  void fazer(async () => {
                    await pedir("/api/email/google/cliente", { id: campos.id.trim(), segredo: campos.segredo.trim() });
                    await carregar();
                    setForma("");
                  })
                }
              >
                Salvar
              </button>
            </div>
          ) : null}
          {erro ? <div className="erro-texto">{erro}</div> : null}
        </>
      }
    >
      {e.conectada ? (
        <>
          <Testar id="email" />
          <button type="button" className="botao pequeno" onClick={() => void fazer(async () => carregar(await pedir<EstadoEmail>("/api/email/desconectar", {})))}>
            Desconectar
          </button>
        </>
      ) : (
        <>
          {e.google.configurado || e.google.embutido ? (
            <button type="button" className="botao-p pequeno" onClick={() => void fazer(async () => abrirFora((await pedir<{ url: string }>("/api/email/google/entrar", {})).url))}>
              Entrar com o Google
            </button>
          ) : (
            <button type="button" className="botao pequeno" onClick={() => setForma(forma === "cliente" ? "" : "cliente")}>
              Configurar o Gmail
            </button>
          )}
          <button type="button" className="botao pequeno" onClick={() => setForma(forma === "smtp" ? "" : "smtp")}>
            Outro e-mail
          </button>
        </>
      )}
    </Linha>
  );
}

function Google() {
  const [g, carregar] = useEstado<EstadoGoogle>("/api/google");
  const [cliente, setCliente] = useState({ id: "", segredo: "" });
  const [config, setConfig] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  if (!g) return null;
  return (
    <Linha
      nome="Google (Gmail, Agenda e Drive)"
      descricao={g.conectado ? `Conta ${g.conta?.email ?? ""} · ${g.ferramentas.length} ferramentas` : "Pelos servidores MCP oficiais do Google, com o seu próprio cliente OAuth."}
      selo={g.conectado ? <span className="selo verde">conectado</span> : null}
      abaixo={
        <>
          {config ? (
            <div className="linha-form">
              <label className="campo">
                ID do cliente OAuth
                <input value={cliente.id} onChange={(e) => setCliente({ ...cliente, id: e.target.value })} />
              </label>
              <label className="campo">
                Segredo
                <input type="password" value={cliente.segredo} onChange={(e) => setCliente({ ...cliente, segredo: e.target.value })} />
              </label>
              <button
                type="button"
                className="botao-p"
                disabled={ocupado}
                onClick={() =>
                  void fazer(async () => {
                    await carregar(await pedir<EstadoGoogle>("/api/google/cliente", { id: cliente.id.trim(), segredo: cliente.segredo.trim() }));
                    setConfig(false);
                  })
                }
              >
                Salvar
              </button>
              <button type="button" className="link" onClick={() => abrirFora(g.configuracao_rapida)}>
                Como criar o cliente
              </button>
            </div>
          ) : null}
          {erro ? <div className="erro-texto">{erro}</div> : null}
        </>
      }
    >
      {g.conectado ? (
        <>
          <Testar id="google" />
          <button type="button" className="botao pequeno" onClick={() => void fazer(async () => carregar(await pedir<EstadoGoogle>("/api/google/desconectar", {})))}>
            Desconectar
          </button>
        </>
      ) : g.cliente_configurado ? (
        <button type="button" className="botao-p pequeno" onClick={() => void fazer(async () => abrirFora((await pedir<{ url: string }>("/api/google/entrar", {})).url))}>
          Entrar com o Google
        </button>
      ) : (
        <button type="button" className="botao pequeno" onClick={() => setConfig(!config)}>
          Configurar
        </button>
      )}
    </Linha>
  );
}

function GitHub() {
  const [g, carregar] = useEstado<{ conectado: boolean; login: string | null }>("/api/github");
  const [token, setToken] = useState("");
  const [aberto, setAberto] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  if (!g) return null;
  return (
    <Linha
      nome="GitHub"
      descricao={g.conectado ? `Conta ${g.login ?? ""}` : "Issues, PRs e repositórios, com um token seu."}
      selo={g.conectado ? <span className="selo verde">conectado</span> : null}
      abaixo={
        <>
          {aberto && !g.conectado ? (
            <div className="linha-form">
              <label className="campo">
                Token (fine-grained)
                <input className="mono" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" />
              </label>
              <button
                type="button"
                className="botao-p"
                disabled={!token.trim() || ocupado}
                onClick={() =>
                  void fazer(async () => {
                    await carregar(await pedir("/api/github/conectar", { token: token.trim() }));
                    setToken("");
                    setAberto(false);
                  })
                }
              >
                Conectar
              </button>
              <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">
                Criar um token
              </a>
            </div>
          ) : null}
          {erro ? <div className="erro-texto">{erro}</div> : null}
        </>
      }
    >
      {g.conectado ? (
        <>
          <Testar id="github" />
          <button type="button" className="botao pequeno" onClick={() => void fazer(async () => carregar(await pedir("/api/github/desconectar", {})))}>
            Desconectar
          </button>
        </>
      ) : (
        <button type="button" className="botao pequeno" onClick={() => setAberto(!aberto)}>
          Conectar
        </button>
      )}
    </Linha>
  );
}

function Busca() {
  const [b, carregar] = useEstado<{ conectada: boolean; fonte: string }>("/api/busca");
  const [chave, setChave] = useState("");
  const [aberto, setAberto] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  if (!b) return null;
  return (
    <Linha
      nome="Busca na web"
      descricao={`Funciona sem conta. Agora: ${b.fonte}.`}
      selo={b.conectada ? <span className="selo verde">com chave</span> : null}
      abaixo={
        <>
          {aberto && !b.conectada ? (
            <div className="linha-form">
              <label className="campo">
                Chave da Tavily (opcional)
                <input className="mono" type="password" value={chave} onChange={(e) => setChave(e.target.value)} placeholder="tvly-…" />
              </label>
              <button
                type="button"
                className="botao-p"
                disabled={!chave.trim() || ocupado}
                onClick={() =>
                  void fazer(async () => {
                    await carregar(await pedir("/api/busca/conectar", { chave: chave.trim() }));
                    setChave("");
                    setAberto(false);
                  })
                }
              >
                Conectar
              </button>
            </div>
          ) : null}
          {erro ? <div className="erro-texto">{erro}</div> : null}
        </>
      }
    >
      <Testar id="busca" />
      {b.conectada ? (
        <button type="button" className="botao pequeno" onClick={() => void fazer(async () => carregar(await pedir("/api/busca/desconectar", {})))}>
          Tirar a chave
        </button>
      ) : (
        <button type="button" className="botao pequeno" onClick={() => setAberto(!aberto)}>
          Usar uma chave
        </button>
      )}
    </Linha>
  );
}

function Mcp() {
  const [m, carregar] = useEstado<EstadoMcp>("/api/mcp");
  const [novo, setNovo] = useState({ nome: "", tipo: "http" as "http" | "stdio", endereco: "" });
  const [aberto, setAberto] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  if (!m) return null;
  const depois = async (r: EstadoMcp) => {
    await carregar(r);
    if (r.entrar) abrirFora(r.entrar);
  };
  const faltam = m.prontos.filter((p) => !m.servidores.some((s) => s.nome === p.nome));
  return (
    <Linha
      nome="Servidores MCP"
      descricao={m.servidores.length ? `${m.servidores.length} cadastrado(s)` : "Notion, Slack ou qualquer servidor MCP."}
      abaixo={
        <>
          {m.servidores.map((s) => (
            <div key={s.nome} className="lista-linha" style={{ paddingLeft: 12 }}>
              <div className="nome">
                <strong style={{ fontSize: 13.5 }}>{s.nome}</strong>
                <span>{s.precisa_entrar ? "precisa entrar" : `${s.ferramentas.length} ferramentas`}</span>
              </div>
              {s.precisa_entrar ? (
                <button type="button" className="botao-p pequeno" onClick={() => void fazer(async () => depois(await pedir<EstadoMcp>("/api/mcp/entrar", { nome: s.nome })))}>
                  Entrar
                </button>
              ) : (
                <Testar id={`mcp:${s.nome}`} />
              )}
              <button type="button" className="botao pequeno" onClick={() => void fazer(async () => carregar(await pedir<EstadoMcp>("/api/mcp/remover", { nome: s.nome })))}>
                Tirar
              </button>
            </div>
          ))}
          {aberto ? (
            <div className="linha-form">
              <label className="campo" style={{ flex: "0 1 160px" }}>
                Nome
                <input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
              </label>
              <label className="campo" style={{ flex: "0 0 auto" }}>
                Tipo
                <select value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value as "http" | "stdio" })}>
                  <option value="http">endereço (HTTP)</option>
                  <option value="stdio">comando</option>
                </select>
              </label>
              <label className="campo">
                {novo.tipo === "http" ? "Endereço" : "Comando"}
                <input className="mono" value={novo.endereco} onChange={(e) => setNovo({ ...novo, endereco: e.target.value })} placeholder={novo.tipo === "http" ? "https://…/mcp" : "npx servidor-mcp"} />
              </label>
              <button
                type="button"
                className="botao-p"
                disabled={!novo.nome.trim() || !novo.endereco.trim() || ocupado}
                onClick={() =>
                  void fazer(async () => {
                    const [comando, ...args] = novo.endereco.trim().split(/\s+/);
                    const corpo =
                      novo.tipo === "http" ? { nome: novo.nome.trim(), tipo: "http", url: novo.endereco.trim(), oauth: true } : { nome: novo.nome.trim(), tipo: "stdio", comando, args };
                    await depois(await pedir<EstadoMcp>("/api/mcp/adicionar", corpo));
                    setNovo({ nome: "", tipo: "http", endereco: "" });
                    setAberto(false);
                  })
                }
              >
                Adicionar
              </button>
            </div>
          ) : null}
          {erro ? <div className="erro-texto">{erro}</div> : null}
        </>
      }
    >
      {faltam.map((p) => (
        <button
          key={p.nome}
          type="button"
          className="botao pequeno"
          disabled={ocupado}
          onClick={() => void fazer(async () => depois(await pedir<EstadoMcp>("/api/mcp/adicionar", { nome: p.nome, tipo: "http", url: p.url, oauth: true })))}
        >
          {p.titulo}
        </button>
      ))}
      <button type="button" className="botao pequeno" onClick={() => setAberto(!aberto)}>
        Outro
      </button>
    </Linha>
  );
}

function Testar(props: { id: string }) {
  const [r, setR] = useState<{ ok: boolean; detalhe: string } | null>(null);
  return (
    <>
      {r ? <span className={r.ok ? "ok-texto" : "erro-texto"}>{r.detalhe}</span> : null}
      <button
        type="button"
        className="botao pequeno"
        onClick={() =>
          void pedir<{ ok: boolean; detalhe: string }>(`/api/conexoes/${encodeURIComponent(props.id)}/testar`, {})
            .then(setR)
            .catch((e) => setR({ ok: false, detalhe: mensagemDe(e) }))
        }
      >
        Testar
      </button>
    </>
  );
}
