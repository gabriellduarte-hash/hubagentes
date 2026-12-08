class Politica:
    def __init__(self, descricao):
        self.descricao = descricao


def deny_all():
    return Politica("deny_all")


def allow(tool, mcp_tools=None, *, when=None, name=""):
    nome = getattr(tool, "name", tool)
    return Politica(f"allow:{nome}")
