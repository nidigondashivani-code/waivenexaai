"use client";

import * as React from "react";
import { Alert, Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui-components";
import { SectionCard, useOrg } from "../../shared";
import { CodeBlock } from "../../webhooks/components/json-viewer";
import { orgBaseUrl } from "./overview-tab";

/**
 * Ready-to-run examples against real endpoints of this organization: list departments (needs the
 * `department:read` scope) and create one (`department:create`). Generated from the base URL.
 */
export function buildSnippets(base: string) {
  const curl = `# List departments (scope: department:read)
curl "${base}/departments?page=1&pageSize=25" \\
  -H "x-api-key: $WAIVENEXA_API_KEY"

# Create a department (scope: department:create)
curl -X POST "${base}/departments" \\
  -H "x-api-key: $WAIVENEXA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "Customer Success", "description": "Keeps customers happy"}'`;

  const javascript = `const BASE_URL = "${base}";
const API_KEY = process.env.WAIVENEXA_API_KEY; // keep keys on the server, never in browser code

async function waivenexa(path, { method = "GET", body } = {}) {
  const res = await fetch(\`\${BASE_URL}\${path}\`, {
    method,
    headers: {
      "x-api-key": API_KEY,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) {
    // e.g. 403 API_KEY_SCOPE_MISSING; include data.requestId when reporting issues
    throw new Error(\`\${res.status} \${data.code ?? data.error}: \${data.message}\`);
  }
  return data;
}

// List departments (scope: department:read)
const page = await waivenexa("/departments?page=1&pageSize=25");
console.log(page.total, page.items.map((d) => d.name));

// Create a department (scope: department:create)
const created = await waivenexa("/departments", {
  method: "POST",
  body: { name: "Customer Success", description: "Keeps customers happy" },
});
console.log(created.id);`;

  const python = `import os
import requests

BASE_URL = "${base}"
session = requests.Session()
session.headers["x-api-key"] = os.environ["WAIVENEXA_API_KEY"]

def waivenexa(method, path, **kwargs):
    res = session.request(method, BASE_URL + path, timeout=30, **kwargs)
    data = res.json()
    if not res.ok:
        # e.g. 403 API_KEY_SCOPE_MISSING; include data["requestId"] when reporting issues
        raise RuntimeError(f'{res.status_code} {data.get("code", data.get("error"))}: {data.get("message")}')
    return data

# List departments (scope: department:read)
page = waivenexa("GET", "/departments", params={"page": 1, "pageSize": 25})
print(page["total"], [d["name"] for d in page["items"]])

# Create a department (scope: department:create)
created = waivenexa("POST", "/departments", json={"name": "Customer Success", "description": "Keeps customers happy"})
print(created["id"])`;

  return { curl, javascript, python };
}

export function SnippetsTab() {
  const { organizationId } = useOrg();
  const snippets = React.useMemo(() => buildSnippets(orgBaseUrl(organizationId)), [organizationId]);
  return (
    <div className="grid gap-6">
      <SectionCard title="SDK & snippets" description="Copy-paste examples for this organization. Set WAIVENEXA_API_KEY to a key with the scopes noted in each example.">
        <Tabs defaultValue="curl" variant="underline">
          <TabsList>
            <TabsTrigger value="curl">cURL</TabsTrigger>
            <TabsTrigger value="javascript">JavaScript</TabsTrigger>
            <TabsTrigger value="python">Python</TabsTrigger>
          </TabsList>
          <TabsContent value="curl">
            <CodeBlock code={snippets.curl} label="cURL example" />
          </TabsContent>
          <TabsContent value="javascript">
            <CodeBlock code={snippets.javascript} label="JavaScript example" />
          </TabsContent>
          <TabsContent value="python">
            <CodeBlock code={snippets.python} label="Python example" />
          </TabsContent>
        </Tabs>
        <Alert variant="info" title="Keep keys server-side">
          API keys carry your organization&apos;s permissions. Call the API from your backend, CI or automation tools, never from a browser or mobile app bundle.
        </Alert>
      </SectionCard>
    </div>
  );
}
