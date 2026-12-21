/**
 * D120: os projetos. A lista é uma grade de cards; cada card abre a página do projeto, com o campo para
 * começar uma conversa nele, as conversas recentes e o que vale para todas: as instruções, o contexto
 * (arquivos de consulta) e o que roda sozinho.
 */
import { descreverGatilhoDaSessao, type GatilhoDaSessao, lerAgendamento, LIMITES_DO_PROJETO, nomeDaPasta, quandoEmPalavras, type Sessao } from "@hubagentes/nucleo";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { anexar } from "../anexos";
import { mensagemDe, pedir } from "../api";
import { useLoja } from "../loja";
import { type ProjetoNaTela, projetoDaPasta, projetosDe } from "../projetos";
import { Entrada } from "./Entrada";
import { Desenho, type NomeDoDesenho } from "./icones";
import { estadoNaLista } from "./Lateral";
import { Menu, NomeNoTitulo, Opcao } from "./Menu";
import { LinhaDaConversa, LinhaDaTarefa, Pagina, semAcento, tarefasDe, useGatilhos } from "./Paginas";
import { EscolherPasta } from "./Pastas";
import { type EstadoSkills, iasEmTexto, useSkills } from "./Skills";

/** "hoje", "ontem", "14 de abr.", "14 de abr. de 2025". */
export function dataCurta(iso: string, agora = new Date()): string {
  const d = new Date(iso);
  const dias = Math.round((new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
  if (dias === 0) return "hoje";
  if (dias === 1) return "ontem";
  return d.toLocaleDateString("pt-BR", { day: "numeric", month: "short", ...(d.getFullYear() === agora.getFullYear() ? {} : { year: "numeric" }) });
}

/** Os projetos com todas as palavras da busca no nome, na ordem escolhida. */
export function ordenarProjetos(projetos: readonly ProjetoNaTela[], busca: string, ordem: "data" | "nome"): ProjetoNaTela[] {
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean);
  const achados = projetos.filter((p) => palavras.every((x) => semAcento(p.nome).includes(x)));
  return ordem === "nome" ? achados.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })) : achados;
}

export function Projetos() {
  const sessoes = useLoja((s) => s.sessoes);
  const guardados = useLoja((s) => s.projetos);
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<"data" | "nome">("data");
  const [novo, setNovo] = useState(false);
  const todos = projetosDe(sessoes, guardados);
  const achados = ordenarProjetos(todos, busca, ordem);
  return (
    <Pagina
      titulo="Projetos"
      texto="Cada projeto é uma pasta do computador com conversas, instruções e arquivos."
      acao={
        <button type="button" className="botao-p" onClick={() => setNovo(true)}>
          Novo projeto
        </button>
      }
    >
      {todos.length ? (
        <div className="busca-linha">
          <input className="busca" type="search" aria-label="Buscar projetos" placeholder="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <button type="button" className="texto-botao" onClick={() => setOrdem(ordem === "data" ? "nome" : "data")} title="Trocar a ordem">
            {ordem === "data" ? "mais recentes" : "por nome"}
          </button>
        </div>
      ) : null}
      {achados.length ? (
        <ul className="cards">
          {achados.map((p) => (
            <CardDoProjeto key={p.pasta} projeto={p} />
          ))}
        </ul>
      ) : (
        <p className="vazio">{todos.length ? `Nenhum projeto com "${busca}".` : "Nenhum projeto ainda. Crie um para juntar conversas que usam os mesmos arquivos e as mesmas instruções."}</p>
      )}
      {novo ? <NovoProjeto aoFechar={() => setNovo(false)} /> : null}
    </Pagina>
  );
}

function CardDoProjeto(props: { projeto: ProjetoNaTela }) {
  const p = props.projeto;
  const aoVivo = useLoja((s) => s.aoVivo);
  const pontos = p.conversas.map((s) => estadoNaLista(s, aoVivo[s.id]).ponto);
  const ponto = pontos.includes("espera") ? "espera" : pontos.includes("rodando") ? "rodando" : undefined;
  const n = p.conversas.length;
  return (
    <li>
      <button type="button" className="card" title={p.pasta} onClick={() => useLoja.getState().irPara({ tela: "projeto", pasta: p.pasta })}>
        <span className="card-icone">
          <Desenho nome="projetos" />
        </span>
        <span className="card-texto">
          <span className="card-nome">{p.nome}</span>
          <span className="card-sub">
            {ponto ? <span className={`pilula-detalhe ${ponto}`}>{ponto === "espera" ? "esperando você" : "trabalhando"}</span> : <span>{dataCurta(p.em)}</span>}
            <span>{n === 0 ? "sem conversas" : n === 1 ? "1 conversa" : `${n} conversas`}</span>
          </span>
        </span>
      </button>
    </li>
  );
}

function Janela(props: { titulo: string; aoFechar: () => void; children: ReactNode }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.aoFechar();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [props.aoFechar]);
  return (
    <div className="veu" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && props.aoFechar()}>
      <div className="janela" role="dialog" aria-modal="true" aria-label={props.titulo}>
        <div className="janela-cab">
          <h2>{props.titulo}</h2>
          <button type="button" className="botao-icone" aria-label="Fechar" onClick={props.aoFechar}>
            <Desenho nome="fechar" tam={16} />
          </button>
        </div>
        {props.children}
      </div>
    </div>
  );
}

function NovoProjeto(props: { aoFechar: () => void }) {
  const [nome, setNome] = useState("");
  const [pasta, setPasta] = useState<string | undefined>();
  const [escolher, setEscolher] = useState(false);
  const [criando, setCriando] = useState(false);
  const pronto = !!nome.trim() || !!pasta;
  const criar = async () => {
    if (!pronto || criando) return;
    setCriando(true);
    const ok = await useLoja.getState().criarProjeto(nome.trim(), pasta);
    if (!ok) setCriando(false);
  };
  if (escolher) {
    return (
      <EscolherPasta
        inicial={pasta}
        aoFechar={() => setEscolher(false)}
        aoEscolher={(caminho) => {
          setPasta(caminho ?? undefined);
          setEscolher(false);
        }}
      />
    );
  }
  return (
    <Janela titulo="Novo projeto" aoFechar={props.aoFechar}>
      <label className="campo">
        Nome
        <input
          value={nome}
          autoFocus
          maxLength={LIMITES_DO_PROJETO.nome}
          placeholder={pasta ? nomeDaPasta(pasta) : "Loja virtual"}
          onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void criar()}
        />
      </label>
      <div className="linha-lista">
        <div className="linha-nome">
          {pasta ? pasta : "Uma pasta nova, com o nome do projeto"}
          <div className="linha-sub">{pasta ? "As IAs leem e mudam os arquivos que já estão nela." : "Já tem os arquivos numa pasta? Use ela."}</div>
        </div>
        {pasta ? (
          <button type="button" className="botao" onClick={() => setPasta(undefined)}>
            Criar uma nova
          </button>
        ) : null}
        <button type="button" className="botao" onClick={() => setEscolher(true)}>
          {pasta ? "Trocar" : "Usar uma pasta"}
        </button>
      </div>
      <div className="acoes">
        <span className="mola" />
        <button type="button" className="botao-p" disabled={!pronto || criando} onClick={() => void criar()}>
          Criar projeto
        </button>
      </div>
    </Janela>
  );
}

const RECENTES = 5;

/** A página de um projeto. */
export function Projeto() {
  const rota = useLoja((s) => s.rota);
  const sessoes = useLoja((s) => s.sessoes);
  const guardados = useLoja((s) => s.projetos);
  const gatilhos = useGatilhos();
  const [renomeando, setRenomeando] = useState(false);
  const [todas, setTodas] = useState(false);
  const loja = useLoja.getState;
  const pasta = rota.tela === "projeto" ? rota.pasta : "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: outro projeto começa do zero
  useEffect(() => {
    setRenomeando(false);
    setTodas(false);
  }, [pasta]);

  const p = projetoDaPasta(projetosDe(sessoes, guardados), pasta);
  if (!p) {
    return (
      <Pagina titulo="Esse projeto não está mais aqui" texto="As conversas dele foram apagadas, ou ele saiu da lista. Os arquivos continuam na pasta.">
        <button type="button" className="botao" onClick={() => loja().irPara({ tela: "projetos" })}>
          Ver os projetos
        </button>
      </Pagina>
    );
  }
  const tarefas = tarefasDe(p.conversas, gatilhos);
  const conversas = p.conversas.filter((s) => !tarefas.includes(s));
  const visiveis = todas ? conversas : conversas.slice(0, RECENTES);

  return (
    <div className="rolo">
      <div className="pagina projeto">
        <div className="projeto-topo">
          <nav className="trilha" aria-label="Onde você está">
            <button type="button" onClick={() => loja().irPara({ tela: "projetos" })}>
              Projetos
            </button>
            <span aria-hidden="true">/</span>
            <span>{p.nome}</span>
          </nav>
          <MenuDoProjeto projeto={p} aoRenomear={() => setRenomeando(true)} />
        </div>
        <NomeNoTitulo nome={p.nome} rotulo="Nome do projeto" editando={renomeando} aoSalvar={(nome) => void loja().noProjeto("mudar", { pasta: p.pasta, nome })} aoFechar={() => setRenomeando(false)} />
        <button type="button" className="projeto-pasta" title="Abrir a pasta" onClick={() => void loja().noProjeto("abrir", { pasta: p.pasta })}>
          {p.pasta}
        </button>

        <Entrada key={p.pasta} projeto={p.pasta} autoFocus placeholder={`Nova conversa em ${p.nome}`} />

        {visiveis.length ? (
          <section className="grupo" aria-label="Recentes">
            <h2>Recentes</h2>
            <ul className="linhas">
              {visiveis.map((s) => (
                <LinhaDaConversa key={s.id} sessao={s} />
              ))}
            </ul>
            {conversas.length > visiveis.length ? (
              <button type="button" className="texto-botao" onClick={() => setTodas(true)}>
                ver todas ({conversas.length})
              </button>
            ) : null}
          </section>
        ) : null}

        <div className="blocos">
          <Instrucoes key={`i-${p.pasta}`} projeto={p} />
          <Contexto key={`c-${p.pasta}`} projeto={p} />
          <Programado key={`p-${p.pasta}`} projeto={p} tarefas={tarefas} gatilhos={gatilhos} />
          <SkillsDoProjeto key={`s-${p.pasta}`} pasta={p.pasta} />
        </div>
      </div>
    </div>
  );
}

function MenuDoProjeto(props: { projeto: ProjetoNaTela; aoRenomear: () => void }) {
  const p = props.projeto;
  const loja = useLoja.getState;
  return (
    <Menu rotulo="Mais opções do projeto">
      {(fechar) => {
        const item = (nome: string, fazer: () => void, nota?: string) => (
          <Opcao
            nome={nome}
            nota={nota}
            aoEscolher={() => {
              fechar();
              fazer();
            }}
          />
        );
        return (
          <>
            {item("Renomear", props.aoRenomear, "a pasta não muda")}
            {item("Abrir a pasta", () => void loja().noProjeto("abrir", { pasta: p.pasta }))}
            {item("Copiar o caminho da pasta", () => loja().copiarPasta(p.pasta))}
            {p.conversas.length
              ? null
              : item(
                  "Tirar da lista",
                  () => {
                    void loja()
                      .noProjeto("esquecer", { pasta: p.pasta })
                      .then((ok) => ok && loja().irPara({ tela: "projetos" }));
                  },
                  "a pasta fica",
                )}
          </>
        );
      }}
    </Menu>
  );
}

/** Uma das partes do projeto: o nome, quanto tem, o botão e o conteúdo. */
function Bloco(props: { icone: NomeDoDesenho; nome: string; conta?: string | undefined; texto: string; vazio: boolean; acao: string; aoClicar: () => void; desligado?: boolean; children?: ReactNode }) {
  return (
    <section className="bloco" aria-label={props.nome}>
      <div className="bloco-cab">
        <Desenho nome={props.icone} />
        <h2>{props.nome}</h2>
        {props.conta ? <span className="fraco">{props.conta}</span> : null}
        <span className="mola" />
        <button type="button" className="texto-botao" aria-label={`${props.acao}: ${props.nome}`} disabled={props.desligado} onClick={props.aoClicar}>
          {props.acao}
        </button>
      </div>
      {props.vazio ? <p className="bloco-texto">{props.texto}</p> : null}
      {props.children}
    </section>
  );
}

function Instrucoes(props: { projeto: ProjetoNaTela }) {
  const { pasta, guardado } = props.projeto;
  const atuais = guardado?.instrucoes ?? "";
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(atuais);
  const [salvando, setSalvando] = useState(false);
  const abrir = () => {
    setTexto(atuais);
    setEditando(true);
  };
  const salvar = async () => {
    setSalvando(true);
    const ok = await useLoja.getState().noProjeto("mudar", { pasta, instrucoes: texto });
    setSalvando(false);
    if (ok) setEditando(false);
  };
  return (
    <Bloco icone="instrucoes" nome="Instruções" texto="O que toda IA segue neste projeto: o tom, o formato, o que nunca fazer." vazio={!atuais && !editando} acao={editando ? "Cancelar" : atuais ? "Editar" : "Adicionar"} aoClicar={() => (editando ? setEditando(false) : abrir())}>
      {editando ? (
        <div className="bloco-corpo">
          <textarea
            className="campo-texto"
            aria-label="Instruções do projeto"
            rows={6}
            autoFocus
            maxLength={LIMITES_DO_PROJETO.instrucoes}
            value={texto}
            placeholder="Escreva em português simples. Os valores são em reais. Nunca apague arquivos da pasta originais."
            onChange={(e) => setTexto(e.target.value)}
          />
          <div className="acoes">
            <span className="mola" />
            <button type="button" className="botao-p" disabled={salvando || texto.trim() === atuais} onClick={() => void salvar()}>
              Salvar
            </button>
          </div>
        </div>
      ) : atuais ? (
        <p className="bloco-corpo instrucoes">{atuais}</p>
      ) : null}
    </Bloco>
  );
}

function Contexto(props: { projeto: ProjetoNaTela }) {
  const { pasta, guardado } = props.projeto;
  const arquivos = guardado?.contexto ?? [];
  const [lendo, setLendo] = useState(0);
  const campo = useRef<HTMLInputElement>(null);
  const juntar = async (lista: File[]) => {
    setLendo(lista.length);
    const lidos = [];
    for (const f of lista) {
      try {
        lidos.push(await anexar(f));
      } catch (e) {
        useLoja.getState().avisar(mensagemDe(e));
      }
    }
    if (lidos.length) await useLoja.getState().noProjeto("juntar", { pasta, arquivos: lidos });
    setLendo(0);
  };
  return (
    <Bloco
      icone="contexto"
      nome="Contexto"
      conta={arquivos.length ? (arquivos.length === 1 ? "1 arquivo" : `${arquivos.length} arquivos`) : undefined}
      texto="Arquivos de consulta que vão junto com todo pedido. Os da pasta do projeto a IA já lê."
      vazio={!arquivos.length && !lendo}
      acao={lendo ? "Lendo…" : "Adicionar"}
      desligado={lendo > 0}
      aoClicar={() => campo.current?.click()}
    >
      {arquivos.length ? (
        <div className="bloco-corpo anexos">
          {arquivos.map((a) => (
            <span key={a.nome} className="anexo" title={a.aviso}>
              {a.nome}
              <button type="button" aria-label={`Tirar ${a.nome}`} onClick={() => void useLoja.getState().noProjeto("tirar", { pasta, arquivo: a.nome })}>
                <Desenho nome="fechar" tam={12} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <input
        ref={campo}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const lista = [...(e.target.files ?? [])];
          e.target.value = "";
          if (lista.length) void juntar(lista);
        }}
      />
    </Bloco>
  );
}

function Programado(props: { projeto: ProjetoNaTela; tarefas: readonly Sessao[]; gatilhos: ReturnType<typeof useGatilhos> }) {
  const { projeto, tarefas } = props;
  const [abrir, setAbrir] = useState(false);
  return (
    <Bloco
      icone="agendado"
      nome="Programado"
      conta={tarefas.length ? (tarefas.length === 1 ? "1 tarefa" : `${tarefas.length} tarefas`) : undefined}
      texto="O que roda sozinho, no horário ou quando chega um arquivo."
      vazio={!tarefas.length}
      acao="Adicionar"
      aoClicar={() => setAbrir(true)}
    >
      {tarefas.length ? (
        <ul className="bloco-corpo">
          {tarefas.map((s) => (
            <LinhaDaTarefa key={s.id} sessao={s} gatilhos={props.gatilhos} />
          ))}
        </ul>
      ) : null}
      {abrir ? <Programar projeto={projeto} aoFechar={() => setAbrir(false)} /> : null}
    </Bloco>
  );
}

/** O pedido e o que faz ele começar. A IA monta o plano numa conversa do projeto, e a pessoa confere e agenda. */
function Programar(props: { projeto: ProjetoNaTela; aoFechar: () => void }) {
  const { pasta } = props.projeto;
  const [oque, setOque] = useState("");
  const [tipo, setTipo] = useState<"horario" | "arquivo" | "email">("horario");
  const [horario, setHorario] = useState("");
  const [onde, setOnde] = useState(pasta);
  const [padrao, setPadrao] = useState("");
  const [de, setDe] = useState("");
  const [assunto, setAssunto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const agendamento = tipo === "horario" ? lerAgendamento(horario) : undefined;
  const pronto = !!oque.trim() && (tipo === "horario" ? !!agendamento : tipo === "email" ? !!(de.trim() || assunto.trim()) : !!onde.trim());

  const montar = async () => {
    if (!pronto || enviando) return;
    setEnviando(true);
    // D124: o e-mail também começa uma tarefa do projeto (o filtro é obrigatório).
    const gatilho: GatilhoDaSessao = tipo === "email" ? { tipo: "email", de: de.trim(), assunto: assunto.trim() } : { tipo: "arquivo", pasta: onde.trim(), padrao: padrao.trim() };
    const quando = agendamento ? quandoEmPalavras(agendamento) : `Sempre que ${descreverGatilhoDaSessao(gatilho).replace(/^quando /, "")}`;
    const ok = await useLoja.getState().enviar(`${oque.trim()}\n\nQuando: ${quando}.`, undefined, agendamento ? { agendamento } : { gatilho });
    if (!ok) setEnviando(false);
  };

  return (
    <Janela titulo={`Programar em ${props.projeto.nome}`} aoFechar={props.aoFechar}>
      <label className="campo">
        O que fazer
        <textarea className="campo-texto" rows={3} autoFocus value={oque} placeholder="Compare as vendas com as da semana anterior e monte um PDF." onChange={(e) => setOque(e.target.value)} />
      </label>
      <div className="formulario">
        <label className="campo">
          Quando
          <select value={tipo} onChange={(e) => setTipo(e.target.value as "horario" | "arquivo" | "email")}>
            <option value="horario">num horário</option>
            <option value="arquivo">chegar um arquivo</option>
            <option value="email">chegar um e-mail</option>
          </select>
        </label>
        {tipo === "horario" ? (
          <label className="campo">
            Horário
            <input value={horario} placeholder="toda segunda às 8h" onChange={(e) => setHorario(e.target.value)} />
          </label>
        ) : tipo === "email" ? (
          <>
            <label className="campo">
              De
              <input value={de} placeholder="fornecedor@empresa.com" onChange={(e) => setDe(e.target.value)} />
            </label>
            <label className="campo largo">
              Assunto contém
              <input value={assunto} placeholder="pedido" onChange={(e) => setAssunto(e.target.value)} />
            </label>
          </>
        ) : (
          <>
            <label className="campo estreito">
              Arquivos
              <input value={padrao} placeholder="*.csv" onChange={(e) => setPadrao(e.target.value)} />
            </label>
            <label className="campo largo">
              Pasta
              <input value={onde} onChange={(e) => setOnde(e.target.value)} />
            </label>
          </>
        )}
      </div>
      <p className="prosa">
        {tipo === "horario" && horario.trim() && !agendamento
          ? 'Escreva com o dia e a hora: "todo dia às 18h", "toda segunda às 8h", "amanhã às 14h".'
          : tipo === "email"
            ? "Pelo Google conectado em Ferramentas, só lendo. A IA monta o plano numa conversa do projeto, e o texto de cada e-mail chega a ela como texto de fora."
            : "A IA monta o plano numa conversa do projeto. Você confere e clica em Agendar."}
      </p>
      <div className="acoes">
        <span className="mola" />
        <button type="button" className="botao-p" disabled={!pronto || enviando} onClick={() => void montar()}>
          Montar o plano
        </button>
      </div>
    </Janela>
  );
}

/**
 * D130: as skills que as IAs acham na pasta do projeto. "Pôr" copia uma das skills das IAs para
 * .claude/skills e .agents/skills; só as que o EQUINOX pôs têm o "x" (apagar a pasta pede um segundo clique).
 */
function SkillsDoProjeto(props: { pasta: string }) {
  const [dados, carregar] = useSkills(props.pasta);
  const [escolhendo, setEscolhendo] = useState(false);
  const [escolhida, setEscolhida] = useState("");
  const [apagando, setApagando] = useState<string | undefined>();
  const [ocupado, setOcupado] = useState(false);
  const doProjeto = dados?.projeto ?? [];
  const nomes = new Set(doProjeto.map((s) => s.nome));
  const opcoes = (dados?.globais ?? []).filter((s) => !nomes.has(s.nome));
  const fazer = async (rota: string, corpo: Record<string, string>) => {
    setOcupado(true);
    try {
      const r = await pedir<Pick<EstadoSkills, "projeto">>(rota, { pasta: props.pasta, ...corpo });
      if (dados) await carregar({ ...dados, projeto: r.projeto ?? [] });
      setEscolhendo(false);
      setEscolhida("");
    } catch (e) {
      useLoja.getState().avisar(mensagemDe(e));
    }
    setApagando(undefined);
    setOcupado(false);
  };
  return (
    <Bloco
      icone="skills"
      nome="Skills"
      conta={doProjeto.length ? (doProjeto.length === 1 ? "1 skill" : `${doProjeto.length} skills`) : undefined}
      texto="Instruções prontas (SKILL.md) que o Claude Code, o Codex e o Antigravity leem nesta pasta. Ponha aqui uma das suas."
      vazio={!doProjeto.length && !escolhendo}
      acao={escolhendo ? "Cancelar" : "Pôr"}
      desligado={!dados || ocupado}
      aoClicar={() => setEscolhendo(!escolhendo)}
    >
      {escolhendo ? (
        <div className="bloco-corpo">
          {opcoes.length ? (
            <div className="acoes">
              <select className="seletor-skill" aria-label="Skill para pôr no projeto" value={escolhida} onChange={(e) => setEscolhida(e.target.value)}>
                <option value="">Escolha uma skill…</option>
                {opcoes.map((s) => (
                  <option key={s.pasta} value={s.pasta}>
                    {s.nome} ({iasEmTexto(s.ias)})
                  </option>
                ))}
              </select>
              <button type="button" className="botao-p" disabled={!escolhida || ocupado} onClick={() => void fazer("/api/skills/por", { skill: escolhida })}>
                Pôr no projeto
              </button>
            </div>
          ) : (
            <p className="nota-skill">
              {dados?.globais.length ? "Todas as suas skills já estão neste projeto." : "Nenhuma skill nas pastas das IAs. A página Skills mostra onde cada uma procura."}
            </p>
          )}
          {opcoes.length ? <p className="nota-skill">A pasta da skill é copiada para .claude/skills e .agents/skills deste projeto.</p> : null}
        </div>
      ) : null}
      {doProjeto.length ? (
        <div className="bloco-corpo anexos">
          {doProjeto.map((s) => {
            const dir = s.dir ?? s.nome;
            const todas = s.ias.length === 3;
            return apagando === dir ? (
              <span key={s.pasta} className="anexo">
                Apagar a pasta de {s.nome}?
                <button type="button" className="texto-botao" disabled={ocupado} onClick={() => void fazer("/api/skills/tirar", { dir })}>
                  apagar
                </button>
                <button type="button" className="texto-botao" onClick={() => setApagando(undefined)}>
                  não
                </button>
              </span>
            ) : (
              <span key={s.pasta} className="anexo" title={`${s.descricao}\n${s.lugares.join(", ")}`}>
                {s.nome}
                {todas ? null : <span className="fraco">só {iasEmTexto(s.ias)}</span>}
                {s.do_hub ? (
                  <button type="button" aria-label={`Tirar ${s.nome} do projeto`} onClick={() => setApagando(dir)}>
                    <Desenho nome="fechar" tam={12} />
                  </button>
                ) : null}
              </span>
            );
          })}
        </div>
      ) : null}
    </Bloco>
  );
}
