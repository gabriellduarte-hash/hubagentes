/**
 * A equipe no navegador (etapa 10): o Vite embute os arquivos dos pacotes nativos como texto
 * no build (import.meta.glob com ?raw), e o núcleo valida cada pacote e a equipe como no hub.
 * Etapa 11: as skills nativas vêm do mesmo jeito, com os arquivos de apoio.
 */
import {
  analisarPacoteDeAgente,
  analisarPacoteDeSkill,
  type Arquetipo,
  type Catalogo,
  montarEquipe,
  type PacoteDeAgente,
  type Skill,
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

/** Os pacotes de agente nativos (o manifesto vai na página do agente: versão e permissões). */
export const pacotesDeAgente: PacoteDeAgente[] = [...porPacote(arquivos, RAIZ).entries()].map(([pacote, mapa]) =>
  analisarPacoteDeAgente({ ler: (c) => mapa.get(c) }, pacote, { nativo: true }),
);

const pacotesDeSkill = [...porPacote(arquivosDasSkills, RAIZ_SKILLS).entries()].map(([pacote, mapa]) =>
  analisarPacoteDeSkill({ ler: (c) => mapa.get(c), listar: () => [...mapa.keys()] }, pacote, { nativo: true }),
);

export const catalogo: Catalogo = montarEquipe(pacotesDeAgente, pacotesDeSkill);

/** As skills instaladas, em ordem de nome. */
export const skillsInstaladas: Skill[] = [...(catalogo.skills?.values() ?? [])].sort((a, b) => a.nome.localeCompare(b.nome));

/** Ordem da galeria (D22): a porta de entrada (Dot) e o MVP primeiro, depois o resto da equipe. */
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

export const cargos: Arquetipo[] = [...catalogo.values()].sort(
  (a, b) => posicao(a.id) - posicao(b.id) || a.nome.localeCompare(b.nome),
);
