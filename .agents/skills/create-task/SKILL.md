---
name: create-task
description: "Create a task on the Plane board (ROADMAP project) from a request/bug/discovery. Use when: '/create-task', 'create task', 'open issue/task in Plane', or when you discover a problem in the code that becomes work. Analyzes the project files to scope it and generates a task with Scope + Acceptance criteria."
argument-hint: "task description (e.g., clear cart on new order)"
user-invocable: true
---

# Create Task — ROADMAP (Plane)

Creates a work item in the **ROADMAP** Plane project, scoped based on the actual files in the repository.

## Plane Context (constants for this project)
- Project: `ROADMAP` → id `e8a2498d-dd23-413c-bc4f-c85f415522bd`
- Existing labels (the work item's `labels` parameter takes these **UUIDs, not names**; verify with `plane_label(action="list")`):
  - Chat `e068c1f2-3926-42e6-84d6-338b97ed1307`
  - Flowchart `8615f05a-99db-4ebe-8a7a-4e3e068e63e9`
  - A11y `ca6ea918-6720-4797-848c-fbcdf6218baf`
  - LLM `7cfd445f-8a89-4e8d-bb90-9a8bd3f70ed5`
  - Cloud `886c6aa5-5766-4169-ad1f-be17ec95d636`
  - New area? Create it with `plane_label(action="create", project_id=..., name=..., color=...)` and note the UUID here.
- Label → likely paths mapping (scoping hint; confirm by reading the code):
  - Chat → `src/components/App.tsx` (chat UI), `src/main.tsx`
  - LLM → `src/components/App.tsx` (call site, TODO in handleSend) + backend endpoint (not yet created)
  - Flowchart → roadmap graph rendering in `src/components/**` (not yet built)
  - A11y → `src/components/**`, `src/index.css`
  - Cloud → deployment artifacts (AWS Lambda/S3); no local files yet

## Cross-agent memory (task comments)
The thread comments are the shared memory between `/refine-task`, `/execute-task` and `/validate-task`. Creation starts this trail.
- **Preserve:** after creating the work item, use `plane_workitem_comment(action="create", comment_html=...)` with a structured summary (prefix `[create-task]`): scoping decision, files considered (paths) and assumptions/hypotheses made.

## When to Use
- User asks to turn something they found into a task/issue.
- You discovered a bug or improvement during work and must record it on the board.

## Procedure
1. **Understand the request.** If the description is vague (the desired outcome isn't clear), ask 1–3 objective questions before continuing. Don't invent scope.
2. **Locate the files.** From the label→path mapping above, open/read the relevant files to understand how it works today (use `grep_search`/`read_file`). Identify where the change goes in.
3. **Choose label and priority:**
   - Label: the one closest to the area; if it's a new area, create the label with `plane_label(action="create")`.
   - Priority: `urgent` (blocks flow), `high` (important, next cycle), `medium`, `low`.
4. **Write the description** in simple HTML, ALWAYS with these sections, in this order:
   - Short paragraph: what you're asking for and where it lives in the code (file paths).
   - `<h2>Problem</h2>` — the concrete problem or pain point, stated plainly (what's wrong today, who/what is affected).
   - `<h2>Objective</h2>` — the desired end state: what "done" looks like at a high level.
   - `<h2>Personas</h2>` — **UI tasks only** (omit for non-UI): who will use it, as roles, and what each is trying to accomplish.
   - `<h2>Cases</h2>` + `<ul>` — the main cases/flows this must handle. Always include edge cases: empty states, errors, invalid input, boundary values, missing permissions/data.
   - `<h2>Functionalities</h2>` + `<ul>` — the discrete functionalities/features to build (one bullet each), derived from the problem/objective/cases above.
   - `<h2>Scope</h2>` + `<ul>` with the concrete implementation steps (which files, what changes).
   - `<h2>Acceptance criteria</h2>` + verifiable `<ul>` (how to know it worked; cover each functionality and case/edge case).
   - `<h2>Prototype / Wireframe</h2>` — **UI tasks only** (omit for non-UI): a wireframe/prototype, e.g. an ASCII sketch or a link/reference to the mock.
5. **Create the work item** with `plane_workitem(action="create")`:
   - `project_id` = `e8a2498d-dd23-413c-bc4f-c85f415522bd`
   - `name` = `[Label] short imperative summary` (e.g., `[Cart] Clear cart on New Order`)
   - `labels` (label UUIDs from step 3), `priority`, `description_html` as above.
   - Don't pass `type_id` (uses the project's default type).
6. **Confirm** to the user: identifier created (ROADMAP-N), label, priority and a summary of the description.

## Quality
- Title: imperative, specific, with `[Label]` prefix.
- All sections above present, in order; Personas + Prototype/Wireframe included only for UI tasks (omit cleanly otherwise).
- Cases always include edge cases (empty / error / invalid input / boundary / permission).
- Functionalities are discrete and traceable back to the problem/objective/cases.
- Scope citing real files (not generic).
- Testable acceptance criteria (idea: `/validate-task` will check exactly those items).
