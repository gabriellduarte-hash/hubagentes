/** O símbolo do app (◈), os sinais das etapas e os ícones de linha do menu. */

/** ◈: um losango com outro dentro. Enquanto uma IA pensa, o de dentro pulsa. */
export function Simbolo(props: { tam?: number; vivo?: boolean }) {
  const tam = props.tam ?? 20;
  return (
    <svg className={`simbolo${props.vivo ? " vivo" : ""}`} width={tam} height={tam} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 1.6 18.4 10 10 18.4 1.6 10Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path className="miolo" d="M10 6 14 10 10 14 6 10Z" fill="currentColor" />
    </svg>
  );
}

export function Girando(props: { tam?: number }) {
  const tam = props.tam ?? 14;
  return (
    <svg className="gira" width={tam} height={tam} viewBox="0 0 14 14" fill="none" strokeWidth="2" aria-hidden="true">
      <circle cx="7" cy="7" r="5.5" stroke="currentColor" opacity="0.3" />
      <path d="M7 1.5A5.5 5.5 0 0 1 12.5 7" stroke="var(--vivo)" strokeLinecap="round" />
    </svg>
  );
}

const DESENHOS = {
  nova: "M10 4v12M4 10h12",
  conversas: "M3.5 5.5h13v8.5H9l-3.5 3v-3h-2z",
  projetos: "M2.5 5.5h5l1.6 2h8.4v8.5h-15z",
  agendado: "M10 3a7 7 0 1 0 .01 0M10 6.2V10l2.6 1.8",
  ias: "M6 6h8v8H6zM8 3v3M12 3v3M8 14v3M12 14v3M3 8h3M3 12h3M14 8h3M14 12h3",
  ferramentas: "M3.5 3.5h5v5h-5zM3.5 11.5h5v5h-5zM11.5 11.5h5v5h-5zM14 3.2v5.6M11.2 6h5.6",
  skills: "M5.5 3.5h9v13L10 13.4l-4.5 3.1zM8 7h4",
  tema: "M10 3a7 7 0 1 0 .01 0M10 3v14",
  email: "M2.5 4.5h15v11h-15zM2.5 5.5l7.5 6 7.5-6",
  busca: "M8.8 3.2a5.6 5.6 0 1 0 .01 0M13 13l4 4",
  comando: "M4 5.5 8.5 10 4 14.5M10.5 14.5H16",
  fechar: "M5 5l10 10M15 5 5 15",
  instrucoes: "M5 3.5h10v13H5zM7.8 7.2h4.4M7.8 10h4.4M7.8 12.8h2.4",
  contexto: "M10 3.2 16.8 7 10 10.8 3.2 7zM3.2 10.4 10 14.2l6.8-3.8M3.2 13.6l6.8 3.8 6.8-3.8",
  conversa: "M3.5 5.5h13v8.5H9l-3.5 3v-3h-2z",
  // D131: as ações das listas (IAs e Ferramentas), em contorno como o menu.
  testar: "M2.5 10.5h3.2l2-5 4 9 2-4h3.8",
  principal: "M4.5 3.5h11M10 16.5V7.5M6.2 11.2 10 7.4l3.8 3.8",
  desconectar: "M10 3v6.5M6.1 5.6a6.2 6.2 0 1 0 7.8 0",
  editar: "M12.6 4.1l3.3 3.3L7.6 15.7H4.3v-3.3z",
  tirar: "M4 6h12M8.2 6V4h3.6v2M5.6 6l.8 10.2h7.2L14.4 6",
  ajustes: "M3.5 6.5h7.5M14.5 6.5h2M3.5 13.5h2M9 13.5h7.5M12.7 4.7v3.6M7.2 11.7v3.6",
  mais: "M10 4.5v11M4.5 10h11",
  copiar: "M7 7h9v9H7zM4 13V4h9",
  voltar: "M16 10H4.5M9 5.5 4.5 10 9 14.5",
  abrir: "M7 4.5h8.5V13M15.5 4.5 5 15",
  baixo: "M5.5 8 10 12.5 14.5 8",
} as const;
export type NomeDoDesenho = keyof typeof DESENHOS;

export function Desenho(props: { nome: NomeDoDesenho; tam?: number }) {
  const tam = props.tam ?? 20;
  return (
    <svg width={tam} height={tam} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={DESENHOS[props.nome]} />
    </svg>
  );
}

export function Reticencias() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="3.5" cy="8" r="1.3" />
      <circle cx="8" cy="8" r="1.3" />
      <circle cx="12.5" cy="8" r="1.3" />
    </svg>
  );
}
