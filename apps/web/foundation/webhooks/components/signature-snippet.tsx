"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui-components";
import { CodeBlock } from "./json-viewer";

const NODE = `import crypto from "node:crypto";
import express from "express";

const app = express();
const SECRET = process.env.WAIVENEXA_WEBHOOK_SECRET; // whsec_...

// Verify against the raw body: re-serialised JSON will not match the signature.
app.post("/webhooks/waivenexa", express.raw({ type: "application/json" }), (req, res) => {
  const header = req.get("X-WaiveNexa-Signature") ?? "";
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2)));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || Math.abs(Date.now() / 1000 - t) > 300) return res.sendStatus(400); // stale: possible replay

  const expected = crypto.createHmac("sha256", SECRET).update(\`\${t}.\${req.body}\`).digest("hex");
  const ok = /^[0-9a-f]{64}$/.test(parts.v1 ?? "") &&
    crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(parts.v1, "hex"));
  if (!ok) return res.sendStatus(401);

  const event = JSON.parse(req.body.toString("utf8"));
  // event.id is the same on every retry: use it to ignore duplicates.
  console.log(event.type, event.id, req.get("X-WaiveNexa-Delivery"));
  res.sendStatus(200); // any 2xx marks the delivery as succeeded
});

app.listen(3000);`;

const PYTHON = `import hashlib, hmac, json, os, time
from flask import Flask, abort, request

app = Flask(__name__)
SECRET = os.environ["WAIVENEXA_WEBHOOK_SECRET"].encode()  # whsec_...

@app.post("/webhooks/waivenexa")
def waivenexa_webhook():
    header = request.headers.get("X-WaiveNexa-Signature", "")
    parts = dict(p.split("=", 1) for p in header.split(",") if "=" in p)
    try:
        t = int(parts.get("t", ""))
    except ValueError:
        abort(400)
    if abs(time.time() - t) > 300:
        abort(400)  # stale: possible replay

    raw = request.get_data()  # the raw bytes, exactly as sent
    expected = hmac.new(SECRET, f"{t}.".encode() + raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, parts.get("v1", "")):
        abort(401)

    event = json.loads(raw)
    # event["id"] is the same on every retry: use it to ignore duplicates.
    print(event["type"], event["id"], request.headers.get("X-WaiveNexa-Delivery"))
    return "", 200`;

/** How receivers verify `X-WaiveNexa-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "t.body")>`. */
export function SignatureSnippet() {
  return (
    <div className="grid gap-3 text-sm">
      <p className="text-muted-foreground">
        Every delivery is signed with the endpoint&apos;s secret. The <code className="font-mono text-foreground">X-WaiveNexa-Signature</code> header has the form{" "}
        <code className="font-mono text-foreground">t=&lt;unix seconds&gt;,v1=&lt;hex&gt;</code>, where <code className="font-mono text-foreground">v1</code> is the
        HMAC-SHA256 of <code className="font-mono text-foreground">&quot;&lt;t&gt;.&lt;raw body&gt;&quot;</code>. Reject timestamps older than five minutes. Deliveries
        also carry <code className="font-mono text-foreground">X-WaiveNexa-Event</code> and <code className="font-mono text-foreground">X-WaiveNexa-Delivery</code>.
      </p>
      <Tabs defaultValue="node" variant="underline">
        <TabsList>
          <TabsTrigger value="node">Node.js</TabsTrigger>
          <TabsTrigger value="python">Python</TabsTrigger>
        </TabsList>
        <TabsContent value="node">
          <CodeBlock code={NODE} label="Node.js example" />
        </TabsContent>
        <TabsContent value="python">
          <CodeBlock code={PYTHON} label="Python example" />
        </TabsContent>
      </Tabs>
    </div>
  );
}
