// Mounts the quote image editor over whatever screen asked for it. The editor
// is its own chunk, loaded the first time.

import { lazy, Suspense } from "react";
import type { Theme } from "../styles/tokens";
import { quote } from "./quoteStore";

const QuoteEditor = lazy(() =>
  import("./QuoteEditor").then((m) => ({ default: m.QuoteEditor })),
);

export function QuoteHost({
  theme,
  layout,
}: {
  theme: Theme;
  layout: "desktop" | "mobile";
}) {
  const { source } = quote.use();
  if (!source) return null;
  return (
    <Suspense fallback={null}>
      <QuoteEditor
        // Another passage is another picture.
        key={`${source.bookId}:${source.text}`}
        theme={theme}
        layout={layout}
        source={source}
      />
    </Suspense>
  );
}
