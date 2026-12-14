import { beforeEach, describe, expect, it } from "vitest";
import { materialCom } from "../src/arquivos/ler";
import { sugerirReceita } from "../src/componentes/PedidoRapido";
import { distribuir, roteiroSimples } from "@hubagentes/nucleo";
import { catalogo } from "../src/dados/catalogo";
import { useLoja } from "../src/estado/loja";

const inicial = useLoja.getState();
beforeEach(() => useLoja.setState({ ...inicial, tarefas: [], vidas: {}, rascunhos: {} }, true));
const loja = () => useLoja.getState();

describe("pedido direto (D17)", () => {
  it("cria a tarefa de pedidos da receita na primeira vez, já começa com o material e abre a conversa", () => {
    const id = loja().pedirDireto({ receita: "revisor-qualidade", material: "Revise: o cliente pagam ontem." })!;
    const tarefa = loja().tarefas.find((t) => t.id === id)!;
    expect(tarefa).toMatchObject({ nome: "Pedido", modelo: "pedidos-revisor-qualidade", agendamento: { tipo: "manual" } });
    expect(loja().rota).toEqual({ pagina: "tarefa", id, aba: "conversa" });
    const vida = loja().vidas[id]!;
    expect(vida.execucao).toBeDefined(); // começou de verdade: nada travou nas perguntas sem resposta
    expect(vida.eventos.find((e) => e.tipo === "entrada")?.texto).toBe("Revise: o cliente pagam ontem.");
    expect(vida.eventos.find((e) => e.tipo === "etapa")).toMatchObject({ autor: "revisor-qualidade" });
  });

  it("o segundo pedido reaproveita a tarefa (vira outra execução na mesma conversa)", () => {
    const a = loja().pedirDireto({ receita: "revisor-qualidade", material: "Primeiro texto." })!;
    loja().cancelarExecucao(a);
    const b = loja().pedirDireto({ receita: "revisor-qualidade", material: "Segundo texto." })!;
    expect(b).toBe(a);
    expect(loja().tarefas.filter((t) => t.modelo === "pedidos-revisor-qualidade")).toHaveLength(1);
    expect(loja().vidas[a]!.rodadas.map((r) => r.numero)).toEqual([1, 2]);
  });

  it("'mandar por e-mail' fica no bloco de saída; desmarcar limpa", () => {
    const id = loja().pedirDireto({ receita: "revisor-qualidade", material: "x", enviarPara: "eu@exemplo.com" })!;
    const saida = () => loja().tarefas.find((t) => t.id === id)!.nos.find((n) => n.data.tipo === "saida")!.data;
    expect(saida()).toMatchObject({ formato: "documento", enviar_para: "eu@exemplo.com" });
    loja().cancelarExecucao(id);
    loja().pedirDireto({ receita: "revisor-qualidade", material: "y", enviarPara: "" });
    expect(saida()).toMatchObject({ enviar_para: "" });
  });

  it("com uma execução em andamento, não abre outra por cima", () => {
    const id = loja().pedirDireto({ receita: "revisor-qualidade", material: "a" })!;
    expect(loja().comecarCom(id, "b")).toBe(false);
    expect(loja().vidas[id]!.rodadas).toHaveLength(1);
  });
});

describe("o hub sugere a receita pelo pedido", () => {
  it.each([
    ["Revise este contrato, tem erros de português", "revisor-qualidade"],
    ["Monte a planilha das contas a pagar e os boletos", "analista-dados"],
    ["Escreva 3 posts para o Instagram", "criador-conteudo"],
    ["Compare fornecedores de papel A4", "pesquisador"],
    ["Responda a reclamação do cliente", "assistente-geral"],
    ["Faça a ata da reunião de ontem", "assistente-geral"],
    ["Corrija o bug na função de login do código", "desenvolvedor"],
    ["O sistema parou de funcionar e o log mostra erro 500", "investigador-tecnico"],
    ["Monte um plano com cronograma e riscos do projeto", "estrategista"],
    // Sem pista: o assistente geral.
    ["Bom dia!", "assistente-geral"],
    ["", undefined],
  ])("%s", (texto, receita) => {
    expect(sugerirReceita(texto)).toBe(receita);
  });
});

describe("material com arquivos", () => {
  it("o pedido e cada arquivo, com o nome", () => {
    expect(materialCom("  Revise.  ", [{ nome: "contrato.docx", texto: "Cláusula 1" }, { nome: "vazio.txt", texto: "  " }])).toBe(
      "Revise.\n\n### Arquivo anexado: contrato.docx\n\nCláusula 1",
    );
  });
});

describe("roteiro com várias partes no painel (D38)", () => {
  const pedido = "Pesquise o preço do papel A4, compare na planilha e envie para compras@papelaria.com";
  const roteiro = distribuir(
    {
      ...roteiroSimples(pedido),
      etapas: [
        { tipo: "fazer", descricao: "Pesquisar o preço do papel A4", para: [], anexar: [], receita: "pesquisador", depende_de: [] },
        { tipo: "fazer", descricao: "Comparar na planilha", para: [], anexar: [], receita: "analista-dados", depende_de: [1] },
        { tipo: "enviar_email", descricao: "Enviar a comparação", para: ["compras@papelaria.com"], anexar: [], depende_de: [2] },
      ],
    },
    { catalogo },
  );

  it("vira uma tarefa com pesquisa, planilha, revisão e envio, e já começa com o roteiro", () => {
    const id = useLoja.getState().criarDoRoteiro({ roteiro, material: pedido, comecar: true });
    const s = useLoja.getState();
    const tarefa = s.tarefas.find((t) => t.id === id)!;
    expect(tarefa).toMatchObject({ nome: roteiro.titulo, modelo: "roteiro-equipe" });
    const receitas = tarefa.nos.flatMap((n) => (n.data.tipo === "parte" ? [n.data.receita] : []));
    expect(receitas).toEqual(["pesquisador", "analista-dados", "revisor-qualidade", "assistente-geral"]);
    // O resultado sai no formato do trabalho final (a planilha dos dados).
    expect(tarefa.nos.find((n) => n.id === "resultado")?.data).toMatchObject({ formato: "planilha" });
    expect(s.vidas[id]?.execucao?.roteiro).toEqual(roteiro);
    expect(s.rota).toEqual({ pagina: "tarefa", id, aba: "conversa" });
  });

  it("'ver no canvas' cria sem começar, guarda o pedido no campo e abre o fluxo", () => {
    const id = useLoja.getState().criarDoRoteiro({ roteiro, material: "Pedido guardado", comecar: false });
    const s = useLoja.getState();
    expect(s.vidas[id]?.execucao).toBeUndefined();
    expect(s.rascunhos[id]?.texto).toBe("Pedido guardado");
    expect(s.rota).toEqual({ pagina: "tarefa", id, aba: "fluxo" });
  });

  it("agendado com várias partes: a tarefa sem entrada, no horário", () => {
    const agendado = { ...roteiro, quando: { tipo: "agendado" as const, descricao: "Toda segunda às 09:00", agendamento: { tipo: "semanal" as const, dias: ["seg" as const], hora: "09:00" } } };
    const id = useLoja.getState().agendarDoRoteiro({ receita: "pesquisador", roteiro: agendado, material: pedido })!;
    const tarefa = useLoja.getState().tarefas.find((t) => t.id === id)!;
    expect(tarefa.agendamento).toEqual({ tipo: "semanal", dias: ["seg"], hora: "09:00" });
    expect(tarefa.nos.some((n) => n.data.tipo === "entrada")).toBe(false);
  });
});

describe("roteiro do pedido (D37)", () => {
  it("começar com o roteiro: ele vai junto com o material e entra na execução", () => {
    const roteiro = roteiroSimples("Resuma o texto e envie para a@b.com");
    const id = loja().pedirDireto({ receita: "assistente-geral", material: "Resuma o texto e envie para a@b.com", roteiro })!;
    const vida = loja().vidas[id]!;
    expect(vida.eventos.find((e) => e.tipo === "entrada")?.dados?.roteiro).toEqual(roteiro);
    expect(vida.execucao?.roteiro?.etapas.map((e) => e.tipo)).toEqual(["fazer", "enviar_email"]);
  });

  it("agendar: vira uma tarefa própria com o horário, a parte e o pedido como instrução", () => {
    const pedido = "Toda segunda às 9h, pesquise o preço do papel A4";
    const roteiro = roteiroSimples(pedido);
    const id = loja().agendarDoRoteiro({ receita: "pesquisador", roteiro, material: pedido })!;
    const tarefa = loja().tarefas.find((t) => t.id === id)!;
    expect(tarefa.agendamento).toEqual({ tipo: "semanal", dias: ["seg"], hora: "09:00" });
    expect(tarefa.nome).toBe(roteiro.titulo);
    const blocos = tarefa.nos.map((n) => n.data.tipo);
    expect(blocos).toEqual(["parte", "saida"]);
    const parte = tarefa.nos.find((n) => n.data.tipo === "parte")!.data as { instrucoes: string };
    // Etapa 38 (D94): o plano fica guardado na tarefa; as instruções levam só o pedido.
    expect(parte.instrucoes).not.toContain("Roteiro confirmado:");
    expect(parte.instrucoes).toContain("pesquise o preço do papel A4");
    expect(tarefa.plano?.etapas.map((e) => e.descricao)).toEqual(roteiro.etapas.map((e) => e.descricao));
    expect(loja().rota).toEqual({ pagina: "tarefa", id, aba: "conversa" });
    // Sem horário, não agenda.
    expect(loja().agendarDoRoteiro({ receita: "pesquisador", roteiro: roteiroSimples("Pesquise o preço"), material: "x" })).toBeUndefined();
  });
});

