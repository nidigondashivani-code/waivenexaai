# @wavenexa/marketing-website

The public WaveNexa AI landing site. Built with Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4,
Framer Motion and the shared `@wavenexa/ui-components` design system (shadcn/ui-style components, blue accent preset).

```bash
npm run dev:web        # http://localhost:3200
npm run build:web
npm run typecheck:web
```

Copy `.env.example` to `.env.local` and set:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin, used for metadata, Open Graph, `sitemap.xml` and `robots.txt` |
| `NEXT_PUBLIC_APP_URL` | Authentication portal; "Sign in" goes to `/login` and "Get started" to `/register` |

## Structure

```
app/
  layout.tsx            fonts, SEO metadata, skip link, reduced-motion config, data-accent="blue"
  page.tsx              composes the 18 sections in order
  opengraph-image.tsx   generated 1200×630 social card
  sitemap.ts, robots.ts, icon.svg
components/
  layout/               navbar (sticky, active-section pill, mobile sheet), footer
  sections/             hero, trusted-by, platform-overview, product-ecosystem, analytics,
                        integrations, security, pricing, testimonials, faq, final-cta
  feature-split.tsx     shared layout for Agent Builder, Voice, WhatsApp, Knowledge, Workflows
  visuals/              animated product mock-ups (AI ecosystem orbit, agent canvas, live call,
                        WhatsApp phone, RAG retrieval, workflow run, analytics dashboard)
  section.tsx           Section, SectionHeading, Kicker, GlassCard primitives
  json-ld.tsx           Organization, SoftwareApplication offers and FAQPage structured data
lib/
  site.ts               all copy, prices, FAQs, nav and footer links (edit content here)
  icons.tsx             name → icon map so content stays plain data
```

Sections are presentational: copy changes happen in `lib/site.ts`.

## Accessibility and performance

- Landmarks (`header`/`nav`/`main`/`footer`), one `h1`, every section labelled by its heading, and a skip link.
- Keyboard support:
  - The billing toggle is a radiogroup that responds to the arrow keys.
  - The FAQ uses `aria-expanded` / `aria-controls`.
  - The mobile menu is a focus-trapped dialog.
- Decorative visuals are `aria-hidden`.
- Every animation respects `prefers-reduced-motion`: Framer Motion via `MotionConfig`, and CSS for the marquee and smooth scroll. The product mock-ups only animate while on screen.
- The page is fully static. Recharts loads on demand for the analytics mock-up.

## Before launch

Customer names, testimonials, headline figures, compliance badges, prices and the `sales@wavenexa.ai` address
in `lib/site.ts` are **sample content**. Replace them with verified information. Footer links for
About, Careers, Docs, Legal and similar pages point to `#` until those pages exist.
