import { useSuspenseQuery } from "@tanstack/react-query";
import { can, type Action } from "@/domain/permissions";
import { q } from "@/services/api/queries";

/** The signed-in user. Only call under the _authenticated layout, which loads it first. */
export function useMe() {
  const { data } = useSuspenseQuery(q.me());
  return data;
}
/** UI hint only — the API enforces the same rule on every call. */
export function useCan(action: Action): boolean {
  return can(useMe(), action);
}
