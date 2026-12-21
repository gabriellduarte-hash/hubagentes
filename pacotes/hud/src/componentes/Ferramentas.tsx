/**
 * D117: a página Ferramentas: o que as IAs usam além da pasta da conversa. D131: uma galeria, como a
 * do ChatGPT (a busca, o "Adicionar", as conectadas com as ações em ícones e as que dá para conectar,
 * com o "+"), e uma página para cada uma, como a do Claude: o que entra, como conectar, para onde os
 * dados vão, o que pede confirmação e exemplos que abrem uma conversa nova.
 * Enviar algo para fora sempre pede a confirmação da pessoa, em qualquer uma delas.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { abrirFora, mensagemDe, pedir } from "../api";
import { useLoja } from "../loja";
import { Acao, Acoes, Mais, SemAcao } from "./Acoes";
import { Desenho } from "./icones";
import { Logo, type NomeDoLogo } from "./Logo";
import { Menu, Opcao } from "./Menu";
import { semAcento } from "./Paginas";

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


// ───────────── o catálogo ─────────────

type Id = "google" | "email" | "github" | "busca" | "notion" | "slack" | "mcp" | "n8n";

interface DoCatalogo {
  nome: string;
  logo: NomeDoLogo;
  /** A linha da galeria. */
  curta: string;
  /** A linha embaixo do nome, na página dela. */
  linha: string;
  sobre: string;
  /** Os serviços que entram (o endereço e o login); as ferramentas aparecem depois de conectar. */
  entra?: { chave: string; nome: string; endereco?: string; login: string }[];
  de: string;
  dados: string;
  confirmacao: string;
  login: string;
  categoria: string;
  links: { rotulo: string; url: string }[];
  experimente: string[];
  relacionadas: Id[];
}

/** A ordem da galeria. */
const ORDEM: Id[] = ["google", "email", "github", "busca", "notion", "slack", "mcp", "n8n"];

const CATALOGO: Record<Id, DoCatalogo> = {
  google: {
    nome: "Gmail, Agenda e Drive",
    logo: "google",
    curta: "servidores MCP oficiais do Google",
    linha: "Do Google, pelos servidores MCP oficiais. E-mails, eventos e arquivos.",
    sobre:
      "As IAs leem e escrevem no seu Gmail, na sua Agenda e no seu Drive pelos servidores MCP oficiais do Google. O login usa um cliente OAuth seu, do tipo App para computador, criado uma vez no Google Cloud: como o cliente é seu e só serve para a sua conta, o Google não pede verificação.",
    entra: [
      { chave: "gmail", nome: "Gmail", endereco: "https://gmailmcp.googleapis.com/mcp/v1", login: "obrigatório, com o seu cliente OAuth" },
      { chave: "agenda", nome: "Agenda", endereco: "https://calendarmcp.googleapis.com/mcp/v1", login: "obrigatório, com o seu cliente OAuth" },
      { chave: "drive", nome: "Drive", endereco: "https://drivemcp.googleapis.com/mcp/v1", login: "obrigatório, com o seu cliente OAuth" },
    ],
    de: "Google",
    dados: "Os servidores do Google (gmailmcp, calendarmcp e drivemcp.googleapis.com), direto deste computador.",
    confirmacao: "Ler vai sem perguntar. Enviar, mudar ou apagar algo pede a sua confirmação, a cada vez.",
    login: "A sua conta Google, com o seu cliente OAuth.",
    categoria: "E-mail e agenda",
    links: [{ rotulo: "Os acessos da sua conta Google", url: "https://myaccount.google.com/permissions" }],
    experimente: [
      "Liste os e-mails não lidos de hoje e resuma os importantes.",
      "Veja a minha agenda de amanhã e sugira um horário livre de uma hora.",
      "Procure no Drive a planilha de vendas mais recente e faça um resumo.",
    ],
    relacionadas: ["email", "slack", "notion", "mcp"],
  },
  email: {
    nome: "E-mail",
    logo: "gmail",
    curta: "a IA manda e-mails em seu nome",
    linha: "Pela sua conta: o Gmail (entrar com o Google) ou outro e-mail (SMTP).",
    sobre:
      "Com uma conta conectada, as etapas mandam e-mails em seu nome: um relatório pronto, um aviso, um anexo. Cada envio mostra o destinatário e o texto e espera a sua confirmação.",
    de: "O seu provedor de e-mail",
    dados: "O servidor da sua conta de e-mail (o do Google, ou o SMTP que você informar).",
    confirmacao: "Todo envio pede a sua confirmação, com o destinatário e o texto.",
    login: "Entrar com o Google, ou o usuário e uma senha de app (SMTP).",
    categoria: "E-mail e agenda",
    links: [{ rotulo: "Senhas de app do Google", url: "https://myaccount.google.com/apppasswords" }],
    experimente: ["Monte um resumo dos arquivos desta pasta e mande para o meu e-mail.", "Quando o relatório ficar pronto, mande por e-mail com o PDF anexo."],
    relacionadas: ["google", "slack"],
  },
  github: {
    nome: "GitHub",
    logo: "github",
    curta: "issues, PRs e repositórios, com um token seu",
    linha: "Pelo seu token: repositórios, issues e pull requests.",
    sobre: "As etapas leem os seus repositórios, issues e pull requests, e podem abrir uma issue, comentar ou criar um pull request. O token fica no cofre do sistema.",
    de: "GitHub",
    dados: "A API do GitHub (api.github.com).",
    confirmacao: "Ler vai sem perguntar. Abrir uma issue, comentar ou criar um pull request pede a sua confirmação.",
    login: "Um token fine-grained seu.",
    categoria: "Código",
    links: [{ rotulo: "Criar um token no GitHub", url: "https://github.com/settings/personal-access-tokens/new" }],
    experimente: ["Liste as issues abertas do meu repositório e agrupe por assunto.", "Resuma o que mudou nos últimos pull requests."],
    relacionadas: ["mcp", "n8n"],
  },
  busca: {
    nome: "Busca na web",
    logo: "busca",
    curta: "funciona sem conta",
    linha: "Pesquisa na web e cita as fontes. Funciona sem conta.",
    sobre:
      "As IAs pesquisam na web e leem as páginas que acharem. Sem conta, o hub usa a Tavily no modo sem chave e, de reserva, o DuckDuckGo. Com uma chave sua da Tavily, vale a cota da sua conta.",
    de: "Tavily, com o DuckDuckGo de reserva",
    dados: "Só o texto da busca sai do computador (para a Tavily ou o DuckDuckGo). As páginas são lidas daqui mesmo.",
    confirmacao: "Pesquisar vai sem perguntar.",
    login: "Nenhum. A chave da Tavily é opcional.",
    categoria: "Pesquisa",
    links: [{ rotulo: "Criar uma chave na Tavily", url: "https://app.tavily.com" }],
    experimente: ["Pesquise as novidades desta semana sobre IA e faça um resumo com as fontes."],
    relacionadas: ["github", "google"],
  },
  notion: {
    nome: "Notion",
    logo: "notion",
    curta: "lê e escreve páginas",
    linha: "Pelo servidor MCP oficial do Notion.",
    sobre: "As etapas leem e escrevem páginas e bancos de dados do seu Notion. O login abre no navegador, na sua conta do Notion.",
    entra: [{ chave: "notion", nome: "Notion", endereco: "https://mcp.notion.com/mcp", login: "obrigatório, na sua conta do Notion" }],
    de: "Notion",
    dados: "O servidor MCP do Notion (mcp.notion.com).",
    confirmacao: "Cada uso pede a sua confirmação.",
    login: "A sua conta do Notion.",
    categoria: "Documentos",
    links: [],
    experimente: ["Crie uma página no Notion com as notas desta conversa.", "Resuma a página de planejamento do Notion."],
    relacionadas: ["slack", "google", "mcp"],
  },
  slack: {
    nome: "Slack",
    logo: "slack",
    curta: "lê canais e manda mensagens",
    linha: "Pelo servidor MCP oficial do Slack, com um app seu.",
    sobre: "As etapas leem canais e mandam mensagens no seu Slack. O Slack pede um app seu (o Client ID e o Client Secret dele); depois, o login abre no navegador.",
    entra: [{ chave: "slack", nome: "Slack", endereco: "https://mcp.slack.com/mcp", login: "obrigatório, com o seu app do Slack" }],
    de: "Slack",
    dados: "O servidor MCP do Slack (mcp.slack.com).",
    confirmacao: "Cada uso pede a sua confirmação.",
    login: "A sua conta do Slack, pelo seu app.",
    categoria: "Mensagens",
    links: [{ rotulo: "Criar o app do Slack", url: "https://api.slack.com/apps" }],
    experimente: ["Resuma as mensagens de hoje do canal #geral.", "Avise no Slack que o relatório ficou pronto."],
    relacionadas: ["notion", "email", "google"],
  },
  mcp: {
    nome: "Servidor MCP",
    logo: "mcp",
    curta: "qualquer serviço que fale MCP",
    linha: "Pelo endereço (HTTP) ou pelo comando que abre o servidor.",
    sobre:
      "Um servidor MCP dá ferramentas novas às IAs: um banco de dados, uma planilha, um sistema da empresa. O hub conecta pelo endereço (com login, quando o servidor pede) ou roda o comando neste computador.",
    de: "Quem fez o servidor",
    dados: "O endereço do servidor, ou o programa que o comando abre neste computador.",
    confirmacao: "Cada uso pede a sua confirmação.",
    login: "O que o servidor pedir.",
    categoria: "Desenvolvimento",
    links: [{ rotulo: "O que é o MCP", url: "https://modelcontextprotocol.io" }],
    experimente: [],
    relacionadas: ["n8n", "notion", "slack"],
  },
  n8n: {
    nome: "Fluxo do n8n",
    logo: "n8n",
    curta: "uma etapa chama um fluxo seu",
    linha: "Pelo webhook do fluxo; a etapa usa a resposta.",
    sobre:
      "Uma etapa chama um fluxo do seu n8n pelo webhook dele e usa a resposta: registrar um pedido numa planilha, avisar um sistema, buscar um dado. O contrário também vale: um fluxo pode começar uma tarefa do hub, pelo gatilho de webhook dela.",
    de: "n8n",
    dados: "O endereço do webhook que você informar.",
    confirmacao: "Cada chamada pede a sua confirmação, a não ser que você marque o fluxo para ir sem perguntar.",
    login: "Uma chave opcional, que vai no cabeçalho do webhook.",
    categoria: "Automação",
    links: [{ rotulo: "A documentação do n8n", url: "https://docs.n8n.io" }],
    experimente: ["Chame o fluxo do n8n para registrar este pedido na planilha."],
    relacionadas: ["mcp", "github"],
  },
};

interface Estados {
  email: EstadoEmail | null;
  carregarEmail: Carregar<EstadoEmail>;
  google: EstadoGoogle | null;
  carregarGoogle: Carregar<EstadoGoogle>;
  github: EstadoGitHub | null;
  carregarGitHub: Carregar<EstadoGitHub>;
  busca: EstadoBusca | null;
  carregarBusca: Carregar<EstadoBusca>;
  mcp: EstadoMcp | null;
  carregarMcp: Carregar<EstadoMcp>;
  fluxos: EstadoFluxos | null;
  carregarFluxos: Carregar<EstadoFluxos>;
}

const servidorDe = (est: Estados, nome: string) => est.mcp?.servidores.find((s) => s.nome === nome);

/** Já está na lista das conectadas (o Notion e o Slack, mesmo esperando o login). */
function conectada(id: Id, est: Estados): boolean {
  switch (id) {
    case "google":
      return !!est.google?.conectado;
    case "email":
      return !!est.email?.conectada;
    case "github":
      return !!est.github?.conectado;
    case "busca":
      return !!est.busca;
    case "notion":
    case "slack":
      return !!servidorDe(est, id);
    default:
      return false;
  }
}

/** O hub respondeu sobre ela (sem resposta, a ferramenta não aparece). */
function existe(id: Id, est: Estados): boolean {
  if (id === "notion" || id === "slack") return !!est.mcp?.prontos.some((p) => p.nome === id);
  if (id === "mcp") return !!est.mcp;
  if (id === "n8n") return !!est.fluxos;
  return !!{ google: est.google, email: est.email, github: est.github, busca: est.busca }[id];
}

const irPara = (id: Id) => useLoja.getState().irPara({ tela: "ferramenta", id });
const contagem = (n: number) => (n === 1 ? "1 ferramenta" : `${n} ferramentas`);

// ───────────── a página ─────────────

export function Ferramentas() {
  const rota = useLoja((s) => s.rota);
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

  const est: Estados = { email, carregarEmail, google, carregarGoogle, github, carregarGitHub, busca, carregarBusca, mcp, carregarMcp, fluxos, carregarFluxos };
  if (rota.tela === "ferramenta" && rota.id in CATALOGO) return <Detalhe key={rota.id} id={rota.id as Id} est={est} />;
  return <Galeria est={est} />;
}

function Galeria(props: { est: Estados }) {
  const { est } = props;
  const [busca, setBusca] = useState("");
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean);
  const casa = (...textos: string[]) => palavras.every((p) => semAcento(textos.join(" ")).includes(p));

  const ligadas: ReactNode[] = [];
  for (const id of ORDEM) {
    if (existe(id, est) && conectada(id, est) && casa(CATALOGO[id].nome, CATALOGO[id].curta)) ligadas.push(<Conectada key={id} id={id} est={est} />);
  }
  for (const s of est.mcp?.servidores ?? []) {
    if (!est.mcp?.prontos.some((p) => p.nome === s.nome) && casa(s.nome, "servidor mcp")) ligadas.push(<ServidorProprio key={`mcp:${s.nome}`} s={s} est={est} />);
  }
  for (const f of est.fluxos?.fluxos ?? []) if (casa(f.nome, "fluxo n8n", f.descricao)) ligadas.push(<FluxoDoN8n key={`fluxo:${f.id}`} f={f} est={est} />);
  const para = ORDEM.filter((id) => existe(id, est) && !conectada(id, est) && casa(CATALOGO[id].nome, CATALOGO[id].curta));

  return (
    <div className="rolo">
      <div className="pagina">
        <div className="pagina-cab">
          <h1>Ferramentas</h1>
          <input className="busca busca-pilula" type="search" aria-label="Procurar ferramentas" placeholder="Procurar ferramentas" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <Menu rotulo="Adicionar uma ferramenta" botao={{ texto: "Adicionar", classe: "botao-suave", seta: true }}>
            {(fechar) => (
              <>
                <Opcao
                  nome="Servidor MCP"
                  nota="endereço ou comando"
                  aoEscolher={() => {
                    fechar();
                    irPara("mcp");
                  }}
                />
                <Opcao
                  nome="Fluxo do n8n"
                  nota="pelo webhook"
                  aoEscolher={() => {
                    fechar();
                    irPara("n8n");
                  }}
                />
              </>
            )}
          </Menu>
        </div>
        <p className="prosa">O que as IAs usam além da pasta da conversa. Enviar algo para fora sempre pede a sua confirmação.</p>
        {ligadas.length ? (
          <section className="grupo" aria-label="Conectadas">
            <h2>
              Conectadas <span className="contagem">{ligadas.length}</span>
            </h2>
            <ul className="galeria">{ligadas}</ul>
          </section>
        ) : null}
        {para.length ? (
          <section className="grupo" aria-label="Para conectar">
            <h2>Para conectar</h2>
            <ul className="galeria">
              {para.map((id) => (
                <ParaConectar key={id} id={id} />
              ))}
            </ul>
          </section>
        ) : null}
        {busca && !ligadas.length && !para.length ? <p className="vazio">Nenhuma ferramenta com "{busca}".</p> : null}
      </div>
    </div>
  );
}

// ───────────── os cartões da galeria ─────────────

function Cartao(props: {
  logo: NomeDoLogo;
  nome: string;
  sub: ReactNode;
  /** Abre a página dela. */
  aoAbrir?: (() => void) | undefined;
  acoes?: ReactNode;
  teste?: { texto: string; tom: string } | undefined;
  erro?: string | undefined;
  abaixo?: ReactNode;
}) {
  return (
    <li className={`cel${props.abaixo ? " cel-aberta" : ""}`}>
      <div className="cel-linha">
        <span className="tile">
          <Logo nome={props.logo} tam={22} />
        </span>
        {props.aoAbrir ? (
          <button type="button" className="cel-nome cel-abrir" onClick={props.aoAbrir}>
            <span>{props.nome}</span>
            <span className="cel-sub">{props.sub}</span>
          </button>
        ) : (
          <div className="cel-nome">
            {props.nome}
            <div className="cel-sub">{props.sub}</div>
          </div>
        )}
        {props.acoes}
      </div>
      {props.teste ? (
        <div className={`linha-teste ${props.teste.tom}`} role="status">
          {props.teste.texto}
        </div>
      ) : null}
      {props.erro ? <div className="erro-texto">{props.erro}</div> : null}
      {props.abaixo}
    </li>
  );
}

/** O teste de uma conexão: a resposta fica numa linha embaixo dela. */
function useTeste(id: string) {
  const [teste, setTeste] = useState<{ texto: string; tom: string } | undefined>();
  const testar = async () => {
    setTeste({ texto: "testando…", tom: "fraco" });
    try {
      const r = await pedir<{ ok: boolean; detalhe: string }>(`/api/conexoes/${encodeURIComponent(id)}/testar`, {});
      setTeste({ texto: r.ok ? `funcionou: ${r.detalhe}` : r.detalhe, tom: r.ok ? "vivo" : "erro" });
    } catch (e) {
      setTeste({ texto: mensagemDe(e), tom: "erro" });
    }
  };
  return { teste, testar, testando: teste?.texto === "testando…" };
}

function ParaConectar(props: { id: Id }) {
  const info = CATALOGO[props.id];
  const adicionar = props.id === "mcp" || props.id === "n8n";
  return (
    <Cartao
      logo={info.logo}
      nome={info.nome}
      sub={info.curta}
      aoAbrir={() => irPara(props.id)}
      acoes={<Mais dica={adicionar ? "Adicionar" : "Conectar"} de={info.nome} aoClicar={() => irPara(props.id)} />}
    />
  );
}

/** Uma ferramenta do catálogo, conectada: Testar, um ajuste (ou entrar) e Desconectar, nas mesmas colunas. */
function Conectada(props: { id: Id; est: Estados }) {
  const { id, est } = props;
  const info = CATALOGO[id];
  const s = id === "notion" || id === "slack" ? servidorDe(est, id) : undefined;
  const { teste, testar, testando } = useTeste(s ? `mcp:${s.nome}` : id);
  const { erro, ocupado, fazer } = useAcao();
  const [ajuste, setAjuste] = useState(false);
  const precisaEntrar = !!s?.precisa_entrar;
  const gmail = id === "email" && (est.email?.conta?.tipo === "google" || /gmail|googlemail/i.test(est.email?.conta?.host ?? ""));

  const sub =
    id === "email"
      ? `envia como ${est.email?.conta?.usuario ?? "a sua conta"}`
      : id === "google"
        ? `${est.google?.conta?.email ?? "conectado"}, ${contagem(est.google?.ferramentas.length ?? 0)}`
        : id === "github"
          ? `conta ${est.github?.login ?? ""}`
          : id === "busca"
            ? `funciona sem conta. Agora: ${est.busca?.fonte ?? ""}`
            : precisaEntrar
              ? "falta entrar na conta"
              : contagem(s?.ferramentas.length ?? 0);

  const desconectar = (): (() => Promise<void>) | undefined => {
    if (id === "email") return async () => est.carregarEmail(await pedir<EstadoEmail>("/api/email/desconectar", {}));
    if (id === "google") return async () => est.carregarGoogle(await pedir<EstadoGoogle>("/api/google/desconectar", {}));
    if (id === "github") return async () => est.carregarGitHub(await pedir<EstadoGitHub>("/api/github/desconectar", {}));
    if (id === "busca") return est.busca?.conectada ? async () => est.carregarBusca(await pedir<EstadoBusca>("/api/busca/desconectar", {})) : undefined;
    if (s) return async () => est.carregarMcp(await pedir<EstadoMcp>("/api/mcp/remover", { nome: s.nome }));
    return undefined;
  };
  const tirar = desconectar();
  const entrar = async () => {
    const r = await pedir<EstadoMcp>("/api/mcp/entrar", { nome: s!.nome });
    await est.carregarMcp(r);
    if (r.entrar) abrirFora(r.entrar);
  };

  return (
    <Cartao
      logo={gmail ? "gmail" : id === "email" ? "email" : info.logo}
      nome={info.nome}
      sub={sub}
      aoAbrir={() => irPara(id)}
      teste={teste}
      erro={erro}
      acoes={
        <Acoes>
          {precisaEntrar ? <SemAcao /> : <Acao icone="testar" dica={testando ? "Testando…" : "Testar"} de={info.nome} desativado={testando} aoClicar={() => void testar()} />}
          {precisaEntrar ? (
            <Acao icone="abrir" dica="Entrar na conta" de={info.nome} desativado={ocupado} aoClicar={() => void fazer(entrar)} />
          ) : id === "busca" && !est.busca?.conectada ? (
            <Acao icone="ajustes" dica="Usar uma chave da Tavily" aberto={ajuste} aoClicar={() => setAjuste(!ajuste)} />
          ) : (
            <SemAcao />
          )}
          {tirar ? (
            <Acao icone="desconectar" dica={id === "busca" ? "Tirar a chave da Tavily" : "Desconectar"} de={info.nome} tom="perigo" desativado={ocupado} aoClicar={() => void fazer(tirar)} />
          ) : (
            <SemAcao />
          )}
        </Acoes>
      }
      abaixo={ajuste && id === "busca" && est.busca ? <ConectarBusca b={est.busca} carregar={est.carregarBusca} aoConectar={() => setAjuste(false)} /> : null}
    />
  );
}

/** Um servidor MCP que a pessoa adicionou. */
function ServidorProprio(props: { s: EstadoMcp["servidores"][number]; est: Estados }) {
  const { s, est } = props;
  const { teste, testar, testando } = useTeste(`mcp:${s.nome}`);
  const { erro, ocupado, fazer } = useAcao();
  const entrar = async () => {
    const r = await pedir<EstadoMcp>("/api/mcp/entrar", { nome: s.nome });
    await est.carregarMcp(r);
    if (r.entrar) abrirFora(r.entrar);
  };
  return (
    <Cartao
      logo="mcp"
      nome={s.nome}
      sub={s.precisa_entrar ? "falta entrar na conta" : `${contagem(s.ferramentas.length)}, servidor MCP`}
      teste={teste}
      erro={erro}
      acoes={
        <Acoes>
          {s.precisa_entrar ? <SemAcao /> : <Acao icone="testar" dica={testando ? "Testando…" : "Testar"} de={s.nome} desativado={testando} aoClicar={() => void testar()} />}
          {s.precisa_entrar ? <Acao icone="abrir" dica="Entrar na conta" de={s.nome} desativado={ocupado} aoClicar={() => void fazer(entrar)} /> : <SemAcao />}
          <Acao icone="tirar" dica="Tirar" de={s.nome} tom="perigo" desativado={ocupado} aoClicar={() => void fazer(async () => est.carregarMcp(await pedir<EstadoMcp>("/api/mcp/remover", { nome: s.nome })))} />
        </Acoes>
      }
    />
  );
}

function FluxoDoN8n(props: { f: FluxoNaTela; est: Estados }) {
  const { f, est } = props;
  const [aberto, setAberto] = useState(false);
  const { erro, ocupado, fazer } = useAcao();
  const salvar = (corpo: Record<string, unknown>) =>
    void fazer(async () => {
      await est.carregarFluxos(await pedir<EstadoFluxos>("/api/fluxos/adicionar", corpo));
      setAberto(false);
    });
  return (
    <Cartao
      logo="n8n"
      nome={f.nome}
      sub={`fluxo do n8n, ${f.confiavel ? "vai sem perguntar" : "pergunta antes"}`}
      erro={erro}
      acoes={
        <Acoes>
          <SemAcao />
          <Acao icone="editar" dica={aberto ? "Fechar" : "Editar"} de={f.nome} aberto={aberto} aoClicar={() => setAberto(!aberto)} />
          <Acao icone="tirar" dica="Tirar" de={f.nome} tom="perigo" desativado={ocupado} aoClicar={() => void fazer(async () => est.carregarFluxos(await pedir<EstadoFluxos>("/api/fluxos/remover", { id: f.id })))} />
        </Acoes>
      }
      abaixo={aberto ? <FormularioDoFluxo inicial={f} ocupado={ocupado} aoSalvar={salvar} /> : null}
    />
  );
}

// ───────────── a página de uma ferramenta ─────────────

function Detalhe(props: { id: Id; est: Estados }) {
  const { id, est } = props;
  const info = CATALOGO[id];
  const ligada = conectada(id, est);
  const adicionar = id === "mcp" || id === "n8n";
  const como = useRef<HTMLElement>(null);
  const escrever = useLoja((s) => s.escrever);
  const irParaComo = () => {
    como.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    como.current?.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
  };
  /** As ferramentas que o hub já leu deste serviço (depois de conectar). */
  const ferramentasDe = (chave: string): string[] | undefined => {
    if (id === "google") return est.google?.conectado ? est.google.ferramentas.filter((f) => f.servico === chave).map((f) => f.nome) : undefined;
    const s = servidorDe(est, chave);
    return s && !s.precisa_entrar ? s.ferramentas : undefined;
  };
  const adicionados =
    id === "mcp"
      ? (est.mcp?.servidores ?? []).filter((s) => !est.mcp?.prontos.some((p) => p.nome === s.nome)).map((s) => <ServidorProprio key={s.nome} s={s} est={est} />)
      : id === "n8n"
        ? (est.fluxos?.fluxos ?? []).map((f) => <FluxoDoN8n key={f.id} f={f} est={est} />)
        : [];
  const conectar = conectorDe(id, est);

  return (
    <div className="rolo">
      <div className="pagina detalhe">
        <button type="button" className="voltar" onClick={() => useLoja.getState().irPara({ tela: "ferramentas" })}>
          <Desenho nome="voltar" tam={16} /> Ferramentas
        </button>
        <div className="detalhe-cab">
          <span className="tile grande">
            <Logo nome={info.logo} tam={34} />
          </span>
          <div className="detalhe-titulo">
            <h1>{info.nome}</h1>
            <p>{info.linha}</p>
          </div>
          {ligada && !adicionar ? (
            <span className="selo vivo">{id === "busca" ? "pronta" : "conectada"}</span>
          ) : conectar ? (
            <button type="button" className="botao-verde" onClick={irParaComo}>
              {adicionar ? "Adicionar" : "Conectar"}
            </button>
          ) : null}
        </div>
        <div className="detalhe-corpo">
          <div className="detalhe-texto">
            <p className="prosa">{info.sobre}</p>
            {ligada && !adicionar ? (
              <ul className="galeria uma">
                <Conectada id={id} est={est} />
              </ul>
            ) : null}
            {adicionados.length ? (
              <section className="detalhe-secao" aria-label="Adicionados">
                <h2>Adicionados</h2>
                <ul className="galeria uma">{adicionados}</ul>
              </section>
            ) : null}
            {info.entra ? (
              <section className="detalhe-secao" aria-label="O que entra">
                <h2>O que entra</h2>
                <div className="caixa-entra">
                  {info.entra.map((e, i) => {
                    const lista = ferramentasDe(e.chave);
                    return (
                      <details key={e.chave} open={i === 0}>
                        <summary>
                          <Desenho nome="baixo" tam={14} /> {e.nome}
                        </summary>
                        <dl>
                          {e.endereco ? (
                            <>
                              <dt>Endereço</dt>
                              <dd className="endereco">
                                <code>{e.endereco}</code>
                                <Acao icone="copiar" dica="Copiar o endereço" aoClicar={() => void navigator.clipboard?.writeText(e.endereco!)} />
                              </dd>
                            </>
                          ) : null}
                          <dt>Ferramentas</dt>
                          <dd>{lista ? (lista.length ? lista.join(", ") : "nenhuma ainda") : "a lista aparece depois de conectar"}</dd>
                          <dt>Login</dt>
                          <dd>{e.login}</dd>
                        </dl>
                      </details>
                    );
                  })}
                </div>
              </section>
            ) : null}
            {conectar && (!ligada || adicionar || id === "busca") ? (
              <section className="detalhe-secao" aria-label={adicionar ? "Adicionar" : "Como conectar"} ref={como}>
                <h2>{adicionar ? "Adicionar" : id === "busca" ? "Usar uma chave da Tavily (opcional)" : "Como conectar"}</h2>
                {conectar}
              </section>
            ) : null}
            {info.experimente.length ? (
              <section className="detalhe-secao" aria-label="Experimente">
                <h2>Experimente</h2>
                <div className="exemplos">
                  {info.experimente.map((t) => (
                    <button key={t} type="button" className="exemplo" title="Abrir uma conversa com este pedido" onClick={() => escrever(t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
          <aside className="detalhe-lado" aria-label={`Sobre: ${info.nome}`}>
            <dl>
              <dt>Quem faz</dt>
              <dd>{info.de}</dd>
              <dt>Para onde os dados vão</dt>
              <dd>{info.dados}</dd>
              <dt>Confirmação</dt>
              <dd>{info.confirmacao}</dd>
              <dt>Login</dt>
              <dd>{info.login}</dd>
              <dt>Categoria</dt>
              <dd>
                <span className="chip">{info.categoria}</span>
              </dd>
            </dl>
            {info.links.length || (id === "google" && est.google) ? (
              <>
                <h3>Mais informações</h3>
                <ul className="links-lado">
                  {id === "google" && est.google ? (
                    <li>
                      <button type="button" className="link" onClick={() => abrirFora(est.google!.configuracao_rapida)}>
                        Criar o cliente no Google Cloud
                      </button>
                    </li>
                  ) : null}
                  {info.links.map((l) => (
                    <li key={l.url}>
                      <button type="button" className="link" onClick={() => abrirFora(l.url)}>
                        {l.rotulo}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </aside>
        </div>
        <section className="grupo" aria-label="Relacionadas">
          <h2>Relacionadas</h2>
          <ul className="galeria">
            {info.relacionadas.filter((r) => existe(r, est)).map((r) => (conectada(r, est) ? <Conectada key={r} id={r} est={est} /> : <ParaConectar key={r} id={r} />))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/** O "Como conectar" de cada ferramenta (sem resposta do hub, nada). */
function conectorDe(id: Id, est: Estados): ReactNode {
  switch (id) {
    case "google":
      return est.google ? <ConectarGoogle g={est.google} carregar={est.carregarGoogle} /> : null;
    case "email":
      return est.email ? <ConectarEmail e={est.email} carregar={est.carregarEmail} /> : null;
    case "github":
      return est.github ? <ConectarGitHub carregar={est.carregarGitHub} /> : null;
    case "busca":
      return est.busca && !est.busca.conectada ? <ConectarBusca b={est.busca} carregar={est.carregarBusca} /> : null;
    case "notion":
    case "slack": {
      const pronto = est.mcp?.prontos.find((p) => p.nome === id);
      return pronto ? <ConectarPronto pronto={pronto} carregar={est.carregarMcp} /> : null;
    }
    case "mcp":
      return est.mcp ? <NovoMcp carregar={est.carregarMcp} /> : null;
    case "n8n":
      return est.fluxos ? <NovoFluxoDoN8n carregar={est.carregarFluxos} /> : null;
  }
}

// ───────────── como conectar ─────────────

function Campo(props: { rotulo: string; valor: string; aoMudar: (v: string) => void; tipo?: string; exemplo?: string }) {
  return (
    <label className="campo">
      {props.rotulo}
      <input type={props.tipo ?? "text"} autoComplete="off" value={props.valor} placeholder={props.exemplo} onChange={(e) => props.aoMudar(e.target.value)} />
    </label>
  );
}


/** Um passo do "Como conectar": o número, o que fazer e o que ajuda. */
function Passo(props: { n: number; titulo: string; texto?: string; children?: ReactNode }) {
  return (
    <li className="passo-conectar">
      <span className="posicao" aria-hidden="true">
        {props.n}
      </span>
      <div>
        <strong>{props.titulo}</strong>
        {props.texto ? <p>{props.texto}</p> : null}
        {props.children}
      </div>
    </li>
  );
}

function ConectarGoogle(props: { g: EstadoGoogle; carregar: Carregar<EstadoGoogle> }) {
  const { g, carregar } = props;
  const [cliente, setCliente] = useState({ id: "", segredo: "" });
  const { erro, ocupado, fazer } = useAcao();
  return (
    <>
      <ol className="passos-conectar">
        <Passo n={1} titulo="Crie o cliente OAuth no Google Cloud" texto="Do tipo App para computador. A página abre já com as APIs certas.">
          <button type="button" className="link" onClick={() => abrirFora(g.configuracao_rapida)}>
            Abrir o Google Cloud
          </button>
        </Passo>
        <Passo n={2} titulo="Cole o Client ID e o Client Secret" texto="O segredo fica no cofre do sistema, nunca num arquivo.">
          {g.cliente_configurado ? <p className="vivo">Cliente salvo. Para trocar, cole outro.</p> : null}
          <div className="formulario">
            <Campo rotulo="Client ID" valor={cliente.id} aoMudar={(id) => setCliente({ ...cliente, id })} />
            <Campo rotulo="Client Secret" tipo="password" valor={cliente.segredo} aoMudar={(segredo) => setCliente({ ...cliente, segredo })} />
            <button
              type="button"
              className="botao"
              disabled={ocupado || !cliente.id.trim()}
              onClick={() =>
                void fazer(async () => {
                  await carregar(await pedir<EstadoGoogle>("/api/google/cliente", { id: cliente.id.trim(), segredo: cliente.segredo.trim() }));
                  setCliente({ id: "", segredo: "" });
                })
              }
            >
              Salvar
            </button>
          </div>
        </Passo>
        <Passo n={3} titulo="Entre com a sua conta Google" texto="O login abre no navegador. Depois, volte para cá.">
          <button type="button" className="botao-verde" disabled={ocupado || !g.cliente_configurado} onClick={() => void fazer(async () => abrirFora((await pedir<{ url: string }>("/api/google/entrar", {})).url))}>
            Entrar com o Google
          </button>
        </Passo>
      </ol>
      {erro ? <div className="erro-texto">{erro}</div> : null}
    </>
  );
}

function ConectarEmail(props: { e: EstadoEmail; carregar: Carregar<EstadoEmail> }) {
  const { e, carregar } = props;
  const [campos, setCampos] = useState({ host: "", porta: "465", usuario: "", senha: "", id: "", segredo: "" });
  const { erro, ocupado, fazer } = useAcao();
  const campo = (k: keyof typeof campos, rotulo: string, tipo?: string) => <Campo rotulo={rotulo} valor={campos[k]} aoMudar={(v) => setCampos({ ...campos, [k]: v })} {...(tipo ? { tipo } : {})} />;
  const comGoogle = e.google.configurado || e.google.embutido;
  return (
    <>
      <div className="formas">
        <div className="forma">
          <h3>Gmail</h3>
          {comGoogle ? (
            <>
              <p>O login abre no navegador, na sua conta Google.</p>
              <button type="button" className="botao-verde" disabled={ocupado} onClick={() => void fazer(async () => abrirFora((await pedir<{ url: string }>("/api/email/google/entrar", {})).url))}>
                Entrar com o Google
              </button>
            </>
          ) : (
            <>
              <p>Precisa de um cliente OAuth seu (do Google Cloud). Depois, o login abre no navegador.</p>
              <div className="formulario">
                {campo("id", "ID do cliente OAuth")}
                {campo("segredo", "Segredo (se houver)", "password")}
                <button
                  type="button"
                  className="botao"
                  disabled={ocupado || !campos.id.trim()}
                  onClick={() =>
                    void fazer(async () => {
                      await pedir("/api/email/google/cliente", { id: campos.id.trim(), segredo: campos.segredo.trim() });
                      await carregar();
                    })
                  }
                >
                  Salvar
                </button>
              </div>
            </>
          )}
        </div>
        <div className="forma">
          <h3>Outro e-mail (SMTP)</h3>
          <p>O servidor de envio da sua conta e uma senha de app.</p>
          <div className="formulario">
            {campo("host", "Servidor SMTP")}
            {campo("porta", "Porta")}
            {campo("usuario", "Usuário")}
            {campo("senha", "Senha de app", "password")}
            <button
              type="button"
              className="botao-verde"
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
        </div>
      </div>
      {erro ? <div className="erro-texto">{erro}</div> : null}
    </>
  );
}

function ConectarGitHub(props: { carregar: Carregar<EstadoGitHub> }) {
  const [token, setToken] = useState("");
  const { erro, ocupado, fazer } = useAcao();
  return (
    <>
      <ol className="passos-conectar">
        <Passo n={1} titulo="Crie um token fine-grained" texto="Escolha os repositórios e as permissões (leitura de conteúdo, issues e pull requests; escrita, se quiser que a IA comente ou abra issues).">
          <button type="button" className="link" onClick={() => abrirFora(CATALOGO.github.links[0]!.url)}>
            Criar o token no GitHub
          </button>
        </Passo>
        <Passo n={2} titulo="Cole o token" texto="Ele fica no cofre do sistema.">
          <div className="formulario">
            <Campo rotulo="Token" tipo="password" valor={token} aoMudar={setToken} exemplo="github_pat_…" />
            <button type="button" className="botao-verde" disabled={!token.trim() || ocupado} onClick={() => void fazer(async () => props.carregar(await pedir<EstadoGitHub>("/api/github/conectar", { token: token.trim() })))}>
              Conectar
            </button>
          </div>
        </Passo>
      </ol>
      {erro ? <div className="erro-texto">{erro}</div> : null}
    </>
  );
}

function ConectarBusca(props: { b: EstadoBusca; carregar: Carregar<EstadoBusca>; aoConectar?: () => void }) {
  const [chave, setChave] = useState("");
  const { erro, ocupado, fazer } = useAcao();
  return (
    <>
      <div className="formulario">
        <Campo rotulo="Chave da Tavily" tipo="password" valor={chave} aoMudar={setChave} exemplo="tvly-…" />
        <button
          type="button"
          className="botao-verde"
          disabled={!chave.trim() || ocupado}
          onClick={() =>
            void fazer(async () => {
              await props.carregar(await pedir<EstadoBusca>("/api/busca/conectar", { chave: chave.trim() }));
              setChave("");
              props.aoConectar?.();
            })
          }
        >
          Conectar
        </button>
      </div>
      {erro ? <div className="erro-texto">{erro}</div> : null}
    </>
  );
}

/** O Notion (um clique) e o Slack (um app da pessoa: o Client ID e o Client Secret). */
function ConectarPronto(props: { pronto: EstadoMcp["prontos"][number]; carregar: Carregar<EstadoMcp> }) {
  const { pronto, carregar } = props;
  const [cliente, setCliente] = useState({ id: "", segredo: "" });
  const { erro, ocupado, fazer } = useAcao();
  const ligar = (extra: Record<string, string> = {}) =>
    void fazer(async () => {
      const r = await pedir<EstadoMcp>("/api/mcp/adicionar", { nome: pronto.nome, tipo: "http", url: pronto.url, oauth: true, ...extra });
      await carregar(r);
      if (r.entrar) abrirFora(r.entrar);
    });
  return (
    <>
      {pronto.clienteProprio ? (
        <ol className="passos-conectar">
          <Passo n={1} titulo={`Crie um app do ${pronto.titulo}`} texto="Ele dá o Client ID e o Client Secret que o login usa.">
            {CATALOGO[pronto.nome as Id]?.links[0] ? (
              <button type="button" className="link" onClick={() => abrirFora(CATALOGO[pronto.nome as Id].links[0]!.url)}>
                {CATALOGO[pronto.nome as Id].links[0]!.rotulo}
              </button>
            ) : null}
          </Passo>
          <Passo n={2} titulo="Cole os dados do app e entre" texto="O login abre no navegador.">
            <div className="formulario">
              <Campo rotulo="Client ID" valor={cliente.id} aoMudar={(id) => setCliente({ ...cliente, id })} />
              <Campo rotulo="Client Secret (se houver)" tipo="password" valor={cliente.segredo} aoMudar={(segredo) => setCliente({ ...cliente, segredo })} />
              <button type="button" className="botao-verde" disabled={ocupado || !cliente.id.trim()} onClick={() => ligar({ cliente_id: cliente.id.trim(), cliente_segredo: cliente.segredo.trim() })}>
                Conectar
              </button>
            </div>
          </Passo>
        </ol>
      ) : (
        <div className="painel-links">
          <p>O login abre no navegador, na sua conta do {pronto.titulo}.</p>
          <button type="button" className="botao-verde" disabled={ocupado} onClick={() => ligar()}>
            Conectar com o {pronto.titulo}
          </button>
        </div>
      )}
      {erro ? <div className="erro-texto">{erro}</div> : null}
    </>
  );
}

function NovoMcp(props: { carregar: Carregar<EstadoMcp> }) {
  const [novo, setNovo] = useState({ nome: "", tipo: "http" as "http" | "stdio", endereco: "" });
  const { erro, ocupado, fazer } = useAcao();
  const adicionar = () =>
    void fazer(async () => {
      const [comando, ...args] = novo.endereco.trim().split(/\s+/);
      const corpo = novo.tipo === "http" ? { nome: novo.nome.trim(), tipo: "http", url: novo.endereco.trim(), oauth: true } : { nome: novo.nome.trim(), tipo: "stdio", comando, args };
      const r = await pedir<EstadoMcp>("/api/mcp/adicionar", corpo);
      await props.carregar(r);
      if (r.entrar) abrirFora(r.entrar);
      setNovo({ nome: "", tipo: "http", endereco: "" });
    });
  return (
    <>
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
        <button type="button" className="botao-verde" disabled={!novo.nome.trim() || !novo.endereco.trim() || ocupado} onClick={adicionar}>
          Adicionar
        </button>
      </div>
      {erro ? <div className="erro-texto">{erro}</div> : null}
    </>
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
      <button type="button" className="botao-verde" disabled={props.ocupado || !f.nome.trim() || !f.url.trim()} onClick={salvar}>
        {i ? "Salvar" : "Adicionar"}
      </button>
    </div>
  );
}

function NovoFluxoDoN8n(props: { carregar: Carregar<EstadoFluxos> }) {
  const [vez, setVez] = useState(0);
  const { erro, ocupado, fazer } = useAcao();
  const adicionar = (corpo: Record<string, unknown>) =>
    void fazer(async () => {
      await props.carregar(await pedir<EstadoFluxos>("/api/fluxos/adicionar", corpo));
      // Um formulário novo, vazio, para o próximo.
      setVez((v) => v + 1);
    });
  return (
    <>
      <FormularioDoFluxo key={vez} ocupado={ocupado} aoSalvar={adicionar} />
      {erro ? <div className="erro-texto">{erro}</div> : null}
    </>
  );
}
