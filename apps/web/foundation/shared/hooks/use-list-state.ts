"use client";

import * as React from "react";
import type { ListQuery } from "../types";

export interface ListState extends ListQuery {
  search: string;
}

/**
 * Table state for server-side lists: page, page size, search, sort and
 * filters. Changing search, sort or a filter returns to page 1.
 */
export function useListState(initial: Partial<ListState> = {}) {
  const [state, setState] = React.useState<ListState>({ page: 1, pageSize: 25, search: "", order: "desc", ...initial });

  const query: ListQuery = React.useMemo(() => ({ ...state, search: state.search || undefined }), [state]);

  const set = React.useCallback((patch: Partial<ListState>) => {
    setState((s) => {
      const resetsPage = Object.keys(patch).some((k) => k !== "page" && k !== "pageSize");
      return { ...s, ...patch, page: patch.page ?? (resetsPage ? 1 : s.page) };
    });
  }, []);

  const toggleSort = React.useCallback((field: string) => {
    setState((s) => ({
      ...s,
      page: 1,
      sort: field,
      order: s.sort === field ? (s.order === "asc" ? "desc" : "asc") : "asc",
    }));
  }, []);

  return { state, query, set, toggleSort };
}
