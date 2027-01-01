// @vitest-environment happy-dom
// The phone update UI, rendered over the REAL store (androidUpdate.ts) with a
// fake native side behind `invoke`. Every state is reached the way the app
// reaches it — offer(), a status read, an action — never by poking the store.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => unknown>(),
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args?: Record<string, unknown>) =>
    Promise.resolve().then(() => h.invoke(cmd, args)),
}));

import { I18nProvider } from "../../i18n/I18nProvider";
import type { Locale } from "../../i18n";
import * as store from "../../store/androidUpdate";
import { RELEASES_PAGE_URL } from "../../store/updates";
import { THEMES } from "../../styles/tokens";
import { MobileBottomNav } from "../library/MobileBottomNav";
import { SettingsUpdateCard } from "./SettingsUpdateCard";
import { PILL_BOTTOM_PX, PILL_FACE_BOTTOM_PX, PILL_FACE_HEIGHT } from "./parts";
import { ManualUpdateBanner, UpdatePill } from "./UpdatePill";
import { NoticeHost } from "../notices/NoticeHost";
import { UpdateNotices, UpdateSheet } from "./UpdateSheet";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

interface Fake {
  /** install_source rejects (Kotlin threw): the manual channel. */
  sourceFails?: boolean;
  /** While set, install_source waits for it. */
  sourceGate?: Promise<void>;
  /** fetch_apk_details rejects (GitHub unreachable). */
  apkFails?: boolean;
  installer: string;
  label: string;
  storeInstalled: boolean;
  status: Record<string, unknown>;
  metered: boolean;
}

const NOTES = {
  version: "0.6.0",
  date: "2026-10-15",
  highlight: {
    title: { en: "Make the library yours", ar: "اجعل المكتبة على ذوقك" },
    body: { en: "Four card styles", ar: "أربعة أنماط للبطاقة" },
  },
  items: [{ kind: "new", en: "In-app updates", ar: "تحديثات داخل التطبيق" }],
};

function fake(over: Partial<Fake> = {}): Fake {
  const f: Fake = {
    installer: "",
    label: "",
    storeInstalled: false,
    status: { state: "idle" },
    metered: false,
    ...over,
  };
  h.invoke.mockImplementation((cmd) => {
    switch (cmd) {
      case "install_source": {
        const json = () => {
          if (f.sourceFails) throw new Error("lookup failed");
          return JSON.stringify({
            installer: f.installer,
            label: f.label,
            storeInstalled: f.storeInstalled,
          });
        };
        return f.sourceGate ? f.sourceGate.then(json) : json();
      }
      case "android_update_status":
        return JSON.stringify({ bytes: 0, total: 0, error: null, ...f.status });
      case "fetch_release_notes":
        return { notes: NOTES };
      case "fetch_apk_details":
        if (f.apkFails) throw new Error("offline");
        return {
          url: "https://x/a.apk",
          sha256: "ab".repeat(32),
          size: 19230841,
        };
      case "android_network_metered":
        return f.metered;
      default:
        return null;
    }
  });
  return f;
}

let root: Root | null = null;

async function setup(f: Partial<Fake> = {}) {
  fake(f);
  store.configure({
    running: "0.5.3",
    skipped: undefined,
    pref: "ask",
    betas: true,
    saveSkipped: () => {},
  });
  await act(async () => {
    await store.offer({ version: "0.6.0" });
  });
}

async function render(node: React.ReactNode, locale: Locale = "en") {
  const el = document.createElement("div");
  el.dir = locale === "ar" ? "rtl" : "ltr";
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root?.render(<I18nProvider locale={locale}>{node}</I18nProvider>);
  });
}

const sheet = (locale: Locale = "en") =>
  render(<UpdateSheet theme={THEMES.sepia} />, locale);
const text = () => document.body.textContent ?? "";
const button = (label: string) =>
  [...document.querySelectorAll("button")].find((b) =>
    b.textContent?.includes(label),
  );

beforeEach(() => {
  store.__resetForTests();
  h.invoke.mockReset();
  document.body.innerHTML = "";
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

describe("UpdateSheet", () => {
  it("notes: highlight, the size to one decimal, and Skip this version", async () => {
    await setup();
    await sheet();
    await act(async () => store.openSheet("notes"));
    expect(text()).toContain("Make the library yours");
    expect(text()).toContain("In-app updates");
    expect(button("Update · 18.3 MB")).toBeTruthy();
    expect(button("Skip this version")).toBeTruthy();
    expect(button("Later")).toBeTruthy();
  });

  it("notes in Arabic: the Arabic copy and Arabic size label", async () => {
    await setup();
    await sheet("ar");
    await act(async () => store.openSheet("notes"));
    expect(text()).toContain("اجعل المكتبة على ذوقك");
    expect(button("تحديث · 18.3 م.ب")).toBeTruthy();
    expect(button("تخطَّ هذا الإصدار")).toBeTruthy();
  });

  it("installed by Obtainium: the primary updates here, not in Obtainium", async () => {
    await setup({
      installer: "dev.imranr.obtainium",
      label: "Obtainium",
      storeInstalled: true,
    });
    await sheet();
    await act(async () => store.openSheet("notes"));
    expect(button("Update · 18.3 MB")).toBeTruthy();
    expect(text()).not.toContain("Obtainium");
  });

  it("a beta is tagged and explained everywhere; a release is not", async () => {
    await setup();
    await render(<UpdatePill theme={THEMES.sepia} />);
    expect(document.querySelector("[data-beta-tag]")).toBeNull();
    await act(async () => store.offer({ version: "0.7.0-beta2" }));
    expect(document.querySelector("[data-beta-tag]")?.textContent).toBe("Beta");
    await act(async () => root?.unmount());
    await sheet();
    await act(async () => store.openSheet("notes"));
    expect(document.querySelector("h2 [data-beta-tag]")).toBeTruthy();
    expect(text()).toContain("This is a beta");
    expect(text()).toContain("deletes your library");
  });

  it("mobile: the warning with the size, and both choices", async () => {
    await setup({ metered: true });
    await sheet();
    await act(async () => store.openSheet("notes"));
    await act(async () => button("Update · 18.3 MB")?.click());
    expect(store.getState().sheet).toBe("mobile");
    expect(text()).toContain("You're on mobile data. This update is 18.3 MB.");
    expect(button("Wait for Wi-Fi")).toBeTruthy();
    const anyway = button("Update anyway");
    expect(anyway).toBeTruthy();
    await act(async () => anyway?.click());
    expect(h.invoke).toHaveBeenCalledWith(
      "android_update_start",
      expect.objectContaining({ version: "0.6.0", waitForUnmetered: false }),
    );
  });

  it("mobile: Wait for Wi-Fi starts a download that waits for unmetered", async () => {
    await setup({ metered: true });
    await sheet();
    await act(async () => store.openSheet("mobile"));
    await act(async () => button("Wait for Wi-Fi")?.click());
    expect(h.invoke).toHaveBeenCalledWith(
      "android_update_start",
      expect.objectContaining({ waitForUnmetered: true }),
    );
  });

  it("failed offline: dropped at 62% and Resume download", async () => {
    await setup({
      status: {
        state: "failed",
        version: "0.6.0",
        bytes: 62,
        total: 100,
        error: "offline",
      },
    });
    await sheet();
    await act(async () => store.openSheet("failed"));
    expect(text()).toContain("Your connection dropped at 62%");
    expect(button("Resume download")).toBeTruthy();
  });

  it("failed offline in Arabic", async () => {
    await setup({
      status: {
        state: "failed",
        version: "0.6.0",
        bytes: 62,
        total: 100,
        error: "offline",
      },
    });
    await sheet("ar");
    await act(async () => store.openSheet("failed"));
    expect(text()).toContain("انقطع الاتصال عند 62٪");
  });

  it("failed: each native code has its own sentence", async () => {
    const cases: [string, string][] = [
      ["checksum", "didn't match what was published"],
      ["signature", "isn't a Riwaq update for this install"],
      ["storage", "needs 18.3 MB free"],
      ["install", "Android couldn't install the update."],
    ];
    for (const [error, expected] of cases) {
      store.__resetForTests();
      document.body.innerHTML = "";
      await setup({
        status: { state: "failed", version: "0.6.0", error },
      });
      await sheet();
      await act(async () => store.openSheet("failed"));
      expect(text()).toContain(expected);
      expect(button("Try again")).toBeTruthy();
      await act(async () => root?.unmount());
      root = null;
    }
  });

  it("installing: the ready sheet still offers a tappable Install now", async () => {
    await setup({ status: { state: "installing", version: "0.6.0" } });
    await sheet();
    await act(async () => store.openSheet("ready"));
    const b = button("Install now");
    expect(b).toBeTruthy();
    expect(b?.disabled).toBe(false);
  });

  it("progress: bar, MB, Cancel and Hide", async () => {
    await setup({
      status: {
        state: "downloading",
        version: "0.6.0",
        bytes: 5_242_880,
        total: 19_230_841,
      },
    });
    await sheet();
    await act(async () => store.openSheet("progress"));
    expect(text()).toContain("Downloading 0.6.0…");
    expect(text()).toContain("5.0 of 18.3 MB");
    expect(document.querySelector('[role="progressbar"]')).toBeTruthy();
    expect(button("Cancel")).toBeTruthy();
    expect(button("Hide")).toBeTruthy();
  });

  it("the action buttons render in the sheet footer", async () => {
    // Pinned to the visible bottom at every snap, so "Update" is reachable
    // at the default height without expanding the notes first.
    await setup();
    await sheet();
    await act(async () => store.openSheet("notes"));
    const footer = document.querySelector("[data-sheet-footer]");
    const later = button("Later");
    expect(later).toBeTruthy();
    expect(footer?.contains(later ?? null)).toBe(true);
  });
});

describe("UpdatePill", () => {
  it("available: a polite button that opens the notes", async () => {
    await setup();
    await render(<UpdatePill theme={THEMES.sepia} />);
    const pill = button("Update available · 0.6.0");
    expect(pill).toBeTruthy();
    expect(pill?.querySelector('[aria-live="polite"]')).toBeTruthy();
    await act(async () => pill?.click());
    expect(store.getState().sheet).toBe("notes");
  });

  // happy-dom drops env() from inline styles, so the offset itself is checked
  // in the screenshot pass; this pins which placement each layout gets.
  it("sits above the bottom bar on the phone, near the edge on a wide layout", async () => {
    await setup();
    await render(<UpdatePill theme={THEMES.sepia} />);
    expect(document.querySelector("button")?.dataset.layout).toBe("mobile");
    await act(async () => root?.unmount());
    document.body.innerHTML = "";
    await render(<UpdatePill theme={THEMES.sepia} layout="desktop" />);
    expect(document.querySelector("button")?.dataset.layout).toBe("desktop");
  });

  // Task 14: on the tablet layout the pill was centred on the WINDOW, so it
  // sat off-centre over the content pane beside the sidebar. It is anchored
  // to the inline-end edge instead (logical, so RTL puts it on the left).
  it("on a wide layout, anchors to the inline-end edge, not the window centre", async () => {
    await setup();
    await render(<UpdatePill theme={THEMES.sepia} layout="desktop" />);
    const st = (document.querySelector("button") as HTMLElement).style;
    expect(st.insetInlineEnd).toBe("24px");
    expect(st.left).toBe("");
    expect(st.transform).toBe("");
    await act(async () => root?.unmount());
    document.body.innerHTML = "";
    await render(<UpdatePill theme={THEMES.sepia} />);
    const phone = (document.querySelector("button") as HTMLElement).style;
    expect(phone.left).toBe("50%");
  });

  // User request: smaller visible pill, lifted clear of the bottom bar, with
  // the tap area unchanged and the update toasts at the same height.
  it("phone: a 44px hit area around a 36px face, lifted clear of the bar, toasts level", async () => {
    await setup();
    await render(<UpdatePill theme={THEMES.sepia} />);
    const btn = document.querySelector("button") as HTMLElement;
    expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    const face = btn.querySelector("[data-pill-face]") as HTMLElement;
    expect(face.style.height).toBe(`${PILL_FACE_HEIGHT}px`);
    expect(PILL_FACE_HEIGHT).toBeLessThan(44);
    expect(btn.style.background).toBe("transparent");
    expect(btn.style.boxShadow).toBe("");
    // happy-dom drops env() from inline styles: the offsets are pinned by
    // the constants the component and the toast both read.
    // MobileBottomNav renders 75px tall; the face's bottom edge sits 20px
    // above it (measured in the browser pass).
    expect(PILL_FACE_BOTTOM_PX).toBe(75 + 20);
    expect(PILL_FACE_BOTTOM_PX).toBe(
      PILL_BOTTOM_PX + (44 - PILL_FACE_HEIGHT) / 2,
    );
  });

  it("is absent when the offered APK could not be verified (no checksum, no offer)", async () => {
    // fetch_apk_details fails when SHA256SUMS has no APK line or the HEAD
    // fails: an in-app update that cannot be verified is not offered.
    await setup({ apkFails: true });
    await render(<UpdatePill theme={THEMES.sepia} />);
    expect(document.querySelector("button")).toBeNull();
  });

  it("is absent for a store-managed install", async () => {
    await setup({
      installer: "org.fdroid.fdroid",
      label: "F-Droid",
      storeInstalled: true,
    });
    await render(<UpdatePill theme={THEMES.sepia} />);
    expect(document.querySelector("button")).toBeNull();
  });
});

describe("UpdateNotices", () => {
  it("Later shows the Settings toast; Skip offers Undo", async () => {
    await setup();
    await render(
      <>
        <UpdateNotices />
        <NoticeHost theme={THEMES.sepia} layout="mobile" />
      </>,
    );
    await act(async () => store.later());
    expect(text()).toContain("It'll wait for you in Settings → About.");
    expect(button("Show")).toBeTruthy();
    await act(async () => {
      await store.skip("0.6.0");
    });
    expect(text()).toContain("Riwaq won't remind you about 0.6.0.");
    await act(async () => button("Undo")?.click());
    expect(store.getState().skipped).toBeUndefined();
  });

  it("a second Later restarts the toast's timer", async () => {
    await setup();
    await render(
      <>
        <UpdateNotices />
        <NoticeHost theme={THEMES.sepia} layout="mobile" />
      </>,
    );
    vi.useFakeTimers();
    try {
      const later = "It'll wait for you in Settings → About.";
      await act(async () => store.later());
      await act(async () => vi.advanceTimersByTime(4000));
      // Same kind again (Show → Later): a new toast, not "no change".
      await act(async () => store.later());
      await act(async () => vi.advanceTimersByTime(4000));
      expect(text()).toContain(later);
      await act(async () => vi.advanceTimersByTime(3500));
      expect(text()).not.toContain(later);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("MobileBottomNav profile dot", () => {
  const nav = () =>
    render(
      <MobileBottomNav
        theme={THEMES.sepia}
        importing={false}
        tab="all"
        shelvesActive={false}
        onOpenShelves={() => {}}
        onSetStore={() => {}}
        onOpenQueue={() => {}}
        onImport={() => {}}
        onOpenProfile={() => {}}
        current="library"
        homeTab="library"
        onGoLibrary={() => {}}
      />,
    );

  it("marks Profile while an update waits", async () => {
    await setup();
    await nav();
    expect(
      document.querySelector('[aria-label="Profile, update available"]'),
    ).toBeTruthy();
    expect(document.querySelector("[data-update-dot]")).toBeTruthy();
  });

  it("no dot without an offer", async () => {
    await nav();
    expect(document.querySelector('[aria-label="Profile"]')).toBeTruthy();
    expect(document.querySelector("[data-update-dot]")).toBeNull();
  });
});

describe("SettingsUpdateCard", () => {
  const card = (onOpenUrl = vi.fn()) =>
    render(<SettingsUpdateCard theme={THEMES.sepia} onOpenUrl={onOpenUrl} />);

  it("pending offer: version, date, size, summary, See what's new, Update", async () => {
    await setup();
    await card();
    expect(text()).toContain("Riwaq 0.6.0 is available");
    expect(text()).toContain("2026-10-15 · 18.3 MB");
    expect(text()).toContain("Make the library yours");
    await act(async () => button("See what's new")?.click());
    expect(store.getState().sheet).toBe("notes");
    expect(button("Update · 18.3 MB")).toBeTruthy();
  });

  it("hidden once the version is skipped", async () => {
    await setup();
    await act(async () => {
      await store.skip("0.6.0");
    });
    await card();
    expect(text()).not.toContain("Riwaq 0.6.0 is available");
  });

  it("unverifiable offer: says so and links to GitHub instead of Update", async () => {
    await setup({ apkFails: true });
    const onOpenUrl = vi.fn();
    await card(onOpenUrl);
    expect(text()).toContain("Riwaq 0.6.0 is available");
    expect(text()).toContain("Couldn't verify this update.");
    expect(button("Update")).toBeUndefined();
    await act(async () => button("Download from GitHub")?.click());
    expect(onOpenUrl).toHaveBeenCalledWith(RELEASES_PAGE_URL);
  });

  it("managed with the store installed: who updates it, and Open store", async () => {
    await setup({
      installer: "org.fdroid.fdroid",
      label: "F-Droid",
      storeInstalled: true,
    });
    await card();
    expect(text()).toContain("Updates for this install come from F-Droid.");
    await act(async () => button("Open F-Droid")?.click());
    expect(h.invoke).toHaveBeenCalledWith("open_store", {
      pkg: "org.fdroid.fdroid",
    });
  });

  it("managed, store gone, no label: your app store, and GitHub", async () => {
    await setup({
      installer: "com.aurora.store",
      label: "",
      storeInstalled: false,
    });
    const onOpenUrl = vi.fn();
    await card(onOpenUrl);
    expect(text()).toContain(
      "Updates for this install come from your app store.",
    );
    await act(async () => button("Download from GitHub")?.click());
    expect(onOpenUrl).toHaveBeenCalled();
  });
});

describe("channel loading (no offer needed)", () => {
  it("managed: the Settings line shows with no update offered", async () => {
    fake({
      installer: "org.fdroid.fdroid",
      label: "F-Droid",
      storeInstalled: true,
    });
    await act(async () => {
      await store.loadChannel();
    });
    expect(store.getState().offer).toBeNull();
    await render(
      <SettingsUpdateCard theme={THEMES.sepia} onOpenUrl={() => {}} />,
    );
    expect(text()).toContain("Updates for this install come from F-Droid.");
  });

  it("reads install_source once, however often it is asked", async () => {
    fake();
    await act(async () => {
      await Promise.all([store.loadChannel(), store.loadChannel()]);
      await store.offer({ version: "0.6.0" });
    });
    expect(
      h.invoke.mock.calls.filter(([c]) => c === "install_source"),
    ).toHaveLength(1);
  });
});

describe("ManualUpdateBanner (Android, install source unknown)", () => {
  const info = { version: "0.6.0", channel: "manual" as const };
  const banner = () =>
    render(
      <ManualUpdateBanner
        info={info}
        theme={THEMES.sepia}
        onDismiss={() => {}}
      />,
    );

  it("a failed lookup is the manual channel: the old release-page banner", async () => {
    await setup({ sourceFails: true });
    expect(store.getState().channel).toEqual({ kind: "manual" });
    await banner();
    expect(text()).toContain("Riwaq 0.6.0 is available");
    expect(button("Download")).toBeTruthy();
  });

  it("nothing while the lookup is still out, and no pill either", async () => {
    let open!: () => void;
    const sourceGate = new Promise<void>((r) => {
      open = r;
    });
    fake({ sourceGate });
    store.configure({
      running: "0.5.3",
      skipped: undefined,
      pref: "ask",
      betas: true,
      saveSkipped: () => {},
    });
    let pending!: Promise<void>;
    await act(async () => {
      pending = store.offer({ version: "0.6.0" });
    });
    expect(store.getState().channel).toBeNull();
    await banner();
    await render(<UpdatePill theme={THEMES.sepia} />);
    expect(text()).not.toContain("0.6.0");
    await act(async () => {
      open();
      await pending;
    });
  });

  it("an in-app install never gets the banner", async () => {
    await setup();
    await banner();
    expect(text()).not.toContain("Riwaq 0.6.0 is available");
  });
});

describe("failure and live-region details", () => {
  it("APK details unreachable: the offline copy with no percentage", async () => {
    await setup({ apkFails: true });
    await sheet();
    await act(async () => {
      await store.startDownload({ allowMetered: true });
    });
    expect(store.getState().sheet).toBe("failed");
    expect(text()).toContain("Couldn't reach GitHub.");
    expect(text()).not.toContain("dropped at");
    expect(button("Try again")).toBeTruthy();
  });

  it("polls do not re-announce: no percentage or MB inside a live region", async () => {
    await setup({
      status: {
        state: "downloading",
        version: "0.6.0",
        bytes: 5_242_880,
        total: 19_230_841,
      },
    });
    await render(
      <>
        <UpdatePill theme={THEMES.sepia} />
        <UpdateSheet theme={THEMES.sepia} />
      </>,
    );
    await act(async () => store.openSheet("progress"));
    expect(text()).toContain("Downloading · 27%");
    expect(text()).toContain("5.0 of 18.3 MB");
    const live = [...document.querySelectorAll('[aria-live="polite"]')]
      .map((e) => e.textContent ?? "")
      .join("|");
    expect(live).not.toMatch(/\d+%/);
    expect(live).not.toContain("of 18.3 MB");
  });
});
