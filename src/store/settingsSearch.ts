// What is typed in the settings search. Shared because on desktop the box is in
// the sidebar and the results are on the page.

import { createStore } from "./updateStore";

export const settingsSearch = createStore(() => ({ query: "" }));
