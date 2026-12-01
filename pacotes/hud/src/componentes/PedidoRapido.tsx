/**
 * Pedido direto à equipe (D17), na página inicial, como a caixa de um chat (v5, D33): escreva ou
 * solte um arquivo e Enter. "Quem faz" fica num seletor só (automático por padrão).
 *
 * Orquestrador unificado (D38): Enter abre o roteiro ("Entendi assim") já com quem faz cada etapa.
 * Se um agente faz tudo, vira uma execução na tarefa "Pedidos para <nome>"; se a equipe divide,
 * vira uma tarefa com o fluxo da equipe (cada etapa um bloco, as independentes ao mesmo tempo).
 */
import { cargoDoRoteiro, emailsDoPedido, motorEfetivo, nivelDoRoteiro, PORTA_DE_ENTRADA, type Roteiro } from "@hubagentes/nucleo";
import { ArrowRight, ArrowUp, Check, ChevronDown, Mail, Sparkles, TriangleAlert } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { materialCom, referenciasDosAnexos } from "../arquivos/ler";
import { cargos } from "../dados/catalogo";
import { armazenamento } from "../estado/armazenamento";
import { useLoja } from "../estado/loja";
import { useMotores } from "../motores/conexoes";
import { conversaPorChat, rotuloDoMotor } from "../motores/provedores";
import { BotaoAnexar, ListaAnexos, useAnexos } from "./Anexos";
import { Personagem } from "./Personagem";
import { RoteiroProposto, useRoteiro } from "./RoteiroProposto";
import { corDoCargo, cx } from "./util";

/** Palavras que sugerem quem faz (D22). Em empate, vale a ordem daqui. */
const PISTAS: [cargo: string, pistas: RegExp][] = [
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
 * O cargo com mais pistas no pedido e nos nomes dos arquivos. Sem pista nenhuma, o Dot: ele é
 * a porta de entrada da equipe e encaminha (D22).
 */
export function sugerirCargo(texto: string): string | undefined {
  if (!texto.trim()) return undefined;
  let melhor = "assistente-geral";
  let pontos = 0;
  for (const [cargo, pistas] of PISTAS) {
    const n = texto.match(pistas)?.length ?? 0;
    if (n > pontos) {
      melhor = cargo;
      pontos = n;
    }
  }
  return melhor;
}

const EMAIL_LEMBRADO = "hubagentes:email-de-entrega";

/** Sugestões de primeiro pedido (um clique preenche a caixa). */
export const SUGESTOES: { texto: string; cargo: string; pedido: string }[] = [
  { texto: "Resumir um documento", cargo: "assistente-geral", pedido: "Resuma o documento anexo em 5 tópicos, com o que eu preciso decidir." },
  { texto: "Comparar fornecedores", cargo: "pesquisador", pedido: "Compare 3 fornecedores de papel A4 para uma papelaria pequena: preço, prazo e condições." },
  { texto: "Planilha das contas", cargo: "analista-dados", pedido: "Monte a planilha das contas do mês a partir do extrato anexo, com o total por categoria." },
  { texto: "Revisar um texto", cargo: "revisor-qualidade", pedido: "Revise o texto abaixo: ortografia, clareza e tom.\n\n" },
];

/** O "Quem faz": automático (o roteiro diz quem faz cada etapa) ou alguém da equipe. */
function QuemFaz(props: {
  escolhido: string | undefined;
  sugerido: string | undefined;
  aoEscolher: (cargo: string | undefined) => void;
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
  const cargo = cargos.find((c) => c.id === atual);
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
        aria-label={`Quem faz: ${cargo?.personagem.nome ?? "automático"}`}
        title="Quem faz"
      >
        {cargo ? (
          <>
            <span className="quem-faz-avatar" style={corDoCargo(cargo.id)}>
              <Personagem cargo={cargo.id} tamanho={14} />
            </span>
            {cargo.personagem.nome}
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
        <ul className="quem-faz-lista" role="listbox" aria-label="Quem faz">
          <li role="option" aria-selected={!props.escolhido}>
            <button type="button" onClick={() => escolher(undefined)}>
              <Sparkles size={14} strokeWidth={1.75} />
              <span>
                <strong>Automático</strong>
                <small>Um agente ou a equipe, conforme o pedido</small>
              </span>
              {!props.escolhido && <Check size={14} className="quem-faz-marca" />}
            </button>
          </li>
          <li className="quem-faz-divisa" role="presentation" />
          {cargos.map((c) => (
            <li key={c.id} role="option" aria-selected={props.escolhido === c.id}>
              <button type="button" onClick={() => escolher(c.id)}>
                <span className="quem-faz-avatar" style={corDoCargo(c.id)}>
                  <Personagem cargo={c.id} tamanho={14} />
                </span>
                <span>
                  <strong>{c.personagem.nome}</strong>
                  <small>{c.nome}</small>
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
  inicialCargo,
  sugestoes = false,
  projeto,
}: {
  inicial?: string;
  inicialCargo?: string | undefined;
  sugestoes?: boolean;
  /** Etapa 15: o pedido vira tarefa deste projeto (os agentes recebem a pasta de conhecimento). */
  projeto?: string | undefined;
}) {
  const [texto, setTexto] = useState(inicial);
  const anexos = useAnexos();
  // Uma sugestão já diz quem faz; sem ela, "Automático".
  const [escolhido, setEscolhido] = useState<string | undefined>(inicialCargo);
  const [porEmail, setPorEmail] = useState(false);
  const [email, setEmail] = useState(() => armazenamento.ler(EMAIL_LEMBRADO) ?? "");
  const campo = useRef<HTMLTextAreaElement>(null);

  const pista = `${texto} ${anexos.anexos.map((a) => a.nome).join(" ")}`;
  const caderno = useLoja((s) => s.caderno);
  const conexoes = useMotores((s) => s.conexoes);
  const sugerido = sugerirCargo(pista);
  const cargoId = escolhido ?? sugerido;
  const cargo = cargos.find((c) => c.id === cargoId);
  const material = materialCom(texto, anexos.anexos);
  const emailValido = !porEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  // D36: o pedido já diz para quem mandar? Se o campo disser outro endereço, avisa.
  const doPedido = emailsDoPedido(texto);
  const emailDivergente = porEmail && emailValido && !!email.trim() && doPedido.length > 0 && !doPedido.includes(email.trim().toLowerCase());
  const pronto = !!material.trim() && !!cargo && emailValido && !anexos.lendo;
  // Com qual IA o personagem vai trabalhar (a dele ou a da equipe), e se ela está conectada.
  const agentes = useLoja((s) => s.agentes);
  const agente = cargo ? agentes.find((a) => a.arquetipo === cargo.id) : undefined;
  const motor = motorEfetivo(agente, caderno);
  const iaPronta = !!motor && !!conexoes[motor.provedor];
  // D38: no automático, quem monta o roteiro (e divide pela equipe) é a IA do Dot.
  const motorDoRoteiro = escolhido ? motor : motorEfetivo(agentes.find((a) => a.arquetipo === PORTA_DE_ENTRADA), caderno);
  const iaDoRoteiro = !!motorDoRoteiro && !!conexoes[motorDoRoteiro.provedor] && conversaPorChat(motorDoRoteiro.provedor);

  // D37: antes de começar, o roteiro ("Entendi assim") para a pessoa conferir.
  const roteiro = useRoteiro();
  const nomesDosAnexos = anexos.anexos.map((a) => a.nome);
  // Trocou quem faz ou os anexos: o roteiro aberto deixa de valer.
  // biome-ignore lint/correctness/useExhaustiveDependencies: fecha só quando essas escolhas mudam
  useEffect(() => roteiro.fechar(), [escolhido, anexos.anexos.length]);

  const quem = () => ({ escolhido, sugerido });

  function comecar(e: FormEvent) {
    e.preventDefault();
    if (!pronto || roteiro.estado) return;
    if (porEmail) armazenamento.gravar(EMAIL_LEMBRADO, email.trim());
    roteiro.abrir(material, nomesDosAnexos, quem(), iaDoRoteiro);
  }

  /** Um agente faz tudo: a tarefa de pedidos dele. A equipe divide: uma tarefa com o fluxo da equipe. */
  function iniciar(confirmado: Roteiro) {
    if (!cargo) return;
    roteiro.fechar();
    const enviarPara = porEmail ? email.trim() : "";
    if (nivelDoRoteiro(confirmado) === "equipe") {
      useLoja.getState().criarDoRoteiro({ roteiro: confirmado, material, comecar: true, enviarPara, texto, anexos: anexos.anexos, projeto });
      return;
    }
    useLoja.getState().pedirDireto({
      cargoId: cargoDoRoteiro(confirmado) ?? cargo.id,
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
    if (!cargo) return;
    roteiro.fechar();
    useLoja.getState().agendarDoRoteiro({ cargoId: cargoDoRoteiro(confirmado) ?? cargo.id, roteiro: confirmado, material: texto, projeto });
  }

  /** A correção entra no próprio pedido (o agente lê o mesmo texto) e o roteiro é refeito. */
  function corrigir(correcao: string) {
    if (!cargo) return;
    const novo = `${texto.trim()}\n\nCorreção: ${correcao}`;
    setTexto(novo);
    roteiro.abrir(materialCom(novo, anexos.anexos), nomesDosAnexos, quem(), iaDoRoteiro);
  }

  return (
    <form className="pedido" onSubmit={comecar} aria-label="Pedido para a equipe">
      <div className={cx("pedido-caixa", anexos.arrastando && "arrastando")} {...anexos.soltar}>
        <textarea
          ref={campo}
          value={texto}
          rows={3}
          placeholder={projeto ? "Peça algo deste projeto, ou solte um arquivo aqui" : "Peça para a equipe, ou solte um arquivo aqui"}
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
          <QuemFaz escolhido={escolhido} sugerido={sugerido} aoEscolher={setEscolhido} />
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
              style={corDoCargo(s.cargo)}
              onClick={() => {
                setTexto(s.pedido);
                setEscolhido(s.cargo);
                campo.current?.focus();
              }}
            >
              <span className="sugestao-ponto" /> {s.texto}
            </button>
          ))}
        </div>
      )}

      {cargo && texto.trim() && (
        iaPronta ? (
          <p className="pedido-ia">
            {cargo.personagem.nome} · {rotuloDoMotor(motor!.provedor, motor!.modelo)}
          </p>
        ) : agente?.motor === "manual" ? (
          <p className="pedido-ia">{cargo.personagem.nome} está no manual: você faz a etapa.</p>
        ) : (
          <p className="pedido-ia pedido-ia-falta">
            Sem IA conectada: {cargo.personagem.nome} espera você fazer.{" "}
            <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "motores" })}>
              Conectar uma IA <ArrowRight size={11} />
            </button>
          </p>
        )
      )}
      {roteiro.estado && cargo && (
        <RoteiroProposto
          estado={roteiro.estado}
          cargoId={cargo.id}
          temAnexos={anexos.anexos.length > 0}
          aoComecar={iniciar}
          aoAgendar={agendar}
          aoCorrigir={corrigir}
          aoCancelar={roteiro.fechar}
          aoVerNoCanvas={verNoCanvas}
        />
      )}
    </form>
  );
}
