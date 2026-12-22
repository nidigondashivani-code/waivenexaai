import { useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { API_URL } from "@/config/runtime";
import { CountUp } from "../count-up";
import { OrganizationCarousel } from "../organization-carousel";
import { SAMPLE_ORGANIZATIONS } from "@/app/marketing/models/constants/sample-organizations";

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
  return (words[0] ?? "").slice(0, 2).toUpperCase();
}

export function TrustedBy() {
  const [count, setCount] = useState<number | null>(null);
  const [createdOrgs, setCreatedOrgs] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch(API_URL + "/public/platform", {
          signal: controller.signal, credentials: "omit", cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const data = (await response.json()) as { organizations?: unknown; organizationNames?: unknown };
        setCount(Number.isSafeInteger(data.organizations) && (data.organizations as number) >= 0 ? (data.organizations as number) : null);
        setCreatedOrgs(
          Array.isArray(data.organizationNames)
            ? data.organizationNames.filter((n): n is string => typeof n === "string" && n.trim().length > 0)
            : [],
        );
      } catch {
        if (!controller.signal.aborted) {
          setCount(null);
          setCreatedOrgs([]);
        }
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);

  return (
    <section aria-label="Platform activity" className="overflow-hidden border-y border-primary/8 bg-gradient-to-b from-white to-primary-soft/25 py-8 sm:py-10">
      <div className="container-site flex flex-col items-center gap-6">
        {count !== null && (
          <div className="flex flex-wrap items-center justify-center gap-4">
            <span className="rounded-2xl bg-primary-soft p-3 text-primary"><Building2 aria-hidden="true" /></span>
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                <span className="mr-2 text-3xl font-extrabold text-primary"><CountUp value={String(count)} /></span>
                {count === 1 ? "organization" : "organizations"} on GAVOX AI
              </h2>
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="size-2 rounded-full bg-emerald-500" /> Updated every 30 seconds
              </p>
            </div>
          </div>
        )}
        {createdOrgs.length > 0 && (
          <div className="flex w-full max-w-4xl flex-col items-center gap-2.5">
            <p className="text-center text-[11px] font-medium uppercase tracking-[0.14em] text-primary/75">
              Organizations on GAVOX AI
            </p>
            <ul className="flex flex-wrap items-center justify-center gap-2.5" aria-label="Registered organizations">
              {createdOrgs.map((name, idx) => (
                <li
                  key={`${name}-${idx}`}
                  className="inline-flex max-w-full items-center gap-2 rounded-full border border-primary/15 bg-white px-3 py-1.5 text-sm font-semibold text-foreground shadow-xs"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-6 shrink-0 place-items-center rounded-md bg-brand-gradient text-[10px] font-bold text-white"
                  >
                    {initialsOf(name)}
                  </span>
                  <span className="truncate">{name}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <OrganizationCarousel organizations={SAMPLE_ORGANIZATIONS} label="Featured organizations" />
      </div>
    </section>
  );
}
