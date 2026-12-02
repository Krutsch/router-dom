import { hydro } from "hydro-js";
import { attachBrowserShell, createBrowserPlatform } from "./browser.js";
import { setupNavigation } from "./navigation.js";
import { RouteRegistry } from "./registry.js";
import { createHydroRenderAdapter, createTemplateLoader, RouteRenderer, } from "./renderer.js";
import { RouteOrchestrator } from "./routing.js";
export { compileRoutes, resolveRoute } from "./routes.js";
export default class Router {
    options;
    platform = createBrowserPlatform();
    routeRegistry;
    orchestrator;
    navigation;
    detachBrowser;
    constructor(routes, options = {}) {
        this.routeRegistry = new RouteRegistry(routes, this.platform.base);
        this.options = options;
        this.platform.setNativeScrollRestoration();
        const initialUrl = this.platform.currentUrl();
        const initialRoute = this.routeRegistry.resolve(initialUrl);
        const initialOutlet = this.platform.outlet();
        const serverRoute = initialOutlet?.getAttribute("data-router-path");
        const adoptsInitialRoute = initialRoute !== undefined &&
            (serverRoute === initialUrl || serverRoute === location.pathname);
        if (adoptsInitialRoute) {
            this.platform.removeServerRouteMarker(initialOutlet);
        }
        const templates = createTemplateLoader((input, init) => this.platform.fetch(input, init), () => this.platform.isHMR());
        const renderer = new RouteRenderer(templates, createHydroRenderAdapter(this.platform.document));
        this.orchestrator = new RouteOrchestrator(this.routeRegistry, renderer, this.platform, () => this.options);
        const { navigation, detach: detachNavigation } = setupNavigation({
            base: this.platform.base,
            canRoute: (pathname) => this.routeRegistry.resolve(pathname) !== undefined,
            onNavigate: (url, event, state) => this.doRouting(url, event, false, state, event.signal),
            getAnchorState: (anchor) => {
                const data = anchor.getAttribute("data");
                if (data === null)
                    return undefined;
                const [_, hydroPath] = data.match(/\{\{([^]*?)\}\}/) || [];
                return hydro[hydroPath || data];
            },
        });
        this.navigation = navigation;
        const detachShell = attachBrowserShell(this, this.platform);
        this.detachBrowser = () => {
            detachShell();
            detachNavigation();
        };
        this.orchestrator.prefetch(this.routeRegistry.routes, initialRoute, adoptsInitialRoute);
        void this.doRouting(initialUrl, undefined, adoptsInitialRoute, this.navigation.currentEntry?.getState(), undefined, true);
        if (adoptsInitialRoute ||
            initialRoute?.chain.every((segment) => !segment.templateUrl)) {
            this.orchestrator.oldRoute = initialUrl;
        }
    }
    get routes() {
        const routes = this.routeRegistry.snapshot.map(toRoute);
        return Object.freeze(routes);
    }
    get oldRoute() {
        return this.orchestrator.oldRoute;
    }
    set oldRoute(value) {
        this.orchestrator.oldRoute = value ?? undefined;
    }
    doRouting(to = this.platform.currentUrl(), event, adopt = false, state, signal, preserveScroll = false) {
        return this.orchestrator.doRouting(to, event, adopt, state, signal, preserveScroll);
    }
    destroy() {
        this.orchestrator.destroy();
        this.detachBrowser();
    }
    go(path, state = {}, params = "") {
        const newPath = this.platform.base + path + params;
        if (newPath !== this.platform.currentUrl()) {
            try {
                const result = this.navigation.navigate(newPath, {
                    state: { ...state },
                });
                // A superseded navigation rejects both promises; that is not an error here.
                void result.committed?.catch(() => { });
                void result.finished?.catch(() => { });
            }
            catch {
                // Navigation can synchronously reject an already-active transition.
            }
        }
    }
    removeRoute(path) {
        this.routeRegistry.removeRoute(path);
    }
    addRoute(route) {
        this.routeRegistry.addRoute(route);
    }
    modifyRoute(path, newRoute) {
        this.routeRegistry.modifyRoute(path, newRoute);
    }
    changeOptions(options) {
        this.options = options;
    }
    static getParams(search = location.search) {
        return Object.fromEntries(new URLSearchParams(search));
    }
}
function toRoute(resolved) {
    return Object.freeze({
        restoreScroll: true,
        ...resolved.route,
        ...resolved,
        chain: Object.freeze(resolved.chain.slice()),
        originalPath: resolved.pathname,
    });
}
