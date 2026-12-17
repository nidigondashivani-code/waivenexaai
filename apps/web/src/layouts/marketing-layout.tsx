import * as React from "react";
import { Outlet } from "react-router";
import { MotionFeatures } from "@wavenexa/ui-components";
import { SectionSkeleton } from "@/shared/components/lazy";
import { Footer } from "@/modules/marketing/components/footer";
import { Navbar } from "@/modules/marketing/components/navbar";

/** Marketing layout: public pages with the sticky site navigation and footer. Always light. */
export default function MarketingLayout() {
  return (
    <MotionFeatures>
      <div className="bg-white">
        <Navbar />
        <main id="main">
          {/* Route-level Suspense fallback for marketing pages during navigation. */}
          <React.Suspense fallback={<SectionSkeleton className="min-h-[70vh] pt-32" label="Loading page" />}>
            <Outlet />
          </React.Suspense>
        </main>
        <Footer />
      </div>
    </MotionFeatures>
  );
}
