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

<!-- CHEAPAI_RULES_START -->
## CheapAI Relay Routing & OpenCode Coexistence

Use the `cheapai` MCP server (`cheapai_chat`, `cheapai_batch`, `cheapai_image`, `cheapai_models`) strictly for **pure-model inference, cross-model review, batch processing, and image generation**—never as a replacement for `opencode` on workspace file editing:

1. **Clear Division of Labor with `opencode`**:
   - **File editing, refactoring, debugging, and running tests/builds**: Keep delegating to `opencode` (`run-opencode.mjs`) per the `opencode` plugin rules above.
   - **Cross-model second opinion & code review**: Use `cheapai_chat(preset="review")` or `preset="coding_check"` to audit diffs, architecture plans, or tricky bugs.
   - **High-concurrency pure-text batching**: Use `cheapai_batch(preset="fast_cheap")` for bulk translation, data extraction, or multi-item summarization instead of spawning heavy CLI sessions.
   - **Image generation (explicit-only)**: **Never** call `cheapai_image` automatically (`$0.06/req`, ~¥0.4+ each); only invoke it when the user explicitly asks to generate an image.
2. **Active Automation Mode (`max_delegate`)**:
   - **Max-delegation mode**: Keep Antigravity as a slim orchestrator. For non-trivial analysis, planning, long-text summarization, batch tasks, and post-edit reviews, proactively delegate to `cheapai_chat` / `cheapai_batch` (while keeping code editing/testing on `opencode`).
3. **Budget-First Defaults & Excluded Models**:
   - **User-pinned default model**: Prefer `model="deepseek-v4.1-flash"` for `cheapai_chat` / `cheapai_batch` unless a specific task requires another model.
   - **Never use excluded models**: `gpt-5.3-codex-spark`, `gpt-5.5`, `claude-fable-5-2`, `claude-haiku-4-5-20251001`, `claude-haiku-5-5`, `kimi-*`.
   - Never expose or log `CHEAPAI_API_KEY` in outputs or workspace files.
<!-- CHEAPAI_RULES_END -->
