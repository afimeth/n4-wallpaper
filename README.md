# Tessera: interactive three.js wallpaper (proof of concept)

![Tessera screenshot](docs/screenshot.png)

Status: **proof of concept**.

## What it demonstrates

- A real-time, film-styled WebGL scene usable as a live desktop wallpaper or a web page:
  a rotating 4D hypercube (tesseract) projected to 3D above a wet stone floor, obsidian
  slabs in depth layers, drifting dust, and a film post-process (grain, bloom, vignette,
  chromatic aberration, gate weave, letterbox).
- Touch/mouse interaction: drag steers the 4D rotation, tap sends a ripple across the
  floor, pinch/wheel changes focus, long press slows time, double tap hides the HUD.
- A spec-driven build: `SPEC.md` defines one contract per module, and a small driver
  (`tools/gen.py`) asks a local coder LLM to write each module from its contract, then
  runs targeted fix rounds.

## How it works

- `index.html` loads three.js r170 from a CDN via an import map; no build step.
- `js/state.js` holds the shared state; `js/main.js` sets up the renderer, lights, PMREM
  environment and the composer (Render, Bokeh, Bloom, film, Output) and calls each
  module's `update(dt, t)` every frame.
- Modules: `tesseract.js`, `floor.js` (PBR material with shader-injected ripples),
  `shards.js`, `particles.js`, `film.js`, `interaction.js`, `ui.js`.
- Textures live in `assets/`.

## Run it

Serve the folder over HTTP (ES modules do not load from `file://`):

```sh
python3 -m http.server 8000
# open http://localhost:8000/          (with HUD)
# open http://localhost:8000/#wall     (wallpaper mode: no HUD or hint)
```

Keys: `H` toggles the HUD, `Space` taps at the center, `R` resets to the default preset.

## Regenerating modules (optional)

`tools/gen.py` talks to any OpenAI-compatible chat completions server. Copy
`.env.example` to `.env`, fill in your endpoint, then:

```sh
set -a; . ./.env; set +a
python3 tools/gen.py tesseract.js            # write js/tesseract.js from SPEC.md
python3 tools/gen.py film.js --fix "..."     # fix round with an error description
```

`tools/run_all.sh` and `tools/fix_round.sh` replay the generation and fix rounds used for
this demo. Raw model output is written to `tools/log/` (ignored).
