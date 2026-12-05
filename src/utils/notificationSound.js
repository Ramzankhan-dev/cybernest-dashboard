// Priority-based notification sounds, synthesised with the Web Audio API.
//
// No audio assets and no new dependencies — short tones are generated on
// the fly. Browsers block audio until the user has interacted with the
// page, so the AudioContext has to be created / resumed from a user
// gesture (see AdminAlertsContext, which listens for the first click/key).
//
// Priority behaviour (feature spec §5):
//   Critical -> strong, urgent two-tone alert
//   High     -> standard two-note chime
//   Medium   -> subtle single blip
//   Low      -> silent
//
// IMPORTANT: AudioContext.resume() is asynchronous. The old version checked
// `state === "running"` right after calling resume(), which is always still
// "suspended" at that point — so a sound that arrived while the context was
// suspended was silently dropped. playAlertSound() is now async and waits for
// the context to actually be running before it schedules any tone.

let ctx = null;
let lastPlayedAt = 0;
let playing = false;
const MIN_GAP_MS = 900;
const RESUME_WAIT_MS = 400;
const stateListeners = new Set();

function getCtx() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    ctx.onstatechange = () => {
      stateListeners.forEach((fn) => {
        try { fn(ctx.state); } catch { /* ignore listener errors */ }
      });
    };
  } catch {
    ctx = null;
  }
  return ctx;
}

// Subscribe to AudioContext state changes (running / suspended / interrupted).
export function onAudioStateChange(fn) {
  stateListeners.add(fn);
  return () => stateListeners.delete(fn);
}

export function isAudioReady() {
  return !!ctx && ctx.state === "running";
}

// Plays one silent sample — the classic "unlock" trick for browsers that
// only fully open the audio output after a real sound has been started.
function primeSilently(audio) {
  try {
    const src = audio.createBufferSource();
    src.buffer = audio.createBuffer(1, 1, 22050);
    src.connect(audio.destination);
    src.start(0);
  } catch { /* ignore */ }
}

// Creates / resumes the context and resolves true only once it is running.
// resume() is invoked synchronously, so when this is called straight from a
// click / keypress handler it still counts as part of the user gesture.
export async function ensureAudio() {
  const audio = getCtx();
  if (!audio) return false;
  if (audio.state === "running") return true;
  try {
    // When the browser still blocks audio, resume() stays pending — so we
    // race it against a short timeout instead of hanging forever.
    await Promise.race([
      audio.resume(),
      new Promise((resolve) => window.setTimeout(resolve, RESUME_WAIT_MS)),
    ]);
  } catch { /* ignore */ }
  if (audio.state === "running") primeSilently(audio);
  return audio.state === "running";
}

// Sync, fire-and-forget variant kept for existing call sites.
export function initAudio() {
  ensureAudio();
  return isAudioReady();
}

function tone(audio, { freq, start, duration, type = "sine", peak = 0.16 }) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  // Ramp in/out so the note never clicks.
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

// Resolves true only when a sound was actually scheduled on a running context.
export async function playAlertSound(priority) {
  if (priority !== "Critical" && priority !== "High" && priority !== "Medium") {
    return false; // Low / informational — silent by design
  }
  const ready = await ensureAudio();
  if (!ready) return false;
  const audio = getCtx();

  const now = (typeof performance !== "undefined" ? performance.now() : Date.now());
  if (playing || now - lastPlayedAt < MIN_GAP_MS) return false;

  const t = audio.currentTime;
  try {
    if (priority === "Critical") {
      tone(audio, { freq: 880, start: t, duration: 0.16, type: "square", peak: 0.16 });
      tone(audio, { freq: 620, start: t + 0.19, duration: 0.16, type: "square", peak: 0.16 });
      tone(audio, { freq: 880, start: t + 0.38, duration: 0.2, type: "square", peak: 0.16 });
    } else if (priority === "High") {
      tone(audio, { freq: 660, start: t, duration: 0.15, type: "sine", peak: 0.14 });
      tone(audio, { freq: 990, start: t + 0.17, duration: 0.22, type: "sine", peak: 0.14 });
    } else {
      tone(audio, { freq: 540, start: t, duration: 0.15, type: "sine", peak: 0.09 });
    }
    lastPlayedAt = now;
    playing = true;
    window.setTimeout(() => { playing = false; }, 800);
    return true;
  } catch {
    return false;
  }
}

// Browser desktop notification. Returns true only if it was actually shown.
export function showDesktopNotification(title, body, onClick) {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (window.Notification.permission !== "granted") return false;
  try {
    const n = new window.Notification(title, { body: body || "", tag: `${title}-${Date.now()}` });
    n.onclick = () => {
      try { window.focus(); } catch { /* ignore */ }
      if (typeof onClick === "function") onClick();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
