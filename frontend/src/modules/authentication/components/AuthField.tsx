import type { ComponentProps } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertCircle } from "lucide-react";
import { FormField } from "@wavenexa/ui";

export function AuthField(props: ComponentProps<typeof FormField>) {
  const reduce = useReducedMotion();
  return (
    <FormField
      {...props}
      className="min-w-0 gap-1"
      renderError={(id, error) => (
        <div id={id} aria-live="polite" aria-atomic="true" className="min-h-4 [overflow-wrap:anywhere] max-[480px]:min-h-8">
          <AnimatePresence>
            {error && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduce ? 0 : 0.17 }}
                className="flex items-start gap-1.5 text-xs leading-4 font-medium text-destructive"
              >
                <AlertCircle aria-hidden className="mt-px size-3.5 shrink-0" />
                {error}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      )}
    />
  );
}
