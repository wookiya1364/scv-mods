// The plugins' order: who runs at which moment, the order the person set, and how one hook's answer becomes the next
// one's input. By itself the app starts every hook of a moment at once and keeps the answer that ends last, so what
// another one changed is lost without a word. Every function here is pure: the plugins as the app announced them, the
// stored order, a hook's output and the transcript's end come in as arguments. order-run.ts asks, runs and stores.

import type { HookBase, HookOwner, NameLine, OrderCard, OrderEvent, OrderHook, OrderMode, OrderNote, StoredOrder } from '../types'
import { sameValue } from './model'

// The order is one value for every project: the person's own.
export const ORDER_KEY = 'scv-dashboard:order'

// SCV's own name as its plugin gives it, the name the person's own hooks (their settings) stand under, and the one of
// a change that came from the app's bundle with neither in it.
export const SCV = 'scv'
export const OWN = '@own'
export const APP = '@app'
const SHOWN: Record<string, string> = { [SCV]: 'SCV', [OWN]: '내 훅', [APP]: '앱' }
const SCV_CHECK = 'SCV 검사'
export const shownName = (name: string): string => SHOWN[name] ?? name

export type Moment = { event: OrderEvent; label: string; hasOrder: boolean }
// At the session's start every hook only adds a text: who runs is shown, no order is set.
export const MOMENTS: readonly Moment[] = [
  { event: 'SessionStart', label: '세션을 열 때', hasOrder: false },
  { event: 'UserPromptSubmit', label: '말을 보낼 때', hasOrder: true },
  { event: 'PreToolUse', label: '도구를 쓰기 전', hasOrder: true },
  { event: 'PostToolUse', label: '도구를 쓴 뒤', hasOrder: true },
  { event: 'Stop', label: '답이 끝날 때', hasOrder: true },
]
const momentOf = (event: string): Moment | undefined => MOMENTS.find(one => one.event === event)

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

// ── who has which hooks ──────────────────────────────────────────────────────

// A hook as a hooks file writes it, with the event and the matcher it stands under.
export type FileHook = { event: string; matcher: string; hook: Record<string, unknown> }

// The hooks of a hooks file, of a settings file's `hooks`, or of the `hooks` a manifest holds itself.
export const hooksInValue = (value: unknown): FileHook[] => {
  const events = isRecord(value) && isRecord(value.hooks) ? value.hooks : value
  if (!isRecord(events)) return []

  return Object.entries(events).flatMap(([event, groups]) =>
    (Array.isArray(groups) ? groups : []).flatMap(group =>
      isRecord(group) && Array.isArray(group.hooks)
        ? group.hooks.filter(isRecord).map(hook => ({ event, matcher: typeof group.matcher === 'string' ? group.matcher : '', hook }))
        : [],
    ),
  )
}

// What a plugin's manifest says of its hooks: the files it names beside hooks/hooks.json, the hooks it holds itself,
// and whether it asks the person for values (only the app can fill those in).
export const manifestHooks = (text: string): { files: string[]; hooks: FileHook[]; hasOptions: boolean } => {
  const manifest = parseJson(text)
  if (!isRecord(manifest)) return { files: [], hooks: [], hasOptions: false }
  const parts = Array.isArray(manifest.hooks) ? manifest.hooks : [manifest.hooks]

  return {
    files: parts.filter((one): one is string => typeof one === 'string').map(one => one.replace(/^\.\//, '')),
    hooks: parts.flatMap(hooksInValue),
    hasOptions: isRecord(manifest.userConfig) && Object.keys(manifest.userConfig).length > 0,
  }
}
export const hooksInText = (text: string): FileHook[] => hooksInValue(parseJson(text))

// A hook this pane can run as the app runs it: one shell line, and no field but these — a hook in the background, one
// that runs once or under a condition, or in another shell stays with the app.
const KNOWN_FIELDS: readonly string[] = ['type', 'command', 'timeout', 'statusMessage']
const isPlain = (hook: Record<string, unknown>) => hook.type === 'command' && typeof hook.command === 'string' && !hook.command.includes('${user_config.') && Object.keys(hook).every(field => KNOWN_FIELDS.includes(field))

// The time a hook may take when its file says nothing, as the app has it; no command of this pane may take longer
// than the last one.
const LIMIT_MS = 600_000
const PROMPT_LIMIT_MS = 30_000
export const limitOf = (event: OrderEvent, seconds: unknown): number =>
  typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? Math.min(Math.round(seconds * 1000), LIMIT_MS) : event === 'UserPromptSubmit' ? PROMPT_LIMIT_MS : LIMIT_MS

// A hook as the app announces it at a plugin's registration: its text as written, but no time limit and no other field.
export type AnnouncedHook = { event: string; matcher?: string; type: string; command?: string; args?: readonly string[] }

// A plugin's hooks on the moments, from what the app announced and what its own files say of the same hooks. One the
// files do not have, or have in a form only the app can run, is not able to be put in order.
export const hooksOf = (announced: readonly AnnouncedHook[], written: readonly FileHook[]): OrderHook[] =>
  announced.flatMap(one => {
    const moment = momentOf(one.event)
    if (!moment) return []
    const matcher = one.matcher ?? ''
    const same = written.filter(other => other.event === one.event && other.matcher === matcher && other.hook.command === one.command)
    const isAble = moment.hasOrder && one.type === 'command' && one.args === undefined && same.length > 0 && same.every(other => isPlain(other.hook))

    return [{ event: moment.event, matcher, command: one.command ?? '', timeoutMs: limitOf(moment.event, same[0]?.hook.timeout), isAble, isTaken: false }]
  })

// The same hooks with those this pane takes from the app marked: only in the person's order, and never SCV's own —
// its checks go on by themselves where this pane is gone.
export const takenOf = (name: string, hooks: readonly OrderHook[], mode: OrderMode): OrderHook[] => hooks.map(one => ({ ...one, isTaken: mode === 'line' && name !== SCV && one.isAble }))

// What the app is left with of the hooks it announced.
export const leftOf = <T extends AnnouncedHook>(announced: readonly T[], hooks: readonly OrderHook[]): T[] =>
  announced.filter(one => !hooks.some(hook => hook.isTaken && hook.event === one.event && hook.matcher === (one.matcher ?? '') && hook.command === one.command))

// The person's own hooks, from their settings. The app always runs these itself.
export const ownHooks = (settings: unknown): OrderHook[] =>
  hooksInValue(settings).flatMap(one => {
    const moment = momentOf(one.event)

    return moment ? [{ event: moment.event, matcher: one.matcher, command: typeof one.hook.command === 'string' ? one.hook.command : '', timeoutMs: limitOf(moment.event, one.hook.timeout), isAble: false, isTaken: false }] : []
  })

// Everyone with a hook on one of the moments, each under the name the order keeps: SCV, the person's own, and the
// plugins — a plugin that shares its name with another one goes by its whole id.
export const everyone = (owners: readonly HookOwner[], own: readonly OrderHook[]): HookOwner[] => {
  const nameOf = (one: HookOwner) => (one.name !== SCV && owners.some(other => other.name === one.name && other.id !== one.id) ? one.id : one.name)

  return [...owners.map(one => ({ ...one, name: nameOf(one) })), ...(own.length > 0 ? [{ id: OWN, name: OWN, root: '', hooks: own }] : [])].filter(one => one.hooks.length > 0)
}

// Whether the order waits for the next load: a plugin loaded while all ran at once is still run by the app.
export const isDue = (all: readonly HookOwner[]): boolean => all.some(one => one.name !== SCV && one.hooks.some(hook => hook.isAble && !hook.isTaken))

// ── the order the person set ─────────────────────────────────────────────────

export const NO_ORDER: StoredOrder = { mode: 'together', names: [] }

export const parseStored = (value: unknown): StoredOrder => {
  if (!isRecord(value)) return NO_ORDER
  const names = Array.isArray(value.names) ? value.names.filter((one): one is string => typeof one === 'string' && one !== '') : []

  return { mode: value.mode === 'line' ? 'line' : 'together', names: [...new Set(names)] }
}

const FIRST: readonly string[] = [SCV, OWN]
const byName = (a: string, b: string) => {
  const [left, right] = [FIRST.indexOf(a), FIRST.indexOf(b)]
  if (left >= 0 || right >= 0) return (left < 0 ? FIRST.length : left) - (right < 0 ? FIRST.length : right)

  return a < b ? -1 : a > b ? 1 : 0
}

// The stored order fitted to those who are here now: one that is gone is left out, a new one comes last (with nothing
// stored: SCV, the person's own hooks, the plugins by name).
export const parseOrder = (names: readonly string[], here: readonly string[]): string[] => {
  const kept = names.filter(one => here.includes(one))

  return [...kept, ...[...here].filter(one => !kept.includes(one)).sort(byName)]
}

// The names shown with one of them a place up (-1) or down (1); the first one's up and the last one's down change nothing.
export const moveName = (shown: readonly string[], name: string, by: -1 | 1): string[] => {
  const at = shown.indexOf(name)
  const other = shown[at + by]
  if (at < 0 || other === undefined) return [...shown]

  return shown.map(one => (one === name ? other : one === other ? name : one))
}

// The names to store for the order of those shown: they take the places they had among the stored ones, a new one the
// end. One that is not here now — another project's, a plugin switched off — keeps its place.
export const placeNames = (names: readonly string[], shown: readonly string[]): string[] => {
  const all = [...names, ...shown.filter(one => !names.includes(one))]
  const places = all.filter(one => shown.includes(one))

  return all.map(one => shown[places.indexOf(one)] ?? one)
}

// ── what runs for one call ───────────────────────────────────────────────────

// Names a tool had before: a hook written for the old one still means the tool.
const OLD_TOOL: Record<string, string> = { Task: 'Agent', KillShell: 'TaskStop', BashOutputTool: 'TaskOutput', AgentOutputTool: 'TaskOutput' }
const nowTool = (name: string) => OLD_TOOL[name] ?? name

// Whether a hook's matcher means this tool: nothing or '*' means every one, plain names (parted by | or ,) those, and
// anything else is a pattern found anywhere in the name.
export const fits = (matcher: string, tool: string): boolean => {
  if (matcher === '' || matcher === '*') return true
  if (/^[\w ,|-]+$/.test(matcher)) return matcher.split(/[|,]/).some(one => nowTool(one.trim()) === nowTool(tool))
  try {
    const pattern = new RegExp(matcher)

    return [tool, ...Object.keys(OLD_TOOL).filter(old => OLD_TOOL[old] === tool)].some(one => pattern.test(one))
  } catch {
    return false
  }
}

const hasMatcher = (event: OrderEvent) => event === 'PreToolUse' || event === 'PostToolUse'
const hooksAt = (one: HookOwner, event: OrderEvent, tool: string): OrderHook[] => one.hooks.filter(hook => hook.event === event && (!hasMatcher(event) || fits(hook.matcher, tool)))

// A hook with whose it is, ready to be run.
export type Runner = OrderHook & { who: string; id: string; root: string }

// One hook of one plugin runs once for a call, though two of its matchers mean the tool.
const runnersOf = (one: HookOwner, event: OrderEvent, tool: string): Runner[] =>
  hooksAt(one, event, tool)
    .filter((hook, i, all) => hook.isTaken && all.findIndex(other => other.command === hook.command) === i)
    .map(hook => ({ ...hook, who: one.name, id: one.id, root: one.root }))

// Whom the app runs at this moment itself, SCV aside: the person's own hooks and those this pane cannot take.
const leftAt = (all: readonly HookOwner[], order: readonly string[], event: OrderEvent, tool: string): string[] =>
  order.filter(name => name !== SCV && all.some(one => one.name === name && hooksAt(one, event, tool).some(hook => !hook.isTaken)))

// How one call runs: the hooks this pane runs before the app's own bundle and after it, and whom the bundle holds
// beside SCV. The bundle runs at one place whatever the order says: before a tool at the place of the first of those
// (SCV's check stands at both ends there), else at SCV's.
export type Line = { before: readonly Runner[]; after: readonly Runner[]; left: readonly string[] }
export const lineOf = (all: readonly HookOwner[], order: readonly string[], event: OrderEvent, tool = ''): Line => {
  const left = leftAt(all, order, event, tool)
  const seat = order.indexOf(event === 'PreToolUse' || !order.includes(SCV) ? (left[0] ?? '') : SCV)
  const runners = (names: readonly string[]) => names.flatMap(name => all.filter(one => one.name === name).flatMap(one => runnersOf(one, event, tool)))

  return { before: runners(order.slice(0, Math.max(0, seat))), after: runners(order.slice(Math.max(0, seat))), left }
}
export const isEmptyLine = (line: Line): boolean => line.before.length === 0 && line.after.length === 0

// Whether the app starts two or more at once that can change a command before this tool (SCV's hooks change none):
// only then can what one of them changed be covered.
export const canCover = (all: readonly HookOwner[], tool: string): boolean =>
  all
    .filter(one => one.name !== SCV)
    .flatMap(one => hooksAt(one, 'PreToolUse', tool))
    .filter(hook => !hook.isTaken).length >= 2

// How long SCV's own look at a changed command may take, where its hook asks for less. The app ends a hook at the
// hook's limit and lets the command run: a busy machine passes SCV's 5 seconds, and nobody else sees this command.
const LOOK_MS = 30_000
// SCV's hooks that refuse a command or a write. Run once more on what a call became, never those that count each call.
export const checksOf = (all: readonly HookOwner[], tool: string): Runner[] =>
  all
    .filter(one => one.name === SCV)
    .flatMap(one => hooksAt(one, 'PreToolUse', tool).map(hook => ({ ...hook, timeoutMs: Math.max(hook.timeoutMs, LOOK_MS), who: one.name, id: one.id, root: one.root })))
    .filter(hook => /\bgate-(bash|write)\b/.test(hook.command))

// Whether what will run is another command than the one SCV has seen.
export const needsCheck = (seen: unknown, last: unknown): boolean => !sameValue(seen, last)

// SCV's refusal of what a command became, with that command: the model knows only the one it wrote.
export const refusalOf = (deny: string | undefined, last: Record<string, unknown>, first: Record<string, unknown>): string | undefined =>
  deny === undefined ? undefined : `${deny}\n[SCV] 다른 훅이 바꾼 명령을 검사한 것이다 — 바뀐 명령: ${inputText(last, first)}`

// ── one hook: what it is given, what it says ─────────────────────────────────

const BASE_FIELDS = ['permission_mode', 'effort', 'model', 'context_window'] as const
// The fields of a hook's input that hold until the next one: what the app says at one moment is given at another.
export const lastingOf = (input: Record<string, unknown>): Partial<HookBase> => Object.fromEntries(BASE_FIELDS.filter(field => input[field] !== undefined).map(field => [field, input[field]]))

const knownIn = (base: HookBase): Record<string, unknown> => Object.fromEntries(Object.entries(base).filter(([, value]) => value !== undefined))
export type ToolCall = { tool: string; id: string; input: Record<string, unknown> }
// What a hook before a tool reads: only the fields that are known, the call at its end.
export const inputOf = (base: HookBase, call: ToolCall): Record<string, unknown> => ({ ...knownIn(base), hook_event_name: 'PreToolUse', tool_name: call.tool, tool_input: call.input, tool_use_id: call.id })
// What a hook reads when a prompt is sent. No model is at work yet, so nothing of one is in it, as in the app.
export const promptInput = (base: HookBase, prompt: string): Record<string, unknown> => {
  const { model: _model, context_window: _window, effort: _effort, ...known } = knownIn(base)

  return { ...known, hook_event_name: 'UserPromptSubmit', prompt }
}

// The model at work, and its window, as the app last gave them to a hook. Before it gave any, and once another model was
// chosen, what the session says of itself (which leaves out a [1m] at the end).
export const isModelOld = (lasting: Partial<HookBase>, model: string): boolean => model !== '' && !lasting.model?.startsWith(model)
export const withModel = (lasting: Partial<HookBase>, model: string, window: number): Partial<HookBase> => ({ ...lasting, model, context_window: { context_window_size: window } })

// Which of the prompts on their way in the app's event is of: the one with its text, else (a plugin beneath changed
// the text) the oldest.
export const aheadOf = (waiting: readonly { prompt: string }[], prompt: string): number => Math.max(0, waiting.findIndex(one => one.prompt === prompt))

// A plugin's own data folder, beside this pane's: its id with every other character a dash. '' where this pane's own
// is not known.
export const dataFolderOf = (ours: string, id: string): string => (ours === '' ? '' : `${ours.replace(/[/\\][^/\\]*[/\\]?$/, '')}/${id.replace(/[^A-Za-z0-9_-]/g, '-')}`)

// A hook's line with the folders the app writes into it.
export const commandOf = (command: string, folders: { root: string; data: string; project: string }): string =>
  command.replaceAll('${CLAUDE_PLUGIN_ROOT}', folders.root).replaceAll('${CLAUDE_PLUGIN_DATA}', folders.data).replaceAll('${CLAUDE_PROJECT_DIR}', folders.project)

export type Failure = 'fail' | 'timeout'
// What one hook said, in one form whatever the moment. deny: it refuses (at the end of an answer: it wants more done);
// input · output: what it puts in the place of the tool's arguments · of its result; notes: texts for the model.
export type Answer = {
  who: string
  deny?: string
  ask?: string
  isAllowed?: boolean
  isStopped?: boolean
  stopReason?: string
  input?: Record<string, unknown>
  output?: unknown
  notes: readonly string[]
  title?: string
  hidesPrompt?: boolean
  message?: string
  failure?: Failure
}

const textIn = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value : undefined)
const withKnown = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, one]) => one !== undefined && one !== false)) as T

// A hook's answer, read as the app reads it: exit code 2 refuses with what it wrote as an error, 0 is read for JSON (a
// text that is none goes to the model only when a message was sent), any other code is a failure and changes nothing.
export const answerOf = (who: string, event: OrderEvent, ran: { exitCode: number; stdout: string; stderr: string } | { failure: Failure }): Answer => {
  if ('failure' in ran) return { who, notes: [], failure: ran.failure }
  if (ran.exitCode === 2) return { who, notes: [], deny: textIn(ran.stderr)?.trim() ?? '이유를 적지 않음' }
  if (ran.exitCode !== 0) return { who, notes: [], failure: 'fail' }
  const text = ran.stdout.trim()
  const said = text.startsWith('{') ? parseJson(text) : undefined
  if (!isRecord(said)) return { who, notes: event === 'UserPromptSubmit' && text !== '' ? [text] : [] }
  const own = isRecord(said.hookSpecificOutput) ? said.hookSpecificOutput : {}
  const isStopped = said.continue === false
  const stopReason = isStopped ? textIn(said.stopReason) : undefined
  // the older words of a hook before a tool: approve · block
  const word = textIn(own.permissionDecision) ?? (said.decision === 'approve' ? 'allow' : said.decision === 'block' ? 'deny' : undefined)
  const why = textIn(own.permissionDecisionReason) ?? textIn(said.reason)
  const isBefore = event === 'PreToolUse'

  return {
    who,
    notes: [textIn(own.additionalContext)].filter((one): one is string => one !== undefined),
    ...withKnown({
      deny: word === 'deny' ? (why ?? '이유를 적지 않음') : isBefore && isStopped ? (stopReason ?? '이유를 적지 않음') : undefined,
      ask: isBefore && word === 'ask' ? (why ?? '') : undefined,
      isAllowed: isBefore && word === 'allow',
      isStopped,
      stopReason,
      input: isBefore && isRecord(own.updatedInput) ? own.updatedInput : undefined,
      output: event === 'PostToolUse' ? (own.updatedToolOutput ?? own.updatedMCPToolOutput) : undefined,
      title: textIn(own.sessionTitle),
      hidesPrompt: own.suppressOriginalPrompt === true,
      message: textIn(said.systemMessage),
    }),
  }
}

// What the next one is given: what this one put in place, else what this one was given.
export const nextInput = (input: Record<string, unknown>, answer: Pick<Answer, 'input'>): Record<string, unknown> => answer.input ?? input

// Several answers as one, for what the app runs after them: a refusal comes before a question and a question before a
// yes, the reasons are joined in order, the texts stand in order, and of each other thing the last one said holds.
export type Folded = Omit<Answer, 'who' | 'message' | 'failure'>
export const foldAnswers = (answers: readonly Omit<Answer, 'who'>[]): Folded => {
  const last = <K extends keyof Folded>(key: K): Folded[K] | undefined => answers.reduce<Folded[K] | undefined>((kept, one) => (one[key] === undefined ? kept : one[key]), undefined)
  const denies = answers.flatMap(one => (one.deny === undefined ? [] : [one.deny]))
  const asks = answers.flatMap(one => (one.ask === undefined ? [] : [one.ask]))

  return {
    notes: answers.flatMap(one => one.notes),
    ...withKnown({
      deny: denies.length > 0 ? denies.join('\n') : undefined,
      ask: denies.length === 0 && asks.length > 0 ? asks.filter(Boolean).join('\n') : undefined,
      isAllowed: denies.length === 0 && asks.length === 0 && answers.some(one => one.isAllowed),
      isStopped: answers.some(one => one.isStopped),
      stopReason: last('stopReason'),
      input: last('input'),
      output: last('output'),
      title: last('title'),
      hidesPrompt: answers.some(one => one.hidesPrompt),
    }),
  }
}

// What the app's own bundle answers (`next`), and what it is given back.
export type AppAnswer = {
  block?: string
  deny?: string
  ask?: string
  allow?: boolean
  preventContinuation?: boolean
  stopReason?: string
  additionalContext?: readonly string[]
  updatedInput?: Record<string, unknown>
  updatedToolOutput?: unknown
  updatedMCPToolOutput?: unknown
  sessionTitle?: string
  suppressOriginalPrompt?: boolean
}
const APP_FIELDS: readonly string[] = [
  'block',
  'deny',
  'ask',
  'allow',
  'preventContinuation',
  'stopReason',
  'additionalContext',
  'updatedInput',
  'updatedToolOutput',
  'updatedMCPToolOutput',
  'sessionTitle',
  'suppressOriginalPrompt',
]
export const fromApp = (under: AppAnswer): Omit<Answer, 'who'> => ({
  notes: under.additionalContext ?? [],
  ...withKnown({
    deny: under.deny ?? under.block,
    ask: under.ask,
    isAllowed: under.allow,
    isStopped: under.preventContinuation,
    stopReason: under.stopReason,
    input: under.updatedInput,
    output: under.updatedToolOutput ?? under.updatedMCPToolOutput,
    title: under.sessionTitle,
    hidesPrompt: under.suppressOriginalPrompt,
  }),
})

// The one answer given back to the app: before a tool by its own words (deny · ask · allow), else by `block`. A field
// of the bundle's answer (under) that is not known here goes on as it is.
export const toApp = <T extends object>(event: OrderEvent, folded: Folded, under: T): T => {
  const isBefore = event === 'PreToolUse'
  const isRefused = folded.deny !== undefined
  const said: AppAnswer = {
    block: isBefore ? undefined : folded.deny,
    deny: isBefore ? folded.deny : undefined,
    ask: isBefore && !isRefused ? folded.ask : undefined,
    allow: isBefore && !isRefused ? folded.isAllowed : undefined,
    preventContinuation: isBefore ? undefined : folded.isStopped,
    stopReason: isBefore ? undefined : folded.stopReason,
    additionalContext: folded.notes.length > 0 ? folded.notes : undefined,
    updatedInput: isBefore && !isRefused ? folded.input : undefined,
    updatedToolOutput: event === 'PostToolUse' ? folded.output : undefined,
    sessionTitle: event === 'UserPromptSubmit' ? folded.title : undefined,
    suppressOriginalPrompt: event === 'UserPromptSubmit' ? folded.hidesPrompt : undefined,
  }

  return { ...Object.fromEntries(Object.entries(under).filter(([field]) => !APP_FIELDS.includes(field))), ...withKnown(said) } as T
}

// ── what a call became ───────────────────────────────────────────────────────

const VALUE_MAX = 200
const oneLine = (text: string) => {
  const flat = text.replace(/\s+/g, ' ').trim()

  return flat.length > VALUE_MAX ? `${flat.slice(0, VALUE_MAX - 1)}…` : flat
}

// A call's arguments as a line to read beside another: the command, or — a tool with none — the first argument the
// two do not share.
export const inputText = (input: unknown, other: unknown = undefined): string => {
  if (!isRecord(input)) return ''
  if (typeof input.command === 'string') return oneLine(input.command)
  const beside = isRecord(other) ? other : {}
  const key = Object.keys(input).find(one => !sameValue(input[one], beside[one])) ?? Object.keys(input)[0]
  if (key === undefined) return ''
  const value = input[key]

  return oneLine(`${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
}

// Whether a call is over in the transcript: its rows are written at once when it ends — what each hook said, then the
// tool's answer — so nothing can be told of it before that answer stands there.
export const isCallWritten = (tail: string, id: string): boolean => id !== '' && tail.split('\n').some(line => line.includes('"tool_result"') && line.includes(id))

// The arguments the hooks before one call put in place, the first to end first, as the transcript's end keeps them. The
// app keeps what each hook said but not whose it was.
const changesIn = (tail: string, id: string): Record<string, unknown>[] =>
  tail
    .split('\n')
    .filter(line => line.includes('"hook_success"') && line.includes(id))
    .map(parseJson)
    .flatMap(row => (isRecord(row) && isRecord(row.attachment) ? [{ said: row.attachment, at: typeof row.timestamp === 'string' ? row.timestamp : '' }] : []))
    .filter(row => row.said.type === 'hook_success' && row.said.toolUseID === id && row.said.hookEvent === 'PreToolUse')
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    .flatMap(row => {
      const said = typeof row.said.stdout === 'string' ? parseJson(row.said.stdout.trim()) : undefined
      const own = isRecord(said) && isRecord(said.hookSpecificOutput) ? said.hookSpecificOutput : {}

      return isRecord(own.updatedInput) ? [own.updatedInput] : []
    })

// What a changed command that did not run was, beside the one that ran; null when none was lost: nothing or one thing
// changed it, or those that did said the same.
export type Covered = { lost: string; ran: string }
export const coveredBy = (changes: readonly Record<string, unknown>[], ran: unknown): Covered | null => {
  const each = changes.filter((one, i) => changes.findIndex(other => sameValue(one, other)) === i)
  if (each.length < 2) return null
  // the app may give a command that ran back with more beside it, so the two are told apart by what is shown of them
  const lost = each.map(one => ({ lost: inputText(one, ran), ran: inputText(ran, one) })).filter(one => one.lost !== one.ran)

  return (lost.length === each.length ? lost[0] : lost[lost.length - 1]) ?? null
}
export const coveredOf = (tail: string, id: string, ran: unknown): Covered | null => coveredBy(changesIn(tail, id), ran)

// The transcript a call's hooks left their answers in: the session's own, or its subagent's beside it.
export const transcriptOf = (transcript: string, agentId: string | undefined): string => (agentId ? `${transcript.replace(/\.jsonl$/, '')}/subagents/agent-${agentId}.jsonl` : transcript)

// ── the card ─────────────────────────────────────────────────────────────────

export const NO_NOTE: OrderNote = { covered: null, passed: null, failed: null }
export const withCovered = (note: OrderNote, covered: Covered): OrderNote => ({ ...note, covered: { ...covered, count: (note.covered?.count ?? 0) + 1 } })

// Who stands at one moment, in the order: at once, or — where they really run one after another — those the app runs
// together at their one place, the rest before and after it. Before a tool SCV's check stands at both ends.
const momentLine = (all: readonly HookOwner[], order: readonly string[], moment: Moment, isInLine: boolean): NameLine => {
  const names = order.filter(name => all.some(one => one.name === name && one.hooks.some(hook => hook.event === moment.event)))
  if (!isInLine || !moment.hasOrder) return names.length > 0 ? [names.map(shownName)] : []
  const isBefore = moment.event === 'PreToolUse'
  const isByApp = (name: string) => name === SCV || all.some(one => one.name === name && one.hooks.some(hook => hook.event === moment.event && !hook.isTaken))
  const others = isBefore ? names.filter(name => name !== SCV) : names
  const app = others.filter(isByApp)
  const seat = others.indexOf(!isBefore && app.includes(SCV) ? SCV : (app[0] ?? ''))
  const one = (name: string) => [shownName(name)]
  const line = seat < 0 ? others.map(one) : [...others.slice(0, seat).filter(name => !isByApp(name)).map(one), app.map(shownName), ...others.slice(seat).filter(name => !isByApp(name)).map(one)]
  if (!isBefore || !names.includes(SCV)) return line

  return line.length > 0 ? [[SCV_CHECK], ...line, [SCV_CHECK]] : [one(SCV)]
}

const labelOf = (event: OrderEvent) => momentOf(event)?.label ?? ''

// The card from what the app announced (null: nothing yet), the person's own hooks, the stored order and the notes.
// null: no card — neither SCV nor anyone else has a hook here. SCV turned off in this project says and checks nothing,
// so it stands nowhere in the card; its place in the stored order is kept (placeNames).
export const cardOf = (facts: { owners: readonly HookOwner[] | null; own: readonly OrderHook[]; stored: StoredOrder; note: OrderNote; isScvOn?: boolean }): OrderCard | null => {
  const { owners, own, stored, note, isScvOn = true } = facts
  const base = { isUnheard: false, mode: stored.mode, rows: [], fold: [], covered: null, passed: null, failed: null, unordered: [], isDue: false, order: [] }
  if (owners === null) return { ...base, isUnheard: true }
  const known = everyone(owners, own)
  if (known.length === 0) return null
  const all = isScvOn ? known : known.filter(one => one.name !== SCV)
  const order = parseOrder(
    stored.names,
    all.map(one => one.name),
  )
  const hasOrder = (hook: OrderHook) => momentOf(hook.event)?.hasOrder === true
  const ordered = order.filter(name => all.some(one => one.name === name && one.hooks.some(hasOrder)))
  const plugins = all.filter(one => one.name !== SCV && one.name !== OWN && ordered.includes(one.name))
  const isLine = stored.mode === 'line' && plugins.length > 0
  const isInLine = isLine && !isDue(all)
  const isAlone = all.every(one => one.name === SCV)
  const before = labelOf('PreToolUse')

  return {
    ...base,
    rows: isAlone ? [] : MOMENTS.map(moment => ({ label: moment.label, value: momentLine(all, order, moment, isInLine) })),
    fold: isAlone ? [] : isInLine ? ordered.map(name => [shownName(name)]) : [order.map(shownName)],
    covered: note.covered
      ? {
          count: note.covered.count,
          label: before,
          rows: [
            { label: '사라짐', value: note.covered.lost },
            { label: '실행됨', value: note.covered.ran },
          ],
        }
      : null,
    passed: isInLine && note.passed ? { label: before, rows: [{ label: '처음', value: note.passed.first }, ...note.passed.steps.map(one => ({ label: shownName(one.who), value: one.text }))] } : null,
    failed: note.failed ? { who: shownName(note.failed.who), label: labelOf(note.failed.event), why: note.failed.why } : null,
    unordered: isLine ? plugins.filter(one => one.hooks.some(hook => hasOrder(hook) && !hook.isAble)).map(one => shownName(one.name)) : [],
    isDue: isLine && !isInLine,
    order: plugins.length > 0 ? ordered.map(name => ({ id: name, name: shownName(name) })) : [],
  }
}

// A line of names in words, each name said in the pane's language first: a joined line is not a text the table has.
export const lineWords = (line: NameLine, say: (text: string) => string): string => line.map(part => part.map(say).join(' · ')).join(' → ')

// The card's folded line. What was covered comes first: the app cuts a line that is too long at its end.
export const orderFoldLine = (card: OrderCard, say: (text: string) => string, isScvOn = true): string => {
  if (card.isUnheard) return say('↻ 뒤에 보임')
  if (card.fold.length === 0) return say(isScvOn ? 'SCV 만' : '없음')

  return [card.covered ? say(`덮임 ${card.covered.count}`) : '', lineWords(card.fold, say)].filter(Boolean).join(' · ')
}

// ── a viewer session's copy ──────────────────────────────────────────────────

const NAMES_MAX = 64
const textsIn = (value: unknown): string[] | null => (Array.isArray(value) && value.length <= NAMES_MAX && value.every(one => typeof one === 'string') ? (value as string[]) : null)
const lineIn = (value: unknown): string[][] | null => {
  if (!Array.isArray(value) || value.length > NAMES_MAX) return null
  const parts = value.map(textsIn)

  return parts.every(one => one !== null) ? (parts as string[][]) : null
}
const rowsIn = (value: unknown): { label: string; value: string }[] =>
  (Array.isArray(value) ? value : []).slice(0, NAMES_MAX).flatMap(one => (isRecord(one) && typeof one.label === 'string' && typeof one.value === 'string' ? [{ label: one.label, value: one.value }] : []))

// The card a working session sent, field by field; null: it sent none (an older one), or not one of this shape.
export const parseOrderCard = (value: unknown): OrderCard | null => {
  if (!isRecord(value)) return null
  const fold = lineIn(value.fold)
  const unordered = textsIn(value.unordered)
  if (!fold || !unordered || !Array.isArray(value.rows) || !Array.isArray(value.order)) return null
  const covered = isRecord(value.covered) && typeof value.covered.count === 'number' && typeof value.covered.label === 'string' ? { count: value.covered.count, label: value.covered.label, rows: rowsIn(value.covered.rows) } : null
  const passed = isRecord(value.passed) && typeof value.passed.label === 'string' ? { label: value.passed.label, rows: rowsIn(value.passed.rows) } : null
  const failed = isRecord(value.failed) && typeof value.failed.who === 'string' && typeof value.failed.label === 'string' ? { who: value.failed.who, label: value.failed.label, why: value.failed.why === 'timeout' ? ('timeout' as const) : ('fail' as const) } : null

  return {
    isUnheard: value.isUnheard === true,
    mode: value.mode === 'line' ? 'line' : 'together',
    rows: value.rows.slice(0, NAMES_MAX).flatMap(one => {
      const line = isRecord(one) ? lineIn(one.value) : null

      return isRecord(one) && typeof one.label === 'string' && line ? [{ label: one.label, value: line }] : []
    }),
    fold,
    covered,
    passed,
    failed,
    unordered,
    isDue: value.isDue === true,
    order: value.order.slice(0, NAMES_MAX).flatMap(one => (isRecord(one) && typeof one.id === 'string' && typeof one.name === 'string' ? [{ id: one.id, name: one.name }] : [])),
  }
}
