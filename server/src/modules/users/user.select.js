export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  teamId: true,
  team: {
    select: {
      id: true,
      name: true,
    },
  },
  lastAssignedAt: true,
  createdAt: true,
  updatedAt: true,
};
