/**
 * Etapa 30 (wireframe v0.2, §8): o modo de cada serviço, automático, manual ou bloqueado. O mesmo
 * editor serve à equipe (o padrão), ao agente e à tarefa. Um nível mais específico só restringe:
 * as opções mais soltas que as do nível de cima ficam desligadas, com o motivo embaixo do nome.
 */
import {
  MODOS_DO_SERVICO,
  type ModoDoServico,
  type ModoEfetivo,
  type ModosDosServicos,
  ORDEM_DOS_SERVICOS,
  type Servico,
  SERVICOS,
} from "@hubagentes/nucleo";
import { cx } from "./util";

const PESO: Readonly<Record<ModoDoServico, number>> = { automatico: 0, manual: 1, bloqueado: 2 };
const ORIGEM = { padrao: "", equipe: "pela equipe", agente: "para o agente", tarefa: "nesta tarefa" } as const;
const MODOS: readonly ModoDoServico[] = ["automatico", "manual", "bloqueado"];

export function ServicosEditor({
  rotulo,
  valores,
  aoMudar,
  acima,
  usados,
}: {
  rotulo: string;
  valores: ModosDosServicos | undefined;
  /** undefined: volta a seguir o nível de cima (automático). */
  aoMudar: (servico: Servico, modo: ModoDoServico | undefined) => void;
  /** O que os níveis de cima já deixam (sem nada: este é o topo, a equipe). */
  acima?: (servico: Servico) => ModoEfetivo;
  /** Os serviços que alguém aqui usa: vêm primeiro; os outros ficam embaixo, mais apagados. */
  usados?: readonly Servico[];
}) {
  const ordem = usados ? [...ORDEM_DOS_SERVICOS.filter((s) => usados.includes(s)), ...ORDEM_DOS_SERVICOS.filter((s) => !usados.includes(s))] : ORDEM_DOS_SERVICOS;
  return (
    <ul className="servicos" aria-label={rotulo}>
      {ordem.map((s) => {
        const proprio = valores?.[s] ?? "automatico";
        const cima = acima?.(s);
        const vemDeCima = !!cima && cima.modo !== "automatico" && PESO[cima.modo] >= PESO[proprio];
        const valor = vemDeCima ? cima.modo : proprio;
        return (
          <li key={s} className={cx("servico", usados && !usados.includes(s) && "servico-sem-uso")}>
            <div className="servico-nome">
              <strong>{SERVICOS[s].nome}</strong>
              <small>{vemDeCima ? `${MODOS_DO_SERVICO[cima.modo].nome} ${ORIGEM[cima.origem]}: daqui só dá para restringir mais.` : SERVICOS[s].descricao}</small>
            </div>
            <select
              aria-label={`${SERVICOS[s].nome}: modo`}
              className={cx("servico-modo", `servico-${valor}`)}
              value={valor}
              title={MODOS_DO_SERVICO[valor].descricao}
              onChange={(e) => {
                const modo = e.target.value as ModoDoServico;
                aoMudar(s, modo === "automatico" ? undefined : modo);
              }}
            >
              {MODOS.map((m) => (
                <option key={m} value={m} disabled={!!cima && PESO[m] < PESO[cima.modo]}>
                  {MODOS_DO_SERVICO[m].nome}
                </option>
              ))}
            </select>
          </li>
        );
      })}
    </ul>
  );
}

/** As três explicações, para pôr embaixo do editor. */
export function LegendaDosModos() {
  return (
    <dl className="servicos-legenda">
      {MODOS.map((m) => (
        <div key={m}>
          <dt>{MODOS_DO_SERVICO[m].nome}</dt>
          <dd>{MODOS_DO_SERVICO[m].descricao}</dd>
        </div>
      ))}
    </dl>
  );
}
