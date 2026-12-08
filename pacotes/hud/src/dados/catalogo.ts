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

const nativosDeAgente = [...porPacote(arquivos, RAIZ).entries()].map(([pacote, mapa]) =>
  analisarPacoteDeAgente({ ler: (c) => mapa.get(c) }, pacote, { nativo: true }),
);

const nativosDeSkill = [...porPacote(arquivosDasSkills, RAIZ_SKILLS).entries()].map(([pacote, mapa]) =>
  analisarPacoteDeSkill({ ler: (c) => mapa.get(c), listar: () => [...mapa.keys()] }, pacote, { nativo: true }),
);

/**
 * Os pacotes de agente da equipe (o manifesto vai na página do agente: versão e permissões).
 * Etapa 12: os nativos e, com o hub, os que a pessoa instalou (pacote.nativo diz quem é quem).
 */
export const pacotesDeAgente: PacoteDeAgente[] = [...nativosDeAgente];

export const catalogo: Catalogo = montarEquipe(nativosDeAgente, nativosDeSkill);

const emOrdemDeNome = (lista: Iterable<Skill>) => [...lista].sort((a, b) => a.nome.localeCompare(b.nome));

/** As skills instaladas, em ordem de nome. */
export const skillsInstaladas: Skill[] = emOrdemDeNome(catalogo.skills?.values() ?? []);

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

const emOrdemDaGaleria = (lista: Iterable<Arquetipo>) => [...lista].sort((a, b) => posicao(a.id) - posicao(b.id) || a.nome.localeCompare(b.nome));

export const cargos: Arquetipo[] = emOrdemDaGaleria(catalogo.values());

/** Os arquivos de um pacote instalado, como o hub manda (GET /api/pacotes/conteudo). */
export interface ConteudoDePacote {
  id: string;
  tipo: "agent" | "skill";
  arquivos: Record<string, string>;
}

/**
 * Etapa 12: a equipe com os pacotes que a pessoa instalou. O painel valida cada pacote e a
 * equipe inteira como o hub (mesmo núcleo) e troca o conteúdo das listas no lugar: quem já
 * importou `catalogo`, `cargos`, `pacotesDeAgente` e `skillsInstaladas` vê a equipe nova.
 * Se algo não fechar (painel e hub em versões diferentes), fica só a equipe nativa.
 */
export function aplicarExtensoes(conteudos: readonly ConteudoDePacote[]): { ok: boolean; erro?: string } {
  const agentes: PacoteDeAgente[] = [];
  const skills: PacoteDeSkill[] = [];
  let novo: Catalogo;
  let erro: string | undefined;
  try {
    for (const p of conteudos) {
      const leitor = { ler: (c: string) => p.arquivos[c], listar: () => Object.keys(p.arquivos) };
      if (p.tipo === "agent") agentes.push(analisarPacoteDeAgente(leitor, p.id, { nativo: false }));
      else skills.push(analisarPacoteDeSkill(leitor, p.id, { nativo: false }));
    }
    novo = montarEquipe([...nativosDeAgente, ...agentes], [...nativosDeSkill, ...skills]);
  } catch (e) {
    erro = e instanceof Error ? e.message : String(e);
    agentes.length = 0;
    novo = montarEquipe(nativosDeAgente, nativosDeSkill);
  }
  substituirCatalogo(catalogo, novo);
  pacotesDeAgente.splice(0, pacotesDeAgente.length, ...nativosDeAgente, ...agentes);
  cargos.splice(0, cargos.length, ...emOrdemDaGaleria(catalogo.values()));
  skillsInstaladas.splice(0, skillsInstaladas.length, ...emOrdemDeNome(catalogo.skills?.values() ?? []));
  return erro ? { ok: false, erro } : { ok: true };
}

/** O cargo veio de um pacote instalado pela pessoa (não é da equipe nativa)? */
export const cargoDeFora = (cargoId: string) => pacotesDeAgente.some((p) => !p.nativo && p.agente.id === cargoId);
