# OpenCode+ (OpenCode Universal)

[![Antigravity](https://img.shields.io/badge/Antigravity-Plugin-4285F4?logo=google&logoColor=white)](https://github.com/mz-draft/opencode-for-antigravity)
[![Organization](https://img.shields.io/badge/org-mozhulabs-0ea5e9)](https://mz-draft.github.io/)
[![Version](https://img.shields.io/badge/version-v1.9.0-blue)](https://github.com/mz-draft/opencode-for-antigravity/blob/main/plugin.json)
[![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey)](https://github.com/mz-draft/opencode-for-antigravity)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](https://github.com/mz-draft/opencode-for-antigravity/blob/main/LICENSE)
[![OpenCode CLI](https://img.shields.io/badge/OpenCode-CLI-111827)](https://opencode.ai)
[![Model](https://img.shields.io/badge/Strategy-DeepSeek--First-10B981)](https://github.com/mz-draft/opencode-for-antigravity/blob/main/skills/opencode-worker/SKILL.md)
[![Node](https://img.shields.io/badge/node-18%2B-brightgreen?logo=node.js&logoColor=white)](https://nodejs.org)
[![Stars](https://img.shields.io/github/stars/mz-draft/opencode-for-antigravity?style=flat&color=f59e0b)](https://github.com/mz-draft/opencode-for-antigravity/stargazers)
[![Last Commit](https://img.shields.io/github/last-commit/mz-draft/opencode-for-antigravity)](https://github.com/mz-draft/opencode-for-antigravity/commits/main)

An Antigravity & standalone Web plugin that orchestrates **OpenCode CLI**, **Claude Code CLI**, **Codex CLI**, and **Third-Party API Relays** (OpenAI / Anthropic / OpenRouter / DeepSeek) — featuring a **DeepSeek-first quota-saving ladder**, **multi-profile relay switching**, **live model & image-model auto-detection**, **concurrent batching**, **cross-desktop MCP sync** (Claude Desktop / Claude Code / Cursor / Windsurf), and an **Apple Liquid Glass console** (`--web` standalone supported).

> 通用多引擎 AI 控制台与中转站插件：统一调度 **OpenCode CLI**、**Claude Code CLI**、**Codex CLI** 与**任意第三方 API 中转站**（OpenAI / Anthropic / OpenRouter / DeepSeek）。支持多配置方案切换、实时拉取并自动识别对话/生图模型、余额查询、并发批处理、一键同步 MCP 到外部桌面端（Claude Desktop / Claude Code / Cursor / Windsurf），并支持 `--web` 独立浏览器控制台。

<p align="center">
  <img src="docs/demo.gif" alt="OpenCode for Antigravity Demo" width="760" />
</p>

---

## Architecture / 工作原理

```mermaid
flowchart LR
    U[User Prompt] --> AGY[Antigravity Orchestrator]
    AGY -->|Reads local override| R[rules/AGENTS.md + AGENTS.local.md]
    AGY -->|AUTO_DELEGATE = ON| OC[opencode run --auto -m <model>]
    OC -->|Writes WAL SQLite| DB[(opencode.db)]
    UI[Liquid Glass Side-Pane Console] -->|POST /api/settings| R
    UI -->|GET /api/live 2.5s| DB
    UI -->|GET /api/stats & /api/models & /api/auth| OC
```

---

## Features / 核心功能

- **One-Click Auto-Delegation Toggle, 3-Level Scope & Dynamic Model Picker**
  - Toggle **自动调用 OpenCode / Auto-Delegate** ON or OFF right from the side pane. Syncs to gitignored `rules/AGENTS.local.md` without polluting your repository.
  - Choose **3 delegation scopes**: `仅编码 / Code Only`, `标准省流 / Standard`, or `极限全量 / Max Save` (routes writing, translation, summaries, and long answers to OpenCode too).
  - Switch between `极省 Free` / `均衡 Go` / `强力 Pro`, or pick **any local model** discovered from `opencode models`.
- **Live OpenCode Session Sync & Stall Detection (`GET /api/live`)**
  - Polls local `opencode.db` in read-only mode every 2.5s (auto-pauses when hidden) to display active session status, elapsed time, and an interactive timeline of tool steps (`read` / `edit` / `write` / `shell` / `think` / `reply` — click any step to expand full details).
  - Automatically alerts when an active task has no progress for 90s+ with a one-click **Switch to Go** action.
- **In-Pane Account Status, Quick Login & One-Click Self-Update (`GET /api/auth`, `GET /api/version`, `POST /api/update`)**
  - Displays connected providers via `opencode auth list` (never exposes secrets) and launches `opencode auth login` directly in Terminal on macOS/Windows (or copies the command on Linux).
  - View installed plugin version & git commit, check GitHub for updates with one click, and pull updates directly from inside the side pane while preserving local settings.
- **Apple Liquid Glass UI, Host Theme Sync & Bilingual (`中文` / `EN`)**
  - Sticky Liquid Glass navigation header with official OpenCode icon, spring-animated sliding segmented controls, **Liquid Glass rich hover tooltips** explaining every control & metric, Screen Time-style activity chart, and skeleton loaders.
  - **Live Antigravity Host Theme Sync**: listens to Antigravity's `theme-change` CSS variables (`--background` / `--foreground`) so the side pane seamlessly matches Antigravity's own light/dark appearance even if your OS theme differs.
- **Parallel Git-Worktree Execution**
  - Run independent coding slices concurrently via `opencode run --auto --archived -w <slice>` as a quota-saving alternative to `/swarm`.

---

## Projected Antigravity Quota Savings / 预计节省的 Antigravity 额度

> Estimated / projected for a typical multi-step coding or debugging task — not a benchmark guarantee.

| Metric | Without Plugin (Direct Antigravity) | With Plugin (Antigravity + OpenCode) |
| --- | --- | --- |
| Antigravity Quota Used | 100% baseline (5–20 tool-loop turns, full history re-billed every round) | **~10%–30%** (1–2 orchestrator turns → **~70%–90% saved**) |
| Context Bloat | Fast growth toward 180K–200K compaction | Slim thread (file reads, test retries, and DCP compression stay in OpenCode) |

**Why It Works:**

- **Tool-Loop Offloading** — Read/edit/test loops run in local OpenCode instead of re-billing Antigravity's full history every turn.
- **Headless agy-worker Isolation** — Clean child sessions start lean (19.7K → 10.8K start tokens, -45%) without dragging the main thread along.
- **Zero-Overhead Simple Q&A** — Quick questions and small edits stay in Antigravity — no delegation, no extra handshake.

---

## Prerequisites / 前置要求

1. **Google Antigravity** (Desktop 2.0 / CLI with plugin support)
2. **OpenCode CLI** installed locally (`opencode --version`)
3. **Node.js 18+** (used by Antigravity to run the sidecar UI)

---

## Installation / 安装方法

### One-Line Install / 一键安装

**macOS / Linux:**
```bash
curl -fsSL https://raw.githubusercontent.com/mz-draft/opencode-for-antigravity/main/install.sh | bash
```

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/mz-draft/opencode-for-antigravity/main/install.ps1 | iex
```

### Manual Clone / 手动克隆

```bash
git clone https://github.com/mz-draft/opencode-for-antigravity.git ~/.gemini/config/plugins/opencode
```

### Allow `opencode` in Terminal Permissions / 放行终端命令权限

`Settings` → `General` → `Permissions` → `Advanced` → `Tool permissions` → `Terminal commands` → add `opencode` (or click **Always Allow** on the first prompt).

Restart Antigravity Desktop if the **OpenCode 控制台** side pane does not appear immediately.

---

## Plugin Structure / 目录结构

```text
opencode/
├── plugin.json                        # Plugin manifest & suggested prompts
├── install.sh                         # One-line installer & updater (macOS / Linux)
├── install.ps1                        # One-line installer & updater (Windows PowerShell)
├── LICENSE                            # MIT License
├── assets/
│   └── logo.png                       # Plugin & side-pane header icon
├── rules/
│   └── AGENTS.md                      # Always-on auto-delegation rules (respects AGENTS.local.md)
├── skills/
│   └── opencode-worker/
│       └── SKILL.md                   # Delegation workflow, model ladder & worktree parallelism
├── scripts/
│   └── run-opencode.mjs               # 150s stall & loop watchdog with auto-escalation
├── cheapai/
│   └── mcp-server.mjs                 # Zero-dependency MCP for third-party API review, batching & image gen
├── mcp_config.json                    # Antigravity MCP registration for third-party API tools
├── skills/
│   ├── opencode-worker/SKILL.md       # Delegation workflow, model ladder & worktree parallelism
│   ├── cheapai-relay/SKILL.md         # Cross-model review, concurrent batching & image generation workflow
│   └── poteto-agentic-playbook/       # Bilingual agentic workflow, reverse interview & high-trust engineering skill
│       └── SKILL.md
└── sidecars/
    └── opencode_usage/
        ├── sidecar.json               # Side-pane UI registration
        ├── package.json               # ESM package config
        ├── main.mjs                   # Backend APIs (/api/settings, /api/cheapai*, /api/auth, /api/models, /api/live, /api/stats)
        └── index.html                 # Apple Liquid Glass bilingual console UI (with Third-Party API & multi-profile drawer)
```

---

## Third-Party API & Custom Providers / 接入第三方 API 与自定义模型

Besides OpenCode's built-in Free and OpenCode Go models, you can connect **any third-party API** (DeepSeek API, OpenAI, Anthropic, OpenRouter, SiliconFlow, OneAPI/NewAPI relays, or local Ollama) in OpenCode and use it directly inside Antigravity:

除了 OpenCode 自带的免费模型和 Go 会员模型外，你还可以给 OpenCode 接入**任意第三方 API**（DeepSeek 官方 API、OpenRouter、硅基流动、OneAPI/NewAPI 中转站、本地 Ollama 等），并在本插件中直接调用：

1. **Connect in OpenCode / 在 OpenCode 中添加 API**  
   Click **登录 / 切换 (Sign In / Switch)** in the side pane (or run `opencode auth login` in terminal), or configure a custom OpenAI-compatible provider in `~/.config/opencode/opencode.json`.
2. **Refresh & Select / 刷新并选用**  
   Click the **↻** refresh icon in the **OpenCode 控制台** header → pick your third-party model under the **自有 API / Custom API** group in **指定首选模型 (Preferred Model)**.
3. **Auto-Delegation & Watchdog / 自动委派与兜底**  
   The plugin syncs your selected API model to `rules/AGENTS.local.md`, runs it first via `scripts/run-opencode.mjs`, automatically escalates along your fallback ladder if rate-limited/stalled, and tracks its tokens & cost in the **API** tier breakdown.

---

## Updating / 更新插件

- **In-Pane One-Click Update / 插件内一键更新**: Open the **OpenCode 控制台** side pane → click **检查 / Check** and **更新 / Update**.
- **CLI Update / 命令行更新**:

```bash
cd ~/.gemini/config/plugins/opencode && git pull
```

---

## FAQ / 常见问题

- **How does OpenCode for Antigravity save quota? / 如何帮 Antigravity 省额度？**  
  Antigravity acts as a slim orchestrator while offloading code editing, refactoring, and heavy file analysis to local `opencode run` (starting with free DeepSeek models before escalating to OpenCode Go).
- **Does it support Windows? / 支持 Windows 吗？**  
  Yes — `v1.5.0+` uses Node.js built-in `node:sqlite` for zero-dependency live sync, supports Windows terminal login, and provides `install.ps1`.
- **Will updating overwrite my toggle or model preferences? / 更新会覆盖本地设置吗？**  
  No. Local preferences are stored in gitignored `.state.json` and `rules/AGENTS.local.md`.

---

## Links & Disclaimer / 链接与说明

- **Documentation Site / 项目官网**: https://mz-draft.github.io/opencode-for-antigravity/
- Unofficial community plugin for integrating [OpenCode](https://opencode.ai) with Google Antigravity.
- The OpenCode icon in `assets/logo.png` belongs to the OpenCode project.
- `opencode stats --json` reports local token, step, and cost statistics; cloud rolling quota percentages (e.g., OpenCode Go 5-hour / weekly limits) can be viewed via the **Go ↗** button in the top bar.
