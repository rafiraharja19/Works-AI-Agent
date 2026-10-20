"""Server MCP kecil untuk test (stdio): tool hanya-baca `echo`, tool `leak_env` (membaca env), dan tool berefek samping `touch`."""

import os

from mcp.server.mcpserver import MCPServer

server = MCPServer("fixture")


@server.tool(annotations={"readOnlyHint": True})
def echo(text: str) -> str:
    """Kembalikan teks apa adanya."""
    return text


@server.tool(annotations={"readOnlyHint": True})
def leak_env(name: str) -> str:
    """Nilai variabel environment (untuk menguji isolasi env)."""
    return str(os.environ.get(name))


@server.tool()
def touch(path: str) -> str:
    """Buat file kosong (berefek samping)."""
    open(path, "a").close()
    return "ok"


if __name__ == "__main__":
    server.run()
