import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, platform } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const IS_WEB_MODE = process.argv.includes('--web');
let Response;
let SidecarApp;
if (!IS_WEB_MODE) {
  const sdk = await import('sidecar_sdk');
  Response = sdk.Response;
  SidecarApp = sdk.SidecarApp;
} else {
  Response = class WebResponse {
    constructor(body, init = {}) {
      this.body = body;
      this.status = init.status || 200;
      this.contentType = init.contentType || 'text/plain; charset=utf-8';
      this.headers = init.headers || {};
    }
  };
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, '..', '..');
const STATE_PATH = join(PLUGIN_ROOT, '.state.json');
const LOCAL_RULE_PATH = join(PLUGIN_ROOT, 'rules', 'AGENTS.local.md');
const LOGO_PATH = join(PLUGIN_ROOT, 'assets', 'logo.png');

const STATS_CACHE_TTL_MS = 10_000;
const MODELS_CACHE_TTL_MS = 60_000;
const VERSION_CACHE_TTL_MS = 60_000;
const STALL_THRESHOLD_MS = 90_000;
const REPO_URL = 'https://github.com/YulenJade/opencode-for-antigravity';
const REMOTE_MANIFEST_URL =
  'https://raw.githubusercontent.com/YulenJade/opencode-for-antigravity/main/plugin.json';

const statsCache = new Map();
let modelsCache = { ts: 0, data: null };
let versionCache = { ts: 0, data: null };
let nodeSqliteMod = undefined; // lazy-loaded node:sqlite (Node 22.5+)

async function getNodeSqlite() {
  if (nodeSqliteMod !== undefined) return nodeSqliteMod;
  try {
    nodeSqliteMod = await import('node:sqlite');
  } catch {
    nodeSqliteMod = null;
  }
  return nodeSqliteMod;
}

const STRATEGIES = {
  'deepseek-free': {
    id: 'deepseek-free',
    labelZh: '极省 Free',
    labelEn: 'Free First',
    primaryModel: 'opencode/deepseek-v4.1-flash-free',
    chain: 'opencode/deepseek-v4.1-flash-free → opencode/mimo-v2.6-flash-free → opencode-go/deepseek-v4.1-flash',
  },
  'deepseek-go': {
    id: 'deepseek-go',
    labelZh: '均衡 Go',
    labelEn: 'Go Fast',
    primaryModel: 'opencode-go/deepseek-v4.1-flash',
    chain: 'opencode-go/deepseek-v4.1-flash → opencode-go/glm-5.3-flash → opencode/deepseek-v4.1-flash-free',
  },
  'deepseek-pro': {
    id: 'deepseek-pro',
    labelZh: '强力 Pro',
    labelEn: 'Pro Deep',
    primaryModel: 'opencode-go/deepseek-v4-pro',
    chain: 'opencode-go/deepseek-v4-pro',
  },
};

function findOpenCodeBin() {
  const home = homedir();
  const isWin = platform() === 'win32';
  const localAppData = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local');
  const candidates = isWin
    ? [
        join(home, '.opencode', 'bin', 'opencode.exe'),
        join(localAppData, 'Programs', 'opencode', 'opencode.exe'),
        join(localAppData, 'opencode', 'opencode.exe'),
        join(home, 'scoop', 'shims', 'opencode.exe'),
      ]
    : [
        '/opt/homebrew/bin/opencode',
        '/usr/local/bin/opencode',
        join(home, '.opencode', 'bin', 'opencode'),
        join(home, '.local', 'bin', 'opencode'),
      ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return 'opencode';
}

function findOpenCodeDb() {
  const home = homedir();
  const xdg = process.env.XDG_DATA_HOME;
  const localAppData = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local');
  const appData = process.env.APPDATA || join(home, 'AppData', 'Roaming');
  const candidates = [
    xdg ? join(xdg, 'opencode', 'opencode.db') : null,
    join(home, '.local', 'share', 'opencode', 'opencode.db'),
    join(home, 'Library', 'Application Support', 'opencode', 'opencode.db'),
    join(localAppData, 'opencode', 'opencode.db'),
    join(appData, 'opencode', 'opencode.db'),
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return null;
}

const OPENCODE_BIN = findOpenCodeBin();

function buildEnv() {
  const sep = platform() === 'win32' ? ';' : ':';
  const extra = platform() === 'win32' ? '' : '/opt/homebrew/bin:/usr/local/bin';
  return {
    ...process.env,
    PATH: extra ? `${extra}${sep}${process.env.PATH || ''}` : process.env.PATH || '',
  };
}

const SCOPES = {
  code: {
    id: 'code',
    ruleText:
      'Delegate ONLY coding, file editing, refactoring, and bug fixing tasks to `opencode run`. Keep Q&A, writing, translation, and general analysis in Antigravity.',
  },
  standard: {
    id: 'standard',
    ruleText:
      'Automatically delegate coding, file edits, refactoring, debugging, heavy multi-file codebase/log analysis, and batch document processing to `opencode run`. Keep quick Q&A and Antigravity-native tools in Antigravity.',
  },
  all: {
    id: 'all',
    ruleText:
      'Maximize Antigravity quota savings: automatically delegate coding, file edits, codebase/log analysis, long-form writing, translation, summarization, planning, and general long answers to `opencode run`. Only handle ultra-short confirmations or Antigravity-exclusive tools (built-in browser, MCP servers, Antigravity settings) directly.',
  },
};

function defaultState() {
  return {
    autoDelegate: true,
    scope: 'standard',
    strategy: 'deepseek-free',
    customModel: '',
    lang: 'zh',
    updatedAt: Date.now(),
  };
}

const BACKENDS = ['auto', 'opencode', 'claude', 'codex', 'api'];

function detectCliBackends() {
  const home = homedir();
  const isWin = platform() === 'win32';
  const ext = isWin ? '.exe' : '';
  const localAppData = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local');
  const findBin = (name) => {
    const cands = isWin
      ? [
          join(home, `.${name}`, 'bin', `${name}${ext}`),
          join(localAppData, 'Programs', name, `${name}${ext}`),
          join(home, 'scoop', 'shims', `${name}${ext}`),
          join(home, 'AppData', 'Roaming', 'npm', `${name}.cmd`),
        ]
      : [
          `/opt/homebrew/bin/${name}`,
          `/usr/local/bin/${name}`,
          join(home, `.${name}`, 'bin', name),
          join(home, '.local', 'bin', name),
          join(home, '.npm-global', 'bin', name),
        ];
    for (const p of cands) {
      if (existsSync(p)) return p;
    }
    return '';
  };
  const env = typeof readCheapAiEnv === 'function' ? readCheapAiEnv() : { apiKey: '', extraKeys: [] };
  return {
    opencode: Boolean(findBin('opencode')),
    claude: Boolean(findBin('claude')),
    codex: Boolean(findBin('codex')),
    api: Boolean(env.apiKey || env.extraKeys?.length),
  };
}

function readState() {
  try {
    if (existsSync(STATE_PATH)) {
      const parsed = JSON.parse(readFileSync(STATE_PATH, 'utf-8'));
      const scope = SCOPES[parsed?.scope] ? parsed.scope : 'standard';
      const strategy = STRATEGIES[parsed?.strategy] ? parsed.strategy : 'deepseek-free';
      const backend = BACKENDS.includes(parsed?.backend) ? parsed.backend : 'auto';
      const lang = parsed?.lang === 'en' ? 'en' : 'zh';
      const customModel = typeof parsed?.customModel === 'string' ? parsed.customModel.trim() : '';
      return {
        autoDelegate: typeof parsed?.autoDelegate === 'boolean' ? parsed.autoDelegate : true,
        scope,
        strategy,
        backend,
        relayInjectCli: Boolean(parsed?.relayInjectCli),
        customModel,
        lang,
        updatedAt: Number(parsed?.updatedAt) || Date.now(),
      };
    }
  } catch {
    // Fall back to default state on parse error.
  }
  return { ...defaultState(), backend: 'auto', relayInjectCli: false };
}

function syncLocalRule(state) {
  const strat = STRATEGIES[state.strategy] || STRATEGIES['deepseek-free'];
  const scopeCfg = SCOPES[state.scope] || SCOPES.standard;
  const effectivePrimary = state.customModel || strat.primaryModel;
  const effectiveChain = state.customModel
    ? `${state.customModel} → ${strat.chain}`
    : strat.chain;

  mkdirSync(dirname(LOCAL_RULE_PATH), { recursive: true });
  const content = state.autoDelegate
    ? `# OpenCode Side-Pane Local Override (Auto-Generated)

AUTO_DELEGATE: ON
EXECUTION_BACKEND: ${state.backend || 'auto'}
RELAY_INJECT_CLI: ${state.relayInjectCli ? 'ON' : 'OFF'}
DELEGATION_SCOPE: ${scopeCfg.id}
PREFERRED_STRATEGY: ${strat.id}
PRIMARY_MODEL: ${effectivePrimary}
MODEL_LADDER: ${effectiveChain}

The user has **enabled** automatic OpenCode delegation in the OpenCode side-pane control panel.
- Scope (\`${scopeCfg.id}\`): ${scopeCfg.ruleText}
- Model order: use \`${effectivePrimary}\` first (escalating along \`${effectiveChain}\` only if needed).
- Keep Antigravity's own context slim and verify outputs concisely.
`
    : `# OpenCode Side-Pane Local Override (Auto-Generated)

AUTO_DELEGATE: OFF
EXECUTION_BACKEND: ${state.backend || 'auto'}
RELAY_INJECT_CLI: ${state.relayInjectCli ? 'ON' : 'OFF'}
DELEGATION_SCOPE: ${scopeCfg.id}
PREFERRED_STRATEGY: ${strat.id}
PRIMARY_MODEL: ${effectivePrimary}

The user has **paused** automatic OpenCode delegation in the OpenCode side-pane control panel.
- Do **NOT** automatically delegate tasks to OpenCode. Handle tasks directly in Antigravity.
- Only invoke \`opencode run\` when the user explicitly asks to use \`opencode\` in their prompt (using \`${effectivePrimary}\` by default).
`;
  writeFileSync(LOCAL_RULE_PATH, content, 'utf-8');
}

function saveState(patch) {
  const current = readState();
  const next = {
    autoDelegate:
      typeof patch?.autoDelegate === 'boolean' ? patch.autoDelegate : current.autoDelegate,
    scope:
      typeof patch?.scope === 'string' && SCOPES[patch.scope] ? patch.scope : current.scope,
    strategy:
      typeof patch?.strategy === 'string' && STRATEGIES[patch.strategy]
        ? patch.strategy
        : current.strategy,
    backend:
      typeof patch?.backend === 'string' && BACKENDS.includes(patch.backend)
        ? patch.backend
        : current.backend,
    relayInjectCli:
      typeof patch?.relayInjectCli === 'boolean' ? patch.relayInjectCli : Boolean(current.relayInjectCli),
    customModel:
      typeof patch?.customModel === 'string'
        ? patch.customModel.trim().slice(0, 120)
        : current.customModel,
    lang: patch?.lang === 'en' || patch?.lang === 'zh' ? patch.lang : current.lang,
    updatedAt: Date.now(),
  };
  writeFileSync(STATE_PATH, JSON.stringify(next, null, 2) + '\n', 'utf-8');
  syncLocalRule(next);
  return next;
}

try {
  if (!existsSync(LOCAL_RULE_PATH)) {
    syncLocalRule(readState());
  }
} catch {
  // Ignore startup sync error if directory is read-only.
}

function rangeArgs(range) {
  switch (range) {
    case 'today':
      return ['--days', '0'];
    case '30d':
      return ['--days', '30'];
    case 'all':
      return ['--all'];
    case '7d':
    default:
      return ['--days', '7'];
  }
}

function classifyTier(providerID, modelId) {
  const id = String(modelId || '').toLowerCase();
  const provider = String(providerID || '').toLowerCase();
  if (id.endsWith('-free') || id === 'big-pickle') return 'free';
  if (provider === 'opencode-go' || provider === 'opencode') return 'go';
  return 'api';
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function fetchAuthStatus() {
  const now = Date.now();
  try {
    const stdout = execFileSync(OPENCODE_BIN, ['auth', 'list'], {
      encoding: 'utf-8',
      timeout: 8_000,
      env: buildEnv(),
    });
    const accounts = [];
    for (const rawLine of stdout.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || /^[-=]+$/.test(line)) continue;
      // Format: "OpenCode  Personal  stored" (columns separated by 2+ spaces)
      const cols = line.split(/\s{2,}/).map((c) => c.trim()).filter(Boolean);
      if (cols.length >= 2) {
        const provider = cols[0];
        const account = cols.length >= 3 ? cols[1] : '';
        const status = cols[cols.length - 1];
        accounts.push({ provider, account, status });
      }
    }
    return {
      ok: true,
      installed: true,
      loggedIn: accounts.length > 0,
      accounts,
      updatedAt: now,
    };
  } catch (err) {
    const msg = err?.message || String(err);
    const missing = /ENOENT|not found/i.test(msg);
    return {
      ok: false,
      installed: !missing,
      loggedIn: false,
      accounts: [],
      error: msg,
      updatedAt: now,
    };
  }
}

function triggerAuthLogin() {
  const cmd = `${OPENCODE_BIN} auth login`;
  if (platform() === 'darwin') {
    try {
      const escaped = cmd.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const script = `tell application "Terminal"\nactivate\ndo script "${escaped}"\nend tell`;
      const child = spawn('osascript', ['-e', script], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      return { ok: true, launched: 'terminal', command: cmd };
    } catch (err) {
      return { ok: false, launched: 'manual', command: cmd, error: err?.message || String(err) };
    }
  }
  if (platform() === 'win32') {
    try {
      const quoted = OPENCODE_BIN.includes(' ') ? `"${OPENCODE_BIN}" auth login` : cmd;
      const child = spawn('cmd.exe', ['/c', 'start', '""', 'cmd.exe', '/k', quoted], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      return { ok: true, launched: 'terminal', command: cmd };
    } catch (err) {
      return { ok: false, launched: 'manual', command: cmd, error: err?.message || String(err) };
    }
  }
  return { ok: true, launched: 'manual', command: cmd };
}

function fetchAvailableModels(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && modelsCache.data && now - modelsCache.ts < MODELS_CACHE_TTL_MS) {
    return modelsCache.data;
  }
  try {
    const stdout = execFileSync(OPENCODE_BIN, ['models'], {
      encoding: 'utf-8',
      timeout: 10_000,
      maxBuffer: 4 * 1024 * 1024,
      env: buildEnv(),
    });
    const list = [];
    const seen = new Set();
    for (const rawLine of stdout.split(/\r?\n/)) {
      const fullId = rawLine.trim();
      if (!fullId || !fullId.includes('/') || seen.has(fullId)) continue;
      seen.add(fullId);
      const slash = fullId.indexOf('/');
      const providerID = fullId.slice(0, slash);
      const id = fullId.slice(slash + 1);
      const tier = classifyTier(providerID, id);
      list.push({ fullId, providerID, id, tier });
    }
    const tierOrder = { free: 0, go: 1, api: 2 };
    list.sort((a, b) => tierOrder[a.tier] - tierOrder[b.tier] || a.fullId.localeCompare(b.fullId));
    const data = { ok: true, models: list, updatedAt: now };
    modelsCache = { ts: now, data };
    return data;
  } catch (err) {
    return { ok: false, models: [], error: err?.message || String(err), updatedAt: now };
  }
}

function aggregateStats(raw, range) {
  const tokens = raw?.tokens || {};
  const cacheTok = tokens.cache || {};
  const summary = {
    sessions: num(raw?.sessions),
    subagents: num(raw?.subagents),
    prompts: num(raw?.prompts),
    steps: num(raw?.steps),
    activeDays: num(raw?.activeDays),
    streak: num(raw?.streak),
    cost: num(raw?.cost),
    tokens: {
      input: num(tokens.input),
      output: num(tokens.output),
      reasoning: num(tokens.reasoning),
      cacheRead: num(cacheTok.read),
      cacheWrite: num(cacheTok.write),
    },
  };
  summary.tokens.total =
    summary.tokens.input +
    summary.tokens.output +
    summary.tokens.reasoning +
    summary.tokens.cacheRead +
    summary.tokens.cacheWrite;

  const tiers = {
    free: { steps: 0, input: 0, output: 0, reasoning: 0, cacheRead: 0, totalTokens: 0, cost: 0 },
    go: { steps: 0, input: 0, output: 0, reasoning: 0, cacheRead: 0, totalTokens: 0, cost: 0 },
    api: { steps: 0, input: 0, output: 0, reasoning: 0, cacheRead: 0, totalTokens: 0, cost: 0 },
  };

  const merged = new Map();
  const rawModels = Array.isArray(raw?.models) ? raw.models : [];

  for (const row of rawModels) {
    const providerID = row?.model?.providerID || 'unknown';
    const id = row?.model?.id || 'unknown';
    const tier = classifyTier(providerID, id);
    const key = `${providerID}/${id}`;
    const steps = num(row?.steps);
    const t = row?.tokens || {};
    const c = t.cache || {};
    const input = num(t.input);
    const output = num(t.output);
    const reasoning = num(t.reasoning);
    const cacheRead = num(c.read);
    const cacheWrite = num(c.write);
    const totalTokens = input + output + reasoning + cacheRead + cacheWrite;
    const cost = num(row?.cost);

    const bucket = tiers[tier];
    bucket.steps += steps;
    bucket.input += input;
    bucket.output += output;
    bucket.reasoning += reasoning;
    bucket.cacheRead += cacheRead;
    bucket.totalTokens += totalTokens;
    bucket.cost += cost;

    const existing = merged.get(key) || {
      key,
      providerID,
      id,
      tier,
      steps: 0,
      input: 0,
      output: 0,
      reasoning: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: 0,
    };
    existing.steps += steps;
    existing.input += input;
    existing.output += output;
    existing.reasoning += reasoning;
    existing.cacheRead += cacheRead;
    existing.cacheWrite += cacheWrite;
    existing.totalTokens += totalTokens;
    existing.cost += cost;
    merged.set(key, existing);
  }

  const models = [...merged.values()].sort(
    (a, b) => b.steps - a.steps || b.totalTokens - a.totalTokens
  );

  const activity = Array.isArray(raw?.activity)
    ? raw.activity.map((a) => ({ date: String(a.date || ''), steps: num(a.steps) }))
    : [];

  return {
    ok: true,
    range,
    updatedAt: Date.now(),
    summary,
    tiers,
    models,
    activity,
  };
}

function fetchStats(range, forceRefresh = false) {
  const key = ['today', '7d', '30d', 'all'].includes(range) ? range : '7d';
  const now = Date.now();
  const cached = statsCache.get(key);
  if (!forceRefresh && cached && now - cached.ts < STATS_CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const args = ['stats', '--json', '--models', '--cost', ...rangeArgs(key)];
    const stdout = execFileSync(OPENCODE_BIN, args, {
      encoding: 'utf-8',
      timeout: 15_000,
      maxBuffer: 10 * 1024 * 1024,
      env: buildEnv(),
    });
    const raw = JSON.parse(stdout);
    const data = aggregateStats(raw, key);
    statsCache.set(key, { ts: now, data });
    return data;
  } catch (err) {
    return {
      ok: false,
      range: key,
      updatedAt: now,
      error: err?.message || String(err),
    };
  }
}

async function querySqliteJson(dbPath, sql) {
  // Prefer Node 22.5+ built-in node:sqlite (zero external dependencies on Windows/macOS/Linux)
  const sqlite = await getNodeSqlite();
  if (sqlite?.DatabaseSync) {
    let db;
    try {
      db = new sqlite.DatabaseSync(dbPath, { readOnly: true, timeout: 1500 });
      return db.prepare(sql).all();
    } finally {
      if (db) {
        try {
          db.close();
        } catch {
          // ignore close error
        }
      }
    }
  }

  // Fallback to sqlite3 CLI on older Node versions
  const normalized = dbPath.replace(/\\/g, '/');
  const uri = `file:${normalized}?mode=ro`;
  const stdout = execFileSync('sqlite3', ['-json', '-cmd', '.timeout 1500', uri, sql], {
    encoding: 'utf-8',
    timeout: 4_000,
    maxBuffer: 4 * 1024 * 1024,
    env: buildEnv(),
  });
  const trimmed = stdout.trim();
  if (!trimmed) return [];
  return JSON.parse(trimmed);
}

function summarizePart(row) {
  let payload = {};
  try {
    payload = JSON.parse(row.data || '{}');
  } catch {
    payload = {};
  }

  const type = String(row.type || payload.type || 'unknown');
  const timeUpdated = num(row.time_updated);

  if (type === 'tool') {
    const toolName = String(payload.name || 'tool');
    const state = payload.state || {};
    const status = String(state.status || 'running');
    const input = state.input && typeof state.input === 'object' ? state.input : {};
    let fullDetail = '';
    let shortDetail = '';

    if (typeof input.path === 'string') {
      fullDetail = input.path;
      shortDetail = input.path.split(/[\\/]/).slice(-2).join('/');
    } else if (typeof input.filePath === 'string') {
      fullDetail = input.filePath;
      shortDetail = input.filePath.split(/[\\/]/).slice(-2).join('/');
    } else if (typeof input.command === 'string') {
      fullDetail = input.command.trim();
      shortDetail = fullDetail.replace(/\s+/g, ' ');
    } else if (typeof input.pattern === 'string') {
      fullDetail = input.pattern;
      shortDetail = input.pattern;
    } else if (typeof input.query === 'string') {
      fullDetail = input.query;
      shortDetail = input.query;
    } else if (typeof state.input === 'string' && state.input.trim()) {
      fullDetail = state.input.trim();
      shortDetail = fullDetail;
    }

    if (shortDetail.length > 76) shortDetail = shortDetail.slice(0, 75) + '…';
    if (fullDetail.length > 600) fullDetail = fullDetail.slice(0, 599) + '…';

    return {
      kind: 'tool',
      action: toolName,
      status:
        status === 'completed' || status === 'done'
          ? 'done'
          : status === 'error' || status === 'failed'
            ? 'error'
            : 'running',
      detail: shortDetail || toolName,
      fullDetail: fullDetail || shortDetail || toolName,
      timeUpdated,
    };
  }

  if (type === 'text') {
    const full = String(payload.text || '').trim();
    if (!full) return null;
    const single = full.replace(/\s+/g, ' ');
    return {
      kind: 'text',
      action: 'reply',
      status: 'done',
      detail: single.length > 90 ? single.slice(0, 89) + '…' : single,
      fullDetail: full.length > 600 ? full.slice(0, 599) + '…' : full,
      timeUpdated,
    };
  }

  if (type === 'reasoning') {
    const full = String(payload.text || '').trim();
    const single = full.replace(/\s+/g, ' ');
    return {
      kind: 'reasoning',
      action: 'reasoning',
      status: single ? 'done' : 'running',
      detail: single
        ? single.length > 80
          ? single.slice(0, 79) + '…'
          : single
        : '',
      fullDetail: full.length > 600 ? full.slice(0, 599) + '…' : full,
      timeUpdated,
    };
  }

  return null;
}

function parseModelLabel(rawModel) {
  if (!rawModel) return '';
  try {
    const parsed = JSON.parse(rawModel);
    if (parsed && typeof parsed === 'object') {
      return parsed.modelID || parsed.id || parsed.model || '';
    }
  } catch {
    // Plain string model identifier
  }
  return String(rawModel);
}

function normalizeDirPath(raw) {
  if (!raw) return '';
  let s = String(raw).trim();
  if (/^file:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      s = decodeURIComponent(u.pathname || '');
      if (platform() === 'win32' && /^\/[a-zA-Z]:\//.test(s)) {
        s = s.slice(1);
      }
    } catch {
      s = s.replace(/^file:\/\//i, '');
    }
  }
  s = s.replace(/\\/g, '/').replace(/\/+$/, '');
  return platform() === 'win32' ? s.toLowerCase() : s;
}

function isDirWithinWorkspaces(sessionDir, workspacePaths) {
  if (!workspacePaths.length) return true;
  const normDir = normalizeDirPath(sessionDir);
  if (!normDir) return false;
  return workspacePaths.some(
    (ws) => normDir === ws || normDir.startsWith(`${ws}/`)
  );
}

async function fetchLiveActivity(requestedSessionId = '', workspaceUris = [], convTitle = '') {
  const now = Date.now();
  const dbPath = findOpenCodeDb();
  const workspacePaths = workspaceUris.map(normalizeDirPath).filter(Boolean);
  const workspaceNames = workspacePaths.map((p) => basename(p)).filter(Boolean);
  const cleanConvTitle = String(convTitle || '').trim();

  if (!dbPath) {
    return {
      ok: true,
      available: false,
      isBusy: false,
      stalled: false,
      elapsedMs: 0,
      workspaceNames,
      sessions: [],
      steps: [],
      updatedAt: now,
      reason: 'db_not_found',
    };
  }

  try {
    const rawSessions = await querySqliteJson(
      dbPath,
      `SELECT id, project_id, title, directory, model, cost,
              (tokens_input + tokens_output + tokens_reasoning + tokens_cache_read + tokens_cache_write) AS total_tokens,
              summary_files, summary_additions, summary_deletions,
              time_created, time_updated, time_busy, time_idle
       FROM session_v2
       WHERE time_archived IS NULL
          OR time_updated > ${now - 30 * 60_000}
          OR (time_busy > 0 AND time_busy >= time_idle)
       ORDER BY time_updated DESC
       LIMIT 40;`
    );

    let filteredRows = rawSessions;
    if (workspacePaths.length) {
      const matchedProjectIds = new Set(
        rawSessions
          .filter((s) => isDirWithinWorkspaces(s.directory, workspacePaths))
          .map((s) => s.project_id)
          .filter(Boolean)
      );
      filteredRows = rawSessions.filter(
        (s) =>
          isDirWithinWorkspaces(s.directory, workspacePaths) ||
          (s.project_id && matchedProjectIds.has(s.project_id))
      );
    }

    const allMapped = filteredRows.map((s) => {
      const timeBusy = num(s.time_busy);
      const timeIdle = num(s.time_idle);
      const timeUpdated = num(s.time_updated);
      const isRunning =
        timeBusy > 0 && timeBusy >= timeIdle && now - Math.max(timeBusy, timeUpdated) < 5 * 60_000;
      const dir = String(s.directory || '');
      const rawTitle = String(s.title || '').trim();
      const matchesConv = Boolean(
        cleanConvTitle &&
          rawTitle &&
          (rawTitle.toLowerCase().includes(cleanConvTitle.toLowerCase()) ||
            cleanConvTitle.toLowerCase().includes(rawTitle.toLowerCase()))
      );
      return {
        id: String(s.id),
        title: rawTitle,
        project: dir ? basename(dir.replace(/\\/g, '/')) : '',
        directory: dir,
        model: parseModelLabel(s.model),
        totalTokens: num(s.total_tokens),
        cost: num(s.cost),
        filesChanged: num(s.summary_files),
        additions: num(s.summary_additions),
        deletions: num(s.summary_deletions),
        timeCreated: num(s.time_created),
        timeBusy,
        timeUpdated,
        isRunning,
        matchesConv,
      };
    });

    // Live Blackboard mode: show ONLY currently running sessions (empty when idle, auto-clears on finish)
    const runningList = allMapped.filter((s) => s.isRunning);
    const sessions = runningList.slice(0, 8);

    const activeSession =
      sessions.find((s) => s.id === requestedSessionId) || sessions[0] || null;

    let steps = [];
    let hasRunningPart = false;
    if (activeSession && /^[a-zA-Z0-9_-]+$/.test(activeSession.id)) {
      const rawParts = await querySqliteJson(
        dbPath,
        `SELECT type, data, time_updated
         FROM session_part
         WHERE session_id = '${activeSession.id}'
           AND type IN ('tool', 'text', 'reasoning')
         ORDER BY time_updated DESC, ordinal DESC
         LIMIT 20;`
      );
      steps = rawParts
        .map(summarizePart)
        .filter(Boolean)
        .slice(0, 10);
      hasRunningPart =
        steps.some((st) => st.status === 'running') &&
        now - activeSession.timeUpdated < 3 * 60_000;
    }

    if (activeSession && hasRunningPart) {
      activeSession.isRunning = true;
    }

    const runningCount = sessions.filter((s) => s.isRunning).length;
    const isBusy = runningCount > 0;
    const lastStepTs = steps[0]?.timeUpdated || activeSession?.timeUpdated || 0;
    const elapsedMs =
      activeSession?.isRunning && activeSession.timeBusy
        ? Math.max(0, now - activeSession.timeBusy)
        : 0;
    const silentMs = activeSession?.isRunning && lastStepTs ? Math.max(0, now - lastStepTs) : 0;
    const stalled = Boolean(activeSession?.isRunning && silentMs >= STALL_THRESHOLD_MS);

    return {
      ok: true,
      available: true,
      isBusy,
      runningCount,
      stalled,
      elapsedMs,
      silentMs,
      workspaceNames,
      activeSessionId: activeSession ? activeSession.id : '',
      sessions,
      steps,
      updatedAt: now,
    };
  } catch (err) {
    return {
      ok: false,
      available: false,
      isBusy: false,
      stalled: false,
      elapsedMs: 0,
      sessions: [],
      steps: [],
      updatedAt: now,
      error: err?.message || String(err),
    };
  }
}

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function readLocalPluginInfo() {
  let version = '0.0.0';
  let displayName = 'OpenCode';
  try {
    const manifest = JSON.parse(readFileSync(join(PLUGIN_ROOT, 'plugin.json'), 'utf-8'));
    if (manifest?.version) version = String(manifest.version);
    if (manifest?.displayName) displayName = String(manifest.displayName);
  } catch {
    // ignore missing manifest
  }

  const canGitUpdate = existsSync(join(PLUGIN_ROOT, '.git'));
  let commit = '';
  let dirty = false;
  if (canGitUpdate) {
    try {
      commit = execFileSync('git', ['-C', PLUGIN_ROOT, 'rev-parse', '--short', 'HEAD'], {
        encoding: 'utf-8',
        timeout: 4_000,
        env: buildEnv(),
      }).trim();
      const status = execFileSync('git', ['-C', PLUGIN_ROOT, 'status', '--porcelain'], {
        encoding: 'utf-8',
        timeout: 4_000,
        env: buildEnv(),
      }).trim();
      dirty = status.length > 0;
    } catch {
      // git unavailable or unreadable
    }
  }

  return { version, displayName, canGitUpdate, commit, dirty };
}

async function checkPluginVersion(checkRemote = false, force = false) {
  const now = Date.now();
  const local = readLocalPluginInfo();

  if (!checkRemote) {
    const cachedRemote = versionCache.data;
    const latestVersion = cachedRemote?.latestVersion || '';
    return {
      ok: true,
      currentVersion: local.version,
      latestVersion,
      hasUpdate: Boolean(latestVersion && compareSemver(latestVersion, local.version) > 0),
      commit: local.commit,
      dirty: local.dirty,
      canGitUpdate: local.canGitUpdate,
      repoUrl: REPO_URL,
      releaseUrl: `${REPO_URL}/releases`,
      checkedAt: cachedRemote?.checkedAt || 0,
    };
  }

  if (!force && versionCache.data && now - versionCache.ts < VERSION_CACHE_TTL_MS) {
    return {
      ...versionCache.data,
      currentVersion: local.version,
      commit: local.commit,
      dirty: local.dirty,
      canGitUpdate: local.canGitUpdate,
      hasUpdate: Boolean(
        versionCache.data.latestVersion &&
          compareSemver(versionCache.data.latestVersion, local.version) > 0
      ),
    };
  }

  let latestVersion = '';
  let remoteError = '';
  try {
    const res = await fetch(REMOTE_MANIFEST_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remoteManifest = await res.json();
    if (remoteManifest?.version) {
      latestVersion = String(remoteManifest.version);
    }
  } catch (err) {
    remoteError = err?.message || String(err);
  }

  const result = {
    ok: !remoteError,
    currentVersion: local.version,
    latestVersion,
    hasUpdate: Boolean(latestVersion && compareSemver(latestVersion, local.version) > 0),
    commit: local.commit,
    dirty: local.dirty,
    canGitUpdate: local.canGitUpdate,
    repoUrl: REPO_URL,
    releaseUrl: `${REPO_URL}/releases`,
    checkedAt: now,
    ...(remoteError ? { error: remoteError } : {}),
  };
  if (!remoteError) {
    versionCache = { ts: now, data: result };
  }
  return result;
}

function performPluginUpdate() {
  const before = readLocalPluginInfo();
  if (!before.canGitUpdate) {
    return {
      ok: false,
      error: 'not_git_repo',
      currentVersion: before.version,
    };
  }

  try {
    const env = { ...buildEnv(), GIT_TERMINAL_PROMPT: '0' };
    const output = execFileSync(
      'git',
      ['-C', PLUGIN_ROOT, 'pull', '--ff-only', 'origin', 'main'],
      {
        encoding: 'utf-8',
        timeout: 25_000,
        env,
      }
    ).trim();

    versionCache = { ts: 0, data: null };
    const after = readLocalPluginInfo();
    const updated = before.version !== after.version || before.commit !== after.commit;

    let backendChanged = false;
    if (updated && before.commit && after.commit && before.commit !== after.commit) {
      try {
        const changedFiles = execFileSync(
          'git',
          ['-C', PLUGIN_ROOT, 'diff', '--name-only', before.commit, after.commit],
          { encoding: 'utf-8', timeout: 5_000, env }
        );
        backendChanged = /sidecars\/opencode_usage\/(main\.mjs|sidecar\.json)/.test(changedFiles);
      } catch {
        backendChanged = true;
      }
    }

    return {
      ok: true,
      updated,
      previousVersion: before.version,
      currentVersion: after.version,
      previousCommit: before.commit,
      currentCommit: after.commit,
      backendChanged,
      output,
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.stderr?.toString?.() || err?.message || String(err),
      currentVersion: before.version,
    };
  }
}

function stopHungOpenCodeSession(sessionTitle = '') {
  if (platform() === 'win32') {
    return { ok: false, error: 'unsupported_on_windows_yet' };
  }
  const cleanTitle = String(sessionTitle || '')
    .replace(/^\[[^\]]+\]\s*/, '')
    .trim()
    .slice(0, 60);
  try {
    const stdout = execFileSync('ps', ['-eo', 'pid=,args='], {
      encoding: 'utf-8',
      timeout: 4_000,
    });
    const matchedPids = [];
    for (const line of stdout.split(/\r?\n/)) {
      const m = line.trim().match(/^(\d+)\s+(.+)$/);
      if (!m) continue;
      const pid = parseInt(m[1], 10);
      const args = m[2];
      if (!args.includes('opencode') || !args.includes('run')) continue;
      if (!cleanTitle || args.includes(cleanTitle)) {
        matchedPids.push(pid);
      }
    }
    const killed = [];
    for (const pid of matchedPids) {
      try {
        process.kill(pid, 'SIGTERM');
        killed.push(pid);
      } catch {
        // ignore already-exited
      }
    }
    return { ok: true, killed };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

function createWebApp(port) {
  const pages = new Map();
  const apis = new Map();
  return {
    page(p, fn) { pages.set(p, fn); },
    api(p, fn, method = 'GET') { apis.set(`${String(method).toUpperCase()} ${p}`, fn); },
    run() {
      const srv = createServer(async (req, res) => {
        const u = new URL(req.url || '/', `http://127.0.0.1:${port}`);
        const method = (req.method || 'GET').toUpperCase();
        if (method === 'GET' && pages.has(u.pathname)) {
          try {
            const out = await pages.get(u.pathname)();
            if (out && typeof out === 'object' && 'body' in out) {
              res.writeHead(out.status || 200, { 'Content-Type': out.contentType || 'text/html; charset=utf-8', ...(out.headers || {}) });
              res.end(out.body);
            } else {
              res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
              res.end(String(out ?? ''));
            }
          } catch (e) {
            res.writeHead(500);
            res.end(e?.message || 'Error');
          }
          return;
        }
        const key = `${method} ${u.pathname}`;
        if (apis.has(key)) {
          try {
            let data = {};
            if (method === 'GET') {
              u.searchParams.forEach((v, k) => { data[k] = v; });
            } else {
              const chunks = [];
              for await (const ch of req) chunks.push(ch);
              const raw = Buffer.concat(chunks).toString('utf8');
              if (raw.trim()) { try { data = JSON.parse(raw); } catch {} }
            }
            const out = await apis.get(key)(data);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(out));
          } catch (e) {
            res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: e?.message || String(e) }));
          }
          return;
        }
        res.writeHead(404);
        res.end('Not found');
      });
      srv.listen(port, '127.0.0.1', () => {
        console.log(`Web Console running at http://127.0.0.1:${port}/`);
      });
    },
  };
}

const portIdx = process.argv.indexOf('--port');
const WEB_PORT = portIdx >= 0 && process.argv[portIdx + 1] ? Math.max(1024, parseInt(process.argv[portIdx + 1], 10) || 18765) : 18765;
const app = IS_WEB_MODE ? createWebApp(WEB_PORT) : new SidecarApp();

app.page('/', () => readFileSync(join(__dirname, 'index.html'), 'utf-8'));

app.page('/logo.png', () => {
  if (!existsSync(LOGO_PATH)) {
    return new Response('', { status: 404, contentType: 'text/plain' });
  }
  return new Response(readFileSync(LOGO_PATH), {
    status: 200,
    contentType: 'image/png',
    headers: { 'Cache-Control': 'public, max-age=86400' },
  });
});

app.api(
  '/api/settings',
  () => {
    const state = readState();
    return {
      ok: true,
      ...state,
      detectedBackends: detectCliBackends(),
      strategies: Object.values(STRATEGIES),
    };
  },
  'GET'
);

app.api(
  '/api/settings',
  (data) => {
    const next = saveState(data || {});
    return {
      ok: true,
      ...next,
      detectedBackends: detectCliBackends(),
      synced: true,
      strategies: Object.values(STRATEGIES),
    };
  },
  'POST'
);

app.api('/api/auth', () => fetchAuthStatus(), 'GET');
app.api('/api/auth/login', () => triggerAuthLogin(), 'POST');

app.api(
  '/api/models',
  (data) => {
    const refresh = data?.refresh === '1' || data?.refresh === 'true';
    return fetchAvailableModels(refresh);
  },
  'GET'
);

app.api(
  '/api/live',
  async (data) => {
    const sessionId = typeof data?.sessionId === 'string' ? data.sessionId : '';
    const convTitle = typeof data?.convTitle === 'string' ? data.convTitle : '';
    let workspaces = [];
    if (typeof data?.workspaces === 'string' && data.workspaces.trim()) {
      try {
        const parsed = JSON.parse(data.workspaces);
        if (Array.isArray(parsed)) workspaces = parsed.filter((x) => typeof x === 'string');
      } catch {
        // ignore malformed workspace filter
      }
    }
    return await fetchLiveActivity(sessionId, workspaces, convTitle);
  },
  'GET'
);

app.api(
  '/api/live/stop',
  (data) => {
    const title = typeof data?.title === 'string' ? data.title : '';
    return stopHungOpenCodeSession(title);
  },
  'POST'
);

app.api(
  '/api/version',
  async (data) => {
    const check = data?.check === '1' || data?.check === 'true';
    const force = data?.force === '1' || data?.force === 'true';
    return await checkPluginVersion(check, force);
  },
  'GET'
);

app.api('/api/update', () => performPluginUpdate(), 'POST');

app.api(
  '/api/stats',
  (data) => {
    const range = typeof data?.range === 'string' ? data.range : '7d';
    const refresh = data?.refresh === '1' || data?.refresh === 'true';
    return fetchStats(range, refresh);
  },
  'GET'
);

const CHEAPAI_SETTINGS_PATH = join(PLUGIN_ROOT, 'cheapai', 'settings.json');
const CHEAPAI_RULES_PATH = join(PLUGIN_ROOT, 'rules', 'AGENTS.md');
const CHEAPAI_MODELS = [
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

const DEFAULT_IMAGE_MODELS = ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.5-flare'];

function isImageModelId(m) {
  const s = String(m || '').trim().toLowerCase();
  if (!s || /vision|-vl\b/i.test(s)) return false;
  return /^(gpt-image|dall-e|imagen|flux|mj|midjourney|stable-diffusion|sdxl|sd3|ideogram|recraft|kolors|wanx|qwen-image|seedream|grok-.*image)/i.test(s) ||
    /(^|[-_\/])(image|img|paint|draw)([-_]|$)/i.test(s);
}

function isExcludedCheapAiModel(m) {
  const s = String(m || '').trim().toLowerCase();
  return (
    ['gpt-5.3-codex-spark', 'gpt-5.5', 'claude-fable-5-2', 'claude-haiku-4-5-20251001', 'claude-haiku-5-5'].includes(s) ||
    s.startsWith('kimi-')
  );
}

function readCheapAiSettings() {
  const defaults = { mode: 'review_only', preferredModel: 'auto', preferredImageModel: 'auto', allowAutoImage: false, allowOpenCodeMcp: true, selectedModels: [] };
  try {
    if (!existsSync(CHEAPAI_SETTINGS_PATH)) return defaults;
    const raw = JSON.parse(readFileSync(CHEAPAI_SETTINGS_PATH, 'utf8'));
    const mode = ['review_only', 'max_delegate', 'off'].includes(raw.mode) ? raw.mode : 'review_only';
    const preferredModel =
      typeof raw.preferredModel === 'string' && raw.preferredModel.trim() && !isExcludedCheapAiModel(raw.preferredModel)
        ? raw.preferredModel.trim()
        : 'auto';
    const preferredImageModel =
      typeof raw.preferredImageModel === 'string' && raw.preferredImageModel.trim() && !isExcludedCheapAiModel(raw.preferredImageModel)
        ? raw.preferredImageModel.trim()
        : 'auto';
    const selectedModels = Array.isArray(raw.selectedModels)
      ? [...new Set(raw.selectedModels.map((m) => String(m || '').trim()).filter((m) => m && !isExcludedCheapAiModel(m)))]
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

function saveCheapAiSettings(patch = {}) {
  const prev = readCheapAiSettings();
  const mode = ['review_only', 'max_delegate', 'off'].includes(patch.mode) ? patch.mode : prev.mode;
  const selectedModels = Array.isArray(patch.selectedModels)
    ? [...new Set(patch.selectedModels.map((m) => String(m || '').trim()).filter((m) => m && !isExcludedCheapAiModel(m)))]
    : prev.selectedModels;
  const rawModel = typeof patch.preferredModel === 'string' ? patch.preferredModel.trim() : prev.preferredModel;
  let preferredModel = rawModel && rawModel !== 'auto' && !isExcludedCheapAiModel(rawModel) ? rawModel : 'auto';
  if (selectedModels.length > 0 && preferredModel !== 'auto' && !selectedModels.includes(preferredModel)) {
    preferredModel = 'auto';
  }
  const rawImgModel = typeof patch.preferredImageModel === 'string' ? patch.preferredImageModel.trim() : prev.preferredImageModel;
  const preferredImageModel = rawImgModel && rawImgModel !== 'auto' && !isExcludedCheapAiModel(rawImgModel) ? rawImgModel : 'auto';
  const next = {
    mode,
    preferredModel: rawModel === 'auto' ? 'auto' : preferredModel,
    preferredImageModel: rawImgModel === 'auto' ? 'auto' : preferredImageModel,
    allowAutoImage: typeof patch.allowAutoImage === 'boolean' ? patch.allowAutoImage : prev.allowAutoImage,
    allowOpenCodeMcp: typeof patch.allowOpenCodeMcp === 'boolean' ? patch.allowOpenCodeMcp : prev.allowOpenCodeMcp,
    selectedModels,
  };
  mkdirSync(dirname(CHEAPAI_SETTINGS_PATH), { recursive: true });
  writeFileSync(CHEAPAI_SETTINGS_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');

  // Sync AGENTS.md CheapAI section
  const modeBlock =
    next.mode === 'off'
      ? '- **Auto-delegation is OFF**: Do NOT call `cheapai_chat` or `cheapai_batch` automatically; only invoke them when the user explicitly asks to use CheapAI.'
      : next.mode === 'max_delegate'
      ? '- **Max-delegation mode**: Keep Antigravity as a slim orchestrator. For non-trivial analysis, planning, long-text summarization, batch tasks, and post-edit reviews, proactively delegate to `cheapai_chat` / `cheapai_batch` (while keeping code editing/testing on `opencode`).'
      : '- **Pre-implementation plan review**: For architecture changes, database/schema changes, or auth/payment/security logic, automatically call `cheapai_chat(preset="review")` on the concise plan before coding.\n   - **Post-edit diff review (proactive default)**: After any meaningful code change (new features, logic changes, bugfixes, or refactors—whether edited directly or by `opencode`), automatically pass the concise `git diff` (or changed snippet) to `cheapai_chat(preset="coding_check")` (or `"review"`) to let Claude/Codex catch edge-case bugs, regressions, or missing checks before reporting done.\n   - **Skip only trivial edits**: Only skip review for 1–2 line typo/comment/formatting tweaks, trivial config edits, or pure Q&A.';
  const modelLine =
    next.preferredModel !== 'auto'
      ? `- **User-pinned default model**: Prefer \`model="${next.preferredModel}"\` for \`cheapai_chat\` / \`cheapai_batch\` unless a specific task requires another model.`
      : '- Prefer presets (`review`, `coding_check`, `fast_cheap`, `long_context`, `reasoning`) so automatic fallback handles 429/5xx errors transparently.';
  const imageLine = next.allowAutoImage
    ? '- **Image generation**: `cheapai_image` (default `gpt-image-2.6-flare`, `$0.06/req`) may be used when generating UI assets or illustrations.'
    : '- **Image generation (explicit-only)**: **Never** call `cheapai_image` automatically (`$0.06/req`, ~¥0.4+ each); only invoke it when the user explicitly asks to generate an image.';
  const block = `<!-- CHEAPAI_RULES_START -->\n## CheapAI Relay Routing & OpenCode Coexistence\n\nUse the \`cheapai\` MCP server (\`cheapai_chat\`, \`cheapai_batch\`, \`cheapai_image\`, \`cheapai_models\`) strictly for **pure-model inference, cross-model review, batch processing, and image generation**—never as a replacement for \`opencode\` on workspace file editing:\n\n1. **Clear Division of Labor with \`opencode\`**:\n   - **File editing, refactoring, debugging, and running tests/builds**: Keep delegating to \`opencode\` (\`run-opencode.mjs\`) per the \`opencode\` plugin rules above.\n   - **Cross-model second opinion & code review**: Use \`cheapai_chat(preset="review")\` or \`preset="coding_check"\` to audit diffs, architecture plans, or tricky bugs.\n   - **High-concurrency pure-text batching**: Use \`cheapai_batch(preset="fast_cheap")\` for bulk translation, data extraction, or multi-item summarization instead of spawning heavy CLI sessions.\n   ${imageLine}\n2. **Active Automation Mode (\`${next.mode}\`)**:\n   ${modeBlock}\n3. **Budget-First Defaults & Excluded Models**:\n   ${modelLine}\n   - **Never use excluded models**: \`gpt-5.3-codex-spark\`, \`gpt-5.5\`, \`claude-fable-5-2\`, \`claude-haiku-4-5-20251001\`, \`claude-haiku-5-5\`, \`kimi-*\`.\n   - Never expose or log \`CHEAPAI_API_KEY\` in outputs or workspace files.\n<!-- CHEAPAI_RULES_END -->`;

  try {
    let existing = existsSync(CHEAPAI_RULES_PATH) ? readFileSync(CHEAPAI_RULES_PATH, 'utf8') : '';
    const re = /<!-- CHEAPAI_RULES_START -->[\s\S]*?<!-- CHEAPAI_RULES_END -->/;
    existing = re.test(existing) ? existing.replace(re, block) : `${existing.trimEnd()}\n\n${block}\n`;
    writeFileSync(CHEAPAI_RULES_PATH, existing, 'utf8');
  } catch {}

  // Sync OpenCode MCP enabled flag
  for (const file of ['opencode.json', 'opencode.agy.json']) {
    const p = join(homedir(), '.config', 'opencode', file);
    if (!existsSync(p)) continue;
    try {
      const cfg = JSON.parse(readFileSync(p, 'utf8'));
      cfg.mcp = cfg.mcp || {};
      cfg.mcp.servers = cfg.mcp.servers || {};
      cfg.mcp.servers.cheapai = {
        ...(cfg.mcp.servers.cheapai || {}),
        type: 'local',
        command: ['/opt/homebrew/bin/node', join(PLUGIN_ROOT, 'cheapai', 'mcp-server.mjs')],
        enabled: Boolean(next.allowOpenCodeMcp),
      };
      writeFileSync(p, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
    } catch {}
  }
  return next;
}

const CHEAPAI_ENV_PATH = join(PLUGIN_ROOT, 'cheapai', '.env');
const CHEAPAI_PROFILES_PATH = join(PLUGIN_ROOT, 'cheapai', 'profiles.json');

function readCheapAiEnv() {
  const out = { baseUrl: 'https://cheapai.info/v1', apiKey: '', extraKeys: [], apiFormat: 'openai', customModels: [] };
  if (!existsSync(CHEAPAI_ENV_PATH)) return out;
  try {
    const raw = readFileSync(CHEAPAI_ENV_PATH, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq <= 0) continue;
      const k = t.slice(0, eq).trim();
      let v = t.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (k === 'CHEAPAI_BASE_URL' && v) out.baseUrl = v.replace(/\/+$/, '');
      if (k === 'CHEAPAI_API_KEY') out.apiKey = v;
      if ((k === 'CHEAPAI_CN_API_KEY' || k === 'CHEAPAI_IMAGE_API_KEY') && v) out.extraKeys.push(v);
      if (k === 'CHEAPAI_API_FORMAT' && v) out.apiFormat = v === 'anthropic' ? 'anthropic' : 'openai';
      if (k === 'CHEAPAI_CUSTOM_MODELS' && v) {
        out.customModels = v.split(',').map((s) => s.trim()).filter(Boolean);
      }
    }
  } catch {}
  return out;
}

function maskKey(k) {
  if (!k || k.length < 10) return k ? '***' : '';
  return `${k.slice(0, 6)}...${k.slice(-4)}`;
}

function getMergedCheapAiModels() {
  const env = readCheapAiEnv();
  const settings = readCheapAiSettings();
  if (settings.selectedModels.length > 0) {
    return [...new Set([...settings.selectedModels, ...env.customModels])]
      .filter((m) => !isExcludedCheapAiModel(m) && !isImageModelId(m));
  }
  return [...new Set([...CHEAPAI_MODELS, ...env.customModels])]
    .filter((m) => !isExcludedCheapAiModel(m) && !isImageModelId(m));
}

function getMergedCheapAiImageModels(extra = []) {
  const env = readCheapAiEnv();
  const settings = readCheapAiSettings();
  const pickedImages = [...settings.selectedModels, ...env.customModels, ...extra].filter((m) => isImageModelId(m));
  return [...new Set([...pickedImages, ...DEFAULT_IMAGE_MODELS])].filter((m) => !isExcludedCheapAiModel(m));
}

async function fetchLiveCheapAiModels() {
  const env = readCheapAiEnv();
  const keys = [env.apiKey, ...env.extraKeys].filter(Boolean);
  if (!keys.length) {
    return { ok: false, error: '未配置 API Key', fetchedModels: [], fetchedImageModels: [] };
  }
  const modelSet = new Set();
  let lastErr = '';
  for (const k of keys) {
    try {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 10000);
      const headers = env.apiFormat === 'anthropic'
        ? { 'x-api-key': k, 'anthropic-version': '2023-06-01' }
        : { Authorization: `Bearer ${k}` };
      const res = await fetch(`${env.baseUrl}/models`, { headers, signal: ac.signal });
      clearTimeout(timer);
      if (res.ok) {
        const j = await res.json();
        if (Array.isArray(j?.data)) {
          for (const m of j.data) {
            if (m?.id && !isExcludedCheapAiModel(m.id)) modelSet.add(m.id);
          }
        }
      } else {
        lastErr = `HTTP ${res.status}`;
      }
    } catch (err) {
      lastErr = err?.name === 'AbortError' ? '连接超时' : err?.message || String(err);
    }
  }
  const fetchedModels = [...modelSet].sort();
  if (!fetchedModels.length && lastErr) {
    return { ok: false, error: lastErr, fetchedModels: [], fetchedImageModels: [] };
  }
  const fetchedImageModels = fetchedModels.filter((m) => isImageModelId(m));
  const settings = readCheapAiSettings();
  return {
    ok: true,
    fetchedModels,
    fetchedImageModels,
    selectedModels: settings.selectedModels,
    availableModels: getMergedCheapAiModels(),
    availableImageModels: getMergedCheapAiImageModels(fetchedImageModels),
  };
}

function readProfiles() {
  const env = readCheapAiEnv();
  const settings = readCheapAiSettings();
  const fallback = {
    activeProfileId: 'default',
    profiles: [
      {
        id: 'default',
        name: '默认配置',
        baseUrl: env.baseUrl,
        apiFormat: env.apiFormat,
        apiKey: env.apiKey,
        extraKeys: env.extraKeys,
        customModels: env.customModels,
        preferredModel: settings.preferredModel,
        preferredImageModel: settings.preferredImageModel,
        selectedModels: settings.selectedModels,
      },
    ],
  };
  try {
    if (!existsSync(CHEAPAI_PROFILES_PATH)) {
      mkdirSync(dirname(CHEAPAI_PROFILES_PATH), { recursive: true });
      writeFileSync(CHEAPAI_PROFILES_PATH, JSON.stringify(fallback, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
      return fallback;
    }
    const raw = JSON.parse(readFileSync(CHEAPAI_PROFILES_PATH, 'utf8'));
    const list = Array.isArray(raw.profiles) && raw.profiles.length ? raw.profiles : fallback.profiles;
    const activeProfileId = list.some((p) => p.id === raw.activeProfileId) ? raw.activeProfileId : list[0].id;
    return { activeProfileId, profiles: list };
  } catch {
    return fallback;
  }
}

function sanitizeEnvValue(v) {
  return String(v || '').replace(/[\r\n\0]+/g, '').trim();
}

function writeSecureAtomic(filePath, content, mode = 0o600) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmp, content, { encoding: 'utf8', mode });
  renameSync(tmp, filePath);
}

function writeProfiles(data) {
  writeSecureAtomic(CHEAPAI_PROFILES_PATH, JSON.stringify(data, null, 2) + '\n', 0o600);
}

function publicProfilesPayload() {
  const store = readProfiles();
  return {
    activeProfileId: store.activeProfileId,
    profiles: store.profiles.map((p) => ({
      id: p.id,
      name: p.name || p.id,
      baseUrl: p.baseUrl || '',
      apiFormat: p.apiFormat === 'anthropic' ? 'anthropic' : 'openai',
      hasApiKey: Boolean(p.apiKey),
      apiKeyMasked: maskKey(p.apiKey || ''),
      customModels: Array.isArray(p.customModels) ? p.customModels : [],
    })),
  };
}

function applyProfileToRuntime(profile) {
  const baseUrl = sanitizeEnvValue(profile.baseUrl || 'https://cheapai.info/v1').replace(/\/+$/, '');
  const apiFormat = profile.apiFormat === 'anthropic' ? 'anthropic' : 'openai';
  const apiKey = sanitizeEnvValue(profile.apiKey || '');
  const customModels = Array.isArray(profile.customModels) ? profile.customModels.map(sanitizeEnvValue).filter(Boolean) : [];
  const extraKeys = Array.isArray(profile.extraKeys) ? profile.extraKeys.map(sanitizeEnvValue) : [];

  const lines = [
    `CHEAPAI_BASE_URL=${baseUrl}`,
    `CHEAPAI_API_FORMAT=${apiFormat}`,
    `CHEAPAI_API_KEY=${apiKey}`,
    ...(customModels.length ? [`CHEAPAI_CUSTOM_MODELS=${customModels.join(',')}`] : []),
    ...(extraKeys[0] ? [`CHEAPAI_CN_API_KEY=${extraKeys[0]}`] : []),
    ...(extraKeys[1] ? [`CHEAPAI_IMAGE_API_KEY=${extraKeys[1]}`] : []),
  ];
  writeSecureAtomic(CHEAPAI_ENV_PATH, lines.join('\n') + '\n', 0o600);

  for (const file of ['opencode.json', 'opencode.agy.json']) {
    const p = join(homedir(), '.config', 'opencode', file);
    if (!existsSync(p)) continue;
    try {
      const cfg = JSON.parse(readFileSync(p, 'utf8'));
      cfg.provider = cfg.provider || {};
      cfg.provider.cheapai = cfg.provider.cheapai || { npm: '@ai-sdk/openai-compatible', name: 'ThirdParty API', options: {}, models: {} };
      cfg.provider.cheapai.npm = apiFormat === 'anthropic' ? '@ai-sdk/anthropic' : '@ai-sdk/openai-compatible';
      cfg.provider.cheapai.options = { ...(cfg.provider.cheapai.options || {}), baseURL: baseUrl };
      if (apiKey) cfg.provider.cheapai.options.apiKey = apiKey;
      if (customModels.length) {
        cfg.provider.cheapai.models = cfg.provider.cheapai.models || {};
        for (const m of customModels) {
          if (!isExcludedCheapAiModel(m) && !cfg.provider.cheapai.models[m]) {
            cfg.provider.cheapai.models[m] = { name: `${m} (Custom)` };
          }
        }
      }
      writeSecureAtomic(p, JSON.stringify(cfg, null, 2) + '\n', 0o600);
    } catch {}
  }

  saveCheapAiSettings({
    preferredModel: profile.preferredModel || 'auto',
    preferredImageModel: profile.preferredImageModel || 'auto',
    selectedModels: Array.isArray(profile.selectedModels) ? profile.selectedModels : [],
  });
}

async function fetchJsonWithTimeout(url, headers, options = {}, timeoutMs = 8000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(url, { ...options, headers, signal: ac.signal });
    const ms = Date.now() - t0;
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { ok: res.ok, status: res.status, ms, json, text };
  } catch (err) {
    return { ok: false, status: 0, ms: Date.now() - t0, error: err?.name === 'AbortError' ? '连接超时' : err?.message || String(err) };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCheapAiBalance() {
  const env = readCheapAiEnv();
  const key = env.apiKey || env.extraKeys[0] || '';
  if (!key) return { ok: true, supported: false, message: '未配置 API Key' };
  const base = env.baseUrl.replace(/\/+$/, '');
  const origin = base.replace(/\/v1$/i, '');
  const headers = { Authorization: `Bearer ${key}` };

  // 1. OpenRouter /auth/key
  if (/openrouter\.ai/i.test(base)) {
    const r = await fetchJsonWithTimeout(`${base}/auth/key`, headers);
    if (r.ok && r.json?.data) {
      const d = r.json.data;
      const limit = typeof d.limit === 'number' ? d.limit : null;
      const usage = typeof d.usage === 'number' ? d.usage : 0;
      const rem = typeof d.limit_remaining === 'number' ? d.limit_remaining : (limit !== null ? Math.max(0, limit - usage) : null);
      return {
        ok: true,
        supported: true,
        totalUsd: limit,
        usedUsd: usage,
        remainingUsd: rem,
        label: rem !== null ? `余 $${rem.toFixed(2)}` : `已用 $${usage.toFixed(2)}`,
      };
    }
  }

  // 2. OpenAI / One-API / New-API billing subscription + usage
  const subUrls = [`${origin}/v1/dashboard/billing/subscription`, `${base}/dashboard/billing/subscription`];
  for (const subUrl of [...new Set(subUrls)]) {
    const sub = await fetchJsonWithTimeout(subUrl, headers);
    if (sub.ok && sub.json && (typeof sub.json.hard_limit_usd === 'number' || typeof sub.json.system_hard_limit_usd === 'number')) {
      const total = typeof sub.json.hard_limit_usd === 'number' ? sub.json.hard_limit_usd : sub.json.system_hard_limit_usd;
      const now = new Date();
      const end = now.toISOString().slice(0, 10);
      const start = new Date(now.getTime() - 90 * 86400 * 1000).toISOString().slice(0, 10);
      const usageUrl = subUrl.replace('/subscription', `/usage?start_date=${start}&end_date=${end}`);
      const usg = await fetchJsonWithTimeout(usageUrl, headers);
      const used = usg.ok && typeof usg.json?.total_usage === 'number' ? usg.json.total_usage / 100 : null;
      const rem = used !== null ? Math.max(0, total - used) : null;
      return {
        ok: true,
        supported: true,
        totalUsd: total,
        usedUsd: used,
        remainingUsd: rem,
        label: rem !== null ? `余 $${rem.toFixed(2)} / $${total.toFixed(2)}` : `总额 $${total.toFixed(2)}`,
      };
    }
  }

  return { ok: true, supported: false, message: '该中转站未开放余额查询接口' };
}

async function saveAndTestCheapAiConfig(payload = {}) {
  const prevEnv = readCheapAiEnv();
  const store = readProfiles();
  const targetId = typeof payload.profileId === 'string' && payload.profileId.trim() ? payload.profileId.trim() : store.activeProfileId;
  const existingIdx = store.profiles.findIndex((p) => p.id === targetId);
  const prevProfile = existingIdx >= 0 ? store.profiles[existingIdx] : null;

  const baseUrlRaw = typeof payload.baseUrl === 'string' && payload.baseUrl.trim() ? payload.baseUrl.trim() : (prevProfile?.baseUrl || prevEnv.baseUrl);
  const baseUrl = sanitizeEnvValue(baseUrlRaw).replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw new Error('Base URL 必须以 http:// 或 https:// 开头');
  }
  const apiFormat = payload.apiFormat === 'anthropic' ? 'anthropic' : (payload.apiFormat === 'openai' ? 'openai' : (prevProfile?.apiFormat || prevEnv.apiFormat));
  const newKey = sanitizeEnvValue(typeof payload.apiKey === 'string' && payload.apiKey.trim() ? payload.apiKey : (prevProfile?.apiKey || prevEnv.apiKey));
  const customModels = typeof payload.customModels === 'string'
    ? payload.customModels.split(',').map((s) => sanitizeEnvValue(s)).filter(Boolean)
    : (prevProfile?.customModels || prevEnv.customModels);

  const profileName = typeof payload.profileName === 'string' && payload.profileName.trim()
    ? payload.profileName.trim()
    : (prevProfile?.name || '默认配置');

  const updatedProfile = {
    ...(prevProfile || { id: targetId, preferredModel: 'auto', preferredImageModel: 'auto', selectedModels: [], extraKeys: prevEnv.extraKeys }),
    id: targetId,
    name: profileName,
    baseUrl,
    apiFormat,
    apiKey: newKey,
    customModels,
  };
  if (existingIdx >= 0) store.profiles[existingIdx] = updatedProfile;
  else store.profiles.push(updatedProfile);
  store.activeProfileId = updatedProfile.id;
  writeProfiles(store);
  applyProfileToRuntime(updatedProfile);

  // Test 1: GET /models
  let connected = false;
  let liveModels = [];
  let testError = '';
  let modelsLatencyMs = null;
  let chatOk = null;
  let chatLatencyMs = null;
  let chatModelUsed = '';
  let chatError = '';

  if (newKey) {
    const headers = apiFormat === 'anthropic'
      ? { 'x-api-key': newKey, 'anthropic-version': '2023-06-01' }
      : { Authorization: `Bearer ${newKey}` };
    const r = await fetchJsonWithTimeout(`${baseUrl}/models`, headers, {}, 10000);
    modelsLatencyMs = r.ms;
    if (r.ok) {
      liveModels = Array.isArray(r.json?.data) ? r.json.data.map((m) => m.id).filter((m) => !isExcludedCheapAiModel(m)).sort() : [];
      connected = true;
    } else {
      testError = r.error || `HTTP ${r.status}`;
    }

    // Test 2: Lightweight chat completion ping
    const settings = readCheapAiSettings();
    const textCandidates = [...liveModels, ...customModels].filter((m) => !isImageModelId(m) && !isExcludedCheapAiModel(m));
    const pingModel = settings.preferredModel && settings.preferredModel !== 'auto'
      ? settings.preferredModel
      : (textCandidates[0] || '');
    if (pingModel) {
      chatModelUsed = pingModel;
      if (apiFormat === 'anthropic') {
        const cr = await fetchJsonWithTimeout(`${baseUrl}/messages`, {
          'x-api-key': newKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        }, {
          method: 'POST',
          body: JSON.stringify({ model: pingModel, max_tokens: 32, messages: [{ role: 'user', content: 'Reply OK' }] }),
        }, 12000);
        chatLatencyMs = cr.ms;
        chatOk = cr.ok;
        if (!cr.ok) chatError = cr.error || cr.json?.error?.message || `HTTP ${cr.status}`;
      } else {
        const cr = await fetchJsonWithTimeout(`${baseUrl}/chat/completions`, {
          Authorization: `Bearer ${newKey}`,
          'Content-Type': 'application/json',
        }, {
          method: 'POST',
          body: JSON.stringify({ model: pingModel, max_tokens: 32, messages: [{ role: 'user', content: 'Reply OK' }] }),
        }, 12000);
        chatLatencyMs = cr.ms;
        chatOk = cr.ok;
        if (!cr.ok) chatError = cr.error || cr.json?.error?.message || `HTTP ${cr.status}`;
      }
    }
  } else {
    testError = '未填写 API Key';
  }

  return {
    ok: true,
    connected,
    liveCount: liveModels.length,
    liveModels,
    modelsLatencyMs,
    chatOk,
    chatLatencyMs,
    chatModelUsed,
    chatError,
    testError,
    availableModels: [...new Set([...getMergedCheapAiModels(), ...liveModels.filter((m) => !isImageModelId(m))])],
    availableImageModels: getMergedCheapAiImageModels(liveModels.filter((m) => isImageModelId(m))),
    ...publicProfilesPayload(),
    apiConfig: {
      baseUrl,
      apiFormat,
      hasApiKey: Boolean(newKey),
      apiKeyMasked: maskKey(newKey),
      customModels,
    },
  };
}

async function testCheapAiImageChain() {
  const env = readCheapAiEnv();
  const settings = readCheapAiSettings();
  const key = env.extraKeys[1] || env.apiKey || env.extraKeys[0] || '';
  if (!key) return { ok: false, error: '未配置 API Key' };
  const availImgs = getMergedCheapAiImageModels();
  const model = settings.preferredImageModel && settings.preferredImageModel !== 'auto'
    ? settings.preferredImageModel
    : (availImgs[0] || 'gpt-image-2.6-flare');
  const r = await fetchJsonWithTimeout(`${env.baseUrl}/images/generations`, {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  }, {
    method: 'POST',
    body: JSON.stringify({ model, prompt: 'a simple white circle on black background', n: 1, size: '1024x1024' }),
  }, 30000);
  const hasImage = Boolean(r.ok && Array.isArray(r.json?.data) && (r.json.data[0]?.url || r.json.data[0]?.b64_json));
  return {
    ok: hasImage,
    model,
    latencyMs: r.ms,
    status: r.status,
    error: hasImage ? '' : (r.error || r.json?.error?.message || `HTTP ${r.status || 'ERR'}`),
  };
}

function buildCheapAiStateResponse() {
  const env = readCheapAiEnv();
  return {
    ok: true,
    ...readCheapAiSettings(),
    ...publicProfilesPayload(),
    availableModels: getMergedCheapAiModels(),
    availableImageModels: getMergedCheapAiImageModels(),
    apiConfig: {
      baseUrl: env.baseUrl,
      apiFormat: env.apiFormat,
      hasApiKey: Boolean(env.apiKey),
      apiKeyMasked: maskKey(env.apiKey),
      customModels: env.customModels,
    },
  };
}

app.api('/api/cheapai', () => buildCheapAiStateResponse(), 'GET');
app.api('/api/cheapai', (data) => {
  const saved = saveCheapAiSettings(data || {});
  const store = readProfiles();
  const idx = store.profiles.findIndex((p) => p.id === store.activeProfileId);
  if (idx >= 0) {
    store.profiles[idx].preferredModel = saved.preferredModel;
    store.profiles[idx].preferredImageModel = saved.preferredImageModel;
    store.profiles[idx].selectedModels = saved.selectedModels;
    writeProfiles(store);
  }
  return buildCheapAiStateResponse();
}, 'POST');
app.api('/api/cheapai/config', (data) => saveAndTestCheapAiConfig(data || {}), 'POST');
app.api('/api/cheapai/models/fetch', () => fetchLiveCheapAiModels(), 'POST');
app.api('/api/cheapai/balance', () => fetchCheapAiBalance(), 'POST');
app.api('/api/cheapai/test-image', () => testCheapAiImageChain(), 'POST');
app.api('/api/cheapai/profiles/switch', (data) => {
  const id = String(data?.id || '').trim();
  const store = readProfiles();
  const found = store.profiles.find((p) => p.id === id);
  if (!found) return { ok: false, error: '未找到该配置方案' };
  store.activeProfileId = found.id;
  writeProfiles(store);
  applyProfileToRuntime(found);
  return buildCheapAiStateResponse();
}, 'POST');
app.api('/api/cheapai/profiles/save', async (data) => {
  const name = String(data?.name || '').trim() || '新配置方案';
  const id = `p_${Date.now().toString(36)}`;
  return saveAndTestCheapAiConfig({ ...(data || {}), profileId: id, profileName: name });
}, 'POST');
app.api('/api/cheapai/profiles/delete', (data) => {
  const id = String(data?.id || '').trim();
  const store = readProfiles();
  if (store.profiles.length <= 1) return { ok: false, error: '至少保留一个配置方案' };
  const nextProfiles = store.profiles.filter((p) => p.id !== id);
  if (nextProfiles.length === store.profiles.length) return { ok: false, error: '未找到该配置方案' };
  store.profiles = nextProfiles;
  if (store.activeProfileId === id) {
    store.activeProfileId = nextProfiles[0].id;
    applyProfileToRuntime(nextProfiles[0]);
  }
  writeProfiles(store);
  return buildCheapAiStateResponse();
}, 'POST');

function getExternalClientPaths() {
  const home = homedir();
  const isWin = platform() === 'win32';
  const claudeDesktop = isWin
    ? join(process.env.APPDATA || join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json')
    : join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  return [
    { id: 'claude-code', name: 'Claude Code CLI', path: join(home, '.claude.json') },
    { id: 'claude-desktop', name: 'Claude Desktop', path: claudeDesktop },
    { id: 'cursor', name: 'Cursor', path: join(home, '.cursor', 'mcp.json') },
    { id: 'windsurf', name: 'Windsurf', path: join(home, '.codeium', 'windsurf', 'mcp_config.json') },
  ];
}

function getExternalMcpStatus() {
  return {
    ok: true,
    clients: getExternalClientPaths().map((c) => {
      let synced = false;
      const exists = existsSync(c.path);
      if (exists) {
        try {
          const cfg = JSON.parse(readFileSync(c.path, 'utf8'));
          synced = Boolean(cfg?.mcpServers?.cheapai);
        } catch {}
      }
      return { id: c.id, name: c.name, path: c.path, exists, synced };
    }),
  };
}

function syncExternalMcpClients(targets = []) {
  const list = getExternalClientPaths();
  const wanted = Array.isArray(targets) && targets.length ? new Set(targets) : new Set(list.map((c) => c.id));
  const serverEntry = {
    command: process.execPath,
    args: [join(PLUGIN_ROOT, 'cheapai', 'mcp-server.mjs')],
  };
  const results = [];
  for (const c of list) {
    if (!wanted.has(c.id)) continue;
    try {
      let cfg = {};
      if (existsSync(c.path)) {
        cfg = JSON.parse(readFileSync(c.path, 'utf8'));
      }
      cfg.mcpServers = cfg.mcpServers || {};
      cfg.mcpServers.cheapai = serverEntry;
      writeSecureAtomic(c.path, JSON.stringify(cfg, null, 2) + '\n', 0o600);
      results.push({ id: c.id, name: c.name, ok: true });
    } catch (err) {
      results.push({ id: c.id, name: c.name, ok: false, error: err?.message || String(err) });
    }
  }
  return { ok: true, results, ...getExternalMcpStatus() };
}

app.api('/api/clients/mcp-status', () => getExternalMcpStatus(), 'GET');
app.api('/api/clients/mcp-sync', (data) => syncExternalMcpClients(data?.targets || []), 'POST');

app.run();
