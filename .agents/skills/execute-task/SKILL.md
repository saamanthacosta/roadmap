---
name: execute-task
description: "Execute a task from the Plane board (ROADMAP) by actually editing the code. Use when: '/execute-task ROADMAP-N', 'execute/implement the task'. Moves it to In Progress, implements the steps in the repository, runs build/tests and leaves it ready for /validate-task."
argument-hint: "task identifier (e.g., ROADMAP-5)"
user-invocable: true
---

# Execute Task — ROADMAP (Plane)

Actually implements the task in the repository: reads the scope, edits the files, runs build/tests and updates the state in Plane.

## Plane Context (constants for this project)
- Project: `ROADMAP` → id `e8a2498d-dd23-413c-bc4f-c85f415522bd`
- States (ids):
  - Backlog `767eb9a2-6c94-4378-b172-f9d45f17ce8c`
  - Todo `557ae6cb-7b9b-4233-bd5d-1be5ab29b8fb`
  - In Progress `4986534d-bedc-4f4f-92cd-34bea4270c88`
  - Done `f17b2421-1710-4a58-950f-d1b7c8f47358`
  - Cancelled `8a1c3583-b997-4ded-900d-99a8585ec31e`
- Label → likely paths mapping (confirm by reading the code):
  - Chat → `src/components/App.tsx` (chat UI), `src/main.tsx`
  - LLM → `src/components/App.tsx` (call site, TODO in handleSend) + backend endpoint (not yet created)
  - Flowchart → roadmap graph rendering in `src/components/**` (not yet built)
  - A11y → `src/components/**`, `src/index.css`
  - Cloud → deployment artifacts (AWS Lambda/S3); no local files yet

## Cross-agent memory (task comments)
- **Retrieve:** at the start, read `plane_workitem_comment(action="list")` — prior refine/validate decisions and pending items define how to execute.
- **Preserve:** when the implementation is done, use `plane_workitem_comment(action="create", comment_html=...)` (prefix `[execute-task]`) with: files changed, lint/build result, what is left for `/validate-task` to check and any caveats.

## When to Use
- User wants you to implement the code of an already-scoped task.

## Procedure
1. **Fetch the task:** `plane_workitem(action="retrieve_by_identifier", workitem_identifier="ROADMAP-N")`. Read name, labels, priority and description (Scope + Acceptance criteria).
2. **Move to In Progress:** `plane_workitem(action="update")` with `state` = `4986534d-bedc-4f4f-92cd-34bea4270c88`.
3. **Read the code before touching it.** Open the scope's files (label→path + inference). Understand the real context; don't edit blindly.
4. **Implement step by step** following the `<h2>Scope</h2>`:
   - Surgical edits with `replace_string_in_file` / `multi_replace_string_in_file`.
   - If the scope requires new files, a Prisma migration (`prisma/schema.prisma`) or an API change, do them together.
   - Keep consistency with the design system (existing tailwind classes) and with the pattern of the other totem screens.
5. **Check for errors:** run `get_errors` on the touched files. If there are TypeScript/lint issues, fix them before moving on.
6. **Verification (the project's real scripts — see `package.json`):**
   - Lint: `pnpm lint 2>&1 | tail -n 50` (use `tail` to get only the relevant final content of the lint).
   - Typecheck/build: `pnpm build 2>&1 | tail -n 80` (Next.js runs the typecheck during the build; `tail` gets only the final summary — errors, routes and status).
   - There is no dedicated test suite in this project; don't invent `pnpm test`.
7. **Report** to the user: what changed (files), typecheck/tests result, and the next step → run `/validate-task ROADMAP-N`.
   - **Do not mark as Done here.** Validation is the responsibility of `/validate-task`.

## Rules
- If the scope is ambiguous or diverges from the code, STOP and suggest `/refine-task` before continuing.
- Don't commit/move to Done without validation passing.
- Prefer minimal changes, idiomatic to the project's pattern (Next.js + Prisma + Tailwind).
