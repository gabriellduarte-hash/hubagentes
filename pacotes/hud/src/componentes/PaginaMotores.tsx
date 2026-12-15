/**
 * IAs (D11, D25, v5 D33; D82): em cima, no modo automático, com qual IA o hub trabalha
 * (com o teste completo), as IAs conectadas e "Conectar outra IA" (a mesma conversa da
 * introdução). O resto (modelo, perfis, o guia de cada IA, consumo e limites) fica em "Avançado".
 *
 * - Cada IA é um guia: o que é, como conseguir a chave (passo a passo, com o link certo),
 *   onde colar e "Conectar e testar". O teste é de verdade: pede uma resposta ao modelo.
 * - A primeira IA conectada vira a IA principal, com o modelo recomendado já escolhido.
 * - Com o hub, a chave vai para o cofre do sistema e o hub faz as etapas mesmo com o painel
 *   fechado. Sem o hub, a chave fica neste navegador.
 */
import { capacidadesDaIa, descreverCapacidades, modeloDoPerfil, motorEfetivo, PERFIS, type Politica, POLITICA_PADRAO, politicaDe, type ResultadoTeste } from "@hubagentes/nucleo";
import { ArrowUpRight, Check, ChevronDown, ChevronRight, KeyRound, LoaderCircle, LogIn, Minus, Plug, Plus, ShieldAlert, TriangleAlert, Unplug } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { nomeDoTrabalho, receitas } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { conectarOpenRouter, type DeteccaoAntigravity, detectarNoComputador, instalarAntigravity, useMotores } from "../motores/conexoes";
import { type Ajuda, ErroMotor, type ModeloIa, nomeCurto, ORDEM_PROVEDORES, type Provedor, PROVEDORES, rotuloDoMotor } from "../motores/provedores";
import { armazenamento } from "../estado/armazenamento";
import { IconeDaReceita } from "./IconeDaReceita";
import { PrimeiroUso } from "./PrimeiroUso";
import { corDaReceita, cx, nomeDoBloco } from "./util";

type Retorno = { tom: "ok" | "erro"; texto: string; ajuda?: Ajuda | undefined } | null;

const segundos = (ms: number) => (ms < 100 ? "menos de 0,1 s" : `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`);

function retornoDeErro(erro: unknown): Retorno {
  if (erro instanceof ErroMotor) return { tom: "erro", texto: erro.message, ajuda: erro.ajuda };
  return { tom: "erro", texto: erro instanceof Error ? erro.message : "Não deu certo." };
}

function MensagemRetorno({ retorno }: { retorno: Retorno }) {
  if (!retorno) return null;
  return (
    <div className={cx("ia-retorno", retorno.tom === "erro" && "ia-retorno-erro")} role={retorno.tom === "erro" ? "alert" : "status"}>
      <p>
        {retorno.tom === "ok" ? <Check size={14} /> : <TriangleAlert size={14} />} {retorno.texto}
      </p>
      {retorno.ajuda && (
        <p className="ia-ajuda">
          {retorno.ajuda.texto}{" "}
          {retorno.ajuda.link && (
            <a className="link" href={retorno.ajuda.link} target="_blank" rel="noreferrer">
              {retorno.ajuda.rotulo ?? "Abrir"} <ArrowUpRight size={12} />
            </a>
          )}
        </p>
      )}
    </div>
  );
}

/** A lista de modelos de uma IA conectada, lida ao vivo (o recomendado primeiro). */
function useModelos(provedor: Provedor | undefined, conectado: boolean) {
  const [modelos, setModelos] = useState<ModeloIa[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    setModelos(null);
    setErro(null);
    if (!provedor || !conectado) return;
    let vivo = true;
    useMotores
      .getState()
      .modelos(provedor)
      .then((lista) => vivo && setModelos(lista))
      .catch((e: unknown) => vivo && setErro(e instanceof Error ? e.message : "Não deu para carregar os modelos."));
    return () => {
      vivo = false;
    };
  }, [provedor, conectado]);
  return { modelos, erro };
}

export function rotuloModelo(m: ModeloIa): string {
  return `${m.nome}${m.recomendado ? " · recomendado" : ""}${m.gratis === true ? " · grátis" : m.gratis === false ? " · pago" : ""}`;
}

/** O teste completo como uma linha de itens (conta, modelos, resposta, ferramentas, streaming). */
function LinhaDoTeste({ t }: { t: ResultadoTeste }) {
  const itens: [string, boolean | undefined][] = [
    ["Conta", true],
    ["Modelos", true],
    ["Resposta", true],
    ["Ferramentas", t.ferramentas],
    ["Streaming", t.streaming],
  ];
  return (
    <ul className="linha-teste" aria-label="Resultado do teste">
      {itens.map(([nome, ok]) => (
        <li key={nome} className={cx(ok === false && "nao", ok === undefined && "nao")}>
          {ok ? <Check size={12} /> : <Minus size={12} />} {nome}
        </li>
      ))}
      <li className="linha-teste-tempo">
        {t.respondeu} · {segundos(t.ms)}
      </li>
    </ul>
  );
}

/** Em cima (automático): com qual IA o hub trabalha e se está funcionando. */
function ResumoIa() {
  const motor = useLoja((s) => s.caderno.motor_padrao);
  const conexoes = useMotores((s) => s.conexoes);
  const conectado = !!motor && !!conexoes[motor.provedor];
  const [ocupado, setOcupado] = useState(false);
  const [teste, setTeste] = useState<ResultadoTeste | null>(null);
  const [retorno, setRetorno] = useState<Retorno>(null);

  async function testar() {
    if (!motor) return;
    setOcupado(true);
    setRetorno(null);
    setTeste(null);
    try {
      setTeste(await useMotores.getState().testar(motor.provedor, motor.modelo));
    } catch (e) {
      setRetorno(retornoDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className={cx("ia-resumo-equipe", !conectado && "vazia")} aria-label="IA principal agora">
      <span className="rotulo-mono">O hub trabalha com</span>
      <div className="ia-resumo-linha">
        <strong>{conectado ? rotuloDoMotor(motor.provedor, motor.modelo) : motor ? `${PROVEDORES[motor.provedor].nome} (desconectada)` : "Nenhuma IA ainda"}</strong>
        {conectado ? (
          <span className="pilula pilula-ok">Conectada</span>
        ) : (
          <span className="pilula pilula-aviso">As etapas esperam você</span>
        )}
        {conectado && (
          <button type="button" className="botao botao-p ia-resumo-testar" disabled={ocupado} onClick={() => void testar()}>
            {ocupado ? <LoaderCircle size={13} className="girando" /> : <Plug size={13} />} {ocupado ? "Testando…" : "Testar"}
          </button>
        )}
      </div>
      {teste && <LinhaDoTeste t={teste} />}
      <MensagemRetorno retorno={retorno} />
    </section>
  );
}

/** As IAs conectadas, uma por linha, com "usar como principal" e desconectar. */
function ListaDeConexoes() {
  const conexoes = useMotores((s) => s.conexoes);
  const motor = useLoja((s) => s.caderno.motor_padrao);
  const conectadas = ORDEM_PROVEDORES.filter((p) => conexoes[p]);
  const [retorno, setRetorno] = useState<Retorno>(null);
  if (!conectadas.length) return null;

  async function usar(provedor: Provedor) {
    try {
      const lista = await useMotores.getState().modelos(provedor);
      if (!lista[0]) throw new ErroMotor("modelo", `Nenhum modelo disponível no ${PROVEDORES[provedor].nome}.`);
      useLoja.getState().atualizarCaderno({ motor_padrao: { provedor, modelo: lista[0].id } });
      setRetorno(null);
    } catch (e) {
      setRetorno(retornoDeErro(e));
    }
  }

  return (
    <section className="conexoes-ia" aria-label="IAs conectadas">
      <h2 className="secao-titulo">Conectadas</h2>
      <ul className="lista-linhas">
        {conectadas.map((p) => {
          const c = conexoes[p]!;
          const daEquipe = motor?.provedor === p;
          return (
            <li key={p}>
              <span className="lista-linhas-nome">
                <strong>{PROVEDORES[p].nome}</strong>
                <small>
                  {p === "codex" ? "login do ChatGPT" : p === "claude_code" ? "login do próprio Claude Code" : c.onde === "sistema" ? "cofre do sistema" : c.onde === "arquivo" ? "arquivo protegido" : "neste navegador"}
                </small>
              </span>
              {daEquipe ? (
                <span className="pilula">principal</span>
              ) : (
                <button type="button" className="botao botao-fantasma botao-p" onClick={() => void usar(p)}>
                  Usar como principal
                </button>
              )}
              <button
                type="button"
                className="botao botao-icone botao-fantasma botao-p"
                title={`Desconectar ${PROVEDORES[p].nome}`}
                aria-label={`Desconectar ${PROVEDORES[p].nome}`}
                onClick={() => void useMotores.getState().desconectar(p)}
              >
                <Unplug size={14} />
              </button>
            </li>
          );
        })}
      </ul>
      <MensagemRetorno retorno={retorno} />
    </section>
  );
}

/** Avançado: trocar a IA e o modelo principais, e os perfis por tipo de trabalho. */
function ModeloPrincipal() {
  const motor = useLoja((s) => s.caderno.motor_padrao);
  const conexoes = useMotores((s) => s.conexoes);
  const conectadas = ORDEM_PROVEDORES.filter((p) => conexoes[p]);
  const conectado = !!motor && !!conexoes[motor.provedor];
  const { modelos, erro } = useModelos(motor?.provedor, conectado);
  const [ocupado, setOcupado] = useState(false);
  const [retorno, setRetorno] = useState<Retorno>(null);

  function usar(provedor: Provedor, modelo: string, porPerfil = !!motor?.por_perfil) {
    useLoja.getState().atualizarCaderno({ motor_padrao: { provedor, modelo, ...(porPerfil ? { por_perfil: true } : {}) } });
    setRetorno(null);
  }

  async function trocarIa(provedor: Provedor) {
    setOcupado(true);
    try {
      const lista = await useMotores.getState().modelos(provedor);
      if (!lista[0]) throw new ErroMotor("modelo", `Nenhum modelo disponível no ${PROVEDORES[provedor].nome}.`);
      usar(provedor, lista[0].id);
    } catch (e) {
      setRetorno(retornoDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  if (!motor || !conectado) return null;

  return (
    <section className="cartao ia-agora" aria-label="Modelo principal">
      <header className="cartao-topo">
        <h3>Modelo principal</h3>
      </header>
      <div className="ia-agora-campos">
        {conectadas.length > 1 && (
          <label className="campo">
            <span className="rotulo">IA</span>
            <select value={motor.provedor} disabled={ocupado} onChange={(e) => void trocarIa(e.target.value as Provedor)}>
              {conectadas.map((p) => (
                <option key={p} value={p}>
                  {PROVEDORES[p].nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="campo">
          <span className="rotulo">Modelo</span>
          {modelos ? (
            <select value={motor.modelo} onChange={(e) => usar(motor.provedor, e.target.value)}>
              {!modelos.some((m) => m.id === motor.modelo) && <option value={motor.modelo}>{motor.modelo} (não está mais na lista)</option>}
              {modelos.map((m) => (
                <option key={m.id} value={m.id}>
                  {rotuloModelo(m)}
                </option>
              ))}
            </select>
          ) : (
            <span className="dica">{erro ?? `${motor.modelo} · carregando a lista…`}</span>
          )}
        </label>
      </div>
      <label className="motor-lembrar">
        <input type="checkbox" checked={!!motor.por_perfil} onChange={(e) => usar(motor.provedor, motor.modelo, e.target.checked)} />
        Escolher o modelo pelo tipo de trabalho de cada parte (perfis)
      </label>
      {motor.por_perfil && modelos && (
        <ul className="perfis-equipe" aria-label="Modelo de cada tipo de trabalho">
          {receitas.map((c) => (
            <li key={c.id} style={corDaReceita(c.id)}>
              <IconeDaReceita receita={c.id} tamanho={15} />
              <strong>{nomeDoTrabalho(c.id)}</strong>
              <span className="dica">{PERFIS[c.perfil_modelo].nome}</span>
              <code>{modeloDoPerfil(motor.provedor, c.perfil_modelo, modelos, motor.modelo)}</code>
            </li>
          ))}
        </ul>
      )}
      <MensagemRetorno retorno={retorno} />
    </section>
  );
}

interface LinhaConsumo {
  provedor: string;
  chamadas: number;
  entrada: number;
  saida: number;
  ms: number;
}
interface DadosConsumo {
  hoje: LinhaConsumo[];
  mes: LinhaConsumo[];
  limites: { chamadas_por_dia?: number; tokens_por_dia?: number; tokens_por_mes?: number };
}

const numero = (n: number) => n.toLocaleString("pt-BR");

/** Consumo e limites (etapa 4): quanto as IAs gastaram hoje e no mês, e até onde podem ir. */
function Consumo() {
  const trabalhando = useMotores((s) => Object.keys(s.trabalhos).length);
  const [dados, setDados] = useState<DadosConsumo | null>(null);
  const [limites, setLimites] = useState({ chamadas_por_dia: "", tokens_por_dia: "", tokens_por_mes: "" });
  const [retorno, setRetorno] = useState<Retorno>(null);

  const carregar = async (corpo?: unknown) => {
    const resposta = await fetch(corpo ? "/api/consumo/limites" : "/api/consumo", {
      method: corpo ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    });
    if (!resposta.ok) throw new Error(resposta.status === 404 ? "Este hub é de uma versão anterior: reinicie o hub." : "O hub recusou.");
    const d = (await resposta.json()) as DadosConsumo;
    setDados(d);
    setLimites({
      chamadas_por_dia: d.limites.chamadas_por_dia ? String(d.limites.chamadas_por_dia) : "",
      tokens_por_dia: d.limites.tokens_por_dia ? String(d.limites.tokens_por_dia) : "",
      tokens_por_mes: d.limites.tokens_por_mes ? String(d.limites.tokens_por_mes) : "",
    });
  };

  // Recarrega quando uma etapa termina (o número de trabalhos muda).
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarregar ao mudar o trabalho é o objetivo
  useEffect(() => {
    carregar().catch((e: unknown) => setRetorno(retornoDeErro(e)));
  }, [trabalhando]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const n = (v: string) => (v.trim() ? Number(v.replace(/\D/g, "")) : undefined);
    try {
      await carregar({ chamadas_por_dia: n(limites.chamadas_por_dia), tokens_por_dia: n(limites.tokens_por_dia), tokens_por_mes: n(limites.tokens_por_mes) });
      setRetorno({ tom: "ok", texto: "Limites salvos." });
    } catch (erro) {
      setRetorno(retornoDeErro(erro));
    }
  }

  const tabela = (linhas: LinhaConsumo[]) =>
    linhas.length ? (
      <ul className="consumo-linhas">
        {linhas.map((l) => (
          <li key={l.provedor}>
            <strong>{l.provedor in PROVEDORES ? nomeCurto(l.provedor as Provedor) : l.provedor}</strong>
            <span>{numero(l.chamadas)} etapas</span>
            <span>{numero(l.entrada + l.saida)} tokens</span>
          </li>
        ))}
      </ul>
    ) : (
      <p className="dica">Nada ainda.</p>
    );

  return (
    <section className="cartao consumo" aria-label="Consumo e limites">
      <header className="cartao-topo">
        <h3>Consumo e limites</h3>
      </header>
      {dados && (
        <div className="consumo-periodos">
          <div>
            <span className="rotulo-mono">Hoje</span>
            {tabela(dados.hoje)}
          </div>
          <div>
            <span className="rotulo-mono">Neste mês</span>
            {tabela(dados.mes)}
          </div>
        </div>
      )}
      <form className="limites" onSubmit={salvar}>
        <label className="campo">
          <span className="rotulo">Etapas por dia</span>
          <input inputMode="numeric" placeholder="sem limite" value={limites.chamadas_por_dia} onChange={(e) => setLimites({ ...limites, chamadas_por_dia: e.target.value })} />
        </label>
        <label className="campo">
          <span className="rotulo">Tokens por dia</span>
          <input inputMode="numeric" placeholder="sem limite" value={limites.tokens_por_dia} onChange={(e) => setLimites({ ...limites, tokens_por_dia: e.target.value })} />
        </label>
        <label className="campo">
          <span className="rotulo">Tokens por mês</span>
          <input inputMode="numeric" placeholder="sem limite" value={limites.tokens_por_mes} onChange={(e) => setLimites({ ...limites, tokens_por_mes: e.target.value })} />
        </label>
        <button type="submit" className="botao">
          Salvar limites
        </button>
      </form>
      <p className="dica">Ao chegar num limite, a etapa para com o motivo e espera: aumente o limite ou espere virar o dia.</p>
      <MensagemRetorno retorno={retorno} />
    </section>
  );
}

/** Um número da política, com os limites dele (o que passar do limite volta para o limite). */
function CampoPolitica(props: { rotulo: string; ajuda: string; valor: number; min: number; max: number; aoMudar: (n: number) => void; sufixo?: string }) {
  return (
    <label className="campo politica-campo">
      <span className="rotulo">{props.rotulo}</span>
      <span className="politica-valor">
        <input
          type="number"
          inputMode="numeric"
          min={props.min}
          max={props.max}
          value={props.valor}
          onChange={(e) => {
            const n = Math.round(Number(e.target.value));
            if (Number.isFinite(n)) props.aoMudar(Math.min(props.max, Math.max(props.min, n)));
          }}
        />
        {props.sufixo && <small>{props.sufixo}</small>}
      </span>
      <small className="dica">{props.ajuda}</small>
    </label>
  );
}

/**
 * Como o hub divide o trabalho (D38): quantas etapas ao mesmo tempo em cada tipo de IA, até
 * onde vai a ajuda entre as partes, quantas vezes tentar de novo, a revisão antes de sair e o
 * orçamento por execução. Fica no caderno: o hub e o painel usam a mesma.
 */
function Orquestracao() {
  const caderno = useLoja((s) => s.caderno);
  const politica = politicaDe(caderno);
  const mudar = (mudanca: Partial<Politica>) => useLoja.getState().atualizarCaderno({ politica: { ...politica, ...mudanca } });
  const simultaneas = (tipo: keyof Politica["simultaneas"], n: number) => mudar({ simultaneas: { ...politica.simultaneas, [tipo]: n } });
  const padrao = JSON.stringify(politica) === JSON.stringify(POLITICA_PADRAO);
  return (
    <section className="cartao politica" aria-label="Como o hub divide o trabalho">
      <header className="cartao-topo">
        <h3>Como o hub divide o trabalho</h3>
        {!padrao && (
          <button type="button" className="link" onClick={() => useLoja.getState().atualizarCaderno({ politica: POLITICA_PADRAO })}>
            Voltar ao padrão
          </button>
        )}
      </header>
      <p className="dica">Etapas que não dependem uma da outra rodam ao mesmo tempo, até estes limites. A que passar espera a vez e começa sozinha.</p>
      <div className="politica-grade">
        <CampoPolitica rotulo="No seu computador" ajuda="Ollama: o processador é um só." sufixo="por vez" valor={politica.simultaneas.local} min={1} max={4} aoMudar={(n) => simultaneas("local", n)} />
        <CampoPolitica rotulo="Na nuvem" ajuda="Groq, Gemini, OpenRouter..." sufixo="por vez" valor={politica.simultaneas.nuvem} min={1} max={6} aoMudar={(n) => simultaneas("nuvem", n)} />
        <CampoPolitica rotulo="Na sua assinatura" ajuda="Codex e Claude Code: para não esbarrar no limite do plano." sufixo="por vez" valor={politica.simultaneas.assinatura} min={1} max={3} aoMudar={(n) => simultaneas("assinatura", n)} />
        <CampoPolitica rotulo="Por tarefa" ajuda="No máximo, quantas partes trabalham ao mesmo tempo numa execução." sufixo="partes" valor={politica.partes_por_tarefa} min={1} max={8} aoMudar={(n) => mudar({ partes_por_tarefa: n })} />
      </div>
      <div className="politica-grade">
        <CampoPolitica rotulo="Níveis de ajuda" ajuda="1: a IA de uma parte pede ajuda em outro tipo de trabalho. 2 ou 3: quem ajuda também pode pedir. 0: ninguém pede." valor={politica.profundidade} min={0} max={3} aoMudar={(n) => mudar({ profundidade: n })} />
        <CampoPolitica rotulo="Pedidos de ajuda" ajuda="Quantas vezes cada parte pode pedir numa etapa." sufixo="por etapa" valor={politica.ajudas} min={0} max={5} aoMudar={(n) => mudar({ ajudas: n })} />
        <CampoPolitica rotulo="Tentar de novo" ajuda="Quando a IA falha de um jeito que costuma passar." sufixo="vez(es)" valor={politica.tentativas} min={0} max={3} aoMudar={(n) => mudar({ tentativas: n })} />
      </div>
      <div className="politica-grade">
        <CampoPolitica
          rotulo="Voltas por etapa"
          ajuda="Quantas vezes a IA usa ferramentas numa etapa antes de entregar (IAs pela API e Ollama)."
          sufixo="voltas"
          valor={politica.turnos_etapa}
          min={2}
          max={30}
          aoMudar={(n) => mudar({ turnos_etapa: n })}
        />
        <CampoPolitica
          rotulo="Tempo por execução"
          ajuda="Passou, as próximas etapas param com o motivo. 0: sem limite."
          sufixo="min"
          valor={politica.tempo_execucao}
          min={0}
          max={1440}
          aoMudar={(n) => mudar({ tempo_execucao: n })}
        />
      </div>
      <label className="campo politica-campo">
        <span className="rotulo">Orçamento por execução</span>
        <span className="politica-valor">
          <input
            inputMode="numeric"
            placeholder="sem limite"
            value={politica.orcamento_tokens ? String(politica.orcamento_tokens) : ""}
            onChange={(e) => {
              const n = Number(e.target.value.replace(/\D/g, "") || 0);
              mudar({ orcamento_tokens: Math.min(10_000_000, n) });
            }}
          />
          <small>tokens</small>
        </span>
        <small className="dica">Passou, as próximas etapas param com o motivo. Vazio: sem limite (valem os de consumo).</small>
      </label>
      <label className="campo politica-campo">
        <span className="rotulo">Contexto do Ollama</span>
        <span className="politica-valor">
          <select value={politica.contexto_ollama} onChange={(e) => mudar({ contexto_ollama: Number(e.target.value) })}>
            {[4_096, 8_192, 16_384, 32_768, 65_536, 131_072].map((n) => (
              <option key={n} value={n}>
                {n.toLocaleString("pt-BR")}
              </option>
            ))}
          </select>
          <small>tokens</small>
        </span>
        <small className="dica">
          Quanto texto o Ollama do seu computador aceita por vez. O padrão dele é 4.096; se você aumentou o "Context length" no app do Ollama, escolha o
          mesmo número aqui. O hub corta o material que não couber, em vez de deixar o Ollama cortar as instruções.
        </small>
      </label>
      <label className="opcao-linha">
        <input type="checkbox" checked={politica.aprovar_plano === "sempre"} onChange={(e) => mudar({ aprovar_plano: e.target.checked ? "sempre" : "risco" })} />
        <span>
          <strong>Pedir o meu OK em todo plano</strong>
          <small className="dica">
            Desligado: um pedido feito agora, sem perguntas e sem risco, começa sozinho (você tem alguns segundos para esperar). O OK é pedido quando o
            plano envia algo para fora, repete sozinho, apaga ou publica, ou usa uma IA que cobra por uso.
          </small>
        </span>
      </label>
      <label className="opcao-linha">
        <input type="checkbox" checked={politica.revisao_externa} onChange={(e) => mudar({ revisao_externa: e.target.checked })} />
        <span>
          <strong>Revisão antes de sair</strong>
          <small className="dica">O que vai por e-mail passa antes por uma revisão, que entrega só a versão final.</small>
        </span>
      </label>
      <label className="opcao-linha">
        <input type="checkbox" checked={politica.revisao_independente} onChange={(e) => mudar({ revisao_independente: e.target.checked })} />
        <span>
          <strong>Revisão com outra IA</strong>
          <small className="dica">A revisão usa uma IA diferente das que fizeram o trabalho (quando há outra conectada), para um olhar independente.</small>
        </span>
      </label>
      <label className="opcao-linha">
        <input type="checkbox" checked={politica.revisao_importante} onChange={(e) => mudar({ revisao_importante: e.target.checked })} />
        <span>
          <strong>Outra IA revisa textos importantes</strong>
          <small className="dica">
            Quando o trabalho é escrever um contrato, uma proposta, um comunicado ou uma carta, outra IA revisa antes de entregar. O que o pedido manda
            revisar é revisado mesmo com isto desligado; "sem revisão" no pedido dispensa.
          </small>
        </span>
      </label>
      <CampoPolitica
        rotulo="Voltas da revisão"
        ajuda="Quando a revisão não libera, o hub devolve o trabalho com as notas dela à parte que fez, sozinho, até este número de vezes. Depois, pergunta a você."
        sufixo="vez(es)"
        valor={politica.voltas_revisao}
        min={0}
        max={3}
        aoMudar={(n) => mudar({ voltas_revisao: n })}
      />
      <CampoPolitica
        rotulo="Memória da conversa"
        ajuda="Quantas execuções anteriores a IA recebe quando você continua a conversa. As duas últimas vão inteiras; as outras, resumidas. 0: cada mensagem começa do zero."
        sufixo="execuções"
        valor={politica.conversa_execucoes}
        min={0}
        max={10}
        aoMudar={(n) => mudar({ conversa_execucoes: n })}
      />
      <label className="opcao-linha">
        <input type="checkbox" checked={politica.escolha_ia === "automatica"} onChange={(e) => mudar({ escolha_ia: e.target.checked ? "automatica" : "equipe" })} />
        <span>
          <strong>Escolha automática da IA de cada etapa</strong>
          <small className="dica">
            A parte sem IA escolhida trabalha com a IA principal, a não ser que outra IA conectada combine claramente mais com a etapa (código, imagens,
            material longo). Desligado: todas com a IA principal.
          </small>
        </span>
      </label>
      <label className="opcao-linha">
        <input type="checkbox" checked={politica.reserva} onChange={(e) => mudar({ reserva: e.target.checked })} />
        <span>
          <strong>Trocar de IA quando a da etapa falhar</strong>
          <small className="dica">
            Se a IA da etapa estiver no limite ou fora do ar, outra conectada assume (até duas trocas), e a conversa avisa. Para sair do computador (do
            Ollama para a nuvem) ou para uma IA paga por uso, o hub pergunta antes.
          </small>
        </span>
      </label>
    </section>
  );
}

function CartaoIa({ provedor, aberto, alternar }: { provedor: Provedor; aberto: boolean; alternar: () => void }) {
  const info = PROVEDORES[provedor];
  const modo = useMotores((s) => s.modo);
  const conexao = useMotores((s) => s.conexoes[provedor]);
  const daEquipe = useLoja((s) => s.caderno.motor_padrao?.provedor === provedor);
  const [chave, setChave] = useState("");
  const [lembrar, setLembrar] = useState(false);
  const [colar, setColar] = useState(info.conecta !== "oauth");
  const [ocupado, setOcupado] = useState(false);
  const [retorno, setRetorno] = useState<Retorno>(null);
  const soComHub = modo === "navegador" && !info.navegador;
  const prefixoEstranho = !!info.prefixo && chave.trim().length > 6 && !chave.trim().startsWith(info.prefixo);

  async function conectar() {
    setOcupado(true);
    setRetorno(null);
    try {
      const r = await useMotores.getState().conectar(provedor, chave, lembrar);
      setChave("");
      setRetorno({
        tom: "ok",
        texto: `Funcionou: ${r.teste.respondeu} respondeu em ${segundos(r.teste.ms)}.${r.daEquipe ? " Ela já é a IA principal." : ""}`,
      });
    } catch (e) {
      setRetorno(retornoDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  /**
   * D39: um programa que a pessoa instalou e em que ELA entrou (Claude Code). O hub só confere:
   * instalado? logado? Se sim, conecta e testa; se não, diz o que falta.
   */
  async function verificar() {
    setOcupado(true);
    setRetorno(null);
    try {
      const d = await detectarNoComputador();
      const cc = d.claudeCode;
      if (!cc?.instalado) {
        setRetorno({ tom: "erro", texto: "O Claude Code não foi encontrado neste computador. Instale pelo guia oficial e clique em Verificar de novo." });
        return;
      }
      if (!cc.conta?.logado) {
        setRetorno({ tom: "erro", texto: `Achei o Claude Code ${cc.versao ?? ""}, mas ninguém entrou nele. No terminal: claude auth login. Depois, Verificar.`.replace("  ", " ") });
        return;
      }
      const r = await useMotores.getState().conectar(provedor, "", false);
      setRetorno({ tom: "ok", texto: `Funcionou: o Claude Code ${cc.versao ?? ""} respondeu em ${segundos(r.teste.ms)}.${r.daEquipe ? " Ele já é a IA principal." : ""}`.replace("  ", " ") });
    } catch (e) {
      setRetorno(retornoDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  /**
   * Etapa 24: o Antigravity. Confere o Python do hub e o pacote; "Instalar" põe a versão testada
   * na pasta do hub; "Verificar" conecta e testa (com a chave do Gemini).
   */
  const [ag, setAg] = useState<DeteccaoAntigravity | undefined>();
  const [instalando, setInstalando] = useState(false);
  useEffect(() => {
    if (provedor !== "antigravity" || !aberto || modo !== "hub") return;
    void detectarNoComputador()
      .then((d) => setAg(d.antigravity))
      .catch(() => undefined);
  }, [provedor, aberto, modo]);

  async function instalar() {
    setInstalando(true);
    setRetorno({ tom: "ok", texto: "Instalando o Antigravity no Python do hub. Pode levar alguns minutos…" });
    try {
      const d = await instalarAntigravity();
      setAg(d);
      setRetorno({ tom: "ok", texto: `Pronto: Antigravity ${d.versao ?? d.versaoTestada} instalado. Agora clique em Verificar.` });
    } catch (e) {
      setRetorno(retornoDeErro(e));
    } finally {
      setInstalando(false);
    }
  }

  async function verificarAntigravity() {
    setOcupado(true);
    setRetorno(null);
    try {
      const r = await useMotores.getState().conectar(provedor, "", false);
      setRetorno({ tom: "ok", texto: `Funcionou: o Antigravity (${r.teste.respondeu}) respondeu em ${segundos(r.teste.ms)}.` });
    } catch (e) {
      setRetorno(retornoDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function testar() {
    setOcupado(true);
    setRetorno(null);
    try {
      const t = await useMotores.getState().testar(provedor);
      setRetorno({ tom: "ok", texto: `Funcionando: ${t.respondeu} respondeu em ${segundos(t.ms)} (${t.totalModelos} modelos).` });
    } catch (e) {
      setRetorno(retornoDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function usarComoPrincipal() {
    setOcupado(true);
    try {
      const lista = await useMotores.getState().modelos(provedor);
      if (!lista[0]) throw new ErroMotor("modelo", `Nenhum modelo disponível no ${info.nome}.`);
      useLoja.getState().atualizarCaderno({ motor_padrao: { provedor, modelo: lista[0].id } });
      setRetorno({ tom: "ok", texto: `A IA principal agora é ${info.nome} (${lista[0].id}).` });
    } catch (e) {
      setRetorno(retornoDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  const onde =
    provedor === "claude_code"
      ? "o login fica no próprio Claude Code"
      : conexao?.onde === "sistema"
      ? "chave no cofre do sistema"
      : conexao?.onde === "arquivo"
        ? "chave num arquivo protegido do hub"
        : conexao?.lembrar
          ? "chave lembrada neste navegador"
          : "chave só nesta aba";

  return (
    <section className={cx("cartao", "ia-cartao", conexao && "ia-conectada", aberto && "ia-aberta")} aria-label={info.nome}>
      <button type="button" className="ia-cabeca" aria-expanded={aberto} onClick={alternar}>
        <span className="ia-nome">
          <strong>{info.nome}</strong>
          <span className={cx("etiqueta-ia", `etiqueta-${info.plano}`)}>
            {info.plano === "gratis" ? "Grátis" : info.plano === "local" ? "No computador" : info.plano === "assinatura" ? "Seu plano" : "Pago"}
          </span>
          {provedor === "openrouter" && !conexao && <span className="etiqueta-ia etiqueta-dica">Mais fácil</span>}
        </span>
        <span className="ia-estado">
          {daEquipe && conexao ? (
            <span className="pilula pilula-ok">Principal</span>
          ) : conexao ? (
            <span className="pilula pilula-ok">Conectada</span>
          ) : null}
          <ChevronDown size={16} className="ia-seta" />
        </span>
        <span className="ia-resumo">{info.resumo}</span>
      </button>

      {aberto && (
        <div className="ia-corpo">
          {/* Etapa 23: o que esta IA declara que faz no hub (o contrato dos adaptadores). */}
          <p className="ia-capacidades" title="O que esta IA faz dentro do hub. O hub escolhe e recusa por isto.">
            No hub: {descreverCapacidades(capacidadesDaIa(provedor)).join(" · ")}
          </p>
          {conexao ? (
            <>
              <p className="dica">
                Conectada desde {new Date(conexao.desde).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {onde}.
              </p>
              <div className="linha-botoes">
                {!daEquipe && (
                  <button type="button" className="botao botao-primario" disabled={ocupado} onClick={() => void usarComoPrincipal()}>
                    Usar como principal
                  </button>
                )}
                <button type="button" className="botao" disabled={ocupado} onClick={() => void testar()}>
                  <Plug size={14} /> {ocupado ? "Testando…" : "Testar"}
                </button>
                <button type="button" className="botao botao-perigo" disabled={ocupado} onClick={() => void useMotores.getState().desconectar(provedor)}>
                  <Unplug size={14} /> Desconectar
                </button>
              </div>
            </>
          ) : soComHub ? (
            <p className="dica dica-aviso">
              Esta IA só funciona com o hub ligado. No terminal: <code>npm run hub</code>, e abra o painel em http://localhost:4321.
            </p>
          ) : (
            <>
              {info.conecta === "oauth" && (
                <div className="ia-oauth">
                  <button type="button" className="botao botao-primario botao-grande" disabled={ocupado} onClick={() => void conectarOpenRouter(lembrar)}>
                    <LogIn size={16} /> Conectar com o {info.nome}
                  </button>
                  {!colar && (
                    <button type="button" className="link" onClick={() => setColar(true)}>
                      ou colar uma chave
                    </button>
                  )}
                </div>
              )}

              {(info.conecta !== "oauth" || colar) && (
                <>
                  <ol className="ia-passos">
                    {(info.conecta === "oauth"
                      ? [
                          "Abra as chaves do OpenRouter e entre na conta.",
                          'Clique em "Create Key" e copie a chave (começa com sk-or-).',
                          "Cole aqui.",
                        ]
                      : info.passos
                    ).map((passo) => (
                      <li key={passo}>{passo}</li>
                    ))}
                  </ol>
                  <a className="botao ia-abrir" href={info.criarChave} target="_blank" rel="noreferrer">
                    {info.rotuloCriar} <ArrowUpRight size={14} />
                  </a>
                  {info.conecta === "app" ? (
                    <button type="button" className="botao botao-primario" disabled={ocupado} onClick={() => void verificar()}>
                      <Plug size={14} /> {ocupado ? "Verificando…" : "Verificar"}
                    </button>
                  ) : info.conecta === "antigravity" ? (
                    <div className="ia-antigravity">
                      <p className="dica" role="status">
                        {!ag
                          ? "Conferindo o Python do hub…"
                          : !ag.pythonOk
                            ? ag.python
                              ? `O Python do hub é o ${ag.python}; o Antigravity precisa do 3.10 ou mais novo.`
                              : "O hub não achou o Python dele. Ele vem com o app; fora do app, instale o Python 3.12."
                            : ag.instalado
                              ? `Python ${ag.python} · Antigravity ${ag.versao} instalado${ag.versao !== ag.versaoTestada ? ` (o hub testou a ${ag.versaoTestada})` : ""}.`
                              : `Python ${ag.python} pronto. Falta instalar o Antigravity ${ag.versaoTestada} (cerca de 40 MB, mais os pacotes de que ele precisa).`}
                      </p>
                      <div className="linha-botoes">
                        {ag?.pythonOk && (!ag.instalado || ag.versao !== ag.versaoTestada) && (
                          <button type="button" className="botao" disabled={instalando || ocupado} onClick={() => void instalar()}>
                            {instalando ? <LoaderCircle size={14} className="girando" /> : <Plus size={14} />} {instalando ? "Instalando…" : "Instalar o Antigravity"}
                          </button>
                        )}
                        <button type="button" className="botao botao-primario" disabled={ocupado || instalando || !ag?.instalado} onClick={() => void verificarAntigravity()}>
                          <Plug size={14} /> {ocupado ? "Verificando…" : "Verificar"}
                        </button>
                      </div>
                    </div>
                  ) : info.conecta === "local" ? (
                    <button type="button" className="botao botao-primario" disabled={ocupado} onClick={() => void conectar()}>
                      <Plug size={14} /> {ocupado ? "Testando…" : "Conectar"}
                    </button>
                  ) : (
                    <div className="linha-editavel ia-colar">
                      <input
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={info.prefixo ? `Cole a chave (${info.prefixo}…)` : "Cole a chave"}
                        value={chave}
                        onChange={(e) => setChave(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && chave.trim() && !ocupado && void conectar()}
                        aria-label={`Chave do ${info.nome}`}
                      />
                      <button type="button" className="botao botao-primario" disabled={!chave.trim() || ocupado} onClick={() => void conectar()}>
                        <KeyRound size={14} /> {ocupado ? "Testando…" : "Conectar e testar"}
                      </button>
                    </div>
                  )}
                  {prefixoEstranho && (
                    <p className="dica dica-aviso">
                      Essa chave não parece do {info.nome}: costuma começar com {info.prefixo}. Confira se copiou a certa.
                    </p>
                  )}
                </>
              )}

              {info.ajuste && (
                <p className="ia-ajuste">
                  <TriangleAlert size={14} />
                  <span>
                    {info.ajuste.texto}{" "}
                    {info.ajuste.link && (
                      <a className="link" href={info.ajuste.link} target="_blank" rel="noreferrer">
                        {info.ajuste.rotulo} <ArrowUpRight size={12} />
                      </a>
                    )}
                  </span>
                </p>
              )}

              {modo === "navegador" && info.conecta !== "local" && info.conecta !== "app" && info.conecta !== "antigravity" && (
                <>
                  <label className="motor-lembrar">
                    <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
                    Lembrar neste navegador
                  </label>
                  {lembrar && (
                    <p className="dica dica-aviso">
                      A chave fica gravada neste navegador. Qualquer pessoa ou extensão com acesso a ele pode lê-la. Use só no seu
                      computador. Com o hub ligado, ela vai para o cofre do sistema.
                    </p>
                  )}
                </>
              )}
            </>
          )}

          <MensagemRetorno retorno={retorno} />

          <p className="ia-limites">{info.limites}</p>
          {info.privacidade && (
            <p className="ia-limites">
              <ShieldAlert size={13} /> {info.privacidade}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** As partes (de todas as tarefas) com IA própria ou no manual. */
function QuemUsaOutra() {
  const { tarefas, caderno } = useLoja(useShallow((s) => ({ tarefas: s.tarefas, caderno: s.caderno })));
  const conexoes = useMotores((s) => s.conexoes);
  const diferentes = tarefas.flatMap((t) => t.nos.flatMap((n) => (n.data.tipo === "parte" && n.data.motor ? [{ tarefa: t, no: n, parte: n.data }] : [])));
  if (!diferentes.length) return null;
  return (
    <section className="cartao">
      <header className="cartao-topo">
        <h3>Partes que não usam a IA principal</h3>
      </header>
      <ul className="lista-motores">
        {diferentes.map(({ tarefa, no, parte }) => {
          const motor = motorEfetivo(parte, caderno);
          const conectado = !motor || !!conexoes[motor.provedor];
          return (
            <li key={`${tarefa.id}-${no.id}`} style={corDaReceita(parte.receita)}>
              <IconeDaReceita receita={parte.receita} tamanho={16} />
              <strong>{nomeDoBloco(no)}</strong>
              <span className="dica">{tarefa.nome}</span>
              <span className={cx("pilula", motor ? (conectado ? "pilula-ok" : "pilula-aviso") : undefined)}>
                {motor ? `${nomeCurto(motor.provedor)} · ${motor.modelo}` : "Manual: você faz"}
              </span>
              {!conectado && <span className="dica dica-aviso">não conectada</span>}
            </li>
          );
        })}
      </ul>
      <p className="dica">Para mudar, abra a tarefa e escolha a IA na parte (no fluxo ou em "Partes e IAs").</p>
    </section>
  );
}

const AVANCADO = "hubagentes:ia-avancado";

export function PaginaMotores() {
  const modo = useMotores((s) => s.modo);
  const conexoes = useMotores((s) => s.conexoes);
  const nenhuma = !ORDEM_PROVEDORES.some((p) => conexoes[p]);
  const [conectando, setConectando] = useState(false);
  const [avancado, setAvancado] = useState(() => armazenamento.ler(AVANCADO) === "sim");
  const [abertos, setAbertos] = useState<Partial<Record<Provedor, boolean>>>({});
  const aberto = (p: Provedor) => abertos[p] ?? false;
  const grupos: { titulo: string; provedores: Provedor[] }[] = [
    { titulo: "Com a sua conta", provedores: ORDEM_PROVEDORES.filter((p) => PROVEDORES[p].plano === "assinatura") },
    { titulo: "Grátis, sem cartão", provedores: ORDEM_PROVEDORES.filter((p) => PROVEDORES[p].plano === "gratis") },
    { titulo: "No seu computador", provedores: ORDEM_PROVEDORES.filter((p) => PROVEDORES[p].plano === "local") },
    { titulo: "Pago", provedores: ORDEM_PROVEDORES.filter((p) => PROVEDORES[p].plano === "pago") },
  ];
  const alternarAvancado = () => {
    armazenamento.gravar(AVANCADO, avancado ? "nao" : "sim");
    setAvancado(!avancado);
  };

  return (
    <div className="pagina pagina-ia">
      <header className="pagina-topo">
        <div>
          <h1>IAs</h1>
          <p className="dica">
            {modo === "hub"
              ? "Guardadas pelo hub, no cofre do sistema. As IAs trabalham mesmo com o painel fechado."
              : "Vale neste navegador, enquanto o painel estiver aberto."}
          </p>
        </div>
      </header>

      <ResumoIa />
      <ListaDeConexoes />

      {conectando || nenhuma ? (
        <section className="conectar-ia" aria-label="Conectar uma IA">
          <h2 className="secao-titulo">Conectar {nenhuma ? "uma IA" : "outra IA"}</h2>
          <PrimeiroUso embutido aoTerminar={() => setConectando(false)} />
        </section>
      ) : (
        <button type="button" className="botao botao-fantasma conectar-outra" onClick={() => setConectando(true)}>
          <Plus size={14} /> Conectar outra IA
        </button>
      )}

      <button type="button" className="alternar-avancado" aria-expanded={avancado} onClick={alternarAvancado}>
        <ChevronRight size={14} className={cx("seta-toggle", avancado && "aberta")} /> Avançado
        <span className="dica">modelo, perfis, cada IA, divisão do trabalho, consumo e limites</span>
      </button>

      {avancado && (
        <div className="avancado">
          <ModeloPrincipal />
          <h2 className="ia-titulo">Cada IA, passo a passo</h2>
          {grupos
            .filter((g) => g.provedores.length)
            .map((g) => (
              <section key={g.titulo} className="ia-grupo" aria-label={g.titulo}>
                <span className="rotulo-mono">{g.titulo}</span>
                {g.provedores.map((p) => (
                  <CartaoIa key={p} provedor={p} aberto={aberto(p)} alternar={() => setAbertos((a) => ({ ...a, [p]: !aberto(p) }))} />
                ))}
              </section>
            ))}

          <QuemUsaOutra />

          <Orquestracao />

          {modo === "hub" && <Consumo />}

          <p className="motor-seguranca">
            <ShieldAlert size={14} />{" "}
            {modo === "hub"
              ? "As chaves ficam no cofre do sistema (no Linux, o GNOME Keyring ou o KWallet), guardadas pelo hub. Não vão para o arquivo exportado, para os dados das tarefas nem para o repositório. O login do ChatGPT fica no próprio Codex."
              : "As chaves ficam só neste navegador: não vão para o arquivo exportado nem para a nuvem. Com o hub ligado, elas passam para o cofre do sistema."}{" "}
            A chave do OpenRouter conectada pelo botão nasce com limite de US$ 1 e expira em 30 dias (os modelos grátis custam zero).
          </p>
        </div>
      )}
    </div>
  );
}
