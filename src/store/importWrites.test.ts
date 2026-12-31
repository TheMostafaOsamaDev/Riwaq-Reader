// On Android the fs plugin's writes turn every byte into a JSON number on the
// page's thread: importing a long novel froze a Galaxy A73 for 7 seconds. The
// book's text and pictures must go by the routes that carry strings.
import { beforeEach, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => vi.fn(async (_path: string) => {}));
const sent: { cmd: string; path: string; body: unknown }[] = [];
let os = "android";

vi.mock("@tauri-apps/plugin-os", () => ({ platform: () => os }));
vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 1 },
  exists: async () => true,
  mkdir: async () => {},
  readTextFile: async () => "{}",
  readFile: async () => new Uint8Array(),
  writeTextFile: plugin,
  writeFile: plugin,
  remove: async () => {},
  rename: async () => {},
  readDir: async () => [],
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: async () => null }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/path", () => ({
  appDataDir: async () => "/app",
  join: async (...p: string[]) => p.join("/"),
}));
vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (p: string) => p,
  invoke: async (cmd: string, a: Record<string, unknown>) => {
    sent.push({ cmd, path: String(a.path), body: a.text ?? a.data });
    return null;
  },
}));
vi.mock("./legacyRoot", () => ({ migrateLegacyRoot: async () => {} }));

import { commitDocxBook } from "./fixedImport";

const importWord = () =>
  commitDocxBook({
    html: "<p>نص</p>",
    images: [{ href: "images/img-001.png", bytes: new Uint8Array([0, 255]) }],
    dir: "rtl",
    title: "T",
    author: "",
    outline: [],
    cover: { ext: "png", bytes: new Uint8Array([1, 2]) } as never,
  });

beforeEach(() => {
  plugin.mockClear();
  sent.length = 0;
});

it("sends no byte array through the plugin on Android", async () => {
  os = "android";
  await importWord();
  expect(plugin).not.toHaveBeenCalled();
  const to = (end: string) => sent.find((s) => s.path.endsWith(end));
  expect(to("content.html")?.body).toBe("<p>نص</p>");
  expect(to("img-001.png")).toMatchObject({
    cmd: "write_chunk_b64",
    body: "AP8=",
  });
  expect(to("cover.png")?.body).toBe("AQI=");
});

it("keeps the plugin's direct route for pictures elsewhere", async () => {
  os = "linux";
  await importWord();
  expect(plugin.mock.calls.map((c) => c[0].split("/").pop())).toContain(
    "img-001.png",
  );
  expect(sent.some((s) => s.cmd === "write_chunk_b64")).toBe(false);
});
