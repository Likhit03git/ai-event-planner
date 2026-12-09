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


---

Add this prompt to PROMPTS.md. Add one standout feature, "Devil's Stress Test", without breaking anything that works.

Extend the schemas and Workhorse output: each budget line has perGuest (true or false); each schedule item has outdoor (true or false) and backupPlan (required if outdoor).

In src/validators/stressTest.ts write pure typed functions, with no AI calls, used by the browser:
1. 25% more guests: scale per-guest lines; report the shortfall and the maximum guests the budget can take.
2. 20% less budget: report the shortfall and which non-contingency lines could be trimmed to cover it.
3. 60 minute late start: shift the schedule; list items that run past the end time.
4. Rain: list outdoor items and their backup plans; fail any without one.

UI: a "Devil's Stress Test" section in the result with four scenario cards. Each shows Survives or Breaks (icon and text, not colour only), the exact numbers, and "How to survive" advice computed by code. Show a Resilience score as scenarios survived out of 4. Keyboard accessible, announced with aria-live, works at 360px. Include it in the sample plan, copy and print.

Add unit tests for every scenario including edge cases (no per-guest lines, zero shortfall, midnight events). Describe the feature in the README near the top. Run lint, typecheck, tests and build, then try it in the browser.


---

Add this prompt to PROMPTS.md. Restyle only the CSS and markup structure. Do not change any logic, and keep every test passing.

Style: modern glassmorphism, like a premium 2026 app.
- Background: a dark gradient mesh (deep indigo, violet and teal blobs) made with CSS radial gradients, plus two slowly floating blurred orbs. Light theme gets a soft pastel version of the same mesh.
- Cards: translucent panels with backdrop-filter blur(16px) and saturate(140%), a 1px light border, a subtle inner highlight, soft layered shadow and 20px radius. Add an @supports not (backdrop-filter) fallback with a solid background.
- Panels that hold text must have a background opaque enough that text keeps contrast of at least 4.5:1 in both themes. Verify with real numbers.
- Hero: large headline with a gradient text accent (with a solid colour fallback) and a short subtitle.
- Buttons: gradient primary with glow on hover, a pressed state, a focus ring that is clearly visible; pill-shaped event type chips with a selected state shown by icon as well as colour.
- Agent cards: animated status ring or pulse while working, a check icon when done, a "sent back" icon when rejected.
- Budget bars: animated fill on load; timeline with a glowing vertical line and dots; checklist ticks with a smooth check animation; tabs with a sliding indicator.
- Micro-interactions: cards rise slightly on hover, results fade in one after another, a short confetti-free success pulse on completion.
- All animation must stop under prefers-reduced-motion. Keep it lightweight: no external fonts, images or libraries, no animated blur on large areas, and a small CSS file.
- Keep the Content Security Policy strict: no inline styles or scripts.
Test at 360px, 768px and 1440px in light and dark. Fix any overflow, unreadable text or slow animation. Run lint, tests and build.


---

Add this prompt to PROMPTS.md. Add the premium touches below with plain CSS and small TypeScript modules. No libraries, no external assets, strict Content Security Policy, and no change to existing logic. Every effect must stop under prefers-reduced-motion and must never hide content or hurt contrast.

1. Bento grid result: on desktop, the result is a grid of tiles of different sizes (summary, schedule, budget, checklist, stress test, report); on phones it becomes one column.
2. Summary numbers count up smoothly (use requestAnimationFrame, final value set in text for screen readers, aria-hidden on the animation).
3. Spotlight hover: a soft glow follows the pointer inside each card, using CSS custom properties updated from a pointermove handler. Disabled on touch.
4. Skeleton loaders: shimmering placeholders while agents work, replaced by real content.
5. Agent "conversation" view: a live feed in the working screen where each agent's message appears like a chat bubble with its icon and name (Mastermind: plan, Workhorse: draft, Devil's Advocate: objection) so the user sees them argue and agree.
6. Stress Test visuals: a circular resilience gauge (SVG) and a before and after budget bar for each scenario.
7. Toasts for copy, download and errors, announced with aria-live.
8. Smooth theme switch with the system preference as default; remember choice in localStorage in try/catch.
9. Sticky mini header with progress while scrolling a long result; a "Back to top" button.
10. Empty and error states with an inline SVG illustration and a clear action.
11. Page title and favicon (inline SVG data URL allowed in the policy) and social preview meta tags.
12. Keyboard shortcuts: "?" opens a shortcuts dialog (focus trapped, Escape closes), "n" starts a new plan. Ignore shortcuts while typing in a field.

Test at 360px, 768px and 1440px, keyboard only and with reduced motion on. Run lint, tests and build, then fix anything broken.


---

Add this prompt to PROMPTS.md.
1. Open the app in the browser and test every button at 360px and 1440px, including keyboard only, a past date, budget 500 for 1000 guests, double submit and cancel. Fix all bugs.
2. Add tests with the Gemini client mocked: all validators, orchestrator (passes, gets fixed, still failing), invalid JSON, input validation, security headers, .ics and CSV. Add test and coverage scripts and a GitHub Actions workflow. All must pass.
3. Add a multi-stage Dockerfile with a non-root user and a .dockerignore.
4. Write README.md: problem, three agents with a Mermaid diagram, validation loop, setup, tests, deployment, live URL, limitations, and a table mapping Code Quality, Security, Efficiency, Testing, Accessibility and Problem Statement Alignment to real files. Claim only what exists.
5. Review the repo as a strict judge on those six criteria and fix the biggest weaknesses.
