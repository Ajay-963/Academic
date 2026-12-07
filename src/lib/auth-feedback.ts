export type AuthErrorCategory =
  | "network"
  | "rate_limit"
  | "session_expired"
  | "invalid_credentials"
  | "email_not_confirmed"
  | "duplicate_account"
  | "invalid_email"
  | "weak_password"
  | "same_password"
  | "signup_disabled"
  | "unknown";

export type AuthErrorLike = {
  name?: string;
  code?: string;
  status?: number;
  message?: string;
};

export type SignupUserLike = {
  identities?: unknown[] | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  last_sign_in_at?: string | null;
  confirmation_sent_at?: string | null;
};

export type SignupOutcome =
  | { kind: "authenticated" }
  | { kind: "confirmation_required"; message: string }
  | { kind: "error"; message: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const AMBIGUOUS_EXISTING_ACCOUNT_MESSAGE =
  "Unable to create a new account with these details. If this email is already registered, try logging in or resetting your password.";

export function validateAuthEmail(
  rawEmail: string
): { ok: true; email: string } | { ok: false; error: string } {
  const email = rawEmail.trim();

  if (!email) {
    return { ok: false, error: "Email address is required." };
  }

  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  return { ok: true, email };
}

export function extractAuthErrorInfo(err: unknown): AuthErrorLike {
  if (!err || typeof err !== "object") {
    return { message: typeof err === "string" ? err : undefined };
  }

  const record = err as Record<string, unknown>;
  return {
    name: typeof record.name === "string" ? record.name : undefined,
    code: typeof record.code === "string" ? record.code : undefined,
    status: typeof record.status === "number" ? record.status : undefined,
    message: typeof record.message === "string" ? record.message : undefined,
  };
}

export function isAuthNetworkError(info: AuthErrorLike): boolean {
  const name = (info.name ?? "").toLowerCase();
  const msg = (info.message ?? "").toLowerCase();
  const code = (info.code ?? "").toLowerCase();

  return (
    name.includes("retryablefetch") ||
    (name === "typeerror" && msg.includes("fetch")) ||
    code === "request_timeout" ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    info.status === 0 ||
    (typeof info.status === "number" && info.status >= 500 && info.status < 600)
  );
}

export function isAuthRateLimitError(info: AuthErrorLike): boolean {
  const code = (info.code ?? "").toLowerCase();
  const msg = (info.message ?? "").toLowerCase();

  return (
    info.status === 429 ||
    code === "over_request_rate_limit" ||
    code === "over_email_send_rate_limit" ||
    code === "over_sms_send_rate_limit" ||
    msg.includes("rate limit") ||
    msg.includes("too many requests") ||
    msg.includes("for security purposes, you can only request this after")
  );
}

export function isAuthSessionError(info: AuthErrorLike): boolean {
  const name = (info.name ?? "").toLowerCase();
  const code = (info.code ?? "").toLowerCase();
  const msg = (info.message ?? "").toLowerCase();

  return (
    name === "authsessionmissingerror" ||
    info.status === 401 ||
    code === "session_not_found" ||
    code === "session_expired" ||
    code === "refresh_token_not_found" ||
    code === "refresh_token_already_used" ||
    code === "bad_jwt" ||
    msg.includes("auth session missing") ||
    msg.includes("session not found") ||
    msg.includes("session expired") ||
    msg.includes("jwt expired") ||
    msg.includes("invalid jwt")
  );
}

export function classifySignupError(err: unknown): string {
  const info = extractAuthErrorInfo(err);
  const code = (info.code ?? "").toLowerCase();
  const msg = (info.message ?? "").trim();
  const msgLower = msg.toLowerCase();

  if (isAuthNetworkError(info)) {
    return "Network error while creating your account. Please check your internet connection and try again.";
  }

  if (isAuthRateLimitError(info)) {
    return "Too many signup attempts or emails requested right now. Please wait a few minutes and try again.";
  }

  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    msgLower.includes("already registered") ||
    msgLower.includes("already exists") ||
    msgLower.includes("user already")
  ) {
    return AMBIGUOUS_EXISTING_ACCOUNT_MESSAGE;
  }

  if (
    code === "email_address_invalid" ||
    (code === "validation_failed" && msgLower.includes("email")) ||
    msgLower.includes("unable to validate email") ||
    msgLower.includes("invalid format")
  ) {
    return "Please enter a valid email address.";
  }

  if (code === "email_address_not_authorized") {
    return "This email address cannot be used for signup at this time.";
  }

  if (
    code === "weak_password" ||
    msgLower.includes("password should be") ||
    msgLower.includes("weak password")
  ) {
    return msg || "Please choose a stronger password (at least 6 characters).";
  }

  if (code === "signup_disabled" || code === "email_provider_disabled") {
    return "New account registration is currently unavailable. Please try again later.";
  }

  return "Unable to create your account right now. Please verify your details and try again.";
}

export function evaluateSignupResult(params: {
  user: SignupUserLike | null | undefined;
  session: unknown | null | undefined;
  error: unknown | null | undefined;
}): SignupOutcome {
  if (params.error) {
    return { kind: "error", message: classifySignupError(params.error) };
  }

  if (params.session && params.user) {
    return { kind: "authenticated" };
  }

  const user = params.user;
  if (!user) {
    return {
      kind: "error",
      message:
        "Unable to complete account creation right now. Please try again.",
    };
  }

  const hasEmptyIdentities =
    Array.isArray(user.identities) && user.identities.length === 0;
  const missingIdentities = !Array.isArray(user.identities);
  const alreadyVerifiedWithoutSession = Boolean(
    user.email_confirmed_at || user.confirmed_at || user.last_sign_in_at
  );

  if (
    hasEmptyIdentities ||
    missingIdentities ||
    alreadyVerifiedWithoutSession
  ) {
    return {
      kind: "error",
      message: AMBIGUOUS_EXISTING_ACCOUNT_MESSAGE,
    };
  }

  if (user.confirmation_sent_at) {
    return {
      kind: "confirmation_required",
      message:
        "Account created! Please check your email inbox (and spam folder) for a confirmation link to activate your account.",
    };
  }

  return {
    kind: "confirmation_required",
    message:
      "Account created! Please check your email inbox (and spam folder) for a confirmation link. If no email arrives after a few minutes, try logging in or contact support.",
  };
}

export function classifyLoginError(err: unknown): {
  category: AuthErrorCategory;
  message: string;
} {
  const info = extractAuthErrorInfo(err);
  const name = (info.name ?? "").toLowerCase();
  const code = (info.code ?? "").toLowerCase();
  const msgLower = (info.message ?? "").toLowerCase();

  if (isAuthNetworkError(info)) {
    return {
      category: "network",
      message:
        "Network error while signing in. Please check your internet connection and try again.",
    };
  }

  if (isAuthRateLimitError(info)) {
    return {
      category: "rate_limit",
      message:
        "Too many login attempts. Please wait a few minutes and try again.",
    };
  }

  if (
    code === "email_not_confirmed" ||
    msgLower.includes("email not confirmed")
  ) {
    return {
      category: "email_not_confirmed",
      message:
        "Please verify your email address before logging in. Check your inbox (and spam folder) for your confirmation link.",
    };
  }

  if (
    name === "authinvalidcredentialserror" ||
    code === "invalid_credentials" ||
    code === "user_not_found" ||
    msgLower.includes("invalid login credentials") ||
    msgLower.includes("invalid credentials")
  ) {
    return {
      category: "invalid_credentials",
      message: "Invalid email or password.",
    };
  }

  if (
    code === "email_address_invalid" ||
    msgLower.includes("unable to validate email")
  ) {
    return {
      category: "invalid_email",
      message: "Please enter a valid email address.",
    };
  }

  if (isAuthSessionError(info)) {
    return {
      category: "session_expired",
      message:
        "Your authentication session is missing or expired. Please try logging in again.",
    };
  }

  return {
    category: "unknown",
    message: "Unable to sign in right now. Please try again.",
  };
}

export function classifyForgotPasswordError(err: unknown): string {
  const info = extractAuthErrorInfo(err);
  const code = (info.code ?? "").toLowerCase();
  const msgLower = (info.message ?? "").toLowerCase();

  if (isAuthNetworkError(info)) {
    return "Network error while requesting a password reset. Please check your connection and try again.";
  }

  if (isAuthRateLimitError(info)) {
    return "Too many password reset requests. Please wait a few minutes and try again.";
  }

  if (
    code === "email_address_invalid" ||
    msgLower.includes("unable to validate email")
  ) {
    return "Please enter a valid email address.";
  }

  return "Unable to send a password reset link right now. Please try again.";
}

export function classifyPasswordResetUpdateError(err: unknown): {
  category: AuthErrorCategory;
  message: string;
} {
  const info = extractAuthErrorInfo(err);
  const code = (info.code ?? "").toLowerCase();
  const msg = (info.message ?? "").trim();
  const msgLower = msg.toLowerCase();

  if (isAuthNetworkError(info)) {
    return {
      category: "network",
      message:
        "Network error while updating your password. Please check your connection and try again.",
    };
  }

  if (isAuthRateLimitError(info)) {
    return {
      category: "rate_limit",
      message: "Too many attempts right now. Please wait a few minutes and try again.",
    };
  }

  if (isAuthSessionError(info)) {
    return {
      category: "session_expired",
      message:
        "Your recovery session has expired or is invalid. Please request a new reset link.",
    };
  }

  if (
    code === "same_password" ||
    msgLower.includes("different from the old password")
  ) {
    return {
      category: "same_password",
      message: "Your new password must be different from your current password.",
    };
  }

  if (
    code === "weak_password" ||
    msgLower.includes("password should be") ||
    msgLower.includes("weak password")
  ) {
    return {
      category: "weak_password",
      message: msg || "Your password must be at least 6 characters long.",
    };
  }

  return {
    category: "unknown",
    message: msg || "Unable to update your password right now. Please try again.",
  };
}
