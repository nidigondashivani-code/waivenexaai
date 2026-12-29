import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { orgApi, qk } from "@/shared/services/api";
import { useActiveOrganization } from "./organization-context";

export interface WorkspaceItem {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description?: string | null;
  status?: "ACTIVE" | "ARCHIVED";
  memberCount?: number;
  createdAt?: string;
}

interface WorkspaceContextValue {
  workspaces: WorkspaceItem[];
  /** Null while loading or when the organization has no active workspace. */
  active: WorkspaceItem | null;
  switchTo: (workspaceId: string) => void;
  loading: boolean;
}

const WorkspaceContext = React.createContext<WorkspaceContextValue | null>(null);
const key = (orgId: string) => `wn_active_ws:${orgId}`;

/**
 * The workspace the dashboard is focused on, remembered per organization. Business modules read
 * `useActiveWorkspace()` to scope their data; the Foundation itself is organization-wide.
 */
export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { active: org, permissions } = useActiveOrganization();
  const organizationId = org.organization.id;
  const canRead = permissions.has("workspace:read");
  const { data, isLoading } = useQuery({
    enabled: canRead,
    queryKey: qk(organizationId, "workspaces", "switcher"),
    queryFn: ({ signal }) => orgApi(organizationId).get<{ workspaces: WorkspaceItem[] }>("/workspaces", undefined, { signal }),
    staleTime: 60_000,
  });
  const [activeId, setActiveId] = React.useState<string | null>(null);
  React.useEffect(() => {
    setActiveId(localStorage.getItem(key(organizationId)));
  }, [organizationId]);

  const workspaces = React.useMemo(() => canRead ? (data?.workspaces ?? []).filter((w) => w.status !== "ARCHIVED") : [], [canRead, data]);
  const active = workspaces.find((w) => w.id === activeId) ?? workspaces[0] ?? null;

  const switchTo = React.useCallback(
    (id: string) => {
      localStorage.setItem(key(organizationId), id);
      setActiveId(id);
    },
    [organizationId],
  );

  const value = React.useMemo(() => ({ workspaces, active, switchTo, loading: isLoading }), [workspaces, active, switchTo, isLoading]);
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useActiveWorkspace() {
  const ctx = React.useContext(WorkspaceContext);
  if (!ctx) throw new Error("useActiveWorkspace must be used within <WorkspaceProvider>");
  return ctx;
}
