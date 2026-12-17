/** Compact user shape embedded in every Foundation response that references a person. */
export interface UserSummary {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

/** Prisma `select` producing a UserSummary. */
export const USER_SUMMARY_SELECT = { id: true, name: true, email: true, avatarUrl: true } as const;

export const toUserSummary = (u: { id: string; name: string; email: string; avatarUrl: string | null } | null | undefined): UserSummary | null =>
  u ? { id: u.id, name: u.name, email: u.email, avatarUrl: u.avatarUrl ?? null } : null;
