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
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { type Dirent, existsSync, readdirSync, statSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import { combinaComPadrao, descreverGatilhoDaSessao, type EventoDaSessao, execucoesDaSessao, type Gatilho, GatilhoDaSessao, type MotivoDaExecucao, planosDaSessao } from "@hubagentes/nucleo";
import type { Banco } from "./banco";
import type { Cofre } from "./cofre";
import { type Permissoes, real } from "./permissoes";
import { FERRAMENTAS_QUE_ESCREVEM } from "./sessoes";

export interface OpcoesGatilhos {
  banco: Banco;
  permissoes: Permissoes;
  /** Roda o plano guardado da conversa (sessoes.rodarPlanoGuardado). `deFora`: o detalhe veio de fora (D124). */
  rodar: (sessao: string, motivo: MotivoDaExecucao, detalhe: string, deFora?: boolean) => string | undefined;
  /** O git (nos testes, simulado). */
  git?: ((args: string[], pasta: string) => Promise<string>) | undefined;
  agora?: (() => Date) | undefined;
  novoId?: (() => string) | undefined;
  /** A pasta de trabalho de uma conversa (os caminhos que as etapas escreveram são relativos a ela). */
  pastaDaConversa?: ((sessao: string) => string | undefined) | undefined;
  /** O relógio dos arquivos (a data de mudança vem do disco, não do relógio do hub). */
  relogioDosArquivos?: (() => number) | undefined;
  /** D124: a busca no Gmail, pela conexão oficial do Google (undefined: o Google não está conectado). */
  buscarEmails?: ((consulta: string) => Promise<EmailEncontrado[]>) | undefined;
  /** D124: onde fica o hash da chave do webhook de cada tarefa. */
  cofre?: Pick<Cofre, "chave" | "guardar" | "apagar"> | undefined;
}

/** D124: um e-mail que a busca achou (a conversa do Gmail e o que dá para ver dela). */
export interface EmailEncontrado {
  id: string;
  de?: string | undefined;
  assunto?: string | undefined;
  trecho?: string | undefined;
}

/** D124: os limites do e-mail e do webhook (as regras aprovadas em docs/agendado-e-agentes.md). */
export const LIMITES_DE_FORA = {
  /** De quanto em quanto tempo o hub olha o Gmail. */
  intervaloDoEmail: 120_000,
  /** Quantos e-mails de uma vez entram numa execução. */
  emailsPorVez: 5,
  chamadasPorHora: 30,
  texto: 20_000,
  fila: 10,
};

/** O resultado de uma chamada ao webhook (`status`: o código HTTP de uma recusa). */
export type ChamadaDoWebhook = { ok: true; estado: "comecou" | "na_fila"; execucao?: string | undefined } | { ok: false; status: number; mensagem: string };

/** A busca do Gmail para o filtro (sem os caracteres que mudariam a busca). */
export function consultaDoEmail(g: { de: string; assunto: string }): string {
  const limpo = (x: string) => x.replace(/[()"{}]/g, " ").replace(/\s+/g, " ").trim();
  return [g.de ? `from:(${limpo(g.de)})` : "", g.assunto ? `subject:(${limpo(g.assunto)})` : "", "newer_than:2d"].filter(Boolean).join(" ");
}

/**
 * Os e-mails na resposta da busca do Gmail. O formato do servidor oficial não é documentado aqui:
 * lê o JSON procurando objetos com `threadId` ou `id` (e o remetente, o assunto e o trecho, onde
 * houver), e, sem JSON, só os ids.
 */
export function emailsDaBusca(texto: string): EmailEncontrado[] {
  const achados = new Map<string, EmailEncontrado>();
  const textoDe = (o: Record<string, unknown>, ...chaves: string[]) => {
    for (const c of chaves) {
      const v = o[c];
      if (typeof v === "string" && v.trim()) return v.trim();
      if (v && typeof v === "object" && !Array.isArray(v)) {
        const r = v as Record<string, unknown>;
        const dentro = [r.email, r.address, r.name].find((x): x is string => typeof x === "string" && !!x.trim());
        if (dentro) return dentro.trim();
      }
    }
    return undefined;
  };
  const cabecalho = (o: Record<string, unknown>, nome: string) => {
    const h = Array.isArray(o.headers) ? o.headers : Array.isArray((o.payload as Record<string, unknown> | undefined)?.headers) ? ((o.payload as Record<string, unknown>).headers as unknown[]) : [];
    const achado = h.find((x) => x && typeof x === "object" && String((x as Record<string, unknown>).name).toLowerCase() === nome) as Record<string, unknown> | undefined;
    return typeof achado?.value === "string" ? achado.value : undefined;
  };
  const andar = (x: unknown, nivel: number) => {
    if (nivel > 6 || !x || typeof x !== "object") return;
    if (Array.isArray(x)) {
      for (const i of x) andar(i, nivel + 1);
      return;
    }
    const o = x as Record<string, unknown>;
    const id = textoDe(o, "threadId", "thread_id") ?? (typeof o.id === "string" && (o.snippet !== undefined || o.subject !== undefined || o.messages !== undefined || o.from !== undefined) ? o.id : undefined);
    if (id && !achados.has(id)) {
      const ultima = Array.isArray(o.messages) ? (o.messages.at(-1) as Record<string, unknown> | undefined) : undefined;
      const de = textoDe(o, "from", "sender") ?? (ultima ? textoDe(ultima, "from", "sender") ?? cabecalho(ultima, "from") : undefined) ?? cabecalho(o, "from");
      const assunto = textoDe(o, "subject") ?? (ultima ? textoDe(ultima, "subject") ?? cabecalho(ultima, "subject") : undefined) ?? cabecalho(o, "subject");
      const trecho = textoDe(o, "snippet") ?? (ultima ? textoDe(ultima, "snippet") : undefined);
      achados.set(id, { id, ...(de ? { de } : {}), ...(assunto ? { assunto } : {}), ...(trecho ? { trecho } : {}) });
      return;
    }
    for (const v of Object.values(o)) andar(v, nivel + 1);
  };
  try {
    // O hub junta um aviso no fim quando o Google esconde itens (google-mcp.ts): fica fora do JSON.
    andar(JSON.parse(texto.replace(/\n+\[Aviso do hub:[\s\S]*$/, "")), 0);
  } catch {
    for (const m of texto.matchAll(/"?(?:threadId|thread_id)"?\s*[:=]\s*"?([A-Za-z0-9_-]{6,})/g)) if (!achados.has(m[1]!)) achados.set(m[1]!, { id: m[1]! });
  }
  return [...achados.values()];
}

const hashDaChave = (chave: string) => createHash("sha256").update(chave).digest("hex");
const idNoCofre = (gatilho: string) => `webhook:${gatilho}` as const;
const detalheDoWebhook = (texto: string) => (texto ? `Chamado pelo webhook, com este texto:\n${texto}` : "Chamado pelo webhook, sem texto.");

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
  /** O webhook volta com a `chave`, mostrada uma vez só (o hub guarda só o hash). */
  criar(sessao: string, gatilho: unknown): Gatilho & { chave?: string | undefined };
  /** D124: troca a chave do webhook (a antiga para de valer). */
  novaChave(id: string): string;
  /** D124: um programa chamou o endereço da tarefa. */
  chamar(id: string, chave: string, texto: string): ChamadaDoWebhook;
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
  /** D124: o disparo traz texto de fora (um e-mail). */
  deFora?: boolean | undefined;
  /** D124: não deu para olhar (o Gmail recusou, por exemplo): fica à vista na tarefa. */
  problema?: string | undefined;
};

export function criarGatilhos(op: OpcoesGatilhos): Gatilhos {
  const agora = op.agora ?? (() => new Date());
  const novoId = op.novoId ?? (() => crypto.randomUUID());
  const git = op.git ?? gitDeVerdade;
  let conferindo = false;
  /** D124: quando cada gatilho de e-mail olhou o Gmail pela última vez, e as chamadas de cada webhook. */
  const olhadasDoEmail = new Map<string, number>();
  const chamadas = new Map<string, number[]>();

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

  /** D124: os e-mails novos que passam no filtro (a primeira olhada só anota os que já estavam lá). */
  async function olharEmail(g: Gatilho, p: Extract<GatilhoDaSessao, { tipo: "email" }>): Promise<Visto | undefined> {
    const marcador = g.marcador ?? "";
    if (!op.buscarEmails) return { marcador, eventos: [], problema: "Conecte o Google em Ferramentas (os servidores oficiais): é por ele que o hub vê os e-mails." };
    const agoraMs = agora().getTime();
    if (agoraMs - (olhadasDoEmail.get(g.id) ?? 0) < LIMITES_DE_FORA.intervaloDoEmail) return undefined;
    olhadasDoEmail.set(g.id, agoraMs);
    let achados: EmailEncontrado[];
    try {
      achados = await op.buscarEmails(consultaDoEmail(p));
    } catch (erro) {
      return { marcador, eventos: [], problema: `Não deu para ler o Gmail: ${(erro instanceof Error ? erro.message : String(erro)).slice(0, 200)}. Confira o Google em Ferramentas.` };
    }
    let vistos: string[] | undefined;
    try {
      const m = JSON.parse(marcador) as { ids?: unknown };
      vistos = Array.isArray(m.ids) ? m.ids.filter((x): x is string => typeof x === "string") : undefined;
    } catch {
      vistos = undefined;
    }
    const ids = achados.map((a) => a.id);
    if (!vistos) return { marcador: JSON.stringify({ ids: ids.slice(0, 500) }), eventos: [] };
    const ja = new Set(vistos);
    // A busca vem do mais novo para o mais antigo: a execução recebe na ordem em que chegaram.
    const novos = achados.filter((a) => !ja.has(a.id)).reverse();
    const todos = [...new Set([...ids, ...vistos])].slice(0, 500);
    const linha = (a: EmailEncontrado) =>
      [`E-mail novo (conversa ${a.id} no Gmail)`, a.de ? `de ${a.de}` : "", a.assunto ? `assunto "${a.assunto.slice(0, 200)}"` : ""].filter(Boolean).join(", ") + (a.trecho ? `:\n${a.trecho.slice(0, 1_000)}` : "");
    const eventos = novos.slice(0, LIMITES_DE_FORA.emailsPorVez).map(linha);
    if (novos.length > LIMITES_DE_FORA.emailsPorVez) eventos.push(`(e mais ${novos.length - LIMITES_DE_FORA.emailsPorVez} e-mails: procure no Gmail com o mesmo filtro)`);
    return { marcador: JSON.stringify({ ids: todos }), eventos, ...(eventos.length ? { deFora: true } : {}) };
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

  /** A conversa pode começar agora: ligada e sem execução aberta. */
  const livre = (sessao: string) => !!op.banco.sessao(sessao)?.ativa && !execucoesDaSessao(op.banco.eventos(sessao)).some((x) => !x.fim);

  async function conferirUm(g: Gatilho): Promise<string | undefined> {
    const p = g.gatilho;
    const em = agora().toISOString();
    // D124: o webhook chama na hora; aqui só sai o que esperava na fila.
    if (p.tipo === "webhook") {
      const [proximo, ...resto] = g.fila ?? [];
      if (proximo === undefined || !livre(g.sessao)) return undefined;
      try {
        const execucao = op.rodar(g.sessao, "gatilho", detalheDoWebhook(proximo), true);
        mudar(g.id, (x) => ({ ...x, fila: resto.length ? resto : undefined, ultimo: { em, texto: "Chamado pelo webhook (estava na fila)" } }));
        return execucao;
      } catch (erro) {
        mudar(g.id, (x) => ({ ...x, fila: resto.length ? resto : undefined, ultimo: { em, texto: erro instanceof Error ? erro.message : String(erro), erro: true } }));
        return undefined;
      }
    }
    const visto = p.tipo === "arquivo" ? olharPasta(g, p) : p.tipo === "commit" ? await olharRepositorio(g, p) : p.tipo === "conversa" ? olharConversa(g, p) : p.tipo === "email" ? await olharEmail(g, p) : olharLimite(g, p);
    if (!visto) return undefined;
    if (visto.problema) {
      if (g.ultimo?.texto !== visto.problema) mudar(g.id, (x) => ({ ...x, ultimo: { em, texto: visto.problema!, erro: true } }));
      return undefined;
    }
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
      const execucao = op.rodar(g.sessao, "gatilho", detalhe, visto.deFora);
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

  /** D124: uma chave nova para o webhook (só o hash fica no cofre). */
  function novaChave(id: string): string {
    const g = lista().find((x) => x.id === id);
    if (!g || g.gatilho.tipo !== "webhook") throw new Error("Esse gatilho não é um webhook.");
    if (!op.cofre) throw new Error("O webhook precisa do cofre do sistema para guardar a chave.");
    const chave = randomBytes(24).toString("base64url");
    op.cofre.guardar(idNoCofre(id), hashDaChave(chave));
    return chave;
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
      // O webhook não: a chave só aparece ao criar, então dois cliques não podem acabar sem chave nenhuma na tela.
      if (igual?.gatilho.tipo === "webhook") throw new Error('Esta conversa já tem um webhook. Se perdeu a chave, use "Nova chave" nele.');
      if (igual) return igual.ativo ? igual : mudar(igual.id, (g) => ({ ...g, ativo: true }));
      if (lido.data.tipo === "webhook" && !op.cofre) throw new Error("O webhook precisa do cofre do sistema para guardar a chave.");
      const g: Gatilho = { id: novoId(), sessao, gatilho: lido.data, ativo: true, criado_em: agora().toISOString() };
      if (!s.plano) op.banco.mudarSessao(sessao, (x) => ({ ...x, plano }));
      gravar([...lista(), g]);
      return lido.data.tipo === "webhook" ? { ...g, chave: novaChave(g.id) } : g;
    },

    novaChave,

    chamar(id, chave, texto) {
      const g = lista().find((x) => x.id === id);
      if (!g || g.gatilho.tipo !== "webhook") return { ok: false, status: 404, mensagem: "Esse endereço não existe." };
      const guardado = op.cofre?.chave(idNoCofre(id));
      const dado = Buffer.from(hashDaChave(chave));
      if (!chave || !guardado || guardado.length !== dado.length || !timingSafeEqual(Buffer.from(guardado), dado)) return { ok: false, status: 401, mensagem: "Chave errada." };
      if (!g.ativo || !op.banco.sessao(g.sessao)?.ativa) return { ok: false, status: 409, mensagem: "A tarefa está pausada." };
      const agoraMs = agora().getTime();
      const recentes = (chamadas.get(id) ?? []).filter((x) => agoraMs - x < 3_600_000);
      if (recentes.length >= LIMITES_DE_FORA.chamadasPorHora) return { ok: false, status: 429, mensagem: `No máximo ${LIMITES_DE_FORA.chamadasPorHora} chamadas por hora.` };
      if (texto.length > LIMITES_DE_FORA.texto) return { ok: false, status: 413, mensagem: `O texto passa de ${LIMITES_DE_FORA.texto.toLocaleString("pt-BR")} caracteres.` };
      const em = agora().toISOString();
      if (!livre(g.sessao) || g.fila?.length) {
        if ((g.fila?.length ?? 0) >= LIMITES_DE_FORA.fila) return { ok: false, status: 429, mensagem: "A fila está cheia: a tarefa ainda está rodando." };
        chamadas.set(id, [...recentes, agoraMs]);
        mudar(id, (x) => ({ ...x, fila: [...(x.fila ?? []), texto] }));
        return { ok: true, estado: "na_fila" };
      }
      chamadas.set(id, [...recentes, agoraMs]);
      try {
        const execucao = op.rodar(g.sessao, "gatilho", detalheDoWebhook(texto), true);
        mudar(id, (x) => ({ ...x, ultimo: { em, texto: "Chamado pelo webhook" } }));
        return { ok: true, estado: "comecou", execucao };
      } catch (erro) {
        const mensagem = erro instanceof Error ? erro.message : String(erro);
        mudar(id, (x) => ({ ...x, ultimo: { em, texto: mensagem, erro: true } }));
        return { ok: false, status: 409, mensagem };
      }
    },

    ativar: (id, ativo) => mudar(id, (g) => ({ ...g, ativo })),

    remover(id) {
      if (lista().find((g) => g.id === id)?.gatilho.tipo === "webhook") op.cofre?.apagar(idNoCofre(id));
      olhadasDoEmail.delete(id);
      chamadas.delete(id);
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
