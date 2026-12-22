import * as React from "react";
import { Coins } from "lucide-react";
import { Card, Progress, cn } from "@wavenexa/ui";

export interface CreditUsageCardProps {
  title?: string;
  totalCredits: number;
  usedCredits: number;
  remainingCredits: number;
  className?: string;
}

export function CreditUsageCard({
  title = "AI Credits",
  totalCredits,
  usedCredits,
  remainingCredits,
  className,
}: CreditUsageCardProps) {
  const pct = totalCredits > 0 ? Math.min(100, Math.round((usedCredits / totalCredits) * 100)) : 0;
  const tone = pct >= 90 ? "bg-destructive" : pct >= 75 ? "bg-warning" : "bg-primary";

  return (
    <Card className={cn("p-5", className)}>
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <Coins className="size-4 text-primary" aria-hidden />
          {title}
        </h3>
        <span className="text-xs font-semibold text-muted-foreground tabular-nums">{pct}% used</span>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 text-sm min-[360px]:grid-cols-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Total</p>
          <p className="font-bold tabular-nums [overflow-wrap:anywhere]">{totalCredits.toLocaleString("en-IN")}</p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Used</p>
          <p className="font-bold tabular-nums [overflow-wrap:anywhere]">{usedCredits.toLocaleString("en-IN")}</p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Remaining</p>
          <p className="font-bold text-primary tabular-nums [overflow-wrap:anywhere]">{remainingCredits.toLocaleString("en-IN")}</p>
        </div>
      </div>
      <Progress value={pct} indicatorClassName={tone} className="mt-4" aria-label="AI Credits used" />
    </Card>
  );
}
