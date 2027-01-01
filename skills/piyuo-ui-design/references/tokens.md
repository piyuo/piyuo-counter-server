# Tokens and sources

Baseline: Demo Server [approved PR 75](https://github.com/piyuo/piyuo-counter-server/pull/75), final head `80975e7d492175b71e02fe884a74f22d98e91131`, especially `app/globals.css` and `components/`; App redesign commit `fbe2f43f19a2022163983acb2749448ce17c8bbe`, `apps/counter_app/lib/app_shell/app_theme.dart` and `control_panel/dashboard_style.dart` in the Counter repository. Verify current implementations when working; use these revisions to resolve history. The issue's App PR 383 link did not resolve; the local App commit identifies #383 as its issue. The server's `docs/server-build/DASHBOARD_DESIGN_GUIDELINE.md` includes illustrative proposals: implementation wins where they differ.

| Semantic role | Light | Dark |
|---|---|---|
| Page / App panel | #F2F2F7 | #1C1C1E |
| Card / paper | #FFFFFF | #2C2C2E |
| Primary text | #18181B | #F5F5F7 |
| Secondary text | #71717A | #A1A1AA |
| Accent / interaction / primary series | #1769CC | #64A5FF |
| Success / live | #248744 | #55CE80 |
| Divider / outline | #E5E5EA | #3D3D40 |
| Unavailable chart slot | #E9E9EE | #414145 |
| Hover / elevated tint | #ECECF1 | #353537 |
| On accent | #FFFFFF | #101820 |
| Web comparison series | #92929D | #777781 |
| Web text on canvas | #64646D | #A1A1AA |

App on-success is white / #102018. Error uses Flutter's `colorScheme.error` (seed-derived), not a shared fixed red; web has no universal error or warning token in this baseline. Derive appropriate semantic states from the platform theme and check contrast; do not invent a purported approved constant. Selection uses accent outline/check, hover uses tint; focus must remain separately visible. Use semantic roles rather than literal colors in components. The web's darker light canvas label is a deliberate contrast difference from App secondary text.

Web: system sans, 15px/1.5 body and tabular numerals; heading 32px/600, section 20px/600, card values 32px/600, supporting text 13px. Canvas width max 1200px; gutter 24px (16px at ≤600), section gap 28px (24px mobile), card gap 12px, card padding 20px (16px mobile), compact padding 16px, hero/card/control radii 20/18/10px, selection outline 1.5px. Inputs and buttons min-height 42px, metric icons 20px, chevrons 16px. Use CSS variables and existing classes; 42px is the existing web baseline, not a universal accessibility guarantee.

Flutter: `DashboardStyle` is authoritative: gaps 4/8/24, content/card inset 12, hero inset 16, radii 20/18, outline 1.5, metric/heading/action icons 16/22/22, minimum tap height 44 logical pixels. Hero value 48/600, metric value 30/600, heading 22/600, section 18/600, labels 12–14 regular/500, toolbar 11; numeric styles use tabular figures. Heartbeat heights 40 hero / 24 card; hourly chart 148 plus 22 axis. Use `ThemeData.colorScheme` and `DashboardStyle`; default CardTheme radius 16 is distinct from dashboard card radius 18. Respect text scaling, contrast and platform input needs rather than freezing every component to a pixel value.
