import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { ErrorPanel, Field, Spinner, TextInput } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { homeRouteFor } from "@/domain/permissions";
import { ROLE_LABEL } from "@/domain/types";
import { DEMO_MODE } from "@/services/api";
import { q } from "@/services/api/queries";
import { signIn, signInDemo, signOut } from "@/services/auth";
import { demoAccounts } from "@/services/mock/demo-backend";
import { getSession } from "@/services/session";

export const Route = createFileRoute("/login")({
  ssr: false,
  beforeLoad: () => {
    if (getSession()) throw redirect({ to: "/network/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "Sign in — HavenMesh" },
      { name: "description", content: "Sign in to the HavenMesh shelter network operations platform." },
      { property: "og:title", content: "Sign in — HavenMesh" },
      { property: "og:description", content: "Sign in to the HavenMesh shelter network operations platform." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const publicDemoAccounts = [
    ["Platform admin", "demo.admin@havenmesh.app", "HavenMeshAdmin!2026"],
    ["Network coordinator", "demo.coordinator@havenmesh.app", "HavenMeshCoord!2026"],
    ["Facility manager", "demo.manager@havenmesh.app", "HavenMeshManage!2026"],
    ["Inventory coordinator", "demo.inventory@havenmesh.app", "HavenMeshStock!2026"],
    ["Field volunteer", "demo.volunteer@havenmesh.app", "HavenMeshVolunteer!2026"],
    ["Maintenance staff", "demo.maintenance@havenmesh.app", "HavenMeshRepair!2026"],
  ] as const;

  const enter = async (label: string, fn: () => Promise<void> | void) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
      qc.clear();
      const me = await qc.fetchQuery(q.me());
      await navigate({ to: me.onboarded ? homeRouteFor(me.role) : "/onboarding" });
    } catch (e) {
      signOut();
      setError(e);
      setBusy(null);
    }
  };

  return (
    <AuthFrame title="Sign in" description={DEMO_MODE ? "Choose a demo account to see HavenMesh as that role." : "Use your organization email and password."}
      footer={<>New to HavenMesh? <Link to="/register" className="text-primary hover:underline">Create an account</Link></>}>
      {DEMO_MODE ? (
        <ul className="space-y-2">
          {demoAccounts().filter((u) => u.onboarded).map((u) => (
            <li key={u.userId}>
              <button type="button" disabled={!!busy} onClick={() => void enter(u.userId, () => signInDemo(u.userId))}
                className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border bg-background/40 px-3.5 py-2.5 text-left transition-colors hover:border-primary/60 hover:bg-accent disabled:opacity-60">
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{ROLE_LABEL[u.role]}</span><span className="block truncate text-xs text-muted-foreground">{u.name} · {u.email}</span></span>
                {busy === u.userId ? <Spinner /> : <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void enter("form", () => signIn(email, password)); }}>
          <Field label="Email" required><TextInput type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          <Field label="Password" required>
            <div className="relative">
              <TextInput type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="pr-11" />
              <button type="button" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground">
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </Field>
          <Button type="submit" className="w-full" disabled={!!busy}>{busy && <Spinner />} Sign in</Button>
          <p className="text-center text-sm"><Link to="/forgot-password" className="text-muted-foreground hover:text-foreground hover:underline">Forgot your password?</Link></p>
          <div className="space-y-2 rounded-lg border border-border bg-background/40 p-3 text-sm" aria-label="Public demo accounts">
            <p className="font-medium">Winter Hacks demo accounts · KLU</p>
            {publicDemoAccounts.map(([role, demoEmail, demoPassword]) => (
              <div key={demoEmail} className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                <div className="min-w-0"><p className="font-medium">{role}</p><p className="truncate text-xs text-muted-foreground">{demoEmail} · {demoPassword}</p></div>
                <Button type="button" variant="secondary" size="sm" onClick={() => { setEmail(demoEmail); setPassword(demoPassword); }}>Use</Button>
              </div>
            ))}
          </div>
        </form>
      )}
      {!!error && <ErrorPanel error={error} className="mt-4" />}
    </AuthFrame>
  );
}
