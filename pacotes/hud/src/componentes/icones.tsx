/** Os desenhos do protótipo (o hexágono que gira, o check, o spinner) e uns poucos ícones de linha. */

export function Hexagono(props: { cor?: string; parado?: boolean }) {
  return (
    <svg className={props.parado ? undefined : "hex"} width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" style={{ flex: "none" }}>
      <path d="M7 1l5.2 3v6L7 13 1.8 10V4z" fill={props.cor ?? "#8a857d"} />
    </svg>
  );
}

export function CheckPequeno() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="#1f8a52" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CheckRedondo() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="#1f9d5c" />
      <path d="M4.8 8.2l2.1 2.1 4.3-4.6" fill="none" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Girando() {
  return (
    <svg className="gira" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <circle cx="7" cy="7" r="5.5" fill="none" stroke="#d9d4cb" strokeWidth="2" />
      <path d="M7 1.5a5.5 5.5 0 0 1 5.5 5.5" fill="none" stroke="#1d1c1a" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Info() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="#5f5b55" strokeWidth="1.4" />
      <path d="M8 7v4M8 4.8v.1" stroke="#5f5b55" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const linha = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function Clipe() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path {...linha} d="M13 7.5l-5.2 5.2a3.2 3.2 0 0 1-4.5-4.5l5.6-5.6a2.1 2.1 0 0 1 3 3L6.4 11.1a1 1 0 0 1-1.5-1.5L10 4.5" />
    </svg>
  );
}

export function Pasta() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path {...linha} d="M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 1.7h4.5A1.5 1.5 0 0 1 14 6.2v5.3a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" />
    </svg>
  );
}

export function Reticencias() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="3.5" cy="8" r="1.3" fill="currentColor" />
      <circle cx="8" cy="8" r="1.3" fill="currentColor" />
      <circle cx="12.5" cy="8" r="1.3" fill="currentColor" />
    </svg>
  );
}

export function Fechar() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path {...linha} d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}
