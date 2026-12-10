import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Heart, Mountain } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import ContactPanel from "@/components/ContactPanel";
import { EmptyState, TrekCard } from "@/components/TrekParts";
import { useMe } from "@/hooks/useMe";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { ago } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import type { Organizer, OrganizerDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

export function OrganizerList() {
  const { data } = useQuery({ queryKey: ["organizers"], queryFn: () => apiGet<Organizer[]>("/organizers") });
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="font-heading text-3xl font-semibold tracking-tight">Trekking companies</h1>
      <p className="mt-1 text-sm text-muted-foreground">Organizers whose public websites TrekNow checks automatically. Contacts are taken from their own sites.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data?.map((o) => (
          <Link key={o.id} to={`/organizers/${o.id}`} className="rounded-2xl border bg-card p-5 transition-shadow hover:shadow-lg" data-testid={`organizer-card-${o.id}`}>
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center overflow-hidden rounded-xl bg-secondary">{o.logo_url ? <img src={o.logo_url} alt="" className="size-full object-contain" /> : <Mountain className="size-5 text-primary" />}</span>
              <div><p className="font-heading font-medium">{o.name}</p><p className="text-xs text-muted-foreground">{o.upcoming_count} upcoming · checked {ago(o.last_crawled_at)}</p></div>
            </div>
            <p className="mt-3 line-clamp-2 text-xs text-muted-foreground">{o.last_crawl_status ?? "Not crawled yet"}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function OrganizerPage() {
  const { id = "" } = useParams();
  const { data, isError } = useQuery({ queryKey: ["organizer", id], queryFn: () => apiGet<OrganizerDetail>(`/organizers/${id}`) });
  const { data: me, isSignedIn } = useMe();
  const saved = !!me?.saved_organizer_ids.includes(id);
  const m = useMutation({
    mutationFn: () => (saved ? apiDelete(`/me/saved-organizers/${id}`) : apiPost(`/me/saved-organizers/${id}`)),
    onSuccess: () => { toast.success(saved ? "Organizer removed" : "Organizer saved"); queryClient.invalidateQueries({ queryKey: ["me"] }); },
  });
  if (isError) return <div className="mx-auto max-w-3xl px-4 py-16"><EmptyState title="Organizer not found" body="This organizer may have been removed." /></div>;
  if (!data) return <div className="mx-auto max-w-6xl px-4 py-10"><div className="h-40 animate-pulse rounded-2xl bg-muted" /></div>;
  const o = data.organizer;
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div>
          <h1 className="font-heading text-3xl font-semibold tracking-tight" data-testid="organizer-name">{o.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{o.upcoming_count} upcoming departures · last checked {ago(o.last_crawled_at)} · {o.verification_status === "verified" ? "contacts verified by admin" : "contacts auto-extracted"}</p>
          <p className="mt-1 text-sm">Address: {o.address ?? "Not publicly available"}</p>
          {isSignedIn && <Button variant="outline" className="mt-4 rounded-full" onClick={() => m.mutate()} data-testid="organizer-save-button"><Heart className={cn("size-4", saved && "fill-[#E76F51] text-[#E76F51]")} />{saved ? "Saved" : "Save organizer"}</Button>}
          <div className="mt-8 grid gap-5 sm:grid-cols-2">
            {data.events.map((e, i) => <TrekCard key={e.id} e={e} index={i} />)}
          </div>
          {!data.events.length && <EmptyState title="No upcoming events discovered" body={o.last_crawl_status ?? "We couldn't read machine-readable events from this organizer's site."}>{o.website && <a href={o.website} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants(), "rounded-full")}>Visit their website</a>}</EmptyState>}
        </div>
        <aside className="rounded-3xl border bg-card p-5 lg:sticky lg:top-24 lg:self-start">
          {data.events[0] ? <ContactPanel e={data.events[0]} o={o} /> : <p className="text-sm text-muted-foreground">Phone: {o.phone ?? "Not publicly available"}<br />Email: {o.email ?? "Not publicly available"}</p>}
        </aside>
      </div>
    </div>
  );
}
