// Read aloud outside the app: the media notification and lock screen on
// Android, Now Playing and the media keys on desktop.
//
// - Android: the WebView shows no media notification of its own, so the
//   page drives a native one (ReadAloudService, through `RiwaqMedia`), and
//   its buttons come back as `riwaq-media` events.
// - Desktop: the standard Media Session API, which the system webview
//   hands to the OS (macOS Now Playing, the keyboard's media keys).
//
// Started once by App. It only mirrors the controller's state and calls its
// actions; nothing here decides what plays.

import { convertFileSrc } from "@tauri-apps/api/core";
import type { Tr } from "../i18n";
import { coverPathFor } from "../store/library";
import {
  nextParagraph,
  pauseReadAloud,
  previousParagraph,
  type ReadAloudState,
  readAloud,
  resumeReadAloud,
  stopReadAloud,
} from "./controller";

interface NativeMedia {
  update(json: string): void;
  stop(): void;
}

function native(): NativeMedia | null {
  return (window as unknown as { RiwaqMedia?: NativeMedia }).RiwaqMedia ?? null;
}

type Action = "play" | "pause" | "next" | "previous" | "stop";

function act(a: Action): void {
  if (!readAloud.state.active) return;
  if (a === "play") resumeReadAloud();
  else if (a === "pause") pauseReadAloud();
  else if (a === "next") nextParagraph();
  else if (a === "previous") previousParagraph();
  else stopReadAloud();
}

/** What the notification says: the chapter, who reads it, the book. */
export function mediaInfo(s: ReadAloudState, tr: Tr) {
  return {
    title: s.chapterTitle || s.bookTitle || tr("readAloud.listen"),
    artist: s.system ? tr("readAloud.systemVoice") : (s.voiceName ?? ""),
    album: s.bookTitle,
    playing: s.playing,
  };
}

/** Mirror read aloud to the OS until the returned function is called.
 *  `tr` is read on every change, so a language switch follows. */
export function startMediaControls(getTr: () => Tr): () => void {
  const bridge = native();
  const ms = typeof navigator !== "undefined" ? navigator.mediaSession : null;
  let last = "";
  // The book's cover, looked up once per book (async: the first update goes
  // out without it, the next one after it is found carries it).
  let coverFor: string | null = null;
  let cover: string | null = null;
  const lookUpCover = (id: string | null) => {
    if (id === coverFor) return;
    coverFor = id;
    cover = null;
    if (!id) return;
    void coverPathFor(id)
      .then((path) => {
        if (coverFor !== id) return;
        cover = path;
        sync(readAloud.state);
      })
      .catch(() => undefined);
  };

  const sync = (s: ReadAloudState) => {
    if (!s.active) {
      lookUpCover(null);
      if (last) {
        last = "";
        bridge?.stop();
        if (ms) {
          ms.metadata = null;
          ms.playbackState = "none";
        }
      }
      return;
    }
    lookUpCover(s.bookId);
    const tr = getTr();
    const info = mediaInfo(s, tr);
    const payload = JSON.stringify({
      ...info,
      art: cover,
      labels: [
        tr("readAloud.prev"),
        tr("readAloud.pause"),
        tr("readAloud.play"),
        tr("readAloud.next"),
        tr("readAloud.stop"),
      ],
    });
    // The store changes many times a second (progress): only a change in
    // what is shown goes to the OS.
    if (payload === last) return;
    last = payload;
    bridge?.update(payload);
    if (ms && typeof MediaMetadata !== "undefined") {
      ms.metadata = new MediaMetadata({
        title: info.title,
        artist: info.artist,
        album: info.album,
        artwork: cover ? [{ src: convertFileSrc(cover) }] : [],
      });
      ms.playbackState = info.playing ? "playing" : "paused";
    }
  };

  const onNative = (e: Event) => act((e as CustomEvent<Action>).detail);
  window.addEventListener("riwaq-media", onNative);
  const handlers: [MediaSessionAction, Action][] = [
    ["play", "play"],
    ["pause", "pause"],
    ["nexttrack", "next"],
    ["previoustrack", "previous"],
    ["stop", "stop"],
  ];
  for (const [name, a] of handlers) {
    try {
      ms?.setActionHandler(name, () => act(a));
    } catch {
      // An action this webview doesn't know.
    }
  }
  const unsubscribe = readAloud.subscribe(sync);
  sync(readAloud.state);

  return () => {
    unsubscribe();
    window.removeEventListener("riwaq-media", onNative);
    for (const [name] of handlers) {
      try {
        ms?.setActionHandler(name, null);
      } catch {
        // Never set.
      }
    }
    if (last) bridge?.stop();
  };
}
