import { useState } from "react";
import { Link } from "react-router";
import { MessageCircle, X, ExternalLink } from "lucide-react";
import { useDevInbox } from "@/api/hooks";
import { InboxList } from "./DevInbox";

/** Floating dev inbox: shows what the ConsoleProvider "sent" on WhatsApp (OTPs, receipts, campaigns). */
export function DevDock() {
  const [open, setOpen] = useState(false);
  const { data, isError } = useDevInbox();
  if (isError) return null; // API doesn't serve /dev/inbox
  return (
    <div className="fixed right-4 bottom-4 z-50 print:hidden">
      {open && (
        <div className="mb-3 flex h-[70dvh] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
          <div className="flex items-center gap-2 bg-[#075e54] px-4 py-3 text-white">
            <MessageCircle className="size-4" /><div className="flex-1"><div className="text-sm font-semibold">Dev inbox</div><div className="text-[11px] text-white/75">ConsoleProvider · nothing is really sent</div></div>
            <Link to="/dev/inbox" onClick={() => setOpen(false)} className="text-white/80 hover:text-white"><ExternalLink className="size-4" /></Link>
            <button onClick={() => setOpen(false)}><X className="size-4" /></button>
          </div>
          <div className="flex-1 overflow-y-auto bg-[#e5ddd5] p-3"><InboxList messages={(data ?? []).slice(0, 10)} compact />
            {(data?.length ?? 0) > 10 && <Link to="/dev/inbox" onClick={() => setOpen(false)} className="mt-3 block text-center text-xs font-semibold text-[#075e54]">View all {data!.length} messages →</Link>}</div>
        </div>
      )}
      <button onClick={() => setOpen(!open)} className="ml-auto flex items-center gap-2 rounded-full bg-[#25d366] px-4 py-3 text-sm font-bold text-white shadow-lg hover:brightness-95">
        <MessageCircle className="size-5" /> Dev inbox {data?.length ? <span className="rounded-full bg-white/25 px-1.5 text-xs">{data.length}</span> : null}
      </button>
    </div>
  );
}
