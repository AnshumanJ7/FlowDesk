/**
 * Finds the active AGENT in `teamId` with the lowest number of active tickets
 * (status IN ['ASSIGNED', 'IN_PROGRESS']). Ties are broken by oldest `lastAssignedAt`
 * (null treated as oldest) and then ascending user ID for deterministic fairness.
 */
export async function findLeastLoadedAgent(tx, teamId) {
  if (!teamId) return null;

  const candidates = await tx.user.findMany({
    where: {
      role: 'AGENT',
      isActive: true,
      teamId,
    },
    select: {
      id: true,
      name: true,
      email: true,
      teamId: true,
      lastAssignedAt: true,
    },
    orderBy: { id: 'asc' },
  });

  if (candidates.length === 0) {
    return null;
  }

  const candidateIds = candidates.map((c) => c.id);
  const workloadRows = await tx.ticket.groupBy({
    by: ['assigneeId'],
    where: {
      assigneeId: { in: candidateIds },
      status: { in: ['ASSIGNED', 'IN_PROGRESS'] },
    },
    _count: { _all: true },
  });

  const workloadByAgentId = new Map(
    workloadRows.map((row) => [row.assigneeId, row._count._all]),
  );

  const sorted = [...candidates].sort((a, b) => {
    const loadA = workloadByAgentId.get(a.id) ?? 0;
    const loadB = workloadByAgentId.get(b.id) ?? 0;
    if (loadA !== loadB) return loadA - loadB;

    const timeA = a.lastAssignedAt ? a.lastAssignedAt.getTime() : 0;
    const timeB = b.lastAssignedAt ? b.lastAssignedAt.getTime() : 0;
    if (timeA !== timeB) return timeA - timeB;

    return a.id - b.id;
  });

  return sorted[0];
}
