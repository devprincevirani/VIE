import type { Problem } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Schema } from "../lib/api";
import { FormBlock, type FormSchema } from "./form-block";
import { RowsBlock } from "./list-block";
import type { ListAnswer } from "./use-list";

interface Thing {
  id: string;
  name: string;
}
const THINGS = "/api/v1/things";
const trusted = <T,>(): Schema<T> => ({
  safeParse: (value) => ({ success: true, data: value as T }),
});

/** Like a schema from the contracts: both fields are needed, and they may not be the same. */
const body: FormSchema = {
  safeParse: (value) => {
    const { name, key } = value as { name: string; key: string };
    const issues = [
      ...(name ? [] : [{ path: ["name"], message: "Write a name." }]),
      ...(name.length > 1 ? [] : [{ path: ["name"], message: "The name is too short." }]),
      ...(key ? [] : [{ path: ["key"], message: "Write a key." }]),
      ...(name && name === key ? [{ path: [], message: "Name and key are the same." }] : []),
    ];
    return issues.length > 0
      ? { success: false, error: { issues } }
      : { success: true, data: { name, key } };
  },
};

let things: Thing[];
let sent: unknown[];
/** What the API answers to the form. */
let answer: () => Response | Promise<Response>;

beforeEach(() => {
  things = [];
  sent = [];
  answer = () => {
    things = [{ id: "new", name: "Lamp" }];
    return Response.json(things[0], { status: 201 });
  };
  vi.stubGlobal("fetch", (_path: string, { method, body: text }: RequestInit) => {
    if (method === "GET") return Promise.resolve(Response.json({ items: things }));
    sent.push(JSON.parse(text as string));
    return Promise.resolve(answer());
  });
  render(
    <>
      <FormBlock
        title="Add a thing"
        to={THINGS}
        body={body}
        answer={trusted<Thing>()}
        fields={{ name: { label: "Name", hint: "Any name" }, key: { label: "Key", secret: true } }}
        button="Add"
        done="The thing was added."
      />
      <RowsBlock
        from={THINGS}
        schema={trusted<ListAnswer<Thing>>()}
        columns={{ name: "Name" }}
        empty={{ text: "Nothing yet" }}
      />
    </>,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const fill = (values: Record<string, string>) => {
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(field(label), { target: { value } });
  }
};
const press = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await settle();
};
const problem = (changes: Partial<Problem>) =>
  Response.json(
    {
      type: "about:blank",
      title: "Not valid",
      status: 400,
      code: "invalid_request",
      detail: "Some fields are not valid.",
      request_id: "req-1",
      ...changes,
    } satisfies Problem,
    { status: 400 },
  );
const errorOf = (label: string) => {
  const ids = field(label).getAttribute("aria-describedby")?.split(" ") ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent);
};
const alerts = () =>
  screen
    .getAllByRole("alert")
    .map(({ textContent }) => textContent)
    .join("");

it("says what is wrong at each field, and sends nothing", async () => {
  await press();
  expect(errorOf("Name")).toEqual(["Write a name.", "Any name"]);
  expect(errorOf("Key")).toEqual(["Write a key.", ""]);
  expect(field("Name").getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(field("Name"));

  fill({ Name: "Lamp" });
  await press();
  expect(errorOf("Name")).toEqual(["", "Any name"]);
  expect(document.activeElement).toBe(field("Key"));
  expect(sent).toEqual([]);
});

it("shows a problem that belongs to no field", async () => {
  fill({ Name: "Lamp", Key: "Lamp" });
  await press();
  expect(alerts()).toBe("Name and key are the same.");
  expect(sent).toEqual([]);
});

it("shows what Core says about a field at that field", async () => {
  answer = () => problem({ errors: [{ path: "key", message: "This key does not work." }] });
  fill({ Name: "Lamp", Key: "secret" });
  await press();
  expect(errorOf("Key")[0]).toBe("This key does not work.");
  expect(document.activeElement).toBe(field("Key"));
  expect(alerts()).toBe("");
  // The person does not have to write it again.
  expect(field("Name").value).toBe("Lamp");
});

it("shows what Core says about the whole form, and when nothing answers", async () => {
  answer = () => problem({ status: 409, code: "conflict", detail: "This thing is there already." });
  fill({ Name: "Lamp", Key: "secret" });
  await press();
  expect(alerts()).toBe("This thing is there already.");

  answer = () => Promise.reject(new TypeError("Failed to fetch"));
  await press();
  expect(alerts()).toContain("VIE cannot be reached.");
});

it("sends once for two fast presses", async () => {
  let arrive: (response: Response) => void = () => undefined;
  answer = () => new Promise((resolve) => (arrive = resolve));
  fill({ Name: "Lamp", Key: "secret" });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  const button = screen.getByRole("button", { name: "Saving…" });
  fireEvent.click(button);
  await settle();
  expect(button.getAttribute("aria-disabled")).toBe("true");
  expect(sent).toEqual([{ name: "Lamp", key: "secret" }]);

  arrive(Response.json({ id: "new", name: "Lamp" }, { status: 201 }));
  await settle();
  expect(sent).toHaveLength(1);
});

it("says that it worked, is empty again, and the list on the page has the new item", async () => {
  await settle();
  expect(screen.getByText("Nothing yet")).toBeTruthy();
  fill({ Name: "Lamp", Key: "secret" });
  await press();
  await settle();
  expect(screen.getByRole("status").textContent).toBe("The thing was added.");
  expect(field("Name").value).toBe("");
  expect(field("Key").type).toBe("password");
  expect(screen.getByRole("listitem").textContent).toBe("Name: Lamp");
});
