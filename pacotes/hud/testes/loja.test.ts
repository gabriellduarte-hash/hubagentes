import { beforeEach, describe, expect, it } from "vitest";
import { useLoja } from "../src/estado/loja";

const inicial = useLoja.getState();
beforeEach(() => useLoja.setState({ ...inicial, agentes: [], tarefas: [], vidas: {} }, true));

describe("equipe fixa no HUD", () => {
  it("dados da equipe antiga (D22) chegam convertidos: cargo de hoje, nome de hoje, tarefa de pedidos renomeada", () => {
    useLoja.getState().importar(
      {
      versao: 2,
      caderno: { empresa: "X" },
      agentes: [
        { id: "nix", arquetipo: "assistente-executivo", nome: "Nix", respostas: { assinatura: "Equipe X" } },
        { id: "dot", arquetipo: "revisor-qualidade", nome: "Dot" },
      ],
      tarefas: [
        {
          id: "pedidos",
          nome: "Pedidos para Dot",
          modelo: "pedidos-revisor-qualidade",
          criada_em: "2026-11-25T10:00:00.000Z",
          fluxo: { nos: [{ id: "t", tipo: "agente", agente_id: "dot" }], ligacoes: [] },
        },
      ],
      },
      "equipe-antiga.json",
    );
    const s = useLoja.getState();
    expect(s.agentes.map((a) => [a.id, a.arquetipo, a.nome])).toEqual([
      ["nix", "assistente-geral", "Dot"],
      ["dot", "revisor-qualidade", "Hex"],
    ]);
    expect(s.tarefas[0]).toMatchObject({ nome: "Pedidos para Hex", modelo: "pedidos-revisor-qualidade" });
  });

  it("chamar o mesmo cargo duas vezes não cria um segundo agente", () => {
    const a = useLoja.getState().chamar("assistente-geral");
    const b = useLoja.getState().chamar("assistente-geral");
    expect(a).toBe(b);
    expect(useLoja.getState().agentes.map((x) => [x.id, x.nome])).toEqual([["dot", "Dot"]]);
  });

  it("o exemplo se junta à equipe que já existe, sem renomear ninguém", () => {
    useLoja.getState().chamar("assistente-geral");
    useLoja.getState().atualizarAgente("dot", { respostas: { assinatura: "Minha assinatura" } });
    useLoja.getState().carregarExemplo();
    useLoja.getState().carregarExemplo();
    const s = useLoja.getState();
    expect(s.agentes.map((x) => x.nome)).toEqual(["Dot", "Byte"]);
    // A resposta que já existia fica; as que faltavam vêm do exemplo.
    expect(s.agentes[0]!.respostas.assinatura).toBe("Minha assinatura");
    expect(s.agentes[0]!.respostas.pessoas_urgentes).toContain("Márcia");
    // As duas tarefas usam os mesmos dois agentes (o Dot faz a triagem e as respostas).
    const usados = new Set(s.tarefas.flatMap((t) => t.nos.flatMap((n) => (n.data.tipo === "agente" ? [n.data.agente_id] : []))));
    expect([...usados].sort()).toEqual(["byte", "dot"]);
  });

  it("apagar ajustes mantém o personagem e os blocos dele", () => {
    useLoja.getState().carregarExemplo();
    useLoja.getState().limparAgente("dot");
    const s = useLoja.getState();
    expect(s.agentes.find((a) => a.id === "dot")).toMatchObject({ nome: "Dot", respostas: {}, regras: [], tom: {} });
    expect(s.tarefas[0]!.nos.some((n) => n.data.tipo === "agente" && n.data.agente_id === "dot")).toBe(true);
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
    const fora = useLoja.getState().pedirDireto({ cargoId: "revisor-qualidade", material: "Revise." });
    const dentro = useLoja.getState().pedirDireto({ cargoId: "revisor-qualidade", material: "Revise o README.", projeto: "loja" });
    const deNovo = useLoja.getState().pedirDireto({ cargoId: "revisor-qualidade", material: "Mais um.", projeto: "loja" });
    expect(dentro).not.toBe(fora);
    expect(deNovo).toBe(dentro);
    const t = useLoja.getState().tarefas.find((x) => x.id === dentro);
    expect(t).toMatchObject({ projeto: "loja", nome: "Pedidos para Hex · Loja" });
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
