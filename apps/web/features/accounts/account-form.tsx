import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError } from "../../lib/api";
import { Button } from "../../ui/button";
import { FormField, INPUT } from "../../ui/form-field";
import { Notice } from "../../ui/notice";

interface FieldOptions {
  label: string;
  type?: "text" | "email" | "password";
  /** Tells a password manager what belongs here. */
  autoComplete: string;
  hint?: string;
}

/** Any request from @vie/contracts. It also says what is wrong with each field. */
interface RequestSchema<T> {
  safeParse: (value: unknown) =>
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: { path: PropertyKey[]; message: string }[] };
      };
}

interface AccountFormProps<T> {
  label: string;
  /** The names are the names in the API. */
  fields: Record<string, FieldOptions>;
  /** What belongs to the request and has no field here. */
  more?: Record<string, unknown>;
  schema: RequestSchema<T>;
  button: string;
  /** On the button while it sends. */
  busy: string;
  /** Throws ApiError when it fails. */
  onSend: (request: T) => Promise<void>;
  /** Between the fields and the button. */
  children?: React.ReactNode;
  /** Next to the button. */
  otherButton?: React.ReactNode;
}

/** Fields of an account. The browser and a password manager can fill them in. */
export function AccountForm<T>({
  label,
  fields,
  more,
  schema,
  button,
  busy,
  onSend,
  children,
  otherButton,
}: AccountFormProps<T>) {
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  /** The names of the passwords that a person can read now. */
  const [shown, setShown] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);
  const isRunning = useRef(false);
  const passwords = Object.values(fields).filter(({ type }) => type === "password");

  /** Each message is at its field, or above the button when no field has it. */
  const showErrors = (found: { path: string; message: string }[], general: string) => {
    const next: Partial<Record<string, string>> = {};
    for (const { path, message } of found) if (path in fields) next[path] ??= message;
    const hasField = Object.keys(next).length > 0;
    flushSync(() => {
      setErrors(next);
      setFailure(hasField ? null : general);
    });
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  };

  const send = async () => {
    // The ref also stops a second press that comes before the page is drawn again.
    const element = form.current;
    if (isRunning.current || !element) return;
    const checked = schema.safeParse({
      ...Object.fromEntries(new FormData(element)),
      ...more,
    });
    if (!checked.success) {
      const found = checked.error.issues.map(({ path, message }) => ({
        path: String(path[0]),
        message,
      }));
      showErrors(found, found[0]?.message ?? "This is not valid.");
      return;
    }
    isRunning.current = true;
    setErrors({});
    setFailure(null);
    // A browser remembers what was in a field for text, and a password must not be there.
    setShown([]);
    setIsSending(true);
    try {
      await onSend(checked.data);
      element.reset();
    } catch (error) {
      const known = error instanceof ApiError ? error : null;
      showErrors(known?.errors ?? [], known?.message ?? "VIE did not answer.");
    }
    isRunning.current = false;
    setIsSending(false);
  };

  return (
    <form
      ref={form}
      // Never "get", because that would put the password in the address.
      method="post"
      noValidate
      aria-label={label}
      className="grid max-w-md grid-cols-1 gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {Object.entries(fields).map(([name, { label, type = "text", autoComplete, hint }]) => {
        const isShown = shown.includes(name);
        return (
          <FormField key={name} label={label} hint={hint} error={errors[name]}>
            {(control) => {
              const input = (
                <input
                  {...control}
                  name={name}
                  type={isShown ? "text" : type}
                  autoComplete={autoComplete}
                  {...(type !== "text" && { autoCapitalize: "none", spellCheck: false })}
                  className={INPUT}
                />
              );
              if (type !== "password") return input;
              return (
                <div className="flex flex-wrap gap-2">
                  <div className="min-w-0 flex-[1_1_11rem]">{input}</div>
                  <Button
                    onClick={() => {
                      setShown(isShown ? shown.filter((one) => one !== name) : [...shown, name]);
                    }}
                  >
                    {isShown ? "Hide password" : "Show password"}
                    {passwords.length > 1 && <span className="sr-only">: {label}</span>}
                  </Button>
                </div>
              );
            }}
          </FormField>
        );
      })}
      {children}
      <div role="alert">{failure !== null && <Notice tone="bad">{failure}</Notice>}</div>
      <div className="flex flex-wrap gap-2.5">
        <Button type="submit" tone="solid" blocked={isSending}>
          {isSending ? busy : button}
        </Button>
        {otherButton}
      </div>
    </form>
  );
}

/** What a password manager needs to know whose password this is. */
export const Username = ({ email }: { email: string }) => (
  <input type="text" autoComplete="username" value={email} readOnly hidden />
);

export const NEW_PASSWORD_HINT = "At least 10 characters. A few words together are easy to keep.";
