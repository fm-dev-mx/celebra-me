---
name: invitaciones
description: |
  Celebra-me invitation procedures, one mode each: invitation-preparation, client-invitation-audit,
  design-reference-to-build, invitation-visual-iteration, invitation-rhythm. Pick one mode and read
  only its file under modos/.
domain: workflow
version: 1.0.0
when_to_use:
  - Start or resume the conversational preparation of a real client invitation
  - Audit a real client invitation, classify facts and assets, split client vs reusable work
  - Build from supplied visual references (invitation, demo, landing, dashboard)
  - Run owner feedback rounds on an invitation's look
  - Design or review the section rhythm of an invitation profile
preconditions:
  - AGENTS.md
  - .agent/rules/gatekeeper.md
  - docs/core/invitation-creation-contract.md
related_skills:
  - theme-architecture
  - frontend-design
  - copywriting-es
  - animation-motion
related_docs:
  - docs/core/invitation-creation-contract.md
  - .agent/templates/invitation/preparation-state.md
---

# Invitaciones

One skill, five modes. Choose **one** mode, read only its file under `modos/`, and follow it in
full, including its own preconditions and limits. Do not read the other modes. Each mode file keeps
its own frontmatter (preconditions, related docs) as that mode's contract.

| Mode                          | Ask for it with                                                                                 | File                                   |
| ----------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------- |
| `invitation-preparation`      | "prepara la invitación de X", "retoma la preparación", "intake de la invitación"                | `modos/invitation-preparation.md`      |
| `client-invitation-audit`     | "audita la invitación del cliente", "clasifica los assets", "spec de dos carriles"              | `modos/client-invitation-audit.md`     |
| `design-reference-to-build`   | "construye desde esta referencia", "diseña con estas imágenes de referencia"                    | `modos/design-reference-to-build.md`   |
| `invitation-visual-iteration` | "ronda de comentarios visuales", "ajusta la invitación según el dueño", "falla el guard visual" | `modos/invitation-visual-iteration.md` |
| `invitation-rhythm`           | "ritmo de la invitación", "cadencia entre secciones", "valida el perfil visualmente"            | `modos/invitation-rhythm.md`           |

The mode arrives as the first argument (`invitaciones client-invitation-audit`). Without one, deduce
it from the request; if it cannot be deduced, ask. `invitation-preparation` loads
`client-invitation-audit` when it says so; the audit mode loads files from `references/` only as its
own text names them. Shared templates live in `references/` and are read on demand.

## Contract

- **Triggers:** the phrases in the table and `invitaciones <mode>`.
- **Outputs:** those of the chosen mode.
- **Related:** the dotfiles `/revisar-invitacion` skill audits a published invitation section by
  section; it does not replace these procedures.
- **Never does:** publish, apply database changes or touch Production; each mode adds its own
  limits.
