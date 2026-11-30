/**
 * localStorage com cinto de segurança: em janela anônima, com dados bloqueados ou em
 * alguns navegadores embutidos, ler ou gravar pode lançar erro. Aqui isso vira "sem dados".
 */
export const armazenamento = {
  ler(chave: string): string | null {
    try {
      return localStorage.getItem(chave);
    } catch {
      return null;
    }
  },
  gravar(chave: string, valor: string): void {
    try {
      localStorage.setItem(chave, valor);
    } catch {
      /* sem espaço ou sem permissão: o HUD segue funcionando, só não lembra */
    }
  },
  apagar(chave: string): void {
    try {
      localStorage.removeItem(chave);
    } catch {
      /* idem */
    }
  },
};
