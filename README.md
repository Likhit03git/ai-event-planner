# AI Event Planner

A multi-agent event planning web app built with Node.js, TypeScript, Express, Zod, and `@google/genai`. Three specialized AI agents (**Mastermind**, **Workhorse**, and **Devil's Advocate**) collaborate over live Server-Sent Events (`POST /api/plan`) to produce a validated schedule, INR budget split, and preparation checklist.

## Devil's Stress Test

Every generated (or sample) plan is automatically stress-tested in the browser using deterministic, zero-AI TypeScript validators ([stressTest.ts](src/validators/stressTest.ts)) across four real-world disruption scenarios, summarized as a **Resilience score out of 4**:

1. **25% More Guests** — Scales `perGuest` budget lines by 25%, calculates any INR shortfall, and reports the maximum guest capacity the budget can sustain.
2. **20% Less Budget** — Compares total allocated spend against a 20% budget cut and identifies which non-contingency lines can be trimmed to cover the shortfall while keeping the contingency buffer intact.
3. **60-Minute Late Start** — Shifts the schedule by 60 minutes (including midnight-wrapping events) and lists every item running past the event end time.
4. **Rain & Weather** — Checks every `outdoor` schedule item for a documented `backupPlan` and flags any outdoor slot missing rain coverage.

Each scenario card displays a **Survives** or **Breaks** badge (with icon + label), exact computed figures, and concrete **"How to survive"** guidance, and is included in the sample plan, clipboard copy, and print view.

## Architecture

- `src/agents/` — `mastermind.ts`, `workhorse.ts`, `devilsAdvocate.ts` (each with dedicated `systemInstruction` and structured JSON output).
- `src/validators/` — `dateTime.ts`, `planValidators.ts`, `stressTest.ts` (deterministic arithmetic, schedule/Asia-Kolkata date checks, and stress-test calculators).
- `src/schemas/` — Zod schemas for input validation and structured AI outputs.
- `src/services/` — `geminiClient.ts`, `orchestrator.ts` (at most 5 model calls per plan), `planCache.ts`.
- `src/routes/` & `src/app.ts` — Express server with Helmet CSP, rate limiting, compression (excluding SSE), and 20 KB body limits.
- `src/client/` & `public/` — Plain HTML, CSS, and TypeScript frontend (WCAG 2.1 AA, light/dark toggle, `.ics`/CSV/copy/print exports, `localStorage` checklist persistence).

## Setup & Commands

1. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-3.5-flash-lite`, and `PORT`, default `3000`).
2. Install dependencies: `npm install`
3. Development: `npm run dev`
4. Checks & tests: `npm run lint`, `npm run typecheck`, `npm test`
5. Production build & run: `npm run build` then `npm start`
