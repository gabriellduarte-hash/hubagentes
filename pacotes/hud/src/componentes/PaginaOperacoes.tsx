/**
 * Etapa 38 (D96): "Começam sozinhas". A página das Operações (Etapa 19, D54, D55) virou a lista
 * das tarefas que começam sozinhas: pelo horário, por um gatilho ou pelos dois. O horário e os
 * gatilhos ficam na aba Agendamento de cada tarefa; aqui a pessoa vê tudo junto, com o que
 * aconteceu e quanto gastou.
 *
 * Também ficam aqui os gatilhos soltos (de antes, sem tarefa) e o atalho "Acompanhar um
 * repositório", que cria a tarefa de correção já com o gatilho do commit.
 *
 * Os dados vêm do hub (`/api/operacoes`): a página lê ao abrir, a cada poucos segundos e depois de
 * cada ação.
 */
import { modeloDeCorrecao, type Rodada } from "@hubagentes/nucleo";
import { ArrowRight, CalendarClock, FolderGit2, TriangleAlert, Zap } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { useLoja } from "../estado/loja";
import { type GatilhoNaTela, pedirAoHub, pedirOperacoes, type TarefaQueComecaNaTela, useGatilhos } from "../estado/operacoes";
import { AcoesDoGatilho, EventosDoGatilho, horaDoEvento, IconeDoEvento } from "./GatilhosDaTarefa";
import { cx, plural } from "./util";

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

const ESTADO_DA_RODADA: Record<Rodada["estado"], string> = {
  coletando: "esperando material",
  em_andamento: "rodando",
  aguardando_voce: "esperando você",
  concluida: "concluída",
  cancelada: "cancelada",
};

const GATILHO_DA_RODADA: Record<Rodada["gatilho"], string> = { agendamento: "pelo horário", operacao: "por um gatilho", manual: "por você" };

/** Uma tarefa que começa sozinha: o horário, os gatilhos, o que aconteceu por último e o gasto. */
function CartaoDaTarefa({ t, gatilhos, aoMudar }: { t: TarefaQueComecaNaTela; gatilhos: GatilhoNaTela[]; aoMudar: () => void }) {
  const acoes = useLoja.getState;
  const ultima = t.ultimas[0];
  // O que os gatilhos viram por último, de todos juntos, do mais novo para o mais antigo.
  const recentes = gatilhos
    .flatMap((o) => o.eventos)
    .sort((a, b) => b.em.localeCompare(a.em))
    .slice(0, 3);
  const verificacoes = gatilhos.filter((o) => o.acao.tipo === "verificar");
  return (
    <li className={cx("cartao operacao", !t.ativa && "pausada")}>
      <div className="operacao-topo">
        <div>
          <strong>{t.nome}</strong>
          <small>
            {ultima ? `Última: #${ultima.numero} ${GATILHO_DA_RODADA[ultima.gatilho]}, ${ESTADO_DA_RODADA[ultima.estado]}` : "Ainda não rodou"}
            {t.aprovadas ? ` · ${plural(t.aprovadas, "item segue", "itens seguem")} sem perguntar` : ""}
          </small>
        </div>
        <span className={cx("pilula", t.ativa ? "pilula-ok" : "")}>{t.ativa ? "ativa" : "pausada"}</span>
      </div>
      <dl className="operacao-regras">
        {t.quando && (
          <div>
            <dt>Horário</dt>
            <dd>
              <CalendarClock size={12} /> {t.quando}
            </dd>
          </div>
        )}
        {gatilhos.map((o) => (
          <div key={o.id}>
            <dt>Gatilho</dt>
            <dd>
              <Zap size={12} /> {o.texto_na_tarefa}
              {!o.ativa && <span className="dica"> (pausado)</span>}
            </dd>
          </div>
        ))}
        <div>
          <dt>Gastou</dt>
          <dd>
            <Gasto gasto={t.gasto} /> em 30 dias
          </dd>
        </div>
      </dl>
      {recentes.length > 0 && (
        <ul className="operacao-eventos" aria-label={`O que os gatilhos de ${t.nome} viram por último`}>
          {recentes.map((e) => (
            <li key={`${e.operacao_id}-${e.id}`}>
              <IconeDoEvento e={e} />
              <span className="operacao-evento-texto">{e.texto}</span>
              <time dateTime={e.em}>{horaDoEvento(e.em)}</time>
            </li>
          ))}
        </ul>
      )}
      <div className="acoes-balao">
        <button type="button" className="botao botao-p" onClick={() => acoes().navegar({ pagina: "tarefa", id: t.tarefa_id, aba: "agenda" })}>
          Horário e gatilhos <ArrowRight size={13} />
        </button>
        {verificacoes.map((o) => (
          <VerificarAgora key={o.id} o={o} aoMudar={aoMudar} />
        ))}
      </div>
    </li>
  );
}

function VerificarAgora({ o, aoMudar }: { o: GatilhoNaTela; aoMudar: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  return (
    <button
      type="button"
      className="botao botao-p"
      disabled={ocupado}
      onClick={async () => {
        setOcupado(true);
        try {
          await pedirOperacoes(`/${encodeURIComponent(o.id)}/verificar`, {});
          useLoja.getState().avisar(`"${o.nome}" conferido agora.`);
          aoMudar();
        } catch (falha) {
          useLoja.getState().avisar(falha instanceof Error ? falha.message : String(falha), "erro");
        } finally {
          setOcupado(false);
        }
      }}
    >
      Verificar agora
    </button>
  );
}

/** Os gatilhos de antes que não começam nenhuma tarefa (ou cuja tarefa foi apagada). */
function GatilhosSoltos({ gatilhos, aoMudar }: { gatilhos: GatilhoNaTela[]; aoMudar: () => void }) {
  if (!gatilhos.length) return null;
  return (
    <section className="secao-projeto" aria-label="Gatilhos sem tarefa">
      <h2 className="secao-titulo">
        Gatilhos sem tarefa <span>{gatilhos.length}</span>
      </h2>
      <p className="dica">Estes não começam nenhuma tarefa: só registram (ou a tarefa deles foi apagada).</p>
      <ul className="lista-operacoes">
        {gatilhos.map((o) => (
          <li key={o.id} className={cx("cartao operacao", !o.ativa && "pausada")}>
            <div className="operacao-topo">
              <div>
                <strong>{o.nome}</strong>
                <small>{o.gatilho_texto}</small>
              </div>
              <span className={cx("pilula", o.ativa ? "pilula-ok" : "")}>{o.ativa ? "ativo" : "pausado"}</span>
            </div>
            <dl className="operacao-regras">
              <div>
                <dt>Faz</dt>
                <dd>{o.acao_texto}</dd>
              </div>
            </dl>
            <EventosDoGatilho o={o} quantos={4} />
            <AcoesDoGatilho o={o} aoMudar={aoMudar} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * O atalho do primeiro caso (D54): acompanhar um repositório. Cria a tarefa de correção (a IA
 * diagnostica, você aprova, ela aplica) e o gatilho do commit, que roda os testes sem IA antes.
 */
function AcompanharRepositorio({ aoCriar }: { aoCriar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [pasta, setPasta] = useState("");
  const [comando, setComando] = useState("npm test");
  const [codigo, setCodigo] = useState(true);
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
      await pedirAoHub("/api/permissoes/pastas", codigo ? { caminho: pasta, escrita: true, codigo: true } : { caminho: pasta, se_faltar: true });
      const modelo = modeloDeCorrecao(nomeDaPasta, comando.trim());
      const tarefa = acoes().criarTarefa({ nome: modelo.nome, descricao: modelo.descricao, modeloId: modelo.id, agendamento: { tipo: "manual" }, modelo, abrir: false });
      await pedirOperacoes("", {
        nome: `Testes de ${nomeDaPasta}`,
        objetivo: "manter os testes passando",
        gatilho: { tipo: "commit", repositorio: pasta, ramo: "" },
        acao: { tipo: "verificar", comando: comando.trim(), tarefa_se_falhar: tarefa },
      });
      acoes().avisar(`"${modelo.nome}" criada: começa sozinha quando um commit novo quebrar os testes.`);
      setPasta("");
      setAberto(false);
      aoCriar();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setEnviando(false);
    }
  }

  if (!aberto) {
    return (
      <div className="cartao atalho-repositorio">
        <FolderGit2 size={16} />
        <div>
          <strong>Acompanhar um repositório</strong>
          <p className="dica">A cada commit, os testes rodam sem IA. Se falharem, uma tarefa de correção começa sozinha: a IA propõe, você aprova.</p>
        </div>
        <button type="button" className="botao botao-p" onClick={() => setAberto(true)}>
          Configurar
        </button>
      </div>
    );
  }
  return (
    <form className="cartao nova-operacao" onSubmit={criar} aria-label="Acompanhar um repositório">
      <h2 className="cartao-titulo">
        <FolderGit2 size={15} /> Acompanhar um repositório
      </h2>
      <div className="campo">
        <label htmlFor={`${id}-pasta`}>Pasta do repositório</label>
        <input id={`${id}-pasta`} value={pasta} onChange={(e) => setPasta(e.target.value)} placeholder="~/projetos/loja" spellCheck={false} />
      </div>
      <div className="campo">
        <label htmlFor={`${id}-comando`}>Comando dos testes</label>
        <input id={`${id}-comando`} value={comando} onChange={(e) => setComando(e.target.value)} spellCheck={false} />
        <small className="dica">Roda na pasta do repositório, sem IA, a cada commit novo.</small>
      </div>
      <label className="opcao-linha">
        <input type="checkbox" checked={codigo} onChange={(e) => setCodigo(e.target.checked)} />
        <span>
          <strong>Autorizar a pasta como projeto de código</strong>
          <small className="dica">Precisa, para o hub rodar o comando e a IA editar. O commit continua com você.</small>
        </span>
      </label>
      {erro && (
        <p className="erro-linha" role="alert">
          <TriangleAlert size={14} /> {erro}
        </p>
      )}
      <div className="linha-botoes">
        <button type="submit" className="botao botao-primario" disabled={enviando || !pasta.trim() || !comando.trim()}>
          {enviando ? "Criando…" : "Criar a tarefa de correção"}
        </button>
        <button type="button" className="botao botao-fantasma" onClick={() => setAberto(false)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function PaginaOperacoes() {
  const { conectado, dados, erro, ler } = useGatilhos();
  const porId = new Map((dados?.operacoes ?? []).map((o) => [o.id, o]));
  const soltos = (dados?.soltos ?? []).flatMap((id) => porId.get(id) ?? []);

  return (
    <div className="pagina pagina-operacoes">
      <header className="pagina-topo">
        <div>
          <span className="sobretitulo">Tarefas</span>
          <h1>Começam sozinhas</h1>
          <p className="dica">
            As tarefas que começam pelo horário ou por um gatilho (um arquivo numa pasta, outra tarefa que terminou, um commit). O hub confere sozinho, sem IA,
            e só chama uma IA quando a tarefa começa. O horário e os gatilhos ficam na aba Agendamento de cada tarefa.
          </p>
        </div>
      </header>
      {!conectado ? (
        <p className="cartao dica">Os gatilhos precisam do hub, que confere as pastas e os repositórios: abra pelo app do HUD de Criação (ou npm run hub).</p>
      ) : (
        <div className="pilha">
          {erro && (
            <p className="erro-linha" role="alert">
              <TriangleAlert size={14} /> {erro}
            </p>
          )}
          {dados && dados.tarefas.length === 0 && (
            <p className="cartao dica">
              Nenhuma tarefa começa sozinha ainda. Numa tarefa, abra a aba Agendamento: escolha um horário ou adicione um gatilho.
            </p>
          )}
          {dados && dados.tarefas.length > 0 && (
            <ul className="lista-operacoes" aria-label="Tarefas que começam sozinhas">
              {dados.tarefas.map((t) => (
                <CartaoDaTarefa key={t.tarefa_id} t={t} gatilhos={t.gatilhos.flatMap((id) => porId.get(id) ?? [])} aoMudar={() => void ler()} />
              ))}
            </ul>
          )}
          <GatilhosSoltos gatilhos={soltos} aoMudar={() => void ler()} />
          <AcompanharRepositorio aoCriar={() => void ler()} />
        </div>
      )}
    </div>
  );
}
