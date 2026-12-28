import { DESK_SAFE_IMAGE_MIMES } from "@/lib/desk-attachments";
import { deskCopy } from "@/lib/desk-copy";

type Attachment = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
};

export function PortalAttachments({
  ticketId,
  attachments,
}: {
  ticketId: string;
  attachments: Attachment[];
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-surface p-5">
      <h2 className="text-sm font-semibold text-ink">{deskCopy.attachmentsHeading}</h2>
      {attachments.length ? (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {attachments.map((file) => {
            const href = `/api/portal/tickets/${ticketId}/attachments/${file.id}`;
            const image = DESK_SAFE_IMAGE_MIMES.has(file.mimeType);
            return (
              <li key={file.id} className="rounded-lg border border-slate-200 bg-page p-3">
                {image ? (
                  // Authenticated preview uses the download route with nosniff.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={href} alt={file.fileName} className="mb-2 max-h-40 rounded-md object-contain" />
                ) : null}
                <a href={href} className="text-sm font-medium text-accent hover:underline">
                  {file.fileName}
                </a>
                <p className="text-xs text-slate-500">{Math.max(1, Math.round(file.sizeBytes / 1024))} KB</p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-slate-500">No attachments yet.</p>
      )}
    </section>
  );
}
