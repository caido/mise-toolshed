---
name: grill-with-docs
description: A relentless interview to sharpen a plan or design, which also creates docs (ADR's and glossary) as we go.
disable-model-invocation: true
---

Search the repository being grilled for `CONTEXT.md`. When a directory contains both `CONTEXT.md` and `GLOSSARY.md`, stop and report that conflict. Do not offer a choice for that directory, and do not move or edit either file there.

When a directory contains `CONTEXT.md` and no `GLOSSARY.md`, tell the user that the repository uses `CONTEXT.md` and ask them to choose one of these for that file:

- Migrate: move the file to `GLOSSARY.md` in the same directory and edit it so it matches [GLOSSARY-FORMAT.md](../../principles/principle-domain-modeling/GLOSSARY-FORMAT.md). When a root `GLOSSARY-MAP.md` exists, change each link to that `CONTEXT.md` so it points at the new `GLOSSARY.md`. If the map had no such link and has no link to the new `GLOSSARY.md`, add a Contexts entry for the new `GLOSSARY.md` in the form in GLOSSARY-FORMAT.md. Do not run a script. Read that `GLOSSARY.md`.
- Stay: leave `CONTEXT.md` in place and read that `CONTEXT.md` as the glossary for its directory. When a term is resolved, write it to that `CONTEXT.md`. The `GLOSSARY.md` update in principle-domain-modeling does not apply to that directory.

Repeat that check for each directory.

Then read the glossary for the session. When `GLOSSARY-MAP.md` exists, read it and then read each glossary it lists for the current topic. For a directory the user chose to stay on, read that `CONTEXT.md`. When `GLOSSARY-MAP.md` does not exist, read the root `GLOSSARY.md`, or the root `CONTEXT.md` when the user chose to stay on it.

Call the Skill tool twice, for "principle-grilling" and "principle-domain-modeling".

Glossary and ADR formats live in the principle-domain-modeling skill: [GLOSSARY-FORMAT.md](../../principles/principle-domain-modeling/GLOSSARY-FORMAT.md) and [ADR-FORMAT.md](../../principles/principle-domain-modeling/ADR-FORMAT.md).
