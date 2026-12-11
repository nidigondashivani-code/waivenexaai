/**
 * @wavenexa/ui-components — WaveNexa AI design system.
 *
 * Entry points:
 *   "@wavenexa/ui-components"            components, theme, motion, hooks, utils
 *   "@wavenexa/ui-components/styles.css" Tailwind v4 theme (import once in the app's global CSS)
 *   "@wavenexa/ui-components/icons"      Lucide icon set + Icon / IconTile / Logo
 *   "@wavenexa/ui-components/charts"     Recharts-based chart primitives & presets
 *   "@wavenexa/ui-components/tokens"     design tokens as TypeScript constants
 *   "@wavenexa/ui-components/motion"     Framer Motion variants & primitives
 */

// Utilities & hooks
export { cn } from "./lib/utils";
export * from "./hooks";

// Theme
export * from "./theme";

// Motion
export { Reveal, Stagger, StaggerItem, SwitchTransition, transitions, interactions, motionPresets } from "./motion";

// Typography
export * from "./components/typography";

// Actions
export * from "./components/button";
export * from "./components/spinner";
export * from "./components/badge";

// Forms
export * from "./components/label";
export * from "./components/input";
export * from "./components/form-field";
export * from "./components/checkbox";
export * from "./components/select";
export * from "./components/otp-input";
export * from "./components/password-strength";

// Overlays
export * from "./components/dropdown-menu";
export * from "./components/popover";
export * from "./components/dialog";
export * from "./components/sheet";
export * from "./components/toast";

// Data display
export * from "./components/card";
export * from "./components/stat-card";
export * from "./components/table";
export * from "./components/pagination";
export * from "./components/avatar";
export * from "./components/tabs";
export * from "./components/feedback";
export { Icon, IconTile, Logo, iconSizes, type IconProps, type IconSize, type IconTileProps } from "./components/icon";

// Navigation & layout
export * from "./components/sidebar";
export * from "./components/header";
export * from "./components/breadcrumb";
