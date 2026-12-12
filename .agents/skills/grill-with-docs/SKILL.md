---
name: grill-with-docs
description: A relentless interview to sharpen a plan or design, which also creates docs (ADR's and glossary) as we go.
disable-model-invocation: true
---

Search the repo being grilled for `CONTEXT.md`. When a directory has both `CONTEXT.md` and `GLOSSARY.md`, stop and report that conflict. Do not offer a choice for that directory, and do not move or edit either file there.

When the repo root has both `CONTEXT-MAP.md` and `GLOSSARY-MAP.md`, report that conflict. Do not move or edit `CONTEXT-MAP.md`. When that `CONTEXT-MAP.md` links to a `CONTEXT.md`, do not offer Migrate for that file. Report that moving it would leave that link pointing at a `CONTEXT.md` that is no longer there. Leave that `CONTEXT.md` in place. Read that `CONTEXT.md`. When a term is resolved, write it to that `CONTEXT.md`. The `GLOSSARY.md` update in principle-domain-modeling does not apply to that directory.

When a directory has `CONTEXT.md` and no `GLOSSARY.md`, tell the user that the repo uses `CONTEXT.md` and ask them to choose one of these for that `CONTEXT.md`, unless the repo root has both `CONTEXT-MAP.md` and `GLOSSARY-MAP.md` and `CONTEXT-MAP.md` links to that `CONTEXT.md`:

- Migrate: move that `CONTEXT.md` to `GLOSSARY.md` in the same directory and edit it so it matches [GLOSSARY-FORMAT.md](../principle-domain-modeling/GLOSSARY-FORMAT.md). When the repo root has `GLOSSARY-MAP.md`, change each link to that `CONTEXT.md` so it points at the new `GLOSSARY.md`. If that `GLOSSARY-MAP.md` had no such link and has no link to the new `GLOSSARY.md`, add a Contexts entry for the new `GLOSSARY.md` in the form in GLOSSARY-FORMAT.md. Do not run a script. Read that `GLOSSARY.md`.
- Stay: leave `CONTEXT.md` in place. Read that `CONTEXT.md`. When a term is resolved, write it to that `CONTEXT.md`. The `GLOSSARY.md` update in principle-domain-modeling does not apply to that directory.

Repeat that check for each directory.

When the repo root has `CONTEXT-MAP.md` and no `GLOSSARY-MAP.md`, and at least one `CONTEXT.md` was moved to `GLOSSARY.md`, move `CONTEXT-MAP.md` to `GLOSSARY-MAP.md`. In that `GLOSSARY-MAP.md`, change each link to a moved `CONTEXT.md` so it points at the new `GLOSSARY.md`. Leave each link to a `CONTEXT.md` that stayed. If a moved `GLOSSARY.md` has no link in that `GLOSSARY-MAP.md`, add a Contexts entry for it in the form in GLOSSARY-FORMAT.md. Use the heading of that `GLOSSARY.md` as the context name, the new `GLOSSARY.md` path as the path, and the opening sentence of that `GLOSSARY.md` as the description. Set the heading to `Glossary Map`. Put each existing Contexts entry in the form in GLOSSARY-FORMAT.md, keeping the same context name, path, and description. Keep the Relationships section text. Do not run a script.

When the repo root has `GLOSSARY-MAP.md`, read it and then read each file it lists for the current topic. For a directory the user chose to stay on, read that `CONTEXT.md`, and when a term is resolved, write it to that `CONTEXT.md`. When the repo root has both `CONTEXT-MAP.md` and `GLOSSARY-MAP.md`, read each `CONTEXT.md` that `CONTEXT-MAP.md` links to, and when a term is resolved, write it to that `CONTEXT.md`. When the repo root has no `GLOSSARY-MAP.md`, read the `GLOSSARY.md` at the repo root, or the `CONTEXT.md` at the repo root when the user chose to stay on it. When the repo root has `CONTEXT-MAP.md` and no `GLOSSARY-MAP.md`, read the Relationships section of that `CONTEXT-MAP.md`. When the session states how one context affects another, state that effect as the matching Relationships entry states it.

Call the Skill tool twice, for "principle-grilling" and "principle-domain-modeling".

Glossary and ADR formats live in the principle-domain-modeling skill: [GLOSSARY-FORMAT.md](../principle-domain-modeling/GLOSSARY-FORMAT.md) and [ADR-FORMAT.md](../principle-domain-modeling/ADR-FORMAT.md).
