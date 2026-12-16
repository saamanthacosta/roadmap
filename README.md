# Study Roadmap Generator

[![CI](https://github.com/saamanthacosta/roadmap/actions/workflows/ci.yml/badge.svg)](https://github.com/saamanthacosta/roadmap/actions/workflows/ci.yml)

A chat interface where you describe a study topic and an LLM returns a roadmap you can explore as an interactive graph.

**Status: the chat UI streams real replies from OpenAI, Anthropic and any OpenAI-compatible endpoint, validates each completed reply against the roadmap JSON contract, and renders valid replies as an interactive graph with clickable study cards.** The composer can send, stream token-by-token and abort; a reply that does not validate stays readable as text with a plain-language fallback notice. The same adapters can also run through an optional Lambda streaming proxy, which keeps provider keys server-side and gives the browser only a revocable token. See [Status & Roadmap](#status--roadmap) for exactly what works today.

| | |
|---|---|
| **Stack** | React 19, TypeScript, Vite 8, Tailwind CSS v3 |
| **Package manager** | pnpm |
| **LLM access** | Browser → provider directly, or browser → Lambda Function URL proxy → provider; SSE in both cases |
| **Backend** | Optional: SAM-deployed Lambda Function URL proxy (`infra/`, ROADMAP-4). No persistence and no API Gateway |
| **Deployment** | Multi-stage Dockerfile → nginx static image (Easypanel or any Docker host), plus GitHub Actions → GitHub Pages on every green push to `main` ([details](#github-pages-deployment)) |
| **CI** | GitHub Actions gates every push and PR in order: lint → typecheck → unit → e2e → a11y, then the informational report ([details](#continuous-integration)) |

---

## LLM integration

This is the part most likely to get lost, so it is written down before any code exists.

### Where the API key comes from

**You paste it in the UI.** A settings panel asks for your provider, your API key (or proxy token), a base URL and a model. The four fields are stored in `localStorage` under a single versioned key (`roadmap.llm.settings.v1`, schema version `1`). Without the proxy they are sent only to the provider you chose; with the proxy, the only browser credential is the proxy token.

The persistence contract (ROADMAP-17):

- **Round-trip:** Save normalizes and writes provider, key/token, base URL and model; reloading restores all four. Save leaves the modal open, so the check is Save → close → reload.
- **Test configuration:** a secondary button beside Save sends one tiny streaming request using the *draft* provider, key, model and Base URL, so unsaved edits can be checked before saving. It has its own ~12 s budget (the transport's 60 s only bounds connection/headers), aborts on close/edit/Clear key, and reports the resolved model and elapsed time on success or the same cause-specific hint as the in-chat error card on failure. A successful test never saves, never clears the dirty cue, and stays visible when Save is pressed afterwards.
- **Fallbacks:** corrupt JSON, a missing/unknown `version`, an unknown provider id or missing fields fall back to registry defaults without throwing. A payload written by an earlier build with the same `v1` key still loads.
- **Plaintext caveat:** the key is stored in plaintext `localStorage` (see [Security notes](#security-notes--read-before-pasting-a-real-key)). Clearing the key persists immediately.
- **Write failures / private mode:** when storage is blocked, absent or full, settings stay in memory for the session and the panel shows a non-blocking "won't persist in this browser" notice; nothing crashes.
- **Cross-tab:** a `storage` event for this key makes other open tabs adopt the new settings without a reload. A tab with an unsaved draft reconciles field-by-field: it keeps the fields the user edited, adopts the untouched ones (e.g. a key cleared or base URL changed elsewhere) and shows a "settings changed in another tab" notice. Same-tab saves and unrelated storage keys raise no notice.

```
┌──────────────────────────────────────────────────────────────┐
│  Chat UI                                                     │
│                                                              │
│  ┌─ Settings ─────────────────────────────────┐              │
│  │ Provider   [ OpenAI        ▾ ]             │              │
│  │ Key/token  [ ••••••••••••••••  ]            │──┐           │
│  │ Base URL   [ https://api...   ]  (editable) │  │ localStorage
│  │ Model      [ gpt-4o-mini     ▾ ]           │  │           │
│  └────────────────────────────────────────────┘  ▼           │
│                                        roadmap.llm.          │
│                                        settings.v1           │
└──────────────────────────────────────────────────────────────┘
         │
         │  fetch + ReadableStream (SSE), AbortSignal
         ├─────────────── direct (key in this browser) ──────────▶ provider
         │
         └── optional proxy token ─▶ /<provider>/v1 ─▶ Lambda ─▶ provider
                                             (key in Secrets Manager)
```

No key is committed, no key is read from `.env`, and changing keys never requires a rebuild.

The Base URL field is editable for **every** provider, not just the OpenAI-compatible one. An empty value falls back to the registry default on save. To use the proxy, paste the Function URL plus `/openai/v1`, `/anthropic/v1` or `/compat/v1`, and paste the proxy token in the key field. See [Optional Lambda proxy](#optional-lambda-proxy).

### Providers

Three adapters ship at launch behind one interface. Chat code never branches on vendor.

| Provider | Default endpoint | Streaming | Base URL in UI | Key |
|---|---|---|---|---|
| **OpenAI** | `https://api.openai.com/v1/chat/completions` | SSE (`stream: true`) | Editable — point it at `/openai/v1` on the proxy | Required |
| **Anthropic** | `https://api.anthropic.com/v1/messages` | SSE (`stream: true`) | Editable — point it at `/anthropic/v1` on the proxy | Required |
| **OpenAI-compatible** | Any base URL you supply (defaults to Ollama at `http://localhost:11434/v1`) | SSE (`stream: true`) | Editable — point it at `/compat/v1` on the proxy | Optional (local endpoints) |

The OpenAI-compatible adapter is what makes "some other defaults" cheap: Groq, OpenRouter, Together, LM Studio and Ollama all speak the OpenAI schema, so they are reachable by entering a base URL — no new code.

Direct browser calls to Anthropic need `anthropic-dangerous-direct-browser-access: true` for CORS. The proxy strips that header and adds the server-side `x-api-key`, so the same adapter works through either path.

Adapters are registered in a single registry (`src/services/llm/registry.ts`). Look one up by id and call `stream(...)` — nothing branches on vendor:

```ts
interface LLMProvider {
  id: string            // 'openai' | 'anthropic' | 'openai-compatible' | ...
  label: string
  defaultBaseUrl: string
  defaultModel: string
  requiresApiKey: boolean
  // config is injected per call; adapters read no settings panel, localStorage or env
  stream(req: ChatRequest, config: ProviderConfig, signal: AbortSignal): AsyncIterable<StreamDelta>
}

const provider = getProvider('openai') // unknown id → typed ProviderError
for await (const delta of provider.stream(request, { apiKey, model }, signal)) {
  // append delta.text
}
```

`ProviderConfig` is `{ apiKey?, baseUrl?, model? }`; anything omitted falls back to the registry metadata defaults. Adding a fourth provider means one adapter file plus one entry in `providerRegistry` — nothing in the chat components changes.

### Streaming

Every response streams token-by-token over SSE parsed from a `ReadableStream`. This is a hard requirement, not a nice-to-have:

- The first token is visible before the model has finished writing.
- Deltas are buffered to one UI update per animation frame, so fast models do not cause re-render storms.
- A **Stop** button aborts via `AbortController`; the partial reply is kept and marked *stopped*, never shown as an error.
- Failures render as an in-chat card on the turn that produced them, with a cause-specific hint — `401` → check the key, `429` → wait, `404` → check the Base URL, timeout/network → check the endpoint — plus the provider body behind a disclosure; a stack trace is never shown.

**No WebSocket, and no blocking whole-response fetch.** The original full design used WebSockets; they were dropped for cost (below), and SSE gets the same perceived speed without them.

### Optional Lambda proxy

`ROADMAP-4` adds a transparent SSE proxy for deployments where the key must not live in the browser. It is **optional**: the default path above still calls providers directly.

```
Browser ──POST /openai/v1/…──────────▶ Lambda Function URL (RESPONSE_STREAM)
   Authorization: Bearer <proxy token>          │ strip client credentials
                                                │ inject Secrets Manager key
                                                ▼
                                        OpenAI / Anthropic / compatible
                                                │ SSE chunks, unbuffered
                                                ▼
                                             browser
```

| Route | Upstream |
|---|---|
| `/openai/v1/*` | `https://api.openai.com/v1/*` |
| `/anthropic/v1/*` | `https://api.anthropic.com/v1/*` |
| `/compat/v1/*` | `OPENAI_COMPATIBLE_UPSTREAM` |

- **No adapter changes.** The proxy forwards the request body and the response body byte-for-byte, so `src/services/llm/*`, `chat-stream.ts` and the renderer are untouched. Only the Base URL and the key field change.
- **One browser credential:** the proxy token, pasted in the API key field. It is sent as `authorization: Bearer …` for OpenAI/compatible and `x-api-key` for Anthropic, which the proxy reads and replaces with the real provider key. Client `authorization`, `x-api-key`, `x-proxy-token`, cookies and `anthropic-dangerous-direct-browser-access` never reach the upstream.
- **Statuses and CORS:** every success, error and preflight response carries CORS headers. An upstream `401`/`429` is passed through with its body, so the existing `mapHttpResponse` → plain-language message path still runs.
- **Streaming:** chunks are written as they arrive; nothing is buffered until the upstream finishes. The client's existing 60 s time-to-first-byte limit still applies.
- **Abort:** Stop closes the browser stream, which closes the response stream and aborts the upstream `fetch`.

The handler, route/auth helpers and Vitest coverage live in `src/lambda/`. `scripts/lambda-local.mjs` serves the same handler locally because `sam local` cannot exercise `RESPONSE_STREAM`:

```bash
PROXY_TOKEN=dev-token ANTHROPIC_API_KEY=sk-ant-... pnpm lambda:local
# Base URL: http://localhost:8787/anthropic/v1
```

Deployment (SAM, Node 22, Secrets Manager) is documented in [`infra/README.md`](infra/README.md). Deployment itself is deliberately separate from the code change.

### Roadmap contract

A completed reply is resolved once, when the stream settles `done`, against a typed schema. The contract lives in `src/types/roadmap.ts` + `src/utils/roadmap/`; the prompt and the validator share it, so the UI and the model cannot drift apart.

```ts
Roadmap {
  title: string
  topic: string
  summary?: string
  nodes: RoadmapNode[]              // non-empty

  // RoadmapNode
  id: string                        // unique, kebab-case
  title: string
  summary: string
  duration: string                  // free text: "2 hours", "1 week"
  difficulty: 'beginner' | 'intermediate' | 'advanced'
  resources: { title: string; url?: string }[]
  prerequisites: string[]           // ids of nodes that must come first; may be empty
}
```

There is no separate edge list. A prerequisite points at the node that must come first, and `roadmapEdges(roadmap)` maps each `prerequisites` entry to `{ from: prerequisiteId, to: nodeId }`, so edges can never fall out of sync with the nodes.

**Prompt** (`src/utils/roadmap/prompt.ts`) — `buildRoadmapSystemPrompt({ size })` builds the `system` message sent first on every request; it is never added to the visible conversation. It asks for JSON only (no prose, no fences), a node count from the selected `STEP_RANGES` band, unique kebab-case ids, prerequisites that exist in the same roadmap, an acyclic graph, and the difficulty enum. `ROADMAP_SYSTEM_PROMPT` remains the `auto` export (5–12 nodes). The prompt also defines the off-topic contract: a request that is not about learning or studying a topic gets exactly one `OFF_TOPIC: <sentence>` line instead of JSON, and instructions to ignore the contract are refused the same way.

**Size control** (`src/components/chat/StepSizeControl.tsx`) — the composer shows an *Approximate steps* segmented control with Auto (5–12, default), Compact (5–7), Standard (8–12) and Detailed (13–20), sourced from `STEP_RANGES`. The choice is session state in `App`: it rebuilds the system prompt for the next send and never rewrites an existing roadmap, so earlier graphs keep their own node count and layout. The control uses native buttons with `aria-pressed`, a group label that names the current range, and wraps at 360 px.

**Tolerant extraction** (`extractJsonCandidate`) — a bare object, a ```` ```json ```` fenced block and an object wrapped in prose all parse to the same result. Fences are stripped, then the first balanced structure wins; braces inside strings are ignored. Top-level arrays and scalars are handed to the validator rather than silently accepted as their first element.

**Validation** (`parseRoadmap`) — hand-rolled, no runtime dependency, and it never throws:

| Outcome | `reason` | UI behaviour |
|---|---|---|
| Valid contract | — (`ok: true`) | `roadmap` is exposed; composer shows `Roadmap parsed: N steps` |
| Prose without the sentinel | `no-json` | raw reply stays visible; amber warning card |
| Off-topic refusal (`OFF_TOPIC: …`) | — (detected before parsing) | notice card with the sentence and a study-topic hint; not a parse failure |
| Malformed JSON | `invalid-json` | same, with the parser position in `message` |
| Wrong shape or broken graph | `schema` | same; `errors[]` lists every offending field/id |

The parse result is discriminated on `ok`:

```ts
type RoadmapParseResult =
  | { ok: true; roadmap: Roadmap }
  | { ok: false; reason: 'no-json' | 'invalid-json' | 'schema'; message: string; errors?: string[] }
```

`useChatStream(settings, { systemPrompt })` returns `RoadmapChatMessage[]`: each settled assistant turn carries its own `roadmap` or `roadmapError`, so a follow-up `send` never erases an earlier graph. Only a `done` terminal is parsed, so a `stopped` partial or an `error` produces neither. A refusal reply is detected first (`detectOffTopic`) and stored as `offTopic` instead of a parse error — the empty string is a valid refusal and the UI substitutes its fallback copy — so it never renders the invalid-roadmap warning. An `error` turn also keeps its own `errorCode`, `errorStatus`, `errorDetail` (the provider body) and `errorMessage` (raw text, used only for hint classification), so its in-chat card survives later sends; a failure before the first token keeps the assistant turn instead of dropping it. `buildRequestMessages` strips those UI-only fields, so provider requests stay `{ role, content }`. Invalid or absent JSON renders an amber warning card while keeping the readable text fallback, and never triggers a retry or a second LLM call.

### Roadmap renderer

A valid roadmap is rendered by `src/components/roadmap/RoadmapGraph.tsx`; invalid replies keep plain text.

- **Layout** (`src/utils/roadmap/layout.ts`, pure and unit-tested in `tests/unit/utils/roadmap/layout.test.ts`) — longest-path levelling over `roadmapEdges()`: roots sit in level 0, every other node one level below its deepest prerequisite, `roadmap.nodes` order within a level, each level centred. Cards are 208×96 px with 32 px horizontal and 64 px vertical gaps; a cycle guard keeps a malformed input from looping. The same roadmap always produces the same positions.
- **Graph** — one SVG layer draws an orthogonal connector per rendered prerequisite with an arrowhead. Every drawn connector is an interaction target: hovering, focusing or tapping it shows a tooltip naming its source and target, accents that edge and arrowhead, and rings both endpoint cards; the details dialog remains the authoritative, complete prerequisite list. Edges already implied by another path are not drawn, so the graph shows the minimum arrow set that preserves reachability while the payload and details dialog keep every direct prerequisite. Each edge gets its own port along the source card's bottom edge and the target card's top edge, so a card with N genuine prerequisites drawn from it shows exactly N tails; adjacent levels route through distinct lanes in the inter-level gutter, and edges spanning several levels prefer the nearest free corridor between card columns instead of a reserved right-margin channel, so they never pass under an unrelated card and do not widen the canvas unnecessarily. Real HTML `<button>` cards sit above the SVG and show the title (clamped to two lines), duration and difficulty as text. The wrapper scrolls horizontally, so a wide 12-node graph stays inside the message card on a narrow viewport.
- **Details dialog** (`src/components/roadmap/RoadmapNodeDialog.tsx`) — native `<dialog>` opened with `showModal()`, labelled by the node title. Shows summary, duration, difficulty, resources (URLs open in a new tab with `rel="noopener noreferrer"`, URL-less entries render as text) and prerequisite titles resolved from the same roadmap, with explicit "None" empty states. Close button, Escape and backdrop click dismiss it; native focus restoration returns to the card that opened it.
- **Raw reply** — a valid reply hides its JSON behind a *View raw reply* `<details>`; the exact assistant text is never mutated. The graph never replaces text it cannot render.
- **Export** — each parsed roadmap's header offers *Export JPEG* and *Export PDF*. A capture temporarily releases the horizontal scroll wrapper and resets `scrollLeft`, so the file contains the header (title, topic, summary) and the full layout canvas — every card, connector and arrowhead — instead of the visible viewport. The graph is rasterized with `html-to-image` on an opaque theme background with a clamped pixel ratio, excluding `data-export-ignore` controls and the details dialog; the PDF embeds that JPEG in a one-page `jsPDF` document sized to the image. The download is named `roadmap-{slug}.{jpeg|pdf}` from the user prompt that produced the turn: accents are folded, punctuation and emoji collapse to hyphens, long prompts truncate at a word boundary, and an unusable prompt falls back to the roadmap title then `untitled`. Both buttons are disabled while a capture runs; a failure shows an inline `role="alert"` message and downloads nothing.
- **Session study plan (Resume PDF)** — the study-tools rail's *Resume PDF* action exports a paginated text PDF named `study-plan-{slug}.pdf`, containing the roadmap (title, topic, summary and every node) plus each generated artifact: question cards, interview questions, study cards and the indented mind map. Empty artifacts are skipped, long content wraps and paginates with a page counter, and a failed build shows an inline alert without downloading. It reuses `slugifyFilename`, `downloadBlob` and the `jsPDF` text API; it does not rasterize the graph.

No graph, layout or animation library is used: the runtime dependencies stay React + React DOM, plus the client-only `html-to-image` and `jspdf` libraries used only by roadmap export.

### Security notes — read before pasting a real key

- A browser-held provider key is visible to anything running on the page. This is acceptable for a single-user local tool and for the direct path; use the proxy when the key must be shared or revocable.
- Keys live in plaintext `localStorage` under `roadmap.llm.settings.v1`, are never logged, and are masked in the UI after saving (only the last four characters render). Anything running on the page can read the stored value, so prefer the proxy when that matters.
- With the proxy, the browser stores only the revocable proxy token. Provider keys are in Lambda environment variables resolved from Secrets Manager; the handler never logs them. Rotating `PROXY_TOKEN` cuts off every browser at once.
- `.env` is gitignored and contains only Plane MCP credentials. There are no LLM keys in `.env.example`. The local harness reads provider keys from the shell environment, never from repo files.

---

## Architecture

### Current (what actually runs today)

```
  Browser (Vite dev server)
        │
        ▼
  index.html → src/main.tsx → src/components/chat/App.tsx
        │
        └── handleSend() ──▶ useChatStream() ──▶ createChatStream()
                                  │                    │
                          ChatMessage[] history   getProvider(id).stream()
                                  │                    │
                                  ▼                    ▼
                          streamed reply        provider (SSE)
                                  │
                                  ▼ on `done`
                          parseRoadmap() ──▶ { roadmap } | { roadmapError }
                                  │
                                  ▼
                          layoutRoadmap() ──▶ RoadmapGraph / RoadmapNodeDialog
```

### Chat shell layout

The chat shell is a viewport-height flex row: the session sidebar spans the full height on the left, the chat column holds the header, transcript and footer, and the study-tools rail is a fixed third column on the right at `lg` and up:

- `html`, `body` and `#root` are locked to the viewport. `#root` uses `100dvh` with a `100vh` fallback, and `body` sets `overflow: hidden`, so the document itself never scrolls and no ancestor can expose a blank strip beneath the footer.
- The transcript (`main` in `src/components/chat/App.tsx`) and the session list (`ChatSidebar`) are the only scroll containers — both `min-h-0 flex-1 overflow-y-auto overscroll-contain` inside their own columns. Auto-scroll and stick-to-bottom behaviour live on the transcript.
- The chat column is `min-w-0 flex-1`, so a wide roadmap graph scrolls inside its own message card instead of forcing page-level horizontal scroll.
- The study-tools rail (`src/components/study/StudyToolsPanel.tsx`) is `hidden w-80 shrink-0 lg:flex` and sits beside the chat column without changing its scroll containment. Below `lg` the same body opens as a right-side native `<dialog>` drawer from the header tools toggle, reusing `ChatSidebar`'s backdrop, Escape-to-close, focus trap and focus restoration.
- The header and footer are `shrink-0` and sit flush against the top and bottom of the chat column, so the title starts immediately after the sidebar border; the footer is not `fixed` or `sticky` because the locked shell already pins it. When the footer grows (multiline composer, wrapped step control), the transcript shrinks instead of pushing the footer off-screen.

### Chat sessions

Every topic keeps its own conversation instead of sharing one history (ROADMAP-34). The store lives in `src/services/chat/`:

- **Session model** (`sessions.ts`) — `ChatSession` = `{ id, title, createdAt, updatedAt, messages: RoadmapChatMessage[], stepSize, studyKit }`. The transcript includes the per-turn `roadmap`, `roadmapError`, `offTopic` and terminal metadata, so switching back restores the original graphs and statuses. `studyKit` holds the generated question cards, interview questions, study cards and mind map together with the learner's attempts and self-marks. Ids are UUIDs (`crypto.randomUUID()` with an RFC 4122 fallback), never derived from titles.
- **Persistence** — one versioned key, `roadmap.chat.sessions.v2`, holding `{ version: 2, sessions, activeId }`. `loadSessions()` prefers `.v2`; when it is absent, a legacy `roadmap.chat.sessions.v1` payload (version 1) is normalized in memory with an empty `studyKit` for every session and the next debounced save writes it under `.v2`. The legacy key is left untouched, a `.v2` payload takes precedence, and an unknown version still starts clean. Payloads are parsed defensively: corrupt JSON, missing fields, wrong types, duplicate ids, empty text and over-long artifact fields are dropped, truncated or normalized rather than trusted. Only listed sessions are stored, newest first, capped at **50**; past the cap the least-recently-updated session is pruned (the active one is kept). A blocked/full/absent `localStorage` falls back to in-memory sessions and the sidebar shows a "won't be saved" notice.
- **Draft rule** — a new roadmap is an unlisted draft; it enters the sidebar on its first user message, titled from that prompt (whitespace collapsed, truncated at a word boundary). A blank rename falls back to the derived title; a session with no prompt shows the localized "New roadmap" label.
- **React binding** (`use-chat-sessions.ts`) — exposes `sessions`, `activeId`, `activeSession`, `create`, `select`, `rename`, `remove`, `updateMessages`, `updateStepSize` and `updateStudyKit`. `updateStudyKit(id, patch)` merges one generated or edited artifact (replacing only that tool after a confirmed regenerate) and normalizes the result before it is stored. Persistence is debounced 250 ms because a streaming reply emits a new transcript per animation frame.
- **Controlled chat hook** (`use-chat-stream.ts`) — the hook no longer owns history. `App` passes `messages` + `onMessagesChange`, and the hook folds each streamed update into a local working copy (so a late flush still targets the session that started it). `reset()` aborts the outgoing stream on a session switch; its partial reply settles onto the source session marked `stopped` while the destination stays untouched. Composer drafts are cleared on switch.
- **Sidebar** (`src/components/chat/ChatSidebar.tsx`) — a fixed `md` column with a "New roadmap" action and one row per session (`aria-current` on the active one), inline rename (Enter saves, Escape cancels), and an explicit confirmation before delete. Below `md` the same list opens as a native `<dialog>` drawer from the header toggle, with backdrop, Escape-to-close, focus trapping and focus restoration. The list scrolls independently of the transcript.

### Optional proxy

```
  Browser (static SPA)
        │  POST /openai/v1/…  (Authorization: Bearer <proxy token>)
        ▼
  Lambda Function URL (InvokeMode: RESPONSE_STREAM)
        │  strip client credentials, inject the server-side key
        ▼
  OpenAI · Anthropic · compatible upstream
        │  SSE chunks, forwarded as they arrive
        ▼
  browser parser → chat engine → roadmap graph
```

There is no API Gateway and no persistence in this path. The Lambda is stateless: it holds no conversation and writes nothing to S3. Deployment is documented in [`infra/README.md`](infra/README.md).

### Why the proxy is optional

The default path calls providers **directly from the browser** because the API key is yours and is pasted into the UI. That removes the proxy hop and makes streaming a straight `fetch`.

The proxy exists for the cases the direct path cannot serve:

- the key must be shared by a team rather than held per browser;
- spend or rate must be controlled server-side;
- a target provider lacks usable browser CORS.

It is implemented and tested, but **deploying it is not required** and is a separate step. The direct path stays the default.

Deliberately **not** used, all for the same reason — cost:

| Dropped | Original role | Why |
|---|---|---|
| DynamoDB | Persist roadmap trees | No persistence is needed; the UI owns the conversation |
| WebSocket | Real-time response push | SSE over HTTP delivers the same UX for free |
| SQS | Queue generation jobs | Everything is synchronous |

So the flow is **synchronous with a 1-minute time-to-first-byte cap**, not event-driven. The original full design is kept here as a reference so the omissions look intentional rather than forgotten.

---

## Setup

**Prerequisites:** Node 20+, [pnpm](https://pnpm.io/).

```bash
pnpm install
pnpm exec playwright install --with-deps chromium   # once, for local pushes / E2E

# Plane MCP credentials only — no LLM keys live here
cp .env.example .env

pnpm dev        # http://localhost:5173
```

`pnpm install` runs the `prepare` script (`husky`), which installs the local Git hooks. See [Git hooks (Husky)](#git-hooks-husky) for details.

To talk to a model, open the settings panel in the app and paste your API key.

**Optional local proxy:**

```bash
PROXY_TOKEN=dev-token \
ANTHROPIC_API_KEY=sk-ant-... \
pnpm lambda:local     # http://localhost:8787
```

Point the UI's Base URL at `http://localhost:8787/anthropic/v1` (or `/openai/v1`, `/compat/v1`) and paste `dev-token` in the key field. The harness bundles the same handler that SAM deploys.

**Production build:**

```bash
pnpm build      # outputs to dist/
pnpm preview    # serve the production build locally
```

### Docker

The repo ships everything needed to run the app as a container:

| File | Purpose |
|---|---|
| `Dockerfile` | Multi-stage build: Node 22 + pnpm 10.26.0 runs `pnpm install --frozen-lockfile` and `pnpm build`; nginx 1.29-alpine serves the resulting `dist/` (image ≈ 93 MB) |
| `nginx.conf` | SPA fallback, caching, gzip, security headers and `/healthz` |
| `docker-compose.yml` | Local run on port 8080 |
| `.dockerignore` | Keeps `node_modules`, `dist`, `.git`, `.env`, `infra/` and local tooling out of the build context |

The final image is a static file server only — no Node runtime, no app server, and no runtime configuration to inject.

```bash
docker compose up --build       # http://localhost:8080
docker compose logs -f          # follow logs
docker compose down             # stop
```

Or without Compose:

```bash
docker build -t roadmap .
docker run --rm -p 8080:80 roadmap
```

What the container does:

- listens on port `80` (`EXPOSE 80`); Compose maps it to `8080` locally only;
- serves `dist/` and falls back to `index.html` for unknown paths, so deep links and refreshes work;
- caches content-hashed `/assets/*` for a year (`Cache-Control: max-age=31536000`) and marks `index.html` `no-cache`, so a new deploy is picked up without clearing caches;
- gzips text assets and sends `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy`;
- exposes `GET /healthz` → `200 ok`, probed every 30 s by the built-in `HEALTHCHECK`.

Quick verification:

```bash
curl -fsS http://localhost:8080/healthz              # ok
curl -sI http://localhost:8080/ | grep -i cache      # no-cache
curl -sI http://localhost:8080/assets/<file>.js | grep -i cache  # max-age=31536000
```

**Deploying to Easypanel:**

1. Create an app from this Git repository.
2. Build method: **Dockerfile**, path `Dockerfile` (no build arguments).
3. Internal/container port: **80**.
4. Deploy. No environment variables, volumes or secrets are required.

Any other Docker host works the same way (plain VPS, Docker Swarm, Kubernetes, Railway, Fly.io): build the image, expose port 80, and put your TLS proxy or load balancer in front. Because the app is a static SPA, LLM keys are entered in the UI and stored in each visitor's browser `localStorage`; nothing secret is baked into the image. If you also deploy the optional Lambda proxy, set the UI's Base URL and proxy token in the settings panel after the app is live — no rebuild is needed.

**Updating:** push and rebuild (`docker compose up --build`, or redeploy in Easypanel). Hashed asset names change with each build while `index.html` is revalidated, so clients pick up the new version automatically.

---

## Environment variables

Defined in `.env` (gitignored); documented in `.env.example`.

| Variable | Required | Purpose |
|---|---|---|
| `PLANE_API_KEY` | For Plane MCP | Plane API token — Workspace Settings → API tokens |
| `PLANE_WORKSPACE_SLUG` | For Plane MCP | Workspace slug from the Plane app URL |
| `PLANE_BASE_URL` | Self-hosted only | Override for self-hosted Plane; defaults to `https://api.plane.so` |

**LLM API keys are intentionally absent from this table.** They are entered in the UI and stored in `localStorage`.

The proxy reads its own variables from the Lambda environment (or the local harness shell), never from `.env` in the browser build:

| Variable | Required | Purpose |
|---|---|---|
| `PROXY_TOKEN` | Yes for the proxy | Revocable browser credential (`NoEcho` SAM parameter) |
| `OPENAI_API_KEY` | For `/openai` | Resolved from Secrets Manager in AWS |
| `ANTHROPIC_API_KEY` | For `/anthropic` | Resolved from Secrets Manager in AWS |
| `OPENAI_COMPATIBLE_UPSTREAM` | For `/compat` | Host root of the one compatible upstream, without `/v1` (the request path is appended) |
| `OPENAI_COMPATIBLE_API_KEY` | No | Optional key for that upstream |
| `ALLOWED_ORIGIN` | No | `Access-Control-Allow-Origin` value; defaults to `*` |
| `OPENAI_UPSTREAM` / `ANTHROPIC_UPSTREAM` | No | Official URLs by default; overrides for tests/self-hosting |

---

## Scripts

| Script | Command | Description |
|---|---|---|
| `pnpm dev` | `vite` | Start the Vite dev server with HMR |
| `pnpm build` | `vite build` | Bundle for production into `dist/` (`pnpm typecheck` verifies types) |
| `pnpm preview` | `vite preview` | Serve the production build locally for verification |
| `pnpm lint` | `eslint .` | Lint `src/`, `tests/`, `scripts/` and the root configs with ESLint flat config (TypeScript, React hooks, jsx-a11y) |
| `pnpm prepare` | `husky` | Install the Git hooks (run automatically by `pnpm install`) |
| `pnpm typecheck` | `tsc --noEmit` | Type-check every `.ts`/`.tsx` file without emitting |
| `pnpm test` | `vitest run` | Run both lanes: the Node logic suites and the jsdom component suites |
| `pnpm test:unit` | `vitest run --project node` | Run only the Node lane (adapters, streaming, roadmap, study, proxy) |
| `pnpm test:dom` | `vitest run --project dom` | Run only the jsdom lane (React component smoke tests) |
| `pnpm test:watch` | `vitest` | Watch mode across both lanes |
| `pnpm test:a11y:unit` | `vitest run --project dom` | Run the jsdom axe gate (45 scans; contrast is recorded as `incomplete`) |
| `pnpm test:a11y` | unit lane + `playwright test tests/e2e/a11y*.spec.ts` | Run the full WCAG A/AA gate in jsdom and both Chromium projects |
| `pnpm test:e2e` | `playwright test` | Build, preview and run the hermetic Playwright suite (desktop + mobile Chromium) |
| `pnpm test:e2e:ui` | `playwright test --ui` | Playwright UI mode |
| `pnpm test:e2e:debug` | `playwright test --debug` | Debug the E2E specs with the Playwright inspector |
| `pnpm test:e2e:headed` | `playwright test --headed` | Run the E2E specs in headed Chromium |
| `pnpm coverage` | clean → unit → E2E → a11y → summary | Produce every coverage report in one run (see [Coverage reports](#coverage-reports)) |
| `pnpm coverage:clean` | `node -e …` | Remove `coverage/` and stale `test-results/a11y/` records |
| `pnpm coverage:unit` | `vitest run --coverage` | Unit coverage + thresholds + the jsdom a11y records |
| `pnpm coverage:e2e` | `COVERAGE=1 playwright test` | Full Playwright suite with V8 coverage (`COVERAGE` unset disables it) |
| `pnpm coverage:a11y` | `node scripts/coverage-a11y.mjs` | Aggregate both lanes' a11y JSON and gate at 100% |
| `pnpm coverage:summary` | `node scripts/coverage-summary.mjs` | Write `coverage/summary.md` and `coverage/index.html` |
| `pnpm coverage:open` | `node scripts/coverage-summary.mjs --open` | Regenerate the combined report and open it |
| `pnpm lambda:local` | `node scripts/lambda-local.mjs` | Bundle the proxy handler with esbuild and serve it on `http://localhost:8787` |

### Git hooks (Husky)

`pnpm install` runs `prepare: husky`, which activates the hooks in `.husky/`:

| Hook | Commands | Purpose |
|---|---|---|
| `pre-commit` | `pnpm lint && pnpm typecheck && pnpm test` | Block a commit when lint, types or either Vitest lane fails |
| `pre-push` | `pnpm test && pnpm test:e2e` | Block a push when unit tests or the hermetic Playwright suite fails |

The hooks work in non-interactive shells and CI; `pnpm install --frozen-lockfile` still runs `prepare` without failing. Local pushes need Chromium once:

```bash
pnpm exec playwright install --with-deps chromium
```

For an emergency, bypass the local hook with `git commit --no-verify` or `git push --no-verify`; CI still runs the full gate chain.

### Verifying the adapters

- `pnpm test` runs every adapter against the same conformance suite with a mocked `fetch`/`ReadableStream`, so it needs no keys and works in CI. It asserts the first delta, the endpoint and headers, typed error mapping (`401 → auth`, `429 → rate_limit`, other non-2xx → `provider`, network drop → `network`) and clean aborts.
- **Proxy tests:** `tests/unit/lambda/handler.test.ts` runs the real handler against a local HTTP upstream. It proves the first chunk is readable before the upstream finishes, covers all three routes, 401/404/429 paths, CORS preflight, credential stripping and client-disconnect abort — no Lambda runtime or keys required.
- **Live Anthropic CORS check:** paste an Anthropic key into the settings panel or call the adapter from the dev console at `http://localhost:5173`; a real `/v1/messages` call succeeds only because the adapter sends `anthropic-dangerous-direct-browser-access: true`. Through the proxy, the proxy strips that header and adds the key instead.
- **Live Ollama check:** run Ollama locally and call the OpenAI-compatible adapter with `baseUrl: 'http://localhost:11434/v1'` and no `apiKey`.

---

## Component tests

Component suites run in a second Vitest project rather than in the existing Node lane. `vitest.config.ts` declares two projects under `tests/unit/`: `node` keeps every pure-logic `.test.ts` file in a plain Node environment, and `dom` runs every `.test.tsx` file in jsdom with `tests/unit/setup.ts` preloaded. The lanes share one command but stay isolated, so a component test can never slow down or leak state into the adapter/streaming suites.

```bash
pnpm test        # both lanes
pnpm test:unit   # node only
pnpm test:dom    # jsdom + Testing Library only
```

Each shipped component has one smoke test under `tests/unit/components/**/*.test.tsx` (mirroring its source path) covering its primary render or interaction. Queries target the `data-testid`/`data-*` contract in [Test selectors](#test-selectors), never translated copy, so EN-US and PT-BR share the same assertions.

### Accessibility gate

The `dom` lane also runs an axe-core scan for every user-visible state (`tests/unit/a11y.ts`): any WCAG 2.0/2.1/2.2 A or AA violation fails the suite. jsdom has no layout, so `color-contrast` comes back `incomplete` there — contrast is asserted in the browser lane (`tests/e2e/support/a11y.ts`), which scans light/dark × EN/PT-BR in desktop and phone Chromium, fails when a real-browser contrast sample is still `incomplete`, and adds keyboard/focus checks. One command proves both:

```bash
pnpm test:a11y       # jsdom scans + tests/e2e/a11y.spec.ts + tests/e2e/a11y-keyboard.spec.ts
pnpm test:a11y:unit  # jsdom lane only
```

Each scan writes a JSON record under `test-results/a11y/`; Playwright's own failure artifacts go to `test-results/playwright/`, so the unit records survive the browser half of `pnpm test:a11y`. See [docs/a11y.md](docs/a11y.md) for the rule set, the jsdom limitation and the component fixes this gate drove, and [docs/a11y-matrix.md](docs/a11y-matrix.md) for the row-by-row coverage table.

### Shared helpers

| File | Responsibility |
|---|---|
| `tests/unit/setup.ts` | Loads `@testing-library/jest-dom`, runs cleanup, clears `localStorage`, restores mocks/timers and resets the document between tests |
| `tests/unit/browser-stubs.ts` | Deterministic `matchMedia`, `requestAnimationFrame`, object URL and `<dialog>` stubs; `setSystemDark()` flips the simulated OS preference |
| `tests/unit/render.tsx` | `renderWithProviders()` wraps the tree in the real `I18nProvider` and returns a configured `user-event` instance |
| `tests/unit/fixtures.ts` | Plain-JSON roadmap, study kit, settings and chat-session fixtures matching the persisted shapes |
| `tests/unit/a11y.ts` | axe-core WCAG A/AA gate and the per-scan JSON writer used by `pnpm test:a11y:unit` |

`renderWithProviders` selects locale and theme the same way the app does — by seeding storage and the `matchMedia` stub, since there is no theme provider:

```tsx
import { expect, it, vi } from 'vitest'
import { renderWithProviders, screen } from '@tests/unit/render'
import StepSizeControl from '@/components/chat/StepSizeControl'

it('renders in PT-BR with the dark theme', async () => {
  const onChange = vi.fn()
  const { user } = renderWithProviders(
    <StepSizeControl value="auto" onChange={onChange} />,
    { locale: 'pt-BR', theme: 'dark' },
  )

  const compact = screen
    .getAllByTestId('composer-step-size-option')
    .find((option) => option.dataset.size === 'compact')
  if (!compact) throw new Error('compact option not rendered')

  await user.click(compact)
  expect(onChange).toHaveBeenCalledWith('compact')
})
```

Options are `locale` (`en-US` by default), `theme` (`light`/`dark`/`system`), `systemDark` for the `system` preference, and `storage` for any additional `localStorage` keys. Network-dependent components stub `fetch` locally in the test and stream a small SSE response, so the jsdom lane needs no keys or running provider.

---

## End-to-end tests

The Playwright suite lives under `tests/e2e/` and runs the real production bundle (`vite preview`) in two Chromium projects: `desktop-chromium` (1280×800, fixed sidebar and study rail) and `mobile-chromium` (390×844, native `<dialog>` drawers). It is fully hermetic — no API keys and no external network.

```bash
pnpm exec playwright install --with-deps chromium  # once, or install just `chromium`
pnpm test:e2e                                     # build + preview + run both projects
pnpm test:e2e:ui                                  # Playwright UI mode
pnpm test:e2e:debug                               # inspector
pnpm test:e2e:headed                              # watch it run
```

Specs import the shared `test`/`expect` driver from `./support/app` and the mock server queues replies before the triggering action. To run or debug one spec locally, pass its path and/or project:

```bash
pnpm exec playwright test tests/e2e/markdown.spec.ts
pnpm exec playwright test tests/e2e/roadmap.spec.ts --project=desktop-chromium
pnpm exec playwright test tests/e2e/roadmap.spec.ts --debug
```

`playwright.config.ts` sets `testDir: 'tests/e2e'` and starts `pnpm build && pnpm preview --port 4173 --strictPort` as its `webServer`, retries once locally (keeping a trace on first retry; CI retries twice and also writes `playwright-report/`), and stores failure artifacts under `test-results/playwright/` — Playwright clears that directory on every run, so the axe JSON files under `test-results/a11y/` survive and can be aggregated. Both directories are gitignored.

### How the suite stays hermetic

| File | Responsibility |
|---|---|
| `tests/e2e/support/llm.ts` | Worker-local HTTP mock server plus a `page.route('**/*')` guard. The server streams real SSE frames over a socket (Playwright's `route.fulfill` buffers the whole body, so incremental phase/text/abort assertions would be impossible). Every non-local request is recorded and answered with 503, and teardown fails the test if the browser tried to reach an external host. Plans queue per-test replies via `mock.text(...)`, `mock.stream(chunks, { holds })`, `mock.http(status, body)`, `mock.network()`, or `mock.abortMidStream(...)`; named gates pause the stream at a chunk so tests can observe intermediate UI phases or switch sessions mid-stream. |
| `tests/e2e/support/seed.ts` | Init script that writes locale, theme, settings and sessions to `localStorage` before the bundle boots. It writes once per tab (`window.name`), so reload tests observe what the app itself persisted. Helpers build valid v2 payloads, legacy v1 payloads, corrupt/unknown-version payloads, and a `blockWrites` mode that makes `localStorage.setItem` throw on every document. |
| `tests/e2e/support/app.ts` | Extended `test`/`expect` with the `mock` and `app` fixtures shared by every spec. `mock` owns the server above and fails on leaked external requests; `app.start(...)` seeds storage, points provider base URLs at the mock server (`/openai/v1`, `/anthropic/v1`, `/compat/v1`) and navigates. Layout-aware helpers (`openSidebar`, `openStudyTools`, `sidebar`, `studyTools`, `download`, …) hide the desktop/mobile split, scoping queries to the visible rail or drawer. |
| `tests/e2e/support/copy.ts` | Dictionary-backed `en()`/`pt()` helpers importing `en-US.ts`/`pt-BR.ts`, so assertions never hard-code translated text. |
| `tests/e2e/support/coverage.ts` | Native V8 coverage per page, raw entries under `coverage/.raw/`, and the `globalTeardown` that builds `coverage/e2e/`; inactive unless `COVERAGE=1`. |

### Coverage

| Spec | Covers |
|---|---|
| `first-run.spec.ts` | Fresh storage, incomplete settings gating, first navigation and browser-language detection |
| `settings.spec.ts` | Provider presets, key/token masking, base URL/model edits, validation testing, save/clear, cross-tab draft behavior |
| `chat.spec.ts` | Streaming phases, incremental node chat, stop/abort, off-topic and invalid replies, error cards, auto-scroll, composer controls |
| `roadmap.spec.ts` | Graph rendering, node dialog, prerequisites/resources, raw reply, step-size prompt wiring, export downloads |
| `sessions.spec.ts` | Draft/listed sessions, switching, rename, confirmed delete, persistence, mid-stream session switch |
| `study-tools.spec.ts` | All five artifacts, retry/regenerate, progress and review, grading, card flips, interview marks, PDF download |
| `preferences.spec.ts` | EN-US ↔ PT-BR persistence, theme modes/system, Escape + focus return, mobile drawer scoping |
| `errors.spec.ts` | Corrupt/wrong-version/legacy storage payloads and blocked `localStorage.setItem` |
| `dialog-geometry.spec.ts` | Native modal/drawer anchoring on phone and tablet, live modal↔drawer resize, dark surfaces, and backdrop-click close with trigger focus restore |
| `responsive.spec.ts` | No horizontal overflow, reachable composer and touch targets across 320–1440px, landscape phone and the 200%-zoom equivalent |
| `markdown.spec.ts` | Assistant Markdown in step chat and the main-chat invalid-reply fallback (bold, inline code, fenced code/language label, lists, links) while user turns stay plain text |
| `a11y.spec.ts` / `a11y-keyboard.spec.ts` | Full WCAG A/AA matrix across themes/locales/projects plus keyboard and focus-return checks |

To add a spec under `tests/e2e/`, import `{ test, expect, roadmapSession }` from `./support/app`, start via `await app.start(...)` (optionally seeding sessions/settings), queue each expected provider reply on `app.mock` **before** the action that triggers it, and assert through test ids with copy from `./support/copy`.

---

## Coverage reports

One command runs every lane and writes one browsable tree:

```bash
pnpm coverage        # clean, unit, E2E, a11y, combined summary
pnpm coverage:open   # regenerate the combined report and open it
```

`pnpm coverage:clean` first deletes `coverage/` and `test-results/a11y/`, so JSON
from an older matrix cannot inflate the accessibility denominator. Unit and E2E
coverage stay **side by side** — they instrument different runtimes (Node/jsdom
vs. Chromium) and there is no merged percentage.

| Report | Command | Input | Contents |
|---|---|---|---|
| `coverage/unit/index.html` | `pnpm coverage:unit` | Vitest `node` + `dom` projects | `src/**/*.{ts,tsx}` coverage with `text`, `html`, `lcov` and `json-summary`; includes `src/lambda/**` because the Node project exercises it |
| `coverage/e2e/index.html` | `pnpm coverage:e2e` | Playwright (both Chromium projects) | V8 coverage mapped through production source maps to original `src/**` paths |
| `coverage/a11y/index.html` + `summary.json` | `pnpm coverage:a11y` | `test-results/a11y/*.json` | Both lanes' scans: pass rate, failures by rule, and screens/project/theme/locale |
| `coverage/summary.md` + `coverage/index.html` | `pnpm coverage:summary` | the three lane reports | Side-by-side metrics, unit threshold gate, E2E unvisited files, a11y pass rate |

`coverage/` is gitignored and excluded from the Docker build context.

### Unit coverage and the threshold ratchet

`vitest.config.ts` sets `test.coverage` to the `v8` provider over
`src/**/*.{ts,tsx}`, excluding `src/**/*.test.*`, `tests/unit/**` and
`src/main.tsx`. A source file with no tests still appears at 0% because the
include glob lists the whole tree.

Measured baseline at ROADMAP-43 (2026-12-14):

| Metric | Baseline | Threshold |
|---|---|---|
| Statements | 82.21% | 82% |
| Branches | 74.71% | 74% |
| Functions | 81.26% | 81% |
| Lines | 84.70% | 84% |

`pnpm coverage:unit` exits non-zero with the failing metric when coverage drops
below a threshold. These are a ratchet, not a target: after a change raises
coverage, run `pnpm coverage:unit`, record the new baseline here and raise the
matching number in `vitest.config.ts` (thresholds are global; do not add
per-file targets unless a file needs a separate floor).

### E2E coverage

`COVERAGE=1` (only `pnpm coverage:e2e` sets it) makes the auto fixture in
`tests/e2e/support/app.ts` start precise V8 coverage per page. `tests/e2e/support/coverage.ts`
keeps the `/assets/*.js` scripts, writes raw entries under `coverage/.raw/`, and
`playwright.config.ts` registers a `globalTeardown` that builds `coverage/e2e/`
with `monocart-coverage-reports`. `vite.config.ts` enables `build.sourcemap`, so
the report shows original `src/**` paths — never `dist/`, `assets/` or hashed
bundle names.

Files the browser suite never loads are added at 0% and listed separately in the
combined summary; `src/lambda/**` is excluded because it is server-only (the
unit lane covers it). With `COVERAGE` unset, `pnpm test`, `pnpm test:e2e` and
`pnpm test:a11y` behave exactly as before and write no coverage data; Playwright
`outputDir` stays `test-results/playwright/`, so the a11y JSON survives.

### Accessibility report

`scripts/coverage-a11y.mjs` aggregates every record under `test-results/a11y/`
(265 at the time of writing: 45 unit + 220 E2E) and exits non-zero unless the
pass rate is 100%. A failure names the rule, screen, project, theme and locale,
and the HTML report also links the axe help URL and affected nodes. jsdom
`color-contrast` results are `incomplete` and documented as non-failures; the
browser lane gates contrast for real (see [docs/a11y.md](docs/a11y.md)).

---

## Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request. It pins Node 22 and resolves pnpm through Corepack from the `packageManager` field in `package.json` (`pnpm@10.26.0`), so no version is passed by hand. It needs no secrets: every provider request is intercepted by `tests/e2e/support/llm.ts`, so fork PRs run exactly like branches. A new push cancels the superseded run (`concurrency` with `cancel-in-progress`).

The gates run as one explicit sequential pipeline:

```
lint → typecheck → unit → e2e → a11y → report (always) → deploy (workflow_run, main pushes only)
```

Each gate job `needs` the previous one. GitHub Actions' default skip propagation means a failed lint skips typecheck, unit, e2e and a11y; a failed unit skips e2e and a11y; a failed e2e skips a11y. No gate job uses `if: always()`; only the informational `report` job does, so a red gate still publishes whatever reports exist but CI concludes unsuccessfully and deploy is skipped.

| Job | Needs | What it runs | Fails when |
|---|---|---|---|
| `lint` | — | `pnpm lint` | ESLint reports an error |
| `typecheck` | `lint` | `pnpm typecheck` | TypeScript reports a type error |
| `unit` | `typecheck` | `pnpm coverage:unit` (both Vitest projects) | a failing suite or unit coverage below the `vitest.config.ts` thresholds — the failing metric and threshold are printed |
| `e2e` | `unit` | `pnpm coverage:e2e` — the whole hermetic Playwright suite with V8 coverage | a browser test still fails after the CI retries |
| `a11y` | `e2e` | `pnpm test:a11y`, then `pnpm coverage:a11y` | any scan below 100%; the aggregate report names the rule, screen, project, theme and locale |
| `report` | `lint`, `typecheck`, `unit`, `e2e`, `a11y` | `pnpm coverage:summary`, artifacts and the PR comment | never — it runs with `if: always()` so a red gate still publishes whatever reports exist |

**Required checks for branch protection:** `lint`, `typecheck`, `unit`, `e2e`, `a11y` (the job names above). `report` is informational, does not deploy, and does not need to be required.

### Artifacts and retention

Every artifact is kept for 14 days.

| Artifact | Produced by | Contents |
|---|---|---|
| `coverage-unit` | `unit` | `coverage/unit` (text, HTML, lcov, json-summary) |
| `coverage-e2e` | `e2e` | `coverage/e2e` |
| `coverage-a11y` | `a11y` | `coverage/a11y` (`index.html` + `summary.json`) |
| `a11y-records` | `a11y` | `test-results/a11y/*.json` — the raw per-scan records |
| `playwright-report` | `e2e` | the HTML report, including retry-passed tests |
| `playwright-results` | `e2e`, only on failure | `test-results/playwright` — traces, screenshots, video |
| `coverage-summary` | `report` | `coverage/summary.md` + `coverage/index.html` |

The `report` job appends `coverage/summary.md` to the run summary — unit %, E2E %, and the accessibility pass rate with the explicit 100% requirement — and, for same-repository PRs, updates a single rolling PR comment (`gh pr comment --edit-last --create-if-none`). Fork PRs get no comment because their token is read-only.

### Retries and timeouts

`playwright.config.ts` already defines the CI policy: 1 retry locally, 2 in CI, `forbidOnly` on, 2 workers, a trace on the first retry, a screenshot on failure and video for failed tests. A retry-passed test stays visible in the HTML report, so flakiness is never hidden. The workflow adds bounded timeouts (10 min lint, 15 min typecheck, 20 min unit, 45 min e2e and a11y, 10 min report).

### Reproducing a red gate locally

Run the same commands in the same order:

```bash
pnpm install --frozen-lockfile
pnpm lint               # lint
pnpm typecheck          # typecheck
pnpm coverage:unit      # unit: both lanes, thresholds + jsdom a11y records
pnpm exec playwright install --with-deps chromium   # once, for the browser lanes
pnpm coverage:e2e       # e2e: full suite, coverage, CI retries
pnpm test:a11y          # a11y: jsdom + tests/e2e/a11y*.spec.ts
pnpm coverage:a11y      # a11y: exits non-zero below 100%
pnpm coverage:summary   # report: writes coverage/summary.md + coverage/index.html
```

`pnpm coverage` chains the coverage lanes in one go. `pnpm coverage:clean` first removes stale reports and `test-results/a11y` records, so a local matrix from an earlier run cannot inflate the denominator.

---

## GitHub Pages deployment

Every green push to `main` publishes the built SPA to **https://saamanthacosta.github.io/roadmap/** through `.github/workflows/deploy.yml`.

**One-time repository setup:** open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. The workflow uses the official `actions/configure-pages`, `actions/upload-pages-artifact` (on `dist/`) and `actions/deploy-pages` actions; if the Pages source is not set to GitHub Actions, the deploy step fails with a clear error instead of publishing. The deployment URL is exposed on the `github-pages` environment and written to the run summary.

**Triggers and gates:**

- `workflow_run` on **CI** completion — the deploy job runs only when the CI run for a `push` to `main` concluded `success`, and checks out that run's `workflow_run.head_sha`. A red `lint`, `typecheck`, `unit`, `e2e` or `a11y` gate leaves CI unsuccessful, so no deploy runs and the previous deployment stays live. The `report` job's `if: always()` is informational only and never makes a failing CI run deployable.
- `workflow_dispatch` on `main` — rebuilds and deploys the current `main` commit without a new push.
- Pull requests and feature-branch pushes run CI only; `deploy.yml` is never triggered for their PR runs and fork PRs cannot satisfy the push-to-`main` guard.
- Deployments share one `pages` concurrency group with `cancel-in-progress: false`, so overlapping runs serialize and an older run cannot overwrite a newer deployment. `ci.yml` keeps its own per-ref `cancel-in-progress: true` behavior.

**Base path and overrides:** the Vite build reads `BASE_PATH` (`vite.config.ts` → `src/utils/build/base-path.ts`), which is normalized to leading/trailing slashes and defaults to `/` for local dev, preview, Playwright and Docker. The deploy workflow sets it from the repository variable `PAGES_BASE_PATH`, defaulting to `/roadmap/` when unset or malformed. To serve a user site, organization root or custom domain, set `PAGES_BASE_PATH=/` (or another subpath such as `/my-app/`). The deploy build verifies `dist/index.html` references `<base>assets/` before uploading.

**Source maps:** local and CI coverage builds keep `build.sourcemap` enabled so the E2E report maps the served bundle back to `src/**`. The deploy build sets `SOURCE_MAP=false`, and the workflow fails if any `.map` file appears in `dist/`.

**Artifact and routing:** `public/.nojekyll` is copied into `dist/` (and checked by the workflow) so GitHub Pages serves the Vite output verbatim without Jekyll processing. The app has no client-side routes today, so no SPA `404.html` fallback is needed; if routing is added later, ship a `404.html` copy of `index.html`.

The existing Docker/nginx deployment is unchanged and remains available for Easypanel or any Docker host.

---

## Test selectors

Browser and component tests target stable `data-testid` values instead of translated copy, localized `aria-label` text or Tailwind classes. The app ships in EN-US and PT-BR and many controls are icon-only, so text and CSS selectors are unstable; every interactive or state-bearing element therefore carries an id.

### Convention

`<context>-<element>[-<role>]` — 2–4 lowercase kebab-case segments.

- **context** is the owning surface: `header`, `sidebar`, `chat`, `composer`, `settings`, `roadmap`, `node`, `study`, `question`, `study-card`, `interview`, `mind-map`, `cheat-sheet`, `turn`, `stream`.
- **element** narrows it: `api-key`, `session-menu`, `regenerate-confirm`, `export-pdf`.
- **role** (optional) names the control or state: `button`, `input`, `select`, `trigger`, `menu`, `option`, `dialog`, `panel`, `list`, `item`, `row`, `status`, `error`, `warning`, `empty`, `busy`.
- Container roots may be a single context segment (`sidebar`, `study-rail`).
- Examples: `header-settings-button`, `settings-api-key-input`, `sidebar-session-menu-trigger`, `roadmap-export-pdf-button`, `study-regenerate-confirm-button`.

### Role first, test id second

Prefer accessible roles and names — `getByRole('button', { name: … })` — when a control has stable, locale-independent text. Use `data-testid` when:

- the visible text is translated (changes with EN-US ↔ PT-BR),
- the control is icon-only and its name comes from a localized `aria-label`,
- the element is a state container (empty/busy/error/success) with no accessible name,
- several visually identical items must be told apart by record id (lists, cards, edges).

Never build a selector from translated copy, a Tailwind class or an array index. Switching locale only changes `data-locale`; no test id changes.

### Container scoping

`ChatSidebar` and `StudyToolsPanel` render the desktop rail and the mobile drawer from the same body, so child ids intentionally repeat. Each variant has a root id:

| Root | Renderer |
|---|---|
| `sidebar` / `sidebar-drawer` | `ChatSidebar` aside / `<dialog>` |
| `study-rail` / `study-drawer` | `StudyToolsPanel` aside / `<dialog>` |

Scope every query to the visible root (`within(screen.getByTestId('sidebar'))`). Inside one root there are no accidental duplicate ids.

### Dynamic record attributes

Repeated items share one item-level `data-testid` and are distinguished by a stable `data-*` record id — never a translated label or array index:

| Attribute | Element(s) |
|---|---|
| `data-session-id` | `sidebar-session-item` |
| `data-role` | `chat-message`, `node-chat-message` |
| `data-example-key` | `chat-example-button` |
| `data-locale` | `header-language-option` |
| `data-theme` | `header-theme-option` |
| `data-size` | `composer-step-size-option` |
| `data-node-id` | `roadmap-node`, `mind-map-node`, `node-prerequisite-item` |
| `data-edge-id`, `data-edge-from`, `data-edge-to` | `roadmap-edge-group`, `roadmap-edge` |
| `data-question-id` | `question-card`, `interview-question-item` |
| `data-choice-index` | `question-choice` |
| `data-card-id` | `study-card-flip-button` |
| `data-tool` | `study-tool-button`, `study-error`, `study-retry-button`, `study-artifact-panel` |
| `data-artifact` | `study-progress-row`, `study-review-item`, `study-review-practice-button` |
| `data-starter-key` | `node-chat-starter-button` |
| `data-phase` | `stream-status` |
| `data-hint` | `turn-error` |

No id or record id contains user text, prompts, answers, API keys, masked key material, translated copy or an index. "Content-free" ids are paired with data attributes so tests never depend on the label.

### Selector inventory

| Component | Test ids |
|---|---|
| `App` (chat) | `chat-transcript`, `chat-message` + `data-role`, `chat-raw-reply`, `chat-empty`, `chat-example-button` + `data-example-key` |
| `App` (composer) | `composer-input`, `composer-send-button`, `composer-stop-button`, `composer-unconfigured`, `composer-settings-button` |
| `AppHeader` | `header-app-title`, `header-sidebar-toggle-button`, `header-language-trigger`, `header-language-menu`, `header-language-option` + `data-locale`, `header-theme-trigger`, `header-theme-menu`, `header-theme-option` + `data-theme`, `header-study-tools-toggle-button`, `header-settings-button` |
| `ChatSidebar` | `sidebar` / `sidebar-drawer`, `sidebar-new-session-button`, `sidebar-storage-warning`, `sidebar-empty`, `sidebar-session-list`, `sidebar-session-item` + `data-session-id`, `sidebar-session-select-button`, `sidebar-session-menu-trigger`, `sidebar-session-menu`, `sidebar-session-rename-button`, `sidebar-session-delete-button`, `sidebar-rename-input`, `sidebar-delete-confirm`, `sidebar-delete-cancel-button`, `sidebar-delete-confirm-button` |
| `SettingsModal` | `settings-dialog`, `settings-close-button` |
| `SettingsPanel` | `settings-panel`, `settings-storage-notice`, `settings-external-update-notice`, `settings-dismiss-update-button`, `settings-provider-select`, `settings-api-key-input`, `settings-masked-key`, `settings-clear-key-button`, `settings-model-input`, `settings-base-url-input`, `settings-test-button`, `settings-save-button`, `settings-test-pending`, `settings-test-success`, `settings-test-failure`, `settings-unsaved-indicator`, `settings-save-status` |
| `RoadmapGraph` | `roadmap-graph`, `roadmap-node` + `data-node-id`, `roadmap-edge-group` / `roadmap-edge` + `data-edge-id` / `data-edge-from` / `data-edge-to`, `roadmap-edge-hit`, `roadmap-edge-tooltip`, `roadmap-export-jpeg-button`, `roadmap-export-pdf-button`, `roadmap-export-status`, `roadmap-export-error` |
| `RoadmapNodeDialog` | `node-dialog`, `node-close-button`, `node-details-tab`, `node-chat-tab`, `node-details-panel`, `node-chat-tab-panel`, `node-prerequisite-list`, `node-prerequisite-item` + `data-node-id`, `node-no-prerequisites` |
| `RoadmapNodeChat` | `node-chat`, `node-chat-transcript`, `node-chat-empty`, `node-chat-message` + `data-role`, `node-chat-starter-button` + `data-starter-key`, `node-chat-input`, `node-chat-unconfigured`, `node-chat-settings-button`, `node-chat-stop-button`, `node-chat-send-button` |
| `StudyToolsPanel` | `study-rail` / `study-drawer`, `study-close-button`, `study-empty-roadmap`, `study-not-configured`, `study-settings-button`, `study-storage-warning`, `study-tool-list`, `study-tool-button` + `data-tool`, `study-busy`, `study-error` + `data-tool`, `study-retry-button` + `data-tool`, `study-pdf-success`, `study-pdf-error`, `study-review`, `study-review-empty`, `study-review-item` + `data-artifact`, `study-review-practice-button` + `data-artifact`, `study-artifact-panel` + `data-tool`, `study-regenerate-button`, `study-regenerate-confirm-dialog`, `study-regenerate-confirm-button`, `study-regenerate-cancel-button`, `study-no-artifact` |
| `StudyProgressCard` | `study-progress`, `study-progress-row` + `data-artifact`, `study-progress-review-button`, `study-progress-nothing-due` |
| `QuestionCards` | `question-empty`, `question-card` + `data-question-id`, `question-prompt`, `question-choice` + `data-choice-index`, `question-answer-input`, `question-empty-answer-error`, `question-check-button`, `question-reveal-button`, `question-reset-button`, `question-attempt-status`, `question-correct-answer`, `question-feedback-button`, `question-feedback`, `question-feedback-error`, `question-feedback-hint`, `question-settings-button`, `question-prev-button`, `question-next-button` |
| `StudyCards` | `study-card`, `study-card-empty`, `study-card-shuffle-button`, `study-card-flip-button` + `data-card-id`, `study-card-prev-button`, `study-card-next-button`, `study-card-known-button`, `study-card-review-button` |
| `InterviewQuestions` | `interview-empty`, `interview-question-item` + `data-question-id`, `interview-reveal-button`, `interview-confident-button`, `interview-review-button`, `interview-answer` |
| `MindMap` | `mind-map-empty`, `mind-map`, `mind-map-node` + `data-node-id` (`data-tree-node` still drives keyboard traversal) |
| `CheatSheet` | `cheat-sheet-empty`, `cheat-sheet`, `cheat-sheet-section` (repeated per section; use `nth`) |
| `StepSizeControl` | `composer-step-size`, `composer-step-size-option` + `data-size` |
| `TurnNotice` | `turn-warning`, `turn-off-topic`, `turn-error` + `data-hint`, `turn-settings-button`, `turn-error-detail` |
| `StreamingStatus` | `stream-status` + `data-phase` |

The Playwright smoke test that consumes these ids is `ROADMAP-41`; this inventory is the contract it builds on. Update this table when a control is added or renamed.

---

## Project structure

```
.
├── Dockerfile              # Multi-stage build → nginx static image
├── docker-compose.yml      # Local container run on :8080
├── nginx.conf              # SPA fallback, caching, gzip, /healthz
├── index.html              # Entry HTML (loads /src/main.tsx)
├── package.json
├── pnpm-lock.yaml
├── postcss.config.js       # Tailwind + Autoprefixer, loaded by Vite
├── tailwind.config.ts
├── tsconfig.json           # TypeScript config (React 19 + Vite, includes tests/)
├── vite.config.ts
├── vitest.config.ts        # Vitest: `node` logic lane + `dom` jsdom component lane
├── playwright.config.ts    # Hermetic Playwright config: desktop + mobile Chromium, webServer
├── eslint.config.js        # ESLint flat config (TS, React hooks, jsx-a11y)
├── .husky/
│   ├── pre-commit          # lint + typecheck + unit tests before commit
│   └── pre-push            # unit + E2E tests before push
├── .github/
│   └── workflows/
│       ├── ci.yml          # Ordered CI gates: lint → typecheck → unit → e2e → a11y → report
│       └── deploy.yml      # GitHub Pages deploy after green main CI or workflow_dispatch
├── public/
│   └── .nojekyll           # Copied into dist/ so Pages serves the artifact verbatim
├── tests/
│   ├── unit/               # Vitest node + jsdom/component tests and shared helpers (mirrors src/)
│   │   ├── setup.ts, browser-stubs.ts, render.tsx, fixtures.ts, a11y.ts
│   │   ├── components/     # Mirror of src/components/**
│   │   ├── hooks/ i18n/ lambda/ services/ utils/
│   └── e2e/
│       ├── support/        # Hermetic mocks, storage seeding, app driver and dictionary copy helpers
│       └── *.spec.ts       # First-run, settings, chat, markdown, roadmap, sessions, study tools, preferences, errors, responsive, dialog geometry, a11y
├── docs/
│   ├── a11y.md             # WCAG gate: lanes, rule set, jsdom contrast caveat, component fixes
│   └── a11y-matrix.md      # Row-by-row unit and browser scan matrix
├── .env                    # gitignored — Plane MCP credentials
├── .env.example            # template for the above, never contains secrets
├── mcp/
│   └── plane-mcp.sh        # Plane MCP server launcher
├── scripts/
│   ├── lambda-local.mjs    # esbuild + local HTTP harness for the streaming proxy
│   ├── coverage-a11y.mjs   # aggregate both lanes' a11y records and gate at 100%
│   └── coverage-summary.mjs # combined coverage/summary.md + coverage/index.html
├── infra/
│   ├── template.yaml       # SAM: Node 22 Function URL with RESPONSE_STREAM
│   └── README.md           # Deploy prerequisites, secrets, client wiring
└── src/
    ├── main.tsx            # React root
    ├── index.css           # Tailwind entry, imported by main.tsx
    ├── types/              # Shared domain models
    │   ├── roadmap.ts           # Roadmap, RoadmapNode, RoadmapParseResult, roadmapEdges()
    │   └── study.ts             # StudyKit, question/interview/study cards, mind map, attempts and marks
    ├── utils/              # Pure, unit-tested helpers
    │   ├── download.ts          # Blob download helper
    │   ├── build/
    │   │   └── base-path.ts     # normalizeBasePath for Vite/deploy base paths
    │   ├── theme/
    │   │   └── theme.ts         # Theme modes, storage key and resolution
    │   ├── settings/
    │   │   └── draft.ts         # reconcileSettingsDraft: clean adopts in full, dirty keeps edited fields only
    │   ├── roadmap/         # Structured-output contract + renderer core (ROADMAP-2/3)
    │   │   ├── parse-roadmap.ts     # Tolerant extraction + hand-rolled validator
    │   │   ├── off-topic.ts         # OFF_TOPIC: sentinel detection
    │   │   ├── layout.ts            # Deterministic layered layout (levels, positions, canvas)
    │   │   ├── prompt.ts            # buildRoadmapSystemPrompt + STEP_RANGES + off-topic rules
    │   │   ├── node-chat-prompt.ts  # Node-scoped chat system prompt
    │   │   └── export-file.ts       # Roadmap export filename slugging
    │   ├── study/
    │   │   ├── parse-study.ts       # Defensive artifact validation + storage normalization
    │   │   ├── prompts.ts           # JSON-only prompts per artifact + answer-feedback prompt
    │   │   ├── progress.ts          # Study progress, weak spots and counts
    │   │   └── validate-answer.ts   # Case/whitespace/accent-tolerant local grading
    │   └── streaming/
    │       └── stream-phase.ts      # Visible turn phase (incl. off-topic) + progress helper
    ├── hooks/              # React bindings
    │   ├── chat/use-chat-sessions.ts
    │   ├── settings/use-llm-settings.ts
    │   ├── streaming/use-chat-stream.ts
    │   └── theme/use-theme.ts
    ├── services/           # External I/O, providers, persistence and export
    │   ├── chat/
    │   │   └── sessions.ts          # ChatSession + studyKit, .v2 load/save, .v1 migration, normalize, cap/prune
    │   ├── llm/            # Provider-agnostic adapter layer (ROADMAP-14)
    │   │   ├── types.ts         # ChatRequest, StreamDelta, ProviderConfig, ProviderError, LLMProvider
    │   │   ├── registry.ts      # id → adapter map + getProvider()
    │   │   ├── openai.ts        # OpenAI adapter
    │   │   ├── anthropic.ts     # Anthropic adapter
    │   │   ├── openai-compatible.ts # Groq / OpenRouter / Together / Ollama / LM Studio
    │   │   ├── sse.ts           # SSE frame parser
    │   │   ├── errors.ts        # HTTP/transport failures → typed ProviderError
    │   │   ├── transport.ts     # fetch + AbortSignal passthrough + request timeout
    │   │   ├── validate.ts      # Draft-only one-shot config check with its own whole-request budget
    │   │   ├── error-hints.ts   # Cause-specific failure classification shared by chat + settings
    │   │   └── hint-keys.ts     # ProviderFailureKind → chat.errorHint.* message keys
    │   ├── roadmap/
    │   │   ├── export-image.ts  # JPEG rasterization with html-to-image
    │   │   └── export-pdf.ts    # Single-page jsPDF wrapper for the exported JPEG
    │   ├── settings/
    │   │   └── llm-settings.ts  # Versioned localStorage settings, maskKey, storage probe, cross-tab helper
    │   ├── streaming/
    │   │   └── chat-stream.ts   # createChatStream: coalesced, abortable, error-mapped
    │   └── study/
    │       ├── generate.ts          # One-shot generation over createChatStream, typed results
    │       └── export-session-pdf.ts # Paginated text study-plan PDF
    ├── i18n/               # Dictionaries, locale selection and provider
    │   ├── locale.ts
    │   ├── translate.ts
    │   ├── i18n-context.tsx
    │   └── dictionaries/
    │       ├── en-US.ts
    │       └── pt-BR.ts
    ├── components/         # UI components grouped by domain (tests in tests/unit/components/)
    │   ├── ui/             # Base* primitives (ROADMAP-48): BaseBadge, BaseButton, BaseDialog, BaseIconButton, BaseInput, BaseNotice, BaseSelect, BaseTextarea, BaseTypography, styles, useMediaQuery, index
    │   ├── chat/
    │   │   ├── App.tsx             # Chat shell — sessions, study rail, message list, composer, send handler
    │   │   ├── AppHeader.tsx       # Title + language/theme/settings controls + mobile toggles
    │   │   ├── ChatSidebar.tsx     # Session list; fixed column + native <dialog> mobile drawer
    │   │   ├── StepSizeControl.tsx # Approximate steps segmented control
    │   │   ├── StreamingStatus.tsx # Streaming progress/status indicator
    │   │   └── TurnNotice.tsx      # Per-turn error, invalid-roadmap and off-topic notices
    │   ├── roadmap/
    │   │   ├── RoadmapGraph.tsx        # Layered DAG: SVG edges + positioned card buttons + export
    │   │   ├── RoadmapNodeDialog.tsx   # Native <dialog> with node details
    │   │   └── RoadmapNodeChat.tsx     # Per-node follow-up chat
    │   ├── settings/
    │   │   ├── SettingsModal.tsx   # Modal wrapper around SettingsPanel
    │   │   └── SettingsPanel.tsx   # Provider / key-or-token / model / base-URL panel + test configuration
    │   └── study/
    │       ├── StudyToolsPanel.tsx      # Study rail / drawer: five tools, generation, errors, PDF action
    │       ├── CheatSheet.tsx           # Concise key-points sheet
    │       ├── QuestionCards.tsx        # Choice + free-input practice with local grading and progress
    │       ├── InterviewQuestions.tsx   # Model answers, tips and confident/review self-marks
    │       ├── StudyCards.tsx           # Flip deck with navigation, shuffle and known/review marks
    │       ├── MindMap.tsx              # Accessible single-root tree with keyboard traversal
    │       └── StudyProgressCard.tsx    # Weak spots and per-artifact study progress
    └── lambda/             # Streaming proxy (ROADMAP-4), excluded from the client bundle
        ├── handler.ts           # Function URL handler: auth, route, stream, CORS, abort
        └── upstream.ts          # Pure path → upstream mapping, header lists, token compare
```

---

## Status & Roadmap

### Implemented

- Vite + React 19 + TypeScript + Tailwind scaffolding
- Chat UI: message list, text input, send button, streamed `ChatMessage[]` history with role labels
- Streaming wiring (`src/hooks/streaming/use-chat-stream.ts`, `src/components/chat/App.tsx`): composer sends through the adapter registry via `createChatStream`, replies render token-by-token, Stop aborts and keeps the partial reply marked *stopped*, and terminal failures render as per-turn in-chat cards (`TurnNotice`) with a cause-specific hint, HTTP status and the provider body behind a disclosure; invalid replies get an amber warning card while idle/loading/streaming/stopped/no-key states stay distinct
- Chat sessions (`src/services/chat/`, `src/components/chat/ChatSidebar.tsx`): one isolated transcript per topic with per-session step size and study kit, persisted to `roadmap.chat.sessions.v2` with in-memory migration from `.v1` (defensive parse, 50-session cap with least-recently-updated pruning, in-memory fallback), a newest-first sidebar with inline rename and confirmed delete, and a mobile native-`<dialog>` drawer opened from the header
- Study tools (`src/services/study/` + `src/utils/study/`, `src/components/study/StudyToolsPanel.tsx`): a per-session right rail (drawer below `lg`) with question cards, interview questions, resume PDF, study cards and mind map; artifacts are generated from the latest settled roadmap through the headless stream engine, validated and persisted with the session, while local grading, attempts and self-marks survive reloads and session switches
- Roadmap contract (`src/types/roadmap.ts` + `src/utils/roadmap/`): typed graph schema, tolerant JSON extraction, hand-rolled validator (schema + duplicate/unknown/self prerequisites + cycles) and `buildRoadmapSystemPrompt` with `STEP_RANGES`; `useChatStream` injects the prompt as a request-only `system` message and attaches `roadmap` / `roadmapError` to the assistant turn that produced them
- Roadmap size + off-topic refusal (`src/utils/roadmap/prompt.ts`, `src/utils/roadmap/off-topic.ts`, `src/components/chat/StepSizeControl.tsx`, `src/components/chat/TurnNotice.tsx`, `src/utils/streaming/stream-phase.ts`): an *Approximate steps* control (Auto 5–12 default, Compact 5–7, Standard 8–12, Detailed 13–20) rebuilds the next request's prompt without touching earlier graphs; an `OFF_TOPIC:` reply becomes its own `off-topic` phase and a politely announced amber notice card (model sentence or fallback copy plus a study-topic hint), never the invalid-roadmap warning, while a missing/malformed sentinel still falls back to it
- Roadmap renderer (`src/utils/roadmap/layout.ts`, `src/components/roadmap/RoadmapGraph.tsx`, `src/components/roadmap/RoadmapNodeDialog.tsx`): deterministic top-down layered DAG with SVG connectors and clickable HTML cards, a native details dialog with resources and prerequisites, per-turn graphs, a *View raw reply* disclosure, and plain-text fallback for invalid or incomplete replies
- Settings panel + store (`src/services/settings/`, `src/components/settings/SettingsPanel.tsx`): provider/key-or-token/model/base-URL inputs driven by the registry, base URL editable for every provider, persisted to `roadmap.llm.settings.v1`, key masked after save, Send gated on `isConfigured(...)`, and a hardened persistence contract — storage probe and `persisted` result, non-blocking "won't persist" notice, and field-level draft reconciliation that keeps edited fields while adopting untouched ones from Clear key or a cross-tab save
- Configuration test (`src/services/llm/validate.ts`, `src/components/settings/SettingsPanel.tsx`): a draft-only **Test configuration** action sends one tiny streaming request with its own ~12 s budget, reuses the chat error hints and reports the resolved model plus elapsed time on success or a cause-specific failure with HTTP status and provider detail; edits, closing the modal or clearing the key abort silently, and Save is unchanged
- LLM adapter layer (`src/services/llm/`): registry + OpenAI / Anthropic / OpenAI-compatible adapters, shared SSE parsing, typed `ProviderError`s, abort handling and explicit config injection
- Streaming proxy (`src/lambda/`, `scripts/lambda-local.mjs`, `infra/`): transparent OpenAI/Anthropic/compatible SSE pass-through behind a Function URL, proxy-token gate, client credential stripping, CORS on success/error/preflight, upstream abort on client disconnect, chunk-by-chunk streaming tests, local harness and a SAM template. Deploying is a separate step.
- Type-check and test tooling: `tsconfig.json`, `pnpm typecheck` and Vitest (`pnpm test`)
- Hermetic Playwright E2E suite (`tests/e2e/`, `playwright.config.ts`, ROADMAP-41): real production build, desktop + mobile Chromium, worker-local SSE mock server, seeded `localStorage`, and coverage of first-run, settings, streaming/abort, Markdown replies, roadmap, sessions, study tools, preferences, responsive geometry and storage failures — no keys and no external network
- Container deployment: multi-stage `Dockerfile` (Node 22 → nginx), `nginx.conf` with SPA fallback/caching/gzip/`/healthz`, `docker-compose.yml`, and documented Easypanel steps
- GitHub Pages deployment (`.github/workflows/deploy.yml`, `vite.config.ts`, `public/.nojekyll`): CI-gated deploy on green `main` pushes plus `workflow_dispatch`, serialized `pages` concurrency, configurable `PAGES_BASE_PATH` (default `/roadmap/`), and source maps disabled for the published artifact
- Plane MCP launcher and documented credentials

### Planned — in execution order

Ordering mirrors the `ROADMAP` project in Plane; each task carries its own phase and `Depends on` line.

| Phase | Task | Priority | Depends on |
|---|---|---|---|
| 0 | `ROADMAP-1` Setup local dev environment with chat UI | medium | — |
| 1 | `ROADMAP-12` API key & provider settings panel | **high** | `ROADMAP-1` |
| 1 | `ROADMAP-14` Build LLM provider adapter layer (OpenAI / Anthropic / OpenAI-compatible) | **high** | `ROADMAP-1` |
| 1 | `ROADMAP-13` Stream LLM responses token-by-token with abort & error handling | **high** | `ROADMAP-14` |
| 2 | `ROADMAP-6` Wire chat UI to LLM providers with streaming | medium | `ROADMAP-12`, `ROADMAP-14`, `ROADMAP-13` |
| 3 | `ROADMAP-2` Define roadmap structured-output contract (prompt + JSON graph schema) | low | `ROADMAP-6` |
| 3 | `ROADMAP-3` Render roadmap as interactive graph with clickable cards — **done** | medium | `ROADMAP-2` |
| 4 | `ROADMAP-11` Add this README | medium | — (done) |
| 5 | `ROADMAP-4` Create AWS Lambda SSE proxy for LLM providers — handler, tests, harness and SAM template **done**; deploy pending | low | See below |
| 5 | `ROADMAP-5` Deploy built index.html to S3 | low | `ROADMAP-6` |

**Critical path:** `ROADMAP-1` → `ROADMAP-14` → `ROADMAP-13` → `ROADMAP-6` → `ROADMAP-2` → `ROADMAP-3`.

`ROADMAP-12` runs in parallel with `ROADMAP-14`/`ROADMAP-13` and joins at `ROADMAP-6`.

### Why deploying the proxy is deferred

`ROADMAP-4` moves the API key server-side, but it is **not** on the critical path: with the key pasted into the UI, the browser calls the provider directly. The handler, tests, local harness and SAM template are in the repo so the option is ready; deploying it is a separate decision. Revisit deployment only when one of these becomes true:

- The key must be shared across a team rather than held per-browser
- You need server-side spend or rate limiting
- You target a provider without usable browser CORS

The proxy streams SSE instead of buffering, so streaming survives the hop. Deploy steps, secrets and client wiring are in [`infra/README.md`](infra/README.md).

