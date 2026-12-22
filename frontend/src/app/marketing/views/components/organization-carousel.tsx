import { cn } from "@wavenexa/ui";
import type { OrganizationLogo } from "@/app/marketing/models/constants/sample-organizations";

export interface OrganizationCarouselProps {
  organizations: readonly OrganizationLogo[];
  /** Accessible label for the carousel region. */
  label?: string;
  className?: string;
}

function LogoItem({ org }: { org: OrganizationLogo }) {
  const content = (
    <span className="group/logo flex h-12 shrink-0 items-center gap-2.5 rounded-xl px-2 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 sm:gap-3">
      <img
        src={org.logoPath}
        alt=""
        width={28}
        height={28}
        loading="eager"
        decoding="async"
        className="size-6 shrink-0 rounded-lg opacity-65 grayscale transition-[filter,opacity] duration-300 group-hover/logo:opacity-100 group-hover/logo:grayscale-0 group-focus-within/logo:opacity-100 group-focus-within/logo:grayscale-0 sm:size-7"
      />
      <span className="whitespace-nowrap text-[13px] font-semibold tracking-tight text-slate-500 transition-colors duration-300 group-hover/logo:text-primary group-focus-within/logo:text-primary sm:text-sm">
        {org.name}
      </span>
    </span>
  );

  if (org.websiteUrl) {
    return (
      <li className="flex shrink-0 items-center justify-center px-4 sm:px-5 lg:px-6">
        <a
          href={org.websiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          {content}
        </a>
      </li>
    );
  }

  return (
    <li className="flex shrink-0 items-center justify-center px-4 sm:px-5 lg:px-6" tabIndex={0}>
      {content}
    </li>
  );
}

/**
 * Reusable, seamlessly looping horizontal organization logo carousel.
 * - Uses GPU-composited CSS keyframes (`animate-marquee` in globals.css) with a duplicated track.
 * - Pauses smoothly on hover, keyboard focus, or the accessible Pause/Resume toggle.
 * - Respects `prefers-reduced-motion` by falling back to a static, manually scrollable row.
 */
export function OrganizationCarousel({
  organizations,
  label = "Organizations logo showcase",
  className,
}: OrganizationCarouselProps) {
  if (!organizations.length) return null;

  return (
    <div className={cn("w-full min-w-0", className)} role="region" aria-roledescription="carousel" aria-label={label}>
      <div
        className={cn(
          "group relative w-full overflow-hidden mask-fade-x",
          "motion-reduce:overflow-x-auto motion-reduce:[mask-image:none] motion-reduce:overscroll-x-contain",
        )}
      >
        <div
          className={cn(
            "flex w-max items-center animate-marquee",
            "group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused]",
            "motion-reduce:w-auto motion-reduce:animate-none motion-reduce:justify-start",
          )}
          style={{ animationDuration: "44s" }}
        >
          <ul className="flex shrink-0 items-center" aria-label={label}>
            {organizations.map((org) => (
              <LogoItem key={org.id} org={org} />
            ))}
          </ul>
          {/* Duplicate sequence creates an infinite, jump-free loop; hidden from assistive tech & reduced motion. */}
          <ul className="flex shrink-0 items-center motion-reduce:hidden" aria-hidden="true">
            {organizations.map((org) => (
              <li key={`dup-${org.id}`} className="flex shrink-0 items-center justify-center px-4 sm:px-5 lg:px-6">
                <span className="group/logo flex h-12 shrink-0 items-center gap-2.5 rounded-xl px-2 sm:gap-3">
                  <img
                    src={org.logoPath}
                    alt=""
                    width={28}
                    height={28}
                    loading="eager"
                    decoding="async"
                    className="size-6 shrink-0 rounded-lg opacity-65 grayscale transition-[filter,opacity] duration-300 group-hover/logo:opacity-100 group-hover/logo:grayscale-0 sm:size-7"
                  />
                  <span className="whitespace-nowrap text-[13px] font-semibold tracking-tight text-slate-500 transition-colors duration-300 group-hover/logo:text-primary sm:text-sm">
                    {org.name}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
