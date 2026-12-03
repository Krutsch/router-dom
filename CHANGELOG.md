# Changelog

## 3.3.13 2026-12-03

- bump to hydro-js 2

## 3.3.12 2026-12-02

- preserve form submission settings when fields are named `target`, `method`, `enctype`, or `action`
- leave submissions with an empty `target` or `formtarget` to the browser when a non-self `<base target>` is set
- reset scroll instantly under reduced motion and restore history scroll positions without animation, even with CSS `scroll-behavior: smooth`
- fall back to the route heading or outlet when the preferred focus target cannot receive focus

## 3.3.11 2026-12-02

- honor submitter overrides, serialize GET fields into the action URL, and leave dialog and non-self submissions to the browser
- use the declared POST encoding. Forms without an `enctype` now send `application/x-www-form-urlencoded` instead of multipart. Set `enctype="multipart/form-data"` for endpoints that require multipart
- update titles and move focus on client-side navigation. Set `focusOnNavigate: false` to manage focus in `afterEnter`
- respect reduced motion for scroll resets and view transitions, and restore history scroll positions without animation
- use low network priority for idle template prefetch requests

## 3.3.10 2026-11-16

- match Unicode and spaces in static route segments against browser-encoded pathnames using native `TextEncoder`, while preserving raw programmatic paths, existing percent escapes, and single-pass parameter decoding

## 3.3.9 2026-10-30

- upgrade `path-to-regexp` to 9, which changes ambiguous parameter matching and rejects duplicate trailing slashes

## 3.3.8 2026-09-07

- fix safari bug

## 3.3.7 2026-09-07

- add `Router.destroy()` for releasing browser listeners and cancelling pending work
- support `data-router-back` links for history traversal and saved scroll restoration

## 3.3.6 2026-08-15

- key saved scroll positions per history entry instead of per url, so a new visit of an already seen url starts on top while back/forward restores the position of that entry
- stamp history entries with an internal `__routerScroll` key (`history.state`); it is stripped from the `state` passed to route hooks
- restore reloads through the browser's native restoration and only correct late-rendered content afterwards, removing the scroll flash on SSR and view-transition apps
- keep restoring while the target route is still growing, abort on user scroll intent and stop after 3s instead of observing the DOM for 10s
- restore traversal positions instantly, `scrollBehavior` now only applies to the top reset of new navigations
- leave BFCache restoration to the browser and share one scroll owner per document

## 3.3.5 2026-08-14

- use the browser's native scroll restoration for document reloads
- avoid overriding native scroll when adopting an SSR-rendered initial route
- keep top resets and saved-position restoration inside the router for intercepted navigation and history traversal
- switch to manual restoration only for router-managed SPA history entries, returning to native mode on page hide
- preserve initial-load scroll and BFCache restoration ownership
- tolerate unavailable session storage and clean disabled-route scroll entries

## 3.3.4 2026-08-14

- refactor routing into route registry, route renderer, route orchestrator, and browser adapters
- preserve `RegExp` shape on resolved route paths while isolating matcher implementation
- make `router.routes` a frozen inspection snapshot; use `addRoute`, `removeRoute`, and `modifyRoute` for mutations (**breaking for direct array mutation**)
- isolate template loading and cache requests per router instance
- route malformed encoded parameters through `errorHandler`
- normalize legacy optional trailing slash paths such as `{/}?`
- normalize legacy unnamed wildcard paths such as `/*`
- browser shell supports one active Router per document; multiple Router instances in one document remain unsupported

## 3.3.3 2026-08-12

- correct the hydro-js peer dependency metadata

## 3.3.2 2026-08-12

- add peer-dep hydro-js

## 3.3.1 2026-08-11

- add manual scroll restoration for back/forward cache

## 3.3.0 2026-07-17

- add ViewTransition for SPA

## 3.2.0 2026-07-17

- improved SSR compatibility

## 3.1.1 2026-07-11

- fix bugs

## 3.1.0 2026-07-03

- update to latest deps and refactor

## 3.0.3 2025-02-15

- fix html not loading on nested reload

## 3.0.2 2025-02-14

- fix nested route bug

## 3.0.1 2024-09-26

- fix scrollHandling in combination with html-bundle

## 3.0.0 2024-09-25

- pin path-to-regexp to version 6.3.0
- rename restoreScrollOnReload to restoreScroll
- default restoreScroll to true
- add improved restoreScroll behavior per route
- add option `fetchOptions` to router for forms
