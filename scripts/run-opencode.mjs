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
    if ((a === '-m' || a === '--model') && argv[i + 1]) {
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

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const ladder = buildLadder(opts.model, opts.noFallback);

  if (opts.dryRun) {
    console.log(
      JSON.stringify({
        ok: true,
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
    console.error('Usage: run-opencode.mjs [--title "..."] [--stall-sec 90] "<prompt>"');
    process.exit(2);
  }

  const bin = findOpenCodeBin();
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
