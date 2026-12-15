/**
 * Etapa 38 (D96): os gatilhos moram na tarefa. Na aba Agendamento, além do horário, a tarefa pode
 * começar sozinha quando algo acontece: um arquivo chega numa pasta, outra tarefa termina, um
 * commit novo, falhas demais. O hub confere sem IA; a tarefa começa com o que aconteceu como
 * material e segue o plano aprovado (D94).
 */
import type { EventoDaOperacao, GatilhoDaOperacao } from "@hubagentes/nucleo";
import { CircleCheck, CircleX, Pause, Play, Plus, RefreshCw, Trash, TriangleAlert, Zap } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { useLoja } from "../estado/loja";
import { criarGatilho, type GatilhoNaTela, mexerNoGatilho } from "../estado/operacoes";
import type { TarefaHud } from "../estado/tipos";
import { Cartao } from "./campos";
import { cx } from "./util";

export const horaDoEvento = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
};

export function IconeDoEvento({ e }: { e: EventoDaOperacao }) {
  if (e.tipo === "verificacao") return e.dados?.ok ? <CircleCheck size={13} className="ok" /> : <CircleX size={13} className="falhou" />;
  if (e.tipo === "erro") return <TriangleAlert size={13} className="falhou" />;
  if (e.tipo === "acao") return <Play size={13} />;
  if (e.tipo === "pausada") return <Pause size={13} />;
  return <Zap size={13} />;
}

export function EventosDoGatilho({ o, quantos }: { o: GatilhoNaTela; quantos: number }) {
  if (!o.eventos.length) {
    return (
      <p className="dica">
        Nada aconteceu ainda.{o.gatilho.tipo === "arquivo" || o.gatilho.tipo === "commit" ? " A primeira olhada só anota o que já existe; o próximo dispara." : ""}
      </p>
    );
  }
  return (
    <ul className="operacao-eventos" aria-label={`Últimos eventos de ${o.nome}`}>
      {o.eventos.slice(0, quantos).map((e) => (
        <li key={e.id}>
          <IconeDoEvento e={e} />
          <span className="operacao-evento-texto">{e.texto}</span>
          <time dateTime={e.em}>{horaDoEvento(e.em)}</time>
        </li>
      ))}
    </ul>
  );
}

/** Os botões de um gatilho: verificar agora (na verificação), pausar ou retomar, remover. */
export function AcoesDoGatilho({ o, aoMudar }: { o: GatilhoNaTela; aoMudar: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  async function fazer(acao: "pausar" | "ativar" | "remover" | "verificar") {
    if (acao === "remover" && !window.confirm(`Remover o gatilho "${o.nome}"? A tarefa continua.`)) return;
    setOcupado(true);
    try {
      await mexerNoGatilho(o.id, acao);
      if (acao === "verificar") useLoja.getState().avisar(`"${o.nome}" conferido agora.`);
      aoMudar();
    } catch (falha) {
      useLoja.getState().avisar(falha instanceof Error ? falha.message : String(falha), "erro");
    } finally {
      setOcupado(false);
    }
  }
  return (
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
  );
}

type TipoDeGatilho = GatilhoDaOperacao["tipo"];

const TIPOS_DE_GATILHO: { tipo: TipoDeGatilho; rotulo: string }[] = [
  { tipo: "arquivo", rotulo: "Chegar ou mudar um arquivo numa pasta" },
  { tipo: "execucao", rotulo: "Outra tarefa terminar" },
  { tipo: "commit", rotulo: "Um commit novo num repositório" },
  { tipo: "limite", rotulo: "Falhas demais de IA em 24 horas" },
];

function NovoGatilho({ tarefa, aoFechar, aoCriar }: { tarefa: TarefaHud; aoFechar: () => void; aoCriar: () => void }) {
  // As próprias tarefas da loja (filtrar aqui dentro do seletor criaria um array novo a cada leitura).
  const tarefas = useLoja((s) => s.tarefas);
  const outras = tarefas.filter((t) => t.id !== tarefa.id);
  const [tipo, setTipo] = useState<TipoDeGatilho>("arquivo");
  const [pasta, setPasta] = useState("");
  const [padrao, setPadrao] = useState("");
  const [janela, setJanela] = useState(60);
  const [origem, setOrigem] = useState("");
  const [quando, setQuando] = useState<"concluida" | "falhou" | "qualquer">("concluida");
  const [ramo, setRamo] = useState("");
  const [limite, setLimite] = useState(5);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const id = useId();

  const gatilho = (): GatilhoDaOperacao =>
    tipo === "arquivo"
      ? { tipo, pasta: pasta.trim(), padrao: padrao.trim() }
      : tipo === "commit"
        ? { tipo, repositorio: pasta.trim(), ramo: ramo.trim() }
        : tipo === "execucao"
          ? { tipo, tarefa: origem, quando }
          : { tipo, falhas_acima_de: limite };
  const pronto = tipo === "arquivo" || tipo === "commit" ? !!pasta.trim() : tipo === "execucao" ? !!origem : true;

  async function criar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      const criado = await criarGatilho(tarefa.id, gatilho(), tipo === "arquivo" ? janela : 0);
      useLoja.getState().avisar(`Gatilho "${criado.nome}" criado.${tipo === "arquivo" || tipo === "commit" ? " A primeira olhada só anota o que já existe." : ""}`);
      aoCriar();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="novo-gatilho" onSubmit={criar} aria-label="Novo gatilho">
      <div className="campo">
        <label htmlFor={`${id}-tipo`}>Começar esta tarefa quando</label>
        <select id={`${id}-tipo`} value={tipo} onChange={(e) => setTipo(e.target.value as TipoDeGatilho)}>
          {TIPOS_DE_GATILHO.map((t) => (
            <option key={t.tipo} value={t.tipo}>
              {t.rotulo}
            </option>
          ))}
        </select>
      </div>
      {(tipo === "arquivo" || tipo === "commit") && (
        <div className="campo">
          <label htmlFor={`${id}-pasta`}>{tipo === "commit" ? "Pasta do repositório" : "Pasta"}</label>
          <input id={`${id}-pasta`} value={pasta} onChange={(e) => setPasta(e.target.value)} placeholder={tipo === "commit" ? "~/projetos/loja" : "~/Documentos/Pedidos"} spellCheck={false} />
          <small className="dica">O hub passa a poder ler esta pasta (se ainda não pode). Ele confere sozinho, sem IA.</small>
        </div>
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
      {tipo === "commit" && (
        <div className="campo">
          <label htmlFor={`${id}-ramo`}>Ramo (opcional)</label>
          <input id={`${id}-ramo`} value={ramo} onChange={(e) => setRamo(e.target.value)} placeholder="o ramo em que o repositório está" spellCheck={false} />
        </div>
      )}
      {tipo === "execucao" && (
        <div className="novo-projeto-campos">
          <div className="campo">
            <label htmlFor={`${id}-origem`}>A tarefa</label>
            <select id={`${id}-origem`} value={origem} onChange={(e) => setOrigem(e.target.value)}>
              <option value="">Escolha a tarefa…</option>
              {outras.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome || "Tarefa sem nome"}
                </option>
              ))}
            </select>
          </div>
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
          <small className="dica">No máximo uma vez por dia.</small>
        </div>
      )}
      {erro && (
        <p className="erro-linha" role="alert">
          <TriangleAlert size={14} /> {erro}
        </p>
      )}
      <div className="linha-botoes">
        <button type="submit" className="botao botao-primario" disabled={enviando || !pronto}>
          {enviando ? "Criando…" : "Criar gatilho"}
        </button>
        <button type="button" className="botao botao-fantasma" onClick={aoFechar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** O cartão da aba Agendamento: os gatilhos desta tarefa e o "Adicionar gatilho". */
export function GatilhosDaTarefa({
  tarefa,
  conectado,
  gatilhos,
  erro,
  aoMudar,
}: {
  tarefa: TarefaHud;
  conectado: boolean;
  gatilhos: readonly GatilhoNaTela[];
  erro: string | null;
  aoMudar: () => void;
}) {
  const [novo, setNovo] = useState(false);
  return (
    <Cartao
      titulo="Começa sozinha quando…"
      extra={
        conectado &&
        !novo && (
          <button type="button" className="botao botao-p" onClick={() => setNovo(true)}>
            <Plus size={13} /> Adicionar gatilho
          </button>
        )
      }
    >
      {!conectado ? (
        <p className="dica">Os gatilhos precisam do hub, que olha as pastas e os repositórios: abra pelo app do HUD de Criação (ou npm run hub).</p>
      ) : (
        <>
          {erro && (
            <p className="erro-linha" role="alert">
              <TriangleAlert size={14} /> {erro}
            </p>
          )}
          {gatilhos.length === 0 && !novo && (
            <p className="dica">
              Além do horário, a tarefa pode começar quando algo acontece: um arquivo chega numa pasta, outra tarefa termina, um commit novo. O hub confere
              sozinho, sem IA, e a tarefa começa com o que aconteceu.
            </p>
          )}
          {gatilhos.length > 0 && (
            <ul className="gatilhos-da-tarefa">
              {gatilhos.map((o) => (
                <li key={o.id} className={cx("gatilho-da-tarefa", !o.ativa && "pausada")}>
                  <div className="gatilho-topo">
                    <Zap size={14} />
                    <strong>{o.texto_na_tarefa}</strong>
                    <span className={cx("pilula", o.ativa ? "pilula-ok" : "")}>{o.ativa ? "ativo" : "pausado"}</span>
                  </div>
                  <EventosDoGatilho o={o} quantos={3} />
                  <AcoesDoGatilho o={o} aoMudar={aoMudar} />
                </li>
              ))}
            </ul>
          )}
          {novo && (
            <NovoGatilho
              tarefa={tarefa}
              aoFechar={() => setNovo(false)}
              aoCriar={() => {
                setNovo(false);
                aoMudar();
              }}
            />
          )}
        </>
      )}
    </Cartao>
  );
}
