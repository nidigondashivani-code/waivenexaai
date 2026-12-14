import { MotionFeatures } from "@wavenexa/ui-components";
import { Footer } from "@/components/marketing/footer";
import { Navbar } from "@/components/marketing/navbar";

/** Marketing layout: public pages with the sticky site navigation and footer. Always light. */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <MotionFeatures>
      <div className="bg-white">
        <Navbar />
        <main id="main">{children}</main>
        <Footer />
      </div>
    </MotionFeatures>
  );
}
