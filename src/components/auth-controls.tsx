import { Link, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { externalAuth, clearLegacyManagementKeys } from "@/lib/auth/client";
import { cancelManagementRequests } from "@/lib/auth/api";
export function AuthControls() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [signedIn, setSignedIn] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    clearLegacyManagementKeys();
    const auth = externalAuth().auth;
    let alive = true;
    void auth.getSession().then(({ data }) => { if (alive) { setSignedIn(!!data.session); setReady(true); } });
    const { data: subscription } = auth.onAuthStateChange((event, session) => {
      if (!alive) return;
      setSignedIn(!!session); setReady(true);
      if (!["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) return;
      // Defer SDK work until the auth callback releases its lock.
      queueMicrotask(() => {
        if (!alive) return;
        cancelManagementRequests(); queryClient.clear();
        if (event === "SIGNED_OUT") clearLegacyManagementKeys();
        void router.invalidate();
      });
    });
    const accessChanged = () => { cancelManagementRequests(); queryClient.clear(); void router.invalidate(); };
    window.addEventListener("external-auth-access-changed", accessChanged);
    return () => { alive = false; subscription.subscription.unsubscribe(); window.removeEventListener("external-auth-access-changed", accessChanged); };
  }, [router, queryClient]);
  async function signOut() {
    cancelManagementRequests();
    await queryClient.cancelQueries(); queryClient.clear(); clearLegacyManagementKeys();
    const { error: failure } = await externalAuth().auth.signOut();
    if (failure) { setError("Sign-out could not be completed. Please try again."); return; }
    await router.navigate({ to: "/login", replace: true });
  }
  return <nav aria-label="Account" className="flex justify-end gap-4 border-b border-border px-5 py-3 text-sm">{ready && (signedIn ? <><Link to="/admin">Management</Link><button onClick={() => void signOut()}>Sign out</button></> : <Link to="/login">Sign in</Link>)}{error && <span role="alert">{error}</span>}</nav>;
}