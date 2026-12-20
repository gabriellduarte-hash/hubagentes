/**
 * D114: os gatilhos das conversas agendadas. O hub confere sem IA, de tempos em tempos: um arquivo
 * novo ou mudado numa pasta, um commit novo, outra conversa que terminou, falhas de IA demais. Quando
 * acontece, roda o plano guardado da conversa, com o que aconteceu junto.
 *
 * A primeira olhada só anota o que já existe (nada dispara pelo que estava lá antes). Uma execução
 * ainda aberta na conversa faz o disparo esperar a próxima conferência.
 *
 * D122, a pasta: olha também as subpastas (até 3 níveis), espera um arquivo novo parar de mudar antes
 * de disparar, e separa o que a própria conversa escreveu (não dispara) do que chegou de fora enquanto
 * ela rodava (dispara depois, em vez de se perder).
 */
import { execFile } from "node:child_process";
import { type Dirent, existsSync, readdirSync, statSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import { combinaComPadrao, descreverGatilhoDaSessao, type EventoDaSessao, execucoesDaSessao, type Gatilho, GatilhoDaSessao, type MotivoDaExecucao, planosDaSessao } from "@hubagentes/nucleo";
import type { Banco } from "./banco";
import { type Permissoes, real } from "./permissoes";
import { FERRAMENTAS_QUE_ESCREVEM } from "./sessoes";

export interface OpcoesGatilhos {
  banco: Banco;
  permissoes: Permissoes;
  /** Roda o plano guardado da conversa (sessoes.rodarPlanoGuardado). */
  rodar: (sessao: string, motivo: MotivoDaExecucao, detalhe: string) => string | undefined;
  /** O git (nos testes, simulado). */
  git?: ((args: string[], pasta: string) => Promise<string>) | undefined;
  agora?: (() => Date) | undefined;
  novoId?: (() => string) | undefined;
  /** A pasta de trabalho de uma conversa (os caminhos que as etapas escreveram são relativos a ela). */
  pastaDaConversa?: ((sessao: string) => string | undefined) | undefined;
  /** O relógio dos arquivos (a data de mudança vem do disco, não do relógio do hub). */
  relogioDosArquivos?: (() => number) | undefined;
}

/** D122: os limites da olhada numa pasta. */
export const LIMITES_DA_PASTA_VIGIADA = {
  /** A pasta e mais 3 níveis de subpastas. */
  niveis: 4,
  arquivos: 5_000,
  /** Um arquivo que não muda há este tempo já terminou de chegar (uma cópia guarda a data do original). */
  parado: 60_000,
};

/** Subpastas que não têm o que a pessoa põe (as que começam com ponto também ficam de fora). */
const SUBPASTAS_IGNORADAS = new Set(["node_modules", "__pycache__", "venv", "$RECYCLE.BIN", "System Volume Information"]);

/** Os arquivos da pasta: o caminho relativo (com "/") e a assinatura "tamanho:data". */
type Assinaturas = Record<string, string>;
/** `a`: o que o hub já aceitou; `q`: o que viu mudando e espera parar. */
interface MarcaDaPasta {
  v: 2;
  a: Assinaturas;
  q?: Assinaturas | undefined;
}

const dataDa = (assinatura: string) => Number(assinatura.slice(assinatura.indexOf(":") + 1));
const comparavel = (caminho: string) => {
  const r = real(resolve(caminho));
  return process.platform === "win32" ? r.toLowerCase() : r;
};

/** A marca guardada; a de antes da D122 (só os nomes da pasta, sem subpastas) também vale. */
function lerMarca(marcador: string | undefined): { a: Assinaturas; q: Assinaturas; antiga: boolean } | undefined {
  if (!marcador?.startsWith("{")) return undefined;
  try {
    const m = JSON.parse(marcador) as Partial<MarcaDaPasta> & Assinaturas;
    if (m.v === 2 && m.a && typeof m.a === "object") return { a: { ...m.a }, q: { ...(m.q ?? {}) }, antiga: false };
    return { a: { ...(m as Assinaturas) }, q: {}, antiga: true };
  } catch {
    return undefined;
  }
}
const gravarMarca = (a: Assinaturas, q: Assinaturas) => JSON.stringify({ v: 2, a, ...(Object.keys(q).length ? { q } : {}) } satisfies MarcaDaPasta);

export interface Gatilhos {
  lista(): Gatilho[];
  criar(sessao: string, gatilho: unknown): Gatilho;
  ativar(id: string, ativo: boolean): Gatilho;
  remover(id: string): void;
  /** Confere todos os ativos (devolve as execuções que começaram). */
  conferir(): Promise<string[]>;
}

const gitDeVerdade = (args: string[], pasta: string) =>
  new Promise<string>((pronto, falha) => execFile("git", args, { cwd: pasta, timeout: 20_000, windowsHide: true }, (erro, saida) => (erro ? falha(erro) : pronto(String(saida)))));

type Visto = {
  marcador: string;
  eventos: string[];
  /** D122: o fim da última execução cujas escritas esta olhada já separou. */
  absorvido?: string | undefined;
  /** D122: tudo o que dispara mudou durante a última execução da conversa. */
  durante?: boolean | undefined;
  /** D122: a pasta passou do limite de arquivos. */
  cheia?: boolean | undefined;
};

export function criarGatilhos(op: OpcoesGatilhos): Gatilhos {
  const agora = op.agora ?? (() => new Date());
  const novoId = op.novoId ?? (() => crypto.randomUUID());
  const git = op.git ?? gitDeVerdade;
  let conferindo = false;

  const lista = (): Gatilho[] => op.banco.config<Gatilho[]>("gatilhos") ?? [];
  const gravar = (todos: Gatilho[]) => op.banco.gravarConfig("gatilhos", todos);
  const mudar = (id: string, f: (g: Gatilho) => Gatilho) => {
    let novo: Gatilho | undefined;
    gravar(lista().map((g) => (g.id === id ? (novo = f(g)) : g)));
    if (!novo) throw new Error("Esse gatilho não existe mais.");
    return novo;
  };

  /** Os arquivos da pasta que combinam com o padrão, com as subpastas (undefined: não deu para ler). */
  function listarPasta(raiz: string, padrao: string): { arquivos: Assinaturas; cheia: boolean } | undefined {
    const arquivos: Assinaturas = {};
    let quantos = 0;
    let cheia = false;
    const andar = (pasta: string, rel: string, nivel: number) => {
      let itens: Dirent[];
      try {
        itens = readdirSync(pasta, { withFileTypes: true });
      } catch (erro) {
        if (nivel === 0) throw erro;
        return; // uma subpasta sem acesso fica de fora
      }
      itens.sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
      for (const i of itens) {
        if (cheia) return;
        if (i.name.startsWith(".")) continue;
        const caminho = join(pasta, i.name);
        const nome = rel ? `${rel}/${i.name}` : i.name;
        if (i.isDirectory()) {
          if (nivel + 1 < LIMITES_DA_PASTA_VIGIADA.niveis && !SUBPASTAS_IGNORADAS.has(i.name) && op.permissoes.decidir("listar", caminho).tipo !== "negar") andar(caminho, nome, nivel + 1);
          continue;
        }
        if (!i.isFile() || !combinaComPadrao(i.name, padrao)) continue;
        if (quantos >= LIMITES_DA_PASTA_VIGIADA.arquivos) {
          cheia = true;
          return;
        }
        try {
          const s = statSync(caminho);
          arquivos[nome] = `${s.size}:${Math.round(s.mtimeMs)}`;
          quantos++;
        } catch {
          // sumiu no meio
        }
      }
    };
    try {
      andar(raiz, "", 0);
    } catch {
      return undefined;
    }
    return { arquivos, cheia };
  }

  /**
   * O que as execuções da conversa que terminaram depois de `desde` escreveram: o que disseram que
   * escreveram, e o que mudou na pasta durante uma etapa e aparece citado no que ela fez ou entregou
   * (um script que salva um arquivo não avisa; quem copia um arquivo para a pasta não é citado).
   */
  function escritasDaConversa(sessao: string, eventos: readonly EventoDaSessao[], desde: string) {
    const recentes = execucoesDaSessao(eventos).filter((x) => x.fim && x.fim.em > desde);
    const ids = new Set(recentes.map((x) => x.id));
    const pasta = op.pastaDaConversa?.(sessao);
    const absoluto = (c: string) => {
      const e = c === "~" ? op.permissoes.casa : c.startsWith("~/") || c.startsWith("~\\") ? join(op.permissoes.casa, c.slice(2)) : c;
      return isAbsolute(e) ? e : pasta ? resolve(pasta, e) : undefined;
    };
    const ditos = new Set<string>();
    const nasFotos = new Set<string>();
    const textos: string[] = [];
    for (const ev of eventos) {
      if (!("execucao" in ev) || !ev.execucao || !ids.has(ev.execucao)) continue;
      if (ev.tipo === "acao") {
        textos.push(ev.resumo, ev.alvo ?? "", ev.detalhe ?? "");
        const a = ev.ok && ev.alvo && FERRAMENTAS_QUE_ESCREVEM.has(ev.equivalente) ? absoluto(ev.alvo) : undefined;
        if (a) ditos.add(comparavel(a));
      } else if (ev.tipo === "entrega" || ev.tipo === "falha" || ev.tipo === "nota") {
        textos.push(ev.tipo === "entrega" ? ev.texto : ev.tipo === "falha" ? `${ev.mensagem}\n${ev.texto ?? ""}` : "");
        for (const m of ev.mudancas?.arquivos ?? []) if (m.tipo !== "apagado") nasFotos.add(comparavel(join(ev.mudancas!.pasta, m.caminho)));
      }
    }
    const citado = textos.join("\n").toLowerCase();
    const ultima = execucoesDaSessao(eventos).filter((x) => x.fim).at(-1);
    return {
      fim: recentes.at(-1)?.fim?.em,
      propria: (arquivo: string) => {
        const c = comparavel(arquivo);
        return ditos.has(c) || (nasFotos.has(c) && citado.includes(basename(arquivo).toLowerCase()));
      },
      /** A última execução, em milissegundos (para saber se um arquivo mudou durante ela). */
      ultima: ultima?.fim ? { inicio: Date.parse(ultima.inicio), fim: Date.parse(ultima.fim.em) } : undefined,
    };
  }

  function olharPasta(g: Gatilho, p: Extract<GatilhoDaSessao, { tipo: "arquivo" }>): Visto | undefined {
    const pasta = op.permissoes.resolver(p.pasta);
    if (op.permissoes.decidir("listar", pasta).tipo === "negar") return { marcador: "sem-permissao", eventos: [] };
    const lido = listarPasta(pasta, p.padrao);
    const marca = lerMarca(g.marcador);
    if (!lido) {
      // Uma pasta que ainda não existe: tudo o que aparecer nela depois é novo.
      return !marca && !existsSync(pasta) ? { marcador: gravarMarca({}, {}), eventos: [] } : undefined;
    }
    const atual = lido.arquivos;
    if (!marca) return { marcador: gravarMarca(atual, {}), eventos: [], cheia: lido.cheia };
    const { a, q } = marca;
    // A marca de antes não tinha as subpastas: o que já estava nelas não é novo.
    if (marca.antiga) for (const k of Object.keys(atual)) if (k.includes("/") && !(k in a)) a[k] = atual[k]!;

    const mudados = Object.keys(atual).filter((k) => a[k] !== atual[k]);
    const eventos = op.banco.eventos(g.sessao);
    const desde = g.absorvido ?? g.criado_em;
    const escritas = mudados.length ? escritasDaConversa(g.sessao, eventos, desde) : undefined;
    const agoraMs = (op.relogioDosArquivos ?? Date.now)();
    const novoA: Assinaturas = {};
    const novoQ: Assinaturas = {};
    const prontos: string[] = [];
    for (const [k, assinatura] of Object.entries(atual)) {
      if (a[k] === assinatura || escritas?.propria(join(pasta, k))) {
        novoA[k] = assinatura;
        continue;
      }
      // Parado desde a olhada anterior, ou com a data de mudança antiga: terminou de chegar.
      if (q[k] === assinatura || agoraMs - dataDa(assinatura) >= LIMITES_DA_PASTA_VIGIADA.parado) {
        novoA[k] = assinatura;
        prontos.push(k);
      } else {
        if (a[k] !== undefined) novoA[k] = a[k]!;
        novoQ[k] = assinatura;
      }
    }
    const ultima = escritas?.ultima;
    const durante = !!ultima && prontos.length > 0 && prontos.every((k) => dataDa(atual[k]!) >= ultima.inicio - 1_000 && dataDa(atual[k]!) <= ultima.fim + 1_000);
    return {
      marcador: gravarMarca(novoA, novoQ),
      eventos: prontos.map((k) => `${a[k] ? "Arquivo mudado" : "Arquivo novo"}: ${join(pasta, k)}`),
      ...(escritas?.fim ? { absorvido: escritas.fim } : {}),
      ...(durante ? { durante } : {}),
      ...(lido.cheia ? { cheia: true } : {}),
    };
  }

  async function olharRepositorio(g: Gatilho, p: Extract<GatilhoDaSessao, { tipo: "commit" }>): Promise<Visto | undefined> {
    const repo = op.permissoes.resolver(p.repositorio);
    if (op.permissoes.decidir("ler", repo).tipo === "negar") return { marcador: "sem-permissao", eventos: [] };
    let sha: string;
    try {
      sha = (await git(["rev-parse", p.ramo || "HEAD"], repo)).trim();
    } catch {
      return { marcador: "sem-git", eventos: [] };
    }
    if (!g.marcador || g.marcador.startsWith("sem-")) return { marcador: sha, eventos: [] };
    if (sha === g.marcador) return undefined;
    let resumo = sha.slice(0, 8);
    try {
      resumo = (await git(["log", "-1", "--format=%h %s (%an)", sha], repo)).trim() || resumo;
    } catch {
      // fica o sha curto
    }
    return { marcador: sha, eventos: [`Commit novo em ${p.repositorio}: ${resumo}`] };
  }

  function olharConversa(g: Gatilho, p: Extract<GatilhoDaSessao, { tipo: "conversa" }>): Visto | undefined {
    const outra = op.banco.sessao(p.sessao);
    if (!outra) return undefined;
    const fins = execucoesDaSessao(op.banco.eventos(p.sessao)).filter((x) => x.fim);
    const ultimo = fins.at(-1)?.fim?.em ?? agora().toISOString();
    if (!g.marcador) return { marcador: ultimo, eventos: [] };
    const novas = fins.filter((x) => x.fim!.em > g.marcador!);
    if (!novas.length) return undefined;
    const eventos = novas.flatMap((x) => {
      const falhou = x.fim!.estado !== "feita";
      if ((p.quando === "feita" && falhou) || (p.quando === "falhou" && !falhou)) return [];
      return [`"${outra.titulo}" ${falhou ? "terminou sem concluir" : "terminou"} (execução #${x.n})`];
    });
    return { marcador: novas.at(-1)!.fim!.em, eventos };
  }

  function olharLimite(g: Gatilho, p: Extract<GatilhoDaSessao, { tipo: "limite" }>): Visto | undefined {
    const agoraMs = agora().getTime();
    if (g.marcador && agoraMs - Date.parse(g.marcador) < 24 * 3600_000) return undefined;
    const falhas = op.banco.falhasRecentes(agora());
    if (falhas <= p.falhas_acima_de) return undefined;
    return { marcador: agora().toISOString(), eventos: [`${falhas} falhas de IA nas últimas 24 horas (o limite é ${p.falhas_acima_de}).`] };
  }

  async function conferirUm(g: Gatilho): Promise<string | undefined> {
    const p = g.gatilho;
    const visto = p.tipo === "arquivo" ? olharPasta(g, p) : p.tipo === "commit" ? await olharRepositorio(g, p) : p.tipo === "conversa" ? olharConversa(g, p) : olharLimite(g, p);
    if (!visto) return undefined;
    const em = agora().toISOString();
    if (visto.marcador === "sem-permissao" || visto.marcador === "sem-git") {
      const texto = visto.marcador === "sem-git" ? "Não deu para ler o git dessa pasta: é um repositório?" : "Essa pasta é protegida: o hub não pode olhar.";
      if (g.marcador !== visto.marcador) mudar(g.id, (x) => ({ ...x, marcador: visto.marcador, ultimo: { em, texto, erro: true } }));
      return undefined;
    }
    // O que a olhada já resolveu: a marca, e até onde as escritas da própria conversa foram separadas.
    const visto_ = (x: Gatilho): Gatilho => ({ ...x, marcador: visto.marcador, ...(visto.absorvido ? { absorvido: visto.absorvido } : {}) });
    const AVISO_DE_CHEIA = `A pasta tem mais de ${LIMITES_DA_PASTA_VIGIADA.arquivos.toLocaleString("pt-BR")} arquivos desse tipo: o hub olha só os primeiros. Escolha uma pasta menor ou um padrão como *.csv.`;
    if (!visto.eventos.length) {
      const avisar = visto.cheia && g.ultimo?.texto !== AVISO_DE_CHEIA;
      if (g.marcador !== visto.marcador || (visto.absorvido && visto.absorvido !== g.absorvido) || avisar) {
        mudar(g.id, (x) => ({ ...visto_(x), ...(avisar ? { ultimo: { em, texto: AVISO_DE_CHEIA, erro: true } } : {}) }));
      }
      return undefined;
    }
    // Uma execução aberta na conversa: espera (o marcador não anda, o evento continua novo).
    const s = op.banco.sessao(g.sessao);
    if (!s?.ativa) return undefined;
    if (execucoesDaSessao(op.banco.eventos(g.sessao)).some((x) => !x.fim)) return undefined;
    // D122: pela segunda vez seguida, o que dispara mudou durante a execução anterior: não começa de novo.
    if (visto.durante && (g.seguidas ?? 0) >= 1) {
      const nome = basename(visto.eventos[0]!.replace(/^[^:]*:\s*/, ""));
      const texto = `Não comecei de novo: ${nome} mudou durante a execução anterior, pela segunda vez seguida. Se é a própria tarefa que salva esse arquivo, peça para ela salvar com outro nome ou noutra pasta.`;
      mudar(g.id, (x) => ({ ...visto_(x), seguidas: 0, ultimo: { em, texto, erro: true } }));
      return undefined;
    }
    const detalhe = visto.eventos.slice(0, 10).join("\n") + (visto.eventos.length > 10 ? `\n(e mais ${visto.eventos.length - 10})` : "");
    try {
      const execucao = op.rodar(g.sessao, "gatilho", detalhe);
      mudar(g.id, (x) => {
        const { seguidas: _, ...resto } = visto_(x);
        return { ...resto, ...(visto.durante ? { seguidas: (x.seguidas ?? 0) + 1 } : {}), ultimo: { em, texto: visto.eventos[0]! } };
      });
      return execucao;
    } catch (erro) {
      mudar(g.id, (x) => ({ ...visto_(x), ultimo: { em, texto: erro instanceof Error ? erro.message : String(erro), erro: true } }));
      return undefined;
    }
  }

  return {
    lista,

    criar(sessao, bruto) {
      const s = op.banco.sessao(sessao);
      if (!s) throw new Error("Essa conversa não existe mais.");
      // D120: sem horário, vale o último plano que a pessoa aprovou (o que ela já rodou uma vez).
      const plano = s.plano ?? [...planosDaSessao(op.banco.eventos(sessao)).values()].reverse().find((p) => p.estado === "aprovado")?.id;
      if (!plano) throw new Error("Comece ou agende um plano nesta conversa antes: o gatilho roda o plano dela.");
      const lido = GatilhoDaSessao.safeParse(bruto);
      if (!lido.success) throw new Error(lido.error.issues[0]?.message ?? "Gatilho inválido.");
      if (lido.data.tipo === "conversa" && lido.data.sessao === sessao) throw new Error("Escolha outra conversa (não a própria).");
      // O mesmo gatilho de novo (um plano mudado e agendado outra vez): liga o que já existe.
      const igual = lista().find((g) => g.sessao === sessao && JSON.stringify(g.gatilho) === JSON.stringify(lido.data));
      if (igual) return igual.ativo ? igual : mudar(igual.id, (g) => ({ ...g, ativo: true }));
      const g: Gatilho = { id: novoId(), sessao, gatilho: lido.data, ativo: true, criado_em: agora().toISOString() };
      if (!s.plano) op.banco.mudarSessao(sessao, (x) => ({ ...x, plano }));
      gravar([...lista(), g]);
      return g;
    },

    ativar: (id, ativo) => mudar(id, (g) => ({ ...g, ativo })),

    remover(id) {
      gravar(lista().filter((g) => g.id !== id));
    },

    async conferir() {
      if (conferindo) return [];
      conferindo = true;
      try {
        const comecadas: string[] = [];
        for (const g of lista()) {
          if (!g.ativo) continue;
          const x = await conferirUm(g).catch((erro: unknown) => {
            console.error(`Gatilho (${descreverGatilhoDaSessao(g.gatilho)}):`, erro instanceof Error ? erro.message : erro);
            return undefined;
          });
          if (x) comecadas.push(x);
        }
        return comecadas;
      } finally {
        conferindo = false;
      }
    },
  };
}
