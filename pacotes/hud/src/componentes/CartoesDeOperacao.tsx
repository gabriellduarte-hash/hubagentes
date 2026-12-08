/**
 * Etapa 31 (wireframe v0.2, §7): uma operação, um cartão. O tipo, o estado, o agente, a IA, a
 * ferramenta, um resumo numa linha e os detalhes recolhidos (os parâmetros, o diff, a saída do
 * comando). O cartão muda no lugar: o de agora (executando, esperando você) vira o gravado quando
 * a operação termina. Vem aberto só quando pede uma decisão ou deu erro.
 */
import { type CartaoDeOperacao, contarEstados, type EstadoDaOperacao, ESTADOS_DA_OPERACAO, type TipoDeOperacao, TIPOS_DE_OPERACAO } from "@hubagentes/nucleo";
import {
  Ban,
  Check,
  ChevronDown,
  CircleSlash,
  CircleX,
  Clock,
  Database,
  FileOutput,
  FilePen,
  FlaskConical,
  Globe,
  LoaderCircle,
  Maximize2,
  Plug,
  ShieldEllipsis,
  SquareTerminal,
  UserCheck,
  Users,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { cx } from "./util";

const ICONE_DO_TIPO: Readonly<Record<TipoDeOperacao, typeof Plug>> = {
  terminal: SquareTerminal,
  arquivos: FilePen,
  pesquisa: Globe,
  dados: Database,
  integracao: Plug,
  delegacao: Users,
  aprovacao: UserCheck,
  testes: FlaskConical,
  entrega: FileOutput,
};

function IconeDoEstado({ estado }: { estado: EstadoDaOperacao }) {
  switch (estado) {
    case "preparando":
    case "executando":
      return <LoaderCircle size={12} className="girando" />;
    case "aguardando_aprovacao":
      return <ShieldEllipsis size={12} />;
    case "concluido":
      return <Check size={12} />;
    case "falhou":
      return <CircleX size={12} />;
    case "cancelado":
      return <CircleSlash size={12} />;
    case "bloqueado":
      return <Ban size={12} />;
    default:
      return <Clock size={12} />;
  }
}

const horaCurta = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export function CartaoOperacao({
  cartao,
  agente,
  aoVivo,
  aoAbrirArquivo,
  children,
}: {
  cartao: CartaoDeOperacao;
  agente?: string | undefined;
  /** A etapa ainda roda: o erro chama a atenção (vem aberto). */
  aoVivo?: boolean;
  aoAbrirArquivo?: ((caminho: string) => void) | undefined;
  /** As ações do cartão (permitir, negar, parar). */
  children?: ReactNode;
}) {
  const [escolha, setEscolha] = useState<boolean | undefined>();
  const precisa = cartao.estado === "aguardando_aprovacao" || (aoVivo && cartao.aberto);
  const aberto = escolha ?? precisa;
  const Icone = ICONE_DO_TIPO[cartao.tipo];
  const campos: [string, string | undefined][] = [
    ["Tipo", TIPOS_DE_OPERACAO[cartao.tipo]],
    ["Agente", agente],
    ["IA", cartao.via],
    ["Ferramenta", cartao.nome],
    ["Onde", cartao.alvo],
    ["Permissão", cartao.permissao],
  ];
  return (
    <li className={cx("op", `op-${cartao.estado}`)}>
      <button type="button" className="op-topo" aria-expanded={aberto} onClick={() => setEscolha(!aberto)}>
        <span className="op-icone" title={TIPOS_DE_OPERACAO[cartao.tipo]}>
          <Icone size={13} />
        </span>
        <span className="op-resumo">{cartao.resumo}</span>
        <span className="op-estado">
          <IconeDoEstado estado={cartao.estado} /> {ESTADOS_DA_OPERACAO[cartao.estado]}
        </span>
        <time className="op-hora">{horaCurta(cartao.em)}</time>
        <ChevronDown size={13} className="seta" />
      </button>
      {aberto && (
        <div className="op-corpo">
          <dl className="op-campos">
            {campos
              .filter((c): c is [string, string] => !!c[1])
              .map(([rotulo, valor]) => (
                <div key={rotulo}>
                  <dt>{rotulo}</dt>
                  <dd>{valor}</dd>
                </div>
              ))}
          </dl>
          {cartao.detalhes.map((d) =>
            cartao.estado === "aguardando_aprovacao" ? (
              <div key={d.rotulo} className="op-detalhe">
                <small className="dica">{d.rotulo}</small>
                <pre>{d.texto}</pre>
              </div>
            ) : (
              <details key={d.rotulo} className="op-detalhe">
                <summary>{d.rotulo}</summary>
                <pre>{d.texto}</pre>
              </details>
            ),
          )}
          {cartao.arquivo && aoAbrirArquivo && (
            <button type="button" className="link" onClick={() => aoAbrirArquivo(cartao.arquivo!)}>
              <Maximize2 size={12} /> Abrir o arquivo
            </button>
          )}
          {children}
        </div>
      )}
    </li>
  );
}

/** "6 operações · 1 falhou · 1 bloqueada": o resumo da lista recolhida. */
export function resumoDosCartoes(cartoes: readonly CartaoDeOperacao[]): string {
  const conta = contarEstados(cartoes);
  const partes = [`${cartoes.length} ${cartoes.length === 1 ? "operação" : "operações"}`];
  if (conta.falhou) partes.push(`${conta.falhou} ${conta.falhou === 1 ? "falhou" : "falharam"}`);
  if (conta.cancelado) partes.push(`${conta.cancelado} ${conta.cancelado === 1 ? "cancelada" : "canceladas"}`);
  if (conta.bloqueado) partes.push(`${conta.bloqueado} ${conta.bloqueado === 1 ? "bloqueada" : "bloqueadas"}`);
  return partes.join(" · ");
}

export function ListaDeCartoes({
  cartoes,
  agente,
  aoVivo,
  aoAbrirArquivo,
  acoesDoVivo,
}: {
  cartoes: readonly CartaoDeOperacao[];
  agente?: string | undefined;
  aoVivo?: boolean;
  aoAbrirArquivo?: ((caminho: string) => void) | undefined;
  /** As ações do cartão de agora (o último, quando é o "vivo"). */
  acoesDoVivo?: ReactNode;
}) {
  return (
    <ul className="ops" aria-label="Operações">
      {cartoes.map((c) => (
        <CartaoOperacao key={c.id === "vivo" ? `vivo-${c.estado}` : c.id} cartao={c} agente={agente} aoVivo={aoVivo} aoAbrirArquivo={aoAbrirArquivo}>
          {c.id === "vivo" ? acoesDoVivo : undefined}
        </CartaoOperacao>
      ))}
    </ul>
  );
}
