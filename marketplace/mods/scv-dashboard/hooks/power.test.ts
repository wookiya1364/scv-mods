import { expect, mock, test } from 'claude-code/testing'
import type { Engine, TestBody } from 'claude-code/testing'

import { actLabel, mirrorText, nowText, parseAct } from './model'
import { cardOf, orderFoldLine } from './order'
import { SCV_OFF_ANSWER, isScvAtWork, isScvOn, parsePower, powerArgv, powerWire, scvSwitchView, takePower } from './power'

// SCV's own switch: the settings card's first row, what is left of the pane while it is off, and that nothing the
// pane does by itself happens then. SCV's script is stood in for by one that keeps the value in a file, as SCV does.

type On = Parameters<TestBody>[1]
type Input = Record<string, unknown>

const START = 1_800_000_000_000
const KOREAN = /[가-힣]/
const CORE = '/core/0.138.0'
const SWITCH = `${CORE}/scripts/power.sh`
const OFF_FILE = '/work/.git/scv-off/scv'
const STEP_TOOL = 'mcp__scv-dashboard__scv_step'
const CARD_TOOL = 'mcp__scv-dashboard__scv_card'
const PANE = {
  plugin: 'scv-dashboard',
  component: 'Pane',
  requestId: 'scv-dashboard',
  surface: 'desktop',
  props: { title: 'SCV', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
} as const
const COMPOSE = { model: 'm', promptModel: 'm', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as const
const PLAN = `---\ntitle: 하던 계획\nstatus: in_progress\n---\n\n## Suggested path\n\n1. [x] 준비 — 준비한다\n2. 만들기 — 만든다\n3. 올리기 — 올린다\n\n## Related Documents\n`
const TESTS = '# Tests\n\n## How to run\n\n```bash\nnpm test\n```\n'
const RECORD = '# 대화\n\n## Turn 1\n\n요청\n\n## Turn 2\n\n답\n'

// A gate a prompt stands at: isThere is kept once it came, and it goes on once the gate is opened.
const gateOf = () => {
  const calls = { came: () => undefined as void, open: () => undefined as void }
  const isThere = new Promise<void>(done => {
    calls.came = done
  })
  const isOpen = new Promise<void>(done => {
    calls.open = done
  })

  return { ...calls, isThere, isOpen }
}

// A session on a made-up machine: SCV with its switch (hasSwitch: false — an SCV from before it), a project with one
// plan at work, and everything the pane may do by itself written down.
const world = (on: On, given: { isOff?: boolean; hasSwitch?: boolean; lang?: string; percent?: number } = {}) => {
  const clock = mock.clock(on, { now: START })
  const files: Record<string, string> = {
    '/home/u/.claude/plugins/installed_plugins.json': JSON.stringify({ plugins: { 'scv@scv-claude-code': [{ scope: 'user', installPath: CORE }] } }),
    [`${CORE}/.claude-plugin/plugin.json`]: '{"name":"scv","version":"0.138.0"}',
    ...(given.hasSwitch === false ? {} : { [SWITCH]: '#!/usr/bin/env bash' }),
    ...(given.isOff ? { [OFF_FILE]: 'x' } : {}),
    '/work/.git/HEAD': 'ref: refs/heads/main\n',
    '/work/scv/scv_settings.json': JSON.stringify({ SCV_LANG: given.lang ?? 'korean', SCV_ASK_MODE: 'ends' }),
    '/work/scv/promote/20261225-me-now/PLAN.md': PLAN,
    '/work/scv/promote/20261225-me-now/TESTS.md': TESTS,
    '/work/scv/conversations/now.md': RECORD,
    '/work/scv/gears/INDEX.tsv': 'release-ci\tgear\teffect\tnone\tverdict\t릴리스 전 검사\trepo=core\t릴리스\n',
  }
  const store = new Map<string, unknown>()
  const seen = {
    // how SCV's script was called
    asked: [] as string[],
    folders: [] as string[],
    // every way the pane says something by itself
    notices: [] as string[],
    toasts: [] as string[],
    suggested: [] as string[],
    commands: [] as string[],
    prompts: [] as string[],
    // what the pane put behind each prompt, for the model alone
    behind: [] as (readonly string[])[],
    offered: [] as string[],
    saved: [] as string[],
    sent: [] as string[],
  }
  // broken: SCV's script cannot change the value, and says why. gate: where a prompt waits at its last step, as it
  // waits for another plugin's hook. stop: a hook of the person's stops it there
  const how = { broken: '', test: { stdout: 'ok', exitCode: 0 }, percent: given.percent ?? 20, limit: 40, gate: null as ReturnType<typeof gateOf> | null, stop: '' }
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/u' : undefined }) as never)
  on('command.register', () => ({ value: { command: 'x' } }))
  on('tool.register', (_, e) => {
    seen.offered.push(e.name)

    return { value: { tool: `mcp__scv-dashboard__${e.name}` } } as never
  })
  on('classic.SessionStart', () => ({}))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }) as never)
  on('session.cwd', () => ({ value: '/work' }) as never)
  on('session.id', () => ({ value: 'session-1' }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { percent: how.percent, tokens: how.percent * 2000, window: 200_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: how.limit }] } }) as never)
  on('session.send', (_, e) => {
    seen.sent.push(e.text)

    return { isDelivered: true }
  })
  on('session.receive', (_, e) => ({ text: e.text }))
  on('session.compact', (_, e) => {
    seen.commands.push('(compact)')

    return { messages: e.messages } as never
  })
  on('agent.list', () => ({ value: [] }) as never)
  on('agent.spawn', () => ({ model: 'm', agentId: 'ag-1' }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '', reason: 'answer' as const }))
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'base', scope: 'shared' as const }] }))
  on('prompt.submit', async (_, e) => {
    seen.prompts.push(e.text)
    seen.behind.push(e.context ?? [])
    how.gate?.came()
    await how.gate?.isOpen

    return (how.stop ? { drop: how.stop } : { text: e.text }) as never
  })
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as never)
  on('prompt.edit', (_, e) => ({ text: (e as unknown as Input).text ?? '', cursor: 0 }) as never)
  on('prompt.suggest', (_, e) => {
    seen.suggested.push(e.text)

    return { isShown: true } as never
  })
  on('command.run', (_, e) => {
    seen.commands.push(e.command)

    return { text: '' }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text)

    return { value: undefined }
  })
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.notify', (_, e) => {
    seen.notices.push(e.text)

    return { value: { isSent: true, channel: 'x' } } as never
  })
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    seen.saved.push(e.key)

    return { value: undefined }
  })
  on('fs.stat', (_, e) => (files[e.path] === undefined ? ({ deny: `ENOENT ${e.path}` } as never) : ({ value: { kind: 'file', size: files[e.path]?.length ?? 0, mtimeMs: START - 1000, isLink: false } } as never)))
  on('fs.list', (_, e) => {
    const under = Object.keys(files)
      .filter(path => path.startsWith(`${e.path}/`))
      .map(path => path.slice(e.path.length + 1))

    return {
      value: [...new Set(under.map(path => path.split('/')[0] ?? ''))].map(name => {
        const text = files[`${e.path}/${name}`]

        return { name, kind: text === undefined ? 'dir' : 'file', size: text?.length ?? 0, mtimeMs: START - 1000, isLink: false }
      }),
    } as never
  })
  on('fs.read', (_, e) => (files[e.path] === undefined ? ({ deny: `ENOENT ${e.path}` } as never) : { value: files[e.path] ?? '' }))
  on('process.run', (_, e) => {
    const ended = (stdout: string, exitCode = 0, stderr = '') => ({ value: { exitCode, stdout, stderr, isStdoutTruncated: false, isStderrTruncated: false } })
    if (e.argv[1] !== SWITCH) return ended('')
    const word = e.argv[2]
    seen.asked.push(word ?? '')
    seen.folders.push(e.init?.cwd ?? '')
    if (word && how.broken) return ended('', 1, `${how.broken}\n더 긴 설명\n`)
    if (word === 'off') files[OFF_FILE] = 'x'
    if (word === 'on') delete files[OFF_FILE]

    return ended(`SCV: ${files[OFF_FILE] === undefined ? 'on' : 'off'}\nSCV_FILE: ${OFF_FILE}\n`)
  })
  on('tool.call', (_, e) => {
    const tool = String((e as Input).tool)
    if (tool === 'PushNotification') seen.notices.push('(phone)')
    if (tool === 'Bash') return { result: { stdout: how.test.stdout, stderr: '', interrupted: false }, ...(how.test.exitCode ? { isError: true } : {}) } as never

    return { result: { answers: { 묻기: '네' } } } as never
  })

  return { clock, files, store, seen, how }
}
type World = ReturnType<typeof world>

const open = ($: Engine) => $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
const drawn = async ($: Engine) => JSON.stringify(await $.ui.render(PANE as never))
const say = ($: Engine, text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
const begin = ($: Engine, turnId: string) => $.turn.start({ text: 'go', turnId })
const finish = ($: Engine, turnId: string) => $.turn.complete({ turnId, answer: '끝', durationMs: 400_000, isAborted: false, reason: 'answer' } as never)
const report = ($: Engine) => $.tool.call({ tool: STEP_TOOL, plan: '20261225-me-now', step: 2, state: 'doing' } as never) as Promise<Input>

// ── the row and the button ───────────────────────────────────────────────────

test('power T14a 값을 읽고 부르는 모양 — 두 줄이 다 있어야 값으로 읽고, 모르면 켜진 것이다', () => {
  expect(powerArgv(CORE)).toEqual(['bash', SWITCH])
  expect(powerArgv(CORE, 'off')).toEqual(['bash', SWITCH, 'off'])
  expect(parsePower(`SCV: off\nSCV_FILE: ${OFF_FILE}\n`)).toEqual({ isOn: false, file: OFF_FILE })
  expect(parsePower(`SCV: on\nSCV_FILE: /a b/.git/scv-off/scv\n`)).toEqual({ isOn: true, file: '/a b/.git/scv-off/scv' })
  for (const said of [undefined, '', 'SCV: off\n', `SCV_FILE: ${OFF_FILE}\n`, `SCV: maybe\nSCV_FILE: ${OFF_FILE}\n`]) expect(parsePower(said)).toBeNull()
  expect([isScvOn(null), isScvOn({ isOn: true, file: 'f' }), isScvOn({ isOn: false, file: 'f' })]).toEqual([true, true, false])
  // off counts at once; on counts from the message after it
  const on = { isOn: true, file: 'f' }
  const off = { isOn: false, file: 'f' }
  expect([isScvAtWork(null, null), isScvAtWork(on, null), isScvAtWork(on, true), isScvAtWork(on, false), isScvAtWork(off, true), isScvAtWork(off, false)]).toEqual([true, true, true, false, false, false])
  expect(scvSwitchView(true)).toEqual({ line: 'SCV  켬', label: '끄기', next: 'off', note: null })
  expect(scvSwitchView(false)).toEqual({ line: 'SCV  끔', label: '켜기', next: 'on', note: '저절로 하는 일을 멈춤 — 검사와 기록도 하지 않음' })
  expect([null, on, off].map(one => takePower(powerWire(one)))).toEqual([null, true, false])
  expect(takePower('yes')).toBeNull()
  // the act a viewer sends, and what the working session's pane says of it
  expect(parseAct('{"do":"power","to":"off","argv":["rm"]}')).toEqual({ do: 'power', to: 'off' })
  expect(parseAct('{"do":"power","to":"maybe"}')).toBeNull()
  expect([actLabel({ do: 'power', to: 'on' }), actLabel({ do: 'power', to: 'off' })]).toEqual(['SCV → 켬', 'SCV → 끔'])
  // the state in words says it too, and no plan
  const facts = { version: null, plan: { title: '하던 계획', done: 1, total: 3 }, context: '31%', light: null, compact: null, folder: null, branch: null }
  expect(nowText({ ...facts, isScvOff: true })).toBe('SCV 지금 상태\nSCV  끔\n컨텍스트  31%')
  expect(nowText(facts)).toContain('계획  하던 계획')
})

test('power T14b 설정 칸의 맨 윗줄 — 끄면 세 칸만 남고, 켜면 돌아온다. 누를 때마다 본체의 스크립트가 한 번 불린다', async ($, on) => {
  const one = world(on)
  await open($)
  // asked once for where the value is; from then on only the file is looked at
  expect(one.seen.asked).toEqual([''])
  await one.clock.advance(3000)
  expect(one.seen.asked).toEqual([''])
  const ui = await $.ui.mount(PANE as never)
  const before = await drawn($)
  expect(before).toContain('SCV  켬')
  expect((await ui.find({ type: 'Button', key: 'scv-switch' }))?.text).toBe('끄기')
  expect(before.indexOf('SCV  켬')).toBeLessThan(before.indexOf('결정마다 물어보기  끔'))
  for (const word of ['하던 계획', '저장해 둔 일(기어) 1', '컨텍스트 초기화', '컨텍스트 압축']) expect(before).toContain(word)
  expect(before).not.toContain('저절로 하는 일을 멈춤')

  await ui.press({ key: 'scv-switch' })
  expect(one.seen.asked).toEqual(['', 'off'])
  expect(one.seen.folders).toEqual(['/work', '/work'])
  expect(one.files[OFF_FILE]).toBe('x')
  const off = await drawn($)
  expect(off).toContain('SCV  끔')
  expect(off).toContain('저절로 하는 일을 멈춤 — 검사와 기록도 하지 않음')
  expect((await ui.find({ type: 'Button', key: 'scv-switch' }))?.text).toBe('켜기')
  // the state and the settings stay; the settings hold that one row, and the state no clear at the mark
  for (const word of ['상태', '설정', '브랜치', '컨텍스트 압축', '언어']) expect(off).toContain(word)
  for (const word of ['결정마다 물어보기', '만들어 고르기', '하던 계획', '저장해 둔 일', '낱말 사전', '컨텍스트 초기화', '더 보기', 'SCV 대시보드']) expect(off).not.toContain(word)
  // nothing runs: the next message is the first it can matter for, and there is nothing to add
  expect(off).not.toContain('다음 메시지부터')
  // folded, the title line says it
  await ui.press({ key: 'fold-switch' })
  expect(await drawn($)).toContain('SCV 끔')
  await ui.press({ key: 'fold-switch' })

  await ui.press({ key: 'scv-switch' })
  expect(one.seen.asked).toEqual(['', 'off', 'on'])
  expect(one.files[OFF_FILE]).toBeUndefined()
  const again = await drawn($)
  for (const word of ['SCV  켬', '결정마다 물어보기  끔', '하던 계획', '저장해 둔 일(기어) 1', '컨텍스트 초기화']) expect(again).toContain(word)
  await ui.unmount()
})

test('power T14c 스위치가 없는 옛 본체 — 줄이 없고 창은 전과 같다', async ($, on) => {
  const one = world(on, { hasSwitch: false })
  await open($)
  await one.clock.advance(3000)
  const text = await drawn($)
  expect(one.seen.asked).toEqual([])
  expect(text).not.toContain('SCV  켬')
  for (const word of ['결정마다 물어보기  끔', '하던 계획', '컨텍스트 초기화']) expect(text).toContain(word)
  // SCV is updated under the open session: the row comes by itself
  one.files[SWITCH] = '#!/usr/bin/env bash'
  await one.clock.advance(63_000)
  expect(await drawn($)).toContain('SCV  켬')
})

test('power T14i 휴대폰의 창에도 같은 줄 — 단추가 눌리고 세 칸만 남는다', async ($, on) => {
  const one = world(on)
  await open($)
  const phone = { ...PANE, surface: 'mobile' }
  const ui = await $.ui.mount(phone as never)
  await ui.press({ key: 'scv-switch' })
  expect(one.seen.asked).toEqual(['', 'off'])
  const text = JSON.stringify(await $.ui.render(phone as never))
  for (const word of ['SCV  끔', '상태', '설정', '플러그인 순서']) expect(text).toContain(word)
  for (const word of ['하던 계획', '결정마다 물어보기']) expect(text).not.toContain(word)
  await ui.unmount()
})

test('power T14d 본체가 못 바꾸면 값은 그대로 두고 까닭을 말한다', async ($, on) => {
  const one = world(on)
  await open($)
  one.how.broken = '이 폴더에는 적을 수 없음'
  const ui = await $.ui.mount(PANE as never)
  await ui.press({ key: 'scv-switch' })
  const text = await drawn($)
  expect(text).toContain('SCV 를 바꾸지 못함 — 이 폴더에는 적을 수 없음')
  expect(text).not.toContain('더 긴 설명')
  for (const word of ['SCV  켬', '하던 계획']) expect(text).toContain(word)
  await ui.unmount()
})

test('power T14e 밖에서 바뀐 값도 따라간다 — 다른 세션이 껐으면 창도 끔이 된다', async ($, on) => {
  const one = world(on)
  await open($)
  one.files[OFF_FILE] = 'x'
  await one.clock.advance(3000)
  expect(await drawn($)).toContain('SCV  끔')
  delete one.files[OFF_FILE]
  await one.clock.advance(3000)
  expect(await drawn($)).toContain('SCV  켬')
  expect(one.seen.asked).toEqual([''])
})

const actFrom = ($: Engine, act: object) => $.session.receive({ origin: { kind: 'peer' }, text: mirrorText({ kind: 'act', address: 'session_viewer', act: act as never }) } as never)

test('power T14f 원격 창에서 누르면 작업 세션이 그 일을 한 번 한다 — 바뀐 값이 돌아간다', async ($, on) => {
  const one = world(on)
  await open($)
  await $.session.receive({ origin: { kind: 'peer' }, text: mirrorText({ kind: 'hello', address: 'session_viewer' }) } as never)
  const lastState = () => JSON.parse((one.seen.sent.at(-1) ?? '').slice((one.seen.sent.at(-1) ?? '').indexOf('{'))) as Input
  expect(lastState().power).toBe('on')
  await actFrom($, { do: 'power', to: 'off' })
  expect(one.seen.asked).toEqual(['', 'off'])
  expect(lastState().power).toBe('off')
  expect(await drawn($)).toContain('거울에서: SCV → 끔')
  // the same press once more changes nothing: it is off already
  await actFrom($, { do: 'power', to: 'off' })
  expect(one.seen.asked).toEqual(['', 'off'])
  await actFrom($, { do: 'power', to: 'on' })
  expect([one.seen.asked, lastState().power]).toEqual([['', 'off', 'on'], 'on'])
})

test('power T14g 원격 창의 그림 — 끈 세션이면 세 칸만, 단추는 작업 세션으로 간다. 스위치를 모르는 옛 세션에는 줄이 없다', async ($, on) => {
  const one = world(on)
  await open($)
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const state = (over: object) => ({
    snapshot: { plans: [{ slug: '20261225-me-now', isArchived: false, planText: PLAN, testsText: TESTS }], cwd: '/host', root: '/host', settingsText: '{"SCV_ASK_MODE":"ends"}', gearsText: null, core: '/host/core' },
    contextFill: 40,
    place: { home: '/home/h', branch: { name: 'main', isBranch: true } },
    acts: 9,
    light: { isOn: true, percent: 50 },
    order: { isUnheard: false, mode: 'together', rows: [], fold: [], covered: null, passed: null, failed: null, unordered: [], isDue: false, order: [] },
    ...over,
  })
  const host = (over: object) => $.session.receive({ origin: { kind: 'peer' }, text: mirrorText({ kind: 'state', body: JSON.stringify(state(over)) }) } as never)
  await host({ power: 'off' })
  const ui = await $.ui.mount(PANE as never)
  const off = await drawn($)
  for (const word of ['SCV  끔', '저절로 하는 일을 멈춤 — 검사와 기록도 하지 않음', '플러그인 순서', '상태']) expect(off).toContain(word)
  for (const word of ['하던 계획', '결정마다 물어보기', '컨텍스트 초기화']) expect(off).not.toContain(word)
  await ui.press({ key: 'scv-switch' })
  expect(one.seen.sent.at(-1)).toContain('{"do":"power","to":"on"}')
  expect(await drawn($)).toContain('작업 세션에 보냄 — 반영을 기다림')
  // nothing was changed on this side
  expect(one.seen.asked).toEqual([''])
  await host({ power: 'on' })
  const on2 = await drawn($)
  for (const word of ['SCV  켬', '하던 계획', '결정마다 물어보기  끔']) expect(on2).toContain(word)
  await host({ power: null })
  expect(await drawn($)).not.toContain('SCV  켬')
  await host({ power: 'off', acts: 8 })
  const old = await drawn($)
  expect(old).toContain('하던 계획')
  expect(old).not.toContain('SCV  끔')
  await ui.unmount()
})

test('power T14h 영어 · 일본어 창 — 켬 · 끔 · 도는 턴의 말에 한글이 남지 않는다', async ($, on) => {
  const one = world(on, { lang: 'english' })
  await open($)
  const ui = await $.ui.mount(PANE as never)
  const textsOf = async () => {
    const kinds = ['Text', 'Button'] as const
    const found = await Promise.all(kinds.map(type => ui.findAll({ type })))

    return found.flat().map(each => each.text ?? '')
  }
  const korean = async () => (await textsOf()).filter(text => KOREAN.test(text) && !/하던 계획|준비|만들기|올리기|릴리스/.test(text))
  await begin($, 't1')
  await ui.press({ key: 'scv-switch' })
  expect([await textsOf(), await korean()].map((list, i) => (i === 0 ? ['SCV  off', 'Does nothing by itself — no checks, no records', 'SCV is off — from the next message'].filter(word => !list.includes(word)) : list))).toEqual([[], []])
  one.how.broken = 'read-only'
  await ui.press({ key: 'scv-switch' })
  expect([(await textsOf()).includes('Could not switch SCV — read-only'), await korean()]).toEqual([true, []])
  one.how.broken = ''
  one.files['/work/scv/scv_settings.json'] = JSON.stringify({ SCV_LANG: 'japanese', SCV_ASK_MODE: 'ends' })
  await ui.press({ key: 'scv-switch' })
  await one.clock.advance(3000)
  expect([(await textsOf()).includes('SCV  オン'), (await textsOf()).includes('SCV をオン — 次のメッセージから')]).toEqual([true, true])
  await ui.unmount()
})

// ── what the pane does by itself ─────────────────────────────────────────────

// One and the same piece of work: a message, the instructions of the turn, an agent, a test that does not pass, a
// question, a step reported, and a turn that ends over the mark with the usage limit nearly spent.
const workOnce = async ($: Engine, one: World) => {
  one.how.percent = 80
  one.how.limit = 95
  await say($, '이어서 해 줘')
  await begin($, 't1')
  const composed = await $.prompt.compose(COMPOSE as never)
  await $.agent.spawn({ tool_use_id: 'u1', prompt: 'look', description: '살펴보기', subagentType: 'Explore', parentModel: 'm', background: false, fork: false } as never)
  await $.turn.start({ text: 'look', turnId: 'a1', agentId: 'ag-1' } as never)
  await $.turn.complete({ turnId: 'a1', answer: '', durationMs: 1, isAborted: false, reason: 'answer', agentId: 'ag-1' } as never)
  const said = await report($)
  one.how.test = { stdout: 'FAIL T2 만들기', exitCode: 1 }
  await $.tool.call({ tool: 'Bash', command: 'npm test', tool_use_id: 'b1' } as never)
  one.how.test = { stdout: 'ok', exitCode: 0 }
  await $.tool.call({ tool: 'AskUserQuestion', questions: [{ question: '이대로 할까요?', header: '확인', multiSelect: false, options: [{ label: '네', description: '' }] }], tool_use_id: 'q1' } as never)
  await one.clock.advance(3000)
  await finish($, 't1')
  await one.clock.advance(9000)

  return {
    added: composed.sections.map(section => section.id).filter(id => id !== 'intro').length,
    said: String(said.result ?? said.deny ?? ''),
    told: one.seen.notices.length,
    toasts: one.seen.toasts.length,
    cleared: one.seen.commands.filter(name => name === 'clear' || name === 'compact').length,
    asked: one.seen.prompts.length,
    // what was put down for a plan, a test or a limit (how a card stands folded is the person's own press)
    saved: one.seen.saved.filter(key => /^(signals|functions|runs|gallery|usageAlerted|versionNotice)/.test(key.replace(/^scv-dashboard:/, ''))).length,
  }
}

test('power T15a 켠 세션 — 같은 일에 글 · 알림 · 초기화 · 저장이 모두 있다', async ($, on) => {
  const one = world(on)
  await open($)
  const did = await workOnce($, one)
  expect(did.said).toContain('기록함')
  for (const [name, count] of Object.entries(did)) if (typeof count === 'number') expect([name, count > 0]).toEqual([name, true])
})

test('power T15b 끈 세션 — 같은 일에 글 · 알림 · 초기화 · 저장이 하나도 없다', async ($, on) => {
  const one = world(on, { isOff: true })
  await open($)
  const did = await workOnce($, one)
  expect(did).toEqual({ added: 0, said: SCV_OFF_ANSWER, told: 0, toasts: 0, cleared: 0, asked: 1, saved: 0 })
  // a session opened with SCV off is given none of the pane's tools
  expect(one.seen.offered).toEqual([])
  // turned on again: from the next message all of it is back, and what the limit said while off is said now
  delete one.files[OFF_FILE]
  const again = await workOnce($, one)
  expect(one.seen.offered).toEqual(['scv_step', 'scv_card'])
  expect(again.said).toContain('기록함')
  expect([again.added > 0, again.told > 0, again.toasts > 0, again.cleared > 0, again.saved > 0]).toEqual([true, true, true, true, true])
})

// What the pane adds to the system prompt of a conversation.
const partOf = async ($: Engine) => (await $.prompt.compose(COMPOSE as never)).sections.flatMap(section => (section.id === 'intro' ? [] : [section.text]))
// What the running turn has of the pane: how many texts stand in the system prompt, and what the step tool answers.
const partNow = async ($: Engine) => [(await partOf($)).length, String((await report($)).result)]
const WITH = [2, expect.stringContaining('기록함')]
const WITHOUT = [0, SCV_OFF_ANSWER]

test('power T15c 턴 도중에 끄면 그 턴은 켠 채로 끝나고 다음 말부터 멈춘다', async ($, on) => {
  const one = world(on)
  await open($)
  const ui = await $.ui.mount(PANE as never)
  await say($, '하나')
  await begin($, 't1')
  await ui.press({ key: 'scv-switch' })
  await one.clock.advance(3000)
  const mid = await drawn($)
  for (const word of ['SCV  끔', 'SCV 를 끔 — 다음 메시지부터']) expect(mid).toContain(word)
  // the turn goes on as it began for the model; nothing is raised by itself any more
  expect(await partNow($)).toEqual(WITH)
  await finish($, 't1')
  expect(one.seen.notices).toEqual([])
  expect(await drawn($)).not.toContain('다음 메시지부터')
  await say($, '둘')
  await begin($, 't2')
  expect(await partNow($)).toEqual(WITHOUT)
  await ui.unmount()
})

test('power T15j 턴 도중에 켜도 그 턴은 끈 채로 끝나고 다음 말부터 돌아온다', async ($, on) => {
  const one = world(on, { isOff: true })
  await open($)
  const ui = await $.ui.mount(PANE as never)
  await say($, '하나')
  await begin($, 't1')
  await ui.press({ key: 'scv-switch' })
  await one.clock.advance(3000)
  expect(await drawn($)).toContain('SCV 를 켬 — 다음 메시지부터')
  expect(await partNow($)).toEqual(WITHOUT)
  await finish($, 't1')
  await say($, '둘')
  await begin($, 't2')
  expect(await partNow($)).toEqual(WITH)
  await ui.unmount()
})

test('power T15d 껐다 켠 대화는 기록으로 바꿔 끼우지 않는다 — 끈 동안의 말은 기록에 없다', async ($, on) => {
  const one = world(on, { isOff: true })
  await open($)
  await say($, '끈 채로 한 말')
  await begin($, 't1')
  await finish($, 't1')
  delete one.files[OFF_FILE]
  one.how.percent = 80
  await say($, '켠 뒤의 말')
  await begin($, 't2')
  await finish($, 't2')
  await one.clock.advance(3000)
  // the engine's own summary, which reads the whole conversation; no clear from a record with a part missing
  expect([one.seen.commands.includes('clear'), one.seen.commands.includes('compact')]).toEqual([false, true])
})

// A message and its whole turn; the answer is what the pane put behind that message.
const turnOf = async ($: Engine, one: World, text: string, turnId: string) => {
  await say($, text)
  await begin($, turnId)
  await finish($, turnId)
  await one.clock.advance(3000)

  return one.seen.behind.at(-1) ?? []
}

test('power T15g 하던 대화에서 다시 켜면 첫 말에 창의 안내가 한 번 더 실린다 — 시스템 글은 처음 적힌 대로라서', async ($, on) => {
  const one = world(on)
  await open($)
  // with SCV on all along, it stands in the system prompt alone
  expect(await turnOf($, one, '하나', 't1')).toEqual([])
  const texts = await partOf($)
  expect(texts.map(text => text.slice(0, 15))).toEqual(['SCV step signal', 'SCV turn card ('])
  one.files[OFF_FILE] = 'x'
  expect(await turnOf($, one, '둘', 't2')).toEqual([])
  delete one.files[OFF_FILE]
  expect(await turnOf($, one, '셋', 't3')).toEqual(texts)
  expect(await turnOf($, one, '넷', 't4')).toEqual([])
})

test('power T15i 놓친 말이 없으면 더 싣지 않는다 — 말 없이 껐다 켠 때, 비운 뒤 새로 시작한 대화', async ($, on) => {
  const one = world(on)
  await open($)
  one.files[OFF_FILE] = 'x'
  await one.clock.advance(3000)
  delete one.files[OFF_FILE]
  await one.clock.advance(3000)
  expect(await turnOf($, one, '하나', 't1')).toEqual([])
  // a conversation cleared while it was off is a new one: its system prompt is written with its first message
  one.files[OFF_FILE] = 'x'
  await turnOf($, one, '둘', 't2')
  await $.classic.SessionStart({ source: 'clear' } as never)
  delete one.files[OFF_FILE]
  expect(await turnOf($, one, '셋', 't3')).toEqual([])
})

test('power T15h 말이 가는 중에 누르면 그 말의 턴은 간 때의 값으로 돈다 — 창은 다음 메시지부터라고 말한다', async ($, on) => {
  const one = world(on)
  await open($)
  const ui = await $.ui.mount(PANE as never)
  // a prompt that waits at its last step while the switch is pressed, then its turn
  const pressOnTheWay = async (text: string, turnId: string) => {
    const gate = gateOf()
    one.how.gate = gate
    const sent = say($, text)
    await gate.isThere
    await ui.press({ key: 'scv-switch' })
    await one.clock.advance(3000)
    const said = await drawn($)
    gate.open()
    one.how.gate = null
    await sent
    await begin($, turnId)
    const did = await partNow($)
    await finish($, turnId)
    await one.clock.advance(3000)

    return { said, did }
  }
  const off = await pressOnTheWay('하나', 't1')
  for (const word of ['SCV  끔', 'SCV 를 끔 — 다음 메시지부터']) expect(off.said).toContain(word)
  expect(off.did).toEqual(WITH)
  expect(one.seen.offered).toEqual(['scv_step', 'scv_card'])
  expect(await drawn($)).not.toContain('다음 메시지부터')

  const back = await pressOnTheWay('둘', 't2')
  for (const word of ['SCV  켬', 'SCV 를 켬 — 다음 메시지부터']) expect(back.said).toContain(word)
  expect(back.did).toEqual(WITHOUT)
  // the turn is over: the tools stand in the list again, for the next message
  expect(one.seen.offered).toEqual(['scv_step', 'scv_card', 'scv_step', 'scv_card'])

  // a message a hook stopped begins no turn: a press after it counts at once, and there is nothing to add
  one.how.stop = '막음'
  await say($, '셋')
  await ui.press({ key: 'scv-switch' })
  const stopped = await drawn($)
  expect([stopped.includes('SCV  끔'), stopped.includes('다음 메시지부터')]).toEqual([true, false])
  await ui.unmount()
})

test('power T15e 끈 동안에도 플러그인 순서 칸은 남고, SCV 만 빠진다 — 자리는 남아 있다', () => {
  const owner = (name: string, events: string[]) => ({ name, hooks: events.map(event => ({ event, command: `${name}-${event}`, isAble: true, isTaken: false })) })
  const owners = [owner('scv', ['UserPromptSubmit', 'PreToolUse', 'Stop']), owner('rtk', ['PreToolUse'])] as never
  const facts = { owners, own: [], stored: { mode: 'line' as const, names: ['rtk', 'scv'] }, note: { covered: null, passed: null, failed: null } }
  const both = cardOf(facts)
  const alone = cardOf({ ...facts, isScvOn: false })
  expect(both?.order.map(one => one.id)).toEqual(['rtk', 'scv'])
  expect(alone?.order.map(one => one.id)).toEqual(['rtk'])
  expect(JSON.stringify(alone)).not.toMatch(/SCV|scv/)
  // nobody else has a hook: the card stays and says so
  const nobody = cardOf({ ...facts, owners: [owner('scv', ['Stop'])] as never, isScvOn: false })
  expect([nobody?.fold, nobody && orderFoldLine(nobody, text => text, false), nobody && orderFoldLine(nobody, text => text)]).toEqual([[], '없음', 'SCV 만'])
})
