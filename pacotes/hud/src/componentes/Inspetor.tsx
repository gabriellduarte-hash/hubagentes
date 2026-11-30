/**
 * Painel da direita. Mostra o bloco ou agente selecionado; em "Visão geral", a lista de
 * problemas da tarefa aberta (clicar num problema leva até o bloco).
 */
import type { Problema } from "@hubagentes/nucleo";
import { CircleCheck, CircleX, Trash, TriangleExclamationPoint, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useDiagnostico } from "../estado/contexto";
import { tarefaAtual, useLoja } from "../estado/loja";
import type { NoCanvas } from "../estado/tipos";
import { Campo, Cartao, Segmentado } from "./campos";
import { Conexoes } from "./Conexoes";
import { InspetorAgente } from "./InspetorAgente";
import { Personagem } from "./Personagem";
import { LegendaCamadas } from "./PreviaInstrucoes";
import { corDoCargo, cx, FORMATOS, nomeDoBloco, plural } from "./util";

const FORMATO_OPCOES = (Object.keys(FORMATOS) as (keyof typeof FORMATOS)[]).map((valor) => ({
  valor,
  rotulo: FORMATOS[valor].rotulo,
}));

function InspetorBloco({ no }: { no: Exclude<NoCanvas, { type: "agente" }> }) {
  const acoes = useLoja.getState;
  const agentes = useLoja((s) => s.agentes);
  const origem = useLoja((s) => {
    const tarefa = tarefaAtual(s);
    const l = tarefa?.ligacoes.find((x) => x.target === no.id);
    return l ? tarefa?.nos.find((n) => n.id === l.source) : undefined;
  });
  const d = no.data;
  return (
    <>
      <Cartao titulo="Bloco">
        <Campo rotulo="Nome">
          {(id) => (
            <input
              id={id}
              value={d.rotulo}
              onChange={(e) => acoes().atualizarNo<"entrada" | "aprovacao" | "saida">(no.id, { rotulo: e.target.value })}
            />
          )}
        </Campo>
        {d.tipo === "entrada" && (
          <Campo rotulo="O que você vai entregar aqui" dica="Na execução, a conversa pede este material.">
            {(id) => (
              <textarea
                id={id}
                rows={2}
                placeholder="Ex.: os e-mails do dia, colados como texto"
                value={d.descricao ?? ""}
                onChange={(e) => acoes().atualizarNo<"entrada">(no.id, { descricao: e.target.value || undefined })}
              />
            )}
          </Campo>
        )}
        {d.tipo === "aprovacao" && (
          <p className="dica">
            A execução para aqui e espera você aprovar ou pedir ajuste do que{" "}
            <strong>{origem ? nomeDoBloco(origem, agentes) : "o agente anterior"}</strong> entregou.
          </p>
        )}
        {d.tipo === "saida" && (
          <div className="campo">
            <span className="rotulo">Formato</span>
            <Segmentado
              rotulo="Formato da saída"
              opcoes={FORMATO_OPCOES}
              valor={d.formato}
              aoMudar={(formato) => acoes().atualizarNo<"saida">(no.id, { formato })}
            />
          </div>
        )}
        {d.tipo === "saida" && d.formato !== "email" && (
          <Campo rotulo="Enviar por e-mail para (opcional)" dica="No fim, o resultado vira um rascunho de e-mail com o arquivo anexado.">
            {(id) => (
              <input
                id={id}
                type="email"
                placeholder="seu@email.com"
                value={d.enviar_para ?? ""}
                onChange={(e) => acoes().atualizarNo<"saida">(no.id, { enviar_para: e.target.value })}
              />
            )}
          </Campo>
        )}
        <Conexoes noId={no.id} />
      </Cartao>
      <div className="zona-perigo">
        <button type="button" className="botao botao-perigo" onClick={() => acoes().removerNo(no.id)}>
          <Trash size={14} /> Remover este bloco
        </button>
      </div>
    </>
  );
}

function VisaoGeral() {
  const d = useDiagnostico();
  const numeros = useLoja(
    useShallow((s) => {
      const tarefa = tarefaAtual(s);
      const agentes = new Set(tarefa?.nos.flatMap((n) => (n.data.tipo === "agente" ? [n.data.agente_id] : [])));
      return { agentes: agentes.size, blocos: tarefa?.nos.length ?? 0, ligacoes: tarefa?.ligacoes.length ?? 0 };
    }),
  );
  const { selecionar, navegar } = useLoja.getState();

  // Selecionar um bloco já faz o canvas trazê-lo para a área visível (ver Canvas.tsx).
  function irPara(p: Problema) {
    if (p.no_id) selecionar({ tipo: "no", id: p.no_id });
    else if (p.agente_id) selecionar({ tipo: "agente", id: p.agente_id });
    else if (p.mensagem.includes("Caderno")) navegar({ pagina: "caderno" });
  }

  const ordenados = [...d.problemas].sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "erro" ? -1 : 1));

  return (
    <>
      <Cartao titulo="Este fluxo">
        <dl className="numeros">
          <div>
            <dt>Agentes</dt>
            <dd>{numeros.agentes}</dd>
          </div>
          <div>
            <dt>Blocos</dt>
            <dd>{numeros.blocos}</dd>
          </div>
          <div>
            <dt>Ligações</dt>
            <dd>{numeros.ligacoes}</dd>
          </div>
        </dl>
      </Cartao>

      <Cartao
        titulo="Antes de executar"
        extra={
          d.problemas.length > 0 && (
            <span className={cx("pilula", d.erros ? "pilula-erro" : "pilula-aviso")}>
              {d.erros ? plural(d.erros, "erro", "erros") : plural(d.avisos, "aviso", "avisos")}
            </span>
          )
        }
      >
        {d.problemas.length === 0 ? (
          <p className="tudo-certo">
            <CircleCheck size={16} /> Nada pendente. O fluxo está pronto para executar.
          </p>
        ) : (
          <ul className="problemas">
            {ordenados.map((p, i) => (
              <li key={i}>
                <button type="button" className={cx("problema", `problema-${p.nivel}`)} onClick={() => irPara(p)}>
                  {p.nivel === "erro" ? <CircleX size={14} /> : <TriangleExclamationPoint size={14} />}
                  <span>{p.mensagem}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      <Cartao titulo="Como montar">
        <ol className="passos">
          <li>
            <strong>Contrate</strong> um cargo no painel "Peças": arraste para o canvas ou clique.
          </li>
          <li>
            <strong>Responda</strong> as perguntas do cargo aqui no painel. É isso que deixa o agente com a cara da
            empresa.
          </li>
          <li>
            <strong>Ligue</strong> os blocos: puxe da bolinha da direita de um bloco até a da esquerda de outro.
          </li>
          <li>
            <strong>Confira</strong> na aba "Instruções" de cada agente o texto que a IA vai receber.
          </li>
        </ol>
      </Cartao>

      <Cartao titulo="Camadas das instruções">
        <LegendaCamadas />
        <p className="dica">
          Em conflito, vale a camada mais específica: tarefa, depois agente, depois empresa, depois cargo. Os limites
          ("nunca") valem sempre.
        </p>
      </Cartao>
    </>
  );
}

export function Inspetor() {
  const { selecao, no, agente, nome } = useLoja(
    useShallow((s) => {
      const tarefa = tarefaAtual(s);
      const sel = s.selecao;
      return {
        selecao: sel,
        no: sel.tipo === "no" ? tarefa?.nos.find((n) => n.id === sel.id) : undefined,
        agente: sel.tipo === "agente" ? s.agentes.find((a) => a.id === sel.id) : undefined,
        nome: tarefa?.nome ?? "",
      };
    }),
  );
  const agentes = useLoja((s) => s.agentes);
  const selecionar = useLoja((s) => s.selecionar);

  let sobretitulo = "Visão geral do fluxo";
  let titulo = nome || "Tarefa sem nome";
  let corpo = <VisaoGeral />;
  let chave = "geral";
  let cargoDoTitulo: string | undefined;

  if (selecao.tipo === "nada") {
    chave = "fechado";
  } else if (selecao.tipo === "agente" && agente) {
    sobretitulo = "Agente da equipe";
    titulo = agente.nome || "Sem nome";
    cargoDoTitulo = agente.arquetipo;
    corpo = <InspetorAgente agenteId={agente.id} />;
    chave = `agente:${agente.id}`;
  } else if (no?.type === "agente") {
    sobretitulo = "Etapa de agente";
    titulo = nomeDoBloco(no, agentes);
    cargoDoTitulo = agentes.find((a) => a.id === no.data.agente_id)?.arquetipo;
    corpo = <InspetorAgente agenteId={no.data.agente_id} noId={no.id} />;
    chave = `no:${no.id}`;
  } else if (no) {
    sobretitulo = { entrada: "Bloco de entrada", aprovacao: "Bloco de aprovação", saida: "Bloco de saída" }[no.type];
    titulo = nomeDoBloco(no, agentes);
    corpo = <InspetorBloco no={no} />;
    chave = `no:${no.id}`;
  } else if (selecao.tipo !== "geral") {
    chave = "fechado"; // o que estava selecionado sumiu
  }

  if (chave === "fechado") return <aside className="inspetor" data-aberto="false" aria-hidden />;
  return (
    <aside className="inspetor" data-aberto="true" aria-label="Inspetor">
      <header className="inspetor-topo">
        <div className="inspetor-titulo">
          {cargoDoTitulo && (
            <span className="avatar" style={corDoCargo(cargoDoTitulo)}>
              <Personagem cargo={cargoDoTitulo} tamanho={32} />
            </span>
          )}
          <div>
            <span className="sobretitulo">{sobretitulo}</span>
            <h2>{titulo}</h2>
          </div>
        </div>
        <button
          type="button"
          className="botao botao-icone botao-fantasma"
          aria-label="Fechar"
          title="Fechar (Esc)"
          onClick={() => selecionar({ tipo: "nada" })}
        >
          <X size={16} />
        </button>
      </header>
      <div className="inspetor-corpo" key={chave}>
        {corpo}
      </div>
    </aside>
  );
}
