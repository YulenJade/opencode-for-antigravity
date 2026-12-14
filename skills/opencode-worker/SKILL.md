---
name: opencode-worker
description: >-
  Delegate coding, refactoring, debugging, or analysis tasks to the local OpenCode CLI (`opencode run`)
  and verify the results. Use whenever the user asks Antigravity to command, orchestrate, or dispatch
  work to OpenCode or an OpenCode-configured model.
---

# OpenCode Worker Orchestration

Use this skill when acting as the coordinator/reviewer while delegating concrete execution tasks to the local `opencode` CLI (`/opt/homebrew/bin/opencode`).

## 1. Environment & Execution Rules

- Always run `opencode` inside the **active Antigravity workspace directory** (the same folder shown in Antigravity's left sidebar) unless the user explicitly targets another path.
- Keep commands simple and directly prefixed with `opencode` (avoid shell wrappers or `&&` chains) so user command approvals remain prefix-matchable.
- Always pass `--auto` on non-interactive `opencode run` calls so OpenCode does not hang waiting for interactive permission prompts.
- Pass `--title "<concise task or Antigravity conversation title>"` on `opencode run` calls so sessions appear cleanly named in the side-pane Live Sync instead of random snippets.
- **Auto-Escalation on Stall / Timeout**: Prefer invoking `node ~/.gemini/config/plugins/opencode/scripts/run-opencode.mjs --title "<title>" "<prompt>"` (it reads `.state.json` live, kills any stalled run after 90s of silence or rate-limit errors, and automatically escalates to the next model in your strategy ladder). If calling `opencode run` directly, set `NotificationTimeoutSeconds: 90`—when notified, check `manage_task(status)`; if stalled with no recent progress, kill it and immediately re-run with the next fallback model (`opencode-go/deepseek-v4.1-flash` → `opencode-go/deepseek-v4-pro`).

## 2. Model Selection Policy (DeepSeek-First & Quota-Saving)

The user wants to **preserve Antigravity quota** and **prefer DeepSeek models via OpenCode** as much as possible, using their **OpenCode Go** membership first before standalone API keys.

Escalation order (unless the user explicitly names another model):

1. **User-specified model**: If the user explicitly names a model, use that exact model (`opencode models` to verify the ID).
2. **Tier 1 — Free DeepSeek (Default for routine, analysis, exploration, and simple coding)**:
   - Prefer `opencode/deepseek-v4.1-flash-free`.
   - If rate-limited, briefly rotate to other free models (`opencode/mimo-v2.6-flash-free`, `opencode/big-pickle`) or step directly to Tier 2 DeepSeek Go.
3. **Tier 2 — OpenCode Go DeepSeek (Medium to complex coding, refactoring, debugging)**:
   - Use `opencode-go/deepseek-v4.1-flash` first for fast, low-burn Go usage.
   - Step up to `opencode-go/deepseek-v4-pro` for complex architecture, deep debugging, or multi-file refactors.
4. **Tier 3 — Fallback (Only if OpenCode Go DeepSeek is rate-limited or fails)**:
   - Fall back to low-burn Go alternatives (`opencode/glm-5.3-flash`, `opencode/qwen3.8-flash`, `opencode/kimi-k3.1-pro`) or the user's standalone DeepSeek API (`deepseek/deepseek-flash` / `deepseek/deepseek-v4-pro`) and clearly inform the user.
   - **Never auto-select** expensive flagship models (`claude-sonnet-5-5`, `claude-opus-5-5`, `gpt-6.1-sol`, etc.) unless explicitly requested.
5. **Save Antigravity's own quota too**:
   - Do **not** read large sets of files into Antigravity's own context if OpenCode can inspect and edit them directly—delegate the full read+edit job to `opencode run` in one clean shot.
   - Keep Antigravity's verification lightweight (`git status`, `git diff --stat`, targeted test commands) instead of dumping huge files into Antigravity's context.
   - Always state which model was used (and any fallback) when reporting back.

## 3. Delegation Workflow

Follow this 4-step loop:

### Step 1: Scope Before Dispatching
Before calling `opencode run`, define:
- Exact goal and target files/directories.
- Constraints (style, API compatibility, files not to touch).
- Concrete acceptance criteria (tests, build commands, expected behavior).

### Step 2: Dispatch via `opencode run`
Run `opencode` in non-interactive mode from the workspace directory:

```bash
opencode run --auto -m <provider/model> "<clear, self-contained task prompt>"
```

Useful optional flags:
- `-f <path>`: Attach specific reference files to the prompt.
- `-w <name>`: Run in an isolated git worktree (recommended for risky refactors or parallel tasks).
- `--archived`: Keep scripted runs out of the interactive OpenCode session list.
- `-c` / `-s <session_id>`: Continue a previous session for follow-up fixes.

For long-running coding tasks, set a reasonable `NotificationTimeoutSeconds` (e.g. `120`) instead of polling.

### Step 3: Verify Independently
Never rely solely on OpenCode's summary. After `opencode run` exits:
1. Run `git status` and `git diff` (sandboxed) to inspect every change.
2. Run relevant tests, linters, or builds (sandboxed) to verify correctness.

### Step 4: Iterate or Report
- If verification fails, capture the exact error output and dispatch a targeted fix (using `-c` to keep session context if appropriate).
- Once verified, report concisely to the user: which model was used, what changed, and the verification results.

## 4. Parallel Execution (Quota-Saving Swarm Alternative)

When a large task splits into **2–4 independent, non-overlapping subtasks** (e.g., separate modules, test suites, or parallel refactors), prefer parallel OpenCode worktrees over Antigravity `/swarm` to avoid multiplying Antigravity quota burn:

1. **Partition strictly**: Assign each subtask clear, non-overlapping file ownership and acceptance criteria before launching.
2. **Launch concurrently in isolated git worktrees**:
   Invoke multiple `run_command` calls in the same turn with `WaitMsBeforeAsync: 500` and `NotificationTimeoutSeconds: 180` (do not poll—wait for completion notifications):
   ```bash
   opencode run --auto --archived -w <slice-name> -m opencode/deepseek-v4.1-flash-free "<slice prompt>"
   ```
   (Use `opencode-go/deepseek-v4.1-flash` or `opencode-go/deepseek-v4-pro` for harder slices, following the DeepSeek-first ladder.)
3. **Integrate & clean up**:
   Once all parallel runs finish, inspect each worktree's `git status` / `git diff --stat`, merge or cherry-pick the verified branches into the main workspace, resolve any conflicts, and clean up temporary worktrees (`git worktree remove <path>`).
4. **Single unified verification**:
   Run tests/lint/build once on the integrated workspace and report each slice's model, changes, and verification status.
