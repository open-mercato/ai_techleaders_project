import { requirePageRole } from "../../../lib/session";
import { InvitationsClient } from "./invitations-client";

// The guard reads the session cookie and reloads the user; never prerendered.
export const dynamic = "force-dynamic";

/**
 * `/admin/invitations` — mentor invitations in batches of 20 and the two-week publish
 * report (E05-S01, R17, D18).
 *
 * It guards itself rather than relying on `admin/layout.tsx`, which does not re-run on a
 * client-side navigation. The batches, the report and every action go through the operator
 * routes, which check the role again, and the service checks it a third time.
 */
export default async function AdminInvitationsPage() {
  await requirePageRole("operator", "/admin/invitations");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Invitations</h1>
        <p className="text-sm text-muted-foreground">
          Invite mentors in batches of 20, then check who published a bookable time within two
          weeks of accepting.
        </p>
      </div>
      <InvitationsClient />
    </div>
  );
}
