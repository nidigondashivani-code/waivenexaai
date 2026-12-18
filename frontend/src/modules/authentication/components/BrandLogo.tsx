import { BrandHeader } from "@/components/branding/BrandHeader";
import { Link } from "@/shared/controllers/router";
import { BRAND_NAME } from "../constants";

/** Logo mark and product name, linking to the home page. */
export function BrandLogo() {
  return (
    <Link
      href="/"
      aria-label={`${BRAND_NAME} home`}
      className="inline-flex w-fit items-center gap-3 rounded-lg text-lg font-extrabold tracking-tight focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
    >
      <BrandHeader />
    </Link>
  );
}
