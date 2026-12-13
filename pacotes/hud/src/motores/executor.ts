/**
 * O executor do navegador (D11): só trabalha quando o painel está SEM o hub. Com o hub, quem
 * faz as etapas é ele (servidor/src/ia.ts), mesmo com o painel fechado (D25).
 *
 * Quando a vez numa execução aberta é de um agente com IA (a dele ou a da equipe), e essa IA
 * está conectada neste navegador, o painel faz a etapa sozinho e entrega.
 *
 * - Material de entrada e aprovações continuam com a pessoa.
 * - Agente sem motor, ou motor não conectado aqui: a etapa espera a IA conectada (MCP) ou o
 *   modo manual, como antes.
 * - Se o motor falhar (cota, chave, rede), a etapa para e espera a pessoa decidir; a execução
 *   não quebra (D11).
 * - Antes de entregar, confere se a etapa ainda é a mesma: se alguém entregou ou cancelou no
 *   meio, a resposta do motor é descartada.
 */
import { chaveDaEtapa, ErroMotor, etapaAtual, gerarTexto, motorEfetivo, viaDoMotor } from "@hubagentes/nucleo";
import { catalogo } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { useMotores } from "./conexoes";

export interface DependenciasExecutor {
  gerar: typeof gerarTexto;
}

/**
 * Olha todas as tarefas e começa o que for possível. Idempotente: chamar de novo não repete
 * trabalho em curso nem insiste numa etapa que falhou. Devolve as promessas iniciadas.
 */
export function rodarMotores(deps: DependenciasExecutor = { gerar: gerarTexto }): Promise<void>[] {
  const loja = useLoja.getState();
  const motores = useMotores.getState();
  const promessas: Promise<void>[] = [];
  if (motores.modo === "hub") return promessas; // o hub faz

  // Trabalho de tarefa que não tem mais etapa (cancelada, concluída): para.
  for (const [chave, t] of Object.entries(motores.trabalhos)) {
    const tarefaId = chave.slice(0, chave.lastIndexOf("::"));
    const etapa = etapaAtual(loja.vidas[tarefaId] ?? { eventos: [], rodadas: [] }, catalogo);
    if (etapa?.no_id !== t.noId || etapa.tentativa !== t.tentativa) t.controle?.abort();
  }

  for (const tarefa of loja.tarefas) {
    const vida = loja.vidas[tarefa.id];
    if (!vida?.execucao) continue;
    const etapa = etapaAtual(vida, catalogo);
    if (!etapa) continue;
    // D82: a IA da parte (escolhida no fluxo), ou a principal.
    const no = vida.execucao.planta.fluxo.nos.find((n) => n.id === etapa.no_id);
    const motor = motorEfetivo(no?.tipo === "parte" ? no : undefined, loja.caderno);
    if (!motor) continue;
    const chave = motores.conexoes[motor.provedor]?.chave;
    if (chave === undefined) continue; // a linha da atividade avisa que a IA não está conectada aqui
    const chaveEtapa = chaveDaEtapa(tarefa.id, etapa.no_id);
    const emCurso = motores.trabalhos[chaveEtapa];
    if (emCurso && !emCurso.controle?.signal.aborted && emCurso.noId === etapa.no_id && emCurso.tentativa === etapa.tentativa) continue;
    const falha = motores.falhas[chaveEtapa];
    if (falha && falha.noId === etapa.no_id && falha.tentativa === etapa.tentativa) continue;

    const controle = new AbortController();
    useMotores.getState().iniciar(chaveEtapa, {
      noId: etapa.no_id,
      tentativa: etapa.tentativa,
      provedor: motor.provedor,
      modelo: motor.modelo,
      inicio: new Date().toISOString(),
      controle,
    });
    promessas.push(
      deps
        .gerar(motor.provedor, chave, motor.modelo, etapa.instrucoes.texto, etapa.pedido.texto, { sinal: controle.signal })
        .then(({ texto, modelo }) => {
          if (controle.signal.aborted) return;
          const agora = etapaAtual(useLoja.getState().vidas[tarefa.id] ?? { eventos: [], rodadas: [] }, catalogo);
          if (agora?.no_id !== etapa.no_id || agora.tentativa !== etapa.tentativa) return;
          useLoja.getState().enviar(tarefa.id, "entrega", texto, undefined, { via: viaDoMotor(motor.provedor, modelo) });
        })
        .catch((erro: unknown) => {
          if (controle.signal.aborted) return;
          useMotores.getState().falhar(chaveEtapa, {
            noId: etapa.no_id,
            tentativa: etapa.tentativa,
            provedor: motor.provedor,
            modelo: motor.modelo,
            tipo: erro instanceof ErroMotor ? erro.tipo : "resposta",
            mensagem: erro instanceof Error ? erro.message : String(erro),
            ajuda: erro instanceof ErroMotor ? erro.ajuda : undefined,
          });
        })
        .finally(() => useMotores.getState().terminar(chaveEtapa, controle)),
    );
  }
  return promessas;
}

/** Liga o executor: roda agora e de novo a cada mudança nas tarefas ou nas conexões. */
export function ligarExecutor(): () => void {
  let agendado = false;
  // Junta várias mudanças seguidas numa rodada só (e evita rodar no meio de um set).
  const rodar = () => {
    if (agendado) return;
    agendado = true;
    queueMicrotask(() => {
      agendado = false;
      rodarMotores();
    });
  };
  rodar();
  const a = useLoja.subscribe(rodar);
  const b = useMotores.subscribe(rodar);
  return () => {
    a();
    b();
  };
}
