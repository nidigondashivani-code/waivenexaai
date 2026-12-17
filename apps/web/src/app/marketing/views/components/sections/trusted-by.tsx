import { customers } from "@/config/site";

/** Customer wordmarks in an infinite marquee (pauses on hover; static with reduced motion). */
export function TrustedBy() {
  const row = [...customers, ...customers];
  return (
    <section aria-labelledby="trusted-title" className="border-y border-primary/8 bg-gradient-to-b from-white to-primary-soft/25 py-12">
      <div className="container-site">
        <h2 id="trusted-title" className="text-center text-sm font-medium text-muted-foreground">
          Trusted by <span className="font-semibold text-foreground">2,000+ businesses</span> across banking, healthcare, retail and travel
        </h2>
        <div className="mask-fade-x group mt-8 overflow-hidden">
          <ul className="animate-marquee flex w-max items-center gap-14 group-hover:[animation-play-state:paused] sm:gap-20">
            {row.map((name, i) => (
              <li
                key={`${name}-${i}`}
                aria-hidden={i >= customers.length}
                className="flex items-center gap-2.5 whitespace-nowrap text-lg font-bold tracking-tight text-ink-400 transition-colors hover:text-ink-700"
              >
                <Monogram name={name} />
                {name}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Monogram({ name }: { name: string }) {
  const shapes = ["rounded-full", "rounded-md", "rounded-[40%_10%]", "rotate-45 rounded-sm"];
  const shape = shapes[name.length % shapes.length];
  return <span aria-hidden className={`inline-block size-5 bg-current opacity-80 ${shape}`} />;
}
