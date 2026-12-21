ALTER TYPE "ActivityAction" ADD VALUE 'IMPACT_URGENCY_CHANGED';
INSERT INTO "SlaPolicy" ("priority", "firstResponseMinutes", "resolutionMinutes", "atRiskMinutes", "updatedAt") VALUES
  ('CRITICAL', 15, 240, 30, NOW()), ('HIGH', 60, 480, 60, NOW()), ('MEDIUM', 240, 1440, 120, NOW()), ('LOW', 480, 2880, 240, NOW())
ON CONFLICT ("priority") DO NOTHING;
INSERT INTO "SlaRecord" ("id", "ticketId", "state", "startedAt", "firstResponseDueAt", "resolutionDueAt", "firstRespondedAt", "completedAt", "priority", "updatedAt")
SELECT 'legacy-' || t."id", t."id", CASE WHEN t."status" IN ('RESOLVED', 'CLOSED') THEN 'COMPLETED'::"SlaState" ELSE 'ON_TRACK'::"SlaState" END,
  t."createdAt", t."createdAt" + (p."firstResponseMinutes" * INTERVAL '1 minute'), t."createdAt" + (p."resolutionMinutes" * INTERVAL '1 minute'),
  (SELECT MIN(c."createdAt") FROM "Comment" c JOIN "User" u ON u."id" = c."authorId" WHERE c."ticketId" = t."id" AND c."isInternal" = false AND u."role" IN ('AGENT', 'ADMIN')),
  CASE WHEN t."status" IN ('RESOLVED', 'CLOSED') THEN COALESCE(t."resolvedAt", t."closedAt", t."updatedAt") ELSE NULL END,
  t."priority", NOW() FROM "Ticket" t JOIN "SlaPolicy" p ON p."priority" = t."priority"
ON CONFLICT ("ticketId") DO NOTHING;
