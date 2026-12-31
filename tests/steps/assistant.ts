// Sentences about an AI assistant calling this plugin's tools over MCP, as it
// would from Claude Code or another assistant: with an API token, one JSON-RPC
// message for each call.
import { type Page, expect } from '@playwright/test'
import type { DataTable } from 'playwright-bdd'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Given, Then, When } from '../harness/fixtures.ts'
import { PLUGIN, PLUGIN_FOLDER } from '../harness/plugin.ts'
import { fill } from './mission-flow.ts'

const manifest = JSON.parse(readFileSync(join(PLUGIN_FOLDER, 'mission-flow-plugin.json'), 'utf8'))
const endpoints: { id: string; title: string }[] = manifest.endpoints

/** An endpoint's id, from its title as the Endpoints list shows it. */
function endpointId(title: string): string {
  const found = endpoints.find((e) => e.title === title)
  if (!found) throw new Error(`The manifest has no endpoint called "${title}"`)
  return found.id
}

// What one scenario has learned. Each worker runs one scenario at a time, and
// the token sentence starts it afresh.
let token = ''
let tasks = new Map<string, string>()
let initiatives = new Map<string, string>()
let groups = new Map<string, string>()
let people = new Map<string, string>()
let last: { text: string; isError: boolean } = { text: '', isError: false }

const pluginRow = (page: Page) => page.locator('tbody tr', { hasText: PLUGIN.name }).first()

Given('the endpoint {string} is turned on', async ({ page }, title: string) => {
  await page.goto('/admin/plugins')
  await page.waitForLoadState('networkidle')
  await pluginRow(page).getByRole('button', { name: 'Endpoints' }).click()
  await page.getByRole('button', { name: `Turn on ${title}`, exact: true }).click()
  const endpoint = page.locator('.endpoint', { has: page.locator('strong', { hasText: new RegExp(`^${title}$`) }) })
  await expect(endpoint.locator('.badge')).toHaveText('On')
})

/** Issues a token in Setup › API tokens, as an administrator would. */
Given('the assistant has an API token for {string}', async ({ page }, user: string) => {
  token = ''
  tasks = new Map()
  initiatives = new Map()
  groups = new Map()
  people = new Map()
  await page.goto('/admin/tokens')
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'New Token' }).click()
  await page.getByLabel('Name').fill('Assistant')
  const choice = page.locator('#token-acts-as option', { hasText: user }).first()
  await page.locator('#token-acts-as').selectOption(await choice.getAttribute('value') ?? '')
  await page.getByRole('button', { name: 'Create token' }).click()
  token = await page.getByLabel('The token “Assistant”').inputValue()
  expect(token).toMatch(/^mf_/)
})

async function send(request: any, endpoint: string, method: string, params: object) {
  const answer = await request.post(`/api/plugins/${PLUGIN.id}/${endpoint}`, {
    headers: { authorization: `Bearer ${token}` },
    data: { jsonrpc: '2.0', id: 1, method, params },
  })
  expect(answer.status(), await answer.text()).toBe(200)
  return (await answer.json()).result
}

/** A cell such as `inProgress` is sent as it is. A record a scenario names is
 *  sent by its id, which the assistant would have looked up. */
async function call(request: any, tool: string, args: Record<string, unknown>) {
  const result = await send(request, endpointId('Look things up, add, change and delete records'), 'tools/call', { name: tool, arguments: args })
  last = { text: result.content[0].text, isError: !!result.isError }
  if (tool === 'add_task' && !last.isError) tasks.set(args.subject as string, JSON.parse(last.text).id)
  if (tool === 'create_record' && args.object === 'task' && !last.isError) tasks.set((args.data as any).subject, JSON.parse(last.text).id)
  if (tool === 'add_person' && !last.isError) people.set(`${args.firstName} ${args.lastName}`, JSON.parse(last.text).id)
}

function idOf(subject: string): string {
  const id = tasks.get(subject)
  if (!id) throw new Error(`The assistant hasn't added a task called "${subject}"`)
  return id
}

/** An initiative's id, which the scenario created it as staff would. */
function initiativeId(name: string): string {
  const id = initiatives.get(name)
  if (!id) throw new Error(`No initiative called "${name}" was created`)
  return id
}

When('the assistant adds the task {string}', ({ request }, subject: string) => call(request, 'add_task', { subject }))

When('the assistant adds a task:', ({ request }, table: DataTable) => call(request, 'add_task', table.rowsHash()))

// An initiative is a MissionFlow record of its own, so a scenario makes one the
// way staff do, through the form, and remembers the id MissionFlow opened.
When('I create an initiative:', async ({ page }, table: DataTable) => {
  const values = table.rowsHash()
  await page.goto('/o/initiative/new')
  await page.waitForLoadState('networkidle')
  await fill(page.locator('form.record-form'), values)
  await page.locator('.page-header').getByRole('button', { name: 'Save' }).click()
  await expect(page).toHaveURL(/\/o\/initiative\/[0-9a-f-]{36}$/i)
  initiatives.set(values.Name, page.url().match(/\/o\/initiative\/([0-9a-f-]{36})$/i)![1])
})

When('the assistant adds the task {string} to the initiative {string}', ({ request }, subject: string, name: string) =>
  call(request, 'add_task', { subject, initiative: initiativeId(name) }))

// A group is a record of its own too, so a scenario makes one the same way.
When('I create a group:', async ({ page }, table: DataTable) => {
  const values = table.rowsHash()
  await page.goto('/o/group/new')
  await page.waitForLoadState('networkidle')
  await fill(page.locator('form.record-form'), values)
  await page.locator('.page-header').getByRole('button', { name: 'Save' }).click()
  await expect(page).toHaveURL(/\/o\/group\/[0-9a-f-]{36}$/i)
  groups.set(values.Name, page.url().match(/\/o\/group\/([0-9a-f-]{36})$/i)![1])
})

/** A group's id, which the scenario created it as staff would. */
function groupId(name: string): string {
  const id = groups.get(name)
  if (!id) throw new Error(`No group called "${name}" was created`)
  return id
}

// A person's own fields are sent as the scenario writes them, except a lookup
// field such as Primary Group, which is sent as the group's id.
When('the assistant adds a person:', async ({ request }, table: DataTable) => {
  const args: Record<string, unknown> = { ...table.rowsHash() }
  if (typeof args.primaryGroup === 'string') args.primaryGroup = groupId(args.primaryGroup)
  if (typeof args.doNotContact === 'string') args.doNotContact = args.doNotContact === 'true'
  await call(request, 'add_person', args)
})

/** A person's id, which the assistant got by adding them. */
function personId(name: string): string {
  const id = people.get(name)
  if (!id) throw new Error(`The assistant hasn't added a person called "${name}"`)
  return id
}

When('the assistant changes the task {string}:', ({ request }, subject: string, table: DataTable) =>
  call(request, 'update_task', { id: idOf(subject), ...table.rowsHash() }))

When('the assistant changes nothing on the task {string}', ({ request }, subject: string) =>
  call(request, 'update_task', { id: idOf(subject) }))

When('the assistant calls {string} with:', ({ request }, tool: string, table: DataTable) => call(request, tool, table.rowsHash()))

// The general tools, which take an object's API name and its fields' values.
When('the assistant adds a {string} record:', ({ request }, object: string, table: DataTable) =>
  call(request, 'create_record', { object, data: table.rowsHash() }))

When('the assistant changes the task {string} with update_record:', ({ request }, subject: string, table: DataTable) =>
  call(request, 'update_record', { object: 'task', id: idOf(subject), data: table.rowsHash() }))

When('the assistant deletes the task {string}', ({ request }, subject: string) =>
  call(request, 'delete_record', { object: 'task', id: idOf(subject) }))

When('the assistant reads the task {string}', ({ request }, subject: string) =>
  call(request, 'read_record', { object: 'task', id: idOf(subject) }))

When('the assistant calls {string} for the object {string}', ({ request }, tool: string, object: string) =>
  call(request, tool, { object }))

When('the assistant calls {string}', ({ request }, tool: string) => call(request, tool, {}))

Then('the answer includes {string}', async ({}, text: string) => {
  expect(last.isError, last.text).toBe(false)
  expect(last.text).toContain(text)
})

/** Ticks a box in Setup › Plugins › Access, as an administrator would. */
Given('the plugin may delete {string} records', async ({ page }, label: string) => {
  await page.goto('/admin/plugins')
  await page.waitForLoadState('networkidle')
  await pluginRow(page).getByRole('button', { name: 'Access' }).click()
  await page.getByRole('checkbox', { name: `Delete: ${label}`, exact: true }).check()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForLoadState('networkidle')
})

Then('the assistant is told {string}', async ({}, text: string) => {
  expect(last.isError).toBe(true)
  expect(last.text).toBe(text)
})

Then('the endpoint {string} offers these tools:', async ({ request }, title: string, table: DataTable) => {
  const result = await send(request, endpointId(title), 'tools/list', {})
  expect(result.tools.map((t: { name: string }) => t.name)).toEqual(table.raw().map(([name]) => name))
})

// ---------- what staff see ----------

const openTask = async (page: Page, subject: string) => {
  await page.goto(`/o/task/${idOf(subject)}`)
  await page.waitForLoadState('networkidle')
}

/** A person's page. The page's title is their Full Name, which MissionFlow
 *  works out from the first and last name, so opening on it proves that. */
const openPerson = async (page: Page, name: string) => {
  await page.goto(`/o/person/${personId(name)}`)
  await page.waitForLoadState('networkidle')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
}

/** A record's page, field by field, by the labels on screen. */
const showsFields = async (page: Page, table: DataTable) => {
  for (const [label, value] of Object.entries(table.rowsHash())) {
    const field = page.locator('.field', { has: page.locator('label', { hasText: new RegExp(`^\\s*${label}\\b`) }) })
    await expect(field.locator('> div').first()).toHaveText(value)
  }
}

/** The task's page, field by field, by the labels on screen. */
Then('the task {string} shows:', async ({ page }, subject: string, table: DataTable) => {
  await openTask(page, subject)
  await showsFields(page, table)
})

/** The person's page, field by field, by the labels on screen. */
Then('the person {string} shows:', async ({ page }, name: string, table: DataTable) => {
  await openPerson(page, name)
  await showsFields(page, table)
})

Then('the task {string}\'s history says {string} went from {string} to {string} by {string}', async ({ page }, subject: string, what: string, from: string, to: string, by: string) => {
  await openTask(page, subject)
  const line = page.locator('#history tbody tr').filter({ has: page.locator('td[data-label=What]', { hasText: what }) })
  await expect(line.locator('td[data-label=From]')).toHaveText(from)
  await expect(line.locator('td[data-label=To]')).toHaveText(to)
  await expect(line.locator('td[data-label=By]')).toContainText(by)
  await expect(line.locator('td[data-label=By]')).toContainText(`via the ${PLUGIN.id} plugin`)
})
