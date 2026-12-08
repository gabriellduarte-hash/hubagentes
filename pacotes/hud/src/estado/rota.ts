/**
 * Rotas no endereço (#/tarefa/abc/conversa). Assim o botão "voltar" do navegador funciona
 * e dá para recarregar a página sem perder onde se estava. Não precisa de biblioteca.
 */
import type { Aba, Rota } from "./tipos";

const ABAS: readonly Aba[] = ["conversa", "fluxo", "agenda", "registro"];

export function rotaDoEndereco(hash: string): Rota {
  const partes = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const [pagina, id, aba] = partes;
  if (pagina === "tarefa" && id) {
    return { pagina: "tarefa", id, aba: ABAS.includes(aba as Aba) ? (aba as Aba) : "conversa" };
  }
  if (pagina === "equipe") return { pagina: "equipe" };
  if (pagina === "caderno") return { pagina: "caderno" };
  if (pagina === "motores") return { pagina: "motores" };
  if (pagina === "ferramentas") return { pagina: "ferramentas" };
  if (pagina === "desempenho") return { pagina: "desempenho" };
  if (pagina === "projetos") return { pagina: "projetos" };
  if (pagina === "operacoes") return { pagina: "operacoes" };
  if (pagina === "conexoes") return { pagina: "conexoes" };
  if (pagina === "agenda") return { pagina: "agenda" };
  if (pagina === "extensoes") return { pagina: "extensoes" };
  if (pagina === "projeto" && id) return { pagina: "projeto", id };
  if (pagina === "agente" && id) return { pagina: "agente", id };
  return { pagina: "inicio" };
}

export function enderecoDaRota(rota: Rota): string {
  switch (rota.pagina) {
    case "inicio":
      return "#/";
    case "tarefa":
      return `#/tarefa/${encodeURIComponent(rota.id)}/${rota.aba}`;
    case "projeto":
      return `#/projeto/${encodeURIComponent(rota.id)}`;
    case "agente":
      return `#/agente/${encodeURIComponent(rota.id)}`;
    default:
      return `#/${rota.pagina}`;
  }
}
