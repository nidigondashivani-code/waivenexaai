import { AI_DEVELOPER_ROLE } from '#app/constants/rbac.js';
import type { SeedRepository } from '#app/repositories/seed/seed.repository.js';

/**
 * npm run db:seed. Safe to repeat; it never creates accounts or passwords.
 *   1. Adds the "AI Developer" role to every organization that does not have it.
 *   2. Makes the verified account SUPER_ADMIN_EMAIL a Super Admin, when that variable is set.
 */
export async function seed(repository: SeedRepository, superAdminEmail?: string): Promise<{ rolesAdded: number; superAdmins: number }> {
  const missing = await repository.organizationsWithoutRole(AI_DEVELOPER_ROLE.key);
  if (missing.length) {
    await repository.createRoles(missing.map(({ id }) => ({ ...AI_DEVELOPER_ROLE, permissions: [...AI_DEVELOPER_ROLE.permissions], organizationId: id })));
  }
  const email = superAdminEmail?.trim().toLowerCase();
  return { rolesAdded: missing.length, superAdmins: email ? await repository.setPlatformRole(email, 'SUPER_ADMIN') : 0 };
}
