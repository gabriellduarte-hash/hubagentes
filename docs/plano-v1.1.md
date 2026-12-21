# Plano da v1.1: o que vem depois do beta.12

**Decidido pelo Gabriel em 2026-12-20 (D123).** O EQUINOX segue como um MVP livre, e não como produto
final. O nome fica, e as mensagens continuam subindo a partir do campo. As regras do e-mail e do webhook
valem como estão em [agendado-e-agentes.md](agendado-e-agentes.md).

As Etapas 50 a 52 vêm do [plano da v0.6](plano-v0.6.md), de antes da D114. Aqui elas foram refeitas para o
hub de hoje: uma camada que une as IAs, sem agentes nem receitas.

## As etapas

### Etapa 50. O Agendado, parte 2: o e-mail e o webhook

Feita na D124. Os anexos do e-mail ficaram para quando houver um jeito oficial de baixá-los.

- [x] "Chegou um e-mail", pela conexão oficial do Google, só lendo, com um filtro de remetente ou de assunto
- [x] O webhook, um endereço que um programa deste computador chama, com uma chave por tarefa
- [x] O que chega de fora vai para a IA marcado como texto de fora, e o "Permitir tudo nesta conversa" não
      vale nessas execuções

### Etapa 51. Entregar onde você está

O que já existe: a página Ferramentas conecta o e-mail, o Slack, o Notion e os servidores MCP, e a IA usa
essas conexões nas etapas. Isso cobre a "galeria de conectores" do plano antigo. Falta o resto:
- [x] **"Entregar em"** no plano: o e-mail, um canal do Slack, uma página do Notion ou só a pasta. A
      escolha vira a última etapa, com o destino escrito. Feito na D125.
- [ ] **O envio aprovado ao agendar** (precisa do seu OK). Hoje, uma tarefa agendada que envia fica parada
      esperando você. A proposta: no "Agendar", você aprova o envio para aquele destino. Nas execuções
      seguintes, o envio para o mesmo destino, pela mesma conexão, sai sem perguntar. Outro destino, ou
      outra ação que sai do computador, continua perguntando. Era a D53, antes da D114.

### Etapa 52. Para quem programa

- [x] **Aceitar ou recusar cada arquivo** mudado por uma etapa: o "Desfazer" de um arquivo só, sem voltar o
      resto. Feito na D126.
- [x] **Uma pasta separada (worktree)** para etapas que rodam ao mesmo tempo num repositório Git. No fim, o
      hub junta as mudanças e avisa se uma etapa mexeu no que a outra mexeu. Feito na D127.
- [ ] **O Antigravity com as ferramentas dele:** fica para quando houver o agy de verdade para testar.

### Etapa 53. O nome EQUINOX no app instalado

- [x] O nome do app, do instalador, do atalho e da bandeja vira EQUINOX (D128)
- [x] A identidade interna (`dev.hubagentes.app`) e a pasta de dados ficam como estão, para a atualização
      automática do beta.12 continuar valendo (D128)
- [ ] O teste da atualização do beta.12 para a versão nova, no Windows (precisa de você)
- [ ] **Renomear o repositório no GitHub** (precisa do seu OK na hora). O GitHub redireciona o endereço
      antigo, mas a página dos termos e da privacidade muda de endereço.

### Etapa 54. O n8n

- [x] Um fluxo do n8n começa uma tarefa pelo webhook da Etapa 50 (com o passo a passo, `docs/n8n.md`)
- [x] Uma etapa chama um fluxo do n8n: o endereço do fluxo entra em Ferramentas, e cada chamada pergunta,
      a não ser que você marque o fluxo como confiável (a mesma regra dos servidores MCP) (D129)
- [ ] Testar com um n8n de verdade (só testado com um de mentira)

### Etapa 55. Skills

- [x] Primeiro, entender onde o Claude Code, o Codex e o Antigravity leem as skills (o formato
      `SKILL.md`) (D130)
- [x] Depois, uma página para ver as skills de cada IA e pôr uma skill num projeto (D130)
- [ ] Testar com as IAs de verdade: uma skill posta no projeto usada pelo Claude Code, pelo Codex e pelo
      Antigravity

### Fica de fora, por enquanto

- **Duet e dots:** só quando tiverem um jeito oficial de outro programa falar com eles (D121).
- **Etapa 47:** o teste do beta.12 é seu, e as correções entram quando você trouxer o resultado.

## Como seguimos

- **Ordem:** 50, 51, 52, 53, 54 e 55. O que precisa do seu OK espera, e eu sigo com o resto.
- **Commits:** locais. O push e a versão nova vêm ao fim de um bloco, com o seu OK.
- **Testes:** com IAs e serviços de mentira. As contas de verdade, só no seu teste.
- **Decisões:** uma por etapa em [decisoes.md](decisoes.md), a partir da D124.
