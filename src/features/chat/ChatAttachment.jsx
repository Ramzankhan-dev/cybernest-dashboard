// Renders the file carried by a chat message: an image thumbnail, or a file
// card (type badge, name, size) that downloads on click. Files are fetched
// with the user's token and shown via blob URLs, so nothing is public.

import { useEffect, useState } from "react";
import { useChat } from "./ChatContext";
import { IconDownload } from "./chatIcons";
import {
  downloadAttachment, fetchAttachmentBlob, fileBadge, formatFileSize,
  isAudioFile, isImageFile, isVideoFile,
} from "./chatAttachments";

function ImageAttachment({ attachment, token }) {
  const [src, setSrc] = useState(attachment.local_url || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (attachment.local_url) { setSrc(attachment.local_url); return undefined; }
    let url = null;
    let cancelled = false;
    fetchAttachmentBlob(token, attachment.id)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [attachment.id, attachment.local_url, token]);

  if (failed) return <FileCard attachment={attachment} token={token} />;
  if (!src) return <div className="chat-attach-image loading" aria-label="Loading image" />;

  return (
    <button
      type="button"
      className="chat-attach-image"
      title="Open image"
      onClick={() => window.open(src, "_blank", "noopener,noreferrer")}
    >
      <img src={src} alt={attachment.file_name} />
    </button>
  );
}

// Audio / video are fetched only when the person taps play, so a chat full of
// clips does not download everything up front.
function MediaAttachment({ attachment, token, kind }) {
  const [src, setSrc] = useState(attachment.local_url || null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => () => {
    if (src && !attachment.local_url) URL.revokeObjectURL(src);
  }, [src, attachment.local_url]);

  async function load() {
    if (loading || !attachment.id) return;
    setLoading(true);
    try {
      const blob = await fetchAttachmentBlob(token, attachment.id);
      setSrc(URL.createObjectURL(blob));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  if (failed) return <FileCard attachment={attachment} token={token} />;

  if (!src) {
    const badge = fileBadge(attachment.file_name);
    return (
      <button type="button" className="chat-attach-file" onClick={load} disabled={loading || !attachment.id}>
        <span className={`chat-attach-badge ${badge.tone}`}>{kind === "video" ? "▶" : "♪"}</span>
        <span className="chat-attach-info">
          <span className="chat-attach-name">{attachment.file_name}</span>
          <span className="chat-attach-size">
            {loading ? "Loading…" : `${formatFileSize(attachment.size_bytes)} · Tap to play`}
          </span>
        </span>
      </button>
    );
  }

  return kind === "video"
    ? <video className="chat-attach-video" src={src} controls autoPlay playsInline preload="metadata" />
    : <audio className="chat-attach-audio" src={src} controls autoPlay preload="metadata" />;
}

function FileCard({ attachment, token }) {
  const [busy, setBusy] = useState(false);
  const badge = fileBadge(attachment.file_name);
  const canDownload = !!attachment.id && !attachment.local_url;

  async function handleClick() {
    if (!canDownload || busy) return;
    setBusy(true);
    try {
      await downloadAttachment(token, attachment);
    } catch {
      // Silent: the card stays clickable for another try.
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className="chat-attach-file"
      onClick={handleClick}
      disabled={!canDownload}
      title={canDownload ? "Download" : "Uploading…"}
    >
      <span className={`chat-attach-badge ${badge.tone}`}>{badge.label}</span>
      <span className="chat-attach-info">
        <span className="chat-attach-name">{attachment.file_name}</span>
        <span className="chat-attach-size">{formatFileSize(attachment.size_bytes)}</span>
      </span>
      {canDownload && <IconDownload size={16} className="chat-attach-dl" />}
    </button>
  );
}

export default function ChatAttachment({ attachment }) {
  const { token } = useChat();
  if (!attachment) return null;
  if (isImageFile(attachment.file_name)) return <ImageAttachment attachment={attachment} token={token} />;
  if (isVideoFile(attachment.file_name)) return <MediaAttachment attachment={attachment} token={token} kind="video" />;
  if (isAudioFile(attachment.file_name)) return <MediaAttachment attachment={attachment} token={token} kind="audio" />;
  return <FileCard attachment={attachment} token={token} />;
}
