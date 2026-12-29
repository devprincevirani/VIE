"use client";

import { loginRequestSchema, userSchema } from "@vie/contracts";
import { sendJson } from "../../lib/api";
import { Card } from "../../ui/card";
import { useAccount } from "./account";
import { AccountForm } from "./account-form";

/** After the login, PageGate opens the page that the person wanted. */
export function LoginPage() {
  const { enter } = useAccount();
  return (
    <Card className="max-w-lg p-5 sm:p-7">
      <AccountForm
        label="Log in"
        fields={{
          email: { label: "Email address", type: "email", autoComplete: "username" },
          password: { label: "Password", type: "password", autoComplete: "current-password" },
        }}
        schema={loginRequestSchema}
        button="Log in"
        busy="Logging in…"
        onSend={async (body) => {
          enter(await sendJson("/api/v1/auth/login", userSchema, { body }));
        }}
      />
      <p className="pt-5 text-ink-soft">Forgot your password? Ask an admin for a new one.</p>
    </Card>
  );
}
