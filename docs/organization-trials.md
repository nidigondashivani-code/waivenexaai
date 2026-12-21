# Organization trials

## Rollout

Run the normal Prisma migration deployment before starting the updated backend. In embedded development, restart npm run dev from the repository root. The local API applies outstanding migrations at startup. Regenerate the Prisma client when building the backend. Do not use schema push in place of these migrations. The organization insert trigger and policy seed are part of the migration SQL.

The trigger issues one trial in the organization creation transaction when the creator has a verified email. System-created records with no creator and pre-existing organizations retain their existing arrangements. No payment method is required. A new organization gets the current policy, initially 48 hours and 50 operations. Changes to defaults affect future organizations. Update the public 48-hour marketing copy if the default duration changes.

The database stores UTC timestamps. API checks evaluate the deadline on every protected request. The background worker records transitions and schedules notices on a 30-second interval. Keep application and database clocks synchronized.

## Usage

An operation is a reservation, not a monetary charge. Metered resource mutations, gateway requests, provider operations, webhook deliveries and embedding batches can consume units. A single action can involve several operations. Failed attempts can consume reserved units. Each trial includes up to five agent creations and five simulated calls across both directions. Edits are allowed. Deleting a record does not replenish the allowance. Live customer calls, retries and transfers require a paid plan. The atomic counter survives extensions. Limits are per organization, not per seat. The voice gateway now requires authentication, organization context and voice creation permission.

Trial limits are separate from ordinary billing metrics. All new premium routes must use the organization authorization middleware. Check subscriptionGuard.operation before background work and subscriptionGuard.provider before paid provider calls. Recheck when retrying queued work. The trial feature adds no external provider or payment gateway.

## Administration

Open Trial management on the dashboard using a verified platform Super Admin account. Review organization usage, requests, conversions and the audit log. Extend only a current or expired trial. Changing the operation limit does not replenish used units. Suspension blocks premium access. Only approve a paid plan after confirming authorization offline. Manual approval grants one monthly period and does not record a payment or automatically renew. The normal hosted checkout still requires a verified paid session.

Email follows the existing billing notification preferences and SMTP configuration. Database claims suppress duplicate scheduled events across workers. Claims precede dispatch, so a crash between claim and delivery can lose a notice. Review notification delivery records and SMTP failures before rollout. External mail delivery and OAuth redirects need deployment-specific verification.

## Verification

After building the backend, run node scripts/local-api.mjs --check from the project root. It uses a temporary database, captured email and simulated OAuth identities. Run the dashboard suite with npm run test:dashboards and the countdown tests with npm.cmd --prefix frontend test -- tests/trial-boundary.test.tsx.
