# WebVideo

WebVideo is an open, browser-native format and reference runtime for interactive video (`webvideo.json`). It composes native browser visuals (`html`, `svg`, `image`, `video`) with Web Audio, multi-track captions, vector camera moves, vector attention effects, chapters, cuts, stage interactions, and localized manifests on one master clock. See [README.md](README.md) for the repository map, [SPEC.md](SPEC.md) and [schemas/webvideo.v1.json](schemas/webvideo.v1.json) for the canonical contract, [packages/player/README.md](packages/player/README.md) for the reference player, and [site/README.md](site/README.md) for `webvideo.dev`.

## Architecture

- **Single source of truth.** `SPEC.md`, `schemas/webvideo.v1.json`, and `src/contracts.ts` own the WebVideo contract. `scripts/build-packages.mjs` bundles zero-dependency browser/Node distributions into `packages/player/` (`@webvideo/player`) and `packages/play/` (`@webvideo/play`). Generated outputs (`packages/*/player.js`, `packages/*/embed.js`, `packages/*/play.js`, `packages/*/LICENSE`, `packages/player/index.html`, `packages/player/lib/`, and `packages/player/schema.json`) are `.gitignore`d and rebuilt by `npm run build`—change `src/` or `schemas/` and run `npm run build`.
- **Authoring-tool & domain neutrality.** Keep `src/**`, `schemas/webvideo.v1.json`, `SPEC.md`, and packed `@webvideo/*` modules 100% free of authoring-tool identifiers (no SlideVideo, Slidev, Reveal, Marp, PowerPoint, Excalidraw, Mermaid, TTS, or LLM vocabulary—enforced by `tests/manifest.test.mjs`) and free of hardcoded `webvideo.dev` runtime URLs so `@webvideo/player` can be self-hosted on any origin without external requests.
- **Deterministic master clock.** All `start_ms`, `end_ms`, and `at_ms` timestamps use half-open `[start_ms, end_ms)` intervals (holding the final visual frame at `duration_ms`). Seeking to any timestamp `t` must deterministically reconstruct visual, camera, effect, and audio state. Animated `kind: "html"` views must compute motion deterministically from `webvideo:step`'s `elapsedMs` and await `document.fonts.ready` before answering `webvideo:measure`.
- **Deep modules, zero legacy shims.** Do not add migration helpers, dual-schema unions, or backward-compatibility aliases unless explicitly requested. Replace obsolete contracts directly, model invariants in TypeScript types and JSON Schema, and compare at least two structural options before non-trivial contract changes.
- **Enterprise SWG hygiene (`site/`).** `webvideo.dev` must remain categorized under `Information Technology` across corporate Secure Web Gateways. Never add `llms.txt` or AI/LLM/GenAI/TTS terminology to `site/` pages (`site/build.mjs` fails the build on restricted terms across all emitted HTML).

## Execution and token discipline

- **Skip unrequested ceremonies.** Work directly on local, reversible changes without writing unrequested plans or worklists.
- **Read only what answers the question.** Locate the relevant symbol or heading with `rg`, then read the matching lines and enough surrounding code to understand them. Reuse earlier excerpts unless the file changed or more context is needed.
- **Limit routine tool output to 1,000 tokens per call.** Filter command and web search results before returning them to the main thread. Keep full build and test logs in temporary files and return the exit status, a short summary and relevant failures.
- **Guard the main context window.** Never read PNG, JPEG, or WebP screenshots/thumbnails or large generated `webvideo.json` manifests into the main thread. Query JSON fields with `node -e` or `jq`. Delegate Playwright visual checks, screenshot inspection, and `ffmpeg`/`ffprobe` probes to `verifier` ([.agents/agents/verifier/agent.md](.agents/agents/verifier/agent.md) in Antigravity; [.codex/agents/verifier.toml](.codex/agents/verifier.toml) in Codex). Never spawn `self` for verification.
- **Preview servers.** Bind local preview servers to `0.0.0.0` on standard browser-safe HTTP ports such as `8080` or `4173` (avoid browser-restricted ports like `4190`). Restart `vitepress preview` after `npm run site:build` so it serves the fresh `site/.vitepress/dist/` tree.
- **Verify once per edit batch.** Finish related edits before building or testing. Reuse passing checks when inputs are unchanged.
- **Respect delivery boundaries.** A review returns findings only. Implementation stops at local changes unless the user authorizes commits, pushes, PRs, releases, or deployments. Branch PRs cleanly from `origin/main` in `webvideo-dev/webvideo`.

## Development commands

Requires Node.js 22+:

```sh
npm ci --ignore-scripts
npm --prefix site ci --ignore-scripts
npm run build
npm test
npm run site:build
```

Preview an example or the documentation site locally:

```sh
node packages/play/play.js ./examples/totality --host 0.0.0.0 --port 8080
npm --prefix site run preview -- --host 0.0.0.0 --port 4173
```

## Verification

- **Test organization.** Add a case only when it catches a meaningful failure that existing checks miss. Use the matching manifest, timeline, player, isolation, or CLI suite and share fixtures through `tests/helpers/`. Name tests for observable behavior. Keep issue numbers and review history in commits.
- **Docs or comments only (`README.md`, `**/README.md`).** Read the edited text and `git diff` (run `npm test` if `SPEC.md` changed, and `npm run site:build` if `site/*.md` changed).
- **Runtime, schema, packaging, or example changes (`src/`, `schemas/`, `scripts/`, `examples/`).** Run `npm run build && npm run inventory:verify && npm test && npm run site:build` so TypeScript compilation, zero-dependency rolldown bundling, tarball file-list assertions, offline bundle inventory & SHA-256 checks, launcher smoke tests, Ajv schema validation of all examples, offline E2E acceptance tests, and the SWG HTML check all pass (exit code 0). After editing any example asset or HTML view, run `npm run inventory:sync` so `files[]` stays complete and deterministic (never hand-maintain file hashes).
- **Player UI, effects, or HTML view changes.** Also verify behavior in headless Chromium (`/usr/bin/chromium`) via `verifier` or a concise non-image DOM/console assertion script checking for zero `pageerror`s and zero HTTP 4xx/5xx responses.

## Before a PR

Run `git fetch origin && git rebase origin/main` right before pushing or opening a PR, and re-run `npm run build && npm test && npm run site:build` if `origin/main` advanced. Do not edit `CHANGELOG.md` in PRs; `scripts/release.mjs` generates each release section from commit titles at release time.

Update only the documentation whose documented surface changed:

- **Format contract, schema, or `postMessage` bridge.** Update [SPEC.md](SPEC.md) and [schemas/webvideo.v1.json](schemas/webvideo.v1.json).
- **Player UI, `<webvideo-player>` attributes/methods/events, or keyboard shortcuts.** Update [packages/player/README.md](packages/player/README.md) and [site/player.md](site/player.md) (or [site/embed.md](site/embed.md)).
- **`@webvideo/play` CLI flags or server behavior.** Update [packages/play/README.md](packages/play/README.md) and [site/cli.md](site/cli.md).
- **Examples.** Update [examples/README.md](examples/README.md) or [site/examples.md](site/examples.md) (and keep post-deploy smoke-check paths in `bitbeamer/webvideo-internal`'s `.github/workflows/deploy-webvideo.yml` aligned when adding/removing hosted site examples).

## Releases and deployment

- **npm packages (`@webvideo/player`, `@webvideo/play`).** Trigger `.github/workflows/release.yml` on `webvideo-dev/webvideo` (`main`) with `patch`, `minor`, `major`, or an explicit `version`; it bumps versions, generates the `CHANGELOG.md` section from commits since the last `v*` tag, builds, tests, commits, tags `v*`, and dispatches `.github/workflows/publish.yml` against that tag (which runs `npm ci --ignore-scripts && npm run build` and publishes with npm Trusted Publishing; manual `v*` tag pushes also trigger `publish.yml`).
- **`https://webvideo.dev/` deployment.** Trigger `.github/workflows/deploy-webvideo.yml` on `bitbeamer/webvideo-internal` (`main`), which checks out `webvideo-dev/webvideo`, runs `build` + `test` + `site:build`, syncs S3 + CloudFront, and verifies HTTPS, MIME types, and `Access-Control-Allow-Origin: *`.
