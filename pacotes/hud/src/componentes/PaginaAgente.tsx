/**
 * Etapa 11 (arquitetura v0.3 §6.12): a página de cada agente, o "workspace" dele. Num lugar só:
 * as skills (ligar e desligar), as permissões (do pacote e dos serviços), as rotinas (as tarefas
 * em que ele trabalha, com o agendamento) e o histórico (as últimas entregas). O trabalho continua
 * nas tarefas, com o fluxo: aqui não há um chat por agente. As configurações (respostas, tom,
 * regras, IA) abrem no painel da direita, o mesmo da Equipe.
 */
import {
  ajustarSkill,
  descreverAgendamento,
  type Evento,
  FERRAMENTAS,
  formatarQuando,
  modoDoServico,
  PERMISSAO_DA_FERRAMENTA,
  PERMISSOES,
  proximosDisparos,
  SERVICOS,
  servicoDaFerramenta,
  type Skill,
  skillsDoAgente,
} from "@hubagentes/nucleo";
import { ArrowLeft, CalendarClock, Settings2 } from "lucide-react";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { cargos, catalogo, pacotesDeAgente, skillsInstaladas } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { Inspetor } from "./Inspetor";
import { Personagem } from "./Personagem";
import { TextoLongo } from "./Textos";
import { corDoCargo, cx, plural } from "./util";

const MODO = { automatico: "automático", manual: "manual (pergunta antes)", bloqueado: "bloqueado" } as const;
const QUANTAS_NO_HISTORICO = 15;

export function PaginaAgente({ id }: { id: string }) {
  const { agentes, tarefas, vidas, caderno, selecao } = useLoja(
    useShallow((s) => ({ agentes: s.agentes, tarefas: s.tarefas, vidas: s.vidas, caderno: s.caderno, selecao: s.selecao })),
  );
  const acoes = useLoja.getState;
  const agente = agentes.find((a) => a.id === id);
  const cargo = agente ? catalogo.get(agente.arquetipo) : undefined;
  const pacote = cargo ? pacotesDeAgente.find((p) => p.agente.id === cargo.id) : undefined;

  const historico = useMemo(() => {
    if (!agente) return [];
    const nomes = new Map(tarefas.map((t) => [t.id, t.nome || "Tarefa sem nome"]));
    return Object.entries(vidas)
      .flatMap(([tarefaId, v]) => (v.eventos ?? []).filter((e) => e.tipo === "entrega" && e.autor === agente.id).map((e) => ({ tarefaId, tarefa: nomes.get(tarefaId), e })))
      .filter((x) => x.tarefa !== undefined)
      .sort((a, b) => b.e.em.localeCompare(a.e.em));
  }, [agente, tarefas, vidas]);

  if (!agente || !cargo) {
    return (
      <div className="pagina">
        {agente ? (
          // Etapa 12: o pacote do cargo saiu (removido ou desativado em Extensões). O trabalho ficou.
          <p className="vazio">
            O pacote de {agente.nome} foi desativado ou removido em Extensões. As tarefas, os resultados e o histórico de {agente.nome} continuam
            guardados; instale ou ative o pacote de novo para {agente.nome} voltar a trabalhar.
          </p>
        ) : (
          <p className="vazio">Este agente não está na equipe.</p>
        )}
        <div className="acoes-linha">
          <button type="button" className="botao" onClick={() => acoes().navegar({ pagina: "equipe" })}>
            <ArrowLeft size={14} /> Equipe
          </button>
          {agente && (
            <button type="button" className="botao" onClick={() => acoes().navegar({ pagina: "extensoes" })}>
              Extensões
            </button>
          )}
        </div>
      </div>
    );
  }

  const nome = agente.nome;
  const minhas = new Set(skillsDoAgente(catalogo, agente).map((s) => s.nome));
  const mudouSkills = !!agente.skills;
  const agora = new Date();
  const onde = tarefas.filter((t) => t.nos.some((n) => n.data.tipo === "agente" && n.data.agente_id === agente.id));
  const agendadas = onde.filter((t) => t.agendamento.tipo !== "manual");
  const outras = onde.filter((t) => t.agendamento.tipo === "manual");
  const configurando = selecao.tipo === "agente" && selecao.id === agente.id;
  const trintaDias = agora.getTime() - 30 * 86_400_000;
  const noMes = historico.filter((h) => new Date(h.e.em).getTime() >= trintaDias).length;
  const nomeDoCargo = (c: string) => cargos.find((x) => x.id === c)?.personagem.nome ?? c;

  const mudarSkill = (s: Skill, ligada: boolean) => acoes().atualizarAgente(agente.id, { skills: ajustarSkill(catalogo, agente, s.nome, ligada) });
  // As ligadas primeiro; as outras da equipe ficam recolhidas, para ligar quando quiser.
  const ligadas = skillsInstaladas.filter((s) => minhas.has(s.nome));
  const desligadas = skillsInstaladas.filter((s) => !minhas.has(s.nome));
  const cartaoDaSkill = (s: Skill) => {
    const ligada = minhas.has(s.nome);
    const doCargo = s.cargos.includes(cargo.id);
    const outros = s.cargos.filter((c) => c !== cargo.id).map(nomeDoCargo);
    return (
      <li key={s.id} className={cx("skill", ligada && "ligada")}>
        <label className="skill-topo">
          <input type="checkbox" checked={ligada} onChange={() => mudarSkill(s, !ligada)} />
          <span>
            <strong>{s.titulo}</strong> <code>{s.nome}</code>
            {doCargo && <span className="pilula">do cargo</span>}
          </span>
        </label>
        <p className="skill-descricao">{s.descricao}</p>
        {outros.length > 0 && <small className="dica">Também com {outros.join(", ")}.</small>}
        <details className="skill-texto">
          <summary>Ver o passo a passo</summary>
          <TextoLongo texto={s.texto} markdown linhas={14} />
          {Object.keys(s.arquivos).length > 0 && <small className="dica">Arquivos de apoio: {Object.keys(s.arquivos).join(", ")}.</small>}
        </details>
      </li>
    );
  };
  const abrirTarefa = (tarefaId: string, aba: "conversa" | "agenda" = "conversa") => acoes().navegar({ pagina: "tarefa", id: tarefaId, aba });

  return (
    <div className="pagina-com-painel">
      <div className="pagina pagina-agente" style={corDoCargo(cargo.id)}>
        <button type="button" className="voltar" onClick={() => acoes().navegar({ pagina: "equipe" })}>
          <ArrowLeft size={14} /> Equipe
        </button>
        <header className="pagina-topo agente-topo">
          <span className="avatar avatar-g">
            <Personagem cargo={cargo.id} tamanho={56} />
          </span>
          <div>
            <span className="sobretitulo">{cargo.nome}</span>
            <h1>{nome}</h1>
            <p className="lema">{cargo.personagem.lema}</p>
            <p className="dica">{cargo.descricao}</p>
          </div>
          <button
            type="button"
            className={cx("botao", configurando && "ativo")}
            aria-pressed={configurando}
            onClick={() => acoes().selecionar(configurando ? { tipo: "nada" } : { tipo: "agente", id: agente.id })}
          >
            <Settings2 size={14} /> Configurar
          </button>
        </header>

        <section aria-label="Skills" className="agente-secao">
          <h2 className="secao-titulo">
            Skills <span>{minhas.size}</span>
          </h2>
          <p className="dica">
            Passo a passos prontos da equipe. {nome} vê o nome e quando usar cada uma, e carrega o texto quando a etapa combina. As do cargo vêm
            ligadas; ligue outras ou desligue as que não quiser. Vale em todas as tarefas.
          </p>
          {ligadas.length > 0 && <ul className="lista-skills">{ligadas.map(cartaoDaSkill)}</ul>}
          {desligadas.length > 0 && (
            <details className="outras-skills" open={!ligadas.length}>
              <summary>Outras skills da equipe ({desligadas.length})</summary>
              <ul className="lista-skills">{desligadas.map(cartaoDaSkill)}</ul>
            </details>
          )}
          {mudouSkills && (
            <button type="button" className="botao botao-fantasma botao-p" onClick={() => acoes().atualizarAgente(agente.id, { skills: undefined })}>
              Voltar às skills do cargo
            </button>
          )}
        </section>

        <section aria-label="Permissões" className="agente-secao">
          <h2 className="secao-titulo">Permissões</h2>
          <p className="dica">
            O que o pacote de {nome} pede e o que vale hoje. Os serviços seguem o mais restrito entre a equipe e o agente; cada tarefa ainda pode
            restringir mais. As pastas liberadas ficam em Ferramentas.
          </p>
          <ul className="lista-permissoes">
            {cargo.ferramentas.map((f) => {
              const servico = servicoDaFerramenta(f);
              const modo = servico ? modoDoServico(servico, { caderno, agente }) : undefined;
              const permissao = PERMISSAO_DA_FERRAMENTA[f];
              return (
                <li key={f} className={cx(modo?.modo === "bloqueado" && "bloqueada")}>
                  <strong>{(FERRAMENTAS as Record<string, { nome: string }>)[f]?.nome ?? f}</strong>
                  <small>
                    {permissao ? PERMISSOES[permissao] : "prevista"}
                    {servico && modo ? ` · ${SERVICOS[servico].nome}: ${MODO[modo.modo]}${modo.origem === "agente" ? " (neste agente)" : modo.origem === "equipe" ? " (pela equipe)" : ""}` : ""}
                  </small>
                </li>
              );
            })}
          </ul>
          {pacote && (
            <small className="dica pacote-do-agente">
              Pacote <code>{pacote.manifesto.id}</code> · versão {pacote.manifesto.version}
              {pacote.nativo ? " · nativo do hub" : ` · extensão de ${pacote.manifesto.publisher.name}`} · pede:{" "}
              {pacote.manifesto.permissions.map((p) => PERMISSOES[p].toLowerCase()).join("; ")}.
              {!pacote.nativo && (
                <>
                  {" "}
                  <button type="button" className="link" onClick={() => acoes().navegar({ pagina: "extensoes" })}>
                    Ver em Extensões
                  </button>
                </>
              )}
            </small>
          )}
        </section>

        <section aria-label="Rotinas" className="agente-secao">
          <h2 className="secao-titulo">
            Rotinas <span>{onde.length}</span>
          </h2>
          {onde.length === 0 ? (
            <p className="dica">{nome} ainda não está em nenhuma tarefa. Peça algo no Início ou chame {nome} num fluxo.</p>
          ) : (
            <ul className="lista-rotinas">
              {agendadas.map((t) => {
                const proxima = t.ativa ? proximosDisparos(t.agendamento, agora, 1)[0] : undefined;
                return (
                  <li key={t.id}>
                    <button type="button" className="rotina" onClick={() => abrirTarefa(t.id, "agenda")}>
                      <CalendarClock size={14} />
                      <span>
                        <strong>{t.nome || "Tarefa sem nome"}</strong>
                        <small>
                          {descreverAgendamento(t.agendamento)}
                          {t.ativa ? (proxima ? ` · próxima: ${formatarQuando(proxima, agora)}` : "") : " · pausada"}
                        </small>
                      </span>
                    </button>
                  </li>
                );
              })}
              {outras.map((t) => (
                <li key={t.id}>
                  <button type="button" className="rotina" onClick={() => abrirTarefa(t.id)}>
                    <span>
                      <strong>{t.nome || "Tarefa sem nome"}</strong>
                      <small>quando você pedir</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Histórico" className="agente-secao">
          <h2 className="secao-titulo">
            Histórico <span>{plural(noMes, "entrega", "entregas")} em 30 dias</span>
          </h2>
          {historico.length === 0 ? (
            <p className="dica">Nenhuma entrega ainda.</p>
          ) : (
            <ol className="lista-historico">
              {historico.slice(0, QUANTAS_NO_HISTORICO).map(({ tarefaId, tarefa, e }) => (
                <li key={e.id}>
                  <button type="button" className="entrega-do-agente" onClick={() => abrirTarefa(tarefaId)}>
                    <span>
                      <strong>{tarefa}</strong>
                      <small>
                        {formatarQuando(new Date(e.em), agora)}
                        {viaDaEntrega(e) ? ` · via ${viaDaEntrega(e)}` : ""}
                      </small>
                    </span>
                    <span className="entrega-resumo">{primeiraLinha(e.texto)}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
      <Inspetor />
    </div>
  );
}

const viaDaEntrega = (e: Evento) => (typeof e.dados?.via === "string" ? e.dados.via : undefined);

/** A primeira linha útil da entrega, sem as marcas do Markdown. */
function primeiraLinha(texto: string): string {
  const linha = texto.split("\n").find((l) => l.trim()) ?? "";
  const limpa = linha.replace(/^#+\s*|\*\*|__|`/g, "").trim();
  return limpa.length > 140 ? `${limpa.slice(0, 139)}…` : limpa;
}
