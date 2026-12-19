import { Link } from "@tanstack/react-router";
import { FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import { HavenMeshLogo, HavenMeshMark } from "@/components/brand/HavenMeshMark";
import { DEMO_MODE } from "@/services/api";

export function AuthFrame({ title, description, children, footer }: { title: string; description: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mesh-grid grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative hidden flex-col justify-between border-r border-border/70 p-10 lg:flex">
        <Link to="/" aria-label="HavenMesh home"><HavenMeshLogo /></Link>
        <div>
          <HavenMeshMark animated className="mb-8 size-20" />
          <p className="max-w-sm text-3xl font-semibold leading-tight">One network.<br />Every shelter.<br /><span className="text-primary">Every need.</span></p>
          <p className="mt-4 max-w-sm text-sm text-muted-foreground">Capacity, essential resources, incidents and shift handoffs in one shared operating record.</p>
        </div>
        <p className="eyebrow">Shelter network operations</p>
      </aside>
      <main className="flex flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-8 inline-block lg:hidden" aria-label="HavenMesh home"><HavenMeshLogo /></Link>
          {DEMO_MODE && (
            <p className="mb-5 flex items-start gap-2 rounded-lg border border-warn/45 bg-warn/10 p-3 text-xs">
              <FlaskConical className="mt-0.5 size-3.5 shrink-0 text-warn" />
              <span><strong className="font-semibold text-warn">DEMO MODE.</strong> This build is not connected to the AWS backend. Accounts and data are synthetic and stay in this browser; there are no passwords.</span>
            </p>
          )}
          <div className="glass-float rounded-2xl p-6 sm:p-8">
            <h1 className="text-2xl font-semibold">{title}</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
            <div className="mt-6">{children}</div>
          </div>
          {footer && <div className="mt-5 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
