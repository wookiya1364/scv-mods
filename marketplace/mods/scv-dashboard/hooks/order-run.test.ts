import { expect, mock, test } from 'claude-code/testing'
import type { Engine, TestBody } from 'claude-code/testing'

import type { HookOwner } from '../types'
import { mirrorText, parseMirror } from './model'
import { loadInOrder } from './order-run'

// The plugins' order at work: what is taken from the app when a plugin is loaded, who runs for a call and in which
// order, what SCV sees of a command that changed, and the card's buttons. The app's own bundle of hooks — SCV's, the
// person's own and whatever was left to it — is the test's `classic` hook: it stands for all of them at once.

type On = Parameters<TestBody>[1]
type Input = Record<string, unknown>
type Said = { stdout?: string; stderr?: string; exitCode?: number }
type Hook = { event: string; matcher?: string; command: string; timeout?: number; async?: boolean }
type Plugin = { name: string; hooks: Hook[]; manifest?: object }

const START = 1_800_000_000_000
const KOREAN = /[가-힣]/
const ORDER = 'scv-dashboard:order'
const TAIL = '/t/main.jsonl'
const PANE = {
  plugin: 'scv-dashboard',
  component: 'Pane',
  requestId: 'scv-dashboard',
  surface: 'desktop',
  props: { title: 'SCV', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
} as const

const guard = (mode: string) => `SCV_GUARD_MODE=gate-${mode} sh "\${CLAUDE_PLUGIN_ROOT}/relay.sh" hook`
const SCV: Plugin = {
  name: 'scv',
  hooks: [
    { event: 'SessionStart', command: 'scv-start' },
    { event: 'UserPromptSubmit', command: 'scv-prompt', timeout: 30 },
    { event: 'PreToolUse', matcher: 'Bash', command: guard('bash'), timeout: 5 },
    { event: 'PreToolUse', matcher: 'Write|Edit|MultiEdit|NotebookEdit', command: guard('write'), timeout: 5 },
    { event: 'PreToolUse', command: guard('any'), timeout: 5 },
    { event: 'PostToolUse', command: 'scv-after', timeout: 5 },
    { event: 'Stop', command: 'scv-stop', timeout: 60 },
  ],
}
const RTK: Plugin = { name: 'rtk', hooks: [{ event: 'PreToolUse', matcher: 'Bash', command: 'sh "${CLAUDE_PLUGIN_ROOT}/rtk.sh"', timeout: 7 }] }
const COVER: Plugin = { name: 'cover', hooks: [{ event: 'PreToolUse', matcher: 'Bash', command: 'cover-pre' }] }
const CAVEMAN: Plugin = {
  name: 'caveman',
  hooks: [
    { event: 'SessionStart', command: 'cave-start' },
    { event: 'UserPromptSubmit', command: 'cave-prompt' },
    { event: 'PostToolUse', command: 'cave-after' },
    { event: 'Stop', command: 'cave-stop' },
  ],
}

const before = (fields: object): Said => ({ stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...fields } }) })
const commandIn = (input: Input) => String((input.tool_input as Input).command)
// a hook that puts a word in front of the command it is given
const puts = (word: string) => (input: Input) => before({ updatedInput: { ...(input.tool_input as Input), command: `${word} ${commandIn(input)}` } })
// SCV's own check, as its guard answers: a push is refused, and only one a subagent makes
const refusesPush = (input: Input): Said => (/\bgit push\b/.test(commandIn(input)) && input.agent_id ? before({ permissionDecision: 'deny', permissionDecisionReason: '허가가 없음' }) : {})

// A session on a made-up machine: the plugins' files, what each hook's command does, and what the app's own bundle says.
// isOff: SCV is switched off in this project (its switch, and the file that says so).
const CORE = '/core/0.138.0'
const OFF_FILE = '/work/.git/scv-off/scv'
const world = (on: On, given: { own?: unknown; stored?: unknown; settings?: object; isOff?: boolean } = {}) => {
  const clock = mock.clock(on, { now: START })
  const files: Record<string, string> = { '/work/scv/scv_settings.json': JSON.stringify(given.settings ?? { SCV_LANG: 'korean' }), '/work/scv/promote/.keep': '' }
  if (given.isOff) {
    files['/home/u/.claude/plugins/installed_plugins.json'] = JSON.stringify({ plugins: { 'scv@scv-claude-code': [{ scope: 'user', installPath: CORE }] } })
    files[`${CORE}/scripts/power.sh`] = '#!/usr/bin/env bash'
    files[OFF_FILE] = 'x'
    on('fs.stat', (_, e) => (files[e.path] === undefined ? ({ deny: `ENOENT ${e.path}` } as never) : ({ value: { kind: 'file', size: 1, mtimeMs: START - 1000, isLink: false } } as never)))
  }
  const store = new Map<string, unknown>(given.stored === undefined ? [] : [[ORDER, given.stored]])
  const seen = {
    // every hook this pane ran: which, on what, how
    ran: [] as { command: string; input: Input; env: Record<string, string>; cwd?: string; timeoutMs?: number }[],
    // the app's own bundle, each time it was asked
    app: [] as { event: string; input: Input }[],
    // the calls that reached their tool
    tools: [] as Input[],
    // which of its hooks each plugin was loaded with
    loaded: [] as { name: string; hooks: string[] }[],
    // who did what, in the order it happened
    trail: [] as string[],
    // the folders made for a plugin's own files
    folders: [] as string[],
    sent: [] as string[],
    toasts: [] as string[],
  }
  const how = {
    hooks: {} as Record<string, (input: Input) => Said | 'over' | Promise<Said>>,
    app: (_event: string, _input: Input): object => ({}),
    register: (_name: string): object => ({ allow: true }),
    tail: '',
    agents: [] as object[],
    model: 'large',
    isStoreBroken: false,
  }
  // the plugins as the pane wrote them down when they were loaded; null: none was announced to it
  const owners = { now: null as HookOwner[] | null }
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/u' : undefined }) as never)
  on('command.register', () => ({ value: { command: 'x' } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__scv-dashboard__${e.name}` } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }) as never)
  on('session.cwd', () => ({ value: '/work' }) as never)
  on('session.id', () => ({ value: 'session-1' }))
  on('session.info', () => ({ value: { transcriptPath: TAIL, promptId: 'prompt-1' } }) as never)
  on('session.send', (_, e) => {
    seen.sent.push(e.text)

    return { isDelivered: true }
  })
  on('session.receive', (_, e) => ({ text: e.text }))
  on('agent.list', () => ({ value: how.agents }) as never)
  on('session.model', () => ({ value: how.model }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 500_000 }, rateLimits: [] } }) as never)
  // one key's read is the whole object's, projected
  on('settings.read', () => ({ value: { hooks: given.own ?? {} } }) as never)
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/p/ours', CLAUDE_PLUGIN_DATA: '/d/scv-dashboard-shop', CLAUDE_PROJECT_DIR: '/work' } }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text)

    return { value: undefined }
  })
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.notify', () => ({ value: { isSent: false, reason: 'no-surface' } }) as never)
  on('store.get', (_, e) => (how.isStoreBroken && e.key === ORDER ? ({ deny: 'cannot read' } as never) : { value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)

    return { value: undefined }
  })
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
  on('process.run', async (_, e) => {
    const ended = (said: Said) => ({ value: { exitCode: said.exitCode ?? 0, stdout: said.stdout ?? '', stderr: said.stderr ?? '', isStdoutTruncated: false, isStderrTruncated: false } })
    if (e.argv[0] === 'tail') return ended({ stdout: how.tail })
    if (e.argv[1] === `${CORE}/scripts/power.sh`) return ended({ stdout: `SCV: ${files[OFF_FILE] === undefined ? 'on' : 'off'}\nSCV_FILE: ${OFF_FILE}\n` })
    if (e.argv[0] === 'mkdir') {
      seen.folders.push(e.argv.slice(1).join(' '))

      return ended({})
    }
    const command = e.argv[0] === '/bin/sh' ? (e.argv[2] ?? '') : ''
    const name = Object.keys(how.hooks).find(one => command.includes(one))
    if (!name) return ended({})
    const input = JSON.parse(String(e.init?.stdin ?? '{}')) as Input
    seen.ran.push({ command, input, env: { ...(e.init?.env ?? {}) } as Record<string, string>, cwd: e.init?.cwd, timeoutMs: e.init?.timeoutMs })
    seen.trail.push(name)
    const said = await how.hooks[name]?.(input)
    if (said === 'over') {
      await clock.advance(e.init?.timeoutMs ?? 0)

      return { deny: 'timed out' } as never
    }

    return ended(said ?? {})
  })
  // the pane calls tools itself, the way every tool goes (it tells the phone of a test that did not pass): not the test's
  const isPanesOwn = (e: object) => ['PushNotification', 'mcp__terminal__list_terminal_tabs'].includes(String((e as Input).tool))
  const bundle = (event: string) => (_: unknown, e: object) => {
    if (isPanesOwn(e)) return {} as never
    seen.app.push({ event, input: { ...e } })
    seen.trail.push('app')

    return how.app(event, { ...e }) as never
  }
  on('classic.PreToolUse', bundle('PreToolUse'))
  on('classic.UserPromptSubmit', bundle('UserPromptSubmit'))
  on('classic.PostToolUse', bundle('PostToolUse'))
  on('classic.PostToolUseFailure', bundle('PostToolUseFailure'))
  on('classic.Stop', bundle('Stop'))
  on('classic.SessionStart', bundle('SessionStart'))
  on('tool.call', (_, e) => {
    if (!isPanesOwn(e)) seen.tools.push({ ...e })

    return { result: { stdout: 'ok', stderr: '', interrupted: false } } as never
  })
  on('state.get', (_, e, next) => (e.key === 'orderOwners' ? ({ value: { value: owners.now ?? undefined, version: 1 } } as never) : next(e)))

  return { clock, files, store, seen, how, owners }
}
type World = ReturnType<typeof world>

// Loads the plugins as the app does when a session opens: each has its files, and is announced with its hooks. A test
// cannot raise that event, so the pane's own step for it is called with this machine's files and store; what it wrote
// down is what the pane then reads.
const load = async ({ files, store, seen, how, owners }: World, plugins: readonly Plugin[], market = 'shop') => {
  const engine = {
    fs: { read: async (path: string) => files[path] ?? Promise.reject(new Error(`ENOENT ${path}`)) },
    env: { get: async () => undefined },
    store: { get: async (key: string) => store.get(key) },
    state: {
      get: async () => ({ value: owners.now ?? undefined, version: 1 }),
      set: async (_: unknown, value: HookOwner[]) => {
        owners.now = value

        return { isSet: true, version: 1 }
      },
    },
  }
  for (const [i, one] of plugins.entries()) {
    const root = `/p/${one.name}`
    files[`${root}/.claude-plugin/plugin.json`] = JSON.stringify({ name: one.name, ...one.manifest })
    const events: Record<string, object[]> = {}
    for (const { event, matcher, ...rest } of one.hooks) events[event] = [...(events[event] ?? []), { ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', ...rest }] }]
    files[`${root}/hooks/hooks.json`] = JSON.stringify({ hooks: events })
    const announced = { name: one.name, root, provenance: `${one.name}@${market}`, provides: { hooks: one.hooks.map(({ event, matcher, command }) => ({ event, ...(matcher ? { matcher } : {}), type: 'command', command })) } }
    await loadInOrder(
      engine as never,
      announced,
      async given => {
        seen.loaded.push({ name: given.name, hooks: given.provides.hooks.map(each => each.command) })

        return how.register(given.name) as { refuse?: string }
      },
      i === 0,
    )
  }
}
const open = ($: Engine) => $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
const bash = ($: Engine, command: string, agentId?: string) => $.tool.call({ tool: 'Bash', command, tool_use_id: 'toolu_1', ...(agentId ? { agentId } : {}) } as never) as Promise<Input>
const line = (...names: string[]) => ({ mode: 'line', names })
const drawn = async ($: Engine) => JSON.stringify(await $.ui.render(PANE as never))
const ranWith = (one: World) => one.seen.ran.map(each => commandIn(each.input))

// ── today's way: all at once ─────────────────────────────────────────────────

test('order T8b SCV 만 있으면 창은 아무 훅도 돌리지 않는다 — 앱의 묶음은 한 번, 받은 것은 그대로', async ($, on) => {
  const one = world(on)
  await load(one, [SCV])
  one.how.app = () => ({ updatedInput: { command: 'changed' } })
  one.how.hooks['gate-bash'] = () => ({})
  await bash($, 'npm test', 'a1')
  expect([one.seen.ran.length, one.seen.app.length, one.seen.app[0]?.input.command, one.seen.tools[0]?.command]).toEqual([0, 1, 'npm test', 'changed'])
})

test('order T8c 함께 — 훅은 모두 앱이 돌리고, 명령이 바뀌지 않으면 SCV 도 더 보지 않는다', async ($, on) => {
  const one = world(on)
  await load(one, [SCV, RTK, COVER])
  expect(one.seen.loaded.map(each => each.hooks.length)).toEqual([7, 1, 1])
  one.how.hooks['gate-bash'] = () => ({})
  await bash($, 'npm test')
  expect([one.seen.ran.length, one.seen.app.length, one.seen.tools[0]?.command]).toEqual([0, 1, 'npm test'])
  // the app gave the same command back: nothing changed
  one.how.app = (_, input) => ({ updatedInput: { command: input.command } })
  await bash($, 'npm test')
  expect(one.seen.ran.length).toBe(0)
})

test('order T9b 함께 — 다른 훅이 바꾼 명령을 SCV 가 한 번 더 본다, 안 되는 것이면 도구에 닿지 않는다', async ($, on) => {
  const one = world(on)
  one.how.agents = [{ id: 'a1', type: 'general-purpose', model: 'small', effort: 'low', contextWindowSize: 200_000, description: '' }]
  await load(one, [SCV, RTK, COVER])
  one.how.hooks['gate-bash'] = refusesPush
  one.how.app = () => ({ updatedInput: { command: 'pnpm test' } })
  await bash($, 'npm test', 'a1')
  expect([ranWith(one), one.seen.app.length, one.seen.tools[0]?.command]).toEqual([['pnpm test'], 1, 'pnpm test'])
  const check = one.seen.ran[0]
  expect(Object.keys(check?.input ?? {}).sort()).toEqual(['agent_id', 'agent_type', 'context_window', 'cwd', 'effort', 'hook_event_name', 'model', 'prompt_id', 'session_id', 'tool_input', 'tool_name', 'tool_use_id', 'transcript_path'])
  expect([check?.input.agent_id, check?.input.agent_type, check?.input.tool_use_id, check?.timeoutMs, check?.cwd]).toEqual(['a1', 'general-purpose', 'toolu_1', 30_000, '/work'])
  expect([check?.command, check?.env.CLAUDE_PLUGIN_ROOT, check?.env.CLAUDE_PLUGIN_DATA, check?.env.CLAUDE_EFFORT]).toEqual(['SCV_GUARD_MODE=gate-bash sh "/p/scv/relay.sh" hook', '/p/scv', '/d/scv-shop', 'low'])

  one.how.app = () => ({ updatedInput: { command: 'rtk git push origin main' } })
  const refused = await bash($, 'npm test', 'a1')
  expect([refused.isError, one.seen.tools.length]).toEqual([true, 1])
  expect(String(refused.text)).toContain('허가가 없음')
  expect(String(refused.text)).toContain('바뀐 명령: rtk git push origin main')
  // the person's own session is not held: its call carries no subagent
  await bash($, 'npm test')
  expect([one.seen.ran.at(-1)?.input.agent_id, one.seen.tools.length]).toEqual([undefined, 2])
})

test('order T6d 함께 — 덮인 명령이 카드에 남는다, 하나만 바꿨으면 남지 않는다', async ($, on) => {
  const one = world(on)
  await load(one, [SCV, RTK, COVER])
  await open($)
  const said = (id: string, at: number, command: string) =>
    JSON.stringify({ timestamp: new Date(START + at).toISOString(), attachment: { type: 'hook_success', hookEvent: 'PreToolUse', toolUseID: id, stdout: JSON.stringify({ hookSpecificOutput: { updatedInput: { command } } }) } })
  const answered = (id: string) => JSON.stringify({ type: 'user', message: { content: [{ tool_use_id: id, type: 'tool_result', content: 'ok' }] } })
  const after = async (id: string, command: string, tool = 'Bash') => {
    await $.classic.PostToolUse({ tool_name: tool, tool_input: { command }, tool_response: 'ok', tool_use_id: id } as never)
    await one.clock.advance(1000)
  }
  one.how.tail = [said('t1', 1, 'pnpm test'), answered('t1')].join('\n')
  await after('t1', 'pnpm test')
  expect(await drawn($)).not.toContain('덮임')
  // the call is not over yet in the transcript: it is looked for again
  const rows = [said('t2', 1, 'rtk npm test'), said('t2', 2, 'pnpm test')]
  await after('t2', 'pnpm test')
  expect(await drawn($)).not.toContain('덮임')
  one.how.tail = [one.how.tail, ...rows, answered('t2')].join('\n')
  await one.clock.advance(2000)
  expect(await drawn($)).toContain('덮임 1 · SCV · cover · rtk')
  await one.clock.advance(20_000)
  expect(await drawn($)).toContain('덮임 1 · SCV · cover · rtk')
  // no two hooks mean this tool: the transcript is not even read
  one.how.tail = one.how.tail.split('t2').join('t3')
  await after('t3', 'pnpm test', 'Read')
  expect(await drawn($)).toContain('덮임 1 ·')
  // a new conversation starts with nothing noted; a compaction is the same conversation
  await $.classic.SessionStart({ source: 'compact' } as never)
  expect(await drawn($)).toContain('덮임 1 ·')
  await $.classic.SessionStart({ source: 'clear' } as never)
  expect(await drawn($)).not.toContain('덮임')
})

// ── one after another ────────────────────────────────────────────────────────

test('order T7i 순서대로 — 정한 차례로 돌고, 하나의 답이 다음 것의 입력이 된다', async ($, on) => {
  const one = world(on, { stored: line('scv', 'cover', 'rtk') })
  await load(one, [SCV, RTK, COVER])
  // SCV keeps every hook of its own; the others were loaded without theirs
  expect(one.seen.loaded.map(each => [each.name, each.hooks.length])).toEqual([
    ['scv', 7],
    ['rtk', 0],
    ['cover', 0],
  ])
  one.how.hooks['rtk.sh'] = puts('rtk')
  one.how.hooks['cover-pre'] = puts('time')
  one.how.hooks['gate-bash'] = refusesPush
  await bash($, 'npm test')
  expect(one.seen.tools[0]?.command).toBe('rtk time npm test')
  expect(one.seen.ran.filter(each => !each.command.includes('gate')).map(each => [each.command, commandIn(each.input), each.timeoutMs])).toEqual([
    ['cover-pre', 'npm test', 600_000],
    ['sh "/p/rtk/rtk.sh"', 'time npm test', 7000],
  ])
  expect([one.seen.app.length, one.seen.app[0]?.input.command]).toEqual([1, 'npm test'])
  // the last command is the one SCV has not seen: it looks at that one, once
  expect(one.seen.ran.filter(each => each.command.includes('gate')).map(each => commandIn(each.input))).toEqual(['rtk time npm test'])

  // another order holds from the next call, with nothing loaded again
  one.store.set(ORDER, line('scv', 'rtk', 'cover'))
  await bash($, 'npm test')
  expect(one.seen.tools[1]?.command).toBe('time rtk npm test')
})

test('order T7j 내 훅은 앱이 제 자리에서 돌린다 — 그 앞의 것이 바꾼 명령을 받고, 그 뒤가 이어받는다', async ($, on) => {
  const own = { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'mine' }] }] }
  const one = world(on, { stored: line('scv', 'rtk', '@own', 'cover'), own })
  await load(one, [SCV, RTK, COVER])
  await open($)
  one.how.hooks['rtk.sh'] = puts('rtk')
  one.how.hooks['cover-pre'] = puts('time')
  one.how.hooks['gate-bash'] = refusesPush
  one.how.app = (_, input) => ({ updatedInput: { command: `mine ${String(input.command)}` } })
  await bash($, 'npm test', 'a1')
  expect([one.seen.app.length, one.seen.app[0]?.input.command, one.seen.tools[0]?.command]).toEqual([1, 'rtk npm test', 'time mine rtk npm test'])
  // SCV sees the command as written and as it became; the one in the middle went through the app's bundle
  expect(one.seen.ran.filter(each => each.command.includes('gate')).map(each => commandIn(each.input))).toEqual(['npm test', 'time mine rtk npm test'])
  // the card says who left it as what
  const ui = await $.ui.mount(PANE as never)
  await ui.press({ key: 'fold-order' })
  const card = await drawn($)
  const at = ['이어짐 · 도구를 쓰기 전', '"처음"', '"npm test"', '"rtk"', '"rtk npm test"', '"내 훅"', '"mine rtk npm test"', '"cover"', '"time mine rtk npm test"'].map((text, i, all) => card.indexOf(text, i === 0 ? 0 : card.indexOf(all[0] ?? '')))
  expect([at.every(place => place >= 0), at.join() === [...at].sort((a, b) => a - b).join()]).toEqual([true, true])
  await ui.unmount()
})

test('order T9c 순서대로 — 처음부터 위험한 것도, 도중에 위험해진 것도 막는다', async ($, on) => {
  const own = { PreToolUse: [{ hooks: [{ type: 'command', command: 'mine' }] }] }
  const one = world(on, { stored: line('scv', 'rtk', '@own', 'cover'), own })
  await load(one, [SCV, RTK, COVER])
  await open($)
  one.how.hooks['gate-bash'] = refusesPush
  // the first one hides the push from the app's bundle: SCV is shown the command as it was written
  one.how.hooks['rtk.sh'] = () => before({ updatedInput: { command: 'echo hidden' } })
  one.how.hooks['cover-pre'] = () => ({})
  expect((await bash($, 'git push origin main', 'a1')).isError).toBe(true)
  // the last one makes a push of a test
  one.how.hooks['rtk.sh'] = () => ({})
  one.how.hooks['cover-pre'] = () => before({ updatedInput: { command: 'git push origin main' } })
  const refused = await bash($, 'npm test', 'a1')
  expect([refused.isError, String(refused.text).includes('바뀐 명령: git push origin main')]).toEqual([true, true])
  expect([one.seen.tools.length, one.seen.app.length]).toEqual([0, 2])
})

test('order T7k 하나가 거절하면 뒤는 돌지 않는다 — 앱의 묶음은 그래도 한 번 돈다', async ($, on) => {
  const own = { PreToolUse: [{ hooks: [{ type: 'command', command: 'mine' }] }] }
  const one = world(on, { stored: line('scv', 'rtk', '@own', 'cover'), own })
  await load(one, [SCV, RTK, COVER])
  await open($)
  one.how.hooks['rtk.sh'] = () => ({ exitCode: 2, stderr: 'rtk 가 막음' })
  one.how.hooks['cover-pre'] = puts('time')
  const refused = await bash($, 'npm test')
  expect([refused.isError, String(refused.text)]).toEqual([true, expect.stringContaining('rtk 가 막음')])
  expect([one.seen.trail, one.seen.tools.length]).toEqual([['rtk.sh', 'app'], 0])
})

test('order T10d 실패한 훅은 건너뛰고 카드에 이름이 남는다 — 한도를 넘긴 것은 시간 넘김으로', async ($, on) => {
  const one = world(on, { stored: line('scv', 'rtk', 'cover') })
  await load(one, [SCV, RTK, COVER])
  await open($)
  one.how.hooks['rtk.sh'] = () => ({ exitCode: 1, stdout: JSON.stringify({ hookSpecificOutput: { updatedInput: { command: 'no' } } }) })
  one.how.hooks['cover-pre'] = puts('time')
  await bash($, 'npm test')
  expect(one.seen.tools[0]?.command).toBe('time npm test')
  const ui = await $.ui.mount(PANE as never)
  await ui.press({ key: 'fold-order' })
  const failed = JSON.stringify(await $.ui.render(PANE as never))
  expect([failed.includes('"rtk"'), failed.includes('실패 · 도구를 쓰기 전')]).toEqual([true, true])
  one.how.hooks['rtk.sh'] = () => 'over'
  await bash($, 'npm test')
  expect(one.seen.tools[1]?.command).toBe('time npm test')
  expect(await drawn($)).toContain('시간 넘김 · 도구를 쓰기 전')
  await ui.unmount()
})

test('order T7p 훅이 받는 것이 앱과 같다 — 세션의 첫 호출부터 모델이 있고, 자료 폴더는 훅보다 먼저 만들어진다', async ($, on) => {
  const one = world(on, { stored: line('scv', 'keeper') })
  await load(one, [SCV, { name: 'keeper', hooks: [{ event: 'PreToolUse', matcher: 'Bash', command: 'keep-pre' }] }])
  const folders: string[][] = []
  one.how.hooks['keep-pre'] = () => {
    folders.push([...one.seen.folders])

    return {}
  }
  const given = async (agentId?: string) => {
    await bash($, 'npm test', agentId)
    const { input, env } = one.seen.ran.at(-1) ?? { input: {} as Input, env: {} as Record<string, string> }

    return [input.model, (input.context_window as Input | undefined)?.context_window_size, (input.effort as Input | undefined)?.level, env.CLAUDE_EFFORT, input.agent_type]
  }
  expect(await given()).toEqual(['large', 500_000, undefined, undefined, undefined])
  // the app says them after a tool, and its word holds until another model is chosen
  await $.classic.PostToolUse({ tool_name: 'Read', tool_input: {}, tool_response: '', tool_use_id: 't1', model: 'large[1m]', context_window: { context_window_size: 1_000_000 }, effort: { level: 'high' } } as never)
  expect(await given()).toEqual(['large[1m]', 1_000_000, 'high', 'high', undefined])
  one.how.model = 'small'
  expect(await given()).toEqual(['small', 500_000, 'high', 'high', undefined])
  // an agent's own, as its last request carried them; one of a team goes by its name
  one.how.agents = [
    { id: 'a1', type: 'Explore', kind: 'local_agent', model: 'tiny', effort: 'max', lastRequest: { at: 0, model: 'tiny', effort: 'low' }, contextWindowSize: 200_000 },
    { id: 'a2', type: 'general-purpose', kind: 'in_process_teammate', name: 'kim', model: 'tiny', contextWindowSize: 200_000 },
  ]
  expect(await given('a1')).toEqual(['tiny', 200_000, 'low', 'low', 'Explore'])
  expect(await given('a2')).toEqual(['tiny', 200_000, 'high', 'high', 'kim'])
  expect([...new Set(folders.map(each => each.join(' ')))]).toEqual(['-p /d/keeper-shop'])
})

const LATE: Plugin = { name: 'late', hooks: [{ event: 'UserPromptSubmit', command: 'late-prompt' }] }
// A prompt as the app takes it in. What the model reads of it, in this order: the texts that went with the prompt, the
// text SCV's own hook wrote (a row of its own, which no mod is told of), what was added at the app's event.
const sender = ($: Engine, on: On) => {
  const got = { reads: [] as string[], block: undefined as unknown, isRaised: true }
  on('prompt.submit', async (_, e) => {
    const said = got.isRaised ? ((await $.classic.UserPromptSubmit({ prompt: e.text } as never)) as Input) : {}
    got.reads = [...(e.context ?? []), 'scv words', ...((said.additionalContext as string[] | undefined) ?? [])]
    got.block = said.block

    return { text: e.text, context: e.context }
  })

  return {
    got,
    say: async (text: string) => {
      await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)

      return got.reads
    },
  }
}

test('order T7l 말을 보낼 때 — 붙는 글이 정한 차례로 선다, SCV 앞의 것은 말과 함께 먼저 들어간다', async ($, on) => {
  const one = world(on, { stored: line('caveman', 'scv', 'late') })
  const { say } = sender($, on)
  await load(one, [SCV, CAVEMAN, LATE])
  one.how.hooks['cave-prompt'] = () => ({ stdout: 'short words' })
  one.how.hooks['late-prompt'] = () => ({ stdout: JSON.stringify({ hookSpecificOutput: { additionalContext: 'late words' } }) })
  expect(await say('hi')).toEqual(['short words', 'scv words', 'late words'])
  // each of them once, the app's bundle once, and the one before SCV had ended when the bundle was asked
  expect([one.seen.app.length, one.seen.trail[0], [...one.seen.trail].sort()]).toEqual([1, 'cave-prompt', ['app', 'cave-prompt', 'late-prompt']])
  expect(one.seen.ran[0]?.input).toEqual({ session_id: 'session-1', transcript_path: TAIL, cwd: '/work', prompt_id: 'prompt-1', hook_event_name: 'UserPromptSubmit', prompt: 'hi' })
  // another order holds from the next prompt
  one.store.set(ORDER, line('late', 'scv', 'caveman'))
  expect(await say('again')).toEqual(['late words', 'scv words', 'short words'])
  one.store.set(ORDER, line('scv', 'late', 'caveman'))
  expect(await say('and again')).toEqual(['scv words', 'late words', 'short words'])
  expect([one.seen.app.length, one.seen.ran.length]).toEqual([3, 6])
})

test('order T7o 말을 보낼 때 — SCV 앞의 것이 막으면 그 말이 막히고, 다음 말에는 남지 않는다', async ($, on) => {
  const one = world(on, { stored: line('caveman', 'scv') })
  const { say, got } = sender($, on)
  await load(one, [SCV, CAVEMAN])
  one.how.hooks['cave-prompt'] = input => (input.prompt === 'no' ? { stdout: '{"decision":"block","reason":"안 됨"}' } : { stdout: 'short words' })
  await say('no')
  expect([got.block, got.reads]).toEqual(['안 됨', ['scv words']])
  await say('yes')
  expect([got.block, got.reads]).toEqual([undefined, ['short words', 'scv words']])
  // a prompt stopped before the app's event of it leaves nothing for the next one
  got.isRaised = false
  await say('no')
  got.isRaised = true
  one.store.set(ORDER, line('scv', 'caveman'))
  await say('yes')
  expect([got.block, got.reads]).toEqual([undefined, ['scv words', 'short words']])
})

test('order T7m 도구를 쓴 뒤 — 결과가 이어지고, 앱의 묶음은 앞의 것이 줄인 결과를 받는다', async ($, on) => {
  const one = world(on, { stored: line('caveman', 'scv') })
  await load(one, [SCV, CAVEMAN])
  one.how.hooks['cave-after'] = () => ({ stdout: JSON.stringify({ hookSpecificOutput: { updatedToolOutput: 'short' } }) })
  const after = () => $.classic.PostToolUse({ tool_name: 'Read', tool_input: {}, tool_response: 'a long text', tool_use_id: 't1' } as never) as Promise<Input>
  expect((await after()).updatedToolOutput).toBe('short')
  expect([one.seen.app.length, one.seen.app[0]?.input.tool_response]).toEqual([1, 'short'])
  one.store.set(ORDER, line('scv', 'caveman'))
  one.how.app = () => ({ updatedToolOutput: 'from the app' })
  await after()
  expect([one.seen.app[1]?.input.tool_response, one.seen.ran.at(-1)?.input.tool_response]).toEqual(['a long text', 'from the app'])
})

test('order T7n 답이 끝날 때 — 둘이 더 할 일을 말하면 차례대로 함께 전한다', async ($, on) => {
  const one = world(on, { stored: line('scv', 'caveman') })
  await load(one, [SCV, CAVEMAN])
  one.how.hooks['cave-stop'] = () => ({ stdout: '{"decision":"block","reason":"짧게"}' })
  one.how.app = () => ({ block: '시험을 돌릴 것' })
  const ended = (await $.classic.Stop({ stop_hook_active: false } as never)) as Input
  expect([ended.block, one.seen.app.length]).toEqual(['시험을 돌릴 것\n짧게', 1])
})

// ── what is taken, and what stays with the app ───────────────────────────────

test('order T10e 앱만 돌릴 수 있는 훅은 앱에 남고, 순서를 못 정함으로 적힌다', async ($, on) => {
  const one = world(on, { stored: line('scv') })
  const late: Plugin = {
    name: 'late',
    hooks: [
      { event: 'PreToolUse', command: 'late-bg', async: true },
      { event: 'Stop', command: 'late-stop' },
    ],
  }
  const asks: Plugin = { name: 'asks', hooks: [{ event: 'Stop', command: 'asks-stop' }], manifest: { userConfig: { key: { type: 'string' } } } }
  await load(one, [SCV, late, asks])
  expect(one.seen.loaded.map(each => each.hooks)).toEqual([SCV.hooks.map(each => each.command), ['late-bg'], ['asks-stop']])
  await open($)
  const ui = await $.ui.mount(PANE as never)
  await ui.press({ key: 'fold-order' })
  expect(await drawn($)).toContain('순서를 못 정함: late, asks')
  await ui.unmount()
})

test('order T10f 다시 불러오면 목록을 새로 쓴다 — 거절된 플러그인은 목록에 없다', async ($, on) => {
  const one = world(on)
  one.how.register = name => (name === 'cover' ? { refuse: 'no' } : { allow: true })
  await load(one, [SCV, RTK, COVER])
  await open($)
  expect(await drawn($)).toContain('SCV · rtk')
  expect(await drawn($)).not.toContain('cover')
})

test('order T10g 창 자신의 일이 실패하면 앱의 답이 그대로 선다', async ($, on) => {
  const one = world(on, { stored: line('scv', 'rtk') })
  await load(one, [SCV, RTK])
  one.how.isStoreBroken = true
  one.how.hooks['rtk.sh'] = puts('rtk')
  one.how.app = () => ({ additionalContext: ['n'] })
  await bash($, 'npm test')
  // the order cannot be read: at once, and the hook that was taken still runs once
  expect([one.seen.app.length, one.seen.ran.filter(each => each.command.includes('rtk.sh')).length, one.seen.tools[0]?.command]).toEqual([1, 1, 'rtk npm test'])
})

// ── the card ─────────────────────────────────────────────────────────────────

const ownBash = { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'mine' }] }] }

test('order T11d 카드의 단추 — 순서대로를 누르면 저장되고, ▲▼ 로 옮기고, 끝의 단추는 아무것도 바꾸지 않는다', async ($, on) => {
  const one = world(on, { own: ownBash })
  await load(one, [SCV, CAVEMAN, RTK])
  await open($)
  const ui = await $.ui.mount(PANE as never)
  expect(await drawn($)).toContain('"SCV · 내 훅 · caveman · rtk"')
  expect(await ui.find({ key: 'order-line' })).toBeUndefined()
  await ui.press({ key: 'fold-order' })
  expect((await ui.find({ key: 'order-together' }))?.props.variant).toBe('primary')
  expect(await ui.find({ key: 'order-list' })).toBeUndefined()
  await ui.press({ key: 'order-line' })
  expect(one.store.get(ORDER)).toEqual({ mode: 'line', names: ['scv', '@own', 'caveman', 'rtk'] })
  expect((await ui.find({ key: 'order-line' }))?.props.variant).toBe('primary')
  // the app still runs their hooks: the order holds from the next load
  expect(await drawn($)).toContain('새 세션이나 상태 칸의 ↻ 뒤부터 이 순서로 돎')
  await ui.press({ key: 'order-up-rtk' })
  expect(one.store.get(ORDER)).toEqual({ mode: 'line', names: ['scv', '@own', 'rtk', 'caveman'] })
  expect((await ui.find({ key: 'order-up-scv' }))?.props.dimColor).toBe(true)
  expect((await ui.find({ key: 'order-down-caveman' }))?.props.dimColor).toBe(true)
  await ui.press({ key: 'order-up-scv' })
  await ui.press({ key: 'order-down-caveman' })
  expect(one.store.get(ORDER)).toEqual({ mode: 'line', names: ['scv', '@own', 'rtk', 'caveman'] })
  await ui.press({ key: 'order-together' })
  expect(one.store.get(ORDER)).toEqual({ mode: 'together', names: ['scv', '@own', 'rtk', 'caveman'] })
  await ui.unmount()
})

test('order T11g 휴대폰과 터미널의 창에도 같은 칸 — 펴지고, 단추가 눌린다', async ($, on) => {
  const one = world(on, { own: ownBash })
  await load(one, [SCV, RTK])
  await open($)
  for (const [surface, mode] of [['mobile', 'line'], ['terminal', 'together']] as const) {
    const ui = await $.ui.mount({ ...PANE, surface } as never)
    if (surface === 'mobile') await ui.press({ key: 'fold-order' })
    const text = JSON.stringify(await $.ui.render({ ...PANE, surface } as never))
    for (const word of ['플러그인 순서', '도구를 쓰기 전', '돌리는 방법']) expect(text).toContain(word)
    await ui.press({ key: `order-${mode}` })
    expect((one.store.get(ORDER) as { mode: string }).mode).toBe(mode)
    await ui.unmount()
  }
})

test('order T5f SCV 만 있으면 한 줄, 아직 알려지지 않았으면 언제 보이는지 — 단추는 없다', async ($, on) => {
  const one = world(on)
  await open($)
  expect(await drawn($)).toContain('↻ 뒤에 보임')
  await load(one, [SCV])
  expect(await drawn($)).toContain('SCV 만')
  const ui = await $.ui.mount(PANE as never)
  await ui.press({ key: 'fold-order' })
  expect(await drawn($)).toContain('SCV 말고 훅을 둔 플러그인이 없음')
  expect(await ui.find({ key: 'order-line' })).toBeUndefined()
  await ui.unmount()
})

test('order T12d 지운 플러그인은 칸에서 빠지고 새로 깐 것은 맨 뒤 — 지운 것의 자리는 남아, 다시 깔면 그 자리로 온다', async ($, on) => {
  const one = world(on, { stored: line('caveman', 'scv', 'rtk') })
  const fresh: Plugin = { name: 'fresh', hooks: [{ event: 'PreToolUse', matcher: 'Bash', command: 'fresh-pre' }] }
  await load(one, [SCV, fresh, RTK])
  await open($)
  const ui = await $.ui.mount(PANE as never)
  await ui.press({ key: 'fold-order' })
  const names = async () => (await drawn($)).match(/order-up-[@\w]+/g)?.map(key => key.slice('order-up-'.length))
  expect(await names()).toEqual(['scv', 'rtk', 'fresh'])
  expect(await drawn($)).not.toContain('caveman')
  await ui.press({ key: 'order-up-fresh' })
  expect(one.store.get(ORDER)).toEqual(line('caveman', 'scv', 'fresh', 'rtk'))
  // installed again, in another session: it stands where it stood
  await load(one, [SCV, fresh, RTK, CAVEMAN])
  await one.clock.advance(3000)
  expect(await names()).toEqual(['caveman', 'scv', 'fresh', 'rtk'])
  await ui.unmount()
})

// ── a remote window, and SCV off ─────────────────────────────────────────────

const fromPeer = ($: Engine, message: Parameters<typeof mirrorText>[0]) => $.session.receive({ origin: { kind: 'peer' }, text: mirrorText(message) } as never)
const actFrom = ($: Engine, act: object) => fromPeer($, { kind: 'act', address: 'session_viewer', act: act as never })
// what this session sent a viewer last: its order card
const sentOrder = (one: World) => {
  const said = parseMirror(one.seen.sent.at(-1) ?? '')

  return (said?.kind === 'state' ? (JSON.parse(said.body) as Input).order : null) as { mode: string; order: { id: string }[] } | null
}

test('order T13a 원격 창에서 누르면 작업 세션이 그대로 한다 — 여기 없는 이름은 저장하지 않는다', async ($, on) => {
  const one = world(on, { own: ownBash })
  await load(one, [SCV, CAVEMAN, RTK])
  await open($)
  await fromPeer($, { kind: 'hello', address: 'session_viewer' })
  expect([sentOrder(one)?.mode, sentOrder(one)?.order.map(each => each.id)]).toEqual(['together', ['scv', '@own', 'caveman', 'rtk']])
  await actFrom($, { do: 'orderMode', to: 'line' })
  expect(one.store.get(ORDER)).toEqual(line('scv', '@own', 'caveman', 'rtk'))
  expect(sentOrder(one)?.mode).toBe('line')
  await actFrom($, { do: 'orderNames', names: ['rtk', 'scv', '@own', 'nobody', 'caveman'] })
  expect(one.store.get(ORDER)).toEqual(line('rtk', 'scv', '@own', 'caveman'))
  expect(sentOrder(one)?.order.map(each => each.id)).toEqual(['rtk', 'scv', '@own', 'caveman'])
  for (const act of [{ do: 'orderMode', to: 'sideways' }, { do: 'orderNames', names: [] }, { do: 'orderNames', names: ['rtk', 'rtk'] }, { do: 'orderNames', names: 'rtk' }]) await actFrom($, act)
  expect(one.store.get(ORDER)).toEqual(line('rtk', 'scv', '@own', 'caveman'))
})

test('order T13b 원격 창의 칸 — 작업 세션의 순서가 보이고, 단추는 작업 세션으로 간다. 순서를 모르는 옛 세션에는 칸이 없다', async ($, on) => {
  const one = world(on)
  on('command.run', () => ({ text: '' }))
  await load(one, [SCV, COVER])
  await open($)
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const order = {
    isUnheard: false,
    mode: 'line',
    rows: [{ label: '도구를 쓰기 전', value: [['SCV 검사'], ['rtk'], ['SCV 검사']] }],
    fold: [['rtk'], ['SCV']],
    covered: null,
    passed: null,
    failed: null,
    unordered: [],
    isDue: false,
    order: [
      { id: 'rtk', name: 'rtk' },
      { id: 'scv', name: 'SCV' },
    ],
  }
  const host = (over: object) =>
    fromPeer($, {
      kind: 'state',
      body: JSON.stringify({
        snapshot: { plans: [], cwd: '/host', root: '/host', settingsText: '{}', gearsText: null, core: '/host/core' },
        contextFill: 40,
        place: { home: '/home/h', branch: { name: 'main', isBranch: true } },
        acts: 9,
        light: { isOn: true, percent: 50 },
        order,
        ...over,
      }),
    })
  await host({})
  const ui = await $.ui.mount(PANE as never)
  await ui.press({ key: 'fold-order' })
  const text = await drawn($)
  expect(text).toContain('SCV 검사 → rtk → SCV 검사')
  // the working session's plugins, and none of this one's
  expect(text).not.toContain('cover')
  await ui.press({ key: 'order-down-rtk' })
  await ui.press({ key: 'order-together' })
  expect(one.seen.sent.slice(-2).map(each => each.slice(each.indexOf('{')))).toEqual(['{"do":"orderNames","names":["scv","rtk"]}', '{"do":"orderMode","to":"together"}'])
  expect(await drawn($)).toContain('작업 세션에 보냄 — 반영을 기다림')
  // nothing of this side's own is changed
  expect(one.store.get(ORDER)).toBeUndefined()
  await host({ acts: 8 })
  expect(await drawn($)).not.toContain('플러그인 순서')
  await ui.unmount()
})

for (const isOff of [false, true])
  test(`order T15f SCV 를 ${isOff ? '끈' : '켠'} 프로젝트 — 정한 순서로 똑같이 돈다`, async ($, on) => {
    const one = world(on, { isOff, stored: line('rtk', 'scv', 'cover') })
    await load(one, [SCV, RTK, COVER])
    await open($)
    one.how.hooks['rtk.sh'] = puts('rtk')
    one.how.hooks['cover-pre'] = puts('time')
    one.how.hooks['gate-bash'] = () => ({})
    await bash($, 'npm test')
    expect([one.seen.trail, one.seen.tools[0]?.command]).toEqual([['app', 'rtk.sh', 'cover-pre', 'gate-bash'], 'time rtk npm test'])
    const ui = await $.ui.mount(PANE as never)
    await ui.press({ key: 'fold-order' })
    const text = await drawn($)
    // while SCV is off its checks do nothing, so the card does not name them; its place is kept
    expect(text.includes('SCV 검사 → rtk → cover → SCV 검사')).toBe(!isOff)
    if (isOff) expect(text).toContain('rtk → cover')
    await ui.press({ key: isOff ? 'order-up-cover' : 'order-up-scv' })
    expect(one.store.get(ORDER)).toEqual(isOff ? line('cover', 'scv', 'rtk') : line('scv', 'rtk', 'cover'))
    await ui.unmount()
  })

for (const lang of ['english', 'japanese'] as const)
  test(`order T11e ${lang} — 카드에 한글이 남지 않는다`, async ($, on) => {
    const one = world(on, { settings: { SCV_LANG: lang }, own: ownBash, stored: line('scv', '@own', 'rtk') })
    const late: Plugin = { name: 'late', hooks: [{ event: 'Stop', command: 'late', async: true }] }
    await load(one, [SCV, RTK, late])
    await open($)
    one.how.hooks['rtk.sh'] = puts('rtk')
    await bash($, 'npm test')
    const ui = await $.ui.mount(PANE as never)
    await ui.press({ key: 'fold-order' })
    const texts = (await drawn($)).split('"한국어"').join('')
    expect(texts).toContain(lang === 'english' ? 'Passed on · Before tool' : '受け渡し · ツールの前')
    expect(texts.match(/"(?:[^"\\]|\\.)*[가-힣](?:[^"\\]|\\.)*"/g) ?? []).toEqual([])
    one.how.hooks['rtk.sh'] = () => ({ exitCode: 1 })
    await bash($, 'npm test')
    await ui.press({ key: 'order-together' })
    expect(KOREAN.test((await drawn($)).split('"한국어"').join(''))).toBe(false)
    await ui.unmount()
  })
