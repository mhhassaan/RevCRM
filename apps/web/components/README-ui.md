# UI primitives (Workbench / Mist)

Import everything from `@/components/ui`. Tokens live in `app/globals.css` (13px base, `text-sm` = 13px, indigo-600 accent, hairline slate borders, `shadow-seg`, `shadow-menu`, `shadow-dialog`, `press` utility, `animate-pop|dialog|toast|fade`).

- Controls: `Button` (primary/secondary/danger/ghost, sm/md, `icon`; `buttonClass()` styles a `<Link>` as a button), `Input`/`Select`/`Textarea` (`label`, `hint`, `error`), `SearchSelect` (async search combobox for record pickers, see below), `Segmented`, `Switch` (role="switch", `label` is its accessible name), `Tabs`, `Kbd`.
- Display: `Badge` (neutral pill, `tone` only colours a small dot; `dot="#hex"`), `Dot`, `Card` (`title`, `actions`, `flush`), `Table/THead/TBody/Tr/Th/Td` (dense, sticky header), `Pagination` (pass `pageSize` for "1-15 of 30"), `EmptyState`, `Loading`, `Skeleton`/`SkeletonRows`, `Alert`.
- Overlays: `Modal` (portal, focus trap, Escape), `ConfirmDialog`, `Popover` and `Menu` (origin-aware, `trigger` is a button element), `Tooltip` (400ms first, instant after), `useToast()` (`toast("Saved", { action: { label: "Undo", onClick } })`).
- Shell: `components/Page.tsx` (padded scrolling body for plain pages) and `<PageHeader title actions />` (portals the title and primary action into the 48px top bar; works from any page or layout). `useCurrentUser()` and `useShell()` come from `AppShell`.
- `lib/format.ts`: `formatDay` (due dates), `formatRelative` (timestamps), `plural`, `initials`, `STATUS_COLOR`/`STAGE_COLOR` (dots only).
- `lib/hooks.ts`: `useUrlState`, `useApi`, `useDebounced`, `notifyTasksChanged()` (refreshes the sidebar overdue badge), `useOnNewParam(cb)`.

- `SearchSelect<T>`: use it instead of a `Select` whenever the options are records (leads, companies, contacts, deals) so the list is never cut off at the first page. Props: `endpoint` (list endpoint with `search`; `${endpoint}/:id` loads the current selection when `initialLabel` is not given), `getLabel`, `getSub`, `noun`/`nounPlural` for the messages, `required` (native validity), `clearable` (optional fields), `placeholder`. Debounced 200ms, 20 rows, results follow the list endpoint's ownership rules. ARIA combobox: ArrowUp/Down, Enter picks, Escape closes the list first and the dialog second.

Conventions
- "New x" commands (palette, dashboard button) navigate to `/<section>?new=1`; the page or list layout that owns the create form calls `useOnNewParam(() => setOpen(true))`.
- Master-detail (Leads, Deals table, Contacts, Companies): `app/(app)/<x>/layout.tsx` renders the list pane (~420px, owns search/filters/pagination, J/K/Enter, `/` focuses search, state in URL params) beside `{children}`; `page.tsx` is the empty "Select a ..." state and `[id]/page.tsx` the detail. Use `router.push` to select, keep the list's search params on the detail URL. `<main>` is `relative flex-1 overflow-auto`, so a layout can use `h-full` and scroll its panes itself.
- No coloured borders/strips, no arrow glyphs (use breadcrumb text "Leads / Name"), no `transition-all`; status colour is a dot or text only.
