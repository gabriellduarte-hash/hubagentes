/**
 * Porta de entrada dos dados que vêm de fora: texto ou JSON viram objetos validados,
 * ou um ErroHub dizendo exatamente o que está errado. Funciona no navegador e no Node.
 */
import { parse } from "yaml";
import { Arquetipo, Execucao, Planta } from "./esquema";
import { ErroHub } from "./erros";
import { migrarExecucao, migrarPlanta } from "./migracao";

export function analisarArquetipo(textoYaml: string, origem = "arquétipo"): Arquetipo {
  let dados: unknown;
  try {
    dados = parse(textoYaml);
  } catch (erro) {
    throw new ErroHub(`${origem}: o YAML não pôde ser lido`, [erro instanceof Error ? erro.message : String(erro)]);
  }
  const r = Arquetipo.safeParse(dados);
  if (!r.success) throw ErroHub.deZod(`${origem}: cargo inválido`, r.error);
  return r.data;
}

/** Uma planta de antes da D82 (com agentes) é migrada antes de validar. */
export function analisarPlanta(dados: unknown, origem = "planta"): Planta {
  const r = Planta.safeParse(migrarPlanta(dados));
  if (!r.success) throw ErroHub.deZod(`${origem}: planta inválida`, r.error);
  return r.data;
}

export function analisarExecucao(dados: unknown, origem = "execução"): Execucao {
  const r = Execucao.safeParse(migrarExecucao(dados));
  if (!r.success) throw ErroHub.deZod(`${origem}: execução inválida`, r.error);
  return r.data;
}
