/**
 * D130 (Etapa 55): a página Skills. Uma skill é uma pasta com um SKILL.md: instruções prontas que o
 * Claude Code, o Codex e o Antigravity leem sozinhos. Aqui ficam as de cada IA, na pasta pessoal; pôr
 * uma num projeto é na página do projeto.
 */
import { useCallback, useEffect, useState } from "react";
import { pedir } from "../api";
import { nomeDaIa } from "../ias";
import { Desenho } from "./icones";
import { Grupo, Pagina } from "./Paginas";

export type IaDaSkill = "claude_code" | "codex" | "antigravity";

export interface SkillNaTela {
  nome: string;
  descricao: string;
  pasta: string;
  lugares: string[];
  ias: IaDaSkill[];
  dir?: string;
  do_hub?: boolean;
}

export interface EstadoSkills {
  globais: SkillNaTela[];
  lugares: { ia: IaDaSkill; pastas: string[] }[];
  projeto?: SkillNaTela[];
}

/** "Claude Code", "Codex e Antigravity", "Claude Code, Codex e Antigravity". */
export function iasEmTexto(ias: readonly IaDaSkill[]): string {
  const nomes = ias.map((ia) => nomeDaIa(ia));
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : (nomes[0] ?? "");
}

/** As skills (e, com `pasta`, as do projeto). Recarrega ao voltar para a janela: elas mudam no disco. */
export function useSkills(pasta?: string): [EstadoSkills | null, (novo?: EstadoSkills) => Promise<void>, string | undefined] {
  const [dados, setDados] = useState<EstadoSkills | null>(null);
  const [erro, setErro] = useState<string | undefined>();
  const carregar = useCallback(
    async (novo?: EstadoSkills) => {
      if (novo) return setDados(novo);
      try {
        setDados(await pedir<EstadoSkills>(`/api/skills${pasta ? `?pasta=${encodeURIComponent(pasta)}` : ""}`));
        setErro(undefined);
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      }
    },
    [pasta],
  );
  useEffect(() => {
    void carregar();
    const conferir = () => void carregar();
    window.addEventListener("focus", conferir);
    return () => window.removeEventListener("focus", conferir);
  }, [carregar]);
  return [dados, carregar, erro];
}

const curta = (texto: string, max = 180) => (texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto);

export function Skills() {
  const [dados, , erro] = useSkills();
  return (
    <Pagina
      titulo="Skills"
      texto="Instruções prontas (pastas com um SKILL.md) que o Claude Code, o Codex e o Antigravity leem sozinhos quando o pedido combina. Para usar uma num projeto, abra o projeto e use Skills › Pôr. As IAs por chave (Gemini, Mistral…) não usam skills."
    >
      {erro ? <p className="erro-texto">{erro}</p> : null}
      {dados
        ? dados.lugares.map(({ ia, pastas }) => {
            const delas = dados.globais.filter((s) => s.ias.includes(ia));
            return (
              <Grupo key={ia} nome={delas.length ? `${nomeDaIa(ia)} (${delas.length})` : nomeDaIa(ia)}>
                {delas.length ? (
                  delas.map((s) => {
                    const outras = s.ias.filter((x) => x !== ia);
                    return (
                      <li key={s.pasta}>
                        <div className="linha-lista" title={s.pasta}>
                          <Desenho nome="skills" tam={20} />
                          <div className="linha-nome">
                            {s.nome}
                            <div className="linha-sub">
                              {curta(s.descricao) || "sem descrição"}
                              {outras.length ? <span className="fraco"> Também no {iasEmTexto(outras)}.</span> : null}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })
                ) : (
                  <li className="vazio">
                    Nenhuma skill. {nomeDaIa(ia)} procura em {pastas.join(", ")}, uma pasta por skill.
                  </li>
                )}
              </Grupo>
            );
          })
        : null}
    </Pagina>
  );
}
