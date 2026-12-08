/**
 * Loja única do HUD (zustand). Guarda o espaço de trabalho (caderno, equipe, tarefas),
 * a vida de cada tarefa (conversa, execuções) e o estado da interface.
 * Tudo o que importa é salvo sozinho no navegador (persist + localStorage).
 */
import {
  type Agendamento,
  type Agente,
  agenteDoCargo,
  type AnexoDoPedido,
  analisarPlanta,
  modeloDoRoteiro,
  type Roteiro,
  type Caderno,
  cargosDoModelo,
  descreverAgendamento,
  ErroHub,
  Espaco,
  cargoAtual,
  fixarEquipe,
  tarefaNaEquipeNova,
  fluxoDoModelo,
  MODELO_EM_BRANCO,
  MODELOS,
  type Modelo,
  modeloAvulso,
  modeloDaEquipe,
  nivelDoRoteiro,
  type Planta,
  type Projeto,
  type AprovacaoPrevia,
  descreverAprovacao,
  anotar,
  cancelarRodada,
  comecarRodada,
  type ContextoVida,
  conferirAgenda,
  decidirAprovacao,
  entregarEtapa,
  receberEntrada,
  registrarNaTarefa,
  enviosDoRoteiro,
  rodadaAberta,
  vidaNova,
  ajustarFerramentasDaEtapa,
  type ModoDaTarefa,
  type ModoDoServico,
  MAXIMO_DE_IAS_NA_ETAPA,
  REVISOR,
  type Motor,
  type Servico,
  nomeCurto,
  trocarIaDaEtapa,
} from "@hubagentes/nucleo";
import { addEdge, type Connection, type EdgeChangeset, type NodeChangeset, type XYPosition } from "@xyflow/react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { catalogo } from "../dados/catalogo";
import { type Anexo, referenciasDosAnexos } from "../arquivos/ler";
import { plantaExemplo } from "../dados/exemplo";
import { armazenamento } from "./armazenamento";
import { modoDeExecucao } from "./modo";
import {
  BLOCO_PADRAO,
  cadernoVazio,
  fluxoParaCanvas,
  idLivre,
  ligacaoCanvas,
  motivoParaNaoLigar,
  paraIdentificador,
  tarefaDoEspaco,
  tarefaParaExportar,
} from "./conversao";
import { enderecoDaRota, rotaDoEndereco } from "./rota";
import type { DadosDe, LigacaoCanvas, NoCanvas, Rota, Selecao, TarefaHud, TipoNo, VidaTarefa } from "./tipos";

/** "sistema" (padrão desde a v5) segue o claro/escuro do computador. */
export type Tema = "escuro" | "claro" | "sistema";

/** O tema que vale agora (o "sistema" resolvido). */
export function temaEfetivo(tema: Tema): "escuro" | "claro" {
  if (tema !== "sistema") return tema;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "escuro" : "claro";
}
export type BlocoSimples = Exclude<TipoNo, "agente">;
export type ModoEnvio = "entrada" | "entrega" | "ajuste" | "nota";

export interface Aviso {
  id: number;
  texto: string;
  tipo: "ok" | "erro";
}

interface Dados {
  caderno: Caderno;
  agentes: Agente[];
  tarefas: TarefaHud[];
  vidas: Record<string, VidaTarefa>;
  /** Etapa 15: os projetos, que só o hub escreve (vêm pela sincronia; não ficam no navegador). */
  projetos: Projeto[];
}

interface Interface {
  rota: Rota;
  selecao: Selecao;
  tema: Tema;
  aviso: Aviso | null;
  /** Sobe a cada fluxo carregado; o canvas usa para reenquadrar a vista. */
  carga: number;
  /** Gaveta do menu em tela estreita. */
  navAberta: boolean;
  /** Painel de peças no canvas. */
  pecasAbertas: boolean;
  /** Janela "Criar tarefa" aberta (com um cargo ou um projeto pré-escolhido, ou não). */
  criacao: { cargo?: string | undefined; projeto?: string | undefined } | null;
  /** "local": só neste navegador. "conectado": sincronizado com o hub (npm run hub). */
  conexao: "local" | "conectado" | "reconectando";
  /** Etapa 12: sobe quando a equipe muda por um pacote instalado, removido ou desativado (o painel redesenha). */
  versaoDoCatalogo: number;
  /** Material deixado para o campo da conversa de uma tarefa (ex.: "mandar para outra tarefa"). */
  rascunhos: Record<string, { texto: string; anexos: Anexo[] }>;
}

export interface NovaTarefa {
  nome: string;
  descricao: string;
  modeloId: string;
  agendamento: Agendamento;
  /** Um modelo montado na hora (o plano do Dot, etapa 5), no lugar de um dos prontos. */
  modelo?: Modelo;
  /** Etapa 15: a tarefa já nasce num projeto. */
  projeto?: string | undefined;
  /** Etapa 19: false = cria sem abrir a tarefa (a operação cria a tarefa de correção por trás). */
  abrir?: boolean;
}

interface Acoes {
  navegar(rota: Rota): void;
  abrirCriacao(cargo?: string, projeto?: string): void;
  fecharCriacao(): void;
  criarTarefa(dados: NovaTarefa): string;
  excluirTarefa(id: string): void;
  renomearTarefa(id: string, nome: string): void;
  salvarAgendamento(id: string, agendamento: Agendamento): void;
  alternarAtiva(id: string): void;
  /** D53: desfaz o envio aprovado ao agendar (no horário, o envio volta a perguntar). */
  esquecerEnvioAprovado(id: string): void;
  /** Etapa 15: põe a tarefa num projeto (ou tira, sem projeto). */
  moverParaProjeto(id: string, projeto: string | undefined): void;
  /** Etapa 16: o peso da tarefa no progresso do projeto (1 a 10; 1 é o padrão). */
  pesarTarefa(id: string, peso: number): void;
  /** Etapa 18: desfaz uma aprovação prévia (o item volta a perguntar). */
  esquecerAprovacao(id: string, aprovacao: AprovacaoPrevia): void;
  /** Etapa 29: Automático, Assistido ou Manual. */
  mudarModo(id: string, modo: ModoDaTarefa): void;
  /** Etapa 29: muda o agente ou o papel (a instrução) de um bloco de agente. */
  mudarEtapa(tarefaId: string, noId: string, mudanca: { agente_id?: string; tarefa?: string }): void;
  /**
   * Etapa 29: a IA de um bloco (sem motor: o hub escolhe). Com a execução aberta, vale também para
   * o bloco dela que ainda não começou, e a conversa diz o que muda.
   */
  mudarIaDaEtapa(tarefaId: string, noId: string, motor: Motor | undefined): void;
  /** Etapa 29: tira as IAs escolhidas à mão nos blocos (o hub volta a sugerir); Etapa 30: e religa as ferramentas. */
  restaurarSugestoes(tarefaId: string): void;
  /** Etapa 26: a mesma etapa em 2 ou 3 IAs, e o Hex escolhe a melhor (sem nada: uma IA só). Vale na próxima execução. */
  mudarVariasIas(tarefaId: string, noId: string, ias: readonly Motor[] | undefined): void;
  /** Etapa 30: o modo de um serviço nesta tarefa (sem modo: segue a equipe e o agente). */
  mudarServicoDaTarefa(tarefaId: string, servico: Servico, modo: ModoDoServico | undefined): void;
  /**
   * Etapa 30: as ferramentas que uma etapa não recebe. Com a execução aberta, vale também para a
   * etapa dela que ainda não começou.
   */
  mudarFerramentasDaEtapa(tarefaId: string, noId: string, fora: readonly string[]): void;
  /** Etapa 30: as ferramentas desligadas de uma etapa passam a valer em todas as etapas da tarefa. */
  copiarFerramentas(tarefaId: string, deNoId: string): void;
  /** Etapa 29: "mude o plano: …": o roteiro confirmado vira o novo fluxo da tarefa. */
  refazerPlano(tarefaId: string, roteiro: Roteiro, material: string, opcoes?: { agendar?: boolean }): boolean;

  aoMudarNos(mudancas: NodeChangeset<NoCanvas>): void;
  aoMudarLigacoes(mudancas: EdgeChangeset<LigacaoCanvas>): void;
  aoConectar(conexao: Connection): void;
  adicionarBloco(tipo: BlocoSimples, posicao: XYPosition): void;
  /** Chama o personagem do cargo: no canvas (com posição) ou para configurar. Nunca cria um segundo. */
  chamar(cargoId: string, posicao?: XYPosition): string | undefined;
  colocarAgente(agenteId: string, posicao: XYPosition): void;
  atualizarNo<T extends TipoNo>(id: string, mudanca: Partial<Omit<DadosDe<T>, "tipo">>): void;
  removerNo(id: string): void;

  atualizarAgente(id: string, mudanca: Partial<Omit<Agente, "id" | "arquetipo">>): void;
  /** Apaga respostas, tom e regras do agente. O personagem e os blocos dele ficam. */
  limparAgente(id: string): void;
  atualizarCaderno(mudanca: Partial<Caderno>): void;

  executar(tarefaId: string): void;
  /** Começa uma execução já com o material (sem o passo de "Executar agora" e depois colar). */
  /** `para`: o id do agente a quem o pedido vai direto ("@Patch ...", Etapa 29). */
  comecarCom(tarefaId: string, material: string, anexos?: readonly AnexoDoPedido[], roteiro?: Roteiro, para?: string): boolean;
  /**
   * D44: "envie o resultado para…" sem nada novo a fazer: não roda o agente de novo. Propõe enviar
   * o último resultado da tarefa (a conversa mostra a confirmação). Sem resultado, devolve false.
   */
  proporEnvio(tarefaId: string, para: readonly string[]): boolean;
  /**
   * Pedido direto a um personagem (D17): usa a tarefa "Pedidos para <nome>" (cria na primeira
   * vez), começa com o material e abre a conversa. Devolve o id da tarefa.
   */
  pedirDireto(pedido: { cargoId: string; material: string; enviarPara?: string; anexos?: readonly AnexoDoPedido[]; roteiro?: Roteiro; projeto?: string | undefined }): string | undefined;
  /** Um pedido com horário (D37) vira uma tarefa agendada própria. Devolve o id. */
  agendarDoRoteiro(pedido: { cargoId: string; roteiro: Roteiro; material: string; projeto?: string | undefined }): string | undefined;
  /** A tarefa do plano do Dot (etapa 5): cria, e começa com o material ou abre no canvas. */
  /** `texto` e `anexos`: para o rascunho guardar o pedido com os anexos (e os originais, D35). */
  /**
   * O roteiro da equipe (D38) vira uma tarefa: cada etapa um bloco do cargo dela. `comecar`: já
   * começa com o pedido; senão, abre o fluxo no canvas com o pedido guardado no campo da conversa.
   */
  criarDoRoteiro(pedido: { roteiro: Roteiro; material: string; comecar: boolean; enviarPara?: string; texto?: string; anexos?: Anexo[]; projeto?: string | undefined }): string;
  deixarRascunho(tarefaId: string, rascunho: { texto: string; anexos: Anexo[] }): void;
  tirarRascunho(tarefaId: string): { texto: string; anexos: Anexo[] } | undefined;
  /** `via`: quem fez (um motor de IA, "Gemini · modelo"); aparece na atividade. */
  /** `anexos`: os originais guardados no hub que entram com o material (D35). */
  enviar(
    tarefaId: string,
    modo: ModoEnvio,
    texto: string,
    noId?: string,
    opcoes?: { via?: string; anexos?: readonly AnexoDoPedido[]; roteiro?: Roteiro; para?: string },
  ): boolean;
  aprovar(tarefaId: string, noId: string): void;
  /** Etapa 22: a revisão não liberou e a pessoa decide não seguir (o envio não acontece). */
  pararNaRevisao(tarefaId: string, noId: string): void;
  cancelarExecucao(tarefaId: string): void;
  conferirAgendas(): void;

  carregarExemplo(): void;
  importar(dados: unknown, origem: string): void;

  selecionar(selecao: Selecao): void;
  alternarTema(): void;
  alternarNav(aberta?: boolean): void;
  alternarPecas(abertas?: boolean): void;
  avisar(texto: string, tipo?: Aviso["tipo"]): void;
  limparAviso(): void;
}

export type Loja = Dados & Interface & Acoes;

// ───────────────────────────── utilidades ─────────────────────────────

function fusoLocal(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
  } catch {
    return "America/Sao_Paulo";
  }
}

function rotaInicial(): Rota {
  try {
    return rotaDoEndereco(location.hash);
  } catch {
    return { pagina: "inicio" };
  }
}

const novoId = () => crypto.randomUUID();

/** Em tela estreita o painel "Peças" cobriria o canvas: começa fechado. */
function pecasNaTelaLarga(): boolean {
  try {
    return matchMedia("(min-width: 861px)").matches;
  } catch {
    return true;
  }
}

/** A tarefa aberta na tela, se houver. */
export const tarefaAtual = (s: Pick<Loja, "rota" | "tarefas">): TarefaHud | undefined =>
  s.rota.pagina === "tarefa" ? s.tarefas.find((t) => t.id === (s.rota as { id: string }).id) : undefined;

/** Marca só o bloco `id` como selecionado no canvas. */
const marcar = (nos: NoCanvas[], id?: string): NoCanvas[] =>
  nos.map((n) => ((n.selected ?? false) === (n.id === id) ? n : { ...n, selected: n.id === id }));

/** "pedidos-revisor-qualidade" → o modelo avulso do Hex (também com ids de cargos antigos, D22). */
function modeloAvulsoPorId(id: string): Modelo | undefined {
  const cargo = id.startsWith("pedidos-") ? catalogo.get(cargoAtual(id.slice("pedidos-".length))) : undefined;
  return cargo ? modeloAvulso(cargo) : undefined;
}

/** O personagem do cargo na equipe (o que já existe, ou um novo ainda fora da lista). */
function personagemDoCargo(cargoId: string, equipe: readonly Agente[]): { agente: Agente; novo: boolean } | undefined {
  const cargo = catalogo.get(cargoId);
  return cargo ? agenteDoCargo(equipe, cargo) : undefined;
}

/**
 * Equipe fixa: um agente por cargo, com o nome do personagem. Repetidos (de antes, ou de
 * importação) viram um só, e os blocos que apontavam para eles passam para quem ficou.
 */
function fixar<T extends Pick<Dados, "agentes" | "tarefas">>(d: T): T {
  const { agentes, troca, mudou } = fixarEquipe(d.agentes, catalogo);
  // Tarefas "Pedidos para X" de cargos que mudaram de personagem (D22) ganham o nome de hoje.
  const renomeadas = d.tarefas.map((t) => tarefaNaEquipeNova(t, catalogo));
  if (!mudou && renomeadas.every((t, i) => t === d.tarefas[i])) return d;
  const tarefas = renomeadas.map((t) =>
    t.nos.some((n) => n.data.tipo === "agente" && troca[n.data.agente_id])
      ? {
          ...t,
          nos: t.nos.map((n) =>
            n.data.tipo === "agente" && troca[n.data.agente_id]
              ? ({ ...n, data: { ...n.data, agente_id: troca[n.data.agente_id]! } } as NoCanvas)
              : n,
          ),
        }
      : t,
  );
  return { ...d, agentes, tarefas };
}

const nomeComCargo = (a: Agente) => `${a.nome} (${catalogo.get(a.arquetipo)?.nome ?? a.arquetipo})`;

/** O espaço de trabalho no formato do núcleo, para exportar. */
export function espacoParaExportar(s: Dados): Espaco {
  return { versao: 2, caderno: s.caderno, agentes: s.agentes, tarefas: s.tarefas.map(tarefaParaExportar) };
}

/**
 * Traz uma Planta (o exemplo, ou um arquivo da versão anterior) para o espaço como tarefa nova.
 * A equipe é fixa: quem chega se junta ao personagem do mesmo cargo (as respostas que já
 * existem ficam; as que faltavam vêm do arquivo). O caderno só entra se o atual estiver vazio.
 */
function adicionarPlanta(s: Dados, planta: Planta, agendamento: Agendamento) {
  const chegando: Agente[] = [];
  const trocaDeId = new Map<string, string>();
  for (const a of planta.agentes) {
    const id = idLivre(a.id, [...s.agentes, ...chegando].map((x) => x.id));
    if (id !== a.id) trocaDeId.set(a.id, id);
    chegando.push({ ...structuredClone(a), id });
  }
  const { agentes, troca } = fixarEquipe([...s.agentes, ...chegando], catalogo);
  const fluxo = structuredClone(planta.fluxo);
  for (const n of fluxo.nos) {
    if (n.tipo !== "agente") continue;
    const id = trocaDeId.get(n.agente_id) ?? n.agente_id;
    n.agente_id = troca[id] ?? id;
  }
  const agora = new Date().toISOString();
  const tarefa: TarefaHud = {
    id: idLivre(paraIdentificador(planta.nome, "tarefa"), s.tarefas.map((t) => t.id)),
    nome: planta.nome,
    descricao: "",
    agendamento,
    fuso: fusoLocal(),
    ativa: true,
    criada_em: agora,
    ...fluxoParaCanvas(fluxo),
  };
  // Sem empresa preenchida, o caderno da planta entra; a IA da equipe e as regras de uso de IA
  // (política) continuam as da pessoa: o exemplo não desconecta a equipe.
  const caderno = s.caderno.empresa.trim()
    ? s.caderno
    : {
        ...structuredClone(planta.caderno),
        ...(s.caderno.motor_padrao ? { motor_padrao: s.caderno.motor_padrao } : {}),
        ...(s.caderno.politica ? { politica: s.caderno.politica } : {}),
      };
  return { agentes, tarefa, caderno };
}

/** Dados salvos pela versão anterior do HUD (uma planta só) → espaço com uma tarefa. */
function migrarV1(salvo: unknown): Partial<Dados> & { tema?: Tema } {
  const v1 = salvo as Record<string, unknown> | null;
  if (!v1 || !Array.isArray(v1.nos) || !Array.isArray(v1.ligacoes) || typeof v1.caderno !== "object") return {};
  const nome = typeof v1.nome === "string" && v1.nome.trim() ? v1.nome : "Minha primeira tarefa";
  const tarefa: TarefaHud = {
    id: paraIdentificador(nome, "tarefa"),
    nome,
    descricao: "",
    agendamento: { tipo: "manual" },
    fuso: fusoLocal(),
    ativa: true,
    criada_em: new Date().toISOString(),
    nos: v1.nos as NoCanvas[],
    ligacoes: v1.ligacoes as LigacaoCanvas[],
  };
  return {
    caderno: v1.caderno as Caderno,
    agentes: (Array.isArray(v1.agentes) ? v1.agentes : []) as Agente[],
    tarefas: [tarefa],
    vidas: {},
    ...(v1.tema === "claro" || v1.tema === "escuro" ? { tema: v1.tema } : {}),
  };
}

function pareceDados(x: unknown): x is Partial<Dados> {
  if (typeof x !== "object" || x === null) return false;
  const d = x as Record<string, unknown>;
  return typeof d.caderno === "object" && d.caderno !== null && Array.isArray(d.agentes) && Array.isArray(d.tarefas);
}

// ───────────────────────────── loja ─────────────────────────────

export const useLoja = create<Loja>()(
  persist(
    (set, get) => {
      /** Aplica uma mudança só na tarefa `id`. */
      const naTarefa = (id: string, mudar: (t: TarefaHud) => Partial<TarefaHud>) =>
        set((s) => ({ tarefas: s.tarefas.map((t) => (t.id === id ? { ...t, ...mudar(t) } : t)) }));

      const contexto = (tarefa: TarefaHud, via?: string): ContextoVida => {
        const s = get();
        return {
          agora: new Date(),
          novoId,
          catalogo,
          tarefa: tarefaParaExportar(tarefa),
          caderno: s.caderno,
          agentes: s.agentes,
          ...(via ? { via } : {}),
          // Com o hub, ramos independentes do fluxo rodam juntos (D38); no navegador, um por vez.
          paralelo: modoDeExecucao.hub,
        };
      };

      /** Roda uma função de rodar.ts na vida da tarefa; erro de uso vira aviso na tela. */
      const comVida = (
        tarefaId: string,
        mudar: (vida: VidaTarefa, ctx: ContextoVida) => VidaTarefa,
        via?: string,
      ): boolean => {
        const s = get();
        const tarefa = s.tarefas.find((t) => t.id === tarefaId);
        if (!tarefa) return false;
        try {
          const vida = mudar(s.vidas[tarefaId] ?? vidaNova(), contexto(tarefa, via));
          set((atual) => ({ vidas: { ...atual.vidas, [tarefaId]: vida } }));
          return true;
        } catch (erro) {
          get().avisar(erro instanceof Error ? erro.message : String(erro), "erro");
          return false;
        }
      };

      return {
        caderno: cadernoVazio(),
        agentes: [],
        tarefas: [],
        vidas: {},
        projetos: [],
        rota: rotaInicial(),
        selecao: { tipo: "nada" },
        tema: "sistema", // segue o computador; o botão do menu troca
        aviso: null,
        carga: 0,
        navAberta: false,
        pecasAbertas: pecasNaTelaLarga(),
        criacao: null,
        conexao: "local",
        versaoDoCatalogo: 0,
        rascunhos: {},

        // ── navegação e tarefas ──
        navegar(rota) {
          set((s) => ({
            rota,
            navAberta: false,
            selecao: { tipo: "nada" },
            tarefas: s.tarefas.map((t) => ({ ...t, nos: marcar(t.nos) })),
          }));
          if (typeof location !== "undefined" && location.hash !== enderecoDaRota(rota)) {
            location.hash = enderecoDaRota(rota);
          }
        },

        abrirCriacao(cargo, projeto) {
          set({ criacao: { cargo, projeto }, navAberta: false });
        },

        fecharCriacao() {
          set({ criacao: null });
        },

        criarTarefa({ nome, descricao, modeloId, agendamento, modelo: montado, projeto, abrir = true }) {
          const s = get();
          const modelo = montado ?? MODELOS.find((m) => m.id === modeloId) ?? modeloAvulsoPorId(modeloId) ?? MODELO_EM_BRANCO;
          const agentes = [...s.agentes];
          const contratados: Agente[] = [];
          const porCargo = new Map<string, string>();
          for (const cargoId of cargosDoModelo(modelo)) {
            const achado = personagemDoCargo(cargoId, agentes);
            if (!achado) continue;
            const { agente, novo } = achado;
            if (novo) {
              agentes.push(agente);
              contratados.push(agente);
            }
            porCargo.set(cargoId, agente.id);
          }
          const fluxo = fluxoDoModelo(modelo, (cargo) => porCargo.get(cargo) ?? cargo);
          const tarefa: TarefaHud = {
            id: idLivre(paraIdentificador(nome || modelo.nome, "tarefa"), s.tarefas.map((t) => t.id)),
            nome: nome.trim() || modelo.nome,
            descricao: descricao.trim(),
            modelo: modelo.id,
            agendamento,
            fuso: fusoLocal(),
            ativa: true,
            criada_em: new Date().toISOString(),
            ...(projeto ? { projeto } : {}),
            ...fluxoParaCanvas(fluxo),
          };
          const equipe = [...porCargo.values()].map((id) => agentes.find((a) => a.id === id)!);
          const doProjeto = projeto ? s.projetos.find((p) => p.id === projeto) : undefined;
          const partes = [
            modelo.id === MODELO_EM_BRANCO.id
              ? "Tarefa criada em branco."
              : montado && (modelo.id === "roteiro" || modelo.id === "roteiro-equipe")
                ? "Tarefa criada a partir do seu pedido, com o roteiro que você confirmou."
                : montado && modelo.id.startsWith("operacao")
                  ? `Tarefa de uma operação: ${modelo.descricao}`
                  : montado
                  ? `Plano do Dot: ${modelo.descricao || modelo.nome}`
                  : `Tarefa criada a partir do modelo "${modelo.nome}".`,
            equipe.length ? `Equipe: ${equipe.map(nomeComCargo).join(", ")}.` : "",
            `Agendamento: ${descreverAgendamento(agendamento)}.`,
            doProjeto ? `Projeto: ${doProjeto.nome} (os agentes recebem a pasta de conhecimento dele).` : "",
          ];
          const ctx: ContextoVida = {
            agora: new Date(),
            novoId,
            catalogo,
            tarefa: tarefaParaExportar(tarefa),
            caderno: s.caderno,
            agentes,
          };
          const vida = registrarNaTarefa(vidaNova(), ctx, "tarefa_criada", partes.filter(Boolean).join(" "));
          set({
            agentes,
            tarefas: [...s.tarefas, tarefa],
            vidas: { ...s.vidas, [tarefa.id]: vida },
            criacao: null,
            carga: s.carga + 1,
          });
          if (abrir) get().navegar({ pagina: "tarefa", id: tarefa.id, aba: "conversa" });
          return tarefa.id;
        },

        excluirTarefa(id) {
          set((s) => {
            const { [id]: _removida, ...vidas } = s.vidas;
            return { tarefas: s.tarefas.filter((t) => t.id !== id), vidas };
          });
          // D53: pelo menu "⋯", a tarefa excluída pode não ser a que está aberta.
          const rota = get().rota;
          if (rota.pagina === "tarefa" && rota.id === id) get().navegar({ pagina: "inicio" });
        },

        renomearTarefa(id, nome) {
          naTarefa(id, () => ({ nome }));
        },

        salvarAgendamento(id, agendamento) {
          naTarefa(id, () => ({ agendamento }));
          comVida(id, (vida, ctx) => ({
            ...registrarNaTarefa(vida, ctx, "agendamento_alterado", `Agendamento: ${descreverAgendamento(agendamento)}.`),
            conferido_ate: ctx.agora.toISOString(),
          }));
          get().avisar("Agendamento salvo.");
        },

        moverParaProjeto(id, projeto) {
          const s = get();
          const tarefa = s.tarefas.find((t) => t.id === id);
          if (!tarefa || (tarefa.projeto ?? undefined) === projeto) return;
          const destino = projeto ? s.projetos.find((p) => p.id === projeto) : undefined;
          if (projeto && !destino) return;
          naTarefa(id, () => ({ projeto }));
          comVida(id, (vida, ctx) =>
            registrarNaTarefa(
              vida,
              ctx,
              "nota",
              destino ? `Tarefa no projeto ${destino.nome}: os agentes recebem a pasta de conhecimento dele.` : "Tarefa fora de projeto.",
            ),
          );
        },

        esquecerAprovacao(id, a) {
          if (a.origem === "agendar") {
            const tarefa = get().tarefas.find((t) => t.id === id);
            const para = (tarefa?.envio_aprovado?.para ?? []).filter((x) => x.toLowerCase() !== a.alvo.toLowerCase());
            naTarefa(id, () => ({ envio_aprovado: para.length && tarefa?.envio_aprovado ? { ...tarefa.envio_aprovado, para } : undefined }));
          } else {
            const igual = (x: AprovacaoPrevia) => x.ferramenta === a.ferramenta && x.acao === a.acao && x.alvo === a.alvo && (x.detalhe ?? "") === (a.detalhe ?? "");
            comVida(id, (vida) => ({ ...vida, aprovacoes: (vida.aprovacoes ?? []).filter((x) => !igual(x)) }));
          }
          comVida(id, (vida, ctx) => registrarNaTarefa(vida, ctx, "nota", `Volta a perguntar: ${descreverAprovacao(a)}.`));
        },

        mudarModo(id, modo) {
          naTarefa(id, () => ({ modo: modo === "automatico" ? undefined : modo }));
        },

        mudarEtapa(tarefaId, noId, mudanca) {
          naTarefa(tarefaId, (t) => ({
            nos: t.nos.map((n) => (n.id === noId && n.data.tipo === "agente" ? ({ ...n, data: { ...n.data, ...mudanca } } as NoCanvas) : n)),
          }));
        },

        mudarIaDaEtapa(tarefaId, noId, motor) {
          naTarefa(tarefaId, (t) => ({
            nos: t.nos.map((n) => {
              if (n.id !== noId || n.data.tipo !== "agente") return n;
              const { motor: _antes, ...dados } = n.data;
              return { ...n, data: motor ? { ...dados, motor } : dados } as NoCanvas;
            }),
          }));
          const vida = get().vidas[tarefaId];
          if (vida?.execucao) {
            comVida(tarefaId, (v, ctx) => trocarIaDaEtapa(v, ctx, noId, motor, motor ? nomeCurto(motor.provedor) : "a IA escolhida pelo hub"));
          }
        },

        mudarVariasIas(tarefaId, noId, ias) {
          const lista = [...new Map((ias ?? []).map((m) => [m.provedor, m])).values()].slice(0, MAXIMO_DE_IAS_NA_ETAPA);
          // Quem escolhe a melhor versão é o Hex: se ele ainda não está na equipe, entra agora.
          if (lista.length >= 2) {
            const hex = personagemDoCargo(REVISOR, get().agentes);
            if (hex?.novo) {
              set((s) => ({ agentes: [...s.agentes, hex.agente] }));
              get().avisar(`${hex.agente.nome} entrou na equipe para escolher a melhor versão.`, "ok");
            }
          }
          naTarefa(tarefaId, (t) => ({
            nos: t.nos.map((n) => {
              if (n.id !== noId || n.data.tipo !== "agente") return n;
              const { varias_ias: _antes, ...dados } = n.data;
              return { ...n, data: lista.length >= 2 ? { ...dados, varias_ias: lista } : dados } as NoCanvas;
            }),
          }));
        },

        restaurarSugestoes(tarefaId) {
          const desligadas = (get().tarefas.find((t) => t.id === tarefaId)?.nos ?? []).filter((n) => n.data.tipo === "agente" && n.data.ferramentas_fora?.length);
          naTarefa(tarefaId, (t) => ({
            nos: t.nos.map((n) => {
              if (n.data.tipo !== "agente" || (!n.data.motor && !n.data.ferramentas_fora && !n.data.varias_ias)) return n;
              const { motor: _escolhida, ferramentas_fora: _fora, varias_ias: _varias, ...dados } = n.data;
              return { ...n, data: dados } as NoCanvas;
            }),
          }));
          if (get().vidas[tarefaId]?.execucao) {
            for (const n of desligadas) comVida(tarefaId, (v) => ajustarFerramentasDaEtapa(v, n.id, []));
          }
          get().avisar("Sugestões restauradas: o hub volta a escolher a IA de cada etapa, e cada etapa recebe as ferramentas do cargo.");
        },

        mudarServicoDaTarefa(tarefaId, servico, modo) {
          naTarefa(tarefaId, (t) => {
            const { [servico]: _antes, ...resto } = t.servicos ?? {};
            const servicos = modo ? { ...resto, [servico]: modo } : resto;
            return { servicos: Object.keys(servicos).length ? servicos : undefined };
          });
        },

        mudarFerramentasDaEtapa(tarefaId, noId, fora) {
          const lista = [...new Set(fora)];
          naTarefa(tarefaId, (t) => ({
            nos: t.nos.map((n) => {
              if (n.id !== noId || n.data.tipo !== "agente") return n;
              const { ferramentas_fora: _antes, ...dados } = n.data;
              return { ...n, data: lista.length ? { ...dados, ferramentas_fora: lista } : dados } as NoCanvas;
            }),
          }));
          if (get().vidas[tarefaId]?.execucao) comVida(tarefaId, (v) => ajustarFerramentasDaEtapa(v, noId, lista));
        },

        copiarFerramentas(tarefaId, deNoId) {
          const tarefa = get().tarefas.find((t) => t.id === tarefaId);
          const de = tarefa?.nos.find((n) => n.id === deNoId);
          if (!tarefa || de?.data.tipo !== "agente") return;
          const fora = de.data.ferramentas_fora ?? [];
          for (const n of tarefa.nos) if (n.data.tipo === "agente" && n.id !== deNoId) get().mudarFerramentasDaEtapa(tarefaId, n.id, fora);
          get().avisar(fora.length ? "As outras etapas também ficaram sem essas ferramentas." : "Todas as etapas voltaram a receber as ferramentas do cargo.");
        },

        refazerPlano(tarefaId, roteiro, material, opcoes) {
          const s = get();
          const atual = s.tarefas.find((t) => t.id === tarefaId);
          if (!atual) return false;
          const aberta = s.vidas[tarefaId] ? rodadaAberta(s.vidas[tarefaId]!) : undefined;
          if (aberta && aberta.estado !== "coletando") {
            get().avisar(`A execução #${aberta.numero} ainda está em andamento. Espere terminar ou pare antes de mudar o plano.`, "erro");
            return false;
          }
          const ultimo = [...roteiro.etapas].reverse().find((e) => e.tipo === "fazer")?.cargo;
          const doCargo = ultimo ? catalogo.get(ultimo) : undefined;
          const saidaDoCargo = doCargo ? modeloAvulso(doCargo).etapas.find((e) => e.tipo === "saida") : undefined;
          // Agendar: o pedido vai dentro dos blocos (no horário, ninguém cola o material).
          const agendamento = opcoes?.agendar && roteiro.quando.tipo === "agendado" ? roteiro.quando.agendamento : undefined;
          const modelo = modeloDaEquipe(roteiro, material, {
            formato: saidaDoCargo?.tipo === "saida" ? saidaDoCargo.formato : "texto",
            ...(agendamento ? { agendado: true } : {}),
          });
          const agentes = [...s.agentes];
          const porCargo = new Map<string, string>();
          for (const cargoId of cargosDoModelo(modelo)) {
            const achado = personagemDoCargo(cargoId, agentes);
            if (!achado) continue;
            if (achado.novo) agentes.push(achado.agente);
            porCargo.set(cargoId, achado.agente.id);
          }
          const fluxo = fluxoDoModelo(modelo, (cargo) => porCargo.get(cargo) ?? cargo);
          // O e-mail do resultado continua o mesmo (estava no bloco de saída da tarefa).
          const enviarPara = atual.nos.find((n) => n.data.tipo === "saida" && n.data.enviar_para)?.data;
          const novo = fluxoParaCanvas(fluxo);
          const nos =
            enviarPara?.tipo === "saida" && enviarPara.enviar_para
              ? novo.nos.map((n) => (n.data.tipo === "saida" ? ({ ...n, data: { ...n.data, enviar_para: enviarPara.enviar_para } } as NoCanvas) : n))
              : novo.nos;
          set({ agentes });
          naTarefa(tarefaId, () => ({ nos, ligacoes: novo.ligacoes }));
          const quem = [...new Set(fluxo.nos.flatMap((n) => (n.tipo === "agente" ? [agentes.find((a) => a.id === n.agente_id)?.nome ?? ""] : [])))].filter(Boolean);
          const etapas = fluxo.nos.filter((n) => n.tipo === "agente").length;
          comVida(tarefaId, (vida, ctx) =>
            registrarNaTarefa(vida, ctx, "nota", `Plano refeito a seu pedido: ${etapas} ${etapas === 1 ? "etapa" : "etapas"}, com ${quem.join(", ")}. O fluxo antigo saiu; o novo está na aba Fluxo.`),
          );
          if (agendamento) {
            get().salvarAgendamento(tarefaId, agendamento);
            // D53: como em agendarDoRoteiro, agendar com envio aprova o envio para esses endereços.
            const para = enviosDoRoteiro(roteiro);
            if (para.length) {
              naTarefa(tarefaId, () => ({ envio_aprovado: { para, em: new Date().toISOString() } }));
              comVida(tarefaId, (vida, ctx) =>
                registrarNaTarefa(vida, ctx, "nota", `Envio aprovado ao agendar: no horário, o e-mail para ${para.join(", ")} sai sem perguntar de novo.`),
              );
            }
          }
          return true;
        },

        pesarTarefa(id, peso) {
          const p = Math.min(10, Math.max(1, Math.round(peso)));
          naTarefa(id, () => ({ peso: p === 1 ? undefined : p }));
        },

        esquecerEnvioAprovado(id) {
          naTarefa(id, () => ({ envio_aprovado: undefined }));
          comVida(id, (vida, ctx) => registrarNaTarefa(vida, ctx, "nota", "Envio no horário volta a pedir a sua confirmação."));
        },

        alternarAtiva(id) {
          const tarefa = get().tarefas.find((t) => t.id === id);
          if (!tarefa) return;
          const ativa = !tarefa.ativa;
          naTarefa(id, () => ({ ativa }));
          comVida(id, (vida, ctx) => ({
            ...registrarNaTarefa(
              vida,
              ctx,
              ativa ? "retomada" : "pausada",
              ativa ? "Agendamento retomado." : "Agendamento pausado. Executar agora continua funcionando.",
            ),
            // Ao retomar, horários que passaram durante a pausa não disparam.
            ...(ativa ? { conferido_ate: ctx.agora.toISOString() } : {}),
          }));
        },

        // ── canvas (sempre na tarefa aberta) ──
        aoMudarNos(mudancas) {
          const tarefa = tarefaAtual(get());
          if (!tarefa) return;
          const nos = mudancas.applyTo(tarefa.nos);
          const ids = new Set(nos.map((n) => n.id));
          naTarefa(tarefa.id, (t) => ({ nos, ligacoes: t.ligacoes.filter((l) => ids.has(l.source) && ids.has(l.target)) }));
          const sel = get().selecao;
          if (sel.tipo === "no" && !ids.has(sel.id)) set({ selecao: { tipo: "nada" } });
        },

        aoMudarLigacoes(mudancas) {
          const tarefa = tarefaAtual(get());
          if (tarefa) naTarefa(tarefa.id, (t) => ({ ligacoes: mudancas.applyTo(t.ligacoes) }));
        },

        aoConectar({ source, target }) {
          const tarefa = tarefaAtual(get());
          if (!tarefa) return;
          const motivo = motivoParaNaoLigar(tarefa, source, target);
          if (motivo) return get().avisar(motivo, "erro");
          naTarefa(tarefa.id, (t) => ({ ligacoes: addEdge(ligacaoCanvas(source, target), t.ligacoes) }));
        },

        adicionarBloco(tipo, posicao) {
          const tarefa = tarefaAtual(get());
          if (!tarefa) return;
          const id = idLivre(tipo, tarefa.nos.map((n) => n.id));
          const novo = { id, type: tipo, position: posicao, data: { ...BLOCO_PADRAO[tipo] }, selected: true } as NoCanvas;
          naTarefa(tarefa.id, (t) => ({ nos: [...marcar(t.nos), novo] }));
          set({ selecao: { tipo: "no", id } });
        },

        chamar(cargoId, posicao) {
          const achado = personagemDoCargo(cargoId, get().agentes);
          if (!achado) return undefined;
          const { agente, novo } = achado;
          if (novo) set((s) => ({ agentes: [...s.agentes, agente] }));
          const tarefa = tarefaAtual(get());
          if (posicao && tarefa) {
            get().colocarAgente(agente.id, posicao);
          } else {
            set({ selecao: { tipo: "agente", id: agente.id } });
          }
          return agente.id;
        },

        colocarAgente(agenteId, posicao) {
          const s = get();
          const tarefa = tarefaAtual(s);
          const agente = s.agentes.find((a) => a.id === agenteId);
          const cargo = agente && catalogo.get(agente.arquetipo);
          if (!tarefa || !agente || !cargo) return;
          const id = idLivre("tarefa", tarefa.nos.map((n) => n.id));
          const no: NoCanvas = {
            id,
            type: "agente",
            position: posicao,
            // Sem instrução: o personagem faz o trabalho de sempre até alguém escrever outra coisa.
            data: { tipo: "agente", agente_id: agenteId, tarefa: "" },
            selected: true,
          };
          naTarefa(tarefa.id, (t) => ({ nos: [...marcar(t.nos), no] }));
          set({ selecao: { tipo: "no", id } });
        },

        atualizarNo(id, mudanca) {
          const tarefa = tarefaAtual(get());
          if (!tarefa) return;
          naTarefa(tarefa.id, (t) => ({
            nos: t.nos.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, ...mudanca } } as NoCanvas) : n)),
          }));
        },

        removerNo(id) {
          const tarefa = tarefaAtual(get());
          if (!tarefa) return;
          naTarefa(tarefa.id, (t) => ({
            nos: t.nos.filter((n) => n.id !== id),
            ligacoes: t.ligacoes.filter((l) => l.source !== id && l.target !== id),
          }));
          set({ selecao: { tipo: "nada" } });
        },

        // ── equipe e caderno (valem para todas as tarefas) ──
        atualizarAgente(id, mudanca) {
          set((s) => ({ agentes: s.agentes.map((a) => (a.id === id ? { ...a, ...mudanca } : a)) }));
        },

        limparAgente(id) {
          set((s) => ({ agentes: s.agentes.map((a) => (a.id === id ? { ...a, tom: {}, respostas: {}, regras: [] } : a)) }));
        },

        atualizarCaderno(mudanca) {
          set((s) => ({ caderno: { ...s.caderno, ...mudanca } }));
        },

        // ── execução ──
        executar(tarefaId) {
          comVida(tarefaId, (vida, ctx) => comecarRodada(vida, ctx, "manual"));
        },

        comecarCom(tarefaId, material, anexos, roteiro, para) {
          const texto = material.trim();
          if (!texto) return false;
          const aberta = get().vidas[tarefaId] ? rodadaAberta(get().vidas[tarefaId]!) : undefined;
          if (aberta && aberta.estado !== "coletando") {
            get().avisar(`A execução #${aberta.numero} ainda está em andamento. Espere terminar ou pare antes de começar outra.`, "erro");
            return false;
          }
          if (!aberta && !comVida(tarefaId, (vida, ctx) => comecarRodada(vida, ctx, "manual"))) return false;
          // Abriu e está pedindo material: o material vai direto. (Se o fluxo tem problema, a
          // execução nem abriu e a conversa mostra o porquê.)
          const agora = get().vidas[tarefaId];
          if (!agora?.coleta) return false;
          return get().enviar(tarefaId, "entrada", texto, undefined, {
            ...(anexos?.length ? { anexos } : {}),
            ...(roteiro ? { roteiro } : {}),
            ...(para ? { para } : {}),
          });
        },

        proporEnvio(tarefaId, para) {
          const vida = get().vidas[tarefaId];
          const ultima = [...(vida?.eventos ?? [])].reverse().find((e) => e.tipo === "concluida" && ((e.dados?.saidas as unknown[] | undefined)?.length ?? 0) > 0);
          if (!ultima?.execucao_id) return false;
          const numero = vida?.rodadas.find((r) => r.id === ultima.execucao_id)?.numero;
          const destino = [...new Set(para.map((p) => p.trim()).filter(Boolean))].join(", ");
          return comVida(tarefaId, (v, ctx) =>
            registrarNaTarefa(v, ctx, "nota", `Pronto para enviar o resultado da execução #${numero ?? "?"}${destino ? ` para ${destino}` : ""}. Confira e confirme.`, {
              dados: { envio_proposto: { execucao_id: ultima.execucao_id, para: destino } },
            }),
          );
        },

        pedirDireto({ cargoId, material, enviarPara, anexos, roteiro, projeto }) {
          const cargo = catalogo.get(cargoId);
          if (!cargo) return undefined;
          const modelo = modeloAvulso(cargo);
          // Etapa 15: cada projeto tem as suas "Pedidos para <nome>" (a pasta de conhecimento é outra).
          let tarefa = get().tarefas.find((t) => t.modelo === modelo.id && (t.projeto ?? "") === (projeto ?? ""));
          if (!tarefa) {
            const doProjeto = projeto ? get().projetos.find((p) => p.id === projeto) : undefined;
            const nome = doProjeto ? `${modelo.nome} · ${doProjeto.nome}` : modelo.nome;
            const id = get().criarTarefa({ nome, descricao: modelo.descricao, modeloId: modelo.id, agendamento: modelo.agendamento, projeto: doProjeto?.id });
            tarefa = get().tarefas.find((t) => t.id === id)!;
          }
          const destino = enviarPara?.trim();
          if (destino !== undefined) {
            // O e-mail fica no bloco de saída: vale para este pedido e para os próximos.
            naTarefa(tarefa.id, (t) => ({
              nos: t.nos.map((n) => (n.data.tipo === "saida" ? ({ ...n, data: { ...n.data, enviar_para: destino } } as NoCanvas) : n)),
            }));
          }
          get().navegar({ pagina: "tarefa", id: tarefa.id, aba: "conversa" });
          get().comecarCom(tarefa.id, material, anexos, roteiro);
          return tarefa.id;
        },

        agendarDoRoteiro({ cargoId, roteiro, material, projeto }) {
          if (!catalogo.get(cargoId) || roteiro.quando.tipo !== "agendado" || !roteiro.quando.agendamento) return undefined;
          // D38: com a equipe, cada etapa vira um bloco; com um agente só, o bloco dele (D37).
          const modelo =
            nivelDoRoteiro(roteiro) === "equipe" ? modeloDaEquipe(roteiro, material, { agendado: true }) : modeloDoRoteiro(roteiro, cargoId, material);
          const id = get().criarTarefa({ nome: roteiro.titulo, descricao: roteiro.quando.descricao, modeloId: modelo.id, agendamento: modelo.agendamento, modelo, projeto });
          // D53: agendar com envio é aprovar o envio para esses endereços (no horário, ninguém está
          // olhando). O roteiro mostrou isso antes do clique; a agenda da tarefa deixa desfazer.
          const para = enviosDoRoteiro(roteiro);
          if (para.length) {
            naTarefa(id, () => ({ envio_aprovado: { para, em: new Date().toISOString() } }));
            comVida(id, (vida, ctx) =>
              registrarNaTarefa(vida, ctx, "nota", `Envio aprovado ao agendar: no horário, o e-mail para ${para.join(", ")} sai sem perguntar de novo.`),
            );
          }
          get().navegar({ pagina: "tarefa", id, aba: "conversa" });
          get().avisar(`Tarefa agendada: ${roteiro.quando.descricao}.`);
          return id;
        },

        criarDoRoteiro({ roteiro, material, comecar, enviarPara, texto, anexos, projeto }) {
          // O resultado sai no formato de quem faz o trabalho final (planilha do Byte, documento do Hex...).
          const ultimo = [...roteiro.etapas].reverse().find((e) => e.tipo === "fazer")?.cargo;
          const doCargo = ultimo ? catalogo.get(ultimo) : undefined;
          const saida = doCargo ? modeloAvulso(doCargo).etapas.find((e) => e.tipo === "saida") : undefined;
          const modelo = modeloDaEquipe(roteiro, material, { formato: saida?.tipo === "saida" ? saida.formato : "texto" });
          const id = get().criarTarefa({ nome: roteiro.titulo, descricao: modelo.descricao, modeloId: modelo.id, agendamento: modelo.agendamento, modelo, projeto });
          const destino = enviarPara?.trim();
          if (destino) {
            naTarefa(id, (t) => ({
              nos: t.nos.map((n) => (n.data.tipo === "saida" && n.id === "resultado" ? ({ ...n, data: { ...n.data, enviar_para: destino } } as NoCanvas) : n)),
            }));
          }
          if (comecar) {
            get().navegar({ pagina: "tarefa", id, aba: "conversa" });
            get().comecarCom(id, material, referenciasDosAnexos(anexos ?? []), roteiro);
          } else {
            // Para mudar antes: o pedido e os anexos ficam guardados no campo da conversa.
            get().deixarRascunho(id, texto !== undefined ? { texto, anexos: anexos ?? [] } : { texto: material, anexos: [] });
            get().navegar({ pagina: "tarefa", id, aba: "fluxo" });
          }
          return id;
        },

        deixarRascunho(tarefaId, rascunho) {
          set((s) => ({ rascunhos: { ...s.rascunhos, [tarefaId]: rascunho } }));
        },

        tirarRascunho(tarefaId) {
          const r = get().rascunhos[tarefaId];
          if (!r) return undefined;
          const { [tarefaId]: _tirado, ...rascunhos } = get().rascunhos;
          set({ rascunhos });
          return r;
        },

        enviar(tarefaId, modo, texto, noId, opcoes) {
          return comVida(tarefaId, (vida, ctx) => {
            switch (modo) {
              case "entrada":
                return receberEntrada(vida, ctx, texto, opcoes?.anexos, opcoes?.roteiro, opcoes?.para);
              case "entrega":
                return entregarEtapa(vida, ctx, texto, {}, noId);
              case "ajuste":
                if (!noId) throw new ErroHub("Escolha qual aprovação vai receber o ajuste.");
                if (!texto.trim()) throw new ErroHub("Diga o que precisa mudar.");
                return decidirAprovacao(vida, ctx, noId, "ajustar", texto);
              case "nota":
                return anotar(vida, ctx, texto);
            }
          }, opcoes?.via);
        },

        aprovar(tarefaId, noId) {
          comVida(tarefaId, (vida, ctx) => decidirAprovacao(vida, ctx, noId, "aprovar"));
        },

        pararNaRevisao(tarefaId, noId) {
          comVida(tarefaId, (vida, ctx) => decidirAprovacao(vida, ctx, noId, "encerrar"));
        },

        cancelarExecucao(tarefaId) {
          comVida(tarefaId, (vida, ctx) => cancelarRodada(vida, ctx));
        },

        conferirAgendas() {
          const s = get();
          const vidas = { ...s.vidas };
          const disparadas: string[] = [];
          let mudou = false;
          for (const tarefa of s.tarefas) {
            const atual = vidas[tarefa.id] ?? vidaNova();
            try {
              const r = conferirAgenda(atual, contexto(tarefa));
              if (r.vida !== atual) {
                vidas[tarefa.id] = r.vida;
                mudou = true;
              }
              if (r.disparou) disparadas.push(tarefa.nome);
            } catch (erro) {
              console.error("Falha ao conferir o agendamento de", tarefa.id, erro);
            }
          }
          if (mudou) set({ vidas });
          if (disparadas.length) get().avisar(`Começou pelo agendamento: ${disparadas.join(", ")}.`);
        },

        // ── exemplo, importar ──
        carregarExemplo() {
          const s = get();
          const { agentes, tarefa, caderno } = adicionarPlanta(s, plantaExemplo, {
            tipo: "semanal",
            dias: ["seg", "ter", "qua", "qui", "sex"],
            hora: "08:00",
          });
          const ctx: ContextoVida = { agora: new Date(), novoId, catalogo, tarefa: tarefaParaExportar(tarefa), caderno, agentes };
          const equipe = agentes.filter((a) => tarefa.nos.some((n) => n.data.tipo === "agente" && n.data.agente_id === a.id));
          const vida = registrarNaTarefa(
            vidaNova(),
            ctx,
            "tarefa_criada",
            [
              `Exemplo carregado: a papelaria com ${equipe.map(nomeComCargo).join(", ")}.`,
              `Agendamento: ${descreverAgendamento(tarefa.agendamento)}.`,
            ]
              .filter(Boolean)
              .join(" "),
          );
          set({ agentes, caderno, tarefas: [...s.tarefas, tarefa], vidas: { ...s.vidas, [tarefa.id]: vida } });
          get().navegar({ pagina: "tarefa", id: tarefa.id, aba: "conversa" });
        },

        importar(dados, origem) {
          const espaco = Espaco.safeParse(dados);
          if (espaco.success) {
            const agora = new Date().toISOString();
            set({
              caderno: espaco.data.caderno,
              ...fixar({ agentes: espaco.data.agentes, tarefas: espaco.data.tarefas.map(tarefaDoEspaco) }),
              // Horários que já passaram não disparam por causa da importação.
              vidas: Object.fromEntries(espaco.data.tarefas.map((t) => [t.id, { ...vidaNova(), conferido_ate: agora }])),
            });
            get().navegar({ pagina: "inicio" });
            get().avisar(`Espaço importado: ${espaco.data.tarefas.length} tarefa(s).`);
            return;
          }
          const planta = analisarPlanta(dados, origem); // lança ErroHub com os detalhes se não for planta
          const s = get();
          const { agentes, tarefa, caderno } = adicionarPlanta(s, planta, { tipo: "manual" });
          set({ agentes, caderno, tarefas: [...s.tarefas, tarefa], vidas: { ...s.vidas, [tarefa.id]: vidaNova() } });
          get().navegar({ pagina: "tarefa", id: tarefa.id, aba: "fluxo" });
          get().avisar(`"${planta.nome}" importada como tarefa nova.`);
        },

        // ── interface ──
        selecionar(selecao) {
          set({ selecao });
          const tarefa = tarefaAtual(get());
          if (tarefa) naTarefa(tarefa.id, (t) => ({ nos: marcar(t.nos, selecao.tipo === "no" ? selecao.id : undefined) }));
        },

        alternarTema() {
          set((s) => ({ tema: temaEfetivo(s.tema) === "escuro" ? "claro" : "escuro" }));
        },

        alternarNav(aberta) {
          set((s) => ({ navAberta: aberta ?? !s.navAberta }));
        },

        alternarPecas(abertas) {
          set((s) => ({ pecasAbertas: abertas ?? !s.pecasAbertas }));
        },

        avisar(texto, tipo = "ok") {
          set({ aviso: { id: Date.now(), texto, tipo } });
        },

        limparAviso() {
          set({ aviso: null });
        },
      };
    },
    {
      name: "hubagentes:rascunho",
      version: 4,
      storage: createJSONStorage(() => ({
        getItem: armazenamento.ler,
        setItem: armazenamento.gravar,
        removeItem: armazenamento.apagar,
      })),
      // Espaço de trabalho, vidas das tarefas e tema. O resto é da sessão.
      partialize: (s) => ({
        caderno: s.caderno,
        agentes: s.agentes,
        tarefas: s.tarefas.map((t) => ({
          ...t,
          nos: t.nos.map(({ selected: _s, dragging: _d, ...n }) => n),
          ligacoes: t.ligacoes.map(({ selected: _s, ...l }) => l),
        })),
        vidas: s.vidas,
        tema: s.tema,
      }),
      migrate: (salvo, versao) => {
        const dados = (versao < 2 ? migrarV1(salvo) : salvo) as Partial<Loja>;
        // v4 (visual v5): o tema passa a seguir o computador uma vez; o botão do menu troca de novo.
        return (versao < 4 ? { ...dados, tema: "sistema" } : dados) as Loja;
      },
      // Equipe fixa também para o que foi salvo antes dela (nomes livres, cargos repetidos).
      merge: (salvo, atual) => (pareceDados(salvo) ? fixar({ ...atual, ...(salvo as Partial<Loja>) }) : atual),
    },
  ),
);
