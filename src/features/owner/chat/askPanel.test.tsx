import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import type { Session } from "@/api/types";
import { AskPanel } from "./AskPanel";

// POST /ai/chat is answered by the in-memory API (src/mocks/services/chat.ts).
function renderPanel(aiEnabled = true, onClose = vi.fn()) {
  render(<MemoryRouter><AskPanel open aiEnabled={aiEnabled} onClose={onClose} /></MemoryRouter>);
  return { onClose };
}

beforeEach(async () => {
  setAccessToken(null);
  sessionStorage.clear();
  await api.post("/dev/reset");
  const s = await api.post<Session>("/auth/login", { email: "owner@demo.in", password: "demo1234" });
  setAccessToken(s.access_token);
});

describe("AskPanel", () => {
  it("sends a picked suggestion to /ai/chat and shows the answer, table and button", async () => {
    const post = vi.spyOn(api, "post");
    renderPanel();
    fireEvent.click(screen.getByText("Show my sales report for this month"));
    expect(await screen.findByText(/Revenue on bills in the last 30 days/)).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/ai/chat", { message: "Show my sales report for this month", history: [] });
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open dashboard/ })).toHaveAttribute("href", "/app");
    expect(screen.getByText(/Based on: Bills, wallet/)).toBeInTheDocument();
  });

  it("sends a typed question with Enter, clears the box and keeps the history", async () => {
    const post = vi.spyOn(api, "post");
    renderPanel();
    const box = screen.getByLabelText("Your question");
    fireEvent.change(box, { target: { value: "how many repeat customers" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(box).toHaveValue("");
    expect(await screen.findByText("Repeat rate · last 30 days")).toBeInTheDocument();

    fireEvent.change(box, { target: { value: "who are my top customers" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(await screen.findByText("Asha ••1234")).toBeInTheDocument();
    expect(post).toHaveBeenLastCalledWith("/ai/chat", {
      message: "who are my top customers",
      history: [{ role: "user", text: "how many repeat customers" }, { role: "assistant", text: expect.stringContaining("came back") }],
    });
  });

  it("shows the server's 'AI is off' error inside the chat", async () => {
    await api.patch("/shop", { ai_enabled: false });
    renderPanel(true); // the shop was switched off after the page loaded
    fireEvent.click(screen.getByText("Who are my top customers?"));
    expect(await screen.findByText(/AI is switched off for your shop/)).toBeInTheDocument();
  });

  it("shows the server's message when the AI is unavailable", async () => {
    renderPanel();
    const box = screen.getByLabelText("Your question");
    fireEvent.change(box, { target: { value: "simulate ai down" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(await screen.findByText("The AI is busy right now. Please try again in a minute.")).toBeInTheDocument();
  });

  it("does not send an empty question", () => {
    renderPanel();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("asks the owner to turn AI on when it is off", () => {
    renderPanel(false);
    expect(screen.getByText("AI is turned off for your shop")).toBeInTheDocument();
    expect(screen.queryByLabelText("Your question")).not.toBeInTheDocument();
  });

  it("closes on Escape", () => {
    const { onClose } = renderPanel();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("marks <body> while open so the Dev inbox dock hides and can't cover Send", () => {
    const { rerender } = render(<MemoryRouter><AskPanel open aiEnabled onClose={vi.fn()} /></MemoryRouter>);
    expect(document.body).toHaveAttribute("data-ask-open");
    rerender(<MemoryRouter><AskPanel open={false} aiEnabled onClose={vi.fn()} /></MemoryRouter>);
    expect(document.body).not.toHaveAttribute("data-ask-open");
  });
});
