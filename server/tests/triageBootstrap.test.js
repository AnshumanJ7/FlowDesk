import { describe, expect, it, vi } from 'vitest';
import {
  bootstrapTriageConfiguration,
  TRIAGE_CATEGORY_NAME,
  TRIAGE_TEAM_NAME,
} from '../src/modules/categories/triage.js';

function makeClient(initial = {}) {
  const state = { team: initial.team || null, category: initial.category || null };
  const tx = {
    team: {
      findUnique: vi.fn(async () => state.team),
      create: vi.fn(async ({ data }) => { state.team = { id: 41, ...data }; return state.team; }),
    },
    category: {
      findUnique: vi.fn(async () => state.category),
      create: vi.fn(async ({ data }) => { state.category = { id: 73, isActive: true, ...data }; return state.category; }),
    },
  };
  return {
    state,
    tx,
    client: { $transaction: vi.fn((callback) => callback(tx)) },
  };
}

describe('safe production triage bootstrap', () => {
  it('creates only missing records and is idempotent without touching users', async () => {
    const { client, tx, state } = makeClient();

    const first = await bootstrapTriageConfiguration(client);
    const second = await bootstrapTriageConfiguration(client);

    expect(first).toMatchObject({ teamCreated: true, categoryCreated: true });
    expect(second).toMatchObject({ teamCreated: false, categoryCreated: false });
    expect(state.team.name).toBe(TRIAGE_TEAM_NAME);
    expect(state.category).toMatchObject({
      name: TRIAGE_CATEGORY_NAME,
      defaultTeamId: state.team.id,
      isActive: true,
    });
    expect(tx.team.create).toHaveBeenCalledTimes(1);
    expect(tx.category.create).toHaveBeenCalledTimes(1);
    expect(client.$transaction).toHaveBeenCalledTimes(2);
  });

  it('refuses an existing triage category mapped to another team without modifying it', async () => {
    const existingTeam = { id: 41, name: TRIAGE_TEAM_NAME, description: 'Preserve this description' };
    const existingCategory = {
      id: 73,
      name: TRIAGE_CATEGORY_NAME,
      defaultTeamId: 99,
      isActive: true,
      description: 'Preserve this category',
    };
    const { client, tx, state } = makeClient({ team: existingTeam, category: existingCategory });

    await expect(bootstrapTriageConfiguration(client)).rejects.toThrow(/No existing records were changed/);

    expect(state.team).toEqual(existingTeam);
    expect(state.category).toEqual(existingCategory);
    expect(tx.team.create).not.toHaveBeenCalled();
    expect(tx.category.create).not.toHaveBeenCalled();
  });

  it('refuses an inactive triage category instead of reactivating it', async () => {
    const existingTeam = { id: 41, name: TRIAGE_TEAM_NAME };
    const existingCategory = {
      id: 73,
      name: TRIAGE_CATEGORY_NAME,
      defaultTeamId: existingTeam.id,
      isActive: false,
    };
    const { client, tx, state } = makeClient({ team: existingTeam, category: existingCategory });

    await expect(bootstrapTriageConfiguration(client)).rejects.toThrow(/inactive/);

    expect(state.category.isActive).toBe(false);
    expect(tx.category.create).not.toHaveBeenCalled();
  });
});
