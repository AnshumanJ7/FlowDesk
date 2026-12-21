export const TRIAGE_TEAM_NAME = 'IT Service Desk';
export const TRIAGE_CATEGORY_NAME = 'General IT Support / Unclassified';

const TRIAGE_TEAM_DESCRIPTION = 'Initial review and routing for new IT support tickets';
const TRIAGE_CATEGORY_DESCRIPTION =
  'Temporary destination for new tickets awaiting classification or human review';

/** Creates the configured triage destination once and safely restores its category-to-team link. */
export async function ensureTriageConfiguration(client) {
  const team = await client.team.upsert({
    where: { name: TRIAGE_TEAM_NAME },
    update: { description: TRIAGE_TEAM_DESCRIPTION },
    create: { name: TRIAGE_TEAM_NAME, description: TRIAGE_TEAM_DESCRIPTION },
  });

  const category = await client.category.upsert({
    where: { name: TRIAGE_CATEGORY_NAME },
    update: {
      description: TRIAGE_CATEGORY_DESCRIPTION,
      defaultTeamId: team.id,
    },
    create: {
      name: TRIAGE_CATEGORY_NAME,
      description: TRIAGE_CATEGORY_DESCRIPTION,
      defaultTeamId: team.id,
    },
  });

  return { team, category };
}
