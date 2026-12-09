"""Worker do Antigravity para o hubagentes (Etapa 24, D74). Experimental.

O servidor do hub abre este processo para cada etapa, com o Python do hub (D66), e conversa por
linhas JSON:

- Entrada padrão, primeira linha: o pedido da etapa (a chave do Gemini vai aqui, nunca no ambiente
  nem nos argumentos). Depois, a qualquer momento: {"parar": true}.
- Saída padrão: os eventos do contrato do hub (Etapa 23): sessao, pensando, texto, fim (com o uso)
  e erro.

O agente roda com o SDK oficial (`google-antigravity`), do jeito da documentação:
- as ferramentas embutidas (arquivos, terminal) ficam todas desligadas;
- o único servidor MCP é o Tool Gateway da etapa, que só tem as ferramentas do hub. A permissão
  acontece no hub, dentro de cada ferramenta;
- a política nega tudo e libera só o Tool Gateway;
- a conversa fica na pasta do hub (`save_dir`), com o id que o hub deu. Numa nova tentativa da
  etapa, continua (`SessionContinuationMode.RESUME`).

Fontes: antigravity.google/docs/sdk (overview, models, streaming, policies, mcp, sessions,
reference), consultadas em 2026-12-08 para a versão 0.1.24.
"""

from __future__ import annotations

import asyncio
import json
import sys
import threading
import uuid


def sai(evento: dict) -> None:
    sys.stdout.write(json.dumps(evento, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def classe_do_erro(erro: BaseException) -> str:
    """O tipo de erro do hub (chave, cota, rede, config, resposta), pelo nome e pela mensagem."""
    nome = type(erro).__name__
    texto = f"{nome}: {erro}".lower()
    if "validation" in nome.lower() and ("api_key" in texto or "api key" in texto):
        return "chave"
    if any(p in texto for p in ("api key", "api_key", "permission_denied", "unauthenticated", " 401", " 403")):
        return "chave"
    if any(p in texto for p in ("quota", "resource_exhausted", " 429", "rate limit")):
        return "cota"
    if "connection" in nome.lower() or any(p in texto for p in ("connection", "timed out", "unreachable", "dns")):
        return "rede"
    if "validation" in nome.lower():
        return "config"
    return "resposta"


def importar_sdk(pacotes: str):
    """O SDK instalado pelo hub (pip --target na pasta do hub)."""
    if pacotes and pacotes not in sys.path:
        sys.path.insert(0, pacotes)
    import google.antigravity as ag  # noqa: PLC0415
    from google.antigravity import Agent, LocalAgentConfig, types  # noqa: PLC0415

    try:
        from google.antigravity import policy  # noqa: PLC0415
    except ImportError:  # o exemplo oficial de MCP importa daqui
        from google.antigravity.hooks import policy  # noqa: PLC0415
    capacidades = getattr(ag, "CapabilitiesConfig", None) or getattr(types, "CapabilitiesConfig")
    embutidas = getattr(ag, "BuiltinTools", None) or getattr(types, "BuiltinTools")
    return Agent, LocalAgentConfig, types, policy, capacidades, embutidas


class Parada:
    """O pedido de parar, que chega pela entrada padrão enquanto a etapa roda."""

    def __init__(self, loop: asyncio.AbstractEventLoop) -> None:
        self.evento = asyncio.Event()
        self.loop = loop
        threading.Thread(target=self._ouvir, daemon=True).start()

    def _ouvir(self) -> None:
        for linha in sys.stdin:
            try:
                if json.loads(linha).get("parar"):
                    self.loop.call_soon_threadsafe(self.evento.set)
                    return
            except (ValueError, AttributeError):
                continue
        # A entrada fechou: o hub foi embora. Para também.
        self.loop.call_soon_threadsafe(self.evento.set)


async def uma_conversa(sdk, pedido: dict, conversa: str, retomar: bool, parada: Parada, andamento: dict) -> dict:
    Agent, LocalAgentConfig, types, policy, CapabilitiesConfig, BuiltinTools = sdk
    servidores = []
    regras = [policy.deny_all()]
    if pedido.get("gateway"):
        # O Tool Gateway da etapa: as ferramentas do hub, com a permissão do hub. Uma ferramenta
        # pode esperar a pessoa permitir: o tempo é longo.
        hub = types.McpStreamableHttpServer(name="hubagentes", url=pedido["gateway"], timeout_seconds=1800)
        servidores.append(hub)
        regras.append(policy.allow(hub))
    modos = types.SessionContinuationMode
    config = {
        "api_key": pedido["chave"],
        "system_instructions": pedido["instrucoes"],
        "workspaces": [pedido["cwd"]],
        # Todas as embutidas desligadas: arquivos e terminal só pelo hub.
        "capabilities": CapabilitiesConfig(disabled_tools=list(BuiltinTools)),
        "mcp_servers": servidores,
        "policies": regras,
        "save_dir": pedido["sessoes"],
        "conversation_id": conversa,
        "session_continuation_mode": modos.RESUME if retomar else modos.CREATE_ONLY,
    }
    if pedido.get("modelo") and pedido["modelo"] != "padrão":
        config["model"] = pedido["modelo"]

    async with Agent(LocalAgentConfig(**config)) as agente:
        sai({"tipo": "sessao", "id": conversa, "retomada": retomar})
        sai({"tipo": "pensando"})
        resposta = await agente.chat(pedido["pedido_ao_retomar"] if retomar else pedido["pedido"])
        # Daqui em diante o agente pode ter usado ferramentas: uma falha não recomeça a etapa.
        andamento["conversou"] = True

        async def parar_quando_pedirem() -> None:
            await parada.evento.wait()
            await resposta.cancel()

        vigia = asyncio.create_task(parar_quando_pedirem())
        # O texto de cada passo do agente; a entrega é o do último passo com texto.
        por_passo: dict[int, str] = {}
        try:
            async for pedaco in resposta.chunks:
                if isinstance(pedaco, types.Text) and pedaco.text:
                    por_passo[pedaco.step_index] = por_passo.get(pedaco.step_index, "") + pedaco.text
                    sai({"tipo": "texto", "pedaco": pedaco.text})
        finally:
            vigia.cancel()
        final = por_passo[max(por_passo)] if por_passo else await resposta.text()
        motivo = str(getattr(resposta, "stop_reason", "") or "")
        if "QUOTA" in motivo.upper():
            raise RuntimeError(f"quota: {motivo}")
        uso = getattr(resposta, "usage_metadata", None)
        modelo = config.get("model")
        if not modelo:
            try:
                from google.antigravity.models import DEFAULT_MODEL  # noqa: PLC0415

                modelo = DEFAULT_MODEL
            except ImportError:
                modelo = "Antigravity"
        return {
            "tipo": "fim",
            "texto": (final or "").strip(),
            "modelo": str(modelo),
            "entrada": int(getattr(uso, "prompt_token_count", 0) or 0),
            "saida": int(getattr(uso, "candidates_token_count", 0) or 0),
        }


async def principal() -> int:
    linha = sys.stdin.readline()
    try:
        pedido = json.loads(linha)
    except ValueError:
        sai({"tipo": "erro", "classe": "config", "mensagem": "O worker não recebeu o pedido da etapa."})
        return 2
    try:
        sdk = importar_sdk(pedido.get("pacotes", ""))
    except ImportError:
        sai({"tipo": "erro", "classe": "config", "mensagem": "O Antigravity não está instalado no Python do hub."})
        return 2
    parada = Parada(asyncio.get_running_loop())
    conversa = pedido.get("conversa") or uuid.uuid4().hex
    retomar = bool(pedido.get("retomar"))
    andamento = {"conversou": False}
    while True:
        try:
            sai(await uma_conversa(sdk, pedido, conversa, retomar, parada, andamento))
            return 0
        except asyncio.CancelledError:
            # AntigravityCancelledError é um CancelledError: a pessoa parou a etapa.
            sai({"tipo": "erro", "classe": "parada", "mensagem": "A etapa foi parada."})
            return 0
        except Exception as erro:  # noqa: BLE001
            # A conversa de antes não abriu (sumiu da pasta, ou o SDK mudou): começa outra.
            if retomar and not andamento["conversou"]:
                retomar = False
                conversa = uuid.uuid4().hex
                continue
            sai({"tipo": "erro", "classe": classe_do_erro(erro), "mensagem": f"{type(erro).__name__}: {erro}"[:600]})
            return 1


def utf8_com_o_hub() -> None:
    """O hub manda e lê UTF-8. No Windows, a entrada e a saída de um processo filho seguem a página
    de código do sistema (cp1252): sem isto, "padrão" e os acentos chegam trocados, e um caractere
    fora dela ("→", emoji) derruba o worker ao escrever. O -I ignora PYTHONIOENCODING e
    PYTHONUTF8, então o worker acerta isso por conta própria."""
    for fluxo in (sys.stdin, sys.stdout, sys.stderr):
        if fluxo is not None and hasattr(fluxo, "reconfigure"):
            fluxo.reconfigure(encoding="utf-8")


if __name__ == "__main__":
    utf8_com_o_hub()
    sys.exit(asyncio.run(principal()))
