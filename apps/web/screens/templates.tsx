import { OnlyForAdmins } from "../features/accounts/only-for-admins";
import { TemplatesPage } from "../features/templates/templates-page";
import { definePage } from "../kit";
import { ButtonLink } from "../ui/button";

const description = "Choose what VIE looks for in a photo, and which JSON you get back.";

export default definePage({
  path: "/templates",
  title: "Templates",
  description,
  menu: { group: "Set up", icon: "form", order: 2 },
  intro: description,
  actions: (
    <OnlyForAdmins>
      <ButtonLink tone="solid" icon="plus" href="/templates/new">
        New template
      </ButtonLink>
    </OnlyForAdmins>
  ),
  blocks: [<TemplatesPage />],
});
