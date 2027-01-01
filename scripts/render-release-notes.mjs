// release-notes/<v>.json → markdown for the GitHub release body.
//
// English first, then the same notes in Arabic, folded so the page stays
// short for whoever reads only one of them. A cover at
// docs/assets/releases/<v>.png goes on top when there is one.
import { existsSync, readFileSync } from "node:fs";

const v = process.argv[2]?.replace(/^v/, "");
const n = JSON.parse(readFileSync(`release-notes/${v}.json`, "utf8"));
const LABELS = {
  en: { new: "New", improved: "Improved", fixed: "Fixed" },
  ar: { new: "جديد", improved: "تحسينات", fixed: "إصلاحات" },
};
const cover = `docs/assets/releases/${v}.png`;
const repo = process.env.GITHUB_REPOSITORY ?? "TheMostafaOsamaDev/Riwaq-Reader";

/** One language's notes, as lines of markdown. */
function section(lang) {
  const out = [];
  // First, above everything: the release body is the only place a copy that
  // cannot reach this release will ever be read from.
  if (n.installNote) out.push(`> ⚠️ ${n.installNote[lang]}`, "");
  if (n.highlight)
    out.push(`### ${n.highlight.title[lang]}`, "", n.highlight.body[lang], "");
  for (const kind of ["new", "improved", "fixed"]) {
    const lines = [
      ...(n.stories ?? [])
        .filter((s) => (s.kind ?? "new") === kind)
        .map((s) => `- **${s.title[lang]}.** ${s.body[lang]}`),
      ...n.items.filter((i) => i.kind === kind).map((i) => `- ${i[lang]}`),
    ];
    if (lines.length) out.push(`### ${LABELS[lang][kind]}`, "", ...lines, "");
  }
  return out;
}

const out = ["<!-- riwaq-notes -->"];
if (existsSync(cover))
  out.push(
    `![Riwaq ${v}](https://raw.githubusercontent.com/${repo}/v${v}/${cover})`,
    "",
  );
out.push(
  ...section("en"),
  '<details dir="rtl">',
  `<summary><b>ما الجديد في رواق ${v} (بالعربية)</b></summary>`,
  "",
  ...section("ar"),
  "</details>",
);

process.stdout.write(`${out.join("\n")}\n`);
