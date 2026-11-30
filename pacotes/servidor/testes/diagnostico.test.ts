import { comecarRodada, type ContextoVida, receberEntrada, registrarNaTarefa, VERSAO, vidaNova } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { criarCofre } from "../src/cofre";
import { limparTexto } from "../src/diagnostico";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

describe("o diagnóstico (D49)", () => {
  const abertos: ServidorHub[] = [];
  afterEach(async () => {
    for (const h of abertos.splice(0)) await h.fechar();
  });

  it("tira o que identifica ou dá acesso: a pasta pessoal, e-mails, chaves e parâmetros de endereço", () => {
    const casa = "C:\\Users\\Gabriel.Duarte";
    const texto = [
      "Não achei C:\\Users\\Gabriel.Duarte\\Documents\\pedidos.xlsx nem c:/users/gabriel.duarte/Desktop/a.txt",
      "Para: gabriel.duarte@seculus.com.br",
      "chaves sk-ant-api03-abcdefghijklmnop tvly-dev-123456 gsk_abcdefghijkl ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ AIzaSyA1234567890abcdefghijk ya29.a0AfB_xyz 1//0gAbCdEf",
      "https://app.exemplo.com/cb?code=4/0AbC&state=xyz",
    ].join("\n");
    const limpo = limparTexto(texto, casa);
    expect(limpo).toContain("~\\Documents\\pedidos.xlsx");
    expect(limpo).toContain("~/Desktop/a.txt");
    expect(limpo).not.toMatch(/Gabriel|gabriel|seculus|sk-ant|tvly-|gsk_|ghp_|AIza|ya29|1\/\/0g|code=/);
    expect(limpo).toContain("<e-mail>");
    expect(limpo).toContain("https://app.exemplo.com/cb?<…>");
  });

  it("pelo hub: versão, sistema e conexões, sem as chaves nem o texto dos pedidos; os erros vêm limpos", async () => {
    const armazem = armazemDeTeste();
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    cofre.guardar("tavily", "tvly-segredo-do-gabriel");
    let n = 0;
    armazem.transacao((atual) => {
      const ctx: ContextoVida = { agora: new Date(), novoId: () => `d-${++n}`, catalogo, tarefa: TAREFA, caderno: atual.espaco.caderno, agentes: atual.espaco.agentes };
      let vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Resumo confidencial do contrato da Papelaria Moema");
      vida = registrarNaTarefa(vida, ctx, "erro", "O envio para marcia@papelaria.com falhou: 535 auth");
      return { vidas: { [TAREFA.id]: vida }, resultado: undefined };
    });
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), cofre });
    abertos.push(hub);
    const r = await fetch(`${hub.url}/api/diagnostico`);
    expect(r.status).toBe(200);
    const texto = await r.text();
    const d = JSON.parse(texto) as { hubagentes: { versao: string }; ferramentas: { busca: boolean }; erros_recentes: { texto: string }[]; contagens: { execucoes: number } };
    expect(d.hubagentes.versao).toBe(VERSAO);
    expect(d.ferramentas.busca).toBe(true);
    expect(d.contagens.execucoes).toBe(1);
    expect(d.erros_recentes[0]!.texto).toBe("O envio para <e-mail> falhou: 535 auth");
    expect(texto).not.toContain("tvly-segredo");
    expect(texto).not.toContain("confidencial");
    expect(texto).not.toContain("marcia@");
  });
});
