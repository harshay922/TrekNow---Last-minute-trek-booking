const CONTENT = {
  about: {
    title: "About TrekNow",
    body: [
      ["What it is", "TrekNow is a trekking discovery and aggregation platform for people in Mumbai, Pune, Nashik, Thane and Navi Mumbai who plan weekend treks at the last minute. Pick a date, optionally a destination, and see which organizers are running trips — with prices, seat status and public contact details in one place."],
      ["Where the data comes from", "A crawler visits the public websites of trekking organizers every 6 hours. For organizers on supported booking platforms it reads the departure calendar the organizer publishes (dates, per-person prices and remaining seats). Contact numbers, emails and Instagram profile links are taken from the organizer's own website. Every listing links to its original source and shows when it was last checked."],
      ["What we never do", "We never invent events, prices, seats or contact details. If something is not published, we say “Not publicly available” or “Contact to Confirm”. Instagram posts require login to read, so we only link public profiles. Web search for new organizers uses free DuckDuckGo queries, which are sometimes blocked — when that happens, it is logged and the rest of TrekNow keeps working."],
      ["Booking", "TrekNow does not take bookings or payments. You contact and book directly with the organizer, and you stay in control: messages are only pre-filled, never sent for you."],
      ["Natural-language search", "The Trek Finder uses rule-based language understanding (no paid AI per search) to turn your sentence into editable filters, then searches the crawled database."],
    ],
  },
  privacy: {
    title: "Privacy policy",
    body: [
      ["What we collect", "Without an account: nothing personal. Searches are logged without your identity to improve results. With an optional account: your email (via our sign-in provider), preferences (departure city, budget), saved treks and organizers, search history and alerts."],
      ["Organizer data", "We only show business contact information that organizers publish on their own public websites or that an admin has verified."],
      ["Your control", "You can clear your search history and permanently delete your account and all associated personal data from Saved → Settings at any time."],
      ["Security", "API keys stay on our servers. Sessions are handled by our authentication provider; we never store your password."],
    ],
  },
  terms: {
    title: "Terms & conditions",
    body: [
      ["Information only", "Listings are gathered automatically from third-party organizer websites and may be outdated or incomplete. Availability may change at any time; always confirm details with the organizer before travelling."],
      ["No agency", "TrekNow is not a tour operator or booking agent. Any booking, payment, cancellation or refund is between you and the organizer."],
      ["Safety", "Trekking in the Sahyadris carries real risk, especially in monsoon. Follow the organizer's trek leader, forest department rules and your own judgement."],
      ["Reporting", "If a listing is wrong, use “Report incorrect info” on the trek page and an admin will review it."],
    ],
  },
} as const;

export default function Legal({ kind }: { kind: keyof typeof CONTENT }) {
  const c = CONTENT[kind];
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-heading text-4xl font-semibold tracking-tight" data-testid={`${kind}-title`}>{c.title}</h1>
      <div className="mt-8 space-y-6">
        {c.body.map(([h, p]) => (
          <section key={h} className="rounded-2xl border bg-card p-6"><h2 className="font-heading text-lg font-semibold">{h}</h2><p className="mt-2 text-sm leading-relaxed text-foreground/85">{p}</p></section>
        ))}
      </div>
    </div>
  );
}
