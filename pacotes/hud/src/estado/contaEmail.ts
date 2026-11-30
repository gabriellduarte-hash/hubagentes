/**
 * A conta de e-mail do hub (etapa 8): está conectada, e qual é. Um lugar só para o resultado,
 * Ferramentas e o primeiro uso saberem quando a pessoa conecta em qualquer um deles (D44).
 * D45: e se o login com o Google está configurado (o cliente OAuth do projeto no Google Cloud).
 */
import { create } from "zustand";

export const useContaEmail = create<{
  conectada: boolean;
  conta: string | null;
  google: boolean;
  googleConfigurado: boolean;
  recarregar: () => Promise<void>;
}>((set) => ({
  conectada: false,
  conta: null,
  google: false,
  googleConfigurado: false,
  async recarregar() {
    try {
      const r = await fetch("/api/email");
      const d = (r.ok ? await r.json() : {}) as { conectada?: boolean; conta?: { usuario?: string; tipo?: string } | null; google?: { configurado?: boolean } };
      set({ conectada: !!d.conectada, conta: d.conta?.usuario ?? null, google: d.conta?.tipo === "google", googleConfigurado: !!d.google?.configurado });
    } catch {
      set({ conectada: false, conta: null, google: false });
    }
  },
}));
