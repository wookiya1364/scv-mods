import { expect, test } from 'claude-code/testing'

import { currentPlanOf, leadPlanSlug, leadRows, leadView, leadWorkers, lineageText, offshootsOf, originLine, parsePlan, planLineage } from './model'
import { PACKS, toLang } from './lang'
import type { StepSignal } from '../types'

// A plan that comes out of a plan which goes on (came_from), the plans drawn as one family, and one worker the
// ledger names twice. The ledger rows below are a real lead ledger of one session, as SCV core wrote it: the host
// gave its agent a name and wrote a launch row under it ten seconds after core's hook had written the agent's own.

const SESSION = 'e60ed037-f089-435f-8044-7501575eaf24'
const SWAMP = '20261215-tester-second-redraw'
const CANYON = '20261215-tester-third-pattern'
const VILLAGE = '20261214-tester-first-ending'
const row = (...cells: string[]) => cells.join('\t')
const stateOf = (rows: string[], slugs: readonly string[] = [SWAMP, CANYON]) =>
  leadWorkers(leadRows(`${rows.join('\n')}\n`, [SESSION]).map(one => ({ ...one, plan: leadPlanSlug(slugs, one.plan) })))
const TITLES: Record<string, string> = { [SWAMP]: '둘째 그림 다시', [CANYON]: '셋째 무늬' }
const facts = (now: number) => ({ now: now * 1000, titleOf: (plan: string) => TITLES[plan] ?? plan, stagesOf: () => [], signals: [] })

const HOOK_ROW = row('launch', '1797347656', SESSION, 'a1b2c3d4e5f6a7b8c', CANYON, '4', '엔진 고침', '-', 'auto')
const HOST_ROW = row('launch', '1797347666', SESSION, 's3-canyon-engine', CANYON, '4', '-', '-', '엔진 고침 · 글 빼기')

test('lead T42 같은 범위를 두 번 적은 줄은 에이전트 하나다 — 상자 하나, 어느 이름의 줄이든 그 상자의 것', () => {
  const state = stateOf([HOOK_ROW, HOST_ROW])
  expect(state.workers.map(one => [one.agent, one.steps, one.status, one.aliases, one.note])).toEqual([['a1b2c3d4e5f6a7b8c', '4', 'running', ['s3-canyon-engine'], '엔진 고침 · 글 빼기']])
  expect(leadView(state, facts(1797347700)).cards.map(card => card.name)).toEqual(['에이전트 · 셋째 무늬'])
  expect(leadView(state, facts(1797347700)).host).toBe('에이전트 1명에게 단계를 맡김')

  // the host forwards under the name it gave, core's hook ends under the agent's id: both land on the one box
  const passed = stateOf([HOOK_ROW, HOST_ROW, row('forward', '1797347700', SESSION, 's3-canyon-engine', CANYON, '4', 'add', '-', '줄 하나 더')])
  expect(passed.workers.map(one => one.forwards.map(each => each.note))).toEqual([['줄 하나 더']])
  const ended = stateOf([HOOK_ROW, HOST_ROW, row('end', '1797347800', SESSION, 'a1b2c3d4e5f6a7b8c', CANYON, '4', '-', '-', 'auto')])
  expect(ended.workers.map(one => one.status)).toEqual(['ended'])
  const closed = stateOf([HOOK_ROW, HOST_ROW, row('report', '1797347800', SESSION, 's3-canyon-engine', CANYON, '4', '-', '-', '-'), row('close', '1797347810', SESSION, 's3-canyon-engine', CANYON, '4', '-', '-', '-')])
  expect(closed.workers).toEqual([])
  expect(closed.finished.map(one => [one.agent, one.steps])).toEqual([['a1b2c3d4e5f6a7b8c', '4']])

  // other steps given later, another plan, or a dedicated session beside an agent: two workers, two boxes
  // (other steps within a minute are the same launch, said right by the host — lead T61)
  expect(stateOf([HOOK_ROW, row('launch', '1797347866', SESSION, 'other', CANYON, '5', '-', '-', '-')]).workers.length).toBe(2)
  expect(stateOf([HOOK_ROW, row('launch', '1797347666', SESSION, 'other', SWAMP, '4', '-', '-', '-')]).workers.length).toBe(2)
  expect(stateOf([HOOK_ROW, row('launch', '1797347666', SESSION, 'own-session', CANYON, '4', '-', '-', 'session')]).workers.length).toBe(2)
})

test('lead T43 장부에 짧게 적힌 계획 이름은 폴더 이름의 끝으로 찾고, 못 찾으면 맡긴 말이 상자의 이름이다', () => {
  expect(leadPlanSlug([SWAMP, CANYON], 'third-pattern')).toBe(CANYON)
  expect(leadPlanSlug([SWAMP, CANYON], CANYON)).toBe(CANYON)
  expect(leadPlanSlug([SWAMP, CANYON], 'gorge')).toBe('gorge')
  expect(leadPlanSlug([SWAMP, CANYON], 'anyon')).toBe('anyon')
  expect(leadPlanSlug([SWAMP, CANYON, '20261216-tester-third-pattern'], 'third-pattern')).toBe('third-pattern')
  expect(leadPlanSlug([SWAMP], '')).toBe('')

  const short = row('launch', '1797346508', SESSION, 'pattern-agent', 'third-pattern', '1,2,3', '-', '-', '새 계획 세우기 · 옛 패턴 조사')
  // the folder exists now: the box carries the plan's title
  expect(leadView(stateOf([short]), facts(1797346600)).cards.map(card => card.name)).toEqual(['에이전트 · 셋째 무늬'])
  // no plan has that name: what the launch said the agent is to do stands for it
  expect(leadView(stateOf([short], [SWAMP]), facts(1797346600)).cards.map(card => card.name)).toEqual(['에이전트 · 새 계획 세우기 · 옛 패턴 조사'])
  // a dedicated session: the kind first, so a long plan name is cut at its end
  const session = row('launch', '1797342936', SESSION, 's2-swamp-art', SWAMP, '4,6', '-', '-', 'session')
  const forward = row('forward', '1797346216', SESSION, 's2-swamp-art', SWAMP, '4,6', 'add', '-', '한 장 더')
  expect(leadView(stateOf([session, forward]), facts(1797346300)).cards.map(card => card.name)).toEqual(['전용 세션 · 둘째 그림 다시'])
  expect(leadView(stateOf([session, forward]), facts(1797346300)).host).toBe('추가 → 전용 세션에만 넘김 · 둘째 그림 다시')
})

const plan = (slug: string, title: string, status: string, more = '') =>
  parsePlan({ slug, planText: `---\ntitle: ${title}\nstatus: ${status}\n${more}---\n\n# ${title}\n\n## Suggested path\n\n1. 첫 단계 — 하는 일\n2. 둘째 단계 — 하는 일\n`, testsText: '' })
const signal = (name: string, step: number, state: StepSignal['state'], atSeconds: number): StepSignal => ({ plan: name, step, state, note: '', at: atSeconds * 1000 })

test('lead T44 나온 계획은 하던 계획의 자리를 뺏지 않고 그 아래에 이어진다 — 첫째 → 둘째 → 셋째', () => {
  const plans = [
    plan(VILLAGE, '끝은 처음으로', 'paused', `paused_by: ${SWAMP}\nresume_at: 13\n`),
    plan(SWAMP, '둘째 그림 다시', 'in_progress', `return_to: ${VILLAGE}\n`),
    plan(CANYON, '셋째 무늬', 'planned', `came_from: ${SWAMP}\n`),
  ]
  const signals = [signal(SWAMP, 3, 'done', 100), signal(CANYON, 1, 'doing', 200)]

  // the newest signal is the canyon plan's; with the trunk rule the swamp plan it came out of stays the one in hand
  expect(currentPlanOf(plans, signals)?.slug).toBe(CANYON)
  expect(currentPlanOf(plans, signals, true)).toEqual({ slug: SWAMP, title: '둘째 그림 다시', step: 3, at: 100_000 })
  // the plan it came out of has no signal here (another session reports it): its step is not known
  expect(currentPlanOf(plans, [signal(CANYON, 1, 'doing', 200)], true)).toEqual({ slug: SWAMP, title: '둘째 그림 다시', step: 0, at: 200_000 })
  // once the plan it came out of is over, the newer plan is the one in hand
  const later = [plans[0], { ...plan(SWAMP, '둘째 그림 다시', 'done'), isArchived: true }, plans[2]].flatMap(one => (one ? [one] : []))
  expect(currentPlanOf(later, signals, true)?.slug).toBe(CANYON)
  // a plan with no such record is not moved
  expect(currentPlanOf([plans[1], plan(CANYON, '셋째 무늬', 'planned')].flatMap(one => (one ? [one] : [])), signals, true)?.slug).toBe(CANYON)

  expect(originLine(plans[2] ?? plan('x', 'x', 'planned'), plans)).toBe('나온 곳: 둘째 그림 다시')
  expect(originLine(plans[1] ?? plan('x', 'x', 'planned'), plans)).toBe('')
  expect(offshootsOf(plans, SWAMP).map(one => one.slug)).toEqual([CANYON])
  expect(offshootsOf(plans, VILLAGE)).toEqual([])

  // the same three rows from any of the three plans; only the mark of the plan on screen moves
  const rows = planLineage(plans, CANYON)
  expect(rows.map(one => [one.slug, one.depth, one.link, one.isHere])).toEqual([
    [VILLAGE, 0, 'root', false],
    [SWAMP, 1, 'detour', false],
    [CANYON, 2, 'offshoot', true],
  ])
  expect(rows.map(lineageText)).toEqual(['멈춰 둠 · 끝은 처음으로', '└ 하는 중 · 둘째 그림 다시', '  └ 시작 전 · 갈라져 나옴 · 셋째 무늬'])
  const english = toLang(PACKS.english ?? null)
  expect(rows.map(row => english(lineageText(row)))).toEqual(['on hold · 끝은 처음으로', '└ ' + english('하는 중') + ' · 둘째 그림 다시', '  └ ' + english('시작 전') + ' · branched off · 셋째 무늬'])
  expect(planLineage(plans, VILLAGE).map(one => [one.slug, one.isHere])).toEqual([
    [VILLAGE, true],
    [SWAMP, false],
    [CANYON, false],
  ])
  // a plan that stands alone has no family to draw; a record that points at itself or in a ring ends
  expect(planLineage([plan('alone', '혼자', 'planned')], 'alone')).toEqual([])
  expect(planLineage(plans, 'nope')).toEqual([])
  const ring = [plan('a', 'A', 'planned', 'came_from: b\n'), plan('b', 'B', 'planned', 'came_from: a\n')]
  expect(planLineage(ring, 'a').length).toBe(2)
  expect(currentPlanOf(ring, [signal('a', 1, 'doing', 1)], true)?.slug).toBe('b')
})
