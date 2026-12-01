import { etapaAtual } from "@hubagentes/nucleo";
import { beforeEach, describe, expect, it } from "vitest";
import { catalogo } from "../src/dados/catalogo";
import { blocoAberto, type BlocoExecucao, duracao, fraseDoMomento, montarConversa } from "../src/estado/atividade";
import { useLoja } from "../src/estado/loja";

const inicial = useLoja.getState();
beforeEach(() => useLoja.setState({ ...inicial, agentes: [], tarefas: [], vidas: {} }, true));

const loja = () => useLoja.getState();
const tarefa = () => loja().tarefas[0]!;
const vida = () => loja().vidas[tarefa().id]!;
const blocos = (): BlocoExecucao[] =>
  montarConversa(vida(), tarefa(), loja().agentes).flatMap((i) => (i.tipo === "execucao" ? [i.bloco] : []));
/** A linha pelo nome ("E-mails do dia") ou pelo id do bloco ("triagem": o Dot faz dois blocos). */
const linha = (b: BlocoExecucao, nome: string) => b.atividades.find((a) => a.noId === nome || a.nome === nome)!;

/** Entrega cada etapa de agente até a execução parar (aprovação ou fim). */
function entregarTudo() {
  for (let i = 0; i < 10; i++) {
    const etapa = etapaAtual(vida(), catalogo);
    if (!etapa) return;
    loja().enviar(tarefa().id, "entrega", `Entrega de ${etapa.agente.nome}`);
  }
}

describe("conversa como chat de IA: um bloco por execução", () => {
  it("antes do material: o plano inteiro aparece, esperando o material", () => {
    loja().carregarExemplo();
    loja().executar(tarefa().id);
    const [b] = blocos();
    expect(b).toMatchObject({ estado: "coletando", aberta: true, feitas: 0, total: tarefa().nos.length });
    expect(b!.atividades[0]).toMatchObject({ tipo: "entrada", nome: "E-mails do dia", status: "esperando_voce" });
    expect(fraseDoMomento(b!)).toBe("Esperando o material: E-mails do dia");
    // O evento da tarefa criada continua fora do bloco, antes dele.
    expect(montarConversa(vida(), tarefa(), loja().agentes)[0]).toMatchObject({ tipo: "evento" });
  });

  it("com o material, o agente trabalha; na aprovação, espera você; no fim, tudo feito", () => {
    loja().carregarExemplo();
    loja().executar(tarefa().id);
    loja().enviar(tarefa().id, "entrada", "1) Colégio: 200 cadernos.");
    let [b] = blocos();
    expect(b!.estado).toBe("em_andamento");
    expect(linha(b!, "E-mails do dia")).toMatchObject({ status: "feito", eventos: [{ tipo: "pedido_entrada" }, { tipo: "entrada" }] });
    expect(linha(b!, "triagem")).toMatchObject({ tipo: "agente", nome: "Dot", cargoId: "assistente-geral", status: "trabalhando" });
    expect(fraseDoMomento(b!)).toContain("Dot");

    entregarTudo();
    [b] = blocos();
    expect(b!.estado).toBe("aguardando_voce");
    expect(linha(b!, "Revisar respostas").status).toBe("esperando_voce");
    expect(linha(b!, "triagem")).toMatchObject({ status: "feito" });
    expect(fraseDoMomento(b!)).toBe("Esperando sua aprovação: Revisar respostas");
    expect(blocoAberto(vida(), tarefa(), loja().agentes)?.feitas).toBe(b!.feitas);

    loja().aprovar(tarefa().id, "revisar");
    entregarTudo();
    [b] = blocos();
    expect(b).toMatchObject({ estado: "concluida", aberta: false });
    expect(b!.concluida?.tipo).toBe("concluida");
    expect(b!.atividades.every((a) => a.status === "feito")).toBe(true);
    expect(b!.feitas).toBe(b!.total);
    expect(b!.atividades.filter((a) => a.tipo === "saida").map((a) => a.nome).sort()).toEqual(["Rascunhos aprovados", "Resumo financeiro"]);
    expect(blocoAberto(vida(), tarefa(), loja().agentes)).toBeUndefined();
  });

  it("pedir ajuste volta o agente ao trabalho, na tentativa 2", () => {
    loja().carregarExemplo();
    loja().executar(tarefa().id);
    loja().enviar(tarefa().id, "entrada", "e-mails");
    entregarTudo();
    loja().enviar(tarefa().id, "ajuste", "Cite o prazo de 2 dias úteis.", "revisar");
    const [b] = blocos();
    expect(linha(b!, "Revisar respostas")).toMatchObject({ status: "pendente", ajuste: "Cite o prazo de 2 dias úteis." });
    expect(linha(b!, "respostas")).toMatchObject({ status: "trabalhando", tentativa: 2 });
  });

  it("cancelar interrompe o que estava esperando; a execução seguinte vira outro bloco", () => {
    loja().carregarExemplo();
    loja().executar(tarefa().id);
    loja().cancelarExecucao(tarefa().id);
    loja().executar(tarefa().id);
    const [primeira, segunda] = blocos();
    expect(primeira).toMatchObject({ numero: 1, estado: "cancelada", aberta: false });
    expect(primeira!.atividades.map((a) => a.status)).toEqual(["interrompido"]);
    expect(segunda).toMatchObject({ numero: 2, estado: "coletando", aberta: true });
  });

  it("duração legível", () => {
    const t = "2026-11-24T10:00:00.000Z";
    expect(duracao(t, "2026-11-24T10:00:42.000Z")).toBe("42s");
    expect(duracao(t, "2026-11-24T10:03:10.000Z")).toBe("3 min");
    expect(duracao(t, "2026-11-24T11:05:00.000Z")).toBe("1 h 05 min");
  });
});

describe("D53: a etapa como num chat de IA (o que faz, não a instrução)", () => {
  it("resume a instrução numa linha, sem as regras internas da revisão e do envio", async () => {
    const { resumoDaEtapa } = await import("../src/estado/atividade");
    const { tarefaDaEtapa } = await import("@hubagentes/nucleo");
    expect(resumoDaEtapa("Pesquisar 5 referências de posts de Natal")).toBe("Pesquisar 5 referências de posts de Natal");
    const revisao = tarefaDaEtapa({ tipo: "revisar", descricao: "Revisar o resultado antes de ele sair do hub", para: [], anexar: [] });
    expect(resumoDaEtapa(revisao)).toBe("Revisar o resultado antes de ele sair do hub");
    const envio = tarefaDaEtapa({ tipo: "enviar_email", descricao: "Enviar os posts por e-mail", para: ["a@b.com"], anexar: [] });
    expect(resumoDaEtapa(envio)).toBe("Enviar os posts por e-mail");
    expect(resumoDaEtapa("Montar o relatório\n\nPedido: faça o relatório de vendas de março")).toBe("Montar o relatório");
    expect(resumoDaEtapa("x".repeat(200))).toHaveLength(108);
    expect(resumoDaEtapa("  ")).toBeUndefined();
  });

  it("diz o que o agente faz agora: pensando, pesquisando, salvando, escrevendo", async () => {
    const { fazendoAgora } = await import("../src/motores/conexoes");
    expect(fazendoAgora({ fase: "pensando" })).toBe("Pensando");
    expect(fazendoAgora({ fase: "pensando", vez: 2 })).toBe("Tentando de novo");
    expect(fazendoAgora({ fase: "ferramenta", ferramenta: "buscar_web", alvo: "posts de natal" })).toBe('Pesquisando na web: "posts de natal"');
    expect(fazendoAgora({ fase: "ferramenta", ferramenta: "salvar_arquivo", alvo: "C:\\Users\\g\\Saídas\\posts.pdf" })).toBe("Salvando posts.pdf");
    expect(fazendoAgora({ fase: "ferramenta", ferramenta: "enviar_email", alvo: "a@b.com" })).toBe("Preparando o e-mail para a@b.com");
    expect(fazendoAgora({ fase: "pensando", parcial: "Aqui estão" })).toBe("Escrevendo");
    expect(fazendoAgora({ fase: "permissao" })).toBe("Esperando a sua permissão");
  });
});

describe("D53: no pedido avulso, a etapa diz o pedido", () => {
  it("troca a instrução genérica pelo que a pessoa pediu", async () => {
    const { resumoDaEtapa } = await import("../src/estado/atividade");
    const { INSTRUCAO_AVULSA } = await import("@hubagentes/nucleo");
    expect(resumoDaEtapa(INSTRUCAO_AVULSA, "Crie 3 posts de Natal com referências e envie para a@b.com")).toBe("Crie 3 posts de Natal com referências");
    expect(resumoDaEtapa(INSTRUCAO_AVULSA)).toBeUndefined();
    expect(resumoDaEtapa("Montar a planilha", "Outro pedido")).toBe("Montar a planilha");
  });
});
