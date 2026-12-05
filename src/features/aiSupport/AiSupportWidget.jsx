// Floating AI Support Assistant — launcher button + chat panel.
//
// Rendered once from MainLayout so it stays available on every dashboard
// page. It renders only what the backend authorized for the caller's role.

import { useEffect, useRef, useState } from "react";
import { useAiSupport } from "./AiSupportContext";
import {
  BrandMark, IconSparkles, IconSend, IconX, IconTrash, IconRefresh,
} from "../../components/icons";

function formatTime(value) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

const MAX_QUESTION_LENGTH = 1000;

export default function AiSupportWidget({ token }) {
  const ai = useAiSupport();
  const [draft, setDraft] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const textareaRef = useRef(null);

  // Focus the input whenever the panel opens and reset transient notices.
  useEffect(() => {
    if (ai.open) {
      setConfirmClear(false);
      setTimeout(() => textareaRef.current && textareaRef.current.focus(), 60);
    }
  }, [ai.open]);

  if (!ai.enabled) return null;

  const trimmed = draft.trim();
  const canSend = !!trimmed && trimmed.length <= MAX_QUESTION_LENGTH && !ai.sending;

  function handleSend() {
    if (!canSend) return;
    ai.ask(trimmed);
    setDraft("");
  }

  function handleKeyDown(e) {
    // Enter sends; Shift+Enter inserts a newline (multiline input).
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <>
      <button
        type="button"
        className={`ai-launcher ${ai.open ? "open" : ""}`}
        onClick={ai.togglePanel}
        aria-label={ai.open ? "Close AI assistant" : "Open AI assistant"}
        title="CyberNest AI Assistant"
      >
        <IconSparkles size={22} />
      </button>

      {ai.open && (
        <section className="ai-panel" role="dialog" aria-label="CyberNest AI Assistant">
          <header className="ai-header">
            <span className="ai-header-icon"><BrandMark size={30} className="ai-brand-mark" /></span>
            <div className="ai-header-title">
              <span className="ai-title">CyberNest AI Assistant</span>
              <span className="ai-subtitle">
                <span className={`ai-dot ${ai.aiAvailable ? "on" : "off"}`} />
                {ai.aiAvailable ? "AI configured" : "Knowledge base mode"}
                {ai.roleLabel ? ` · ${ai.roleLabel}` : ""}
              </span>
            </div>
            <div className="ai-header-actions">
              <button
                type="button"
                className="ai-icon-btn"
                onClick={() => setConfirmClear(true)}
                title="Clear conversation"
                aria-label="Clear conversation"
                disabled={ai.sending || ai.messages.length === 0}
              >
                <IconTrash size={16} />
              </button>
              <button
                type="button"
                className="ai-icon-btn"
                onClick={ai.closePanel}
                title="Close"
                aria-label="Close"
              >
                <IconX size={16} />
              </button>
            </div>
          </header>

          <>
              <div className="ai-body">
                {ai.booting && ai.messages.length === 0 ? (
                  <div className="ai-loading-inline">Loading assistant…</div>
                ) : ai.messages.length === 0 ? (
                  <div className="ai-welcome">
                    <p className="ai-welcome-lead">
                      Hi! I'm the CyberNest assistant. I can explain how to use the platform —
                      enrollment, policies, applications, kiosk mode, device status and more.
                    </p>
                    <p className="ai-welcome-hint">Try one of these:</p>
                    <div className="ai-suggestions">
                      {ai.suggestions.map((q) => (
                        <button
                          key={q}
                          type="button"
                          className="ai-suggestion"
                          onClick={() => ai.ask(q)}
                          disabled={ai.sending}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <ul className="ai-messages">
                    {ai.messages.map((m) => (
                      <li key={m.id} className={`ai-msg ${m.role}${m.failed ? " failed" : ""}`}>
                        <div className="ai-bubble">
                          <div className="ai-bubble-text">{m.text}</div>
                          {m.notice && <div className="ai-notice">{m.notice}</div>}
                          <div className="ai-bubble-meta">
                            {m.source && m.role === "assistant" && (
                              <span className={`ai-source ${m.source}`}>
                                {m.source === "ai" ? "AI" : "Verified FAQ"}
                              </span>
                            )}
                            <span className="ai-time">{formatTime(m.created_at)}</span>
                          </div>
                        </div>
                      </li>
                    ))}
                    {ai.sending && (
                      <li className="ai-msg assistant">
                        <div className="ai-bubble ai-typing" aria-label="Assistant is typing">
                          <span /><span /><span />
                        </div>
                      </li>
                    )}
                  </ul>
                )}
                <div ref={ai.messagesEndRef} />
              </div>

              {ai.error && (
                <div className="ai-error">
                  <span>{ai.error}</span>
                  {ai.lastFailed && (
                    <button type="button" className="ai-error-retry" onClick={ai.retry}>
                      <IconRefresh size={14} /> Retry
                    </button>
                  )}
                </div>
              )}

                <div className="ai-input-row">
                  <textarea
                    ref={textareaRef}
                    className="ai-input"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleKeyDown}
                    rows={1}
                    maxLength={MAX_QUESTION_LENGTH}
                    placeholder="Ask about CyberNest (e.g. How do I enroll a device?)"
                    disabled={ai.sending}
                  />
                  <button
                    type="button"
                    className="ai-send"
                    onClick={handleSend}
                    disabled={!canSend}
                    aria-label="Send"
                    title="Send (Enter)"
                  >
                    <IconSend size={18} />
                  </button>
                </div>

              <div className="ai-footer">
                <span className={`ai-footer-note ${ai.aiAvailable ? "on" : "off"}`}>
                  {ai.aiAvailable ? "AI answers grounded in CyberNest docs" : "Answers from the verified FAQ knowledge base"}
                </span>
              </div>
          </>

          {confirmClear && (
            <div className="ai-confirm">
              <p>Clear this conversation? This cannot be undone.</p>
              <div className="ai-confirm-actions">
                <button type="button" className="ghost" onClick={() => setConfirmClear(false)}>Cancel</button>
                <button
                  type="button"
                  onClick={() => { setConfirmClear(false); ai.clearConversation(); }}
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
