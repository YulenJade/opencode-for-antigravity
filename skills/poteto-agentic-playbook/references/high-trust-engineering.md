# High-Trust Engineering

Use this reference only for coding tasks. The goal is to make correct behavior the path of least resistance and to prevent repeated agent mistakes with the highest-leverage layer available.

## Inverted Pyramid of Trust

Order trust from highest to lowest leverage:

1. **Architecture / API cleanliness** — Make invalid states unrepresentable; put behavior behind clear interfaces, types, and ownership boundaries.
2. **Deterministic checks** — Lint, type-check, unit tests, contract tests, schema validation, and CI gates.
3. **Runtime verification** — Integration, smoke, browser/CLI, end-to-end, and production-like checks that prove the system actually works.
4. **Natural language rules** — Prompt instructions, code review comments, contributor docs, and style guidance.

Use the first layer that can prevent recurrence. Do not jump to prose when a structural fix or test can enforce the behavior.

### Trust Checklist

- [ ] Can an architecture/API change make the mistake impossible or obvious?
- [ ] Is the API/type boundary clean enough that callers cannot misuse it accidentally?
- [ ] Does a deterministic check fail before the bug reaches runtime?
- [ ] Does a test reproduce the mistake at the narrowest useful level?
- [ ] Does runtime verification cover the actual user path and integration boundary?
- [ ] Is natural-language guidance added only after higher layers are considered?
- [ ] Is "done" backed by named evidence: command output, test result, trace, or reviewed artifact?
- [ ] Are skipped verifications marked "未执行" with the next reproducible command?

## Decision Tree for Handling Agent Mistakes

Start at step 1. Fix the first layer that prevents recurrence, then stop once the mistake is adequately blocked.

```text
Agent makes a mistake
│
├─ 1. Can architecture/API/type changes make the mistake impossible or hard to express?
│  ├─ Yes → Fix the boundary, type, schema, or API; add the smallest follow-up check.
│  └─ No  → Go to step 2.
│
├─ 2. Can lint/type/test/schema/CI catch it deterministically?
│  ├─ Yes → Add or tighten the deterministic check; verify it fails before the fix and passes after.
│  └─ No  → Go to step 3.
│
├─ 3. Does the failure require runtime/integration verification to catch?
│  ├─ Yes → Add a smoke, integration, or end-to-end check, or a reproducible runtime probe; record evidence.
│  └─ No  → Go to step 4.
│
└─ 4. Add a natural-language rule as the last resort.
   └─ Update the prompt, AGENTS.md, code comments, or reviewer checklist; link it to the underlying evidence.
```

## Rules for Preventing Recurrence

- Prefer deleting or simplifying code over adding another rule.
- When adding a test, confirm it fails for the original mistake and passes after the fix.
- Put each rule as close as possible to the failure point: type system first, test second, prose last.
- Treat a repeated agent mistake as evidence that the interface is unclear, not merely as a prompting problem.
- Name the verification command and its result in every completion report.
- Keep natural-language rules short and specific; link them to the structural check or test that now enforces them.

## Evidence Standard for "Done"

A valid completion claim names:

1. What changed, including file paths.
2. The verification command or check that was run.
3. The observed result.
4. The exact label "未执行" and the next reproducible command when verification was not run.
