"""Biner CLI palsu: JSON-RPC per baris lewat stdio. Teks giliran memilih skenario. Tidak memakai jaringan."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time

SESSION_ID = "fake-session-1"


def emit(message: dict) -> None:
    sys.stdout.write(json.dumps(message) + "\n")
    sys.stdout.flush()


def event(event_type: str, **data) -> None:
    emit({"method": "event", "params": {"type": event_type, "data": data}})


def read() -> dict:
    line = sys.stdin.readline()
    if not line:
        raise SystemExit(0)
    return json.loads(line)


def turn(text: str, state: dict) -> None:
    name, _, argument = text.partition(":")
    if name == "permission":
        event("tool_started", call_id="c1", name="shell", kind=argument, input={"command": "dir"})
        emit({"id": 900, "method": "permission", "params": {"request_id": "p1", "kind": argument, "call_id": "c1"}})
        reply = read()
        while reply.get("id") != 900:
            reply = read()
        event("text_delta", text=reply["result"]["decision"])
    elif name == "ask":  # permintaan izin Bash berurutan dengan name + input, seperti CLI nyata; "say x" = teks, "tool X" = tool_started, "use X" = izin alat lain
        for index, command in enumerate(argument.split("|")):
            if command.startswith("say "):
                event("text_delta", text=command[4:] + " ")
                continue
            if command.startswith("tool "):  # alat yang diizinkan CLI sendiri: hanya terlihat sebagai ``tool_started``
                event("tool_started", call_id=f"c{index}", name=command[5:], kind="other", input={})
                continue
            kind, tool, data = ("other", command[4:], {}) if command.startswith("use ") else ("shell", "Bash", {"command": command})
            emit({"id": 910 + index, "method": "permission", "params": {"request_id": f"p{index}", "kind": kind, "name": tool, "call_id": f"c{index}", "input": data}})
            reply = read()
            while reply.get("id") != 910 + index:
                reply = read()
            event("text_delta", text=reply["result"]["decision"] + " ")
    elif name == "unknown_method":
        emit({"id": 901, "method": "fs/write_text_file", "params": {}})
        time.sleep(60)
    elif name == "garbage":
        sys.stdout.write("not json\n")
        sys.stdout.flush()
        time.sleep(60)
    elif name == "huge":
        sys.stdout.write("x" * (2 * 1024 * 1024) + "\n")
        sys.stdout.flush()
        time.sleep(60)
    elif name == "deep":
        sys.stdout.write('{"a":' * 100 + "1" + "}" * 100 + "\n")
        sys.stdout.flush()
        time.sleep(60)
    elif name == "flood":
        for _ in range(int(argument)):
            event("text_delta", text=".")
    elif name == "hang":
        time.sleep(60)
    elif name == "stall":  # satu baris lalu diam: untuk Stop di tengah giliran
        event("text_delta", text=f"{os.getpid()}\n")
        time.sleep(60)
    elif name == "usage":
        event("usage", input_tokens=12, output_tokens=3, cached_tokens=5, cache_write_tokens=2)
        event("text_delta", text=argument)
    elif name == "crash":
        raise SystemExit(1)
    elif name == "spawn":
        child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL)
        event("text_delta", text=str(child.pid))
        time.sleep(60)
    elif name == "pid":
        event("text_delta", text=str(os.getpid()))
    elif name == "env":
        event("text_delta", text=json.dumps(dict(os.environ)))
    elif name == "state":
        event("text_delta", text=json.dumps(state))
    elif name == "fail":
        event("error", code="quota_exhausted", message="raw detail " + argument)
    else:
        event("text_delta", text=text)
    event("turn_done", reason="completed")


def main() -> None:
    if "--version" in sys.argv:
        print(sys.argv[sys.argv.index("--version") + 1])
        return
    state: dict = {}
    while True:
        message = read()
        if message.get("method") == "initialize":
            state = message["params"]
            emit({"id": message["id"], "result": {"session_id": state.get("resume_id") or SESSION_ID}})
        elif message.get("method") == "turn":
            turn(message["params"]["text"], state)


if __name__ == "__main__":
    main()
