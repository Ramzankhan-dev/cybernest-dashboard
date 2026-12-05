// Round profile picture with an initials fallback.
// Used by the header, sidebar and profile page. (The chat uses its own
// .chat-avatar box, but shares the same `src` data.)

export function Avatar({ src, initials, className = "avatar", size }) {
  const style = size ? { width: size, height: size, fontSize: Math.max(11, Math.round(size / 2.6)) } : undefined;
  return (
    <span className={className} style={style} aria-hidden="true">
      {src ? <img className="avatar-img" src={src} alt="" draggable={false} /> : initials}
    </span>
  );
}
