const installedNavigations = new WeakMap();
export function setupNavigation(nextCallbacks) {
    const navigationApi = window.navigation;
    if (!navigationApi ||
        typeof navigationApi.navigate !== "function" ||
        typeof NavigateEvent !== "function" ||
        typeof NavigateEvent.prototype.intercept !== "function") {
        throw new Error("router-dom requires the Navigation API");
    }
    if (!installedNavigations.has(navigationApi)) {
        navigationApi.addEventListener("navigate", handleNavigate);
        document.addEventListener("click", handleAnchorClick);
    }
    installedNavigations.set(navigationApi, nextCallbacks);
    return {
        navigation: navigationApi,
        detach() {
            if (installedNavigations.get(navigationApi) !== nextCallbacks)
                return;
            installedNavigations.delete(navigationApi);
            navigationApi.removeEventListener("navigate", handleNavigate);
            document.removeEventListener("click", handleAnchorClick);
        },
    };
}
function handleNavigate(event) {
    if (!event.canIntercept ||
        event.navigationType === "reload" ||
        event.hashChange ||
        event.downloadRequest !== null ||
        isFormNavigation(event)) {
        return;
    }
    const destination = new URL(event.destination.url);
    const currentCallbacks = installedNavigations.get(window.navigation);
    if (!currentCallbacks)
        return;
    if (destination.origin !== location.origin ||
        !["http:", "https:"].includes(destination.protocol)) {
        return;
    }
    const navigationUrl = getNavigationUrl(destination, currentCallbacks.base);
    if (!currentCallbacks.canRoute(navigationUrl.pathname))
        return;
    const state = event.info === undefined ? event.destination.getState() : event.info;
    if (navigationUrl.href !== destination.href) {
        event.preventDefault();
        void navigationNavigate(navigationUrl.href, state).catch(() => { });
        return;
    }
    if (event.navigationType !== "traverse" &&
        navigationUrl.href === location.href) {
        event.preventDefault();
        return;
    }
    event.intercept({
        focusReset: "manual",
        scroll: "manual",
        handler: () => currentCallbacks.onNavigate(destination.pathname + destination.search + destination.hash, event, state),
    });
}
function handleAnchorClick(event) {
    if (event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey) {
        return;
    }
    const anchor = getAnchor(event.target);
    if (!anchor)
        return;
    const currentCallbacks = installedNavigations.get(window.navigation);
    if (!currentCallbacks)
        return;
    const target = anchor.target ||
        document.querySelector("base[target]")?.getAttribute("target");
    if (!anchor.hasAttribute("href") ||
        (target && target.toLowerCase() !== "_self") ||
        anchor.hasAttribute("download")) {
        return;
    }
    const destination = URL.parse(anchor.href);
    if (!destination ||
        destination.origin !== location.origin ||
        !["http:", "https:"].includes(destination.protocol) ||
        (destination.hash &&
            destination.pathname === location.pathname &&
            destination.search === location.search)) {
        return;
    }
    const navigationUrl = getNavigationUrl(destination, currentCallbacks.base);
    if (!currentCallbacks.canRoute(navigationUrl.pathname))
        return;
    if (navigationUrl.href === location.href) {
        event.preventDefault();
        return;
    }
    event.preventDefault();
    void navigationNavigate(navigationUrl.href, currentCallbacks.getAnchorState(anchor)).catch(() => { });
}
function navigationNavigate(url, state) {
    const navigationApi = window.navigation;
    if (!navigationApi)
        return Promise.resolve();
    try {
        const result = navigationApi.navigate(url, { state: cloneState(state) });
        void result.committed?.catch(() => { });
        return result.finished?.catch(() => { }) ?? Promise.resolve();
    }
    catch {
        return Promise.resolve();
    }
}
function getNavigationUrl(destination, basePath) {
    if (!basePath ||
        destination.pathname === basePath ||
        destination.pathname.startsWith(`${basePath}/`)) {
        return destination;
    }
    const pathname = `${basePath}/${destination.pathname.replace(/^\/+/, "")}`;
    return new URL(`${pathname}${destination.search}${destination.hash}`, destination.origin);
}
function cloneState(state) {
    return state && typeof state === "object"
        ? { ...state }
        : state;
}
function getAnchor(target) {
    if (!(target instanceof Element))
        return;
    const anchor = target.closest("a");
    return anchor instanceof HTMLAnchorElement ? anchor : undefined;
}
function isFormNavigation(event) {
    if (event.formData !== null)
        return true;
    const source = event.sourceElement;
    return (source instanceof HTMLFormElement ||
        (source instanceof HTMLButtonElement && source.form !== null) ||
        (source instanceof HTMLInputElement && source.form !== null));
}
