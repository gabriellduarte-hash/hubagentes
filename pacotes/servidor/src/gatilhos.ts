/**
 * D114: os gatilhos das conversas agendadas. O hub confere sem IA, de tempos em tempos: um arquivo
 * novo ou mudado numa pasta, um commit novo, outra conversa que terminou, falhas de IA demais. Quando
 * acontece, roda o plano guardado da conversa, com o que aconteceu junto.
 *
 * A primeira olhada só anota o que já existe (nada dispara pelo que estava lá antes). Uma execução
 * ainda aberta na conversa faz o disparo esperar a próxima conferência.
 */
import { execFile } from "node:child_process";
import { type Dirent, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { combinaComPadrao, descreverGatilhoDaSessao, execucoesDaSessao, type Gatilho, GatilhoDaSessao, type MotivoDaExecucao, planosDaSessao } from "@hubagentes/nucleo";
import type { Banco } from "./banco";
import type { Permissoes } from "./permissoes";

export interface OpcoesGatilhos {
  banco: Banco;
  permissoes: Permissoes;
  /** Roda o plano guardado da conversa (sessoes.rodarPlanoGuardado). */
  rodar: (sessao: string, motivo: MotivoDaExecucao, detalhe: string) => string | undefined;
  /** O git (nos testes, simulado). */
  git?: ((args: string[], pasta: string) => Promise<string>) | undefined;
  agora?: (() => Date) | undefined;
  novoId?: (() => string) | undefined;
}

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

type Visto = { marcador: string; eventos: string[] };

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

  function olharPasta(g: Gatilho, p: Extract<GatilhoDaSessao, { tipo: "arquivo" }>): Visto | undefined {
    const pasta = op.permissoes.resolver(p.pasta);
    if (op.permissoes.decidir("listar", pasta).tipo === "negar") return { marcador: "sem-permissao", eventos: [] };
    let itens: Dirent[];
    try {
      itens = readdirSync(pasta, { withFileTypes: true });
    } catch {
      return undefined;
    }
    const vistos: Record<string, string> = {};
    for (const i of itens) {
      if (!i.isFile() || i.name.startsWith(".") || !combinaComPadrao(i.name, p.padrao)) continue;
      try {
        const s = statSync(join(pasta, i.name));
        vistos[i.name] = `${s.size}:${Math.round(s.mtimeMs)}`;
      } catch {
        // sumiu no meio
      }
    }
    const marcador = JSON.stringify(vistos);
    let antes: Record<string, string> | undefined;
    try {
      antes = g.marcador?.startsWith("{") ? (JSON.parse(g.marcador) as Record<string, string>) : undefined;
    } catch {
      antes = undefined;
    }
    if (!antes) return { marcador, eventos: [] };
    const eventos = Object.entries(vistos)
      .filter(([nome, assinatura]) => antes![nome] !== assinatura)
      .map(([nome]) => `${antes![nome] ? "Arquivo mudado" : "Arquivo novo"}: ${join(pasta, nome)}`);
    return { marcador, eventos };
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
    // O que a própria execução da conversa escreveu na pasta não dispara de novo.
    if (p.tipo === "arquivo") {
      const fim = execucoesDaSessao(op.banco.eventos(g.sessao)).filter((x) => x.fim).at(-1)?.fim?.em;
      if (fim && g.ultimo && !g.ultimo.erro && fim > g.ultimo.em && fim !== g.absorvido) {
        mudar(g.id, (x) => ({ ...x, marcador: visto.marcador, absorvido: fim }));
        return undefined;
      }
    }
    if (!visto.eventos.length) {
      if (g.marcador !== visto.marcador) mudar(g.id, (x) => ({ ...x, marcador: visto.marcador }));
      return undefined;
    }
    // Uma execução aberta na conversa: espera (o marcador não anda, o evento continua novo).
    const s = op.banco.sessao(g.sessao);
    if (!s?.ativa) return undefined;
    if (execucoesDaSessao(op.banco.eventos(g.sessao)).some((x) => !x.fim)) return undefined;
    const detalhe = visto.eventos.slice(0, 10).join("\n") + (visto.eventos.length > 10 ? `\n(e mais ${visto.eventos.length - 10})` : "");
    try {
      const execucao = op.rodar(g.sessao, "gatilho", detalhe);
      mudar(g.id, (x) => ({ ...x, marcador: visto.marcador, ultimo: { em, texto: visto.eventos[0]! } }));
      return execucao;
    } catch (erro) {
      mudar(g.id, (x) => ({ ...x, marcador: visto.marcador, ultimo: { em, texto: erro instanceof Error ? erro.message : String(erro), erro: true } }));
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
