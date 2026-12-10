import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Show, SignInButton, UserButton } from "@clerk/react";
import { Bell, GitCompareArrows, Menu, Moon, Mountain, Shield, Sun, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import { useMe } from "@/hooks/useMe";
import { clearCompare, useCompare } from "@/lib/compare";
import { cn } from "@/lib/utils";

const LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/explore", label: "Explore Treks" },
  { to: "/explore?preset=this_weekend", label: "This Weekend", key: "weekend" },
  { to: "/finder", label: "AI Trek Finder" },
  { to: "/saved", label: "Saved Treks" },
  { to: "/about", label: "About" },
];

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle dark mode"
      data-testid="theme-toggle-button"
      onClick={() => {
        const next = !dark;
        document.documentElement.classList.toggle("dark", next);
        localStorage.setItem("treknow-theme", next ? "dark" : "light");
        setDark(next);
      }}
    >
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  );
}

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2" data-testid="nav-logo-link">
      <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
        <Mountain className="size-5" />
      </span>
      <span className="font-heading text-xl font-semibold tracking-tight">
        Trek<span className="text-[#E07B39] dark:text-sunset">Now</span>
      </span>
    </Link>
  );
}

function NavItems({ onNavigate, vertical }: { onNavigate?: () => void; vertical?: boolean }) {
  return (
    <>
      {LINKS.map((l) => (
        <NavLink
          key={l.key ?? l.to}
          to={l.to}
          end={l.end}
          onClick={onNavigate}
          data-testid={`nav-link-${(l.key ?? l.label).toLowerCase().replace(/\s+/g, "-")}`}
          className={({ isActive }) =>
            cn(
              "rounded-full px-3 py-2 text-sm font-medium transition-colors duration-150 hover:bg-secondary",
              vertical && "rounded-xl px-4 py-3 text-base",
              isActive && !l.key && "bg-secondary text-primary dark:text-sage",
            )
          }
        >
          {l.label}
        </NavLink>
      ))}
    </>
  );
}

function AccountControls() {
  const { data: me } = useMe();
  return (
    <>
      <Show when="signed-in">
        {me?.role === "admin" && (
          <Link to="/admin" className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Admin dashboard" data-testid="nav-admin-link">
            <Shield className="size-4" />
          </Link>
        )}
        <Link to="/saved?tab=notifications" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "relative")} aria-label="Notifications" data-testid="nav-notifications-link">
          <Bell className="size-4" />
          {!!me?.unread_notifications && (
            <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-sunset px-1 text-[10px] font-bold text-[#1A2E24]" data-testid="nav-unread-count">
              {me.unread_notifications}
            </span>
          )}
        </Link>
        <UserButton />
      </Show>
      <Show when="signed-out">
        <SignInButton>
          <Button className="rounded-full" data-testid="nav-login-button">Login / Sign Up</Button>
        </SignInButton>
      </Show>
    </>
  );
}

function CompareTray() {
  const ids = useCompare();
  const navigate = useNavigate();
  if (!ids.length) return null;
  return (
    <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4" data-testid="compare-tray">
      <div className="flex animate-rise items-center gap-3 rounded-full border bg-card/95 py-2 pl-5 pr-2 shadow-[0_12px_40px_rgba(36,77,59,0.18)] backdrop-blur">
        <GitCompareArrows className="size-4 text-primary" />
        <span className="text-sm font-medium" data-testid="compare-tray-count">{ids.length} selected to compare</span>
        <Button size="sm" className="rounded-full" onClick={() => navigate(`/compare?ids=${ids.join(",")}`)} data-testid="compare-tray-open-button">
          Compare
        </Button>
        <Button size="icon-sm" variant="ghost" className="rounded-full" onClick={clearCompare} aria-label="Clear comparison" data-testid="compare-tray-clear-button">
          <X className="size-4" />
        </Button>
      </div>
    </div>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-50 border-b bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Logo />
          <nav className="ml-6 hidden items-center gap-1 lg:flex">
            <NavItems />
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <ThemeToggle />
            <div className="hidden items-center gap-1.5 sm:flex">
              <AccountControls />
            </div>
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" data-testid="mobile-menu-button" />}>
                <Menu className="size-5" />
              </SheetTrigger>
              <SheetContent side="right" className="w-80 p-5">
                <SheetTitle className="mb-4"><Logo /></SheetTitle>
                <nav className="flex flex-col gap-1" data-testid="mobile-nav">
                  <NavItems vertical onNavigate={() => setOpen(false)} />
                </nav>
                <div className="mt-6 flex items-center gap-2 sm:hidden">
                  <AccountControls />
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="mt-20 border-t bg-[#1A2E24] text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[2fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2 font-heading text-xl font-semibold"><Mountain className="size-5 text-sunset" /> TrekNow</div>
            <p className="mt-2 text-sm text-sage">Decide Today. Trek Tomorrow.</p>
            <p className="mt-4 max-w-md text-sm text-white/70">
              TrekNow lists departures published on organizers' own websites and booking calendars. Availability can change at any time —
              always confirm with the organizer before you travel. We never take bookings or payments.
            </p>
          </div>
          <div className="flex flex-col gap-2 text-sm">
            <span className="font-semibold text-sage">Explore</span>
            <Link to="/explore" className="text-white/80 hover:text-white" data-testid="footer-explore-link">All upcoming treks</Link>
            <Link to="/finder" className="text-white/80 hover:text-white" data-testid="footer-finder-link">AI Trek Finder</Link>
            <Link to="/organizers" className="text-white/80 hover:text-white" data-testid="footer-organizers-link">Trekking companies</Link>
          </div>
          <div className="flex flex-col gap-2 text-sm">
            <span className="font-semibold text-sage">TrekNow</span>
            <Link to="/about" className="text-white/80 hover:text-white" data-testid="footer-about-link">About & data sources</Link>
            <Link to="/privacy" className="text-white/80 hover:text-white" data-testid="footer-privacy-link">Privacy policy</Link>
            <Link to="/terms" className="text-white/80 hover:text-white" data-testid="footer-terms-link">Terms & conditions</Link>
          </div>
        </div>
      </footer>
      <CompareTray />
      <Toaster richColors />
    </div>
  );
}
