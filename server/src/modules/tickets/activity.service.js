export async function recordActivity(
  tx,
  { ticketId, actorId = null, action, metadata = null, isInternal = false },
) {
  return tx.ticketActivity.create({
    data: {
      ticketId,
      actorId,
      action,
      metadata,
      isInternal,
    },
  });
}
