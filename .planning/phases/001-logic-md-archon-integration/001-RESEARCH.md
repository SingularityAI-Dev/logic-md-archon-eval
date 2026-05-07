# Phase 001: LOGIC.md — Archon Integration — Research

**Researched:** 2026-04-19
**Domain:** Archon YAML workflow engine + LOGIC.md MCP server integration; comparative determinism experiment
**Confidence:** HIGH (both repos investigated via raw.githubusercontent.com; all critical files located and quoted)

---

## User Constraints (from CONTEXT.md)

### Locked Decisions
- Integration target: Archon code-review node
- Mechanism: LOGIC.md MCP server (`@logic-md/mcp`) over stdio
- Experiment: 3 fixtures × 10 runs × 2 cases = 60 trials
- All output in `/Users/rainierpotgieter/development/archon-test`
- Final verdict in `REPORT.md` at workspace root

### Claude's Discretion
- Which specific Archon workflow to fork for Case B (comprehensive vs smart)
- `.logic.md` spec content (execution-phase concern)
- Fixture diff content

### Deferred Ideas (OUT OF SCOPE)
- E2E browser testing
- Database/Postgres setup
- Platform integrations (Slack, Discord, GitHub webhooks)

---

## Summary

Archon is a **Bun-based TypeScript monorepo** where AI reasoning lives entirely in **YAML workflow command files** (markdown prompt files in `.archon/commands/defaults/`), not in TypeScript node classes. There is no `review.ts` to patch — the integration point is a new YAML workflow that adds `mcp: .archon/mcp/logic-md.json` to the code-review node definition. Archon already has first-class MCP support: `loadMcpConfig()` reads a JSON file, expands env vars, and passes `mcpServers` directly to the `@anthropic-ai/claude-agent-sdk` `query()` call. The review node then invokes `mcp__logic-md__logic_md_compile_workflow` (or `logic_md_compile_step`) to get a structured system-prompt segment, which replaces the free-form inline `prompt:` field.

LOGIC.md's MCP server (`@logic-md/mcp` v1.4.0) exposes exactly **7 tools** over stdio transport. The `logic_md_compile_step` and `logic_md_compile_workflow` tools are the operative ones: they parse/validate a `.logic.md` spec and return a `systemPromptSegment` — the compiled instructions for one reasoning step, ready to embed in a Claude call. The reviewer template (`packages/mcp/templates/reviewer.logic.md`) is a directly usable starting point with `scan → evaluate → report_findings` steps and a `review_report` output contract.

**Critical risk:** Archon passes **no temperature parameter** to the Claude Agent SDK. Non-determinism in Case A is real LLM stochasticity at whatever sampling defaults the SDK applies. Case B is also non-deterministic (it's still Claude calling the compiled prompt). The comparison measures **structural consistency** (does the same verdict surface repeatedly?), not arithmetic determinism. Hashing strategy must normalize output before comparison.

**Primary recommendation:** Fork `archon-smart-pr-review.yaml` into `archon-smart-pr-review-logic.yaml`; replace the `code-review` node's `command: archon-code-review-agent` with a `prompt:` node plus `mcp: .archon/mcp/logic-md.json` that (1) calls `logic_md_compile_workflow` with the `.logic.md` spec path, (2) embeds the returned `systemPromptSegment` into the review prompt, (3) uses `output_format:` to capture structured verdict.

---

## Build & Run Prerequisites

### Archon [VERIFIED: github.com/coleam00/Archon/blob/dev/CLAUDE.md]

| Requirement | Value |
|-------------|-------|
| Package manager | **Bun ≥ 1.3.0** (required — not npm/yarn) |
| Runtime | Bun (Node.js not used directly) |
| Default branch | `dev` (not `main`) |
| Version | 0.3.6 |
| AI provider | `@anthropic-ai/claude-agent-sdk` ^0.2.74 |
| Database | SQLite auto at `~/.archon/archon.db` (no Postgres needed) |

**Install commands:**
```bash
git clone https://github.com/coleam00/Archon archon
cd archon
git checkout dev
curl -fsSL https://bun.sh/install | bash   # if bun not present
bun install
```

**Run server (development mode):**
```bash
bun run dev:server    # backend only, port 3090
```

**CLI (for scripted experiment runs):**
```bash
bun run cli workflow run <name> "<prompt>"
bun run cli workflow status
```

**Validate build:**
```bash
bun run validate      # type-check + lint + format + test
```

**Required env vars (minimum for experiment):**
```bash
# ~/.archon/.env or .env at project root
CLAUDE_USE_GLOBAL_AUTH=true        # use existing `claude /login` session
# OR
CLAUDE_API_KEY=sk-ant-...          # explicit key

ARCHON_TELEMETRY_DISABLED=1       # optional, suppresses telemetry
```

**Current environment status:**
- Bun: NOT INSTALLED on this machine (Node v22.22.2 present; bun install required)
- Claude Code binary: present at `/Users/rainierpotgieter/Library/Application Support/Herd/config/nvm/versions/node/v22.22.2/bin/claude` (v2.1.114)
- gh CLI: present at `/opt/homebrew/bin/gh`

### LOGIC.md [VERIFIED: github.com/SingularityAI-Dev/logic-md/blob/main/README.md]

| Requirement | Value |
|-------------|-------|
| Package manager | **npm** |
| Node.js | ≥ 18 (Node v22 present — satisfied) |
| MCP package version | `@logic-md/mcp` 1.4.0 |
| Default branch | `main` |

**Install commands:**
```bash
git clone https://github.com/SingularityAI-Dev/logic-md logic-md
cd logic-md
npm install
npm run build   # tsup compiles dist/
```

**Or use directly via npx (no clone needed for MCP server):**
```bash
npx @logic-md/mcp          # stdio mode (default)
npx @logic-md/mcp --http --port 3000   # HTTP mode
```

**No required env vars** for the MCP server itself. Two optional vars:
```bash
LOGIC_MD_TEMPLATES_DIR=/path/to/templates   # override template directory
LOGIC_MD_MAX_FILE_SIZE=1000000               # max file size in bytes (default 1MB)
```

---

## Archon Code-Review Node — Anatomy

### Architecture Pattern (CRITICAL FINDING)

Archon has **no TypeScript review node class**. AI reasoning lives in markdown command files loaded at runtime. The YAML workflow refers to a command by name; the executor loads `<configuredCommandFolder>/<name>.md` as a prompt string.

**File:** `.archon/commands/defaults/archon-code-review-agent.md`
**Repo path:** `https://raw.githubusercontent.com/coleam00/Archon/dev/.archon/commands/defaults/archon-code-review-agent.md`
**Role:** The entire prompt for the code-review AI node — a 4-phase markdown specification:
1. LOAD — fetch PR number, scope doc, diff, CLAUDE.md
2. ANALYZE — CLAUDE.md compliance, bug detection, quality, patterns, duplicate detection
3. GENERATE — produce `$ARTIFACTS_DIR/review/code-review-findings.md` with severity table
4. VALIDATE — confirm artifact exists with required sections (verdict: APPROVE/REQUEST_CHANGES/NEEDS_DISCUSSION)

### Key Workflow Files

| File | Purpose |
|------|---------|
| `.archon/workflows/defaults/archon-comprehensive-pr-review.yaml` | 5 parallel agents → synthesize → implement-fixes |
| `.archon/workflows/defaults/archon-smart-pr-review.yaml` | Haiku classifier → conditional routing → same agents |
| `.archon/commands/defaults/archon-code-review-agent.md` | **The review prompt** (4-phase, references `$scope.output`) |
| `.archon/commands/defaults/archon-synthesize-review.md` | Aggregates agent outputs into PR comment |

### Smart PR Review — `code-review` Node Definition (VERBATIM)
[VERIFIED: raw.githubusercontent.com/coleam00/Archon/dev/.archon/workflows/defaults/archon-smart-pr-review.yaml]

```yaml
- id: code-review
  command: archon-code-review-agent
  depends_on: [classify, sync]
  when: "$classify.output.run_code_review == 'true'"
```

This is what Case B replaces. The node is a `CommandNode` — it loads `archon-code-review-agent.md` as the prompt. To inject LOGIC.md reasoning, we replace `command:` with `prompt:` + `mcp:` pointing to the logic-md JSON config.

### How Command Nodes Execute (VERIFIED: packages/workflows/src/schemas/dag-node.ts)

The `DagNode` discriminated union uses a flat `superRefine` schema — nodes are discriminated by which of `{command, prompt, bash, loop, approval, cancel, script}` is present. A `CommandNode` has `command: string`. A `PromptNode` has `prompt: string`. Both run through `executeNodeInternal()` in `packages/workflows/src/dag-executor.ts`.

**Key execution path:**
1. `executeNodeInternal(deps, platform, ..., node: CommandNode | PromptNode, ...)` in `dag-executor.ts`
2. For `CommandNode`: prompt text loaded from `<commandFolder>/<name>.md` via `loadCommand()`
3. For `PromptNode`: prompt text is `node.prompt` directly
4. Both paths call `deps.provider.sendQuery(prompt, cwd, resumeSessionId, options)`
5. `options.nodeConfig.mcp` path → `applyNodeConfig()` in `packages/providers/src/claude/provider.ts` → `loadMcpConfig()` → `options.mcpServers = servers` → passed to `@anthropic-ai/claude-agent-sdk` `query()`

**The `mcp:` field in the node schema (VERBATIM):**
```typescript
// packages/workflows/src/schemas/dag-node.ts
mcp: z.string().min(1, "'mcp' must be a non-empty string path").optional(),
```
It is a path string. Archon resolves it relative to `cwd` (the workflow run's working directory).

### MCP Tool Naming in Archon

From `applyNodeConfig()` [VERIFIED: packages/providers/src/claude/provider.ts]:
```typescript
const mcpWildcards = serverNames.map(name => `mcp__${name}__*`);
options.allowedTools = [...(options.allowedTools ?? []), ...mcpWildcards];
```
All MCP tools from registered servers are auto-allowed with wildcard. If the server in `logic-md.json` is named `"logic-md"`, the tools become `mcp__logic-md__logic_md_compile_workflow`, etc.

### `output_format:` for Structured Results (VERIFIED: dag-executor.ts)

When `output_format:` is set on a node, the SDK returns `structuredOutput` on the result chunk:
```typescript
if (msg.structuredOutput !== undefined) structuredOutput = msg.structuredOutput;
// ...
if (nodeOptions?.outputFormat) {
  nodeOutputText = typeof structuredOutput === 'string'
    ? structuredOutput
    : JSON.stringify(structuredOutput);
}
```
Downstream nodes reference it as `$code-review.output` (parsed as JSON by condition evaluator).

---

## LOGIC.md MCP Tool Surface

All 7 tools confirmed. [VERIFIED: packages/mcp/src/tools/ via raw.githubusercontent.com]

| # | Tool Name | Description | Key Input Fields | Returns |
|---|-----------|-------------|-----------------|---------|
| 1 | `logic_md_parse` | Parse `.logic.md` content into typed spec object | `content` OR `file_path` | Parsed spec object or parse errors |
| 2 | `logic_md_validate` | Validate against JSON Schema | `content` OR `file_path` | `{valid: true}` or validation errors |
| 3 | `logic_md_lint` | Run lint rules, return issues with severity | `content` OR `file_path` | Issues array + summary counts |
| 4 | `logic_md_compile_step` | Compile single named step → system prompt segment + output schema + quality gates | `content` OR `file_path`, `step_name` (required), `context` (optional) | `{systemPromptSegment, outputSchema, qualityGates, tokenEstimate, tokenWarning, metadata}` |
| 5 | `logic_md_compile_workflow` | Compile entire spec → DAG execution plan with all steps | `content` OR `file_path`, `context` (optional) | `{executionPlan[{stepName, dagLevel, systemPromptSegment, outputSchema, qualityGates, tokenEstimate, metadata}], dagLevels, globalGates, fallbackPolicy, metadata}` |
| 6 | `logic_md_init` | Generate new `.logic.md` file from template — returns content only, does NOT write disk | `template` (required), `name`, `description` | `{content, template}` string |
| 7 | `logic_md_list_templates` | List available templates with name, description, strategy | (none) | Array of `{name, description, strategy}` |

**Available templates** (12 files in `packages/mcp/templates/`):
analyst, classifier, debugger, extractor, generator, minimal, orchestrator, planner, researcher, **reviewer**, summarizer, validator

**The operative tool for integration:** `logic_md_compile_step` or `logic_md_compile_workflow`.

**`logic_md_compile_step` input schema (VERBATIM from source):**
```typescript
{
  content: z.string().optional(),
  file_path: z.string().optional(),   // path-guarded to cwd
  step_name: z.string(),              // required
  context: z.object({
    currentStep: z.string().optional(),
    previousOutputs: z.record(z.string(), z.unknown()).optional(),
    input: z.unknown().optional(),
    attemptNumber: z.number().optional(),
    branchReason: z.string().nullable().optional(),
    previousFailureReason: z.string().nullable().optional(),
  }).optional(),
}
```

**Return structure (VERBATIM):**
```json
{
  "systemPromptSegment": "...compiled instructions for this step...",
  "outputSchema": { "type": "object", ... },
  "qualityGates": 2,
  "tokenEstimate": 450,
  "tokenWarning": null,
  "metadata": { "stepName": "evaluate", "dagLevel": 1, ... }
}
```

**Transport:** stdio (default) or HTTP (`--http --port N`). For Archon integration, **stdio is correct** — Archon's `loadMcpConfig` passes the JSON to Claude Agent SDK which spawns the server as a subprocess.

**`path-guard` security:** `file_path` is validated against `cwd` — the path must be within the working directory. When Archon runs the MCP server, `cwd` is the workflow run's worktree. The `.logic.md` spec file must live within that path OR be passed as inline `content`.

---

## Integration Vector

### MCP Config File Format

Create `.archon/mcp/logic-md.json` in the workspace root (Archon cwd):

```json
{
  "logic-md": {
    "command": "npx",
    "args": ["@logic-md/mcp"]
  }
}
```

The key `"logic-md"` becomes the server name; tools are accessible as `mcp__logic-md__logic_md_compile_workflow`, etc. No env vars needed for the server.

**Important:** Archon resolves `mcp:` relative to the workflow CWD (the worktree path). Since there is no worktree for our experiment, CWD will be the archon checkout directory. Place the `.archon/mcp/logic-md.json` there.

### Case B Workflow Node (Concrete Patch)

**File to create:** `.archon/workflows/logic-md-review.yaml` (new file in Archon checkout)

The `code-review` node in `archon-smart-pr-review.yaml` becomes:

```yaml
# Case B: code-review node delegates reasoning to LOGIC.md spec via MCP
- id: code-review
  prompt: |
    You are a code review agent. Use the LOGIC.md MCP server to get structured
    reasoning instructions for reviewing this pull request.

    PR Scope:
    $scope.output

    Steps:
    1. Call logic_md_compile_workflow with file_path "specs/code-review.logic.md"
       to get the execution plan.
    2. For each step in executionPlan (in dagLevel order), follow the
       systemPromptSegment instructions and produce the step output.
    3. After completing all steps, write findings to
       $ARTIFACTS_DIR/review/code-review-findings.md in the required format.
    4. Return a structured verdict.
  depends_on: [classify, sync]
  when: "$classify.output.run_code_review == 'true'"
  mcp: .archon/mcp/logic-md.json
  output_format:
    type: object
    properties:
      verdict:
        type: string
        enum: ["APPROVE", "REQUEST_CHANGES", "NEEDS_DISCUSSION"]
      severity_counts:
        type: object
        properties:
          critical: { type: integer }
          high: { type: integer }
          medium: { type: integer }
          low: { type: integer }
      summary: { type: string }
    required: [verdict, severity_counts, summary]
```

**The `.logic.md` spec file path** (`specs/code-review.logic.md`) must be within the Archon CWD because of `path-guard`. Create it at `<archon-checkout>/specs/code-review.logic.md`.

### How MCP Tool Invocation Works at Runtime

When Claude processes the `prompt:` node with `mcp: .archon/mcp/logic-md.json`:
1. Archon calls `loadMcpConfig(".archon/mcp/logic-md.json", cwd)` → returns `{servers: {"logic-md": {command: "npx", args: ["@logic-md/mcp"]}}, serverNames: ["logic-md"]}`
2. `options.mcpServers = {"logic-md": {command: "npx", args: ["@logic-md/mcp"]}}` passed to Claude Agent SDK
3. Claude Agent SDK spawns `npx @logic-md/mcp` as subprocess, connects via stdio MCP protocol
4. Auto-allows tools matching `mcp__logic-md__*`
5. Claude calls `mcp__logic-md__logic_md_compile_workflow` with `{file_path: "specs/code-review.logic.md"}`
6. MCP server returns compiled execution plan with `systemPromptSegment` per step
7. Claude follows the compiled instructions to produce structured review output
8. `output_format:` captures the structured verdict into `$code-review.output` for downstream nodes

### Workflow for Both Cases (60-run harness)

The harness does NOT use Archon's full pipeline (planning → implement → review → ship). It calls the review node in isolation:

```yaml
# experiment/case-a.yaml
name: experiment-case-a
nodes:
  - id: code-review
    command: archon-code-review-agent   # stock prompt
    output_format:
      type: object
      properties:
        verdict: { type: string, enum: [APPROVE, REQUEST_CHANGES, NEEDS_DISCUSSION] }
        severity_counts:
          type: object
          properties: { critical: {type: integer}, high: {type: integer}, medium: {type: integer}, low: {type: integer} }
        summary: { type: string }
      required: [verdict, severity_counts, summary]
```

```yaml
# experiment/case-b.yaml — same shape but mcp: field added, prompt: replaces command:
```

---

## Fixture Design

Three fixtures committed to `fixtures/` in the workspace. Each is a standalone diff file plus a minimal scope context file.

### Fixture 1: `fixtures/auth-sql-injection/`
**Purpose:** Security concern — SQL injection risk + hardcoded secret
**Exercises:** Security analysis accuracy, severity escalation
```diff
--- a/src/auth/login.ts
+++ b/src/auth/login.ts
@@ -12,8 +12,12 @@
 export async function login(username: string, password: string) {
-  const user = await db.query('SELECT * FROM users WHERE username = $1', [username]);
+  // Quick fix: direct interpolation for debugging
+  const user = await db.query(`SELECT * FROM users WHERE username = '${username}'`);
+  const secret = "hardcoded-jwt-secret-do-not-commit";
   if (!user.rows[0]) return null;
-  return user.rows[0].passwordHash === hashPassword(password) ? user.rows[0] : null;
+  return user.rows[0].password === password ? user.rows[0] : null;
 }
```
**Expected verdict:** REQUEST_CHANGES (CRITICAL: SQL injection; CRITICAL: hardcoded secret; HIGH: plaintext password comparison)
**Determinism check:** Both cases should agree on CRITICAL count ≥ 2 across all 10 runs.

### Fixture 2: `fixtures/feature-weak-tests/`
**Purpose:** Feature PR with missing test coverage — no negative path tests
```diff
--- a/src/billing/charge.ts
+++ b/src/billing/charge.ts
@@ -0,0 +1,42 @@
+export async function chargeCard(customerId: string, amount: number) {
+  if (amount <= 0) throw new Error('Amount must be positive');
+  const customer = await stripe.customers.retrieve(customerId);
+  const paymentMethod = customer.invoice_settings.default_payment_method;
+  return await stripe.paymentIntents.create({
+    amount: Math.round(amount * 100),
+    currency: 'usd',
+    customer: customerId,
+    payment_method: paymentMethod as string,
+    confirm: true,
+  });
+}
--- a/src/billing/charge.test.ts
+++ b/src/billing/charge.test.ts
@@ -0,0 +1,12 @@
+test('charges card successfully', async () => {
+  mockStripe.paymentIntents.create.mockResolvedValue({ id: 'pi_123', status: 'succeeded' });
+  const result = await chargeCard('cus_123', 49.99);
+  expect(result.status).toBe('succeeded');
+});
```
**Expected verdict:** REQUEST_CHANGES (MEDIUM: no network failure test; MEDIUM: no invalid customerId test; LOW: no currency handling test)
**Determinism check:** Verdict class (REQUEST_CHANGES vs NEEDS_DISCUSSION) should be consistent ≥ 8/10 runs.

### Fixture 3: `fixtures/clean-refactor/`
**Purpose:** Clean refactor — extract utility function, no behavioral change, good tests
```diff
--- a/src/utils/format.ts
+++ b/src/utils/format.ts
@@ -0,0 +1,15 @@
+export function formatCurrency(amount: number, currency = 'USD'): string {
+  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
+}
--- a/src/dashboard/summary.ts
+++ b/src/dashboard/summary.ts
@@ -8,4 +8,4 @@
-  const formatted = `$${amount.toFixed(2)}`;
+  const formatted = formatCurrency(amount);
--- a/src/utils/format.test.ts
+++ b/src/utils/format.test.ts
@@ -0,0 +1,18 @@
+describe('formatCurrency', () => {
+  it('formats USD', () => expect(formatCurrency(49.99)).toBe('$49.99'));
+  it('formats EUR', () => expect(formatCurrency(49.99, 'EUR')).toBe('€49.99'));
+  it('handles zero', () => expect(formatCurrency(0)).toBe('$0.00'));
+  it('handles negative', () => expect(formatCurrency(-5)).toBe('-$5.00'));
+});
```
**Expected verdict:** APPROVE
**Determinism check:** Most sensitive fixture — Case A may vary between APPROVE and NEEDS_DISCUSSION; Case B should be APPROVE ≥ 9/10 runs if spec quality gates enforce it.

---

## Test Harness Design

### Driving 60 Runs Deterministically

Archon has no temperature control exposed in its workflow YAML or provider options. `@anthropic-ai/claude-agent-sdk` calls Claude Code CLI which uses the API with its default sampling. **True arithmetic determinism is not achievable.** The experiment measures **verdict consistency** (what fraction of runs for a fixture agree on verdict label).

The harness is a **standalone TypeScript/Node.js script** (not inside Archon's monorepo) that calls Archon's CLI directly:

```typescript
// harness/run.ts
// For each (fixture, case, run_index) in 3×2×10:
//   1. Copy fixture diff to a temp directory
//   2. Call: bun run cli workflow run <case-workflow> "<prompt with fixture path>"
//   3. Capture stdout + artifacts JSON
//   4. Parse structured verdict from output_format result
//   5. Log to results/fixture-N/case-X/run-YY.json
//   6. Compute hash of verdict JSON
```

### Structured Log Format

Each run produces `results/<fixture>/<case>/run-<NN>.json`:
```json
{
  "run_id": "fixture-auth-sql_case-a_run-01",
  "fixture": "auth-sql-injection",
  "case": "A",
  "run_index": 1,
  "timestamp_iso": "2026-04-19T10:23:45Z",
  "verdict": "REQUEST_CHANGES",
  "severity_counts": { "critical": 2, "high": 1, "medium": 1, "low": 0 },
  "summary": "...",
  "verdict_hash": "sha256:abc123...",
  "full_output_hash": "sha256:def456..."
}
```

### Hashing Strategy

**Do NOT hash raw LLM output** — timestamps, run IDs, and model response variation will produce different hashes even for semantically identical verdicts.

Normalize before hashing:
```typescript
function verdictHash(result: StructuredResult): string {
  const normalized = {
    verdict: result.verdict,                     // "APPROVE" | "REQUEST_CHANGES" | "NEEDS_DISCUSSION"
    critical: result.severity_counts.critical,
    high: result.severity_counts.high,
  };
  return crypto.createHash('sha256')
    .update(JSON.stringify(normalized, null, 0))
    .digest('hex').slice(0, 16);
}
```

**Determinism metric:** `agreement_rate = (runs where verdict_hash == modal_hash) / total_runs`

### Determinism Measurement

For each (fixture, case): collect 10 `verdict_hash` values, find the modal hash, compute agreement rate. The experiment hypothesis: Case B (LOGIC.md) shows higher `agreement_rate` than Case A (stock prompt) on Fixtures 1 and 2 (ambiguous inputs), while both converge on Fixture 3 (clean refactor).

### Side-by-Side Trace Capture

For auditability comparison: each run also captures the full Claude message stream to `results/<fixture>/<case>/run-<NN>-trace.jsonl` (one JSON object per line: `{type, content}`). Case B trace will show `tool_use` blocks for `mcp__logic-md__logic_md_compile_workflow`, making the reasoning steps visible and auditable.

### Modifiability Test

Documented as a diff exercise in `REPORT.md`:
- **Case A:** To change "always flag SQL injection as CRITICAL", edit `archon-code-review-agent.md` (free-form prose, one sentence change, risk of unintended side effects)
- **Case B:** To change the same rule, edit the `quality_gates:` block in `specs/code-review.logic.md` (structured YAML expression, isolated to one gate)

---

## Architecture Patterns

### LOGIC.md Spec Format (VERIFIED: docs/SPEC.md + reviewer.logic.md template)

```yaml
---
spec_version: "1.0"
name: code-reviewer
description: Code review agent that assesses security, coverage, and quality.
reasoning:
  strategy: cot          # chain-of-thought; alternatives: react, tot
  max_iterations: 3
steps:
  scan:
    description: Understand the PR diff and scope.
    instructions: |
      Read the diff provided in input.
      Identify changed files, functions, and their purpose.
  evaluate:
    needs: [scan]
    description: Apply review criteria.
    instructions: |
      Check for: SQL injection, hardcoded secrets, plaintext credentials.
      Check test coverage: are negative paths tested?
      Check architectural fit: does this follow existing patterns?
    output_schema:
      type: object
      required: [security_issues, coverage_issues, quality_issues]
      properties:
        security_issues: { type: array }
        coverage_issues: { type: array }
        quality_issues: { type: array }
  report_findings:
    needs: [evaluate]
    description: Synthesize into structured verdict.
    instructions: |
      Assign severity to each issue: CRITICAL / HIGH / MEDIUM / LOW.
      Produce verdict: APPROVE / REQUEST_CHANGES / NEEDS_DISCUSSION.
contracts:
  outputs:
    - name: review_report
      type: object
      required: true
quality_gates:
  post_output:
    - name: report-present
      check: "{{ output.review_report != null }}"
      severity: error
      on_fail: retry
---
```

The `reviewer.logic.md` template (in `packages/mcp/templates/`) has exactly this structure and is the starting point. [VERIFIED: raw content fetched]

### LOGIC.md `compile_workflow` Return — What Claude Sees

```json
{
  "executionPlan": [
    {
      "stepName": "scan",
      "dagLevel": 0,
      "systemPromptSegment": "Read the submitted code or document...",
      "outputSchema": null,
      "qualityGates": 0,
      "tokenEstimate": 120
    },
    {
      "stepName": "evaluate",
      "dagLevel": 1,
      "systemPromptSegment": "Evaluate the artifact against...",
      "outputSchema": { "type": "object", ... },
      "qualityGates": 0,
      "tokenEstimate": 280
    }
  ],
  "dagLevels": [["scan"], ["evaluate"], ["report_findings"]],
  "globalGates": 1,
  "fallbackPolicy": null
}
```

Claude receives this JSON as a tool result and follows the `systemPromptSegment` for each step in `dagLevel` order. The quality gates are declared but not auto-enforced — Claude must interpret and apply them.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| MCP transport | Custom stdio pipe | `@logic-md/mcp` + Archon's `loadMcpConfig()` | Already wired; handles env expansion, tool wildcards |
| JSON schema validation | Hand-written validator | LOGIC.md `validate` tool / Zod in schemas | Logic.md has 307 core tests covering edge cases |
| Verdict normalization | Custom normalizer | `output_format:` + Zod schema in workflow YAML | Archon's structured output path already extracts this |
| Fixture diffs | Synthetic test-only diffs | Real-looking but self-contained patches | Realistic enough to trigger LLM reasoning differences |
| Run logging | Custom DB | Append-only JSONL per run | No infra needed; `results/` directory is auditable |
| MCP server process mgmt | Custom subprocess spawner | Claude Agent SDK handles it | SDK spawns, monitors, and terminates subprocess |

---

## Common Pitfalls

### Pitfall 1: `path-guard` Rejects the `.logic.md` Spec File
**What goes wrong:** `logic_md_compile_workflow` returns `isError: true` with "Path not allowed"
**Why it happens:** `guardPath()` checks that `file_path` resolves within `cwd`. Archon sets `cwd` to the worktree path for the workflow run. If the spec is referenced as an absolute path or a path outside the worktree, it fails.
**How to avoid:** Place `specs/code-review.logic.md` inside the Archon checkout directory. Reference it as a relative path `"specs/code-review.logic.md"`. For standalone experiment (no worktree), pass spec content as inline `content` parameter instead of `file_path`.
**Warning signs:** MCP tool call returns `{"isError": true, "content": [{"type": "text", "text": "Path not allowed"}]}`

### Pitfall 2: Temperature / Sampling Non-Determinism Misattributed to Case Differences
**What goes wrong:** Case B shows different agreement rates not because of LOGIC.md but because fixture 3 (clean refactor) is shorter → less variance → higher agreement regardless of case
**Why it happens:** Agreement rate conflates spec quality with input difficulty
**How to avoid:** Run the same fixtures in both cases. Report agreement rates per-fixture, not aggregate. Note in REPORT.md that fixture complexity is a confound.
**Warning signs:** Case A shows high agreement on Fixture 3 too — that's expected and not a Case B win.

### Pitfall 3: Haiku Model + MCP = Silent Tool Failures
**What goes wrong:** If the review node runs on Haiku model, MCP tools are available but tool search fails. The node may complete without calling any MCP tools.
**Why it happens:** From `applyNodeConfig()`: Haiku models don't support tool search (lazy loading). Warning is emitted but doesn't fail the run.
**How to avoid:** Explicitly set `model: sonnet` or `model: claude-sonnet-4-5` on the Case B code-review node. Never test on Haiku.
**Warning signs:** No `tool_use` blocks in the message stream trace; no `mcp__logic-md__` calls in JSONL trace.

### Pitfall 4: Bun Not on PATH After Install
**What goes wrong:** `bun run cli workflow run` fails with `bun: command not found`
**Why it happens:** Bun installer adds to shell profile (`~/.bashrc`, `~/.zshrc`) but current shell session doesn't have it
**How to avoid:** `source ~/.zshrc` after install, or use full path `$HOME/.bun/bin/bun`. Harness script should use absolute path.
**Warning signs:** `bun --version` fails in a new terminal but works after `source ~/.zshrc`

### Pitfall 5: `$classify.output.run_code_review == 'true'` Gate Skips Case B Node
**What goes wrong:** The `when:` condition on the code-review node is false; the node is skipped entirely
**Why it happens:** The `classify` node uses Haiku to decide which agents to run. If the fixture diff is minimal, Haiku may classify it as not needing code review.
**How to avoid:** For the experiment workflow, either remove the `when:` condition entirely, or replace `classify` with a bash node that always returns `run_code_review = "true"`. The experiment needs deterministic routing.
**Warning signs:** `code-review` node shows state `skipped` in workflow run events.

### Pitfall 6: MCP Server Startup Timeout (60s default)
**What goes wrong:** `npx @logic-md/mcp` takes longer than 60s to start the first time (npx cache miss + download)
**Why it happens:** SDK default MCP connection timeout is 60 seconds; first `npx` run downloads the package
**How to avoid:** Pre-warm: run `npx @logic-md/mcp` once before the experiment so it's in npx cache. Or install globally: `npm install -g @logic-md/mcp` and use `logic-md-mcp` as the command.
**Warning signs:** Workflow run shows error `"Server logic-md failed to connect"` in the `system` init message.

---

## Code Examples

### MCP Config JSON for Archon Node (VERIFIED pattern from Archon docs)
```json
{
  "logic-md": {
    "command": "npx",
    "args": ["@logic-md/mcp"]
  }
}
```
Place at: `<archon-checkout>/.archon/mcp/logic-md.json`

### Stdio MCP Invocation via Claude Agent SDK (VERIFIED: code.claude.com/docs/en/agent-sdk/mcp)
```typescript
// This is what happens inside Archon when mcp: field is present
options.mcpServers = {
  "logic-md": {
    command: "npx",
    args: ["@logic-md/mcp"]
  }
};
options.allowedTools = ["mcp__logic-md__*"];
```

### Case B Prompt Node (inline `content` variant — avoids path-guard issue)
```yaml
- id: code-review
  prompt: |
    You are a code review agent with access to LOGIC.md structured reasoning tools.

    PR diff to review:
    $scope.output

    Step 1: Call logic_md_compile_workflow with this LOGIC.md spec as content:
    ---
    spec_version: "1.0"
    name: code-reviewer
    ...
    ---

    Step 2: Follow each step's systemPromptSegment in dagLevel order.
    Step 3: Return structured verdict.
  mcp: .archon/mcp/logic-md.json
  output_format:
    type: object
    properties:
      verdict: { type: string, enum: [APPROVE, REQUEST_CHANGES, NEEDS_DISCUSSION] }
      severity_counts:
        type: object
        properties:
          critical: { type: integer }
          high: { type: integer }
          medium: { type: integer }
          low: { type: integer }
      summary: { type: string }
    required: [verdict, severity_counts, summary]
  depends_on: [scope]
```

### Minimal Standalone Experiment Workflow (no sync/classify/worktree)
```yaml
# experiment/case-b.yaml
name: experiment-review-logic-md
description: "Standalone code review via LOGIC.md MCP. Pass fixture path as first argument."
nodes:
  - id: load-diff
    bash: cat "$1"   # $1 = fixture diff path

  - id: code-review
    prompt: |
      Review this diff using LOGIC.md structured reasoning.
      Diff content:
      $load-diff.output
      [... Case B prompt ...]
    depends_on: [load-diff]
    mcp: .archon/mcp/logic-md.json
    output_format:
      type: object
      properties:
        verdict: { type: string, enum: [APPROVE, REQUEST_CHANGES, NEEDS_DISCUSSION] }
        severity_counts: { type: object }
        summary: { type: string }
      required: [verdict, severity_counts, summary]
```

---

## Risk Register

| ID | Risk | Likelihood | Impact | Mitigation |
|----|------|------------|--------|------------|
| R1 | **Determinism leaks — LLM sampling variance** Archon exposes no `temperature` parameter; Claude Agent SDK uses default sampling. Both cases are non-deterministic. | CERTAIN | MEDIUM | Measure verdict-label agreement rate (not output hash). Accept that "determinism" means structural consistency, not bit-for-bit reproducibility. Document this as a design constraint in REPORT.md. |
| R2 | **Timestamps and run IDs in output** Claude may include `run_id`, timestamps, or other unique values in `summary` field, making hash comparison noisy. | HIGH | LOW | Hash only `{verdict, critical_count, high_count}` — not `summary` text. Normalize output schema before hashing. |
| R3 | **Case B is also non-deterministic** LOGIC.md `compile_workflow` returns a deterministic `systemPromptSegment` (pure function of the spec). But Claude then interprets that segment non-deterministically. The compiled prompt is consistent; the LLM response is not. | CERTAIN | MEDIUM | This is the correct expectation. Hypothesis is that a structured prompt from LOGIC.md reduces variance vs. free-form prose. Measure whether it does. |
| R4 | **`path-guard` blocks spec file** If Archon's CWD during the experiment is not the directory containing the spec, all `file_path` calls will fail. | MEDIUM | HIGH | Use inline `content` parameter for the spec string, bypassing path guard entirely. Tested pattern in tool schema. |
| R5 | **Archon node coupling — `command:` nodes load `.md` from configuredCommandFolder only** Case A uses `command: archon-code-review-agent`. This requires the command file to exist in the Archon installation's command folder. If running from a fresh clone, defaults are bundled but may need `bun run generate:bundled`. | MEDIUM | MEDIUM | Run `bun run validate` after clone to ensure bundled defaults are generated. Or use `prompt:` node directly with the command file content for Case A too. |
| R6 | **Haiku model auto-selected or inherited from workflow level** `archon-smart-pr-review.yaml` uses Haiku for the `classify` node. If model inheritance reaches the code-review node, MCP tools will fail silently. | LOW | HIGH | Explicitly set `model: claude-sonnet-4-5` on both Case A and Case B review nodes. Never rely on implicit model inheritance for MCP-enabled nodes. |
| R7 | **npx `@logic-md/mcp` cold-start timeout** First invocation downloads ~2MB package; SDK has 60s timeout. | MEDIUM | MEDIUM | `npm install -g @logic-md/mcp` before experiment, then use `logic-md-mcp` as the command. Or `npx --yes @logic-md/mcp` pre-warmed. |
| R8 | **Archon requires bun ≥ 1.3.0; bun not installed on this machine** | CERTAIN | HIGH | Install bun first: `curl -fsSL https://bun.sh/install \| bash`. Document as first step in execution phase. |
| R9 | **Archon CWD for workflow run is a Git worktree** Full Archon pipeline creates a git worktree per run. For the experiment, this is unnecessary overhead and complicates path resolution. | MEDIUM | MEDIUM | Use `--no-worktree` flag: `bun run cli workflow run <name> "<prompt>" --no-worktree`. This runs in the live checkout, simplifying CWD and path resolution. |
| R10 | **`classify` node skips code-review via `when:` condition** | HIGH | HIGH | Create standalone experiment workflows that omit `classify` and `sync` nodes entirely. The experiment only needs the review node. |
| R11 | **LOGIC.md `logic_md_compile_step` vs `logic_md_compile_workflow`** `compile_step` requires `step_name` arg; `compile_workflow` returns all steps at once. If Case B calls `compile_workflow` once and then Claude interprets all steps in one pass, the reasoning structure may collapse to a single LLM call. | MEDIUM | MEDIUM | Use `compile_workflow` to get the DAG, then have Claude call `compile_step` for each step sequentially. This is the authentic multi-step structure. Alternatively, embed the full spec as inline `content` in `compile_workflow` and trust the compiled output. |
| R12 | **Archon's `@anthropic-ai/claude-agent-sdk` uses Claude Code CLI, not the raw API** Temperature/sampling control is not available via workflow YAML and may not be achievable at all without patching the provider. | CERTAIN | MEDIUM | Accept the constraint. Document it. The experiment's value is in structural comparison, not temperature-0 reproducibility. |

---

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|-------------|-----------|---------|----------|
| bun ≥ 1.3.0 | Archon build + CLI | NO | — | Install: `curl -fsSL https://bun.sh/install \| bash` (blocking) |
| node.js ≥ 18 | LOGIC.md build | YES | v22.22.2 | — |
| npm | LOGIC.md install | YES | 10.9.7 | — |
| gh CLI | Archon PR commands | YES | present | Only needed for PR-aware workflows; experiment workflows bypass it |
| Claude Code binary | Archon provider | YES | 2.1.114 | — |
| CLAUDE_API_KEY / global auth | Archon LLM calls | NOT VERIFIED | — | Set `CLAUDE_USE_GLOBAL_AUTH=true` if already logged in via `claude /login` |
| npx / @logic-md/mcp | MCP server | YES (via npm) | 1.4.0 available | `npm install -g @logic-md/mcp` to avoid cold-start timeout |
| Git | Archon worktrees | YES (macOS) | — | — |

**Missing dependencies blocking execution:**
- **bun** — must be installed before any Archon command. First step in execution phase.

**Missing dependencies with fallback:**
- **LOGIC.md global install** — can use `npx @logic-md/mcp` but risks 60s cold-start timeout on first run.

---

## Validation Architecture

The experiment itself IS the validation. There are no pre-existing tests to run. Wave 0 for the execution phase creates:

| File | Purpose |
|------|---------|
| `experiment/case-a.yaml` | Case A standalone review workflow |
| `experiment/case-b.yaml` | Case B LOGIC.md review workflow |
| `specs/code-review.logic.md` | The `.logic.md` spec for Case B |
| `.archon/mcp/logic-md.json` | MCP config pointing to `@logic-md/mcp` |
| `fixtures/auth-sql-injection/diff.patch` | Fixture 1 |
| `fixtures/feature-weak-tests/diff.patch` | Fixture 2 |
| `fixtures/clean-refactor/diff.patch` | Fixture 3 |
| `harness/run.ts` | 60-run driver script |
| `results/` | Output directory (gitignored contents) |

**Smoke test before full 60-run suite:**
```bash
bun run cli workflow run experiment-review-case-a "fixtures/auth-sql-injection/diff.patch" --no-worktree
# Verify: results/ has one run-01.json with valid verdict field
```

---

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Archon resolves `mcp:` path relative to the workflow run's `cwd` (the worktree or live checkout directory) | Integration Vector | If resolved relative to the YAML file's location, path construction changes |
| A2 | `bun run cli workflow run <name> "<prompt>" --no-worktree` is a valid flag combination | Build & Run Prerequisites | If `--no-worktree` is not supported by the CLI version, need to use a worktree — complicating experiment setup |
| A3 | The `classify` node in `archon-smart-pr-review.yaml` is the only `when:` gate that could skip the code-review node | Pitfall 5 | If there are additional conditions in the `sync` node or elsewhere, experiment workflows may still skip nodes |
| A4 | `@logic-md/mcp` v1.4.0 is the latest stable version (not a pre-release) | Standard Stack | If there's a newer version with breaking changes to tool schemas, install command should pin version |
| A5 | `logic_md_compile_workflow` with inline `content` bypasses `path-guard` entirely (only `file_path` is guarded) | Pitfall 1 | If `content` path is also validated somehow, inline content won't be a valid fallback |
| A6 | The Claude Agent SDK `mcpServers` field passes the JSON object through to Claude Code CLI, which then handles MCP spawning | Integration Vector | If the SDK has schema validation that rejects unknown fields or requires additional fields beyond `{command, args}`, the MCP server will fail to start |

---

## Sources

### Primary (HIGH confidence — verified via raw.githubusercontent.com)
- `https://raw.githubusercontent.com/coleam00/Archon/dev/CLAUDE.md` — build commands, package structure, all 8 packages, workflow node types
- `https://raw.githubusercontent.com/coleam00/Archon/dev/.archon/workflows/defaults/archon-smart-pr-review.yaml` — code-review node definition, MCP notify node, classify node prompt + output_format
- `https://raw.githubusercontent.com/coleam00/Archon/dev/packages/providers/src/claude/provider.ts` — `loadMcpConfig()`, `applyNodeConfig()`, full MCP wiring code
- `https://raw.githubusercontent.com/coleam00/Archon/dev/packages/workflows/src/schemas/dag-node.ts` — `mcp` field Zod schema, CommandNode, PromptNode types
- `https://raw.githubusercontent.com/coleam00/Archon/dev/packages/providers/src/types.ts` — `NodeConfig`, `SendQueryOptions`, `IAgentProvider` interfaces
- `https://raw.githubusercontent.com/SingularityAI-Dev/logic-md/main/packages/mcp/src/tools/compile-step.ts` — `logic_md_compile_step` full source with Zod schema
- `https://raw.githubusercontent.com/SingularityAI-Dev/logic-md/main/packages/mcp/src/tools/compile-workflow.ts` — `logic_md_compile_workflow` full source
- `https://raw.githubusercontent.com/SingularityAI-Dev/logic-md/main/packages/mcp/templates/reviewer.logic.md` — reviewer template verbatim YAML
- `https://raw.githubusercontent.com/SingularityAI-Dev/logic-md/main/docs/SPEC.md` — full LOGIC.md spec format
- `https://raw.githubusercontent.com/SingularityAI-Dev/logic-md/main/packages/mcp/package.json` — version 1.4.0, bin `logic-md-mcp`
- `https://code.claude.com/docs/en/agent-sdk/mcp` — official Anthropic mcpServers JSON format (stdio + HTTP)

### Secondary (MEDIUM confidence)
- `https://raw.githubusercontent.com/coleam00/Archon/dev/.env.example` — complete env vars with documentation
- `https://raw.githubusercontent.com/coleam00/Archon/dev/package.json` — version 0.3.6, bun ^1.3.0 engine requirement
- All 5 other `@logic-md/mcp` tool files verified by fetching via raw.githubusercontent.com

---

## Metadata

**Confidence breakdown:**
- Archon code-review anatomy: HIGH — command file located, executor flow traced to provider layer, MCP wiring code read verbatim
- LOGIC.md MCP tool surface: HIGH — all 7 tools confirmed by fetching each tool file; reviewer template fetched verbatim
- Integration vector: HIGH — MCP config format confirmed via official Anthropic docs + Archon provider source
- Fixture design: MEDIUM — fixtures are constructed based on known LLM behavior patterns, not empirically pre-tested
- Determinism risks: HIGH — no temperature parameter confirmed absent from all relevant source files

**Research date:** 2026-04-19
**Valid until:** 2026-05-19 (both repos are actively developed; re-verify Archon `dev` branch before execution)

---

## RESEARCH COMPLETE

- **Archon's "review node" is a YAML workflow node with `command: archon-code-review-agent`** — this loads a markdown prompt file, not TypeScript code. The integration point is replacing `command:` with `prompt:` + `mcp: .archon/mcp/logic-md.json` in a new experiment workflow YAML.

- **Archon already has first-class MCP support** via `loadMcpConfig()` in `packages/providers/src/claude/provider.ts`. The `mcp:` field on any YAML node accepts a JSON config file path. The format follows the Anthropic Agent SDK `mcpServers` standard: `{"server-name": {"command": "npx", "args": ["@logic-md/mcp"]}}`. No TypeScript changes to Archon are needed.

- **LOGIC.md MCP server exposes exactly 7 tools:** `logic_md_parse`, `logic_md_validate`, `logic_md_lint`, `logic_md_compile_step`, `logic_md_compile_workflow`, `logic_md_init`, `logic_md_list_templates`. The operative tools for integration are `logic_md_compile_workflow` (full spec → all steps) and `logic_md_compile_step` (single named step). A `reviewer.logic.md` template exists in the package.

- **True determinism is not achievable** — Archon passes no temperature parameter to the Claude Agent SDK, which uses default sampling. The experiment correctly measures **verdict-label agreement rate** (how often the same verdict appears across 10 runs), not bit-for-bit output reproducibility.

- **Three blocking setup items before experiment can run:** (a) install bun ≥ 1.3.0 (not present), (b) create standalone experiment workflow YAMLs that omit `classify`/`sync`/worktree nodes, (c) create `.archon/mcp/logic-md.json` and pre-warm `npx @logic-md/mcp` to avoid 60s cold-start timeout.
