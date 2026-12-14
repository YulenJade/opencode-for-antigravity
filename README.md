# OpenCode for Antigravity

[![Antigravity](https://img.shields.io/badge/Antigravity-Plugin-4285F4?logo=google&logoColor=white)](https://github.com/YulenJade/opencode-for-antigravity)
[![Version](https://img.shields.io/badge/version-v1.1.0-blue)](https://github.com/YulenJade/opencode-for-antigravity/blob/main/plugin.json)
[![OpenCode CLI](https://img.shields.io/badge/OpenCode-CLI-111827)](https://opencode.ai)
[![Model](https://img.shields.io/badge/Strategy-DeepSeek--First-10B981)](https://github.com/YulenJade/opencode-for-antigravity/blob/main/skills/opencode-worker/SKILL.md)
[![Node](https://img.shields.io/badge/node-18%2B-brightgreen?logo=node.js&logoColor=white)](https://nodejs.org)
[![Stars](https://img.shields.io/github/stars/YulenJade/opencode-for-antigravity?style=flat&color=f59e0b)](https://github.com/YulenJade/opencode-for-antigravity/stargazers)
[![Last Commit](https://img.shields.io/github/last-commit/YulenJade/opencode-for-antigravity)](https://github.com/YulenJade/opencode-for-antigravity/commits/main)

An Antigravity plugin that turns Antigravity into a lightweight orchestrator/reviewer delegating coding, refactoring, debugging, and heavy multi-file analysis to your local **OpenCode CLI** (`opencode run`) — with a **DeepSeek-first, quota-saving escalation ladder**, parallel git-worktree execution, and a live **side-pane Usage Dashboard**.

> 一个用于 Google Antigravity 的全局插件：让 Antigravity 默认担任轻量化总控与审查者，自动把写代码、改文件、重构、修 Bug 以及重度多文件代码分析委派给本地 **OpenCode CLI** 执行，主打 **DeepSeek 优先省额度策略**、并行 Worktree 替代 Swarm，并自带反重力侧边栏 **OpenCode 用量监控面板**。

---

## Features / 核心功能

- **Auto-Delegation Rule (`rules/AGENTS.md`)**
  - Antigravity automatically dispatches coding, file edits, refactoring, and heavy codebase/log analysis to `opencode run`, keeping Antigravity's own context slim and conserving quota.
  - Short Q&A, conceptual questions, web searches, or explicit "do it yourself / 不用 opencode" requests stay in Antigravity.
- **DeepSeek-First Quota-Saving Ladder (`skills/opencode-worker/SKILL.md`)**
  1. `opencode/deepseek-v4.1-flash-free` — default for routine coding, analysis, and bug fixes (0 quota burn).
  2. `opencode/deepseek-v4.1-flash` — OpenCode Go fast fallback when free tier is rate-limited.
  3. `opencode/deepseek-v4-pro` — complex multi-file architecture, deep debugging, or hard refactors.
  4. Optional parallel execution via concurrent `opencode run --auto --archived -w <slice>` in isolated git worktrees as a quota-saving alternative to `/swarm`.
- **One-Click Auto-Delegation Toggle & Strategy Switcher (`sidecars/opencode_usage/`)**
  - Toggle **自动调用 OpenCode** ON/OFF directly in the Antigravity side pane (syncs to gitignored `rules/AGENTS.local.md` without polluting your repo).
  - Switch between `极省 Free` / `均衡 Go` / `强力 Pro` model strategies on the fly.
- **Live OpenCode Session Sync (`GET /api/live`)**
  - Reads local `opencode.db` in read-only mode every 2.5s (with a live toggle and auto-pause when hidden) so you can watch OpenCode's active session status, tool calls (`read` / `edit` / `shell` / `reply`), and recent sessions right inside Antigravity.
- **Apple HIG Side-Pane Usage Dashboard**
  - Native macOS-inspired light/dark UI with KPI cards, Free / Go / API tier breakdown, daily activity chart, per-model token & cost table, time range filters (`今日` / `7 天` / `30 天` / `全部`), and a shortcut to the OpenCode Go web console.

---

## Prerequisites / 前置要求

1. **Google Antigravity** (Desktop 2.0 / CLI with plugin support)
2. **OpenCode CLI** installed and logged in locally (`opencode --version`, `opencode auth login`)
3. **Node.js** (used by Antigravity to run the sidecar UI)

---

## Installation / 安装方法

Clone this repository directly into your Antigravity global plugins directory:

将本仓库克隆到 Antigravity 的全局插件目录：

```bash
git clone https://github.com/YulenJade/opencode-for-antigravity.git ~/.gemini/config/plugins/opencode
```

### Allow `opencode` in Terminal Permissions / 放行终端命令权限

To avoid manual approval prompts on every run, add `opencode` to Antigravity's terminal command allowlist:

为了避免每次调用都弹窗确认，建议在反重力桌面端放行 `opencode` 命令：

`Settings` → `General` → `Permissions` → `Advanced` → `Tool permissions` → `Terminal commands` → add `opencode` (or click **Always Allow** on the first prompt).

### Restart or Reload / 生效方式

Antigravity automatically discovers plugins under `~/.gemini/config/plugins/`. If the side-pane dashboard does not appear immediately, restart Antigravity Desktop.

---

## Plugin Structure / 目录结构

```text
opencode/
├── plugin.json                        # Plugin manifest & suggested prompts
├── assets/
│   └── logo.png                       # Plugin icon
├── rules/
│   └── AGENTS.md                      # Always-on auto-delegation & quota-saving rules
├── skills/
│   └── opencode-worker/
│       └── SKILL.md                   # Delegation workflow, model ladder & worktree parallelism
└── sidecars/
    └── opencode_usage/
        ├── sidecar.json               # Side-pane UI registration
        ├── package.json               # ESM package config
        ├── main.mjs                   # Sidecar backend (wraps `opencode stats --json`)
        └── index.html                 # Light/dark adaptive usage dashboard UI
```

---

## Updating / 更新插件

```bash
cd ~/.gemini/config/plugins/opencode && git pull
```

---

## Notes & Disclaimer / 说明

- This is an unofficial community plugin for integrating [OpenCode](https://opencode.ai) with Google Antigravity.
- The OpenCode icon in `assets/logo.png` belongs to the OpenCode project.
- `opencode stats --json` reports local token, step, and cost statistics; cloud rolling quota percentages (e.g., OpenCode Go 5-hour / weekly limits) can be viewed via the **Go 控制台 ↗** button in the dashboard.
