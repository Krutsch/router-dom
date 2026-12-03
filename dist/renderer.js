import { discardRenderCandidate, html, render } from "hydro-js";
const outletSelector = "[data-outlet]";
export function createTemplateLoader(fetcher, isHMR) {
    const cache = new Map();
    const loadCached = (route, prefetch) => {
        const templateUrl = route.templateUrl;
        let entry = cache.get(templateUrl);
        if (entry?.html !== undefined)
            return Promise.resolve(entry.html);
        if (!entry) {
            entry = {};
            cache.set(templateUrl, entry);
        }
        if (!entry.promise) {
            entry.promise = loadTemplate(fetcher, route.templateUrl, prefetch)
                .then((template) => {
                entry.html = template;
                return template;
            })
                .finally(() => {
                Reflect.deleteProperty(entry, "promise");
            });
        }
        return entry.promise;
    };
    return {
        load(route, prefetch = false) {
            if (isHMR()) {
                return loadTemplate(fetcher, route.templateUrl, prefetch);
            }
            return loadCached(route, prefetch);
        },
    };
}
async function loadTemplate(fetcher, templateUrl, prefetch) {
    const response = await fetcher(templateUrl, prefetch ? { priority: "low" } : undefined);
    if (!response.ok) {
        throw new Error(`Failed to load route template "${templateUrl}": ${response.status} ${response.statusText}`.trim());
    }
    return response.text();
}
export class RouteRenderer {
    templates;
    dom;
    constructor(templates, dom) {
        this.templates = templates;
        this.dom = dom;
    }
    async render(route, currentRoute, where, isCurrent, viewTransitions = false) {
        let sharedSegments = 0;
        while (currentRoute?.chain[sharedSegments] === route.chain[sharedSegments] &&
            sharedSegments < route.chain.length) {
            sharedSegments++;
        }
        if (sharedSegments === route.chain.length)
            sharedSegments--;
        for (let index = 0; index < sharedSegments; index++) {
            const nestedOutlet = this.dom.findOutlet(where);
            if (!nestedOutlet)
                break;
            where = nestedOutlet;
        }
        const routeChain = route.chain.slice(sharedSegments);
        const templates = await Promise.all(routeChain.map(async (segment) => segment.templateUrl ? this.templates.load(segment) : segment.element));
        if (!isCurrent())
            return;
        const copy = this.dom.clone(where);
        let committed = false;
        const commit = () => {
            if (!isCurrent())
                return;
            committed = true;
            this.dom.commit(copy, where);
        };
        try {
            let outlet = copy;
            for (let index = 0; index < routeChain.length; index++) {
                const content = templates[index];
                if (content !== undefined)
                    this.dom.append(outlet, content);
                if (index === routeChain.length - 1)
                    continue;
                const nestedOutlet = this.dom.findOutlet(outlet);
                if (!nestedOutlet) {
                    throw new Error(`Route ${route.pathname} needs a nested ${outletSelector}`);
                }
                this.dom.clear(nestedOutlet);
                outlet = nestedOutlet;
            }
            if (viewTransitions && this.dom.supportsViewTransitions()) {
                await this.dom.commitWithViewTransition(commit);
            }
            else {
                commit();
            }
        }
        finally {
            if (!committed &&
                templates.every((item) => item === undefined || typeof item === "string")) {
                this.dom.discard?.(copy);
            }
        }
    }
    prefetch(route) {
        return route.templateUrl
            ? this.templates.load(route, true)
            : Promise.resolve("");
    }
}
export function createHydroRenderAdapter(document) {
    const viewTransitionDocument = document;
    return {
        findOutlet(where) {
            return where.querySelector(outletSelector);
        },
        clone(where) {
            return where.cloneNode();
        },
        append(outlet, content) {
            outlet.append(html `${content}`);
        },
        clear(outlet) {
            outlet.replaceChildren();
        },
        commit(copy, where) {
            render(copy, where, false);
        },
        discard: discardRenderCandidate,
        supportsViewTransitions() {
            return (typeof viewTransitionDocument.startViewTransition === "function" &&
                !document.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)")
                    .matches);
        },
        async commitWithViewTransition(update) {
            const transition = viewTransitionDocument.startViewTransition(update);
            void transition.ready.catch(() => { });
            await transition.updateCallbackDone;
        },
    };
}
