/** Fields safe to return to clients — passwordHash is deliberately absent. */
export const publicUserSelect = {
  id: true, email: true, name: true, role: true, isActive: true, createdAt: true, updatedAt: true,
} as const;
