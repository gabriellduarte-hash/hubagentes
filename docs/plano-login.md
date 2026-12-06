# Plano: a conta no hubagentes (proposta, 2026-12-06)

O Gabriel pediu uma etapa de login no programa, para:
- guardar as configurações;
- facilitar o login nas ferramentas;
- agilizar os processos;
- talvez acompanhar os registros de uso das pessoas.

Esta é a proposta para ele decidir. Nada foi implementado ainda.

## O que já existe

- **Registro de uso (D48):** eventos anônimos e sem conteúdo, desligados até a pessoa ligar. Só
  falta o destino (o projeto no PostHog), que nunca foi configurado.
- **Cópias de segurança locais:** a pasta `backups` dentro dos dados do hub.
- **Senhas e chaves no cofre do sistema,** fora do banco e fora do repositório.
- **O plano de nuvem no Supabase (D12),** pausado pela D21: login, tabelas por pessoa (RLS) e
  sincronia.

## Os princípios

1. **A conta é opcional.** O hub continua funcionando sem ela, tudo no computador (D21).
2. **Segredos não sobem.** Senhas e chaves ficam no cofre do sistema. Se um dia subirem, sobem
   criptografados com uma frase que só a pessoa sabe, e o servidor não consegue ler.
3. **Os registros não levam conteúdo:** pedidos, e-mails, arquivos e resultados nunca vão para o
   registro de uso.

## As partes

### A. Entrar

- **Pelo Supabase Auth,** grátis até 50 mil pessoas ativas por mês.
- **Duas formas:**
  - **"Entrar com o Google" só para saber quem é a pessoa** (nome e e-mail). Essas permissões são
    básicas, e o Google não mostra o aviso de "app não verificado" para elas. O aviso de antes vinha
    da permissão de enviar e-mail.
  - **Código por e-mail,** sem senha.
- **No app de computador:** o login abre o navegador e volta para o hub, como o login do Google já
  faz.

### B. Guardar as configurações

Uma cópia na nuvem, para restaurar num computador novo ou depois de reinstalar.

| Vai | Não vai |
|---|---|
| Caderno, equipe e agentes, política (IA › Avançado) | Senhas, chaves e tokens |
| Tarefas, agendas e operações | Os arquivos das pastas e dos projetos |
| A lista de projetos (o caminho, não a pasta) | O histórico das conversas (só se a pessoa ligar, e criptografado) |
| Quais conexões estavam ligadas | |

- O hub já guarda cada parte com o número da versão. Na sincronia vale a mais nova, e a outra
  fica como cópia, como nos conflitos dos projetos (D56).
- **O cuidado do plano grátis:** o Supabase pausa o projeto depois de 7 dias sem uso. No beta é
  aceitável; com mais gente, a conta paga ou um aviso semanal resolvem.

### C. Facilitar o login nas ferramentas

O que a conta resolve:
- **Preencher sozinho** o e-mail da conta na senha de app e nos formulários.
- **Num computador novo,** mostrar as conexões que estavam ligadas, cada uma com o botão de
  reconectar e o passo a passo dela.
- **Depois, se valer:** um cofre sincronizado, criptografado com a frase da pessoa, para levar as
  chaves de IA de um computador para outro.

O que a conta não resolve:
- **Um login só não libera o Gmail, o Drive e a Agenda.** Cada serviço pede a permissão dele, e a
  regra de verificação do Google continua valendo (D67).

### D. Agilizar os processos

- Os modelos de tarefa e a equipe vão junto para qualquer computador.
- **Mais adiante:** uma equipe da empresa compartilhada entre colegas, com o mesmo caderno, os
  mesmos agentes e as mesmas regras. Isso pede papéis (dono, membro) e fica para uma fase 2.

### E. Acompanhar o uso e os erros

- **O uso:** os eventos da D48, que ganham um destino (o PostHog grátis, 1 milhão de eventos por
  mês, ou uma tabela no Supabase).
- **Os erros:** um relatório de falha com a mensagem técnica, a versão e o sistema, sem conteúdo.
  A pessoa escolhe se envia.
- **Um painel para o Gabriel** mostra:
  - quantas pessoas usam e em que versões;
  - as IAs mais usadas;
  - os erros mais comuns;
  - onde as pessoas desistem no primeiro uso.
- **LGPD:**
  - a pessoa consente;
  - cada dado tem finalidade e prazo de guarda;
  - "apagar a minha conta e os meus dados" funciona com um clique;
  - a política de privacidade é atualizada antes de ligar.
- **O que não entra:** ler as conversas, os pedidos ou os resultados das pessoas.

## Decisões do Gabriel

1. **A conta:** opcional (recomendado) ou obrigatória?
2. **Como entrar:** Google, só para saber quem é a pessoa, mais código por e-mail (recomendado)?
3. **O que vai para a nuvem:** configurações, equipe, tarefas e agendas (recomendado). O
   histórico das conversas: não, ou só criptografado?
4. **As chaves e senhas:** só no computador por agora (recomendado), e o cofre sincronizado
   depois?
5. **Os registros:**
   - uso anônimo e erros, com consentimento e um painel para você (recomendado);
   - ou também ligados à conta de cada pessoa, com o consentimento dela?
6. **A nuvem:** retomar o Supabase da D12 (recomendado), o que encerra a pausa da D21 só para a
   conta e a sincronia?
