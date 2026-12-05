// Admin profile: profile picture, change password, appearance, alert preferences.

import { useRef, useState } from "react";
import { ThemeSegmented } from "../../components/common/ThemeToggle";
import { NotificationPreferences } from "../notifications/NotificationPreferences";
import { Avatar } from "../../components/common/Avatar";
import { getUserInitials } from "../../utils/formatters";
import { changePassword, removeAvatar, updateAvatar } from "./profileService";

const AVATAR_SIZE = 256;          // px, square
const AVATAR_MAX_BYTES = 60000;   // keeps the upload well under the server limit

// Centre-crops the picked photo to a square and compresses it to a small JPEG.
function fileToAvatarDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png|webp|gif|bmp)$/i.test(file.type)) {
      reject(new Error("Please choose a JPG, PNG or WebP image."));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = AVATAR_SIZE;
      canvas.height = AVATAR_SIZE;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff"; // JPEG has no transparency
      ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
      let quality = 0.88;
      let dataUrl = canvas.toDataURL("image/jpeg", quality);
      while (dataUrl.length * 0.75 > AVATAR_MAX_BYTES && quality > 0.4) {
        quality -= 0.08;
        dataUrl = canvas.toDataURL("image/jpeg", quality);
      }
      if (dataUrl.length * 0.75 > AVATAR_MAX_BYTES) reject(new Error("This image is too detailed to compress. Try a different photo."));
      else resolve(dataUrl);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read this image.")); };
    img.src = url;
  });
}

export function ProfileView({ token, user, onUserUpdate }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState("");
  const [pwError, setPwError] = useState("");

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState("");
  const [avatarError, setAvatarError] = useState("");
  const fileInputRef = useRef(null);

  async function handleAvatarPick(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = ""; // allow picking the same file again
    if (!file) return;
    setAvatarBusy(true);
    setAvatarMessage("");
    setAvatarError("");
    try {
      const dataUrl = await fileToAvatarDataUrl(file);
      const data = await updateAvatar(token, dataUrl);
      if (onUserUpdate) onUserUpdate({ avatar_url: data.avatar_url });
      setAvatarMessage("Profile picture updated.");
    } catch (err) {
      setAvatarError(err.message);
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleAvatarRemove() {
    setAvatarBusy(true);
    setAvatarMessage("");
    setAvatarError("");
    try {
      await removeAvatar(token);
      if (onUserUpdate) onUserUpdate({ avatar_url: null });
      setAvatarMessage("Profile picture removed.");
    } catch (err) {
      setAvatarError(err.message);
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPwSaving(true);
    setPwMessage("");
    setPwError("");
    try {
      await changePassword(token, currentPassword, newPassword);
      setPwMessage("Password updated successfully.");
      setCurrentPassword("");
      setNewPassword("");
    } catch (err) {
      setPwError(err.message);
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <section>
      <div className="dash-header-row">
        <h2 style={{ border: "none", margin: 0 }}>Admin profile</h2>
      </div>
      <p style={{ marginBottom: "1.2rem", fontSize: "0.9rem" }}>
        <strong>{user.name}</strong> — <span className="mono">{user.email}</span>
      </p>

      <div className="policy-panel" style={{ marginBottom: "1.5rem" }}>
        <div className="profile-photo-row">
          <Avatar src={user.avatar_url} initials={getUserInitials(user)} className="avatar profile-photo" size={84} />
          <div className="profile-photo-text">
            <h3 style={{ fontSize: "0.95rem", margin: 0 }}>Profile picture</h3>
            <p>Shown in the header, sidebar and Live Chat. JPG, PNG or WebP — it is cropped to a square automatically.</p>
            <div className="profile-photo-actions">
              <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={handleAvatarPick} />
              <button type="button" disabled={avatarBusy} onClick={() => fileInputRef.current && fileInputRef.current.click()}>
                {avatarBusy ? "Saving..." : user.avatar_url ? "Change photo" : "Upload photo"}
              </button>
              {user.avatar_url && (
                <button type="button" className="ghost-dark" disabled={avatarBusy} onClick={handleAvatarRemove}>Remove</button>
              )}
            </div>
            {avatarMessage && <p style={{ color: "var(--teal)", fontSize: "0.85rem", marginTop: "0.5rem" }}>{avatarMessage}</p>}
            {avatarError && <p className="error-text">{avatarError}</p>}
          </div>
        </div>
      </div>

      <div className="policy-panel" style={{ marginBottom: "1.5rem" }}>
        <div className="appearance-row">
          <div>
            <h3 style={{ fontSize: "0.95rem", margin: 0 }}>Appearance</h3>
            <p>Choose the dashboard theme. Your choice is saved on this browser.</p>
          </div>
          <ThemeSegmented />
        </div>
      </div>

      {(user.is_super_admin || user.role === "OrganizationAdmin") && (
        <div className="policy-panel" style={{ marginBottom: "1.5rem" }}>
          <NotificationPreferences />
        </div>
      )}

      <div className="policy-panel" style={{ marginBottom: "1.5rem" }}>
        <h3 style={{ fontSize: "0.95rem", marginBottom: "0.8rem" }}>Change password</h3>
        <form onSubmit={handleChangePassword} className="policy-form">
          <input
            type="password"
            placeholder="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <input
            type="password"
            placeholder="New password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <button type="submit" disabled={pwSaving || !currentPassword || !newPassword}>
            {pwSaving ? "Updating..." : "Update password"}
          </button>
        </form>
        {pwMessage && <p style={{ color: "var(--teal)", fontSize: "0.85rem", marginTop: "0.5rem" }}>{pwMessage}</p>}
        {pwError && <p className="error-text">{pwError}</p>}
      </div>
    </section>
  );
}
