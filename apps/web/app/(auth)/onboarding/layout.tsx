import type { Metadata } from "next";
import { MotionFeatures } from "@wavenexa/ui-components";

export const metadata: Metadata = { title: "Set up your organization", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <MotionFeatures>{children}</MotionFeatures>;
}
