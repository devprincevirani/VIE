import { SetupPage } from "../features/accounts/setup-page";
import { definePage } from "../kit";

export default definePage({
  path: "/setup",
  title: "Make the admin account",
  description: "The first account of this VIE.",
  intro: "This is the first account of this VIE. An admin can do everything, and adds the others.",
  blocks: [<SetupPage />],
});
