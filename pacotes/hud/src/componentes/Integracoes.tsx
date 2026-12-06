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
  const chamar = async (caminho: string, corpo?: unknown) => {
    setOcupado(true);
    setErro(null);
    try {
      setDados(await hub<T>(caminho, corpo));
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu certo.");
      return false;
    } finally {
      setOcupado(false);
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: carrega uma vez
  useEffect(() => {
    void chamar(inicial);
  }, []);
  return { dados, erro, ocupado, chamar };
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
            A equipe pode enviar e-mails pela sua conta ({dados.conta?.tipo === "google" ? "Gmail, entrou com o Google" : dados.conta?.host}).{" "}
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
            O Patch, o Hex e o Quark leem repositórios, issues e PRs. <strong>Abrir issue, comentar e abrir PR pedem a sua aprovação.</strong> O
            push continua com você.
          </p>
          <button type="button" className="botao botao-perigo" disabled={ocupado} onClick={() => void chamar("/api/github/desconectar", {})}>
            Desconectar
          </button>
        </>
      ) : (
        <>
          <ol className="ia-passos">
            <li>Crie um token fine-grained no GitHub, só para os repositórios que a equipe pode ver.</li>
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
}

function ServidoresMcp() {
  const { dados, erro, ocupado, chamar } = useChamada<{ servidores: ServidorMcp[] }>("/api/mcp");
  const [f, setF] = useState({ nome: "", tipo: "stdio" as "stdio" | "http", alvo: "", confiavel: false });
  const adicionar = (e: FormEvent) => {
    e.preventDefault();
    const [comando, ...args] = f.alvo.trim().split(/\s+/);
    const corpo = f.tipo === "http" ? { nome: f.nome, tipo: "http", url: f.alvo.trim(), confiavel: f.confiavel } : { nome: f.nome, tipo: "stdio", comando, args, confiavel: f.confiavel };
    void chamar("/api/mcp/adicionar", corpo).then((ok) => ok && setF({ nome: "", tipo: "stdio", alvo: "", confiavel: false }));
  };
  return (
    <details className="cartao ferramentas-pastas recolhivel" aria-label="Servidores MCP">
      <summary className="cartao-topo">
        <h2>Servidores MCP de fora</h2>
      </summary>
      <p className="dica">
        Ferramentas de outros servidores MCP (um banco, um calendário, um sistema da empresa) para os agentes. Cada uso pede a sua
        permissão, a não ser que você marque o servidor como confiável.
      </p>
      {dados?.servidores.length ? (
        <ul className="lista-pastas">
          {dados.servidores.map((s) => (
            <li key={s.nome}>
              <strong>{s.nome}</strong>
              <code>{s.tipo === "http" ? s.url : [s.comando, ...(s.args ?? [])].join(" ")}</code>
              <span className={cx("pilula", s.ferramentas.length ? "pilula-ok" : "pilula-aviso")}>
                {s.ferramentas.length ? `${s.ferramentas.length} ferramenta${s.ferramentas.length > 1 ? "s" : ""}` : "fora do ar"}
              </span>
              {s.confiavel && <span className="pilula">confiável</span>}
              <button type="button" className="botao botao-fantasma botao-p" disabled={ocupado} onClick={() => void chamar("/api/mcp/remover", { nome: s.nome })}>
                <Trash size={14} /> Remover
              </button>
            </li>
          ))}
        </ul>
      ) : null}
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
      {erro && <p className="dica dica-aviso">{erro}</p>}
    </details>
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
