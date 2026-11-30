/**
 * A equipe no navegador (etapa 10): o Vite embute os arquivos dos pacotes nativos como texto
 * no build (import.meta.glob com ?raw), e o núcleo valida cada pacote e a equipe como no hub.
 */
import { analisarPacoteDeAgente, type Arquetipo, type Catalogo, montarEquipe } from "@hubagentes/nucleo";

const RAIZ = "../../../../agentes-nativos/";
const arquivos = import.meta.glob<string>(
  ["../../../../agentes-nativos/*/manifest.json", "../../../../agentes-nativos/*/README.md", "../../../../agentes-nativos/*/agent/*"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
);

/** Os arquivos de cada pacote, pelo caminho relativo dentro dele. */
const porPacote = new Map<string, Map<string, string>>();
for (const [caminho, texto] of Object.entries(arquivos)) {
  const [pacote, ...resto] = caminho.slice(RAIZ.length).split("/");
  if (!pacote) continue;
  if (!porPacote.has(pacote)) porPacote.set(pacote, new Map());
  porPacote.get(pacote)!.set(resto.join("/"), texto);
}

export const catalogo: Catalogo = montarEquipe(
  [...porPacote.entries()].map(([pacote, mapa]) => analisarPacoteDeAgente({ ler: (c) => mapa.get(c) }, pacote, { nativo: true })),
);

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
