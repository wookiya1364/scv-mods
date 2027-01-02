import { expect, mock, test } from 'claude-code/testing'
import type { Engine, TestBody } from 'claude-code/testing'

import { STEP_TOOL, addedSplitOf, drawOutcome, failureLine, isPassDue, openAnswer, parsePlan, parsePlanOnce, planForPane, planStamp, progressNotes, sameValue } from './model'
import type { PaneDraws } from './model'

// The pane is drawn when it is asked for and says why when it cannot be; what did not change is not read, not parsed
// and not written again.

type On = Parameters<TestBody>[1]

const PANE = {
  plugin: 'scv-dashboard',
  component: 'Pane',
  requestId: 'scv-dashboard',
  surface: 'desktop',
  props: { title: 'SCV', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
} as const
const START = 1_800_000_000_000
const LONG_AGO = START - 86_400_000

type FileSeen = { text: string; mtimeMs?: number }
const planOf = (title: string) => `---\ntitle: ${title}\nstatus: in_progress\n---\n\n## Suggested path\n\n1. [x] 하나\n2. [~] 둘\n`
const kept = (text: string, mtimeMs: number | undefined = LONG_AGO): FileSeen => ({ text, mtimeMs })

// A project on a made-up disk: `files` by path under /work, its times and sizes given by the folder's listing.
const project = (on: On, files: Record<string, FileSeen>) => {
  const seen = { reads: [] as string[], writes: [] as string[], redraws: 0, opened: 0, sleeps: 0, asked: [] as string[] }
  const how = { isPlaced: true, hold: null as Promise<void> | null, onRedraw: null as (() => void) | null, isBroken: false }
  const store = new Map<string, unknown>([['scv-dashboard:more', true]])
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/u' : undefined }) as never)
  on('command.register', () => ({ value: { command: 'x' } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__scv-dashboard__${e.name}` } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }) as never)
  on('session.id', () => ({ value: 'local-id' }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('ui.open', () => {
    seen.opened += 1
    return { value: how.isPlaced ? { isPlaced: true } : { isPlaced: false, reason: 'no-surface' } } as never
  })
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.toast', () => ({ value: undefined }))
  on('ui.invalidate', () => {
    seen.redraws += 1
    how.onRedraw?.()
    return { value: undefined }
  })
  on('ui.notify', () => ({ value: { isSent: false, reason: 'no-surface' } }) as never)
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('state.set', (_, e, next) => {
    seen.writes.push(e.key)
    return next(e)
  })
  on('fs.list', (_, e) => {
    const under = Object.keys(files).filter(path => path.startsWith(`${e.path}/`)).map(path => path.slice(e.path.length + 1))
    const names = [...new Set(under.map(path => path.split('/')[0] ?? ''))]

    return {
      value: names.map(name => {
        const file = files[`${e.path}/${name}`]

        return file ? { name, kind: 'file' as const, size: file.text.length, isLink: false, ...(file.mtimeMs === undefined ? {} : { mtimeMs: file.mtimeMs }) } : { name, kind: 'dir' as const, size: 0, mtimeMs: LONG_AGO, isLink: false }
      }),
    } as never
  })
  on('fs.read', async (_, e) => {
    seen.reads.push(e.path)
    if (how.hold && e.path.endsWith('/INDEX.tsv')) await how.hold
    const file = files[e.path]

    return file ? { value: file.text } : ({ deny: `ENOENT ${e.path}` } as never)
  })

  return { seen, how, store }
}

const start = ($: Engine) => $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
const drawn = async ($: Engine) => JSON.stringify(await $.ui.render(PANE as never))
const typed = ($: Engine) => $.command.run({ command: 'scv-dashboard', args: '' } as never)
const BEAT = 3000

// ── the command and a screen that joins ──────────────────────────────────────

test('rest T1 명령을 치면 이미 열린 창도 새로 그리고, 그려졌을 때만 열렸다고 한다', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const { seen, how } = project(on, { '/work/scv/promote/a/PLAN.md': kept(planOf('첫 계획')) })
  await start($)
  await drawn($)
  const before = { ...seen }
  // the app's answer to 'draw it again': it asks for the drawing
  how.onRedraw = () => void $.ui.render(PANE as never)
  const asking = typed($) as Promise<{ text: string }>
  for (let i = 0; i < 10; i++) await clock.advance(100)
  const said = await asking
  expect(seen.opened).toBe(before.opened + 1)
  expect(seen.redraws).toBe(before.redraws + 1)
  expect(said.text).toContain('SCV dashboard is open. 이 세션을 다른 기기 앱에서 보려면')
})

test('rest T2 화면이 다시 붙으면 새로 그린다 — 휴대전화는 그대로', async ($, on) => {
  mock.clock(on, { now: START })
  const { seen } = project(on, { '/work/scv/promote/a/PLAN.md': kept(planOf('첫 계획')) })
  await start($)
  const before = { ...seen }
  await $.session.attach({ surface: 'desktop', clientId: 'app' } as never)
  expect([seen.opened - before.opened, seen.redraws - before.redraws]).toEqual([1, 1])
  await $.session.attach({ surface: 'mobile', clientId: 'phone' } as never)
  expect([seen.opened - before.opened, seen.redraws - before.redraws]).toEqual([1, 1])
})

test('rest T3 못 그렸으면 열렸다고 하지 않는다 — 자리 없음 · 청하지 않음', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const { how } = project(on, { '/work/scv/promote/a/PLAN.md': kept(planOf('첫 계획')) })
  await start($)
  how.isPlaced = false
  expect(((await typed($)) as { text: string }).text).toMatch(/^SCV dashboard is not drawn here \(no-surface\)\. 이 세션을/)
  how.isPlaced = true
  const asked = typed($) as Promise<{ text: string }>
  for (let i = 0; i < 31; i++) await clock.advance(100)
  expect((await asked).text).toMatch(/^SCV dashboard has a place but is not drawn yet\. 앱이 아직 그림을 받아 가지 않음\. 창이 비어 있으면 창을 닫고 \/scv-dashboard 를 다시 치세요\. 이 세션을/)
})

test('rest T3b 본 것을 다섯 가지로 정한다 — 열렸다는 말은 그려졌을 때 하나뿐', () => {
  const none: PaneDraws = { asked: 4, done: 3, failed: 1, failure: null }
  const of = (after: Partial<PaneDraws>, isPlaced = true) => drawOutcome({ isPlaced, before: none, after: { ...none, ...after } })
  expect(of({}, false)).toBe('unplaced')
  expect(of({})).toBe('unasked')
  expect(of({ asked: 5 })).toBe('waiting')
  expect(of({ asked: 5, done: 4 })).toBe('drawn')
  expect(of({ asked: 5, failed: 2 })).toBe('failed')
  // a drawing the engine refuses is counted as made and then as failed
  expect(of({ asked: 5, done: 4, failed: 2 })).toBe('failed')
  const says = (['drawn', 'unplaced', 'failed', 'waiting', 'unasked'] as const).map(outcome => openAnswer(outcome, { failure: { kind: 'timeout' } }))
  expect(says.filter(one => one.head.includes('is open')).length).toBe(1)
  expect(says[2]).toEqual({ head: 'SCV dashboard could not be drawn.', lines: ['그리는 데 너무 오래 걸림', "창의 '다시 그리기'를 눌러 보세요"] })
  expect(says[3]).toEqual({ head: 'SCV dashboard is still being drawn.', lines: ['3초 안에 다 그리지 못함', '잠시 뒤에도 창이 비어 있으면 /scv-dashboard 를 다시 치세요'] })
})

// ── a drawing that fails ─────────────────────────────────────────────────────

const breakPlans = (on: On, how: { isBroken: boolean }) =>
  on('state.get', (_, e, next) => {
    if (how.isBroken && e.key === 'snapshot') return { deny: 'cannot read /Users/someone/secret/plan.md' } as never

    return next(e)
  })

for (const [lang, words] of [
  ['korean', ['대시보드를 그리지 못함', '오류: ', '다시 그리기']],
  ['english', ['Could not draw the dashboard', 'Error: ', 'Draw again']],
  ['japanese', ['ダッシュボードを描けず', 'エラー: ', 'もう一度描く']],
] as const) {
  test(`rest T4 그리다 실패하면 창에 이유와 다시 그리기가 보인다 — ${lang}`, async ($, on) => {
    mock.clock(on, { now: START })
    const { seen, how } = project(on, {
      '/work/scv/promote/a/PLAN.md': kept(planOf('plan a')),
      '/work/scv/scv_settings.json': kept(JSON.stringify({ SCV_LANG: lang })),
    })
    breakPlans(on, how)
    await start($)
    expect(await drawn($)).toContain('plan a')
    how.isBroken = true
    const failed = await drawn($)
    for (const word of words) expect(failed).toContain(word)
    expect(failed).not.toContain('/Users/')
    expect(failed).not.toContain('someone')
    if (lang !== 'korean') expect(/[가-힣]/.test(failed)).toBe(false)
    const ui = await $.ui.mount(PANE as never)
    const before = seen.redraws
    how.isBroken = false
    await ui.press({ key: 'pane-draw-again' })
    expect(seen.redraws).toBe(before + 1)
    await ui.unmount()
    expect(await drawn($)).toContain('plan a')
  })
}

test('rest T4b 실패한 이유는 짧은 한 줄이고 이 컴퓨터의 경로를 담지 않는다', () => {
  expect(failureLine({ kind: 'timeout' })).toBe('그리는 데 너무 오래 걸림')
  expect(failureLine({ kind: 'throw' })).toBe('이유를 알 수 없음')
  expect(failureLine(null)).toBe('이유를 알 수 없음')
  expect(failureLine({ kind: 'throw', message: 'x is not a function\n    at /Users/a/b.ts:3' })).toBe('오류: x is not a function')
  expect(failureLine({ kind: 'throw', message: 'bad file:///Users/a/b/c.ts:3 and ~/x/y.md and C:\\\\Users\\\\a' })).not.toMatch(/Users|x\/y/)
  expect(failureLine({ kind: 'throw', message: 'a'.repeat(500) }).length).toBe('오류: '.length + 120)
  expect(failureLine({ kind: 'throw', message: 'props/children is missing' })).toBe('오류: props/children is missing')
})

// ── what did not change is not read again ────────────────────────────────────

const planReads = (reads: readonly string[]) => reads.filter(path => /\/(PLAN|TESTS)\.md$/.test(path))

test('rest T5 바뀌지 않은 계획은 다시 읽지 않는다 — 계획 12개, 새로 고침 5번', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const files = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [[`/work/scv/promote/p${i}/PLAN.md`, kept(planOf(`계획 ${i}`))], [`/work/scv/promote/p${i}/TESTS.md`, kept('# t\n')]]).flat())
  const { seen } = project(on, files)
  await start($)
  expect(planReads(seen.reads).length).toBe(24)
  seen.reads.length = 0
  for (let i = 0; i < 5; i++) await clock.advance(BEAT)
  expect(planReads(seen.reads)).toEqual([])
  expect(await drawn($)).toContain('계획 11')
})

// A plan with everything the pane reads, between sections and log lines it does not.
const FULL_PLAN = [
  '---', 'title: 긴 계획', 'status: paused', 'created_at: 2026-12-01', 'paused_by: 20261202-other', 'resume_at: 3', '---', '', '# 긴 계획', '',
  '## Summary', '', '창이 읽지 않는 글', '',
  '## 순수함수 · 파이프라인 (Pure functions & pipeline)', '', '| # | 단계 | 하는 일 | 받는 값 → 돌려주는 값 | 순수/부수효과 |', '|---|---|---|---|---|', '| 1 | `render` | 그린다 | 값 → 글 | 순수 |', '',
  '## Suggested path', '', '1. [x] 하나 — `render`', '2. 둘 — 만든다', '3. 셋', '4. 넷', '',
  '## Risks', '', '1. 단계가 아닌 줄', '',
  '## 변경 이력', '',
  '- **2026-12-01 진행** — 2단계 시작: 첫 글', '  - 요청: 아무 말', '  - 파일: a.ts, b.ts', '',
  '- **2026-12-01 추가** — 3단계 뒤에 새 단계', '',
  '- **2026-12-02 보류** — 다른 일 먼저', '  - 기록 시각: 1', '  - 이유: 급한 일', '',
  '- 굵지 않은 줄', '',
  '- **2026-12-03 진행** — 2단계 막힘: 답을 기다림', '  - 이유: 보류의 이유가 아님', '',
].join('\n')

test('rest T5b 계획 글의 합이 엔진의 한도를 넘어도 계획이 보이고 단계 보고를 받는다', async ($, on) => {
  mock.clock(on, { now: START })
  const log = `\n## 변경 이력\n\n- **2026-12-01 진행** — 2단계 시작: 글\n${`  - 파일: ${'x'.repeat(990)}\n`.repeat(500)}`
  const files = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`/work/scv/promote/p${i}/PLAN.md`, kept(planOf(`계획 ${i}`) + log)]))
  expect(Object.values(files).reduce((sum, file) => sum + file.text.length, 0)).toBeGreaterThan(4_194_304)
  project(on, files)
  await start($)
  const said = (await $.tool.call({ tool: STEP_TOOL, plan: 'p3', step: 2, state: 'doing' } as never)) as { result?: unknown; deny?: unknown }
  expect(String(said.result ?? said.deny)).toContain('기록함: p3 2단계 시작')
})

test('rest T5c 추린 계획 글은 창이 읽는 모든 것을 그대로 준다', () => {
  const read = (planText: string) => {
    const plan = parsePlan({ slug: 'p', planText, testsText: '' })

    return [plan, [...progressNotes(planText)], addedSplitOf(planText, plan.steps.length)]
  }
  const short = planForPane(FULL_PLAN)
  expect(read(short)).toEqual(read(FULL_PLAN))
  // the plan above does hold each of them, and what the pane never reads is gone
  expect(parsePlan({ slug: 'p', planText: short, testsText: '' })).toMatchObject({ status: 'paused', resumeAt: '3', pausedWhy: '급한 일', pipeline: [{ name: 'render' }] })
  expect(addedSplitOf(short, 4)).toEqual({ original: 3, added: 1 })
  for (const gone of ['창이 읽지 않는 글', '파일:', '요청:', '단계가 아닌 줄']) expect(short).not.toContain(gone)
})

test('rest T6 바뀐 계획은 다음 새로 고침에 보인다', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const at = '/work/scv/promote/a/PLAN.md'
  const files: Record<string, FileSeen> = { [at]: kept(planOf('가가가')) }
  project(on, files)
  await start($)
  const after = async (change: () => void) => {
    change()
    await clock.advance(BEAT)

    return drawn($)
  }
  expect(await drawn($)).toContain('가가가')
  // the text grew, and the time moved
  expect(await after(() => (files[at] = kept(planOf('나나나나'), LONG_AGO + 1000)))).toContain('나나나나')
  // the same size, the time alone moved
  expect(await after(() => (files[at] = kept(planOf('다다다다'), LONG_AGO + 2000)))).toContain('다다다다')
  // written just now, twice within the same time and with the same size
  const just = START + BEAT * 3 - 500
  expect(await after(() => (files[at] = kept(planOf('라라라라'), just)))).toContain('라라라라')
  expect(await after(() => (files[at] = kept(planOf('마마마마'), just)))).toContain('마마마마')
  // a disk that gives no time
  expect(await after(() => (files[at] = { text: planOf('바바바바') }))).toContain('바바바바')
  expect(await after(() => (files[at] = { text: planOf('사사사사') }))).toContain('사사사사')
  // a new plan, then that plan gone
  expect(await after(() => (files['/work/scv/promote/b/PLAN.md'] = kept(planOf('새 계획'))))).toContain('새 계획')
  expect(await after(() => void delete files['/work/scv/promote/b/PLAN.md'])).not.toContain('새 계획')
  // an approval time comes with the decision list alone: of two plans of one day, the one approved later comes first
  const sameDay = (title: string) => kept(`---\ntitle: ${title}\nstatus: planned\ncreated_at: 2026-12-17\n---\n\n## Suggested path\n\n1. 하나\n`)
  files['/work/scv/promote/c/PLAN.md'] = sameDay('계획 씨')
  files['/work/scv/promote/d/PLAN.md'] = sameDay('계획 디')
  const order = (text: string) => Math.sign(text.indexOf('12-17 · 계획 씨') - text.indexOf('12-17 · 계획 디'))
  const was = order(await after(() => undefined))
  const [late, early] = was < 0 ? ['계획 디', '계획 씨'] : ['계획 씨', '계획 디']
  const row = (title: string, time: string) => `decision\tk\tf\t0\t1\t2026-12-17 ${time}\t[adopted] ${title}\n`
  expect(order(await after(() => (files['/work/scv/INDEX.tsv'] = kept(row(early, '09:00') + row(late, '14:00')))))).toBe(-was)
})

test('rest T6b 폴더의 시각과 크기를 한 줄로 — 모르거나 방금 쓰였으면 다시 읽게 한다', () => {
  const file = (name: string, mtimeMs?: number, size?: number) => ({ name, ...(mtimeMs === undefined ? {} : { mtimeMs }), ...(size === undefined ? {} : { size }) })
  expect(planStamp([file('PLAN.md', 10, 5), file('TESTS.md', 20, 6), file('x.png', 9999, 1)], 10_000)).toBe('10:5|20:6|-')
  expect(planStamp([], 10_000)).toBeNull()
  expect(planStamp([file('TESTS.md', 20, 6)], 10_000)).toBeNull()
  expect(planStamp([file('PLAN.md', 0, 5)], 10_000)).toBeNull()
  expect(planStamp([file('PLAN.md', 10)], 10_000)).toBeNull()
  expect(planStamp([file('PLAN.md', 10, 5), file('TESTS.md', 8_001, 6)], 10_000)).toBeNull()
  expect(planStamp([file('PLAN.md', 10, 5), file('TESTS.md', 8_000, 6)], 10_000)).toBe('10:5|8000:6|-')
})

test('rest T7 같은 글은 다시 풀지 않고, 바뀐 글은 새로 푼다', () => {
  const file = { slug: 'once', planText: planOf('한 번'), testsText: '### T1. 하나\n', isArchived: false, createdAt: '2026-12-17 00:00' }
  const first = parsePlanOnce(file)
  expect(first).toEqual(parsePlan(file))
  expect(parsePlanOnce({ ...file }) === first).toBe(true)
  for (const changed of [{ planText: planOf('두 번') }, { testsText: '### T1. 둘\n' }, { isArchived: true }, { archivedAt: '2026-12-17' }, { createdAt: '2026-12-17 10:00' }]) {
    const next = parsePlanOnce({ ...file, ...changed })
    expect(next).toEqual(parsePlan({ ...file, ...changed }))
    expect(next === first).toBe(false)
  }
})

// ── at rest nothing is written, and refreshes do not pile up ─────────────────

test('rest T8 바뀐 것이 없으면 시계 말고는 아무 값도 쓰지 않는다', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const { seen } = project(on, { '/work/scv/promote/a/PLAN.md': kept(planOf('첫 계획')) })
  await start($)
  for (let i = 0; i < 2; i++) await clock.advance(BEAT)
  seen.writes.length = 0
  for (let i = 0; i < 3; i++) await clock.advance(BEAT)
  expect([...new Set(seen.writes)]).toEqual(['now'])
  expect(seen.writes.length).toBe(3)
})

test('rest T8c 사용 한도가 있어도 쉬는 동안은 시계만 쓴다 — 다른 세션이 새 값을 적었을 때만 한 번 바뀐다', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const { seen, store } = project(on, { '/work/scv/promote/a/PLAN.md': kept(planOf('첫 계획')) })
  const week = (percentUsed: number) => [{ kind: 'seven_day', percentUsed, resetsAt: new Date(START + 4 * 86_400_000).toISOString() }]
  on('session.usage', () => ({ value: { startedAt: START, context: { percent: 34 }, rateLimits: week(48) } }) as never)
  await start($)
  for (let i = 0; i < 2; i++) await clock.advance(BEAT)
  // a minute at rest: the shared reading is looked up again and again, and says the same
  seen.writes.length = 0
  for (let i = 0; i < 20; i++) await clock.advance(BEAT)
  expect([...new Set(seen.writes)]).toEqual(['now'])
  // another session heard a newer number: the two values on screen change once, and then it is still again
  store.set('usageShared', { at: START + 60_000, limits: week(59) })
  seen.writes.length = 0
  for (let i = 0; i < 20; i++) await clock.advance(BEAT)
  expect(seen.writes.filter(key => key !== 'now').sort()).toEqual(['limits', 'limitsHeard'])
})

test('rest T8b 같은 값인지 — 없는 칸과 undefined 는 같고, 순서와 형이 다르면 다르다', () => {
  expect(sameValue({ a: [1, { b: null }] }, { a: [1, { b: null }], c: undefined })).toBe(true)
  expect(sameValue({ a: 1, c: undefined }, { a: 1 })).toBe(true)
  expect(sameValue({ a: 1 }, { a: 1, b: null })).toBe(false)
  expect(sameValue([1, 2], [2, 1])).toBe(false)
  expect(sameValue([], {})).toBe(false)
  expect(sameValue(null, {})).toBe(false)
  expect(sameValue([1], [1, undefined])).toBe(false)
  expect(sameValue(Number.NaN, Number.NaN)).toBe(true)
})

test('rest T9 앞 회차가 도는 동안 타이머는 새 회차를 시작하지 않고, 사람이 부른 것은 돈다', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const { seen, how } = project(on, {
    '/work/scv/promote/a/PLAN.md': kept(planOf('첫 계획')),
    '/work/scv/scv_settings.json': kept(JSON.stringify({ SCV_LANG: 'korean', SCV_ASK_MODE: 'ends' })),
    '/home/u/.claude/plugins/installed_plugins.json': kept(JSON.stringify({ plugins: { 'scv@scv-claude-code': [{ scope: 'user', installPath: '/home/u/scv' }] } })),
  })
  await start($)
  const ui = await $.ui.mount(PANE as never)
  const passes = () => seen.reads.filter(path => path.endsWith('/scv/INDEX.tsv')).length
  let release = () => undefined as void
  how.hold = new Promise(resolve => (release = resolve))
  const before = passes()
  await clock.advance(BEAT)
  expect(passes() - before).toBe(1)
  for (let i = 0; i < 3; i++) await clock.advance(BEAT)
  expect(passes() - before).toBe(1)
  // a person's press reads the project at once, held timer or not
  const pressed = ui.press({ key: 'ask-mode-switch' })
  await clock.settle()
  expect(passes() - before).toBe(2)
  how.hold = null
  release()
  await pressed
  await clock.advance(BEAT)
  await clock.advance(BEAT)
  expect(passes() - before).toBeGreaterThan(2)
  await ui.unmount()
})

test('rest T9b 30초를 넘긴 회차는 멈춘 것으로 보고 새로 시작한다', () => {
  expect(isPassDue(null, 5)).toBe(true)
  expect(isPassDue(1000, 1000)).toBe(false)
  expect(isPassDue(1000, 30_999)).toBe(false)
  expect(isPassDue(1000, 31_000)).toBe(true)
})
