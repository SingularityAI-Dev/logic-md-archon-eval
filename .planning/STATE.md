# Project State

## Current Phase
Phase 001 — LOGIC.md ↔ Archon integration evaluation

## Status
Research

## Decisions Made
- Treating the comparative experiment as a single "phase" tracked under `.planning/phases/001-logic-md-archon-integration/`.
- Using `gsd-phase-researcher` to investigate Archon's node-level reasoning surface and LOGIC.md's MCP tool surface before implementation, since neither codebase is yet present locally.

## Blockers
None yet.

## Open Questions for Research
1. Where exactly in Archon's TypeScript monorepo does the **code review node** live? What is its prompt-construction code path?
2. What MCP tools does `@logic-md/mcp` expose (names, schemas, transports)?
3. What is the cleanest way for an Archon node to invoke an external MCP tool — does Archon already have an MCP client, or do we need to add one?
4. What are realistic PR-diff fixtures for the determinism test?
5. Build prerequisites for both repos in this environment (Node version, package manager, env vars).
