# Phase 001 Context

## Phase Description

Evaluate whether LOGIC.md adds capabilities to Archon's pipeline that the YAML workflow layer cannot express. Implement working integration into one Archon node (preferring code review), run a comparative experiment (60 runs total: 3 fixtures × 10 runs × 2 cases), and produce a falsifiable evidence-based REPORT.md.

## Architecture Sketch (Hypothesis to Test)

```
                  Archon DAG (YAML — orchestration)
                  ┌────────┐   ┌──────────┐   ┌──────────┐   ┌────────┐
   PR diff  ─────▶│ plan   ├──▶│ implement├──▶│  REVIEW  ├──▶│ ship   │
                  └────────┘   └──────────┘   └─────┬────┘   └────────┘
                                                    │
                                                    │ (Case B only)
                                                    ▼
                                          ┌─────────────────────┐
                                          │ logic-md MCP server │
                                          │  declarative .logic │
                                          │  steps + verifs     │
                                          └─────────────────────┘
```

Case A = REVIEW node uses prompt-driven reasoning (Archon stock).
Case B = REVIEW node delegates the reasoning *inside* the node to a `.logic.md` spec via MCP.

## What "Reasoning Inside a Node" Means Concretely

For code review, the node has to:
1. Assess security concerns in the diff
2. Check test coverage adequacy
3. Evaluate architectural fit
4. Synthesize an approve/request-changes/reject decision

In Archon today, this is presumed to be one prompt that asks the LLM to do all four. In Case B, a `.logic.md` spec declares each as an explicit step with `verification` and `on_fail` handlers, executed deterministically.

## Required Research Output

The researcher should produce a `001-RESEARCH.md` with:

1. **Archon code-review node anatomy** — file paths, prompt construction, where to inject the MCP delegation. Cite specific Archon files and line numbers.
2. **LOGIC.md MCP tool surface** — the 7 tools listed in `@logic-md/mcp`, their input/output schemas, transport options.
3. **Integration vector** — concrete plan: does Archon already host an MCP client? If not, the smallest patch to add one. How does the node call the MCP tool synchronously and use the structured result.
4. **Build & runtime prerequisites** — Node version, package manager, env vars for both repos; LLM API keys Archon expects, and what fallbacks exist (local stub, deterministic mode).
5. **Fixture design** — three PR diffs spanning a security-smelly auth change, a feature PR with weak tests, and a clean refactor. Concrete enough that they can be checked into `fixtures/`.
6. **Comparable test harness design** — how to drive 60 runs deterministically, capture structured decisions, hash for the determinism metric, side-by-side trace capture.
7. **Risk register** — known unknowns that could derail the comparison (e.g., Archon depends on a service that requires a database we can't run locally, MCP transport mismatch, etc).

## Out of Scope for Research

- Actually cloning/building the repos (that is the execution phase)
- Writing the `.logic.md` spec content (that is the execution phase)
- Running the 60 trials (execution phase)

The research should make the execution phase mechanical, not exploratory.
