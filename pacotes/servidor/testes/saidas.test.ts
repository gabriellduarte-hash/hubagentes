import { readFileSync } from "node:fs";
import { basename } from "node:path";
import type { Vida } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { salvarConclusoes } from "../src/saidas";
import { pastaTemporaria } from "./apoio";

describe("arquivos das saídas", () => {
  it("saída com destinatário ganha também um rascunho de e-mail com o anexo", () => {
    const em = "2026-11-24T15:30:00.000Z";
    const vida: Vida = {
      eventos: [
        {
          id: "e1",
          em,
          tipo: "concluida",
          autor: "sistema",
          texto: "Execução #1 concluída.",
          execucao_id: "r1",
          dados: {
            saidas: [
              { no_id: "resultado", rotulo: "Documento revisado", formato: "documento", conteudo: "# Texto revisado", enviar_para: "eu@exemplo.com" },
            ],
          },
        },
      ],
      rodadas: [{ id: "r1", numero: 1, gatilho: "manual", iniciada_em: em, terminada_em: em, estado: "concluida" }],
    };
    const nova = salvarConclusoes(vida, { nome: "Pedidos para Dot" }, pastaTemporaria());
    const arquivos = nova.eventos[0]!.dados!.arquivos as string[];
    expect(arquivos.map((c) => basename(c))).toEqual(["Documento revisado.docx", "Documento revisado.md", "Documento revisado - e-mail.eml"]);
    const eml = readFileSync(arquivos[2]!, "utf8");
    expect(eml).toContain("To: eu@exemplo.com");
    expect(eml).toContain("filename*=UTF-8''Documento%20revisado.docx");
  });
});
