import { createFileRoute, Outlet } from "@tanstack/react-router";
import { requireWebRole } from "@/lib/auth/guards";
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: () => requireWebRole(["admin", "owner"]),
  component: Outlet,
});