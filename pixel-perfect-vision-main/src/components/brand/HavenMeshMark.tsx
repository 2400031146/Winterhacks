import { cn } from "@/lib/utils";

/** HavenMesh mark: a roof line carried by a mesh of nodes around a central hub. */
export function HavenMeshMark({
  className,
  animated = false,
  title = "HavenMesh",
}: {
  className?: string;
  animated?: boolean;
  title?: string;
}) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8 text-primary", className)} role="img" aria-label={title}>
      <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 33 32 13l22 20" className={animated ? "hm-draw" : undefined} />
        <g strokeOpacity=".55">
          <path d="M32 34 16 49M32 34l16 15M32 34V13M16 49h32" className={animated ? "hm-flow" : undefined} />
        </g>
      </g>
      {animated && <circle cx="32" cy="34" r="6" fill="currentColor" className="hm-pulse" />}
      <circle cx="32" cy="34" r="5" fill="currentColor" />
      <g fill="var(--background)" stroke="currentColor" strokeWidth="2.4">
        <circle cx="32" cy="13" r="3.2" />
        <circle cx="10" cy="33" r="3.2" />
        <circle cx="54" cy="33" r="3.2" />
        <circle cx="16" cy="49" r="3.2" />
        <circle cx="48" cy="49" r="3.2" />
      </g>
    </svg>
  );
}

export function HavenMeshLogo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <HavenMeshMark className="size-7 shrink-0" />
      {!compact && (
        <span className="text-[1.02rem] font-semibold tracking-tight text-foreground">
          Haven<span className="text-primary">Mesh</span>
        </span>
      )}
    </span>
  );
}

export function BrandLoader({ label = "Loading HavenMesh" }: { label?: string }) {
  return (
    <div className="flex min-h-[50dvh] flex-col items-center justify-center gap-4" role="status">
      <HavenMeshMark animated className="size-14" title={label} />
      <p className="eyebrow">{label}</p>
    </div>
  );
}
