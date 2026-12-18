/**
 * Página inicial (v5, D33): uma coluna só, com respiro, como a tela inicial de um chat.
 *
 * - Sem IA conectada (e sem ter pulado), a introdução de primeiro uso ocupa o lugar.
 * - Com IA: a saudação, a caixa de pedido (PedidoRapido) e, embaixo, o resumo do dia: o que
 *   precisa de você, o que está trabalhando e a próxima execução, com atalhos em linhas.
 * - A cor do tipo de trabalho aparece só como detalhe: o ícone e as pílulas tingidas.
 */
import { daTarefa } from "@hubagentes/nucleo";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useLoja } from "../estado/loja";
import type { TarefaHud } from "../estado/tipos";
import { useMotores } from "../motores/conexoes";
import { situacaoDaTarefa } from "./Nav";
import { PedidoRapido } from "./PedidoRapido";
import { IconeDaReceita } from "./IconeDaReceita";
import { PrimeiroUso, primeiroUsoPulado } from "./PrimeiroUso";
import { corDaReceita, cx, plural } from "./util";

function saudacao(agora: Date): string {
  const h = agora.getHours();
  if (h < 5) return "Boa noite";
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

/** As receitas das partes da tarefa, na ordem do fluxo (a primeira dá o ícone e a cor). */
const receitasDaTarefa = (t: TarefaHud): string[] => t.nos.flatMap((n) => (n.data.tipo === "parte" ? [n.data.receita] : []));

function Resumo() {
  const { tarefas, vidas } = useLoja(useShallow((s) => ({ tarefas: s.tarefas, vidas: s.vidas })));
  const falhas = useMotores((s) => s.falhas);
  const pedidos = useMotores((s) => s.pedidos);
  const { navegar, abrirCriacao, carregarExemplo } = useLoja.getState();
  const agora = new Date();

  const linhas = tarefas.map((t) => ({ t, s: situacaoDaTarefa(t, vidas[t.id], agora, daTarefa(falhas, t.id)[0]), receitas: receitasDaTarefa(t) }));
  const pediu = (id: string) => daTarefa(pedidos, id).length > 0;
  const precisam = linhas.filter((l) => l.s.tom === "aviso" || pediu(l.t.id));
  const trabalhando = linhas.filter((l) => l.s.tom === "trabalhando" && !pediu(l.t.id));
  const proximas = linhas.filter((l) => l.s.tom === "ok");
  const abrir = (id: string) => navegar({ pagina: "tarefa", id, aba: "conversa" });

  const linhaDeTarefa = (l: (typeof linhas)[number], texto: string) => {
    const primeira = l.receitas[0];
    return (
      <li key={l.t.id}>
        <button type="button" className="resumo-linha" onClick={() => abrir(l.t.id)}>
          {primeira ? (
            <span className="pilula-agente" style={corDaReceita(primeira)}>
              <IconeDaReceita receita={primeira} tamanho={12} />
              {plural(l.receitas.length, "parte", "partes")}
            </span>
          ) : (
            <span className="pilula-agente">Tarefa</span>
          )}
          <span className="resumo-nome">{l.t.nome || "Tarefa sem nome"}</span>
          <span className="resumo-estado">{texto}</span>
          <ArrowRight size={14} className="resumo-seta" />
        </button>
      </li>
    );
  };

  const data = agora.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "");

  return (
    <section className="resumo" aria-label="Resumo">
      <header className="resumo-topo">
        <span className="rotulo-mono">Resumo · {data}</span>
        <span className="rotulo-mono">{tarefas.length ? plural(tarefas.length, "tarefa", "tarefas") : ""}</span>
      </header>

      {tarefas.length === 0 ? (
        <p className="resumo-vazio">Ainda sem tarefas. Faça um pedido acima, ou veja um exemplo pronto.</p>
      ) : (
        <>
          <div className="resumo-numeros">
            <span>
              <strong>{precisam.length}</strong> esperando você
            </span>
            <span>
              <strong>{trabalhando.length}</strong> trabalhando
            </span>
            <span>
              <strong>{proximas.length}</strong> agendada{proximas.length === 1 ? "" : "s"}
            </span>
          </div>

          {precisam.length > 0 && (
            <>
              <h2 className="secao-titulo">O que precisa de você</h2>
              <ul className="resumo-lista">{precisam.map((l) => linhaDeTarefa(l, pediu(l.t.id) ? "pediu permissão" : l.s.texto.replace(/^Esperando você · /, "")))}</ul>
            </>
          )}
          {trabalhando.length > 0 && (
            <>
              <h2 className="secao-titulo">Trabalhando agora</h2>
              <ul className="resumo-lista">{trabalhando.map((l) => linhaDeTarefa(l, l.s.texto.replace(/^Executando · /, "")))}</ul>
            </>
          )}
          {precisam.length === 0 && trabalhando.length === 0 && proximas.length > 0 && (
            <>
              <h2 className="secao-titulo">Próximas</h2>
              <ul className="resumo-lista">{proximas.slice(0, 3).map((l) => linhaDeTarefa(l, l.s.texto.replace(/^Próxima: /, "")))}</ul>
            </>
          )}
        </>
      )}

      <ul className="resumo-atalhos">
        {tarefas.length === 0 && (
          <li>
            <button type="button" onClick={carregarExemplo}>
              Ver um exemplo pronto <ArrowRight size={14} />
            </button>
          </li>
        )}
        <li>
          <button type="button" onClick={() => abrirCriacao()}>
            Criar uma tarefa com agenda e vários passos <ArrowRight size={14} />
          </button>
        </li>
        <li>
          <button type="button" onClick={() => navegar({ pagina: "motores" })}>
            Conectar e escolher as IAs <ArrowRight size={14} />
          </button>
        </li>
      </ul>
    </section>
  );
}

export function Inicio() {
  const pronto = useMotores((s) => s.pronto);
  const motor = useLoja((s) => s.caderno.motor_padrao);
  const temIa = useMotores((s) => !!motor && !!s.conexoes[motor.provedor]);
  const [intro, setIntro] = useState<"auto" | "fechada">("auto");
  const [inicial, setInicial] = useState<{ texto: string; receita?: string | undefined; chave: number }>({ texto: "", chave: 0 });
  const agora = new Date();

  // A introdução abre sozinha só sem IA e sem ter pulado. Depois de conectar, ela segue na tela
  // até a pessoa escolher um primeiro pedido (ou "Começar").
  const [emIntro, setEmIntro] = useState(false);
  const mostrarIntro = pronto && intro === "auto" && (emIntro || (!temIa && !primeiroUsoPulado()));
  if (mostrarIntro && !emIntro) setEmIntro(true);

  if (mostrarIntro) {
    return (
      <div className="inicio">
        <PrimeiroUso
          aoTerminar={(pedido, receita) => {
            setIntro("fechada");
            setEmIntro(false);
            if (pedido) setInicial((a) => ({ texto: pedido, receita, chave: a.chave + 1 }));
          }}
        />
      </div>
    );
  }

  return (
    <div className="inicio">
      <section className={cx("abertura", !pronto && "carregando")}>
        <span className="rotulo-mono">
          {saudacao(agora)} · {agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}
        </span>
        <h1>O que vamos criar agora?</h1>
        <PedidoRapido key={inicial.chave} inicial={inicial.texto} inicialReceita={inicial.receita} sugestoes conversa />
      </section>
      <Resumo />
    </div>
  );
}
