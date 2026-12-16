import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.join(__dirname, '.env');
const SETTINGS_PATH = path.join(__dirname, 'settings.json');
const RULES_PATH = path.join(__dirname, '..', 'rules', 'AGENTS.md');
const PANEL_HTML_PATH = path.join(__dirname, 'panel.html');
const PANEL_URI = 'ui://cheapai/panel.html';

const ALL_SELECTABLE_MODELS = [
  'claude-opus-4-6',
  'claude-opus-5-5',
  'claude-sonnet-5-5',
  'claude-haiku-4-5',
  'gpt-6.2-sol',
  'gpt-6.3-astra',
  'gpt-6-luna',
  'codex-auto-review',
  'deepseek-v4.1-flash',
  'deepseek-v4-pro-0813',
  'qwen3.8-max',
  'qwen3.7-max',
  'glm-5.3',
  'minimax-m3',
  'mimo-v2.6-flash',
  'mimo-v2.6-pro',
];

const EXCLUDED_MODELS = new Set([
  'gpt-5.3-codex-spark',
  'gpt-5.5',
  'claude-fable-5-2',
  'claude-haiku-4-5-20251001',
  'claude-haiku-5-5',
]);

function isExcludedModel(model) {
  const m = String(model || '').trim().toLowerCase();
  return EXCLUDED_MODELS.has(m) || m.startsWith('kimi-');
}

const PRESETS = {
  review: ['claude-opus-4-6', 'gpt-6.2-sol', 'claude-sonnet-5-5', 'codex-auto-review'],
  coding_check: ['codex-auto-review', 'claude-sonnet-5-5', 'gpt-6.2-sol'],
  fast_cheap: ['deepseek-v4.1-flash', 'gpt-6-luna', 'minimax-m3', 'mimo-v2.6-flash'],
  long_context: ['qwen3.8-max', 'claude-sonnet-5-5', 'gpt-6.2-sol'],
  reasoning: ['deepseek-v4-pro-0813', 'claude-opus-5-5', 'gpt-6.3-astra'],
};

const IMAGE_MODELS = ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.5-flare'];

function loadEnvFile() {
  const out = {};
  if (!fs.existsSync(ENV_PATH)) return out;
  const raw = fs.readFileSync(ENV_PATH, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function getConfig() {
  const fileEnv = loadEnvFile();
  const baseUrl = (fileEnv.CHEAPAI_BASE_URL || process.env.CHEAPAI_BASE_URL || 'https://cheapai.info/v1').replace(/\/+$/, '');
  const apiFormat = (fileEnv.CHEAPAI_API_FORMAT || process.env.CHEAPAI_API_FORMAT || 'openai') === 'anthropic' ? 'anthropic' : 'openai';
  const apiKey = fileEnv.CHEAPAI_API_KEY || process.env.CHEAPAI_API_KEY || '';
  const cnApiKey = fileEnv.CHEAPAI_CN_API_KEY !== undefined ? fileEnv.CHEAPAI_CN_API_KEY : (process.env.CHEAPAI_CN_API_KEY || '');
  const imageApiKey = fileEnv.CHEAPAI_IMAGE_API_KEY !== undefined ? fileEnv.CHEAPAI_IMAGE_API_KEY : (process.env.CHEAPAI_IMAGE_API_KEY || '');
  const customModels = (fileEnv.CHEAPAI_CUSTOM_MODELS || '')
    .split(',')
    .map((s) => s.trim())
    .filter((m) => m && !isExcludedModel(m));
  return { baseUrl, apiFormat, apiKey, cnApiKey, imageApiKey, customModels };
}

function pickApiKeyForModel(model, config) {
  const m = String(model || '').toLowerCase();
  if (m.startsWith('gpt-image-')) {
    return config.imageApiKey || config.apiKey;
  }
  if (/^(deepseek-|glm-|kimi-|mimo-|minimax-|qwen|hy\d)/.test(m)) {
    return config.cnApiKey || config.apiKey;
  }
  return config.apiKey || config.cnApiKey;
}

function loadSettings() {
  const defaults = { mode: 'review_only', preferredModel: 'auto', preferredImageModel: 'auto', allowAutoImage: false, allowOpenCodeMcp: true, selectedModels: [] };
  try {
    if (!fs.existsSync(SETTINGS_PATH)) return defaults;
    const raw = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
    const mode = ['review_only', 'max_delegate', 'off'].includes(raw.mode) ? raw.mode : 'review_only';
    const preferredModel =
      typeof raw.preferredModel === 'string' && raw.preferredModel.trim() && !isExcludedModel(raw.preferredModel)
        ? raw.preferredModel.trim()
        : 'auto';
    const preferredImageModel =
      typeof raw.preferredImageModel === 'string' && raw.preferredImageModel.trim() && !isExcludedModel(raw.preferredImageModel)
        ? raw.preferredImageModel.trim()
        : 'auto';
    const selectedModels = Array.isArray(raw.selectedModels)
      ? [...new Set(raw.selectedModels.map((m) => String(m || '').trim()).filter((m) => m && !isExcludedModel(m)))]
      : [];
    return {
      mode,
      preferredModel,
      preferredImageModel,
      allowAutoImage: Boolean(raw.allowAutoImage),
      allowOpenCodeMcp: typeof raw.allowOpenCodeMcp === 'boolean' ? raw.allowOpenCodeMcp : true,
      selectedModels,
    };
  } catch {
    return defaults;
  }
}

function syncOpenCodeMcpEnabled(enabled) {
  const home = process.env.HOME || '';
  if (!home) return;
  const serverEntry = {
    type: 'local',
    command: ['/opt/homebrew/bin/node', path.join(__dirname, 'mcp-server.mjs')],
    enabled: Boolean(enabled),
  };
  for (const file of ['opencode.json', 'opencode.agy.json']) {
    const p = path.join(home, '.config', 'opencode', file);
    if (!fs.existsSync(p)) continue;
    try {
      const data = JSON.parse(fs.readFileSync(p, 'utf8'));
      data.mcp = data.mcp || {};
      data.mcp.servers = data.mcp.servers || {};
      data.mcp.servers.cheapai = { ...(data.mcp.servers.cheapai || {}), ...serverEntry };
      fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n', 'utf8');
    } catch {
      // ignore if config is unreadable
    }
  }
}

function syncRulesFile(settings) {
  const modeBlock =
    settings.mode === 'off'
      ? `- **Auto-delegation is OFF**: Do NOT call \`cheapai_chat\` or \`cheapai_batch\` automatically; only invoke them when the user explicitly asks to use CheapAI.`
      : settings.mode === 'max_delegate'
      ? `- **Max-delegation mode**: Keep Antigravity as a slim orchestrator. For non-trivial analysis, planning, long-text summarization, batch tasks, and post-edit reviews, proactively delegate to \`cheapai_chat\` / \`cheapai_batch\` (while keeping code editing/testing on \`opencode\`).`
      : `- **Pre-implementation plan review**: For architecture changes, database/schema changes, or auth/payment/security logic, automatically call \`cheapai_chat(preset="review")\` on the concise plan before coding.\n   - **Post-edit diff review (proactive default)**: After any meaningful code change (new features, logic changes, bugfixes, or refactors—whether edited directly or by \`opencode\`), automatically pass the concise \`git diff\` (or changed snippet) to \`cheapai_chat(preset="coding_check")\` (or \`"review"\`) to let Claude/Codex catch edge-case bugs, regressions, or missing checks before reporting done.\n   - **Skip only trivial edits**: Only skip review for 1–2 line typo/comment/formatting tweaks, trivial config edits, or pure Q&A.`;

  const modelLine =
    settings.preferredModel && settings.preferredModel !== 'auto'
      ? `- **User-pinned default model**: Prefer \`model="${settings.preferredModel}"\` for \`cheapai_chat\` / \`cheapai_batch\` unless a specific task requires another model.`
      : `- Prefer presets (\`review\`, \`coding_check\`, \`fast_cheap\`, \`long_context\`, \`reasoning\`) so automatic fallback handles 429/5xx errors transparently.`;

  const imageLine = settings.allowAutoImage
    ? `- **Image generation**: \`cheapai_image\` (default \`gpt-image-2.6-flare\`, \`$0.06/req\`) may be used when generating UI assets or illustrations.`
    : `- **Image generation (explicit-only)**: **Never** call \`cheapai_image\` automatically (\`$0.06/req\`, ~¥0.4+ each); only invoke it when the user explicitly asks to generate an image.`;

  const block = `<!-- CHEAPAI_RULES_START -->
## CheapAI Relay Routing & OpenCode Coexistence

Use the \`cheapai\` MCP server (\`cheapai_chat\`, \`cheapai_batch\`, \`cheapai_image\`, \`cheapai_models\`) strictly for **pure-model inference, cross-model review, batch processing, and image generation**—never as a replacement for \`opencode\` on workspace file editing:

1. **Clear Division of Labor with \`opencode\`**:
   - **File editing, refactoring, debugging, and running tests/builds**: Keep delegating to \`opencode\` (\`run-opencode.mjs\`) per the \`opencode\` plugin rules above.
   - **Cross-model second opinion & code review**: Use \`cheapai_chat(preset="review")\` or \`preset="coding_check"\` to audit diffs, architecture plans, or tricky bugs.
   - **High-concurrency pure-text batching**: Use \`cheapai_batch(preset="fast_cheap")\` for bulk translation, data extraction, or multi-item summarization instead of spawning heavy CLI sessions.
   ${imageLine}
2. **Active Automation Mode (\`${settings.mode}\`)**:
   ${modeBlock}
3. **Budget-First Defaults & Excluded Models**:
   ${modelLine}
   - **Never use excluded models**: \`gpt-5.3-codex-spark\`, \`gpt-5.5\`, \`claude-fable-5-2\`, \`claude-haiku-4-5-20251001\`, \`claude-haiku-5-5\`, \`kimi-*\`.
   - Never expose or log \`CHEAPAI_API_KEY\` in outputs or workspace files.
<!-- CHEAPAI_RULES_END -->`;

  fs.mkdirSync(path.dirname(RULES_PATH), { recursive: true });
  let existing = fs.existsSync(RULES_PATH) ? fs.readFileSync(RULES_PATH, 'utf8') : '';
  const markerRe = /<!-- CHEAPAI_RULES_START -->[\s\S]*?<!-- CHEAPAI_RULES_END -->/;
  if (markerRe.test(existing)) {
    existing = existing.replace(markerRe, block);
  } else {
    existing = existing.trimEnd() + (existing.trim() ? '\n\n' : '') + block + '\n';
  }
  fs.writeFileSync(RULES_PATH, existing, 'utf8');
}

function resolveModels(model, preset, fallbackPreset = 'review') {
  if (model && typeof model === 'string' && model.trim()) {
    const m = model.trim();
    if (isExcludedModel(m)) {
      throw new Error(`Model "${m}" is excluded by user cost policy.`);
    }
    return [m];
  }
  const settings = loadSettings();
  const key = preset && PRESETS[preset] ? preset : fallbackPreset;
  const ladder = PRESETS[key].filter((m) => !isExcludedModel(m));
  if (settings.preferredModel && settings.preferredModel !== 'auto' && !isExcludedModel(settings.preferredModel)) {
    return [settings.preferredModel, ...ladder.filter((m) => m !== settings.preferredModel)];
  }
  return ladder;
}

async function fetchWithTimeout(url, options, timeoutMs = 90000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callChatCompletion({ config, models, prompt, system, temperature, max_tokens, json_mode }) {
  const messages = [];
  if (system) messages.push({ role: 'system', content: system });
  messages.push({ role: 'user', content: prompt });

  const errors = [];
  for (const model of models) {
    const apiKey = pickApiKeyForModel(model, config);
    if (!apiKey) {
      errors.push(`${model}: no matching API key configured`);
      continue;
    }
    const body = { model, messages };
    if (typeof temperature === 'number') body.temperature = temperature;
    if (typeof max_tokens === 'number') body.max_tokens = max_tokens;
    if (json_mode) body.response_format = { type: 'json_object' };

    try {
      let res;
      if (config.apiFormat === 'anthropic') {
        const anthBody = {
          model,
          max_tokens: typeof max_tokens === 'number' ? max_tokens : 4096,
          messages: [{ role: 'user', content: prompt }],
        };
        if (system) anthBody.system = system;
        if (typeof temperature === 'number') anthBody.temperature = temperature;
        res = await fetchWithTimeout(`${config.baseUrl}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify(anthBody),
        });
      } else {
        res = await fetchWithTimeout(`${config.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
        });
      }

      const text = await res.text();
      if (!res.ok) {
        errors.push(`${model}: HTTP ${res.status} ${text.slice(0, 200)}`);
        if (res.status === 401 || res.status === 403) break;
        continue;
      }

      const data = JSON.parse(text);
      const content =
        config.apiFormat === 'anthropic'
          ? (Array.isArray(data?.content) ? data.content.map((b) => b?.text || '').join('') : '')
          : (data?.choices?.[0]?.message?.content ?? '');
      const usage =
        config.apiFormat === 'anthropic' && data?.usage
          ? { prompt_tokens: data.usage.input_tokens, completion_tokens: data.usage.output_tokens }
          : (data?.usage || null);
      return {
        model: data?.model || model,
        requestedModel: model,
        content,
        usage,
      };
    } catch (err) {
      errors.push(`${model}: ${err?.name === 'AbortError' ? 'timeout' : err?.message || String(err)}`);
    }
  }
  throw new Error(`All models failed:\n${errors.join('\n')}`);
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function consume() {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => consume());
  await Promise.all(workers);
  return results;
}

const TOOLS = [
  {
    name: 'cheapai_chat',
    description:
      'Send a prompt to CheapAI relay for cross-model second opinions, code/architecture reviews, reasoning, or long-context analysis. Supports cost-optimal presets with automatic fallback.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'User prompt or code/diff to analyze.' },
        system: { type: 'string', description: 'Optional system instruction.' },
        preset: {
          type: 'string',
          enum: ['review', 'coding_check', 'fast_cheap', 'long_context', 'reasoning'],
          description: 'Cost-optimal preset ladder (default: review).',
        },
        model: { type: 'string', description: 'Optional exact model ID (overrides preset).' },
        temperature: { type: 'number', description: 'Sampling temperature (0-2).' },
        max_tokens: { type: 'integer', description: 'Maximum output tokens.' },
        json_mode: { type: 'boolean', description: 'Request JSON object output.' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'cheapai_batch',
    description:
      'Run up to 50 independent prompts concurrently against CheapAI (default preset: fast_cheap) for bulk translation, extraction, or summarization.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: 'List of prompt strings or {id, prompt} objects (max 50).',
          items: {
            anyOf: [
              { type: 'string' },
              {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  prompt: { type: 'string' },
                },
                required: ['prompt'],
              },
            ],
          },
        },
        system: { type: 'string', description: 'Optional shared system instruction.' },
        preset: {
          type: 'string',
          enum: ['review', 'coding_check', 'fast_cheap', 'long_context', 'reasoning'],
          description: 'Preset ladder (default: fast_cheap).',
        },
        model: { type: 'string', description: 'Optional exact model ID (overrides preset).' },
        concurrency: { type: 'integer', description: 'Parallel workers (1-10, default 4).' },
        json_mode: { type: 'boolean', description: 'Request JSON object output.' },
      },
      required: ['items'],
    },
  },
  {
    name: 'cheapai_image',
    description:
      'Generate an image via the configured third-party API (default gpt-image-2.6-flare) and save it to output_path.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Image generation prompt.' },
        output_path: { type: 'string', description: 'Absolute file path to save the generated image.' },
        model: { type: 'string', description: 'Image model ID (default: gpt-image-2.6-flare).' },
        size: {
          type: 'string',
          enum: ['1024x1024', '1536x1024', '1024x1536', 'auto'],
          description: 'Image dimensions (default: 1024x1024).',
        },
      },
      required: ['prompt', 'output_path'],
    },
  },
  {
    name: 'cheapai_panel',
    description: 'Get CheapAI Control Panel status (now unified inside the OpenCode Control Panel).',
    inputSchema: { type: 'object', properties: {} },
    _meta: {
      ui: { resourceUri: PANEL_URI },
    },
  },
  {
    name: 'cheapai_save_settings',
    description: 'Save CheapAI mode, default model, image guard, and OpenCode MCP toggle from the UI panel.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['review_only', 'max_delegate', 'off'] },
        preferredModel: { type: 'string' },
        allowAutoImage: { type: 'boolean' },
        allowOpenCodeMcp: { type: 'boolean' },
      },
    },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
  {
    name: 'cheapai_models',
    description:
      'Show CheapAI preset ladders and optionally query live /v1/models from the relay.',
    inputSchema: {
      type: 'object',
      properties: {
        live: { type: 'boolean', description: 'Query GET /v1/models if API key is configured.' },
      },
    },
  },
];

async function handleToolCall(name, args = {}) {
  const config = getConfig();
  const { baseUrl, apiKey, cnApiKey, imageApiKey } = config;

  if (name === 'cheapai_panel') {
    const settings = loadSettings();
    const payload = {
      ...settings,
      availableModels: ALL_SELECTABLE_MODELS.filter((m) => !isExcludedModel(m)),
      keysConfigured: {
        default_claude_gpt: Boolean(apiKey),
        cn_models: Boolean(cnApiKey),
        image_models: Boolean(imageApiKey),
      },
    };
    return {
      content: [
        {
          type: 'text',
          text: `第三方 API 控制台已打开（当前模式: ${settings.mode}，默认模型: ${settings.preferredModel}）。`,
        },
      ],
      structuredContent: payload,
    };
  }

  if (name === 'cheapai_save_settings') {
    const prev = loadSettings();
    const mode = ['review_only', 'max_delegate', 'off'].includes(args.mode) ? args.mode : prev.mode;
    const rawModel = typeof args.preferredModel === 'string' ? args.preferredModel.trim() : prev.preferredModel;
    if (rawModel !== 'auto' && isExcludedModel(rawModel)) {
      throw new Error(`Model "${rawModel}" is excluded by user cost policy.`);
    }
    const next = {
      mode,
      preferredModel: rawModel || 'auto',
      allowAutoImage: typeof args.allowAutoImage === 'boolean' ? args.allowAutoImage : prev.allowAutoImage,
      allowOpenCodeMcp: typeof args.allowOpenCodeMcp === 'boolean' ? args.allowOpenCodeMcp : prev.allowOpenCodeMcp,
    };
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
    syncRulesFile(next);
    syncOpenCodeMcpEnabled(next.allowOpenCodeMcp);
    return {
      content: [{ type: 'text', text: JSON.stringify(next) }],
      structuredContent: {
        ...next,
        availableModels: ALL_SELECTABLE_MODELS.filter((m) => !isExcludedModel(m)),
        keysConfigured: {
          default_claude_gpt: Boolean(apiKey),
          cn_models: Boolean(cnApiKey),
          image_models: Boolean(imageApiKey),
        },
      },
    };
  }

  if (name === 'cheapai_models') {
    const info = {
      baseUrl,
      keysConfigured: {
        default_claude_gpt: Boolean(apiKey),
        cn_models: Boolean(cnApiKey),
        image_models: Boolean(imageApiKey),
      },
      envFile: ENV_PATH,
      presets: PRESETS,
      imageModels: IMAGE_MODELS,
    };
    if (args.live) {
      const allKeys = [apiKey, cnApiKey, imageApiKey].filter(Boolean);
      const modelSet = new Set();
      const liveErrors = [];
      for (const k of allKeys) {
        try {
          const res = await fetchWithTimeout(`${baseUrl}/models`, {
            headers: { Authorization: `Bearer ${k}` },
          }, 15000);
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data?.data)) {
              for (const m of data.data) modelSet.add(m.id);
            }
          } else {
            liveErrors.push(`HTTP ${res.status}`);
          }
        } catch (err) {
          liveErrors.push(err?.message || String(err));
        }
      }
      info.liveModels = [...modelSet].filter((m) => !isExcludedModel(m)).sort();
      info.excludedModels = [...EXCLUDED_MODELS, 'kimi-*'];
      if (liveErrors.length) info.liveErrors = liveErrors;
    }
    return { content: [{ type: 'text', text: JSON.stringify(info, null, 2) }] };
  }

  if (!apiKey && !cnApiKey && !imageApiKey) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: `CHEAPAI_API_KEY is not configured. Add it to ${ENV_PATH} (see .env.example) or set the CHEAPAI_API_KEY environment variable.`,
        },
      ],
    };
  }

  if (name === 'cheapai_chat') {
    const models = resolveModels(args.model, args.preset, 'review');
    const result = await callChatCompletion({
      config,
      models,
      prompt: args.prompt,
      system: args.system,
      temperature: args.temperature,
      max_tokens: args.max_tokens,
      json_mode: args.json_mode,
    });
    const usageText = result.usage
      ? `tokens(in=${result.usage.prompt_tokens ?? '?'}, out=${result.usage.completion_tokens ?? '?'})`
      : 'tokens(unknown)';
    return {
      content: [
        {
          type: 'text',
          text: `[model: ${result.model} | ${usageText}]\n\n${result.content}`,
        },
      ],
    };
  }

  if (name === 'cheapai_batch') {
    const items = Array.isArray(args.items) ? args.items.slice(0, 50) : [];
    if (items.length === 0) {
      return { isError: true, content: [{ type: 'text', text: 'items must be a non-empty array.' }] };
    }
    const models = resolveModels(args.model, args.preset, 'fast_cheap');
    const concurrency = Math.max(1, Math.min(10, Number(args.concurrency) || 4));
    const results = await runPool(items, concurrency, async (item, idx) => {
      const id = typeof item === 'string' ? String(idx) : item.id || String(idx);
      const prompt = typeof item === 'string' ? item : item.prompt;
      try {
        const res = await callChatCompletion({
          config,
          models,
          prompt,
          system: args.system,
          json_mode: args.json_mode,
        });
        return { id, ok: true, model: res.model, usage: res.usage, content: res.content };
      } catch (err) {
        return { id, ok: false, error: err?.message || String(err) };
      }
    });
    return { content: [{ type: 'text', text: JSON.stringify({ count: results.length, results }, null, 2) }] };
  }

  if (name === 'cheapai_image') {
    const settings = loadSettings();
    const models = args.model
      ? [args.model]
      : (settings.preferredImageModel && settings.preferredImageModel !== 'auto'
          ? [settings.preferredImageModel, ...IMAGE_MODELS.filter((m) => m !== settings.preferredImageModel)]
          : IMAGE_MODELS);
    const size = args.size && args.size !== 'auto' ? args.size : '1024x1024';
    const errors = [];
    for (const model of models) {
      const imgKey = pickApiKeyForModel(model, config);
      if (!imgKey) {
        errors.push(`${model}: no matching image API key configured`);
        continue;
      }
      try {
        const res = await fetchWithTimeout(
          `${baseUrl}/images/generations`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${imgKey}`,
            },
            body: JSON.stringify({ model, prompt: args.prompt, n: 1, size }),
          },
          120000
        );
        const text = await res.text();
        if (!res.ok) {
          errors.push(`${model}: HTTP ${res.status} ${text.slice(0, 200)}`);
          if (res.status === 401 || res.status === 403) break;
          continue;
        }
        const data = JSON.parse(text);
        const entry = data?.data?.[0];
        if (!entry) {
          errors.push(`${model}: empty data array`);
          continue;
        }
        let buf;
        if (entry.b64_json) {
          buf = Buffer.from(entry.b64_json, 'base64');
        } else if (entry.url) {
          const imgRes = await fetchWithTimeout(entry.url, {}, 60000);
          if (!imgRes.ok) {
            errors.push(`${model}: image download HTTP ${imgRes.status}`);
            continue;
          }
          buf = Buffer.from(await imgRes.arrayBuffer());
        } else {
          errors.push(`${model}: neither b64_json nor url in response`);
          continue;
        }
        fs.mkdirSync(path.dirname(args.output_path), { recursive: true });
        fs.writeFileSync(args.output_path, buf);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ ok: true, model, output_path: args.output_path, bytes: buf.length }, null, 2),
            },
          ],
        };
      } catch (err) {
        errors.push(`${model}: ${err?.message || String(err)}`);
      }
    }
    throw new Error(`Image generation failed:\n${errors.join('\n')}`);
  }

  throw new Error(`Unknown tool: ${name}`);
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }

  const { id, method, params } = req;
  if (method === 'notifications/initialized' || id === undefined) {
    return;
  }

  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || '2024-11-05',
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'cheapai-mcp', version: '1.1.0' },
        },
      });
    } else if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
    } else if (method === 'resources/list') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: PANEL_URI,
              name: 'CheapAI 控制台',
              mimeType: 'text/html;profile=mcp-app',
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      });
    } else if (method === 'resources/read') {
      if (params?.uri !== PANEL_URI) {
        send({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown resource: ${params?.uri}` } });
      } else {
        const html = fs.existsSync(PANEL_HTML_PATH)
          ? fs.readFileSync(PANEL_HTML_PATH, 'utf8')
          : '<!doctype html><html><body style="font-family:sans-serif;padding:16px;color:#ccc;background:#111;">已合并至 OpenCode 控制台侧边栏。</body></html>';
        send({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri: PANEL_URI,
                mimeType: 'text/html;profile=mcp-app',
                text: html,
                _meta: { ui: { prefersBorder: false } },
              },
            ],
          },
        });
      }
    } else if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    } else if (method === 'tools/call') {
      const result = await handleToolCall(params?.name, params?.arguments);
      send({ jsonrpc: '2.0', id, result });
    } else {
      send({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
    }
  } catch (err) {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        isError: true,
        content: [{ type: 'text', text: err?.message || String(err) }],
      },
    });
  }
});
