import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SidecarApp } from 'sidecar_sdk';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, '..', '..');
const STATE_PATH = join(PLUGIN_ROOT, '.state.json');
const LOCAL_RULE_PATH = join(PLUGIN_ROOT, 'rules', 'AGENTS.local.md');
const CACHE_TTL_MS = 10_000;
const statsCache = new Map();

const STRATEGIES = {
  'deepseek-free': {
    id: 'deepseek-free',
    label: '极省 Free',
    primaryModel: 'opencode/deepseek-v4.1-flash-free',
    chain: 'opencode/deepseek-v4.1-flash-free → opencode/deepseek-v4.1-flash → opencode/deepseek-v4-pro',
    description: '优先使用免费 DeepSeek，限流后再降级到 OpenCode Go',
  },
  'deepseek-go': {
    id: 'deepseek-go',
    label: '均衡 Go',
    primaryModel: 'opencode/deepseek-v4.1-flash',
    chain: 'opencode/deepseek-v4.1-flash → opencode/deepseek-v4-pro',
    description: '优先使用 OpenCode Go 高速 DeepSeek Flash，复杂任务升级 Pro',
  },
  'deepseek-pro': {
    id: 'deepseek-pro',
    label: '强力 Pro',
    primaryModel: 'opencode/deepseek-v4-pro',
    chain: 'opencode/deepseek-v4-pro',
    description: '优先使用 DeepSeek Pro 处理复杂架构、重构与疑难调试',
  },
};

function findOpenCodeBin() {
  const home = homedir();
  const isWin = platform() === 'win32';
  const candidates = isWin
    ? [
        join(home, '.opencode', 'bin', 'opencode.exe'),
        join(home, 'AppData', 'Local', 'Programs', 'opencode', 'opencode.exe'),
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
  const candidates = [
    xdg ? join(xdg, 'opencode', 'opencode.db') : null,
    join(home, '.local', 'share', 'opencode', 'opencode.db'),
    join(home, 'Library', 'Application Support', 'opencode', 'opencode.db'),
    join(home, 'AppData', 'Local', 'opencode', 'opencode.db'),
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

function defaultState() {
  return {
    autoDelegate: true,
    strategy: 'deepseek-free',
    updatedAt: Date.now(),
  };
}

function readState() {
  try {
    if (existsSync(STATE_PATH)) {
      const parsed = JSON.parse(readFileSync(STATE_PATH, 'utf-8'));
      const strategy = STRATEGIES[parsed?.strategy] ? parsed.strategy : 'deepseek-free';
      return {
        autoDelegate: typeof parsed?.autoDelegate === 'boolean' ? parsed.autoDelegate : true,
        strategy,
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
  mkdirSync(dirname(LOCAL_RULE_PATH), { recursive: true });
  const content = state.autoDelegate
    ? `# OpenCode Side-Pane Local Override (Auto-Generated)

AUTO_DELEGATE: ON
PREFERRED_STRATEGY: ${strat.id}
PRIMARY_MODEL: ${strat.primaryModel}
MODEL_LADDER: ${strat.chain}

The user has **enabled** automatic OpenCode delegation in the OpenCode side-pane control panel.
- Automatically delegate coding, file edits, refactoring, debugging, and heavy multi-file analysis to \`opencode run\` using \`${strat.primaryModel}\` first (escalating along \`${strat.chain}\` only if needed).
- Keep Antigravity's own context slim and verify outputs concisely.
`
    : `# OpenCode Side-Pane Local Override (Auto-Generated)

AUTO_DELEGATE: OFF
PREFERRED_STRATEGY: ${strat.id}
PRIMARY_MODEL: ${strat.primaryModel}

The user has **paused** automatic OpenCode delegation in the OpenCode side-pane control panel.
- Do **NOT** automatically delegate tasks to OpenCode. Handle coding, edits, and analysis directly in Antigravity.
- Only invoke \`opencode run\` when the user explicitly asks to use \`opencode\` in their prompt (using \`${strat.primaryModel}\` by default).
`;
  writeFileSync(LOCAL_RULE_PATH, content, 'utf-8');
}

function saveState(patch) {
  const current = readState();
  const next = {
    autoDelegate:
      typeof patch?.autoDelegate === 'boolean' ? patch.autoDelegate : current.autoDelegate,
    strategy:
      typeof patch?.strategy === 'string' && STRATEGIES[patch.strategy]
        ? patch.strategy
        : current.strategy,
    updatedAt: Date.now(),
  };
  writeFileSync(STATE_PATH, JSON.stringify(next, null, 2) + '\n', 'utf-8');
  syncLocalRule(next);
  return next;
}

// Ensure initial local rule exists in sync with current state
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
  if (!forceRefresh && cached && now - cached.ts < CACHE_TTL_MS) {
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

function querySqliteJson(dbPath, sql) {
  const uri = `file:${dbPath}?mode=ro`;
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
    let detail = '';

    if (typeof input.path === 'string') {
      detail = input.path.split('/').slice(-2).join('/');
    } else if (typeof input.filePath === 'string') {
      detail = input.filePath.split('/').slice(-2).join('/');
    } else if (typeof input.command === 'string') {
      detail = input.command.replace(/\s+/g, ' ').trim();
    } else if (typeof input.pattern === 'string') {
      detail = input.pattern;
    } else if (typeof input.query === 'string') {
      detail = input.query;
    } else if (typeof state.input === 'string' && state.input.trim()) {
      detail = state.input.trim();
    }

    if (detail.length > 90) detail = detail.slice(0, 89) + '…';

    const labelMap = {
      read: '读取',
      edit: '编辑',
      write: '写入',
      shell: '命令',
      bash: '命令',
      grep: '搜索',
      glob: '查找',
      list: '目录',
      webfetch: '网页',
      task: '子任务',
    };

    return {
      kind: 'tool',
      label: labelMap[toolName] || toolName,
      toolName,
      status:
        status === 'completed' || status === 'done'
          ? 'done'
          : status === 'error' || status === 'failed'
            ? 'error'
            : 'running',
      detail: detail || toolName,
      timeUpdated,
    };
  }

  if (type === 'text') {
    const text = String(payload.text || '').replace(/\s+/g, ' ').trim();
    if (!text) return null;
    return {
      kind: 'text',
      label: '回复',
      status: 'done',
      detail: text.length > 110 ? text.slice(0, 109) + '…' : text,
      timeUpdated,
    };
  }

  if (type === 'reasoning') {
    const text = String(payload.text || '').replace(/\s+/g, ' ').trim();
    return {
      kind: 'reasoning',
      label: '思考',
      status: text ? 'done' : 'running',
      detail: text
        ? text.length > 90
          ? text.slice(0, 89) + '…'
          : text
        : '正在推理中…',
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

function fetchLiveActivity(requestedSessionId = '') {
  const now = Date.now();
  const dbPath = findOpenCodeDb();
  if (!dbPath) {
    return {
      ok: true,
      available: false,
      isBusy: false,
      sessions: [],
      steps: [],
      updatedAt: now,
      reason: '未找到本地 OpenCode 数据库（opencode.db）',
    };
  }

  try {
    const rawSessions = querySqliteJson(
      dbPath,
      `SELECT id, title, directory, model, cost,
              (tokens_input + tokens_output + tokens_reasoning + tokens_cache_read + tokens_cache_write) AS total_tokens,
              summary_files, summary_additions, summary_deletions,
              time_created, time_updated, time_busy, time_idle
       FROM session_v2
       WHERE time_archived IS NULL
       ORDER BY time_updated DESC
       LIMIT 6;`
    );

    const sessions = rawSessions.map((s) => {
      const timeBusy = num(s.time_busy);
      const timeIdle = num(s.time_idle);
      const timeUpdated = num(s.time_updated);
      const isRunning =
        timeBusy > 0 && timeBusy >= timeIdle && now - Math.max(timeBusy, timeUpdated) < 5 * 60_000;
      const dir = String(s.directory || '');
      return {
        id: String(s.id),
        title: String(s.title || '未命名会话').trim(),
        project: dir ? basename(dir) : '',
        directory: dir,
        model: parseModelLabel(s.model),
        totalTokens: num(s.total_tokens),
        cost: num(s.cost),
        filesChanged: num(s.summary_files),
        additions: num(s.summary_additions),
        deletions: num(s.summary_deletions),
        timeUpdated,
        isRunning,
      };
    });

    const activeSession =
      sessions.find((s) => s.id === requestedSessionId) || sessions[0] || null;

    let steps = [];
    let hasRunningPart = false;
    if (activeSession && /^[a-zA-Z0-9_-]+$/.test(activeSession.id)) {
      const rawParts = querySqliteJson(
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
        now - activeSession.timeUpdated < 2 * 60_000;
    }

    if (activeSession && hasRunningPart) {
      activeSession.isRunning = true;
    }

    return {
      ok: true,
      available: true,
      isBusy: sessions.some((s) => s.isRunning),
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
      sessions: [],
      steps: [],
      updatedAt: now,
      error: err?.message || String(err),
    };
  }
}

const app = new SidecarApp();

app.page('/', () => readFileSync(join(__dirname, 'index.html'), 'utf-8'));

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

app.api(
  '/api/live',
  (data) => {
    const sessionId = typeof data?.sessionId === 'string' ? data.sessionId : '';
    return fetchLiveActivity(sessionId);
  },
  'GET'
);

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
