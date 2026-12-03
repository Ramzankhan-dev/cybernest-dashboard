// One password rule for every account (Organization Admin, Department Manager,
// Employee, reset and change password): at least 8 characters with an
// uppercase letter, a lowercase letter, a number and a symbol.
// Returns a user-friendly message, or "" when the password is fine.
// (Keep in sync with the backend utils/passwordRules.js.)

export const PASSWORD_HINT = "Minimum 8 characters, with uppercase, lowercase, number and symbol";

export function passwordRuleError(password) {
  if (!password || password.length < 8) return "Password must be at least 8 characters";
  if (password.length > 128) return "Password must be at most 128 characters";
  if (!/[a-z]/.test(password)) return "Password must include at least one lowercase letter (a-z)";
  if (!/[A-Z]/.test(password)) return "Password must include at least one uppercase letter (A-Z)";
  if (!/\d/.test(password)) return "Password must include at least one number (0-9)";
  if (!/[^A-Za-z0-9]/.test(password)) return "Password must include at least one symbol (e.g. @ # $ !)";
  return "";
}
