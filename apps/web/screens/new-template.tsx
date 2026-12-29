import { Suspense } from "react";
import { NewTemplate } from "../features/templates/new-template";
import { definePage } from "../kit";
import { Loading } from "../ui/page";

export default definePage({
  path: "/templates/new",
  title: "New template",
  description: "Write what the AI should do, and design the JSON that you get back.",
  forAdmins: true,
  intro: "Say what the AI should do, and show what the answer should look like.",
  blocks: [
    // It reads the address, which only the browser knows.
    <Suspense fallback={<Loading />}>
      <NewTemplate />
    </Suspense>,
  ],
});
