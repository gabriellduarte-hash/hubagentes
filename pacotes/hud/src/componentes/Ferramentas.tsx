/**
 * D117: a página Ferramentas, uma linha por conector: o que as IAs usam além da pasta da conversa.
 * Enviar algo para fora sempre pede a confirmação da pessoa, em qualquer um deles.
 */
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { abrirFora, mensagemDe, pedir } from "../api";
import { Logo, type NomeDoLogo } from "./Logo";
import { Grupo, Pagina } from "./Paginas";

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
interface EstadoGitHub {
  conectado: boolean;
  login: string | null;
}
interface EstadoBusca {
  conectada: boolean;
  fonte: string;
}
interface EstadoMcp {
  servidores: { nome: string; tipo: "http" | "stdio"; url?: string; comando?: string; confiavel: boolean; ferramentas: string[]; precisa_entrar: boolean; cliente_proprio?: boolean }[];
  prontos: { nome: string; titulo: string; url: string; clienteProprio: boolean }[];
  entrar?: string;
}
/** D129: um fluxo do n8n que as etapas podem chamar (a chave nunca vem, só se existe). */
interface FluxoNaTela {
  id: string;
  nome: string;
  url: string;
  descricao: string;
  confiavel: boolean;
  com_chave: boolean;
}
interface EstadoFluxos {
  fluxos: FluxoNaTela[];
}

type Carregar<T> = (novo?: T) => Promise<void>;

function useEstado<T>(rota: string): [T | null, Carregar<T>] {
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

/** Uma ação do conector: o erro fica na linha dele. */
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

export function Ferramentas() {
  const [email, carregarEmail] = useEstado<EstadoEmail>("/api/email");
  const [google, carregarGoogle] = useEstado<EstadoGoogle>("/api/google");
  const [github, carregarGitHub] = useEstado<EstadoGitHub>("/api/github");
  const [busca, carregarBusca] = useEstado<EstadoBusca>("/api/busca");
  const [mcp, carregarMcp] = useEstado<EstadoMcp>("/api/mcp");
  const [fluxos, carregarFluxos] = useEstado<EstadoFluxos>("/api/fluxos");

  // Os logins terminam no navegador: ao voltar para a janela, confere o que mudou.
  useEffect(() => {
    const conferir = () => {
      void carregarEmail();
      void carregarGoogle();
      void carregarMcp();
    };
    window.addEventListener("focus", conferir);
    return () => window.removeEventListener("focus", conferir);
  }, [carregarEmail, carregarGoogle, carregarMcp]);

  const linhas: { ligada: boolean; linha: ReactNode }[] = [];
  if (email) linhas.push({ ligada: email.conectada, linha: <Email key="email" e={email} carregar={carregarEmail} /> });
  if (github) linhas.push({ ligada: github.conectado, linha: <GitHub key="github" g={github} carregar={carregarGitHub} /> });
  if (busca) linhas.push({ ligada: true, linha: <Busca key="busca" b={busca} carregar={carregarBusca} /> });
  if (google) linhas.push({ ligada: google.conectado, linha: <Google key="google" g={google} carregar={carregarGoogle} /> });
  if (mcp) {
    for (const p of mcp.prontos) {
      const s = mcp.servidores.find((x) => x.nome === p.nome);
      linhas.push({ ligada: !!s && !s.precisa_entrar, linha: <Servidor key={p.nome} nome={p.nome} pronto={p} servidor={s} carregar={carregarMcp} /> });
    }
    for (const s of mcp.servidores) {
      if (!mcp.prontos.some((p) => p.nome === s.nome)) linhas.push({ ligada: !s.precisa_entrar, linha: <Servidor key={s.nome} nome={s.nome} servidor={s} carregar={carregarMcp} /> });
    }
  }
  for (const f of fluxos?.fluxos ?? []) linhas.push({ ligada: true, linha: <FluxoDoN8n key={`fluxo:${f.id}`} f={f} carregar={carregarFluxos} /> });
  const de = (ligada: boolean) => linhas.filter((l) => l.ligada === ligada).map((l) => l.linha);

  return (
    <Pagina titulo="Ferramentas" texto="O que as IAs usam além da pasta da conversa. Enviar algo para fora sempre pede a sua confirmação.">
      {linhas.some((l) => l.ligada) ? <Grupo nome="Conectadas">{de(true)}</Grupo> : null}
      <Grupo nome="Para conectar">
        {de(false)}
        {mcp ? <NovoMcp carregar={carregarMcp} /> : null}
        {fluxos ? <NovoFluxoDoN8n carregar={carregarFluxos} /> : null}
      </Grupo>
    </Pagina>
  );
}

function Linha(props: { logo: NomeDoLogo; nome: string; nota: ReactNode; children?: ReactNode; abaixo?: ReactNode; erro?: string | undefined; /** O id do teste (só nas conectadas). */ testar?: string | undefined }) {
  const [teste, setTeste] = useState<{ texto: string; tom: string } | undefined>();
  const testar = async () => {
    setTeste({ texto: "testando…", tom: "fraco" });
    try {
      const r = await pedir<{ ok: boolean; detalhe: string }>(`/api/conexoes/${encodeURIComponent(props.testar!)}/testar`, {});
      setTeste({ texto: r.detalhe, tom: r.ok ? "vivo" : "erro" });
    } catch (e) {
      setTeste({ texto: mensagemDe(e), tom: "erro" });
    }
  };
  return (
    <li>
      <div className="linha-lista">
        <Logo nome={props.logo} tam={22} />
        <div className="linha-nome">
          {props.nome}
          <div className="linha-sub">
            {props.nota} {teste ? <span className={teste.tom}>{teste.texto}</span> : null}
          </div>
        </div>
        {props.testar ? (
          <button type="button" className="botao" disabled={teste?.texto === "testando…"} onClick={() => void testar()}>
            Testar
          </button>
        ) : null}
        {props.children}
      </div>
      {props.abaixo}
      {props.erro ? <div className="erro-texto">{props.erro}</div> : null}
    </li>
  );
}

const Desconectar = (props: { texto?: string; aoClicar: () => void }) => (
  <button type="button" className="texto-botao" onClick={props.aoClicar}>
    {props.texto ?? "Desconectar"}
  </button>
);

function Campo(props: { rotulo: string; valor: string; aoMudar: (v: string) => void; tipo?: string; exemplo?: string }) {
  return (
    <label className="campo">
      {props.rotulo}
      <input type={props.tipo ?? "text"} autoComplete="off" value={props.valor} placeholder={props.exemplo} onChange={(e) => props.aoMudar(e.target.value)} />
    </label>
  );
}

function Email(props: { e: EstadoEmail; carregar: Carregar<EstadoEmail> }) {
  const { e, carregar } = props;
  const [forma, setForma] = useState<"" | "smtp" | "cliente">("");
  const [campos, setCampos] = useState({ host: "", porta: "465", usuario: "", senha: "", id: "", segredo: "" });
  const { erro, ocupado, fazer } = useAcao();
  const campo = (k: keyof typeof campos, rotulo: string, tipo?: string) => <Campo rotulo={rotulo} valor={campos[k]} aoMudar={(v) => setCampos({ ...campos, [k]: v })} {...(tipo ? { tipo } : {})} />;
  if (e.conectada) {
    const gmail = e.conta?.tipo === "google" || /gmail|googlemail/i.test(e.conta?.host ?? "");
    return (
      <Linha logo={gmail ? "gmail" : "email"} nome="E-mail" nota={`envia como ${e.conta?.usuario ?? "a sua conta"}`} testar="email" erro={erro}>
        <Desconectar aoClicar={() => void fazer(async () => carregar(await pedir<EstadoEmail>("/api/email/desconectar", {})))} />
      </Linha>
    );
  }
  return (
    <Linha
      logo="gmail"
      nome="E-mail"
      nota="para a IA mandar e-mails em seu nome"
      erro={erro}
      abaixo={
        forma === "smtp" ? (
          <div className="formulario">
            {campo("host", "Servidor SMTP")}
            {campo("porta", "Porta")}
            {campo("usuario", "Usuário")}
            {campo("senha", "Senha de app", "password")}
            <button
              type="button"
              className="botao-p"
              disabled={ocupado || !campos.host.trim() || !campos.usuario.trim() || !campos.senha}
              onClick={() =>
                void fazer(async () => {
                  await carregar(await pedir<EstadoEmail>("/api/email/conectar", { host: campos.host.trim(), porta: Number(campos.porta) || 465, usuario: campos.usuario.trim(), senha: campos.senha }));
                })
              }
            >
              Conectar
            </button>
          </div>
        ) : forma === "cliente" ? (
          <div className="formulario">
            {campo("id", "ID do cliente OAuth (Google Cloud)")}
            {campo("segredo", "Segredo (se houver)", "password")}
            <button
              type="button"
              className="botao-p"
              disabled={ocupado || !campos.id.trim()}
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
        ) : null
      }
    >
      {e.google.configurado || e.google.embutido ? (
        <button type="button" className="botao" disabled={ocupado} onClick={() => void fazer(async () => abrirFora((await pedir<{ url: string }>("/api/email/google/entrar", {})).url))}>
          Entrar com o Google
        </button>
      ) : (
        <button type="button" className="botao" aria-expanded={forma === "cliente"} onClick={() => setForma(forma === "cliente" ? "" : "cliente")}>
          Configurar o Gmail
        </button>
      )}
      <button type="button" className="botao" aria-expanded={forma === "smtp"} onClick={() => setForma(forma === "smtp" ? "" : "smtp")}>
        Outro e-mail
      </button>
    </Linha>
  );
}

function Google(props: { g: EstadoGoogle; carregar: Carregar<EstadoGoogle> }) {
  const { g, carregar } = props;
  const [cliente, setCliente] = useState({ id: "", segredo: "" });
  const [config, setConfig] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  const n = g.ferramentas.length;
  if (g.conectado)
    return (
      <Linha logo="google" nome="Gmail, Agenda e Drive" nota={`${g.conta?.email ?? "conectado"}, ${n === 1 ? "1 ferramenta" : `${n} ferramentas`}`} testar="google" erro={erro}>
        <Desconectar aoClicar={() => void fazer(async () => carregar(await pedir<EstadoGoogle>("/api/google/desconectar", {})))} />
      </Linha>
    );
  return (
    <Linha
      logo="google"
      nome="Gmail, Agenda e Drive"
      nota="pelos servidores MCP oficiais do Google, com o seu cliente OAuth"
      erro={erro}
      abaixo={
        config ? (
          <div className="formulario">
            <Campo rotulo="ID do cliente OAuth" valor={cliente.id} aoMudar={(id) => setCliente({ ...cliente, id })} />
            <Campo rotulo="Segredo" tipo="password" valor={cliente.segredo} aoMudar={(segredo) => setCliente({ ...cliente, segredo })} />
            <button
              type="button"
              className="botao-p"
              disabled={ocupado || !cliente.id.trim()}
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
        ) : null
      }
    >
      {g.cliente_configurado ? (
        <button type="button" className="botao" disabled={ocupado} onClick={() => void fazer(async () => abrirFora((await pedir<{ url: string }>("/api/google/entrar", {})).url))}>
          Entrar com o Google
        </button>
      ) : (
        <button type="button" className="botao" aria-expanded={config} onClick={() => setConfig(!config)}>
          Configurar
        </button>
      )}
    </Linha>
  );
}

function GitHub(props: { g: EstadoGitHub; carregar: Carregar<EstadoGitHub> }) {
  const { g, carregar } = props;
  const [token, setToken] = useState("");
  const [aberto, setAberto] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  if (g.conectado)
    return (
      <Linha logo="github" nome="GitHub" nota={`conta ${g.login ?? ""}`} testar="github" erro={erro}>
        <Desconectar aoClicar={() => void fazer(async () => carregar(await pedir<EstadoGitHub>("/api/github/desconectar", {})))} />
      </Linha>
    );
  return (
    <Linha
      logo="github"
      nome="GitHub"
      nota="issues, PRs e repositórios, com um token seu"
      erro={erro}
      abaixo={
        aberto ? (
          <div className="formulario">
            <Campo rotulo="Token (fine-grained)" tipo="password" valor={token} aoMudar={setToken} exemplo="github_pat_…" />
            <button type="button" className="botao-p" disabled={!token.trim() || ocupado} onClick={() => void fazer(async () => carregar(await pedir<EstadoGitHub>("/api/github/conectar", { token: token.trim() })))}>
              Conectar
            </button>
            <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">
              Criar um token
            </a>
          </div>
        ) : null
      }
    >
      <button type="button" className="botao" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        {aberto ? "Fechar" : "Conectar"}
      </button>
    </Linha>
  );
}

function Busca(props: { b: EstadoBusca; carregar: Carregar<EstadoBusca> }) {
  const { b, carregar } = props;
  const [chave, setChave] = useState("");
  const [aberto, setAberto] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  return (
    <Linha
      logo="busca"
      nome="Busca na web"
      nota={`funciona sem conta. Agora: ${b.fonte}`}
      testar="busca"
      erro={erro}
      abaixo={
        aberto && !b.conectada ? (
          <div className="formulario">
            <Campo rotulo="Chave da Tavily (opcional)" tipo="password" valor={chave} aoMudar={setChave} exemplo="tvly-…" />
            <button
              type="button"
              className="botao-p"
              disabled={!chave.trim() || ocupado}
              onClick={() =>
                void fazer(async () => {
                  await carregar(await pedir<EstadoBusca>("/api/busca/conectar", { chave: chave.trim() }));
                  setChave("");
                  setAberto(false);
                })
              }
            >
              Conectar
            </button>
          </div>
        ) : null
      }
    >
      {b.conectada ? (
        <Desconectar texto="Tirar a chave" aoClicar={() => void fazer(async () => carregar(await pedir<EstadoBusca>("/api/busca/desconectar", {})))} />
      ) : (
        <button type="button" className="texto-botao" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
          {aberto ? "Fechar" : "Usar uma chave"}
        </button>
      )}
    </Linha>
  );
}

const NOTA_DO_PRONTO: Record<string, string> = { notion: "lê e escreve páginas", slack: "lê canais e manda mensagens" };

/** Um servidor MCP: o Notion e o Slack (prontos para ligar) ou um que a pessoa adicionou. */
function Servidor(props: { nome: string; pronto?: EstadoMcp["prontos"][number]; servidor?: EstadoMcp["servidores"][number] | undefined; carregar: Carregar<EstadoMcp> }) {
  const { pronto, servidor: s, carregar } = props;
  const [cliente, setCliente] = useState({ id: "", segredo: "" });
  const [aberto, setAberto] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  const logo: NomeDoLogo = props.nome === "notion" || props.nome === "slack" ? props.nome : "mcp";
  const depois = async (r: EstadoMcp) => {
    await carregar(r);
    if (r.entrar) abrirFora(r.entrar);
  };
  const ligar = (extra: Record<string, string> = {}) =>
    void fazer(async () => depois(await pedir<EstadoMcp>("/api/mcp/adicionar", { nome: props.nome, tipo: "http", url: pronto?.url ?? "", oauth: true, ...extra })));
  const nome = pronto?.titulo ?? props.nome;
  const n = s?.ferramentas.length ?? 0;
  const nota = !s ? (NOTA_DO_PRONTO[props.nome] ?? "servidor MCP") : s.precisa_entrar ? "falta entrar na conta" : `${n === 1 ? "1 ferramenta" : `${n} ferramentas`}${pronto ? "" : ", servidor MCP"}`;
  return (
    <Linha
      logo={logo}
      nome={nome}
      nota={nota}
      erro={erro}
      testar={s && !s.precisa_entrar ? `mcp:${s.nome}` : undefined}
      abaixo={
        aberto && !s ? (
          <div className="formulario">
            <Campo rotulo={`Client ID do seu app do ${nome}`} valor={cliente.id} aoMudar={(id) => setCliente({ ...cliente, id })} />
            <Campo rotulo="Client Secret (se houver)" tipo="password" valor={cliente.segredo} aoMudar={(segredo) => setCliente({ ...cliente, segredo })} />
            <button type="button" className="botao-p" disabled={ocupado || !cliente.id.trim()} onClick={() => ligar({ cliente_id: cliente.id.trim(), cliente_segredo: cliente.segredo.trim() })}>
              Conectar
            </button>
          </div>
        ) : null
      }
    >
      {!s ? (
        <button type="button" className="botao" disabled={ocupado} aria-expanded={pronto?.clienteProprio ? aberto : undefined} onClick={() => (pronto?.clienteProprio ? setAberto(!aberto) : ligar())}>
          {aberto ? "Fechar" : "Conectar"}
        </button>
      ) : s.precisa_entrar ? (
        <button type="button" className="botao" disabled={ocupado} onClick={() => void fazer(async () => depois(await pedir<EstadoMcp>("/api/mcp/entrar", { nome: s.nome })))}>
          Entrar
        </button>
      ) : null}
      {s ? <Desconectar texto={pronto ? "Desconectar" : "Tirar"} aoClicar={() => void fazer(async () => carregar(await pedir<EstadoMcp>("/api/mcp/remover", { nome: s.nome })))} /> : null}
    </Linha>
  );
}

function NovoMcp(props: { carregar: Carregar<EstadoMcp> }) {
  const [novo, setNovo] = useState({ nome: "", tipo: "http" as "http" | "stdio", endereco: "" });
  const [aberto, setAberto] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  const adicionar = () =>
    void fazer(async () => {
      const [comando, ...args] = novo.endereco.trim().split(/\s+/);
      const corpo = novo.tipo === "http" ? { nome: novo.nome.trim(), tipo: "http", url: novo.endereco.trim(), oauth: true } : { nome: novo.nome.trim(), tipo: "stdio", comando, args };
      const r = await pedir<EstadoMcp>("/api/mcp/adicionar", corpo);
      await props.carregar(r);
      if (r.entrar) abrirFora(r.entrar);
      setNovo({ nome: "", tipo: "http", endereco: "" });
      setAberto(false);
    });
  return (
    <Linha
      logo="mcp"
      nome="Servidor MCP"
      nota="qualquer serviço que fale MCP, pelo endereço ou pelo comando"
      erro={erro}
      abaixo={
        aberto ? (
          <div className="formulario">
            <Campo rotulo="Nome" valor={novo.nome} aoMudar={(nome) => setNovo({ ...novo, nome })} />
            <label className="campo estreito">
              Tipo
              <select value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value as "http" | "stdio" })}>
                <option value="http">endereço (HTTP)</option>
                <option value="stdio">comando</option>
              </select>
            </label>
            <Campo rotulo={novo.tipo === "http" ? "Endereço" : "Comando"} valor={novo.endereco} aoMudar={(endereco) => setNovo({ ...novo, endereco })} exemplo={novo.tipo === "http" ? "https://…/mcp" : "npx servidor-mcp"} />
            <button type="button" className="botao-p" disabled={!novo.nome.trim() || !novo.endereco.trim() || ocupado} onClick={adicionar}>
              Adicionar
            </button>
          </div>
        ) : null
      }
    >
      <button type="button" className="botao" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        {aberto ? "Fechar" : "Adicionar"}
      </button>
    </Linha>
  );
}

/**
 * D129: o formulário de um fluxo do n8n. Ao editar, o nome fica (ele é o id da ferramenta e da
 * chave no cofre) e a chave em branco mantém a que já estava.
 */
function FormularioDoFluxo(props: { inicial?: FluxoNaTela; ocupado: boolean; aoSalvar: (corpo: Record<string, unknown>) => void }) {
  const i = props.inicial;
  const [f, setF] = useState({ nome: i?.nome ?? "", url: i?.url ?? "", descricao: i?.descricao ?? "", chave: "", confiavel: i?.confiavel ?? false });
  const salvar = () => props.aoSalvar({ nome: f.nome.trim(), url: f.url.trim(), descricao: f.descricao.trim(), confiavel: f.confiavel, ...(f.chave.trim() ? { chave: f.chave.trim() } : {}) });
  return (
    <div className="formulario">
      {i ? null : <Campo rotulo="Nome" valor={f.nome} aoMudar={(nome) => setF({ ...f, nome })} exemplo="Registrar pedido" />}
      <Campo rotulo="Endereço do webhook" valor={f.url} aoMudar={(url) => setF({ ...f, url })} exemplo="http://localhost:5678/webhook/…" />
      <Campo rotulo="O que faz (para a IA)" valor={f.descricao} aoMudar={(descricao) => setF({ ...f, descricao })} exemplo="registra o pedido na planilha" />
      <Campo rotulo={i?.com_chave ? "Chave (já guardada)" : "Chave (opcional)"} tipo="password" valor={f.chave} aoMudar={(chave) => setF({ ...f, chave })} exemplo={i?.com_chave ? "outra, para trocar" : undefined} />
      <label className="campo estreito">
        Cada chamada
        <select value={f.confiavel ? "sim" : "nao"} onChange={(e) => setF({ ...f, confiavel: e.target.value === "sim" })}>
          <option value="nao">pergunta antes</option>
          <option value="sim">vai sem perguntar</option>
        </select>
      </label>
      <button type="button" className="botao-p" disabled={props.ocupado || !f.nome.trim() || !f.url.trim()} onClick={salvar}>
        {i ? "Salvar" : "Adicionar"}
      </button>
    </div>
  );
}

function FluxoDoN8n(props: { f: FluxoNaTela; carregar: Carregar<EstadoFluxos> }) {
  const { f, carregar } = props;
  const [aberto, setAberto] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  const salvar = (corpo: Record<string, unknown>) =>
    void fazer(async () => {
      await carregar(await pedir<EstadoFluxos>("/api/fluxos/adicionar", corpo));
      setAberto(false);
    });
  return (
    <Linha
      logo="n8n"
      nome={f.nome}
      nota={`fluxo do n8n, ${f.confiavel ? "vai sem perguntar" : "pergunta antes de cada chamada"}`}
      erro={erro}
      abaixo={aberto ? <FormularioDoFluxo inicial={f} ocupado={ocupado} aoSalvar={salvar} /> : null}
    >
      <button type="button" className="botao" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        {aberto ? "Fechar" : "Editar"}
      </button>
      <Desconectar texto="Tirar" aoClicar={() => void fazer(async () => carregar(await pedir<EstadoFluxos>("/api/fluxos/remover", { id: f.id })))} />
    </Linha>
  );
}

function NovoFluxoDoN8n(props: { carregar: Carregar<EstadoFluxos> }) {
  const [aberto, setAberto] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  const adicionar = (corpo: Record<string, unknown>) =>
    void fazer(async () => {
      await props.carregar(await pedir<EstadoFluxos>("/api/fluxos/adicionar", corpo));
      setAberto(false);
    });
  return (
    <Linha logo="n8n" nome="Fluxo do n8n" nota="uma etapa chama um fluxo seu pelo webhook dele e usa a resposta" erro={erro} abaixo={aberto ? <FormularioDoFluxo ocupado={ocupado} aoSalvar={adicionar} /> : null}>
      <button type="button" className="botao" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        {aberto ? "Fechar" : "Adicionar"}
      </button>
    </Linha>
  );
}
