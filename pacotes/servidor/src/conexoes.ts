/**
 * Conexões (Etapa 20, D54, D62): uma vista só de tudo o que liga o hub a outros serviços e ao
 * computador, com o que os documentos pedem:
 *
 * - **cada conexão:** o estado, as permissões que o serviço deu, as ferramentas e as tarefas que a
 *   usam, o teste de saúde e o diagnóstico (§6.7: conta desconectada, permissão do serviço
 *   faltando, sem permissão no hub, precisa aprovar), com o motivo e o que fazer;
 * - **o registro das ferramentas:** a categoria de cada uma (leitura, escrita, envio externo,
 *   destrutiva) e as tarefas que a usam;
 * - **a auditoria:** as chamadas de ferramenta de todas as tarefas, com filtro.
 *
 * Desconectar usa as rotas de sempre (e-mail com a revogação do Google, GitHub, busca, MCP), que
 * já cortam o acesso de todas as tarefas: a chave sai do cofre.
 */
import { type Arquetipo, type Catalogo, FERRAMENTAS, type IdFerramenta, type Tarefa } from "@hubagentes/nucleo";
import type { Armazem } from "./armazem";
import type { Cofre } from "./cofre";
import type { ContaEmail } from "./integracoes";
import { lerConfig } from "./integracoes";
import type { ClientesMcp } from "./mcp-cliente";
import type { Permissoes } from "./permissoes";
import { type GoogleMcp, servicosDoCargo } from "./google-mcp";

export type CategoriaDeFerramenta = "leitura" | "escrita" | "envio" | "destrutiva";

export type EstadoDaConexao = "conectada" | "desconectada" | "falta_permissao_servico" | "sem_permissao_hub" | "precisa_aprovar";

export interface Diagnostico {
  estado: EstadoDaConexao;
  motivo: string;
  fazer: string;
  /** Onde resolver no painel. */
  onde?: "ferramentas" | "equipe" | "conexoes";
}

export interface Conexao {
  id: string;
  nome: string;
  tipo: "email" | "busca" | "github" | "mcp" | "pastas" | "google";
  conectada: boolean;
  /** A conta ou o servidor ("ana@gmail.com", "DuckDuckGo, sem conta"). */
  conta?: string | undefined;
  /** O que o serviço (ou a pessoa, no hub) deixa fazer. */
  permissoes: string[];
  ferramentas: string[];
  /** As tarefas que usam (alguma parte precisa de uma das ferramentas). */
  tarefas: string[];
  diagnostico: Diagnostico;
}

/** A categoria de cada ferramenta, pelo acesso dela (e o terminal, que pode apagar, é destrutiva). */
export function categoriaDaFerramenta(id: string, acesso?: string): CategoriaDeFerramenta {
  if (id === "terminal") return "destrutiva";
  if (id.startsWith("google__")) return /__(send_message|reply|forward)$/.test(id) ? "envio" : /__(search|get|list|read|suggest)/.test(id) ? "leitura" : "escrita";
  if (id.startsWith("mcp__")) return "envio";
  // Buscar e ler na web saem do hub, mas só leem: nada é enviado em nome da pessoa.
  if (id === "buscar_web" || id === "ler_pagina") return "leitura";
  const a = acesso ?? (id in FERRAMENTAS ? FERRAMENTAS[id as IdFerramenta].acesso : "ler");
  return a === "ler" ? "leitura" : a === "externo" ? "envio" : a === "executar" ? "destrutiva" : "escrita";
}

/** As tarefas (o nome) com alguma parte cuja receita tem o que se procura (D82: sem agentes). */
function tarefasQue(catalogo: Catalogo, tarefas: readonly Tarefa[], usa: (receita: Arquetipo) => boolean): string[] {
  return tarefas
    .filter((t) =>
      t.fluxo.nos.some((n) => {
        if (n.tipo !== "parte") return false;
        const receita = catalogo.get(n.receita);
        return !!receita && usa(receita);
      }),
    )
    .map((t) => t.nome);
}

const comFerramentas = (ferramentas: readonly string[]) => (receita: Arquetipo) => ferramentas.some((f) => receita.ferramentas.includes(f));
const entreAspas = (nomes: readonly string[]) => nomes.map((n) => `"${n}"`).join(", ");

export interface OpcoesConexoes {
  armazem: Armazem;
  catalogo: Catalogo;
  cofre: Cofre;
  permissoes: Permissoes;
  mcp: ClientesMcp;
  /** Os pedidos de permissão esperando a pessoa, por ferramenta. */
  esperando: () => Record<string, number>;
  /** As permissões do Google, quando o teste de saúde já rodou. */
  escoposGoogle?: () => string[] | undefined;
  /** D64: o Google pelos servidores MCP. */
  google?: Pick<GoogleMcp, "conta" | "ferramentas" | "clienteConfigurado">;
}

const precisaAprovar = (n: number, nome: string): Diagnostico => ({
  estado: "precisa_aprovar",
  motivo: `${n === 1 ? "Um pedido" : `${n} pedidos`} de ${nome} ${n === 1 ? "espera" : "esperam"} a sua aprovação.`,
  fazer: "Abra a conversa da tarefa e permita ou negue.",
});

/** As conexões, como a página mostra. */
export async function montarConexoes(op: OpcoesConexoes): Promise<Conexao[]> {
  const r = op.armazem.retrato();
  const tarefas = r.espaco.tarefas;
  const esperando = op.esperando();
  const lista: Conexao[] = [];

  // D64: o Google da pessoa (Gmail, Agenda, Drive) pelos servidores MCP oficiais.
  if (op.google) {
    const conta = op.google.conta();
    const ferramentas = op.google.ferramentas();
    const pedidos = ferramentas.reduce((n, f) => n + (esperando[f.id] ?? 0), 0);
    const usamGoogle = tarefasQue(op.catalogo, tarefas, (c) => servicosDoCargo(c).some((s) => s === "gmail" || s === "drive"));
    lista.push({
      id: "google",
      nome: "Google (Gmail, Agenda, Drive)",
      tipo: "google",
      conectada: !!conta,
      conta: conta?.email,
      permissoes: conta ? conta.escopos.filter((e) => e.startsWith("https://")).map((e) => e.replace("https://www.googleapis.com/auth/", "")) : [],
      ferramentas: ferramentas.map((f) => f.nome),
      tarefas: usamGoogle,
      diagnostico: !conta
        ? {
            estado: "desconectada",
            motivo: op.google.clienteConfigurado() ? "O cliente do Google está salvo, mas falta entrar." : "O Google não está ligado: as tarefas não leem o seu Gmail, a Agenda nem o Drive.",
            fazer: op.google.clienteConfigurado() ? "Clique em Entrar com o Google, acima." : "Siga os três passos de Conectar o Google, acima.",
            onde: "conexoes",
          }
        : !ferramentas.length
          ? { estado: "desconectada", motivo: "O Google não respondeu com as ferramentas.", fazer: "Use Testar; se continuar, entre com o Google de novo." }
          : pedidos
            ? precisaAprovar(pedidos, "Google")
            : { estado: "conectada", motivo: "Ler e criar rascunho seguem a autonomia de cada tarefa; enviar pede a sua aprovação.", fazer: "" },
    });
  }

  // E-mail (SMTP ou Google).
  const email = lerConfig<{ email?: ContaEmail }>(op.armazem.pasta).email;
  const emailLigado = !!email && op.cofre.chave("email") !== undefined;
  const google = email?.tipo === "google";
  const escopos = google ? op.escoposGoogle?.() : undefined;
  const faltaEnvio = google && escopos !== undefined && !escopos.some((e) => e.endsWith("/gmail.send"));
  const tarefasEmail = tarefasQue(op.catalogo, tarefas, comFerramentas(["enviar_email"]));
  lista.push({
    id: "email",
    nome: google ? "E-mail (Google)" : "E-mail",
    tipo: "email",
    conectada: emailLigado,
    conta: email?.usuario,
    permissoes: !emailLigado ? [] : google ? (escopos ? escopos.map((e) => e.replace("https://www.googleapis.com/auth/", "")) : ["gmail.send (enviar)", "confira com Testar"]) : ["enviar pela sua conta (SMTP)"],
    ferramentas: ["enviar_email"],
    tarefas: tarefasEmail,
    diagnostico: !emailLigado
      ? { estado: "desconectada", motivo: `A conta de e-mail não está conectada${tarefasEmail.length ? `: ${entreAspas(tarefasEmail)} ${tarefasEmail.length === 1 ? "entrega" : "entregam"} o texto como rascunho` : ""}.`, fazer: "Conecte em Ferramentas › E-mail (no Gmail, com uma senha de app).", onde: "ferramentas" }
      : faltaEnvio
        ? { estado: "falta_permissao_servico", motivo: "O Google não deu a permissão de enviar e-mail (gmail.send).", fazer: "Entre com o Google de novo e marque a permissão de enviar.", onde: "ferramentas" }
        : esperando.enviar_email
          ? precisaAprovar(esperando.enviar_email, "envio de e-mail")
          : { estado: "conectada", motivo: "Cada envio pede a sua aprovação (a não ser o que você já aprovou numa tarefa agendada).", fazer: "" },
  });

  // Busca na web (sem conta: DuckDuckGo; com chave: Tavily).
  const tavily = op.cofre.chave("tavily") !== undefined;
  lista.push({
    id: "busca",
    nome: "Busca na web",
    tipo: "busca",
    conectada: true,
    conta: tavily ? "Tavily, com a sua chave" : "sem conta (Tavily ou DuckDuckGo)",
    permissoes: ["buscar e ler páginas públicas"],
    ferramentas: ["buscar_web", "ler_pagina"],
    tarefas: tarefasQue(op.catalogo, tarefas, comFerramentas(["buscar_web", "ler_pagina"])),
    diagnostico: { estado: "conectada", motivo: tavily ? "Busca pela Tavily, com a sua chave." : "Funciona sem conta. Com a chave da Tavily, o limite de buscas fica maior.", fazer: "" },
  });

  // GitHub.
  const github = op.cofre.chave("github_api") !== undefined;
  const tarefasGithub = tarefasQue(op.catalogo, tarefas, comFerramentas(["github"]));
  lista.push({
    id: "github",
    nome: "GitHub",
    tipo: "github",
    conectada: github,
    permissoes: github ? ["as do token (repositórios que ele vê)", "criar e comentar pedem a sua aprovação"] : [],
    ferramentas: ["github"],
    tarefas: tarefasGithub,
    diagnostico: !github
      ? { estado: "desconectada", motivo: `O GitHub não está conectado${tarefasGithub.length ? `: ${entreAspas(tarefasGithub)} não ${tarefasGithub.length === 1 ? "abre" : "abrem"} issues nem PRs` : ""}.`, fazer: "Cole um token em Ferramentas › GitHub.", onde: "ferramentas" }
      : esperando.github
        ? precisaAprovar(esperando.github, "GitHub")
        : { estado: "conectada", motivo: "Ler é livre; criar e comentar pedem a sua aprovação.", fazer: "" },
  });

  // Servidores MCP de fora: as ferramentas deles valem para todas as tarefas.
  let ferramentasMcp: Awaited<ReturnType<ClientesMcp["ferramentas"]>> = [];
  try {
    ferramentasMcp = await op.mcp.ferramentas();
  } catch {
    ferramentasMcp = [];
  }
  for (const s of op.mcp.servidores()) {
    const delas = ferramentasMcp.filter((f) => f.servidor.nome === s.nome);
    const pedidos = delas.reduce((n, f) => n + (esperando[f.ferramenta.id] ?? 0), 0);
    lista.push({
      id: `mcp:${s.nome}`,
      nome: s.nome,
      tipo: "mcp",
      conectada: delas.length > 0,
      conta: "url" in s && s.url ? String(s.url) : "no seu computador",
      permissoes: [s.confiavel ? "confiável: usa sem perguntar" : "pergunta a cada uso"],
      ferramentas: delas.map((f) => f.nomeOriginal),
      tarefas: ["todas as tarefas"],
      diagnostico: op.mcp.precisaEntrar(s.nome)
        ? { estado: "desconectada", motivo: `O ${s.nome} pede login: as tarefas ainda não usam as ferramentas dele.`, fazer: "Clique em Entrar em Ferramentas › Servidores MCP de fora.", onde: "ferramentas" }
        : !delas.length
        ? { estado: "desconectada", motivo: `O servidor ${s.nome} não respondeu com ferramentas.`, fazer: "Confira se ele está rodando (ou o endereço), e use Testar.", onde: "ferramentas" }
        : pedidos
          ? precisaAprovar(pedidos, s.nome)
          : { estado: "conectada", motivo: `${delas.length === 1 ? "1 ferramenta" : `${delas.length} ferramentas`} disponíveis.`, fazer: "" },
    });
  }

  // As pastas do computador (a permissão é do hub, não de um serviço).
  const pastas = op.permissoes.pastas();
  const ferramentasArquivo = ["ler_arquivo", "listar_pasta", "salvar_arquivo", "consultar_dados", "fazer_grafico"];
  const esperandoArquivo = ferramentasArquivo.reduce((n, f) => n + (esperando[f] ?? 0), 0);
  lista.push({
    id: "pastas",
    nome: "Pastas do computador",
    tipo: "pastas",
    conectada: pastas.length > 0,
    conta: pastas.length ? `${pastas.length === 1 ? "1 pasta" : `${pastas.length} pastas`} autorizadas` : undefined,
    permissoes: pastas.map((p) => `${p.caminho}: ${p.codigo ? "código" : p.escrita ? "ler e criar" : "só ler"}`),
    ferramentas: ferramentasArquivo,
    tarefas: tarefasQue(op.catalogo, tarefas, comFerramentas(ferramentasArquivo)),
    diagnostico: !pastas.length
      ? { estado: "sem_permissao_hub", motivo: "Nenhuma pasta autorizada: as IAs perguntam a cada arquivo.", fazer: "Autorize uma pasta de trabalho em Ferramentas › Pastas.", onde: "ferramentas" }
      : esperandoArquivo
        ? precisaAprovar(esperandoArquivo, "arquivo")
        : { estado: "conectada", motivo: "Ler e criar dentro das pastas é livre; substituir um arquivo pergunta.", fazer: "" },
  });

  return lista;
}

export interface FerramentaNoRegistro {
  id: string;
  nome: string;
  categoria: CategoriaDeFerramenta;
  /** As tarefas que usam a ferramenta (ou "todas", nas do MCP e do projeto). */
  tarefas: string[];
  /** De onde vem: o hub, ou um servidor MCP. */
  origem: string;
}

/** Todas as ferramentas: as do hub (pela receita de cada parte) e as dos servidores MCP (para todas). */
export async function registroDeFerramentas(op: Pick<OpcoesConexoes, "armazem" | "catalogo" | "mcp" | "google">): Promise<FerramentaNoRegistro[]> {
  const tarefas = op.armazem.retrato().espaco.tarefas;
  const doHub = (Object.values(FERRAMENTAS) as { id: string; nome: string; acesso: string }[]).map((f) => ({
    id: f.id,
    nome: f.nome,
    categoria: categoriaDaFerramenta(f.id, f.acesso),
    tarefas: tarefasQue(op.catalogo, tarefas, comFerramentas([f.id])),
    origem: "hub",
  }));
  const extras: FerramentaNoRegistro[] = [
    { id: "pedir_ajuda", nome: "Pedir ajuda a outra IA", categoria: "leitura", tarefas: ["todas (menos as reativas)"], origem: "hub" },
    { id: "atualizar_projeto", nome: "Atualizar o projeto", categoria: "escrita", tarefas: ["as de projeto"], origem: "hub" },
    { id: "buscar_no_projeto", nome: "Buscar no projeto", categoria: "leitura", tarefas: ["as de projeto"], origem: "hub" },
    { id: "usar_skill", nome: "Usar uma skill", categoria: "leitura", tarefas: ["as partes com skills"], origem: "hub" },
  ];
  let mcp: FerramentaNoRegistro[] = [];
  try {
    mcp = (await op.mcp.ferramentas()).map((f) => ({ id: f.ferramenta.id, nome: f.nomeOriginal, categoria: "envio" as const, tarefas: ["todas"], origem: `MCP: ${f.servidor.nome}` }));
  } catch {
    mcp = [];
  }
  const google: FerramentaNoRegistro[] = (op.google?.ferramentas() ?? []).map((f) => ({
    id: f.id,
    nome: f.nome,
    categoria: f.categoria,
    tarefas: tarefasQue(op.catalogo, tarefas, (c) => servicosDoCargo(c).includes(f.servico)),
    origem: "Google",
  }));
  return [...doHub, ...extras, ...google, ...mcp];
}

export interface LinhaDaAuditoria {
  em: string;
  tarefa_id: string;
  tarefa: string;
  /** A parte que usou (o título dela). */
  parte: string;
  ferramenta: string;
  categoria: CategoriaDeFerramenta;
  texto: string;
  ok: boolean;
  /** Como a permissão foi: permitida, negada, ou aprovada antes. */
  permissao?: "permitida" | "negada" | "antes" | undefined;
}

/** As chamadas de ferramenta de todas as tarefas, das mais novas para as mais velhas. */
export function auditoria(
  armazem: Armazem,
  filtro: { dias?: number; ferramenta?: string | undefined; tarefa?: string | undefined; resultado?: "ok" | "falhou" | undefined; limite?: number } = {},
): LinhaDaAuditoria[] {
  const r = armazem.retrato();
  const desde = new Date(Date.now() - (filtro.dias ?? 7) * 24 * 3600_000).toISOString();
  const linhas: LinhaDaAuditoria[] = [];
  for (const t of r.espaco.tarefas) {
    if (filtro.tarefa && t.id !== filtro.tarefa) continue;
    const eventos = r.vidas[t.id]?.eventos ?? [];
    // D82: quem usou é a parte; o título dela está no evento de quando a etapa começou.
    const titulos = new Map(eventos.flatMap((e) => (e.tipo === "etapa" && typeof e.dados?.titulo === "string" ? [[`${e.execucao_id}|${e.no_id}`, e.dados.titulo] as const] : [])));
    for (const e of eventos) {
      if (e.tipo !== "ferramenta" || e.em < desde) continue;
      const ferramenta = String(e.dados?.ferramenta ?? "");
      const ok = e.dados?.ok !== false;
      if (filtro.ferramenta && ferramenta !== filtro.ferramenta) continue;
      if (filtro.resultado === "ok" && !ok) continue;
      if (filtro.resultado === "falhou" && ok) continue;
      const resposta = (e.dados?.permissao as { resposta?: unknown } | undefined)?.resposta;
      linhas.push({
        em: e.em,
        tarefa_id: t.id,
        tarefa: t.nome,
        parte: titulos.get(`${e.execucao_id}|${e.no_id}`) ?? e.autor,
        ferramenta,
        categoria: categoriaDaFerramenta(ferramenta),
        texto: e.texto,
        ok,
        ...(resposta === true ? { permissao: "permitida" as const } : resposta === false ? { permissao: "negada" as const } : resposta === "antes" ? { permissao: "antes" as const } : {}),
      });
    }
  }
  return linhas.sort((a, b) => (a.em < b.em ? 1 : -1)).slice(0, filtro.limite ?? 300);
}
