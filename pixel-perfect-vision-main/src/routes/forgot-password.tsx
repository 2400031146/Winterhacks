import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { ErrorPanel, Field, Spinner, TextInput } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { DEMO_MODE } from "@/services/api";
import { requestPasswordReset } from "@/services/auth";

export const Route = createFileRoute("/forgot-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Reset your password — HavenMesh" },
      { name: "description", content: "Request a password reset code for your HavenMesh account." },
      { property: "og:title", content: "Reset your password — HavenMesh" },
      { property: "og:description", content: "Request a password reset code for your HavenMesh account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Forgot,
});

function Forgot() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await requestPasswordReset(email);
      await navigate({ to: "/reset-password", search: { email } });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthFrame title="Reset your password" description="We will email a reset code to the address on your account." footer={<Link to="/login" className="text-primary hover:underline">Back to sign in</Link>}>
      {DEMO_MODE ? (
        <p className="text-sm text-muted-foreground">Demo accounts have no passwords, so there is nothing to reset. Once HavenMesh is connected to its AWS backend, this form sends a reset code through Amazon Cognito.</p>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Field label="Email" required><TextInput type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          {!!error && <ErrorPanel error={error} />}
          <Button type="submit" className="w-full" disabled={busy}>{busy && <Spinner />} Send reset code</Button>
        </form>
      )}
    </AuthFrame>
  );
}
