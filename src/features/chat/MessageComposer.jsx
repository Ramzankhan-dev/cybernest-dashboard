// Message input for the open conversation.
//   Enter      -> send
//   Shift+Enter-> new line
// The paperclip button (or pasting an image) attaches up to 5 files; the text
// typed becomes the caption of the first file. The send button stays disabled
// for empty input with no files, and the component guards against double
// submits while one is in flight.

import { useEffect, useRef, useState } from "react";
import { IconSend } from "../../components/icons";
import { IconClose, IconPaperclip } from "./chatIcons";
import {
  ACCEPT_ATTR, MAX_FILES_PER_SEND, fileBadge, formatFileSize, isImageFile, validateFile,
} from "./chatAttachments";

const TYPING_IDLE_MS = 1800;

export default function MessageComposer({ disabled, onSend, onSendFile, onTyping }) {
  const [value, setValue] = useState("");
  const [files, setFiles] = useState([]); // [{ key, file, previewUrl }]
  const [fileError, setFileError] = useState("");
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const typingRef = useRef(false);
  const typingTimer = useRef(null);
  const filesRef = useRef([]);
  filesRef.current = files;

  const canSend = (value.trim().length > 0 || files.length > 0) && !disabled;

  useEffect(() => () => {
    clearTimeout(typingTimer.current);
    filesRef.current.forEach((f) => { if (f.previewUrl) URL.revokeObjectURL(f.previewUrl); });
  }, []);

  function autoGrow(el) {
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  function stopTyping() {
    clearTimeout(typingTimer.current);
    if (typingRef.current) {
      typingRef.current = false;
      if (onTyping) onTyping(false);
    }
  }

  function handleChange(e) {
    setValue(e.target.value);
    autoGrow(e.target);
    if (disabled) return;
    if (!typingRef.current) {
      typingRef.current = true;
      if (onTyping) onTyping(true);
    }
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(stopTyping, TYPING_IDLE_MS);
  }

  function addFiles(list) {
    const incoming = Array.from(list || []);
    if (incoming.length === 0) return;
    const accepted = [];
    let error = "";
    for (const file of incoming) {
      const problem = validateFile(file);
      if (problem) { error = problem; continue; }
      accepted.push({
        key: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: isImageFile(file.name) ? URL.createObjectURL(file) : null,
      });
    }
    setFiles((prev) => {
      const room = MAX_FILES_PER_SEND - prev.length;
      if (accepted.length > room) {
        error = `You can attach up to ${MAX_FILES_PER_SEND} files at once`;
        accepted.slice(Math.max(room, 0)).forEach((f) => { if (f.previewUrl) URL.revokeObjectURL(f.previewUrl); });
      }
      return [...prev, ...accepted.slice(0, Math.max(room, 0))];
    });
    setFileError(error);
  }

  function removeFile(key) {
    setFiles((prev) => {
      const target = prev.find((f) => f.key === key);
      if (target && target.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.key !== key);
    });
    setFileError("");
  }

  function handleFilePick(e) {
    addFiles(e.target.files);
    e.target.value = ""; // allow picking the same file again
  }

  // Pasting a screenshot / copied image attaches it.
  function handlePaste(e) {
    const pasted = Array.from((e.clipboardData && e.clipboardData.files) || []);
    if (pasted.length === 0) return;
    e.preventDefault();
    const named = pasted.map((f) => (
      f.name && f.name !== "image.png"
        ? f
        : new File([f], `pasted-${Date.now()}.${(f.type.split("/")[1] || "png").replace("jpeg", "jpg")}`, { type: f.type })
    ));
    addFiles(named);
  }

  // The message is cleared and handed off immediately (optimistic send), so
  // pressing Enter feels instant; failures are retried from the bubble.
  function submit() {
    const text = value.trim();
    if ((!text && files.length === 0) || disabled) return;
    stopTyping();

    const toSend = files;
    setValue("");
    setFiles([]);
    setFileError("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.focus();
    }

    if (toSend.length === 0) {
      onSend(text);
      return;
    }
    // Caption goes on the first file; extra files are sent as their own messages.
    // Preview URLs are handed over to the message bubble (revoked by the context).
    toSend.forEach((item, index) => {
      if (onSendFile) onSendFile(item.file, index === 0 ? text : "", item.previewUrl);
    });
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <div className="chat-composer-wrap">
      {(files.length > 0 || fileError) && (
        <div className="chat-attach-tray">
          {files.map((item) => {
            const badge = fileBadge(item.file.name);
            return (
              <div key={item.key} className="chat-attach-chip">
                {item.previewUrl
                  ? <img className="chat-attach-thumb" src={item.previewUrl} alt="" />
                  : <span className={`chat-attach-badge ${badge.tone}`}>{badge.label}</span>}
                <span className="chat-attach-info">
                  <span className="chat-attach-name">{item.file.name}</span>
                  <span className="chat-attach-size">{formatFileSize(item.file.size)}</span>
                </span>
                <button
                  type="button"
                  className="chat-attach-remove"
                  onClick={() => removeFile(item.key)}
                  aria-label={`Remove ${item.file.name}`}
                >
                  <IconClose size={14} />
                </button>
              </div>
            );
          })}
          {fileError && <p className="chat-attach-error" role="alert">{fileError}</p>}
        </div>
      )}

      <div className="chat-composer">
        <input
          ref={fileInputRef}
          type="file"
          className="chat-file-input"
          accept={ACCEPT_ATTR}
          multiple
          onChange={handleFilePick}
          tabIndex={-1}
          aria-hidden="true"
        />
        <button
          type="button"
          className="chat-attach-btn"
          disabled={disabled || files.length >= MAX_FILES_PER_SEND}
          onClick={() => fileInputRef.current && fileInputRef.current.click()}
          aria-label="Attach a file"
          title="Attach photo, video, audio or document"
        >
          <IconPaperclip size={18} />
        </button>
        <textarea
          ref={textareaRef}
          className="chat-input"
          rows={1}
          placeholder={files.length > 0 ? "Add a caption…" : "Type a message…"}
          value={value}
          disabled={disabled}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onBlur={stopTyping}
          aria-label="Message"
        />
        <button
          type="button"
          className="chat-send"
          disabled={!canSend}
          onClick={submit}
          aria-label="Send message"
          title="Send message"
        >
          <IconSend size={18} />
        </button>
      </div>
    </div>
  );
}
