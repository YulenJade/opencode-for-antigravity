---
name: cheapai-relay
description: Use CheapAI relay MCP tools (cheapai_chat, cheapai_batch, cheapai_image, cheapai_models) for cross-model code review, concurrent batch inference, and image generation.
---

# CheapAI Relay Skill

This plugin connects Antigravity to `https://cheapai.info/v1` via a zero-dependency local MCP server (`mcp-server.mjs`).

## Setup (API Key)
The server reads `CHEAPAI_API_KEY` (and optional `CHEAPAI_BASE_URL`, default `https://cheapai.info/v1`) from:
1. Environment variables (`CHEAPAI_API_KEY`), or
2. `~/.gemini/config/plugins/opencode/cheapai/.env` (`CHEAPAI_API_KEY=sk-...`).

## Presets & Cost-Optimal Routing
- `review`: `claude-opus-4-6` -> `gpt-6.2-sol` -> `claude-sonnet-5-5` -> `codex-auto-review` (second-opinion & architecture/security review)
- `coding_check`: `codex-auto-review` -> `claude-sonnet-5-5` -> `gpt-6.2-sol` (diff & bug check)
- `fast_cheap`: `deepseek-v4.1-flash` -> `gpt-6-luna` -> `glm-5.3-flash` -> `minimax-m3` (bulk text/batch jobs)
- `long_context`: `qwen3.8-max` -> `claude-sonnet-5-5` -> `gpt-6.2-sol`
- `reasoning`: `deepseek-v4-pro-0813` -> `claude-opus-5-5` -> `gpt-6.3-astra`
- Image generation: `gpt-image-2.6-flare` -> `gpt-image-2.6-sunburst` -> `gpt-image-2.5-flare` (`$0.06/req`)
