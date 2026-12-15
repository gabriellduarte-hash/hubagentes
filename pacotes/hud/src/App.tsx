import { ReactFlowProvider } from "@xyflow/react";
import { CircleCheck, CircleX, Menu } from "lucide-react";
import { useEffect } from "react";
import { CriarTarefa } from "./componentes/CriarTarefa";
import { Inicio } from "./componentes/Inicio";
import { Nav } from "./componentes/Nav";
import { BarraDeStatus } from "./componentes/BarraDeStatus";
import { PaginaAgenda } from "./componentes/PaginaAgenda";
import { PaginaCaderno } from "./componentes/PaginaCaderno";
import { PaginaDesempenho } from "./componentes/PaginaDesempenho";
import { PaginaProjeto, PaginaProjetos } from "./componentes/PaginaProjetos";
import { PaginaOperacoes } from "./componentes/PaginaOperacoes";
import { PaginaConexoes } from "./componentes/PaginaConexoes";
import { PaginaExtensoes } from "./componentes/PaginaExtensoes";
import { PaginaFerramentas } from "./componentes/PaginaFerramentas";
import { PaginaMotores } from "./componentes/PaginaMotores";
import { PaginaTarefa } from "./componentes/PaginaTarefa";
import { useVoltaDoLogin } from "./componentes/PrimeiroUso";
import { cx } from "./componentes/util";
import { notificarNoComputador, paradasNovas, prontasNovas, textoDoAviso } from "./estado/avisoDePronto";
import { temaEfetivo, useLoja } from "./estado/loja";
import { usePainel } from "./estado/painel";
import { rotaDoEndereco } from "./estado/rota";
import { conectarAoHub } from "./estado/sincronia";
import { concluirConexaoPendente, useMotores } from "./motores/conexoes";
import { ligarExecutor } from "./motores/executor";
import { useVisualizador, Visualizador } from "./visualizador/Visualizador";

/** De quanto em quanto tempo o agendador confere os horários (com o HUD de Criação aberto). */
const INTERVALO_AGENDADOR = 30_000;

function Notificacao() {
  const aviso = useLoja((s) => s.aviso);
  const limpar = useLoja((s) => s.limparAviso);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(limpar, aviso.acao ? 9000 : aviso.tipo === "erro" ? 5000 : 3500);
    return () => clearTimeout(t);
  }, [aviso, limpar]);
  if (!aviso) return null;
  return (
    <div className={cx("notificacao", `notificacao-${aviso.tipo}`)} role="status" key={aviso.id}>
      {aviso.tipo === "erro" ? <CircleX size={16} /> : <CircleCheck size={16} />}
      <span>{aviso.texto}</span>
      {aviso.acao && (
        <button
          type="button"
          className="link notificacao-acao"
          onClick={() => {
            aviso.acao?.aoClicar();
            limpar();
          }}
        >
          {aviso.acao.rotulo}
        </button>
      )}
    </div>
  );
}

/**
 * Confere os agendamentos ao abrir, a cada 30 s e quando a aba volta a ficar visível.
 * Com o hub ligado, quem confere é o servidor (assim não dispara em dobro).
 */
function useAgendador() {
  useEffect(() => {
    const conferir = () => {
      const s = useLoja.getState();
      if (s.conexao === "local") s.conferirAgendas();
    };
    conferir();
    const relogio = setInterval(conferir, INTERVALO_AGENDADOR);
    const aoVoltar = () => document.visibilityState === "visible" && conferir();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, []);
}

/** Abre a conversa da tarefa já na execução (o "Ver" do aviso de pronto). */
function abrirExecucao(tarefaId: string, execucaoId: string) {
  useLoja.getState().navegar({ pagina: "tarefa", id: tarefaId, aba: "conversa" });
  usePainel.getState().focar(execucaoId);
}

/**
 * Etapa 38: quando uma execução que começou sozinha fica pronta, avisa com a entrega (na tela e,
 * se a pessoa ligou, no computador). Cada execução avisa uma vez; as que já estavam prontas ao
 * abrir o HUD de Criação não viram aviso (fora da janela de 2 minutos).
 */
function useAvisoDePronto() {
  useEffect(() => {
    const vistas = new Set<string>();
    const conferir = (s: { tarefas: Parameters<typeof prontasNovas>[0]; vidas: Parameters<typeof prontasNovas>[1] }) => {
      for (const p of prontasNovas(s.tarefas, s.vidas, vistas)) {
        vistas.add(p.execucao_id);
        const { titulo, corpo } = textoDoAviso(p);
        const abrir = () => abrirExecucao(p.tarefa.id, p.execucao_id);
        useLoja.getState().avisar(`${titulo}: ${corpo}`, "ok", { rotulo: "Ver", aoClicar: abrir });
        notificarNoComputador(p, abrir);
      }
    };
    conferir(useLoja.getState());
    // Etapa 40 (§3, passo 5): a execução que começou sozinha e parou diz o quê e o que fazer.
    const paradas = () => {
      const { tarefas, vidas } = useLoja.getState();
      const { falhas, pedidos } = useMotores.getState();
      for (const p of paradasNovas(tarefas, vidas, falhas, pedidos, vistas)) {
        vistas.add(p.marca);
        const abrir = () => abrirExecucao(p.tarefa.id, p.execucao_id);
        useLoja.getState().avisar(`${p.titulo}: ${p.corpo}`, "erro", { rotulo: "Ver", aoClicar: abrir });
        notificarNoComputador(p, abrir);
      }
    };
    paradas();
    const sairDaLoja = useLoja.subscribe((s, antes) => {
      if (s.vidas !== antes.vidas) {
        conferir(s);
        paradas();
      }
    });
    const sairDosMotores = useMotores.subscribe((s, antes) => {
      if (s.falhas !== antes.falhas || s.pedidos !== antes.pedidos) paradas();
    });
    return () => {
      sairDaLoja();
      sairDosMotores();
    };
  }, []);
}

/** O endereço (#/tarefa/...) e a tela andam juntos, inclusive com o botão voltar. */
function useRotaNoEndereco() {
  useEffect(() => {
    const aoMudar = () => useLoja.getState().navegar(rotaDoEndereco(location.hash));
    aoMudar();
    window.addEventListener("hashchange", aoMudar);
    return () => window.removeEventListener("hashchange", aoMudar);
  }, []);
}

export function App() {
  const rota = useLoja((s) => s.rota);
  const tema = useLoja((s) => s.tema);
  const navAberta = useLoja((s) => s.navAberta);
  const alternarNav = useLoja((s) => s.alternarNav);
  // Etapa 12: a equipe mudou (pacote instalado, removido ou desativado): redesenha tudo com ela.
  useLoja((s) => s.versaoDoCatalogo);
  useAgendador();
  useAvisoDePronto();
  useRotaNoEndereco();

  // IA da equipe sem o hub (D11): o painel faz as etapas. Com o hub, este executor fica parado.
  useEffect(() => ligarExecutor(), []);

  // Primeiro descobre se há hub (ele decide onde a chave fica); depois, se a página abriu na
  // volta do login do OpenRouter, conclui a conexão e mostra o resultado em IA da equipe.
  useEffect(() => {
    void (async () => {
      await conectarAoHub();
      useMotores.setState({ pronto: true });
      let volta: "motores" | "inicio" = "motores";
      try {
        const pendente = sessionStorage.getItem("hubagentes:openrouter-pendente");
        if (pendente) volta = (JSON.parse(pendente) as { volta?: "motores" | "inicio" }).volta ?? "motores";
      } catch {
        // sem sessionStorage: segue para IA da equipe
      }
      try {
        const r = await concluirConexaoPendente();
        if (!r) return;
        if (r.volta === "inicio") {
          // Veio da introdução: ela mostra o teste e as sugestões.
          useVoltaDoLogin.setState({ resultado: { ...r, provedor: "openrouter" } });
          useLoja.getState().navegar({ pagina: "inicio" });
          return;
        }
        useLoja.getState().navegar({ pagina: "motores" });
        useLoja
          .getState()
          .avisar(`OpenRouter conectado e testado${r.daEquipe ? ": já é a IA principal" : ""}.`);
      } catch (erro: unknown) {
        const texto = erro instanceof Error ? erro.message : "Não deu para conectar o OpenRouter.";
        if (volta === "inicio") {
          useVoltaDoLogin.setState({ erro: texto });
          useLoja.getState().navegar({ pagina: "inicio" });
          return;
        }
        useLoja.getState().navegar({ pagina: "motores" });
        useLoja.getState().avisar(texto, "erro");
      }
    })();
  }, []);

  // O React Flow entende data-theme="dark" | "light" no <html>.
  // "sistema" acompanha a troca do computador ao vivo.
  useEffect(() => {
    const aplicar = () => {
      document.documentElement.dataset.theme = temaEfetivo(tema) === "escuro" ? "dark" : "light";
    };
    aplicar();
    if (tema !== "sistema" || typeof matchMedia !== "function") return;
    const consulta = matchMedia("(prefers-color-scheme: dark)");
    consulta.addEventListener("change", aplicar);
    return () => consulta.removeEventListener("change", aplicar);
  }, [tema]);

  // Esc fecha, nesta ordem: a janela de criar, o painel da direita, o menu.
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target as HTMLElement | null)?.closest("input, textarea, select")) return;
      // D53: com o visualizador aberto, o Esc é só dele.
      if (useVisualizador.getState().doc) return;
      const s = useLoja.getState();
      if (s.criacao) s.fecharCriacao();
      else if (s.selecao.tipo !== "nada") s.selecionar({ tipo: "nada" });
      else s.alternarNav(false);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, []);

  const pagina =
    rota.pagina === "tarefa" ? (
      <PaginaTarefa id={rota.id} aba={rota.aba} />
    ) : rota.pagina === "caderno" ? (
      <PaginaCaderno />
    ) : rota.pagina === "motores" ? (
      <PaginaMotores />
    ) : rota.pagina === "ferramentas" ? (
      <PaginaFerramentas />
    ) : rota.pagina === "desempenho" ? (
      <PaginaDesempenho />
    ) : rota.pagina === "projetos" ? (
      <PaginaProjetos />
    ) : rota.pagina === "projeto" ? (
      <PaginaProjeto id={rota.id} />
    ) : rota.pagina === "operacoes" ? (
      <PaginaOperacoes />
    ) : rota.pagina === "conexoes" ? (
      <PaginaConexoes />
    ) : rota.pagina === "agenda" ? (
      <PaginaAgenda />
    ) : rota.pagina === "extensoes" ? (
      <PaginaExtensoes />
    ) : (
      <Inicio />
    );

  return (
    <ReactFlowProvider>
      <div className="app">
        <Nav />
        {navAberta && <div className="veu" onClick={() => alternarNav(false)} />}
        <main className="conteudo">
          <div className="topo-movel">
            <button type="button" className="botao botao-icone botao-fantasma" onClick={() => alternarNav(true)} aria-label="Menu">
              <Menu size={18} />
            </button>
            <span className="marca marca-movel">
              <span className="marca-sinal" aria-hidden="true" />
              HUD de Criação
            </span>
          </div>
          {pagina}
          <BarraDeStatus />
        </main>
        <CriarTarefa />
        <Visualizador />
        <Notificacao />
      </div>
    </ReactFlowProvider>
  );
}
