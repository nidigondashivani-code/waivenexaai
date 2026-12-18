import { branding } from "@/config/branding";
import { brandAssets } from "./BrandAssets";

export function Logo({ size = "md", showWordmark = true, stacked = false }: {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  stacked?: boolean;
}) {
  const height = { sm: 30, md: 38, lg: 46 }[size];
  const source = !showWordmark ? brandAssets.icon : stacked ? brandAssets.logo : brandAssets.horizontal;
  return (
    <img src={source} alt={branding.name}
      width={stacked ? 154 : showWordmark ? height * 4.42 : height} height={stacked ? 121 : height}
      className="block dark:rounded-md dark:bg-white dark:p-1" />
  );
}
