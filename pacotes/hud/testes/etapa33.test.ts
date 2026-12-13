/** Etapa 33 na tela: a nota com a cópia (para o "Desfazer") fica na parte que mudou os arquivos. */
import { registrarNaTarefa } from "@hubagentes/nucleo";
import { beforeEach, describe, expect, it } from "vitest";
import { copiaDaNota } from "../src/componentes/NotaDaCopia";
import { catalogo } from "../src/dados/catalogo";
import { montarConversa } from "../src/estado/atividade";
import { useLoja } from "../src/estado/loja";

const inicial = useLoja.getState();
beforeEach(() => useLoja.setState({ ...inicial, tarefas: [], vidas: {} }, true));

const loja = () => useLoja.getState();

describe("a nota da cópia", () => {
  it("só as notas com a cópia viram 'Desfazer'", () => {
    const base = { id: "n", tipo: "nota" as const, em: new Date().toISOString(), autor: "hub", texto: "x" };
    expect(copiaDaNota(base)).toBeUndefined();
    expect(copiaDaNota({ ...base, dados: { copia: { id: 3 } } })).toBeUndefined();
    const copia = { id: "cp-1", total: 1, pastas: [{ pasta: "/home/p/Trabalho", antes: "a", depois: "b", mudancas: [{ arquivo: "resumo.md", tipo: "criado" }], total: 1, fora: 0 }] };
    expect(copiaDaNota({ ...base, dados: { copia } })).toEqual(copia);
  });

  it("a nota fica na linha da parte, para aparecer depois da entrega dela", () => {
    loja().carregarExemplo();
    const tarefa = loja().tarefas[0]!;
    loja().executar(tarefa.id);
    loja().enviar(tarefa.id, "entrada", "1) Colégio: 200 cadernos.");
    loja().enviar(tarefa.id, "entrega", "Entrega da triagem");
    const vida = loja().vidas[tarefa.id]!;
    const ctx = { agora: new Date(), novoId: () => "nota-cp", catalogo, tarefa: loja().tarefas[0]!, caderno: loja().caderno };
    const execucao = vida.eventos.findLast((e) => e.execucao_id)?.execucao_id;
    const comNota = registrarNaTarefa(vida, ctx as never, "nota", '"Separar" mudou 1 arquivo em Trabalho. Dá para desfazer.', {
      ...(execucao ? { execucao_id: execucao } : {}),
      no_id: "triagem",
      dados: { copia: { id: "cp-1", total: 1, pastas: [] } },
    });
    const [item] = montarConversa(comNota, loja().tarefas[0]!).filter((i) => i.tipo === "execucao");
    const triagem = item?.tipo === "execucao" ? item.bloco.atividades.find((a) => a.noId === "triagem") : undefined;
    expect(triagem?.eventos.map((e) => e.tipo)).toEqual(expect.arrayContaining(["entrega", "nota"]));
    expect(copiaDaNota(triagem!.eventos.find((e) => e.tipo === "nota")!)?.id).toBe("cp-1");
  });
});
