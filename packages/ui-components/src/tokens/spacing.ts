/** 4px base grid. Tailwind: `p-1` = 4px, `gap-6` = 24px. */
export const spacingUnit = 4;

export const spacing = {
  0: "0px", px: "1px", 0.5: "2px", 1: "4px", 1.5: "6px", 2: "8px", 2.5: "10px", 3: "12px", 4: "16px",
  5: "20px", 6: "24px", 8: "32px", 10: "40px", 12: "48px", 16: "64px", 20: "80px", 24: "96px", 32: "128px",
} as const;

/** Layout dimensions exposed as CSS variables in styles/globals.css. */
export const layout = {
  headerHeight: "var(--header-height)",          // 4rem
  sidebarWidth: "var(--sidebar-width)",          // 16rem
  sidebarWidthCollapsed: "var(--sidebar-width-collapsed)", // 4.25rem
  contentMaxWidth: "var(--content-max-width)",   // 90rem
} as const;

export const radius = {
  xs: "var(--radius-xs)", sm: "var(--radius-sm)", md: "var(--radius-md)", lg: "var(--radius-lg)",
  xl: "var(--radius-xl)", "2xl": "var(--radius-2xl)", "3xl": "var(--radius-3xl)", full: "9999px",
} as const;
