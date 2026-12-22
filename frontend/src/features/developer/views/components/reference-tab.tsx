import { Button } from "@wavenexa/ui";
import { BookOpen, FileJson } from "lucide-react";
import { API_DOCS_URL } from "@/layouts/dashboard/header/menus";
import { SectionCard } from "@/shared";
import { CodeBlock } from "@/features/developer/webhooks/views/components/json-viewer";
import { OPENAPI_JSON_URL } from "./overview-tab";

const PAGINATION = `GET /organizations/{organizationId}/departments?page=1&pageSize=25&search=sales&sort=name&order=asc

{
  "items": [ ... ],
  "total": 42,
  "page": 1,
  "pageSize": 25,
  "pageCount": 2
}`;

const ERROR = `HTTP/1.1 403 Forbidden

{
  "statusCode": 403,
  "error": "Forbidden",
  "message": "Missing permission: department:create",
  "code": "API_KEY_SCOPE_MISSING",
  "requestId": "6f1c2e0a-…",
  "details": { "missing": ["department:create"], "role": "MEMBER" }
}`;

const CONVENTIONS = [
  { title: "Organization scope", body: "Resources live under /organizations/{organizationId}/…. A key only works for the organization that issued it." },
  { title: "Permissions", body: "Every route requires a permission (e.g. member:read). Keys are limited to their scopes; personal tokens also to their owner's permissions." },
  { title: "Pagination", body: "Lists accept page (from 1), pageSize (max 100), search, sort and order, and return items with total and pageCount." },
  { title: "Errors", body: "Errors are JSON with a stable machine-readable code and a requestId. Quote the request id when contacting support." },
  { title: "Rate limits", body: "Bursts beyond the limit get 429 with code RATE_LIMITED. Back off and retry." },
  { title: "Secrets", body: "Keys, webhook secrets and OAuth client secrets are shown once. Regenerate or rotate them if they leak." },
];

/** Links to the generated API reference plus the conventions shared by every endpoint. */
export function ReferenceTab() {
  return (
    <div className="grid gap-6">
      <SectionCard
        title="API reference"
        description="The reference is generated from the running API, so it always matches what's deployed."
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild leftIcon={<BookOpen />}>
              <a href={API_DOCS_URL} target="_blank" rel="noreferrer">
                Open reference
              </a>
            </Button>
            <Button asChild variant="outline" leftIcon={<FileJson />}>
              <a href={OPENAPI_JSON_URL} target="_blank" rel="noreferrer">
                OpenAPI JSON
              </a>
            </Button>
          </div>
        }
      >
        <ul className="grid gap-3 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-3">
          {CONVENTIONS.map((c) => (
            <li key={c.title} className="grid content-start gap-1 rounded-xl border border-border p-4">
              <span className="text-sm font-semibold">{c.title}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">{c.body}</span>
            </li>
          ))}
        </ul>
      </SectionCard>
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="List responses">
          <CodeBlock code={PAGINATION} label="pagination example" />
        </SectionCard>
        <SectionCard title="Error responses">
          <CodeBlock code={ERROR} label="error example" />
        </SectionCard>
      </div>
    </div>
  );
}
