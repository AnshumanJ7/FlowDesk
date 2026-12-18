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
4. **Generate Prisma Client:**
   ```powershell
   npm --prefix server run db:generate
   ```
5. **Run both backend and frontend concurrently:**
   ```powershell
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend Health API: `http://localhost:5000/api/health`
6. **Run backend tests:**
   ```powershell
   npm test
   ```

## Roadmap

- [x] **Milestone 0 (Part 1):** Root config & Express backend foundation
- [x] **Milestone 0 (Part 2):** PostgreSQL Docker Compose & React + Vite + Tailwind frontend skeleton
- [ ] **Milestone 1:** Database schema, seed, cookie-based Auth/RBAC & Admin org setup
- [ ] **Milestone 2:** Ticket creation, least-loaded auto-assignment, filtering, search & pagination
- [ ] **Milestone 3:** Ticket state machine, reassignment, comments & activity timeline
