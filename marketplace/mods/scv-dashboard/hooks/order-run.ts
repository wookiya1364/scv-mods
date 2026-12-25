// The plugins' order, at work: what the app announces of every plugin's hooks is kept, those the person put in order
// are taken from the app and run one after another, and a command that another hook changed is shown to SCV once more.
// The pure steps are order.ts's. Two rules hold in every way through this file: the app's own bundle of hooks (`next`)
// is asked for once — the app's own hooks and SCV's stand in it — and with SCV alone nothing here runs at all.
// Every function here that is given `$` is a declaration: the engine follows `$` past an import into nothing else. An
// event register.tsx hooks too is hooked there alone (a second hook with no matcher keeps the whole mod from loading):
// keepCaller, stopInOrder and forgetOrderNote are what it calls for the order.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { HookBase, HookOwner, OrderCard, OrderEvent, OrderHook, OrderMode, OrderNote, StoredOrder } from '../types'
import { sameValue } from './model'
import {
  APP,
  NO_NOTE,
  NO_ORDER,
  ORDER_KEY,
  SCV,
  aheadOf,
  answerOf,
  canCover,
  cardOf,
  checksOf,
  commandOf,
  coveredBy,
  coveredOf,
  dataFolderOf,
  everyone,
  foldAnswers,
  fromApp,
  hooksInText,
  hooksOf,
  inputOf,
  inputText,
  isCallWritten,
  isDue,
  isEmptyLine,
  isModelOld,
  lastingOf,
  leftOf,
  lineOf,
  manifestHooks,
  needsCheck,
  nextInput,
  ownHooks,
  parseOrder,
  parseStored,
  placeNames,
  promptInput,
  refusalOf,
  shownName,
  takenOf,
  toApp,
  transcriptOf,
  withCovered,
  withModel,
} from './order'
import type { Answer, AppAnswer, FileHook, Line, Runner } from './order'

type Api = EngineInterface
type Input = Record<string, unknown>

// Every plugin with hooks, as the app announced it when it was loaded; null until the app announced one (this pane was
// put in place in an open session). It outlives this module's own reload, which announces nothing.
const orderOwners = atom({ plugin: 'scv-dashboard', key: 'orderOwners' } as const, null as HookOwner[] | null)
// The person's own hooks, and the stored order as last read: what the card is drawn from.
const orderOwn = atom({ plugin: 'scv-dashboard', key: 'orderOwn' } as const, [] as OrderHook[])
const orderStored = atom({ plugin: 'scv-dashboard', key: 'orderStored' } as const, NO_ORDER as StoredOrder)
const orderNote = atom({ plugin: 'scv-dashboard', key: 'orderNote' } as const, NO_NOTE as OrderNote)
// Which subagent made a call, by the call's id: the event before a tool does not say it, the wider call does.
const orderCallers = atom({ plugin: 'scv-dashboard', key: 'orderCallers' } as const, {} as Record<string, string>)
// What the app last gave a hook of the main conversation beside the call itself (the permission mode, the model …).
const orderLasting = atom({ plugin: 'scv-dashboard', key: 'orderLasting' } as const, {} as Partial<HookBase>)

const put = async <T,>(was: T, value: T, write: (change: () => T) => Promise<unknown>) => {
  if (!sameValue(was, value)) await write(() => value)
}

// The order is read anew for every call: another session may have changed it.
async function readStored($: Api): Promise<StoredOrder> {
  return parseStored(await $.store.get(ORDER_KEY).catch(() => undefined))
}

// Reads what the card is drawn from: the stored order and the person's own hooks.
export async function refreshOrder($: Api) {
  await put(await read($, orderStored), await readStored($), change => update($, orderStored, change))
  const settings = await $.settings.read({ key: 'hooks' }).catch(() => undefined)
  await put(await read($, orderOwn), ownHooks(settings), change => update($, orderOwn, change))
}

// The card of this session as it stands now; null: none.
export async function orderNow($: Api, isScvOn = true): Promise<OrderCard | null> {
  return cardOf({ owners: await read($, orderOwners), own: await read($, orderOwn), stored: await read($, orderStored), note: await read($, orderNote), isScvOn })
}

async function saveOrder($: Api, order: StoredOrder) {
  await $.store.set(ORDER_KEY, order)
  await put(await read($, orderStored), order, change => update($, orderStored, change))
}
// A press on 함께 or 순서대로. The names shown are stored with it, so a plugin that comes later stands last. What was
// noted under the other way says nothing of this one.
export async function setOrderMode($: Api, mode: OrderMode) {
  const stored = await readStored($)
  const shown = ((await orderNow($))?.order ?? []).map(one => one.id)
  await saveOrder($, { mode, names: placeNames(stored.names, shown) })
  await put(await read($, orderNote), NO_NOTE, change => update($, orderNote, change))
}
// A press on ▲ or ▼: the names shown, in the order to end at.
export async function setOrderNames($: Api, shown: readonly string[]) {
  const stored = await readStored($)
  await saveOrder($, { ...stored, names: placeNames(stored.names, shown) })
}

// ── what the app announces ───────────────────────────────────────────────────

async function textOf($: Api, path: string) {
  return String(await $.fs.read(path).catch(() => ''))
}

// Every hook a plugin's own files hold, with what the app does not announce (its time limit). None for a plugin that
// asks the person for values, or on Windows: there the app alone can run its hooks.
async function hooksWritten($: Api, root: string): Promise<FileHook[]> {
  const manifest = manifestHooks(await textOf($, `${root}/.claude-plugin/plugin.json`))
  if (manifest.hasOptions || (await $.env.get('OS').catch(() => undefined)) === 'Windows_NT') return []
  const files = [...new Set(['hooks/hooks.json', ...manifest.files])]

  return [...manifest.hooks, ...(await Promise.all(files.map(file => textOf($, `${root}/${file}`)))).flatMap(hooksInText)]
}

type Announced = Parameters<typeof hooksOf>[0][number]
type Loading = { name: string; root: string; provenance: string; provides: { hooks: readonly Announced[] } }

// One plugin about to be loaded: its hooks are written down, and the app loads it with those left out that this pane
// runs instead. isFirst: the first one of a whole load, which announces every plugin again.
export async function loadInOrder<E extends Loading, R extends { refuse?: string }>($: Api, e: E, next: (e: E) => Promise<R>, isFirst: boolean): Promise<R> {
  if (isFirst) await update($, orderOwners, () => [])
  const announced = e.provides.hooks
  const known = hooksOf(announced, announced.length > 0 ? await hooksWritten($, e.root) : [])
  if (known.length === 0) return next(e)
  const hooks = takenOf(e.name, known, (await readStored($)).mode)
  const left = leftOf(announced, hooks)
  const owner = { id: e.provenance, name: e.name, root: e.root, hooks }
  const others = (was: HookOwner[] | null) => (was ?? []).filter(one => one.id !== owner.id)
  // written down before the plugin loads with those hooks left out: a hook taken and not written down would run nowhere
  await update($, orderOwners, was => [...others(was), owner])
  const loaded = await (left.length === announced.length ? next(e) : next({ ...e, provides: { ...e.provides, hooks: left } }))
  if (loaded.refuse !== undefined) await update($, orderOwners, others)

  return loaded
}

// ── one hook, run as the app runs it ─────────────────────────────────────────

// What every hook of one call is run in: the variables the app gives a plugin's hook, and the folder it starts in.
type World = { env: Record<string, string>; cwd: string | undefined }
async function worldOf($: Api, input: { effort?: { level?: unknown } | undefined; cwd?: unknown }): Promise<World> {
  const env = await $.process.hookEnv().catch(() => ({}))
  const { configRoot } = await $.session.info()
  const level = input.effort?.level

  return { env: { ...env, ...(level === undefined ? {} : { CLAUDE_EFFORT: String(level) }) }, cwd: configRoot ?? (typeof input.cwd === 'string' && input.cwd !== '' ? input.cwd : undefined) }
}

// A plugin's data folder is there when its hook runs, as with the app: made once in a session.
const madeFolders = new Map<string, Promise<unknown>>()
function makeFolder($: Api, path: string): Promise<unknown> {
  if (path === '') return Promise.resolve()
  const made = madeFolders.get(path) ?? $.process.run(['mkdir', '-p', path], { timeoutMs: 5000 }).catch(() => undefined)
  madeFolders.set(path, made)

  return made
}

async function runHook($: Api, world: World, hook: Runner, input: Input): Promise<Answer> {
  const folders = { root: hook.root, data: dataFolderOf(world.env.CLAUDE_PLUGIN_DATA ?? '', hook.id), project: world.env.CLAUDE_PROJECT_DIR ?? '' }
  await makeFolder($, folders.data)
  const startedAt = await $.clock.now()
  const ran = await $.process
    .run(['/bin/sh', '-c', commandOf(hook.command, folders)], {
      stdin: `${JSON.stringify(input)}\n`,
      env: { ...world.env, CLAUDE_PLUGIN_ROOT: folders.root, CLAUDE_PLUGIN_DATA: folders.data },
      ...(world.cwd ? { cwd: world.cwd } : {}),
      timeoutMs: hook.timeoutMs,
    })
    .catch(() => null)
  const answer = answerOf(hook.who, hook.event, ran ?? { failure: (await $.clock.now()) - startedAt >= hook.timeoutMs ? 'timeout' : 'fail' })
  const { failure } = answer
  if (failure) await update($, orderNote, was => ({ ...was, failed: { who: hook.who, event: hook.event, why: failure } }))
  if (answer.message) $.ui.toast(`${shownName(hook.who)}: ${answer.message}`)

  return answer
}

// ── who stands at a moment ───────────────────────────────────────────────────

type Standing = { all: HookOwner[]; line: Line; isInLine: boolean }
// null where the app is to run as it does by itself: SCV is alone, or nothing was announced to this pane.
async function standing($: Api, event: OrderEvent, tool = ''): Promise<Standing | null> {
  const owners = await read($, orderOwners)
  if (!owners) return null
  const all = everyone(owners, await read($, orderOwn))
  if (all.every(one => one.name === SCV)) return null
  const stored = await readStored($)
  const order = parseOrder(
    stored.names,
    all.map(one => one.name),
  )

  return { all, line: lineOf(all, order, event, tool), isInLine: stored.mode === 'line' && !isDue(all) }
}

// Every hook this pane runs at a moment where all look at the same thing, beside the app's bundle: their answers and
// the bundle's as one, in the order. What cannot be run here says nothing. ran: what those before SCV's place have
// said already.
async function besideApp<R extends object>($: Api, now: Standing, event: OrderEvent, e: Input, ask: () => Promise<R>, ran: readonly Answer[] | null = null): Promise<R> {
  const { before, after } = now.line
  const below = ask()
  const beside = worldOf($, e).then(world => Promise.all([ran ? [] : before, after].map(hooks => Promise.all(hooks.map(hook => runHook($, world, hook, e))))))
  const [under, answers] = await Promise.all([below, beside.catch((): Answer[][] => [])])

  return toApp(event, foldAnswers([...(ran ?? answers[0] ?? []), fromApp(under), ...(answers[1] ?? [])]), under)
}

// ── a prompt on its way in ───────────────────────────────────────────────────

// What the hooks before SCV's place said of a prompt, until the app's event of that prompt takes it.
type Ahead = { prompt: string; answers: readonly Answer[] }
const ahead: Ahead[] = []
const takeAhead = (prompt: string): readonly Answer[] | null => {
  const [one] = ahead.splice(aheadOf(ahead, prompt), 1)

  return one?.answers ?? null
}

// The app puts what its own hooks write behind the prompt, SCV's too, and what a mod adds at that event behind them.
// So the hooks the order puts before SCV run while the prompt is still on its way in, and their texts go with the
// prompt itself. Whatever else they say (a refusal, a title) waits for the app's event of the same prompt.
export async function submitInOrder<E extends { text: string; context?: readonly string[] }, R>($: Api, e: E, next: (e: E) => Promise<R>): Promise<R> {
  const said = await (async (): Promise<Ahead | null> => {
    const before = (await standing($, 'UserPromptSubmit'))?.line.before ?? []
    if (before.length === 0) return null
    const input = promptInput(await baseOf($), e.text)
    const world = await worldOf($, input)

    return { prompt: e.text, answers: await Promise.all(before.map(hook => runHook($, world, hook, input))) }
  })().catch(() => null)
  if (!said) return next(e)
  const texts = said.answers.flatMap(one => one.notes)
  const waiting: Ahead = { ...said, answers: said.answers.map(one => ({ ...one, notes: [] })) }
  ahead.push(waiting)
  try {
    return await next(texts.length > 0 ? { ...e, context: [...(e.context ?? []), ...texts] } : e)
  } finally {
    // the app's event did not come (the prompt was stopped above it): nothing waits for the next one
    if (ahead.includes(waiting)) ahead.splice(ahead.indexOf(waiting), 1)
  }
}

// ── before a tool ────────────────────────────────────────────────────────────

// What the app gives every hook of the main conversation, or of the subagent whose call this is.
async function baseOf($: Api, callId = ''): Promise<HookBase> {
  const info = await $.session.info()
  const agentId = (await read($, orderCallers))[callId]
  const agent = agentId ? (await $.agent.list().catch(() => [])).find(one => one.id === agentId) : undefined
  const effort = agent?.lastRequest?.effort ?? agent?.effort

  return {
    session_id: await $.session.id(),
    transcript_path: info.transcriptPath,
    cwd: agent?.cwd ?? (await $.session.cwd()),
    prompt_id: info.promptId,
    agent_type: info.agentType,
    ...(await lastingNow($)),
    ...(agentId ? { agent_id: agentId, agent_type: agent?.kind === 'in_process_teammate' ? agent.name : agent?.type } : {}),
    ...(agent?.model ? { model: agent.model } : {}),
    ...(effort === undefined ? {} : { effort: { level: String(effort) } }),
    ...(agent?.contextWindowSize ? { context_window: { context_window_size: agent.contextWindowSize } } : {}),
  }
}
// How hard the model thinks is told by the app alone, so the first call of a session goes without it.
async function lastingNow($: Api): Promise<Partial<HookBase>> {
  const lasting = await read($, orderLasting)
  const model = await $.session.model().catch(() => '')
  if (!isModelOld(lasting, model)) return lasting
  const usage = await $.session.usage().catch(() => null)

  return usage ? withModel(lasting, model, usage.context.window) : lasting
}

// One after another, each given what the one before it left; a refusal ends the line. steps: who changed it into what.
type Passed = { given: Input; answers: Answer[]; steps: { who: string; text: string }[] }
const passOn = async (hooks: readonly Runner[], start: Input, run: (hook: Runner, input: Input) => Promise<Answer>): Promise<Passed> => {
  let passed: Passed = { given: start, answers: [], steps: [] }
  for (const hook of hooks) {
    const answer = await run(hook, passed.given)
    const given = nextInput(passed.given, answer)
    passed = { given, answers: [...passed.answers, answer], steps: needsCheck(passed.given, given) ? [...passed.steps, { who: hook.who, text: inputText(given, passed.given) }] : passed.steps }
    if (answer.deny !== undefined) break
  }

  return passed
}

async function beforeTool($: Api, now: Standing, call: { tool: string; id: string; input: Input }, ask: (input: Input) => Promise<AppAnswer>): Promise<AppAnswer> {
  const { all, line } = now
  const first = call.input
  const base = await baseOf($, call.id)
  const world = await worldOf($, base)
  const run = (hook: Runner, input: Input) => runHook($, world, hook, inputOf(base, { ...call, input }))
  // SCV's word on one of the call's commands: the reason it refuses, or nothing
  const check = async (input: Input) => foldAnswers(await Promise.all(checksOf(all, call.tool).map(hook => run(hook, input)))).deny
  const checkLast = async (last: Input) => refusalOf(await check(last), last, first)

  if (!now.isInLine) {
    // at once, as the app does it: the change that came last holds. Hooks are run here only when the order was
    // switched off after they had been taken.
    const ended: Omit<Answer, 'who'>[] = []
    const note = (one: Omit<Answer, 'who'>) => void ended.push(one)
    const [under] = await Promise.all([ask(first).then(said => (note(fromApp(said)), said)), ...[...line.before, ...line.after].map(hook => run(hook, first).then(note))])
    const folded = foldAnswers(ended)
    const last = folded.input ?? first
    const covered = coveredBy(
      ended.flatMap(one => (one.input ? [one.input] : [])),
      last,
    )
    if (covered) await update($, orderNote, was => withCovered(was, covered))
    const deny = folded.deny ?? (needsCheck(first, last) ? await checkLast(last) : undefined)

    return toApp('PreToolUse', { ...folded, deny }, under)
  }

  const before = await passOn(line.before, first, run)
  const isRefused = before.answers.some(one => one.deny !== undefined)
  const below = ask(before.given)
  // SCV's hooks in the bundle see what the first ones left: the command as the model wrote it is shown to it apart
  const checked = !isRefused && needsCheck(first, before.given) ? check(first) : Promise.resolve(undefined)
  const goOn = (input: Input): Promise<Passed> => (isRefused ? Promise.resolve({ given: input, answers: [], steps: [] }) : passOn(line.after, input, run))
  // the rest runs beside the bundle where nothing in it but SCV's hooks means this tool
  const beside = line.left.length === 0 ? goOn(before.given) : null
  const under = await below
  const said = fromApp(under)
  const middle = nextInput(before.given, said)
  const after = beside ? await beside : await (said.deny === undefined ? goOn(middle) : Promise.resolve({ given: middle, answers: [], steps: [] }))
  const last = after.steps.length > 0 ? after.given : middle
  const folded = foldAnswers([...before.answers, said, ...after.answers])
  const deny = (await checked) ?? folded.deny ?? (needsCheck(before.given, last) ? await checkLast(last) : undefined)
  const steps = [...before.steps, ...(needsCheck(before.given, middle) ? [{ who: line.left[0] ?? APP, text: inputText(middle, before.given) }] : []), ...after.steps]
  if (steps.length > 0) await update($, orderNote, was => ({ ...was, passed: { first: inputText(first, last), steps } }))

  return toApp('PreToolUse', { ...folded, deny, input: needsCheck(first, last) ? last : undefined }, under)
}

// ── after a tool ─────────────────────────────────────────────────────────────

async function afterTool($: Api, now: Standing, event: Input, ask: (event: Input) => Promise<AppAnswer>): Promise<AppAnswer> {
  if (!now.isInLine) return besideApp($, now, 'PostToolUse', event, () => ask(event))
  const { line } = now
  const world = await worldOf($, event)
  const first = event.tool_response
  const passOutput = async (hooks: readonly Runner[], start: unknown) => {
    let passed: { output: unknown; answers: Answer[] } = { output: start, answers: [] }
    for (const hook of hooks) {
      const answer = await runHook($, world, hook, { ...event, tool_response: passed.output })
      passed = { output: answer.output ?? passed.output, answers: [...passed.answers, answer] }
    }

    return passed
  }
  const before = await passOutput(line.before, first)
  const under = await ask({ ...event, tool_response: before.output })
  const said = fromApp(under)
  const after = await passOutput(line.after, said.output ?? before.output)

  return toApp('PostToolUse', { ...foldAnswers([...before.answers, said, ...after.answers]), output: sameValue(first, after.output) ? undefined : after.output }, under)
}

// The transcript gets what each hook said when the call is over, and the hooks after a tool may take their time: the
// call is looked for again, a little later each time.
const COVER_WAITS_MS = [1000, 2000, 5000, 10_000]
const TAIL_BYTES = 200_000
// Looks, behind the call, whether a command one hook put in place was covered by another's.
function seeCovered($: Api, event: Input) {
  const id = String(event.tool_use_id ?? '')
  const agentId = typeof event.agent_id === 'string' ? event.agent_id : undefined
  const look = async (nth: number): Promise<void> => {
    const { stdout } = await $.process.run(['tail', '-c', String(TAIL_BYTES), transcriptOf(String(event.transcript_path ?? ''), agentId)], { timeoutMs: 10_000 })
    if (!isCallWritten(stdout, id)) return lookLater(nth + 1)
    const covered = coveredOf(stdout, id, event.tool_input)
    if (covered) await update($, orderNote, was => withCovered(was, covered))
  }
  const lookLater = (nth: number) => {
    const wait = COVER_WAITS_MS[nth]
    if (wait !== undefined) void Promise.resolve($.clock.after(wait, () => void look(nth).catch(() => undefined))).catch(() => undefined)
  }
  lookLater(0)
}

async function keepLasting($: Api, e: object) {
  const was = await read($, orderLasting)
  await put(was, { ...was, ...lastingOf(e as Input) }, change => update($, orderLasting, change))
}

// ── the hooks ────────────────────────────────────────────────────────────────

// A new conversation starts with nothing noted; one that was only compacted goes on.
export async function forgetOrderNote($: Api, source: string) {
  if (source !== 'compact') await put(await read($, orderNote), NO_NOTE, change => update($, orderNote, change))
}

// Whose call it is, kept while the call goes on — only where a hook of this pane's may have to say it.
export async function keepCaller<R>($: Api, e: { tool: string; tool_use_id?: string; agentId?: string }, goOn: () => Promise<R>): Promise<R> {
  const { agentId, tool_use_id: id } = e
  if (!agentId || !id || !(await standing($, 'PreToolUse', e.tool).catch(() => null))) return goOn()
  await update($, orderCallers, was => ({ ...was, [id]: agentId })).catch(() => undefined)
  try {
    return await goOn()
  } finally {
    await update($, orderCallers, was => Object.fromEntries(Object.entries(was).filter(([one]) => one !== id))).catch(() => undefined)
  }
}

// At the end of an answer they all look at the same answer: at once, their reasons joined in the order.
export async function stopInOrder<E extends object, R extends object>($: Api, e: E, next: (e: E) => Promise<R>): Promise<R> {
  const now = await standing($, 'Stop').catch(() => null)

  return !now || isEmptyLine(now.line) ? next(e) : besideApp($, now, 'Stop', e as Input, () => next(e))
}

export function registerOrder(on: On) {
  // a whole load announces every plugin again: what was heard before it is let go with the first one
  const heard = { isNew: true }

  on('plugin.register', async ($, e, next) => {
    const isFirst = heard.isNew
    heard.isNew = false

    return loadInOrder($, e, next, isFirst)
  })

  // The texts for the model stand in the order: those before SCV's place went with the prompt (submitInOrder), here
  // come the app's bundle and those after it.
  on('classic.UserPromptSubmit', async ($, e, next) => {
    const ran = takeAhead(e.prompt)
    const now = await standing($, 'UserPromptSubmit').catch(() => null)
    if (!now) return next(e)
    await keepLasting($, e).catch(() => undefined)

    return isEmptyLine(now.line) ? next(e) : besideApp($, now, 'UserPromptSubmit', e as unknown as Input, () => next(e), ran)
  })

  on('classic.PreToolUse', async ($, e, next) => {
    const { tool, tool_use_id: id, ...input } = e as unknown as { tool: string; tool_use_id: string } & Input
    const now = await standing($, 'PreToolUse', tool).catch(() => null)
    if (!now) return next(e)
    type Said = Awaited<ReturnType<typeof next>>
    // the app's own bundle, asked for once: with what it was given and what it said, for the way out when a step of
    // this pane's own fails
    const asked: { given: Input | null; said: Promise<Said> | null } = { given: null, said: null }
    const ask = (given: Input): Promise<Said> => {
      asked.given = given
      asked.said = next((given === input ? e : { ...given, tool, tool_use_id: id }) as typeof e)

      return asked.said
    }
    try {
      // nothing of this pane's to run for this tool: only a command that came out changed is looked at again
      if (isEmptyLine(now.line)) {
        const under = await ask(input)
        if (under.deny !== undefined || under.updatedInput === undefined || !needsCheck(input, under.updatedInput)) return under
      }

      return (await beforeTool($, now, { tool, id, input }, given => (asked.said ?? ask(given)) as Promise<AppAnswer>)) as Said
    } catch {
      // a step of this pane's own failed: the bundle's word holds, and what SCV saw is what runs
      const { given, said } = asked
      if (!given || !said) return next(e)
      const under = await said

      return needsCheck(input, given) && under.deny === undefined ? ({ ...under, updatedInput: under.updatedInput ?? given } as Said) : under
    }
  })

  on('classic.PostToolUse', async ($, e, next) => {
    const now = await standing($, 'PostToolUse', e.tool_name).catch(() => null)
    if (!now) return next(e)
    const event = e as unknown as Input
    if (!e.agent_id) await keepLasting($, e).catch(() => undefined)
    if (!now.isInLine && canCover(now.all, e.tool_name)) seeCovered($, event)
    if (isEmptyLine(now.line)) return next(e)
    type Said = Awaited<ReturnType<typeof next>>
    const asked: { said: Promise<Said> | null } = { said: null }
    try {
      return (await afterTool($, now, event, given => (asked.said ??= next(given as unknown as typeof e)) as Promise<AppAnswer>)) as Said
    } catch {
      return asked.said ?? next(e)
    }
  })

  // A command that failed was changed as any other.
  on('classic.PostToolUseFailure', async ($, e, next) => {
    const now = await standing($, 'PreToolUse', e.tool_name).catch(() => null)
    if (now && !now.isInLine && canCover(now.all, e.tool_name)) seeCovered($, e as unknown as Input)

    return next(e)
  })
}
