// INFO: the AI tab's route. It exists only because a tab trigger needs a route: the tab is never selected (it opens the chat), so a link that lands here goes to the home.
import { Redirect } from "expo-router";

export default function AiTab() {
  return <Redirect href="/" />;
}
