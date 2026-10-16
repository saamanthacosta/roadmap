---
name: validate-task
description: "Validate a task from the Plane board (ROADMAP) by checking acceptance criteria, build/tests and the visual flow in the browser. Use when: '/validate-task ROADMAP-N', 'validate/confirm the task'. If it passes, moves to Done; if it fails, returns to Todo with the pending items."
argument-hint: "task identifier (e.g., ROADMAP-5)"
user-invocable: true
---

# Validate Task — ROADMAP (Plane)

Checks whether the implementation actually satisfies the task's **Acceptance criteria**, in three layers: (1) acceptance item by item, (2) automated build/tests, (3) visual flow in the browser.

## Plane Context (constants for this project)
- Project: `ROADMAP` → id `e8a2498d-dd23-413c-bc4f-c85f415522bd`
- States (ids):
  - Todo `557ae6cb-7b9b-4233-bd5d-1be5ab29b8fb`
  - In Progress `4986534d-bedc-4f4f-92cd-34bea4270c88`
  - Done `f17b2421-1710-4a58-950f-d1b7c8f47358`
- Label → where to look in the browser/UI mapping:
  - Chat → `src/components/App.tsx` (chat UI), `src/main.tsx`
  - LLM → `src/components/App.tsx` (call site, TODO in handleSend) + backend endpoint (not yet created)
  - Flowchart → roadmap graph rendering in `src/components/**` (not yet built)
  - A11y → `src/components/**`, `src/index.css`
  - Cloud → deployment artifacts (AWS Lambda/S3); no local files yet

## Cross-agent memory (task comments)
- **Retrieve:** read `plane_workitem_comment(action="list")` — the execute summary tells what was touched and where to focus validation.
- **Preserve (mandatory):** ALWAYS use `plane_workitem_comment(action="create", comment_html=...)` (prefix `[validate-task]`) with the acceptance checklist (✅/❌ per item), lint/build result and visual evidence. If reopening, list the pending items for `/execute-task` to resume. This comment is the cycle's output memory.

## When to Use
- After `/execute-task`, to confirm the task is ready.

## Procedure
1. **Fetch the task:** `plane_workitem(action="retrieve_by_identifier", workitem_identifier="ROADMAP-N")`. Extract the items from `<h2>Acceptance criteria</h2>`.
2. **Layer 1 — Acceptance item by item:**
   - For each criterion, verify in the code (and/or behavior) that it is satisfied.
   - Mark ✅/❌ per item mentally.
3. **Layer 2 — Lint + build (the project's real scripts):**
   - `pnpm lint 2>&1 | tail -n 50` (use `tail` to get only the relevant final content of the lint).
   - `pnpm build 2>&1 | tail -n 80` (use `tail` to get only the final summary of the build — errors, compiled routes and status).
   - There is no dedicated test suite; don't invent `pnpm test`.
   - Record failures with the exact error.
4. **Layer 3 — Browser (visual flow):**
   - **Kill the running app:** terminate any dev server/Next process on port 3000 (e.g., `pkill -f "next dev"` or `fuser -k 3000/tcp`).
   - **Start the app again:** launch `pnpm dev` in the background redirecting the log (e.g., `pnpm dev > /tmp/opencode/dev.log 2>&1 &`) and wait for `http://localhost:3000` to respond; use `tail -n 50 /tmp/opencode/dev.log` to check only the end of the log. This avoids problems from a broken build/stale state.
   - **Open the browser:** always use GUI (no headless). The `chrome-devtools` MCP connects to `http://localhost:9222`; confirm the instance runs WITHOUT `--headless`. If it is headless, close it and relaunch with GUI:
     `/opt/google/chrome/chrome --remote-debugging-port=9222 --user-data-dir=/tmp/opencode/chrome-profile --no-first-run --no-default-browser-check about:blank`
   - Use the browser tools to navigate to the label's path and **verify the criterion on the real screen** (e.g., click the category chips, add an item via the stepper, check whether the pill covers the buttons).
   - Capture the relevant state (snapshot) as evidence when useful.
   - **Close the browser** at the end of the test (close the pages/instance opened for validation).
5. **Decision:**
   - **All ✅ + build ok** → `plane_workitem(action="update")` with `state` = Done (`f17b2421-1710-4a58-950f-d1b7c8f47358`) and comment the result (mandatory, prefix `[validate-task]`).
   - **Any ❌** → `plane_workitem(action="update")` with `state` = Todo (`557ae6cb-7b9b-4233-bd5d-1be5ab29b8fb`) and update the description adding a `<h2>Pending validation</h2>` section listing the items that failed, for `/execute-task` to resume.
6. **Report** to the user: table/checklist of the criteria (passed/failed), build/tests result, visual evidence and the task's final state in Plane.
7. **Final condition:** if the task was moved to Done, the validation cycle is complete. Offer to commit the result with `git-commit-diff` (optionally with a commit message), already previously approved.

## Rules
- Browser always in **GUI** (no `--headless`): before validating visually, ensure the Chrome on `localhost:9222` has a visible window; if it is headless, relaunch without the flag.
- Only mark **Done** when ALL criteria pass AND the typecheck/tests are green.
- Don't "fix" code here — this skill validates. If something fails, document it and return it to execution.
- Be objective: concrete evidence (screen snippet, build output) instead of "it should be fine".
