// Attachment helpers for Live Chat: limits, client-side validation, and the
// upload / download calls. The server re-validates everything — these checks
// only exist to give instant feedback.

import { BASE_URL } from "../../services/apiClient";

export const MAX_FILE_BYTES = 25 * 1024 * 1024; // keep in sync with backend
export const MAX_FILES_PER_SEND = 5;

const IMAGE_EXT = ["jpg", "jpeg", "png", "gif", "webp", "bmp", "heic", "avif"];
const AUDIO_EXT = ["mp3", "wav", "ogg", "m4a", "aac", "opus"];
const VIDEO_EXT = ["mp4", "mov", "webm", "m4v", "3gp"];
const EXTENSIONS = [
  ...IMAGE_EXT, ...AUDIO_EXT, ...VIDEO_EXT,
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
  "txt", "csv", "zip",
];
export const ACCEPT_ATTR = EXTENSIONS.map((e) => `.${e}`).join(",");

export function extensionOf(name) {
  const m = /\.([^.]+)$/.exec(String(name || ""));
  return m ? m[1].toLowerCase() : "";
}

export function isImageFile(name) {
  // HEIC cannot be drawn by most browsers, so it is sent as a normal file card.
  return IMAGE_EXT.includes(extensionOf(name)) && extensionOf(name) !== "heic";
}
export function isAudioFile(name) {
  return AUDIO_EXT.includes(extensionOf(name));
}
export function isVideoFile(name) {
  return VIDEO_EXT.includes(extensionOf(name));
}

// Returns an error string, or "" when the file is acceptable.
export function validateFile(file) {
  if (!file) return "No file selected";
  if (!EXTENSIONS.includes(extensionOf(file.name))) {
    return `"${file.name}" is not a supported file type`;
  }
  if (file.size === 0) return `"${file.name}" is empty`;
  if (file.size > MAX_FILE_BYTES) return `"${file.name}" is larger than 25 MB`;
  return "";
}

export function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// Short label + colour class used for the file-type badge.
export function fileBadge(name) {
  const ext = extensionOf(name);
  if (AUDIO_EXT.includes(ext)) return { label: "AUD", tone: "audio" };
  if (VIDEO_EXT.includes(ext)) return { label: "VID", tone: "video" };
  if (IMAGE_EXT.includes(ext)) return { label: "IMG", tone: "image" };
  if (ext === "pdf") return { label: "PDF", tone: "pdf" };
  if (ext === "doc" || ext === "docx") return { label: "DOC", tone: "word" };
  if (ext === "xls" || ext === "xlsx" || ext === "csv") return { label: ext === "csv" ? "CSV" : "XLS", tone: "excel" };
  if (ext === "ppt" || ext === "pptx") return { label: "PPT", tone: "ppt" };
  if (ext === "zip") return { label: "ZIP", tone: "zip" };
  if (ext === "txt") return { label: "TXT", tone: "txt" };
  return { label: (ext || "FILE").slice(0, 4).toUpperCase(), tone: "txt" };
}

async function readError(res, fallback) {
  try {
    const data = await res.json();
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export async function uploadAttachment(token, conversationId, file, caption) {
  const form = new FormData();
  form.append("file", file);
  if (caption) form.append("body", caption);
  const res = await fetch(`${BASE_URL}/api/chat/conversations/${conversationId}/attachments`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` }, // no Content-Type: the browser sets the boundary
    body: form,
  });
  if (!res.ok) throw new Error(await readError(res, "Could not send the file"));
  const data = await res.json();
  return data.message;
}

export async function fetchAttachmentBlob(token, attachmentId, { download = false } = {}) {
  const res = await fetch(
    `${BASE_URL}/api/chat/attachments/${attachmentId}${download ? "?download=1" : ""}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error(await readError(res, "Could not load the file"));
  return res.blob();
}

export async function downloadAttachment(token, attachment) {
  const blob = await fetchAttachmentBlob(token, attachment.id, { download: true });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = attachment.file_name || "file";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
