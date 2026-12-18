/**
 * Etapa 45 (2/2): a execução como no terminal. O que a tela mostra sai do que a conversa guarda
 * (os usos com as linhas mudadas, a entrega com os afazeres e o contexto) e do trabalho ao vivo.
 */
import type { Evento } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import type { Atividade, BlocoExecucao } from "../src/estado/atividade";
import { acaoDoUso, arquivosMudados, etapasNoTerminal, rodapeDoTerminal, textoDoContexto } from "../src/estado/terminal";

let n = 0;
const evento = (tipo: Evento["tipo"], texto: string, dados?: Record<string, unknown>): Evento => ({
  id: `e${++n}`,
  em: "2026-12-18T10:00:00.000Z",
  tipo,
  autor: "codigo",
  texto,
  ...(dados ? { dados } : {}),
});

const atividade = (a: Partial<Atividade> & Pick<Atividade, "noId" | "tipo" | "nome" | "status">): Atividade => ({ tentativa: 1, eventos: [], ...a });

function bloco(atividades: Atividade[], aberta = true): BlocoExecucao {
  return {
    id: "x1",
    numero: 1,
    gatilho: "manual",
    estado: aberta ? "em_andamento" : "concluida",
    aberta,
    inicio: "2026-12-18T10:00:00.000Z",
    atividades,
    feitas: atividades.filter((a) => a.status === "feito").length,
    total: atividades.length,
  };
}

const agora = new Date("2026-12-18T10:01:30.000Z");

describe("Etapa 45: as ações como linhas do terminal", () => {
  it("um uso vira linha: o resumo, as linhas mudadas, o estado e o detalhe", () => {
    const editou = acaoDoUso(evento("ferramenta", "Editou totais.py\n@@ -1 +1,2 @@\n-a\n+b\n+c", { ferramenta: "editar_codigo", ok: true, propria: "codex.arquivo", mais: 2, menos: 1 }));
    expect(editou).toMatchObject({ texto: "Editou totais.py", estado: "ok", mais: 2, menos: 1, detalhe: { rotulo: "Diff" } });
    expect(editou.detalhe!.texto).toContain("+c");

    const rodou = acaoDoUso(evento("ferramenta", "Rodou `npm test`", { ferramenta: "terminal", ok: false, saida: "1 falhou" }));
    expect(rodou).toMatchObject({ texto: "Rodou `npm test`", estado: "falhou", detalhe: { rotulo: "Saída", texto: "1 falhou" } });
    expect(rodou.mais).toBeUndefined();

    // Num arquivo criado, o detalhe é o conteúdo; o que a pessoa não permitiu fica "não feito".
    const criou = acaoDoUso(evento("ferramenta", "Criou README.md\n# Totais", { ferramenta: "salvar_arquivo", ok: true, mais: 1, menos: 0 }));
    expect(criou.detalhe).toEqual({ rotulo: "Conteúdo", texto: "# Totais" });
    const negado = acaoDoUso(evento("ferramenta", "Rodou `rm -rf build`", { ferramenta: "terminal", ok: false, permissao: { resposta: false } }));
    expect(negado.estado).toBe("cancelado");

    // O arquivo salvo pelo hub abre no visualizador.
    expect(acaoDoUso(evento("ferramenta", "Salvou relatorio.md", { ferramenta: "salvar_arquivo", ok: true, arquivo: "/tmp/r/relatorio.md" })).arquivo).toBe("/tmp/r/relatorio.md");
  });
});

describe("Etapa 45: as etapas como seções", () => {
  const feita = atividade({
    noId: "ler",
    tipo: "parte",
    nome: "Ler a planilha",
    status: "feito",
    via: "Codex · gpt-5",
    inicio: "2026-12-18T10:00:00.000Z",
    fim: "2026-12-18T10:00:41.000Z",
    eventos: [
      evento("etapa", "Começou"),
      evento("ferramenta", "Leu vendas.csv", { ferramenta: "ler_arquivo", ok: true }),
      evento("entrega", "Os totais estão em **totais.py**.", {
        afazeres: [
          { texto: "Ler a planilha", estado: "feito" },
          { texto: "lixo" },
          { texto: "Somar", estado: "feito" },
        ],
        contexto: { usados: 6000, janela: 200000 },
      }),
    ],
  });
  const agoraAtiva = atividade({
    noId: "escrever",
    tipo: "parte",
    nome: "Escrever o resumo",
    status: "trabalhando",
    via: "Claude Code",
    inicio: "2026-12-18T10:00:45.000Z",
    eventos: [evento("ferramenta", "Editou resumo.md", { ferramenta: "editar_codigo", ok: true, caminho: "resumo.md", mais: 3, menos: 0 })],
  });
  const entrada = atividade({ noId: "material", tipo: "entrada", nome: "A planilha", status: "feito", eventos: [evento("entrada", "vendas.csv")] });
  const aprovacao = atividade({ noId: "ok", tipo: "aprovacao", nome: "Revisar", status: "pendente" });

  it("numera só as partes, traz a IA, o tempo, as ações, os afazeres e o texto da entrega", () => {
    const [m, e1, e2, ap] = etapasNoTerminal(bloco([entrada, feita, agoraAtiva, aprovacao]), agora, () => undefined);
    expect(m).toMatchObject({ tipo: "entrada", numero: undefined });
    expect(e1).toMatchObject({ numero: 1, titulo: "Ler a planilha", status: "feito", via: "Codex · gpt-5", tempo: "41s", texto: "Os totais estão em **totais.py**." });
    expect(e1!.acoes.map((a) => a.texto)).toEqual(["Leu vendas.csv"]);
    // O que veio torto da entrega fica de fora.
    expect(e1!.afazeres).toEqual([
      { texto: "Ler a planilha", estado: "feito" },
      { texto: "Somar", estado: "feito" },
    ]);
    expect(e1!.contexto).toEqual({ usados: 6000, janela: 200000 });
    // A etapa de agora conta o tempo até agora; a que ainda não começou, nenhum.
    expect(e2).toMatchObject({ numero: 2, status: "trabalhando", via: "Claude Code", tempo: "45s" });
    expect(ap).toMatchObject({ tipo: "aprovacao", numero: undefined, tempo: undefined });
  });

  it("o trabalho ao vivo manda na etapa de agora: a IA e o modelo, a lista e o contexto", () => {
    const vivo = { via: "Claude Code · sonnet", afazeres: [{ texto: "Escrever", estado: "fazendo" as const }], contexto: { usados: 2040 } };
    const pedidos: string[] = [];
    const etapas = etapasNoTerminal(bloco([feita, agoraAtiva]), agora, (noId) => {
      pedidos.push(noId);
      return vivo;
    });
    // Só a etapa que trabalha pergunta pelo trabalho ao vivo.
    expect(pedidos).toEqual(["escrever"]);
    expect(etapas[1]).toMatchObject({ via: "Claude Code · sonnet", afazeres: vivo.afazeres, contexto: { usados: 2040 } });
    expect(rodapeDoTerminal(bloco([feita, agoraAtiva]), etapas)).toEqual({ via: "Claude Code · sonnet", contexto: "2 mil tokens de contexto", arquivos: 1 });
  });

  it("terminada, o rodapé fica com a última IA que trabalhou", () => {
    const b = bloco([entrada, feita], false);
    expect(rodapeDoTerminal(b, etapasNoTerminal(b, agora, () => undefined))).toEqual({ via: "Codex · gpt-5", contexto: "3% do contexto", arquivos: 0 });
  });
});

describe("Etapa 45: o contexto e os arquivos mudados", () => {
  it("o contexto em porcentagem, ou em tokens sem a janela", () => {
    expect(textoDoContexto(undefined)).toBeUndefined();
    expect(textoDoContexto({ usados: 0 })).toBeUndefined();
    expect(textoDoContexto({ usados: 46000, janela: 200000 })).toBe("23% do contexto");
    // Nunca 0% com alguma coisa usada, nem mais de 100%.
    expect(textoDoContexto({ usados: 100, janela: 200000 })).toBe("1% do contexto");
    expect(textoDoContexto({ usados: 300000, janela: 200000 })).toBe("100% do contexto");
    expect(textoDoContexto({ usados: 6100 })).toBe("6,1 mil tokens de contexto");
    expect(textoDoContexto({ usados: 48700 })).toBe("49 mil tokens de contexto");
  });

  it("conta o que a cópia mudou; sem cópia, os arquivos distintos salvos ou editados", () => {
    const usos = atividade({
      noId: "p",
      tipo: "parte",
      nome: "Parte",
      status: "feito",
      eventos: [
        evento("ferramenta", "Editou a.py", { ferramenta: "editar_codigo", ok: true, caminho: "a.py" }),
        evento("ferramenta", "Editou a.py de novo", { ferramenta: "editar_codigo", ok: true, caminho: "a.py" }),
        evento("ferramenta", "Salvou b.md", { ferramenta: "salvar_arquivo", ok: true }),
        evento("ferramenta", "Tentou salvar c.md", { ferramenta: "salvar_arquivo", ok: false }),
        evento("ferramenta", "Leu d.csv", { ferramenta: "ler_arquivo", ok: true }),
      ],
    });
    expect(arquivosMudados(bloco([usos]))).toBe(2);

    const comCopia = atividade({
      ...usos,
      eventos: [
        ...usos.eventos,
        evento("nota", "Mudou 3 arquivos na cópia", {
          copia: {
            id: "c1",
            pastas: [
              { total: 3, mudancas: [{ arquivo: "a.py" }] },
              { mudancas: [{ arquivo: "x" }, { arquivo: "y" }] },
            ],
          },
        }),
      ],
    });
    expect(arquivosMudados(bloco([comCopia]))).toBe(5);
  });
});
