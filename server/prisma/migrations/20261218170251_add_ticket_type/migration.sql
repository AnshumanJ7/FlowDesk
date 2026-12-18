-- CreateEnum
CREATE TYPE "TicketType" AS ENUM ('INCIDENT', 'SERVICE_REQUEST');

-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "type" "TicketType" NOT NULL DEFAULT 'INCIDENT';

-- CreateIndex
CREATE INDEX "Ticket_type_idx" ON "Ticket"("type");
