# Plano da v0.6: validar com as IAs de verdade e abrir o hub para fora (D111)

As fontes: a conversa com o Gabriel em 2026-12-18, depois da Etapa 46, que fechou o
[plano da v0.5](plano-v0.5.md).

## 1. A decisão

**Primeiro, validar o que já existe.** As Etapas 42 a 46 foram testadas com IAs de mentira. O
beta.10 vai para o teste do Gabriel com o Codex, o Claude Code e o Antigravity de verdade, numa
máquina Windows limpa.

**Enquanto isso, duas etapas que não mudam a estrutura:**
- completar a conversa (Etapa 48);
- o ACP, um conector genérico para IAs novas (Etapa 49).

Os commits delas ficam locais. Sobem depois que o beta.10 passar no teste e não houver mais
mudanças estruturais, junto com os da Etapa 50.

**Depois, a galeria de conectores (Etapa 51).** Entregar o resultado onde a pessoa está passa a
fazer parte de uma galeria:
1. começa com o que o hub já tem;
2. organiza tudo numa estrutura só;
3. segue para outras plataformas relevantes.

O n8n e as ferramentas novas de agente (Duet, Muse e Dots) entram aos poucos. Uma integração forte
com eles combina com a estrutura do hub: o hub coordena e acompanha, e cada plataforma faz o que
sabe fazer.

## 2. As etapas

### Etapa 47. O teste com as IAs de verdade (beta.10)

- [x] A versão 0.2.0-beta.10, com o CHANGELOG das Etapas 42 a 46
- [x] O guia do teste: [teste-beta10.md](teste-beta10.md)
- [x] O instalador publicado pela tag v0.2.0-beta.10 (o Windows e o Linux, pré-lançamento)
- [ ] O teste do Gabriel e as correções

### Etapa 48. A conversa completa

- [x] Na página de um projeto, a conversa com o contexto do projeto: a pasta de conhecimento e as
  tarefas dele (D112)
- [x] O recado chegando à IA conectada por MCP, pelo `proxima_etapa` (D112)
- [x] Os arquivos de uma pergunta guardados no hub, para o "Fazer como tarefa" levar o original
  (D112)

### Etapa 49. O ACP: um conector genérico para IAs novas (D102)

- [x] O estudo do protocolo: o que ele resolve, quais IAs já usam e o que muda no hub
  ([acp.md](acp.md))
- [x] O conector: uma IA que fala ACP entra no hub sem um adaptador escrito à mão, com as mesmas
  regras de permissão, cópia das pastas e registro das outras (D113)
- [x] O teste com um agente ACP de mentira
- [ ] O teste com um agente ACP de verdade (depois do beta.10)

### Etapa 50. Novos jeitos de uma tarefa começar sozinha

- [ ] "Chegou um e-mail novo" (pelo Gmail já conectado)
- [ ] Um webhook: um endereço que outro sistema chama
- As regras de segurança são propostas antes e precisam do OK do Gabriel. Por exemplo: o webhook
  só no computador da pessoa e com uma chave.

### Etapa 51. A galeria de conectores

- [ ] Uma página só com tudo o que o hub conecta. Para cada conector: o que ele faz, se está
  ligado, o botão de conectar e as tarefas que o usam. Hoje são o e-mail, o Google Workspace, o
  Notion, o Slack, o GitHub, a busca na web, os servidores MCP e as extensões.
- [ ] Entregar o resultado onde a pessoa está, como uma capacidade de cada conector: um canal do
  Slack, uma página do Notion, um e-mail.
- [ ] Depois, aos poucos, outras plataformas relevantes:
  - **o n8n:** o hub chama um fluxo do n8n como etapa, e um fluxo do n8n começa uma tarefa do hub;
  - **as ferramentas novas de agente (Duet, Muse e Dots):** primeiro entender o que cada uma faz e
    como se conecta; depois, uma de cada vez.

### Etapa 52. Para quem programa (D102)

- [ ] Aceitar ou recusar cada mudança no código, linha a linha (o diff do terminal já mostra)
- [ ] Uma pasta separada (worktree) para etapas em paralelo que mexem no mesmo código
- [ ] O Antigravity com as ferramentas próprias dele

### Mais tarde

- O Google com um clique e o Google Planilhas: pedem um cliente do hub aprovado pelo Google, com
  tempo e, às vezes, custo de avaliação de segurança.
- Uma IA cria a extensão que falta pelo SDK, e a pessoa revisa antes de instalar.

## 3. Como seguimos

- **Ordem:** a 47 e, enquanto o Gabriel testa, a 48 e a 49.
- **Commits:** sempre locais. O push vem ao fim de um bloco, com o OK do Gabriel.
- **Testes:** com IAs e serviços de mentira. As contas de verdade só no teste do Gabriel, ou com
  o OK dele.
- **Decisões:** cada etapa ganha uma decisão em [decisoes.md](decisoes.md), a partir da D111.
