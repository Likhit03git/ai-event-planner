# Agent Rules

- Node 22 or newer, TypeScript strict, Express, Zod, @google/genai, plain HTML/CSS/TypeScript frontend, Vitest, Supertest, ESLint, Prettier.
- Small modules in `src/agents`, `src/validators`, `src/schemas`, `src/routes`, `src/services`, `src/client`, `public`, `tests`. No `any`, no dead or duplicated code.
- Secrets only from environment variables. Never print, edit or commit `.env`. Provide `.env.example` and `.gitignore`.
- Only the `main` branch. Repo under 10 MB.
- `npm run dev` loads `.env`, `npm run build` compiles server and browser code, `npm start` runs the build. Listen on `process.env.PORT` or `3000`, host `0.0.0.0`.
