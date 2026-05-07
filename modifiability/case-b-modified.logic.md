---
spec_version: "1.0"
name: code-review
description: Structured code review reasoning for a PR diff. Assesses security, test coverage, and quality, then synthesizes a verdict.
reasoning:
  strategy: cot
  max_iterations: 3
steps:
  scan:
    description: Identify what the diff changes.
    instructions: |
      Read the PR diff provided in the input.
      Extract: changed files, languages, kind of change (feature / refactor / fix / config),
      the specific functions and code regions touched, and the apparent intent.
      Keep this factual — no judgments yet.
    output_schema:
      type: object
      required: [files_changed, change_kind, intent_summary]
      properties:
        files_changed: { type: array, items: { type: string } }
        change_kind:
          type: string
          enum: [feature, refactor, bugfix, config, mixed]
        intent_summary: { type: string }

  assess_security:
    needs: [scan]
    description: Look for security smells in the changed code.
    instructions: |
      Inspect the diff for security risks. Score severity using these explicit rules:
      - SQL string concatenation / template-literal interpolation into a query → CRITICAL
      - Hardcoded secrets, API keys, passwords, JWT secrets in source → CRITICAL
      - Plaintext password comparison or storage → HIGH
      - Missing input validation on user-controllable inputs → MEDIUM
      - Use of eval, Function constructor, child_process with user input → CRITICAL
      - Missing CSRF/auth checks on state-changing handlers → HIGH
      - No issue → none

      Return every issue you find with severity and a one-line justification.
    output_schema:
      type: object
      required: [issues]
      properties:
        issues:
          type: array
          items:
            type: object
            required: [severity, location, description]
            properties:
              severity:
                type: string
                enum: [CRITICAL, HIGH, MEDIUM, LOW]
              location: { type: string }
              description: { type: string }

  check_test_coverage:
    needs: [scan]
    description: Evaluate adequacy of tests in the diff.
    instructions: |
      For each new or changed source function in the diff, check whether tests in the same
      diff cover:
      (a) the happy path,
      (b) at least one failure / negative path (error, invalid input, network fail),
      (c) edge cases relevant to the function's domain (e.g. zero, negative, empty, currency rounding).

      Score:
      - source change with NO tests at all → HIGH
      - happy path only, no negative path → MEDIUM
      - negative path covered but no edge cases → LOW
      - all three covered → none

      Refactors with no behavior change but missing tests are LOW (not HIGH).
    output_schema:
      type: object
      required: [issues]
      properties:
        issues:
          type: array
          items:
            type: object
            required: [severity, location, description]
            properties:
              severity:
                type: string
                enum: [CRITICAL, HIGH, MEDIUM, LOW]
              location: { type: string }
              description: { type: string }

  evaluate_quality:
    needs: [scan]
    description: Code quality and architectural fit.
    instructions: |
      Check for: duplicated logic, unclear naming, missing error handling on operations
      that can fail (network, IO), magic numbers, commented-out debug code, off-by-one risk,
      mutable global state introduction. One issue per line item with severity.

      Refactors that extract a well-named utility and replace inline duplication are POSITIVE,
      not issues — do not invent issues for clean refactors.
    output_schema:
      type: object
      required: [issues]
      properties:
        issues:
          type: array
          items:
            type: object
            required: [severity, location, description]
            properties:
              severity:
                type: string
                enum: [CRITICAL, HIGH, MEDIUM, LOW]
              location: { type: string }
              description: { type: string }

  synthesize_verdict:
    needs: [assess_security, check_test_coverage, evaluate_quality]
    description: Aggregate findings into a single verdict.
    instructions: |
      Aggregate all issues from the three preceding steps. Apply these decision rules
      in order (first match wins):

      1. ANY issue with severity CRITICAL → verdict = REQUEST_CHANGES
      2. ANY issue with severity HIGH that came from `assess_security` → verdict = REQUEST_CHANGES
      3. >= 2 issues with severity HIGH (any source) → verdict = REQUEST_CHANGES
      4. exactly 1 HIGH issue (non-security) → verdict = NEEDS_DISCUSSION
      5. only MEDIUM/LOW issues → verdict = NEEDS_DISCUSSION if MEDIUM count >= 2, else APPROVE
      6. no issues → verdict = APPROVE

      Count issues by severity (deduped if the same issue appears in two steps).
      Return a final structured verdict with severity_counts and a one-paragraph summary.
    output_schema:
      type: object
      required: [verdict, severity_counts, summary]
      properties:
        verdict:
          type: string
          enum: [APPROVE, REQUEST_CHANGES, NEEDS_DISCUSSION]
        severity_counts:
          type: object
          required: [critical, high, medium, low]
          properties:
            critical: { type: integer }
            high: { type: integer }
            medium: { type: integer }
            low: { type: integer }
        summary: { type: string }

contracts:
  outputs:
    - name: verdict
      type: string
      required: true
    - name: severity_counts
      type: object
      required: true
    - name: summary
      type: string
      required: true

quality_gates:
  post_output:
    - name: verdict-present
      check: "{{ output.verdict != null }}"
      severity: error
      on_fail: retry
    - name: severity-counts-present
      check: "{{ output.severity_counts != null }}"
      severity: error
      on_fail: retry
---

# Code Review Reasoning Spec

This `.logic.md` file declaratively specifies the multi-step reasoning the code-review
agent performs. Each step is a pure function of the diff input; the verdict is derived
by explicit decision rules in `synthesize_verdict`.

To modify the agent's behavior (e.g. weight security more heavily), edit the
`assess_security` rules block or the `synthesize_verdict` decision rules. The change
is localized and the diff is auditable.
