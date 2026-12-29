"use client";

import { setupRequestSchema, userSchema } from "@vie/contracts";
import { ApiError, sendJson } from "../../lib/api";
import { Card } from "../../ui/card";
import { useAccount } from "./account";
import { AccountForm, NEW_PASSWORD_HINT } from "./account-form";

/** The first start of VIE. PageGate leaves this page as soon as there is an account. */
export function SetupPage() {
  const { me, enter, askAgain } = useAccount();
  const needsViePassword = me?.state === "setup_needed" && me.needs_vie_password;
  return (
    <Card className="max-w-lg p-5 sm:p-7">
      <AccountForm
        label="Make the admin account"
        fields={{
          ...(needsViePassword && {
            vie_password: {
              label: "VIE password",
              type: "password",
              autoComplete: "off",
              hint: "VIE asks for it only this once, so no stranger can become the admin. On render.com it is VIE_PASSWORD, under Environment.",
            },
          }),
          name: { label: "Name", autoComplete: "name" },
          email: { label: "Email address", type: "email", autoComplete: "username" },
          password: {
            label: "Password",
            type: "password",
            autoComplete: "new-password",
            hint: NEW_PASSWORD_HINT,
          },
        }}
        schema={setupRequestSchema}
        button="Make the account"
        busy="Making the account…"
        onSend={async (body) => {
          try {
            enter(await sendJson("/api/v1/auth/setup", userSchema, { body }));
          } catch (error) {
            // Someone else was faster, so this page is over.
            if (error instanceof ApiError && error.code === "conflict") void askAgain();
            throw error;
          }
        }}
      />
    </Card>
  );
}
