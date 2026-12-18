# Design

## Context

The existing live scoring face uses Uchiva navy and a rose ball marker. The watchOS picker occupies a clipped strip on hardware. The management page also auto-returns after eight seconds.

## Decisions

- Use two large explicit gesture choice rows on both watches with a label and selected checkmark. Place deliberate selection in its own management state with an explicit return action and no auto-return during selection. Retain the local watch preference and existing scoring gesture classifier.
- Use a rose-tinted contrasting serving row, high-contrast ink and a static serve label derived from the projected score. Reserve equivalent vertical space for the label in both rows and use wearer-first ordering across modes. Keep both entire faces as a single scoring surface.
- Present one status line with rejection and reconciliation feedback ahead of transient cues and ordinary scoring permission. Preserve appropriate tactile switch-hands feedback and accessible state. Keep scoring input constrained by existing authorization and pending action gates.
- Review affected screenshots at native device sizes using fictional players and update the public showcase.

## Risks / Trade-offs

- Smaller round faces can clip full-width rows or long names. Keep rows inside the safe central chord, clamp names and reserve stable numeric score space.
- Ambient and reduced-motion behavior require a legible static indication without glow or animation.
