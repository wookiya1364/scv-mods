import { expect, test } from 'claude-code/testing'

import type { HookOwner, OrderCard, OrderEvent, OrderHook, OrderNote, StoredOrder } from '../types'
import { PACKS, toLang } from './lang'
import {
  APP,
  NO_NOTE,
  NO_ORDER,
  OWN,
  SCV,
  aheadOf,
  answerOf,
  canCover,
  cardOf,
  checksOf,
  commandOf,
  coveredBy,
  coveredOf,
  dataFolderOf,
  everyone,
  fits,
  foldAnswers,
  fromApp,
  hooksInText,
  hooksOf,
  inputOf,
  inputText,
  isCallWritten,
  isDue,
  isModelOld,
  lastingOf,
  leftOf,
  limitOf,
  lineOf,
  lineWords,
  manifestHooks,
  moveName,
  needsCheck,
  nextInput,
  orderFoldLine,
  ownHooks,
  parseOrder,
  parseOrderCard,
  parseStored,
  placeNames,
  promptInput,
  refusalOf,
  shownName,
  takenOf,
  toApp,
  transcriptOf,
  withCovered,
  withModel,
} from './order'

// The pure steps of the plugins' order: who has which hooks, the order, what one hook gives the next, and the card.

const KOREAN = /[가-힣]/
const same = (text: string) => text

const hook = (event: OrderEvent, command: string, how: Partial<OrderHook> = {}): OrderHook => ({ event, matcher: '', command, timeoutMs: 5000, isAble: true, isTaken: false, ...how })
const owner = (name: string, hooks: OrderHook[], market = 'shop'): HookOwner => ({ id: `${name}@${market}`, name, root: `/p/${name}`, hooks })

const SCV_OWNER = owner(SCV, [
  hook('SessionStart', 'scv start', { isAble: false }),
  hook('UserPromptSubmit', 'scv prompt'),
  hook('PreToolUse', 'SCV_GUARD_MODE=gate-bash sh guard.sh', { matcher: 'Bash' }),
  hook('PreToolUse', 'SCV_GUARD_MODE=gate-write sh guard.sh', { matcher: 'Write|Edit|MultiEdit|NotebookEdit' }),
  hook('PreToolUse', 'SCV_GUARD_MODE=gate-any sh guard.sh'),
  hook('PostToolUse', 'scv after'),
  hook('Stop', 'scv stop'),
])
const CAVEMAN = owner('caveman', [hook('SessionStart', 'cave start', { isAble: false }), hook('UserPromptSubmit', 'cave prompt')])
const RTK = owner('rtk', [hook('PreToolUse', 'rtk rewrite', { matcher: 'Bash' })])
const MINE = ownHooks({ PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'my-pre' }] }], Stop: [{ hooks: [{ type: 'command', command: 'my-stop' }] }] })
const taken = (one: HookOwner): HookOwner => ({ ...one, hooks: takenOf(one.name, one.hooks, 'line') })

const LINE: StoredOrder = { mode: 'line', names: [SCV, 'caveman', OWN, 'rtk'] }
const cardWith = (owners: HookOwner[], own: OrderHook[], stored: StoredOrder, note: OrderNote = NO_NOTE) => cardOf({ owners, own, stored, note }) as OrderCard

// ── who has which hooks ──────────────────────────────────────────────────────

test('order T5a 앱이 알린 훅에 그 플러그인의 파일이 적은 시간 한도가 붙는다 — 창의 다섯 때만', () => {
  const file = JSON.stringify({
    hooks: {
      PreToolUse: [
        { matcher: 'Bash', hooks: [{ type: 'command', command: 'rtk hook', timeout: 7 }] },
        { hooks: [{ type: 'command', command: 'log' }] },
      ],
      UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'say' }] }],
      SessionStart: [{ hooks: [{ type: 'command', command: 'open' }] }],
      SubagentStop: [{ hooks: [{ type: 'command', command: 'sub' }] }],
    },
  })
  const announced = [
    { event: 'PreToolUse', matcher: 'Bash', type: 'command', command: 'rtk hook' },
    { event: 'PreToolUse', type: 'command', command: 'log' },
    { event: 'UserPromptSubmit', type: 'command', command: 'say' },
    { event: 'SessionStart', type: 'command', command: 'open' },
    { event: 'SubagentStop', type: 'command', command: 'sub' },
  ]
  expect(hooksOf(announced, hooksInText(file)).map(one => [one.event, one.matcher, one.command, one.timeoutMs, one.isAble])).toEqual([
    ['PreToolUse', 'Bash', 'rtk hook', 7000, true],
    ['PreToolUse', '', 'log', 600_000, true],
    ['UserPromptSubmit', '', 'say', 30_000, true],
    ['SessionStart', '', 'open', 600_000, false],
  ])
  expect([limitOf('Stop', 0), limitOf('Stop', -1), limitOf('Stop', '5'), limitOf('Stop', 9999), limitOf('Stop', 0.5)]).toEqual([600_000, 600_000, 600_000, 600_000, 500])
})

test('order T10a 앱만 돌릴 수 있는 훅은 순서에 넣지 않는다 — 뒤에서 도는 것 · 한 번만 도는 것 · 다른 종류 · 파일에 없는 것', () => {
  const written = (extra: object, command = 'x') => hooksInText(JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ type: 'command', command, ...extra }] }] } }))
  const able = (extra: object, announced: object = {}, command = 'x') => hooksOf([{ event: 'PreToolUse', type: 'command', command, ...announced }], written(extra, command)).map(one => one.isAble)
  expect(able({ timeout: 3, statusMessage: 'on it' })).toEqual([true])
  for (const extra of [{ async: true }, { asyncRewake: true }, { if: 'Bash(git *)' }, { once: true }, { shell: 'powershell' }, { something: 1 }]) expect([extra, able(extra)]).toEqual([extra, [false]])
  expect(able({}, { args: ['-c'] })).toEqual([false])
  expect(able({}, { type: 'prompt' })).toEqual([false])
  // a value the person was asked for: only the app can fill it in
  expect(able({}, {}, 'run ${user_config.key}')).toEqual([false])
  // announced by the app, and in none of its files
  expect(hooksOf([{ event: 'Stop', type: 'command', command: 'y' }], written({})).map(one => one.isAble)).toEqual([false])
})

test('order T5b 매니페스트가 적은 훅 파일과 스스로 가진 훅을 읽는다 — 깨진 글은 빈 것으로', () => {
  expect(manifestHooks(JSON.stringify({ name: 'a', hooks: './hooks/other.json' }))).toEqual({ files: ['hooks/other.json'], hooks: [], hasOptions: false })
  const held = manifestHooks(JSON.stringify({ hooks: ['./a.json', { Stop: [{ hooks: [{ type: 'command', command: 'z' }] }] }], userConfig: { key: { type: 'string' } } }))
  expect([held.files, held.hooks.map(one => [one.event, one.hook.command]), held.hasOptions]).toEqual([['a.json'], [['Stop', 'z']], true])
  for (const bad of ['', '{', '[]', '3']) expect(manifestHooks(bad)).toEqual({ files: [], hooks: [], hasOptions: false })
  for (const bad of ['', '{', '{"hooks":3}', '{"hooks":{"Stop":3}}', '{"hooks":{"Stop":[{"hooks":[3]}]}}']) expect(hooksInText(bad)).toEqual([])
})

test('order T10b 순서대로일 때만, SCV 것이 아닌 것만 가져온다 — 나머지는 앱에 남는다', () => {
  const announced = [
    { event: 'PreToolUse', matcher: 'Bash', type: 'command', command: 'rtk rewrite' },
    { event: 'SubagentStop', type: 'command', command: 'sub' },
  ]
  expect(takenOf('rtk', RTK.hooks, 'together').map(one => one.isTaken)).toEqual([false])
  expect(takenOf('rtk', RTK.hooks, 'line').map(one => one.isTaken)).toEqual([true])
  expect(takenOf(SCV, SCV_OWNER.hooks, 'line').some(one => one.isTaken)).toBe(false)
  expect(leftOf(announced, takenOf('rtk', RTK.hooks, 'line'))).toEqual([announced[1]])
  expect(leftOf(announced, takenOf('rtk', RTK.hooks, 'together'))).toEqual(announced)
  // a hook only the app can run stays with it in either way
  expect(takenOf('x', [hook('Stop', 'x', { isAble: false })], 'line')[0]?.isTaken).toBe(false)
})

test('order T5c 이름 — 같은 이름의 플러그인 둘은 온 이름으로, 내 훅은 자기 자리로, 훅이 없는 것은 빠진다', () => {
  const twin = owner('rtk', [hook('Stop', 'z')], 'other')
  expect(everyone([SCV_OWNER, RTK, twin], MINE).map(one => one.name)).toEqual([SCV, 'rtk@shop', 'rtk@other', OWN])
  expect(everyone([SCV_OWNER, RTK, owner('none', [])], []).map(one => one.name)).toEqual([SCV, 'rtk'])
  expect([shownName(SCV), shownName(OWN), shownName(APP), shownName('rtk')]).toEqual(['SCV', '내 훅', '앱', 'rtk'])
  // the person's own hooks are always the app's to run
  expect(MINE.map(one => [one.event, one.isAble, one.isTaken])).toEqual([
    ['PreToolUse', false, false],
    ['Stop', false, false],
  ])
  expect(ownHooks(undefined)).toEqual([])
})

// ── the order ────────────────────────────────────────────────────────────────

test('order T12a 저장한 순서 — 없으면 SCV · 내 훅 · 이름 차례, 새로 온 것은 맨 뒤, 없는 것은 빠진다', () => {
  expect(parseOrder([], ['rtk', OWN, 'caveman', SCV])).toEqual([SCV, OWN, 'caveman', 'rtk'])
  expect(parseOrder(['rtk', SCV], [SCV, 'rtk', 'caveman'])).toEqual(['rtk', SCV, 'caveman'])
  expect(parseOrder(['gone', 'rtk', SCV], [SCV, 'rtk'])).toEqual(['rtk', SCV])
  expect(parseStored({ mode: 'line', names: ['a', 'a', 3, ''] })).toEqual({ mode: 'line', names: ['a'] })
  for (const bad of [undefined, null, 3, 'line', [], { mode: 'other' }]) expect(parseStored(bad)).toEqual(NO_ORDER)
})

test('order T12b ▲▼ 는 한 자리만 옮기고, 끝에서는 그대로 — 여기 없는 것은 저장한 자리를 지킨다', () => {
  const shown = [SCV, 'caveman', 'rtk']
  expect(moveName(shown, 'rtk', -1)).toEqual([SCV, 'rtk', 'caveman'])
  expect(moveName(shown, SCV, 1)).toEqual(['caveman', SCV, 'rtk'])
  expect(moveName(shown, SCV, -1)).toEqual(shown)
  expect(moveName(shown, 'rtk', 1)).toEqual(shown)
  expect(moveName(shown, 'nobody', 1)).toEqual(shown)
  // 'other' is in another project's session: its place among the stored names stays
  expect(placeNames([SCV, 'other', 'rtk'], ['rtk', SCV])).toEqual(['rtk', 'other', SCV])
  expect(placeNames([SCV], ['rtk', SCV, 'new'])).toEqual(['rtk', SCV, 'new'])
  expect(placeNames([], shown)).toEqual(shown)
})

test('order T7a 도구에 맞는 훅 — 이름 묶음 · 무늬 · 옛 이름, 깨진 무늬는 맞지 않는다', () => {
  const at = (matcher: string, tool: string) => fits(matcher, tool)
  expect([at('', 'Bash'), at('*', 'Bash'), at('Bash', 'Bash'), at('Bash', 'BashOutput')]).toEqual([true, true, true, false])
  expect([at('Write|Edit', 'Edit'), at('Write, Edit', 'Edit'), at('Write|Edit', 'NotebookEdit')]).toEqual([true, true, false])
  expect([at('mcp__.*', 'mcp__a__b'), at('mcp__.*', 'Bash'), at('^Notebook', 'NotebookEdit')]).toEqual([true, false, true])
  expect([at('Task', 'Agent'), at('Agent', 'Agent'), at('^Task$', 'Agent')]).toEqual([true, true, true])
  expect(at('(', 'Bash')).toBe(false)
})

test('order T7b 도구를 쓰기 전 — 내 것은 앞뒤로 나뉘고, 앱이 도는 자리는 한 곳이다', () => {
  const all = everyone([SCV_OWNER, taken(RTK), taken(owner('cover', [hook('PreToolUse', 'cover')]))], MINE)
  const who = (order: string[], tool = 'Bash') => {
    const line = lineOf(all, order, 'PreToolUse', tool)

    return [line.before.map(one => one.who), line.left, line.after.map(one => one.who)]
  }
  expect(who([SCV, 'rtk', OWN, 'cover'])).toEqual([['rtk'], [OWN], ['cover']])
  expect(who([OWN, 'rtk', SCV, 'cover'])).toEqual([[], [OWN], ['rtk', 'cover']])
  // where nothing of the person's own means the tool, SCV's place does not matter: its check stands at both ends
  expect(who(['rtk', SCV, OWN, 'cover'], 'Write')).toEqual([[], [], ['cover']])
  // the other moments: SCV's own place is where the app's bundle runs
  const after = everyone([SCV_OWNER, taken(owner('a', [hook('PostToolUse', 'a')])), taken(owner('b', [hook('PostToolUse', 'b')]))], [])
  const line = lineOf(after, ['a', SCV, 'b'], 'PostToolUse', 'Bash')
  expect([line.before.map(one => one.who), line.after.map(one => one.who)]).toEqual([['a'], ['b']])
})

test('order T7c 같은 명령이 두 무늬에 걸려도 한 번만 돈다', () => {
  const twice = taken(owner('t', [hook('PreToolUse', 'one', { matcher: 'Bash' }), hook('PreToolUse', 'one'), hook('PreToolUse', 'two')]))
  expect(lineOf([twice], ['t'], 'PreToolUse', 'Bash').after.map(one => one.command)).toEqual(['one', 'two'])
})

test('order T8a SCV 만이면 돌릴 것도 없고, 덮일 수 있는 것은 앱이 둘 이상을 한꺼번에 돌릴 때뿐', () => {
  const alone = everyone([SCV_OWNER], [])
  const line = lineOf(alone, [SCV], 'PreToolUse', 'Bash')
  expect([line.before.length, line.after.length, line.left.length]).toEqual([0, 0, 0])
  expect(canCover(alone, 'Bash')).toBe(false)
  expect(canCover(everyone([SCV_OWNER, RTK], []), 'Bash')).toBe(false)
  expect(canCover(everyone([SCV_OWNER, RTK], MINE), 'Bash')).toBe(true)
  expect(canCover(everyone([SCV_OWNER, RTK], MINE), 'Write')).toBe(false)
  expect(canCover(everyone([SCV_OWNER, taken(RTK)], MINE), 'Bash')).toBe(false)
  // a plugin with two hooks of its own can lose one of them to the other
  expect(canCover([owner('t', [hook('PreToolUse', 'one'), hook('PreToolUse', 'two')])], 'Bash')).toBe(true)
})

test('order T9a 한 번 더 보는 것은 막는 검사 둘뿐 — 바뀐 것이 없으면 보지 않는다', () => {
  const all = everyone([SCV_OWNER, RTK], [])
  const at = (tool: string) => checksOf(all, tool).map(one => /gate-\w+/.exec(one.command)?.[0])
  expect([at('Bash'), at('Edit'), at('Read')]).toEqual([['gate-bash'], ['gate-write'], []])
  // it may take longer than the app gives the same hook (5 seconds): cut off, the changed command would run unseen
  const limitAt = (timeoutMs: number) => checksOf([owner(SCV, [hook('PreToolUse', 'gate-bash', { timeoutMs })])], 'Bash').map(one => one.timeoutMs)
  expect([limitAt(5000), limitAt(600_000)]).toEqual([[30_000], [600_000]])
  expect(needsCheck({ command: 'ls', timeout: 3 }, { timeout: 3, command: 'ls' })).toBe(false)
  expect(needsCheck({ command: 'ls' }, { command: 'rtk ls' })).toBe(true)
  expect(refusalOf(undefined, { command: 'b' }, { command: 'a' })).toBeUndefined()
  expect(refusalOf('안 됨', { command: 'git push' }, { command: 'npm test' })).toBe('안 됨\n[SCV] 다른 훅이 바꾼 명령을 검사한 것이다 — 바뀐 명령: git push')
})

// ── one hook ─────────────────────────────────────────────────────────────────

test('order T7d 훅이 받는 글 — 앱이 주는 것과 같은 칸, 모르는 것은 적지 않는다', () => {
  const base = { session_id: 's', transcript_path: '/t.jsonl', cwd: '/work', prompt_id: 'p', permission_mode: 'default', agent_id: 'a1', agent_type: 'general-purpose', effort: { level: 'high' }, model: 'm', context_window: { context_window_size: 200_000 } }
  const call = { tool: 'Bash', id: 'toolu_1', input: { command: 'ls' } }
  expect(Object.keys(inputOf(base, call)).sort()).toEqual(['agent_id', 'agent_type', 'context_window', 'cwd', 'effort', 'hook_event_name', 'model', 'permission_mode', 'prompt_id', 'session_id', 'tool_input', 'tool_name', 'tool_use_id', 'transcript_path'])
  const bare = inputOf({ session_id: 's', transcript_path: '', cwd: '/work', prompt_id: undefined }, call)
  expect(Object.keys(bare).sort()).toEqual(['cwd', 'hook_event_name', 'session_id', 'tool_input', 'tool_name', 'tool_use_id', 'transcript_path'])
  expect([bare.hook_event_name, bare.tool_name, bare.tool_input, bare.tool_use_id]).toEqual(['PreToolUse', 'Bash', { command: 'ls' }, 'toolu_1'])
  expect(lastingOf({ permission_mode: 'plan', model: 'm', prompt: 'hi', session_id: 's' })).toEqual({ permission_mode: 'plan', model: 'm' })
  // when a prompt is sent no model is at work yet: nothing of one is in it
  expect(promptInput(base, 'hi')).toEqual({ session_id: 's', transcript_path: '/t.jsonl', cwd: '/work', prompt_id: 'p', permission_mode: 'default', agent_id: 'a1', agent_type: 'general-purpose', hook_event_name: 'UserPromptSubmit', prompt: 'hi' })
})

test('order T7q 모델은 앱이 마지막에 준 것 — 준 적이 없거나 다른 모델을 고른 뒤면 세션이 말하는 것', () => {
  expect([isModelOld({}, 'big'), isModelOld({ model: 'big' }, 'big'), isModelOld({ model: 'big[1m]' }, 'big'), isModelOld({ model: 'big' }, 'small'), isModelOld({}, '')]).toEqual([true, false, false, true, false])
  expect(withModel({ permission_mode: 'plan', model: 'big' }, 'small', 200_000)).toEqual({ permission_mode: 'plan', model: 'small', context_window: { context_window_size: 200_000 } })
})

test('order T7r 말이 앱의 때와 만난다 — 같은 글의 것, 없으면 가장 먼저 보낸 것', () => {
  const waiting = [{ prompt: 'a' }, { prompt: 'b' }]
  expect([aheadOf(waiting, 'b'), aheadOf(waiting, 'a'), aheadOf(waiting, 'changed'), aheadOf([], 'a')]).toEqual([1, 0, 0, 0])
})

test('order T7e 훅의 명령 — 자리표가 폴더로 바뀌고, 자료 폴더는 우리 것 옆이다', () => {
  expect(commandOf('sh "${CLAUDE_PLUGIN_ROOT}/a.sh" "${CLAUDE_PLUGIN_DATA}" "${CLAUDE_PROJECT_DIR}" $HOME', { root: '/p/a', data: '/d/a', project: '/work' })).toBe('sh "/p/a/a.sh" "/d/a" "/work" $HOME')
  expect(dataFolderOf('/home/u/.claude/plugins/data/scv-dashboard-scv-claude-code', 'rtk@my.shop')).toBe('/home/u/.claude/plugins/data/rtk-my-shop')
  expect([dataFolderOf('/d/ours/', 'a@b'), dataFolderOf('', 'a@b')]).toEqual(['/d/a-b', ''])
})

test('order T7f 훅의 답 — 0 은 글, 2 는 거절, 나머지는 실패(바꾸지 않음)', () => {
  const said = (event: OrderEvent, stdout: string, exitCode = 0, stderr = '') => answerOf('x', event, { exitCode, stdout, stderr })
  const own = (fields: object) => JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...fields } })
  expect(said('PreToolUse', own({ updatedInput: { command: 'rtk ls' }, permissionDecision: 'allow' }))).toEqual({ who: 'x', notes: [], isAllowed: true, input: { command: 'rtk ls' } })
  expect(said('PreToolUse', own({ permissionDecision: 'deny', permissionDecisionReason: '안 됨' })).deny).toBe('안 됨')
  expect(said('PreToolUse', own({ permissionDecision: 'ask' })).ask).toBe('')
  expect(said('PreToolUse', '{"decision":"block","reason":"옛 말"}').deny).toBe('옛 말')
  expect(said('PreToolUse', '{"continue":false,"stopReason":"멈춤"}').deny).toBe('멈춤')
  expect(said('PreToolUse', '', 2, '  안 돼요\n')).toEqual({ who: 'x', notes: [], deny: '안 돼요' })
  expect(said('PreToolUse', own({ updatedInput: { command: 'y' } }), 1)).toEqual({ who: 'x', notes: [], failure: 'fail' })
  expect(answerOf('x', 'PreToolUse', { failure: 'timeout' })).toEqual({ who: 'x', notes: [], failure: 'timeout' })
  // plain words go to the model only when a message was sent
  expect(said('UserPromptSubmit', 'short words please\n').notes).toEqual(['short words please'])
  expect(said('PreToolUse', 'just a log line').notes).toEqual([])
  expect(said('Stop', '{"decision":"block","reason":"더 할 일"}').deny).toBe('더 할 일')
  expect(said('PostToolUse', '{"hookSpecificOutput":{"updatedToolOutput":"short","additionalContext":"n"}}')).toEqual({ who: 'x', notes: ['n'], output: 'short' })
  // half a JSON, a list, a number: nothing said
  for (const bad of ['{"decision"', '[1]', '3', '']) expect(said('PreToolUse', bad)).toEqual({ who: 'x', notes: [] })
})

test('order T7g 답 하나가 다음 것의 입력이 되고, 여러 답이 하나로 모인다', () => {
  expect(nextInput({ command: 'a' }, { input: { command: 'b' } })).toEqual({ command: 'b' })
  expect(nextInput({ command: 'a' }, {})).toEqual({ command: 'a' })
  const folded = foldAnswers([
    { notes: ['1'], isAllowed: true, input: { command: 'b' } },
    { notes: ['2'], ask: '물어봄' },
    { notes: [], input: { command: 'c' } },
  ])
  expect(folded).toEqual({ notes: ['1', '2'], ask: '물어봄', input: { command: 'c' } })
  expect(foldAnswers([{ notes: [], deny: 'a' }, { notes: [], ask: 'q' }, { notes: [], deny: 'b' }])).toEqual({ notes: [], deny: 'a\nb' })
  expect(foldAnswers([])).toEqual({ notes: [] })
})

test('order T7h 앱의 답과 우리 답을 합쳐 앱의 말로 돌려준다 — 거절에는 바꾼 명령도 허락도 싣지 않는다', () => {
  const under = { allow: true as const, updatedInput: { command: 'b' }, additionalContext: ['n'], retry: 1 }
  expect(toApp('PreToolUse', foldAnswers([fromApp(under)]), under)).toEqual(under)
  expect(toApp('PreToolUse', { notes: [], deny: '안 됨', input: { command: 'c' }, isAllowed: true }, under)).toEqual({ retry: 1, deny: '안 됨' })
  expect(toApp('Stop', foldAnswers([{ notes: ['a'] }, fromApp({ block: '더' }), { notes: ['b'], deny: '그리고' }]), {})).toEqual({ block: '더\n그리고', additionalContext: ['a', 'b'] })
  expect(toApp('UserPromptSubmit', foldAnswers([fromApp({ sessionTitle: 't' })]), {})).toEqual({ sessionTitle: 't' })
  expect(toApp('PostToolUse', foldAnswers([{ notes: [], output: 'short' }]), {})).toEqual({ updatedToolOutput: 'short' })
  expect(toApp('PreToolUse', foldAnswers([fromApp({})]), {})).toEqual({})
})

// ── what was covered ─────────────────────────────────────────────────────────

const row = (id: string, at: string, command: string | null, event = 'PreToolUse') =>
  JSON.stringify({
    type: 'attachment',
    timestamp: at,
    attachment: { type: 'hook_success', hookEvent: event, toolUseID: id, command: 'sh x', stdout: command === null ? '' : `${JSON.stringify({ hookSpecificOutput: { hookEventName: event, updatedInput: { command } } })}\n` },
  })

test('order T6a 사라진 명령과 실행된 명령을 대화 기록에서 찾는다', () => {
  const tail = ['half a line of an older row"}', row('t1', '2026-12-25T01:00:00.200Z', 'pnpm test'), row('t1', '2026-12-25T01:00:00.100Z', 'rtk npm test'), row('t1', '2026-12-25T01:00:00.300Z', null), row('t2', '2026-12-25T01:00:00.400Z', 'other')].join('\n')
  expect(coveredOf(tail, 't1', { command: 'pnpm test' })).toEqual({ lost: 'rtk npm test', ran: 'pnpm test' })
  expect(coveredOf(tail, 't2', { command: 'other' })).toBeNull()
  expect(coveredOf(tail, 't3', { command: 'x' })).toBeNull()
  expect(coveredOf('', 't1', { command: 'x' })).toBeNull()
})

test('order T6e 도구의 답이 기록에 선 뒤에야 그 호출이 다 쓰인 것이다', () => {
  const said = JSON.stringify({ attachment: { type: 'hook_success', toolUseID: 't1' } })
  const answered = JSON.stringify({ message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } })
  expect([isCallWritten('', 't1'), isCallWritten(said, 't1'), isCallWritten(`${said}\n${answered}`, 't1'), isCallWritten(answered, 't2'), isCallWritten(answered, '')]).toEqual([false, false, true, false, false])
})

test('order T6b 하나만 바꿨거나 둘이 같은 말을 했으면 덮임이 아니다', () => {
  expect(coveredBy([{ command: 'a' }], { command: 'a' })).toBeNull()
  expect(coveredBy([{ command: 'a' }, { command: 'a' }], { command: 'a' })).toBeNull()
  expect(coveredBy([], { command: 'a' })).toBeNull()
  // the app gives the command that ran back with more beside it
  expect(coveredBy([{ command: 'a' }, { command: 'b' }], { command: 'b', description: 'd' })).toEqual({ lost: 'a', ran: 'b' })
  expect(coveredBy([{ file_path: '/x', content: 'a' }, { file_path: '/y', content: 'a' }], { file_path: '/y', content: 'a' })).toEqual({ lost: 'file_path: /x', ran: 'file_path: /y' })
  expect(withCovered({ ...NO_NOTE, covered: { lost: 'x', ran: 'y', count: 2 } }, { lost: 'a', ran: 'b' }).covered).toEqual({ lost: 'a', ran: 'b', count: 3 })
})

test('order T6c 명령은 한 줄로 줄여 적는다 — 긴 글은 끝을 자른다', () => {
  expect(inputText({ command: 'a \n  b' })).toBe('a b')
  expect(inputText({ command: 'x'.repeat(500) }).length).toBe(200)
  expect(inputText({ a: 1, b: 2 }, { a: 1, b: 3 })).toBe('b: 2')
  expect([inputText(null), inputText({})]).toEqual(['', ''])
  expect(transcriptOf('/a/b.jsonl', undefined)).toBe('/a/b.jsonl')
  expect(transcriptOf('/a/b.jsonl', 'a1')).toBe('/a/b/subagents/agent-a1.jsonl')
})

// ── the card, against the approved picture ───────────────────────────────────

const rowsOf = (card: OrderCard) => card.rows.map(one => [one.label, lineWords(one.value, same)])

test('order T5d SCV 만 있으면 한 줄 — 플러그인도 내 훅도 없음', () => {
  const card = cardWith([SCV_OWNER], [], NO_ORDER)
  expect([orderFoldLine(card, same), card.rows, card.fold, card.order]).toEqual(['SCV 만', [], [], []])
  expect(cardOf({ owners: [], own: [], stored: NO_ORDER, note: NO_NOTE })).toBeNull()
  // nothing announced yet: the card says when it will be seen
  const unheard = cardOf({ owners: null, own: [], stored: NO_ORDER, note: NO_NOTE }) as OrderCard
  expect([unheard.isUnheard, orderFoldLine(unheard, same)]).toEqual([true, '↻ 뒤에 보임'])
})

test('order T11a 함께 — 때마다 누가 도는지, 덮인 명령은 노란 줄로', () => {
  const note: OrderNote = { ...NO_NOTE, covered: { lost: 'rtk npm test', ran: 'pnpm test', count: 1 } }
  const card = cardWith([SCV_OWNER, CAVEMAN, RTK], MINE, { mode: 'together', names: [SCV, 'caveman', OWN, 'rtk'] }, note)
  expect(rowsOf(card)).toEqual([
    ['세션을 열 때', 'SCV · caveman'],
    ['말을 보낼 때', 'SCV · caveman'],
    ['도구를 쓰기 전', 'SCV · 내 훅 · rtk'],
    ['도구를 쓴 뒤', 'SCV'],
    ['답이 끝날 때', 'SCV · 내 훅'],
  ])
  expect(orderFoldLine(card, same)).toBe('덮임 1 · SCV · caveman · 내 훅 · rtk')
  expect(card.covered).toEqual({
    count: 1,
    label: '도구를 쓰기 전',
    rows: [
      { label: '사라짐', value: 'rtk npm test' },
      { label: '실행됨', value: 'pnpm test' },
    ],
  })
  expect([card.mode, card.passed, card.failed, card.isDue]).toEqual(['together', null, null, false])
})

test('order T11b 순서대로 — 화살표로 이어지고, SCV 검사는 앞뒤에, 명령이 이어진 과정이 보인다', () => {
  const note: OrderNote = {
    ...NO_NOTE,
    passed: {
      first: 'npm test',
      steps: [
        { who: OWN, text: 'pnpm test' },
        { who: 'rtk', text: 'rtk pnpm test' },
      ],
    },
  }
  const card = cardWith([SCV_OWNER, taken(CAVEMAN), taken(RTK)], MINE, LINE, note)
  expect(rowsOf(card)).toEqual([
    ['세션을 열 때', 'SCV · caveman'],
    ['말을 보낼 때', 'SCV → caveman'],
    ['도구를 쓰기 전', 'SCV 검사 → 내 훅 → rtk → SCV 검사'],
    ['도구를 쓴 뒤', 'SCV'],
    ['답이 끝날 때', 'SCV · 내 훅'],
  ])
  expect(orderFoldLine(card, same)).toBe('SCV → caveman → 내 훅 → rtk')
  expect(card.passed).toEqual({
    label: '도구를 쓰기 전',
    rows: [
      { label: '처음', value: 'npm test' },
      { label: '내 훅', value: 'pnpm test' },
      { label: 'rtk', value: 'rtk pnpm test' },
    ],
  })
  expect(card.order).toEqual([
    { id: SCV, name: 'SCV' },
    { id: 'caveman', name: 'caveman' },
    { id: OWN, name: '내 훅' },
    { id: 'rtk', name: 'rtk' },
  ])
})

test('order T10c 순서를 못 정하는 것 · 실패한 것 · 아직 안 바뀐 것이 카드에 적힌다', () => {
  const agent = owner('judge', [hook('PreToolUse', 'judge', { isAble: false })])
  const failed: OrderNote = { ...NO_NOTE, failed: { who: 'rtk', event: 'PreToolUse', why: 'timeout' } }
  const card = cardWith([SCV_OWNER, taken(RTK), agent], [], { mode: 'line', names: [] }, failed)
  expect([card.unordered, card.failed, card.isDue]).toEqual([['judge'], { who: 'rtk', label: '도구를 쓰기 전', why: 'timeout' }, false])
  expect(rowsOf(card)[2]).toEqual(['도구를 쓰기 전', 'SCV 검사 → judge → rtk → SCV 검사'])
  // switched to 순서대로 in an open session: the app still runs rtk's hook until the next load
  const due = cardWith([SCV_OWNER, RTK], [], { mode: 'line', names: [] })
  expect([due.isDue, rowsOf(due)[2], orderFoldLine(due, same), due.unordered]).toEqual([true, ['도구를 쓰기 전', 'SCV · rtk'], 'SCV · rtk', []])
  expect([isDue([RTK]), isDue([taken(RTK)]), isDue([SCV_OWNER])]).toEqual([true, false, false])
})

test('order T5e 순서를 정할 것이 없으면 단추도 목록도 없다 — 내 훅만 · 세션을 열 때만', () => {
  expect(cardWith([SCV_OWNER], MINE, NO_ORDER).order).toEqual([])
  const opener = owner('hello', [hook('SessionStart', 'hi', { isAble: false })])
  const card = cardWith([SCV_OWNER, opener], [], LINE)
  expect([card.order, card.isDue, orderFoldLine(card, same)]).toEqual([[], false, 'SCV · hello'])
})

test('order T11c 영어 · 일본어 — 카드의 글에 한글이 남지 않는다', () => {
  const note: OrderNote = { covered: { lost: 'rtk npm test', ran: 'pnpm test', count: 12 }, passed: { first: 'npm test', steps: [{ who: OWN, text: 'pnpm test' }, { who: APP, text: 'x' }] }, failed: { who: 'rtk', event: 'Stop', why: 'fail' } }
  const cards = [
    cardWith([SCV_OWNER], [], NO_ORDER),
    cardWith([SCV_OWNER, CAVEMAN, RTK], MINE, NO_ORDER, note),
    cardWith([SCV_OWNER, taken(CAVEMAN), taken(RTK)], MINE, LINE, note),
    cardOf({ owners: null, own: [], stored: NO_ORDER, note: NO_NOTE }) as OrderCard,
  ]
  for (const pack of [PACKS.english, PACKS.japanese]) {
    const say = toLang(pack ?? null)
    const texts = cards.flatMap(card => [
      orderFoldLine(card, say),
      ...card.rows.flatMap(one => [say(one.label), lineWords(one.value, say)]),
      ...[card.covered, card.passed].flatMap(one => (one ? [say(one.label), ...one.rows.map(each => say(each.label))] : [])),
      ...card.order.map(one => say(one.name)),
      card.failed ? say(card.failed.label) : '',
    ])
    expect(texts.filter(text => KOREAN.test(text))).toEqual([])
  }
  const english = toLang(PACKS.english ?? null)
  expect(orderFoldLine(cards[1] as OrderCard, english)).toBe('Overwritten 12 · SCV · my hooks · caveman · rtk')
  expect(lineWords([['SCV 검사'], ['내 훅'], ['rtk']], english)).toBe('SCV check → my hooks → rtk')
})

test('order T12c 원격 창 — 보낸 카드가 그대로 읽히고, 다른 모양은 읽지 않는다', () => {
  const note: OrderNote = { covered: { lost: 'a', ran: 'b', count: 1 }, passed: null, failed: { who: 'rtk', event: 'PreToolUse', why: 'fail' } }
  for (const card of [cardWith([SCV_OWNER, CAVEMAN, RTK], MINE, NO_ORDER, note), cardWith([SCV_OWNER, taken(RTK)], MINE, LINE, note), cardWith([SCV_OWNER], [], NO_ORDER)]) expect(parseOrderCard(JSON.parse(JSON.stringify(card)))).toEqual(card)
  for (const bad of [undefined, null, 'x', [], {}, { fold: [], unordered: [], rows: 'x', order: [] }, { fold: [[3]], unordered: [], rows: [], order: [] }]) expect(parseOrderCard(bad)).toBeNull()
})
