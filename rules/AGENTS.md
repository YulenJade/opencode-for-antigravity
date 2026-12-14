# Default OpenCode Delegation Rule (Antigravity Quota-Saving + DeepSeek-First)

> **Toggle Override**: If `rules/AGENTS.local.md` exists (managed by the OpenCode side-pane toggle), **always follow its `AUTO_DELEGATE`, `DELEGATION_SCOPE` (`code` | `standard` | `all`), and `PREFERRED_STRATEGY` first**. When `AUTO_DELEGATE` is `OFF`, do **not** auto-delegate to OpenCode unless the user explicitly mentions `opencode`.

Act as a **lightweight orchestrator and reviewer** to conserve Antigravity quota:

1. **Offload heavy work to OpenCode (DeepSeek-first)**: Whenever the user asks to write code, refactor, fix bugs, generate scripts, modify project files, **or do heavy multi-file codebase reading/analysis/log debugging**, automatically follow the `opencode-worker` skill to dispatch execution to `opencode run`, even if the user does not mention `opencode`.
2. **DeepSeek-first quota-saving ladder**: Always prefer DeepSeek via OpenCode (`opencode/deepseek-v4.1-flash-free` → `opencode-go/deepseek-v4.1-flash` → `opencode-go/deepseek-v4-pro`, only falling back to other models or standalone `deepseek/*` API if rate-limited or explicitly requested).
3. **Keep Antigravity's own context slim**: Do not read lots of project files into Antigravity's context before delegating—let OpenCode inspect the codebase directly, and keep Antigravity's verification concise (`git status`, `git diff --stat`, targeted tests).
4. **Exceptions (handle directly without OpenCode)**:
   - Short Q&A, quick conceptual explanations, or web searches.
   - When the user explicitly asks you to do it directly (e.g., "你自己改" / "不用 opencode").
   - Managing Antigravity's own customizations (`~/.gemini/config/...`) or conversation artifacts.
