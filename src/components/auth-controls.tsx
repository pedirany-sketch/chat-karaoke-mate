import { Link, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { externalAuth, clearLegacyManagementKeys } from "@/lib/auth/client";
import { cancelManagementRequests, currentIdentity } from "@/lib/auth/api";
export function AuthControls() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [signedIn, setSignedIn] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    clearLegacyManagementKeys();
    let alive = true;
    const refresh = async () => {
      const result = await currentIdentity();
      if (alive) { setSignedIn(result.status === 200); setReady(true); }
    };
    void refresh();
    const auth = externalAuth().auth;
    const { data: subscription } = auth.onAuthStateChange(() => {
      if (!alive) return;
      queueMicrotask(() => { if (alive) { cancelManagementRequests(); queryClient.clear(); void refresh(); } });
    });
    const accessChanged = () => { cancelManagementRequests(); queryClient.clear(); void refresh(); void router.invalidate(); };
    window.addEventListener("external-auth-access-changed", accessChanged);
    return () => { alive = false; subscription.subscription.unsubscribe(); window.removeEventListener("external-auth-access-changed", accessChanged); };
  }, [router, queryClient]);
  async function signOut() {
    cancelManagementRequests();
    await queryClient.cancelQueries(); queryClient.clear(); clearLegacyManagementKeys();
    try {
      const response = await fetch("/api/public/auth/logout", { method: "POST", credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error("logout failed");
      await externalAuth().auth.signOut();
      setSignedIn(false);
      await router.navigate({ to: "/login", replace: true });
    } catch { setError("Sign-out could not be completed. Please try again."); }
  }
  return <nav aria-label="Account" className="flex justify-end gap-4 border-b border-border px-5 py-3 text-sm">{ready && (signedIn ? <><Link to="/admin">Management</Link><button onClick={() => void signOut()}>Sign out</button></> : <Link to="/login">ورود با تلگرام</Link>)}{error && <span role="alert">{error}</span>}</nav>;
}
