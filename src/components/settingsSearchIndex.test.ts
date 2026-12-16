// The settings search index must reach controls that sit behind a
// disclosure (Personalize, Diagnostics). Those are modelled as a container
// entry with `children`; flattenEntriesForSearch substitutes the children
// for the container so a query like "reader bar" still finds them.
import { describe, expect, it } from "vitest";
import { flattenEntriesForSearch, type SettingEntry } from "./SettingsSection";

const leaf = (id: string, label: string): SettingEntry => ({
  id,
  label,
  node: null,
});

describe("flattenEntriesForSearch", () => {
  it("replaces a disclosure container with its children", () => {
    const entries: SettingEntry[] = [
      leaf("theme", "Theme"),
      {
        id: "personalize",
        label: "Personalize the app",
        node: null,
        children: [
          leaf("homeBar", "Home bar"),
          leaf("readerBar", "Reader bar"),
        ],
      },
    ];
    const flat = flattenEntriesForSearch(entries).map((e) => e.id);
    // The container itself is gone; its children take its place.
    expect(flat).toEqual(["theme", "homeBar", "readerBar"]);
  });

  it("makes a nested control findable by its own label", () => {
    const entries: SettingEntry[] = [
      {
        id: "personalize",
        label: "Personalize the app",
        node: null,
        children: [leaf("readerBar", "Reader bar")],
      },
    ];
    const q = "reader bar";
    const hit = flattenEntriesForSearch(entries).filter((e) =>
      e.label.toLowerCase().includes(q),
    );
    expect(hit.map((e) => e.id)).toEqual(["readerBar"]);
  });

  it("recurses through nested disclosures", () => {
    const entries: SettingEntry[] = [
      {
        id: "outer",
        label: "Outer",
        node: null,
        children: [
          {
            id: "inner",
            label: "Inner",
            node: null,
            children: [leaf("deep", "Deep setting")],
          },
        ],
      },
    ];
    expect(flattenEntriesForSearch(entries).map((e) => e.id)).toEqual(["deep"]);
  });

  it("leaves plain entries untouched", () => {
    const entries = [leaf("a", "A"), leaf("b", "B")];
    expect(flattenEntriesForSearch(entries)).toEqual(entries);
  });

  it("treats an empty children array as a leaf (keeps the entry)", () => {
    const entries: SettingEntry[] = [
      { id: "x", label: "X", node: null, children: [] },
    ];
    expect(flattenEntriesForSearch(entries).map((e) => e.id)).toEqual(["x"]);
  });
});
