import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/domain/errors";
import { signOut } from "@/services/auth";
import { EmptyState, ErrorPanel } from "./ui";

export function RoutePending() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading">
      <div className="space-y-2">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-8 w-72 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}

export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const qc = useQueryClient();
  const unauth = error instanceof ApiError && error.status === 401;
  useEffect(() => {
    if (unauth) {
      signOut();
      void router.navigate({ to: "/login" });
    }
  }, [unauth, router]);
  if (unauth) return null;
  return (
    <div className="mx-auto max-w-xl py-10">
      <ErrorPanel
        error={error}
        onRetry={() => {
          void qc.invalidateQueries();
          void router.invalidate();
          reset();
        }}
      />
      <div className="mt-4"><Button asChild variant="ghost" size="sm"><Link to="/">Back to start</Link></Button></div>
    </div>
  );
}

export function RouteNotFound() {
  return (
    <EmptyState title="This record does not exist" description="It may have been removed, or the reference is mistyped."
      action={<Button asChild size="sm" variant="outline"><Link to="/">Back to start</Link></Button>} />
  );
}
