/**
 * Etapa 42 (D103): o Codex, o Claude Code e o Antigravity, as três primeiras opções para conectar
 * (a tela Conectar do protótipo).
 *
 * - **Instalar:** o hub baixa o instalador oficial e instala na pasta dele; o progresso mostra as
 *   linhas do instalador, como num terminal. Já instalado, o hub usa a cópia que achou.
 * - **Entrar no navegador:** o login é do próprio programa. O painel abre a página; se ela mostrar
 *   um código, a pessoa cola aqui. Não deu? O hub abre o login numa janela de terminal.
 * - **A cópia que o hub usa:** a versão e onde está; as outras cópias (npm, Homebrew…) aparecem
 *   embaixo, com "Usar esta".
 */
import { ArrowUpRight, Check, ChevronRight, LoaderCircle, SquareTerminal } from "lucide-react";
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { caminhoCurto, type Cli, CLIS, type CopiaDoCli, type Deteccao, type EstadoDoCli, type LoginDoCli, programas, PROVEDOR_DO_CLI, useMotores } from "../motores/conexoes";
import type { Provedor } from "../motores/provedores";
import { cx } from "./util";

const INFO: Record<Cli, { sigla: string; nome: string; conta: string; fonte: string }> = {
  codex: { sigla: "Cx", nome: "Codex", conta: "Com a sua conta do ChatGPT", fonte: "chatgpt.com/codex" },
  claude_code: { sigla: "CC", nome: "Claude Code", conta: "Com a sua conta do Claude (Pro ou Max)", fonte: "claude.ai" },
  antigravity: { sigla: "AG", nome: "Antigravity", conta: "Com a sua conta Google · experimental", fonte: "antigravity.google" },
};

const ORIGEM: Record<CopiaDoCli["origem"], string> = {
  oficial: "instalador oficial",
  npm: "npm",
  homebrew: "Homebrew",
  winget: "WinGet",
  app: "app",
  caminho: "PATH",
  ambiente: "teste",
};

const instalando = (e?: EstadoDoCli) => !!e?.instalacao && ["baixando", "instalando", "conferindo"].includes(e.instalacao.fase);
const entrando = (e?: EstadoDoCli) => !!e?.login && ["abrindo", "esperando"].includes(e.login.fase);

const mensagem = (e: unknown) => (e instanceof Error ? e.message : "Não deu certo.");

/** As IAs de terminal (todas, ou só as de `clis`), com o estado vindo do hub. */
export function IasDeTerminal(props: {
  deteccao: Deteccao | null;
  /** A recomendada pelo que o hub achou no computador. */
  recomendada?: Cli | undefined;
  /** Procura de novo (a detecção conecta quem entrou). */
  aoAtualizar: () => Promise<void> | void;
  /** "Usar": testa e põe como IA principal (no primeiro uso). */
  aoUsar?: ((provedor: Provedor) => void) | undefined;
  clis?: readonly Cli[];
}) {
  const modo = useMotores((s) => s.modo);
  const conexoes = useMotores((s) => s.conexoes);
  const [estados, setEstados] = useState<Partial<Record<Cli, EstadoDoCli & { logado?: boolean }>>>({});
  /** O login do Codex (pelo app-server): espera a conexão aparecer. */
  const [codex, setCodex] = useState<LoginDoCli | null>(null);
  const [vigiar, setVigiar] = useState(0);
  const atualizar = useRef(props.aoAtualizar);
  atualizar.current = props.aoAtualizar;

  // A detecção traz o estado de cada um (onde está, as cópias, se já entrou).
  useEffect(() => {
    const lista = props.deteccao?.clis;
    if (!lista) return;
    setEstados((atual) => {
      const novo = { ...atual };
      for (const e of lista) novo[e.cli] = instalando(atual[e.cli]) || entrando(atual[e.cli]) ? { ...e, instalacao: atual[e.cli]?.instalacao, login: atual[e.cli]?.login } : e;
      return novo;
    });
  }, [props.deteccao]);

  // Enquanto algo anda (instalação, login), acompanha pelo hub; quando termina, procura de novo.
  const andando = CLIS.some((c) => instalando(estados[c]) || entrando(estados[c]));
  const antes = useRef(false);
  useEffect(() => {
    if (!andando && vigiar === 0) {
      if (antes.current) void atualizar.current();
      antes.current = false;
      return;
    }
    antes.current = true;
    const relogio = setInterval(() => {
      void programas
        .estado()
        .then((lista) => {
          setEstados((atual) => {
            const novo = { ...atual };
            for (const e of lista) novo[e.cli] = { ...atual[e.cli], ...e, logado: atual[e.cli]?.logado };
            return novo;
          });
          setVigiar((v) => Math.max(0, v - 1));
        })
        .catch(() => undefined);
    }, 800);
    return () => clearInterval(relogio);
  }, [andando, vigiar]);

  // O Codex entrou (a conexão apareceu): fim da espera.
  useEffect(() => {
    if (conexoes.codex && codex) setCodex(null);
  }, [conexoes.codex, codex]);

  const atualizarUm = useCallback((cli: Cli, mudanca: Partial<EstadoDoCli>) => {
    setEstados((atual) => ({ ...atual, [cli]: { ...(atual[cli] as EstadoDoCli), ...mudanca } }));
    setVigiar(3);
  }, []);

  if (modo !== "hub") {
    return <p className="dica">O Codex, o Claude Code e o Antigravity precisam do hub ligado (o app, ou npm run hub no terminal).</p>;
  }
  return (
    <ul className="clis" aria-label="IAs de terminal">
      {(props.clis ?? CLIS).map((cli) => (
        <LinhaDoCli
          key={cli}
          cli={cli}
          estado={estados[cli]}
          procurando={!props.deteccao}
          conectado={!!conexoes[PROVEDOR_DO_CLI[cli]]}
          recomendada={props.recomendada === cli}
          loginDoCodex={cli === "codex" ? codex : null}
          aoEntrarNoCodex={setCodex}
          aoMudar={(m) => atualizarUm(cli, m)}
          aoUsar={props.aoUsar}
        />
      ))}
    </ul>
  );
}

function LinhaDoCli(props: {
  cli: Cli;
  estado: (EstadoDoCli & { logado?: boolean }) | undefined;
  procurando: boolean;
  conectado: boolean;
  recomendada: boolean;
  loginDoCodex: LoginDoCli | null;
  aoEntrarNoCodex: (l: LoginDoCli | null) => void;
  aoMudar: (m: Partial<EstadoDoCli>) => void;
  aoUsar?: ((provedor: Provedor) => void) | undefined;
}) {
  const { cli, estado: e } = props;
  const info = INFO[cli];
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [verCopias, setVerCopias] = useState(false);
  const abriu = useRef<string | undefined>(undefined);
  const instalacao = e?.instalacao;
  const login = cli === "codex" ? props.loginDoCodex : e?.login;
  const instalado = !!e?.caminho;
  const pronto = props.conectado || (login?.fase === "pronto" && cli !== "codex");
  const emInstalacao = instalando(e);
  const esperandoLogin = !!login && ["abrindo", "esperando"].includes(login.fase) && !pronto;

  // A página de login: o painel abre quando o programa não abre sozinho (Codex e agy), uma vez.
  useEffect(() => {
    if (!login?.url || login.abreSozinho || login.noTerminal || abriu.current === login.url || pronto) return;
    abriu.current = login.url;
    window.open(login.url, "_blank", "noopener");
  }, [login?.url, login?.abreSozinho, login?.noTerminal, pronto]);

  async function fazer(acao: () => Promise<void>) {
    setErro(null);
    setOcupado(true);
    try {
      await acao();
    } catch (x) {
      setErro(mensagem(x));
    } finally {
      setOcupado(false);
    }
  }

  const instalar = (atualizar = false) =>
    fazer(async () => {
      props.aoMudar({ instalacao: await programas.instalar(cli, atualizar) });
    });
  const entrar = () =>
    fazer(async () => {
      abriu.current = undefined;
      const l = await programas.entrar(cli);
      if (cli === "codex") props.aoEntrarNoCodex(l);
      else props.aoMudar({ login: l });
    });
  const noTerminal = () =>
    fazer(async () => {
      props.aoMudar({ login: await programas.terminal(cli) });
    });
  const enviarCodigo = (ev: FormEvent) => {
    ev.preventDefault();
    if (!codigo.trim()) return;
    void fazer(async () => {
      props.aoMudar({ login: await programas.codigo(cli, codigo.trim()) });
      setCodigo("");
    });
  };
  const usar = (caminho: string) =>
    fazer(async () => {
      const novo = await programas.usar(cli, caminho);
      props.aoMudar(novo);
    });

  let acao: ReactNode;
  if (pronto) {
    acao = (
      <span className="cli-acao">
        <span className="cli-ok">
          <Check size={15} strokeWidth={2.2} /> Conectado
        </span>
        {props.aoUsar && (
          <button type="button" className="botao" onClick={() => props.aoUsar?.(PROVEDOR_DO_CLI[cli])}>
            Usar
          </button>
        )}
      </span>
    );
  } else if (emInstalacao) {
    acao = (
      <button type="button" className="link" onClick={() => void fazer(() => programas.cancelar(cli))}>
        Cancelar
      </button>
    );
  } else if (esperandoLogin) {
    acao = (
      <span className="cli-esperando" role="status">
        <LoaderCircle size={14} className="girando" /> {login?.noTerminal ? "Esperando o login no terminal…" : "Esperando o login no navegador…"}
      </span>
    );
  } else if (props.procurando && !e) {
    acao = (
      <span className="cli-esperando">
        <LoaderCircle size={14} className="girando" /> Procurando…
      </span>
    );
  } else if (instalado) {
    acao = (
      <button type="button" className="botao botao-primario" disabled={ocupado} onClick={() => void entrar()}>
        Entrar no navegador
      </button>
    );
  } else {
    acao = (
      <button type="button" className="botao botao-primario" disabled={ocupado || e?.doAmbiente} onClick={() => void instalar()}>
        Instalar
      </button>
    );
  }

  const outras = (e?.copias ?? []).filter((c) => c.caminho !== e?.caminho);
  const temOficial = (e?.copias ?? []).some((c) => c.origem === "oficial" && c.funciona);
  const meta = instalado && e ? [e.versao, caminhoCurto(e.caminho!), e.escolha === "pessoa" ? "escolhida por você" : e.doHub ? "instalada pelo hub" : undefined].filter(Boolean) : [];

  return (
    <li className={cx("cli", pronto && "cli-pronto")}>
      <div className="cli-linha">
        <span className="cli-sigla" aria-hidden="true">
          {info.sigla}
        </span>
        <span className="cli-nome">
          <strong>
            {info.nome}
            {props.recomendada && !pronto && <span className="opcao-selo opcao-selo-recomendado">recomendado</span>}
          </strong>
          <small>{info.conta}</small>
        </span>
        {acao}
      </div>

      {emInstalacao && instalacao && (
        <div className="cli-terminal" role="log" aria-live="polite" aria-label={`Instalando o ${info.nome}`}>
          <span className="cli-terminal-prompt">› instalador oficial: {info.fonte}</span>
          {instalacao.linhas.slice(-6).map((linha, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: as linhas do terminal não têm id
            <span key={`${i}-${linha}`}>{linha}</span>
          ))}
          <span className="cli-barra" aria-hidden="true">
            <span />
          </span>
        </div>
      )}

      {instalacao?.fase === "erro" && !emInstalacao && !instalado && (
        <div className="cli-corpo">
          <p className="dica dica-aviso">{instalacao.erro}</p>
          {instalacao.linhas.length > 0 && (
            <div className="cli-terminal cli-terminal-parado" role="log">
              {instalacao.linhas.slice(-4).map((linha, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: as linhas do terminal não têm id
                <span key={`${i}-${linha}`}>{linha}</span>
              ))}
            </div>
          )}
        </div>
      )}

      {instalacao?.fase === "pronto" && instalacao.jaEstava && !pronto && (
        <p className="dica cli-corpo">Já estava instalado neste computador: o hub usa essa cópia, sem instalar outra.</p>
      )}

      {!instalado && !emInstalacao && !props.procurando && instalacao?.fase !== "erro" && (
        <p className="dica cli-corpo">
          {e?.pastaFixa ? "O instalador oficial põe em" : "O hub instala pelo instalador oficial em"} {caminhoCurto(e?.pasta ?? "~/.local/bin")}.
        </p>
      )}

      {esperandoLogin && login && (
        <div className="cli-corpo cli-login">
          {login.url && !login.noTerminal && (
            <a className="link" href={login.url} target="_blank" rel="noreferrer">
              {login.abreSozinho ? "Não abriu? Abrir a página de login" : "Abrir a página de login de novo"} <ArrowUpRight size={12} />
            </a>
          )}
          {login.pedeCodigo && !login.noTerminal && cli !== "codex" && (
            <form className="cli-codigo" onSubmit={enviarCodigo}>
              <label>
                <span>O navegador mostrou um código? Cole aqui.</span>
                <input value={codigo} onChange={(x) => setCodigo(x.target.value)} placeholder="código do navegador" autoComplete="off" spellCheck={false} />
              </label>
              <button type="submit" className="botao botao-primario" disabled={ocupado || !codigo.trim()}>
                Confirmar
              </button>
            </form>
          )}
          {login.codigoEnviado && <p className="dica">Código enviado. Conferindo…</p>}
          {cli !== "codex" && !login.noTerminal && (
            <button type="button" className="link" disabled={ocupado} onClick={() => void noTerminal()}>
              <SquareTerminal size={12} /> Não deu? Entrar pelo terminal
            </button>
          )}
          {login.noTerminal && <p className="dica">Siga o login na janela do terminal que abriu. Esta tela continua sozinha.</p>}
        </div>
      )}

      {login?.fase === "erro" && !pronto && (
        <div className="cli-corpo">
          <p className="dica dica-aviso">{login.erro}</p>
          <div className="linha-botoes">
            <button type="button" className="botao" disabled={ocupado} onClick={() => void entrar()}>
              Tentar de novo
            </button>
            {cli !== "codex" && (
              <button type="button" className="link" disabled={ocupado} onClick={() => void noTerminal()}>
                <SquareTerminal size={12} /> Entrar pelo terminal
              </button>
            )}
          </div>
        </div>
      )}

      {erro && <p className="dica dica-aviso cli-corpo">{erro}</p>}

      {meta.length > 0 && !emInstalacao && (
        <div className="cli-meta">
          {meta.map((m) => (
            <span key={m}>{m}</span>
          ))}
          {outras.length > 0 && (
            <button type="button" className="link" aria-expanded={verCopias} onClick={() => setVerCopias(!verCopias)}>
              {outras.length === 1 ? "outra cópia" : `outras ${outras.length} cópias`} <ChevronRight size={11} className={cx("seta-toggle", verCopias && "aberta")} />
            </button>
          )}
        </div>
      )}

      {verCopias && outras.length > 0 && (
        <div className="cli-copias">
          <p className="dica">O hub usa só a cópia de cima. As outras ficam como estão; para apagar uma, use o mesmo instalador que a pôs (no npm: npm uninstall -g).</p>
          <ul>
            {outras.map((c) => (
              <li key={c.caminho}>
                <span className="cli-copia-onde">{caminhoCurto(c.caminho)}</span>
                <span className="dica">
                  {ORIGEM[c.origem]}
                  {c.versao ? ` · ${c.versao}` : ""}
                  {c.funciona ? "" : " · não respondeu"}
                </span>
                {c.funciona && (
                  <button type="button" className="link" disabled={ocupado} onClick={() => void usar(c.caminho)}>
                    Usar esta
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!temOficial && !e?.doAmbiente && (
            <button type="button" className="link" disabled={ocupado} onClick={() => void instalar(true)}>
              Instalar a oficial pelo hub
            </button>
          )}
        </div>
      )}
    </li>
  );
}
