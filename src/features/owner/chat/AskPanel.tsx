import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Bot, RotateCcw, SendHorizontal, Settings, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { askChat } from "@/api/hooks";
import { ApiError } from "@/api/types";
import { errMsg } from "@/lib/errors";
import type { ChatBlock, ChatMessage } from "./types";

const SUGGESTIONS = [
  "Show my sales report for this month",
  "How many repeat customers this month?",
  "Who are my top customers?",
  "Which customers haven't visited in 45 days?",
];

const MAX_LEN = 500;

/** Owner-friendly text for the errors POST /ai/chat can return. */
function chatError(e: unknown) {
  if (e instanceof ApiError) {
    if (e.code === "feature_disabled") return "AI is switched off for your shop. Turn it on in Settings.";
    if (e.code === "ai_monthly_cap") return "You've used all your AI questions for this month. The limit resets over the next days.";
    if (e.code === "rate_limited") return "Too many questions at once. Please wait a minute and try again.";
    if (e.code === "ai_unavailable") return e.message; // "AI is busy…", "isn't set up…": written by the server for owners
    if (e.status >= 500 || e.status === 0) return "Sorry, I couldn't answer that right now. Please try again.";
  }
  return errMsg(e);
}

let seq = 0;
const newId = () => `m${Date.now()}-${seq++}`;

/** Slide-in chat panel where a shop owner asks questions about their own data. */
export function AskPanel({ open, onClose, aiEnabled }: { open: boolean; onClose: () => void; aiEnabled: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el && typeof el.scrollTo === "function") el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // Floating widgets (the Dev inbox dock) hide while this is set, so they don't cover the Send button.
    document.body.dataset.askOpen = "";
    return () => {
      window.removeEventListener("keydown", onKey);
      delete document.body.dataset.askOpen;
    };
  }, [open, onClose]);

  async function send(text: string) {
    const message = text.trim().slice(0, MAX_LEN);
    if (!message || busy) return;
    const now = new Date().toISOString();
    const history = messages.filter((m) => !m.error).slice(-10).map(({ role, text }) => ({ role, text }));
    setMessages((m) => [...m, { id: newId(), role: "user", text: message, created_at: now }]);
    setDraft("");
    setBusy(true);
    try {
      const { text, blocks, actions, sources, remaining: left } = await askChat({ message, history });
      setMessages((m) => [...m, { id: newId(), role: "assistant", text, blocks, actions, sources, created_at: new Date().toISOString() }]);
      if (typeof left === "number") setRemaining(left);
    } catch (e) {
      setMessages((m) => [...m, { id: newId(), role: "assistant", text: chatError(e), error: true, created_at: new Date().toISOString() }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-black/30 sm:bg-black/10" onClick={onClose} />}
      <aside
        role="dialog"
        aria-label="Ask LoyalLoop"
        aria-hidden={!open}
        inert={!open}
        className={cn(
          "fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l bg-background shadow-2xl transition-transform duration-200 sm:w-[420px]",
          open ? "translate-x-0" : "pointer-events-none translate-x-full",
        )}
      >
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <div className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary"><Sparkles className="size-4" /></div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">Ask LoyalLoop</div>
            <div className="text-xs text-muted-foreground">Questions about your shop's customers</div>
          </div>
          {messages.length > 0 && (
            <Button variant="ghost" size="icon" title="New chat" aria-label="New chat" onClick={() => setMessages([])} disabled={busy}><RotateCcw /></Button>
          )}
          <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}><X /></Button>
        </header>

        {!aiEnabled ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <Bot className="size-10 text-muted-foreground" />
            <p className="font-semibold">AI is turned off for your shop</p>
            <p className="text-sm text-muted-foreground">Turn on AI features in Settings to ask questions about your customers.</p>
            <Button asChild variant="outline" onClick={onClose}><Link to="/app/settings"><Settings /> Open Settings</Link></Button>
          </div>
        ) : (
          <>
            <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto p-4">
              {messages.length === 0 ? (
                <Welcome onPick={send} />
              ) : (
                messages.map((m) => <Bubble key={m.id} m={m} onAction={onClose} />)
              )}
              {busy && <Typing />}
            </div>

            <div className="border-t p-3">
              {remaining !== null && remaining <= 20 && (
                <p className="mb-2 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  {remaining} AI questions left this month.
                </p>
              )}
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => { e.preventDefault(); send(draft); }}
              >
                <textarea
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value.slice(0, MAX_LEN))}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(draft); } }}
                  rows={1}
                  placeholder="Ask about your customers…"
                  aria-label="Your question"
                  className="max-h-32 min-h-9 flex-1 resize-none rounded-md border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
                <Button type="submit" size="icon" aria-label="Send" disabled={!draft.trim() || busy}><SendHorizontal /></Button>
              </form>
              <p className="mt-1.5 text-[11px] text-muted-foreground">Answers use only your shop's data. Check important numbers in Reports.</p>
            </div>
          </>
        )}
      </aside>
    </>
  );
}

function Welcome({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="flex flex-col items-center gap-4 pt-8 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary"><Sparkles className="size-6" /></div>
      <div>
        <p className="font-semibold">Hi! What would you like to know?</p>
        <p className="mt-1 text-sm text-muted-foreground">Ask about your sales report, visits, repeat customers, points or campaigns.</p>
      </div>
      <div className="flex w-full flex-col gap-2">
        {SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => onPick(s)}
            className="rounded-lg border bg-card px-3 py-2 text-left text-sm transition hover:border-primary/40 hover:bg-accent">
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function Bubble({ m, onAction }: { m: ChatMessage; onAction: () => void }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-foreground">{m.text}</div>
      </div>
    );
  }
  return (
    <div className="flex gap-2">
      <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Sparkles className="size-3.5" /></div>
      <div className="min-w-0 max-w-[85%] space-y-2">
        <div className={cn("whitespace-pre-wrap rounded-2xl rounded-tl-sm border bg-card px-3 py-2 text-sm", m.error && "border-destructive/40 text-destructive")}>{m.text}</div>
        {m.blocks?.map((b, i) => <Block key={i} b={b} />)}
        {!!m.actions?.length && (
          <div className="flex flex-wrap gap-2">
            {m.actions.map((a) => (
              <Button key={a.to + a.label} asChild size="sm" variant="outline" onClick={onAction}>
                <Link to={a.to}>{a.label} <ArrowRight /></Link>
              </Button>
            ))}
          </div>
        )}
        {!!m.sources?.length && <p className="text-[11px] text-muted-foreground">Based on: {m.sources.join(" · ")}</p>}
      </div>
    </div>
  );
}

function Block({ b }: { b: ChatBlock }) {
  if (b.type === "stat") {
    return (
      <div className="rounded-xl border bg-card p-3">
        <div className="text-xs text-muted-foreground">{b.label}</div>
        <div className="text-2xl font-bold">{b.value}</div>
        {b.hint && <div className="text-xs text-primary">{b.hint}</div>}
      </div>
    );
  }
  if (b.type === "table") {
    return (
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-xs">
          <thead className="bg-muted/50">
            <tr>{b.columns.map((c) => <th key={c} className="px-2.5 py-1.5 text-left font-semibold">{c}</th>)}</tr>
          </thead>
          <tbody>
            {b.rows.map((r, i) => (
              <tr key={i} className="border-t">{r.map((cell, j) => <td key={j} className="px-2.5 py-1.5">{cell}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <ul className="list-disc space-y-0.5 rounded-xl border bg-card py-2 pl-7 pr-3 text-sm">
      {b.items.map((it) => <li key={it}>{it}</li>)}
    </ul>
  );
}

function Typing() {
  return (
    <div className="flex items-center gap-2" aria-label="Thinking">
      <div className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-primary"><Sparkles className="size-3.5" /></div>
      <div className="flex gap-1 rounded-2xl border bg-card px-3 py-2.5">
        {[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60" style={{ animationDelay: `${i * 150}ms` }} />)}
      </div>
    </div>
  );
}
