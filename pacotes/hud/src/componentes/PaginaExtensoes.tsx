/**
 * Etapa 12 (D78): a página Extensões. Agentes e skills de fora da equipe nativa: instalar de um
 * arquivo .hubpkg ou de uma pasta (para quem está criando um pacote), com uma tela que mostra o
 * que o pacote pede antes de qualquer coisa; depois, ativar, desativar, recarregar a pasta,
 * voltar à versão anterior e remover (sem apagar o trabalho). Os nativos aparecem protegidos.
 *
 * Etapa 13 (D79): tools e integrações trazem código. A tela mostra o que o código declara (as
 * ferramentas, os limites, a rede, as credenciais) e o que este computador garante; instalar pede
 * a confiança explícita. No cartão: quem usa as ferramentas e as credenciais (vão para o cofre).
 *
 * Quem decide é o hub (POST /api/pacotes/...): esta página só mostra e pergunta.
 */
import { PERMISSOES, type Permissao } from "@hubagentes/nucleo";
import { BookOpen, CircleCheck, CircleX, Cpu, FolderOpen, KeyRound, Puzzle, RefreshCw, RotateCcw, ShieldCheck, TriangleAlert, Upload } from "lucide-react";
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { cargos, catalogo } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { carregarExtensoes } from "../estado/sincronia";
import { Personagem } from "./Personagem";
import { cx } from "./util";

type Acao = "ativar" | "desativar" | "voltar" | "recarregar" | "remover";

interface Dependencia {
  id: string;
  tipo: string;
  faixa: string;
  ok: boolean;
  instalada?: string;
}

interface PermissaoMostrada {
  id: Permissao;
  texto: string;
  nova?: boolean;
  aprovada?: boolean;
}

/** Etapa 13: o que o código declara e o que este computador garante. */
interface ResumoDoCodigo {
  ferramentas: { nome: string; titulo: string; descricao: string; acesso: "ler" | "escrever" | "enviar" }[];
  limites: { tempo_s: number; memoria_mb: number };
  rede: string[];
  credenciais: { id: string; rotulo: string; variavel: string; guardada?: boolean }[];
  isolamento: { arquivos: boolean; rede: "sistema" | "guarda" };
}

interface Exame {
  ok: boolean;
  fonte: { pasta: string } | { token: string; nome: string };
  pacote?: {
    id: string;
    nome: string;
    tipo: string;
    versao: string;
    publicador: { id: string; nome: string };
    descricao?: string;
    agente?: { cargo: string; nome: string; personagem: string };
    skill?: { nome: string; descricao: string };
  };
  codigo?: ResumoDoCodigo & { confiado: boolean };
  acao?: "instalar" | "atualizar" | "reinstalar";
  versao_atual?: string;
  permissoes: PermissaoMostrada[];
  dependencias: Dependencia[];
  assinatura: { estado: "assinado" | "sem_assinatura" | "pasta"; chave?: string };
  problemas: string[];
  avisos: string[];
}

interface Pacote {
  id: string;
  nome: string;
  tipo: "agent" | "skill" | "tool" | "integration";
  versao: string;
  publicador: { id: string; nome: string };
  descricao?: string;
  origem: "pasta" | "arquivo";
  pasta?: string;
  estado: "ativo" | "desativado" | "pendente" | "com_problema";
  problemas: string[];
  avisos: string[];
  permissoes: PermissaoMostrada[];
  pendentes: Permissao[];
  versoes: { versao: string; instalada_em: string; atual: boolean }[];
  anterior?: string;
  dependencias: Dependencia[];
  dependentes: string[];
  assinatura?: { chave: string };
  agente?: { cargo: string; nome: string; personagem: string };
  skill?: { nome: string };
  codigo?: ResumoDoCodigo & { confiado_em?: string; cargos: string[]; cargos_padrao: boolean; problema?: string };
  eventos: { em: string; acao: string; versao?: string; texto: string }[];
}

interface Nativo {
  id: string;
  nome: string;
  tipo: "agent" | "skill";
  versao: string;
}

const ESTADO: Record<Pacote["estado"], { rotulo: string; classe: string }> = {
  ativo: { rotulo: "ativo", classe: "pilula-ok" },
  desativado: { rotulo: "desativado", classe: "" },
  pendente: { rotulo: "precisa da sua permissão", classe: "pilula-aviso" },
  com_problema: { rotulo: "com problema", classe: "pilula-erro" },
};

const TIPO: Record<string, string> = { agent: "Agente", skill: "Skill", tool: "Ferramenta", integration: "Integração" };

/** Como cada ferramenta de um pacote roda (Etapa 13). */
const ACESSO: Record<ResumoDoCodigo["ferramentas"][number]["acesso"], string> = {
  ler: "roda sozinha",
  escrever: "pergunta a cada uso",
  enviar: "pergunta a cada uso",
};

/** O que segura o código, em palavras (Etapa 13). */
function barreiras(c: ResumoDoCodigo): string[] {
  if (!c.isolamento.arquivos) return ["Este computador não consegue isolar o código: as ferramentas ficam paradas."];
  return [
    "Arquivos: lê só a pasta do pacote e escreve só na pasta de dados dele; não abre outros programas.",
    `Tempo e memória: até ${c.limites.tempo_s} s por chamada e ${c.limites.memoria_mb} MB; passou, o hub para o processo.`,
    c.rede.length
      ? `Rede: só ${c.rede.join(", ")} (conferido dentro do processo do pacote).`
      : c.isolamento.rede === "sistema"
        ? "Rede: nenhuma; o sistema corta a rede do processo."
        : "Rede: nenhuma; o hub bloqueia dentro do processo (neste sistema não dá para cortar a rede por fora).",
    "Ambiente: nada do hub; só as credenciais que você der a este pacote.",
  ];
}

const formatarData = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** O que cada botão faz, para o aviso e para a tela de consentimento. */
const FEITO: Record<Acao, string> = {
  ativar: "ativado",
  desativar: "desativado",
  voltar: "voltou à versão anterior",
  recarregar: "recarregado da pasta",
  remover: "removido",
};

async function chamar(caminho: string, corpo?: unknown): Promise<{ status: number; dados: Record<string, unknown> }> {
  const r = await fetch(`/api/pacotes${caminho}`, corpo === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  return { status: r.status, dados: (await r.json().catch(() => ({}))) as Record<string, unknown> };
}

/** A mensagem de erro do hub, com o primeiro detalhe (o resto vai para a lista). */
const mensagem = (dados: Record<string, unknown>) => {
  const detalhes = Array.isArray(dados.detalhes) ? (dados.detalhes as string[]) : [];
  return [String(dados.erro ?? "Não deu certo."), ...detalhes.slice(0, 3)].join(" · ");
};

export function PaginaExtensoes() {
  const conexao = useLoja((s) => s.conexao);
  const versaoDoCatalogo = useLoja((s) => s.versaoDoCatalogo);
  const acoes = useLoja.getState;
  const [lista, setLista] = useState<{ pacotes: Pacote[]; nativos: Nativo[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [exame, setExame] = useState<Exame | null>(null);
  /** Uma ação que pede permissões novas (ativar, recarregar ou voltar). */
  const [pedido, setPedido] = useState<{ id: string; nome: string; acao: Acao; precisa: Permissao[]; confianca: boolean } | null>(null);
  const [confiarNoPedido, setConfiarNoPedido] = useState(false);
  const [pasta, setPasta] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [removendo, setRemovendo] = useState<string | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  const ler = useCallback(async () => {
    try {
      const r = await chamar("");
      if (r.status !== 200) throw new Error("O hub não respondeu.");
      setLista(r.dados as unknown as { pacotes: Pacote[]; nativos: Nativo[] });
      setErro(null);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    }
  }, []);

  // Relê quando a equipe muda (também quando outra janela instala ou remove).
  useEffect(() => {
    if (conexao !== "local") void ler();
  }, [ler, conexao, versaoDoCatalogo]);

  async function escolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const escolhido = e.target.files?.[0];
    e.target.value = "";
    if (!escolhido) return;
    setOcupado(true);
    try {
      const r = await fetch("/api/pacotes/receber", { method: "POST", headers: { "X-Nome": encodeURIComponent(escolhido.name) }, body: escolhido });
      const dados = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      if (!r.ok) acoes().avisar(mensagem(dados), "erro");
      else setExame(dados as unknown as Exame);
    } finally {
      setOcupado(false);
    }
  }

  async function conferirPasta(e: FormEvent) {
    e.preventDefault();
    if (!pasta.trim()) return;
    setOcupado(true);
    try {
      const r = await chamar("/examinar", { pasta: pasta.trim() });
      if (r.status !== 200) acoes().avisar(mensagem(r.dados), "erro");
      else setExame(r.dados as unknown as Exame);
    } finally {
      setOcupado(false);
    }
  }

  async function cancelarExame() {
    if (exame && "token" in exame.fonte) await chamar("/descartar", { token: exame.fonte.token });
    setExame(null);
  }

  async function instalar(confiar: boolean) {
    if (!exame?.pacote) return;
    setOcupado(true);
    try {
      const fonte = "token" in exame.fonte ? { token: exame.fonte.token } : { pasta: exame.fonte.pasta };
      const r = await chamar("/instalar", { ...fonte, permissoes: exame.permissoes.map((p) => p.id), confiar });
      if (r.status !== 200) {
        acoes().avisar(mensagem(r.dados), "erro");
        return;
      }
      const p = exame.pacote;
      setExame(null);
      setPasta("");
      await carregarExtensoes();
      acoes().avisar(
        p.agente
          ? `${p.agente.personagem} entrou na equipe como ${p.agente.nome}.`
          : exame.codigo
            ? `${p.nome} ${exame.acao === "atualizar" ? `atualizado para a ${p.versao}` : "instalado"}. Escolha abaixo quem usa as ferramentas.`
            : `${TIPO[p.tipo] ?? "Pacote"} ${p.nome} ${exame.acao === "atualizar" ? `atualizada para a ${p.versao}` : "instalada"}.`,
        "ok",
      );
    } finally {
      setOcupado(false);
    }
  }

  async function agir(p: Pick<Pacote, "id" | "nome">, acao: Acao, permissoes?: Permissao[], confiar?: boolean) {
    setOcupado(true);
    try {
      const r = await chamar(`/${encodeURIComponent(p.id)}/${acao}`, { ...(permissoes ? { permissoes } : {}), ...(confiar ? { confiar } : {}) });
      if (r.status === 409 && Array.isArray(r.dados.precisa)) {
        setConfiarNoPedido(false);
        setPedido({ id: p.id, nome: p.nome, acao, precisa: r.dados.precisa as Permissao[], confianca: r.dados.confianca === true });
        return;
      }
      if (r.status !== 200) {
        acoes().avisar(mensagem(r.dados), "erro");
        return;
      }
      setPedido(null);
      setRemovendo(null);
      await carregarExtensoes();
      await ler();
      acoes().avisar(`${p.nome}: ${FEITO[acao]}.`, "ok");
    } finally {
      setOcupado(false);
    }
  }

  function abrirAgente(cargo: string) {
    const id = acoes().chamar(cargo);
    if (id) acoes().navegar({ pagina: "agente", id });
  }

  const nativosAgentes = lista?.nativos.filter((n) => n.tipo === "agent") ?? [];
  const nativasSkills = lista?.nativos.filter((n) => n.tipo === "skill") ?? [];

  return (
    <div className="pagina pagina-extensoes">
      <header className="pagina-topo">
        <div>
          <span className="sobretitulo">Pacotes de fora</span>
          <h1>Extensões</h1>
          <p className="dica">
            Instale agentes, skills, ferramentas e integrações feitos fora da equipe nativa. Antes de instalar, você vê o que o pacote pede;
            nada fica ativo sem a sua aprovação, e uma versão nova que pedir mais pergunta de novo.
          </p>
        </div>
        <button type="button" className="botao botao-fantasma botao-p" onClick={() => void ler()}>
          <RefreshCw size={13} /> Atualizar
        </button>
      </header>
      {conexao === "local" ? (
        <p className="cartao dica">As extensões ficam no hub: abra pelo app do hubagentes (ou npm run hub).</p>
      ) : (
        <div className="pilha">
          {erro && (
            <p className="erro-linha" role="alert">
              <TriangleAlert size={14} /> {erro}
            </p>
          )}

          {exame ? (
            <Consentimento exame={exame} ocupado={ocupado} aoInstalar={(confiar) => void instalar(confiar)} aoCancelar={() => void cancelarExame()} />
          ) : (
            <section className="cartao instalar-pacote" aria-label="Instalar">
              <h2 className="secao-titulo">Instalar</h2>
              <div className="acoes-linha">
                <button type="button" className="botao botao-primario" disabled={ocupado} onClick={() => arquivo.current?.click()}>
                  <Upload size={14} /> Escolher arquivo .hubpkg
                </button>
                <input ref={arquivo} type="file" accept=".hubpkg" hidden aria-label="Arquivo .hubpkg" onChange={(e) => void escolherArquivo(e)} />
              </div>
              <form className="linha-pasta" onSubmit={(e) => void conferirPasta(e)}>
                <label className="campo">
                  <span>Ou uma pasta, para quem está criando um pacote (desenvolvimento)</span>
                  <input value={pasta} onChange={(e) => setPasta(e.target.value)} placeholder="/home/voce/meu-agente" spellCheck={false} />
                </label>
                <button type="submit" className="botao" disabled={ocupado || !pasta.trim()}>
                  <FolderOpen size={14} /> Conferir
                </button>
              </form>
              <p className="dica">
                Para criar: uma pasta com <code>manifest.json</code> e a definição do agente (ou o <code>SKILL.md</code>, ou o código de uma
                ferramenta ou integração);{" "}
                <code>hubagentes validar &lt;pasta&gt;</code> confere e <code>hubagentes empacotar &lt;pasta&gt;</code> gera o .hubpkg.
              </p>
            </section>
          )}

          {pedido && (
            <section className="cartao consentimento" aria-label="Permissões novas">
              <header className="consentimento-topo">
                <ShieldCheck size={18} />
                <div>
                  <span className="sobretitulo">Antes de continuar</span>
                  <h2>{pedido.precisa.length ? `${pedido.nome} pede permissões novas` : `${pedido.nome} roda código no seu computador`}</h2>
                </div>
              </header>
              {pedido.precisa.length > 0 && (
                <ul className="pedidos-do-pacote">
                  {pedido.precisa.map((p) => (
                    <li key={p}>
                      <span>{PERMISSOES[p]}</span>
                      <code>{p}</code>
                      <span className="etiqueta-ia etiqueta-nova">nova</span>
                    </li>
                  ))}
                </ul>
              )}
              {pedido.confianca && (
                <label className="confiar">
                  <input type="checkbox" checked={confiarNoPedido} onChange={(e) => setConfiarNoPedido(e.target.checked)} />
                  <span>Confio neste pacote: o código dele vai rodar no meu computador, com os limites que o hub põe.</span>
                </label>
              )}
              <div className="acoes-linha">
                <button
                  type="button"
                  className="botao botao-primario"
                  disabled={ocupado || (pedido.confianca && !confiarNoPedido)}
                  onClick={() => void agir(pedido, pedido.acao, pedido.precisa, pedido.confianca)}
                >
                  {pedido.precisa.length ? "Permitir e " : "Confiar e "}
                  {pedido.acao === "voltar" ? "voltar" : pedido.acao}
                </button>
                <button type="button" className="botao botao-fantasma" onClick={() => setPedido(null)}>
                  Cancelar
                </button>
              </div>
            </section>
          )}

          {lista && (
            <section aria-label="Instaladas">
              <h2 className="secao-titulo">
                Instaladas <span>{lista.pacotes.length}</span>
              </h2>
              {lista.pacotes.length === 0 ? (
                <p className="dica">Nada instalado ainda. A equipe nativa continua completa.</p>
              ) : (
                <ul className="lista-pacotes">
                  {lista.pacotes.map((p) => (
                    <li key={p.id} className="pacote" data-estado={p.estado}>
                      <div className="pacote-topo">
                        <span className="avatar">
                          {p.agente ? <Personagem cargo={p.agente.cargo} tamanho={26} /> : p.codigo ? <Cpu size={16} /> : <BookOpen size={16} />}
                        </span>
                        <span className="pacote-nome">
                          <strong>{p.agente ? `${p.agente.personagem} · ${p.nome}` : p.nome}</strong>
                          <small>
                            {TIPO[p.tipo]} · versão {p.versao} · {p.publicador.nome} · {p.origem === "pasta" ? `pasta ${p.pasta}` : "arquivo .hubpkg"}
                            {p.assinatura ? ` · assinado (${p.assinatura.chave})` : ""}
                          </small>
                        </span>
                        <span className={cx("pilula", ESTADO[p.estado].classe)}>{ESTADO[p.estado].rotulo}</span>
                      </div>
                      {p.problemas.length > 0 && (
                        <ul className="pacote-problemas" aria-label="Problemas">
                          {p.problemas.map((x) => (
                            <li key={x}>
                              <TriangleAlert size={12} /> {x}
                            </li>
                          ))}
                        </ul>
                      )}
                      {p.estado === "pendente" && (
                        <p className="dica">
                          {p.pendentes.length ? `Pede ${p.pendentes.map((x) => PERMISSOES[x].toLowerCase()).join("; ")}. ` : ""}
                          {p.codigo && !p.codigo.confiado_em ? "Roda código: falta você confirmar que confia nele. " : ""}Ative para ver e aprovar.
                        </p>
                      )}
                      {p.codigo && <CodigoDoPacote pacote={p} aoMudar={() => void ler()} />}
                      <small className="dica pacote-detalhes">
                        Permissões:{" "}
                        {p.permissoes.length ? p.permissoes.map((x) => x.texto.toLowerCase()).join("; ") : "nenhuma"}
                        {p.dependencias.length > 0 && <> · depende de {p.dependencias.map((d) => `${d.id} ${d.faixa}`).join(", ")}</>}
                        {p.dependentes.length > 0 && <> · usado por {p.dependentes.join(", ")}</>}
                      </small>
                      <div className="acoes-linha">
                        {p.agente && p.estado === "ativo" && catalogo.has(p.agente.cargo) && (
                          <button type="button" className="botao botao-p" onClick={() => abrirAgente(p.agente!.cargo)}>
                            Página de {p.agente.personagem}
                          </button>
                        )}
                        {p.estado === "ativo" ? (
                          <button type="button" className="botao botao-p" disabled={ocupado} onClick={() => void agir(p, "desativar")}>
                            Desativar
                          </button>
                        ) : (
                          <button type="button" className="botao botao-p" disabled={ocupado} onClick={() => void agir(p, "ativar")}>
                            {p.estado === "com_problema" ? "Tentar de novo" : "Ativar"}
                          </button>
                        )}
                        {p.origem === "pasta" && (
                          <button type="button" className="botao botao-p" disabled={ocupado} onClick={() => void agir(p, "recarregar")}>
                            <RefreshCw size={13} /> Recarregar a pasta
                          </button>
                        )}
                        {p.anterior && (
                          <button type="button" className="botao botao-p" disabled={ocupado} onClick={() => void agir(p, "voltar")}>
                            <RotateCcw size={13} /> Voltar à {p.anterior}
                          </button>
                        )}
                        {removendo === p.id ? (
                          <>
                            <button type="button" className="botao botao-p botao-perigo" disabled={ocupado} onClick={() => void agir(p, "remover")}>
                              Remover {p.nome}
                            </button>
                            <button type="button" className="botao botao-p botao-fantasma" onClick={() => setRemovendo(null)}>
                              Cancelar
                            </button>
                            <small className="dica">
                              {p.origem === "pasta" ? "A sua pasta não é apagada. " : ""}As tarefas, os resultados e o histórico ficam.
                            </small>
                          </>
                        ) : (
                          <button type="button" className="botao botao-p botao-fantasma" onClick={() => setRemovendo(p.id)}>
                            Remover
                          </button>
                        )}
                      </div>
                      {p.eventos.length > 0 && (
                        <details className="pacote-eventos">
                          <summary>O que aconteceu com ele</summary>
                          <ul>
                            {p.eventos.map((e) => (
                              <li key={`${e.em}-${e.acao}`}>
                                <small>{formatarData(e.em)}</small> {e.texto}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {lista && (
            <details className="cartao recolhivel nativos">
              <summary>
                <Puzzle size={14} /> Nativos do hub <span className="dica">{lista.nativos.length} · protegidos: não se desativam nem se removem</span>
              </summary>
              <div className="nativos-corpo">
                <p className="dica">Agentes: {nativosAgentes.map((n) => `${n.nome} ${n.versao}`).join(", ")}.</p>
                <p className="dica">Skills: {nativasSkills.map((n) => `${n.nome} ${n.versao}`).join(", ")}.</p>
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

/** A tela de consentimento: o que é o pacote, o que pede, de quem depende e se dá para instalar. */
function Consentimento(props: { exame: Exame; ocupado: boolean; aoInstalar: (confiar: boolean) => void; aoCancelar: () => void }) {
  const { exame } = props;
  const p = exame.pacote;
  const novas = exame.permissoes.filter((x) => x.nova).length;
  const verbo = exame.acao === "atualizar" ? "atualizar" : "instalar";
  const [confiar, setConfiar] = useState(false);
  const precisaConfiar = !!exame.codigo && !exame.codigo.confiado;
  return (
    <section className="cartao consentimento" aria-label="Conferir antes de instalar">
      <header className="consentimento-topo">
        <span className="avatar">{p?.agente ? <Personagem cargo={p.agente.cargo} tamanho={26} /> : <Puzzle size={16} />}</span>
        <div>
          <span className="sobretitulo">
            {exame.acao === "atualizar"
              ? `Atualizar da ${exame.versao_atual} para a ${p?.versao}`
              : exame.acao === "reinstalar"
                ? "Instalar de novo"
                : "Conferir antes de instalar"}
          </span>
          <h2>{p?.nome ?? ("nome" in exame.fonte ? exame.fonte.nome : exame.fonte.pasta)}</h2>
          {p && (
            <small className="dica">
              {TIPO[p.tipo] ?? p.tipo} · versão {p.versao} · de {p.publicador.nome} · <code>{p.publicador.id}</code>
            </small>
          )}
        </div>
      </header>
      {p?.descricao && <p>{p.descricao}</p>}
      {p?.agente && (
        <p>
          Entra na equipe como <strong>{p.agente.personagem}</strong>, {p.agente.nome}.
        </p>
      )}
      {p?.skill && (
        <p>
          Skill <code>{p.skill.nome}</code>: {p.skill.descricao}
        </p>
      )}

      {p && (
        <>
          <h3 className="secao-titulo">O que ele pede</h3>
          {exame.permissoes.length === 0 ? (
            <p className="dica">Nenhuma permissão: o pacote só traz instruções.</p>
          ) : (
            <ul className="pedidos-do-pacote">
              {exame.permissoes.map((x) => (
                <li key={x.id}>
                  <span>{x.texto}</span>
                  <code>{x.id}</code>
                  {x.nova ? <span className="etiqueta-ia etiqueta-nova">nova</span> : <span className="etiqueta-ia etiqueta-pago">já aprovada</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="dica">
            O hub continua decidindo cada uso: pastas, envios e comandos seguem as regras de Ferramentas e Conexões. Instalar não dá acesso a
            nada além disto.
          </p>
          {exame.codigo && (
            <>
              <h3 className="secao-titulo">O código</h3>
              <p className="dica">Roda num processo separado, fora do hub, e só faz o que está declarado:</p>
              <ul className={cx("barreiras", !exame.codigo.isolamento.arquivos && "erro")}>
                {barreiras(exame.codigo).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <h3 className="secao-titulo">Ferramentas que os agentes recebem</h3>
              <ul className="pedidos-do-pacote">
                {exame.codigo.ferramentas.map((f) => (
                  <li key={f.nome}>
                    <span className={cx("etiqueta-ia", f.acesso !== "ler" && "etiqueta-pergunta")}>{ACESSO[f.acesso]}</span>
                    <span>
                      <strong>{f.titulo}</strong>: {f.descricao}
                    </span>
                  </li>
                ))}
              </ul>
              {exame.codigo.credenciais.length > 0 && (
                <p className="dica">
                  <KeyRound size={12} /> Pede {exame.codigo.credenciais.map((c) => c.rotulo).join(", ")}: você digita depois de instalar; fica no cofre do
                  sistema e só este pacote recebe.
                </p>
              )}
              <p className="dica">Depois de instalar, você escolhe quais agentes recebem as ferramentas.</p>
            </>
          )}
          {exame.dependencias.length > 0 && (
            <>
              <h3 className="secao-titulo">Depende de</h3>
              <ul className="pedidos-do-pacote">
                {exame.dependencias.map((d) => (
                  <li key={d.id}>
                    {d.ok ? <CircleCheck size={13} className="ok" /> : <CircleX size={13} className="erro" />}
                    <code>{d.id}</code>
                    <span>
                      {d.faixa}
                      {d.instalada ? ` · instalada: ${d.instalada}` : " · não instalada"}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="dica consentimento-assinatura">
            {exame.assinatura.estado === "assinado"
              ? `Assinado: chave ${exame.assinatura.chave}. As próximas versões precisam da mesma chave.`
              : exame.assinatura.estado === "pasta"
                ? "Pasta de desenvolvimento: o hub lê a pasta onde ela está; use Recarregar depois de mudar algo."
                : "Sem assinatura: instale só se o arquivo veio de quem você confia."}
          </p>
        </>
      )}

      {exame.problemas.length > 0 && (
        <div className="pacote-problemas" role="alert">
          <strong>Não dá para {verbo}:</strong>
          <ul>
            {exame.problemas.map((x) => (
              <li key={x}>
                <TriangleAlert size={12} /> {x}
              </li>
            ))}
          </ul>
        </div>
      )}
      {exame.avisos.length > 0 && (
        <ul className="pacote-avisos">
          {exame.avisos.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
      {precisaConfiar && exame.ok && (
        <label className="confiar">
          <input type="checkbox" checked={confiar} onChange={(e) => setConfiar(e.target.checked)} />
          <span>
            Confio em {p?.publicador.nome ?? "quem fez este pacote"}: o código vai rodar no meu computador, com os limites acima.
          </span>
        </label>
      )}
      <div className="acoes-linha">
        <button
          type="button"
          className="botao botao-primario"
          disabled={!exame.ok || props.ocupado || (precisaConfiar && !confiar)}
          onClick={() => props.aoInstalar(confiar)}
        >
          {novas ? `Permitir e ${verbo}` : verbo === "atualizar" ? "Atualizar" : "Instalar"}
        </button>
        <button type="button" className="botao botao-fantasma" onClick={props.aoCancelar}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

/**
 * Etapa 13: o código de um pacote instalado. As ferramentas, quem usa (os cargos da equipe) e as
 * credenciais (o valor vai direto para o cofre do hub; a página só sabe se está guardada).
 */
function CodigoDoPacote(props: { pacote: Pacote; aoMudar: () => void }) {
  const p = props.pacote;
  const c = p.codigo!;
  const acoes = useLoja.getState;
  const [ocupado, setOcupado] = useState(false);
  const [valores, setValores] = useState<Record<string, string>>({});
  const confiado = !!c.confiado_em;

  async function mandar(caminho: string, corpo: unknown, feito: string) {
    setOcupado(true);
    try {
      const r = await chamar(`/${encodeURIComponent(p.id)}/${caminho}`, corpo);
      if (r.status !== 200) {
        acoes().avisar(mensagem(r.dados), "erro");
        return false;
      }
      acoes().avisar(feito, "ok");
      props.aoMudar();
      return true;
    } finally {
      setOcupado(false);
    }
  }

  const alternar = (cargo: string) => {
    const lista = c.cargos.includes(cargo) ? c.cargos.filter((x) => x !== cargo) : [...c.cargos, cargo];
    const nome = catalogo.get(cargo)?.personagem.nome ?? cargo;
    void mandar("uso", { cargos: lista }, c.cargos.includes(cargo) ? `${nome} não usa mais ${p.nome}.` : `${nome} agora usa ${p.nome}.`);
  };

  async function guardar(id: string, rotulo: string, apagar = false) {
    const valor = apagar ? "" : (valores[id] ?? "").trim();
    if (!apagar && !valor) return;
    if (await mandar("credencial", { credencial: id, valor }, apagar ? `${rotulo} apagado do cofre.` : `${rotulo} guardado no cofre.`)) {
      setValores((v) => ({ ...v, [id]: "" }));
    }
  }

  return (
    <div className="codigo-do-pacote">
      <small className="dica">
        Ferramentas: {c.ferramentas.map((f) => `${f.titulo} (${ACESSO[f.acesso]})`).join("; ")}. Limites: {c.limites.tempo_s} s, {c.limites.memoria_mb} MB
        {c.rede.length ? `; rede só para ${c.rede.join(", ")}` : "; sem rede"}.
      </small>
      {!c.isolamento.arquivos && (
        <p className="erro-linha">
          <TriangleAlert size={12} /> Este computador não consegue isolar o código: as ferramentas ficam paradas.
        </p>
      )}
      {c.problema && (
        <p className="erro-linha">
          <TriangleAlert size={12} /> Ao rodar: {c.problema}
        </p>
      )}
      {confiado && (
        <>
          <fieldset className="quem-usa" disabled={ocupado}>
            <legend>Quem usa as ferramentas</legend>
            <div className="quem-usa-lista">
              {cargos.map((a) => (
                <label key={a.id} className={cx("quem-usa-item", c.cargos.includes(a.id) && "marcado")}>
                  <input type="checkbox" checked={c.cargos.includes(a.id)} onChange={() => alternar(a.id)} />
                  <Personagem cargo={a.id} tamanho={18} /> {a.personagem.nome}
                </label>
              ))}
            </div>
            <small className="dica">
              {c.cargos.length === 0
                ? "Ninguém usa ainda: marque quem pode usar."
                : c.cargos_padrao
                  ? "O padrão: os agentes que dependem deste pacote."
                  : "Escolhido por você."}{" "}
              {!c.cargos_padrao && (
                <button type="button" className="link" onClick={() => void mandar("uso", { cargos: null }, `${p.nome}: quem usa voltou ao padrão.`)}>
                  Voltar ao padrão
                </button>
              )}
            </small>
          </fieldset>
          {c.credenciais.map((x) => (
            <form
              key={x.id}
              className="credencial-linha"
              onSubmit={(e) => {
                e.preventDefault();
                void guardar(x.id, x.rotulo);
              }}
            >
              <label className="campo">
                <span>
                  <KeyRound size={12} /> {x.rotulo} {x.guardada ? <span className="pilula pilula-ok">guardado no cofre</span> : <span className="pilula pilula-aviso">falta</span>}
                </span>
                <input
                  type="password"
                  autoComplete="off"
                  value={valores[x.id] ?? ""}
                  onChange={(e) => setValores((v) => ({ ...v, [x.id]: e.target.value }))}
                  placeholder={x.guardada ? "Digite para trocar" : "Cole aqui"}
                  aria-label={x.rotulo}
                />
              </label>
              <button type="submit" className="botao botao-p" disabled={ocupado || !(valores[x.id] ?? "").trim()}>
                Guardar
              </button>
              {x.guardada && (
                <button type="button" className="botao botao-p botao-fantasma" disabled={ocupado} onClick={() => void guardar(x.id, x.rotulo, true)}>
                  Apagar
                </button>
              )}
            </form>
          ))}
        </>
      )}
    </div>
  );
}
