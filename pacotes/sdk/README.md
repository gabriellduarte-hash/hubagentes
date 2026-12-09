# @hubagentes/sdk

O SDK do hubagentes (Etapa 14, D80): o que quem cria agentes, skills, ferramentas e integrações
usa. O guia passo a passo está em [docs/sdk.md](../../docs/sdk.md); o formato dos pacotes, em
[docs/hps.md](../../docs/hps.md).

- `src/criar.ts`: os modelos prontos (`hubagentes criar`).
- `src/pasta.ts`: ler e conferir pacotes como o hub confere (`hubagentes validar`).
- `src/testar.ts`: o simulador do hub (`hubagentes testar`).
- `src/hubpkg.ts`: o `.hubpkg`, a assinatura e a chave (`hubagentes empacotar`, `hubagentes chave`).
- `src/isolado.ts`: como o código dos pacotes roda, com as barreiras da Etapa 13. O hub e o
  simulador usam o mesmo arquivo.
- `modelo/hubagentes-mcp.mjs`: o ajudante de servidor MCP que o `criar` copia para dentro de
  cada tool e integration (sem dependências; os tipos em `hubagentes-mcp.d.mts`).

O SDK não depende do painel e não dá acesso ao banco, ao cofre nem aos arquivos do hub.
