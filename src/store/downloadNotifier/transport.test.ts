import { beforeEach, expect, it, vi } from "vitest";

const invoke = vi.fn();
const sendNotification = vi.fn();
let os = "linux";
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/window", () => ({}));
vi.mock("@tauri-apps/plugin-os", () => ({ platform: () => os }));
vi.mock("@tauri-apps/plugin-notification", () => ({ sendNotification }));

const done = { title: "Done", body: "3 books", progress: 1, max: 1 };

async function push(on: string, ongoing = false) {
  os = on;
  vi.resetModules();
  const { pushDownloadNotification } = await import("./transport");
  await pushDownloadNotification({ ...done, ongoing });
}

beforeEach(() => {
  invoke.mockReset();
  sendNotification.mockReset();
});

it("sends its own notification on Linux, where the plugin's panics", async () => {
  invoke.mockResolvedValue(true);
  await push("linux");
  expect(invoke).toHaveBeenCalledWith("notify_linux", {
    title: "Done",
    body: "3 books",
  });
  expect(sendNotification).not.toHaveBeenCalled();
});

it("leaves the other desktops to the plugin", async () => {
  await push("macos");
  expect(invoke).not.toHaveBeenCalled();
  expect(sendNotification).toHaveBeenCalledOnce();
});

it("says nothing while work is still going on", async () => {
  await push("linux", true);
  expect(invoke).not.toHaveBeenCalled();
});
