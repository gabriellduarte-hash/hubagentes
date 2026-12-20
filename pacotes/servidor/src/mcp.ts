/**
 * D114: o Prisma Labs como servidor MCP. Outra IA (Claude Desktop, um editor...) conversa com o
 * hub como a pessoa conversaria: abre conversas, manda mensagens, começa planos e acompanha. As
 * execuções rodam no hub (com as IAs conectadas nele e os limites dele); os pedidos de confirmação
 * vão para a pessoa decidir.
 *
 * Dentro do hub (/mcp), as ferramentas falam direto com as conversas. Pelo stdio (`hubagentes
 * mcp`), falam com o hub que está aberto, pelo endereço dele.
 */
import { type EventoDaSessao, execucaoAberta, NOME_DO_APP, planoProposto, type Sessao } from "@hubagentes/nucleo";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { AoVivo } from "./sessoes";

export interface HubParaMcp {
  lista(): Promise<Sessao[]>;
  abrir(id: string): Promise<{ sessao: Sessao; eventos: EventoDaSessao[] } | undefined>;
  aoVivo(): Promise<Record<string, AoVivo>>;
  criar(p: { pasta?: string | undefined }): Promise<Sessao>;
  falar(id: string, texto: string): Promise<{ recado: boolean }>;
  comecar(id: string, plano: string): Promise<string>;
  responder(pedido: string, permitir: boolean): Promise<void>;
  parar(id: string): Promise<void>;
}

export const INSTRUCOES_DO_MCP = [
  `O ${NOME_DO_APP} conecta as IAs da pessoa e trabalha como um CLI: cada conversa tem uma pasta; a IA da conversa responde ou propõe um plano; o plano roda em uma ou mais IAs.`,
  "Para pedir um trabalho: nova_conversa (ou mandar_mensagem numa que já existe), espere alguns segundos e veja com ver_conversa. Se veio um plano, mostre à pessoa e comece com comecar_plano quando ela quiser.",
  "Durante uma execução, mandar_mensagem vira um recado para as IAs que estão trabalhando.",
  "Pedidos de confirmação (enviar algo, mexer fora da pasta): mostre à pessoa e só responda com responder_pedido depois da decisão dela. Nunca decida sozinho.",
].join("\n");

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** A conversa em texto, para a IA de fora ler (o fim dela, com o plano e o que espera a pessoa). */
export function conversaEmTexto(s: Sessao, eventos: readonly EventoDaSessao[], vivo?: AoVivo): string {
  const linhas: string[] = [`Conversa "${s.titulo}" (id: ${s.id})${s.pasta ? `, pasta ${s.pasta}` : ""}`];
  const respondidos = new Set(eventos.flatMap((e) => (e.tipo === "decisao" ? [e.pedido] : [])));
  for (const e of eventos.slice(-40)) {
    switch (e.tipo) {
      case "voce":
        linhas.push(`\n› Pessoa: ${e.texto}`);
        break;
      case "ia":
        linhas.push(e.erro ? `\n✗ ${e.via || "IA"}: ${e.erro}` : `\n● ${e.via}: ${e.texto}`);
        break;
      case "plano":
        if (e.plano.estado !== "trocado") {
          linhas.push(`\nPlano "${e.plano.titulo}" (id: ${e.plano.id}, ${e.plano.estado}${e.plano.quando ? `, ${e.plano.quando}` : ""}):`);
          e.plano.etapas.forEach((t, i) => linhas.push(`  ${i + 1}. ${t.titulo} [${t.ia === "auto" ? "automático" : `${t.ia}${t.modelo ? ` · ${t.modelo}` : ""}`}]`));
        }
        break;
      case "execucao":
        linhas.push(`\nExecução #${e.n} começou (${quando(e.em)})`);
        break;
      case "etapa":
        linhas.push(`  ◆ ${e.etapa}: ${e.via}`);
        break;
      case "acao":
        linhas.push(`    ${e.ok ? "✓" : "✗"} ${e.resumo}`);
        break;
      case "entrega":
        linhas.push(`  ✓ ${e.etapa} entregou: ${e.texto.slice(0, 1_500)}`);
        break;
      case "falha":
        linhas.push(`  ✗ ${e.etapa} falhou: ${e.mensagem}`);
        break;
      case "recado":
        linhas.push(`  → recado: ${e.texto}`);
        break;
      case "pedido":
        linhas.push(`  ? Pedido de confirmação (id: ${e.pedido})${respondidos.has(e.pedido) ? " (respondido)" : " ESPERANDO A PESSOA"}: ${e.verbo} ${e.caminho}, porque ${e.motivo}${e.detalhe ? `\n${e.detalhe.slice(0, 1_000)}` : ""}`);
        break;
      case "fim":
        linhas.push(`Execução ${e.estado === "feita" ? "concluída" : e.estado === "parada" ? "parada" : "terminou com falha"}.`);
        break;
      case "nota":
        linhas.push(`  · ${e.texto}`);
        break;
    }
  }
  if (vivo?.resposta) linhas.push(`\n(${vivo.resposta.via} está respondendo agora)`);
  for (const t of Object.values(vivo?.trabalhos ?? {})) linhas.push(`(rodando: ${t.etapa} em ${t.via})`);
  return linhas.join("\n");
}

export function criarServidorMcp(hub: HubParaMcp, urlHud: string): McpServer {
  const servidor = new McpServer({ name: "hubagentes", version: "1.0.0" }, { instructions: INSTRUCOES_DO_MCP });
  const texto = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
  const tentar = async (fazer: () => Promise<string>) => {
    try {
      return texto(await fazer());
    } catch (erro) {
      return { ...texto(erro instanceof Error ? erro.message : String(erro)), isError: true };
    }
  };

  servidor.registerTool(
    "listar_conversas",
    { title: "Listar conversas", description: `As conversas do ${NOME_DO_APP} (as mais recentes primeiro), com o que está rodando e o que está agendado.`, annotations: { readOnlyHint: true } },
    () =>
      tentar(async () => {
        const [lista, vivo] = await Promise.all([hub.lista(), hub.aoVivo()]);
        if (!lista.length) return "Nenhuma conversa ainda. Use nova_conversa.";
        return lista
          .slice(0, 30)
          .map((s) => `- "${s.titulo}" (id: ${s.id})${s.agendamento ? " · agendada" : ""}${Object.keys(vivo[s.id]?.trabalhos ?? {}).length ? " · rodando" : ""} · ${quando(s.atualizada_em)}`)
          .join("\n");
      }),
  );

  servidor.registerTool(
    "ver_conversa",
    { title: "Ver conversa", description: "O fim de uma conversa: as mensagens, o plano, a execução e os pedidos esperando a pessoa.", inputSchema: { id: z.string() }, annotations: { readOnlyHint: true } },
    ({ id }) =>
      tentar(async () => {
        const c = await hub.abrir(id);
        if (!c) throw new Error("Essa conversa não existe.");
        return conversaEmTexto(c.sessao, c.eventos, (await hub.aoVivo())[id]);
      }),
  );

  servidor.registerTool(
    "nova_conversa",
    {
      title: "Nova conversa",
      description: "Abre uma conversa e manda a primeira mensagem. A IA do hub responde ou propõe um plano em alguns segundos: veja com ver_conversa.",
      inputSchema: { mensagem: z.string().min(1), pasta: z.string().optional().describe("A pasta de trabalho (absoluta). Sem ela, o hub cria uma.") },
    },
    ({ mensagem, pasta }) =>
      tentar(async () => {
        const s = await hub.criar({ pasta });
        await hub.falar(s.id, mensagem);
        return `Conversa aberta (id: ${s.id}). Veja a resposta com ver_conversa em alguns segundos. No HUD: ${urlHud}`;
      }),
  );

  servidor.registerTool(
    "mandar_mensagem",
    { title: "Mandar mensagem", description: "Manda uma mensagem numa conversa. Com uma execução rodando, vira um recado para as IAs que estão trabalhando.", inputSchema: { id: z.string(), mensagem: z.string().min(1) } },
    ({ id, mensagem }) =>
      tentar(async () => {
        const r = await hub.falar(id, mensagem);
        return r.recado ? "Recado entregue às IAs que estão trabalhando." : "Mensagem enviada. Veja a resposta com ver_conversa em alguns segundos.";
      }),
  );

  servidor.registerTool(
    "comecar_plano",
    { title: "Começar o plano", description: "Começa o plano proposto na conversa (ou o plano do id dado). Faça isso quando a pessoa quiser.", inputSchema: { id: z.string(), plano: z.string().optional() } },
    ({ id, plano }) =>
      tentar(async () => {
        const c = await hub.abrir(id);
        if (!c) throw new Error("Essa conversa não existe.");
        const alvo = plano ?? planoProposto(c.eventos)?.id;
        if (!alvo) throw new Error("Não há plano esperando nesta conversa.");
        await hub.comecar(id, alvo);
        return `Começou. Acompanhe com ver_conversa ou no HUD: ${urlHud}`;
      }),
  );

  servidor.registerTool(
    "responder_pedido",
    {
      title: "Responder um pedido de confirmação",
      description: "Responde um pedido de confirmação de uma execução. Mostre o pedido à pessoa e só chame depois da decisão dela.",
      inputSchema: { pedido: z.string(), permitir: z.boolean() },
    },
    ({ pedido, permitir }) =>
      tentar(async () => {
        await hub.responder(pedido, permitir);
        return permitir ? "Permitido." : "Negado: a IA segue sem isso.";
      }),
  );

  servidor.registerTool("parar", { title: "Parar", description: "Para a execução (e a resposta) da conversa.", inputSchema: { id: z.string() } }, ({ id }) =>
    tentar(async () => {
      const c = await hub.abrir(id);
      if (!c) throw new Error("Essa conversa não existe.");
      if (!execucaoAberta(c.eventos)) return "Nada rodando nesta conversa.";
      await hub.parar(id);
      return "Parou.";
    }),
  );

  servidor.registerTool("abrir_hud", { title: "Abrir o HUD", description: `O endereço do ${NOME_DO_APP}, para a pessoa acompanhar.`, annotations: { readOnlyHint: true } }, () =>
    tentar(async () => `Abra no navegador: ${urlHud}`),
  );

  return servidor;
}

/** O hub pelo endereço dele (o MCP por stdio, num processo à parte). */
export function hubPeloEndereco(url: string, buscar: typeof fetch = fetch): HubParaMcp {
  const pedir = async <T>(caminho: string, corpo?: unknown): Promise<T> => {
    let r: Response;
    try {
      r = await buscar(`${url}${caminho}`, corpo === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    } catch {
      throw new Error(`O ${NOME_DO_APP} não está aberto (${url}). Abra o app e tente de novo.`);
    }
    const dados = (await r.json().catch(() => ({}))) as T & { erro?: string };
    if (!r.ok) throw new Error(dados.erro ?? `O hub respondeu ${r.status}.`);
    return dados;
  };
  return {
    lista: async () => (await pedir<{ sessoes: Sessao[] }>("/api/sessoes")).sessoes,
    abrir: async (id) => pedir<{ sessao: Sessao; eventos: EventoDaSessao[] }>(`/api/sessoes/${encodeURIComponent(id)}`).catch(() => undefined),
    aoVivo: async () => (await pedir<{ aoVivo: Record<string, AoVivo> }>("/api/sessoes")).aoVivo,
    criar: async (p) => (await pedir<{ sessao: Sessao }>("/api/sessoes", p)).sessao,
    falar: (id, texto) => pedir(`/api/sessoes/${encodeURIComponent(id)}/falar`, { texto }),
    comecar: async (id, plano) => (await pedir<{ execucao: string }>(`/api/sessoes/${encodeURIComponent(id)}/comecar`, { plano, motivo: "mcp" })).execucao,
    responder: async (pedido, permitir) => void (await pedir(`/api/pedidos/${encodeURIComponent(pedido)}`, { permitir })),
    parar: async (id) => void (await pedir(`/api/sessoes/${encodeURIComponent(id)}/parar`, {})),
  };
}
