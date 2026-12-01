/**
 * @hubagentes/nucleo — tudo aqui roda no navegador e no Node.
 * O que depende de disco (ler a pasta de cargos) fica em "@hubagentes/nucleo/node".
 */
export * from "./esquema";
export {
  enviosDoRoteiro,
  etapasNaoFeitas,
  falaDeHorario,
  instrucoesDoRoteiro,
  lerAgendamento,
  lerRoteiro,
  modeloDoRoteiro,
  montarRoteiro,
  type OpcoesRoteiro,
  quandoDe,
  quandoEmPalavras,
  roteiroSimples,
} from "./roteiro";
export { dizQueEnviouEmail, emailsDoPedido, emailsNoTexto, htmlParaImprimir, markdownParaHtml, markdownParaTexto, tituloDoMarkdown } from "./markdown";
export { ErroHub } from "./erros";
export { canalDaVersao, VERSAO } from "./versao";
export { analisarArquetipo, analisarExecucao, analisarPlanta } from "./analisar";
export { type Catalogo, criarCatalogo } from "./catalogo";
export { analisarPacoteDeAgente, type ArquivosDoPacote, montarEquipe, type PacoteDeAgente } from "./pacotes";
export {
  type Camada,
  comoNunca,
  type DadosDoPedido,
  ENTREGA_LIMPA,
  type EntradaRecebida,
  linhasDoRoteiro,
  LIMITES_DO_HUB,
  montarInstrucoes,
  montarPedido,
  REGRA_DE_PRECEDENCIA,
  type Secao,
  type TextoMontado,
  verificarAgente,
} from "./montador";
export {
  descendentes,
  type Ligacoes,
  mapearLigacoes,
  nomeDoNo,
  type Plano,
  type Problema,
  type ResultadoValidacao,
  validarPlanta,
} from "./compilador";
export {
  cancelarExecucao,
  formatoDaEntrega,
  decidir,
  entregar,
  type Etapa,
  etapasEmAndamento,
  iniciarExecucao,
  type PedidoAprovacao,
  proximaEtapa,
  type Resposta,
  type SaidaFinal,
  situacao,
  type Situacao,
} from "./execucao";
export {
  descreverAgendamento,
  disparosEntre,
  formatarQuando,
  proximosDisparos,
} from "./agendamento";
export { agentesDaTarefa, plantaDaTarefa } from "./espaco";
export {
  agenteDoCargo,
  CARGOS_ANTIGOS,
  cargoAtual,
  type EquipeFixada,
  fixarEquipe,
  novoAgenteDoCargo,
  tarefaDoBloco,
  tarefaNaEquipeNova,
  trocarAgentes,
} from "./equipe";
export {
  cargosDoModelo,
  type EtapaModelo,
  fluxoDoModelo,
  type Modelo,
  INSTRUCAO_AVULSA,
  MODELO_EM_BRANCO,
  MODELOS,
  modeloAvulso,
  modeloDoCargo,
} from "./modelos";
export { EXTENSOES_LIDAS, type Leitura, LIMITE_DE_TEXTO, lerArquivo, textoDoDocx, textoDoHtml, textoDoXlsx } from "./leitura";
export { diagnosticarPlanta } from "./diagnostico";
export {
  anotar,
  aprovacoesPendentes,
  cancelarRodada,
  comecarRodada,
  type ContextoVida,
  conferirAgenda,
  decidirAprovacao,
  entradaPendente,
  entradasDaTarefa,
  entregarEtapa,
  chaveDaEtapa,
  daTarefa,
  etapaAtual,
  etapasAtuais,
  type NoEntrada,
  nomeDoAutor,
  prepararPlanta,
  anexosDaExecucao,
  receberEntrada,
  registrarFerramenta,
  registrarNaTarefa,
  rodadaAberta,
  vidaNova,
} from "./vida";
export {
  abasDaPlanilha,
  type Arquivo,
  arquivosDaSaida,
  assuntoDaSaida,
  assuntoDoPedido,
  trechoDoConteudo,
  type Email,
  extrairEmails,
  extrairTabelas,
  type Formato,
  emailDaSaida,
  gerarCsv,
  gerarEml,
  gerarEmlComAnexos,
  INSTRUCAO_DE_FORMATO,
  nomeDeArquivo,
  type Tabela,
} from "./formatos";
export { type Aba, gerarXlsx, valorDaCelula } from "./xlsx";
export { gerarDocx } from "./docx";
export {
  type Ajuda,
  type Buscar,
  candidatosRecomendados,
  type ChamadaDoModelo,
  conversar,
  desafioS256,
  detectarProvedor,
  enderecoDeConexao,
  ErroMotor,
  erroDoProvedor,
  type FerramentaParaModelo,
  gerarTexto,
  type InfoProvedor,
  listarModelos,
  type MensagemChat,
  type ModeloIa,
  modeloDoPerfil,
  modeloReserva,
  motorEfetivo,
  nomeCurto,
  novoVerificador,
  type ConversaExterna,
  mensagensSimples,
  MODELOS_CLAUDE,
  MODELOS_CLAUDE_CODE,
  ORDEM_PROVEDORES,
  ordenarModelos,
  PERFIS,
  type PerfilModelo,
  type Provedor,
  PROVEDORES,
  type RespostaIa,
  type ResultadoTeste,
  testarIa,
  type TipoErroMotor,
  trocarCodigo,
  type UsoTokens,
  usoOpenRouter,
  viaDoMotor,
} from "./ia";
export {
  type Acesso,
  FERRAMENTAS,
  FERRAMENTAS_PREVISTAS,
  type Ferramenta,
  ferramentasDoCargo,
  type IdFerramenta,
  type OpcoesAgente,
  PEDIR_AJUDA,
  paraOModelo,
  type ResultadoAgente,
  rodarAgente,
  type UsoDeFerramenta,
} from "./agente";
export {
  instrucoesDoPlanejador,
  lerPlano,
  MAXIMO_DE_ETAPAS,
  modeloDoPlano,
  type OpcoesPlanejar,
  PlanoDaEquipe,
  planejar,
} from "./orquestrador";
export { paralelasDaPlanta, POLITICA_PADRAO, politicaDe, simultaneasDo, type TipoDeIa, tipoDeIa } from "./politica";
export {
  cargoDoRoteiro,
  DESCRICAO_DA_REVISAO,
  distribuir,
  idDaEtapa,
  modeloDaEquipe,
  nivelDoRoteiro,
  type OpcoesDistribuir,
  PORTA_DE_ENTRADA,
  partesDoNo,
  pedeAjuste,
  quemEnvia,
  REVISOR,
  roteiroIndividual,
  tarefaDaEtapa,
} from "./orquestracao";
export { type Desempenho, type NumerosDeUso, numerosDaConversa, type Sugestao, sugestoesDeDesempenho } from "./desempenho";
