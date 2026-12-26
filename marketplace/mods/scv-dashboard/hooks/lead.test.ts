import { expect, test } from 'claude-code/testing'

import { LEAD_COLOR, LEAD_DONE_KEEP_MS, SVG_MAX_PX, WHEEL_SOURCE_LIMIT, inkPick, leadAllLine, leadAllPressed, leadArchived, leadAtWork, leadBehind, leadBoxPressed, leadCuts, leadDoneByPlan, leadFlow, leadFoldLabel, leadFoldRows, leadFoldSpots, leadIsOpen, leadKept, leadLedgerEnd, leadLines, leadMoves, leadPieces, leadPlace, leadPlanOver, leadRealRows, leadRows, leadLoose, leadSaid, leadSeenKept, leadSessions, leadSettle, leadStepName, leadStepNumbers, leadSvg, leadTemp, leadTempNow, leadTrue, leadUnknown, leadView, leadWorkers, nowBarOf, parseLeadSeen, parsePlan, svgPx, wheelRoomOf } from './model'
import type { LeadSeen, LeadWorker } from './model'
import { PACKS, toLang } from './lang'
import { WORDS } from './words'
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
    ['에이전트 · 늪', '끝내지 못함', '맡은 범위: 4,6단계', false, '전달 0개', '3번째 시도 · 다시 맡겨야 함 · 끝 보고 없이 끝남'],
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
    ['전용 세션 · 늪', '5분째', '맡은 범위: 4,6단계', true, '전달 0개 · 안 멈춤', '받은 전달 0개 · 멈춘 적 없음'],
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
  expect(mixed.cards.map(card => card.name)).toEqual(['전용 세션 · 늪', '에이전트 · 늪'])

  // what the host passed goes to the session by name; a session that ended without finishing keeps its box
  const passed = leadView(swamp([SWAMP_END, SWAMP_SESSION, row('forward', '1797335690', SESSION, 'swamp-session', SWAMP, '4,6', 'add', '-', '배경 한 장 더')]), facts)
  expect(passed.host).toBe('추가 → 전용 세션에만 넘김 · 늪')
  const stopped = leadView(swamp([SWAMP_END, SWAMP_SESSION, row('end', '1797335690', SESSION, 'swamp-session', SWAMP, '4,6', '-', '-', '앱 창을 찾지 못함')]), facts)
  expect(stopped.host).toBe('지금 도는 에이전트 없음')
  expect(stopped.cards.map(card => [card.name, card.time, card.foot])).toEqual([['전용 세션 · 늪', '끝내지 못함', '4번째 시도 · 다시 맡겨야 함 · 세션의 마지막 말: 앱 창을 찾지 못함']])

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

test('lead T47 맡은 단계와 전달한 일이 모두 끝난 전용 세션은 닫음 줄이 없어도 끝난 일로 내려간다', () => {
  // the ledger as it stood: a session launched for steps 4 and 6, one thing passed and done — and no end, no close
  const rows = [SWAMP_END, SWAMP_SESSION, row('forward', '1797335690', SESSION, 'swamp-session', SWAMP, '4,6', 'add', '-', '배경 한 장 더'), row('finish', '1797336000', SESSION, 'swamp-session', SWAMP, '4,6', 'add', '-', '-')]
  const state = swamp(rows)
  expect(state.workers.map(one => [one.agent, one.status])).toEqual([['swamp-session', 'running']])
  const names = ['계획을 쓴다', '기준을 정한다', '글을 쓴다', '배경을 받는다', '배경을 넣는다', '컷을 받는다']
  const stagesOf = (states: Record<number, Stage['state']>) => () => names.map((name, i) => stage(name, states[i + 1] ?? (i < 3 ? 'done' : 'waiting')))
  const signals = [signal(SWAMP, 4, 'done', 1797335900), signal(SWAMP, 6, 'done', 1797336300)]

  // step 6 still at work: the box stays as it is
  const atWork = { stagesOf: stagesOf({ 4: 'done', 6: 'doing' }), signals: signals.slice(0, 1) }
  expect(leadSettle(state, atWork)).toBe(state)

  // both steps over: no box, one finished scope that ended when the last step ended
  const over = { stagesOf: stagesOf({ 4: 'done', 6: 'done' }), signals }
  const settled = leadSettle(state, over)
  expect(settled.workers).toEqual([])
  expect(settled.finished.map(one => [one.agent, one.steps, one.startedAt, one.endedAt])).toEqual([['swamp-session', '4,6', 1797335400_000, 1797336300_000]])
  const view = leadView(settled, { ...swampFacts, ...over, now: 1797336400_000 })
  expect(view.cards).toEqual([])
  expect(view.done.map(one => one.head)).toEqual(['✓ 늪 4,6단계 · 15분 0초 걸림'])
  expect(leadMoves(view)).toBe(false)
  // settling twice changes nothing more
  expect(leadSettle(settled, over)).toBe(settled)

  // a step that waits for a person's look is not done: the box stays and says so
  const looked = { stagesOf: stagesOf({ 4: 'done', 6: 'review' }), signals }
  expect(leadSettle(state, looked).workers.map(one => one.agent)).toEqual(['swamp-session'])
  expect(leadView({ ...state, workers: state.workers.map(one => ({ ...one, status: 'resting' as const })) }, { ...swampFacts, ...looked, now: 1797336400_000 }).cards.map(card => card.time)).toEqual(['확인 기다림'])

  // something passed and still open keeps the box; so does a step the pane does not have
  const open = swamp([...rows, row('forward', '1797336350', SESSION, 'swamp-session', SWAMP, '4,6', 'change', '-', '색을 바꿔 줘')])
  expect(leadSettle(open, over).workers.map(one => one.agent)).toEqual(['swamp-session'])
  expect(leadSettle(state, { stagesOf: () => [], signals }).workers.map(one => one.agent)).toEqual(['swamp-session'])

  // an agent that runs behind this session is never settled here: its end row is written by a hook
  const agent = swamp()
  expect(leadSettle(agent, { stagesOf: stagesOf({ 4: 'done', 6: 'done' }), signals })).toBe(agent)

  // no signal says when: the scope is finished and its line says no time; the last passed work's end is its end
  const quiet = leadSettle(swamp([SWAMP_END, SWAMP_SESSION]), { stagesOf: stagesOf({ 4: 'done', 6: 'done' }), signals: [] })
  expect(leadView(quiet, { ...swampFacts, now: 1797336400_000 }).done.map(one => one.head)).toEqual(['✓ 늪 4,6단계'])
  expect(leadSettle(state, { stagesOf: stagesOf({ 4: 'done', 6: 'done' }), signals: [] }).finished.map(one => one.endedAt)).toEqual([1797336000_000])

  // it stands among the finished scopes in the order they ended
  const withClosed = swamp([...rows, row('launch', '1797336100', SESSION, 'agent9', SIX_PLAN, '1-3', '-', '-', 'auto'), row('close', '1797336200', SESSION, 'agent9', SIX_PLAN, '1-3', '-', '-', '-')])
  expect(leadSettle(withClosed, over).finished.map(one => one.agent)).toEqual(['agent9', 'swamp-session'])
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
  expect(view.host).toBe('삭제 → 에이전트에게만 넘김 · 여섯 줄')
  expect(view.cards.map(card => [card.name, card.time, card.scope, card.link.tone, card.link.text, card.foot])).toEqual([
    ['에이전트 · 여섯 줄', '3분째', '맡은 범위: 1–3단계', 'open', '삭제 전달 · 방금', ''],
    ['에이전트 · 색 카드', '3분째', '맡은 범위: 1–3단계', 'none', '전달 0개 · 안 멈춤', '받은 전달 0개 · 멈춘 적 없음'],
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
  expect(oneLeft.cards.map(card => card.name)).toEqual(['에이전트 · 여섯 줄'])
  expect(oneLeft.done).toEqual([{ head: '✓ 색 카드 1–3단계 · 3분 16초 걸림', text: 'cards/red.txt 에 red 한 줄을 쓴다 외 2단계' }])
  expect(leadSvg(oneLeft, 400).source).toContain('아직 안 끝난 계획의 끝난 일')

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

test('lead T32 에이전트도 끝난 일도 없으면 빈 값이고, 끝난 일은 계획마다 한 칸이다 — 남은 수를 세는 줄이 없다', () => {
  expect(leadSvg(leadView({ workers: [], finished: [] }, facts(0)), 400)).toEqual({ source: '', width: 0, height: 0 })
  const scope = (agent: string, plan: string, steps: string) => ({ agent, plan, steps, startedAt: 0, endedAt: 60_000 })
  const many = { workers: [], finished: [scope('b', COLOR_PLAN, '2'), ...[1, 2, 3, 4, 5, 6, 7].map(n => scope(`a${n}`, SIX_PLAN, `${n}`))] }
  const view = leadView(many, facts(100))
  expect(view.done.map(one => one.head)).toEqual(['✓ 여섯 줄 · 맡긴 일 7개 끝', '✓ 색 카드 2단계 · 1분 0초 걸림'])
  // under the count: what the newest one was
  expect(view.done[0]?.text).toBe(leadView({ workers: [], finished: [scope('a7', SIX_PLAN, '7')] }, facts(100)).done[0]?.text)
  expect(leadSvg(view, 400).source).not.toMatch(/>외 \d/)
  // the plan with the newest one stands first; work with no plan is never put together
  const mixed = [scope('a', SIX_PLAN, '1'), scope('x', '', '-'), scope('b', COLOR_PLAN, '1'), scope('y', '', '-'), scope('c', SIX_PLAN, '2')]
  expect(leadDoneByPlan(mixed).map(one => [one.last.agent, one.count])).toEqual([['c', 2], ['y', 1], ['b', 1], ['x', 1]])
  expect(leadDoneByPlan([])).toEqual([])
  // the picture is never wider than it reads well, and never narrower than its lines need: two boxes side by side
  // take up to 760, one box a line up to 560
  expect(leadSvg(midView(), 2000).width).toBe(760)
  expect(leadSvg(leadView(stateOf(1, []), facts(1797313900)), 2000).width).toBe(560)
  expect(leadSvg(midView(), 100).width).toBe(260)
})

// The approved mock's arrangement: what the person said and the host in the middle, the boxes side by side in a
// wide picture (two a line, more agents make more lines) and one a line in a narrow one, the ways as curves.
test('lead T41 넓은 그림은 상자를 한 줄에 둘씩 나란히, 좁은 그림은 한 줄에 하나씩 놓는다 — 가운데 호스트와 굽은 길', () => {
  // two agents at work (a delete open to the first), and one scope over
  const view = leadView(stateOf(10, [row('launch', '1797314080', SESSION, 'color2', COLOR_PLAN, '4-6', '-', '-', 'auto')]), facts(1797314100))
  expect(view.cards).toHaveLength(2)
  expect(view.done).toHaveLength(1)
  expect(view.cards[0]?.link.tone).toBe('open')
  const wide = leadPlace(view, 680)
  expect([wide.width, wide.columns]).toEqual([680, 2])
  const [left, right] = wide.cards
  if (!left || !right || !wide.host || !wide.said || !wide.done || !wide.legend) throw new Error('자리가 비었다')
  // the two boxes: the same width, their tops level, the room for the ways between them
  expect(left.y).toBe(right.y)
  expect(left.w).toBe(right.w)
  expect(left.x).toBe(0)
  expect(right.x + right.w).toBe(680)
  expect(right.x - (left.x + left.w)).toBe(28)
  // what the person said and the host stand in the middle, above the boxes
  // (a box of an odd width stands half a pixel off the middle)
  expect(Math.abs(wide.said.x + wide.said.w / 2 - 340)).toBeLessThanOrEqual(0.5)
  expect(Math.abs(wide.host.x + wide.host.w / 2 - 340)).toBeLessThanOrEqual(0.5)
  expect(wide.host.y).toBeGreaterThan(wide.said.y + wide.said.h)
  expect(left.y).toBeGreaterThan(wide.host.y + wide.host.h)
  // each way: a curve from the host's lower edge to the top of its box, in the middle of the box
  ;[left, right].forEach(spot => {
    expect(spot.way.d.startsWith(`M`)).toBe(true)
    expect(spot.way.d).toContain('C')
    expect(spot.way.d.endsWith(`${spot.x + Math.round(spot.w / 2)} ${spot.y - 7}`)).toBe(true)
    expect(spot.way.points[0]?.[1]).toBe((wide.host?.y ?? 0) + (wide.host?.h ?? 0))
    expect(spot.way.points[spot.way.points.length - 1]).toEqual([spot.x + Math.round(spot.w / 2), spot.y - 7])
  })
  // what is over stands under the box that ends first (the same height: the right one), as wide as a box
  const lower = left.y + left.h <= right.y + right.h ? left : right
  const first = left.y + left.h < right.y + right.h ? left : right
  expect([wide.done.x, wide.done.w]).toEqual([first.x, first.w])
  expect(wide.done.y).toBeGreaterThan(lower.y + lower.h)
  // the four colours stand on one line, under everything
  expect(wide.legend.perLine).toBe(4)
  expect(wide.legend.y).toBeGreaterThanOrEqual(Math.max(left.y + left.h, right.y + right.h, wide.done.y + wide.done.h))
  expect(wide.height).toBe(wide.legend.y + 24)

  // the picture is drawn from those places, with the same parts as the narrow one
  const drawn = leadSvg(view, 680)
  expect([drawn.width, drawn.height]).toEqual([wide.width, wide.height])
  const narrowDrawn = leadSvg(view, 400)
  ;['class="way open"', 'class="way none"', 'class="go go0"', 'class="bx"', 'class="rw', 'class="lg ', 'class="dot beat"', 'class="pill"'].forEach(part => {
    expect(count(drawn.source, part)).toBe(count(narrowDrawn.source, part))
  })
  expect(drawn.source).toContain(`d="${left.way.d}"`)
  expect(drawn.source).toContain(`d="${right.way.d}"`)
  expect(drawn.source).toContain('text-anchor="middle"')
  expect(drawn.source).toContain('@keyframes go0{0%{transform:translate(')
  expect(drawn.source).toContain('100%{transform:translate(')
  // boxes side by side are not as high as the same boxes one under another
  expect(drawn.height).toBeLessThan(narrowDrawn.height)

  // narrower than the wide picture needs: one box a line, each way to its lane at the left edge
  const narrow = leadPlace(view, 400)
  expect([narrow.width, narrow.columns]).toEqual([400, 1])
  const [upper, under] = narrow.cards
  if (!upper || !under || !narrow.host || !narrow.done || !narrow.legend) throw new Error('자리가 비었다')
  expect(upper.x).toBe(under.x)
  expect(upper.x + upper.w).toBe(400)
  expect(under.y).toBeGreaterThan(upper.y + upper.h)
  expect(Math.abs(narrow.host.x + narrow.host.w / 2 - 200)).toBeLessThanOrEqual(0.5)
  expect(upper.way.d).toContain('C')
  expect(narrow.done.y).toBeGreaterThan(under.y + under.h)
  expect([narrow.done.x, narrow.done.w]).toEqual([0, 400])
  expect(narrow.legend.perLine).toBe(2)
  // one agent stays one box a line however wide the room is
  expect(leadPlace(leadView(stateOf(1, []), facts(1797313900)), 2000).columns).toBe(1)
  // the same view and width give the same places
  expect(leadPlace(view, 680)).toEqual(wide)
  expect(leadPlace(leadView({ workers: [], finished: [] }, facts(0)), 680)).toEqual({ width: 0, height: 0, columns: 1, behind: null, said: null, host: null, cards: [], done: null, legend: null })
})

test('lead T41 에이전트가 늘면 줄이 아래로 늘고, 아래 줄로 가는 길은 상자 사이를 지나며 서로 엇갈리지 않는다', () => {
  const launch = (agent: string, plan: string, steps: string, at: number) => row('launch', String(at), SESSION, agent, plan, steps, '-', '-', 'auto')
  const rows = [launch('w1', SIX_PLAN, '1-3', 1797313600), launch('w2', COLOR_PLAN, '4-6', 1797313610), launch('w3', SIX_PLAN, '4-6', 1797313620), launch('w4', COLOR_PLAN, '1-3', 1797313630), launch('w5', SIX_PLAN, '2', 1797313640)]
  const viewOf = (n: number) => leadView(leadWorkers(leadRows(`${rows.slice(0, n).join('\n')}\n`, [SESSION])), facts(1797313700))
  const three = leadPlace(viewOf(3), 680)
  expect(three.columns).toBe(2)
  const [a, b, c] = three.cards
  if (!a || !b || !c || !three.host) throw new Error('자리가 비었다')
  expect(a.y).toBe(b.y)
  // the third box: the next line, at the left, under both boxes of the first line
  expect(c.x).toBe(a.x)
  expect(c.y).toBeGreaterThan(Math.max(a.y + a.h, b.y + b.h))
  // its way runs down the room between the boxes before it bends to the box
  const gapLeft = a.x + a.w
  const gapRight = b.x
  const down = c.way.points[1]
  expect(down?.[0]).toBeGreaterThan(gapLeft)
  expect(down?.[0]).toBeLessThan(gapRight)
  expect(down?.[1]).toBeGreaterThan(Math.max(a.y + a.h, b.y + b.h))
  expect(c.way.d).toContain('V')

  const five = leadPlace(viewOf(5), 680)
  expect(five.cards.map(one => one.x)).toEqual([a.x, b.x, a.x, b.x, a.x])
  const tops = five.cards.map(one => one.y)
  expect(tops[0]).toBe(tops[1])
  expect(tops[2]).toBe(tops[3])
  expect(tops[2]).toBeGreaterThan(tops[0] ?? 0)
  expect(tops[4]).toBeGreaterThan(tops[2] ?? 0)
  // the ways down the room between the boxes: the later the line, the nearer the middle — and each side keeps its side
  const laneOf = (i: number) => five.cards[i]?.way.points[1]?.[0] ?? 0
  expect(laneOf(2)).toBeLessThan(laneOf(4))
  expect(laneOf(4)).toBeLessThan(340)
  expect(laneOf(3)).toBeGreaterThan(340)
  // no box stands on another
  five.cards.forEach((one, i) =>
    five.cards.slice(i + 1).forEach(other => {
      const apart = one.x + one.w <= other.x || other.x + other.w <= one.x || one.y + one.h <= other.y || other.y + other.h <= one.y
      expect(apart).toBe(true)
    }),
  )
  // narrow: five boxes, one a line
  const narrow = leadPlace(viewOf(5), 400)
  expect(narrow.columns).toBe(1)
  narrow.cards.slice(1).forEach((one, i) => expect(one.y).toBeGreaterThan((narrow.cards[i]?.y ?? 0) + (narrow.cards[i]?.h ?? 0)))
})

test('lead T50 끝난 일은 그 계획이 완료되거나 끝난 지 하루가 지나면 그림에서 내려간다 — 도는 상자는 그대로', () => {
  const HOUR = 60 * 60 * 1000
  const now = 100 * HOUR
  const over = (agent: string, hoursAgo: number, plan = SIX_PLAN, plans?: string[]) => ({ agent, plan, steps: '1', startedAt: now - hoursAgo * HOUR - 60_000, endedAt: now - hoursAgo * HOUR, ...(plans ? { plans } : {}) })
  const names = (finished: ReturnType<typeof over>[], gone: string[] = []) => leadKept({ workers: [], finished }, { now, isOver: plan => gone.includes(plan) }).finished.map(one => one.agent)

  // a day
  expect(names([over('a25', 25), over('a24', 24), over('a23', 23), over('a0', 0)])).toEqual(['a23', 'a0'])
  // the plan is over; across several plans, one still open keeps it
  expect(names([over('six', 1), over('cards', 1, COLOR_PLAN)], [SIX_PLAN])).toEqual(['cards'])
  expect(names([over('both', 1, SIX_PLAN, [COLOR_PLAN])], [SIX_PLAN])).toEqual(['both'])
  expect(names([over('both', 1, SIX_PLAN, [COLOR_PLAN])], [SIX_PLAN, COLOR_PLAN])).toEqual([])
  // work outside a plan: time alone
  expect(names([over('none', 1, ''), over('old', 30, '')], [SIX_PLAN])).toEqual(['none'])
  // nothing is known of the plans: time alone
  expect(names([over('six', 1), over('old', 30)])).toEqual(['six'])
  // an open box is never let go, whatever its age and its plan
  const open = { workers: [{ ...worker([]), startedAt: 0, status: 'ended' as const }, { ...worker([]), agent: 'b', startedAt: 0 }], finished: [] }
  expect(leadKept(open, { now, isOver: () => true })).toBe(open)

  // a plan is over: archived, said to be done, or every step done — not while a step waits for a person's look
  const planOf = (status: string, steps: string[], isArchived = false) =>
    parsePlan({ slug: SIX_PLAN, planText: `---\ntitle: 여섯 줄\nstatus: ${status}\n---\n\n## Suggested path\n\n${steps.map((one, i) => `${i + 1}. ${one}`).join('\n')}\n`, testsText: '', isArchived })
  const bothDone = planOf('testing', ['[x] 하나', '[x] 둘'])
  expect([planOf('in_progress', ['[x] 하나', '둘'], true), planOf('done', ['하나']), bothDone].map(leadPlanOver)).toEqual([true, true, true])
  expect([planOf('testing', ['[x] 하나', '둘']), planOf('in_progress', []), undefined].map(leadPlanOver)).toEqual([false, false, false])
  expect(leadPlanOver({ ...bothDone, steps: bothDone.steps.map((one, i) => (i === 1 ? { ...one, mark: 'review' as const } : one)) })).toBe(false)

  // which of the ledger's plans are archived: as the rows write them, a short name too
  const text = [row('launch', '1', SESSION, 'a', SIX_PLAN, '1', '-', '-', '-'), row('launch', '2', SESSION, 'b', 'color-cards', '1', '-', '-', '-'), row('launch', '3', SESSION, 'c', '-', '-', '-', '-', '-'), row('close', '4', SESSION, 'a', SIX_PLAN, '1', '-', '-', '-')].join('\n')
  expect(leadArchived(text, [SIX_PLAN, COLOR_PLAN])).toEqual([SIX_PLAN, 'color-cards'])
  expect(leadArchived(text, ['20261215-tester-other'])).toEqual([])
  expect(leadArchived('', [SIX_PLAN])).toEqual([])
})

test('lead T53 끝내지 못하고 끝난 에이전트에게 남은 전달은 하는 중이 아니라 대기다', () => {
  const passed = [row('forward', '1797313931', SESSION, SIX, SIX_PLAN, '1-3', 'change', '-', '이름을 바꿔 줘.')]
  const tagged = (more: string[]) => leadView(stateOf(1, [...passed, ...more]), facts(1797314200)).cards[0]?.rows.filter(one => one.tag !== null).map(one => one.state)
  expect(tagged([])).toEqual(['doing'])
  expect(tagged([row('end', '1797314100', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', 'auto')])).toEqual(['waiting'])
})

test('lead T83 자동 계획 · 안 맞음 · 확인 못 함이 상자 줄에 나온다', () => {
  const AUTO = '20261222-auto-a8c9'
  const titles = { ...TITLES, [AUTO]: '로그인 화면 고치기' } as Record<string, string>
  const look = { ...facts(1797314060), titleOf: (plan: string) => titles[plan] ?? plan }
  const tail = (more: string[]) => leadView(stateOf(2, more), look).cards[0]?.rows.slice(-2).map(one => [one.name, one.state])
  const made = row('made', '1797314000', SESSION, SIX, AUTO, '-', '-', '-', '-')
  expect(leadView(stateOf(2, [made]), look).cards[0]?.rows.slice(-1).map(one => one.name)).toEqual(['자동 계획 만듦 · 로그인 화면 고치기'])
  expect(tail([row('unmatched', '1797314010', SESSION, SIX, SIX_PLAN, '2', '-', '-', '되돌림 2번에도 안 맞음')])?.slice(-1)).toEqual([['안 맞음 · 계획 기록과 코드가 다름', 'waiting']])
  expect(tail([row('unmatched', '1797314010', SESSION, SIX, SIX_PLAN, '-', 'unknown', '-', '바뀐 파일을 알 수 없음')])?.slice(-1)).toEqual([['확인 못 함 · 코드와 견주지 못함', 'waiting']])
  // the two warning rows stand out: red for a mismatch, light red for a check that could not compare; the legend names them
  // only while one is shown
  const warnOf = (more: string[]) => leadView(stateOf(2, more), look).cards[0]?.rows.slice(-1).map(one => one.warn)
  expect(warnOf([row('unmatched', '1797314010', SESSION, SIX, SIX_PLAN, '2', '-', '-', 'x')])).toEqual(['bad'])
  expect(warnOf([row('unmatched', '1797314010', SESSION, SIX, SIX_PLAN, '-', 'unknown', '-', 'x')])).toEqual(['ask'])
  expect(warnOf([made])).toEqual([undefined])
  const mismatch = leadView(stateOf(2, [row('unmatched', '1797314010', SESSION, SIX, SIX_PLAN, '2', '-', '-', 'x')]), look)
  expect(mismatch.legend).toHaveLength(6)
  expect(leadView(stateOf(2, [made]), look).legend).toHaveLength(4)
  const source = leadSvg(mismatch, 400).source
  expect(source).toContain('class="rw bad"')
  expect(source).toContain('class="lg ask"')
  // the table carries all texts into English and Japanese
  for (const key of ['자동 계획 만듦 · {0}', '확인 못 함 · 코드와 견주지 못함', '안 맞음 · 계획 기록과 코드가 다름', '안 맞음 (코드와 다름)', '확인 못 함']) expect(Object.keys(WORDS)).toContain(key)
})

test('lead T103 맞춰지면 안 맞음 · 확인 못 함이 내려가고, 맞춰지지 않았으면 남는다', () => {
  const warnsOf = (more: string[]) => leadView(stateOf(2, more), facts(1797314060)).cards[0]?.rows.map(one => one.warn).filter(one => one !== undefined)
  const red = row('unmatched', '1797314010', SESSION, SIX, SIX_PLAN, '2', '-', '-', 'x')
  const yellow = row('unmatched', '1797314015', SESSION, SIX, SIX_PLAN, '-', 'unknown', '-', 'x')
  const matched = row('matched', '1797314030', SESSION, SIX, SIX_PLAN, '-', '-', '-', '기록과 코드가 맞춰짐')
  const woken = row('resume', '1797314020', SESSION, SIX, '-', '-', 'resumed', '-', '기록을 고쳐 줘')
  const end = row('end', '1797314031', SESSION, SIX, SIX_PLAN, '-', 'auto', '-', '고쳤습니다')
  expect(warnsOf([red, matched])).toEqual([])
  expect(warnsOf([yellow, matched])).toEqual([])
  expect(warnsOf([red, woken, matched, end])).toEqual([])
  // woken and ended again with no matched row: still a mismatch — and a check that could not compare does not soften it
  expect(warnsOf([red, woken, end])).toEqual(['bad'])
  expect(warnsOf([red, yellow])).toEqual(['bad'])
  // a new mismatch after it was mended is said again
  expect(warnsOf([red, matched, row('unmatched', '1797314040', SESSION, SIX, SIX_PLAN, '2', '-', '-', 'x')])).toEqual(['bad'])
})

test('lead T51 에이전트가 만든 새 계획은 상자와 끝난 일에 이름이 나온다 — 맡은 범위는 그대로', () => {
  const NEW = '20261216-tester-empty-state'
  const titles = { ...TITLES, [NEW]: '빈 화면 — 글이 없을 때의 안내' } as Record<string, string>
  const look = (now: number, say?: (text: string) => string) => ({ ...facts(now, say), titleOf: (plan: string) => titles[plan] ?? plan })
  const made = (agent: string, plan = NEW) => row('made', '1797314000', SESSION, agent, plan, '-', '-', '-', '-')
  const running = stateOf(2, [made(SIX), made(SIX)])
  // once, on the agent that wrote it; its scope and state stay
  expect(running.workers.map(one => [one.agent, one.plan, one.status, one.made])).toEqual([[SIX, SIX_PLAN, 'running', [NEW]], [COLOR, COLOR_PLAN, 'running', undefined]])
  const view = leadView(running, look(1797314060))
  expect(view.cards[0]?.scope).toBe('맡은 범위: 1–3단계')
  expect(view.cards[0]?.rows.slice(-1).map(one => [one.name, one.label, one.state])).toEqual([['새 계획 만듦 · 빈 화면', '', 'done']])
  expect(leadSvg(view, 400).source).toContain('새 계획 만듦 · 빈 화면')

  // over: the finished line says it first, then its steps
  const over = leadView(stateOf(2, [made(SIX), row('close', '1797314100', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', '-')]), look(1797314160))
  expect(over.done[0]?.text.startsWith('새 계획: 빈 화면 · ')).toBe(true)
  // work outside a plan ends by itself and says it too
  const loose = leadWorkers(leadRows([row('launch', '1797313873', SESSION, 'x', '-', '-', '화면 조사', '-', 'auto'), made('x'), row('end', '1797314100', SESSION, 'x', '-', '-', '-', '-', 'auto')].join('\n'), [SESSION]))
  expect(leadView(loose, look(1797314160)).done.map(one => one.text)).toEqual(['새 계획: 빈 화면'])
  // a scope given again keeps what the earlier try wrote
  const again = stateOf(1, [made(SIX), row('end', '1797314100', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', 'auto'), row('launch', '1797314110', SESSION, 'second', SIX_PLAN, '1-3', '-', '-', '-')])
  expect(again.workers.map(one => [one.agent, one.tries, one.made])).toEqual([['second', 2, [NEW]]])
  // with no made row the picture is what it was; a row of an agent nobody launched says nothing
  expect(stateOf(2, [made('nobody')])).toEqual(stateOf(2, []))

  for (const [lang, box, done] of [['english', 'New plan written · 빈 화면', 'New plan: 빈 화면'], ['japanese', '新しい計画を作成 · 빈 화면', '新しい計画: 빈 화면']] as const) {
    const say = toLang(PACKS[lang] ?? null)
    expect(leadView(running, look(1797314060, say)).cards[0]?.rows.slice(-1)[0]?.name).toBe(box)
    expect(leadView(loose, look(1797314160, say)).done[0]?.text).toBe(done)
  }
})

test('lead T32 영어 · 일본어를 고르면 그림의 틀 글에 한글이 남지 않는다', () => {
  for (const lang of ['english', 'japanese']) {
    const view = midView(toLang(PACKS[lang] ?? null))
    const fixed = [view.said?.head ?? '', view.hostTitle, view.doneTitle, ...view.legend, ...view.cards.flatMap(card => [card.time, card.scope, card.link.text, card.foot, ...card.rows.flatMap(one => [one.label, one.tagText])])]
    expect(fixed.filter(text => /[가-힣]/.test(text))).toEqual([])
  }
  // the plan's own name stays as it was written
  expect(midView(toLang(PACKS.english ?? null)).cards[0]?.name).toBe('Agent · 여섯 줄')
  expect(midView(toLang(PACKS.english ?? null)).host).toBe('Delete → passed only to the agent · 여섯 줄')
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

// ── T48: work given with no step numbers still says what the worker is doing ─────

test('lead T48 단계 번호 없이 맡긴 일의 상자는 하는 일을 보인다 — 여러 계획에 걸친 에이전트는 상자 하나', () => {
  const NOTES = '20261207-tester-notes'
  const CARDS = '20261125-tester-cards'
  const LISTS = '20261113-tester-lists'
  const titles: Record<string, string> = { [NOTES]: '글 여섯 줄 — 줄마다 다른 파일', [CARDS]: '색 카드 석 장 — 카드마다 한 줄', [LISTS]: '목록 한 장 — 넘치면 줄인다' }
  const loose = (now: number, say?: (text: string) => string) => ({ now: now * 1000, titleOf: (plan: string) => titles[plan] ?? plan, stagesOf: () => [], signals: [], ...(say ? { say } : {}) })
  // the ledger as it stood: core's hook wrote the agent under its id with what the agent tool was told; the host wrote
  // it under the name it gave, once a plan — none of the rows has a step number
  const rows = [
    row('launch', '1797375794', SESSION, 'a7d9', NOTES, '-', '글 · 카드 · 목록 고침', '-', 'auto'),
    row('launch', '1797375804', SESSION, 'fb-fixes', NOTES, '-', '-', '-', '써 본 뒤 고칠 것'),
    row('launch', '1797375804', SESSION, 'fb-fixes', CARDS, '-', '-', '-', '써 본 뒤 고칠 것'),
    row('launch', '1797375804', SESSION, 'fb-fixes', LISTS, '-', '-', '-', '써 본 뒤 고칠 것'),
  ]
  const read = (list: string[]) => leadWorkers(leadRows(`${list.join('\n')}\n`, [SESSION]))
  const state = read(rows)
  // one agent, one box: the three plans are its; the host's words name it, what the agent tool was told is kept
  expect(state.workers.map(one => [one.agent, one.plan, one.plans, one.aliases, one.note, one.told])).toEqual([['a7d9', NOTES, [CARDS, LISTS], ['fb-fixes'], '써 본 뒤 고칠 것', '글 · 카드 · 목록 고침']])
  const view = leadView(state, loose(1797375900))
  expect(view.host).toBe('에이전트 1명에게 단계를 맡김')
  expect(view.cards.map(one => [one.name, one.scope])).toEqual([['에이전트 · 써 본 뒤 고칠 것', '맡은 범위: 계획 3개 · 단계 번호 없이 맡긴 일']])
  expect(view.cards[0]?.rows.map(one => [one.step, one.name, one.state, one.label])).toEqual([
    [null, '글 여섯 줄', 'doing', '하는 중'],
    [null, '색 카드 석 장', 'doing', '하는 중'],
    [null, '목록 한 장', 'doing', '하는 중'],
  ])
  expect(leadMoves(view)).toBe(true)
  // the same row written again adds nothing
  expect(read([...rows, rows[3] ?? '']).workers[0]?.plans).toEqual([CARDS, LISTS])

  // one plan, no step number, no words of the host: the box is named by the plan and its one line is what the agent
  // tool was told
  const one = read(rows.slice(0, 1))
  const single = leadView(one, loose(1797375900))
  expect(single.cards.map(card => [card.name, card.scope, card.rows.map(line => [line.name, line.state])])).toEqual([['에이전트 · 글 여섯 줄', '맡은 범위: 단계 번호 없이 맡긴 일', [['글 · 카드 · 목록 고침', 'doing']]]])
  expect(leadLoose({ ...(one.workers[0] as LeadWorker), status: 'ended' }, loose(0).titleOf).map(line => line.state)).toEqual(['waiting'])
  expect(leadLoose({ ...(one.workers[0] as LeadWorker), status: 'reported' }, loose(0).titleOf).map(line => line.state)).toEqual(['done'])
  // what the host passed to it follows its own line
  const passed = read([...rows.slice(0, 1), row('forward', '1797375850', SESSION, 'a7d9', NOTES, '-', 'add', '-', '표도 봐 줘')])
  expect(leadView(passed, loose(1797375900)).cards[0]?.rows.map(line => [line.tag, line.name, line.state])).toEqual([[null, '글 · 카드 · 목록 고침', 'doing'], ['add', '표도 봐 줘', 'doing']])

  // no plan at all: the box is named by the words, says the work is outside a plan, and repeats nothing
  const outside = read([row('launch', '1797374620', SESSION, 'a482', '-', '-', '-', '-', '묶어서 올리기')])
  expect(leadView(outside, loose(1797374700)).cards.map(card => [card.name, card.scope, card.rows])).toEqual([['에이전트 · 묶어서 올리기', '맡은 범위: 계획 밖의 일', []]])
  // … and its end is its finish: no scope is left for the host to close, so no box says it must be given again
  const outsideOver = read([row('launch', '1797374620', SESSION, 'a482', '-', '-', '-', '-', '묶어서 올리기'), row('end', '1797374800', SESSION, 'a482', '-', '-', '-', '-', '올렸습니다')])
  expect([outsideOver.workers.length, outsideOver.finished.map(one => [one.agent, one.endedAt, one.note])]).toEqual([0, [['a482', 1797374800000, '묶어서 올리기']]])
  expect(leadView(outsideOver, loose(1797374900)).done.map(one => one.head)).toEqual(['✓ 묶어서 올리기 · 3분 0초 걸림'])

  // a worker with step numbers is read as before: a launch under its id for other steps takes the first one's place
  const stepped = read([row('launch', '1797375383', SESSION, 'a9a7', NOTES, '2,3', '직접 써 보기', '-', 'auto'), row('launch', '1797375391', SESSION, 'a9a7', NOTES, '7', '-', '-', '빈 줄 찾기')])
  expect(stepped.workers.map(w => [w.agent, w.steps, w.note, w.plans])).toEqual([['a9a7', '7', '빈 줄 찾기', undefined]])
  expect(leadView(stepped, loose(1797375500)).cards[0]?.scope).toBe('맡은 범위: 7단계')

  // closed: the finished line still says what the scope was, with no bare '단계'
  const closed = read([...rows, row('close', '1797376404', SESSION, 'a7d9', '-', '-', '-', '-', '-')])
  expect(closed.workers).toEqual([])
  expect(leadView(closed, loose(1797376500)).done).toEqual([{ head: '✓ 써 본 뒤 고칠 것 · 10분 10초 걸림', text: '글 여섯 줄 · 색 카드 석 장 · 목록 한 장' }])
  const closedOne = read([...rows.slice(0, 1), row('close', '1797376404', SESSION, 'a7d9', '-', '-', '-', '-', '-')])
  expect(leadView(closedOne, loose(1797376500)).done).toEqual([{ head: '✓ 글 여섯 줄 · 10분 10초 걸림', text: '글 · 카드 · 목록 고침' }])

  // the picture carries the lines, and the other languages leave no Korean frame text
  const svg = leadSvg(view, 520).source
  expect(svg).toContain('색 카드 석 장')
  expect(svg).not.toContain('>null<')
})

// ── T54–T58: only what is really at work says 하는 중 ────────────────────────────

// the first box's launch, at 1797313873 s; what the app says is at work, and the picture a given time later
const LAUNCH = ROWS[0] ?? ''
const PASSED = ROWS[2] ?? ''
const WORK_AT = 1797314200
const agentsAre = (...agents: LeadSeen['agents']): LeadSeen => ({ agents, sessions: [] })
const trueView = (rows: string[], seen: LeadSeen | null, now = WORK_AT, signals: StepSignal[] = SIGNALS) =>
  leadView(leadTrue(leadWorkers(leadRows(rows.join('\n'), [SESSION])), { seen, now: now * 1000, own: [SESSION], signals }), facts(now))
const doingIn = (view: ReturnType<typeof leadView>) => view.cards.flatMap(card => card.rows).filter(line => line.state === 'doing').length
// nothing in the picture moves or blinks
const isStill = (view: ReturnType<typeof leadView>) => !leadMoves(view) && doingIn(view) === 0 && view.cards.every(card => !card.isBusy && card.link.tone !== 'open') && !/class="(?:way open"|go |dot beat)/.test(leadSvg(view, 400).source)

test('lead T54 일하지 않는 에이전트는 어디에도 하는 중이 없다 — 남은 전달의 길도 멈춘다', () => {
  // it ended with passed work open: the line waits, and so does the way to it
  const ended = trueView([LAUNCH, PASSED, row('end', '1797314000', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', '-')], agentsAre({ id: SIX, status: 'idle' }))
  expect(ended.cards[0]?.link).toEqual({ tone: 'past', text: '추가 전달 · 대기' })
  expect(isStill(ended)).toBe(true)
  // the same with the app not asked: the ledger alone says it ended
  expect(isStill(trueView([LAUNCH, PASSED, row('end', '1797314000', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', '-')], null))).toBe(true)

  // no end row: stopped by hand or failed — and at rest, or not in the list at all: nobody says how it ended
  for (const seen of [agentsAre({ id: SIX, status: 'killed' }), agentsAre({ id: SIX, status: 'failed' }), agentsAre({ id: SIX, status: 'idle' }), agentsAre()]) {
    const view = trueView([LAUNCH, PASSED], seen)
    const isTold = seen.agents.some(one => one.status !== 'idle')
    expect([view.cards[0]?.time, view.cards[0]?.foot]).toEqual(isTold ? ['끝내지 못함', '다시 맡겨야 함 · 끝 보고 없이 끝남'] : ['끝 기록 없음', ''])
    expect(isStill(view)).toBe(true)
  }
  // another agent at work does not lend its state to a box that has the engine's own id
  expect(isStill(trueView([LAUNCH], agentsAre({ id: COLOR, status: 'running' })))).toBe(true)

  // its turn is over and a command it left behind goes on
  const waits = trueView([LAUNCH], agentsAre({ id: SIX, status: 'waiting' }))
  expect([waits.cards[0]?.time, waits.host]).toEqual(['뒤에서 돌린 일을 기다림', '지금 도는 에이전트 없음'])
  expect(isStill(waits)).toBe(true)

  // given a moment ago and not there yet; a minute later it is not coming
  expect(trueView([LAUNCH], agentsAre(), 1797313903).cards[0]?.time).toBe('시작을 기다림')
  expect(isStill(trueView([LAUNCH], agentsAre(), 1797313903))).toBe(true)
  expect(trueView([LAUNCH], agentsAre(), 1797313934).cards[0]?.time).toBe('끝 기록 없음')

  // it waits for the person's yes: its step is set down; it said its steps are over: none is in hand
  const stopped = trueView([LAUNCH, row('stop', '1797314000', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', 'rm')], agentsAre({ id: SIX, status: 'idle' }))
  expect([stopped.cards[0]?.time, stopped.cards[0]?.rows[1]?.label]).toEqual(['멈춤 · 허가를 기다림', '잠시 내려놓음'])
  expect(isStill(stopped)).toBe(true)
  const reported = trueView([LAUNCH, row('report', '1797314000', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', '-')], agentsAre({ id: SIX, status: 'idle' }))
  expect([reported.cards[0]?.time, reported.cards[0]?.rows[1]?.label]).toEqual(['끝 보고함 · 호스트가 확인 중', '대기'])
  expect(isStill(reported)).toBe(true)
})

test('lead T55 실제로 도는 에이전트는 하는 중이다 — 번호로도 이름으로도, 끝난 뒤 다시 돌아도', () => {
  const busy = trueView([LAUNCH], agentsAre({ id: SIX, name: 'six', status: 'running' }))
  expect([busy.cards[0]?.isBusy, busy.cards[0]?.time, busy.host, doingIn(busy)]).toEqual([true, '5분째', '에이전트 1명에게 단계를 맡김', 1])

  // the host wrote only the name it gave the agent
  const named = [row('launch', '1797313873', SESSION, 'six-lines', SIX_PLAN, '1-3', '-', '-', '-')]
  expect(trueView(named, agentsAre({ id: SIX, name: 'six-lines', status: 'running' })).cards[0]?.isBusy).toBe(true)
  expect(isStill(trueView(named, agentsAre({ id: SIX, name: 'six-lines', status: 'idle' })))).toBe(true)
  // … or words the app does not know: as many boxes as there are such agents at work keep the ledger's word, newest first
  const worded = [...named, row('launch', '1797313900', SESSION, '카드 다시', COLOR_PLAN, '1-3', '-', '-', '-')]
  expect(trueView(worded, agentsAre({ id: 'a1', status: 'running' })).cards.map(card => card.isBusy)).toEqual([false, true])
  expect(trueView(worded, agentsAre({ id: 'a1', status: 'idle' })).cards.map(card => card.isBusy)).toEqual([false, false])

  // sent more work after its end: at work again, counted from when that was passed
  const again = trueView([LAUNCH, row('end', '1797313900', SESSION, SIX, SIX_PLAN, '1-3', '-', '-', '-'), PASSED], agentsAre({ id: SIX, status: 'running' }))
  expect([again.cards[0]?.isBusy, again.cards[0]?.time, again.cards[0]?.link.tone]).toEqual([true, '4분째', 'open'])
})

test('lead T56 전용 세션은 그 세션이 바쁠 때만 하는 중이다', () => {
  const rows = [row('launch', '1797313873', SESSION, '여섯 줄 세션', SIX_PLAN, '1-3', '-', '-', 'session')]
  const signals = [signal(SIX_PLAN, 1, 'done', 1797313900), { ...signal(SIX_PLAN, 2, 'doing', 1797313950), by: 'other-session' }]
  const at = (sessions: LeadSeen['sessions'], given = signals) => trueView(rows, { agents: [], sessions }, WORK_AT, given)

  expect(at([{ id: 'other-session', status: 'busy' }]).cards[0]?.isBusy).toBe(true)
  const rests = at([{ id: 'other-session', status: 'idle' }])
  expect(rests.cards[0]?.time).toBe('쉬는 중')
  expect(isStill(rests)).toBe(true)
  // it reported and runs no more; no session here is known to be it
  expect(at([]).cards[0]?.time).toBe('쉬는 중')
  const unseen = at([{ id: 'x', name: '다른 일', status: 'busy' }], SIGNALS)
  expect(unseen.cards[0]?.time).toBe('상태를 알 수 없음')
  expect(isStill(unseen)).toBe(true)
  // the ledger's own name for it is enough
  expect(at([{ id: 'x', name: '여섯 줄 세션', status: 'busy' }], SIGNALS).cards[0]?.isBusy).toBe(true)
})

test('lead T57 앱에 물을 수 없으면 기록에 적힌 대로다, 거울로 온 값은 모양을 보고 읽는다', () => {
  const state = leadWorkers(leadRows([LAUNCH, PASSED].join('\n'), [SESSION]))
  expect(leadTrue(state, { seen: null, now: WORK_AT * 1000, own: [SESSION], signals: [] })).toBe(state)

  const seen: LeadSeen = { agents: [{ id: SIX, name: 'six', status: 'running' }], sessions: [{ id: 's', status: 'busy' }] }
  expect(parseLeadSeen(JSON.parse(JSON.stringify(seen)))).toEqual(seen)
  expect([undefined, null, 'x', {}, { agents: 'x' }].map(parseLeadSeen)).toEqual([null, null, null, null, null])
  expect(parseLeadSeen({ agents: [null, { name: 'no id' }, { id: 'a' }] })).toEqual({ agents: [{ id: 'a', status: '' }], sessions: [] })
  expect(leadSessions([JSON.stringify({ sessionId: 'one', name: '첫째', status: 'busy' }), 'not json', JSON.stringify({ name: '번호 없음' }), JSON.stringify({ sessionId: 'two' })].join('\n'))).toEqual([{ id: 'one', name: '첫째', status: 'busy' }, { id: 'two' }])
})

test('lead T60 끝난 일은 닫음 줄이 없어도 끝난 일로 내려가고, 중간에 멈춘 것만 끝내지 못함으로 남는다', () => {
  const stagesOf = (second: Stage['state']) => () => [stage('첫 글을 쓴다', 'done'), stage('둘째 글을 쓴다', second)]
  const read = (rows: string[], second: Stage['state'] = 'done') => leadSettle(leadWorkers(leadRows(rows.join('\n'), [SESSION])), { stagesOf: stagesOf(second), signals: [] })
  const shape = (state: ReturnType<typeof read>) => [state.workers.map(one => one.agent), state.finished.map(one => [one.agent, one.endedAt, one.note])]
  const launch = (steps: string, what = '-') => row('launch', '1797313800', SESSION, SIX, SIX_PLAN, steps, what, '-', 'auto')
  const end = (at: string, note: string, agent = SIX) => row('end', at, SESSION, agent, '-', '-', '-', '-', note)

  // its steps are over and it ended: finished, when it ended — the next one still open: given again
  expect(shape(read([launch('1-2'), end('1797314000', '둘 다 썼습니다')]))).toEqual([[], [[SIX, 1797314000_000, undefined]]])
  // a step that waits for a person's look is not done
  expect(shape(read([launch('1-2'), end('1797314000', '둘 다 썼습니다')], 'review'))).toEqual([[SIX], []])
  expect(shape(read([launch('1-2'), end('1797314000', '하나만 썼습니다')], 'doing'))).toEqual([[SIX], []])
  // something passed and still open keeps its box
  const passed = row('forward', '1797313900', SESSION, SIX, SIX_PLAN, '1-2', 'add', '-', '표도 넣어 줘')
  expect(shape(read([launch('1-2'), passed, end('1797314000', '둘 다 썼습니다')]))).toEqual([[SIX], []])

  // no step numbers: the agent's own end, then the host's row — under its id or the name the host gave it
  const loose = [launch('-', '속도 측정'), row('launch', '1797313805', SESSION, 'speed-check', SIX_PLAN, '-', '-', '-', '속도 측정')]
  const own = end('1797314000', '측정했지만 원인은 좁히지 못했습니다')
  for (const taken of [end('1797314020', '측정 끝 · 고친 것 없음'), end('1797314020', '측정 끝 · 고친 것 없음', 'speed-check'), end('1797314020', '-')])
    expect(shape(read([...loose, own, taken]))).toEqual([[], [[SIX, 1797314000_000, '속도 측정']]])

  // the agent's end alone (nobody took the result), an end with no words, or the host saying it stopped short
  expect(shape(read([...loose, own]))).toEqual([[SIX], []])
  expect(shape(read([...loose, end('1797314000', 'auto'), end('1797314020', '-')]))).toEqual([[SIX], []])
  expect(shape(read([...loose, own, end('1797314020', '멈춤. 다른 세션이 이어서 함')]))).toEqual([[SIX], []])
  expect(shape(read([...loose, own, end('1797314020', '화면 조작이 막혀 전용 세션 필요')]))).toEqual([[SIX], []])
  // a tool call it needed was refused, or it was sent more since: the next end is its own again
  expect(shape(read([...loose, row('block', '1797313900', SESSION, SIX, SIX_PLAN, '-', 'screen', '-', 'tool'), own, end('1797314020', '-')]))).toEqual([[SIX], []])
  const more = [row('forward', '1797314030', SESSION, SIX, SIX_PLAN, '-', 'add', '-', '한 번 더'), row('finish', '1797314100', SESSION, SIX, SIX_PLAN, '-', 'add', '-', '-')]
  expect(shape(read([...loose, own, ...more, end('1797314110', '한 번 더 했습니다')]))).toEqual([[SIX], []])
  expect(shape(read([...loose, own, ...more, end('1797314110', '한 번 더 했습니다'), end('1797314120', '-')]))).toEqual([[], [[SIX, 1797314110_000, '속도 측정']]])

  // the box keeps the agent's own last words, not the host's
  const stopped = read([...loose, own, end('1797314020', '멈춤. 다른 세션이 이어서 함')])
  expect(stopped.workers[0]?.endNote).toBe('측정했지만 원인은 좁히지 못했습니다')

  // at work again: no finished line while it works
  const again = leadTrue(leadWorkers(leadRows([launch('1-2'), end('1797314000', '둘 다 썼습니다')].join('\n'), [SESSION])), { seen: agentsAre({ id: SIX, status: 'running' }), now: WORK_AT * 1000, own: [SESSION], signals: [] })
  expect(leadSettle(again, { stagesOf: stagesOf('done'), signals: [] })).toBe(again)
})

test('lead T61 훅이 짐작한 단계와 호스트가 적은 단계가 달라도 에이전트 하나는 상자 하나다', () => {
  const [ONE, TWO, EARLIER] = ['a0000000000000001', 'a0000000000000002', 'a0000000000000009']
  const read = (rows: string[]) => leadWorkers(leadRows(rows.join('\n'), [SESSION]))
  const hook = (id: string, at: string, steps: string) => row('launch', at, SESSION, id, SIX_PLAN, steps, '남은 줄 쓰기', '-', 'auto')
  const host = (name: string, at: string, steps: string) => row('launch', at, SESSION, name, SIX_PLAN, steps, '-', '-', '남은 줄만')
  const pair = [hook(ONE, '1797313800', '1-2'), host('rest-of-lines', '1797313809', '3')]

  // the host's steps hold, its name is another name for the agent, and the box is at work while the agent is
  expect(read(pair).workers.map(one => [one.agent, one.steps, one.aliases, one.note])).toEqual([[ONE, '3', ['rest-of-lines'], '남은 줄만']])
  expect(trueView(pair, agentsAre({ id: ONE, status: 'running' })).cards.map(card => [card.isBusy, card.rows.map(line => line.step)])).toEqual([[true, [3]]])
  // an end row under the agent's id is that box's
  expect(read([...pair, row('end', '1797314000', SESSION, ONE, SIX_PLAN, '1-2', '-', '-', '-')]).workers.map(one => one.status)).toEqual(['ended'])
  // an earlier agent that ended on those steps gives its box to this one
  const again = read([hook(EARLIER, '1797313000', '3'), row('end', '1797313100', SESSION, EARLIER, SIX_PLAN, '3', '-', '-', '-'), ...pair])
  expect(again.workers.map(one => [one.agent, one.steps, one.tries])).toEqual([[ONE, '3', 2]])

  // too late to be the same launch, or two agents that could be meant: each row keeps its own box
  expect(read([hook(ONE, '1797313800', '1-2'), host('later', '1797313900', '3')]).workers.length).toBe(2)
  expect(read([hook(ONE, '1797313800', '1'), hook(TWO, '1797313801', '2'), host('either', '1797313809', '3')]).workers.length).toBe(3)
})

test('lead T64 끝난 단계를 다시 맡은 에이전트는, 일하는 동안 그 단계가 하는 중이다', () => {
  const WRITE = '첫 글을 쓴다'
  const rows = [row('launch', '1797313800', SESSION, SIX, SIX_PLAN, '1', '-', '-', 'auto')]
  const labels = (stages: Stage[], signals: StepSignal[], status = 'running') => {
    const seen = agentsAre({ id: SIX, status })
    const state = leadTrue(leadWorkers(leadRows(rows.join('\n'), [SESSION])), { seen, now: WORK_AT * 1000, own: [SESSION], signals })

    return leadView(state, { now: WORK_AT * 1000, titleOf: plan => plan, stagesOf: () => stages, signals }).cards.map(card => card.rows.map(line => line.label))
  }
  const over = stage(WRITE, 'done')

  // over before the launch, or the plan holds an open step that does it once more
  expect(labels([over], [signal(SIX_PLAN, 1, 'done', 1797313000)])).toEqual([['하는 중']])
  expect(labels([over, stage(`다시 하기: ${WRITE}`, 'waiting')], [])).toEqual([['하는 중']])
  // over since the launch, over with nothing said about when, or done once more already: over
  expect(labels([over], [signal(SIX_PLAN, 1, 'done', 1797313900)])).toEqual([['끝']])
  expect(labels([over], [])).toEqual([['끝']])
  expect(labels([over, stage(`다시 하기: ${WRITE}`, 'done')], [])).toEqual([['끝']])
  // an agent at rest has nothing in hand
  expect(labels([over, stage(`다시 하기: ${WRITE}`, 'waiting')], [], 'completed')).toEqual([['끝']])
})

test('lead T65 끝 보고를 호스트가 아직 안 읽은 동안은 끝내지 못함이 아니다', () => {
  const END = 1797314000
  const launch = (steps: string) => row('launch', '1797313800', SESSION, SIX, SIX_PLAN, steps, '속도 측정', '-', 'auto')
  const end = (at: number, note: string) => row('end', String(at), SESSION, SIX, '-', '-', '-', '-', note)
  const at = (rows: string[], seconds: number) => {
    const now = (END + seconds) * 1000
    const state = leadSettle(leadWorkers(leadRows(rows.join('\n'), [SESSION])), { stagesOf: () => [stage('첫 글을 쓴다', 'doing')], signals: [], now })

    return [leadView(state, { now, titleOf: plan => plan, stagesOf: () => [stage('첫 글을 쓴다', 'doing')], signals: [] }).cards.map(card => [card.time, card.foot]), state.finished.map(one => one.endedAt)]
  }
  const unread = [[['끝 보고함 · 호스트가 확인 중', '에이전트의 마지막 말: 다 썼습니다']], []]
  const short = (words: string) => [[['끝내지 못함', `다시 맡겨야 함 · 에이전트의 마지막 말: ${words}`]], []]

  expect(at([launch('1'), end(END, '다 썼습니다')], 60)).toEqual(unread)
  expect(at([launch('-'), end(END, '다 썼습니다')], 60)).toEqual(unread)
  // ten minutes with no word from the host: a step still open is not finished, work with no step to look at is
  expect(at([launch('1'), end(END, '다 썼습니다')], 600)).toEqual(short('다 썼습니다'))
  expect(at([launch('-'), end(END, '다 썼습니다')], 600)).toEqual([[], [END * 1000]])
  // the agent itself says it stopped, the host says so, or a tool call was refused on the way: never finished by time
  expect(at([launch('-'), end(END, '화면 조작이 막혀 멈춤')], 600)).toEqual(short('화면 조작이 막혀 멈춤'))
  expect(at([launch('-'), end(END, '다 썼습니다'), end(END + 20, '멈춤. 다른 세션이 이어서 함')], 600)).toEqual(short('다 썼습니다'))
  expect(at([launch('-'), row('block', '1797313900', SESSION, SIX, SIX_PLAN, '-', 'screen', '-', 'tool'), end(END, '다 썼습니다')], 600)).toEqual(short('다 썼습니다'))
  // the foot's words are in the language table too
  for (const pack of [PACKS.english, PACKS.japanese]) expect(/[가-힣]/.test(toLang('에이전트의 마지막 말: ok', pack))).toBe(false)
})

test('lead T63 그림의 글자색은 앱이 적어 준 글자색을 따른다 — 밝은 앱에서는 검은색, 어두운 앱에서는 전과 같은 색', () => {
  // the red part of the app's text colour decides: a dark one means a light app, a light one a dark app
  const read = (css: string, red: number) =>
    [...css.matchAll(/calc\((\d+) \+ (-?\d+)\*clamp\(0,r - 128,1\)\)/g)].map(([, from, more]) => Number(from) + Number(more) * Math.max(0, Math.min(1, red - 128)))
  expect([read(inkPick('#000000', '#c9d1d9'), 20), read(inkPick('#000000', '#c9d1d9'), 250)]).toEqual([
    [0, 0, 0],
    [201, 209, 217],
  ])
  expect(inkPick('#ffffff', '#ffffff')).toBe('rgb(from currentColor 255 255 255)')

  const source = leadSvg(trueView([row('launch', '1797313800', SESSION, SIX, SIX_PLAN, '1-2', '-', '-', 'auto')], agentsAre({ id: SIX, status: 'running' })), 580).source
  // the rules that follow the app come last, so they hold over the dark colours and the system's choice
  const last = source.slice(source.indexOf('@supports'), source.indexOf('</style>'))
  expect(last).toContain(`#lead text{fill:${inkPick('#000000', '#c9d1d9')}}#lead .dim{fill:${inkPick('#3d444d', '#8b949e')}}`)
  expect(source.indexOf('@supports')).toBeGreaterThan(source.indexOf('#lead .dim{fill:#8b949e}'))
  // a tag with no colour goes by the system's choice; the picture names none, or the app would not write its own
  expect(last).toContain(':root:not([color]){color:#fff}@media (prefers-color-scheme:light){:root:not([color]){color:#000}}')
  expect(source.slice(0, source.indexOf('>'))).not.toContain('color=')
})

test('lead T58 새 상태의 글은 영어와 일본어에도 있다', () => {
  for (const text of ['시작을 기다림', '뒤에서 돌린 일을 기다림', '상태를 알 수 없음', '쉬는 중', '추가 전달 · 대기', '변경 전달 · 대기', '삭제 전달 · 대기'])
    for (const pack of [PACKS.english, PACKS.japanese]) expect([text, /[가-힣]/.test(toLang(pack ?? null)(text))]).toEqual([text, false])
})

// ── temp plans: the agents started with no plan named ──────────────────────────

const TEMP = 'temp-20261216-1'
const idOf = (n: number) => `a${String(n).padStart(16, '0')}`
const temp = (n: number, at: number, what: string, plan = TEMP) => row('launch', String(at), SESSION, idOf(n), plan, '-', what, '-', 'auto')
const over = (n: number, at: number, words: string, plan = TEMP) => row('end', String(at), SESSION, idOf(n), plan, '-', '-', '-', words)
// the whole way from the rows to the state, as the pane goes it
const wholeOf = (rows: string[], seen: LeadSeen | null, now = WORK_AT, signals: StepSignal[] = []) => {
  const at = now * 1000
  const settled = leadSettle(leadTemp(leadTrue(leadWorkers(leadRealRows(leadRows(rows.join('\n'), [SESSION]))), { seen, now: at, own: [SESSION], signals }), { seen }), { stagesOf: facts(now).stagesOf, signals, now: at })

  return leadUnknown(leadKept(settled, { now: at, isOver: () => false }), { seen, now: at })
}
const wholeView = (rows: string[], seen: LeadSeen | null, now = WORK_AT, say?: (text: string) => string) => leadView(wholeOf(rows, seen, now), facts(now, say))
const EIGHT = [1, 2, 3, 4, 5, 6, 7, 8].map(n => temp(n, 1797313800 + n, `일 ${n}`))
const FIVE_OVER = [1, 2, 3, 4, 5].map(n => over(n, 1797314000 + n, `일 ${n}을 마침`))
const THREE_ON = agentsAre({ id: idOf(6), status: 'running', what: '일 6' }, { id: idOf(7), status: 'running', what: '일 7' }, { id: idOf(8), status: 'running', what: '일 8' })

test('lead T66 계획 없이 맡긴 일은 임시 계획 상자 하나에 모인다 — 하는 일이 위, 끝난 일이 아래', () => {
  const state = wholeOf([...EIGHT, ...FIVE_OVER], THREE_ON)
  const view = leadView(state, facts(WORK_AT))

  expect(leadAtWork(state)).toEqual({ agents: 3, sessions: 0 })
  expect(view.host).toBe('에이전트 3명이 일하는 중')
  expect(view.cards.map(card => [card.name, card.time, card.scope, card.isBusy, card.foot])).toEqual([['임시 계획 · 12-16 (1)', '3명 하는 중', '계획 없이 맡긴 일 8개', true, '']])
  expect(view.cards[0]?.rows.map(line => [line.name, line.label])).toEqual([
    ...[6, 7, 8].map(n => [`일 ${n}`, '하는 중']),
    ...[1, 2, 3, 4, 5].map(n => [`일 ${n}`, '끝']),
  ])
  expect(view.done).toEqual([])
  // the picture: the words start at the box's edge, a finished work is grey with only its state word green
  const source = leadSvg(view, 580).source
  const left = leadPlace(view, 580).cards[0]?.x ?? 0
  expect([1, 2, 3, 4, 5, 6, 7, 8].filter(n => new RegExp(`<text x="${left + 16}"[^>]*>일 ${n}</text>`).test(source))).toHaveLength(8)
  expect([count(source, '>하는 중<'), count(source, 'class="sm ov"'), count(source, 'class="rw gn"')]).toEqual([3, 5, 0])

  // each number is a plan of its own
  const two = wholeView([...EIGHT, temp(9, 1797313900, '다음 번호의 일', 'temp-20261216-2')], null)
  expect(two.cards.map(card => [card.name, card.time])).toEqual([['임시 계획 · 12-16 (1)', '8명 하는 중'], ['임시 계획 · 12-16 (2)', '1명 하는 중']])
})

test('lead T67 결과를 말하고 끝난 일은 끝, 말 없이 끊겼거나 멈췄다고 말한 일은 끝내지 못함이다', () => {
  const stateFor = (ends: string[], seen: LeadSeen | null) => wholeOf([temp(1, 1797313800, '일 하나'), ...ends], seen)
  const wordOf = (ends: string[], seen: LeadSeen | null = agentsAre()) => (stateFor(ends, seen).workers.length === 0 ? '끝' : leadView(stateFor(ends, seen), facts(WORK_AT)).cards[0]?.rows[0]?.label)
  const says = (words: string) => wordOf([over(1, 1797314000, words)])

  expect(says('소리 두 개를 바꿈. 시험 41개 통과')).toBe('끝')
  // a word of trouble inside a report of finished work is not a stop
  expect(says('카드 강화 막힘을 고침 · 실패 0')).toBe('끝')
  expect(says('막힌 곳을 찾아 고쳤고 못 받던 그림도 받음')).toBe('끝')
  expect(says('중단된 자리부터 이어서 마침')).toBe('끝')
  expect(says('멈춤 없이 끝까지 돌아감')).toBe('끝')
  expect(says('화면 조작이 필요해 멈춤')).toBe('끝내지 못함')
  expect(says('둘째 묶음은 화면 조작이 막혀 전용 세션 필요')).toBe('끝내지 못함')
  expect(says('소개 글을 붙였지만 셋째까지만 했습니다. 나머지는 쓸 수 없어 멈췄습니다.')).toBe('끝내지 못함')
  expect(says('멈춤. 다른 세션이 이어서 해야 함')).toBe('끝내지 못함')
  expect(says('-')).toBe('끝내지 못함')
  // the app says it: stopped by hand, or over with no row written
  expect(wordOf([over(1, 1797314000, '다 함')], agentsAre({ id: idOf(1), status: 'killed' }))).toBe('끝내지 못함')
  expect(wordOf([], agentsAre({ id: idOf(1), status: 'completed' }))).toBe('끝')
  expect(wordOf([], agentsAre())).toBe('끝 기록 없음')
  // the host's word after the agent's own holds
  expect(wordOf([over(1, 1797314000, '화면 조작이 필요해 멈춤'), over(1, 1797314010, '결과 받음')])).toBe('끝')
  expect(wordOf([over(1, 1797314000, '마침'), over(1, 1797314010, '막힘을 고친 결과 받음')])).toBe('끝')
  // sent more work after its end: at work again
  expect(wordOf([over(1, 1797314000, '다 함')], agentsAre({ id: idOf(1), status: 'running' }))).toBe('하는 중')

  // a box with one work that stopped short says which words it ended with
  const short = leadView(stateFor([over(1, 1797314000, '화면 조작이 필요해 멈춤')], agentsAre()), facts(WORK_AT))
  expect(short.cards.map(card => [card.time, card.isBusy, card.rows[0]?.sub, card.foot])).toEqual([['1개 끝내지 못함', false, '에이전트의 마지막 말: 화면 조작이 필요해 멈춤', '']])
  expect(short.host).toBe('지금 도는 에이전트 없음')
})

test('lead T68 임시 계획은 담긴 일이 모두 끝나면 바로 사라진다 — 끝내지 못한 일이 있으면 하루 남는다', () => {
  const all = [...EIGHT, ...FIVE_OVER, over(6, 1797314100, '마침'), over(7, 1797314101, '마침'), over(8, 1797314102, '마침')]
  const view = wholeView(all, agentsAre())
  expect([view.cards, view.done]).toEqual([[], []])
  expect(wholeOf(all, agentsAre()).finished).toEqual([])
  const DAY = LEAD_DONE_KEEP_MS / 1000

  // one of them stopped short: the box stays at rest, and goes a day after the last one ended too
  const left = [...EIGHT.slice(0, 2), over(1, 1797314000, '마침'), over(2, 1797314001, '멈춤')]
  expect(wholeOf(left, agentsAre(), 1797314001 + DAY - 1).workers).toHaveLength(1)
  expect(wholeOf(left, agentsAre(), 1797314001 + DAY).workers).toHaveLength(0)
  // one still at work never goes by time
  expect(wholeOf(EIGHT.slice(0, 1), agentsAre({ id: idOf(1), status: 'running' }), 1797313801 + 3 * DAY).workers).toHaveLength(1)
})

test('lead T69 호스트가 곧 계획과 단계를 적으면 그 일은 임시 계획이 아니라 그 계획의 일이다', () => {
  const named = (name: string, at: number, steps = '2') => row('launch', String(at), SESSION, name, SIX_PLAN, steps, '-', '-', '둘째 글')
  const boxes = (rows: string[]) => wholeOf(rows, null).workers.map(one => [one.plan, one.steps, one.tasks?.length ?? 0])

  expect(boxes([temp(1, 1797313800, '둘째 글 쓰기'), named('second', 1797313820)])).toEqual([[SIX_PLAN, '2', 0]])
  // the row under the agent's own id, whenever it comes
  expect(boxes([temp(1, 1797313800, '둘째 글 쓰기'), row('launch', '1797313990', SESSION, idOf(1), SIX_PLAN, '2', '-', '-', '-')])).toEqual([[SIX_PLAN, '2', 0]])
  // as many names as agents that wait: one each
  expect(boxes([temp(1, 1797313800, '가'), temp(2, 1797313801, '나'), named('a', 1797313820, '2'), named('b', 1797313821, '3')])).toEqual([[SIX_PLAN, '2', 0], [SIX_PLAN, '3', 0]])
  // too late, or one name for two agents: nobody can say which, so the temp works stay
  expect(boxes([temp(1, 1797313800, '가'), named('late', 1797313900)]).map(([plan]) => plan).sort()).toEqual([SIX_PLAN, TEMP].sort())
  expect(boxes([temp(1, 1797313800, '가'), temp(2, 1797313801, '나'), named('either', 1797313820)]).map(([plan, , tasks]) => [plan, tasks])).toEqual(expect.arrayContaining([[TEMP, 2]]))
  // a ledger with no temp row is read as before
  expect(leadRealRows(leadRows(ledger(), [SESSION]))).toEqual(leadRows(ledger(), [SESSION]))
})

test('lead T70 기록에 없는 에이전트가 돌면 몇 명인지 보인다', () => {
  const rows = [row('launch', '1797313800', SESSION, SIX, SIX_PLAN, '2', '-', '-', 'auto')]
  const seen = agentsAre(
    { id: SIX, status: 'running', what: '둘째 글' },
    { id: idOf(1), status: 'running', what: '소리 바꾸기' },
    { id: idOf(2), status: 'running', what: '' },
    { id: idOf(3), status: 'running', what: '아래에서 띄운 일', isChild: true },
    { id: idOf(4), status: 'completed', what: '끝난 일' },
  )
  const state = wholeOf(rows, seen)
  const view = leadView(state, facts(WORK_AT))
  expect(leadAtWork(state).agents).toBe(3)
  expect(view.host).toBe('에이전트 3명이 일하는 중')
  expect(view.cards.map(card => [card.name, card.time, card.rows.length]).pop()).toEqual(['기록에 없는 에이전트 2명', '하는 중', 1])

  // a box named only in the host's words may be one of them: that many fewer, and no name is guessed
  const hostNamed = wholeOf([row('launch', '1797313800', SESSION, 'my-name', SIX_PLAN, '2', '-', '-', '-')], agentsAre({ id: idOf(1), status: 'running', what: '가' }, { id: idOf(2), status: 'running', what: '나' }))
  expect([leadAtWork(hostNamed).agents, hostNamed.unknown]).toEqual([2, [{ agent: idOf(2), name: '' }]])
  // every one of them in the record, a list that cannot say (an older session's), or no list: none
  expect(wholeOf([...EIGHT, ...FIVE_OVER], THREE_ON).unknown).toBe(undefined)
  expect(wholeOf(rows, agentsAre({ id: SIX, status: 'running' }, { id: idOf(1), status: 'running' })).unknown).toBe(undefined)
  expect(wholeOf(rows, null).unknown).toBe(undefined)
  // closed a moment ago: not an unknown one
  expect(wholeOf([...rows, row('close', String(WORK_AT - 5), SESSION, SIX, SIX_PLAN, '2', '-', '-', '-')], agentsAre({ id: SIX, status: 'running', what: '둘째 글' })).unknown).toBe(undefined)
  // over the mirror the words and who started it travel too
  expect(parseLeadSeen(JSON.parse(JSON.stringify(seen)))).toEqual(seen)
})

test('lead T71 막혀서 끝난 일을 전용 세션이 이어받아 닫으면 끝내지 못함이 남지 않는다', () => {
  const stuck = [
    row('launch', '1797313800', SESSION, SIX, SIX_PLAN, '-', '그림 받기', '-', 'auto'),
    row('block', '1797313900', SESSION, SIX, SIX_PLAN, '-', 'screen', '-', 'tool'),
    row('end', '1797313910', SESSION, SIX, SIX_PLAN, '-', '-', '-', '화면 조작이 필요해 멈춤'),
  ]
  const session = row('launch', '1797313950', SESSION, 'art-session', SIX_PLAN, '3', '-', '-', 'session')
  const closed = row('close', '1797314100', SESSION, 'art-session', SIX_PLAN, '3', '-', '-', '-')
  const read = (rows: string[]) => {
    const state = wholeOf(rows, null)

    return [state.workers.map(one => one.agent), state.finished.map(one => one.agent)]
  }
  expect(read(stuck)).toEqual([[SIX], []])
  expect(read([...stuck, session])).toEqual([[SIX, 'art-session'], []])
  expect(read([...stuck, session, closed])).toEqual([[], ['art-session', SIX]])
  // a session over before the agent even stopped, or one on another plan, took nothing over
  expect(read([row('launch', '1797313700', SESSION, 'art-session', SIX_PLAN, '3', '-', '-', 'session'), row('close', '1797313750', SESSION, 'art-session', SIX_PLAN, '3', '-', '-', '-'), ...stuck])).toEqual([[SIX], ['art-session']])
  expect(read([...stuck, session.replace(SIX_PLAN, COLOR_PLAN), closed.replace(SIX_PLAN, COLOR_PLAN)])).toEqual([[SIX], ['art-session']])
})

test('lead T72 띠는 지금 도는 임시 계획을 가리키고, 오래된 신호의 계획은 마지막으로 하던 계획이다', () => {
  const now = WORK_AT * 1000
  const old = { slug: 'shop', title: '상점 장비', step: 16, at: now - 11 * 24 * 3600_000 } as Parameters<typeof nowBarOf>[0]
  const going = leadTempNow(wholeOf([...EIGHT, ...FIVE_OVER], THREE_ON))
  expect(going).toEqual({ plan: TEMP, at: 1797313808000, count: 3 })
  expect(nowBarOf(old, 'shop', now, 540, going)).toEqual({ slug: TEMP, label: '지금 하는 계획', title: '임시 계획 · 12-16 (1)', line: '에이전트 3명이 일하는 중', canJump: false })
  // a signal newer than the newest work given: that plan is the one going on
  expect(nowBarOf({ ...old!, at: now - 1000 }, 'shop', now, 540, going)?.title).toBe('상점 장비')
  expect(nowBarOf({ ...old!, at: now - 1000 }, 'shop', now, 540)?.label).toBe('지금 하는 계획')
  expect(nowBarOf(old, 'shop', now, 540)?.label).toBe('마지막으로 하던 계획')
  expect(leadTempNow(wholeOf([...EIGHT.slice(0, 1), over(1, 1797314000, '마침')], agentsAre()))).toBe(null)
})

test('lead T73 임시 계획의 글은 영어와 일본어에도 있다', () => {
  const ascii = (rows: string[]) => rows.map(one => one.replace(/일 (\d+)을 마침/, 'done $1').replace(/일 (\d+)/, 'work $1'))
  const rows = ascii([...EIGHT, ...FIVE_OVER])
  const passed = row('forward', '1797314050', SESSION, idOf(6), TEMP, '-', 'add', '-', 'one more')
  const stopped = [temp(1, 1797313800, 'work'), over(1, 1797314000, '멈춤')]
  const looks = [
    [rows, agentsAre(...THREE_ON.agents, { id: idOf(9), status: 'running', what: 'stray' })],
    [[...rows, passed], THREE_ON],
    [stopped.map(one => one.replace('멈춤', 'stopped')), agentsAre()],
    [ascii([...EIGHT, ...FIVE_OVER, over(6, 1797314100, '일 6을 마침'), over(7, 1797314101, '일 7을 마침'), over(8, 1797314102, '일 8을 마침')]), agentsAre()],
    [[...rows, row('launch', '1797313900', SESSION, 'art-session', 'shop', '-', '-', '-', 'session')], THREE_ON],
  ] as const
  for (const pack of [PACKS.english, PACKS.japanese])
    for (const [one, seen] of looks) {
      const view = wholeView([...one], seen, WORK_AT, toLang(pack ?? null))
      const texts = [view.host, ...view.cards.flatMap(card => [card.name, card.time, card.scope, card.link.text, card.foot, ...card.rows.flatMap(line => [line.name, line.label])]), ...view.done.flatMap(line => [line.head, line.text])]
      expect(texts.filter(text => /[가-힣]/.test(text))).toEqual([])
    }
  for (const pack of [PACKS.english, PACKS.japanese])
    for (const text of ['지금 하는 계획 · 임시 계획 · 12-16 (1)', '마지막으로 하던 계획', '마지막으로 하던 계획 · shop', '에이전트 3명이 일하는 중']) expect([text, /[가-힣]/.test(toLang(pack ?? null)(text))]).toEqual([text, false])
})

// ── the picture says what really happened: plans that are over, words sent again, work behind the conversation ──

// rows as core writes them since 0.130.0: the hook's own end row says 'auto' in its what column, and a word the host
// sent to an agent is a resume row with the word's title
const ended = (agent: string, at: number, plan: string, steps: string, words: string) => row('end', String(at), SESSION, agent, plan, steps, 'auto', '-', words)
const resumed = (agent: string, at: number, plan: string, title: string, what = 'resumed', steps = '-') => row('resume', String(at), SESSION, agent, plan, steps, what, '-', title)
const GONE_PLAN = '20261216-tester-hand-over'
const NEW_PLAN = '20261217-tester-read-count'
const AGENT = idOf(1)
// the whole way of the pane, with the plans that are over and how the app stands
const paneOf = (rows: string[], how: { now: number; over?: string[]; seen?: LeadSeen | null; behind?: string; say?: (text: string) => string }) => {
  const now = how.now * 1000
  const isOver = (plan: string) => (how.over ?? []).includes(plan)
  const seen = how.seen ?? null
  const look = facts(how.now, how.say)
  const settled = leadSettle(leadTemp(leadTrue(leadWorkers(leadRealRows(leadRows(rows.join('\n'), [SESSION]))), { seen, now, own: [SESSION], signals: [] }), { seen, now }), { stagesOf: look.stagesOf, signals: [], now, isOver })
  const state = leadUnknown(leadKept(settled, { now, isOver }), { seen, now })

  return { state, view: leadView(state, { ...look, titleOf: plan => (plan === NEW_PLAN ? '읽은 글 세기 — 읽은 것은 읽음' : look.titleOf(plan)), signals: [], behind: how.behind ?? '' }) }
}

test('lead T77 끝났거나 보관된 계획의 일은, 맡은 에이전트가 끝났으면 사라진다 — 아직 열린 일은 끝내지 못함으로 남는다', () => {
  const rows = [row('launch', '1797313000', SESSION, AGENT, GONE_PLAN, '7', '계획 보관', '-', 'auto'), ended(AGENT, 1797313246, GONE_PLAN, '7', '보관을 마쳤습니다.')]
  const late = 1797313246 + 11 * 60
  // archived: the pane has no step of it any more — once its plan is over there is nothing to give again
  const gone = paneOf(rows, { now: late, over: [GONE_PLAN] })
  expect([gone.view.cards, gone.view.done]).toEqual([[], []])
  // said to be done, with steps the pane still has
  const six = [row('launch', '1797313000', SESSION, AGENT, SIX_PLAN, '2', '둘째 글', '-', 'auto'), ended(AGENT, 1797313246, SIX_PLAN, '2', '마쳤습니다.')]
  expect(paneOf(six, { now: late, over: [SIX_PLAN] }).view.cards).toEqual([])
  // an end nobody wrote down, or one that came after the agent's report: over too
  const reported = [rows[0] ?? '', row('report', '1797313200', SESSION, AGENT, GONE_PLAN, '7', '-', 'a.svg', '-'), rows[1] ?? '']
  expect(paneOf(reported, { now: late, over: [GONE_PLAN] }).view.cards).toEqual([])
  expect(paneOf(rows.slice(0, 1), { now: late, over: [GONE_PLAN], seen: agentsAre() }).view.cards).toEqual([])
  // given across two plans: one still open keeps it
  const both = [row('launch', '1797313000', SESSION, AGENT, GONE_PLAN, '-', '두 계획', '-', 'auto'), row('launch', '1797313001', SESSION, AGENT, SIX_PLAN, '-', '두 계획', '-', 'auto'), ended(AGENT, 1797313246, GONE_PLAN, '-', '멈춤')]
  expect(paneOf(both, { now: late, over: [GONE_PLAN] }).view.cards).toHaveLength(1)
  expect(paneOf(both, { now: late, over: [GONE_PLAN, SIX_PLAN] }).view.cards).toEqual([])

  // what is really left stays as it was: an open plan's step, a temp work that said it stopped, an agent still at work
  const cardOf = (one: ReturnType<typeof paneOf>) => one.view.cards.map(card => [card.time, card.rows.find(line => line.sub)?.sub ?? card.foot])
  expect(cardOf(paneOf(six, { now: late }))).toEqual([['끝내지 못함', '다시 맡겨야 함 · 에이전트의 마지막 말: 마쳤습니다.']])
  expect(cardOf(paneOf([temp(2, 1797313000, '화면 보기'), ended(idOf(2), 1797313246, TEMP, '-', '화면 조작이 필요해 멈춤')], { now: late }))).toEqual([['1개 끝내지 못함', '에이전트의 마지막 말: 화면 조작이 필요해 멈춤']])
  expect(cardOf(paneOf(rows.slice(0, 1), { now: late, over: [GONE_PLAN], seen: agentsAre({ id: AGENT, status: 'running' }) }))).toEqual([['15분째', '받은 전달 0개 · 멈춘 적 없음']])
  // stopped before an act that needs the person's yes: not over, whatever its plan says
  expect(paneOf([rows[0] ?? '', row('stop', '1797313100', SESSION, AGENT, GONE_PLAN, '7', 'push', '-', '-')], { now: late, over: [GONE_PLAN] }).view.cards).toHaveLength(1)
})

test('lead T78 이어 시킨 말은 횟수와 글로 보이고, 다시 돈 뒤의 끝도 매번 읽는다', () => {
  const start = temp(1, 1797313000, '원인 찾기')
  const first = ended(AGENT, 1797313600, TEMP, '-', '원인을 찾음.')
  const again = resumed(AGENT, 1797314000, TEMP, '계획대로 만들기')
  // sent on after its end: at work again, even when the app cannot be asked
  const going = paneOf([start, first, again], { now: 1797314120 })
  expect(going.view.cards.map(card => [card.time, card.isBusy, card.link])).toEqual([['1명 하는 중', true, { tone: 'open', text: '이어서 전달 · 2분 전' }]])
  expect(going.view.cards[0]?.rows.filter(one => one.tag !== null).map(one => [one.tagText, one.name, one.label])).toEqual([['이어서', '계획대로 만들기', '하는 중']])
  expect(going.view.said).toEqual({ head: '이어 시킨 말 · 2분 전', text: '계획대로 만들기' })
  expect(going.view.host).toBe('이어서 → 에이전트에게만 넘김 · 임시 계획 · 12-16 (1)')

  // its next end closes that word; an end with no word before it (it woke by itself) is read too
  const second = ended(AGENT, 1797314600, TEMP, '-', '절반을 만듦.')
  const third = ended(AGENT, 1797315000, TEMP, '-', '다 만듦.')
  const worked = leadWorkers(leadRows([start, first, again, second, third].join('\n'), [SESSION])).workers[0]
  expect([worked?.status, worked?.endNote, worked?.startedAt, worked?.endedAt, worked?.isTaken]).toEqual(['ended', '다 만듦.', 1797313000_000, 1797315000_000, undefined])
  expect(worked?.forwards).toEqual([{ kind: 'more', at: 1797314000_000, note: '계획대로 만들기', doneAt: 1797314600_000 }])
  // the host's own word after that is still the host's: it took the result, and the agent's words stay
  const taken = leadWorkers(leadRows([start, first, again, second, row('end', '1797314600', SESSION, AGENT, TEMP, '-', '-', '-', '결과 받음')].join('\n'), [SESSION])).workers[0]
  expect([taken?.isTaken, taken?.endNote]).toEqual([true, '절반을 만듦.'])
  // sent while it runs: one word more, nothing restarted
  expect(leadWorkers(leadRows([start, resumed(AGENT, 1797313100, TEMP, '하나 더', 'queued')].join('\n'), [SESSION])).workers.map(one => [one.status, one.startedAt, one.forwards.length])).toEqual([['running', 1797313000_000, 1]])
  // stopped by hand after it was sent on, or gone with no word: what it said before is not this round's result
  expect(paneOf([start, first, again], { now: 1797314120, seen: agentsAre({ id: AGENT, status: 'killed' }) }).view.cards.map(card => card.time)).toEqual(['1개 끝내지 못함'])
  expect(paneOf([start, first, again], { now: 1797314120, seen: agentsAre() }).view.cards.map(card => card.time)).toEqual(['1개 끝 기록 없음'])

  // a plan's steps: the words stand in its flow, and the box counts them
  const six = (more: string[]) => paneOf([row('launch', '1797313873', SESSION, AGENT, SIX_PLAN, '1-3', '-', '-', 'auto'), ended(AGENT, 1797314000, SIX_PLAN, '1-3', '하나만 함.'), ...more], { now: 1797314200 }).view.cards[0]
  expect(six([resumed(AGENT, 1797314100, SIX_PLAN, '나머지도 하기', 'resumed', '1-3')])?.time).toBe('1분째')
  expect(six([resumed(AGENT, 1797314100, SIX_PLAN, '나머지도 하기', 'resumed', '1-3'), ended(AGENT, 1797314150, SIX_PLAN, '1-3', '둘까지 함.')])?.link.text).toBe('전달 1개 · 모두 끝')
  // a scope the host had closed and sent on: its box comes back
  const closed = leadWorkers(leadRows([row('launch', '1797313873', SESSION, AGENT, SIX_PLAN, '1-3', '-', '-', 'auto'), row('close', '1797314000', SESSION, AGENT, SIX_PLAN, '1-3', '-', '-', '-'), resumed(AGENT, 1797314100, SIX_PLAN, '한 번 더', 'resumed', '1-3')].join('\n'), [SESSION]))
  expect([closed.workers.map(one => [one.status, one.startedAt]), closed.finished]).toEqual([[['running', 1797313873_000]], []])
  // a row of an agent nobody launched says nothing
  expect(leadWorkers(leadRows([start, resumed(idOf(9), 1797313100, TEMP, '누구')].join('\n'), [SESSION]))).toEqual(leadWorkers(leadRows(start, [SESSION])))
})

test('lead T79 넘기는 명령으로 보낸 말은 한 번만 센다', () => {
  const launch = row('launch', '1797313873', SESSION, AGENT, SIX_PLAN, '1-3', '-', '-', 'auto')
  const passed = row('forward', '1797313931', SESSION, AGENT, SIX_PLAN, '1-3', 'add', '-', '넷째 글도 만들어 줘.')
  const sent = resumed(AGENT, 1797313932, SIX_PLAN, '넷째 글 더하기', 'routed', '1-3')
  const workers = (rows: string[]) => leadWorkers(leadRows(rows.join('\n'), [SESSION])).workers
  expect(workers([launch, passed, sent])).toEqual(workers([launch, passed]))
  // after an end it is at work again, and its next end does not close what only a finish row may close
  const again = workers([launch, ended(AGENT, 1797313900, SIX_PLAN, '1-3', '하나만 함.'), passed, sent])
  expect(again.map(one => [one.status, one.forwards.map(each => [each.kind, each.doneAt])])).toEqual([['running', [['add', null]]]])
  expect(workers([launch, passed, sent, ended(AGENT, 1797314000, SIX_PLAN, '1-3', '함.')])[0]?.forwards.map(one => one.doneAt)).toEqual([null])
})

const FOUR = ['계획 승인', '시험 고치기', '준비만 맡김', '실패 원인 찾기']
const MADE_ROWS = [
  temp(1, 1797313000, '거절 원인과 초안'),
  row('made', '1797313500', SESSION, AGENT, NEW_PLAN, '-', '-', '-', '-'),
  ended(AGENT, 1797313600, TEMP, '-', '원인을 찾음.'),
  ...FOUR.flatMap((title, i) => [resumed(AGENT, 1797314000 + i * 1000, TEMP, title), ended(AGENT, 1797314500 + i * 1000, TEMP, '-', `${i + 1}번째를 마침.`)]),
]
const MADE_END = 1797317500

test('lead T80 새 계획을 만든 임시 일은 그 계획이 열려 있는 하루 동안 한 줄로 남는다', () => {
  const HOUR = 3600
  const done = (rows: string[], hours: number, over: string[] = []) => paneOf(rows, { now: MADE_END + hours * HOUR, over }).view
  expect(done(MADE_ROWS, 23).cards).toEqual([])
  expect(done(MADE_ROWS, 23).done).toEqual([{ head: '✓ 거절 원인과 초안 · 끝남 · 1시간 15분 · 전달 4개', text: '새 계획: 읽은 글 세기' }])
  expect(done(MADE_ROWS, 24).done).toEqual([])
  expect(done(MADE_ROWS, 25).done).toEqual([])
  expect(done(MADE_ROWS, 1, [NEW_PLAN]).done).toEqual([])
  // work that wrote no plan is gone at once, as before
  expect(done(MADE_ROWS.filter(one => !one.startsWith('made')), 1).done).toEqual([])
  // nothing was sent: no count of none
  expect(done(MADE_ROWS.slice(0, 3), 1).done.map(one => one.head)).toEqual(['✓ 거절 원인과 초안 · 끝남 · 10분'])
  // several works in one temp plan: the line is the one that wrote the plan — its name, its time, its words
  const two = [...MADE_ROWS, temp(2, 1797313001, '다른 조사'), resumed(idOf(2), 1797313002, TEMP, '더 보기', 'queued'), ended(idOf(2), 1797318000, TEMP, '-', '다 봄.')]
  expect(done(two, 1).done).toEqual([{ head: '✓ 거절 원인과 초안 · 끝남 · 1시간 15분 · 전달 4개', text: '새 계획: 읽은 글 세기' }])
})

test('lead T81 뒤에서 도는 명령은 지휘 칸의 맨 위에 보인다', () => {
  const job = (title: string) => ({ id: title, title, kind: 'command' as const, startedAt: 0, changedAt: 0 })
  expect(leadBehind({ jobs: [], extra: 0 })).toBe('')
  expect(leadBehind({ jobs: [job('합치기부터 설치까지')], extra: 0 })).toBe('뒤에서 도는 명령 1개 · 하는 중 · 합치기부터 설치까지')
  expect(leadBehind({ jobs: [job('전체 시험'), job('빌드')], extra: 1 })).toBe('뒤에서 도는 명령 3개 · 하는 중 · 전체 시험 외 2개')

  const line = leadBehind({ jobs: [job('합치기부터 설치까지')], extra: 0 })
  for (const rows of [MADE_ROWS, EIGHT]) {
    const plain = paneOf(rows, { now: MADE_END + 60 }).view
    const withLine = paneOf(rows, { now: MADE_END + 60, behind: line }).view
    const drawn = leadSvg(withLine, 560)
    // the first line of the picture, over everything else; the rest stands lower by that line
    const texts = [...drawn.source.matchAll(/<text x="[^"]*" y="([^"]*)"[^>]*>([^<]*)</g)].map(found => ({ y: Number(found[1]), text: found[2] }))
    const top = texts.reduce((least, one) => (one.y < least.y ? one : least))
    expect(top.text).toBe(line)
    expect(drawn.height).toBeGreaterThan(leadSvg(plain, 560).height)
    expect(leadMoves(withLine)).toBe(true)
    // with none the picture is what it was
    expect(leadSvg(plain, 560).source).not.toContain('뒤에서 도는 명령')
  }
  // a long name takes a second line, and the picture stands lower by it
  const long = leadBehind({ jobs: [job('고친 커밋을 올리고 합치기부터 이 컴퓨터에 설치하는 것까지 처음부터 다시 실행')], extra: 0 })
  const tall = leadPlace(paneOf(MADE_ROWS, { now: MADE_END + 60, behind: long }).view, 400)
  const short = leadPlace(paneOf(MADE_ROWS, { now: MADE_END + 60, behind: '뒤에서 도는 명령 1개' }).view, 400)
  expect((tall.behind?.h ?? 0) - (short.behind?.h ?? 0)).toBe((tall.done?.y ?? 0) - (short.done?.y ?? 0))
  expect(tall.behind?.h ?? 0).toBeGreaterThan(short.behind?.h ?? 0)
  // alone, with no box and nothing over: the line by itself
  expect(leadSvg(paneOf([], { now: MADE_END, behind: line }).view, 560).source).toContain(line)
  expect(leadSvg(paneOf([], { now: MADE_END }).view, 560)).toEqual({ source: '', width: 0, height: 0 })
})

test('lead T82 새 글은 영어와 일본어에도 있다', () => {
  const ascii = (rows: string[]) => rows.map(one => FOUR.reduce((left, title, i) => left.replace(title, `word ${i}`), one).replace('거절 원인과 초안', 'draft').replace(/\d번째를 마침\.|원인을 찾음\./, 'done'))
  const job = (title: string) => ({ id: title, title, kind: 'command' as const, startedAt: 0, changedAt: 0 })
  for (const pack of [PACKS.english, PACKS.japanese]) {
    const say = toLang(pack ?? null)
    const views = [
      paneOf(ascii(MADE_ROWS), { now: MADE_END + 60, say, behind: leadBehind({ jobs: [job('release'), job('build')], extra: 0 }) }).view,
      paneOf(ascii(MADE_ROWS.slice(0, 3)), { now: MADE_END + 60, say, behind: leadBehind({ jobs: [job('release')], extra: 0 }) }).view,
      paneOf(ascii(MADE_ROWS.slice(0, 4)), { now: 1797314120, say }).view,
      paneOf(ascii(MADE_ROWS.slice(0, 4)), { now: 1797314010, say }).view,
    ]
    const texts = views.flatMap(view => [view.behind, view.said?.head ?? '', view.host, ...view.cards.flatMap(card => [card.name, card.time, card.link.text, ...card.rows.flatMap(one => [one.name, one.label, one.tagText])]), ...view.done.flatMap(one => [one.head, one.text])])
    expect(texts.map(text => text.split('읽은 글 세기').join('')).filter(text => /[가-힣]/.test(text))).toEqual([])
    expect(/[가-힣]/.test(say('뒤의 명령 1개 · 지금 도는 에이전트 없음 · 끝난 일 1개'))).toBe(false)
  }
})

test('lead T84 끝난 일은 상자 맨 아래 초록 한 줄로 접히고, 펼치면 다시 보인다', () => {
  const look = facts(1797314060)
  const plain = leadView(stateOf(2), look)
  const folded = leadView(stateOf(2), { ...look, doneLine: 'folded' as const })
  const open = leadView(stateOf(2), { ...look, doneLine: 'open' as const })
  const over = (card: { rows: { state: string }[] } | undefined) => (card?.rows ?? []).filter(one => one.state === 'done').length
  // without the fact the box is what it was
  expect(plain.cards[0]?.fold).toBeUndefined()
  expect(over(plain.cards[0])).toBeGreaterThan(0)
  const count = over(plain.cards[0])
  // folded: the over lines leave, what is still going on stays, the line says how many and names the newest
  expect(over(folded.cards[0])).toBe(0)
  expect(folded.cards[0]?.rows.length).toBe((plain.cards[0]?.rows.length ?? 0) - count)
  expect(folded.cards[0]?.fold?.head).toBe(`▸ 끝난 일 ${count}개`)
  expect(folded.cards[0]?.fold?.sub.startsWith('방금 끝남: ')).toBe(true)
  // open: every line is back, the line only counts and says ▾
  expect(open.cards[0]?.rows).toEqual(plain.cards[0]?.rows)
  expect(open.cards[0]?.fold).toMatchObject({ head: `▾ 끝난 일 ${count}개`, sub: '' })
  // the picture: shorter folded, and it draws the green line
  const drawn = leadSvg(folded, 400)
  const first = plain.cards[0]
  if (!first) throw new Error('no card')
  const lines = Array.from({ length: 12 }, (_, i) => ({ ...first.rows[0]!, step: i + 1, name: `단계 ${i + 1}`, state: 'done' as const }))
  const tall = leadSvg({ ...plain, cards: [{ ...first, rows: lines }] }, 400).height
  const short = leadSvg({ ...plain, cards: [{ ...first, rows: [], fold: { box: 'a', head: '▸ 끝난 일 12개', sub: '방금 끝남: 단계 12', count: 12 } }] }, 400).height
  expect(short).toBeLessThan(tall)
  expect(drawn.source).toContain(`>끝난 일 ${count}개<`)
  // a picture takes no press: it never draws the arrow, and leaves the line to the buttons where they stand
  expect(drawn.source).not.toMatch(/[▸▾]/)
  const bare = leadSvg(folded, 400, 'buttons')
  expect(bare.source).not.toContain(`끝난 일 ${count}개`)
  expect([bare.width, bare.height]).toEqual([drawn.width, drawn.height])
  // the button's words: the line's own, then only blanks, more than the line can hold (a blank is over 3 px wide)
  expect(leadFoldLabel('▸ 끝난 일 2개', 400).trim()).toBe('▸ 끝난 일 2개')
  expect((leadFoldLabel('▸ 끝난 일 2개', 400).length - '▸ 끝난 일 2개'.length) * 3).toBeGreaterThan(400)
  // each button stands where the picture would have drawn the line, one box wide or two side by side
  for (const [view, width] of [[folded, 400], [open, 400], [folded, 720], [open, 720]] as const) {
    const { source, width: wide } = leadSvg(view, width)
    const bands = [...source.matchAll(/<rect class="rw gn" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="(\d+)" rx="4"\/><text[^>]*>끝난 일/g)].map(found => found.slice(1).map(Number))
    const spots = leadFoldSpots(view, width)
    expect(spots.length).toBe(view.cards.filter(card => card.fold).length)
    expect(bands.length).toBe(spots.length)
    spots.forEach((spot, i) => {
      // the very green line: from its top to its foot (one line of the pane), from its left end to its right end
      expect([spot.left, spot.top, spot.wide, 20]).toEqual(bands[i] ?? [])
      expect([spot.left + spot.wide + spot.right, spot.top % 20]).toEqual([wide, 0])
    })
    // buttons at one height share one row, in order, and the row is as wide as the picture: none lies over another
    const rows = leadFoldRows(spots)
    expect(rows.flatMap(row => row.cells).length).toBe(spots.length)
    expect(new Set(rows.map(row => row.top)).size).toBe(rows.length)
    rows.forEach(row => {
      expect(row.cells.reduce((sum, cell) => sum + cell.gap + cell.spot.wide, row.rest)).toBe(wide)
      expect(row.cells.every(cell => cell.gap > 0)).toBe(true)
    })
  }
  expect(drawn.source).toContain('방금 끝남: ')
  // the words are in English and Japanese
  for (const key of ['▸ 끝난 일 {#0}개', '▾ 끝난 일 {#0}개', '끝난 일 {#0}개 펼치기', '끝난 일 {#0}개 모두 펼치기', '끝난 일 {#0}개 접기', '방금 끝남: {0}']) expect(Object.keys(WORDS)).toContain(key)
})

test('lead T97 누른 상자만 펼쳐지고, 전부 여닫는 줄은 일부만 펼쳐졌을 때도 말이 되고, 옛 저장 값도 읽힌다', () => {
  const boxes = ['a', 'b', 'c']
  // one box alone, there and back
  expect(leadBoxPressed([], 'b', boxes)).toEqual(['b'])
  expect(leadBoxPressed(['b'], 'c', boxes)).toEqual(['b', 'c'])
  expect(leadBoxPressed(['b', 'c'], 'b', boxes)).toEqual(['c'])
  // what a version before kept: every box, or none — the first press writes the boxes by name
  expect([true, false].map(was => boxes.map(box => leadIsOpen(was, box)))).toEqual([[true, true, true], [false, false, false]])
  expect(leadBoxPressed(true, 'b', boxes)).toEqual(['a', 'c'])
  expect(leadBoxPressed(false, 'b', boxes)).toEqual(['b'])
  // a box that left the picture is not kept
  expect(leadBoxPressed(['gone', 'a'], 'b', boxes)).toEqual(['a', 'b'])
  // the line for all of them: opens what is still folded, and folds only when each is open
  expect([[], ['b'], boxes, true, false].map(was => leadAllLine(was, boxes, 7))).toEqual([
    { sign: '▸ ', text: '끝난 일 7개 펼치기' },
    { sign: '▸ ', text: '끝난 일 7개 모두 펼치기' },
    { sign: '▾ ', text: '끝난 일 7개 접기' },
    { sign: '▾ ', text: '끝난 일 7개 접기' },
    { sign: '▸ ', text: '끝난 일 7개 펼치기' },
  ])
  expect([[], ['b'], boxes, true, false].map(was => leadAllPressed(was, boxes))).toEqual([boxes, boxes, [], [], boxes])

  // two boxes of one name on one plan are still two, and only the one named opens
  const look = facts(1797314060)
  const state = stateOf(2)
  const twice = { ...state, workers: [...state.workers, ...state.workers.map(one => ({ ...one }))] }
  const names = leadView(twice, { ...look, doneLine: [] }).cards.flatMap(card => (card.fold ? [card.fold.box] : []))
  expect(names.length).toBeGreaterThan(1)
  expect(new Set(names).size).toBe(names.length)
  for (const name of names) {
    const cards = leadView(twice, { ...look, doneLine: [name] }).cards
    expect(cards.flatMap(card => (card.fold?.head.startsWith('▾') ? [card.fold.box] : []))).toEqual([name])
  }
})

test('lead T94 그림이 한도보다 길면 줄 사이에서 나뉘고, 나눈 조각에 모든 줄이 하나씩 그대로 있다', () => {
  const look = { ...facts(1797314060), doneLine: 'open' as const }
  const view = leadView(stateOf(2), look)
  const first = view.cards[0]
  if (!first) throw new Error('no card')
  const rowsOf = (card: number, count: number) => Array.from({ length: count }, (_, i) => ({ ...first.rows[0]!, tag: null, step: i + 1, name: `일감 ${card}-${i + 1}.`, state: 'done' as const }))
  const fold = (count: number) => ({ box: `box ${count}`, head: `▾ 끝난 일 ${count}개`, sub: '', count })
  const tall = { ...view, cards: [56, 13, 26, 83, 25, 150].map((count, i) => ({ ...first, rows: rowsOf(i, count), fold: fold(count) })) }
  for (const width of [300, 400, 700]) {
    const whole = leadSvg(tall, width, 'buttons')
    expect(whole.height).toBeGreaterThan(SVG_MAX_PX)
    const pieces = leadPieces(tall, width, 'buttons')
    expect(pieces.length).toBeGreaterThan(1)
    for (const piece of pieces) {
      expect(piece.height).toBeGreaterThan(0)
      expect(piece.height <= SVG_MAX_PX && piece.width <= SVG_MAX_PX && piece.source.length <= WHEEL_SOURCE_LIMIT).toBe(true)
      expect(piece.source).toContain(`height="${piece.height}" viewBox="0 ${piece.top} `)
    }
    // one under the other, with no gap and nothing twice
    expect(pieces.map(piece => piece.top)).toEqual(pieces.map((_, i) => pieces.slice(0, i).reduce((sum, one) => sum + one.height, 0)))
    expect(pieces.reduce((sum, one) => sum + one.height, 0)).toBe(whole.height)
    expect(pieces.flatMap(piece => piece.spots.map(spot => spot.top % 20)).every(one => one === 0)).toBe(true)
    const names = (source: string) => [...source.matchAll(/>(일감 \d+-\d+\.)</g)].map(found => found[1] ?? '')
    expect(names(whole.source).length).toBe(353)
    expect(pieces.flatMap(piece => names(piece.source))).toEqual(names(whole.source))
    expect(pieces.flatMap(piece => piece.spots.map(spot => [spot.card, spot.top + piece.top]))).toEqual(leadFoldSpots(tall, width).map(spot => [spot.card, spot.top]))
  }
  // a picture that fits is one piece, the very picture it was; none is none
  expect(leadPieces(view, 400).map(piece => piece.source)).toEqual([leadSvg(view, 400).source])
  expect(leadPieces({ ...view, behind: '', cards: [], done: [] }, 400)).toEqual([])
  // where no place is free it is cut at the limit, and it always ends
  expect(leadCuts(250, [{ top: 0, bottom: 40 }, { top: 40, bottom: 80 }, { top: 80, bottom: 120 }], 100)).toEqual([80, 180])
  expect([svgPx(0), svgPx(320), svgPx(99_999), wheelRoomOf(100_000)]).toEqual([1, 320, SVG_MAX_PX, SVG_MAX_PX])
})

test('lead T102 두 겹으로 그리면 글자는 멈춘 그림에만 있고, 분이 바뀌어도 움직이는 그림은 글자 하나 안 바뀐다', () => {
  // the example with a command left running: every kind of thing that moves is in it
  const at = (seconds: number) => leadView(stateOf(7), { ...facts(1797314030 + seconds), behind: '뒤에서 도는 명령 1개 · 하는 중 · 전체 시험' })
  const shapes = (text: string) => [...text.matchAll(/<(?:rect|circle) class="(?:go [^"]*|[^"]* (?:blink|beat))"[^>]*>/g)].map(found => found[0])
  for (const width of [300, 400, 700]) {
    const [piece, ...rest] = leadPieces(at(0), width, 'buttons')
    if (!piece) throw new Error('no picture')
    expect(rest).toEqual([])
    const whole = leadSvg(at(0), width, 'buttons').source
    expect(shapes(whole).length).toBeGreaterThan(3)
    // everything that moves, where it stood, and no word with it; the picture with the words has nothing that moves
    expect(shapes(piece.motion)).toEqual(shapes(whole))
    expect(piece.motion).not.toContain('<text')
    expect(piece.source).not.toMatch(/@keyframes|animation|class="go /)
    const words = (text: string) => text.match(/<text.*?<\/text>/g)
    expect(words(piece.source)).toEqual(words(whole))
    // a light at its lowest here and the rest of it there are as strong as the one light was
    const number = (text: string, rule: RegExp) => Number(rule.exec(text)?.[1])
    const amber = number(whole, /#lead \.am\{fill:[^;]+;fill-opacity:([\d.]+)/)
    const low = amber * number(piece.source, /#lead \.beat\{opacity:([\d.]+)/)
    const under = number(piece.motion, /#lead-motion \.am\{fill:[^;]+;fill-opacity:([\d.]+)/)
    expect(Math.abs(low + under * (1 - low) - amber)).toBeLessThan(0.001)

    // minutes and an hour later: other words, the very same moving picture
    for (const seconds of [60, 600, 3600]) {
      const [later] = leadPieces(at(seconds), width, 'buttons')
      expect(later?.source).not.toBe(piece.source)
      expect(later?.motion).toBe(piece.motion)
    }
  }
  // nothing moves: one still picture. A surface that lays nothing over keeps its one picture, with what moves in it
  const still = leadView(stateOf(), facts(1797314200))
  expect([leadMoves(still), ...leadPieces(still, 700, 'buttons').map(one => one.motion)]).toEqual([false, ''])
  expect(leadPieces(at(0), 700).map(one => [one.motion, one.source])).toEqual([['', leadSvg(at(0), 700).source]])
})

// ── work that is over leaves its line, and work that is not stays: ends that were never written, words sent on since ──

const linesOf = (view: { cards: { rows: { name: string; label: string }[] }[] }) => view.cards.flatMap(card => card.rows.map(one => [one.name, one.label]))
const LOOSE = '1797313000'
const loose = (n = 1, words = '소리 바꾸기') => row('launch', LOOSE, SESSION, idOf(n), SIX_PLAN, '-', words, '-', 'auto')

test('lead T86 끝난 에이전트를 깨운 말은 앞서 넘긴 말을 닫는다 — 끝 줄이 안 적혔어도', () => {
  const rows = [loose(), resumed(AGENT, 1797313100, SIX_PLAN, '첫째 말'), resumed(AGENT, 1797313200, SIX_PLAN, '둘째 말'), resumed(AGENT, 1797313300, SIX_PLAN, '셋째 말', 'queued')]
  const [mine] = leadWorkers(leadRows(rows.join('\n'), [SESSION])).workers
  // 'resumed' says the agent had ended; 'queued' says it was at work, and closes nothing
  expect(mine?.forwards.map(one => [one.note, one.doneAt])).toEqual([['첫째 말', 1797313200_000], ['둘째 말', null], ['셋째 말', null]])
  // what the host changed or took away is not a word that an end closes
  const changed = leadWorkers(leadRows([loose(), row('forward', '1797313050', SESSION, AGENT, SIX_PLAN, '-', 'change', '-', '이름 바꾸기'), resumed(AGENT, 1797313100, SIX_PLAN, '첫째 말')].join('\n'), [SESSION])).workers[0]
  expect(changed?.forwards.map(one => one.doneAt)).toEqual([null, null])
})

test('lead T87 제목 줄은 처음 끝난 때 닫힌다 — 다시 깨운 뒤에는 그 말이 하는 일이다', () => {
  const seen = agentsAre({ id: AGENT, status: 'running' })
  const first = ended(AGENT, 1797313600, SIX_PLAN, '-', '소리를 바꿈.')
  const again = resumed(AGENT, 1797314000, SIX_PLAN, '더 크게')
  expect(linesOf(paneOf([loose()], { now: 1797313100, seen }).view)).toEqual([['소리 바꾸기', '하는 중']])
  expect(linesOf(paneOf([loose(), resumed(AGENT, 1797313050, SIX_PLAN, '하나 더', 'queued')], { now: 1797313100, seen }).view)[0]).toEqual(['소리 바꾸기', '하는 중'])
  for (const rows of [[loose(), first, again], [loose(), again]]) expect(linesOf(paneOf(rows, { now: 1797314010, seen }).view)).toEqual([['소리 바꾸기', '끝'], ['더 크게', '하는 중']])
  // the same in a temp plan's box
  const boxed = paneOf([temp(1, 1797313000, '원인 찾기'), ended(AGENT, 1797313600, TEMP, '-', '찾음.'), resumed(AGENT, 1797314000, TEMP, '고치기')], { now: 1797314010, seen })
  expect(linesOf(boxed.view)).toEqual([['원인 찾기', '끝'], ['고치기', '하는 중']])
  expect(boxed.view.cards[0]?.time).toBe('1명 하는 중')
})

test('lead T88 임시 계획 상자의 줄은 그 에이전트의 상태를 따른다 — 하나가 일해도 다른 에이전트의 말은 하는 중이 아니다', () => {
  const rows = [temp(1, 1797313000, '일 하나'), temp(2, 1797313001, '일 둘'), resumed(idOf(1), 1797313100, TEMP, '하나에게 한 말', 'queued'), resumed(idOf(2), 1797313101, TEMP, '둘에게 한 말', 'queued')]
  const lines = linesOf(paneOf(rows, { now: 1797313900, seen: agentsAre({ id: idOf(1), status: 'running' }, { id: idOf(2), status: 'killed' }) }).view)
  expect(lines).toEqual([['일 하나', '하는 중'], ['일 둘', '끝내지 못함'], ['하나에게 한 말', '하는 중'], ['둘에게 한 말', '대기']])
})

test('lead T89 앱이 끝났다고 하는데 끝 줄이 없으면 끝 · 기록 못 남김이다 — 실패 · 강제 종료 · 모르는 것은 그대로 남는다', () => {
  const AT = 1797314000
  const rows = [loose(), resumed(AGENT, 1797313100, SIX_PLAN, '첫째 말', 'queued')]
  const seenAs = (status: string, overAt?: number): LeadSeen => ({ agents: [{ id: AGENT, status, ...(overAt === undefined ? {} : { overAt: overAt * 1000 }) }], sessions: [] })
  const done = paneOf(rows, { now: AT + 60, seen: seenAs('completed', AT) })
  expect(done.view.cards.map(card => [card.time, card.foot.includes('다시 맡겨야 함'), card.foot.includes('끝 보고 없이 끝남')])).toEqual([['끝 · 기록 못 남김', false, false]])
  expect(linesOf(done.view).map(one => one[1])).toEqual(['끝', '끝'])
  // the hook may still be at its check: the record is on its way
  expect(paneOf(rows, { now: AT + 14, seen: seenAs('completed', AT) }).view.cards.map(card => card.time)).toEqual(['끝 · 기록 남기는 중'])
  // a step still open and no word from the agent: not finished, whatever the app says of its agent
  const stepped = paneOf([row('launch', LOOSE, SESSION, AGENT, SIX_PLAN, '1-3', '-', '-', 'auto')], { now: AT + 60, seen: seenAs('completed', AT) })
  expect(stepped.view.cards.map(card => [card.time, card.foot.includes('끝 보고 없이 끝남')])).toEqual([['끝내지 못함', true]])
  // a while later it is a finished scope like any other
  expect(paneOf(rows, { now: AT + 700, seen: seenAs('completed', AT) }).view.cards).toEqual([])
  // nothing is closed for an agent that failed, was stopped, or that the app says nothing about — the last one is not
  // said to have stopped short
  for (const seen of [seenAs('failed', AT), seenAs('killed', AT), agentsAre()])
    for (const now of [AT + 60, AT + 700]) {
      const { view } = paneOf(rows, { now, seen })
      expect(view.cards.map(card => [card.time, card.foot])).toEqual([seen.agents.length > 0 ? ['끝내지 못함', '다시 맡겨야 함 · 끝 보고 없이 끝남'] : ['끝 기록 없음', '']])
      expect(linesOf(view).map(one => one[1])).toEqual(['대기', '대기'])
    }
  // an end the app told before the newest word is not that word's end
  expect(paneOf(rows, { now: 1797313110, seen: seenAs('completed', 1797313050) }).state.workers.map(one => one.status)).toEqual(['starting'])
  // in a temp plan's box: said for a while, then gone
  const boxed = (now: number) => paneOf([temp(1, 1797313000, '원인 찾기')], { now, seen: seenAs('completed', AT) }).view
  expect([boxed(AT + 60).cards.map(card => card.time), linesOf(boxed(AT + 60))]).toEqual([['끝 · 기록 못 남김'], [['원인 찾기', '끝 · 기록 못 남김']]])
  expect(boxed(AT + 700).cards).toEqual([])
})

test('lead T90 앱이 목록에서 뺀 에이전트도 마지막으로 들은 끝을 기억한다', () => {
  const at = (n: number) => n * 1000
  const first = leadSeenKept(null, agentsAre({ id: idOf(1), status: 'running' }, { id: idOf(2), status: 'completed' }, { id: idOf(3), status: 'killed' }), at(100))
  expect(first?.agents).toEqual([{ id: idOf(1), status: 'running' }, { id: idOf(2), status: 'completed', overAt: at(100) }, { id: idOf(3), status: 'killed', overAt: at(100) }])
  // gone from the list: what was said stays, with the time it was first seen. A running one that is gone is not kept
  const second = leadSeenKept(first, agentsAre({ id: idOf(3), status: 'killed' }), at(200))
  expect(second?.agents).toEqual([{ id: idOf(2), status: 'completed', overAt: at(100) }, { id: idOf(3), status: 'killed', overAt: at(100) }])
  // woken again: it is what the app says now, and its next end has its own time
  const third = leadSeenKept(second, agentsAre({ id: idOf(2), status: 'running' }), at(300))
  expect(third?.agents.find(one => one.id === idOf(2))).toEqual({ id: idOf(2), status: 'running' })
  expect(leadSeenKept(third, agentsAre({ id: idOf(2), status: 'completed' }), at(400))?.agents.find(one => one.id === idOf(2))?.overAt).toBe(at(400))
  expect(leadSeenKept(first, null, at(500))).toBe(null)
  // over the mirror it travels too
  expect(parseLeadSeen(JSON.parse(JSON.stringify(first)))).toEqual(first)
})

test('lead T91 장부의 끝만 읽어도 거기 나오는 에이전트의 시작 줄은 함께 읽는다', () => {
  const filler = Array.from({ length: 40 }, (_, i) => row('launch', String(1797313100 + i), SESSION, `b${i}`, SIX_PLAN, '-', '채우는 일', '-', 'auto'))
  const whole = [loose(1, '옛 시작'), loose(), row('made', '1797313010', SESSION, AGENT, NEW_PLAN, '-', '-', '-', '-'), ended(AGENT, 1797313020, SIX_PLAN, '-', '함.'), loose(2, '나오지 않는 일'), ...filler, resumed(AGENT, 1797314000, SIX_PLAN, '더 크게'), ''].join('\n')
  const cut = leadLedgerEnd(whole, 400)
  expect(cut.length).toBeLessThan(whole.length)
  expect(cut.split('\n').slice(0, 2)).toEqual([loose(), row('made', '1797313010', SESSION, AGENT, NEW_PLAN, '-', '-', '-', '-')])
  expect(cut).not.toContain('나오지 않는 일')
  // so an agent that is in the ledger is never one that no row names
  const { state } = paneOf(cut.split('\n'), { now: 1797314010, seen: agentsAre({ id: AGENT, status: 'running', what: '소리 바꾸기' }) })
  expect([state.unknown, state.workers.filter(one => one.agent === AGENT).map(one => one.status)]).toEqual([undefined, ['running']])
  expect(leadLedgerEnd(whole, whole.length)).toBe(whole)
})

test('lead T92 사람의 답을 기다리며 끝난 일은 시간이 지나도 숨기지 않는다', () => {
  const asks = ['두 가지를 만들었습니다. 어느 쪽으로 할까요?', '다 만들었습니다. 올릴지 정해 주세요.', '올리려면 허가가 필요합니다.']
  for (const words of asks) {
    const { view } = paneOf([loose(), ended(AGENT, 1797313600, SIX_PLAN, '-', words)], { now: 1797313600 + 3600 })
    expect(view.cards.map(card => [card.time, card.foot])).toEqual([['답을 기다림', `에이전트의 마지막 말: ${words}`]])
    const boxed = paneOf([temp(1, 1797313000, '원인 찾기'), ended(AGENT, 1797313600, TEMP, '-', words)], { now: 1797313600 + 3600 }).view
    expect([boxed.cards.map(card => card.time), linesOf(boxed)]).toEqual([['답을 기다림'], [['원인 찾기', '답을 기다림']]])
  }
  // a stop in a later sentence is about something on the way; "could not" in the first one is the result
  const later = (words: string) => paneOf([loose(), ended(AGENT, 1797313600, SIX_PLAN, '-', words)], { now: 1797313600 + 3600 }).view.cards.map(card => card.time)
  expect(later('소리를 바꿨습니다. 처음에는 도구가 막혀 다른 길로 했습니다. 실패 0')).toEqual([])
  expect(later('소리는 아직 바꾸지 못했습니다. 나머지는 했습니다.')).toEqual(['끝내지 못함'])
})

test('lead T93 한 차례에 넘긴 말은 가장 새것이 하는 일이고, 앞의 말은 몇 개인지 한 줄이다 — 펼치면 다 보인다', () => {
  const rows = [loose(), ended(AGENT, 1797313600, SIX_PLAN, '-', '함.'), resumed(AGENT, 1797313700, SIX_PLAN, '말 하나'), resumed(AGENT, 1797313701, SIX_PLAN, '말 둘', 'queued'), resumed(AGENT, 1797313702, SIX_PLAN, '말 셋', 'queued')]
  const { state } = paneOf(rows, { now: 1797313800, seen: agentsAre({ id: AGENT, status: 'running' }) })
  const look = (doneLine: 'folded' | 'open') => linesOf(leadView(state, { ...facts(1797313800), signals: [], doneLine }))
  expect(look('folded')).toEqual([['앞서 넘긴 말 2개', '같은 차례'], ['말 셋', '하는 중']])
  expect(look('open')).toEqual([['소리 바꾸기', '끝'], ['말 하나', '하는 중'], ['말 둘', '하는 중'], ['말 셋', '하는 중']])
  for (const pack of [PACKS.english, PACKS.japanese]) for (const text of ['끝 · 기록 못 남김', '끝 · 기록 남기는 중','답을 기다림', '앞서 넘긴 말 2개', '같은 차례']) expect([text, /[가-힣]/.test(toLang(pack ?? null)(text))]).toEqual([text, false])
})

// ── an end nobody wrote down, and what an agent that was sent on goes by ──

test('lead T94 끝 줄도 앱의 답도 없으면 끝 기록 없음이라고만 말한다 — 끝내지 못함과 따로 센다', () => {
  const lost = paneOf([temp(1, 1797313000, '원인 찾기')], { now: 1797313600, seen: agentsAre() }).view
  expect([lost.cards.map(card => [card.time, card.foot]), linesOf(lost), lost.cards[0]?.rows[0]?.sub]).toEqual([[['1개 끝 기록 없음', '']], [['원인 찾기', '끝 기록 없음']], undefined])
  // one that was stopped is what the box says first; each line keeps its own word
  const both = paneOf([temp(1, 1797313000, '원인 찾기'), temp(2, 1797313001, '그림 만들기')], { now: 1797313600, seen: agentsAre({ id: idOf(2), status: 'killed' }) }).view
  expect([both.cards.map(card => card.time), linesOf(both).map(one => one[1]).sort()]).toEqual([['1개 끝내지 못함'], ['끝 기록 없음', '끝내지 못함']])
  // it is never hidden as finished, and the words of the other languages exist
  expect(paneOf([temp(1, 1797313000, '원인 찾기')], { now: 1797313000 + 7200, seen: agentsAre() }).view.cards).toHaveLength(1)
  for (const pack of [PACKS.english, PACKS.japanese]) for (const text of ['끝 기록 없음', '2개 끝 기록 없음']) expect([text, /[가-힣]/.test(toLang(pack ?? null)(text))]).toEqual([text, false])
})

test('lead T95 다시 깨운 에이전트가 멈추면 마지막에 시킨 말의 줄이 그 상태를 말하고, 까닭은 바로 그 줄 밑에 있다', () => {
  const first = [temp(1, 1797313000, '원인 찾기'), ended(AGENT, 1797313600, TEMP, '-', '찾음.'), resumed(AGENT, 1797314000, TEMP, '고치기')]
  const made = row('made', '1797314050', SESSION, AGENT, NEW_PLAN, '-', '-', '-', '-')
  const lost = paneOf(first, { now: 1797314600, seen: agentsAre() }).view
  expect(linesOf(lost)).toEqual([['원인 찾기', '끝'], ['고치기', '끝 기록 없음']])
  const short = paneOf([...first, made, ended(AGENT, 1797314300, TEMP, '-', '화면 조작이 필요해 멈춤')], { now: 1797314600, seen: agentsAre() }).view
  const words = '에이전트의 마지막 말: 화면 조작이 필요해 멈춤'
  expect(short.cards[0]?.rows.filter(one => one.sub).map(one => [one.name, one.sub])).toEqual([['고치기', words]])
  // drawn once, under its own line
  const { source } = leadSvg(short, 400)
  expect([count(source, '에이전트의 마지막 말'), source.indexOf('>고치기<') < source.indexOf('에이전트의 마지막 말')]).toEqual([1, true])
  // the same for work of a plan with no step numbers
  const plain = paneOf([loose(), ended(AGENT, 1797313600, SIX_PLAN, '-', '함.'), resumed(AGENT, 1797314000, SIX_PLAN, '더 크게')], { now: 1797314600, seen: agentsAre() }).view
  expect([plain.cards.map(card => card.time), linesOf(plain).map(one => one[0])]).toEqual([['끝 기록 없음'], ['소리 바꾸기', '더 크게']])
})

test('lead T96 시간은 이번에 시킨 일의 시작부터 센다', () => {
  const seen = agentsAre({ id: AGENT, status: 'running' })
  const rows = [loose(), ended(AGENT, 1797313600, SIX_PLAN, '-', '함.'), resumed(AGENT, 1797320000, SIX_PLAN, '더 크게')]
  const timeOf = (list: string[], now: number) => paneOf(list, { now, seen }).view.cards[0]?.time
  expect(timeOf(rows, 1797320300)).toBe('5분째')
  // a word added while it runs does not start the count again; one never woken counts from its launch
  expect(timeOf([...rows, resumed(AGENT, 1797320240, SIX_PLAN, '하나 더', 'queued')], 1797320300)).toBe('5분째')
  expect(timeOf([loose()], 1797313300)).toBe('5분째')
})

// ── only work that is done is closed ──

const OPEN_WORDS: [string, string, string][] = [
  ['앞의 두 장을 넣었습니다. 나머지는 아직입니다.', 'left', '끝내지 못함'],
  ['아직 끝난 것이 아닙니다.', 'left', '끝내지 못함'],
  ['절반만 했습니다. 표가 남았습니다.', 'left', '끝내지 못함'],
  ['녹화가 뒤에서 돌고 있습니다.', 'wait', '아직 기다리는 중'],
  ['빌드가 끝나기를 기다리는 중입니다.', 'wait', '아직 기다리는 중'],
  ['안 셋을 그렸습니다. 어느 안으로 할지 정해 주세요.', 'ask', '답을 기다림'],
  ['안 셋을 그렸습니다. 사용자가 골라야 합니다.', 'ask', '답을 기다림'],
  ['다 만들었습니다. 올려도 되는지 알려 주시면 올리겠습니다.', 'ask', '답을 기다림'],
  // "nothing" with a condition, or beside a part that is left, is not finished
  ['녹화가 끝날 때까지 할 일은 없습니다.', 'wait', '아직 기다리는 중'],
  ['소리 말고는 남은 일이 없습니다.', 'left', '끝내지 못함'],
  ['막힌 것은 없습니다. 나머지는 아직입니다.', 'left', '끝내지 못함'],
  // a check, a test, the server or a release that is left is left too
  ['화면 쪽은 남은 일이 없습니다. 서버 쪽은 남았습니다.', 'left', '끝내지 못함'],
  ['고쳤습니다. 시험이 남았습니다.', 'left', '끝내지 못함'],
  ['고쳤습니다. 배포는 아직 남아있습니다.', 'left', '끝내지 못함'],
  ['고쳤습니다. 남은 건 배포입니다.', 'left', '끝내지 못함'],
  ['고쳤습니다. 남은 단계는 시험입니다.', 'left', '끝내지 못함'],
  ['고쳤습니다. 시험 기록 정리가 남았습니다.', 'left', '끝내지 못함'],
  ['시험을 돌리지 못했습니다.', 'left', '끝내지 못함'],
  ['고쳤습니다. 결정 필요.', 'ask', '답을 기다림'],
  ['넣었습니다. 서버 쪽은 못 했습니다.', 'left', '끝내지 못함'],
]
const DONE_WORDS = ['그림 셋을 넣고 화면으로 확인했습니다. 배포는 아직 하지 않았습니다.', '막혔던 곳을 풀고 끝냈습니다.', '남아 있던 옛 이름을 모두 바꿨습니다.', '표를 고쳤습니다. 시험 0개 실패.',
  '표를 고쳤습니다. 남은 일은 없습니다.', '다 했습니다. 남은 것 없음.', '더 할 일은 없습니다.', '기다리는 것은 없습니다. 끝났습니다.', '아직 남은 일이 없고 표도 맞습니다.', '다 넣었습니다. 결정이 필요한 것은 없습니다.', '고쳤습니다. 서버에는 아직 올리지 않았습니다.', '고쳤습니다. 시험 결과가 폴더에 남아 있습니다.','옛 이름이 남았던 표를 고치고 확인했습니다.', 'All done. Nothing remains.']

test('lead T98 남았다 · 기다린다 · 정해 달라로 끝난 일은 완료로 닫히지 않고, 마친 일은 닫힌다', () => {
  for (const [words, kind, time] of OPEN_WORDS) {
    expect([words, leadSaid(words)]).toEqual([words, kind])
    const boxed = paneOf([temp(1, 1797313000, '원인 찾기'), ended(AGENT, 1797313600, TEMP, '-', words)], { now: 1797313600 + 3600 })
    expect([words, linesOf(boxed.view), boxed.state.finished]).toEqual([words, [['원인 찾기', time]], []])
    expect(paneOf([loose(), ended(AGENT, 1797313600, SIX_PLAN, '-', words)], { now: 1797313600 + 3600 }).view.cards.map(card => card.time)).toEqual([time])
    // answered, or come: it went on and finished, so it is over
    expect(paneOf([temp(1, 1797313000, '원인 찾기'), ended(AGENT, 1797313600, TEMP, '-', words), resumed(AGENT, 1797313700, TEMP, '첫 안으로'), ended(AGENT, 1797313900, TEMP, '-', '첫 안으로 마쳤습니다.')], { now: 1797313600 + 3600 }).view.cards).toEqual([])
  }
  for (const words of DONE_WORDS) {
    expect([words, leadSaid(words)]).toEqual([words, 'done'])
    expect(paneOf([temp(1, 1797313000, '원인 찾기'), ended(AGENT, 1797313600, TEMP, '-', words)], { now: 1797313600 + 3600 }).view.cards).toEqual([])
  }
  for (const pack of [PACKS.english, PACKS.japanese]) for (const text of ['아직 기다리는 중', '확인 기다림']) expect([text, /[가-힣]/.test(toLang(pack ?? null)(text))]).toEqual([text, false])
})

test('lead T101 단계 번호 없는 일은 말이 다 마친 말이 아니어도 하루 뒤에 내려간다 — 단계가 남은 일은 남는다', () => {
  const kept = (steps: string, now: number) => leadKept(leadWorkers(leadRows([row('launch', '1797313000', SESSION, AGENT, SIX_PLAN, steps, '표 고치기', '-', 'auto'), ended(AGENT, 1797313600, SIX_PLAN, steps, '절반만 했습니다.')].join('\n'), [SESSION])), { now: now * 1000, isOver: () => false }).workers.length
  expect([kept('-', 1797313600 + 80000), kept('-', 1797313600 + 90000), kept('2', 1797313600 + 90000)]).toEqual([1, 0, 1])
})

test('lead T99 끝 줄에 적힌 갈래(said:…)가 첫 줄의 말보다 먼저다, 다시 깨우면 지워진다', () => {
  const said = (kind: string, at = '1797313600') => row('end', at, SESSION, AGENT, TEMP, '-', 'auto', kind, '안 셋을 그렸습니다.')
  const first = temp(1, 1797313000, '안 그리기')
  const timeOf = (rows: string[]) => paneOf([first, ...rows], { now: 1797313600 + 3600 }).view.cards.map(card => card.time)
  expect([said('-'), said('said:ask'), said('said:wait'), said('said:left')].map(one => timeOf([one]))).toEqual([[], ['답을 기다림'], ['아직 기다리는 중'], ['1개 끝내지 못함']])
  expect(timeOf([said('said:ask'), said('-', '1797313900')])).toEqual([])
  expect(timeOf([said('said:ask'), resumed(AGENT, 1797313700, TEMP, '첫 안으로'), said('-', '1797313900')])).toEqual([])
})

test('lead T100 맡은 단계가 모두 끝일 때만 완료다 — 확인 기다림은 하루 동안 그렇게 보인다', () => {
  const rows = [row('launch', '1797313000', SESSION, AGENT, SIX_PLAN, '1-2', '-', '-', 'auto'), ended(AGENT, 1797313600, SIX_PLAN, '1-2', '둘 다 했습니다.')]
  const look = (second: Stage['state'], now: number) => {
    const known = { stagesOf: () => [stage('첫 글을 쓴다', 'done'), stage('둘째 글을 쓴다', second)], signals: [], now: now * 1000 }
    const state = leadSettle(leadWorkers(leadRows(rows.join('\n'), [SESSION])), known)

    return [leadView(state, { ...facts(now), ...known }).cards.map(card => [card.time, card.foot.includes('다시 맡겨야 함')]), state.finished.length]
  }
  expect(look('done', 1797314600)).toEqual([[], 1])
  expect(look('review', 1797314600)).toEqual([[['확인 기다림', false]], 0])
  expect(look('doing', 1797314600)).toEqual([[['끝내지 못함', true]], 0])
  expect(look('review', 1797313600 + 90000)).toEqual([[], 1])
})
