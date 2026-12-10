import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Show } from "@clerk/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Flag, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/TrekParts";
import { useMe } from "@/hooks/useMe";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, errorMessage } from "@/lib/api";
import { ago, fmtDate, inr, STATUS_META } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import type { AdminEventsResponse, AdminStats, AdminUsersResponse, AvailabilityStatus, Candidate, MessageResponse, Organizer, OrganizerIn, Report, Settings, SourceLog, TrekEvent } from "@/lib/types";

const inv = (k: string) => queryClient.invalidateQueries({ queryKey: ["admin", k] });
const onErr = (e: unknown) => toast.error(errorMessage(e, "Action failed"));

function Stat({ label, value, tid }: { label: string; value: number | string; tid: string }) {
  return <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-heading text-2xl font-semibold" data-testid={tid}>{value}</p></div>;
}

function Overview() {
  const { data } = useQuery({ queryKey: ["admin", "stats"], queryFn: () => apiGet<AdminStats>("/admin/stats"), refetchInterval: 15000 });
  const refresh = useMutation({ mutationFn: () => apiPost<MessageResponse>("/admin/refresh"), onSuccess: (r) => { (r.ok ? toast.success : toast.info)(r.message); inv("stats"); }, onError: onErr });
  if (!data) return null;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Total organizers" value={data.total_organizers} tid="stat-total-organizers" />
        <Stat label="Upcoming events" value={data.upcoming_events} tid="stat-upcoming-events" />
        <Stat label="Verified availability" value={data.verified_availability} tid="stat-verified" />
        <Stat label="Requiring confirmation" value={data.requiring_confirmation} tid="stat-confirm" />
        <Stat label="Updated in 24h" value={data.recently_updated} tid="stat-recent" />
        <Stat label="Failed extractions (7d)" value={data.failed_extractions} tid="stat-failed" />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Searches (all time)" value={data.searches_total} tid="stat-searches" />
        <Stat label="Searches (7d)" value={data.searches_7d} tid="stat-searches-7d" />
        <Stat label="Zero-result searches (7d)" value={data.zero_result_searches_7d} tid="stat-zero" />
        <Stat label="Open reports" value={data.open_reports} tid="stat-reports" />
        <Stat label="HTTP requests (24h)" value={data.requests_24h} tid="stat-requests" />
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
        <Button className="rounded-full" onClick={() => refresh.mutate()} disabled={refresh.isPending} data-testid="admin-refresh-button"><RefreshCw className="size-4" />Run data refresh now</Button>
        <span className="text-sm text-muted-foreground">{data.scheduled_refresh}. Top searched: {data.top_destinations.map((t) => `${t.label} (${t.count})`).join(", ") || "—"}</span>
      </div>
      <Table data-testid="admin-runs-table">
        <TableHeader><TableRow><TableHead>Started</TableHead><TableHead>Trigger</TableHead><TableHead>Status</TableHead><TableHead>Pages</TableHead><TableHead>Events</TableHead><TableHead>Errors</TableHead><TableHead>Notes</TableHead></TableRow></TableHeader>
        <TableBody>{data.runs.map((r) => <TableRow key={r.id}><TableCell>{ago(r.started_at)}</TableCell><TableCell>{r.trigger}</TableCell><TableCell>{r.status}</TableCell><TableCell>{r.pages_fetched}</TableCell><TableCell>{r.events_upserted}</TableCell><TableCell>{r.errors}</TableCell><TableCell className="max-w-md truncate text-xs" title={r.notes.join("\n")}>{r.notes.slice(0, 2).join(" · ")}</TableCell></TableRow>)}</TableBody>
      </Table>
    </div>
  );
}

function EventEdit({ e }: { e: TrekEvent }) {
  const [status, setStatus] = useState<AvailabilityStatus>(e.availability_status);
  const [evidence, setEvidence] = useState("");
  const [price, setPrice] = useState(e.price?.toString() ?? "");
  const [open, setOpen] = useState(false);
  const save = useMutation({
    mutationFn: () => apiPatch<TrekEvent>(`/admin/events/${e.id}`, { price: price ? Number(price) : null, ...(status !== e.availability_status ? { availability_status: status, availability_evidence: evidence } : {}) }),
    onSuccess: () => { toast.success("Event corrected"); setOpen(false); inv("events"); }, onError: onErr,
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="xs" variant="outline" data-testid={`admin-event-edit-${e.id}`} />}>Edit</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Correct: {e.name}</DialogTitle></DialogHeader>
        <Label>Price (₹)</Label><Input type="number" value={price} onChange={(x) => setPrice(x.target.value)} data-testid="admin-event-price-input" />
        <Label>Availability</Label>
        <Select value={status} onValueChange={(v) => setStatus(v as AvailabilityStatus)}><SelectTrigger className="w-full" data-testid="admin-event-status-select"><SelectValue>{(v) => STATUS_META[v as AvailabilityStatus].label}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(STATUS_META).map(([k, m]) => <SelectItem key={k} value={k}>{m.label}</SelectItem>)}</SelectContent></Select>
        {status !== e.availability_status && <Input placeholder="Evidence (e.g. confirmed by phone with organizer)" value={evidence} onChange={(x) => setEvidence(x.target.value)} data-testid="admin-event-evidence-input" />}
        <p className="text-xs text-muted-foreground">Edited fields are locked so the crawler won't overwrite them.</p>
        <DialogFooter><Button onClick={() => save.mutate()} data-testid="admin-event-save-button">Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Events() {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState("all");
  const [page, setPage] = useState(1);
  const { data } = useQuery({ queryKey: ["admin", "events", q, only, page], queryFn: () => apiGet<AdminEventsResponse>(`/admin/events?q=${encodeURIComponent(q)}&only=${only}&page=${page}`) });
  const flag = useMutation({ mutationFn: (e: TrekEvent) => apiPatch(`/admin/events/${e.id}`, { flagged: !e.flagged, flag_reason: e.flagged ? null : "Flagged by admin as outdated/incorrect" }), onSuccess: () => inv("events"), onError: onErr });
  const del = useMutation({ mutationFn: (id: string) => apiDelete(`/admin/events/${id}`), onSuccess: () => { toast.success("Listing removed"); inv("events"); }, onError: onErr });
  const dedupe = useMutation({ mutationFn: () => apiPost<MessageResponse>("/admin/events/dedupe"), onSuccess: (r) => { toast.success(r.message); inv("events"); }, onError: onErr });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Input placeholder="Search name, organizer, destination" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="max-w-xs" data-testid="admin-events-search" />
        <Select value={only} onValueChange={(v) => { setOnly(v); setPage(1); }}><SelectTrigger className="w-48" data-testid="admin-events-filter"><SelectValue>{(v) => ({ all: "All upcoming", flagged: "Flagged", confirm: "Contact to confirm", conflicts: "Conflicting info" } as Record<string, string>)[v as string]}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="all">All upcoming</SelectItem><SelectItem value="flagged">Flagged</SelectItem><SelectItem value="confirm">Contact to confirm</SelectItem><SelectItem value="conflicts">Conflicting info</SelectItem></SelectContent></Select>
        <Button variant="outline" onClick={() => dedupe.mutate()} data-testid="admin-dedupe-button">Remove duplicates</Button>
        <span className="self-center text-sm text-muted-foreground">{data?.total ?? 0} events</span>
      </div>
      <Table>
        <TableHeader><TableRow><TableHead>Trek</TableHead><TableHead>Organizer</TableHead><TableHead>Date</TableHead><TableHead>Price</TableHead><TableHead>Status</TableHead><TableHead>Checked</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>{data?.items.map((e) => (
          <TableRow key={e.id} data-testid={`admin-event-row-${e.id}`}>
            <TableCell className="max-w-xs"><Link to={`/trek/${e.id}`} className="line-clamp-1 hover:text-primary">{e.name}</Link>{e.flagged && <span className="text-xs text-destructive">Flagged</span>}</TableCell>
            <TableCell>{e.organizer_name}</TableCell><TableCell>{fmtDate(e.start_date)}</TableCell><TableCell>{inr(e.price) ?? "—"}</TableCell>
            <TableCell><StatusBadge status={e.availability_status} /></TableCell><TableCell className="text-xs">{ago(e.last_checked_at)}</TableCell>
            <TableCell className="flex gap-1"><EventEdit e={e} />
              <Button size="icon-xs" variant="ghost" onClick={() => flag.mutate(e)} aria-label="Flag" data-testid={`admin-event-flag-${e.id}`}><Flag className={e.flagged ? "size-3.5 fill-destructive text-destructive" : "size-3.5"} /></Button>
              <Button size="icon-xs" variant="ghost" onClick={() => del.mutate(e.id)} aria-label="Remove" data-testid={`admin-event-remove-${e.id}`}><Trash2 className="size-3.5" /></Button></TableCell>
          </TableRow>))}</TableBody>
      </Table>
      <div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)} data-testid="admin-events-prev">Prev</Button><Button size="sm" variant="outline" disabled={!data || page * 25 >= data.total} onClick={() => setPage(page + 1)} data-testid="admin-events-next">Next</Button></div>
    </div>
  );
}

const EMPTY_ORG: OrganizerIn = { name: "", website: null, platform: "vacationlabs", instagram_url: null, phone: null, whatsapp: null, email: null, booking_url: null, address: null, active: true, notes: null };

function Organizers() {
  const { data } = useQuery({ queryKey: ["admin", "orgs"], queryFn: () => apiGet<Organizer[]>("/admin/organizers") });
  const [form, setForm] = useState<OrganizerIn>(EMPTY_ORG);
  const [open, setOpen] = useState(false);
  const create = useMutation({ mutationFn: () => apiPost<Organizer>("/admin/organizers", form), onSuccess: () => { toast.success("Organizer added — it will be crawled on the next refresh"); setOpen(false); setForm(EMPTY_ORG); inv("orgs"); }, onError: onErr });
  const patch = useMutation({ mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => apiPatch<Organizer>(`/admin/organizers/${id}`, body), onSuccess: () => { toast.success("Organizer updated"); inv("orgs"); }, onError: onErr });
  const del = useMutation({ mutationFn: (id: string) => apiDelete(`/admin/organizers/${id}`), onSuccess: () => { toast.success("Organizer removed"); inv("orgs"); }, onError: onErr });
  const field = (k: keyof OrganizerIn, label: string) => <div className="space-y-1"><Label>{label}</Label><Input value={(form[k] as string | null) ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value || null })} data-testid={`org-form-${k}`} /></div>;
  return (
    <div className="space-y-4">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={<Button className="rounded-full" data-testid="admin-add-organizer-button" />}><Plus className="size-4" />Add organizer</DialogTrigger>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Add organizer</DialogTitle></DialogHeader>
          {field("name", "Name")}{field("website", "Official website (https://…)")}{field("instagram_url", "Instagram profile URL")}{field("phone", "Phone")}{field("whatsapp", "WhatsApp number")}{field("email", "Email")}{field("booking_url", "Booking URL")}{field("address", "Public address")}
          <Select value={form.platform} onValueChange={(v) => setForm({ ...form, platform: v as OrganizerIn["platform"] })}><SelectTrigger className="w-full" data-testid="org-form-platform"><SelectValue>{(v) => (v === "vacationlabs" ? "Vacation Labs booking site" : "Other website (structured data)")}</SelectValue></SelectTrigger>
            <SelectContent><SelectItem value="vacationlabs">Vacation Labs booking site</SelectItem><SelectItem value="generic">Other website</SelectItem></SelectContent></Select>
          <DialogFooter><Button onClick={() => create.mutate()} disabled={form.name.length < 2} data-testid="org-form-submit">Add</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Table>
        <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Contacts</TableHead><TableHead>Upcoming</TableHead><TableHead>Last crawl</TableHead><TableHead>Verified</TableHead><TableHead>Active</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>{data?.map((o) => (
          <TableRow key={o.id} data-testid={`admin-org-row-${o.id}`}>
            <TableCell><p className="font-medium">{o.name}</p><a href={o.website ?? "#"} target="_blank" rel="noopener noreferrer" className="text-xs text-muted-foreground hover:underline">{o.website}</a></TableCell>
            <TableCell className="text-xs">{o.phone ?? "no phone"}<br />{o.email ?? "no email"}<br />{o.instagram_handle ? `@${o.instagram_handle}` : "no instagram"} · WA {o.whatsapp ?? "—"}</TableCell>
            <TableCell>{o.upcoming_count}</TableCell>
            <TableCell className="max-w-56 text-xs">{ago(o.last_crawled_at)} — {o.last_crawl_status}</TableCell>
            <TableCell><Switch checked={o.verification_status === "verified"} onCheckedChange={(v) => patch.mutate({ id: o.id, body: { verification_status: v ? "verified" : "auto_extracted" } })} data-testid={`admin-org-verify-${o.id}`} /></TableCell>
            <TableCell><Switch checked={o.active} onCheckedChange={(v) => patch.mutate({ id: o.id, body: { active: !!v } })} data-testid={`admin-org-active-${o.id}`} /></TableCell>
            <TableCell><Button size="icon-xs" variant="ghost" onClick={() => { if (window.confirm(`Remove ${o.name}?`)) del.mutate(o.id); }} aria-label="Delete" data-testid={`admin-org-delete-${o.id}`}><Trash2 className="size-3.5" /></Button></TableCell>
          </TableRow>))}</TableBody>
      </Table>
    </div>
  );
}

function Logs() {
  const [failed, setFailed] = useState(true);
  const { data } = useQuery({ queryKey: ["admin", "logs", failed], queryFn: () => apiGet<SourceLog[]>(`/admin/logs?failed=${failed}`) });
  const cands = useQuery({ queryKey: ["admin", "cands"], queryFn: () => apiGet<Candidate[]>("/admin/candidates") });
  return (
    <div className="space-y-6">
      <label className="flex items-center gap-2 text-sm"><Switch checked={failed} onCheckedChange={(v) => setFailed(!!v)} data-testid="admin-logs-failed-toggle" />Only failed fetches / extractions</label>
      <Table><TableHeader><TableRow><TableHead>URL</TableHead><TableHead>Kind</TableHead><TableHead>Fetch</TableHead><TableHead>Extraction</TableHead><TableHead>Error</TableHead><TableHead>When</TableHead></TableRow></TableHeader>
        <TableBody>{data?.map((l) => <TableRow key={l.url}><TableCell className="max-w-xs truncate text-xs" title={l.url}>{l.url}</TableCell><TableCell className="text-xs">{l.kind}</TableCell><TableCell className="text-xs">{l.fetch_status}{l.http_status ? ` (${l.http_status})` : ""}</TableCell><TableCell className="text-xs">{l.extraction_status}</TableCell><TableCell className="max-w-xs truncate text-xs" title={l.error ?? ""}>{l.error}</TableCell><TableCell className="text-xs">{ago(l.last_fetched_at)}</TableCell></TableRow>)}</TableBody></Table>
      <div><p className="font-heading font-semibold">Discovered candidates</p>
        {!cands.data?.length && <p className="text-sm text-muted-foreground">None yet — discovery searches may be blocked (see failed logs above).</p>}
        <ul className="mt-2 space-y-1 text-sm">{cands.data?.map((c) => <li key={c.id}><a href={c.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{c.domain}</a> · {c.kind} · {c.status} · {c.note}</li>)}</ul></div>
    </div>
  );
}

function Reports() {
  const { data } = useQuery({ queryKey: ["admin", "reports"], queryFn: () => apiGet<Report[]>("/admin/reports") });
  const patch = useMutation({ mutationFn: ({ id, status }: { id: string; status: string }) => apiPatch(`/admin/reports/${id}`, { status }), onSuccess: () => inv("reports"), onError: onErr });
  if (!data?.length) return <p className="text-sm text-muted-foreground">No user reports.</p>;
  return <Table><TableHeader><TableRow><TableHead>Listing</TableHead><TableHead>Reason</TableHead><TableHead>Details</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
    <TableBody>{data.map((r) => <TableRow key={r.id} data-testid={`admin-report-row-${r.id}`}><TableCell><Link to={`/trek/${r.event_id}`} className="hover:underline">{r.event_name}</Link></TableCell><TableCell>{r.reason}</TableCell><TableCell className="max-w-xs text-xs">{r.details}</TableCell><TableCell>{r.status}</TableCell>
      <TableCell className="flex gap-1"><Button size="xs" variant="outline" onClick={() => patch.mutate({ id: r.id, status: "resolved" })} data-testid={`admin-report-resolve-${r.id}`}>Resolve</Button><Button size="xs" variant="ghost" onClick={() => patch.mutate({ id: r.id, status: "dismissed" })}>Dismiss</Button></TableCell></TableRow>)}</TableBody></Table>;
}

function SettingsPanel() {
  const { data } = useQuery({ queryKey: ["admin", "settings"], queryFn: () => apiGet<Settings>("/admin/settings") });
  const [s, setS] = useState<Settings | null>(null);
  const cur = s ?? data ?? null;
  const save = useMutation({ mutationFn: (x: Settings) => apiPut<Settings>("/admin/settings", x), onSuccess: () => { toast.success("Settings saved"); inv("settings"); }, onError: onErr });
  const users = useQuery({ queryKey: ["admin", "users"], queryFn: () => apiGet<AdminUsersResponse>("/users") });
  const role = useMutation({ mutationFn: ({ id, r }: { id: string; r: string }) => apiPatch(`/users/${id}/role`, { role: r }), onSuccess: () => { toast.success("Role updated"); inv("users"); }, onError: onErr });
  if (!cur) return null;
  const num = (k: keyof Settings, label: string) => <div className="space-y-1"><Label>{label}</Label><Input type="number" value={String(cur[k])} onChange={(e) => setS({ ...cur, [k]: Number(e.target.value) })} data-testid={`settings-${k}`} /></div>;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-3 rounded-2xl border bg-card p-5">
        <p className="font-heading font-semibold">Search provider & limits</p>
        <Select value={cur.discovery_provider} onValueChange={(v) => setS({ ...cur, discovery_provider: v as Settings["discovery_provider"] })}><SelectTrigger className="w-full" data-testid="settings-provider-select"><SelectValue>{(v) => (v === "duckduckgo" ? "DuckDuckGo (free)" : "Off")}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="duckduckgo">DuckDuckGo (free)</SelectItem><SelectItem value="off">Off</SelectItem></SelectContent></Select>
        <label className="flex items-center justify-between text-sm">Organizer discovery enabled<Switch checked={cur.discovery_enabled} onCheckedChange={(v) => setS({ ...cur, discovery_enabled: !!v })} data-testid="settings-discovery-switch" /></label>
        {num("max_tours_per_organizer", "Max trip pages per organizer")}{num("horizon_days", "Look-ahead window (days)")}{num("fetch_timeout_s", "Request timeout (s)")}{num("max_concurrency", "Parallel requests per organizer")}
        <p className="text-xs text-muted-foreground">Paid providers (Brave, Tavily, SerpAPI) are optional and not configured.</p>
        <Button className="rounded-full" onClick={() => save.mutate(cur)} data-testid="settings-save-button">Save settings</Button>
      </div>
      <div className="rounded-2xl border bg-card p-5">
        <p className="font-heading font-semibold">Users & roles</p>
        <ul className="mt-3 space-y-2 text-sm">{users.data?.users.map((u) => (
          <li key={u.user_id} className="flex items-center justify-between gap-2"><span className="truncate">{u.email ?? u.user_id}</span>
            <Select value={u.role} onValueChange={(r) => role.mutate({ id: u.user_id, r })}><SelectTrigger size="sm" className="w-28" data-testid={`user-role-${u.user_id}`}><SelectValue /></SelectTrigger>
              <SelectContent>{users.data.roles.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select></li>))}</ul>
      </div>
    </div>
  );
}

function AdminContent() {
  const { data: me, isLoading } = useMe();
  if (isLoading || !me) return <div className="mx-auto max-w-7xl px-4 py-10"><div className="h-40 animate-pulse rounded-2xl bg-muted" /></div>;
  if (me.role !== "admin") return <div className="mx-auto max-w-3xl px-4 py-16 text-center" data-testid="admin-forbidden"><h1 className="font-heading text-2xl font-semibold">Admins only</h1><p className="mt-2 text-muted-foreground">Your account doesn't have admin access.</p></div>;
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="font-heading text-3xl font-semibold tracking-tight" data-testid="admin-title">Admin dashboard</h1>
      <Tabs defaultValue="overview" className="mt-6">
        <TabsList className="flex-wrap">{["overview", "events", "organizers", "logs", "reports", "settings"].map((t) => <TabsTrigger key={t} value={t} className="capitalize" data-testid={`admin-tab-${t}`}>{t}</TabsTrigger>)}</TabsList>
        <TabsContent value="overview" className="mt-6"><Overview /></TabsContent>
        <TabsContent value="events" className="mt-6"><Events /></TabsContent>
        <TabsContent value="organizers" className="mt-6"><Organizers /></TabsContent>
        <TabsContent value="logs" className="mt-6"><Logs /></TabsContent>
        <TabsContent value="reports" className="mt-6"><Reports /></TabsContent>
        <TabsContent value="settings" className="mt-6"><SettingsPanel /></TabsContent>
      </Tabs>
    </div>
  );
}

export default function Admin() {
  return (<><Show when="signed-in"><AdminContent /></Show><Show when="signed-out"><Navigate to="/sign-in" replace /></Show></>);
}
