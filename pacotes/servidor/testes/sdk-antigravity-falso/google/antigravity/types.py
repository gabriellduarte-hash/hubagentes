import asyncio
import enum
from dataclasses import dataclass, field


class BuiltinTools(enum.Enum):
    VIEW_FILE = "view_file"
    CREATE_FILE = "create_file"
    EDIT_FILE = "edit_file"
    RUN_COMMAND = "run_command"


@dataclass
class CapabilitiesConfig:
    enabled_tools: list | None = None
    disabled_tools: list | None = None


class SessionContinuationMode(enum.Enum):
    RESUME = "resume"
    CREATE_OR_RESUME = "create_or_resume"
    CREATE_ONLY = "create_only"


class StopReason(enum.Enum):
    UNSPECIFIED = "STOP_REASON_UNSPECIFIED"
    QUOTA_EXHAUSTED = "QUOTA_EXHAUSTED"


@dataclass
class McpStreamableHttpServer:
    name: str
    url: str
    headers: dict | None = None
    timeout_seconds: int | None = None


@dataclass(frozen=True)
class StreamChunk:
    step_index: int
    text: str


class Text(StreamChunk):
    pass


class Thought(StreamChunk):
    pass


@dataclass
class ToolCall:
    name: str
    args: dict = field(default_factory=dict)


@dataclass
class UsageMetadata:
    prompt_token_count: int = 0
    candidates_token_count: int = 0


class AntigravityCancelledError(asyncio.CancelledError):
    pass
