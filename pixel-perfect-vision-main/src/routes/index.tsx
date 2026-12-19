import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Check, Moon, Sun, X } from "lucide-react";
import type { ReactNode } from "react";
import { HavenMeshLogo, HavenMeshMark } from "@/components/brand/HavenMeshMark";
import { NetworkVisual } from "@/components/landing/NetworkVisual";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

const DESC = "One intelligent operations network for shelter capacity, essential resources and field coordination.";
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "HavenMesh — Every shelter connected. Every need accounted for." },
      { name: "description", content: DESC },
      { property: "og:title", content: "HavenMesh — Every shelter connected. Every need accounted for." },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Landing,
});

function Section({ id, eyebrow, title, lead, children, flip }: { id: string; eyebrow: string; title: string; lead: string; children: ReactNode; flip?: boolean }) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-border/60 py-16 sm:py-24">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-5 lg:grid-cols-2 lg:gap-16">
        <div className={cn(flip && "lg:order-2")}>
          <p className="eyebrow mb-3">{eyebrow}</p>
          <h2 className="text-3xl font-semibold leading-tight sm:text-4xl">{title}</h2>
          <p className="mt-4 max-w-lg text-base text-muted-foreground">{lead}</p>
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  );
}

function Landing() {
  const { theme, toggle } = useTheme();
  return (
    <div className="min-h-dvh">
      <header className="glass-nav sticky top-0 z-40 border-b">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-5">
          <Link to="/" aria-label="HavenMesh home"><HavenMeshLogo /></Link>
          <nav aria-label="Sections" className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            <a href="#network" className="hover:text-foreground">Network</a>
            <a href="#capacity" className="hover:text-foreground">Capacity</a>
            <a href="#resources" className="hover:text-foreground">Resources</a>
            <a href="#incidents" className="hover:text-foreground">Incidents</a>
            <a href="#winter" className="hover:text-foreground">Winter</a>
          </nav>
          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="icon" onClick={toggle} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>{theme === "dark" ? <Sun /> : <Moon />}</Button>
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><Link to="/login">Sign in</Link></Button>
            <Button asChild size="sm"><Link to="/register">Get started</Link></Button>
          </div>
        </div>
      </header>

      <main>
        <section className="mesh-grid">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-5 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
            <div>
              <p className="eyebrow mb-5">One network. Every shelter. Every need.</p>
              <h1 className="text-[2.6rem] font-semibold leading-[1.03] sm:text-6xl">Every shelter connected.<br /><span className="text-primary">Every need accounted for.</span></h1>
              <p className="mt-6 max-w-md text-lg text-muted-foreground">{DESC}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button asChild size="lg"><a href="#product">Explore HavenMesh <ArrowRight /></a></Button>
                <Button asChild size="lg" variant="outline"><Link to="/register">Get started</Link></Button>
              </div>
            </div>
            <NetworkVisual />
          </div>
        </section>

        <section id="product" className="scroll-mt-20 border-t border-border/60 py-16 sm:py-20">
          <div className="mx-auto w-full max-w-6xl px-5">
            <p className="eyebrow mb-3">Product introduction</p>
            <h2 className="max-w-3xl text-3xl font-semibold leading-tight sm:text-4xl">Shelters run on spreadsheets, message groups and paper registers. HavenMesh gives them one shared operating record.</h2>
            <dl className="mt-10 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-5">
              {[["Which shelters have capacity right now?", "Capacity"], ["What resources are available across the network?", "Inventory"], ["Which facilities have urgent shortages?", "Requirements"], ["Where should resources and people go?", "Allocation"], ["Which problems are still unresolved?", "Incidents"]].map(([question, area], i) => (
                <div key={area} className="border-l border-primary/50 pl-4">
                  <dt className="mono-ref text-primary">0{i + 1} · {area}</dt>
                  <dd className="mt-2 text-sm">{question}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <Section id="network" eyebrow="Network operations" title="One view of every facility you are responsible for." lead="A command center shows each shelter's status, free places, open shortages, incidents and transfers in motion. Coordinators see their whole organization; managers see their own sites; nobody sees another organization's records.">
          <div className="glass rounded-2xl p-5">
            <ul className="divide-y divide-border/60 text-sm">
              {[["Facility status", "Operational, limited, full, closed or under maintenance"], ["Priority actions", "Facilities near capacity, stale reports, overdue work"], ["Operations feed", "Every recorded change, newest first"], ["Role-scoped access", "Six roles, checked again by the server on every request"]].map(([a, b]) => (
                <li key={a} className="grid grid-cols-[9.5rem_minmax(0,1fr)] gap-3 py-3"><span className="font-medium">{a}</span><span className="text-muted-foreground">{b}</span></li>
              ))}
            </ul>
          </div>
        </Section>

        <Section id="capacity" flip eyebrow="Capacity intelligence" title="Available places are calculated, never typed in." lead="Admissions, departures, reservations and beds out of service are recorded as events. Availability follows from them, and it can never go below zero. When two people try to reserve the same places, exactly one succeeds.">
          <div className="surface rounded-2xl p-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[["Total", ""], ["Occupied", "−"], ["Reserved", "−"], ["Out of service", "−"], ["Available", "="]].map(([l, op], i) => (
                <div key={l} className={cn("relative rounded-lg border p-3", i === 4 ? "border-ok/45 bg-ok/10" : "border-border bg-muted")}>
                  {op && <span aria-hidden className="absolute -left-2.5 top-1/2 hidden -translate-y-1/2 text-muted-foreground sm:block">{op}</span>}
                  <p className="text-xs font-medium">{l}</p>
                </div>
              ))}
            </div>
            <p className="mono-ref mt-4 text-muted-foreground">AVAILABLE = TOTAL − OCCUPIED − RESERVED − OUT_OF_SERVICE</p>
            <p className="mt-4 text-sm text-muted-foreground">Placement recommendations rank only facilities that are operational, accepting placements and able to meet the stated accessibility needs — and an authorized person confirms every one. Groups are tracked by anonymous reference, not by name.</p>
          </div>
        </Section>

        <Section id="resources" eyebrow="Essential resource coordination" title="Stock is matched to need by rules you can read." lead="Bedding, clothing, winter essentials, food and water, hygiene, kitchen, cleaning, first aid, accessibility equipment, lighting and maintenance supplies — each with the details that matter for it. Unsuitable stock is rejected outright, not merely ranked lower.">
          <div className="glass rounded-2xl p-5">
            <p className="eyebrow mb-3">Example: a request for 12 jackets, size M, good condition</p>
            <ul className="space-y-2.5 text-sm">
              {[[true, "Same resource and organization"], [false, "Lot A is size L — rejected: attribute mismatch"], [false, "Lot B is in poor condition — rejected: below minimum"], [true, "Lot C is size M, good condition, 4 km away — proposed"]].map(([ok, text]) => (
                <li key={String(text)} className="flex items-start gap-2.5">
                  <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", ok ? "bg-ok/15 text-ok" : "bg-danger/15 text-danger")}>{ok ? <Check className="size-3" /> : <X className="size-3" />}</span>
                  <span className={cn(!ok && "text-muted-foreground")}>{text}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 border-t border-border/60 pt-4 text-xs text-muted-foreground">A plan is a preview until a coordinator approves it. Committing rechecks stock and reserves everything together, or nothing.</p>
          </div>
        </Section>

        <Section id="incidents" flip eyebrow="Incident management" title="Problems stay visible until someone verifies the fix." lead="Water outages, power failures, sanitation and maintenance issues move through named steps with a responsible person at each one. The person who fixed it cannot be the one who verifies it. Shift handoffs carry what is unresolved to the incoming team, who acknowledge it.">
          <ol className="surface space-y-0 rounded-2xl p-5">
            {["Open", "Acknowledged", "Assigned", "In progress", "Resolved", "Verified", "Closed"].map((s, i, all) => (
              <li key={s} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-3">
                <span className="flex flex-col items-center"><span className={cn("mt-1 size-2.5 rounded-full border", i < 4 ? "border-primary bg-primary" : "border-border")} />{i < all.length - 1 && <span className={cn("w-px flex-1", i < 3 ? "bg-primary/60" : "bg-border")} />}</span>
                <span className={cn("pb-3 text-sm", i === 3 ? "font-semibold" : i > 3 && "text-muted-foreground")}>{s}</span>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="winter" eyebrow="Winter readiness" title="A readiness explanation, not a decorative percentage." lead="Each organization sets its own minimum stock for the cold season. HavenMesh compares what every shelter actually holds against those figures, checks whether utilities were verified, and says in plain words what is missing.">
          <blockquote className="glass rounded-2xl p-6">
            <p className="eyebrow mb-3">Example explanation</p>
            <p className="text-lg leading-relaxed">“Shelter B has sufficient bedding stock but is below its configured winter clothing threshold. Its water status has not been verified today.”</p>
            <footer className="mt-4 text-xs text-muted-foreground">Thresholds are your organization's planning figures. HavenMesh does not present them as official regulations.</footer>
          </blockquote>
        </Section>

        <section className="border-t border-border/60 py-20">
          <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-5 text-center">
            <HavenMeshMark className="mb-6 size-14" />
            <h2 className="text-3xl font-semibold sm:text-4xl">See the network as your team would.</h2>
            <p className="mt-4 max-w-xl text-muted-foreground">Open the demonstration workspace and step through it as a coordinator, a facility manager, an inventory coordinator, a volunteer or maintenance staff.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg"><Link to="/login">Open the workspace <ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link to="/register">Create an account</Link></Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/60 py-8">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 text-xs text-muted-foreground">
          <HavenMeshLogo />
          <p>Built for an AWS hackathon. The demonstration uses synthetic data only — no real residents, shelters or organizations.</p>
        </div>
      </footer>
    </div>
  );
}
