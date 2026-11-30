/**
 * Ferramentas (etapa 3, arquitetura §8 e §14): o que os agentes podem fazer no computador e
 * em quais pastas. As pastas ficam no hub (são deste computador); o motor de permissões do
 * hub decide cada uso: permite, pergunta ou nega.
 */
import { FERRAMENTAS, FERRAMENTAS_PREVISTAS, type Ferramenta } from "@hubagentes/nucleo";
import { ArrowUpRight, FolderOpen, FolderPlus, ShieldCheck, Trash } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { cargos } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { useMotores } from "../motores/conexoes";
import { Integracoes } from "./Integracoes";
import { Personagem } from "./Personagem";
import { corDoCargo, cx } from "./util";

interface Pasta {
  caminho: string;
  curto: string;
  escrita: boolean;
  codigo?: boolean;
  desde: string;
}

async function pedirAoHub(caminho: string, corpo?: unknown): Promise<Pasta[]> {
  const resposta = await fetch(`/api/permissoes${caminho}`, {
    method: corpo === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  });
  const dados = (await resposta.json().catch(() => ({}))) as { pastas?: Pasta[]; erro?: string };
  if (!resposta.ok) {
    throw new Error(resposta.status === 404 && !dados.erro ? "Este hub é de uma versão anterior: reinicie o hub." : (dados.erro ?? "O hub recusou."));
  }
  return dados.pastas ?? [];
}

/** Quem da equipe pode usar a ferramenta (pelo que o cargo declara). */
function QuemUsa({ id }: { id: string }) {
  const quem = cargos.filter((c) => c.ferramentas.includes(id));
  if (!quem.length) return <span className="dica">ninguém ainda</span>;
  return (
    <span className="quem-usa">
      {quem.map((c) => (
        <span key={c.id} className="quem-usa-item" style={corDoCargo(c.id)} title={`${c.personagem.nome}, ${c.nome}`}>
          <Personagem cargo={c.id} tamanho={16} /> {c.personagem.nome}
        </span>
      ))}
    </span>
  );
}

function Pastas() {
  const [pastas, setPastas] = useState<Pasta[] | null>(null);
  const [caminho, setCaminho] = useState("");
  const [escrita, setEscrita] = useState(true);
  const [codigo, setCodigo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    pedirAoHub("")
      .then(setPastas)
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "O hub não respondeu."));
  }, []);

  async function mudar(acao: Promise<Pasta[]>) {
    setOcupado(true);
    setErro(null);
    try {
      setPastas(await acao);
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu certo.");
      return false;
    } finally {
      setOcupado(false);
    }
  }

  async function autorizar(e: FormEvent) {
    e.preventDefault();
    if (!caminho.trim()) return;
    if (await mudar(pedirAoHub("/pastas", { caminho, escrita, codigo }))) setCaminho("");
  }

  return (
    <details className="cartao ferramentas-pastas recolhivel" aria-label="Pastas autorizadas">
      <summary className="cartao-topo">
        <h2>Pastas que a equipe pode usar</h2>
        {pastas?.length ? <span className="pilula">{pastas.length}</span> : <span className="pilula pilula-aviso">nenhuma</span>}
      </summary>
      <p className="dica">
        Dentro delas, os agentes leem e criam arquivos sem perguntar. Fora delas, ou para substituir um arquivo que já existe,
        eles pedem a sua permissão na conversa.
      </p>
      {pastas === null && !erro ? (
        <p className="dica">Carregando…</p>
      ) : pastas?.length ? (
        <ul className="lista-pastas">
          {pastas.map((p) => (
            <li key={p.caminho}>
              <FolderOpen size={16} />
              <code title={p.caminho}>{p.curto}</code>
              <span className={cx("pilula", p.escrita ? "pilula-ok" : undefined)}>
                {p.codigo ? "projeto de código" : p.escrita ? "ler e salvar" : "só ler"}
              </span>
              <button
                type="button"
                className="botao botao-fantasma botao-p"
                disabled={ocupado}
                onClick={() => void mudar(pedirAoHub("/remover", { caminho: p.caminho }))}
                aria-label={`Remover ${p.curto}`}
              >
                <Trash size={14} /> Remover
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dica dica-aviso">Nenhuma pasta ainda: cada leitura ou gravação vai pedir a sua permissão.</p>
      )}
      <form className="nova-pasta" onSubmit={autorizar}>
        <input
          value={caminho}
          onChange={(e) => setCaminho(e.target.value)}
          placeholder="~/Documentos/Trabalho"
          aria-label="Caminho da pasta"
          spellCheck={false}
        />
        <label className="motor-lembrar">
          <input type="checkbox" checked={escrita} onChange={(e) => setEscrita(e.target.checked)} />
          Pode salvar arquivos aqui
        </label>
        <label className="motor-lembrar" title="O Patch edita e roda comandos de teste sem perguntar; commits sempre pedem aprovação.">
          <input type="checkbox" checked={codigo} onChange={(e) => setCodigo(e.target.checked)} />
          É um projeto de código
        </label>
        <button type="submit" className="botao botao-primario" disabled={ocupado || !caminho.trim()}>
          <FolderPlus size={14} /> Autorizar pasta
        </button>
      </form>
      {erro && <p className="dica dica-aviso">{erro}</p>}
    </details>
  );
}

/**
 * Busca na web (D41): funciona sem conta, pelo DuckDuckGo, daqui do computador. A Tavily é um
 * extra opcional (buscas mais estáveis para quem busca muito), com a chave no cofre do sistema.
 * "Fazer uma busca de teste" mostra que funciona e por onde foi, antes de a equipe precisar.
 */
function BuscaNaWeb() {
  const [conectada, setConectada] = useState<boolean | null>(null);
  const [chave, setChave] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [consulta, setConsulta] = useState("");
  const [teste, setTeste] = useState<{ consulta: string; fonte: string; resultados: { titulo: string; url: string }[]; aviso?: string } | null>(null);
  const [testando, setTestando] = useState(false);

  async function chamar(caminho: string, corpo?: unknown) {
    setOcupado(true);
    setErro(null);
    try {
      const r = await fetch(`/api/busca${caminho}`, {
        method: corpo === undefined ? "GET" : "POST",
        headers: { "Content-Type": "application/json" },
        ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
      });
      const dados = (await r.json().catch(() => ({}))) as { conectada?: boolean; erro?: string };
      if (!r.ok) throw new Error(r.status === 404 && !dados.erro ? "Este hub é de uma versão anterior: reinicie o hub." : (dados.erro ?? "O hub recusou."));
      setConectada(!!dados.conectada);
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu certo.");
      return false;
    } finally {
      setOcupado(false);
    }
  }

  async function testar() {
    setTestando(true);
    setErro(null);
    setTeste(null);
    try {
      const r = await fetch("/api/busca/testar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ consulta }) });
      const dados = (await r.json().catch(() => ({}))) as NonNullable<typeof teste> & { erro?: string };
      if (!r.ok) throw new Error(r.status === 404 && !dados.erro ? "Este hub é de uma versão anterior: reinicie o hub." : (dados.erro ?? "A busca não deu certo."));
      setTeste(dados);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "A busca não deu certo.");
    } finally {
      setTestando(false);
    }
  }

  useEffect(() => {
    void chamar("");
  }, []);

  return (
    <details className="cartao ferramentas-pastas recolhivel" aria-label="Busca na web">
      <summary className="cartao-topo">
        <h2>Busca na web</h2>
        {conectada !== null && <span className="pilula pilula-ok">{conectada ? "Funcionando · Tavily" : "Funcionando · sem conta"}</span>}
      </summary>
      {conectada ? (
        <p className="dica">
          A equipe busca pela Tavily. Se ela falhar ou as buscas grátis acabarem, o hub busca pelo DuckDuckGo, sem você fazer nada.
          Só o texto da busca sai do computador.
        </p>
      ) : (
        <p className="dica">
          A equipe já busca na web, sem conta e sem chave: o hub pesquisa no DuckDuckGo daqui do seu computador, como você faria no
          navegador. Só o texto da busca sai do computador, nunca os seus arquivos. Ler uma página também não precisa de nada.
        </p>
      )}

      <form
        className="nova-pasta"
        onSubmit={(e) => {
          e.preventDefault();
          void testar();
        }}
      >
        <input enterKeyHint="search" placeholder="previsão do tempo hoje" value={consulta} onChange={(e) => setConsulta(e.target.value)} aria-label="Texto da busca de teste" />
        <button type="submit" className="botao" disabled={testando}>
          {testando ? "Buscando…" : "Fazer uma busca de teste"}
        </button>
      </form>
      {teste && (
        <div className="busca-teste" role="status">
          <p className="dica">
            {teste.resultados.length
              ? `Funcionou: ${teste.resultados.length === 1 ? "1 resultado" : `${teste.resultados.length} primeiros resultados`} para "${teste.consulta}", pelo ${teste.fonte}.`
              : `A busca pelo ${teste.fonte} funcionou, mas não achou nada para "${teste.consulta}". Tente outras palavras.`}
            {teste.aviso ? ` (${teste.aviso}.)` : ""}
          </p>
          {teste.resultados.length > 0 && (
            <ul className="busca-teste-lista">
              {teste.resultados.map((r) => (
                <li key={r.url}>
                  <a className="link" href={r.url} target="_blank" rel="noreferrer">
                    {r.titulo} <ArrowUpRight size={12} aria-hidden="true" />
                  </a>
                  <small>{r.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70)}</small>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {conectada ? (
        <div className="linha-botoes">
          <button type="button" className="botao botao-perigo" disabled={ocupado} onClick={() => void chamar("/desconectar", {})}>
            Desconectar a Tavily
          </button>
        </div>
      ) : (
        conectada === false && (
          <details className="busca-extra">
            <summary>Buscas mais estáveis (opcional)</summary>
            <p className="dica">
              Se a equipe busca muito, o DuckDuckGo às vezes pede uma pausa de alguns minutos. A Tavily é um serviço de busca feito para
              agentes: 1.000 buscas grátis por mês, sem cartão, mas pede uma conta. Não é preciso para a equipe funcionar.
            </p>
            <ol className="ia-passos">
              <li>Abra a Tavily e crie a conta (Google, GitHub ou e-mail).</li>
              <li>No painel, copie a API key (começa com tvly-).</li>
              <li>Cole aqui e conecte: o hub faz uma busca de teste.</li>
            </ol>
            <a className="botao ia-abrir" href="https://app.tavily.com" target="_blank" rel="noreferrer">
              Abrir a Tavily <ArrowUpRight size={14} />
            </a>
            <form
              className="nova-pasta"
              onSubmit={(e) => {
                e.preventDefault();
                void chamar("/conectar", { chave }).then((ok) => ok && setChave(""));
              }}
            >
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="Cole a chave (tvly-…)"
                value={chave}
                onChange={(e) => setChave(e.target.value)}
                aria-label="Chave da Tavily"
              />
              <button type="submit" className="botao botao-primario" disabled={ocupado || !chave.trim()}>
                {ocupado ? "Testando…" : "Conectar e testar"}
              </button>
            </form>
          </details>
        )
      )}
      {erro && <p className="dica dica-aviso">{erro}</p>}
    </details>
  );
}

/** Pedidos de permissão esperando você (o menu mostra o número): cada um leva à conversa. */
function PedidosPendentes() {
  const pedidos = useMotores((s) => s.pedidos);
  const tarefas = useLoja((s) => s.tarefas);
  const lista = Object.entries(pedidos);
  if (!lista.length) return null;
  return (
    <section className="pedidos-pendentes" aria-label="Pedidos de permissão">
      <h2 className="secao-titulo">Esperando a sua permissão</h2>
      <ul className="lista-linhas">
        {lista.map(([chave, p]) => {
          const tarefaId = p.tarefaId ?? chave.slice(0, chave.lastIndexOf("::"));
          return (
          <li key={p.id} onClick={() => useLoja.getState().navegar({ pagina: "tarefa", id: tarefaId, aba: "conversa" })}>
            <span className="lista-linhas-nome">
              <strong>
                {p.agente}: {p.caminho}
              </strong>
              <small>{tarefas.find((t) => t.id === tarefaId)?.nome ?? tarefaId}</small>
            </span>
            <button type="button" className="botao botao-p">
              Responder na conversa
            </button>
          </li>
          );
        })}
      </ul>
    </section>
  );
}

export function PaginaFerramentas() {
  const modo = useMotores((s) => s.modo);
  const prontas = Object.values(FERRAMENTAS) as Ferramenta[];

  return (
    <div className="pagina pagina-ferramentas">
      <header className="pagina-topo">
        <div>
          <h1>Ferramentas</h1>
          <p className="dica">O que a equipe pode usar neste computador. Quem confere e executa é o hub; o que é sensível pede a sua permissão.</p>
        </div>
      </header>

      {modo === "hub" ? (
        <>
          <PedidosPendentes />
          <Pastas />
          <BuscaNaWeb />
          <Integracoes />
        </>
      ) : (
        <p className="cartao dica dica-aviso">
          As ferramentas rodam no hub. No terminal: <code>npm run hub</code>, e abra o painel em http://localhost:4321.
        </p>
      )}

      <details className="cartao regras-permissao recolhivel" aria-label="Regras">
        <summary className="cartao-topo">
          <h2>
            <ShieldCheck size={16} /> As regras de permissão
          </h2>
        </summary>
        <ul>
          <li>
            <strong>Sem perguntar:</strong> ler, olhar e criar arquivos dentro das pastas autorizadas.
          </li>
          <li>
            <strong>Pergunta antes:</strong> substituir um arquivo que já existe, qualquer coisa fora das pastas, arquivos
            <code>.env</code>.
          </li>
          <li>
            <strong>Nunca:</strong> senhas e chaves (.ssh, .gnupg, .aws...), o cofre e os dados do próprio hub, arquivos do
            sistema. Nem com a sua permissão.
          </li>
        </ul>
      </details>

      <details className="cartao recolhivel" aria-label="O que cada ferramenta faz">
        <summary className="cartao-topo">
          <h2>O que cada ferramenta faz</h2>
          <span className="pilula">{prontas.length}</span>
        </summary>
      <h2 className="secao-titulo">Prontas</h2>
      <div className="grade-ferramentas">
        {prontas.map((f) => (
          <section key={f.id} className="cartao ferramenta-cartao" aria-label={f.nome}>
            <header>
              <strong>{f.nome}</strong>
              <span className={cx("etiqueta-ia", f.acesso === "ler" ? "etiqueta-gratis" : f.acesso === "externo" ? "etiqueta-local" : "etiqueta-dica")}>
                {f.acesso === "ler" ? "lê" : f.acesso === "externo" ? "web" : "salva"}
              </span>
            </header>
            <p>{f.descricao}</p>
            <QuemUsa id={f.id} />
          </section>
        ))}
      </div>

      <h2 className="secao-titulo">Chegam depois</h2>
      <div className="grade-ferramentas">
        {Object.entries(FERRAMENTAS_PREVISTAS).map(([id, f]) => (
          <section key={id} className="cartao ferramenta-cartao ferramenta-prevista" aria-label={f.nome}>
            <header>
              <strong>{f.nome}</strong>
              <span className="etiqueta-ia etiqueta-pago">{f.quando}</span>
            </header>
            <QuemUsa id={id} />
          </section>
        ))}
      </div>
      </details>
    </div>
  );
}
