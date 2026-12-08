---
name: investigacao-de-erro
description: Investigar um erro, falha ou comportamento estranho (em código, sistema ou integração) com hipóteses e evidências, achar a causa e propor ou fazer a correção. Use quando a etapa traz uma mensagem de erro, um log, um teste falhando ou um "parou de funcionar".
---

# Investigação de erro

## O passo a passo
1. **O sintoma**: o que acontece, o que deveria acontecer, e desde quando. Copie a mensagem de erro exata.
2. **Reproduzir**: o menor caminho que faz o erro aparecer. Sem reproduzir, diga que não reproduziu.
3. **Hipóteses**: de 2 a 4 causas possíveis, da mais provável para a menos.
4. **Evidências**: para cada hipótese, o que a confirma ou descarta (um log, um teste, uma linha de código, uma configuração).
5. **A causa**: a hipótese que sobrou, com a evidência.
6. **A correção**: a menor mudança que ataca a causa, não o sintoma.
7. **A prova**: rode o teste ou repita o caminho do passo 2 e mostre que o erro sumiu.

## Ao entregar
- A causa em uma frase que alguém não técnico entenda.
- O que mudou (arquivo e trecho) e por quê.
- O que não foi possível verificar e como verificar.
