---
name: grill-with-docs
description: A relentless interview to sharpen a plan or design, which also creates docs (ADR's and glossary) as we go.
disable-model-invocation: true
---

Search the repository being grilled for `CONTEXT.md`. When a directory contains both `CONTEXT.md` and `GLOSSARY.md`, stop and report that conflict. Do not offer a choice for that directory, and do not move or edit either file there.

When the repo root contains both `CONTEXT-MAP.md` and `GLOSSARY-MAP.md`, report that conflict. Do not move or edit `CONTEXT-MAP.md`. When that `CONTEXT-MAP.md` links to a `CONTEXT.md`, do not offer Migrate for that file. Report that moving it would leave that link pointing at a `CONTEXT.md` that is no longer there. Leave that file in place. Read that `CONTEXT.md` as the glossary for its directory. When a term is resolved, write it to that `CONTEXT.md`. The `GLOSSARY.md` update in principle-domain-modeling does not apply to that directory.

When a directory contains `CONTEXT.md` and no `GLOSSARY.md`, tell the user that the repository uses `CONTEXT.md` and ask them to choose one of these for that file, unless the repo root contains both `CONTEXT-MAP.md` and `GLOSSARY-MAP.md` and `CONTEXT-MAP.md` links to that file:

- Migrate: move the file to `GLOSSARY.md` in the same directory and edit it so it matches [GLOSSARY-FORMAT.md](../principle-domain-modeling/GLOSSARY-FORMAT.md). When a root `GLOSSARY-MAP.md` exists, change each link to that `CONTEXT.md` so it points at the new `GLOSSARY.md`. If the map had no such link and has no link to the new `GLOSSARY.md`, add a Contexts entry for the new `GLOSSARY.md` in the form in GLOSSARY-FORMAT.md. Do not run a script. Read that `GLOSSARY.md`.
- Stay: leave `CONTEXT.md` in place and read that `CONTEXT.md` as the glossary for its directory. When a term is resolved, write it to that `CONTEXT.md`. The `GLOSSARY.md` update in principle-domain-modeling does not apply to that directory.

Repeat that check for each directory.

When the repo root has `CONTEXT-MAP.md` and no `GLOSSARY-MAP.md`, and at least one `CONTEXT.md` was moved to `GLOSSARY.md`, move `CONTEXT-MAP.md` to `GLOSSARY-MAP.md`. In that map, change each link to a moved `CONTEXT.md` so it points at the new `GLOSSARY.md`. Leave each link to a `CONTEXT.md` that stayed. If a moved `GLOSSARY.md` has no link in that map, add a Contexts entry for it in the form in GLOSSARY-FORMAT.md. Use the glossary heading as the context name, the new `GLOSSARY.md` path as the path, and the glossary's opening sentence as the description. Set the heading to `Glossary Map`. Put each existing Contexts entry in the form in GLOSSARY-FORMAT.md, keeping the same context name, path, and description. Keep the Relationships section text. Do not run a script.

Then read the glossary for the session. When `GLOSSARY-MAP.md` exists, read it and then read each glossary it lists for the current topic. For a directory the user chose to stay on, read that `CONTEXT.md`. When the repo root contains both `CONTEXT-MAP.md` and `GLOSSARY-MAP.md`, read each `CONTEXT.md` that `CONTEXT-MAP.md` links to. When `GLOSSARY-MAP.md` does not exist, read the root `GLOSSARY.md`, or the root `CONTEXT.md` when the user chose to stay on it. When the repo root has `CONTEXT-MAP.md` and no `GLOSSARY-MAP.md`, read that file's Relationships section. When the session states how one context affects another, state that effect as the matching Relationships entry states it.

Call the Skill tool twice, for "principle-grilling" and "principle-domain-modeling".

Glossary and ADR formats live in the principle-domain-modeling skill: [GLOSSARY-FORMAT.md](../principle-domain-modeling/GLOSSARY-FORMAT.md) and [ADR-FORMAT.md](../principle-domain-modeling/ADR-FORMAT.md).
