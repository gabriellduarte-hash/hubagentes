/**
 * A conta de e-mail do hub (etapa 8): está conectada, e qual é. Um lugar só para o resultado,
 * Ferramentas e o primeiro uso saberem quando a pessoa conecta em qualquer um deles (D44).
 */
import { create } from "zustand";

export const useContaEmail = create<{ conectada: boolean; conta: string | null; recarregar: () => Promise<void> }>((set) => ({
  conectada: false,
  conta: null,
  async recarregar() {
    try {
      const r = await fetch("/api/email");
      const d = (r.ok ? await r.json() : {}) as { conectada?: boolean; conta?: { usuario?: string } | null };
      set({ conectada: !!d.conectada, conta: d.conta?.usuario ?? null });
    } catch {
      set({ conectada: false, conta: null });
    }
  },
}));
