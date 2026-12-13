/**
 * Etapa 29 (wireframe v0.2, §5.1 a §5.5; D82): "Partes e IAs", no painel da tarefa. O modo da
 * tarefa e um editor em lista, parte por parte: o tipo de trabalho, o título, as instruções, a IA
 * e o modelo, as ferramentas e de quem a parte depende. "Restaurar sugestões" tira as IAs
 * escolhidas à mão.
 *
 * A IA de cada parte: sem escolha, o hub escolhe (a previsão aparece embaixo). Com a execução
 * aberta, a troca vale para as partes dela que ainda não começaram, e a conversa diz o que muda.
 *
 * Etapa 26: "Fazer em várias IAs": a mesma parte em 2 ou 3 IAs, e a revisão escolhe a melhor.
 */
import {
  autonomiaDe,
  CONJUNTOS_DE_FERRAMENTAS,
  type Ferramenta,
  ferramentaFora,
  ferramentasDoCargo,
  type ModeloIa,
  type ModoDaTarefa,
  MODOS_DA_TAREFA,
  modosDosServicos,
  MAXIMO_DE_IAS_NA_ETAPA,
  motivoDeFora,
  type Motor,
  necessidadesDaEtapa,
  type NoParte,
  ORDEM_PROVEDORES,
  PEDIR_AJUDA,
  politicaDe,
  type Provedor,
  servicoDaFerramenta,
  sugerirIa,
  tituloDaParte,
} from "@hubagentes/nucleo";
import { RotateCcw, Workflow } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { catalogo, nomeDoTrabalho, receitas } from "../dados/catalogo";
import { iaPrevista, ordemDoFluxo } from "../estado/partesDaTarefa";
import { useLoja } from "../estado/loja";
import { rodadaAberta } from "../estado/rodar";
import type { TarefaHud } from "../estado/tipos";
import { useMotores } from "../motores/conexoes";
import { nomeCurto } from "../motores/provedores";
import { Segmentado } from "./campos";
import { IconeDaReceita } from "./IconeDaReceita";
import { cx, nomeDoBloco } from "./util";

const MODOS: readonly { valor: ModoDaTarefa; rotulo: string }[] = (["automatico", "assistido", "manual"] as const).map((valor) => ({
  valor,
  rotulo: MODOS_DA_TAREFA[valor].nome,
}));

/** Os modelos de uma IA conectada, lidos uma vez por IA enquanto o painel está aberto. */
const modelosLidos = new Map<Provedor, Promise<ModeloIa[]>>();
function useModelos(provedor: Provedor | undefined): ModeloIa[] | null {
  const [modelos, setModelos] = useState<ModeloIa[] | null>(null);
  useEffect(() => {
    setModelos(null);
    if (!provedor) return;
    let vivo = true;
    let lendo = modelosLidos.get(provedor);
    if (!lendo) {
      lendo = useMotores.getState().modelos(provedor);
      modelosLidos.set(provedor, lendo);
      lendo.catch(() => modelosLidos.delete(provedor));
    }
    lendo.then((m) => vivo && setModelos(m)).catch(() => vivo && setModelos([]));
    return () => {
      vivo = false;
    };
  }, [provedor]);
  return modelos;
}

export type DadosDaParte = Omit<NoParte, "id" | "posicao">;

export function IaDaParte({ tarefa, noId, motor, parte }: { tarefa: TarefaHud; noId: string; motor: Motor | undefined; parte: DadosDaParte }) {
  const caderno = useLoja((s) => s.caderno);
  const ia = useMotores(useShallow((s) => ({ modo: s.modo, conexoes: s.conexoes, historico: s.historico })));
  const conectadas = ORDEM_PROVEDORES.filter((p) => ia.conexoes[p]);
  const modelos = useModelos(motor && ia.conexoes[motor.provedor] ? motor.provedor : undefined);
  const prevista = iaPrevista(motor, parte.receita, caderno, ia, tarefa.modo);
  const semEscolha = iaPrevista(undefined, parte.receita, caderno, ia, tarefa.modo);
  const titulo = tituloDaParte(parte, catalogo.get(parte.receita));
  const mudar = (m: Motor | undefined) => useLoja.getState().mudarIaDaEtapa(tarefa.id, noId, m);

  async function escolher(valor: string) {
    if (!valor) return mudar(undefined);
    const provedor = valor as Provedor;
    const lista = await (modelosLidos.get(provedor) ?? useMotores.getState().modelos(provedor)).catch(() => [] as ModeloIa[]);
    mudar({ provedor, modelo: lista[0]?.id ?? "" });
  }

  return (
    <div className="editor-ia">
      <select aria-label={`IA da parte "${titulo}"`} value={motor?.provedor ?? ""} onChange={(e) => void escolher(e.target.value)}>
        <option value="">
          {tarefa.modo === "manual" ? "A IA principal" : "Escolha do hub"}: {semEscolha.ia}
        </option>
        {conectadas.map((p) => (
          <option key={p} value={p}>
            {nomeCurto(p)}
          </option>
        ))}
        {motor && !ia.conexoes[motor.provedor] && <option value={motor.provedor}>{nomeCurto(motor.provedor)} (desconectada)</option>}
      </select>
      {motor && modelos && modelos.length > 0 && (
        <select aria-label={`Modelo da parte "${titulo}"`} value={motor.modelo} onChange={(e) => mudar({ ...motor, modelo: e.target.value })}>
          {!modelos.some((m) => m.id === motor.modelo) && <option value={motor.modelo}>{motor.modelo || "o padrão da IA"}</option>}
          {modelos.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome || m.id}
            </option>
          ))}
        </select>
      )}
      <small className={prevista.permissao ? "editor-ia-aviso" : "dica"}>
        Vai com {prevista.ia}
        {prevista.motivo && prevista.motivo !== "a que está conectada" ? ` · ${prevista.motivo}` : ""}
      </small>
    </div>
  );
}

/** Etapa 26: o modelo de uma IA numa versão (o da principal, se for a mesma IA; senão, o primeiro dela). */
async function modeloPara(provedor: Provedor, principal: Motor | undefined): Promise<string> {
  if (principal?.provedor === provedor && principal.modelo) return principal.modelo;
  const lista = await (modelosLidos.get(provedor) ?? useMotores.getState().modelos(provedor)).catch(() => [] as ModeloIa[]);
  return lista[0]?.id ?? "";
}

/**
 * Etapa 26: a mesma parte em 2 ou 3 IAs, e a revisão escolhe a melhor versão. Cada IA só lê e
 * pesquisa (nada é salvo nem enviado duas vezes). Vale na próxima execução.
 */
function VariasIas({ tarefa, noId, parte, ias }: { tarefa: TarefaHud; noId: string; parte: DadosDaParte; ias: readonly Motor[] | undefined }) {
  const caderno = useLoja((s) => s.caderno);
  const ia = useMotores(useShallow((s) => ({ modo: s.modo, conexoes: s.conexoes, historico: s.historico })));
  const [ocupado, setOcupado] = useState(false);
  const conectadas = ORDEM_PROVEDORES.filter((p) => ia.conexoes[p]);
  const ligada = (ias?.length ?? 0) >= 2;
  if (ia.modo !== "hub" || (!ligada && conectadas.length < 2)) return null;
  const escolhidas = new Set((ias ?? []).map((m) => m.provedor));
  const mudar = (lista: readonly Motor[] | undefined) => useLoja.getState().mudarVariasIas(tarefa.id, noId, lista);

  /** Ligar: a IA que a parte usaria e as que mais combinam depois dela (até três). */
  async function ligar() {
    setOcupado(true);
    try {
      const nec = necessidadesDaEtapa(catalogo.get(parte.receita));
      const ordem: Provedor[] = [];
      const primeira = iaPrevista(undefined, parte.receita, caderno, ia, tarefa.modo).provedor;
      if (primeira && conectadas.includes(primeira)) ordem.push(primeira);
      while (ordem.length < Math.min(MAXIMO_DE_IAS_NA_ETAPA, conectadas.length)) {
        const s = sugerirIa(nec, conectadas, ordem, false, ia.historico);
        if (!s) break;
        ordem.push(s.provedor);
      }
      const motores: Motor[] = [];
      for (const p of ordem) {
        const modelo = await modeloPara(p, caderno.motor_padrao);
        if (modelo) motores.push({ provedor: p, modelo });
      }
      if (motores.length >= 2) mudar(motores);
      else useLoja.getState().avisar("Não deu para escolher duas IAs com modelo agora: confira as conexões em IAs.", "erro");
    } finally {
      setOcupado(false);
    }
  }

  async function alternar(p: Provedor) {
    const atual = ias ?? [];
    if (escolhidas.has(p)) return mudar(atual.filter((m) => m.provedor !== p));
    if (atual.length >= MAXIMO_DE_IAS_NA_ETAPA) return;
    const modelo = await modeloPara(p, caderno.motor_padrao);
    if (modelo) mudar([...atual, { provedor: p, modelo }]);
  }

  return (
    <div className="editor-campo editor-varias">
      <label className="editor-varias-ligar">
        <input type="checkbox" checked={ligada} disabled={ocupado} onChange={() => (ligada ? mudar(undefined) : void ligar())} />
        <span>Fazer em várias IAs e a revisão escolhe a melhor</span>
      </label>
      {ligada && (
        <>
          <div className="editor-varias-ias" role="group" aria-label={`IAs da parte "${tituloDaParte(parte, catalogo.get(parte.receita))}"`}>
            {[...new Set([...conectadas, ...escolhidas])].map((p) => {
              const marcada = escolhidas.has(p);
              const cheia = !marcada && escolhidas.size >= MAXIMO_DE_IAS_NA_ETAPA;
              return (
                <label key={p} className={cx("editor-varias-ia", cheia && "desligada")} title={cheia ? `No máximo ${MAXIMO_DE_IAS_NA_ETAPA} IAs` : undefined}>
                  <input type="checkbox" checked={marcada} disabled={cheia || (marcada && escolhidas.size <= 2)} onChange={() => void alternar(p)} />
                  {nomeCurto(p)}
                  {!ia.conexoes[p] && <small> (desconectada)</small>}
                </label>
              );
            })}
          </div>
          <small className="dica">
            Cada IA faz a parte só lendo e pesquisando: nada é salvo nem enviado. A revisão compara as versões e entrega a melhor; a conversa mostra
            todas. Vale a partir da próxima execução.
          </small>
        </>
      )}
    </div>
  );
}

/**
 * Etapa 30 (§6.4): as ferramentas da parte, para ligar e desligar uma a uma. Só restringem: a de
 * um serviço bloqueado (nas regras gerais ou na tarefa) aparece riscada, sem clique.
 */
function FerramentasDaParte({
  tarefa,
  noId,
  receita,
  ferramentas,
  fora,
  varias,
}: {
  tarefa: TarefaHud;
  noId: string;
  receita: string;
  ferramentas: readonly Ferramenta[];
  fora: readonly string[] | undefined;
  varias: boolean;
}) {
  const caderno = useLoja((s) => s.caderno);
  const politica = politicaDe(caderno);
  const lista = politica.profundidade > 0 && politica.ajudas > 0 && autonomiaDe(tarefa, catalogo.get(receita)) !== "reativo" ? [...ferramentas, PEDIR_AJUDA] : ferramentas;
  if (!lista.length) {
    return (
      <div className="editor-campo">
        <span>Ferramentas</span>
        <small className="dica">Só texto.</small>
      </div>
    );
  }
  const modos = modosDosServicos({ caderno, tarefa });
  const desligadas = fora ?? [];
  const mudar = (lista: readonly string[]) => useLoja.getState().mudarFerramentasDaEtapa(tarefa.id, noId, lista);
  const conjunto = (Object.keys(CONJUNTOS_DE_FERRAMENTAS) as (keyof typeof CONJUNTOS_DE_FERRAMENTAS)[]).find(
    (c) => CONJUNTOS_DE_FERRAMENTAS[c].fora.length === desligadas.length && CONJUNTOS_DE_FERRAMENTAS[c].fora.every((f) => desligadas.includes(f)),
  );
  return (
    <div className="editor-campo">
      <span>Ferramentas</span>
      <ul className="editor-ferramentas" aria-label="Ferramentas desta parte">
        {lista.map((f) => {
          const bloqueio = motivoDeFora(f.id, modos);
          const ligada = !bloqueio && !ferramentaFora(f.id, desligadas);
          const servico = servicoDaFerramenta(f.id);
          const manual = ligada && servico && modos[servico].modo === "manual";
          return (
            <li key={f.id}>
              <button
                type="button"
                className={cx("editor-ferramenta", ligada && "ligada", bloqueio && "bloqueada")}
                aria-pressed={ligada}
                disabled={!!bloqueio}
                title={bloqueio ?? (ligada ? `${f.descricao}${manual ? " Pergunta a cada uso (manual)." : ""} Clique para desligar nesta parte.` : "Desligada nesta parte. Clique para ligar.")}
                onClick={() => mudar(ligada ? [...desligadas, f.id] : desligadas.filter((x) => x !== f.id))}
              >
                {f.nome}
                {manual && <small> · pergunta</small>}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="editor-ferramentas-acoes">
        <select
          aria-label="Conjunto de ferramentas"
          value={conjunto ?? ""}
          onChange={(e) => {
            const c = e.target.value as keyof typeof CONJUNTOS_DE_FERRAMENTAS;
            if (c) mudar(CONJUNTOS_DE_FERRAMENTAS[c].fora);
          }}
        >
          {!conjunto && <option value="">Escolha à mão</option>}
          {(Object.keys(CONJUNTOS_DE_FERRAMENTAS) as (keyof typeof CONJUNTOS_DE_FERRAMENTAS)[]).map((c) => (
            <option key={c} value={c}>
              {CONJUNTOS_DE_FERRAMENTAS[c].nome}
            </option>
          ))}
        </select>
        {varias && (
          <button type="button" className="link" onClick={() => useLoja.getState().copiarFerramentas(tarefa.id, noId)}>
            Usar em todas as partes
          </button>
        )}
      </div>
    </div>
  );
}

export function PartesEIas({ tarefa }: { tarefa: TarefaHud }) {
  const vida = useLoja((s) => s.vidas[tarefa.id]);
  const acoes = useLoja.getState;
  const modo = tarefa.modo ?? "automatico";
  const ordem = useMemo(() => ordemDoFluxo(tarefa), [tarefa]);
  const aberta = vida ? rodadaAberta(vida) : undefined;
  const nome = (id: string) => nomeDoBloco(tarefa.nos.find((n) => n.id === id));
  const partes = ordem.flatMap(({ id, antes }) => {
    const no = tarefa.nos.find((n) => n.id === id);
    return no?.data.tipo === "parte" ? [{ id, antes, dados: no.data }] : [];
  });
  const escolhidas = partes.filter((e) => e.dados.motor || e.dados.ferramentas_fora?.length || e.dados.varias_ias).length;

  return (
    <>
      <div className="editor-modo">
        <Segmentado rotulo="Modo da tarefa" opcoes={MODOS} valor={modo} aoMudar={(m) => acoes().mudarModo(tarefa.id, m)} pequeno />
        <p className="dica">{MODOS_DA_TAREFA[modo].descricao}</p>
      </div>

      {aberta && aberta.estado !== "coletando" && (
        <p className="editor-aviso">
          Execução #{aberta.numero} em andamento: trocar a IA de uma parte vale para as que ainda não começaram. A parte recebe pelo
          hub o pedido e o que as anteriores entregaram.
        </p>
      )}

      {partes.length === 0 ? (
        <p className="dica">Nenhuma parte no fluxo ainda. Abra a aba Fluxo para montar o trabalho.</p>
      ) : (
        <ol className="editor-etapas">
          {partes.map(({ id, antes, dados }, i) => {
            const receita = catalogo.get(dados.receita);
            const ferramentas = ferramentasDoCargo(receita?.ferramentas ?? []);
            return (
              <li key={id} className="editor-etapa">
                <div className="editor-etapa-topo">
                  <span className="painel-etapa-numero">{i + 1}</span>
                  <IconeDaReceita receita={dados.receita} tamanho={15} />
                  <select
                    aria-label={`Tipo de trabalho da parte ${i + 1}`}
                    value={dados.receita}
                    onChange={(e) => acoes().mudarEtapa(tarefa.id, id, { receita: e.target.value })}
                  >
                    {!receita && <option value={dados.receita}>{dados.receita}</option>}
                    {receitas.map((r) => (
                      <option key={r.id} value={r.id}>
                        {nomeDoTrabalho(r.id)}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="editor-campo">
                  <span>Título</span>
                  <input
                    value={dados.titulo ?? ""}
                    placeholder={tituloDaParte({ ...dados, titulo: undefined }, receita)}
                    onChange={(e) => acoes().mudarEtapa(tarefa.id, id, { titulo: e.target.value })}
                  />
                </label>
                <label className="editor-campo">
                  <span>Instruções</span>
                  <textarea
                    rows={2}
                    value={dados.instrucoes}
                    placeholder={`O trabalho de sempre: ${receita?.tarefa_padrao ?? nomeDoTrabalho(dados.receita)}`}
                    onChange={(e) => acoes().mudarEtapa(tarefa.id, id, { instrucoes: e.target.value })}
                  />
                </label>
                <div className="editor-campo">
                  <span>IA e modelo</span>
                  {(dados.varias_ias?.length ?? 0) >= 2 ? (
                    <small className="dica">Em {dados.varias_ias!.length} IAs (abaixo); a revisão escolhe a melhor versão.</small>
                  ) : (
                    <IaDaParte tarefa={tarefa} noId={id} motor={dados.motor} parte={dados} />
                  )}
                </div>
                <VariasIas tarefa={tarefa} noId={id} parte={dados} ias={dados.varias_ias} />
                <FerramentasDaParte tarefa={tarefa} noId={id} receita={dados.receita} ferramentas={ferramentas} fora={dados.ferramentas_fora} varias={partes.length > 1} />
                {antes.length > 0 && <small className="painel-etapa-depende">Depende de {antes.map(nome).join(" e ")}</small>}
              </li>
            );
          })}
        </ol>
      )}

      <div className="editor-rodape">
        <button
          type="button"
          className="botao botao-p"
          disabled={escolhidas === 0}
          title={escolhidas ? "Tira as IAs escolhidas à mão e religa as ferramentas desligadas nas partes" : "Nenhuma parte tem IA escolhida à mão nem ferramenta desligada"}
          onClick={() =>
            window.confirm(`Voltar ${escolhidas === 1 ? "1 parte" : `${escolhidas} partes`} ao sugerido (a IA que o hub escolhe e as ferramentas do tipo de trabalho)?`) &&
            acoes().restaurarSugestoes(tarefa.id)
          }
        >
          <RotateCcw size={13} /> Restaurar sugestões
        </button>
        <button type="button" className="botao botao-fantasma botao-p" onClick={() => acoes().navegar({ pagina: "tarefa", id: tarefa.id, aba: "fluxo" })}>
          <Workflow size={13} /> Ordem e ligações no Fluxo
        </button>
      </div>
      <p className="dica">
        Cada parte recebe pelo hub o material e o que as anteriores entregaram, seja qual for a IA. A IA principal e as regras gerais
        ficam na página IAs.
      </p>
    </>
  );
}
