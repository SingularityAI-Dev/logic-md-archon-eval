#!/usr/bin/env bun
/**
 * Harness — drive 60 trials of the comparative review experiment.
 *   3 fixtures × 2 cases × 10 runs = 60.
 *
 * For each trial:
 *   - Spawn `bun run cli workflow run experiment-case-{a,b} <fixture-path>` in the archon checkout
 *   - Capture stdout, parse the structured JSON verdict from the last line that looks like one
 *   - Capture the workflow run-id, copy the workflow log JSONL into results/<...>-trace.jsonl
 *   - Compute a normalized verdict_hash and full_output_hash
 *   - Write results/<fixture>/<case>/run-NN.json
 *
 * Run with:  bun run harness/run.ts
 * Optional:
 *   RUNS=2     # override runs per fixture/case (default 10)
 *   FIXTURES="auth-sql-injection"   # comma-separated; default = all 3
 *   CASES="A,B"                     # default = both
 */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile, copyFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const WORKSPACE = resolve(import.meta.dirname, '..');
const ARCHON_DIR = join(WORKSPACE, 'archon');
const FIXTURES_DIR = join(WORKSPACE, 'fixtures');
const RESULTS_DIR = join(WORKSPACE, 'results');
const ARCHON_LOGS_DIR = join(
  process.env.HOME ?? '',
  '.archon/workspaces/coleam00/Archon/logs',
);

const ALL_FIXTURES = ['auth-sql-injection', 'feature-weak-tests', 'clean-refactor'] as const;
const ALL_CASES = ['A', 'B'] as const;

const RUNS = Number(process.env.RUNS ?? 10);
const FIXTURES = (process.env.FIXTURES?.split(',').map(s => s.trim()).filter(Boolean) ??
  [...ALL_FIXTURES]) as readonly string[];
const CASES = (process.env.CASES?.split(',').map(s => s.trim().toUpperCase()).filter(Boolean) ??
  [...ALL_CASES]) as readonly string[];

interface VerdictResult {
  verdict: 'APPROVE' | 'REQUEST_CHANGES' | 'NEEDS_DISCUSSION' | string;
  severity_counts: { critical: number; high: number; medium: number; low: number };
  summary: string;
}

function normalizedHash(r: VerdictResult): string {
  const norm = {
    verdict: r.verdict,
    critical: r.severity_counts.critical,
    high: r.severity_counts.high,
  };
  return createHash('sha256').update(JSON.stringify(norm)).digest('hex').slice(0, 16);
}

function fullHash(r: VerdictResult): string {
  // strip whitespace from summary so trivial variation doesn't dominate
  const norm = {
    verdict: r.verdict,
    severity_counts: r.severity_counts,
    summary: (r.summary ?? '').trim(),
  };
  return createHash('sha256').update(JSON.stringify(norm)).digest('hex').slice(0, 16);
}

function parseVerdict(stdout: string): VerdictResult | null {
  // Grab the last line that parses as a JSON object with a verdict field.
  const lines = stdout.split('\n').reverse();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === 'object' && typeof obj.verdict === 'string' && obj.severity_counts) {
        return obj as VerdictResult;
      }
    } catch {
      /* skip */
    }
  }
  return null;
}

async function findLatestRunId(beforeMs: number): Promise<string | null> {
  // Latest *.jsonl in ARCHON_LOGS_DIR with mtime >= beforeMs.
  if (!existsSync(ARCHON_LOGS_DIR)) return null;
  const files = await readdir(ARCHON_LOGS_DIR);
  const jsonl = files.filter(f => f.endsWith('.jsonl'));
  let bestId: string | null = null;
  let bestMtime = beforeMs;
  for (const f of jsonl) {
    const p = join(ARCHON_LOGS_DIR, f);
    const s = await stat(p);
    if (s.mtimeMs >= bestMtime) {
      bestMtime = s.mtimeMs;
      bestId = f.replace(/\.jsonl$/, '');
    }
  }
  return bestId;
}

interface RunOutcome {
  ok: boolean;
  result?: VerdictResult;
  stderr?: string;
  duration_ms: number;
  raw_stdout?: string;
  run_id?: string | null;
}

function runArchon(workflow: string, fixturePath: string): Promise<RunOutcome> {
  return new Promise(resolveOuter => {
    const args = [
      'run',
      'cli',
      'workflow',
      'run',
      workflow,
      fixturePath,
      '--no-worktree',
      '--json',
      '--quiet',
    ];
    const env = {
      ...process.env,
      PATH: `${process.env.HOME}/.bun/bin:${process.env.PATH}`,
      CLAUDE_USE_GLOBAL_AUTH: 'true',
      ARCHON_SUPPRESS_NESTED_CLAUDE_WARNING: '1',
    };
    const startMs = Date.now();
    let stdout = '';
    let stderr = '';
    const child = spawn('bun', args, { cwd: ARCHON_DIR, env });
    child.stdout.on('data', d => (stdout += d.toString()));
    child.stderr.on('data', d => (stderr += d.toString()));
    child.on('close', async code => {
      const duration_ms = Date.now() - startMs;
      const result = parseVerdict(stdout);
      const run_id = await findLatestRunId(startMs).catch(() => null);
      if (code === 0 && result) {
        resolveOuter({ ok: true, result, duration_ms, raw_stdout: stdout, run_id });
      } else {
        resolveOuter({ ok: false, stderr: stderr.slice(-2000), duration_ms, raw_stdout: stdout, run_id });
      }
    });
    child.on('error', err => {
      resolveOuter({ ok: false, stderr: String(err), duration_ms: Date.now() - startMs });
    });
  });
}

async function copyTrace(runId: string | null | undefined, dest: string): Promise<boolean> {
  if (!runId) return false;
  const src = join(ARCHON_LOGS_DIR, `${runId}.jsonl`);
  if (!existsSync(src)) return false;
  await copyFile(src, dest);
  return true;
}

async function main() {
  console.log(`harness: workspace=${WORKSPACE}`);
  console.log(`harness: fixtures=${FIXTURES.join(',')} cases=${CASES.join(',')} runs=${RUNS}`);
  let total = 0;
  let okCount = 0;
  let failCount = 0;
  const startedAt = Date.now();

  for (const fixture of FIXTURES) {
    const fixturePath = join(FIXTURES_DIR, fixture, 'diff.patch');
    if (!existsSync(fixturePath)) {
      console.error(`harness: missing fixture ${fixturePath} — skipping`);
      continue;
    }
    for (const caseLetter of CASES) {
      const workflow = caseLetter === 'A' ? 'experiment-case-a' : 'experiment-case-b';
      const outDir = join(RESULTS_DIR, fixture, `case-${caseLetter}`);
      await mkdir(outDir, { recursive: true });

      for (let i = 1; i <= RUNS; i++) {
        total++;
        const runIdStr = String(i).padStart(2, '0');
        const label = `${fixture}/case-${caseLetter}/run-${runIdStr}`;
        // Skip if this run already has a successful result file.
        if (existsSync(join(outDir, `run-${runIdStr}.json`))) {
          process.stdout.write(`[${total}] ${label} … (already done, skipping)\n`);
          okCount++;
          continue;
        }
        process.stdout.write(`[${total}] ${label} … `);

        let attempt = 0;
        let outcome: RunOutcome = { ok: false, duration_ms: 0 };
        while (attempt < 2) {
          attempt++;
          outcome = await runArchon(workflow, fixturePath);
          if (outcome.ok) break;
          if (attempt < 2) process.stdout.write(`(retry) `);
        }

        if (outcome.ok && outcome.result) {
          okCount++;
          const verdict_hash = normalizedHash(outcome.result);
          const full_hash = fullHash(outcome.result);
          const traceFile = join(outDir, `run-${runIdStr}-trace.jsonl`);
          const traceCopied = await copyTrace(outcome.run_id, traceFile).catch(() => false);
          const record = {
            run_id: `${fixture}_case-${caseLetter}_run-${runIdStr}`,
            fixture,
            case: caseLetter,
            run_index: i,
            archon_run_id: outcome.run_id,
            timestamp_iso: new Date().toISOString(),
            verdict: outcome.result.verdict,
            severity_counts: outcome.result.severity_counts,
            summary: outcome.result.summary,
            verdict_hash,
            full_hash,
            duration_ms: outcome.duration_ms,
            attempts: attempt,
            trace_file: traceCopied ? `run-${runIdStr}-trace.jsonl` : null,
          };
          await writeFile(join(outDir, `run-${runIdStr}.json`), JSON.stringify(record, null, 2));
          console.log(
            `${outcome.result.verdict} crit=${outcome.result.severity_counts.critical} high=${outcome.result.severity_counts.high}  hash=${verdict_hash}  ${outcome.duration_ms}ms`,
          );
        } else {
          failCount++;
          await writeFile(
            join(outDir, `run-${runIdStr}.error.json`),
            JSON.stringify(
              {
                run_id: `${fixture}_case-${caseLetter}_run-${runIdStr}`,
                fixture,
                case: caseLetter,
                run_index: i,
                timestamp_iso: new Date().toISOString(),
                duration_ms: outcome.duration_ms,
                stderr_tail: outcome.stderr,
                stdout_tail: outcome.raw_stdout?.slice(-2000),
              },
              null,
              2,
            ),
          );
          console.log(`FAILED  ${outcome.duration_ms}ms`);
        }
      }
    }
  }

  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`\nharness: done. total=${total} ok=${okCount} failed=${failCount} elapsed=${elapsed}s`);
}

main().catch(err => {
  console.error('harness fatal:', err);
  process.exit(1);
});
