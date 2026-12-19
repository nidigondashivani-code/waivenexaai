// Compare literal and templated organization API calls against the API reference of the running server.
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { fileURLToPath, pathToFileURL } from "node:url";

export async function audit(url = "http://localhost:4000/docs/json") {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error(`OpenAPI returned ${response.status}`);
  const { paths } = await response.json();
  const normalize = path => path.split("?")[0].replace(/\{[^}]+\}/g, ":id").replace(/\/$/, "");
  const routes = new Set();
  for (const [path, operations] of Object.entries(paths)) {
    for (const method of Object.keys(operations)) {
      if (/^(get|put|post|patch|delete)$/.test(method)) routes.add(method + " " + normalize(path));
    }
  }
  const calls = new Set();
  // Organization-scoped client code: the foundation-era modules, the shared layer and the dashboard shell.
  const areas = [
    "features/authentication/account", "features/dashboard", "features/developer", "features/foundation",
    "features/notifications", "features/organization", "features/settings", "shared", "layouts/dashboard",
    "features/voice-platform",
  ];
  for (const area of areas) {
    const root = fileURLToPath(new URL("../frontend/src/" + area, import.meta.url));
    for (const file of readdirSync(root, { recursive: true }).filter(f => /\.tsx?$/.test(f))) {
      const code = readFileSync(root + "/" + file, "utf8");
      if (!code.includes("api.")) continue;
      const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest);
      function visit(node) {
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
          const { expression, name } = node.expression;
          const arg = node.arguments[0];
          if (ts.isIdentifier(expression) && expression.text === "api" && arg && /^(get|post|upload|download|patch|put|delete)$/.test(name.text)) {
            const candidates = ts.isStringLiteralLike(arg) ? [arg.text] : ts.isTemplateExpression(arg)
              ? arg.templateSpans.reduce((prefixes, { expression, literal }) => {
                  const values = ts.isConditionalExpression(expression) && ts.isStringLiteralLike(expression.whenTrue)
                    && ts.isStringLiteralLike(expression.whenFalse)
                    ? [expression.whenTrue.text, expression.whenFalse.text] : [":id"];
                  return prefixes.flatMap(prefix => values.map(value => prefix + value + literal.text));
                }, [arg.head.text])
              : [];
            for (const path of candidates) {
              if (!path.startsWith("/")) continue;
              const method = ({ upload: "post", download: "get" })[name.text] ?? name.text;
              const prefix = area === "features/voice-platform" ? "/voice" : "";
              calls.add(method + " /api/v1/organizations/:id" + prefix + normalize(path));
            }
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  }
  const missing = [...calls].filter(call => !routes.has(call)).sort();
  console.log(`${routes.size} registered operations, ${calls.size} distinct client calls, ${missing.length} unmatched`);
  for (const call of missing) console.log(call.replace("/api/v1/organizations/:id", ""));
  return missing.length;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href && await audit(process.argv[2])) process.exitCode = 1;
