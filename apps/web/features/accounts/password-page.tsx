"use client";

import { changePasswordRequestSchema } from "@vie/contracts";
import { useState } from "react";
import { NO_ANSWER, sendJson } from "../../lib/api";
import { Card } from "../../ui/card";
import { Notice } from "../../ui/notice";
import { useUser } from "./account";
import { AccountForm, NEW_PASSWORD_HINT, Username } from "./account-form";

export function PasswordPage() {
  const user = useUser();
  const [isDone, setIsDone] = useState(false);
  return (
    <Card className="max-w-lg p-5 sm:p-7">
      <AccountForm
        label="Change password"
        fields={{
          current_password: {
            label: "Current password",
            type: "password",
            autoComplete: "current-password",
          },
          new_password: {
            label: "New password",
            type: "password",
            autoComplete: "new-password",
            hint: NEW_PASSWORD_HINT,
          },
        }}
        schema={changePasswordRequestSchema}
        button="Change password"
        busy="Changing…"
        onSend={async (body) => {
          setIsDone(false);
          await sendJson("/api/v1/auth/password", NO_ANSWER, { body });
          setIsDone(true);
        }}
      >
        <Username email={user?.email ?? ""} />
      </AccountForm>
      <div role="status">
        {isDone && (
          <Notice tone="ok" className="mt-4">
            Your password is changed. VIE logged you out everywhere else.
          </Notice>
        )}
      </div>
    </Card>
  );
}
