# ADR-0055: Type that follows the phone, and motion on a spring of our own

The foundations of the design overhaul (#118).

- **Type:** IBM Plex in one scale of five steps, each with its own line height and letter spacing. On an iPhone, the whole scale follows the phone's own text size.
- **Surfaces:** the bars have a surface of their own, and it goes solid when the phone asks for reduced transparency or more contrast.
- **Motion:** things move on a spring of our own, described with Apple's two values rather than a library's.

- **Status:**
  - IBM Plex kept and spaced for each size, and glass only on the bars: accepted, decided by the product owner on Dec 16 (Q63, Q64).
  - The scale's values, the iPhone text size, the Increase Contrast palette and a spring of our own: recommended, with no objection yet.
- **Date:** 2026-12-16
- **Deciders:** Product owner; Claude (principal architect), for the design
- **Decision register:** D-57
- **Amends:** [ADR-0049](0049-the-carbon-identity.md), whose type table named sizes and weights but no line height, letter spacing or title size

## Context

The product owner asked what an overhaul guided by Apple's design guidance would take, then answered its four questions on Dec 16 (Q62–Q65). Phase 0 (#117) moved every screen onto shared parts without changing what they draw. Phase 1 sets the foundations the later phases build on. Four things were true of the type before it:

- **No line height or letter spacing anywhere.** The screens used five sizes (12, 14, 16, 18 and 24 px), with Tailwind's default line heights and no letter spacing. Large and small text were spaced alike.
- **A flat hierarchy.** 86% of sized text was 12 or 14 px. A screen's title was 24 px, only half again its body.
- **The phone's text size was ignored.** iOS sets its own body text at 17 pt and lets a person make it larger or smaller (Dynamic Type). Safari doesn't pass that setting to a page unless the page asks for the system's body font, so ExpenseWise stayed at 16 px whatever the person chose.
- **Asking everywhere would break the Mac.** On a Mac, the same keyword means 13 px, which would shrink the whole app.

## Decision

### 1. One type scale

| Step | Size | Line height | Letter spacing | Used for |
| --- | --- | --- | --- | --- |
| `text-xs` | 12 px | 18 px | +0.01 em | Small print, tab labels |
| `text-sm` | 14 px | 20 px | +0.002 em | Secondary text, buttons, field names |
| `text-base` | 16 px | 22 px | −0.005 em | Body; section headings in SemiBold |
| `text-lg` | 18 px | 24 px | −0.01 em | A sheet's title, a key figure |
| `text-title` | 28 px | 34 px | −0.022 em | A screen's title, in Bold |

Sizes are at a 16 px root, the root on a computer. Each step is set tighter than the one below it, and leads less, as Apple sets its own text. The steps live once in `apps/web/app/globals.css` as Tailwind theme values, so every screen takes them from its existing size classes.

### 2. The phone's own text size

- **What:** on an iPhone, the root takes the system body size, `font: -apple-system-body`. That is 17 px at the standard setting, the size iOS uses for its own body text, and every step scales with it.
- **Only iOS:** the rule applies only where `-webkit-touch-callout` exists, which is iOS alone, so a Mac keeps 16 px.
- **The check:** every signed-in screen is checked on the iPhone at 23 px, iOS's largest text size before the accessibility sizes (R-LARGEST-TEXT). Nothing may overlap, be cut off or scroll sideways.

### 3. Surfaces and the phone's settings

- **The bars' surface:** the bars get a surface of their own, `--bar` and `--bar-blur`: paper at 86%, blurred, for the glass phase 2 brings (#119).
- **Reduced transparency or more contrast:** when the phone asks for either, the surface is solid paper with no blur (Q64).
- **More contrast:** secondary text (`--ink-2`, `--ink-3`) and rules move towards ink, in both themes. Nothing changes for anyone who hasn't asked.

### 4. A spring of our own

- **Two values:** things that move settle on a spring described as Apple describes its own: a damping ratio and a response (R-SPRING).
  - Damping 1, so they arrive without bouncing.
  - A response of 0.35 s.
  - Damping 0.8 only after a flick.
- **Flicks:** a flick lands where its speed would carry it, slowing at iOS's scroll rate, 0.998 a millisecond.
- **Reduced motion:** when the phone asks for less motion, things fade rather than slide.
- **Where:** the values are in `apps/web/app/ui/motion.ts`. The spring itself comes with the Capture sheet in phase 2 (#119).

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| The system font, SF Pro | The product owner kept IBM Plex (Q63). It is the brand, and lines figures up the same on every phone. |
| Keep 16 px on the iPhone | Ignores the person's text size, which WCAG 1.4.4 and Apple's guidance both ask an app to follow. |
| Follow the text size everywhere | On a Mac the system body size is 13 px; every screen would shrink. |
| The Motion library, or React Spring | About 30 KB or more, and another dependency to keep patched, for a handful of interactions. A spring is a few dozen lines of tested code. |
| CSS transitions for what a finger moves | A transition can't be caught mid-way or carry the finger's speed; a sheet would finish its animation before following the finger again. |
| Section headings at 18 px, as ADR-0049's table said | The screens set them at 16 px SemiBold. At the iPhone's 17 px they are Apple's own headline size, so the table now says what the screens do. |

## Consequences

### Positive

- One place sets the type for every screen. A size, a line height or a letter spacing changes once.
- A person who sets larger text on their iPhone gets it in ExpenseWise too.
- A screen's title reads as one, at 28 px.
- Increase Contrast and Reduce Transparency are honoured.

### Negative

- **Slightly larger on an iPhone.** At the standard text size, everything is about 6% larger than before, so a screen shows a little less at once.
- **Taller tab bar.** Small print leads 18 px rather than 16, which makes the tab bar's labels a little taller.
- **The spring is ours to maintain.** It needs its own tests when it arrives (#119).
- **A second palette.** The Increase Contrast colours have to be kept in step with the theme's.

## Exit path / reversibility

- **The scale:** values in one `@theme` block.
- **The iPhone text size:** remove one `@supports` block to return to 16 px.
- **The spring:** behind `motion.ts`, so a library can replace it without touching a screen.

## Links

- [ADR-0049](0049-the-carbon-identity.md), [docs/brand.md](../brand.md), [docs/04-app-design.md](../04-app-design.md)
- NFR-UX-09, NFR-UX-10, NFR-UX-11, US-UX-10, R-SPRING, R-LARGEST-TEXT, #118, #119
