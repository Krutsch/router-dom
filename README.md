# router-dom

> A lightweight router for single-page applications with faster subsequent page-loads by prefetching links during idle time if the user is not saving data.
>
> - it helps to reduce the delay between your pages, to minimize browser HTTP requests and enhance your user's web experience.
> - library agnostic.
> - simple: define your routes, start to listen global event and to route changes.
> - base href support.
> - opt-in errorHandler and formHandler.
> - uses the browser Navigation API for client-side routing.
> - Dynamic route params and nested Routes.

## Demo

Simple: https://codepen.io/FabianK/pen/vYxXjwv?editors=1000<br>
Advanced: https://page-transitions-router.netlify.app

## Installation

With npm:

```properties
$ npm i router-dom
```

or via CDN:

```html
<script type="module">
  import Router from "https://cdn.skypack.dev/router-dom";
  new Router(...) // see Constructor Documentation
</script>
```

## Usage

```html
<a href="/">Home</a>
<a href="/about">About</a>

<div data-outlet></div>
```

## Dependencies

[hydro-js](https://github.com/Krutsch/hydro-js) 2.x is required for rendering routes. To pass state through an anchor's `data` attribute, define the corresponding mapping on the `hydro` object.

## Documentation

### Navigation API

router-dom uses the browser Navigation API as its routing mechanism. It requires
`window.navigation`, `Navigation.navigate()`, `NavigateEvent.intercept()`, and
`URLPattern`; there is no History API routing fallback. Unmatched URLs,
external links, downloads, modified clicks, and hash-only links keep their
native browser behavior. Links respect the document's `<base href>` and
`<base target>`.

Route paths use native URLPattern pathname syntax, including named params such
as `/users/:id` and optional params such as `/users/:id?`. URLPattern is also
used by the exported `compileRoutes` and `resolveRoute` helpers.

State passed to `go` or a `data` anchor is stored on the navigation entry and is
available to lifecycle hooks as `state`. It can also be read with
`navigation.currentEntry.getState()`.

Call `router.destroy()` to stop routing and release the active router's link,
navigation, and form interception.

### Events

- window: beforeRouting & afterRouting

### Constructor

The router class takes an array with at least one entry. Only the path is mandatory.<br>
Either a template or and element will be rendered in your element with attribute `data-outlet`.<br>
You can also specifiy one-level of children.<br> One more interesting property is the `restoreScroll`.
Scroll positions are stored per Navigation API history entry (`navigation.currentEntry.key`, which survives reloads) and persisted in `sessionStorage` under `router-scroll`. New navigations always start on top, traversal (back/forward) restores the position of that entry, and reloads stay with the browser's own restoration (`history.scrollRestoration` is left at `auto`), so SSR pages do not flash. BFCache restores are never touched. Restoration keeps correcting while late-rendered content grows and aborts as soon as the user scrolls. No consumer setup is required; `scrollBehavior` only applies to the top reset of new navigations.
The second argument is the optional object options: it can take a general errorHandler, a formHandler, a fetchOptions for the form and the scrollBehavior. Set `viewTransitions: true` to wrap client-side route DOM commits in `document.startViewTransition()` when available. If there is a formHandler, form submits will handled via attributes on the form element and fetch.

Idle template prefetch requests use low network priority. Navigation reuses a matching in-flight prefetch instead of issuing a second request, so that request retains its original priority.

View transitions and smooth top resets are skipped when the user requests reduced motion. On client-side navigation, the router updates the document title from the route's `title` or the new view's first `h1`, and focuses `[data-router-focus]`, the first `h1`, or the outlet, in that order. Initial rendering and SSR adoption do not move focus. Set `focusOnNavigate: false` to manage focus in `afterEnter` instead. Provide a `title` for views without an `h1`.

When `formHandler` is enabled, GET form fields are serialized into the action URL and POST forms use their declared encoding (URL-encoded by default). The activated submitter's name, value, and form overrides are honored. Canceled submissions do not send a fetch request. Dialog forms and forms targeting another browsing context retain native behavior. `fetchOptions` overrides the generated fetch options.

### Template safety

Route `element` strings and `templateUrl` responses are parsed as HTML and must be trusted. Do not interpolate user-provided content into them. For untrusted markup, sanitize it before supplying a DOM node, for example with `DOMPurify.sanitize(input, { RETURN_DOM_FRAGMENT: true })`; use a sanitizer configured for your application's allowed elements and attributes and sanitize server-rendered output as well. Verify the rendering dependency's Trusted Types compatibility before enforcing a Trusted Types policy.

```js
const router = new Router([
  {
    path: "/",
    restoreScroll: true, // defaults to true
  },
  {
    path: "/about",
    templateUrl: "/about.html",
    title: "About",
    leave: ({ from, to, params, state }) => {},
  },
  {
    path: "/contact/:name",
    element: "<h2>Drop a message on [...]</h2>" // or an actual Node Element,
    beforeEnter: ({ from, to, params, state }) => {},
    afterEnter: ({ from, to, params, state }) => {},
  },
]);
```

### Server-rendered initial route

Set `data-router-path` on the route outlet to current pathname, optionally including query string, when server already rendered that route:

```html
<main data-outlet data-router-path="/about">Server-rendered content</main>
```

When the marker matches a configured route, the constructor adopts the existing DOM, skips the duplicate initial template request and render, then consumes the marker. Later navigation behaves normally. Missing or stale markers keep the original client-rendered startup behavior.

Use `router.destroy()` when the router's document ownership ends, such as an
HMR replacement or an island teardown. It cancels pending router work and
releases pending lifecycle work for the router instance.

### go

- Takes a path, a state object and optional params. Will redirect to the path.

### removeRoute

- Removes a route from the route registry.

### addRoute

- Adds a route object to the route registry.

### modifyRoute

- Replaces a route with a new one in the route registry.

`router.routes` returns a frozen snapshot for inspection. Use `addRoute`, `removeRoute`, and `modifyRoute` for mutations. Only one `Router` instance should own browser navigation per document.

### changeOptions

- Replaces the router options.

### static getParams

- Returns the params as key-value pair.
