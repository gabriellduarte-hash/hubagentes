/**
 * Etapa 28 (wireframe v0.2, §2): o painel da direita da tarefa. Aberto ou fechado e a aba escolhida
 * valem para todas as tarefas e ficam lembrados. `foco`: a execução que o painel pediu para mostrar
 * na conversa (a conversa rola até ela e limpa o pedido).
 */
import { create } from "zustand";
import { armazenamento } from "./armazenamento";

export type AbaDoPainel = "detalhes" | "plano" | "partes" | "ferramentas" | "arquivos" | "atividade" | "permissoes";

export const ABAS_DO_PAINEL: readonly AbaDoPainel[] = ["detalhes", "plano", "partes", "ferramentas", "arquivos", "atividade", "permissoes"];

/** A mesma chave do botão "Detalhes" de antes: quem já tinha aberto continua com o painel aberto. */
const ABERTO = "hubagentes:conversa-detalhes";
const ABA = "hubagentes:painel-aba";

function abaLembrada(): AbaDoPainel {
  // D82: a aba "agentes" virou "partes".
  const lida = armazenamento.ler(ABA) === "agentes" ? "partes" : armazenamento.ler(ABA);
  return ABAS_DO_PAINEL.includes(lida as AbaDoPainel) ? (lida as AbaDoPainel) : "detalhes";
}

interface EstadoPainel {
  aberto: boolean;
  aba: AbaDoPainel;
  foco: string | null;
  alternar(aberto?: boolean): void;
  /** Abre o painel nesta aba. */
  mostrar(aba: AbaDoPainel): void;
  focar(execucaoId: string | null): void;
}

export const usePainel = create<EstadoPainel>((set, get) => ({
  aberto: armazenamento.ler(ABERTO) === "sim",
  aba: abaLembrada(),
  foco: null,
  alternar(aberto = !get().aberto) {
    armazenamento.gravar(ABERTO, aberto ? "sim" : "nao");
    set({ aberto });
  },
  mostrar(aba) {
    armazenamento.gravar(ABERTO, "sim");
    armazenamento.gravar(ABA, aba);
    set({ aberto: true, aba });
  },
  focar(foco) {
    set({ foco });
  },
}));
