import * as React from "react";
import { useRouter, useSearchParams, Link } from "@/shared/controllers/router";
import { Button, MotionFeatures, Spinner, SwitchTransition } from "@wavenexa/ui";
import { OnboardingSteps } from "@/features/authentication/views/components/onboarding-steps";
import { useOnboardingDraft, type WizardStep } from "@/features/authentication/views/components/onboarding/draft";
import { LaunchStep, type EditRequest } from "@/features/authentication/views/components/onboarding/launch-step";
import { OrganizationStep } from "@/features/authentication/views/components/onboarding/organization-step";
import { RegionStep } from "@/features/authentication/views/components/onboarding/region-step";
import { WorkspaceStep } from "@/features/authentication/views/components/onboarding/workspace-step";
import { routes } from "@/config/routes";
import { useRequireAuth } from "@/controllers/providers/auth-provider";
import { AuthFormSkeleton } from "@/shared/views/components/lazy";

/**
 * Organization setup wizard, the last part of sign-up:
 * register → verify email → organization → region → workspace → launch → Foundation Dashboard.
 *
 * Users who already belong to an organization go straight to the dashboard, unless they came
 * from "New organization" (`?new=1`) or are resuming a half-finished setup.
 */
function OnboardingWizard() {
  const router = useRouter();
  const params = useSearchParams();
  const { status, user, memberships, reload, logout } = useRequireAuth();
  const { draft, update, clear } = useOnboardingDraft();
  const [edit, setEdit] = React.useState<EditRequest["error"]>({});
  const decided = React.useRef(false);
  const [allowed, setAllowed] = React.useState(false);

  // Decide once, on arrival: creating an organization during the wizard must not bounce us out.
  React.useEffect(() => {
    if (decided.current || status !== "authenticated" || !draft) return;
    decided.current = true;
    const resuming = !!draft.created.organizationId;
    if (memberships.length > 0 && !resuming && params.get("new") !== "1") router.replace(routes.dashboard);
    else setAllowed(true);
  }, [status, draft, memberships.length, params, router]);

  if (!draft || !allowed) {
    return (
      <div className="grid place-items-center py-16">
        <Spinner size="lg" className="text-primary" />
      </div>
    );
  }

  const go = (step: WizardStep) => update(() => ({ step }));

  return (
    <>
      <OnboardingSteps current={draft.step} />
      <SwitchTransition presenceKey={draft.step}>
        {draft.step === 1 && (
          <OrganizationStep
            value={draft.organization}
            firstName={user?.name.split(" ")[0]}
            serverError={{ slug: edit.slug, form: edit.form }}
            onChange={(organization) => {
              setEdit({});
              update(() => ({ organization }));
            }}
            onNext={() => go(2)}
          />
        )}
        {draft.step === 2 && <RegionStep value={draft.region} onChange={(region) => update(() => ({ region }))} onBack={() => go(1)} onNext={() => go(3)} />}
        {draft.step === 3 && (
          <WorkspaceStep
            value={draft.workspace.name}
            organizationSlug={draft.organization.slug}
            serverError={edit.workspace}
            onChange={(name) => {
              setEdit({});
              update(() => ({ workspace: { name } }));
            }}
            onBack={() => go(2)}
            onNext={() => go(4)}
          />
        )}
        {draft.step === 4 && (
          <LaunchStep
            draft={draft}
            reload={reload}
            onCreated={(created) => update(() => ({ created }))}
            onEdit={({ step, error }) => {
              setEdit(error);
              go(step);
            }}
            onBack={() => go(3)}
            onLaunched={() => {
              clear();
              router.replace(`${routes.dashboard}?welcome=1`);
            }}
          />
        )}
      </SwitchTransition>

      <p className="mt-8 border-t border-border pt-5 text-center text-xs text-muted-foreground">
        {memberships.length > 0 && (
          <>
            <Link href={routes.dashboard} className="font-semibold text-primary hover:underline">
              Back to dashboard
            </Link>
            {" · "}
          </>
        )}
        Signed in as <span className="font-semibold text-foreground">{user?.email}</span>.{" "}
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0 text-xs"
          onClick={async () => {
            clear();
            await logout();
            router.replace(routes.login);
          }}
        >
          Not you? Sign out
        </Button>
      </p>
    </>
  );
}

export default function OnboardingPage() {
  return (
    <MotionFeatures>
      <React.Suspense fallback={<AuthFormSkeleton fields={3} />}>
        <OnboardingWizard />
      </React.Suspense>
    </MotionFeatures>
  );
}
