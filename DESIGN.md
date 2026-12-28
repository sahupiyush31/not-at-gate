# Design System — Not At Gate

## 1. Visual Direction
Minimal, warm editorial interface matched directly to the **Not At Gate** logo (`public/logo.png`), paired with a gentle falling petal canvas (`sakura-rain`) in matching warm sand tones. No background grids, no decorative gradients, and no card-box clutter—structure is created through clean typography, generous spacing, and hairline `1px` dividers (`#ebd9cb`).

## 2. Color Palette (Extracted from `public/logo.png`)
- **Primary Background:** `#fdfbf3` (Warm Cream / Ivory)
- **Elevated Surface (Inputs, Dropdowns, Banners):** `#f7f2ea` (Soft Linen)
- **Borders / Hairline Dividers:** `#ebd9cb` (Warm Sand) and `#d2bcae` (Stronger Control Border)
- **Primary Ink & Headings:** `#3b2114` (Deep Espresso)
- **Primary Accent & Buttons:** `#7a3e22` (Rich Espresso Brown, hover `#63311a`) with `#fdfbf3` text on solid buttons
- **Secondary / Muted Text:** `#5c3a28`, `#6b4430`, `#834b30` — high-contrast warm brown tones on `#fdfbf3`
- **Urgent / Error Semantic Accent:** `#b42318` (Warm Crimson) with `#fef3f2` tint used strictly for errors, revocations, and **DELIVER NOW** urgent alerts

## 3. Typography
- **Sans-Serif:** System geometric sans (`font-sans`, antialiased, `cv02`/`cv03`/`cv04`/`cv11` font features)
- **Monospace:** `font-mono` for tracking/AWB numbers, 4-digit PINs, building codes, and KPI counts
- **Scale & Tone:** Sentence-case headings (`font-bold tracking-tight`), uppercase tracked eyebrow labels (`text-xs font-semibold uppercase tracking-widest text-[#7a3e22]`), and concise, everyday operational copy without jargon.

## 4. UI Components & Layout Patterns
- **Clickable Brand Header (`BrandMark.tsx`):** Top-left `public/logo.png` + `Not At Gate` wordmark wrapped in `<Link href="/">`, plus matching browser favicon in `src/app/layout.tsx`.
- **Divided Lists & Forms:** Content sections use `divide-y divide-[#ebd9cb]` and `border-y border-[#ebd9cb]` instead of nested rounded cards.
- **Touch & Mobile Ergonomics:**
  - `overflow-x-hidden` on `html` and `body`
  - Minimum `40px–44px` tap targets (`min-h-[40px]`, `min-h-[44px]`, `h-14` PIN keypad)
  - `min-w-0` and `break-all` on long emails and tracking numbers
  - Dedicated mobile user/role bar in `AppShell` (`sm:hidden`)
- **Accessibility:** `focus-visible:ring-2 focus-visible:ring-[#7a3e22]`, `aria-live="polite"` regions for real-time updates, and `respectReducedMotion={true}` on `SakuraCanvas` and `MotionConfig`.
- **Gatey Floating Voice Widget (`GateyVoiceWidget.tsx`):**
  - Circular `60×60px` floating button displaying **Priya**'s official Voqalize portrait (`@voqalize/avatar`), draggable smoothly anywhere on the viewport with `localStorage` position persistence.
  - Warm ivory panel (`#fdfbf3`, border `#ebd9cb`) opens smartly inward toward the viewport center depending on the button's position.
  - Shows a live lip-synced WebGL 2 `<Avatar>` inside the panel during active calls, an **English / ಕನ್ನಡ** pill toggle (`#7a3e22` active), mute/unmute, end-call crimson button (`#b42318`), and a subtle drag/privacy hint.
  - Live-call indicator ring uses `#16a34a` only while a voice session is actively connected.
