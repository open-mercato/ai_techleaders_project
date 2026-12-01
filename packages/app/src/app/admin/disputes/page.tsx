import { requirePageRole } from "../../../lib/session";
import { DisputesList } from "./disputes-list";

// The guard reads the session cookie and reloads the user; never prerendered.
export const dynamic = "force-dynamic";

/**
 * `/admin/disputes` — the open quality disputes (E05-S03, D10/R09). It guards itself rather
 * than relying on `admin/layout.tsx`, which does not re-run on a client-side navigation; the
 * list comes from `/api/operator/disputes`, which checks the role again.
 */
export default async function AdminDisputesPage() {
  await requirePageRole("operator", "/admin/disputes");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Disputes</h1>
        <p className="text-sm text-muted-foreground">
          Quality disputes raised by a mentee or a mentor about a session that took place.
        </p>
      </div>
      <DisputesList />
    </div>
  );
}
