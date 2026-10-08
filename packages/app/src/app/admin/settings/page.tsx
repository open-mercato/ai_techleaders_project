import { requirePageRole } from "../../../lib/session";
import { SettingsClient } from "./settings-client";

// The guard reads the session cookie and reloads the user; never prerendered.
export const dynamic = "force-dynamic";

/**
 * `/admin/settings` — the price bounds and the platform fee (E05-S02, D09/R08, D11/R10).
 *
 * It guards itself rather than relying on `admin/layout.tsx`, which does not re-run on a
 * client-side navigation. The data and the save go through `/api/operator/settings`, which
 * checks the role again, and the service checks it a third time.
 */
export default async function AdminSettingsPage() {
  await requirePageRole("operator", "/admin/settings");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          The session price bounds and the platform fee.
        </p>
      </div>
      <SettingsClient />
    </div>
  );
}
