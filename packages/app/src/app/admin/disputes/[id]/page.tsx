import { requirePageRole } from "../../../../lib/session";
import { DisputeDetailClient } from "./dispute-detail-client";

// The guard reads the session cookie and reloads the user; never prerendered.
export const dynamic = "force-dynamic";

/**
 * `/admin/disputes/[id]` — one dispute with its transcript and the resolve form (E05-S03).
 * Guards itself; the data comes from `/api/operator/disputes/[id]`, the only route that reaches
 * the operator transcript read, and only for a disputed session.
 */
export default async function AdminDisputePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePageRole("operator", `/admin/disputes/${encodeURIComponent(id)}`);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dispute</h1>
        <p className="text-sm text-muted-foreground">
          Read the transcript and the written answer, then record the outcome.
        </p>
      </div>
      <DisputeDetailClient disputeId={id} />
    </div>
  );
}
