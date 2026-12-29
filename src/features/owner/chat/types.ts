/**
 * Shapes for the "Ask LoyalLoop" owner chat.
 *
 * They match the backend's POST /api/v1/ai/chat (services/aiChat.service.js, AiChatResponseSchema).
 */

/** A small table, a single number, or a list inside an answer. */
export type ChatBlock =
  | { type: "stat"; label: string; value: string; hint?: string }
  | { type: "table"; columns: string[]; rows: string[][] }
  | { type: "list"; items: string[] };

/** A button under an answer that takes the owner to a page in the app. */
export interface ChatAction { label: string; to: string }

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  blocks?: ChatBlock[];
  actions?: ChatAction[];
  /** Where the numbers came from, e.g. "Customers · last 30 days". */
  sources?: string[];
  /** Set when the reply failed, so the panel can show it in red. */
  error?: boolean;
  created_at: string;
}

/** Body the frontend will send to POST /ai/chat. */
export interface ChatRequest {
  message: string;
  /** Earlier turns, newest last, so the model keeps context. */
  history: Pick<ChatMessage, "role" | "text">[];
}

/** What POST /ai/chat will return. */
export interface ChatReply {
  text: string;
  blocks?: ChatBlock[];
  actions?: ChatAction[];
  sources?: string[];
  /** Questions left this month under the AI cap. */
  remaining?: number;
  /** e.g. "gemini-flash-latest", or "ready-made" when answered without AI. */
  model?: string;
}
