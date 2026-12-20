/**
 * D114: uma execução como no terminal (o protótipo Main): cada etapa com ✓/◆, a IA e o modelo, o que
 * ela fez (as ações, os arquivos criados e editados), a lista de afazeres, a linha de status e o
 * campo de recado. Falhou? A etapa espera a pessoa: tentar de novo, noutra IA, ou parar. D115: um
 * comando ocupa uma linha (o resto abre com um clique) e os arquivos abrem daqui.
 */
import { type EstadoDaEtapa, type MudancasDaEtapa, mudancasDaEtapa, type Provedor } from "@hubagentes/nucleo";
import { type KeyboardEvent, useEffect, useState } from "react";
import { iaEModelo, nomeDaIa } from "../ias";
import { useLoja } from "../loja";
import type { AoVivo, TrabalhoAoVivo } from "../tipos";
import { arquivosDaExecucao, arquivosMudados, type BlocoDaConversa, duracao, type EtapaNaTela, type LinhaDaEtapa, type ParteDaExecucao, primeiraFrase, quemFez, type Resposta } from "../transcricao";
import { Hexagono } from "./icones";
import { Arquivo, ComArquivos, Markdown } from "./Markdown";
import { SeletoresDeIa } from "./Seletor";

type BlocoExecucao = Extract<BlocoDaConversa, { tipo: "execucao" }>;

/** O relógio da tela: muda a cada segundo enquanto `ativo`. */
export function useAgora(ativo: boolean): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!ativo) return;
    setAgora(Date.now());
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ativo]);
  return agora;
}

const segundosDesde = (inicio: string, agora: number) => Math.max(0, Math.round((agora - Date.parse(inicio)) / 1000));

export function fazendo(t: Pick<TrabalhoAoVivo, "fase" | "ferramenta">): string {
  if (t.fase === "permissao") return "Esperando você…";
  if (t.fase === "delegando") return "Delegando…";
  if (t.fase === "ferramenta") return "Trabalhando…";
  return "Pensando…";
}

const MOTIVO: Record<string, string> = { agenda: "começou sozinha, pelo horário", gatilho: "começou por um gatilho", mcp: "começou pelo MCP" };

export function Terminal(props: {
  bloco: BlocoExecucao;
  vivo: AoVivo | null;
  /** As cópias já desfeitas (o "Desfazer" some). */
  desfeitas: ReadonlySet<string>;
  /** É a execução que ainda está aberta (mostra o recado). */
  aberta: boolean;
  /** D115: a pessoa permitiu tudo nesta conversa. */
  liberada?: boolean | undefined;
}) {
  const { bloco, vivo } = props;
  const x = bloco.execucao;
  const trabalhos = Object.values(vivo?.trabalhos ?? {}).filter((t) => t.execucao === x.id);
  const agora = useAgora(trabalhos.length > 0);
  const total = x.plano?.etapas.length ?? x.etapas.length;
  const rodando = x.etapas.filter((e) => e.estado === "trabalhando");
  const falhou = x.etapas.find((e) => e.estado === "falhou");
  const atual = rodando[0] ?? falhou ?? (x.fim ? x.etapas.at(-1) : x.etapas.find((e) => e.estado === "na_fila")) ?? x.etapas.at(-1);
  const nAtual = atual ? (x.plano?.etapas.findIndex((e) => e.id === atual.id) ?? 0) + 1 : 0;
  const etapaDoPlano = atual ? x.plano?.etapas.find((e) => e.id === atual.id) : undefined;
  const trabalhoAtual = atual ? vivo?.trabalhos[atual.id] : undefined;
  const mudados = arquivosMudados(x, props.desfeitas);
  const [revisar, setRevisar] = useState(false);
  const loja = useLoja.getState;

  const topo = x.fim
    ? `Execução #${x.n} · ${x.fim.estado === "feita" ? "feita" : x.fim.estado === "parada" ? "parada" : "falhou"} em ${duracao(x.fim.ms)}`
    : atual
      ? `Etapa ${nAtual} de ${total} · ${atual.titulo}`
      : `Execução #${x.n}`;

  // O seletor do topo: a etapa que ainda não começou muda o plano; a que falhou tenta de novo na IA escolhida.
  const podeMudar = !x.fim && !!atual && !!x.plano && (atual.estado === "na_fila" || atual.estado === "falhou");
  const provedorTopo = (atual?.provedor ?? etapaDoPlano?.ia ?? "auto") as Provedor | "auto";
  const modeloTopo = atual?.estado === "na_fila" ? (etapaDoPlano?.modelo ?? "") : (atual?.modelo ?? "");

  const contexto = trabalhoAtual?.contexto?.janela ? Math.round((trabalhoAtual.contexto.usados / trabalhoAtual.contexto.janela) * 100) : undefined;
  const segundos = trabalhos.length ? Math.max(...trabalhos.map((t) => segundosDesde(t.inicio, agora))) : 0;

  return (
    <section className="terminal escuro coluna linha" aria-label={`Terminal da execução #${x.n}`} id={`execucao-${x.id}`}>
      <div className="terminal-topo">
        <span className="rotulo">{topo}</span>
        <span className="mola" style={{ flex: 1 }} />
        {atual ? (
          <SeletoresDeIa
            provedor={provedorTopo}
            modelo={modeloTopo}
            comAuto={atual.estado === "na_fila"}
            desativado={!podeMudar}
            aoMudar={(provedor, modelo) => {
              if (!x.plano || !atual) return;
              if (atual.estado === "falhou" && provedor !== "auto") void loja().tentar(atual.id, { provedor, modelo });
              else void loja().ajustar(x.plano.id, atual.id, provedor, modelo);
            }}
          />
        ) : null}
      </div>

      <div className="terminal-corpo">
        <div className="linha t-apagado">
          › {x.plano?.titulo ?? "Execução"}
          {MOTIVO[x.motivo] ? <span className="t-mais-apagado"> · {MOTIVO[x.motivo]}</span> : null}
        </div>

        {bloco.partes.map((p) => (
          <Parte key={p.id} parte={p} bloco={bloco} vivo={vivo} desfeitas={props.desfeitas} />
        ))}

        {trabalhos.length ? (
          <div className="t-status linha" role="status">
            <Hexagono cor="#4cc38a" />
            <strong>{trabalhos.length > 1 ? `${trabalhos.length} etapas trabalhando…` : fazendo(trabalhos[0]!)}</strong>
            <span className="t-mais-apagado">
              {[...new Set(trabalhos.map((t) => nomeDaIa(t.provedor)))].join(" e ")} · {segundos} s · esc para parar
            </span>
            <span className="faixa" />
          </div>
        ) : null}

        {x.fim ? <FimDaExecucao estado={x.fim.estado} ms={x.fim.ms} quem={quemFez(x.etapas)} /> : null}
        {(x.fim || (falhou && !rodando.length)) && mudados ? <ArquivosDoFim arquivos={arquivosDaExecucao(x, props.desfeitas)} /> : null}

        {revisar ? <Revisao etapas={x.etapas} desfeitas={props.desfeitas} /> : null}
      </div>

      {props.aberta ? <Recado falhou={!!falhou && !rodando.length} /> : null}

      <div className="terminal-rodape">
        <span>
          {atual?.provedor ? iaEModelo(atual.provedor, atual.modelo) : etapaDoPlano ? iaEModelo(etapaDoPlano.ia, etapaDoPlano.modelo) : "—"}
          {contexto !== undefined ? ` · ${contexto}% do contexto` : ""} · {mudados === 1 ? "1 arquivo mudado" : `${mudados} arquivos mudados`}
          {props.aberta && props.liberada ? (
            <>
              {" · "}tudo permitido nesta conversa{" "}
              <button type="button" className="t-link" onClick={() => void loja().mudar({ liberada: false })}>
                voltar a pedir
              </button>
            </>
          ) : null}
        </span>
        <span className="mola" />
        <span>
          {trabalhos.length ? "esc para parar" : x.fim ? "" : falhou ? "a etapa espera você" : ""}
          {mudados ? (
            <>
              {trabalhos.length || falhou ? " · " : ""}
              <button type="button" className="t-link" aria-expanded={revisar} onClick={() => setRevisar(!revisar)}>
                ↓ revisar mudanças
              </button>
            </>
          ) : null}
        </span>
      </div>
    </section>
  );
}

function FimDaExecucao(props: { estado: "feita" | "falhou" | "parada"; ms: number; /** D116: as etapas de cada IA. */ quem: string }) {
  const quem = props.quem ? <div className="t-recuo">{props.quem}</div> : null;
  if (props.estado === "feita")
    return (
      <div className="linha t-fim">
        <span className="t-verde">■</span> Pronto em {duracao(props.ms)}.
        {quem}
      </div>
    );
  return (
    <div className="linha t-fim">
      <span className={props.estado === "falhou" ? "t-vermelho" : undefined}>■</span> {props.estado === "parada" ? "Parada" : "Não terminou"} depois de {duracao(props.ms)}.
      {quem}
    </div>
  );
}

/** D115: o que a execução deixou na pasta, para abrir com um clique. */
function ArquivosDoFim(props: { arquivos: readonly string[] }) {
  const [todos, setTodos] = useState(false);
  const lista = todos ? props.arquivos : props.arquivos.slice(0, 8);
  const loja = useLoja.getState;
  return (
    <div className="linha t-arquivos-fim">
      {lista.map((a) => (
        <Arquivo key={a} caminho={a} />
      ))}
      {props.arquivos.length > lista.length ? (
        <button type="button" className="t-link" onClick={() => setTodos(true)}>
          mais {props.arquivos.length - lista.length}
        </button>
      ) : null}
      <button type="button" className="t-botao" onClick={() => void loja().abrirArquivo("")}>
        Abrir a pasta
      </button>
    </div>
  );
}

/** Leva aonde a pessoa resolve (hoje, só Conectar). */
function IrPara(props: { ir: "conectar" | undefined }) {
  if (!props.ir) return null;
  return (
    <button type="button" className="t-link" onClick={() => useLoja.getState().irPara({ tela: "conectar" })}>
      Ir para Conectar
    </button>
  );
}

function Parte(props: { parte: ParteDaExecucao; bloco: BlocoExecucao; vivo: AoVivo | null; desfeitas: ReadonlySet<string> }) {
  const p = props.parte;
  switch (p.tipo) {
    case "etapa":
      return <EtapaNoTerminal parte={p} bloco={props.bloco} trabalho={props.vivo?.trabalhos[p.etapa]} desfeitas={props.desfeitas} pendentes={props.vivo?.pedidos ?? []} />;
    case "recado":
      return (
        <div className="linha">
          <span className="t-verde">→</span> {p.texto}
        </div>
      );
    case "pedido":
      return <Pedido evento={p.pedido} resposta={p.resposta} pendente={(props.vivo?.pedidos ?? []).includes(p.pedido.pedido)} />;
    case "nota":
      return <div className="linha t-mais-apagado">{p.texto}</div>;
  }
}

function EtapaNoTerminal(props: { parte: EtapaNaTela; bloco: BlocoExecucao; trabalho: TrabalhoAoVivo | undefined; desfeitas: ReadonlySet<string>; pendentes: readonly string[] }) {
  const { parte, trabalho } = props;
  const x = props.bloco.execucao;
  const estado: EstadoDaEtapa | undefined = x.etapas.find((e) => e.id === parte.etapa);
  const situacao = estado?.estado ?? "na_fila";
  const ultima = x.etapas.at(-1)?.id === parte.etapa;
  const [aberta, setAberta] = useState<boolean | undefined>(undefined);
  const mostrarEntrega = aberta ?? (!!x.fim && ultima);
  const marca =
    situacao === "feita" ? (
      <span className="t-verde">✓</span>
    ) : situacao === "trabalhando" ? (
      <span className="t-verde">◆</span>
    ) : situacao === "falhou" ? (
      <span className="t-vermelho">✗</span>
    ) : situacao === "parada" ? (
      <span className="t-mais-apagado">■</span>
    ) : (
      <span className="t-mais-apagado">○</span>
    );
  const meta = [parte.provedor ? parte.modelo || "padrão" : undefined, estado?.ms !== undefined && situacao === "feita" ? duracao(estado.ms) : undefined]
    .filter(Boolean)
    .join(" · ");
  const afazeres = situacao === "trabalhando" ? (trabalho?.afazeres ?? parte.afazeres) : undefined;
  const parcial = situacao === "trabalhando" ? trabalho?.parcial?.trim() : undefined;
  const loja = useLoja.getState;

  return (
    <div className={`t-etapa linha${situacao === "feita" ? " feita" : ""}`} id={`etapa-${x.id}-${parte.etapa}`}>
      <div>
        {marca} Etapa {parte.n} · {parte.titulo}
        {parte.provedor ? (
          <>
            {" "}
            <span className="t-ia">{nomeDaIa(parte.provedor)}</span>
          </>
        ) : null}
        {meta ? <span className="t-mais-apagado"> {meta}</span> : null}
      </div>

      {situacao === "feita" && estado?.entrega ? (
        <div className="t-recuo t-apagado">
          <ComArquivos texto={primeiraFrase(estado.entrega)} />{" "}
          <button type="button" className="t-link" aria-expanded={mostrarEntrega} onClick={() => setAberta(!mostrarEntrega)}>
            {mostrarEntrega ? "esconder" : "ver a entrega"}
          </button>
        </div>
      ) : null}

      {parte.linhas.map((l) => (
        <Linha key={l.id} linha={l} pendentes={props.pendentes} desfeitas={props.desfeitas} />
      ))}

      {parcial ? <div className="t-texto">● {parcial.length > 600 ? `…${parcial.slice(-600)}` : parcial}</div> : null}

      {situacao === "trabalhando" && trabalho?.fase === "ferramenta" && trabalho.ferramenta ? (
        <div className="t-ferramenta">
          <div className="t-ferramenta-linha">
            <span className="t-verbo">{trabalho.ferramenta}</span>
            <span className="t-resto">{trabalho.alvo ?? ""}</span>
            <span className="mola" />
            <span className="t-mais-apagado vez">…</span>
          </div>
        </div>
      ) : null}

      {afazeres?.length ? (
        <div className="t-afazeres">
          <div className="t-afazeres-cab">
            <Hexagono /> Trabalhando em {afazeres.length} {afazeres.length === 1 ? "item" : "itens"}
          </div>
          {afazeres.map((a, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a lista vem inteira a cada vez
            <div key={i} className={`t-afazer ${a.estado}`}>
              {a.estado === "feito" ? "☒" : a.estado === "fazendo" ? <span className="vez">▣</span> : "☐"} {a.texto}
            </div>
          ))}
        </div>
      ) : null}

      {mostrarEntrega && estado?.entrega ? (
        <div className="t-entrega">
          <Markdown texto={estado.entrega} />
        </div>
      ) : null}

      {estado?.mudancas && estado.mudancas.total > 0 ? <Mudancas mudancas={estado.mudancas} desfeita={props.desfeitas.has(estado.mudancas.copia)} /> : null}

      {situacao === "falhou" ? (
        <>
          {!x.fim ? (
            <div className="t-recuo t-acoes">
              <button type="button" className="t-botao p" onClick={() => void loja().tentar(parte.etapa)}>
                Tentar de novo
              </button>
              <span className="t-mais-apagado">ou noutra IA:</span>
              <SeletoresDeIa
                provedor={parte.provedor ?? "auto"}
                modelo={parte.modelo ?? ""}
                comAuto={false}
                rotulo="para tentar de novo"
                aoMudar={(provedor, modelo) => {
                  if (provedor !== "auto") void loja().tentar(parte.etapa, { provedor, modelo });
                }}
              />
              <button type="button" className="t-botao" onClick={() => void loja().parar()}>
                Parar a execução
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/**
 * Uma ação da IA: o verbo e uma linha. Um comando longo, ou uma saída com mais de três linhas, abre
 * e fecha com um clique (o comando inteiro e a saída inteira).
 */
function Acao(props: { linha: Extract<LinhaDaEtapa, { tipo: "acao" }> }) {
  const l = props.linha;
  const [aberta, setAberta] = useState(false);
  const saida = l.saida?.trimEnd().split("\n") ?? [];
  // Deu erro: o motivo costuma estar no fim da saída.
  const visiveis = aberta ? saida : l.ok ? saida.slice(0, 3) : saida.slice(-5);
  const escondidas = saida.length - visiveis.length;
  const abre = !!l.detalhe || saida.length > (l.ok ? 3 : 5) || l.resto.length > 70;
  const conteudo = (
    <>
      <span className="t-verbo">{l.verbo}</span>
      <span className={`t-resto${aberta ? " aberto" : ""}`}>{aberta && l.detalhe ? l.detalhe : l.arquivo ? <Arquivo caminho={l.arquivo}>{l.resto}</Arquivo> : l.resto}</span>
      {!aberta && l.mais ? <span className="t-mais-apagado t-fixo">+{l.mais} {l.mais === 1 ? "linha" : "linhas"}</span> : null}
      <span className="mola" />
      {abre ? <span className="t-mais-apagado t-fixo">{aberta ? "fechar" : "ver"}</span> : null}
      {l.ok ? <span className="t-verde t-fixo">✓</span> : <span className="t-vermelho t-fixo">✗</span>}
    </>
  );
  return (
    <div className="t-ferramenta">
      {abre && !l.arquivo ? (
        <button type="button" className="t-ferramenta-linha" aria-expanded={aberta} title={aberta ? "Fechar" : "Ver o comando e a saída inteiros"} onClick={() => setAberta(!aberta)}>
          {conteudo}
        </button>
      ) : (
        <div className="t-ferramenta-linha">{conteudo}</div>
      )}
      {visiveis.length && visiveis.some((s) => s.trim()) ? (
        <div className={`t-saida${aberta ? " aberta" : ""}`}>
          {escondidas && !l.ok ? <div className="t-mais-apagado">… {escondidas} antes</div> : null}
          {visiveis.map((s, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: linhas fixas de uma saída
            <div key={i}>{s || " "}</div>
          ))}
          {escondidas && l.ok ? <div className="t-mais-apagado">… mais {escondidas}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

function Linha(props: { linha: LinhaDaEtapa; pendentes: readonly string[]; desfeitas: ReadonlySet<string> }) {
  const l = props.linha;
  switch (l.tipo) {
    case "arquivo":
      return (
        <div className="t-arquivo">
          <span className="t-verbo">{l.verbo}</span>
          <span>{l.verbo === "Apagou" ? l.caminho : <Arquivo caminho={l.caminho} />}</span>
          {l.mais !== undefined ? <span className="t-verde">+{l.mais}</span> : null}
          {l.menos ? <span className="t-vermelho">−{l.menos}</span> : null}
        </div>
      );
    case "acao":
      return <Acao linha={l} />;
    case "pedido":
      return <Pedido evento={l.pedido} resposta={l.resposta} pendente={props.pendentes.includes(l.pedido.pedido)} />;
    case "nota":
      return (
        <>
          <div className="t-recuo t-mais-apagado">
            {l.texto} <IrPara ir={l.ir} />
          </div>
          {l.mudancas ? <Mudancas mudancas={l.mudancas} desfeita={props.desfeitas.has(l.mudancas.copia)} /> : null}
        </>
      );
    case "falha":
      return (
        <>
          {l.parcial ? (
            <div className="t-entrega">
              <Markdown texto={l.parcial} />
            </div>
          ) : null}
          <div className="t-falha">
            Não terminou: <ComArquivos texto={l.texto} /> <IrPara ir={l.ir} />
          </div>
          {l.mudancas ? <Mudancas mudancas={l.mudancas} desfeita={props.desfeitas.has(l.mudancas.copia)} /> : null}
        </>
      );
    case "de_novo":
      return <div className="t-recuo t-mais-apagado">↻ {l.texto}</div>;
  }
}

/**
 * Um pedido de confirmação (enviar, mexer fora da pasta): Permitir, Permitir tudo nesta conversa, ou
 * Negar. O que sai do computador (enviar, publicar) se responde um por um (D115).
 */
export function Pedido(props: { evento: Extract<LinhaDaEtapa, { tipo: "pedido" }>["pedido"]; resposta: Resposta; pendente: boolean }) {
  const e = props.evento;
  const loja = useLoja.getState;
  const respondido = props.resposta !== undefined || !props.pendente;
  return (
    <div className={`t-pedido${respondido ? " respondido" : ""}`} role={respondido ? undefined : "alert"}>
      <div>
        <span style={{ color: "#e3b35c" }}>?</span> Pede para {e.verbo}: <span>{e.caminho}</span>
      </div>
      {e.motivo ? <div className="t-apagado">{e.motivo}</div> : null}
      {e.detalhe ? <pre>{e.detalhe}</pre> : null}
      {e.alerta ? <div style={{ color: "#e3b35c" }}>{e.alerta}</div> : null}
      {respondido ? (
        <div className="t-mais-apagado">{props.resposta === "tudo" ? "✓ Você permitiu tudo nesta conversa." : props.resposta === true ? "✓ Permitido." : props.resposta === false ? "✗ Você negou." : "Não vale mais."}</div>
      ) : (
        <div className="t-acoes">
          <button type="button" className="t-botao p" onClick={() => void loja().responder(e.pedido, true)}>
            Permitir
          </button>
          {e.sai ? null : (
            <button type="button" className="t-botao" onClick={() => void loja().responder(e.pedido, true, true)}>
              Permitir tudo nesta conversa
            </button>
          )}
          <button type="button" className="t-botao" onClick={() => void loja().responder(e.pedido, false)}>
            Negar
          </button>
          <span className="t-mais-apagado t-nota">{e.sai ? "Isto sai do computador: pergunto sempre." : "Enviar algo para fora continua perguntando."}</span>
        </div>
      )}
    </div>
  );
}

const VERBO_DA_MUDANCA = { criado: "Criou", mudou: "Editou", apagado: "Apagou" } as const;

function Mudancas(props: { mudancas: MudancasDaEtapa; desfeita: boolean }) {
  const m = props.mudancas;
  const [ver, setVer] = useState(false);
  const loja = useLoja.getState;
  return (
    <div className="mudancas">
      <div className="t-apagado">
        {m.total === 1 ? "1 arquivo mudado" : `${m.total} arquivos mudados`} na pasta ·{" "}
        <button type="button" className="t-link" aria-expanded={ver} onClick={() => setVer(!ver)}>
          {ver ? "esconder" : "ver"}
        </button>
        {props.desfeita ? (
          <span className="t-mais-apagado"> · desfeito</span>
        ) : (
          <>
            {" · "}
            <button type="button" className="t-link" onClick={() => void loja().desfazer(m.copia)}>
              Desfazer
            </button>
          </>
        )}
      </div>
      {ver
        ? m.arquivos.map((a) => (
            <div key={a.caminho} className="t-arquivo" style={{ paddingLeft: 0 }}>
              <span className="t-verbo">{VERBO_DA_MUDANCA[a.tipo]}</span>
              <span>{a.tipo === "apagado" || props.desfeita ? a.caminho : <Arquivo caminho={a.caminho} />}</span>
              {a.mais !== undefined ? <span className="t-verde">+{a.mais}</span> : null}
              {a.menos ? <span className="t-vermelho">−{a.menos}</span> : null}
            </div>
          ))
        : null}
    </div>
  );
}

/** "↓ revisar mudanças": tudo o que a execução mudou, etapa por etapa, com o Desfazer. */
function Revisao(props: { etapas: readonly EstadoDaEtapa[]; desfeitas: ReadonlySet<string> }) {
  const com = props.etapas.map((e) => ({ e, mudancas: mudancasDaEtapa(e) })).filter((x) => x.mudancas.length);
  return (
    <div className="linha" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="t-apagado">As mudanças desta execução</div>
      {com.map(({ e, mudancas }) => (
        <div key={e.id}>
          <div>{e.titulo}</div>
          {mudancas.map((m) => (
            <Mudancas key={m.copia} mudancas={m} desfeita={props.desfeitas.has(m.copia)} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** O campo do recado (a IA recebe na próxima ação; numa etapa que falhou, ela tenta de novo com ele). */
function Recado(props: { falhou: boolean }) {
  const [texto, setTexto] = useState("");
  const enviar = useLoja((s) => s.enviar);
  const [enviando, setEnviando] = useState(false);
  const mandar = async () => {
    const t = texto.trim();
    if (!t || enviando) return;
    setEnviando(true);
    if (await enviar(t)) setTexto("");
    setEnviando(false);
  };
  const tecla = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void mandar();
    }
  };
  return (
    <div className="t-entrada">
      <label>
        <span className="t-verde">→</span>
        <span className="sr">Recado para a IA</span>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={tecla} placeholder={props.falhou ? "Diga o que ajustar: a etapa tenta de novo com isso" : "Mande um recado: a IA recebe na próxima ação"} disabled={enviando} />
        <span className="cursor" aria-hidden="true" />
      </label>
    </div>
  );
}
