import { expect, mock, test } from 'claude-code/testing'
import type { Engine, TestBody } from 'claude-code/testing'

import { PACKS, toLang } from './lang'
import { deriveStages, headline, lineageText, lookRows, nextAction, parsePlan, pickerOptions, planForPane, planLineage, statusWords } from './model'

// A plan that is built but not looked at by a person is finished (status: done) and says so with `look: 2,3`. The pane
// shows those steps as awaiting a look and names every such plan in one list.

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
const BEAT = 3000

const LOG =
  '\n## 변경 이력\n\n- **2027-01-01 진행** — 1단계 끝: 표를 만듦\n\n- **2027-01-01 진행** — 2단계 확인 기다림: 옛 그림\n\n- **2027-01-02 진행** — 2단계 확인 기다림: 단추 색이 맞는지\n  - 기록 시각: 1\n\n- **2027-01-02 진행** — 3단계 확인 기다림: 소리 크기\n\n- **2027-01-02 완료** — 만들기 끝 · 사람 확인 전(2,3단계)\n'
const planOf = (title: string, status: string, head = '', log = LOG) =>
  `---\ntitle: ${title}\nstatus: ${status}\ncreated_at: 2027-01-01\n${head}---\n\n## Suggested path\n\n1. 표 만들기\n2. 단추 칠하기\n3. 소리 넣기\n${log}`
const read = (slug: string, planText: string, isArchived = false) => parsePlan({ slug, planText, testsText: '', isArchived })
const states = (planText: string, isArchived = false) => deriveStages(read('a', planText, isArchived)).stages.map(stage => stage.state)

// A project on a made-up disk: each plan's text by its folder name.
const project = (on: On, plans: Record<string, string>) => {
  const writes: string[] = []
  const files = Object.fromEntries(Object.entries(plans).map(([slug, text]) => [`/work/scv/promote/${slug}/PLAN.md`, text]))
  const store = new Map<string, unknown>([['scv-dashboard:more', true]])
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/u' : undefined }) as never)
  on('command.register', () => ({ value: { command: 'x' } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__scv-dashboard__${e.name}` } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }) as never)
  on('session.id', () => ({ value: 'local-id' }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.toast', () => ({ value: undefined }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.notify', () => ({ value: { isSent: false, reason: 'no-surface' } }) as never)
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('state.set', (_, e, next) => {
    writes.push(e.key)
    return next(e)
  })
  on('fs.list', (_, e) => {
    const under = Object.keys(files).filter(path => path.startsWith(`${e.path}/`)).map(path => path.slice(e.path.length + 1))

    return {
      value: [...new Set(under.map(path => path.split('/')[0] ?? ''))].map(name => {
        const text = files[`${e.path}/${name}`]

        return { name, kind: text === undefined ? ('dir' as const) : ('file' as const), size: text?.length ?? 0, mtimeMs: LONG_AGO, isLink: false }
      }),
    } as never
  })
  on('fs.read', (_, e) => {
    const text = files[e.path]

    return text === undefined ? ({ deny: `ENOENT ${e.path}` } as never) : { value: text }
  })

  return writes
}

const start = ($: Engine) => $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
const drawn = async ($: Engine, surface = 'desktop') => JSON.stringify(await $.ui.render({ ...PANE, surface } as never))

test('look T1 완료 계획의 look 단계만 확인 기다림으로 서고, 표시가 없으면 전과 같다', () => {
  expect(states(planOf('가', 'done', 'look: 2,3\n'))).toEqual(['done', 'review', 'review'])
  // no mark: every step is done, whatever its last line says, and the plan holds no new field
  expect(states(planOf('가', 'done'))).toEqual(['done', 'done', 'done'])
  expect('look' in read('a', planOf('가', 'done'))).toBe(false)
  // the mark counts only for a finished plan, and only for steps the plan has
  expect('look' in read('a', planOf('가', 'in_progress', 'look: 2,3\n'))).toBe(false)
  expect('look' in read('a', planOf('가', 'done', 'look: 2,3\n'), true)).toBe(false)
  expect(read('a', planOf('가', 'done', 'look: 3, 9, 2, 2\n')).look).toEqual([2, 3])
  expect('look' in read('a', planOf('가', 'done', 'look: 9\n'))).toBe(false)
  expect('look' in read('a', planOf('가', 'done', 'look:\n'))).toBe(false)
})

test('look T2 추린 계획 글에서도 표시와 볼 것이 남는다', () => {
  const whole = planOf('가', 'done', 'look: 2,3\n')
  const short = planForPane(whole)
  expect(short).not.toContain('기록 시각')
  expect(read('a', short)).toEqual(read('a', whole))
  expect(lookRows([read('a', short)]).rows).toEqual([{ slug: 'a', step: 1, text: '가 — 확인할 단계 2 · 3', look: '볼 것: 단추 색이 맞는지' }])
})

test('look T3 상태 · 한 줄 · 다음 할 일 · 목록의 말이 확인이 끝났다고 하지 않는다', () => {
  const [open, over] = [read('a', planOf('가', 'done', 'look: 2,3\n')), read('b', planOf('나', 'done'))]
  const say = (plan: typeof open) => {
    const { stages } = deriveStages(plan)

    return [statusWords(plan.status, stages), headline(stages, [], { kind: 'done' }, String, [], plan.look !== undefined), nextAction(plan.slug, plan.status, stages, []).text]
  }
  expect(say(open)).toEqual(['만들기 끝 · 사람 확인 전', '만들기 끝 · 사람 확인 전', '결과를 보고 대화창에서 맞는지, 고칠 것이 있는지 말하기'])
  expect(say(over)).toEqual(['끝남', '모든 단계 끝 · 막힘 없음 · 남은 단계 없음', '끝난 계획 — 할 일 없음'])
  expect(pickerOptions([open, over], 'a', null).map(one => one.label)).toEqual(['[확인 전] 01-01 · 가', '[완료] 01-01 · 나'])
  const family = planLineage([open, read('c', planOf('다', 'in_progress', 'came_from: a\n'))], 'c').map(lineageText)
  expect(family).toEqual(['사람 확인 전 · 가', '└ 하는 중 · 갈라져 나옴 · 다'])
})

test('look T4 계획이 아무리 많아도 다섯 줄까지만 이름을 대고 나머지는 센다', () => {
  const log = `\n## 변경 이력\n\n- **2027-01-02 진행** — 2단계 확인 기다림: ${'볼 것 '.repeat(200)}\n`
  const many = Array.from({ length: 300 }, (_, i) => read(`p${String(i).padStart(3, '0')}`, planOf('긴 이름 '.repeat(40), 'done', 'look: 2\n', log)))
  const list = lookRows([read('x', planOf('끝난 것', 'done')), ...many])
  expect([list.total, list.rows.length, list.more]).toEqual([300, 5, 295])
  expect(list.rows[0]?.slug).toBe('p299')
  expect(JSON.stringify(list).length).toBeLessThan(1200)
  expect(lookRows([read('x', planOf('끝난 것', 'done'))])).toEqual({ total: 0, rows: [], more: 0 })
  // a step with no word of what to look at still has its line
  expect(lookRows([read('y', planOf('말 없음', 'done', 'look: 1\n'))]).rows[0]?.look).toBe('')
})

test('look T5 창에 목록 한 곳이 서고, 누르면 그 계획의 그 단계로 간다', async ($, on) => {
  mock.clock(on, { now: START })
  project(on, { a: planOf('하는 일', 'in_progress', '', ''), b: planOf('단추 계획', 'done', 'look: 2,3\n'), c: planOf('끝난 계획', 'done') })
  await start($)
  // the editor surface draws a row and a button per step
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' } as never)
  const before = await drawn($, 'vscode')
  expect(before.split('직접 볼 것 — 계획 1개').length).toBe(2)
  expect(before).toContain('단추 계획 — 확인할 단계 2 · 3')
  expect(before).toContain('볼 것: 단추 색이 맞는지')
  expect(before).toContain('상태: 만드는 중')
  await ui.press({ key: 'look-b' })
  const after = await drawn($, 'vscode')
  expect(after).toContain('상태: 만들기 끝 · 사람 확인 전')
  expect(after).toContain('2. 단추 칠하기 — 확인 기다림')
  expect(after).toContain('3/3')
  expect(after).not.toContain('모든 단계 완료')
  await ui.unmount()
})

test('look T5b 줄마다 누르면 그 줄에 적힌 계획의 첫 확인 단계가 열린다', async ($, on) => {
  mock.clock(on, { now: START })
  const waits = (title: string, step: number) => planOf(title, 'done', `look: ${step}\n`, `\n## 변경 이력\n\n- **2027-01-02 진행** — ${step}단계 확인 기다림: ${title} 보기\n`)
  const plans = { a: planOf('하는 일', 'in_progress', '', ''), b: waits('둘째 줄 계획', 2), c: waits('첫 줄 계획', 1), d: waits('맨 위 계획', 3) }
  project(on, plans)
  await start($)
  const { rows } = lookRows(Object.entries(plans).map(([slug, text]) => read(slug, text)))
  expect(rows.map(row => [row.slug, row.text])).toEqual([['d', '맨 위 계획 — 확인할 단계 3'], ['c', '첫 줄 계획 — 확인할 단계 1'], ['b', '둘째 줄 계획 — 확인할 단계 2']])
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' } as never)
  const steps = ['표 만들기', '단추 칠하기', '소리 넣기']
  for (const row of rows) {
    await ui.press({ key: `look-${row.slug}` })
    // the press whose button carries this row's words opens this row's plan, at the step the row names
    const button = (await ui.find({ key: `look-${row.slug}` })) as unknown
    expect(JSON.stringify(button)).toContain(row.text)
    const text = await drawn($, 'vscode')
    const title = row.text.split(' — ')[0]
    expect(text).toContain(`"value":"${row.slug}"`)
    expect(text).toContain(`${row.step + 1}. ${steps[row.step]} — 확인 기다림`)
    expect(text).toContain(`볼 것: ${title} 보기`)
    for (const other of steps.filter((_, i) => i !== row.step)) expect(text).not.toContain(`${other} — 확인 기다림`)
  }
  await ui.unmount()
})

test('look T6 표시가 없는 프로젝트에는 목록이 없다', async ($, on) => {
  mock.clock(on, { now: START })
  project(on, { a: planOf('하는 일', 'in_progress', '', ''), c: planOf('끝난 계획', 'done') })
  await start($)
  const text = await drawn($)
  for (const gone of ['직접 볼 것', '[확인 전]', 'look-list']) expect(text).not.toContain(gone)
})

test('look T7 바뀐 것이 없으면 목록이 있어도 시계 말고는 아무 값도 쓰지 않는다', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const writes = project(on, { a: planOf('하는 일', 'in_progress', '', ''), b: planOf('단추 계획', 'done', 'look: 2,3\n') })
  await start($)
  for (let i = 0; i < 2; i++) await clock.advance(BEAT)
  expect(await drawn($)).toContain('직접 볼 것 — 계획 1개')
  writes.length = 0
  for (let i = 0; i < 3; i++) await clock.advance(BEAT)
  expect(writes).toEqual(['now', 'now', 'now'])
})

test('look T8 새 글은 영어와 일본어로도 보인다', () => {
  const texts = [
    '만들기 끝 · 사람 확인 전',
    '상태: 만들기 끝 · 사람 확인 전',
    '사람 확인 전',
    '직접 볼 것 — 계획 7개',
    '그 밖에 계획 2개 — 위의 것을 확인하면 이어서 나옴',
    'Plan — 확인할 단계 2 · 4~6',
    '[확인 전] 01-01 · Plan',
    '다음: 결과를 보고 대화창에서 맞는지, 고칠 것이 있는지 말하기',
  ]
  for (const pack of [PACKS.english, PACKS.japanese]) for (const text of texts) expect([text, /[가-힣]/.test(toLang(pack ?? null)(text))]).toEqual([text, false])
})
