#!/usr/bin/env bun
/**
 * Analyzer — read results/<fixture>/case-{A,B}/run-NN.json files and produce
 * an aggregate JSON + a markdown summary table for REPORT.md.
 *
 * Outputs:
 *   results/SUMMARY.json   (machine-readable aggregate)
 *   results/SUMMARY.md     (markdown table for REPORT.md)
 *
 * Run with:  bun run harness/analyze.ts
 */

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const WORKSPACE = resolve(import.meta.dirname, '..');
const RESULTS_DIR = join(WORKSPACE, 'results');

const FIXTURES = ['auth-sql-injection', 'feature-weak-tests', 'clean-refactor'];
const CASES = ['A', 'B'];

interface RunRec {
  run_id: string;
  fixture: string;
  case: string;
  run_index: number;
  archon_run_id?: string;
  verdict: string;
  severity_counts: { critical: number; high: number; medium: number; low: number };
  summary: string;
  verdict_hash: string;
  full_hash: string;
  duration_ms: number;
  attempts?: number;
  trace_file?: string | null;
}

interface CaseSummary {
  fixture: string;
  case: string;
  total_runs: number;
  ok_runs: number;
  failed_runs: number;
  verdict_distribution: Record<string, number>;
  modal_verdict: string;
  modal_verdict_count: number;
  verdict_agreement_rate: number; // modal_verdict_count / ok_runs
  hash_distribution: Record<string, number>;
  modal_hash: string;
  modal_hash_count: number;
  hash_agreement_rate: number; // modal_hash_count / ok_runs
  full_hash_unique_count: number;
  avg_duration_ms: number;
  median_duration_ms: number;
  avg_critical: number;
  avg_high: number;
  avg_medium: number;
  avg_low: number;
}

function modeOf(arr: string[]): { value: string; count: number } {
  const counts: Record<string, number> = {};
  for (const x of arr) counts[x] = (counts[x] ?? 0) + 1;
  let best = '';
  let bestN = 0;
  for (const [k, v] of Object.entries(counts)) {
    if (v > bestN) {
      bestN = v;
      best = k;
    }
  }
  return { value: best, count: bestN };
}

function median(nums: number[]): number {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function avg(nums: number[]): number {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
}

async function summarizeCase(fixture: string, caseLetter: string): Promise<CaseSummary> {
  const dir = join(RESULTS_DIR, fixture, `case-${caseLetter}`);
  const summary: CaseSummary = {
    fixture,
    case: caseLetter,
    total_runs: 0,
    ok_runs: 0,
    failed_runs: 0,
    verdict_distribution: {},
    modal_verdict: '',
    modal_verdict_count: 0,
    verdict_agreement_rate: 0,
    hash_distribution: {},
    modal_hash: '',
    modal_hash_count: 0,
    hash_agreement_rate: 0,
    full_hash_unique_count: 0,
    avg_duration_ms: 0,
    median_duration_ms: 0,
    avg_critical: 0,
    avg_high: 0,
    avg_medium: 0,
    avg_low: 0,
  };
  if (!existsSync(dir)) return summary;
  const files = await readdir(dir);
  const recs: RunRec[] = [];
  for (const f of files) {
    if (!f.endsWith('.json') || f.endsWith('-trace.jsonl')) continue;
    if (f.endsWith('.error.json')) {
      summary.failed_runs++;
      summary.total_runs++;
      continue;
    }
    const txt = await readFile(join(dir, f), 'utf8');
    try {
      const rec = JSON.parse(txt) as RunRec;
      recs.push(rec);
      summary.total_runs++;
    } catch {
      /* skip */
    }
  }
  summary.ok_runs = recs.length;

  const verdicts = recs.map(r => r.verdict);
  const hashes = recs.map(r => r.verdict_hash);
  const fullHashes = recs.map(r => r.full_hash);
  const durations = recs.map(r => r.duration_ms);

  for (const v of verdicts) summary.verdict_distribution[v] = (summary.verdict_distribution[v] ?? 0) + 1;
  for (const h of hashes) summary.hash_distribution[h] = (summary.hash_distribution[h] ?? 0) + 1;

  const mv = modeOf(verdicts);
  summary.modal_verdict = mv.value;
  summary.modal_verdict_count = mv.count;
  summary.verdict_agreement_rate = recs.length ? mv.count / recs.length : 0;

  const mh = modeOf(hashes);
  summary.modal_hash = mh.value;
  summary.modal_hash_count = mh.count;
  summary.hash_agreement_rate = recs.length ? mh.count / recs.length : 0;

  summary.full_hash_unique_count = new Set(fullHashes).size;
  summary.avg_duration_ms = avg(durations);
  summary.median_duration_ms = median(durations);

  summary.avg_critical = avg(recs.map(r => r.severity_counts.critical));
  summary.avg_high = avg(recs.map(r => r.severity_counts.high));
  summary.avg_medium = avg(recs.map(r => r.severity_counts.medium));
  summary.avg_low = avg(recs.map(r => r.severity_counts.low));

  return summary;
}

function pct(n: number): string {
  return `${(n * 100).toFixed(0)}%`;
}

function fmtDist(d: Record<string, number>): string {
  const entries = Object.entries(d).sort((a, b) => b[1] - a[1]);
  return entries.map(([k, v]) => `${k}:${v}`).join(' / ');
}

async function main() {
  const summaries: CaseSummary[] = [];
  for (const fixture of FIXTURES) {
    for (const caseLetter of CASES) {
      summaries.push(await summarizeCase(fixture, caseLetter));
    }
  }

  await writeFile(join(RESULTS_DIR, 'SUMMARY.json'), JSON.stringify(summaries, null, 2));

  // Build markdown
  const lines: string[] = [];
  lines.push('# Experiment Summary\n');
  lines.push(`Total runs across all (fixture × case): ${summaries.reduce((a, s) => a + s.total_runs, 0)}`);
  lines.push(`Successful: ${summaries.reduce((a, s) => a + s.ok_runs, 0)}`);
  lines.push(`Failed: ${summaries.reduce((a, s) => a + s.failed_runs, 0)}\n`);

  lines.push('## Determinism — verdict-label agreement (per fixture × case)\n');
  lines.push('| Fixture | Case | Runs | OK | Modal verdict | Verdict agreement | Modal hash | Hash agreement | Unique full-hashes |');
  lines.push('|---|---|---|---|---|---|---|---|---|');
  for (const s of summaries) {
    lines.push(
      `| ${s.fixture} | ${s.case} | ${s.total_runs} | ${s.ok_runs} | ${s.modal_verdict} | ${pct(s.verdict_agreement_rate)} | \`${s.modal_hash}\` | ${pct(s.hash_agreement_rate)} | ${s.full_hash_unique_count} |`,
    );
  }
  lines.push('');

  lines.push('## Verdict distribution per (fixture × case)\n');
  lines.push('| Fixture | Case | Verdicts |');
  lines.push('|---|---|---|');
  for (const s of summaries) {
    lines.push(`| ${s.fixture} | ${s.case} | ${fmtDist(s.verdict_distribution)} |`);
  }
  lines.push('');

  lines.push('## Severity-count averages per (fixture × case)\n');
  lines.push('| Fixture | Case | avg crit | avg high | avg med | avg low |');
  lines.push('|---|---|---|---|---|---|');
  for (const s of summaries) {
    lines.push(
      `| ${s.fixture} | ${s.case} | ${s.avg_critical.toFixed(2)} | ${s.avg_high.toFixed(2)} | ${s.avg_medium.toFixed(2)} | ${s.avg_low.toFixed(2)} |`,
    );
  }
  lines.push('');

  lines.push('## Runtime per (fixture × case)\n');
  lines.push('| Fixture | Case | avg ms | median ms |');
  lines.push('|---|---|---|---|');
  for (const s of summaries) {
    lines.push(`| ${s.fixture} | ${s.case} | ${s.avg_duration_ms.toFixed(0)} | ${s.median_duration_ms.toFixed(0)} |`);
  }
  lines.push('');

  // Aggregate cross-case comparison
  lines.push('## Aggregate — Case A vs Case B (averaged over fixtures)\n');
  const caseA = summaries.filter(s => s.case === 'A');
  const caseB = summaries.filter(s => s.case === 'B');
  const aggA = {
    verdict_agreement: avg(caseA.map(s => s.verdict_agreement_rate)),
    hash_agreement: avg(caseA.map(s => s.hash_agreement_rate)),
    avg_duration: avg(caseA.map(s => s.avg_duration_ms)),
  };
  const aggB = {
    verdict_agreement: avg(caseB.map(s => s.verdict_agreement_rate)),
    hash_agreement: avg(caseB.map(s => s.hash_agreement_rate)),
    avg_duration: avg(caseB.map(s => s.avg_duration_ms)),
  };
  lines.push('| Metric | Case A (stock) | Case B (LOGIC.md) | Δ |');
  lines.push('|---|---|---|---|');
  lines.push(
    `| Verdict agreement | ${pct(aggA.verdict_agreement)} | ${pct(aggB.verdict_agreement)} | ${pct(aggB.verdict_agreement - aggA.verdict_agreement)} |`,
  );
  lines.push(
    `| Hash agreement (verdict + crit + high) | ${pct(aggA.hash_agreement)} | ${pct(aggB.hash_agreement)} | ${pct(aggB.hash_agreement - aggA.hash_agreement)} |`,
  );
  lines.push(
    `| Avg run duration (ms) | ${aggA.avg_duration.toFixed(0)} | ${aggB.avg_duration.toFixed(0)} | ${(aggB.avg_duration - aggA.avg_duration).toFixed(0)} |`,
  );

  await writeFile(join(RESULTS_DIR, 'SUMMARY.md'), lines.join('\n') + '\n');

  console.log(lines.join('\n'));
  console.log('\nWrote results/SUMMARY.json and results/SUMMARY.md');
}

main().catch(err => {
  console.error('analyzer fatal:', err);
  process.exit(1);
});
