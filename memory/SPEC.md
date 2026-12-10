# TrekNow — living spec

**Decide Today. Trek Tomorrow.** Trek discovery/aggregation for Maharashtra (Mumbai, Pune, Nashik, Thane, Navi Mumbai).
No LLM, no paid search API, no per-search AI cost. Fast DB search over data crawled from organizer websites.

## Data pipeline (backend/crawler)
- `runner.run_crawl()` — every 6 h via `.emergent/crons.yml` → `POST /api/cron/crawl` (Bearer WEBHOOK_CRON_SECRET), also admin "Run data refresh", and once at startup if DB empty.
- Organizers on the **Vacation Labs** platform (Treks and Trails India, Trekhievers, Mischief Treks, Adventure Geek, TrekFit Adventures): homepage + trek collections → `/tours/<slug>` pages → booking page `/itineraries/bookings/new?trip_key=N`, whose embedded `depDateCache.load({...},[fields])` gives real dates, `available_seats`, `total_capacity` and per-option prices.
- Status rules: all options 0 seats → sold_out; max seats 1–5 → limited; >5 → available; no seat data → contact_to_confirm; title says cancelled → cancelled. Evidence text stored on every event.
- Generic organizers (TrekPanda, Mumbai Travellers, Travel Trikon): contacts + schema.org Event JSON-LD only; currently 0 events (JS-rendered / unreachable) — logged honestly.
- Contacts (tel:, mailto:, wa.me, instagram.com/<handle>) are extracted from organizer homepages; admin-verified organizers are never overwritten.
- Discovery: free DuckDuckGo HTML queries → candidates; **currently blocked (HTTP 202) from this server**, logged in source_logs.
- Soft-delete: expired / vanished departures get `removed_at`; all reads filter `removed_at: None` and `start_date >= today (IST)`.
- SSRF guard (lib/fetch.py): http(s) only, ports 80/443, public IPs only on each redirect hop, 4 MB cap, retries.

## Collections
organizers, events (id = sha1(org|tour|date)), users (user_id, role, env, prefs), saved_treks, saved_organizers, search_history, alerts, notifications, reports, source_logs, crawl_runs, candidates, settings, cron_deliveries.

## Key API (all under /api)
Public: GET /meta, /status, /home, /treks (filters+sort+pagination+alternatives), /treks/by-ids, /treks/{id}, POST /treks/{id}/refresh, GET /organizers, /organizers/{id}, POST /finder/parse, POST /reports.
User (Clerk Bearer): /me, /me/prefs, /me/saved-treks, /me/saved-organizers, /me/history, /me/alerts, /me/notifications, DELETE /me.
Admin (role=admin from DB): /admin/stats, /admin/refresh, /admin/organizers CRUD, /admin/events (list/create/patch/delete/dedupe), /admin/logs, /admin/candidates, /admin/reports, /admin/settings, /users, /users/{id}/role.

## Auth
Emergent-managed Clerk (email+password, Google). Browsing/search/contacts need no login. ADMIN_EMAIL=25m0792@iitb.ac.in becomes admin on first verified sign-in.

## Frontend routes
/ , /explore (also ?preset=this_weekend), /finder, /trek/:id, /compare?ids=, /organizers, /organizers/:id, /saved?tab=treks|organizers|alerts|notifications|settings, /admin, /about, /privacy, /terms, /sign-in, /sign-up.
