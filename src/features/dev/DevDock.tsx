import { useState } from "react";
import { Link } from "react-router";
import { MessageCircle, X, ExternalLink } from "lucide-react";
import { useDevInbox } from "@/api/hooks";
import { ApiError } from "@/api/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { errMsg } from "@/lib/errors";
import { InboxList } from "./DevInbox";

/**
 * Floating dev inbox: shows recent WhatsApp/email messages logged in dev; auto-hides in production (404).
 * Also hidden while the owner's "Ask LoyalLoop" panel is open (it sets data-ask-open on <body>), so it
 * doesn't cover the chat's Send button.
 */
export function DevDock() {
  const [open, setOpen] = useState(false);
  const { data, isLoading, isError, error, refetch } = useDevInbox();

  if (isError && error instanceof ApiError && error.status === 404) {
    return null;
  }

  return (
    <div className="fixed right-4 bottom-4 z-50 print:hidden in-data-ask-open:hidden">
      {open && (
        <div className="mb-3 flex h-[70dvh] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
          <div className="flex items-center gap-2 bg-[#075e54] px-4 py-3 text-white">
            <MessageCircle className="size-4" aria-hidden="true" />
            <div className="flex-1">
              <div className="text-sm font-semibold">Dev inbox</div>
              <div className="text-[11px] text-white/75">Dev tools · ConsoleProvider</div>
            </div>
            <Link to="/dev/inbox" onClick={() => setOpen(false)} aria-label="Open full dev inbox" className="text-white/80 hover:text-white">
              <ExternalLink className="size-4" />
            </Link>
            <button type="button" aria-label="Close dev inbox" onClick={() => setOpen(false)}>
              <X className="size-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto bg-[#e5ddd5] p-3">
            {isLoading ? (
              <div className="space-y-2 py-2">
                <Skeleton className="h-14 bg-white/70" />
                <Skeleton className="h-14 bg-white/70" />
              </div>
            ) : isError ? (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-white p-3 text-xs text-destructive">
                <span>{errMsg(error)}</span>
                <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>
                  Retry
                </Button>
              </div>
            ) : (
              <>
                <InboxList messages={(data ?? []).slice(0, 10)} compact />
                {(data?.length ?? 0) > 10 && (
                  <Link
                    to="/dev/inbox"
                    onClick={() => setOpen(false)}
                    className="mt-3 block text-center text-xs font-semibold text-[#075e54]"
                  >
                    View all {data!.length} messages →
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="ml-auto flex items-center gap-2 rounded-full bg-[#25d366] px-4 py-3 text-sm font-bold text-white shadow-lg hover:brightness-95"
      >
        <MessageCircle className="size-5" aria-hidden="true" /> Dev inbox{" "}
        {data?.length ? <span className="rounded-full bg-white/25 px-1.5 text-xs">{data.length}</span> : null}
      </button>
    </div>
  );
}
