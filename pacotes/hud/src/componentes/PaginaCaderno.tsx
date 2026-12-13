/**
 * Preferências (D82): o que vale para todas as tarefas e todas as IAs. Em cima, o jeito de
 * escrever (o tom, antes de cada agente) e as respostas às perguntas de cada tipo de trabalho
 * (assinatura, moeda, regras de troca...); embaixo, o caderno da empresa (quem é, regras, termos e
 * documentos). Cada parte recebe o caderno, o tom e as respostas do tipo de trabalho dela.
 */
import type { Formalidade } from "@hubagentes/nucleo";
import { useState } from "react";
import { nomeDoTrabalho, receitas } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { Campo, Cartao, Segmentado } from "./campos";
import { IconeDaReceita } from "./IconeDaReceita";
import { InspetorCaderno } from "./InspetorCaderno";
import { corDaReceita } from "./util";

const FORMALIDADES: readonly { valor: Formalidade | "livre"; rotulo: string }[] = [
  { valor: "livre", rotulo: "Como o pedido pedir" },
  { valor: "baixa", rotulo: "Informal" },
  { valor: "media", rotulo: "Neutro" },
  { valor: "alta", rotulo: "Formal" },
];

function JeitoDeEscrever() {
  const tom = useLoja((s) => s.caderno.tom);
  const atualizar = useLoja((s) => s.atualizarCaderno);
  return (
    <Cartao titulo="Jeito de escrever">
      <div className="campo">
        <span className="rotulo">Formalidade</span>
        <Segmentado
          rotulo="Formalidade"
          opcoes={FORMALIDADES}
          valor={tom.formalidade ?? "livre"}
          aoMudar={(v) => atualizar({ tom: { ...tom, formalidade: v === "livre" ? undefined : v } })}
          pequeno
        />
      </div>
      <Campo rotulo="Observação sobre o tom (opcional)" dica="Vale para tudo o que o hub escreve: e-mails, posts, relatórios.">
        {(id) => (
          <input
            id={id}
            value={tom.observacao ?? ""}
            placeholder="Ex.: próximo e direto, tratando por você, sem gírias"
            onChange={(e) => atualizar({ tom: { ...tom, observacao: e.target.value || undefined } })}
          />
        )}
      </Campo>
    </Cartao>
  );
}

/** As perguntas de cada tipo de trabalho (antes, respondidas em cada agente). */
function Respostas() {
  const respostas = useLoja((s) => s.caderno.respostas);
  const atualizar = useLoja((s) => s.atualizarCaderno);
  const [aberta, setAberta] = useState<string | null>(null);
  const comPerguntas = receitas.filter((r) => r.perguntas.length > 0);
  const responder = (receita: string, pergunta: string, valor: string) => {
    const { [pergunta]: _antes, ...resto } = respostas[receita] ?? {};
    const daReceita = valor.trim() ? { ...resto, [pergunta]: valor } : resto;
    const { [receita]: _outra, ...outras } = respostas;
    atualizar({ respostas: Object.keys(daReceita).length ? { ...outras, [receita]: daReceita } : outras });
  };
  return (
    <Cartao titulo="Por tipo de trabalho">
      <p className="dica">Respostas que deixam o trabalho com a cara da empresa. Todas são opcionais; cada parte recebe as do tipo de trabalho dela.</p>
      <ul className="preferencias-receitas">
        {comPerguntas.map((r) => {
          const feitas = r.perguntas.filter((p) => respostas[r.id]?.[p.id]?.trim()).length;
          const aqui = aberta === r.id;
          return (
            <li key={r.id} style={corDaReceita(r.id)}>
              <button type="button" className="preferencias-receita" aria-expanded={aqui} onClick={() => setAberta(aqui ? null : r.id)}>
                <span className="quem-faz-avatar">
                  <IconeDaReceita receita={r.id} tamanho={13} />
                </span>
                <strong>{nomeDoTrabalho(r.id)}</strong>
                <small className="dica">
                  {feitas} de {r.perguntas.length} respondidas
                </small>
              </button>
              {aqui &&
                r.perguntas.map((p) => (
                  <Campo key={p.id} rotulo={p.pergunta} dica={p.ajuda}>
                    {(id) => (
                      <textarea id={id} rows={2} value={respostas[r.id]?.[p.id] ?? ""} onChange={(e) => responder(r.id, p.id, e.target.value)} />
                    )}
                  </Campo>
                ))}
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}

/** Vale para todas as tarefas: é o contexto fixo de toda IA. */
export function PaginaCaderno() {
  return (
    <div className="pagina pagina-estreita">
      <header className="pagina-topo">
        <div>
          <span className="sobretitulo">Vale para todas as tarefas</span>
          <h1>Preferências</h1>
          <p className="dica">O que toda IA precisa saber: o jeito de escrever, quem é a empresa, regras, termos e documentos.</p>
        </div>
      </header>
      <div className="pilha">
        <JeitoDeEscrever />
        <Respostas />
        <InspetorCaderno />
      </div>
    </div>
  );
}
