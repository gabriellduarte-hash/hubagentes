/**
 * Etapa 46 (D106): a conversa. A pessoa pergunta, discute ou pensa junto, e a IA responde sem
 * fazer trabalho: nada de plano, execução, cópia das pastas ou ferramentas.
 *
 * - **Quem responde:** a IA da etapa que está rodando na tarefa; senão, a da tarefa; senão, a
 *   principal; senão, a primeira conectada. Com o Codex, o Claude Code e o Antigravity também,
 *   só que sem nada que mude algo:
 *   - o Codex roda em leitura (sandbox read-only, tudo pergunta) e o hub nega todo pedido;
 *   - o Claude Code roda sem as ferramentas dele (`--tools ""`) e sem as do hub;
 *   - o agy já roda com os comandos negados, e sem as ferramentas do hub.
 *   Os três trabalham numa pasta vazia do hub, não nas pastas da pessoa.
 * - **Onde fica:** na tarefa, como eventos "pergunta" e "resposta" na conversa dela; no início,
 *   numa conversa guardada no hub (tabela `conversas`); na página de um projeto, também numa
 *   conversa guardada, com o contexto do projeto (Etapa 48).
 * - **Ao vivo:** o texto chegando fica em `estado()` (como o trabalho de uma etapa), por chave: o
 *   id da tarefa, ou "conversa:<id>".
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  type Buscar,
  type Catalogo,
  type ContextoVida,
  type ConversaSolta,
  contextoDaTarefa,
  ErroHub,
  ErroMotor,
  type EventoDoMotor,
  LIMITES_DA_CONVERSA,
  type MensagemDaConversa,
  type MensagemGuardada,
  mensagensDaTarefa,
  type ModeloIa,
  arquivosDaPergunta,
  pedidoDaConversa,
  type Provedor,
  registrarNaConversa,
  sugestaoDeTarefa,
  type Tarefa,
  tituloDaConversa,
  viaDoMotor,
  vidaNova,
} from "@hubagentes/nucleo";
import type { Armazem } from "./armazem";
import type { MotorDeExecucao } from "./motores";

/** A resposta chegando (o que o HUD mostra enquanto a IA escreve). */
export interface RespostaIa {
  /** O id da tarefa, ou "conversa:<id>". */
  chave: string;
  /** A pergunta que está sendo respondida. */
  pergunta: string;
  provedor: Provedor;
  modelo: string;
  /** "Codex · gpt-5". */
  via: string;
  inicio: string;
  parcial?: string | undefined;
}

/** A IA que vai responder, pronta para rodar. */
export interface IaDaConversa {
  provedor: Provedor;
  modelo: string;
  chave: string;
  motor: MotorDeExecucao;
}

export interface OpcoesConversas {
  armazem: Armazem;
  catalogo: Catalogo;
  agora: () => Date;
  novoId: () => string;
  avisar: () => void;
  /** A IA da conversa (na tarefa, a dela). Sem nenhuma conectada, undefined. */
  iaDaConversa(tarefa?: Tarefa): IaDaConversa | undefined;
  modelosDe(provedor: Provedor): Promise<ModeloIa[]>;
  /** O fetch do hub (as IAs de chat): os testes trocam por uma IA de mentira. */
  buscar?: Buscar | undefined;
  /** O que está acontecendo na tarefa agora ("Rodando a etapa Escrever o post no Codex"). */
  agoraNaTarefa(tarefaId: string): string | undefined;
  /** Etapa 48: o contexto de um projeto (a pasta de conhecimento e as tarefas). Sem ele, undefined. */
  contextoDoProjeto?(projetoId: string): string | undefined;
  /** Vai para a tabela de uso, como o consumo de uma etapa. */
  registrarUso?(uso: { chave: string; provedor: Provedor; modelo: string; entrada: number; saida: number; ms: number; ok: boolean }): void;
}

export interface PerguntaNaConversa {
  /** Na tarefa: a pergunta entra na conversa dela. */
  tarefaId?: string | undefined;
  /** No início: continua esta conversa (sem ela, começa uma). */
  conversaId?: string | undefined;
  /**
   * Etapa 48: a conversa começa na página deste projeto e recebe o contexto dele. Numa conversa
   * que já existe, vale o projeto dela.
   */
  projetoId?: string | undefined;
  /** O que a pessoa escreveu (o que fica guardado). */
  mensagem: string;
  /** O que vai para a IA, quando há arquivos: a mensagem com o texto deles. */
  material?: string | undefined;
  /** Os nomes dos arquivos anexados (ficam junto da pergunta). */
  anexos?: readonly string[] | undefined;
  /**
   * Etapa 48: os arquivos (o texto lido e o original guardado no hub), que ficam com a pergunta
   * para o "Fazer como tarefa" levar. Com eles, os nomes saem daqui.
   */
  arquivos?: unknown;
}

export interface Conversas {
  estado(): Record<string, RespostaIa>;
  /** Grava a pergunta e começa a resposta. Lança se a IA ainda responde a anterior ou não há IA. */
  perguntar(p: PerguntaNaConversa): { chave: string; conversaId?: string | undefined; perguntaId: string };
  /** Para a resposta que está chegando. false: não havia. */
  parar(chave: string): boolean;
  /** Os testes esperam as respostas terminarem. */
  terminar(): Promise<void>;
  fechar(): void;
}

const LIMITE_DA_MENSAGEM = 20_000;
const ESPACO_ENTRE_AVISOS = 150;

export function criarConversas(op: OpcoesConversas): Conversas {
  const ao_vivo = new Map<string, RespostaIa & { controle: AbortController; feito: Promise<void> }>();
  /** A pasta vazia onde o Codex, o Claude Code e o agy respondem (longe das pastas da pessoa). */
  const pasta = () => {
    const p = join(op.armazem.pasta, "conversa");
    mkdirSync(p, { recursive: true });
    return p;
  };

  function contextoVida(tarefa: Tarefa, caderno: ContextoVida["caderno"]): ContextoVida {
    return { agora: op.agora(), novoId: op.novoId, catalogo: op.catalogo, tarefa, caderno };
  }

  /** Grava a pergunta (na tarefa ou na conversa do início) e devolve o que a IA precisa ler. */
  function gravarPergunta(p: PerguntaNaConversa): { chave: string; conversaId?: string; perguntaId: string; tarefa?: Tarefa; contexto?: string; antes: MensagemDaConversa[] } {
    const arquivos = arquivosDaPergunta(p.arquivos);
    const nomes = arquivos.length ? arquivos.map((a) => a.nome) : [...(p.anexos ?? [])];
    const dados = nomes.length ? { anexos: nomes, ...(arquivos.length ? { arquivos } : {}) } : undefined;
    if (p.tarefaId) {
      const id = p.tarefaId;
      return op.armazem.transacao((atual) => {
        const tarefa = atual.espaco.tarefas.find((t) => t.id === id);
        if (!tarefa) throw new ErroHub("Essa tarefa não existe mais.");
        const vida = atual.vidas[id] ?? vidaNova();
        const antes = mensagensDaTarefa(vida);
        const contexto = contextoDaTarefa(tarefa, vida, op.agoraNaTarefa(id));
        const nova = registrarNaConversa(vida, contextoVida(tarefa, atual.espaco.caderno), "pergunta", p.mensagem, dados);
        return { vidas: { [id]: nova }, resultado: { chave: id, perguntaId: nova.eventos.at(-1)!.id, tarefa, contexto, antes } };
      });
    }
    const agora = op.agora().toISOString();
    const existente = p.conversaId ? op.armazem.lerConversa(p.conversaId) : undefined;
    if (p.conversaId && !existente) throw new ErroHub("Essa conversa não existe mais.");
    const projeto = existente ? existente.projeto : p.projetoId;
    const contexto = projeto ? op.contextoDoProjeto?.(projeto) : undefined;
    if (projeto && contexto === undefined) throw new ErroHub("Esse projeto não existe mais.");
    const conversa: ConversaSolta = existente ?? {
      id: op.novoId(),
      titulo: tituloDaConversa(p.mensagem),
      criada_em: agora,
      atualizada_em: agora,
      ...(projeto ? { projeto } : {}),
      mensagens: [],
    };
    const antes = conversa.mensagens.filter((m) => !m.erro).map((m) => ({ autor: m.autor, texto: m.texto }));
    const pergunta: MensagemGuardada = { id: op.novoId(), em: agora, autor: "voce", texto: p.mensagem, ...(dados ?? {}) };
    op.armazem.gravarConversa({ ...conversa, atualizada_em: agora, mensagens: [...conversa.mensagens, pergunta] });
    return { chave: `conversa:${conversa.id}`, conversaId: conversa.id, perguntaId: pergunta.id, ...(contexto ? { contexto } : {}), antes };
  }

  /** Grava a resposta (ou o porquê de não ter vindo) onde a pergunta está. */
  function gravarResposta(chave: string, perguntaId: string, texto: string, dados: { via: string; provedor: Provedor; modelo: string; tarefa?: string | undefined; erro?: string | undefined }) {
    if (!chave.startsWith("conversa:")) {
      op.armazem.transacao((atual) => {
        const tarefa = atual.espaco.tarefas.find((t) => t.id === chave);
        const vida = atual.vidas[chave];
        if (!tarefa || !vida) return { resultado: undefined };
        const extra = { pergunta: perguntaId, via: dados.via, provedor: dados.provedor, modelo: dados.modelo, ...(dados.tarefa ? { tarefa: dados.tarefa } : {}), ...(dados.erro ? { erro: dados.erro } : {}) };
        return { vidas: { [chave]: registrarNaConversa(vida, contextoVida(tarefa, atual.espaco.caderno), "resposta", texto, extra) }, resultado: undefined };
      });
      return;
    }
    const conversa = op.armazem.lerConversa(chave.slice("conversa:".length));
    if (!conversa) return;
    const agora = op.agora().toISOString();
    const resposta: MensagemGuardada = { id: op.novoId(), em: agora, autor: "ia", texto, via: dados.via, ...(dados.tarefa ? { tarefa: dados.tarefa } : {}), ...(dados.erro ? { erro: dados.erro } : {}) };
    op.armazem.gravarConversa({ ...conversa, atualizada_em: agora, mensagens: [...conversa.mensagens, resposta] });
  }

  async function responder(vivo: RespostaIa & { controle: AbortController }, ia: IaDaConversa, instrucoes: string, pedido: string) {
    const inicio = Date.now();
    let ultimoAviso = 0;
    const aoEvento = (ev: EventoDoMotor) => {
      if (ev.tipo !== "texto") return;
      vivo.parcial = `${vivo.parcial ?? ""}${ev.pedaco}`.slice(-8_000);
      if (Date.now() - ultimoAviso <= ESPACO_ENTRE_AVISOS) return;
      ultimoAviso = Date.now();
      op.avisar();
    };
    let modelo = ia.modelo;
    try {
      // As IAs de chat precisam de um modelo: sem escolha, o recomendado dela.
      if (!modelo && !ia.motor.capacidades.lacoProprio) {
        modelo = (await op.modelosDe(ia.provedor).catch(() => []))[0]?.id ?? "";
        vivo.modelo = modelo;
      }
      const r = await ia.motor.rodar({
        provedor: ia.provedor,
        chave: ia.chave,
        modelo,
        instrucoes,
        pedido,
        // Sem ferramentas: nada muda (D106).
        ferramentas: [],
        executar: async () => "Nesta conversa não há ferramentas.",
        sinal: vivo.controle.signal,
        aoEvento,
        cwd: pasta(),
        cautela: { aprovacao: "untrusted", sandbox: "read-only" },
        perguntar: async () => false,
        voltas: 1,
        ...(op.buscar ? { buscar: op.buscar } : {}),
      });
      const { texto, pedido: sugerido } = sugestaoDeTarefa(r.texto.trim());
      gravarResposta(vivo.chave, vivo.pergunta, texto || "(a IA não escreveu nada)", { via: viaDoMotor(ia.provedor, r.modelo || modelo), provedor: ia.provedor, modelo: r.modelo || modelo, tarefa: sugerido });
      op.registrarUso?.({ chave: vivo.chave, provedor: ia.provedor, modelo: r.modelo || modelo, entrada: r.tokens.entrada, saida: r.tokens.saida, ms: Date.now() - inicio, ok: true });
    } catch (erro) {
      const parou = vivo.controle.signal.aborted;
      const motivo = parou ? "Você parou a resposta." : `Não deu para responder: ${erro instanceof Error ? erro.message : String(erro)}`;
      const parcial = vivo.parcial?.trim();
      gravarResposta(vivo.chave, vivo.pergunta, parou && parcial ? parcial : motivo, { via: viaDoMotor(ia.provedor, modelo), provedor: ia.provedor, modelo, erro: parou ? "parada" : motivo });
      if (!parou) op.registrarUso?.({ chave: vivo.chave, provedor: ia.provedor, modelo, entrada: 0, saida: 0, ms: Date.now() - inicio, ok: false });
    } finally {
      ao_vivo.delete(vivo.chave);
      op.avisar();
    }
  }

  return {
    estado() {
      return Object.fromEntries([...ao_vivo].map(([chave, { controle: _c, feito: _f, ...resto }]) => [chave, resto]));
    },

    perguntar(p) {
      const mensagem = p.mensagem.trim();
      if (!mensagem) throw new ErroHub("Escreva a mensagem antes de enviar.");
      if (mensagem.length > LIMITE_DA_MENSAGEM) throw new ErroHub(`A mensagem passa de ${LIMITE_DA_MENSAGEM.toLocaleString("pt-BR")} caracteres: anexe como arquivo ou faça como tarefa.`);
      const chaveAntes = p.tarefaId ?? (p.conversaId ? `conversa:${p.conversaId}` : undefined);
      if (chaveAntes && ao_vivo.has(chaveAntes)) throw new ErroHub("A IA ainda está respondendo a mensagem anterior. Espere ou pare a resposta.");
      const tarefa = p.tarefaId ? op.armazem.retrato().espaco.tarefas.find((t) => t.id === p.tarefaId) : undefined;
      if (p.tarefaId && !tarefa) throw new ErroHub("Essa tarefa não existe mais.");
      const ia = op.iaDaConversa(tarefa);
      if (!ia) throw new ErroMotor("config", "Nenhuma IA conectada para conversar. Conecte uma na página IAs.");
      const gravada = gravarPergunta({ ...p, mensagem });
      const material = p.material?.trim() && p.material.trim() !== mensagem ? p.material.trim() : mensagem;
      const { instrucoes, pedido } = pedidoDaConversa({ mensagem: material.slice(0, LIMITE_DA_MENSAGEM * 2), contexto: gravada.contexto, antes: gravada.antes.slice(-LIMITES_DA_CONVERSA.mensagens) });
      const controle = new AbortController();
      const vivo = {
        chave: gravada.chave,
        pergunta: gravada.perguntaId,
        provedor: ia.provedor,
        modelo: ia.modelo,
        via: viaDoMotor(ia.provedor, ia.modelo),
        inicio: op.agora().toISOString(),
        parcial: undefined as string | undefined,
        controle,
        feito: Promise.resolve(),
      };
      ao_vivo.set(vivo.chave, vivo);
      vivo.feito = responder(vivo, ia, instrucoes, pedido);
      op.avisar();
      return { chave: gravada.chave, ...(gravada.conversaId ? { conversaId: gravada.conversaId } : {}), perguntaId: gravada.perguntaId };
    },

    parar(chave) {
      const vivo = ao_vivo.get(chave);
      if (!vivo) return false;
      vivo.controle.abort(new Error("parada"));
      return true;
    },

    async terminar() {
      await Promise.all([...ao_vivo.values()].map((v) => v.feito));
    },

    fechar() {
      for (const v of ao_vivo.values()) v.controle.abort(new Error("hub fechando"));
    },
  };
}
