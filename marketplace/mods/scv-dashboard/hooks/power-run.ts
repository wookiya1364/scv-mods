// SCV's switch, at work: SCV's script is asked once where the value is, the file it names is looked at again with every
// refresh and every message, and a press has the script change it. What the pane does by itself asks isScvQuiet first.
// The pure steps are power.ts's. Every function here that is given `$` is a declaration: the engine follows `$` past
// an import into nothing else.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Power, PowerGap, PowerWord } from '../types'
import { sameValue } from './model'
import { gapAfter, isBackWith, isScvAtWork, isScvOn, parsePower, powerArgv, powerScript } from './power'

type Api = EngineInterface

const power = atom({ plugin: 'scv-dashboard', key: 'power' } as const, null as Power | null)
// What this session's turn goes by, as SCV's own hooks do: the value as it stood when the message went out.
const powerTurn = atom({ plugin: 'scv-dashboard', key: 'powerTurn' } as const, null as boolean | null)
// What this conversation has missed of SCV: while a message of it went out with SCV off, SCV's record of it has a part
// missing. It is kept with the conversation, so one opened again another day still says so.
const powerGap = atom({ plugin: 'scv-dashboard', key: 'powerGap' } as const, null as PowerGap)

export async function powerNow($: Api): Promise<Power | null> {
  return read($, power)
}
// Whether what the pane does by itself for SCV waits: SCV is off, or this turn began while it was.
export async function isScvQuiet($: Api): Promise<boolean> {
  return !isScvAtWork(await read($, power), await read($, powerTurn))
}
// Whether this turn began with SCV off: what the model is told and may call stays the same until the turn ends.
export async function isTurnOff($: Api): Promise<boolean> {
  return !((await read($, powerTurn)) ?? isScvOn(await read($, power)))
}
export async function hasOffTurns($: Api): Promise<boolean> {
  return (await read($, powerGap)) !== null
}

async function keepPower($: Api, now: Power | null) {
  if (!sameValue(await read($, power), now)) await update($, power, () => now)
}
async function isThere($: Api, path: string) {
  return $.fs.stat(path).then(
    () => true,
    () => false,
  )
}

const SCRIPT_MS = 15_000
const AGAIN_MS = 60_000
// Where SCV said the value of a project is kept (of: the install and the project it was asked for). An SCV with no
// switch, or one that could not say, is asked again a minute later.
const asked = { of: '', file: '', at: 0 }
async function fileOf($: Api, core: string, cwd: string, at: number) {
  const of = `${core}\n${cwd}`
  if (asked.of === of && (asked.file !== '' || at - asked.at < AGAIN_MS)) return asked.file
  const ran = (await isThere($, powerScript(core))) ? await $.process.run(powerArgv(core), { cwd, timeoutMs: SCRIPT_MS }).catch(() => undefined) : undefined
  Object.assign(asked, { of, at, file: (ran?.exitCode === 0 ? parsePower(ran.stdout)?.file : undefined) ?? '' })

  return asked.file
}

// The switch as it stands in this project, kept and given back: with every refresh (at: when it began).
export async function readPower($: Api, core: string | null | undefined, cwd: string, at: number): Promise<Power | null> {
  const file = core && cwd ? await fileOf($, core, cwd, at) : ''
  const now = file === '' ? null : { isOn: !(await isThere($, file)), file }
  await keepPower($, now)

  return now
}
// Whether the session's turns go by this value already: then a refresh has nothing to follow.
export async function isHeldAs($: Api, isOn: boolean): Promise<boolean> {
  return (await read($, powerTurn)) === isOn
}
// What the turn goes by from now on: the switch as it was last seen.
export async function holdPower($: Api): Promise<boolean> {
  const isOn = isScvOn(await read($, power))
  if ((await read($, powerTurn)) !== isOn) await update($, powerTurn, () => isOn)

  return isOn
}
// A message went out and its turn has not begun: every hook on messages runs in between, for seconds on a busy machine,
// and that turn goes by the switch as it stood when the message went out.
const message = { isOut: false }
export const isMessageOut = (): boolean => message.isOut
// Its turn began, or a hook stopped it.
export const messageIn = () => void Object.assign(message, { isOut: false })
// A message on its way in: the switch is looked at as SCV's own hooks look at it — the file alone, so the message
// waits for nothing — and what it says holds until the turn ends. (A cleared conversation has lost the pane's values;
// where the file is, this module still knows.) isBack: SCV is on again in a conversation that went on without it.
export async function beginTurn($: Api): Promise<{ isOn: boolean; isBack: boolean }> {
  message.isOut = true
  const file = (await read($, power))?.file ?? asked.file
  if (file !== '') await keepPower($, { isOn: !(await isThere($, file)), file })
  const isOn = await holdPower($)
  const gap = await read($, powerGap)
  if (gapAfter(gap, isOn) !== gap) await update($, powerGap, was => gapAfter(was, isOn), { lasts: 'transcript' })

  return { isOn, isBack: isBackWith(gap, isOn) }
}
// A cleared conversation has missed nothing.
export async function forgetOffTurns($: Api, source: string) {
  if (source === 'clear' && (await read($, powerGap)) !== null) await update($, powerGap, () => null)
}

// A press: SCV's script changes the value and says it. null when it did, else the reason it gave ('' for none).
export async function setPower($: Api, core: string | null | undefined, cwd: string, to: PowerWord): Promise<string | null> {
  const ran = core ? await $.process.run(powerArgv(core, to), { ...(cwd ? { cwd } : {}), timeoutMs: SCRIPT_MS }).catch(() => undefined) : undefined
  const said = ran?.exitCode === 0 ? parsePower(ran.stdout) : null
  if (!said) return (ran?.stderr ?? '').trim().split('\n')[0] ?? ''
  Object.assign(asked, { of: `${core}\n${cwd}`, file: said.file })
  await keepPower($, said)

  return null
}

// The pane's own tools stand in the session's list only while SCV is on: with it off the model is told of none.
type ToolSpec = Parameters<Api['tool']['register']>[0]
type Made = Awaited<ReturnType<Api['tool']['register']>>
const offered: { isOn: boolean | null; made: Made[] } = { isOn: null, made: [] }
// (an app from before a tool could be taken back gives no way to: its tools stay, and answer that SCV is off)
const takeBack = async (one: Made) => one.dispose?.()
// isAnew: a session starts, and nothing is offered in it yet.
export async function offerTools($: Api, isOn: boolean, specs: readonly ToolSpec[], isAnew = false) {
  if (!isAnew && offered.isOn === isOn) return
  offered.isOn = isOn
  const before = offered.made
  offered.made = []
  if (!isOn) return void (await Promise.all(before.map(one => takeBack(one).catch(() => undefined))))
  for (const spec of specs) {
    const made = await $.tool.register(spec).catch(() => undefined)
    if (made) offered.made.push(made)
  }
}
