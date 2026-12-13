import { beforeEach, describe, expect, it } from "vitest";
import { useLoja } from "../src/estado/loja";

const inicial = useLoja.getState();
beforeEach(() => useLoja.setState({ ...inicial, tarefas: [], vidas: {} }, true));

describe("dados de antes, com agentes (D82)", () => {
  it("o bloco de agente vira uma parte com a receita do cargo, e os ajustes vão para as Preferências", () => {
    useLoja.getState().importar(
      {
      versao: 2,
      caderno: { empresa: "X" },
      agentes: [
        { id: "nix", arquetipo: "assistente-executivo", nome: "Nix", respostas: { assinatura: "Equipe X" } },
        { id: "dot", arquetipo: "revisor-qualidade", nome: "Dot", regras: [{ tipo: "nunca", texto: "Nunca invente números." }] },
      ],
      tarefas: [
        {
          id: "pedidos",
          nome: "Pedidos de revisão",
          modelo: "pedidos-revisor-qualidade",
          criada_em: "2026-11-25T10:00:00.000Z",
          fluxo: { nos: [{ id: "t", tipo: "agente", agente_id: "dot", tarefa: "Revise o texto." }], ligacoes: [] },
        },
      ],
      },
      "equipe-antiga.json",
    );
    const s = useLoja.getState();
    expect(s.tarefas[0]!.nos[0]!.data).toMatchObject({ tipo: "parte", receita: "revisor-qualidade", instrucoes: "Revise o texto." });
    expect(s.caderno.respostas["assistente-geral"]).toEqual({ assinatura: "Equipe X" });
    expect(s.caderno.regras).toContainEqual({ tipo: "nunca", texto: "Nunca invente números." });
  });

  it("o exemplo não apaga as Preferências que a pessoa já preencheu", () => {
    useLoja.getState().atualizarCaderno({ empresa: "Minha empresa", respostas: { "assistente-geral": { assinatura: "Minha assinatura" } } });
    useLoja.getState().carregarExemplo();
    const s = useLoja.getState();
    expect(s.caderno.empresa).toBe("Minha empresa");
    expect(s.caderno.respostas["assistente-geral"]?.assinatura).toBe("Minha assinatura");
    expect(s.tarefas[0]!.nos.filter((n) => n.data.tipo === "parte").length).toBeGreaterThan(0);
  });
});

describe("projetos no HUD (Etapa 15)", () => {
  const PROJETO = { id: "loja", nome: "Loja", pasta: "/casa/projetos/loja", criado_em: "2026-12-01T10:00:00.000Z", propostas: [] };

  it("a tarefa nasce no projeto, muda de projeto e sai dele, com uma nota na conversa", () => {
    useLoja.setState({ projetos: [PROJETO] });
    const id = useLoja.getState().criarTarefa({ nome: "Página de produto", descricao: "", modeloId: "em-branco", agendamento: { tipo: "manual" }, projeto: "loja" });
    let s = useLoja.getState();
    expect(s.tarefas.find((t) => t.id === id)?.projeto).toBe("loja");
    expect(s.vidas[id]?.eventos[0]?.texto).toContain("Projeto: Loja");

    useLoja.getState().moverParaProjeto(id, undefined);
    s = useLoja.getState();
    expect(s.tarefas.find((t) => t.id === id)?.projeto).toBeUndefined();
    expect(s.vidas[id]?.eventos.at(-1)?.texto).toBe("Tarefa fora de projeto.");

    useLoja.getState().moverParaProjeto(id, "nao-existe");
    expect(useLoja.getState().tarefas.find((t) => t.id === id)?.projeto).toBeUndefined();
  });

  it("o pedido direto num projeto usa uma tarefa de pedidos só do projeto", () => {
    useLoja.setState({ projetos: [PROJETO] });
    const fora = useLoja.getState().pedirDireto({ receita: "revisor-qualidade", material: "Revise." });
    const dentro = useLoja.getState().pedirDireto({ receita: "revisor-qualidade", material: "Revise o README.", projeto: "loja" });
    const deNovo = useLoja.getState().pedirDireto({ receita: "revisor-qualidade", material: "Mais um.", projeto: "loja" });
    expect(dentro).not.toBe(fora);
    expect(deNovo).toBe(dentro);
    const t = useLoja.getState().tarefas.find((x) => x.id === dentro);
    expect(t).toMatchObject({ projeto: "loja", nome: "Pedido · Loja" });
  });

  it("os projetos não ficam no navegador (vêm do hub)", () => {
    useLoja.setState({ projetos: [PROJETO] });
    const guardado = useLoja.persist.getOptions().partialize?.(useLoja.getState()) as Record<string, unknown>;
    expect(Object.keys(guardado)).not.toContain("projetos");
    expect(Object.keys(guardado)).toContain("tarefas");
  });
});

describe("rotas dos projetos", async () => {
  const { enderecoDaRota, rotaDoEndereco } = await import("../src/estado/rota");
  it("vai e volta pelo endereço", () => {
    expect(rotaDoEndereco("#/projetos")).toEqual({ pagina: "projetos" });
    expect(rotaDoEndereco("#/projeto/loja%20nova")).toEqual({ pagina: "projeto", id: "loja nova" });
    expect(enderecoDaRota({ pagina: "projeto", id: "loja nova" })).toBe("#/projeto/loja%20nova");
    expect(rotaDoEndereco("#/projeto")).toEqual({ pagina: "inicio" });
  });
});

describe("peso da tarefa no projeto (Etapa 16)", () => {
  it("fica entre 1 e 10, e 1 é o mesmo que nada", async () => {
    const { tarefaParaExportar } = await import("../src/estado/conversao");
    const id = useLoja.getState().criarTarefa({ nome: "Fotos", descricao: "", modeloId: "em-branco", agendamento: { tipo: "manual" } });
    const peso = () => useLoja.getState().tarefas.find((t) => t.id === id)?.peso;
    useLoja.getState().pesarTarefa(id, 3);
    expect(peso()).toBe(3);
    expect(tarefaParaExportar(useLoja.getState().tarefas.find((t) => t.id === id)!).peso).toBe(3);
    useLoja.getState().pesarTarefa(id, 40);
    expect(peso()).toBe(10);
    useLoja.getState().pesarTarefa(id, 1);
    expect(peso()).toBeUndefined();
  });
});

describe("aprovações prévias no painel (Etapa 18)", () => {
  it("desfazer um item: o do agendar sai da tarefa; o aprendido sai da vida; a conversa registra", () => {
    const id = useLoja.getState().criarTarefa({ nome: "Relatório", descricao: "", modeloId: "em-branco", agendamento: { tipo: "semanal", dias: ["seg"], hora: "09:00" } });
    useLoja.setState((s) => ({
      tarefas: s.tarefas.map((t) => (t.id === id ? { ...t, envio_aprovado: { para: ["ana@x.com", "beto@x.com"], em: "2026-12-01" } } : t)),
      vidas: { ...s.vidas, [id]: { ...s.vidas[id]!, aprovacoes: [{ ferramenta: "salvar_arquivo", acao: "escrever", alvo: "/p/r.md", em: "2026-12-01", origem: "primeira_execucao" as const }] } },
    }));
    useLoja.getState().esquecerAprovacao(id, { ferramenta: "enviar_email", acao: "enviar", alvo: "ana@x.com", em: "2026-12-01", origem: "agendar" });
    expect(useLoja.getState().tarefas.find((t) => t.id === id)?.envio_aprovado?.para).toEqual(["beto@x.com"]);
    useLoja.getState().esquecerAprovacao(id, { ferramenta: "salvar_arquivo", acao: "escrever", alvo: "/p/r.md", em: "2026-12-01", origem: "primeira_execucao" });
    const vida = useLoja.getState().vidas[id]!;
    expect(vida.aprovacoes).toEqual([]);
    expect(vida.eventos.at(-1)?.texto).toBe("Volta a perguntar: salvar em /p/r.md.");
  });
});
