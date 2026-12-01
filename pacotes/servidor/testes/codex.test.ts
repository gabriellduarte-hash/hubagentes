import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { comecarRodada, type ContextoVida, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { criarCodex } from "../src/codex";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const falso = [process.execPath, join(fileURLToPath(new URL(".", import.meta.url)), "codex-falso.mjs")];

describe("Codex como motor (rodada v5)", () => {
  it("detecta, entra com o ChatGPT pelo navegador e lê a conta", async () => {
    const codex = criarCodex(falso);
    try {
      expect(await codex.detectar()).toEqual({ instalado: true, versao: "0.167.2" });
      expect((await codex.conta()).tipo).toBeNull();
      const terminou = new Promise<boolean>((ok) => void codex.entrar((sucesso) => ok(sucesso)).then((r) => expect(r.authUrl).toMatch(/^https:\/\//)));
      expect(await terminou).toBe(true);
      expect(await codex.conta()).toMatchObject({ tipo: "chatgpt", email: "eu@exemplo.com", plano: "plus" });
    } finally {
      codex.fechar();
    }
    expect(await criarCodex(["comando-que-nao-existe-hubagentes"]).detectar()).toEqual({ instalado: false });
  });

  it("faz a etapa no Codex: texto chegando, aprovação na caixa do hub, entrega", async () => {
    const armazem = armazemDeTeste();
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    const codex = criarCodex(falso);
    const ia = criarIa({ armazem, catalogo, cofre, permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), codex, esperas: [0, 0] });
    try {
      cofre.guardar("codex", "");
      const r = armazem.retrato();
      armazem.aplicar([{ secao: "caderno", base: r.revisoes.caderno!, valor: { ...r.espaco.caderno, motor_padrao: { provedor: "codex", modelo: "padrão" } } }]);
      let n = 0;
      armazem.transacao((atual) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `c-${++n}`, catalogo, tarefa: TAREFA, caderno: atual.espaco.caderno, agentes: atual.espaco.agentes };
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails") }, resultado: undefined };
      });
      const [promessa] = ia.rodar();
      let pedido: ReturnType<typeof ia.estado>["pedidos"][string] | undefined;
      for (let i = 0; i < 200 && !pedido; i++) {
        pedido = Object.values(ia.estado().pedidos)[0];
        if (!pedido) await new Promise((ok) => setTimeout(ok, 15));
      }
      expect(pedido).toMatchObject({ ferramenta: "codex", acao: "executar", detalhe: "$ npm test", motivo: "rodar os testes" });
      expect(Object.values(ia.estado().trabalhos)[0]?.parcial).toBe("Olá mundo");
      ia.responder(TAREFA.id, pedido!.id, true);
      await promessa;
      const entrega = armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega");
      expect(entrega?.texto).toMatch(/^Feito \(accept\)/);
      expect(entrega?.dados?.via).toBe("ChatGPT · Codex");
    } finally {
      ia.parar();
    }
  });

  it("o pedido de aprovação some quando o Codex desiste dele (o turno acaba sem resposta)", async () => {
    const armazem = armazemDeTeste();
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    const codex = criarCodex([...falso, "--desiste"]);
    const ia = criarIa({ armazem, catalogo, cofre, permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), codex, esperas: [0, 0] });
    try {
      cofre.guardar("codex", "");
      const r = armazem.retrato();
      armazem.aplicar([{ secao: "caderno", base: r.revisoes.caderno!, valor: { ...r.espaco.caderno, motor_padrao: { provedor: "codex", modelo: "padrão" } } }]);
      let n = 0;
      armazem.transacao((atual) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `d-${++n}`, catalogo, tarefa: TAREFA, caderno: atual.espaco.caderno, agentes: atual.espaco.agentes };
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails") }, resultado: undefined };
      });
      const [promessa] = ia.rodar();
      let viu = false;
      for (let i = 0; i < 100 && !viu; i++) {
        viu = Object.keys(ia.estado().pedidos).length > 0;
        if (!viu) await new Promise((ok) => setTimeout(ok, 10));
      }
      expect(viu).toBe(true);
      await promessa;
      expect(ia.estado().pedidos).toEqual({});
      const entrega = armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega");
      expect(entrega?.texto).toMatch(/^Feito \(sem resposta\)/);
    } finally {
      ia.parar();
    }
  });

  it("D50: o Codex usa as ferramentas do hub (dynamicTools), com a permissão e o registro de sempre", async () => {
    const pasta = pastaTemporaria();
    writeFileSync(join(pasta, "pedido.txt"), "Pedido do cliente: 3 caixas de papel A4.");
    const permissoes = criarPermissoes(pastaTemporaria(), pastaTemporaria());
    permissoes.autorizar(pasta, false);
    process.env.CODEX_FALSO_LER = join(pasta, "pedido.txt");
    const armazem = armazemDeTeste();
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    const ia = criarIa({ armazem, catalogo, cofre, permissoes, pastaSaidas: pastaTemporaria(), codex: criarCodex(falso), esperas: [0, 0] });
    try {
      cofre.guardar("codex", "");
      const r = armazem.retrato();
      armazem.aplicar([{ secao: "caderno", base: r.revisoes.caderno!, valor: { ...r.espaco.caderno, motor_padrao: { provedor: "codex", modelo: "padrão" } } }]);
      let n = 0;
      armazem.transacao((atual) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `d-${++n}`, catalogo, tarefa: TAREFA, caderno: atual.espaco.caderno, agentes: atual.espaco.agentes };
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails") }, resultado: undefined };
      });
      await Promise.all(ia.rodar());
      const eventos = armazem.retrato().vidas[TAREFA.id]!.eventos;
      const entrega = eventos.find((e) => e.tipo === "entrega");
      expect(entrega?.texto).toContain("Feito pelo Codex.");
      expect(entrega?.texto).toMatch(/ferramentas: .*ler_arquivo/);
      expect(entrega?.texto).toContain("sucesso: true");
      expect(entrega?.texto).toMatch(/leu: .*Pedido do cliente: 3 caixas/);
      // O uso entrou na conversa como o das outras IAs.
      expect(eventos.find((e) => e.tipo === "ferramenta")?.texto).toMatch(/pedido\.txt/);
    } finally {
      delete process.env.CODEX_FALSO_LER;
      ia.parar();
    }
  });
});

