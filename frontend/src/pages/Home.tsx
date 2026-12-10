import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BadgeCheck, MessageCircle, Mountain, ShieldCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import SearchForm from "@/components/SearchForm";
import { CardSkeleton, EmptyState, TrekCard } from "@/components/TrekParts";
import { apiGet } from "@/lib/api";
import { ago, HERO_IMAGE } from "@/lib/format";
import type { HomeResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

const SECTION_LINKS: Record<string, string> = {
  this_weekend: "/explore?preset=this_weekend",
  last_minute: "/explore?availability=available,limited&sort=earliest",
  near_mumbai: "/explore?city=Mumbai",
  nashik_igatpuri: "/explore?region=Nashik+%26+Igatpuri",
  pune_lonavala: "/explore?region=Lonavala+%26+Maval",
  budget: "/explore?max_price=999&sort=price_asc",
  beginner: "/explore?beginner=true",
  recently_verified: "/explore?sort=recent",
};

export default function Home() {
  const { data, isLoading, isError } = useQuery({ queryKey: ["home"], queryFn: () => apiGet<HomeResponse>("/home") });

  return (
    <div>
      <section className="relative isolate overflow-hidden">
        <img src={HERO_IMAGE} alt="Misty green Sahyadri mountains in Maharashtra" className="absolute inset-0 -z-10 size-full object-cover" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(18,28,23,0.62)_0%,rgba(18,28,23,0.86)_100%)]" />
        <div className="mx-auto max-w-7xl px-4 pb-36 pt-16 sm:px-6 md:pt-24">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.15em] text-[#E0E7E2] backdrop-blur" data-testid="hero-tagline">
            <Mountain className="size-3.5 text-sunset" /> Decide Today. Trek Tomorrow.
          </p>
          <h1 className="mt-5 max-w-3xl font-heading text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl" data-testid="hero-title">
            Your Next Adventure Is Just a Search Away.
          </h1>
          <p className="mt-4 max-w-2xl text-base text-[#E0E7E2] sm:text-lg" data-testid="hero-subtitle">
            Discover upcoming treks across Maharashtra, compare organizers and find your next weekend adventure in seconds.
          </p>
          {data && (
            <p className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#E0E7E2]" data-testid="hero-stats">
              <span><b className="text-white">{data.data_status.events_total}</b> upcoming departures</span>
              <span><b className="text-white">{data.data_status.organizers_total}</b> organizers tracked</span>
              <span>refreshed {ago(data.data_status.last_crawl_at)}</span>
            </p>
          )}
        </div>
      </section>

      <div className="px-4 sm:px-6"><SearchForm /></div>

      <div className="mx-auto mt-10 grid max-w-7xl gap-4 px-4 sm:px-6 md:grid-cols-3">
        {[
          { icon: ShieldCheck, t: "Real seat status", d: "Read from organizers' own booking calendars — never guessed." },
          { icon: MessageCircle, t: "Contact in one tap", d: "Call, WhatsApp, email or Instagram with a ready-made message." },
          { icon: BadgeCheck, t: "No middleman", d: "You book directly with the organizer. TrekNow takes no payments." },
        ].map(({ icon: Icon, t, d }) => (
          <div key={t} className="flex gap-3 rounded-2xl border bg-card p-4">
            <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
            <div><p className="font-heading font-medium">{t}</p><p className="text-sm text-muted-foreground">{d}</p></div>
          </div>
        ))}
      </div>

      <div className="mx-auto max-w-7xl space-y-14 px-4 pt-14 sm:px-6">
        {isLoading && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}</div>}
        {isError && <EmptyState title="Live listings are unavailable right now" body="We couldn't load discovered events. You can still use the search above once the connection is back." />}
        {data?.sections.map((s) => (
          <section key={s.key} data-testid={`home-section-${s.key}`}>
            <div className="mb-5 flex items-end justify-between gap-4">
              <div>
                <h2 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">{s.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{s.subtitle}</p>
              </div>
              <Link to={SECTION_LINKS[s.key] ?? "/explore"} className="hidden shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline sm:flex" data-testid={`home-section-see-all-${s.key}`}>
                See all <ArrowRight className="size-4" />
              </Link>
            </div>
            {s.items.length ? (
              <div className="-mx-4 flex snap-x gap-5 overflow-x-auto px-4 pb-3 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
                {s.items.slice(0, 4).map((e, i) => <div key={e.id} className="w-[82vw] shrink-0 snap-start sm:w-auto"><TrekCard e={e} index={i} /></div>)}
              </div>
            ) : (
              <EmptyState title="Nothing discovered here yet" body="No current departures from the organizers we track match this collection. We re-check sources every 6 hours." />
            )}
          </section>
        ))}

        {data && (
          <section data-testid="home-section-organizers">
            <h2 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">Explore by Trekking Company</h2>
            <p className="mb-5 mt-1 text-sm text-muted-foreground">Organizers whose public websites we check automatically.</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {data.organizers.map((o) => (
                <Link key={o.id} to={`/organizers/${o.id}`} className="group flex items-center gap-3 rounded-2xl border bg-card p-4 transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lg" data-testid={`home-organizer-card-${o.id}`}>
                  <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-secondary">
                    {o.logo_url ? <img src={o.logo_url} alt="" className="size-full object-contain" /> : <Mountain className="size-5 text-primary" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-heading font-medium group-hover:text-primary">{o.name}</span>
                    <span className="text-xs text-muted-foreground">{o.upcoming_count ? `${o.upcoming_count} upcoming departures` : "No machine-readable events yet"}</span>
                  </span>
                </Link>
              ))}
            </div>
            <Link to="/organizers" className={cn(buttonVariants({ variant: "outline" }), "mt-5 rounded-full")} data-testid="home-all-organizers-link">All trekking companies</Link>
          </section>
        )}
      </div>
    </div>
  );
}
