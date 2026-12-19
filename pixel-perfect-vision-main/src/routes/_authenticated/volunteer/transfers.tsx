import { createFileRoute } from "@tanstack/react-router";
import { VolunteerWorkspace } from "@/components/features/volunteer";
import { pageHead } from "@/lib/head";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/volunteer/transfers")({
  head: () => pageHead("My transfers", "Assigned pickups and deliveries for field volunteers."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.transfers()), c.ensureQueryData(q.facilities()), c.ensureQueryData(q.staff())]),
  component: () => <VolunteerWorkspace view="transfers" />,
});
