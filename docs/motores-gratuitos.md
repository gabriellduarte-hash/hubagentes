# Motores gratuitos e conectores (pesquisa de 2026-11-24)

Fotografia do que estava disponível de graça quando a decisão D11 foi tomada. **Planos
gratuitos mudam com frequência**: confira as fontes antes de confiar nos números. O Groq saiu do
hub em 2026-12-21 (D132); a linha dele fica aqui como registro da pesquisa.

## Motores que o usuário liga com uma conta gratuita

| Provedor | Como conecta | Limite gratuito (2026-11-24) | Observação |
|---|---|---|---|
| OpenRouter | botão "Conectar conta" (OAuth PKCE) | modelos `:free`: 20 pedidos por minuto; 50 por dia, ou 1.000 por dia com 10 créditos comprados | o endpoint `GET /api/v1/key` informa o uso do dia; 11 modelos grátis no teste |
| Gemini (Google AI Studio) | chave gratuita colada, sem cartão | aparece no AI Studio, varia por modelo e projeto | no gratuito, o Google usa o conteúdo para melhorar os produtos |
| Groq | chave gratuita colada | por modelo; ex.: 1.000 pedidos e 200 mil tokens por dia no gpt-oss-120b | só modelos abertos |
| Puter.js | login com conta Puter | cota mensal do próprio usuário | depende de um terceiro e só funciona com a página aberta; não adotado por enquanto |

API de Claude e de OpenAI não têm plano gratuito.

## Atualização de 2026-11-25: mais IAs e o que travou o primeiro teste

O primeiro teste do Gabriel com o OpenRouter não funcionou. Ele conectou a conta, mas nenhum
personagem tinha IA escolhida, e a etapa ficou esperando o modo manual. Isso levou à IA da
equipe (D25).

Na mesma conferência apareceu a pegadinha dos modelos grátis do OpenRouter: se a privacidade
da conta não permite modelos que treinam com os dados, eles respondem 404 "No endpoints found
matching your data policy". Hoje todo provedor grátis desses modelos pode treinar, então a
pessoa precisa permitir em <https://openrouter.ai/settings/privacy>. A tela avisa antes, e o
erro vira essa explicação com o link.

O OpenRouter também tem o roteador `openrouter/free`, que sorteia um modelo grátis disponível
entre os que atendem o pedido (ferramentas, saída estruturada, imagem). Ele virou o modelo
recomendado do OpenRouter.

IAs novas (todas no formato de chat da OpenAI; com o hub, as chamadas saem dele, então o CORS
não importa):

| IA | Como conecta | Grátis? | Observação |
|---|---|---|---|
| GitHub Models | token do GitHub com a permissão Models (somente leitura) | prévia grátis, limites diários baixos por modelo | `https://models.github.ai/inference/chat/completions`; catálogo em `/catalog/models` |
| Mistral | chave do console | plano Experiment grátis, com verificação por telefone | os pedidos do plano grátis podem treinar os modelos |
| Ollama | sem chave, no próprio computador | sem cota | `http://localhost:11434/v1`; precisa baixar um modelo (`ollama pull qwen3`) |
| OpenAI | chave da plataforma | não: precisa de crédito | a assinatura do ChatGPT não vale para a API |
| Cerebras | não adotada | sem plano grátis permanente: o teste pede cartão e expira em 30 dias | |

Fontes desta atualização:
[roteador grátis do OpenRouter](https://openrouter.ai/docs/guides/routing/routers/free-router),
[erro de política de dados (explicação de terceiros)](https://www.truefoundry.com/blog/openrouter-free-models-whats-actually-free-and-what-it-costs-you),
[GitHub Models: API de inferência](https://docs.github.com/en/rest/models/inference),
[GitHub Models: limites da prévia](https://docs.github.com/en/github-models/use-github-models/prototyping-with-ai-models),
[Mistral: plano Experiment](https://help.mistral.ai/en/articles/450104-how-can-i-try-the-api-for-free-with-the-experiment-plan),
[Cerebras: limites](https://inference-docs.cerebras.ai/support/rate-limits),
[@napi-rs/keyring](https://www.npmjs.com/package/@napi-rs/keyring).

## Teste no navegador (CORS)

Chamadas feitas de uma página em `http://localhost:4399`, sem chave válida, só para ver se o
navegador consegue ler a resposta:

| Chamada | Resultado |
|---|---|
| OpenRouter `GET /api/v1/models` (público) | legível, 200 (470 modelos, 11 grátis) |
| OpenRouter `POST /api/v1/chat/completions` | legível, 401 |
| OpenRouter `POST /api/v1/auth/keys` | legível, 400 |
| Gemini `POST /v1beta/models/...:generateContent` | legível, 400 (chave inválida) |
| Gemini `GET /v1beta/models` | legível, 400 |
| Gemini `POST /v1beta/openai/chat/completions` | legível, 400 |
| Groq `POST /openai/v1/chat/completions` | legível, 401 |
| Groq `GET /openai/v1/models` | legível, 401 |

Conclusão: os três aceitam chamada direta do navegador e falam o formato de chat da OpenAI
(`/chat/completions`, `choices[0].message.content`).

No teste da etapa 1, também em 2026-11-24:

- uma chave inválida do Gemini voltou com 400 e virou "A chave não foi aceita";
- um código de login inválido do OpenRouter voltou com 400, "Invalid code";
- a lista pública do OpenRouter tinha 470 modelos, 14 deles grátis.

## Detalhes técnicos usados

- **OpenRouter OAuth PKCE:**
  - Login: `https://openrouter.ai/auth?callback_url=...&code_challenge=...&code_challenge_method=S256`, com os opcionais `limit`, `expiration` e `key_label`.
  - O `code` volta na query da página.
  - Troca: `POST https://openrouter.ai/api/v1/auth/keys` com `{ code, code_verifier, code_challenge_method: "S256" }`, que devolve `{ key }`. O código vale 10 minutos.
  - `localhost` funciona em qualquer porta; online, a página precisa estar em https.
- **OpenRouter:**
  - Cabeçalhos opcionais `HTTP-Referer` e `X-OpenRouter-Title`.
  - Modelos grátis: o id termina em `:free` e o preço é `"0"`.
- **Gemini:** cabeçalho `x-goog-api-key`. A lista de modelos traz `supportedGenerationMethods`. Também há o formato compatível com OpenAI em `/v1beta/openai`.
- **Groq:** base `https://api.groq.com/openai/v1`, com `Authorization: Bearer`.

**Segurança.** A documentação do OpenRouter recomenda não guardar a chave em localStorage,
sessionStorage, IndexedDB ou cookie legível. Daí a decisão de deixar a chave só na memória
por padrão (D11).

## Conectar o hub dentro da IA do usuário (conector MCP remoto)

| IA | Conector personalizado (2026-11-24) |
|---|---|
| Claude | por URL, inclusive no plano Free (1 conector); planos pagos permitem mais |
| ChatGPT | só nos planos pagos (Plus, Pro, Business); as fontes divergem e o fluxo mudou em 2026 |
| App do Gemini | em liberação em 2026: conta pessoal, 18+, por enquanto nos EUA |

Exige um servidor MCP na internet com OAuth. Opções gratuitas:

- **Supabase** (escolhido, D12): Edge Function `/mcp`, Supabase Auth como servidor OAuth 2.1 com registro dinâmico de clientes, Postgres para os dados.
- **Cloudflare Workers**: 100 mil pedidos por dia no plano grátis, Durable Objects com SQLite e biblioteca OAuth 2.1 pronta.

## Fontes

- [Claude: conector personalizado (planos)](https://claude.com/docs/connectors/custom/remote-mcp)
- [ChatGPT MCP: setup, planos e limites](https://coworker.ai/blog/chatgpt-mcp)
- [ChatGPT developer mode e Apps SDK](https://www.usecarly.com/blog/chatgpt-mcp/)
- [Conectores MCP no app do Gemini](https://tempreon.com/guides/add-mcp-server-to-gemini)
- [Gemini: conectores MCP personalizados](https://docstash.ai/blog/gemini-custom-mcp-connectors)
- [Limites das APIs gratuitas (2026)](https://freellmapi.co/free-llm-api-rate-limits)
- [APIs gratuitas: limites e pegadinhas](https://continuumcode.ai/guides/free-llm-api/)
- [OpenRouter OAuth PKCE](https://openrouter.ai/docs/use-cases/oauth-pkce)
- [OpenRouter: visão geral da API](https://openrouter.ai/docs/api-reference/overview)
- [OpenRouter: limites](https://openrouter.ai/docs/api-reference/limits)
- [Gemini API: generateContent](https://ai.google.dev/api/generate-content)
- [Gemini API: modelos](https://ai.google.dev/api/models)
- [Groq: compatibilidade com OpenAI](https://console.groq.com/docs/openai)
- [Puter.js: modelo user-pays](https://docs.puter.com/user-pays-model/)
- [Supabase: servidores MCP próprios](https://supabase.com/docs/guides/ai-tools/byo-mcp)
- [Supabase Auth como provedor OAuth 2.1](https://supabase.com/blog/oauth2-provider)
- [Cloudflare: servidor MCP remoto](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/)
- [Cloudflare Workers: limites](https://developers.cloudflare.com/workers/platform/limits)
