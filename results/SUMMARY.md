# Experiment Summary

Total runs across all (fixture × case): 60
Successful: 60
Failed: 0

## Determinism — verdict-label agreement (per fixture × case)

| Fixture | Case | Runs | OK | Modal verdict | Verdict agreement | Modal hash | Hash agreement | Unique full-hashes |
|---|---|---|---|---|---|---|---|---|
| auth-sql-injection | A | 10 | 10 | REQUEST_CHANGES | 100% | `35e7b9a8cd61c049` | 50% | 10 |
| auth-sql-injection | B | 10 | 10 | REQUEST_CHANGES | 100% | `6add964d258fef61` | 100% | 10 |
| feature-weak-tests | A | 10 | 10 | REQUEST_CHANGES | 100% | `2d2ee080a2f6ac95` | 60% | 10 |
| feature-weak-tests | B | 10 | 10 | NEEDS_DISCUSSION | 60% | `d44b4d051a2aa0e3` | 60% | 10 |
| clean-refactor | A | 10 | 10 | APPROVE | 100% | `685e02c55723d662` | 100% | 10 |
| clean-refactor | B | 10 | 10 | APPROVE | 100% | `685e02c55723d662` | 100% | 10 |

## Verdict distribution per (fixture × case)

| Fixture | Case | Verdicts |
|---|---|---|
| auth-sql-injection | A | REQUEST_CHANGES:10 |
| auth-sql-injection | B | REQUEST_CHANGES:10 |
| feature-weak-tests | A | REQUEST_CHANGES:10 |
| feature-weak-tests | B | NEEDS_DISCUSSION:6 / REQUEST_CHANGES:4 |
| clean-refactor | A | APPROVE:10 |
| clean-refactor | B | APPROVE:10 |

## Severity-count averages per (fixture × case)

| Fixture | Case | avg crit | avg high | avg med | avg low |
|---|---|---|---|---|---|
| auth-sql-injection | A | 3.00 | 1.70 | 1.40 | 0.60 |
| auth-sql-injection | B | 2.00 | 2.00 | 1.10 | 1.50 |
| feature-weak-tests | A | 0.00 | 3.20 | 2.70 | 1.50 |
| feature-weak-tests | B | 0.00 | 1.50 | 3.50 | 0.80 |
| clean-refactor | A | 0.00 | 0.00 | 0.10 | 2.20 |
| clean-refactor | B | 0.00 | 0.00 | 0.20 | 1.90 |

## Runtime per (fixture × case)

| Fixture | Case | avg ms | median ms |
|---|---|---|---|
| auth-sql-injection | A | 28707 | 27795 |
| auth-sql-injection | B | 103980 | 70234 |
| feature-weak-tests | A | 39496 | 38059 |
| feature-weak-tests | B | 81923 | 81396 |
| clean-refactor | A | 35174 | 33889 |
| clean-refactor | B | 86947 | 88311 |

## Aggregate — Case A vs Case B (averaged over fixtures)

| Metric | Case A (stock) | Case B (LOGIC.md) | Δ |
|---|---|---|---|
| Verdict agreement | 100% | 87% | -13% |
| Hash agreement (verdict + crit + high) | 70% | 87% | 17% |
| Avg run duration (ms) | 34459 | 90950 | 56491 |
