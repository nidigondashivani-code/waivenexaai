/** PUT /api/users/me. Rules: validators/users/profile.validators.ts. */
export interface UpdateProfileDto {
  name?: string;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
}
