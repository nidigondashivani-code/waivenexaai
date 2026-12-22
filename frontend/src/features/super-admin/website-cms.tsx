import * as React from "react";
import { Eye, Globe, Image, Save, Settings2, Upload, Check } from "lucide-react";
import { Badge, Button, Card, Input, Textarea, Tabs, TabsList, TabsTrigger, TabsContent } from "@wavenexa/ui";
import { PageShell } from "@/shared";
import { request } from "@/services/api/client";

type Section = {
  id: string;
  sectionName: string;
  draftContent: Record<string, unknown>;
  publishedContent: Record<string, unknown>;
  displayOrder: number;
  isVisible: boolean;
  status: string;
};

type CmsResponse = {
  sections: Section[];
  seo: Record<string, unknown> | null;
  settings: Record<string, unknown> | null;
  plans?: Array<{ id: string; name: string; price: number; currency: string; monthlyCredits: number; features: string[] }>;
};

const asText = (value: unknown) => (typeof value === "string" ? value : "");

import { SupportLauncher } from "@/features/support/SupportLauncher";

export function WebsiteCmsPage() {
  const [data, setData] = React.useState<CmsResponse | null>(null);
  const [selectedId, setSelectedId] = React.useState<string>();
  const [json, setJson] = React.useState("{}");
  const [seoTitle, setSeoTitle] = React.useState("");
  const [brandName, setBrandName] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const response = await request<CmsResponse>("/admin/website/content");
      setData(response);
      const first = response.sections[0];
      setSelectedId((current) => current ?? first?.id);
      setSeoTitle(asText(response.seo?.metaTitle));
      setBrandName(asText(response.settings?.brandName));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  const selected = data?.sections.find((section) => section.id === selectedId);
  React.useEffect(() => {
    if (selected) setJson(JSON.stringify(selected.draftContent ?? {}, null, 2));
  }, [selected]);

  const saveSection = async (publish = false) => {
    if (!selected) return;
    let draftContent: Record<string, unknown>;
    try { draftContent = JSON.parse(json) as Record<string, unknown>; } catch { setMessage("Content must be valid JSON."); return; }
    await request(`/admin/website/sections/${selected.id}`, { method: "PUT", body: { draftContent, isVisible: selected.isVisible } });
    if (publish) await request(`/admin/website/sections/${selected.id}/publish`, { method: "POST" });
    setMessage(publish ? "Section published." : "Draft saved.");
    await load();
  };

  const saveSiteSettings = async () => {
    await request("/admin/website/seo", { method: "PUT", body: { metaTitle: seoTitle } });
    await request("/admin/website/settings", { method: "PUT", body: { brandName } });
    setMessage("Website settings saved.");
    await load();
  };

  return (
    <PageShell
      title="Landing Page CMS"
      description="Manage published website content, pricing, media and SEO from the GAVOX platform dashboard."
      icon={<Globe className="size-4" />}
      eyebrow="Super Admin"
      actions={<Button variant="outline" onClick={() => void load()}><Eye className="mr-2 size-4" />Refresh preview data</Button>}
    >
      {location.pathname === "/platform/website" && <SupportLauncher scope="platform" />}
      {message && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><Check className="mr-2 inline size-4" />{message}</div>}
      <Tabs defaultValue="editor" variant="underline">
        <TabsList aria-label="Website management sections">
          <TabsTrigger value="editor">Landing Editor</TabsTrigger>
          <TabsTrigger value="pricing">Plans &amp; Pricing</TabsTrigger>
          <TabsTrigger value="media">Media Library</TabsTrigger>
          <TabsTrigger value="seo">SEO &amp; Branding</TabsTrigger>
        </TabsList>
        <TabsContent value="editor" className="grid gap-6 pt-4 lg:grid-cols-[260px_1fr]">
          <Card className="bg-white p-3">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Website sections</h2><Badge variant="soft">{data?.sections.length ?? 0}</Badge></div>
            <div className="space-y-1">
              {data?.sections.map((section) => <button key={section.id} type="button" onClick={() => setSelectedId(section.id)} className={`w-full rounded-lg px-3 py-2 text-left text-sm ${section.id === selectedId ? "bg-primary text-white" : "hover:bg-slate-100"}`}>
                <span className="block font-medium">{section.sectionName}</span><span className="text-xs opacity-70">{section.isVisible ? "Visible" : "Hidden"} · {section.status}</span>
              </button>)}
              {!loading && !data?.sections.length && <p className="p-3 text-sm text-slate-500">Create a section from the API to begin editing.</p>}
            </div>
          </Card>
          <Card className="bg-white p-5">
            <div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold">{selected?.sectionName ?? "Select a section"}</h2><p className="text-sm text-slate-500">Draft content is saved separately from the live website.</p></div><div className="flex gap-2"><Button variant="outline" onClick={() => void saveSection(false)} disabled={!selected}><Save className="mr-2 size-4" />Save draft</Button><Button onClick={() => void saveSection(true)} disabled={!selected}>Publish</Button></div></div>
            <Textarea value={json} onChange={(event) => setJson(event.target.value)} rows={18} className="font-mono text-xs" aria-label="Section draft JSON" />
          </Card>
        </TabsContent>
        <TabsContent value="pricing" className="pt-4"><Card className="bg-white p-5"><h2 className="font-semibold">Subscription-backed pricing</h2><p className="mt-1 text-sm text-slate-500">Landing pricing is sourced from SubscriptionPlan. Update plans in the existing Plans &amp; Pricing module.</p><div className="mt-4 grid gap-3 md:grid-cols-3">{(data?.plans ?? []).map((plan) => <div key={plan.id} className="rounded-xl border p-4"><p className="font-semibold">{plan.name}</p><p className="mt-2 text-2xl font-bold">{plan.currency} {plan.price / 100}</p><p className="text-sm text-slate-500">{plan.monthlyCredits.toLocaleString()} credits / month</p></div>)}</div></Card></TabsContent>
        <TabsContent value="media" className="pt-4"><Card className="bg-white p-5"><h2 className="font-semibold"><Image className="mr-2 inline size-4" />Media library</h2><p className="mt-1 text-sm text-slate-500">Upload media through the cloud-storage endpoint; stored URLs can be used by any published section.</p><Button className="mt-4" variant="outline" disabled><Upload className="mr-2 size-4" />Upload media</Button></Card></TabsContent>
        <TabsContent value="seo" className="pt-4"><Card className="max-w-2xl bg-white p-5"><h2 className="font-semibold"><Settings2 className="mr-2 inline size-4" />SEO and branding</h2><div className="mt-4 space-y-4"><label className="block text-sm font-medium">Meta title<Input className="mt-1" value={seoTitle} onChange={(event) => setSeoTitle(event.target.value)} /></label><label className="block text-sm font-medium">Brand name<Input className="mt-1" value={brandName} onChange={(event) => setBrandName(event.target.value)} /></label><Button onClick={() => void saveSiteSettings()}>Save website settings</Button></div></Card></TabsContent>
      </Tabs>
    </PageShell>
  );
}
