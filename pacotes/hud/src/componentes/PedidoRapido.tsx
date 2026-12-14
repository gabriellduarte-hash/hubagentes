/**
 * Pedido direto (D17), na página inicial, como a caixa de um chat (v5, D33): escreva ou solte um
 * arquivo e Enter. O tipo de trabalho fica num seletor só (automático por padrão).
 *
 * Orquestrador unificado (D38; D82): Enter abre o roteiro ("Entendi assim") já dividido em partes,
 * quando ajuda. Uma parte só vira uma execução na tarefa de pedidos daquele trabalho; várias viram
 * uma tarefa com o fluxo (cada parte um bloco, as independentes ao mesmo tempo).
 */
import { emailsDoPedido, motorEfetivo, nivelDoRoteiro, receitaDoRoteiro, type Roteiro } from "@hubagentes/nucleo";
import { ArrowRight, ArrowUp, Check, ChevronDown, Mail, Sparkles, TriangleAlert } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { materialCom, referenciasDosAnexos } from "../arquivos/ler";
import { nomeDoTrabalho, receitas } from "../dados/catalogo";
import { armazenamento } from "../estado/armazenamento";
import { useLoja } from "../estado/loja";
import { useMotores } from "../motores/conexoes";
import { conversaPorChat, rotuloDoMotor } from "../motores/provedores";
import { BotaoAnexar, ListaAnexos, useAnexos } from "./Anexos";
import { IconeDaReceita } from "./IconeDaReceita";
import { RoteiroProposto, useRoteiro } from "./RoteiroProposto";
import { corDaReceita, cx } from "./util";

/** Palavras que sugerem o tipo de trabalho (D22). Em empate, vale a ordem daqui. */
const PISTAS: [receita: string, pistas: RegExp][] = [
  ["revisor-qualidade", /revis|corrig|ortogra|gramát|portugu[eê]s|confer|checa|valid/gi],
  ["analista-dados", /planilha|tabela|dados|números?\b|boleto|contas?\b|pagar|receber|financ|fatura|extrato|nota fiscal|custo|orçamento|caixa\b|estatíst|média|gráfico|\bcsv\b|excel/gi],
  ["desenvolvedor", /código|codigo|\bbug|programa|script|função|\bapi\b|deploy|\bgit|commit|pull request|typescript|python|javascript|\bsite\b|teste unit/gi],
  ["investigador-tecnico", /não funciona|parou de|travou|travando|lento|\blogs?\b|diagnóst|investig|causa|falha|instáve|impressora|\brede\b/gi],
  ["criador-conteudo", /\bposts?\b|instagram|linkedin|anúncio|campanha|newsletter|marketing|legenda|slogan|divulga|conteúdo|roteiro/gi],
  ["estrategista", /plano|planej|estratég|projeto|cronograma|prazos?\b|riscos?\b|metas?\b|objetivo|currícul|vaga|candidat|entrevista|contrata|onboarding|\brh\b/gi],
  ["pesquisador", /pesquis|compar|fornecedor|concorr|mercado|cotaç|fontes?\b|referênc|levantamento|procure|descubr/gi],
  ["assistente-geral", /e-?mails?\b|agenda|reuni|\bata\b|triagem|compromisso|convite|lembrete|resum|cliente|reclama|respond|atendimento|whatsapp|mensage/gi],
];

/**
 * A receita com mais pistas no pedido e nos nomes dos arquivos. Sem pista nenhuma, a geral: ela é
 * a porta de entrada e encaminha (D22).
 */
export function sugerirReceita(texto: string): string | undefined {
  if (!texto.trim()) return undefined;
  let melhor = "assistente-geral";
  let pontos = 0;
  for (const [receita, pistas] of PISTAS) {
    const n = texto.match(pistas)?.length ?? 0;
    if (n > pontos) {
      melhor = receita;
      pontos = n;
    }
  }
  return melhor;
}

const EMAIL_LEMBRADO = "hubagentes:email-de-entrega";

/** Sugestões de primeiro pedido (um clique preenche a caixa). */
export const SUGESTOES: { texto: string; receita: string; pedido: string }[] = [
  { texto: "Resumir um documento", receita: "assistente-geral", pedido: "Resuma o documento anexo em 5 tópicos, com o que eu preciso decidir." },
  { texto: "Comparar fornecedores", receita: "pesquisador", pedido: "Compare 3 fornecedores de papel A4 para uma papelaria pequena: preço, prazo e condições." },
  { texto: "Planilha das contas", receita: "analista-dados", pedido: "Monte a planilha das contas do mês a partir do extrato anexo, com o total por categoria." },
  { texto: "Revisar um texto", receita: "revisor-qualidade", pedido: "Revise o texto abaixo: ortografia, clareza e tom.\n\n" },
];

/** O tipo de trabalho: automático (o roteiro divide em partes) ou um só, escolhido. */
function TipoDeTrabalho(props: {
  escolhido: string | undefined;
  sugerido: string | undefined;
  aoEscolher: (receita: string | undefined) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => !caixa.current?.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);
  const atual = props.escolhido ?? props.sugerido;
  const receita = receitas.find((c) => c.id === atual);
  const escolher = (c: string | undefined) => {
    props.aoEscolher(c);
    setAberto(false);
  };
  return (
    <div className="quem-faz" ref={caixa}>
      <button
        type="button"
        className="quem-faz-botao"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}
        aria-label={`Tipo de trabalho: ${receita ? nomeDoTrabalho(receita.id) : "automático"}`}
        title="Tipo de trabalho"
      >
        {receita ? (
          <>
            <span className="quem-faz-avatar" style={corDaReceita(receita.id)}>
              <IconeDaReceita receita={receita.id} tamanho={14} />
            </span>
            {nomeDoTrabalho(receita.id)}
          </>
        ) : (
          <>
            <Sparkles size={14} strokeWidth={1.75} /> Automático
          </>
        )}
        {!props.escolhido && atual && <span className="quem-faz-auto">auto</span>}
        <ChevronDown size={13} />
      </button>
      {aberto && (
        <ul className="quem-faz-lista" role="listbox" aria-label="Tipo de trabalho">
          <li role="option" aria-selected={!props.escolhido}>
            <button type="button" onClick={() => escolher(undefined)}>
              <Sparkles size={14} strokeWidth={1.75} />
              <span>
                <strong>Automático</strong>
                <small>Uma parte só ou várias, conforme o pedido</small>
              </span>
              {!props.escolhido && <Check size={14} className="quem-faz-marca" />}
            </button>
          </li>
          <li className="quem-faz-divisa" role="presentation" />
          {receitas.map((c) => (
            <li key={c.id} role="option" aria-selected={props.escolhido === c.id}>
              <button type="button" onClick={() => escolher(c.id)}>
                <span className="quem-faz-avatar" style={corDaReceita(c.id)}>
                  <IconeDaReceita receita={c.id} tamanho={14} />
                </span>
                <span>
                  <strong>{nomeDoTrabalho(c.id)}</strong>
                  <small>{c.descricao}</small>
                </span>
                {props.escolhido === c.id && <Check size={14} className="quem-faz-marca" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PedidoRapido({
  inicial = "",
  inicialReceita,
  sugestoes = false,
  projeto,
}: {
  inicial?: string;
  inicialReceita?: string | undefined;
  sugestoes?: boolean;
  /** Etapa 15: o pedido vira tarefa deste projeto (as IAs recebem a pasta de conhecimento). */
  projeto?: string | undefined;
}) {
  const [texto, setTexto] = useState(inicial);
  const anexos = useAnexos();
  // Uma sugestão já diz o tipo de trabalho; sem ela, "Automático".
  const [escolhido, setEscolhido] = useState<string | undefined>(inicialReceita);
  const [porEmail, setPorEmail] = useState(false);
  const [email, setEmail] = useState(() => armazenamento.ler(EMAIL_LEMBRADO) ?? "");
  const campo = useRef<HTMLTextAreaElement>(null);

  const pista = `${texto} ${anexos.anexos.map((a) => a.nome).join(" ")}`;
  const caderno = useLoja((s) => s.caderno);
  const conexoes = useMotores((s) => s.conexoes);
  const sugerido = sugerirReceita(pista);
  const receitaId = escolhido ?? sugerido;
  const receita = receitas.find((c) => c.id === receitaId);
  const material = materialCom(texto, anexos.anexos);
  const emailValido = !porEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  // D36: o pedido já diz para quem mandar? Se o campo disser outro endereço, avisa.
  const doPedido = emailsDoPedido(texto);
  const emailDivergente = porEmail && emailValido && !!email.trim() && doPedido.length > 0 && !doPedido.includes(email.trim().toLowerCase());
  const pronto = !!material.trim() && !!receita && emailValido && !anexos.lendo;
  // Com qual IA o trabalho começa (a principal), e se ela está conectada. Quem monta o roteiro
  // (e divide em partes) também é ela; o hub ainda pode escolher outra IA para cada parte.
  const motor = motorEfetivo(undefined, caderno);
  const iaPronta = !!motor && !!conexoes[motor.provedor];
  const iaDoRoteiro = iaPronta && conversaPorChat(motor!.provedor);

  // D37: antes de começar, o roteiro ("Entendi assim") para a pessoa conferir.
  const roteiro = useRoteiro();
  const nomesDosAnexos = anexos.anexos.map((a) => a.nome);
  // Trocou o tipo de trabalho ou os anexos: o roteiro aberto deixa de valer.
  // biome-ignore lint/correctness/useExhaustiveDependencies: fecha só quando essas escolhas mudam
  useEffect(() => roteiro.fechar(), [escolhido, anexos.anexos.length]);

  const quem = () => ({ escolhido, sugerido });

  function comecar(e: FormEvent) {
    e.preventDefault();
    if (!pronto || roteiro.estado) return;
    if (porEmail) armazenamento.gravar(EMAIL_LEMBRADO, email.trim());
    roteiro.abrir(material, nomesDosAnexos, quem(), iaDoRoteiro);
  }

  /** Uma parte só: a tarefa de pedidos daquele trabalho. Várias: uma tarefa com o fluxo das partes. */
  function iniciar(confirmado: Roteiro) {
    if (!receita) return;
    roteiro.fechar();
    const enviarPara = porEmail ? email.trim() : "";
    if (nivelDoRoteiro(confirmado) === "equipe") {
      useLoja.getState().criarDoRoteiro({ roteiro: confirmado, material, comecar: true, enviarPara, texto, anexos: anexos.anexos, projeto });
      return;
    }
    useLoja.getState().pedirDireto({
      receita: receitaDoRoteiro(confirmado) ?? receita.id,
      material,
      enviarPara,
      anexos: referenciasDosAnexos(anexos.anexos),
      roteiro: confirmado,
      projeto,
    });
  }

  function verNoCanvas(confirmado: Roteiro) {
    roteiro.fechar();
    useLoja.getState().criarDoRoteiro({ roteiro: confirmado, material, comecar: false, enviarPara: porEmail ? email.trim() : "", texto, anexos: anexos.anexos, projeto });
  }

  function agendar(confirmado: Roteiro) {
    if (!receita) return;
    roteiro.fechar();
    useLoja.getState().agendarDoRoteiro({ receita: receitaDoRoteiro(confirmado) ?? receita.id, roteiro: confirmado, material: texto, projeto });
  }

  /** A correção (ou a resposta, Etapa 37) entra no próprio pedido (a IA lê o mesmo texto) e o roteiro é refeito. */
  function refazer(acrescimo: string) {
    if (!receita) return;
    const novo = `${texto.trim()}\n\n${acrescimo}`;
    setTexto(novo);
    roteiro.abrir(materialCom(novo, anexos.anexos), nomesDosAnexos, quem(), iaDoRoteiro);
  }
  const corrigir = (correcao: string) => refazer(`Correção: ${correcao}`);
  const responder = (linhas: string[]) => refazer(linhas.join("\n"));

  return (
    // Etapa 36: o plano fica fora do <form> do pedido, porque pode trazer o formulário de uma conexão.
    <div className="pedido">
    <form className="pedido-form" onSubmit={comecar} aria-label="Pedido">
      <div className={cx("pedido-caixa", anexos.arrastando && "arrastando")} {...anexos.soltar}>
        <textarea
          ref={campo}
          value={texto}
          rows={3}
          placeholder={projeto ? "Peça algo deste projeto, ou solte um arquivo aqui" : "Peça o que precisa, ou solte um arquivo aqui"}
          onChange={(e) => {
            setTexto(e.target.value);
            if (roteiro.estado) roteiro.fechar(); // o pedido mudou: o roteiro precisa ser refeito
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) comecar(e);
          }}
          aria-label="O que você precisa"
        />
        <ListaAnexos anexos={anexos.anexos} lendo={anexos.lendo} remover={anexos.remover} />
        {porEmail && (
          <label className="pedido-email">
            <Mail size={13} /> Enviar o resultado para
            <input
              type="email"
              className={cx(!emailValido && "invalido")}
              placeholder="seu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-label="E-mail para receber o resultado"
            />
          </label>
        )}
        {porEmail && emailDivergente && (
          <p className="permissao-alerta" role="alert">
            <TriangleAlert size={13} /> O pedido fala em {doPedido.join(", ")}, e o resultado vai para {email.trim()}.{" "}
            <button type="button" className="link" onClick={() => setEmail(doPedido[0]!)}>
              Usar {doPedido[0]}
            </button>
          </p>
        )}
        <div className="pedido-pe">
          <BotaoAnexar rotulo="" aoEscolher={(arquivos) => void anexos.adicionar(arquivos)} />
          <button
            type="button"
            className={cx("botao botao-icone botao-fantasma botao-p", porEmail && "ligado")}
            aria-pressed={porEmail}
            title="Mandar o resultado por e-mail"
            aria-label="Mandar o resultado por e-mail"
            onClick={() => setPorEmail(!porEmail)}
          >
            <Mail size={14} />
          </button>
          <span className="pedido-espaco" />
          <TipoDeTrabalho escolhido={escolhido} sugerido={sugerido} aoEscolher={setEscolhido} />
          <button
            type="submit"
            className="pedido-enviar"
            disabled={!pronto || !!roteiro.estado}
            aria-label="Conferir o pedido"
            title="Conferir o pedido antes de começar (Enter)"
          >
            <ArrowUp size={16} />
          </button>
        </div>
      </div>

      {sugestoes && !texto.trim() && !anexos.anexos.length && (
        <div className="sugestoes" aria-label="Sugestões">
          {SUGESTOES.map((s) => (
            <button
              key={s.texto}
              type="button"
              className="sugestao"
              style={corDaReceita(s.receita)}
              onClick={() => {
                setTexto(s.pedido);
                setEscolhido(s.receita);
                campo.current?.focus();
              }}
            >
              <span className="sugestao-ponto" /> {s.texto}
            </button>
          ))}
        </div>
      )}

      {receita && texto.trim() && (
        iaPronta ? (
          <p className="pedido-ia">
            {nomeDoTrabalho(receita.id)} · {rotuloDoMotor(motor!.provedor, motor!.modelo)}
          </p>
        ) : (
          <p className="pedido-ia pedido-ia-falta">
            Sem IA conectada: o pedido espera você fazer.{" "}
            <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "motores" })}>
              Conectar uma IA <ArrowRight size={11} />
            </button>
          </p>
        )
      )}
    </form>
      {roteiro.estado && receita && (
        <RoteiroProposto
          estado={roteiro.estado}
          receita={receita.id}
          temAnexos={anexos.anexos.length > 0}
          aoComecar={iniciar}
          aoAgendar={agendar}
          aoCorrigir={corrigir}
          aoResponder={responder}
          aoCancelar={roteiro.fechar}
          aoVerNoCanvas={verNoCanvas}
          comecarSozinho
        />
      )}
    </div>
  );
}
