/**
 * Etapa 14: o simulador do hub (`hubagentes testar`). Testa um pacote como o hub vai usar, sem
 * tocar nos dados de nenhum hub e sem IA:
 *
 * - todo tipo: confere como o `validar` (o pacote, a equipe com os nativos e as skills);
 * - agent: monta a equipe e mostra as instruções que a IA recebe, como o hub monta;
 * - skill: mostra o que o agente vê antes de carregar e o que a ferramenta usar_skill devolve;
 * - tool e integration: roda o código com as mesmas barreiras do hub (o mesmo isolado.ts), numa
 *   pasta de dados temporária, confere as ferramentas declaradas e roda os casos de
 *   `testes/*.json` (ou os que vierem nas opções).
 */
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type AcessoDaFerramenta } from "@hubagentes/contratos";
import { Caderno, linhasDasSkills, montarEquipe, montarInstrucoes, novoAgenteDoCargo, type PacoteDeCodigo, skillsDoAgente, textoDaSkill } from "@hubagentes/nucleo";
import { arquivosDaPasta } from "@hubagentes/nucleo/node";
import { z } from "zod";
import { criarCodigoDasExtensoes, idDaFerramentaDeExtensao, type Isolamento, sondarIsolamento } from "./isolado";
import { ehAgente, ehCodigo, ehSkill, type Linha, lerPacoteDaPasta, type PacoteLido, validarPastas } from "./pasta";

/** Um caso de teste (`testes/*.json`: um caso ou uma lista). */
export const CasoDeTeste = z.strictObject({
  nome: z.string().optional(),
  ferramenta: z.string().min(1),
  entrada: z.record(z.string(), z.unknown()).default({}),
  espera: z
    .strictObject({
      /** A resposta (ou o erro) tem este texto (sem diferença de maiúsculas). */
      contem: z.union([z.string(), z.array(z.string())]).optional(),
      /** A resposta não tem este texto. */
      nao_contem: z.union([z.string(), z.array(z.string())]).optional(),
      /** A chamada termina em erro (padrão: não). */
      erro: z.boolean().default(false),
    })
    .default({ erro: false }),
});
export type CasoDeTeste = z.input<typeof CasoDeTeste>;

export interface ResultadoDoCaso {
  nome: string;
  ferramenta: string;
  ok: boolean;
  /** A chamada terminou em erro. */
  erro: boolean;
  resposta: string;
  /** Por que o caso falhou. */
  problema?: string;
  ms: number;
}

export interface RelatorioDoTeste {
  ok: boolean;
  pacote?: { id: string; nome: string; versao: string; tipo: string };
  linhas: Linha[];
  casos: ResultadoDoCaso[];
  /** Agent: as instruções que a IA recebe. Skill: o que o usar_skill devolve. */
  texto?: string;
  isolamento?: Isolamento;
}

export interface OpcoesDoTeste {
  /** Outras pastas que entram junto (um agente e a skill dele, por exemplo). */
  outras?: readonly string[];
  /** As credenciais do teste, pelo id da credencial (nunca num arquivo do pacote). */
  credenciais?: Readonly<Record<string, string>>;
  /** Endereços liberados só no teste (um servidor de mentira no computador, por exemplo). */
  redeExtra?: readonly string[];
  /** Os casos (padrão: os arquivos testes/*.json do pacote). */
  casos?: readonly CasoDeTeste[];
  /** O Node que roda o código (padrão: o atual). */
  node?: readonly string[];
  /** Para os testes do SDK: finge o que o computador garante. */
  isolamento?: Isolamento;
  /** Avisa cada caso assim que termina (a linha de comando mostra na hora). */
  aoCaso?: (caso: ResultadoDoCaso) => void;
}

const lista = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const COMO_PEDE: Record<AcessoDaFerramenta, string> = { ler: "roda sozinho", escrever: "a pessoa aprova cada uso", enviar: "a pessoa aprova cada uso" };

/** Os casos de `testes/*.json`, lidos de dentro do pacote. */
export function casosDoPacote(pasta: string): { casos: z.output<typeof CasoDeTeste>[]; problemas: string[] } {
  const arquivos = arquivosDaPasta(resolve(pasta));
  const casos: z.output<typeof CasoDeTeste>[] = [];
  const problemas: string[] = [];
  for (const nome of arquivos.listar().filter((n) => /^testes\/[^/]+\.json$/.test(n)).sort()) {
    let dados: unknown;
    try {
      dados = JSON.parse(arquivos.ler(nome) ?? "");
    } catch {
      problemas.push(`${nome}: não é um JSON válido`);
      continue;
    }
    (Array.isArray(dados) ? dados : [dados]).forEach((d, i) => {
      const r = CasoDeTeste.safeParse(d);
      if (r.success) casos.push({ ...r.data, nome: r.data.nome ?? `${nome} #${i + 1}` });
      else problemas.push(...r.error.issues.map((x) => `${nome} #${i + 1}${x.path.length ? ` › ${x.path.join(".")}` : ""}: ${x.message}`));
    });
  }
  return { casos, problemas };
}

/** Confere a resposta de um caso contra o que ele espera. */
function conferir(caso: z.output<typeof CasoDeTeste>, erro: boolean, resposta: string): string | undefined {
  if (erro !== caso.espera.erro) return caso.espera.erro ? "esperava um erro, e a chamada deu certo" : "a chamada deu erro";
  const baixa = resposta.toLowerCase();
  const falta = lista(caso.espera.contem).find((t) => !baixa.includes(t.toLowerCase()));
  if (falta !== undefined) return `a resposta não tem "${falta}"`;
  const sobra = lista(caso.espera.nao_contem).find((t) => baixa.includes(t.toLowerCase()));
  if (sobra !== undefined) return `a resposta tem "${sobra}"`;
  return undefined;
}

async function testarCodigo(p: PacoteDeCodigo, pasta: string, opcoes: OpcoesDoTeste, linhas: Linha[]): Promise<{ casos: ResultadoDoCaso[]; isolamento: Isolamento }> {
  const node = opcoes.node ?? [process.execPath];
  const isolamento = opcoes.isolamento ?? sondarIsolamento(node);
  const def = p.definicao;
  const casos: ResultadoDoCaso[] = [];
  linhas.push({
    ok: isolamento.arquivos,
    texto: isolamento.arquivos
      ? `isolamento: pastas, tempo e memória pelo Node; rede ${isolamento.redeDoSistema ? "cortada pelo sistema quando não declarada e " : ""}conferida pela guarda dentro do processo`
      : "isolamento: este Node não tem o modelo de permissões (--permission); o hub não roda código de pacote aqui",
  });
  if (!isolamento.arquivos) return { casos, isolamento };

  const credenciais = { ...(opcoes.credenciais ?? {}) };
  for (const id of Object.keys(credenciais)) {
    if (!def.credenciais.some((c) => c.id === id)) linhas.push({ ok: false, texto: `credencial ${id}: o codigo.yaml não declara esta credencial` });
  }
  for (const c of def.credenciais) {
    linhas.push(
      credenciais[c.id]
        ? { ok: true, texto: `credencial ${c.id}: vai na variável ${c.variavel}` }
        : { ok: true, texto: `credencial ${c.id}: não foi dada (--credencial ${c.id}=valor); a variável ${c.variavel} fica vazia` },
    );
  }
  const redeExtra = [...(opcoes.redeExtra ?? [])].filter((r) => !def.rede.includes(r));
  if (redeExtra.length) linhas.push({ ok: true, texto: `rede liberada só neste teste: ${redeExtra.join(", ")}` });

  const dados = mkdtempSync(join(tmpdir(), "hubagentes-teste-"));
  const codigo = criarCodigoDasExtensoes({
    pastaDados: dados,
    credencial: (_pacote, id) => credenciais[id] || undefined,
    pacotes: () => [
      {
        id: p.manifesto.id,
        nome: p.manifesto.name,
        versao: p.manifesto.version,
        pasta: realpathSync(resolve(pasta)),
        definicao: { ...def, rede: [...def.rede, ...redeExtra] },
        cargos: ["teste"],
      },
    ],
    node,
    isolamento,
  });
  try {
    const achadas = await codigo.ferramentas("teste");
    const problema = codigo.problemas()[p.manifesto.id];
    if (!achadas.length && problema) {
      linhas.push({ ok: false, texto: `o código não ligou`, detalhes: [problema] });
      return { casos, isolamento };
    }
    for (const f of def.ferramentas) {
      const achada = achadas.find((a) => a.nomeOriginal === f.nome);
      linhas.push(
        achada
          ? { ok: true, texto: `ferramenta ${f.nome} (${f.acesso}: ${COMO_PEDE[f.acesso]}): ${f.titulo}` }
          : { ok: false, texto: `ferramenta ${f.nome}: o codigo.yaml declara, mas o servidor não tem` },
      );
    }
    const doArquivo = opcoes.casos ? { casos: opcoes.casos.map((c, i) => ({ ...CasoDeTeste.parse(c), nome: c.nome ?? `caso ${i + 1}` })), problemas: [] } : casosDoPacote(pasta);
    for (const x of doArquivo.problemas) linhas.push({ ok: false, texto: x });
    if (!doArquivo.casos.length && !doArquivo.problemas.length) {
      linhas.push({ ok: true, texto: "sem casos de teste: crie testes/*.json com { ferramenta, entrada, espera }" });
    }
    for (const caso of doArquivo.casos) {
      const inicio = Date.now();
      let erro = false;
      let resposta: string;
      if (!def.ferramentas.some((f) => f.nome === caso.ferramenta)) {
        const r: ResultadoDoCaso = { nome: caso.nome!, ferramenta: caso.ferramenta, ok: false, erro: true, resposta: "", problema: `a ferramenta ${caso.ferramenta} não está no codigo.yaml`, ms: 0 };
        casos.push(r);
        opcoes.aoCaso?.(r);
        continue;
      }
      try {
        resposta = await codigo.chamar(idDaFerramentaDeExtensao(p.manifesto.id, caso.ferramenta), caso.entrada);
      } catch (e) {
        erro = true;
        resposta = e instanceof Error ? e.message : String(e);
      }
      const problemaDoCaso = conferir(caso, erro, resposta);
      const r: ResultadoDoCaso = { nome: caso.nome!, ferramenta: caso.ferramenta, ok: !problemaDoCaso, erro, resposta, ms: Date.now() - inicio, ...(problemaDoCaso ? { problema: problemaDoCaso } : {}) };
      casos.push(r);
      opcoes.aoCaso?.(r);
    }
    return { casos, isolamento };
  } finally {
    await codigo.fechar();
    rmSync(dados, { recursive: true, force: true });
  }
}

/** Testa o pacote de uma pasta como o hub vai usar. Não lança: os problemas vêm no relatório. */
export async function testarPacote(pasta: string, opcoes: OpcoesDoTeste = {}): Promise<RelatorioDoTeste> {
  const validacao = await validarPastas([pasta, ...(opcoes.outras ?? [])]);
  const linhas = [...validacao.linhas];
  let p: PacoteLido;
  try {
    p = lerPacoteDaPasta(pasta);
  } catch {
    return { ok: false, linhas, casos: [] };
  }
  const pacote = { id: p.manifesto.id, nome: p.manifesto.name, versao: p.manifesto.version, tipo: p.manifesto.type };
  if (!validacao.ok) return { ok: false, pacote, linhas, casos: [] };

  if (ehCodigo(p)) {
    const { casos, isolamento } = await testarCodigo(p, pasta, opcoes, linhas);
    const ok = linhas.every((l) => l.ok) && casos.every((c) => c.ok);
    return { ok, pacote, linhas, casos, isolamento };
  }
  if (ehAgente(p)) {
    const catalogo = montarEquipe(validacao.agentes, validacao.skills);
    const agente = novoAgenteDoCargo(p.agente);
    const skills = skillsDoAgente(catalogo, agente);
    const montado = montarInstrucoes(p.agente, agente, Caderno.parse({}), skills);
    const a = p.agente;
    linhas.push({
      ok: true,
      texto: `agente ${a.personagem.nome} (${a.nome}): ${a.capacidades.length} capacidade(s), ${a.ferramentas.length} ferramenta(s), ${skills.length} skill(s), ${a.perguntas.length} pergunta(s) para a pessoa`,
      detalhes: [`capacidades: ${a.capacidades.join(", ")}`, ...(a.ferramentas.length ? [`ferramentas: ${a.ferramentas.join(", ")}`] : []), ...(skills.length ? [`skills: ${skills.map((s) => s.nome).join(", ")}`] : [])],
    });
    return { ok: true, pacote, linhas, casos: [], texto: montado.texto };
  }
  if (ehSkill(p)) {
    const s = validacao.registro?.get(p.cabecalho.name);
    if (!s) return { ok: false, pacote, linhas, casos: [] };
    linhas.push({
      ok: true,
      texto: `skill ${s.nome}: ${s.texto.length} caractere(s), ${Object.keys(s.arquivos).length} arquivo(s) de apoio; ${s.cargos.length ? `usada por padrão por ${s.cargos.join(", ")}` : "nenhum agente pede ainda"}`,
      detalhes: [
        "o agente vê antes de carregar:",
        ...linhasDasSkills([s]).slice(-1),
        ...(s.cargos.length ? [] : [`para um agente usar por padrão, ponha no manifest.json dele: "dependencies": { "skills": { "${s.id}": "^${s.versao}" } }`]),
      ],
    });
    return { ok: true, pacote, linhas, casos: [], texto: textoDaSkill(s) };
  }
  return { ok: true, pacote, linhas, casos: [] };
}
