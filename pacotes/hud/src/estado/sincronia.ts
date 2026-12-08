/**
 * Sincronia com o hub local (quando o HUD é servido por `npm run hub`).
 *
 * O estado é dividido em seções: caderno, agentes, tarefas e a vida de cada tarefa.
 * Para cada seção, guardamos a "base": a revisão e o conteúdo que vieram do hub.
 * - Mudou aqui e não lá: mandamos (PATCH) dizendo a base.
 * - Mudou lá e não aqui: aplicamos.
 * - Mudou dos dois lados: na vida de uma tarefa, vale a do hub (é onde a IA trabalha);
 *   nas outras seções, vale a nossa (a próxima escrita sobrepõe).
 * O hub avisa por SSE quando algo muda (inclusive quando a IA conectada por MCP age).
 *
 * Sem hub (HUD aberto sozinho), nada disto liga: tudo fica no navegador, como antes.
 */
import type { Agente, Caderno, Projeto, Tarefa, Vida } from "@hubagentes/nucleo";
import { aplicarExtensoes, type ConteudoDePacote } from "../dados/catalogo";
import { ativarModoHub, atualizarIaDoHub } from "../motores/conexoes";
import { tarefaDoEspaco, tarefaParaExportar } from "./conversao";
import { type Loja, useLoja } from "./loja";
import type { TarefaHud } from "./tipos";

interface RetratoHub {
  revisao: number;
  revisoes: Record<string, number>;
  espaco: { caderno: Caderno; agentes: Agente[]; tarefas: Tarefa[]; projetos?: Projeto[] };
  vidas: Record<string, Vida>;
}

interface Base {
  rev: number;
  json: string;
}

/** JSON com chaves em ordem: dois objetos iguais dão sempre o mesmo texto. */
const estavel = (x: unknown): string =>
  JSON.stringify(x, (_chave, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );

const base = new Map<string, Base>();
const recusadas = new Map<string, string>();
let ultimaRevisao = -1;
let enviando = false;
let reenviar = false;
let buscarDepois = false;
let espera: ReturnType<typeof setTimeout> | undefined;

function secoesLocais(s: Loja) {
  const m = new Map<string, { json: string; valor: unknown }>();
  const incluir = (secao: string, valor: unknown) => m.set(secao, { json: estavel(valor), valor });
  incluir("caderno", s.caderno);
  incluir("agentes", s.agentes);
  incluir("tarefas", s.tarefas.map(tarefaParaExportar));
  for (const [id, vida] of Object.entries(s.vidas)) incluir(`vidas/${id}`, vida);
  return m;
}

function secoesDoHub(r: RetratoHub) {
  const m = new Map<string, { json: string; valor: unknown; rev: number }>();
  const incluir = (secao: string, valor: unknown) => m.set(secao, { json: estavel(valor), valor, rev: r.revisoes[secao] ?? 0 });
  incluir("caderno", r.espaco.caderno);
  incluir("agentes", r.espaco.agentes);
  incluir("tarefas", r.espaco.tarefas);
  // Etapa 15: os projetos só vêm do hub (o painel nunca manda: criar mexe no disco).
  incluir("projetos", r.espaco.projetos ?? []);
  for (const [id, vida] of Object.entries(r.vidas)) incluir(`vidas/${id}`, vida);
  return m;
}

/** Tarefas do hub → formato do canvas, reaproveitando os nós que não mudaram (mantém medidas e seleção). */
function mesclarTarefas(antigas: readonly TarefaHud[], novas: readonly Tarefa[]): TarefaHud[] {
  return novas.map((nova) => {
    const convertida = tarefaDoEspaco(nova);
    const antiga = antigas.find((t) => t.id === nova.id);
    if (!antiga) return convertida;
    const nos = convertida.nos.map((n) => {
      const a = antiga.nos.find((x) => x.id === n.id);
      if (!a) return n;
      const igual =
        estavel(a.data) === estavel(n.data) &&
        Math.round(a.position.x) === n.position.x &&
        Math.round(a.position.y) === n.position.y;
      return igual ? a : { ...n, measured: a.measured, selected: a.selected };
    });
    const ligacoes = convertida.ligacoes.map((l) => antiga.ligacoes.find((x) => x.id === l.id) ?? l);
    return { ...convertida, nos, ligacoes };
  });
}

function aplicarNaLoja(mudar: Map<string, unknown>) {
  if (!mudar.size) return;
  const s = useLoja.getState();
  const novo: Partial<Loja> = {};
  if (mudar.has("caderno")) novo.caderno = mudar.get("caderno") as Caderno;
  if (mudar.has("agentes")) novo.agentes = mudar.get("agentes") as Agente[];
  if (mudar.has("tarefas")) novo.tarefas = mesclarTarefas(s.tarefas, mudar.get("tarefas") as Tarefa[]);
  if (mudar.has("projetos")) novo.projetos = (mudar.get("projetos") as Projeto[] | undefined) ?? [];
  const vidas = { ...s.vidas };
  let vidasMudaram = false;
  for (const [secao, valor] of mudar) {
    if (!secao.startsWith("vidas/")) continue;
    const id = secao.slice(6);
    if (valor === undefined) delete vidas[id];
    else vidas[id] = valor as Vida;
    vidasMudaram = true;
  }
  if (vidasMudaram) novo.vidas = vidas;
  useLoja.setState(novo);
}

/** Junta o que veio do hub com o que temos aqui (ver regras no topo do arquivo). */
function reconciliar(r: RetratoHub, inicial = false) {
  const local = secoesLocais(useLoja.getState());
  const hub = secoesDoHub(r);
  const mudar = new Map<string, unknown>();
  for (const secao of new Set([...local.keys(), ...hub.keys(), ...base.keys()])) {
    const h = hub.get(secao);
    const l = local.get(secao);
    const b = base.get(secao);
    if (!h) {
      // Sumiu do hub (tarefa excluída em outra aba, por exemplo).
      if (b && !inicial && (!l || l.json === b.json)) mudar.set(secao, undefined);
      if (b) base.delete(secao);
      continue;
    }
    if (!inicial && b && b.rev === h.rev) continue; // o hub não mudou esta seção
    const mudouAqui = l !== undefined && b !== undefined && l.json !== b.json;
    const diferente = l?.json !== h.json;
    if (diferente && (inicial || !mudouAqui || secao.startsWith("vidas/"))) mudar.set(secao, h.valor);
    base.set(secao, { rev: h.rev, json: h.json });
  }
  ultimaRevisao = Math.max(ultimaRevisao, r.revisao);
  aplicarNaLoja(mudar);
}

function mudancasPendentes() {
  const local = secoesLocais(useLoja.getState());
  const mudancas: { secao: string; base: number; valor: unknown }[] = [];
  for (const [secao, l] of local) {
    const b = base.get(secao);
    if (b?.json === l.json || recusadas.get(secao) === l.json) continue;
    mudancas.push({ secao, base: b?.rev ?? 0, valor: l.valor });
  }
  for (const [secao, b] of base) {
    if (secao.startsWith("vidas/") && !local.has(secao)) mudancas.push({ secao, base: b.rev, valor: null });
  }
  return { mudancas, local };
}

async function enviar() {
  if (enviando) {
    reenviar = true;
    return;
  }
  const { mudancas, local } = mudancasPendentes();
  if (!mudancas.length) return;
  enviando = true;
  try {
    const resposta = await fetch("/api/espaco", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mudancas }),
    });
    if (!resposta.ok) throw new Error(`hub respondeu ${resposta.status}`);
    const corpo = (await resposta.json()) as { retrato: RetratoHub; conflitos: string[]; recusadas: string[] };
    for (const secao of corpo.recusadas) recusadas.set(secao, local.get(secao)?.json ?? "");
    reconciliar(corpo.retrato);
    const { avisar } = useLoja.getState();
    if (corpo.conflitos.some((s) => s.startsWith("vidas/"))) {
      avisar("A conversa mudou no hub ao mesmo tempo (a IA conectada agiu). Confira e repita a ação se precisar.", "erro");
    }
    // O motivo mais comum é um hub ligado antes de uma atualização (esquema antigo).
    if (corpo.recusadas.length) {
      avisar(
        `O hub não aceitou: ${corpo.recusadas.join(", ")}. Se você atualizou o hubagentes, reinicie o hub (Ctrl+C e npm run hub).`,
        "erro",
      );
    }
    useLoja.setState({ conexao: "conectado" });
  } catch {
    useLoja.setState({ conexao: "reconectando" });
    reenviar = true;
    await new Promise((r) => setTimeout(r, 3000));
  } finally {
    enviando = false;
    if (reenviar) {
      reenviar = false;
      agendarEnvio();
    } else if (buscarDepois) {
      buscarDepois = false;
      void buscar();
    }
  }
}

function agendarEnvio() {
  clearTimeout(espera);
  espera = setTimeout(() => void enviar(), 250);
}

/** Traz o estado do hub. Se temos mudanças não enviadas, manda primeiro (a resposta já traz o estado). */
async function buscar() {
  if (enviando) {
    buscarDepois = true;
    return;
  }
  if (mudancasPendentes().mudancas.length) return enviar();
  try {
    const r = (await (await fetch("/api/espaco")).json()) as RetratoHub;
    reconciliar(r);
  } catch {
    useLoja.setState({ conexao: "reconectando" });
  }
}

/**
 * Etapa 12: traz os pacotes instalados no hub (agentes e skills de fora) e monta a mesma equipe
 * aqui. O painel redesenha com a equipe nova (versaoDoCatalogo).
 */
export async function carregarExtensoes(): Promise<void> {
  try {
    const resposta = await fetch("/api/pacotes/conteudo");
    if (!resposta.ok) return;
    const { pacotes } = (await resposta.json()) as { pacotes: ConteudoDePacote[] };
    const r = aplicarExtensoes(pacotes);
    if (!r.ok) console.warn("Pacotes instalados no hub não fecharam com a equipe deste painel:", r.erro);
    useLoja.setState((s) => ({ versaoDoCatalogo: s.versaoDoCatalogo + 1 }));
  } catch {
    // sem hub, ou hub antigo: fica a equipe nativa
  }
}

/** Tenta falar com o hub. Sem hub (HUD aberto sozinho), não faz nada. */
export async function conectarAoHub(): Promise<void> {
  let r: RetratoHub;
  try {
    const resposta = await fetch("/api/espaco", { headers: { Accept: "application/json" } });
    if (!resposta.ok || !resposta.headers.get("content-type")?.includes("application/json")) return;
    r = (await resposta.json()) as RetratoHub;
  } catch {
    return;
  }

  // Os agentes instalados entram na equipe antes do estado chegar (as tarefas podem usá-los).
  await carregarExtensoes();
  const s = useLoja.getState();
  if (r.espaco.tarefas.length === 0 && s.tarefas.length > 0) {
    // Hub vazio, navegador com dados: leva os dados daqui para o hub.
    for (const [secao, h] of secoesDoHub(r)) base.set(secao, { rev: h.rev, json: h.json });
    ultimaRevisao = r.revisao;
    agendarEnvio();
    s.avisar("Seus dados deste navegador foram levados para o hub local.");
  } else {
    reconciliar(r, true);
  }
  useLoja.setState({ conexao: "conectado" });
  useLoja.subscribe(agendarEnvio);
  // Com o hub, quem guarda as chaves e faz as etapas com a IA da equipe é ele (D25).
  await ativarModoHub();

  const eventos = new EventSource("/api/eventos");
  eventos.addEventListener("ia", () => void atualizarIaDoHub());
  eventos.addEventListener("pacotes", () => void carregarExtensoes());
  eventos.addEventListener("revisao", (e) => {
    if (Number((e as MessageEvent<string>).data) > ultimaRevisao) void buscar();
  });
  eventos.onopen = () => {
    useLoja.setState({ conexao: "conectado" });
    void buscar(); // depois de cair e voltar, pega o que mudou
    void atualizarIaDoHub();
  };
  eventos.onerror = () => useLoja.setState({ conexao: "reconectando" });
}
