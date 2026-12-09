# AI Event Planner

## Problem Statement

Planning an event requires coordinating an interdependent schedule, INR budget split, and preparation checklist while avoiding timing overlaps, missing contingency buffers, and unaddressed logistical risks. **AI Event Planner** solves this by coordinating three specialized AI agents (**Mastermind**, **Workhorse**, and **Devil's Advocate**) with deterministic code validators and a browser-side **Devil's Stress Test** so every generated plan is practical, mathematically verified, and ready to execute.

## Devil's Stress Test

Every generated or sample plan is evaluated in the browser using deterministic, zero-AI TypeScript calculators ([src/validators/stressTest.ts](src/validators/stressTest.ts)) across four disruption scenarios, summarized as a circular **Resilience score out of 4**:

1. **25% More Guests** — Scales `perGuest` budget lines by 25%, computes any INR shortfall, and reports the maximum guest capacity the budget can sustain.
2. **20% Less Budget** — Compares allocated spend against a 20% budget cut and identifies which non-contingency lines can be trimmed to cover the shortfall.
3. **60-Minute Late Start** — Shifts the schedule by 60 minutes (supporting midnight-wrapping events) and lists every slot running past the event end time.
4. **Rain & Weather** — Lists all `outdoor` schedule items and their `backupPlan`s, failing any outdoor slot without rain coverage.

## Three-Agent Architecture & Validation Loop

```mermaid
flowchart LR
  U["User Event Input (Zod Validated)"] --> M["1. Mastermind (Steps by Section)"]
  M --> W["2. Workhorse (Schedule, Budget, Checklist)"]
  W --> CV1["Code Validators (No AI: INR, Hours, IST Date, Prep IDs)"]
  CV1 --> DA1["3. Devil's Advocate (Audit Pass 1)"]
  DA1 -->|No errors & no High/Med issues| OUT["Final Plan + SSE Complete"]
  DA1 -->|Errors or High/Med issues| WF["4. Workhorse Targeted Fix (1x Only)"]
  WF --> CV2["Code Validators (Pass 2)"]
  CV2 --> DA2["5. Devil's Advocate (Audit Pass 2)"]
  DA2 -->|Remaining items -> Warnings| OUT
```

- **Max 5 model calls per plan**: Mastermind (1), Workhorse (1), Devil's Advocate Pass 1 (1), optional Workhorse targeted fix for failing/high/medium sections only (1), and Devil's Advocate Pass 2 (1).
- **Deterministic Code Validators** ([src/validators/planValidators.ts](src/validators/planValidators.ts)): Verify non-negative INR amounts, total `<= budgetInr`, contingency `>= 5%`, no schedule overlaps/reversals within event hours (supporting after-midnight `endTime < startTime`), valid non-past `Asia/Kolkata` dates, `< INR 50` per-guest warnings, `outdoor` `backupPlan` presence, and `needsPrep` -> checklist `relatedScheduleId` links.
- **Live SSE Progress**: `POST /api/plan` streams `text/event-stream` updates consumed by the browser via `fetch` + `ReadableStream` (`getReader()`), rendering agent status cards and live conversation bubbles.

## Setup & Commands

1. Copy `.env.example` to `.env` and configure:
   - `GEMINI_API_KEY` (required for AI plan generation)
   - `GEMINI_MODEL` (optional, defaults to `gemini-3.5-flash-lite`)
   - `PORT` (optional, defaults to `3000`, bound on `0.0.0.0`)
2. Install dependencies:
   ```sh
   npm install
   ```
3. Run in development (compiles browser TypeScript and loads `.env`):
   ```sh
   npm run dev
   ```
4. Build and run production output:
   ```sh
   npm run build
   npm start
   ```

## Tests & CI

- Unit & API test suites (Vitest + Supertest with mocked `@google/genai` client):
  ```sh
  npm test
  npm run test:coverage
  ```
- Code quality checks:
  ```sh
  npm run format:check
  npm run lint
  npm run typecheck
  ```
- Continuous Integration runs formatting, lint, typecheck, coverage tests, and build on pushes and pull requests to `main` via [.github/workflows/ci.yml](.github/workflows/ci.yml).

## Deployment

A multi-stage [Dockerfile](Dockerfile) (Node 22 Alpine, non-root `node` user, excluded build artifacts via [.dockerignore](.dockerignore)) is included:

```sh
docker build -t ai-event-planner .
docker run --rm -p 3000:3000 -e GEMINI_API_KEY=your_key ai-event-planner
```

## Live URL

No public hosted deployment URL is provisioned in this repository; the local server listens on `http://0.0.0.0:3000` (`http://localhost:3000`).

## Limitations

- Plan caching ([src/services/planCache.ts](src/services/planCache.ts)) and checklist ticks (`localStorage`) are volatile/local rather than backed by a database.
- At most one targeted fix pass (5 model calls total) runs per request; unresolved risks after Pass 2 are surfaced explicitly as warnings.
- AI plan generation requires a valid `GEMINI_API_KEY` at runtime (the static `"View sample"` preview works offline without an API key).
- Per-IP rate limiting is enabled on `/api/plan` with `trust proxy 1`.

## Evaluation Criteria Mapping

| Criterion                       | Implementation Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Code Quality**                | Strict TypeScript ([tsconfig.json](tsconfig.json), [tsconfig.server.json](tsconfig.server.json), [tsconfig.client.json](tsconfig.client.json)), ESLint + Prettier ([eslint.config.js](eslint.config.js), [.prettierrc](.prettierrc)), modular separation across `src/agents/`, `src/validators/`, `src/schemas/`, `src/routes/`, `src/services/`, and `src/client/`.                                                                                                                                                                                                                                                                                                              |
| **Security**                    | Helmet CSP without inline scripts/styles, framing allowed for `'self'`, `https://aistudio.google.com`, `https://*.google.com`, `xFrameOptions: false`, `20kb` body limit, `trust proxy 1` rate limiter, API 404 isolation ([src/app.ts](src/app.ts)), Zod field limits ([src/schemas/eventInput.ts](src/schemas/eventInput.ts)), prompt-data isolation ([src/agents/promptData.ts](src/agents/promptData.ts)), `textContent`-only DOM rendering ([src/client/dom.ts](src/client/dom.ts), [src/client/renderResult.ts](src/client/renderResult.ts)), CSV formula-injection neutralization ([src/client/exporters.ts](src/client/exporters.ts)), non-root [Dockerfile](Dockerfile). |
| **Efficiency**                  | Bounded 50-entry LRU request cache ([src/services/planCache.ts](src/services/planCache.ts)), HTTP compression excluding `/api/plan` SSE ([src/app.ts](src/app.ts)), targeted section-only fix schema ([src/agents/workhorse.ts](src/agents/workhorse.ts)), `AbortSignal` disconnect/cancel propagation ([src/routes/plan.ts](src/routes/plan.ts), [src/services/geminiClient.ts](src/services/geminiClient.ts)), lightweight zero-dependency CSS/TS frontend.                                                                                                                                                                                                                     |
| **Testing**                     | Mocked `@google/genai` unit/integration tests covering validators ([tests/validators.test.ts](tests/validators.test.ts)), Devil's Stress Test ([tests/stressTest.test.ts](tests/stressTest.test.ts)), orchestrator passes/fixes/failures ([tests/orchestrator.test.ts](tests/orchestrator.test.ts)), Gemini retries/backoff/aborts ([tests/geminiClient.test.ts](tests/geminiClient.test.ts)), `.ics`/CSV exports ([tests/exporters.test.ts](tests/exporters.test.ts)), HTTP/SSE/CSP/rate-limit ([tests/api.test.ts](tests/api.test.ts)), CI workflow ([.github/workflows/ci.yml](.github/workflows/ci.yml)).                                                                     |
| **Accessibility**               | WCAG 2.1 AA landmarks, skip link, native `<dialog>` shortcuts, `aria-invalid`/`aria-describedby` sync ([src/client/validation.ts](src/client/validation.ts)), `aria-live` progress/toasts ([src/client/toast.ts](src/client/toast.ts), [public/index.html](public/index.html)), keyboard tabs, `4.5:1+` light/dark contrast, `prefers-reduced-motion`, 44px touch targets ([public/styles.css](public/styles.css)).                                                                                                                                                                                                                                                               |
| **Problem Statement Alignment** | Three-agent team ([src/agents/mastermind.ts](src/agents/mastermind.ts), [src/agents/workhorse.ts](src/agents/workhorse.ts), [src/agents/devilsAdvocate.ts](src/agents/devilsAdvocate.ts)), orchestrator ([src/services/orchestrator.ts](src/services/orchestrator.ts)), SSE progress ([src/routes/plan.ts](src/routes/plan.ts)), Devil's Stress Test ([src/validators/stressTest.ts](src/validators/stressTest.ts)), `.ics`/CSV/copy/print/sample UI ([src/client/main.ts](src/client/main.ts)).                                                                                                                                                                                  |
