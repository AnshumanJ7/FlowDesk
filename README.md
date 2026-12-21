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
- [ ] **Milestone 4 (AI classification):** Durable asynchronous category suggestions, confidence review and agent confirmation
- [ ] **Milestone 5 (Priority and SLA policies):** Deterministic impact/urgency matrix, SLAs and configurable routing rules
- [ ] **Milestone 6 (Admin experience):** Policy configuration and operational reporting
- [ ] **Milestone 7 (Knowledge and copilot):** Knowledge base, grounded retrieval and agent assistance
- [ ] **Milestone 8 (Production readiness):** Deployment, observability, evaluation, security review and operational testing
