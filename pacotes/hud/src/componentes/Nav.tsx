/**
 * Menu da esquerda (v5, D33), no jeito de uma IDE: discreto, uma linha por item. Etapa 28: em cima o
 * dia a dia (Início, Projetos, Equipe, Agenda, Operações), no meio as tarefas e embaixo a Gestão (IA,
 * Ferramentas, Conexões, Extensões, Caderno) e o Desempenho. As tarefas são uma lista de conversas; a situação aparece só quando importa (um ponto que chama, girando ou a
 * próxima execução). Exportar, importar e o exemplo ficam em "Mais opções".
 */
import { analisarPlanta, canalDaVersao, daTarefa, formatarQuando, proximosDisparos, VERSAO } from "@hubagentes/nucleo";
import { Building, CalendarDays, Cpu, Download, Ellipsis, FolderOpen, Gauge, House, Plug, Zap, LifeBuoy, LoaderCircle, Moon, Plus, Puzzle, RefreshCw, Sparkles, Sun, Upload, Users, Wrench } from "lucide-react";
import { MenuDaTarefa } from "./MenuDaTarefa";
import { type ChangeEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { Agente } from "@hubagentes/nucleo";
import { blocoAberto } from "../estado/atividade";
import { espacoParaExportar, temaEfetivo, useLoja } from "../estado/loja";
import { type Falha, useMotores } from "../motores/conexoes";
import type { TarefaHud, VidaTarefa } from "../estado/tipos";
import { cx } from "./util";

export interface Situacao {
  texto: string;
  tom: string;
  /** Execução aberta: etapas feitas e total, para a barrinha. */
  progresso?: { feitas: number; total: number };
}

export function situacaoDaTarefa(
  t: TarefaHud,
  vida: VidaTarefa | undefined,
  agentes: readonly Agente[],
  agora: Date,
  falha: Falha | undefined,
): Situacao {
  const aberto = blocoAberto(vida, t, agentes);
  if (aberto) {
    const progresso = { feitas: aberto.feitas, total: aberto.total };
    const contagem = `${aberto.feitas}/${aberto.total}`;
    const parado = falha && aberto.atividades.find((a) => a.noId === falha.noId && a.status === "trabalhando");
    if (parado) return { texto: `Parado · ${parado.nome}`, tom: "aviso", progresso };
    if (aberto.estado === "em_andamento") return { texto: `Executando · ${contagem}`, tom: "trabalhando", progresso };
    const esperando = aberto.atividades.find((a) => a.status === "esperando_voce");
    return { texto: `Esperando você · ${esperando?.nome ?? contagem}`, tom: "aviso", progresso };
  }
  if (t.agendamento.tipo === "manual") return { texto: "Manual", tom: "neutro" };
  if (!t.ativa) return { texto: "Pausada", tom: "neutro" };
  const proxima = proximosDisparos(t.agendamento, agora, 1)[0];
  return proxima ? { texto: `Próxima: ${formatarQuando(proxima, agora)}`, tom: "ok" } : { texto: "Sem horário futuro", tom: "neutro" };
}

function baixar(nomeArquivo: string, conteudo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: nomeArquivo });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Nav() {
  const { tarefas, vidas, agentes, rota, tema, aberta, conexao } = useLoja(
    useShallow((s) => ({
      tarefas: s.tarefas,
      vidas: s.vidas,
      agentes: s.agentes,
      rota: s.rota,
      tema: s.tema,
      aberta: s.navAberta,
      conexao: s.conexao,
    })),
  );
  const acoes = useLoja.getState;
  const pedidosAbertos = useMotores((s) => Object.keys(s.pedidos).length);
  const propostas = useLoja((s) => s.projetos.reduce((n, p) => n + p.propostas.length, 0));
  const motorDaEquipe = useLoja((s) => s.caderno.motor_padrao);
  const temIaDaEquipe = useMotores((s) => !!motorDaEquipe && !!s.conexoes[motorDaEquipe.provedor]);
  const falhas = useMotores((s) => s.falhas);
  const arquivo = useRef<HTMLInputElement>(null);
  const [mais, setMais] = useState(false);
  // D46: a versão do hub; diferente da deste painel (hub antigo rodando), o rodapé avisa.
  const [versaoDoHub, setVersaoDoHub] = useState<string | null>(null);
  // D46: a atualização do app (só no app desktop): baixando, pronta, ou erro.
  const [atualizacao, setAtualizacao] = useState<{ disponivel?: boolean; estado?: string; versao?: string; progresso?: number; erro?: string } | null>(null);
  const [instalando, setInstalando] = useState(false);
  const lerAtualizacao = () =>
    fetch("/api/atualizacao")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAtualizacao(d))
      .catch(() => undefined);
  useEffect(() => {
    if (conexao !== "conectado") return;
    fetch("/api/versao")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { versao?: string } | null) => setVersaoDoHub(d?.versao ?? null))
      .catch(() => setVersaoDoHub(null));
    void lerAtualizacao();
    const relogio = setInterval(() => void lerAtualizacao(), 60_000);
    return () => clearInterval(relogio);
  }, [conexao]);

  async function procurarAtualizacao() {
    await fetch("/api/atualizacao/procurar", { method: "POST" }).catch(() => undefined);
    setTimeout(async () => {
      const d = (await fetch("/api/atualizacao").then((r) => r.json()).catch(() => null)) as typeof atualizacao;
      setAtualizacao(d);
      if (d?.estado === "em_dia") acoes().avisar("Você já está na versão mais nova.");
      else if (d?.estado === "erro") acoes().avisar(d.erro ?? "Não deu para procurar a atualização.", "erro");
      else if (d?.estado === "baixando") acoes().avisar(`Baixando a versão ${d.versao}: o botão aparece quando terminar.`);
    }, 4000);
  }

  async function instalarAtualizacao() {
    setInstalando(true);
    const r = await fetch("/api/atualizacao/instalar", { method: "POST" }).catch(() => undefined);
    if (!r?.ok) {
      const d = (await r?.json().catch(() => ({}))) as { erro?: string } | undefined;
      acoes().avisar(d?.erro ?? "Não deu para atualizar agora.", "erro");
      setInstalando(false);
    }
  }
  const agora = new Date();

  function exportar() {
    baixar("hubagentes-espaco.json", `${JSON.stringify(espacoParaExportar(acoes()), null, 2)}\n`);
    acoes().avisar("Espaço exportado: caderno, equipe e tarefas.");
  }

  async function importar(e: ChangeEvent<HTMLInputElement>) {
    const escolhido = e.target.files?.[0];
    e.target.value = "";
    if (!escolhido) return;
    try {
      const dados: unknown = JSON.parse(await escolhido.text());
      const eEspaco = typeof dados === "object" && dados !== null && (dados as { versao?: unknown }).versao === 2;
      if (eEspaco && !window.confirm("Este arquivo é um espaço inteiro. Ele substitui caderno, equipe e tarefas atuais. Continuar?")) return;
      if (!eEspaco) analisarPlanta(dados, escolhido.name); // valida antes de mexer em algo
      acoes().importar(dados, escolhido.name);
    } catch (erro) {
      acoes().avisar(erro instanceof Error ? erro.message : "Arquivo inválido.", "erro");
    }
  }

  type PaginaDoMenu = "equipe" | "caderno" | "motores" | "ferramentas" | "desempenho" | "projetos" | "operacoes" | "conexoes" | "agenda" | "extensoes";
  const ir = (pagina: PaginaDoMenu | "inicio") => acoes().navegar({ pagina });
  const item = (pagina: PaginaDoMenu, Icone: typeof Users, texto: string, extra?: ReactNode) => (
    <button
      type="button"
      className={cx("nav-item", (rota.pagina === pagina || (pagina === "projetos" && rota.pagina === "projeto") || (pagina === "equipe" && rota.pagina === "agente")) && "ativo")}
      aria-current={rota.pagina === pagina ? "page" : undefined}
      onClick={() => ir(pagina)}
    >
      <Icone size={15} strokeWidth={1.75} /> {texto}
      {extra}
    </button>
  );

  return (
    <nav className="nav" data-aberta={aberta} aria-label="Menu">
      <div className="nav-topo">
        <button type="button" className="marca" onClick={() => ir("inicio")} aria-label="Início">
          <span className="marca-sinal" aria-hidden="true" />
          hubagentes
        </button>
        <button type="button" className="botao botao-icone botao-fantasma" onClick={() => acoes().abrirCriacao()} title="Nova tarefa" aria-label="Nova tarefa">
          <Plus size={16} strokeWidth={1.75} />
        </button>
      </div>

      <button type="button" className={cx("nav-item", rota.pagina === "inicio" && "ativo")} aria-current={rota.pagina === "inicio" ? "page" : undefined} onClick={() => ir("inicio")}>
        <House size={15} strokeWidth={1.75} /> Início
      </button>
      {item(
        "projetos",
        FolderOpen,
        "Projetos",
        propostas > 0 ? (
          <span className="nav-estado nav-estado-falta" title="Um agente propôs uma mudança num projeto">
            {propostas}
          </span>
        ) : undefined,
      )}
      {item("equipe", Users, "Equipe")}
      {item("agenda", CalendarDays, "Agenda")}
      {item("operacoes", Zap, "Operações")}

      <h2 className="secao-titulo nav-secao">
        Tarefas <span>{tarefas.length || ""}</span>
      </h2>
      <ul className="nav-tarefas">
        {tarefas.length === 0 && <li className="vazio">Nada por aqui ainda.</li>}
        {tarefas.map((t) => {
          const s = situacaoDaTarefa(t, vidas[t.id], agentes, agora, daTarefa(falhas, t.id)[0]);
          const ativa = rota.pagina === "tarefa" && rota.id === t.id;
          return (
            <li key={t.id} className="nav-tarefa-item">
              <button
                type="button"
                className={cx("nav-tarefa", ativa && "ativo")}
                aria-current={ativa ? "page" : undefined}
                title={s.texto}
                onClick={() => acoes().navegar({ pagina: "tarefa", id: t.id, aba: "conversa" })}
              >
                <span className="nav-tarefa-nome">{t.nome || "Tarefa sem nome"}</span>
                {s.tom === "trabalhando" ? (
                  <LoaderCircle size={12} className="girando nav-girando" aria-label={s.texto} />
                ) : s.tom === "aviso" ? (
                  <span className="sinal sinal-esperando nav-sinal" aria-label={s.texto} />
                ) : s.tom === "ok" ? (
                  <small className="nav-tarefa-quando">{s.texto.replace(/^Próxima: /, "")}</small>
                ) : null}
              </button>
              <MenuDaTarefa tarefa={t} />
            </li>
          );
        })}
      </ul>

      {/* Etapa 28 (§12 do wireframe): o que configura a equipe fica junto, embaixo. */}
      <div className="nav-rodape">
        <h2 className="secao-titulo nav-secao">Gestão</h2>
        {item(
          "motores",
          Cpu,
          "IA",
          temIaDaEquipe ? (
            <span className="nav-estado" title="A equipe tem uma IA conectada">
              <span className="ponto ponto-ok" />
            </span>
          ) : (
            <span className="nav-estado nav-estado-falta" title="Nenhuma IA conectada: as etapas esperam você">
              conectar
            </span>
          ),
        )}
        {item(
          "ferramentas",
          Wrench,
          "Ferramentas",
          pedidosAbertos > 0 ? (
            <span className="nav-estado nav-estado-falta" title="Um agente pediu sua permissão">
              {pedidosAbertos}
            </span>
          ) : undefined,
        )}
        {item("conexoes", Plug, "Conexões")}
        {item("extensoes", Puzzle, "Extensões")}
        {item("caderno", Building, "Caderno")}
        {item("desempenho", Gauge, "Desempenho")}
        <div className="nav-base">
          <span
            className={cx("conexao", `conexao-${conexao}`)}
            title={
              conexao === "local"
                ? "Os dados ficam só neste navegador. Para a equipe trabalhar sozinha, rode npm run hub e abra o endereço que ele mostrar."
                : "Sincronizado com o hub local."
            }
          >
            <span className="ponto" />
            {conexao === "local" ? "Só neste navegador" : conexao === "conectado" ? "Hub local" : "Reconectando…"}
          </span>
          <span className="nav-ferramentas">
            <button
              type="button"
              className="botao botao-icone botao-fantasma botao-p"
              onClick={() => acoes().alternarTema()}
              aria-label={temaEfetivo(tema) === "escuro" ? "Usar tema claro" : "Usar tema escuro"}
              title={temaEfetivo(tema) === "escuro" ? "Tema claro" : "Tema escuro"}
            >
              {temaEfetivo(tema) === "escuro" ? <Sun size={14} /> : <Moon size={14} />}
            </button>
            <button type="button" className="botao botao-icone botao-fantasma botao-p" onClick={() => setMais(!mais)} aria-expanded={mais} aria-label="Mais opções" title="Mais opções">
              <Ellipsis size={14} />
            </button>
          </span>
          <span className="nav-versao" title={versaoDoHub && versaoDoHub !== VERSAO ? `O hub é a ${versaoDoHub} e este painel é a ${VERSAO}: reinicie o hub.` : "A versão do hubagentes"}>
            {canalDaVersao() === "beta" ? "beta " : ""}
            {VERSAO}
            {versaoDoHub && versaoDoHub !== VERSAO && <span className="nav-versao-aviso"> · hub {versaoDoHub}</span>}
            {atualizacao?.estado === "baixando" && <span> · baixando {atualizacao.versao} ({atualizacao.progresso ?? 0}%)</span>}
          </span>
          {atualizacao?.estado === "pronta" && (
            <button type="button" className="botao botao-primario botao-p nav-atualizar" disabled={instalando} onClick={() => void instalarAtualizacao()}>
              {instalando ? "Reiniciando…" : `Atualizar para ${atualizacao.versao}`}
            </button>
          )}
          {mais && (
            <div className="nav-mais" role="menu">
              <button type="button" role="menuitem" onClick={() => (setMais(false), exportar())}>
                <Download size={14} /> Exportar o espaço
              </button>
              <button type="button" role="menuitem" onClick={() => (setMais(false), arquivo.current?.click())}>
                <Upload size={14} /> Importar espaço ou planta
              </button>
              <button type="button" role="menuitem" onClick={() => (setMais(false), acoes().carregarExemplo())}>
                <Sparkles size={14} /> Adicionar o exemplo
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMais(false);
                  acoes().navegar({ pagina: "ferramentas" });
                  setTimeout(() => {
                    const cartao = document.getElementById("diagnostico") as HTMLDetailsElement | null;
                    if (cartao) {
                      cartao.open = true;
                      cartao.scrollIntoView({ behavior: "smooth", block: "start" });
                    }
                  }, 150);
                }}
              >
                <LifeBuoy size={14} /> Enviar diagnóstico…
              </button>
              {atualizacao?.disponivel && (
                <button type="button" role="menuitem" onClick={() => (setMais(false), void procurarAtualizacao())}>
                  <RefreshCw size={14} /> Procurar atualização
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      <input ref={arquivo} type="file" accept=".json,application/json" hidden onChange={importar} />
    </nav>
  );
}
