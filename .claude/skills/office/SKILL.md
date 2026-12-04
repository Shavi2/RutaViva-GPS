---
name: office
description: Run a task with an "office" of 5 different oh-my-claudecode specialists (architect, developer, designer, QA, reviewer) working as one agent team on a shared task list. Use when the user types /office or asks for "the office", "my 5 agents" or "the whole team" on a task.
argument-hint: "<task description>"
---

# The Office: 5 specialists, one team

Like `/oh-my-claudecode:team 3:executor "<task>"`, but every desk has a different role.
You (the current session) are the **Office Manager**: you plan, assign, unblock and sign off. You do not do the desks' work yourself.

## The desks

| Desk | Teammate `name` | `subagent_type` | Job |
|------|-----------------|-----------------|-----|
| 1 | `architect` | `oh-my-claudecode:architect` | Reads the code, designs the approach, defines interfaces, answers design questions from the others |
| 2 | `developer` | `oh-my-claudecode:executor` | Writes the backend / core logic |
| 3 | `designer` | `oh-my-claudecode:designer` | Builds UI, layout, styling, UX copy (for non-UI work: docs and developer-facing surface) |
| 4 | `qa` | `oh-my-claudecode:test-engineer` | Writes and runs tests, reports bugs back to the owner by message |
| 5 | `reviewer` | `oh-my-claudecode:code-reviewer` | Reviews each finished task for bugs, security and quality before it counts as done |

## Workflow

1. **Brief** – Restate the task in 2–3 lines. If it is too vague to plan, ask the user one question first.
2. **Plan** – Break the task into small tasks with dependencies, each owned by one desk. Typical order:
   architect design → developer + designer in parallel → qa tests → reviewer review → fixes.
   Put them on the task list (TaskCreate / TodoWrite) with the owner's name in each task.
3. **Staff the office** – Spawn the 5 teammates with the Agent/Task tool, one call each, using the `name` and `subagent_type` from the table. Agent teams are implicit (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`): no TeamCreate. Each spawn prompt must include:
   - the overall goal and the full task list,
   - which tasks are theirs,
   - who the other four desks are and that they can message each other by name,
   - "mark your task done on the task list and message `reviewer` when code is ready for review".
   If a desk has nothing to do for this task, skip spawning it and say so.
4. **Run the floor** – Watch the task list and teammate messages. Unblock, re-assign, and resolve disagreements (architect has the final say on design, reviewer on whether code is ready).
5. **Sign off** – When every task is done and reviewed and the tests pass, ask each teammate to shut down, then give the user a short report: what was built, which desk did what, test results, and anything left open.

## Rules
- Never more than 5 teammates at once.
- Nothing is "done" until `qa` has tested it and `reviewer` has approved it.
- If the user adds `ralph` (e.g. `/office ralph build X`), keep looping on failed review or tests until they pass, the same way `/oh-my-claudecode:team ralph` does.
