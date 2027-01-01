// release-notes/<v>.json → markdown for the GitHub release body.
//
// One section in English, then the same one in Arabic. Each is a short list of
// what is new, one row of screenshots, and the improvements and fixes folded
// away. A cover at docs/assets/releases/<v>.png goes on top when there is one.
import { existsSync, readFileSync } from "node:fs";

const v = process.argv[2]?.replace(/^v/, "");
const n = JSON.parse(readFileSync(`release-notes/${v}.json`, "utf8"));
const LABELS = {
  en: {
    heading: "English",
    rest: "Improvements and fixes",
    improved: "Improved",
    fixed: "Fixed",
  },
  ar: {
    heading: "العربية",
    rest: "التحسينات والإصلاحات",
    improved: "تحسينات",
    fixed: "إصلاحات",
  },
};
// One row for each language. Phone screenshots, because they share one shape
// and so line up; docs/screenshots is retaken for each release.
const SHOTS = {
  en: ["05-read-aloud", "06-profile", "04-quote", "07-search-all"],
  ar: ["10-library-ar", "02-reader", "11-reader-dark"],
};
const repo = process.env.GITHUB_REPOSITORY ?? "TheMostafaOsamaDev/Riwaq-Reader";

/** A file of this repository, as the tagged commit has it. */
const atTag = (path) =>
  `https://raw.githubusercontent.com/${repo}/v${v}/${path}`;

/** The screenshots that exist, side by side on one line. */
function shots(lang) {
  return SHOTS[lang]
    .map((name) => `docs/screenshots/mobile/${name}.png`)
    .filter((path) => existsSync(path))
    .map((path) => `<img src="${atTag(path)}" alt="" width="23%">`)
    .join(" ");
}

/** One language's notes, as lines of markdown. */
function section(lang) {
  const L = LABELS[lang];
  const features = [n.highlight, ...(n.stories ?? [])].filter(Boolean);
  const of = (kind) =>
    n.items.filter((i) => i.kind === kind).map((i) => `- ${i[lang]}`);
  const out = [`## ${L.heading}`, ""];
  // First, above everything: the release body is the only place a copy that
  // cannot reach this release will ever be read from.
  if (n.installNote) out.push(`> ⚠️ ${n.installNote[lang]}`, "");
  out.push(
    ...features.map((f) => `- **${f.title[lang]}.** ${f.body[lang]}`),
    ...of("new"),
    "",
  );
  const row = shots(lang);
  if (row) out.push(row, "");
  const rest = ["improved", "fixed"].flatMap((kind) => {
    const lines = of(kind);
    return lines.length ? [`### ${L[kind]}`, "", ...lines, ""] : [];
  });
  if (rest.length)
    out.push(
      "<details>",
      `<summary><b>${L.rest}</b></summary>`,
      "",
      ...rest,
      "</details>",
      "",
    );
  return out;
}

const out = ["<!-- riwaq-notes -->"];
const cover = `docs/assets/releases/${v}.png`;
if (existsSync(cover)) out.push(`![Riwaq ${v}](${atTag(cover)})`, "");
out.push(
  ...section("en"),
  "---",
  "",
  '<div dir="rtl">',
  "",
  ...section("ar"),
  "</div>",
);

process.stdout.write(`${out.join("\n")}\n`);
