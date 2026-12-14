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
 *
 * Exports are listed by name on purpose. With `export *`, a server component importing one thing from here makes
 * Next.js send the browser every client component in the package.
 */

// Utilities & hooks
export { cn } from "./lib/utils";
export { useBreakpoint, useIsMobile, useMediaQuery } from "./hooks";

// Theme
export {
  defaultThemeConfig,
  defineTheme,
  radiusPresets,
  themeAccents,
  ThemeModeSelect,
  ThemeProvider,
  ThemeToggle,
  useTheme,
  type ThemeAccent,
  type ThemeConfig,
  type ThemeMode,
  type ThemeProviderProps,
} from "./theme";

// Motion
export { MotionFeatures, Reveal, Stagger, StaggerItem, SwitchTransition, transitions, interactions, motionPresets } from "./motion";

// Typography
export {
  Code,
  Eyebrow,
  Heading,
  headingVariants,
  Kbd,
  Text,
  textVariants,
  type HeadingProps,
  type TextProps,
} from "./components/typography";

// Actions
export { Button, buttonVariants, type ButtonProps } from "./components/button";
export { Spinner, type SpinnerProps } from "./components/spinner";
export { Badge, badgeVariants, type BadgeProps } from "./components/badge";

// Forms
export { Label, type LabelProps } from "./components/label";
export { Input, inputVariants, PasswordInput, SearchInput, Textarea, type InputProps } from "./components/input";
export { FormField, type FormFieldProps } from "./components/form-field";
export { Checkbox, RadioGroup, RadioGroupItem, Switch } from "./components/checkbox";
export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "./components/select";
export { OtpInput, type OtpInputProps } from "./components/otp-input";
export { PasswordStrength, type PasswordScore, type PasswordStrengthProps } from "./components/password-strength";

// Overlays
export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  floatingSurface,
} from "./components/dropdown-menu";
export {
  Popover,
  PopoverAnchor,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
  SimpleTooltip,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./components/popover";
export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
  type DialogContentProps,
} from "./components/dialog";
export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  type SheetContentProps,
} from "./components/sheet";
export { toast, Toaster } from "./components/toast";

// Data display
export {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  cardVariants,
  type CardProps,
} from "./components/card";
export { StatCard, type StatCardProps } from "./components/stat-card";
export {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableEmpty,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
  TableSortButton,
  type SortDirection,
  type TableProps,
} from "./components/table";
export {
  pageRange,
  Pagination,
  PaginationButton,
  PaginationEllipsis,
  PaginationNext,
  PaginationPrevious,
} from "./components/pagination";
export { Avatar, AvatarGroup, initials, type AvatarProps } from "./components/avatar";
export { Tabs, TabsContent, TabsList, TabsTrigger, type TabsProps } from "./components/tabs";
export { Alert, EmptyState, Progress, Separator, Skeleton, type AlertProps } from "./components/feedback";
export { Icon, IconTile, Logo, iconSizes, type IconProps, type IconSize, type IconTileProps } from "./components/icon";

// Navigation & layout
export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
  type SidebarMenuButtonProps,
  type SidebarProps,
  type SidebarProviderProps,
} from "./components/sidebar";
export { AppHeader, PageHeader, type AppHeaderProps, type PageHeaderProps } from "./components/header";
export {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbTrail,
  type BreadcrumbTrailItem,
} from "./components/breadcrumb";
