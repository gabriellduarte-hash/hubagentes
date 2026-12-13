/**
 * As receitas e as skills no navegador (etapa 10): o Vite embute os arquivos dos pacotes nativos
 * como texto no build (import.meta.glob com ?raw), e o núcleo valida cada pacote como no hub.
 * Etapa 11: as skills nativas vêm do mesmo jeito, com os arquivos de apoio.
 * D82: as receitas (os antigos cargos) são internas: só as nativas; de fora, só skills.
 */
import {
  analisarPacoteDeAgente,
  analisarPacoteDeSkill,
  type Arquetipo,
  type Catalogo,
  montarEquipe,
  nomeDoTrabalho as nomeDoTrabalhoDoNucleo,
  type PacoteDeSkill,
  type Skill,
  substituirCatalogo,
} from "@hubagentes/nucleo";

const RAIZ = "../../../../agentes-nativos/";
const arquivos = import.meta.glob<string>(
  ["../../../../agentes-nativos/*/manifest.json", "../../../../agentes-nativos/*/README.md", "../../../../agentes-nativos/*/agent/*"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
);
const RAIZ_SKILLS = "../../../../skills-nativas/";
const arquivosDasSkills = import.meta.glob<string>(
  ["../../../../skills-nativas/*/**/*.md", "../../../../skills-nativas/*/**/*.txt", "../../../../skills-nativas/*/manifest.json"],
  { query: "?raw", import: "default", eager: true },
);

/** Os arquivos de cada pacote, pelo caminho relativo dentro dele. */
function porPacote(lidos: Record<string, string>, raiz: string): Map<string, Map<string, string>> {
  const mapa = new Map<string, Map<string, string>>();
  for (const [caminho, texto] of Object.entries(lidos)) {
    const [pacote, ...resto] = caminho.slice(raiz.length).split("/");
    if (!pacote) continue;
    if (!mapa.has(pacote)) mapa.set(pacote, new Map());
    mapa.get(pacote)!.set(resto.join("/"), texto);
  }
  return mapa;
}

const nativosDeReceita = [...porPacote(arquivos, RAIZ).entries()].map(([pacote, mapa]) =>
  analisarPacoteDeAgente({ ler: (c) => mapa.get(c) }, pacote, { nativo: true }),
);

const nativosDeSkill = [...porPacote(arquivosDasSkills, RAIZ_SKILLS).entries()].map(([pacote, mapa]) =>
  analisarPacoteDeSkill({ ler: (c) => mapa.get(c), listar: () => [...mapa.keys()] }, pacote, { nativo: true }),
);

export const catalogo: Catalogo = montarEquipe(nativosDeReceita, nativosDeSkill);

const emOrdemDeNome = (lista: Iterable<Skill>) => [...lista].sort((a, b) => a.nome.localeCompare(b.nome));

/** As skills instaladas, em ordem de nome. */
export const skillsInstaladas: Skill[] = emOrdemDeNome(catalogo.skills?.values() ?? []);

/** Ordem das listas: a receita geral primeiro, depois as mais usadas. */
const ORDEM = [
  "assistente-geral",
  "pesquisador",
  "analista-dados",
  "desenvolvedor",
  "criador-conteudo",
  "estrategista",
  "revisor-qualidade",
  "investigador-tecnico",
];

const posicao = (id: string) => {
  const i = ORDEM.indexOf(id);
  return i === -1 ? ORDEM.length : i;
};

const emOrdem = (lista: Iterable<Arquetipo>) => [...lista].sort((a, b) => posicao(a.id) - posicao(b.id) || a.nome.localeCompare(b.nome));

/** As receitas de trabalho (o tipo de cada parte), na ordem das listas. */
export const receitas: Arquetipo[] = emOrdem(catalogo.values());

/** Os arquivos de um pacote instalado, como o hub manda (GET /api/pacotes/conteudo). */
export interface ConteudoDePacote {
  id: string;
  tipo: "agent" | "skill";
  arquivos: Record<string, string>;
}

/**
 * Etapa 12: o catálogo com as skills que a pessoa instalou. O painel valida cada pacote como o
 * hub (mesmo núcleo) e troca o conteúdo das listas no lugar: quem já importou `catalogo`,
 * `receitas` e `skillsInstaladas` vê o catálogo novo. Se algo não fechar (painel e hub em versões
 * diferentes), ficam só as nativas. D82: pacote de agente (de um hub antigo) é ignorado.
 */
export function aplicarExtensoes(conteudos: readonly ConteudoDePacote[]): { ok: boolean; erro?: string } {
  const skills: PacoteDeSkill[] = [];
  let novo: Catalogo;
  let erro: string | undefined;
  try {
    for (const p of conteudos) {
      if (p.tipo !== "skill") continue;
      skills.push(analisarPacoteDeSkill({ ler: (c: string) => p.arquivos[c], listar: () => Object.keys(p.arquivos) }, p.id, { nativo: false }));
    }
    novo = montarEquipe(nativosDeReceita, [...nativosDeSkill, ...skills]);
  } catch (e) {
    erro = e instanceof Error ? e.message : String(e);
    novo = montarEquipe(nativosDeReceita, nativosDeSkill);
  }
  substituirCatalogo(catalogo, novo);
  receitas.splice(0, receitas.length, ...emOrdem(catalogo.values()));
  skillsInstaladas.splice(0, skillsInstaladas.length, ...emOrdemDeNome(catalogo.skills?.values() ?? []));
  return erro ? { ok: false, erro } : { ok: true };
}

/** D82: o nome do tipo de trabalho para a tela ("Dados e planilhas"); a lista mora no núcleo. */
export const nomeDoTrabalho = (receita: string | undefined): string => nomeDoTrabalhoDoNucleo(receita, receita ? catalogo.get(receita)?.nome : undefined);
