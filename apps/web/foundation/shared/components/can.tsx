"use client";

import type * as React from "react";
import { useCan } from "../hooks/use-organization";

/** Renders children only when the caller has every listed permission. `<Can permission="member:invite">…</Can>` */
export function Can({ permission, children, fallback = null }: { permission: string | string[]; children: React.ReactNode; fallback?: React.ReactNode }) {
  const ok = useCan(...(Array.isArray(permission) ? permission : [permission]));
  return <>{ok ? children : fallback}</>;
}
