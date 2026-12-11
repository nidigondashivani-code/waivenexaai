"use client";

import * as React from "react";
import {
  Alert,
  Avatar,
  AvatarGroup,
  Badge,
  BreadcrumbTrail,
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  EmptyState,
  FormField,
  Input,
  Label,
  OtpInput,
  Pagination,
  PaginationButton,
  PaginationEllipsis,
  PaginationNext,
  PaginationPrevious,
  PasswordInput,
  PasswordStrength,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Progress,
  RadioGroup,
  RadioGroupItem,
  SearchInput,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  Separator,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SimpleTooltip,
  Skeleton,
  StatCard,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableSortButton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  TooltipProvider,
  pageRange,
  toast,
  type PasswordScore,
  type SortDirection,
} from "@wavenexa/ui-components";
import { Icon, IconTile, Logo } from "@wavenexa/ui-components/icons";
import {
  ArrowRight,
  Bot,
  Building2,
  Copy,
  Download,
  FolderOpen,
  Headphones,
  Home,
  Inbox,
  LogOut,
  Mail,
  MessageCircle,
  Mic,
  MoreHorizontal,
  Phone,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  User,
  Users,
  Workflow,
  Zap,
} from "lucide-react";
import { AreaChart, BarChart, DonutChart, LineChart, Sparkline, type ChartConfig } from "@wavenexa/ui-components/charts";
import { Demo, Section } from "./section";

/* ── Buttons ─────────────────────────────────────────────────────────────── */

export function ButtonSection() {
  const [loading, setLoading] = React.useState(false);
  return (
    <Section id="buttons" eyebrow="Components" title="Buttons" description="Nine variants, eight sizes, a loading state, icon slots and asChild for router links.">
      <Demo title="Variants">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="gradient">Gradient</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="soft">Soft</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="success">Success</Button>
          <Button variant="link">Link</Button>
        </div>
      </Demo>
      <Demo title="Sizes, icons & states">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="xs">Extra small</Button>
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
          <Button size="xl">Extra large</Button>
        </div>
        <Separator className="my-5" />
        <div className="flex flex-wrap items-center gap-3">
          <Button leftIcon={<Plus />}>New agent</Button>
          <Button variant="outline" rightIcon={<ArrowRight />}>
            Continue
          </Button>
          <Button
            loading={loading}
            onClick={() => {
              setLoading(true);
              setTimeout(() => setLoading(false), 1500);
            }}
          >
            {loading ? "Saving…" : "Click to load"}
          </Button>
          <Button disabled>Disabled</Button>
          <SimpleTooltip content="Upload">
            <Button size="icon-sm" variant="outline" aria-label="Upload">
              <Upload />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip content="Settings">
            <Button size="icon" variant="ghost" aria-label="Settings">
              <Settings />
            </Button>
          </SimpleTooltip>
          <Button size="icon-lg" aria-label="Start call">
            <Phone />
          </Button>
        </div>
      </Demo>
      <Demo title="Badges">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>Soft</Badge>
          <Badge variant="default">Default</Badge>
          <Badge variant="secondary">Secondary</Badge>
          <Badge variant="outline">Outline</Badge>
          <Badge variant="success" dot>
            Live
          </Badge>
          <Badge variant="warning" dot>
            Pending
          </Badge>
          <Badge variant="destructive" dot>
            Failed
          </Badge>
          <Badge variant="info">
            <Sparkles /> AI
          </Badge>
          <Badge size="sm">small</Badge>
          <Badge size="lg">large</Badge>
        </div>
      </Demo>
    </Section>
  );
}

/* ── Inputs ──────────────────────────────────────────────────────────────── */

function scoreOf(pw: string): PasswordScore {
  let s = 0;
  if (pw.length >= 10) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s as PasswordScore;
}

export function InputSection() {
  const [pw, setPw] = React.useState("");
  const [otp, setOtp] = React.useState("");
  return (
    <Section id="inputs" eyebrow="Components" title="Inputs & form controls" description="Presentational controls with consistent focus rings, invalid states and accessible label/description wiring through FormField.">
      <div className="grid gap-6 lg:grid-cols-2">
        <Demo title="Text fields">
          <div className="grid gap-5">
            <FormField label="Work email" description="We'll send a verification code." required>
              <Input type="email" placeholder="you@company.com" startAdornment={<Mail />} />
            </FormField>
            <FormField label="Password" labelAction={<Button variant="link" size="xs">Forgot?</Button>}>
              <PasswordInput placeholder="••••••••••" value={pw} onChange={(e) => setPw(e.target.value)} />
            </FormField>
            <PasswordStrength
              hidden={!pw}
              score={scoreOf(pw)}
              requirements={[
                { label: "10+ characters", met: pw.length >= 10 },
                { label: "Upper & lower case", met: /[A-Z]/.test(pw) && /[a-z]/.test(pw) },
                { label: "A number", met: /\d/.test(pw) },
                { label: "A symbol", met: /[^A-Za-z0-9]/.test(pw) },
              ]}
            />
            <FormField label="Company" error="This workspace URL is already taken.">
              <Input defaultValue="acme" endAdornment={<span className="font-mono text-2xs">.wavenexa.ai</span>} />
            </FormField>
            <SearchInput placeholder="Search contacts…" shortcut={<span className="font-mono text-2xs">⌘K</span>} />
            <div className="grid grid-cols-3 gap-2">
              <Input size="sm" placeholder="Small" />
              <Input placeholder="Medium" />
              <Input size="lg" placeholder="Large" />
            </div>
            <FormField label="Agent instructions">
              <Textarea placeholder="You are a friendly sales assistant…" />
            </FormField>
            <Input disabled placeholder="Disabled" />
          </div>
        </Demo>
        <div className="grid content-start gap-6">
          <Demo title="Selection controls">
            <div className="grid gap-5">
              <div className="flex items-center gap-2.5">
                <Checkbox id="remember" defaultChecked />
                <Label htmlFor="remember">Remember me for 30 days</Label>
              </div>
              <div className="flex items-center gap-2.5">
                <Checkbox id="terms" />
                <Label htmlFor="terms" className="font-normal text-muted-foreground">
                  I agree to the Terms and Privacy Policy
                </Label>
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <Label htmlFor="notif">Email notifications</Label>
                <Switch id="notif" defaultChecked />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="compact">Compact mode</Label>
                <Switch id="compact" size="sm" />
              </div>
              <Separator />
              <RadioGroup defaultValue="monthly">
                {[
                  ["monthly", "Monthly billing"],
                  ["yearly", "Yearly billing — save 20%"],
                ].map(([v, l]) => (
                  <div key={v} className="flex items-center gap-2.5">
                    <RadioGroupItem value={v!} id={v} />
                    <Label htmlFor={v} className="font-normal">
                      {l}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </div>
          </Demo>
          <Demo title="One-time code">
            <div className="space-y-3">
              <OtpInput value={otp} onChange={setOtp} onComplete={(v) => toast.success(`Code ${v} entered`)} />
              <p className="font-mono text-2xs text-muted-foreground">value: “{otp}”</p>
            </div>
          </Demo>
          <Demo title="Progress">
            <div className="space-y-3">
              <Progress value={72} />
              <Progress value={38} indicatorClassName="bg-success" />
            </div>
          </Demo>
        </div>
      </div>
    </Section>
  );
}

/* ── Dropdowns ───────────────────────────────────────────────────────────── */

export function DropdownSection() {
  const [cols, setCols] = React.useState({ email: true, phone: false });
  return (
    <Section id="dropdowns" eyebrow="Components" title="Dropdowns, select & popover" description="Radix-powered, keyboard accessible, collision-aware floating surfaces.">
      <Demo>
        <div className="flex flex-wrap items-start gap-4">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" rightIcon={<MoreHorizontal />}>
                Actions
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuLabel>My account</DropdownMenuLabel>
              <DropdownMenuGroup>
                <DropdownMenuItem>
                  <User /> Profile <DropdownMenuShortcut>⇧⌘P</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <Settings /> Settings <DropdownMenuShortcut>⌘,</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Users /> Invite users
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuItem>
                      <Mail /> Email
                    </DropdownMenuItem>
                    <DropdownMenuItem>
                      <MessageCircle /> WhatsApp
                    </DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Columns</DropdownMenuLabel>
              <DropdownMenuCheckboxItem checked={cols.email} onCheckedChange={(v) => setCols((c) => ({ ...c, email: !!v }))}>
                Email
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={cols.phone} onCheckedChange={(v) => setCols((c) => ({ ...c, phone: !!v }))}>
                Phone
              </DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">
                <LogOut /> Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="w-64">
            <Select defaultValue="en">
              <SelectTrigger aria-label="Language">
                <SelectValue placeholder="Language" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>Voice language</SelectLabel>
                  <SelectItem value="en">English (US)</SelectItem>
                  <SelectItem value="hi">Hindi</SelectItem>
                  <SelectItem value="te">Telugu</SelectItem>
                  <SelectItem value="es">Spanish</SelectItem>
                  <SelectItem value="ar" disabled>
                    Arabic (soon)
                  </SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="soft" leftIcon={<Sparkles />}>
                Popover
              </Button>
            </PopoverTrigger>
            <PopoverContent className="space-y-3">
              <p className="text-sm font-bold">Quick settings</p>
              <div className="flex items-center justify-between text-sm">
                Auto-reply <Switch size="sm" defaultChecked />
              </div>
              <div className="flex items-center justify-between text-sm">
                Call recording <Switch size="sm" />
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </Demo>
    </Section>
  );
}

/* ── Tables ──────────────────────────────────────────────────────────────── */

const people = [
  { name: "Aarav Mehta", email: "aarav@northwind.io", status: "Active", calls: 128, role: "Admin" },
  { name: "Sofia Garcia", email: "sofia@lumen.co", status: "Invited", calls: 0, role: "Member" },
  { name: "Liam Chen", email: "liam@orbit.dev", status: "Active", calls: 342, role: "Owner" },
  { name: "Priya Nair", email: "priya@acme.ai", status: "Suspended", calls: 57, role: "Viewer" },
  { name: "Noah Williams", email: "noah@vertex.com", status: "Active", calls: 211, role: "Member" },
];

export function TableSection() {
  const [sort, setSort] = React.useState<SortDirection>("desc");
  const [selected, setSelected] = React.useState<string[]>([]);
  const rows = [...people].sort((a, b) => (sort === "asc" ? a.calls - b.calls : sort === "desc" ? b.calls - a.calls : 0));
  const statusVariant = { Active: "success", Invited: "info", Suspended: "destructive" } as const;
  return (
    <Section id="tables" eyebrow="Components" title="Tables" description="Composable table primitives with density, sticky header, selection styling, sort indicators and pagination. Data handling stays in the app.">
      <Table stickyHeader containerClassName="max-h-96">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>
              <Checkbox
                aria-label="Select all"
                checked={selected.length === rows.length ? true : selected.length ? "indeterminate" : false}
                onCheckedChange={(v) => setSelected(v ? rows.map((r) => r.email) : [])}
              />
            </TableHead>
            <TableHead>Member</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">
              <TableSortButton direction={sort} onClick={() => setSort(sort === "desc" ? "asc" : sort === "asc" ? false : "desc")}>
                Calls
              </TableSortButton>
            </TableHead>
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => {
            const isSel = selected.includes(p.email);
            return (
              <TableRow key={p.email} data-state={isSel ? "selected" : undefined}>
                <TableCell>
                  <Checkbox
                    aria-label={`Select ${p.name}`}
                    checked={isSel}
                    onCheckedChange={(v) => setSelected((s) => (v ? [...s, p.email] : s.filter((e) => e !== p.email)))}
                  />
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Avatar name={p.name} size="sm" />
                    <div>
                      <div className="font-semibold">{p.name}</div>
                      <div className="text-xs text-muted-foreground">{p.email}</div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{p.role}</TableCell>
                <TableCell>
                  <Badge variant={statusVariant[p.status as keyof typeof statusVariant]} dot size="sm">
                    {p.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">{p.calls}</TableCell>
                <TableCell>
                  <Button size="icon-sm" variant="ghost" aria-label="Row actions">
                    <MoreHorizontal />
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
        <p className="text-xs text-muted-foreground">Showing 1–5 of 248 members</p>
        <Pagination>
          <PaginationPrevious />
          {pageRange(5, 20).map((p, i) =>
            p === "…" ? (
              <PaginationEllipsis key={`e${i}`} />
            ) : (
              <PaginationButton key={p} active={p === 5}>
                {p}
              </PaginationButton>
            ),
          )}
          <PaginationNext />
        </Pagination>
      </div>
    </Section>
  );
}

/* ── Cards ───────────────────────────────────────────────────────────────── */

export function CardSection() {
  return (
    <Section id="cards" eyebrow="Components" title="Cards" description="Five surface variants, interactive hover, header actions, stat cards and empty/loading states.">
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total calls" value="12,849" delta={12.4} deltaLabel="vs last 30 days" icon={<Phone />} chart={<Sparkline data={[4, 6, 5, 8, 7, 9, 12, 11, 14]} />} />
        <StatCard label="Leads captured" value="1,204" delta={8.1} deltaLabel="vs last 30 days" icon={<Users />} chart={<Sparkline data={[3, 4, 3, 5, 6, 5, 7, 8, 8]} color="var(--chart-2)" />} />
        <StatCard label="Avg. handle time" value="3m 12s" delta={-4.6} invertDelta deltaLabel="faster than last month" icon={<Headphones />} />
        <StatCard label="Churn rate" value="2.1%" delta={0.4} invertDelta deltaLabel="vs last quarter" icon={<TrendingUp />} />
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Voice agent</CardTitle>
            <CardDescription>Inbound support · English</CardDescription>
            <CardAction>
              <Badge variant="success" dot>
                Live
              </Badge>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Resolution</span>
              <span className="font-semibold">87%</span>
            </div>
            <Progress value={87} />
          </CardContent>
          <CardFooter>
            <Button size="sm" variant="outline" fullWidth>
              Configure
            </Button>
          </CardFooter>
        </Card>
        <Card variant="elevated" interactive>
          <IconTile tone="gradient" size="lg">
            <Bot />
          </IconTile>
          <CardHeader>
            <CardTitle>Interactive card</CardTitle>
            <CardDescription>Lifts on hover. Use for selectable templates and navigation tiles.</CardDescription>
          </CardHeader>
        </Card>
        <Card variant="ghost">
          <CardHeader>
            <CardTitle>Loading state</CardTitle>
          </CardHeader>
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
            <Skeleton className="h-20 w-full" />
          </div>
        </Card>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <EmptyState
          icon={<Inbox />}
          title="No conversations yet"
          description="Once your agents start handling calls and chats, they'll show up here."
          action={<Button size="sm" leftIcon={<Plus />}>Create agent</Button>}
        />
        <div className="space-y-3">
          <Alert variant="info" title="Heads up">
            Your trial ends in 5 days.
          </Alert>
          <Alert variant="success" title="Number connected" />
          <Alert variant="warning" title="Usage at 90%" action={<Button size="xs" variant="outline">Upgrade</Button>}>
            You're close to your monthly minutes.
          </Alert>
          <Alert variant="destructive" title="Webhook failed">
            The endpoint returned 500.
          </Alert>
        </div>
      </div>
    </Section>
  );
}

/* ── Dialogs ─────────────────────────────────────────────────────────────── */

export function DialogSection() {
  return (
    <Section id="dialogs" eyebrow="Components" title="Dialogs & sheets" description="Modal dialogs in five sizes, confirm patterns and edge-anchored sheets. Focus is trapped and restored automatically.">
      <Demo>
        <div className="flex flex-wrap gap-3">
          <Dialog>
            <DialogTrigger asChild>
              <Button>Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create workspace</DialogTitle>
                <DialogDescription>Workspaces group agents, numbers and contacts for one team.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4">
                <FormField label="Workspace name" required>
                  <Input placeholder="Sales EMEA" />
                </FormField>
                <FormField label="URL" description="Lowercase letters, numbers and dashes.">
                  <Input placeholder="sales-emea" startAdornment={<Building2 />} />
                </FormField>
              </div>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">Cancel</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button onClick={() => toast.success("Workspace created")}>Create</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog>
            <DialogTrigger asChild>
              <Button variant="destructive" leftIcon={<Trash2 />}>
                Confirm delete
              </Button>
            </DialogTrigger>
            <DialogContent size="sm" showClose={false}>
              <DialogIcon tone="destructive">
                <Trash2 />
              </DialogIcon>
              <DialogHeader className="pr-0">
                <DialogTitle>Delete agent?</DialogTitle>
                <DialogDescription>This permanently removes “Inbound support” and its call history. This can't be undone.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">Cancel</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button variant="destructive" onClick={() => toast.error("Agent deleted")}>
                    Delete
                  </Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline">Open sheet</Button>
            </SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>Contact details</SheetTitle>
                <SheetDescription>Side panels keep context while editing.</SheetDescription>
              </SheetHeader>
              <div className="flex items-center gap-3 px-5">
                <Avatar name="Liam Chen" size="lg" status="online" />
                <div>
                  <div className="font-bold">Liam Chen</div>
                  <div className="text-sm text-muted-foreground">liam@orbit.dev</div>
                </div>
              </div>
              <SheetFooter>
                <Button fullWidth>Save</Button>
              </SheetFooter>
            </SheetContent>
          </Sheet>
        </div>
      </Demo>
    </Section>
  );
}

/* ── Toasts ──────────────────────────────────────────────────────────────── */

export function ToastSection() {
  return (
    <Section id="toasts" eyebrow="Components" title="Toasts" description="Sonner, themed to the system. Call toast() from anywhere once <Toaster /> is mounted.">
      <Demo>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => toast("Draft saved", { description: "Campaign “Diwali offer” was saved." })}>
            Default
          </Button>
          <Button variant="outline" onClick={() => toast.success("Agent published", { description: "Live on +1 (415) 555-0132" })}>
            Success
          </Button>
          <Button variant="outline" onClick={() => toast.error("Payment failed", { description: "Your card was declined." })}>
            Error
          </Button>
          <Button variant="outline" onClick={() => toast.warning("Approaching limit", { description: "92% of minutes used." })}>
            Warning
          </Button>
          <Button variant="outline" onClick={() => toast.info("New version available")}>
            Info
          </Button>
          <Button
            variant="outline"
            onClick={() => toast("Contact archived", { action: { label: "Undo", onClick: () => toast.success("Restored") } })}
          >
            With action
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              toast.promise(new Promise((r) => setTimeout(r, 1800)), {
                loading: "Importing 2,400 contacts…",
                success: "Import complete",
                error: "Import failed",
              })
            }
          >
            Promise
          </Button>
        </div>
      </Demo>
    </Section>
  );
}

/* ── Navigation ──────────────────────────────────────────────────────────── */

export function NavigationSection() {
  return (
    <Section id="navigation" eyebrow="Components" title="Breadcrumb & tabs" description="The sidebar and header framing this page are also part of the library: collapse the sidebar with the header button or Ctrl/⌘ + B.">
      <Demo title="Breadcrumb">
        <div className="space-y-4">
          <BreadcrumbTrail
            items={[
              { label: "Home", href: "#", icon: <Home className="size-3.5" /> },
              { label: "Agents", href: "#" },
              { label: "Inbound support" },
            ]}
          />
          <BreadcrumbTrail
            maxItems={3}
            items={[{ label: "Acme" , href: "#" }, { label: "Workspaces", href: "#" }, { label: "Sales EMEA", href: "#" }, { label: "Campaigns", href: "#" }, { label: "Q4 outreach" }]}
          />
        </div>
      </Demo>
      <div className="grid gap-6 lg:grid-cols-2">
        <Demo title="Tabs — pills">
          <Tabs defaultValue="overview">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="calls">Calls</TabsTrigger>
              <TabsTrigger value="settings">Settings</TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="text-sm text-muted-foreground">Overview content.</TabsContent>
            <TabsContent value="calls" className="text-sm text-muted-foreground">Call log content.</TabsContent>
            <TabsContent value="settings" className="text-sm text-muted-foreground">Settings content.</TabsContent>
          </Tabs>
        </Demo>
        <Demo title="Tabs — underline">
          <Tabs defaultValue="voice" variant="underline">
            <TabsList>
              <TabsTrigger value="voice">
                <Mic /> Voice
              </TabsTrigger>
              <TabsTrigger value="chat">
                <MessageCircle /> Chat
              </TabsTrigger>
              <TabsTrigger value="flows">
                <Workflow /> Flows
              </TabsTrigger>
            </TabsList>
            <TabsContent value="voice" className="text-sm text-muted-foreground">Voice channels.</TabsContent>
            <TabsContent value="chat" className="text-sm text-muted-foreground">Chat channels.</TabsContent>
            <TabsContent value="flows" className="text-sm text-muted-foreground">Automations.</TabsContent>
          </Tabs>
        </Demo>
      </div>
      <Demo title="Avatars">
        <div className="flex flex-wrap items-center gap-6">
          <Avatar name="Aarav Mehta" size="xs" />
          <Avatar name="Sofia Garcia" size="sm" status="online" />
          <Avatar name="Liam Chen" size="md" status="away" />
          <Avatar name="Priya Nair" size="lg" status="busy" />
          <Avatar name="Noah Williams" size="xl" shape="square" />
          <AvatarGroup max={4}>
            {["Aarav Mehta", "Sofia Garcia", "Liam Chen", "Priya Nair", "Noah W", "Emma Stone"].map((n) => (
              <Avatar key={n} name={n} size="sm" />
            ))}
          </AvatarGroup>
        </div>
      </Demo>
    </Section>
  );
}

/* ── Charts ──────────────────────────────────────────────────────────────── */

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const trend = months.map((m, i) => ({
  month: m,
  inbound: Math.round(1800 + Math.sin(i / 1.6) * 500 + i * 140),
  outbound: Math.round(1100 + Math.cos(i / 2) * 300 + i * 90),
}));
const channels = [
  { channel: "voice", value: 4820 },
  { channel: "whatsapp", value: 3140 },
  { channel: "email", value: 1720 },
  { channel: "sms", value: 860 },
];

const trendConfig = {
  inbound: { label: "Inbound", color: "var(--chart-1)" },
  outbound: { label: "Outbound", color: "var(--chart-2)" },
} satisfies ChartConfig;
const channelConfig = {
  voice: { label: "Voice", color: "var(--chart-1)" },
  whatsapp: { label: "WhatsApp", color: "var(--chart-3)" },
  email: { label: "Email", color: "var(--chart-2)" },
  sms: { label: "SMS", color: "var(--chart-4)" },
} satisfies ChartConfig;

export function ChartSection() {
  const k = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v));
  return (
    <Section id="charts" eyebrow="Components" title="Charts" description="Recharts wrapped with theme-aware series colors (--chart-1…5), consistent axes and tooltips. Presets cover the common cases; ChartContainer handles anything custom.">
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Conversations</CardTitle>
            <CardDescription>Inbound vs outbound, last 12 months</CardDescription>
          </CardHeader>
          <AreaChart data={trend} config={trendConfig} index="month" showLegend yTickFormatter={k} className="aspect-auto h-72" />
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>By channel</CardTitle>
            <CardDescription>Share of all conversations</CardDescription>
          </CardHeader>
          <DonutChart data={channels} config={channelConfig} nameKey="channel" valueKey="value" centerValue="10.5k" centerLabel="total" className="mx-auto max-w-56" />
          <div className="grid grid-cols-2 gap-2 text-xs">
            {channels.map((c) => (
              <div key={c.channel} className="flex items-center gap-2 text-muted-foreground">
                <span className="size-2.5 rounded-[2px]" style={{ background: channelConfig[c.channel as keyof typeof channelConfig].color }} />
                {channelConfig[c.channel as keyof typeof channelConfig].label}
                <span className="ml-auto font-mono text-foreground">{k(c.value)}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Bar — stacked</CardTitle>
          </CardHeader>
          <BarChart data={trend.slice(-6)} config={trendConfig} index="month" stacked yTickFormatter={k} className="aspect-auto h-56" />
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Bar — horizontal</CardTitle>
          </CardHeader>
          <BarChart
            data={channels.map((c) => ({ name: channelConfig[c.channel as keyof typeof channelConfig].label, value: c.value }))}
            config={{ value: { label: "Conversations", color: "var(--chart-1)" } }}
            index="name"
            layout="vertical"
            yTickFormatter={k}
            className="aspect-auto h-56"
          />
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Line</CardTitle>
          </CardHeader>
          <LineChart data={trend} config={trendConfig} index="month" showYAxis={false} className="aspect-auto h-56" />
        </Card>
      </div>
    </Section>
  );
}

/* ── Icons ───────────────────────────────────────────────────────────────── */

const iconSet = { Phone, Mic, MessageCircle, Mail, Users, Bot, Workflow, Sparkles, Zap, TrendingUp, Building2, Settings, Inbox, FolderOpen, Download, Copy };

export function IconSection() {
  return (
    <Section id="icons" eyebrow="Components" title="Icons" description="Lucide icons, re-exported from @wavenexa/ui-components/icons. Use the Icon component for the size scale and IconTile for tinted containers.">
      <Demo title="Brand">
        <div className="flex flex-wrap items-center gap-8">
          <Logo size="sm" />
          <Logo size="md" />
          <Logo size="lg" />
          <Logo size="lg" showWordmark={false} />
        </div>
      </Demo>
      <Demo title="Icon sizes">
        <div className="flex flex-wrap items-end gap-6 text-foreground">
          {(["xs", "sm", "md", "lg", "xl", "2xl"] as const).map((s) => (
            <div key={s} className="flex flex-col items-center gap-2">
              <Icon icon={Sparkles} size={s} />
              <span className="font-mono text-2xs text-muted-foreground">{s}</span>
            </div>
          ))}
        </div>
      </Demo>
      <Demo title="Icon tiles">
        <div className="flex flex-wrap items-center gap-3">
          {(["primary", "neutral", "success", "warning", "destructive", "info", "solid", "gradient"] as const).map((tone) => (
            <IconTile key={tone} tone={tone}>
              <Zap />
            </IconTile>
          ))}
        </div>
      </Demo>
      <Demo title="Library sample">
        <TooltipProvider>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {Object.entries(iconSet).map(([name, Glyph]) => (
              <SimpleTooltip key={name} content={name}>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(name);
                    toast.success(`Copied “${name}”`);
                  }}
                  className="grid aspect-square place-items-center rounded-xl border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground"
                >
                  <Glyph className="size-5" />
                </button>
              </SimpleTooltip>
            ))}
          </div>
        </TooltipProvider>
      </Demo>
    </Section>
  );
}
