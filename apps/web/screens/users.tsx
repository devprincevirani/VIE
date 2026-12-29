import { UsersPage } from "../features/accounts/users-page";
import { definePage } from "../kit";

export default definePage({
  path: "/users",
  title: "Users",
  description: "Who can log in to this VIE, and what each person may do.",
  menu: { group: "Set up", icon: "people", order: 3 },
  ownTitle: true,
  forAdmins: true,
  blocks: [<UsersPage />],
});
