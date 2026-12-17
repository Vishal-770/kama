# Workspace Rules — Tauri v2 Mobile App

These rules apply to **every prompt** in this workspace.

## 1. Package Manager
- **Always use `pnpm` and `pnpm dlx`** inside `mobile-app/`.
- Never use `npm`, `npx`, `yarn`, or `bun`.
- Examples:
  - Install packages: `pnpm add <pkg>` / `pnpm add -D <pkg>`
  - Add shadcn/ui components: `pnpm dlx shadcn@latest add <component>`
  - Run Tauri commands: `pnpm tauri android dev`, `pnpm tauri android build`, `pnpm tauri dev`
  - Verify TypeScript & Vite: `pnpm build`

## 2. Mobile-First Native App UI (Not Website Design)
- Build every screen as a **native mobile application**, never as a website or landing page.
- **Forbidden web patterns**: desktop top navbars with links, hero banners, marketing footers, multi-column web grids, hover-only tooltips/menus, and wide-page containers.
- **Required mobile patterns**:
  - Full-viewport app shell using `min-h-dvh` / `h-dvh` with no unintended horizontal overflow (`overflow-x-hidden`).
  - Respect device safe areas (`env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`, `env(safe-area-inset-left)`, `env(safe-area-inset-right)`).
  - Use mobile navigation: sticky compact top app bar + thumb-reachable bottom tab bar, bottom sheets/drawers, and floating action buttons where appropriate.
  - Ensure touch-friendly targets (minimum `44px` / `h-11` or `size-11` for interactive controls) and active press feedback (`active:scale-[0.98]` or `active:opacity-80`).
  - Design primarily for mobile viewports (`360px`–`430px`) while staying clean and centered/constrained on larger screens.

## 3. Global CSS Colors Only
- **Use only semantic global CSS tokens** defined in `mobile-app/src/index.css` (e.g., `bg-background`, `text-foreground`, `bg-card`, `text-card-foreground`, `bg-primary`, `text-primary-foreground`, `bg-secondary`, `text-secondary-foreground`, `bg-muted`, `text-muted-foreground`, `bg-accent`, `text-accent-foreground`, `bg-destructive`, `border-border`, `ring-ring`).
- **Never hardcode** hex/rgb/oklch colors or raw Tailwind palette utilities (e.g., `bg-blue-500`, `text-slate-400`, `#ffffff`) inside components.
- All theme/palette customizations must be made in `mobile-app/src/index.css`.

## 4. Mobile-Suitable Components
- Use **shadcn/ui** (`pnpm dlx shadcn@latest add ...`) for mobile-appropriate primitives: `button`, `card`, `input`, `label`, `switch`, `tabs`, `badge`, `avatar`, `separator`, `skeleton`, `sheet`, `drawer`, `dialog`, `sonner`.
- For mobile-native patterns not covered by shadcn/ui (e.g., bottom tab bar, mobile top header, segmented control, list rows, pull-to-refresh, FAB), build clean, reusable components in `mobile-app/src/components/mobile/` using `@/lib/utils` (`cn`) and global CSS color tokens.
- Keep components small, accessible, and TypeScript-strict (`pnpm build` must pass with zero errors).
