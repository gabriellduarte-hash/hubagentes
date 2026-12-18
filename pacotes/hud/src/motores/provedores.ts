/**
 * O adaptador das IAs mora no núcleo (D25), para o painel e o hub usarem o mesmo código.
 * Este arquivo só repassa, para os imports do painel continuarem curtos.
 */
import { nomeCurto as _nomeCurto, PROVEDORES as _PROVEDORES, type Provedor as _Provedor } from "@hubagentes/nucleo";

export {
  type Ajuda,
  detectarProvedor,
  ErroMotor,
  listarModelos,
  type ModeloIa,
  nomeCurto,
  ORDEM_PROVEDORES,
  type Provedor,
  PROVEDORES,
  type TipoErroMotor,
  usoOpenRouter,
  viaDoMotor,
} from "@hubagentes/nucleo";

/** "OpenRouter · openrouter/free"; o Codex não tem modelo a escolher: "ChatGPT (seu plano)". */
/**
 * A IA conversa pelo formato de chat (serve para o roteiro e o plano)? O Codex e o Claude Code
 * fazem etapas inteiras pelo laço deles: o roteiro fica o simples (D39).
 */
export const conversaPorChat = (provedor: _Provedor) => !["codex", "app", "antigravity", "acp"].includes(_PROVEDORES[provedor].conecta);

export function rotuloDoMotor(provedor: _Provedor, modelo: string): string {
  if (provedor === "codex" && modelo === "padrão") return "ChatGPT (seu plano)";
  if (provedor === "claude_code" && modelo === "padrão") return "Claude Code (seu plano)";
  return `${_nomeCurto(provedor)} · ${modelo}`;
}
