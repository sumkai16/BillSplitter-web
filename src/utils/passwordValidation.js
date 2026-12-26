export const PASSWORD_RULES = [
  { label: "At least 8 characters", test: (password) => password.length >= 8 },
  { label: "At least one letter", test: (password) => /\p{L}/u.test(password) },
  { label: "At least one number", test: (password) => /[0-9]/.test(password) },
];

// The login server cannot store more than this.
const MAX_BYTES = 72;

export function getPasswordError(password) {
  if (!password) return "Password is required";
  if (PASSWORD_RULES.some((rule) => !rule.test(password)))
    return "Password is missing something from the list";
  if (new TextEncoder().encode(password).length > MAX_BYTES)
    return "Password is too long";
  return "";
}

export function getConfirmPasswordError(password, confirmPassword) {
  if (!confirmPassword) return "Please confirm your password";
  if (confirmPassword !== password) return "Passwords do not match";
  return "";
}
