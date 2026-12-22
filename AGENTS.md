# AGENTS.md — FlowDesk Engineering & Agent Guidelines

This document defines the architecture, conventions, and development rules for anyone (human or AI coding agent) working in `Flowdesk`.

## Architecture Principles

- **Modular Monolith:** Backend code lives in `server/src/modules/<domain>/` following a strict 3-layer flow:
  `routes -> controller -> service -> Prisma`.
- **No Premature Abstractions:** Do not wrap Prisma in generic repository classes, and do not introduce Redux, Socket.IO, Redis, or microservices unless explicitly approved.
- **Transactional Integrity:** Any mutation that updates state and records `Assignment` or `TicketActivity` must execute inside `prisma.$transaction`.

## Security & Data Invariants

- Never commit `.env` files, secrets, or credentials.
- Never return `passwordHash` in any API response.
- Authentication uses `HttpOnly`, `SameSite=Lax` JWT cookies; frontend fetches use `credentials: 'include'`.
- State-changing requests must pass Origin/CSRF verification and Zod validation.
- Enforce role-based authorization and resource scoping (`EMPLOYEE` sees only own tickets and never `isInternal` comments or activities) in the service layer.

## Development Workflow Rules

1. Build incrementally—one logical milestone/feature at a time.
2. Preserve the existing Git repository and commit history; never run `git init`.
3. Do not silently overwrite or delete working features.
4. Keep functions small, clear, and well-documented where business rules are non-obvious.
5. Run relevant automated tests (`npm test`) and verify behavior after every change.
6. Keep `README.md` and `AGENTS.md` updated as new modules or commands are introduced.

## M2 Workflow Notes

- AI classification jobs and SLA records are PostgreSQL-backed; never reset a development or production database to apply schema changes.
- AI category suggestions do not change the confirmed ticket category until an AGENT or ADMIN explicitly reviews them.
- Priority derived from impact and urgency must use `server/src/modules/tickets/priorityPolicy.js`.
- SLA deadlines are elapsed-time minutes. PENDING pauses clocks; do not label them business-hour SLAs.
- Mock Gemini behavior in tests. Automated tests must not require live API credentials or paid calls.
- Knowledge retrieval must include only published articles and agent-accessible resolved tickets; never retrieve internal comments.
- Copilot output is advisory and must include verified source references. Never send a copilot draft without explicit agent action.
- Store M3 embeddings in PostgreSQL and retain lexical retrieval when embedding generation is unavailable.
