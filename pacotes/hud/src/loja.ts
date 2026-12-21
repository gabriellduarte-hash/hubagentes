/**
 * O estado do painel: as conversas, a conversa aberta (eventos + o que está ao vivo), as IAs
 * conectadas e a rota. Os avisos do hub chegam por SSE (/api/eventos): a conversa aberta busca só
 * os eventos novos (?desde=), a lista se refaz quando a revisão muda.
 */
import type { Agendamento, AnexoDaConversa, EventoDaSessao, GatilhoDaSessao, LinhaDoResumo, ModeloIa, Projeto, Provedor, Sessao } from "@hubagentes/nucleo";
import { create } from "zustand";
import { mensagemDe, pedir } from "./api";
import type { AoVivo, ConversaAberta, EstadoDasIas, ListaDeSessoes } from "./tipos";

/** As páginas do menu (o endereço de cada uma é o nome dela). */
const PAGINAS = ["conversas", "projetos", "agendado", "ias", "ferramentas", "skills"] as const;
export type Pagina = (typeof PAGINAS)[number];
export type Rota = { tela: "nova" } | { tela: "conversa"; id: string } | { tela: "projeto"; pasta: string } | { tela: "ferramenta"; id: string } | { tela: Pagina };

export function lerRota(hash: string): Rota {
  const h = hash.replace(/^#\/?/, "");
  // O endereço de antes da D117 (a volta do login do OpenRouter também cai nele).
  if (h === "conectar") return { tela: "ias" };
  const pagina = PAGINAS.find((p) => p === h);
  if (pagina) return { tela: pagina };
  const m = /^(c|projeto|ferramentas)\/(.+)$/.exec(h);
  if (m) {
    const alvo = decodeURIComponent(m[2]!);
    return m[1] === "c" ? { tela: "conversa", id: alvo } : m[1] === "ferramentas" ? { tela: "ferramenta", id: alvo } : { tela: "projeto", pasta: alvo };
  }
  return { tela: "nova" };
}

export const hashDaRota = (r: Rota) =>
  r.tela === "conversa"
    ? `#/c/${encodeURIComponent(r.id)}`
    : r.tela === "projeto"
      ? `#/projeto/${encodeURIComponent(r.pasta)}`
      : r.tela === "ferramenta"
        ? `#/ferramentas/${encodeURIComponent(r.id)}`
        : r.tela === "nova"
          ? "#/"
          : `#/${r.tela}`;

export type Tema = "escuro" | "claro";

/** O que o painel lembra neste computador (o tema, o menu fixo, até onde o resumo foi visto). */
const lembrado = (chave: string): string | null => {
  try {
    return localStorage.getItem(`hubagentes:${chave}`);
  } catch {
    return null;
  }
};
const lembrar = (chave: string, valor: string) => {
  try {
    localStorage.setItem(`hubagentes:${chave}`, valor);
  } catch {
    // Sem armazenamento: vale só até fechar.
  }
};
export const usarTema = (tema: Tema) => {
  if (typeof document !== "undefined") document.documentElement.dataset.tema = tema;
};

const SEMANA = 7 * 24 * 60 * 60_000;
/** Desde quando o resumo conta: o último "dispensar", ou os últimos 7 dias. */
export const inicioDoResumo = (visto: string | null, agora = Date.now()): string => {
  const limite = new Date(agora - SEMANA).toISOString();
  return visto && visto > limite ? visto : limite;
};

export interface Loja {
  /** undefined: ainda conferindo; false: o hub não respondeu. */
  ligado: boolean | undefined;
  versao: string;
  rota: Rota;
  sessoes: Sessao[];
  /** O que o hub guarda dos projetos: nome, instruções e arquivos de consulta (D120). */
  projetos: Projeto[];
  aoVivo: Record<string, AoVivo>;
  rev: number;
  aberta: ConversaAberta | undefined;
  ias: EstadoDasIas;
  modelos: Partial<Record<Provedor, ModeloIa[]>>;
  /** A pasta e a IA escolhidas antes de a conversa existir; `texto`: um exemplo que já vem escrito (D131). */
  rascunho: { pasta?: string | undefined; ia?: { provedor: Provedor; modelo: string } | undefined; texto?: string | undefined };
  aviso: string | undefined;
  tema: Tema;
  /** O menu da esquerda fica aberto (sem precisar do mouse em cima). */
  fixo: boolean;
  /** O que rodou sozinho desde `desde` (a página Agendado mostra; o menu avisa). */
  resumo: { linhas: LinhaDoResumo[]; desde: string; visto: boolean } | undefined;
  /** O nome da conversa aberta virou um campo. */
  renomeando: boolean;
  /** Um pedido para o campo de texto ganhar foco (o "Mudar o plano"). */
  focarCampo: number;

  iniciar(): Promise<void>;
  irPara(rota: Rota): void;
  /** D131: abre uma conversa nova com o texto já no campo (o "Experimente" das ferramentas). */
  escrever(texto: string): void;
  carregarSessoes(): Promise<void>;
  carregarAberta(completa?: boolean): Promise<void>;
  carregarIas(): Promise<void>;
  carregarModelos(provedor: Provedor): Promise<void>;
  carregarResumo(): Promise<void>;
  /** "Dispensar": o resumo só volta com o que rodar depois. */
  dispensarResumo(): void;
  mudarTema(): void;
  fixarMenu(): void;
  /** Muda uma conversa que não está aberta (a chave da página Agendado). */
  mudarSessao(id: string, p: { ativa?: boolean }): Promise<void>;
  /** Manda para a conversa aberta, ou cria uma (na página de um projeto, dentro dele). */
  enviar(texto: string, arquivos?: AnexoDaConversa[], programar?: Sessao["programar"]): Promise<boolean>;
  /** Cria o projeto e abre a página dele. */
  criarProjeto(nome: string, pasta?: string): Promise<boolean>;
  /** Muda um projeto (as rotas /api/projetos/<acao>). */
  noProjeto(acao: "mudar" | "juntar" | "tirar" | "esquecer" | "abrir", corpo: { pasta: string } & Record<string, unknown>): Promise<boolean>;
  copiarPasta(caminho: string): void;
  mudar(p: { titulo?: string; pasta?: string | null; ia?: { provedor: Provedor; modelo: string } | null; ativa?: boolean; liberada?: boolean }): Promise<void>;
  ajustar(plano: string, etapa: string | undefined, ia: Provedor | "auto", modelo: string): Promise<void>;
  /** D125: "Entregar em" (null: só a pasta). */
  entregar(plano: string, entrega: { canal: "email" | "slack" | "notion"; para: string } | null): Promise<void>;
  comecar(plano: string): Promise<void>;
  agendar(plano: string, agendamento?: Agendamento): Promise<void>;
  desagendar(): Promise<void>;
  parar(): Promise<void>;
  tentar(etapa: string, ia?: { provedor: Provedor; modelo: string }): Promise<void>;
  /** D126: com `arquivo`, só ele. */
  desfazer(copia: string, arquivo?: string): Promise<void>;
  /** `tudo`: Permitir tudo nesta conversa (o que sai do computador continua perguntando). */
  responder(pedido: string, permitir: boolean, tudo?: boolean): Promise<void>;
  /** Abre um arquivo da conversa no programa do computador (vazio: a pasta dela). */
  abrirArquivo(caminho: string, mostrar?: boolean): Promise<void>;
  /** Baixa a conversa inteira em Markdown, com os comandos, as saídas e os erros. */
  baixarLog(): void;
  apagar(id: string): Promise<void>;
  /** O webhook volta com a chave, que só aparece desta vez (D124). */
  criarGatilho(gatilho: GatilhoDaSessao): Promise<string | undefined>;
  /** D124: troca a chave do webhook e devolve a nova. */
  novaChave(id: string): Promise<string | undefined>;
  mudarGatilho(id: string, acao: "ativar" | "pausar" | "remover"): Promise<void>;
  avisar(texto: string | undefined): void;
  pedirFoco(): void;
}

/**
 * Junta o que o hub mandou com o que o painel já tinha: os eventos novos vão no fim, os trocados
 * (o plano ajustado, aprovado) ficam no lugar. Resposta completa: troca tudo.
 */
export function juntarEventos(antes: readonly EventoDaSessao[] | undefined, r: Pick<ConversaAberta, "eventos" | "trocados" | "completo">, desde: number): EventoDaSessao[] {
  if (!antes || !desde || r.completo !== false) return r.eventos;
  const trocados = new Map((r.trocados ?? []).map((e) => [e.id, e]));
  return [...antes.map((e) => trocados.get(e.id) ?? e), ...r.eventos.filter((e) => e.seq > desde)];
}

let fonte: EventSource | undefined;
let buscando: Promise<void> | undefined;
let deNovo = false;
let esperaLista: ReturnType<typeof setTimeout> | undefined;
let esperaResumo: ReturnType<typeof setTimeout> | undefined;

export const useLoja = create<Loja>()((set, get) => {
  /** Roda uma ação da conversa aberta; o erro vira aviso. */
  const naAberta = async (fazer: (id: string) => Promise<unknown>) => {
    const id = get().aberta?.sessao.id;
    if (!id) return;
    try {
      await fazer(id);
      await get().carregarAberta();
    } catch (erro) {
      get().avisar(mensagemDe(erro));
    }
  };
  const rotaSessao = (id: string, acao: string) => `/api/sessoes/${encodeURIComponent(id)}/${acao}`;

  const ouvir = () => {
    if (fonte || typeof EventSource === "undefined") return;
    fonte = new EventSource("/api/eventos");
    fonte.addEventListener("mudou", (m) => {
      const aviso = JSON.parse((m as MessageEvent<string>).data) as { rev: number; sessoes: string[]; vivo: Record<string, AoVivo | null> };
      const aoVivo = { ...get().aoVivo };
      for (const [id, v] of Object.entries(aviso.vivo)) {
        if (v) aoVivo[id] = v;
        else delete aoVivo[id];
      }
      const aberta = get().aberta;
      set({ aoVivo, ...(aberta && aberta.sessao.id in aviso.vivo ? { aberta: { ...aberta, aoVivo: aviso.vivo[aberta.sessao.id] ?? null } } : {}) });
      if (aberta && aviso.sessoes.includes(aberta.sessao.id)) void get().carregarAberta();
      if (aviso.rev !== get().rev) {
        clearTimeout(esperaLista);
        esperaLista = setTimeout(() => {
          void get().carregarSessoes().catch(() => undefined);
        }, 150);
        // O resumo lê as conversas agendadas: espera o hub sossegar um pouco.
        clearTimeout(esperaResumo);
        esperaResumo = setTimeout(() => void get().carregarResumo(), 1_200);
      }
      if (get().ligado === false) set({ ligado: true });
    });
    fonte.addEventListener("ia", () => void get().carregarIas());
    let caiu = false;
    fonte.addEventListener("open", () => {
      // Voltou depois de cair: o hub pode ter reiniciado. Recarrega tudo.
      if (!caiu) return;
      caiu = false;
      void get().carregarSessoes().catch(() => undefined);
      void get().carregarIas().catch(() => undefined);
      void get().carregarAberta(true);
    });
    fonte.onerror = () => {
      caiu = true;
      // O EventSource tenta de novo sozinho; a tela mostra que o hub caiu só se a lista também falhar.
      void get()
        .carregarSessoes()
        .catch(() => undefined);
    };
  };

  return {
    ligado: undefined,
    versao: "",
    rota: typeof location === "undefined" ? { tela: "nova" } : lerRota(location.hash),
    sessoes: [],
    projetos: [],
    aoVivo: {},
    rev: 0,
    aberta: undefined,
    ias: { conexoes: [] },
    modelos: {},
    rascunho: {},
    aviso: undefined,
    tema: lembrado("tema") === "claro" ? "claro" : "escuro",
    fixo: lembrado("menu") === "fixo",
    resumo: undefined,
    renomeando: false,
    focarCampo: 0,

    async iniciar() {
      try {
        const v = await pedir<{ versao: string }>("/api/versao");
        set({ versao: v.versao });
        await Promise.all([get().carregarSessoes(), get().carregarIas(), get().carregarResumo()]);
        set({ ligado: true });
      } catch {
        set({ ligado: false });
        return;
      }
      ouvir();
      if (typeof window !== "undefined") {
        window.addEventListener("hashchange", () => {
          const rota = lerRota(location.hash);
          set({ rota });
          if (rota.tela === "conversa") void get().carregarAberta(true);
          if (rota.tela === "nova" || rota.tela === "agendado") void get().carregarResumo();
        });
      }
      const rota = get().rota;
      if (rota.tela === "conversa") await get().carregarAberta(true);
      else if (rota.tela === "nova" && !get().ias.conexoes.length) get().irPara({ tela: "ias" });
    },

    escrever(texto) {
      set({ rascunho: { ...get().rascunho, texto } });
      get().irPara({ tela: "nova" });
    },

    irPara(rota) {
      const mudou = JSON.stringify(rota) !== JSON.stringify(get().rota);
      set({ rota, renomeando: false, ...(rota.tela !== "conversa" ? { aberta: undefined } : get().aberta?.sessao.id !== rota.id ? { aberta: undefined } : {}) });
      if (typeof location !== "undefined" && location.hash !== hashDaRota(rota)) history.pushState(null, "", hashDaRota(rota));
      if (rota.tela === "conversa" && mudou) void get().carregarAberta(true);
      if ((rota.tela === "nova" || rota.tela === "agendado") && mudou) void get().carregarResumo();
    },

    async carregarSessoes() {
      try {
        const lista = await pedir<ListaDeSessoes>("/api/sessoes");
        set({ sessoes: lista.sessoes, projetos: lista.projetos, aoVivo: lista.aoVivo, rev: lista.rev, ligado: true });
      } catch (erro) {
        if ((erro as { status?: number }).status === 0) set({ ligado: false });
        throw erro;
      }
    },

    async carregarAberta(completa = false) {
      if (buscando) {
        deNovo = true;
        return buscando;
      }
      buscando = (async () => {
        do {
          deNovo = false;
          const rota = get().rota;
          if (rota.tela !== "conversa") return;
          const atual = get().aberta;
          const mesma = !completa && atual?.sessao.id === rota.id ? atual : undefined;
          const desde = mesma?.eventos.at(-1)?.seq ?? 0;
          try {
            const r = await pedir<ConversaAberta>(`/api/sessoes/${encodeURIComponent(rota.id)}${desde ? `?desde=${desde}&rev=${mesma?.rev ?? 0}` : ""}`);
            if (get().rota.tela !== "conversa" || (get().rota as { id: string }).id !== rota.id) continue;
            set({ aberta: { ...r, eventos: juntarEventos(get().aberta?.sessao.id === rota.id ? get().aberta?.eventos : undefined, r, desde) } });
          } catch (erro) {
            get().avisar(mensagemDe(erro));
            if ((erro as { status?: number }).status === 404) get().irPara({ tela: "nova" });
            return;
          }
          completa = false;
        } while (deNovo);
      })().finally(() => {
        buscando = undefined;
      });
      return buscando;
    },

    async carregarIas() {
      const ias = await pedir<EstadoDasIas>("/api/ia");
      set({ ias });
    },

    async carregarModelos(provedor) {
      if (get().modelos[provedor]) return;
      try {
        const { modelos } = await pedir<{ modelos: ModeloIa[] }>(`/api/ia/modelos?provedor=${provedor}`);
        set({ modelos: { ...get().modelos, [provedor]: modelos } });
      } catch {
        set({ modelos: { ...get().modelos, [provedor]: [] } });
      }
    },

    async carregarResumo() {
      const visto = lembrado("resumo-visto");
      const desde = inicioDoResumo(visto);
      try {
        const { linhas } = await pedir<{ linhas: LinhaDoResumo[] }>(`/api/resumo?desde=${encodeURIComponent(desde)}`);
        set({ resumo: { linhas, desde, visto: desde === visto } });
      } catch {
        // Sem o resumo, as páginas funcionam igual.
      }
    },
    dispensarResumo() {
      lembrar("resumo-visto", new Date().toISOString());
      // O que espera a pessoa volta: dispensar não responde por ela.
      void get().carregarResumo();
    },
    mudarTema() {
      const tema = get().tema === "escuro" ? "claro" : "escuro";
      lembrar("tema", tema);
      usarTema(tema);
      set({ tema });
    },
    fixarMenu() {
      const fixo = !get().fixo;
      lembrar("menu", fixo ? "fixo" : "solto");
      set({ fixo });
    },
    async mudarSessao(id, p) {
      try {
        await pedir(rotaSessao(id, "mudar"), p);
        await get().carregarSessoes();
      } catch (erro) {
        get().avisar(mensagemDe(erro));
      }
    },

    async enviar(texto, arquivos, programar) {
      const rota = get().rota;
      try {
        let id = rota.tela === "conversa" ? rota.id : undefined;
        if (!id) {
          const { rascunho } = get();
          const pasta = rota.tela === "projeto" ? rota.pasta : rascunho.pasta;
          const { sessao } = await pedir<{ sessao: Sessao }>("/api/sessoes", { ...(pasta ? { pasta } : {}), ...(rascunho.ia ? { ia: rascunho.ia } : {}), ...(programar ? { programar } : {}) });
          id = sessao.id;
          set({ rascunho: {}, sessoes: [sessao, ...get().sessoes] });
          get().irPara({ tela: "conversa", id });
        }
        await pedir(rotaSessao(id, "falar"), { texto, ...(arquivos?.length ? { arquivos } : {}) });
        await get().carregarAberta();
        return true;
      } catch (erro) {
        get().avisar(mensagemDe(erro));
        return false;
      }
    },

    async criarProjeto(nome, pasta) {
      try {
        const { projeto } = await pedir<{ projeto: Projeto }>("/api/projetos", { nome, ...(pasta ? { pasta } : {}) });
        await get().carregarSessoes();
        get().irPara({ tela: "projeto", pasta: projeto.pasta });
        return true;
      } catch (erro) {
        get().avisar(mensagemDe(erro));
        return false;
      }
    },
    async noProjeto(acao, corpo) {
      try {
        await pedir(`/api/projetos/${acao}`, corpo);
        if (acao !== "abrir") await get().carregarSessoes();
        return true;
      } catch (erro) {
        get().avisar(mensagemDe(erro));
        return false;
      }
    },
    copiarPasta(caminho) {
      void navigator.clipboard?.writeText(caminho).catch(() => undefined);
      get().avisar(`A pasta: ${caminho} (copiada).`);
    },

    mudar: (p) => naAberta((id) => pedir(rotaSessao(id, "mudar"), p)),
    ajustar: (plano, etapa, ia, modelo) => naAberta((id) => pedir(rotaSessao(id, "ajustar"), { plano, ...(etapa ? { etapa } : {}), ia, modelo })),
    entregar: (plano, entrega) => naAberta((id) => pedir(rotaSessao(id, "entregar"), { plano, entregar: entrega })),
    comecar: (plano) => naAberta((id) => pedir(rotaSessao(id, "comecar"), { plano })),
    agendar: (plano, agendamento) =>
      naAberta((id) => pedir(rotaSessao(id, "agendar"), { plano, ...(agendamento ? { agendamento } : {}), fuso: Intl.DateTimeFormat().resolvedOptions().timeZone })),
    desagendar: () => naAberta((id) => pedir(rotaSessao(id, "desagendar"), {})),
    parar: () => naAberta((id) => pedir(rotaSessao(id, "parar"), {})),
    tentar: (etapa, ia) => naAberta((id) => pedir(rotaSessao(id, "tentar"), { etapa, ...(ia ? { ia } : {}) })),
    desfazer: (copia, arquivo) =>
      naAberta(async (id) => {
        const r = await pedir<{ desfeitos: number; mantidos: number }>(rotaSessao(id, "desfazer"), { copia, ...(arquivo ? { arquivo } : {}) });
        if (r.mantidos) get().avisar(`${r.mantidos} arquivo(s) mudaram depois e ficaram como estão.`);
      }),
    responder: (pedido, permitir, tudo) => naAberta(() => pedir(`/api/pedidos/${encodeURIComponent(pedido)}`, { permitir, ...(tudo ? { tudo } : {}) })),

    async abrirArquivo(caminho, mostrar) {
      const sessao = get().aberta?.sessao.id;
      if (!sessao) return;
      try {
        const r = await pedir<{ mostrou: boolean; nome: string }>("/api/arquivo/abrir", { sessao, caminho, ...(mostrar ? { mostrar } : {}) });
        if (r.mostrou && !mostrar) get().avisar(`${r.nome} é um programa ou script: ele apareceu na pasta, sem rodar.`);
      } catch (erro) {
        get().avisar(mensagemDe(erro));
      }
    },

    baixarLog() {
      const id = get().aberta?.sessao.id;
      if (!id) return;
      const a = document.createElement("a");
      a.href = rotaSessao(id, "log");
      a.download = "";
      document.body.append(a);
      a.click();
      a.remove();
    },

    async apagar(id) {
      try {
        await pedir(`/api/sessoes/${encodeURIComponent(id)}`, undefined, "DELETE");
        set({ sessoes: get().sessoes.filter((s) => s.id !== id) });
        if (get().aberta?.sessao.id === id) get().irPara({ tela: "nova" });
      } catch (erro) {
        get().avisar(mensagemDe(erro));
      }
    },

    async criarGatilho(gatilho) {
      let chave: string | undefined;
      await naAberta(async (sessao) => {
        chave = (await pedir<{ gatilho: { chave?: string } }>("/api/gatilhos", { sessao, gatilho })).gatilho.chave;
      });
      return chave;
    },
    async novaChave(id) {
      let chave: string | undefined;
      await naAberta(async () => {
        chave = (await pedir<{ chave: string }>(`/api/gatilhos/${encodeURIComponent(id)}/chave`, {})).chave;
      });
      return chave;
    },
    mudarGatilho: (id, acao) => naAberta(() => pedir(`/api/gatilhos/${encodeURIComponent(id)}/${acao}`, {})),

    avisar(texto) {
      set({ aviso: texto });
    },
    pedirFoco() {
      set({ focarCampo: get().focarCampo + 1 });
    },
  };
});
