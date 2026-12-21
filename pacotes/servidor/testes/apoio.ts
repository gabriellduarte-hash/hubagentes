/**
 * Apoio dos testes do servidor (D114): pastas temporárias, IAs de mentira e um hub de conversas
 * montado sem rede, sem cofre do sistema e sem as IAs de verdade.
 */
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CAPACIDADES_DOS_ADAPTADORES, adaptadorDaIa, type Provedor } from "@hubagentes/nucleo";
import { Banco } from "../src/banco";
import { criarCopias } from "../src/copias";
import type { IasDoHub } from "../src/ias";
import type { EntradaDoMotor, MotorDeExecucao, SaidaDoMotor } from "../src/motores";
import { criarPermissoes } from "../src/permissoes";
import { criarSessoes, type OpcoesSessoes, type Sessoes } from "../src/sessoes";

// Os testes nunca encostam no cofre do sistema: as chaves vão para um arquivo na pasta temporária.
process.env.HUBAGENTES_COFRE = "arquivo";

/** Pasta temporária com o caminho real (no Windows, sem o nome curto RUNNER~1; no macOS, com /private). */
export const pastaTemporaria = () => realpathSync.native(mkdtempSync(join(tmpdir(), "hubagentes-teste-")));

/** Espera uma condição (o hub trabalha em segundo plano). */
export async function ate<T>(ler: () => T, pronto: (v: T) => boolean, ms = 8000): Promise<T> {
  const fim = Date.now() + ms;
  for (;;) {
    const v = ler();
    if (pronto(v)) return v;
    if (Date.now() > fim) throw new Error(`não chegou: ${JSON.stringify(v, null, 1)?.slice(0, 2000)}`);
    await new Promise((r) => setTimeout(r, 15));
  }
}

/** O que a IA de mentira faz com cada pedido (o roteiro do teste). */
export type RoteiroFalso = (e: EntradaDoMotor, vez: number) => Promise<string | Partial<SaidaDoMotor>> | string | Partial<SaidaDoMotor>;

/** Uma IA de mentira: chama o roteiro do teste e devolve o texto, com os eventos de fim. */
export function motorFalso(provedor: Provedor, roteiro: RoteiroFalso): MotorDeExecucao & { pedidos: EntradaDoMotor[] } {
  const pedidos: EntradaDoMotor[] = [];
  const adaptador = adaptadorDaIa(provedor);
  return {
    pedidos,
    adaptador,
    capacidades: CAPACIDADES_DOS_ADAPTADORES[adaptador],
    ferramentas: adaptador === "chat" || adaptador === "claude" ? "nativas" : "gateway",
    async rodar(e) {
      pedidos.push(e);
      const r = await roteiro(e, pedidos.length);
      const saida: SaidaDoMotor = { texto: "", modelo: e.modelo || "falso", ms: 5, usos: [], tokens: { entrada: 10, saida: 5, chamadas: 1 }, ...(typeof r === "string" ? { texto: r } : r) };
      e.aoEvento?.({ tipo: "fim", texto: saida.texto });
      return saida;
    },
  };
}

/** Espera o sinal de parar (a IA "trabalhando" até alguém parar ou mandar recado). */
export const ateParar = (sinal: AbortSignal) =>
  new Promise<never>((_, falha) => {
    if (sinal.aborted) return falha(sinal.reason);
    sinal.addEventListener("abort", () => falha(new Error("parou")), { once: true });
  });

/** As IAs do hub, de mentira: só as que o teste conectou, cada uma com o seu motor. */
export function iasFalsas(motores: Partial<Record<Provedor, MotorDeExecucao>>, pastaVazia: string, principal?: Provedor): IasDoHub & { lembrados: string[] } {
  const todas = Object.keys(motores) as Provedor[];
  // D131: a ordem em que assumem: a principal, e depois as outras na ordem em que o teste passou.
  const conectadas = principal ? [principal, ...todas.filter((p) => p !== principal)] : todas;
  const lembrados: string[] = [];
  const falta = () => {
    throw new Error("não usado nos testes");
  };
  return {
    lembrados,
    estado: () => ({ conexoes: [], principal: undefined }) as unknown as ReturnType<IasDoHub["estado"]>,
    conectadas: () => conectadas,
    fila: () => conectadas.map((p) => ({ provedor: p, modelo: "" })),
    lembrarModelo: (p: Provedor, pedido: string, usado: string | undefined) => {
      lembrados.push(`${p}:${pedido || "padrão"}=${usado ?? ""}`);
    },
    definirModelo: falta,
    chaveDe: () => "chave-falsa",
    motorDe: (p: Provedor) => motores[p] ?? falta(),
    modeloPadrao: async (p: Provedor) => (CAPACIDADES_DOS_ADAPTADORES[adaptadorDaIa(p)].lacoProprio ? "padrão" : "modelo-falso"),
    principal: () => {
      const p = principal ?? conectadas[0];
      return p ? { provedor: p, modelo: "" } : undefined;
    },
    definirPrincipal: falta,
    conectar: falta,
    desconectar: falta,
    testar: falta,
    modelos: async () => [],
    detectar: falta,
    pastaVazia: () => pastaVazia,
  } as unknown as IasDoHub & { lembrados: string[] };
}

export interface AmbienteDeTeste {
  dados: string;
  casa: string;
  saidas: string;
  banco: Banco;
  sessoes: Sessoes;
}

/** Um hub de conversas numa pasta temporária, com as IAs que o teste passar. */
export function ambienteDeTeste(motores: Partial<Record<Provedor, MotorDeExecucao>>, extra: Partial<OpcoesSessoes> & { principal?: Provedor } = {}): AmbienteDeTeste {
  const casa = pastaTemporaria();
  const dados = join(casa, ".hubagentes");
  const saidas = join(casa, "Documentos", "hubagentes");
  const banco = new Banco(dados);
  const { principal, ...resto } = extra;
  const sessoes = criarSessoes({
    banco,
    ias: iasFalsas(motores, join(dados, "vazia"), principal),
    permissoes: criarPermissoes(dados, casa),
    copias: criarCopias({ dados }),
    pastaSaidas: saidas,
    esperas: [0, 0],
    ...resto,
  });
  return { dados, casa, saidas, banco, sessoes };
}
