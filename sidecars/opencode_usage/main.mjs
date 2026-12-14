import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Response, SidecarApp } from 'sidecar_sdk';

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

function readState() {
  try {
    if (existsSync(STATE_PATH)) {
      const parsed = JSON.parse(readFileSync(STATE_PATH, 'utf-8'));
      const scope = SCOPES[parsed?.scope] ? parsed.scope : 'standard';
      const strategy = STRATEGIES[parsed?.strategy] ? parsed.strategy : 'deepseek-free';
      const lang = parsed?.lang === 'en' ? 'en' : 'zh';
      const customModel = typeof parsed?.customModel === 'string' ? parsed.customModel.trim() : '';
      return {
        autoDelegate: typeof parsed?.autoDelegate === 'boolean' ? parsed.autoDelegate : true,
        scope,
        strategy,
        customModel,
        lang,
        updatedAt: Number(parsed?.updatedAt) || Date.now(),
      };
    }
  } catch {
    // Fall back to default state on parse error.
  }
  return defaultState();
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

    // Keep list compact: all currently running + up to 3 most recent (preferring current conversation title)
    const runningList = allMapped.filter((s) => s.isRunning);
    const idleMatched = allMapped.filter((s) => !s.isRunning && s.matchesConv);
    const idleOther = allMapped.filter((s) => !s.isRunning && !s.matchesConv);
    const sessions = [
      ...runningList,
      ...idleMatched.slice(0, 3),
      ...idleOther.slice(0, Math.max(0, 3 - idleMatched.length)),
    ].slice(0, 8);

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

const app = new SidecarApp();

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

app.run();
