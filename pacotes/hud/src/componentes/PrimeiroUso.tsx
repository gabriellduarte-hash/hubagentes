/**
 * Primeiro uso (v5, D33): ao entrar sem IA, o início vira uma conversa curta para conectar uma.
 *
 * - O hub procura sozinho o que já existe no computador (Codex logado, Ollama rodando). Se o
 *   Codex já tem conta, conecta sem perguntar nada.
 * - Os caminhos, do mais fácil ao mais manual: entrar com o Claude (Claude Code, D44) ou com o
 *   ChatGPT (Codex), entrar com o OpenRouter, Ollama no computador, ou colar qualquer chave (o
 *   hub reconhece de quem é).
 * - Depois, o teste automático aparece como uma lista: conta, modelos, resposta, ferramentas e
 *   streaming. Deu certo: sugestões de primeiro pedido. Detalhes ficam em IA da equipe.
 */
import { ArrowRight, ArrowUpRight, Check, ChevronRight, KeyRound, LoaderCircle, LogIn, Mail, Minus, Search, TriangleAlert, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { armazenamento } from "../estado/armazenamento";
import { useLoja } from "../estado/loja";
import { conectarOpenRouter, type Deteccao, detectarNoComputador, entrarNoCodex, type ResultadoConexao, useMotores } from "../motores/conexoes";
import { type Ajuda, detectarProvedor, ErroMotor, nomeCurto, type Provedor, PROVEDORES, rotuloDoMotor } from "../motores/provedores";
import type { ResultadoTeste } from "@hubagentes/nucleo";
import { useContaEmail } from "../estado/contaEmail";
import { Comando } from "./Comando";
import { ConectarTavily } from "./ConectarTavily";
import { PerguntaDadosDeUso, registrarPrimeiroUso } from "./DadosDeUso";
import { FormularioEmail } from "./Integracoes";
import { PassoOllama } from "./PassoOllama";
import { Personagem } from "./Personagem";
import { SUGESTOES } from "./PedidoRapido";
import { corDoCargo, cx } from "./util";

const PULADO = "hubagentes:primeiro-uso";

export const primeiroUsoPulado = () => armazenamento.ler(PULADO) === "pulado";

/** Resultado que chega de fora (a volta do login do OpenRouter), para a lista de teste mostrar. */
export const useVoltaDoLogin = create<{ resultado: (ResultadoConexao & { provedor: Provedor }) | null; erro: string | null }>(() => ({
  resultado: null,
  erro: null,
}));

type Caminho = "claude" | "chatgpt" | "openrouter" | "ollama" | "chave";

type Teste =
  | { estado: "rodando"; provedor: Provedor }
  | { estado: "ok"; provedor: Provedor; teste: ResultadoTeste }
  | { estado: "erro"; provedor: Provedor; tipo: string; mensagem: string; ajuda?: Ajuda | undefined };

/** Uma fala do hub (o Loop), como num chat. */
function Fala({ children }: { children: ReactNode }) {
  return (
    <div className="fala">
      <span className="fala-avatar" aria-hidden="true">
        <Personagem quem="loop" tamanho={18} />
      </span>
      <div className="fala-corpo">{children}</div>
    </div>
  );
}

function Opcao(props: { titulo: string; detalhe: string; selo?: string; icone: ReactNode; ativa?: boolean; aoClicar: () => void }) {
  return (
    <button type="button" className={cx("opcao", props.ativa && "ativa")} onClick={props.aoClicar} aria-expanded={props.ativa}>
      <span className="opcao-icone">{props.icone}</span>
      <span className="opcao-texto">
        <strong>
          {props.titulo}
          {props.selo && <span className="opcao-selo">{props.selo}</span>}
        </strong>
        <small>{props.detalhe}</small>
      </span>
      <ChevronRight size={15} className="opcao-seta" />
    </button>
  );
}

const segundos = (ms: number) => (ms < 100 ? "menos de 0,1 s" : `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`);

/** A lista do teste automático. Os itens aparecem um a um, como quem confere. */
function ListaDoTeste({ t, aoTentar, aoVoltar }: { t: Teste; aoTentar: () => void; aoVoltar: () => void }) {
  const [vistos, setVistos] = useState(0);
  useEffect(() => {
    if (t.estado === "rodando") {
      setVistos(0);
      return;
    }
    setVistos(0);
    const relogio = setInterval(() => setVistos((v) => (v >= 5 ? (clearInterval(relogio), v) : v + 1)), 160);
    return () => clearInterval(relogio);
  }, [t]);

  // Em qual item o erro aparece: chave na conta, modelo nos modelos, o resto na resposta.
  const falhouEm = t.estado === "erro" ? (t.tipo === "chave" || t.tipo === "config" ? 0 : t.tipo === "modelo" ? 1 : 2) : -1;
  const teste = t.estado === "ok" ? t.teste : undefined;
  const itens: { nome: string; ok?: boolean | undefined; detalhe?: string | undefined; opcional?: boolean }[] = [
    { nome: "Conta", ok: true, detalhe: t.provedor === "codex" ? "login do ChatGPT" : t.provedor === "claude_code" ? "login do Claude Code" : PROVEDORES[t.provedor].conecta === "local" ? "no computador" : "chave aceita" },
    { nome: "Modelos", ok: true, detalhe: teste ? (t.provedor === "codex" ? "o do seu plano" : `${teste.totalModelos} disponíveis`) : undefined },
    { nome: "Resposta", ok: true, detalhe: teste ? `${teste.respondeu} em ${segundos(teste.ms)}` : undefined },
    { nome: "Ferramentas", ok: teste?.ferramentas, detalhe: teste ? (teste.ferramentas ? "lê e salva arquivos" : teste.ferramentas === false ? "este modelo não usa" : "não testado") : undefined, opcional: true },
    { nome: "Streaming", ok: teste?.streaming, detalhe: teste ? (teste.streaming ? "texto ao vivo" : teste.streaming === false ? "resposta de uma vez" : "não testado") : undefined, opcional: true },
  ];

  return (
    <div className="teste" aria-live="polite">
      <ul className="teste-lista">
        {itens.map((item, i) => {
          const rodando = t.estado === "rodando" || (t.estado === "ok" && i >= vistos) || (t.estado === "erro" && i === falhouEm && vistos < i);
          const falhou = t.estado === "erro" && i === falhouEm && vistos >= i;
          const pulado = t.estado === "erro" && i > falhouEm;
          return (
            <li key={item.nome} className={cx("teste-item", falhou && "falhou", pulado && "pulado")}>
              <span className="teste-marca">
                {pulado ? (
                  <Minus size={13} />
                ) : rodando ? (
                  <LoaderCircle size={13} className="girando" />
                ) : falhou ? (
                  <X size={13} />
                ) : item.ok ? (
                  <Check size={13} />
                ) : (
                  <Minus size={13} />
                )}
              </span>
              <span className="teste-nome">{item.nome}</span>
              {!rodando && !pulado && !falhou && item.detalhe && <span className="teste-detalhe">{item.detalhe}</span>}
            </li>
          );
        })}
      </ul>
      {t.estado === "erro" && vistos >= falhouEm && (
        <div className="teste-erro" role="alert">
          <p>{t.mensagem}</p>
          {t.ajuda && (
            <p className="dica">
              {t.ajuda.texto}{" "}
              {t.ajuda.link && (
                <a className="link" href={t.ajuda.link} target="_blank" rel="noreferrer">
                  {t.ajuda.rotulo ?? "Abrir"} <ArrowUpRight size={12} />
                </a>
              )}
            </p>
          )}
          <div className="linha-botoes">
            <button type="button" className="botao" onClick={aoTentar}>
              Tentar de novo
            </button>
            <button type="button" className="botao botao-fantasma" onClick={aoVoltar}>
              Escolher outra forma
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * D44: depois da IA, as ferramentas que a equipe mais usa, em passos opcionais: a busca na web
 * pela Tavily (recomendada; sem ela, a busca funciona com limite) e o e-mail para envio (cada
 * envio pede a confirmação da pessoa). Conectar aqui é o mesmo que em Ferramentas.
 */
function PassosDeFerramentas() {
  const [aberto, setAberto] = useState<"busca" | "email" | null>(null);
  const [tavily, setTavily] = useState(false);
  const email = useContaEmail();
  const carregarBusca = () =>
    fetch("/api/busca")
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: { conectada?: boolean }) => setTavily(!!d.conectada))
      .catch(() => undefined);
  useEffect(() => {
    void carregarBusca();
    void useContaEmail.getState().recarregar();
  }, []);
  return (
    <div className="opcoes passos-ferramentas" role="list">
      <Opcao
        icone={<Search size={16} strokeWidth={1.75} />}
        titulo="Pesquisar na web com a Tavily"
        detalhe={tavily ? "Conectada: a equipe busca com a sua conta" : "Resultados com o trecho que importa: preços, datas, números"}
        selo={tavily ? "conectada" : "recomendado"}
        ativa={aberto === "busca"}
        aoClicar={() => setAberto(aberto === "busca" ? null : "busca")}
      />
      {aberto === "busca" && (
        <div className="opcao-corpo">
          {tavily ? (
            <p className="dica">
              <Check size={12} /> A Tavily está conectada. Dá para trocar em Ferramentas.
            </p>
          ) : (
            <>
              <ConectarTavily
                aoConectar={() => {
                  setAberto(null);
                  void carregarBusca();
                }}
              />
              <p className="dica">Sem conectar, a equipe busca do mesmo jeito, pela Tavily sem conta (com limite) e pelo DuckDuckGo.</p>
            </>
          )}
        </div>
      )}
      <Opcao
        icone={<Mail size={16} strokeWidth={1.75} />}
        titulo="Enviar e-mails pela sua conta"
        detalhe={email.conectada ? `Conectado: ${email.conta ?? "sua conta"}` : "Cada envio pede a sua confirmação"}
        selo={email.conectada ? "conectado" : undefined}
        ativa={aberto === "email"}
        aoClicar={() => setAberto(aberto === "email" ? null : "email")}
      />
      {aberto === "email" && (
        <div className="opcao-corpo">
          {email.conectada ? (
            <p className="dica">
              <Check size={12} /> E-mail conectado. Quando um pedido disser para enviar, o resultado mostra "Confirme o envio".
            </p>
          ) : (
            <>
              <p className="dica">
                Quando um pedido disser "envie para…", o hub mostra a mensagem e o anexo e só envia depois do seu clique. Entre com o Google, ou
                use uma senha de app do Gmail (ou o SMTP do seu provedor).
              </p>
              <FormularioEmail aoConectar={() => setAberto(null)} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * D48: ao terminar o primeiro uso, quais passos foram feitos ou pulados (o hub só guarda se a
 * pessoa aceitou enviar dados de uso, e só a categoria de cada passo).
 */
async function registrarPassos() {
  const buscaOk = await fetch("/api/busca").then((r) => r.json() as Promise<{ conectada?: boolean }>).catch(() => ({ conectada: false }));
  await useContaEmail.getState().recarregar();
  registrarPrimeiroUso("ia", "conectado");
  registrarPrimeiroUso("tavily", buscaOk.conectada ? "conectado" : "pulado");
  registrarPrimeiroUso("email", useContaEmail.getState().conectada ? "conectado" : "pulado");
}

/** Onde conseguir uma chave, por IA (escondido num toggle). */
const ONDE_PEGAR: Provedor[] = ["gemini", "groq", "openrouter", "github", "mistral", "openai"];

/**
 * `embutido`: a mesma conversa dentro de IA da equipe ("Conectar outra IA"), sem o título, o
 * "Pular" e as sugestões de pedido.
 */
export function PrimeiroUso({ aoTerminar, embutido = false }: { aoTerminar: (pedido?: string, cargo?: string) => void; embutido?: boolean }) {
  const modo = useMotores((s) => s.modo);
  const conexoes = useMotores((s) => s.conexoes);
  const volta = useVoltaDoLogin();
  const [caminho, setCaminho] = useState<Caminho | null>(null);
  const [deteccao, setDeteccao] = useState<Deteccao | null>(null);
  const [procurando, setProcurando] = useState(false);
  const [teste, setTeste] = useState<Teste | null>(null);
  const [esperandoLogin, setEsperandoLogin] = useState(false);
  const [erroCodex, setErroCodex] = useState<string | null>(null);
  const [chave, setChave] = useState("");
  const [escolhaManual, setEscolhaManual] = useState<Provedor | null>(null);
  const [verOnde, setVerOnde] = useState(false);
  const tentar = useRef<() => void>(() => undefined);
  const hub = modo === "hub";

  async function procurar() {
    if (!hub) return;
    setProcurando(true);
    try {
      setDeteccao(await detectarNoComputador());
    } catch {
      // hub sem resposta agora: fica o que já se sabia
    } finally {
      setProcurando(false);
    }
  }

  // Ao abrir: procura o que já existe no computador.
  // biome-ignore lint/correctness/useExhaustiveDependencies: uma vez, ao abrir (e quando o hub aparece)
  useEffect(() => {
    void procurar();
  }, [hub]);

  async function rodarTeste(provedor: Provedor, fazer: () => Promise<ResultadoTeste>) {
    tentar.current = () => void rodarTeste(provedor, fazer);
    setTeste({ estado: "rodando", provedor });
    try {
      setTeste({ estado: "ok", provedor, teste: await fazer() });
    } catch (e) {
      const erro = e instanceof ErroMotor ? e : null;
      setTeste({
        estado: "erro",
        provedor,
        tipo: erro?.tipo ?? "resposta",
        mensagem: e instanceof Error ? e.message : "Não deu certo.",
        ajuda: erro?.ajuda,
      });
    }
  }

  // A volta do login do OpenRouter: mostra o teste que já rodou.
  useEffect(() => {
    if (volta.resultado) {
      setCaminho("openrouter");
      setTeste({ estado: "ok", provedor: volta.resultado.provedor, teste: volta.resultado.teste });
      useVoltaDoLogin.setState({ resultado: null });
    } else if (volta.erro) {
      setCaminho("openrouter");
      setTeste({ estado: "erro", provedor: "openrouter", tipo: "chave", mensagem: volta.erro });
      tentar.current = () => void conectarOpenRouter(false, "inicio");
      useVoltaDoLogin.setState({ erro: null });
    }
  }, [volta]);

  // O Codex terminou o login (o hub avisa e as conexões mudam): testa.
  const codexConectado = !!conexoes.codex;
  const codexJaEstava = useRef(codexConectado);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reage à conexão do Codex aparecer
  useEffect(() => {
    if (!codexConectado || codexJaEstava.current || teste) return;
    setEsperandoLogin(false);
    setCaminho("chatgpt");
    void rodarTeste("codex", () => useMotores.getState().testar("codex"));
  }, [codexConectado]);

  // D44: o Claude Code já logado conecta sozinho quando o hub procura: o teste aparece e a
  // introdução segue para as ferramentas, como no Codex.
  const claudeLigado = !!conexoes.claude_code;
  const claudeJaEstava = useRef(claudeLigado);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reage à conexão do Claude Code aparecer
  useEffect(() => {
    if (!claudeLigado || claudeJaEstava.current || teste) return;
    setCaminho("claude");
    void rodarTeste("claude_code", async () => {
      const t = await useMotores.getState().testar("claude_code");
      if (!embutido) useLoja.getState().atualizarCaderno({ motor_padrao: { provedor: "claude_code", modelo: t.modelo } });
      return t;
    });
  }, [claudeLigado]);

  async function entrarComChatgpt() {
    setErroCodex(null);
    try {
      const url = await entrarNoCodex();
      setEsperandoLogin(true);
      window.open(url, "_blank", "noopener");
    } catch (e) {
      setErroCodex(e instanceof Error ? e.message : "Não deu para começar o login.");
    }
  }

  const detectada = detectarProvedor(chave);
  const provedorDaChave: Provedor | undefined = escolhaManual ?? detectada.provedor;

  function conectarChave() {
    const p = provedorDaChave;
    if (!p || !chave.trim()) return;
    const valor = chave.trim();
    void rodarTeste(p, async () => (await useMotores.getState().conectar(p, valor)).teste).then(() => setChave(""));
  }

  /** Conecta o modelo escolhido. Na introdução, ele vira o da equipe; em IA da equipe, só se não houver outro. */
  function conectarOllama(modelo: string) {
    void rodarTeste("ollama", async () => {
      const { caderno } = useLoja.getState();
      const semEquipe = !caderno.motor_padrao || !useMotores.getState().conexoes[caderno.motor_padrao.provedor];
      const r = await useMotores.getState().conectar("ollama", "", false, modelo);
      if (!embutido || semEquipe) useLoja.getState().atualizarCaderno({ motor_padrao: { provedor: "ollama", modelo } });
      return r.teste;
    });
  }

  function pular() {
    armazenamento.gravar(PULADO, "pulado");
    aoTerminar();
  }

  const voltarAoInicio = () => {
    setTeste(null);
    setCaminho(null);
  };

  const pronto = teste?.estado === "ok";
  const motor = useLoja((s) => s.caderno.motor_padrao);
  const codex = deteccao?.codex;
  const ollama = deteccao?.ollama;
  const claudeCode = deteccao?.claudeCode;
  const claudeConectado = !!conexoes.claude_code;
  // D44: o comando de instalação oficial do Claude Code muda com o sistema.
  const instalarClaude =
    ollama?.plataforma === "windows" ? "irm https://claude.ai/install.ps1 | iex" : "curl -fsSL https://claude.ai/install.sh | bash";

  /** Conecta o Claude Code (o login é dele: o hub só confere e testa) e o põe na equipe. */
  function conectarClaude() {
    void rodarTeste("claude_code", async () => {
      const r = claudeConectado ? { teste: await useMotores.getState().testar("claude_code") } : await useMotores.getState().conectar("claude_code", "");
      if (!embutido) useLoja.getState().atualizarCaderno({ motor_padrao: { provedor: "claude_code", modelo: r.teste.modelo } });
      return r.teste;
    });
  }

  return (
    <div className={cx("primeiro-uso", embutido && "embutido")}>
      {!embutido && (
        <header className="primeiro-uso-topo">
          <span className="rotulo-mono">Primeiro uso</span>
          <h1>Conecte uma IA para a equipe trabalhar</h1>
          <p className="dica">Leva um minuto. Dá para trocar depois em IA da equipe.</p>
        </header>
      )}

      <div className="conversa-intro">
        {!teste && (
          <>
            <Fala>
              <p>
                {procurando
                  ? "Procurando o que já existe neste computador…"
                  : embutido
                    ? "Como você quer conectar?"
                  : claudeCode?.conta?.logado
                    ? "Achei o Claude Code neste computador, já com a sua conta. Conecte e a equipe usa o seu plano do Claude."
                  : codex?.instalado && !codex.conta?.tipo
                    ? "Achei o Codex neste computador. Entre com a sua conta do ChatGPT e a equipe usa o seu plano."
                    : ollama?.rodando
                      ? `Achei o Ollama rodando aqui, com ${ollama.modelos.length} modelo${ollama.modelos.length === 1 ? "" : "s"}.`
                      : "Como você quer conectar?"}
              </p>
            </Fala>

            <div className="opcoes" role="list">
              <Opcao
                icone={<span className="opcao-letra">C</span>}
                titulo="Entrar com o Claude"
                detalhe="Usa o seu plano (Pro ou Max), pelo Claude Code"
                selo={claudeConectado ? "conectado" : claudeCode?.instalado ? "encontrado" : undefined}
                ativa={caminho === "claude"}
                aoClicar={() => setCaminho(caminho === "claude" ? null : "claude")}
              />
              {caminho === "claude" && (
                <div className="opcao-corpo">
                  {!hub ? (
                    <p className="dica">O Claude Code precisa do hub ligado. No terminal: <code>npm run hub</code> e abra http://localhost:4321.</p>
                  ) : claudeCode && !claudeCode.instalado ? (
                    <>
                      <p>O Claude Code ainda não está instalado. Instale uma vez, no {ollama?.plataforma === "windows" ? "PowerShell" : "terminal"}:</p>
                      <Comando texto={instalarClaude} />
                      <p>Depois, entre com a sua conta do Claude:</p>
                      <Comando texto="claude auth login" />
                      <div className="linha-botoes">
                        <button type="button" className="botao" disabled={procurando} onClick={() => void procurar()}>
                          {procurando ? <LoaderCircle size={14} className="girando" /> : null} Verificar de novo
                        </button>
                        <a className="link" href={PROVEDORES.claude_code.criarChave} target="_blank" rel="noreferrer">
                          Sobre o Claude Code <ArrowUpRight size={12} />
                        </a>
                      </div>
                    </>
                  ) : claudeCode?.instalado && !claudeCode.conta?.logado && !claudeConectado ? (
                    <>
                      <p>O Claude Code está instalado. Entre com a sua conta do Claude, uma vez, no {ollama?.plataforma === "windows" ? "PowerShell" : "terminal"}:</p>
                      <Comando texto="claude auth login" />
                      <div className="linha-botoes">
                        <button type="button" className="botao botao-primario" disabled={procurando} onClick={() => void procurar()}>
                          {procurando ? <LoaderCircle size={14} className="girando" /> : null} Já entrei, verificar
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <button type="button" className="botao botao-primario" disabled={procurando} onClick={conectarClaude}>
                        {claudeConectado ? "Usar o Claude Code na equipe" : "Conectar o Claude Code"} <ArrowRight size={14} />
                      </button>
                      <p className="dica">O login fica no Claude Code; o hub nunca vê a sua senha.</p>
                    </>
                  )}
                </div>
              )}

              <Opcao
                icone={<LogIn size={16} strokeWidth={1.75} />}
                titulo="Entrar com o ChatGPT"
                detalhe="Usa o seu plano, pelo Codex"
                selo={codex?.instalado ? "encontrado" : undefined}
                ativa={caminho === "chatgpt"}
                aoClicar={() => setCaminho(caminho === "chatgpt" ? null : "chatgpt")}
              />
              {caminho === "chatgpt" && (
                <div className="opcao-corpo">
                  {!hub ? (
                    <p className="dica">O Codex precisa do hub ligado. No terminal: <code>npm run hub</code> e abra http://localhost:4321.</p>
                  ) : codex && !codex.instalado ? (
                    <>
                      <p>O Codex ainda não está instalado. Instale uma vez e volte:</p>
                      <Comando texto="npm install -g @openai/codex" />
                      <div className="linha-botoes">
                        <button type="button" className="botao" disabled={procurando} onClick={() => void procurar()}>
                          {procurando ? <LoaderCircle size={14} className="girando" /> : null} Verificar de novo
                        </button>
                        <a className="link" href={PROVEDORES.codex.criarChave} target="_blank" rel="noreferrer">
                          Sobre o Codex <ArrowUpRight size={12} />
                        </a>
                      </div>
                    </>
                  ) : esperandoLogin ? (
                    <p className="esperando">
                      <LoaderCircle size={14} className="girando" /> Termine o login na janela que abriu. Esta tela continua sozinha.
                    </p>
                  ) : (
                    <>
                      <button type="button" className="botao botao-primario" disabled={procurando} onClick={() => void entrarComChatgpt()}>
                        Abrir o login do ChatGPT <ArrowUpRight size={14} />
                      </button>
                      <p className="dica">O login fica no Codex; o hub nunca vê a sua senha.</p>
                    </>
                  )}
                  {erroCodex && <p className="dica dica-aviso">{erroCodex}</p>}
                </div>
              )}

              <Opcao
                icone={<span className="opcao-letra">OR</span>}
                titulo="Entrar com o OpenRouter"
                detalhe="Grátis, sem cartão. Vários modelos"
                ativa={caminho === "openrouter"}
                aoClicar={() => setCaminho(caminho === "openrouter" ? null : "openrouter")}
              />
              {caminho === "openrouter" && (
                <div className="opcao-corpo">
                  <button type="button" className="botao botao-primario" onClick={() => void conectarOpenRouter(false, "inicio")}>
                    Entrar com o OpenRouter <ArrowRight size={14} />
                  </button>
                  <p className="dica">Você entra na sua conta e volta para cá, sem copiar chave.</p>
                </div>
              )}

              <Opcao
                icone={<span className="opcao-letra">⌘</span>}
                titulo="Ollama neste computador"
                detalhe={
                  ollama?.rodando
                    ? ollama.modelos.length
                      ? `${ollama.modelos.length} modelo${ollama.modelos.length === 1 ? "" : "s"} baixado${ollama.modelos.length === 1 ? "" : "s"}`
                      : "Ligado, sem modelos: o hub baixa um"
                    : ollama?.instalado
                      ? "Instalado, mas desligado"
                      : "Roda offline, sem conta"
                }
                selo={ollama?.rodando ? "encontrado" : undefined}
                ativa={caminho === "ollama"}
                aoClicar={() => setCaminho(caminho === "ollama" ? null : "ollama")}
              />
              {caminho === "ollama" && (
                <div className="opcao-corpo">
                  <PassoOllama hub={hub} ollama={ollama} procurando={procurando} procurar={procurar} conectar={conectarOllama} />
                </div>
              )}

              <Opcao
                icone={<KeyRound size={16} strokeWidth={1.75} />}
                titulo="Colar uma chave de API"
                detalhe="Gemini, Groq, OpenAI, Mistral, GitHub…"
                ativa={caminho === "chave"}
                aoClicar={() => setCaminho(caminho === "chave" ? null : "chave")}
              />
              {caminho === "chave" && (
                <div className="opcao-corpo">
                  <div className="linha-editavel">
                    <input
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Cole a chave aqui"
                      value={chave}
                      onChange={(e) => {
                        setChave(e.target.value);
                        setEscolhaManual(null);
                      }}
                      onKeyDown={(e) => e.key === "Enter" && conectarChave()}
                      aria-label="Chave de API"
                    />
                    <button type="button" className="botao botao-primario" disabled={!provedorDaChave || !chave.trim()} onClick={conectarChave}>
                      Conectar
                    </button>
                  </div>
                  {chave.trim().length > 6 &&
                    (detectada.aviso ? (
                      <p className="dica dica-aviso">{detectada.aviso}</p>
                    ) : detectada.provedor && !escolhaManual ? (
                      <p className="dica">
                        <Check size={12} /> Chave do {PROVEDORES[detectada.provedor].nome}.
                      </p>
                    ) : (
                      <div className="escolha-ia">
                        <span className="dica">De qual IA é?</span>
                        {ONDE_PEGAR.map((p) => (
                          <button key={p} type="button" className={cx("pilula-botao", escolhaManual === p && "escolhida")} onClick={() => setEscolhaManual(p)}>
                            {nomeCurto(p)}
                          </button>
                        ))}
                      </div>
                    ))}
                  <button type="button" className="link" aria-expanded={verOnde} onClick={() => setVerOnde(!verOnde)}>
                    Onde consigo uma chave grátis? <ChevronRight size={12} className={cx("seta-toggle", verOnde && "aberta")} />
                  </button>
                  {verOnde && (
                    <ul className="onde-pegar">
                      {ONDE_PEGAR.map((p) => (
                        <li key={p}>
                          <a href={PROVEDORES[p].criarChave} target="_blank" rel="noreferrer">
                            <strong>{PROVEDORES[p].nome}</strong>
                            <span>{PROVEDORES[p].plano === "gratis" ? "grátis" : "pago"}</span>
                            <ArrowUpRight size={13} />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {teste && (
          <>
            <Fala>
              <p>
                {teste.estado === "rodando"
                  ? `Testando o ${nomeCurto(teste.provedor)}…`
                  : teste.estado === "ok"
                    ? `${nomeCurto(teste.provedor)} conectado.`
                    : `O ${nomeCurto(teste.provedor)} não passou no teste.`}
              </p>
            </Fala>
            <ListaDoTeste t={teste} aoTentar={() => tentar.current()} aoVoltar={voltarAoInicio} />
          </>
        )}

        {pronto && embutido && (
          <div className="linha-botoes primeiro-uso-seguir">
            {motor?.provedor !== teste.provedor && (
              <button
                type="button"
                className="botao botao-primario"
                onClick={() => {
                  useLoja.getState().atualizarCaderno({ motor_padrao: { provedor: teste.provedor, modelo: teste.teste.modelo } });
                  aoTerminar();
                }}
              >
                Usar {nomeCurto(teste.provedor)} na equipe
              </button>
            )}
            <button type="button" className="botao" onClick={() => aoTerminar()}>
              {motor?.provedor !== teste.provedor ? "Só conectar" : "Feito"}
            </button>
          </div>
        )}

        {pronto && !embutido && (
          <>
            <Fala>
              <p>
                Pronto. A equipe trabalha com {motor ? rotuloDoMotor(motor.provedor, motor.modelo) : nomeCurto(teste.provedor)}. Mais dois passos, se
                quiser: para a equipe pesquisar com precisão e enviar e-mails por você.
              </p>
            </Fala>
            <PassosDeFerramentas />
            <PerguntaDadosDeUso />
            <Fala>
              <p>Que tal um primeiro pedido?</p>
            </Fala>
            <div className="sugestoes sugestoes-intro">
              {SUGESTOES.map((s) => (
                <button key={s.texto} type="button" className="sugestao" style={corDoCargo(s.cargo)} onClick={() => (void registrarPassos(), aoTerminar(s.pedido, s.cargo))}>
                  <span className="sugestao-ponto" /> {s.texto}
                </button>
              ))}
            </div>
            <button type="button" className="botao botao-primario primeiro-uso-seguir" onClick={() => (void registrarPassos(), aoTerminar())}>
              Começar <ArrowRight size={14} />
            </button>
          </>
        )}
      </div>

      {!pronto && !embutido && (
        <footer className="primeiro-uso-pe">
          <button type="button" className="link" onClick={pular}>
            Pular por agora
          </button>
          <span className="dica">Sem IA, cada etapa espera você fazer (copiar e colar).</span>
          {teste?.estado === "erro" && (
            <span className="dica">
              <TriangleAlert size={12} /> Mais opções em{" "}
              <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "motores" })}>
                IA da equipe
              </button>
            </span>
          )}
        </footer>
      )}
    </div>
  );
}
