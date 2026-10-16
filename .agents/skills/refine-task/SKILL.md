---
name: refine-task
description: "Refine an existing task on the Plane board (ROADMAP) by cross-checking its scope against the current code. Use when: '/refine-task ROADMAP-N', 'refine/update the task', or when the code changed and the task description became outdated. Updates Scope + Acceptance criteria based on the real files."
argument-hint: "task identifier (e.g., ROADMAP-5)"
user-invocable: true
---

# Refine Task — ROADMAP (Plane)

Reopens a task, compares what it describes against the **current** state of the code and rewrites Scope + Acceptance criteria to reflect reality.

## Plane Context (constants for this project)
- Project: `ROADMAP` → id `e8a2498d-dd23-413c-bc4f-c85f415522bd`
- Label → likely paths mapping (confirm by reading the code):
  - Chat → `src/components/App.tsx` (chat UI), `src/main.tsx`
  - LLM → `src/components/App.tsx` (call site, TODO in handleSend) + backend endpoint (not yet created)
  - Flowchart → roadmap graph rendering in `src/components/**` (not yet built)
  - A11y → `src/components/**`, `src/index.css`
  - Cloud → deployment artifacts (AWS Lambda/S3); no local files yet

## Cross-agent memory (task comments)
The thread holds the previous agents' decisions — it is your input memory.
- **Retrieve:** before refining, read the full history with `plane_workitem_comment(action="list")` and consider decisions/assumptions recorded by create/execute/validate.
- **Preserve:** after updating the description, use `plane_workitem_comment(action="create", comment_html=...)` (prefix `[refine-task]`) explaining WHAT changed in the scope and WHY (e.g., "file X renamed; criterion Y adjusted to...").

## When to Use
- Before executing a task, to make sure the scope still matches the code.
- When the task sat idle and the code evolved underneath it.

## Procedure
1. **Fetch the task** by identifier: `plane_workitem(action="retrieve_by_identifier", workitem_identifier="ROADMAP-5")`. Note down `id`, `name`, `labels`, `priority`, `state` and the current description.
2. **Read the current code.** From the label's paths + inferring from the description, open the involved files with `read_file`/`grep_search`. Understand how it is NOW (not what the task assumes).
3. **Re-derive the functionalities from the code.** Don't trust the old list. For each functionality/part of the task, decide where it lives in the code NOW and what action is needed on it: **edit** (change existing), **check** (verify behavior/state — no change expected), **create** (new file/route/handler), or **delete** (remove dead/obsolete code). Record the concrete file path(s) for each.
4. **Diagnose divergences** between the description and reality:
   - Files that changed name/location.
   - Functionalities/scope steps already done, moved, or no longer making sense.
   - Acceptance criteria that became inaccurate.
5. **Grill the user:** ask as many questions as needed if anything is unclear. Don't make things up — if in doubt about what the task should do, ask before updating. Don't invent behavior. Use the `question` tool.
6. **Rewrite the description** in HTML with the same sections (context, Problem, Objective, Personas*, Cases + edge cases, Functionalities, Scope, Acceptance criteria, Prototype/Wireframe* — `*` UI tasks only), correcting paths and steps. Keep what remains valid. In `<h2>Functionalities</h2>`, list each functionality with its file path(s) and action — edit / check / create / delete — as re-derived in step 3.
7. **Update** with `plane_workitem(action="update")` (`project_id`, `workitem_id`, new `description_html`; adjust `labels` (UUIDs)/`priority` if needed). Pass only the fields that change.
8. **Report** the changes: what was outdated, what was fixed (including any functionality whose files/action changed) and the task's current state. If the task is now impossible/invalid, suggest cancelling it (`state` → Cancelled) instead of refining.

## Quality
- Never invent behavior — every scope step must correspond to something verifiable in the code.
- Functionalities are re-derived from the current code, not copied from the old description; each carries real file path(s) + an action (edit / check / create / delete).
- If unsure about a point, ask before saving.
