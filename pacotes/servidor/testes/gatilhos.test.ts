/**
 * D122: o "quando chegar um arquivo" confiável. As subpastas contam, um arquivo que ainda está chegando
 * espera, o que a própria conversa escreveu não dispara, o que chegou de fora durante uma execução não
 * se perde, e a tarefa que se dispara sozinha para na segunda vez.
 */
import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DadosDoEventoDaSessao } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { Banco } from "../src/banco";
import { criarGatilhos } from "../src/gatilhos";
import { criarPermissoes } from "../src/permissoes";
import { pastaTemporaria } from "./apoio";

const abertos: Banco[] = [];
afterEach(() => {
  for (const b of abertos.splice(0)) b.fechar();
});

/** A data de um arquivo copiado de outro lugar: a do original, de ontem. */
const copiado = (arquivo: string, texto = "x") => {
  writeFileSync(arquivo, texto);
  const ontem = new Date(Date.now() - 86_400_000);
  utimesSync(arquivo, ontem, ontem);
};

function montar(o: { parado?: boolean } = {}) {
  const casa = pastaTemporaria();
  const banco = new Banco(join(casa, ".hubagentes"));
  abertos.push(banco);
  const pasta = join(casa, "Loja");
  mkdirSync(pasta);
  const rodadas: string[] = [];
  const inicio = Date.now();
  let n = 0;
  const gatilhos = criarGatilhos({
    banco,
    permissoes: criarPermissoes(join(casa, ".hubagentes"), casa),
    rodar: (_sessao, _motivo, detalhe) => (rodadas.push(detalhe), `x${rodadas.length}`),
    agora: () => new Date(inicio - 60_000),
    pastaDaConversa: () => pasta,
    // Com `parado`, todo arquivo já terminou de chegar (sem esperar a próxima olhada).
    ...(o.parado ? { relogioDosArquivos: () => Date.now() + 120_000 } : {}),
  });
  banco.gravarSessao({ id: "s1", titulo: "Vendas", criada_em: new Date(inicio).toISOString(), atualizada_em: new Date(inicio).toISOString(), ativa: true, execucoes: 0, plano: "p1" });
  const evento = (dados: DadosDoEventoDaSessao, em = Date.now()) => banco.acrescentar("s1", dados, `ev${++n}`, new Date(em).toISOString());
  /** Uma execução: `durante` escreve na pasta enquanto ela roda; `fim` fecha. */
  const execucao = (id: string) => {
    const comeco = Date.now() - 2_000;
    evento({ tipo: "execucao", execucao: id, n: n + 1, plano: "p1", motivo: "gatilho" }, comeco);
    return {
      fim(entrega: { texto: string; arquivos: string[]; ditos?: string[] }) {
        for (const alvo of entrega.ditos ?? []) evento({ tipo: "acao", execucao: id, etapa: "e1", resumo: `Salvou ${alvo}`, equivalente: "salvar_arquivo", alvo, ok: true });
        const mudancas = { copia: `c-${id}`, pasta, antes: "a", depois: "d", total: entrega.arquivos.length, arquivos: entrega.arquivos.map((caminho) => ({ caminho, tipo: "criado" as const })) };
        evento({ tipo: "entrega", execucao: id, etapa: "e1", texto: entrega.texto, ms: 1_000, ...(entrega.arquivos.length ? { mudancas } : {}) });
        evento({ tipo: "fim", execucao: id, estado: "feita", ms: 2_000 }, Date.now() + 2_000);
      },
    };
  };
  return { banco, pasta, gatilhos, rodadas, execucao };
}

describe("D122: o gatilho de arquivo", () => {
  it("olha as subpastas (até 3 níveis), sem as ocultas nem node_modules, e a pasta que ainda não existe", async () => {
    const { pasta, gatilhos, rodadas } = montar();
    const entrada = join(pasta, "entrada");
    gatilhos.criar("s1", { tipo: "arquivo", pasta: entrada, padrao: "*.csv" });
    expect(await gatilhos.conferir()).toEqual([]);
    // A pasta nasceu depois: o que aparece nela é novo.
    mkdirSync(join(entrada, "maio"), { recursive: true });
    copiado(join(entrada, "maio", "vendas.csv"));
    expect(await gatilhos.conferir()).toEqual(["x1"]);
    expect(rodadas[0]).toContain(join("maio", "vendas.csv"));

    for (const sub of [".oculta", "node_modules", join("a", "b", "c", "d")]) {
      mkdirSync(join(entrada, sub), { recursive: true });
      copiado(join(entrada, sub, "x.csv"));
    }
    expect(await gatilhos.conferir()).toEqual([]);
    copiado(join(entrada, "a", "b", "c", "fundo.csv"));
    expect(await gatilhos.conferir()).toEqual(["x2"]);
  });

  it("um arquivo que ainda está chegando espera parar de mudar", async () => {
    const { pasta, gatilhos, rodadas } = montar();
    gatilhos.criar("s1", { tipo: "arquivo", pasta, padrao: "*.csv" });
    expect(await gatilhos.conferir()).toEqual([]);
    writeFileSync(join(pasta, "grande.csv"), "a".repeat(1_000));
    expect(await gatilhos.conferir()).toEqual([]);
    writeFileSync(join(pasta, "grande.csv"), "a".repeat(2_000));
    expect(await gatilhos.conferir()).toEqual([]);
    expect(await gatilhos.conferir()).toEqual(["x1"]);
    expect(rodadas).toHaveLength(1);
  });

  it("o que a conversa escreveu não dispara; o que chegou de fora durante a execução, sim", async () => {
    const { pasta, gatilhos, rodadas, execucao } = montar({ parado: true });
    gatilhos.criar("s1", { tipo: "arquivo", pasta, padrao: "*.csv" });
    expect(await gatilhos.conferir()).toEqual([]);
    const x = execucao("x1");
    writeFileSync(join(pasta, "dito.csv"), "a"); // a IA disse que salvou
    writeFileSync(join(pasta, "script.csv"), "b"); // um script salvou, e a entrega cita
    writeFileSync(join(pasta, "pessoa.csv"), "c"); // a pessoa copiou enquanto rodava
    // Com a execução aberta, espera.
    expect(await gatilhos.conferir()).toEqual([]);
    x.fim({ texto: "Salvei o resumo em script.csv.", arquivos: ["dito.csv", "script.csv", "pessoa.csv"], ditos: ["dito.csv"] });
    expect(await gatilhos.conferir()).toEqual(["x1"]);
    expect(rodadas[0]).toContain("pessoa.csv");
    expect(rodadas[0]).not.toContain("script.csv");
    expect(rodadas[0]).not.toContain("dito.csv");
    expect(gatilhos.lista()[0]!.seguidas).toBe(1);
    // Nada de novo: não dispara de novo.
    expect(await gatilhos.conferir()).toEqual([]);
  });

  it("a tarefa que salva o arquivo que a dispara para na segunda vez, com o motivo", async () => {
    const { pasta, gatilhos, rodadas, execucao } = montar({ parado: true });
    gatilhos.criar("s1", { tipo: "arquivo", pasta, padrao: "*.csv" });
    expect(await gatilhos.conferir()).toEqual([]);
    copiado(join(pasta, "vendas.csv"));
    expect(await gatilhos.conferir()).toEqual(["x1"]);
    expect(gatilhos.lista()[0]!.seguidas).toBeUndefined();

    // Cada execução salva relatorio.csv por um script, sem citar.
    const um = execucao("x1");
    writeFileSync(join(pasta, "relatorio.csv"), "1");
    um.fim({ texto: "Pronto.", arquivos: ["relatorio.csv"] });
    expect(await gatilhos.conferir()).toEqual(["x2"]);
    const dois = execucao("x2");
    writeFileSync(join(pasta, "relatorio.csv"), "22");
    dois.fim({ texto: "Pronto.", arquivos: ["relatorio.csv"] });
    expect(await gatilhos.conferir()).toEqual([]);
    expect(rodadas).toHaveLength(2);
    expect(gatilhos.lista()[0]!.ultimo).toMatchObject({ erro: true, texto: expect.stringMatching(/^Não comecei de novo: relatorio\.csv/) });
    // Um arquivo que chega depois, com a conversa parada, volta a disparar.
    copiado(join(pasta, "junho.csv"));
    expect(await gatilhos.conferir()).toEqual(["x3"]);
  });

  it("a marca de antes da D122 continua valendo, e o que já estava nas subpastas não dispara", async () => {
    const { banco, pasta, gatilhos } = montar();
    mkdirSync(join(pasta, "antigos"));
    copiado(join(pasta, "antigos", "velho.csv"));
    copiado(join(pasta, "a.csv"));
    const g = gatilhos.criar("s1", { tipo: "arquivo", pasta, padrao: "*.csv" });
    const { statSync } = await import("node:fs");
    const s = statSync(join(pasta, "a.csv"));
    banco.gravarConfig("gatilhos", [{ ...g, marcador: JSON.stringify({ "a.csv": `${s.size}:${Math.round(s.mtimeMs)}` }) }]);
    expect(await gatilhos.conferir()).toEqual([]);
    copiado(join(pasta, "novo.csv"));
    expect(await gatilhos.conferir()).toEqual(["x1"]);
  });
});
