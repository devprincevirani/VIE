import type { AnalysisSummary, Image } from "@vie/contracts";
import { expect, it } from "vitest";
import { compareLink, groupByPhoto, type Photo, printOf } from "./group-by-photo";

const summary = (id: string, changes: Partial<AnalysisSummary> = {}): AnalysisSummary => ({
  id,
  status: "completed",
  ai: "local",
  ai_name: "Local AI",
  created_at: "2026-12-26T10:00:00.000Z",
  finished_at: "2026-12-26T10:01:00.000Z",
  error: null,
  image_id: `photo-${id}`,
  object_count: 3,
  profile_name: "Renovation",
  task: "detect",
  ...changes,
});
const image: Image = {
  id: "0199a3c1-2222-7aaa-8bbb-000000000001",
  status: "ready",
  file_name: "image.jpg",
  width: 1200,
  height: 800,
  rejected_reason: null,
  display_url: "/files/display.jpg",
  thumbnail_url: "/files/thumbnail.jpg",
  created_at: "2026-12-26T10:00:00.000Z",
};
const ids = (analyses: AnalysisSummary[], photos: Record<string, Photo>) =>
  groupByPhoto(analyses, new Map(Object.entries(photos))).map((group) => group.map(({ id }) => id));

it("puts uploads with the same picture together, in the order of the list", () => {
  expect(
    ids([summary("a"), summary("b"), summary("c")], {
      "photo-a": { image, print: "one" },
      "photo-b": { image, print: "two" },
      "photo-c": { image, print: "one" },
    }),
  ).toEqual([["a", "c"], ["b"]]);
});

it("puts results of one upload together before the picture is known", () => {
  const photos = { same: { image, print: null }, other: { image, print: null } };
  const list = [
    summary("a", { image_id: "same" }),
    summary("b", { image_id: "same" }),
    summary("c", { image_id: "other" }),
  ];
  expect(ids(list, photos)).toEqual([["a", "b"], ["c"]]);
});

it("keeps deleted and unknown photos apart", () => {
  const list = [
    summary("a", { image_id: "gone" }),
    summary("b", { image_id: "gone" }),
    summary("c", { image_id: "unknown" }),
    summary("d", { image_id: "unknown" }),
  ];
  expect(ids(list, { gone: { image: null, print: null } })).toEqual([["a"], ["b"], ["c"], ["d"]]);
});

it("compares at most four finished results", () => {
  expect(compareLink([summary("a"), summary("b", { status: "failed" })])).toBeNull();
  expect(compareLink(["a", "b", "c", "d", "e"].map((id) => summary(id)))).toBe(
    "/compare?ids=a,b,c,d",
  );
});

it("compares only results of the same template", () => {
  const damage = { task: "extract", profile_name: "Vehicle damage" } as const;
  const shelf = { task: "extract", profile_name: "Shop shelf" } as const;
  expect(compareLink([summary("a"), summary("b", damage), summary("c", shelf)])).toBeNull();
  // A person can call their own template "Renovation" too.
  expect(
    compareLink([summary("a"), summary("b", { ...damage, profile_name: "Renovation" })]),
  ).toBeNull();
  // The first template with two finished results, also when another one is higher in the list.
  expect(
    compareLink([
      summary("a", shelf),
      summary("b", damage),
      summary("c"),
      summary("d", { ...shelf, status: "failed" }),
      summary("e", damage),
      summary("f"),
    ]),
  ).toBe("/compare?ids=b,e");
});

it("puts results of different templates on one card", () => {
  const list = [
    summary("a", { image_id: "same" }),
    summary("b", {
      image_id: "same",
      task: "extract",
      profile_name: "Shop shelf",
      object_count: 0,
    }),
  ];
  expect(ids(list, { same: { image, print: "one" } })).toEqual([["a", "b"]]);
});

it("gives the same print only for the same bytes", () => {
  expect(printOf(new Uint8Array([1, 2, 3]))).toBe(printOf(new Uint8Array([1, 2, 3])));
  expect(printOf(new Uint8Array([1, 2, 3]))).not.toBe(printOf(new Uint8Array([3, 2, 1])));
});
