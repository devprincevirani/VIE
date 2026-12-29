import { LoginPage } from "../features/accounts/login-page";
import { definePage } from "../kit";

export default definePage({
  path: "/login",
  title: "Log in",
  description: "Log in to VIE.",
  blocks: [<LoginPage />],
});
