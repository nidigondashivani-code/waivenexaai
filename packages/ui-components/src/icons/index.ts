/**
 * Icon set — the design system standardises on Lucide (https://lucide.dev).
 *
 *   import { Mail, Users } from "@wavenexa/ui-components/icons";
 *   <Icon icon={Mail} size="lg" />   or   <Mail className="size-4" />
 *
 * Re-exported from a separate entry point so apps tree-shake unused icons.
 */
export * from "lucide-react";
export { Icon, IconTile, Logo, iconSizes, type IconProps, type IconSize, type IconTileProps } from "../components/icon";
