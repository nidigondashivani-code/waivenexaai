import * as React from "react";
import { Outlet } from "react-router";
import { MotionFeatures } from "@wavenexa/ui";
import { SectionSkeleton } from "@/shared/views/components/lazy";
import { Footer } from "@/app/marketing/views/components/footer";
import { Navbar } from "@/app/marketing/views/components/navbar";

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
