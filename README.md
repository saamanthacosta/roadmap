# Study Roadmap Generator

A chat interface where you describe a study topic and an LLM returns a roadmap you can explore as an interactive graph.

**Status: the chat UI streams real replies from OpenAI, Anthropic and any OpenAI-compatible endpoint, validates each completed reply against the roadmap JSON contract, and renders valid replies as an interactive graph with clickable study cards.** The composer can send, stream token-by-token and abort; a reply that does not validate stays readable as text with a plain-language fallback notice. See [Status & Roadmap](#status--roadmap) for exactly what works today.

| | |
|---|---|
| **Stack** | React 19, TypeScript, Vite 8, Tailwind CSS v3 |
| **Package manager** | pnpm |
| **LLM access** | Browser → provider, streamed, API key pasted in the UI |
| **Backend** | None for this phase (a Lambda proxy is deferred, see [Why no backend yet](#why-no-backend-yet)) |

---

## LLM integration

This is the part most likely to get lost, so it is written down before any code exists.

### Where the API key comes from

**You paste it in the UI.** A settings panel asks for your provider, your API key, and — for OpenAI-compatible providers — a base URL. The values are stored in `localStorage` under a single versioned key (`roadmap.llm.settings.v1`) and sent only to the provider you chose.

```
┌──────────────────────────────────────────────────────────────┐
│  Chat UI                                                     │
│                                                              │
│  ┌─ Settings ─────────────────────────────┐                  │
│  │ Provider   [ OpenAI        ▾ ]         │                  │
│  │ API key    [ ••••••••••••••••  ]        │──┐               │
│  │ Base URL   [ https://api...   ]  *     │  │ localStorage  │
│  │ Model      [ gpt-4o-mini     ▾ ]       │  │               │
│  └────────────────────────────────────────┘  ▼               │
│                                        roadmap.llm.          │
│                                        settings.v1           │
└──────────────────────────────────────────────────────────────┘
         │
         │  fetch + ReadableStream (SSE), AbortSignal
         ▼
   ┌─────────────┐   ┌──────────────┐   ┌───────────────────────┐
   │   OpenAI    │   │  Anthropic   │   │ OpenAI-compatible     │
   │  adapter    │   │   adapter    │   │ adapter (base URL)    │
   └─────────────┘   └──────────────┘   └───────────────────────┘
                                              │
                          Groq · OpenRouter · Together · Ollama · LM Studio
```

No key is committed, no key is read from `.env`, and changing keys never requires a rebuild.

### Providers

Three adapters ship at launch behind one interface. Chat code never branches on vendor.

| Provider | Endpoint | Streaming | Browser CORS | Key |
|---|---|---|---|---|
| **OpenAI** | `https://api.openai.com/v1/chat/completions` | SSE (`stream: true`) | Supported natively | Required |
| **Anthropic** | `https://api.anthropic.com/v1/messages` | SSE (`stream: true`) | Requires the `anthropic-dangerous-direct-browser-access: true` header | Required |
| **OpenAI-compatible** | Any base URL you supply (defaults to Ollama at `http://localhost:11434/v1`) | SSE (`stream: true`) | Depends on the server — Ollama needs `OLLAMA_ORIGINS` set | Optional (local endpoints) |

The OpenAI-compatible adapter is what makes "some other defaults" cheap: Groq, OpenRouter, Together, LM Studio and Ollama all speak the OpenAI schema, so they are reachable by entering a base URL — no new code.

Adapters are registered in a single registry (`src/lib/llm/registry.ts`). Look one up by id and call `stream(...)` — nothing branches on vendor:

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
- Failures map to plain language — `401` → "check your API key", `429` → rate limited, network drop → retry — and never surface a stack trace.

**No WebSocket, and no blocking whole-response fetch.** The original full design used WebSockets; they were dropped for cost (below), and SSE gets the same perceived speed without them.

### Roadmap contract

A completed reply is resolved once, when the stream settles `done`, against a typed schema. The contract lives in `src/lib/roadmap/`; the prompt and the validator share it, so the UI and the model cannot drift apart.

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

**Prompt** (`src/lib/roadmap/prompt.ts`) — `ROADMAP_SYSTEM_PROMPT` is sent as the first `system` message on every request and is never added to the visible conversation. It asks for JSON only (no prose, no fences), 5–12 ordered nodes, unique kebab-case ids, prerequisites that exist in the same roadmap, an acyclic graph, and the difficulty enum.

**Tolerant extraction** (`extractJsonCandidate`) — a bare object, a ```` ```json ```` fenced block and an object wrapped in prose all parse to the same result. Fences are stripped, then the first balanced structure wins; braces inside strings are ignored. Top-level arrays and scalars are handed to the validator rather than silently accepted as their first element.

**Validation** (`parseRoadmap`) — hand-rolled, no runtime dependency, and it never throws:

| Outcome | `reason` | UI behaviour |
|---|---|---|
| Valid contract | — (`ok: true`) | `roadmap` is exposed; composer shows `Roadmap parsed: N steps` |
| Prose / refusal | `no-json` | raw reply stays visible; composer shows the fallback notice |
| Malformed JSON | `invalid-json` | same, with the parser position in `message` |
| Wrong shape or broken graph | `schema` | same; `errors[]` lists every offending field/id |

The parse result is discriminated on `ok`:

```ts
type RoadmapParseResult =
  | { ok: true; roadmap: Roadmap }
  | { ok: false; reason: 'no-json' | 'invalid-json' | 'schema'; message: string; errors?: string[] }
```

`useChatStream(settings, { systemPrompt })` returns `RoadmapChatMessage[]`: each settled assistant turn carries its own `roadmap` or `roadmapError`, so a follow-up `send` never erases an earlier graph. Only a `done` terminal is parsed, so a `stopped` partial or an `error` produces neither. `buildRequestMessages` strips those UI-only fields, so provider requests stay `{ role, content }`. The composer notices read the trailing assistant turn; invalid or absent JSON never hides the assistant text and never triggers a retry or a second LLM call.

### Roadmap renderer

A valid roadmap is rendered by `src/components/RoadmapGraph.tsx`; invalid replies keep plain text.

- **Layout** (`src/lib/roadmap/layout.ts`, pure and unit-tested in `layout.test.ts`) — longest-path levelling over `roadmapEdges()`: roots sit in level 0, every other node one level below its deepest prerequisite, `roadmap.nodes` order within a level, each level centred. Cards are 208×96 px with 32 px horizontal and 64 px vertical gaps; a cycle guard keeps a malformed input from looping. The same roadmap always produces the same positions.
- **Graph** — one SVG layer (`aria-hidden`) draws a cubic Bézier per prerequisite with an arrowhead; real HTML `<button>` cards sit above it and show the title (clamped to two lines), duration and difficulty as text. The wrapper scrolls horizontally, so a wide 12-node graph stays inside the message card on a narrow viewport.
- **Details dialog** (`src/components/RoadmapNodeDialog.tsx`) — native `<dialog>` opened with `showModal()`, labelled by the node title. Shows summary, duration, difficulty, resources (URLs open in a new tab with `rel="noopener noreferrer"`, URL-less entries render as text) and prerequisite titles resolved from the same roadmap, with explicit "None" empty states. Close button, Escape and backdrop click dismiss it; native focus restoration returns to the card that opened it.
- **Raw reply** — a valid reply hides its JSON behind a *View raw reply* `<details>`; the exact assistant text is never mutated. The graph never replaces text it cannot render.

No graph, layout or animation library is used: the runtime dependencies stay React + React DOM.

### Security notes — read before pasting a real key

- A browser-held key is visible to anything running on the page. This is acceptable for a single-user local tool; it would **not** be acceptable for a shared deployment.
- Keys live in `localStorage`, are never logged, and are masked in the UI after saving.
- `.env` is gitignored and contains only Plane MCP credentials. There are no LLM keys in `.env.example`.

---

## Architecture

### Current (what actually runs today)

```
  Browser (Vite dev server)
        │
        ▼
  index.html → src/main.tsx → src/components/App.tsx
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

### Target

```
  Static index.html on S3
        │  HTTP POST
        ▼
  API Gateway ──▶ Lambda (60s timeout)
                     │  structured JSON (nodes; edges derived)
                     ▼
                   LLM
                     │
                     ▼
                 tree saved to S3 ──▶ returned synchronously
```

### Why no backend yet

The first pass calls providers **directly from the browser** because the API key is yours and is pasted into the UI. That removes API Gateway, Lambda and the whole async question from the critical path, and it makes streaming a straight `fetch` instead of a proxied hop.

Deliberately **not** used, all for the same reason — cost:

| Dropped | Original role | Why |
|---|---|---|
| DynamoDB | Persist roadmap trees | S3 object storage is enough at this scale |
| WebSocket | Real-time response push | SSE over HTTP delivers the same UX for free |
| SQS | Queue generation jobs | Everything is synchronous |

So the flow is **synchronous with a 1-minute cap**, not event-driven. The original full design is kept here as a reference so the omissions look intentional rather than forgotten.

---

## Setup

**Prerequisites:** Node 20+, [pnpm](https://pnpm.io/).

```bash
pnpm install

# Plane MCP credentials only — no LLM keys live here
cp .env.example .env

pnpm dev        # http://localhost:5173
```

To talk to a model, open the settings panel in the app and paste your API key.

**Production build:**

```bash
pnpm build      # outputs to dist/
pnpm preview    # serve the production build locally
```

---

## Environment variables

Defined in `.env` (gitignored); documented in `.env.example`.

| Variable | Required | Purpose |
|---|---|---|
| `PLANE_API_KEY` | For Plane MCP | Plane API token — Workspace Settings → API tokens |
| `PLANE_WORKSPACE_SLUG` | For Plane MCP | Workspace slug from the Plane app URL |
| `PLANE_BASE_URL` | Self-hosted only | Override for self-hosted Plane; defaults to `https://api.plane.so` |

**LLM API keys are intentionally absent from this table.** They are entered in the UI and stored in `localStorage`.

---

## Scripts

| Script | Command | Description |
|---|---|---|
| `pnpm dev` | `vite` | Start the Vite dev server with HMR |
| `pnpm build` | `vite build` | Bundle for production into `dist/` (`pnpm typecheck` verifies types) |
| `pnpm preview` | `vite preview` | Serve the production build locally for verification |
| `pnpm typecheck` | `tsc --noEmit` | Type-check every `.ts`/`.tsx` file without emitting |
| `pnpm test` | `vitest run` | Run the adapter, streaming and roadmap contract tests (mocked network, no keys) |

### Verifying the adapters

- `pnpm test` runs every adapter against the same conformance suite with a mocked `fetch`/`ReadableStream`, so it needs no keys and works in CI. It asserts the first delta, the endpoint and headers, typed error mapping (`401 → auth`, `429 → rate_limit`, other non-2xx → `provider`, network drop → `network`) and clean aborts.
- **Live Anthropic CORS check:** paste an Anthropic key into the (planned) settings panel or call the adapter from the dev console at `http://localhost:5173`; a real `/v1/messages` call succeeds only because the adapter sends `anthropic-dangerous-direct-browser-access: true`.
- **Live Ollama check:** run Ollama locally and call the OpenAI-compatible adapter with `baseUrl: 'http://localhost:11434/v1'` and no `apiKey`.

---

## Project structure

```
.
├── index.html              # Entry HTML (loads /src/main.tsx)
├── package.json
├── pnpm-lock.yaml
├── postcss.config.js       # Tailwind + Autoprefixer, loaded by Vite
├── tailwind.config.ts
├── tsconfig.json           # TypeScript config (React 19 + Vite)
├── vite.config.ts
├── vitest.config.ts        # Vitest config for the adapter tests
├── .env                    # gitignored — Plane MCP credentials
├── .env.example            # template for the above, never contains secrets
├── mcp/
│   └── plane-mcp.sh        # Plane MCP server launcher
└── src/
    ├── main.tsx            # React root
    ├── index.css           # Tailwind entry, imported by main.tsx
    ├── components/
    │   ├── App.tsx          # Chat UI — message list, composer, send handler
    │   ├── RoadmapGraph.tsx # Layered DAG: SVG edges + positioned card buttons
    │   ├── RoadmapNodeDialog.tsx # Native <dialog> with node details
    │   └── SettingsPanel.tsx # Provider / key / model / base-URL panel (ROADMAP-12)
    └── lib/
        ├── llm/             # Provider-agnostic adapter layer (ROADMAP-14)
        │   ├── types.ts             # ChatRequest, StreamDelta, ProviderConfig, ProviderError, LLMProvider
        │   ├── registry.ts          # id → adapter map + getProvider()
        │   ├── openai.ts            # OpenAI adapter
        │   ├── anthropic.ts         # Anthropic adapter
        │   ├── openai-compatible.ts # Groq / OpenRouter / Together / Ollama / LM Studio
        │   ├── sse.ts               # SSE frame parser
        │   ├── errors.ts            # HTTP/transport failures → typed ProviderError
        │   ├── transport.ts         # fetch + AbortSignal passthrough + request timeout
        │   └── *.test.ts            # Vitest conformance + unit tests
        ├── roadmap/         # Structured-output contract + renderer core (ROADMAP-2/3)
        │   ├── types.ts             # Roadmap, RoadmapNode, RoadmapParseResult, roadmapEdges()
        │   ├── parse-roadmap.ts     # Tolerant extraction + hand-rolled validator
        │   ├── parse-roadmap.test.ts # Vitest coverage for every contract case
        │   ├── layout.ts            # Deterministic layered layout (levels, positions, canvas)
        │   ├── layout.test.ts       # Vitest coverage for levels, geometry, cycle guard
        │   └── prompt.ts            # ROADMAP_SYSTEM_PROMPT (schema + JSON-only rules)
        ├── settings/        # Versioned localStorage settings (ROADMAP-12)
        │   ├── llm-settings.ts      # load/save/clear + isConfigured, roadmap.llm.settings.v1
        │   └── use-llm-settings.ts  # React binding for the store
        └── streaming/       # Token-by-token stream engine + React binding (ROADMAP-13/6)
            ├── chat-stream.ts       # createChatStream: coalesced, abortable, error-mapped
            ├── chat-stream.test.ts  # Vitest coverage for the engine
            ├── use-chat-stream.ts   # useChatStream: settings → config → streamed messages → per-turn roadmap
            └── use-chat-stream.test.ts # Vitest coverage for request assembly + per-turn finalization
```

---

## Status & Roadmap

### Implemented

- Vite + React 19 + TypeScript + Tailwind scaffolding
- Chat UI: message list, text input, send button, streamed `ChatMessage[]` history with role labels
- Streaming wiring (`src/lib/streaming/use-chat-stream.ts`, `src/components/App.tsx`): composer sends through the adapter registry via `createChatStream`, replies render token-by-token, Stop aborts and keeps the partial reply marked *stopped*, errors show in plain language, and idle/loading/streaming/stopped/error/no-key states are distinct
- Roadmap contract (`src/lib/roadmap/`): typed graph schema, tolerant JSON extraction, hand-rolled validator (schema + duplicate/unknown/self prerequisites + cycles) and `ROADMAP_SYSTEM_PROMPT`; `useChatStream` injects the prompt as a request-only `system` message and attaches `roadmap` / `roadmapError` to the assistant turn that produced them
- Roadmap renderer (`src/lib/roadmap/layout.ts`, `src/components/RoadmapGraph.tsx`, `src/components/RoadmapNodeDialog.tsx`): deterministic top-down layered DAG with SVG connectors and clickable HTML cards, a native details dialog with resources and prerequisites, per-turn graphs, a *View raw reply* disclosure, and plain-text fallback for invalid or incomplete replies
- Settings panel + store (`src/lib/settings/`, `src/components/SettingsPanel.tsx`): provider/key/model/base-URL inputs driven by the registry, persisted to `roadmap.llm.settings.v1`, key masked after save, Send gated on `isConfigured(...)`
- LLM adapter layer (`src/lib/llm/`): registry + OpenAI / Anthropic / OpenAI-compatible adapters, shared SSE parsing, typed `ProviderError`s, abort handling and explicit config injection
- Type-check and test tooling: `tsconfig.json`, `pnpm typecheck` and Vitest (`pnpm test`)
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
| 5 | `ROADMAP-4` AWS Lambda function for LLM processing | low | Deferred — see below |
| 5 | `ROADMAP-5` Deploy built index.html to S3 | low | `ROADMAP-6` |

**Critical path:** `ROADMAP-1` → `ROADMAP-14` → `ROADMAP-13` → `ROADMAP-6` → `ROADMAP-2` → `ROADMAP-3`.

`ROADMAP-12` runs in parallel with `ROADMAP-14`/`ROADMAP-13` and joins at `ROADMAP-6`.

### Why the Lambda task is deferred

`ROADMAP-4` moves the API key server-side. It is **not** on the critical path any more: with the key pasted into the UI, the browser calls the provider directly. Revisit it only when one of these becomes true:

- The key must be shared across a team rather than held per-browser
- You need server-side spend or rate limiting
- You target a provider without usable browser CORS

When that happens, the Lambda must proxy SSE rather than buffer, so streaming survives the hop.

