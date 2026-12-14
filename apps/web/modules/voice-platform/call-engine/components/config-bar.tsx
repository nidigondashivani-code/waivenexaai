"use client";

import { Alert, Button, Card } from "@wavenexa/ui-components";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Lock, RotateCcw, Save } from "lucide-react";

/*
 * Small always-present pieces of the call-engine settings tabs, split from ./config-editor so the
 * page can render them eagerly while the editors themselves are code-split.
 */

/* ------------------------------------------------------------------ unsaved changes */

export function ReadOnlyNote() {
  return (
    <Alert variant="neutral" icon={<Lock />} title="View only">
      You need the voice:manage permission to change call engine settings.
    </Alert>
  );
}

export function UnsavedBar({ show, saving, onSave, onDiscard }: { show: boolean; saving: boolean; onSave: () => void; onDiscard: () => void }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          className="sticky bottom-4 z-20"
          role="region"
          aria-label="Unsaved changes"
        >
          <Card padding="sm" className="flex-row flex-wrap items-center gap-3 border-primary/30 bg-surface/90 shadow-lg backdrop-blur-md">
            <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden />
            <p className="min-w-0 flex-1 text-sm font-medium">You have unsaved changes to the call engine.</p>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" leftIcon={<RotateCcw />} onClick={onDiscard} disabled={saving}>
                Discard
              </Button>
              <Button size="sm" leftIcon={<Save />} loading={saving} onClick={onSave}>
                Save changes
              </Button>
            </div>
          </Card>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
