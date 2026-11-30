import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Tarefa } from "@hubagentes/nucleo";
import { carregarCatalogo, carregarPlanta, PASTA_EXEMPLOS } from "@hubagentes/nucleo/node";
import { Armazem } from "../src/armazem";

// Os testes nunca encostam no cofre do sistema: as chaves vão para um arquivo na pasta temporária.
process.env.HUBAGENTES_COFRE = "arquivo";

export const catalogo = await carregarCatalogo();
export const planta = await carregarPlanta(join(PASTA_EXEMPLOS, "papelaria.json"));

export const TAREFA: Tarefa = {
  id: "emails",
  nome: "E-mails do dia",
  descricao: "Triagem e respostas",
  agendamento: { tipo: "manual" },
  fuso: "America/Sao_Paulo",
  ativa: true,
  criada_em: new Date(2026, 10, 20, 9, 0).toISOString(),
  fluxo: planta.fluxo,
};

/** Pasta temporária com o caminho real (no Windows, sem o nome curto RUNNER~1; no macOS, com /private). */
export const pastaTemporaria = () => realpathSync.native(mkdtempSync(join(tmpdir(), "hubagentes-teste-")));

/** Armazém numa pasta temporária, já com o espaço da papelaria e uma tarefa. */
export function armazemDeTeste(): Armazem {
  const armazem = new Armazem(pastaTemporaria());
  armazem.substituir({ versao: 2, caderno: planta.caderno, agentes: planta.agentes, tarefas: [TAREFA] });
  return armazem;
}
