import { CurrencySelector } from "@/currency";
import { branding } from "@/config/branding";
import { BrandName } from "@/components/branding/BrandName";
import { Logo } from "@/components/branding/Logo";
import { Link } from "@/shared/controllers/router";

import { footerColumns } from "@/config/site";

const social = [
  {
    label: `${branding.name} on LinkedIn`,
    href: "https://www.linkedin.com/in/godavari-wave-hyderabad-a1a09a457",
    path: "M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9h4v12H3zM9 9h3.8v1.7h.05c.53-1 1.83-2.05 3.77-2.05C20.6 8.65 21 11.2 21 14.5V21h-4v-5.8c0-1.4-.03-3.2-1.95-3.2-1.96 0-2.25 1.52-2.25 3.1V21H9z",
  },
  {
    label: `${branding.name} on X`,
    href: "#",
    path: "M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.78zm-1.08 16.2h1.7L7.4 4.73H5.58z",
  },
  {
    label: `${branding.name} on YouTube`,
    href: "#",
    path: "M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.8 3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8zM9.75 15.02V8.98L15.5 12z",
  },
  {
    label: `${branding.name} on Instagram`,
    href: "https://www.instagram.com/godavariwave_hyd/",
    path: "M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2zm-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6zm9.65 1.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  },
  {
    label: `${branding.name} on Facebook`,
    href: "https://www.facebook.com/profile.php?id=61595608555722",
    path: "M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.99 3.66 9.12 8.44 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.77l-.44 2.89h-2.33v6.99C18.34 21.12 22 16.99 22 12z",
  },
];

export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-primary/10 bg-gradient-to-b from-white to-primary-soft/30">
      <div className="container-site py-16">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)] lg:gap-10">
          <div className="flex max-w-sm flex-col gap-5">
            <Link href="/" aria-label={`${branding.name} home`} className="w-fit">
              <Logo />
            </Link>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {branding.product}
            </p>
            <ul className="flex flex-wrap gap-2">
              {social.map((s) => {
                const external = s.href.startsWith("http");
                return (
                  <li key={s.label}>
                    <a
                      href={s.href}
                      aria-label={s.label}
                      target={external ? "_blank" : undefined}
                      rel={external ? "noopener noreferrer" : undefined}
                      className="grid size-9 place-items-center rounded-lg border border-primary/12 bg-white text-muted-foreground transition-colors hover:border-primary/30 hover:text-primary"
                    >
                      <svg aria-hidden viewBox="0 0 24 24" className="size-4 fill-current">
                        <path d={s.path} />
                      </svg>
                    </a>
                  </li>
                );
              })}
            </ul>
            <CurrencySelector />
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-3 gap-y-7 [overflow-wrap:anywhere] sm:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4">
            {footerColumns.map((col) => (
              <div key={col.title}>
                <h2 className="text-sm font-bold text-foreground">{col.title}</h2>
                <ul className="mt-4 flex flex-col gap-2.5">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      <Link href={l.href} className="text-sm text-muted-foreground transition-colors hover:text-primary">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-14 flex flex-col items-center justify-between gap-4 border-t border-primary/10 pt-8 text-sm text-muted-foreground sm:flex-row">
          <p>
            © {year} <BrandName />. All rights reserved.
          </p>
          <p className="flex items-center gap-2">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2 rounded-full bg-success" />
            </span>
            All systems operational
          </p>
        </div>
      </div>
    </footer>
  );
}
