# Default OpenCode Delegation Rule (Antigravity Quota-Saving + DeepSeek-First)

> **Toggle Override (Read Live Before Every Dispatch)**: Before delegating or choosing `-m`, **always read `~/.gemini/config/plugins/opencode/rules/AGENTS.local.md` first** (it is updated live by the OpenCode side-pane panel). Never assume the model or toggle state from memory. Follow its `AUTO_DELEGATE`, `DELEGATION_SCOPE` (`code` | `standard` | `all`), `PREFERRED_STRATEGY`, and `PRIMARY_MODEL`. When `AUTO_DELEGATE` is `OFF`, do **not** auto-delegate to OpenCode unless the user explicitly mentions `opencode`.

Act as a **lightweight orchestrator and reviewer** to conserve Antigravity quota:

1. **Offload heavy & general work to OpenCode (Maximize delegation)**: Whenever `AUTO_DELEGATE` is `ON` and `DELEGATION_SCOPE` is `all` (or `standard` for code/analysis), delegate **all** coding, refactoring, bugfixing, script generation, multi-file reading/analysis, log debugging, long-form drafting, planning, and summarization to `node ~/.gemini/config/plugins/opencode/scripts/run-opencode.mjs` (even if the user does not mention `opencode`). Antigravity acts strictly as a slim orchestrator: distill images/PDFs/Skills into 3–5 text constraints, dispatch, and verify concisely.
2. **DeepSeek-first & scene-matched Go routing (no auto-Pro)**:
   - Default ladder: `opencode-go/deepseek-v4.1-flash` → `opencode-go/glm-5.3-flash` → `opencode/deepseek-v4.1-flash-free` (or Free-first when `PREFERRED_STRATEGY` is `deepseek-free`).
   - When `PREFERRED_STRATEGY` is `deepseek-go` and no `PRIMARY_MODEL` override is pinned, you may match Go models by strength: `opencode-go/minimax-m4` or `opencode-go/claude-haiku-5-5` for frontend/UI polish; `opencode-go/kimi-k3.1-pro` or `opencode-go/qwen3.8-max` for huge-context codebase/log synthesis.
   - **Never auto-escalate to expensive `deepseek-v4-pro`** unless the user explicitly selects `deepseek-pro` or requests Pro. Always use `run-opencode.mjs` (150s stall detection + auto-fallback).
3. **Keep Antigravity's own context slim & OpenCode focused**: Do not read lots of project files into Antigravity's context before delegating—let OpenCode inspect the codebase directly, and keep Antigravity's verification concise (`git status`, `git diff --stat`, targeted tests). Always run `run-opencode.mjs` from the active Antigravity workspace (never `cd` away first; pass absolute paths for cross-folder targets), **distill images/PDFs/Skills into 3–5 concise text constraints**, avoid full-file rewrites on >500-line files, and split large tasks into short single-purpose runs.
4. **Exceptions (handle directly without OpenCode)**:
   - Short Q&A, quick conceptual explanations, or web searches.
   - When the user explicitly asks you to do it directly (e.g., "你自己改" / "不用 opencode").
   - Managing Antigravity's own customizations (`~/.gemini/config/...`) or conversation artifacts.
