"use client";

import {
  type ChangeUserRequest,
  createUserRequestSchema,
  type User,
  type UserRole,
  userSchema,
} from "@vie/contracts";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, sendJson } from "../../lib/api";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Choice } from "../../ui/choice";
import { ConfirmButton } from "../../ui/confirm-button";
import { Badge, Notice } from "../../ui/notice";
import { Loading, PageTitle } from "../../ui/page";
import { ROLE_NAMES, useUser } from "./account";
import { AccountForm, NEW_PASSWORD_HINT, Username } from "./account-form";
import { PEOPLE, usePeople } from "./use-people";

const ROLES = [
  ["user", ROLE_NAMES.user],
  ["admin", ROLE_NAMES.admin],
] as const;
const newPasswordSchema = createUserRequestSchema.pick({ password: true });

export function UsersPage() {
  const you = useUser();
  const { people, problem, load, keep } = usePeople();
  const [isAdding, setIsAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  /** Shows the new state and says what happened. The keyboard goes on at the person who changed. */
  const show = (person: User, text: string) => {
    flushSync(() => {
      setIsAdding(false);
      keep(person);
      setMessage(text);
    });
    document.getElementById(titleId(person))?.focus();
  };

  return (
    <div>
      <PageTitle
        title="Users"
        intro="Everyone who can log in. A user sees only their own photos. An admin sees all photos and can change everything."
      >
        {people && !isAdding && (
          <Button
            ref={addButton}
            tone="solid"
            icon="plus"
            onClick={() => {
              setMessage(null);
              setIsAdding(true);
            }}
          >
            Add a person
          </Button>
        )}
      </PageTitle>
      <div role="status">
        {message !== null && (
          <Notice tone="ok" className="mb-5">
            {message}
          </Notice>
        )}
      </div>
      {isAdding && (
        <AddPerson
          onAdded={(person) => {
            show(
              person,
              `${person.name} can log in now, with ${person.email}. Give ${person.name} the password yourself, because VIE sends no email.`,
            );
          }}
          onCancel={() => {
            flushSync(() => {
              setIsAdding(false);
            });
            addButton.current?.focus();
          }}
        />
      )}
      {people === null && problem === null && <Loading lines={5} />}
      <div role="alert">
        {problem !== null && (
          <div className="grid justify-items-start gap-4 pb-5">
            <Notice tone="bad">{problem}</Notice>
            <Button onClick={() => void load()}>Try again</Button>
          </div>
        )}
      </div>
      {people && (
        <Card className="px-5 py-1">
          <ul role="list" className="divide-y divide-line">
            {people.map((person) => (
              <li key={person.id} className="py-4">
                <Person person={person} isYou={person.id === you?.id} onChanged={show} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

const titleId = ({ id }: User) => `person-${id}`;

function AddPerson({
  onAdded,
  onCancel,
}: {
  onAdded: (person: User) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const card = useRef<HTMLDivElement>(null);
  const [role, setRole] = useState<UserRole>("user");
  useEffect(() => {
    card.current?.querySelector("input")?.focus();
  }, []);
  return (
    <Card ref={card} className="mb-5 p-5 sm:p-7">
      <h2 id={id} className="pb-4 text-title font-bold">
        New person
      </h2>
      <AccountForm
        label="New person"
        // The browser knows only the admin, and this is someone else.
        fields={{
          name: { label: "Name", autoComplete: "off" },
          email: { label: "Email address", type: "email", autoComplete: "off" },
          password: {
            label: "Password",
            type: "password",
            autoComplete: "new-password",
            hint: NEW_PASSWORD_HINT,
          },
        }}
        more={{ role }}
        schema={createUserRequestSchema}
        button="Add person"
        busy="Adding…"
        onSend={async (body) => {
          onAdded(await sendJson(PEOPLE, userSchema, { body }));
        }}
        otherButton={<Button onClick={onCancel}>Cancel</Button>}
      >
        <div>
          <p aria-hidden="true" className="pb-1 font-semibold">
            Role
          </p>
          <Choice label="Role" options={ROLES} value={role} onChange={setRole} />
        </div>
      </AccountForm>
    </Card>
  );
}

interface PersonProps {
  person: User;
  isYou: boolean;
  onChanged: (person: User, message: string) => void;
}

function Person({ person, isYou, onChanged }: PersonProps) {
  const { id, name, email, role, is_blocked } = person;
  const [isSettingPassword, setIsSettingPassword] = useState(false);
  const [isUnblocking, setIsUnblocking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const passwordButton = useRef<HTMLButtonElement>(null);
  const label = <span className="sr-only">: {name}</span>;

  const change = (body: ChangeUserRequest) =>
    sendJson(`${PEOPLE}/${id}`, userSchema, { method: "PATCH", body });

  const unblock = async () => {
    if (isUnblocking) return;
    setIsUnblocking(true);
    setFailure(null);
    try {
      onChanged(await change({ is_blocked: false }), `${name} can log in again.`);
    } catch (error) {
      setFailure(error instanceof ApiError ? error.message : "VIE did not answer.");
    }
    setIsUnblocking(false);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 wrap-anywhere">
          <h2
            id={titleId(person)}
            tabIndex={-1}
            className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-code text-lead font-semibold"
          >
            {name} {isYou && <Badge>You</Badge>} {is_blocked && <Badge tone="warn">Blocked</Badge>}
          </h2>
          <p className="text-ink-soft">
            {ROLE_NAMES[role]}, {email}
          </p>
        </div>
        {!isYou && (
          <div className="flex flex-wrap gap-2">
            <Button
              ref={passwordButton}
              aria-expanded={isSettingPassword}
              onClick={() => {
                setIsSettingPassword(!isSettingPassword);
              }}
            >
              New password{label}
            </Button>
            <ConfirmButton
              {...describeRoleChange(person)}
              name={name}
              busy="Changing…"
              onConfirm={() => change({ role: role === "admin" ? "user" : "admin" })}
              onDone={(changed) => {
                onChanged(
                  changed,
                  `${name} is now ${changed.role === "admin" ? "an admin" : "a user"}.`,
                );
              }}
            />
            {is_blocked ? (
              <Button blocked={isUnblocking} onClick={() => void unblock()}>
                {isUnblocking ? "Unblocking…" : "Unblock"}
                {label}
              </Button>
            ) : (
              <ConfirmButton
                action="Block"
                name={name}
                question={`Block ${name}?`}
                busy="Blocking…"
                isDanger
                onConfirm={() => change({ is_blocked: true })}
                onDone={(changed) => {
                  onChanged(changed, `${name} cannot log in anymore.`);
                }}
              >
                VIE logs {name} out everywhere, and they cannot log in until you unblock them. Their
                photos and results stay.
              </ConfirmButton>
            )}
          </div>
        )}
      </div>
      <div role="alert">{failure !== null && <p className="pt-3 text-bad">{failure}</p>}</div>
      {isSettingPassword && (
        <NewPassword
          person={person}
          onSend={async (password) => {
            const changed = await change({ password });
            setIsSettingPassword(false);
            onChanged(
              changed,
              `${name} has a new password, and is logged out everywhere. Give ${name} the password yourself, because VIE sends no email.`,
            );
          }}
          onCancel={() => {
            setIsSettingPassword(false);
            passwordButton.current?.focus();
          }}
        />
      )}
    </>
  );
}

const describeRoleChange = ({ name, role }: User) =>
  role === "admin"
    ? {
        action: "Make user",
        question: `Make ${name} a user?`,
        children: `A user sees only their own photos and results, and cannot change templates, AI models or users. VIE logs ${name} out everywhere, so they have to log in again.`,
      }
    : {
        action: "Make admin",
        question: `Make ${name} an admin?`,
        children: `An admin sees the photos and results of everyone, and can change templates, AI models and users. VIE logs ${name} out everywhere, so they have to log in again.`,
      };

function NewPassword({
  person: { name, email },
  onSend,
  onCancel,
}: {
  person: User;
  onSend: (password: string) => Promise<void>;
  onCancel: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("input:not([hidden])")?.focus();
  }, []);
  return (
    <div ref={box} className="pt-4">
      <AccountForm
        label={`New password for ${name}`}
        fields={{
          password: {
            label: "New password",
            type: "password",
            autoComplete: "new-password",
            hint: `${NEW_PASSWORD_HINT} VIE then logs ${name} out everywhere.`,
          },
        }}
        schema={newPasswordSchema}
        button="Save password"
        busy="Saving…"
        onSend={({ password }) => onSend(password)}
        otherButton={<Button onClick={onCancel}>Cancel</Button>}
      >
        <Username email={email} />
      </AccountForm>
    </div>
  );
}
