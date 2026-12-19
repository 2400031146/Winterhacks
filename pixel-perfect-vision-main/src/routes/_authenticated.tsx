import { createFileRoute, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { Suspense } from "react";
import { BrandLoader } from "@/components/brand/HavenMeshMark";
import { RouteError, RoutePending } from "@/components/common/route-states";
import { AppShell } from "@/components/layout/AppShell";
import { ALL_NAV } from "@/components/layout/nav";
import { ErrorPanel } from "@/components/common/ui";
import { forbidden } from "@/domain/errors";
import { ROLE_LABEL } from "@/domain/types";
import { useMe } from "@/hooks/use-me";
import { q } from "@/services/api/queries";
import { getSession } from "@/services/session";

// Browser-only: the session and the demo store live in this browser.
// This guard protects the screens; every API call is authorized again by the backend.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: () => {
    if (!getSession()) throw redirect({ to: "/login" });
  },
  loader: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(q.me());
    if (!me.onboarded) throw redirect({ to: "/onboarding" });
    return null;
  },
  pendingComponent: () => <BrandLoader />,
  errorComponent: RouteError,
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const me = useMe();
  const { pathname } = useLocation();
  // Screens a role has no use for show a clear refusal. The API refuses the same calls independently.
  const item = [...ALL_NAV].sort((a, b) => b.to.length - a.to.length).find((n) => pathname === n.to || pathname.startsWith(`${n.to}/`));
  const denied = !!item && !item.roles.includes(me.role);
  return (
    <AppShell>
      <Suspense fallback={<RoutePending />}>
        {denied ? (
          <div className="mx-auto max-w-xl py-10">
            <ErrorPanel error={forbidden(`${item.label} is not available to the ${ROLE_LABEL[me.role].toLowerCase()} role. Ask a coordinator if you need access.`)} />
          </div>
        ) : (
          <Outlet />
        )}
      </Suspense>
    </AppShell>
  );
}
