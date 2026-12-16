import type { Metadata } from "next";
import Link from "next/link";
import { Button, Logo } from "@wavenexa/ui-components";
import { routes } from "@/config/routes";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };

/** Any URL that matches no page: a way back instead of the framework's bare 404. */
export default function NotFound() {
  return (
    <main id="main" className="grid min-h-svh place-items-center px-6 py-16">
      <div className="flex max-w-md flex-col items-center text-center">
        <Logo size="sm" />
        <p className="mt-10 text-sm font-semibold text-primary">404</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight">This page doesn't exist</h1>
        <p className="mt-3 text-muted-foreground">The link may be old, or the page may have moved.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild>
            <Link href={routes.dashboard}>Go to the dashboard</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={routes.home}>Home page</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
