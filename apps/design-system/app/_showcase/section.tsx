import * as React from "react";
import { Eyebrow, Heading, Text, cn } from "@wavenexa/ui-components";

export function Section({
  id,
  eyebrow,
  title,
  description,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 border-b border-border py-14 first:pt-6 last:border-0">
      <div className="mb-8 space-y-2">
        <Eyebrow>{eyebrow}</Eyebrow>
        <Heading as="h2" size="h2">
          {title}
        </Heading>
        {description && (
          <Text tone="muted" className="max-w-2xl">
            {description}
          </Text>
        )}
      </div>
      <div className="space-y-8">{children}</div>
    </section>
  );
}

export function Demo({ title, children, className }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className="space-y-3">
      {title && <p className="font-mono text-2xs uppercase tracking-widest text-muted-foreground">{title}</p>}
      <div className={cn("rounded-2xl border border-border bg-card p-6 shadow-xs", className)}>{children}</div>
    </div>
  );
}
