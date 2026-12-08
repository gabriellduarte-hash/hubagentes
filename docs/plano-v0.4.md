# Plano da arquitetura v0.4: várias IAs e o Antigravity (D65)

A fonte é o documento do Gabriel, [arquitetura-v0.4-multimodelo.md](arquitetura-v0.4-multimodelo.md)
(versão 0.4, 03/12/2026). Este plano compara o documento com o código de hoje (0.2.0-beta.4),
diz o que já existe e o que falta, e divide o que falta em etapas.

## 1. Onde o documento e o hub de hoje não batem

### 1.1 A base do app

O documento (§8) descreve Tauri 2, um núcleo em Rust e "workers" em Python. O hub é Electron
com Node 24 e TypeScript (D32, D43). Trocar a base seria reescrever o app inteiro sem ganho para
quem usa.

**Decidido (2026-12-06):** o Gabriel confirmou que o documento veio de uma versão antiga da
conversa; fica Electron e Node. O documento se lê assim:
- o "Rust Core" é o servidor do hub (`pacotes/servidor`);
- um "worker Python" é um processo filho que o servidor abre e com o qual conversa por
  JSON-RPC. O hub já faz isso com o `codex app-server` e com o `claude` da pessoa.

### 1.2 Claude pelo Agent SDK

Pelas regras da Anthropic, um app de terceiros não pode oferecer o login do claude.ai nem usar os
limites do plano da pessoa. Com o Agent SDK, o hub precisaria de uma chave da API (Console, Bedrock
ou Vertex).

O hub já tem dois caminhos:
- **Claude pela API**, com a chave no cofre;
- **Claude Code**, o programa `claude` da própria pessoa, com o login dela. O hub não vê as
  credenciais (D39).

O ganho do SDK seria usar as ferramentas próprias do Claude (arquivos, terminal, subagentes). Só
que o hub desliga as ferramentas próprias de toda IA, porque quem decide o que um agente pode fazer
é o hub (§9 do próprio documento).

**Proposta:** manter os dois caminhos e não adotar o Agent SDK agora. Volta à mesa se o Patch
passar a usar as ferramentas de código da própria IA.

### 1.3 Codex

O hub já usa o `codex app-server` (D50), que é o "App Server" do documento. Ele dá conversa,
eventos ao vivo, interrupção, aprovações e as ferramentas do hub. O SDK do Codex em TypeScript roda
o mesmo `codex` por baixo, com menos controle. **Proposta:** ficar com o app-server.

## 2. O que a v0.4 pede e o que o hub já tem

| v0.4 | No hub hoje | Falta |
|---|---|---|
| §7 Contrato comum (`AgentRuntime`) | O `MotorDeExecucao` e as seis partes do [contrato dos adaptadores](contrato-dos-adaptadores.md): começar, texto ao vivo, ferramenta, permissão, cancelar, uso | Eventos numa lista única (`AgentEvent`); sessão do motor que dá para retomar (hoje quem retoma é o hub, pelo checkpoint da D57) |
| §7.2 Capacidades do motor | `sugerirIa` deduz o que cada IA faz pelo provedor (D61) | Cada adaptador declarar as capacidades dele, e o hub usar isso para escolher ou recusar |
| §8 Worker Python do Antigravity | Nada | O adaptador inteiro (Etapa 24) |
| §9 Hierarquia de permissões | Autonomia, categorias, aprovação prévia (D59). As ferramentas são sempre do hub, e as aprovações do Codex caem na caixa do hub | Separar "executar comando" e "rede", que hoje entram em escrita e leitura |
| §10 IA por agente: manual, preferencial, automática | A ordem bloco → agente → equipe (D61) e a reserva (D40) | A automática: hoje o hub só sugere |
| §11.1 Várias IAs em sequência | A passagem pelo hub, com a nota de passagem (D61) | Nada |
| §11.2 Em paralelo, com um avaliador | Etapas diferentes rodam ao mesmo tempo (D38) | A mesma etapa em várias IAs, e escolher a melhor |
| §11.3 Toda passagem pelo hub | `pedir_ajuda` por capacidade, com os limites da política | A volta da revisão: feita agora, na Etapa 22 |
| §12 Tool Gateway e conectores | O Tool Gateway (D39) e a página Conexões (D62) | Nada |
| §13 HPS | Os agentes como pacotes HPS (D34) | Exportar como Agent Skills (`SKILL.md`), opcional |
| §14 Histórico por motor | A tabela de uso (IA, modelo, tokens, tempo, ferramentas, contexto), a conversa e o Desempenho | Pouco: os arquivos mudados já vêm no registro da etapa (D57) |
| §15 Prova com o Patch nas três IAs | Nada | A comparação (Etapa 25) |

## 3. O Antigravity SDK: o que a documentação diz (consultada em 2026-12-06)

- **Pacote.** `google-antigravity` no pip, versão 0.1.24, em "Alpha". Licença Apache-2.0,
  Python 3.10 ou mais novo. Há pacotes prontos para macOS, Linux e Windows, que trazem o motor
  compilado (`localharness`).
- **Login.** Uma chave da API do Gemini, a mesma que o hub já guarda no cofre. Também funciona
  com o Vertex (Gemini Enterprise) ou com modelos locais (LiteRT, ou um endereço compatível com a
  OpenAI, como o Ollama). Não há login com a conta Google nem uso de assinatura.
- **Uso.**
  - `Agent(LocalAgentConfig(...))` cria o agente.
  - `await agent.chat(...)` responde aos pedaços: texto, pensamento, chamada e resultado de
    ferramenta.
  - `response.cancel()` interrompe.
  - O uso de tokens vem em `usage_metadata`.
- **Ferramentas.**
  - Dá para registrar funções próprias e desligar as ferramentas embutidas (arquivos, terminal).
  - Há regras de permitir, negar e perguntar, com uma função que responde pela pessoa, e ganchos
    antes e depois de cada ferramenta.
  - Ele conecta servidores MCP por stdio ou HTTP.

**O que isso quer dizer para o hub:**
- O adaptador pode seguir o modelo do Claude Code: ferramentas embutidas desligadas, o Tool Gateway
  do hub como único servidor MCP e a permissão sempre no hub.
- A chave vai pelo parâmetro `api_key`, nunca pelo ambiente, porque o motor dele herda o ambiente
  inteiro.

**Os obstáculos:**
- **Python.** O SDK precisa de Python 3.10 ou mais novo, e a maioria no Windows não tem. A pessoa
  não precisa instalar: o hub leva ou baixa um Python próprio, que só ele usa. As licenças (PSF e
  Apache-2.0) permitem.

  | | Dentro do instalador | Baixado na hora de ligar (como o modelo do Ollama, D35) |
  |---|---|---|
  | O que vai | Python sem instalador (`python-build-standalone`, 22 MB no Windows), o pacote do Antigravity (43 MB, que já traz o motor) e as dependências | O mesmo, numa pasta do hub, com o SHA-256 conferido e as versões fixas |
  | Instalador | De 140 MB para uns 220 MB, para todo mundo | Não muda |
  | Atualizar o SDK (Alpha, muda muito) | Só com versão nova do hub | O hub atualiza sozinho |
  | Para a pessoa | Nada a fazer | Um clique em "Instalar o Antigravity" na página IA |
- **Alpha.** A interface ainda muda entre versões. O hub precisa fixar a versão e tratar o
  Antigravity como experimental.
- **Pouco ganho em tarefas de escritório.** O hub já roda o Gemini pela API, com o laço dele. O
  ganho do Antigravity está no motor (compactação de contexto, subagentes, skills), que faz
  diferença sobretudo para o Patch, em código.

Fontes:
- [Antigravity SDK overview](https://antigravity.google/docs/sdk/overview/)
- [Autenticação](https://antigravity.google/docs/sdk/authentication)
- [Políticas](https://antigravity.google/docs/sdk/policies)
- [Streaming](https://antigravity.google/docs/sdk/streaming)
- [Guia do Google no DEV](https://dev.to/googleai/google-antigravity-sdk-the-developer-guide-4o8m)
- [Agent SDK da Anthropic](https://code.claude.com/docs/en/agent-sdk/overview)

## 4. As etapas

### Etapa 22. A revisão que se resolve sem a pessoa levar recado (feita, D65)

Era o que faltava para o §11.3, e a tarefa das copys Peanuts x Timex mostrou o buraco (D65).

- O roteiro põe uma etapa de pesquisa antes quando o pedido precisa de fatos de fora.
- O Hex devolve o trabalho com as notas dele, sozinho, até as voltas da política.
- No fim das voltas, a pessoa decide com um clique: enviar a versão possível, responder o que
  falta ou não enviar.

### Etapa 23. O contrato da v0.4 nos quatro adaptadores (feita, D73)

Nada muda para quem usa. É a base das etapas seguintes.

- Os eventos de cada IA viram uma lista única: texto, pensamento, ferramenta pedida, ferramenta
  feita, aprovação, uso, erro e fim.
- Cada adaptador declara as capacidades dele (ferramentas, streaming, interromper, retomar,
  imagem, contexto).
- A sessão ganha um id; quem consegue retomar a conversa do motor (Codex, Claude Code) retoma.

### Etapa 24. Antigravity, experimental (feita, D74)

- Um worker em Python, aberto pelo servidor, que conversa por linhas JSON.
- O Python vai dentro do instalador (D66). O Antigravity é instalado à parte, com um clique na
  página IA, pelo Python do hub.
- A chave do Gemini sai do cofre para o worker. As ferramentas embutidas ficam desligadas, e o
  Tool Gateway entra como servidor MCP.
- Na página IA, aparece como "experimental", com o passo a passo de instalação.

### Etapa 25. Comparar as IAs (a prova do §15) (feita, D75)

- A mesma tarefa do Patch, num projeto de demonstração, roda em cada IA conectada.
- Sai um relatório com o tempo, os tokens, as ferramentas, os testes que passaram e a mudança
  feita.

### Etapa 26. Escolha automática e a mesma etapa em várias IAs (feita, D76)

- **Escolha automática:** a sugestão de IA vira escolha, pelas capacidades da etapa e pelo
  histórico do Desempenho. A escolha pelas capacidades saiu antes, na Etapa 27 (D68); falta o
  histórico do Desempenho.
- **Opção "fazer em paralelo e escolher a melhor":** duas ou três IAs fazem a mesma etapa, e o Hex
  avalia.

## 5. Decisões do Gabriel

1. **A base do app:** decidido, fica Electron e Node (§1.1).
2. **Claude:** manter a API e o Claude Code (recomendado), ou acrescentar o Agent SDK com uma chave.
3. **O Python do Antigravity:** decidido (D66). O Python vai dentro do instalador, e o
   Antigravity é instalado à parte, como o Claude Code e o Codex.
4. **A ordem:** 23 → 24 → 25 → 26 (recomendado), ou adiantar a comparação.
5. **As voltas da revisão:** 2 por padrão, ajustável de 0 a 3 em IA > Avançado.
