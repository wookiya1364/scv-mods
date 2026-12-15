import { expect, test } from 'claude-code/testing'

import { LEAD_COLOR, LEAD_DONE_MAX, leadFlow, leadLines, leadMoves, leadRows, leadStepName, leadStepNumbers, leadSvg, leadView, leadWorkers } from './model'
import type { LeadWorker } from './model'
import { PACKS, toLang } from './lang'
import type { Stage, StepSignal } from '../types'

// The lead picture: the workers a lead session runs, what the host passed to which of them, each worker's steps as
// a flow, and the scopes that are over. The rows below are a real lead ledger (13 rows of one session with two
// workers, three things passed to one of them and none to the other), as SCV core's lead.sh wrote it.

const SESSION = 'f5e0b218-ad72-4337-8447-052f0435b131'
const SIX = 'a8c960813dd436e6f'
const COLOR = 'a73c4a77fdc9ddcb2'
const SIX_PLAN = '20261215-tester-six-lines'
const COLOR_PLAN = '20261215-tester-color-cards'
const row = (...cells: string[]) => cells.join('\t')
const ROWS = [
  row('launch', '1797313873', SESSION, SIX, SIX_PLAN, '1-3', 'notes/a.txt notes/b.txt notes/c.txt scv/promote/20261215-tester-six-lines/', '-', '-'),
  row('launch', '1797313874', SESSION, COLOR, COLOR_PLAN, '1-3', 'cards/red.txt cards/green.txt cards/blue.txt scv/promote/20261215-tester-color-cards/', '-', '-'),
  row('forward', '1797313931', SESSION, SIX, SIX_PLAN, '1-3', 'add', '-', 'notes 에 d.txt 도 만들어 줘. 내용은 extra 한 줄.'),
  row('forward', '1797313977', SESSION, SIX, SIX_PLAN, '1-3', 'change', '-', 'a.txt 의 글을 hello 에서 hi 로 바꿔 줘.'),
  row('forward', '1797314025', SESSION, SIX, SIX_PLAN, '1-3', 'delete', '-', 'b.txt 는 필요 없어. 지워 줘.'),
  row('grant', '1797314025', SESSION, SIX, SIX_PLAN, '1-3', 'notes/b.txt', '-', 'b.txt 는 필요 없어. 지워 줘.'),
  row('use', '1797314059', SESSION, SIX, '-', '-', 'grant', '-', 'notes/b.txt'),
  row('report', '1797314062', SESSION, COLOR, COLOR_PLAN, '1-3', '-', 'scv/promote/20261215-tester-color-cards/evidence/step1-red.svg', '-'),
  row('shown', '1797314070', SESSION, COLOR, COLOR_PLAN, '1-3', '-', '-', '-'),
  row('close', '1797314070', SESSION, COLOR, COLOR_PLAN, '1-3', '-', '-', '-'),
  row('report', '1797314135', SESSION, SIX, SIX_PLAN, '1-3', '-', 'scv/promote/20261215-tester-six-lines/evidence/step1-a.svg', '-'),
  row('shown', '1797314143', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', '-'),
  row('close', '1797314143', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', '-'),
]
const ledger = (count = ROWS.length, more: string[] = []) => `${[...ROWS.slice(0, count), ...more].join('\n')}\n`
const stateOf = (count?: number, more?: string[]) => leadWorkers(leadRows(ledger(count, more), [SESSION]))

const stage = (name: string, state: Stage['state']): Stage => ({ name, state, refs: [] })
// the two trial plans' steps, as their Suggested path names them
const SIX_STEPS = ['`notes/a.txt` 에 `hi` 한 줄을 쓴다', '`notes/b.txt` 에 `world` 한 줄을 쓴다', '`notes/c.txt` 에 `draft` 한 줄을 쓴다', '`notes/d.txt` 에 `extra` 한 줄을 쓴다']
const COLOR_STEPS = ['`cards/red.txt` 에 `red` 한 줄을 쓴다', '`cards/green.txt` 에 `green` 한 줄을 쓴다', '`cards/blue.txt` 에 `blue` 한 줄을 쓴다']
// work stands at step 2 of both plans: step 1 is over, step 2 is in hand
const stagesAtTwo = (names: readonly string[]) => names.map((name, i) => stage(name, i === 0 ? 'done' : i === 1 ? 'doing' : 'waiting'))
const TITLES: Record<string, string> = { [SIX_PLAN]: '여섯 줄 — 글 파일을 만들고, 합치고, 임시 파일을 지우고, 커밋한다', [COLOR_PLAN]: '색 카드 — 카드 파일 셋을 만들고, 목록과 개수를 적고, 커밋한다' }
const signal = (plan: string, step: number, state: StepSignal['state'], atSeconds: number): StepSignal => ({ plan, step, state, note: '', at: atSeconds * 1000 })
// step 1 of the six-lines plan ended before anything was passed
const SIGNALS = [signal(SIX_PLAN, 1, 'done', 1797313900), signal(SIX_PLAN, 2, 'doing', 1797313901), signal(COLOR_PLAN, 1, 'done', 1797313900), signal(COLOR_PLAN, 2, 'doing', 1797313901)]
const facts = (now: number, say?: (text: string) => string) => ({
  now: now * 1000,
  titleOf: (plan: string) => TITLES[plan] ?? plan,
  stagesOf: (plan: string) => (plan === SIX_PLAN ? stagesAtTwo(SIX_STEPS) : plan === COLOR_PLAN ? stagesAtTwo(COLOR_STEPS) : []),
  signals: SIGNALS,
  ...(say ? { say } : {}),
})
const worker = (forwards: LeadWorker['forwards']): LeadWorker => ({ agent: SIX, plan: SIX_PLAN, steps: '1-3', startedAt: 1797313873000, status: 'running', forwards })
const count = (text: string, part: string) => text.split(part).length - 1

// ── T30: the ledger read as each worker's state ─────────────────────────────────

test('lead T30 지휘 기록을 에이전트별 상태로 읽는다 — 넘긴 말은 연관 에이전트에게만, 끝난 일은 맡긴 범위로', () => {
  expect(leadRows(ledger(), [SESSION])).toHaveLength(13)

  // up to the seventh row: both workers at work, everything passed went to one of them
  const mid = stateOf(7)
  expect(mid.workers.map(one => one.agent)).toEqual([SIX, COLOR])
  expect(mid.workers[0]?.forwards.map(one => one.kind)).toEqual(['add', 'change', 'delete'])
  expect(mid.workers[0]?.forwards.every(one => one.doneAt === null)).toBe(true)
  expect(mid.workers[1]?.forwards).toEqual([])
  expect(mid.finished).toEqual([])

  // to the end: no worker left, two scopes over — the plan, the steps given and how long it took
  const end = stateOf()
  expect(end.workers).toEqual([])
  expect(end.finished.map(one => [one.plan, one.steps, (one.endedAt - one.startedAt) / 1000])).toEqual([
    [COLOR_PLAN, '1-3', 196],
    [SIX_PLAN, '1-3', 270],
  ])
})

test('lead T30 다른 세션의 줄은 세지 않고, 줄이 아닌 글은 버린다', () => {
  const other = row('launch', '1797313880', 'another-session', 'zzz', SIX_PLAN, '4-6', '-', '-', '-')
  expect(leadRows(ledger(7, [other, 'not a row', row('launch', 'soon', SESSION, 'x', 'p', '1', '-', '-', '-')]), [SESSION])).toHaveLength(7)
  expect(stateOf(7, [other]).workers).toHaveLength(2)
  // with no session named nothing is read
  expect(leadRows(ledger(), [])).toEqual([])
  expect(leadWorkers(leadRows(ledger(), ['another-session'])).workers).toEqual([])
})

test('lead T30 넘긴 일의 끝 줄은 그 종류의 가장 오래 열린 전달을 닫고, 끝 보고 · 멈춤은 상태가 된다', () => {
  const finish = (kind: string, at: string) => row('finish', at, SESSION, SIX, SIX_PLAN, '1-3', kind, '-', '-')
  const forwards = stateOf(7, [finish('change', '1797314040')]).workers[0]?.forwards ?? []
  expect(forwards.map(one => [one.kind, one.doneAt])).toEqual([
    ['add', null],
    ['change', 1797314040000],
    ['delete', null],
  ])
  // a finish row with nothing open of its kind changes nothing
  expect(stateOf(2, [finish('delete', '1797314040')]).workers[0]?.forwards).toEqual([])
  expect(stateOf(8).workers.map(one => one.status)).toEqual(['running', 'reported'])
  expect(stateOf(7, [row('stop', '1797314050', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', 'rm')]).workers[0]?.status).toBe('stopped')
  // the agent ended with no report (core's end hook wrote the row): its scope is not over, so it keeps its box, at
  // rest — never a finished (✓) line; after a report it stays reported
  const ended = row('end', '1797314050', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', 'auto')
  expect(stateOf(7, [ended]).workers.map(one => [one.agent, one.status])).toEqual([
    [SIX, 'ended'],
    [COLOR, 'running'],
  ])
  expect(stateOf(7, [ended]).finished).toEqual([])
  expect(stateOf(8, [row('end', '1797314070', SESSION, COLOR, COLOR_PLAN, '1-3', '-', '-', 'auto')]).workers[1]?.status).toBe('reported')
  expect(leadStepNumbers('1-3')).toEqual([1, 2, 3])
  expect(leadStepNumbers('4, 5,7')).toEqual([4, 5, 7])
  expect(leadStepNumbers('')).toEqual([])
})

// three agents were launched one after another for the same steps of one plan and each ended with no report (a real
// ledger of another project, its plan renamed): one scope is one box — the last agent's — and it counts the tries
const SWAMP = '20261215-tester-swamp'
const SWAMP_ROWS = [
  row('launch', '1797332002', SESSION, 'agent1', SWAMP, '4-6', '-', '-', 'auto'),
  row('launch', '1797332014', SESSION, 'agent1', SWAMP, '4-6', '-', '-', '-'),
  row('end', '1797334189', SESSION, 'agent1', SWAMP, '4-6', '-', '-', 'auto'),
  row('launch', '1797334970', SESSION, 'agent2', SWAMP, '4,6', '-', '-', 'auto'),
  row('end', '1797335105', SESSION, 'agent2', SWAMP, '4,6', '-', '-', 'auto'),
  row('launch', '1797335185', SESSION, 'agent3', SWAMP, '4,6', '-', '-', 'auto'),
]
const SWAMP_END = row('end', '1797335307', SESSION, 'agent3', SWAMP, '4,6', '-', '-', 'auto')
const swamp = (more: string[] = []) => leadWorkers(leadRows(`${[...SWAMP_ROWS, ...more].join('\n')}\n`, [SESSION]))
const swampFacts = {
  now: 1797335400_000,
  titleOf: () => '늪 — 그림을 다시 그린다',
  stagesOf: () => ['계획을 쓴다', '기준을 정한다', '글을 쓴다', '배경을 받는다', '배경을 넣는다', '컷을 받는다'].map((name, i) => stage(name, i < 3 ? 'done' : i === 3 ? 'doing' : 'waiting')),
  signals: [],
}

test('lead T30 끝내지 못하고 끝난 에이전트는 상자로 남는다 — 같은 단계를 다시 맡기면 상자 하나에 몇 번째인지 센다', () => {
  // the third agent is at work: one box (not three), nothing finished, and it knows it is the third try
  expect(swamp().workers.map(one => [one.agent, one.steps, one.status, one.tries])).toEqual([['agent3', '4,6', 'running', 3]])
  expect(swamp().finished).toEqual([])
  const atWork = leadView(swamp(), swampFacts)
  expect(atWork.host).toBe('에이전트 1명에게 단계를 맡김')
  expect(atWork.cards.map(card => [card.time, card.isBusy, card.foot])).toEqual([['3분째', true, '받은 전달 0개 · 멈춘 적 없음']])
  expect(atWork.cards[0]?.rows.map(one => [one.step, one.label])).toEqual([
    [4, '하는 중'],
    [6, '대기'],
  ])

  // it ended too: the box stays, at rest — the steps it left wait, nothing blinks, nothing is a finished (✓) line
  const view = leadView(swamp([SWAMP_END]), swampFacts)
  expect(view.host).toBe('지금 도는 에이전트 없음')
  expect(view.cards.map(card => [card.name, card.time, card.scope, card.isBusy, card.link.text, card.foot])).toEqual([
    ['늪의 에이전트', '끝내지 못함', '맡은 범위: 4,6단계', false, '전달 0개', '3번째 시도 · 다시 맡겨야 함 · 끝 보고 없이 끝남'],
  ])
  expect(view.cards[0]?.rows.map(one => [one.step, one.label])).toEqual([
    [4, '대기'],
    [6, '대기'],
  ])
  expect(view.done).toEqual([])
  expect(leadMoves(view)).toBe(false)
  const { source } = leadSvg(view, 400)
  expect(source).not.toContain('rw am blink')
  expect(source).not.toContain('class="dot beat"')
  expect(source).not.toContain('✓')
  // in English no Korean is left in the box's own words
  const english = leadView(swamp([SWAMP_END]), { ...swampFacts, say: toLang(PACKS.english ?? null) })
  expect([english.host, english.cards[0]?.time, english.cards[0]?.link.text, english.cards[0]?.foot].join(' ')).not.toMatch(/[가-힣]/)

  // the end row may carry what the agent said last: the box says it. Another plan's ended agent keeps its own box
  const said = leadView(swamp([row('end', '1797335307', SESSION, 'agent3', SWAMP, '4,6', '-', '-', '앱 조작이 끊겨 그림을 못 받음')]), swampFacts)
  expect(said.cards[0]?.foot).toBe('3번째 시도 · 다시 맡겨야 함 · 에이전트의 마지막 말: 앱 조작이 끊겨 그림을 못 받음')
  // a foot too long for one line takes a second one, and the box is that much higher
  expect(leadSvg(said, 400).height).toBe(leadSvg(view, 400).height + 15)
  const other = swamp([SWAMP_END, row('launch', '1797335310', SESSION, 'agent4', SIX_PLAN, '4-6', '-', '-', '-'), row('launch', '1797335320', SESSION, 'agent5', SWAMP, '1-3', '-', '-', '-')])
  expect(other.workers.map(one => [one.agent, one.status, one.tries])).toEqual([
    ['agent3', 'ended', 3],
    ['agent4', 'running', undefined],
    ['agent5', 'running', undefined],
  ])
})

// the scope two agents could not finish is given to a dedicated session (the launch row's note is 'session', its
// agent the session's name): the same box in the same place, named as a session — and it counts the tries
const SWAMP_SESSION = row('launch', '1797335400', SESSION, 'swamp-session', SWAMP, '4,6', '-', '-', 'session')

test('lead T40 전용 세션에 맡긴 범위는 같은 모양의 상자로 보이고 이름만 전용 세션이다', () => {
  const state = swamp([SWAMP_END, SWAMP_SESSION])
  expect(state.workers.map(one => [one.agent, one.steps, one.status, one.tries, one.isSession])).toEqual([['swamp-session', '4,6', 'running', 4, true]])
  expect(state.finished).toEqual([])
  const facts = { ...swampFacts, now: 1797335700_000 }
  const view = leadView(state, facts)
  expect(view.host).toBe('전용 세션 1개에 단계를 맡김')
  expect(view.cards.map(card => [card.name, card.time, card.scope, card.isBusy, card.link.text, card.foot])).toEqual([
    ['늪의 전용 세션', '5분째', '맡은 범위: 4,6단계', true, '전달 0개 · 안 멈춤', '받은 전달 0개 · 멈춘 적 없음'],
  ])
  expect(view.cards[0]?.rows.map(one => [one.step, one.label])).toEqual([
    [4, '하는 중'],
    [6, '대기'],
  ])
  // the box is drawn as an agent's box is: the same height for the same rows
  expect(leadSvg(view, 400).height).toBe(leadSvg(leadView(swamp(), swampFacts), 400).height)

  // an agent of another plan beside it: the host line counts each kind apart
  const mixed = leadView(swamp([SWAMP_END, SWAMP_SESSION, row('launch', '1797335410', SESSION, 'agent9', SIX_PLAN, '1-3', '-', '-', 'auto')]), facts)
  expect(mixed.host).toBe('에이전트 1명 · 전용 세션 1개에 단계를 맡김')
  expect(mixed.cards.map(card => card.name)).toEqual(['늪의 전용 세션', '늪의 에이전트'])

  // what the host passed goes to the session by name; a session that ended without finishing keeps its box
  const passed = leadView(swamp([SWAMP_END, SWAMP_SESSION, row('forward', '1797335690', SESSION, 'swamp-session', SWAMP, '4,6', 'add', '-', '배경 한 장 더')]), facts)
  expect(passed.host).toBe('추가 → 늪의 전용 세션에만 넘김')
  const stopped = leadView(swamp([SWAMP_END, SWAMP_SESSION, row('end', '1797335690', SESSION, 'swamp-session', SWAMP, '4,6', '-', '-', '앱 창을 찾지 못함')]), facts)
  expect(stopped.host).toBe('지금 도는 에이전트 없음')
  expect(stopped.cards.map(card => [card.name, card.time, card.foot])).toEqual([['늪의 전용 세션', '끝내지 못함', '4번째 시도 · 다시 맡겨야 함 · 세션의 마지막 말: 앱 창을 찾지 못함']])

  // closed after its end report: a finished scope like any other, no box left
  const closed = swamp([SWAMP_END, SWAMP_SESSION, row('report', '1797335800', SESSION, 'swamp-session', SWAMP, '4,6', '-', '-', '-'), row('close', '1797335810', SESSION, 'swamp-session', SWAMP, '4,6', '-', '-', '-')])
  expect(closed.workers).toEqual([])
  expect(closed.finished.map(one => [one.agent, one.steps])).toEqual([['swamp-session', '4,6']])

  // a row core writes when it refuses an agent's screen control (block) says nothing to the picture
  expect(swamp([row('block', '1797335200', SESSION, 'agent3', SWAMP, '4,6', 'screen', '-', 'mcp__screen__click')])).toEqual(swamp())

  // in English no Korean is left in the session box's own words
  const english = leadView(swamp([SWAMP_END, SWAMP_SESSION]), { ...facts, say: toLang(PACKS.english ?? null) })
  expect([english.host, english.cards[0]?.name.replace('늪', ''), english.cards[0]?.time, english.cards[0]?.foot].join(' ')).not.toMatch(/[가-힣]/)
})

// ── T31: a worker's flow ────────────────────────────────────────────────────────

const flowOf = (forwards: LeadWorker['forwards']) => leadFlow(worker(forwards), stagesAtTwo(SIX_STEPS), SIGNALS).map(one => [one.tag ?? one.step, one.state])
const DELETE = { kind: 'delete' as const, at: 1797314025000, note: 'b.txt 는 필요 없어. 지워 줘.' }
const ADD = { kind: 'add' as const, at: 1797313931000, note: 'notes 에 d.txt 도 만들어 줘. 내용은 extra 한 줄.' }

test('lead T31 열린 삭제는 하는 중이고 하던 단계는 잠시 내려놓음 — 끝 줄이 생기면 삭제는 끝, 단계는 다시 하는 중', () => {
  expect(flowOf([])).toEqual([
    [1, 'done'],
    [2, 'doing'],
    [3, 'waiting'],
  ])
  expect(flowOf([{ ...DELETE, doneAt: null }])).toEqual([
    [1, 'done'],
    ['delete', 'doing'],
    [2, 'held'],
    [3, 'waiting'],
  ])
  // over: the line stays where it was, with its tag
  expect(flowOf([{ ...DELETE, doneAt: 1797314060000 }])).toEqual([
    [1, 'done'],
    ['delete', 'done'],
    [2, 'doing'],
    [3, 'waiting'],
  ])
})

test('lead T31 추가는 하던 단계 뒤에 대기로 끼이고, 줄의 글은 단계 이름과 사람의 말뿐이다', () => {
  expect(flowOf([{ ...ADD, doneAt: null }])).toEqual([
    [1, 'done'],
    [2, 'doing'],
    ['add', 'waiting'],
    [3, 'waiting'],
  ])
  const rows = leadFlow(worker([{ ...ADD, doneAt: null }, { ...DELETE, doneAt: null }]), stagesAtTwo(SIX_STEPS), SIGNALS)
  // (a step's name is said as plain words: the code marks of its plan line are taken off)
  expect(rows.map(one => one.name)).toEqual(['notes/a.txt 에 hi 한 줄을 쓴다', DELETE.note, 'notes/b.txt 에 world 한 줄을 쓴다', ADD.note, 'notes/c.txt 에 draft 한 줄을 쓴다'])
  expect(leadStepName({ name: '`a` 를 만든다 — `fa`', state: 'waiting', refs: [] })).toBe('a 를 만든다')
  expect(leadStepName(undefined)).toBe('')
  // a step over with no signal counts as over before anything came; with no step left the passed work stands last
  const allDone = SIX_STEPS.slice(0, 3).map(name => stage(name, 'done'))
  expect(leadFlow(worker([{ ...ADD, doneAt: null }]), allDone, []).map(one => [one.tag ?? one.step, one.state])).toEqual([
    [1, 'done'],
    [2, 'done'],
    [3, 'done'],
    ['add', 'doing'],
  ])
})

// ── T32: the picture's text ─────────────────────────────────────────────────────

// the delete is open (its row came 35 s ago), nothing was passed to the other worker
const midView = (say?: (text: string) => string) => {
  const finish = (kind: string) => row('finish', '1797314030', SESSION, SIX, SIX_PLAN, '1-3', kind, '-', '-')

  return leadView(stateOf(7, [finish('add'), finish('change')]), facts(1797314060, say))
}

test('lead T32 보라 길과 움직이는 점은 열린 전달에만, 깜빡임은 하는 중인 줄에만, 끝난 줄은 초록', () => {
  const view = midView()
  expect(view.said).toEqual({ head: '사람이 방금 보낸 말', text: 'b.txt 는 필요 없어. 지워 줘.' })
  expect(view.host).toBe('삭제 → 여섯 줄의 에이전트에게만 넘김')
  expect(view.cards.map(card => [card.name, card.time, card.scope, card.link.tone, card.link.text, card.foot])).toEqual([
    ['여섯 줄의 에이전트', '3분째', '맡은 범위: 1–3단계', 'open', '삭제 전달 · 방금', ''],
    ['색 카드의 에이전트', '3분째', '맡은 범위: 1–3단계', 'none', '전달 0개 · 안 멈춤', '받은 전달 0개 · 멈춘 적 없음'],
  ])
  expect(view.cards[0]?.rows.map(one => [one.tagText || one.step, one.label])).toEqual([
    [1, '끝'],
    ['변경', '끝'],
    ['삭제', '하는 중'],
    [2, '잠시 내려놓음'],
    ['추가', '끝'],
    [3, '대기'],
  ])
  expect(leadMoves(view)).toBe(true)

  const { source, width, height } = leadSvg(view, 400)
  expect(width).toBe(400)
  expect(height).toBeGreaterThan(300)
  // one purple way with one moving dot (the worker the delete went to), one grey dashed way (the other)
  expect(count(source, 'class="way open"')).toBe(1)
  expect(count(source, 'class="go go0"')).toBe(1)
  expect(count(source, 'class="way none"')).toBe(1)
  expect(source).toContain('@keyframes go0')
  expect(source).not.toContain('@keyframes go1')
  // the lines in hand blink amber (the delete, and the other worker's step 2); the lines over are green
  expect(count(source, 'class="rw am blink"')).toBe(2)
  expect(count(source, 'class="rw gn"')).toBe(4)
  // a purple tag on every passed line, over or not; both workers at work have the blinking dot
  expect(count(source, 'width="38" height="18" rx="9"')).toBe(3)
  expect(count(source, 'class="dot beat"')).toBe(2)
  expect(count(source, 'class="lg ')).toBe(4)
  for (const colour of Object.values(LEAD_COLOR)) expect(source).toContain(colour)
  // what a tool line would say is nowhere
  for (const word of ['Bash', 'rm notes', 'Write:', 'Edit:', '<script', '<a ', '<image']) expect(source).not.toContain(word)
  // the same view, the same text
  expect(leadSvg(midView(), 400).source).toBe(source)
})

test('lead T32 열린 전달이 없으면 움직이는 점이 없고, 끝난 에이전트는 상자 없이 끝난 일 줄로만 남는다', () => {
  const still = leadView(stateOf(2), facts(1797313880))
  expect(still.said).toBe(null)
  expect(still.host).toBe('에이전트 2명에게 단계를 맡김')
  expect(still.cards.map(card => card.time)).toEqual(['방금 시작', '방금 시작'])
  const calm = leadSvg(still, 400).source
  expect(calm).not.toContain('class="go ')
  expect(calm).not.toContain('class="way open"')
  expect(count(calm, 'class="way none"')).toBe(2)

  // the colour-cards worker is closed: one box left, its scope under what is over
  const oneLeft = leadView(stateOf(10), facts(1797314080))
  expect(oneLeft.cards.map(card => card.name)).toEqual(['여섯 줄의 에이전트'])
  expect(oneLeft.done).toEqual([{ head: '✓ 색 카드 1–3단계 · 3분 16초 걸림', text: 'cards/red.txt 에 red 한 줄을 쓴다 외 2단계' }])
  expect(leadSvg(oneLeft, 400).source).toContain('끝난 일 (맡긴 범위 단위)')

  // all closed: no worker box, no way, no legend — only what is over, newest first
  const over = leadView(stateOf(), facts(1797314200))
  expect(over.cards).toEqual([])
  expect(over.done.map(one => one.head)).toEqual(['✓ 여섯 줄 1–3단계 · 4분 30초 걸림', '✓ 색 카드 1–3단계 · 3분 16초 걸림'])
  expect(leadMoves(over)).toBe(false)
  const last = leadSvg(over, 400).source
  expect(last).not.toContain('class="bx"')
  expect(last).not.toContain('class="way')
  expect(last).not.toContain('class="lg ')
  expect(count(last, 'class="gn"')).toBe(2)
})

test('lead T32 에이전트도 끝난 일도 없으면 빈 값이고, 끝난 일은 가장 새 것부터 정해진 수만 보인다', () => {
  expect(leadSvg(leadView({ workers: [], finished: [] }, facts(0)), 400)).toEqual({ source: '', width: 0, height: 0 })
  const many = { workers: [], finished: Array.from({ length: LEAD_DONE_MAX + 2 }, (_, i) => ({ agent: `a${i}`, plan: SIX_PLAN, steps: `${i + 1}`, startedAt: 0, endedAt: 60_000 })) }
  const view = leadView(many, facts(100))
  expect(view.done).toHaveLength(LEAD_DONE_MAX)
  expect(view.done[0]?.head).toBe(`✓ 여섯 줄 ${LEAD_DONE_MAX + 2}단계 · 1분 0초 걸림`)
  expect(view.doneMore).toBe('외 2개')
  // the picture is never wider than it reads well, and never narrower than its lines need
  expect(leadSvg(midView(), 2000).width).toBe(560)
  expect(leadSvg(midView(), 100).width).toBe(260)
})

test('lead T32 영어 · 일본어를 고르면 그림의 틀 글에 한글이 남지 않는다', () => {
  for (const lang of ['english', 'japanese']) {
    const view = midView(toLang(PACKS[lang] ?? null))
    const fixed = [view.said?.head ?? '', view.hostTitle, view.doneTitle, ...view.legend, ...view.cards.flatMap(card => [card.time, card.scope, card.link.text, card.foot, ...card.rows.flatMap(one => [one.label, one.tagText])])]
    expect(fixed.filter(text => /[가-힣]/.test(text))).toEqual([])
  }
  // the plan's own name stays as it was written
  expect(midView(toLang(PACKS.english ?? null)).cards[0]?.name).toBe('Agent of 여섯 줄')
})

test('lead T32 긴 줄의 글은 두 줄로 놓이고(더 길면 둘째 줄 끝이 …), 그만큼 줄과 상자가 높아진다', () => {
  // it fits: one line, as written
  expect(leadLines('짧은 글', 200)).toEqual(['짧은 글'])
  expect(leadLines('', 200)).toEqual([''])
  // too long for one line: cut between words into two; longer still, the second line ends with …
  const two = leadLines('창의 시험에 실제 엔진 실행의 지휘 기록 13줄과 시험 계획의 글을 넣어 돌리고, 그 그림을 승인된 시안과 나란히 놓는다', 180)
  expect(two.length).toBe(2)
  expect(two[0]).toBe('창의 시험에 실제 엔진')
  expect(two[1]?.endsWith('…')).toBe(true)
  expect(leadLines('창의 시험에 실제 엔진 실행의 지휘 기록', 180)).toEqual(['창의 시험에 실제 엔진', '실행의 지휘 기록'])

  // a narrow picture: the same rows, some of them on two lines, so the picture is higher
  const view = midView()
  const wide = leadSvg(view, 400)
  const narrow = leadSvg(view, 260)
  expect(count(narrow.source, 'height="41" rx="4"')).toBeGreaterThan(count(wide.source, 'height="41" rx="4"'))
  expect(narrow.height).toBeGreaterThan(wide.height)
  // every row keeps its one coloured band
  expect(count(narrow.source, 'class="rw')).toBe(count(wide.source, 'class="rw'))
})
