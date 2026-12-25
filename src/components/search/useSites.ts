import { useMemo } from "react";
import { useI18n } from "../../i18n/useI18n";
import {
  listLanguages,
  matchesFilter,
  type SiteFilter,
} from "../../sources/filter";
import {
  type GlobalSearch,
  setSearchLanguage,
  useGlobalSearch,
} from "../../sources/globalSearch";
import { listSources } from "../../sources/registry";
import type { SourceMetadata } from "../../sources/types";
import { useExtensionsRevision } from "../../sources/useExtensions";

export interface Site {
  meta: SourceMetadata;
  on: boolean;
  /** Absent when it was never asked, being off. */
  status?: "waiting" | "done" | "failed";
  /** Results so far. */
  count: number;
}

/** The installed websites in the chosen language, each with how it stands in
 *  the current search, and the language choice itself. */
export function useSites(): {
  search: GlobalSearch;
  sites: Site[];
  languages: Pick<SiteFilter, "languages" | "language" | "setLanguage">;
} {
  const { locale } = useI18n();
  const search = useGlobalSearch();
  const revision = useExtensionsRevision();
  // `revision` is when the registry changes.
  const metas = useMemo(() => listSources(), [revision]);
  const languages = useMemo(
    () =>
      listLanguages(
        metas.map((m) => m.language),
        locale,
      ),
    [metas, locale],
  );
  // The last website in a language can be removed while it is chosen.
  const language = languages.some((l) => l.code === search.language)
    ? search.language
    : null;
  const sites = useMemo(
    () =>
      metas
        .filter((meta) => matchesFilter(meta, "", language, locale))
        .map((meta) => ({
          meta,
          on: !search.off.has(meta.id),
          status: search.sites[meta.id]?.status,
          count: search.sites[meta.id]?.page?.cards.length ?? 0,
        })),
    [metas, search, language, locale],
  );
  return {
    search,
    sites,
    languages: { languages, language, setLanguage: setSearchLanguage },
  };
}
