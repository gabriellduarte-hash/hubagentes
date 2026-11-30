/**
 * Arquivos das saídas no computador do usuário. Toda execução concluída (pela IA via MCP
 * ou pelo painel) ganha uma pasta com os arquivos de cada saída: planilha (.xlsx, .csv),
 * documento (.docx, .md), e-mails (.eml) ou texto (.txt).
 *
 * Os caminhos ficam no evento "concluida" (dados.arquivos), então nada é salvo duas vezes.
 * Saída com "enviar por e-mail para" também ganha um rascunho .eml com o arquivo anexado.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { arquivosDaSaida, emailDaSaida, nomeDeArquivo, type SaidaFinal, type Tarefa, type Vida } from "@hubagentes/nucleo";
import type { Armazem } from "./armazem";

/**
 * Pasta dos resultados: visível para quem não é técnico (~/Documentos/hubagentes),
 * ou HUBAGENTES_SAIDAS, ou dentro da pasta de dados se não houver Documentos.
 */
export function pastaDeSaidasPadrao(pastaDados: string): string {
  if (process.env.HUBAGENTES_SAIDAS) return process.env.HUBAGENTES_SAIDAS;
  for (const nome of ["Documentos", "Documents"]) {
    const pasta = join(homedir(), nome);
    if (existsSync(pasta)) return join(pasta, "hubagentes");
  }
  return join(pastaDados, "saidas");
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/** Salva os arquivos das execuções concluídas que ainda não têm arquivos. */
export function salvarConclusoes(vida: Vida, tarefa: Pick<Tarefa, "nome">, pasta: string): Vida {
  let mudou = false;
  const eventos = vida.eventos.map((ev) => {
    if (ev.tipo !== "concluida" || ev.dados?.arquivos || ev.dados?.arquivos_erro) return ev;
    mudou = true;
    try {
      const numero = vida.rodadas.find((r) => r.id === ev.execucao_id)?.numero;
      const q = new Date(ev.em);
      const carimbo = `${q.getFullYear()}-${doisDigitos(q.getMonth() + 1)}-${doisDigitos(q.getDate())} ${doisDigitos(q.getHours())}h${doisDigitos(q.getMinutes())}`;
      const destino = join(pasta, nomeDeArquivo(tarefa.nome), `${carimbo} - execução ${numero ?? ""}`.trim());
      mkdirSync(destino, { recursive: true });
      const caminhos: string[] = [];
      for (const saida of (ev.dados?.saidas ?? []) as SaidaFinal[]) {
        // Com destinatário, vai junto um rascunho de e-mail com o arquivo anexado (D19).
        const pedido = vida.eventos.filter((e) => e.tipo === "entrada" && e.execucao_id === ev.execucao_id).map((e) => e.texto).join("\n\n");
        const email = saida.enviar_para ? emailDaSaida(saida, tarefa.nome, undefined, pedido) : undefined;
        for (const arquivo of [...arquivosDaSaida(saida), ...(email ? [email.arquivo] : [])]) {
          const caminho = join(destino, arquivo.nome);
          writeFileSync(caminho, arquivo.dados);
          caminhos.push(caminho);
        }
      }
      return { ...ev, dados: { ...ev.dados, arquivos: caminhos } };
    } catch (erro) {
      // Marca para não tentar de novo a cada mudança; a pessoa ainda baixa pelo painel.
      return { ...ev, dados: { ...ev.dados, arquivos_erro: erro instanceof Error ? erro.message : String(erro) } };
    }
  });
  return mudou ? { ...vida, eventos } : vida;
}

/** Passa por todas as tarefas e salva o que faltar. Devolve quantas execuções ganharam arquivos. */
export function salvarArquivosPendentes(armazem: Armazem, pasta: string): number {
  return armazem.transacao((r) => {
    const vidas: Record<string, Vida> = {};
    let salvas = 0;
    for (const [id, vida] of Object.entries(r.vidas)) {
      const tarefa = r.espaco.tarefas.find((t) => t.id === id);
      if (!tarefa) continue;
      const nova = salvarConclusoes(vida, tarefa, pasta);
      if (nova !== vida) {
        vidas[id] = nova;
        salvas += nova.eventos.filter((e, i) => e !== vida.eventos[i]).length;
      }
    }
    return { vidas, resultado: salvas };
  });
}
