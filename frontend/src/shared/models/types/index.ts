/** Shapes shared by every Foundation module (mirrors backend). */

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

/** Standard list query: `?page=1&pageSize=25&search=&sort=&order=` plus module filters. */
export interface ListQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  order?: "asc" | "desc";
  [filter: string]: string | number | boolean | undefined | null;
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

export type SystemRole = "OWNER" | "ADMIN" | "MEMBER";

export const ROLE_LABELS: Record<SystemRole, string> = {
  OWNER: "Organization Owner",
  ADMIN: "Organization Admin",
  MEMBER: "Employee",
};
