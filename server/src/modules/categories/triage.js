export const TRIAGE_TEAM_NAME = 'IT Service Desk';
export const TRIAGE_CATEGORY_NAME = 'General IT Support / Unclassified';

const TRIAGE_TEAM_DESCRIPTION = 'Initial review and routing for new IT support tickets';
const TRIAGE_CATEGORY_DESCRIPTION =
  'Temporary destination for new tickets awaiting classification or human review';

export class TriageConfigurationConflict extends Error {
  constructor() {
    super('Existing triage category is inactive or mapped to a different team. No existing records were changed; review the current configuration manually.');
    this.name = 'TriageConfigurationConflict';
  }
}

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

/** Creates only missing production triage records and refuses to rewrite existing configuration. */
export async function bootstrapTriageConfiguration(client) {
  return client.$transaction(async (tx) => {
    let team = await tx.team.findUnique({ where: { name: TRIAGE_TEAM_NAME } });
    const teamCreated = !team;
    if (!team) {
      team = await tx.team.create({
        data: { name: TRIAGE_TEAM_NAME, description: TRIAGE_TEAM_DESCRIPTION },
      });
    }

    let category = await tx.category.findUnique({ where: { name: TRIAGE_CATEGORY_NAME } });
    const categoryCreated = !category;
    if (!category) {
      category = await tx.category.create({
        data: {
          name: TRIAGE_CATEGORY_NAME,
          description: TRIAGE_CATEGORY_DESCRIPTION,
          defaultTeamId: team.id,
        },
      });
    } else if (!category.isActive || category.defaultTeamId !== team.id) {
      throw new TriageConfigurationConflict();
    }

    return { team, category, teamCreated, categoryCreated };
  });
}
