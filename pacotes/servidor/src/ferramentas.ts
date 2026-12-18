/**
 * As ferramentas MCP do HUD de Criação. A IA conectada (Claude Code, Gemini CLI, VS Code...)
 * faz as partes das tarefas; o servidor só guarda o estado, monta as instruções e
 * registra tudo na conversa da tarefa. Nenhuma chamada de modelo acontece aqui.
 *
 * Cada resposta diz à IA o que fazer a seguir, em português.
 */
import {
  separarRegistro,
  textoDaSkill,
  anotar,
  aprovacoesPendentes,
  cancelarRodada,
  type Catalogo,
  comecarRodada,
  type ContextoVida,
  decidirAprovacao,
  descreverAgendamento,
  entradaPendente,
  entradasDaTarefa,
  entregarEtapa,
  ErroHub,
  type Etapa,
  type Evento,
  etapaAtual,
  formatarQuando,
  instrucoesDaParte,
  type NoEntrada,
  nomeDoAutor,
  notaDosRecados,
  prepararPlanta,
  proximosDisparos,
  receberEntrada,
  recadosDaExecucao,
  recadosNovosNaEtapa,
  registrarRecadoEntregue,
  rodadaAberta,
  type Rodada,
  type Tarefa,
  tituloDaParte,
  type Vida,
  validarPlanta,
  vidaNova,
} from "@hubagentes/nucleo";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Armazem, Retrato } from "./armazem";
import { projetoDaEtapa } from "./projetos";
import { pastaDeSaidasPadrao, salvarConclusoes } from "./saidas";

export interface OpcoesMcp {
  armazem: Armazem;
  catalogo: Catalogo;
  /** Endereço do HUD (para a IA indicar ao usuário onde ver e aprovar). */
  urlHud?: string | undefined;
  agora?: () => Date;
  novoId?: () => string;
  /** Onde salvar os arquivos das saídas (planilha, documento, e-mail). */
  pastaSaidas?: string | undefined;
}

export const INSTRUCOES = `O HUD de Criação guarda tarefas de escritório divididas em partes (cada parte tem um objetivo e instruções). Você faz as partes, uma etapa de cada vez. Em textos para fora, assine como a empresa orientar.

Laço de execução:
1. listar_tarefas para ver as tarefas.
2. iniciar_execucao, passando o material de entrada se já o tiver (senão, enviar_material depois).
3. A cada etapa recebida, faça a parte descrita, seguindo as instruções e o pedido, e chame entregar_etapa com a entrega completa. Se as instruções listarem skills e a etapa combinar com uma, carregue o passo a passo com usar_skill antes.
4. Numa aprovação, mostre o conteúdo ao usuário e espere a decisão dele antes de chamar decidir_aprovacao. Nunca aprove por conta própria.
5. Repita até a execução ser concluída e apresente os resultados ao usuário.

Tudo fica registrado na conversa da tarefa, que o usuário acompanha no HUD de Criação.`;

/** Nomes amigáveis de clientes MCP conhecidos (o "via" do registro). */
const NOMES_CLIENTE: Record<string, string> = {
  "claude-code": "Claude Code",
  "claude-ai": "Claude",
  "gemini-cli": "Gemini CLI",
  "Visual Studio Code": "VS Code",
  vscode: "VS Code",
  "cursor-vscode": "Cursor",
  goose: "Goose",
  "mcp-inspector": "MCP Inspector",
};

const ESTADO: Record<Rodada["estado"], string> = {
  coletando: "esperando material",
  em_andamento: "em andamento",
  aguardando_voce: "esperando aprovação do usuário",
  concluida: "concluída",
  cancelada: "cancelada",
};

const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

/** Acha a tarefa pelo id, pelo nome exato ou por um pedaço único do nome. */
export function acharTarefa(tarefas: readonly Tarefa[], ref: string): Tarefa {
  const porId = tarefas.find((t) => t.id === ref.trim());
  if (porId) return porId;
  const alvo = normal(ref);
  const exatas = tarefas.filter((t) => normal(t.nome) === alvo);
  if (exatas.length === 1) return exatas[0]!;
  const parciais = tarefas.filter((t) => normal(t.nome).includes(alvo));
  if (parciais.length === 1) return parciais[0]!;
  const lista = (parciais.length > 1 ? parciais : tarefas).map((t) => `"${t.nome}" (id: ${t.id})`).join(", ");
  if (parciais.length > 1) throw new ErroHub(`Mais de uma tarefa combina com "${ref}": ${lista}. Use o id.`);
  throw new ErroHub(`Não achei a tarefa "${ref}". ${tarefas.length ? `Tarefas: ${lista}.` : "Nenhuma tarefa foi criada ainda."}`);
}

function textoDaEtapa(tarefa: Tarefa, etapa: Etapa, numero: number, notaDoProjeto?: string, recados?: string): string {
  return [
    `# Tarefa "${tarefa.nome}" · execução #${numero}`,
    `## Etapa: ${etapa.parte.titulo}${etapa.tentativa > 1 ? ` · tentativa ${etapa.tentativa}` : ""}`,
    "Faça esta parte: siga as instruções e o pedido abaixo e produza a entrega completa (o trabalho pronto, não um resumo do que faria).",
    `Depois chame entregar_etapa com tarefa="${tarefa.id}" e o resultado. Não peça aprovação aqui: as aprovações acontecem nos blocos de aprovação do fluxo.`,
    "",
    "### Instruções da parte",
    etapa.instrucoes.texto,
    "",
    ...(notaDoProjeto ? [notaDoProjeto, ""] : []),
    "### Pedido desta etapa",
    etapa.pedido.texto,
    // Etapa 48: os recados da pessoa nesta execução, como nas IAs que o hub chama.
    ...(recados ? ["", recados] : []),
  ].join("\n");
}

/** Etapa 48: a entrega espera, porque a pessoa mandou recado enquanto a IA fazia a etapa. */
function textoDosRecadosNaEntrega(tarefa: Tarefa, recados: readonly string[]): string {
  return [
    `A entrega ainda não foi registrada: a pessoa mandou ${recados.length === 1 ? "um recado" : `${recados.length} recados`} enquanto você fazia esta etapa.`,
    "",
    ...recados.map((r, i) => `${i + 1}. ${r.trim().slice(0, 2000)}`),
    "",
    "Refaça a entrega seguindo o recado (quando ele muda algo do pedido, vale o recado; o mais recente vale mais) e chame entregar_etapa de novo com a entrega completa.",
    `Se a sua entrega já segue o recado, chame entregar_etapa com tarefa="${tarefa.id}" e a mesma entrega.`,
  ].join("\n");
}

function textoDasSaidas(ev: Evento | undefined): string[] {
  const saidas = (ev?.dados?.saidas ?? []) as { rotulo: string; formato: string; conteudo: string }[];
  const arquivos = (ev?.dados?.arquivos ?? []) as string[];
  return [
    ...saidas.flatMap((s) => [`### ${s.rotulo} (${s.formato})`, s.conteudo, ""]),
    ...(arquivos.length
      ? ["Arquivos gerados (no computador do usuário; diga a ele onde estão):", ...arquivos.map((a) => `- ${a}`), ""]
      : []),
  ];
}

/** Descreve onde a tarefa está e o que a IA deve fazer agora. */
export function relatorio(tarefa: Tarefa, vida: Vida, catalogo: Catalogo, urlHud?: string, notaDoProjeto?: string): string {
  const titulo = `Tarefa "${tarefa.nome}" (id: ${tarefa.id})`;
  const linkConversa = urlHud ? `${urlHud}/#/tarefa/${encodeURIComponent(tarefa.id)}/conversa` : "";
  const aberta = rodadaAberta(vida);

  if (!aberta) {
    const linhas = [`${titulo}: nenhuma execução aberta.`];
    const ultimoEvento = vida.eventos.at(-1);
    if (ultimoEvento?.tipo === "erro") {
      const problemas = (ultimoEvento.dados?.problemas ?? []) as string[];
      linhas.push(ultimoEvento.texto, ...problemas.map((p) => `- ${p}`));
      linhas.push("Esses problemas se resolvem no HUD de Criação (o fluxo da tarefa ou o caderno da empresa).");
      if (linkConversa) linhas.push(`HUD de Criação: ${linkConversa.replace("/conversa", "/fluxo")}`);
      return linhas.join("\n");
    }
    const ultima = vida.rodadas.at(-1);
    if (ultima) {
      linhas.push(`Última: execução #${ultima.numero}, ${ESTADO[ultima.estado]}${ultima.resumo ? ` (${ultima.resumo})` : ""}.`);
      const fim = vida.eventos.findLast((e) => e.tipo === "concluida" && e.execucao_id === ultima.id);
      if (fim) linhas.push("", "Resultados:", "", ...textoDasSaidas(fim));
    }
    linhas.push("Para executar de novo, chame iniciar_execucao.");
    return linhas.join("\n");
  }

  if (aberta.estado === "coletando") {
    const entrada = entradaPendente(vida, tarefa);
    return [
      `${titulo}: a execução #${aberta.numero} está esperando o material "${entrada?.rotulo ?? "?"}".`,
      entrada?.descricao ?? "",
      "Consiga esse material (peça ao usuário ou use outra ferramenta, como um conector de e-mail ou arquivos) e chame enviar_material com o texto completo.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  const etapa = etapaAtual(vida, catalogo);
  const pendentes = aprovacoesPendentes(vida);
  const ex = vida.execucao;
  const nomeAprovacao = (id: string) => {
    const no = ex?.planta.fluxo.nos.find((n) => n.id === id);
    return no && no.tipo !== "parte" ? no.rotulo : id;
  };

  if (etapa) {
    const texto = textoDaEtapa(tarefa, etapa, aberta.numero, notaDoProjeto, notaDosRecados(recadosDaExecucao(vida, aberta.id)));
    return pendentes.length
      ? `${texto}\n\nObservação: há também uma aprovação esperando o usuário (${pendentes.map(nomeAprovacao).join(", ")}). Depois desta etapa, a resposta de entregar_etapa mostra o que fazer.`
      : texto;
  }

  if (pendentes.length && ex) {
    const blocos = pendentes.flatMap((id) => {
      const origem = ex.planta.fluxo.ligacoes.find((l) => l.para === id)?.de;
      return [
        `## ${nomeAprovacao(id)} (id: ${id})`,
        origem ? `Resultado de "${nomeDoAutor(ex, origem, catalogo)}":` : "",
        origem ? (ex.passos[origem]?.resultado ?? "") : "",
        "",
      ];
    });
    return [
      `# ${titulo} · execução #${aberta.numero}: esperando a aprovação do usuário`,
      "",
      ...blocos,
      "Mostre isso ao usuário e pergunte se aprova ou o que precisa mudar.",
      "Só chame decidir_aprovacao depois da resposta dele: decisao=aprovar, ou decisao=ajustar com o comentário dele.",
      linkConversa ? `Ele também pode decidir direto no HUD de Criação: ${linkConversa}` : "",
    ]
      .filter((l, i, todas) => l !== "" || todas[i - 1] !== "")
      .join("\n");
  }

  return `${titulo}: a execução #${aberta.numero} está ${ESTADO[aberta.estado]}.`;
}

function acharMaterial(material: Record<string, string>, entrada: NoEntrada, unicaEntrada: boolean): string | undefined {
  const pares = Object.entries(material);
  const exata = pares.find(([chave]) => chave === entrada.id || normal(chave) === normal(entrada.rotulo));
  if (exata) return exata[1];
  if (unicaEntrada && pares.length === 1) return pares[0]![1];
  return undefined;
}

export function criarServidorMcp(op: OpcoesMcp): McpServer {
  const servidor = new McpServer({ name: "hubagentes", version: "0.1.0" }, { instructions: INSTRUCOES });
  const agora = op.agora ?? (() => new Date());
  const novoId = op.novoId ?? (() => crypto.randomUUID());
  const pastaSaidas = op.pastaSaidas ?? pastaDeSaidasPadrao(op.armazem.pasta);

  const via = () => {
    const nome = servidor.server.getClientVersion()?.name;
    return (nome && (NOMES_CLIENTE[nome] ?? nome)) || "uma IA conectada";
  };

  const tentar = async (fazer: () => string) => {
    try {
      return { content: [{ type: "text" as const, text: fazer() }] };
    } catch (erro) {
      return { isError: true, content: [{ type: "text" as const, text: erro instanceof Error ? erro.message : String(erro) }] };
    }
  };

  /** Só lê: acha a tarefa e a vida dela. */
  const ler = (ref: string) => {
    const r = op.armazem.retrato();
    const tarefa = acharTarefa(r.espaco.tarefas, ref);
    return { r, tarefa, vida: r.vidas[tarefa.id] ?? vidaNova() };
  };

  /** Etapa 15: a pasta de conhecimento do projeto da tarefa (sem a ferramenta: por MCP, a IA só lê). */
  const notaDe = (r: Pick<Retrato, "espaco">, tarefa: Tarefa) => {
    try {
      return projetoDaEtapa(r, tarefa, false)?.nota;
    } catch {
      return undefined;
    }
  };

  /** Muda a vida da tarefa dentro da trava do armazém e devolve o relatório novo. */
  const mudar = (ref: string, fazer: (vida: Vida, ctx: ContextoVida) => Vida): string =>
    op.armazem.transacao((r) => {
      const tarefa = acharTarefa(r.espaco.tarefas, ref);
      const ctx: ContextoVida = {
        agora: agora(),
        novoId,
        catalogo: op.catalogo,
        tarefa,
        caderno: r.espaco.caderno,
        via: via(),
      };
      const vida = salvarConclusoes(fazer(r.vidas[tarefa.id] ?? vidaNova(), ctx), tarefa, pastaSaidas);
      return { vidas: { [tarefa.id]: vida }, resultado: relatorio(tarefa, vida, op.catalogo, op.urlHud, notaDe(r, tarefa)) };
    });

  const tarefaParam = z.string().describe("Nome ou id da tarefa (veja listar_tarefas).");

  servidor.registerTool(
    "listar_tarefas",
    {
      title: "Listar tarefas",
      description: "Lista as tarefas do HUD de Criação, com agendamento, situação, material de entrada e as partes de cada uma.",
      annotations: { readOnlyHint: true },
    },
    () =>
      tentar(() => {
        const r = op.armazem.retrato();
        const tarefas = r.espaco.tarefas;
        if (!tarefas.length) return "Nenhuma tarefa no HUD de Criação ainda. O usuário cria tarefas no painel.";
        const momento = agora();
        const linhas = [`${tarefas.length} tarefa(s) no HUD de Criação:`];
        for (const t of tarefas) {
          const vida = r.vidas[t.id] ?? vidaNova();
          const aberta = rodadaAberta(vida);
          const proxima = t.ativa ? proximosDisparos(t.agendamento, momento, 1, t.fuso)[0] : undefined;
          const partes = t.fluxo.nos.flatMap((n) => (n.tipo === "parte" ? [tituloDaParte(n, op.catalogo.get(n.receita))] : []));
          const problemas = prepararPlanta({ tarefa: t, caderno: r.espaco.caderno, catalogo: op.catalogo });
          linhas.push(
            "",
            `- "${t.nome}" (id: ${t.id})${t.descricao ? `: ${t.descricao}` : ""}`,
            `  Quando: ${descreverAgendamento(t.agendamento)}${t.agendamento.tipo !== "manual" && !t.ativa ? " (pausada)" : ""}${proxima ? `; próxima ${formatarQuando(proxima, momento)}` : ""}`,
            `  Situação: ${aberta ? `execução #${aberta.numero} ${ESTADO[aberta.estado]}` : "nenhuma execução aberta"}`,
            `  Material de entrada: ${entradasDaTarefa(t).map((e) => `"${e.rotulo}"`).join(", ") || "nenhum"}`,
            `  Partes: ${partes.join("; ") || "nenhuma"}`,
            ...("problemas" in problemas ? [`  Antes de executar, resolver no HUD: ${problemas.problemas.join(" ")}`] : []),
          );
        }
        return linhas.join("\n");
      }),
  );

  servidor.registerTool(
    "ver_tarefa",
    {
      title: "Ver tarefa",
      description: "Mostra as etapas de uma tarefa na ordem, o material de entrada, os problemas e a situação atual.",
      inputSchema: { tarefa: tarefaParam },
      annotations: { readOnlyHint: true },
    },
    ({ tarefa: ref }) =>
      tentar(() => {
        const { r, tarefa, vida } = ler(ref);
        const preparo = prepararPlanta({ tarefa, caderno: r.espaco.caderno, catalogo: op.catalogo });
        const ordem =
          "planta" in preparo
            ? (validarPlanta(preparo.planta, op.catalogo).plano?.ordem ?? tarefa.fluxo.nos.map((n) => n.id))
            : tarefa.fluxo.nos.map((n) => n.id);
        const etapas = ordem.flatMap((id, i) => {
          const n = tarefa.fluxo.nos.find((x) => x.id === id);
          if (!n) return [];
          const pos = `${i + 1}.`;
          switch (n.tipo) {
            case "entrada":
              return [`${pos} Entrada "${n.rotulo}"${n.descricao ? `: ${n.descricao}` : ""}`];
            case "parte": {
              const receita = op.catalogo.get(n.receita);
              const titulo = tituloDaParte(n, receita);
              const oQue = instrucoesDaParte(n, receita);
              return [`${pos} ${titulo}${oQue && oQue !== titulo ? `: ${oQue}` : ""}`];
            }
            case "aprovacao":
              return [`${pos} Aprovação "${n.rotulo}" (o usuário decide)`];
            case "saida":
              return [`${pos} Saída "${n.rotulo}" (${n.formato})`];
          }
        });
        return [
          `# ${tarefa.nome} (id: ${tarefa.id})`,
          tarefa.descricao,
          `Quando: ${descreverAgendamento(tarefa.agendamento)}`,
          "",
          "Etapas, na ordem:",
          ...etapas,
          ...("problemas" in preparo ? ["", "Problemas a resolver no HUD antes de executar:", ...preparo.problemas.map((p) => `- ${p}`)] : []),
          "",
          relatorio(tarefa, vida, op.catalogo, op.urlHud, notaDe(r, tarefa)),
        ]
          .filter((l, i) => l !== "" || i > 0)
          .join("\n");
      }),
  );

  servidor.registerTool(
    "iniciar_execucao",
    {
      title: "Iniciar execução",
      description:
        "Começa uma execução da tarefa (ou continua uma que está esperando material). Se já tiver o material de entrada, passe em `material`. A resposta traz a primeira etapa para você fazer.",
      inputSchema: {
        tarefa: tarefaParam,
        material: z
          .record(z.string(), z.string())
          .optional()
          .describe('Material de entrada: { "nome da entrada": "texto completo" }. Veja os nomes em listar_tarefas.'),
      },
    },
    ({ tarefa: ref, material }) =>
      tentar(() =>
        mudar(ref, (vida, ctx) => {
          let v = vida;
          const aberta = rodadaAberta(v);
          if (!aberta) {
            v = comecarRodada(v, ctx);
          } else if (aberta.estado !== "coletando") {
            throw new ErroHub(
              `A execução #${aberta.numero} já está ${ESTADO[aberta.estado]}. Chame proxima_etapa para continuar ou cancelar_execucao para desistir.`,
            );
          }
          if (material) {
            const unica = entradasDaTarefa(ctx.tarefa).length === 1;
            for (let pendente = entradaPendente(v, ctx.tarefa); pendente; pendente = entradaPendente(v, ctx.tarefa)) {
              const texto = acharMaterial(material, pendente, unica);
              if (!texto?.trim()) break;
              v = receberEntrada(v, ctx, texto);
            }
          }
          return v;
        }),
      ),
  );

  servidor.registerTool(
    "enviar_material",
    {
      title: "Enviar material",
      description: "Entrega o material de entrada que a execução está pedindo agora (o texto completo).",
      inputSchema: { tarefa: tarefaParam, texto: z.string().describe("O material, completo.") },
    },
    ({ tarefa: ref, texto }) => tentar(() => mudar(ref, (vida, ctx) => receberEntrada(vida, ctx, texto))),
  );

  servidor.registerTool(
    "proxima_etapa",
    {
      title: "Próxima etapa",
      description: "Mostra o que a execução aberta precisa agora: uma etapa para fazer, material ou uma aprovação do usuário.",
      inputSchema: { tarefa: tarefaParam },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    ({ tarefa: ref }) =>
      tentar(() => {
        const { r, tarefa, vida } = ler(ref);
        return relatorio(tarefa, vida, op.catalogo, op.urlHud, notaDe(r, tarefa));
      }),
  );

  // Etapa 11: as instruções da etapa listam as skills da parte (nome e quando usar); o texto
  // inteiro vem por aqui, como na ferramenta usar_skill do hub.
  servidor.registerTool(
    "usar_skill",
    {
      title: "Usar uma skill",
      description:
        "Carrega o passo a passo de uma skill da etapa (as instruções da etapa listam quais), ou um arquivo de apoio dela. Use antes de fazer a parte da etapa que combina com a skill.",
      inputSchema: {
        nome: z.string().describe("O nome da skill, como pesquisa-com-fontes."),
        arquivo: z.string().optional().describe("Um arquivo de apoio da skill (opcional), como modelos.md."),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    ({ nome, arquivo }) =>
      tentar(() => {
        const skills = op.catalogo.skills;
        const skill = skills?.get(nome.trim());
        if (!skill) throw new ErroHub(`Não há uma skill "${nome}". As instaladas: ${[...(skills?.keys() ?? [])].join(", ") || "nenhuma"}.`);
        return textoDaSkill(skill, arquivo);
      }),
  );

  servidor.registerTool(
    "entregar_etapa",
    {
      title: "Entregar etapa",
      description:
        "Entrega o trabalho da etapa atual. A resposta traz o que vem depois (outra etapa, uma aprovação ou os resultados).",
      inputSchema: {
        tarefa: tarefaParam,
        resultado: z.string().describe("A entrega completa da parte, pronta para uso."),
      },
    },
    ({ tarefa: ref, resultado }) =>
      tentar(() => {
        // Etapa 48: chegou recado depois que a etapa começou? A entrega espera uma vez: a IA lê o
        // recado e entrega de novo (as IAs que o hub chama recomeçam a etapa com ele).
        let novos: string[] = [];
        const texto = mudar(ref, (vida, ctx) => {
          const etapa = etapaAtual(vida, op.catalogo);
          novos = etapa ? recadosNovosNaEtapa(vida, etapa.no_id) : [];
          if (etapa && novos.length) return registrarRecadoEntregue(vida, ctx, etapa.no_id, novos.length);
          // Etapa 16: o "Registro da etapa" sai do resultado e fica no evento, para o histórico.
          const { entrega, registro } = separarRegistro(resultado);
          return entregarEtapa(vida, ctx, entrega, registro ? { registro } : {});
        });
        return novos.length ? textoDosRecadosNaEntrega(ler(ref).tarefa, novos) : texto;
      }),
  );

  servidor.registerTool(
    "decidir_aprovacao",
    {
      title: "Decidir aprovação",
      description:
        "Registra a decisão DO USUÁRIO numa aprovação. Só chame depois que ele disser, nesta conversa, que aprova ou o que mudar. Nunca decida por conta própria.",
      inputSchema: {
        tarefa: tarefaParam,
        decisao: z.enum(["aprovar", "ajustar"]),
        comentario: z.string().optional().describe("Obrigatório para ajustar: o que o usuário pediu para mudar."),
        aprovacao: z.string().optional().describe("Nome ou id da aprovação, se houver mais de uma esperando."),
      },
      annotations: { destructiveHint: false },
    },
    ({ tarefa: ref, decisao, comentario, aprovacao }) =>
      tentar(() =>
        mudar(ref, (vida, ctx) => {
          const pendentes = aprovacoesPendentes(vida);
          if (!pendentes.length) throw new ErroHub("Nenhuma aprovação está esperando agora.");
          const nos = vida.execucao?.planta.fluxo.nos ?? [];
          const noId = aprovacao
            ? pendentes.find((id) => {
                const n = nos.find((x) => x.id === id);
                return id === aprovacao || (n && n.tipo !== "parte" && normal(n.rotulo) === normal(aprovacao));
              })
            : pendentes[0];
          if (!noId) throw new ErroHub(`A aprovação "${aprovacao}" não está esperando. Esperando: ${pendentes.join(", ")}.`);
          if (decisao === "ajustar" && !comentario?.trim()) throw new ErroHub("Para ajustar, passe em `comentario` o que o usuário pediu.");
          return decidirAprovacao(vida, ctx, noId, decisao, comentario ?? "");
        }),
      ),
  );

  servidor.registerTool(
    "cancelar_execucao",
    {
      title: "Cancelar execução",
      description: "Cancela a execução aberta da tarefa. Use só se o usuário pedir.",
      inputSchema: { tarefa: tarefaParam },
      annotations: { destructiveHint: true },
    },
    ({ tarefa: ref }) => tentar(() => mudar(ref, (vida, ctx) => cancelarRodada(vida, ctx))),
  );

  servidor.registerTool(
    "anotar",
    {
      title: "Anotar",
      description: "Deixa uma nota no registro da tarefa (ex.: um pedido do usuário para a próxima vez).",
      inputSchema: { tarefa: tarefaParam, texto: z.string() },
    },
    ({ tarefa: ref, texto }) =>
      tentar(() => {
        mudar(ref, (vida, ctx) => anotar(vida, ctx, texto));
        return "Nota registrada.";
      }),
  );

  servidor.registerTool(
    "ver_registro",
    {
      title: "Ver registro",
      description: "Mostra as últimas execuções da tarefa e os eventos mais recentes da conversa.",
      inputSchema: {
        tarefa: tarefaParam,
        quantidade: z.number().int().min(1).max(50).optional().describe("Quantas execuções mostrar (padrão 5)."),
      },
      annotations: { readOnlyHint: true },
    },
    ({ tarefa: ref, quantidade }) =>
      tentar(() => {
        const { tarefa, vida } = ler(ref);
        const momento = agora();
        const rodadas = vida.rodadas.slice(-(quantidade ?? 5)).reverse();
        const eventos = vida.eventos.slice(-15);
        return [
          `# Registro de "${tarefa.nome}"`,
          "",
          "Execuções (mais recentes primeiro):",
          ...(rodadas.length
            ? rodadas.map(
                (r) =>
                  `- #${r.numero} · ${formatarQuando(new Date(r.iniciada_em), momento)} · ${r.gatilho === "agendamento" ? "agendamento" : r.gatilho === "operacao" ? "operação" : "manual"} · ${ESTADO[r.estado]}${r.resumo ? ` · ${r.resumo}` : ""}`,
              )
            : ["- nenhuma ainda"]),
          "",
          "Eventos recentes:",
          ...eventos.map((e) => `- ${formatarQuando(new Date(e.em), momento)} · ${e.tipo} · ${e.texto.split("\n")[0]}`),
        ].join("\n");
      }),
  );

  servidor.registerTool(
    "abrir_hud",
    {
      title: "Abrir o HUD de Criação",
      description: "Devolve o endereço do HUD de Criação (o painel visual), opcionalmente já na conversa de uma tarefa.",
      inputSchema: { tarefa: tarefaParam.optional() },
      annotations: { readOnlyHint: true },
    },
    ({ tarefa: ref }) =>
      tentar(() => {
        if (!op.urlHud) return "O painel não está configurado. Para abrir, abra o app HUD de Criação (ou rode `npm run hub` na pasta do código).";
        if (!ref) return `HUD de Criação: ${op.urlHud}`;
        const { tarefa } = ler(ref);
        return `Conversa de "${tarefa.nome}": ${op.urlHud}/#/tarefa/${encodeURIComponent(tarefa.id)}/conversa (o servidor precisa estar rodando: npm run hub).`;
      }),
  );

  return servidor;
}
