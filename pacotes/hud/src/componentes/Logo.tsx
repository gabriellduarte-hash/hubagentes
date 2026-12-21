/**
 * D117: as marcas das IAs e das ferramentas, na versão colorida de cada uma (src/logos/LEIAME.md diz
 * de onde vêm). As que são pretas de origem (Ollama, OpenAI, Grok, GitHub, Notion, MCP) usam a cor do
 * texto, para aparecer nos dois temas. O Automático é o símbolo do app.
 */
import type { Provedor } from "@hubagentes/nucleo";
import antigravity from "../logos/antigravity.svg";
import claude from "../logos/claude.svg";
import codex from "../logos/codex.svg";
import gemini from "../logos/gemini.svg";
import github from "../logos/github.svg";
import gmail from "../logos/gmail.svg";
import google from "../logos/google.svg";
import grok from "../logos/grok.svg";
import groq from "../logos/groq.svg";
import mcp from "../logos/mcp.svg";
import mistral from "../logos/mistral.svg";
import n8n from "../logos/n8n.svg";
import notion from "../logos/notion.svg";
import ollama from "../logos/ollama.svg";
import openai from "../logos/openai.svg";
import openrouter from "../logos/openrouter.svg";
import slack from "../logos/slack.svg";
import { Desenho, Simbolo } from "./icones";

export type NomeDoLogo = Provedor | "auto" | "gmail" | "google" | "notion" | "slack" | "mcp" | "n8n" | "email" | "busca";

const COLORIDOS: Partial<Record<NomeDoLogo, string>> = { codex, claude_code: claude, claude, antigravity, gemini, openrouter, groq, mistral, google, gmail, slack, n8n };
const PRETOS: Partial<Record<NomeDoLogo, string>> = { ollama, openai, github, notion, mcp, grok };

export function Logo(props: { nome: NomeDoLogo; tam?: number }) {
  const tam = props.tam ?? 16;
  const lado = { width: tam, height: tam };
  if (props.nome === "auto") return <Simbolo tam={tam} />;
  const cor = COLORIDOS[props.nome];
  if (cor) return <img className={`logo logo-${props.nome}`} src={cor} alt="" {...lado} />;
  const preto = PRETOS[props.nome];
  if (preto) return <span className="logo logo-preto" aria-hidden="true" style={{ ...lado, maskImage: `url("${preto}")` }} />;
  return <Desenho nome={props.nome === "email" ? "email" : props.nome === "busca" ? "busca" : "comando"} tam={tam} />;
}
