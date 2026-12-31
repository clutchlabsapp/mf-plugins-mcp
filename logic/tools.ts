import { records, schema } from "mission-flow"
import type { Tool } from "./protocol"

// Nothing here names an object or a field, except the shortcuts at the end.
// What the plugin may use, and every field and choice, comes from MissionFlow
// each time, so the tools follow what an administrator gives the plugin under
// Setup › Plugins › Access, and any change to their objects.

// MissionFlow's own query operators.
const operators = ["eq", "ne", "lt", "lte", "gt", "gte", "contains", "startsWith", "isNull", "notNull"]

const text = (description: string) => ({ type: "string", description })

const slim = (record: any) => ({ id: record.id, ...record.data })

function need(input: any, ...keys: string[]) {
  for (const key of keys) {
    if (typeof input[key] !== "string" || !input[key].trim()) throw new Error(`${key} is required`)
  }
}

// ---------- what the plugin may use ----------

type Access = { object: string; label: string; create: boolean; edit: boolean; delete: boolean }
type Can = "read" | "create" | "edit" | "delete"

const verbs: Record<Can, string> = { read: "read", create: "add", edit: "change", delete: "delete" }

/** The objects the plugin may use now, and what it may do in each. */
function access(): Access[] {
  try {
    return schema.access()
  } catch {
    return []
  }
}

const where = (can: Can) => access().filter((a) => can === "read" || a[can])

/** The object's API names the plugin may `can` in, for a tool's input. */
const objectInput = (can: Can) => {
  const objects = where(can)
  return { type: "string", description: `The object's API name. Choices: ${objects.map((a) => `${a.label} (${a.object})`).join(", ")}` }
}

/** Refuses an object the plugin may not `can` in, with the ones it may. */
function allowed(object: unknown, can: Can) {
  const objects = where(can)
  if (typeof object === "string" && objects.some((a) => a.object === object)) return
  const listed = objects.map((a) => `${a.label} (${a.object})`).join(", ")
  throw new Error(
    objects.length
      ? `This plugin can't ${verbs[can]} records in ${object}. Ask the user to choose one of these: ${listed}`
      : `This plugin can't ${verbs[can]} records in any object. An administrator can allow it in Setup › Plugins › Access`,
  )
}

// ---------- fields and their choices ----------

type Choice = { value: string; label: string; active: boolean }
type Field = {
  apiName: string
  label: string
  type: string
  required: boolean
  editable: boolean
  referenceTo?: string
  picklistValues?: Choice[]
  fields?: Field[]
}

const fieldsOf = (object: string): Field[] => schema.get(object).fields
const choices = (field: Field) => (field.picklistValues ?? []).filter((c) => c.active)
const listed = (list: Choice[]) => list.map((c) => (c.label === c.value ? c.value : `${c.label} (${c.value})`)).join(", ")

/** A field as a tool's input, by its type, with its choices if it has any. */
function property(field: Field): any {
  let description = field.label
  const list = choices(field)
  if (list.length) description += `. Choices: ${listed(list)}`
  switch (field.type) {
    case "checkbox":
      return { type: "boolean", description }
    case "number":
    case "currency":
    case "percent":
      return { type: "number", description }
    case "date":
      return { type: "string", description: `${description}, as YYYY-MM-DD` }
    case "datetime":
      return { type: "string", description: `${description}, as an ISO 8601 date and time` }
    case "multipicklist":
      return { type: "array", items: { type: "string" }, description }
    case "reference":
      return { type: "string", description: `${description}: the id of a ${field.referenceTo} record` }
    case "repeat":
      return { type: "array", description: `${description}: rows`, items: { type: "object", properties: properties(field.fields ?? []) } }
    default:
      return { type: "string", description }
  }
}

const properties = (fields: Field[]) => Object.fromEntries(fields.map((f) => [f.apiName, property(f)]))

/** The fields the plugin may set on an object, as a tool's input. */
function settable(object: string, leaveOut: string[] = []) {
  let fields: Field[] = []
  try {
    fields = fieldsOf(object).filter((f) => f.editable && !leaveOut.includes(f.apiName))
  } catch {}
  return { properties: properties(fields), required: fields.filter((f) => f.required).map((f) => f.apiName) }
}

/** A picklist value given by its label or in another case, such as "In
 *  Progress", is sent as the value MissionFlow stores, such as inProgress. */
function matched(fields: Field[], data: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...data }
  for (const field of fields) {
    const value = data[field.apiName]
    const list = choices(field)
    if (!list.length || value == null) continue
    const match = (v: unknown) => {
      if (typeof v !== "string") return v
      const wanted = v.trim().toLowerCase()
      const choice = list.find((c) => c.value === v) ?? list.find((c) => c.value.toLowerCase() === wanted || c.label.toLowerCase() === wanted)
      return choice ? choice.value : v
    }
    out[field.apiName] = Array.isArray(value) ? value.map(match) : match(value)
  }
  return out
}

/** Refuses a field the plugin can't set, with the ones it can. */
function settableOnly(object: string, fields: Field[], data: Record<string, unknown>) {
  const can = fields.filter((f) => f.editable)
  const wrong = Object.keys(data).filter((key) => !can.some((f) => f.apiName === key))
  if (!wrong.length) return
  const list = can.map((f) => (f.label === f.apiName ? f.apiName : `${f.label} (${f.apiName})`)).join(", ")
  throw new Error(`${wrong.join(", ")} can't be set on ${object}. Ask the user to choose from these fields: ${list}`)
}

/** Saves a record. When MissionFlow turns down a value that isn't one of a
 *  picklist's choices, the answer lists the choices, so the assistant can ask
 *  the user to pick one. */
function save(object: string, given: Record<string, unknown>, write: (data: Record<string, unknown>) => any) {
  const data = Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined))
  const fields = fieldsOf(object)
  settableOnly(object, fields, data)
  const sent = matched(fields, data)
  try {
    return slim(write(sent))
  } catch (e) {
    const lists: string[] = []
    for (const field of fields) {
      const value = sent[field.apiName]
      const list = choices(field)
      if (!list.length || value == null || value === "") continue
      const values = Array.isArray(value) ? value : String(value).split(";").filter(Boolean)
      if (values.some((v) => !list.some((c) => c.value === v))) lists.push(`${field.label}: ${listed(list)}`)
    }
    if (!lists.length) throw e
    const message = e instanceof Error ? e.message : String(e)
    throw new Error(`${message}. Ask the user to choose one of these. ${lists.join(". ")}`)
  }
}

// ---------- the actions every tool uses ----------

function find(object: string, query: { search?: string; filters?: unknown[]; page?: number; pageSize: number }) {
  allowed(object, "read")
  const page = records.find(object, { search: query.search, filters: query.filters ?? [], page: query.page ?? 1, pageSize: query.pageSize })
  return { total: page.total, records: page.records.map(slim) }
}

function create(object: string, data: Record<string, unknown>) {
  allowed(object, "create")
  return save(object, data, (sent) => records.create(object, sent))
}

function update(object: string, id: string, data: Record<string, unknown>) {
  allowed(object, "edit")
  if (!Object.values(data).some((v) => v !== undefined)) throw new Error("Give at least one field to change")
  return save(object, data, (sent) => records.update(object, id, sent))
}

function remove(object: string, id: string) {
  allowed(object, "delete")
  records.delete(object, id)
  return { id, deleted: true }
}

const looks = { readOnlyHint: true }
const adds = { readOnlyHint: false, destructiveHint: false }
const changes = { readOnlyHint: false, destructiveHint: true }

/** Data for a record, as a tool's input: any fields, by API name. */
const dataInput = { type: "object", description: "Field values by API name, as describe_object lists them" }

// ---------- the general tools ----------

const generalRead: Tool[] = [
  {
    name: "list_objects",
    description: "List the objects this plugin may use, and whether it may add, change, or delete records in each.",
    inputSchema: { type: "object", properties: {} },
    annotations: looks,
    run: () => ({ objects: access() }),
  },
  {
    name: "describe_object",
    description: "Describe an object's fields: each one's API name, label, type, whether it's required, whether this plugin may set it, the object a lookup points to, and a picklist's choices.",
    get inputSchema() {
      return { type: "object", properties: { object: objectInput("read") }, required: ["object"] }
    },
    annotations: looks,
    run(input) {
      need(input, "object")
      allowed(input.object, "read")
      const { apiName, label, nameField, fields } = schema.get(input.object)
      const describe = (f: Field): any => ({
        apiName: f.apiName,
        label: f.label,
        type: f.type,
        required: f.required,
        editable: f.editable,
        ...(f.referenceTo ? { referenceTo: f.referenceTo } : {}),
        ...(f.picklistValues ? { choices: choices(f).map(({ value, label }) => ({ value, label })) } : {}),
        ...(f.fields ? { fields: f.fields.map(describe) } : {}),
      })
      return { apiName, label, nameField, fields: fields.map(describe) }
    },
  },
  {
    name: "read_record",
    description: "Read one record in full, by its object and id.",
    get inputSchema() {
      return { type: "object", properties: { object: objectInput("read"), id: text("The record's id") }, required: ["object", "id"] }
    },
    annotations: looks,
    run(input) {
      need(input, "object", "id")
      allowed(input.object, "read")
      return slim(records.get(input.object, input.id))
    },
  },
  {
    name: "list_records",
    description:
      "List an object's records that match a search and every filter, up to 50 at a time. " +
      "A lookup field, such as person on a task, is matched by the other record's id.",
    get inputSchema() {
      return {
        type: "object",
        properties: {
          object: objectInput("read"),
          search: text("Words to look for"),
          filters: {
            type: "array",
            items: {
              type: "object",
              properties: { field: text("The field's API name"), op: { type: "string", enum: operators }, value: {} },
              required: ["field", "op"],
            },
          },
          page: { type: "integer", minimum: 1 },
        },
        required: ["object"],
      }
    },
    annotations: looks,
    run(input) {
      need(input, "object")
      return find(input.object, { search: input.search, filters: input.filters, page: input.page, pageSize: 50 })
    },
  },
]

const generalWrite: Tool[] = [
  {
    name: "create_record",
    description: "Add a record to an object. describe_object says which fields it has and which may be set.",
    get inputSchema() {
      return { type: "object", properties: { object: objectInput("create"), data: dataInput }, required: ["object", "data"] }
    },
    annotations: adds,
    offered: () => where("create").length > 0,
    run(input) {
      need(input, "object")
      return create(input.object, input.data ?? {})
    },
  },
  {
    name: "update_record",
    description: "Change a record's fields. Only the fields given change.",
    get inputSchema() {
      return { type: "object", properties: { object: objectInput("edit"), id: text("The record's id"), data: dataInput }, required: ["object", "id", "data"] }
    },
    annotations: changes,
    offered: () => where("edit").length > 0,
    run(input) {
      need(input, "object", "id")
      return update(input.object, input.id, input.data ?? {})
    },
  },
  {
    name: "delete_record",
    description: "Move a record to MissionFlow's recycle bin, where staff can bring it back. Only in objects an administrator lets this plugin delete in.",
    get inputSchema() {
      return { type: "object", properties: { object: objectInput("delete"), id: text("The record's id") }, required: ["object", "id"] }
    },
    annotations: changes,
    offered: () => where("delete").length > 0,
    run(input) {
      need(input, "object", "id")
      return remove(input.object, input.id)
    },
  },
]

// ---------- shortcuts ----------
// Each one calls a general action on one object, and takes that object's
// fields as MissionFlow has them.

const shortcutRead: Tool[] = [
  {
    name: "find_person",
    description: "Find people by name, email, or phone. Returns up to 10.",
    inputSchema: { type: "object", properties: { search: text("What to look for") }, required: ["search"] },
    annotations: looks,
    offered: () => where("read").some((a) => a.object === "person"),
    run(input) {
      need(input, "search")
      return find("person", { search: input.search, pageSize: 10 })
    },
  },
]

const adding = (name: string, description: string, object: string, preset: Record<string, unknown> = {}): Tool => ({
  name,
  description,
  get inputSchema() {
    return { type: "object", ...settable(object, Object.keys(preset)) }
  },
  annotations: adds,
  offered: () => where("create").some((a) => a.object === object),
  run: (input) => create(object, { ...input, ...preset }),
})

const shortcutWrite: Tool[] = [
  adding("add_task", "Add a task. It starts with MissionFlow's default status.", "task"),
  adding("add_person", "Add a person. Full Name is worked out from the first and last name.", "person"),
  adding("add_note", "Add a note, such as to a person's record.", "interaction", { type: "note" }),
  {
    name: "update_task",
    description: "Change a task's fields. Only the fields given change.",
    get inputSchema() {
      const fields = settable("task")
      return { type: "object", properties: { id: text("The task's id, from list_records"), ...fields.properties }, required: ["id"] }
    },
    annotations: changes,
    offered: () => where("edit").some((a) => a.object === "task"),
    run({ id, ...data }) {
      need({ id }, "id")
      return update("task", id, data)
    },
  },
]

export const readTools: Tool[] = [...generalRead, ...shortcutRead]
export const writeTools: Tool[] = [...generalWrite, ...shortcutWrite]
