/**
 * Etapa 11: a skill, no formato Agent Skills (`SKILL.md`), dentro de um pacote HPS do tipo
 * `skill` (arquitetura v0.3 §6.15 e §8.3).
 *
 * O `SKILL.md` tem um cabeçalho YAML (entre linhas `---`) com o nome e a descrição, e o passo a
 * passo em Markdown. O agente vê só o nome e a descrição; o texto inteiro ele carrega quando a
 * etapa pede (a ferramenta `usar_skill`). Outros arquivos do pacote (modelos, referências) ele lê
 * pela mesma ferramenta.
 *
 * Uma skill é declarativa: não executa nada e não pede permissão. Quem usa ferramentas é o agente,
 * com as permissões dele.
 */
import { z } from "zod";
import type { Manifesto } from "./manifesto";
import { nomeDoPacote } from "./manifesto";
import { problemasDoZod, type Resultado, validarManifesto, type OpcoesDeValidacao } from "./validar";
import { satisfaz } from "./semver";

/** O nome da skill: minúsculas, números e hífen (sem hífen no começo, no fim ou repetido), até 64. */
export const NomeDeSkill = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use minúsculas, números e hífen, como pesquisa-com-fontes");

/** O cabeçalho do SKILL.md (os campos do formato Agent Skills). */
export const CabecalhoDeSkill = z.strictObject({
  name: NomeDeSkill,
  /** O que a skill faz e quando usar. É só isso que o agente vê antes de carregar. */
  description: z.string().trim().min(1, "não pode ficar vazia").max(1024),
  license: z.string().max(200).optional(),
  compatibility: z.string().max(500).optional(),
  metadata: z.record(z.string(), z.string()).optional(),
  /** Do formato Agent Skills; o hub ignora (as ferramentas são as do agente). */
  "allowed-tools": z.string().optional(),
});
export type CabecalhoDeSkill = z.infer<typeof CabecalhoDeSkill>;

/** O tamanho máximo do passo a passo (o texto que vai para a IA quando o agente carrega a skill). */
export const MAXIMO_DO_TEXTO_DA_SKILL = 20_000;

export interface SkillValidada {
  manifesto: Manifesto;
  cabecalho: CabecalhoDeSkill;
  texto: string;
}

/**
 * O pacote de skill inteiro: o manifesto, o cabeçalho (já lido do YAML) e o texto.
 * O nome da skill precisa ser o fim do id do pacote (`com.empresa.skill.<nome>`).
 */
export function validarPacoteDeSkill(manifesto: unknown, cabecalho: unknown, texto: string, opcoes: OpcoesDeValidacao = {}): Resultado<SkillValidada> {
  const m = validarManifesto(manifesto, opcoes);
  if (!m.valor) return { ok: false, problemas: m.problemas, avisos: m.avisos };
  const problemas = [...m.problemas];
  const avisos = m.avisos.filter((a) => !a.startsWith("pacotes do tipo"));
  if (m.valor.type !== "skill") return { ok: false, problemas: [...problemas, `manifest.json › type: esperado "skill", veio "${m.valor.type}"`], avisos };
  const onde = m.valor.entrypoint.skill ?? "SKILL.md";
  const c = CabecalhoDeSkill.safeParse(cabecalho);
  if (!c.success) return { ok: false, problemas: [...problemas, ...problemasDoZod(c.error, `${onde} (cabeçalho)`)], avisos };
  const nome = nomeDoPacote(m.valor);
  if (c.data.name !== nome) problemas.push(`${onde} › name: o nome "${c.data.name}" precisa ser igual ao fim do id do pacote ("${nome}")`);
  const corpo = texto.trim();
  if (!corpo) problemas.push(`${onde}: falta o passo a passo depois do cabeçalho`);
  if (corpo.length > MAXIMO_DO_TEXTO_DA_SKILL) {
    problemas.push(`${onde}: o texto tem ${corpo.length} caracteres; o máximo é ${MAXIMO_DO_TEXTO_DA_SKILL}. Leve o resto para outros arquivos do pacote`);
  }
  if (m.valor.permissions.length) avisos.push("manifest.json › permissions: uma skill não pede permissões; quem usa ferramentas é a IA da parte, com as dela");
  const deps = m.valor.dependencies;
  if (Object.keys(deps.tools).length || Object.keys(deps.integrations).length || Object.keys(deps.agents).length) {
    avisos.push("manifest.json › dependencies: nesta versão, uma skill só pode depender de outras skills; o resto é ignorado");
  }
  return { ok: problemas.length === 0, problemas, avisos, valor: { manifesto: m.valor, cabecalho: c.data, texto: corpo } };
}

/** O que a validação das skills da equipe precisa de cada pacote. */
export interface PacoteComSkills {
  pacote: string;
  /** Faixas pedidas: id do pacote de skill → faixa de versão. */
  skills: Readonly<Record<string, string>>;
}

/**
 * As skills da equipe: cada nome é único, e cada skill que um agente (ou outra skill) pede existe
 * numa versão que serve.
 */
export function validarSkillsDaEquipe(
  quemPede: readonly PacoteComSkills[],
  skills: readonly { id: string; nome: string; versao: string }[],
): Resultado<void> {
  const problemas: string[] = [];
  const porNome = new Map<string, string>();
  const porId = new Map<string, string>();
  for (const s of skills) {
    const dono = porNome.get(s.nome);
    if (dono) problemas.push(`${s.id}: o nome de skill "${s.nome}" já é de ${dono}.`);
    else porNome.set(s.nome, s.id);
    if (porId.has(s.id)) problemas.push(`${s.id}: este pacote de skill aparece duas vezes.`);
    porId.set(s.id, s.versao);
  }
  for (const { pacote, skills: pedidas } of quemPede) {
    for (const [id, faixa] of Object.entries(pedidas)) {
      const versao = porId.get(id);
      if (!versao) problemas.push(`${pacote}: pede a skill ${id}, que não está instalada.`);
      else if (!satisfaz(versao, faixa)) problemas.push(`${pacote}: pede a skill ${id} na faixa "${faixa}", e a instalada é a ${versao}.`);
    }
  }
  return { ok: problemas.length === 0, problemas, avisos: [] };
}
