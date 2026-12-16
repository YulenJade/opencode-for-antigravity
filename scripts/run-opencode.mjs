#!/usr/bin/env node
/**
 * Smart OpenCode runner with stall detection & automatic strategy escalation.
 * Reads ~/.gemini/config/plugins/opencode/.state.json for the live model ladder,
 * kills stalled/rate-limited runs after --stall-sec (default 90s), and retries
 * with the next model in the ladder.
 */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, '..');
const STATE_PATH = join(PLUGIN_ROOT, '.state.json');
const CHEAPAI_ENV_PATH = join(PLUGIN_ROOT, 'cheapai', '.env');
const CHEAPAI_SETTINGS_PATH = join(PLUGIN_ROOT, 'cheapai', 'settings.json');
const AGY_AGENT_PATH = join(homedir(), '.config', 'opencode', 'agents', 'agy-worker.md');
const AGY_CONFIG_PATH = join(homedir(), '.config', 'opencode', 'opencode.agy.json');

const STRATEGY_LADDERS = {
  'deepseek-free': [
    'opencode/deepseek-v4.1-flash-free',
    'opencode/mimo-v2.6-flash-free',
    'opencode-go/deepseek-v4.1-flash',
  ],
  'deepseek-go': [
    'opencode-go/deepseek-v4.1-flash',
    'opencode-go/glm-5.3-flash',
    'opencode/deepseek-v4.1-flash-free',
  ],
  'deepseek-pro': ['opencode-go/deepseek-v4-pro'],
};

function findCliBin(name, extra = []) {
  const home = homedir();
  const isWin = platform() === 'win32';
  const ext = isWin ? '.exe' : '';
  const localAppData = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local');
  const candidates = [
    ...extra,
    ...(isWin
      ? [
          join(home, `.${name}`, 'bin', `${name}${ext}`),
          join(localAppData, 'Programs', name, `${name}${ext}`),
          join(localAppData, name, `${name}${ext}`),
          join(home, 'scoop', 'shims', `${name}${ext}`),
          join(home, 'AppData', 'Roaming', 'npm', `${name}.cmd`),
        ]
      : [
          `/opt/homebrew/bin/${name}`,
          `/usr/local/bin/${name}`,
          join(home, `.${name}`, 'bin', name),
          join(home, '.local', 'bin', name),
          join(home, '.npm-global', 'bin', name),
        ]),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return '';
}

function findOpenCodeBin() {
  return findCliBin('opencode') || 'opencode';
}

function readCheapAiEnv() {
  const out = { baseUrl: 'https://cheapai.info/v1', apiKey: '', cnApiKey: '', apiFormat: 'openai' };
  if (!existsSync(CHEAPAI_ENV_PATH)) return out;
  try {
    for (const line of readFileSync(CHEAPAI_ENV_PATH, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq <= 0) continue;
      const k = t.slice(0, eq).trim();
      let v = t.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (k === 'CHEAPAI_BASE_URL' && v) out.baseUrl = v.replace(/\/+$/, '');
      if (k === 'CHEAPAI_API_KEY') out.apiKey = v;
      if (k === 'CHEAPAI_CN_API_KEY') out.cnApiKey = v;
      if (k === 'CHEAPAI_API_FORMAT' && v) out.apiFormat = v === 'anthropic' ? 'anthropic' : 'openai';
    }
  } catch {}
  return out;
}

function readCheapAiSettings() {
  try {
    if (existsSync(CHEAPAI_SETTINGS_PATH)) return JSON.parse(readFileSync(CHEAPAI_SETTINGS_PATH, 'utf8'));
  } catch {}
  return {};
}

function detectBackends() {
  const opencode = findCliBin('opencode');
  const claude = findCliBin('claude');
  const codex = findCliBin('codex');
  const env = readCheapAiEnv();
  return {
    opencode: opencode || null,
    claude: claude || null,
    codex: codex || null,
    api: Boolean(env.apiKey || env.cnApiKey),
  };
}

function resolveBackend(requested, detected) {
  const req = ['auto', 'opencode', 'claude', 'codex', 'api'].includes(requested) ? requested : 'auto';
  if (req !== 'auto') return req;
  if (detected.opencode) return 'opencode';
  if (detected.claude) return 'claude';
  if (detected.codex) return 'codex';
  return 'api';
}

function findOpenCodeDbFiles() {
  const home = homedir();
  const xdg = process.env.XDG_DATA_HOME;
  const localAppData = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local');
  const candidates = [
    xdg ? join(xdg, 'opencode', 'opencode.db') : null,
    join(home, '.local', 'share', 'opencode', 'opencode.db'),
    join(home, 'Library', 'Application Support', 'opencode', 'opencode.db'),
    join(localAppData, 'opencode', 'opencode.db'),
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return [p, `${p}-wal`];
  }
  return [];
}

const DB_FILES = findOpenCodeDbFiles();

function latestDbActivityTs() {
  let maxTs = 0;
  for (const f of DB_FILES) {
    try {
      const st = statSync(f);
      if (st.mtimeMs > maxTs) maxTs = st.mtimeMs;
    } catch {
      // ignore missing wal
    }
  }
  return maxTs;
}

function readState() {
  try {
    if (existsSync(STATE_PATH)) {
      return JSON.parse(readFileSync(STATE_PATH, 'utf-8'));
    }
  } catch {
    // ignore invalid state
  }
  return { strategy: 'deepseek-free', customModel: '' };
}

function buildLadder(explicitModel, noFallback) {
  const st = readState();
  const base = STRATEGY_LADDERS[st?.strategy] || STRATEGY_LADDERS['deepseek-free'];
  const list = [];
  if (explicitModel) list.push(explicitModel);
  if (st?.customModel && typeof st.customModel === 'string' && st.customModel.trim()) {
    list.push(st.customModel.trim());
  }
  if (!noFallback) {
    list.push(...base);
  }
  // Deduplicate while preserving order
  return [...new Set(list.filter(Boolean))];
}

function parseArgs(argv) {
  const opts = {
    backend: '',
    model: '',
    title: '',
    worktree: '',
    worktreeSet: false,
    agent: existsSync(AGY_AGENT_PATH) ? 'agy-worker' : '',
    session: '',
    raw: false,
    archived: false,
    stallSec: 150,
    maxSec: 600,
    noFallback: false,
    noGuardrail: false,
    fast: false,
    dryRun: false,
    prompt: '',
  };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if ((a === '-b' || a === '--backend') && argv[i + 1]) {
      opts.backend = argv[++i].trim().toLowerCase();
    } else if ((a === '-m' || a === '--model') && argv[i + 1]) {
      opts.model = argv[++i];
    } else if (a === '--title' && argv[i + 1]) {
      opts.title = argv[++i];
    } else if (a === '-w' || a === '--worktree') {
      opts.worktreeSet = true;
      if (argv[i + 1] && !argv[i + 1].startsWith('-')) {
        opts.worktree = argv[++i];
      }
    } else if (a === '--agent' && argv[i + 1]) {
      const v = argv[++i];
      opts.agent = v === 'none' ? '' : v;
    } else if ((a === '-s' || a === '--session') && argv[i + 1]) {
      opts.session = argv[++i];
    } else if (a === '--raw') {
      opts.raw = true;
    } else if (a === '--archived') {
      opts.archived = true;
    } else if (a === '--stall-sec' && argv[i + 1]) {
      opts.stallSec = Math.max(15, parseInt(argv[++i], 10) || 150);
    } else if (a === '--max-sec' && argv[i + 1]) {
      opts.maxSec = Math.max(30, parseInt(argv[++i], 10) || 600);
    } else if (a === '--no-fallback') {
      opts.noFallback = true;
    } else if (a === '--no-guardrail') {
      opts.noGuardrail = true;
    } else if (a === '--fast') {
      opts.fast = true;
    } else if (a === '--dry-run') {
      opts.dryRun = true;
    } else {
      rest.push(a);
    }
  }
  opts.prompt = rest.join(' ').trim();
  return opts;
}

const RATE_LIMIT_RE =
  /(rate\s*limit|too\s*many\s*requests|\b429\b|quota\s*exceeded|overloaded|model\s*not\s*found|temporarily\s*unavailable)/i;

const GUARDRAIL_SUFFIX = [
  '',
  '[Execution Guardrails]',
  '- Stay strictly scoped to the requested files/ranges. Do NOT scan unrelated directories, ~/.gemini/brain/, or full SKILL.md/references/ docs unless explicitly named above.',
  '- Do NOT read images (.png/.jpg/.webp), binaries, or huge raw logs; rely on the text summary provided.',
  '- Never run interactive or unbounded blocking commands. Retry the same failing fix at most 2 times; if still blocked, stop and report the exact blocker concisely.',
].join('\n');

const FAST_SUFFIX =
  '\n- [Fast Mode] Skip broad exploration and lengthy reasoning; apply the pinpoint edit directly, run the minimal check, and finish.';

function buildPrompt(opts) {
  if (opts.noGuardrail) return opts.prompt;
  return `${opts.prompt}${GUARDRAIL_SUFFIX}${opts.fast ? FAST_SUFFIX : ''}`;
}

function runAttempt(bin, model, opts) {
  return new Promise((resolveAttempt) => {
    const args = ['run', '--auto', '-m', model];
    if (opts.agent) args.push('--agent', opts.agent);
    if (opts.title) args.push('--title', opts.title);
    if (opts.session) args.push('--session', opts.session);
    if (opts.worktreeSet || opts.worktree) {
      if (opts.worktree) args.push('--worktree', opts.worktree);
      else args.push('--worktree');
    }
    if (opts.archived) args.push('--archived');
    const jsonMode = !opts.raw;
    if (jsonMode) args.push('--format', 'json');
    args.push(buildPrompt(opts));

    const childEnv = { ...process.env };
    if (existsSync(AGY_CONFIG_PATH) && !childEnv.OPENCODE_CONFIG) {
      childEnv.OPENCODE_CONFIG = AGY_CONFIG_PATH;
    }

    const child = spawn(bin, args, {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: childEnv,
    });

    const logLine = (s) => process.stderr.write(`${s}\n`);

    const startTs = Date.now();
    let lastActivityTs = startTs;
    let outBuf = '';
    let errBuf = '';
    let jsonBuf = '';
    let textOut = '';
    let sessionId = '';
    let tokens = { input: 0, output: 0, cache: 0 };
    let lastToolKey = '';
    let toolRepeat = 0;
    let killedReason = '';

    const terminate = () => {
      try {
        child.kill('SIGTERM');
      } catch {}
      setTimeout(() => {
        try {
          if (!child.killed) child.kill('SIGKILL');
        } catch {}
      }, 2000).unref();
    };

    const handleJsonLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let evt;
      try {
        evt = JSON.parse(trimmed);
      } catch {
        // Non-JSON error/output line: capture for retry/fallback detection
        errBuf += `${trimmed}\n`;
        outBuf += `${trimmed}\n`;
        if (!killedReason && RATE_LIMIT_RE.test(trimmed)) {
          killedReason = 'rate_limit_or_provider_error';
          terminate();
        }
        return;
      }
      const sid = evt.sessionID || evt.session_id || evt.session?.id;
      if (sid && !sessionId) {
        sessionId = sid;
        logLine(`[opencode-watchdog] session: ${sessionId}`);
      }
      const type = evt.type;
      const part = evt.part || evt;
      if (type === 'tool_use') {
        const tool = part.tool || part.name || 'unknown';
        logLine(`[tool] ${tool}`);
        lastActivityTs = Date.now();
        const input = part.input ?? part.state?.input ?? part.args ?? null;
        const key = `${tool}:${JSON.stringify(input)}`;
        if (key === lastToolKey) toolRepeat++;
        else {
          lastToolKey = key;
          toolRepeat = 1;
        }
        if (!killedReason && toolRepeat >= 4) {
          killedReason = 'tool_loop_detected';
          terminate();
        }
      } else if (type === 'text') {
        const t = part.text ?? evt.text ?? '';
        if (t) textOut += t;
      } else if (type === 'step_finish') {
        const tk = part.tokens || evt.tokens || {};
        tokens.input += tk.input || 0;
        tokens.output += tk.output || 0;
        tokens.cache += tk.cache?.read || tk.cache_read || 0;
      } else if (type === 'error') {
        const errText =
          part.error?.data?.message ||
          part.error?.message ||
          part.message ||
          evt.error?.message ||
          (typeof evt.error === 'string' ? evt.error : '') ||
          JSON.stringify(part);
        errBuf += `[error] ${errText}\n`;
        if (!killedReason && RATE_LIMIT_RE.test(errText)) {
          killedReason = 'rate_limit_or_provider_error';
          terminate();
        }
      }
    };

    const onChunk = (chunk, isErr) => {
      const s = chunk.toString('utf-8');
      lastActivityTs = Date.now();
      if (isErr) {
        errBuf += s;
        if (!killedReason && RATE_LIMIT_RE.test(s)) {
          killedReason = 'rate_limit_or_provider_error';
          terminate();
        }
        return;
      }
      if (jsonMode) {
        jsonBuf += s;
        let idx;
        while ((idx = jsonBuf.indexOf('\n')) !== -1) {
          const line = jsonBuf.slice(0, idx);
          jsonBuf = jsonBuf.slice(idx + 1);
          handleJsonLine(line);
        }
      } else {
        outBuf += s;
        if (!killedReason && RATE_LIMIT_RE.test(s)) {
          killedReason = 'rate_limit_or_provider_error';
          terminate();
        }
      }
    };

    child.stdout.on('data', (c) => onChunk(c, false));
    child.stderr.on('data', (c) => onChunk(c, true));

    const timer = setInterval(() => {
      const now = Date.now();
      const dbTs = latestDbActivityTs();
      if (dbTs > lastActivityTs) {
        lastActivityTs = dbTs;
      }
      if (!killedReason && now - lastActivityTs >= opts.stallSec * 1000) {
        killedReason = `stalled_${opts.stallSec}s`;
        terminate();
      } else if (!killedReason && now - startTs >= opts.maxSec * 1000) {
        killedReason = `timeout_${opts.maxSec}s`;
        terminate();
      }
    }, 3000);
    timer.unref();

    child.on('error', (err) => {
      clearInterval(timer);
      resolveAttempt({ ok: false, code: 1, reason: err.message, stdout: outBuf, stderr: errBuf });
    });

    child.on('close', (code) => {
      clearInterval(timer);
      if (jsonMode && jsonBuf.trim()) handleJsonLine(jsonBuf);
      const ok = !killedReason && code === 0;
      if (jsonMode && code === 0 && !killedReason) {
        logLine(
          `[opencode-watchdog] session=${sessionId || opts.session || 'unknown'} tokens(in=${tokens.input}, out=${tokens.output}, cache=${tokens.cache})`
        );
      }
      resolveAttempt({
        ok,
        code: code ?? 1,
        reason: killedReason || (code === 0 ? 'ok' : `exit_${code}`),
        stdout: jsonMode ? textOut : outBuf,
        stderr: errBuf,
      });
    });
  });
}

function buildChildEnvWithRelay(backend, state) {
  const childEnv = { ...process.env };
  if (backend === 'opencode' && existsSync(AGY_CONFIG_PATH) && !childEnv.OPENCODE_CONFIG) {
    childEnv.OPENCODE_CONFIG = AGY_CONFIG_PATH;
  }
  if (state?.relayInjectCli) {
    const env = readCheapAiEnv();
    const key = env.apiKey || env.cnApiKey;
    if (key) {
      if (backend === 'claude') {
        childEnv.ANTHROPIC_BASE_URL = env.baseUrl.replace(/\/v1$/i, '');
        childEnv.ANTHROPIC_AUTH_TOKEN = key;
        childEnv.ANTHROPIC_API_KEY = key;
      } else if (backend === 'codex') {
        childEnv.OPENAI_BASE_URL = env.baseUrl;
        childEnv.OPENAI_API_KEY = key;
      }
    }
  }
  return childEnv;
}

function runGenericCliAttempt(backend, bin, model, opts, state) {
  return new Promise((resolveAttempt) => {
    const prompt = buildPrompt(opts);
    const jsonMode = !opts.raw;
    let args = [];
    if (backend === 'claude') {
      args = ['-p'];
      if (jsonMode) args.push('--output-format', 'stream-json', '--verbose');
      args.push('--permission-mode', 'bypassPermissions');
      if (model && !model.includes('/')) args.push('--model', model);
      if (opts.session) args.push('--resume', opts.session);
      args.push(prompt);
    } else if (backend === 'codex') {
      args = ['exec', '--full-auto'];
      if (jsonMode) args.push('--json');
      if (model && !model.includes('/')) args.push('--model', model);
      args.push(prompt);
    }

    const child = spawn(bin, args, {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: buildChildEnvWithRelay(backend, state),
    });

    const logLine = (s) => process.stderr.write(`${s}\n`);
    const startTs = Date.now();
    let lastActivityTs = startTs;
    let outBuf = '';
    let errBuf = '';
    let jsonBuf = '';
    let textOut = '';
    let sessionId = '';
    let killedReason = '';

    const terminate = () => {
      try { child.kill('SIGTERM'); } catch {}
      setTimeout(() => { try { if (!child.killed) child.kill('SIGKILL'); } catch {} }, 2000).unref();
    };

    const handleJsonLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let evt;
      try {
        evt = JSON.parse(trimmed);
      } catch {
        outBuf += `${trimmed}\n`;
        return;
      }
      const sid = evt.session_id || evt.sessionID || evt.thread_id;
      if (sid && !sessionId) {
        sessionId = sid;
        logLine(`[${backend}-watchdog] session: ${sessionId}`);
      }
      if (evt.type === 'assistant' && Array.isArray(evt.message?.content)) {
        for (const blk of evt.message.content) {
          if (blk?.type === 'text' && blk.text) textOut += blk.text;
          if (blk?.type === 'tool_use' && blk.name) logLine(`[tool] ${blk.name}`);
        }
      } else if (evt.type === 'result' && typeof evt.result === 'string' && !textOut) {
        textOut = evt.result;
      } else if (evt.type === 'item.completed' && evt.item?.text) {
        textOut += evt.item.text;
      } else if (typeof evt.text === 'string' && !textOut) {
        textOut += evt.text;
      } else if (evt.type === 'error' || evt.is_error) {
        const msg = evt.error?.message || evt.result || evt.message || JSON.stringify(evt);
        errBuf += `[error] ${msg}\n`;
        if (!killedReason && RATE_LIMIT_RE.test(msg)) {
          killedReason = 'rate_limit_or_provider_error';
          terminate();
        }
      }
    };

    child.stdout.on('data', (c) => {
      const s = c.toString('utf-8');
      lastActivityTs = Date.now();
      if (jsonMode) {
        jsonBuf += s;
        let idx;
        while ((idx = jsonBuf.indexOf('\n')) !== -1) {
          handleJsonLine(jsonBuf.slice(0, idx));
          jsonBuf = jsonBuf.slice(idx + 1);
        }
      } else {
        outBuf += s;
      }
    });
    child.stderr.on('data', (c) => {
      const s = c.toString('utf-8');
      lastActivityTs = Date.now();
      errBuf += s;
      if (!killedReason && RATE_LIMIT_RE.test(s)) {
        killedReason = 'rate_limit_or_provider_error';
        terminate();
      }
    });

    const timer = setInterval(() => {
      const now = Date.now();
      if (!killedReason && now - lastActivityTs >= opts.stallSec * 1000) {
        killedReason = `stalled_${opts.stallSec}s`;
        terminate();
      } else if (!killedReason && now - startTs >= opts.maxSec * 1000) {
        killedReason = `timeout_${opts.maxSec}s`;
        terminate();
      }
    }, 3000);
    timer.unref();

    child.on('error', (err) => {
      clearInterval(timer);
      resolveAttempt({ ok: false, code: 1, reason: err.message, stdout: outBuf, stderr: errBuf });
    });

    child.on('close', (code) => {
      clearInterval(timer);
      if (jsonMode && jsonBuf.trim()) handleJsonLine(jsonBuf);
      resolveAttempt({
        ok: !killedReason && code === 0,
        code: code ?? 1,
        reason: killedReason || (code === 0 ? 'ok' : `exit_${code}`),
        stdout: jsonMode ? (textOut || outBuf) : outBuf,
        stderr: errBuf,
      });
    });
  });
}

async function runApiAttempt(explicitModel, opts) {
  const env = readCheapAiEnv();
  const settings = readCheapAiSettings();
  const model = (explicitModel && !explicitModel.includes('/'))
    ? explicitModel
    : (settings.preferredModel && settings.preferredModel !== 'auto' ? settings.preferredModel : 'deepseek-v4.1-flash');
  const isCn = /^(deepseek-|glm-|mimo-|minimax-|qwen)/i.test(model);
  const apiKey = (isCn && env.cnApiKey) ? env.cnApiKey : (env.apiKey || env.cnApiKey);
  if (!apiKey) {
    return { ok: false, code: 1, reason: 'missing_api_key', stdout: '', stderr: '未配置第三方 API Key\n' };
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), opts.maxSec * 1000);
  try {
    const prompt = buildPrompt(opts);
    const isAnthropic = env.apiFormat === 'anthropic';
    const url = isAnthropic ? `${env.baseUrl}/messages` : `${env.baseUrl}/chat/completions`;
    const headers = isAnthropic
      ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' }
      : { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
    const body = isAnthropic
      ? { model, max_tokens: 4096, messages: [{ role: 'user', content: prompt }] }
      : { model, messages: [{ role: 'user', content: prompt }] };
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ac.signal });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, code: 1, reason: `http_${res.status}`, stdout: '', stderr: `${data?.error?.message || res.statusText}\n` };
    }
    const text = isAnthropic
      ? (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('')
      : (data?.choices?.[0]?.message?.content || '');
    return { ok: true, code: 0, reason: 'ok', stdout: text.endsWith('\n') ? text : `${text}\n`, stderr: '' };
  } catch (err) {
    return { ok: false, code: 1, reason: err?.message || 'api_error', stdout: '', stderr: `${err?.message || err}\n` };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const state = readState();
  const detectedBackends = detectBackends();
  const requestedBackend = opts.backend || state.backend || 'auto';
  const backend = resolveBackend(requestedBackend, detectedBackends);
  const ladder = buildLadder(opts.model, opts.noFallback);

  if (opts.dryRun) {
    console.log(
      JSON.stringify({
        ok: true,
        backend: requestedBackend,
        resolvedBackend: backend,
        detectedBackends,
        relayInjectCli: Boolean(state.relayInjectCli),
        ladder,
        agent: opts.agent,
        session: opts.session,
        worktree: opts.worktree,
        raw: opts.raw,
        agyConfigDetected: existsSync(AGY_CONFIG_PATH),
        stallSec: opts.stallSec,
        maxSec: opts.maxSec,
        guardrail: !opts.noGuardrail,
        fast: opts.fast,
      })
    );
    return;
  }

  if (!opts.prompt) {
    console.error('Usage: run-opencode.mjs [--backend auto|opencode|claude|codex|api] [--title "..."] [--stall-sec 150] "<prompt>"');
    process.exit(2);
  }

  if (backend === 'api') {
    const res = await runApiAttempt(opts.model, opts);
    if (res.stdout) process.stdout.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
    console.error(`[api-watchdog] Completed via direct Third-Party API (${res.reason}).`);
    process.exit(res.ok ? 0 : (res.code || 1));
  }

  if (backend === 'claude' || backend === 'codex') {
    const bin = detectedBackends[backend] || backend;
    const res = await runGenericCliAttempt(backend, bin, opts.model, opts, state);
    if (res.stdout) process.stdout.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
    console.error(`[${backend}-watchdog] Completed (${res.reason}).`);
    process.exit(res.ok ? 0 : (res.code || 1));
  }

  const bin = detectedBackends.opencode || findOpenCodeBin();
  for (let i = 0; i < ladder.length; i++) {
    const model = ladder[i];
    if (i > 0) {
      console.error(`[opencode-watchdog] Escalating to fallback model (${i + 1}/${ladder.length}): ${model}`);
    }
    const res = await runAttempt(bin, model, opts);
    if (res.ok) {
      if (res.stdout) process.stdout.write(res.stdout);
      if (res.stderr) process.stderr.write(res.stderr);
      console.error(`[opencode-watchdog] Completed with model: ${model}`);
      process.exit(0);
    }
    console.error(`[opencode-watchdog] Model ${model} failed (${res.reason}).`);
    if (i === ladder.length - 1) {
      if (res.stdout) process.stdout.write(res.stdout);
      if (res.stderr) process.stderr.write(res.stderr);
      process.exit(res.code || 1);
    }
  }
}

main();
