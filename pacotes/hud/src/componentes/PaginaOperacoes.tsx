/**
 * Etapa 19 (D54, D55): as operações. Uma operação reage a algo que acontece (um commit, um
 * arquivo, uma tarefa que terminou, falhas demais) sem gastar IA: o hub confere sozinho e só
 * chama um agente quando precisa. As tarefas agendadas aparecem aqui como rotinas.
 *
 * Os dados vêm do hub (`/api/operacoes`): a página lê ao abrir, a cada poucos segundos e depois de
 * cada ação.
 */
import { type AcaoDaOperacao, type EventoDaOperacao, type GatilhoDaOperacao, modeloDeCorrecao, type Operacao, type Rodada } from "@hubagentes/nucleo";
import { CalendarClock, CircleCheck, CircleX, Pause, Play, RefreshCw, Trash, TriangleAlert, Zap } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useId, useState } from "react";
import { useLoja } from "../estado/loja";
import { Personagem } from "./Personagem";
import { cx, plural } from "./util";

interface OperacaoNaTela extends Operacao {
  gatilho_texto: string;
  acao_texto: string;
  eventos: EventoDaOperacao[];
  gasto: { chamadas: number; tokens: number };
}

interface RotinaNaTela {
  tarefa_id: string;
  nome: string;
  quando: string;
  ativa: boolean;
  ultimas: Rodada[];
  gasto: { chamadas: number; tokens: number };
  aprovadas: number;
}

async function pedir<T>(caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(`/api/operacoes${caminho}`, {
    method: corpo === undefined ? "GET" : "POST",
    ...(corpo === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
  });
  const d = (await r.json().catch(() => ({}))) as T & { erro?: string };
  if (!r.ok) throw new Error(d.erro ?? "O hub não respondeu.");
  return d;
}

const hora = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
};

const numero = (n: number) => n.toLocaleString("pt-BR");

function Gasto({ gasto }: { gasto: { chamadas: number; tokens: number } }) {
  return gasto.chamadas ? (
    <span>
      {plural(gasto.chamadas, "chamada de IA", "chamadas de IA")} · {numero(gasto.tokens)} tokens
    </span>
  ) : (
    <span className="operacao-sem-ia">nenhuma chamada de IA</span>
  );
}

function IconeDoEvento({ e }: { e: EventoDaOperacao }) {
  if (e.tipo === "verificacao") return e.dados?.ok ? <CircleCheck size={13} className="ok" /> : <CircleX size={13} className="falhou" />;
  if (e.tipo === "erro") return <TriangleAlert size={13} className="falhou" />;
  if (e.tipo === "acao") return <Play size={13} />;
  if (e.tipo === "pausada") return <Pause size={13} />;
  return <Zap size={13} />;
}

function CartaoOperacao({ o, aoMudar }: { o: OperacaoNaTela; aoMudar: () => void }) {
  const dono = useLoja((s) => s.agentes.find((a) => a.id === o.dono));
  const [ocupado, setOcupado] = useState(false);
  const acoes = useLoja.getState;

  async function fazer(acao: "pausar" | "ativar" | "remover" | "verificar") {
    if (acao === "remover" && !window.confirm(`Remover a operação "${o.nome}"? As tarefas dela continuam.`)) return;
    setOcupado(true);
    try {
      await pedir(`/${encodeURIComponent(o.id)}/${acao}`, {});
      if (acao === "verificar") acoes().avisar(`"${o.nome}" conferida agora.`);
      aoMudar();
    } catch (falha) {
      acoes().avisar(falha instanceof Error ? falha.message : String(falha), "erro");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <li className={cx("cartao operacao", !o.ativa && "pausada")}>
      <div className="operacao-topo">
        <div>
          <strong>{o.nome}</strong>
          {o.objetivo && <small>{o.objetivo}</small>}
        </div>
        <span className={cx("pilula", o.ativa ? "pilula-ok" : "")}>{o.ativa ? "ativa" : "pausada"}</span>
      </div>
      <dl className="operacao-regras">
        <div>
          <dt>Quando</dt>
          <dd>{o.gatilho_texto}</dd>
        </div>
        <div>
          <dt>Faz</dt>
          <dd>{o.acao_texto}</dd>
        </div>
        {dono && (
          <div>
            <dt>Dono</dt>
            <dd className="operacao-dono">
              <Personagem cargo={dono.arquetipo} tamanho={16} /> {dono.nome}
            </dd>
          </div>
        )}
        <div>
          <dt>Gastou</dt>
          <dd>
            <Gasto gasto={o.gasto} />
          </dd>
        </div>
      </dl>
      {o.eventos.length > 0 ? (
        <ul className="operacao-eventos" aria-label={`Últimos eventos de ${o.nome}`}>
          {o.eventos.slice(0, 6).map((e) => (
            <li key={e.id}>
              <IconeDoEvento e={e} />
              <span className="operacao-evento-texto">{e.texto}</span>
              <time dateTime={e.em}>{hora(e.em)}</time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dica">Nada aconteceu ainda. A primeira olhada só anota o que já existe; o próximo {o.gatilho.tipo === "commit" ? "commit" : "evento"} dispara.</p>
      )}
      <div className="acoes-balao">
        {o.acao.tipo === "verificar" && (
          <button type="button" className="botao botao-p" disabled={ocupado} onClick={() => void fazer("verificar")}>
            <RefreshCw size={13} /> Verificar agora
          </button>
        )}
        <button type="button" className="botao botao-p" disabled={ocupado} onClick={() => void fazer(o.ativa ? "pausar" : "ativar")}>
          {o.ativa ? <Pause size={13} /> : <Play size={13} />} {o.ativa ? "Pausar" : "Retomar"}
        </button>
        <button type="button" className="botao botao-fantasma botao-p" disabled={ocupado} onClick={() => void fazer("remover")} aria-label={`Remover ${o.nome}`}>
          <Trash size={13} /> Remover
        </button>
      </div>
    </li>
  );
}

const ESTADO_DA_RODADA: Record<Rodada["estado"], string> = {
  coletando: "esperando material",
  em_andamento: "rodando",
  aguardando_voce: "esperando você",
  concluida: "concluída",
  cancelada: "cancelada",
};

function Rotinas({ rotinas }: { rotinas: RotinaNaTela[] }) {
  const acoes = useLoja.getState;
  if (!rotinas.length) return null;
  return (
    <section className="secao-projeto" aria-label="Rotinas">
      <h2 className="secao-titulo">
        Rotinas <span>{rotinas.length}</span>
      </h2>
      <p className="dica">As tarefas agendadas: o gatilho é o horário. O que você já aprovou nelas segue sozinho no horário (aba Agendamento).</p>
      <ul className="lista-linhas">
        {rotinas.map((r) => (
          <li key={r.tarefa_id}>
            <button type="button" className="lista-linhas-nome linha-clicavel" onClick={() => acoes().navegar({ pagina: "tarefa", id: r.tarefa_id, aba: "agenda" })}>
              <strong>
                <CalendarClock size={13} /> {r.nome}
              </strong>
              <small>
                {r.quando}
                {r.ultimas[0] ? ` · última: #${r.ultimas[0].numero} ${ESTADO_DA_RODADA[r.ultimas[0].estado]}` : " · ainda não rodou"}
                {r.aprovadas ? ` · ${plural(r.aprovadas, "item segue", "itens seguem")} sem perguntar` : ""}
                {" · "}
                <Gasto gasto={r.gasto} /> em 30 dias
              </small>
            </button>
            <span className={cx("pilula", r.ativa ? "pilula-ok" : "")}>{r.ativa ? "ativa" : "pausada"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Tipo = "repositorio" | "arquivo" | "execucao" | "limite";

const TIPOS: { tipo: Tipo; nome: string; dica: string }[] = [
  { tipo: "repositorio", nome: "Acompanhar um repositório", dica: "A cada commit, os testes rodam sem IA. Se falharem, o Patch propõe a correção para você aprovar." },
  { tipo: "arquivo", nome: "Arquivo novo numa pasta", dica: "Quando chegar (ou mudar) um arquivo, uma tarefa roda com ele." },
  { tipo: "execucao", nome: "Quando uma tarefa terminar", dica: "Encadeia: o fim de uma tarefa começa outra." },
  { tipo: "limite", nome: "Falhas demais", dica: "Mais falhas de IA que o limite em 24 horas: uma tarefa roda (no máximo uma vez por dia)." },
];

function NovaOperacao({ aoCriar }: { aoCriar: () => void }) {
  // As próprias tarefas da loja (um map aqui criaria objetos novos a cada leitura: laço de renderização).
  const tarefas = useLoja((s) => s.tarefas);
  const [tipo, setTipo] = useState<Tipo>("repositorio");
  const [nome, setNome] = useState("");
  const [pasta, setPasta] = useState("");
  const [padrao, setPadrao] = useState("");
  const [comando, setComando] = useState("npm test");
  const [codigo, setCodigo] = useState(true);
  const [origem, setOrigem] = useState("");
  const [quando, setQuando] = useState<"concluida" | "falhou" | "qualquer">("concluida");
  const [alvo, setAlvo] = useState("");
  const [limite, setLimite] = useState(5);
  const [janela, setJanela] = useState(60);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const id = useId();
  const acoes = useLoja.getState;
  const nomeDaPasta = pasta.trim().replace(/[\\/]+$/, "").split(/[\\/]/).at(-1) || "o repositório";

  async function criar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      let gatilho: GatilhoDaOperacao;
      let acao: AcaoDaOperacao;
      let dono = "";
      let objetivo = "";
      if (tipo === "repositorio") {
        if (codigo) {
          const r = await fetch("/api/permissoes/pastas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caminho: pasta, escrita: true, codigo: true }) });
          if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? "Não deu para autorizar a pasta.");
        }
        // A tarefa de correção do Patch: diagnostica, você aprova, ele aplica e roda os testes.
        const modelo = modeloDeCorrecao(nomeDaPasta, comando.trim());
        const tarefa = acoes().criarTarefa({ nome: modelo.nome, descricao: modelo.descricao, modeloId: modelo.id, agendamento: { tipo: "manual" }, modelo, abrir: false });
        dono = useLoja.getState().agentes.find((a) => a.arquetipo === "desenvolvedor")?.id ?? "";
        objetivo = "manter os testes passando";
        gatilho = { tipo: "commit", repositorio: pasta, ramo: "" };
        acao = { tipo: "verificar", comando: comando.trim(), tarefa_se_falhar: tarefa };
      } else if (tipo === "arquivo") {
        gatilho = { tipo: "arquivo", pasta, padrao };
        acao = { tipo: "tarefa", tarefa: alvo };
      } else if (tipo === "execucao") {
        gatilho = { tipo: "execucao", tarefa: origem, quando };
        acao = { tipo: "tarefa", tarefa: alvo };
      } else {
        gatilho = { tipo: "limite", falhas_acima_de: limite };
        acao = { tipo: "tarefa", tarefa: alvo };
      }
      const padraoDoNome = tipo === "repositorio" ? `Testes de ${nomeDaPasta}` : TIPOS.find((t) => t.tipo === tipo)!.nome;
      await pedir("", { nome: nome.trim() || padraoDoNome, dono, objetivo, gatilho, acao, janela_segundos: tipo === "arquivo" ? janela : 0 });
      acoes().avisar(`Operação "${nome.trim() || padraoDoNome}" criada. A primeira olhada só anota o que já existe.`);
      setNome("");
      aoCriar();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setEnviando(false);
    }
  }

  const precisaAlvo = tipo !== "repositorio";
  const pronto = (tipo === "repositorio" || tipo === "arquivo" ? !!pasta.trim() : true) && (!precisaAlvo || !!alvo) && (tipo !== "execucao" || !!origem) && (tipo !== "repositorio" || !!comando.trim());
  const selecaoDeTarefa = (valor: string, mudar: (v: string) => void, rotulo: string, idCampo: string) => (
    <div className="campo">
      <label htmlFor={idCampo}>{rotulo}</label>
      <select id={idCampo} value={valor} onChange={(e) => mudar(e.target.value)}>
        <option value="">Escolha a tarefa…</option>
        {tarefas.map((t) => (
          <option key={t.id} value={t.id}>
            {t.nome || "Tarefa sem nome"}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <form className="cartao nova-operacao" onSubmit={criar} aria-label="Nova operação">
      <h2 className="cartao-titulo">
        <Zap size={15} /> Nova operação
      </h2>
      <div className="grade-tipos" role="radiogroup" aria-label="Tipo de operação">
        {TIPOS.map((t) => (
          <button key={t.tipo} type="button" role="radio" aria-checked={tipo === t.tipo} className={cx("tipo-operacao", tipo === t.tipo && "ativo")} onClick={() => setTipo(t.tipo)}>
            <strong>{t.nome}</strong>
            <small>{t.dica}</small>
          </button>
        ))}
      </div>
      {(tipo === "repositorio" || tipo === "arquivo") && (
        <div className="campo">
          <label htmlFor={`${id}-pasta`}>{tipo === "repositorio" ? "Pasta do repositório" : "Pasta"}</label>
          <input id={`${id}-pasta`} value={pasta} onChange={(e) => setPasta(e.target.value)} placeholder={tipo === "repositorio" ? "~/projetos/loja" : "~/Documentos/Pedidos"} spellCheck={false} />
        </div>
      )}
      {tipo === "repositorio" && (
        <>
          <div className="campo">
            <label htmlFor={`${id}-comando`}>Comando dos testes</label>
            <input id={`${id}-comando`} value={comando} onChange={(e) => setComando(e.target.value)} spellCheck={false} />
            <small className="dica">Roda na pasta do repositório, sem IA, a cada commit novo.</small>
          </div>
          <label className="opcao-linha">
            <input type="checkbox" checked={codigo} onChange={(e) => setCodigo(e.target.checked)} />
            <span>
              <strong>Autorizar a pasta como projeto de código</strong>
              <small className="dica">Precisa, para o hub rodar o comando e o Patch editar. O commit continua com você.</small>
            </span>
          </label>
        </>
      )}
      {tipo === "arquivo" && (
        <div className="novo-projeto-campos">
          <div className="campo">
            <label htmlFor={`${id}-padrao`}>Nomes (opcional)</label>
            <input id={`${id}-padrao`} value={padrao} onChange={(e) => setPadrao(e.target.value)} placeholder="*.csv, pedido-*.xlsx" spellCheck={false} />
          </div>
          <div className="campo">
            <label htmlFor={`${id}-janela`}>Juntar o que chegar em (segundos)</label>
            <input id={`${id}-janela`} type="number" min={0} max={3600} value={janela} onChange={(e) => setJanela(Math.max(0, Math.min(3600, Number(e.target.value) || 0)))} />
          </div>
        </div>
      )}
      {tipo === "execucao" && (
        <div className="novo-projeto-campos">
          {selecaoDeTarefa(origem, setOrigem, "Quando esta tarefa", `${id}-origem`)}
          <div className="campo">
            <label htmlFor={`${id}-quando`}>Terminar</label>
            <select id={`${id}-quando`} value={quando} onChange={(e) => setQuando(e.target.value as typeof quando)}>
              <option value="concluida">bem</option>
              <option value="falhou">com falha</option>
              <option value="qualquer">de qualquer jeito</option>
            </select>
          </div>
        </div>
      )}
      {tipo === "limite" && (
        <div className="campo">
          <label htmlFor={`${id}-limite`}>Mais falhas que</label>
          <input id={`${id}-limite`} type="number" min={1} max={1000} value={limite} onChange={(e) => setLimite(Math.max(1, Number(e.target.value) || 1))} />
        </div>
      )}
      {precisaAlvo && selecaoDeTarefa(alvo, setAlvo, "Rodar a tarefa", `${id}-alvo`)}
      <div className="campo">
        <label htmlFor={`${id}-nome`}>Nome (opcional)</label>
        <input id={`${id}-nome`} value={nome} onChange={(e) => setNome(e.target.value)} placeholder={tipo === "repositorio" ? `Testes de ${nomeDaPasta}` : TIPOS.find((t) => t.tipo === tipo)!.nome} />
      </div>
      {erro && (
        <p className="erro-linha" role="alert">
          <TriangleAlert size={14} /> {erro}
        </p>
      )}
      <div>
        <button type="submit" className="botao botao-primario" disabled={enviando || !pronto}>
          {enviando ? "Criando…" : "Criar operação"}
        </button>
      </div>
    </form>
  );
}

export function PaginaOperacoes() {
  const conexao = useLoja((s) => s.conexao);
  const [dados, setDados] = useState<{ operacoes: OperacaoNaTela[]; rotinas: RotinaNaTela[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const ler = useCallback(async () => {
    try {
      setDados(await pedir<{ operacoes: OperacaoNaTela[]; rotinas: RotinaNaTela[] }>(""));
      setErro(null);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    }
  }, []);

  useEffect(() => {
    if (conexao === "local") return;
    void ler();
    const relogio = setInterval(() => void ler(), 8_000);
    return () => clearInterval(relogio);
  }, [ler, conexao]);

  return (
    <div className="pagina pagina-operacoes">
      <header className="pagina-topo">
        <div>
          <span className="sobretitulo">Responsabilidades contínuas</span>
          <h1>Operações</h1>
          <p className="dica">
            Uma operação reage ao que acontece (um commit, um arquivo, uma tarefa que terminou) sem gastar IA: o hub confere sozinho e só chama um agente quando
            precisa.
          </p>
        </div>
      </header>
      {conexao === "local" ? (
        <p className="cartao dica">Operações precisam do hub, que confere as pastas e os repositórios: abra pelo app do hubagentes (ou npm run hub).</p>
      ) : (
        <div className="pilha">
          {erro && (
            <p className="erro-linha" role="alert">
              <TriangleAlert size={14} /> {erro}
            </p>
          )}
          {dados && dados.operacoes.length > 0 && (
            <ul className="lista-operacoes" aria-label="Operações">
              {dados.operacoes.map((o) => (
                <CartaoOperacao key={o.id} o={o} aoMudar={() => void ler()} />
              ))}
            </ul>
          )}
          <NovaOperacao aoCriar={() => void ler()} />
          {dados && <Rotinas rotinas={dados.rotinas} />}
        </div>
      )}
    </div>
  );
}
