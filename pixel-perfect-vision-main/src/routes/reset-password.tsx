import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { ErrorPanel, Field, Spinner, TextInput } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { DEMO_MODE } from "@/services/api";
import { confirmPasswordReset } from "@/services/auth";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { email?: string } => (typeof s["email"] === "string" ? { email: s["email"] } : {}),
  head: () => ({
    meta: [
      { title: "Choose a new password — HavenMesh" },
      { name: "description", content: "Enter your reset code and choose a new HavenMesh password." },
      { property: "og:title", content: "Choose a new password — HavenMesh" },
      { property: "og:description", content: "Enter your reset code and choose a new HavenMesh password." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Reset,
});

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/;

function Reset() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [email, setEmail] = useState(search.email ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [problem, setProblem] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!PASSWORD_RULE.test(password)) return setProblem("Use at least 12 characters with upper and lower case, a number and a symbol.");
    if (password !== again) return setProblem("The two passwords do not match.");
    setProblem("");
    setBusy(true);
    setError(null);
    try {
      await confirmPasswordReset(email, code, password);
      toast.success("Password changed. Sign in with your new password.");
      await navigate({ to: "/login" });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthFrame title="Choose a new password" description="Enter the code from the email we sent you." footer={<Link to="/login" className="text-primary hover:underline">Back to sign in</Link>}>
      {DEMO_MODE ? (
        <p className="text-sm text-muted-foreground">Demo accounts have no passwords. This form works once HavenMesh is connected to Amazon Cognito.</p>
      ) : (
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Field label="Email" required><TextInput type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          <Field label="Reset code" required><TextInput inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} className="font-mono" required /></Field>
          <Field label="New password" required><TextInput type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <Field label="Repeat new password" required error={problem || undefined}><TextInput type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
          {!!error && <ErrorPanel error={error} />}
          <Button type="submit" className="w-full" disabled={busy}>{busy && <Spinner />} Change password</Button>
        </form>
      )}
    </AuthFrame>
  );
}
