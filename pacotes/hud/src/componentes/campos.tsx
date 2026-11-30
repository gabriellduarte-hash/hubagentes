/** Peças de formulário do inspetor. Todas controladas: o valor vem da loja e volta para ela. */
import type { Regra } from "@hubagentes/nucleo";
import { Plus, X } from "lucide-react";
import { type ReactNode, useId } from "react";
import { cx } from "./util";

export function Campo(props: {
  rotulo: string;
  dica?: string | undefined;
  obrigatoria?: boolean | undefined;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>
        {props.rotulo}
        {props.obrigatoria && <span className="obrigatoria">obrigatória</span>}
      </label>
      {props.children(id)}
      {props.dica && <small className="dica">{props.dica}</small>}
    </div>
  );
}

export function Cartao(props: { titulo: string; extra?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("cartao", props.className)}>
      <header className="cartao-topo">
        <h3>{props.titulo}</h3>
        {props.extra}
      </header>
      {props.children}
    </section>
  );
}

export function Segmentado<T extends string>(props: {
  opcoes: readonly { valor: T; rotulo: string }[];
  valor: T;
  aoMudar: (valor: T) => void;
  rotulo: string;
  pequeno?: boolean;
}) {
  return (
    <div className={cx("segmentado", props.pequeno && "segmentado-p")} role="group" aria-label={props.rotulo}>
      {props.opcoes.map((o) => (
        <button key={o.valor} type="button" aria-pressed={o.valor === props.valor} onClick={() => props.aoMudar(o.valor)}>
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

/** Lista de frases: cada linha editável, com remover e adicionar. */
export function ListaTextos(props: {
  itens: readonly string[];
  aoMudar: (itens: string[]) => void;
  marcador: string;
  rotuloAdicionar: string;
}) {
  const trocar = (i: number, texto: string) => props.aoMudar(props.itens.map((x, j) => (j === i ? texto : x)));
  return (
    <div className="lista-editavel">
      {props.itens.map((item, i) => (
        <div className="linha-editavel" key={i}>
          <input value={item} placeholder={props.marcador} onChange={(e) => trocar(i, e.target.value)} />
          <button
            type="button"
            className="botao botao-icone botao-fantasma"
            aria-label="Remover"
            onClick={() => props.aoMudar(props.itens.filter((_, j) => j !== i))}
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <button type="button" className="botao botao-fantasma adicionar" onClick={() => props.aoMudar([...props.itens, ""])}>
        <Plus size={14} /> {props.rotuloAdicionar}
      </button>
    </div>
  );
}

const TIPOS_REGRA = [
  { valor: "regra", rotulo: "Regra" },
  { valor: "nunca", rotulo: "Nunca" },
] as const;

/** Regras com o tipo: "regra" orienta, "nunca" vira limite que nada derruba. */
export function ListaRegras(props: { regras: readonly Regra[]; aoMudar: (regras: Regra[]) => void }) {
  const trocar = (i: number, mudanca: Partial<Regra>) =>
    props.aoMudar(props.regras.map((r, j) => (j === i ? { ...r, ...mudanca } : r)));
  return (
    <div className="lista-editavel">
      {props.regras.map((regra, i) => (
        <div className={cx("linha-editavel", "linha-regra", regra.tipo === "nunca" && "e-nunca")} key={i}>
          <Segmentado
            pequeno
            rotulo="Tipo da regra"
            opcoes={TIPOS_REGRA}
            valor={regra.tipo}
            aoMudar={(tipo) => trocar(i, { tipo })}
          />
          <input
            value={regra.texto}
            placeholder={regra.tipo === "nunca" ? "Ex.: prometer entrega no mesmo dia" : "Ex.: trate o cliente pelo primeiro nome"}
            onChange={(e) => trocar(i, { texto: e.target.value })}
          />
          <button
            type="button"
            className="botao botao-icone botao-fantasma"
            aria-label="Remover regra"
            onClick={() => props.aoMudar(props.regras.filter((_, j) => j !== i))}
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="botao botao-fantasma adicionar"
        onClick={() => props.aoMudar([...props.regras, { tipo: "regra", texto: "" }])}
      >
        <Plus size={14} /> Adicionar regra
      </button>
    </div>
  );
}
