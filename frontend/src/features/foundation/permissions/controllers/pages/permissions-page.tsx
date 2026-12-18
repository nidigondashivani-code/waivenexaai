import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "@/shared/controllers/router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui";
import { BookKey, Grid3x3, KeyRound, UserCog } from "lucide-react";
import { PageShell, useCan, lazySection } from "@/shared";
import { PermissionMatrix } from "@/features/foundation/permissions/views/components/permission-matrix";

const PermissionCatalogPanel = lazySection(() => import("@/features/foundation/permissions/views/components/permission-catalog").then((m) => m.PermissionCatalogPanel));
const UserOverridesPanel = lazySection(() => import("@/features/foundation/permissions/views/components/user-overrides").then((m) => m.UserOverridesPanel));

const TABS = ["matrix", "catalog", "users"] as const;
type Tab = (typeof TABS)[number];

/**
 * Permissions: the roles × permissions matrix, the permission catalog (system + custom) and per-user
 * overrides. Deep links: `?tab=catalog|users|matrix`, `?user=<userId>` (opens User overrides).
 */
export function PermissionsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const canSeeMembers = useCan("member:read");
  const userId = params.get("user");
  const requested = params.get("tab") as Tab | null;
  const tab: Tab = userId && canSeeMembers ? "users" : requested && TABS.includes(requested) ? requested : "matrix";

  const setParams = React.useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  return (
    <PageShell
      title="Permissions"
      description="What each role can do, the permissions your organization defines, and exceptions for individual people."
      icon={<KeyRound />}
      permission="role:read"
    >
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v === "matrix" ? null : v, user: v === "users" ? userId : null })}>
        <TabsList aria-label="Permissions views">
          <TabsTrigger value="matrix">
            <Grid3x3 className="size-4" aria-hidden /> Matrix
          </TabsTrigger>
          <TabsTrigger value="catalog">
            <BookKey className="size-4" aria-hidden /> Catalog
          </TabsTrigger>
          {canSeeMembers && (
            <TabsTrigger value="users">
              <UserCog className="size-4" aria-hidden /> User overrides
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="matrix">
          <PermissionMatrix />
        </TabsContent>
        <TabsContent value="catalog">
          <PermissionCatalogPanel />
        </TabsContent>
        {canSeeMembers && (
          <TabsContent value="users">
            <UserOverridesPanel userId={userId} onUserChange={(id) => setParams({ tab: "users", user: id })} />
          </TabsContent>
        )}
      </Tabs>
    </PageShell>
  );
}
