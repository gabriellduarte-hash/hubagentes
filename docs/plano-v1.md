# Plano da v1: o hub como camada de unificação das IAs (D114)

**Decidido pelo Gabriel em 2026-12-19.** O hub deixa de ser uma equipe de agentes e vira uma
camada de unificação: você conecta as suas IAs e serviços e trabalha como num CLI ou num chat de
IA. Você pede, a IA responde ou planeja, e o trabalho é delegado a um modelo. Uma tarefa longa
pode ser dividida entre vários modelos. O hub não limita o modelo.

A referência visual são as três telas aprovadas no protótipo "HUD de Criação: execução como no
CLI": Conectar, Plano e Execução.

**Desde a D118 (2026-12-20),** o app se chama EQUINOX e o visual mudou: o plano é uma lista de etapas, a
execução é um terminal, e "Terminal | Etapas" troca para um card por etapa (D119). Conectar virou
duas páginas, IAs e Ferramentas (D117). Projetos voltou, em cards: uma pasta com instruções, contexto
e o que está programado (D120). O que
está escrito abaixo é o plano original da D114.

## 1. O que fica

- **Conectar as IAs:**
  - Codex, Claude Code e Antigravity, com instalação e login pelo hub;
  - em "Outros jeitos": OpenRouter, Ollama, chaves de API e agentes ACP.
- **Conectar os serviços, como de costume:** e-mail, Google, GitHub, Notion, Slack, busca na web e
  servidores MCP.
- **A conversa, como num CLI:**
  - cada conversa tem uma pasta de trabalho;
  - a IA responde ou propõe um plano.
- **O plano em cartões:**
  - um cartão para um pedido simples, vários para um longo;
  - IA e modelo em cada etapa, começando no "Automático";
  - "Cartões | Canvas" para ver o fluxo;
  - "Começar", ou "Agendar" quando o pedido tem horário.
- **A execução como no terminal:**
  - as etapas no topo;
  - o texto ao vivo;
  - o que a IA leu, criou, editou e rodou, com o diff;
  - a lista de afazeres;
  - o recado para a IA;
  - no rodapé, a IA, o modelo, o contexto ocupado e os arquivos mudados;
  - "Terminal | Etapas" para trocar a vista.
- **Agendamento e gatilhos:** uma tarefa repete no horário, ou começa quando chega um arquivo, um
  commit ou termina outra tarefa.
- **O hub como servidor MCP:** usar as tarefas de dentro de outro app de IA.
- **O "Desfazer":** a cópia da pasta antes de cada etapa.

## 2. O que sai

- O caderno da empresa (empresa, regras, glossário, documentos, tom, respostas por receita).
- As receitas e os agentes: os pacotes HPS, `agentes-nativos/`, `skills-nativas/`, o pacote
  `contratos`, o SDK e a página Extensões.
- Os projetos. Cada conversa escolhe a pasta, como no Claude Code.
- As páginas Desempenho, Comparar IAs, Agenda, Ferramentas e Projetos. O painel de 7 abas, o
  inspetor e o canvas editável também saem.
- O modo sem hub, com o painel sozinho no navegador. O app sempre traz o hub.
- Os limites que travavam o modelo:
  - a conferência dos números;
  - os critérios que mandavam refazer;
  - a revisão obrigatória por outra IA;
  - as perguntas antes de começar e o "o que o plano precisa", que travava a tarefa pedindo um
    arquivo;
  - os modos por serviço (bloqueado, manual, automático).

## 3. Os limites que ficam (só o essencial)

- A IA usa as próprias ferramentas livremente na pasta da conversa: ler, criar, editar e rodar
  comandos.
- O hub pede a sua confirmação só para:
  - enviar algo para fora (e-mail, mensagem, push, publicar);
  - mexer fora da pasta da conversa.
- O que o hub nunca deixa: o cofre, os dados do hub e as chaves do sistema.
- Antes de cada etapa, a cópia da pasta: tudo tem "Desfazer".

## 4. Como funciona

1. **Você escreve na conversa.** A IA da conversa lê o que já foi dito e a pasta.
2. **Ela decide:**
   - uma pergunta ou uma conversa: ela responde ali mesmo;
   - um trabalho: ela propõe o plano, com uma ou mais etapas.
   Quem interpreta o pedido é a IA. "Crie uma planilha fictícia" vira uma etapa que cria a
   planilha, não um pedido de arquivo.
3. **No plano,** você troca a IA e o modelo de cada etapa, pede para mudar o plano, ou começa.
4. **Na execução,** cada etapa roda numa IA, com as ferramentas dela, na pasta da conversa. Ela
   recebe o pedido, o plano, o que as etapas anteriores entregaram e os seus recados. Etapas
   independentes rodam ao mesmo tempo.
5. **No "Automático":**
   - a etapa usa a IA da conversa;
   - etapas que rodam ao mesmo tempo podem ir para outras IAs conectadas da sua conta, do
     computador ou grátis. Uma IA paga por uso só entra se você escolher.
6. **No fim,** a entrega aparece na conversa, e você continua: pergunta, pede ajuste ou pede outra
   coisa.

## 5. As fases

- [x] **Fase 1, o núcleo novo no servidor:**
  - as conversas e os eventos num banco novo;
  - a resposta ou o plano;
  - a execução das etapas com as IAs de hoje;
  - o recado, o parar e o agendamento;
  - as rotas novas.
- [x] **Fase 2, o painel novo, do zero:**
  - a barra lateral com as conversas;
  - a conversa com o plano e o terminal;
  - a página Conectar;
  - o visual do protótipo.
- [x] **Fase 3:**
  - os gatilhos e o servidor MCP no modelo novo;
  - a retirada do código antigo (núcleo, servidor, painel, SDK, contratos, pacotes nativos);
  - o app desktop.
- [x] **Fase 4:**
  - os testes;
  - a conferência na tela;
  - o CHANGELOG;
  - o guia de teste.

As quatro fases estão feitas e testadas com IAs de mentira (D114, em [decisoes.md](decisoes.md)).
O beta.11 foi testado com o Codex no Windows em 2026-12-19, e as correções estão na D115. O roteiro
do próximo teste é o [teste-v1.md](teste-v1.md).

Os commits ficam locais. O push espera o seu OK.
