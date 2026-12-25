// Choosing a folder of books on Android.
//
// Tauri's dialog plugin answers "not implemented" there, so MainActivity
// exposes its own picker as `RiwaqFolder` (FolderBridge.kt). It lists the
// books too, because a chosen folder is a content URI that only Android can
// look inside.

export interface FolderFile {
  /** What the importer opens: a path, or a content URI on Android. */
  path: string;
  /** The file's name, extension included. */
  name: string;
  /** In a folder inside the chosen one. */
  sub: boolean;
}

export interface BookFolder {
  name: string;
  files: FolderFile[];
}

/** Thrown when the folder can't be read, or the phone has no folder picker. */
export const FOLDER_UNREADABLE = "Could not read that folder.";

interface Bridge {
  pick(): void;
}

type Answer =
  | null
  | { error: true }
  | { name: string; files: { uri: string; name: string; sub: boolean }[] };

const bridge = (): Bridge | undefined =>
  typeof window === "undefined"
    ? undefined
    : (window as { RiwaqFolder?: Bridge }).RiwaqFolder;

export const hasFolderBridge = (): boolean => bridge() !== undefined;

/** Files as a person would order them: "Volume 2" before "Volume 10". */
const byName = new Intl.Collator(undefined, { numeric: true }).compare;

/** Drops the question before this one, should Android never answer it. */
let forget: (() => void) | undefined;

export function pickFolderNatively(): Promise<BookFolder | null> {
  forget?.();
  return new Promise((resolve, reject) => {
    const stop = () => {
      window.removeEventListener("riwaq-folder", onAnswer);
      forget = undefined;
    };
    const onAnswer = (e: Event) => {
      stop();
      const answer = (e as CustomEvent<Answer>).detail;
      if (!answer) resolve(null);
      else if ("error" in answer) reject(new Error(FOLDER_UNREADABLE));
      else
        resolve({
          name: answer.name,
          files: answer.files
            .map(({ uri, name, sub }) => ({ path: uri, name, sub }))
            .sort(
              (a, b) => Number(a.sub) - Number(b.sub) || byName(a.name, b.name),
            ),
        });
    };
    forget = () => {
      stop();
      resolve(null);
    };
    window.addEventListener("riwaq-folder", onAnswer);
    bridge()?.pick();
  });
}
