import type { LooseObject, RouterOptions } from "./types.js";

const storageKey = "router-scroll";
const maxStoredEntries = 50;
const maxScrollRestoreDuration = 3_000;
const scrollRestoreInterval = 32;
const interruptEvents = [
  "wheel",
  "touchstart",
  "keydown",
  "pointerdown",
] as const;
const interruptOptions = { capture: true, passive: true } as const;

type ScrollPosition = [number, number];

export interface BrowserPlatform {
  readonly document: Document;
  readonly base: string;
  currentUrl(): string;
  currentHref(): string;
  currentState(): LooseObject | undefined;
  setNativeScrollRestoration(): void;
  finishScroll(
    restoreScroll: boolean,
    isTraversal: boolean,
    behavior?: ScrollBehavior,
  ): void;
  restoreInitialScroll(): void;
  isHMR(): boolean;
  shouldPrefetch(): boolean;
  scheduleIdle(callback: () => void): void;
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
  outlet(): Element | null;
  removeServerRouteMarker(outlet: Element): void;
  dispatch(name: string): void;
}

export function createBrowserPlatform(): BrowserPlatform {
  const document = window.document;
  let base = document.querySelector("base")?.getAttribute("href") || "";
  if (base.endsWith("/")) base = [...base].slice(0, -1).join("");

  const browserWindow = window as Window & {
    isHMR?: boolean;
    requestIdleCallback?: (callback: () => void) => number;
  };
  const scroll = getScrollManager();

  return {
    document,
    base,
    currentUrl() {
      return location.pathname + location.search;
    },
    currentHref() {
      return location.href;
    },
    currentState() {
      const navigation = window.navigation;
      const navigationState = navigation?.currentEntry?.getState();
      if (navigationState !== undefined) return navigationState as LooseObject;
      const state = history.state;
      return state && Object.keys(state).length ? state : undefined;
    },
    setNativeScrollRestoration() {
      history.scrollRestoration = "auto";
    },
    finishScroll(restoreScroll, isTraversal, behavior = "auto") {
      scroll.cancel();
      const stored = scroll.takeCommittedPosition();
      if (!restoreScroll) scroll.forget();

      // Only history traversal restores a position; a fresh entry starts on top.
      if (isTraversal && restoreScroll && stored && (stored[0] || stored[1])) {
        scroll.restore(stored);
        return;
      }

      const reducedMotion = browserWindow.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      scrollTo({
        top: 0,
        left: 0,
        behavior: isTraversal || reducedMotion ? "instant" : behavior,
      });
    },
    restoreInitialScroll() {
      scroll.cancel();
      const stored = scroll.takeInitialPosition();
      // Native restoration already ran; this only corrects late-rendered content.
      if (stored && (stored[0] || stored[1])) scroll.restore(stored);
    },
    isHMR() {
      return Boolean(browserWindow.isHMR);
    },
    shouldPrefetch() {
      const navigatorWithConnection = navigator as Navigator & {
        connection?: { saveData?: boolean };
      };
      return !navigatorWithConnection.connection?.saveData;
    },
    scheduleIdle(callback) {
      if (browserWindow.requestIdleCallback) {
        browserWindow.requestIdleCallback(callback);
      } else {
        window.setTimeout(callback);
      }
    },
    fetch(input, init) {
      return browserWindow.fetch(input, init);
    },
    outlet() {
      return document.querySelector("[data-outlet]");
    },
    removeServerRouteMarker(outlet) {
      outlet.removeAttribute("data-router-path");
    },
    dispatch(name) {
      window.dispatchEvent(new Event(name));
    },
  };
}

let scrollManager: ReturnType<typeof createScrollManager> | undefined;

// One owner per document, so re-created routers keep the same history bookkeeping.
function getScrollManager() {
  return (scrollManager ??= createScrollManager());
}

// Stable per history slot and kept across reloads, unlike the entry id.
function currentEntryKey() {
  return window.navigation?.currentEntry?.key ?? "";
}

function createScrollManager() {
  const navigation = window.navigation;
  const positions = new Map<string, ScrollPosition>();
  try {
    const raw = sessionStorage.getItem(storageKey);
    for (const [key, position] of Object.entries(
      (raw ? JSON.parse(raw) : {}) as Record<string, ScrollPosition>,
    )) {
      if (Array.isArray(position)) {
        positions.set(key, [
          Number(position[0]) || 0,
          Number(position[1]) || 0,
        ]);
      }
    }
  } catch {
    // Storage may be unavailable, disabled or corrupted.
  }

  // Snapshot before any load-time scroll event can overwrite the reload target.
  let initialPosition = positions.get(currentEntryKey());
  let committedPosition: ScrollPosition | undefined;
  let persistTimer: number | undefined;
  let restoreVersion = 0;
  let restoring = false;
  let stopRestore = (_recordFinal: boolean) => {};

  const flush = () => {
    if (persistTimer !== undefined) {
      window.clearTimeout(persistTimer);
      persistTimer = undefined;
    }
    try {
      for (const key of positions.keys()) {
        if (positions.size <= maxStoredEntries) break;
        positions.delete(key);
      }
      sessionStorage.setItem(
        storageKey,
        JSON.stringify(Object.fromEntries(positions)),
      );
    } catch {
      // Scroll persistence must never block navigation.
    }
  };

  const schedulePersist = () => {
    if (persistTimer !== undefined) return;
    persistTimer = window.setTimeout(() => {
      persistTimer = undefined;
      flush();
    }, 200);
  };

  const record = () => {
    const key = currentEntryKey();
    positions.delete(key);
    positions.set(key, [scrollX, scrollY]);
    schedulePersist();
  };

  const cancel = () => {
    restoreVersion += 1;
    stopRestore(false);
  };

  const restore = ([left, top]: ScrollPosition) => {
    cancel();
    const version = restoreVersion;
    const deadline = performance.now() + maxScrollRestoreDuration;
    let timer: number | undefined;

    const stop = (recordFinal: boolean) => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
      for (const name of interruptEvents) {
        window.removeEventListener(name, interrupt, interruptOptions);
      }
      if (stopRestore !== stop) return;
      stopRestore = () => {};
      restoring = false;
      if (recordFinal) record();
    };
    const interrupt = () => stop(true);

    const step = () => {
      timer = undefined;
      if (version !== restoreVersion) return;

      scrollTo({ top, left, behavior: "instant" });
      const reached =
        Math.abs(scrollY - top) <= 1 && Math.abs(scrollX - left) <= 1;
      if (reached || performance.now() >= deadline) {
        stop(true);
        return;
      }
      // Content may still be growing, so keep correcting until it fits.
      timer = window.setTimeout(step, scrollRestoreInterval);
    };

    restoring = true;
    stopRestore = stop;
    for (const name of interruptEvents) {
      window.addEventListener(name, interrupt, interruptOptions);
    }
    step();
  };

  window.addEventListener(
    "scroll",
    () => {
      if (!restoring) record();
    },
    { passive: true },
  );

  // Fires before the entry commits, so this still belongs to the leaving entry.
  navigation?.addEventListener("navigate", () => {
    if (!restoring) record();
    cancel();
    flush();
  });

  // Read at commit time: rendering may clamp the scroll and overwrite the target.
  navigation?.addEventListener("currententrychange", () => {
    committedPosition = positions.get(currentEntryKey());
  });

  window.addEventListener("pagehide", () => {
    if (!restoring) record();
    cancel();
    flush();
  });

  window.addEventListener("pageshow", (event) => {
    // The BFCache already restored DOM and scroll: never fight it.
    if (event.persisted) cancel();
  });

  return {
    flush,
    cancel,
    restore,
    takeCommittedPosition: () => {
      const position = committedPosition;
      committedPosition = undefined;
      return position;
    },
    // Consumed once: a router re-created later must not re-apply the load position.
    takeInitialPosition: () => {
      const position = initialPosition;
      initialPosition = undefined;
      return position;
    },
    forget: () => {
      positions.delete(currentEntryKey());
      schedulePersist();
    },
  };
}

export interface BrowserRouterLike {
  options: RouterOptions;
}

const browserShells = new WeakMap<Document, BrowserShell>();

export function attachBrowserShell(
  router: BrowserRouterLike,
  platform: BrowserPlatform,
) {
  let shell = browserShells.get(platform.document);
  if (!shell) {
    shell = new BrowserShell(platform);
    browserShells.set(platform.document, shell);
  }
  shell.attach(router);
  return () => {
    if (shell.detach(router)) browserShells.delete(platform.document);
  };
}

class BrowserShell {
  private router: BrowserRouterLike | undefined;
  private readonly listeners = new AbortController();

  constructor(private readonly platform: BrowserPlatform) {
    const { document } = platform;
    const view = document.defaultView;
    if (!view) return;

    const { signal } = this.listeners;
    document.addEventListener(
      "submit",
      (event) => {
        const form = event.target;
        if (
          !(form instanceof HTMLFormElement) ||
          !this.router?.options.formHandler ||
          !event.cancelable ||
          event.defaultPrevented
        ) {
          return;
        }

        const onWindowSubmit = (currentEvent: SubmitEvent) => {
          if (currentEvent !== event) return;
          view.removeEventListener("submit", onWindowSubmit);
          view.clearTimeout(timeout);
          this.submitForm(form, event);
        };
        const timeout = view.setTimeout(() =>
          view.removeEventListener("submit", onWindowSubmit),
        );
        view.addEventListener("submit", onWindowSubmit, { signal });
      },
      { signal },
    );
  }

  attach(router: BrowserRouterLike) {
    this.router = router;
  }

  detach(router: BrowserRouterLike) {
    if (this.router !== router) return false;
    this.router = undefined;
    this.listeners.abort();
    return true;
  }

  private submitForm(form: HTMLFormElement, event: SubmitEvent) {
    const router = this.router;
    if (!router?.options.formHandler || event.defaultPrevented) return;

    const submitter = event.submitter as
      | HTMLButtonElement
      | HTMLInputElement
      | null;
    const formPrototype = HTMLFormElement.prototype;
    const method = (
      submitter?.hasAttribute("formmethod")
        ? submitter.formMethod
        : (Reflect.get(formPrototype, "method", form) as string)
    ).toUpperCase();
    const enctype: string = submitter?.hasAttribute("formenctype")
      ? submitter.formEnctype
      : Reflect.get(formPrototype, "enctype", form);
    const declaredTarget =
      submitter?.getAttribute("formtarget") ??
      Element.prototype.getAttribute.call(form, "target");
    const target =
      declaredTarget ||
      this.platform.document
        .querySelector("base[target]")
        ?.getAttribute("target");
    if (method === "DIALOG" || (target && target.toLowerCase() !== "_self"))
      return;

    event.preventDefault();

    const action = new URL(
      submitter?.hasAttribute("formaction")
        ? submitter.formAction
        : Reflect.get(formPrototype, "action", form),
    );
    const data = new FormData(form, submitter);
    const params = new URLSearchParams();
    for (const [name, value] of data) {
      params.append(
        name.replace(/\r\n|\r|\n/g, "\r\n"),
        (typeof value === "string" ? value : value.name).replace(
          /\r\n|\r|\n/g,
          "\r\n",
        ),
      );
    }
    if (method === "GET") action.search = params.toString();
    const body =
      enctype === "multipart/form-data"
        ? data
        : enctype === "text/plain"
          ? new Blob(
              [
                [...params]
                  .map(([name, value]) => `${name}=${value}\r\n`)
                  .join(""),
              ],
              { type: "text/plain;charset=UTF-8" },
            )
          : params;
    this.platform
      .fetch(action.href, {
        method,
        ...(!["HEAD", "GET"].includes(method) ? { body } : {}),
        ...router.options.fetchOptions,
      })
      .then((response) => router.options.formHandler!(response, event))
      .catch(async (error) => {
        if (router.options.errorHandler) {
          await router.options.errorHandler(error, event);
        } else {
          console.error(error, event);
        }
      });
  }
}
