/**
 * Os personagens da equipe, desenhados em SVG (silhuetas chapadas, no estilo dos desenhos
 * do Gabriel) e animados só com CSS (estilos.css, seção "Personagens").
 *
 * Cada parte que se mexe tem classe própria: olhos (.p-olho) piscam sozinhos; o gesto de
 * cada um (antena, engrenagem, mira...) aparece ao passar o mouse no cartão e fica em
 * loop quando o agente está trabalhando (data-estado="trabalhando").
 *
 * O corpo usa currentColor (a tinta) e os "furos" (olhos, miolo) usam a cor do fundo do
 * avatar (--olho, que por padrão é o --tom do cargo).
 */
import { Bot } from "lucide-react";
import type { ReactNode } from "react";
import { catalogo } from "../dados/catalogo";

export type EstadoPersonagem = "parado" | "trabalhando";

const olhos = (y: number, xs: [number, number], l = 5, a = 6) =>
  xs.map((x) => <rect key={x} className="p-olho" x={x} y={y} width={l} height={a} rx={1.3} />);

/** Os desenhos, num quadro de 48×48. */
const DESENHOS: Record<string, () => ReactNode> = {
  // Fantasminha: cuida da caixa de entrada em silêncio.
  nix: () => (
    <g className="p-corpo">
      <path d="M9 40V23a15 15 0 0 1 30 0v17q0 2-2 2H11q-2 0-2-2Z" />
      {olhos(21, [17, 26])}
    </g>
  ),
  // Robô de uma antena: sintonizado no cliente.
  patch: () => (
    <g className="p-corpo">
      <rect x="22.6" y="10" width="2.8" height="10" rx="1" />
      <circle className="p-bola" cx="24" cy="8.5" r="4.5" />
      <rect x="7" y="19" width="34" height="22" rx="11" />
      {olhos(26.5, [15.5, 27.5])}
    </g>
  ),
  // Brilho de quatro pontas: o texto que chama atenção.
  glitch: () => (
    <path
      className="p-brilho"
      d="M24 5c1.6 11.5 7.5 17.4 19 19-11.5 1.6-17.4 7.5-19 19-1.6-11.5-7.5-17.4-19-19 11.5-1.6 17.4-7.5 19-19Z"
    />
  ),
  // Robô de duas antenas: confere cada número.
  byte: () => (
    <g className="p-corpo">
      <g className="p-antena p-antena-e">
        <path d="M15 20 12 10" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <circle cx="12" cy="9" r="3.6" />
      </g>
      <g className="p-antena p-antena-d">
        <path d="M33 20 36 10" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <circle cx="36" cy="9" r="3.6" />
      </g>
      <rect x="7" y="19" width="34" height="22" rx="7" />
      {olhos(27, [15, 28])}
    </g>
  ),
  // Pirâmide em camadas: níveis da equipe e a estrela nova no topo.
  nova: () => (
    <g className="p-corpo" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round">
      <path className="p-topo" d="M24 7.5 28.2 13.5h-8.4Z" />
      <path className="p-meio" d="M17.6 18.5h12.8l2.4 4.8H15.2Z" />
      <path d="M12.6 28h22.8l6.1 11.5h-35Z" />
    </g>
  ),
  // Engrenagem: mantém o projeto girando.
  hex: () => (
    <g className="p-engrenagem">
      {[0, 45, 90, 135, 180, 225, 270, 315].map((g) => (
        <rect key={g} x="20.5" y="5" width="7" height="9" rx="1.8" transform={`rotate(${g} 24 24)`} />
      ))}
      <circle cx="24" cy="24" r="12.8" />
      <circle className="p-furo" cx="24" cy="24" r="5.2" />
    </g>
  ),
  // Nuvem: procura em todo canto.
  quark: () => (
    <g className="p-corpo">
      <circle cx="17" cy="27" r="8.5" />
      <circle cx="27" cy="21" r="11" />
      <circle cx="35" cy="28.5" r="7" />
      <rect x="8.5" y="27" width="33.5" height="12.5" rx="6.2" />
    </g>
  ),
  // Mira: foco em cada detalhe (e "dot" é o ponto final).
  dot: () => (
    <g className="p-corpo">
      <g fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="square">
        <path className="p-canto p-canto-1" d="M7.5 15V7.5H15" />
        <path className="p-canto p-canto-2" d="M33 7.5h7.5V15" />
        <path className="p-canto p-canto-3" d="M7.5 33v7.5H15" />
        <path className="p-canto p-canto-4" d="M40.5 33v7.5H33" />
      </g>
      <g className="p-miolo">
        <rect x="16" y="16" width="16" height="16" rx="7" />
        <rect className="p-furo" x="20.6" y="20.6" width="6.8" height="6.8" rx="3" />
      </g>
    </g>
  ),
  // O próprio hub: passa a vez de um para o outro e volta para você.
  loop: () => (
    <g className="p-corpo">
      <rect x="3" y="13" width="42" height="22" rx="11" />
      <g className="p-olhar">{olhos(20, [15, 27], 6, 8)}</g>
    </g>
  ),
};

/** Chave do desenho de um cargo: o nome do personagem em minúsculas ("nix"). */
export const chaveDoCargo = (cargoId?: string): string | undefined =>
  cargoId ? catalogo.get(cargoId)?.personagem.nome.toLowerCase() : undefined;

export function Personagem(props: {
  /** id do cargo (assistente-executivo...). */
  cargo?: string | undefined;
  /** Ou o desenho direto, como "loop" (o hub). */
  quem?: string;
  tamanho?: number;
  estado?: EstadoPersonagem;
}) {
  const chave = props.quem ?? chaveDoCargo(props.cargo);
  const desenho = chave ? DESENHOS[chave] : undefined;
  const tamanho = props.tamanho ?? 20;
  if (!desenho) return <Bot size={tamanho} strokeWidth={1.75} aria-hidden />;
  return (
    <svg
      className={`personagem p-${chave}`}
      viewBox="0 0 48 48"
      width={tamanho}
      height={tamanho}
      fill="currentColor"
      data-estado={props.estado ?? "parado"}
      aria-hidden="true"
      focusable="false"
    >
      {desenho()}
    </svg>
  );
}
