# Agendado: pelo hub ou por agentes como o Duet e os dots?

Mapeamento feito em 2026-12-20, a pedido do Gabriel (D121). É uma análise: nada daqui foi implementado.

## A resposta curta

**O Agendado continua no hub, pelas IAs de terminal.** O Duet e os dots não podem ser o motor dele hoje:
não achei, em nenhum dos dois, um jeito documentado de outro programa mandar uma tarefa e ler o
resultado. Os dois também trabalham num computador na nuvem, longe dos arquivos da pasta do projeto.

Eles podem entrar depois como **ponte**, para o que o hub não faz: trabalhar com o computador desligado.

## O que cada um faz

| | Hub (Codex, Claude Code, agy...) | Claude Duet | dots (ChatGPT) | Rotinas do Claude Code |
|---|---|---|---|---|
| Onde roda | no seu computador | num computador na nuvem | num computador na nuvem | na nuvem da Anthropic |
| Começa no horário | sim | sim | sim | sim, no mínimo de hora em hora |
| Começa quando chega um arquivo na pasta | **sim** | não documentado | não documentado | não |
| Outro programa consegue começar | sim, pelo MCP do hub | não achei | só por e-mail, da conta do dono | sim, por um endereço com chave |
| Outro programa consegue ler o resultado | sim | não achei | não achei | não, só o link da sessão |
| Vê os arquivos do computador | sim, a pasta do projeto | só anexos, ou pastas liberadas no app de Mac | opcional, com o app do ChatGPT aberto | não, só repositórios do GitHub |
| Funciona com o computador desligado | **não** | sim | sim | sim |
| Usa mais de uma IA na mesma tarefa | sim | não | não | não |
| Precisa de | uma IA conectada | um plano pago do Claude | um plano pago do ChatGPT | um plano pago do Claude |

- **Duet:** o app é para iOS, Android, Mac e web. Não há app de Windows nem de Linux na lista oficial. O
  Brasil está na lista de países.
- **dots:** a liberação no plano Plus é gradual. Não confirmei se o Brasil já está incluído.
- **Rotinas do Claude Code:** são uma prévia, e o endereço que as dispara é marcado como experimental.
- **Muse (Meta):** foi lançado nos EUA em setembro de 2026. Não achei uma API para programas.

## Como o hub faz hoje

O hub confere a cada 30 segundos, **sem gastar IA**, e só chama a IA quando algo acontece:
- um horário;
- um arquivo novo ou mudado numa pasta;
- um commit;
- o fim de outra conversa;
- falhas de IA demais em 24 horas.

Ele roda o plano que você já aprovou, com as IAs escolhidas em cada etapa. O que sai do computador,
como um e-mail, continua esperando a sua confirmação.

**O limite:** o computador precisa estar ligado, com o app aberto ou na bandeja. Se um horário passou com
ele desligado, o hub roda uma vez quando volta.

## O que falta para confiar no "quando chegar um arquivo"

Achei estes pontos ao reler o código para este mapeamento:
1. **Um arquivo que chega durante uma execução se perde.** No fim dela, o hub marca tudo o que está na
   pasta como já visto, para não disparar com o que a própria IA escreveu. O arquivo novo vai junto.
2. **Um arquivo grande ainda sendo copiado** pode disparar antes da hora. Falta esperar o tamanho parar
   de mudar.
3. **As subpastas não são olhadas,** só a pasta escolhida.
4. **O pedido por texto só entende horário.** "Quando chegar um .csv" ainda precisa do botão Programar
   do projeto ou de "Começa sozinha…" na conversa.

## Os caminhos

**A. Só o hub, mais confiável (recomendado).** Corrigir os quatro pontos acima e depois acrescentar
"chegou um e-mail", pelo Gmail já conectado, e um webhook, com as regras de segurança combinadas antes
(Etapa 50). Serve para qualquer IA e para Windows e Linux.

**B. O A, mais as rotinas do Claude Code** para rodar com o computador desligado. Só serve para projetos
que estão no GitHub, o hub não consegue ler o resultado, e o endereço ainda pode mudar.

**C. O A, mais a ponte com um dot por e-mail.** O hub manda o pedido para o endereço do dot, com a sua
confirmação, e espera a resposta por e-mail ou numa pasta sincronizada. Só funciona para quem tem o dot
liberado, e é frágil: o hub não sabe se o dot começou, parou ou errou.

**O Duet fica para depois,** até existir um jeito oficial de outro programa falar com ele. Enquanto isso,
dá para usar os dois lado a lado numa pasta sincronizada: o Duet deixa um arquivo lá, e o hub começa
quando ele chega. Essa ponte não precisa de código novo no hub, mas ainda não foi testada.

**A recomendação é o A agora.** B e C só entram se "com o computador desligado" for uma necessidade real.

## Fontes

Lidas em dezembro de 2026. São produtos novos e podem mudar: confira antes de construir uma ponte.

- Duet: [começar](https://support.claude.com/en/articles/17631495-get-started-with-claude-duet),
  [app de Mac](https://support.claude.com/en/articles/18942477-install-and-use-claude-duet-for-mac),
  [página do produto](https://claude.com/product/claude-duet)
- dots: [começar](https://help.openai.com/en/articles/20001530-getting-started-with-your-dot)
- Rotinas do Claude Code: [guia](https://code.claude.com/docs/en/routines),
  [o endereço que dispara](https://platform.claude.com/docs/en/api/claude-code/routines-fire)
- Muse: [anúncio](https://about.fb.com/newsroom/2026/09/introducing-muse-personal-ai-agent/)

"Não achei" quer dizer que a documentação oficial não cita e que a busca não trouxe nada. Não é uma
confirmação da empresa.
