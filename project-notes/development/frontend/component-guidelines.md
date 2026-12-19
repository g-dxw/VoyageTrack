# Component Guidelines

Components are Svelte 5 files. For new controls, use the existing shadcn-svelte
primitives in `web/src/lib/components/ui/` first. Add missing primitives from the
official `nova` registry; do not reimplement buttons, selects, sheets, tables or
menus, or introduce a second UI kit. Prefer composition in a page or a Svelte
snippet over a new wrapper. Reuse domain components such as `base/search.svelte`,
`base/editor.svelte`, `base/pagination.svelte`, maps and the article renderer.

The registry configuration is `web/components.json`. SvelteKit 3 resolves the
project's `#lib/*` imports, not `$lib`. Check generated imports (`index.ts`,
`.svelte.ts`) and preserve project adaptations on update: localized labels,
file inputs binding `files` without writing a non-empty `value`, editor shortcuts
and active sidebar state. Theme values come from `src/css/theme.css` and
`src/css/shadcn.css`, including content rendered through a portal. Do not
hard-code per-page palettes. Test both themes, keyboard and touch navigation.

The root layout owns one `Sidebar.Provider` so the collapse preference survives
navigation between public pages, the personal center and administration.
`nav_bar.svelte` renders their shared shadcn sidebar and mobile sheet. Both
`public_shell.svelte` and `workspace_shell.svelte` use `header_actions.svelte` for
language, theme and the account menu. Keep the same avatar trigger, menu items
and destinations across pages. On mobile, keep the theme toggle and guest
login in the public drawer footer. Signed-in actions live in the avatar menu.
`config/account_navigation.ts` matches grants to the active user for both the
menu and the admin sidebar; server-side authorization remains mandatory.

`config/public_navigation.ts` supplies the same Explore links for all public
pages, including other users' profiles. Tools stays hidden until it has a
visible entry. The avatar's Personal center link opens the owner's profile.
Only the owner's profile and settings use `config/personal_navigation.ts`,
with a Back to site link in the sidebar footer. The admin menu in `(workspace)/+layout.svelte` remains
permission-filtered. Public routes provide their own `main` inside the `public`
inline-size container; use its width for content grids and map panels, since
the sidebar can open and close without changing viewport width.

`/login` is a standalone page under the same provider. Keep the announcement,
language and theme controls, but omit the sidebar and account menu. The photo
is desktop-only; the form uses 52px controls and must scroll for long provider
lists. Registration and `/login/redirect` keep the normal public shell.

Keep page data loading in route `load` functions and pass the resulting data into components. Components may use stores or browser APIs when they own the interaction, but keep PocketBase and server-only imports behind the client boundary in `web/src/lib/pocketbase.ts`.

Use Tailwind utility classes for local layout and shared rules/tokens in `web/src/css/theme.css`, `components.css`, and `app.css`. Preserve responsive and dark-mode classes. Labels, keyboard access, focus states, and semantic buttons/links are required for interactive controls.

Reference examples: `web/src/lib/components/base/modal.svelte`, `web/src/lib/components/base/search.svelte`, `web/src/lib/components/map/style_switcher.svelte`, and `web/src/routes/trail/view/[handle]/[id]/+page.svelte`.

## Compact typography

Use the shared Tailwind `--text-*` scale in `css/app.css`, not per-page pixel overrides or `html { font-size: ... }`/zoom. At a default16px root the desktop scale is base15, lg17, xl18, 2xl22, 3xl28, 4xl32, 5xl40, 6xl48 and 7xl56px; sm14 and xs12 remain unchanged. Tokens live in an unlayered `:root` rule because `components.css` also imports the default Tailwind theme. Root rem geometry must remain unchanged so compact text does not shrink control heights or spacing.

Below40rem the base returns to1rem and text/editable controls have a1rem floor; never reduce mobile input text below the browser's readable default. Body/plain `.prose` use the same token with1.6 line height, while explicit prose size variants keep their own styling. Verify computed sizes, browser font enlargement, mobile overflow/control dimensions and theme/language switching using `tests/playwright/components/typography.spec.ts` and `header-language.spec.ts`.

## Compact layout

Shared controls use content-driven minimum heights: desktop regular36px/large40px and mobile44px. Button and custom-select labels must wrap and increase the control height rather than being clipped. Large Search uses48px desktop/52px mobile; its visible label is outside the relative input-row wrapper so the search icon and clear button stay vertically centered on the input, independent of label wrapping. Do not restore the obsolete bottom31px absolute offsets or62px minimum height.

Use `--app-header-height` for viewport-dependent map/list/editor heights (4rem on desktop and mobile). Below 48rem, navigation opens in a left sheet; navigating settings must not trigger autosave. Verify public/authenticated page reflow and navigation in `layout-density.spec.ts`, and multiline labels, labeled search alignment/clear behavior and empty modal footers in `compact-controls.spec.ts`.

Form `name` values are submission keys, not unique DOM identifiers. `TextField` preserves an explicit `id` or generates an instance ID using a standalone top-level `$props.id()` initializer; Select/FileInput also generate per-instance IDs and bind labels to them. Never assign repeated/empty names to `id`. Keep the multi-card `trail-modals.spec.ts` unique-ID regression green. Native closed `<dialog>` elements are already hidden; do not leave `aria-hidden="true"` on an open dialog. Close events are queued, so scroll-unlock assertions must poll for the event's completed state.
