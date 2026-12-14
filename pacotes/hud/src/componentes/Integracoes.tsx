/**
 * Integrações (etapa 8): e-mail com envio de verdade, GitHub e servidores MCP de fora.
 * Senhas e tokens vão para o cofre do sistema, pelo hub; o painel só sabe se está conectado.
 */
import { ArrowUpRight, Trash } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useContaEmail } from "../estado/contaEmail";
import { cx } from "./util";

async function hub<T>(caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(caminho, {
    method: corpo === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  });
  const dados = (await r.json().catch(() => ({}))) as T & { erro?: string };
  if (!r.ok) throw new Error(r.status === 404 && !dados.erro ? "Este hub é de uma versão anterior: reinicie o hub." : (dados.erro ?? "O hub recusou."));
  return dados;
}

function useChamada<T>(inicial: string) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  /** Devolve a resposta (ou null, se falhou: o erro fica em `erro`). */
  const chamar = async (caminho: string, corpo?: unknown): Promise<T | null> => {
    setOcupado(true);
    setErro(null);
    try {
      const d = await hub<T>(caminho, corpo);
      setDados(d);
      return d;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu certo.");
      return null;
    } finally {
      setOcupado(false);
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: carrega uma vez
  useEffect(() => {
    void chamar(inicial);
  }, []);
  return { dados, erro, ocupado, chamar, setDados };
}

/**
 * D67: o "Entrar com o Google" para enviar fica fora por enquanto. Sem a verificação do Google, a
 * tela de login mostra o aviso de "app não verificado". A senha de app (SMTP) é o caminho principal.
 * Volta a true quando o app for verificado. Quem já entrou com o Google continua enviando.
 */
const ENTRAR_COM_GOOGLE = false;

/** O guia de como criar o cliente OAuth no Google Cloud (uma vez, por quem cuida do hub). */
const GUIA_GOOGLE = "https://github.com/gabriellduarte-hash/hubagentes/blob/main/docs/google-oauth.md";

/**
 * D45: entrar com o Google, sem senha de app. Abre o login do Google no navegador; a volta cai no
 * hub, que guarda o acesso no cofre do sistema. Sem o cliente OAuth configurado, mostra como
 * configurar (o ID do projeto no Google Cloud, uma vez).
 */
function EntrarComGoogle({ aoConectar }: { aoConectar?: (() => void) | undefined }) {
  const configurado = useContaEmail((s) => s.googleConfigurado);
  const embutido = useContaEmail((s) => s.googleEmbutido);
  const [esperando, setEsperando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [configurando, setConfigurando] = useState(false);
  const [cliente, setCliente] = useState({ id: "", segredo: "" });
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    void useContaEmail.getState().recarregar();
    return () => {
      vivo.current = false;
    };
  }, []);

  async function entrar() {
    setErro(null);
    try {
      const { url } = await hub<{ url: string }>("/api/email/google/entrar", {});
      setEsperando(true);
      window.open(url, "_blank", "noopener");
      // Espera a volta do login (o hub grava a conta): confere a cada 2 s, por até 5 minutos.
      for (let i = 0; i < 150 && vivo.current; i++) {
        await new Promise((pronto) => setTimeout(pronto, 2000));
        await useContaEmail.getState().recarregar();
        if (useContaEmail.getState().conectada) {
          setEsperando(false);
          aoConectar?.();
          return;
        }
      }
      if (vivo.current) {
        setEsperando(false);
        setErro("O login com o Google não terminou. Tente de novo.");
      }
    } catch (e) {
      setEsperando(false);
      setErro(e instanceof Error ? e.message : "Não deu certo.");
    }
  }

  async function salvarCliente(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    try {
      await hub("/api/email/google/cliente", { id: cliente.id.trim(), segredo: cliente.segredo.trim() });
      setCliente({ id: "", segredo: "" });
      setConfigurando(false);
      await useContaEmail.getState().recarregar();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não deu certo.");
    }
  }

  return (
    <div className="entrar-google">
      {configurado && !configurando ? (
        <>
          <button type="button" className="botao botao-primario" disabled={esperando} onClick={() => void entrar()}>
            {esperando ? "Esperando o login…" : "Entrar com o Google"}
          </button>
          <small className="dica">
            {esperando
              ? "Termine o login na janela que abriu. Esta tela continua sozinha."
              : "O Google pede só a permissão de enviar e-mails em seu nome. Cada envio continua pedindo o seu clique."}{" "}
            {!embutido && (
              <button type="button" className="link" onClick={() => setConfigurando(true)}>
                Trocar o cliente OAuth
              </button>
            )}
          </small>
        </>
      ) : (
        <>
          <p className="dica">
            Para entrar com o Google, o hub precisa do cliente OAuth do seu projeto no Google Cloud. Quem cuida do hub faz isso uma vez,{" "}
            <a className="link" href={GUIA_GOOGLE} target="_blank" rel="noreferrer">
              seguindo o guia <ArrowUpRight size={12} />
            </a>
            .
          </p>
          <form className="form-integracao" onSubmit={(e) => void salvarCliente(e)}>
            <label className="campo">
              <span className="rotulo">ID do cliente</span>
              <input value={cliente.id} onChange={(e) => setCliente({ ...cliente, id: e.target.value })} placeholder="….apps.googleusercontent.com" spellCheck={false} />
            </label>
            <label className="campo">
              <span className="rotulo">Segredo do cliente (opcional)</span>
              <input type="password" autoComplete="off" value={cliente.segredo} onChange={(e) => setCliente({ ...cliente, segredo: e.target.value })} />
            </label>
            <button type="submit" className="botao" disabled={!cliente.id.trim()}>
              Salvar
            </button>
            {configurado && (
              <button type="button" className="botao botao-fantasma" onClick={() => setConfigurando(false)}>
                Cancelar
              </button>
            )}
          </form>
        </>
      )}
      {erro && <p className="dica dica-aviso">{erro}</p>}
    </div>
  );
}

/**
 * O formulário da conta de e-mail (SMTP; no Gmail, com a senha de app). Fica em Ferramentas e,
 * desde a D44, também no resultado ("Conectar o e-mail") e no primeiro uso, sem sair de onde está.
 */
export function FormularioEmail({ aoConectar }: { aoConectar?: () => void }) {
  const [f, setF] = useState({ host: "smtp.gmail.com", porta: "465", seguro: true, usuario: "", senha: "", remetente: "" });
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const gmail = f.host === "smtp.gmail.com";
  const conectar = async (e: FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    setErro(null);
    try {
      await hub("/api/email/conectar", { ...f, porta: Number(f.porta) });
      setF({ ...f, senha: "" });
      await useContaEmail.getState().recarregar();
      aoConectar?.();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não deu certo.");
    } finally {
      setOcupado(false);
    }
  };
  const googleConfigurado = useContaEmail((x) => x.googleConfigurado);
  const smtp = (
    <>
      {gmail && (
        <ol className="ia-passos">
          <li>Na sua conta Google, ligue a verificação em duas etapas (se ainda não estiver).</li>
          <li>Abra "Senhas de app", crie uma com o nome hubagentes e copie as 16 letras.</li>
          <li>Preencha o seu e-mail e cole a senha de app abaixo. A senha normal do Gmail não funciona aqui.</li>
        </ol>
      )}
      {gmail && (
        <a className="botao ia-abrir" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">
          Abrir as senhas de app do Google <ArrowUpRight size={14} />
        </a>
      )}
      <form className="form-integracao" onSubmit={(e) => void conectar(e)}>
        <label className="campo">
          <span className="rotulo">Servidor</span>
          <input value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} />
        </label>
        <label className="campo campo-curto">
          <span className="rotulo">Porta</span>
          <input inputMode="numeric" value={f.porta} onChange={(e) => setF({ ...f, porta: e.target.value, seguro: e.target.value === "465" })} />
        </label>
        <label className="campo">
          <span className="rotulo">Seu e-mail</span>
          <input type="email" value={f.usuario} onChange={(e) => setF({ ...f, usuario: e.target.value })} placeholder="voce@gmail.com" />
        </label>
        <label className="campo">
          <span className="rotulo">{gmail ? "Senha de app" : "Senha"}</span>
          <input type="password" autoComplete="off" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} />
        </label>
        <button type="submit" className="botao botao-primario" disabled={ocupado || !f.usuario || !f.senha}>
          {ocupado ? "Testando…" : "Conectar e testar"}
        </button>
      </form>
      <small className="dica">Outlook e Hotmail pessoais não aceitam mais senha por SMTP; use o Gmail ou o SMTP do seu provedor.</small>
      {erro && <p className="dica dica-aviso">{erro}</p>}
    </>
  );
  if (!ENTRAR_COM_GOOGLE) return <div className="form-email">{smtp}</div>;
  return (
    <div className="form-email">
      <EntrarComGoogle aoConectar={aoConectar} />
      {googleConfigurado ? (
        <details className="form-email-smtp">
          <summary>Ou use uma senha de app (SMTP)</summary>
          {smtp}
        </details>
      ) : (
        <>
          <span className="form-email-ou">ou com a senha de app</span>
          {smtp}
        </>
      )}
    </div>
  );
}

function Email() {
  const { dados, erro, ocupado, chamar } = useChamada<{ conectada: boolean; conta: { usuario: string; host: string; tipo?: string } | null }>("/api/email");
  return (
    <details className="cartao ferramentas-pastas recolhivel" aria-label="E-mail">
      <summary className="cartao-topo">
        <h2>E-mail</h2>
        {dados?.conectada && <span className="pilula pilula-ok">{dados.conta?.usuario}</span>}
      </summary>
      {dados?.conectada ? (
        <>
          <p className="dica">
            O hub pode enviar e-mails pela sua conta ({dados.conta?.tipo === "google" ? "Gmail, entrou com o Google" : dados.conta?.host}).{" "}
            <strong>Cada envio pede a sua confirmação</strong>, mostrando a mensagem. Nos resultados, aparece "Enviar agora".
          </p>
          <div className="linha-botoes">
            <button
              type="button"
              className="botao botao-perigo"
              disabled={ocupado}
              onClick={() => void chamar("/api/email/desconectar", {}).then(() => useContaEmail.getState().recarregar())}
            >
              Desconectar
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="dica">
            Para enviar pela sua conta: no Gmail, com uma senha de app; em outro provedor, pelo SMTP dele. Sem isso, os resultados viram rascunho
            .eml para você enviar.
          </p>
          <FormularioEmail aoConectar={() => void chamar("/api/email")} />
        </>
      )}
      {erro && <p className="dica dica-aviso">{erro}</p>}
    </details>
  );
}

function Github() {
  const { dados, erro, ocupado, chamar } = useChamada<{ conectado: boolean; login: string | null }>("/api/github");
  const [token, setToken] = useState("");
  return (
    <details className="cartao ferramentas-pastas recolhivel" aria-label="GitHub">
      <summary className="cartao-topo">
        <h2>GitHub</h2>
        {dados?.conectado && <span className="pilula pilula-ok">{dados.login}</span>}
      </summary>
      {dados?.conectado ? (
        <>
          <p className="dica">
            As IAs leem repositórios, issues e PRs. <strong>Abrir issue, comentar e abrir PR pedem a sua aprovação.</strong> O
            push continua com você.
          </p>
          <button type="button" className="botao botao-perigo" disabled={ocupado} onClick={() => void chamar("/api/github/desconectar", {})}>
            Desconectar
          </button>
        </>
      ) : (
        <>
          <ol className="ia-passos">
            <li>Crie um token fine-grained no GitHub, só para os repositórios que as IAs podem ver.</li>
            <li>Em Permissions: Issues e Pull requests (Read and write), Contents (Read-only).</li>
            <li>Copie o token (começa com github_pat_) e cole aqui.</li>
          </ol>
          <a className="botao ia-abrir" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
            Criar o token no GitHub <ArrowUpRight size={14} />
          </a>
          <form
            className="nova-pasta"
            onSubmit={(e) => {
              e.preventDefault();
              void chamar("/api/github/conectar", { token }).then((ok) => ok && setToken(""));
            }}
          >
            <input type="password" autoComplete="off" placeholder="Cole o token (github_pat_…)" value={token} onChange={(e) => setToken(e.target.value)} aria-label="Token do GitHub" />
            <button type="submit" className="botao botao-primario" disabled={ocupado || !token.trim()}>
              {ocupado ? "Testando…" : "Conectar e testar"}
            </button>
          </form>
        </>
      )}
      {erro && <p className="dica dica-aviso">{erro}</p>}
    </details>
  );
}

interface ServidorMcp {
  nome: string;
  tipo: "stdio" | "http";
  comando?: string;
  args?: string[];
  url?: string;
  confiavel: boolean;
  ferramentas: string[];
  /** D81: o servidor pede login OAuth. */
  oauth?: boolean;
  precisa_entrar?: boolean;
  /** O app da própria pessoa (Client ID) está guardado no cofre. */
  cliente_proprio?: boolean;
}

/** D81: os servidores oficiais que entram com um clique (o Slack pede o app da pessoa). */
interface ServidorPronto {
  nome: string;
  titulo: string;
  url: string;
  clienteProprio: boolean;
}

interface EstadoMcp {
  servidores: ServidorMcp[];
  /** O endereço de volta do login (o que se cadastra no app do Slack). */
  retorno?: string;
  prontos?: ServidorPronto[];
  /** A URL do login, quando a ação pediu um. */
  entrar?: string;
}

const GUIA_SLACK = "https://docs.slack.dev/ai/slack-mcp-server/";

function ServidoresMcp() {
  const { dados, erro, ocupado, chamar, setDados } = useChamada<EstadoMcp>("/api/mcp");
  const [f, setF] = useState({ nome: "", tipo: "stdio" as "stdio" | "http", alvo: "", confiavel: false });
  // D81: o login em andamento (a URL fica à mão, caso o navegador barre a janela).
  const [esperando, setEsperando] = useState<{ nome: string; url: string } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [appSlack, setAppSlack] = useState<{ aberto: boolean; id: string; segredo: string }>({ aberto: false, id: "", segredo: "" });
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  /** Abre o login no navegador e espera a volta: confere a cada 2 s, por até 5 minutos. */
  async function esperarLogin(nome: string, url: string) {
    setAviso(null);
    setEsperando({ nome, url });
    window.open(url, "_blank", "noopener");
    for (let i = 0; i < 150 && vivo.current; i++) {
      await new Promise((pronto) => setTimeout(pronto, 2000));
      const d = await hub<EstadoMcp>("/api/mcp").catch(() => null);
      if (!vivo.current) return;
      if (d) setDados(d);
      if (d?.servidores.some((s) => s.nome === nome && !s.precisa_entrar)) {
        setEsperando(null);
        return;
      }
    }
    if (vivo.current) {
      setEsperando(null);
      setAviso("O login não voltou. Clique em Entrar de novo.");
    }
  }
  const seguir = (nome: string) => (d: EstadoMcp | null) => {
    if (d?.entrar) void esperarLogin(nome, d.entrar);
  };

  const adicionar = (e: FormEvent) => {
    e.preventDefault();
    const [comando, ...args] = f.alvo.trim().split(/\s+/);
    const corpo = f.tipo === "http" ? { nome: f.nome, tipo: "http", url: f.alvo.trim(), confiavel: f.confiavel } : { nome: f.nome, tipo: "stdio", comando, args, confiavel: f.confiavel };
    const nome = f.nome;
    void chamar("/api/mcp/adicionar", corpo).then((d) => {
      if (!d) return;
      setF({ nome: "", tipo: "stdio", alvo: "", confiavel: false });
      seguir(nome)(d);
    });
  };
  const ligar = (p: ServidorPronto, extra: Record<string, string> = {}) =>
    void chamar("/api/mcp/adicionar", { nome: p.nome, tipo: "http", url: p.url, oauth: true, confiavel: false, ...extra }).then(seguir(p.nome));
  const ligarSlack = (e: FormEvent) => {
    e.preventDefault();
    const slack = dados?.prontos?.find((p) => p.nome === "slack");
    if (!slack) return;
    void chamar("/api/mcp/adicionar", { nome: slack.nome, tipo: "http", url: slack.url, oauth: true, confiavel: false, cliente_id: appSlack.id.trim(), cliente_segredo: appSlack.segredo.trim() }).then((d) => {
      if (!d) return;
      setAppSlack({ aberto: false, id: "", segredo: "" });
      seguir(slack.nome)(d);
    });
  };

  const servidores = dados?.servidores ?? [];
  const faltam = (dados?.prontos ?? []).filter((p) => !servidores.some((s) => s.nome === p.nome));
  const pedeApp = (s: ServidorMcp) => !!dados?.prontos?.some((p) => p.nome === s.nome && p.clienteProprio) && !s.cliente_proprio;

  return (
    <details className="cartao ferramentas-pastas recolhivel" aria-label="Servidores MCP">
      <summary className="cartao-topo">
        <h2>Servidores MCP de fora</h2>
      </summary>
      <p className="dica">
        Ferramentas de outros servidores MCP (um banco, um calendário, um sistema da empresa) para as IAs. Cada uso pede a sua
        permissão, a não ser que você marque o servidor como confiável. Quem pede login abre a página do serviço; o acesso fica no
        cofre do sistema.
      </p>
      {faltam.length ? (
        <div className="mcp-prontos">
          <span className="rotulo">Ligar com um clique</span>
          {faltam.map((p) => (
            <button
              key={p.nome}
              type="button"
              className="botao botao-p"
              disabled={ocupado || !!esperando}
              onClick={() => (p.clienteProprio ? setAppSlack({ ...appSlack, aberto: !appSlack.aberto }) : ligar(p))}
            >
              {p.titulo}
            </button>
          ))}
        </div>
      ) : null}
      {appSlack.aberto && (
        <form className="mcp-app-proprio" onSubmit={ligarSlack} aria-label="App do Slack">
          <p className="dica">
            O Slack pede um app seu: crie um app interno no seu workspace e peça ao administrador para aprovar o uso do MCP. Em
            OAuth &amp; Permissions, cadastre este endereço de volta e ligue o PKCE:
          </p>
          <code className="mcp-retorno">{dados?.retorno}</code>
          <div className="form-integracao">
            <label className="campo">
              <span className="rotulo">Client ID (Basic Information)</span>
              <input value={appSlack.id} onChange={(e) => setAppSlack({ ...appSlack, id: e.target.value })} autoComplete="off" />
            </label>
            <label className="campo">
              <span className="rotulo">Client Secret (se o Slack pedir)</span>
              <input type="password" value={appSlack.segredo} onChange={(e) => setAppSlack({ ...appSlack, segredo: e.target.value })} autoComplete="off" />
            </label>
            <button type="submit" className="botao botao-primario" disabled={ocupado || !appSlack.id.trim()}>
              Entrar no Slack
            </button>
          </div>
          <a className="link" href={GUIA_SLACK} target="_blank" rel="noreferrer">
            Guia do Slack <ArrowUpRight size={12} />
          </a>
        </form>
      )}
      {servidores.length ? (
        <ul className="lista-pastas">
          {servidores.map((s) => (
            <li key={s.nome}>
              <strong>{s.nome}</strong>
              <code>{s.tipo === "http" ? s.url : [s.comando, ...(s.args ?? [])].join(" ")}</code>
              {s.precisa_entrar ? (
                <span className="pilula pilula-aviso">pede login</span>
              ) : (
                <span className={cx("pilula", s.ferramentas.length ? "pilula-ok" : "pilula-aviso")}>
                  {s.ferramentas.length ? `${s.ferramentas.length} ferramenta${s.ferramentas.length > 1 ? "s" : ""}` : "fora do ar"}
                </span>
              )}
              {s.confiavel && <span className="pilula">confiável</span>}
              {s.precisa_entrar &&
                (pedeApp(s) ? (
                  <button type="button" className="botao botao-p" disabled={ocupado} onClick={() => setAppSlack({ ...appSlack, aberto: true })}>
                    Cadastrar o app
                  </button>
                ) : (
                  <button
                    type="button"
                    className="botao botao-primario botao-p"
                    disabled={ocupado || !!esperando}
                    onClick={() => void chamar("/api/mcp/entrar", { nome: s.nome }).then(seguir(s.nome))}
                  >
                    {esperando?.nome === s.nome ? "Esperando o login…" : "Entrar"}
                  </button>
                ))}
              {s.oauth && !s.precisa_entrar && (
                <button type="button" className="botao botao-fantasma botao-p" disabled={ocupado} onClick={() => void chamar("/api/mcp/sair", { nome: s.nome })}>
                  Sair da conta
                </button>
              )}
              <button type="button" className="botao botao-fantasma botao-p" disabled={ocupado} onClick={() => void chamar("/api/mcp/remover", { nome: s.nome })}>
                <Trash size={14} /> Remover
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {esperando && (
        <p className="dica">
          Termine o login na página que abriu.{" "}
          <a className="link" href={esperando.url} target="_blank" rel="noreferrer">
            Não abriu? Abra aqui.
          </a>
        </p>
      )}
      <form className="form-integracao" onSubmit={adicionar}>
        <label className="campo campo-curto">
          <span className="rotulo">Nome</span>
          <input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value.toLowerCase() })} placeholder="agenda" />
        </label>
        <label className="campo campo-curto">
          <span className="rotulo">Tipo</span>
          <select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as "stdio" | "http" })}>
            <option value="stdio">Comando</option>
            <option value="http">Endereço (http)</option>
          </select>
        </label>
        <label className="campo">
          <span className="rotulo">{f.tipo === "http" ? "Endereço" : "Comando"}</span>
          <input value={f.alvo} onChange={(e) => setF({ ...f, alvo: e.target.value })} placeholder={f.tipo === "http" ? "https://…/mcp" : "npx -y @modelcontextprotocol/server-…"} />
        </label>
        <label className="motor-lembrar">
          <input type="checkbox" checked={f.confiavel} onChange={(e) => setF({ ...f, confiavel: e.target.checked })} />
          Confiável (não perguntar)
        </label>
        <button type="submit" className="botao botao-primario" disabled={ocupado || !f.nome || !f.alvo.trim()}>
          {ocupado ? "Conectando…" : "Adicionar"}
        </button>
      </form>
      {(erro || aviso) && <p className="dica dica-aviso">{erro ?? aviso}</p>}
    </details>
  );
}

/**
 * Etapa 36: conectar um servidor MCP (o Notion, o Slack ou um de fora que pede login) de dentro do
 * plano, sem ir a Ferramentas. É o mesmo caminho do cartão "Servidores MCP de fora".
 */
export function ConectarServidorMcp({ nome, aoConectar }: { nome: string; aoConectar?: (() => void) | undefined }) {
  const { dados, erro, ocupado, chamar, setDados } = useChamada<EstadoMcp>("/api/mcp");
  const [esperando, setEsperando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [app, setApp] = useState({ id: "", segredo: "" });
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  const servidor = dados?.servidores.find((s) => s.nome === nome);
  const pronto = dados?.prontos?.find((p) => p.nome === nome);
  const titulo = pronto?.titulo ?? nome;
  const ligado = (d: EstadoMcp | null) => !!d?.servidores.some((s) => s.nome === nome && !s.precisa_entrar && s.ferramentas.length > 0);

  /** Abre o login no navegador e espera a volta: confere a cada 2 s, por até 5 minutos. */
  async function esperarLogin(url: string) {
    setAviso(null);
    setEsperando(url);
    window.open(url, "_blank", "noopener");
    for (let i = 0; i < 150 && vivo.current; i++) {
      await new Promise((ok) => setTimeout(ok, 2000));
      const d = await hub<EstadoMcp>("/api/mcp").catch(() => null);
      if (!vivo.current) return;
      if (d) setDados(d);
      if (ligado(d)) {
        setEsperando(null);
        aoConectar?.();
        return;
      }
    }
    if (vivo.current) {
      setEsperando(null);
      setAviso("O login não voltou. Clique de novo.");
    }
  }
  const seguir = (d: EstadoMcp | null) => {
    if (d?.entrar) void esperarLogin(d.entrar);
    else if (ligado(d)) aoConectar?.();
  };

  if (!dados) return erro ? <p className="dica dica-aviso">{erro}</p> : null;
  if (servidor && !servidor.precisa_entrar) return <p className="dica">O {titulo} já está ligado.</p>;
  const pedeApp = !!pronto?.clienteProprio && !servidor?.cliente_proprio;
  return (
    <div className="conectar-mcp">
      {pedeApp && pronto ? (
        <form
          className="mcp-app-proprio"
          aria-label={`App do ${titulo}`}
          onSubmit={(e) => {
            e.preventDefault();
            void chamar("/api/mcp/adicionar", {
              nome: pronto.nome,
              tipo: "http",
              url: pronto.url,
              oauth: true,
              confiavel: false,
              cliente_id: app.id.trim(),
              cliente_segredo: app.segredo.trim(),
            }).then(seguir);
          }}
        >
          <p className="dica">
            O {titulo} pede um app seu: crie um app interno no seu workspace e peça ao administrador para aprovar o uso do MCP. Em OAuth &amp; Permissions,
            cadastre este endereço de volta e ligue o PKCE:
          </p>
          <code className="mcp-retorno">{dados.retorno}</code>
          <div className="form-integracao">
            <label className="campo">
              <span className="rotulo">Client ID (Basic Information)</span>
              <input value={app.id} onChange={(e) => setApp({ ...app, id: e.target.value })} autoComplete="off" />
            </label>
            <label className="campo">
              <span className="rotulo">Client Secret (se o {titulo} pedir)</span>
              <input type="password" value={app.segredo} onChange={(e) => setApp({ ...app, segredo: e.target.value })} autoComplete="off" />
            </label>
            <button type="submit" className="botao botao-primario botao-p" disabled={ocupado || !!esperando || !app.id.trim()}>
              {esperando ? "Esperando o login…" : `Entrar no ${titulo}`}
            </button>
          </div>
          {nome === "slack" && (
            <a className="link" href={GUIA_SLACK} target="_blank" rel="noreferrer">
              Guia do Slack <ArrowUpRight size={12} />
            </a>
          )}
        </form>
      ) : servidor || pronto ? (
        <button
          type="button"
          className="botao botao-primario botao-p"
          disabled={ocupado || !!esperando}
          onClick={() =>
            void (servidor
              ? chamar("/api/mcp/entrar", { nome })
              : chamar("/api/mcp/adicionar", { nome: pronto!.nome, tipo: "http", url: pronto!.url, oauth: true, confiavel: false })
            ).then(seguir)
          }
        >
          {esperando ? "Esperando o login…" : `Entrar no ${titulo}`}
        </button>
      ) : (
        <p className="dica">Adicione o servidor {nome} em Ferramentas › Servidores MCP de fora.</p>
      )}
      {esperando && (
        <p className="dica">
          Termine o login na página que abriu. O plano continua aqui.{" "}
          <a className="link" href={esperando} target="_blank" rel="noreferrer">
            Não abriu? Abra aqui.
          </a>
        </p>
      )}
      {(erro || aviso) && <p className="dica dica-aviso">{erro ?? aviso}</p>}
    </div>
  );
}

export function Integracoes() {
  return (
    <>
      <h2 className="secao-titulo">Integrações</h2>
      <Email />
      <Github />
      <ServidoresMcp />
    </>
  );
}
