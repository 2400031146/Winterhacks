import { ApiError } from "@/domain/errors";
import { DEMO_MODE } from "./api";
import { demoAccounts } from "./mock/demo-backend";
import { setSession } from "./session";

/**
 * Authentication. Live mode talks to Amazon Cognito's public user-pool API
 * (USER_PASSWORD_AUTH, SignUp, ForgotPassword). HavenMesh never stores passwords.
 * Demo mode has no passwords at all: you pick one of the seeded demo accounts.
 */
const REGION = import.meta.env["VITE_COGNITO_REGION"] as string | undefined;
const CLIENT_ID = import.meta.env["VITE_COGNITO_CLIENT_ID"] as string | undefined;

async function cognito<T>(target: string, body: Record<string, unknown>): Promise<T> {
  if (!REGION || !CLIENT_ID) throw new ApiError(500, "AUTH_NOT_CONFIGURED", "Sign-in is not configured. Set VITE_COGNITO_REGION and VITE_COGNITO_CLIENT_ID.");
  let res: Response;
  try {
    res = await fetch(`https://cognito-idp.${REGION}.amazonaws.com/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-amz-json-1.1", "X-Amz-Target": `AWSCognitoIdentityProviderService.${target}` },
      body: JSON.stringify({ ClientId: CLIENT_ID, ...body }),
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Could not reach the sign-in service. Check your connection.");
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const type = String(json["__type"] ?? "AuthError").split("#").pop() ?? "AuthError";
    const friendly: Record<string, string> = {
      NotAuthorizedException: "Email or password is incorrect.",
      UserNotFoundException: "Email or password is incorrect.",
      UserNotConfirmedException: "Confirm your email address before signing in.",
      UsernameExistsException: "An account with this email already exists.",
      InvalidPasswordException: "Password does not meet the policy: at least 12 characters with upper, lower, number and symbol.",
      CodeMismatchException: "That code is not correct.",
      ExpiredCodeException: "That code has expired. Request a new one.",
      LimitExceededException: "Too many attempts. Wait a few minutes and try again.",
    };
    throw new ApiError(res.status, type, friendly[type] ?? "Sign-in failed. Try again.");
  }
  return json as T;
}

export async function signIn(email: string, password: string): Promise<void> {
  if (DEMO_MODE) {
    const u = demoAccounts().find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!u) throw new ApiError(401, "NotAuthorizedException", "No demo account uses that email. Pick one of the demo accounts below.");
    setSession({ mode: "demo", userId: u.userId, email: u.email, idToken: null, accessToken: null, expiresAt: null });
    return;
  }
  const out = await cognito<{ AuthenticationResult?: { IdToken: string; AccessToken: string; ExpiresIn: number } }>("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    AuthParameters: { USERNAME: email.trim(), PASSWORD: password },
  });
  const r = out.AuthenticationResult;
  if (!r) throw new ApiError(401, "CHALLENGE_REQUIRED", "This account needs an extra sign-in step that is not supported here yet.");
  const sub = JSON.parse(atob((r.IdToken.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/")) || "{}") as { sub?: string };
  setSession({ mode: "live", userId: sub.sub ?? "", email: email.trim(), idToken: r.IdToken, accessToken: r.AccessToken, expiresAt: Date.now() + r.ExpiresIn * 1000 });
}

export function signInDemo(userId: string): void {
  const u = demoAccounts().find((x) => x.userId === userId);
  if (!u) throw new ApiError(404, "NOT_FOUND", "Demo account not found.");
  setSession({ mode: "demo", userId: u.userId, email: u.email, idToken: null, accessToken: null, expiresAt: null });
}

export async function signUp(input: { email: string; password: string; name: string; organizationId: string }): Promise<void> {
  // Role is never sent from the client: the backend assigns the lowest role and an administrator upgrades it.
  await cognito("SignUp", {
    Username: input.email.trim(),
    Password: input.password,
    UserAttributes: [
      { Name: "email", Value: input.email.trim() },
      { Name: "name", Value: input.name.trim() },
      { Name: "custom:requested_org", Value: input.organizationId },
    ],
  });
}

export const confirmSignUp = (email: string, code: string) =>
  cognito("ConfirmSignUp", { Username: email.trim(), ConfirmationCode: code.trim() });

export const resendSignUpCode = (email: string) =>
  cognito("ResendConfirmationCode", { Username: email.trim() });

export const requestPasswordReset = (email: string) => cognito("ForgotPassword", { Username: email.trim() });
export const confirmPasswordReset = (email: string, code: string, password: string) =>
  cognito("ConfirmForgotPassword", { Username: email.trim(), ConfirmationCode: code.trim(), Password: password });

export function signOut(): void {
  setSession(null);
}
