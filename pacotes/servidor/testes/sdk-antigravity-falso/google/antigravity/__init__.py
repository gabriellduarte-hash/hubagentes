"""Um SDK do Antigravity de mentira, para testar o worker do hub (Etapa 24) sem a internet.

Segue a forma da documentação da versão 0.1.24 (Agent, LocalAgentConfig, types, policy,
CapabilitiesConfig, BuiltinTools) e grava a configuração que o worker montou em STUB_REGISTRO.
STUB_LENTO=1: a resposta só termina quando cancelada. Retomar uma conversa que não existe em
save_dir dá erro, como no SDK.
"""

import asyncio
import json
import os

from . import policy, types
from .types import BuiltinTools, CapabilitiesConfig

__all__ = ["Agent", "LocalAgentConfig", "types", "policy", "BuiltinTools", "CapabilitiesConfig"]


class LocalAgentConfig:
    def __init__(self, **kw):
        self.kw = kw


def _registrar(dados):
    caminho = os.environ.get("STUB_REGISTRO")
    if caminho:
        with open(caminho, "a", encoding="utf-8") as f:
            f.write(json.dumps(dados, ensure_ascii=False) + "\n")


class Resposta:
    def __init__(self, prompt):
        self.prompt = prompt
        self.cancelada = asyncio.Event()
        self.usage_metadata = types.UsageMetadata(prompt_token_count=12, candidates_token_count=5)
        self.stop_reason = types.StopReason.UNSPECIFIED

    @property
    def chunks(self):
        return self._chunks()

    async def _chunks(self):
        yield types.Thought(step_index=0, text="pensando")
        yield types.Text(step_index=0, text="Vou conferir. ")
        yield types.ToolCall(name="ler_arquivo", args={"caminho": "a.txt"})
        if os.environ.get("STUB_LENTO") == "1":
            await self.cancelada.wait()
            _registrar({"cancelada": True})
            raise types.AntigravityCancelledError()
        yield types.Text(step_index=1, text="Resposta final: ")
        yield types.Text(step_index=1, text=self.prompt[:22])

    async def text(self):
        return "texto inteiro"

    async def cancel(self):
        self.cancelada.set()


class Agent:
    def __init__(self, config):
        self.config = config

    async def __aenter__(self):
        kw = self.config.kw
        arquivo = os.path.join(kw["save_dir"], kw["conversation_id"])
        modo = kw["session_continuation_mode"]
        if modo == types.SessionContinuationMode.RESUME and not os.path.exists(arquivo):
            raise RuntimeError("conversation not found")
        open(arquivo, "a").close()
        _registrar(
            {
                "api_key": kw["api_key"],
                "system_instructions": kw["system_instructions"],
                "workspaces": kw["workspaces"],
                "desligadas": sorted(t.value for t in kw["capabilities"].disabled_tools),
                "mcp": [(s.name, s.url, s.timeout_seconds) for s in kw["mcp_servers"]],
                "politicas": [p.descricao for p in kw["policies"]],
                "save_dir": kw["save_dir"],
                "conversation_id": kw["conversation_id"],
                "modo": modo.value,
                "model": kw.get("model"),
                "gemini_no_ambiente": os.environ.get("GEMINI_API_KEY"),
            }
        )
        return self

    async def __aexit__(self, *erro):
        return False

    async def chat(self, prompt):
        _registrar({"prompt": prompt})
        return Resposta(prompt)
