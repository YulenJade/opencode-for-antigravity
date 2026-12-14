import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SidecarApp } from 'sidecar_sdk';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CACHE_TTL_MS = 10_000;
const cache = new Map();

function findOpenCodeBin() {
  const candidates = [
    '/opt/homebrew/bin/opencode',
    '/usr/local/bin/opencode',
    join(homedir(), '.opencode', 'bin', 'opencode'),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return 'opencode';
}

const OPENCODE_BIN = findOpenCodeBin();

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
  const cached = cache.get(key);
  if (!forceRefresh && cached && now - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const args = ['stats', '--json', '--models', '--cost', ...rangeArgs(key)];
    const env = {
      ...process.env,
      PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}`,
    };
    const stdout = execFileSync(OPENCODE_BIN, args, {
      encoding: 'utf-8',
      timeout: 15_000,
      maxBuffer: 10 * 1024 * 1024,
      env,
    });
    const raw = JSON.parse(stdout);
    const data = aggregateStats(raw, key);
    cache.set(key, { ts: now, data });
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

const app = new SidecarApp();

app.page('/', () => readFileSync(join(__dirname, 'index.html'), 'utf-8'));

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
