import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { MailCheck } from "lucide-react";
import { useState } from "react";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { ErrorPanel, Field, Select, Spinner, TextInput } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { DEMO_MODE } from "@/services/api";
import { confirmSignUp, resendSignUpCode, signInDemo, signUp } from "@/services/auth";
import { demoOrganizations, registerDemoUser } from "@/services/mock/demo-backend";

export const Route = createFileRoute("/register")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Create an account — HavenMesh" },
      { name: "description", content: "Request access to your organization's HavenMesh workspace." },
      { property: "og:title", content: "Create an account — HavenMesh" },
      { property: "og:description", content: "Request access to your organization's HavenMesh workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Register,
});

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/;

function Register() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const orgs = DEMO_MODE ? demoOrganizations() : [];
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [organizationId, setOrganizationId] = useState(orgs[0]?.organizationId ?? "");
  const [confirmationCode, setConfirmationCode] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [resending, setResending] = useState(false);

  const showCodeForm = () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setErrors({ email: "Enter the email address you registered with" });
      return;
    }
    setErrors({});
    setError(null);
    setSent(true);
  };

  const confirmEmail = async () => {
    if (!confirmationCode.trim()) {
      setErrors({ code: "Enter the confirmation code from your email" });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await confirmSignUp(email, confirmationCode);
      await navigate({ to: "/login" });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    setResending(true);
    setError(null);
    try {
      await resendSignUpCode(email);
    } catch (err) {
      setError(err);
    } finally {
      setResending(false);
    }
  };

  const submit = async () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e["name"] = "Enter your name";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) e["email"] = "Enter a valid email address";
    if (!organizationId.trim()) e["org"] = "Choose your organization";
    if (!DEMO_MODE && !PASSWORD_RULE.test(password)) e["password"] = "At least 12 characters with upper and lower case, a number and a symbol";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      if (DEMO_MODE) {
        const u = registerDemoUser({ name, email, organizationId });
        signInDemo(u.userId);
        qc.clear();
        await navigate({ to: "/onboarding" });
      } else {
        await signUp({ name, email, password, organizationId: organizationId.trim() });
        setSent(true);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <AuthFrame title="Confirm your email" description={`Enter the confirmation code sent to ${email}.`} footer={<Link to="/login" className="text-primary hover:underline">Back to sign in</Link>}>
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void confirmEmail(); }}>
          <Field label="Confirmation code" required error={errors["code"]}>
            <TextInput inputMode="numeric" autoComplete="one-time-code" value={confirmationCode} onChange={(e) => setConfirmationCode(e.target.value)} className="font-mono" required />
          </Field>
          {!!error && <ErrorPanel error={error} />}
          <Button type="submit" className="w-full" disabled={busy}>{busy && <Spinner />} Confirm email</Button>
          <p className="text-center text-sm text-muted-foreground">
            Didn’t receive a code? <button type="button" className="text-primary hover:underline" onClick={() => void resendCode()} disabled={resending}>{resending ? "Sending…" : "Resend code"}</button>
          </p>
          <p className="flex items-start gap-3 text-xs text-muted-foreground"><MailCheck className="mt-0.5 size-4 shrink-0 text-primary" />After confirmation, sign in. A coordinator in your organization grants facility access.</p>
        </form>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame title="Create an account" description="New accounts start with the lowest level of access. A coordinator assigns your role and facilities."
      footer={<>Already have an account? <Link to="/login" className="text-primary hover:underline">Sign in</Link></>}>
      <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Full name" required error={errors["name"]}><TextInput autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
        <Field label="Work email" required error={errors["email"]}><TextInput type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} /></Field>
        {!DEMO_MODE && <Field label="Password" required error={errors["password"]} hint="At least 12 characters"><TextInput type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
        <Field label="Organization" required error={errors["org"]} hint={DEMO_MODE ? undefined : "The organization ID your coordinator gave you, e.g. ORG-NLA"}>
          {DEMO_MODE ? <Select value={organizationId} onChange={(e) => setOrganizationId(e.target.value)}>{orgs.map((o) => <option key={o.organizationId} value={o.organizationId}>{o.name}</option>)}</Select>
            : <TextInput value={organizationId} onChange={(e) => setOrganizationId(e.target.value.toUpperCase())} className="font-mono" maxLength={24} />}
        </Field>
        <p className="text-xs text-muted-foreground">Administrator and coordinator roles cannot be requested here. They are granted by a platform administrator.</p>
        {!!error && <ErrorPanel error={error} />}
        <Button type="submit" className="w-full" disabled={busy}>{busy && <Spinner />} Create account</Button>
        <p className="text-center text-sm text-muted-foreground">
          Already received a code? <button type="button" className="text-primary hover:underline" onClick={showCodeForm}>Confirm email</button>
        </p>
      </form>
    </AuthFrame>
  );
}
