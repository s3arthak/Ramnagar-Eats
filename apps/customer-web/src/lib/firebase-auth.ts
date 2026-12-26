/** Normalize a phone number to E.164 for Firebase Phone Auth. */
export function normalizePhoneInput(input: string, countryCode = "91"): string {
  const cleaned = input.trim().replace(/[\s\-().]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) return cleaned;
  if (/^\d{10}$/.test(cleaned)) return `+${countryCode}${cleaned}`;
  if (new RegExp(`^${countryCode}\\d{8,13}$`).test(cleaned)) return `+${cleaned}`;
  throw new Error("Enter a valid 10-digit mobile number.");
}

/** Show the user's local digits, without the country code, in the input. */
export function localPhoneDigits(input: string, countryCode = "91"): string {
  const digits = input.replace(/\D/g, "");
  const prefix = countryCode;
  if (digits.startsWith(prefix) && digits.length > 10) return digits.slice(prefix.length).slice(-10);
  return digits.slice(-10);
}

/** Map Firebase Phone Auth error codes to short, safe messages. */
export function describeFirebaseError(error: unknown): string {
  const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
  switch (code) {
    case "auth/invalid-phone-number":
    case "auth/missing-phone-number":
      return "Enter a valid mobile number.";
    case "auth/invalid-verification-code":
      return "That code is not correct. Check it and try again.";
    case "auth/code-expired":
      return "That code has expired. Request a new code.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a little, then try again.";
    case "auth/quota-exceeded":
      return "SMS limit reached for now. Try again later.";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    case "auth/captcha-check-failed":
      return "Could not complete the security check. Reload and try again.";
    case "auth/unauthorized-domain":
      return "This website is not allowed for phone sign-in yet.";
    case "auth/operation-not-allowed":
      return "Phone sign-in is not enabled yet.";
    case "auth/user-disabled":
      return "This account is disabled.";
    case "auth/credential-already-in-use":
      return "This phone number is already linked to another account.";
    case "auth/user-cancelled":
    case "auth/popup-closed-by-user":
      return "Verification was cancelled.";
    default:
      if (error instanceof Error && error.message) return error.message;
      return "Could not sign in. Please try again.";
  }
}
