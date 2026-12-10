import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ContactButtons, EmptyState, StatusBadge } from "@/components/TrekParts";
import { apiGet } from "@/lib/api";
import { toggleCompare, useCompare } from "@/lib/compare";
import { dateRangeLabel, inr } from "@/lib/format";
import type { TrekEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

const ROWS: [string, (e: TrekEvent) => React.ReactNode][] = [
  ["Destination", (e) => e.destination],
  ["Organizer", (e) => e.organizer_name],
  ["Date", (e) => dateRangeLabel(e)],
  ["Price / person", (e) => <b className="text-primary">{inr(e.price) ?? "Not listed"}</b>],
  ["Pickup locations", (e) => e.pickup_locations.join(", ") || (e.departure_cities.length ? `From ${e.departure_cities.join(", ")}` : "Not specified")],
  ["Difficulty", (e) => e.difficulty ?? "Not specified"],
  ["Duration", (e) => e.duration ?? (e.overnight ? "Overnight" : "Not specified")],
  ["Transport", (e) => e.transport ?? "Not specified"],
  ["Meals", (e) => (e.meals_included ? "Included" : "Not specified")],
  ["Booking status", (e) => <StatusBadge status={e.availability_status} />],
  ["Contact options", (e) => <ContactButtons e={e} compact />],
];

export default function Compare() {
  const [sp] = useSearchParams();
  const tray = useCompare();
  const ids = (sp.get("ids") ?? tray.join(",")).split(",").filter(Boolean).slice(0, 6);
  const { data, isLoading } = useQuery({ queryKey: ["compare", ids.join(",")], queryFn: () => apiGet<TrekEvent[]>(`/treks/by-ids?ids=${ids.join(",")}`), enabled: ids.length > 0 });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="font-heading text-3xl font-semibold tracking-tight">Compare treks & organizers</h1>
      <p className="mt-1 text-sm text-muted-foreground">Side by side, straight from each organizer's published details.</p>
      {!ids.length && <div className="mt-8"><EmptyState title="Nothing to compare yet" body="Tick “Compare” on up to 4 trek cards, or open a trek and use “Compare Organizers”."><Link to="/explore" className={cn(buttonVariants(), "rounded-full")} data-testid="compare-explore-link">Explore treks</Link></EmptyState></div>}
      {isLoading && <div className="mt-8 h-64 animate-pulse rounded-2xl bg-muted" />}
      {data && data.length > 0 && (
        <div className="mt-8 overflow-x-auto rounded-2xl border bg-card" data-testid="compare-table">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b">
                <th className="sticky left-0 w-40 bg-card p-4 text-left text-xs uppercase tracking-wider text-muted-foreground">Trek</th>
                {data.map((e) => (
                  <th key={e.id} className="p-4 text-left align-top font-normal">
                    <div className="flex items-start justify-between gap-2">
                      <Link to={`/trek/${e.id}`} className="font-heading font-medium hover:text-primary" data-testid={`compare-col-title-${e.id}`}>{e.name}</Link>
                      {tray.includes(e.id) && <Button size="icon-xs" variant="ghost" onClick={() => toggleCompare(e.id)} aria-label="Remove" data-testid={`compare-remove-${e.id}`}><X className="size-3.5" /></Button>}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([label, f]) => (
                <tr key={label} className="border-b last:border-0">
                  <td className="sticky left-0 bg-card p-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</td>
                  {data.map((e) => <td key={e.id} className="p-4 align-top">{f(e)}</td>)}
                </tr>
              ))}
              <tr>
                <td className="sticky left-0 bg-card p-4" />
                {data.map((e) => <td key={e.id} className="p-4">{e.booking_url && <a href={e.booking_url} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: "sm" }), "rounded-full")} data-testid={`compare-book-${e.id}`}>Book Now</a>}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
