#!/usr/bin/env python3
"""Lean driver: asks an OpenAI-compatible coder LLM to write one module from SPEC.md.
usage: gen.py <module.js> [extra instructions] [--fix "<error text>"]

Configuration (environment variables, see .env.example):
  LLM_BASE_URL  OpenAI-compatible base URL   (default http://127.0.0.1:8080/v1)
  LLM_MODEL     model name                   (default coder)
  LLM_API_KEY   bearer token, if required    (default CHANGE_ME)"""
import json, os, re, subprocess, sys, time, urllib.request, pathlib

BASE_URL = os.environ.get("LLM_BASE_URL", "http://127.0.0.1:8080/v1").rstrip("/")
MODEL = os.environ.get("LLM_MODEL", "coder")
API_KEY = os.environ.get("LLM_API_KEY", "CHANGE_ME")

ROOT = pathlib.Path(__file__).resolve().parent.parent
mod = sys.argv[1]
extra = ""
fix = None
args = sys.argv[2:]
if "--fix" in args:
    i = args.index("--fix"); fix = args[i + 1]; args = args[:i] + args[i + 2:]
extra = " ".join(args)

spec = (ROOT / "SPEC.md").read_text()
m = re.search(r"### js/%s.*?(?=\n### |\n## )" % re.escape(mod), spec, re.S)
section = m.group(0)
head = spec.split("## Module contracts")[0]
statejs = (ROOT / "js/state.js").read_text()
calls = "\n".join(l for l in (ROOT / "js/main.js").read_text().splitlines() if mod.replace(".js", "") in l or "create" in l and mod[:4] in l.lower())

system = ("You are a senior graphics engineer. Output ONLY one complete JavaScript ES module file inside a single ```js code block. "
          "three@0.170.0, `import * as THREE from 'three'` (addons from 'three/addons/...'), no other libraries, no TypeScript. "
          "Reuse temp objects; no allocations inside update(). GLSL: float literals with a dot (1.0), declare every uniform/varying.")
user = f"""Project context:\n{head}\n\nShared state module (js/state.js, import it only if needed via './state.js'; main.js passes `state` in):\n```js\n{statejs}```\n
How main.js calls your module:\n```js\n{calls}\n```\n
Write js/{mod} implementing EXACTLY this contract:\n{section}\n{extra}"""
if fix:
    cur = (ROOT / "js" / mod).read_text()
    user += f"\n\nThe current file is below. It has this problem:\n{fix}\nReturn the corrected complete file.\n```js\n{cur}\n```"

body = {"model": MODEL, "temperature": 0.2, "max_tokens": 7000, "stream": True,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
req = urllib.request.Request(f"{BASE_URL}/chat/completions", json.dumps(body).encode(),
                             {"Content-Type": "application/json", "Authorization": f"Bearer {API_KEY}"})
t0 = time.time(); out = []; first = None
with urllib.request.urlopen(req, timeout=3600) as r:
    for line in r:
        line = line.decode().strip()
        if not line.startswith("data:") or line.endswith("[DONE]"):
            continue
        d = json.loads(line[5:])
        c = d["choices"][0]["delta"].get("content") or ""
        if c and first is None:
            first = time.time() - t0
        out.append(c)
text = "".join(out)
dt = time.time() - t0
(ROOT / "tools/log").mkdir(exist_ok=True)
(ROOT / f"tools/log/{mod}.{int(t0)}.md").write_text(text)
blocks = re.findall(r"```(?:js|javascript)?\n(.*?)```", text, re.S)
if not blocks:
    print(f"[{mod}] NO CODE BLOCK ({dt:.0f}s)"); sys.exit(2)
code = max(blocks, key=len)
(ROOT / "js" / mod).write_text(code)
chk = subprocess.run(["node", "--check", "--input-type=module"], input=code, text=True, capture_output=True)
ntok = len(text) / 3.6
print(f"[{mod}] {len(code.splitlines())} lines, ttft {first or 0:.0f}s, total {dt:.0f}s (~{ntok/max(dt-(first or 0),1):.1f} tok/s), syntax: {'OK' if chk.returncode == 0 else chk.stderr.strip()[:400]}")
