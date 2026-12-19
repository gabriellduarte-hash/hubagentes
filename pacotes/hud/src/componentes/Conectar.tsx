/**
 * D114: Conecte a sua IA (o protótipo Conectar). O hub instala o programa oficial (Codex, Claude
 * Code, Antigravity) e abre o login no navegador: nada para copiar no terminal. Outros jeitos:
 * OpenRouter (login), Ollama no computador, uma chave de API, ou um agente que fala ACP.
 */
import { desafioS256, enderecoDeConexao, novoVerificador, PROVEDORES, type Provedor, trocarCodigo } from "@hubagentes/nucleo";
import { useCallback, useEffect, useRef, useState } from "react";
import { abrirFora, ErroDoHub, mensagemDe, pedir } from "../api";
import { IAS_DE_TERMINAL, NOTA_DA_IA, nomeDaIa } from "../ias";
import { useLoja } from "../loja";
import type { Cli, Deteccao, EstadoDoCli, ProgressoOllama } from "../tipos";
import { Ferramentas } from "./Ferramentas";
import { CheckRedondo, Girando, Info } from "./icones";

const INFO: Record<Cli, { sigla: string; nome: string; conta: string; fonte: string; provedor: Provedor }> = {
  codex: { sigla: "Cx", nome: "Codex", conta: "Com a sua conta do ChatGPT", fonte: "chatgpt.com/codex", provedor: "codex" },
  claude_code: { sigla: "CC", nome: "Claude Code", conta: "Com a sua conta Claude (Pro ou Max)", fonte: "claude.ai", provedor: "claude_code" },
  antigravity: { sigla: "AG", nome: "Antigravity", conta: "Com a sua conta Google", fonte: "antigravity.google", provedor: "antigravity" },
};

export type FaseDoCartao = "procurando" | "instalar" | "instalando" | "erro_instalacao" | "entrar" | "esperando" | "erro_login" | "conectado";

/** Em que ponto está cada IA de terminal (o que o cartão mostra). */
export function faseDoCartao(e: EstadoDoCli | undefined, conectado: boolean, loginDoCodex?: { fase: string } | null): FaseDoCartao {
  if (conectado) return "conectado";
  if (!e) return "procurando";
  const inst = e.instalacao?.fase;
  if (inst === "baixando" || inst === "instalando" || inst === "conferindo") return "instalando";
  if (inst === "erro") return "erro_instalacao";
  const login = loginDoCodex ?? e.login;
  if (login && (login.fase === "abrindo" || login.fase === "esperando")) return "esperando";
  if (login?.fase === "erro") return "erro_login";
  return e.caminho ? "entrar" : "instalar";
}

const casaCurta = (c: string) => c.replace(/^\/home\/[^/]+|^\/Users\/[^/]+|^[A-Z]:\\Users\\[^\\]+/i, "~");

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
  history.replaceState(null, "", `${location.pathname}#/conectar`);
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

export function Conectar() {
  const conexoes = useLoja((s) => s.ias.conexoes);
  const principal = useLoja((s) => s.ias.principal);
  const [estados, setEstados] = useState<Partial<Record<Cli, EstadoDoCli>>>({});
  const [deteccao, setDeteccao] = useState<Deteccao | null>(null);
  const [loginDoCodex, setLoginDoCodex] = useState<{ fase: "esperando"; url?: string } | null>(null);
  const [outro, setOutro] = useState<"openrouter" | "ollama" | "chave" | "acp" | null>(null);
  const conectado = (p: Provedor) => conexoes.some((c) => c.provedor === p);

  const lerClis = useCallback(async () => {
    const { clis } = await pedir<{ clis: EstadoDoCli[] }>("/api/ia/clis");
    setEstados(Object.fromEntries(clis.map((c) => [c.cli, c])));
  }, []);
  const detectar = useCallback(async () => {
    try {
      const d = await pedir<Deteccao>("/api/ia/detectar");
      setDeteccao(d);
      if (d.clis) setEstados((atual) => ({ ...atual, ...Object.fromEntries(d.clis!.map((c) => [c.cli, c])) }));
      await useLoja.getState().carregarIas();
    } catch (erro) {
      useLoja.getState().avisar(mensagemDe(erro));
    }
  }, []);

  useEffect(() => {
    void lerClis().catch(() => undefined);
    void detectar();
  }, [lerClis, detectar]);

  // Enquanto algo anda (instalar, entrar), acompanha pelo hub; quando termina, procura de novo (e conecta quem entrou).
  const andando = IAS_DE_TERMINAL.some((c) => {
    const f = faseDoCartao(estados[c], conectado(INFO[c].provedor), c === "codex" ? loginDoCodex : null);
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

  const algum = conexoes.length > 0;
  return (
    <div className="conectar-pagina">
      <div className="conectar">
        <div className="conectar-titulo">
          <h1>Conecte a sua IA</h1>
          <p>O hub instala o programa oficial e abre o login no navegador. Nada para copiar no terminal. Você pode conectar mais de uma.</p>
        </div>

        <ul className="cartoes-ia">
          {IAS_DE_TERMINAL.map((cli) => (
            <CartaoDaIa
              key={cli}
              cli={cli}
              estado={estados[cli]}
              deteccao={deteccao}
              conectado={conectado(INFO[cli].provedor)}
              loginDoCodex={cli === "codex" ? loginDoCodex : null}
              aoEntrarNoCodex={setLoginDoCodex}
              aoMudar={(m) => setEstados((atual) => ({ ...atual, [cli]: { ...(atual[cli] as EstadoDoCli), ...m } }))}
            />
          ))}
        </ul>

        {IAS_DE_TERMINAL.some((c) => (estados[c]?.copias.length ?? 0) > 1) ? (
          <div className="nota-caixa">
            <Info />
            <span>Há outra cópia instalada (pelo npm, Homebrew ou outro instalador). O hub usa uma só e mostra onde está a outra, para você decidir se apaga.</span>
          </div>
        ) : null}

        <details className="outros" open={outro !== null || undefined}>
          <summary>Outros jeitos de conectar</summary>
          <div className="outros-botoes">
            {(
              [
                ["openrouter", "OpenRouter"],
                ["ollama", "Ollama no computador"],
                ["chave", "Colar uma chave de API"],
                ["acp", "Outro agente (ACP)"],
              ] as const
            ).map(([id, nome]) => (
              <button key={id} type="button" aria-pressed={outro === id} onClick={() => setOutro(outro === id ? null : id)}>
                {nome}
              </button>
            ))}
          </div>
          {outro === "openrouter" ? <PainelOpenRouter aoChave={() => setOutro("chave")} /> : null}
          {outro === "ollama" ? <PainelOllama deteccao={deteccao} aoProcurar={detectar} /> : null}
          {outro === "chave" ? <PainelChave /> : null}
          {outro === "acp" ? <PainelAcp /> : null}
        </details>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="botao-p" disabled={!algum} onClick={() => useLoja.getState().irPara({ tela: "nova" })}>
            Fazer o primeiro pedido
          </button>
        </div>

        {algum ? <SuasIas principal={principal?.provedor} /> : null}

        <Ferramentas />
      </div>
    </div>
  );
}

function CartaoDaIa(props: {
  cli: Cli;
  estado: EstadoDoCli | undefined;
  deteccao: Deteccao | null;
  conectado: boolean;
  loginDoCodex: { fase: "esperando"; url?: string } | null;
  aoEntrarNoCodex: (l: { fase: "esperando"; url?: string } | null) => void;
  aoMudar: (m: Partial<EstadoDoCli>) => void;
}) {
  const { cli, estado } = props;
  const info = INFO[cli];
  const fase = faseDoCartao(estado, props.conectado, props.loginDoCodex);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const fazer = async (acao: () => Promise<void>) => {
    setErro(undefined);
    try {
      await acao();
    } catch (e) {
      setErro(e instanceof ErroDoHub && e.ajuda ? `${e.message} ${e.ajuda.texto}` : mensagemDe(e));
    }
  };
  const instalar = () =>
    fazer(async () => {
      const r = await pedir<{ instalacao: EstadoDoCli["instalacao"] }>("/api/ia/clis/instalar", { cli });
      props.aoMudar({ instalacao: r.instalacao });
    });
  const entrar = () =>
    fazer(async () => {
      const { login } = await pedir<{ login: NonNullable<EstadoDoCli["login"]> }>("/api/ia/clis/entrar", { cli });
      if (cli === "codex") props.aoEntrarNoCodex({ fase: "esperando", ...(login.url ? { url: login.url } : {}) });
      else props.aoMudar({ login });
      if (login.url && !login.abreSozinho) abrirFora(login.url);
    });
  const confirmar = () =>
    fazer(async () => {
      const { login } = await pedir<{ login: NonNullable<EstadoDoCli["login"]> }>("/api/ia/clis/codigo", { cli, codigo: codigo.trim() });
      props.aoMudar({ login });
      setCodigo("");
    });
  const login = cli === "codex" ? props.loginDoCodex : estado?.login;
  const conta =
    cli === "codex"
      ? [props.deteccao?.codex.conta?.email, props.deteccao?.codex.conta?.plano ? `plano ${props.deteccao.codex.conta.plano}` : undefined].filter(Boolean).join(" · ") || "conta ChatGPT"
      : cli === "claude_code"
        ? props.deteccao?.claudeCode.conta?.metodo === "claude.ai"
          ? "conta Claude"
          : props.deteccao?.claudeCode.conta?.metodo || "conta Claude"
        : "conta Google";

  return (
    <li className={`cartao-ia${fase === "conectado" ? " conectado" : ""}`}>
      <div className="cartao-ia-topo">
        <span className="sigla" aria-hidden="true">
          {info.sigla}
        </span>
        <div className="cartao-ia-nome">
          <strong>{info.nome}</strong>
          <span>
            {info.conta}
            {cli === "antigravity" ? " · experimental" : ""}
          </span>
        </div>
        {fase === "instalar" || fase === "erro_instalacao" ? (
          <button type="button" className="botao-p linha" onClick={() => void instalar()}>
            {fase === "erro_instalacao" ? "Tentar de novo" : "Instalar"}
          </button>
        ) : null}
        {fase === "entrar" || fase === "erro_login" ? (
          <button type="button" className="botao-p linha" onClick={() => void entrar()}>
            Entrar no navegador
          </button>
        ) : null}
        {fase === "esperando" ? (
          <span className="esperando linha">
            <Girando /> Esperando o login no navegador…
          </span>
        ) : null}
        {fase === "procurando" ? (
          <span className="esperando">
            <Girando /> Procurando…
          </span>
        ) : null}
        {fase === "conectado" ? (
          <span className="conectado-selo linha">
            <CheckRedondo /> Conectado
          </span>
        ) : null}
      </div>

      {fase === "instalando" || fase === "erro_instalacao" ? (
        <div className="instalador linha">
          <span>› instalador oficial: {info.fonte}</span>
          {estado?.instalacao?.linhas.length ? (
            estado.instalacao.linhas.slice(-3).map((l, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: as últimas linhas do instalador
              <span key={i}>{l}</span>
            ))
          ) : (
            <span>baixando · conferindo a assinatura (sha) · instalando em {casaCurta(estado?.pasta ?? "")}</span>
          )}
          {fase === "erro_instalacao" ? <span className="erro">{estado?.instalacao?.erro ?? "O instalador não terminou."}</span> : null}
          {fase === "instalando" ? (
            <span className="barra">
              <span className="faixa" />
            </span>
          ) : null}
        </div>
      ) : null}

      {fase === "esperando" ? (
        <div className="detalhes-mono linha" style={{ fontFamily: "inherit", fontSize: 13 }}>
          {login?.url ? (
            <button type="button" className="link" onClick={() => abrirFora(login.url!)}>
              Abrir a página de login de novo
            </button>
          ) : null}
          {cli !== "codex" ? (
            <button
              type="button"
              className="link"
              onClick={() =>
                void fazer(async () => {
                  const r = await pedir<{ login: NonNullable<EstadoDoCli["login"]> }>("/api/ia/clis/terminal", { cli });
                  props.aoMudar({ login: r.login });
                })
              }
            >
              Não abriu? Entrar numa janela de terminal
            </button>
          ) : null}
          {estado?.login?.noTerminal ? <span>O login está na janela de terminal que o hub abriu.</span> : null}
        </div>
      ) : null}

      {fase === "esperando" && cli !== "codex" && estado?.login?.pedeCodigo ? (
        <div className="codigo linha">
          <label>
            O navegador mostrou um código? Cole aqui.
            <input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="código do navegador" onKeyDown={(e) => e.key === "Enter" && codigo.trim() && void confirmar()} />
          </label>
          <button type="button" className="botao-p" disabled={!codigo.trim()} onClick={() => void confirmar()}>
            Confirmar
          </button>
        </div>
      ) : null}

      {fase === "erro_login" && estado?.login?.erro ? <div className="erro-texto">{estado.login.erro}</div> : null}

      {fase === "conectado" ? (
        <div className="detalhes-mono linha">
          {estado?.versao ? <span>{estado.versao}</span> : null}
          {estado?.caminho ? <span>{casaCurta(estado.caminho)}</span> : null}
          <span>{conta}</span>
        </div>
      ) : null}

      {estado && estado.copias.length > 1 ? <OutrasCopias estado={estado} aoMudar={props.aoMudar} /> : null}

      {erro ? <div className="erro-texto">{erro}</div> : null}
    </li>
  );
}

function OutrasCopias(props: { estado: EstadoDoCli; aoMudar: (m: Partial<EstadoDoCli>) => void }) {
  const outras = props.estado.copias.filter((c) => c.caminho !== props.estado.caminho);
  if (!outras.length) return null;
  return (
    <div className="detalhes-mono">
      <span style={{ fontFamily: "var(--sans)" }}>Outras cópias:</span>
      {outras.map((c) => (
        <span key={c.caminho} style={{ display: "inline-flex", gap: 8 }}>
          {casaCurta(c.caminho)} ({c.origem}
          {c.versao ? ` · ${c.versao}` : ""})
          {c.funciona ? (
            <button
              type="button"
              className="link"
              onClick={() =>
                void pedir<{ cli: EstadoDoCli }>("/api/ia/clis/usar", { cli: props.estado.cli, caminho: c.caminho })
                  .then((r) => props.aoMudar(r.cli))
                  .catch((e) => useLoja.getState().avisar(mensagemDe(e)))
              }
            >
              Usar esta
            </button>
          ) : null}
        </span>
      ))}
    </div>
  );
}

// ───────────── os outros jeitos ─────────────

function PainelOpenRouter(props: { aoChave: () => void }) {
  return (
    <div className="painel-claro">
      <p>Entre na sua conta do OpenRouter: ele devolve ao hub uma chave com limite de US$ 1 e validade de 30 dias. Os modelos grátis não gastam esse limite.</p>
      <div className="acoes">
        <button type="button" className="botao-p" onClick={() => void entrarNoOpenRouter()}>
          Entrar no OpenRouter
        </button>
        <button type="button" className="link" onClick={props.aoChave}>
          ou colar uma chave
        </button>
      </div>
    </div>
  );
}

function PainelOllama(props: { deteccao: Deteccao | null; aoProcurar: () => Promise<void> }) {
  const o = props.deteccao?.ollama;
  const conectado = useLoja((s) => s.ias.conexoes.some((c) => c.provedor === "ollama"));
  const [modelo, setModelo] = useState("");
  const [progresso, setProgresso] = useState<ProgressoOllama | null>(null);
  const [erro, setErro] = useState<string | undefined>();
  useEffect(() => {
    if (!progresso || progresso.pronto || progresso.erro) return;
    const t = setInterval(() => {
      void pedir<{ progresso: ProgressoOllama | null }>("/api/ia/ollama/baixar").then((r) => {
        setProgresso(r.progresso);
        if (r.progresso?.pronto) void props.aoProcurar();
      });
    }, 1000);
    return () => clearInterval(t);
  }, [progresso, props.aoProcurar]);
  if (!o) {
    return (
      <div className="painel-claro">
        <span className="esperando">
          <Girando /> Procurando o Ollama…
        </span>
      </div>
    );
  }
  const conectar = async () => {
    setErro(undefined);
    try {
      await pedir("/api/ia/conectar", { provedor: "ollama", chave: "" });
      await useLoja.getState().carregarIas();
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
    <div className="painel-claro">
      {!o.instalado ? (
        <p>
          O Ollama roda modelos no seu computador, sem conta. Instale pelo{" "}
          <a href={PROVEDORES.ollama.criarChave} target="_blank" rel="noopener noreferrer">
            site oficial
          </a>{" "}
          e volte aqui.
        </p>
      ) : !o.rodando ? (
        <p>O Ollama está instalado, mas não está aberto. Abra o Ollama e procure de novo.</p>
      ) : (
        <p>
          O Ollama está rodando{o.versao ? ` (${o.versao})` : ""}.{" "}
          {o.modelos.length ? `Modelos: ${o.modelos.map((m) => m.id).join(", ")}.` : "Ainda não há nenhum modelo baixado."}
        </p>
      )}
      <div className="acoes">
        {o.rodando && o.modelos.length ? (
          <button type="button" className="botao-p" disabled={conectado} onClick={() => void conectar()}>
            {conectado ? "Conectado" : "Conectar o Ollama"}
          </button>
        ) : null}
        <button type="button" className="botao" onClick={() => void props.aoProcurar()}>
          Procurar de novo
        </button>
      </div>
      {o.rodando ? (
        <div className="linha-form">
          <label className="campo">
            Baixar um modelo ({o.recomendado.motivo})
            <input className="mono" value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder={o.recomendado.id} />
          </label>
          <button type="button" className="botao" disabled={!!progresso && !progresso.pronto && !progresso.erro} onClick={() => void baixar()}>
            Baixar
          </button>
        </div>
      ) : null}
      {progresso ? (
        <div className="instalador">
          <span>
            › ollama pull {progresso.modelo} · {progresso.status}
          </span>
          {progresso.erro ? <span className="erro">{progresso.erro}</span> : null}
          {!progresso.pronto && !progresso.erro ? (
            <span className="barra">
              <span style={{ width: progresso.total ? `${Math.round((progresso.feito / progresso.total) * 100)}%` : "4%" }} />
            </span>
          ) : null}
        </div>
      ) : null}
      {erro ? <div className="erro-texto">{erro}</div> : null}
    </div>
  );
}

const COM_CHAVE: Provedor[] = ["claude", "openai", "gemini", "openrouter", "groq", "mistral", "github"];

function PainelChave() {
  const [provedor, setProvedor] = useState<Provedor>("claude");
  const [chave, setChave] = useState("");
  const [estado, setEstado] = useState<{ ok?: string; erro?: string; ocupado?: boolean }>({});
  const info = PROVEDORES[provedor];
  const conectar = async () => {
    setEstado({ ocupado: true });
    try {
      const r = await pedir<{ teste: { modelo: string; ms: number } }>("/api/ia/conectar", { provedor, chave: chave.trim() });
      setChave("");
      setEstado({ ok: `${info.nome} conectado. Respondeu com ${r.teste.modelo} em ${(r.teste.ms / 1000).toFixed(1).replace(".", ",")} s.` });
      await useLoja.getState().carregarIas();
    } catch (e) {
      setEstado({ erro: e instanceof ErroDoHub && e.ajuda ? `${e.message} ${e.ajuda.texto}` : mensagemDe(e) });
    }
  };
  return (
    <div className="painel-claro">
      <p>
        {info.resumo}{" "}
        <a href={info.criarChave} target="_blank" rel="noopener noreferrer">
          {info.rotuloCriar}
        </a>
        . A chave fica no cofre do sistema, nunca num arquivo.
      </p>
      <div className="linha-form">
        <label className="campo" style={{ flex: "0 1 200px" }}>
          IA
          <select value={provedor} onChange={(e) => setProvedor(e.target.value as Provedor)}>
            {COM_CHAVE.map((p) => (
              <option key={p} value={p}>
                {PROVEDORES[p].nome}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          Chave
          <input className="mono" type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)} placeholder={info.prefixo ? `${info.prefixo}…` : "cole a chave"} />
        </label>
        <button type="button" className="botao-p" disabled={!chave.trim() || estado.ocupado} onClick={() => void conectar()}>
          {estado.ocupado ? "Testando…" : "Conectar"}
        </button>
      </div>
      {estado.ok ? <div className="ok-texto">{estado.ok}</div> : null}
      {estado.erro ? <div className="erro-texto">{estado.erro}</div> : null}
    </div>
  );
}

function PainelAcp() {
  const [comando, setComando] = useState("");
  const [estado, setEstado] = useState<{ ok?: string; erro?: string; ocupado?: boolean }>({});
  const conectar = async () => {
    setEstado({ ocupado: true });
    try {
      await pedir("/api/ia/conectar", { provedor: "acp", chave: comando.trim() });
      setEstado({ ok: "O agente respondeu e está conectado." });
      await useLoja.getState().carregarIas();
    } catch (e) {
      setEstado({ erro: mensagemDe(e) });
    }
  };
  return (
    <div className="painel-claro">
      <p>Um agente que fala o Agent Client Protocol (ACP) entra pelo comando dele. O hub roda o comando na pasta da conversa e confere as ferramentas, como nas outras IAs.</p>
      <div className="linha-form">
        <label className="campo">
          Comando do agente
          <input className="mono" value={comando} onChange={(e) => setComando(e.target.value)} placeholder="meu-agente --acp" />
        </label>
        <button type="button" className="botao-p" disabled={!comando.trim() || estado.ocupado} onClick={() => void conectar()}>
          {estado.ocupado ? "Testando…" : "Conectar"}
        </button>
      </div>
      {estado.ok ? <div className="ok-texto">{estado.ok}</div> : null}
      {estado.erro ? <div className="erro-texto">{estado.erro}</div> : null}
    </div>
  );
}

/** As IAs conectadas: a principal (a da conversa no Automático), testar e desconectar. */
function SuasIas(props: { principal: Provedor | undefined }) {
  const conexoes = useLoja((s) => s.ias.conexoes);
  const [testes, setTestes] = useState<Partial<Record<Provedor, string>>>({});
  const terminal = new Set<Provedor>(["codex", "claude_code", "antigravity"]);
  const testar = async (p: Provedor) => {
    setTestes((t) => ({ ...t, [p]: "testando…" }));
    try {
      const { teste } = await pedir<{ teste: { respondeu: string; ms: number } }>("/api/ia/testar", { provedor: p });
      setTestes((t) => ({ ...t, [p]: `respondeu (${teste.respondeu}) em ${(teste.ms / 1000).toFixed(1).replace(".", ",")} s` }));
    } catch (e) {
      setTestes((t) => ({ ...t, [p]: mensagemDe(e) }));
    }
  };
  const acao = async (rota: string, provedor: Provedor) => {
    try {
      await pedir(rota, { provedor, modelo: "" });
      await useLoja.getState().carregarIas();
    } catch (e) {
      useLoja.getState().avisar(mensagemDe(e));
    }
  };
  return (
    <section className="secao" aria-label="As suas IAs">
      <h2>As suas IAs</h2>
      <p>A principal responde a conversa quando o seletor está no Automático. As etapas no Automático se espalham pelas conectadas.</p>
      <ul className="lista-simples">
        {conexoes.map((c) => (
          <li key={c.provedor}>
            <div className="lista-linha">
              <div className="nome">
                <strong>{nomeDaIa(c.provedor)}</strong>
                <span>
                  {NOTA_DA_IA[c.provedor]}
                  {testes[c.provedor] ? ` · ${testes[c.provedor]}` : ""}
                </span>
              </div>
              {props.principal === c.provedor ? (
                <span className="selo verde">principal</span>
              ) : (
                <button type="button" className="botao pequeno" onClick={() => void acao("/api/ia/principal", c.provedor)}>
                  Tornar principal
                </button>
              )}
              <button type="button" className="botao pequeno" onClick={() => void testar(c.provedor)}>
                Testar
              </button>
              {!terminal.has(c.provedor) ? (
                <button type="button" className="botao pequeno" onClick={() => void acao("/api/ia/desconectar", c.provedor)}>
                  Desconectar
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
