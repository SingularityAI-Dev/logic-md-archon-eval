# Project Requirements

## Goal

Falsifiable evaluation of whether LOGIC.md (declarative AI reasoning spec) adds capabilities to Archon (AI coding workflow engine) that Archon's existing YAML workflow layer cannot express.

## Hypothesis

Inside an Archon node — especially code review or validation — agent logic is currently prompt-driven and therefore non-deterministic, non-auditable, and hard to modify per-step. LOGIC.md could make that logic declarative, verifiable, and diffable.

## Key Distinction

- **Archon YAML layer**: orchestrates *between* nodes (DAG: what runs, in what order, with what deps).
- **LOGIC.md**: specifies reasoning *inside* a step (the multi-step cognition an agent performs at one node).

## Repos In Scope

- **Archon**: https://github.com/coleam00/Archon (TypeScript monorepo; `@archon/workflows`, `@archon/core`)
- **LOGIC.md**: https://github.com/SingularityAI-Dev/logic-md (TypeScript monorepo; `@logic-md/core`, `@logic-md/cli`, `@logic-md/mcp`)

## Preferred Integration Vector

LOGIC.md ships an MCP server (`@logic-md/mcp`) over stdio + HTTP. Archon speaks to AI assistants via clients and can consume MCP tools. The cleanest integration: Archon's review/validation node invokes a LOGIC.md reasoning spec via the MCP server, rather than prompting Claude directly for the reasoning.

## Success Criteria

- Both repos cloned, built, and operational in this workspace
- Working Archon node that calls a LOGIC.md spec via the MCP server, end-to-end on at least one fixture
- 60 test runs (3 fixtures × 10 runs × 2 cases) with logs preserved in `results/`
- Measured determinism rates per fixture for Case A vs Case B
- Documented auditability comparison (side-by-side trace)
- Documented modifiability comparison (diff to change one reasoning rule in each case)
- Clear, evidence-backed verdict in `REPORT.md`

## Constraints

- **Autonomous execution.** No clarification questions; document assumptions in report.
- **No mock data in final comparison.** Case A must use Archon's real node path with a real LLM call; if API keys unavailable, document and either skip or use a deterministic stub applied to BOTH cases identically.
- **Honest verdict.** Falsifiable result — not confirmation of pre-formed thesis.
- **Timebox**: if Archon's build or node-integration fundamentally fails, stop and document the blocker rather than forcing it.
- **All outputs in this workspace** (`/Users/rainierpotgieter/development/archon-test`); `REPORT.md` at root.
