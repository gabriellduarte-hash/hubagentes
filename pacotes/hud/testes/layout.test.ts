/**
 * Etapa 28: o novo layout. O que o cabeçalho, o painel da direita, a barra de status e a Agenda
 * calculam: a ordem do plano, quem faz com qual IA, o que espera você, os arquivos e as próximas
 * execuções.
 */
import { chaveDaEtapa, etapaAtual, type Evento } from "@hubagentes/nucleo";
import { beforeEach, describe, expect, it } from "vitest";
import { resumoDoStatus } from "../src/componentes/BarraDeStatus";
import { proximasDaSemana } from "../src/componentes/PaginaAgenda";
import { arquivosDaTarefa, ordemDoFluxo } from "../src/componentes/PainelDaTarefa";
import { catalogo } from "../src/dados/catalogo";
import { membrosDaTarefa, pendenciasDaTarefa } from "../src/estado/equipeDaTarefa";
import { useLoja } from "../src/estado/loja";
import { rotaDoEndereco } from "../src/estado/rota";
import type { Falha, PedidoPermissao } from "../src/motores/conexoes";

const inicial = useLoja.getState();
beforeEach(() => useLoja.setState({ ...inicial, agentes: [], tarefas: [], vidas: {} }, true));

const loja = () => useLoja.getState();
const tarefa = () => loja().tarefas[0]!;
const vida = () => loja().vidas[tarefa().id]!;

function entregarTudo() {
  for (let i = 0; i < 10; i++) {
    const etapa = etapaAtual(vida(), catalogo);
    if (!etapa) return;
    loja().enviar(tarefa().id, "entrega", `Entrega de ${etapa.agente.nome}`);
  }
}

describe("o plano no painel", () => {
  it("põe cada bloco depois dos que ele espera, do material ao resultado", () => {
    loja().carregarExemplo();
    const t = tarefa();
    const ordem = ordemDoFluxo(t);
    expect(ordem).toHaveLength(t.nos.length);
    const posicao = new Map(ordem.map((o, i) => [o.id, i]));
    for (const l of t.ligacoes) expect(posicao.get(l.source)!).toBeLessThan(posicao.get(l.target)!);
    expect(t.nos.find((n) => n.id === ordem[0]!.id)?.data.tipo).toBe("entrada");
    expect(t.nos.find((n) => n.id === ordem.at(-1)!.id)?.data.tipo).toBe("saida");
  });

  it("um ciclo não trava a ordem", () => {
    const nos = [
      { id: "a", position: { x: 0, y: 0 } },
      { id: "b", position: { x: 0, y: 10 } },
    ];
    const ligacoes = [
      { id: "1", source: "a", target: "b" },
      { id: "2", source: "b", target: "a" },
    ];
    const ordem = ordemDoFluxo({ nos, ligacoes } as unknown as Parameters<typeof ordemDoFluxo>[0]);
    expect(ordem.map((o) => o.id)).toEqual(["a", "b"]);
  });
});

describe("quem faz com qual IA (cabeçalho e painel)", () => {
  it("sem nenhuma IA conectada, ninguém tem IA; com a IA da equipe conectada, todos vão com ela", () => {
    loja().carregarExemplo();
    const nomes = [...new Set(tarefa().nos.flatMap((n) => (n.data.tipo === "agente" ? [n.data.agente_id] : [])))];
    let membros = membrosDaTarefa(tarefa(), loja().agentes, loja().caderno, { modo: "hub", conexoes: {} });
    expect(membros.map((m) => m.agente.id)).toEqual(nomes);
    expect(membros.every((m) => m.ia === "sem IA")).toBe(true);

    const caderno = { ...loja().caderno, motor_padrao: { provedor: "gemini" as const, modelo: "gemini-x" } };
    membros = membrosDaTarefa(tarefa(), loja().agentes, caderno, { modo: "hub", conexoes: { gemini: {} } });
    expect(membros.every((m) => m.ia === "Gemini" && m.provedor === "gemini" && !m.permissao)).toBe(true);
    expect(membros[0]!.autonomia).toBe("assistido");
  });

  it("só no navegador, sem IA conectada, a etapa é à mão", () => {
    loja().carregarExemplo();
    const membros = membrosDaTarefa(tarefa(), loja().agentes, loja().caderno, { modo: "navegador", conexoes: {} });
    expect(membros.every((m) => m.ia === "à mão")).toBe(true);
  });
});

describe("o que espera você (cabeçalho, painel e barra de status)", () => {
  it("conta o material, a aprovação, os pedidos de permissão e a troca de IA da tarefa", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    loja().executar(id);
    expect(pendenciasDaTarefa(tarefa(), vida(), {}, {})).toMatchObject({ material: true, total: 1 });

    loja().enviar(id, "entrada", "1) Colégio: 200 cadernos.");
    entregarTudo();
    expect(pendenciasDaTarefa(tarefa(), vida(), {}, {})).toMatchObject({ material: false, aprovacoes: ["revisar"], total: 1 });

    const pedido = { id: "p1", tarefaId: id, noId: "triagem", agente: "Dot", ferramenta: "ler_arquivo", acao: "ler", caminho: "~/x.txt", motivo: "", desde: "" } as PedidoPermissao;
    const troca = { noId: "triagem", tentativa: 1, provedor: "ollama", tipo: "config", mensagem: "…", alternativa: { provedor: "gemini", permissao: "dados", motivo: "" } } as Falha;
    const deOutra = { ...troca, noId: "x" };
    const p = pendenciasDaTarefa(tarefa(), vida(), { [chaveDaEtapa(id, "triagem")]: pedido }, { [chaveDaEtapa(id, "triagem")]: troca, [chaveDaEtapa("outra", "x")]: deOutra });
    expect(p).toMatchObject({ pedidos: [pedido], trocas: [troca], total: 3 });

    const r = resumoDoStatus(loja().tarefas, loja().vidas, loja().agentes, { [chaveDaEtapa(id, "triagem")]: pedido }, {});
    expect(r.esperando).toEqual([{ tarefa: tarefa(), total: 2 }]);
    expect(r.executando).toEqual([]);
  });

  it("a barra conta como executando só a tarefa que anda sem esperar ninguém", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    loja().executar(id);
    loja().enviar(id, "entrada", "1) Colégio: 200 cadernos.");
    let r = resumoDoStatus(loja().tarefas, loja().vidas, loja().agentes, {}, {});
    expect(r.executando.map((t) => t.id)).toEqual([id]);
    // Uma IA falhou sem alternativa: a etapa está parada, não "executando".
    const falha = { noId: "triagem", tentativa: 1, provedor: "groq", tipo: "cota", mensagem: "limite" } as Falha;
    r = resumoDoStatus(loja().tarefas, loja().vidas, loja().agentes, {}, { [chaveDaEtapa(id, "triagem")]: falha });
    expect(r).toMatchObject({ executando: [], paradas: [tarefa()] });
  });
});

describe("os arquivos da tarefa", () => {
  it("junta anexos, arquivos salvos e resultados, os mais novos primeiro e sem repetir", () => {
    const ev = (id: string, tipo: Evento["tipo"], dados: Record<string, unknown>, execucao_id = "r1"): Evento => ({
      id,
      em: `2026-12-07T10:0${id.length}:00Z`,
      tipo,
      autor: "sistema",
      texto: "",
      execucao_id,
      dados,
    });
    const arquivos = arquivosDaTarefa({
      rodadas: [{ id: "r1", numero: 3, gatilho: "manual", iniciada_em: "2026-12-07T10:00:00Z", estado: "concluida" }],
      eventos: [
        ev("a", "entrada", { anexos: [{ nome: "pedido.pdf" }] }),
        ev("bb", "ferramenta", { ok: true, arquivo: "/saidas/rascunho.docx" }),
        ev("ccc", "ferramenta", { ok: false, arquivo: "/saidas/falhou.docx" }),
        ev("dddd", "concluida", { arquivos: ["/saidas/final.xlsx", "/saidas/final.xlsx"] }),
      ],
    });
    expect(arquivos).toEqual([
      { caminho: "/saidas/final.xlsx", tipo: "resultado", execucao: 3, em: expect.any(String) },
      { caminho: "/saidas/rascunho.docx", tipo: "salvo", execucao: 3, em: expect.any(String) },
      { caminho: "pedido.pdf", tipo: "anexo", execucao: 3, em: expect.any(String) },
    ]);
  });
});

describe("o exemplo não desconecta a equipe", () => {
  it("num espaço sem empresa, o caderno do exemplo entra, mas a IA da equipe e a política ficam", () => {
    const motor = { provedor: "ollama" as const, modelo: "qwen3:4b" };
    useLoja.setState({ caderno: { ...loja().caderno, empresa: "", motor_padrao: motor, politica: { conversa_execucoes: 3 } as never } });
    loja().carregarExemplo();
    expect(loja().caderno.empresa).not.toBe("");
    expect(loja().caderno.motor_padrao).toEqual(motor);
    expect(loja().caderno.politica).toMatchObject({ conversa_execucoes: 3 });
  });
});

describe("a Agenda", () => {
  it("lista as execuções dos próximos 7 dias, em ordem, sem as tarefas pausadas ou manuais", () => {
    loja().carregarExemplo();
    const base = tarefa();
    const agora = new Date(2026, 11, 7, 9, 0);
    const todoDia = { ...base, id: "todo-dia", ativa: true, agendamento: { tipo: "semanal" as const, dias: ["seg", "ter", "qua", "qui", "sex", "sab", "dom"] as const, hora: "08:00" } };
    const pausada = { ...todoDia, id: "pausada", ativa: false };
    const manual = { ...base, id: "manual", agendamento: { tipo: "manual" as const } };
    const lista = proximasDaSemana([todoDia, pausada, manual] as unknown as Parameters<typeof proximasDaSemana>[0], agora);
    expect(lista).toHaveLength(7);
    expect(lista.every((p) => p.tarefa.id === "todo-dia")).toBe(true);
    expect(lista[0]!.quando).toEqual(new Date(2026, 11, 8, 8, 0));
    expect(lista.at(-1)!.quando).toEqual(new Date(2026, 11, 14, 8, 0));
  });

  it("tem endereço próprio", () => {
    expect(rotaDoEndereco("#/agenda")).toEqual({ pagina: "agenda" });
  });
});
