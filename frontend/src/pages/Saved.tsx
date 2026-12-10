import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Show, useClerk } from "@clerk/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, TrekCard } from "@/components/TrekParts";
import { useMe, useMeta } from "@/hooks/useMe";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, errorMessage } from "@/lib/api";
import { ago, fmtDate } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import type { Alert, AlertCriteria, Notification, Prefs, SavedOrganizer, SavedTrek, SearchHistoryItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const inv = (...keys: string[]) => keys.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));

function AlertsTab() {
  const { data: meta } = useMeta();
  const { data } = useQuery({ queryKey: ["alerts"], queryFn: () => apiGet<Alert[]>("/me/alerts") });
  const [c, setC] = useState<AlertCriteria>({ kind: "new_events", destination: null, city: null, max_price: null, weekday: null, date_from: null, date_to: null });
  const create = useMutation({ mutationFn: () => apiPost<Alert>("/me/alerts", { criteria: c }), onSuccess: () => { toast.success("Alert created"); inv("alerts"); }, onError: (e) => toast.error(errorMessage(e, "Could not create alert")) });
  const toggle = useMutation({ mutationFn: (a: Alert) => apiPatch(`/me/alerts/${a.id}`, { active: !a.active }), onSuccess: () => inv("alerts") });
  const del = useMutation({ mutationFn: (id: string) => apiDelete(`/me/alerts/${id}`), onSuccess: () => { toast.success("Alert deleted"); inv("alerts"); } });
  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <div className="space-y-3 rounded-2xl border bg-card p-5" data-testid="alert-form">
        <p className="font-heading font-semibold">New alert</p>
        <Select value={c.kind} onValueChange={(v) => setC({ ...c, kind: v as AlertCriteria["kind"] })}>
          <SelectTrigger className="w-full" data-testid="alert-kind-select"><SelectValue>{(v) => (v === "new_events" ? "Notify me about newly discovered treks" : "Notify me if a sold-out trek reopens")}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="new_events">Newly discovered treks</SelectItem><SelectItem value="becomes_available">Sold-out trek becomes available</SelectItem></SelectContent>
        </Select>
        <div className="space-y-1"><Label>Destination (optional)</Label><Input list="alert-dest" value={c.destination ?? ""} onChange={(e) => setC({ ...c, destination: e.target.value || null })} placeholder="e.g. Kalsubai" data-testid="alert-destination-input" />
          <datalist id="alert-dest">{meta?.destinations.map((d) => <option key={d.name} value={d.name} />)}</datalist></div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1"><Label>From city</Label>
            <Select value={c.city ?? "any"} onValueChange={(v) => setC({ ...c, city: v === "any" ? null : v })}><SelectTrigger className="w-full" data-testid="alert-city-select"><SelectValue>{(v) => (v === "any" ? "Any" : (v as string))}</SelectValue></SelectTrigger>
              <SelectContent><SelectItem value="any">Any</SelectItem>{meta?.cities.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label>Day</Label>
            <Select value={c.weekday == null ? "any" : String(c.weekday)} onValueChange={(v) => setC({ ...c, weekday: v === "any" ? null : Number(v) })}><SelectTrigger className="w-full" data-testid="alert-weekday-select"><SelectValue>{(v) => (v === "any" ? "Any day" : DAYS[Number(v)])}</SelectValue></SelectTrigger>
              <SelectContent><SelectItem value="any">Any day</SelectItem>{DAYS.map((d, i) => <SelectItem key={d} value={String(i)}>{d}</SelectItem>)}</SelectContent></Select></div>
        </div>
        <div className="space-y-1"><Label>Max price (₹)</Label><Input type="number" min={0} value={c.max_price ?? ""} onChange={(e) => setC({ ...c, max_price: e.target.value ? Number(e.target.value) : null })} data-testid="alert-max-price-input" /></div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1"><Label>From date</Label><Input type="date" value={c.date_from ?? ""} onChange={(e) => setC({ ...c, date_from: e.target.value || null })} data-testid="alert-date-from" /></div>
          <div className="space-y-1"><Label>To date</Label><Input type="date" value={c.date_to ?? ""} onChange={(e) => setC({ ...c, date_to: e.target.value || null })} data-testid="alert-date-to" /></div>
        </div>
        <Button className="w-full rounded-full" onClick={() => create.mutate()} disabled={create.isPending} data-testid="alert-create-button"><Bell className="size-4" />Create alert</Button>
        <p className="text-[11px] text-muted-foreground">Checked after every scheduled refresh (every 6 hours). In-app notifications only for now.</p>
      </div>
      <div className="space-y-3">
        {!data?.length && <EmptyState title="No alerts yet" body="Create one and we'll notify you here when organizers publish a match." />}
        {data?.map((a) => (
          <div key={a.id} className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4" data-testid={`alert-row-${a.id}`}>
            <div><p className="font-medium">{a.label}</p><p className="text-xs text-muted-foreground">{a.matches_count} matches · last checked {ago(a.last_checked_at)}</p></div>
            <div className="flex items-center gap-2"><Switch checked={a.active} onCheckedChange={() => toggle.mutate(a)} data-testid={`alert-toggle-${a.id}`} />
              <Button size="icon-sm" variant="ghost" onClick={() => del.mutate(a.id)} aria-label="Delete alert" data-testid={`alert-delete-${a.id}`}><Trash2 className="size-4" /></Button></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SettingsTab() {
  const { data: me } = useMe();
  const { data: meta } = useMeta();
  const clerk = useClerk();
  const navigate = useNavigate();
  const [p, setP] = useState<Prefs | null>(null);
  const prefs = p ?? me?.prefs ?? null;
  const { data: hist } = useQuery({ queryKey: ["history"], queryFn: () => apiGet<SearchHistoryItem[]>("/me/history") });
  const save = useMutation({ mutationFn: (x: Prefs) => apiPut<Prefs>("/me/prefs", x), onSuccess: () => { toast.success("Preferences saved"); inv("me"); } });
  const clear = useMutation({ mutationFn: () => apiDelete("/me/history"), onSuccess: () => { toast.success("History cleared"); inv("history"); } });
  const del = useMutation({
    mutationFn: () => apiDelete("/me"),
    onSuccess: async () => { toast.success("Account deleted"); queryClient.clear(); await clerk.signOut(); navigate("/"); },
    onError: (e) => toast.error(errorMessage(e, "Could not delete account")),
  });
  if (!prefs) return null;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4 rounded-2xl border bg-card p-5" data-testid="prefs-form">
        <p className="font-heading font-semibold">Preferences</p>
        <div className="space-y-1"><Label>Preferred departure city</Label>
          <Select value={prefs.departure_city ?? "any"} onValueChange={(v) => setP({ ...prefs, departure_city: v === "any" ? null : v })}><SelectTrigger className="w-full" data-testid="prefs-city-select"><SelectValue>{(v) => (v === "any" ? "No preference" : (v as string))}</SelectValue></SelectTrigger>
            <SelectContent><SelectItem value="any">No preference</SelectItem>{meta?.cities.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1"><Label>Preferred max budget (₹)</Label><Input type="number" min={0} value={prefs.budget_max ?? ""} onChange={(e) => setP({ ...prefs, budget_max: e.target.value ? Number(e.target.value) : null })} data-testid="prefs-budget-input" /></div>
        <label className="flex items-center justify-between text-sm">In-app notifications<Switch checked={prefs.notify_in_app} onCheckedChange={(v) => setP({ ...prefs, notify_in_app: !!v })} data-testid="prefs-inapp-switch" /></label>
        <p className="text-xs text-muted-foreground">Email notifications are not available yet.</p>
        <Button className="rounded-full" onClick={() => save.mutate(prefs)} data-testid="prefs-save-button">Save preferences</Button>
      </div>
      <div className="space-y-4">
        <div className="rounded-2xl border bg-card p-5">
          <div className="flex items-center justify-between"><p className="font-heading font-semibold">Search history</p><Button size="sm" variant="ghost" onClick={() => clear.mutate()} data-testid="history-clear-button">Clear</Button></div>
          <ul className="mt-2 space-y-1.5 text-sm" data-testid="history-list">
            {hist?.slice(0, 10).map((h) => <li key={h.id} className="flex justify-between gap-3"><span className="truncate">{h.query ?? (Object.entries(h.filters).map(([k, v]) => `${k}: ${String(v)}`).join(" · ") || "All treks")}</span><span className="shrink-0 text-xs text-muted-foreground">{h.results_count} results · {ago(h.created_at)}</span></li>)}
            {!hist?.length && <li className="text-muted-foreground">No searches yet.</li>}
          </ul>
        </div>
        <div className="rounded-2xl border border-destructive/40 bg-card p-5">
          <p className="font-heading font-semibold text-destructive">Delete account</p>
          <p className="mt-1 text-sm text-muted-foreground">Permanently removes your account, saved treks, alerts, notifications and search history.</p>
          <Button variant="destructive" className="mt-3 rounded-full" onClick={() => { if (window.confirm("Delete your TrekNow account and all personal data? This cannot be undone.")) del.mutate(); }} data-testid="delete-account-button">Delete my account</Button>
        </div>
      </div>
    </div>
  );
}

function SavedContent() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") ?? "treks";
  const treks = useQuery({ queryKey: ["saved-treks"], queryFn: () => apiGet<SavedTrek[]>("/me/saved-treks") });
  const orgs = useQuery({ queryKey: ["saved-orgs"], queryFn: () => apiGet<SavedOrganizer[]>("/me/saved-organizers") });
  const notes = useQuery({ queryKey: ["notifications"], queryFn: () => apiGet<Notification[]>("/me/notifications") });
  const readAll = useMutation({ mutationFn: () => apiPost("/me/notifications/read-all"), onSuccess: () => inv("notifications", "me") });
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="font-heading text-3xl font-semibold tracking-tight">Saved & alerts</h1>
      <Tabs value={tab} onValueChange={(v) => setSp({ tab: String(v) }, { replace: true })} className="mt-6">
        <TabsList className="flex-wrap">
          {["treks", "organizers", "alerts", "notifications", "settings"].map((t) => <TabsTrigger key={t} value={t} className="capitalize" data-testid={`saved-tab-${t}`}>{t}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="treks" className="mt-6">
          {!treks.data?.length ? <EmptyState title="No saved treks" body="Tap the heart on any trek card to keep it here."><Link to="/explore" className={cn(buttonVariants(), "rounded-full")} data-testid="saved-explore-link">Explore treks</Link></EmptyState> : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="saved-treks-grid">
              {treks.data.map((s) => s.event ? <TrekCard key={s.event_id} e={s.event} /> : (
                <div key={s.event_id} className="rounded-2xl border border-dashed p-5 text-sm"><p className="font-medium">{s.snapshot.name}</p><p className="text-muted-foreground">{s.snapshot.organizer_name} · {fmtDate(s.snapshot.start_date)}</p><p className="mt-2 text-xs">This departure is no longer listed (expired or removed by the organizer).</p></div>
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="organizers" className="mt-6">
          {!orgs.data?.length ? <EmptyState title="No saved organizers" body="Open an organizer page and tap “Save organizer”." /> : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{orgs.data.map((s) => s.organizer && <Link key={s.organizer_id} to={`/organizers/${s.organizer_id}`} className="rounded-2xl border bg-card p-4 hover:shadow" data-testid={`saved-org-${s.organizer_id}`}><p className="font-heading font-medium">{s.organizer.name}</p><p className="text-xs text-muted-foreground">{s.organizer.phone ?? "Phone not publicly available"}</p></Link>)}</div>
          )}
        </TabsContent>
        <TabsContent value="alerts" className="mt-6"><AlertsTab /></TabsContent>
        <TabsContent value="notifications" className="mt-6">
          <div className="mb-3 flex justify-end"><Button size="sm" variant="outline" className="rounded-full" onClick={() => readAll.mutate()} data-testid="notifications-read-all-button">Mark all read</Button></div>
          {!notes.data?.length ? <EmptyState title="No notifications" body="Alerts you create will post matches here after each scheduled refresh." /> : (
            <ul className="space-y-2" data-testid="notifications-list">{notes.data.map((n) => (
              <li key={n.id} className={cn("rounded-2xl border bg-card p-4", !n.read && "border-primary/50")}>
                <p className="font-medium">{n.title}</p><p className="text-sm text-muted-foreground">{n.body}</p>
                <div className="mt-1 flex gap-3 text-xs"><span className="text-muted-foreground">{ago(n.created_at)}</span>{n.event_id && <Link to={`/trek/${n.event_id}`} className="text-primary hover:underline">View trek</Link>}</div>
              </li>))}</ul>
          )}
        </TabsContent>
        <TabsContent value="settings" className="mt-6"><SettingsTab /></TabsContent>
      </Tabs>
    </div>
  );
}

export default function Saved() {
  return (
    <>
      <Show when="signed-in"><SavedContent /></Show>
      <Show when="signed-out"><Navigate to="/sign-in" replace /></Show>
    </>
  );
}
