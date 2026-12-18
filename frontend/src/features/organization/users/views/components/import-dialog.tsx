import * as React from "react";
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@wavenexa/ui";
import { Download, FileSpreadsheet } from "lucide-react";
import { FileUpload } from "@/shared";
import { useUserMutations } from "@/features/organization/users/services/api";
import type { ImportSummary } from "@/features/organization/users/models/types";

const TEMPLATE = "Email,First name,Last name,Role,Department,Job title\r\nasha@company.com,Asha,Kumar,Employee,Sales,Account Executive\r\n";

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "members-import-template.csv" });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const STATUS_TONE = { invited: "success", skipped: "secondary", failed: "destructive" } as const;

/** Bulk invite from CSV, with a result per row. */
export function ImportUsersDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { importCsv } = useUserMutations();
  const [summary, setSummary] = React.useState<ImportSummary | null>(null);

  React.useEffect(() => {
    if (!open) setSummary(null);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(o) => !importCsv.isPending && onOpenChange(o)}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Import people from CSV</DialogTitle>
          <DialogDescription>
            Everyone in the file gets an invitation email. Columns: <span className="font-medium text-foreground">Email</span> (required), First name, Last name, Role, Department, Job title. Up to 500 rows.
          </DialogDescription>
        </DialogHeader>

        {!summary ? (
          <div className="grid gap-3">
            <FileUpload
              accept=".csv,text/csv"
              multiple={false}
              maxSize={1_000_000}
              hint="CSV up to 1 MB"
              disabled={importCsv.isPending}
              onUpload={async (file) => setSummary(await importCsv.mutateAsync(file))}
            />
            <Button variant="link" size="sm" leftIcon={<Download />} className="justify-self-start" onClick={downloadTemplate}>
              Download a template
            </Button>
          </div>
        ) : (
          <div className="grid gap-4">
            <div className="grid grid-cols-3 gap-3 text-center" aria-live="polite">
              {(
                [
                  ["Invited", summary.invited, "text-success-700"],
                  ["Skipped", summary.skipped, "text-muted-foreground"],
                  ["Failed", summary.failed, "text-destructive"],
                ] as const
              ).map(([label, n, tone]) => (
                <div key={label} className="rounded-xl border border-border p-3">
                  <div className={`text-2xl font-extrabold tabular-nums ${tone}`}>{n}</div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
                </div>
              ))}
            </div>
            <div className="max-h-72 overflow-y-auto rounded-xl border border-border scrollbar-thin">
              <Table aria-label="Import results" density="compact">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-14">Row</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Result</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.results.map((r) => (
                    <TableRow key={r.row}>
                      <TableCell className="tabular-nums text-muted-foreground">{r.row}</TableCell>
                      <TableCell className="max-w-48 truncate">{r.email ?? "—"}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={STATUS_TONE[r.status]} size="sm" dot>
                            {r.status === "invited" ? "Invited" : r.status === "skipped" ? "Skipped" : "Failed"}
                          </Badge>
                          {r.message && <span className="text-xs text-muted-foreground">{r.message}</span>}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        <DialogFooter>
          {summary && (
            <Button variant="outline" leftIcon={<FileSpreadsheet />} onClick={() => setSummary(null)}>
              Import another file
            </Button>
          )}
          <Button onClick={() => onOpenChange(false)} disabled={importCsv.isPending}>
            {summary ? "Done" : "Cancel"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
