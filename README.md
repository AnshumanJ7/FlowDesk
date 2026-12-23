# FlowDesk — IT Service Desk & Workflow Automation System

FlowDesk is an internal IT Service Management (ITSM) web application inspired by enterprise platforms like ServiceNow. It centralizes employee IT issue reporting, automated team/agent ticket routing, lifecycle enforcement, and activity tracking.

## Tech Stack (MVP)

- **Frontend:** React, Vite, JavaScript, Tailwind CSS, React Router, TanStack Query
- **Backend:** Node.js, Express.js (JavaScript), Zod, bcryptjs, JWT (`HttpOnly` cookies)
- **Database:** PostgreSQL, Prisma ORM
- **Testing:** Vitest, Supertest

## Project Structure

```text
Flowdesk/
├── docker/postgres/ # PostgreSQL init SQL (creates flowdesk_test alongside flowdesk_dev)
├── server/          # Express REST API, Prisma schema & backend tests
├── client/          # React + Vite SPA
├── docker-compose.yml
├── package.json     # Root dev orchestration scripts
├── AGENTS.md        # Engineering conventions and agent guidelines
└── README.md
```

## Prerequisites

- Node.js 20+ and npm
- Docker Desktop (for local PostgreSQL)

## Local Setup (Milestone 0)

1. **Copy environment templates:**
   ```powershell
   Copy-Item server\.env.example server\.env
   Copy-Item client\.env.example client\.env
   ```
2. **Install dependencies (root, server, and client):**
   ```powershell
   npm install
   npm --prefix server install
   npm --prefix client install
   ```
3. **Start PostgreSQL (ensure Docker Desktop is running):**
   ```powershell
   docker compose up -d
   ```
4. **Run database migrations & seed starter data:**
   ```powershell
   npm --prefix server run db:migrate
   npm --prefix server run db:seed
   ```
   *(Starter dev accounts, password `Password123!`: `admin@flowdesk.local`, `alice.hw@flowdesk.local`, `bob.sw@flowdesk.local`, `carol.net@flowdesk.local`, `employee@flowdesk.local`.)*
5. **Run both backend and frontend concurrently:**
   ```powershell
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend Health API: `http://localhost:5000/api/health`
6. **Run backend integration tests (requires `flowdesk_test` migrated):**
   ```powershell
   $env:DATABASE_URL="postgresql://flowdesk:flowdesk_dev_password@localhost:5432/flowdesk_test?schema=public"
   npm --prefix server run db:migrate:deploy
   npm test
   ```

## Roadmap

- [x] **Milestone 0 (Part 1):** Root config & Express backend foundation
- [x] **Milestone 0 (Part 2):** PostgreSQL Docker Compose & React + Vite + Tailwind frontend skeleton
- [x] **Milestone 1 (Backend):** Database schema, migration, seed, cookie-based Auth/RBAC & Users/Teams/Categories APIs
- [x] **Milestone 1 (Frontend foundation):** Cookie-backed login/register, session restoration, protected routes, role-aware navigation and application shell
- [x] **Ticket backend foundation:** Ticket creation, least-loaded auto-assignment, filtering, search, pagination, lifecycle, assignment, comments and activity APIs
- [x] **Milestone 2 (Employee experience):** Employee dashboard, ticket creation, own-ticket list/detail and public comments UI
- [x] **Milestone 3 (Agent workbench foundation):** Agent queues, assignment, categorization, prioritization, lifecycle controls, internal notes and activity timeline UI
- [x] **Milestone 2.1 (AI intelligence):** Server-side OpenAI classification, durable PostgreSQL jobs, validation, retries, agent review and deterministic priority
- [x] **Milestone 2.2 (SLA automation):** Priority-based elapsed-time targets, pause/resume, deadlines, breach monitoring and admin policy API
- [x] **Milestone 2.3 (Evaluation and operations):** Admin classification metrics, manually labelled evaluation records, token/cost estimates and SLA dashboard indicators
- [ ] **Milestone 7 (Knowledge and copilot):** Knowledge base, grounded retrieval and agent assistance
- [ ] **Milestone 8 (Production readiness):** Deployment, observability, evaluation, security review and operational testing

## M2 AI and SLA operation

Apply additive schema changes and regenerate the Prisma client from the `server` directory:

```powershell
npm --prefix server run db:migrate:deploy
npm --prefix server run db:generate
```

Set `GEMINI_API_KEY` only in `server/.env` or the backend's secret environment. `GEMINI_MODEL` defaults to `gemini-3.8-flash`. Ticket creation still succeeds if the key is not configured; the classification job records a safe terminal failure. Optional settings include `GEMINI_TIMEOUT_MS`, `GEMINI_MAX_OUTPUT_TOKENS`, `CLASSIFICATION_MAX_ATTEMPTS`, `CLASSIFICATION_REVIEW_THRESHOLD`, and `GEMINI_INPUT_PRICE_PER_MILLION` / `GEMINI_OUTPUT_PRICE_PER_MILLION` for estimated cost. Pricing values default to zero and should be set from current Google pricing for the configured model.

Classification work is stored with ticket creation in PostgreSQL. A backend worker claims one job with `FOR UPDATE SKIP LOCKED`, retries with bounded exponential backoff, and reclaims stale processing jobs after restart. AI predictions remain separate from the confirmed ticket category. Agents accept, reject, or correct results in the ticket detail view. Impact and urgency use LOW, MEDIUM, HIGH levels. The deterministic priority matrix is:

| Impact | Urgency LOW | Urgency MEDIUM | Urgency HIGH |
| --- | --- | --- | --- |
| LOW | LOW | LOW | MEDIUM |
| MEDIUM | LOW | MEDIUM | HIGH |
| HIGH | MEDIUM | HIGH | CRITICAL |

SLA targets are elapsed minutes, not business hours. Defaults by priority (first response / resolution) are CRITICAL 15/240, HIGH 60/480, MEDIUM 240/1440, and LOW 480/2880. PENDING pauses both clocks; leaving PENDING adds paused elapsed seconds to the deadlines. First public agent response records the response time. Resolution and closure complete the SLA record; reopening a resolved ticket resumes the existing resolution target. Admin policy reads and updates are available at `/api/sla/policies`. Breaches create internal ticket activity records for the responsible support scope and admins; no external notification provider is configured.

Admins can review `/api/ai/metrics` and submit manual category labels to `/api/ai/evaluations/:classificationId`. Category accuracy is reported only after at least 10 manually labelled results; smaller samples show `null`. Mocked provider behavior is covered by backend workflow tests; a real request requires an API key and billable API access.

## M3 Knowledge Base and Agent Copilot

Agents and admins can browse published knowledge articles at `/knowledge`. Agents can save their own drafts; admins can publish or archive articles. Copilot suggestions on agent/admin ticket details retrieve published article chunks and accessible resolved tickets, excluding internal comments. The Gemini embedding model is configured by `GEMINI_EMBEDDING_MODEL` (default `gemini-embedding-001`). Article vectors are stored as PostgreSQL JSONB and cosine-ranked in the application so M3 does not require a pgvector extension; lexical matching remains available when embedding calls fail. Copilot drafts are placed into the existing reply composer only after an agent chooses “Use draft”; sending remains an explicit separate action.

Knowledge APIs are `GET/POST /api/knowledge`, `GET/PATCH /api/knowledge/:id`, `POST /api/knowledge/:id/publish`, and `POST /api/knowledge/:id/archive`. Copilot suggestions are requested with `POST /api/copilot/tickets/:ticketId` and an optional `{ "question": "..." }` body.

Apply the additive M3 migration with `npm --prefix server run db:migrate:deploy`, then regenerate Prisma with `npm --prefix server run db:generate`.

## Deployment preparation (Vercel, Render and Neon)

Deploy the Vite frontend from the `client` directory. Vercel serves the SPA at the project origin and rewrites `/api/*` to the Render service using the Vercel project environment variable `RENDER_API_ORIGIN` (the HTTPS Render origin without a trailing slash). The frontend uses same-origin `/api` requests in production and keeps the localhost API default for Vite development. The Vercel routes preserve static files and send other paths to `index.html` for React Router deep links.

Set Render's `CLIENT_URL` to the canonical production Vercel origin. Browser requests keep that origin through Vercel's external rewrite, so the backend CORS and CSRF checks continue to allow only the configured frontend origin. Authentication remains in an HttpOnly, Secure, SameSite=Lax cookie. Do not set `SameSite=None` for this same-origin proxy setup.

For Neon, set Render's `DATABASE_URL` to the pooled connection string and `DIRECT_URL` to the direct connection string. Prisma Client uses `DATABASE_URL`; Prisma CLI migrations use `DIRECT_URL`. Apply migrations with `npm run db:migrate:deploy` from the `server` directory (Render pre-deploy command). Never run `db:migrate` or `db:seed` against production.

After production migrations, a fresh database needs the triage baseline before category-free employee ticket creation can work. Run this one-time safe, repeatable bootstrap from a shell/job configured with the intended production `DATABASE_URL`:

```powershell
npm --prefix server run db:bootstrap:triage
```

The bootstrap creates only a missing `IT Service Desk` team and/or active `General IT Support / Unclassified` category mapped to that team. It never creates users or sample tickets and never updates existing records. If the existing triage category is inactive or mapped to another team, it stops and reports a conflict for manual review. Do not use the full development `db:seed` script in production.

### Create a separate first production administrator

To create a new Admin without changing any existing account, run the command in a PowerShell session whose `DATABASE_URL` is securely configured for the intended production database. Do not place the database URL or password in the command line:

```powershell
npm --prefix server run db:create-first-admin -- --name "FlowDesk Administrator" --email "admin@your-company.example"
```

Replace the name and email with the new Admin's details. The command then prompts twice for a password with terminal echo disabled; the password is never a command argument. It applies the same name, email and password validation as employee registration, hashes the password with bcrypt, and creates one active `ADMIN` only if the email is unused and no active Admin already exists. It fails safely on a duplicate or concurrent attempt. Existing employee, agent and admin records are not modified. After success, log in with the new account and verify `/api/auth/me` returns role `ADMIN` and that the Admin user-management page is available.

The older `db:promote-first-admin` command remains available for an explicitly requested role conversion, but it is not used to create this separate account.
