/**
 * D120: os projetos. Um projeto é uma pasta do computador; aqui fica só o que a pessoa põe por cima dela:
 * o nome, as instruções e os arquivos de consulta. Uma pasta usada por uma conversa já aparece como
 * projeto no painel, mesmo sem nada guardado aqui.
 *
 * Os dados ficam nas configurações do banco: "projetos" (a lista, leve) e "contexto:<pasta>" (o texto dos
 * arquivos, lido só na hora de falar com uma IA). O original de cada arquivo fica em anexos, como nas
 * mensagens.
 */
import { mkdirSync } from "node:fs";
import { AnexoDaConversa, type ArquivoDoProjeto, chaveDaPasta, type ContextoDoProjeto, LIMITES_DA_SESSAO, LIMITES_DO_PROJETO, nomeDaPasta, type Projeto } from "@hubagentes/nucleo";
import type { Banco } from "./banco";
import type { Permissoes } from "./permissoes";
import { pastaDeTrabalho, pastaLivreEm } from "./sessoes";

export interface OpcoesProjetos {
  banco: Banco;
  permissoes: Permissoes;
  /** Onde nasce a pasta de um projeto novo. */
  pastaSaidas: string;
  agora?: (() => Date) | undefined;
}

export interface Projetos {
  lista(): Projeto[];
  /** Sem `pasta`, cria uma com o nome do projeto. Uma pasta que já é projeto só ganha o nome. */
  criar(p: { nome: string; pasta?: string | undefined }): Projeto;
  mudar(pasta: string, p: { nome?: string | undefined; instrucoes?: string | undefined }): Projeto;
  /** Arquivos de consulta. O mesmo nome troca o de antes. */
  juntar(pasta: string, arquivos: unknown): Projeto;
  tirar(pasta: string, arquivo: string): Projeto;
  /** Esquece o nome, as instruções e os arquivos de consulta. A pasta e as conversas ficam. */
  esquecer(pasta: string): void;
  /** O que as IAs recebem do projeto desta pasta (undefined: não há nada). */
  contexto(pasta: string): ContextoDoProjeto | undefined;
}

export function criarProjetos(op: OpcoesProjetos): Projetos {
  const agora = () => (op.agora?.() ?? new Date()).toISOString();
  const lista = () => op.banco.config<Projeto[]>("projetos") ?? [];
  const chaveDoContexto = (pasta: string) => `contexto:${chaveDaPasta(pasta)}`;
  const guardados = (pasta: string) => op.banco.config<AnexoDaConversa[]>(chaveDoContexto(pasta)) ?? [];
  const achar = (pasta: string) => lista().find((p) => chaveDaPasta(p.pasta) === chaveDaPasta(pasta));

  /** Muda o projeto da pasta; se ela ainda não tinha nada guardado, passa a ter. */
  function gravar(pasta: string, mudar: (p: Projeto) => Projeto): Projeto {
    const caminho = achar(pasta)?.pasta ?? pastaDeTrabalho(op.permissoes, pasta);
    const em = agora();
    const novo = { ...mudar(achar(caminho) ?? { pasta: caminho, contexto: [], criado_em: em, atualizado_em: em }), atualizado_em: em };
    op.banco.gravarConfig("projetos", [...lista().filter((p) => chaveDaPasta(p.pasta) !== chaveDaPasta(caminho)), novo]);
    return novo;
  }

  /** Sem nome próprio quando ele é igual ao da pasta (ou vazio). */
  const comNome = (p: Projeto, bruto: string): Projeto => {
    const nome = bruto.replace(/\s+/g, " ").trim().slice(0, LIMITES_DO_PROJETO.nome);
    const { nome: _, ...resto } = p;
    return nome && nome !== nomeDaPasta(p.pasta) ? { ...resto, nome } : resto;
  };

  const resumo = (a: AnexoDaConversa): ArquivoDoProjeto => ({ nome: a.nome, ...(a.original ? { tamanho: a.original.tamanho } : {}), ...(a.aviso ? { aviso: a.aviso } : {}) });

  function gravarArquivos(pasta: string, mudar: (atuais: AnexoDaConversa[]) => AnexoDaConversa[]): Projeto {
    return op.banco.emTransacao(() =>
      gravar(pasta, (p) => {
        const novos = mudar(guardados(p.pasta));
        op.banco.gravarConfig(chaveDoContexto(p.pasta), novos.length ? novos : undefined);
        return { ...p, contexto: novos.map(resumo) };
      }),
    );
  }

  return {
    lista,

    criar({ nome, pasta }) {
      if (!nome.trim() && !pasta) throw new Error("Dê um nome ao projeto.");
      let caminho = pasta;
      if (!caminho) {
        const usadas = new Set(op.banco.sessoes(1_000).flatMap((s) => (s.pasta_do_hub ? [s.pasta_do_hub] : [])));
        caminho = pastaLivreEm(op.pastaSaidas, nome.replace(/\s+/g, " ").trim().slice(0, LIMITES_DO_PROJETO.nome), (c) => usadas.has(c));
        mkdirSync(caminho, { recursive: true });
      }
      return gravar(caminho, (p) => (nome.trim() ? comNome(p, nome) : p));
    },

    mudar(pasta, p) {
      const instrucoes = p.instrucoes?.trim();
      if (instrucoes && instrucoes.length > LIMITES_DO_PROJETO.instrucoes) throw new Error(`As instruções passam de ${LIMITES_DO_PROJETO.instrucoes.toLocaleString("pt-BR")} caracteres: ponha o resto num arquivo do Contexto.`);
      return gravar(pasta, (atual) => {
        const nova = p.nome === undefined ? { ...atual } : comNome(atual, p.nome);
        if (instrucoes) nova.instrucoes = instrucoes;
        else if (instrucoes === "") delete nova.instrucoes;
        return nova;
      });
    },

    juntar(pasta, bruto) {
      const lidos = AnexoDaConversa.array().min(1).safeParse(bruto);
      if (!lidos.success) throw new Error("Escolha os arquivos de novo: não deu para ler o que chegou.");
      // Só entra no pedido o que cabe: o resto do texto não precisa ficar guardado.
      const novos = lidos.data.map((a) => ({ ...a, texto: a.texto.slice(0, LIMITES_DA_SESSAO.arquivos) }));
      return gravarArquivos(pasta, (atuais) => {
        const nomes = new Set(novos.map((a) => a.nome));
        const todos = [...atuais.filter((a) => !nomes.has(a.nome)), ...novos];
        if (todos.length > LIMITES_DO_PROJETO.arquivos) throw new Error(`O contexto aceita até ${LIMITES_DO_PROJETO.arquivos} arquivos. Os da pasta do projeto a IA já lê, sem precisar adicionar.`);
        return todos;
      });
    },

    tirar: (pasta, arquivo) => gravarArquivos(pasta, (atuais) => atuais.filter((a) => a.nome !== arquivo)),

    esquecer(pasta) {
      op.banco.emTransacao(() => {
        op.banco.gravarConfig(chaveDoContexto(pasta), undefined);
        op.banco.gravarConfig("projetos", lista().filter((p) => chaveDaPasta(p.pasta) !== chaveDaPasta(pasta)));
      });
    },

    contexto(pasta) {
      const p = achar(pasta);
      if (!p || (!p.instrucoes && !p.contexto.length)) return undefined;
      return { nome: p.nome ?? nomeDaPasta(p.pasta), ...(p.instrucoes ? { instrucoes: p.instrucoes } : {}), arquivos: p.contexto.length ? guardados(p.pasta) : [] };
    },
  };
}
