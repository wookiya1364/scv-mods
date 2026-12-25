// SCV's own switch for this project: on, unless the person turned it off. SCV keeps the value and changes it with a
// script of its own; what that script says is the value and the file it is kept in, and from then on the file alone is
// looked at — it is there while SCV is off. Every function here is pure; power-run.ts runs the script and looks.

import type { Power, PowerGap, PowerWord } from '../types'

// The script of an installed SCV, and its command line: with a word it changes the value, with none it only says it.
export const powerScript = (core: string): string => `${core}/scripts/power.sh`
export const powerArgv = (core: string, to?: PowerWord): string[] => ['bash', powerScript(core), ...(to ? [to] : [])]

// What the script said, from its two lines: `SCV: on` (or off) and `SCV_FILE: <path>`. null: it did not say both.
export const parsePower = (said: string | undefined): Power | null => {
  const word = /^SCV: (on|off)\s*$/m.exec(said ?? '')?.[1]
  const file = /^SCV_FILE: (\S.*?)\s*$/m.exec(said ?? '')?.[1]

  return word && file ? { isOn: word === 'on', file } : null
}

// Whether SCV is on here. Where nothing is known — an SCV from before the switch — it is on, as it always was.
export const isScvOn = (power: Power | null): boolean => power?.isOn ?? true

// Whether the pane does by itself what it does for SCV: from the message after it was turned on until it is turned
// off. began: the value the turn began with (null: no message yet).
export const isScvAtWork = (power: Power | null, began: boolean | null): boolean => isScvOn(power) && (began ?? true)

// What a conversation has missed of SCV, after a message that went out with it on or off.
export const gapAfter = (gap: PowerGap, isOn: boolean): PowerGap => (isOn ? (gap === null ? null : 'back') : 'off')
// Whether SCV is back with this message: the model reads its system prompt as it was first written, so what the pane
// tells it there is told again with the message.
export const isBackWith = (gap: PowerGap, isOn: boolean): boolean => isOn && gap === 'off'

// The switch's row, first in the settings card, and the dimmed line under it while SCV is off.
export const scvSwitchView = (isOn: boolean): { line: string; label: string; next: PowerWord; note: string | null } =>
  isOn ? { line: 'SCV  켬', label: '끄기', next: 'off', note: null } : { line: 'SCV  끔', label: '켜기', next: 'on', note: '저절로 하는 일을 멈춤 — 검사와 기록도 하지 않음' }

// What the card says after a press while a turn runs: that turn ends as it began.
export const scvSwitchSaid = (to: PowerWord): string => (to === 'on' ? 'SCV 를 켬 — 다음 메시지부터' : 'SCV 를 끔 — 다음 메시지부터')

// What the pane's own tools answer in a turn that began with SCV off (an agent started before it may still call them).
export const SCV_OFF_ANSWER = '적지 않음 — 이 프로젝트에서 SCV 를 껐음. 하던 일은 그대로 이어 가고, 이 도구는 다시 부르지 말 것'

// What a working session sends a viewer of its switch, and what the viewer takes of it (null: it has none to press).
export const powerWire = (power: Power | null): PowerWord | null => (power ? (power.isOn ? 'on' : 'off') : null)
export const takePower = (value: unknown): boolean | null => (value === 'on' ? true : value === 'off' ? false : null)
