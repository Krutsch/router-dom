import {
  getRoutePathname,
  matchResolvedRoute,
  type ResolvedRoute,
} from "./routes.js";
import type { BrowserPlatform } from "./browser.js";
import type { RouteRegistry } from "./registry.js";
import type { RouteRenderer } from "./renderer.js";
import type {
  LooseObject,
  Route,
  RouteParam,
  RouterOptions,
  RoutingProps,
} from "./types.js";

export class RouteOrchestrator {
  oldRoute: undefined | string;

  private routingVersion = 0;
  private destroyed = false;

  constructor(
    private readonly registry: RouteRegistry<RouteParam>,
    private readonly renderer: RouteRenderer,
    private readonly platform: BrowserPlatform,
    private readonly getOptions: () => RouterOptions,
  ) {}

  destroy() {
    this.destroyed = true;
    this.routingVersion++;
  }

  async doRouting(
    to = this.platform.currentUrl(),
    event?: PopStateEvent,
    adopt = false,
    preserveScroll = false,
  ) {
    if (this.destroyed) return;
    const routingVersion = ++this.routingVersion;
    const isCurrent = () => routingVersion === this.routingVersion;
    this.platform.dispatch("beforeRouting");
    const from = this.oldRoute ?? to;
    const route = this.getMatchingRoute(to);
    const isHMRUpdate =
      this.platform.isHMR() &&
      event !== undefined &&
      !(event instanceof PopStateEvent);
    if (!route) {
      this.finishRouting(routingVersion);
      return;
    }

    try {
      const routeMatch = matchResolvedRoute(route, getRoutePathname(to));
      const allParams = {
        ...getParams(new URL(to, this.platform.currentHref()).search),
        ...Object.fromEntries(
          Object.entries(routeMatch?.params || {}).filter(([key]) =>
            Number.isNaN(Number(key)),
          ),
        ),
      };
      const props: RoutingProps = {
        from: from.replace(this.platform.base, ""),
        to: to.replace(this.platform.base, ""),
        ...(Object.keys(allParams).length ? { params: allParams } : {}),
        ...(this.platform.currentState()
          ? { state: this.platform.currentState() }
          : {}),
      };

      const currentRoute = this.oldRoute
        ? this.getMatchingRoute(this.oldRoute)
        : undefined;
      await currentRoute?.leave?.(props);
      if (!isCurrent()) return;

      await route.beforeEnter?.(props);
      if (!isCurrent()) return;

      if (!adopt) {
        await this.renderer.render(
          route,
          currentRoute,
          this.platform.outlet()!,
          isCurrent,
          this.getOptions().viewTransitions,
        );
        if (!isCurrent()) return;
      }

      const outlet = this.platform.outlet();
      const heading = outlet?.querySelector("h1");
      const title =
        route.title ??
        (!preserveScroll ? heading?.textContent?.trim() : undefined);
      if (title) this.platform.document.title = title;
      if (
        !adopt &&
        !preserveScroll &&
        !isHMRUpdate &&
        this.getOptions().focusOnNavigate !== false
      ) {
        const document = this.platform.document;
        for (const target of [
          outlet?.querySelector("[data-router-focus]"),
          heading,
          outlet,
        ]) {
          if (!(target instanceof HTMLElement)) continue;
          const needsTabIndex =
            !target.hasAttribute("tabindex") && target.tabIndex < 0;
          if (needsTabIndex) target.setAttribute("tabindex", "-1");

          const previousFocus = document.activeElement;
          target.focus({ preventScroll: true });
          if (!isCurrent()) return;
          if (
            document.activeElement === target ||
            document.activeElement !== previousFocus
          ) {
            break;
          }
          if (needsTabIndex && target.getAttribute("tabindex") === "-1") {
            target.removeAttribute("tabindex");
          }
        }
      }

      await route.afterEnter?.(props);
      if (!isCurrent()) return;
      this.oldRoute = to;
    } catch (error) {
      const options = this.getOptions();
      if (options.errorHandler) {
        await options.errorHandler(error, event);
      } else {
        console.error(error, event);
      }
    } finally {
      if (!isCurrent()) return;
      if (preserveScroll) {
        this.platform.restoreInitialScroll();
      } else if (!adopt && !isHMRUpdate) {
        this.platform.finishScroll(
          route.restoreScroll ?? true,
          event instanceof PopStateEvent,
          this.getOptions().scrollBehavior,
        );
      }
      this.finishRouting(routingVersion);
    }
  }

  prefetch(
    routes: readonly ResolvedRoute<RouteParam>[],
    initialRoute: ResolvedRoute<RouteParam> | undefined,
    adoptsInitialRoute: boolean,
  ) {
    if (this.destroyed) return;
    routes.forEach((resolvedRoute) => {
      if (
        adoptsInitialRoute &&
        initialRoute?.chain.includes(resolvedRoute.route)
      ) {
        return;
      }
      const route = toRoute(resolvedRoute);
      if (!route.templateUrl || !this.platform.shouldPrefetch()) return;

      this.platform.scheduleIdle(() => {
        if (this.destroyed) return;
        void this.renderer.prefetch(route).catch(async (error) => {
          await this.getOptions().errorHandler?.(error);
        });
      });
    });
  }

  private getMatchingRoute(path: string): Route | undefined {
    const resolved = this.registry.resolve(path);
    return resolved ? toRoute(resolved) : undefined;
  }

  private finishRouting(routingVersion: number) {
    if (routingVersion === this.routingVersion) {
      this.platform.dispatch("afterRouting");
    }
  }
}

function toRoute(resolved: ResolvedRoute<RouteParam>): Route {
  return Object.freeze({
    restoreScroll: true,
    ...resolved.route,
    ...resolved,
    chain: Object.freeze(resolved.chain.slice()) as unknown as RouteParam[],
    originalPath: resolved.pathname,
  }) as Route;
}

function getParams(search: string) {
  return Object.fromEntries(new URLSearchParams(search));
}
