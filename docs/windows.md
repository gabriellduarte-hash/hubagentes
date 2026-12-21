# EQUINOX (hubagentes) no Windows

Este guia tem três partes:

1. testar o app (.exe) do zero;
2. desenvolver o projeto no Windows;
3. continuar o trabalho com o Claude Code numa máquina nova.

A decisão está em [decisoes.md](decisoes.md), D43.

## 1. Testar o app do zero

### Gerar o instalador

O instalador é gerado numa máquina Windows do GitHub (`.github/workflows/desktop.yml`).

1. **Navegador:** no repositório, abra Actions › desktop › Run workflow. Se preferir, no
   **Terminal:** `gh workflow run desktop`.
2. Espere a execução terminar (uns 15 minutos). Ela roda os testes, monta o app e gera o
   instalador.
3. **Navegador:** na execução, em Artifacts, baixe `hubagentes-windows-latest`. É um zip com o
   instalador `EQUINOX Setup <versão>.exe` (até o beta.12, `hubagentes Setup <versão>.exe`).

No próprio Windows também dá para gerar, com o projeto instalado (parte 2):
`npm run build` e depois `npm run empacotar -w @hubagentes/desktop`. O instalador sai em
`pacotes\desktop\release`.

### Instalar

- O instalador ainda não é assinado, então o Windows mostra **"O Windows protegeu o
  computador"**. Clique em **Mais informações › Executar assim mesmo**. Combinamos seguir assim
  nos testes.
- O instalador pergunta a pasta de instalação e cria o atalho no menu Iniciar.

### Onde testar "do zero"

- **Área Restrita do Windows** (Windows Pro ou Enterprise). Ative em "Ativar ou desativar
  recursos do Windows" › Área Restrita do Windows. Cada vez que abre, é um Windows limpo, e
  tudo some ao fechar.
- **No Windows Home:** uma conta de usuário nova.

### Roteiro de teste

Na máquina limpa não precisa de Node: o app já traz tudo. O roteiro completo da v1 está em
[teste-v1.md](teste-v1.md); no Windows, confira também:

1. **Primeiro uso.** Abra o hubagentes pelo menu Iniciar: sem IA, ele abre na página IAs.
2. **Uma IA.** Escolha uma destas:
   - o **Codex**, o **Claude Code**, o **Antigravity** ou o **Grok Build**. **No app:** clique em "Instalar" na IA
     da sua conta e espere as linhas do instalador terminarem. Depois, "Entrar no navegador". Se a
     página de login mostrar um código, cole no app. Nada para digitar no PowerShell. O Claude
     Code no Windows precisa do Git for Windows;
   - na mesma lista: o **Ollama** (o app sugere o modelo e o download) ou uma
     **chave grátis** do Gemini ou do Mistral.
3. **Pedido simples.** "Resuma este texto: …".
4. **Pedido com pesquisa.** "Pesquise o preço da resma de papel A4". Confira no terminal por onde
   a busca foi.
5. **Anexo e resultado.** Anexe um .docx ou .xlsx, peça um relatório e confira o arquivo em
   Documentos\hubagentes\<conversa>. Se os seus Documentos estiverem no OneDrive, a pasta fica
   lá.
6. **Pedido em várias etapas.** Algo que junte trabalhos diferentes: o plano mostra as etapas e
   a IA de cada uma, e o terminal mostra as que rodam juntas.
7. **Fora da pasta.** Peça para salvar uma cópia na Área de Trabalho: o hub tem que pedir
   confirmação, e negar não trava a conversa.
8. **Bandeja.**
   - Feche a janela: o app continua na bandeja, perto do relógio.
   - Teste "Abrir junto com o computador".
9. **Desinstalar.** Configurações › Aplicativos › hubagentes.

**Onde ficam os dados:**

- a pasta do hub é `%USERPROFILE%\.hubagentes`, com as conversas, as cópias do "Desfazer" e as
  configurações;
- as chaves ficam no Gerenciador de Credenciais do Windows.

Para começar do zero de novo, apague a pasta `.hubagentes` e as credenciais "hubagentes" no
Gerenciador de Credenciais.

**Anote o que achar:** o que travou, as mensagens de erro e os prints. Leve isso para a próxima
conversa.

## 2. Desenvolver no Windows

### Instalar (uma vez)

- **Git for Windows** (https://git-scm.com/download/win), que também traz o Git Bash.
- **Node 24 LTS** (https://nodejs.org).
- **VS Code** e o **Claude Code** (a extensão do VS Code ou o instalador acima).

### Baixar e conferir

**Terminal (PowerShell):**

```powershell
git clone https://github.com/gabriellduarte-hash/hubagentes.git
cd hubagentes
npm ci
npm test
npm run build
```

- `npm run hub` sobe o hub no navegador (http://localhost:4321).
- `npm run app` abre o app desktop em modo de desenvolvimento.

### As regras dos testes (as mesmas do Linux)

- **Nunca use o hub de verdade (porta 4321) nem o Ollama de verdade (11434).** Os testes no
  navegador usam:
  - um hub na porta **4399**;
  - um Ollama de mentira na **4398**;
  - dados numa pasta temporária, apagada no fim.
- Os testes automáticos (`npm test`) já fazem isso sozinhos.

**Hub de teste no PowerShell:**

```powershell
# Terminal 1: o Ollama de mentira
node pacotes/servidor/testes/ollama-falso.mjs 4398

# Terminal 2: o hub de teste, com dados temporários
$env:HUBAGENTES_DADOS = "$env:TEMP\hub-teste\dados"
$env:HUBAGENTES_SAIDAS = "$env:TEMP\hub-teste\saidas"
$env:HUBAGENTES_COFRE = "arquivo"
$env:HUBAGENTES_OLLAMA_URL = "http://127.0.0.1:4398"
node pacotes/servidor/bin/hubagentes.mjs servir --porta 4399

# No fim: feche os dois (Ctrl+C) e apague os dados
Remove-Item -Recurse -Force "$env:TEMP\hub-teste"
```

### O que muda no Windows (D43)

- **Codex e Claude Code instalados pelo npm** viram `codex.cmd` e `claude.cmd`. O hub lê o
  atalho e roda o programa direto. O instalador oficial do Claude Code (`claude.exe`) também
  funciona.
- **O hub procura os programas além do PATH:** em `%USERPROFILE%\.local\bin`,
  `%APPDATA%\npm` e na pasta do Ollama.
- **O terminal do hub** usa o cmd. Ao passar do tempo, o hub fecha o comando e tudo o que ele
  abriu.
  - **Pode sem perguntar:** `dir`, `type` e `findstr`.
  - **Negado:**
    - apagar um disco ou a pasta pessoal (`del /s C:\`, `Remove-Item -Recurse ~`);
    - `format`, `diskpart`;
    - `runas`;
    - `irm … | iex`;
    - `reg delete HKLM`.
- **Pastas que nunca podem ser a pasta de uma conversa:** `C:\` (a raiz de qualquer disco), `C:\Windows`,
  `Program Files` e `ProgramData`.
- **Os testes que são do Linux:** a permissão de arquivo 600 do cofre não existe no Windows (lá
  o app usa o cofre do sistema). Os links simbólicos precisam do modo de desenvolvedor ou de
  administrador.

## 3. Continuar o trabalho numa máquina nova

As conversas do Claude Code ficam no computador onde aconteceram. Para continuar no Windows, o
contexto está no próprio repositório:

- **[decisoes.md](decisoes.md):** todas as decisões, de D1 a D44. As mais recentes são as do
  fim.
- **[roteiro.md](roteiro.md):** as etapas feitas e as que faltam.
- **[README.md](../README.md):** o que o app faz e como usar.
- **Este guia.**

Ao abrir o Claude Code na pasta do projeto, comece com algo assim:

> Leia docs/windows.md, docs/roteiro.md e as últimas decisões de docs/decisoes.md (D38 em
> diante). Estamos continuando o hubagentes no Windows: o próximo passo é [o que você quiser].

**Opcional: as anotações do Claude Code.**

- No Linux, elas ficam em `~/.claude/projects/-home-gabriel-linux/memory/`.
- Copiar essa pasta para o Windows leva as suas preferências: os passos com Terminal e
  Navegador, você mesmo roda o SQL, hospedagem só grátis.
- No Windows, a pasta de cada projeto tem o nome do caminho onde o Claude Code abre, por
  exemplo `C:\Users\<você>\.claude\projects\C--Users-<você>-hubagentes\memory\`.
- O mais simples é pedir ao Claude Code, na primeira conversa, para ler os arquivos copiados e
  guardar o que importa.

### Onde paramos (2026-11-30)

- **Feito:**
  - D38 a D41: orquestração, motores, Desempenho, busca sem conta;
  - D43: os ajustes para o Windows;
  - D44: envio com confirmação, Claude Code e ferramentas no primeiro uso, Tavily principal.
- **Referência para as próximas fases:** [roteiro-conectores-v0.2.md](roteiro-conectores-v0.2.md).
- **A planejar:** a D42, com a Tavily como principal e a configuração guiada das ferramentas.
  Vai ser planejada com o GPT.
- **Pendente:**
  - os testes no Windows (a primeira execução do workflow mostra o que falta);
  - os testes de verdade com o Codex, o Claude Code e uma chave da API do Claude;
  - ligar o Tool Gateway no Codex;
  - a licença;
  - o ícone do app.
