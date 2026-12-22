# Responsive layout changes and verification

## December 2026 update

The current application has three roles. The four-role results below describe an earlier version. The browser suite uses the existing Owner test fixture and sample Super Admin metrics in the temporary Vite server. No manager sign-in is available.

- Shared buttons, cards, dialogs, dropdowns, form fields, popovers, sidebar and toast changes live in `frontend/ui/src/components/`. The sidebar uses width tokens from `styles/globals.css` and `tokens/spacing.ts`.
- The Super Admin page uses a 256px sidebar with a 72px collapsed state and keeps search below the 64px header. Billing, developer reference, knowledge search, voice agent, cloning, knowledge, provider and recording grids respond to available space. Voice options adapt to their containing panel.
- The marketing navbar bounds the Products dropdown. The OTP verification card reserves error space and wraps the countdown.
- `scripts/check-responsive.mjs` checks the document, main area and open dialogs at all ten requested viewport pairs from 320×568 through 2560×1440. It emulates zoom using viewport size and pixel density.

Edge passed 203 measurements with `--focused`, covering Super Admin, Owner, Employee, navigation, voice cloning and the Add Source sheet. Chrome passed 203 measurements with `--knowledge`, including all 12 Knowledge Intelligence subsections. Coverage overlaps. An earlier wider Chrome run recorded no horizontal overflow before stopping at the missing manager login. Live pricing and rates were unavailable.

Frontend tests passed 264 of 297 cases. Failures included mock credentials, permissions and routing expectations. All 337 dashboard smoke cases failed. Errors included missing mock handlers for credit balances and employee analytics. These results leave production readiness unverified.

Workspace lint (TypeScript checks) and the production build passed. Vite warned about two bundles over 500 kB. Backend tests with local server access had 474 passes, 86 failures and one skip. Failures included authorization, billing, OpenAPI and voice tests.

## Earlier implementation record

- **Landing and product pages**. The mobile Products menu expands in the drawer. Headings, pricing, footer columns and the currency menu fit narrow screens. The landing page now goes from Analytics to Pricing. Integrations and Security remain available in the dashboard.
- **Authentication**. Stacked branding and form cards use a single flexible column. The desktop flip layout keeps both faces in the same grid cell. Validation messages wrap, password controls have larger touch targets and OTP fields use less space on small phones.
- **Dashboard shell**. Tablets start with a collapsed sidebar and keep their own toggle state. The mobile drawer includes both switchers, closes on navigation and restores focus. Header controls can shrink, and grids respond to the workspace width.
- **Data and forms**. Tables keep secondary columns available by scrolling within the table region. Filters, pagination and actions wrap. Long URLs, select menus, dialogs, sheets, toasts and tabs have local sizing or scrolling constraints.
- **Modules**. Dashboard, activity, billing, developer, integrations, security, knowledge, voice agents, library, voice changer, workflow, conversations and analytics use flexible layouts. Workflow controls wrap, and charts size independently of their previous rendered width.

## Browser checks

Run `node scripts/check-responsive.mjs` from the repository root on Windows with Chrome installed, or add `--edge` for Edge. The script uses a separate Vite instance, a temporary browser profile and the existing mock accounts. Add `--focused` to retest the landing page, drawer, Developer page, voice analytics and agent builder.

Each browser ran 744 layout checks across 54 route visits, including the four dashboard roles. Measurements used 320, 360, 375, 390, 430, 640, 768, 1024, 1280, 1366, 1440, 1920 and 2560 CSS pixels. The landing page, login and dashboard also ran at 740 by 360 and at viewport and pixel-density equivalents of 80%, 90%, 100%, 125%, 150% and 200% zoom.

Chrome initially flagged the Developer page at 320px and voice analytics at 320px and 640px. Edge flagged the Developer page at 320px. After the fixes, both browsers passed 79 focused checks each. These also checked removal of the two landing sections and their links, the Products accordion, drawer dismissal and keyboard focus restoration.

The browser checks measure page width and selected interactions. They do not establish pixel-perfect rendering or exercise every nested dialog, permission or third-party login. The dashboard smoke suite exercised 332 mock cases across the four roles. No backend or database changes were needed for this work.

## Build and automated tests

The frontend production build and both TypeScript checks passed. Vite reported two JavaScript chunks above 500 kB after minification. Vitest reported 296 passing frontend tests in 30 files, in addition to the 332 dashboard checks. The jsdom runner printed a warning about navigation to another document. Browser layout measurements used Chrome and Edge.

## Limitations

Firefox, Safari and physical Android, iPhone and iPad devices were unavailable. Native browser zoom was approximated with CSS viewport and scale settings. The browser checks used reduced motion. The existing social sign-in component exposes Google only. No additional sign-in provider was added.

## Modified source and test files

- [frontend/src/app/marketing/controllers/pages/home-page.tsx](../frontend/src/app/marketing/controllers/pages/home-page.tsx)
- [frontend/src/app/marketing/views/components/feature-page/feature-hero.tsx](../frontend/src/app/marketing/views/components/feature-page/feature-hero.tsx)
- [frontend/src/app/marketing/views/components/footer.tsx](../frontend/src/app/marketing/views/components/footer.tsx)
- [frontend/src/app/marketing/views/components/navbar.tsx](../frontend/src/app/marketing/views/components/navbar.tsx)
- [frontend/src/app/marketing/views/components/section.tsx](../frontend/src/app/marketing/views/components/section.tsx)
- [frontend/src/app/marketing/views/components/sections/hero.tsx](../frontend/src/app/marketing/views/components/sections/hero.tsx)
- [frontend/src/app/marketing/views/components/sections/pricing.tsx](../frontend/src/app/marketing/views/components/sections/pricing.tsx)
- [frontend/src/config/site.ts](../frontend/src/config/site.ts)
- [frontend/src/currency.tsx](../frontend/src/currency.tsx)
- [frontend/src/features/dashboard/controllers/pages/dashboard-page.tsx](../frontend/src/features/dashboard/controllers/pages/dashboard-page.tsx)
- [frontend/src/features/developer/views/components/overview-tab.tsx](../frontend/src/features/developer/views/components/overview-tab.tsx)
- [frontend/src/features/foundation/activity/controllers/pages/activity-page.tsx](../frontend/src/features/foundation/activity/controllers/pages/activity-page.tsx)
- [frontend/src/features/foundation/activity/views/components/log-filter-bar.tsx](../frontend/src/features/foundation/activity/views/components/log-filter-bar.tsx)
- [frontend/src/features/foundation/billing/views/components/plans-tab.tsx](../frontend/src/features/foundation/billing/views/components/plans-tab.tsx)
- [frontend/src/features/foundation/integrations/controllers/pages/integrations-page.tsx](../frontend/src/features/foundation/integrations/controllers/pages/integrations-page.tsx)
- [frontend/src/features/foundation/security/views/components/overview-tab.tsx](../frontend/src/features/foundation/security/views/components/overview-tab.tsx)
- [frontend/src/features/knowledge-platform/controllers/pages/dashboard-page.tsx](../frontend/src/features/knowledge-platform/controllers/pages/dashboard-page.tsx)
- [frontend/src/features/knowledge-platform/views/components/ui.tsx](../frontend/src/features/knowledge-platform/views/components/ui.tsx)
- [frontend/src/features/voice-platform/agents/controllers/pages/agents-page.tsx](../frontend/src/features/voice-platform/agents/controllers/pages/agents-page.tsx)
- [frontend/src/features/voice-platform/agents/views/components/builder/stepper.tsx](../frontend/src/features/voice-platform/agents/views/components/builder/stepper.tsx)
- [frontend/src/features/voice-platform/analytics/controllers/pages/analytics-page.tsx](../frontend/src/features/voice-platform/analytics/controllers/pages/analytics-page.tsx)
- [frontend/src/features/voice-platform/analytics/views/components/analytics-charts.tsx](../frontend/src/features/voice-platform/analytics/views/components/analytics-charts.tsx)
- [frontend/src/features/voice-platform/conversation/views/components/conversation-detail.tsx](../frontend/src/features/voice-platform/conversation/views/components/conversation-detail.tsx)
- [frontend/src/features/voice-platform/dashboard/controllers/pages/dashboard-page.tsx](../frontend/src/features/voice-platform/dashboard/controllers/pages/dashboard-page.tsx)
- [frontend/src/features/voice-platform/library/controllers/pages/library-page.tsx](../frontend/src/features/voice-platform/library/controllers/pages/library-page.tsx)
- [frontend/src/features/voice-platform/voice-changer/controllers/pages/changer-page.tsx](../frontend/src/features/voice-platform/voice-changer/controllers/pages/changer-page.tsx)
- [frontend/src/features/voice-platform/workflow/controllers/pages/workflow-page.tsx](../frontend/src/features/voice-platform/workflow/controllers/pages/workflow-page.tsx)
- [frontend/src/features/voice-platform/workflow/views/components/pipeline.tsx](../frontend/src/features/voice-platform/workflow/views/components/pipeline.tsx)
- [frontend/src/features/voice-platform/workflow/views/components/test-run-panel.tsx](../frontend/src/features/voice-platform/workflow/views/components/test-run-panel.tsx)
- [frontend/src/layouts/dashboard/app-sidebar.tsx](../frontend/src/layouts/dashboard/app-sidebar.tsx)
- [frontend/src/layouts/dashboard/dashboard-shell.tsx](../frontend/src/layouts/dashboard/dashboard-shell.tsx)
- [frontend/src/layouts/dashboard/header/switchers.tsx](../frontend/src/layouts/dashboard/header/switchers.tsx)
- [frontend/src/layouts/dashboard/pricing-admin.tsx](../frontend/src/layouts/dashboard/pricing-admin.tsx)
- [frontend/src/layouts/dashboard/topbar.tsx](../frontend/src/layouts/dashboard/topbar.tsx)
- [frontend/src/modules/authentication/components/AuthField.tsx](../frontend/src/modules/authentication/components/AuthField.tsx)
- [frontend/src/modules/authentication/components/AuthFlipCard.tsx](../frontend/src/modules/authentication/components/AuthFlipCard.tsx)
- [frontend/src/modules/authentication/components/AuthLayout.tsx](../frontend/src/modules/authentication/components/AuthLayout.tsx)
- [frontend/src/modules/authentication/components/MarketingPanel.tsx](../frontend/src/modules/authentication/components/MarketingPanel.tsx)
- [frontend/src/modules/authentication/components/SocialLoginButtons.tsx](../frontend/src/modules/authentication/components/SocialLoginButtons.tsx)
- [frontend/src/shared/views/components/data-table.tsx](../frontend/src/shared/views/components/data-table.tsx)
- [frontend/ui/src/charts/chart.tsx](../frontend/ui/src/charts/chart.tsx)
- [frontend/ui/src/components/card.tsx](../frontend/ui/src/components/card.tsx)
- [frontend/ui/src/components/dialog.tsx](../frontend/ui/src/components/dialog.tsx)
- [frontend/ui/src/components/dropdown-menu.tsx](../frontend/ui/src/components/dropdown-menu.tsx)
- [frontend/ui/src/components/header.tsx](../frontend/ui/src/components/header.tsx)
- [frontend/ui/src/components/input.tsx](../frontend/ui/src/components/input.tsx)
- [frontend/ui/src/components/otp-input.tsx](../frontend/ui/src/components/otp-input.tsx)
- [frontend/ui/src/components/pagination.tsx](../frontend/ui/src/components/pagination.tsx)
- [frontend/ui/src/components/popover.tsx](../frontend/ui/src/components/popover.tsx)
- [frontend/ui/src/components/select.tsx](../frontend/ui/src/components/select.tsx)
- [frontend/ui/src/components/sheet.tsx](../frontend/ui/src/components/sheet.tsx)
- [frontend/ui/src/components/sidebar.tsx](../frontend/ui/src/components/sidebar.tsx)
- [frontend/ui/src/components/table.tsx](../frontend/ui/src/components/table.tsx)
- [frontend/ui/src/components/tabs.tsx](../frontend/ui/src/components/tabs.tsx)
- [frontend/ui/src/components/toast.tsx](../frontend/ui/src/components/toast.tsx)
- [scripts/check-responsive.mjs](../scripts/check-responsive.mjs)
