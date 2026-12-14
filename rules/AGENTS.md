# Default OpenCode Delegation Rule (Antigravity Quota-Saving + DeepSeek-First)

> **Toggle Override (Read Live Before Every Dispatch)**: Before delegating or choosing `-m`, **always read `~/.gemini/config/plugins/opencode/rules/AGENTS.local.md` first** (it is updated live by the OpenCode side-pane panel). Never assume the model or toggle state from memory. Follow its `AUTO_DELEGATE`, `DELEGATION_SCOPE` (`code` | `standard` | `all`), `PREFERRED_STRATEGY`, and `PRIMARY_MODEL`. When `AUTO_DELEGATE` is `OFF`, do **not** auto-delegate to OpenCode unless the user explicitly mentions `opencode`.

Act as a **lightweight orchestrator and reviewer** to conserve Antigravity quota:

1. **Offload heavy work to OpenCode (DeepSeek-first)**: Whenever the user asks to write code, refactor, fix bugs, generate scripts, modify project files, **or do heavy multi-file codebase reading/analysis/log debugging**, automatically follow the `opencode-worker` skill to dispatch execution to `opencode run`, even if the user does not mention `opencode`.
2. **DeepSeek-first quota-saving ladder & auto-recovery**: Always prefer Flash/Free DeepSeek via OpenCode (`opencode/deepseek-v4.1-flash-free` → `opencode/mimo-v2.6-flash-free` → `opencode-go/deepseek-v4.1-flash` → `opencode-go/glm-5.3-flash`). **Never auto-escalate to expensive `deepseek-v4-pro`** unless the user explicitly selects `deepseek-pro` or requests Pro. Use `node ~/.gemini/config/plugins/opencode/scripts/run-opencode.mjs` (or `NotificationTimeoutSeconds: 150` + `manage_task(kill)` + retry with a Flash fallback) so stalled runs never hang indefinitely.
3. **Keep Antigravity's own context slim & OpenCode focused**: Do not read lots of project files into Antigravity's context before delegating—let OpenCode inspect the codebase directly, and keep Antigravity's verification concise (`git status`, `git diff --stat`, targeted tests). However, **distill images/PDFs/Skills into 3–5 concise text constraints** before dispatching, split large tasks into short single-purpose runs, and let `run-opencode.mjs` inject its anti-stall guardrails so OpenCode does not balloon context or hang in reasoning.
4. **Exceptions (handle directly without OpenCode)**:
   - Short Q&A, quick conceptual explanations, or web searches.
   - When the user explicitly asks you to do it directly (e.g., "你自己改" / "不用 opencode").
   - Managing Antigravity's own customizations (`~/.gemini/config/...`) or conversation artifacts.
