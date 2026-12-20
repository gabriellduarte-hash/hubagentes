/**
 * D117: a página IAs, uma linha por IA: o logo, a conta, e o que dá para fazer com ela (instalar,
 * entrar no navegador, testar, tornar principal). O hub instala o programa oficial do Codex, do
 * Claude Code e do Antigravity e abre o login; as outras entram por conta, chave ou comando (ACP).
 */
import { desafioS256, enderecoDeConexao, novoVerificador, PROVEDORES, type Provedor, trocarCodigo } from "@hubagentes/nucleo";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { abrirFora, ErroDoHub, mensagemDe, pedir } from "../api";
import { IAS_DE_TERMINAL, NOTA_DA_IA, nomeDaIa } from "../ias";
import { useLoja } from "../loja";
import type { Cli, Deteccao, EstadoDoCli, ProgressoOllama } from "../tipos";
import { Girando } from "./icones";
import { Logo } from "./Logo";
import { Grupo, Pagina } from "./Paginas";

const FONTE: Record<Cli, string> = { codex: "chatgpt.com/codex", claude_code: "claude.ai", antigravity: "antigravity.google" };
/** As que não são de terminal, na ordem da página. */
const OUTRAS: Provedor[] = ["ollama", "openrouter", "gemini", "groq", "mistral", "github", "openai", "claude", "acp"];

export type FaseDaIa = "procurando" | "instalar" | "instalando" | "erro_instalacao" | "entrar" | "esperando" | "erro_login" | "conectado";

/**
 * Em que ponto está cada IA de terminal (o que a linha dela mostra). `procurou`: a procura no
 * computador já terminou; antes disso, não dá para dizer que falta instalar ou entrar.
 */
export function faseDaIa(e: EstadoDoCli | undefined, conectado: boolean, loginDoCodex?: { fase: string } | null, procurou = true): FaseDaIa {
  if (conectado) return "conectado";
  if (!e) return "procurando";
  const inst = e.instalacao?.fase;
  if (inst === "baixando" || inst === "instalando" || inst === "conferindo") return "instalando";
  if (inst === "erro") return "erro_instalacao";
  const login = loginDoCodex ?? e.login;
  if (login && (login.fase === "abrindo" || login.fase === "esperando")) return "esperando";
  if (login?.fase === "erro") return "erro_login";
  if (!procurou) return "procurando";
  return e.caminho ? "entrar" : "instalar";
}

const casaCurta = (c: string) => c.replace(/^\/home\/[^/]+|^\/Users\/[^/]+|^[A-Z]:\\Users\\[^\\]+/i, "~");
const comAjuda = (e: unknown) => (e instanceof ErroDoHub && e.ajuda ? `${e.message} ${e.ajuda.texto}` : mensagemDe(e));
const segundos = (ms: number) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

// ───────────── OpenRouter: o login (PKCE) que volta com ?code= ─────────────

const PENDENTE = "hubagentes:openrouter-pendente";

async function entrarNoOpenRouter() {
  const verificador = novoVerificador();
  sessionStorage.setItem(PENDENTE, verificador);
  location.assign(enderecoDeConexao(`${location.origin}${location.pathname}`, await desafioS256(verificador)));
}

/** Na volta do OpenRouter (?code=), troca o código pela chave e conecta. */
export async function concluirOpenRouter(): Promise<void> {
  const codigo = new URLSearchParams(location.search).get("code");
  const verificador = sessionStorage.getItem(PENDENTE);
  if (!codigo || !verificador) return;
  sessionStorage.removeItem(PENDENTE);
  history.replaceState(null, "", location.pathname);
  useLoja.getState().irPara({ tela: "ias" });
  try {
    const chave = await trocarCodigo(codigo, verificador);
    await pedir("/api/ia/conectar", { provedor: "openrouter", chave });
    await useLoja.getState().carregarIas();
    useLoja.getState().avisar("OpenRouter conectado.");
  } catch (erro) {
    useLoja.getState().avisar(mensagemDe(erro));
  }
}

// ───────────── a página ─────────────

type LoginDoCodex = { fase: "esperando"; url?: string } | null;

export function Ias() {
  const conexoes = useLoja((s) => s.ias.conexoes);
  const semConversas = useLoja((s) => s.sessoes.length === 0);
  const [estados, setEstados] = useState<Partial<Record<Cli, EstadoDoCli>>>({});
  const [deteccao, setDeteccao] = useState<Deteccao | null>(null);
  const [loginDoCodex, setLoginDoCodex] = useState<LoginDoCodex>(null);
  const [painel, setPainel] = useState<Provedor | null>(null);
  const conectado = (p: Provedor) => conexoes.some((c) => c.provedor === p);

  const lerClis = useCallback(async () => {
    const { clis } = await pedir<{ clis: EstadoDoCli[] }>("/api/ia/clis");
    setEstados(Object.fromEntries(clis.map((c) => [c.cli, c])));
  }, []);
  const detectar = useCallback(async () => {
    try {
      const d = await pedir<Deteccao>("/api/ia/detectar");
      // As conexões antes: quem já entrou não vê "Entrar no navegador" por um instante.
      await useLoja.getState().carregarIas();
      if (d.clis) setEstados((atual) => ({ ...atual, ...Object.fromEntries(d.clis!.map((c) => [c.cli, c])) }));
      setDeteccao(d);
    } catch (erro) {
      // Sem a procura, as linhas mostram o que o hub já sabia.
      setDeteccao((d) => d ?? ({ codex: {} } as Deteccao));
      useLoja.getState().avisar(mensagemDe(erro));
    }
  }, []);

  useEffect(() => {
    void lerClis().catch(() => undefined);
    void detectar();
  }, [lerClis, detectar]);

  // Enquanto algo anda (instalar, entrar), acompanha pelo hub; quando termina, procura de novo (e conecta quem entrou).
  const andando = IAS_DE_TERMINAL.some((c) => {
    const f = faseDaIa(estados[c], conectado(c), c === "codex" ? loginDoCodex : null);
    return f === "instalando" || f === "esperando";
  });
  const antes = useRef(false);
  useEffect(() => {
    if (!andando) {
      if (antes.current) void detectar();
      antes.current = false;
      return;
    }
    antes.current = true;
    const t = setInterval(() => {
      void lerClis().catch(() => undefined);
      if (loginDoCodex) void useLoja.getState().carregarIas();
    }, 900);
    return () => clearInterval(t);
  }, [andando, lerClis, detectar, loginDoCodex]);

  useEffect(() => {
    if (loginDoCodex && conectado("codex")) setLoginDoCodex(null);
  });

  const terminal = (cli: Cli) => (
    <LinhaDeTerminal
      key={cli}
      cli={cli}
      estado={estados[cli]}
      deteccao={deteccao}
      conectado={conectado(cli)}
      loginDoCodex={cli === "codex" ? loginDoCodex : null}
      aoEntrarNoCodex={setLoginDoCodex}
      aoMudar={(m) => setEstados((atual) => ({ ...atual, [cli]: { ...(atual[cli] as EstadoDoCli), ...m } }))}
    />
  );
  const outra = (p: Provedor) => {
    const aberto = painel === p;
    const fechar = () => setPainel(null);
    return (
      <LinhaDaIa
        key={p}
        provedor={p}
        conectado={conectado(p)}
        abaixo={
          !aberto ? null : p === "openrouter" ? (
            <PainelOpenRouter aoConectar={fechar} />
          ) : p === "ollama" ? (
            <PainelOllama deteccao={deteccao} aoProcurar={detectar} aoConectar={fechar} />
          ) : p === "acp" ? (
            <PainelAcp aoConectar={fechar} />
          ) : (
            <PainelChave provedor={p} aoConectar={fechar} />
          )
        }
      >
        {conectado(p) && p !== "ollama" ? null : (
          <button type="button" className="botao" aria-expanded={aberto} onClick={() => setPainel(aberto ? null : p)}>
            {aberto ? "Fechar" : conectado(p) ? "Modelos" : "Conectar"}
          </button>
        )}
      </LinhaDaIa>
    );
  };

  const algum = conexoes.length > 0;
  const linhas = (ligadas: boolean) => [...IAS_DE_TERMINAL.filter((c) => conectado(c) === ligadas).map(terminal), ...OUTRAS.filter((p) => conectado(p) === ligadas).map(outra)];
  return (
    <Pagina
      titulo="IAs"
      texto={
        algum
          ? "A principal responde quando o seletor está no Automático. Você pode trocar a IA em cada conversa e em cada etapa."
          : "Conecte a primeira IA. O hub instala o programa oficial e abre o login no navegador: nada para copiar no terminal."
      }
      acao={
        algum && semConversas ? (
          <button type="button" className="botao-p" onClick={() => useLoja.getState().irPara({ tela: "nova" })}>
            Fazer o primeiro pedido
          </button>
        ) : null
      }
    >
      {algum ? <Grupo nome="Conectadas">{linhas(true)}</Grupo> : null}
      <Grupo nome="Para conectar">{linhas(false)}</Grupo>
    </Pagina>
  );
}

/** Uma IA: o logo, o nome, a nota e as ações. As conectadas ganham Testar, Tornar principal e Desconectar. */
function LinhaDaIa(props: { provedor: Provedor; conectado: boolean; nota?: ReactNode; children?: ReactNode; abaixo?: ReactNode }) {
  const p = props.provedor;
  const principal = useLoja((s) => s.ias.principal?.provedor === p);
  const [teste, setTeste] = useState<{ texto: string; tom: string } | undefined>();
  const testar = async () => {
    setTeste({ texto: "testando…", tom: "fraco" });
    try {
      const r = await pedir<{ teste: { respondeu: string; ms: number } }>("/api/ia/testar", { provedor: p });
      setTeste({ texto: `respondeu em ${segundos(r.teste.ms)}`, tom: "vivo" });
    } catch (e) {
      setTeste({ texto: comAjuda(e), tom: "erro" });
    }
  };
  const acao = async (rota: string) => {
    try {
      await pedir(rota, { provedor: p, modelo: "" });
      await useLoja.getState().carregarIas();
    } catch (e) {
      useLoja.getState().avisar(mensagemDe(e));
    }
  };
  return (
    <li>
      <div className="linha-lista">
        <Logo nome={p} tam={22} />
        <div className="linha-nome">
          {p === "acp" ? "Outro agente" : nomeDaIa(p)}
          <div className="linha-sub">
            {props.nota ?? (p === "acp" ? "pelo comando dele (ACP)" : NOTA_DA_IA[p])} {teste ? <span className={teste.tom}>{teste.texto}</span> : null}
          </div>
        </div>
        {props.conectado ? (
          <>
            {principal ? (
              <span className="marca-texto vivo">principal</span>
            ) : (
              <button type="button" className="botao" onClick={() => void acao("/api/ia/principal")}>
                Tornar principal
              </button>
            )}
            <button type="button" className="botao" disabled={teste?.texto === "testando…"} onClick={() => void testar()}>
              Testar
            </button>
          </>
        ) : null}
        {props.children}
        {props.conectado && !(IAS_DE_TERMINAL as readonly string[]).includes(p) ? (
          <button type="button" className="texto-botao" onClick={() => void acao("/api/ia/desconectar")}>
            Desconectar
          </button>
        ) : null}
      </div>
      {props.abaixo}
    </li>
  );
}

function LinhaDeTerminal(props: {
  cli: Cli;
  estado: EstadoDoCli | undefined;
  deteccao: Deteccao | null;
  conectado: boolean;
  loginDoCodex: LoginDoCodex;
  aoEntrarNoCodex: (l: LoginDoCodex) => void;
  aoMudar: (m: Partial<EstadoDoCli>) => void;
}) {
  const { cli, estado, deteccao } = props;
  const fase = faseDaIa(estado, props.conectado, props.loginDoCodex, !!deteccao);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const fazer = async (acao: () => Promise<void>) => {
    setErro(undefined);
    try {
      await acao();
    } catch (e) {
      setErro(comAjuda(e));
    }
  };
  type Login = NonNullable<EstadoDoCli["login"]>;
  const instalar = () =>
    fazer(async () => {
      const r = await pedir<{ instalacao: EstadoDoCli["instalacao"] }>("/api/ia/clis/instalar", { cli });
      props.aoMudar({ instalacao: r.instalacao });
    });
  const entrar = () =>
    fazer(async () => {
      const { login } = await pedir<{ login: Login }>("/api/ia/clis/entrar", { cli });
      if (cli === "codex") props.aoEntrarNoCodex({ fase: "esperando", ...(login.url ? { url: login.url } : {}) });
      else props.aoMudar({ login });
      if (login.url && !login.abreSozinho) abrirFora(login.url);
    });
  const confirmar = () =>
    fazer(async () => {
      const { login } = await pedir<{ login: Login }>("/api/ia/clis/codigo", { cli, codigo: codigo.trim() });
      props.aoMudar({ login });
      setCodigo("");
    });
  const abrirTerminal = () =>
    fazer(async () => {
      const r = await pedir<{ login: Login }>("/api/ia/clis/terminal", { cli });
      props.aoMudar({ login: r.login });
    });
  const url = cli === "codex" ? props.loginDoCodex?.url : estado?.login?.url;
  const codex = deteccao?.codex.conta;
  const conta = cli === "codex" && codex?.plano ? `conta ChatGPT, plano ${codex.plano}` : `${NOTA_DA_IA[cli]}${cli === "antigravity" ? ", experimental" : ""}`;
  const outras = (estado?.copias ?? []).filter((c) => c.caminho !== estado?.caminho);

  return (
    <LinhaDaIa
      provedor={cli}
      conectado={props.conectado}
      nota={
        <span title={[cli === "codex" ? codex?.email : undefined, estado?.caminho ? casaCurta(estado.caminho) : undefined].filter(Boolean).join(", ") || undefined}>
          {conta}
          {props.conectado && estado?.versao ? `, versão ${/\d[\w.-]*/.exec(estado.versao)?.[0] ?? estado.versao}` : ""}
        </span>
      }
      abaixo={
        <>
          {fase === "instalando" || fase === "erro_instalacao" ? (
            <div className="instalador">
              <span>› instalador oficial: {FONTE[cli]}</span>
              {estado?.instalacao?.linhas.length ? (
                estado.instalacao.linhas.slice(-3).map((l, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: as últimas linhas do instalador
                  <span key={i}>{l}</span>
                ))
              ) : (
                <span>baixando e instalando em {casaCurta(estado?.pasta ?? "")}</span>
              )}
              {fase === "erro_instalacao" ? <span className="erro">{estado?.instalacao?.erro ?? "O instalador não terminou."}</span> : null}
            </div>
          ) : null}
          {fase === "esperando" ? (
            <div className="painel">
              <div className="painel-links">
                {url ? (
                  <button type="button" className="link" onClick={() => abrirFora(url)}>
                    Abrir a página de login de novo
                  </button>
                ) : null}
                {cli !== "codex" ? (
                  <button type="button" className="link" onClick={() => void abrirTerminal()}>
                    Não abriu? Entrar numa janela de terminal
                  </button>
                ) : null}
                {estado?.login?.noTerminal ? <span>O login está na janela de terminal que o hub abriu.</span> : null}
              </div>
              {cli !== "codex" && estado?.login?.pedeCodigo ? (
                <div className="formulario">
                  <label className="campo">
                    O navegador mostrou um código? Cole aqui.
                    <input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="código do navegador" onKeyDown={(e) => e.key === "Enter" && codigo.trim() && void confirmar()} />
                  </label>
                  <button type="button" className="botao-p" disabled={!codigo.trim()} onClick={() => void confirmar()}>
                    Confirmar
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          {fase === "erro_login" && estado?.login?.erro ? <div className="erro-texto">{estado.login.erro}</div> : null}
          {erro ? <div className="erro-texto">{erro}</div> : null}
          {outras.length ? (
            <div className="copias">
              Há outra cópia instalada, que o hub não usa:
              {outras.map((c) => (
                <span key={c.caminho}>
                  {casaCurta(c.caminho)} ({c.origem}
                  {c.versao ? `, ${c.versao}` : ""}){" "}
                  {c.funciona ? (
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        void pedir<{ cli: EstadoDoCli }>("/api/ia/clis/usar", { cli, caminho: c.caminho })
                          .then((r) => props.aoMudar(r.cli))
                          .catch((e) => useLoja.getState().avisar(mensagemDe(e)))
                      }
                    >
                      usar esta
                    </button>
                  ) : null}
                </span>
              ))}
            </div>
          ) : null}
        </>
      }
    >
      {fase === "instalar" || fase === "erro_instalacao" ? (
        <button type="button" className="botao" onClick={() => void instalar()}>
          {fase === "erro_instalacao" ? "Tentar de novo" : "Instalar"}
        </button>
      ) : null}
      {fase === "entrar" || fase === "erro_login" ? (
        <button type="button" className="botao" onClick={() => void entrar()}>
          Entrar no navegador
        </button>
      ) : null}
      {fase === "procurando" || fase === "instalando" || fase === "esperando" ? (
        <span className="linha-espera" role="status">
          <Girando /> {fase === "procurando" ? "procurando…" : fase === "instalando" ? "instalando…" : "esperando o login no navegador…"}
        </span>
      ) : null}
    </LinhaDaIa>
  );
}

// ───────────── os painéis de conectar ─────────────

function PainelOpenRouter(props: { aoConectar: () => void }) {
  const [chave, setChave] = useState(false);
  if (chave) return <PainelChave provedor="openrouter" aoConectar={props.aoConectar} />;
  return (
    <div className="painel">
      <p className="prosa">Entre na sua conta do OpenRouter: ele devolve ao hub uma chave com limite de US$ 1 e validade de 30 dias. Os modelos grátis não gastam esse limite.</p>
      <div className="painel-links">
        <button type="button" className="botao-p" onClick={() => void entrarNoOpenRouter()}>
          Entrar no OpenRouter
        </button>
        <button type="button" className="link" onClick={() => setChave(true)}>
          ou colar uma chave
        </button>
      </div>
    </div>
  );
}

function PainelOllama(props: { deteccao: Deteccao | null; aoProcurar: () => Promise<void>; aoConectar: () => void }) {
  const { aoProcurar } = props;
  const o = props.deteccao?.ollama;
  const conectado = useLoja((s) => s.ias.conexoes.some((c) => c.provedor === "ollama"));
  const [modelo, setModelo] = useState("");
  const [progresso, setProgresso] = useState<ProgressoOllama | null>(null);
  const [erro, setErro] = useState<string | undefined>();
  useEffect(() => {
    if (!progresso || progresso.pronto || progresso.erro) return;
    const t = setInterval(() => {
      void pedir<{ progresso: ProgressoOllama | null }>("/api/ia/ollama/baixar")
        .then((r) => {
          setProgresso(r.progresso);
          if (r.progresso?.pronto) void aoProcurar();
        })
        .catch(() => undefined);
    }, 1000);
    return () => clearInterval(t);
  }, [progresso, aoProcurar]);
  if (!o) {
    return (
      <div className="painel">
        <span className="linha-espera">
          <Girando /> procurando o Ollama…
        </span>
      </div>
    );
  }
  const conectar = async () => {
    setErro(undefined);
    try {
      await pedir("/api/ia/conectar", { provedor: "ollama", chave: "" });
      await useLoja.getState().carregarIas();
      props.aoConectar();
    } catch (e) {
      setErro(mensagemDe(e));
    }
  };
  const baixar = async () => {
    setErro(undefined);
    try {
      const r = await pedir<{ progresso: ProgressoOllama }>("/api/ia/ollama/baixar", { modelo: modelo.trim() || o.recomendado.id });
      setProgresso(r.progresso);
    } catch (e) {
      setErro(mensagemDe(e));
    }
  };
  return (
    <div className="painel">
      <p className="prosa">
        {!o.instalado ? (
          <>
            O Ollama roda modelos no seu computador, sem conta. Instale pelo{" "}
            <a href={PROVEDORES.ollama.criarChave} target="_blank" rel="noopener noreferrer">
              site oficial
            </a>{" "}
            e volte aqui.
          </>
        ) : !o.rodando ? (
          "O Ollama está instalado, mas não está aberto. Abra o Ollama e procure de novo."
        ) : (
          `O Ollama está rodando${o.versao ? ` (${o.versao})` : ""}. ${o.modelos.length ? `Modelos: ${o.modelos.map((m) => m.id).join(", ")}.` : "Ainda não há nenhum modelo baixado."}`
        )}
      </p>
      <div className="painel-links">
        {o.rodando && o.modelos.length && !conectado ? (
          <button type="button" className="botao-p" onClick={() => void conectar()}>
            Conectar o Ollama
          </button>
        ) : null}
        <button type="button" className="botao" onClick={() => void aoProcurar()}>
          Procurar de novo
        </button>
      </div>
      {o.rodando ? (
        <div className="formulario">
          <label className="campo">
            Baixar um modelo ({o.recomendado.motivo})
            <input value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder={o.recomendado.id} />
          </label>
          <button type="button" className="botao" disabled={!!progresso && !progresso.pronto && !progresso.erro} onClick={() => void baixar()}>
            Baixar
          </button>
        </div>
      ) : null}
      {progresso ? (
        <div className="instalador">
          <span>
            › ollama pull {progresso.modelo}: {progresso.status}
            {progresso.total && !progresso.pronto ? ` ${Math.round((progresso.feito / progresso.total) * 100)}%` : ""}
          </span>
          {progresso.erro ? <span className="erro">{progresso.erro}</span> : null}
        </div>
      ) : null}
      {erro ? <div className="erro-texto">{erro}</div> : null}
    </div>
  );
}

function PainelChave(props: { provedor: Provedor; aoConectar: () => void }) {
  const info = PROVEDORES[props.provedor];
  const [chave, setChave] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const [ocupado, setOcupado] = useState(false);
  const conectar = async () => {
    setOcupado(true);
    setErro(undefined);
    try {
      const r = await pedir<{ teste: { modelo: string; ms: number } }>("/api/ia/conectar", { provedor: props.provedor, chave: chave.trim() });
      useLoja.getState().avisar(`${info.nome} conectado. Respondeu com ${r.teste.modelo} em ${segundos(r.teste.ms)}.`);
      await useLoja.getState().carregarIas();
      props.aoConectar();
    } catch (e) {
      setErro(comAjuda(e));
      setOcupado(false);
    }
  };
  return (
    <div className="painel">
      <p className="prosa">
        {info.resumo}{" "}
        <a href={info.criarChave} target="_blank" rel="noopener noreferrer">
          {info.rotuloCriar}
        </a>
        . A chave fica no cofre do sistema, nunca num arquivo.
      </p>
      <div className="formulario">
        <label className="campo">
          Chave
          <input type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)} placeholder={info.prefixo ? `${info.prefixo}…` : "cole a chave"} onKeyDown={(e) => e.key === "Enter" && chave.trim() && void conectar()} />
        </label>
        <button type="button" className="botao-p" disabled={!chave.trim() || ocupado} onClick={() => void conectar()}>
          {ocupado ? "Testando…" : "Conectar"}
        </button>
      </div>
      {erro ? <div className="erro-texto">{erro}</div> : null}
    </div>
  );
}

function PainelAcp(props: { aoConectar: () => void }) {
  const [comando, setComando] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const [ocupado, setOcupado] = useState(false);
  const conectar = async () => {
    setOcupado(true);
    setErro(undefined);
    try {
      await pedir("/api/ia/conectar", { provedor: "acp", chave: comando.trim() });
      await useLoja.getState().carregarIas();
      props.aoConectar();
    } catch (e) {
      setErro(comAjuda(e));
      setOcupado(false);
    }
  };
  return (
    <div className="painel">
      <p className="prosa">Um agente que fala o Agent Client Protocol (ACP) entra pelo comando dele. O hub roda o comando na pasta da conversa e confere as ferramentas, como nas outras IAs.</p>
      <div className="formulario">
        <label className="campo">
          Comando do agente
          <input value={comando} onChange={(e) => setComando(e.target.value)} placeholder="meu-agente --acp" onKeyDown={(e) => e.key === "Enter" && comando.trim() && void conectar()} />
        </label>
        <button type="button" className="botao-p" disabled={!comando.trim() || ocupado} onClick={() => void conectar()}>
          {ocupado ? "Testando…" : "Conectar e testar"}
        </button>
      </div>
      {erro ? <div className="erro-texto">{erro}</div> : null}
    </div>
  );
}
