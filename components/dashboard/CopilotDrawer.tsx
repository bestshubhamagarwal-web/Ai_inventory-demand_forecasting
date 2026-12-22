"use client";

import { useEffect, useRef, useState } from "react";
import { Check, MessageSquare, RotateCw, Send, Sparkles, X } from "lucide-react";
import { useForecast } from "@/context/ForecastProvider";
import { portfolioDigest } from "@/lib/ai/payload";
import { answerLocally, type CopilotTurn } from "@/lib/explain/intents";

const EXAMPLE_PROMPTS = [
  "What happens if supplier lead time increases by 2 days?",
  "Which snacks are most at risk next week?",
  "Which beverages are at risk?",
];

export function CopilotDrawer() {
  const {
    copilotOpen,
    setCopilotOpen,
    rows,
    events,
    settings,
    approvals,
    asOf,
    portfolio,
    selectedSkuId,
    aiEnabled,
    applyLeadTimeDelta,
  } = useForecast();

  // Session-only transcript (deliberately not persisted to localStorage)
  const [turns, setTurns] = useState<CopilotTurn[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [failedQuestion, setFailedQuestion] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!copilotOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCopilotOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [copilotOpen, setCopilotOpen]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, streaming]);

  if (!copilotOpen) return null;

  const askQuestion = async (rawQuestion: string, isRetry = false) => {
    const question = rawQuestion.trim();
    if (!question || !portfolio || streaming) return;

    setFailedQuestion(null);
    if (!isRetry) {
      setInput("");
      setTurns((prev) => [...prev, { role: "user", text: question }]);
    }

    // 1. Deterministic engine path (always available, even with no API key)
    const local = answerLocally(question, {
      rows,
      events,
      settings,
      approvals,
      asOf,
      skus: portfolio.skus,
      activeSkuId: selectedSkuId,
    });

    if (local) {
      setTurns((prev) => [
        ...prev,
        {
          role: "assistant",
          text: local.text,
          source: "engine",
          action: local.action,
        },
      ]);
      return;
    }

    // 2. Model path via /api/chat (when API key is configured)
    if (aiEnabled === false) {
      setTurns((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Free-form questions require an AI provider key (OPENAI_API_KEY or ANTHROPIC_API_KEY). Without a key, try engine-backed prompts like lead-time what-ifs, category risk lists, or asking about a specific SKU.",
          source: "engine",
        },
      ]);
      return;
    }

    setStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;
    let appendedAssistant = false;
    let receivedChars = 0;

    try {
      const priorTurns =
        isRetry && turns.length > 0 && turns[turns.length - 1].role === "user"
          ? turns.slice(0, -1)
          : turns;
      const historySnapshot = priorTurns.slice(-6).map((t) => ({ role: t.role, text: t.text }));
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          history: historySnapshot,
          digest: portfolioDigest(portfolio.kpis, portfolio.skus, events),
        }),
        signal: controller.signal,
      });

      if (response.status === 503) {
        setTurns((prev) => [
          ...prev,
          {
            role: "assistant",
            text: "This question needs the Copilot AI connection, which is not configured on this server. You can still run deterministic engine prompts below.",
            source: "engine",
          },
        ]);
        return;
      }

      if (!response.ok || !response.body) {
        setFailedQuestion(question);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      appendedAssistant = true;
      setTurns((prev) => [...prev, { role: "assistant", text: "", source: "model" }]);

      const appendChunk = (chunk: string) => {
        if (!chunk) return;
        receivedChars += chunk.length;
        setTurns((prev) => {
          if (prev.length === 0) return prev;
          const copy = [...prev];
          const last = copy[copy.length - 1];
          copy[copy.length - 1] = {
            ...last,
            text: last.text + chunk,
          };
          return copy;
        });
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        appendChunk(decoder.decode(value, { stream: true }));
      }
      appendChunk(decoder.decode());

      if (receivedChars === 0) {
        setTurns((prev) =>
          prev.length > 0 && prev[prev.length - 1].role === "assistant" && !prev[prev.length - 1].text
            ? prev.slice(0, -1)
            : prev,
        );
        setFailedQuestion(question);
      }
    } catch {
      if (controller.signal.aborted) return;
      if (appendedAssistant && receivedChars === 0) {
        setTurns((prev) =>
          prev.length > 0 && prev[prev.length - 1].role === "assistant" && !prev[prev.length - 1].text
            ? prev.slice(0, -1)
            : prev,
        );
      }
      setFailedQuestion(question);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setStreaming(false);
    }
  };

  const handleApplyAction = (turnIndex: number, extraDays: number, skuId?: string) => {
    applyLeadTimeDelta(extraDays, skuId);
    setTurns((prev) =>
      prev.map((turn, idx) => (idx === turnIndex ? { ...turn, applied: true } : turn)),
    );
  };

  return (
    <aside
      role="dialog"
      aria-label="Ask the Copilot"
      className="fixed bottom-4 right-4 top-16 z-30 flex w-[calc(100vw-2rem)] max-w-md flex-col rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-card)] shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--action-primary)] text-[var(--action-primary-fg)]">
            <MessageSquare className="h-3.5 w-3.5" />
          </div>
          <div>
            <h2 className="text-xs font-semibold text-[var(--ink-primary)]">Ask the Copilot</h2>
            <p className="text-[11px] text-[var(--ink-muted)]">
              {aiEnabled ? "Engine what-ifs + AI chat connected" : "Deterministic engine mode (no API key)"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCopilotOpen(false)}
          aria-label="Close Copilot drawer"
          className="rounded-lg p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {turns.length === 0 ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3.5 text-xs text-[var(--ink-secondary)]">
              <div className="flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Try a deterministic scenario or triage prompt</span>
              </div>
              <p className="mt-1 leading-relaxed">
                What-if questions re-run the live forecast engine without changing your plan unless you apply them.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={!portfolio || streaming}
                  onClick={() => void askQuestion(prompt)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2 text-left text-xs text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-canvas)] disabled:opacity-50 cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((turn, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${turn.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  turn.role === "user"
                    ? "bg-[var(--action-primary)] text-[var(--action-primary-fg)]"
                    : "border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-primary)]"
                }`}
              >
                <p className="whitespace-pre-wrap">{turn.text || (streaming ? "Thinking…" : "")}</p>
                {turn.action && (
                  <div className="mt-2.5 pt-2 border-t border-[var(--border-subtle)]">
                    <button
                      type="button"
                      disabled={turn.applied}
                      onClick={() => handleApplyAction(idx, turn.action!.extraDays, turn.action!.skuId)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] disabled:opacity-60 cursor-pointer"
                    >
                      {turn.applied ? (
                        <>
                          <Check className="h-3 w-3" />
                          Applied to live plan
                        </>
                      ) : (
                        turn.action.label
                      )}
                    </button>
                  </div>
                )}
              </div>
              {turn.role === "assistant" && turn.source && (
                <span className="mt-1 px-1 text-[10px] text-[var(--ink-muted)]">
                  {turn.source === "engine" ? "Computed by forecast engine" : "AI Copilot"}
                </span>
              )}
            </div>
          ))
        )}

        {failedQuestion && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
            <span>Could not reach Copilot service.</span>
            <button
              type="button"
              onClick={() => void askQuestion(failedQuestion, true)}
              className="inline-flex items-center gap-1 font-medium text-[var(--ink-primary)] hover:underline cursor-pointer"
            >
              <RotateCw className="h-3 w-3" />
              Retry
            </button>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Quick prompt strip when transcript exists */}
      {turns.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto border-t border-[var(--border-subtle)] px-3 py-2">
          {EXAMPLE_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={!portfolio || streaming}
              onClick={() => void askQuestion(prompt)}
              className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1 text-[11px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askQuestion(input);
        }}
        className="flex items-center gap-2 border-t border-[var(--border-subtle)] p-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={!portfolio || streaming}
          placeholder={
            portfolio
              ? "Ask about lead times, category risks, or a SKU..."
              : "Load data first to ask the Copilot"
          }
          aria-label="Ask the Copilot"
          className="flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--ink-primary)] focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!portfolio || streaming || !input.trim()}
          aria-label="Send question"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--action-primary)] text-[var(--action-primary-fg)] transition-colors hover:bg-[var(--action-primary-hover)] disabled:opacity-45 cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </aside>
  );
}
