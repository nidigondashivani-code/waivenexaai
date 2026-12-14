"use client";

import * as React from "react";
import { Badge, IconTile, PageHeader, cn } from "@wavenexa/ui-components";
import { motion, useReducedMotion } from "framer-motion";
import { ErrorState } from "./states";
import { useCan } from "../hooks/use-organization";

export interface PageShellProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  /** Small label beside the icon, e.g. "Foundation" */
  eyebrow?: React.ReactNode;
  actions?: React.ReactNode;
  /** Required permission(s) to view the page; shows an access-denied state otherwise. */
  permission?: string | string[];
  className?: string;
  children: React.ReactNode;
}

/** Standard page frame for every Foundation screen: header, actions, permission gate, entrance motion. */
export function PageShell({ title, description, icon, eyebrow, actions, permission, className, children }: PageShellProps) {
  const reduce = useReducedMotion();
  const required = permission === undefined ? [] : Array.isArray(permission) ? permission : [permission];
  const allowed = useCan(...required);

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
      className={cn("grid grid-cols-[minmax(0,1fr)] gap-6", className)}
    >
      <PageHeader
        className="mb-0"
        eyebrow={
          icon || eyebrow ? (
            <span className="flex items-center gap-2.5">
              {icon && <IconTile size="xs">{icon}</IconTile>}
              {eyebrow && (
                <Badge variant="soft" size="sm">
                  {eyebrow}
                </Badge>
              )}
            </span>
          ) : undefined
        }
        title={title}
        description={description}
        actions={allowed ? actions : undefined}
      />
      {allowed ? children : <ErrorState error={{ status: 403 }} />}
    </motion.div>
  );
}
