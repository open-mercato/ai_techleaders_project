import { requirePageRole, withPageScope } from "../../../lib/session";
import { SessionNotes } from "../session-notes";

// Touches the DB, and reads the session cookie; never prerendered.
export const dynamic = "force-dynamic";

/**
 * `/admin/session-notes` — D20's decline count, and nothing else about a note (#29).
 *
 * It guards itself rather than relying on `admin/layout.tsx`, for the reason `/admin/users`
 * does: the layout does not re-run on a client-side navigation. The data is read in the
 * operator's own scope, and `declineCounts` checks the role again, so the page cannot show a
 * number to somebody the service would have refused. There is no route behind this screen: a
 * note body is reachable only through its booking's party check, and an operator is refused
 * that like a stranger.
 */
export default async function AdminSessionNotesPage() {
  await requirePageRole("operator", "/admin/session-notes");
  const counts = await withPageScope(({ sessionNoteService }) =>
    sessionNoteService.declineCounts(),
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Session notes</h1>
        <p className="text-sm text-muted-foreground">
          Sessions whose note was declined, with how many times.
        </p>
      </div>
      <SessionNotes counts={counts} />
    </div>
  );
}
