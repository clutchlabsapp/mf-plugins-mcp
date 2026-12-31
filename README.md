# AI Assistant Tools: an MCP server as a plugin

A sample MissionFlow plugin that lets an AI assistant use MissionFlow through a
short list of tools. It speaks MCP (Model Context Protocol), the standard many
assistants use to work with other software.

It has two addresses, and both start turned off:

| Endpoint | Tools |
| --- | --- |
| **Look things up** (`/api/plugins/mcp/read`) | `list_objects`, `describe_object`, `read_record`, `list_records`, and the shortcut `find_person` |
| **Look things up, add, change and delete records** (`/api/plugins/mcp/write`) | The same, plus `create_record`, `update_record`, `delete_record`, and the shortcuts `add_task`, `add_person`, `add_note`, and `update_task` |

No object or field is built into the tools. They work on every object the
plugin may use: the ones it asks for (people, groups, initiatives,
participation, tasks, and interactions) and any an administrator gives it in
**Setup › Plugins › Access**. There, Read lets the assistant look things up,
Change lets it add and change records, and Delete lets it move records to the
recycle bin. `delete_record` is offered only once some object allows Delete.

`describe_object` gives an object's fields, which ones the assistant may set,
and each picklist's choices, as MissionFlow has them now. A choice can be given
by its label, such as "In Progress". When a value isn't one of a field's
choices, or a field can't be set, or an object isn't allowed, the assistant is
told what it can choose, so it can ask the user which one they mean.

The shortcuts call the same actions on one object, and take that object's
fields: `add_task`, `add_person` and `update_task` on tasks and people, and
`add_note` adds an interaction of type note.

## Trying the plugin

1. Publish this folder as its own git repository and tag it `v1.0.0`.
2. Install it in **Setup › Plugins** by the repository's address.
3. Select **Endpoints** on its row, and turn on the one you want.
4. In **Setup › API tokens**, issue a token. The assistant sees and adds only
   what that token's user can, so pick a user with a limited profile.
5. Give the assistant the address and the token. In Claude Code, for example:

```sh
claude mcp add --transport http missionflow https://crm.example.org/api/plugins/mcp/read \
  --header "Authorization: Bearer mf_..."
```

The assistant must let you set an `Authorization` header. One that only offers
to sign in through a web page (OAuth) can't connect.

What the assistant reads goes to the company that runs it. Check that your
organization allows that before you connect one.

The tests in [`tests/`](tests/README.md) run the tools in a real MissionFlow.

The [plugins documentation](../../../docs/admin/plugins.md#endpoints) explains
endpoints.
