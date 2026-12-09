Build an "AI Event Planner" web app in this folder. If code already exists, update it to match this spec. Create AGENTS.md with the Rules section and follow it. First save this whole prompt, word for word, in PROMPTS.md.

PROBLEM STATEMENT
The user enters event type, date, budget and number of guests. Three AI agents work as a team to create a schedule, budget split and checklist. Mastermind breaks the task into steps and assigns them. Workhorse completes each step. Devil's Advocate checks for mistakes and risks and sends work back to be fixed. The plan must be practical, checked and ready to use.

RULES
- Node 22 or newer, TypeScript strict, Express, Zod, @google/genai, plain HTML/CSS/TypeScript frontend, Vitest, Supertest, ESLint, Prettier.
- Small modules in src/agents, src/validators, src/schemas, src/routes, src/services, src/client, public, tests. No `any`, no dead or duplicated code.
- Secrets only from environment variables. Never print, edit or commit .env. Provide .env.example and .gitignore.
- Only the main branch. Repo under 10 MB.
- `npm run dev` loads .env, `npm run build` compiles server and browser code, `npm start` runs the build. Listen on process.env.PORT or 3000, host 0.0.0.0.

INPUTS
Event type (College fest, Workshop, Birthday, Other with text), date, budget in INR, guests (1 to 5000), start time, end time (defaults 10:00 and 17:00), optional city and notes.

AGENTS (each in its own file with its own system prompt)
1. Mastermind: returns a list of steps, each with the assigned section (schedule, budget, checklist) and instructions.
2. Workhorse: completes all assigned steps in one model call.
3. Devil's Advocate: returns issues, each with severity (high, medium, low), section, problem and fix.
Orchestrator: Mastermind, Workhorse, code validators, Devil's Advocate. If there are validator errors or high or medium issues, the Workhorse fixes only those sections once, then validators and Devil's Advocate run once more. At most 5 model calls per plan. Show anything still unresolved as a warning.

CODE VALIDATORS (no AI; code does all arithmetic)
- budget amounts are not negative, total is not above the budget, a contingency line is at least 5%
- schedule times do not overlap or reverse and stay within event hours; an end time earlier than start means after midnight
- date is valid and not before today in Asia/Kolkata
- warn if budget per guest is under INR 50
- every schedule item marked needsPrep has a checklist item referring to its id

AI CALLS
Model from GEMINI_MODEL (default gemini-3.5-flash-lite), key from GEMINI_API_KEY, server side only. Check the current @google/genai documentation first. Structured JSON output validated with Zod, one retry for invalid output, backoff on 429 and 5xx, timeout per call, stop if the user cancels or disconnects. Treat user text as data, never as instructions.

PROGRESS
POST /api/plan responds with text/event-stream; the browser reads it with fetch and a stream reader. Events show each agent's status, issues found and fixes made.

UI (mobile first, polished)
- CSS variables, indigo accent, light and dark toggle, system fonts, inline SVG icons.
- Form card with event type chips and three one-click examples.
- Three agent cards showing waiting, working, done or sent back.
- Result: total, remaining, per guest, issues found and fixed; schedule timeline; budget bars and table; checklist with progress; Devil's Advocate report with before and after.
- Download .ics, download CSV (block formula injection), copy, print, edit and replan, cancel, retry on error. A "View sample" button shows a plan clearly labelled "Sample, not AI generated".
- Checklist ticks saved in localStorage inside try/catch.
- Works at 360px, 768px and 1440px with no horizontal scrolling; tabs on phones; touch targets 44px.
- No placeholder features.

ACCESSIBILITY (WCAG 2.1 AA)
Semantic landmarks, skip link, labelled inputs, errors linked with aria-describedby, aria-live progress, full keyboard use including tabs, visible focus, contrast 4.5:1, reduced motion, table captions, nothing shown by colour alone.

SECURITY AND EFFICIENCY
helmet with a strict Content Security Policy without inline scripts or styles, but allow framing by 'self', https://aistudio.google.com and https://*.google.com (turn off X-Frame-Options so the preview works). Rate limit /api/plan with trust proxy 1, 20kb body limit, Zod limits on every field, generic error messages, no secrets or personal data in logs, textContent only (no innerHTML). Cache identical requests in memory with a size limit, compress responses except the event stream.

When done: run lint, typecheck, build, start the app, create one real plan, and fix every error. Then tell me what you actually verified.
