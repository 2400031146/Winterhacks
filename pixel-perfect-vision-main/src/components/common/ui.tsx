import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Inbox, Loader2, Lock, RefreshCw, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/domain/errors";
import { CONFLICT_HELP } from "@/domain/types";
import { humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string | undefined; title: string; description?: string | undefined; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold sm:text-[1.75rem]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** `glass` for dashboards and summaries, `solid` for dense operational content. */
export function Panel({ title, description, actions, children, className, variant = "solid", flush = false }: {
  title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; variant?: "glass" | "solid"; flush?: boolean;
}) {
  return (
    <section className={cn("min-w-0 rounded-xl", variant === "glass" ? "glass" : "surface", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="truncate text-sm font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? "" : "p-4"}>{children}</div>
    </section>
  );
}

type Tone = "ok" | "warn" | "danger" | "info" | "muted";
const TONE: Record<string, Tone> = {
  OPERATIONAL: "ok", ACTIVE: "ok", RECEIVED: "ok", FULFILLED: "ok", VERIFIED: "ok", CLOSED: "muted", RESOLVED: "ok", ACKNOWLEDGED: "ok", PASSED: "ok", SERVICEABLE: "ok", NEW: "ok", GOOD: "ok", AVAILABLE: "ok", CONSUMED: "muted", LOW: "muted",
  LIMITED: "warn", FULL: "warn", PARTIALLY_FULFILLED: "warn", PARTIALLY_RECEIVED: "warn", UNDER_INSPECTION: "warn", UNDER_MAINTENANCE: "warn", PENDING: "warn", PENDING_REVIEW: "warn", DUE: "warn", FAIR: "warn", HIGH: "warn", STALE: "warn", ASSIGNED: "info", IN_PROGRESS: "info", MEDIUM: "info",
  UNAVAILABLE: "danger", TEMPORARILY_CLOSED: "danger", FAILED: "danger", CRITICAL: "danger", NEEDS_REPAIR: "danger", POOR: "danger", SUSPENDED: "danger", EXPIRED: "danger",
  OPEN: "info", SUBMITTED: "info", APPROVED: "info", RESERVED: "info", PICKED_UP: "info", IN_TRANSIT: "info", ON_SHIFT: "info",
  DRAFT: "muted", CANCELLED: "muted", UNKNOWN: "muted", OFF_DUTY: "muted",
};
const TONE_CLASS: Record<Tone, string> = {
  ok: "text-ok border-ok/35 bg-ok/10",
  warn: "text-warn border-warn/40 bg-warn/10",
  danger: "text-danger border-danger/40 bg-danger/10",
  info: "text-info border-info/35 bg-info/10",
  muted: "text-muted-foreground border-border bg-muted",
};
export function StatusBadge({ value, tone, label, className }: { value: string; tone?: Tone | undefined; label?: string | undefined; className?: string }) {
  const t = tone ?? TONE[value] ?? "muted";
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[0.7rem] font-medium", TONE_CLASS[t], className)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {label ?? humanize(value)}
    </span>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("mono-ref text-muted-foreground", className)}>{children}</span>;
}

export function Metric({ label, value, unit, hint, tone, className }: { label: string; value: ReactNode; unit?: string | undefined; hint?: ReactNode; tone?: Tone | undefined; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="eyebrow truncate tracking-[0.1em]" title={label}>{label}</p>
      <p className={cn("mt-1 text-3xl font-semibold tnum tracking-tight", tone === "danger" && "text-danger", tone === "warn" && "text-warn", tone === "ok" && "text-ok")}>
        {value}
        {unit && <span className="ml-1 text-sm font-normal text-muted-foreground">{unit}</span>}
      </p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function CapacityBar({ total, occupied, reserved, outOfService, className }: { total: number; occupied: number; reserved: number; outOfService: number; className?: string }) {
  const pct = (n: number) => `${total > 0 ? (n / total) * 100 : 0}%`;
  return (
    <div className={cn("flex h-2 w-full overflow-hidden rounded-full bg-ok/25", className)} role="img" aria-label={`${occupied} occupied, ${reserved} reserved, ${outOfService} out of service of ${total}`}>
      <span className="bg-foreground/70" style={{ width: pct(occupied) }} />
      <span className="bg-info" style={{ width: pct(reserved) }} />
      <span className="bg-danger/70" style={{ width: pct(outOfService) }} />
    </div>
  );
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="mb-1 grid size-12 place-items-center rounded-full border border-dashed border-border text-muted-foreground">{icon ?? <Inbox className="size-5" />}</div>
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="max-w-sm text-xs text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Contextual error panel with the recovery action that fits the error. */
export function ErrorPanel({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const e = error instanceof ApiError ? error : null;
  const denied = e?.status === 403;
  const offline = e?.status === 0;
  const Icon = denied ? Lock : offline ? WifiOff : AlertTriangle;
  const title = denied ? "Permission denied" : offline ? "No connection" : e?.status === 409 ? "Conflicting update" : e?.status === 404 ? "Not found" : "Something went wrong";
  const help = e ? (CONFLICT_HELP[e.code] ?? null) : null;
  return (
    <div role="alert" className={cn("flex items-start gap-3 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm", className)}>
      <Icon className="mt-0.5 size-4 shrink-0 text-danger" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}{e && e.status === 409 && <Mono className="ml-2">{e.code}</Mono>}</p>
        <p className="mt-0.5 text-muted-foreground">{e?.message ?? "The request could not be completed."}</p>
        {help && <p className="mt-1 text-xs text-muted-foreground">{help}</p>}
      </div>
      {onRetry && !denied && (
        <Button size="sm" variant="outline" onClick={onRetry}><RefreshCw /> {e?.status === 409 ? "Reload" : "Retry"}</Button>
      )}
    </div>
  );
}

export function StaleNote({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-warn"><AlertTriangle className="size-3" />{children}</span>
  );
}

const fieldBase = "h-9 w-full rounded-md border border-input bg-background/60 px-3 text-sm outline-hidden transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50";
export const inputClass = fieldBase;
export function Field({ label, hint, error, children, className, required }: { label: string; hint?: string | undefined; error?: string | undefined; children: ReactNode; className?: string; required?: boolean }) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}{required && <span className="text-danger"> *</span>}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-danger">{error}</span> : hint ? <span className="mt-1 block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}
export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(fieldBase, "appearance-auto pr-2", className)} {...props}>{children}</select>;
}
export function TextInput({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldBase, className)} {...props} />;
}
export function TextArea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(fieldBase, "h-auto min-h-20 py-2", className)} {...props} />;
}
export function CheckChips({ options, value, onChange }: { options: readonly string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button key={o} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
            className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", on ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:bg-accent")}>
            {o}
          </button>
        );
      })}
    </div>
  );
}

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
  /** Hidden below this breakpoint to keep tables readable on small screens. */
  hideBelow?: "sm" | "md" | "lg" | "xl";
}
const HIDE = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell", xl: "hidden xl:table-cell" };
export function DataTable<T>({ columns, rows, rowKey, onRowClick, empty }: { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; onRowClick?: (row: T) => void; empty?: ReactNode }) {
  if (!rows.length) return <>{empty ?? <EmptyState title="Nothing to show" description="No records match the current filters." />}</>;
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-0 border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn("eyebrow whitespace-nowrap px-4 py-2.5 font-normal", c.hideBelow && HIDE[c.hideBelow], c.className)}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cn("border-b border-border/60 last:border-0 transition-colors", onRowClick && "cursor-pointer hover:bg-accent/60")}>
              {columns.map((c) => (
                <td key={c.key} className={cn("px-4 py-2.5 align-middle", c.hideBelow && HIDE[c.hideBelow], c.className)}>{c.cell(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-4 animate-spin", className)} aria-label="Working" />;
}

/**
 * Mutation wrapper: toasts real outcomes only, explains conflicts and refreshes affected data.
 * Nothing is reported as successful until the API has confirmed it.
 */
export function useAction<TInput, TResult>(fn: (input: TInput) => Promise<TResult>, opts: { success?: (r: TResult) => string; onDone?: (r: TResult) => void; silentError?: boolean } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      void qc.invalidateQueries();
      const msg = opts.success?.(r);
      if (msg) toast.success(msg);
      opts.onDone?.(r);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) void qc.invalidateQueries(); // someone else changed it: show current data
      if (opts.silentError) return;
      const api = e instanceof ApiError ? e : null;
      toast.error(api?.status === 409 ? `Conflict: ${humanize(api.code)}` : api?.status === 403 ? "Permission denied" : api?.status === 0 ? "No connection" : "Could not complete that", {
        description: api ? `${api.message}${CONFLICT_HELP[api.code] ? ` ${CONFLICT_HELP[api.code]}` : ""}` : "Unexpected error. Try again.",
      });
    },
  });
}
