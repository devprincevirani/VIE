import { PasswordPage } from "../features/accounts/password-page";
import { definePage } from "../kit";

export default definePage({
  path: "/password",
  title: "Change password",
  description: "Choose a new password for your account.",
  intro: "VIE then logs you out everywhere else.",
  blocks: [<PasswordPage />],
});
