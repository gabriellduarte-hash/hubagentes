/**
 * D114: uma execução como no terminal (o protótipo Main): cada etapa com ✓/◆, a IA e o modelo, o que
 * ela fez (as ações, os arquivos criados e editados), a lista de afazeres, a linha de status e o
 * campo de recado. Falhou? A etapa espera a pessoa: tentar de novo, noutra IA, ou parar.
 */
import type { EstadoDaEtapa, MudancasDaEtapa, Provedor } from "@hubagentes/nucleo";
import { type KeyboardEvent, useEffect, useState } from "react";
import { iaEModelo, nomeDaIa } from "../ias";
import { useLoja } from "../loja";
import type { AoVivo, TrabalhoAoVivo } from "../tipos";
import { arquivosMudados, type BlocoDaConversa, duracao, type EtapaNaTela, type LinhaDaEtapa, type ParteDaExecucao, primeiraFrase } from "../transcricao";
import { Hexagono } from "./icones";
import { Markdown } from "./Markdown";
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
            <span className="t-mais-apagado">{segundos} s · esc para parar</span>
            <span className="faixa" />
          </div>
        ) : null}

        {x.fim ? <FimDaExecucao estado={x.fim.estado} ms={x.fim.ms} /> : null}

        {revisar ? <Revisao etapas={x.etapas} desfeitas={props.desfeitas} /> : null}
      </div>

      {props.aberta ? <Recado falhou={!!falhou && !rodando.length} /> : null}

      <div className="terminal-rodape">
        <span>
          {atual?.provedor ? iaEModelo(atual.provedor, atual.modelo) : etapaDoPlano ? iaEModelo(etapaDoPlano.ia, etapaDoPlano.modelo) : "—"}
          {contexto !== undefined ? ` · ${contexto}% do contexto` : ""} · {mudados === 1 ? "1 arquivo mudado" : `${mudados} arquivos mudados`}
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

function FimDaExecucao(props: { estado: "feita" | "falhou" | "parada"; ms: number }) {
  if (props.estado === "feita")
    return (
      <div className="linha t-fim">
        <span className="t-verde">■</span> Pronto em {duracao(props.ms)}.
      </div>
    );
  return (
    <div className="linha t-fim">
      <span className={props.estado === "falhou" ? "t-vermelho" : undefined}>■</span> {props.estado === "parada" ? "Parada" : "Não terminou"} depois de {duracao(props.ms)}.
    </div>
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
  const meta = [parte.provedor ? nomeDaIa(parte.provedor) : undefined, parte.provedor ? parte.modelo || "padrão" : undefined, estado?.ms !== undefined && situacao === "feita" ? duracao(estado.ms) : undefined]
    .filter(Boolean)
    .join(" · ");
  const afazeres = situacao === "trabalhando" ? (trabalho?.afazeres ?? parte.afazeres) : undefined;
  const parcial = situacao === "trabalhando" ? trabalho?.parcial?.trim() : undefined;
  const loja = useLoja.getState;

  return (
    <div className={`t-etapa linha${situacao === "feita" ? " feita" : ""}`} id={`etapa-${x.id}-${parte.etapa}`}>
      <div>
        {marca} Etapa {parte.n} · {parte.titulo}
        {meta ? <span className="t-mais-apagado"> · {meta}</span> : null}
      </div>

      {situacao === "feita" && estado?.entrega ? (
        <div className="t-recuo t-apagado">
          {primeiraFrase(estado.entrega)}{" "}
          <button type="button" className="t-link" aria-expanded={mostrarEntrega} onClick={() => setAberta(!mostrarEntrega)}>
            {mostrarEntrega ? "esconder" : "ver a entrega"}
          </button>
        </div>
      ) : null}

      {parte.linhas.map((l) => (
        <Linha key={l.id} linha={l} pendentes={props.pendentes} />
      ))}

      {parcial ? <div className="t-texto">● {parcial.length > 600 ? `…${parcial.slice(-600)}` : parcial}</div> : null}

      {situacao === "trabalhando" && trabalho?.fase === "ferramenta" && trabalho.ferramenta ? (
        <div className="t-ferramenta">
          <div className="t-ferramenta-linha">
            <span className="t-apagado">{trabalho.ferramenta}</span>
            <span>{trabalho.alvo ?? ""}</span>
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
          <div className="t-falha">{estado?.falha ?? "A etapa não terminou."}</div>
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

function Linha(props: { linha: LinhaDaEtapa; pendentes: readonly string[] }) {
  const l = props.linha;
  switch (l.tipo) {
    case "arquivo":
      return (
        <div className="t-arquivo">
          <span className="t-apagado">{l.verbo}</span>
          <span>{l.caminho}</span>
          {l.mais !== undefined ? <span className="t-verde">+{l.mais}</span> : null}
          {l.menos ? <span className="t-vermelho">−{l.menos}</span> : null}
        </div>
      );
    case "acao": {
      const saida = l.saida?.trim().split("\n").slice(0, 6) ?? [];
      return (
        <div className="t-ferramenta">
          <div className="t-ferramenta-linha">
            <span className="t-apagado">{l.verbo}</span>
            <span>{l.resto}</span>
            <span className="mola" />
            {l.ok ? <span className="t-verde">✓</span> : <span className="t-vermelho">✗</span>}
          </div>
          {saida.map((s, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: linhas fixas de uma saída
            <div key={i} className="t-saida">
              {s || " "}
            </div>
          ))}
        </div>
      );
    }
    case "pedido":
      return <Pedido evento={l.pedido} resposta={l.resposta} pendente={props.pendentes.includes(l.pedido.pedido)} />;
    case "nota":
      return <div className="t-recuo t-mais-apagado">{l.texto}</div>;
    case "de_novo":
      return <div className="t-recuo t-mais-apagado">↻ {l.texto}</div>;
  }
}

/** Um pedido de confirmação (enviar, mexer fora da pasta): Permitir ou Negar. */
export function Pedido(props: { evento: Extract<LinhaDaEtapa, { tipo: "pedido" }>["pedido"]; resposta: boolean | undefined; pendente: boolean }) {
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
        <div className="t-mais-apagado">{props.resposta === true ? "✓ Você permitiu." : props.resposta === false ? "✗ Você negou." : "Não vale mais."}</div>
      ) : (
        <div className="t-acoes">
          <button type="button" className="t-botao p" onClick={() => void loja().responder(e.pedido, true)}>
            Permitir
          </button>
          <button type="button" className="t-botao" onClick={() => void loja().responder(e.pedido, false)}>
            Negar
          </button>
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
              <span className="t-apagado">{VERBO_DA_MUDANCA[a.tipo]}</span>
              <span>{a.caminho}</span>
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
  const com = props.etapas.filter((e) => e.mudancas && e.mudancas.total > 0);
  return (
    <div className="linha" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="t-apagado">As mudanças desta execução</div>
      {com.map((e) => (
        <div key={e.id}>
          <div>{e.titulo}</div>
          <Mudancas mudancas={e.mudancas!} desfeita={props.desfeitas.has(e.mudancas!.copia)} />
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
