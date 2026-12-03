# apps/portal/features/admin/components/

## Responsibility

Provides the client-side Administration console shell: the twelve-tab strip, icon mapping,
and synchronization between the selected tab and the `?tab=` URL parameter.

## Design

- `AdminTabs.tsx` is a client component built on the shared Radix `Tabs` primitives. It
  renders the tab triggers for small screens (`md:hidden`) using the shared admin icon map
  and accepts the active value plus a change callback.
- `AdminTabsClient.tsx` reads the current search params, preserves unrelated params, and
  calls `router.replace` when the tab changes so the server can render the selected panel
  without a full browser navigation.
- Desktop navigation is intentionally owned by `@repo/ui/DepartmentLayout`; this folder does
  not duplicate the sidebar. The desktop sidebar derives from `ADMIN_TABS` in
  `@repo/departments/data-access`, which exposes the twelve console panels via the nested
  `General` section plus the standalone operational consoles.
- The shell renders children rather than mounting every panel, keeping the client bundle
  limited to the active tab body.

## Flow

User selects a tab → `onValueChange` → `AdminTabsClient` updates `?tab=` with
`router.replace(..., { scroll: false })` → App Router server render selects the matching
tab component → children hydrate.

## Integration

- Route: `apps/portal/app/admin/page.tsx` and `layout.tsx`.
- Shared UI: `@repo/ui/components/ui/tabs`, `@repo/ui/admin-icons`.
- Navigation contract: `ADMIN_TABS` / `ADMIN_DEPARTMENT` from
  `@repo/departments/data-access`.
- Verification: `AdminTabs.test.tsx` and the admin route tests in
  `apps/portal/app/admin/`.
