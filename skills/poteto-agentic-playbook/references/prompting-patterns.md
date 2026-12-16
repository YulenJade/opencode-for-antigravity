# Prompting Patterns

Reusable interaction templates for the Poteto Agentic Playbook. Copy them, adapt them, and keep them short.

## 1. Paraphrase Before Acting Template

Use this template before complex, ambiguous, or high-impact work. Keep the internal version for clear, low-risk tasks so execution stays fast.

```text
Goal: [Desired outcome in one sentence]
Constraints: [Time, budget, tools, compatibility, non-negotiables]
Success criteria: [Observable evidence that proves completion]
Non-goals: [What not to change or build]
Assumptions: [What I am inferring; mark uncertain items]
Planned outcome: [Short paraphrase of what I will deliver]
Confirmation gate: [Ask only if an assumption would change scope, cost, or risk; otherwise proceed]
```

Guidelines:

- Keep the paraphrase under 100 words unless the task is genuinely complex.
- Make success criteria observable: a passing check, a reviewable artifact, or a concrete runtime result.
- Surface contradictions and missing constraints before acting.
- Ask for correction only when a misunderstanding would materially change the outcome.
- On clear, low-risk tasks, paraphrase internally and proceed; do not add a confirmation pause.

## 2. Reverse Interview Single-Question Template

Ask exactly one question per turn. Choose the question whose answer most changes the plan, scope, or success criteria.

```text
Paraphrase: [One-sentence understanding of the goal]
Highest-leverage question: [One question only]
Why this matters: [Decision or plan branch it unlocks]
Default if unanswered: [Safe default, or "cannot proceed safely"]
```

Example:

```text
Paraphrase: You want the bot to route urgent support tickets to Slack.
Highest-leverage question: Which event should count as "urgent" — customer tier, SLA breach, or keyword?
Why this matters: It determines the routing rules and the test fixtures.
Default if unanswered: Route SLA breaches only; leave other rules off.
```

Checklist before sending:

- [ ] Ask one question only.
- [ ] Confirm the answer changes the plan, scope, or success criteria.
- [ ] Explain why the answer matters in one sentence.
- [ ] Offer a safe default when a default is acceptable.
- [ ] Stop when the next answer cannot materially change the outcome.

## 3. Vocabulary Bridging Example

When participants use vague or mismatched terms, define 3-5 precise domain terms before designing the workflow, bot, prompt, or API.

Template:

```text
Term — one-sentence operational definition — why it matters here.
```

Example for a reliable support bot:

- **Idempotency** — Repeating the same event produces one observable effect, not duplicates. It lets retries run without spamming customers.
- **Backpressure** — The system slows intake when downstream capacity is saturated. It prevents outages during ticket spikes.
- **Dead-letter queue** — A holding area for events that still fail after retries. It keeps failures visible and replayable.
- **Exactly-once handling** — The workflow behaves as if each event is processed once, usually through idempotency keys and deduplication. It sets the correctness target for retries.
- **Observability** — Logs, metrics, and traces that reveal what the bot did and why. It makes failures diagnosable.

Guidelines:

- Use 3-5 terms, no more.
- Define each term in one plain-language sentence.
- Reuse the exact terms in API names, workflow steps, prompts, and tests.
- Ask the user to confirm or replace terms before implementation when the domain is unfamiliar.

## 4. Bot Anti-Jobs List & Friction/Waste Audit Checklist

### Bot Anti-Jobs List

Record what the agent or bot must never do. Prefer short, testable rules tied to observed failure modes.

- Do not ask for information already present in context or files.
- Do not batch multiple questions in one turn.
- Do not take irreversible actions without explicit authorization.
- Do not claim success without evidence.
- Do not hide uncertainty or skipped verification.
- Do not add speculative features or unused options.
- Do not create abstractions for one-off tasks.
- Do not produce status noise instead of decisions and results.
- Do not route around explicit constraints.
- Do not use natural-language reminders when architecture, API design, or tests can enforce the behavior.

### Friction/Waste Audit Checklist

Run this audit after a workflow or bot interaction:

- [ ] Did the agent ask for facts already supplied?
- [ ] Did it ask more than one question at once?
- [ ] Did the user repeat context after a handoff?
- [ ] Did the workflow require avoidable manual copying or re-entry?
- [ ] Did an ambiguous term cause rework?
- [ ] Did the bot add unused options or speculative features?
- [ ] Did a "done" claim lack deterministic checks or runtime evidence?
- [ ] Did natural-language rules try to patch a structural or API problem?
- [ ] Did retries create duplicate side effects?
- [ ] Did logs or output expose noise instead of decisions?

Turn each recurring failure into an Anti-Job. Subtract any Anti-Job that never triggers and adds no clear protection.
