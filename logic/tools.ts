import { records } from "mission-flow"
import type { Tool } from "./protocol"

const objects = ["person", "group", "initiative", "participation", "task", "interaction"]
const operators = ["eq", "ne", "lt", "lte", "gt", "gte", "contains", "startsWith", "isNull", "notNull"]

const text = (description: string) => ({ type: "string", description })
const day = (description: string) => ({ type: "string", description: description + ", as YYYY-MM-DD" })
const id = text("A person's id, from find_person")
const initiativeId = text("An initiative's id, from list_records")
const groupId = text("A group's id, from list_records")

const slim = (record: any) => ({ id: record.id, ...record.data })

function need(input: any, ...keys: string[]) {
  for (const key of keys) {
    if (typeof input[key] !== "string" || !input[key].trim()) throw new Error(`${key} is required`)
  }
}

function known(object: string) {
  if (!objects.includes(object)) throw new Error(`object must be one of ${objects.join(", ")}`)
}

const looks = { readOnlyHint: true }
const adds = { readOnlyHint: false, destructiveHint: false }
const changes = { readOnlyHint: false, destructiveHint: true }

export const readTools: Tool[] = [
  {
    name: "find_person",
    description: "Find people by name, email, or phone. Returns up to 10.",
    inputSchema: { type: "object", properties: { search: text("What to look for") }, required: ["search"] },
    annotations: looks,
    run(input) {
      need(input, "search")
      const page = records.find("person", { search: input.search, pageSize: 10 })
      return { total: page.total, people: page.records.map(slim) }
    },
  },
  {
    name: "read_record",
    description: "Read one record in full, by its object and id.",
    inputSchema: {
      type: "object",
      properties: { object: { type: "string", enum: objects }, id: text("The record's id") },
      required: ["object", "id"],
    },
    annotations: looks,
    run(input) {
      need(input, "object", "id")
      known(input.object)
      return slim(records.get(input.object, input.id))
    },
  },
  {
    name: "list_records",
    description:
      "List an object's records that match every filter, up to 50 at a time. " +
      "A lookup field, such as person on a task, is matched by the other record's id.",
    inputSchema: {
      type: "object",
      properties: {
        object: { type: "string", enum: objects },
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
    },
    annotations: looks,
    run(input) {
      need(input, "object")
      known(input.object)
      const page = records.find(input.object, { filters: input.filters ?? [], page: input.page ?? 1, pageSize: 50 })
      return { total: page.total, records: page.records.map(slim) }
    },
  },
]

export const writeTools: Tool[] = [
  {
    name: "add_task",
    description: "Add an open task, for a person if one is given, and in an initiative if one is given.",
    inputSchema: {
      type: "object",
      properties: { subject: text("What to do"), person: id, initiative: initiativeId, dueDate: day("When it's due"), notes: text("Details") },
      required: ["subject"],
    },
    annotations: adds,
    run(input) {
      need(input, "subject")
      const { subject, person, initiative, dueDate, notes } = input
      return slim(records.create("task", { subject, person, initiative, dueDate, notes, status: "open" }))
    },
  },
  {
    name: "add_person",
    description:
      "Adds a person. Give their first and last name, plus any of their other fields: pronouns, how their name is pronounced, email, phone, what type of person they are, whether not to contact them, notes, and their primary group (by its id). Full Name is worked out from the first and last name, so don't send it. " +
      "Types: supporter, volunteer, staff, board, participant, other.",
    inputSchema: {
      type: "object",
      properties: {
        firstName: text("The person's first name"),
        lastName: text("The person's last name"),
        pronouns: {
          type: "string",
          description: "The person's pronouns",
          enum: ["they/them", "she/her", "he/him", "she/they", "he/they"],
        },
        namePronunciation: text("How the person's name is pronounced"),
        email: text("The person's email address"),
        phone: text("The person's phone number"),
        personType: {
          type: "string",
          description: "What kind of person this is",
          enum: ["supporter", "volunteer", "staff", "board", "participant", "other"],
        },
        doNotContact: { type: "boolean", description: "True means the person should not be contacted" },
        notes: text("Free text about the person"),
        primaryGroup: groupId,
      },
      required: ["firstName", "lastName"],
    },
    annotations: adds,
    run(input) {
      need(input, "firstName", "lastName")
      const { firstName, lastName, pronouns, namePronunciation, email, phone, personType, doNotContact, notes, primaryGroup } = input
      return slim(records.create("person", { firstName, lastName, pronouns, namePronunciation, email, phone, personType, doNotContact, notes, primaryGroup }))
    },
  },
  {
    name: "update_task",
    description:
      "Change a task's subject, status, priority, due date, notes, or person. Only the fields given change. " +
      "Statuses: open, inProgress, waiting, done, cancelled. Priorities: low, normal, high.",
    inputSchema: {
      type: "object",
      properties: {
        id: text("The task's id, from list_records"),
        subject: text("What to do"),
        status: text("The new status, such as inProgress or done"),
        priority: text("low, normal, or high"),
        dueDate: day("When it's due"),
        notes: text("Details, which replace the ones there"),
        person: id,
      },
      required: ["id"],
    },
    annotations: changes,
    run(input) {
      need(input, "id")
      const data: Record<string, unknown> = {}
      for (const key of ["subject", "status", "priority", "dueDate", "notes", "person"]) {
        if (input[key] !== undefined) data[key] = input[key]
      }
      if (!Object.keys(data).length) throw new Error("Give at least one field to change")
      return slim(records.update("task", input.id, data))
    },
  },
  {
    name: "add_note",
    description: "Add a note to a person's record.",
    inputSchema: {
      type: "object",
      properties: { person: id, subject: text("A short title"), note: text("The note"), date: day("The day it's about") },
      required: ["person", "subject", "note", "date"],
    },
    annotations: adds,
    run(input) {
      need(input, "person", "subject", "note", "date")
      const { person, subject, note, date } = input
      return slim(records.create("interaction", { type: "note", person, subject, summary: note, interactionDate: date }))
    },
  },
]
