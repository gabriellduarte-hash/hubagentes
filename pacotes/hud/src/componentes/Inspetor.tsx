/**
 * Painel da direita. Mostra o bloco selecionado; em "Visão geral", a lista de problemas da tarefa
 * aberta (clicar num problema leva até o bloco). D82: o bloco de trabalho é uma parte (tipo de
 * trabalho, título, instruções e IA), sem agente.
 */
import { montarInstrucoes, type Problema, tituloDaParte } from "@hubagentes/nucleo";
import { CircleCheck, CircleX, Trash, TriangleExclamationPoint, X } from "lucide-react";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { catalogo, nomeDoTrabalho, receitas } from "../dados/catalogo";
import { useDiagnostico } from "../estado/contexto";
import { tarefaAtual, useLoja } from "../estado/loja";
import type { NoCanvas } from "../estado/tipos";
import { Campo, Cartao, Segmentado } from "./campos";
import { Conexoes } from "./Conexoes";
import { IconeDaReceita } from "./IconeDaReceita";
import { IaDaParte } from "./PartesEIas";
import { LegendaCamadas, PreviaInstrucoes } from "./PreviaInstrucoes";
import { corDaReceita, cx, FORMATOS, nomeDoBloco, plural } from "./util";

const FORMATO_OPCOES = (Object.keys(FORMATOS) as (keyof typeof FORMATOS)[]).map((valor) => ({
  valor,
  rotulo: FORMATOS[valor].rotulo,
}));

/** A parte selecionada: o tipo de trabalho, o título, as instruções, a IA e o texto que a IA recebe. */
function InspetorParte({ no }: { no: Extract<NoCanvas, { type: "parte" }> }) {
  const acoes = useLoja.getState;
  const caderno = useLoja((s) => s.caderno);
  const tarefa = useLoja((s) => tarefaAtual(s));
  const [verTexto, setVerTexto] = useState(false);
  const d = no.data;
  const receita = catalogo.get(d.receita);
  const mudar = (mudanca: { receita?: string; titulo?: string; instrucoes?: string }) => tarefa && acoes().mudarEtapa(tarefa.id, no.id, mudanca);
  return (
    <>
      <Cartao titulo="Parte">
        <Campo rotulo="Tipo de trabalho" dica={receita?.descricao}>
          {(id) => (
            <select id={id} value={d.receita} onChange={(e) => mudar({ receita: e.target.value })}>
              {!receita && <option value={d.receita}>{d.receita}</option>}
              {receitas.map((r) => (
                <option key={r.id} value={r.id}>
                  {nomeDoTrabalho(r.id)}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo rotulo="Título" dica="Uma linha, para a conversa e o canvas.">
          {(id) => (
            <input id={id} value={d.titulo ?? ""} placeholder={tituloDaParte({ ...d, titulo: undefined }, receita)} onChange={(e) => mudar({ titulo: e.target.value })} />
          )}
        </Campo>
        <Campo rotulo="Instruções" dica="O que esta parte faz. Vazio: o trabalho de sempre deste tipo.">
          {(id) => (
            <textarea
              id={id}
              rows={4}
              value={d.instrucoes}
              placeholder={receita?.tarefa_padrao ?? ""}
              onChange={(e) => mudar({ instrucoes: e.target.value })}
            />
          )}
        </Campo>
        <div className="campo">
          <span className="rotulo">IA e modelo</span>
          {tarefa && <IaDaParte tarefa={tarefa} noId={no.id} motor={d.motor} parte={d} />}
        </div>
        <Conexoes noId={no.id} />
      </Cartao>
      {receita && (
        <Cartao titulo="O texto que a IA recebe">
          <button type="button" className="botao botao-fantasma botao-p" onClick={() => setVerTexto(!verTexto)}>
            {verTexto ? "Esconder" : "Ver as instruções montadas"}
          </button>
          {verTexto && <PreviaInstrucoes partes={[{ titulo: nomeDoTrabalho(d.receita), texto: montarInstrucoes(receita, caderno) }]} />}
        </Cartao>
      )}
      <div className="zona-perigo">
        <button type="button" className="botao botao-perigo" onClick={() => acoes().removerNo(no.id)}>
          <Trash size={14} /> Remover esta parte
        </button>
      </div>
    </>
  );
}

function InspetorBloco({ no }: { no: Exclude<NoCanvas, { type: "parte" }> }) {
  const acoes = useLoja.getState;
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
            <strong>{origem ? nomeDoBloco(origem) : "a parte anterior"}</strong> entregou.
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
      const partes = tarefa?.nos.filter((n) => n.data.tipo === "parte").length ?? 0;
      return { partes, blocos: tarefa?.nos.length ?? 0, ligacoes: tarefa?.ligacoes.length ?? 0 };
    }),
  );
  const { selecionar, navegar } = useLoja.getState();

  // Selecionar um bloco já faz o canvas trazê-lo para a área visível (ver Canvas.tsx).
  function irPara(p: Problema) {
    if (p.no_id) selecionar({ tipo: "no", id: p.no_id });
    else if (p.mensagem.includes("Caderno") || p.mensagem.includes("Preferências")) navegar({ pagina: "caderno" });
  }

  const ordenados = [...d.problemas].sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "erro" ? -1 : 1));

  return (
    <>
      <Cartao titulo="Este fluxo">
        <dl className="numeros">
          <div>
            <dt>Partes</dt>
            <dd>{numeros.partes}</dd>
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
            <strong>Ponha</strong> uma parte no painel "Peças": escolha o tipo de trabalho e arraste para o canvas ou clique.
          </li>
          <li>
            <strong>Escreva</strong> o título e as instruções da parte aqui no painel. O jeito da empresa (tom, regras,
            assinatura) vem das Preferências.
          </li>
          <li>
            <strong>Ligue</strong> os blocos: puxe da bolinha da direita de um bloco até a da esquerda de outro.
          </li>
          <li>
            <strong>Confira</strong> em cada parte o texto que a IA vai receber.
          </li>
        </ol>
      </Cartao>

      <Cartao titulo="Camadas das instruções">
        <LegendaCamadas />
        <p className="dica">
          Em conflito, vale a camada mais específica: tarefa, depois preferências, depois empresa, depois o tipo de
          trabalho. Os limites ("nunca") valem sempre.
        </p>
      </Cartao>
    </>
  );
}

export function Inspetor() {
  const { selecao, no, nome } = useLoja(
    useShallow((s) => {
      const tarefa = tarefaAtual(s);
      const sel = s.selecao;
      return {
        selecao: sel,
        no: sel.tipo === "no" ? tarefa?.nos.find((n) => n.id === sel.id) : undefined,
        nome: tarefa?.nome ?? "",
      };
    }),
  );
  const selecionar = useLoja((s) => s.selecionar);

  let sobretitulo = "Visão geral do fluxo";
  let titulo = nome || "Tarefa sem nome";
  let corpo = <VisaoGeral />;
  let chave = "geral";
  let receitaDoTitulo: string | undefined;

  if (selecao.tipo === "nada") {
    chave = "fechado";
  } else if (no?.type === "parte") {
    sobretitulo = `Parte · ${nomeDoTrabalho(no.data.receita)}`;
    titulo = nomeDoBloco(no);
    receitaDoTitulo = no.data.receita;
    corpo = <InspetorParte no={no} />;
    chave = `no:${no.id}`;
  } else if (no) {
    sobretitulo = { entrada: "Bloco de entrada", aprovacao: "Bloco de aprovação", saida: "Bloco de saída" }[no.type];
    titulo = nomeDoBloco(no);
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
          {receitaDoTitulo && (
            <span className="avatar" style={corDaReceita(receitaDoTitulo)}>
              <IconeDaReceita receita={receitaDoTitulo} tamanho={18} />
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
