import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { externalAuth } from "@/lib/auth/client";
import { currentIdentity } from "@/lib/auth/api";
export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Sign in | Voice Party Bot" }, { name: "description", content: "Sign in or create a Voice Party Bot account." }, { property: "og:title", content: "Sign in | Voice Party Bot" }, { property: "og:description", content: "Secure account access for Voice Party Bot." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: LoginPage,
});
function LoginPage() {
  const navigate = useNavigate();
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const auth = externalAuth().auth;
      if (signup) {
        const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/login` } });
        if (error) { setMessage("Unable to create account. Check your details and try again."); return; }
        if (!data.session) { setMessage("Check your email to confirm your account before signing in."); return; }
      } else {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) { setMessage("Unable to sign in. Check your email, password, and email confirmation."); return; }
      }
      setPassword("");
      const result = await currentIdentity();
      await navigate({ to: result.identity?.role === "owner" || result.identity?.role === "admin" ? "/admin" : "/access-denied", replace: true });
    } catch { setMessage("Authentication is unavailable. Please try again."); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-md space-y-5 px-5 py-12"><h1 className="text-3xl font-bold">{signup ? "Create account" : "Sign in"}</h1><p className="text-sm text-muted-foreground">Voice Party Bot management requires an Owner or Admin role. New accounts start as User.</p><form onSubmit={submit} className="space-y-4"><label className="block">Email<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-background p-3" /></label><label className="block">Password<input type="password" autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 8 : undefined} required value={password} onChange={e => setPassword(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-background p-3" /></label><button disabled={busy} className="w-full rounded-md bg-primary p-3 text-primary-foreground disabled:opacity-50">{busy ? "Please wait…" : signup ? "Create account" : "Sign in"}</button></form>{message && <p role="status">{message}</p>}<button type="button" disabled={busy} onClick={() => { setSignup(!signup); setMessage(""); setPassword(""); }} className="text-sm underline">{signup ? "Already have an account? Sign in" : "Create a new account"}</button></main>;
}