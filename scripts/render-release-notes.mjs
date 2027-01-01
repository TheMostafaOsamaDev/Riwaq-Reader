// release-notes/<v>.json → markdown for the GitHub release body.
//
// One section in English, then the same one in Arabic, both open. The
// highlight and the stories are shown with their pictures; everything else is
// a list. A cover at docs/assets/releases/<v>.png goes on top when there is
// one.
import { existsSync, readFileSync } from "node:fs";

const v = process.argv[2]?.replace(/^v/, "");
const n = JSON.parse(readFileSync(`release-notes/${v}.json`, "utf8"));
const LABELS = {
  en: {
    heading: "English",
    new: "New",
    alsoNew: "Also new",
    improved: "Improved",
    fixed: "Fixed",
  },
  ar: {
    heading: "العربية",
    new: "جديد",
    alsoNew: "وجديد أيضًا",
    improved: "تحسينات",
    fixed: "إصلاحات",
  },
};
const repo = process.env.GITHUB_REPOSITORY ?? "TheMostafaOsamaDev/Riwaq-Reader";

/** A file of this repository, as the tagged commit has it. */
const atTag = (path) =>
  `https://raw.githubusercontent.com/${repo}/v${v}/${path}`;

const attr = (s) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

/** The highlight or a story: a heading, its text and its picture. */
function feature(f, lang) {
  const out = [`### ${f.title[lang]}`, "", f.body[lang], ""];
  if (f.image)
    out.push(
      `<img src="${atTag(`release-notes/img/${f.image}`)}" alt="${attr(f.title[lang])}" width="480">`,
      "",
    );
  return out;
}

/** One language's notes, as lines of markdown. */
function section(lang) {
  const L = LABELS[lang];
  const out = [`## ${L.heading}`, ""];
  // First, above everything: the release body is the only place a copy that
  // cannot reach this release will ever be read from.
  if (n.installNote) out.push(`> ⚠️ ${n.installNote[lang]}`, "");
  const features = [n.highlight, ...(n.stories ?? [])].filter(Boolean);
  for (const f of features) out.push(...feature(f, lang));
  for (const kind of ["new", "improved", "fixed"]) {
    const lines = n.items
      .filter((i) => i.kind === kind)
      .map((i) => `- ${i[lang]}`);
    const label = kind === "new" && features.length ? L.alsoNew : L[kind];
    if (lines.length) out.push(`### ${label}`, "", ...lines, "");
  }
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
