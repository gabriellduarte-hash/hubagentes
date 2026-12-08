/**
 * Etapa 30: ferramentas e autonomia por tarefa. O modo de cada serviço na tarefa, as ferramentas
 * desligadas numa etapa (também com a execução aberta), o "usar em todas as etapas" e o
 * "Restaurar sugestões", que religa tudo.
 */
import { CONJUNTOS_DE_FERRAMENTAS, resumoDosServicos } from "@hubagentes/nucleo";
import { beforeEach, describe, expect, it } from "vitest";
import { catalogo } from "../src/dados/catalogo";
import { tarefaParaExportar } from "../src/estado/conversao";
import { servicosUsados } from "../src/estado/equipeDaTarefa";
import { useLoja } from "../src/estado/loja";

const inicial = useLoja.getState();
beforeEach(() => useLoja.setState({ ...inicial, agentes: [], tarefas: [], vidas: {} }, true));

const loja = () => useLoja.getState();
const tarefa = () => loja().tarefas[0]!;
const vida = () => loja().vidas[tarefa().id]!;
const foraDe = (noId: string) => {
  const dados = tarefa().nos.find((n) => n.id === noId)?.data;
  return dados?.tipo === "agente" ? dados.ferramentas_fora : undefined;
};
const foraNaExecucao = (noId: string) => {
  const no = vida().execucao?.planta.fluxo.nos.find((n) => n.id === noId);
  return no?.tipo === "agente" ? no.ferramentas_fora : undefined;
};

describe("o modo de cada serviço na tarefa", () => {
  it("guarda só o que restringe, também na exportação, e o cabeçalho resume", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    loja().mudarServicoDaTarefa(id, "email", "manual");
    loja().mudarServicoDaTarefa(id, "terminal", "bloqueado");
    expect(tarefa().servicos).toEqual({ email: "manual", terminal: "bloqueado" });
    expect(tarefaParaExportar(tarefa()).servicos).toEqual({ email: "manual", terminal: "bloqueado" });
    expect(resumoDosServicos({ caderno: loja().caderno, tarefa: tarefa() })).toEqual({ manuais: ["email"], bloqueados: ["terminal"] });
    loja().mudarServicoDaTarefa(id, "email", undefined);
    loja().mudarServicoDaTarefa(id, "terminal", undefined);
    expect(tarefa().servicos).toBeUndefined();
    expect("servicos" in tarefaParaExportar(tarefa())).toBe(false);
  });

  it("os serviços que a equipe da tarefa usa vêm das ferramentas dos cargos", () => {
    const caderno = loja().caderno;
    expect(servicosUsados([catalogo.get("assistente-geral")], caderno)).toEqual(["arquivos", "email", "agenda", "drive", "colegas"]);
    expect(servicosUsados([catalogo.get("desenvolvedor")], { politica: { ...caderno.politica, profundidade: 0 } as never })).toEqual(
      expect.arrayContaining(["arquivos", "terminal", "git"]),
    );
    expect(servicosUsados([], caderno)).toEqual([]);
  });
});

describe("as ferramentas de cada etapa", () => {
  it("desliga e religa uma ferramenta; o conjunto pronto troca a lista inteira", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    loja().mudarFerramentasDaEtapa(id, "triagem", ["enviar_email"]);
    expect(foraDe("triagem")).toEqual(["enviar_email"]);
    loja().mudarFerramentasDaEtapa(id, "triagem", CONJUNTOS_DE_FERRAMENTAS.leitura.fora);
    expect(foraDe("triagem")).toContain("salvar_arquivo");
    loja().mudarFerramentasDaEtapa(id, "triagem", []);
    expect(foraDe("triagem")).toBeUndefined();
  });

  it("com a execução aberta, vale para a etapa que ainda não começou", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    loja().executar(id);
    loja().enviar(id, "entrada", "1) Colégio: 200 cadernos.");
    loja().mudarFerramentasDaEtapa(id, "financeiro", ["salvar_arquivo"]);
    expect(foraDe("financeiro")).toEqual(["salvar_arquivo"]);
    expect(foraNaExecucao("financeiro")).toEqual(["salvar_arquivo"]);
  });

  it("\"usar em todas as etapas\" copia a lista; \"Restaurar sugestões\" religa tudo", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    const agentes = tarefa().nos.filter((n) => n.data.tipo === "agente").map((n) => n.id);
    loja().mudarFerramentasDaEtapa(id, "triagem", ["enviar_email", "pedir_ajuda"]);
    loja().copiarFerramentas(id, "triagem");
    expect(agentes.map(foraDe)).toEqual(agentes.map(() => ["enviar_email", "pedir_ajuda"]));
    loja().mudarIaDaEtapa(id, "triagem", { provedor: "groq", modelo: "m" });
    loja().restaurarSugestoes(id);
    expect(agentes.map(foraDe)).toEqual(agentes.map(() => undefined));
    const triagem = tarefa().nos.find((n) => n.id === "triagem")?.data;
    expect(triagem?.tipo === "agente" && triagem.motor).toBeFalsy();
  });
});
