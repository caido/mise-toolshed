---
name: best-practices-function-naming
description: "Recommended function verbs, the synonyms to avoid, and how to judge a name before writing it. Use when naming a function, reviewing a function name, or splitting a function whose body doesn't match its verb."
---

# Function naming

Recommendations for function names. This skill adds no lint rule and no CI check.

## Table of contents

- [What a name says](#what-a-name-says)
- [How to judge a name](#how-to-judge-a-name)
- [Verbs](#verbs)
  - [parse_](#parse_)
  - [to_\<target\>](#to_target)
  - [is_](#is_)
  - [get_](#get_)
  - [build_](#build_)
  - [create_](#create_)
  - [delete_](#delete_)
  - [upsert_](#upsert_)
  - [update_](#update_)
  - [send_](#send_)
  - [setup_\<x\>](#setup_x)
  - [main](#main)
  - [run](#run)
  - [log](#log)
  - [close](#close)
- [When no verb fits](#when-no-verb-fits)

## What a name says

A name states the action, the object, and the inputs and outputs.

- Use one verb from this skill as the action.
- The object is the thing that verb applies to. In `to_<target>` and `setup_<x>`, `<target>` and `<x>` are that object.
- The inputs and outputs are the rest of the name when the verb doesn't already name them. `parse_user_id` takes an external representation and returns a user ID. `to_json` returns JSON. `send_ack` sends an acknowledgment.

In snake case the verb is the prefix with its trailing underscore, as in `get_user`. In camel case the same verb is the first word, as in `getUser`. `to_` and `setup_` keep the object in both spellings: `to_json` or `toJson`, and `setup_database` or `setupDatabase`.

`run` is the whole name and takes no object suffix. `main`, `log`, and `close` are allowed as the whole name.

## How to judge a name

1. Read the body, including the functions it calls.
2. Write one sentence that states the action, the object, and the inputs and outputs. Leave the function's current verb out of that sentence.
3. Check that sentence against the verb's meaning in [Verbs](#verbs). The verb fits only when its meaning is true of the whole body.
4. When the meaning doesn't hold, the recommendation is to restructure the code as in [When no verb fits](#when-no-verb-fits), then name each resulting function with the verb that matches it.

## Verbs

### `parse_`

Converts an external representation into a value. Validation at the boundary is this conversion.

Good: `parse_user_id(raw) -> UserId` accepts a well-formed ID and returns that ID.

Bad: `validate_user_id(raw) -> None` rejects bad text and leaves the caller holding the unparsed text. A `require_` helper is this mismatch.

Synonyms to avoid: `validate_`, `require_`, `check_`, `decode_`, `convert_`, `from_`.

### `to_<target>`

Converts a value into the representation named by the object, including encoding. The object is part of the verb.

Good: `to_json(event) -> str` returns the JSON text and doesn't mutate state.

Bad: `to_json(event) -> None` sends the JSON.

Synonyms to avoid: `serialize_`, `encode_`, `format_`, `as_`, `into_`, `convert_`.

### `is_`

Returns a boolean and is side-effect-free.

Good: `is_expired(token) -> bool` uses the token's expiration and returns a boolean.

Bad: `is_expired(token) -> bool` mutates a `last_checked` timestamp and returns a boolean.

Synonyms to avoid: `check_`, `can_`, `should_`, `exists_`.

### `get_`

Retrieves a value and doesn't mutate state. I/O is allowed when it doesn't mutate state.

Good: `get_user(user_id) -> User` retrieves the user and returns it.

Bad: `get_user(user_id) -> User` retrieves the user and mutates `last_seen`.

Synonyms to avoid: `fetch_`, `load_`, `read_`, `retrieve_`, `find_`, `query_`.

### `build_`

Constructs a value and doesn't execute it.

Good: `build_request(query) -> Request` constructs the request and returns it.

Bad: `build_request(query) -> Response` sends the request and returns the response.

Synonyms to avoid: `make_`, `construct_`, `assemble_`, `prepare_`, `compile_`.

### `create_`

Performs a create mutation for the named object.

Good: `create_user(input) -> User` performs the create mutation.

Bad: `create_user(input) -> User` returns a user value and doesn't perform the create mutation. That is `build_user`.

Synonyms to avoid: `add_`, `insert_`, `register_`, `make_`, `new_`.

### `delete_`

Performs a delete mutation for the named object.

Good: `delete_user(user_id)` performs the delete mutation.

Bad: `delete_user(user_id) -> DeletePlan` returns a plan and doesn't perform the delete mutation.

Synonyms to avoid: `remove_`, `destroy_`, `drop_`, `erase_`, `purge_`.

### `upsert_`

Performs one mutation that creates the named object when it is absent and replaces it when it is present.

Good: `upsert_setting(key, value) -> Setting` performs that mutation.

Bad: `upsert_setting(key, value) -> Setting` returns the setting and doesn't perform the mutation.

Synonyms to avoid: `save_`, `put_`, `merge_`, `sync_`, `write_`.

### `update_`

Performs an update mutation for fields of an existing named object. It doesn't create that object, and it doesn't replace that object.

Good: `update_last_seen(user_id, at)` performs the update mutation for `last_seen` on the existing user.

Bad: `update_user(input) -> User` creates the user when it is absent. That is `upsert_user`.

Synonyms to avoid: `set_`, `patch_`, `modify_`, `change_`, `edit_`, `touch_`.

### `send_`

Sends data or an acknowledgment.

Good: `send_ack(channel)` sends the acknowledgment and does nothing else.

Bad: `send_report(rows)` aggregates the rows, performs a create mutation for the report, and sends it.

Synonyms to avoid: `emit_`, `publish_`, `post_`, `dispatch_`, `notify_`, `push_`.

### `setup_<x>`

Sets up the object `<x>`. The object is part of the verb.

Good: `setup_database(config) -> Database` sets up the database and returns it.

Bad: `setup_database(config)` sets up the database and then executes the workload.

Synonyms to avoid: `init_`, `initialize_`, `configure_`, `bootstrap_`, `prepare_`, `install_`.

### `main`

The program entry. `main` is allowed as the whole name.

Good: `main()` is the program entry.

Bad: `start()` is the program entry.

Synonyms to avoid: `start`, `entry`, `entrypoint`.

### `run`

Executes an operation and doesn't construct it. That operation can be what `build_` already constructed. The recommended name is exactly `run`. A `run_` prefix is not this name.

Good: `run()` executes what `build_` constructed.

Bad: `run_job()` executes what `build_` constructed.

Synonyms to avoid: `run_`, `execute`, `start`, `launch`, `invoke`.

### `log`

Records one diagnostic line. `log` is allowed as the whole name.

Good: `log(message)` records that line.

Bad: `log(message)` records that line and sends it.

Synonyms to avoid: `print`, `trace`, `write`, `debug`.

### `close`

Releases a resource. `close` is allowed as the whole name.

Good: `close()` releases the resource.

Bad: `close()` releases the resource and performs a delete mutation.

Synonyms to avoid: `cleanup`, `shutdown`, `dispose`, `release`.

## When no verb fits

When a body matches no verb, the recommendation is to find a better abstraction by splitting the function or moving the logic until each function matches one verb. A new prefix doesn't do that.

A verb that matches only part of the body fails the same way. The recommendation is to split out the part that doesn't match. A `get_` that mutates state stays `get_` for the retrieval, and the mutation becomes its own function. When that mutation changes fields of an existing object and doesn't create or replace that object, the mutation's verb is `update_`. Renaming that `get_` hides the mutation.
