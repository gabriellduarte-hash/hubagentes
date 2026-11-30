/**
 * O passo do Ollama na conversa de conexão (D35). O hub descobre o que já existe e o painel
 * leva a pessoa de onde ela está até um modelo funcionando, sem precisar do terminal para
 * escolher e baixar o modelo:
 *
 * 1. não instalado: como instalar (Linux: o comando; Windows e Mac: o download), e confere
 *    sozinho a cada poucos segundos;
 * 2. instalado e desligado: como ligar, e confere sozinho;
 * 3. ligado: os modelos baixados (os que usam ferramentas primeiro), a sugestão para a memória
 *    deste computador e "Baixar" com barra de progresso; terminou, conecta e testa sozinho.
 */
import { ArrowUpRight, Check, Download, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { downloadOllama, type EstadoOllama, type ProgressoOllama } from "../motores/conexoes";
import { cx } from "./util";
import { Comando } from "./Comando";

const gb = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB`;
const pct = (p: ProgressoOllama) => (p.total ? Math.min(100, Math.round((100 * p.feito) / p.total)) : 0);

/** O status do Ollama em português. */
function fase(p: ProgressoOllama): string {
  if (p.status === "success") return "Pronto";
  if (p.status.startsWith("pulling manifest") || p.status === "começando") return "Começando…";
  if (p.status.startsWith("pulling") || p.status.startsWith("downloading")) return "Baixando";
  if (p.status.includes("verifying")) return "Conferindo o arquivo…";
  if (p.status.includes("writing")) return "Guardando…";
  return p.status;
}

export function PassoOllama(props: {
  hub: boolean;
  ollama: EstadoOllama | undefined;
  procurando: boolean;
  procurar: () => Promise<void>;
  conectar: (modelo: string) => void;
}) {
  const { ollama } = props;
  const [escolhido, setEscolhido] = useState("");
  const [progresso, setProgresso] = useState<ProgressoOllama | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const conectarDepois = useRef<string | null>(null);

  // A escolha padrão: o recomendado, se já baixado; senão, o primeiro que usa ferramentas.
  const modelos = ollama?.modelos ?? [];
  // "qwen3:latest" com o tamanho do qwen3:8b é o mesmo modelo: a sugestão já está baixada.
  const familia = (id: string) => id.split(":")[0];
  const recomendadoBaixado = modelos.find(
    (m) =>
      m.id === ollama?.recomendado.id ||
      (!!ollama && familia(m.id) === familia(ollama.recomendado.id) && Math.abs(m.tamanhoGb - ollama.recomendado.tamanhoGb) < 1),
  );
  const padrao = recomendadoBaixado?.id ?? modelos.find((m) => m.ferramentas !== false)?.id ?? modelos[0]?.id ?? "";
  const atual = modelos.some((m) => m.id === escolhido) ? escolhido : padrao;

  // Desligado ou não instalado: confere sozinho a cada 4 segundos.
  const esperando = props.hub && !!ollama && !ollama.rodando;
  const procurar = useRef(props.procurar);
  procurar.current = props.procurar;
  useEffect(() => {
    if (!esperando) return;
    const relogio = setInterval(() => void procurar.current(), 4_000);
    return () => clearInterval(relogio);
  }, [esperando]);

  // Baixando: acompanha o progresso; terminou, atualiza a lista e conecta o modelo baixado.
  const baixando = !!progresso && !progresso.pronto && !progresso.erro;
  useEffect(() => {
    if (!baixando) return;
    const relogio = setInterval(() => {
      void downloadOllama.progresso().then(async (p) => {
        if (!p) return;
        setProgresso(p);
        if (p.erro) setErro(p.erro);
        if (p.pronto) {
          await procurar.current();
          setEscolhido(p.modelo);
          conectarDepois.current = p.modelo;
        }
      });
    }, 700);
    return () => clearInterval(relogio);
  }, [baixando]);

  // Depois do download e da lista atualizada: conecta e testa sozinho.
  useEffect(() => {
    const modelo = conectarDepois.current;
    if (modelo && modelos.some((m) => m.id === modelo)) {
      conectarDepois.current = null;
      props.conectar(modelo);
    }
  }, [modelos, props]);

  async function baixar(modelo: string) {
    setErro(null);
    try {
      setProgresso(await downloadOllama.comecar(modelo));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu para começar o download.");
    }
  }

  if (!props.hub) {
    return (
      <p className="dica">
        O Ollama precisa do hub ligado. No terminal: <code>npm run hub</code>, e abra http://localhost:4321.
      </p>
    );
  }
  if (!ollama) {
    return (
      <p className="esperando">
        <LoaderCircle size={14} className="girando" /> Procurando o Ollama…
      </p>
    );
  }

  if (!ollama.instalado) {
    return (
      <>
        <p>O Ollama ainda não está neste computador. Instale uma vez:</p>
        {ollama.plataforma === "linux" ? (
          <Comando texto="curl -fsSL https://ollama.com/install.sh | sh" />
        ) : (
          <a className="botao botao-primario" href="https://ollama.com/download" target="_blank" rel="noreferrer">
            Baixar o Ollama <ArrowUpRight size={14} />
          </a>
        )}
        <p className="esperando">
          <LoaderCircle size={14} className="girando" /> Quando terminar, esta tela continua sozinha.
        </p>
      </>
    );
  }

  if (!ollama.rodando) {
    return (
      <>
        <p>O Ollama está instalado, mas desligado. Abra o programa do Ollama, ou no terminal:</p>
        <Comando texto="ollama serve" />
        <p className="esperando">
          <LoaderCircle size={14} className="girando" /> Esperando o Ollama ligar…
        </p>
      </>
    );
  }

  const sugestao = ollama.recomendado;
  return (
    <>
      {modelos.length > 0 && (
        <ul className="lista-modelos" role="radiogroup" aria-label="Modelos do Ollama">
          {modelos.map((m) => (
            <li key={m.id}>
              <label className={cx("modelo-linha", atual === m.id && "escolhido")}>
                <input type="radio" name="modelo-ollama" checked={atual === m.id} onChange={() => setEscolhido(m.id)} />
                <span className="modelo-nome">
                  <strong>{m.id}</strong>
                  <small>
                    {gb(m.tamanhoGb)}
                    {m.ferramentas === false ? " · só texto, sem ferramentas" : m.ferramentas ? " · usa ferramentas" : ""}
                    {m.pensa ? " · pensa antes (mais lento)" : ""}
                  </small>
                </span>
                {m.id === recomendadoBaixado?.id && <span className="opcao-selo">sugerido</span>}
              </label>
            </li>
          ))}
        </ul>
      )}

      {!recomendadoBaixado && !baixando && (
        <div className="sugestao-modelo">
          <p>
            {modelos.length ? "Sugestão para este computador: " : "Nenhum modelo baixado ainda. Sugestão para este computador: "}
            <strong>{sugestao.id}</strong> ({gb(sugestao.tamanhoGb)}), {sugestao.motivo}.
          </p>
          <button type="button" className={cx("botao", !modelos.length && "botao-primario")} onClick={() => void baixar(sugestao.id)}>
            <Download size={14} /> Baixar {sugestao.id}
          </button>
        </div>
      )}

      {progresso && !progresso.erro && (
        <div className="progresso-download" role="status" aria-live="polite">
          <div className="progresso-topo">
            <span>
              {progresso.pronto ? <Check size={13} /> : <LoaderCircle size={13} className="girando" />} {fase(progresso)} {progresso.modelo}
            </span>
            <span className="progresso-numeros">
              {progresso.total ? `${gb(progresso.feito / 1024 ** 3)} de ${gb(progresso.total / 1024 ** 3)} · ${pct(progresso)}%` : ""}
            </span>
          </div>
          <div className="progresso-barra" aria-hidden="true">
            <span style={{ width: `${progresso.pronto ? 100 : pct(progresso)}%` }} />
          </div>
          {baixando && (
            <button type="button" className="link" onClick={() => void downloadOllama.cancelar()}>
              Cancelar o download
            </button>
          )}
        </div>
      )}
      {erro && <p className="dica dica-aviso">{erro}</p>}

      {modelos.length > 0 && (
        <div className="linha-botoes">
          <button type="button" className="botao botao-primario" disabled={!atual || baixando} onClick={() => props.conectar(atual)}>
            Conectar e testar
          </button>
          <span className="dica">Roda no seu computador: nada sai daqui. Modelos maiores respondem melhor, e mais devagar.</span>
        </div>
      )}
    </>
  );
}
