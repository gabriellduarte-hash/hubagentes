import { FileUp, Plus, X } from "lucide-react";
import { type ChangeEvent, useRef } from "react";
import { useLoja } from "../estado/loja";
import { Campo, Cartao, ListaRegras, ListaTextos } from "./campos";

const LIMITE_AVISO = 20_000; // caracteres; documentos grandes vão em toda instrução

export function InspetorCaderno() {
  const caderno = useLoja((s) => s.caderno);
  const atualizar = useLoja((s) => s.atualizarCaderno);
  const avisar = useLoja((s) => s.avisar);
  const arquivo = useRef<HTMLInputElement>(null);

  async function carregarArquivos(e: ChangeEvent<HTMLInputElement>) {
    const escolhidos = [...(e.target.files ?? [])];
    e.target.value = "";
    const novos = await Promise.all(
      escolhidos.map(async (f) => ({ titulo: f.name.replace(/\.[^.]+$/, ""), conteudo: (await f.text()).trim() })),
    );
    const validos = novos.filter((d) => d.conteudo);
    if (validos.length) atualizar({ documentos: [...caderno.documentos, ...validos] });
    if (validos.length < novos.length) avisar("Algum arquivo estava vazio e foi ignorado.", "erro");
  }

  const trocarDoc = (i: number, mudanca: Partial<(typeof caderno.documentos)[number]>) =>
    atualizar({ documentos: caderno.documentos.map((d, j) => (j === i ? { ...d, ...mudanca } : d)) });
  const trocarTermo = (i: number, mudanca: Partial<(typeof caderno.glossario)[number]>) =>
    atualizar({ glossario: caderno.glossario.map((g, j) => (j === i ? { ...g, ...mudanca } : g)) });

  return (
    <>
      <p className="dica destaque-dica">Tudo aqui vale para todas as tarefas e todas as IAs.</p>

      <Cartao titulo="Empresa">
        <Campo rotulo="Nome da empresa" obrigatoria>
          {(id) => <input id={id} value={caderno.empresa} onChange={(e) => atualizar({ empresa: e.target.value })} />}
        </Campo>
        <Campo rotulo="Sobre a empresa" dica="O que ela faz, para quem vende, onde fica.">
          {(id) => (
            <textarea id={id} rows={3} value={caderno.sobre} onChange={(e) => atualizar({ sobre: e.target.value })} />
          )}
        </Campo>
      </Cartao>

      <Cartao titulo="Pontos-chave" extra={<span className="pilula">{caderno.pontos_chave.length}</span>}>
        <p className="dica">Fatos que toda IA precisa saber: preços, prazos, horários, políticas.</p>
        <ListaTextos
          itens={caderno.pontos_chave}
          aoMudar={(pontos_chave) => atualizar({ pontos_chave })}
          marcador="Ex.: entrega em até 2 dias úteis"
          rotuloAdicionar="Adicionar ponto-chave"
        />
      </Cartao>

      <Cartao titulo="Regras da empresa" extra={<span className="pilula">{caderno.regras.length}</span>}>
        <p className="dica">"Regra" orienta o trabalho. "Nunca" vira limite: nenhum pedido derruba.</p>
        <ListaRegras regras={caderno.regras} aoMudar={(regras) => atualizar({ regras })} />
      </Cartao>

      <Cartao titulo="Glossário" extra={<span className="pilula">{caderno.glossario.length}</span>}>
        <p className="dica">Termos que a empresa usa e que uma IA pode não conhecer.</p>
        <div className="lista-editavel">
          {caderno.glossario.map((g, i) => (
            <div className="linha-editavel linha-par" key={i}>
              <input value={g.termo} placeholder="Termo" onChange={(e) => trocarTermo(i, { termo: e.target.value })} />
              <input
                value={g.significado}
                placeholder="O que significa"
                onChange={(e) => trocarTermo(i, { significado: e.target.value })}
              />
              <button
                type="button"
                className="botao botao-icone botao-fantasma"
                aria-label="Remover termo"
                onClick={() => atualizar({ glossario: caderno.glossario.filter((_, j) => j !== i) })}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="botao botao-fantasma adicionar"
            onClick={() => atualizar({ glossario: [...caderno.glossario, { termo: "", significado: "" }] })}
          >
            <Plus size={14} /> Adicionar termo
          </button>
        </div>
      </Cartao>

      <Cartao titulo="Documentos de referência" extra={<span className="pilula">{caderno.documentos.length}</span>}>
        <p className="dica">Tabela de preços, políticas, roteiros. PDF e Word entram numa próxima fase; por enquanto, texto.</p>
        {caderno.documentos.map((d, i) => (
          <div className="documento" key={i}>
            <div className="linha-editavel">
              <input value={d.titulo} placeholder="Título" onChange={(e) => trocarDoc(i, { titulo: e.target.value })} />
              <button
                type="button"
                className="botao botao-icone botao-fantasma"
                aria-label="Remover documento"
                onClick={() => atualizar({ documentos: caderno.documentos.filter((_, j) => j !== i) })}
              >
                <X size={14} />
              </button>
            </div>
            <textarea
              rows={4}
              value={d.conteudo}
              placeholder="Cole o texto do documento"
              onChange={(e) => trocarDoc(i, { conteudo: e.target.value })}
            />
            <small className={d.conteudo.length > LIMITE_AVISO ? "dica dica-aviso" : "dica"}>
              {d.conteudo.length.toLocaleString("pt-BR")} caracteres
              {d.conteudo.length > LIMITE_AVISO && " · grande: ele vai junto em toda instrução"}
            </small>
          </div>
        ))}
        <div className="linha-botoes">
          <button
            type="button"
            className="botao botao-fantasma"
            onClick={() => atualizar({ documentos: [...caderno.documentos, { titulo: "", conteudo: "" }] })}
          >
            <Plus size={14} /> Colar texto
          </button>
          <button type="button" className="botao botao-fantasma" onClick={() => arquivo.current?.click()}>
            <FileUp size={14} /> Carregar .txt ou .md
          </button>
        </div>
        <input
          ref={arquivo}
          type="file"
          accept=".txt,.md,text/plain,text/markdown"
          multiple
          hidden
          onChange={carregarArquivos}
        />
      </Cartao>
    </>
  );
}
