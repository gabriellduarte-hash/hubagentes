import { type Formalidade, formatoDaEntrega, modoDoServico, montarInstrucoes, montarPedido, type No, type Autonomia, NIVEIS_DE_AUTONOMIA, necessidadesDaEtapa, nomeDaIa, ORDEM_PROVEDORES, type Provedor, skillsDoAgente, sugerirIa } from "@hubagentes/nucleo";
import { ArrowUpRight, Eraser, Trash } from "lucide-react";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { catalogo } from "../dados/catalogo";
import { tarefaAtual, useLoja } from "../estado/loja";
import { useMotores } from "../motores/conexoes";
import type { LigacaoCanvas, NoCanvas } from "../estado/tipos";
import { Campo, Cartao, ListaRegras, Segmentado } from "./campos";
import { Conexoes } from "./Conexoes";
import { Personagem } from "./Personagem";
import { SeletorMotor } from "./SeletorMotor";
import { ServicosEditor } from "./ServicosEditor";
import { servicosUsados } from "../estado/equipeDaTarefa";
import { PreviaInstrucoes } from "./PreviaInstrucoes";
import { cargoDe, corDoCargo, FORMALIDADES, plural, rotuloDeOrigem } from "./util";

type Aba = "configurar" | "instrucoes";
type ModoEtapa = "padrao" | "especifica";
type OpcaoFormalidade = Formalidade | "padrao";

const MATERIAL_FUTURO = "(o conteúdo chega aqui na hora da execução)";
const SEM_NOS: NoCanvas[] = [];
const SEM_LIGACOES: LigacaoCanvas[] = [];

/**
 * Etapa 21: a IA desta etapa (planejar com uma, fazer com outra). Sem nada, a do agente. O hub
 * sugere pela necessidade da etapa, entre as IAs conectadas.
 */
function IaDoBloco({ noId, cargoId }: { noId: string; cargoId: string }) {
  const no = useLoja((s) => tarefaAtual(s)?.nos.find((n) => n.id === noId));
  const conexoes = useMotores((s) => s.conexoes);
  const conectadas = ORDEM_PROVEDORES.filter((p) => conexoes[p]);
  const [carregando, setCarregando] = useState(false);
  const motor = no?.data.tipo === "agente" ? no.data.motor : undefined;
  const sugestao = conectadas.length > 1 ? sugerirIa(necessidadesDaEtapa(catalogo.get(cargoId)), conectadas) : undefined;
  if (!no || conectadas.length < 2) return null;

  async function escolher(provedor: string) {
    if (!provedor) return useLoja.getState().atualizarNo<"agente">(noId, { motor: undefined });
    setCarregando(true);
    try {
      const modelos = await useMotores.getState().modelos(provedor as Provedor);
      useLoja.getState().atualizarNo<"agente">(noId, { motor: { provedor: provedor as Provedor, modelo: modelos[0]?.id ?? "padrão" } });
    } catch (falha) {
      useLoja.getState().avisar(falha instanceof Error ? falha.message : "Não deu para carregar os modelos.", "erro");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="campo">
      <label htmlFor={`ia-${noId}`}>IA desta etapa</label>
      <select id={`ia-${noId}`} value={motor?.provedor ?? ""} disabled={carregando} onChange={(e) => void escolher(e.target.value)}>
        <option value="">A do agente (padrão)</option>
        {conectadas.map((p) => (
          <option key={p} value={p}>
            {nomeDaIa(p)}
          </option>
        ))}
      </select>
      {motor && <small className="dica">Modelo: {motor.modelo}. O trabalho chega a esta IA pelo hub, com o contexto das etapas anteriores.</small>}
      {sugestao && sugestao.provedor !== motor?.provedor && (
        <small className="dica">
          Sugestão do hub: {nomeDaIa(sugestao.provedor)} ({sugestao.motivo}).{" "}
          <button type="button" className="link" onClick={() => void escolher(sugestao.provedor)}>
            Usar
          </button>
        </small>
      )}
    </div>
  );
}

export function InspetorAgente({ agenteId, noId }: { agenteId: string; noId?: string | undefined }) {
  const { agente, no, caderno, nos, ligacoes, agentes, tarefas } = useLoja(
    useShallow((s) => {
      const aberta = tarefaAtual(s);
      return {
        agente: s.agentes.find((a) => a.id === agenteId),
        no: noId ? aberta?.nos.find((n) => n.id === noId) : undefined,
        caderno: s.caderno,
        nos: aberta?.nos ?? SEM_NOS,
        ligacoes: aberta?.ligacoes ?? SEM_LIGACOES,
        agentes: s.agentes,
        tarefas: s.tarefas,
      };
    }),
  );
  const acoes = useLoja.getState;
  const [aba, setAba] = useState<Aba>("configurar");
  const textoDoBloco = no?.data.tipo === "agente" ? no.data.tarefa : "";
  // O modo é escolhido aqui (não deduzido do texto): apagar tudo para reescrever não troca a tela.
  const [modo, setModo] = useState<ModoEtapa>(textoDoBloco.trim() ? "especifica" : "padrao");

  const cargo = cargoDe(agente);
  if (!agente || !cargo) return <p className="vazio">Este agente usa um cargo que não está no catálogo.</p>;

  const tarefa = no?.data.tipo === "agente" ? no.data.tarefa : undefined;
  const origens = noId ? ligacoes.filter((l) => l.target === noId).map((l) => nos.find((n) => n.id === l.source)) : [];
  const usaEste = (n: NoCanvas) => n.data.tipo === "agente" && n.data.agente_id === agenteId;
  const tarefasDoAgente = tarefas.filter((t) => t.nos.some(usaEste));
  const usos = tarefasDoAgente.length;
  const respondidas = cargo.perguntas.filter((p) => agente.respostas[p.id]?.trim()).length;
  const nome = agente.nome || "este agente";

  function mudarModo(novo: ModoEtapa) {
    setModo(novo);
    if (!no) return;
    // Específica começa do trabalho de sempre, para só ajustar; padrão apaga a instrução do bloco.
    acoes().atualizarNo<"agente">(no.id, { tarefa: novo === "padrao" ? "" : tarefa?.trim() || cargo!.tarefa_padrao });
  }

  const formalidade: OpcaoFormalidade = agente.tom.formalidade ?? "padrao";
  const opcoesFormalidade = [
    { valor: "padrao", rotulo: `Padrão (${FORMALIDADES[cargo.personalidade.formalidade]})` },
    ...(Object.entries(FORMALIDADES) as [Formalidade, string][]).map(([valor, rotulo]) => ({ valor, rotulo })),
  ] as const satisfies readonly { valor: OpcaoFormalidade; rotulo: string }[];

  function mudarFormalidade(valor: OpcaoFormalidade) {
    const { formalidade: _anterior, ...resto } = agente!.tom;
    acoes().atualizarAgente(agenteId, { tom: valor === "padrao" ? resto : { ...resto, formalidade: valor } });
  }

  const partes = [
    {
      titulo: `Quem ${nome} é`,
      texto: montarInstrucoes(cargo, agente, { ...caderno, empresa: caderno.empresa || "(sua empresa)" }, skillsDoAgente(catalogo, agente)),
    },
    ...(tarefa !== undefined
      ? [
          {
            titulo: "Pedido deste bloco",
            texto: montarPedido({
              tarefa: tarefa?.trim() || cargo.tarefa_padrao,
              entradas: origens.map((o) => ({ origem: rotuloDeOrigem(o, agentes), conteudo: MATERIAL_FUTURO })),
              ajustes: [],
              checklist: cargo.checklist,
              formato: noId
                ? formatoDaEntrega(
                    {
                      fluxo: {
                        nos: nos.map((n) => ({ id: n.id, ...n.data }) as No),
                        ligacoes: ligacoes.map((l) => ({ de: l.source, para: l.target })),
                      },
                    },
                    noId,
                  )
                : undefined,
            }),
          },
        ]
      : []),
  ];

  return (
    <>
      <div className="abas" role="tablist">
        <button type="button" role="tab" aria-selected={aba === "configurar"} onClick={() => setAba("configurar")}>
          Configurar
        </button>
        <button type="button" role="tab" aria-selected={aba === "instrucoes"} onClick={() => setAba("instrucoes")}>
          Instruções
        </button>
      </div>

      {aba === "instrucoes" ? (
        <PreviaInstrucoes partes={partes} />
      ) : (
        <>
          {no && tarefa !== undefined && (
            <Cartao titulo="Neste bloco">
              <div className="campo">
                <span className="rotulo">O que {nome} faz nesta etapa</span>
                <Segmentado
                  rotulo="O que fazer nesta etapa"
                  opcoes={[
                    { valor: "padrao", rotulo: "Trabalho de sempre" },
                    { valor: "especifica", rotulo: "Instrução específica" },
                  ]}
                  valor={modo}
                  aoMudar={mudarModo}
                />
              </div>
              {modo === "padrao" ? (
                <div className="trabalho-padrao">
                  <p>{cargo.tarefa_padrao}</p>
                  <small className="dica">É o que {nome} faz em qualquer tarefa. Para esta etapa pedir outra coisa, escolha "Instrução específica".</small>
                </div>
              ) : (
                <Campo rotulo="Instrução para esta etapa" dica={`Vale só para este bloco. Em branco, ${nome} faz o trabalho de sempre.`}>
                  {(id) => (
                    <textarea
                      id={id}
                      rows={3}
                      value={tarefa}
                      placeholder={cargo.tarefa_padrao}
                      onChange={(e) => acoes().atualizarNo<"agente">(no.id, { tarefa: e.target.value })}
                    />
                  )}
                </Campo>
              )}
              <IaDoBloco noId={no.id} cargoId={cargo.id} />
              <Conexoes noId={no.id} />
            </Cartao>
          )}

          <Cartao titulo="Agente" extra={<span className="pilula">{usos ? `em ${plural(usos, "tarefa", "tarefas")}` : "sem tarefa"}</span>}>
            <div className="cargo-linha" style={corDoCargo(cargo.id)}>
              <span className="avatar avatar-g">
                <Personagem cargo={cargo.id} tamanho={40} />
              </span>
              <div>
                <strong>
                  {nome} · {cargo.nome}
                </strong>
                <small>{cargo.descricao}</small>
              </div>
            </div>
            <p className="lema">{cargo.personagem.lema}</p>
            {/* Etapa 11: skills, permissões, rotinas e histórico ficam na página do agente. */}
            {useLoja.getState().rota.pagina !== "agente" && (
              <button type="button" className="botao botao-fantasma botao-p" onClick={() => acoes().navegar({ pagina: "agente", id: agente.id })}>
                <ArrowUpRight size={13} /> Página de {nome}: skills, rotinas e histórico
              </button>
            )}
          </Cartao>

          <Cartao titulo="Motor">
            <SeletorMotor key={agente.id} agente={agente} />
          </Cartao>

          <Cartao titulo="Autonomia">
            <div className="campo">
              <label htmlFor={`autonomia-${agente.id}`}>Quanto faz sem perguntar</label>
              <select
                id={`autonomia-${agente.id}`}
                value={agente.autonomia ?? cargo.autonomia}
                onChange={(e) => {
                  const valor = e.target.value as Autonomia;
                  acoes().atualizarAgente(agenteId, { autonomia: valor === cargo.autonomia ? undefined : valor });
                }}
              >
                {(Object.keys(NIVEIS_DE_AUTONOMIA) as Autonomia[]).map((n) => (
                  <option key={n} value={n} disabled={!NIVEIS_DE_AUTONOMIA[n].disponivel}>
                    {NIVEIS_DE_AUTONOMIA[n].nome}
                    {n === cargo.autonomia ? " (padrão do cargo)" : ""}
                    {!NIVEIS_DE_AUTONOMIA[n].disponivel ? " (em breve)" : ""}
                  </option>
                ))}
              </select>
              <small className="dica">{NIVEIS_DE_AUTONOMIA[agente.autonomia ?? cargo.autonomia].descricao}</small>
            </div>
            <details className="servicos-do-agente">
              <summary>Serviços deste agente</summary>
              <p className="dica">Em todas as tarefas de {nome}. Só restringe o padrão da equipe; cada tarefa ainda pode restringir mais.</p>
              <ServicosEditor
                rotulo={`Serviços de ${nome}`}
                valores={agente.servicos}
                acima={(s) => modoDoServico(s, { caderno })}
                usados={servicosUsados([cargo], caderno)}
                aoMudar={(s, modo) => {
                  const { [s]: _antes, ...resto } = agente.servicos ?? {};
                  const servicos = modo ? { ...resto, [s]: modo } : resto;
                  acoes().atualizarAgente(agenteId, { servicos: Object.keys(servicos).length ? servicos : undefined });
                }}
              />
            </details>
          </Cartao>

          <Cartao
            titulo="Perguntas do cargo"
            extra={
              <span className={respondidas === cargo.perguntas.length ? "pilula pilula-ok" : "pilula"}>
                {respondidas}/{cargo.perguntas.length}
              </span>
            }
          >
            <p className="dica">Suas respostas transformam o cargo genérico no agente da sua empresa. Valem em todas as tarefas.</p>
            {cargo.perguntas.map((p) => (
              <Campo key={p.id} rotulo={p.pergunta} obrigatoria={p.obrigatoria}>
                {(id) => (
                  <textarea
                    id={id}
                    rows={2}
                    placeholder={p.ajuda ?? ""}
                    value={agente.respostas[p.id] ?? ""}
                    onChange={(e) =>
                      acoes().atualizarAgente(agenteId, { respostas: { ...agente.respostas, [p.id]: e.target.value } })
                    }
                  />
                )}
              </Campo>
            ))}
          </Cartao>

          <Cartao titulo="Tom">
            <div className="campo">
              <span className="rotulo">Formalidade</span>
              <Segmentado rotulo="Formalidade" opcoes={opcoesFormalidade} valor={formalidade} aoMudar={mudarFormalidade} />
              <small className="dica">Padrão do cargo: {cargo.personalidade.tom}.</small>
            </div>
            <Campo rotulo="Observação sobre o tom">
              {(id) => (
                <textarea
                  id={id}
                  rows={2}
                  placeholder="Ex.: pode usar emoji no WhatsApp, nunca no e-mail."
                  value={agente.tom.observacao ?? ""}
                  onChange={(e) => {
                    const { observacao: _anterior, ...resto } = agente.tom;
                    const texto = e.target.value;
                    acoes().atualizarAgente(agenteId, { tom: texto ? { ...resto, observacao: texto } : resto });
                  }}
                />
              )}
            </Campo>
          </Cartao>

          <Cartao titulo={`Regras só de ${nome}`}>
            <p className="dica">Valem além das regras da empresa. "Nunca" vira limite.</p>
            <ListaRegras regras={agente.regras} aoMudar={(regras) => acoes().atualizarAgente(agenteId, { regras })} />
          </Cartao>

          <div className="zona-perigo">
            {no && (
              <button type="button" className="botao botao-perigo" onClick={() => acoes().removerNo(no.id)}>
                <Trash size={14} /> Remover este bloco
              </button>
            )}
            <button
              type="button"
              className="botao botao-perigo"
              onClick={() =>
                window.confirm(
                  `Apagar os ajustes de ${nome}? Respostas, tom e regras voltam ao padrão do cargo` +
                    (usos ? ` em todas as tarefas (${tarefasDoAgente.map((t) => t.nome).join(", ")}).` : "."),
                ) && acoes().limparAgente(agenteId)
              }
            >
              <Eraser size={14} /> Apagar ajustes de {nome}
            </button>
          </div>
        </>
      )}
    </>
  );
}
