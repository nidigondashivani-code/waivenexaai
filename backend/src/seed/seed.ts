import { AI_DEVELOPER_ROLE } from '#app/constants/rbac.js';
import type { SeedRepository } from '#app/repositories/seed/seed.repository.js';

const DAY = 86_400_000;
const SAMPLE_LEADS = [
  { name: 'Priya Sharma', company: 'Northwind Traders', email: 'priya.sharma@northwind.example', phone: '+91 98765 43210', status: 'NEW', priority: 'HIGH', source: 'Website', notes: 'Asked for a demo of the voice agents.' },
  { name: 'Daniel Okafor', company: 'Contoso Logistics', email: 'daniel@contoso.example', phone: '+1 415 555 0134', status: 'CONTACTED', priority: 'MEDIUM', source: 'Referral', notes: 'Follow up after their board meeting.' },
  { name: 'Mei Tanaka', company: 'Fabrikam Health', email: 'mei.tanaka@fabrikam.example', phone: '+81 3 5550 0199', status: 'QUALIFIED', priority: 'URGENT', source: 'Inbound call', notes: 'Needs 50 seats and SSO.' },
  { name: 'Lucas Pereira', company: 'Adventure Works', email: 'lucas@adventure-works.example', phone: '+55 11 5550 0142', status: 'PROPOSAL', priority: 'HIGH', source: 'Trade show', notes: 'Proposal sent, waiting for legal.' },
  { name: 'Sara Lindqvist', company: 'Tailspin Toys', email: 'sara@tailspin.example', phone: '+46 8 5550 0171', status: 'WON', priority: 'MEDIUM', source: 'Website', notes: 'Signed the Starter plan.' },
  { name: 'Omar Haddad', company: 'Wingtip Retail', email: 'omar@wingtip.example', phone: '+971 4 555 0188', status: 'LOST', priority: 'LOW', source: 'Cold call', notes: 'Chose another vendor on price.' },
] as const;

/**
 * Development sample data (SEED_DEMO_DATA=true): six leads across the pipeline and three tasks for every
 * organization that has no leads yet, owned by its first owner. Safe to repeat.
 */
export async function seedDemoData(repository: SeedRepository): Promise<{ organizations: number; leads: number; tasks: number }> {
  const organizations = await repository.organizationsWithoutLeads();
  let leads = 0;
  let tasks = 0;
  for (const org of organizations) {
    const created = [];
    for (const sample of SAMPLE_LEADS) {
      const closed = sample.status === 'WON' || sample.status === 'LOST';
      created.push(
        await repository.createLead(
          { ...sample, organizationId: org.id, assignedEmployeeId: org.ownerId, createdById: org.ownerId, closedAt: closed ? new Date() : null },
          'Sample lead created by the development seed',
        ),
      );
    }
    leads += created.length;
    const { count } = await repository.createTasks([
      { organizationId: org.id, leadId: created[0]!.id, assignedEmployeeId: org.ownerId, createdById: org.ownerId, title: 'Book the product demo', dueAt: new Date(Date.now() + 2 * DAY) },
      { organizationId: org.id, leadId: created[2]!.id, assignedEmployeeId: org.ownerId, createdById: org.ownerId, title: 'Send the security questionnaire', status: 'IN_PROGRESS', dueAt: new Date(Date.now() + 5 * DAY) },
      { organizationId: org.id, leadId: created[4]!.id, assignedEmployeeId: org.ownerId, createdById: org.ownerId, title: 'Schedule the onboarding call', status: 'DONE', completedAt: new Date() },
    ]);
    tasks += count;
  }
  return { organizations: organizations.length, leads, tasks };
}

/**
 * npm run db:seed. Safe to repeat; it never creates accounts or passwords.
 *   1. Adds the "AI Developer" role to every organization that does not have it.
 *   2. Makes the verified account SUPER_ADMIN_EMAIL a Super Admin, when that variable is set.
 * The entry point (seed/index.ts) also fills the subscription plan catalog and, with SEED_DEMO_DATA=true,
 * adds sample leads and tasks (see seedDemoData).
 */
export async function seed(repository: SeedRepository, superAdminEmail?: string): Promise<{ rolesAdded: number; superAdmins: number }> {
  const missing = await repository.organizationsWithoutRole(AI_DEVELOPER_ROLE.key);
  if (missing.length) {
    await repository.createRoles(missing.map(({ id }) => ({ ...AI_DEVELOPER_ROLE, permissions: [...AI_DEVELOPER_ROLE.permissions], organizationId: id })));
  }
  const email = superAdminEmail?.trim().toLowerCase();
  return { rolesAdded: missing.length, superAdmins: email ? await repository.setPlatformRole(email, 'SUPER_ADMIN') : 0 };
}
