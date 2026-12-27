"use client";
import { useAuth } from "@aqar/auth";
import { LoginScreen } from "@aqar/auth/login-screen";
import { resolveSessionGate } from "@aqar/permissions/session-gate";
import { LoadingState } from "@aqar/ui/primitives";
import { SystemsMapView } from "../../../features/systems/SystemsMapView";

/** Nothing of the workspace renders until the session is ready, and the sign-in screen when signed out. */
export function SystemsGate() {
  const { authReady, user } = useAuth();
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === "loading") return <LoadingState rows={4} />;
  if (gate.state !== "ready") return <LoginScreen />;
  return <SystemsMapView />;
}
