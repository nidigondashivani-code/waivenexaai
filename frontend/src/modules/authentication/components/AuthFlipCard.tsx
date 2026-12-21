import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@wavenexa/ui";
import { useAutoFocus } from "../hooks/use-auto-focus";
import { LoginPanel } from "./LoginForm";
import { RegisterPanel } from "./RegisterForm";

export type AuthSide = "login" | "register";

const FLIP = { duration: 0.75, ease: [0.65, 0, 0.35, 1] } as const;

const FACE_STYLE: React.CSSProperties = { backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" };
/**
 * Both faces share one grid cell. On wide screens both stay in flow, so the card area is as tall as the
 * taller face whichever side shows: flipping or validating never changes the row height, and the brand
 * card beside it never moves. Each face is centered in that area. On narrower (stacked) screens the hidden
 * face is taken out of flow so the page is only as long as what is shown.
 */
const FACE_CLASS = "auth-face [grid-area:1/1] w-full min-w-0 self-start rounded-3xl p-4 min-[375px]:p-5 transition-opacity duration-200 sm:p-7 lg:self-center";
const HIDDEN_FACE_CLASS = "pointer-events-none max-lg:absolute max-lg:inset-x-0 max-lg:top-0";

/**
 * The sign-in / sign-up card. Sign-in is the front face and sign-up the back: following "Create Account"
 * or "Sign In" (or the browser's back and forward buttons) changes the URL and turns the card over, with
 * no page load. Only the rotation (a transform) is animated; no size is measured or animated. The sign-in panel resets on each turn; the hidden one is `inert`, so it can't be focused or read by
 * assistive technology. With reduced motion the faces cross-fade instead.
 */
export function AuthFlipCard({ side }: { side: AuthSide }) {
  const reduce = useReducedMotion();
  const autoFocus = useAutoFocus();
  const frontRef = React.useRef<HTMLElement>(null);
  const backRef = React.useRef<HTMLElement>(null);
  const flipped = side === "register";

  // Only the face shown on arrival may auto-focus. After a turn, focus moves once to the new face's first
  // field (unless the person has already put it somewhere else on the page).
  const [initialSide] = React.useState(side);
  const shown = React.useRef(flipped);
  React.useEffect(() => {
    if (shown.current === flipped) return;
    shown.current = flipped;
    const timer = setTimeout(() => {
      const face = flipped ? backRef.current : frontRef.current;
      const active = document.activeElement;
      if (active && active !== document.body && !active.closest("[data-auth-flip]")) return;
      if (!flipped) return face?.focus({ preventScroll: true });
      face?.querySelector<HTMLElement>("input:not([type=hidden]):not([disabled]), button:not([disabled])")?.focus({ preventScroll: true });
    }, reduce ? 50 : FLIP.duration * 1000);
    return () => clearTimeout(timer);
  }, [flipped, reduce]);

  return (
    <div data-auth-flip className="w-full" style={{ perspective: 1800 }}>
      <motion.div
        className="relative grid w-full grid-cols-1"
        style={{ transformStyle: "preserve-3d" }}
        initial={false}
        animate={{ rotateY: reduce ? 0 : flipped ? 180 : 0 }}
        transition={FLIP}
      >
        <section
          ref={frontRef}
          tabIndex={-1}
          aria-label="Sign in"
          aria-hidden={flipped || undefined}
          inert={flipped}
          className={cn(FACE_CLASS, flipped && HIDDEN_FACE_CLASS, reduce && flipped && "opacity-0")}
          style={FACE_STYLE}
        >
          <LoginPanel key={side} />
        </section>
        <section
          ref={backRef}
          aria-label="Create account"
          aria-hidden={!flipped || undefined}
          inert={!flipped}
          className={cn(FACE_CLASS, !flipped && HIDDEN_FACE_CLASS, reduce && !flipped && "opacity-0")}
          // Pre-rotated, so it reads the right way round once the card has turned.
          style={reduce ? FACE_STYLE : { ...FACE_STYLE, transform: "rotateY(180deg)" }}
        >
          <RegisterPanel autoFocus={autoFocus && initialSide === "register"} />
        </section>
      </motion.div>
    </div>
  );
}
