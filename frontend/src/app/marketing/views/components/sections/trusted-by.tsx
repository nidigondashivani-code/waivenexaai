import { useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { API_URL } from "@/config/runtime";
import { CountUp } from "../count-up";
import { OrganizationCarousel } from "../organization-carousel";
import { SAMPLE_ORGANIZATIONS } from "@/app/marketing/models/constants/sample-organizations";

export function TrustedBy() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch(API_URL + "/public/platform", {
          signal: controller.signal, credentials: "omit", cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const data = (await response.json()) as { organizations?: unknown };
        setCount(Number.isSafeInteger(data.organizations) && (data.organizations as number) >= 0 ? (data.organizations as number) : null);
      } catch {
        if (!controller.signal.aborted) {
          setCount(null);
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
        <OrganizationCarousel organizations={SAMPLE_ORGANIZATIONS} label="Featured organizations" />
      </div>
    </section>
  );
}
