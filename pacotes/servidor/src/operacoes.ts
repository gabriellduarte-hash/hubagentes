/**
 * O operador (Etapa 19, D54, D55): confere os gatilhos das operações ativas, sem IA, e age.
 *
 * - **arquivo:** olha a pasta (só se a pessoa autorizou). A primeira olhada só anota o que já
 *   existe; depois, arquivo novo ou mudado (pelo nome, tamanho e data) vira evento.
 * - **commit:** `git rev-parse` no repositório. A primeira vez anota; depois, um commit novo vira
 *   evento.
 * - **execução:** a conversa de outra tarefa: uma execução que terminou (bem ou com falha).
 * - **limite:** as falhas de IA das últimas 24 horas passaram do número (no máximo uma vez por dia).
 *
 * As regras locais vêm antes de qualquer IA: o filtro do nome, o marcador (o mesmo evento não
 * volta) e a janela (os eventos de uma janela de tempo viram uma ação só).
 *
 * A ação **tarefa** começa uma execução com o que aconteceu como material. A ação **verificar**
 * roda o comando (os testes) sem IA: passou, só registra; falhou, começa a tarefa de correção e,
 * quando ela termina, verifica de novo.
 */
import { execFile, spawn } from "node:child_process";
import { type Dirent, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  type Catalogo,
  type ContextoVida,
  combinaPadrao,
  comecarRodada,
  descreverGatilho,
  ErroHub,
  GatilhoDaOperacao,
  materialDaOperacao,
  nomeDoGatilho,
  type NovaOperacao,
  Operacao,
  receberEntrada,
  rodadaAberta,
  type Vida,
  vidaNova,
} from "@hubagentes/nucleo";
import type { Armazem, Retrato } from "./armazem";
import type { Permissoes } from "./permissoes";

const LIMITE_SAIDA = 6_000;
const TEMPO_DO_COMANDO = 10 * 60_000;

export interface ResultadoDoComando {
  codigo: number;
  saida: string;
  ms: number;
}

export interface OpcoesOperador {
  armazem: Armazem;
  catalogo: Catalogo;
  permissoes: Permissoes;
  /** Roda o comando de verificação (nos testes, simulado). */
  rodarComando?: (comando: string, pasta: string) => Promise<ResultadoDoComando>;
  /** O git (nos testes, simulado). */
  git?: (args: string[], pasta: string) => Promise<string>;
  agora?: () => Date;
}

/** Roda um comando na pasta, com o shell da pessoa, até 10 minutos; guarda o fim da saída. */
export function rodarComandoNoShell(comando: string, pasta: string): Promise<ResultadoDoComando> {
  return new Promise((pronto) => {
    const inicio = Date.now();
    let saida = "";
    const filho = spawn(comando, { cwd: pasta, shell: true, env: process.env, windowsHide: true });
    const guardar = (d: Buffer) => {
      saida = (saida + d.toString("utf8")).slice(-LIMITE_SAIDA * 4);
    };
    filho.stdout.on("data", guardar);
    filho.stderr.on("data", guardar);
    const limite = setTimeout(() => {
      saida += `\n[o hub parou o comando depois de ${TEMPO_DO_COMANDO / 60_000} minutos]`;
      filho.kill("SIGKILL");
    }, TEMPO_DO_COMANDO);
    filho.on("error", (erro) => {
      clearTimeout(limite);
      pronto({ codigo: 127, saida: `Não deu para rodar: ${erro.message}`, ms: Date.now() - inicio });
    });
    filho.on("close", (codigo) => {
      clearTimeout(limite);
      pronto({ codigo: codigo ?? 1, saida: saida.slice(-LIMITE_SAIDA), ms: Date.now() - inicio });
    });
  });
}

const gitDeVerdade = (args: string[], pasta: string) =>
  new Promise<string>((pronto, falha) =>
    execFile("git", args, { cwd: pasta, timeout: 20_000, windowsHide: true }, (erro, saida) => (erro ? falha(erro) : pronto(String(saida)))),
  );

const lesma = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "operacao";

/** As tarefas que a operação pode gerar (para o "quanto gastou"). */
export const tarefasDaOperacao = (o: Pick<Operacao, "acao">) =>
  o.acao.tipo === "tarefa" ? [o.acao.tarefa] : o.acao.tarefa_se_falhar ? [o.acao.tarefa_se_falhar] : [];

/** A pasta onde a ação verificar roda: a do gatilho. */
const pastaDoGatilho = (g: GatilhoDaOperacao) => (g.tipo === "commit" ? g.repositorio : g.tipo === "arquivo" ? g.pasta : undefined);

export function criarOperador(op: OpcoesOperador) {
  const agora = op.agora ?? (() => new Date());
  const git = op.git ?? gitDeVerdade;
  const rodarComando = op.rodarComando ?? rodarComandoNoShell;
  const emCurso = new Set<string>();
  const registrar = (o: Pick<Operacao, "id">, tipo: Parameters<Armazem["registrarEventoDaOperacao"]>[1], texto: string, dados?: Record<string, unknown>) =>
    op.armazem.registrarEventoDaOperacao(o.id, tipo, texto, dados, agora());

  /** Grava o estado de uma operação (o marcador muda sem subir a revisão; um evento sobe). */
  function guardarEstado(id: string, estado: Operacao["estado"], avisar: boolean) {
    op.armazem.alterarOperacoes((r) => {
      if (!r.espaco.operacoes.some((x) => x.id === id)) return { resultado: undefined };
      return { operacoes: r.espaco.operacoes.map((x) => (x.id === id ? { ...x, estado } : x)), resultado: undefined, silencioso: !avisar };
    });
  }

  // ─── os gatilhos (sem IA) ───

  type Visto = { marcador: string; eventos: { texto: string; chave: string }[] };

  function olharPasta(o: Operacao, g: Extract<GatilhoDaOperacao, { tipo: "arquivo" }>): Visto | undefined {
    const pasta = op.permissoes.resolver(g.pasta);
    if (op.permissoes.decidir("listar", pasta).tipo !== "permitir") {
      if (o.estado.marcador !== "sem-permissao") registrar(o, "erro", `A pasta ${g.pasta} não está autorizada: autorize em Ferramentas para a operação olhar.`);
      return { marcador: "sem-permissao", eventos: [] };
    }
    let itens: Dirent[];
    try {
      itens = readdirSync(pasta, { withFileTypes: true });
    } catch {
      return undefined;
    }
    const vistos: Record<string, string> = {};
    for (const i of itens) {
      if (!i.isFile() || i.name.startsWith(".") || !combinaPadrao(i.name, g.padrao)) continue;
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
      antes = o.estado.marcador && o.estado.marcador !== "sem-permissao" ? (JSON.parse(o.estado.marcador) as Record<string, string>) : undefined;
    } catch {
      antes = undefined;
    }
    if (!antes) return { marcador, eventos: [] }; // a primeira olhada só anota o que já existe
    const eventos = Object.entries(vistos)
      .filter(([nome, assinatura]) => antes![nome] !== assinatura)
      .map(([nome, assinatura]) => ({
        texto: `${antes![nome] ? "Arquivo mudado" : "Arquivo novo"}: ${join(pasta, nome)} (${Math.max(1, Math.round(Number(assinatura.split(":")[0]) / 1024))} KB)`,
        chave: `arquivo:${nome}:${assinatura}`,
      }));
    return { marcador, eventos };
  }

  async function olharRepositorio(o: Operacao, g: Extract<GatilhoDaOperacao, { tipo: "commit" }>): Promise<Visto | undefined> {
    const repo = op.permissoes.resolver(g.repositorio);
    if (op.permissoes.decidir("ler", repo).tipo !== "permitir") {
      if (o.estado.marcador !== "sem-permissao") registrar(o, "erro", `O repositório ${g.repositorio} não está autorizado: autorize em Ferramentas.`);
      return { marcador: "sem-permissao", eventos: [] };
    }
    let sha: string;
    try {
      sha = (await git(["rev-parse", g.ramo || "HEAD"], repo)).trim();
    } catch {
      if (o.estado.marcador !== "sem-git") registrar(o, "erro", `Não deu para ler o git em ${g.repositorio}: é um repositório?`);
      return { marcador: "sem-git", eventos: [] };
    }
    if (!o.estado.marcador || o.estado.marcador.startsWith("sem-")) return { marcador: sha, eventos: [] };
    if (sha === o.estado.marcador) return undefined;
    let resumo = sha.slice(0, 8);
    try {
      resumo = (await git(["log", "-1", "--format=%h %s (%an)", sha], repo)).trim() || resumo;
    } catch {
      // fica o sha curto
    }
    return { marcador: sha, eventos: [{ texto: `Commit novo em ${g.repositorio}: ${resumo}`, chave: `commit:${sha}` }] };
  }

  function olharExecucoes(o: Operacao, g: Extract<GatilhoDaOperacao, { tipo: "execucao" }>, r: Retrato): Visto | undefined {
    const desde = o.estado.marcador;
    const vida = r.vidas[g.tarefa];
    const tarefa = r.espaco.tarefas.find((t) => t.id === g.tarefa);
    const fim = (vida?.eventos ?? []).filter((e) => (e.tipo === "concluida" || e.tipo === "cancelada") && e.execucao_id);
    const ultimo = fim.at(-1)?.em ?? agora().toISOString();
    if (!desde) return { marcador: ultimo, eventos: [] };
    const novos = fim.filter((e) => e.em > desde);
    if (!novos.length) return undefined;
    const eventos = novos.flatMap((e) => {
      const falhou = e.tipo === "cancelada" || (vida?.eventos ?? []).some((x) => x.execucao_id === e.execucao_id && x.tipo === "erro");
      if (g.quando === "concluida" && falhou) return [];
      if (g.quando === "falhou" && !falhou) return [];
      const numero = vida?.rodadas.find((x) => x.id === e.execucao_id)?.numero;
      return [{ texto: `"${tarefa?.nome ?? g.tarefa}" ${falhou ? "terminou com falha" : "terminou"}${numero ? ` (execução #${numero})` : ""}: ${e.texto}`, chave: `execucao:${e.execucao_id}` }];
    });
    return { marcador: novos.at(-1)!.em, eventos };
  }

  function olharLimite(o: Operacao, g: Extract<GatilhoDaOperacao, { tipo: "limite" }>): Visto | undefined {
    const agoraMs = agora().getTime();
    if (o.estado.marcador && agoraMs - Date.parse(o.estado.marcador) < 24 * 3600_000) return undefined;
    const desde = new Date(agoraMs - 24 * 3600_000).toISOString();
    const falhas = op.armazem.desempenho(desde).total.falhas;
    if (falhas <= g.falhas_acima_de) return undefined;
    return { marcador: agora().toISOString(), eventos: [{ texto: `${falhas} falhas de IA nas últimas 24 horas (o limite é ${g.falhas_acima_de}).`, chave: `limite:${desde.slice(0, 13)}` }] };
  }

  // ─── as ações ───

  /** Começa uma execução da tarefa com o material. Execução aberta: pula (e diz). */
  function comecarTarefa(o: Operacao, tarefaId: string, material: string): boolean {
    return op.armazem.transacao((r) => {
      const tarefa = r.espaco.tarefas.find((t) => t.id === tarefaId);
      if (!tarefa) {
        registrar(o, "erro", `A tarefa da ação não existe mais (${tarefaId}). Edite a operação.`);
        return { resultado: false };
      }
      // Etapa 38: o gatilho mora na tarefa; pausar a tarefa pausa os horários e os gatilhos dela.
      if (!tarefa.ativa) {
        registrar(o, "pulado", `"${tarefa.nome}" está pausada: o gatilho não começou a execução.`);
        return { resultado: false };
      }
      const vida = r.vidas[tarefa.id] ?? vidaNova();
      const aberta = rodadaAberta(vida);
      if (aberta) {
        registrar(o, "pulado", `"${tarefa.nome}" ainda tem a execução #${aberta.numero} aberta: a operação não começou outra.`);
        return { resultado: false };
      }
      const ctx: ContextoVida = {
        agora: agora(),
        novoId: () => crypto.randomUUID(),
        catalogo: op.catalogo,
        tarefa,
        caderno: r.espaco.caderno,
        origem: o.nome,
        paralelo: true,
      };
      let nova: Vida = comecarRodada(vida, ctx, "operacao");
      if (rodadaAberta(nova)?.estado === "coletando") nova = receberEntrada(nova, ctx, material);
      const numero = rodadaAberta(nova)?.numero ?? nova.rodadas.at(-1)?.numero;
      registrar(o, "acao", `Começou "${tarefa.nome}"${numero ? ` (execução #${numero})` : ""}.`, { tarefa: tarefa.id });
      return { vidas: { [tarefa.id]: nova }, resultado: true };
    });
  }

  async function verificar(o: Operacao, eventos: readonly { texto: string }[], depoisDaCorrecao = false): Promise<void> {
    if (o.acao.tipo !== "verificar") return;
    const pastaBruta = pastaDoGatilho(o.gatilho);
    if (!pastaBruta) {
      registrar(o, "erro", "Verificar precisa de uma pasta: use um gatilho de commit ou de arquivo.");
      return;
    }
    const pasta = op.permissoes.resolver(pastaBruta);
    if (op.permissoes.decidir("executar", pasta).tipo !== "permitir") {
      registrar(o, "erro", `Para rodar \`${o.acao.comando}\` sozinho, a pasta ${pastaBruta} precisa estar autorizada como projeto de código (Ferramentas).`);
      return;
    }
    const r = await rodarComando(o.acao.comando, pasta);
    const ok = r.codigo === 0;
    registrar(
      o,
      "verificacao",
      `${depoisDaCorrecao ? "Depois da correção, " : ""}\`${o.acao.comando}\` ${ok ? "passou" : `falhou (código ${r.codigo})`} em ${Math.max(1, Math.round(r.ms / 1000))} s. ${ok ? "Nenhuma IA foi chamada." : ""}`.trim(),
      { ok, codigo: r.codigo, ms: r.ms, saida: r.saida.slice(-2_000), depois_da_correcao: depoisDaCorrecao },
    );
    if (ok || !o.acao.tarefa_se_falhar) return;
    if (depoisDaCorrecao) {
      registrar(o, "erro", "Os testes ainda falham depois da correção: a operação não tenta de novo sozinha. Veja a tarefa de correção.");
      return;
    }
    const material = materialDaOperacao(o, eventos, [`Comando: ${o.acao.comando} (na pasta ${pastaBruta})`, `Código de saída: ${r.codigo}`, "Saída (o fim):", "```", r.saida.trim(), "```"].join("\n"));
    if (comecarTarefa(o, o.acao.tarefa_se_falhar, material)) {
      const atual = op.armazem.retrato().espaco.operacoes.find((x) => x.id === o.id);
      if (atual) guardarEstado(o.id, { ...atual.estado, correcao_vista: agora().toISOString() }, true);
    }
  }

  async function agir(o: Operacao, eventos: readonly { texto: string }[]): Promise<void> {
    if (o.acao.tipo === "tarefa") comecarTarefa(o, o.acao.tarefa, materialDaOperacao(o, eventos));
    else await verificar(o, eventos);
  }

  /** Confere uma operação: o gatilho, as regras e a ação. `forcar`: verifica agora, com ou sem evento. */
  async function conferirUma(id: string, forcar = false): Promise<void> {
    if (emCurso.has(id)) return;
    emCurso.add(id);
    try {
      const r = op.armazem.retrato();
      const o = r.espaco.operacoes.find((x) => x.id === id);
      if (!o || (!o.ativa && !forcar)) return;
      const g = o.gatilho;
      const visto =
        g.tipo === "arquivo" ? olharPasta(o, g) : g.tipo === "commit" ? await olharRepositorio(o, g) : g.tipo === "execucao" ? olharExecucoes(o, g, r) : olharLimite(o, g);
      let estado = { ...o.estado };
      if (visto) estado.marcador = visto.marcador;
      // O mesmo evento não volta (pela chave), e a janela junta os que chegam perto.
      const novos = (visto?.eventos ?? []).filter((e) => !estado.pendentes.some((p) => p.chave === e.chave));
      for (const e of novos) registrar(o, "gatilho", e.texto, { chave: e.chave });
      estado.pendentes = [...estado.pendentes, ...novos.map((e) => ({ ...e, em: agora().toISOString() }))];
      const primeiro = estado.pendentes[0];
      const janelaFechou = !!primeiro && agora().getTime() - Date.parse(primeiro.em) >= o.janela_segundos * 1000;
      const agirAgora = (janelaFechou || forcar) && (estado.pendentes.length > 0 || forcar);
      const paraAgir = estado.pendentes;
      if (agirAgora) estado = { ...estado, pendentes: [], ultima_acao: agora().toISOString() };
      guardarEstado(o.id, estado, novos.length > 0 || agirAgora);
      if (agirAgora) await agir({ ...o, estado }, paraAgir.length ? paraAgir : [{ texto: "Verificação pedida pela pessoa." }]);

      // Depois da correção (a tarefa de correção terminou), verifica de novo.
      const depois = op.armazem.retrato().espaco.operacoes.find((x) => x.id === id);
      if (depois?.acao.tipo === "verificar" && depois.acao.tarefa_se_falhar && depois.estado.correcao_vista) {
        const vida = op.armazem.retrato().vidas[depois.acao.tarefa_se_falhar];
        const terminou = (vida?.eventos ?? []).some((e) => (e.tipo === "concluida" || e.tipo === "cancelada") && e.em > depois.estado.correcao_vista!);
        if (terminou) {
          const { correcao_vista: _visto, ...resto } = depois.estado;
          guardarEstado(id, resto, true);
          await verificar({ ...depois, estado: resto }, [], true);
        }
      }
    } catch (erro) {
      registrar({ id }, "erro", `A operação falhou ao conferir: ${erro instanceof Error ? erro.message : String(erro)}`);
    } finally {
      emCurso.delete(id);
    }
  }

  return {
    /** Confere todas as operações ativas (o hub chama de tempos em tempos). */
    async conferir(): Promise<void> {
      for (const o of op.armazem.retrato().espaco.operacoes.filter((x) => x.ativa)) await conferirUma(o.id);
    },
    /** "Verificar agora": confere e age mesmo sem evento novo. */
    verificarAgora: (id: string) => conferirUma(id, true),
    criar(pedida: Omit<NovaOperacao, "id" | "criada_em" | "estado" | "nome"> & { nome?: string | undefined }): Operacao {
      return op.armazem.alterarOperacoes((r) => {
        // Etapa 38: o gatilho criado na tarefa pode vir sem nome; o nome é o próprio gatilho.
        const gatilho = GatilhoDaOperacao.safeParse(pedida.gatilho);
        const nomeDaTarefa = (id: string) => r.espaco.tarefas.find((t) => t.id === id)?.nome ?? id;
        const nova = { ...pedida, nome: pedida.nome?.trim() || (gatilho.success ? nomeDoGatilho(gatilho.data, nomeDaTarefa) : "") };
        const ids = new Set(r.espaco.operacoes.map((x) => x.id));
        let id = lesma(nova.nome);
        for (let i = 2; ids.has(id); i++) id = `${lesma(nova.nome).slice(0, 36)}-${i}`;
        const lida = Operacao.safeParse({ ...nova, id, criada_em: agora().toISOString() });
        if (!lida.success) throw new ErroHub(`A operação não está completa: ${lida.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
        return { operacoes: [...r.espaco.operacoes, lida.data], resultado: lida.data };
      });
    },
    ativar(id: string, ativa: boolean): void {
      op.armazem.alterarOperacoes((r) => {
        const o = r.espaco.operacoes.find((x) => x.id === id);
        if (!o) throw new ErroHub("Essa operação não existe mais.");
        // Ao retomar, o que aconteceu durante a pausa não dispara: o marcador recomeça.
        return { operacoes: r.espaco.operacoes.map((x) => (x.id === id ? { ...x, ativa, estado: ativa ? { pendentes: [] } : x.estado } : x)), resultado: undefined };
      });
      registrar({ id }, ativa ? "ativada" : "pausada", ativa ? "Operação retomada: o que aconteceu durante a pausa não dispara." : "Operação pausada.");
    },
    remover(id: string): void {
      op.armazem.alterarOperacoes((r) => ({ operacoes: r.espaco.operacoes.filter((x) => x.id !== id), resultado: undefined }));
    },
    descrever: (o: Operacao, r: Retrato) => descreverGatilho(o.gatilho, (id) => r.espaco.tarefas.find((t) => t.id === id)?.nome ?? id),
  };
}

export type Operador = ReturnType<typeof criarOperador>;
