# Plano: o wireframe funcional v0.2 no hub

O documento do Gabriel está em [wireframe-interface-v0.2.md](wireframe-interface-v0.2.md). Este plano
liga cada parte dele ao que o hub já tem e divide o que falta em etapas.

O pedido dele, em uma frase: **acabar com o copiar e colar entre uma IA e outra; a tarefa anda como
um chat de IA, sozinha, e pede permissão só de vez em quando; várias IAs trabalham juntas.**

## 1. Onde ainda se cola texto hoje (2026-12-07)

1. **Etapa sem IA.** Sem a IA da equipe, ou com a IA do agente desconectada, a etapa fica parada no
   "Modo manual: cole numa IA e traga a resposta". Isso vale mesmo quando outra IA está conectada.
2. **Reserva curta.** Quando a IA de uma etapa falha, só a IA da equipe assume (D40), e só se o
   agente tinha uma IA própria. Fora disso, a etapa para e espera a pessoa trocar a IA à mão.
3. **Conversa sem memória.** Depois de uma execução, a mensagem seguinte começa uma execução nova
   sem o pedido nem o resultado anteriores. "Agora deixe mais curto" chega à IA sem o texto. Para
   continuar, a pessoa cola o resultado de volta.
4. **Uma IA por equipe.** Quem não tem IA própria usa sempre a IA da equipe. As outras IAs
   conectadas só entram se a pessoa escolher bloco a bloco (Etapa 21).

## 2. O wireframe e o hub de hoje

| Wireframe | O hub hoje | Falta |
|---|---|---|
| §2 AppShell: sidebar, topbar, painel contextual, barra de status | Menu lateral, conversa com o painel "Detalhes" recolhível (v5) | A topbar com o resumo, as abas do painel, a barra de status (Etapa 28) |
| §3 Home que abre um Task Workspace | Início com o campo do Dot, roteiro "Entendi assim" (D37), equipe pelo roteiro (D38) | Pouco: a Home já faz isso |
| §4.2 Conversa com cards e aprovações | Blocos de execução com o rastro ao vivo (D53) e a decisão da revisão (Etapa 22) | Cards de operação com estados (Etapa 31) |
| §4.3 Composer: continuar, mudar o plano, mencionar agente | Material, ajuste, resposta à revisão, novo pedido, nota | Continuar com o resultado anterior (Etapa 27); mudar o plano e mencionar (Etapa 29) |
| §5.1 Modos Automático, Assistido, Manual | Autonomia por agente (Etapa 18), confirmação do roteiro (D37) | A escolha automática de IA (Etapa 27); os três modos por tarefa (Etapa 29) |
| §5.2–5.5 Editor "Equipe & Engines" por etapa | IA por bloco no canvas e no roteiro (Etapa 21) | O editor em lista na conversa (Etapa 29) |
| §5.6–5.7 Troca de IA e reserva | Reserva só para a IA da equipe (D40), revisão independente (Etapa 21) | A troca em cadeia e a permissão para trocar quando muda dados ou custo (Etapa 27) |
| §5.8 Resumo da equipe | Nada na conversa | Linha "Equipe e IAs" no topo (Etapa 27) |
| §6 Ferramentas por tarefa e etapa | Ferramentas pelo cargo; permissões por pasta e serviço (D59, D62) | Conjunto da tarefa e da etapa, que só restringe (Etapa 30) |
| §7 Cards de operação | Lista de ações recolhida e rastro ao vivo (D53) | Um card por operação, com estado, atualizado no lugar (Etapa 31) |
| §8 Autonomia por serviço | Permitir uma vez ou sempre; aprovações lembradas (Etapa 18) | Automático, manual ou bloqueado por serviço (Etapa 30) |
| §9 Agent Workspace | Página do agente com IA, regras e ferramentas | Abas e histórico (Etapa 28) |
| §10 Connectors Hub | Página Conexões (D62) | Contas e escopos por conexão (depois do login) |
| §5.6 e §14.8 Não prometer sessão portável | O contexto vai pelo hub em cada etapa (Etapa 17) | Nada: já é assim |

Runtimes: o wireframe cita Claude Agent SDK, Codex App Server, Antigravity e Native Runtime. No hub
são o Claude Code, o Codex, o Antigravity (Etapa 24 do plano v0.4) e as IAs pela API. O Agent SDK
continua fora (plano v0.4, §1.2).

## 3. As etapas

### Etapa 27. A conversa que trabalha sozinha (feita, D68)

O núcleo do pedido. Muda o comportamento e quase nada do visual.

- **Nenhuma etapa espera colar.** A etapa sem IA, ou com a IA desconectada, vai para a IA
  conectada que mais combina com ela. A conversa diz qual foi e por quê.
- **Troca em cadeia.** A IA da etapa falhou (limite, fora do ar, modelo, chave) antes de usar uma
  ferramenta? A próxima IA conectada assume, até duas trocas. Cada troca fica escrita na conversa.
- **Permissão de vez em quando.** Quando a troca tira os dados do computador (do Ollama para a
  nuvem) ou passa para uma IA que cobra por uso (API do Claude ou da OpenAI), o hub não troca
  sozinho. A etapa para com um botão "Fazer com Gemini nesta etapa" e o motivo.
- **Escolha das IAs da equipe:**
  - "Automática" (padrão): a IA da equipe faz o que ela faz bem, e a etapa que combina claramente
    mais com outra IA conectada vai para ela. Exemplos: código com o Codex, imagens com o Gemini,
    material longo fora de janela pequena.
  - "Só a IA da equipe": tudo com a IA da equipe, como antes.
  - A IA própria do agente e a do bloco continuam valendo antes de tudo.
- **A conversa continua.** A mensagem depois de uma execução leva o pedido e o resultado das
  últimas (até 10, as antigas resumidas), e o campo vira "Continuar a conversa". As execuções do
  agendamento começam limpas.
- **Resumo no topo da conversa:** quem está na equipe e com que IA cada um vai trabalhar.
- **O modo manual sai da frente.** Sem nenhuma IA conectada, a etapa mostra "Conectar uma IA". O
  copiar instruções fica num "Fazer à mão" recolhido.

### Etapa 28. O novo layout (AppShell) (feita, D69)

- Topbar com o resumo: tarefa, equipe, IAs, modo e aprovações pendentes.
- Painel contextual com abas: Detalhes, Plano, Agentes e IAs, Ferramentas, Arquivos, Atividade,
  Permissões.
- Barra de status: execuções em andamento, aprovações, IAs conectadas e avisos.
- Menu na ordem do §12: Início, Projetos, Tarefas, Agentes, Fluxos, Agenda; Gestão (Conexões, IAs,
  Ferramentas, Pacotes, Memória); Histórico e Configurações.

Como ficou no hub (D69): "Agentes" é a página Equipe; os fluxos ficam dentro de cada tarefa (aba
Fluxo); a Memória é o Caderno; o Histórico é o Desempenho; Configurações continuam em "Mais
opções". Pacotes ainda não tem página própria.

### Etapa 29. "Equipe e IAs" por tarefa (feita, D70)

- Os três modos por tarefa: Automático (Etapa 27), Assistido (mostra quem faz o quê e espera o
  "Começar") e Manual (a pessoa escolhe tudo).
- O editor em lista, por etapa: agente, papel, IA e modelo, ferramentas, dependências.
  "Restaurar sugestões".
- No campo da conversa: "@Patch" manda a mensagem para um agente; "mude o plano: …" refaz o roteiro.
- A troca de IA no meio da tarefa avisa o que muda. Nada de sessão portável: a etapa nova recebe o
  contexto pelo hub, como hoje.

### Etapa 30. Ferramentas e autonomia por tarefa (feita, D71)

- O conjunto de ferramentas da tarefa e o de cada etapa. Só restringem o que o cargo e a política
  permitem, nunca ampliam.
- Cada serviço (e-mail, Drive, Agenda, terminal, Git) em automático, manual ou bloqueado.

### Etapa 31. Cards de operação (feita, D72)

- Uma operação, um card: tipo, estado, agente, IA, ferramenta, resumo e detalhes recolhidos.
- Estados do §7: pendente, preparando, executando, aguardando aprovação, concluído, falhou,
  cancelado, bloqueado.
- O card muda no lugar, sem mensagens repetidas. Aberto só quando pede decisão ou deu erro.

### E o plano v0.4

A Etapa 27 adianta a primeira metade da Etapa 26 do [plano v0.4](plano-v0.4.md), a escolha
automática. A 26 fica com "a mesma etapa em várias IAs, e o Hex escolhe a melhor". As etapas 23
(contrato único dos adaptadores), 24 (Antigravity) e 25 (comparar as IAs) continuam como estão.

## 4. Decisões do Gabriel (2026-12-07, D68)

1. **Escolha das IAs:** "Automática" como padrão. Decidido.
2. **Permissão para trocar:** só quando muda dados (sair do computador) ou custo (IA paga por
   uso). Decidido.
3. **Memória da conversa:** 10 execuções. As duas últimas vão inteiras e as outras resumidas, com
   um teto de uns 20 mil caracteres (uns 5,5 mil tokens) por etapa. Ajustável de 0 a 10 em
   IA › Avançado. Decidido.
4. **A ordem:** 27 → 28 → 29 → 30 → 31, e depois 23–26 do v0.4. Decidido.
