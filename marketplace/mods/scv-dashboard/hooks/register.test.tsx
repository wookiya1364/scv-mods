import { expect, mock, test } from 'claude-code/testing'
import type { Engine, TestBody } from 'claude-code/testing'

type On = Parameters<TestBody>[1]

import {
  applyTaskEvent,
  deriveStages,
  progressNotes,
  staleStepsOf,
  stepNowLine,
  agoWords,
  whenWords,
  addedSplitOf,
  splitWords,
  currentPlanOf,
  hasOthers,
  knownSessions,
  otherRows,
  othersAtWork,
  ownSignals,
  nowBarOf,
  nowDotSvg,
  pickerOptions,
  staleNoticeText,
  needsReread,
  rangeHint,
  describeTool,
  estimateEta,
  formatDuration,
  mergeTests,
  parsePlan,
  parseTestOutput,
  applyBlocks,
  barColor,
  headline,
  nextAction,
  statusWords,
  returnLine,
  titleOf,
  describeRole,
  nodeIconSvg,
  stageRole,
  STEP_TOOL,
  applySignal,
  buildStepPrompt,
  checkSignal,
  mergeMarks,
  activeSteps,
  nextStarted,
  stepDurationsFromSignals,
  estimateFromDurations,
  buildAlertText,
  classifyTurnEnd,
  isMainLoop,
  permissionWaitOf,
  agentLines,
  applyAgentEvent,
  ancestorsOf,
  planPromptFill,
  suggestNext,
  usageAlerts,
  heardUsage,
  sharedUsageOf,
  usageAge,
  usageToShow,
  usageLine,
  contextLine,
  isMirrorDue,
  isOwnAddress,
  isViewerOf,
  hostLabel,
  mirrorAddress,
  sessionName,
  mirrorText,
  parseMirror,
  definedFromCatalog,
  extractMarked,
  parseCatalog,
  usedNames,
  writtenCode,
  doneFunctions,
  firstClause,
  archivedAtOf,
  parsePlans,
  pickerPlans,
  applyTurn,
  isBackgroundStart,
  turnStateOf,
  NODE_COLOR,
  hasMotion,
  justDoneOf,
  motionOf,
  nodeMotionSvg,
  stepPictureOf,
  MOTION_WIDTH,
  NO_VERSIONS,
  isUnread,
  NO_UPDATE_RUN,
  compareVersions,
  manifestVersion,
  parseUpdateCheck,
  latestTagVersion,
  versionsOf,
  hasNewer,
  versionText,
  versionRow,
  newVersionNotice,
  updateArgv,
  parseUpdateResult,
  reloadOutcome,
  reloadFallback,
  nowPlanOf,
  nowText,
  isNowAsk,
  NOW_TITLE,
} from './model'
import type { Plan, StepSignal } from '../types'

const PANE = {
  plugin: 'scv-dashboard',
  component: 'Pane',
  requestId: 'scv-dashboard',
  props: {
    title: 'SCV',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 60 },
    view: {},
  },
} as const

const plan = (opts: { title: string; status: string; steps: string[]; tests?: string[]; pipeline?: string[] }) => ({
  planText: `---\ntitle: ${opts.title}\nstatus: ${opts.status}\n---\n\n## 순수함수 · 파이프라인 (Pure functions & pipeline)\n\n| # | 단계 | 하는 일 | 받는 값 → 돌려주는 값 | 순수/부수효과 |\n|---|---|---|---|---|\n${(opts.pipeline ?? []).map((row, i) => `| ${i + 1} | ${row} |`).join('\n')}\n\n## Suggested path\n\n${opts.steps.map((step, i) => `${i + 1}. ${step}`).join('\n')}\n\n## Related Documents\n`,
  testsText: `# Tests\n\n## Test scenarios\n\n${(opts.tests ?? []).map((name, i) => `### T${i + 1}. ${name}\n`).join('\n')}\n## How to run\n\n\`\`\`bash\nnpm run verify-dashboard\n\`\`\`\n`,
})

const st = (name: string, state: 'done' | 'doing' | 'blocked' | 'waiting' | 'yourTurn') => ({ name, state, refs: [] as string[] })

const ELEVEN = ['[x] a', '[x] b', '[x] c', '[x] d', '[x] e', '[~] f', 'g', 'h', 'i', 'j', 'k']

// The output files of background jobs the now-view tests set up, and the ones the mod read.
const JOB_OUTPUTS: { files: Record<string, { text: string; mtimeMs: number; size?: number; base64?: string }>; reads: string[] } = { files: {}, reads: [] }

// record: an archived plan's ARCHIVED_AT.md
type Files = Record<string, { planText: string; testsText: string; record?: string }>

const engine = (
  on: On,
  files: Files,
  clock = { at: 1_000_000 },
  archived: Files = {},
  // true: the test answers $.clock itself (mock.clock), so the refresh timer can be advanced
  isClockMocked = false,
  // the project's pure-function dictionary: file name → its text, under scv/core/catalog/pure
  catalog: Record<string, string> = {},
) => {
  const opened: string[] = []
  const panes: { id: string }[] = []
  const store = new Map<string, unknown>()
  // this session's id: a test changes it to stand for a cleared conversation (the id changes, the module lives on)
  const session = { id: 'local-id' }
  const notices: string[] = []
  const copies: string[] = []
  const toasts: string[] = []
  const notify = { isSent: true }
  const processes: string[][] = []
  // what every command answers; `live` (when a test sets it) is what SCV's fixed-folder engine answers instead
  const proc: { stdout: string; live: string | null } = { stdout: '', live: null }
  // what the pane's own commands were started with (working folder · standard input · time limit) and how they end
  const runs: { argv: string[]; cwd?: string; stdin?: string; timeoutMs?: number }[] = []
  const procEnd = { exitCode: 0, stderr: '' }
  // a gate SCV's update (`update.sh apply`) waits at until the test opens it (null: it ends at once, as every other
  // command here does)
  const procGate: { wait: Promise<void> | null } = { wait: null }
  // what SCV's own `ask` prints for a gear, by gear name (none set: the command prints what every other one does)
  const asks: Record<string, string> = {}
  // the commands the pane started and reads as they run (a gear run from the pane): what each was started with, and
  // how the next ones go — the pieces written, the exit code, and for one that does not end by itself a gate it
  // waits at until the test opens it (then `after` is written and it ends). None queued: it writes what every
  // command here prints and ends as they do. ended: how many of them were ended (ran out, or were told to stop).
  const spawns: { argv: string[]; cwd?: string; input?: string }[] = []
  const spawnPlans: { pieces?: string[]; err?: string; code?: number; gate?: Promise<void>; after?: string[] }[] = []
  const spawnEnds = { count: 0 }
  // SCV's gear commands in the order they were started, by either way: 'run …' waited for, 'spawn …' read as it runs
  const gearCalls: string[] = []
  on('process.spawn', async function* (_: unknown, e: { argv: readonly string[]; cwd?: string; input?: string }) {
    spawns.push({ argv: [...e.argv], cwd: e.cwd, input: e.input })
    const at = e.argv.findIndex(word => word.endsWith('/scripts/gear.sh'))
    if (at >= 0) gearCalls.push(`spawn ${e.argv.slice(at + 1).join(' ')}`)
    const how = spawnPlans.shift() ?? { pieces: [proc.stdout], err: procEnd.stderr, code: procEnd.exitCode }
    try {
      for (const text of how.pieces ?? []) if (text) yield { stream: 'stdout' as const, text }
      if (how.err) yield { stream: 'stderr' as const, text: how.err }
      if (how.gate) {
        await how.gate
        for (const text of how.after ?? []) yield { stream: 'stdout' as const, text }
      }

      return { value: { code: how.code ?? 0, signal: null } }
    } finally {
      spawnEnds.count += 1
    }
  } as never)
  // more files this project holds, by the end of their path (settings, gear index, a gear run's state, the installed list)
  const extra: Record<string, string> = {}
  // folders listed for the gear-run state, by the end of their path
  const extraDirs: Record<string, string[]> = {}
  // files listed in a folder (name and when it last changed), by the end of the folder's path
  const extraFiles: Record<string, { name: string; mtimeMs: number }[]> = {}
  // compactions that reached the engine itself (the mod's own answer never does), and what the engine answers
  const compactions: { trigger: string; instructions?: string }[] = []
  on('session.compact', (_, e) => {
    compactions.push({ trigger: e.trigger, instructions: e.instructions })
    return { messages: e.messages, tokensBefore: 500_000, tokensAfter: 40_000 } as never
  })
  const env: Record<string, string | undefined> = { HOME: '/home/u' }
  // the cards under '더 보기' are open here, as every test written before the fold expects; a fold test closes them
  store.set('scv-dashboard:more', true)
  on('env.get', (_, e) => ({ value: env[e.name] }) as never)
  // the prompt box changing with no edit of the person's (a fill, a clear): nothing beneath the mod answers it
  on('prompt.change', (_, e) => ({ text: e.text }) as never)
  const sent: { to: string; text: string }[] = []
  const delivery = { isDelivered: true }
  on('command.register', () => ({ value: { command: 'scv-dashboard' } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__scv-dashboard__${e.name}` } }) as never)
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.panes', () => ({ value: panes as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  if (!isClockMocked) {
    on('clock.now', () => ({ value: clock.at }))
    on('clock.every', () => ({ value: undefined }))
    // the command looks a few times whether the pane was drawn: no wait here
    on('clock.sleep', () => ({ value: undefined }))
  }
  const dir = (name: string) => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false })
  on('fs.list', (_, e) => ({
    value:
      e.path === '/work'
        ? [dir('scv'), dir('marketplace')]
        : /scv\/(promote|archive)$/.test(e.path)
          ? Object.keys(e.path.endsWith('scv/archive') ? archived : files).map(dir)
          : e.path.endsWith('scv/core/catalog/pure')
            ? Object.keys(catalog).map(name => ({ ...dir(name), kind: 'file' as const }))
            : [
                ...(Object.entries(extraDirs).find(([end]) => e.path.endsWith(end))?.[1] ?? []).map(dir),
                ...(Object.entries(extraFiles).find(([end]) => e.path.endsWith(end))?.[1] ?? []).map(one => ({ ...dir(one.name), kind: 'file' as const, mtimeMs: one.mtimeMs })),
              ],
  }))
  on('fs.read', (_, e) => {
    const [, where, slug, file] = e.path.match(/scv\/(promote|archive)\/([^/]+)\/(PLAN|TESTS)\.md$/) ?? []
    const found = slug ? (where === 'archive' ? archived : files)[slug] : undefined
    if (found) return { value: file === 'PLAN' ? found.planText : found.testsText }
    const recorded = e.path.match(/scv\/archive\/([^/]+)\/ARCHIVED_AT\.md$/)?.[1]
    if (recorded && archived[recorded]?.record) return { value: archived[recorded]!.record! }
    const kept = e.path.match(/scv\/core\/catalog\/pure\/([^/]+)$/)?.[1]
    if (kept && catalog[kept] !== undefined) return { value: catalog[kept] }
    const more = Object.entries(extra).find(([end]) => e.path.endsWith(end))?.[1]
    if (more !== undefined) return { value: more }
    // a background job's output file (now-view): which ones were read is kept, to see that only changed files are
    const output = JOB_OUTPUTS.files[e.path]
    if (output) {
      JOB_OUTPUTS.reads.push(e.path)
      // a picture sent as a step's evidence is read as bytes
      if (output.base64 !== undefined && e.as === 'bytes') return { value: { base64: output.base64 } } as never

      return { value: output.text }
    }
    return { deny: `ENOENT ${e.path}` }
  })
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('ui.notify', (_, e) => {
    notices.push(e.text)
    return { value: notify.isSent ? { isSent: true, channel: 'iterm2' } : { isSent: false, reason: 'no-surface' } } as never
  })
  on('ui.copy', (_, e) => {
    copies.push(e.text)
    return { value: { isCopied: true } } as never
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('process.run', (_, e) => {
    processes.push([...e.argv])
    runs.push({ argv: [...e.argv], cwd: e.init?.cwd, stdin: e.init?.stdin, timeoutMs: e.init?.timeoutMs })
    // SCV's own gear commands answer as SCV does: `ask` with the gear's values (when the test set them), `confirm`
    // with the tag it was given and whether the answer was the go-ahead
    const isGear = e.argv[1]?.endsWith('/scripts/gear.sh') === true
    if (isGear) gearCalls.push(`run ${e.argv.slice(2).join(' ')}`)
    const asked = isGear && e.argv[2] === 'ask' ? asks[e.argv[3] ?? ''] : undefined
    const tag = isGear && e.argv[2] === 'confirm' ? /\[기어 확인 ([0-9a-f]{8}:[0-9]+)\]/.exec(e.argv[4] ?? '')?.[1] : undefined
    const liveSaid = e.argv[1]?.endsWith('/scripts/live.sh') === true ? proc.live : null
    const stdout = asked ?? (tag ? `${e.argv[6] === '실행' ? 'GEAR_CONFIRMED' : 'GEAR_DECLINED'}: ${tag}\n` : (liveSaid ?? proc.stdout))
    // SCV's own settings command writes one key of the project's settings file (when the command ends well)
    const settingsAt = e.argv[1]?.endsWith('/scripts/settings-set.sh') === true && procEnd.exitCode === 0 ? Object.keys(extra).find(end => end.endsWith('scv/scv_settings.json')) : undefined
    const [settingsKey, ...settingsValue] = (e.argv[2] ?? '').split('=')
    if (settingsAt && settingsKey && settingsValue.length > 0) extra[settingsAt] = JSON.stringify({ ...(JSON.parse(extra[settingsAt] ?? '{}') as Record<string, unknown>), [settingsKey]: settingsValue.join('=') })
    // … and takes one out (`--unset KEY`)
    if (settingsAt && e.argv[2] === '--unset' && e.argv[3]) extra[settingsAt] = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(extra[settingsAt] ?? '{}') as Record<string, unknown>).filter(([key]) => key !== e.argv[3])))
    // SCV's variants command writes the two variants keys (as core's variants.sh: on | off | count N)
    const variantsAt = e.argv[1]?.endsWith('/scripts/variants.sh') === true && procEnd.exitCode === 0 ? Object.keys(extra).find(end => end.endsWith('scv/scv_settings.json')) : undefined
    if (variantsAt) {
      const file = JSON.parse(extra[variantsAt] ?? '{}') as Record<string, unknown>
      if (e.argv[2] === 'on' || e.argv[2] === 'off') file.SCV_VARIANTS = e.argv[2]
      if (e.argv[2] === 'count') file.SCV_VARIANT_COUNT = e.argv[3]
      extra[variantsAt] = JSON.stringify(file)
    }
    const ended = { value: { exitCode: procEnd.exitCode, stdout, stderr: procEnd.stderr, isStdoutTruncated: false, isStderrTruncated: false } }
    if (procGate.wait && e.argv[1]?.endsWith('/scripts/update.sh') === true && e.argv[2] === 'apply') return procGate.wait.then(() => ended)

    return ended
  })
  on('session.id', () => ({ value: session.id }))
  on('session.send', (_, e) => {
    if (!delivery.isDelivered) return { isDelivered: false, reason: 'no such session' } as never
    sent.push({ to: e.to, text: e.text })
    return { isDelivered: true }
  })
  on('session.receive', (_, e) => ({ text: e.text }))

  return { opened, processes, clock, panes, store, notices, copies, toasts, notify, proc, sent, delivery, runs, procEnd, procGate, extra, extraDirs, extraFiles, compactions, env, asks, spawns, spawnPlans, spawnEnds, gearCalls, session }
}

const start = ($: Engine) =>
  $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

const text = async (ui: { find: (q: { type: 'Text'; text: RegExp }) => Promise<{ text?: string } | undefined> }, pattern: RegExp) =>
  (await ui.find({ type: 'Text', text: pattern }))?.text

// Draws the pane through the engine's own render, which a hook still running may call.
const drawnText = async ($: Engine, surface: string = 'desktop') =>
  JSON.stringify(await $.ui.render({ ...PANE, surface } as never))

// The desktop draws every step flow as one wheel-box picture; a surface without that picture part (the editor)
// still draws a row and a button per step. Tests of what the rows say read the pane there.
const ROWS = 'vscode'

const typed = (value: string) => ({ text: value, wait: false, origin: { kind: 'composer' } }) as const

// ── progress plan ────────────────────────────────────────────────────────────

test('progress T1 진행률은 진행 경로 단계 중 끝난 수 / 전체', async ($, on) => {
  engine(on, { a: plan({ title: '대시보드', status: 'in_progress', steps: ELEVEN }) })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^5\/11$/)).toBe('5/11')
  await ui.unmount()
})

test('progress T2 단계 흐름이 완료·진행·막힘·대기를 구분', async ($, on) => {
  const steps = ['[x] a', '[x] b', '[~] c', '[!] d', 'e']
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps }) })
  expect(deriveStages(parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps }) })).stages.map(s => s.state)).toEqual([
    'done',
    'done',
    'doing',
    'waiting',
    'waiting',
  ])
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })

  expect(await text(ui, /완료 2 · 진행 1 · 막힘 0 · 대기 2/)).toBe('완료 2 · 진행 1 · 막힘 0 · 대기 2 — 단계를 누르면 자세히')
  expect((await ui.find({ type: 'Button', key: 'step-3' }))?.text).toBe('3. c')
  expect(await text(ui, /지금 여기/)).toBe('진행 중  ◀ 지금 여기')
  await ui.unmount()
})

test('progress T2b 단계 흐름 — 신호등 색 노드가 선으로 이어지고, 이름을 누르면 상세, 지금 멈춘 곳 표시', async ($, on) => {
  const done = nodeIconSvg('done', 'doing')
  expect(done).toContain('fill="#3fb950"')
  expect(done).toContain('<line ')
  expect(done).not.toContain('stroke-dasharray')
  const doing = nodeIconSvg('doing', 'waiting')
  expect(doing).toContain('fill="#e3b341"')
  expect(doing).toContain('stroke-dasharray')
  expect(nodeIconSvg('blocked', null)).toContain('fill="#f85149"')
  expect(nodeIconSvg('blocked', null)).not.toContain('<line ')
  expect(nodeIconSvg('waiting', null)).toContain('fill="none" stroke="#6e7681"')

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] 준비', '화면 만들기', '올리기'] }) })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })

  const rows = await ui.findAll({ type: 'Button' })
  expect(rows.filter(row => row.key?.startsWith('step-')).map(row => row.text)).toEqual(['1. 준비', '2. 화면 만들기', '3. 올리기'])
  const icons = await ui.findAll({ type: 'Svg' })
  expect(icons.map(icon => icon.props.alt)).toEqual(['1단계 완료', '2단계 진행 중', '3단계 대기'])
  expect(String(icons[1]?.props.source)).toContain('#e3b341')
  expect((await ui.findAll({ type: 'Text', text: /지금 여기/ })).length).toBe(1)
  await ui.unmount()
})

test('progress T2c 막힘은 지금 단계에만 — 시작 안 한 단계는 대기, 답 대기·시험 실패면 지금 단계가 막힘', async ($, on) => {
  const states = (steps: string[]) =>
    deriveStages(parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps }) })).stages.map(s => s.state)
  expect(states(['[x] a', '[!] b', 'c'])).toEqual(['done', 'blocked', 'waiting'])
  expect(states(['[x] a', 'b', '[!] c'])).toEqual(['done', 'doing', 'waiting'])
  expect(applyBlocks([st('a', 'done'), st('b', 'doing')], [{ kind: 'waiting', title: '', detail: '' }]).map(s => s.state)).toEqual(['done', 'blocked'])
  expect(applyBlocks([st('a', 'done'), st('b', 'doing')], []).map(s => s.state)).toEqual(['done', 'doing'])

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  const seen: string[] = []
  on('tool.call', async () => {
    seen.push(await drawnText($, ROWS))
    return { result: { answers: {} } }
  })
  await start($)
  await $.tool.call({
    tool: 'AskUserQuestion',
    questions: [{ question: 'Q?', header: 'h', multiSelect: false, options: [{ label: 'a', description: '' }, { label: 'b', description: '' }] }],
  })
  expect(seen[0]).toContain('2단계 막힘')
  expect(seen[0]).toContain('막힘  ◀ 지금 여기')
  expect(seen[0]).toContain('3단계 대기')
})

test('progress T3 표시가 없으면 계획 상태로 짐작하고 추정을 붙인다', async ($, on) => {
  const states = (status: string) =>
    deriveStages(parsePlan({ slug: 'a', ...plan({ title: 'p', status, steps: ['a', 'b', 'c'] }) })).stages.map(s => s.state)
  expect(states('planned')).toEqual(['waiting', 'waiting', 'waiting'])
  expect(states('in_progress')).toEqual(['doing', 'waiting', 'waiting'])
  expect(states('done')).toEqual(['done', 'done', 'done'])

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['a', 'b'] }) })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /\(추정\)/)).toBe('단계 흐름 (추정)')
  await ui.unmount()
})

test('progress T4 내 답을 기다리면 막힘 카드, 답이 오면 사라짐', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['a'] }) })
  const seen: (string | undefined)[] = []
  on('tool.call', async () => {
    seen.push(await drawnText($))
    return { result: { answers: {} } }
  })
  await start($)

  await $.tool.call({
    tool: 'AskUserQuestion',
    questions: [{ question: 'X 할까요?', header: 'h', multiSelect: false, options: [{ label: 'a', description: '' }, { label: 'b', description: '' }] }],
  })
  expect(seen[0]).toContain('답을 기다리는 중')
  expect(seen[0]).toContain('X 할까요?')
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(after, /답을 기다리는 중/)).toBeUndefined()
  await after.unmount()
})

test('progress T5 시험이 실패하면 막힘 카드에 실패한 시나리오', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'testing', steps: ['a'], tests: ['one', 'two'] }) })
  on('tool.call', () => ({ isError: true, result: {}, text: 'Exit code 1\n(pass) T1 one\n(fail) T2 two' }))
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'npm run verify-dashboard' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^시험 실패$/)).toBe('시험 실패')
  expect(await text(ui, /^T2/)).toContain('T2')
  await ui.unmount()
})

test('progress T6 시험 결과 목록은 시나리오마다 통과·실패·결과 없음', async ($, on) => {
  const parsed = parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'testing', steps: ['a'], tests: ['one', 'two', 'three'] }) })
  const run = parseTestOutput('npm run verify-dashboard', '(pass) T1 one\n(fail) T2 two', false, 0)
  expect(mergeTests(parsed, run).map(row => row.result)).toEqual(['pass', 'fail', 'none'])

  engine(on, { a: plan({ title: 'p', status: 'testing', steps: ['a'], tests: ['one', 'two', 'three'] }) })
  on('tool.call', () => ({ isError: true, result: {}, text: '(pass) T1 one\n(fail) T2 two' }))
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'npm run verify-dashboard' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tests-toggle' })

  expect(await text(ui, /^T1 one/)).toBe('T1 one — 통과')
  expect(await text(ui, /^T2 two/)).toBe('T2 two — 실패')
  expect(await text(ui, /^T3 three/)).toBe('T3 three — 결과 없음')
  await ui.unmount()
})

test('progress T7 단계를 누르면 그 단계가 만드는 역할(파이프라인)과 한 일이 보인다', async ($, on) => {
  const pipeline = ['`parsePlans` | 계획서 글을 읽어 제목·상태·단계 목록으로 정리한다 | 글 → Plan[] | 순수', '`render` | 정리된 값을 오른쪽 칸 화면으로 그린다 | View → 화면 | 부수효과 (출구)']
  const steps = ['[x] 파싱 만들기 — `parsePlans`', '화면 그리기 — `render`']
  const parsed = parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps, pipeline }) })
  expect(parsed.steps.map(step => step.name)).toEqual(['파싱 만들기', '화면 그리기'])
  expect(stageRole({ ...st('파싱 만들기', 'done'), refs: ['parsePlans'] }, parsed.pipeline)).toEqual([
    { name: 'parsePlans', role: '계획서 글을 읽어 제목·상태·단계 목록으로 정리한다', io: '글 → Plan[]', kind: '순수' },
  ])
  expect(describeRole({ name: 'x', role: '', io: '글 → Plan[]', kind: '순수' })).toBe('받음: 글 · 내놓음: Plan[]')

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps, pipeline }) })
  on('tool.call', () => ({ result: {} }))
  await start($)
  await signal($, 2, 'doing')
  await $.tool.call({ tool: 'Edit', file_path: '/work/hooks/view.tsx', old_string: 'a', new_string: 'b' })
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })

  expect(await text(ui, /^2\. 화면 그리기 — /)).toBe('2. 화면 그리기 — 진행 중')
  // Each function the step builds, with what it does: the dictionary is empty here, so the plan's table says it.
  expect(await text(ui, /^• render/)).toBe('• render')
  expect(await text(ui, /^정리된 값/)).toBe('정리된 값을 오른쪽 칸 화면으로 그린다')
  expect(await text(ui, /^새로 만듦 /)).toBe('새로 만듦 0')
  expect(await text(ui, /^가져다 씀 /)).toBe('가져다 씀 0')
  // The tool calls are folded under one line, and open on a press.
  expect(await text(ui, /^Edit: view\.tsx$/)).toBeUndefined()
  expect(await drawnText($, ROWS)).toContain('▸ 도구 호출 1건')
  await ui.press({ key: 'calls-toggle' })
  expect(await text(ui, /^Edit: view\.tsx$/)).toBe('Edit: view.tsx')

  await ui.press({ key: 'step-1' })
  expect(await text(ui, /^1\. 파싱 만들기 — /)).toBe('1. 파싱 만들기 — 완료')
  expect(await text(ui, /^• parsePlans/)).toBe('• parsePlans')
  expect(await text(ui, /^계획서 글을/)).toBe('계획서 글을 읽어 제목·상태·단계 목록으로 정리한다')
  expect(await drawnText($, ROWS)).not.toContain('도구 호출')

  await ui.press({ key: 'step-1' })
  expect(await text(ui, /^1\. 파싱 만들기 — /)).toBeUndefined()
  await ui.unmount()
})

test('progress T7b 단계 줄 끝 글 꼬리는 그 단계의 하는 일, 백틱 꼬리는 표와 잇고, 꼬리가 없으면 단계 줄 자체 — 옛 계획서도 못 찾음 문구 없음', async ($, on) => {
  const pipeline = ['`render` | 정리된 값을 오른쪽 칸 화면으로 그린다 | View → 화면 | 부수효과 (출구)']
  const steps = ['화면 그리기 — `render`', '시나리오: 비싸요 갈래 — 특약 빼기 제안 · 동의 · 거절 흐름을 시나리오에 넣는다', '녹음']
  const parsed = parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps, pipeline }) })
  expect(parsed.steps.map(({ name, refs, role }) => ({ name, refs, role }))).toEqual([
    { name: '화면 그리기', refs: ['render'], role: undefined },
    { name: '시나리오: 비싸요 갈래', refs: [], role: '특약 빼기 제안 · 동의 · 거절 흐름을 시나리오에 넣는다' },
    { name: '녹음', refs: [], role: undefined },
  ])

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps, pipeline }) })
  on('tool.call', () => ({ result: {} }))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })

  expect(await text(ui, /^• render/)).toBe('• render')
  await ui.press({ key: 'step-2' })
  expect(await text(ui, /^2\. /)).toBe('2. 시나리오: 비싸요 갈래 — 대기')
  expect(await text(ui, /^순수함수 없음/)).toBe('순수함수 없음')
  expect(await text(ui, /^특약 빼기/)).toBe('특약 빼기 제안 · 동의 · 거절 흐름을 시나리오에 넣는다')
  await ui.press({ key: 'step-3' })
  expect(await text(ui, /^순수함수 없음/)).toBe('순수함수 없음')
  expect(await text(ui, /^녹음$/)).toBe('녹음')
  expect(await text(ui, /찾지 못했습니다/)).toBeUndefined()
  await ui.unmount()
})

test('progress T8 계획이 여러 개면 선택 항목으로 고른다', async ($, on) => {
  engine(on, {
    '20261022-a': plan({ title: '진행 중 계획', status: 'in_progress', steps: ['a'] }),
    '20261022-b': plan({ title: '대기 계획', status: 'planned', steps: ['a'] }),
  })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await ui.find({ type: 'Select', key: 'plan' }))?.props.value).toBe('20261022-a')
  expect(await text(ui, /^상태: /)).toBe('상태: 만드는 중')
  await ui.select({ key: 'plan', value: '20261022-b' })
  expect((await ui.find({ type: 'Select', key: 'plan' }))?.props.value).toBe('20261022-b')
  expect(await text(ui, /^상태: /)).toBe('상태: 시작 전')
  await ui.unmount()
})

test('progress T9 세션 시작 때 열리고, 닫힌 칸은 메시지로 다시 열리지 않고 /scv-dashboard 로 열림', async ($, on) => {
  const { opened } = engine(on, {})
  on('prompt.submit', (_, e) => ({ text: e.text }))

  await start($)
  expect(opened).toEqual(['scv-dashboard'])
  await $.prompt.submit(typed('hi'))
  await $.prompt.submit(typed('again'))
  expect(opened).toEqual(['scv-dashboard'])
  await $.command.run({ command: 'scv-dashboard', args: '' } as never)
  expect(opened).toEqual(['scv-dashboard', 'scv-dashboard'])
})

test('progress T10 프로젝트 파일을 쓰지 않는다', async ($, on) => {
  const writes: string[] = []
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['a'] }) })
  on('fs.write', (_, e) => {
    writes.push(e.path)
    return { value: undefined }
  })
  on('tool.call', () => ({ result: { stdout: '(pass) T1', stderr: '' } }))
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  await ui.press({ key: 'step-1' })
  await ui.unmount()

  expect(writes).toEqual([])
})

test('progress T11 계획이 없으면 확인한 폴더 경로를 보여 준다', async ($, on) => {
  engine(on, {})
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /진행 중인 SCV 계획이 없습니다/)).toContain('계획이 없습니다')
  expect(await text(ui, /^확인한 곳/)).toBe('확인한 곳: /work/scv/promote')
  await ui.unmount()
})

test('progress T12 맨 위 한 줄 요약 · 상태 쉬운 말 · 다음 할 일과 명령 복사', async ($, on) => {
  const stages = [st('a', 'done'), st('b', 'doing')]
  expect(headline([...stages], [], { kind: 'unknown' }, String)).toBe('2단계 진행 중 · 막힘 없음 · 남은 시간 추정 불가')
  expect(statusWords('testing', [{ name: 'a', state: 'done', refs: [] }])).toBe('단계 끝 · 시험 확인 중')
  expect(statusWords('in_progress', [...stages])).toBe('만드는 중')
  expect(nextAction('s', 'in_progress', [...stages], [{ kind: 'waiting', title: '', detail: '' }]).text).toBe('Claude가 묻고 있어요 — 대화창에서 답하기')
  expect(nextAction('s', 'planned', [], [])).toEqual({ text: '시작하기', command: '/scv:work s' })

  const { copies } = engine(on, { a: plan({ title: 'p', status: 'testing', steps: ['[x] a', '[x] b'] }) })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^모든 단계 끝 · /)).toBe('모든 단계 끝 · 막힘 없음 · 남은 단계 없음')
  expect(await text(ui, /^상태: /)).toBe('상태: 단계 끝 · 시험 확인 중')
  expect(await text(ui, /^다음: /)).toBe('다음: 모든 단계 끝 — 보관하기')
  await ui.press({ key: 'next-copy' })
  expect(copies).toEqual(['/scv:work a --archive'])
  expect(await text(ui, /^복사함/)).toBe('복사함: /scv:work a --archive')
  await ui.unmount()
})

test('progress T13 시험 결과는 세션을 넘어 기억된다 (모드 전용 저장소)', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'testing', steps: ['a'], tests: ['one'] }) })
  store.set('runs:/work', [{ command: 'npm run verify-dashboard', isOk: true, at: 1_000_000 - 7_200_000, byId: { T1: 'pass' }, failLines: [] }])
  on('tool.call', () => ({ result: { stdout: '(pass) T1 one', stderr: '' } }))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^마지막 실행/)).toBe('마지막 실행: 통과 · 2시간 0분 전')
  await ui.unmount()

  await $.tool.call({ tool: 'Bash', command: 'npm run verify-dashboard' })
  expect((store.get('runs:/work') as unknown[]).length).toBe(2)
})

test('progress T14 답 대기·시험 실패 때 알림 한 번, 앱에 알림 통로가 없으면 시스템 알림', async ($, on) => {
  const { notices, processes, notify } = engine(on, { a: plan({ title: 'p', status: 'testing', steps: ['a'], tests: ['one', 'two'] }) })
  on('tool.call', (_, e) =>
    e.tool === 'Bash' ? { isError: true, result: {}, text: '(fail) T2 two' } : { result: { answers: {} } },
  )
  await start($)
  await $.tool.call({
    tool: 'AskUserQuestion',
    questions: [{ question: 'Q?', header: 'h', multiSelect: false, options: [{ label: 'a', description: '' }, { label: 'b', description: '' }] }],
  })
  await $.tool.call({ tool: 'Bash', command: 'npm run verify-dashboard' })
  expect(notices).toEqual(['답을 기다리는 중 — Q?', '시험 실패 — T2'])
  expect(processes).toEqual([])

  notify.isSent = false
  await $.tool.call({ tool: 'Bash', command: 'npm run verify-dashboard' })
  expect(processes[0]?.[0]).toBe('osascript')
})

test('progress T15 진행률 막대도 신호등 색', () => {
  const st2 = (state: 'done' | 'doing' | 'blocked' | 'waiting') => ({ name: 'x', state, refs: [] })
  expect(barColor([st2('done'), st2('done')], [])).toBe('#3fb950')
  expect(barColor([st2('done'), st2('doing')], [])).toBe('#e3b341')
  expect(barColor([st2('doing')], [{ kind: 'test', title: '', detail: '' }])).toBe('#f85149')
})

test('progress T16 진행 중 계획이 없으면 최근 보관한 계획을 끝난 계획으로 보여 준다', async ($, on) => {
  engine(on, {}, { at: 1_000_000 },{
    '20261020-old': plan({ title: '예전 계획', status: 'done', steps: ['[x] a'] }),
    '20261022-new': plan({ title: '최근 계획', status: 'done', steps: ['[x] a', '[x] b'] }),
  })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /최근 끝난 계획/)).toBe('진행 중인 계획이 없어 최근 끝난 계획을 보여 줍니다.')
  expect((await ui.find({ type: 'Select', key: 'plan' }))?.props.value).toBe('20261022-new')
  expect(await text(ui, /^상태: /)).toBe('상태: 보관됨')
  expect(await text(ui, /^2\/2$/)).toBe('2/2')
  expect(await text(ui, /^다음: /)).toBe('다음: 끝난 계획 — 할 일 없음')
  expect(await text(ui, /계획이 없습니다/)).toBeUndefined()
  await ui.unmount()
})

// ── live plan ────────────────────────────────────────────────────────────────

test('live T1 진행 중 카드에 지금 단계 이름 + 도구 + 대상 파일', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] 준비', '화면 만들기'] }) })
  const seen: (string | undefined)[] = []
  on('tool.call', async () => {
    seen.push(await drawnText($))
    return { result: {} }
  })
  await start($)
  await $.tool.call({ tool: 'Edit', file_path: '/work/hooks/register.tsx', old_string: 'a', new_string: 'b' })

  expect(seen[0]).toContain('단계: 화면 만들기')
  expect(seen[0]).toContain('Edit: register.tsx')
})

test('live T2 차례가 시작되면 일하는 중, 끝나면 쉬는 중', async ($, on) => {
  const { clock } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['a'] }) })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '', reason: 'answer' as const }))
  await start($)

  await $.turn.start({ text: 'hi', turnId: 't1' })
  clock.at += 65_000
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  const working = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(working, /^일하는 중/)).toBe('일하는 중 · 1분 5초')
  await working.unmount()

  await $.turn.complete({ turnId: 't1', answer: '', durationMs: 1, isAborted: false, reason: 'answer' } as never)
  const resting = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(resting, /^쉬는 중$/)).toBe('쉬는 중')
  await resting.unmount()
})

test('live T3 Bash 는 설명을 먼저, 없으면 명령 앞부분만', () => {
  expect(describeTool('Bash', { command: 'npm test', description: 'Run the tests' })).toBe('Run the tests')
  const long = describeTool('Bash', { command: 'x'.repeat(200) })
  expect(long.length).toBeLessThanOrEqual(60)
  expect(long.endsWith('…')).toBe(true)
})

test('live T4 할 일 목록 n/N 과 지금 항목', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['a'] }) })
  on('tool.call', () => ({ result: {} }))
  await start($)
  await $.tool.call({
    tool: 'TodoWrite',
    todos: [
      { content: '파싱', status: 'completed', activeForm: '파싱하는 중' },
      { content: '그리기', status: 'in_progress', activeForm: '그리는 중' },
      { content: '올리기', status: 'pending', activeForm: '올리는 중' },
    ],
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^할 일/)).toBe('할 일 1/3 · 그리는 중')
  await ui.unmount()

  const created = applyTaskEvent(applyTaskEvent([], 'TaskCreate', { subject: 'a', description: '' }), 'TaskUpdate', { taskId: '1', status: 'completed' })
  expect(created).toEqual([{ id: '1', subject: 'a', status: 'completed' }])
})

test('live T5 예상 완료 시간은 단계당 평균 × 남은 단계, 추정 표시', async ($, on) => {
  const history = [
    { slug: 'a', done: 0, at: 0 },
    { slug: 'a', done: 1, at: 4 * 60_000 },
    { slug: 'a', done: 2, at: 10 * 60_000 },
  ]
  expect(estimateEta(history, 'a', 3)).toEqual({ kind: 'estimate', ms: 15 * 60_000, basis: 2 })

  const steps = ['a', 'b', 'c', 'd', 'e']
  const files = { a: plan({ title: 'p', status: 'in_progress', steps }) }
  const { clock } = engine(on, files)
  await start($)
  for (const [done, minutes] of [[1, 4], [2, 10]] as const) {
    files.a = plan({ title: 'p', status: 'in_progress', steps: steps.map((step, i) => (i < done ? `[x] ${step}` : step)) })
    clock.at = 1_000_000 + minutes * 60_000
    await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^예상 완료 시간/)).toBe('예상 완료 시간: 약 15분 0초 남음 (추정 · 단계 2개 평균)')
  await ui.unmount()
})

test('live T6 자료가 없으면 아직 추정 불가', async ($, on) => {
  expect(estimateEta([], 'a', 3)).toEqual({ kind: 'unknown' })
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['a', 'b'] }) })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^예상 완료 시간/)).toBe('예상 완료 시간: 아직 추정 불가')
  await ui.unmount()
})

test('live T7 지난 시간 글자 형식', () => {
  expect(formatDuration(130_000)).toBe('2분 10초')
  expect(formatDuration(5_000)).toBe('5초')
  expect(formatDuration(3_720_000)).toBe('1시간 2분')
})

// ── the session look-back card is gone ───────────────────────────────────────

test('no-lookback T1 회고 요약 칸은 없다 — 요약 파일이 남아 있어도 칸 · 버튼 · 접는 줄의 이름에 나오지 않는다', async ($, on) => {
  // The project still holds the summary file an older version drew a card from.
  const leftover = JSON.stringify({ date: '20261022', summary: '아직 셀 것이 없음(보관된 계획 0개) · 개선점: 완료 기준 비율 0/7(0%)', report: 'scv/x.html' })
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['a'] }) })
  kit.extra['latest.json'] = leftover
  kit.extra['scv/x.html'] = '<h1>보고서</h1>'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await drawnText($)

  // the cards under 더 보기 are open here: its title line is there, and a line only those cards draw
  expect(drawn).toContain('"key":"more-toggle"')
  expect(drawn).toContain('진행률')
  for (const gone of ['아직 셀 것이 없음', '개선점', '보고서 열기', '2026-10-22']) expect(drawn).not.toContain(gone)
  expect((await ui.findAll({ type: 'Button' })).map(button => String(button.props.label ?? '')).filter(label => /보고서|개선점/.test(label))).toEqual([])
  await ui.unmount()
  // Nothing of it travels to a viewer either: the state a session sends holds no report.
  await $.session.receive(hello())
  const sent = kit.sent[kit.sent.length - 1]?.text.replace(/^SCV-MIRROR STATE /, '') ?? '{}'
  expect(Object.keys(JSON.parse(sent).snapshot).filter(key => /report/i.test(key))).toEqual([])
})

test('no-lookback T2 계획이 없는 화면에도 회고 요약 칸은 없다', async ($, on) => {
  const kit = engine(on, {})
  kit.extra['latest.json'] = JSON.stringify({ date: '20261022', summary: '아직 셀 것이 없음 · 개선점: 하나', report: 'scv/x.html' })
  await start($)
  const drawn = await drawnText($)

  expect(drawn).toContain('진행 중인 SCV 계획이 없습니다')
  for (const gone of ['아직 셀 것이 없음', '개선점', '보고서 열기']) expect(drawn).not.toContain(gone)
})

// ── step-signal plan ─────────────────────────────────────────────────────────

// Five steps named a to e. Each line names the pure function it builds, so a step may end with no file to show:
// the function list is its proof.
const FIVE = ['a — `fa`', 'b — `fb`', 'c — `fc`', 'd — `fd`', 'e — `fe`']

const COMPOSE = { model: 'claude-test', promptModel: 'claude-test', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as const

// A done signal carries proof since 0.2.29; these tests send a command's output with it, and stand on the
// functions their step lines name.
const DONE_OUTPUT = '시험 통과'
const signal = ($: Engine, step: number, state: string, note?: string, slug = 'a') =>
  $.tool.call({ tool: STEP_TOOL, plan: slug, step, state, ...(note ? { note } : {}), ...(state === 'done' ? { output: DONE_OUTPUT } : {}) } as never) as Promise<{ deny?: string; result?: unknown }>

test('step-signal T1 단계 끝 신호를 받으면 진행률이 1 오른다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  const answered = await signal($, 1, 'done')
  expect(answered.deny).toBeUndefined()
  expect(String(answered.result)).toContain('1/5')

  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  expect(await text(ui, /^1\/5$/)).toBe('1/5')
  expect(await text(ui, /^완료 \d/)).toBe('완료 1 · 진행 1 · 막힘 0 · 대기 3 — 단계를 누르면 자세히')
  expect(await text(ui, /지금 여기/)).toBe('진행 중  ◀ 지금 여기')
  expect(await text(ui, /^단계: /)).toBe('단계: b')
  await ui.unmount()
})

test('step-signal T2 계획서 표시와 신호를 합친다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b — `fb`', 'c', 'd', 'e'] }) })
  await start($)
  await signal($, 2, 'done')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^2\/5$/)).toBe('2/5')
  expect(await text(ui, /^단계: /)).toBe('단계: c')
  await ui.unmount()

  const merged = mergeMarks(parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps: ['[x] a', '[!] b', 'c'] }) }), [
    { plan: 'a', step: 1, state: 'doing', note: '', at: 0 },
    { plan: 'a', step: 2, state: 'done', note: '', at: 0 },
  ])
  expect(merged.steps.map(step => step.mark)).toEqual(['done', 'done', undefined])
})

test('step-signal T3 틀린 신호는 거절하고 이유를 돌려준다', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  await signal($, 1, 'done')

  expect((await signal($, 1, 'done', undefined, 'nope')).deny).toContain('그런 진행 중 계획이 없습니다: nope')
  expect((await signal($, 9, 'done')).deny).toContain('단계는 1~5')
  expect((await signal($, 1, 'blocked', '막힘')).deny).toContain('1단계는 이미 끝났습니다')
  expect((await signal($, 1, 'doing')).deny).toContain('1단계는 이미 끝났습니다')
  expect((await signal($, 2, 'blocked')).deny).toContain('이유(note)')
  expect((await signal($, 2, 'paused')).deny).toContain('doing · done · blocked · review')
  expect(store.get('signals:/work')).toEqual([{ plan: 'a', step: 1, state: 'done', note: '', at: 1_000_000, by: 'local-id', name: 'a', total: 5, evidence: { files: [], output: DONE_OUTPUT } }])

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^1\/5$/)).toBe('1/5')
  await ui.unmount()
})

test('step-signal T3b 한꺼번에 온 신호도 모두 남는다', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  await Promise.all([signal($, 1, 'done'), signal($, 2, 'done'), signal($, 3, 'done')])

  expect((store.get('signals:/work') as { step: number }[]).map(one => one.step).sort()).toEqual([1, 2, 3])
})

test('step-signal T4 막힘 신호는 지금 단계를 빨강으로, 막힌 작업 카드에 이유', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  await signal($, 1, 'done')
  await signal($, 2, 'blocked', '시험 실패 — T3')
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })

  expect(await text(ui, /지금 여기/)).toBe('막힘  ◀ 지금 여기')
  expect(await text(ui, /^막힌 작업/)).toBe('막힌 작업 1')
  expect(await text(ui, /시험 실패 — T3/)).toBe('b — 시험 실패 — T3')
  await ui.unmount()

  // the step moves on once the block is lifted
  await signal($, 2, 'doing')
  const after = await $.ui.mount({ ...PANE, surface: ROWS })
  expect(await text(after, /지금 여기/)).toBe('진행 중  ◀ 지금 여기')
  expect(await text(after, /^막힌 작업/)).toBeUndefined()
  await after.unmount()
})

test('step-signal T5 예상 완료 시간을 신호 시각으로 계산한다', async ($, on) => {
  const signals = [1, 2, 3].map((step, i) => ({ plan: 'a', step, state: 'done' as const, note: '', at: i * 10 * 60_000 }))
  const durations = stepDurationsFromSignals(signals, 'a')
  expect(durations).toEqual([10 * 60_000, 10 * 60_000])
  expect(estimateFromDurations(durations, 2)).toEqual({ kind: 'estimate', ms: 20 * 60_000, basis: 2 })

  const { clock } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  for (const step of [1, 2, 3]) {
    clock.at = 1_000_000 + (step - 1) * 10 * 60_000
    await signal($, step, 'done')
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^예상 완료 시간/)).toBe('예상 완료 시간: 약 20분 0초 남음 (추정 · 단계 2개 평균)')
  await ui.unmount()
})

test('step-signal T5b 단계 시간은 시작 신호부터 재고, 한꺼번에 보고한 끝은 시간으로 치지 않는다', async ($, on) => {
  let kept = applySignal([], { plan: 'a', step: 1, state: 'doing' }, 0)
  kept = applySignal(kept, { plan: 'a', step: 1, state: 'done' }, 10 * 60_000)
  expect(kept).toEqual([{ plan: 'a', step: 1, state: 'done', note: '', at: 10 * 60_000, startedAt: 0 }])
  kept = applySignal(kept, { plan: 'a', step: 2, state: 'done' }, 10 * 60_000 + 5_000)
  kept = applySignal(kept, { plan: 'a', step: 3, state: 'done' }, 10 * 60_000 + 6_000)
  expect(stepDurationsFromSignals(kept, 'a')).toEqual([10 * 60_000])

  const { clock } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  await signal($, 1, 'doing')
  clock.at += 10 * 60_000
  await signal($, 1, 'done')
  for (const step of [2, 3]) {
    clock.at += 1_000
    await signal($, step, 'done')
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^예상 완료 시간/)).toBe('예상 완료 시간: 약 20분 0초 남음 (추정 · 단계 1개 평균)')
  await ui.unmount()
})

test('step-signal T6 진행 중 계획이 있을 때만 Claude 지시가 붙는다', async ($, on) => {
  const active = parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  const archived = { ...parsePlan({ slug: 'z', ...plan({ title: 'z', status: 'done', steps: FIVE }), isArchived: true }) }
  expect(buildStepPrompt([archived])).toBeNull()
  expect(buildStepPrompt([active])).toContain('a (5 steps)')
  expect(buildStepPrompt([active])).toContain(STEP_TOOL)

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'base', scope: 'shared' as const }] }))
  await start($)
  const composed = await $.prompt.compose(COMPOSE)
  const added = composed.sections.find(section => section.id === 'scv-dashboard:step-signal')
  expect(added?.scope).toBe('session')
  expect(added?.text).toContain('a (5 steps)')
  expect(composed.sections[0]?.id).toBe('intro')
})

test('step-signal T6b 보관된 계획만 있으면 Claude 지시를 붙이지 않는다', async ($, on) => {
  engine(on, {}, { at: 1_000_000 },{ z: plan({ title: 'z', status: 'done', steps: FIVE }) })
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'base', scope: 'shared' as const }] }))
  await start($)
  const composed = await $.prompt.compose(COMPOSE)

  expect(composed.sections.map(section => section.id)).toEqual(['intro'])
})

test('step-signal T7 신호 도구는 허락 창을 띄우지 않는다, 다른 도구 판단은 그대로', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('tool.check', () => ({ decision: 'ask' as const }))
  await start($)

  expect((await $.tool.check({ tool: STEP_TOOL, input: {} })).decision).toBe('allow')
  expect((await $.tool.check({ tool: 'Bash', input: { command: 'rm -rf x' } })).decision).toBe('ask')
})

test('step-signal T8 세션을 새로 열어도 신호가 이어진다', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  store.set('signals:/work', [
    { plan: 'a', step: 1, state: 'done', note: '', at: 1 },
    { plan: 'a', step: 2, state: 'done', note: '', at: 2 },
  ])
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^2\/5$/)).toBe('2/5')
  await ui.unmount()
})

test('step-signal T8b 세션이 하위 폴더에서 열려도 가장 가까운 scv 폴더의 계획을 따른다', async ($, on) => {
  expect(ancestorsOf('/work/marketplace/mods')).toEqual(['/work/marketplace/mods', '/work/marketplace', '/work', '/'])
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('session.root', () => ({ value: '/work/marketplace/mods/scv-dashboard' }))
  await $.session.start({ cwd: '/work/marketplace/mods/scv-dashboard', surface: 'desktop', isInteractive: true })
  expect((await signal($, 1, 'done')).deny).toBeUndefined()
  expect(store.get('signals:/work')).toHaveLength(1)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^1\/5$/)).toBe('1/5')
  await ui.unmount()
})

test('step-signal T9 신호도 표시도 없으면 지금처럼 (추정)', async ($, on) => {
  expect(applySignal([], { plan: 'a', step: 1, state: 'doing' }, 5)).toEqual([{ plan: 'a', step: 1, state: 'doing', note: '', at: 5 }])
  expect(checkSignal({ plan: 'a', step: 1, state: 'doing' }, [], [])).toEqual({ isOk: false, reason: '그런 진행 중 계획이 없습니다: a — 진행 중: 없음' })

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^단계 흐름/)).toBe('단계 흐름 (추정)')
  expect(await text(ui, /^0\/5$/)).toBe('0/5')
  expect(await text(ui, /^예상 완료 시간/)).toBe('예상 완료 시간: 아직 추정 불가')
  await ui.unmount()
})

// ── alerts plan ──────────────────────────────────────────────────────────────

const turnEngine = (on: On) => {
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '', reason: 'answer' as const }))
}

const turnEnd = ($: Engine, reason: string, durationMs: number, agentId?: string) =>
  $.turn.complete({ turnId: 't1', answer: '', durationMs, isAborted: reason === 'aborted', reason, ...(agentId ? { agentId } : {}) } as never)

test('alerts T1 2분 넘게 걸린 메인 차례가 답으로 끝나면 끝 알림', async ($, on) => {
  expect(classifyTurnEnd('answer', 192_000)).toEqual({ kind: 'done' })
  const { notices } = engine(on, { a: plan({ title: '대시보드', status: 'in_progress', steps: FIVE }) })
  turnEngine(on)
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await turnEnd($, 'answer', 192_000)

  expect(notices).toHaveLength(1)
  expect(notices[0]).toContain('끝났어요')
  expect(notices[0]).toContain('3분 12초')
  expect(notices[0]).toContain('대시보드 0/5')
})

test('alerts T2 2분 안에 끝난 차례는 알리지 않는다', async ($, on) => {
  expect(classifyTurnEnd('answer', 119_000)).toEqual({ kind: 'none' })
  const { notices } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  turnEngine(on)
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await turnEnd($, 'answer', 119_000)

  expect(notices).toEqual([])
})

test('alerts T3 오류로 끝나면 바로 알리고 칸에 빨간 멈춤 — 오류, 다음 차례에 사라진다', async ($, on) => {
  const { notices } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  turnEngine(on)
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await turnEnd($, 'error', 5_000)
  expect(notices).toHaveLength(1)
  expect(notices[0]).toContain('오류로 멈춤')

  const stopped = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(stopped, /^멈춤 — 오류$/)).toBe('멈춤 — 오류')
  expect(await text(stopped, /^다음: /)).toBe('다음: 멈췄어요 — 대화창에서 다시 시키기')
  await stopped.unmount()

  await $.turn.start({ text: 'again', turnId: 't2' })
  const resumed = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(resumed, /멈춤/)).toBeUndefined()
  await resumed.unmount()
})

test('alerts T4 답을 거절하고 끝나면 거절로 멈춤', async ($, on) => {
  const { notices } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  turnEngine(on)
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await turnEnd($, 'refusal', 3_000)
  expect(notices[0]).toContain('거절로 멈춤')

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^멈춤 — 거절$/)).toBe('멈춤 — 거절')
  await ui.unmount()
})

test('alerts T5 사용자가 멈춘 차례는 알리지 않는다', async ($, on) => {
  expect(classifyTurnEnd('aborted', 600_000)).toEqual({ kind: 'none' })
  const { notices } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  turnEngine(on)
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await turnEnd($, 'aborted', 600_000)
  expect(notices).toEqual([])

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /멈춤/)).toBeUndefined()
  await ui.unmount()
})

test('alerts T6 하위 에이전트의 차례가 끝나도 칸은 일하는 중, 알림 없음', async ($, on) => {
  expect(isMainLoop({ agentId: 'ag1' })).toBe(false)
  expect(isMainLoop({})).toBe(true)
  const { notices } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  turnEngine(on)
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.start({ text: 'look around', turnId: 'a1', agentId: 'ag1' } as never)
  await $.turn.complete({ turnId: 'a1', answer: '', durationMs: 180_000, isAborted: false, reason: 'answer', agentId: 'ag1' } as never)

  expect(notices).toEqual([])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^일하는 중/)).toBe('일하는 중 · 0초')
  await ui.unmount()
})

test('alerts T7 허락 창이 뜨면 허락 기다림을 보이고 알린다, 도구가 끝나면 사라진다', async ($, on) => {
  expect(permissionWaitOf('Bash', { command: 'npm test' }, 5)).toEqual({ tool: 'Bash', target: 'npm test', at: 5 })
  const { notices } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } }))
  on('classic.PermissionRequest', () => ({}))
  await start($)

  // the prompt is shown while the Bash call waits; the call then runs and ends
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'npm test' } } as never)
  const waitingFor = await drawnText($)
  expect(waitingFor).toContain('허락 기다림 — Bash: npm test')
  expect(waitingFor).toContain('Claude가 허락을 기다려요')
  expect(notices).toContain('허락 기다림 — Bash: npm test')

  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  expect(await drawnText($)).not.toContain('허락 기다림')
})

test('alerts T7b 설정 훅이 이미 답한 허락 요청은 창이 없으니 기다림도 없다', async ($, on) => {
  const { notices } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('classic.PermissionRequest', () => ({ decision: { behavior: 'allow' as const } }))
  await start($)
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'ls' } } as never)

  expect(await drawnText($)).not.toContain('허락 기다림')
  expect(notices).toEqual([])
})

test('alerts T8 허락을 거절해도 허락 기다림이 사라진다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('tool.call', () => ({ deny: '사용자가 거절함' }))
  on('classic.PermissionRequest', () => ({}))
  await start($)
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -rf build' } } as never)
  expect(await drawnText($)).toContain('허락 기다림 — Bash: rm -rf build')

  await $.tool.call({ tool: 'Bash', command: 'rm -rf build' })
  expect(await drawnText($)).not.toContain('허락 기다림')
})

test('alerts T9 모든 알림이 Claude 자체 알림 도구로도 간다, 실패해도 다른 길은 그대로', async ($, on) => {
  expect(buildAlertText(['a'.repeat(300)]).length).toBeLessThanOrEqual(200)
  expect(buildAlertText(['끝났어요', '3분\n12초', null])).toBe('끝났어요 · 3분 12초')

  const { notices } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  const pushes: string[] = []
  let isPushDown = false
  on('tool.call', (_, e) => {
    if (e.tool === 'PushNotification') {
      if (isPushDown) throw new Error('no such tool')
      pushes.push(String((e as { message?: string }).message))
    }
    return { result: {} }
  })
  turnEngine(on)
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await turnEnd($, 'error', 1_000)
  expect(pushes).toHaveLength(1)
  expect(pushes[0]?.startsWith('SCV: ')).toBe(true)
  expect(pushes[0]?.length).toBeLessThanOrEqual(200)
  expect(pushes[0]).not.toContain('\n')

  isPushDown = true
  await $.turn.start({ text: 'go', turnId: 't2' })
  await turnEnd($, 'error', 1_000)
  expect(notices).toHaveLength(2)
  expect(await drawnText($)).toContain('멈춤 — 오류')
})

test('alerts T10 지금 있는 알림(답 기다림 · 시험 실패)도 같은 길로 간다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'testing', steps: ['a'], tests: ['one', 'two'] }) })
  const pushes: string[] = []
  on('tool.call', (_, e) => {
    if (e.tool === 'PushNotification') pushes.push(String((e as { message?: string }).message))
    return e.tool === 'Bash' ? { isError: true, result: {}, text: '(fail) T2 two' } : { result: { answers: {} } }
  })
  await start($)
  await $.tool.call({
    tool: 'AskUserQuestion',
    questions: [{ question: 'Q?', header: 'h', multiSelect: false, options: [{ label: 'a', description: '' }, { label: 'b', description: '' }] }],
  })
  await $.tool.call({ tool: 'Bash', command: 'npm run verify-dashboard' })

  expect(pushes).toEqual(['SCV: 답을 기다리는 중 — Q?', 'SCV: 시험 실패 — T2'])
})

// ── work-view plan ───────────────────────────────────────────────────────────

const ASK = {
  tool: 'AskUserQuestion' as const,
  questions: [{ question: 'Q?', header: 'h', multiSelect: false, options: [{ label: 'a', description: '' }, { label: 'b', description: '' }] }],
}

const spawn = ($: Engine, description: string) =>
  $.agent.spawn({ tool_use_id: `u-${description}`, prompt: 'look', description, subagentType: 'Explore', parentModel: 'm', background: false, fork: false } as never)

const agentTool = ($: Engine, agentId: string, tool: string, input: Record<string, unknown>) =>
  $.tool.call({ tool, ...input, agentId } as never)

const agentEngine = (on: On) => on('agent.spawn', (_, e) => ({ model: 'm', agentId: `ag-${(e as { description: string }).description}` }))

test('work-view T1 메시지 뒤에 생긴 일을 세 줄로 요약한다', async ($, on) => {
  const { clock } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  let bashRuns = 0
  const seen: string[] = []
  on('tool.call', async (_, e) => {
    if (e.tool === 'Bash') {
      bashRuns += 1
      return bashRuns === 1 ? { isError: true, result: {}, text: '(fail) T1' } : { result: { stdout: '(pass) T1', stderr: '' } }
    }
    if (e.tool === 'AskUserQuestion') seen.push(await drawnText($))
    return { result: { answers: {} } }
  })
  await start($)
  await $.prompt.submit(typed('계속해'))
  clock.at += 60_000
  await signal($, 1, 'done')
  await signal($, 2, 'done')
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  await $.tool.call(ASK)

  expect(seen[0]).toContain('단계 2개 끝 — a, b')
  expect(seen[0]).toContain('시험 2번 — 실패 1번 뒤 통과')
  expect(seen[0]).toContain('질문 1개 기다림')
})

test('work-view T2 메시지를 새로 보내면 요약이 비고 카드가 숨겨진다', async ($, on) => {
  const { clock } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))
  await start($)
  await $.prompt.submit(typed('계속해'))
  clock.at += 60_000
  await signal($, 1, 'done')
  expect(await drawnText($)).toContain('그 사이')

  clock.at += 60_000
  await $.prompt.submit(typed('다음'))
  expect(await drawnText($)).not.toContain('그 사이')
})

test('work-view T3 그 사이 아무 일도 없으면 카드가 없다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await start($)
  expect(await drawnText($)).not.toContain('그 사이')
  await $.prompt.submit(typed('계속해'))

  expect(await drawnText($)).not.toContain('그 사이')
})

test('work-view T4 메시지를 보내기 전 일은 들어가지 않는다', async ($, on) => {
  const { clock } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: { stdout: '(pass) T1', stderr: '' } }))
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  clock.at += 60_000
  await $.prompt.submit(typed('계속해'))
  clock.at += 60_000
  await $.tool.call({ tool: 'Bash', command: 'npm test' })

  expect(await drawnText($)).toContain('시험 1번 — 모두 통과')
})

test('work-view T5 오류 멈춤과 허락 기다림도 셋째 줄에 나온다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('classic.PermissionRequest', () => ({}))
  turnEngine(on)
  await start($)
  await $.prompt.submit(typed('계속해'))
  await $.turn.start({ text: '계속해', turnId: 't1' })
  await turnEnd($, 'error', 1_000)
  const halted = await drawnText($)
  expect(halted).toContain('그 사이')
  expect(halted).toContain('오류로 멈춤')

  await $.turn.start({ text: '다시', turnId: 't2' })
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'npm test' } } as never)
  expect(await drawnText($)).toContain('허락 기다림 — Bash')
})

test('work-view T6 에이전트 2개가 동시에 도구를 쓰면 메인 줄과 에이전트 줄 2개가 보인다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  agentEngine(on)
  on('tool.call', () => ({ result: {} }))
  await start($)
  await spawn($, 'A')
  await spawn($, 'B')
  await agentTool($, 'ag-A', 'Grep', { pattern: 'alert' })
  await agentTool($, 'ag-B', 'Bash', { command: 'npm test', description: '시험 돌리기' })
  const drawn = await drawnText($)

  expect(drawn).toContain('단계: a')
  // since the agent card (0.13.0) an agent's name and its tool are lines of the card's row
  expect(drawn).toContain('서브에이전트 2개 일하는 중')
  expect(drawn).toContain('  Grep: alert')
  expect(drawn).toContain('  Bash: 시험 돌리기')
})

test('work-view T7 에이전트가 끝나면 그 줄이 사라진다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  agentEngine(on)
  turnEngine(on)
  on('tool.call', () => ({ result: {} }))
  await start($)
  await spawn($, 'A')
  await spawn($, 'B')
  await agentTool($, 'ag-A', 'Grep', { pattern: 'alert' })
  await $.turn.complete({ turnId: 'a1', answer: '', durationMs: 1, isAborted: false, reason: 'answer', agentId: 'ag-A' } as never)
  const drawn = await drawnText($)

  // since the agent card (0.13.0) the ended agent's tool line goes, and its row stays a while with how it ended
  expect(drawn).not.toContain('Grep: alert')
  expect(drawn).toContain('서브에이전트 1개 일하는 중')
  expect(drawn).toContain('  준비 중')
})

test('work-view T8 에이전트가 6개면 5줄과 +1개 더', async ($, on) => {
  const six = [1, 2, 3, 4, 5, 6].reduce((list, n) => applyAgentEvent(list, { kind: 'start', id: `x${n}`, name: `에이전트 ${n}`, at: 0 }), [] as ReturnType<typeof applyAgentEvent>)
  const lines = agentLines(six, 5_000, formatDuration)
  expect(lines).toHaveLength(6)
  expect(lines[5]).toBe('+1개 더')
  expect(lines[0]).toBe('에이전트 1 · 준비 중 · 5초')

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  agentEngine(on)
  await start($)
  for (const name of ['1', '2', '3', '4', '5', '6']) await spawn($, name)
  const drawn = await drawnText($)
  expect(drawn).toContain('+1개 더')
  expect(drawn).not.toContain('6 · 준비 중')
})

test('work-view T9 에이전트 안 도구가 메인 줄을 덮어쓰지 않는다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  agentEngine(on)
  const seen: string[] = []
  on('tool.call', async (_, e) => {
    if (e.tool === 'Edit') seen.push(await drawnText($))
    return { result: {} }
  })
  await start($)
  await spawn($, 'A')
  await agentTool($, 'ag-A', 'Read', { file_path: '/work/notes.md' })
  await $.tool.call({ tool: 'Edit', file_path: '/work/view.tsx', old_string: 'a', new_string: 'b' })

  expect(seen[0]).toContain('Edit: view.tsx')
  // since the agent card (0.13.0) the agent's tool is a line of its row in the card
  expect(seen[0]).toContain('  Read: notes.md')

  await agentTool($, 'ag-A', 'Grep', { pattern: 'x' })
  const after = await drawnText($)
  expect(after).toContain('  Grep: x')
  // the 'now' line reads '<tool>: <target> · <time>'; the agent's Grep must not become it
  expect(after).not.toContain('"Grep: x ·')
})

// ── prompt-usage plan ────────────────────────────────────────────────────────

const promptEngine = (on: On, draft = '', isFilled = true) => {
  const fills: { text: string; mode?: string }[] = []
  const suggestions: string[] = []
  // what the prompt box holds: a test may change it between presses
  const box = { text: draft }
  on('prompt.read', () => ({ value: { text: box.text, cursor: box.text.length } }) as never)
  on('prompt.fill', (_, e) => {
    fills.push({ text: e.text, mode: e.mode })
    return { isFilled } as never
  })
  on('prompt.suggest', (_, e) => {
    suggestions.push(e.text)
    return { isShown: true } as never
  })

  return { fills, suggestions, box }
}

// 17:40 in Seoul (UTC+9) is 08:40 UTC
const KST = 9 * 60
const LIMITS = [
  { kind: 'seven_day', percentUsed: 31, resetsAt: '2026-10-27T01:00:00Z' },
  { kind: 'five_hour', percentUsed: 72, resetsAt: '2026-10-23T08:40:00Z' },
]

test('prompt-usage T1 빈 입력창에 입력창에 넣기를 누르면 다음 명령이 들어간다', async ($, on) => {
  expect(planPromptFill('/scv:work a', '')).toEqual({ text: '/scv:work a', mode: 'replace' })
  engine(on, { a: plan({ title: 'p', status: 'planned', steps: FIVE }) })
  const { fills } = promptEngine(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'next-fill' })

  expect(fills).toEqual([{ text: '/scv:work a', mode: 'replace' }])
  expect(await text(ui, /^입력창에/)).toBe('입력창에 넣음: /scv:work a')
  await ui.unmount()
})

test('prompt-usage T2 입력창에 글이 있으면 지우지 않고 뒤에 붙인다', async ($, on) => {
  expect(planPromptFill('/scv:work a', '이것도 봐 줘 ')).toEqual({ text: '/scv:work a', mode: 'append' })
  engine(on, { a: plan({ title: 'p', status: 'planned', steps: FIVE }) })
  const { fills } = promptEngine(on, '이것도 봐 줘')
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'next-fill' })

  expect(fills).toEqual([{ text: ' /scv:work a', mode: 'append' }])
  await ui.unmount()
})

test('prompt-usage T3 못 넣으면 복사로 대신하고 그렇게 알린다', async ($, on) => {
  const { copies } = engine(on, { a: plan({ title: 'p', status: 'planned', steps: FIVE }) })
  promptEngine(on, '', false)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'next-fill' })

  expect(copies).toEqual(['/scv:work a'])
  expect(await text(ui, /^입력창에/)).toBe('입력창에 못 넣어 복사함: /scv:work a')
  await ui.unmount()
})

test('prompt-usage T4 메인 차례가 끝났고 다음 할 일이 명령이면 제안을 띄운다', async ($, on) => {
  expect(suggestNext({ text: '시작하기', command: '/scv:work a' })).toBe('/scv:work a')
  expect(suggestNext({ text: '진행 중 — 기다리면 됩니다', command: null })).toBeNull()

  engine(on, { a: plan({ title: 'p', status: 'planned', steps: FIVE }) })
  const { suggestions } = promptEngine(on)
  turnEngine(on)
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.start({ text: 'look', turnId: 'a1', agentId: 'ag1' } as never)
  await $.turn.complete({ turnId: 'a1', answer: '', durationMs: 1, isAborted: false, reason: 'answer', agentId: 'ag1' } as never)
  expect(suggestions).toEqual([])

  await turnEnd($, 'answer', 1_000)
  expect(suggestions).toEqual(['/scv:work a'])
})

test('prompt-usage T4b 다음 할 일에 명령이 없으면 제안하지 않는다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  const { suggestions } = promptEngine(on)
  turnEngine(on)
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await turnEnd($, 'answer', 1_000)

  expect(suggestions).toEqual([])
})

test('prompt-usage T5 한도 줄을 한 줄로 보인다', async ($, on) => {
  expect(usageLine(LIMITS, KST)).toBe('5시간 72% · 17:40 초기화 · 7일 31%')
  expect(usageLine([{ kind: 'seven_day', percentUsed: 93.5, resetsAt: '2026-10-27T01:00:00Z' }], KST)).toBe('7일 93.5% · 10/27 10:00 초기화')

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('session.usage', () => ({ value: { startedAt: 1_000_000, context: {}, rateLimits: LIMITS } }) as never)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^5시간 /)).toMatch(/^5시간 72% · \d\d:40 초기화 · 7일 31%$/)
  expect(await text(ui, /^사용 한도$/)).toBe('사용 한도')
  await ui.unmount()
})

test('prompt-usage T6 90%를 넘으면 한 번만 알리고, 초기화된 뒤 다시 넘으면 또 알린다', async ($, on) => {
  const first = usageAlerts([{ kind: 'five_hour', percentUsed: 91, resetsAt: '2026-10-23T08:40:00Z' }], [], KST)
  expect(first.texts).toEqual(['5시간 사용 한도 91% — 17:40 초기화'])
  expect(usageAlerts([{ kind: 'five_hour', percentUsed: 95, resetsAt: '2026-10-23T08:40:00Z' }], first.alerted, KST).texts).toEqual([])

  const { notices, store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  let limits = [{ kind: 'five_hour', percentUsed: 91, resetsAt: '2026-10-23T08:40:00Z' }]
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: limits } }) as never)
  await start($)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  limits = [{ kind: 'five_hour', percentUsed: 92, resetsAt: '2026-10-23T13:40:00Z' }]
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

  expect(notices.filter(notice => notice.includes('사용 한도'))).toHaveLength(2)
  expect(store.get('usageAlerted')).toEqual(['five_hour:2026-10-23T08:40:00Z', 'five_hour:2026-10-23T13:40:00Z'])
})

test('prompt-usage T7 한도 정보가 없으면 줄이 없다', async ($, on) => {
  expect(usageLine([], KST)).toBeNull()
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }) as never)
  await start($)

  expect(await drawnText($)).not.toContain('5시간')
  expect(await drawnText($)).not.toContain('사용 한도')
})

test('prompt-usage T9 컨텍스트 차오름을 사용 한도 아래 따로 한 줄로 보인다', async ($, on) => {
  expect(contextLine(33.6)).toBe('34%')
  expect(contextLine(null)).toBeNull()

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000, tokens: 67000, percent: 33.6 }, rateLimits: LIMITS } }) as never)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^컨텍스트$/)).toBe('컨텍스트')
  expect(await text(ui, /^34% /)).toBe('34% · 7만 / 20만 토큰')
  expect(await text(ui, /^사용 한도$/)).toBe('사용 한도')
  await ui.unmount()
})

test('prompt-usage T10 컨텍스트 값이 없으면 줄이 없다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: LIMITS } }) as never)
  await start($)

  expect(await drawnText($)).not.toContain('컨텍스트')
})

test('prompt-usage T8 명령 복사 버튼은 그대로 있다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'planned', steps: FIVE }) })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await ui.find({ type: 'Button', key: 'next-fill' }))?.text).toBe('입력창에 넣기')
  expect((await ui.find({ type: 'Button', key: 'next-copy' }))?.text).toBe('명령 복사')
  await ui.unmount()
})

// ── mirror: a viewer session draws the working session's pane ───────────────

const envelope = (body: string) => `<cross-session-message from="unknown" from-mode="prompting">\n${body}\n</cross-session-message>`

test('mirror T1 거울 메시지는 봉투 안에서도 그대로 읽히고, 주소는 Remote Control id가 먼저', () => {
  const body = JSON.stringify({ text: '<b> & </cross-session-message>' })
  const parsed = parseMirror(envelope(mirrorText({ kind: 'state', body })))

  expect(parsed?.kind === 'state' ? JSON.parse(parsed.body) : null).toEqual({ text: '<b> & </cross-session-message>' })
  expect(parseMirror(envelope(mirrorText({ kind: 'hello', address: 'session_v' })))).toEqual({ kind: 'hello', address: 'session_v' })
  expect(parseMirror(envelope('그냥 메시지'))).toBeNull()
  const files = [JSON.stringify({ sessionId: 'other', bridgeSessionId: 'session_x' }), JSON.stringify({ sessionId: 'me', bridgeSessionId: 'session_me' }), 'not json'].join('\n')
  expect(mirrorAddress(files, 'me')).toEqual({ address: 'session_me', isRemote: true })
  expect(mirrorAddress(files, 'nobody')).toEqual({ address: 'nobody', isRemote: false })
})

test('mirror T2 보기 세션은 내 주소를 담아 요청하고, 받은 상태로 칸을 그린다 — 받은 메시지는 모델에 안 감', async ($, on) => {
  const env = engine(on, {})
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  const asked = await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)

  expect(asked.text).toContain('거울 요청을 보냈습니다')
  expect(env.sent).toHaveLength(1)
  expect(env.sent[0]?.to).toContain('session_host')
  expect(env.sent[0]?.text).toBe('SCV-MIRROR HELLO session_viewer')
  expect(await drawnText($)).toContain('상태를 기다리는 중')

  const hostPlan = { slug: 'p', isArchived: false, ...plan({ title: '작업 세션 계획', status: 'in_progress', steps: ['[x] a', '[~] b', 'c'] }) }
  const state = { snapshot: { plans: [hostPlan], cwd: '/host', root: '/host' } }
  const got = await $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'state', body: JSON.stringify(state) })) })

  expect(got.consumed).toBe('scv mirror state')
  const drawn = await drawnText($)
  expect(drawn).toContain('작업 세션 계획')
  expect(drawn).toContain('거울: session_host')
  expect(drawn).toContain('1/3')
  expect((await $.command.run({ command: 'scv-mirror', args: '' } as never)).text).toContain('거울 중: session_host · 0초 전 받음 · 작업 세션 계획 1/3')
})

test('mirror T3 작업 세션은 요청한 주소로 상태를 보내고, 다른 메시지는 그대로 모델에 간다', async ($, on) => {
  const env = engine(on, { a: plan({ title: '대시보드', status: 'in_progress', steps: ELEVEN }) })
  on('tool.check', () => ({ decision: 'ask' as const }))
  await start($)
  const hello = await $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'hello', address: 'session_viewer' })) })

  expect(hello.consumed).toBe('scv mirror hello')
  expect(env.sent).toHaveLength(1)
  expect(env.sent[0]?.to).toContain('session_viewer')
  const pushed = parseMirror(env.sent[0]?.text ?? '')
  expect(pushed?.kind === 'state' ? JSON.parse(pushed.body).snapshot.plans[0].slug : null).toBe('a')

  const plain = await $.session.receive({ origin: { kind: 'peer' }, text: envelope('안녕') })
  expect(plain.consumed).toBeUndefined()
  expect(plain.text).toContain('안녕')
  // Only the mod's own sends skip the permission check; the model's SendMessage is judged as ever.
  expect((await $.tool.check({ tool: 'SendMessage', input: { to: 'x', message: 'hi' } } as never)).decision).toBe('ask')
})

// ── mirror-two-way: fewer rows, and the mirrored pane's presses done by the working session ──

const PLANNED = () => ({ p: plan({ title: '작업 세션 계획', status: 'planned', steps: ['a', 'b'] }) })

// A viewer session mirroring session_host, with the host's state (plan p) already drawn.
const startViewer = async ($: Engine, on: On) => {
  const env = engine(on, {})
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const hostPlan = { slug: 'p', isArchived: false, ...PLANNED().p }
  const state = { snapshot: { plans: [hostPlan], cwd: '/host', root: '/host' } }
  await $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'state', body: JSON.stringify(state) })) })

  return env
}

const hello = (address = 'session_viewer') => ({ origin: { kind: 'peer' as const }, text: envelope(mirrorText({ kind: 'hello', address })) })

// ── mirror-first-ask: a fresh mirror shows no older plan, and a state held up on the way does not draw over a newer one ──

const stateOf = (title: string, sentAt?: number) =>
  JSON.stringify({ snapshot: { plans: [{ slug: 'p', isArchived: false, ...plan({ title, status: 'in_progress', steps: ['a', 'b'] }) }], cwd: '/host', root: '/host' }, ...(sentAt === undefined ? {} : { sentAt }) })

test('mirror-first-ask T1 새로 건 거울은 상태가 올 때까지 이 폴더의 계획도, 예전에 받은 계획도 그리지 않는다', async ($, on) => {
  const env = engine(on, { own: plan({ title: '보기 기기 폴더의 예전 계획', status: 'in_progress', steps: ['a'] }) })
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  expect(await drawnText($)).toContain('보기 기기 폴더의 예전 계획')

  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  let drawn = await drawnText($)
  expect(drawn).toContain('상태를 기다리는 중')
  expect(drawn).not.toContain('보기 기기 폴더의 예전 계획')

  await $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'state', body: stateOf('어제 받은 계획', 1000) })) })
  expect(await drawnText($)).toContain('어제 받은 계획')

  // Asked again by hand (same host), what was drawn before waits for the host's answer.
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  drawn = await drawnText($)
  expect(drawn).toContain('상태를 기다리는 중')
  expect(drawn).not.toContain('어제 받은 계획')
})

test('mirror-first-ask T2 늦게 도착한 옛 상태는 새 상태를 덮지 않고, 보낸 시각이 없는 상태(옛 버전)는 받는다', async ($, on) => {
  const env = engine(on, {})
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const take = (body: string) => $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'state', body })) })

  await take(stateOf('지금 계획', 2000))
  await take(stateOf('밀려 있던 옛 계획', 1000))
  expect(await drawnText($)).toContain('지금 계획')
  expect(await drawnText($)).not.toContain('밀려 있던 옛 계획')

  await take(stateOf('옛 버전이 보낸 계획'))
  expect(await drawnText($)).toContain('옛 버전이 보낸 계획')
})

test('mirror-first-ask T3 작업 세션은 보낸 시각을 붙이되, 그대로인 상태는 다시 보내지 않는다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const env = engine(on, PLANNED(), undefined, {}, true)
  await start($)
  await $.session.receive(hello())
  const pushed = parseMirror(env.sent[0]?.text ?? '')

  expect(pushed?.kind === 'state' ? JSON.parse(pushed.body).sentAt : null).toBe(1_000_000)
  await clock.advance(60_000)
  expect(env.sent).toHaveLength(1)
})

test('mirror-two-way T1 ACT 메시지는 봉투 안에서도 읽히고, 모르는 형태는 버린다', () => {
  const fill = { kind: 'act' as const, address: 'session_v', act: { do: 'fill' as const, slug: 'a' } }

  expect(parseMirror(envelope(mirrorText(fill)))).toEqual(fill)
  // The only act is fill; the report act an older version knew is dropped like any other unknown one.
  expect(parseMirror(envelope('SCV-MIRROR ACT session_v {"do":"open-report"}'))).toBeNull()
  expect(parseMirror(envelope('SCV-MIRROR ACT session_v {"do":"run"}'))).toBeNull()
  expect(parseMirror(envelope('SCV-MIRROR ACT session_v {"do":"fill","slug":""}'))).toBeNull()
  expect(parseMirror(envelope('SCV-MIRROR ACT session_v {not json'))).toBeNull()
  expect(parseMirror(envelope('SCV-MIRROR ACT {"do":"open-report"}'))).toBeNull()
})

test('mirror-two-way T2 보낼지 판단 — 바뀌었고 간격이 지났을 때만', () => {
  expect(isMirrorDue({ sent: 'x', at: 1000 }, 'x', 100_000, 10_000)).toBe(false)
  expect(isMirrorDue({ sent: 'x', at: 1000 }, 'y', 6000, 10_000)).toBe(false)
  expect(isMirrorDue({ sent: 'x', at: 1000 }, 'y', 11_000, 10_000)).toBe(true)
  expect(isMirrorDue({ sent: '', at: 0 }, 'y', 5, 10_000)).toBe(true)
})

// The kit's clock runs every refresh it passes over: T3 passes over ten minutes with a viewer there, T5 over 71. They
// took 4.0 s and 4.3 s on a Linux runner, too near the kit's 5 s limit, so these two tests carry their own.
const LONG_CLOCK_TEST = { timeoutMs: 20_000 }
test('mirror-two-way T3 작업 세션은 바뀐 게 없으면 보내지 않고, 바뀌면 간격을 두고 보낸다', LONG_CLOCK_TEST, async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const files = PLANNED()
  const env = engine(on, files, undefined, {}, true)
  await start($)
  await $.session.receive(hello())
  expect(env.sent).toHaveLength(1)

  await clock.advance(10 * 60_000)
  expect(env.sent).toHaveLength(1)

  files.p = plan({ title: '작업 세션 계획', status: 'in_progress', steps: ['[x] a', 'b'] })
  await clock.advance(3000)
  expect(env.sent).toHaveLength(2)

  files.p = plan({ title: '작업 세션 계획', status: 'in_progress', steps: ['[x] a', '[x] b'] })
  await clock.advance(3000)
  expect(env.sent).toHaveLength(2)

  await clock.advance(9000)
  expect(env.sent).toHaveLength(3)
  expect(env.sent.every(one => one.to.includes('session_viewer'))).toBe(true)
})

test('mirror-two-way T4 BYE 를 받은 시청자에게는 바뀌어도 보내지 않는다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const files = PLANNED()
  const env = engine(on, files, undefined, {}, true)
  await start($)
  await $.session.receive(hello())
  const bye = await $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'bye', address: 'session_viewer' })) })

  expect(bye.consumed).toBe('scv mirror bye')
  files.p = plan({ title: '작업 세션 계획', status: 'in_progress', steps: ['[x] a', 'b'] })
  await clock.advance(30_000)
  expect(env.sent).toHaveLength(1)
})

// 0.2.27: 스스로 다시 묻지 않는다 — 묻는 글마다 작업 세션의 대화에 '메시지 받음' 줄이 하나씩 생기기 때문이다.
test('mirror-two-way T5 보기 세션은 소식이 없어도 스스로 다시 요청하지 않는다', LONG_CLOCK_TEST, async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const env = engine(on, {}, undefined, {}, true)
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  expect(env.sent).toHaveLength(1)

  await clock.advance(9 * 60_000)
  expect(env.sent).toHaveLength(1)

  await clock.advance(2 * 60_000)
  expect(env.sent).toHaveLength(1)

  await clock.advance(60 * 60_000)
  expect(env.sent).toHaveLength(1)
})

test('mirror-late-address T1 원격 주소가 늦게 적히면, 상태를 기다리는 동안 새 주소로 저절로 다시 요청한다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const env = engine(on, {}, undefined, {}, true)
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id' })
  await start($)
  const asked = await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)

  expect(asked.text).toContain('아직 찾지 못해')
  expect(env.sent).toHaveLength(1)
  expect(env.sent[0]?.text).toBe('SCV-MIRROR HELLO local-id')

  await clock.advance(3000)
  expect(env.sent).toHaveLength(1)

  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await clock.advance(3000)
  expect(env.sent).toHaveLength(2)
  expect(env.sent[1]?.text).toBe('SCV-MIRROR HELLO session_viewer')

  await clock.advance(30_000)
  expect(env.sent).toHaveLength(2)
})

test('mirror-late-address T2 상태를 받은 뒤에는 주소가 바뀌어도 10분 규칙만 따른다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const env = engine(on, {}, undefined, {}, true)
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id' })
  await start($)
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  await $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'state', body: stateOf('작업 세션 계획', 1) })) })

  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await clock.advance(30_000)
  expect(env.sent).toHaveLength(1)
})

test('mirror-two-way T6 거울 칸의 입력창에 넣기는 작업 세션으로 ACT 를 보낸다', async ($, on) => {
  const { fills } = promptEngine(on)
  const env = await startViewer($, on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'next-fill' })

  expect(env.sent).toHaveLength(2)
  expect(env.sent[1]?.to).toContain('session_host')
  expect(env.sent[1]?.text).toBe('SCV-MIRROR ACT session_viewer {"do":"fill","slug":"p"}')
  expect(fills).toEqual([])
  expect(await text(ui, /^입력창/)).toBe('입력창(작업 세션)에 넣으라고 보냄: /scv:work p')
  await ui.unmount()
})

test('mirror-two-way T7 작업 세션은 시청자의 fill 만 받아, 자기 상태로 계산한 명령을 입력창에 넣는다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'planned', steps: FIVE }) })
  const { fills } = promptEngine(on)
  await start($)
  await $.session.receive(hello())
  const act = (address: string) => ({ origin: { kind: 'peer' as const }, text: envelope(mirrorText({ kind: 'act', address, act: { do: 'fill', slug: 'a' } })) })

  const mine = await $.session.receive(act('session_viewer'))
  expect(mine.consumed).toBe('scv mirror act')
  expect(fills).toEqual([{ text: '/scv:work a', mode: 'replace' }])

  const stranger = await $.session.receive(act('session_other'))
  expect(stranger.consumed).toBe('scv mirror act')
  expect(fills).toHaveLength(1)
})

test('mirror-two-way T9 ACT 는 모델에 안 가고, 모델의 SendMessage 는 여전히 검사받는다', async ($, on) => {
  engine(on, PLANNED())
  on('tool.check', () => ({ decision: 'ask' as const }))
  await start($)
  const got = await $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'act', address: 'session_x', act: { do: 'fill', slug: 'p' } })) })

  expect(got.consumed).toBe('scv mirror act')
  expect((await $.tool.check({ tool: 'SendMessage', input: { to: 'x', message: 'hi' } } as never)).decision).toBe('ask')
})

// ── mirror-self-address: one's own address is refused, and a failed ask keeps the mirror ──

test('mirror-self-address T1 자기 주소 판단', () => {
  const own = { address: 'session_me', localId: 'local-id' }

  expect(isOwnAddress('session_me', own)).toBe(true)
  expect(isOwnAddress('bridge:session_me', own)).toBe(true)
  expect(isOwnAddress(' local-id ', own)).toBe(true)
  expect(isOwnAddress('session_other', own)).toBe(false)
})

test('mirror-self-address T2 자기 주소로 /scv-mirror 를 치면 보내지 않고 한국어로 거절한다', async ($, on) => {
  const env = engine(on, {})
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)

  for (const args of ['session_viewer', 'bridge:session_viewer']) {
    const got = await $.command.run({ command: 'scv-mirror', args } as never)
    expect(got.text).toContain('이 세션 자신의 주소')
    expect(got.text).toContain('다른 세션')
  }
  expect(env.sent).toHaveLength(0)
  expect(await drawnText($)).not.toContain('거울:')
})

test('mirror-self-address T3 걸려 있던 거울은 자기 주소 실수에도 그대로 남는다', async ($, on) => {
  await startViewer($, on)
  await $.command.run({ command: 'scv-mirror', args: 'session_viewer' } as never)
  const drawn = await drawnText($)

  expect(drawn).toContain('거울: session_host')
  expect(drawn).toContain('작업 세션 계획')
})

test('mirror-self-address T4 다른 세션으로 보내기에 실패해도 걸려 있던 거울은 그대로다', async ($, on) => {
  const env = await startViewer($, on)
  env.delivery.isDelivered = false
  const got = await $.command.run({ command: 'scv-mirror', args: 'session_gone' } as never)

  expect(got.text).toContain('거울 요청을 보내지 못했습니다')
  const drawn = await drawnText($)
  expect(drawn).toContain('거울: session_host')
  expect(drawn).toContain('작업 세션 계획')
})

test('mirror-host-name T1 세션 기록에서 이름을 읽고, 이름과 주소를 함께 쓴다', () => {
  const files = [JSON.stringify({ sessionId: 'me', bridgeSessionId: 'session_me', name: '맥프로_aitmcenter' }), JSON.stringify({ sessionId: 'other' })].join('\n')

  expect(sessionName(files, 'me')).toBe('맥프로_aitmcenter')
  expect(sessionName(files, 'other')).toBeNull()
  expect(hostLabel('session_me', '맥프로_aitmcenter')).toBe('맥프로_aitmcenter (session_me)')
  expect(hostLabel('session_me', null)).toBe('session_me')
})

test('mirror-host-name T2 거울 칸 맨 위에 작업 세션 이름과 주소가 함께 보인다', async ($, on) => {
  await startViewer($, on)
  const hostPlan = { slug: 'p', isArchived: false, ...PLANNED().p }
  const state = { snapshot: { plans: [hostPlan], cwd: '/host', root: '/host' }, hostName: '맥프로_aitmcenter' }
  await $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'state', body: JSON.stringify(state) })) })

  expect(await drawnText($)).toContain('거울: 맥프로_aitmcenter (session_host)')
})

test('mirror-plan-in-view T1 거울 칸은 작업 세션이 보고 있는 계획을 따라 그린다', async ($, on) => {
  await startViewer($, on)
  const first = { slug: 'a', isArchived: false, ...plan({ title: '대본 통화', status: 'in_progress', steps: ['초안'] }) }
  const second = { slug: 'b', isArchived: false, ...plan({ title: 'STT 연결', status: 'in_progress', steps: ['다리', '확인'] }) }
  const state = { snapshot: { plans: [first, second], cwd: '/host', root: '/host' }, inView: 'b' }
  await $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'state', body: JSON.stringify(state) })) })

  const drawn = await drawnText($)
  expect(drawn).toContain('다리')
  expect(drawn).not.toContain('초안')
})

test('mirror-plan-in-view T2 작업 세션은 자기가 보고 있는 계획을 상태에 실어 보낸다', async ($, on) => {
  const env = engine(on, { a: plan({ title: '대본 통화', status: 'in_progress', steps: ['초안'] }), b: plan({ title: 'STT 연결', status: 'in_progress', steps: ['다리'] }) })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.select({ key: 'plan', value: 'b' })
  await ui.unmount()
  await $.session.receive(hello())

  const body = env.sent[env.sent.length - 1]?.text.replace(/^SCV-MIRROR STATE /, '') ?? '{}'
  expect(JSON.parse(body).inView).toBe('b')
})

test('mirror-viewer-chat T1 거울 세션에서 친 글은 Claude에게 가지 않고 작업 세션 창에서 하라고 알린다', async ($, on) => {
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await startViewer($, on)
  const typedHere = await $.prompt.submit(typed('음성 다시 들려줘'))
  const fromPhone = await $.prompt.submit({ ...typed('계속해'), origin: { kind: 'bridge' } } as never)

  expect(typedHere).toEqual({ drop: expect.stringContaining('대화는 작업 세션 창에서') })
  expect(typedHere.drop).toContain('session_host')
  expect(fromPhone.drop).toContain('/scv-mirror stop')
})

test('mirror-viewer-chat T2 거울을 끄면 다시 대화가 된다', async ($, on) => {
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await startViewer($, on)
  await $.command.run({ command: 'scv-mirror', args: 'stop' } as never)

  expect(await $.prompt.submit(typed('계속해'))).toEqual(expect.objectContaining({ text: '계속해' }))
})

test('mirror-self-address T5 /scv-dashboard 안내가 다른 기기의 세션에서 치라고 말한다', async ($, on) => {
  const env = engine(on, {})
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  const got = await $.command.run({ command: 'scv-dashboard', args: '' } as never)

  expect(got.text).toContain('다른 기기')
  expect(got.text).toContain('다른 세션')
  expect(got.text).toContain('/scv-mirror session_viewer')
  expect(got.text).not.toContain('claude://')
})

// ── mirror-no-loop: no mirror onto a session that is mirroring this one ──

test('mirror-no-loop T1 시청자인지 판단', () => {
  const viewers = { session_v: { sent: '', at: 0, misses: 0 } }

  expect(isViewerOf('session_v', viewers)).toBe(true)
  expect(isViewerOf('bridge:session_v', viewers)).toBe(true)
  expect(isViewerOf(' session_v ', viewers)).toBe(true)
  expect(isViewerOf('session_x', viewers)).toBe(false)
})

test('mirror-no-loop T2 나를 보고 있는 세션으로 /scv-mirror 를 치면 보내지 않고 거절한다', async ($, on) => {
  const env = engine(on, PLANNED())
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_host' })
  await start($)
  await $.session.receive(hello())
  expect(env.sent).toHaveLength(1)

  const got = await $.command.run({ command: 'scv-mirror', args: 'session_viewer' } as never)
  expect(got.text).toContain('이 세션을 거울로 보고 있')
  expect(got.text).toContain('/scv-mirror stop')
  expect(env.sent).toHaveLength(1)
  const drawn = await drawnText($)
  expect(drawn).not.toContain('거울:')
  expect(drawn).toContain('작업 세션 계획')
})

test('mirror-no-loop T3 나를 보지 않는 세션으로는 그대로 걸린다', async ($, on) => {
  const env = engine(on, PLANNED())
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_host' })
  await start($)
  await $.session.receive(hello())
  const got = await $.command.run({ command: 'scv-mirror', args: 'session_other' } as never)

  expect(got.text).toContain('거울 요청을 보냈습니다')
  expect(env.sent[1]?.to).toContain('session_other')
  expect(env.sent[1]?.text).toBe('SCV-MIRROR HELLO session_host')
})

// ── step-functions: a step's detail says the functions it builds and what its writing made and called ──

const COMPARE_MD = `# 비교 — 둘을 비교해 순서나 같음을 낸다 — 버전 · 숫자 · 집합

> 생성물 — 원본은 각 함수 위 주석(역할 · 종류 · 예). 1개.

### scv_ver_lt
- 역할: 첫 버전이 둘째 버전보다 낮으면 참(숫자로 비교, 접미사는 무시)
- 위치: scripts/lib/template-digest.sh · @pure · sh
- 예: \`0.9.1 0.10.0 → ""\`
`
const INDEX_MD = '# 순수함수 사전 — 차례\n\n| 종류 | 하는 일 | 개수 | 파일 |\n|---|---|---|---|\n| 비교 | 둘을 비교 | 1 | [compare.md](compare.md) |\n'

test('step-functions T1 사전 파일에서 이름마다 역할 · 종류를 읽고, 차례 파일은 아무것도 더하지 않는다', () => {
  expect(parseCatalog([INDEX_MD, COMPARE_MD])).toEqual({
    scv_ver_lt: { role: '첫 버전이 둘째 버전보다 낮으면 참(숫자로 비교, 접미사는 무시)', kind: '비교' },
  })
  expect(parseCatalog([])).toEqual({})
})

test('step-functions T2 표식 읽기는 코어 사전과 같은 규칙 — 셸은 이름 줄, 다른 언어는 표식에 적힌 이름', () => {
  // The three examples of SCV core's own extractor (scripts/lib/pure-catalog.sh), the same here.
  expect(extractMarked('# @pure\n# 역할: 센다\n# 종류: 세기\n# 예: "a" → "1"\nf() {\n}')).toEqual([{ name: 'f', tier: 'pure', role: '센다', kind: '세기' }])
  expect(extractMarked('// @pure add\n// 역할: 더한다\n// 종류: 세기\n// 예: 1 2 → 3\nexport const add = (a, b) => a + b')).toEqual([
    { name: 'add', tier: 'pure', role: '더한다', kind: '세기' },
  ])
  expect(extractMarked('/**\n * @deterministic clamp\n * 역할: 범위로 자른다\n * 종류: 다듬기\n * 예: 5 0 3 → 3\n */\nint clamp(int v, int lo, int hi)')).toEqual([
    { name: 'clamp', tier: 'deterministic', role: '범위로 자른다', kind: '다듬기' },
  ])
  // No marker, or a marker with no definition under it (a bare shell marker over code that is not a function), is nothing.
  expect(extractMarked('# 역할: 센다\nf() {\n}')).toEqual([])
  expect(extractMarked('# @pure\necho hi')).toEqual([])
})

test('step-functions T3 부른 함수는 아는 이름이 낱말로 설 때만, 같은 글에서 만든 것은 빼고', () => {
  const code = 'line="$(scv_step_line "$tool")"\nscv_step_linex\nmy_scv_ver_lt'
  expect(usedNames(code, ['scv_step_line', 'scv_ver_lt', 'scv_step_active_plan'], [])).toEqual(['scv_step_line'])
  expect(usedNames(code, ['scv_step_line'], ['scv_step_line'])).toEqual([])
  expect(writtenCode('Write', { file_path: '/p/scv/promote/a/PLAN.md', content: 'scv_step_line' })).toBeNull()
  expect(writtenCode('Edit', { file_path: '/p/core/hooks/x.sh', new_string: 'b' })).toBe('b')
  expect(writtenCode('MultiEdit', { file_path: '/p/x.sh', edits: [{ new_string: 'a' }, { new_string: 'b' }] })).toBe('a\nb')
  // One line of description: a role up to its first ' — '.
  expect(firstClause('계획 이름 하나를 고른다 — 여럿이면 마지막 줄')).toBe('계획 이름 하나를 고른다')
  expect(firstClause('센다')).toBe('센다')
  // A function the step's 하는 일 already shows is named only; another gets its description.
  const made = { name: 'f', tier: 'pure' as const, role: '센다 — 길게', kind: '세기' }
  expect(doneFunctions({ made: [made], used: ['g'] }, ['f'], { g: { role: '고른다 — 길게', kind: '고르기' } }, [])).toEqual({
    made: [{ name: 'f', detail: '' }],
    used: [{ name: 'g', detail: '고른다' }],
  })
  expect(doneFunctions(undefined, [], {}, [])).toEqual({ made: [], used: [] })
})

const STEP_PLAN = (marks: [string, string, string]) =>
  plan({
    title: '단계 보고',
    status: 'in_progress',
    steps: [`${marks[0]}계획 고르기 규칙`, `${marks[1]}순수부와 단계 보고 스크립트 — \`scv_step_active_plan\`, \`scv_step_line\``, `${marks[2]}매 턴 훅에 한 줄, 시점 규칙 — 훅과 절차 문서만 고침`],
    pipeline: ['`scv_step_active_plan` | 계획 하나를 고른다 | 목록 → 이름 | 순수', '`scv_step_line` | 안내 한 줄을 만든다 | 이름 → 줄 | 순수'],
  })

const MADE_SH = [
  '# @pure',
  '# 역할: 구현 중인 계획 이름 하나를 고른다',
  '# 종류: 고르기',
  '# 예: "a" → "a"',
  'scv_step_active_plan() {',
  '  printf %s "$1"',
  '}',
  '',
  '# @pure',
  '# 역할: 도구 이름과 계획 이름으로 매 턴 안내 한 줄을 만든다',
  '# 종류: 조립',
  '# 예: "t" "p" → "t p"',
  'scv_step_line() {',
  '  printf "%s %s" "$1" "$2"',
  '}',
].join('\n')

test('step-functions T4 견본 — 2단계는 새로 만든 두 함수, 3단계는 순수함수 없음과 앞 단계 함수 두 개 가져다 씀', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const files = { a: STEP_PLAN(['[x] ', '[~] ', '']) }
  const env = engine(on, files, undefined, {}, true, { 'INDEX.md': INDEX_MD, 'compare.md': COMPARE_MD })
  on('tool.call', () => ({ result: {} }))
  await start($)
  await signal($, 2, 'doing')
  await $.tool.call({ tool: 'Write', file_path: '/work/core/scripts/lib/step.sh', content: MADE_SH })
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })

  expect(await text(ui, /^• scv_step_active_plan \(/)).toBe('• scv_step_active_plan (고르기)')
  expect(await text(ui, /^구현 중인/)).toBe('구현 중인 계획 이름 하나를 고른다')
  expect(await text(ui, /^• scv_step_line \(/)).toBe('• scv_step_line (조립)')
  expect(await text(ui, /^새로 만듦 /)).toBe('새로 만듦 2')
  expect(await text(ui, /^가져다 씀 /)).toBe('가져다 씀 0')

  files.a = STEP_PLAN(['[x] ', '[x] ', '[~] '])
  await clock.advance(3000)
  await signal($, 2, 'done')
  await signal($, 3, 'doing')
  await $.tool.call({ tool: 'Edit', file_path: '/work/core/hooks/on-turn.sh', old_string: 'x', new_string: 'line="$(scv_step_line "$(scv_step_active_plan "$p")" "$t")"\nscv_ver_lt "$a" "$b"' })

  expect(await text(ui, /^순수함수 없음/)).toBe('순수함수 없음')
  expect(await text(ui, /^훅과 절차/)).toBe('훅과 절차 문서만 고침')
  // Step 2 has ended and the detail has moved on to step 3: the flow's lines carry no function list, so only step
  // 3's detail shows lists now.
  const all = async (pattern: RegExp) => (await ui.findAll({ type: 'Text', text: pattern })).map(one => one.text)
  expect(await all(/^새로 만듦 /)).toEqual(['새로 만듦 0'])
  expect(await all(/^가져다 씀 /)).toEqual(['가져다 씀 3'])
  expect(await all(/^• scv_step_active_plan \(/)).toEqual([])
  // what it does: once, where step 3's detail describes the function it used
  expect(await all(/^구현 중인/)).toEqual(['구현 중인 계획 이름 하나를 고른다'])
  expect(await text(ui, /^• scv_step_line$/)).toBe('• scv_step_line')
  expect(await text(ui, /^도구 이름과 계획/)).toBe('도구 이름과 계획 이름으로 매 턴 안내 한 줄을 만든다')
  expect(await text(ui, /^첫 버전이/)).toBe('첫 버전이 둘째 버전보다 낮으면 참(숫자로 비교, 접미사는 무시)')
  // Kept per project, so a new session still shows what each step did.
  expect(env.store.get('functions:/work')).toBeDefined()
  // The finished step keeps its lists: pressed, its detail under the flow shows what it made.
  await ui.press({ key: 'step-2' })
  expect(await all(/^새로 만듦 /)).toEqual(['새로 만듦 2'])
  expect(await all(/^가져다 씀 /)).toEqual(['가져다 씀 0'])
  expect(await all(/^• scv_step_active_plan \(/)).toEqual(['• scv_step_active_plan (고르기)'])
  await ui.unmount()
})

test('step-functions T5 단계 시작을 알리기 전 작업과 끝을 알린 뒤 작업은 어느 단계에도 쌓이지 않고, 기록 없는 단계는 기록 없음', async ($, on) => {
  const env = engine(on, { a: STEP_PLAN(['[x] ', '[~] ', '']) })
  on('tool.call', () => ({ result: {} }))
  await start($)
  // The plan file says step 2 is in progress (left from another day); this session has not said it started it.
  await $.tool.call({ tool: 'Write', file_path: '/work/core/x.sh', content: MADE_SH })
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })

  expect(await text(ui, /^기록 없음/)).toBe('기록 없음 — Claude가 이 세션에서 단계 시작을 알린 뒤의 작업만 셉니다')
  expect(await drawnText($, ROWS)).not.toContain('도구 호출')

  await signal($, 2, 'doing')
  await $.tool.call({ tool: 'Edit', file_path: '/work/core/y.sh', old_string: 'a', new_string: 'b' })
  await signal($, 2, 'done')
  await $.tool.call({ tool: 'Edit', file_path: '/work/core/z.sh', old_string: 'a', new_string: 'b' })
  await ui.press({ key: 'step-2' })

  expect(await text(ui, /^새로 만듦 /)).toBe('새로 만듦 0')
  expect(await drawnText($, ROWS)).toContain('▸ 도구 호출 1건')
  expect(env.store.get('functions:/work')).toBeUndefined()
  await ui.unmount()
})

// ── recent-archived: with no plan in progress, the plan archived last stands in, not the one created last ──

test('recent-archived T1 보관 기록 날짜가 늦은 계획이 앞, 같은 날이면 이름순, 기록 없는 계획은 뒤', () => {
  expect(archivedAtOf('---\narchived_at: 2026-11-02\narchived_by: w\n---')).toBe('2026-11-02')
  expect(archivedAtOf(null)).toBe('')
  const file = (slug: string, archivedAt?: string) => ({ slug, isArchived: true, ...plan({ title: slug, status: 'done', steps: ['a'] }), ...(archivedAt ? { archivedAt } : {}) })
  expect(parsePlans([file('20261025-b', '2026-10-25'), file('20261022-a', '2026-11-02'), file('20261030-old'), file('20261022-c', '2026-11-02')]).map(one => one.slug)).toEqual([
    '20261022-c',
    '20261022-a',
    '20261025-b',
    '20261030-old',
  ])
})

test('recent-archived T2 진행 중 계획이 없으면 칸은 가장 최근에 보관한 계획을 보여 준다', async ($, on) => {
  const record = (date: string) => `---\narchived_at: ${date}\narchived_by: w\nreason: t\n---\n`
  engine(on, {}, undefined, {
    '20261025-mirror': { ...plan({ title: '열흘 전 보관한 거울 계획', status: 'done', steps: ['a'] }), record: record('2026-10-25') },
    '20261022-alerts': { ...plan({ title: '오늘 보관한 알림 계획', status: 'done', steps: ['a'] }), record: record('2026-11-02') },
  })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await ui.find({ type: 'Select', key: 'plan' }))?.props.value).toBe('20261022-alerts')
  await ui.unmount()
})

test('paused T10 보류인 계획은 "보류 · <먼저 할 계획> 끝나면 재개", 새 계획엔 돌아갈 곳, 정렬은 진행 중 바로 뒤', async () => {
  const files = [
    { slug: 'p-done', planText: '---\ntitle: 끝남\nstatus: done\n---\n', testsText: '' },
    { slug: 'p-a', planText: '---\ntitle: 결제 화면\nstatus: paused\npaused_by: p-b\nresume_at: 2\n---\n', testsText: '' },
    { slug: 'p-b', planText: '---\ntitle: 로그 정리\nstatus: in_progress\nreturn_to: p-a\n---\n', testsText: '' },
    { slug: 'p-t', planText: '---\ntitle: 시험 중\nstatus: testing\n---\n', testsText: '' },
  ]
  const plans = parsePlans(files)
  expect(plans.map(one => one.slug)).toEqual(['p-b', 'p-a', 'p-t', 'p-done'])
  const a = plans.find(one => one.slug === 'p-a')!
  const b = plans.find(one => one.slug === 'p-b')!
  expect([a.pausedBy, a.resumeAt, a.returnTo, b.returnTo]).toEqual(['p-b', '2', '', 'p-a'])
  expect(statusWords(a.status, [], titleOf(plans, a.pausedBy))).toBe('보류 · 로그 정리 끝나면 재개')
  expect(statusWords('paused', [])).toBe('보류')
  expect(returnLine(b, plans)).toBe('끝나면 돌아갈 계획: 결제 화면')
  expect(returnLine(a, plans)).toBe('')
  expect(titleOf(plans, 'gone')).toBe('gone')
  expect(nextAction('p-a', 'paused', [], [])).toEqual({ text: '보류 중 — 먼저 할 계획이 끝나면 이어서 함', command: null })
  expect(statusWords('in_progress', [{ name: 'a', state: 'doing', refs: [] }])).toBe('만드는 중')
})

test('history T14 변경 이력은 최근 것부터 보이고, 2b 같은 단계 번호도 단계로 센다', async () => {
  const planText = [
    '---', 'title: 조합 밸런스', 'status: in_progress', '---', '',
    '## Suggested path', '', '1. 하나', '2. 둘', '2b. (추가) 연계 효과', '3. 셋', '',
    '## 변경 이력', '',
    '- **2026-11-09 01:24 선택** — 답: 지금 상태 다시 재고 계획 고침', '  - 질문: 3단계는 왜 멈췄나', '',
    '- **2026-11-09 진행** — 3단계: 성직자 체력 64', '  - 요청: 체력 64 (요청 ab12cd34)', '',
    '- **2026-11-09 04:54 선택** — 답: 덩굴 2턴 유지', '  - 질문: 회복은?', '',
    '## Links', '',
  ].join('\n')
  const [plan] = parsePlans([{ slug: 'p', planText, testsText: '' }])
  expect(plan!.steps.length).toBe(4)
  expect(plan!.history).toEqual([
    '2026-11-09 04:54 선택 — 답: 덩굴 2턴 유지',
    '2026-11-09 진행 — 3단계: 성직자 체력 64',
    '2026-11-09 01:24 선택 — 답: 지금 상태 다시 재고 계획 고침',
  ])
  const [none] = parsePlans([{ slug: 'q', planText: '---\ntitle: q\nstatus: planned\n---\n', testsText: '' }])
  expect(none!.history).toEqual([])
})

test('progress T15 단계 보고가 빠져도 계획 파일의 진행 줄로 단계 상태를 센다(마지막 줄이 이김)', async () => {
  const planText = [
    '---', 'title: a', 'status: in_progress', '---', '',
    '## Suggested path', '', '1. 하나', '2. 둘', '3. 셋', '4. [x] 넷', '',
    '## 변경 이력', '',
    '- **2026-11-09 진행** — 1단계 시작: a', '',
    '- **2026-11-09 진행** — 1단계 끝: a', '',
    '- **2026-11-09 진행** — 2단계 막힘: 키 없음', '',
    '- **2026-11-09 진행** — 4단계 시작: 이미 끝난 단계는 그대로', '',
    '- **2026-11-09 진행** — 3단계: 상태 없는 옛 줄은 세지 않음', '',
    '## Links', '',
  ].join('\n')
  const [plan] = parsePlans([{ slug: 'p', planText, testsText: '' }])
  expect(plan!.steps.map(step => step.mark)).toEqual(['done', 'blocked', undefined, 'done'])
})


test('history T15 변경 이력이 있는 계획도 칸이 그려진다', async ($, on) => {
  const planText = [
    '---', 'title: 조합 밸런스', 'status: in_progress', '---', '',
    '## Suggested path', '', '1. 하나', '',
    '## 변경 이력', '',
    '- **2026-11-09 21:56 선택** — 답: 지금 보관 (추천)', '',
    '## Links', '',
  ].join('\n')
  engine(on, { p: { planText, testsText: '' } })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^· 2026-11-09 21:56 선택/)).toBe('· 2026-11-09 21:56 선택 — 답: 지금 보관 (추천)')
  await ui.unmount()
})

test('picker T1 계획이 64개를 넘으면 목록은 앞의 64개만, 보이는 계획은 늘 남는다', async ($, on) => {
  const archived = Object.fromEntries(
    Array.from({ length: 70 }, (_, i) => [`2026${String(i).padStart(4, '0')}-a`, { ...plan({ title: `보관 ${i}`, status: 'archived', steps: ['a'] }), record: `archived_at: 2026-10-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z` }]),
  )
  engine(on, {}, { at: 1_000_000 }, archived)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  const picker = await ui.find({ type: 'Select', key: 'plan' })
  expect((picker?.props.options as unknown[]).length).toBe(64)
  await ui.unmount()

  const plans = Array.from({ length: 70 }, (_, i) => ({ slug: `p${i}` }) as Plan)
  expect(pickerPlans(plans, 'p3').map(one => one.slug)).toEqual(plans.slice(0, 64).map(one => one.slug))
  expect(pickerPlans(plans, 'p69').map(one => one.slug)).toEqual([...plans.slice(0, 63).map(one => one.slug), 'p69'])
})

// ── your-turn: the step in progress says whose move it is (plan 20261112-wookiya1364-dashboard-your-turn) ──
// Claude's turn has ended and the work waits for the person: that step is not 'in progress — just wait'.

const ENDED = { isWorking: false, hasEnded: true, blocks: [], agents: 0, background: false } as const
const YOUR_TURN = '다음: 사용자 차례 — 대화창에서 이어서 하라고 말해 주세요'
const BACKGROUND = '다음: 배경 작업을 기다리는 중 — 끝나면 스스로 이어집니다'

test('your-turn T1 차례가 끝났고 막는 것도 배경 작업도 없으면 사용자 차례', () => {
  expect(turnStateOf(ENDED)).toBe('yourTurn')
})

test('your-turn T2 일하는 중 · 빨강 멈춤 · 배경 작업은 사용자 차례가 아니다', () => {
  const block = (kind: 'waiting' | 'permit' | 'stopped') => [{ kind, title: '', detail: '' }]

  expect(turnStateOf({ ...ENDED, isWorking: true })).toBe('working')
  // 이 세션이 차례의 끝을 본 적이 없으면(막 열린 세션) 아는 것이 없다 — 지금처럼 둔다
  expect(turnStateOf({ ...ENDED, hasEnded: false })).toBe('working')
  expect(turnStateOf({ ...ENDED, blocks: block('waiting') })).toBe('working')
  expect(turnStateOf({ ...ENDED, blocks: block('permit') })).toBe('working')
  expect(turnStateOf({ ...ENDED, blocks: block('stopped') })).toBe('working')
  expect(turnStateOf({ ...ENDED, agents: 1 })).toBe('background')
  expect(turnStateOf({ ...ENDED, background: true })).toBe('background')

  expect(isBackgroundStart('Bash', { command: 'x', run_in_background: true })).toBe(true)
  expect(isBackgroundStart('Bash', { command: 'x' })).toBe(false)
  expect(isBackgroundStart('ScheduleWakeup', { delaySeconds: 600 })).toBe(true)
  expect(isBackgroundStart('ScheduleWakeup', { stop: true })).toBe(false)
  expect(isBackgroundStart('Monitor', {})).toBe(true)
  expect(isBackgroundStart('Read', { file_path: 'a' })).toBe(false)
})

test('your-turn T3 사용자 차례일 때만 하는 중인 단계 하나가 바뀐다', () => {
  const stages = [st('a', 'done'), st('b', 'doing'), st('c', 'waiting'), st('d', 'waiting')]
  const states = (turn: 'working' | 'yourTurn' | 'background') => applyTurn(stages, turn).map(stage => stage.state)

  expect(states('yourTurn')).toEqual(['done', 'yourTurn', 'waiting', 'waiting'])
  expect(states('background')).toEqual(['done', 'doing', 'waiting', 'waiting'])
  expect(states('working')).toEqual(['done', 'doing', 'waiting', 'waiting'])
  expect(applyTurn([st('a', 'done'), st('b', 'blocked'), st('c', 'waiting')], 'yourTurn').map(stage => stage.state)).toEqual(['done', 'blocked', 'waiting'])
})

test('your-turn T4 새 색은 지금 쓰는 색들과 다르고, 단계 점과 진행 막대에 쓰인다', () => {
  expect([NODE_COLOR.done, NODE_COLOR.doing, NODE_COLOR.blocked, NODE_COLOR.waiting]).toEqual(['#3fb950', '#e3b341', '#f85149', '#6e7681'])
  // 초록 · 노랑 · 빨강 · 회색 둘, 그리고 '일하는 중' 글의 파랑
  expect(['#3fb950', '#e3b341', '#f85149', '#6e7681', '#8b949e', '#4f8cff']).not.toContain(NODE_COLOR.yourTurn)
  expect(nodeIconSvg('yourTurn', 'waiting')).toContain(`fill="${NODE_COLOR.yourTurn}"`)
  expect(barColor([st('a', 'done'), st('b', 'yourTurn')], [])).toBe(NODE_COLOR.yourTurn)
  expect(barColor([st('a', 'done'), st('b', 'doing')], [])).toBe('#e3b341')
  expect(barColor([st('a', 'yourTurn')], [{ kind: 'test', title: '', detail: '' }])).toBe('#f85149')
})

test('your-turn T5 윗줄과 다음 할 일이 사용자 차례와 배경 작업 기다림을 말한다', () => {
  const doing = [st('a', 'done'), st('b', 'doing'), st('c', 'waiting')]
  const yours = applyTurn(doing, 'yourTurn')

  expect(headline(yours, [], { kind: 'unknown' }, String)).toBe('2단계 사용자 차례 · 막힘 없음 · 남은 시간 추정 불가')
  expect(nextAction('s', 'in_progress', yours, [], 'yourTurn')).toEqual({ text: '사용자 차례 — 대화창에서 이어서 하라고 말해 주세요', command: null })
  expect(headline(doing, [], { kind: 'unknown' }, String)).toBe('2단계 진행 중 · 막힘 없음 · 남은 시간 추정 불가')
  expect(nextAction('s', 'in_progress', doing, [], 'background')).toEqual({ text: '배경 작업을 기다리는 중 — 끝나면 스스로 이어집니다', command: null })
  expect(nextAction('s', 'in_progress', doing, [], 'working')).toEqual({ text: '진행 중 — 기다리면 됩니다', command: null })
  expect(nextAction('s', 'in_progress', doing, [])).toEqual({ text: '진행 중 — 기다리면 됩니다', command: null })
})

test('your-turn T6 차례가 끝나면 사용자 차례, 다시 시작되면 진행 중으로 돌아온다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  turnEngine(on)
  await start($)

  // 막 열린 세션: 이 세션이 차례의 끝을 본 적이 없다 — 지금처럼 진행 중
  const fresh = await drawnText($, ROWS)
  expect(fresh).toContain('2단계 진행 중')
  expect(fresh).not.toContain('사용자 차례')

  await $.turn.start({ text: 'go', turnId: 't1' })
  const working = await drawnText($, ROWS)
  expect(working).toContain('2단계 진행 중')
  expect(working).not.toContain('사용자 차례')
  expect(working).not.toContain(NODE_COLOR.yourTurn)

  await turnEnd($, 'answer', 5_000)
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  expect(await text(ui, /^다음: /)).toBe(YOUR_TURN)
  expect(await text(ui, /^2단계 /)).toBe('2단계 사용자 차례 · 막힘 없음 · 남은 시간 추정 불가')
  expect(await text(ui, /지금 여기$/)).toBe('사용자 차례  ◀ 지금 여기')
  await ui.unmount()
  expect(await drawnText($, ROWS)).toContain(`"backgroundColor":"${NODE_COLOR.yourTurn}"`)

  await $.turn.start({ text: '이어서 해', turnId: 't2' })
  const again = await drawnText($, ROWS)
  expect(again).toContain('2단계 진행 중')
  expect(again).not.toContain('사용자 차례')
  expect(again).not.toContain(NODE_COLOR.yourTurn)
})

test('your-turn T6b 사용자가 멈춘 차례 뒤에도 사용자 차례', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b'] }) })
  turnEngine(on)
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await turnEnd($, 'aborted', 5_000)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^다음: /)).toBe(YOUR_TURN)
  await ui.unmount()
})

test('your-turn T7 빨강 멈춤과 배경 작업은 사용자 차례로 보이지 않는다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  turnEngine(on)
  agentEngine(on)
  const asked: string[] = []
  on('tool.call', async (_, e) => {
    if (e.tool === 'AskUserQuestion') asked.push(await drawnText($, ROWS))

    return { result: {} }
  })
  await start($)

  // (가) 차례가 끝난 뒤 선택 창이 떠 있는 동안: 빨강 그대로
  await $.turn.start({ text: 'go', turnId: 't1' })
  await turnEnd($, 'answer', 5_000)
  await $.tool.call({ tool: 'AskUserQuestion', questions: [{ question: 'X 할까요?', header: 'h', multiSelect: false, options: [{ label: 'a', description: '' }, { label: 'b', description: '' }] }] })
  expect(asked[0]).toContain('답을 기다리는 중')
  expect(asked[0]).toContain('2단계 막힘')
  expect(asked[0]).not.toContain('사용자 차례')

  // (나) 오류로 끝난 차례: 빨강 멈춤
  await $.turn.start({ text: 'go', turnId: 't1' })
  await turnEnd($, 'error', 5_000)
  const halted = await drawnText($, ROWS)
  expect(halted).toContain('멈춤 — 오류')
  expect(halted).not.toContain('사용자 차례')

  // (다) 배경으로 명령을 띄우고 끝난 차례: 노랑 그대로, 글만 배경 작업 기다림
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'sleep 600', run_in_background: true } as never)
  await turnEnd($, 'answer', 5_000)
  const waitingForWork = await $.ui.mount({ ...PANE, surface: ROWS })
  expect(await text(waitingForWork, /^다음: /)).toBe(BACKGROUND)
  expect(await text(waitingForWork, /지금 여기$/)).toBe('진행 중  ◀ 지금 여기')
  await waitingForWork.unmount()
  expect(await drawnText($, ROWS)).not.toContain('사용자 차례')

  // 그 배경 작업이 세션을 깨워 차례가 돌고, 아무것도 남기지 않고 끝나면: 사용자 차례
  await $.turn.start({ text: '<task-notification>done</task-notification>', turnId: 't1' })
  await turnEnd($, 'answer', 5_000)
  const woken = await $.ui.mount({ ...PANE, surface: ROWS })
  expect(await text(woken, /^다음: /)).toBe(YOUR_TURN)
  await woken.unmount()

  // (라) 보조 작업이 도는 채 끝난 차례: 배경 작업 기다림, 그 보조 작업이 끝나면 사용자 차례
  await $.turn.start({ text: 'go', turnId: 't1' })
  await spawn($, '둘러보기')
  await turnEnd($, 'answer', 5_000)
  const withAgent = await $.ui.mount({ ...PANE, surface: ROWS })
  expect(await text(withAgent, /^다음: /)).toBe(BACKGROUND)
  await withAgent.unmount()
  await $.turn.complete({ turnId: 'a1', answer: '', durationMs: 1, isAborted: false, reason: 'answer', agentId: 'ag-둘러보기' } as never)
  const agentDone = await $.ui.mount({ ...PANE, surface: ROWS })
  expect(await text(agentDone, /^다음: /)).toBe(YOUR_TURN)
  await agentDone.unmount()
})

test('your-turn T8 거울 세션도 받은 상태로 사용자 차례 · 배경 작업 기다림을 그린다', async ($, on) => {
  const env = engine(on, {})
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const hostPlan = { slug: 'p', isArchived: false, ...plan({ title: '작업 세션 계획', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) }
  const send = (live: Record<string, unknown>, sentAt: number) =>
    $.session.receive({
      origin: { kind: 'peer' },
      text: envelope(mirrorText({ kind: 'state', body: JSON.stringify({ snapshot: { plans: [hostPlan], cwd: '/host', root: '/host' }, live, sentAt }) })),
    })

  await send({ isWorking: false, turnStartedAt: 0, tool: null, hasEnded: true }, 1)
  expect(await drawnText($)).toContain('2단계 사용자 차례')

  await send({ isWorking: false, turnStartedAt: 0, tool: null, hasEnded: true, background: true }, 2)
  const waitingForWork = await drawnText($)
  expect(waitingForWork).toContain('배경 작업을 기다리는 중')
  expect(waitingForWork).not.toContain('사용자 차례')

  // 새 표시를 모르는 옛 버전의 작업 세션이 보낸 상태: 지금처럼 진행 중
  await send({ isWorking: false, turnStartedAt: 0, tool: null }, 3)
  const old = await drawnText($)
  expect(old).toContain('2단계 진행 중')
  expect(old).not.toContain('사용자 차례')
})

// ── now view: 지금 하는 일 · 뒤에서 도는 일 · 최근 끝난 일 ─────────────────────────

import { applyDone, applyJobEvent, findJob, jobEndOf, jobStartOf, nowBlock, nowLine, progressOf, tailOf } from './model'
import type { DoneEntry, Job, JobBoard } from '../types'

const NO_JOBS: JobBoard = { jobs: [], extra: 0 }
const job = (over: Partial<Job> & { id: string; title: string }): Job => ({ kind: 'command', startedAt: 1_000_000, changedAt: 1_000_000, ...over })
const BG_TEXT = (id: string, path: string) => `Command running in background with ID: ${id}. Output is being written to: ${path}. You will be notified when it completes.`
const NOTICE = (id: string, status: string, summary: string) =>
  `<task-notification>\n<task-id>${id}</task-id>\n<output-file>/tmp/tasks/${id}.output</output-file>\n<status>${status}</status>\n<summary>${summary}</summary>\n</task-notification>`

// A plan with a step in progress, a turn engine, and tool calls that answer like a command sent to the background.
// The publishing tool's answer for a test under nowEngine, which answers every tool call itself (set by artifactBy).
// seen: told of every other tool call there, and may answer it (the call that brings the artifact pane into view).
const ARTIFACT_ANSWER: { by: null | ((input: Record<string, unknown>) => Promise<unknown>); seen: null | ((input: Record<string, unknown>) => unknown) } = { by: null, seen: null }
// the app's own tool that shows a page, and the artifact server's tools (publish · read · list)
const isArtifactTool = (tool: string) => tool === 'Artifact' || tool.startsWith('mcp__claude-artifacts__')
const nowEngine = (on: On, isClockMocked = false) => {
  ARTIFACT_ANSWER.by = null
  ARTIFACT_ANSWER.seen = null
  JOB_OUTPUTS.files = {}
  JOB_OUTPUTS.reads = []
  const outputs = JOB_OUTPUTS.files
  const reads = JOB_OUTPUTS.reads
  const env = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) }, { at: 1_000_000 },{}, isClockMocked)
  turnEngine(on)
  agentEngine(on)
  on('fs.stat', (_, e) => {
    const found = outputs[e.path]

    return found ? ({ value: { kind: 'file', size: found.size ?? found.text.length, mtimeMs: found.mtimeMs, isLink: false } } as never) : { deny: `ENOENT ${e.path}` }
  })
  let serial = 0
  on('tool.call', (_, e) => {
    if (isArtifactTool(e.tool) && ARTIFACT_ANSWER.by) return ARTIFACT_ANSWER.by(e as never) as never
    const told = !isArtifactTool(e.tool) && ARTIFACT_ANSWER.seen ? ARTIFACT_ANSWER.seen(e as never) : undefined
    if (told) return told as never
    const input = e as unknown as Record<string, unknown>
    if (e.tool === 'Bash' && input.run_in_background === true) {
      serial += 1
      const id = `bg${serial}`

      return { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: id }, text: BG_TEXT(id, `/tmp/tasks/${id}.output`) } as never
    }
    if (e.tool.endsWith('run_in_terminal')) return { result: {}, text: '{"tab_id":"c1","cwd":"/work"}' } as never

    return { result: {} }
  })

  return { ...env, outputs, reads }
}

const spoken = ($: Engine, textTyped: string) => $.turn.start({ text: textTyped, turnId: 't1' })

test('now-view T1 뒤의 일이 도는 중에 사용자가 말을 걸어도 사용자 차례가 아니다', async ($, on) => {
  nowEngine(on)
  await start($)
  await spoken($, '측정 돌려 줘')
  await $.tool.call({ tool: 'Bash', command: 'npm run measure', description: '측정 128판', run_in_background: true } as never)
  await turnEnd($, 'answer', 5_000)
  // 그 일이 도는 동안 사용자가 한마디 한다 — 새 턴이 시작되고, 아무것도 뒤로 보내지 않고 끝난다
  await spoken($, '지금 뭐 해?')
  await turnEnd($, 'answer', 2_000)
  const drawn = await drawnText($)
  expect(drawn).not.toContain('사용자 차례')
  expect(drawn).toContain('배경 작업을 기다리는 중')
  expect(drawn).toContain('측정 128판')
})

test('now-view T2 일이 끝나면 목록에서 빠지고, 남은 일이 없으면 사용자 차례다', async ($, on) => {
  nowEngine(on)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await start($)
  await spoken($, '측정 돌려 줘')
  await $.tool.call({ tool: 'Bash', command: 'npm run measure', description: '측정 128판', run_in_background: true } as never)
  await turnEnd($, 'answer', 5_000)
  await spoken($, '지금 뭐 해?')
  await turnEnd($, 'answer', 2_000)
  // 끝 알림이 세션을 깨운다
  await spoken($, NOTICE('bg1', 'completed', 'Background command "측정 128판" completed (exit code 0)'))
  await turnEnd($, 'answer', 2_000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^다음: /)).toBe(YOUR_TURN)
  expect(await text(ui, /측정 128판 끝$/)).toMatch(/^\d{2}:\d{2} 측정 128판 끝$/)
  expect(await text(ui, /^뒤에서 도는 일/)).toBeUndefined()
  await ui.unmount()

  // 실패로 끝난 일은 실패라고 적힌다; 알림이 도는 턴 안으로 들어와도(턴 시작 없이) 끝으로 친다
  await spoken($, '다시 돌려')
  await $.tool.call({ tool: 'Bash', command: 'npm run measure', description: '다시 재기', run_in_background: true } as never)
  await $.prompt.submit({ text: NOTICE('bg2', 'failed', 'Background command "다시 재기" failed (exit code 1)'), wait: false, origin: { kind: 'task-notification' }, turnId: 't1' } as never)
  await turnEnd($, 'answer', 2_000)
  const again = await drawnText($)
  expect(again).toContain('다시 재기 실패')
  expect(again).toContain('사용자 차례')
})

test('now-view T3 뒤에서 도는 일이 일마다 한 줄 — 이름 · 걸린 시간 · 마지막 진행 줄', () => {
  const board: JobBoard = {
    jobs: [
      job({ id: 'a', title: '시험 전체 돌리기', startedAt: 1_000_000 - 95_000, line: '[4/7] 코어 받아 오기 연습 …', done: 4, total: 7 }),
      job({ id: 'b', title: '측정 128판', startedAt: 1_000_000 - 12_000 }),
    ],
    extra: 0,
  }
  const block = nowBlock({ now: { text: 'x', since: null }, board, done: [], at: 1_000_000, offsetMinutes: 0, formatDuration })
  expect(block.jobs.map(row => row.text)).toEqual(['시험 전체 돌리기 · 1분 35초 · [4/7] 코어 받아 오기 연습 …', '측정 128판 · 12초'])
  expect(Math.abs((block.jobs[0]?.ratio ?? 0) - 4 / 7) < 1e-9).toBe(true)
  expect(block.jobs[1]?.ratio).toBeNull()
  // 설명 글이 없는 명령은 명령의 앞 60자가 이름
  const long = `npm run ${'x'.repeat(80)}`
  const started = jobStartOf('Bash', { command: long, run_in_background: true }, { result: { backgroundTaskId: 'z' }, text: '' }, 5)
  expect(started?.title).toBe(`${long.slice(0, 59)}…`)
  expect(jobStartOf('Bash', { command: 'ls' }, { result: {}, text: '' }, 5)).toBeNull()
  // 시간 제한으로 뒤로 넘어간 명령도 뒤의 일이다
  expect(jobStartOf('Bash', { command: 'sleep 999', description: '오래 걸림' }, { result: { backgroundTaskId: 'k' }, text: BG_TEXT('k', '/tmp/k.output') }, 5)).toEqual(
    job({ id: 'k', title: '오래 걸림', startedAt: 5, changedAt: 5, output: '/tmp/k.output' }),
  )
})

test('now-view T4 진행 막대 — 한 것 / 전체 꼴을 읽는다', () => {
  expect(progressOf('끝난 판: 10 / 64')).toEqual({ line: '끝난 판: 10 / 64', done: 10, total: 64 })
  expect(progressOf('[4/7] 이름 … 통과 (257초)')).toMatchObject({ done: 4, total: 7 })
  expect(progressOf('Progress 45%')).toMatchObject({ done: 45, total: 100 })
  expect(progressOf('그냥 글')).toEqual({ line: '그냥 글' })
  expect(progressOf('0 / 0')).toEqual({ line: '0 / 0' })
  expect(progressOf('9 / 7')).toEqual({ line: '9 / 7' })
  expect(progressOf('')).toEqual({ line: '' })
  expect(progressOf('앞 줄 1/9\n\n마지막 줄 2/9\n\n')).toMatchObject({ line: '마지막 줄 2/9', done: 2, total: 9 })
})

test('now-view T5 지금 하는 일 — 앱의 할 일 목록에서 하는 중인 항목과 시작 시각', async ($, on) => {
  const PLAN_TOOL = 'mcp__ccd_turn__update_plan'
  const items = [
    { content: '코드 읽기', status: 'in_progress' },
    { content: '시험 쓰기', status: 'pending' },
    { content: '고치기', status: 'pending' },
  ]
  const first = applyTaskEvent([], PLAN_TOOL, { items }, 100)
  expect(first.map(task => `${task.subject}:${task.status}`)).toEqual(['코드 읽기:in_progress', '시험 쓰기:pending', '고치기:pending'])
  expect(first[0]?.at).toBe(100)
  const second = applyTaskEvent(first, PLAN_TOOL, { advance: true }, 200)
  expect(second.map(task => task.status)).toEqual(['completed', 'in_progress', 'pending'])
  expect(second[1]?.at).toBe(200)
  const third = applyTaskEvent(second, PLAN_TOOL, { done: [2], start: 3 }, 300)
  expect(third.map(task => task.status)).toEqual(['completed', 'completed', 'in_progress'])
  expect(third[2]?.at).toBe(300)
  // 못 읽는 꼴은 지금 값을 그대로 둔다
  expect(applyTaskEvent(third, PLAN_TOOL, { items: 'x' }, 400)).toEqual(third)
  const working = { step: null, tool: null, jobs: [], extra: 0, isWorking: true, turnStartedAt: 50 }
  expect(nowLine({ ...working, tasks: first })).toEqual({ text: '코드 읽기', since: 100 })
  expect(nowLine({ ...working, tasks: second })).toEqual({ text: '시험 쓰기', since: 200 })
  expect(nowLine({ ...working, tasks: third })).toEqual({ text: '고치기', since: 300 })

  // 화면: 앱의 할 일 도구를 부르면 지금 하는 일과 끝난 일에 실린다
  nowEngine(on)
  await start($)
  await spoken($, '고쳐 줘')
  await $.tool.call({ tool: PLAN_TOOL, items } as never)
  await $.tool.call({ tool: PLAN_TOOL, advance: true } as never)
  const drawn = await drawnText($)
  expect(drawn).toContain('시험 쓰기')
  expect(drawn).toContain('코드 읽기 끝')
  expect(drawn).toContain('할 일 1/3')
})

test('now-view T6 지금 하는 일 — 재료를 차례로 본다', () => {
  const tasks = [{ id: '1', subject: '시험 쓰기', status: 'in_progress' as const, at: 7 }]
  const step = { number: 3, name: '진행 줄을 읽는다' }
  const tool = { name: 'Bash', target: '시험 전체 돌리기', startedAt: 9 }
  const base = { tasks: [], step: null, tool: null, jobs: [] as Job[], extra: 0, isWorking: true, turnStartedAt: 5 }
  expect(nowLine({ ...base, tasks })).toEqual({ text: '시험 쓰기', since: 7 })
  expect(nowLine({ ...base, step })).toEqual({ text: '3단계 — 진행 줄을 읽는다', since: 5 })
  expect(nowLine({ ...base, tool })).toEqual({ text: '시험 전체 돌리기', since: 9 })
  expect(nowLine({ ...base, isWorking: false, jobs: [job({ id: 'a', title: '측정 128판', startedAt: 3 })] })).toEqual({ text: '뒤에서 도는 일을 기다리는 중 — 측정 128판', since: 3 })
  expect(nowLine(base)).toEqual({ text: '결과를 읽거나 다음을 정하는 중', since: 5 })
  // 함께 있으면 할 일 목록이 이긴다; 턴이 끝났고 도는 일이 있으면 기다림이 이긴다
  expect(nowLine({ ...base, tasks, step, tool }).text).toBe('시험 쓰기')
  expect(nowLine({ ...base, tasks, isWorking: false, jobs: [job({ id: 'a', title: '가' }), job({ id: 'b', title: '나' })] }).text).toBe('뒤에서 도는 일을 기다리는 중 — 가 외 1개')
  expect(nowLine({ ...base, isWorking: false })).toEqual({ text: '사용자의 말을 기다리는 중', since: null })
})

test('now-view T7 최근 끝난 일 — 시각과 함께 최근 5개, 실패는 실패라고', () => {
  const at = (minute: number) => Date.UTC(2026, 10, 16, 10, minute)
  let done: DoneEntry[] = []
  ;[46, 47, 56, 58, 59, 62, 65].forEach((minute, i) => {
    done = applyDone(done, { at: at(minute), text: i === 5 ? '여섯째 실패' : `일 ${i + 1} 끝`, isOk: i !== 5 })
  })
  expect(done).toHaveLength(5)
  const block = nowBlock({ now: { text: 'x', since: null }, board: NO_JOBS, done, at: at(70), offsetMinutes: 0, formatDuration })
  expect(block.done).toEqual(['10:56 일 3 끝', '10:58 일 4 끝', '10:59 일 5 끝', '11:02 여섯째 실패', '11:05 일 7 끝'])
  expect(block.done.filter(line => line.includes('실패'))).toHaveLength(1)
  // 사람의 시계로 적는다(서울: +540분)
  expect(nowBlock({ now: { text: 'x', since: at(46) }, board: NO_JOBS, done: [], at: at(70), offsetMinutes: 540, formatDuration }).now).toBe('x (19:46부터)')
})

test('now-view T8 터미널 탭에서 시작한 명령도 뒤에서 도는 일이다', async ($, on) => {
  nowEngine(on)
  await start($)
  await spoken($, '검사 돌려')
  await $.tool.call({ tool: 'mcp__terminal__run_in_terminal', command: 'bash remaining.sh', title: '남은 검사 7개' } as never)
  await turnEnd($, 'answer', 3_000)
  const running = await drawnText($)
  expect(running).toContain('남은 검사 7개')
  expect(running).toContain('터미널 탭')
  expect(running).not.toContain('사용자 차례')
  await spoken($, '멈춰')
  await $.tool.call({ tool: 'mcp__terminal__stop_terminal_tab', tab_id: 'c1' } as never)
  await turnEnd($, 'answer', 1_000)
  const stopped = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(stopped, /^뒤에서 도는 일/)).toBeUndefined()
  expect(await text(stopped, /남은 검사 7개 멈춤$/)).toBeDefined()
  await stopped.unmount()
})

test('now-view T10 다른 기기에서 보는 화면에도 뒤에서 도는 일과 끝난 일이 보인다', async ($, on) => {
  const env = engine(on, {})
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const hostPlan = { slug: 'p', isArchived: false, ...plan({ title: '작업 세션 계획', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) }
  const jobs: JobBoard = { jobs: [job({ id: 'bg1', title: '측정 128판', line: '끝난 판: 10 / 64', done: 10, total: 64 })], extra: 0 }
  const doneLog: DoneEntry[] = [{ at: 1_000_000, text: '일 1 끝', isOk: true }, { at: 1_000_000, text: '일 2 실패', isOk: false }]
  await $.session.receive({
    origin: { kind: 'peer' },
    text: envelope(
      mirrorText({
        kind: 'state',
        body: JSON.stringify({
          snapshot: { plans: [hostPlan], cwd: '/host', root: '/host' },
          live: { isWorking: false, turnStartedAt: 0, tool: null, hasEnded: true },
          jobs,
          doneLog,
          sentAt: 1,
        }),
      }),
    ),
  })
  const drawn = await drawnText($)
  // 0.2.29+ — '지금 하는 일' 한 줄은 그리지 않는다(단계 상세의 '지금 진행'이 맡는다). 뒤에서 도는 일과 그 진행은 그대로.
  expect(drawn).not.toContain('지금 하는 일')
  expect(drawn).toContain('측정 128판')
  expect(drawn).toContain('끝난 판: 10 / 64')
  expect(drawn).toContain('일 1 끝')
  expect(drawn).toContain('일 2 실패')
  expect(drawn).not.toContain('사용자 차례')
})

test('now-view T10b 거울로 보내는 글에 출력 파일 위치는 없다', async ($, on) => {
  const env = nowEngine(on)
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_host' })
  await start($)
  await $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'hello', address: 'session_viewer' })) })
  await spoken($, '측정 돌려 줘')
  await $.tool.call({ tool: 'Bash', command: 'npm run measure', description: '측정 128판', run_in_background: true } as never)
  await turnEnd($, 'answer', 5_000)
  await $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'hello', address: 'session_viewer2' })) })
  const wire = env.sent.map(one => one.text).join('\n')
  expect(wire).toContain('측정 128판')
  expect(wire).not.toContain('/tmp/tasks/')
})

test('now-view T11 진행 줄은 한 줄 · 120자, 제어 문자 없음', () => {
  const long = progressOf('가'.repeat(300))
  expect(long.line.length).toBe(120)
  expect(long.line.endsWith('…')).toBe(true)
  expect(progressOf('\u001b[32m통과\u001b[0m 3/9').line).toBe('통과 3/9')
  expect(progressOf('\r 10/64\r 11/64')).toEqual({ line: '11/64', done: 11, total: 64 })
  expect(/[\u0000-\u001f]/.test(progressOf('a\tb\u0007c\r\n').line)).toBe(false)
})

test('now-view T12 읽는 양 — 끝부분만 읽고, 도는 일은 여덟 개까지 기억한다', async ($, on) => {
  // 끝부분만: 큰 글에서도 끝 4천 자만 남긴다
  const big = `${'줄\n'.repeat(100_000)}끝난 판: 10 / 64\n`
  expect(tailOf(big).length).toBeLessThanOrEqual(4000)
  expect(progressOf(tailOf(big))).toMatchObject({ done: 10, total: 64 })
  // 여덟이 모두 도는 중이면 아홉째는 세기만 한다
  let board = NO_JOBS
  for (let i = 1; i <= 9; i += 1) board = applyJobEvent(board, { kind: 'start', job: job({ id: `j${i}`, title: `일 ${i}` }) })
  expect(board.jobs).toHaveLength(8)
  expect(board.extra).toBe(1)
  const block = nowBlock({ now: { text: 'x', since: null }, board, done: [], at: 1_000_000, offsetMinutes: 0, formatDuration })
  expect(block.jobs.at(-1)?.text).toBe('외 1개')
  // 모르는 이름표의 끝 알림은 세어 둔 것부터 줄인다
  expect(applyJobEvent(board, { kind: 'end', id: 'unknown' }).extra).toBe(0)
  // 같은 이름표로 두 번 시작해도 한 줄
  expect(applyJobEvent(applyJobEvent(NO_JOBS, { kind: 'start', job: job({ id: 'a', title: '가' }) }), { kind: 'start', job: job({ id: 'a', title: '가' }) }).jobs).toHaveLength(1)

  // 화면: 출력 파일이 바뀌었을 때만 읽고, 큰 파일은 통째로 읽지 않는다
  const clock = mock.clock(on, { now: 1_000_000 })
  const env = nowEngine(on, true)
  env.outputs['/tmp/tasks/bg1.output'] = { text: '끝난 판: 10 / 64\n', mtimeMs: 1 }
  env.outputs['/tmp/tasks/bg2.output'] = { text: 'x', mtimeMs: 1, size: 9_000_000 }
  env.proc.stdout = '끝난 판: 3 / 9\n'
  await start($)
  await spoken($, '둘 다 돌려')
  await $.tool.call({ tool: 'Bash', command: 'a', description: '작은 출력', run_in_background: true } as never)
  await $.tool.call({ tool: 'Bash', command: 'b', description: '큰 출력', run_in_background: true } as never)
  await turnEnd($, 'answer', 1_000)
  await clock.advance(3000)
  const drawn = await drawnText($)
  expect(drawn).toContain('끝난 판: 10 / 64')
  expect(drawn).toContain('끝난 판: 3 / 9')
  expect(env.reads).toEqual(['/tmp/tasks/bg1.output'])
  expect(env.processes.some(argv => argv[0] === 'tail' && argv.at(-1) === '/tmp/tasks/bg2.output')).toBe(true)
  // 바뀌지 않았으면 다시 읽지 않는다
  await clock.advance(3000)
  expect(env.reads).toHaveLength(1)
})

test('now-view T13 끝났는지 모르면 끝났다고 그리지 않는다', () => {
  const quiet = job({ id: 'a', title: '조용한 일', output: '/tmp/a.output', startedAt: 0, changedAt: 0 })
  const block = nowBlock({ now: { text: 'x', since: null }, board: { jobs: [quiet], extra: 0 }, done: [], at: 5 * 60_000 + 1, offsetMinutes: 0, formatDuration })
  expect(block.jobs[0]?.isStale).toBe(true)
  expect(block.jobs[0]?.text).toContain('끝난 듯')
  expect(block.done).toEqual([])
  // 출력 파일이 없는 일(터미널 탭)은 조용해도 끝난 듯이 아니다
  const tab = nowBlock({ now: { text: 'x', since: null }, board: { jobs: [job({ id: 'tab:c1', title: '탭', kind: 'terminal', startedAt: 0, changedAt: 0 })], extra: 0 }, done: [], at: 10 * 60_000, offsetMinutes: 0, formatDuration })
  expect(tab.jobs[0]?.isStale).toBe(false)
  // 끝난 듯이어도 차례는 사용자에게 넘어가지 않는다
  expect(turnStateOf({ isWorking: false, hasEnded: true, blocks: [], agents: 0, background: false, jobs: 1 })).toBe('background')
})

test('now-view T14 순수 단계 — 같은 입력 같은 출력, 입력을 바꾸지 않는다', () => {
  const board: JobBoard = { jobs: [job({ id: 'a', title: '가' })], extra: 0 }
  const frozen = JSON.stringify(board)
  const done: DoneEntry[] = [{ at: 1, text: '일 끝', isOk: true }]
  const doneFrozen = JSON.stringify(done)
  const twice = <T,>(run: () => T) => expect(JSON.stringify(run())).toBe(JSON.stringify(run()))
  twice(() => jobStartOf('Bash', { command: 'x', run_in_background: true }, { result: { backgroundTaskId: 'q' }, text: '' }, 1))
  twice(() => jobEndOf({ text: NOTICE('a', 'completed', 'done (exit code 0)') }))
  twice(() => applyJobEvent(board, { kind: 'progress', id: 'a', line: '1/2', done: 1, total: 2, at: 9 }))
  twice(() => applyJobEvent(board, { kind: 'end', id: 'a' }))
  twice(() => applyDone(done, { at: 2, text: '둘 끝', isOk: true }))
  twice(() => progressOf('3 / 4'))
  twice(() => nowLine({ tasks: [], step: null, tool: null, jobs: board.jobs, extra: 0, isWorking: false, turnStartedAt: 0 }))
  twice(() => nowBlock({ now: { text: 'x', since: 1 }, board, done, at: 99, offsetMinutes: 0, formatDuration }))
  expect(JSON.stringify(board)).toBe(frozen)
  expect(JSON.stringify(done)).toBe(doneFrozen)
  // 끝 알림 읽기
  expect(jobEndOf({ text: NOTICE('a', 'completed', 'x completed (exit code 0)') })).toEqual({ id: 'a', how: 'done' })
  expect(jobEndOf({ text: NOTICE('a', 'failed', 'x failed (exit code 2)') })).toEqual({ id: 'a', how: 'failed' })
  expect(jobEndOf({ text: NOTICE('a', 'killed', 'x was stopped') })).toEqual({ id: 'a', how: 'stopped' })
  expect(jobEndOf({ text: '<task-notification>done</task-notification>' })).toEqual({ id: null, how: 'done' })
  expect(jobEndOf({ text: '그냥 한 말' })).toBeNull()
  expect(jobEndOf({ tool: 'TaskStop', input: { task_id: 'a' } })).toEqual({ id: 'a', how: 'stopped' })
  expect(jobEndOf({ tool: 'Read', input: {} })).toBeNull()
  expect(findJob(board, null)?.id).toBe('a')
  expect(findJob(board, 'nope')).toBeUndefined()
})

// ── mirror-no-reask: 보는 세션은 스스로 다시 묻지 않고, 사람이 '다시 요청'을 누른다 ───────────

import { isMirrorAskDue, mirrorLineText } from './model'

test('mirror-no-reask T2 다시 요청 버튼은 누를 때 한 번 묻는다', async ($, on) => {
  const env = engine(on, {})
  env.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  expect(env.sent).toHaveLength(1)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Button', key: 'mirror-ask' }))?.text).toBe('다시 요청')
  await ui.press({ key: 'mirror-ask' })
  expect(env.sent).toHaveLength(2)
  expect(env.sent[1]?.text).toBe('SCV-MIRROR HELLO session_viewer')
  expect(env.toasts.filter(toast => toast.includes('다시 요청했습니다'))).toHaveLength(1)
  // 못 보냈으면 못 보냈다고 알린다
  env.delivery.isDelivered = false
  await ui.press({ key: 'mirror-ask' })
  expect(env.toasts.some(toast => toast.includes('보내지 못했습니다'))).toBe(true)
  await ui.unmount()
})

test('mirror-no-reask T3 10분 넘게 받지 못했으면 거울 줄이 그 사실을 말한다', () => {
  const base = { host: 'session_host', name: '작업 세션', formatDuration }
  expect(mirrorLineText({ ...base, receivedAt: 1_000_000, at: 1_030_000 })).toBe('거울: 작업 세션 (session_host) · 30초 전 받음')
  expect(mirrorLineText({ ...base, receivedAt: 1_000_000, at: 1_000_000 + 11 * 60_000 })).toBe(
    '거울: 작업 세션 (session_host) · 11분 0초 전 받음 · 10분 넘게 소식 없음(쉬는 중이거나 끊김)',
  )
  expect(mirrorLineText({ ...base, receivedAt: 0, at: 1_000_000 + 11 * 60_000 })).toBe('거울: 작업 세션 (session_host) · 상태를 기다리는 중')
  expect(mirrorLineText({ host: 'session_host', receivedAt: 1_000_000, at: 1_001_000, formatDuration })).toBe('거울: session_host · 1초 전 받음')
})

test('mirror-no-reask T4 스스로 묻는 것은 상태를 못 받은 동안 주소가 달라졌을 때뿐이다', () => {
  expect(isMirrorAskDue({ at: 1_000_000, from: 'a' }, 'a')).toBe(false)
  expect(isMirrorAskDue({ at: 0, from: 'a' }, 'a')).toBe(false)
  expect(isMirrorAskDue({ at: 0, from: 'a' }, 'b')).toBe(true)
  expect(isMirrorAskDue({ at: 1_000_000, from: 'a' }, 'b')).toBe(false)
})

// ── parallel-steps plan ──────────────────────────────────────────────────────

const statesOf = (steps: string[], reported: { step: number; state: 'doing' | 'done' | 'blocked' }[], extra = '') => {
  const file = plan({ title: 'p', status: 'in_progress', steps })
  const parsed = parsePlan({ slug: 'a', ...file, planText: file.planText + extra })

  return deriveStages(mergeMarks(parsed, reported.map(one => ({ plan: 'a', note: '', at: 0, ...one })))).stages.map(stage => stage.state)
}

test('parallel-steps T1 두 단계의 시작을 차례로 알리면 둘 다 진행 중이다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  await signal($, 1, 'done')
  const second = await signal($, 2, 'doing')
  const fourth = await signal($, 4, 'doing')
  expect(second.deny).toBeUndefined()
  expect(fourth.deny).toBeUndefined()
  expect(String(fourth.result)).toContain('진행 중: 2 · 4단계')

  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  expect(await text(ui, /^완료 \d/)).toBe('완료 1 · 진행 2 · 막힘 0 · 대기 2 — 단계를 누르면 자세히')
  expect(String(await text(ui, /단계 진행 중 · 막힘/)).startsWith('2 · 4단계 진행 중')).toBe(true)
  expect((await ui.findAll({ type: 'Text', text: /지금 여기/ })).length).toBe(2)
  await ui.unmount()
})

test('parallel-steps T2 한 단계가 끝나도 다른 단계는 진행 중으로 남는다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  await signal($, 1, 'done')
  await signal($, 2, 'doing')
  await signal($, 4, 'doing')
  const ended = await signal($, 2, 'done')
  expect(String(ended.result)).toContain('2/5')
  expect(String(ended.result)).toContain('진행 중: 4단계')

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^완료 \d/)).toBe('완료 2 · 진행 1 · 막힘 0 · 대기 2 — 단계를 누르면 자세히')
  await ui.unmount()

  const reported = [
    { step: 1, state: 'done' as const },
    { step: 2, state: 'done' as const },
    { step: 4, state: 'doing' as const },
  ]
  expect(statesOf(FIVE, reported)).toEqual(['done', 'done', 'waiting', 'doing', 'waiting'])
  // 알린 진행이 없어지면 첫 단계 규칙이 돌아온다
  expect(statesOf(FIVE, [...reported.slice(0, 2), { step: 4, state: 'done' }])).toEqual(['done', 'done', 'doing', 'done', 'waiting'])
})

test('parallel-steps T3 이미 끝난 단계에 시작 · 막힘을 보내면 거절한다', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  await signal($, 1, 'done')

  expect((await signal($, 1, 'doing')).deny).toContain('1단계는 이미 끝났습니다')
  expect((await signal($, 1, 'blocked', '이유')).deny).toContain('1단계는 이미 끝났습니다')
  expect(store.get('signals:/work')).toEqual([{ plan: 'a', step: 1, state: 'done', note: '', at: 1_000_000, by: 'local-id', name: 'a', total: 5, evidence: { files: [], output: DONE_OUTPUT } }])
})

test('parallel-steps T4 뒤 단계의 막힘도 받는다 — 진행 중인 다른 단계는 그대로', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  await signal($, 1, 'done')
  await signal($, 2, 'doing')
  await signal($, 4, 'doing')
  expect((await signal($, 4, 'blocked', '시험 실패')).deny).toBeUndefined()

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(String(await text(ui, /단계 막힘 · /)).startsWith('4단계 막힘 · 2단계 진행 중')).toBe(true)
  expect(await text(ui, /시험 실패/)).toBe('d — 시험 실패')
  await ui.unmount()
  expect(
    statesOf(FIVE, [
      { step: 1, state: 'done' },
      { step: 2, state: 'doing' },
      { step: 4, state: 'blocked' },
    ]),
  ).toEqual(['done', 'doing', 'waiting', 'blocked', 'waiting'])
})

test('parallel-steps T5 손으로 남은 표시는 뒤 단계를 열지 않는다 — 알린 단계만 연다', () => {
  expect(statesOf(['[x] a', 'b', '[~] c'], [])).toEqual(['done', 'doing', 'waiting'])
  expect(statesOf(['[x] a', 'b', 'c'], [{ step: 3, state: 'doing' }])).toEqual(['done', 'waiting', 'doing'])
  expect(statesOf(['[x] a', 'b', 'c'], [], '\n## 변경 이력\n\n- **2026-11-16 진행** — 3단계 시작: 먼저 함\n')).toEqual(['done', 'waiting', 'doing'])
})

test('parallel-steps T6 맨 위 한 줄은 이어진 번호를 줄여 말한다', () => {
  const line = (doing: number[], total = 14) =>
    headline(
      Array.from({ length: total }, (_, i) => st(`s${i + 1}`, doing.includes(i + 1) ? 'doing' : i + 1 < Math.min(...doing, total + 1) ? 'done' : 'waiting')),
      [],
      { kind: 'unknown' },
      String,
    )
  expect(line([5]).startsWith('5단계 진행 중 · ')).toBe(true)
  expect(line([5, 6]).startsWith('5 · 6단계 진행 중 · ')).toBe(true)
  expect(line([6, 7, 8, 9, 10, 11, 12, 13]).startsWith('6~13단계 진행 중 · ')).toBe(true)
  expect(line([2, 4, 5, 6]).startsWith('2 · 4~6단계 진행 중 · ')).toBe(true)
  expect(headline([st('a', 'waiting'), st('b', 'waiting')], [], { kind: 'unknown' }, String).startsWith('시작 전 · ')).toBe(true)
  expect(activeSteps([st('a', 'done'), st('b', 'doing'), st('c', 'waiting'), st('d', 'blocked'), st('e', 'doing')])).toEqual([
    { state: 'blocked', steps: [4] },
    { state: 'doing', steps: [2, 5] },
  ])
})

test('parallel-steps T7 작업은 가장 늦게 시작해 아직 끝나지 않은 단계에 적힌다', () => {
  const last = (list: { plan: string; step: number }[]) => list[list.length - 1]?.step
  const first = nextStarted([], { plan: 'a', step: 2, state: 'doing' })
  const second = nextStarted(first, { plan: 'a', step: 4, state: 'doing' })
  const third = nextStarted(second, { plan: 'a', step: 4, state: 'done' })
  const fourth = nextStarted(third, { plan: 'a', step: 2, state: 'blocked' })
  expect([last(first), last(second), last(third), last(fourth)]).toEqual([2, 4, 2, undefined])
  expect(nextStarted(second, { plan: 'a', step: 2, state: 'doing' })).toEqual([
    { plan: 'a', step: 4 },
    { plan: 'a', step: 2 },
  ])
})

test('parallel-steps T8 사용자 차례 · 답 기다림은 진행 중인 단계 모두에 덧칠된다', () => {
  const stages = [st('a', 'done'), st('b', 'doing'), st('c', 'waiting'), st('d', 'doing')]
  expect(applyTurn(stages, 'yourTurn').map(stage => stage.state)).toEqual(['done', 'yourTurn', 'waiting', 'yourTurn'])
  expect(applyBlocks(stages, [{ kind: 'waiting', title: '', detail: '' }]).map(stage => stage.state)).toEqual(['done', 'blocked', 'waiting', 'blocked'])
})

// ── step evidence: '끝'에는 증거 · 누르면 증거와 실제 진행 (계획 20261117-wookiya1364-checks-not-comments 4단계) ─────────
import { backgroundSteps, bigIndexOf, doingWord, evidenceKind, isBackgroundSignal, isDrawable, judgeEvidence, liveOf, proofView, signalAnswer, turnPicture } from './model'

// Three steps: the first names the pure functions it builds; the other two name none, so they have a screen to show.
const MIXED = ['순수부 만들기 — `fa`, `fb`', '화면 그리기', '훈련 돌리기']
const NOT_VISIBLE = '증거는 눈으로 볼 수 있는 것만 받습니다 — 화면 사진 · 영상 · 차트(이미지 · html)를 붙이세요. 소스코드와 글 파일은 증거가 아닙니다'
const NEEDS_SCREEN = '이 단계는 보여 줄 화면이 필요합니다 — 화면 사진 · 영상 · 차트를 evidence 로 붙이세요'

type FakeFile = { text?: string; base64?: string; mtimeMs: number; size?: number; real?: string }

// The project's files a step sends as evidence or as its log, answered by stat and read; the project root is /work.
const evidenceFiles = (on: Parameters<TestBody>[1], files: Record<string, FakeFile>) => {
  on('fs.stat', (_, e) => {
    if (e.path === '/work') return { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false, realPath: '/work' } } as never
    const found = files[e.path]
    if (!found) return { deny: `ENOENT ${e.path}` }

    return { value: { kind: 'file', size: found.size ?? (found.text ?? found.base64 ?? '').length, mtimeMs: found.mtimeMs, isLink: false, realPath: found.real ?? e.path } } as never
  })
  for (const [path, found] of Object.entries(files)) {
    JOB_OUTPUTS.files[path] = { text: found.text ?? '', mtimeMs: found.mtimeMs, base64: found.base64, size: found.size ?? (found.text ?? found.base64 ?? '').length }
  }
}

const doneWith = ($: Engine, step: number, extra: Record<string, unknown>) =>
  $.tool.call({ tool: STEP_TOOL, plan: 'a', step, state: 'done', ...extra } as never) as Promise<{ deny?: string; result?: unknown }>
const doingWith = ($: Engine, step: number, extra: Record<string, unknown> = {}) =>
  $.tool.call({ tool: STEP_TOOL, plan: 'a', step, state: 'doing', ...extra } as never) as Promise<{ deny?: string; result?: unknown }>
const lastState = (store: Map<string, unknown>, step: number) =>
  ((store.get('signals:/work') as { step: number; state: string }[] | undefined) ?? []).filter(one => one.step === step).pop()?.state

test('step-evidence T11 함수도 그림도 없는 단계의 끝은 거절하고 단계는 진행 중 그대로 — 명령 출력만으로도 못 끝낸다', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: MIXED }) })
  evidenceFiles(on, {})
  await start($)
  await doingWith($, 2)
  const bare = await doneWith($, 2, {})
  const outputOnly = await doneWith($, 2, { output: '통과 21 · 실패 0' })
  expect(bare.deny).toContain(NEEDS_SCREEN)
  expect(outputOnly.deny).toContain(NEEDS_SCREEN)
  expect(outputOnly.deny).toContain('output 만으로는 끝낼 수 없습니다')
  expect(lastState(store, 2)).toBe('doing')
  // 순수 판정: 함수 이름도 파일도 없으면 거절, 출력이 있어도 같다
  const refused = judgeEvidence([], undefined, [], undefined, [])
  expect(!refused.isOk && refused.reason.startsWith(NEEDS_SCREEN)).toBe(true)
  expect(judgeEvidence([], '통과', [], undefined).isOk).toBe(false)
})

test('step-evidence T12 단계 시작 전에 생긴 파일은 받지 않고, 시작 뒤 파일은 받는다', async ($, on) => {
  const { store, clock } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  evidenceFiles(on, { '/work/old.png': { base64: 'AA', mtimeMs: 500_000 }, '/work/new.png': { base64: 'AA', mtimeMs: 1_500_000 } })
  await start($)
  await doingWith($, 2)
  clock.at = 2_000_000
  expect((await doneWith($, 2, { evidence: ['old.png'] })).deny).toContain('단계 시작 전에 생긴 파일입니다(옛 파일): old.png')
  expect((await doneWith($, 2, { evidence: ['new.png'] })).deny).toBeUndefined()
  expect(lastState(store, 2)).toBe('done')
})

test('step-evidence T13 프로젝트 밖 · 없는 파일은 이유를 달리해 거절한다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  evidenceFiles(on, { '/etc/shot.png': { base64: 'AA', mtimeMs: 9_000_000 }, '/work/link.png': { base64: 'AA', mtimeMs: 9_000_000, real: '/tmp/elsewhere.png' } })
  await start($)
  await doingWith($, 1)
  const outside = await doneWith($, 1, { evidence: ['/etc/shot.png'] })
  const linked = await doneWith($, 1, { evidence: ['link.png'] })
  const missing = await doneWith($, 1, { evidence: ['missing.png'] })
  expect(outside.deny).toContain('프로젝트 밖 파일은 증거로 받지 않습니다: /etc/shot.png')
  expect(linked.deny).toContain('프로젝트 밖 파일은 증거로 받지 않습니다: link.png')
  expect(missing.deny).toContain('증거 파일이 없습니다: missing.png')
  expect(outside.deny).not.toBe(missing.deny)
})

test('step-evidence T14 함수가 있는 단계는 파일 없이 끝난다 — 함수 목록이 증거, 명령 출력은 함께 보일 뿐', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: MIXED }) })
  evidenceFiles(on, {})
  await start($)
  await doingWith($, 1)
  expect((await doneWith($, 1, {})).deny).toBeUndefined()
  expect(lastState(store, 1)).toBe('done')
  expect((store.get('signals:/work') as { evidence?: unknown }[])[0]?.evidence).toEqual({ files: [] })
  // The finished step's proof names its functions, not a missing file.
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  await ui.press({ key: 'step-1' })
  expect(await text(ui, /^화면이 없는 단계/)).toBe('화면이 없는 단계 — 순수 함수 2개가 증거입니다: fa · fb')
  expect(await text(ui, /^증거 없음/)).toBeUndefined()
  await ui.unmount()
  // 순수 판정: 함수 이름이 있으면 파일 없이 통과하고, 출력은 끝부분 1200자만 남는다
  expect(judgeEvidence([], undefined, [], undefined, ['fa'])).toEqual({ isOk: true, evidence: { files: [] } })
  const kept = judgeEvidence([], 'x'.repeat(2000), [], undefined, ['fa'])
  expect(kept.isOk && kept.evidence.output?.length).toBe(1200)
  expect(judgeEvidence([], '   ', [], undefined, ['fa'])).toEqual({ isOk: true, evidence: { files: [] } })
})

test('step-evidence T15 끝난 단계를 누르면 그림과 출력이 보이고, 영상 · html · pdf 는 여는 버튼이다', async ($, on) => {
  const { clock, processes } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: MIXED }) })
  evidenceFiles(on, {
    '/work/shot.png': { base64: 'iVBORw0KGgo=', mtimeMs: 1_200_000 },
    '/work/run.mp4': { base64: 'AAAA', mtimeMs: 1_200_000 },
    '/work/chart.html': { text: '<h1>정확도 0.91</h1>', mtimeMs: 1_200_000 },
    '/work/report.pdf': { base64: 'JVBERi0=', mtimeMs: 1_200_000 },
  })
  await start($)
  await doingWith($, 2)
  clock.at = 1_300_000
  expect((await doneWith($, 2, { evidence: ['shot.png', 'run.mp4', 'chart.html', 'report.pdf'], output: '통과 21 · 실패 0' })).deny).toBeUndefined()
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  await ui.press({ key: 'step-2' })
  const drawn = await drawnText($, ROWS)
  const pictures = (drawn.match(/data:image\/png;base64,iVBORw0KGgo=/g) ?? []).length
  const outputPart = (drawn.match(/통과 21 · 실패 0/g) ?? []).length
  expect([pictures, outputPart]).toEqual([1, 1])
  // Only the picture is drawn: a video, a page and a pdf are neither drawn nor read into the pane.
  expect((drawn.match(/data:image\//g) ?? []).length).toBe(1)
  expect(drawn).not.toContain('정확도 0.91')
  for (const name of ['shot.png', 'run.mp4', 'chart.html', 'report.pdf']) expect(drawn).toContain(`▸ ${name} 열기`)
  await ui.press({ key: 'evidence-2' })
  expect(processes.some(argv => argv.includes('/work/chart.html'))).toBe(true)
  await ui.unmount()
})

test('step-evidence T18 소스코드 · 글 · 설정 · 스크립트 파일은 증거로 받지 않는다 — 하나라도 섞이면 거절', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: MIXED }) })
  const at = { mtimeMs: 1_200_000 }
  evidenceFiles(on, { '/work/shot.png': { base64: 'AA', ...at }, '/work/src/view.ts': { text: 'x', ...at }, '/work/notes.md': { text: 'x', ...at }, '/work/run.sh': { text: 'x', ...at } })
  await start($)
  await doingWith($, 2)
  for (const path of ['src/view.ts', 'notes.md', 'run.sh', 'settings.json', 'result.txt', 'train.log', 'page.htm', 'Makefile']) {
    expect((await doneWith($, 2, { evidence: [path] })).deny).toContain(`${NOT_VISIBLE}: ${path}`)
  }
  // One source file among pictures refuses the whole report, and a step that names functions is refused the same.
  expect((await doneWith($, 2, { evidence: ['shot.png', 'src/view.ts'] })).deny).toContain(`${NOT_VISIBLE}: src/view.ts`)
  expect((await doneWith($, 1, { evidence: ['src/view.ts'], output: '통과' })).deny).toContain(`${NOT_VISIBLE}: src/view.ts`)
  expect(lastState(store, 2)).toBe('doing')
  // 순수: 이름으로 종류를 정한다 — 그림 · 영상 · 문서만, 대소문자 무관
  expect(['a.png', 'a.JPG', 'a.jpeg', 'a.gif', 'a.webp', 'a.svg'].map(evidenceKind)).toEqual(Array(6).fill('image'))
  expect(['a.mp4', 'a.webm', 'a.MOV'].map(evidenceKind)).toEqual(Array(3).fill('video'))
  expect(['a.html', 'a.pdf'].map(evidenceKind)).toEqual(['document', 'document'])
  expect(['a.ts', 'a.md', 'a.json', 'a.sh', 'a.txt', 'a.htm', 'png', 'a.png.txt'].map(evidenceKind)).toEqual(Array(8).fill(null))
})

test('step-evidence T19 함수가 없는 단계는 그림 하나로 끝난다 — 영상 · html · pdf 도 받는다', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: MIXED }) })
  const at = { mtimeMs: 1_200_000 }
  evidenceFiles(on, { '/work/shot.png': { base64: 'AA', ...at }, '/work/run.webm': { base64: 'AA', ...at }, '/work/chart.html': { text: '<p>x</p>', ...at } })
  await start($)
  await doingWith($, 2)
  expect((await doneWith($, 2, { evidence: ['shot.png'] })).deny).toBeUndefined()
  expect(lastState(store, 2)).toBe('done')
  expect((store.get('signals:/work') as { step: number; evidence?: unknown }[]).find(one => one.step === 2)?.evidence).toEqual({ files: [{ path: 'shot.png', size: 2, kind: 'image' }] })
  await doingWith($, 3)
  expect((await doneWith($, 3, { evidence: ['run.webm', 'chart.html'] })).deny).toBeUndefined()
  expect((store.get('signals:/work') as { step: number; evidence?: { files: { kind: string }[] } }[]).find(one => one.step === 3)?.evidence?.files.map(file => file.kind)).toEqual(['video', 'document'])
})

test('step-evidence T20 옛 기록에 남은 소스 파일 증거는 여는 버튼으로 나오지 않는다', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: MIXED }) })
  evidenceFiles(on, { '/work/shot.png': { base64: 'iVBORw0KGgo=', mtimeMs: 1 } })
  // A record an older version kept: a source file and a text file beside a picture, and a step with only source files.
  store.set('signals:/work', [
    { plan: 'a', step: 2, state: 'done', note: '', at: 1, evidence: { files: [{ path: 'src/view.ts', size: 1, kind: 'other' }, { path: 'shot.png', size: 12, kind: 'image' }, { path: 'result.txt', size: 1, kind: 'text' }] } },
    { plan: 'a', step: 3, state: 'done', note: '', at: 2, evidence: { files: [{ path: 'src/train.py', size: 1, kind: 'other' }], output: '통과' } },
  ])
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  await ui.press({ key: 'step-2' })
  let drawn = await drawnText($, ROWS)
  expect(drawn).toContain('▸ shot.png 열기')
  expect(drawn).not.toContain('view.ts')
  expect(drawn).not.toContain('result.txt')
  await ui.press({ key: 'step-3' })
  drawn = await drawnText($, ROWS)
  expect(drawn).not.toContain('train.py')
  expect(drawn).toContain('증거 없음 — 이 단계는 끝 보고에 볼 수 있는 증거가 붙지 않았습니다')
  expect(await ui.find({ type: 'Button', key: 'evidence-0' })).toBeUndefined()
  await ui.unmount()
  // 순수: 볼 수 있는 파일만 남고, 종류는 이름으로 다시 정한다
  expect(proofView({ files: [{ path: 'a.ts', size: 1, kind: 'image' }, { path: 'b.mp4', size: 2, kind: 'image' }] }, [])).toEqual({ files: [{ path: 'b.mp4', size: 2, kind: 'video' }], output: '', note: '', isMissing: false })
  expect(proofView(undefined, ['fa'])).toEqual({ files: [], output: '', note: '화면이 없는 단계 — 순수 함수 1개가 증거입니다: fa', isMissing: false })
  expect(proofView(undefined, []).isMissing).toBe(true)
})

test('step-evidence T23 증거 그림의 크게 보기를 누르면 창 전체가 그 그림이 되고, 닫으면 단계 흐름으로 돌아온다', async ($, on) => {
  const { store, processes } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: MIXED }) })
  evidenceFiles(on, { '/work/shot.png': { base64: 'iVBORw0KGgo=', mtimeMs: 1 }, '/work/chart.svg': { base64: 'PHN2Zy8+', mtimeMs: 1 }, '/work/run.mp4': { base64: 'AA', mtimeMs: 1 } })
  store.set('signals:/work', [
    { plan: 'a', step: 2, state: 'done', note: '', at: 1, evidence: { files: [{ path: 'shot.png', size: 12, kind: 'image' }, { path: 'run.mp4', size: 2, kind: 'video' }, { path: 'chart.svg', size: 8, kind: 'image' }] } },
  ])
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  await ui.press({ key: 'step-2' })
  // 그림에만 크게 보기가 붙는다 — 영상은 여는 버튼뿐
  expect(await ui.find({ type: 'Button', key: 'evidence-big-0' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'evidence-big-1' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'evidence-big-2' })).toBeDefined()
  const small = (await ui.findAll({ type: 'Svg' })).map(one => String(one.props.source ?? ''))
  expect(small.some(source => source.includes('width="1280"'))).toBe(false)

  await ui.press({ key: 'evidence-big-0' })
  let drawn = await drawnText($, ROWS)
  expect(drawn).toContain('증거 크게 보기 — 2. 화면 그리기')
  expect(drawn).toContain('shot.png (1/2)')
  expect(drawn).not.toContain('단계 흐름')
  const big = await ui.findAll({ type: 'Svg' })
  expect(big.length).toBe(1)
  expect(String(big[0]?.props.source ?? '')).toContain('width="1280" height="800"')
  expect(String(big[0]?.props.source ?? '')).toContain('data:image/png;base64,iVBORw0KGgo=')
  expect(big[0]?.props.width).toBeUndefined()

  // 다음은 영상을 건너뛰어 둘째 그림으로, 한 번 더 누르면 처음으로 돈다
  await ui.press({ key: 'big-next' })
  drawn = await drawnText($, ROWS)
  expect(drawn).toContain('chart.svg (2/2)')
  expect(drawn).toContain('data:image/svg+xml;base64,PHN2Zy8+')
  await ui.press({ key: 'big-next' })
  expect(await drawnText($, ROWS)).toContain('shot.png (1/2)')
  await ui.press({ key: 'big-prev' })
  expect(await drawnText($, ROWS)).toContain('chart.svg (2/2)')
  await ui.press({ key: 'big-open' })
  expect(processes.some(argv => argv.includes('/work/chart.svg'))).toBe(true)

  await ui.press({ key: 'big-close' })
  drawn = await drawnText($, ROWS)
  expect(drawn).toContain('단계 흐름')
  expect(drawn).not.toContain('증거 크게 보기')
  expect(drawn).toContain('▸ shot.png 열기')
  // 크게 본 채로 다른 단계를 고르면 크게 보기는 풀린다
  await ui.press({ key: 'evidence-big-2' })
  expect(await drawnText($, ROWS)).toContain('증거 크게 보기')
  await ui.press({ key: 'big-back' })
  await ui.press({ key: 'step-1' })
  expect(await drawnText($, ROWS)).not.toContain('증거 크게 보기')
  await ui.unmount()

  // 순수: 어느 그림을 크게 보는지, 다음 · 이전
  const files = [{ path: 'a.png', size: 1, kind: 'image' }, { path: 'b.mp4', size: 1, kind: 'video' }, { path: 'c.svg', size: 1, kind: 'image' }, { path: 'd.png', size: 200 * 1024, kind: 'image' }] as const
  expect(files.map(isDrawable)).toEqual([true, false, true, false])
  expect(bigIndexOf({ plan: 'a', step: 1, index: 2 }, 'a', 1, files)).toBe(2)
  expect(bigIndexOf(null, 'a', 1, files)).toBeNull()
  expect(bigIndexOf({ plan: 'a', step: 1, index: 0 }, 'b', 1, files)).toBeNull()
  expect(bigIndexOf({ plan: 'a', step: 1, index: 0 }, 'a', 2, files)).toBeNull()
  expect(bigIndexOf({ plan: 'a', step: 1, index: 0 }, 'a', null, files)).toBeNull()
  expect(bigIndexOf({ plan: 'a', step: 1, index: 1 }, 'a', 1, files)).toBeNull()
  expect(bigIndexOf({ plan: 'a', step: 1, index: 3 }, 'a', 1, files)).toBeNull()
  expect(bigIndexOf({ plan: 'a', step: 1, index: 9 }, 'a', 1, files)).toBeNull()
  expect([turnPicture(0, files, 1), turnPicture(2, files, 1), turnPicture(0, files, -1), turnPicture(1, files, 1)]).toEqual([2, 0, 2, 1])
  expect(turnPicture(0, [files[0]], 1)).toBe(0)
})

test('step-evidence T21 끝난 단계의 함수 목록은 단계를 눌렀을 때 아래 상세에 그대로 — 단계 흐름 줄에는 문장과 상태만', async ($, on) => {
  const pipeline = ['`fa` | 글을 읽어 값으로 정리한다 | 글 → 값 | 순수', '`fb` | 값을 줄로 만든다 | 값 → 줄 | 순수']
  const files = { a: plan({ title: 'p', status: 'in_progress', steps: MIXED, pipeline }) }
  engine(on, files)
  evidenceFiles(on, { '/work/shot.png': { base64: 'AA', mtimeMs: 1_200_000 } })
  on('tool.call', () => ({ result: {} }))
  await start($)
  await doingWith($, 1)
  await $.tool.call({ tool: 'Write', file_path: '/work/src/pure.sh', content: '# @pure\n# 역할: 글을 읽어 값으로 정리한다\n# 종류: 읽기\nfa() {\n  :\n}\n' })
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  const all = async (pattern: RegExp) => (await ui.findAll({ type: 'Text', text: pattern })).map(one => one.text)
  // In progress: the list is in the step's detail.
  expect(await all(/^• fa \(/)).toEqual(['• fa (읽기)'])
  expect(await all(/^새로 만듦 /)).toEqual(['새로 만듦 1'])

  // Done, and the work moves to step 2: the detail is now step 2's. Step 1's line in the flow is its sentence and
  // its state alone — no function list under it.
  await doneWith($, 1, {})
  await doingWith($, 2)
  expect(await text(ui, /^2\. 화면 그리기 — /)).toBe('2. 화면 그리기 — 진행 중')
  expect(await all(/^• f[ab]/)).toEqual([])
  expect(await all(/^값을 줄로/)).toEqual([])
  expect(await all(/^새로 만듦 /)).toEqual([])
  expect(await text(ui, /^순수함수 없음/)).toBe('순수함수 없음')
  await doneWith($, 2, { evidence: ['shot.png'] })
  await doingWith($, 3)
  await doneWith($, 3, { evidence: ['shot.png'] })
  // Every step is done: no detail is open, and the flow shows no function at all.
  expect(await text(ui, /^\d\. .* — 완료$/)).toBeUndefined()
  expect(await all(/^• f[ab]/)).toEqual([])
  expect(await all(/^하는 일$/)).toEqual([])
  expect(await all(/^새로 만듦 /)).toEqual([])
  // Pressed, the finished step shows its detail under the flow: what it builds, and what it made — kept after done.
  await ui.press({ key: 'step-1' })
  expect(await text(ui, /^1\. 순수부 만들기 — /)).toBe('1. 순수부 만들기 — 완료')
  expect(await all(/^하는 일$/)).toEqual(['하는 일'])
  expect(await all(/^• fa \(/)).toEqual(['• fa (읽기)'])
  expect(await all(/^• fb/)).toEqual(['• fb'])
  expect(await all(/^값을 줄로/)).toEqual(['값을 줄로 만든다'])
  expect(await all(/^새로 만듦 /)).toEqual(['새로 만듦 1'])
  // A finished step with no function says so in its detail, and still lists nothing on its line.
  await ui.press({ key: 'step-2' })
  expect(await text(ui, /^순수함수 없음/)).toBe('순수함수 없음')
  expect(await all(/^• f[ab]/)).toEqual([])
  await ui.unmount()
})

// A command sent to the background answers like the real one, so the session has a job that still runs: a step
// that says it runs behind the conversation counts as such only while one does.
const jobRuns = (on: On) => {
  const made = { count: 0 }
  on('tool.call', (_, e, next) => {
    const input = e as unknown as Record<string, unknown>
    if (e.tool !== 'Bash' || input.run_in_background !== true) return next(e)
    made.count += 1
    const id = `bg${made.count}`

    return { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: id }, text: `Command running in background with ID: ${id}. Output is being written to: /tmp/tasks/${id}.output. You will be notified when it completes.` } as never
  })
}
const startJob = ($: Engine) => $.tool.call({ tool: 'Bash', command: 'npm run train', description: '훈련', run_in_background: true } as never)

test('step-evidence T22 뒤에서 도는 단계는 진행 중(백그라운드) — background 인자 · log · url 어느 것이든, 단계마다 따로', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  evidenceFiles(on, { '/work/train.log': { text: 'epoch 1/10\n', mtimeMs: 1_100_000 } })
  jobRuns(on)
  await start($)
  // one job for each step that will say it runs behind the conversation: a job belongs to one step
  await startJob($)
  await startJob($)
  await startJob($)
  const front = await doingWith($, 1)
  const byFlag = await doingWith($, 2, { background: true })
  const byLog = await doingWith($, 3, { log: 'train.log' })
  const byUrl = await doingWith($, 4, { url: 'https://example.test/run/7' })
  expect(String(front.result)).toContain('진행 중: 1단계')
  expect(String(front.result)).not.toContain('백그라운드')
  expect(String(byFlag.result)).toContain('진행 중: 1단계 · 진행 중(백그라운드): 2단계')
  expect(String(byLog.result)).toContain('진행 중: 1단계 · 진행 중(백그라운드): 2 · 3단계')
  expect(String(byUrl.result)).toContain('진행 중: 1단계 · 진행 중(백그라운드): 2~4단계')
  expect((store.get('signals:/work') as { step: number; background?: boolean }[]).map(one => one.background)).toEqual([undefined, true, undefined, undefined])

  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  const lines = (await ui.findAll({ type: 'Text', text: /지금 여기/ })).map(one => one.text)
  expect(lines).toEqual(['진행 중  ◀ 지금 여기', '진행 중(백그라운드)  ◀ 지금 여기', '진행 중(백그라운드)  ◀ 지금 여기', '진행 중(백그라운드)  ◀ 지금 여기'])
  await ui.press({ key: 'step-2' })
  expect(await text(ui, /^2\. b — /)).toBe('2. b — 진행 중(백그라운드)')
  await ui.press({ key: 'step-1' })
  expect(await text(ui, /^1\. a — /)).toBe('1. a — 진행 중')
  // false, or anything that is not true, is the conversation's own work; a step that ends leaves the background.
  await doingWith($, 5, { background: false })
  await doneWith($, 2, {})
  expect((await ui.findAll({ type: 'Text', text: /지금 여기/ })).map(one => one.text)).toEqual([
    '진행 중  ◀ 지금 여기',
    '진행 중(백그라운드)  ◀ 지금 여기',
    '진행 중(백그라운드)  ◀ 지금 여기',
    '진행 중  ◀ 지금 여기',
  ])
  await ui.unmount()

  // 순수: 낱말 · 판정 · 답 글
  expect([doingWord(false), doingWord(true)]).toEqual(['진행 중', '진행 중(백그라운드)'])
  const sig = (extra: Record<string, unknown>) => ({ plan: 'a', step: 1, state: 'doing' as const, note: '', at: 0, ...extra })
  expect([sig({}), sig({ background: true }), sig({ source: { log: 'x.log' } }), sig({ source: { url: 'https://x.test' } }), sig({ background: false })].map(isBackgroundSignal)).toEqual([false, true, true, true, false])
  expect(isBackgroundSignal({ ...sig({ background: true }), state: 'done' })).toBe(false)
  expect(isBackgroundSignal({ ...sig({ background: true }), state: 'blocked' })).toBe(false)
  expect(isBackgroundSignal(undefined)).toBe(false)
  expect(backgroundSteps([sig({}), { ...sig({ background: true }), step: 3 }, { ...sig({ source: { log: 'l' } }), step: 2 }, { ...sig({ background: true }), plan: 'other', step: 5 }], 'a')).toEqual([2, 3])
  expect(applySignal([], { plan: 'a', step: 1, state: 'doing', background: true }, 5)).toEqual([{ plan: 'a', step: 1, state: 'doing', note: '', at: 5, background: true }])
  expect(applySignal([], { plan: 'a', step: 1, state: 'done', background: true }, 5)).toEqual([{ plan: 'a', step: 1, state: 'done', note: '', at: 5 }])
  const stages = [st('a', 'doing'), st('b', 'doing'), st('c', 'waiting')]
  expect(signalAnswer({ plan: 'a', step: 2, state: 'doing' }, stages, [2])).toBe('기록함: a 2단계 시작 — 진행 0/3 · 진행 중: 1단계 · 진행 중(백그라운드): 2단계')
  expect(signalAnswer({ plan: 'a', step: 2, state: 'doing' }, stages, [1, 2])).toBe('기록함: a 2단계 시작 — 진행 0/3 · 진행 중(백그라운드): 1 · 2단계')
  expect(signalAnswer({ plan: 'a', step: 2, state: 'doing' }, stages)).toBe('기록함: a 2단계 시작 — 진행 0/3 · 진행 중: 1 · 2단계')
})

test('step-evidence T23 차례가 끝나도 뒤에서 일이 도는 동안 그 단계는 진행 중(백그라운드)로 남는다 — 도는 일이 없으면 사용자 차례', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  evidenceFiles(on, {})
  turnEngine(on)
  jobRuns(on)
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await doingWith($, 1)
  await doingWith($, 2, { background: true })
  await turnEnd($, 'answer', 5_000)
  // the step said it runs behind the conversation, but the session left nothing running: it is the person's turn too
  const idle = await $.ui.mount({ ...PANE, surface: ROWS })
  expect((await idle.findAll({ type: 'Text', text: /지금 여기/ })).map(one => one.text)).toEqual(['사용자 차례  ◀ 지금 여기', '사용자 차례  ◀ 지금 여기'])
  await idle.unmount()
  // a turn that leaves a job running: the step stays in progress behind the conversation when the turn ends
  await $.turn.start({ text: 'again', turnId: 't1' })
  await startJob($)
  await turnEnd($, 'answer', 5_000)
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  expect((await ui.findAll({ type: 'Text', text: /지금 여기/ })).map(one => one.text)).toEqual(['진행 중  ◀ 지금 여기', '진행 중(백그라운드)  ◀ 지금 여기'])
  await ui.unmount()

  // 순수: 뒤에서 도는 단계만 그대로 두고, 일하는 중 · 막힘의 덧칠은 전과 같다
  const stages = [st('a', 'done'), st('b', 'doing'), st('c', 'doing'), st('d', 'blocked'), st('e', 'waiting')]
  expect(applyTurn(stages, 'yourTurn', [3]).map(stage => stage.state)).toEqual(['done', 'yourTurn', 'doing', 'blocked', 'waiting'])
  expect(applyTurn(stages, 'yourTurn').map(stage => stage.state)).toEqual(['done', 'yourTurn', 'yourTurn', 'blocked', 'waiting'])
  expect(applyTurn(stages, 'working', [3]).map(stage => stage.state)).toEqual(['done', 'doing', 'doing', 'blocked', 'waiting'])
  expect(applyBlocks(stages, [{ kind: 'waiting', title: '', detail: '' }]).map(stage => stage.state)).toEqual(['done', 'blocked', 'blocked', 'blocked', 'waiting'])
})

test('step-evidence T16 진행 중 단계를 누르면 로그 최근 줄 · 진행률 · 주소 버튼이 보이고 주소는 읽지 않는다', async ($, on) => {
  const { processes } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  evidenceFiles(on, { '/work/train.log': { text: 'load data\nepoch 1/10 loss 0.90\nepoch 3/10 loss 0.42\n', mtimeMs: 1_100_000 } })
  await start($)
  await doingWith($, 1, { log: 'train.log', url: 'https://example.test/run/7' })
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  await ui.press({ key: 'step-1' })
  await ui.press({ key: 'step-1' })
  const drawn = await drawnText($, ROWS)
  expect(drawn).toContain('epoch 3/10 loss 0.42')
  expect(drawn).toContain('"width":"30%"')
  expect(drawn).toContain('▸ 진행 화면 열기 — https://example.test/run/7')
  // 주소는 읽지 않는다: 모드는 웹을 읽는 길($.web)을 쓰지 않고, 여는 명령으로만 넘긴다
  expect(processes.filter(argv => argv.includes('https://example.test/run/7'))).toEqual([])
  await ui.press({ key: 'live-url' })
  expect(processes.some(argv => argv.includes('https://example.test/run/7'))).toBe(true)
  await ui.unmount()
  // 순수: 진행 줄 읽기
  expect(liveOf('a\nstep 45%\n').ratio).toBe(0.45)
  expect(liveOf('no numbers here\n').ratio).toBeNull()
})

test('step-evidence T17 지금 하는 일 카드는 없다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  evidenceFiles(on, {})
  await start($)
  await doingWith($, 1)
  const drawn = await drawnText($)
  expect(drawn).not.toContain('지금 하는 일')
})

test('a dictionary that is the source: the functions a step writes are the dictionary names it declares (core 0.98.0+)', () => {
  const catalog = { grade: { role: '등급', kind: '고르기' }, add: { role: '더한다', kind: '세기' }, cnt: { role: '센다', kind: '세기' } }
  expect(definedFromCatalog('pub fn grade(g: u8) -> u8 {\n  g\n}', catalog)).toEqual([{ name: 'grade', tier: 'pure', role: '등급', kind: '고르기' }])
  expect(definedFromCatalog('export const add = (a, b) => a + b\ncnt() {\n}', catalog).map(one => one.name)).toEqual(['add', 'cnt'])
  expect(definedFromCatalog('return grade(3)', catalog)).toEqual([])
})

// ── pane 0.3.0: cards on top · the fold · ask mode · gears ──────────────────────
import { askModeView, gearCommand, gearConfirmOff, gearLaunchArgv, gearRows, gearRunArgv, paneSections, parseAskMode, parseGears, pluginRoot } from './model'

const CORE_DIR = '/home/u/.claude/plugins/cache/scv-claude-code/scv/0.102.0'
const INSTALLED = JSON.stringify({ plugins: { 'scv@scv-claude-code': [{ scope: 'user', installPath: CORE_DIR }], 'other@x': [{ scope: 'user', installPath: '/x' }] } })
const GEAR_INDEX = [
  'ci-gate\ttooth\tpure\tresults\tverdict\t결과를 판정\t',
  'ci-run\ttooth\teffect\tnone\tresults\tCI 명령을 돌림\t\trepo=core; os=mac',
  'group-subjects\tgear\tpure\tsubjects\tgroups\t제목을 종류별로 묶음\t',
  'make-list\tgear\tpure\tnone\tlines\t목록을 만듦\t',
  'release-ci\tgear\teffect\tnone\tverdict\t릴리스 전 CI 를 다 돌림\t릴리스\trepo=core; os=mac; jobs=4',
].join('\n')
const withProject = (kit: { extra: Record<string, string> }, opts: { settings?: string; index?: string | null; isInstalled?: boolean } = {}) => {
  kit.extra['scv/scv_settings.json'] = opts.settings ?? '{"SCV_LANG":"korean"}'
  if (opts.index !== null) kit.extra['scv/gears/INDEX.tsv'] = opts.index ?? GEAR_INDEX
  if (opts.isInstalled !== false) kit.extra['.claude/plugins/installed_plugins.json'] = INSTALLED
}
const has = async (ui: { find: (q: { type: 'Button'; key: string }) => Promise<unknown> }, key: string) => Boolean(await ui.find({ type: 'Button', key }))
// the project's settings file as it stands now (SCV's settings command, answered by the kit, writes its keys)
const settingsOf = (kit: { extra: Record<string, string> }) => JSON.parse(kit.extra['scv/scv_settings.json'] ?? '{}') as Record<string, string>

test('pane T14 계획이 없어도 컨텍스트 · 사용 한도 · 묻기 방식 · 기어가 나온다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  on('session.usage', () => ({ value: { rateLimits: LIMITS } }) as never)
  await start($)
  const drawn = await drawnText($)

  expect(drawn).toContain('사용 한도')
  expect(drawn).toContain('5시간 72%')
  expect(drawn).toContain('결정마다 물어보기')
  expect(drawn).toContain('저장해 둔 일(기어) 3')
  expect(drawn).toContain('진행 중인 SCV 계획이 없습니다')
})

test('pane T15 위 칸의 순서와 더 보기 — 접으면 안 보이고, 누르면 보이고, 다시 그려도 남는다', async ($, on) => {
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE, tests: ['T1 하나'] }) })
  withProject(kit)
  kit.store.delete('scv-dashboard:more')
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const folded = await drawnText($)

  // the fold's own label names the folded cards, so a line only those cards draw is looked for
  expect(folded).not.toContain('시험 펼치기')
  expect(folded).not.toContain('예상 완료 시간')
  expect(folded.indexOf('결정마다 물어보기')).toBeGreaterThan(-1)
  expect(folded.indexOf('결정마다 물어보기')).toBeLessThan(folded.indexOf('저장해 둔 일(기어) 3'))
  expect(folded.indexOf('저장해 둔 일(기어) 3')).toBeLessThan(folded.indexOf('단계 흐름'))
  await ui.press({ key: 'more-toggle' })
  const opened = await drawnText($)
  expect(opened).toContain('시험 펼치기')
  expect(opened).toContain('예상 완료 시간')
  expect(kit.store.get('scv-dashboard:more')).toBe(true)
  expect(await drawnText($)).toContain('시험 펼치기')
  await ui.unmount()
})

test('pane T16 막힌 작업은 접혀 있어도 위에 보인다', async ($, on) => {
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', '[!] b', 'c'] }) })
  withProject(kit)
  kit.store.delete('scv-dashboard:more')
  await start($)
  const drawn = await drawnText($)

  expect(drawn).toContain('막힌 작업 1')
  expect(drawn).not.toContain('시험 펼치기')
})

test('pane T17 묻기 방식의 이름과 뜻 — 값 없음 · ends · 모르는 값', async ($, on) => {
  expect(parseAskMode(null)).toBe('all')
  expect(parseAskMode('{"SCV_ASK_MODE":" ENDS "}')).toBe('ends')
  expect(parseAskMode('{"SCV_ASK_MODE":"sometimes"}')).toBe('all')
  expect(parseAskMode('not json')).toBe('all')
  expect(askModeView('all').name).toBe('전부 묻기')
  expect(askModeView('ends').name).toBe('처음 · 끝에만 묻기')
  expect(askModeView('all').next).toBe('ends')
  const kit = engine(on, {})
  withProject(kit, { settings: '{"SCV_ASK_MODE":"ends"}' })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^결정마다 물어보기 {2}끔$/)).toBe('결정마다 물어보기  끔')
  expect((await ui.find({ type: 'Button', key: 'ask-mode-switch' }))?.text).toBe('켜기')
  await ui.unmount()
})

test('pane T18 묻기 방식 바꾸기 — 본체의 설정 명령을 프로젝트 폴더에서 고른 값으로 한 번 부른다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'ask-mode-switch' })
  const ran = kit.runs.filter(one => one.argv[1]?.endsWith('/ask-mode.sh'))

  expect(ran).toHaveLength(1)
  expect(ran[0]?.argv).toEqual(['bash', `${CORE_DIR}/scripts/ask-mode.sh`, 'ends'])
  expect(ran[0]?.cwd).toBe('/work')
  expect(await text(ui, /^결정마다 물어보기를/)).toBe('결정마다 물어보기를 끔 — 다음 메시지부터')
  await ui.unmount()
})

test('pane T18b 본체 설치를 못 찾으면 명령을 돌리지 않고 입력창에 넣는다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit, { isInstalled: false })
  const { fills } = promptEngine(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'ask-mode-switch' })

  expect(kit.runs.filter(one => one.argv[1]?.endsWith('/ask-mode.sh'))).toHaveLength(0)
  expect(fills).toEqual([{ text: '/scv:ask-mode ends', mode: 'replace' }])
  expect(await text(ui, /^바로 바꾸지 못해/)).toBe('바로 바꾸지 못해 입력창에 넣음: /scv:ask-mode ends')
  await ui.unmount()
})

test('pane T19 기어 목록 — 기어만(톱니 제외), 접힌 줄은 역할 문장, 펼친 칸에는 정보 줄이 없다', async ($, on) => {
  expect(parseGears(GEAR_INDEX).map(one => one.name)).toEqual(['group-subjects', 'make-list', 'release-ci'])
  expect(parseGears(GEAR_INDEX)[2]).toEqual({ name: 'release-ci', mark: 'effect', takes: 'none', gives: 'verdict', does: '릴리스 전 CI 를 다 돌림', args: ['repo=core', 'os=mac', 'jobs=4'], words: ['릴리스'], isConfirmOff: false })
  expect(parseGears(null)).toEqual([])
  const kit = engine(on, {})
  withProject(kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const folded = await drawnText($)

  expect(folded).toContain('릴리스 전 CI 를 다 돌림')
  expect(folded).toContain('하려는 일을 그냥 말해도')
  expect(folded).not.toContain('없음 → verdict')
  expect(folded).not.toContain('repo=core')
  expect(folded).not.toContain('ci-gate')
  expect(folded).not.toContain('ci-run')
  await ui.press({ key: 'gear-open-release-ci' })
  const opened = await drawnText($)
  expect(await labelOf(ui, 'gear-open-release-ci')).toBe('▾ 릴리스 전 CI 를 다 돌림')
  for (const gone of ['이름 release-ci', '받는 값', '없음 → verdict', '정할 값', 'repo=core', '이럴 때', '릴리스 · ', '밖으로 나감 —', '이 컴퓨터에 영향']) expect(opened).not.toContain(gone)
  await ui.press({ key: 'gear-open-release-ci' })
  expect(await labelOf(ui, 'gear-open-release-ci')).toBe('▸ 릴리스 전 CI 를 다 돌림')
  await ui.unmount()
})

test('pane T19b 기어 목록 파일이 없는 프로젝트는 안내 한 줄이고 창이 깨지지 않는다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit, { index: null })
  await start($)
  const drawn = await drawnText($)

  expect(drawn).toContain('저장해 둔 일(기어) 0')
  expect(drawn).toContain('이 프로젝트에 기어가 없습니다')
})

test('pane T20 기어 줄의 버튼 — 창이 돌릴 수 있으면 [실행], 아니면 [대화로]. 펼친 칸의 [Claude 에게 시키기]는 입력창에 명령만 넣는다', async ($, on) => {
  // 0.4.0: the pane runs a gear marked pure, effect or outward itself; the others go to the conversation
  const rows = gearRows(parseGears(GEAR_INDEX), true)
  expect(rows.map(one => one.direct)).toEqual(['run', 'run', 'run'])
  expect(gearRows(parseGears(GEAR_INDEX), false).map(one => one.direct)).toEqual([null, null, null])
  expect(gearRows(parseGears('a\tgear\tjudge\tnone\tx\t판단\t\nb\tgear\t-\tnone\tx\t예전\t'), true).map(one => one.direct)).toEqual([null, null])
  expect(gearCommand('release-ci')).toBe('/scv:gear run release-ci')
  expect(gearCommand('bad name; rm')).toBe(null)
  const kit = engine(on, {})
  withProject(kit)
  const { fills } = promptEngine(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  // folded: the one button on the line runs the gear
  expect((await ui.find({ type: 'Button', key: 'gear-run-release-ci' }))?.text).toBe('실행')
  expect(await has(ui, 'gear-use-release-ci')).toBe(false)
  // opened: no second run button — a quieter one hands the gear to Claude
  await ui.press({ key: 'gear-open-release-ci' })
  expect((await ui.find({ type: 'Button', key: 'gear-use-release-ci' }))?.text).toBe('Claude 에게 시키기')
  expect(await ui.findAll({ type: 'Button', key: 'gear-run-release-ci' })).toHaveLength(1)
  await ui.press({ key: 'gear-use-release-ci' })
  expect(fills).toEqual([{ text: '/scv:gear run release-ci', mode: 'replace' }])
  expect(kit.runs.filter(one => one.argv[1]?.endsWith('/gear.sh'))).toHaveLength(0)
  expect(kit.spawns).toHaveLength(0)
  await ui.unmount()
})

test('pane T19c 묻지 않고 도는 기어는 접힌 줄에 꼬리표가 보이고, 펼친 칸에는 설명 줄이 없다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit, { index: ['deploy\tgear\toutward\ttext\ttext\t시험 서버에 배포\t배포\t\tconfirm=none', 'push-it\tgear\toutward\ttext\ttext\t저장소에 올림\t'].join('\n') })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const folded = await drawnText($)

  // the tag is its own piece of text beside the gear's line: one gear has it, so it is drawn once
  expect(folded).toContain('시험 서버에 배포')
  expect(folded.split(' · 묻지 않음').length - 1).toBe(1)
  expect(folded).not.toContain('확인 없이')
  await ui.press({ key: 'gear-open-deploy' })
  expect(await drawnText($)).not.toContain('밖으로 나감 —')
  expect(await drawnText($)).not.toContain('확인 없이')
  await ui.press({ key: 'gear-open-deploy' })
  await ui.press({ key: 'gear-open-push-it' })
  expect(await drawnText($)).not.toContain('밖으로 나감 —')
  await ui.unmount()
})

test('pane T20b 묻지 않는 기어 — 사전 줄의 끝 칸(confirm=none)을 읽어 꼬리표와 스위치의 모습에 보인다', () => {
  // core 0.113.0+: a gear whose own file carries `confirm: none` gets a ninth column; the eighth (arguments) may be empty
  const index = ['deploy\tgear\toutward\ttext\ttext\t시험 서버에 배포\t배포\t\tconfirm=none', 'push\tgear\toutward\ttext\ttext\t올린다\t', 'calm\tgear\teffect\ttext\ttext\t파일만\t\t\tconfirm=none'].join('\n')
  expect(gearConfirmOff('deploy\tgear\toutward\ttext\ttext\t시험 서버에 배포\t배포\t\tconfirm=none'.split('\t'))).toBe(true)
  expect(gearConfirmOff('push\tgear\toutward\ttext\ttext\t올린다\t'.split('\t'))).toBe(false)
  expect(gearConfirmOff('x\tgear\toutward\ttext\ttext\t올린다\t\tconfirm=none'.split('\t'))).toBe(false)
  expect(parseGears(index).map(one => one.isConfirmOff)).toEqual([true, false, true])
  const rows = gearRows(parseGears(index), true)
  expect(rows.map(one => one.tag)).toEqual(['묻지 않음', null, null])
  expect(rows.map(one => [one.isOutward, one.isConfirmOff])).toEqual([[true, true], [true, false], [false, false]])
  expect(rows.map(one => one.direct)).toEqual(['run', 'run', 'run'])
})

// 0.4.0: a run from the pane is read as it runs (no 30-second limit), under the fixed launcher
test('pane T21 바로 실행 — 본체 기어 실행기를 프로젝트 폴더에서 부르고 출력을 칸에 보인다', async ($, on) => {
  expect(gearRunArgv(CORE_DIR, 'make-list')).toEqual(['bash', `${CORE_DIR}/scripts/gear.sh`, 'run', 'make-list'])
  expect(gearRunArgv(CORE_DIR, 'bad name; rm')).toBe(null)
  const kit = engine(on, {})
  withProject(kit)
  kit.asks['make-list'] = 'GEAR_ASK: make-list\nnone\n'
  kit.proc.stdout = '하나\n둘\n'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-make-list' })
  await ui.press({ key: 'gear-run-make-list' })

  expect(kit.spawns).toHaveLength(1)
  expect(kit.spawns[0]).toEqual({ argv: gearLaunchArgv(['bash', `${CORE_DIR}/scripts/gear.sh`, 'run', 'make-list']), cwd: '/work', input: '' })
  expect(await text(ui, /^│ 하나$/)).toBe('│ 하나')
  kit.procEnd.exitCode = 1
  kit.procEnd.stderr = 'GEAR_ERROR: 톱니 파일이 없다'
  await ui.press({ key: 'gear-run-make-list' })
  expect(await text(ui, /^│ 실패/)).toBe('│ 실패 — 종료 코드 1')
  expect(await text(ui, /^│ GEAR_ERROR/)).toBe('│ GEAR_ERROR: 톱니 파일이 없다')
  await ui.unmount()
})

test('pane T21b 표시 칸이 없는 예전 목록 파일이면 바로 실행이 없다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit, { index: 'make-list\tgear\t-\tnone\tlines\t목록을 만듦\t' })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await ui.press({ key: 'gear-open-make-list' })
  expect(await has(ui, 'gear-run-make-list')).toBe(false)
  expect(await has(ui, 'gear-use-make-list')).toBe(true)
  // the session asked SCV once to write the index again (a newer core fills the mark in)
  expect(kit.runs.filter(one => one.argv[1]?.endsWith('/gear.sh')).map(one => one.argv.slice(2))).toEqual([['index']])
  await ui.unmount()
})

test('pane T22 입력 칸에 적은 글은 표준 입력으로만 가고 명령에 섞이지 않는다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  kit.asks['group-subjects'] = 'GEAR_ASK: group-subjects\ninput\tsubjects\n'
  kit.proc.stdout = 'feat 1\n'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-group-subjects' })
  // 0.4.0: the field is in the values block a press on the run button opens
  await ui.press({ key: 'gear-run-group-subjects' })
  await ui.input({ key: 'gear-input-group-subjects', text: 'feat: a; rm -rf "x" count=9' })
  const ran = kit.spawns

  expect(ran).toHaveLength(1)
  expect(ran[0]?.argv).toEqual(gearLaunchArgv(['bash', `${CORE_DIR}/scripts/gear.sh`, 'run', 'group-subjects']))
  expect(ran[0]?.input).toBe('feat: a; rm -rf "x" count=9')
  await ui.unmount()
})

test('pane T23 확인을 기다리는 기어 실행이 있으면 기어 칸에 알린다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  kit.extraDirs['scv/journal/.gear-run'] = ['abcd1234', 'ffff0000']
  kit.extra['.gear-run/abcd1234/kind'] = 'confirm\n'
  kit.extra['.gear-run/ffff0000/kind'] = 'text\n'
  await start($)

  expect(await drawnText($)).toContain('확인 기다림 1')
})

test('pane T23b 설치 폴더 찾기와 칸 목록 — 순수부', async () => {
  expect(pluginRoot(INSTALLED, '/work')).toBe(CORE_DIR)
  expect(pluginRoot(JSON.stringify({ plugins: { 'scv@m': [{ scope: 'user', installPath: '/u' }, { scope: 'project', projectPath: '/work', installPath: '/p' }] } }), '/work')).toBe('/p')
  expect(pluginRoot('{"plugins":{"other@x":[{"scope":"user","installPath":"/x"}]}}', '/work')).toBe(null)
  expect(pluginRoot(null, '/work')).toBe(null)
  expect(pluginRoot('broken', '/work')).toBe(null)
  expect(paneSections({ plan: false, blocks: false, project: true })).toEqual(['limits', 'askMode', 'gears'])
  expect(paneSections({ plan: true, blocks: true, project: true })).toEqual(['limits', 'askMode', 'gears', 'blocks', 'steps', 'more'])
  expect(paneSections({ plan: true, blocks: false, project: false })).toEqual(['limits', 'steps', 'more'])
})

// ── pane 0.3.1: a gear for what is being typed · one line per gear ───────────────
import { gearCatalog, gearMatch, hintLine, submitWithGear, usedGear, wordsOf } from './model'

const WORDY = [
  'commit-groups\tgear\tpure\tsubjects\tgroups\t커밋 제목을 종류별로 묶음\t커밋 제목 묶음',
  'release-check\tgear\teffect\tnone\tverdict\t릴리스 전에 CI 명령을 다 돌리고 실패가 없을 때만 통과를 알림\t릴리스 CI 시험 검사\trepo=core; os=mac',
].join('\n')
const TEN = Array.from({ length: 10 }, (_, i) => `gear-${String.fromCharCode(97 + i)}\tgear\teffect\tnone\tlines\t${String.fromCharCode(97 + i)} 일을 함\t낱말${i} 일감${i}`).join('\n')
const BAND = { plugin: 'scv-dashboard', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 4, bodyColumns: 60 } } as const
const bandText = async ($: Engine) => JSON.stringify(await $.ui.render({ ...BAND, surface: 'desktop' } as never))
// the box changed with no edit of the person's (the engine's own noun for it is not in the test's types)
const boxIs = ($: Engine, text: string) =>
  ($.prompt as unknown as { change: (box: unknown) => Promise<unknown> }).change({ text, cursor: text.length, origin: { kind: 'app' } })

test('gear-match T1~T5 낱말이 둘 이상 겹칠 때만, 조사가 붙어도, 가장 많이 겹친 것 하나', async () => {
  const gears = parseGears(WORDY)
  expect(wordsOf('릴리스 전에, 시험(다) 돌려줘!')).toEqual(['릴리스', '전에', '시험', '돌려줘'])
  expect(gearMatch('릴리스 전에 시험 다 돌려줘', gears)?.gear.name).toBe('release-check')
  expect(gearMatch('릴리스 전에 시험 다 돌려줘', gears)?.hits).toEqual(['릴리스', '시험'])
  expect(gearMatch('릴리스를 하기 전에 검사를 해줘', gears)?.gear.name).toBe('release-check')
  expect(gearMatch('시험 삼아 화면 색을 바꿔 봐', gears)).toBe(null)
  expect(gearMatch('안녕', gears)).toBe(null)
  expect(gearMatch('', gears)).toBe(null)
  expect(gearMatch('/scv:gear run release-check 릴리스 시험', gears)).toBe(null)
  expect(gearMatch('릴리스', gears)).toBe(null)
  const two = parseGears(['a-small\tgear\tpure\tnone\tx\t작은 것\t릴리스 시험', 'b-big\tgear\tpure\tnone\tx\t큰 것\t릴리스 시험 리눅스 검사'].join('\n'))
  expect(gearMatch('릴리스 전에 리눅스에서 시험하고 검사해', two)?.gear.name).toBe('b-big')
})

test('gear-match T6 · T7 치면 입력창 위에 한 줄, 맞는 것이 없으면 아무것도', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit, { index: WORDY })
  await start($)
  expect(await bandText($)).not.toContain('저장해 둔 방법')
  await boxIs($, '릴리스 전에 시험 다 돌려줘')
  const shown = await bandText($)
  expect(shown).toContain('저장해 둔 방법이 있음: 릴리스 전에 CI 명령을 다 돌리고 실패가 없을 때만 통과를 알림')
  expect(shown).toContain('"사용함"')
  expect(shown).toContain('"사용안함"')
  await boxIs($, '화면 색을 바꿔 줘')
  expect(await bandText($)).not.toContain('저장해 둔 방법')
  await boxIs($, '')
  expect(await bandText($)).not.toContain('저장해 둔 방법')
})

test('gear-match T8 맞는 기어가 뜬 채로 보내면 글 끝에 한 줄이 붙고, 그 기어가 최근 맨 앞에 온다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit, { index: WORDY })
  const went: string[] = []
  on('prompt.submit', (_, e) => {
    went.push(e.text)
    return { text: e.text }
  })
  await start($)
  await boxIs($, '릴리스 전에 시험 다 돌려줘')
  await bandText($)
  await $.prompt.submit(typed('릴리스 전에 시험 다 돌려줘'))

  expect(went).toHaveLength(1)
  expect(went[0]?.startsWith('릴리스 전에 시험 다 돌려줘\n\n[SCV 기어]')).toBe(true)
  expect(went[0]).toContain('/scv:gear run release-check')
  expect(kit.store.get('scv-dashboard:gear-recent:/work')).toEqual(['release-check'])
  expect(await bandText($)).not.toContain('저장해 둔 방법')
})

test('gear-match T9 사용안함을 누르면 붙이지 않는다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit, { index: WORDY })
  const went: string[] = []
  on('prompt.submit', (_, e) => {
    went.push(e.text)
    return { text: e.text }
  })
  await start($)
  await boxIs($, '릴리스 전에 시험 다 돌려줘')
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  await band.press({ key: 'gear-hint-dismiss' })
  expect(await bandText($)).not.toContain('저장해 둔 방법')
  await $.prompt.submit(typed('릴리스 전에 시험 다 돌려줘'))

  expect(went).toEqual(['릴리스 전에 시험 다 돌려줘'])
  await band.unmount()
})

test('gear-match T10 맞는 것이 없거나, 한 줄을 그린 적이 없거나, 명령이면 글이 그대로 간다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit, { index: WORDY })
  const went: string[] = []
  on('prompt.submit', (_, e) => {
    went.push(e.text)
    return { text: e.text }
  })
  await start($)
  await $.prompt.submit(typed('화면 색을 바꿔 줘'))
  // the text fits a gear, but no line was drawn above the box (a surface without that band): nothing is added
  await $.prompt.submit(typed('릴리스 전에 시험 다 돌려줘'))
  expect(submitWithGear('/scv:status', null, false)).toBe('/scv:status')
  expect(submitWithGear('x', parseGears(WORDY)[0] ?? null, true)).toBe('x')

  expect(went).toEqual(['화면 색을 바꿔 줘', '릴리스 전에 시험 다 돌려줘'])
})

test('gear-list T13 · T14 기어 10개는 5줄과 모두 보기, 최근 쓴 것이 앞에', async ($, on) => {
  const gears = parseGears(TEN)
  expect(gearCatalog(gears, [], false).shown.map(one => one.name)).toEqual(['gear-a', 'gear-b', 'gear-c', 'gear-d', 'gear-e'])
  expect(gearCatalog(gears, ['gear-h', 'gone'], false).shown[0]?.name).toBe('gear-h')
  expect(gearCatalog(gears, [], false).hidden).toBe(5)
  expect(gearCatalog(gears, [], true).shown).toHaveLength(10)
  expect(usedGear(['a', 'b'], 'b')).toEqual(['b', 'a'])
  const kit = engine(on, {})
  // no SCV found here: each line's button hands the gear to the conversation (0.4.0: with SCV found it would run it)
  withProject(kit, { index: TEN, isInstalled: false })
  promptEngine(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const uses = async () => (await Promise.all('abcdefghij'.split('').map(c => has(ui, `gear-use-gear-${c}`)))).filter(Boolean).length

  expect(await uses()).toBe(5)
  expect((await ui.find({ type: 'Button', key: 'gears-all' }))?.text).toBe('10개 모두 보기')
  await ui.press({ key: 'gears-all' })
  expect(await uses()).toBe(10)
  await ui.press({ key: 'gear-use-gear-h' })
  const drawn = await drawnText($)
  expect(drawn.indexOf('h 일을 함')).toBeLessThan(drawn.indexOf('a 일을 함'))
  await ui.unmount()
})

test('gear-list T15 역할 문장이 길면 접힌 줄은 줄이고, 펼치면 전문', async ($, on) => {
  const long = '아주 긴 역할 문장입니다 '.repeat(6).trim()
  const rows = gearRows(parseGears(`long-one\tgear\teffect\tnone\tx\t${long}\t`), true)
  expect(rows[0]?.title.length).toBeLessThanOrEqual(34)
  expect(rows[0]?.title.endsWith('…')).toBe(true)
  expect(rows[0]?.does).toBe(long)
  expect(hintLine(parseGears(WORDY)[1]!)).toBe('저장해 둔 방법이 있음: 릴리스 전에 CI 명령을 다 돌리고 실패가 없을 때만 통과를 알림')
  const kit = engine(on, {})
  withProject(kit, { index: `long-one\tgear\teffect\tnone\tx\t${long}\t` })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await drawnText($)).not.toContain(long)
  await ui.press({ key: 'gear-open-long-one' })
  expect(await drawnText($)).toContain(long)
  await ui.unmount()
})

test('gear-match T17 사용함을 누르면 입력창의 글이 그 기어의 한 줄과 함께 바로 가고, 입력창이 비워진다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit, { index: WORDY })
  const { fills } = promptEngine(on, '릴리스 전에 시험 다 돌려줘')
  const went: string[] = []
  on('prompt.submit', (_, e) => {
    went.push(e.text)
    return { text: e.text }
  })
  await start($)
  await boxIs($, '릴리스 전에 시험 다 돌려줘')
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  await band.press({ key: 'gear-hint-use' })

  expect(went).toHaveLength(1)
  expect(went[0]?.startsWith('릴리스 전에 시험 다 돌려줘\n\n[SCV 기어]')).toBe(true)
  expect(went[0]?.match(/\[SCV 기어\]/g)).toHaveLength(1)
  expect(fills).toEqual([{ text: '', mode: 'replace' }])
  expect(kit.store.get('scv-dashboard:gear-recent:/work')).toEqual(['release-check'])
  expect(await bandText($)).not.toContain('저장해 둔 방법')
  await band.unmount()
})

test('gear-match T18 설명이 길어도 자르지 않고, 한 줄이 이미 붙은 글에는 또 붙이지 않는다', async () => {
  const long = '아주 긴 역할 문장입니다 '.repeat(8).trim()
  const gear = parseGears(`long-one\tgear\teffect\tnone\tx\t${long}\t낱말 둘`)[0]!
  expect(hintLine(gear)).toBe(`저장해 둔 방법이 있음: ${long}`)
  const once = submitWithGear('해 줘', gear, false)
  expect(submitWithGear(once, gear, false)).toBe(once)
})

// ── pane 0.3.3: a long conversation made light ───────────────────────────────────
import { DEFAULT_LIGHT, lastTurns, lightDue, lightMessages, lightNote, parseLight, recordTail, resumeBrief } from './model'

const RECORD = ['---', 'slug: x', '---', '', '# 대화', '', '## Turn 1 — t', '', '**User**: 첫 요청', '', '**Claude Code**: 첫 답', '', '## Turn 2 — t', '', '**User**: 둘째 요청', '', '**Claude Code**: 둘째 답'].join('\n')
const endTurn = ($: Engine) => $.turn.complete({ turnId: 't1', answer: '', durationMs: 1, isAborted: false, reason: 'answer' } as never)
const settle = () => new Promise<void>(done => setTimeout(done, 80))
const SAID = [
  { role: 'user', text: '요청', toolUses: [] },
  { role: 'assistant', text: '답', toolUses: [] },
]
// how full the conversation is (it drops to 8% once a compaction stood), the turn's end, and the compact command as
// the engine runs it: a compaction of the main conversation, the person's kind
const withUsage = ($: Engine, on: On, percent: number, kit: { compactions: unknown[] }, done = { count: 0 }) => {
  on('session.usage', () => ({ value: { rateLimits: [], context: { percent: done.count > 0 ? 8 : percent } } }) as never)
  on('turn.complete', () => ({ text: '', reason: 'answer' as const }))
  on('command.run', async (_, e) => {
    if (e.command !== 'compact') return { text: '' }
    await ($.session as unknown as { compact: (e: unknown) => Promise<unknown> }).compact({ trigger: 'manual', instructions: e.args, messages: SAID })
    done.count += 1

    return { text: '' }
  })

  return kit
}

test('light T1 순수부 — 기준 · 최근 턴 · 기록 끝 · 바꿔 끼울 글', async () => {
  expect(parseLight(undefined)).toEqual(DEFAULT_LIGHT)
  expect(parseLight({ isOn: false, percent: 30 })).toEqual({ isOn: false, percent: 30 })
  expect(parseLight({ isOn: 'yes', percent: 500 })).toEqual(DEFAULT_LIGHT)
  expect(lightDue(DEFAULT_LIGHT, 49, false, 0, 1)).toBe(false)
  expect(lightDue(DEFAULT_LIGHT, 50, false, 0, 1)).toBe(true)
  expect(lightDue(DEFAULT_LIGHT, 80, true, 0, 1)).toBe(false)
  expect(lightDue({ isOn: false, percent: 50 }, 80, false, 0, 1)).toBe(false)
  expect(lightDue(DEFAULT_LIGHT, null, false, 0, 1)).toBe(false)
  expect(lightDue(DEFAULT_LIGHT, 80, false, 1_000, 60_000)).toBe(false)
  expect(lightDue(DEFAULT_LIGHT, 80, false, 1_000, 400_000)).toBe(true)
  const said = [
    { role: 'user' as const, text: '첫 요청' },
    { role: 'assistant' as const, text: '' },
    { role: 'user' as const, text: '', toolResults: [{}] },
    { role: 'assistant' as const, text: '첫 답' },
    { role: 'user' as const, text: '둘째 요청' },
    { role: 'assistant' as const, text: '둘째 답' },
  ]
  expect(lastTurns(said, 1)).toEqual([{ role: 'user', text: '둘째 요청' }, { role: 'assistant', text: '둘째 답' }])
  expect(lastTurns(said).map(one => one.role)).toEqual(['user', 'assistant', 'user', 'assistant'])
  expect(recordTail(RECORD)).toBe(RECORD)
  expect(recordTail(RECORD, 60).startsWith('## Turn 2')).toBe(true)
  expect(recordTail(null)).toBe('')
  const brief = resumeBrief({ recordPath: 'scv/conversations/a.md', tail: '## Turn 2', plans: [{ title: '계획 하나', status: 'in_progress', done: 2, total: 5 }] })
  expect(brief).toContain('scv/conversations/a.md')
  expect(brief).toContain('계획 하나 (in_progress, 단계 2/5)')
  expect(brief).toContain('## Turn 2')
  const after = lightMessages(brief, lastTurns(said, 1))
  expect(after.map(one => one.role)).toEqual(['user', 'assistant', 'user', 'assistant'])
  expect(after[0]?.text).toBe(brief)
  expect(lightNote({ kind: 'records', before: 62, after: 8, ms: 1200 })).toBe('마지막 줄이기 62% → 8% · 1초 걸림 · 기록으로 바꿈')
  expect(lightNote({ kind: 'records', before: 62, after: 62, ms: 1200 })).toBe('마지막 줄이기 62% · 1초 걸림 · 기록으로 바꿈')
  expect(lightNote({ kind: 'summary', before: null, after: null, ms: 70_000 })).toBe('마지막 줄이기 70초 걸림 · 요약함')
  expect(lightNote({ kind: 'skipped', before: 62, after: null, ms: 1 })).toBe('가볍게 하지 못함 — 다음 턴 끝에 다시 봄')
})

test('light T2 턴이 끝날 때 기준을 넘으면 기록으로 바꿔 끼운다 — 모델 요약은 부르지 않는다', async ($, on) => {
  const kit = engine(on, { a: plan({ title: '계획 하나', status: 'in_progress', steps: FIVE }) })
  withProject(kit)
  withUsage($, on, 62, kit)
  kit.extraFiles['scv/conversations'] = [{ name: 'old.md', mtimeMs: 1 }, { name: 'new.md', mtimeMs: 9 }]
  kit.extra['scv/conversations/new.md'] = RECORD
  kit.extra['scv/conversations/old.md'] = '옛 기록'
  await start($)
  await endTurn($)
  await settle()

  expect(kit.compactions).toHaveLength(0)
  expect(await drawnText($)).toContain('"마지막 줄이기"')
  expect(await drawnText($)).toMatch(/62% → 8% · \d+초 걸림 · (비우지 못해 )?기록으로 바꿈/)
})

test('light T3 기록이 없으면 자동 요약으로 넘어간다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  withUsage($, on, 62, kit)
  await start($)
  await endTurn($)
  await settle()

  expect(kit.compactions).toHaveLength(1)
  expect(kit.compactions[0]?.trigger).toBe('manual')
  expect(kit.compactions[0]?.instructions).toContain('진행 중인 SCV 계획')
  expect(await drawnText($)).toContain('걸림 · 요약함')
})

test('light T4 기준 아래거나 꺼 두면 아무것도 하지 않는다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  withUsage($, on, 40, kit)
  await start($)
  await endTurn($)
  await settle()
  expect(kit.compactions).toHaveLength(0)
  expect(await drawnText($)).not.toContain('마지막 줄이기')
})

test('light T5 창의 한 줄과 끄기 버튼 — 끄면 기준을 넘어도 그대로 두고, 다음 세션에도 남는다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  withUsage($, on, 62, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await drawnText($)).toContain('"50% 넘으면"')
  await ui.press({ key: 'light-toggle' })
  await settle()
  expect(await drawnText($)).toContain('"꺼짐"')
  // kept in the project's settings file, by SCV's own settings command — not in the store
  expect(settingsOf(kit).SCV_CLEAR_AUTO).toBe('off')
  expect(kit.store.get('scv-dashboard:light')).toBeUndefined()
  await endTurn($)
  await settle()
  expect(kit.compactions).toHaveLength(0)
  await ui.unmount()
})

test('light T6 사람이 친 정리나 엔진의 자동 정리는 건드리지 않는다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  kit.extraFiles['scv/conversations'] = [{ name: 'new.md', mtimeMs: 9 }]
  kit.extra['scv/conversations/new.md'] = RECORD
  await start($)
  await ($.session as unknown as { compact: (e: unknown) => Promise<unknown> }).compact({ trigger: 'manual', messages: SAID })

  expect(kit.compactions).toEqual([{ trigger: 'manual', instructions: undefined }])
})


// ── pane 0.5.0: the mark on a bar · the folder and branch the session works in ───
import { LIGHT_MAX, LIGHT_MIN, branchOfHead, gitDirOf, lightBarSvg, moveLight, parseBranches, shortPath, switchNote } from './model'

test('light T7 기준 막대 — ◀ ▶ 로 5% 씩 옮기고, 옮긴 기준이 남고, 그 기준으로 요약한다', async ($, on) => {
  expect(moveLight(DEFAULT_LIGHT, 55)).toEqual({ isOn: true, percent: 55 })
  expect(moveLight(DEFAULT_LIGHT, 57)).toEqual({ isOn: true, percent: 55 })
  expect(moveLight(DEFAULT_LIGHT, 0).percent).toBe(LIGHT_MIN)
  expect(moveLight(DEFAULT_LIGHT, 200).percent).toBe(LIGHT_MAX)
  expect(lightBarSvg(50, 62)).toContain('#f85149')
  expect(lightBarSvg(70, 62)).toContain('#4f8cff')
  expect(lightBarSvg(70, null)).not.toContain('#4f8cff')

  const kit = engine(on, {})
  withProject(kit)
  withUsage($, on, 62, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await drawnText($)).toContain('"50% 넘으면"')
  await ui.press({ key: 'light-up' })
  await ui.press({ key: 'light-up' })
  await ui.press({ key: 'light-up' })
  await ui.press({ key: 'light-up' })
  await settle()
  expect(await drawnText($)).toContain('"70% 넘으면"')
  expect(settingsOf(kit).SCV_CLEAR_PERCENT).toBe('70')
  expect((await ui.find({ type: 'Svg' }))?.props.alt).toBe('초기화 기준 70% · 지금 62%')
  await endTurn($)
  await settle()
  expect(kit.compactions).toHaveLength(0)
  await ui.press({ key: 'light-down' })
  await ui.press({ key: 'light-down' })
  await settle()
  expect(settingsOf(kit).SCV_CLEAR_PERCENT).toBe('60')
  await endTurn($)
  await settle()
  expect(kit.compactions).toHaveLength(1)
  await ui.unmount()
})

test('place T1 순수부 — 브랜치 읽기 · 워크트리 · 목록 · 폴더 줄임 · 바꾼 뒤 한 줄', async () => {
  expect(branchOfHead('ref: refs/heads/feat/x\n')).toEqual({ name: 'feat/x', isBranch: true })
  expect(branchOfHead('0123456789abcdef0123456789abcdef01234567\n')).toEqual({ name: '0123456', isBranch: false })
  expect(branchOfHead('')).toBe(null)
  expect(branchOfHead(null)).toBe(null)
  expect(gitDirOf('gitdir: /repo/.git/worktrees/w\n', '/w')).toBe('/repo/.git/worktrees/w')
  expect(gitDirOf('gitdir: ../.git/modules/m\n', '/repo/m')).toBe('/repo/m/../.git/modules/m')
  expect(gitDirOf(null, '/w')).toBe(null)
  expect(parseBranches('main\n  feat/x\n(HEAD detached at 0123456)\nmain\n\n')).toEqual(['main', 'feat/x'])
  expect(shortPath('/home/u/work/app', '/home/u')).toBe('~/work/app')
  expect(shortPath('/home/u', '/home/u')).toBe('~')
  expect(shortPath('/home/user2/app', '/home/u')).toBe('/home/user2/app')
  expect(shortPath('/work', null)).toBe('/work')
  expect(switchNote({ from: 'main', to: 'feat/x', exitCode: 0, stderr: '' })).toBe('브랜치를 바꿈: main → feat/x')
  expect(switchNote({ from: 'main', to: 'feat/x', exitCode: 1, stderr: '\nerror: 바꿀 수 없음\n다음 줄' })).toBe('브랜치를 바꾸지 못함 — error: 바꿀 수 없음')
  expect(switchNote({ from: 'main', to: 'feat/x', exitCode: null, stderr: '' })).toBe('브랜치를 바꾸지 못함')
})

test('place T2 창 맨 위에 폴더와 브랜치 — 브랜치를 누르면 목록이 열리고, 고르면 git 이 바꾼다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  kit.extra['/work/.git/HEAD'] = 'ref: refs/heads/main\n'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^\/work$/)).toBe('/work')
  expect((await ui.find({ type: 'Button', key: 'branch-open' }))?.props.label).toBe('main ▾')
  expect(await ui.find({ type: 'Select', key: 'branch-pick' })).toBeUndefined()

  kit.proc.stdout = 'main\nfeat/x\n'
  await ui.press({ key: 'branch-open' })
  expect(kit.processes.at(-1)).toEqual(['git', 'branch', '--format=%(refname:short)'])
  expect(kit.runs.at(-1)?.cwd).toBe('/work')
  const picker = await ui.find({ type: 'Select', key: 'branch-pick' })
  expect(picker?.props.value).toBe('main')
  expect((picker?.props.options as { value: string }[]).map(one => one.value)).toEqual(['main', 'feat/x'])

  kit.proc.stdout = ''
  kit.extra['/work/.git/HEAD'] = 'ref: refs/heads/feat/x\n'
  await ui.select({ key: 'branch-pick', value: 'feat/x' })
  await settle()
  expect(kit.processes.at(-1)).toEqual(['git', 'switch', 'feat/x'])
  expect(kit.runs.at(-1)?.cwd).toBe('/work')
  expect((await ui.find({ type: 'Button', key: 'branch-open' }))?.props.label).toBe('feat/x ▾')
  expect(await drawnText($)).toContain('브랜치를 바꿈: main → feat/x')
  expect(await ui.find({ type: 'Select', key: 'branch-pick' })).toBeUndefined()
  await ui.unmount()
})

test('place T3 git 이 거절하면 이유를 보이고 브랜치는 그대로 — 턴이 도는 중에는 바꾸지 않는다', async ($, on) => {
  const kit = engine(on, {})
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  withProject(kit)
  kit.extra['/work/.git/HEAD'] = 'ref: refs/heads/main\n'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  kit.proc.stdout = 'main\nfeat/x\n'
  await ui.press({ key: 'branch-open' })
  kit.procEnd.exitCode = 1
  kit.procEnd.stderr = 'error: Your local changes would be overwritten\n'
  await ui.select({ key: 'branch-pick', value: 'feat/x' })
  await settle()
  expect(await drawnText($)).toContain('브랜치를 바꾸지 못함 — error: Your local changes would be overwritten')
  expect((await ui.find({ type: 'Button', key: 'branch-open' }))?.props.label).toBe('main ▾')

  kit.procEnd.exitCode = 0
  kit.procEnd.stderr = ''
  await ui.press({ key: 'branch-open' })
  await $.turn.start({ text: '일', turnId: 't9' })
  const before = kit.processes.length
  await ui.select({ key: 'branch-pick', value: 'feat/x' })
  await settle()
  expect(kit.processes.slice(before).some(argv => argv[1] === 'switch')).toBe(false)
  expect(await drawnText($)).toContain('턴이 도는 중에는 브랜치를 바꾸지 않음')
  await ui.unmount()
})

test('place T4 git 저장소가 아니면 폴더만 보인다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^\/work$/)).toBe('/work')
  expect(await ui.find({ type: 'Button', key: 'branch-open' })).toBeUndefined()
  expect(await drawnText($)).not.toContain('브랜치')
  await ui.unmount()
})

test('place T5 워크트리는 .git 파일을 따라가 읽고, 브랜치 없는 커밋은 그 앞 일곱 글자로 보인다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  kit.extra['/work/.git'] = 'gitdir: /repo/.git/worktrees/w\n'
  kit.extra['/repo/.git/worktrees/w/HEAD'] = '0123456789abcdef0123456789abcdef01234567\n'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Button', key: 'branch-open' }))?.props.label).toBe('0123456 (브랜치 없음) ▾')
  await ui.unmount()
})


// ── pane 0.4.0: a gear run from the pane, with no model ──────────────────────────
import { argChoices, confirmLines, confirmStop, gearPaste, hintNote, outwardSteps, parseAsk, runPlan, runView } from './model'

const GEAR_SH = `${CORE_DIR}/scripts/gear.sh`
const DIRECT = [
  'push-tags\ttooth\toutward\tnone\tlines\t태그를 원격에 올림\t',
  'tidy\tgear\teffect\tnone\tlines\t임시 파일을 치움\t정리 임시 파일 치움',
  'ci-all\tgear\teffect\tnone\tverdict\t시험을 다 돌림\t시험 전부 돌림\tos=mac',
  'count-lines\tgear\tpure\tlines\tlines\t줄 수를 셈\t줄 수 세기\tcount=4',
  'ship\tgear\toutward\tnone\tlines\t태그를 올려 내보냄\t내보내기 태그 올림',
  'review\tgear\tjudge\tnone\ttext\t바뀐 것을 읽고 판단함\t검토 판단 읽기',
].join('\n')
const DIRECT_ASKS: Record<string, string> = {
  tidy: 'GEAR_ASK: tidy\nnone\n',
  'ci-all': 'GEAR_ASK: ci-all\narg\tos\tmac\topen\t돌릴 곳: mac · linux\n',
  'count-lines': 'GEAR_ASK: count-lines\narg\tcount\t4\topen\t한 번에 겹쳐 돌릴 시험 수\ninput\tlines\n',
  ship: 'GEAR_ASK: ship\nnone\n',
}
// what SCV prints when a run stops before a step that reaches outside (exit code 11)
const STOP_AT = (token: string, step: number, of: number, tooth: string, does: string) =>
  [
    `GEAR_CONFIRM: ${token}`,
    `GEAR_STEP: ${step}/${of} ${tooth} — ${does}`,
    '=== 밖으로 나가는 단계 ===',
    `사용자에게 선택 도구로 물어라 — 질문 글 끝에 [기어 확인 ${token}:${step}] 를 그대로 넣고, 보기는 "실행" 과 "실행하지 않음" 둘.`,
    `"실행" 답이 온 뒤에만: bash "${GEAR_SH}" resume ${token}`,
    '=== 이 단계가 돌릴 글 ===',
    'git push --tags',
    '',
  ].join('\n')
// a project with the gears above, SCV installed, and SCV's `ask` answering for each gear
const directKit = (on: On, isClockMocked = false) => {
  const kit = engine(on, {}, { at: 1_000_000 },{}, isClockMocked)
  withProject(kit, { index: DIRECT })
  Object.assign(kit.asks, DIRECT_ASKS)

  return kit
}
// every text sent to Claude while the test runs
const sends = (on: On) => {
  const went: string[] = []
  on('prompt.submit', (_, e) => {
    went.push(e.text)
    return { text: e.text }
  })

  return went
}
const labelOf = async (ui: { find: (q: { type: 'Button'; key: string }) => Promise<{ text?: string } | undefined> }, key: string) =>
  (await ui.find({ type: 'Button', key }))?.text

test('direct T7 설명에서 버튼 보기를 뽑는다 — 보기가 둘 이상이고 기본값이 그중 하나일 때만', () => {
  expect(argChoices('돌릴 곳: mac · linux', 'mac')).toEqual({ kind: 'buttons', choices: ['mac', 'linux'], picked: 'mac' })
  expect(argChoices('저장소: core · claude · codex · selftest', 'core')).toEqual({ kind: 'buttons', choices: ['core', 'claude', 'codex', 'selftest'], picked: 'core' })
  expect(argChoices('한 번에 겹쳐 돌릴 시험 수', '4')).toEqual({ kind: 'field' })
  expect(argChoices('모양: json · text', 'yaml')).toEqual({ kind: 'field' })
  expect(argChoices('', '')).toEqual({ kind: 'field' })
  // the values come from what SCV's own `ask` printed; anything else is not read as values
  expect(parseAsk(DIRECT_ASKS['count-lines'])).toEqual({
    name: 'count-lines',
    args: [{ name: 'count', value: '4', isOpen: true, desc: '한 번에 겹쳐 돌릴 시험 수' }],
    hasInput: true,
    inputKind: 'lines',
  })
  expect(parseAsk('GEAR_ASK: x\narg\trepo\tcore\tfixed\t저장소: core · claude\n')?.args[0]?.isOpen).toBe(false)
  expect(parseAsk(DIRECT_ASKS.tidy)).toEqual({ name: 'tidy', args: [], hasInput: false, inputKind: null })
  expect(parseAsk('usage: gear.sh …')).toBe(null)
  expect(parseAsk('')).toBe(null)
})

test('direct T8 누른 뒤 할 일을 정한다 — 바로 실행 · 값 칸 · 확인 · 대화로', () => {
  const pick = [{ name: 'os', value: 'mac', isOpen: true, desc: '돌릴 곳: mac · linux' }]
  const type = [{ name: 'count', value: '4', isOpen: true, desc: '한 번에 겹쳐 돌릴 시험 수' }]
  const none = { args: [], hasInput: false, chosen: null, canType: true }

  expect(runPlan({ mark: 'pure', ...none })).toBe('run')
  expect(runPlan({ mark: 'effect', ...none })).toBe('run')
  expect(runPlan({ mark: 'effect', ...none, args: pick })).toBe('values')
  expect(runPlan({ mark: 'outward', ...none })).toBe('confirm')
  // the gear's own file carries `confirm: none`: no question, the run starts — a judgment step still goes to the conversation
  expect(runPlan({ mark: 'outward', ...none, isConfirmOff: true })).toBe('run')
  expect(runPlan({ mark: 'outward', ...none, isConfirmOff: true, args: pick })).toBe('values')
  expect(runPlan({ mark: 'outward', ...none, isConfirmOff: true, args: pick, chosen: { os: 'mac' } })).toBe('run')
  expect(runPlan({ mark: 'judge', ...none, isConfirmOff: true })).toBe('chat')
  expect(runPlan({ mark: 'judge', ...none })).toBe('chat')
  // a surface with no field: buttons still work there, a value to type (or data to put in) goes to the conversation
  expect(runPlan({ mark: 'effect', ...none, args: pick, canType: false })).toBe('values')
  expect(runPlan({ mark: 'effect', ...none, args: type, canType: false })).toBe('chat')
  expect(runPlan({ mark: 'pure', ...none, hasInput: true, canType: false })).toBe('chat')
  expect(runPlan({ mark: 'pure', ...none, hasInput: true })).toBe('values')
  // with the values set: it runs, and a gear that reaches outside still asks first
  expect(runPlan({ mark: 'effect', ...none, args: pick, chosen: { os: 'linux' } })).toBe('run')
  expect(runPlan({ mark: 'outward', ...none, args: pick })).toBe('values')
  expect(runPlan({ mark: 'outward', ...none, args: pick, chosen: { os: 'linux' } })).toBe('confirm')
  // a value the gear's own file fixed is not asked for; a mark this pane does not know is never run here
  expect(runPlan({ mark: 'effect', ...none, args: [{ ...pick[0]!, isOpen: false }] })).toBe('run')
  expect(runPlan({ mark: '-', ...none })).toBe('chat')
  // the gear's own line: a run button where the pane handles it, the conversation for a gear with a judgment step
  expect(gearRows(parseGears(DIRECT), true).map(one => one.direct)).toEqual(['run', 'run', 'run', 'run', null])
})

test('direct T9 값이 없는 기어는 누르는 즉시 창이 돌린다 — 입력창에 아무것도 넣지 않고 보내지도 않는다', async ($, on) => {
  const kit = directKit(on)
  const { fills } = promptEngine(on)
  const went = sends(on)
  kit.proc.stdout = '치운 파일 3개\n'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // the gear's line is folded: its one button is 실행, and a press runs the gear and opens the line to show the result
  expect(await labelOf(ui, 'gear-run-tidy')).toBe('실행')
  expect(await labelOf(ui, 'gear-open-tidy')).toMatch(/^▸ /)
  await ui.press({ key: 'gear-run-tidy' })

  expect(await labelOf(ui, 'gear-open-tidy')).toMatch(/^▾ /)
  expect(kit.spawns).toEqual([{ argv: gearLaunchArgv(['bash', GEAR_SH, 'run', 'tidy']), cwd: '/work', input: '' }])
  expect(fills).toHaveLength(0)
  expect(went).toHaveLength(0)
  expect(await text(ui, /^│ 끝남$/)).toBe('│ 끝남')
  expect(await text(ui, /^│ 치운/)).toBe('│ 치운 파일 3개')
  // a quick run is not announced
  expect(kit.notices).toHaveLength(0)
  await ui.unmount()
})

test('direct T10 고를 값은 버튼으로 정하고 실행한다 — 고른 값이 낱말 하나로 붙고, 값 안내는 기어 목록이 바뀔 때만 다시 읽는다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const kit = directKit(on, true)
  const asked = () => kit.gearCalls.filter(one => one === 'run ask ci-all').length
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // pressed on the folded line: the line opens with the values block
  await ui.press({ key: 'gear-run-ci-all' })

  // the values block: nothing has run, the value now is the one picked
  expect(kit.spawns).toHaveLength(0)
  expect(await has(ui, 'gear-run-ci-all')).toBe(false)
  expect(await labelOf(ui, 'gear-pick-ci-all-os-0')).toBe('● mac')
  expect(await labelOf(ui, 'gear-pick-ci-all-os-1')).toBe('○ linux')
  expect(await has(ui, 'gear-chat-ci-all')).toBe(true)
  await ui.press({ key: 'gear-pick-ci-all-os-1' })
  expect(await labelOf(ui, 'gear-pick-ci-all-os-1')).toBe('● linux')
  await ui.press({ key: 'gear-go-ci-all' })
  expect(kit.spawns).toHaveLength(1)
  expect(kit.spawns[0]?.argv).toEqual(gearLaunchArgv(['bash', GEAR_SH, 'run', 'ci-all', 'os=linux']))
  // the value as it stood adds no word
  await ui.press({ key: 'gear-run-ci-all' })
  await ui.press({ key: 'gear-go-ci-all' })
  expect(kit.spawns[1]?.argv).toEqual(gearLaunchArgv(['bash', GEAR_SH, 'run', 'ci-all']))
  expect(asked()).toBe(1)
  // the gear index reads differently: what was kept is dropped, and the next press asks SCV again
  kit.extra['scv/gears/INDEX.tsv'] = `${DIRECT}\nmore\tgear\tpure\tnone\tlines\t새 기어\t`
  await clock.advance(3000)
  await ui.press({ key: 'gear-run-ci-all' })
  expect(asked()).toBe(2)
  await ui.unmount()
})

test('direct T11 적어야 하는 값은 낱말 하나의 값으로, 넣을 자료는 표준 입력으로만 간다', async ($, on) => {
  const kit = directKit(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-count-lines' })
  await ui.press({ key: 'gear-run-count-lines' })
  expect(kit.spawns).toHaveLength(0)
  await ui.input({ key: 'gear-arg-count-lines-count', text: '7', kind: 'change' })
  await ui.input({ key: 'gear-input-count-lines', text: '첫 줄\n둘째 줄', kind: 'change' })
  await ui.press({ key: 'gear-go-count-lines' })

  expect(kit.spawns).toHaveLength(1)
  expect(kit.spawns[0]).toEqual({ argv: gearLaunchArgv(['bash', GEAR_SH, 'run', 'count-lines', 'count=7']), cwd: '/work', input: '첫 줄\n둘째 줄' })
  // spaces, quotes and a semicolon in a value: still the value part of one word, and never in the launcher's text
  const odd = '7; rm -rf "x" $(id) \'y\''
  await ui.press({ key: 'gear-run-count-lines' })
  await ui.input({ key: 'gear-arg-count-lines-count', text: odd, kind: 'change' })
  await ui.input({ key: 'gear-input-count-lines', text: 'count=9; echo "$HOME"' })
  const argv = kit.spawns[1]?.argv ?? []
  expect(kit.spawns).toHaveLength(2)
  expect(argv).toEqual(gearLaunchArgv(['bash', GEAR_SH, 'run', 'count-lines', `count=${odd}`]))
  expect(argv).toHaveLength(gearLaunchArgv(['bash', GEAR_SH, 'run', 'count-lines']).length + 1)
  expect(argv[2]).toBe(gearLaunchArgv([])[2])
  expect(argv[2]).not.toContain('rm -rf')
  expect(kit.spawns[1]?.input).toBe('count=9; echo "$HOME"')
  // a name `ask` did not list, or a value the gear's own file fixed, is never made into a word
  const listed = [{ name: 'count', value: '4', isOpen: true, desc: '' }, { name: 'repo', value: 'core', isOpen: false, desc: '' }]
  expect(gearRunArgv(CORE_DIR, 'count-lines', { count: '7', repo: 'x', other: 'y' }, listed)).toEqual(['bash', GEAR_SH, 'run', 'count-lines', 'count=7'])
  await ui.unmount()
})

test('direct T12 밖으로 나가는 기어는 확인을 거친다 — 취소면 아무것도 돌지 않고, 실행이면 본체의 확인 기록 뒤에만 그 단계가 돈다', async ($, on) => {
  expect(outwardSteps('flow: tidy | push-tags\nin: none\n\n# ship\nflow: 본문의 줄', DIRECT)).toEqual([{ name: 'push-tags', does: '태그를 원격에 올림' }])
  expect(outwardSteps(null, DIRECT)).toEqual([])
  expect(confirmLines([{ name: 'push-tags', does: '태그를 원격에 올림' }], ['os=linux'])).toEqual([
    '밖으로 나가는 단계 1개 — [실행]을 누르기 전에는 아무것도 돌지 않음',
    '· push-tags — 태그를 원격에 올림',
    '값: os=linux',
  ])
  expect(confirmStop(STOP_AT('ab12cd34', 2, 2, 'push-tags', '태그를 원격에 올림'))).toEqual({
    token: 'ab12cd34',
    step: '2',
    tooth: 'push-tags',
    label: '2/2 push-tags — 태그를 원격에 올림',
    script: ['git push --tags'],
  })
  expect(confirmStop('GEAR_CONFIRM: ../x\n[기어 확인 ../x:1]')).toBe(null)
  const kit = directKit(on)
  kit.extra['scv/gears/ship/GEAR.md'] = 'flow: tidy | push-tags\nin: none\nout: lines\n\n# ship\n'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-run-ship' })

  // the question comes first: what goes out, and nothing has run
  const question = await drawnText($)
  expect(question).toContain('밖으로 나가는 단계 1개')
  expect(question).toContain('· push-tags — 태그를 원격에 올림')
  expect(kit.spawns).toHaveLength(0)
  // 취소: nothing runs, nothing is written down
  await ui.press({ key: 'gear-confirm-no-ship' })
  expect(kit.spawns).toHaveLength(0)
  expect(kit.gearCalls.filter(one => one.includes('confirm'))).toHaveLength(0)
  expect(await drawnText($)).toContain('실행하지 않음 — 아무것도 돌지 않았습니다')
  // 실행: the run stops before the step (11), SCV's confirm command writes the go-ahead down, then resume runs the step
  kit.spawnPlans.push({ pieces: [STOP_AT('ab12cd34', 2, 2, 'push-tags', '태그를 원격에 올림')], code: 11 }, { pieces: ['v1.0 올림\n'], code: 0 })
  await ui.press({ key: 'gear-run-ship' })
  await ui.press({ key: 'gear-confirm-yes-ship' })
  expect(kit.gearCalls.slice(-3)).toEqual(['spawn run ship', 'run confirm --question SCV 창에서 받은 답 [기어 확인 ab12cd34:2] --answer 실행', 'spawn resume ab12cd34'])
  expect(await text(ui, /^│ v1/)).toBe('│ v1.0 올림')
  // a stop at a step the pane's question did not name: one press does not cover it — the card asks again, and
  // 취소 there writes the refusal down and runs nothing more
  kit.spawnPlans.push({ pieces: [STOP_AT('ffff0001', 3, 3, 'delete-remote', '원격 가지를 지움')], code: 11 })
  await ui.press({ key: 'gear-run-ship' })
  await ui.press({ key: 'gear-confirm-yes-ship' })
  expect(kit.gearCalls.at(-1)).toBe('spawn run ship')
  const again = await drawnText($)
  expect(again).toContain('다음 단계도 밖으로 나감 — 3/3 delete-remote — 원격 가지를 지움')
  expect(again).toContain('git push --tags')
  await ui.press({ key: 'gear-confirm-no-ship' })
  expect(kit.gearCalls.at(-1)).toBe('run confirm --question SCV 창에서 받은 답 [기어 확인 ffff0001:3] --answer 실행하지 않음')
  expect(kit.gearCalls.filter(one => one.startsWith('spawn resume'))).toEqual(['spawn resume ab12cd34'])
  // 실행 there goes on from that step: the go-ahead is written down, then resume
  kit.spawnPlans.push({ pieces: [STOP_AT('ffff0002', 3, 3, 'delete-remote', '원격 가지를 지움')], code: 11 }, { pieces: ['지움\n'], code: 0 })
  await ui.press({ key: 'gear-run-ship' })
  await ui.press({ key: 'gear-confirm-yes-ship' })
  await ui.press({ key: 'gear-confirm-yes-ship' })
  expect(kit.gearCalls.slice(-2)).toEqual(['run confirm --question SCV 창에서 받은 답 [기어 확인 ffff0002:3] --answer 실행', 'spawn resume ffff0002'])
  await ui.unmount()
})

test('direct T13 판단 단계가 든 기어는 창이 돌리지 않는다 — 기어 줄의 버튼이 [대화로]이고 입력창에 기어 명령을 넣는다', async ($, on) => {
  const kit = directKit(on)
  const { fills } = promptEngine(on)
  const went = sends(on)
  // an older SCV: it does not print this gear's values
  delete kit.asks.tidy
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await labelOf(ui, 'gear-use-review')).toBe('대화로')
  expect(await has(ui, 'gear-run-review')).toBe(false)
  await ui.press({ key: 'gear-use-review' })

  expect(kit.spawns).toHaveLength(0)
  expect(kit.gearCalls).toHaveLength(0)
  expect(fills).toEqual([{ text: '/scv:gear run review', mode: 'replace' }])
  expect(went).toHaveLength(0)
  // a gear the pane would run, but whose values SCV could not say: the press goes to the conversation too, and
  // from then on its line says so
  expect(await labelOf(ui, 'gear-run-tidy')).toBe('실행')
  await ui.press({ key: 'gear-run-tidy' })
  expect(kit.spawns).toHaveLength(0)
  expect(fills).toHaveLength(2)
  expect(fills[1]?.text).toContain('/scv:gear run tidy')
  expect(await labelOf(ui, 'gear-use-tidy')).toBe('대화로')
  expect(await has(ui, 'gear-run-tidy')).toBe(false)
  await ui.press({ key: 'gear-use-tidy' })
  expect(kit.gearCalls).toEqual(['run ask tidy'])
  expect(went).toHaveLength(0)
  await ui.unmount()
})

test('direct T14 오래 도는 실행 — 도는 동안 끝 줄과 걸린 시간, 끝나면 결과와 알림 한 번, 멈추면 멈췄다고', async ($, on) => {
  expect(runView({ tail: '받는 중 1/3\n받는 중 2/3\n', elapsedMs: 45_000, exitCode: null, isStopped: false })).toEqual(['돌리는 중 · 45초', '받는 중 2/3'])
  expect(runView({ tail: '', elapsedMs: 200, exitCode: null, isStopped: false })).toEqual(['돌리는 중', '아직 출력 없음'])
  expect(runView({ tail: 'a\n\u001b[32mRELEASE_OK\u001b[0m\n', elapsedMs: 72_000, exitCode: 0, isStopped: false })).toEqual(['끝남 · 1분 12초', 'a', 'RELEASE_OK'])
  expect(runView({ tail: '', elapsedMs: 0, exitCode: 0, isStopped: false })).toEqual(['끝남 — 출력 없음'])
  expect(runView({ tail: 'GEAR_ERROR: 없음\n', elapsedMs: 0, exitCode: 1, isStopped: false })).toEqual(['실패 — 종료 코드 1', 'GEAR_ERROR: 없음'])
  expect(runView({ tail: '받는 중 2/3\n', elapsedMs: 5_000, exitCode: null, isStopped: true })).toEqual(['멈춤 — 누른 대로 멈춤 · 5초', '받는 중 2/3'])
  expect(runView({ tail: Array.from({ length: 15 }, (_, i) => `줄 ${i + 1}`).join('\n'), elapsedMs: 0, exitCode: 0, isStopped: false }).slice(0, 3)).toEqual(['끝남', '… 앞 3줄 줄임', '줄 4'])
  const clock = mock.clock(on, { now: 1_000_000 })
  const kit = directKit(on, true)
  const gates: (() => void)[] = []
  const held = () => new Promise<void>(open => gates.push(open))
  const told = () => kit.notices.filter(one => one.includes('기어'))
  // the running step's output, as SCV keeps it in the run's state folder until the step ends
  const stepFile = { mtimeMs: 0 }
  on('fs.stat', (_, e) =>
    stepFile.mtimeMs > 0 && /scv\/journal\/\.gear-run\/(aa11bb22|zz99zz99)\/next$/.test(e.path)
      ? ({ value: { kind: 'file', size: 20, mtimeMs: stepFile.mtimeMs, isLink: false } } as never)
      : { deny: `ENOENT ${e.path}` },
  )
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-tidy' })
  // a run that does not end by itself: it goes on behind, and the card follows it — SCV hands nothing on until
  // the step ends, so the last line comes from the state folder that appeared with the run
  kit.spawnPlans.push({ gate: held(), after: ['치운 파일 3개\n'], code: 0 })
  await ui.press({ key: 'gear-run-tidy' })
  expect(await drawnText($)).toContain('│ 아직 출력 없음')
  // two state folders appeared: SCV writes the gear's name in each (`name`), so another gear's run — started
  // elsewhere at the same moment — is not taken for this one. (`given`, the values a run was started with, is
  // there only when values were given: this run has none, and the pane never reads it.)
  kit.extraDirs['scv/journal/.gear-run'] = ['zz99zz99', 'aa11bb22']
  kit.extra['scv/journal/.gear-run/zz99zz99/name'] = 'ci-all\n'
  kit.extra['scv/journal/.gear-run/zz99zz99/next'] = '남의 실행이 쓴 줄\n'
  kit.extra['scv/journal/.gear-run/aa11bb22/name'] = 'tidy\n'
  kit.extra['scv/journal/.gear-run/aa11bb22/next'] = '셈 1/20\n셈 2/20\n'
  stepFile.mtimeMs = 5
  await clock.advance(45_000)
  const running = await drawnText($)
  expect(running).toContain('│ 돌리는 중 · 45초')
  expect(running).toContain('│ 셈 2/20')
  expect(running).not.toContain('남의 실행이 쓴 줄')
  expect(await has(ui, 'gear-stop-tidy')).toBe(true)
  expect(await has(ui, 'gear-run-tidy')).toBe(false)
  expect(told()).toHaveLength(0)
  // it ends: the result stays on the card, and it is announced once
  gates[0]?.()
  await settle()
  const ended = await drawnText($)
  expect(ended).toContain('│ 끝남 · 45초')
  expect(ended).toContain('│ 치운 파일 3개')
  expect(await has(ui, 'gear-stop-tidy')).toBe(false)
  expect(told()).toHaveLength(1)
  expect(told()[0]).toContain('기어 끝남 — 임시 파일을 치움')
  // 멈춤: the card says so at once, the command is told to end, and what it writes afterwards changes nothing
  // (this one writes a line itself before it hangs: that line is the one shown)
  kit.spawnPlans.push({ pieces: ['받는 중 1/3\n'], gate: held(), after: ['늦은 줄\n'], code: 0 })
  await ui.press({ key: 'gear-run-tidy' })
  await clock.advance(6_000)
  expect(await drawnText($)).toContain('│ 받는 중 1/3')
  await ui.press({ key: 'gear-stop-tidy' })
  expect(await drawnText($)).toContain('│ 멈춤 — 누른 대로 멈춤 · 6초')
  expect(await has(ui, 'gear-run-tidy')).toBe(true)
  gates[1]?.()
  await settle()
  const stopped = await drawnText($)
  expect(stopped).toContain('│ 멈춤 — 누른 대로 멈춤 · 6초')
  expect(stopped).not.toContain('늦은 줄')
  expect(kit.spawnEnds.count).toBe(2)
  expect(told()).toHaveLength(1)
  await ui.unmount()
})

test('direct T15 사용함 — 창이 돌릴 수 있으면 창이 돌리고 보내지 않는다, 판단 단계가 든 기어는 전처럼 한 줄과 함께 간다', async ($, on) => {
  const gears = parseGears(DIRECT)
  expect(hintNote(gears.find(one => one.name === 'tidy')!, true)).toBe('사용함: 창에서 바로 돌림 · 그대로 보내도 이 방법으로 합니다')
  expect(hintNote(gears.find(one => one.name === 'review')!, true)).toBe('그대로 보내도 이 방법으로 합니다')
  expect(hintNote(gears.find(one => one.name === 'tidy')!, false)).toBe('그대로 보내도 이 방법으로 합니다')
  const kit = directKit(on)
  const { fills, box } = promptEngine(on)
  const went = sends(on)
  await start($)
  // a gear with nothing to set, effect: the pane runs it — no text is sent and the prompt box is left as it is
  box.text = '임시 파일 정리해 줘'
  await boxIs($, box.text)
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  await band.press({ key: 'gear-hint-use' })
  expect(kit.spawns.map(one => one.argv)).toEqual([gearLaunchArgv(['bash', GEAR_SH, 'run', 'tidy'])])
  expect(went).toHaveLength(0)
  expect(fills).toHaveLength(0)
  expect(await bandText($)).not.toContain('저장해 둔 방법')
  expect(await drawnText($)).toContain('│ 끝남')
  // sent afterwards as it is, the text is not given the gear's line: the pane already ran it
  await $.prompt.submit(typed(box.text))
  expect(went).toEqual(['임시 파일 정리해 줘'])
  await band.unmount()
  // a gear with a judgment step: as before 0.4.0 — the text goes now, with the gear's line at its end
  box.text = '바뀐 것 검토하고 판단해 줘'
  await boxIs($, box.text)
  const second = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  await second.press({ key: 'gear-hint-use' })
  expect(kit.spawns).toHaveLength(1)
  expect(went).toHaveLength(2)
  expect(went[1]).toBe(
    '바뀐 것 검토하고 판단해 줘\n\n[SCV 기어] 이 요청에 맞는 저장해 둔 방법이 있음: review — 이 기어로 해 주세요(/scv:gear run review). 값은 위 요청에서 읽고, 없는 값은 물어 주세요.',
  )
  expect(fills).toEqual([{ text: '', mode: 'replace' }])
  await second.unmount()
})

test('direct T15b 사용함 — 값이 필요하면 창에 값 칸이 뜨고, Claude 에게 맡기기를 누르면 적어 둔 글이 한 줄과 함께 간다', async ($, on) => {
  const kit = directKit(on)
  const { fills, box } = promptEngine(on)
  const went = sends(on)
  await start($)
  box.text = '시험 전부 돌려 줘'
  await boxIs($, box.text)
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  await band.press({ key: 'gear-hint-use' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  // the values block is open in the pane: nothing ran, nothing was sent
  expect(await labelOf(ui, 'gear-pick-ci-all-os-0')).toBe('● mac')
  expect(kit.spawns).toHaveLength(0)
  expect(went).toHaveLength(0)
  expect(kit.opened.length).toBeGreaterThan(1)
  await ui.press({ key: 'gear-chat-ci-all' })
  expect(kit.spawns).toHaveLength(0)
  expect(went).toEqual([
    '시험 전부 돌려 줘\n\n[SCV 기어] 이 요청에 맞는 저장해 둔 방법이 있음: ci-all — 이 기어로 해 주세요(/scv:gear run ci-all). 값은 위 요청에서 읽고, 없는 값은 물어 주세요.',
  ])
  expect(fills).toEqual([{ text: '', mode: 'replace' }])
  expect(await has(ui, 'gear-go-ci-all')).toBe(false)
  await ui.unmount()
  await band.unmount()
})

test('direct T16 결과를 대화에 붙이기는 누를 때만 — 입력창에 들어가고 보내지는 않는다', async ($, on) => {
  expect(gearPaste('tidy', ['끝남', '치운 파일 3개'])).toBe('기어 tidy 를 SCV 창에서 돌린 결과:\n끝남\n치운 파일 3개')
  const kit = directKit(on)
  const { fills, box } = promptEngine(on)
  const went = sends(on)
  kit.proc.stdout = '치운 파일 3개\n'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-tidy' })
  expect(await has(ui, 'gear-paste-tidy')).toBe(false)
  await ui.press({ key: 'gear-run-tidy' })

  // not pressed: the prompt box is as it was
  expect(fills).toHaveLength(0)
  await ui.press({ key: 'gear-paste-tidy' })
  expect(fills).toEqual([{ text: '기어 tidy 를 SCV 창에서 돌린 결과:\n끝남\n치운 파일 3개', mode: 'replace' }])
  // what the person already typed stays, the result after it
  box.text = '이 결과를 보고'
  await ui.press({ key: 'gear-paste-tidy' })
  expect(fills[1]).toEqual({ text: '\n\n기어 tidy 를 SCV 창에서 돌린 결과:\n끝남\n치운 파일 3개', mode: 'append' })
  expect(went).toHaveLength(0)
  expect(kit.spawns).toHaveLength(1)
  await ui.unmount()
})

// ── after pane 0.5.0: the word dictionary card ─────────────────────────────────────────
import { MIRROR_ACTS, actLabel, fromMirrorLine, checkWord, formsLine, isActText, parseAct, parseWords, wireTail, wordLine, wordsAddArgv, wordsCommand, wordsFold, wordsFormKind, wordsRemoveArgv, wordsSaid } from './model'

const WORDS_SH = `${CORE_DIR}/scripts/words.sh`
const WORDS_TSV = ['# 피할 말\t바꿀 말\t변형\t메모', '', '재다\t측정하다\t잰, 재서, 재 본\t단위가 있는 값에', '돌리다\t실행하다\t\t', '까먹다\t잊다\t까먹은, 까먹어서\t'].join('\n')
// a project with SCV installed and this dictionary file (null: no file yet)
const wordsKit = (on: On, words: string | null = WORDS_TSV, opts: { isInstalled?: boolean } = {}) => {
  const kit = engine(on, {})
  withProject(kit, opts)
  if (words !== null) kit.extra['scv/words/WORDS.tsv'] = words

  return kit
}
const wordsRuns = (kit: { runs: { argv: string[]; cwd?: string }[] }) => kit.runs.filter(one => one.argv[1]?.endsWith('/scripts/words.sh'))
const hasInput = async (ui: { find: (q: { type: 'Input'; key: string }) => Promise<unknown> }, key: string) => Boolean(await ui.find({ type: 'Input', key }))
// the card is folded to its one line until that line is pressed
const openWords = (ui: { press: (q: { key: string }) => Promise<unknown> }) => ui.press({ key: 'words-toggle' })

test('words T1 순수부 — 사전 읽기 · 접기 · 저장 전 검사 · 명령의 낱말 · 본체가 한 말', () => {
  expect(parseWords(WORDS_TSV)).toEqual([
    { avoid: '재다', use: '측정하다', forms: ['잰', '재서', '재 본'], note: '단위가 있는 값에' },
    { avoid: '돌리다', use: '실행하다', forms: [], note: '' },
    { avoid: '까먹다', use: '잊다', forms: ['까먹은', '까먹어서'], note: '' },
  ])
  expect(parseWords(null)).toEqual([])
  // the avoided word is the key (a later line replaces); a line without both words is skipped
  expect(parseWords('재다\t측정\r\n재다\t계측\t잰\n빈말\t\n\t없음\n한 칸뿐\n  # 들여 쓴 주석\t x')).toEqual([{ avoid: '재다', use: '계측', forms: ['잰'], note: '' }])
  expect(wordLine({ avoid: '재다', use: '측정하다' })).toBe('재다 → 측정하다')
  expect(formsLine({ forms: ['잰', '재서'] })).toBe('잰 · 재서')
  expect(formsLine({ forms: [] })).toBe(null)
  const ten = parseWords(Array.from({ length: 10 }, (_, i) => `말${i}\t바꿈${i}`).join('\n'))
  expect(wordsFold(ten, false).shown).toHaveLength(8)
  expect(wordsFold(ten, false).hidden).toBe(2)
  expect(wordsFold(ten, true).hidden).toBe(0)

  expect(checkWord({ avoid: ' 재다 ', use: '측정하다', forms: '잰 ,재서,, 재 본' })).toEqual({ isOk: true, word: { avoid: '재다', use: '측정하다', forms: '잰, 재서, 재 본' } })
  expect(checkWord({ avoid: '', use: '측정' })).toEqual({ isOk: false, reason: '저장하지 않음 — 피할 말과 바꿀 말을 모두 적어 주세요' })
  expect(checkWord({ avoid: '재\t다', use: '측정' }).isOk).toBe(false)
  expect(checkWord({ avoid: '재다', use: '측\n정' }).isOk).toBe(false)
  expect(checkWord({ avoid: '재다', use: '재다' }).isOk).toBe(false)
  expect(checkWord({ avoid: '가'.repeat(81), use: '측정' }).isOk).toBe(false)
  expect(checkWord({ avoid: 7, use: '측정' }).isOk).toBe(false)

  // every typed text is one word of the command, after its own flag
  expect(wordsAddArgv(CORE_DIR, { avoid: '재다', use: '측정하다', forms: '' })).toEqual(['bash', WORDS_SH, 'add', '--avoid', '재다', '--use', '측정하다'])
  expect(wordsAddArgv(CORE_DIR, { avoid: '재다', use: '측정하다', forms: '잰, 재서' }, '메모')).toEqual(['bash', WORDS_SH, 'add', '--avoid', '재다', '--use', '측정하다', '--forms', '잰, 재서', '--note', '메모'])
  expect(wordsRemoveArgv(CORE_DIR, '재다')).toEqual(['bash', WORDS_SH, 'remove', '재다'])
  expect(wordsCommand({ avoid: '재다', use: '측정하다' })).toBe('/scv:words add 재다 → 측정하다')

  expect(wordsSaid({ exitCode: 0, stdout: 'WORDS_SAVED: 재다 → 측정하다\n', stderr: '' })).toEqual({ kind: 'done', line: '저장함: 재다 → 측정하다' })
  expect(wordsSaid({ exitCode: 0, stdout: 'WORDS_REMOVED: 재다\n', stderr: '' })).toEqual({ kind: 'done', line: '지움: 재다' })
  expect(wordsSaid({ exitCode: 2, stdout: '', stderr: 'WORDS_ERROR: 탭은 넣을 수 없음\n' })).toEqual({ kind: 'error', line: '사전을 바꾸지 못함 — 탭은 넣을 수 없음' })
  expect(wordsSaid({ exitCode: 1, stdout: 'WORDS_ERROR: 없는 말\n', stderr: '' }).kind).toBe('error')
  // an SCV without the command (no such file, or it prints something else), or a run that never started
  expect(wordsSaid({ exitCode: 127, stdout: '', stderr: 'bash: words.sh: No such file or directory\n' })).toEqual({ kind: 'none' })
  expect(wordsSaid({ exitCode: 0, stdout: '사용법: …\n', stderr: '' })).toEqual({ kind: 'none' })
  expect(wordsSaid({ exitCode: 1, stdout: 'WORDS_SAVED: 재다 → 측정\n', stderr: '' })).toEqual({ kind: 'none' })
  expect(wordsSaid(undefined)).toEqual({ kind: 'none' })

  // where the card takes a new entry: its own form, the slash command (no field here), a line (no field, a mirror)
  expect(wordsFormKind({ controls: true, input: true, isMirror: false })).toBe('form')
  expect(wordsFormKind({ controls: true, input: true, isMirror: true })).toBe('form')
  expect(wordsFormKind({ controls: true, input: false, isMirror: false })).toBe('command')
  expect(wordsFormKind({ controls: true, input: false, isMirror: true })).toBe('none')
  expect(wordsFormKind({ controls: false, input: true, isMirror: true })).toBe('hidden')
  expect(paneSections({ plan: false, blocks: false, project: true, words: true })).toEqual(['limits', 'askMode', 'gears', 'words'])
  // with a plan: right under the steps, above 'more'
  expect(paneSections({ plan: true, blocks: false, project: true, words: true })).toEqual(['limits', 'askMode', 'gears', 'steps', 'words', 'more'])
  expect(paneSections({ plan: true, blocks: true, project: true, words: true })).toEqual(['limits', 'askMode', 'gears', 'blocks', 'steps', 'words', 'more'])
  expect(paneSections({ plan: true, blocks: false, project: false, words: true })).toEqual(['limits', 'steps', 'more'])
})

test('words T2 사전이 비어도 칸이 있다 — 무엇을 위한 것인지 한 줄과 예, 그리고 넣는 칸', async ($, on) => {
  wordsKit(on, null)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await openWords(ui)
  const drawn = await drawnText($)

  expect(await labelOf(ui, 'words-toggle')).toBe('▾ 낱말 사전 0')
  expect(drawn).toContain('예: 재다 → 측정하다')
  expect(drawn.indexOf('저장해 둔 일(기어)')).toBeLessThan(drawn.indexOf('낱말 사전 0'))
  expect(await hasInput(ui, 'words-avoid-0')).toBe(true)
  expect(await hasInput(ui, 'words-use-0')).toBe(true)
  expect(await hasInput(ui, 'words-forms-0')).toBe(true)
  expect(await labelOf(ui, 'words-save')).toBe('저장')
  expect((await ui.find({ type: 'Input', key: 'words-avoid-0' }))?.props.label).toBe('피할 말')
  expect((await ui.find({ type: 'Input', key: 'words-use-0' }))?.props.label).toBe('바꿀 말')
  expect((await ui.find({ type: 'Input', key: 'words-forms-0' }))?.props.label).toBe('변형(쉼표로)')
  await ui.unmount()
})

test('words T3 낱말마다 한 줄 — 피할 말 → 바꿀 말, 아래에 변형. 변형이 없으면 Claude 가 채운다고 하고 채우기는 입력창에 명령을 넣는다', async ($, on) => {
  wordsKit(on)
  const { fills } = promptEngine(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await openWords(ui)
  const drawn = await drawnText($)

  expect(await labelOf(ui, 'words-toggle')).toBe('▾ 낱말 사전 3')
  expect(await text(ui, /^재다 →/)).toBe('재다 → 측정하다')
  expect(await text(ui, /^잰 ·/)).toBe('잰 · 재서 · 재 본')
  expect(await text(ui, /^돌리다 →/)).toBe('돌리다 → 실행하다')
  expect(await text(ui, /^변형 없음/)).toBe('변형 없음 — Claude 가 채움')
  expect(drawn).not.toContain('피할 말\\t')
  expect(drawn).not.toContain('단위가 있는 값에')
  // only the entry without forms has the button
  expect(await has(ui, 'words-fill-0')).toBe(false)
  expect(await labelOf(ui, 'words-fill-1')).toBe('채우기')
  expect(await labelOf(ui, 'words-edit-0')).toBe('고치기')
  expect(await labelOf(ui, 'words-remove-0')).toBe('지우기')
  await ui.press({ key: 'words-fill-1' })
  expect(fills).toEqual([{ text: '/scv:words fill', mode: 'replace' }])
  expect(await text(ui, /^입력창에 넣음: \/scv:words fill/)).toBe('입력창에 넣음: /scv:words fill — 보내면 Claude 가 빈 변형을 채웁니다')
  await ui.unmount()
})

test('words T4 저장 — 본체의 사전 명령을 프로젝트 폴더에서, 적은 글은 낱말 하나씩의 값으로 부르고, 한 말을 칸에 보인다', async ($, on) => {
  const kit = wordsKit(on, null)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await openWords(ui)
  // quotes, a semicolon, a command substitution: each still one word after its flag
  const avoid = '재"다; rm -rf x'
  const use = "측정 '하다' $(id)"
  await ui.input({ key: 'words-avoid-0', text: avoid, kind: 'change' })
  await ui.input({ key: 'words-use-0', text: use, kind: 'change' })
  kit.proc.stdout = `WORDS_SAVED: ${avoid} → ${use}\n`
  kit.extra['scv/words/WORDS.tsv'] = `${avoid}\t${use}\t\t\n`
  await ui.press({ key: 'words-save' })
  await settle()

  expect(wordsRuns(kit)).toHaveLength(1)
  expect(wordsRuns(kit)[0]?.argv).toEqual(['bash', WORDS_SH, 'add', '--avoid', avoid, '--use', use])
  expect(wordsRuns(kit)[0]?.cwd).toBe('/work')
  expect(await text(ui, /^저장함/)).toBe(`저장함: ${avoid} → ${use}`)
  // read again: the entry is listed, the card stays unfolded, and the form is a new, empty one
  expect(await labelOf(ui, 'words-toggle')).toBe('▾ 낱말 사전 1')
  expect(await hasInput(ui, 'words-avoid-0')).toBe(false)
  expect(await hasInput(ui, 'words-avoid-1')).toBe(true)
  // with forms, saved by Enter in the last field: the list goes as one word, tidied
  await ui.input({ key: 'words-avoid-1', text: '돌리다', kind: 'change' })
  await ui.input({ key: 'words-use-1', text: '실행하다' })
  kit.proc.stdout = 'WORDS_SAVED: 돌리다 → 실행하다\n'
  await ui.input({ key: 'words-forms-1', text: '돌린 ,돌려서,, 돌리는' })
  await settle()
  expect(wordsRuns(kit)).toHaveLength(2)
  expect(wordsRuns(kit)[1]?.argv).toEqual(['bash', WORDS_SH, 'add', '--avoid', '돌리다', '--use', '실행하다', '--forms', '돌린, 돌려서, 돌리는'])
  await ui.unmount()
})

test('words T5 본체가 거절하면 그 이유를 보이고 적은 글은 남는다 — 빈 칸이면 아예 부르지 않는다', async ($, on) => {
  const kit = wordsKit(on)
  const { fills } = promptEngine(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await openWords(ui)
  await ui.press({ key: 'words-save' })
  await settle()
  expect(wordsRuns(kit)).toHaveLength(0)
  expect(await text(ui, /^저장하지 않음/)).toBe('저장하지 않음 — 피할 말과 바꿀 말을 모두 적어 주세요')

  await ui.input({ key: 'words-avoid-0', text: '재다', kind: 'change' })
  await ui.input({ key: 'words-use-0', text: '계측하다', kind: 'change' })
  kit.procEnd.exitCode = 2
  kit.procEnd.stderr = 'WORDS_ERROR: 바꿀 말이 다른 낱말의 피할 말입니다\n'
  await ui.press({ key: 'words-save' })
  await settle()
  expect(wordsRuns(kit)).toHaveLength(1)
  expect(await text(ui, /^사전을 바꾸지 못함/)).toBe('사전을 바꾸지 못함 — 바꿀 말이 다른 낱말의 피할 말입니다')
  // refused: nothing goes to the prompt box, and the form is the same one
  expect(fills).toHaveLength(0)
  expect(await hasInput(ui, 'words-avoid-0')).toBe(true)
  await ui.unmount()
})

test('words T6 지우기는 그 자리에서 한 번 묻는다 — 취소면 아무것도 부르지 않고, 지우기면 본체 명령으로 지운다', async ($, on) => {
  const kit = wordsKit(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await openWords(ui)
  await ui.press({ key: 'words-remove-0' })
  expect(await text(ui, /^지울까요/)).toBe('지울까요?')
  expect(await labelOf(ui, 'words-remove-yes')).toBe('지우기')
  expect(await labelOf(ui, 'words-remove-no')).toBe('취소')
  // the asked entry's own buttons are gone while it is asked about
  expect(await has(ui, 'words-remove-0')).toBe(false)
  await ui.press({ key: 'words-remove-no' })
  expect(wordsRuns(kit)).toHaveLength(0)
  expect(await drawnText($)).not.toContain('지울까요?')

  await ui.press({ key: 'words-remove-0' })
  kit.proc.stdout = 'WORDS_REMOVED: 재다\n'
  kit.extra['scv/words/WORDS.tsv'] = WORDS_TSV.split('\n').filter(line => !line.startsWith('재다')).join('\n')
  await ui.press({ key: 'words-remove-yes' })
  await settle()
  expect(wordsRuns(kit)).toHaveLength(1)
  expect(wordsRuns(kit)[0]?.argv).toEqual(['bash', WORDS_SH, 'remove', '재다'])
  expect(wordsRuns(kit)[0]?.cwd).toBe('/work')
  expect(await text(ui, /^지움/)).toBe('지움: 재다')
  expect(await labelOf(ui, 'words-toggle')).toBe('▾ 낱말 사전 2')
  expect(await drawnText($)).not.toContain('재다 → 측정하다')
  await ui.unmount()
})

test('words T7 본체를 못 찾거나 사전 명령이 없는 옛 본체면 입력창에 명령을 넣고 그렇게 말한다', async ($, on) => {
  const kit = wordsKit(on, null, { isInstalled: false })
  const { fills } = promptEngine(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await openWords(ui)
  await ui.input({ key: 'words-avoid-0', text: '재다', kind: 'change' })
  await ui.input({ key: 'words-use-0', text: '측정하다', kind: 'change' })
  await ui.press({ key: 'words-save' })
  await settle()

  expect(wordsRuns(kit)).toHaveLength(0)
  expect(fills).toEqual([{ text: '/scv:words add 재다 → 측정하다', mode: 'replace' }])
  expect(await text(ui, /^바로 저장하지 못해/)).toBe('바로 저장하지 못해 입력창에 넣음: /scv:words add 재다 → 측정하다')
  await ui.unmount()
})

test('words T7b 옛 본체 — 명령이 돌았지만 저장했다는 말이 없으면 입력창으로 넘긴다(지우기도)', async ($, on) => {
  const kit = wordsKit(on)
  const { fills } = promptEngine(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await openWords(ui)
  kit.procEnd.exitCode = 127
  kit.procEnd.stderr = `bash: ${WORDS_SH}: No such file or directory\n`
  await ui.input({ key: 'words-avoid-0', text: '살피다', kind: 'change' })
  await ui.input({ key: 'words-use-0', text: '확인하다', kind: 'change' })
  await ui.press({ key: 'words-save' })
  await settle()
  expect(wordsRuns(kit)).toHaveLength(1)
  expect(fills).toEqual([{ text: '/scv:words add 살피다 → 확인하다', mode: 'replace' }])

  await ui.press({ key: 'words-remove-0' })
  await ui.press({ key: 'words-remove-yes' })
  await settle()
  expect(fills[1]).toEqual({ text: '/scv:words remove 재다', mode: 'replace' })
  expect(await text(ui, /^바로 지우지 못해/)).toBe('바로 지우지 못해 입력창에 넣음: /scv:words remove 재다')
  await ui.unmount()
})

test('words T8 여덟 줄까지 보이고 나머지는 N개 더 보기 — 고치기는 그 낱말을 칸에 열고, 메모는 남고, 피할 말을 바꾸면 옛 줄은 지운다', async ($, on) => {
  const many = Array.from({ length: 11 }, (_, i) => `말${i}\t바꿈${i}\t변형${i}\t${i === 2 ? '남길 메모' : ''}`).join('\n')
  const kit = wordsKit(on, many)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await openWords(ui)
  expect(await text(ui, /^말7 →/)).toBe('말7 → 바꿈7')
  expect(await text(ui, /^말8 →/)).toBeUndefined()
  expect(await labelOf(ui, 'words-all')).toBe('3개 더 보기')
  await ui.press({ key: 'words-all' })
  expect(await text(ui, /^말10 →/)).toBe('말10 → 바꿈10')
  expect(await has(ui, 'words-all')).toBe(false)

  // 고치기: the entry's own words are in the fields
  await ui.press({ key: 'words-edit-2' })
  expect(await text(ui, /^고치기 —/)).toBe('고치기 — 말2 → 바꿈2')
  expect((await ui.find({ type: 'Input', key: 'words-avoid-1' }))?.props.value).toBe('말2')
  expect((await ui.find({ type: 'Input', key: 'words-use-1' }))?.props.value).toBe('바꿈2')
  expect((await ui.find({ type: 'Input', key: 'words-forms-1' }))?.props.value).toBe('변형2')
  // saved as it stands: nothing is run
  await ui.press({ key: 'words-save' })
  await settle()
  expect(wordsRuns(kit)).toHaveLength(0)
  expect(await text(ui, /^바뀐 것이 없어/)).toBe('바뀐 것이 없어 그대로 둠')
  // the other word changed: the same key is saved again, with its note
  await ui.press({ key: 'words-edit-2' })
  await ui.input({ key: 'words-use-3', text: '새 바꿈', kind: 'change' })
  kit.proc.stdout = 'WORDS_SAVED: 말2 → 새 바꿈\n'
  await ui.press({ key: 'words-save' })
  await settle()
  expect(wordsRuns(kit).map(one => one.argv.slice(2))).toEqual([['add', '--avoid', '말2', '--use', '새 바꿈', '--forms', '변형2', '--note', '남길 메모']])
  // the avoided word changed: the new entry goes in, then the old one is taken out
  await ui.press({ key: 'words-edit-2' })
  await ui.input({ key: 'words-avoid-5', text: '새말', kind: 'change' })
  kit.proc.stdout = 'WORDS_SAVED: 새말 → 바꿈2\n'
  await ui.press({ key: 'words-save' })
  await settle()
  expect(wordsRuns(kit).slice(1).map(one => one.argv.slice(2))).toEqual([['add', '--avoid', '새말', '--use', '바꿈2', '--forms', '변형2', '--note', '남길 메모'], ['remove', '말2']])
  // 취소 leaves the form empty again
  await ui.press({ key: 'words-edit-0' })
  expect(await labelOf(ui, 'words-edit-cancel')).toBe('취소')
  await ui.press({ key: 'words-edit-cancel' })
  expect(await text(ui, /^낱말 추가$/)).toBe('낱말 추가')
  await ui.unmount()
})

test('words T9 기본은 접힘 — 한 줄만 보이고, 누르면 펼치고, 다시 누르면 접힌다. 접혀도 방금 한 일의 결과 줄은 남는다', async ($, on) => {
  const kit = wordsKit(on)
  const { fills } = promptEngine(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const isFolded = async () => {
    const drawn = await drawnText($)
    for (const gone of ['재다 → 측정하다', '잰 · 재서 · 재 본', '변형 없음', 'Claude 가 왼쪽 말이나', '낱말 추가']) expect(drawn).not.toContain(gone)
    for (const key of ['words-edit-0', 'words-remove-0', 'words-fill-1', 'words-save', 'words-all']) expect(await has(ui, key)).toBe(false)
    expect(await hasInput(ui, 'words-avoid-0')).toBe(false)
  }

  expect(await labelOf(ui, 'words-toggle')).toBe('▸ 낱말 사전 3')
  await isFolded()
  await openWords(ui)
  expect(await labelOf(ui, 'words-toggle')).toBe('▾ 낱말 사전 3')
  expect(await text(ui, /^Claude 가 왼쪽/)).toBe('Claude 가 왼쪽 말이나 그 변형을 쓰려 할 때 오른쪽 말로 바꿔 씁니다')
  expect(await text(ui, /^재다 →/)).toBe('재다 → 측정하다')
  expect(await text(ui, /^낱말 추가$/)).toBe('낱말 추가')
  expect(await has(ui, 'words-save')).toBe(true)
  expect(await hasInput(ui, 'words-avoid-0')).toBe(true)
  await openWords(ui)
  expect(await labelOf(ui, 'words-toggle')).toBe('▸ 낱말 사전 3')
  await isFolded()
  // folding and unfolding ran nothing and put nothing into the prompt box
  expect(wordsRuns(kit)).toHaveLength(0)
  expect(fills).toHaveLength(0)

  // a removal done while unfolded: its result line stays under the one line after the card is folded
  await openWords(ui)
  await ui.press({ key: 'words-remove-0' })
  kit.proc.stdout = 'WORDS_REMOVED: 재다\n'
  kit.extra['scv/words/WORDS.tsv'] = WORDS_TSV.split('\n').filter(line => !line.startsWith('재다')).join('\n')
  await ui.press({ key: 'words-remove-yes' })
  await settle()
  await openWords(ui)
  expect(await labelOf(ui, 'words-toggle')).toBe('▸ 낱말 사전 2')
  expect(await text(ui, /^지움/)).toBe('지움: 재다')
  expect(await drawnText($)).not.toContain('돌리다 → 실행하다')
  await ui.unmount()
})

test('words T10 자리 — 계획이 없으면 안내 두 줄 바로 아래, 계획이 있으면 단계 흐름 아래 · 더 보기 위', async ($, on) => {
  wordsKit(on)
  await start($)
  const none = await drawnText($)
  const at = (drawn: string, part: string) => {
    expect(drawn).toContain(part)

    return drawn.indexOf(part)
  }

  expect(at(none, '저장해 둔 일(기어) 3')).toBeLessThan(at(none, '진행 중인 SCV 계획이 없습니다'))
  expect(at(none, '진행 중인 SCV 계획이 없습니다')).toBeLessThan(at(none, '확인한 곳: /work/scv/promote'))
  expect(at(none, '확인한 곳: /work/scv/promote')).toBeLessThan(at(none, '▸ 낱말 사전 3'))
  // drawn once, and no other line stands between the two lines and it
  expect(none.split('낱말 사전 3')).toHaveLength(2)
  expect(none.slice(at(none, '확인한 곳: /work/scv/promote'), at(none, '▸ 낱말 사전 3'))).not.toContain('"type":"Text"')
})

test('words T10b 자리 — 계획이 있을 때: 묻기 방식 · 기어 · 단계 흐름 다음에 낱말 사전, 그 다음이 더 보기', async ($, on) => {
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE, tests: ['T1 하나'] }) })
  withProject(kit)
  kit.extra['scv/words/WORDS.tsv'] = WORDS_TSV
  kit.store.delete('scv-dashboard:more')
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const order = async () => {
    const drawn = await drawnText($)

    return ['결정마다 물어보기', '저장해 둔 일(기어) 3', '단계 흐름', '단계를 누르면 자세히', '낱말 사전 3', '"key":"more-toggle"'].map(part => {
      expect(drawn).toContain(part)

      return drawn.indexOf(part)
    })
  }
  const sorted = (list: number[]) => [...list].sort((a, b) => a - b)

  expect(await labelOf(ui, 'words-toggle')).toBe('▸ 낱말 사전 3')
  expect(await order()).toEqual(sorted(await order()))
  // folded: no line stands between it and the 'more' button
  const folded = await drawnText($)
  expect(folded.slice(folded.indexOf('낱말 사전 3'), folded.indexOf('"key":"more-toggle"'))).not.toContain('"type":"Text"')
  // unfolded, and with 'more' open: the same place — the folded cards come after the dictionary
  await openWords(ui)
  await ui.press({ key: 'more-toggle' })
  expect(await order()).toEqual(sorted(await order()))
  const opened = await drawnText($)
  expect(opened.indexOf('낱말 추가')).toBeGreaterThan(opened.indexOf('단계를 누르면 자세히'))
  expect(opened.indexOf('낱말 추가')).toBeLessThan(opened.indexOf('"key":"more-toggle"'))
  expect(opened.indexOf('"key":"more-toggle"')).toBeLessThan(opened.indexOf('예상 완료 시간'))
  await ui.unmount()
})

// ── after pane 0.5.0: the mirror can press things ────────────────────────────────

// What a working session that takes presses sends: its project as read, its switches and notes, its gear state.
const HOST_STATE = (over: Record<string, unknown> = {}, shot: Record<string, unknown> = {}) => ({
  snapshot: { plans: [{ slug: 'p', isArchived: false, ...PLANNED().p }], cwd: '/host', root: '/host', settingsText: '{"SCV_ASK_MODE":"all"}', gearsText: DIRECT, wordsText: WORDS_TSV, core: '/host/scv-core', gearWaits: 0, ...shot },
  contextFill: 40,
  place: { home: '/home/h', branch: { name: 'main', isBranch: true } },
  acts: MIRROR_ACTS,
  light: { isOn: true, percent: 50 },
  lightSaid: null,
  branchPick: null,
  placeNote: null,
  paneNote: null,
  toggleNote: null,
  wordsNote: null,
  gearRuns: {},
  gearForms: {},
  gearOpen: null,
  gearAsks: {},
  gearRecent: [],
  gearLive: [],
  ...over,
})
const hostSends = ($: Engine, state: unknown) => $.session.receive({ origin: { kind: 'peer' }, text: envelope(mirrorText({ kind: 'state', body: JSON.stringify(state) })) })
// a viewer session whose working session takes presses, with that session's state drawn
const startPresser = async ($: Engine, on: On, over: Record<string, unknown> = {}) => {
  const env = await startViewer($, on)
  await hostSends($, HOST_STATE(over))

  return env
}
// the acts this session sent to the working session, as their JSON
const actsOf = (env: { sent: { to: string; text: string }[] }) =>
  env.sent.filter(one => one.text.startsWith('SCV-MIRROR ACT session_viewer ')).map(one => one.text.replace('SCV-MIRROR ACT session_viewer ', ''))
const WAITING = '작업 세션에 보냄 — 반영을 기다림'

test('mirror-press T1 ACT 는 칸마다 모양을 검사한다 — 모르는 일 · 빠진 칸 · 기어 이름이 아닌 글 · 사전에 못 넣는 글은 버린다', () => {
  const ok = (act: unknown) => parseAct(JSON.stringify(act))
  expect(ok({ do: 'fill', slug: 'p' })).toEqual({ do: 'fill', slug: 'p' })
  expect(ok({ do: 'askMode', to: 'ends' })).toEqual({ do: 'askMode', to: 'ends' })
  expect(ok({ do: 'askMode', to: 'sometimes' })).toBeNull()
  expect(ok({ do: 'lightSwitch', isOn: false })).toEqual({ do: 'lightSwitch', isOn: false })
  expect(ok({ do: 'lightSwitch', isOn: 'no' })).toBeNull()
  expect(ok({ do: 'lightMark', percent: 65 })).toEqual({ do: 'lightMark', percent: 65 })
  expect(ok({ do: 'lightMark', percent: 500 })).toBeNull()
  expect(ok({ do: 'lightMark', percent: '65' })).toBeNull()
  expect(ok({ do: 'gearPress', name: 'tidy', canType: true })).toEqual({ do: 'gearPress', name: 'tidy', canType: true })
  expect(ok({ do: 'gearPress', name: '../x', canType: true })).toBeNull()
  expect(ok({ do: 'gearPress', name: 'tidy; rm -rf x', canType: true })).toBeNull()
  expect(ok({ do: 'gearPress', name: 'tidy' })).toBeNull()
  // values: argument names of SCV's own shape, each a text; anything else drops the whole act
  expect(ok({ do: 'gearSubmit', name: 'ci-all', values: { os: 'linux; echo "x"' }, input: '자료' })).toEqual({ do: 'gearSubmit', name: 'ci-all', values: { os: 'linux; echo "x"' }, input: '자료' })
  expect(ok({ do: 'gearSubmit', name: 'ci-all', values: { 'os --flag': 'x' }, input: '' })).toBeNull()
  expect(ok({ do: 'gearSubmit', name: 'ci-all', values: { os: 7 }, input: '' })).toBeNull()
  expect(ok({ do: 'gearSubmit', name: 'ci-all', values: ['os=linux'], input: '' })).toBeNull()
  expect(ok({ do: 'gearSubmit', name: 'ci-all', values: { os: 'a'.repeat(2001) }, input: '' })).toBeNull()
  expect(ok({ do: 'gearSubmit', name: 'ci-all', values: {} })).toBeNull()
  expect(ok({ do: 'gearConfirm', name: 'ship', isYes: true })).toEqual({ do: 'gearConfirm', name: 'ship', isYes: true })
  expect(ok({ do: 'gearConfirm', name: 'ship', isYes: 'yes' })).toBeNull()
  expect(ok({ do: 'gearStop', name: 'tidy' })).toEqual({ do: 'gearStop', name: 'tidy' })
  expect(ok({ do: 'branchList', isOpen: true })).toEqual({ do: 'branchList', isOpen: true })
  expect(ok({ do: 'branchPick', to: 'feat/x' })).toEqual({ do: 'branchPick', to: 'feat/x' })
  expect(ok({ do: 'branchPick', to: '--orphan' })).toBeNull()
  expect(ok({ do: 'branchPick', to: 'a b' })).toBeNull()
  expect(ok({ do: 'wordsSave', avoid: ' 재다 ', use: '측정하다', forms: '잰,재서', was: null })).toEqual({ do: 'wordsSave', avoid: '재다', use: '측정하다', forms: '잰, 재서', was: null })
  expect(ok({ do: 'wordsSave', avoid: '재\t다', use: '측정하다', forms: '', was: null })).toBeNull()
  expect(ok({ do: 'wordsSave', avoid: '재다', use: '', forms: '', was: null })).toBeNull()
  expect(ok({ do: 'wordsSave', avoid: '재다', use: '측정', forms: '', was: 7 })).toBeNull()
  expect(ok({ do: 'wordsRemove', avoid: '재다' })).toEqual({ do: 'wordsRemove', avoid: '재다' })
  expect(ok({ do: 'wordsRemove', avoid: '재\n다' })).toBeNull()
  // nothing else a message carried goes on
  expect(ok({ do: 'gearStop', name: 'tidy', argv: ['rm', '-rf', '/'] })).toEqual({ do: 'gearStop', name: 'tidy' })
  expect(ok({ do: 'shell', command: 'id' })).toBeNull()
  expect(ok(['gearStop'])).toBeNull()
  expect(parseAct('{not json')).toBeNull()

  // a delivery with the mark of an act that parses to none is still told apart from a plain message
  expect(isActText(envelope('SCV-MIRROR ACT session_v {"do":"shell"}'))).toBe(true)
  expect(isActText(envelope('그냥 메시지'))).toBe(false)
  expect(actLabel({ do: 'askMode', to: 'ends' })).toBe('묻기 방식 → 처음 · 끝에만 묻기')
  expect(actLabel({ do: 'gearConfirm', name: 'ship', isYes: false })).toBe('기어 확인 — ship: 취소')
  expect(actLabel({ do: 'wordsSave', avoid: '재다', use: '측정하다', forms: '', was: null })).toBe('낱말 저장 — 재다 → 측정하다')
  // what the working session's pane keeps: what was pressed in the mirror, and when (17:40 in Seoul)
  expect(fromMirrorLine({ do: 'gearStop', name: 'tidy' }, Date.parse('2026-10-23T08:40:00Z'), KST)).toBe('거울에서: 기어 멈춤 — tidy · 17:40')
  // a run's output goes to a viewer as the lines a card shows
  expect(wireTail(Array.from({ length: 40 }, (_, i) => `줄 ${i + 1}`).join('\n')).split('\n')).toHaveLength(12)
  expect(wireTail('a\n\u001b[32mRELEASE_OK\u001b[0m\n')).toBe('a\nRELEASE_OK')
})

test('mirror-press T2 누를 수 있다고 말하지 않은 작업 세션(옛 버전)의 상태에는 버튼이 없고, 말한 상태에는 버튼과 안내 한 줄이 있다', async ($, on) => {
  await startViewer($, on)
  const { acts: _acts, ...old } = HOST_STATE()
  await hostSends($, old)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await openWords(ui)
  const before = await drawnText($)

  // the cards are drawn as before, with nothing to press
  expect(before).toContain('결정마다 물어보기')
  expect(before).toContain('저장해 둔 일(기어) 5')
  expect(before).toContain('낱말 사전 3')
  expect(before).not.toContain('여기서 누르면')
  for (const key of ['ask-mode-switch', 'light-toggle', 'light-up', 'branch-open', 'gear-run-tidy', 'words-remove-0', 'words-edit-0', 'words-save']) expect(await has(ui, key)).toBe(false)
  expect(await hasInput(ui, 'words-avoid-0')).toBe(false)

  await hostSends($, HOST_STATE())
  expect(await text(ui, /^여기서 누르면/)).toBe('여기서 누르면 작업 세션에 메시지 한 줄이 남습니다.')
  for (const key of ['ask-mode-switch', 'light-toggle', 'light-up', 'light-down', 'branch-open', 'gear-run-tidy', 'words-remove-0', 'words-edit-0', 'words-save']) expect(await has(ui, key)).toBe(true)
  // what only the working session's own prompt box can take stays off the mirror
  for (const key of ['gear-use-review', 'words-fill-1']) expect(await has(ui, key)).toBe(false)
  await ui.unmount()
})

test('mirror-press T3 거울에서 묻기 방식 · 컨텍스트 초기화 · 기준 · 브랜치를 누르면 작업 세션으로 ACT 가 가고, 여기서는 아무것도 돌지 않는다', async ($, on) => {
  const env = await startPresser($, on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const ranBefore = env.runs.length

  await ui.press({ key: 'ask-mode-switch' })
  expect(actsOf(env)).toEqual(['{"do":"askMode","to":"ends"}'])
  expect(env.sent.at(-1)?.to).toContain('session_host')
  expect(await text(ui, /^작업 세션에 보냄/)).toBe(WAITING)
  // the working session's answer: its state as it then stands — the waiting line goes, its own line shows
  await hostSends($, HOST_STATE({ toggleNote: '결정마다 물어보기를 끔 — 다음 메시지부터' }, { settingsText: '{"SCV_ASK_MODE":"ends"}' }))
  const answered = await drawnText($)
  expect(answered).not.toContain(WAITING)
  expect(answered).toContain('결정마다 물어보기를 끔 — 다음 메시지부터')
  expect(await labelOf(ui, 'ask-mode-switch')).toBe('켜기')

  await ui.press({ key: 'light-toggle' })
  await ui.press({ key: 'light-up' })
  await ui.press({ key: 'light-down' })
  expect(actsOf(env).slice(1)).toEqual(['{"do":"lightSwitch","isOn":false}', '{"do":"lightMark","percent":55}', '{"do":"lightMark","percent":45}'])
  // this session's own switch is not touched
  expect(env.store.get('scv-dashboard:light')).toBeUndefined()
  // the mark at the end of its bar: a press changes nothing there, so nothing is sent
  await hostSends($, HOST_STATE({ light: { isOn: true, percent: 95 } }))
  expect(await drawnText($)).toContain('"95% 넘으면"')
  await ui.press({ key: 'light-up' })
  expect(actsOf(env)).toHaveLength(4)

  await ui.press({ key: 'branch-open' })
  expect(actsOf(env).at(-1)).toBe('{"do":"branchList","isOpen":true}')
  await hostSends($, HOST_STATE({ branchPick: ['main', 'feat/x'] }))
  expect(((await ui.find({ type: 'Select', key: 'branch-pick' }))?.props.options as { value: string }[]).map(one => one.value)).toEqual(['main', 'feat/x'])
  // the branch already checked out: nothing would change, nothing is sent
  await ui.select({ key: 'branch-pick', value: 'main' })
  await settle()
  expect(actsOf(env)).toHaveLength(5)
  await ui.select({ key: 'branch-pick', value: 'feat/x' })
  await settle()
  expect(actsOf(env).at(-1)).toBe('{"do":"branchPick","to":"feat/x"}')
  // the working session decides: its answer line is shown as it is
  await hostSends($, HOST_STATE({ placeNote: '턴이 도는 중에는 브랜치를 바꾸지 않음 — 턴이 끝난 뒤 다시 눌러 주세요' }))
  expect(await drawnText($)).toContain('턴이 도는 중에는 브랜치를 바꾸지 않음')
  await ui.press({ key: 'branch-open' })
  expect(actsOf(env).at(-1)).toBe('{"do":"branchList","isOpen":true}')

  // no command ran in this session for any of these presses (only its own address was looked up)
  expect(env.runs.slice(ranBefore).every(one => one.argv[0] === 'sh')).toBe(true)
  // a send that fails says so
  env.delivery.isDelivered = false
  await ui.press({ key: 'ask-mode-switch' })
  expect(await text(ui, /^작업 세션에 못 보냄/)).toBe('작업 세션에 못 보냄: no such session')
  await ui.unmount()
})

test('mirror-press T4 거울에서 기어 — 실행 · 값 정하기 · 밖으로 나가는 일의 확인 · 멈춤이 ACT 로 가고, 고른 값과 적은 글은 실행을 누를 때 한 번에 간다', async ($, on) => {
  const env = await startPresser($, on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await ui.press({ key: 'gear-run-tidy' })
  expect(actsOf(env)).toEqual(['{"do":"gearPress","name":"tidy","canType":true}'])
  expect(env.spawns).toHaveLength(0)
  expect(await text(ui, /^작업 세션에 보냄/)).toBe(WAITING)
  // it runs there: the card follows it, and 멈춤 goes there too
  await hostSends($, HOST_STATE({ gearRuns: { tidy: { startedAt: 1_000_000, endedAt: null, tail: '치우는 중 1/3', exitCode: null, isStopped: false } }, gearLive: ['tidy'], gearOpen: 'tidy', gearRecent: ['tidy'] }))
  const running = await drawnText($)
  expect(running).toContain('· 돌리는 중')
  expect(running).toContain('│ 치우는 중 1/3')
  expect(running).not.toContain('끊김')
  expect(await has(ui, 'gear-run-tidy')).toBe(false)
  await ui.press({ key: 'gear-stop-tidy' })
  expect(actsOf(env).at(-1)).toBe('{"do":"gearStop","name":"tidy"}')
  // ended there: its result lines, and no button that would fill this session's own prompt box
  await hostSends($, HOST_STATE({ gearRuns: { tidy: { startedAt: 1_000_000, endedAt: 1_002_000, tail: '치운 파일 3개', exitCode: 0, isStopped: false } }, gearOpen: 'tidy', gearRecent: ['tidy'] }))
  expect(await text(ui, /^│ 치운/)).toBe('│ 치운 파일 3개')
  expect(await has(ui, 'gear-paste-tidy')).toBe(false)
  expect(await has(ui, 'gear-use-tidy')).toBe(false)

  // values: the block the working session opened is drawn here; a pick stays here, and goes with the run
  const sentBefore = actsOf(env).length
  await hostSends($, HOST_STATE({ gearForms: { 'ci-all': { kind: 'values', from: 'card', picked: { os: 'mac' } } }, gearAsks: { 'ci-all': DIRECT_ASKS['ci-all'] }, gearOpen: 'ci-all', gearRecent: ['ci-all'] }))
  expect(await labelOf(ui, 'gear-pick-ci-all-os-0')).toBe('● mac')
  await ui.press({ key: 'gear-pick-ci-all-os-1' })
  expect(await labelOf(ui, 'gear-pick-ci-all-os-1')).toBe('● linux')
  expect(actsOf(env)).toHaveLength(sentBefore)
  expect(await has(ui, 'gear-chat-ci-all')).toBe(false)
  await ui.press({ key: 'gear-go-ci-all' })
  expect(actsOf(env).at(-1)).toBe('{"do":"gearSubmit","name":"ci-all","values":{"os":"linux"},"input":""}')

  // typed values and the data: typed here, sent once — never per keystroke
  await hostSends($, HOST_STATE({ gearForms: { 'count-lines': { kind: 'values', from: 'card', picked: {} } }, gearAsks: { 'count-lines': DIRECT_ASKS['count-lines'] }, gearOpen: 'count-lines', gearRecent: ['count-lines'] }))
  const typedBefore = actsOf(env).length
  await ui.input({ key: 'gear-arg-count-lines-count', text: '7; rm -rf "x"', kind: 'change' })
  await ui.input({ key: 'gear-input-count-lines', text: '첫 줄\n둘째 줄', kind: 'change' })
  expect(actsOf(env)).toHaveLength(typedBefore)
  await ui.press({ key: 'gear-go-count-lines' })
  expect(JSON.parse(actsOf(env).at(-1) ?? '{}')).toEqual({ do: 'gearSubmit', name: 'count-lines', values: { count: '7; rm -rf "x"' }, input: '첫 줄\n둘째 줄' })
  expect(env.spawns).toHaveLength(0)

  // the question before a gear that reaches outside: 실행 · 취소 go there
  const confirm = { kind: 'confirm', from: 'card', picked: {}, input: '', lines: ['밖으로 나가는 단계 1개 — [실행]을 누르기 전에는 아무것도 돌지 않음', '· push-tags — 태그를 원격에 올림'], teeth: ['push-tags'], wait: null, startedAt: 1_000_000 }
  await hostSends($, HOST_STATE({ gearForms: { ship: confirm }, gearOpen: 'ship', gearRecent: ['ship'] }))
  expect(await drawnText($)).toContain('· push-tags — 태그를 원격에 올림')
  await ui.press({ key: 'gear-confirm-yes-ship' })
  expect(actsOf(env).at(-1)).toBe('{"do":"gearConfirm","name":"ship","isYes":true}')
  await ui.press({ key: 'gear-confirm-no-ship' })
  expect(actsOf(env).at(-1)).toBe('{"do":"gearConfirm","name":"ship","isYes":false}')
  // a gear whose block is open there: a press on its folded line only opens it here — nothing is sent
  await ui.press({ key: 'gear-open-ship' })
  const folded = actsOf(env).length
  await ui.press({ key: 'gear-run-ship' })
  expect(actsOf(env)).toHaveLength(folded)
  expect(await has(ui, 'gear-confirm-yes-ship')).toBe(true)
  expect(env.gearCalls).toHaveLength(0)
  await ui.unmount()
})

test('mirror-press T5 거울에서 낱말 — 저장은 적은 글이 누를 때 한 번에, 지우기는 물어본 뒤에 ACT 로 간다', async ($, on) => {
  const env = await startPresser($, on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await openWords(ui)
  // unfolding is this session's own: nothing went to the working session
  expect(actsOf(env)).toHaveLength(0)
  await ui.input({ key: 'words-avoid-0', text: '살피다', kind: 'change' })
  await ui.input({ key: 'words-use-0', text: '확인"하다"; x', kind: 'change' })
  expect(actsOf(env)).toHaveLength(0)
  await ui.press({ key: 'words-save' })
  await settle()

  expect(actsOf(env).map(one => JSON.parse(one))).toEqual([{ do: 'wordsSave', avoid: '살피다', use: '확인"하다"; x', forms: '', was: null }])
  expect(await text(ui, /^작업 세션에 보냄/)).toBe(WAITING)
  expect(wordsRuns(env)).toHaveLength(0)
  // a draft that could not be an entry is not sent
  await ui.press({ key: 'words-save' })
  await settle()
  expect(actsOf(env)).toHaveLength(1)
  expect(await text(ui, /^저장하지 않음/)).toBe('저장하지 않음 — 피할 말과 바꿀 말을 모두 적어 주세요')
  // 고치기 with nothing changed sends nothing; a change goes with the entry's key
  await ui.press({ key: 'words-edit-0' })
  await ui.press({ key: 'words-save' })
  await settle()
  expect(actsOf(env)).toHaveLength(1)
  await ui.press({ key: 'words-edit-0' })
  await ui.input({ key: 'words-use-4', text: '계측하다', kind: 'change' })
  await ui.press({ key: 'words-save' })
  await settle()
  expect(JSON.parse(actsOf(env).at(-1) ?? '{}')).toEqual({ do: 'wordsSave', avoid: '재다', use: '계측하다', forms: '잰, 재서, 재 본', was: '재다' })

  await ui.press({ key: 'words-remove-0' })
  expect(actsOf(env)).toHaveLength(2)
  await ui.press({ key: 'words-remove-no' })
  expect(actsOf(env)).toHaveLength(2)
  await ui.press({ key: 'words-remove-0' })
  await ui.press({ key: 'words-remove-yes' })
  await settle()
  expect(actsOf(env).at(-1)).toBe('{"do":"wordsRemove","avoid":"재다"}')
  expect(wordsRuns(env)).toHaveLength(0)
  // the working session's own line after it did the work
  await hostSends($, HOST_STATE({ wordsNote: '지움: 재다' }, { wordsText: WORDS_TSV.split('\n').filter(line => !line.startsWith('재다')).join('\n') }))
  const after = await drawnText($)
  expect(after).toContain('지움: 재다')
  expect(after).toContain('낱말 사전 2')
  expect(after).not.toContain(WAITING)
  await ui.unmount()
})

test('mirror-press T6 거울의 낱말 사전 — 단계 흐름 아래에 접힌 채 있고, 접고 펴도 작업 세션에 보내는 글이 없다', async ($, on) => {
  const env = await startViewer($, on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // a working session that did not read a dictionary: no card
  expect(await has(ui, 'words-toggle')).toBe(false)
  await hostSends($, HOST_STATE())
  const folded = await drawnText($)

  expect(await labelOf(ui, 'words-toggle')).toBe('▸ 낱말 사전 3')
  expect(folded).not.toContain('재다 → 측정하다')
  expect(await has(ui, 'words-save')).toBe(false)
  expect(folded.indexOf('저장해 둔 일(기어) 5')).toBeLessThan(folded.indexOf('단계 흐름'))
  expect(folded.indexOf('단계 흐름')).toBeLessThan(folded.indexOf('낱말 사전 3'))
  expect(folded.indexOf('낱말 사전 3')).toBeLessThan(folded.indexOf('"key":"more-toggle"'))

  const sentBefore = env.sent.length
  await openWords(ui)
  expect(await labelOf(ui, 'words-toggle')).toBe('▾ 낱말 사전 3')
  expect(await text(ui, /^재다 →/)).toBe('재다 → 측정하다')
  expect(await has(ui, 'words-save')).toBe(true)
  // the working session's next state does not fold it again
  await hostSends($, HOST_STATE())
  expect(await labelOf(ui, 'words-toggle')).toBe('▾ 낱말 사전 3')
  await openWords(ui)
  expect(await labelOf(ui, 'words-toggle')).toBe('▸ 낱말 사전 3')
  expect(await drawnText($)).not.toContain('재다 → 측정하다')
  expect(env.sent).toHaveLength(sentBefore)
  expect(actsOf(env)).toHaveLength(0)
  expect(wordsRuns(env)).toHaveLength(0)
  // folded, the working session's own result line still shows under the one line
  await hostSends($, HOST_STATE({ wordsNote: '지움: 재다' }, { wordsText: WORDS_TSV.split('\n').filter(line => !line.startsWith('재다')).join('\n') }))
  expect(await labelOf(ui, 'words-toggle')).toBe('▸ 낱말 사전 2')
  expect(await text(ui, /^지움/)).toBe('지움: 재다')
  await ui.unmount()
})

// ── the working session does what a mirror pressed ──

// a working session (the gears above, SCV installed, the dictionary) that session_viewer mirrors
const hostKit = async ($: Engine, on: On) => {
  const kit = directKit(on)
  kit.extra['scv/words/WORDS.tsv'] = WORDS_TSV
  await start($)
  await $.session.receive(hello())

  return kit
}
const actFrom = ($: Engine, act: unknown, address = 'session_viewer') =>
  $.session.receive({ origin: { kind: 'peer' as const }, text: envelope(`SCV-MIRROR ACT ${address} ${JSON.stringify(act)}`) })
// the state sent last, as the viewer reads it
const lastSent = (kit: { sent: { to: string; text: string }[] }) => {
  const parsed = parseMirror(kit.sent.at(-1)?.text ?? '')

  return (parsed?.kind === 'state' ? JSON.parse(parsed.body) : {}) as Record<string, any>
}

test('mirror-act T1 작업 세션은 시청자의 ACT 를 자기 버튼과 같은 함수로 하고, 상태를 바로 보내고, 자기 칸에 거울에서 온 일을 적는다', async ($, on) => {
  const kit = await hostKit($, on)
  expect(kit.sent).toHaveLength(1)
  expect(lastSent(kit).acts).toBe(MIRROR_ACTS)

  kit.extra['scv/scv_settings.json'] = '{"SCV_ASK_MODE":"ends"}'
  const got = await actFrom($, { do: 'askMode', to: 'ends' })
  expect(got.consumed).toBe('scv mirror act')
  const ran = kit.runs.filter(one => one.argv[1]?.endsWith('/ask-mode.sh'))
  expect(ran).toHaveLength(1)
  expect(ran[0]?.argv).toEqual(['bash', `${CORE_DIR}/scripts/ask-mode.sh`, 'ends'])
  expect(ran[0]?.cwd).toBe('/work')
  // answered at once — no 10-second gap, though the clock has not moved since the first send
  expect(kit.sent).toHaveLength(2)
  expect(kit.sent[1]?.to).toContain('session_viewer')
  expect(lastSent(kit).toggleNote).toBe('결정마다 물어보기를 끔 — 다음 메시지부터')
  expect(lastSent(kit).paneNote).toBe(null)
  expect(lastSent(kit).snapshot.settingsText).toBe('{"SCV_ASK_MODE":"ends"}')
  const drawn = await drawnText($)
  expect(drawn).toContain('거울에서: 묻기 방식 → 처음 · 끝에만 묻기')
  // the same act again changes nothing: no command, but the viewer still gets its answer
  await actFrom($, { do: 'askMode', to: 'ends' })
  expect(kit.runs.filter(one => one.argv[1]?.endsWith('/ask-mode.sh'))).toHaveLength(1)
  expect(kit.sent).toHaveLength(3)

  await actFrom($, { do: 'lightSwitch', isOn: false })
  expect(settingsOf(kit).SCV_CLEAR_AUTO).toBe('off')
  await actFrom($, { do: 'lightMark', percent: 67 })
  expect(settingsOf(kit).SCV_CLEAR_PERCENT).toBe('65')
  expect(kit.store.get('scv-dashboard:light')).toBeUndefined()
  expect(lastSent(kit).light).toEqual({ isOn: false, percent: 65 })
  expect(await drawnText($)).toContain('거울에서: 초기화 기준 → 65%')
  expect(kit.sent).toHaveLength(5)
})

test('mirror-act T2 시청자가 아닌 세션의 ACT, 모양이 틀린 ACT, 이 세션에 없는 기어 · 브랜치 · 낱말은 아무것도 하지 않는다 — 모델에도 가지 않는다', async ($, on) => {
  const kit = await hostKit($, on)
  const calls = () => kit.runs.filter(one => one.argv[0] !== 'sh').length + kit.spawns.length
  const before = calls()

  // not a viewer of this session: taken off the conversation, nothing done, nothing sent back
  const stranger = await actFrom($, { do: 'askMode', to: 'ends' }, 'session_other')
  expect(stranger.consumed).toBe('scv mirror act')
  expect(calls()).toBe(before)
  expect(kit.sent).toHaveLength(1)
  expect(kit.store.get('scv-dashboard:light')).toBeUndefined()
  await actFrom($, { do: 'gearPress', name: 'tidy', canType: true }, 'session_other')
  expect(kit.spawns).toHaveLength(0)

  // malformed or unknown: dropped — and never passed on to the model
  for (const bad of [{ do: 'gearPress', name: '../x', canType: true }, { do: 'shell', command: 'id' }, { do: 'gearSubmit', name: 'ci-all', values: { 'os; id': 'x' }, input: '' }, { do: 'branchPick', to: '--orphan' }]) {
    const got = await actFrom($, bad)
    expect(got.consumed).toBe('scv mirror act (unknown)')
  }
  expect(calls()).toBe(before)
  // well-formed, but a name this session does not list itself
  await actFrom($, { do: 'gearPress', name: 'no-such-gear', canType: true })
  await actFrom($, { do: 'gearStop', name: 'no-such-gear' })
  await actFrom($, { do: 'wordsRemove', avoid: '없는 말' })
  expect(kit.spawns).toHaveLength(0)
  expect(wordsRuns(kit)).toHaveLength(0)
  expect(lastSent(kit).wordsNote).toBe('지우지 않음 — 사전에 없는 말: 없는 말')
  kit.proc.stdout = 'main\nfeat/x\n'
  await actFrom($, { do: 'branchPick', to: 'feat/none' })
  expect(kit.processes.some(argv => argv[1] === 'switch')).toBe(false)
  expect(lastSent(kit).placeNote).toBe('브랜치를 바꾸지 않음 — 이 저장소에 없는 이름: feat/none')
  // a plain message from another session still reaches the model
  const plain = await $.session.receive({ origin: { kind: 'peer' }, text: envelope('안녕') })
  expect(plain.consumed).toBeUndefined()
})

test('mirror-act T3 거울에서 온 기어 실행 — 바로 돌리기 · 값 받아 돌리기 · 확인 · 멈춤이 창의 버튼과 같은 명령으로 간다', async ($, on) => {
  const kit = await hostKit($, on)
  kit.extra['scv/gears/ship/GEAR.md'] = 'flow: tidy | push-tags\nin: none\nout: lines\n\n# ship\n'
  kit.proc.stdout = '치운 파일 3개\n'
  await actFrom($, { do: 'gearPress', name: 'tidy', canType: true })
  await settle()
  expect(kit.spawns).toEqual([{ argv: gearLaunchArgv(['bash', GEAR_SH, 'run', 'tidy']), cwd: '/work', input: '' }])
  expect(kit.sent.length).toBeGreaterThan(1)
  expect(await drawnText($)).toContain('거울에서: 기어 실행 — tidy')
  expect(lastSent(kit).gearOpen).toBe('tidy')

  // values: the press opens the block here (and in the state), the submit carries what the viewer set
  await actFrom($, { do: 'gearPress', name: 'ci-all', canType: true })
  expect(kit.spawns).toHaveLength(1)
  expect(lastSent(kit).gearForms['ci-all']).toEqual({ kind: 'values', from: 'card', picked: { os: 'mac' } })
  expect(lastSent(kit).gearAsks['ci-all']).toBe(DIRECT_ASKS['ci-all'])
  await actFrom($, { do: 'gearSubmit', name: 'ci-all', values: { os: 'linux' }, input: '' })
  await settle()
  expect(kit.spawns[1]?.argv).toEqual(gearLaunchArgv(['bash', GEAR_SH, 'run', 'ci-all', 'os=linux']))
  // a typed value is the value part of one word, the data goes in on standard input — and a name SCV did not list adds no word
  const odd = '7; rm -rf "x" $(id)'
  await actFrom($, { do: 'gearPress', name: 'count-lines', canType: true })
  await actFrom($, { do: 'gearSubmit', name: 'count-lines', values: { count: odd, other: 'y' }, input: 'count=9; echo "$HOME"' })
  await settle()
  expect(kit.spawns[2]).toEqual({ argv: gearLaunchArgv(['bash', GEAR_SH, 'run', 'count-lines', `count=${odd}`]), cwd: '/work', input: 'count=9; echo "$HOME"' })
  // a gear that needs typing, pressed from a surface with no field: handed to this session's prompt box, not run
  await actFrom($, { do: 'gearPress', name: 'count-lines', canType: false })
  expect(kit.spawns).toHaveLength(3)

  // a gear that reaches outside: the question first; 취소 runs nothing; 실행 goes through SCV's own confirm record
  await actFrom($, { do: 'gearPress', name: 'ship', canType: true })
  expect(lastSent(kit).gearForms.ship.kind).toBe('confirm')
  expect(lastSent(kit).gearForms.ship.lines).toContain('· push-tags — 태그를 원격에 올림')
  expect(kit.spawns).toHaveLength(3)
  await actFrom($, { do: 'gearConfirm', name: 'ship', isYes: false })
  expect(kit.spawns).toHaveLength(3)
  expect(lastSent(kit).paneNote).toBe('실행하지 않음 — 아무것도 돌지 않았습니다')
  kit.spawnPlans.push({ pieces: [STOP_AT('ab12cd34', 2, 2, 'push-tags', '태그를 원격에 올림')], code: 11 }, { pieces: ['v1.0 올림\n'], code: 0 })
  await actFrom($, { do: 'gearPress', name: 'ship', canType: true })
  await actFrom($, { do: 'gearConfirm', name: 'ship', isYes: true })
  await settle()
  expect(kit.gearCalls.slice(-3)).toEqual(['spawn run ship', 'run confirm --question SCV 창에서 받은 답 [기어 확인 ab12cd34:2] --answer 실행', 'spawn resume ab12cd34'])
  // a confirm for a gear with no question open does nothing
  const calls = kit.gearCalls.length
  await actFrom($, { do: 'gearConfirm', name: 'tidy', isYes: true })
  expect(kit.gearCalls).toHaveLength(calls)

  // 멈춤: a run under way is told to end, and the state says it was stopped
  let open = () => {}
  kit.spawnPlans.push({ pieces: ['받는 중 1/3\n'], gate: new Promise<void>(done => (open = done)), after: ['늦은 줄\n'], code: 0 })
  await actFrom($, { do: 'gearPress', name: 'tidy', canType: true })
  await settle()
  expect(lastSent(kit).gearLive).toEqual(['tidy'])
  expect(lastSent(kit).gearRuns.tidy.exitCode).toBe(null)
  await actFrom($, { do: 'gearStop', name: 'tidy' })
  expect(lastSent(kit).gearRuns.tidy.isStopped).toBe(true)
  expect(lastSent(kit).gearLive).toEqual([])
  expect(await drawnText($)).toContain('거울에서: 기어 멈춤 — tidy')
  open()
  await settle()
})

test('mirror-act T4 거울에서 온 브랜치 바꾸기 — 목록을 열고, 고르면 git 이 바꾸고, 턴이 도는 중이면 바꾸지 않고 그렇게 답한다', async ($, on) => {
  turnEngine(on)
  const kit = directKit(on)
  kit.extra['/work/.git/HEAD'] = 'ref: refs/heads/main\n'
  await start($)
  await $.session.receive(hello())
  kit.proc.stdout = 'main\nfeat/x\n'
  await actFrom($, { do: 'branchList', isOpen: true })
  expect(kit.processes.filter(argv => argv[0] === 'git')).toEqual([['git', 'branch', '--format=%(refname:short)']])
  expect(kit.runs.find(one => one.argv[0] === 'git')?.cwd).toBe('/work')
  expect(lastSent(kit).branchPick).toEqual(['main', 'feat/x'])
  // asked to open what is open: nothing is listed again
  const listed = kit.processes.filter(argv => argv[1] === 'branch').length
  await actFrom($, { do: 'branchList', isOpen: true })
  expect(kit.processes.filter(argv => argv[1] === 'branch')).toHaveLength(listed)

  // not while a turn runs: the working session decides, and its line goes back
  await $.turn.start({ text: '일', turnId: 't9' })
  await actFrom($, { do: 'branchPick', to: 'feat/x' })
  expect(kit.processes.some(argv => argv[1] === 'switch')).toBe(false)
  expect(lastSent(kit).placeNote).toBe('턴이 도는 중에는 브랜치를 바꾸지 않음 — 턴이 끝난 뒤 다시 눌러 주세요')
  await turnEnd($, 'answer', 1000)
  await settle()

  kit.extra['/work/.git/HEAD'] = 'ref: refs/heads/feat/x\n'
  const got = await actFrom($, { do: 'branchPick', to: 'feat/x' })
  expect(got.consumed).toBe('scv mirror act')
  const switched = kit.runs.filter(one => one.argv[1] === 'switch')
  expect(switched).toHaveLength(1)
  expect(switched[0]?.argv).toEqual(['git', 'switch', 'feat/x'])
  expect(switched[0]?.cwd).toBe('/work')
  expect(lastSent(kit).placeNote).toBe('브랜치를 바꿈: main → feat/x')
  expect(lastSent(kit).place.branch).toEqual({ name: 'feat/x', isBranch: true })
  expect(lastSent(kit).branchPick).toBe(null)
  expect(await drawnText($)).toContain('거울에서: 브랜치 → feat/x')
  await actFrom($, { do: 'branchList', isOpen: false })
  expect(lastSent(kit).branchPick).toBe(null)
})

test('mirror-act T5 거울에서 온 낱말 저장 · 지우기 — 본체의 사전 명령을 낱말 하나씩의 값으로 부르고, 한 말을 상태에 실어 보낸다', async ($, on) => {
  const kit = await hostKit($, on)
  expect(lastSent(kit).snapshot.wordsText).toBe(WORDS_TSV)
  const use = '확인"하다"; rm -rf x'
  kit.proc.stdout = `WORDS_SAVED: 살피다 → ${use}\n`
  kit.extra['scv/words/WORDS.tsv'] = `${WORDS_TSV}\n살피다\t${use}\t\t`
  await actFrom($, { do: 'wordsSave', avoid: '살피다', use, forms: '', was: null })

  expect(wordsRuns(kit)).toHaveLength(1)
  expect(wordsRuns(kit)[0]?.argv).toEqual(['bash', WORDS_SH, 'add', '--avoid', '살피다', '--use', use])
  expect(wordsRuns(kit)[0]?.cwd).toBe('/work')
  expect(lastSent(kit).wordsNote).toBe(`저장함: 살피다 → ${use}`)
  expect(lastSent(kit).snapshot.wordsText).toContain('살피다')
  expect(await drawnText($)).toContain('거울에서: 낱말 저장 — 살피다 →')

  kit.proc.stdout = 'WORDS_REMOVED: 재다\n'
  await actFrom($, { do: 'wordsRemove', avoid: '재다' })
  expect(wordsRuns(kit)[1]?.argv).toEqual(['bash', WORDS_SH, 'remove', '재다'])
  expect(lastSent(kit).wordsNote).toBe('지움: 재다')
  // the script's refusal goes back as the card's line
  kit.procEnd.exitCode = 2
  kit.procEnd.stderr = 'WORDS_ERROR: 이미 바꿀 말로 쓰는 낱말\n'
  await actFrom($, { do: 'wordsSave', avoid: '실행하다', use: '돌리다', forms: '', was: null })
  expect(lastSent(kit).wordsNote).toBe('사전을 바꾸지 못함 — 이미 바꿀 말로 쓰는 낱말')
})

test('mirror-act T6 다른 세션을 거울로 보는 세션은 받은 ACT 를 하지 않는다 — 그 칸의 값은 제 것이 아니다', async ($, on) => {
  const env = await startPresser($, on)
  // a third session says hello to this viewer, then presses
  await $.session.receive(hello('session_third'))
  const before = env.runs.filter(one => one.argv[0] !== 'sh').length
  const got = await actFrom($, { do: 'askMode', to: 'ends' }, 'session_third')

  expect(got.consumed).toBe('scv mirror act')
  expect(env.runs.filter(one => one.argv[0] !== 'sh')).toHaveLength(before)
  expect(env.store.get('scv-dashboard:light')).toBeUndefined()
})

test('mirror-act T7 거울을 끄면 이 세션의 칸은 제 값으로 돌아온다 — 받아 둔 초기화 기준 · 기어 상태를 쓰지 않는다', async ($, on) => {
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000, tokens: 80000, percent: 40 }, rateLimits: [] } }) as never)
  const env = await startPresser($, on, { light: { isOn: false, percent: 80 }, paneNote: '작업 세션의 한 줄', gearRuns: { tidy: { startedAt: 1, endedAt: 2, tail: '남의 결과', exitCode: 0, isStopped: false } }, gearOpen: 'tidy' })
  expect(await drawnText($)).toContain('"꺼짐"')
  expect(await drawnText($)).toContain('남의 결과')
  // its own project keeps the mark in its settings file: that value comes back, not the store's and not the host's
  env.store.set('scv-dashboard:light', { isOn: true, percent: 30 })
  withProject(env, { index: DIRECT, settings: '{"SCV_CLEAR_PERCENT":"60"}' })
  await $.command.run({ command: 'scv-mirror', args: 'stop' } as never)
  const drawn = await drawnText($)

  expect(drawn).toContain('"60% 넘으면"')
  expect(drawn).not.toContain('작업 세션의 한 줄')
  expect(drawn).not.toContain('남의 결과')
  expect(drawn).not.toContain('여기서 누르면')
})

// ── after pane 0.5.0: a long conversation is cleared, not summarized ──────────────
import { jobLines, jobsBrief, lightWay, parseClearKept, wasCleared } from './model'

const CLEAR_KEY = 'scv-dashboard:clear:/work'
// The engine around a clear. How full the conversation is: `percent`, 3% once it was cleared, 8% once a compaction
// stood. The clear command, by `clear`: 'runs' — the session ends as a clear and starts anew 1.2 s later, as the
// engine does it (what the session-start hooks hand the model is kept in firstText); 'refused' — the command is
// rejected; 'idle' — the command returns and nothing was cleared. The compact command runs a compaction of the
// main conversation, the person's kind (what the conversation reads as afterwards is kept in replaced).
// hasTurns: the kit under it already answers the turn's start and end.
const clearEngine = ($: Engine, on: On, kit: ReturnType<typeof engine>, opts: { percent?: number; clear?: 'runs' | 'refused' | 'idle'; hasTurns?: boolean } = {}) => {
  const seen = { commands: [] as string[], cleared: 0, compacted: 0, firstText: [] as string[], replaced: [] as { role: string; text: string }[], notices: [] as string[], pages: [] as string[], atClear: [] as number[] }
  on('session.cwd', () => ({ value: '/work' }))
  // a notice put into the conversation (none is, since the last exchanges go to a command's output row)
  on('session.append', (_, e, next) => {
    if (e.message.type === 'system') seen.notices.push(e.message.content.map(block => ('text' in block ? block.text : '')).join(''))

    return next(e)
  })
  // the engine's own drawing of a command's output row: the words it is drawn with are kept
  on('ui.render', { component: 'CommandOutput' }, (kitApi, e) => {
    seen.pages.push((e.props as { text: string }).text)
    const { Text } = kitApi.ui.resolve(e as never) as { Text: (props: { children?: unknown }) => never }

    return <Text>row</Text>
  })
  on('store.delete', (_, e) => {
    kit.store.delete(e.key)

    return { value: undefined }
  })
  on('session.usage', () => ({ value: { rateLimits: [], context: { percent: seen.cleared > 0 ? 3 : seen.compacted > 0 ? 8 : (opts.percent ?? 62) } } }) as never)
  if (!opts.hasTurns) turnEngine(on)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('classic.SessionStart', () => ({}))
  on('command.run', async (_, e) => {
    // the mod's own command, which no hook answers: its output row is drawn at once, as the app does — what the
    // person then reads is kept, with how many clears had been seen by then
    if (e.command === TALK_COMMAND) {
      await $.ui.render({ component: 'CommandOutput', surface: 'desktop', requestId: 'row-1', props: { command: TALK_COMMAND, args: '', text: UNANSWERED, isErrored: false } } as never)
      seen.atClear.push(seen.cleared)

      return { text: UNANSWERED }
    }
    seen.commands.push(e.command)
    if (e.command === 'clear' && opts.clear === 'refused') throw new Error('the command is refused')
    if (e.command === 'clear' && opts.clear !== 'idle') {
      kit.clock.at += 1_200
      await $.session.end({ reason: 'clear', sessionId: 'local-id', resume: { id: 'local-id' } } as never)
      seen.cleared += 1
      const started = await $.classic.SessionStart({ source: 'clear' } as never)
      seen.firstText.push(...(started.additionalContext ?? []))
    }
    if (e.command === 'compact') {
      const done = (await ($.session as unknown as { compact: (e: unknown) => Promise<unknown> }).compact({ trigger: 'manual', instructions: e.args, messages: SAID })) as { messages?: { role: string; text: string }[] }
      seen.replaced = done.messages ?? []
      seen.compacted += 1
    }

    return { text: '' }
  })

  return seen
}
// The engine's line for a registered command that no hook answered.
const UNANSWERED = `scv-dashboard registered /${TALK_COMMAND} but no command.run hook answered it: add on("command.run", …) to the plugin.`
const withRecord = (kit: ReturnType<typeof engine>) => {
  kit.extraFiles['scv/conversations'] = [{ name: 'new.md', mtimeMs: 9 }]
  kit.extra['scv/conversations/new.md'] = RECORD
}

test('clear T1 순수부 — 어느 길로 갈지 · 비워졌는지 · 맡겨 둔 값 · 남은 일의 줄 · 결과 한 줄', async () => {
  expect(lightWay(true, true)).toBe('clear')
  expect(lightWay(true, false)).toBe('summary')
  expect(lightWay(false, true)).toBe('none')
  expect(wasCleared({ isEndSeen: true, idBefore: 'a', idAfter: 'a' })).toBe(true)
  expect(wasCleared({ isEndSeen: false, idBefore: 'a', idAfter: 'b' })).toBe(true)
  expect(wasCleared({ isEndSeen: false, idBefore: 'a', idAfter: 'a' })).toBe(false)
  expect(wasCleared({ isEndSeen: false, idBefore: null, idAfter: 'b' })).toBe(false)

  const board: JobBoard = { jobs: [job({ id: 'bg1', title: '측정 128판', output: '/tmp/tasks/bg1.output' }), job({ id: 'w1', title: 'PR 확인 지켜보기', kind: 'watch' }), job({ id: 'tab:c1', title: '서버 띄우기', kind: 'terminal' })], extra: 2 }
  expect(jobLines(board)).toEqual(['- 명령: 측정 128판 — 출력 파일 /tmp/tasks/bg1.output', '- 감시: PR 확인 지켜보기', '- 터미널 탭의 명령: 서버 띄우기', '- 그 밖에 2개 — 이름을 적어 두지 못함'])
  expect(jobLines(NO_JOBS)).toEqual([])
  expect(jobsBrief(NO_JOBS)).toBeNull()
  expect(jobsBrief(board)?.split('\n')).toHaveLength(5)
  expect(jobsBrief(board)?.startsWith('[SCV 뒤에서 도는 일]')).toBe(true)

  expect(parseClearKept({ before: 62, at: 1_000, board }, 2_000)).toEqual({ before: 62, at: 1_000, board })
  expect(parseClearKept({ before: 62, at: 1_000, board }, 1_000 + 3 * 60_000)).toBeNull()
  expect(parseClearKept(undefined, 2_000)).toBeNull()
  expect(parseClearKept({ before: '62', at: 1_000, board: { jobs: [{ id: 1 }, board.jobs[1]], extra: 'x' } }, 2_000)).toEqual({ before: null, at: 1_000, board: { jobs: [board.jobs[1]], extra: 0 } })

  expect(lightNote({ kind: 'cleared', before: 62, after: 3, ms: 1200 })).toBe('마지막 비우기 62% → 3% · 1초 걸림')
  expect(lightNote({ kind: 'cleared', before: 62, after: null, ms: 400 })).toBe('마지막 비우기 62% 일 때 · 1초 걸림')
  expect(lightNote({ kind: 'records', before: 62, after: 8, ms: 1200, isClearFailed: true })).toBe('마지막 줄이기 62% → 8% · 1초 걸림 · 비우지 못해 기록으로 바꿈')
  expect(lightNote({ kind: 'summary', before: 62, after: 8, ms: 70_000, isClearFailed: true })).toBe('마지막 줄이기 62% → 8% · 70초 걸림 · 비우지 못해 요약함')
  expect(lightNote({ kind: 'skipped', before: 62, after: null, ms: 1, isClearFailed: true })).toBe('비우지 못했고 기록으로 바꿔 끼우지도 못함 — 다음 턴 끝에 다시 봄')
  expect(actLabel({ do: 'lightSwitch', isOn: false })).toBe('컨텍스트 초기화 → 끔')
  expect(actLabel({ do: 'lightMark', percent: 65 })).toBe('초기화 기준 → 65%')
})

test('clear T6 (가) 턴 끝에 기준을 넘으면 비우기 명령이 한 번 돌고 요약 명령은 돌지 않는다 — 창은 비웠다고 적는다', async ($, on) => {
  const kit = engine(on, { a: plan({ title: '계획 하나', status: 'in_progress', steps: FIVE }) })
  withProject(kit)
  withRecord(kit)
  const seen = clearEngine($, on, kit)
  await start($)
  await endTurn($)
  await settle()

  expect(seen.commands).toEqual(['clear'])
  expect(kit.compactions).toHaveLength(0)
  const drawn = await drawnText($)
  expect(drawn).toContain('62% → 3% · 1초 걸림')
  expect(drawn).not.toContain('비우지 못')
  expect(kit.store.has(CLEAR_KEY)).toBe(false)
  // within five minutes of it nothing is tried again, whatever the figure
  await endTurn($)
  await settle()
  expect(seen.commands).toEqual(['clear'])
})

test('clear T6 (나) 비우기 명령이 거절되면 요약 명령이 한 번 돌아 대화가 기록으로 바뀐다 — 창은 넘어갔다고 적는다', async ($, on) => {
  const kit = engine(on, { a: plan({ title: '계획 하나', status: 'in_progress', steps: FIVE }) })
  withProject(kit)
  withRecord(kit)
  const seen = clearEngine($, on, kit, { clear: 'refused' })
  await start($)
  await endTurn($)
  await settle()

  expect(seen.commands).toEqual(['clear', 'compact'])
  expect(seen.cleared).toBe(0)
  // the mod answered the compaction from SCV's record: the engine's own summary never ran
  expect(kit.compactions).toHaveLength(0)
  expect(seen.replaced[0]?.text).toContain('[SCV 이어 하기]')
  expect(seen.replaced[0]?.text).toContain('## Turn 2')
  const drawn = await drawnText($)
  expect(drawn).toContain('62% → 8% · 1초 걸림 · 비우지 못해 기록으로 바꿈')
  expect(drawn).not.toContain('마지막 비우기')
  expect(kit.store.has(CLEAR_KEY)).toBe(false)
  expect(seen.firstText).toEqual([])
})

test('clear T6 (다) 비우기 명령이 돌았다고만 하고 비워지지 않았으면 비웠다고 적지 않는다 — 기록으로 넘어간다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  withRecord(kit)
  const seen = clearEngine($, on, kit, { clear: 'idle' })
  await start($)
  await endTurn($)
  await settle()

  expect(seen.commands).toEqual(['clear', 'compact'])
  const drawn = await drawnText($)
  expect(drawn).toContain('걸림 · 비우지 못해 기록으로 바꿈')
  expect(drawn).not.toContain('마지막 비우기')
})

test('clear T7 턴이 도는 중 · 기준 아래 · 꺼짐이면 아무것도 돌지 않고, 기록이 없으면 비우지 않고 엔진 요약으로 간다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  withRecord(kit)
  const opts: { percent?: number } = { percent: 40 }
  const seen = clearEngine($, on, kit, opts)
  await start($)
  // under the mark
  await endTurn($)
  await settle()
  expect(seen.commands).toEqual([])
  // over the mark, a turn of the main conversation running: a subagent's turn ending is not the turn's end
  opts.percent = 62
  await $.turn.start({ text: '일해 줘', turnId: 't1' } as never)
  await turnEnd($, 'answer', 1, 'agent-1')
  await settle()
  expect(seen.commands).toEqual([])
  expect(lightDue(DEFAULT_LIGHT, 62, true, 0, 1)).toBe(false)
  // switched off
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'light-toggle' })
  await ui.press({ key: 'light-toggle' })
  await ui.press({ key: 'light-toggle' })
  await settle()
  expect(settingsOf(kit).SCV_CLEAR_AUTO).toBe('off')
  await endTurn($)
  await settle()
  expect(seen.commands).toEqual([])
  // on again, and no conversation record in the project: no clear — the engine's summary, as before
  await ui.press({ key: 'light-toggle' })
  kit.extraFiles['scv/conversations'] = []
  await endTurn($)
  await settle()
  expect(seen.commands).toEqual(['compact'])
  expect(kit.compactions).toHaveLength(1)
  expect(await drawnText($)).toContain('걸림 · 요약함')
  expect(await drawnText($)).not.toContain('비우지 못')
  await ui.unmount()
})

test('clear T8 비운 뒤 첫 글에 뒤에서 도는 일이 한 줄씩 실린다 — 남은 일이 없으면 그 묶음이 없고, 기록은 싣지 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const seen = clearEngine($, on, kit, { hasTurns: true })
  await start($)
  await spoken($, '측정 돌리고 PR 도 지켜봐 줘')
  await $.tool.call({ tool: 'Bash', command: 'npm run measure', description: '측정 128판', run_in_background: true } as never)
  await $.tool.call({ tool: 'Monitor', command: 'gh pr checks 591 --watch', description: 'PR 591 확인 지켜보기' } as never)
  await endTurn($)
  await settle()

  expect(seen.commands).toEqual(['clear'])
  expect(seen.firstText).toHaveLength(1)
  const lines = (seen.firstText[0] ?? '').split('\n')
  expect(lines[0]?.startsWith('[SCV 뒤에서 도는 일]')).toBe(true)
  expect(lines.slice(1)).toEqual(['- 명령: 측정 128판 — 출력 파일 /tmp/tasks/bg1.output', '- 감시: PR 591 확인 지켜보기'])
  // SCV's own session-start hook carries the record's end: the mod carries none of it
  expect(seen.firstText[0]).not.toContain('## Turn')
  expect(seen.firstText[0]).not.toContain('둘째 요청')
  expect(await drawnText($)).toContain('62% → 3% · 1초 걸림')
  // a clear the person types afterwards, a compaction, a resume: nothing of the mod's is added
  expect((await $.classic.SessionStart({ source: 'clear' } as never)).additionalContext ?? []).toEqual([])
  expect((await $.classic.SessionStart({ source: 'compact' } as never)).additionalContext ?? []).toEqual([])
  expect((await $.classic.SessionStart({ source: 'resume' } as never)).additionalContext ?? []).toEqual([])
})

test('clear T8 남은 일 없이 비우면 첫 글에 아무것도 싣지 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const seen = clearEngine($, on, kit, { hasTurns: true })
  await start($)
  await spoken($, '고쳐 줘')
  await endTurn($)
  await settle()

  expect(seen.commands).toEqual(['clear'])
  expect(seen.cleared).toBe(1)
  expect(seen.firstText).toEqual([])
  expect(await drawnText($)).toContain('62% → 3% · 1초 걸림')
})

test('clear T9 창의 글자가 비우기로 보인다 — 스위치 줄 · 기준 표시 · 한 뒤의 결과 한 줄', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  withRecord(kit)
  clearEngine($, on, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^컨텍스트 초기화$/)).toBe('컨텍스트 초기화')
  expect(await text(ui, /넘으면$/)).toBe('50% 넘으면')
  // the words before 0.6.2 are gone: the long line, and the mark said a second time beside the bar
  expect(await text(ui, /^컨텍스트가 /)).toBeUndefined()
  expect(await text(ui, /^초기화 기준 /)).toBeUndefined()
  expect((await ui.find({ type: 'Svg' }))?.props.alt).toBe('초기화 기준 50% · 지금 62%')
  expect(await drawnText($)).not.toContain('요약')
  await endTurn($)
  await settle()
  expect(await text(ui, /^마지막 비우기$/)).toBe('마지막 비우기')
  expect(await text(ui, /걸림$/)).toBe('62% → 3% · 1초 걸림')
  expect(await text(ui, /^비움 /)).toBeUndefined()
  await ui.unmount()
})

test('clear T6 (라) 창에서 돌리던 기어는 이 모드가 돌린 비우기에 멈추지 않는다 — 사람이 친 비우기에는 전처럼 멈춘다', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  const kit = directKit(on, true)
  withRecord(kit)
  const seen = clearEngine($, on, kit)
  let open = () => {}
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-tidy' })
  kit.spawnPlans.push({ gate: new Promise<void>(done => (open = done)), after: ['치운 파일 3개\n'], code: 0 })
  await ui.press({ key: 'gear-run-tidy' })
  await endTurn($)
  await settle()

  expect(seen.commands).toEqual(['clear'])
  expect(kit.spawnEnds.count).toBe(0)
  expect(await has(ui, 'gear-stop-tidy')).toBe(true)
  await $.session.end({ reason: 'clear', sessionId: 'local-id', resume: { id: 'local-id' } } as never)
  await settle()
  expect(kit.spawnEnds.count).toBe(0)
  expect(await has(ui, 'gear-stop-tidy')).toBe(false)
  open()
  await settle()
  expect(kit.spawnEnds.count).toBe(1)
  expect(await drawnText($)).not.toContain('치운 파일 3개')
  await ui.unmount()
})

// ── the list kept before a clear: the subagents are on it, the work known to have ended is not ──────────────
import { agentJobs, flightOf, hasEnded, stillRunning, tabsOf } from './model'

const TABS_TOOL = 'mcp__terminal__list_terminal_tabs'
// A row of the terminal's tab list, as the desktop app answers it.
const tabRow = (id: string, isRunning: boolean | null) => ({ tab_id: id, title: `탭 ${id}`, cwd: '/work', opened_by: 'claude', is_running_command: isRunning })
const SUB = '코어 합치기와 클로드 래퍼 맞춤'
const inFlight = (id: string, type: string, description: string) => ({ id, type, status: 'running', description })
const stop = ($: Engine, tasks?: unknown[]) => $.classic.Stop({ stop_hook_active: false, ...(tasks ? { background_tasks: tasks } : {}) } as never)
const spawnBehind = ($: Engine, description: string) =>
  $.agent.spawn({ tool_use_id: `u-${description}`, prompt: 'do', description, subagentType: 'general-purpose', parentModel: 'm', background: true, fork: false } as never)

// A turn engine whose tool calls answer like the real ones: a command sent to the background (bg1, bg2 …), a
// terminal tab per command (c1, c2 …), and the terminal's own tab list (asked: how many times; isDown: no such tool).
// The session would ask the person before the tab list is read: only a call that is let through reaches it.
const flightKit = (on: On) => {
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  turnEngine(on)
  agentEngine(on)
  on('fs.stat', (_, e) => ({ deny: `ENOENT ${e.path}` }))
  on('classic.Stop', () => ({}) as never)
  on('tool.check', (_, e) => ({ decision: e.tool === TABS_TOOL ? ('ask' as const) : ('allow' as const) }))
  const tabs: ReturnType<typeof tabRow>[] = []
  const list = { asked: 0, isDown: false }
  let serial = 0
  on('tool.call', (_, e) => {
    const input = e as unknown as Record<string, unknown>
    if (e.tool === 'Bash' && input.run_in_background === true) {
      serial += 1

      return { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: `bg${serial}` }, text: BG_TEXT(`bg${serial}`, `/tmp/tasks/bg${serial}.output`) } as never
    }
    if (e.tool.endsWith('run_in_terminal')) {
      tabs.push(tabRow(`c${tabs.length + 1}`, true))

      return { result: {}, text: JSON.stringify({ tab_id: `c${tabs.length}`, cwd: '/work' }) } as never
    }
    if (e.tool.endsWith('list_terminal_tabs')) {
      list.asked += 1
      if (list.isDown) throw new Error('no such tool')

      return { result: {}, text: JSON.stringify(tabs, null, 2) } as never
    }

    return { result: {} }
  })

  return { ...kit, tabs, list }
}

test('clear T10 순수부 — 하위 작업이 한 줄로 실리고, 끝난 것을 아는 일(끝난 탭 명령 · 끝난 명령)만 빠지고, 모르는 일은 남는다', () => {
  const at = 1_000_000
  // what the real app held on 2026-11-25: three tab commands and a command that had ended, a subagent that ran
  const board: JobBoard = {
    jobs: [
      job({ id: 'tab:c66', title: '맥 · 리눅스 검사', kind: 'terminal' }),
      job({ id: 'tab:c67', title: '실제 세션 두 번', kind: 'terminal' }),
      job({ id: 'tab:c68', title: '기어 검사', kind: 'terminal' }),
      job({ id: 'bg7', title: '전체 시험', output: '/tmp/tasks/bg7.output' }),
    ],
    extra: 0,
  }
  const team = [{ id: 'ag-1', name: SUB, tool: 'Bash', target: 'git merge', at: at + 50_000 }]
  expect(agentJobs(team)).toEqual([{ id: 'ag-1', title: SUB, kind: 'agent', startedAt: at + 50_000, changedAt: at + 50_000 }])
  expect(agentJobs([])).toEqual([])
  const tabs = tabsOf({ text: JSON.stringify([tabRow('c66', false), tabRow('c67', false), tabRow('c68', false)], null, 2) })
  expect(tabs).toEqual([{ id: 'c66', isRunning: false }, { id: 'c67', isRunning: false }, { id: 'c68', isRunning: false }])
  // the engine's list at two stops: the command in flight, then the subagent alone
  const first = flightOf(null, [inFlight('bg7', 'shell', '전체 시험')], at + 10_000)
  const flight = flightOf(first, [inFlight('ag-1', 'subagent', SUB)], at + 60_000)
  expect(flight).toEqual({ ever: ['bg7', 'ag-1'], now: ['ag-1'], at: at + 60_000 })
  const all: JobBoard = { jobs: [...board.jobs, ...agentJobs(team)], extra: 0 }
  expect(jobLines(stillRunning(all, { flight, tabs }))).toEqual([`- 하위 작업: ${SUB} — 알림의 task-id ag-1`])
  expect(jobsBrief(stillRunning(all, { flight, tabs }))?.split('\n')).toHaveLength(2)
  expect(jobsBrief(stillRunning(board, { flight, tabs }))).toBeNull()
  expect(stillRunning({ jobs: board.jobs, extra: 2 }, { flight, tabs }).extra).toBe(2)

  // nothing known: nothing is taken off
  expect(stillRunning(all, { flight: null, tabs: [] })).toEqual(all)
  const facts = { flight, tabs: [...tabs, { id: 'c70', isRunning: true }, { id: 'c71', isRunning: null }] }
  // a tab's command: only a listed tab with no command running is an end
  expect(hasEnded(job({ id: 'tab:c66', title: 't', kind: 'terminal' }), facts)).toBe(true)
  expect(hasEnded(job({ id: 'tab:c70', title: 't', kind: 'terminal' }), facts)).toBe(false)
  expect(hasEnded(job({ id: 'tab:c71', title: 't', kind: 'terminal' }), facts)).toBe(false)
  expect(hasEnded(job({ id: 'tab:c99', title: 't', kind: 'terminal' }), facts)).toBe(false)
  expect(hasEnded(job({ id: 'tab:1000000', title: 't', kind: 'terminal' }), facts)).toBe(false)
  // any other job: named in flight at an earlier stop, not at the last one, and not moved since
  expect(hasEnded(job({ id: 'bg7', title: 'c' }), facts)).toBe(true)
  expect(hasEnded(job({ id: 'bg7', title: 'c', changedAt: at + 60_001 }), facts)).toBe(false)
  expect(hasEnded(job({ id: 'bash-1000000', title: 'c' }), facts)).toBe(false)
  expect(hasEnded(job({ id: 'w1', title: 'w', kind: 'watch' }), facts)).toBe(false)
  expect(hasEnded(job({ id: 'ag-1', title: SUB, kind: 'agent', changedAt: at + 50_000 }), facts)).toBe(false)
  // a subagent whose end was not heard: named before, gone from the next stop's list
  const later = flightOf(flight, [], at + 90_000)
  expect(later).toEqual({ ever: ['bg7', 'ag-1'], now: [], at: at + 90_000 })
  expect(jobLines(stillRunning(all, { flight: later, tabs }))).toEqual([])

  // a stop that gives no list says nothing; rows without an id are not read
  expect(flightOf(flight, undefined, at + 99_000)).toBe(flight)
  expect(flightOf(null, undefined, at)).toBeNull()
  expect(flightOf(null, [{ id: 7 }, null, inFlight('a', 'shell', ''), inFlight('a', 'shell', '')], at)).toEqual({ ever: ['a'], now: ['a'], at })
  // the tab list in the shapes a tool answer comes in; anything else is no tab
  expect(tabsOf({ result: [tabRow('c1', true)] })).toEqual([{ id: 'c1', isRunning: true }])
  expect(tabsOf({ result: [{ type: 'text', text: JSON.stringify([tabRow('c2', null)]) }] })).toEqual([{ id: 'c2', isRunning: null }])
  expect(tabsOf({ result: {}, text: 'no tabs' })).toEqual([])
  expect(tabsOf({})).toEqual([])

  // the kept values hold a subagent's line across the clear
  const kept = { before: 62, at: 1_000, board: stillRunning(all, { flight, tabs }) }
  expect(parseClearKept(kept, 2_000)).toEqual(kept)
})

test('clear T11 비우기 전에 끝난 일은 첫 글에서 빠지고 도는 하위 작업은 실린다 — 끝난 탭 명령 셋 · 끝난 명령 하나 · 도는 하위 작업 하나', async ($, on) => {
  const kit = flightKit(on)
  withProject(kit)
  withRecord(kit)
  const opts = { percent: 40, hasTurns: true }
  const seen = clearEngine($, on, kit, opts)
  await start($)
  // morning: three commands in terminal tabs and one in the background; the turn stops with them running
  await spoken($, '검사 셋과 전체 시험을 돌려 줘')
  await signal($, 2, 'doing')
  await $.tool.call({ tool: 'mcp__terminal__run_in_terminal', command: 'bash a.sh', title: '맥 · 리눅스 검사' } as never)
  await $.tool.call({ tool: 'mcp__terminal__run_in_terminal', command: 'bash b.sh', title: '실제 세션 두 번' } as never)
  await $.tool.call({ tool: 'mcp__terminal__run_in_terminal', command: 'bash c.sh', title: '기어 검사' } as never)
  await $.tool.call({ tool: 'Bash', command: 'npm test', description: '전체 시험', run_in_background: true } as never)
  await stop($, [inFlight('bg1', 'shell', '전체 시험')])
  await endTurn($)
  await settle()
  expect(seen.commands).toEqual([])
  // the tabs were read as the turn ended (the mod's own call, let through without asking the person)
  expect(kit.list.asked).toBe(1)
  // they all end and no end is heard: the tabs stay open with no command in them, no notice reaches the mod
  for (const tab of kit.tabs) tab.is_running_command = false
  kit.clock.at += 8 * 3_600_000
  // evening: a subagent is sent to the background, and the turn stops over the mark with it alone in flight
  await spoken($, '코어를 합치고 래퍼를 맞춰 줘')
  await spawnBehind($, SUB)
  await stop($, [inFlight(`ag-${SUB}`, 'subagent', SUB)])
  opts.percent = 62
  await endTurn($)
  await settle()

  expect(seen.commands).toEqual(['clear'])
  expect(seen.firstText).toHaveLength(1)
  const lines = (seen.firstText[0] ?? '').split('\n')
  expect(lines[0]?.startsWith('[SCV 뒤에서 도는 일]')).toBe(true)
  expect(lines.slice(1)).toEqual([`- 하위 작업: ${SUB} — 알림의 task-id ag-${SUB}`])
  expect(kit.list.asked).toBe(2)
  // the pane's own list: the command the engine's list stopped naming at the evening stop is off it and in 'recently
  // finished' (its end notice never came); the tabs are still there. The mod's own looks at the tabs are not the
  // step's work: the turn's own calls are (the tab commands in a row count once, then Bash)
  const drawn = await drawnText($, ROWS)
  // the three tabs listed with no command running are off the list at that stop too (a tab's command is not in the engine's list)
  expect(drawn).not.toContain('뒤에서 도는 일 3')
  expect(drawn).toContain('전체 시험 끝')
  expect(drawn).toContain('▸ 도구 호출 2건')
  // the model's own call of the tab list is judged as ever
  expect((await $.tool.check({ tool: TABS_TOOL, input: {} } as never)).decision).toBe('ask')
})

test('clear T12 끝났는지 모르는 일은 첫 글에 남는다 — 탭 목록을 못 받은 탭 명령 · 엔진이 이름을 부른 적 없는 명령', async ($, on) => {
  const kit = flightKit(on)
  withProject(kit)
  withRecord(kit)
  const seen = clearEngine($, on, kit, { hasTurns: true })
  kit.list.isDown = true
  await start($)
  await spoken($, '검사와 전체 시험을 돌려 줘')
  await $.tool.call({ tool: 'mcp__terminal__run_in_terminal', command: 'bash a.sh', title: '맥 · 리눅스 검사' } as never)
  await $.tool.call({ tool: 'Bash', command: 'npm test', description: '전체 시험', run_in_background: true } as never)
  // the stop gives no list of work in flight
  await stop($)
  await endTurn($)
  await settle()

  expect(seen.commands).toEqual(['clear'])
  expect(kit.list.asked).toBe(1)
  expect((seen.firstText[0] ?? '').split('\n').slice(1)).toEqual(['- 터미널 탭의 명령: 맥 · 리눅스 검사', '- 명령: 전체 시험 — 출력 파일 /tmp/tasks/bg1.output'])
})

test('clear T13 끝이 들린 하위 작업은 싣지 않고, 탭 명령이 없으면 탭 목록을 묻지 않는다', async ($, on) => {
  const kit = flightKit(on)
  withProject(kit)
  withRecord(kit)
  const seen = clearEngine($, on, kit, { hasTurns: true })
  await start($)
  await spoken($, '둘로 나눠서 해 줘')
  await spawnBehind($, '문서 고치기')
  await spawnBehind($, SUB)
  // the first one's run ends before the turn does
  await turnEnd($, 'answer', 1, 'ag-문서 고치기')
  await endTurn($)
  await settle()

  expect(seen.commands).toEqual(['clear'])
  expect(kit.list.asked).toBe(0)
  expect((seen.firstText[0] ?? '').split('\n').slice(1)).toEqual([`- 하위 작업: ${SUB} — 알림의 task-id ag-${SUB}`])
})

import { isEchoOf, isTalkOutput, keepTalk, swapOutput, talkNotices, talkPage, typedBy, NO_TALK, TALK_COMMAND, TALK_STORED } from './model'
import type { Talk } from './model'

// One turn of the main conversation, start to end: what was typed and the last thing Claude said.
const exchange = async ($: Engine, typed: string, answer: string) => {
  await $.turn.start({ text: typed, turnId: 't1' })
  await $.turn.complete({ turnId: 't1', answer, durationMs: 1, isAborted: false, reason: 'answer' } as never)
  await settle()
}

test('clear T15 순수부 — 사람이 쓴 글만 고르고 · 마지막 셋만 기억하고 · 알림 글은 머리 하나와 대화마다 하나', () => {
  expect(typedBy('  고쳐 줘 ')).toBe('고쳐 줘')
  expect(typedBy('a < b 인지 봐 줘')).toBe('a < b 인지 봐 줘')
  expect(typedBy('<task-notification>\n<task-id>bg1</task-id>')).toBe('')
  expect(typedBy('')).toBe('')

  const four = [1, 2, 3, 4].reduce((list, n) => keepTalk(list, { user: `요청 ${n}`, answer: `답 ${n}` }), [] as Talk[])
  expect(four.map(talk => talk.user)).toEqual(['요청 2', '요청 3', '요청 4'])
  expect(keepTalk(four, { user: '', answer: '' })).toEqual(four)

  expect(talkNotices([], '/work/scv/conversations/new.md')).toEqual([])
  const long = '가'.repeat(5_000)
  const notices = talkNotices(
    [
      { user: '첫 요청', answer: long },
      { user: '', answer: '측정이 끝났습니다' },
    ],
    '/work/scv/conversations/new.md',
  )
  expect(notices).toHaveLength(3)
  expect(notices[0]).toContain('비우기 전 마지막 대화 2개')
  expect(notices[0]).toContain('전체 기록: /work/scv/conversations/new.md')
  // the answer is whole: nothing is cut
  expect(notices[1]).toBe(`── 직전 대화 1 / 2 ──\n나: 첫 요청\n\nClaude: ${long}`)
  expect(notices[2]).toBe('── 직전 대화 2 / 2 ──\n나: (입력 없이 시작한 턴 — 일이 끝났다는 알림 등)\n\nClaude: 측정이 끝났습니다')
  const alone = talkNotices([{ user: '멈춰', answer: '' }], null)
  expect(alone[0]).not.toContain('전체 기록')
  expect(alone[1]).toContain('Claude: (답 글 없음)')

  // one page for the conversation: the notices, a blank line between; none when nothing is remembered
  expect(talkPage([], null)).toBe('')
  expect(talkPage([{ user: '멈춰', answer: '' }], null)).toBe(alone.join('\n\n'))

  // the stored rows of the mod's own command: the echo, then the output row whose words are replaced
  expect(isEchoOf(`<command-name>/${TALK_COMMAND}</command-name>\n<command-args></command-args>`, TALK_COMMAND)).toBe(true)
  expect(isEchoOf('<command-name>/cost</command-name>', TALK_COMMAND)).toBe(false)
  expect(isTalkOutput('<local-command-stdout>아무 글</local-command-stdout>', true)).toBe(true)
  expect(isTalkOutput('<local-command-stdout>아무 글</local-command-stdout>', false)).toBe(false)
  expect(isTalkOutput(`<local-command-stdout>${UNANSWERED}</local-command-stdout>`, false)).toBe(true)
  expect(isTalkOutput(UNANSWERED, true)).toBe(false)
  expect(swapOutput(`<local-command-stdout>${UNANSWERED}</local-command-stdout>`, TALK_STORED)).toBe(`<local-command-stdout>${TALK_STORED}</local-command-stdout>`)
  expect(swapOutput('앞 <local-command-stdout>a</local-command-stdout> 뒤', 'b')).toBe('앞 <local-command-stdout>b</local-command-stdout> 뒤')
  expect(swapOutput('태그 없는 글', 'b')).toBe('b')
})

test('clear T16 비운 직후 마지막 대화 셋이 대화창에 보인다 — 자기 명령의 출력 줄에 그려지고, 답은 자르지 않고, 모델이 받는 첫 글에는 없고, 턴은 시작되지 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted: string[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)

    return { text: e.text } as never
  })
  await start($)
  const long = '나'.repeat(4_000)
  await exchange($, '요청 1', '답 1')
  await exchange($, '요청 2', '답 2')
  await exchange($, '요청 3', long)
  // under the mark: nothing is cleared and nothing is put into the conversation
  expect(seen.commands).toEqual([])
  expect(seen.pages).toEqual([])

  opts.percent = 62
  await exchange($, '<task-notification>\n<task-id>bg1</task-id>', '측정이 끝났습니다')

  expect(seen.commands).toEqual(['clear'])
  // the mod ran its own command once, after the clear was seen: its row is in the emptied conversation
  expect(seen.pages).toHaveLength(1)
  expect(seen.atClear).toEqual([1])
  // no notice row is put in: the desktop app does not draw one
  expect(seen.notices).toEqual([])
  const parts = (seen.pages[0] ?? '').split('\n\n── ')
  expect(parts).toHaveLength(4)
  expect(parts[0]).toContain('비우기 전 마지막 대화 3개')
  expect(parts[0]).toContain('전체 기록: /work/scv/conversations/new.md')
  // the row is drawn with the exchanges, not with the engine's words for an unanswered command
  expect(seen.pages[0]).not.toContain('no command.run hook')
  // the oldest of four is forgotten; the three kept are whole, oldest first
  expect(seen.pages[0]).not.toContain('요청 1')
  expect(parts[1]).toBe('직전 대화 1 / 3 ──\n나: 요청 2\n\nClaude: 답 2')
  expect(parts[2]).toBe(`직전 대화 2 / 3 ──\n나: 요청 3\n\nClaude: ${long}`)
  expect(parts[3]).toBe('직전 대화 3 / 3 ──\n나: (입력 없이 시작한 턴 — 일이 끝났다는 알림 등)\n\nClaude: 측정이 끝났습니다')
  // the model is handed none of it, and no turn starts by itself
  expect(seen.firstText.join('\n')).not.toContain('직전 대화')
  expect(submitted).toEqual([])
})

test('clear T17 비우기가 거절되면 직전 대화를 보이지 않는다 — 대화가 비워지지 않았으므로', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10, clear: 'refused' as const }
  const seen = clearEngine($, on, kit, opts)
  await start($)
  await exchange($, '요청 1', '답 1')
  opts.percent = 62
  await exchange($, '요청 2', '답 2')

  expect(seen.commands).toEqual(['clear', 'compact'])
  expect(seen.cleared).toBe(0)
  expect(seen.pages).toEqual([])
  expect(seen.notices).toEqual([])
})

test('clear T18 사람이 친 비우기 뒤에는 그 앞의 대화를 잊는다 — 다음 자동 비우기는 그 뒤의 대화만 보인다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  await start($)
  await exchange($, '요청 1', '답 1')
  await $.session.end({ reason: 'clear', sessionId: 'local-id' } as never)
  expect(seen.pages).toEqual([])

  opts.percent = 62
  await exchange($, '요청 2', '답 2')
  expect(seen.commands).toEqual(['clear'])
  expect(seen.pages).toHaveLength(1)
  expect(seen.pages[0]).toContain('비우기 전 마지막 대화 1개')
  expect(seen.pages[0]?.endsWith('── 직전 대화 1 / 1 ──\n나: 요청 2\n\nClaude: 답 2')).toBe(true)
})

test('clear T19 자기 명령의 줄이 저장될 때 — 출력 줄의 글은 표시용 한 줄로 바뀌고, 다른 명령의 줄과 다른 문의 줄은 그대로', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  const stored: string[] = []
  on('session.append', (_, e, next) => {
    stored.push(e.message.content.map(block => ('text' in block ? block.text : '')).join(''))

    return next(e)
  })
  await start($)
  const row = (text: string, door: string, type = 'system') =>
    $.session.append({ message: { type, content: [{ type: 'text', text }] }, door, origin: { kind: 'plugin', name: 'scv-dashboard' }, uuid: `row-${stored.length}` } as never)
  const echo = `<command-name>/${TALK_COMMAND}</command-name>`
  await row(echo, 'command', 'user')
  await row(`<local-command-stdout>${UNANSWERED}</local-command-stdout>`, 'command')
  await row('<command-name>/cost</command-name>', 'command', 'user')
  await row('<local-command-stdout>비용 줄</local-command-stdout>', 'command')
  // the same words by another door (a model's answer that quotes them) are not touched
  await row(`<local-command-stdout>${UNANSWERED}</local-command-stdout>`, 'response', 'assistant')

  expect(stored).toEqual([
    echo,
    `<local-command-stdout>${TALK_STORED}</local-command-stdout>`,
    '<command-name>/cost</command-name>',
    '<local-command-stdout>비용 줄</local-command-stdout>',
    `<local-command-stdout>${UNANSWERED}</local-command-stdout>`,
  ])
})

test('clear T20 자기 명령의 출력 줄을 그릴 때 — 보일 대화가 없으면 없다는 한 줄, 다른 명령의 줄은 그대로', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  const words: string[] = []
  on('ui.render', { component: 'CommandOutput' }, (kitApi, e) => {
    words.push((e.props as { text: string }).text)
    const { Text } = kitApi.ui.resolve(e as never) as { Text: (props: { children?: unknown }) => never }

    return <Text>row</Text>
  })
  await start($)
  const draw = (command: string, text: string) => $.ui.render({ component: 'CommandOutput', surface: 'desktop', requestId: 'row-1', props: { command, args: '', text, isErrored: false } } as never)
  await draw(TALK_COMMAND, UNANSWERED)
  await draw('cost', '비용 줄')

  expect(words).toEqual([NO_TALK, '비용 줄'])
})

import { storedTalkPage, trimTalk } from './model'

test('remote T1 · T2 긴 글은 앞 150자 + 줄임표 + 끝 150자로 줄고, 300자 이하는 그대로다', () => {
  const short = '가'.repeat(300)
  expect(trimTalk(short)).toBe(short)
  expect(trimTalk('')).toBe('')

  const head = '앞'.repeat(150)
  const middle = '중'.repeat(100)
  const tail = '끝'.repeat(150)
  const cut = trimTalk(`${head}${middle}${tail}`)
  expect(cut).toBe(`${head}\n…\n${tail}`)
  expect(cut).not.toContain('중')
  // the room is a parameter: another number keeps another length
  expect(trimTalk('abcdefghij', 2)).toBe('ab\n…\nij')
})

test('remote T3 · T4 저장할 글 — 머리말 한 줄과 직전 대화마다 줄인 글, 대화가 없으면 지금의 한 줄 안내', () => {
  expect(storedTalkPage([])).toBe(TALK_STORED)

  const long = `${'앞'.repeat(150)}${'중'.repeat(100)}${'끝'.repeat(150)}`
  const page = storedTalkPage([
    { user: '첫 요청', answer: long },
    { user: '', answer: '측정이 끝났습니다' },
    { user: long, answer: '' },
  ])
  const blocks = page.split('\n\n── ')
  expect(blocks).toHaveLength(4)
  expect(blocks[0]).toContain('비우기 전 마지막 대화 3개')
  expect(blocks[0]).toContain('할 일이 아닙니다')
  expect(page).not.toContain('중')
  expect(page).toContain(`── 직전 대화 1 / 3 ──\n나: 첫 요청\n\nClaude: ${'앞'.repeat(150)}\n…\n${'끝'.repeat(150)}`)
  expect(page).toContain('── 직전 대화 2 / 3 ──\n나: (입력 없이 시작한 턴 — 일이 끝났다는 알림 등)\n\nClaude: 측정이 끝났습니다')
  expect(page.endsWith(`── 직전 대화 3 / 3 ──\n나: ${'앞'.repeat(150)}\n…\n${'끝'.repeat(150)}\n\nClaude: (답 글 없음)`)).toBe(true)
})

test('remote T5 · T6 · T7 비운 뒤 자기 명령의 출력 줄은 줄인 직전 대화로 저장되고, 화면에는 전체가 그려지고, 다른 명령의 줄은 그대로다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  await start($)
  const long = `${'앞'.repeat(150)}${'중'.repeat(100)}${'끝'.repeat(150)}`
  await exchange($, '요청 1', '답 1')
  opts.percent = 62
  await exchange($, '요청 2', long)
  expect(seen.commands).toEqual(['clear'])
  // the screen of this app: the whole answer, as before
  expect(seen.pages).toHaveLength(1)
  expect(seen.pages[0]).toContain(`Claude: ${long}`)

  // the rows the conversation stores: clearEngine keeps the words of every system row (an output row is one)
  seen.notices.length = 0
  const stored = seen.notices
  const row = (text: string, door: string, type = 'system') =>
    $.session.append({ message: { type, content: [{ type: 'text', text }] }, door, origin: { kind: 'plugin', name: 'scv-dashboard' }, uuid: `row-${door}-${type}-${text.length}` } as never)
  const echo = `<command-name>/${TALK_COMMAND}</command-name>`
  await row(echo, 'command', 'user')
  await row(`<local-command-stdout>${UNANSWERED}</local-command-stdout>`, 'command')
  await row('<command-name>/cost</command-name>', 'command', 'user')
  await row('<local-command-stdout>비용 줄</local-command-stdout>', 'command')

  expect(stored).toHaveLength(2)
  expect(stored[0]?.startsWith('<local-command-stdout>[SCV] ')).toBe(true)
  expect(stored[0]?.endsWith('</local-command-stdout>')).toBe(true)
  expect(stored[0]).toContain('비우기 전 마지막 대화 2개')
  expect(stored[0]).toContain('── 직전 대화 1 / 2 ──\n나: 요청 1\n\nClaude: 답 1')
  expect(stored[0]).toContain(`── 직전 대화 2 / 2 ──\n나: 요청 2\n\nClaude: ${'앞'.repeat(150)}\n…\n${'끝'.repeat(150)}`)
  expect(stored[0]).not.toContain('중')
  expect(stored[1]).toBe('<local-command-stdout>비용 줄</local-command-stdout>')
})

// ── pane 0.6.2: the auto-clear switch and its mark are the project's own (its settings file) · the card's words ──
import { LIGHT_AUTO_KEY, LIGHT_PERCENT_KEY, lightFromSettings, lightLabel, lightSaidParts, lightSaveArgv } from './model'

const settingsRuns = (kit: { runs: { argv: string[]; cwd?: string }[] }) => kit.runs.filter(one => one.argv[1]?.endsWith('/scripts/settings-set.sh'))
const ON_50 = { isOn: true, percent: 50 }

test('mark T1 · T2 · T3 설정 글에서 기준과 켜짐을 읽는다 — 값이 없거나 틀리면 켜짐 · 50%, 설정 글이 없으면 없음', async () => {
  expect(lightFromSettings('{"SCV_CLEAR_PERCENT":"65","SCV_CLEAR_AUTO":"off"}')).toEqual({ isOn: false, percent: 65 })
  expect(lightFromSettings('{"SCV_CLEAR_PERCENT":70}')).toEqual({ isOn: true, percent: 70 })
  for (const text of ['{"SCV_LANG":"korean"}', '{"SCV_CLEAR_PERCENT":"300"}', '{"SCV_CLEAR_PERCENT":"abc"}', '{"SCV_CLEAR_PERCENT":"","SCV_CLEAR_AUTO":"on"}']) expect(lightFromSettings(text)).toEqual(ON_50)
  for (const text of [null, undefined, '', 'not json', '[]']) expect(lightFromSettings(text)).toBeNull()
  // the two keys, the command that writes the one that changed, and the words beside '컨텍스트 초기화'
  expect([LIGHT_PERCENT_KEY, LIGHT_AUTO_KEY]).toEqual(['SCV_CLEAR_PERCENT', 'SCV_CLEAR_AUTO'])
  expect(lightSaveArgv('/core', ON_50, { isOn: true, percent: 65 })).toEqual([['bash', '/core/scripts/settings-set.sh', 'SCV_CLEAR_PERCENT=65']])
  expect(lightSaveArgv('/core', ON_50, { isOn: false, percent: 50 })).toEqual([['bash', '/core/scripts/settings-set.sh', 'SCV_CLEAR_AUTO=off']])
  expect(lightSaveArgv('/core', { isOn: false, percent: 50 }, { isOn: true, percent: 55 }).map(one => one[2])).toEqual(['SCV_CLEAR_PERCENT=55', 'SCV_CLEAR_AUTO=on'])
  expect(lightSaveArgv('/core', ON_50, ON_50)).toEqual([])
  expect(lightLabel(ON_50)).toBe('50% 넘으면')
  expect(lightLabel({ isOn: false, percent: 50 })).toBe('꺼짐')
})

test('mark T4 · T5 ▶ 와 끄기는 SCV 의 설정 명령으로 프로젝트 설정 파일에 쓴다 — 보관 칸에는 쓰지 않는다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'light-up' })
  await settle()
  expect(settingsRuns(kit).map(one => one.argv)).toEqual([['bash', `${CORE_DIR}/scripts/settings-set.sh`, 'SCV_CLEAR_PERCENT=55']])
  expect(settingsRuns(kit)[0]?.cwd).toBe('/work')
  expect(await text(ui, /넘으면$/)).toBe('55% 넘으면')
  await ui.press({ key: 'light-toggle' })
  await settle()
  expect(settingsRuns(kit).at(-1)?.argv[2]).toBe('SCV_CLEAR_AUTO=off')
  expect(await text(ui, /^꺼짐$/)).toBe('꺼짐')
  expect(await labelOf(ui, 'light-toggle')).toBe('켜기')
  expect(await has(ui, 'light-up')).toBe(false)
  // the file holds both, its other key is as it was, and the store was never written
  expect(settingsOf(kit)).toEqual({ SCV_LANG: 'korean', SCV_CLEAR_PERCENT: '55', SCV_CLEAR_AUTO: 'off' })
  expect(kit.store.get('scv-dashboard:light')).toBeUndefined()
  await ui.unmount()
})

test('mark T6 · T7 세션이 시작되면 설정 파일의 값이 보인다 — 값이 없는 프로젝트는 보관 칸의 값이 아니라 50%', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit, { settings: '{"SCV_CLEAR_PERCENT":"70"}' })
  kit.store.set('scv-dashboard:light', { isOn: false, percent: 15 })
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /넘으면$/)).toBe('70% 넘으면')
  // the file changed under the session (another session's press, an edit by hand): the next reading follows it
  kit.extra['scv/scv_settings.json'] = '{"SCV_LANG":"korean"}'
  await endTurn($)
  await settle()
  expect(await text(ui, /넘으면$/)).toBe('50% 넘으면')
  await ui.unmount()
})

test('mark T8 설정 파일이 없는 폴더는 전처럼 보관 칸을 쓴다', async ($, on) => {
  const kit = engine(on, {})
  kit.store.set('scv-dashboard:light', { isOn: true, percent: 60 })
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /넘으면$/)).toBe('60% 넘으면')
  await ui.press({ key: 'light-up' })
  await settle()
  expect(await text(ui, /넘으면$/)).toBe('65% 넘으면')
  expect(settingsRuns(kit)).toHaveLength(0)
  expect(kit.store.get('scv-dashboard:light')).toEqual({ isOn: true, percent: 65 })
  await ui.unmount()
})

test('mark T9 기다리지 않고 세 번 눌러도 마지막 값이 파일에 남고, 다시 읽어도 옛 값으로 돌아가지 않는다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await Promise.all([ui.press({ key: 'light-up' }), ui.press({ key: 'light-up' }), ui.press({ key: 'light-up' })])
  await settle()
  expect(settingsRuns(kit).at(-1)?.argv[2]).toBe('SCV_CLEAR_PERCENT=65')
  expect(settingsOf(kit).SCV_CLEAR_PERCENT).toBe('65')
  await endTurn($)
  await settle()
  expect(await text(ui, /넘으면$/)).toBe('65% 넘으면')
  await ui.unmount()
})

test('mark T10 설정 쓰기가 실패하면 칸에 알리고, 다시 읽으면 파일의 값으로 돌아간다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  kit.procEnd.exitCode = 1
  await ui.press({ key: 'light-up' })
  await settle()
  expect(await text(ui, /^설정 파일에 /)).toBe('설정 파일에 저장하지 못함 — 다시 눌러 주세요')
  expect(settingsOf(kit).SCV_CLEAR_PERCENT).toBeUndefined()
  expect(kit.store.get('scv-dashboard:light')).toBeUndefined()
  kit.procEnd.exitCode = 0
  await endTurn($)
  await settle()
  expect(await text(ui, /넘으면$/)).toBe('50% 넘으면')
  await ui.unmount()
})

test('mark T12 비운 결과 줄 — 이름과 값으로 나뉘고, 이름이 없는 글은 값만이다', async () => {
  expect(lightSaidParts('마지막 비우기 62% → 3% · 1초 걸림')).toEqual({ name: '마지막 비우기', value: '62% → 3% · 1초 걸림' })
  expect(lightSaidParts('마지막 줄이기 62% → 8% · 1초 걸림 · 기록으로 바꿈')).toEqual({ name: '마지막 줄이기', value: '62% → 8% · 1초 걸림 · 기록으로 바꿈' })
  expect(lightSaidParts('가볍게 하지 못함 — 다음 턴 끝에 다시 봄')).toEqual({ name: null, value: '가볍게 하지 못함 — 다음 턴 끝에 다시 봄' })
  // a line from a session on an older pane is drawn as it came
  expect(lightSaidParts('비움 50% · 1초')).toEqual({ name: null, value: '비움 50% · 1초' })
})

test('mark T13 거울에서 누르면 거울 세션은 파일을 쓰지 않고, 작업 세션이 자기 프로젝트의 설정 파일에 쓴다', async ($, on) => {
  const kit = await hostKit($, on)
  await actFrom($, { do: 'lightMark', percent: 65 })
  await settle()
  expect(settingsRuns(kit).map(one => one.argv[2])).toEqual(['SCV_CLEAR_PERCENT=65'])
  expect(lastSent(kit).light).toEqual({ isOn: true, percent: 65 })
})

test('mark T13 (거울 쪽) 거울 세션의 ▶ 는 요청만 보낸다 — 설정 명령은 돌지 않는다', async ($, on) => {
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000, tokens: 80000, percent: 40 }, rateLimits: [] } }) as never)
  const env = await startPresser($, on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'light-up' })
  await settle()
  expect(actsOf(env).at(-1)).toBe('{"do":"lightMark","percent":55}')
  expect(settingsRuns(env)).toHaveLength(0)
  await ui.unmount()
})

// ── pane 0.7.0: the language row · every drawn text in the project's SCV language ──────────
import { LANG_KEY, PACKS, cleanLang, langChoice, langFromSettings, langSaveArgv, packFile, packFor, packRequest, parsePack, sayProps, toLang } from './lang'
import { WORDS } from './words'

const EN = '{"SCV_LANG":"english"}'
const JA = '{"SCV_LANG":"japanese"}'
// a gear index and a plan a person wrote in English, so any Korean left on the screen is the pane's own
const EN_INDEX = ['make-list\tgear\tpure\tnone\tlines\tmake a list\tlist things', 'push-tags\ttooth\toutward\tnone\tlines\tpush the tags\t', 'ci-all\tgear\teffect\tnone\tverdict\trun every test\trun tests\tos=mac'].join('\n')
const EN_PLAN = () => ({ a: plan({ title: 'Dashboard', status: 'in_progress', steps: ['[x] read', '[~] build', '[!] ship', 'check'], tests: ['first', 'second'] }) })
// every drawn text that still holds Korean, the texts a test put there itself left out
const koreanLeft = (drawn: string, own: readonly string[] = []) => [
  ...new Set(
    own
      .reduce((text, one) => text.split(one).join(''), drawn)
      .match(/"(?:[^"\\]|\\.)*[가-힣](?:[^"\\]|\\.)*"/g) ?? [],
  ),
]
// the pane in a language, opened as far as its buttons go: each press's screen, all in one text
const drawnOpened = async ($: Engine, on: On, settings: string) => {
  const kit = engine(on, EN_PLAN())
  withProject(kit, { settings, index: EN_INDEX })
  kit.extra['/work/.git/HEAD'] = 'ref: refs/heads/main\n'
  on('session.usage', () => ({ value: { rateLimits: LIMITS, context: { percent: 40 } } }) as never)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const screens = [await drawnText($)]
  for (const key of ['more-toggle', 'tests-toggle', 'step-2', 'step-3', 'gear-open-make-list', 'gear-open-push-tags', 'words-toggle', 'words-add', 'lang-open']) {
    if (!(await has(ui, key))) continue
    await ui.press({ key })
    await settle()
    screens.push(await drawnText($))
  }
  await ui.unmount()

  return { kit, drawn: screens.join('\n') }
}

test('lang T1 · T2 설정 글에서 언어를 읽는다 — 값이 없으면 한국어, 설정 글이 없으면 없음', () => {
  expect(['english', 'japanese', 'korean', 'French'].map(one => langFromSettings(JSON.stringify({ SCV_LANG: one })))).toEqual(['english', 'japanese', 'korean', 'french'])
  expect(langFromSettings('{"SCV_CLEAR_PERCENT":"50"}')).toBe('korean')
  expect(langFromSettings('{"SCV_LANG":""}')).toBe('korean')
  expect(langFromSettings('{"SCV_LANG":3}')).toBe('korean')
  for (const text of [null, undefined, '', 'not json', '[]']) expect(langFromSettings(text)).toBeNull()
  // a name as the file keeps it: lower case, the three known names for their aliases, nothing a file name cannot take
  expect([' EN ', '한국어', '日本語', 'Français', 'Tiếng Việt'].map(cleanLang)).toEqual(['english', 'korean', 'japanese', 'français', 'tiếng việt'])
  for (const bad of ['', '   ', '../x', 'a/b', 'x'.repeat(41), 3, null]) expect(cleanLang(bad)).toBeNull()
  expect(langChoice('korean')).toEqual({ pick: 'korean', name: '한국어' })
  expect(langChoice('japanese')).toEqual({ pick: 'japanese', name: '日本語' })
  expect(langChoice('français')).toEqual({ pick: 'other', name: 'français' })
  expect(LANG_KEY).toBe('SCV_LANG')
  expect(langSaveArgv('/core', 'english')).toEqual(['bash', '/core/scripts/settings-set.sh', 'SCV_LANG=english'])
  expect(packFile('tiếng việt')).toBe('scv/dashboard-lang/tiếng-việt.json')
})

test('lang T3 영어를 고르면 창의 글 전부가 영어로 보인다 — 한글이 남은 글 0개', async ($, on) => {
  const { drawn } = await drawnOpened($, on, EN)
  for (const label of ['Folder', 'Branch', 'Context', 'Usage limit', 'Context reset', 'Language', 'Ask at every decision  on', 'Test results']) expect(drawn).toContain(`"${label}"`)
  // the one Korean text is a language's own name in the list
  expect(koreanLeft(drawn, ['"한국어"'])).toEqual([])
})

test('lang T4 일본어를 고르면 창의 글 전부가 일본어로 보인다 — 한글이 남은 글 0개', async ($, on) => {
  const { drawn } = await drawnOpened($, on, JA)
  for (const label of ['フォルダ', 'ブランチ', 'コンテキスト', '使用上限', 'コンテキスト初期化', '言語']) expect(drawn).toContain(`"${label}"`)
  expect(koreanLeft(drawn, ['"한국어"'])).toEqual([])
})

test('lang T5 · T6 한국어일 때 글은 그대로이고, 언어 칸은 위쪽 칸의 맨 아래에 있다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await drawnText($)
  const at = (label: string) => drawn.indexOf(`"${label}"`)
  expect(['폴더', '컨텍스트', '컨텍스트 초기화', '언어', '결정마다 물어보기  켬'].map(at).every(one => one >= 0)).toBe(true)
  expect(at('폴더') < at('컨텍스트') && at('컨텍스트') < at('컨텍스트 초기화') && at('컨텍스트 초기화') < at('언어') && at('언어') < at('결정마다 물어보기  켬')).toBe(true)
  // the bar's ▶ is drawn before the language row too
  expect(drawn.indexOf('"light-up"') < at('언어')).toBe(true)
  expect(await labelOf(ui, 'lang-open')).toBe('한국어 ▾')
  expect(toLang(null)('폴더')).toBe('폴더')
  expect(toLang(packFor('korean', null))('약 3분 2초 남음(추정)')).toBe('약 3분 2초 남음(추정)')
  await ui.unmount()
})

test('lang T7 언어를 고르면 SCV 의 설정 명령으로 그 값만 쓰고, 창이 그 언어로 보인다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit, { settings: '{"SCV_LANG":"korean","SCV_CLEAR_PERCENT":"45"}' })
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'lang-open' })
  expect(((await ui.find({ type: 'Select', key: 'lang-pick' }))?.props.options as { value: string; label: string }[]).map(one => one.label)).toEqual(['한국어', 'English', '日本語', '기타'])
  await ui.select({ key: 'lang-pick', value: 'english' })
  await settle()
  expect(settingsRuns(kit).map(one => one.argv)).toEqual([['bash', `${CORE_DIR}/scripts/settings-set.sh`, 'SCV_LANG=english']])
  expect(settingsRuns(kit)[0]?.cwd).toBe('/work')
  expect(await labelOf(ui, 'lang-open')).toBe('English ▾')
  expect(await text(ui, /^Folder$/)).toBe('Folder')
  expect(await text(ui, /^Language changed/)).toBe('Language changed — English from the next message')
  await ui.press({ key: 'lang-open' })
  await ui.select({ key: 'lang-pick', value: 'japanese' })
  await settle()
  expect(settingsRuns(kit).map(one => one.argv[2])).toEqual(['SCV_LANG=english', 'SCV_LANG=japanese'])
  expect(await labelOf(ui, 'lang-open')).toBe('日本語 ▾')
  expect(await text(ui, /^フォルダ$/)).toBe('フォルダ')
  // the same language again writes nothing; the other key is as it was
  await ui.press({ key: 'lang-open' })
  await ui.select({ key: 'lang-pick', value: 'japanese' })
  await settle()
  expect(settingsRuns(kit)).toHaveLength(2)
  expect(settingsOf(kit)).toEqual({ SCV_LANG: 'japanese', SCV_CLEAR_PERCENT: '45' })
  await ui.unmount()
})

test('lang T7 (실패) 설정 쓰기가 실패하면 언어는 그대로이고 칸에 알린다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  kit.procEnd.exitCode = 1
  await ui.press({ key: 'lang-open' })
  await ui.select({ key: 'lang-pick', value: 'english' })
  await settle()
  expect(await text(ui, /^언어를 바꾸지 못함/)).toBe('언어를 바꾸지 못함 — 다시 눌러 주세요')
  expect(await labelOf(ui, 'lang-open')).toBe('한국어 ▾')
  expect(settingsOf(kit).SCV_LANG).toBe('korean')
  await ui.unmount()
})

test('lang T8 사용자가 쓴 글은 번역하지 않는다 — 계획 제목 · 단계 이름 · 브랜치 이름', async ($, on) => {
  const kit = engine(on, { a: plan({ title: '결제 화면 고치기', status: 'in_progress', steps: ['[~] 환불 단추 넣기', '끝 확인'] }) })
  withProject(kit, { settings: EN, index: EN_INDEX })
  kit.extra['/work/.git/HEAD'] = 'ref: refs/heads/feat/환불\n'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await drawnText($)
  expect(drawn).toContain('결제 화면 고치기')
  expect(drawn).toContain('1. 환불 단추 넣기')
  expect(await labelOf(ui, 'branch-open')).toBe('feat/환불 ▾')
  expect(drawn).toContain('"Branch"')
  expect(drawn).toContain('"Steps"')
  // texts shaped like the pane's own but written by a person stay as written
  const say = toLang(PACKS.english ?? null)
  for (const own of ['내가 쓴 메모', '기초', '캐시 초기화', '1단계 구현', 'feat/환불']) expect(say(own)).toBe(own)
  await ui.unmount()
})

test('lang T9 숫자와 이름이 낀 글은 틀로 바뀐다 — 숫자는 그대로, 둘레의 글만', () => {
  const en = toLang(PACKS.english ?? null)
  const ja = toLang(PACKS.japanese ?? null)
  expect(en('약 3분 12초 남음(추정)')).toBe('about 3m 12s left (estimate)')
  expect(en('통과 4 · 실패 1 · 결과 없음 2')).toBe('Pass 4 · Fail 1 · No result 2')
  expect(en('50% 넘으면')).toBe('above 50%')
  expect(en('5시간 72% · 17:40 초기화 · 7일 31%')).toBe('5h 72% · resets 17:40 · 7d 31%')
  expect(en('3단계 진행 중 · 막힘 없음 · 약 2분 5초 남음(추정)')).toBe('Step 3 in progress · Nothing blocked · about 2m 5s left (estimate)')
  expect(en('1 · 3~5단계 막힘 · 막힘 2 · 남은 시간 추정 불가')).toBe('Step 1 · 3~5 blocked · Blocked 2 · Time left unknown')
  expect(en('결과를 읽거나 다음을 정하는 중 (14:02부터)')).toBe('Reading a result or deciding what is next (since 14:02)')
  expect(en('62% → 8% · 1초 걸림 · 비우지 못해 기록으로 바꿈')).toBe('62% → 8% · took 1s · could not clear, replaced with the record')
  // a part a person wrote stays inside a text the pane made
  expect(en('T1 내 시험 — 통과')).toBe('T1 내 시험 — pass')
  expect(en('할 일 2/5 · 시험 쓰기')).toBe('To do 2/5 · 시험 쓰기')
  expect(en('14:02 빌드 끝')).toBe('14:02 빌드 done')
  expect(ja('약 3분 12초 남음(추정)')).toBe('残り約 3分12秒(推定)')
  expect(ja('통과 4 · 실패 1 · 결과 없음 2')).toBe('合格 4 · 失敗 1 · 結果なし 2')
  // every key has both languages, and a slot a key names is in both
  for (const [key, texts] of Object.entries(WORDS)) {
    expect(texts.every(one => one !== '')).toBe(true)
    const slots = [...key.matchAll(/\{[#=]?(\d)\}/g)].map(one => one[1]).sort()
    for (const one of texts) expect([...one.matchAll(/\{(\d)\}/g)].map(found => found[1]).sort()).toEqual(slots)
  }
  // an element's texts are said, what a person typed or picks by is not
  expect(sayProps({ label: '저장', placeholder: '값을 적기', value: '저장', key: '저장', children: ['폴더', 3, null], options: [{ value: '기타', label: '기타' }] }, en)).toEqual({
    label: 'Save',
    placeholder: 'Type a value',
    value: '저장',
    key: '저장',
    children: ['Folder', 3, null],
    options: [{ value: '기타', label: 'Other' }],
  })
})

test('lang T10 기타 언어: 저장한 번역이 있으면 그것으로, 없는 글은 영어로 보인다', async ($, on) => {
  const sent: string[] = []
  on('prompt.submit', (_, e) => {
    sent.push(e.text)

    return { text: e.text }
  })
  const kit = engine(on, {})
  withProject(kit, { settings: '{"SCV_LANG":"french"}', index: EN_INDEX })
  kit.extra['scv/dashboard-lang/french.json'] = '{"폴더":"Dossier","컨텍스트":"Contexte"}'
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await drawnText($)
  expect(drawn).toContain('"Dossier"')
  expect(drawn).toContain('"Contexte"')
  expect(drawn).toContain('"Context reset"')
  expect(koreanLeft(drawn)).toEqual([])
  expect(await labelOf(ui, 'lang-open')).toBe('french ▾')
  expect(await has(ui, 'lang-ask')).toBe(false)
  expect(sent).toEqual([])
  await ui.unmount()
})

test('lang T11 기타 언어: 저장한 번역이 없으면 영어로 보이고 번역을 한 번만 요청한다', async ($, on) => {
  const sent: string[] = []
  on('prompt.submit', (_, e) => {
    sent.push(e.text)

    return { text: e.text }
  })
  const kit = engine(on, {})
  withProject(kit, { index: EN_INDEX })
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'lang-open' })
  await ui.select({ key: 'lang-pick', value: 'other' })
  await ui.input({ key: 'lang-name', text: 'Français' })
  await settle()
  expect(settingsRuns(kit).map(one => one.argv[2])).toEqual(['SCV_LANG=français'])
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain('français')
  expect(sent[0]).toContain('scv/dashboard-lang/français.json')
  expect(sent[0]).toContain('/hooks/words.ts')
  expect(sent[0]).toBe(packRequest({ lang: 'français', file: 'scv/dashboard-lang/français.json', source: `${sent[0]?.match(/Read (\S+)\/hooks\/words\.ts/)?.[1]}/hooks/words.ts` }))
  expect(await text(ui, /^Asked Claude/)).toBe('Asked Claude for the français translation — shown in English until it is there')
  expect(await labelOf(ui, 'lang-open')).toBe('français ▾')
  expect(koreanLeft(await drawnText($))).toEqual([])
  // the project read again and again: no second request
  for (let i = 0; i < 3; i += 1) {
    await endTurn($)
    await settle()
  }
  expect(sent).toHaveLength(1)
  expect(settingsRuns(kit)).toHaveLength(1)
  // once the file is there the pane draws with it
  kit.extra['scv/dashboard-lang/français.json'] = '{"폴더":"Dossier"}'
  await endTurn($)
  await settle()
  expect(await text(ui, /^Dossier$/)).toBe('Dossier')
  await ui.unmount()
})

test('lang T12 저장한 번역이 깨졌으면 영어로 보이고 터지지 않는다', async ($, on) => {
  expect(parsePack('not json')).toBeNull()
  expect(parsePack('[1,2]')).toBeNull()
  expect(parsePack(null)).toBeNull()
  expect(parsePack('{"폴더": 3, "브랜치": ""}')).toEqual({})
  expect(parsePack('{"폴더":"Dossier","x":7}')).toEqual({ 폴더: 'Dossier' })
  expect(toLang(packFor('french', parsePack('{"폴더": 3}')))('폴더')).toBe('Folder')
  expect(toLang(packFor('french', null))('브랜치')).toBe('Branch')
  const kit = engine(on, {})
  withProject(kit, { settings: '{"SCV_LANG":"french"}', index: EN_INDEX })
  kit.extra['scv/dashboard-lang/french.json'] = '{ this is not json'
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^Folder$/)).toBe('Folder')
  expect(await text(ui, /^No french/)).toBe('No french translation yet — shown in English')
  expect(await labelOf(ui, 'lang-ask')).toBe('Ask for translation')
  await ui.unmount()
})

test('lang T13 설정 파일이 없는 폴더에는 언어 칸이 없고 글은 한국어다', async ($, on) => {
  const kit = engine(on, {})
  withUsage($, on, 40, kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await drawnText($)
  expect(drawn).toContain('"컨텍스트"')
  expect(drawn).not.toContain('"언어"')
  expect(await has(ui, 'lang-open')).toBe(false)
  expect(settingsRuns(kit)).toHaveLength(0)
  await ui.unmount()
})

test('lang T14 거울에서 고르면 거울 세션은 요청만 보내고, 작업 세션이 자기 설정 파일에 쓴다', async ($, on) => {
  const ok = (act: unknown) => parseAct(JSON.stringify(act))
  expect(ok({ do: 'lang', to: 'english' })).toEqual({ do: 'lang', to: 'english' })
  expect(ok({ do: 'lang', to: 'français' })).toEqual({ do: 'lang', to: 'français' })
  for (const bad of ['English', '../x', '', 7]) expect(ok({ do: 'lang', to: bad })).toBeNull()
  expect(actLabel({ do: 'lang', to: 'japanese' })).toBe('언어 → 日本語')
  const kit = await hostKit($, on)
  await actFrom($, { do: 'lang', to: 'english' })
  await settle()
  expect(settingsRuns(kit).map(one => one.argv[2])).toEqual(['SCV_LANG=english'])
  expect(JSON.parse(lastSent(kit).snapshot.settingsText as string).SCV_LANG).toBe('english')
})

test('lang T14 (거울 쪽) 거울 세션의 언어 칸은 요청만 보낸다 — 설정 명령은 돌지 않는다', async ($, on) => {
  const env = await startPresser($, on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'lang-open' })
  await ui.select({ key: 'lang-pick', value: 'english' })
  await settle()
  expect(actsOf(env).at(-1)).toBe('{"do":"lang","to":"english"}')
  expect(settingsRuns(env)).toHaveLength(0)
  await ui.unmount()
})

test('lang T14 (옛 작업 세션) 언어 바꾸기를 모르는 작업 세션의 거울에는 언어 칸의 단추가 없다', async ($, on) => {
  await startPresser($, on, { acts: 2 })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await has(ui, 'lang-open')).toBe(false)
  expect(await has(ui, 'light-up')).toBe(true)
  expect(await text(ui, /^한국어$/)).toBe('한국어')
  await ui.unmount()
})

test('lang T15 창이 띄우는 알림도 고른 언어로 나온다', async ($, on) => {
  const kit = directKit(on)
  kit.extra['scv/scv_settings.json'] = EN
  await start($)
  await $.session.receive(hello())
  await settle()
  expect(kit.toasts.at(-1)).toBe("SCV: another session is viewing this session's pane (session_viewer)")
  expect(kit.toasts.filter(one => /[가-힣]/.test(one))).toEqual([])
})

test('lang T16 영어로 그려도 느려지지 않는다 — 한국어로 그리는 시간의 1.5배 안', async ($, on) => {
  const kit = engine(on, EN_PLAN())
  withProject(kit, { index: Array.from({ length: 20 }, (_, i) => `gear-${i}\tgear\tpure\tnone\tlines\tdo thing ${i}\twhen ${i}`).join('\n') })
  on('session.usage', () => ({ value: { rateLimits: LIMITS, context: { percent: 40 } } }) as never)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const median = async () => {
    const took: number[] = []
    for (let i = 0; i < 30; i += 1) {
      const from = performance.now()
      await drawnText($)
      took.push(performance.now() - from)
    }

    return took.sort((a, b) => a - b)[15] ?? 0
  }
  await drawnText($)
  const korean = await median()
  await ui.press({ key: 'lang-open' })
  await ui.select({ key: 'lang-pick', value: 'english' })
  await settle()
  expect(await text(ui, /^Folder$/)).toBe('Folder')
  await drawnText($)
  const english = await median()
  const out = (globalThis as { console?: { log: (line: string) => void } }).console
  out?.log(`lang T16 그리는 시간(가운데 값, 서른 번): 한국어 ${korean.toFixed(2)} ms · 영어 ${english.toFixed(2)} ms · ${(english / korean).toFixed(2)}배`)
  expect(english).toBeLessThanOrEqual(korean * 1.5 + 1)
  await ui.unmount()
})

// ── pane: the task list is shown again after a clear ─────────────────────────────
import { afterClearBrief, afterClearPrompt, isListClosed, listToolOf, repinBrief, repinOf, repinOpen, REPIN_TAG, WRAP_TOOL } from './model'
import type { Repin } from './model'

const LIST_TOOL = 'mcp__ccd_turn__update_plan'
const REPIN_ITEMS: Repin['items'] = [
  { content: '코드 읽기', status: 'completed' },
  { content: '시험 쓰기', status: 'in_progress' },
  { content: '고치기', status: 'pending' },
]
const REPIN_DONE: Repin['items'] = REPIN_ITEMS.map(item => ({ ...item, status: 'completed' as const }))
const asTasks = (items: Repin['items']) => items.map((item, i) => ({ id: String(i + 1), subject: item.content, status: item.status }))

test('repin T1 · T2 순수부 — 목록을 통째로 보내는 도구만 가리고, 목록이 있으면 모두 끝난 것도 다시 띄울 것이 있다', () => {
  expect([LIST_TOOL, 'TodoWrite', 'TaskCreate', 'Bash'].map(listToolOf)).toEqual([LIST_TOOL, 'TodoWrite', null, null])

  expect(repinOf(asTasks(REPIN_ITEMS), LIST_TOOL)).toEqual({ tool: LIST_TOOL, items: REPIN_ITEMS })
  expect(repinOf(asTasks(REPIN_DONE), LIST_TOOL)).toEqual({ tool: LIST_TOOL, items: REPIN_DONE })
  // a closed list goes as all done, whatever state the model had last sent
  expect(repinOf(asTasks(REPIN_ITEMS), LIST_TOOL, true)).toEqual({ tool: LIST_TOOL, items: REPIN_DONE })
  expect(repinOf([], LIST_TOOL, true)).toBeNull()
  // closed: wrapped up after the list last changed, and no work left running
  expect(isListClosed(true, NO_JOBS)).toBe(true)
  expect(isListClosed(false, NO_JOBS)).toBe(false)
  expect(isListClosed(true, { jobs: [], extra: 1 })).toBe(false)
  expect(repinOf([], LIST_TOOL)).toBeNull()
  expect(repinOf(asTasks(REPIN_ITEMS), null)).toBeNull()
})

test('repin T3 보관한 값에서 다시 띄울 것을 읽는다 — 옛 모양과 엉뚱한 상태는 목록 없이 나머지만', () => {
  const repin: Repin = { tool: LIST_TOOL, items: REPIN_ITEMS }

  expect(parseClearKept({ before: 62, at: 1_000, board: NO_JOBS, repin }, 2_000)).toEqual({ before: 62, at: 1_000, board: NO_JOBS, repin })
  const old = parseClearKept({ before: 62, at: 1_000, board: NO_JOBS }, 2_000)
  expect(old).toEqual({ before: 62, at: 1_000, board: NO_JOBS })
  expect(old?.repin).toBeUndefined()
  const odd = parseClearKept({ before: 62, at: 1_000, board: NO_JOBS, repin: { tool: LIST_TOOL, items: [{ content: 'x', status: 'someday' }] } }, 2_000)
  expect(odd).toEqual({ before: 62, at: 1_000, board: NO_JOBS })
  expect(parseClearKept({ before: 62, at: 1_000, board: NO_JOBS, repin: { tool: 'TaskCreate', items: REPIN_ITEMS } }, 2_000)?.repin).toBeUndefined()
})

test('repin T4 · T5 안내 글 — 도구 이름과 그대로 보낼 값이 실리고, 뒤에서 도는 일 안내와 하나로 이어진다', () => {
  const brief = repinBrief({ tool: LIST_TOOL, items: REPIN_ITEMS }) ?? ''
  const [head, json] = brief.split('\n')
  expect(head).toContain('[SCV 비우기 전 할 일 목록]')
  expect(head).toContain(LIST_TOOL)
  expect(head).toContain(`<${REPIN_TAG}>`)
  // steps are left: go on with them, a release too — and never stop because of the clear
  expect(repinOpen({ tool: LIST_TOOL, items: REPIN_ITEMS })).toBe(2)
  expect(head).toContain('끝나지 않은 단계를 묻지 않고 이어서 하세요')
  expect(head).toContain('릴리스처럼 되돌릴 수 없는 단계도 남은 단계면 합니다')
  expect(head).toContain('[SCV resume]')
  expect(head).not.toContain('남은 일을 새로 시작하지 마세요')
  // nothing is left: say the next step and end — never a job the list did not hold
  const doneHead = (repinBrief({ tool: LIST_TOOL, items: REPIN_DONE }) ?? '').split('\n')[0] ?? ''
  expect(repinOpen({ tool: LIST_TOOL, items: REPIN_DONE })).toBe(0)
  expect(repinOpen(null)).toBe(0)
  expect(doneHead).toContain('다음 할 일을 한 줄로 알린 뒤 끝내세요')
  expect(doneHead).not.toContain('이어서 하세요')
  expect(doneHead).toContain('목록에 없던 일을 새로 시작하지는 마세요')
  expect(JSON.parse(json ?? '{}')).toEqual({ items: REPIN_ITEMS, scope: 'continuation' })

  const todo = repinBrief({ tool: 'TodoWrite', items: REPIN_ITEMS }) ?? ''
  expect(todo.split('\n')[0]).toContain('TodoWrite')
  expect(JSON.parse(todo.split('\n')[1] ?? '{}')).toEqual({ todos: REPIN_ITEMS.map(item => ({ ...item, activeForm: item.content })) })
  expect(repinBrief(null)).toBeNull()
  expect(repinBrief(undefined)).toBeNull()

  expect(afterClearBrief('뒤의 일', '목록')).toBe('뒤의 일\n\n목록')
  expect(afterClearBrief('뒤의 일', null)).toBe('뒤의 일')
  expect(afterClearBrief(null, '목록')).toBe('목록')
  expect(afterClearBrief(null, null)).toBeNull()

  // the prompt after a clear: one tagged block either way, the list first, then by what is left
  for (const open of [0, 2]) {
    const prompt = afterClearPrompt(open)
    expect(prompt.startsWith(`<${REPIN_TAG}>\n`)).toBe(true)
    expect(prompt.endsWith(`\n</${REPIN_TAG}>`)).toBe(true)
    expect(prompt.split('\n')).toHaveLength(3)
    expect(prompt).toContain('비우기 전 할 일 목록을 다시 띄우세요')
    expect(prompt).not.toContain('남은 일을 새로 시작하지 마세요')
    expect(prompt).toContain('목록에 없던 일을 새로 시작하지는 마세요')
  }
  const go = afterClearPrompt(2)
  expect(go.indexOf('다시 띄우세요')).toBeLessThan(go.indexOf('끝나지 않은 단계를 묻지 않고 이어서 하세요'))
  expect(go).toContain('비웠다는 이유로 멈추거나 다시 묻지 마세요')
  expect(go).toContain('릴리스처럼 되돌릴 수 없는 단계도 남은 단계면 합니다')
  const rest = afterClearPrompt(0)
  expect(rest).toContain('지금 상태와 다음 할 일을 한 줄로 알린 뒤 끝내세요')
  expect(rest).not.toContain('이어서 하세요')
})

// A turn in which the list tool is called with `items`, ending with the conversation `percent` full.
const listedTurn = async ($: Engine, opts: { percent: number }, items: Repin['items'] | null, percent: number) => {
  await $.turn.start({ text: '고쳐 줘', turnId: 't1' })
  if (items) await $.tool.call({ tool: LIST_TOOL, items } as never)
  opts.percent = percent
  await $.turn.complete({ turnId: 't1', answer: '하는 중입니다', durationMs: 1, isAborted: false, reason: 'answer' } as never)
  await settle()
}

test('repin T6 · T7 · T10 비운 뒤 직전 대화 줄 다음에 글을 한 번 보내고, 비운 뒤의 안내에 비우기 전 목록이 실린다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted: { text: string; pages: number; cleared: number }[] = []
  on('prompt.submit', (_, e) => {
    submitted.push({ text: e.text, pages: seen.pages.length, cleared: seen.cleared })

    return { text: e.text } as never
  })
  await start($)
  await listedTurn($, opts, REPIN_ITEMS, 62)

  expect(seen.commands).toEqual(['clear'])
  // one prompt, the tagged line, sent once the clear was seen and the last exchanges were drawn
  expect(submitted).toEqual([{ text: afterClearPrompt(2), pages: 1, cleared: 1 }])
  // the list itself goes to the model alone, in what the new conversation starts with
  expect(seen.firstText.join('\n')).toContain(repinBrief({ tool: LIST_TOOL, items: REPIN_ITEMS }) ?? 'none')
  // the row of the last exchanges is as before: no list in it
  expect(seen.pages[0]).toContain('직전 대화 1 / 1')
  expect(seen.pages[0]).not.toContain('시험 쓰기')
  // the kept values are used once
  expect(kit.store.has(CLEAR_KEY)).toBe(false)
})

test('repin T8 모두 끝난 목록도 비운 뒤에 다시 띄운다 — 끝난 일이 보인다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted: string[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)

    return { text: e.text } as never
  })
  await start($)

  // a list all done: cleared, the line is sent once and the list is carried as it stands
  await listedTurn($, opts, REPIN_DONE, 62)
  expect(seen.cleared).toBe(1)
  expect(submitted).toEqual([afterClearPrompt(0)])
  expect(seen.firstText.join('\n')).toContain(repinBrief({ tool: LIST_TOOL, items: REPIN_DONE }) ?? 'none')
})

// A turn in which the list tool is called with `items`, then the calls in `after`, ending `percent` full.
const wrappedTurn = async ($: Engine, opts: { percent: number }, after: Record<string, unknown>[], percent: number) => {
  await $.turn.start({ text: '고쳐 줘', turnId: 't1' })
  await $.tool.call({ tool: LIST_TOOL, items: REPIN_ITEMS } as never)
  for (const call of after) await $.tool.call(call as never)
  opts.percent = percent
  await $.turn.complete({ turnId: 't1', answer: '끝났습니다', durationMs: 1, isAborted: false, reason: 'answer' } as never)
  await settle()
}

test('repin T13 마무리 호출로 끝난 턴의 목록은 모두 끝난 것으로 다시 띄운다 — 앱이 그때 목록을 닫는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  await start($)
  await wrappedTurn($, opts, [{ tool: WRAP_TOOL, recap: '끝났습니다' }], 62)

  expect(seen.cleared).toBe(1)
  expect(seen.firstText.join('\n')).toContain(repinBrief({ tool: LIST_TOOL, items: REPIN_DONE }) ?? 'none')
})

test('repin T14 마무리 호출 뒤에도 뒤에서 도는 일이 있으면 목록은 보낸 그대로 다시 띄운다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  await start($)
  await wrappedTurn(
    $,
    opts,
    [
      { tool: 'Bash', command: 'npm run measure', description: '측정 128판', run_in_background: true },
      { tool: WRAP_TOOL, recap: '뒤에서 도는 중입니다' },
    ],
    62,
  )

  expect(seen.cleared).toBe(1)
  expect(seen.firstText.join('\n')).toContain(repinBrief({ tool: LIST_TOOL, items: REPIN_ITEMS }) ?? 'none')
})

test('repin T15 마무리 호출 뒤에 목록을 다시 보내면 그 목록은 보낸 그대로 다시 띄운다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  await start($)
  await wrappedTurn($, opts, [{ tool: WRAP_TOOL, recap: '끝났습니다' }, { tool: LIST_TOOL, items: REPIN_ITEMS }], 62)

  expect(seen.cleared).toBe(1)
  expect(seen.firstText.join('\n')).toContain(repinBrief({ tool: LIST_TOOL, items: REPIN_ITEMS }) ?? 'none')
})

test('repin T8 목록이 없으면 비운 뒤에도 글을 보내지 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted: string[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)

    return { text: e.text } as never
  })
  await start($)
  await listedTurn($, opts, null, 62)

  expect(seen.cleared).toBe(1)
  expect(submitted).toEqual([])
  expect(seen.firstText.join('\n')).not.toContain('비우기 전 할 일 목록')
})

test('repin T9 사람이 직접 비운 뒤에는 글을 보내지 않고 안내에도 목록이 없다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted: string[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)

    return { text: e.text } as never
  })
  await start($)
  await listedTurn($, opts, REPIN_ITEMS, 10)
  // the person's own /clear: the session ends as a clear and starts anew, with nothing kept by the mod
  await $.session.end({ reason: 'clear', sessionId: 'local-id', resume: { id: 'local-id' } } as never)
  const started = await $.classic.SessionStart({ source: 'clear' } as never)
  await settle()

  expect(seen.commands).toEqual([])
  expect(submitted).toEqual([])
  expect((started.additionalContext ?? []).join('\n')).not.toContain('비우기 전 할 일 목록')
})

test('repin T8 거울 세션은 비우지도 글을 보내지도 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  kit.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted: string[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)

    return { text: e.text } as never
  })
  await start($)
  const asked = await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  expect(asked.text).toContain('거울 요청을 보냈습니다')
  await listedTurn($, opts, REPIN_ITEMS, 62)

  expect(seen.commands).not.toContain('clear')
  expect(submitted).toEqual([])
})

test('repin T8 비우기가 확인되지 않으면 끝나지 않은 목록이 있어도 글을 보내지 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10, clear: 'idle' as const }
  const seen = clearEngine($, on, kit, opts)
  const submitted: string[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)

    return { text: e.text } as never
  })
  await start($)
  await listedTurn($, opts, REPIN_ITEMS, 62)

  // the clear was asked for and changed nothing
  expect(seen.commands[0]).toBe('clear')
  expect(seen.cleared).toBe(0)
  expect(submitted).toEqual([])
})

const STATES = ['done', 'doing', 'blocked', 'waiting', 'yourTurn'] as const

test('motion T4 일하는 중인 단계의 그림에만 번지는 고리가 든다', () => {
  const repeating = STATES.filter(state => nodeMotionSvg(state, 'waiting', false).includes('infinite'))
  expect(repeating).toEqual(['doing'])
  const moving = STATES.filter(state => nodeMotionSvg(state, 'waiting', false).includes('animation'))
  expect(moving).toEqual(['doing'])

  const doing = nodeMotionSvg('doing', 'waiting', false)
  expect(doing).toContain('@keyframes')
  // a device that asks for less motion gets a still ring
  expect(doing).toContain('prefers-reduced-motion')
  // the node stays as in the still picture; the line to the next step is solid (2026-11-28: it was dashed after a
  // step not finished) — grey after such a step — so it reads as one line with the piece that stretches beside
  // what hangs under a step, which can only be solid
  expect(doing).toContain(`fill="${NODE_COLOR.doing}"`)
  expect(doing).toContain('<line ')
  expect(doing).toContain(`stroke="${NODE_COLOR.waiting}" stroke-width="2.5"`)
  expect(doing).not.toContain('stroke-dasharray')
  expect(hasMotion('doing', 'waiting', false)).toBe(true)
  expect(hasMotion('doing', null, false)).toBe(true)
})

test('motion T5 방금 끝난 단계를 고른다 — 정한 시간 안에 끝난 것 중 가장 나중 것', () => {
  const at = 1_000_000
  const signal = (step: number, state: StepSignal['state'], ago: number, plan = 'p'): StepSignal => ({ plan, step, state, note: '', at: at - ago })

  expect(justDoneOf([signal(2, 'done', 3000)], 'p', at)).toBe(2)
  expect(justDoneOf([signal(2, 'done', 60_000)], 'p', at)).toBe(null)
  expect(justDoneOf([signal(1, 'doing', 1000)], 'p', at)).toBe(null)
  expect(justDoneOf([signal(2, 'done', 4000), signal(3, 'done', 1000)], 'p', at)).toBe(3)
  // another plan's step is not this plan's
  expect(justDoneOf([signal(2, 'done', 1000, 'q')], 'p', at)).toBe(null)
  // a step that went back to work after it finished has not just finished
  expect(justDoneOf([signal(2, 'done', 3000), signal(2, 'doing', 1000)], 'p', at)).toBe(null)
  // the time allowed can be set
  expect(justDoneOf([signal(2, 'done', 3000)], 'p', at, 2000)).toBe(null)
})

test('motion T6 방금 끝난 단계에만 내려가는 빛이 한 번 든다', () => {
  const just = nodeMotionSvg('done', 'doing', true)
  expect(just).toContain('animation')
  expect(just).toContain('forwards')
  expect(just).not.toContain('infinite')
  expect(just).toContain('prefers-reduced-motion')
  expect(just).toContain(`fill="${NODE_COLOR.done}"`)
  expect(hasMotion('done', 'doing', true)).toBe(true)

  // the last step has no line to run down, and a step that finished long ago is still
  expect(nodeMotionSvg('done', null, true)).not.toContain('animation')
  expect(nodeMotionSvg('done', 'doing', false)).not.toContain('animation')
  expect(hasMotion('done', null, true)).toBe(false)
  expect(hasMotion('done', 'doing', false)).toBe(false)
  // only a finished step runs the light
  expect(STATES.filter(state => state !== 'done' && state !== 'doing' && hasMotion(state, 'waiting', true))).toEqual([])
})

test('motion T7 내 차례에는 움직이지 않고, 끈 스위치도 그렇다', () => {
  expect(motionOf(true, 'working')).toBe(true)
  expect(motionOf(true, 'background')).toBe(true)
  expect(motionOf(true, 'yourTurn')).toBe(false)
  expect(motionOf(false, 'working')).toBe(false)
  expect(motionOf(false, 'yourTurn')).toBe(false)
})

test('motion T10 그림은 크기 한도 안이고, 모든 상태의 그림이 같은 너비로 그려진다', () => {
  const sources = STATES.flatMap(state => [nodeMotionSvg(state, 'waiting', false), nodeMotionSvg(state, 'waiting', true), nodeMotionSvg(state, null, true)])
  const longest = Math.max(...sources.map(source => source.length))
  expect(longest).toBeLessThan(131_072)
  // every picture of the moving flow has one width, so the names beside them line up
  const widths = new Set(sources.map(source => /<svg[^>]* width="(\d+)"/.exec(source)?.[1]))
  expect(widths.size).toBe(1)
})

// ── the moving flow, drawn in the pane ──

// The switch of the moving flow, kept in the mod's own store (true or absent: on).
const MOTION_STORE = 'scv-dashboard:motion'
const isStepIcon = (icon: { props: { alt?: unknown } }) => /^\d+단계 /.test(String(icon.props.alt ?? ''))

test('motion T7 (순수부) 움직이지 않을 때의 그림은 같은 너비의 멈춘 그림이다 — 진행 중인 단계도', () => {
  for (const state of STATES)
    for (const next of ['waiting', null] as const)
      for (const isJustDone of [true, false]) {
        const still = nodeMotionSvg(state, next, isJustDone, 44, false)
        expect(still).not.toContain('animation')
        expect(still).toContain(`width="${MOTION_WIDTH}"`)
        expect(stepPictureOf(true, false, state, next, isJustDone)).toEqual({ source: still, width: MOTION_WIDTH, isInteractive: false })
      }
  // a still step in progress keeps its ring, as the still picture of before does
  expect(nodeMotionSvg('doing', 'waiting', false, 44, false)).toContain('opacity="0.5"')
  // moving: only a picture with something to move asks for the frame that lets it move
  expect(stepPictureOf(true, true, 'doing', 'waiting', false)).toEqual({ source: nodeMotionSvg('doing', 'waiting', false), width: MOTION_WIDTH, isInteractive: true })
  expect(stepPictureOf(true, true, 'done', 'doing', true)).toEqual({ source: nodeMotionSvg('done', 'doing', true), width: MOTION_WIDTH, isInteractive: true })
  expect(stepPictureOf(true, true, 'done', 'doing', false).isInteractive).toBe(false)
  expect(stepPictureOf(true, true, 'waiting', null, false).isInteractive).toBe(false)
})

test('motion T7 (창) 내 차례에는 어느 단계 그림도 움직이지 않고, 일하는 중과 뒤에서 도는 일이 있을 때는 진행 중인 단계가 움직인다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  turnEngine(on)
  on('tool.call', () => ({ result: {} }))
  await start($)
  const icons = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: ROWS })
    const found = (await ui.findAll({ type: 'Svg' })).filter(isStepIcon)
    await ui.unmount()

    return found
  }

  await $.turn.start({ text: 'go', turnId: 't1' })
  const working = await icons()
  expect(working.map(icon => icon.props.alt)).toEqual(['1단계 완료', '2단계 진행 중', '3단계 대기'])
  expect(working.map(icon => String(icon.props.source).includes('infinite'))).toEqual([false, true, false])
  expect(working.map(icon => icon.props.isInteractive === true)).toEqual([false, true, false])
  expect(working.map(icon => icon.props.width)).toEqual([MOTION_WIDTH, MOTION_WIDTH, MOTION_WIDTH])

  await turnEnd($, 'answer', 5_000)
  const yours = await icons()
  expect(yours.map(icon => icon.props.alt)).toEqual(['1단계 완료', '2단계 사용자 차례', '3단계 대기'])
  expect(yours.filter(icon => String(icon.props.source).includes('animation'))).toEqual([])
  expect(yours.filter(icon => icon.props.isInteractive !== undefined)).toEqual([])
  // the pictures keep their width, so the names beside them do not jump when the turn changes hands
  expect(yours.map(icon => icon.props.width)).toEqual([MOTION_WIDTH, MOTION_WIDTH, MOTION_WIDTH])

  // work left running behind the conversation is not the person's turn: the step in progress moves
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'sleep 600', run_in_background: true } as never)
  await turnEnd($, 'answer', 5_000)
  const behind = await icons()
  expect(behind.map(icon => String(icon.props.source).includes('infinite'))).toEqual([false, true, false])
  expect(behind.map(icon => icon.props.isInteractive === true)).toEqual([false, true, false])
})

test('motion T6 (창) 단계가 끝난 순간에만 그 단계의 그림에 내려가는 빛이 들고, 정한 시간이 지나면 멈춘 그림이다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) }, undefined, {}, true)
  await start($)
  await signal($, 1, 'done')
  const icons = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: ROWS })
    const found = (await ui.findAll({ type: 'Svg' })).filter(isStepIcon)
    await ui.unmount()

    return found
  }

  const just = await icons()
  expect(just.map(icon => String(icon.props.source).includes('forwards'))).toEqual([true, false, false, false, false])
  expect(just.map(icon => icon.props.isInteractive === true)).toEqual([true, true, false, false, false])
  expect(String(just[1]?.props.source)).toContain('infinite')

  await clock.advance(9_000)
  const later = await icons()
  expect(later.map(icon => String(icon.props.source).includes('forwards'))).toEqual([false, false, false, false, false])
  expect(later.map(icon => icon.props.isInteractive === true)).toEqual([false, true, false, false, false])
})

test('motion T8 움직임을 끄면 지금과 같은 그림이다 — 글이 다른 그림 0개, 움직이는 틀 0개', async ($, on) => {
  // the ten cases: five states, each with and without a next step — whatever else is true of the step
  const differing = STATES.flatMap(state =>
    (['waiting', null] as const).flatMap(next =>
      [true, false].flatMap(isJustDone =>
        [true, false].filter(isMoving => {
          const picture = stepPictureOf(false, isMoving, state, next, isJustDone)

          return picture.source !== nodeIconSvg(state, next) || picture.isInteractive || picture.width !== 22
        }),
      ),
    ),
  )
  expect(differing).toEqual([])

  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', '[!] c', 'd'] }) })
  store.set(MOTION_STORE, false)
  await start($)
  await signal($, 1, 'done')
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  const icons = (await ui.findAll({ type: 'Svg' })).filter(isStepIcon)
  const states = ['done', 'doing', 'waiting', 'waiting'] as const
  expect(icons.map(icon => String(icon.props.source))).toEqual(states.map((state, i) => nodeIconSvg(state, states[i + 1] ?? null)))
  expect(icons.filter(icon => icon.props.isInteractive !== undefined)).toEqual([])
  expect(icons.map(icon => icon.props.width)).toEqual([22, 22, 22, 22])
  await ui.unmount()
})

test('motion T9 스위치는 창에서 누르고, 끈 값이 남아 다시 연 창도 멈춘 그림이다', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  // on at first: nothing is kept yet
  expect(store.get(MOTION_STORE)).toBeUndefined()
  expect((await ui.find({ type: 'Button', key: 'motion-toggle' }))?.props.label).toBe('움직임 끄기')
  expect((await ui.findAll({ type: 'Svg' })).filter(isStepIcon).some(icon => String(icon.props.source).includes('animation'))).toBe(true)

  await ui.press({ key: 'motion-toggle' })
  await settle()
  expect(store.get(MOTION_STORE)).toBe(false)
  expect((await ui.find({ type: 'Button', key: 'motion-toggle' }))?.props.label).toBe('움직임 켜기')
  expect((await ui.findAll({ type: 'Svg' })).filter(isStepIcon).filter(icon => String(icon.props.source).includes('animation'))).toEqual([])
  await ui.unmount()

  // the pane opened again as a new session reads the kept value
  await start($)
  const again = await $.ui.mount({ ...PANE, surface: ROWS })
  expect((await again.find({ type: 'Button', key: 'motion-toggle' }))?.props.label).toBe('움직임 켜기')
  const still = (await again.findAll({ type: 'Svg' })).filter(isStepIcon)
  expect(still.filter(icon => String(icon.props.source).includes('animation'))).toEqual([])
  expect(still.filter(icon => icon.props.isInteractive !== undefined)).toEqual([])

  await again.press({ key: 'motion-toggle' })
  await settle()
  expect(store.get(MOTION_STORE)).toBe(true)
  expect((await again.findAll({ type: 'Svg' })).filter(isStepIcon).some(icon => String(icon.props.source).includes('animation'))).toBe(true)
  await again.unmount()
})

test('motion T10 (창) 단계 서른 개인 창을 움직임을 켜고 그려도 느려지지 않는다 — 끈 창의 1.5배 안', async ($, on) => {
  const steps = Array.from({ length: 30 }, (_, i) => `단계 ${i + 1} — \`f${i + 1}\``)
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps }) })
  await start($)
  await signal($, 1, 'done')
  // a pane tall enough to draw the thirty steps as rows of their own (a shorter one draws them as one wheel box)
  const TALL = { ...PANE, surface: ROWS, props: { ...PANE.props, scroll: { offset: 0, bodyRows: 200 } } } as const
  const ui = await $.ui.mount(TALL)
  const median = async () => {
    const took: number[] = []
    for (let i = 0; i < 30; i += 1) {
      const from = performance.now()
      await $.ui.render(TALL as never)
      took.push(performance.now() - from)
    }

    return took.sort((a, b) => a - b)[15] ?? 0
  }
  const icons = (await ui.findAll({ type: 'Svg' })).filter(isStepIcon)
  expect(icons).toHaveLength(30)
  // one step has just finished and one is in progress
  expect(icons.filter(icon => icon.props.isInteractive === true)).toHaveLength(2)
  const longest = Math.max(...icons.map(icon => String(icon.props.source).length))
  expect(longest).toBeLessThan(131_072)

  await drawnText($, ROWS)
  const moving = await median()
  await ui.press({ key: 'motion-toggle' })
  await settle()
  await drawnText($, ROWS)
  const still = await median()
  const out = (globalThis as { console?: { log: (line: string) => void } }).console
  out?.log(`motion T10 그리는 시간(가운데 값, 서른 번): 켬 ${moving.toFixed(2)} ms · 끔 ${still.toFixed(2)} ms · ${(moving / still).toFixed(2)}배 · 가장 긴 그림 ${longest}자`)
  expect(moving).toBeLessThanOrEqual(still * 1.5 + 1)
  await ui.unmount()
})

// ── the person's turn as a card ──
import { answerOf, buildCardPrompt, cardAnswer, cardOf, judgeCard, openQuestionOf, CARD_TOOL } from './model'

const ASK3 = {
  tool: 'AskUserQuestion' as const,
  questions: [
    {
      question: '어느 쪽으로 할까요?',
      header: '방식',
      multiSelect: false,
      options: [
        { label: '작게 (추천)', description: '' },
        { label: '크게', description: '' },
        { label: '안 함', description: '' },
      ],
    },
  ],
}
const Q3 = '어느 쪽으로 할까요?'
const CARD_TITLE = '답을 기다리는 중'
type Asked = Promise<{ deny?: string; result?: { answers?: Record<string, string> } }>

// The engine's own dialog beneath the mod: it stays open until the test ends it (as when a person answers in the
// chat), and it is cut — as the engine cuts its dialog — when a hook above answered first.
const dialog = (on: On) => {
  const held: { end: ((result: unknown) => void) | null; asked: number; cut: number } = { end: null, asked: 0, cut: 0 }
  on('tool.call', ((_: unknown, e: { tool: string }, next: { signal?: AbortSignal } | undefined) => {
    if (e.tool !== 'AskUserQuestion') return { result: {} }
    held.asked += 1

    return new Promise(resolve => {
      held.end = resolve as (result: unknown) => void
      next?.signal?.addEventListener('abort', () => {
        held.cut += 1
        resolve({ deny: 'cut' })
      })
    })
  }) as never)

  return held
}
const cardButtons = async (ui: { findAll: (q: { type: 'Button' }) => Promise<{ key?: string; props: Record<string, unknown> }[]> }) =>
  (await ui.findAll({ type: 'Button' })).filter(button => String(button.key ?? '').startsWith('card-answer-'))
const SURFACE = { hasInput: true, isMirror: false }

test('card T18 카드 도구의 안내는 계획이 진행 중일 때만 실린다 — 더해진 글의 크기를 남긴다', async ($, on) => {
  const active = parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  const archived = { ...parsePlan({ slug: 'z', ...plan({ title: 'z', status: 'done', steps: FIVE }), isArchived: true }) }
  expect(buildCardPrompt([archived])).toBeNull()
  expect(buildCardPrompt([])).toBeNull()
  const guide = buildCardPrompt([active]) ?? ''
  expect(guide).toContain(CARD_TOOL)
  const bytes = new TextEncoder().encode(guide).length
  const out = (globalThis as { console?: { log: (line: string) => void } }).console
  out?.log(`card T18 더해진 글 ${bytes}바이트`)
  expect(bytes).toBeLessThan(1200)

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'base', scope: 'shared' as const }] }))
  on('tool.check', () => ({ decision: 'ask' as const }))
  await start($)
  const composed = await $.prompt.compose(COMPOSE)
  const added = composed.sections.find(section => section.id === 'scv-dashboard:turn-card')
  expect(added?.scope).toBe('session')
  expect(added?.text).toBe(guide)
  // the tool answers with no permission window, as the step tool does
  expect((await $.tool.check({ tool: CARD_TOOL, input: { goal: 'g' } } as never)).decision).toBe('allow')
  expect(cardAnswer({ extra: { lines: [], files: [], at: 0 }, refused: [] })).toContain('받은 것이 없습니다')
})

test('card T18b 계획이 없는 프로젝트의 안내에는 카드 도구의 이름이 없다', async ($, on) => {
  engine(on, {}, { at: 1_000_000 }, { z: plan({ title: 'z', status: 'done', steps: FIVE }) })
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'base', scope: 'shared' as const }] }))
  await start($)
  const composed = await $.prompt.compose(COMPOSE)
  expect(composed.sections.filter(section => section.text.includes(CARD_TOOL))).toHaveLength(0)
})

test('card T19 거울 세션의 창에는 카드가 보이되 단추와 입력 칸이 없다', async ($, on) => {
  const open = openQuestionOf(ASK3 as never, 5)
  expect(cardOf(open, null, { hasInput: true, isMirror: true })).toEqual({ questions: [Q3], options: [], canPress: false, canType: false, lines: [], files: [] })

  await startPresser($, on, {
    question: open,
    cardExtra: { lines: [{ label: '목표', text: '단계 흐름에 움직임을 넣는다' }], files: [{ path: 'shot.png', size: 12, kind: 'image' }], at: 5 },
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^이렇게 이해했음/)).toBe('이렇게 이해했음 — 맞나요?')
  expect(await text(ui, /^어느 쪽으로/)).toBe(Q3)
  expect(await text(ui, /^단계 흐름에 움직임/)).toBe('단계 흐름에 움직임을 넣는다')
  expect(await text(ui, /shot\.png/)).toBe('증거: shot.png')
  expect(await cardButtons(ui)).toHaveLength(0)
  expect(await hasInput(ui, 'card-text')).toBe(false)
  expect(await has(ui, 'card-send')).toBe(false)
  await ui.unmount()

  // the question closed on the working session: the card goes here too
  await hostSends($, HOST_STATE())
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(after, /^내 차례/)).toBeUndefined()
  await after.unmount()
})

// While a question is open its call is still running, and a mounted drawing waits for running calls: these tests
// read the pane through the engine's own render and press through the engine, as a surface does.
type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
const flatNodes = (node: unknown): Drawn[] => {
  if (Array.isArray(node)) return node.flatMap(flatNodes)
  if (!node || typeof node !== 'object') return []
  const one = node as Drawn

  return [one, ...flatNodes(one.children ?? [])]
}
const drawnNodes = async ($: Engine, surface: string = 'desktop') => flatNodes(JSON.parse(await drawnText($, surface)))
const textsOf = (nodes: readonly Drawn[]) => nodes.filter(node => node.type === 'Text').map(node => (node.children ?? []).filter(child => typeof child === 'string').join(''))
const keyed = (nodes: readonly Drawn[], type: string, prefix: string) => nodes.filter(node => node.type === type && String(node.props?.key ?? '').startsWith(prefix))
const pressHere = ($: Engine, key: string) => $.ui.press({ plugin: 'scv-dashboard', key } as never)

test('card T11 열린 질문이 창 맨 위의 카드로 뜬다 — 내 차례 표시 · 질문 글 · 보기 단추 셋 · 직접 쓰는 칸', async ($, on) => {
  const open = openQuestionOf(ASK3 as never, 5)
  expect(open).toEqual({ questions: [{ question: Q3, options: ['작게 (추천)', '크게', '안 함'], isMulti: false }], at: 5 })
  expect(cardOf(open, null, SURFACE)).toEqual({ questions: [Q3], options: ['작게 (추천)', '크게', '안 함'], canPress: true, canType: true, lines: [], files: [] })
  expect(cardOf(null, null, SURFACE)).toBeNull()
  expect(openQuestionOf({ questions: [] }, 5)).toBeNull()

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  const held = dialog(on)
  await start($)
  const asked = $.tool.call(ASK3) as Asked
  await settle()
  const nodes = await drawnNodes($)
  expect(textsOf(nodes)).toContain(CARD_TITLE)
  expect(textsOf(nodes)).toContain(Q3)
  expect(keyed(nodes, 'Button', 'card-answer-').map(button => button.props?.label)).toEqual(['작게 (추천)', '크게', '안 함'])
  expect(keyed(nodes, 'Input', 'card-text')).toHaveLength(1)
  // the card is the first bordered box of the pane, in the colour of the person's turn
  const firstBox = nodes.find(node => node.props?.borderStyle !== undefined)
  expect(firstBox?.props?.key).toBe('turn-card')
  expect(firstBox?.props?.borderColor).toBe(NODE_COLOR.yourTurn)
  held.end?.({ result: { answers: {} } })
  await asked
})

test('card T12 카드의 단추를 누르면 그 질문의 답이 된다 — 보기 글 그대로, 카드는 사라진다', async ($, on) => {
  const card = cardOf(openQuestionOf(ASK3 as never, 5), null, SURFACE)
  expect(answerOf(card, 1, null)).toBe('크게')
  expect(answerOf(card, 7, null)).toBeNull()
  expect(answerOf(null, 0, null)).toBeNull()

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  const held = dialog(on)
  await start($)
  const asked = $.tool.call(ASK3) as Asked
  await settle()
  expect(keyed(await drawnNodes($), 'Button', 'card-answer-')).toHaveLength(3)
  await pressHere($, 'card-answer-1')
  const got = await asked
  expect(got.deny).toBeUndefined()
  expect(got.result?.answers?.[Q3]).toBe('크게')
  // the engine's own dialog was cut when the pane answered: what it says afterwards does not count
  expect(held.cut).toBe(1)
  held.end?.({ result: { answers: { [Q3]: '대화창의 답' } } })
  await settle()
  const after = await drawnNodes($)
  expect(textsOf(after)).not.toContain(CARD_TITLE)
  expect(keyed(after, 'Button', 'card-answer-')).toHaveLength(0)
  expect(held.asked).toBe(1)
})

test('card T13 대화창에서 답해도 카드가 사라지고, 창은 답을 따로 보내지 않는다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  const held = dialog(on)
  await start($)
  const asked = $.tool.call(ASK3) as Asked
  await settle()
  expect(textsOf(await drawnNodes($))).toContain(CARD_TITLE)
  held.end?.({ result: { answers: { [Q3]: '안 함' } } })
  const got = await asked
  expect(got.result?.answers?.[Q3]).toBe('안 함')
  expect(held.asked).toBe(1)
  expect(held.cut).toBe(0)
  await settle()
  const after = await drawnNodes($)
  expect(textsOf(after)).not.toContain(CARD_TITLE)
  expect(keyed(after, 'Button', 'card-answer-')).toHaveLength(0)
})

test('card T14 직접 쓴 글이 답이 된다 — 빈 글은 답이 되지 않는다', async ($, on) => {
  const card = cardOf(openQuestionOf(ASK3 as never, 5), null, SURFACE)
  expect(answerOf(card, null, '  둘 다 조금씩  ')).toBe('둘 다 조금씩')
  // an empty text is no answer: nothing is sent, and the pane says so under the field
  expect(answerOf(card, null, '   ')).toBeNull()
  expect(answerOf(card, null, '')).toBeNull()
  expect(answerOf(card, null, null)).toBeNull()

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  const held = dialog(on)
  await start($)
  const asked = $.tool.call(ASK3) as Asked
  await settle()
  const nodes = await drawnNodes($)
  expect(keyed(nodes, 'Input', 'card-text')).toHaveLength(1)
  // one way to send: the field's own send button — no second button beside it
  expect(keyed(nodes, 'Input', 'card-text')[0]?.props?.submitLabel).toBe('보내기')
  expect(keyed(nodes, 'Button', 'card-send')).toHaveLength(0)
  await $.ui.input({ plugin: 'scv-dashboard', key: 'card-text', text: '둘 다 조금씩' } as never)
  const got = await asked
  expect(got.result?.answers?.[Q3]).toBe('둘 다 조금씩')
  expect(held.cut).toBe(1)
  await settle()
  expect(textsOf(await drawnNodes($))).not.toContain(CARD_TITLE)
  // Not seen in this kit: the line under the field after an empty send. Here a press or an input of the pane that
  // does not answer ends the open call (as it does with the pane's other buttons), so the question is gone before
  // the line could be read; whether the app does the same is checked by hand in the real pane.
})

test('card T15 단추로 답할 수 없는 질문은 내용만 보인다 — 질문 둘 · 여러 개 고르기 · 입력 칸이 없는 화면', async ($, on) => {
  const one = ASK3.questions[0]!
  const two = openQuestionOf({ questions: [one, { ...one, question: '둘째 질문도 있나요?' }] }, 5)
  const many = openQuestionOf({ questions: [{ ...one, multiSelect: true }] }, 5)
  expect(cardOf(two, null, SURFACE)).toEqual({ questions: [Q3, '둘째 질문도 있나요?'], options: [], canPress: false, canType: false, lines: [], files: [] })
  expect(cardOf(many, null, SURFACE)?.canPress).toBe(false)
  expect(cardOf(many, null, SURFACE)?.options).toEqual([])
  // a surface with no input field: the buttons stay, the field does not
  const noField = cardOf(openQuestionOf(ASK3 as never, 5), null, { hasInput: false, isMirror: false })
  expect(noField?.canPress).toBe(true)
  expect(noField?.canType).toBe(false)
  expect(answerOf(noField, null, '글')).toBeNull()
  expect(answerOf(cardOf(two, null, SURFACE), 0, null)).toBeNull()

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  const held = dialog(on)
  await start($)
  const asked = $.tool.call({ tool: 'AskUserQuestion', questions: [one, { ...one, question: '둘째 질문도 있나요?' }] } as never)
  await settle()
  const nodes = await drawnNodes($)
  expect(textsOf(nodes)).toContain(CARD_TITLE)
  expect(textsOf(nodes)).toContain('둘째 질문도 있나요?')
  expect(textsOf(nodes)).toContain('대화창에서 답하세요')
  expect(keyed(nodes, 'Button', 'card-answer-')).toHaveLength(0)
  expect(keyed(nodes, 'Input', 'card-text')).toHaveLength(0)
  held.end?.({ result: { answers: {} } })
  await asked
})

test('card T16 요구를 확인받는 카드에 이해한 것 세 줄이 보인다 — 보낸 질문에만', async ($, on) => {
  const sent = judgeCard({ goal: ' 단계 흐름에 움직임을 넣는다 ', notDoing: '터미널 화면', check: '시험 305개 통과', paths: [] }, [], 9)
  expect(sent.refused).toEqual([])
  expect(sent.extra.lines).toEqual([
    { label: '목표', text: '단계 흐름에 움직임을 넣는다' },
    { label: '안 하는 것', text: '터미널 화면' },
    { label: '확인 방법', text: '시험 305개 통과' },
  ])
  // a line that was not sent is not shown
  expect(judgeCard({ goal: '목표만', paths: [] }, [], 9).extra.lines).toEqual([{ label: '목표', text: '목표만' }])
  expect(cardOf(openQuestionOf(ASK3 as never, 5), sent.extra, SURFACE)?.lines).toEqual(sent.extra.lines)

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  const held = dialog(on)
  await start($)
  const answered = (await $.tool.call({ tool: CARD_TOOL, goal: '단계 흐름에 움직임을 넣는다', not_doing: '터미널 화면', check: '시험 305개 통과' } as never)) as { deny?: string; result?: unknown }
  expect(answered.deny).toBeUndefined()
  expect(String(answered.result)).toContain('세 줄 3개')
  const asked = $.tool.call(ASK3) as Asked
  await settle()
  const labels = ['목표', '안 하는 것', '확인 방법']
  const texts = textsOf(await drawnNodes($))
  expect(texts.filter(one => labels.includes(one))).toEqual(labels)
  expect(texts).toContain('단계 흐름에 움직임을 넣는다')
  expect(texts).toContain('터미널 화면')
  expect(texts).toContain('시험 305개 통과')
  held.end?.({ result: { answers: { [Q3]: '크게' } } })
  await asked

  // the next question carries nothing of the one before
  const again = $.tool.call(ASK3) as Asked
  await settle()
  const next = textsOf(await drawnNodes($))
  expect(next).toContain(CARD_TITLE)
  expect(next).not.toContain('단계 흐름에 움직임을 넣는다')
  expect(next.filter(one => labels.includes(one))).toEqual([])
  held.end?.({ result: { answers: {} } })
  await again
})

test('card T17 결과를 확인받는 카드에 증거가 보인다 — 그림은 그려지고, 영상은 여는 단추, 소스 파일은 받지 않는다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  evidenceFiles(on, { '/work/shot.png': { base64: 'iVBORw0KGgo=', mtimeMs: 1 }, '/work/run.mp4': { base64: 'AA', mtimeMs: 1 }, '/work/src/a.ts': { text: 'export {}', mtimeMs: 1 } })
  const held = dialog(on)
  await start($)
  const answered = (await $.tool.call({ tool: CARD_TOOL, evidence: ['shot.png', 'run.mp4', 'src/a.ts', 'gone.png'] } as never)) as { deny?: string; result?: unknown }
  expect(answered.deny).toBeUndefined()
  const said = String(answered.result)
  expect(said).toContain('증거 2개')
  expect(said).toContain('src/a.ts')
  expect(said).toContain('gone.png')
  expect(said).not.toContain('shot.png')
  const asked = $.tool.call(ASK3) as Asked
  await settle()
  const nodes = await drawnNodes($)
  const pictures = nodes.filter(node => node.type === 'Svg' && String(node.props?.alt ?? '').startsWith('증거 그림 '))
  expect(pictures.map(one => one.props?.alt)).toEqual(['증거 그림 shot.png'])
  expect(String(pictures[0]?.props?.source ?? '')).toContain('data:image/png;base64,iVBORw0KGgo=')
  expect(textsOf(nodes)).toContain('증거: shot.png')
  expect(textsOf(nodes)).toContain('증거: run.mp4')
  expect(keyed(nodes, 'Button', 'card-big-').map(one => one.props?.key)).toEqual(['card-big-0'])
  expect(keyed(nodes, 'Button', 'card-open-').map(one => one.props?.key)).toEqual(['card-open-1'])
  held.end?.({ result: { answers: {} } })
  await asked
})

// ── two jobs at once, and the order of the pane's parts ──
import { cardTitle, choiceRecordOf, dotSvg, iconSvg, isRedoOpen, joinViewOf, lanesOf, nowCardOf, nowWords, paneOrder, tagSvg, textWidth, withoutAsked } from './model'

// A plan file with more lines in its head (the keys a split or a join writes).
const withHead = (file: { planText: string; testsText: string }, extra: Record<string, string>) => ({
  ...file,
  planText: file.planText.replace(
    /\n---\n/,
    `\n${Object.entries(extra)
      .map(([key, value]) => `${key}: ${value}`)
      .join('\n')}\n---\n`,
  ),
})
const BOSS_SPLIT = () =>
  withHead(plan({ title: '보스 체력', status: 'in_progress', steps: ['[x] 측정 도구', '[x] 기본 값', '[~] 1번 보스', '2번 보스', '3번 보스'] }), {
    split_with: 'b',
    split_on: '2026-11-09 11:09',
    split_at: '3',
    split_dir: '/w/repo.split-a',
    split_branch: 'scv-split/a',
    split_base: 'abc',
  })
const HIT_SPLIT = () => withHead(plan({ title: '피해 고치기', status: 'in_progress', steps: ['[x] 피해 두 배로', '[~] 앱에서 확인'] }), { split_with: 'a', split_on: '2026-11-09 11:09' })
const stagesOf = (one: Plan) => deriveStages(one).stages
const svgs = (nodes: readonly Drawn[], alt: string) => nodes.filter(node => node.type === 'Svg' && node.props?.alt === alt)

test('lanes T28 동시에 도는 동안 두 일이 가른 단계 밑에 나란히 보인다', async ($, on) => {
  const plans = parsePlans([
    { slug: 'a', ...BOSS_SPLIT() },
    { slug: 'b', ...HIT_SPLIT() },
  ])
  const lanes = lanesOf(plans, 'a', stagesOf)
  expect(lanes?.under).toBe(3)
  expect(lanes?.when).toBe('11:09')
  expect(lanes?.lanes.map(lane => [lane.label, lane.tone, lane.title, lane.from, lane.stages.length])).toEqual([
    ['분기', 'away', '보스 체력', 3, 3],
    ['원본', 'here', '피해 고치기', 1, 2],
  ])
  expect(lanes?.lanes[0]?.stages.map(stage => stage.state)).toEqual(['doing', 'waiting', 'waiting'])
  expect(lanes?.lanes[1]?.stages.map(stage => stage.state)).toEqual(['done', 'doing'])
  // seen from the other plan, the same two columns hang above its first step
  expect(lanesOf(plans, 'b', stagesOf)?.under).toBe(0)
  expect(lanesOf(plans, 'b', stagesOf)?.lanes.map(lane => lane.slug)).toEqual(['a', 'b'])
  // a plan whose partner is gone, and a plan that is not split, have none
  expect(lanesOf(parsePlans([{ slug: 'a', ...BOSS_SPLIT() }]), 'a', stagesOf)).toBeNull()
  expect(lanesOf(parsePlans([{ slug: 'c', ...plan({ title: 'c', status: 'in_progress', steps: ['a'] }) }]), 'c', stagesOf)).toBeNull()
  // while two jobs run, what is being done now is a card of its own: both jobs with their tags, and where to go back
  expect(nowCardOf(plans.find(one => one.slug === 'a') as Plan, plans, lanes, null)).toEqual({
    now: '두 일을 동시에',
    jobs: [
      { label: '분기', tone: 'away', title: '보스 체력' },
      { label: '원본', tone: 'here', title: '피해 고치기' },
    ],
    back: '없음',
  })

  engine(on, { a: BOSS_SPLIT(), b: HIT_SPLIT() })
  await start($)
  await drawnText($, ROWS)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  const nodes = await drawnNodes($, ROWS)
  const texts = textsOf(nodes)
  expect(texts).toContain('갈라짐 11:09 · 확인 결과 저장함')
  expect(texts).toContain('둘 다 끝나면 합치고 비교함')
  // each of the two notes has its small sign beside it: the split, the join to come
  expect(svgs(nodes, '갈라짐')).toHaveLength(1)
  expect(svgs(nodes, '합침')).toHaveLength(1)
  // the step the two were split at says both run
  expect(texts).toContain('두 일이 동시에 도는 중')
  expect(texts).not.toContain('진행 중  ◀ 지금 여기')
  // the card over the flow: now · both jobs with their tags · where to go back
  const nowCard = keyed(nodes, 'Box', 'now-card')[0]
  expect(textsOf(flatNodes(nowCard))).toEqual(['지금', '두 일을 동시에', '보스 체력', '피해 고치기', '돌아갈 곳', '없음'])
  expect(flatNodes(nowCard).filter(node => node.type === 'Svg').map(node => node.props?.alt)).toEqual(['분기', '원본'])
  // a tag is a picture of its label on its tone's ground: purple for the separate folder (분기), blue for the original (원본)
  expect(String(svgs(nodes, '분기')[0]?.props?.source)).toContain('#3c3489')
  expect(String(svgs(nodes, '원본')[0]?.props?.source)).toContain('#0c447c')
  expect(svgs(nodes, '분기')).toHaveLength(2)
  expect(svgs(nodes, '원본')).toHaveLength(2)
  // the names of before (2026-11-28: the person found them awkward) are drawn nowhere
  expect(JSON.stringify(nodes)).not.toContain('따로 만든 폴더')
  expect(JSON.stringify(nodes)).not.toContain('원래 폴더')
  // two columns side by side, each with its label, its job's name, and its steps with their states
  const row = nodes.find(node => node.props?.key === 'lanes-row')
  expect(row?.props?.flexDirection).toBe('row')
  const columns = keyed(nodes, 'Box', 'lane-')
  expect(columns.map(column => column.props?.key)).toEqual(['lane-a', 'lane-b'])
  // a column: its tag, its job's name, then a row per step — a dot of the step's state, its name, its state in colour
  expect(columns.map(column => textsOf(flatNodes(column)))).toEqual([
    ['보스 체력', ' · 진행 중', ' · 대기', ' · 대기'],
    ['피해 고치기', ' · 완료', ' · 진행 중'],
  ])
  // a step's name is a button (2026-11-28: it was plain text): pressing it opens that step's detail under the flow
  expect(columns.map(column => keyed(flatNodes(column), 'Button', 'lane-step-').map(button => [button.props?.key, button.props?.label]))).toEqual([
    [
      ['lane-step-a-3', '1번 보스'],
      ['lane-step-a-4', '2번 보스'],
      ['lane-step-a-5', '3번 보스'],
    ],
    [
      ['lane-step-b-1', '피해 두 배로'],
      ['lane-step-b-2', '앱에서 확인'],
    ],
  ])
  expect(columns.map(column => flatNodes(column).filter(node => node.type === 'Svg').map(node => node.props?.alt))).toEqual([
    ['분기', '진행 중', '대기', '대기'],
    ['원본', '완료', '진행 중'],
  ])
  const stateText = (label: string) => nodes.find(node => node.type === 'Text' && (node.children ?? []).join('') === label)?.props?.color
  expect(stateText(' · 완료')).toBe('#3fb950')
  expect(stateText(' · 진행 중')).toBe('#e3b341')
  // the columns hang under the step the plan was split at: after its row, before the next step's
  const order = keyed(nodes, 'Button', 'step-').map(button => String(button.props?.key))
  expect(order).toEqual(['step-1', 'step-2', 'step-3', 'step-4', 'step-5'])
  const drawn = await drawnText($, ROWS)
  expect(drawn.indexOf('"key":"step-3"')).toBeLessThan(drawn.indexOf('"key":"lanes"'))
  expect(drawn.indexOf('"key":"lanes"')).toBeLessThan(drawn.indexOf('"key":"step-4"'))
  // while two jobs run, the card that says what is being done comes above the flow, and no line repeats it below
  expect(drawn.indexOf('"key":"now-card"')).toBeGreaterThan(0)
  expect(drawn.indexOf('"key":"now-card"')).toBeLessThan(drawn.indexOf('"key":"step-1"'))
  expect(texts.filter(one => one.startsWith('지금: '))).toEqual([])
})

test('lanes T29 합친 뒤 달라진 결과와 다시 할 일이 흐름에 보이고, 나란한 두 칸은 더 보이지 않는다', async ($, on) => {
  const joined = () =>
    withHead(plan({ title: '보스 체력', status: 'in_progress', steps: ['[x] 측정 도구', '[x] 기본 값', '[x] 1번 보스', '결과 확인', '[~] 다시 하기: 달라진 결과 맞추기 — 보스 10 → 5'] }), {
      joined_with: 'b',
      joined_on: '2026-11-09 15:02',
      joined_changed: '보스 10 → 5',
      joined_at: '3',
      joined_redo: '5',
    })
  const other = () => withHead(plan({ title: '피해 고치기', status: 'in_progress', steps: ['[x] 피해 두 배로', '[x] 앱에서 확인'] }), { joined_with: 'a', joined_on: '2026-11-09 15:02', joined_changed: '보스 10 → 5' })
  const plans = parsePlans([
    { slug: 'a', ...joined() },
    { slug: 'b', ...other() },
  ])
  const a = plans.find(one => one.slug === 'a') as Plan
  const redo = { step: 5, name: '달라진 결과 맞추기', state: 'doing' }
  // work stands at the step the join added, not at the first open step: that one waits
  expect(stagesOf(a).map(stage => stage.state)).toEqual(['done', 'done', 'done', 'waiting', 'doing'])
  expect(joinViewOf(a, plans, stagesOf(a), '14:40')).toEqual({ under: 3, partner: '피해 고치기', partnerEnd: '14:40', when: '15:02', changed: ['보스 10 → 5'], redo })
  expect(isRedoOpen(joinViewOf(a, plans, stagesOf(a)))).toBe(true)
  expect(lanesOf(plans, 'a', stagesOf)).toBeNull()
  // a record that names no redo step still finds it by the step's name; a plan read from its file names it itself
  expect(joinViewOf({ ...a, joinedRedo: '' }, plans, stagesOf(a))?.redo).toEqual(redo)
  expect(parsePlans([{ slug: 'a', ...withHead(plan({ title: 't', status: 'in_progress', steps: ['[x] a', 'b', '다시 하기: 달라진 결과 맞추기 — x 1 → 2'] }), { joined_with: 'b', joined_at: '1' }) }])[0]?.joinedRedo).toBe('3')
  // nothing changed: no result is listed and there is no redo; a plan that was never joined has no record
  expect(joinViewOf({ ...a, joinedChanged: '', joinedRedo: '' }, plans, stagesOf(a).slice(0, 4))).toEqual({ under: 3, partner: '피해 고치기', partnerEnd: '', when: '15:02', changed: [], redo: null })
  expect(joinViewOf({ ...a, joinedWith: '' }, plans)).toBeNull()
  expect(joinViewOf({ ...a, joinedChanged: '보스 10 → 5 · 확인 명령 통과 → 실패' }, plans)?.changed).toEqual(['보스 10 → 5', '확인 명령 통과 → 실패'])
  // while the redo is open, what is being done now is the redo, as a card over the flow
  expect(nowCardOf(a, plans, null, joinViewOf(a, plans, stagesOf(a)))).toEqual({ now: '달라진 결과 맞추기', jobs: [], back: '없음' })
  expect(nowCardOf({ ...a, returnTo: 'b' }, plans, null, joinViewOf(a, plans, stagesOf(a)))?.back).toBe('피해 고치기')
  expect(nowCardOf(a, plans, null, joinViewOf(a, plans, [...stagesOf(a).slice(0, 4), { name: '다시 하기: 달라진 결과 맞추기', state: 'done', refs: [] }]))).toBeNull()

  engine(on, { a: joined(), b: other() })
  await start($)
  await drawnText($, ROWS)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  const nodes = await drawnNodes($, ROWS)
  const texts = textsOf(nodes)
  // the record under the step the two were split at: the job done alongside with its tag, the join with its sign,
  // the results that changed, and the redo with its arrow and its own state
  const join = keyed(nodes, 'Box', 'join')[0]
  expect(textsOf(flatNodes(join))).toEqual(['피해 고치기', '끝', '합침 15:02 · 비교함', '같은 줄 충돌 없음', '달라진 결과 1개: 보스 10 → 5', '진행 중'])
  expect(flatNodes(join).filter(node => node.type === 'Svg').map(node => node.props?.alt)).toEqual(['함께 한 일', '합침', '다시 하기'])
  expect(String(svgs(nodes, '함께 한 일')[0]?.props?.source)).toContain('#0c447c')
  expect(keyed(nodes, 'Box', 'lane-')).toHaveLength(0)
  expect(texts).not.toContain('둘 다 끝나면 합치고 비교함')
  // the redo is drawn inside that record, not as a row of the flow: the flow keeps its four steps
  expect(keyed(nodes, 'Button', 'step-').map(button => String(button.props?.key))).toEqual(['step-1', 'step-2', 'step-3', 'step-5', 'step-4'])
  expect(JSON.stringify(keyed(nodes, 'Button', 'step-5')[0])).toContain('달라진 결과 맞추기')
  expect(JSON.stringify(keyed(nodes, 'Button', 'step-5')[0])).not.toContain('5. 다시 하기')
  // the step the record hangs under reads as being checked again; the step after it waits
  expect(texts).toContain('다시 확인 중')
  expect(texts).not.toContain('진행 중  ◀ 지금 여기')
  expect(textsOf(flatNodes(keyed(nodes, 'Box', 'now-card')[0]))).toEqual(['지금', '달라진 결과 맞추기', '돌아갈 곳', '없음'])
  const drawn = await drawnText($, ROWS)
  expect(drawn.indexOf('"key":"now-card"')).toBeLessThan(drawn.indexOf('"key":"step-1"'))
  expect(drawn.indexOf('"key":"step-3"')).toBeLessThan(drawn.indexOf('"key":"join"'))
  expect(drawn.indexOf('"key":"join"')).toBeLessThan(drawn.indexOf('"key":"step-4"'))
})

test('lanes T30 가른 일이 없으면 단계 흐름에 두 칸도 합친 기록도 없다', async ($, on) => {
  const plain = parsePlans([{ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) }])
  expect(lanesOf(plain, 'a', stagesOf)).toBeNull()
  expect(joinViewOf(plain[0] as Plan, plain)).toBeNull()

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  await start($)
  const nodes = await drawnNodes($)
  expect(keyed(nodes, 'Box', 'lane')).toHaveLength(0)
  expect(keyed(nodes, 'Box', 'join')).toHaveLength(0)
  expect(textsOf(nodes).filter(one => /^(갈라짐|합침|함께 한 일|달라진 결과)/.test(one))).toEqual([])
  expect(keyed(nodes, 'Box', 'now-card')).toHaveLength(0)
  expect(nowCardOf(plain[0] as Plan, plain, null, null)).toBeNull()
})

test('order T31 내 차례 카드가 맨 위에, 지금 하는 일 한 줄이 단계 흐름 아래에 온다', async ($, on) => {
  expect(paneOrder(['limits', 'askMode', 'gears', 'steps', 'more'], true, false)).toEqual(['card', 'limits', 'askMode', 'gears', 'steps', 'now', 'more'])
  expect(paneOrder(['limits', 'steps', 'more'], false, false)).toEqual(['limits', 'steps', 'now', 'more'])
  expect(paneOrder(['limits', 'steps', 'more'], false, true)).toEqual(['limits', 'now', 'steps', 'more'])
  // no plan: no step flow, so no line about what is being done
  expect(paneOrder(['limits'], true, false)).toEqual(['card', 'limits'])
  expect(nowWords('yourTurn', { text: 'x' })).toBe('지금: 기다리는 중 — 아무것도 움직이지 않음')
  expect(nowWords('working', { text: 'npm test' })).toBe('지금: npm test')
  expect(nowWords('background', { text: '뒤에서 도는 일을 기다리는 중 — 측정' })).toBe('지금: 뒤에서 도는 일을 기다리는 중 — 측정')

  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  withProject(kit, {})
  on('session.usage', () => ({ value: { rateLimits: LIMITS, context: { percent: 40 } } }) as never)
  turnEngine(on)
  const held = dialog(on)
  await start($)

  // (가) a question is open: its card comes before the usage · ask-mode · gear cards
  await $.turn.start({ text: 'go', turnId: 't1' })
  const asked = $.tool.call(ASK3) as Asked
  await settle()
  const open = await drawnText($)
  const firstBox = flatNodes(JSON.parse(open)).find(node => node.props?.borderStyle !== undefined)
  expect(firstBox?.props?.key).toBe('turn-card')
  for (const later of ['컨텍스트', '결정마다 물어보기']) {
    expect(open.indexOf(later)).toBeGreaterThan(0)
    expect(open.indexOf('답을 기다리는 중')).toBeLessThan(open.indexOf(later))
  }
  // (나) at work: the line says what is being done, under the step flow
  const working = textsOf(flatNodes(JSON.parse(open))).filter(one => one.startsWith('지금: '))
  expect(working).toHaveLength(1)
  expect(open.indexOf('"key":"step-3"')).toBeLessThan(open.indexOf('지금: '))
  held.end?.({ result: { answers: {} } })
  await asked

  // (다) the person's turn: nothing moves, and the line says so
  await turnEnd($, 'answer', 5_000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^지금: /)).toBe('지금: 기다리는 중 — 아무것도 움직이지 않음')
  await ui.unmount()
})

test('lanes T34 이름표는 글만큼 넓은 둥근 그림이고, 표지와 점은 한 색의 작은 그림이다', async () => {
  // a wide letter takes one em, a space a third, any other letter a little over half
  expect(textWidth('함께 한 일', 11)).toBe(52)
  expect(textWidth('분기', 11)).toBe(22)
  expect(textWidth('Separate folder', 11)).toBe(93)
  expect(textWidth('', 11)).toBe(0)
  const away = tagSvg('분기', 'away')
  expect([away.width, away.height]).toEqual([38, 18])
  expect(away.source).toContain('<rect width="38" height="18" rx="8" fill="#3c3489"/>')
  expect(away.source).toContain('fill="#cecbf6">분기</text>')
  const here = tagSvg('원본', 'here')
  expect(here.width).toBe(38)
  expect(here.source).toContain('fill="#0c447c"')
  expect(here.source).toContain('fill="#b5d4f4">원본</text>')
  // a longer label gets a wider tag
  expect(tagSvg('함께 한 일', 'here').width).toBe(68)
  // what a label carries is drawn as text, never as markup
  expect(tagSvg('a<b&c', 'here').source).toContain('>a&lt;b&amp;c</text>')
  // a sign: one colour, lines only
  for (const name of ['branch', 'merge', 'arrow'] as const) {
    const sign = iconSvg(name, '#8b949e')
    expect(sign.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"')).toBe(true)
    expect(sign).toContain('stroke="#8b949e"')
    expect(sign).toContain('fill="none"')
  }
  expect(iconSvg('branch', '#000')).not.toBe(iconSvg('merge', '#000'))
  expect(iconSvg('arrow', '#000', 12)).toContain('width="12" height="12"')
  // a dot: a ring for a step that waits, a filled dot of the state's colour for any other
  expect(dotSvg('waiting')).toContain('fill="none" stroke="#6e7681"')
  expect(dotSvg('done')).toContain('<circle cx="4" cy="4" r="4" fill="#3fb950"/>')
  expect(dotSvg('doing')).toContain('fill="#e3b341"')
  expect(dotSvg('blocked')).toContain('fill="#f85149"')
})

test('card T35 카드의 머리는 내 차례 이름표와 질문의 종류이고, 카드로 뜬 질문은 막힌 작업 칸에 다시 적히지 않는다', async ($, on) => {
  expect(cardTitle({ lines: [{ label: '목표', text: 'x' }], files: [] })).toBe('이렇게 이해했음 — 맞나요?')
  expect(cardTitle({ lines: [], files: [{ path: 'a.png', size: 1, kind: 'image' }] })).toBe('확인할 것 — 결과가 맞나요?')
  expect(cardTitle({ lines: [], files: [] })).toBe('답을 기다리는 중')
  const blocks = [
    { kind: 'permit', title: '허락 기다림 — AskUserQuestion: 어느 쪽', detail: 'd' },
    { kind: 'waiting', title: '답을 기다리는 중', detail: '어느 쪽' },
    { kind: 'permit', title: '허락 기다림 — Bash: rm x', detail: 'd' },
    { kind: 'test', title: '시험 실패', detail: 'T1' },
  ] as const
  expect(withoutAsked(blocks, true).map(block => block.title)).toEqual(['허락 기다림 — Bash: rm x', '시험 실패'])
  expect(withoutAsked(blocks, false)).toHaveLength(4)

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  const held = dialog(on)
  await start($)
  const asked = $.tool.call(ASK3) as Asked
  await settle()
  const nodes = await drawnNodes($)
  const card = keyed(nodes, 'Box', 'turn-card')[0]
  // the head: the tag of the person's turn, then what kind of question it is
  expect(flatNodes(card).filter(node => node.type === 'Svg').map(node => node.props?.alt)).toEqual(['내 차례'])
  expect(String(flatNodes(card).find(node => node.type === 'Svg')?.props?.source)).toContain('#3c3489')
  expect(textsOf(flatNodes(card))[0]).toBe('답을 기다리는 중')
  // the same question is not listed again as blocked work: the card alone says an answer is awaited
  expect(textsOf(nodes).filter(one => one === '답을 기다리는 중')).toHaveLength(1)
  expect(textsOf(nodes).filter(one => one.startsWith('막힌 작업'))).toEqual([])
  held.end?.({ result: { answers: {} } })
  await asked
})

test('card T36 카드로 답하면 SCV 의 선택 기록 훅을 같은 입력으로 돌린다 — 계획 이력에 그 답이 남게', async ($, on) => {
  const record = choiceRecordOf('/core', 's-1', [{ question: 'Q' }], 'Q', '가')
  expect(record?.argv).toEqual(['bash', '/core/vendor/scv-core/core/template/hooks/on-choice-answer.sh'])
  expect(JSON.parse(record?.stdin ?? '{}')).toEqual({ session_id: 's-1', tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Q' }] }, tool_response: { answers: { Q: '가' } } })
  expect(JSON.parse(choiceRecordOf('/core', null, [], 'Q', '가')?.stdin ?? '{}').session_id).toBeUndefined()
  // SCV is not installed: nothing to tell
  expect(choiceRecordOf(null, 's-1', [], 'Q', '가')).toBeNull()
  expect(choiceRecordOf('', 's-1', [], 'Q', '가')).toBeNull()

  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) })
  withProject(kit, {})
  const held = dialog(on)
  await start($)
  const asked = $.tool.call(ASK3) as Asked
  await settle()
  await drawnText($)
  const before = kit.runs.length
  await pressHere($, 'card-answer-1')
  const got = await asked
  expect(got.result?.answers?.[Q3]).toBe('크게')
  const told = kit.runs.slice(before).filter(run => run.argv[1]?.endsWith('/template/hooks/on-choice-answer.sh'))
  expect(told).toHaveLength(1)
  expect(told[0]?.argv[1]).toBe(`${CORE_DIR}/vendor/scv-core/core/template/hooks/on-choice-answer.sh`)
  expect(JSON.parse(told[0]?.stdin ?? '{}').tool_response).toEqual({ answers: { [Q3]: '크게' } })
  expect(JSON.parse(told[0]?.stdin ?? '{}').tool_input.questions).toHaveLength(1)
  expect(held.cut).toBe(1)

  // answered in the conversation's own dialog: the host tells SCV itself, the pane tells nothing
  const again = $.tool.call(ASK3) as Asked
  await settle()
  const mark = kit.runs.length
  held.end?.({ result: { answers: { [Q3]: '작게 (추천)' } } })
  await again
  expect(kit.runs.slice(mark).filter(run => run.argv[1]?.endsWith('/template/hooks/on-choice-answer.sh'))).toHaveLength(0)
})

// ── the flow's line: unbroken from node to node, and the title level with the node ──
import { RAIL_CELLS, RAIL_PIECE_HEIGHT, cellsOf, lineColorOf, railPieceSvg, titlePadOf } from './model'

// The straight lines a picture draws, top to bottom, and how far down its node sits.
const linesOf = (source: string) =>
  [...source.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" stroke="(#[0-9a-f]+)" stroke-width="([\d.]+)"\/>/g)].map(found => ({
    x: Number(found[1]),
    from: Number(found[2]),
    to: Number(found[4]),
    color: String(found[5]),
    width: Number(found[6]),
  }))
const nodeY = (source: string) => Number(/<circle cx="[\d.]+" cy="([\d.]+)" r="7"/.exec(source)?.[1])
const boxOf = (nodes: readonly Drawn[], child: Drawn | undefined) => nodes.find(node => node.type === 'Box' && child !== undefined && (node.children ?? []).includes(child))
const elementsOf = (node: Drawn | undefined) => (node?.children ?? []).filter((child): child is Drawn => typeof child === 'object' && child !== null)
const openPlan = async ($: Engine, slug: string, surface: string = 'desktop') => {
  await start($)
  await drawnText($, surface)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: slug } as never)

  return drawnNodes($, surface)
}

test('rail T38 (순수부) 움직이는 흐름의 그림은 선이 위 끝에서 꼭짓점으로 내려오고 꼭짓점에서 아래 끝까지 가는 실선이고, 멈춘 그림은 그대로다', () => {
  expect(STATES.map(lineColorOf)).toEqual([NODE_COLOR.done, NODE_COLOR.waiting, NODE_COLOR.waiting, NODE_COLOR.waiting, NODE_COLOR.waiting])

  type Draw = (state: (typeof STATES)[number], next: (typeof STATES)[number] | null, prev: (typeof STATES)[number] | null) => string
  const pictures: Draw[] = [
    (state, next, prev) => nodeMotionSvg(state, next, false, 44, false, prev),
    (state, next, prev) => nodeMotionSvg(state, next, false, 44, true, prev),
    (state, next, prev) => nodeMotionSvg(state, next, true, 44, true, prev),
    (state, next, prev) => stepPictureOf(true, true, state, next, false, prev).source,
    (state, next, prev) => stepPictureOf(true, false, state, next, true, prev).source,
  ]
  for (const draw of pictures) {
    // a step in the middle: a piece from the picture's top edge down to its node in the colour of the step before,
    // and a piece from its node to the bottom edge in its own — so one picture's bottom meets the next one's top
    const middle = draw('doing', 'waiting', 'done')
    const y = nodeY(middle)
    expect(y).toBe(14)
    expect(linesOf(middle)).toEqual([
      { x: MOTION_WIDTH / 2, from: 0, to: y - 9, color: NODE_COLOR.done, width: 2.5 },
      { x: MOTION_WIDTH / 2, from: y + 9, to: 44, color: NODE_COLOR.waiting, width: 2.5 },
    ])
    expect(middle).not.toContain('stroke-dasharray')
    // the first step has nothing above it, the last nothing below, a lone step neither
    expect(linesOf(draw('done', 'doing', null)).map(line => [line.from, line.to, line.color])).toEqual([[y + 9, 44, NODE_COLOR.done]])
    expect(linesOf(draw('waiting', null, 'doing')).map(line => [line.from, line.to, line.color])).toEqual([[0, y - 9, NODE_COLOR.waiting]])
    expect(linesOf(draw('waiting', null, null))).toEqual([])
  }
  // drawn without the step before it, a picture has no piece from above: the piece is the only thing a step before adds
  expect(nodeMotionSvg('doing', 'waiting', false, 44, true, null)).toBe(nodeMotionSvg('doing', 'waiting', false))
  expect(linesOf(nodeMotionSvg('doing', 'waiting', false)).map(line => [line.from, line.to])).toEqual([[23, 44]])

  // the still picture of before the moving flow is not changed: whatever step comes before, it is nodeIconSvg's
  // picture to the letter, dashes and all
  for (const prev of [null, ...STATES]) expect(stepPictureOf(false, false, 'doing', 'waiting', false, prev)).toEqual({ source: nodeIconSvg('doing', 'waiting'), width: 22, isInteractive: false })
  expect(nodeIconSvg('doing', 'waiting')).toContain('stroke-dasharray="3 3"')

  // the top of the line beside what hangs under a step: as wide as the step pictures, the line in its middle
  expect(linesOf(railPieceSvg(MOTION_WIDTH, NODE_COLOR.done))).toEqual([{ x: MOTION_WIDTH / 2, from: 0, to: RAIL_PIECE_HEIGHT, color: NODE_COLOR.done, width: 2.5 }])
  expect(linesOf(railPieceSvg(22, NODE_COLOR.waiting))[0]?.x).toBe(11)
  expect(railPieceSvg(22, NODE_COLOR.waiting)).toContain('width="22"')
  expect(railPieceSvg(MOTION_WIDTH, null)).not.toContain('<line')

  // the title's line (20 px tall) is level with the node of the moving flow: the space over it, in halves of a line.
  // With the switch off there is no space: that layout stays as it was (the still node is within a pixel of the line)
  expect(titlePadOf(true)).toBe((nodeY(nodeMotionSvg('done', null, false)) - 10) / 10)
  expect([titlePadOf(true), titlePadOf(false)]).toEqual([0.4, 0])
  expect(Math.abs(nodeY(nodeIconSvg('done', null)) - 10)).toBeLessThanOrEqual(1)

  // the piece a Box draws is as thick as the picture's line: 2.5 px in cells of about 8.6 px
  expect(cellsOf(8.6)).toBe(1)
  expect(RAIL_CELLS).toBe(cellsOf(2.5))
  expect(RAIL_CELLS).toBe(0.29)
})

test('rail T39 (창) 두 칸이 끼어 있어도 선이 가른 단계에서 다음 단계까지 이어지고, 제목 줄은 꼭짓점 높이에 맞는다', async ($, on) => {
  engine(on, { a: BOSS_SPLIT(), b: HIT_SPLIT() })
  const nodes = await openPlan($, 'a', ROWS)
  const icons = nodes.filter(node => node.type === 'Svg' && isStepIcon(node as never))
  expect(icons.map(icon => icon.props?.alt)).toEqual(['1단계 완료', '2단계 완료', '3단계 진행 중', '4단계 대기', '5단계 대기'])

  // every picture after the first draws the piece that comes down from the step before, in that step's colour
  expect(icons.map(icon => linesOf(String(icon.props?.source)).filter(line => line.from === 0).map(line => line.color))).toEqual([
    [],
    [NODE_COLOR.done],
    [NODE_COLOR.done],
    [NODE_COLOR.waiting],
    [NODE_COLOR.waiting],
  ])
  // under each picture but the last, a piece of the same colour that takes whatever height the row has left
  const fill = (color: string) => ({ flexGrow: 1, width: RAIL_CELLS, backgroundColor: color })
  expect(icons.map(icon => elementsOf(boxOf(nodes, icon)).filter(child => child !== icon).map(child => child.props))).toEqual([
    [fill(NODE_COLOR.done)],
    [fill(NODE_COLOR.done)],
    [fill(NODE_COLOR.waiting)],
    [fill(NODE_COLOR.waiting)],
    [],
  ])
  expect(icons.map(icon => boxOf(nodes, icon)?.props)).toEqual(icons.map(() => ({ flexDirection: 'column', alignItems: 'center', flexShrink: 0 })))

  // the two columns stand beside the line: a row of [the line — its top piece, then the piece that stretches | the columns]
  const lanes = nodes.find(node => node.props?.key === 'lanes')
  const hang = boxOf(nodes, lanes)
  expect(hang?.props).toEqual({ flexDirection: 'row', gap: 1 })
  const [rail, hung] = elementsOf(hang)
  expect(hung).toBe(lanes)
  expect(rail?.props).toEqual({ flexDirection: 'column', alignItems: 'center', flexShrink: 0 })
  const [piece, stretch] = elementsOf(rail)
  expect(piece?.type).toBe('Svg')
  expect(piece?.props).toEqual({ source: railPieceSvg(MOTION_WIDTH, NODE_COLOR.waiting), alt: '다음 단계로 이어지는 선', width: MOTION_WIDTH, height: RAIL_PIECE_HEIGHT })
  expect(stretch?.props).toEqual(fill(NODE_COLOR.waiting))
  // the columns keep no indent of their own: the line's room is their indent
  expect(lanes?.props?.paddingLeft).toBe(0)

  // from step 3 to step 4 nothing is without the line: step 3's row, the columns' row, then step 4's row — in that order,
  // with no other row between them
  const flow = boxOf(nodes, hang)
  const rows = elementsOf(flow)
  const rowOf = (key: string) => rows.findIndex(row => flatNodes(row).some(node => node.props?.key === key))
  expect([rowOf('step-3'), rows.indexOf(hang as Drawn), rowOf('step-4')]).toEqual([2, 3, 4])
  expect(rows).toHaveLength(6)

  // the title's line is level with the node: the same space over every title
  const titles = keyed(nodes, 'Button', 'step-')
  expect(titles.map(title => boxOf(nodes, title)?.props?.paddingTop)).toEqual([0.4, 0.4, 0.4, 0.4, 0.4])
})

test('rail T40 (창) 합친 기록 옆에도 선이 이어지고, 다시 맞추는 일이 끝나면 그 선이 초록이다', async ($, on) => {
  const joined = (redo: string) =>
    withHead(plan({ title: '보스 체력', status: 'in_progress', steps: ['[x] 측정 도구', '[x] 기본 값', '[x] 1번 보스', '결과 확인', `${redo} 다시 하기: 달라진 결과 맞추기 — 보스 10 → 5`] }), {
      joined_with: 'b',
      joined_on: '2026-11-09 15:02',
      joined_changed: '보스 10 → 5',
      joined_at: '3',
      joined_redo: '5',
    })
  const other = () => withHead(plan({ title: '피해 고치기', status: 'in_progress', steps: ['[x] 피해 두 배로', '[x] 앱에서 확인'] }), { joined_with: 'a', joined_on: '2026-11-09 15:02', joined_changed: '보스 10 → 5' })
  engine(on, { a: joined('[~]'), b: other(), c: joined('[x]') })
  const railBeside = (nodes: readonly Drawn[]) => {
    const join = nodes.find(node => node.props?.key === 'join')
    const [rail, hung] = elementsOf(boxOf(nodes, join))
    expect(hung).toBe(join)
    expect(join?.props?.paddingLeft).toBe(0)

    return elementsOf(rail).map(part => (part.type === 'Svg' ? linesOf(String(part.props?.source))[0]?.color : part.props?.backgroundColor))
  }

  // the redo is open: the step the record hangs under reads as being checked again, and its line is the grey of a step not finished
  const open = await openPlan($, 'a', ROWS)
  expect(textsOf(open)).toContain('다시 확인 중')
  expect(railBeside(open)).toEqual([NODE_COLOR.waiting, NODE_COLOR.waiting])
  // the picture of the step after the record takes its piece from above in the same grey
  const after = (nodes: readonly Drawn[]) => linesOf(String(nodes.find(node => node.type === 'Svg' && String(node.props?.alt).startsWith('4단계 '))?.props?.source)).filter(line => line.from === 0).map(line => line.color)
  expect(after(open)).toEqual([NODE_COLOR.waiting])

  // the redo is done: the step is finished again, and the line beside the record is green down to the next step
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'c' } as never)
  const closed = await drawnNodes($, ROWS)
  expect(textsOf(closed)).not.toContain('다시 확인 중')
  expect(railBeside(closed)).toEqual([NODE_COLOR.done, NODE_COLOR.done])
  expect(after(closed)).toEqual([NODE_COLOR.done])
})

test('rail T41 (창) 움직임을 끄면 그림과 제목 자리는 그대로이고 두 칸 옆의 선만 좁은 그림에 맞춰 더해지며, 마지막 단계 밑의 두 칸 옆에는 선 없이 자리만 있다', async ($, on) => {
  const last = () => withHead(plan({ title: '보스 체력', status: 'in_progress', steps: ['[x] 측정 도구', '[~] 1번 보스'] }), { split_with: 'b', split_on: '2026-11-09 11:09', split_at: '2', split_dir: '/w/repo.split-a' })
  const { store } = engine(on, { a: BOSS_SPLIT(), b: HIT_SPLIT(), z: last() })
  store.set(MOTION_STORE, false)
  const nodes = await openPlan($, 'a', ROWS)
  const lanes = nodes.find(node => node.props?.key === 'lanes')
  const [rail] = elementsOf(boxOf(nodes, lanes))
  const [piece, stretch] = elementsOf(rail)
  // the still pictures are 22 px wide: the top piece is as wide, and the line stands in its middle
  expect(piece?.props?.width).toBe(22)
  expect(linesOf(String(piece?.props?.source))).toEqual([{ x: 11, from: 0, to: RAIL_PIECE_HEIGHT, color: NODE_COLOR.waiting, width: 2.5 }])
  expect(stretch?.props).toEqual({ flexGrow: 1, width: RAIL_CELLS, backgroundColor: NODE_COLOR.waiting })
  // the still pictures themselves are not changed: each is nodeIconSvg's picture to the letter
  const icons = nodes.filter(node => node.type === 'Svg' && isStepIcon(node as never))
  const states = ['done', 'done', 'doing', 'waiting', 'waiting'] as const
  expect(icons.map(icon => icon.props?.width)).toEqual([22, 22, 22, 22, 22])
  expect(icons.map(icon => String(icon.props?.source))).toEqual(states.map((state, i) => nodeIconSvg(state, states[i + 1] ?? null)))
  // the titles stay where they were before the moving flow: no space is put over them
  expect(keyed(nodes, 'Button', 'step-').map(title => boxOf(nodes, title)?.props?.paddingTop)).toEqual([undefined, undefined, undefined, undefined, undefined])

  // two columns under the last step: no step follows, so no line — only the room a line takes, so the columns stay in place
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'z' } as never)
  const end = await drawnNodes($, ROWS)
  const lone = end.find(node => node.props?.key === 'lanes')
  const [room, hung] = elementsOf(boxOf(end, lone))
  expect(hung).toBe(lone)
  expect(room?.type).toBe('Box')
  expect(room?.props).toEqual({ width: cellsOf(22), flexShrink: 0 })
  expect(elementsOf(room)).toEqual([])
  expect(flatNodes(boxOf(end, lone)).filter(node => node.props?.alt === '다음 단계로 이어지는 선')).toEqual([])
})

// ── a step pressed in one of the two columns ──
import { focusSubject, pressFocus } from './model'

test('lanes T43 (순수부) 누른 단계에 따라 자세한 칸이 보일 단계가 정해진다 — 이 계획의 단계는 흐름처럼, 상대 일의 단계는 따로', () => {
  // a step of the plan in view toggles as a row of the flow does, and lets go of the other job's step
  expect(pressFocus(null, null, 'a', { plan: 'a', step: 2 })).toEqual({ own: 2, other: null })
  expect(pressFocus(2, null, 'a', { plan: 'a', step: 2 })).toEqual({ own: null, other: null })
  expect(pressFocus(1, { plan: 'b', step: 0 }, 'a', { plan: 'a', step: 3 })).toEqual({ own: 3, other: null })
  // a step of the other job toggles that step and leaves the plan's own focus as it was
  expect(pressFocus(1, null, 'a', { plan: 'b', step: 1 })).toEqual({ own: 1, other: { plan: 'b', step: 1 } })
  expect(pressFocus(1, { plan: 'b', step: 1 }, 'a', { plan: 'b', step: 1 })).toEqual({ own: 1, other: null })
  expect(pressFocus(null, { plan: 'b', step: 0 }, 'a', { plan: 'b', step: 1 })).toEqual({ own: null, other: { plan: 'b', step: 1 } })

  // the detail shows the other job's step while that job runs beside the plan in view
  expect(focusSubject(1, { plan: 'b', step: 1 }, 'a', 2, 'b')).toEqual({ plan: 'b', step: 1 })
  // …and the plan's own step when no other step is in focus: the pressed one, else the step work stands at
  expect(focusSubject(1, null, 'a', 2, 'b')).toEqual({ plan: 'a', step: 1 })
  expect(focusSubject(null, null, 'a', 2, 'b')).toEqual({ plan: 'a', step: 2 })
  expect(focusSubject(null, null, 'a', null, 'b')).toBeNull()
  // a step of a job that no longer runs beside this plan (joined, or another plan is in view) is not shown
  expect(focusSubject(null, { plan: 'b', step: 1 }, 'a', 2, null)).toEqual({ plan: 'a', step: 2 })
  expect(focusSubject(0, { plan: 'c', step: 1 }, 'a', 2, 'b')).toEqual({ plan: 'a', step: 0 })
})

test('lanes T44 (창) 두 칸 안의 단계를 누르면 그 단계의 자세한 칸이 흐름 아래에 뜬다 — 상대 일의 단계도', async ($, on) => {
  engine(on, { a: BOSS_SPLIT(), b: HIT_SPLIT() })
  const nodes = await openPlan($, 'a', ROWS)
  const detailOf = (all: readonly Drawn[]) => all.find(node => node.props?.key === 'step-detail')
  const detailTexts = (all: readonly Drawn[]) => textsOf(flatNodes(detailOf(all)))
  const litRows = (all: readonly Drawn[]) =>
    all.filter(node => node.type === 'Box' && node.props?.backgroundColor === '#1f242c').map(row => keyed(flatNodes(row), 'Button', '').map(button => button.props?.key))
  // at first the detail is the plan's own step in progress; its row is lit in the flow and in its own column
  expect(detailTexts(nodes)[0]).toBe('3. 1번 보스 — 진행 중')
  expect(litRows(nodes)).toEqual([['step-3'], ['lane-step-a-3']])

  // a step of the other job: its detail opens, under its tag and its job's name
  await pressHere($, 'lane-step-b-2')
  const other = await drawnNodes($, ROWS)
  expect(detailTexts(other).slice(0, 5)).toEqual(['피해 고치기', '2. 앱에서 확인 — 진행 중', '하는 일', '순수함수 없음', '앱에서 확인'])
  expect(detailTexts(other)).toContain('지금 진행')
  expect(detailTexts(other)).toContain('이 단계에서 한 일')
  expect(
    flatNodes(detailOf(other))
      .filter(node => node.type === 'Svg')
      .map(node => node.props?.alt),
  ).toEqual(['원본'])
  // the pressed row is lit in its column, and no row of the flow is
  expect(litRows(other)).toEqual([['lane-step-b-2']])

  // a finished step of the other job has no progress to show
  await pressHere($, 'lane-step-b-1')
  const done = await drawnNodes($, ROWS)
  expect(detailTexts(done).slice(0, 2)).toEqual(['피해 고치기', '1. 피해 두 배로 — 완료'])
  expect(detailTexts(done)).not.toContain('지금 진행')
  // pressed again, it lets go: the detail is the plan's own step again
  await pressHere($, 'lane-step-b-1')
  expect(detailTexts(await drawnNodes($, ROWS))[0]).toBe('3. 1번 보스 — 진행 중')

  // a step of this plan pressed in its own column is the step of the flow: both rows are lit, no tag over the detail
  await pressHere($, 'lane-step-b-2')
  await pressHere($, 'lane-step-a-4')
  const own = await drawnNodes($, ROWS)
  expect(detailTexts(own)[0]).toBe('4. 2번 보스 — 대기')
  expect(flatNodes(detailOf(own)).filter(node => node.type === 'Svg')).toEqual([])
  expect(litRows(own)).toEqual([['lane-step-a-4'], ['step-4']])

  // a step of the flow lets go of the other job's step
  await pressHere($, 'lane-step-b-2')
  await pressHere($, 'step-1')
  expect(detailTexts(await drawnNodes($, ROWS))[0]).toBe('1. 측정 도구 — 완료')

  // the two columns take all the room beside the line
  expect(nodes.find(node => node.props?.key === 'lanes')?.props?.flexGrow).toBe(1)
  // …and each keeps to its half whatever it holds: a long name is cut short inside its column instead of pushing the other out
  expect(keyed(nodes, 'Box', 'lane-').map(lane => [lane.props?.width, lane.props?.minWidth])).toEqual([
    ['50%', 0],
    ['50%', 0],
  ])
})


// ── one plan first (a pause): the plan that waits and the plan done first, drawn as one picture ──
import { BEHIND_WINDOW_MS, behindOwners, countLine, detourOf, detourWords, isHeldStep, liveBehind, originOf, pauseNoteOf, planJump, stateLine } from './model'

const PAUSE_NOTE = '\n## 변경 이력\n\n- **2026-11-28 보류** — 먼저 할 계획: 환불 규칙 정하기\n  - 다시 시작: 3단계부터\n  - 이유: 환불 규칙이 먼저 정해져야 함\n'
const withNote = (file: { planText: string; testsText: string }, note: string) => ({ ...file, planText: `${file.planText}${note}` })
const PAY_PAUSED = (note = PAUSE_NOTE) =>
  withNote(withHead(plan({ title: '결제 화면 고치기', status: 'paused', steps: ['[x] 화면 틀 만들기', '[x] 금액 계산 붙이기', '[~] 환불 버튼 붙이기', '결과 확인 받기'] }), { paused_by: 'b', resume_at: '3' }), note)
const REFUND_FIRST = () => withHead(plan({ title: '환불 규칙 정하기', status: 'in_progress', steps: ['[x] 규칙 표 만들기', '[~] 시험 쓰기', '문서 고치기'] }), { return_to: 'a' })
const pausePlans = () =>
  parsePlans([
    { slug: 'a', ...PAY_PAUSED() },
    { slug: 'b', ...REFUND_FIRST() },
  ])
const boxes = (nodes: readonly Drawn[], key: string) => nodes.filter(node => node.type === 'Box' && node.props?.key === key)
const buttons = (nodes: readonly Drawn[], prefix: string) => keyed(nodes, 'Button', prefix).map(button => [String(button.props?.key), String(button.props?.label)])

test('detour T1 · T2 보류 줄에서 나간 날과 까닭을 읽는다 — 여럿이면 가장 새 것, 없으면 빈 값', async () => {
  expect(pauseNoteOf(PAY_PAUSED().planText)).toEqual({ day: '11-28', why: '환불 규칙이 먼저 정해져야 함' })
  const two = '## 변경 이력\n\n- **2026-11-20 보류** — 먼저 할 계획: x\n  - 이유: 옛 까닭\n- **2026-11-21 재개** — 끝난 계획: x\n- **2026-11-28 보류** — 먼저 할 계획: y\n  - 다시 시작: 2단계부터\n  - 이유: 새 까닭\n- **2026-11-28 진행** — 1단계 시작: z\n'
  expect(pauseNoteOf(two)).toEqual({ day: '11-28', why: '새 까닭' })
  expect(pauseNoteOf('# 계획\n\n## 변경 이력\n\n- **2026-11-28 진행** — 1단계 시작: z\n')).toEqual({ day: '', why: '' })
  expect(pauseNoteOf('# 계획\n')).toEqual({ day: '', why: '' })
  // an entry with no reason line gives the day alone, and never takes the reason of an entry after it
  expect(pauseNoteOf('## 변경 이력\n\n- **2026-11-28 보류** — 먼저 할 계획: y\n  - 다시 시작: 2단계부터\n- **2026-11-28 추가** — 3단계\n  - 이유: 다른 줄의 까닭\n')).toEqual({ day: '11-28', why: '' })
  // a plan read from its file carries both
  expect(['a', 'b'].map(slug => pausePlans().find(one => one.slug === slug)).map(one => [one?.pausedOn, one?.pausedWhy])).toEqual([
    ['11-28', '환불 규칙이 먼저 정해져야 함'],
    ['', ''],
  ])
})

test('detour T3 · T4 · T5 멈춘 계획과 먼저 하는 계획이 짝지어지고, 그리지 말아야 할 때는 없음이다', async () => {
  const plans = pausePlans()
  const waiting = detourOf(plans, 'a', stagesOf)
  expect(waiting).toEqual({
    side: 'paused',
    paused: { slug: 'a', title: '결제 화면 고치기' },
    first: { slug: 'b', title: '환불 규칙 정하기' },
    at: 3,
    stepName: '환불 버튼 붙이기',
    day: '11-28',
    why: '환불 규칙이 먼저 정해져야 함',
    stages: stagesOf(plans.find(one => one.slug === 'b') as Plan),
  })
  expect(waiting?.stages.map(stage => [stage.name, stage.state])).toEqual([
    ['규칙 표 만들기', 'done'],
    ['시험 쓰기', 'doing'],
    ['문서 고치기', 'waiting'],
  ])
  // seen from the plan done first: the same pair, the other side
  expect(detourOf(plans, 'b', stagesOf)).toEqual({ ...waiting, side: 'first' })
  expect(originOf(plans, 'b', stagesOf)?.side).toBe('first')
  expect(originOf(plans, 'a', stagesOf)).toBeNull()
  // (가) no pause at all
  expect(detourOf(parsePlans([{ slug: 'c', ...plan({ title: 'c', status: 'in_progress', steps: ['a'] }) }]), 'c', stagesOf)).toBeNull()
  // (나) the plan it waits for is not among the plans
  expect(detourOf(parsePlans([{ slug: 'a', ...PAY_PAUSED() }]), 'a', stagesOf)).toBeNull()
  // (다) the plan to go back to was resumed: it waits no more
  const resumed = parsePlans([
    { slug: 'a', ...plan({ title: '결제 화면 고치기', status: 'in_progress', steps: ['[x] a', '[~] b'] }) },
    { slug: 'b', ...REFUND_FIRST() },
  ])
  expect(detourOf(resumed, 'b', stagesOf)).toBeNull()
  // (라) the plan to go back to waits for another plan
  const other = parsePlans([
    { slug: 'a', ...withHead(plan({ title: '결제 화면 고치기', status: 'paused', steps: ['[x] a', '[~] b'] }), { paused_by: 'z', resume_at: '2' }) },
    { slug: 'b', ...REFUND_FIRST() },
  ])
  expect(detourOf(other, 'b', stagesOf)).toBeNull()
  // (마) two jobs at once come first: a split plan has no pause to draw
  const split = parsePlans([
    { slug: 'a', ...BOSS_SPLIT() },
    { slug: 'b', ...withHead(HIT_SPLIT(), { return_to: 'a' }) },
  ])
  expect(detourOf(split, 'a', stagesOf)).toBeNull()
  expect(detourOf(split, 'b', stagesOf)).toBeNull()
  // a pause inside a pause: the plan in the middle is shown as the plan that waits, and still says where it came from
  const nested = parsePlans([
    { slug: 'a', ...PAY_PAUSED() },
    { slug: 'b', ...withHead(plan({ title: '환불 규칙 정하기', status: 'paused', steps: ['[x] 규칙 표 만들기', '[~] 시험 쓰기'] }), { return_to: 'a', paused_by: 'c', resume_at: '2' }) },
    { slug: 'c', ...withHead(plan({ title: '세금 계산', status: 'in_progress', steps: ['[~] 표 읽기'] }), { return_to: 'b' }) },
  ])
  expect(detourOf(nested, 'b', stagesOf)?.side).toBe('paused')
  expect(detourOf(nested, 'b', stagesOf)?.first.slug).toBe('c')
  expect(originOf(nested, 'b', stagesOf)?.paused.slug).toBe('a')
  // a step number the plan does not have still gives a pair: the first step when it is no number
  expect(detourOf(parsePlans([{ slug: 'a', ...withHead(plan({ title: 'p', status: 'paused', steps: ['a'] }), { paused_by: 'b' }) }, { slug: 'b', ...REFUND_FIRST() }]), 'a', stagesOf)?.at).toBe(1)
})

test('detour T6 · T7 · T8 창에 보일 글, 맨 위 카드, 누르면 바꿀 값', async () => {
  const plans = pausePlans()
  const a = plans.find(one => one.slug === 'a') as Plan
  const b = plans.find(one => one.slug === 'b') as Plan
  const waiting = detourOf(plans, 'a', stagesOf)
  const first = detourOf(plans, 'b', stagesOf)
  if (!waiting || !first) throw new Error('no pair')
  expect(detourWords(waiting)).toEqual({
    paused: '멈춤 — 먼저 하는 계획이 끝나면 여기서 재개',
    held: '멈춤 — 먼저 하는 계획이 끝나면 이어서 함',
    left: '나감 11-28 · 환불 규칙이 먼저 정해져야 함',
    back: '끝나면 3단계로 돌아옴',
    origin: '3단계에서 멈추고 나옴 11-28 · 결제 화면 고치기',
    ret: '끝나면 3단계로 돌아감 · 결제 화면 고치기',
  })
  // what the record does not hold is not made up
  expect(detourWords({ ...waiting, why: '' }).left).toBe('나감 11-28')
  expect(detourWords({ ...waiting, why: '', day: '' }).left).toBe('나감')
  expect(detourWords({ ...waiting, day: '' }).origin).toBe('3단계에서 멈추고 나옴 · 결제 화면 고치기')
  // the card, from the plan that waits: now · both plans with their tags · the step the work returns to
  expect(nowCardOf(a, plans, null, null, waiting)).toEqual({
    now: '다른 계획을 먼저 하는 중',
    jobs: [
      { label: '먼저 하는 계획', tone: 'here', title: '환불 규칙 정하기', to: { plan: 'b', step: null } },
      { label: '멈춘 계획', tone: 'idle', title: '결제 화면 고치기' },
    ],
    back: '3단계 · 환불 버튼 붙이기',
    backTo: { plan: 'a', step: 2 },
  })
  // from the plan done first: no words of its own for now, and the plan and step it goes back to
  expect(nowCardOf(b, plans, null, null, first)).toEqual({ now: '', jobs: [], back: '3단계 · 결제 화면 고치기', backTo: { plan: 'a', step: 2 } })
  // two jobs at once and a join's redo read as before, with or without a pair; nothing at all gives no card
  const lanes = lanesOf(parsePlans([{ slug: 'a', ...BOSS_SPLIT() }, { slug: 'b', ...HIT_SPLIT() }]), 'a', stagesOf)
  expect(nowCardOf(a, plans, lanes, null, waiting)?.now).toBe('두 일을 동시에')
  expect(nowCardOf(a, plans, null, null)).toBeNull()
  expect(nowCardOf(a, plans, null, null, null)).toBeNull()
  // a press on a plan's name shows that plan at the step it is at; on a line that points at a step, with that step open
  expect(planJump({ plan: 'b', step: null })).toEqual({ chosen: 'b', own: null, other: null })
  expect(planJump({ plan: 'a', step: 2 })).toEqual({ chosen: 'a', own: 2, other: null })
  // the tag of a plan that waits is grey; the sign of the way back is a picture of its own
  expect(tagSvg('멈춘 계획', 'idle').source).toContain('#30363d')
  expect(iconSvg('back', '#8b949e')).toContain('M9 14l-4-4 4-4')
})

test('detour T9 멈춘 계획의 창: 멈춘 단계 아래에 먼저 하는 계획이 상자로 붙는다', async ($, on) => {
  engine(on, { a: PAY_PAUSED(), b: REFUND_FIRST() })
  await start($)
  await drawnText($, ROWS)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  const nodes = await drawnNodes($, ROWS)
  const texts = textsOf(nodes)
  // the status line of before stays
  expect(texts).toContain('상태: 보류 · 환불 규칙 정하기 끝나면 재개')
  // the step that waits says so, stands still, and is not where the work is
  expect(texts).toContain('멈춤 — 먼저 하는 계획이 끝나면 여기서 재개')
  expect(texts).not.toContain('진행 중  ◀ 지금 여기')
  expect(svgs(nodes, '3단계 멈춤')).toHaveLength(1)
  // when and why the work left, each note with its small sign
  expect(texts).toContain('나감 11-28 · 환불 규칙이 먼저 정해져야 함')
  expect(svgs(nodes, '나감')).toHaveLength(1)
  expect(svgs(nodes, '돌아옴')).toHaveLength(1)
  // the box: its tag, the plan done first as a button, a row per step — dot, name as a button, state in colour
  const box = keyed(nodes, 'Box', 'detour-box')[0]
  expect(box?.props?.borderStyle).toBe('round')
  expect(flatNodes(box).filter(node => node.type === 'Svg').map(node => node.props?.alt)).toEqual(['먼저 하는 계획', '완료', '진행 중', '대기'])
  expect(textsOf(flatNodes(box))).toEqual([' · 완료', ' · 진행 중', ' · 대기'])
  expect(buttons(flatNodes(box), 'detour-')).toEqual([
    ['detour-plan', '환불 규칙 정하기'],
    ['detour-step-1', '1. 규칙 표 만들기'],
    ['detour-step-2', '2. 시험 쓰기'],
    ['detour-step-3', '3. 문서 고치기'],
  ])
  expect(buttons(nodes, 'detour-back')).toEqual([['detour-back', '끝나면 3단계로 돌아옴']])
  // it hangs under the step the plan resumes from: after its row, before the next step's
  const drawn = await drawnText($, ROWS)
  expect(drawn.indexOf('"key":"step-3"')).toBeLessThan(drawn.indexOf('"key":"detour"'))
  expect(drawn.indexOf('"key":"detour"')).toBeLessThan(drawn.indexOf('"key":"step-4"'))
  // the card over the flow: now · both plans with their tags · the step the work returns to
  const nowCard = keyed(nodes, 'Box', 'now-card')[0]
  expect(textsOf(flatNodes(nowCard))).toEqual(['지금', '다른 계획을 먼저 하는 중', '결제 화면 고치기', '돌아갈 곳'])
  expect(flatNodes(nowCard).filter(node => node.type === 'Svg').map(node => node.props?.alt)).toEqual(['먼저 하는 계획', '멈춘 계획'])
  expect(buttons(flatNodes(nowCard), 'now-')).toEqual([
    ['now-job-b', '환불 규칙 정하기'],
    ['now-back', '3단계 · 환불 버튼 붙이기'],
  ])
  expect(String(svgs(nodes, '멈춘 계획')[0]?.props?.source)).toContain('#30363d')
  expect(drawn.indexOf('"key":"now-card"')).toBeLessThan(drawn.indexOf('"key":"step-1"'))
  expect(texts.filter(one => one.startsWith('지금: '))).toEqual([])
  // this plan came from nowhere: no origin line, no return line
  expect(boxes(nodes, 'origin')).toEqual([])
})

test('detour T10 먼저 하는 계획의 창: 나온 곳과 돌아갈 곳이 보인다', async ($, on) => {
  engine(on, { a: PAY_PAUSED(), b: REFUND_FIRST() })
  await start($)
  await drawnText($, ROWS)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'b' } as never)
  const nodes = await drawnNodes($, ROWS)
  const texts = textsOf(nodes)
  expect(buttons(nodes, 'origin-')).toEqual([
    ['origin-plan', '3단계에서 멈추고 나옴 11-28 · 결제 화면 고치기'],
    ['origin-return-plan', '끝나면 3단계로 돌아감 · 결제 화면 고치기'],
  ])
  expect(svgs(nodes, '나온 곳')).toHaveLength(2)
  expect(svgs(nodes, '돌아감')).toHaveLength(1)
  // where it came from stands over the steps, where the work returns under them
  const drawn = await drawnText($, ROWS)
  expect(drawn.indexOf('"key":"origin"')).toBeLessThan(drawn.indexOf('"key":"step-1"'))
  expect(drawn.indexOf('"key":"step-3"')).toBeLessThan(drawn.indexOf('"key":"origin-return"'))
  // its own step in progress is where the work is, as before
  expect(texts).toContain('진행 중  ◀ 지금 여기')
  expect(texts).not.toContain('멈춤 — 먼저 하는 계획이 끝나면 여기서 재개')
  expect(boxes(nodes, 'detour')).toEqual([])
  // the card: what is being done now in the pane's own words, and the plan and step to go back to
  const nowCard = keyed(nodes, 'Box', 'now-card')[0]
  const cardTexts = textsOf(flatNodes(nowCard))
  expect(cardTexts[0]).toBe('지금')
  expect(cardTexts[1]).not.toBe('')
  expect(cardTexts[1]?.startsWith('지금: ')).toBe(false)
  expect(cardTexts[2]).toBe('돌아갈 곳')
  expect(buttons(flatNodes(nowCard), 'now-')).toEqual([['now-back', '3단계 · 결제 화면 고치기']])
})

test('detour T11 버튼을 누르면 창이 그 계획으로 옮겨 간다', async ($, on) => {
  engine(on, { a: PAY_PAUSED(), b: REFUND_FIRST() })
  await start($)
  await drawnText($, ROWS)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  // the name of the plan done first: the pane shows that plan
  await ui.press({ key: 'detour-plan' })
  await settle()
  const first = await drawnNodes($, ROWS)
  expect(buttons(first, 'origin-plan')).toEqual([['origin-plan', '3단계에서 멈추고 나옴 11-28 · 결제 화면 고치기']])
  expect(boxes(first, 'detour')).toEqual([])
  // the line that says where the work returns: the pane shows the plan that waits, with that step's detail open
  await ui.press({ key: 'origin-return-plan' })
  await settle()
  const back = await drawnNodes($, ROWS)
  expect(boxes(back, 'detour')).toHaveLength(1)
  expect(textsOf(flatNodes(keyed(back, 'Box', 'step-detail')[0]))[0]?.startsWith('3. 환불 버튼 붙이기 — ')).toBe(true)
  // a step of the plan done first: that plan, with that step's detail open
  await ui.press({ key: 'detour-step-3' })
  await settle()
  const third = await drawnNodes($, ROWS)
  expect(buttons(third, 'origin-plan')).toHaveLength(1)
  expect(textsOf(flatNodes(keyed(third, 'Box', 'step-detail')[0]))[0]?.startsWith('3. 문서 고치기 — ')).toBe(true)
  // the card's buttons go the same way
  await ui.press({ key: 'now-back' })
  await settle()
  expect(boxes(await drawnNodes($, ROWS), 'detour')).toHaveLength(1)
  await ui.press({ key: 'now-job-b' })
  await settle()
  expect(buttons(await drawnNodes($, ROWS), 'origin-plan')).toHaveLength(1)
  await ui.unmount()
})

test('detour T12 그리지 말아야 할 때의 창은 전과 같다', async ($, on) => {
  // a plan with no pause: no card, no new line
  engine(on, { c: plan({ title: '혼자인 계획', status: 'in_progress', steps: ['[x] a', '[~] b', 'c'] }) })
  await start($)
  const alone = await drawnNodes($, ROWS)
  expect(keyed(alone, 'Box', 'now-card')).toEqual([])
  expect(boxes(alone, 'detour')).toEqual([])
  expect(boxes(alone, 'origin')).toEqual([])
  expect(textsOf(alone)).toContain('진행 중  ◀ 지금 여기')
  expect(textsOf(alone).some(one => one.startsWith('지금: '))).toBe(true)
})

test('detour T12 짝이 목록에 없는 멈춘 계획은 상태 줄만 보인다', async ($, on) => {
  engine(on, { a: PAY_PAUSED() })
  await start($)
  const nodes = await drawnNodes($, ROWS)
  expect(textsOf(nodes)).toContain('상태: 보류 · b 끝나면 재개')
  expect(keyed(nodes, 'Box', 'now-card')).toEqual([])
  expect(boxes(nodes, 'detour')).toEqual([])
  expect(textsOf(nodes)).not.toContain('멈춤 — 먼저 하는 계획이 끝나면 여기서 재개')
})

const PAUSE_OWN = ['결제 화면 고치기', '환불 규칙 정하기', '환불 버튼 붙이기', '화면 틀 만들기', '금액 계산 붙이기', '결과 확인 받기', '규칙 표 만들기', '시험 쓰기', '문서 고치기', '환불 규칙이 먼저 정해져야 함']
const pauseIn =
  (settings: string, words: readonly string[]): TestBody =>
  async ($, on) => {
    const kit = engine(on, { a: PAY_PAUSED(), b: REFUND_FIRST() })
    withProject(kit, { settings })
    await start($)
    await drawnText($)
    await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
    const waiting = await drawnText($)
    await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'b' } as never)
    const first = await drawnText($)
    const drawn = `${waiting}\n${first}`
    for (const word of words) expect(drawn).toContain(word)
    // what the pane itself wrote about the pause is nowhere left in Korean
    const rest = PAUSE_OWN.reduce((text, one) => text.split(one).join(''), drawn)
    for (const korean of ['멈춤', '나감', '돌아옴', '돌아감', '나온 곳', '먼저 하는 계획', '멈춘 계획', '다른 계획을']) expect(rest).not.toContain(korean)
  }

test(
  'detour T13 영어로 볼 때 새 글이 영어로 보인다',
  pauseIn(EN, [
    'Another plan is done first',
    'On hold — resumes here when the plan done first ends',
    'Comes back to step 3 when done',
    'Left 11-28 · 환불 규칙이 먼저 정해져야 함',
    'Left on hold at step 3, 11-28 · 결제 화면 고치기',
    'Goes back to step 3 when done · 결제 화면 고치기',
    'Step 3 · 환불 버튼 붙이기',
  ]),
)

test(
  'detour T13 일본어로 볼 때 새 글이 일본어로 보인다',
  pauseIn(JA, [
    '別の計画を先に進行中',
    '停止 — 先に進める計画が終わったらここから再開',
    '終わったらステップ 3 に戻る',
    '離脱 11-28 · 환불 규칙이 먼저 정해져야 함',
    'ステップ 3 で止めて離脱 11-28 · 결제 화면 고치기',
    '終わったらステップ 3 に戻る · 결제 화면 고치기',
    'ステップ 3 · 환불 버튼 붙이기',
  ]),
)

// A plan on hold whose earlier step still runs behind the conversation: it resumes at step 3, step 2 is not done.
const PAY_PAUSED_BUSY = () =>
  withNote(withHead(plan({ title: '결제 화면 고치기', status: 'paused', steps: ['[x] 화면 틀 만들기', '[~] 금액 계산 붙이기', '환불 버튼 붙이기', '결과 확인 받기'] }), { paused_by: 'b', resume_at: '3' }), PAUSE_NOTE)
// The element that holds a Button directly: its room is what the Button's label is cut to.
const holderOf = (node: unknown, key: string): Drawn | null => {
  if (Array.isArray(node)) return node.map(one => holderOf(one, key)).find(Boolean) ?? null
  if (!node || typeof node !== 'object') return null
  const one = node as Drawn
  const kids = one.children ?? []

  return kids.some(kid => (kid as Drawn | null)?.type === 'Button' && (kid as Drawn).props?.key === key) ? one : holderOf(kids, key)
}
const roomOf = (tree: unknown, key: string) => [key, holderOf(tree, key)?.props?.flexShrink, holderOf(tree, key)?.props?.minWidth]

test('detour T14 멈춘 계획에서는 어느 단계에도 지금 여기가 붙지 않는다', async ($, on) => {
  // the mark stands only on a step the work is at, and never in a plan that waits for another
  expect(stateLine('진행 중', true, false)).toBe('진행 중  ◀ 지금 여기')
  expect(stateLine('진행 중', true, true)).toBe('진행 중')
  expect(stateLine('대기', false, false)).toBe('대기')
  expect(stateLine('대기', false, true)).toBe('대기')
  engine(on, { a: PAY_PAUSED_BUSY(), b: REFUND_FIRST() })
  await start($)
  await drawnText($, ROWS)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  const waiting = textsOf(await drawnNodes($, ROWS))
  // the mark of where the work is stands nowhere in this plan
  expect(waiting.filter(one => one.includes('지금 여기'))).toEqual([])
  // the plan done first keeps the mark on its own step
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'b' } as never)
  expect(textsOf(await drawnNodes($, ROWS)).filter(one => one.includes('지금 여기'))).toEqual(['진행 중  ◀ 지금 여기'])
})

test('detour T15 맨 위 칸의 버튼은 남은 너비 안에서 줄어든다 — 긴 이름이 오른쪽에서 잘리지 않는다', async ($, on) => {
  engine(on, { a: PAY_PAUSED(), b: REFUND_FIRST() })
  await start($)
  await drawnText($)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  const waiting = JSON.parse(await drawnText($))
  // beside a tag or a label, a Button's holder shrinks to the room that is left: the label ends in an ellipsis there
  expect(roomOf(waiting, 'now-job-b')).toEqual(['now-job-b', 1, 0])
  expect(roomOf(waiting, 'now-back')).toEqual(['now-back', 1, 0])
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'b' } as never)
  expect(roomOf(JSON.parse(await drawnText($)), 'now-back')).toEqual(['now-back', 1, 0])
})

const PURPLE = '#a371f7'
const colourOf = (nodes: readonly Drawn[], said: string) => nodes.filter(node => node.type === 'Text' && (node.children ?? []).join('') === said).map(node => node.props?.color)

test('detour T16 멈춘 계획의 단계는 멈춤으로 보인다 — 진행 중으로 적혔어도 도는 일이 없으면 보라색 멈춤이다', async ($, on) => {
  const base = { isWaiting: true, state: 'doing' as const, isResume: false, isBehind: false }
  // marked as in progress, and nothing runs for it: on hold
  expect(isHeldStep(base)).toBe(true)
  expect(isHeldStep({ ...base, state: 'yourTurn' })).toBe(true)
  // it really runs behind the conversation (it said so, and such work still runs): in progress
  expect(isHeldStep({ ...base, isBehind: true })).toBe(false)
  // the step the plan resumes from stands still whatever its mark, unless it is done
  expect(isHeldStep({ ...base, state: 'waiting', isResume: true })).toBe(true)
  expect(isHeldStep({ ...base, isResume: true, isBehind: true })).toBe(true)
  expect(isHeldStep({ ...base, state: 'done', isResume: true })).toBe(false)
  // done · waiting · blocked steps keep their own state; a plan that waits for none has no step on hold
  for (const state of ['done', 'waiting', 'blocked'] as const) expect(isHeldStep({ ...base, state })).toBe(false)
  expect(isHeldStep({ ...base, isWaiting: false })).toBe(false)
  expect(isHeldStep({ ...base, isWaiting: false, state: 'waiting', isResume: true })).toBe(false)
  // steps on hold are counted apart, and only where there is one
  const stages = stagesOf(parsePlans([{ slug: 'a', ...PAY_PAUSED_BUSY() }])[0] as Plan)
  expect(countLine(stages, [false, true, true, false])).toBe('완료 1 · 진행 0 · 멈춤 2 · 막힘 0 · 대기 1 — 단계를 누르면 자세히')
  expect(countLine(stages, [false, false, false, false])).toBe('완료 1 · 진행 1 · 막힘 0 · 대기 2 — 단계를 누르면 자세히')
  // the pane: step 2 is marked as in progress with nothing running, step 3 is where the plan resumes
  engine(on, { a: PAY_PAUSED_BUSY(), b: REFUND_FIRST() })
  await start($)
  await drawnText($, ROWS)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  const nodes = await drawnNodes($, ROWS)
  const texts = textsOf(nodes)
  expect(colourOf(nodes, '멈춤 — 먼저 하는 계획이 끝나면 이어서 함')).toEqual([PURPLE])
  expect(colourOf(nodes, '멈춤 — 먼저 하는 계획이 끝나면 여기서 재개')).toEqual([PURPLE])
  expect(texts.filter(one => one.startsWith('진행 중 ') || one.startsWith('진행 중(') || one.includes('단계 진행 중'))).toEqual([])
  // the line that sums the plan up and the card of what is being worked on say the same
  expect(texts.filter(one => one.includes('단계 멈춤'))).toEqual(['2 · 3단계 멈춤 · 막힘 없음 · 남은 시간 추정 불가'])
  expect(texts).toContain('진행 중인 단계 없음')
  // both nodes are purple and stand still
  for (const alt of ['2단계 멈춤', '3단계 멈춤']) {
    const source = String(svgs(nodes, alt)[0]?.props?.source)
    expect([alt, source.includes(PURPLE), source.includes('animation')]).toEqual([alt, true, false])
  }
  expect(texts).toContain('완료 1 · 진행 0 · 멈춤 2 · 막힘 0 · 대기 1 — 단계를 누르면 자세히')
  // the card of the step that is open says so too, in the same colour
  const detail = keyed(nodes, 'Box', 'step-detail')[0]
  expect([detail?.props?.borderColor, textsOf(flatNodes(detail))[0]]).toEqual([PURPLE, '2. 금액 계산 붙이기 — 멈춘 단계'])
  // the plan done first is untouched: its step in progress keeps its yellow word
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'b' } as never)
  expect(textsOf(await drawnNodes($, ROWS))).toContain('완료 1 · 진행 1 · 막힘 0 · 대기 1 — 단계를 누르면 자세히')
})

test('detour T17 멈춘 계획에서도 실제로 배경에서 도는 단계는 진행 중으로 남는다', async ($, on) => {
  engine(on, { a: PAY_PAUSED_BUSY(), b: REFUND_FIRST() })
  on('tool.call', (_, e, next) => {
    const input = e as unknown as Record<string, unknown>

    return e.tool === 'Bash' && input.run_in_background === true
      ? ({ result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'bg1' }, text: BG_TEXT('bg1', '/tmp/tasks/bg1.output') } as never)
      : next(e)
  })
  await start($)
  await drawnText($, ROWS)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  // the step says it runs behind the conversation, but no job runs: on hold
  await doingWith($, 2, { background: true })
  expect(textsOf(await drawnNodes($, ROWS))).toContain('멈춤 — 먼저 하는 계획이 끝나면 이어서 함')
  // a job starts: the step is really in progress — its own yellow word, and still no mark of where the work is
  await $.tool.call({ tool: 'Bash', command: 'npm run measure', description: '측정', run_in_background: true } as never)
  const nodes = await drawnNodes($, ROWS)
  const texts = textsOf(nodes)
  expect(colourOf(nodes, '진행 중(백그라운드)')).toEqual(['#e3b341'])
  expect(texts.filter(one => one.includes('지금 여기'))).toEqual([])
  expect(svgs(nodes, '2단계 진행 중(백그라운드)')).toHaveLength(1)
  expect(svgs(nodes, '3단계 멈춤')).toHaveLength(1)
  expect(texts).toContain('완료 1 · 진행 1 · 멈춤 1 · 막힘 0 · 대기 1 — 단계를 누르면 자세히')
})

test('detour T18 배경 작업이 끝나면 그 단계는 노란색으로 남지 않는다 — 턴이 끝나 있으면 사용자 차례다', async ($, on) => {
  // a step that said it runs behind the conversation counts as such only while work that is its own runs
  expect(liveBehind([{ plan: 'a', step: 2, at: 100 }], 'a')).toEqual([2])
  expect(liveBehind([{ plan: 'b', step: 2, at: 100 }], 'a')).toEqual([])
  expect(liveBehind([], 'a')).toEqual([])
  nowEngine(on)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await start($)
  await spoken($, '측정 돌려 줘')
  await doingWith($, 2, { background: true })
  await $.tool.call({ tool: 'Bash', command: 'npm run measure', description: '측정 128판', run_in_background: true } as never)
  await turnEnd($, 'answer', 5_000)
  // the job runs: the step is in progress behind the conversation
  expect(textsOf(await drawnNodes($, ROWS)).filter(one => one.includes('지금 여기'))).toEqual(['진행 중(백그라운드)  ◀ 지금 여기'])
  // the end notice wakes the session: while that turn works, the step is the work of the turn
  await spoken($, NOTICE('bg1', 'completed', 'Background command "측정 128판" completed (exit code 0)'))
  expect(textsOf(await drawnNodes($, ROWS)).filter(one => one.includes('지금 여기'))).toEqual(['진행 중  ◀ 지금 여기'])
  // the turn ends and nobody said the step is done: it is the person's turn, in purple — no longer yellow
  await turnEnd($, 'answer', 2_000)
  const after = await drawnNodes($, ROWS)
  expect(textsOf(after).filter(one => one.includes('지금 여기'))).toEqual(['사용자 차례  ◀ 지금 여기'])
  expect(colourOf(after, '사용자 차례  ◀ 지금 여기')).toEqual([PURPLE])
  expect(textsOf(after).filter(one => one.includes('백그라운드'))).toEqual([])
  expect(String(svgs(after, '2단계 사용자 차례')[0]?.props?.source)).toContain(PURPLE)
})

test('detour T19 도는 배경 일은 단계 하나에만 이어진다 — 그 일이 시작된 때와 가장 가까운 때에 알린 단계', async ($, on) => {
  const MIN = 60_000
  const old4 = { plan: 'a', step: 4, at: 10 * MIN }
  const old5 = { plan: 'a', step: 5, at: 20 * MIN }
  const new11 = { plan: 'b', step: 11, at: 300 * MIN }
  // one job, started right after step 11 of the other plan said it runs behind the conversation: that step owns it
  expect(behindOwners([old4, old5, new11], [300 * MIN + 5_000], 0)).toEqual([new11])
  // the job may start a little before the step says so
  expect(behindOwners([old4, old5, new11], [300 * MIN - 20_000], 0)).toEqual([new11])
  // two jobs, each near its own step; two jobs near one step give that step once
  expect(behindOwners([old4, old5, new11], [20 * MIN + 1_000, 300 * MIN], 0)).toEqual([old5, new11])
  expect(behindOwners([old4, new11], [300 * MIN, 301 * MIN], 0)).toEqual([new11])
  // two steps said so close together and two jobs started beside them: one job each, not both to the nearer step
  const twin = { plan: 'b', step: 12, at: 300 * MIN + 1_000 }
  expect(behindOwners([new11, twin], [300 * MIN + 2_000, 300 * MIN + 3_000], 0)).toEqual([new11, twin])
  expect(behindOwners([new11, twin], [300 * MIN + 2_000], 0)).toEqual([twin])
  // a job that started far from every step that said so belongs to none of them
  expect(behindOwners([old4, old5], [300 * MIN], 0)).toEqual([])
  expect(behindOwners([old4], [10 * MIN + BEHIND_WINDOW_MS], 0)).toEqual([old4])
  expect(behindOwners([old4], [10 * MIN + BEHIND_WINDOW_MS + 1], 0)).toEqual([])
  // work with no start time (an agent, a wake-up) goes to the step that said so last
  expect(behindOwners([old4, old5, new11], [], 1)).toEqual([new11])
  expect(behindOwners([old4, old5, new11], [20 * MIN], 2)).toEqual([old5, new11])
  // nothing runs, or no step said it runs there: nobody owns anything
  expect(behindOwners([old4, new11], [], 0)).toEqual([])
  expect(behindOwners([], [300 * MIN], 1)).toEqual([])
})

test('detour T20 다른 계획의 배경 일 때문에 멈춘 계획의 단계가 노란색이 되지 않는다', async ($, on) => {
  const MIN = 60_000
  // plan a waits for plan b. Step 2 of a said long ago that it runs behind the conversation; now step 2 of b says
  // so and a job starts — the job is b's, so a's step stands still
  const clock = { at: 1_000_000 }
  engine(on, { a: PAY_PAUSED_BUSY(), b: REFUND_FIRST() }, clock)
  jobRuns(on)
  await start($)
  await drawnText($, ROWS)
  await doingWith($, 2, { background: true })
  clock.at += 60 * MIN
  await $.tool.call({ tool: STEP_TOOL, plan: 'b', step: 2, state: 'doing', background: true } as never)
  await startJob($)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  const waiting = await drawnNodes($, ROWS)
  expect(colourOf(waiting, '멈춤 — 먼저 하는 계획이 끝나면 이어서 함')).toEqual([PURPLE])
  expect(textsOf(waiting).filter(one => one.includes('백그라운드'))).toEqual([])
  expect(textsOf(waiting)).toContain('완료 1 · 진행 0 · 멈춤 2 · 막힘 0 · 대기 1 — 단계를 누르면 자세히')
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'b' } as never)
  expect(textsOf(await drawnNodes($, ROWS)).filter(one => one.includes('지금 여기'))).toEqual(['진행 중(백그라운드)  ◀ 지금 여기'])
})

// ── what the pane shows against what is really going on (plan 20261130 pane-shows-real-work) ──

const HOUR_MS = 60 * 60_000
// 2026-11-30 12:00 in Seoul; the pure tests read times in that zone, the pane tests in the machine's own.
const REAL_NOW = Date.UTC(2026, 10, 30, 3, 0)
const SEOUL = 9 * 60
const REFUND_STEPS = ['환불 규칙 — `fa`', '환불 버튼 — `fb`', '환불 금액 계산 — `fc`', '사유 고르기 — `fd`', '알림 — `fe`', '화면 — `ff`', '끝 확인 — `fg`', '시험 서버에 올리는 도구 — `fh`', '금액 글자 줄이기 — `fi`', '목록 숫자 되돌아감 막기 — `fj`', '금액 단위 줄이기 · 결제 성공률 다시 측정 — `fk`']
const ADDED_FOUR = ['- **2026-11-29 추가** — 7단계 뒤에 새 단계', '- **2026-11-29 추가** — 8단계 뒤에 새 단계', '- **2026-11-29 추가** — 9단계 뒤에 새 단계', '- **2026-11-29 추가** — 10단계 뒤에 새 단계']
const withLog = (file: { planText: string; testsText: string }, lines: readonly string[]) => ({ ...file, planText: `${file.planText}\n## 변경 이력\n\n${lines.join('\n')}\n` })
const REFUND = (lines: readonly string[] = ADDED_FOUR) => withLog(plan({ title: '환불 버튼', status: 'in_progress', steps: REFUND_STEPS }), lines)
const sig = (step: number, state: 'doing' | 'done' | 'blocked', at: number, note = '', slug = 'a') => ({ plan: slug, step, state, note, at })
// A step blocked two days ago, four steps done since, a step started 17 hours ago and the last one 3 hours ago.
const QUIET_SIGNALS = [
  sig(1, 'done', REAL_NOW - 50 * HOUR_MS),
  sig(2, 'done', REAL_NOW - 49 * HOUR_MS),
  sig(3, 'blocked', REAL_NOW - 48 * HOUR_MS, '금액이 맞지 않음'),
  ...[4, 5, 6, 7].map(step => sig(step, 'done', REAL_NOW - 24 * HOUR_MS)),
  sig(8, 'doing', REAL_NOW - 17 * HOUR_MS, '도구 만듦'),
  sig(11, 'doing', REAL_NOW - 3 * HOUR_MS, '밤샘 측정 1~3구간 끝'),
]
const refundPlan = (signals: readonly ReturnType<typeof sig>[], lines: readonly string[] = ADDED_FOUR) => mergeMarks(parsePlan({ slug: 'a', ...REFUND(lines) }), signals)
const staleOf = (signals: readonly ReturnType<typeof sig>[], behind: readonly number[] = [], lines: readonly string[] = ADDED_FOUR, now = REAL_NOW) =>
  staleStepsOf({ plan: refundPlan(signals, lines), signals, notes: progressNotes(REFUND(lines).planText), now, offsetMinutes: SEOUL, behind })

test('real-work T1 진행 줄에서 단계마다 마지막 표시 · 날 · 메모를 읽는다', async () => {
  const text = '# 계획\n\n## 변경 이력\n\n- **2026-11-29 진행** — 3단계 시작: 금액 계산 측정 중\n- **2026-11-29 진행** — 2단계 끝: 버튼 넣음\n- **2026-11-30 진행** — 3단계 시작: 밤샘 측정 1~3구간 끝\n- **2026-11-30 추가** — 3단계 뒤에 새 단계\n'
  const notes = progressNotes(text)
  expect(notes.get(3)).toEqual({ mark: 'doing', day: '11-30', note: '밤샘 측정 1~3구간 끝' })
  expect(notes.get(2)).toEqual({ mark: 'done', day: '11-29', note: '버튼 넣음' })
  expect(notes.size).toBe(2)
  expect(progressNotes('# 계획\n').size).toBe(0)
})

test('real-work T2 소식이 끊긴 채 뒤 단계가 나아간 단계가 확인 필요로 가려진다', async () => {
  expect(staleOf(QUIET_SIGNALS, [11])).toEqual([
    { step: 3, mark: 'blocked', at: REAL_NOW - 48 * HOUR_MS, day: '11-28', isLaterDone: true },
    { step: 8, mark: 'doing', at: REAL_NOW - 17 * HOUR_MS, day: '11-29', isLaterDone: false },
  ])
  // a progress line alone: an earlier day, and a later step's line on a later day
  const lines = ['- **2026-11-28 진행** — 3단계 시작: 금액 계산', '- **2026-11-29 진행** — 5단계 끝: 알림 넣음']
  expect(staleOf([], [], lines)).toEqual([{ step: 3, mark: 'doing', at: null, day: '11-28', isLaterDone: true }])
})

test('real-work T3 확인 필요가 아닌 경우는 가려지지 않는다', async () => {
  // (가) started 30 minutes ago, a later step heard of since
  expect(staleOf([sig(3, 'doing', REAL_NOW - HOUR_MS / 2), sig(5, 'doing', REAL_NOW - 60_000)])).toEqual([])
  // (나) started 5 hours ago, nothing heard of any later step
  expect(staleOf([sig(3, 'doing', REAL_NOW - 5 * HOUR_MS)])).toEqual([])
  // a later step that was reported before this one started says nothing (work out of order)
  expect(staleOf([sig(5, 'done', REAL_NOW - 9 * HOUR_MS), sig(4, 'doing', REAL_NOW - 5 * HOUR_MS)])).toEqual([])
  // (다) quiet for 5 hours while a later step moved on, but its own work runs behind the conversation
  expect(staleOf([sig(3, 'doing', REAL_NOW - 5 * HOUR_MS), sig(5, 'doing', REAL_NOW - HOUR_MS)], [3])).toEqual([])
  // (라) no signal at all
  expect(staleOf([], [], [])).toEqual([])
  // a progress line of today is not judged: only its day is known
  expect(staleOf([], [], ['- **2026-11-30 진행** — 3단계 시작: 금액 계산', '- **2026-11-30 진행** — 5단계 끝: 알림'])).toEqual([])
})

test('real-work T4 단계 상태에 확인 필요가 들어가고 다른 상태는 그대로다', async () => {
  const merged = refundPlan(QUIET_SIGNALS)
  const states = (stale: readonly number[]) => deriveStages(merged, stale).stages.map(stage => stage.state)
  expect(states([3, 8])).toEqual(['done', 'done', 'unsure', 'done', 'done', 'done', 'done', 'unsure', 'waiting', 'waiting', 'doing'])
  expect(states([])).toEqual(['done', 'done', 'blocked', 'done', 'done', 'done', 'done', 'doing', 'waiting', 'waiting', 'doing'])
  expect(deriveStages(merged)).toEqual(deriveStages(merged, []))
  // a step that is not reported open is never one to confirm, whatever the list says
  expect(states([1, 9])).toEqual(states([]))
  expect(countLine(deriveStages(merged, [3, 8]).stages, [])).toBe('완료 6 · 진행 1 · 확인 필요 2 · 막힘 0 · 대기 2 — 단계를 누르면 자세히')
})

test('real-work T5 줄 아래 글에 시각과 메모가 실린다', async () => {
  const now = Date.UTC(2026, 10, 30, 0, 48)
  const line = (over: Partial<Parameters<typeof stepNowLine>[0]>) => stepNowLine({ word: '진행 중', state: 'doing', note: '', at: null, day: '', now, offsetMinutes: SEOUL, ...over })
  expect(line({ at: Date.UTC(2026, 10, 29, 21, 7), note: '밤샘 측정 1~3구간 끝' })).toBe('진행 중 · 06:07 · 밤샘 측정 1~3구간 끝')
  expect(line({ at: now - 20 * 60_000 })).toBe('진행 중 · 09:28')
  // a signal that has just come writes no time, and a step with nothing heard keeps its word
  expect(line({ at: now - 5_000, note: '시작함' })).toBe('진행 중 · 시작함')
  expect(line({})).toBe('진행 중')
  expect(line({ word: '진행 중(백그라운드)', at: now - 2 * HOUR_MS })).toBe('진행 중(백그라운드) · 07:48')
  expect(line({ day: '11-30', note: '금액 계산' })).toBe('진행 중 · 11-30 · 금액 계산')
  const blocked = { step: 3, mark: 'blocked' as const, at: Date.UTC(2026, 10, 28, 10, 39), day: '11-28', isLaterDone: true }
  expect(line({ state: 'unsure', word: '확인 필요', stale: blocked })).toBe('확인 필요 — 11-28 19:39 막힘 신호 뒤 소식 없음 · 뒤 단계는 끝남')
  expect(line({ state: 'unsure', word: '확인 필요', stale: { ...blocked, isLaterDone: false } })).toBe('확인 필요 — 11-28 19:39 막힘 신호 뒤 소식 없음')
  expect(line({ state: 'unsure', word: '확인 필요', stale: { step: 8, mark: 'doing', at: Date.UTC(2026, 10, 29, 7, 10), day: '11-29', isLaterDone: false } })).toBe('확인 필요 — 어제 16:10 시작 신호 뒤 끝 신호 없음')
  expect(line({ state: 'unsure', word: '확인 필요', stale: { step: 3, mark: 'doing', at: null, day: '11-28', isLaterDone: true } })).toBe('확인 필요 — 11-28 시작 신호 뒤 끝 신호 없음')
  expect(line({ state: 'waiting', word: '대기', note: '메모', at: now - HOUR_MS })).toBe('대기')
  expect([agoWords(59 * 60_000), agoWords(HOUR_MS), agoWords(3 * HOUR_MS + 41 * 60_000), agoWords(50 * HOUR_MS)]).toEqual(['', '1시간 전', '3시간 41분 전', '2일 전'])
})

test('real-work T6 이력의 붙임 줄로 원래 단계와 붙은 단계가 갈린다', async () => {
  const text = REFUND().planText
  expect(addedSplitOf(text, 11)).toEqual({ original: 7, added: 4 })
  expect(splitWords({ original: 7, added: 4 }, deriveStages(refundPlan(QUIET_SIGNALS), [3, 8]).stages)).toBe('여기까지 원래 계획 (7단계 중 6 끝) · 아래는 뒤에 붙은 일 4개')
  expect(addedSplitOf(REFUND([]).planText, 11)).toBeNull()
  expect(addedSplitOf('# 계획\n', 11)).toBeNull()
  // a step put in the middle is part of the plan as written
  expect(addedSplitOf(REFUND(['- **2026-11-29 추가** — 3단계 뒤에 새 단계']).planText, 11)).toBeNull()
  // two steps added after the same step: only the one at the end counts
  expect(addedSplitOf(REFUND(['- **2026-11-29 추가** — 10단계 뒤에 새 단계', '- **2026-11-29 추가** — 10단계 뒤에 새 단계']).planText, 11)).toEqual({ original: 10, added: 1 })
})

const FOUR_PLANS = () =>
  parsePlans([
    { slug: 'a', ...plan({ title: '주문 목록 빠르게', status: 'in_progress', steps: ['x', 'y'] }) },
    { slug: 'b', ...REFUND() },
    { slug: 'c', ...plan({ title: '영수증 새 모양', status: 'testing', steps: ['x'] }) },
    { slug: 'd', ...plan({ title: '결제 수단 추가', status: 'paused', steps: ['x'] }) },
  ])

test('real-work T7 가장 새 신호를 받은 열린 계획이 지금 하는 계획이 된다', async () => {
  const signals = [sig(1, 'doing', 100, '', 'a'), sig(11, 'doing', 300, '', 'b'), sig(10, 'done', 400, '', 'b'), sig(1, 'doing', 900, '', 'd')]
  // the paused plan's signal is passed over; the step is the one last said to be started
  expect(currentPlanOf(FOUR_PLANS(), signals)).toEqual({ slug: 'b', title: '환불 버튼', step: 11, at: 400 })
  expect(currentPlanOf(FOUR_PLANS(), [])).toBeNull()
  expect(currentPlanOf(FOUR_PLANS(), [sig(1, 'done', 500, '', 'gone'), sig(1, 'done', 100, '', 'c')])).toEqual({ slug: 'c', title: '영수증 새 모양', step: 1, at: 100 })
})

test('real-work T8 띠의 값과 가기 버튼을 보일지가 정해진다', async () => {
  const now = Date.UTC(2026, 10, 30, 0, 48)
  const current = { slug: 'b', title: '환불 버튼', step: 11, at: Date.UTC(2026, 10, 29, 21, 7) }
  expect(nowBarOf(current, 'a', now, SEOUL)).toEqual({ slug: 'b', label: '지금 하는 계획', title: '환불 버튼', line: '11단계 · 마지막 신호 06:07 (3시간 41분 전)', canJump: true })
  // a signal older than 12 hours: the last plan that was worked on, not the one being worked on
  expect(nowBarOf({ ...current, at: now - 13 * 60 * 60_000 }, 'a', now, SEOUL)?.label).toBe('마지막으로 하던 계획')
  expect(nowBarOf(current, 'b', now, SEOUL)?.canJump).toBe(false)
  expect(nowBarOf({ ...current, at: now - 60_000 }, 'b', now, SEOUL)?.line).toBe('11단계 · 마지막 신호 09:47')
  expect(nowBarOf(null, 'a', now, SEOUL)).toBeNull()
  expect(nowDotSvg(true)).toContain('@keyframes')
  expect(nowDotSvg(false)).not.toContain('@keyframes')
})

test('real-work T9 상자의 순서와 글이 정해진다', async () => {
  const mixed = parsePlans([
    { slug: 'p', ...plan({ title: '계획만 있는 일', status: 'planned', steps: ['x'] }) },
    { slug: 'd', ...plan({ title: '결제 수단 추가', status: 'paused', steps: ['x'] }) },
    { slug: 'c', ...plan({ title: '영수증 새 모양', status: 'testing', steps: ['x'] }) },
    { slug: 'a', ...plan({ title: '주문 목록 빠르게', status: 'in_progress', steps: ['x'] }) },
    { slug: 'e', ...plan({ title: '알림 묶기', status: 'in_progress', steps: ['x'] }) },
    { slug: 'b', ...REFUND() },
  ])
  // none of these plans has a day to read, so they keep the order of the list; each line starts with its state
  expect(pickerOptions(mixed, 'p', 'b')).toEqual([
    { value: 'e', label: '[진행중] 알림 묶기' },
    { value: 'b', label: '[지금] 환불 버튼' },
    { value: 'a', label: '[진행중] 주문 목록 빠르게' },
    { value: 'd', label: '[대기] 결제 수단 추가' },
    { value: 'c', label: '[진행중] 영수증 새 모양' },
    { value: 'p', label: '[대기] 계획만 있는 일' },
  ])
  // the plan being worked on is not lifted to the top: with none, the order is the same
  expect(pickerOptions(mixed, 'p', null).map(one => one.value)).toEqual(['e', 'b', 'a', 'd', 'c', 'p'])
})

// The pane of a project whose plan went quiet as QUIET_SIGNALS says, drawn at REAL_NOW in the machine's own zone.
const quietProject = async ($: Engine, on: On, settings?: string) => {
  const kit = engine(on, { a: REFUND(), b: plan({ title: '주문 목록 빠르게', status: 'in_progress', steps: ['x — `fx`', 'y — `fy`'] }) })
  if (settings) withProject(kit, { settings })
  for (const one of QUIET_SIGNALS) {
    kit.clock.at = one.at
    if (one === QUIET_SIGNALS[0]) await start($)
    await signal($, one.step, one.state, one.note || undefined)
  }
  kit.clock.at = REAL_NOW
  await start($)

  return kit
}
const machineZone = -new Date(REAL_NOW).getTimezoneOffset()
const whenAt = (hoursAgo: number) => whenWords(REAL_NOW - hoursAgo * HOUR_MS, REAL_NOW, machineZone)
const optionsOf = (nodes: readonly Drawn[]) => (keyed(nodes, 'Select', 'plan')[0]?.props as { options?: { value: string; label: string }[] } | undefined)?.options ?? []

test('real-work T10 창에 띠 · 버튼 · 확인 필요 줄 · 가르는 줄이 그려진다', async ($, on) => {
  await quietProject($, on)
  await drawnText($, ROWS)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  const own = await drawnNodes($, ROWS)
  const texts = textsOf(own)
  expect(texts).toContain('지금 하는 계획 · 환불 버튼')
  expect(texts).toContain(`11단계 · 마지막 신호 ${whenAt(3)} (3시간 전)`)
  expect(buttons(own, 'now-bar-go')).toEqual([])
  expect(texts).toContain(`확인 필요 — ${whenAt(48)} 막힘 신호 뒤 소식 없음 · 뒤 단계는 끝남`)
  expect(texts).toContain(`확인 필요 — ${whenAt(17)} 시작 신호 뒤 끝 신호 없음`)
  expect(texts).toContain('여기까지 원래 계획 (7단계 중 6 끝) · 아래는 뒤에 붙은 일 4개')
  expect(texts).toContain(`진행 중 · ${whenAt(3)} · 밤샘 측정 1~3구간 끝  ◀ 지금 여기`)
  expect(texts).toContain('완료 6 · 진행 1 · 확인 필요 2 · 막힘 0 · 대기 2 — 단계를 누르면 자세히')
  expect(texts.filter(one => one.startsWith('막힌 작업'))).toEqual([])
  expect(optionsOf(own)).toEqual([
    { value: 'b', label: '[진행중] 주문 목록 빠르게' },
    { value: 'a', label: '[지금] 환불 버튼' },
  ])
  // another plan in view: the band stays, with the button that goes to the plan being worked on
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'b' } as never)
  const other = await drawnNodes($, ROWS)
  expect(textsOf(other)).toContain('지금 하는 계획 · 환불 버튼')
  expect(buttons(other, 'now-bar-go')).toEqual([['now-bar-go', '이 계획으로 가기']])
  expect(textsOf(other).filter(one => one.startsWith('확인 필요') || one.startsWith('여기까지 원래 계획'))).toEqual([])
})

test('real-work T11 가기 버튼을 누르면 창이 그 계획으로 옮겨 간다', async ($, on) => {
  await quietProject($, on)
  await drawnText($)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'b' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'now-bar-go' })
  await settle()
  const moved = await drawnNodes($)
  expect(keyed(moved, 'Select', 'plan')[0]?.props?.value).toBe('a')
  expect(buttons(moved, 'now-bar-go')).toEqual([])
  expect(textsOf(moved)).toContain('여기까지 원래 계획 (7단계 중 6 끝) · 아래는 뒤에 붙은 일 4개')
  await ui.unmount()
})

test('real-work T12 어긋남이 없는 창은 전과 같다', async ($, on) => {
  // no signal at all: no band, and the picker says each plan's state in words
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }), b: plan({ title: 'q', status: 'planned', steps: ['x'] }) })
  await start($)
  const quiet = await drawnNodes($)
  expect(boxes(quiet, 'now-bar')).toEqual([])
  expect(optionsOf(quiet)).toEqual([
    { value: 'a', label: '[진행중] p' },
    { value: 'b', label: '[대기] q' },
  ])
  // signals that came in time, and no step added: the band, but no line to confirm and no dividing line
  await signal($, 1, 'done')
  await signal($, 2, 'doing')
  const timely = await drawnNodes($)
  expect(boxes(timely, 'now-bar')).toHaveLength(1)
  expect(textsOf(timely).filter(one => one.includes('확인 필요') || one.startsWith('여기까지 원래 계획'))).toEqual([])
  expect(textsOf(timely)).toContain('완료 1 · 진행 1 · 막힘 0 · 대기 3 — 단계를 누르면 자세히')
})

test('real-work T13 거절 전에 계획을 다시 읽어, 방금 붙은 단계의 신호를 받는다', async ($, on) => {
  const eight = REFUND_STEPS.slice(0, 8)
  const files = { a: plan({ title: '환불 버튼', status: 'in_progress', steps: eight }) }
  engine(on, files)
  await start($)
  expect((await signal($, 9, 'doing')).deny).toBe('단계는 1~8 입니다 (받은 값: 9) — 방금 붙인 단계라면 계획에 단계를 먼저 붙인 뒤 보내세요')
  // the step is added to the plan file; the pane has not read it again
  files.a = plan({ title: '환불 버튼', status: 'in_progress', steps: REFUND_STEPS.slice(0, 9) })
  const taken = await signal($, 9, 'done')
  expect(taken.deny).toBeUndefined()
  expect(String(taken.result).startsWith('기록함: a 9단계 끝')).toBe(true)
  expect((await signal($, 12, 'doing')).deny).toContain('계획에 단계를 먼저 붙인 뒤 보내세요')
  expect([needsReread('단계는 1~8 입니다 (받은 값: 9)'), needsReread('그런 진행 중 계획이 없습니다: x — 진행 중: 없음'), needsReread('막힘에는 이유(note)가 필요합니다'), needsReread('모든 단계가 이미 끝났습니다')]).toEqual([true, true, false, false])
  expect(rangeHint('막힘에는 이유(note)가 필요합니다')).toBe('막힘에는 이유(note)가 필요합니다')
})

test('real-work T14 확인 필요 단계가 Claude 에게 한 줄로 실린다', async ($, on) => {
  const two = staleNoticeText([{ slug: 'a', steps: staleOf(QUIET_SIGNALS) }, { slug: 'b', steps: [] }])
  expect(two).toContain('a step 3 (last said: blocked), a step 8 (last said: doing)')
  expect(two).toContain(STEP_TOOL)
  expect(staleNoticeText([{ slug: 'a', steps: [] }])).toBeNull()
  const seven = staleNoticeText([{ slug: 'a', steps: [1, 2, 3, 4, 5, 6, 7].map(step => ({ step, mark: 'doing' as const, at: 0, day: '', isLaterDone: false })) }])
  expect(seven).toContain('a step 5 (last said: doing) and 2 more.')
  expect(seven).not.toContain('step 6')

  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'base', scope: 'shared' as const }] }))
  await quietProject($, on)
  const composed = await $.prompt.compose(COMPOSE)
  const added = composed.sections.find(section => section.id === 'scv-dashboard:steps-to-confirm')
  expect(added?.scope).toBe('session')
  expect(added?.text).toBe(two)
})

test('real-work T14 (없을 때) 확인 필요 단계가 없으면 그 줄이 실리지 않는다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'base', scope: 'shared' as const }] }))
  await start($)
  await signal($, 1, 'doing')
  const composed = await $.prompt.compose(COMPOSE)
  expect(composed.sections.map(section => section.id)).toContain('scv-dashboard:step-signal')
  expect(composed.sections.map(section => section.id)).not.toContain('scv-dashboard:steps-to-confirm')
})

const realWorkIn =
  (settings: string, words: readonly string[]): TestBody =>
  async ($, on) => {
    await quietProject($, on, settings)
    await drawnText($, ROWS)
    await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
    const own = await drawnText($, ROWS)
    await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'b' } as never)
    const drawn = `${own}\n${await drawnText($, ROWS)}`
    for (const word of words) expect(drawn).toContain(word)
    // what the pane itself wrote for these is nowhere left in Korean (a step's own note stays as the person's words)
    for (const korean of ['확인 필요', '지금 하는 계획', '이 계획으로 가기', '마지막 신호', '원래 계획', '붙은 일', '진행 중', '계획만', '지금 하는 중', '[지금]', '[진행중]', '[대기]', '[완료]', '신호 뒤', '시간 전']) expect(drawn).not.toContain(korean)
  }

test(
  'real-work T15 영어로 볼 때 새 글이 영어로 보인다',
  realWorkIn(EN, [
    'Plan being worked on · 환불 버튼',
    'Step 11 · last signal ',
    '(3h ago)',
    'Go to this plan',
    '[Now] 환불 버튼',
    '[In progress] 주문 목록 빠르게',
    'To confirm — no word since it said blocked (',
    ') · later steps are done',
    'To confirm — no end signal since it started (',
    'The plan as written ends here (6 of 7 steps done) · below: 4 steps added later',
    'In progress · ',
    '  ◀ you are here',
    'Done 6 · In progress 1 · To confirm 2 · Blocked 0 · Waiting 2 — press a step for details',
  ]),
)

test(
  'real-work T15 일본어로 볼 때 새 글이 일본어로 보인다',
  realWorkIn(JA, [
    'いま進めている計画 · 환불 버튼',
    'ステップ 11 · 最後の合図 ',
    '(3時間前)',
    'この計画へ移動',
    '[作業中] 환불 버튼',
    '[進行中] 주문 목록 빠르게',
    '要確認 — 停止の合図 (',
    ') から音沙汰なし · 後のステップは完了',
    '要確認 — 開始の合図 (',
    'ここまでが元の計画 (7 ステップ中 6 完了) · 以下は後から追加された 4 件',
    '完了 6 · 進行 1 · 要確認 2 · 停止 0 · 待機 2 — ステップを押すと詳細',
  ]),
)

// ── after pane 0.10.0: the gear card — the runs that wait · a gear's flow as it runs · removal · the fold ─────────
import {
  FLOW_COLOR,
  FLOW_GLYPH,
  MIRROR_ACTS_RUNS,
  RUN_KEEP_MS,
  failedOf,
  flowFrame,
  flowLines,
  flowMoves,
  flowNowLine,
  flowStates,
  flowText,
  freshRuns,
  gearActsOf,
  gearDropArgv,
  gearFlowOf,
  gearFoldLine,
  gearRemoveArgv,
  gearRunOf,
  gearRunRows,
  gearSaid,
  gearUsers,
  goOnLines,
  parseRunSteps,
  removeAsk,
  stopOfRun,
  stoppedAgo,
  waitNoticeLines,
  waitRows,
} from './model'
import type { FlowEnd, FlowStep } from './model'
import type { GearRunFile } from '../types'

// a clock late enough for stop times that SCV writes in seconds
const FLOW_NOW = 1_800_000_000_000
const FLOW_INDEX = [
  'build\ttooth\teffect\tnone\tbundle\t결과물을 만든다\t',
  'verify\ttooth\tpure\tbundle\tbundle\t결과물을 검사한다\t',
  'swap\ttooth\toutward\tbundle\turl\t서버의 판을 바꾼다\t',
  'check-url\ttooth\tpure\turl\turl\t주소가 열리는지 본다\t',
  'sample-deploy\tgear\tjudge\tserver\turl\t지금 폴더를 시험 서버에 올린다\t시험 서버 올리기',
  'lower-number\tgear\tpure\tnumber\tnumber\t숫자 낮추기\t숫자 낮춤',
  'pre-release\tgear\teffect\tnone\tverdict\t내보내기 전 검사\t내보내기 검사',
].join('\n')
const DEPLOY_GEAR = 'flow: build | verify | @ | swap | check-url\nin: server\nout: url\n\n# sample-deploy\nflow: 본문의 줄은 흐름이 아니다\n'
const DEPLOY_STEPS = 'tooth\tbuild\ntooth\tverify\ntext\tsample-deploy\ntooth\tswap\ntooth\tcheck-url\n'
const CHECK_STEPS = 'tooth\tbuild\ntooth\tverify\ntooth\tcheck-url\n'
// the usage lines at the top of a gear script that has the newer sub-commands
const NEW_GEAR_SH = ['#!/usr/bin/env bash', '#   gear.sh list', '#   gear.sh runs                         멈췄거나 돌고 있는 실행', '#   gear.sh drop <표>                     멈춘 실행을 버린다', '#   gear.sh remove <이름>                 기어 하나를 지운다', '#   gear.sh set-confirm <이름> ask|none   밖으로 나갈 때 묻는지 정한다', 'set -uo pipefail', ''].join('\n')
const OLD_GEAR_SH = ['#!/usr/bin/env bash', '#   gear.sh list', '#   gear.sh confirm --question <글> --answer <글>', 'set -uo pipefail', 'drop() { :; }', ''].join('\n')
type FlowKit = ReturnType<typeof engine>
const RUN_DIRS = 'scv/journal/.gear-run'
// a project with three gears whose flows can be read, and an installed SCV (a newer one unless told otherwise)
const flowKit = (on: On, opts: { isNewCore?: boolean; isClockMocked?: boolean; settings?: string; index?: string } = {}) => {
  const kit = engine(on, {}, { at: FLOW_NOW }, {}, opts.isClockMocked ?? false)
  withProject(kit, { index: opts.index ?? FLOW_INDEX, ...(opts.settings ? { settings: opts.settings } : {}) })
  kit.extra['scv/gears/sample-deploy/GEAR.md'] = DEPLOY_GEAR
  kit.extra['scv/gears/lower-number/GEAR.md'] = 'flow: verify\n\n# lower-number\n'
  kit.extra['scv/gears/pre-release/GEAR.md'] = 'flow: build | verify | check-url\n\n# pre-release\n'
  kit.extra[`${CORE_DIR}/scripts/gear.sh`] = opts.isNewCore === false ? OLD_GEAR_SH : NEW_GEAR_SH
  kit.asks['pre-release'] = 'GEAR_ASK: pre-release\nnone\n'
  kit.asks['lower-number'] = 'GEAR_ASK: lower-number\nnone\n'
  // SCV deletes a run's folder when it drops the run or writes its refusal down, and a gear's line in the index
  // when it removes the gear: what the kit lists and reads follows the commands the pane ran
  // (a command that ended with an error deleted nothing: how each command ended is noted when the kit next looks)
  const held = { runs: [] as string[], index: opts.index ?? FLOW_INDEX, seen: 0, gone: [] as string[] }
  const follow = () => {
    for (const call of kit.gearCalls.slice(held.seen)) {
      const dropped = /^run drop ([0-9a-f]{8})$/.exec(call)?.[1] ?? (call.endsWith('--answer 실행하지 않음') ? /\[기어 확인 ([0-9a-f]{8}):/.exec(call)?.[1] : undefined)
      const removed = /^run remove (\S+)$/.exec(call)?.[1]
      if (kit.procEnd.exitCode === 0) held.gone.push(...[dropped, removed].flatMap(one => (one ? [one] : [])))
    }
    held.seen = kit.gearCalls.length
  }
  Object.defineProperty(kit.extraDirs, RUN_DIRS, {
    configurable: true,
    enumerable: true,
    get: () => (follow(), held.runs.filter(token => !held.gone.includes(token))),
    set: (next: string[]) => void (held.runs = next),
  })
  Object.defineProperty(kit.extra, 'scv/gears/INDEX.tsv', {
    configurable: true,
    enumerable: true,
    get: () => (follow(), held.index.split('\n').filter(line => !held.gone.includes(line.split('\t')[0] ?? '')).join('\n')),
    set: (next: string) => void (held.index = next),
  })

  return kit
}
// a run's state folder, as SCV keeps it (a file a run does not have is left out)
const runFolder = (kit: FlowKit, token: string, files: Record<string, string>) => {
  kit.extraDirs[RUN_DIRS] = [...(kit.extraDirs[RUN_DIRS] ?? []).filter(one => one !== token), token]
  for (const [name, text] of Object.entries(files)) kit.extra[`.gear-run/${token}/${name}`] = text
}
const noRunFolder = (kit: FlowKit, token: string) => {
  kit.extraDirs[RUN_DIRS] = (kit.extraDirs[RUN_DIRS] ?? []).filter(one => one !== token)
  for (const key of Object.keys(kit.extra)) if (key.startsWith(`.gear-run/${token}/`)) delete kit.extra[key]
}
// a stop time `ms` before the test's clock, as SCV writes it (seconds, a line end)
const stoppedBefore = (ms: number, now = FLOW_NOW) => `${Math.floor((now - ms) / 1000)}\n`
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const waitingAt = (step: number, agoMs: number | null, steps = DEPLOY_STEPS, name = 'sample-deploy', now = FLOW_NOW) => ({
  name: `${name}\n`,
  steps,
  at: String(step),
  kind: 'confirm',
  wait: String(step),
  ...(agoMs === null ? {} : { since: stoppedBefore(agoMs, now) }),
})
const fileOf = (token: string, files: Record<string, string>, more: Partial<GearRunFile> = {}): GearRunFile => ({
  token,
  name: files.name ?? null,
  steps: files.steps ?? null,
  at: files.at ?? null,
  kind: files.kind ?? null,
  wait: files.wait ?? null,
  since: files.since ?? null,
  ...more,
})
type DrawnNode = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
const nodesOf = (tree: unknown): DrawnNode[] =>
  Array.isArray(tree) ? tree.flatMap(nodesOf) : tree && typeof tree === 'object' ? [tree as DrawnNode, ...nodesOf((tree as DrawnNode).children ?? [])] : []
const wordsIn = (node: unknown): string =>
  typeof node === 'string' ? node : Array.isArray(node) ? node.map(wordsIn).join('') : node && typeof node === 'object' ? wordsIn((node as DrawnNode).children ?? []) : ''
const keyedNodes = (nodes: readonly DrawnNode[], start: string) => nodes.filter(node => typeof node.props?.key === 'string' && node.props.key.startsWith(start))
// the flow row as drawn: each tooth's cell (its three texts, its frame's colour, whether it is lit) and each line between two
const drawnFlow = async ($: Engine) => {
  const nodes = nodesOf(await $.ui.render({ ...PANE, surface: 'desktop' } as never))

  return {
    cells: keyedNodes(nodes, 'gear-tooth-').map(node => {
      const [glyph, name, mark] = (node.children ?? []).map(wordsIn)

      const color = ((node.children ?? [])[0] as DrawnNode | undefined)?.props?.color

      return { glyph, name, mark, color, frame: node.props?.borderColor, isLit: node.props?.backgroundColor !== undefined }
    }),
    links: keyedNodes(nodes, 'gear-link-').map(wordsIn),
    lines: keyedNodes(nodes, 'gear-flow-').length,
  }
}
const stepsIn = (states: readonly FlowStep['state'][]): FlowStep[] =>
  flowStates(gearFlowOf(FLOW_INDEX, DEPLOY_GEAR, 'sample-deploy'), null, null).map((step, i) => ({ ...step, state: states[i] ?? 'waiting' }))
const RUNNING_AT_3: FlowStep['state'][] = ['done', 'done', 'running', 'waiting', 'waiting']
const endedRun = (over: Partial<FlowEnd>): FlowEnd => ({ exitCode: 0, isStopped: false, isLost: false, at: null, failedAt: null, tookMs: 0, ...over })

test('gear-pane T14 순수부 — 실행 폴더의 글이 실행 줄이 되고, 확인을 기다리는 줄만 남고, 알림 줄이 어느 기어 · 몇 단계 · 언제를 말한다', () => {
  const files = [
    fileOf('bbbb0002', waitingAt(2, 3 * HOUR, CHECK_STEPS, 'pre-release')),
    fileOf('aaaa0001', waitingAt(4, 12 * MINUTE)),
    fileOf('cccc0003', { name: 'sample-deploy\n', steps: DEPLOY_STEPS, at: '3', kind: 'handoff', wait: '3', since: stoppedBefore(MINUTE) }),
    fileOf('dddd0004', { name: 'lower-number\n', steps: 'tooth\tverify\n', at: '1' }, { atMs: FLOW_NOW - 4000 }),
    // not runs: a folder that is no token, an empty one, one that runs but names no gear, one whose name could not be a gear's
    fileOf('notes', { name: 'x\n' }),
    fileOf('eeee0005', {}),
    fileOf('eeee0006', { at: '1' }),
    fileOf('ffff0006', { name: '../x\n', kind: 'confirm', wait: '1' }),
  ]
  const rows = gearRunRows(files)
  expect(rows.map(row => `${row.token} ${row.gear} ${row.kind} ${row.wait ?? '-'} ${row.at ?? '-'} ${row.steps.length}`)).toEqual([
    'aaaa0001 sample-deploy confirm 4 4 5',
    'bbbb0002 pre-release confirm 2 2 3',
    'cccc0003 sample-deploy handoff 3 3 5',
    'dddd0004 lower-number run - 1 1',
  ])
  expect(rows[0]?.since).toBe(FLOW_NOW - 12 * MINUTE)
  expect(rows[3]?.since).toBe(null)
  expect(rows[3]?.stepAt).toBe(FLOW_NOW - 4000)
  expect(gearRunRows(null)).toEqual([])
  expect(parseRunSteps(DEPLOY_STEPS).map(step => `${step.kind}:${step.name}`)).toEqual(['tooth:build', 'tooth:verify', 'text:sample-deploy', 'tooth:swap', 'tooth:check-url'])
  expect(parseRunSteps('error\tx — 흐름이 너무 깊다\ntooth\t../x\n')).toEqual([])

  // only the runs that wait before a step that reaches outside, the newest stop first
  const waits = waitRows(rows, FLOW_NOW)
  expect(waits.map(row => row.token)).toEqual(['aaaa0001', 'bbbb0002'])
  expect(waitNoticeLines(waits, FLOW_NOW)).toEqual([
    { token: 'aaaa0001', gear: 'sample-deploy', step: 4, text: 'sample-deploy · 4단계 앞 · 12분 전' },
    { token: 'bbbb0002', gear: 'pre-release', step: 2, text: 'pre-release · 2단계 앞 · 3시간 전' },
  ])
  expect([20_000, 59 * MINUTE, HOUR, 3 * HOUR + 20 * MINUTE].map(stoppedAgo)).toEqual(['방금', '59분 전', '1시간 전', '3시간 20분 전'])
  // a waiting run that wrote no time is shown without one; one of an SCV older still — no gear name, no step — is counted too
  expect(waitNoticeLines(waitRows(gearRunRows([fileOf('aaaa0001', waitingAt(4, null))]), FLOW_NOW), FLOW_NOW).map(line => line.text)).toEqual(['sample-deploy · 4단계 앞'])
  expect(waitNoticeLines(waitRows(gearRunRows([fileOf('aaaa0001', { kind: 'confirm\n' })]), FLOW_NOW), FLOW_NOW)).toEqual([{ token: 'aaaa0001', gear: '', step: null, text: '이름 없는 기어' }])
})

test('gear-pane T15 순수부 — 하루가 넘은 멈춤은 세지 않는다: 멈춘 때로, 그 값이 없으면 폴더가 바뀐 때로', () => {
  const day = RUN_KEEP_MS
  const at = (agoMs: number | null, more: Partial<GearRunFile> = {}) => gearRunRows([fileOf('aaaa0001', waitingAt(4, agoMs), more)])
  expect(day).toBe(24 * HOUR)
  expect(waitRows(at(day - MINUTE), FLOW_NOW)).toHaveLength(1)
  expect(waitRows(at(day + MINUTE), FLOW_NOW)).toHaveLength(0)
  expect(waitRows(at(5 * day), FLOW_NOW)).toHaveLength(0)
  // a run of an older SCV wrote no stop time: its folder's own change time says how old it is
  expect(waitRows(at(null, { dirMs: FLOW_NOW - 5 * day }), FLOW_NOW)).toHaveLength(0)
  expect(waitRows(at(null, { dirMs: FLOW_NOW - HOUR }), FLOW_NOW)).toHaveLength(1)
  expect(waitRows(at(null), FLOW_NOW)).toHaveLength(1)
  // a run that is running is never left out, however long its step takes
  const running = gearRunRows([fileOf('bbbb0002', { name: 'pre-release\n', steps: CHECK_STEPS, at: '2' }, { atMs: FLOW_NOW - 3 * day, dirMs: FLOW_NOW - 3 * day })])
  expect(freshRuns(running, FLOW_NOW)).toHaveLength(1)
  // a stop at a judgment step is left out after a day too, and is never among the waiting ones
  const judged = gearRunRows([fileOf('cccc0003', { name: 'sample-deploy\n', steps: DEPLOY_STEPS, kind: 'handoff', wait: '3', since: stoppedBefore(2 * day) })])
  expect(freshRuns(judged, FLOW_NOW)).toHaveLength(0)
})

test('gear-pane T14 창 — 확인 기다림 2 아래에 실행마다 한 줄(기어 · 몇 단계 앞 · 언제)과 이어가기 · 버리기', async ($, on) => {
  const kit = flowKit(on)
  runFolder(kit, 'bbbb0002', waitingAt(2, 3 * HOUR, CHECK_STEPS, 'pre-release'))
  runFolder(kit, 'aaaa0001', waitingAt(4, 12 * MINUTE))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^확인 기다림/)).toBe('확인 기다림 2')
  expect((await ui.findAll({ type: 'Text', text: /단계 앞/ })).map(one => one.text)).toEqual(['sample-deploy · 4단계 앞 · 12분 전', 'pre-release · 2단계 앞 · 3시간 전'])
  for (const token of ['aaaa0001', 'bbbb0002']) {
    expect(await labelOf(ui, `gear-goon-${token}`)).toBe('이어가기')
    expect(await labelOf(ui, `gear-drop-${token}`)).toBe('버리기')
  }
  expect((await ui.findAll({ type: 'Button' })).filter(one => /^gear-(goon|drop)-/.test(one.key ?? ''))).toHaveLength(4)
  // drawing the lines ran nothing
  expect(kit.gearCalls).toHaveLength(0)
  expect(kit.spawns).toHaveLength(0)
  await ui.unmount()
})

test('gear-pane T15 창 — 멈춘 지 닷새 된 실행만 있으면 확인 기다림 줄이 없다', async ($, on) => {
  const kit = flowKit(on)
  runFolder(kit, 'aaaa0001', waitingAt(4, 5 * 24 * HOUR))
  runFolder(kit, 'bbbb0002', waitingAt(2, 5 * 24 * HOUR + MINUTE, CHECK_STEPS, 'pre-release'))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await drawnText($)

  expect(drawn).toContain('저장해 둔 일(기어) 3')
  expect(drawn).not.toContain('확인 기다림')
  expect(drawn).not.toContain('단계 앞')
  expect((await ui.findAll({ type: 'Button' })).filter(one => /^gear-(goon|drop)-/.test(one.key ?? ''))).toHaveLength(0)
  // opened, the gear's row is the one of a gear that is not running: the old stop is not drawn either
  await ui.press({ key: 'gear-open-sample-deploy' })
  expect((await drawnFlow($)).cells.map(cell => cell.glyph)).toEqual(['○', '○', '○', '○', '○'])
  await ui.unmount()
})

test('gear-pane T16 실행 폴더가 아홉이어도 수가 맞다 — 앞의 여덟이 판단 단계에서 멈춘 것이고 아홉째만 확인을 기다린다', async ($, on) => {
  const kit = flowKit(on)
  for (let i = 1; i <= 8; i += 1) runFolder(kit, `aaaa000${i}`, { name: 'sample-deploy\n', steps: DEPLOY_STEPS, at: '3', kind: 'handoff', wait: '3', since: stoppedBefore(i * MINUTE) })
  runFolder(kit, 'ffff0009', waitingAt(2, 2 * MINUTE, CHECK_STEPS, 'pre-release'))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^확인 기다림/)).toBe('확인 기다림 1')
  expect((await ui.findAll({ type: 'Text', text: /단계 앞/ })).map(one => one.text)).toEqual(['pre-release · 2단계 앞 · 2분 전'])
  await ui.unmount()
})

test('gear-pane T17 버리기 — 본체의 버리기 명령이 그 표로 한 번 불리고, 줄이 하나만 남는다', async ($, on) => {
  expect(gearDropArgv(CORE_DIR, 'aaaa0001')).toEqual(['bash', GEAR_SH, 'drop', 'aaaa0001'])
  expect(gearDropArgv(CORE_DIR, '../x')).toBe(null)
  expect(gearDropArgv(CORE_DIR, 'aaaa0001; rm')).toBe(null)
  expect(gearSaid({ exitCode: 0, stdout: 'GEAR_DROPPED: aaaa0001\n', stderr: '' }, 'GEAR_DROPPED')).toEqual({ isDone: true, text: '' })
  expect(gearSaid({ exitCode: 1, stdout: '', stderr: 'GEAR_ERROR: 멈춰 있는 실행만 버린다 — 돌고 있는 실행: aaaa0001\n' }, 'GEAR_DROPPED')).toEqual({ isDone: false, text: '멈춰 있는 실행만 버린다 — 돌고 있는 실행: aaaa0001' })
  expect(gearSaid({ exitCode: 2, stdout: '', stderr: '' }, 'GEAR_DROPPED')).toEqual({ isDone: false, text: '종료 코드 2' })
  expect(gearSaid(undefined, 'GEAR_DROPPED').isDone).toBe(false)
  const kit = flowKit(on)
  runFolder(kit, 'aaaa0001', waitingAt(4, 12 * MINUTE))
  runFolder(kit, 'bbbb0002', waitingAt(2, 3 * HOUR, CHECK_STEPS, 'pre-release'))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // SCV drops the run: its folder is gone when the command returns
  kit.proc.stdout = 'GEAR_DROPPED: aaaa0001\n'
  await ui.press({ key: 'gear-drop-aaaa0001' })
  await settle()

  expect(kit.gearCalls).toEqual(['run drop aaaa0001'])
  expect(kit.runs.find(one => one.argv[2] === 'drop')?.cwd).toBe('/work')
  expect(kit.spawns).toHaveLength(0)
  expect(await text(ui, /^확인 기다림/)).toBe('확인 기다림 1')
  expect((await ui.findAll({ type: 'Text', text: /단계 앞/ })).map(one => one.text)).toEqual(['pre-release · 2단계 앞 · 3시간 전'])
  expect(await text(ui, /^버림/)).toBe('버림 — sample-deploy 의 멈춘 실행(그 단계는 돌지 않음)')
  // SCV refuses (the run went on meanwhile): the reason is shown and the line stays
  kit.proc.stdout = ''
  kit.procEnd.exitCode = 1
  kit.procEnd.stderr = 'GEAR_ERROR: 멈춰 있는 실행만 버린다 — 돌고 있는 실행: bbbb0002\n'
  await ui.press({ key: 'gear-drop-bbbb0002' })
  await settle()
  expect(await text(ui, /^버리지 못함/)).toBe('버리지 못함 — 멈춰 있는 실행만 버린다 — 돌고 있는 실행: bbbb0002')
  expect(await text(ui, /^확인 기다림/)).toBe('확인 기다림 1')
  await ui.unmount()
})

test('gear-pane T18 이어가기 — 그 기어가 펼쳐지고 확인 블록이 보인다. 이 누름만으로는 아무것도 돌지 않고, 실행을 눌러야 본체의 확인 기록 뒤에 이어 간다', async ($, on) => {
  const row = gearRunRows([fileOf('aaaa0001', waitingAt(4, 12 * MINUTE))])[0]!
  const stop = stopOfRun(row, FLOW_INDEX, 'rsync -a out/ server:/srv/app\n')
  expect(stop).toEqual({ token: 'aaaa0001', step: '4', tooth: 'swap', label: '4/5 swap — 서버의 판을 바꾼다', script: ['rsync -a out/ server:/srv/app'] })
  expect(goOnLines(stop!)).toEqual(['이 단계 앞에서 멈춰 있음 — 4/5 swap — 서버의 판을 바꾼다', '  rsync -a out/ server:/srv/app'])
  expect(stopOfRun({ ...row, kind: 'handoff' }, FLOW_INDEX, null)).toBe(null)
  // the run was started in the conversation: this pane holds nothing of it but its folder
  const kit = flowKit(on)
  kit.extra['scv/gears/teeth/swap.sh'] = 'rsync -a out/ server:/srv/app\n'
  runFolder(kit, 'aaaa0001', waitingAt(4, 12 * MINUTE))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await labelOf(ui, 'gear-open-sample-deploy')).toMatch(/^▸ /)
  await ui.press({ key: 'gear-goon-aaaa0001' })
  await settle()

  const asked = await drawnText($)
  expect(await labelOf(ui, 'gear-open-sample-deploy')).toMatch(/^▾ /)
  expect(asked).toContain('밖으로 나가는 일 — 확인')
  expect(asked).toContain('이 단계 앞에서 멈춰 있음 — 4/5 swap — 서버의 판을 바꾼다')
  expect(asked).toContain('  rsync -a out/ server:/srv/app')
  expect(await labelOf(ui, 'gear-confirm-yes-sample-deploy')).toBe('실행')
  expect(await labelOf(ui, 'gear-confirm-no-sample-deploy')).toBe('취소')
  // the question's own buttons are the only 실행 · 취소 while it is open
  expect(await has(ui, 'gear-wait-yes-sample-deploy')).toBe(false)
  // nothing ran, nothing was written down
  expect(kit.gearCalls).toHaveLength(0)
  expect(kit.spawns).toHaveLength(0)
  // 실행: SCV's confirm command writes the go-ahead for that run and step down, then resume runs the step
  kit.proc.stdout = 'https://sample.test/\n'
  await ui.press({ key: 'gear-confirm-yes-sample-deploy' })
  await settle()
  expect(kit.gearCalls).toEqual(['run confirm --question SCV 창에서 받은 답 [기어 확인 aaaa0001:4] --answer 실행', 'spawn resume aaaa0001'])
  await ui.unmount()
})

test('gear-pane T18b 이어가기 뒤 취소 — 거절이 본체에 적히고 그 단계는 돌지 않는다. 기다림 줄도 사라진다', async ($, on) => {
  const kit = flowKit(on)
  runFolder(kit, 'aaaa0001', waitingAt(4, 12 * MINUTE))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-goon-aaaa0001' })
  await settle()
  // SCV ends a refused run: its folder is gone when the command returns
  await ui.press({ key: 'gear-confirm-no-sample-deploy' })
  await settle()
  expect(kit.gearCalls).toEqual(['run confirm --question SCV 창에서 받은 답 [기어 확인 aaaa0001:4] --answer 실행하지 않음'])
  expect(kit.spawns).toHaveLength(0)
  const refused = await drawnText($)
  expect(refused).toContain('실행하지 않음 — 밖으로 나가는 단계는 돌지 않았습니다')
  expect(refused).not.toContain('확인 기다림')
  expect(kit.spawns).toHaveLength(0)
  await ui.unmount()
})

test('gear-pane T19 창에서 기어 지우기 — 한 번 더 묻고, 취소면 아무것도 부르지 않고, 지우기면 본체 명령을 한 번 부른다', async ($, on) => {
  expect(gearRemoveArgv(CORE_DIR, 'lower-number')).toEqual(['bash', GEAR_SH, 'remove', 'lower-number'])
  expect(gearRemoveArgv(CORE_DIR, '../x')).toBe(null)
  expect(removeAsk('lower-number', [], [])).toEqual({
    kind: 'ask',
    lines: ['lower-number 를 지울까요? 기어 글이 지워집니다(톱니는 남음)', '되돌리기: 저장소 기록에서 되살림(올리지 않은 기어는 되살릴 수 없음)'],
  })
  const kit = flowKit(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // the button is inside the opened gear only
  expect(await has(ui, 'gear-remove-lower-number')).toBe(false)
  await ui.press({ key: 'gear-open-lower-number' })
  expect(await labelOf(ui, 'gear-remove-lower-number')).toBe('지우기')
  await ui.press({ key: 'gear-remove-lower-number' })
  await settle()
  expect(await text(ui, /지울까요/)).toBe('lower-number 를 지울까요? 기어 글이 지워집니다(톱니는 남음)')
  expect(await text(ui, /^되돌리기/)).toBe('되돌리기: 저장소 기록에서 되살림(올리지 않은 기어는 되살릴 수 없음)')
  expect(await labelOf(ui, 'gear-remove-yes')).toBe('지우기')
  expect(await labelOf(ui, 'gear-remove-no')).toBe('취소')
  // the gear's own 지우기 is gone while it is asked about
  expect(await has(ui, 'gear-remove-lower-number')).toBe(false)
  await ui.press({ key: 'gear-remove-no' })
  expect(kit.gearCalls).toHaveLength(0)
  expect(await drawnText($)).not.toContain('지울까요')
  expect(await labelOf(ui, 'gears-toggle')).toBe('▾ 저장해 둔 일(기어) 3')

  await ui.press({ key: 'gear-remove-lower-number' })
  await settle()
  // SCV removes the gear's folder and writes the index again
  kit.proc.stdout = 'GEAR_REMOVED: lower-number\n'
  await ui.press({ key: 'gear-remove-yes' })
  await settle()
  expect(kit.gearCalls).toEqual(['run remove lower-number'])
  expect(kit.runs.find(one => one.argv[2] === 'remove')?.cwd).toBe('/work')
  expect(await labelOf(ui, 'gears-toggle')).toBe('▾ 저장해 둔 일(기어) 2')
  expect(await text(ui, /^지움/)).toBe('지움: lower-number — 기어 글을 지움(톱니는 남음)')
  expect(await has(ui, 'gear-open-lower-number')).toBe(false)
  await ui.unmount()
})

test('gear-pane T20 지울 수 없는 기어 — 다른 기어의 흐름이 쓰면 이유만 보이고 확인 버튼이 없다. 본체가 거절하면 그 말을 보인다', async ($, on) => {
  const flows = { 'release-all': 'pre-release | sample-deploy | check-url', nightly: 'build | sample-deploy', 'sample-deploy': 'build | verify | @ | swap | check-url', 'sample-deploy-2': 'build' }
  expect(gearUsers(flows, 'sample-deploy')).toEqual(['nightly', 'release-all'])
  expect(gearUsers(flows, 'pre-release')).toEqual(['release-all'])
  expect(gearUsers(flows, 'nightly')).toEqual([])
  expect(removeAsk('sample-deploy', ['release-all'], [])).toEqual({ kind: 'refuse', line: '지울 수 없음 — release-all 의 흐름이 이 기어를 씁니다' })
  expect(removeAsk('sample-deploy', ['nightly', 'release-all'], ['aaaa0001'])).toEqual({ kind: 'refuse', line: '지울 수 없음 — nightly · release-all 의 흐름이 이 기어를 씁니다' })
  expect(removeAsk('sample-deploy', [], ['aaaa0001'])).toEqual({ kind: 'refuse', line: '지울 수 없음 — 돌고 있거나 멈춰 있는 실행이 있습니다(aaaa0001)' })
  const kit = flowKit(on, { index: `${FLOW_INDEX}\nrelease-all\tgear\tjudge\tnone\turl\t모두 내보낸다\t내보내기 전부` })
  kit.extra['scv/gears/release-all/GEAR.md'] = 'flow: pre-release | sample-deploy\n\n# release-all\n'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-sample-deploy' })
  await ui.press({ key: 'gear-remove-sample-deploy' })
  await settle()
  expect(await text(ui, /^지울 수 없음/)).toBe('지울 수 없음 — release-all 의 흐름이 이 기어를 씁니다')
  expect(await has(ui, 'gear-remove-yes')).toBe(false)
  expect(await drawnText($)).not.toContain('지울까요')
  expect(kit.gearCalls).toHaveLength(0)

  // a gear with a run that stands stopped: the reason, and nothing to confirm
  runFolder(kit, 'bbbb0002', waitingAt(2, MINUTE, CHECK_STEPS, 'lower-number'))
  await ui.press({ key: 'gear-open-lower-number' })
  await ui.press({ key: 'gear-remove-lower-number' })
  await settle()
  expect(await text(ui, /^지울 수 없음/)).toBe('지울 수 없음 — 돌고 있거나 멈춰 있는 실행이 있습니다(bbbb0002)')
  expect(await has(ui, 'gear-remove-yes')).toBe(false)
  noRunFolder(kit, 'bbbb0002')

  // the pane found no reason, SCV has one: its own words are shown in place of the question, and the gear stays
  await ui.press({ key: 'gear-remove-lower-number' })
  await settle()
  expect(await has(ui, 'gear-remove-yes')).toBe(true)
  kit.procEnd.exitCode = 1
  kit.procEnd.stderr = 'GEAR_ERROR: 지울 수 없음 — 기어 글이 없다: lower-number\n'
  await ui.press({ key: 'gear-remove-yes' })
  await settle()
  expect(kit.gearCalls).toEqual(['run remove lower-number'])
  expect(await text(ui, /^지울 수 없음/)).toBe('지울 수 없음 — 기어 글이 없다: lower-number')
  expect(await has(ui, 'gear-remove-yes')).toBe(false)
  expect(await labelOf(ui, 'gears-toggle')).toBe('▾ 저장해 둔 일(기어) 4')
  await ui.unmount()
})

test('gear-pane T21 칸 접기 — 제목 줄을 누르면 한 줄이 되고 기다리는 수가 그 줄에 보인다. 다시 연 창도 접혀 있고, 기본은 펼친 모습이다', async ($, on) => {
  expect(gearFoldLine(3, 1, true)).toEqual({ title: '▸ 저장해 둔 일(기어) 3', waits: ' · 확인 기다림 1', line: '▸ 저장해 둔 일(기어) 3 · 확인 기다림 1' })
  expect(gearFoldLine(3, 0, true).line).toBe('▸ 저장해 둔 일(기어) 3')
  expect(gearFoldLine(3, 1, false).line).toBe('▾ 저장해 둔 일(기어) 3')
  const kit = flowKit(on)
  runFolder(kit, 'aaaa0001', waitingAt(4, 12 * MINUTE))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // a session's pane starts unfolded
  expect(await labelOf(ui, 'gears-toggle')).toBe('▾ 저장해 둔 일(기어) 3')
  expect(await labelOf(ui, 'gears-fold')).toBe('접기')
  expect(await has(ui, 'gear-open-sample-deploy')).toBe(true)
  const cardOf = async () => {
    const nodes = nodesOf(await $.ui.render({ ...PANE, surface: 'desktop' } as never))
    const card = nodes.find(node => node.props?.borderStyle === 'round' && nodesOf(node.children ?? []).some(one => one.props?.key === 'gears-toggle'))

    return { texts: nodesOf(card?.children ?? []).filter(node => node.type === 'Text' || node.type === 'Button').map(node => (node.type === 'Button' ? String(node.props?.label ?? '') : wordsIn(node))) }
  }
  await ui.press({ key: 'gears-toggle' })
  // folded: the title with the count of waiting runs, and the button that unfolds — nothing else of the card
  expect((await cardOf()).texts).toEqual(['▸ 저장해 둔 일(기어) 3', ' · 확인 기다림 1', '펼치기'])
  expect(await has(ui, 'gear-open-sample-deploy')).toBe(false)
  expect(await has(ui, 'gear-goon-aaaa0001')).toBe(false)
  await ui.unmount()
  // the pane opened again in the same session is still folded
  const again = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await labelOf(again, 'gears-toggle')).toBe('▸ 저장해 둔 일(기어) 3')
  expect(await has(again, 'gear-open-sample-deploy')).toBe(false)
  // the button unfolds as the title does
  await again.press({ key: 'gears-fold' })
  expect(await labelOf(again, 'gears-toggle')).toBe('▾ 저장해 둔 일(기어) 3')
  expect(await text(again, /^확인 기다림/)).toBe('확인 기다림 1')
  expect(await has(again, 'gear-open-sample-deploy')).toBe(true)
  await again.press({ key: 'gears-fold' })
  expect(await labelOf(again, 'gears-fold')).toBe('펼치기')
  // folding and unfolding ran nothing
  expect(kit.gearCalls).toHaveLength(0)
  await again.unmount()
})

test('gear-pane T22 흐름 한 줄 — 톱니 다섯이 흐름의 차례대로, 이름 아래에 사전의 표시, 모두 대기', async ($, on) => {
  const teeth = gearFlowOf(FLOW_INDEX, DEPLOY_GEAR, 'sample-deploy')
  expect(teeth).toEqual([
    { name: 'build', mark: '파일 바꿈', does: '결과물을 만든다' },
    { name: 'verify', mark: '순수', does: '결과물을 검사한다' },
    { name: '@ 판단', mark: '판단', does: 'Claude 가 앞 단계 결과를 읽고 정함' },
    { name: 'swap', mark: '밖으로', does: '서버의 판을 바꾼다' },
    { name: 'check-url', mark: '순수', does: '주소가 열리는지 본다' },
  ])
  // the steps of a run are drawn as the run has them (a judgment step of a gear inside it keeps that gear's name)
  expect(gearFlowOf(FLOW_INDEX, null, 'release-all', parseRunSteps(`tooth\tbuild\ntext\tsample-deploy\ntext\trelease-all\n`)).map(tooth => `${tooth.name}/${tooth.mark}`)).toEqual(['build/파일 바꿈', '@sample-deploy/판단', '@ 판단/판단'])
  // a gear named in a flow stays one cell, with the mark the index gives it; a name the index lacks says so
  expect(gearFlowOf(FLOW_INDEX, 'flow: pre-release | sample-deploy | unknown-one\n', 'release-all').map(tooth => `${tooth.name}/${tooth.mark}`)).toEqual(['pre-release/파일 바꿈', 'sample-deploy/판단', 'unknown-one/표시 없음'])
  // nothing is made up: no flow line at the top of the gear's file, no row
  expect(gearFlowOf(FLOW_INDEX, 'in: server\n\n# sample-deploy\nflow: build | verify\n', 'sample-deploy')).toEqual([])
  expect(gearFlowOf(FLOW_INDEX, null, 'sample-deploy')).toEqual([])
  expect(flowStates(teeth, null, null).map(step => step.state)).toEqual(['waiting', 'waiting', 'waiting', 'waiting', 'waiting'])
  expect(FLOW_GLYPH).toEqual({ waiting: '○', running: '◉', done: '●', asking: '◆', failed: '✕' })
  expect(FLOW_COLOR).toEqual({ waiting: '#8b949e', running: '#e3b341', done: '#3fb950', asking: '#a371f7', failed: '#f85149' })

  const kit = flowKit(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await drawnFlow($)).cells).toHaveLength(0)
  await ui.press({ key: 'gear-open-sample-deploy' })
  const flow = await drawnFlow($)
  expect(flow.cells.map(cell => `${cell.glyph} ${cell.name} ${cell.mark}`)).toEqual(['○ build 파일 바꿈', '○ verify 순수', '○ @ 판단 판단', '○ swap 밖으로', '○ check-url 순수'])
  // a waiting tooth: grey text in a quieter frame, as the approved picture has it
  expect(flow.cells.every(cell => cell.color === '#8b949e' && cell.frame === '#555a62' && !cell.isLit)).toBe(true)
  // a line between each two teeth, none lit and no dot on any
  expect(flow.links).toEqual(['────', '────', '────', '────'])
  // not running: no line under the row, and the gear's own lines are as before
  const drawn = await drawnText($)
  expect(drawn).not.toContain('지금:')
  expect(drawn).not.toContain('받는 값')
  expect(drawn).not.toContain('이럴 때')
  expect(kit.gearCalls).toHaveLength(0)
  await ui.unmount()
})

test('gear-pane T22b 넓은 흐름은 창의 폭에 맞춰 다음 줄로 이어지고, 긴 톱니 이름은 줄인다', () => {
  const steps = stepsIn(RUNNING_AT_3)
  const scene = flowFrame(steps, 0)
  expect(flowLines(scene, 200).map(line => line.length)).toEqual([5])
  expect(flowLines(scene, 40).map(line => line.length)).toEqual([2, 2, 1])
  // each cell keeps the line that leaves it, so a line that wraps ends with the piece that leads on
  expect(flowLines(scene, 40).map(line => line.at(-1)?.link !== null)).toEqual([true, true, false])
  expect(flowLines(scene, 1).map(line => line.length)).toEqual([1, 1, 1, 1, 1])
  const long = flowFrame([{ name: 'a-very-long-tooth-name-that-goes-on', mark: '순수', does: '', state: 'waiting' }], 0)
  expect(long.cells[0]?.name).toBe('a-very-long-too…')
})

test('gear-pane T23 도는 동안의 상태 — 지금 단계 앞은 끝남, 그 단계는 도는 중, 뒤는 대기. 아래 한 줄이 지금 몇 단계의 무엇인지 말한다', async ($, on) => {
  const teeth = gearFlowOf(FLOW_INDEX, DEPLOY_GEAR, 'sample-deploy', parseRunSteps(DEPLOY_STEPS))
  const at3 = gearRunRows([fileOf('aaaa0001', { name: 'sample-deploy\n', steps: DEPLOY_STEPS, at: '3', kind: 'handoff', wait: '3', since: stoppedBefore(20_000) })])[0]!
  const at2 = gearRunRows([fileOf('aaaa0001', { name: 'sample-deploy\n', steps: DEPLOY_STEPS, at: '2' }, { atMs: FLOW_NOW - 12_000 })])[0]!
  expect(flowStates(teeth, at3, null).map(step => step.state)).toEqual(RUNNING_AT_3)
  expect(flowStates(teeth, at2, null).map(step => step.state)).toEqual(['done', 'running', 'waiting', 'waiting', 'waiting'])
  expect(flowNowLine(flowStates(teeth, at2, null), { elapsedMs: 12_000, ended: null })).toEqual({ kind: 'running', text: '지금: 2/5 verify — 결과물을 검사한다 · 12초', note: null, color: '#e3b341' })
  expect(flowNowLine(flowStates(teeth, at3, null), { elapsedMs: 400, ended: null })).toEqual({ kind: 'running', text: '지금: 3/5 @ 판단 — Claude 가 앞 단계 결과를 읽고 정함', note: 'Claude 가 앞 단계 결과를 읽는 중', color: '#e3b341' })
  expect(flowNowLine(flowStates(teeth, null, null), { elapsedMs: null, ended: null })).toBe(null)
  // the run to draw when a gear has several: the running one first
  expect(gearRunOf([at3, { ...at2, token: 'bbbb0002' }], 'sample-deploy')?.token).toBe('bbbb0002')
  expect(gearRunOf([at3], 'pre-release')).toBe(null)

  const kit = flowKit(on)
  runFolder(kit, 'aaaa0001', { name: 'sample-deploy\n', steps: DEPLOY_STEPS, at: '3', kind: 'handoff', wait: '3', since: stoppedBefore(20_000) })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-sample-deploy' })
  const flow = await drawnFlow($)
  expect(flow.cells.map(cell => cell.glyph)).toEqual(['●', '●', '◉', '○', '○'])
  expect(flow.cells.map(cell => cell.color)).toEqual(['#3fb950', '#3fb950', '#e3b341', '#8b949e', '#8b949e'])
  expect(flow.cells.map(cell => cell.frame)).toEqual(['#3fb950', '#3fb950', '#e3b341', '#555a62', '#555a62'])
  expect(await text(ui, /^지금:/)).toBe('지금: 3/5 @ 판단 — Claude 가 앞 단계 결과를 읽고 정함 · 20초')
  expect(await text(ui, /^Claude 가 앞 단계 결과를 읽는 중$/)).toBe('Claude 가 앞 단계 결과를 읽는 중')
  // a step Claude reads is no step the person answers: no 실행 on its line
  expect(await has(ui, 'gear-wait-yes-sample-deploy')).toBe(false)
  expect(kit.gearCalls).toHaveLength(0)
  await ui.unmount()
})

test('gear-pane T24 움직임 순수부 — 도는 동안의 틱 0 · 1 · 2 장면은 서로 다르고, 끝난 뒤의 장면은 틱이 달라도 같다', () => {
  const running = stepsIn(RUNNING_AT_3)
  const frames = [0, 1, 2].map(tick => flowFrame(running, tick))
  expect(flowMoves(running)).toBe(true)
  expect(new Set(frames.map(frame => JSON.stringify(frame))).size).toBe(3)
  // the running tooth is lit on every other tick, and the dot moves a place along the line to the next tooth
  expect(frames.map(frame => frame.cells[2]?.isLit)).toEqual([true, false, true])
  expect(frames.map(frame => frame.links[2]?.dot)).toEqual([0, 1, 2])
  expect(frames.map(frame => (frame.links[2]?.parts ?? []).map(part => part.text).join(''))).toEqual(['●───', '─●──', '──●─'])
  expect(frames[1]?.links[2]?.parts).toEqual([
    { text: '─', color: '#3a3d42' },
    { text: '●', color: '#e3b341' },
    { text: '──', color: '#3a3d42' },
  ])
  // the lines the run has passed are green; no other line has a dot
  expect(frames[0]?.links.map(link => link.parts[0]?.color)).toEqual(['#3fb950', '#3fb950', '#e3b341', '#3a3d42'])
  expect(frames[0]?.links.map(link => link.dot)).toEqual([null, null, 0, null])
  expect(flowFrame(running, 4)).toEqual(flowFrame(running, 0))
  // the last tooth running: the dot runs on the line that leads to it
  expect(flowFrame(stepsIn(['done', 'done', 'done', 'done', 'running']), 1).links.map(link => link.dot)).toEqual([null, null, null, 1])
  // ended, waiting for a yes, failed, not started: the same row whatever the tick
  for (const still of [['done', 'done', 'done', 'done', 'done'], ['done', 'done', 'done', 'asking', 'waiting'], ['done', 'failed', 'waiting', 'waiting', 'waiting'], []] as FlowStep['state'][][]) {
    expect(flowMoves(stepsIn(still))).toBe(false)
    expect(flowFrame(stepsIn(still), 1)).toEqual(flowFrame(stepsIn(still), 0))
    expect(flowFrame(stepsIn(still), 7).cells.some(cell => cell.isLit)).toBe(false)
    expect(flowFrame(stepsIn(still), 7).links.every(link => link.dot === null)).toBe(true)
  }
  // a reader with no picture gets the row as three lines of text
  const asText = flowText(frames[1]!)
  expect(asText).toHaveLength(3)
  expect(asText[0]?.replace(/ +/g, ' ').trim()).toBe('● ──── ● ──── ◉ ─●── ○ ──── ○')
  expect(asText[1]?.trim().split(/ {2,}/)).toEqual(['build', 'verify', '@ 판단', 'swap', 'check-url'])
  expect(asText[2]?.trim().split(/ {2,}/)).toEqual(['파일 바꿈', '순수', '판단', '밖으로', '순수'])
  expect(flowText(frames[0]!)[0]).toContain('[◉]')
})

test('gear-pane T24 창 — 도는 동안 장면이 반 초마다 바뀌고 지금 단계를 따라가며, 실행이 끝나면 더 그리지 않는다', async ($, on) => {
  const clock = mock.clock(on, { now: FLOW_NOW })
  const kit = flowKit(on, { isClockMocked: true })
  runFolder(kit, 'aaaa0001', { name: 'sample-deploy\n', steps: DEPLOY_STEPS, at: '2' })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-sample-deploy' })
  const shot = async () => JSON.stringify(await drawnFlow($))
  const seen = [await shot()]
  for (let i = 0; i < 2; i += 1) {
    await clock.advance(500)
    seen.push(await shot())
  }
  expect(new Set(seen).size).toBe(3)
  expect(seen.map(one => (JSON.parse(one) as { links: string[] }).links[1])).toEqual(['●───', '─●──', '──●─'])
  // the step moves on: the folder is read on the beat, not only with the whole project every three seconds
  kit.extra['.gear-run/aaaa0001/at'] = '4'
  await clock.advance(500)
  expect((await drawnFlow($)).cells.map(cell => cell.glyph)).toEqual(['●', '●', '●', '◉', '○'])
  // the run ends (SCV deletes its folder): the row is the gear's own again and stands still
  noRunFolder(kit, 'aaaa0001')
  await clock.advance(1000)
  const after = [await shot()]
  for (let i = 0; i < 3; i += 1) {
    await clock.advance(500)
    after.push(await shot())
  }
  expect(new Set(after).size).toBe(1)
  expect((await drawnFlow($)).cells.map(cell => cell.glyph)).toEqual(['○', '○', '○', '○', '○'])
  expect(kit.gearCalls).toHaveLength(0)
  await ui.unmount()
})

test('gear-pane T24b 움직임을 꺼 둔 창 — 상태는 보이고 장면은 바뀌지 않는다', async ($, on) => {
  const clock = mock.clock(on, { now: FLOW_NOW })
  const kit = flowKit(on, { isClockMocked: true })
  kit.store.set('scv-dashboard:motion', false)
  runFolder(kit, 'aaaa0001', { name: 'sample-deploy\n', steps: DEPLOY_STEPS, at: '2' })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-sample-deploy' })
  const seen = [JSON.stringify(await drawnFlow($))]
  for (let i = 0; i < 3; i += 1) {
    await clock.advance(500)
    seen.push(JSON.stringify(await drawnFlow($)))
  }
  expect(new Set(seen).size).toBe(1)
  expect((await drawnFlow($)).cells.map(cell => cell.glyph)).toEqual(['●', '◉', '○', '○', '○'])
  await ui.unmount()
})

test('gear-pane T25 확인을 기다리는 톱니 — 보라색으로 서고, 아래 줄에 실행 · 취소가 있다. 실행을 눌러야만 그 단계가 돈다', async ($, on) => {
  const teeth = gearFlowOf(FLOW_INDEX, null, 'sample-deploy', parseRunSteps(DEPLOY_STEPS))
  const row = gearRunRows([fileOf('aaaa0001', waitingAt(4, 12 * MINUTE))])[0]!
  const states = flowStates(teeth, row, null)
  expect(states.map(step => step.state)).toEqual(['done', 'done', 'done', 'asking', 'waiting'])
  expect(flowNowLine(states, { elapsedMs: null, ended: null })).toEqual({ kind: 'asking', text: '확인 기다림: 4/5 swap — 서버의 판을 바꾼다', note: '밖으로 나가는 단계 — 실행이라고 답해야 돕니다', color: '#a371f7' })

  const kit = flowKit(on)
  runFolder(kit, 'aaaa0001', waitingAt(4, 12 * MINUTE))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-sample-deploy' })
  const flow = await drawnFlow($)
  expect(flow.cells.map(cell => cell.glyph)).toEqual(['●', '●', '●', '◆', '○'])
  expect(flow.cells[3]?.color).toBe('#a371f7')
  expect(flow.cells[3]?.frame).toBe('#a371f7')
  expect(flow.links).toEqual(['────', '────', '────', '────'])
  expect(await text(ui, /^확인 기다림:/)).toBe('확인 기다림: 4/5 swap — 서버의 판을 바꾼다')
  expect(await text(ui, /^밖으로 나가는 단계 — 실행/)).toBe('밖으로 나가는 단계 — 실행이라고 답해야 돕니다')
  expect(await labelOf(ui, 'gear-wait-yes-sample-deploy')).toBe('실행')
  expect(await labelOf(ui, 'gear-wait-no-sample-deploy')).toBe('취소')
  // drawn and opened: nothing ran, nothing was written down
  expect(kit.gearCalls).toHaveLength(0)
  expect(kit.spawns).toHaveLength(0)
  // 실행: the go-ahead for that run and step is written down by SCV's own command, and only then resume runs it
  await ui.press({ key: 'gear-wait-yes-sample-deploy' })
  await settle()
  expect(kit.gearCalls).toEqual(['run confirm --question SCV 창에서 받은 답 [기어 확인 aaaa0001:4] --answer 실행', 'spawn resume aaaa0001'])
  await ui.unmount()
})

test('gear-pane T25b 확인을 기다리는 줄의 취소 — 거절만 적히고 아무것도 돌지 않는다. 그 실행은 끝난 것이라 기다림 줄이 사라진다', async ($, on) => {
  const kit = flowKit(on)
  runFolder(kit, 'aaaa0001', waitingAt(4, 12 * MINUTE))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-sample-deploy' })
  await ui.press({ key: 'gear-wait-no-sample-deploy' })
  await settle()
  expect(kit.gearCalls).toEqual(['run confirm --question SCV 창에서 받은 답 [기어 확인 aaaa0001:4] --answer 실행하지 않음'])
  expect(kit.spawns).toHaveLength(0)
  const refused = await drawnText($)
  expect(refused).toContain('실행하지 않음 — 밖으로 나가는 단계는 돌지 않았습니다')
  // the run is ended: no line says it waits, and its gear's row is the one of a gear that is not running
  expect(refused).not.toContain('확인 기다림')
  expect((await drawnFlow($)).cells.map(cell => cell.glyph)).toEqual(['○', '○', '○', '○', '○'])
  await ui.unmount()
})

test('gear-pane T25c 실행은 그 줄이 말한 단계에만 답한다 — 누르는 사이 다른 단계로 넘어간 실행에는 아무것도 적지 않고 아무것도 돌리지 않는다', async ($, on) => {
  mock.clock(on, { now: FLOW_NOW })
  const kit = flowKit(on, { isClockMocked: true })
  runFolder(kit, 'aaaa0001', waitingAt(4, 12 * MINUTE))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-sample-deploy' })
  expect(await text(ui, /^확인 기다림:/)).toBe('확인 기다림: 4/5 swap — 서버의 판을 바꾼다')
  // answered somewhere else meanwhile: the run went on and stands before another step
  kit.extra['.gear-run/aaaa0001/wait'] = '5'
  kit.extra['.gear-run/aaaa0001/at'] = '5'
  await ui.press({ key: 'gear-wait-yes-sample-deploy' })
  await settle()
  expect(kit.gearCalls).toHaveLength(0)
  expect(kit.spawns).toHaveLength(0)
  expect(await text(ui, /^답하지 않음/)).toBe('답하지 않음 — 그 실행은 이미 끝났거나 다른 단계에 서 있습니다')
  // the line now names the step the run really stands before
  expect(await text(ui, /^확인 기다림:/)).toBe('확인 기다림: 5/5 check-url — 주소가 열리는지 본다')
  await ui.unmount()
})

test('gear-pane T26 실패한 톱니 — 그 톱니가 빨갛게 서고 뒤는 대기다. 오류의 끝 다섯 줄이 보인다', async ($, on) => {
  expect(failedOf('GEAR_ERROR: 2단계 verify — 종료 코드 3\nboom\n')).toEqual({ step: 2, code: 3 })
  expect(failedOf('GEAR_ERROR: pre-release: 1단계 build — 톱니 파일이 없다\n')).toBe(null)
  expect(failedOf('')).toBe(null)
  const teeth = gearFlowOf(FLOW_INDEX, 'flow: build | verify | check-url\n', 'pre-release')
  const failed = flowStates(teeth, null, endedRun({ exitCode: 1, failedAt: 2, failedCode: 3, tookMs: 2400 }))
  expect(failed.map(step => step.state)).toEqual(['done', 'failed', 'waiting'])
  expect(flowNowLine(failed, { elapsedMs: null, ended: endedRun({ exitCode: 1, failedAt: 2, failedCode: 3 }) })).toEqual({ kind: 'failed', text: '실패: 2/3 verify — 종료 코드 3', note: null, color: '#f85149' })
  // a failure that names no step (the run was refused before its first step): no tooth is blamed
  const refused = flowStates(teeth, null, endedRun({ exitCode: 1 }))
  expect(refused.map(step => step.state)).toEqual(['waiting', 'waiting', 'waiting'])
  expect(flowNowLine(refused, { elapsedMs: null, ended: endedRun({ exitCode: 1 }) })?.text).toBe('실패 — 종료 코드 1')

  const kit = flowKit(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  kit.spawnPlans.push({ pieces: [], err: ['GEAR_ERROR: 2단계 verify — 종료 코드 3', '오류 1', '오류 2', '오류 3', '오류 4', '오류 5', ''].join('\n'), code: 1 })
  await ui.press({ key: 'gear-run-pre-release' })
  await settle()
  const flow = await drawnFlow($)
  expect(flow.cells.map(cell => `${cell.glyph} ${cell.name}`)).toEqual(['● build', '✕ verify', '○ check-url'])
  expect(flow.cells[1]?.color).toBe('#f85149')
  expect(flow.cells[1]?.frame).toBe('#f85149')
  expect(await text(ui, /^실패:/)).toBe('실패: 2/3 verify — 종료 코드 3')
  expect((await ui.findAll({ type: 'Text', text: /^│ / })).map(one => one.text)).toEqual(['│ 오류 1', '│ 오류 2', '│ 오류 3', '│ 오류 4', '│ 오류 5'])
  await ui.unmount()
})

test('gear-pane T27 대화에서 돌린 기어도 보인다 — 그 기어의 줄에 돌리는 중, 펼치면 흐름의 둘째가 도는 중', async ($, on) => {
  const kit = flowKit(on)
  // this pane started nothing: the folder is all it has of the run
  runFolder(kit, 'aaaa0001', { name: 'pre-release\n', steps: CHECK_STEPS, at: '2' })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await labelOf(ui, 'gear-open-pre-release')).toBe('▸ 내보내기 전 검사 · 돌리는 중')
  expect(await labelOf(ui, 'gear-open-lower-number')).toBe('▸ 숫자 낮추기')
  await ui.press({ key: 'gear-open-pre-release' })
  const flow = await drawnFlow($)
  expect(flow.cells.map(cell => `${cell.glyph} ${cell.name}`)).toEqual(['● build', '◉ verify', '○ check-url'])
  // the line the run has passed is plain, and the dot is on the line that leaves the running tooth (where on it
  // changes with the beat, which this test's clock does not hold still)
  expect(flow.links[0]).toBe('────')
  expect(flow.links[1]).toMatch(/^─*●─*$/)
  expect(await text(ui, /^지금:/)).toBe('지금: 2/3 verify — 결과물을 검사한다')
  expect(await drawnText($)).not.toContain('표시:')
  // it is not this pane's to stop
  expect(await has(ui, 'gear-stop-pre-release')).toBe(false)
  expect(kit.gearCalls).toHaveLength(0)
  await ui.unmount()
})

test('gear-pane T28 끝난 뒤의 그림 — 톱니가 모두 끝남이고 아래 줄이 끝남 · 몇 단계 · 걸린 시간, 그리고 돌려준 값', async ($, on) => {
  const teeth = gearFlowOf(FLOW_INDEX, DEPLOY_GEAR, 'sample-deploy')
  const done = flowStates(teeth, null, endedRun({ tookMs: 12_000 }))
  expect(done.map(step => step.state)).toEqual(['done', 'done', 'done', 'done', 'done'])
  expect(flowNowLine(done, { elapsedMs: null, ended: endedRun({ tookMs: 12_000 }) })).toEqual({ kind: 'done', text: '끝남 · 5단계 · 12초', note: null, color: '#3fb950' })
  expect(flowNowLine(done, { elapsedMs: null, ended: endedRun({ tookMs: 300 }) })?.text).toBe('끝남 · 5단계')
  // stopped by the person at the second step: what was done stays done, nothing is called failed
  const stopped = flowStates(teeth, null, endedRun({ exitCode: null, isStopped: true, at: 2 }))
  expect(stopped.map(step => step.state)).toEqual(['done', 'waiting', 'waiting', 'waiting', 'waiting'])
  expect(flowNowLine(stopped, { elapsedMs: null, ended: endedRun({ exitCode: null, isStopped: true, at: 2 }) })?.text).toBe('멈춤: 2/5 verify — 누른 대로 멈춤')
  // the pane's own run gave up at a judgment step: nobody reads it, so it is not drawn as running
  const judged = gearRunRows([fileOf('aaaa0001', { name: 'sample-deploy\n', steps: DEPLOY_STEPS, at: '3', kind: 'handoff', wait: '3' })])[0]!
  expect(flowStates(teeth, judged, endedRun({ exitCode: 10 })).map(step => step.state)).toEqual(['done', 'done', 'waiting', 'waiting', 'waiting'])
  expect(flowStates(teeth, judged, endedRun({ exitCode: 10, at: 3 })).map(step => step.state)).toEqual(['done', 'done', 'waiting', 'waiting', 'waiting'])
  // gone on with in the conversation since, and stopped at a judgment step again: that one is being read
  expect(flowStates(teeth, judged, endedRun({ exitCode: 10, at: 1 })).map(step => step.state)).toEqual(['done', 'done', 'running', 'waiting', 'waiting'])

  const kit = flowKit(on)
  kit.proc.stdout = 'https://sample.test/\n'
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-run-pre-release' })
  await settle()
  const flow = await drawnFlow($)
  expect(flow.cells.map(cell => cell.glyph)).toEqual(['●', '●', '●'])
  expect(flow.cells.every(cell => cell.color === '#3fb950')).toBe(true)
  expect(flow.links).toEqual(['────', '────'])
  expect(await text(ui, /^끝남/)).toBe('끝남 · 3단계')
  expect(await text(ui, /^돌려준 값/)).toBe('돌려준 값:')
  expect((await ui.findAll({ type: 'Text', text: /^│ / })).map(one => one.text)).toEqual(['│ https://sample.test/'])
  await ui.unmount()
})

test('gear-pane T28b 창이 돌린 실행 — 도는 동안 자기 실행 폴더의 단계를 따라가고, 끝나면 그 단계들로 끝남을 그린다', async ($, on) => {
  const clock = mock.clock(on, { now: FLOW_NOW })
  const kit = flowKit(on, { isClockMocked: true })
  const gates: (() => void)[] = []
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  kit.spawnPlans.push({ gate: new Promise<void>(open => gates.push(open)), after: ['통과\n'], code: 0 })
  await ui.press({ key: 'gear-run-pre-release' })
  // the folder appears with the run; SCV writes the step it is at before each step
  runFolder(kit, 'aaaa0001', { name: 'pre-release\n', steps: CHECK_STEPS, at: '1' })
  await clock.advance(500)
  expect((await drawnFlow($)).cells.map(cell => cell.glyph)).toEqual(['◉', '○', '○'])
  expect(await has(ui, 'gear-stop-pre-release')).toBe(true)
  kit.extra['.gear-run/aaaa0001/at'] = '3'
  await clock.advance(11_500)
  expect((await drawnFlow($)).cells.map(cell => cell.glyph)).toEqual(['●', '●', '◉'])
  expect(await text(ui, /^지금:/)).toBe('지금: 3/3 check-url — 주소가 열리는지 본다 · 12초')
  // it ends: SCV deletes the folder, and the row is drawn from the steps the pane kept
  noRunFolder(kit, 'aaaa0001')
  gates[0]?.()
  await settle()
  await clock.settle()
  expect((await drawnFlow($)).cells.map(cell => `${cell.glyph} ${cell.name}`)).toEqual(['● build', '● verify', '● check-url'])
  expect(await text(ui, /^끝남/)).toBe('끝남 · 3단계 · 12초')
  expect((await ui.findAll({ type: 'Text', text: /^│ / })).map(one => one.text)).toEqual(['│ 통과'])
  await ui.unmount()
})

test('gear-pane T28c 창에서 멈춘 실행 — 남은 실행 폴더를 도는 중으로 그리지 않는다. 끝난 톱니는 끝남으로 남고 실패라고 하지 않는다', async ($, on) => {
  const clock = mock.clock(on, { now: FLOW_NOW })
  const kit = flowKit(on, { isClockMocked: true })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  kit.spawnPlans.push({ gate: new Promise<void>(() => undefined), code: 0 })
  await ui.press({ key: 'gear-run-pre-release' })
  runFolder(kit, 'aaaa0001', { name: 'pre-release\n', steps: CHECK_STEPS, at: '2' })
  await clock.advance(1000)
  expect((await drawnFlow($)).cells.map(cell => cell.glyph)).toEqual(['●', '◉', '○'])
  expect(await labelOf(ui, 'gear-open-pre-release')).toBe('▾ 내보내기 전 검사 · 돌리는 중')
  // 멈춤 cuts the process: SCV does not get to delete the run's folder, which still says step 2
  await ui.press({ key: 'gear-stop-pre-release' })
  await clock.advance(6000)
  expect(await labelOf(ui, 'gear-open-pre-release')).toBe('▾ 내보내기 전 검사')
  const flow = await drawnFlow($)
  expect(flow.cells.map(cell => cell.glyph)).toEqual(['●', '○', '○'])
  expect(flow.links.join('')).not.toContain('●')
  expect(await text(ui, /^멈춤:/)).toBe('멈춤: 2/3 verify — 누른 대로 멈춤')
  // and the row stands still: no beat goes on for it
  const seen = [JSON.stringify(await drawnFlow($))]
  for (let i = 0; i < 3; i += 1) {
    await clock.advance(500)
    seen.push(JSON.stringify(await drawnFlow($)))
  }
  expect(new Set(seen).size).toBe(1)
  await ui.unmount()
})

test('gear-pane T29 옛 본체와 만난 새 창 — 지금 단계 값이 없으면 모두 대기로 그리고, 버리기 · 지우기는 보이지 않는다', async ($, on) => {
  expect(gearActsOf(NEW_GEAR_SH)).toEqual(['drop', 'remove', 'set-confirm'])
  expect(gearActsOf(OLD_GEAR_SH)).toEqual([])
  expect(gearActsOf('#   gear.sh dropped <x>\n#   gear.sh remove\n')).toEqual(['remove'])
  expect(gearActsOf(null)).toEqual([])
  const old = gearRunRows([fileOf('aaaa0001', { name: 'pre-release\n', steps: CHECK_STEPS })])[0]!
  expect(old.at).toBe(null)
  expect(flowStates(gearFlowOf(FLOW_INDEX, null, 'pre-release', old.steps), old, null).map(step => step.state)).toEqual(['waiting', 'waiting', 'waiting'])

  const kit = flowKit(on, { isNewCore: false })
  // an older SCV's runs: no step being run, no stop time
  runFolder(kit, 'aaaa0001', { name: 'pre-release\n', steps: CHECK_STEPS })
  runFolder(kit, 'bbbb0002', { name: 'sample-deploy\n', steps: DEPLOY_STEPS, kind: 'confirm', wait: '4' })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // the waiting run is said, without a time; it can be gone on with (confirm · resume are old commands) but not dropped
  expect(await text(ui, /^확인 기다림/)).toBe('확인 기다림 1')
  expect((await ui.findAll({ type: 'Text', text: /단계 앞/ })).map(one => one.text)).toEqual(['sample-deploy · 4단계 앞'])
  expect(await has(ui, 'gear-goon-bbbb0002')).toBe(true)
  expect(await has(ui, 'gear-drop-bbbb0002')).toBe(false)
  await ui.press({ key: 'gear-open-pre-release' })
  const flow = await drawnFlow($)
  expect(flow.cells.map(cell => `${cell.glyph} ${cell.name}`)).toEqual(['○ build', '○ verify', '○ check-url'])
  expect(flow.links).toEqual(['────', '────'])
  expect(await drawnText($)).not.toContain('지금:')
  expect(await has(ui, 'gear-remove-pre-release')).toBe(false)
  expect(await drawnText($)).not.toContain('이럴 때')
  await ui.unmount()
})

// what a working session sends of its gear card: its runs' folders, its gears' flow lines, what its SCV can do
// (the viewer's clock in these tests stands at 1,000,000 ms)
const FLOW_HOST = (over: Record<string, unknown> = {}, shot: Record<string, unknown> = {}) =>
  HOST_STATE(over, {
    gearsText: FLOW_INDEX,
    gearWaits: 1,
    gearRunFiles: [fileOf('aaaa0001', waitingAt(4, 12 * MINUTE, DEPLOY_STEPS, 'sample-deploy', 1_000_000)), fileOf('bbbb0002', { name: 'pre-release\n', steps: CHECK_STEPS, at: '2' })],
    gearFlows: { 'sample-deploy': 'build | verify | @ | swap | check-url', 'lower-number': 'verify', 'pre-release': 'build | verify | check-url' },
    gearActs: ['drop', 'remove'],
    ...shot,
  })
const NEW_KEYS = ['gear-goon-aaaa0001', 'gear-drop-aaaa0001', 'gear-remove-lower-number']

test('gear-pane T30 거울 창 — 흐름과 알림 줄은 보이고, 누를 수 있다고 말하지 않은 작업 세션의 거울에는 이어가기 · 버리기 · 지우기 · 실행이 없다', async ($, on) => {
  const env = await startViewer($, on)
  const { acts: _acts, ...old } = FLOW_HOST()
  await hostSends($, old)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-lower-number' })
  await ui.press({ key: 'gear-open-pre-release' })
  expect(await text(ui, /^확인 기다림/)).toBe('확인 기다림 1')
  expect((await ui.findAll({ type: 'Text', text: /단계 앞/ })).map(one => one.text)).toEqual(['sample-deploy · 4단계 앞 · 12분 전'])
  expect((await drawnFlow($)).cells.map(cell => `${cell.glyph} ${cell.name}`)).toEqual(['● build', '◉ verify', '○ check-url'])
  expect(await text(ui, /^지금:/)).toBe('지금: 2/3 verify — 결과물을 검사한다')
  for (const key of [...NEW_KEYS, 'gear-run-pre-release', 'gear-run-lower-number', 'gear-wait-yes-sample-deploy', 'gear-remove-pre-release']) expect(await has(ui, key)).toBe(false)
  // the fold is this session's own: it folds here, and nothing goes to the working session
  await ui.press({ key: 'gears-toggle' })
  expect(await labelOf(ui, 'gears-toggle')).toBe('▸ 저장해 둔 일(기어) 3')
  expect(actsOf(env)).toHaveLength(0)
  await ui.unmount()
})

test('gear-pane T30b 거울 창 — 누를 수 있다고 말한 작업 세션의 거울에서는 실행 · 멈춤과 같은 규칙으로 ACT 가 가고, 여기서는 아무것도 돌지 않는다', async ($, on) => {
  const ok = (act: unknown) => parseAct(JSON.stringify(act))
  expect(MIRROR_ACTS).toBeGreaterThanOrEqual(MIRROR_ACTS_RUNS)
  expect(ok({ do: 'gearGoOn', token: 'aaaa0001' })).toEqual({ do: 'gearGoOn', token: 'aaaa0001' })
  expect(ok({ do: 'gearDrop', token: 'aaaa0001', argv: ['rm'] })).toEqual({ do: 'gearDrop', token: 'aaaa0001' })
  expect(ok({ do: 'gearDrop', token: '../x' })).toBeNull()
  expect(ok({ do: 'gearDrop', token: 'AAAA0001' })).toBeNull()
  expect(ok({ do: 'gearGoOn' })).toBeNull()
  expect(ok({ do: 'gearRemove', name: 'lower-number' })).toEqual({ do: 'gearRemove', name: 'lower-number' })
  expect(ok({ do: 'gearRemove', name: 'x; rm -rf y' })).toBeNull()
  expect(actLabel({ do: 'gearDrop', token: 'aaaa0001' })).toBe('멈춘 기어 실행 버리기 — aaaa0001')
  expect(actLabel({ do: 'gearRemove', name: 'lower-number' })).toBe('기어 지우기 — lower-number')

  const env = await startViewer($, on)
  // a working session of the version before these presses: the older controls are there, the new ones are not
  await hostSends($, FLOW_HOST({ acts: MIRROR_ACTS_RUNS - 1 }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-lower-number' })
  expect(await has(ui, 'gear-run-lower-number')).toBe(true)
  for (const key of NEW_KEYS) expect(await has(ui, key)).toBe(false)
  await hostSends($, FLOW_HOST())
  for (const key of NEW_KEYS) expect(await has(ui, key)).toBe(true)
  // a working session whose SCV has no drop · remove: 이어가기 alone
  await hostSends($, FLOW_HOST({}, { gearActs: [] }))
  expect(await has(ui, 'gear-goon-aaaa0001')).toBe(true)
  expect(await has(ui, 'gear-drop-aaaa0001')).toBe(false)
  expect(await has(ui, 'gear-remove-lower-number')).toBe(false)
  await hostSends($, FLOW_HOST())

  await ui.press({ key: 'gear-goon-aaaa0001' })
  expect(actsOf(env).at(-1)).toBe('{"do":"gearGoOn","token":"aaaa0001"}')
  expect(await text(ui, /^작업 세션에 보냄/)).toBe(WAITING)
  await ui.press({ key: 'gear-drop-aaaa0001' })
  expect(actsOf(env).at(-1)).toBe('{"do":"gearDrop","token":"aaaa0001"}')
  // 지우기 is asked about here first; only the confirmed one goes
  await ui.press({ key: 'gear-remove-lower-number' })
  await settle()
  expect(actsOf(env)).toHaveLength(2)
  expect(await text(ui, /지울까요/)).toBe('lower-number 를 지울까요? 기어 글이 지워집니다(톱니는 남음)')
  await ui.press({ key: 'gear-remove-yes' })
  await settle()
  expect(actsOf(env).at(-1)).toBe('{"do":"gearRemove","name":"lower-number"}')
  // the question the working session opened for the stopped run: its 실행 · 취소 go there, as before
  const question = { kind: 'confirm', from: 'card', picked: {}, input: '', lines: ['이 단계 앞에서 멈춰 있음 — 4/5 swap — 서버의 판을 바꾼다'], teeth: ['swap'], wait: { token: 'aaaa0001', step: '4' }, startedAt: 1_000_000 }
  await hostSends($, FLOW_HOST({ gearForms: { 'sample-deploy': question }, gearOpen: 'sample-deploy', gearRecent: ['sample-deploy'] }))
  expect((await drawnFlow($)).cells.map(cell => cell.glyph)).toEqual(['●', '●', '●', '◆', '○'])
  expect(await has(ui, 'gear-wait-yes-sample-deploy')).toBe(false)
  await ui.press({ key: 'gear-confirm-yes-sample-deploy' })
  expect(actsOf(env).at(-1)).toBe('{"do":"gearConfirm","name":"sample-deploy","isYes":true}')
  // no gear command ran in this session for any of these presses
  expect(env.gearCalls).toHaveLength(0)
  expect(env.spawns).toHaveLength(0)
  await ui.unmount()
})

test('gear-pane T30c 작업 세션은 거울의 이어가기 · 버리기 · 지우기를 자기 버튼과 같은 함수로 한다 — 자기 실행 폴더에 없는 표와 목록에 없는 기어는 아무것도 하지 않는다', async ($, on) => {
  const kit = flowKit(on)
  runFolder(kit, 'aaaa0001', waitingAt(4, 12 * MINUTE))
  await start($)
  await $.session.receive(hello())
  const state = lastSent(kit)
  expect(state.acts).toBe(MIRROR_ACTS)
  expect(state.snapshot.gearActs).toEqual(['drop', 'remove', 'set-confirm'])
  expect(state.snapshot.gearWaits).toBe(1)
  expect(state.snapshot.gearFlows['sample-deploy']).toBe('build | verify | @ | swap | check-url')
  expect((state.snapshot.gearRunFiles as GearRunFile[]).map(file => file.token)).toEqual(['aaaa0001'])

  // nothing of this session is touched by a token or a name it does not hold
  await actFrom($, { do: 'gearDrop', token: 'ffff9999' })
  await actFrom($, { do: 'gearGoOn', token: 'ffff9999' })
  await actFrom($, { do: 'gearRemove', name: 'no-such-gear' })
  expect(kit.gearCalls).toHaveLength(0)
  // 이어가기: the question opens here (and travels with the state); nothing runs
  await actFrom($, { do: 'gearGoOn', token: 'aaaa0001' })
  expect(lastSent(kit).gearForms['sample-deploy'].wait).toEqual({ token: 'aaaa0001', step: '4' })
  expect(lastSent(kit).gearOpen).toBe('sample-deploy')
  expect(kit.gearCalls).toHaveLength(0)
  expect(kit.spawns).toHaveLength(0)
  // 버리기: SCV's drop command, once, in the project folder
  kit.proc.stdout = 'GEAR_DROPPED: aaaa0001\n'
  await actFrom($, { do: 'gearDrop', token: 'aaaa0001' })
  expect(kit.gearCalls).toEqual(['run drop aaaa0001'])
  expect(lastSent(kit).snapshot.gearWaits).toBe(0)
  expect(lastSent(kit).gearForms['sample-deploy']).toBeUndefined()
  expect(await drawnText($)).toContain('거울에서: 멈춘 기어 실행 버리기 — aaaa0001')
  // 지우기: SCV's remove command; its refusal goes back on the card's own line
  kit.proc.stdout = ''
  kit.procEnd.exitCode = 1
  kit.procEnd.stderr = 'GEAR_ERROR: 지울 수 없음 — release-all 의 흐름이 이 기어를 씁니다\n'
  await actFrom($, { do: 'gearRemove', name: 'lower-number' })
  expect(kit.gearCalls.at(-1)).toBe('run remove lower-number')
  expect(lastSent(kit).paneNote).toBe('지울 수 없음 — release-all 의 흐름이 이 기어를 씁니다')
})

test('gear-pane T31 기어가 없는 프로젝트의 칸은 전과 같다 — 제목 한 줄과 안내 한 줄, 접는 줄도 버튼도 없다', async ($, on) => {
  const kit = engine(on, {}, { at: FLOW_NOW })
  withProject(kit, { index: null })
  kit.extra[`${CORE_DIR}/scripts/gear.sh`] = NEW_GEAR_SH
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const nodes = nodesOf(await $.ui.render({ ...PANE, surface: 'desktop' } as never))
  const card = nodes.find(node => node.props?.borderStyle === 'round' && wordsIn(node).startsWith('저장해 둔 일(기어) 0'))
  // the card as it was drawn before the fold: one bold title, one dim line
  expect(JSON.stringify(card?.children)).toBe(
    JSON.stringify([
      {
        type: 'Box',
        props: { flexDirection: 'column' },
        children: [
          { type: 'Text', props: { bold: true, weight: 'semibold' }, children: ['저장해 둔 일(기어) 0'] },
          { type: 'Text', props: { dimColor: true }, children: ['이 프로젝트에 기어가 없습니다 — 되풀이하는 일을 기어로 만들어 달라고 하면 여기에 보입니다.'] },
        ],
      },
    ]),
  )
  for (const key of ['gears-toggle', 'gears-fold']) expect(await has(ui, key)).toBe(false)
  expect(kit.gearCalls).toHaveLength(0)
  await ui.unmount()
})

// a gear index a person wrote in English, so any Korean left on the screen is the pane's own
const FLOW_INDEX_EN = [
  'build\ttooth\teffect\tnone\tbundle\tmake the bundle\t',
  'verify\ttooth\tpure\tbundle\tbundle\tcheck the bundle\t',
  'swap\ttooth\toutward\tbundle\turl\tswap the live version\t',
  'check-url\ttooth\tpure\turl\turl\tsee that the address opens\t',
  'sample-deploy\tgear\tjudge\tserver\turl\tput this folder on the test server\ttest server deploy',
  'lower-number\tgear\tpure\tnumber\tnumber\tlower a number\tlower number',
  'pre-release\tgear\teffect\tnone\tverdict\tcheck before a release\trelease check',
].join('\n')
// the screens of T14 · T19 · T20 · T21 · T23 · T25 · T26 · T28 in a language, all in one text
const flowScreens = async ($: Engine, on: On, settings: string) => {
  const kit = flowKit(on, { settings, index: `${FLOW_INDEX_EN}\nrelease-all\tgear\tjudge\tnone\turl\trelease everything\trelease all` })
  kit.extra['scv/gears/release-all/GEAR.md'] = 'flow: pre-release | sample-deploy\n\n# release-all\n'
  kit.extra['scv/gears/teeth/swap.sh'] = 'rsync -a out/ server:/srv/app\n'
  runFolder(kit, 'aaaa0001', waitingAt(4, 12 * MINUTE))
  runFolder(kit, 'bbbb0002', { name: 'pre-release\n', steps: CHECK_STEPS, at: '2' })
  runFolder(kit, 'cccc0003', waitingAt(1, 3 * HOUR + 5 * MINUTE, 'tooth\tverify\n', 'lower-number'))
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const screens = [await drawnText($)]
  const look = async (key: string) => {
    if (!(await has(ui, key))) return
    await ui.press({ key })
    await settle()
    screens.push(await drawnText($))
  }
  // folded and unfolded, the row of a waiting run, the question of a stopped run, a refusal and a removal asked about
  for (const key of ['gears-toggle', 'gears-toggle', 'gear-open-sample-deploy', 'gear-remove-sample-deploy', 'gear-goon-aaaa0001']) await look(key)
  kit.proc.stdout = 'GEAR_DROPPED: cccc0003\n'
  await look('gear-drop-cccc0003')
  kit.proc.stdout = ''
  // a gear that runs (started in the conversation), then one asked about before it is removed
  await look('gear-open-pre-release')
  await look('gear-open-lower-number')
  await look('gear-remove-lower-number')
  await look('gear-remove-no')
  // a run that fails, then one that ends well
  noRunFolder(kit, 'bbbb0002')
  kit.spawnPlans.push({ pieces: [], err: 'GEAR_ERROR: 2단계 verify — 종료 코드 3\nboom\n', code: 1 }, { pieces: ['https://sample.test/\n'], code: 0 })
  await look('gear-run-pre-release')
  await look('gear-run-pre-release')
  await ui.unmount()

  return { kit, drawn: screens.join('\n') }
}

test('gear-pane T32 영어 — 새 글에 한국어가 남지 않는다', async ($, on) => {
  const { drawn } = await flowScreens($, on, EN)
  for (const said of [
    '▸ Saved work (gears) 4',
    ' · waiting for a yes: 2',
    'Waiting for a yes: 2',
    'sample-deploy · before step 4 · 12m ago',
    'lower-number · before step 1 · 3h 5m ago',
    'Go on',
    'Drop',
    'changes files',
    'reaches outside',
    '@ judgment',
    'Waiting for a yes: 4/5 swap — swap the live version',
    'A step that reaches outside — it runs only after you answer Run',
    'Cannot delete — the flow of release-all uses this gear',
    'Stopped before this step — 4/5 swap — swap the live version',
    'Now: 2/3 verify — check the bundle',
    'Dropped — the stopped run of lower-number (that step did not run)',
    "Delete lower-number? The gear's text is deleted (its teeth stay)",
    'Failed: 2/3 verify — exit code 3',
    'Done · 3 steps',
    'Gave back:',
  ])
    expect(drawn).toContain(JSON.stringify(said))
  // SCV's own error line is a text SCV wrote: the pane keeps the step word in it as written
  expect(koreanLeft(drawn, ['"한국어"'])).toEqual([])
})

test('gear-pane T32 일본어 — 새 글에 한국어가 남지 않는다', async ($, on) => {
  const { drawn } = await flowScreens($, on, JA)
  for (const said of ['▸ 保存した作業(ギア) 4', ' · 確認待ち 2', 'sample-deploy · ステップ 4 の前 · 12分前', '続ける', '捨てる', 'ファイル変更', '@ 判断', '確認待ち: 4/5 swap — swap the live version', '現在: 2/3 verify — check the bundle', '失敗: 2/3 verify — 終了コード 3', '完了 · 3 ステップ'])
    expect(drawn).toContain(JSON.stringify(said))
  expect(koreanLeft(drawn, ['"한국어"'])).toEqual([])
})

test('gear-pane T32b 번역표 — 새 글의 줄이 영어 · 일본어에 모두 있다', () => {
  const en = toLang(PACKS.english ?? null)
  const ja = toLang(PACKS.japanese ?? null)
  for (const text of [
    '▸ 저장해 둔 일(기어) 3',
    ' · 확인 기다림 1',
    '확인 기다림 2',
    'sample-deploy · 4단계 앞 · 12분 전',
    'sample-deploy · 4단계 앞 · 방금',
    '이어가기',
    '버리기',
    '순수',
    '파일 바꿈',
    '밖으로',
    '판단',
    '표시 없음',
    '@ 판단',
    '지금: 3/5 @ 판단 — Claude 가 앞 단계 결과를 읽고 정함 · 20초',
    '확인 기다림: 4/5 swap — swap it',
    '끝남 · 5단계 · 12초',
    '끝남 · 5단계',
    '실패: 2/5 verify — 종료 코드 1',
    '실패 — 종료 코드 1',
    '멈춤: 2/5 verify — 누른 대로 멈춤',
    '멈춤: 2/5 verify — 창이 다시 불리면서 끊김',
    '밖으로 나가는 단계 — 실행이라고 답해야 돕니다',
    'Claude 가 앞 단계 결과를 읽는 중',
    '돌려준 값:',
    '돌려준 값 없음',
    '이 단계 앞에서 멈춰 있음 — 4/5 swap — swap it',
    '이어갈 수 없음 — 이미 끝났거나 버린 실행입니다',
    '답하지 않음 — 그 실행은 이미 끝났거나 다른 단계에 서 있습니다',
    '이어갈 수 없음 — 목록에 없는 기어: x',
    '버림 — sample-deploy 의 멈춘 실행(그 단계는 돌지 않음)',
    '버리지 못함 — 멈춰 있는 실행만 버린다 — 돌고 있는 실행: aaaa0001',
    '버리지 못함 — 모르는 표이거나 이미 끝난 실행: aaaa0001',
    '버리지 못함 — 명령을 돌리지 못했습니다',
    '버리지 못함 — 이 SCV 는 이 명령을 모릅니다',
    '버리지 못함 — 종료 코드 2',
    'sample-deploy 를 지울까요? 기어 글이 지워집니다(톱니는 남음)',
    '되돌리기: 저장소 기록에서 되살림(올리지 않은 기어는 되살릴 수 없음)',
    '이름 없는 기어 · 4단계 앞',
    '지울 수 없음 — release-all 의 흐름이 이 기어를 씁니다',
    '지울 수 없음 — 돌고 있거나 멈춰 있는 실행이 있습니다(aaaa0001)',
    '지울 수 없음 — build 는 톱니입니다(기어만 지웁니다)',
    '지울 수 없음 — 사전에 없는 기어: x',
    '지울 수 없음 — 쓸 수 없는 이름',
    '지울 수 없음 — 기어 글이 없다: x',
    '지우지 못함 — 종료 코드 2',
    '지움: sample-deploy — 기어 글을 지움(톱니는 남음)',
    '밖으로 나갈 때 물어보기  켬',
    '밖으로 나갈 때 물어보기  끔',
    '바꾸지 못함 — 종료 코드 2',
    'deploy-site: 밖으로 나갈 때 묻지 않음',
    'deploy-site: 밖으로 나갈 때 물어봄',
    ' · 묻지 않음',
    '거울에서: 멈춘 기어 실행 이어가기 — aaaa0001 · 17:40',
    '거울에서: 멈춘 기어 실행 버리기 — aaaa0001 · 17:40',
    '거울에서: 기어 지우기 — sample-deploy · 17:40',
  ]) {
    expect(/[가-힣]/.test(en(text)) ? `en: ${text} → ${en(text)}` : '').toBe('')
    expect(/[가-힣]/.test(ja(text)) ? `ja: ${text} → ${ja(text)}` : '').toBe('')
  }
  expect(en('sample-deploy · 4단계 앞 · 12분 전')).toBe('sample-deploy · before step 4 · 12m ago')
  expect(en('끝남 · 5단계 · 12초')).toBe('Done · 5 steps · 12s')
  expect(ja('끝남 · 5단계 · 12초')).toBe('完了 · 5 ステップ · 12秒')
  expect(en('지금: 2/5 verify — check it · 12초')).toBe('Now: 2/5 verify — check it · 12s')
})

// ── pane: the pictures of the last exchanges are drawn again after a clear ───────
import { VISUAL_LIMIT, VISUAL_TOOL, clearKeptOf, hasVisuals, keepVisual, parseVisualPick, talkWith, visualBrief, visualOf, visualsToShow } from './model'
import type { Visual } from './model'

const widget = (title: string, code = `<div style="padding:4px">${title} — "그림" 한 장</div>`) => ({ title, widget_code: code, loading_messages: ['그리는 중'] })
const drawn = (title: string, at = 1, code?: string): Visual => visualOf(VISUAL_TOOL, widget(title, code), at) as Visual
const BIG = `<div>${'가'.repeat(VISUAL_LIMIT)}</div>`

test('visuals T1 · T2 그림 도구의 호출만 그림으로 가리고, 한 턴의 그림이 차례로 모인다', () => {
  const sent = widget('a_chart')
  const one = visualOf(VISUAL_TOOL, { tool: VISUAL_TOOL, tool_use_id: 'x', ...sent }, 7)
  // the three values the tool takes, as they were sent — nothing else of the call
  expect(one).toEqual({ tool: VISUAL_TOOL, input: sent, title: 'a_chart', size: JSON.stringify(sent).length, at: 7 })
  expect(visualOf('Bash', { command: 'ls' }, 7)).toBeNull()
  expect(visualOf(VISUAL_TOOL, { title: 'x', widget_code: 42 }, 7)).toBeNull()
  expect(visualOf(VISUAL_TOOL, { title: 'x', widget_code: '' }, 7)).toBeNull()

  const kept = ['a', 'b', 'c'].reduce<Visual[]>((list, title) => keepVisual(list, drawn(title)), [])
  expect(kept.map(visual => visual.title)).toEqual(['a', 'b', 'c'])
})

test('visuals T3 그림은 직전 대화 3개 안에서만 남는다 — 그림이 없는 대화는 지금과 같은 값이다', () => {
  const plain = { user: '둘째', answer: '답' }
  expect(talkWith(plain, [])).toBe(plain)
  const talks = [
    talkWith({ user: '첫째', answer: '답' }, [drawn('first')]),
    talkWith(plain, []),
    talkWith({ user: '셋째', answer: '답' }, [drawn('third_a'), drawn('third_b')]),
    talkWith({ user: '넷째', answer: '답' }, []),
  ].reduce<Talk[]>((list, talk) => keepTalk(list, talk), [])

  expect(talks.map(talk => talk.user)).toEqual(['둘째', '셋째', '넷째'])
  expect(talks.flatMap(talk => talk.visuals ?? []).map(visual => visual.title)).toEqual(['third_a', 'third_b'])
  expect(talks[0]).toEqual({ user: '둘째', answer: '답' })
  // a turn with a picture and no words is still an exchange; one with nothing is not
  expect(keepTalk([], talkWith({ user: '', answer: '' }, [drawn('only')]))).toHaveLength(1)
  expect(keepTalk([], { user: '', answer: '' })).toHaveLength(0)
})

test('visuals T4 · T5 가장 새 그림 2개를 그린 차례대로 고르고, 통째로 실을 수 없는 그림은 빼고 제목만 남긴다', () => {
  const talks: Talk[] = [
    talkWith({ user: '1', answer: 'a' }, [drawn('old')]),
    { user: '2', answer: 'a' },
    talkWith({ user: '3', answer: 'a' }, [drawn('n1'), drawn('n2'), drawn('n3')]),
  ]
  const pick = visualsToShow(talks)
  expect(pick.shown.map(visual => visual.title)).toEqual(['n2', 'n3'])
  // pictures left out for the count alone are not named
  expect(pick.left).toEqual([])
  expect(visualsToShow([])).toEqual({ shown: [], left: [] })
  expect(hasVisuals(visualsToShow([{ user: '1', answer: 'a' }]))).toBe(false)

  const big = drawn('too_big', 1, BIG)
  expect(big.size).toBeGreaterThan(VISUAL_LIMIT)
  const withBig = visualsToShow([talkWith({ user: '1', answer: 'a' }, [drawn('k1'), drawn('k2'), big])])
  expect(withBig.shown.map(visual => visual.title)).toEqual(['k1', 'k2'])
  expect(withBig.left).toEqual(['too_big'])
  // what is carried is whole: the input equals what was sent
  expect(withBig.shown.map(visual => visual.input)).toEqual([widget('k1'), widget('k2')])
  // a picture too large that is older than the ones chosen is not named either
  expect(visualsToShow([talkWith({ user: '1', answer: 'a' }, [big, drawn('k1'), drawn('k2')])]).left).toEqual([])
})

test('visuals T6 보관한 값에서 그림을 읽는다 — 옛 값과 모양이 틀린 값은 그림 없이 나머지만', () => {
  const visuals = { shown: [drawn('a_chart'), drawn('b_flow')], left: ['too_big'] }
  expect(parseClearKept({ before: 62, at: 1_000, board: NO_JOBS, visuals }, 2_000)).toEqual({ before: 62, at: 1_000, board: NO_JOBS, visuals })
  const old = parseClearKept({ before: 62, at: 1_000, board: NO_JOBS }, 2_000)
  expect(old).toEqual({ before: 62, at: 1_000, board: NO_JOBS })
  expect(old?.visuals).toBeUndefined()
  const odd = { shown: [{ ...drawn('a_chart'), input: { title: 'a_chart', widget_code: 42, loading_messages: [] } }], left: [] }
  expect(parseClearKept({ before: 62, at: 1_000, board: NO_JOBS, visuals: odd }, 2_000)).toEqual({ before: 62, at: 1_000, board: NO_JOBS })
  expect(parseVisualPick({ shown: [], left: [] })).toBeNull()
  expect(parseVisualPick({ shown: [{ ...drawn('x'), tool: 'Bash' }], left: [] })).toBeNull()
  expect(parseVisualPick(null)).toBeNull()
})

test('visuals T7 · T8 안내에 도구 이름과 보낼 값이 그대로 실리고, 보내는 글은 있는 것만 말한다', () => {
  const pick = { shown: [drawn('a_chart'), drawn('b_flow')], left: ['too_big'] }
  const lines = (visualBrief(pick) ?? '').split('\n')
  expect(lines).toHaveLength(4)
  expect(lines[0]).toContain('[SCV 비우기 전 그림]')
  expect(lines[0]).toContain(VISUAL_TOOL)
  expect(lines[0]).toContain(`<${REPIN_TAG}>`)
  expect(lines[0]).toContain('글자 하나 바꾸지 않고 그대로')
  expect([JSON.parse(lines[1] ?? '{}'), JSON.parse(lines[2] ?? '{}')]).toEqual([widget('a_chart'), widget('b_flow')])
  expect(lines[3]).toContain('too_big')
  expect(visualBrief({ shown: [], left: [] })).toBeNull()
  expect(visualBrief(null)).toBeNull()
  // nothing can be drawn again: the titles alone
  const none = (visualBrief({ shown: [], left: ['too_big'] }) ?? '').split('\n')
  expect(none).toHaveLength(2)
  expect(none[0]).not.toContain(VISUAL_TOOL)

  // the list alone: the words are as they were
  expect(afterClearPrompt(2, false, true)).toBe(afterClearPrompt(2))
  expect(afterClearPrompt(0, false)).toBe(afterClearPrompt(0))
  expect(afterClearPrompt(2)).not.toContain('비우기 전 그림')
  // both: the list first, the pictures next, then what is left
  const both = afterClearPrompt(2, true)
  expect(both.split('\n')).toHaveLength(3)
  expect(both.indexOf('할 일 목록을 다시 띄우세요')).toBeLessThan(both.indexOf('[SCV 비우기 전 그림]'))
  expect(both.indexOf('[SCV 비우기 전 그림]')).toBeLessThan(both.indexOf('끝나지 않은 단계를 묻지 않고 이어서 하세요'))
  // pictures alone: no word of a list
  const alone = afterClearPrompt(0, true, false)
  expect(alone.startsWith(`<${REPIN_TAG}>\n`)).toBe(true)
  expect(alone.endsWith(`\n</${REPIN_TAG}>`)).toBe(true)
  expect(alone.split('\n')).toHaveLength(3)
  expect(alone).toContain('[SCV 비우기 전 그림]')
  expect(alone).not.toContain('할 일 목록')
  expect(alone).toContain('새 일을 시작하지는 마세요')
})

// A turn that draws `titles` with the drawing tool (after the list tool when `items` is given), ending `percent` full.
const drawnTurn = async ($: Engine, opts: { percent: number }, titles: string[], percent: number, items: Repin['items'] | null = null) => {
  await $.turn.start({ text: '그려 줘', turnId: 't1' })
  if (items) await $.tool.call({ tool: LIST_TOOL, items } as never)
  for (const title of titles) await $.tool.call({ tool: VISUAL_TOOL, ...widget(title) } as never)
  opts.percent = percent
  await $.turn.complete({ turnId: 't1', answer: '그렸습니다', durationMs: 1, isAborted: false, reason: 'answer' } as never)
  await settle()
}
const submittedBy = (on: On) => {
  const submitted: string[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)

    return { text: e.text } as never
  })

  return submitted
}

test('visuals T9 비우면 그림이 든 안내가 새 대화에 실리고 글이 한 번 나간다 — 목록이 없어도', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted = submittedBy(on)
  await start($)
  await drawnTurn($, opts, ['a_chart', 'b_flow', 'c_table'], 62)

  expect(seen.commands).toEqual(['clear'])
  expect(submitted).toEqual([afterClearPrompt(0, true, false)])
  const first = seen.firstText.join('\n')
  expect(first).toContain('[SCV 비우기 전 그림]')
  // the newest two, in the order drawn, each input as it was sent
  expect(first).toContain([JSON.stringify(widget('b_flow')), JSON.stringify(widget('c_table'))].join('\n'))
  expect(first).not.toContain('a_chart')
  expect(first).not.toContain('비우기 전 할 일 목록')
  // the row of the last exchanges is as before: words only
  expect(seen.pages[0]).toContain('직전 대화 1 / 1')
  expect(seen.pages[0]).not.toContain('widget_code')
  expect(kit.store.has(CLEAR_KEY)).toBe(false)
})

test('visuals T9 목록과 그림이 모두 있으면 글은 하나이고 목록 다음에 그림을 말한다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted = submittedBy(on)
  await start($)
  await drawnTurn($, opts, ['a_chart'], 62, REPIN_ITEMS)

  expect(submitted).toEqual([afterClearPrompt(2, true, true)])
  const first = seen.firstText.join('\n')
  expect(first).toContain(repinBrief({ tool: LIST_TOOL, items: REPIN_ITEMS }) ?? 'none')
  expect(first).toContain(JSON.stringify(widget('a_chart')))
  expect(first.indexOf('[SCV 비우기 전 할 일 목록]')).toBeLessThan(first.indexOf('[SCV 비우기 전 그림]'))
})

test('visuals T10 그림이 없던 대화를 비우면 보관하는 값 · 안내 · 보내는 글이 지금과 같다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted = submittedBy(on)
  await start($)
  await listedTurn($, opts, REPIN_ITEMS, 62)

  expect(seen.cleared).toBe(1)
  // what is kept for such a clear has the keys it had before pictures were carried — no place for pictures
  const repin: Repin = { tool: LIST_TOOL, items: REPIN_ITEMS }
  const none = { shown: [], left: [] }
  expect(Object.keys(clearKeptOf({ before: 62, at: 1_000, board: NO_JOBS, repin, pictures: none }))).toEqual(['before', 'at', 'board', 'repin'])
  expect(Object.keys(clearKeptOf({ before: 62, at: 1_000, board: NO_JOBS, repin: null, pictures: none }))).toEqual(['before', 'at', 'board'])
  expect(clearKeptOf({ before: 62, at: 1_000, board: NO_JOBS, repin: null, pictures: { shown: [drawn('a')], left: [] } }).visuals?.shown).toHaveLength(1)
  expect(submitted).toEqual([afterClearPrompt(2)])
  expect(seen.firstText.join('\n')).not.toContain('비우기 전 그림')
})

test('visuals T11 사람이 직접 비운 뒤 · 비우기가 확인되지 않은 때 · 거울 세션에서는 그림도 보내지 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted = submittedBy(on)
  await start($)
  await drawnTurn($, opts, ['a_chart'], 10)
  // the person's own /clear: nothing was kept by the mod, and the pictures are forgotten with the exchanges
  await $.session.end({ reason: 'clear', sessionId: 'local-id', resume: { id: 'local-id' } } as never)
  const started = await $.classic.SessionStart({ source: 'clear' } as never)
  await settle()

  expect(seen.commands).toEqual([])
  expect(submitted).toEqual([])
  expect((started.additionalContext ?? []).join('\n')).not.toContain('비우기 전 그림')
})

test('visuals T11 비우기가 확인되지 않으면 그림이 있어도 글을 보내지 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10, clear: 'idle' as const }
  const seen = clearEngine($, on, kit, opts)
  const submitted = submittedBy(on)
  await start($)
  await drawnTurn($, opts, ['a_chart'], 62)

  expect(seen.cleared).toBe(0)
  expect(submitted).toEqual([])
})

test('visuals T11 거울 세션은 그림이 있어도 비우지도 글을 보내지도 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  kit.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted = submittedBy(on)
  await start($)
  const asked = await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  expect(asked.text).toContain('거울 요청을 보냈습니다')
  await drawnTurn($, opts, ['a_chart'], 62)

  expect(seen.commands).not.toContain('clear')
  expect(submitted).toEqual([])
})

test('visuals T12 앞선 턴에 그린 그림은 세션의 상태 칸에 남아, 그림 없는 턴 뒤에 비워도 다시 실린다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  withRecord(kit)
  const opts = { hasTurns: true, percent: 10 }
  const seen = clearEngine($, on, kit, opts)
  const submitted = submittedBy(on)
  await start($)
  // drawn in a turn that ends with room left: nothing is cleared yet
  await drawnTurn($, opts, ['a_chart'], 10)
  expect(seen.cleared).toBe(0)
  // a turn that stops before it ends leaves no picture behind for the next one
  await $.turn.start({ text: '멈출 턴', turnId: 't2' })
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('half_done') } as never)
  await $.turn.start({ text: '다음 턴', turnId: 't3' })
  opts.percent = 62
  await $.turn.complete({ turnId: 't3', answer: '끝', durationMs: 1, isAborted: false, reason: 'answer' } as never)
  await settle()

  expect(seen.cleared).toBe(1)
  expect(submitted).toEqual([afterClearPrompt(0, true, false)])
  const first = seen.firstText.join('\n')
  expect(first).toContain(JSON.stringify(widget('a_chart')))
  expect(first).not.toContain('half_done')
})

// ── version row · update · reload ────────────────────────────────────────────

// What every command answers in these tests: SCV's diagnosis lines and the pane's release tags in one text (each
// reader takes its own lines), then whatever the update engine is to say.
const checkOut = (scvLatest: string, panelLatest: string, more = '') =>
  `INSTALLED_VERSION: 0.112.0\nMARKETPLACE_NAME: scv-claude-code\nPLUGIN_NAME: scv\nLATEST_VERSION: ${scvLatest}\nUP_TO_DATE: yes\n` +
  `aaa\trefs/tags/scv-dashboard--v0.9.2\nbbb\trefs/tags/scv-dashboard--v${panelLatest}\n${more}`

// The version row's label as the drawn tree carries it: a Text whose only child is the word (the plan's title here
// has the word in it too).
const VERSION_LABEL = '["버전"]'

// A project with SCV installed and both manifests on disk (isRead false: neither), and the newest versions the
// commands answer with.
const versionKit = (on: On, opts: { isRead?: boolean; scvLatest?: string; panelLatest?: string; more?: string; isClockMocked?: boolean; files?: Files } = {}) => {
  const kit = engine(on, opts.files ?? { a: plan({ title: '버전 줄', status: 'in_progress', steps: ['[x] a', '[x] b', '[x] c', 'd', 'e', 'f', 'g', 'h'] }) }, { at: 1_000_000 }, {}, opts.isClockMocked === true)
  withProject(kit)
  if (opts.isRead !== false) {
    // the longer ending first: the engine answers with the first one a path ends with
    kit.extra[`${CORE_DIR}/.claude-plugin/plugin.json`] = JSON.stringify({ name: 'scv', version: '0.112.0' })
    kit.extra['.claude-plugin/plugin.json'] = JSON.stringify({ name: 'scv-dashboard', version: '0.12.0' })
  }
  kit.proc.stdout = checkOut(opts.scvLatest ?? '0.112.0', opts.panelLatest ?? '0.12.0', opts.more)
  const commands: string[] = []
  const reload = { text: 'Reloaded: 3 plugins · 26 skills · 8 agents · 10 hooks', isThrown: false }
  on('command.run', (_, e) => {
    commands.push(e.command)
    if (e.command === 'reload-plugins' && reload.isThrown) throw new Error('refused')

    return { text: e.command === 'reload-plugins' ? reload.text : '' }
  })
  const updates = () => kit.runs.filter(one => one.argv[1]?.endsWith('/scripts/update.sh') && one.argv[2] === 'apply')
  const checks = () => kit.runs.filter(one => (one.argv[1]?.endsWith('/scripts/update.sh') && one.argv.length === 2) || one.argv[1] === 'ls-remote')

  return { ...kit, commands, reload, updates, checks }
}

const REFUSAL = "/reload-plugins isn't available over a remote connection in this session."

test('version T1 진단 글에서 지금 판과 최신 판을 읽는다', () => {
  expect(parseUpdateCheck(checkOut('0.112.0', '0.12.0'))).toEqual({ now: '0.112.0', latest: '0.112.0' })
  expect(parseUpdateCheck(checkOut('0.113.0', '0.12.0'))).toEqual({ now: '0.112.0', latest: '0.113.0' })
  expect(parseUpdateCheck('INSTALLED_VERSION: 0.112.0\nLATEST_VERSION: (unavailable — 네트워크 없음)\nUP_TO_DATE: unknown\n')).toEqual({ now: '0.112.0', latest: null })
  expect(parseUpdateCheck('아무 줄도 없는 글')).toBe(null)
  expect(manifestVersion('{"name":"scv","version":"0.112.0"}')).toBe('0.112.0')
  expect(manifestVersion('{"name":"scv"}')).toBe(null)
  expect(manifestVersion('깨진 글')).toBe(null)
})

test('version T2 태그 줄들에서 창의 가장 높은 판을 숫자 순으로 고른다', () => {
  const lines = ['aaa\trefs/tags/scv-dashboard--v0.9.2', 'bbb\trefs/tags/scv-dashboard--v0.10.0', 'ccc\trefs/tags/scv-dashboard--v0.12.0', 'ddd\trefs/tags/other-mod--v9.9.9', 'eee\trefs/tags/scv-dashboard--vnext'].join('\n')
  expect(latestTagVersion(lines)).toBe('0.12.0')
  expect(latestTagVersion('scv-dashboard--v0.9.2\nscv-dashboard--v0.10.0\n')).toBe('0.10.0')
  expect(latestTagVersion('ddd\trefs/tags/other-mod--v9.9.9\n')).toBe(null)
  expect(compareVersions('0.9.2', '0.10.0')).toBeLessThan(0)
  expect(compareVersions('0.12.0', '0.12.0')).toBe(0)
})

test('version T3 버전 줄의 글과 업데이트 버튼의 켜짐', () => {
  const both = versionsOf({ now: '0.112.0', latest: '0.112.0' }, { now: '0.12.0', latest: '0.12.0' }, 1)
  const scvNew = versionsOf({ now: '0.112.0', latest: '0.113.0' }, { now: '0.12.0', latest: '0.12.0' }, 1)
  const panelNew = versionsOf({ now: '0.112.0', latest: '0.112.0' }, { now: '0.12.0', latest: '0.13.0' }, 1)
  const unread = versionsOf({ now: '0.112.0', latest: '0.112.0' }, { now: '0.12.0', latest: null }, 1)
  expect([both, scvNew, panelNew, unread].map(versionText)).toEqual([
    'scv 0.112.0 · panel 0.12.0',
    'scv 0.112.0 → 0.113.0 · panel 0.12.0',
    'scv 0.112.0 · panel 0.12.0 → 0.13.0',
    'scv 0.112.0 · panel 0.12.0',
  ])
  expect([both, scvNew, panelNew, unread].map(hasNewer)).toEqual([false, true, true, false])
  expect([both, scvNew, panelNew, unread].map(one => versionRow(one, NO_UPDATE_RUN)?.isOn)).toEqual([false, true, true, false])
  // while it runs the button is off and says so; with no version read there is no row
  expect(versionRow(scvNew, { state: 'updating', note: null })).toEqual({ text: 'scv 0.112.0 → 0.113.0 · panel 0.12.0', isOn: false, isBusy: true, isUpdated: false, label: '올리는 중…', note: null })
  expect(versionRow(NO_VERSIONS, NO_UPDATE_RUN)).toBe(null)
  expect(versionText(versionsOf({ now: '0.112.0', latest: null }, null, 0))).toBe('scv 0.112.0')
})

test('version T4 버전 줄이 폴더 줄 위에 그려지고, 업데이트 버튼 · 갱신 버튼이 차례로 있다', async ($, on) => {
  versionKit(on)
  await start($)
  await settle()
  const drawn = await drawnText($)
  const at = (word: string) => drawn.indexOf(word)

  expect(at(VERSION_LABEL)).toBeGreaterThan(-1)
  expect(at(VERSION_LABEL)).toBeLessThan(at('scv 0.112.0 · panel 0.12.0'))
  expect(at('scv 0.112.0 · panel 0.12.0')).toBeLessThan(at('업데이트'))
  expect(at('업데이트')).toBeLessThan(at('↻'))
  expect(at('↻')).toBeLessThan(at('폴더'))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Button', key: 'version-update' }))?.text).toBe('업데이트')
  expect((await ui.find({ type: 'Button', key: 'version-reload' }))?.text).toBe('↻')
  await ui.unmount()
})

test('version T5 버전을 읽지 못하면 버전 줄이 없고, 새 판을 확인하는 명령도 돌지 않는다', async ($, on) => {
  const kit = versionKit(on, { isRead: false })
  await start($)
  await settle()
  const drawn = await drawnText($)

  expect(drawn).not.toContain(VERSION_LABEL)
  expect(drawn).toContain('폴더')
  expect(kit.checks()).toEqual([])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await has(ui, 'version-update')).toBe(false)
  expect(await has(ui, 'version-reload')).toBe(false)
  await ui.unmount()
})

test('version T6 갱신 버튼 — 엔진이 갱신하면 그것으로 끝나고 입력 칸은 건드리지 않는다', async ($, on) => {
  const kit = versionKit(on)
  const { fills } = promptEngine(on)
  await start($)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'version-reload' })
  await settle()

  expect(kit.commands).toEqual(['reload-plugins'])
  expect(fills).toEqual([])
  expect(kit.toasts).toEqual([])
  expect(reloadOutcome('Reloaded: 3 plugins · 26 skills')).toBe('reloaded')
  await ui.unmount()
})

test('version T7 갱신 버튼 — 엔진이 거절하면 빈 입력 칸에 명령을 넣고 Enter 를 알린다', async ($, on) => {
  const kit = versionKit(on)
  kit.reload.text = REFUSAL
  const { fills } = promptEngine(on)
  await start($)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'version-reload' })
  await settle()

  expect(kit.commands).toEqual(['reload-plugins'])
  expect(fills).toEqual([{ text: '/reload-plugins', mode: 'replace' }])
  expect(kit.toasts.at(-1)).toContain('Enter')
  expect(await text(ui, /^입력 칸에/)).toBe('입력 칸에 /reload-plugins 를 넣었습니다 — Enter 를 누르면 갱신됩니다')
  // the refusal was seen once: the next press goes straight to the prompt box, with no second refusal line
  await ui.press({ key: 'version-reload' })
  await settle()
  expect(kit.commands).toEqual(['reload-plugins'])
  expect(fills).toHaveLength(2)
  expect(reloadOutcome(REFUSAL)).toBe('refused')
  expect(reloadOutcome(undefined)).toBe('refused')
  await ui.unmount()
})

test('version T7 갱신 버튼 — 명령이 오류로 끝나도 입력 칸으로 가고, 쓰던 글이 있으면 넣지 않는다', async ($, on) => {
  const kit = versionKit(on)
  kit.reload.isThrown = true
  const { fills, box } = promptEngine(on)
  await start($)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'version-reload' })
  await settle()
  expect(fills).toEqual([{ text: '/reload-plugins', mode: 'replace' }])
  box.text = '쓰던 글'
  await ui.press({ key: 'version-reload' })
  await settle()

  expect(fills).toHaveLength(1)
  expect(await text(ui, /^입력 칸에 쓰던/)).toContain('넣지 않았습니다')
  expect(reloadFallback('')).toEqual({ isFill: true, line: '입력 칸에 /reload-plugins 를 넣었습니다 — Enter 를 누르면 갱신됩니다' })
  expect(reloadFallback(' 글 ').isFill).toBe(false)
  await ui.unmount()
})

test('version T8 업데이트 버튼 — 엔진을 한 번 돌리고, 바뀌었으면 갱신으로 이어 간다', async ($, on) => {
  const kit = versionKit(on, { scvLatest: '0.113.0', more: 'RESULT: scv updated 0.112.0 -> 0.113.0 [user]\nRESULT: scv-dashboard up-to-date 0.12.0\n' })
  promptEngine(on)
  await start($)
  await settle()
  expect(await drawnText($)).toContain('scv 0.112.0 → 0.113.0 · panel 0.12.0')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  let open = () => undefined as void
  kit.procGate.wait = new Promise<void>(done => (open = done))
  // a press ends when what it started has ended, so the held one is not waited for here; while the update runs
  // the button says so, and nothing has been reloaded yet
  const held = ui.press({ key: 'version-update' })
  await settle()
  expect(await drawnText($)).toContain('올리는 중…')
  expect(kit.updates()).toHaveLength(1)
  expect(kit.commands).toEqual([])
  open()
  await held
  await settle()

  expect(kit.updates().map(one => one.argv)).toEqual([updateArgv(CORE_DIR)])
  expect(kit.updates()[0]?.timeoutMs).toBe(180_000)
  expect(kit.commands).toEqual(['reload-plugins'])
  expect(await text(ui, /^올림/)).toBe('올림: scv 0.112.0 → 0.113.0')
  await ui.unmount()
})

test('version T8 업데이트 뒤 갱신이 거절되면 — 버튼은 다시 켜지지 않고, 누르면 올리지 않고 입력 칸에 명령을 다시 넣는다', async ($, on) => {
  const kit = versionKit(on, { scvLatest: '0.113.0', more: 'RESULT: scv updated 0.112.0 -> 0.113.0 [user]\n' })
  kit.reload.text = REFUSAL
  const { fills } = promptEngine(on)
  await start($)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'version-update' })
  await settle()

  expect(kit.updates()).toHaveLength(1)
  expect(fills).toEqual([{ text: '/reload-plugins', mode: 'replace' }])
  expect(await text(ui, /^올림/)).toBe('올림: scv 0.112.0 → 0.113.0 · 입력 칸에 /reload-plugins 를 넣었습니다 — Enter 를 누르면 갱신됩니다')
  const waiting = versionRow(versionsOf({ now: '0.112.0', latest: '0.113.0' }, null, 1), { state: 'updated', note: null })
  expect([waiting?.isOn, waiting?.isBusy, waiting?.isUpdated]).toEqual([false, false, true])
  await ui.press({ key: 'version-update' })
  await settle()
  expect(kit.updates()).toHaveLength(1)
  expect(fills).toHaveLength(2)
  await ui.unmount()
})

test('version T9 업데이트 버튼 — 바뀐 것이 없거나 실패하면 갱신하지 않고 알린다', async ($, on) => {
  const kit = versionKit(on, { scvLatest: '0.113.0', more: 'RESULT: scv unchanged 0.112.0 [user]\n' })
  promptEngine(on)
  await start($)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'version-update' })
  await settle()
  expect(kit.updates()).toHaveLength(1)
  expect(kit.commands).toEqual([])
  expect(await text(ui, /^이미 최신/)).toBe('이미 최신 — 올릴 것이 없음')
  kit.proc.stdout = checkOut('0.113.0', '0.12.0', 'RESULT: scv failed marketplace update\nDETAIL: network unreachable\n')
  await ui.press({ key: 'version-update' })
  await settle()

  expect(kit.updates()).toHaveLength(2)
  expect(kit.commands).toEqual([])
  expect(await text(ui, /^업데이트 실패/)).toBe('업데이트 실패 — scv failed marketplace update')
  expect(parseUpdateResult(undefined).isFailed).toBe(true)
  expect(parseUpdateResult({ exitCode: 1, stdout: 'RESULT: scv updated 0.112.0 -> 0.113.0\nRESULT: scv-dashboard failed update\n', stderr: '' })).toEqual({
    isChanged: true,
    isFailed: true,
    line: '업데이트 실패 — scv-dashboard failed update (올린 것: scv 0.112.0 → 0.113.0)',
  })
  await ui.unmount()
})

test('version T9 꺼진 업데이트 버튼을 누르면 올리지 않고 새 판을 지금 확인한다', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  const kit = versionKit(on, { isClockMocked: true })
  await start($)
  await settle()
  const before = kit.checks().length
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'version-update' })
  await settle()

  expect(kit.updates()).toEqual([])
  expect(kit.checks().length).toBe(before + 2)
  expect(await text(ui, /^최신 판/)).toBe('최신 판입니다 — 방금 확인함')
  await ui.unmount()
})

// Two tests, one half-hour of mocked clock each: a half-hour is 600 of the pane's 3 s refreshes, and the kit's clock
// runs every one of them (advance and set alike). One half-hour took 1.6 s on a Mac and 4.3–4.5 s on a slow Linux
// runner, too near the kit's 5 s limit, so these two tests carry their own.
const HALF_HOUR_TEST = { timeoutMs: 20_000 }
test('version T10 새 판 알림이 뜨고, 버전 줄에는 새 번호가 남는다', HALF_HOUR_TEST, async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const kit = versionKit(on, { isClockMocked: true })
  await start($)
  await settle()
  expect(kit.toasts).toEqual([])
  kit.proc.stdout = checkOut('0.113.0', '0.12.0')
  await clock.advance(30 * 60_000)
  await settle()

  expect(kit.toasts).toEqual(['SCV: 새 판이 나왔습니다 — scv 0.112.0 → 0.113.0 · SCV 창의 업데이트 버튼을 누르세요'])
  expect(await drawnText($)).toContain('scv 0.112.0 → 0.113.0 · panel 0.12.0')
  // a session started anew over the same store: not said again
  await start($)
  await settle()
  expect(kit.toasts).toHaveLength(1)
})

test('version T10 같은 판의 알림은 다음 확인에서 다시 뜨지 않는다', HALF_HOUR_TEST, async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const kit = versionKit(on, { isClockMocked: true })
  kit.proc.stdout = checkOut('0.113.0', '0.12.0')
  await start($)
  await settle()
  // the check at the start already saw the release: said once
  expect(kit.toasts).toHaveLength(1)
  // the same release at the next check, half an hour later: not said again
  await clock.advance(30 * 60_000)
  await settle()
  expect(kit.toasts).toHaveLength(1)
  const said = versionsOf({ now: '0.112.0', latest: '0.113.0' }, { now: '0.12.0', latest: '0.12.0' }, 1)
  expect(newVersionNotice(said, 'scv@0.113.0')).toBe(null)
  expect(newVersionNotice(said, null)?.key).toBe('scv@0.113.0')
  expect(newVersionNotice(versionsOf({ now: '0.112.0', latest: '0.112.0' }, null, 1), null)).toBe(null)
})

test('version T11 글 상태 명령이 창의 값을 글로 답한다', async ($, on) => {
  // the fourth step names a function, so Claude may report it finished with no screen to show
  versionKit(on, { files: { a: plan({ title: '버전 줄', status: 'in_progress', steps: ['[x] a', '[x] b', '[x] c', 'd — `versionRow`', 'e', 'f', 'g', 'h'] }) } })
  await start($)
  await settle()
  const said = (await $.command.run({ command: 'scv-now', args: '' } as never)).text ?? ''

  expect(said).toContain('버전  scv 0.112.0 · panel 0.12.0')
  expect(said).toContain('계획  버전 줄 — 3/8 단계')
  expect(said).toContain('폴더  ')
  // a step Claude reported as finished counts, as it does in the pane (the plan file does not mark it yet)
  expect((await signal($, 4, 'done')).deny).toBe(undefined)
  expect((await $.command.run({ command: 'scv-now', args: '' } as never)).text).toContain('계획  버전 줄 — 4/8 단계')
  const marked = parsePlans([{ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) }] as never)
  expect(nowPlanOf(marked, null, [{ plan: 'a', step: 2, state: 'done', at: 1 }] as never)?.done).toBe(2)
  expect(nowText({ version: null, plan: null, context: '31%', light: '50% 넘으면', folder: '~/work', branch: 'main' })).toBe('SCV 지금 상태\n계획  진행 중인 계획 없음\n컨텍스트  31% · 컨텍스트 초기화 50% 넘으면\n폴더  ~/work · 브랜치 main')
  expect(nowPlanOf([], null)).toBe(null)
})

test('version T11 턴이 도는 중에 친 글 상태 명령 — 명령으로 돌지 않고 글로 온 것은 창이 멈추고 상태를 답한다', async ($, on) => {
  versionKit(on)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await start($)
  await settle()
  const asked = await $.prompt.submit(typed('/scv-now'))
  const spaced = await $.prompt.submit(typed('  /scv-now\n'))
  const other = await $.prompt.submit(typed('/scv-now 는 뭐야?'))

  // the answer starts with the title (the app writes the mod's name before the first line), the values under it
  expect(asked.drop?.split('\n').slice(0, 2)).toEqual([NOW_TITLE, '버전  scv 0.112.0 · panel 0.12.0'])
  expect(asked.drop).toContain('계획  버전 줄 — 3/8 단계')
  expect(spaced.drop).toBe(asked.drop)
  expect(other.drop).toBe(undefined)
  expect(other.text).toBe('/scv-now 는 뭐야?')
  expect([isNowAsk('/scv-now'), isNowAsk('/scv-now x'), isNowAsk('scv-now'), isNowAsk('')]).toEqual([true, false, false, false])
})

test('version T11 진행 중인 계획이 없는 세션의 글 상태', async ($, on) => {
  versionKit(on, { files: {} })
  await start($)
  await settle()

  expect((await $.command.run({ command: 'scv-now', args: '' } as never)).text).toContain('계획  진행 중인 계획 없음')
})

test('version T13 업데이트 뒤 다시 시작하면 SCV 의 판을 새 설치 폴더에서 읽는다 — 옛 폴더가 남아 있어도', async ($, on) => {
  const kit = versionKit(on)
  await start($)
  await settle()
  expect(await drawnText($)).toContain('scv 0.112.0 · panel 0.12.0')

  // the update: the list of installed plugins names a new folder; the old one stays on disk with its old manifest
  const newDir = CORE_DIR.replace('0.102.0', '0.113.0')
  const panelKey = '.claude-plugin/plugin.json'
  const panel = kit.extra[panelKey]!
  delete kit.extra[panelKey]
  kit.extra[`${newDir}/.claude-plugin/plugin.json`] = JSON.stringify({ name: 'scv', version: '0.113.0' })
  kit.extra[panelKey] = panel
  kit.extra['.claude/plugins/installed_plugins.json'] = JSON.stringify({ plugins: { 'scv@scv-claude-code': [{ scope: 'user', installPath: newDir }] } })
  kit.proc.stdout = checkOut('0.113.0', '0.12.0')
  // the reload: the session starts again over the values it kept
  await start($)
  await settle()
  const drawn = await drawnText($)

  expect(drawn).toContain('scv 0.113.0 · panel 0.12.0')
  expect(drawn).not.toContain('scv 0.112.0')
  expect(kit.runs.filter(one => one.argv[1]?.endsWith('/scripts/update.sh')).at(-1)?.argv[1]).toBe(`${newDir}/scripts/update.sh`)
})

test('version T14 버전을 읽지 못한 세션은 다음 새로 고침에서 다시 읽는다 — 읽히면 버전 줄이 생기고 새 판도 한 번 확인한다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const kit = versionKit(on, { isRead: false, isClockMocked: true })
  await start($)
  await settle()
  expect(await drawnText($)).not.toContain(VERSION_LABEL)
  // still unreadable: a refresh reads the two files again and runs no command
  await clock.advance(3000)
  await settle()
  expect(await drawnText($)).not.toContain(VERSION_LABEL)
  expect(kit.checks()).toEqual([])

  kit.extra[`${CORE_DIR}/.claude-plugin/plugin.json`] = JSON.stringify({ name: 'scv', version: '0.112.0' })
  kit.extra['.claude-plugin/plugin.json'] = JSON.stringify({ name: 'scv-dashboard', version: '0.12.0' })
  await clock.advance(3000)
  await settle()
  expect(await drawnText($)).toContain('scv 0.112.0 · panel 0.12.0')
  expect(kit.checks()).toHaveLength(2)
  // read once: later refreshes look nothing up again
  await clock.advance(3000)
  await settle()
  expect(kit.checks()).toHaveLength(2)
  expect(isUnread(NO_VERSIONS)).toBe(true)
  expect(isUnread(versionsOf(null, { now: '0.12.0', latest: null }, 0))).toBe(false)
})

// ── agent card · start and end toasts ─────────────────────────────────────────

import { AGENT_LINE_ROOM, AGENT_ROWS, agentBatchToast, agentCard, agentEndToast, agentEnded, agentStartToast, agentsAtWork, outcomeOf, pruneAgents, shortModel, stepAtSpawn, stepAtSpawnIn, toastGate } from './model'

const CARD_STEPS = ['[x] a', '[x] b', '[~] c', 'd']
const cardPlan = (steps = CARD_STEPS, status = 'in_progress') => parsePlans([{ slug: 'a', ...plan({ title: 'p', status, steps }) }] as never)[0]
// A subagent as the Agent tool starts it: its task's short name, its type and model, behind the conversation; the
// prompt is one the pane must never show.
const SECRET = '비밀 프롬프트'
const spawnMore = ($: Engine, description: string, more: Record<string, unknown> = {}) =>
  $.agent.spawn({ tool_use_id: `u-${description}`, prompt: SECRET, description, subagentType: 'Explore', model: 'haiku', parentModel: 'm', background: true, fork: false, ...more } as never)
const agentTurnEnd = ($: Engine, agentId: string) => $.turn.complete({ turnId: `t-${agentId}`, answer: '', durationMs: 1, isAborted: false, reason: 'answer', agentId } as never)
const agentToasts = (kit: { toasts: string[] }) => kit.toasts.filter(one => one.includes('서브에이전트'))

test('agent-card T1 시작될 때 진행 중이던 단계를 고른다', () => {
  const said = (step: number, at: number) => ({ plan: 'a', step, state: 'doing' as const, note: '', at })
  expect(stepAtSpawn(cardPlan(), [])).toEqual({ number: 3, name: 'c' })
  // two in progress: the one Claude last reported as started
  expect(stepAtSpawn(cardPlan(['[x] a', '[~] b', '[~] c', 'd']), [said(2, 5), said(3, 9)])).toEqual({ number: 3, name: 'c' })
  expect(stepAtSpawn(cardPlan(['[x] a', '[~] b', '[~] c', 'd']), [said(2, 9), said(3, 5)])).toEqual({ number: 2, name: 'b' })
  // a step only a signal started counts; a plan not being worked on has none, and no plan has none
  expect(stepAtSpawn(cardPlan(['[x] a', 'b', 'c', 'd']), [said(3, 7)])?.number).toBe(3)
  expect(stepAtSpawn(cardPlan(['a', 'b'], 'planned'), [])).toBe(null)
  expect(stepAtSpawn(undefined, [])).toBe(null)

  // across the plans: the step of the plan being worked on now (the newest signal's), not of the plan on screen —
  // seen in the real pane 2026-12-01, where the plan on screen had no step in progress and the row said 단계 밖
  const two = parsePlans([
    { slug: 'a', ...plan({ title: '화면의 계획', status: 'in_progress', steps: ['[x] a', '[x] b'] }) },
    { slug: 'b', ...plan({ title: '일하는 계획', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) },
  ] as never)
  const saidIn = { plan: 'b', step: 2, state: 'doing' as const, note: '', at: 9 }
  expect(stepAtSpawnIn(two, 'a', [saidIn])).toEqual({ number: 2, name: 'b', plan: 'b', title: '일하는 계획' })
  // no signal anywhere: the plan on screen's own step in progress, and none when it has none
  expect(stepAtSpawnIn([cardPlan()].filter(Boolean) as never, 'a', [])).toEqual({ number: 3, name: 'c', plan: 'a', title: 'p' })
  expect(stepAtSpawnIn(two, 'a', [])).toBe(null)
  // the row names the plan, on a line of its own, only when it is not the one on screen
  const inB = applyAgentEvent([], { kind: 'start', id: 'x', name: 'A', at: 1, type: 'Explore', step: { number: 2, name: 'b', plan: 'b', title: '일하는 계획' } })
  const lines = (shown?: string) => {
    const row = agentCard(inB, 2, formatDuration, 0, shown)?.rows[0]

    return [row?.step, row?.plan, row?.tagLine, row?.tool]
  }
  expect(lines('a')).toEqual(['2단계 · b', '계획: 일하는 계획', '[Explore]', '준비 중'])
  expect(lines('b')).toEqual(['2단계 · b', null, '[Explore]', '준비 중'])
  expect(lines()).toEqual(['2단계 · b', null, '[Explore]', '준비 중'])
  // a long step name (or plan name) is cut so its line stays one line
  const long = applyAgentEvent([], { kind: 'start', id: 'y', name: 'B', at: 1, step: { number: 6, name: '가'.repeat(40), plan: 'b', title: '나'.repeat(40) } })
  const longRow = agentCard(long, 2, formatDuration, 0, 'a')?.rows[0]
  expect(longRow?.step).toBe(`6단계 · ${'가'.repeat(AGENT_LINE_ROOM - 1)}…`)
  expect(longRow?.plan).toBe(`계획: ${'나'.repeat(AGENT_LINE_ROOM - 1)}…`)
  expect(longRow?.tagLine).toBe(null)
})

test('agent-card T2 시작한 에이전트를 종류 · 모델 · 뒤에서 · 재개 · 단계와 함께 적는다', () => {
  const step = { number: 3, name: 'c' }
  const one = applyAgentEvent([], { kind: 'start', id: 'x', name: '테스트 조사', at: 100, type: 'Explore', model: 'claude-haiku-5-5', isBackground: true, isResumed: false, step })
  expect(one).toEqual([{ id: 'x', name: '테스트 조사', tool: '', target: '', at: 100, type: 'Explore', model: 'haiku-5-5', isBackground: true, step, startedAt: 100, outcome: null, endedAt: null }])
  expect(shortModel('haiku')).toBe('haiku')
  // the run goes on again under its id: it works again and says so; the step it first started in stays
  const ended = agentEnded(one, 'x', 'done', 148)
  const again = applyAgentEvent(ended, { kind: 'start', id: 'x', name: '', at: 300, isResumed: true, step: { number: 4, name: 'd' } })
  expect(again).toHaveLength(1)
  expect([again[0]?.isResumed, again[0]?.outcome, again[0]?.step, again[0]?.startedAt, again[0]?.name]).toEqual([true, null, step, 300, '테스트 조사'])
  // in the app the subagent's own turn starts before its spawn is told: the record made then (no name, no step)
  // takes the name and the step the spawn names, and keeps when it started — seen in the real pane 2026-12-01
  const early = applyAgentEvent([], { kind: 'start', id: 'z', name: '', at: 5 })
  const told = applyAgentEvent(early, { kind: 'start', id: 'z', name: '조사', at: 9, type: 'Explore', step })
  expect([told[0]?.name, told[0]?.type, told[0]?.step, told[0]?.startedAt]).toEqual(['조사', 'Explore', step, 5])
  // a start with nothing beside the name is what it always was, plus when it started and no step
  expect(applyAgentEvent([], { kind: 'start', id: 'y', name: 'B', at: 7 })).toEqual([{ id: 'y', name: 'B', tool: '', target: '', at: 7, step: null, startedAt: 7, outcome: null, endedAt: null }])
})

test('agent-card T3 끝난 에이전트는 지우지 않고 결과와 걸린 시간으로 남는다', () => {
  expect(['completed', 'failed', 'killed', 'idle', 'waiting', 'running', undefined].map(outcomeOf)).toEqual(['done', 'failed', 'stopped', 'idle', 'idle', 'done', 'done'])
  const one = applyAgentEvent(applyAgentEvent([], { kind: 'start', id: 'x', name: 'A', at: 1_000_000 }), { kind: 'tool', id: 'x', tool: 'Grep', target: 'alert', at: 1_010_000 })
  const signs = (['done', 'failed', 'stopped', 'idle'] as const).map(outcome => agentCard(agentEnded(one, 'x', outcome, 1_048_000), 1_050_000, formatDuration)?.rows[0])
  expect(signs.map(row => row?.sign)).toEqual(['✓', '✗', '■', '◌'])
  expect(signs.map(row => row?.time)).toEqual(['끝 · 48초', '실패 · 48초', '멈춤 · 48초', '쉬는 중'])
  expect(signs.map(row => row?.tool)).toEqual([null, null, null, null])
  // an agent the pane never saw start is not made up; a tool used after an end is that agent at work again
  expect(agentEnded(one, 'nobody', 'done', 5)).toEqual(one)
  expect(applyAgentEvent(agentEnded(one, 'x', 'idle', 1_048_000), { kind: 'tool', id: 'x', tool: 'Read', target: 'a.md', at: 1_060_000 })[0]?.outcome).toBe(null)
  // one kept in the card after its turn ended is not running work: whose turn it is and what a clear carries over count only those at work
  expect(agentsAtWork(one).map(agent => agent.id)).toEqual(['x'])
  expect((['done', 'failed', 'stopped', 'idle'] as const).map(outcome => agentsAtWork(agentEnded(one, 'x', outcome, 1_048_000)).length)).toEqual([0, 0, 0, 0])
})

test('agent-card T4 오래된 줄을 지운다', () => {
  const now = 10_000_000
  const made = (id: string, outcome: 'done' | 'idle' | null, ago: number) => ({ id, name: id, tool: '', target: '', at: 0, startedAt: 0, outcome, endedAt: outcome ? now - ago : null })
  const list = [made('e10', 'done', 10_000), made('e20', 'done', 20_000), made('e30', 'done', 30_000), made('e70', 'done', 70_000), made('i5', 'idle', 300_000), made('i11', 'idle', 660_000), made('w', null, 0)]
  expect(pruneAgents(list, now).map(one => one.id)).toEqual(['e10', 'e20', 'e30', 'i5', 'w'])
  // the newest three ended ones stay, and nothing leaving gives the same list back
  expect(pruneAgents([made('e40', 'done', 40_000), ...list], now).map(one => one.id)).toEqual(['e10', 'e20', 'e30', 'i5', 'w'])
  const calm = [made('w', null, 0), made('e10', 'done', 10_000)]
  expect(pruneAgents(calm, now)).toBe(calm)
  // the card draws five rows and counts the rest
  const many = Array.from({ length: AGENT_ROWS + 2 }, (_, i) => made(`w${i}`, null, 0))
  expect([agentCard(many, now, formatDuration)?.rows.length, agentCard(many, now, formatDuration)?.more]).toEqual([AGENT_ROWS, '+2개 더'])
  expect(agentCard([], now, formatDuration)).toBe(null)
})

// The card's place: above the step flow, as its own plan set it (it must catch the eye) — since the pane's cards fold,
// that is above the review card and the plan card.
test('agent-card T5 에이전트 칸이 단계 흐름 위에 그려지고 줄마다 값이 보인다', async ($, on) => {
  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: CARD_STEPS }) })
  agentEngine(on)
  on('tool.call', () => ({ result: {} }))
  await start($)
  await spawnMore($, '테스트 조사')
  await agentTool($, 'ag-테스트 조사', 'Grep', { pattern: 'alert' })
  const drawn = await drawnText($)
  const at = (word: string) => drawn.indexOf(word)

  expect(at('서브에이전트 1개 일하는 중')).toBeGreaterThan(-1)
  expect(at('서브에이전트 1개 일하는 중')).toBeLessThan(at('단계 흐름'))
  // a row is one value to a line — name and time, step, tags, tool (the user, on the real pane: 개행 해라)
  for (const word of ['"테스트 조사"', '"  3단계 · c"', '"  [Explore] [haiku] [뒤에서]"', '"  Grep: alert"']) expect(drawn).toContain(word)
  expect(at('"테스트 조사"')).toBeLessThan(at('"  3단계 · c"'))
  expect(at('"  3단계 · c"')).toBeLessThan(at('"  [Explore] [haiku] [뒤에서]"'))
  expect(at('"  [Explore] [haiku] [뒤에서]"')).toBeLessThan(at('"  Grep: alert"'))
  // the plan on screen is the step's own plan: no plan line
  expect(drawn).not.toContain('계획: p')
  // the dim agent line of the top card is gone, a first start is not marked as a resume, and the prompt is nowhere
  expect(drawn).not.toContain('└ 테스트 조사')
  expect(drawn).not.toContain('[재개]')
  expect(drawn).not.toContain(SECRET)
})

test('agent-card T5b 서브에이전트의 차례가 에이전트 시작보다 먼저 와도 단계 줄과 알림에 단계가 나온다', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: CARD_STEPS }) }, { at: 1_000_000 }, {}, true)
  turnEngine(on)
  // the engine as the app runs it: the subagent's first turn starts while the spawn is still being answered
  on('agent.spawn', async (_, e) => {
    const agentId = `ag-${(e as { description: string }).description}`
    await $.turn.start({ text: 'look', turnId: `t-${agentId}`, agentId } as never)

    return { model: 'm', agentId }
  })
  await start($)
  await spawnMore($, '테스트 조사')
  const drawn = await drawnText($)

  expect(drawn).toContain('"테스트 조사"')
  expect(drawn).toContain('  3단계 · c')
  expect(drawn).not.toContain('단계 밖')
  expect(agentToasts(kit)).toEqual(['SCV: 서브에이전트 시작 — 테스트 조사 · Explore · haiku · 3단계'])
})

test('agent-card T6 진행 중인 단계가 없으면 단계 밖, 서브에이전트가 없으면 칸이 없다', async ($, on) => {
  engine(on, {})
  agentEngine(on)
  await start($)
  expect(await drawnText($)).not.toContain('서브에이전트')
  await spawnMore($, 'A', { resume: { agentId: 'ag-A' } })
  const drawn = await drawnText($)

  expect(drawn).toContain('서브에이전트 1개 일하는 중')
  expect(drawn).toContain('  단계 밖')
  expect(drawn).toContain('[재개]')
})

test('agent-card T7 · T8 끝난 에이전트가 끝 표시로 남았다가 1분 뒤 사라지고, 시작 · 끝 알림이 한 번씩 뜬다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: CARD_STEPS }) }, { at: 1_000_000 }, {}, true)
  agentEngine(on)
  turnEngine(on)
  on('agent.list', () => ({ value: [{ id: 'ag-테스트 조사', description: '테스트 조사', type: 'Explore', status: 'completed' }] }) as never)
  await start($)
  await spawnMore($, '테스트 조사')
  await clock.advance(48_000)
  await agentTurnEnd($, 'ag-테스트 조사')
  const ended = await drawnText($)

  expect(ended).toContain('서브에이전트 일 끝')
  expect(ended).toContain('끝 1')
  expect(ended).toContain('끝 · 48초')
  expect(ended).toContain('✓')
  expect(agentToasts(kit)).toEqual(['SCV: 서브에이전트 시작 — 테스트 조사 · Explore · haiku · 3단계', 'SCV: 서브에이전트 끝 — 테스트 조사 · 48초'])
  expect(kit.toasts.join('\n')).not.toContain(SECRET)
  // the pane lets go of ended agents as it reads the project again (every 3 seconds): gone within 60 to 63 seconds
  await clock.advance(57_000)
  expect(await drawnText($)).toContain('끝 · 48초')
  await clock.advance(7_000)
  await settle()
  expect(await drawnText($)).not.toContain('서브에이전트')
  // a failed run says so; one that only waits between turns says nothing
  const failed = agentEnded(applyAgentEvent([], { kind: 'start', id: 'x', name: 'B', at: 0 }), 'x', 'failed', 5_000)[0]
  const waiting = agentEnded(applyAgentEvent([], { kind: 'start', id: 'x', name: 'B', at: 0 }), 'x', 'idle', 5_000)[0]
  expect(failed && agentEndToast(failed, formatDuration)).toBe('SCV: 서브에이전트 실패 — B · 5초')
  expect(waiting && agentEndToast(waiting, formatDuration)).toBe(null)
  expect(failed && agentStartToast({ ...failed, isResumed: true })).toBe('SCV: 서브에이전트 재개 — B')
})

test('agent-card T9 알림이 몰리면 하나로 묶는다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: CARD_STEPS }) }, { at: 1_000_000 }, {}, true)
  agentEngine(on)
  await start($)
  for (const name of ['1', '2', '3', '4', '5']) await spawnMore($, name)
  expect(agentToasts(kit)).toHaveLength(3)
  await clock.advance(10_000)
  await settle()

  expect(agentToasts(kit)).toHaveLength(4)
  expect(agentToasts(kit).at(-1)).toBe('SCV: 서브에이전트 2개 시작')
  expect([toastGate([], 100), toastGate([1, 2], 100), toastGate([1, 2, 3], 100), toastGate([1, 2, 3], 20_000)]).toEqual(['single', 'single', 'hold', 'single'])
  expect(agentBatchToast('end', 4)).toBe('SCV: 서브에이전트 4개 끝')
})

test('agent-card T10 거울 세션에는 칸도 알림도 없다', async ($, on) => {
  agentEngine(on)
  const kit = await startViewer($, on)
  await spawnMore($, 'A')

  expect(await drawnText($)).not.toContain('서브에이전트')
  expect(agentToasts(kit as never)).toEqual([])
})

// ── the band is this session's plan; other sessions of the project go under it (pane 0.15.0) ──

const TWO_OPEN = () =>
  parsePlans([
    { slug: 'a', ...plan({ title: '환불 버튼', status: 'in_progress', steps: FIVE }) },
    { slug: 'b', ...plan({ title: '주문 목록 빠르게', status: 'in_progress', steps: FIVE }) },
  ] as never)
const by = (who: string | undefined, planSlug: string, step: number, at: number, state: StepSignal['state'] = 'doing'): StepSignal => ({ plan: planSlug, step, state, note: '', at, ...(who ? { by: who } : {}) })

test('per-session T1 신호에 알린 세션이 적힌다', () => {
  const kept = applySignal([], { plan: 'a', step: 1, state: 'doing', by: 'one' }, 100)
  expect(kept).toEqual([{ plan: 'a', step: 1, state: 'doing', note: '', at: 100, by: 'one' }])
  expect(applySignal([], { plan: 'a', step: 1, state: 'doing' }, 100)).toEqual([{ plan: 'a', step: 1, state: 'doing', note: '', at: 100 }])
  // the same step reported again by another session: the signal is the later session's
  expect(applySignal(kept, { plan: 'a', step: 1, state: 'done', by: 'two' }, 200)[0]?.by).toBe('two')
})

test('per-session T2 ~ T4 띠는 이 세션이 알린 신호의 계획이다 — 옛 신호만 있으면 전과 같다', () => {
  const signals = [by('one', 'a', 2, 100), by('two', 'b', 3, 300)]
  expect(currentPlanOf(TWO_OPEN(), signals)?.slug).toBe('b')
  expect(currentPlanOf(TWO_OPEN(), ownSignals(signals, ['one']))).toEqual({ slug: 'a', title: '환불 버튼', step: 2, at: 100 })
  expect(currentPlanOf(TWO_OPEN(), ownSignals(signals, ['two']))?.slug).toBe('b')
  // signals an older pane wrote name no session: they stand in while this session has reported none
  const old = [by(undefined, 'a', 1, 50), by(undefined, 'b', 4, 400)]
  expect(ownSignals(old, ['one'])).toEqual(old)
  expect(currentPlanOf(TWO_OPEN(), ownSignals(old, ['one']))?.slug).toBe('b')
  expect(ownSignals([...old, by('two', 'b', 3, 300)], ['one'])).toEqual(old)
  // once this session has reported, the older signals are passed over — a newer one included
  expect(currentPlanOf(TWO_OPEN(), ownSignals([...old, by('one', 'a', 2, 100)], ['one']))?.slug).toBe('a')
  // a cleared conversation: the session has two ids, both are its own
  expect(ownSignals([by('one', 'a', 2, 100), by('one-b', 'a', 3, 200), by('two', 'b', 3, 300)], ['one', 'one-b']).map(one => one.step)).toEqual([2, 3])
  expect(hasOthers(signals, ['one'])).toBe(true)
  expect(hasOthers(signals, ['one', 'two'])).toBe(false)
  expect(hasOthers(old, ['one'])).toBe(false)
})

test('per-session T5 · T6 다른 세션이 하는 계획과 그 줄', () => {
  const now = Date.UTC(2026, 10, 30, 0, 48)
  const signals = [by('one', 'a', 2, now - 60_000), by('two', 'b', 3, now - 120_000), by('three', 'b', 4, now - 30_000), by('four', 'a', 5, now - 13 * 3_600_000), by(undefined, 'a', 1, now - 10_000)]
  const known = knownSessions([JSON.stringify({ sessionId: 'one', name: '첫째' }), JSON.stringify({ sessionId: 'two', name: '둘째 세션' }), JSON.stringify({ sessionId: 'four' }), 'not json', JSON.stringify({ name: '번호 없음' })].join('\n'))
  expect(known).toEqual([{ id: 'one', name: '첫째' }, { id: 'two', name: '둘째 세션' }, { id: 'four', name: null }])
  // three is not in the host's list (it has ended), four's newest signal is 13 hours old
  expect(othersAtWork(TWO_OPEN(), signals, ['one'], known, now)).toEqual([{ by: 'two', name: '둘째 세션', slug: 'b', title: '주문 목록 빠르게', step: 3, at: now - 120_000 }])
  // the list could not be read: every session inside the window, newest first, with no name
  expect(othersAtWork(TWO_OPEN(), signals, ['one'], [], now).map(one => [one.by, one.name])).toEqual([['three', null], ['two', null]])
  expect(othersAtWork(TWO_OPEN(), signals, ['one', 'two', 'three', 'four'], [], now)).toEqual([])
  const rows = otherRows(othersAtWork(TWO_OPEN(), signals, ['one'], known, now), now, SEOUL)
  expect(rows).toEqual([{ key: 'two', head: '다른 세션 · 둘째 세션', line: '계획 주문 목록 빠르게 · 3단계 · 마지막 신호 09:46' }])
  const many = ['s1', 's2', 's3', 's4'].map((who, i) => ({ by: who, name: i === 0 ? null : who, slug: 'b', title: '주문 목록 빠르게', step: 1, at: now - i * 60_000 }))
  expect(otherRows(many, now, SEOUL).map(row => row.head)).toEqual(['다른 세션 · 이름 없는 세션', '다른 세션 · s2', '다른 세션 · s3', '다른 세션 1개 더'])
  expect(otherRows(many, now, SEOUL)[3]?.line).toBeNull()
  expect(otherRows([], now, SEOUL)).toEqual([])
})

test('per-session T10 서브에이전트 칸의 단계는 이 세션의 계획에서 찾는다', () => {
  const signals = [by('one', 'a', 2, 100), by('two', 'b', 3, 300)]
  expect(stepAtSpawnIn(TWO_OPEN(), null, ownSignals(signals, ['one']))?.plan).toBe('a')
  expect(stepAtSpawnIn(TWO_OPEN(), null, ownSignals(signals, ['two']))?.plan).toBe('b')
})

// The project's store as another session left it: its signal added to what is kept there.
const fromOther = (kit: { store: Map<string, unknown> }, signal: StepSignal) => {
  const key = [...kit.store.keys()].find(one => one.startsWith('signals:')) ?? 'signals:'
  kit.store.set(key, [...((kit.store.get(key) as StepSignal[] | undefined) ?? []), signal])
}
const sessionListRuns = (kit: { processes: string[][] }) => kit.processes.filter(argv => argv.join(' ').includes('/sessions/*.json')).length

test('per-session T7 ~ T9 창의 띠는 이 세션의 계획, 그 아래에 다른 세션 — 비워 번호가 바뀌어도 이어 본다', async ($, on) => {
  const kit = engine(on, { a: plan({ title: '환불 버튼', status: 'in_progress', steps: FIVE }), b: plan({ title: '주문 목록 빠르게', status: 'in_progress', steps: FIVE }) })
  await start($)
  kit.clock.at = 1_000_000
  await signal($, 2, 'doing', undefined, 'a')
  await start($)
  const alone = textsOf(await drawnNodes($))
  expect(alone).toContain('지금 하는 계획 · 환불 버튼')
  expect(alone.filter(one => one.startsWith('다른 세션'))).toEqual([])
  // one session only: the host's session list is not read
  expect(sessionListRuns(kit)).toBe(0)

  // another session of the same project reports a newer step of another plan
  kit.proc.stdout = [JSON.stringify({ sessionId: 'local-id', name: '첫째' }), JSON.stringify({ sessionId: 'two', name: '둘째 세션' })].join('\n')
  fromOther(kit, { plan: 'b', step: 3, state: 'doing', note: '', at: 1_060_000, by: 'two' })
  kit.clock.at = 1_120_000
  await start($)
  const both = textsOf(await drawnNodes($))
  expect(both).toContain('지금 하는 계획 · 환불 버튼')
  expect(both).not.toContain('지금 하는 계획 · 주문 목록 빠르게')
  expect(both).toContain('다른 세션 · 둘째 세션')
  expect(both.filter(one => one.includes('계획 주문 목록 빠르게 · 3단계 · 마지막 신호')).length).toBe(1)
  expect(sessionListRuns(kit)).toBeGreaterThan(0)

  // the conversation is cleared: the session's id changes, its earlier signals are still its own
  kit.session.id = 'local-b'
  kit.clock.at = 1_180_000
  await start($)
  const cleared = textsOf(await drawnNodes($))
  expect(cleared).toContain('지금 하는 계획 · 환불 버튼')
  expect(cleared).toContain('다른 세션 · 둘째 세션')
  // and a step it reports now carries the new id
  await signal($, 3, 'doing', undefined, 'a')
  const key = [...kit.store.keys()].find(one => one.startsWith('signals:'))!
  expect((kit.store.get(key) as StepSignal[]).map(one => [one.plan, one.step, one.by])).toEqual([['a', 2, 'local-id'], ['b', 3, 'two'], ['a', 3, 'local-b']])
})


// ── pane: the gallery of what Claude drew and sent ───────────────────────────────
import {
  ARTIFACT_TOOL,
  ARTIFACT_GET_TOOL,
  ARTIFACT_LIST_TOOL,
  PUBLISH_TOOL,
  GALLERY_ROOM,
  NO_GALLERY,
  NO_SHELF,
  SEND_TOOL,
  GALLERY_SETTLE_MS,
  artifactSaid,
  galleryPublishedOf,
  galleryItemsOf,
  galleryLink,
  galleryMarked,
  galleryPage,
  galleryPublishFiles,
  galleryPublishInput,
  galleryPublishOutcome,
  galleryStale,
  galleryWithUrl,
  keepGallery,
  mediaKindOf,
  parseGallery,
  parseShelf,
  sentFilesOf,
} from './model'
import type { Gallery, GalleryItem, GalleryShelf } from './model'

const GAL_HOUR = 3_600_000
const DAY = 24 * GAL_HOUR
// 2026-12-02 10:02 on a clock with no offset
const GALLERY_NOW = Date.UTC(2026, 11, 2, 10, 2)
const galPicture = (title: string, at = 1, code = `<div>${title}</div>`): GalleryItem => galleryItemsOf(VISUAL_TOOL, widget(title, code), at, '/work')[0] as GalleryItem
const sentFile = (path: string, at = 1, caption = ''): GalleryItem => galleryItemsOf(SEND_TOOL, { files: [path], caption }, at, '/work')[0] as GalleryItem
const galleryOf = (...items: GalleryItem[]): Gallery => keepGallery(NO_GALLERY, items)
// The project's gallery as the store holds it (whatever folder the session took for the project).
const galleryIn = (kit: { store: Map<string, unknown> }): Gallery =>
  parseGallery([...kit.store.entries()].find(([key]) => key.startsWith('scv-dashboard:gallery:'))?.[1])
// … and all of the project's galleries: the current one and the closed ones
const shelfIn = (kit: { store: Map<string, unknown> }): GalleryShelf => parseShelf([...kit.store.entries()].find(([key]) => key.startsWith('scv-dashboard:gallery:'))?.[1])
const galleryKeyIn = (kit: { store: Map<string, unknown> }) => [...kit.store.keys()].find(key => key.startsWith('scv-dashboard:gallery:')) ?? ''
const writesBy = (on: On) => {
  const writes: Record<string, string> = {}
  on('fs.write', (_, e) => {
    writes[e.path] = e.text

    return { value: undefined }
  })

  return writes
}

// The artifact tools as the mod's own calls meet them (publish from files · read one · list), and the app's own
// tool that shows a page. A first publish of a gallery page makes a page (the first at GAL_URL); a later one must
// name the page's live version, or it is refused with a conflict. A test can leave a failure, say the session has
// no such tool (noTool), move a page's live version on as another session would (bump), put a page from before
// the tool changed on the list (listed), or hold a call until released.
const GAL_URL = 'https://claude.ai/artifact/abc-123'
const NO_TOOL_SAID = '$.tool.call: no tool named "mcp__claude-artifacts__publish_files" in this session.'
const isGalleryPage = (input: Record<string, unknown>) =>
  Array.isArray(input.files) && (input.files as { as?: string; path?: string }[]).some(one => one.as === 'index.html' && /\/scv\/\.gallery\/(closed-\d+\/)?index\.html$/.test(String(one.path)))
const artifactBy = (on: On, isUnderNow = false) => {
  const calls: Record<string, unknown>[] = []
  const state: { fail: string | null; noTool: boolean; openDeny: string | null; showDeny: string | null; held: Promise<void> | null; listed: Record<string, unknown>[] } = { fail: null, noTool: false, openDeny: null, showDeny: null, held: null, listed: [] }
  // the pages that are up, by slug: where, under which title, and how many times each went up
  const pages: Record<string, { url: string; title: string; seq: number }> = {}
  const versionOf = (slug: string) => `${slug}@${pages[slug]?.seq ?? 0}`
  // an artifact tool answers a mod with no words: its result is a list of content blocks whose text is the tool's JSON
  // (the shape seen in the real app, 2026-12-06)
  const blocks = (value: unknown) => ({ result: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }] })
  const saidOf = (slug: string) => blocks({ slug, version: versionOf(slug), url: pages[slug]?.url, title: pages[slug]?.title, read: 'owner' })
  // the calls to any other tool (the one that brings the artifact pane into view is among them)
  const others: Record<string, unknown>[] = []
  const answer = async (input: Record<string, unknown>) => {
    calls.push({ ...input })
    if (state.held) await state.held
    if (input.tool === ARTIFACT_TOOL) return state.openDeny ? { deny: state.openDeny } : { result: {}, text: '[Artifact open]' }
    if (state.noTool) return { deny: NO_TOOL_SAID.replace(PUBLISH_TOOL, String(input.tool)) }
    if (input.tool === ARTIFACT_LIST_TOOL) return blocks({ artifacts: state.listed })
    const slug = typeof input.slug === 'string' ? input.slug : ''
    if (input.tool === ARTIFACT_GET_TOOL) return pages[slug] ? saidOf(slug) : { isError: true, ...blocks(`No artifact ${slug}`) }
    // a page Claude published itself: not the gallery's
    if (!isGalleryPage(input)) return blocks({ slug: 'other-9', version: 'other-9@1', url: 'https://claude.ai/artifact/other-9', title: typeof input.title === 'string' ? input.title : '보고서', read: 'owner' })
    if (state.fail) return { deny: state.fail }
    if (slug) {
      const page = pages[slug]
      if (!page) return { isError: true, ...blocks(`No artifact ${slug}`) }
      if (input.base_version !== versionOf(slug)) return { isError: true, ...blocks(`Conflict: base_version ${String(input.base_version)} is not the live version. The live version is ${versionOf(slug)}.`) }
      pages[slug] = { ...page, seq: page.seq + 1, ...(typeof input.title === 'string' ? { title: input.title } : {}) }

      return saidOf(slug)
    }
    const made = `slug-${Object.keys(pages).length + 1}`
    pages[made] = { url: Object.keys(pages).length === 0 ? GAL_URL : `${GAL_URL}-${Object.keys(pages).length + 1}`, title: String(input.title ?? ''), seq: 1 }

    return saidOf(made)
  }
  // a page that went up with the tool from before the change: on the list, with a slug the gallery does not know yet
  const listed = (url: string, slug = 'old-slug', title = 'SCV 갤러리') => {
    pages[slug] = { url, title, seq: 3 }
    // a list entry as the real tool gives it: no version — the page's live version takes a read of the page
    state.listed = [{ slug, title, rel: 'mine', updated_at: '2026-12-01T00:00:00Z', url, kind: 'web page, not a Doc' }]
  }
  // another session published the page meanwhile: its live version moves on
  const bump = (slug: string) => {
    const page = pages[slug]
    if (page) pages[slug] = { ...page, seq: page.seq + 1 }
  }
  // nowEngine answers tool calls itself: there the answer is handed to it, since an event takes one answer only
  // any other tool's call is kept; the one that brings the artifact pane into view is refused when the test says so
  const other = (input: Record<string, unknown>) => {
    others.push({ ...input })

    return input.tool === SHOW_PANE_TOOL && state.showDeny ? { deny: state.showDeny } : undefined
  }
  if (isUnderNow) {
    ARTIFACT_ANSWER.by = answer
    ARTIFACT_ANSWER.seen = other
  } else on('tool.call', async (_, e) => (isArtifactTool(e.tool) ? ((await answer(e as unknown as Record<string, unknown>)) as never) : ((other(e as unknown as Record<string, unknown>) ?? { result: {} }) as never)))
  const publishes = () => calls.filter(one => one.tool === PUBLISH_TOOL && isGalleryPage(one))
  const opens = () => calls.filter(one => one.tool === ARTIFACT_TOOL && one.action === 'open')
  const shows = () => others.filter(one => one.tool === SHOW_PANE_TOOL).map(({ tool, pane }) => ({ tool, pane }))
  // the tools called, by their short names, in order
  const names = () => calls.map(one => String(one.tool).replace('mcp__claude-artifacts__', ''))

  return { calls, state, pages, publishes, opens, shows, names, listed, bump, versionOf }
}
// a call as the mod sent it: without the id the engine gives each call
const inputOf = (call: Record<string, unknown> | undefined) => {
  const { tool_use_id, ...sent } = call ?? {}

  return sent
}
// the files a publish sent: served path → where the file is
const sentFiles = (call: Record<string, unknown> | undefined) => Object.fromEntries(((call?.files ?? []) as { as: string; path: string }[]).map(one => [one.as, one.path]))

// The waits the mod asked the clock for, each run as soon as it is asked — a prompt the gallery sends goes out from one.
const aftersBy = (on: On) => {
  const afters: number[] = []
  on('clock.after' as never, ((_: unknown, e: { ms: number }) => {
    afters.push(e.ms)

    return { value: undefined }
  }) as never)

  return afters
}

test('gallery T1 그린 그림이 갤러리에 쌓이고 창에 칸이 생긴다 — 없을 때는 칸이 없다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  await start($)
  expect(await drawnText($)).not.toContain('갤러리')

  await $.tool.call({ tool: VISUAL_TOOL, ...widget('plan_flow_compare') } as never)
  const drawnNow = await drawnText($)
  expect(drawnNow).toContain('갤러리 · 1')
  // the card names no single thing: the page shows them
  expect(drawnNow).not.toContain('plan flow compare')
  expect(drawnNow).toContain('크게 보기')
  expect(galleryIn(kit).items.map(one => one.kind)).toEqual(['picture'])
})

test('gallery T2 보낸 파일이 종류별로 쌓인다 — 갤러리가 두지 않는 파일은 빠진다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  await start($)
  await $.tool.call({ tool: SEND_TOOL, files: ['out/a.mp4', '/tmp/b.wav', 'c.png', 'd.txt'], caption: '시험 결과' } as never)

  const kept = galleryIn(kit)
  expect(kept.items.map(one => one.kind)).toEqual(['video', 'audio', 'image'])
  expect(kept.items.map(one => one.title)).toEqual(['시험 결과 · a.mp4', '시험 결과 · b.wav', '시험 결과 · c.png'])
  expect(kept.items.map(one => (one.kind === 'picture' || one.kind === 'link' ? '' : one.path))).toEqual(['/work/out/a.mp4', '/tmp/b.wav', '/work/c.png'])
  // pure parts: the kind by the name's ending, the files of a send-file call alone
  expect(['a.MP4', 'x/y.webm', 'b.mp3', 'c.jpeg', 'd.svg', 'e.txt', 'mp4', '.png'].map(mediaKindOf)).toEqual(['video', 'video', 'audio', 'image', 'image', null, null, null])
  expect(sentFilesOf('Bash', { files: ['a.mp4'] })).toEqual([])
  expect(sentFilesOf(SEND_TOOL, { files: ['a.mp4', 7, ' '], caption: ' 설명 ' })).toEqual([{ path: 'a.mp4', caption: '설명' }])
})

test('gallery T3 비운 뒤와 새 세션에서도 남고, 다른 프로젝트에는 보이지 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  await start($)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  const key = galleryKeyIn(kit)

  await $.session.end({ reason: 'clear', sessionId: 'local-id' } as never)
  expect(await drawnText($)).toContain('갤러리 · 1')
  // a new session of the project reads the store
  await start($)
  expect(await drawnText($)).toContain('갤러리 · 1')
  // the gallery kept for another project is not this one's
  kit.store.set(`${key}-other`, kit.store.get(key))
  kit.store.delete(key)
  await start($)
  expect(await drawnText($)).not.toContain('갤러리')
})

test('gallery T4 같은 것은 한 번만 남고, 한도를 넘으면 오래된 것부터 빠진다', () => {
  const twice = keepGallery(keepGallery(galleryOf(galPicture('a', 1), sentFile('x.mp4', 2)), [galPicture('a', 5)]), [sentFile('x.mp4', 6)])
  expect(twice.items.map(one => [one.title, one.at])).toEqual([['a', 5], ['x.mp4', 6]])
  // the same title with another drawing is another galPicture
  expect(keepGallery(galleryOf(galPicture('a', 1)), [galPicture('a', 2, '<p>다른 그림</p>')]).items).toHaveLength(2)

  const many = Array.from({ length: GALLERY_ROOM + 1 }, (_, i) => sentFile(`f${i}.png`, i))
  const full = keepGallery(NO_GALLERY, many)
  expect(full.items).toHaveLength(GALLERY_ROOM)
  expect(full.items[0]?.title).toBe('f1.png')

  // over the room for code: the oldest pictures leave, files stay
  const tight = keepGallery(NO_GALLERY, [galPicture('old', 1, 'x'.repeat(60)), sentFile('keep.mp4', 2), galPicture('new', 3, 'y'.repeat(60))], GALLERY_ROOM, 100)
  expect(tight.items.map(one => one.title)).toEqual(['keep.mp4', 'new'])
  // the address the page went up at is kept through an add
  expect(keepGallery({ items: [], url: 'https://claude.ai/artifact/a' }, [galPicture('a')]).url).toBe('https://claude.ai/artifact/a')
})

test('gallery T5 저장의 값이 틀린 모양이면 빈 갤러리다 — 바른 항목만 남는다', () => {
  expect(parseGallery(null)).toEqual({ items: [] })
  expect(parseGallery('갤러리')).toEqual({ items: [] })
  expect(parseGallery({ items: 'x' })).toEqual({ items: [] })
  const good = galPicture('a')
  expect(parseGallery({ items: [good, { kind: 'picture', key: 'k', title: 't', at: 1 }, { kind: 'film', key: 'k', title: 't', at: 1, path: '/x' }, 7], url: 3 })).toEqual({ items: [good] })
  expect(parseGallery({ items: [good], url: 'https://claude.ai/artifact/a' }).url).toBe('https://claude.ai/artifact/a')
})

test('gallery T6 칸에는 자료 줄이 없다 — 모인 수와 페이지를 여는 것 하나뿐이다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  writesBy(on)
  aftersBy(on)
  artifactBy(on, true)
  await start($)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('b_chart') } as never)
  await settle()
  // no page up: the count and one button — no row, no button, no title of any one thing
  const before = await drawnText($)
  expect(before).toContain('갤러리 · 2')
  expect(before).toContain('gallery-open')
  expect(before).not.toContain('gallery-show')
  expect(before).not.toContain('a chart')
  expect(before).not.toContain('b chart')

  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  // page up, on a remote surface: the count and one link to the page — still no row
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })
  expect((await ui.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(GAL_URL)
  expect(await ui.find({ type: 'Link', text: 'a chart' })).toBeFalsy()
  expect(await ui.find({ type: 'Link', text: 'b chart' })).toBeFalsy()
  const after = await drawnText($)
  expect(after).not.toContain('gallery-show')
  expect(after).not.toContain('a chart')
})

test('gallery T7 올릴 파일 표는 못 올리는 파일을 빼고 까닭을 단다', () => {
  const ok = sentFile('out/a.mp4', 1)
  const gone = sentFile('out/gone.mp4', 2)
  const big = sentFile('out/big.mp4', 3)
  const twin = sentFile('other/a.mp4', 4)
  const late = sentFile('out/last 영상.mp4', 5)
  const kept = galleryOf(galPicture('p', 0), ok, gone, big, twin, late)
  const sizes = { '/work/out/a.mp4': 40, '/work/out/gone.mp4': null, '/work/out/big.mp4': 101, '/work/other/a.mp4': 40, '/work/out/last 영상.mp4': 30 }
  const publish = galleryPublishFiles(kept, sizes, 100, 100)

  // the newest take the room first: 30 + 40, and the older 40 no longer fits
  expect(publish.files).toEqual({ 'media/5-last___.mp4': '/work/out/last 영상.mp4', 'media/4-a.mp4': '/work/other/a.mp4' })
  expect(publish.served).toEqual({ [late.key]: 'media/5-last___.mp4', [twin.key]: 'media/4-a.mp4' })
  expect(publish.skipped[gone.key]).toContain('파일 없음')
  expect(publish.skipped[big.key]).toContain('너무 큼')
  expect(publish.skipped[ok.key]).toContain('자리 없음')
  expect(Object.keys(publish.skipped)).toHaveLength(3)
})

test('gallery T8 페이지에 시안의 요소가 모두 있다 — 개수 · 걸러 보기 · 날짜 묶음 · 카드 · 보는 자리', () => {
  const film = sentFile('out/motion.mp4', GALLERY_NOW - GAL_HOUR, '창 움직임')
  const sound = sentFile('out/notice.wav', GALLERY_NOW - DAY, '알림 소리')
  const shot = sentFile('out/shot.png', GALLERY_NOW - 2 * GAL_HOUR)
  const kept = galleryOf(sound, galPicture('version_compare', GALLERY_NOW - 3 * GAL_HOUR), shot, film, galPicture('step_pick', GALLERY_NOW))
  const publish = galleryPublishFiles(kept, { '/work/out/motion.mp4': 10, '/work/out/notice.wav': 10, '/work/out/shot.png': 10 })
  const page = galleryPage(kept, publish, GALLERY_NOW, 0)

  // a whole HTML document by its first line (the publishing tool takes nothing else), titled as the gallery is named
  expect(page.startsWith('<!DOCTYPE html>\n<meta charset="utf-8">')).toBe(true)
  expect(page).toContain('<title>SCV 갤러리</title>')
  expect(galleryPage({ ...kept, name: 'SCV 갤러리-demo-20261202-v1' }, publish, GALLERY_NOW, 0)).toContain('<title>SCV 갤러리-demo-20261202-v1</title>')
  expect(page).toContain('자료 5개')
  for (const chip of ['>전체<', '>그림 3<', '>영상 1<', '>소리 1<']) expect(page).toContain(chip)
  expect(page).toContain('오늘 · 12월 2일')
  expect(page).toContain('어제 · 12월 1일')
  expect(page.match(/class="card"/g)).toHaveLength(5)
  expect(page.match(/<section class="day">/g)).toHaveLength(2)
  // newest first, each card with its title, kind and time
  expect(page.indexOf('step pick')).toBeLessThan(page.indexOf('창 움직임'))
  expect(page).toContain('<span class="meta">영상 · 09:02</span>')
  expect(page).toContain('<span class="meta">소리 · 12월 1일 10:02</span>')
  // a file is known by its served path alone; a galPicture file shows itself as its card's galPicture
  expect(page).toContain('"s":"media/3-motion.mp4"')
  expect(page).toContain('<img src="media/2-shot.png"')
  expect(page).not.toContain('/work/')
  // the page brings no skeleton of its own (its script builds the frame's document, which has one)
  expect(page.slice(0, page.indexOf('<script'))).not.toMatch(/<\/?(html|head|body)[ >]/)
  // both looks: light values first, the dark ones under the two dark rules
  expect(page).toContain('--bg:#f5f4ef')
  expect(page).toContain('@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#161614')
  expect(page).toContain(':root[data-theme="dark"]{--bg:#161614')
  expect(page).toContain('id="viewer" hidden')
  // a file that could not go up says why on its card's view
  const none = galleryPage(galleryOf(film), galleryPublishFiles(galleryOf(film), {}), GALLERY_NOW, 0)
  expect(none).toContain('"x":"파일 없음')
  expect(galleryPage(NO_GALLERY, galleryPublishFiles(NO_GALLERY, {}), GALLERY_NOW, 0)).toContain('아직 모인 자료가 없습니다')
})

test('gallery T9 페이지의 자료는 그림 코드 속의 글자에 깨지지 않는다', () => {
  const code = `<svg><text>한글 "따옴표" 'x'</text></svg>\n<script>var a = "</script>" + '<!--'; </script>`
  const kept = galleryOf(galPicture('tricky', GALLERY_NOW, code))
  const page = galleryPage(kept, galleryPublishFiles(kept, {}), GALLERY_NOW, 0)
  const data = page.match(/<script type="application\/json" id="gallery-data">(.*)<\/script>/)?.[1] ?? ''

  expect(data).not.toContain('<')
  expect((JSON.parse(data) as { c: string }[])[0]?.c).toBe(code)
  // three script elements, each closed once
  expect(page.match(/<script/g)).toHaveLength(3)
  expect(page.match(/<\/script>/g)).toHaveLength(3)
})

test('gallery T10 · T12 /scv-gallery 가 페이지를 쓰고 스스로 올린다 — Claude 에게는 아무것도 묻지 않고, 자료가 없으면 아무것도 하지 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  const submitted = submittedBy(on)
  const writes = writesBy(on)
  aftersBy(on)
  const tool = artifactBy(on, true)
  await start($)

  const empty = await $.command.run({ command: 'scv-gallery', args: '' } as never)
  expect(JSON.stringify(empty)).toContain('아직 모인 자료가 없습니다')
  expect(Object.keys(writes)).toEqual([])
  expect(tool.calls).toEqual([])

  kit.outputs['/work/out/a.mp4'] = { text: 'x', size: 1000, mtimeMs: 1 }
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  await $.tool.call({ tool: SEND_TOOL, files: ['out/a.mp4'], caption: '영상' } as never)
  await settle()
  // with no page up nothing goes up while the turn runs: a first publish waits for the turn's end, or the person's ask
  expect(tool.calls).toEqual([])
  const ran = await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()

  expect(JSON.stringify(ran)).toContain(`갤러리 페이지를 올렸습니다(자료 2개) — ${GAL_URL}`)
  expect(Object.keys(writes).sort()).toEqual(['/work/scv/.gallery/.gitignore', '/work/scv/.gallery/index.html'])
  expect(writes['/work/scv/.gallery/.gitignore']).toBe('*\n')
  expect(writes['/work/scv/.gallery/index.html']).toContain('자료 2개')
  // the mod itself called the publishing tool, once: the page, the file beside it, the name and the icon of a first publish
  expect(tool.calls).toHaveLength(1)
  expect(tool.calls[0]?.tool).toBe(PUBLISH_TOOL)
  expect(sentFiles(tool.calls[0])).toEqual({ 'index.html': '/work/scv/.gallery/index.html', 'media/1-a.mp4': '/work/out/a.mp4' })
  expect(tool.calls[0]?.title).toBe(galleryIn(kit).name)
  expect(tool.calls[0]?.icon).toBe('gallery')
  expect(tool.calls[0]?.slug).toBeUndefined()
  expect(galleryIn(kit).url).toBe(GAL_URL)
  expect(galleryStale(galleryIn(kit))).toBe(false)
  // no prompt went to Claude
  expect(submitted).toEqual([])
})

test('gallery T11 올린 주소를 기억해 다음에는 같은 주소로 올린다 — 비운 뒤에도', async ($, on) => {
  const kit = engine(on, {})
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  const submitted = submittedBy(on)
  writesBy(on)
  aftersBy(on)
  const tool = artifactBy(on)
  await start($)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  // a publish of another page — one Claude made — is not the gallery's page: the gallery keeps no address from it
  await $.tool.call({ tool: PUBLISH_TOOL, files: [{ as: 'index.html', path: '/work/report.html' }], title: '보고서' } as never)
  expect(galleryIn(kit).url).toBeUndefined()
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  expect(galleryIn(kit).url).toBe(GAL_URL)

  await $.session.end({ reason: 'clear', sessionId: 'local-id' } as never)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  // the same page: named by what the tool calls it and the version that is up — no second page, no icon
  expect(tool.publishes()).toHaveLength(2)
  expect({ slug: tool.publishes()[1]?.slug, base_version: tool.publishes()[1]?.base_version }).toEqual({ slug: 'slug-1', base_version: 'slug-1@1' })
  expect(tool.publishes()[1]?.icon).toBeUndefined()
  expect(Object.keys(tool.pages)).toEqual(['slug-1'])
  expect(galleryIn(kit).url).toBe(GAL_URL)
  expect(submitted).toEqual([])
  // pure parts: a read, another tool's call and an answer with no address leave no address (the input's shape: review T17d)
  const page = { files: [{ as: 'index.html', path: '/work/scv/.gallery/index.html' }] }
  expect(galleryPublishedOf(ARTIFACT_GET_TOOL, page, 'https://claude.ai/artifact/x')).toBeNull()
  expect(galleryPublishedOf(ARTIFACT_TOOL, page, 'https://claude.ai/artifact/x')).toBeNull()
  expect(galleryPublishedOf(PUBLISH_TOOL, page, '올리지 못함')).toBeNull()
  expect(galleryPublishedOf(PUBLISH_TOOL, page, 'https://claude.ai/artifact/x')?.said.url).toBe('https://claude.ai/artifact/x')
})

test('gallery T16 올린 판이 바뀌었다고 거절되면 지금 판을 읽고 다시 올린다 — 올리지 못하면 까닭을 알리고 칸에 남긴다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  writesBy(on)
  aftersBy(on)
  const submitted = submittedBy(on)
  const tool = artifactBy(on, true)
  await start($)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  expect(tool.names()).toEqual(['publish_files'])

  // another session published meanwhile: the version this one knows is no longer the live one — read once, sent again
  tool.bump('slug-1')
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('b_chart') } as never)
  await settle()
  expect(tool.names()).toEqual(['publish_files', 'publish_files', 'get_artifact', 'publish_files'])
  expect(tool.calls[2]?.slug).toBe('slug-1')
  expect(galleryStale(galleryIn(kit))).toBe(false)

  // the tool refuses for another reason: tried once, not in a loop — the reason stays in the card and the command says it
  tool.state.fail = 'The page could not be stored right now\nsecond line'
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('c_chart') } as never)
  await settle()
  expect(tool.publishes()).toHaveLength(4)
  expect(galleryStale(galleryIn(kit))).toBe(true)
  expect(await drawnText($)).toContain('올리지 못함 — The page could not be stored right now')
  const ran = await $.command.run({ command: 'scv-gallery', args: '' } as never)
  expect(JSON.stringify(ran)).toContain('갤러리 페이지를 올리지 못했습니다 — The page could not be stored right now')
  expect(JSON.stringify(ran)).not.toContain('second line')

  // it works again: the page goes up and the line leaves the card
  tool.state.fail = null
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  expect(galleryStale(galleryIn(kit))).toBe(false)
  expect(await drawnText($)).not.toContain('올리지 못함')
  expect(submitted).toEqual([])
})

test('gallery T13 링크가 없을 때 "크게 보기"는 명령과 같다 — 창이 스스로 올리고, 데스크톱에서는 앱 안에서 연다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  const submitted = submittedBy(on)
  const writes = writesBy(on)
  aftersBy(on)
  const tool = artifactBy(on, true)
  await start($)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await ui.press({ key: 'gallery-open' })
  await settle()
  expect(Object.keys(writes)).toContain('/work/scv/.gallery/index.html')
  expect(tool.publishes()).toHaveLength(1)
  expect(kit.toasts.some(one => one.includes(`갤러리 페이지를 올렸습니다(자료 1개) — ${GAL_URL}`))).toBe(true)
  // on the desktop the card stays a button — it opens the page inside the app (T24)
  expect(tool.opens()).toHaveLength(1)
  expect(await ui.find({ type: 'Link', text: '크게 보기' })).toBeFalsy()
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeTruthy()
  // nothing was asked of Claude: no prompt, and a row never asks for the thing to be drawn or sent again
  expect(submitted).toEqual([])
})

test('gallery T21 링크가 없을 때 올리는 중에 또 누르면 겹쳐 올리지 않고 알림만 뜬다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  const submitted = submittedBy(on)
  writesBy(on)
  aftersBy(on)
  const tool = artifactBy(on, true)
  const gate: { open: () => void } = { open: () => undefined }
  tool.state.held = new Promise<void>(done => {
    gate.open = done
  })
  await start($)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  expect(await drawnText($)).toContain('gallery-open')

  // The presses are not awaited one by one: in the kit a press answers only once the tool call its handler left open
  // has ended, though the handler itself has run — so each is sent, and all are awaited after the publish is let go.
  const presses = [pressHere($, 'gallery-open')]
  await settle()
  // the first is still going up: the button twice more
  presses.push(pressHere($, 'gallery-open'))
  await settle()
  presses.push(pressHere($, 'gallery-open'))
  await settle()
  expect(kit.toasts.filter(one => one.includes('이미 올리는 중입니다.'))).toHaveLength(2)
  expect(tool.publishes()).toHaveLength(1)
  tool.state.held = null
  gate.open()
  await Promise.all(presses)
  await settle()
  expect(tool.publishes()).toHaveLength(1)
  expect(kit.toasts.some(one => one.includes('갤러리 페이지를 올렸습니다(자료 1개)'))).toBe(true)
  expect(submitted).toEqual([])
})

test('gallery T22 원격 화면에서 링크가 있으면 "크게 보기"는 링크다 — 올린 페이지가 바로 열리고 누를 버튼이 없다', async ($, on) => {
  const kit = engine(on, {})
  const submitted = submittedBy(on)
  writesBy(on)
  aftersBy(on)
  artifactBy(on)
  await start($)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })

  expect(galleryIn(kit).url).toBe(GAL_URL)
  expect((await ui.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(GAL_URL)
  // no button is left to press: nothing can pile up while Claude works
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeFalsy()
  expect(await ui.find({ type: 'Button', key: 'gallery-show-0' })).toBeFalsy()
  expect(submitted).toEqual([])
})

test('gallery T23 여는 주소 · 올리기의 결과 읽기 — 순수 부분', () => {
  expect(galleryLink(undefined)).toBeNull()
  // a remote surface opens an https address only
  expect(galleryLink('http://claude.ai/artifact/x')).toBeNull()
  expect(galleryLink('https://claude.ai/artifact/x')).toBe('https://claude.ai/artifact/x')

  // the tool's answer: up with its address (words alone, or a result that names it), the version sent no longer
  // the live one, the tool not the mod's to call, or failed with the reason's first line (more: review T17b–T17d)
  expect(galleryPublishOutcome({ result: {}, text: 'Published /w/scv/.gallery/index.html at https://claude.ai/artifact/abc (Version 4, version id 1-2)' })).toEqual({ kind: 'up', said: { url: 'https://claude.ai/artifact/abc' } })
  expect(galleryPublishOutcome({ result: { url: 'https://claude.ai/artifact/abc', seq: 4 } })).toEqual({ kind: 'up', said: { url: 'https://claude.ai/artifact/abc' } })
  expect(galleryPublishOutcome({ deny: 'Conflict: base_version a@1 is not the live version.' })).toEqual({ kind: 'conflict' })
  expect(galleryPublishOutcome({ deny: 'No such tool\nmore' })).toEqual({ kind: 'no-tool' })
  expect(galleryPublishOutcome({ deny: 'The file is too large\nmore' })).toEqual({ kind: 'failed', why: 'The file is too large' })
  expect(galleryPublishOutcome({ isError: true, result: {}, text: 'Could not publish to https://claude.ai/artifact/abc' })).toEqual({ kind: 'failed', why: 'Could not publish to https://claude.ai/artifact/abc' })
  expect(galleryPublishOutcome(null).kind).toBe('failed')
  expect(galleryPublishOutcome({ deny: 'x'.repeat(200) })).toEqual({ kind: 'failed', why: 'x'.repeat(80) })

  // the page
  const gallery = galleryOf(galPicture('a_chart', GALLERY_NOW))
  const page = galleryPage(gallery, galleryPublishFiles(gallery, {}), GALLERY_NOW, 0)
  // nothing links to one thing's place any more: the page carries no place names
  expect(page).not.toContain('location.hash')
  expect(page).not.toContain('hashchange')
})

import { MIRROR_ACTS_GALLERY, SHOW_PANE_TOOL, galleryCanOpen, galleryControl, galleryHandoff, galleryOpenInput, galleryOpenOutcome, galleryShowInput, galleryWire, takeGalleryWire } from './model'

// A page up and the desktop app drawing: "크게 보기" opens it inside the app — one open call, no publish.
const galleryPressKit = async ($: Engine, on: On) => {
  const kit = nowEngine(on)
  withProject(kit)
  const submitted = submittedBy(on)
  writesBy(on)
  aftersBy(on)
  const tool = artifactBy(on, true)
  await start($)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)

  return { kit, submitted, tool }
}

test('gallery T24 데스크톱 앱에서 "크게 보기"는 앱 안의 아티팩트로 연다 — 올린 페이지가 있으면 열기만, 없으면 올린 뒤 그 주소로 열고, 거절되면 링크로 물러난다', async ($, on) => {
  // (a) a page is up: one open call with its address, no publish
  const a = await galleryPressKit($, on)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  expect(a.tool.publishes()).toHaveLength(1)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Link', text: '크게 보기' })).toBeFalsy()
  await ui.press({ key: 'gallery-open' })
  await settle()
  expect(a.tool.publishes()).toHaveLength(1)
  expect(a.tool.opens().map(({ tool, action, url }) => ({ tool, action, url }))).toEqual([{ tool: 'Artifact', action: 'open', url: GAL_URL }])
  // then the pane that shows artifacts is brought into view, once
  expect(a.tool.shows()).toEqual([{ tool: 'mcp__ccd_view__show_pane', pane: 'artifact' }])
  // a successful open says nothing and leaves no line
  expect(await drawnText($)).not.toContain('앱에서 열지 못함')
  expect(a.submitted).toEqual([])
  await ui.unmount()
})

test('gallery T24b 올린 페이지가 없으면 올린 다음 올라간 주소로 연다 — 알림은 올리기 한 줄뿐', async ($, on) => {
  const b = await galleryPressKit($, on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gallery-open' })
  await settle()
  expect(b.tool.calls.map(one => one.tool)).toEqual([PUBLISH_TOOL, ARTIFACT_TOOL])
  expect({ action: b.tool.calls[1]?.action, url: b.tool.calls[1]?.url }).toEqual({ action: 'open', url: GAL_URL })
  expect(b.kit.toasts.filter(one => one.includes('갤러리 페이지를 올렸습니다'))).toHaveLength(1)
  expect(b.kit.toasts.filter(one => one.includes('앱'))).toEqual([])
  await ui.unmount()
})

test('gallery T24c 앱이 여는 것을 거절하면 칸은 링크가 되고 까닭 한 줄이 남는다 — 그 세션에서는 링크로 남는다', async ($, on) => {
  const c = await galleryPressKit($, on)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  c.tool.state.openDeny = 'Artifact open is not available here\nsecond line'
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gallery-open' })
  await settle()
  expect(c.tool.opens()).toHaveLength(1)
  // a refused open brings no pane into view
  expect(c.tool.shows()).toEqual([])
  expect((await ui.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe('https://claude.ai/desktop/artifact/abc-123')
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeFalsy()
  const drawn = await drawnText($)
  expect(drawn).toContain('앱에서 열지 못함 — Artifact open is not available here')
  expect(drawn).not.toContain('second line')
  await ui.unmount()
})

test('gallery T24e 아티팩트 칸을 보이는 호출이 거절돼도 여는 일은 실패가 아니다 — 단추가 남고 까닭 줄이 없다', async ($, on) => {
  const e = await galleryPressKit($, on)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  e.tool.state.showDeny = 'No such tool available: mcp__ccd_view__show_pane'
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gallery-open' })
  await settle()
  expect(e.tool.opens()).toHaveLength(1)
  expect(e.tool.shows()).toHaveLength(1)
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeTruthy()
  expect(await drawnText($)).not.toContain('앱에서 열지 못함')
  expect(galleryShowInput()).toEqual({ tool: 'mcp__ccd_view__show_pane', pane: 'artifact' })
  await ui.unmount()
})

test('gallery T24d 앱 안에서 여는 호출의 모양 · 결과 읽기 · 칸의 단추 고르기 — 순수 부분', () => {
  expect(galleryOpenInput('https://claude.ai/artifact/x')).toEqual({ tool: 'Artifact', action: 'open', url: 'https://claude.ai/artifact/x' })
  expect(galleryOpenOutcome({ result: {}, text: '[Artifact open]' })).toEqual({ kind: 'opened' })
  expect(galleryOpenOutcome({})).toEqual({ kind: 'opened' })
  expect(galleryOpenOutcome(null)).toEqual({ kind: 'opened' })
  expect(galleryOpenOutcome({ deny: 'No such tool\nmore' })).toEqual({ kind: 'failed', why: 'No such tool' })
  expect(galleryOpenOutcome({ deny: '' })).toEqual({ kind: 'failed', why: '거절됨' })
  expect(galleryOpenOutcome({ isError: true, text: 'Could not open\nx' })).toEqual({ kind: 'failed', why: 'Could not open' })
  expect(galleryOpenOutcome({ isError: true, text: '' })).toEqual({ kind: 'failed', why: '답이 없음' })
  expect(galleryOpenOutcome({ deny: 'x'.repeat(200) })).toEqual({ kind: 'failed', why: 'x'.repeat(80) })

  const url = 'https://claude.ai/artifact/x'
  const base = { surface: 'desktop', url, count: 3, hasLink: true, hasControls: true, hasOpenTool: true, isOpenRefused: false }
  expect(galleryControl({ ...base, count: 0 })).toEqual({ kind: 'none' })
  expect(galleryControl({ ...base, count: 0, url: undefined })).toEqual({ kind: 'none' })
  expect(galleryControl(base)).toEqual({ kind: 'open', url })
  expect(galleryControl({ ...base, hasLink: false })).toEqual({ kind: 'open', url })
  expect(galleryControl({ ...base, isOpenRefused: true })).toEqual({ kind: 'link', href: 'https://claude.ai/desktop/artifact/x' })
  expect(galleryControl({ ...base, hasControls: false })).toEqual({ kind: 'link', href: 'https://claude.ai/desktop/artifact/x' })
  expect(galleryControl({ ...base, isOpenRefused: true, hasLink: false })).toEqual({ kind: 'none' })
  expect(galleryControl({ ...base, hasControls: false, hasLink: false })).toEqual({ kind: 'none' })
  // not https: no page to open
  expect(galleryControl({ ...base, url: 'http://claude.ai/artifact/x' })).toEqual({ kind: 'publish' })
  expect(galleryControl({ ...base, url: undefined })).toEqual({ kind: 'publish' })
  expect(galleryControl({ ...base, url: null, hasControls: false })).toEqual({ kind: 'none' })
})

test('gallery T25 원격 화면(mobile)에서는 링크가 그대로다 — 앱에서 여는 호출은 누른 기기가 아니라 작업 컴퓨터에서 열리므로 하지 않는다', async ($, on) => {
  const p = await galleryPressKit($, on)
  // no page yet: the button only publishes, and opens nothing on the working computer
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })
  await ui.press({ key: 'gallery-open' })
  await settle()
  expect(p.tool.publishes()).toHaveLength(1)
  expect(p.tool.opens()).toEqual([])
  // the page is up: a link, and still no open call
  expect((await ui.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(GAL_URL)
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeFalsy()
  expect(p.tool.opens()).toEqual([])
  await ui.unmount()

  const url = 'https://claude.ai/artifact/x'
  const base = { url, count: 1, hasLink: true, hasControls: true, hasOpenTool: true, isOpenRefused: false }
  expect(galleryControl({ ...base, surface: 'mobile' })).toEqual({ kind: 'link', href: url })
  expect(galleryControl({ ...base, surface: 'desktop' })).toEqual({ kind: 'open', url })
  expect(galleryControl({ ...base, surface: 'mobile', hasLink: false })).toEqual({ kind: 'none' })
})

// The web address that opens the page in the Claude desktop app on the device it is pressed on.
const HANDOFF_URL = 'https://claude.ai/desktop/artifact/abc-123'
// A session whose built-in publishing tool was replaced by a server's tools (a session reached from another device):
// none of them opens a page.
const NO_OPEN_TOOLS = [
  { name: 'Read', description: '', mcp: false },
  { name: 'mcp__claude-artifacts__publish_version', description: '', mcp: true },
]
// A session that has the tool that opens a page inside the app, and the server's tool that publishes one.
const OPEN_TOOLS = [
  { name: 'Artifact', description: '', mcp: false },
  { name: 'mcp__claude-artifacts__publish_files', description: '', mcp: true },
]
const NO_TOOL_DENY = 'scv-dashboard: $.tool.call: no tool named "Artifact" in this session. The MCP server \'claude-artifacts\' replaced the built-in Artifact tools here.\nsecond line'
const toolsBy = (on: On, first: { name: string; description: string; mcp: boolean }[]) => {
  const state = { tools: first }
  on('tool.list' as never, (() => ({ value: state.tools })) as never)

  return state
}

test('gallery T28 앱에서 여는 도구가 없는 세션(원격으로 붙은 세션)에서는 "크게 보기"가 앱으로 넘기는 링크다 — 실패 글도 여는 호출도 없다', async ($, on) => {
  toolsBy(on, NO_OPEN_TOOLS)
  const k = await galleryPressKit($, on)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(HANDOFF_URL)
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeFalsy()
  expect(await drawnText($)).not.toContain('앱에서 열지 못함')
  expect(k.tool.opens()).toEqual([])
  await ui.unmount()
  // a phone keeps the page's own address: its link was never seen to hand over
  const phone = await $.ui.mount({ ...PANE, surface: 'mobile' })
  expect((await phone.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(GAL_URL)
  await phone.unmount()
})

test('gallery T28b 여는 도구가 목록에 있으면 지금처럼 단추다 — 다른 도구가 많아도 같다', async ($, on) => {
  toolsBy(on, [...NO_OPEN_TOOLS, { name: 'Artifact', description: '', mcp: false }])
  const k = await galleryPressKit($, on)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeTruthy()
  expect(await ui.find({ type: 'Link', text: '크게 보기' })).toBeFalsy()
  await ui.press({ key: 'gallery-open' })
  await settle()
  expect(k.tool.opens()).toHaveLength(1)
  await ui.unmount()
})

test('gallery T28c 앱으로 넘기는 주소 · 여는 도구가 있는지 · 칸의 단추 고르기 — 순수 부분', () => {
  expect(galleryHandoff('https://claude.ai/artifact/x')).toBe('https://claude.ai/desktop/artifact/x')
  expect(galleryHandoff('https://claude.ai/artifact/2uTP_iPq-2D4')).toBe('https://claude.ai/desktop/artifact/2uTP_iPq-2D4')
  // no mark on the page's own address: that one hands over in one browser on one system only
  expect(galleryHandoff('https://claude.ai/artifact/x')).not.toContain('open_in_app')
  // an address of another shape is left as it is: only the page's own address is known to hand over
  expect(galleryHandoff('https://claude.ai/artifact/x?org=1')).toBe('https://claude.ai/artifact/x?org=1')
  expect(galleryHandoff('https://claude.ai/artifact/x?open_in_app=1')).toBe('https://claude.ai/artifact/x?open_in_app=1')
  expect(galleryHandoff('https://claude.ai/code/artifact/x')).toBe('https://claude.ai/code/artifact/x')
  expect(galleryHandoff('https://example.com/artifact/x')).toBe('https://example.com/artifact/x')
  expect(galleryHandoff('http://claude.ai/artifact/x')).toBeNull()
  expect(galleryHandoff(undefined)).toBeNull()
  expect(galleryHandoff(null)).toBeNull()

  expect(galleryCanOpen(['Read', 'Artifact'])).toBe(true)
  expect(galleryCanOpen(['Read', 'mcp__claude-artifacts__publish_version'])).toBe(false)
  expect(galleryCanOpen(['ArtifactData'])).toBe(false)
  // a list that could not be read says nothing: the open is tried as before
  expect(galleryCanOpen([])).toBe(true)

  const url = 'https://claude.ai/artifact/x'
  const handoff = 'https://claude.ai/desktop/artifact/x'
  const base = { surface: 'desktop', url, count: 3, hasLink: true, hasControls: true, hasOpenTool: true, isOpenRefused: false }
  expect(galleryControl(base)).toEqual({ kind: 'open', url })
  expect(galleryControl({ ...base, hasOpenTool: false })).toEqual({ kind: 'link', href: handoff })
  expect(galleryControl({ ...base, hasOpenTool: false, hasLink: false })).toEqual({ kind: 'none' })
  expect(galleryControl({ ...base, isOpenRefused: true })).toEqual({ kind: 'link', href: handoff })
  expect(galleryControl({ ...base, hasControls: false })).toEqual({ kind: 'link', href: handoff })
  // any other surface keeps the page's own address
  expect(galleryControl({ ...base, surface: 'mobile' })).toEqual({ kind: 'link', href: url })
  expect(galleryControl({ ...base, surface: 'mobile', hasOpenTool: false })).toEqual({ kind: 'link', href: url })
  expect(galleryControl({ ...base, surface: 'vscode', hasOpenTool: false })).toEqual({ kind: 'link', href: url })
  // nothing up yet: the button that publishes, with or without the tool
  expect(galleryControl({ ...base, url: undefined, hasOpenTool: false })).toEqual({ kind: 'publish' })
})

test('gallery T29 도구가 없어서 거절된 열기는 실패 글 없이 앱으로 넘기는 링크로 바뀐다 — 시작 때는 도구가 있던 세션', async ($, on) => {
  const k = await galleryPressKit($, on)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  k.tool.state.openDeny = NO_TOOL_DENY
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeTruthy()
  await ui.press({ key: 'gallery-open' })
  await settle()
  expect(k.tool.opens()).toHaveLength(1)
  expect(k.tool.shows()).toEqual([])
  expect((await ui.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(HANDOFF_URL)
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeFalsy()
  const drawn = await drawnText($)
  expect(drawn).not.toContain('앱에서 열지 못함')
  expect(drawn).not.toContain('no tool named')
  await ui.unmount()
})

test('gallery T29b 도구 목록이 바뀐 뒤 턴이 끝나면 누르지 않아도 링크가 된다 — 여는 호출은 나가지 않는다', async ($, on) => {
  const tools = toolsBy(on, OPEN_TOOLS)
  const k = await galleryPressKit($, on)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeTruthy()
  tools.tools = NO_OPEN_TOOLS
  await endTurn($)
  await settle()
  expect((await ui.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(HANDOFF_URL)
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeFalsy()
  expect(k.tool.opens()).toEqual([])
  await ui.unmount()
})

test('gallery T29d 목록에는 도구가 있는데 호출이 도구 없음으로 거절된 세션 — 턴이 끝나도 링크로 남는다(단추와 번갈아 바뀌지 않는다)', async ($, on) => {
  toolsBy(on, OPEN_TOOLS)
  const k = await galleryPressKit($, on)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  k.tool.state.openDeny = NO_TOOL_DENY
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gallery-open' })
  await settle()
  expect((await ui.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(HANDOFF_URL)
  await endTurn($)
  await settle()
  expect((await ui.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(HANDOFF_URL)
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeFalsy()
  expect(k.tool.opens()).toHaveLength(1)
  await ui.unmount()
})

// What an earlier version left in the session's kept values, which a reload does not clear.
const keptOpenFail = (on: On, kept: string) => {
  const state = { kept: kept as string | null, isSeeded: true }
  on('state.get' as never, ((_: unknown, e: { key: string }, next: (e: unknown) => unknown) => (e.key === 'galleryOpenFail' && state.isSeeded ? { value: { value: state.kept, version: 1 } } : next(e))) as never)
  on('state.set' as never, ((_: unknown, e: { key: string }, next: (e: unknown) => unknown) => {
    if (e.key === 'galleryOpenFail') state.isSeeded = false

    return next(e)
  }) as never)

  return state
}

test('gallery T31 업데이트 전에 기억된 "도구 없음" 실패 글은 세션을 시작할 때 지운다 — 칸은 링크로 남는다', async ($, on) => {
  keptOpenFail(on, 'scv-dashboard: $.tool.call: no tool named "Artifact" in this session. The MCP se')
  toolsBy(on, OPEN_TOOLS)
  const k = await galleryPressKit($, on)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await drawnText($)
  expect(drawn).not.toContain('앱에서 열지 못함')
  expect(drawn).not.toContain('no tool named')
  expect((await ui.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(HANDOFF_URL)
  expect(await ui.find({ type: 'Button', key: 'gallery-open' })).toBeFalsy()
  expect(k.tool.opens()).toEqual([])
  await ui.unmount()
})

test('gallery T31b 다른 까닭으로 기억된 실패 글은 세션을 시작해도 남는다', async ($, on) => {
  keptOpenFail(on, 'Artifact open is not available here')
  const k = await galleryPressKit($, on)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await drawnText($)).toContain('앱에서 열지 못함 — Artifact open is not available here')
  expect((await ui.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(HANDOFF_URL)
  expect(k.tool.opens()).toEqual([])
  await ui.unmount()
})

test('gallery T29c 도구가 없다는 거절과 다른 거절을 가른다 — 순수 부분', () => {
  expect(galleryOpenOutcome({ deny: NO_TOOL_DENY })).toEqual({ kind: 'missing' })
  expect(galleryOpenOutcome({ deny: '$.tool.call: no tool named "Artifact" in this session.' })).toEqual({ kind: 'missing' })
  expect(galleryOpenOutcome({ isError: true, text: 'no tool named "Artifact" in this session' })).toEqual({ kind: 'missing' })
  // any other refusal keeps its reason
  expect(galleryOpenOutcome({ deny: 'Artifact open is not available here' })).toEqual({ kind: 'failed', why: 'Artifact open is not available here' })
  expect(galleryOpenOutcome({ deny: 'No such tool\nmore' })).toEqual({ kind: 'failed', why: 'No such tool' })
})

const HOST_URL = 'https://claude.ai/artifact/host-1'
const galleryHost = (gallery: unknown, acts = MIRROR_ACTS) => HOST_STATE({ acts, ...(gallery === undefined ? {} : { gallery }) })

test('gallery T26 보는 세션에도 갤러리 칸이 있다 — 작업 세션이 보낸 개수와 주소만으로 그린다', async ($, on) => {
  // (a) an address: the viewer's own app opens it with the viewer's own call
  const tool = artifactBy(on)
  const env = await startViewer($, on)
  await hostSends($, galleryHost({ count: 5, url: HOST_URL }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^갤러리 · 5$/)).toBe('갤러리 · 5')
  expect(await has(ui, 'gallery-open')).toBe(true)
  await ui.press({ key: 'gallery-open' })
  await settle()
  expect(tool.opens().map(({ tool, action, url }) => ({ tool, action, url }))).toEqual([{ tool: 'Artifact', action: 'open', url: HOST_URL }])
  expect(actsOf(env)).toEqual([])
  await ui.unmount()
  // a remote viewer keeps the link
  const remote = await $.ui.mount({ ...PANE, surface: 'mobile' })
  expect((await remote.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe(HOST_URL)
  await remote.unmount()
})

test('gallery T26b 주소가 없으면 누름이 작업 세션으로 가서 올리게 한다 — 작업 세션이 5단계를 말할 때만 단추가 있다', async ($, on) => {
  const env = await startViewer($, on)
  await hostSends($, galleryHost({ count: 2, url: null }, MIRROR_ACTS_GALLERY - 1))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui, /^갤러리 · 2$/)).toBe('갤러리 · 2')
  expect(await has(ui, 'gallery-open')).toBe(false)

  await hostSends($, galleryHost({ count: 2, url: null }))
  expect(await has(ui, 'gallery-open')).toBe(true)
  await ui.press({ key: 'gallery-open' })
  await settle()
  expect(actsOf(env)).toEqual(['{"do":"galleryOpen"}'])
  await ui.unmount()
})

test('gallery T26c 갤러리를 말하지 않은 작업 세션(옛 버전)이나 모인 것이 없을 때는 보는 세션에 칸이 없다', async ($, on) => {
  await startViewer($, on)
  await hostSends($, galleryHost(undefined))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await drawnText($)).not.toContain('갤러리')
  await hostSends($, galleryHost({ count: 0, url: null }))
  expect(await drawnText($)).not.toContain('갤러리')
  await hostSends($, galleryHost({ count: 'x', url: 3 }))
  expect(await drawnText($)).not.toContain('갤러리')
  await ui.unmount()
})

test('gallery T26d 작업 세션은 개수 · 주소 · 갤러리 줄만 보내고, 보는 세션의 누름으로 올린다 — 자기 컴퓨터에서 앱을 열지 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit)
  writesBy(on)
  aftersBy(on)
  const tool = artifactBy(on, true)
  kit.extra['scv/words/WORDS.tsv'] = WORDS_TSV
  await start($)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  await $.session.receive(hello())
  const sent = lastSent(kit)
  expect(sent.acts).toBe(MIRROR_ACTS)
  // the count, the current page's address and a row for each gallery (name · state · address) — nothing of any one thing
  const row = { name: NAME_1, kind: 'now', state: '지금 쌓이는 곳' }
  expect(sent.gallery).toEqual({ count: 1, url: null, rows: [{ ...row, url: null }] })
  expect(Object.keys(sent.gallery).sort()).toEqual(['count', 'rows', 'url'])
  expect(JSON.stringify(sent.gallery)).not.toContain('a_chart')

  const got = await actFrom($, { do: 'galleryOpen' })
  expect(got.consumed).toBe('scv mirror act')
  await settle()
  expect(tool.publishes()).toHaveLength(1)
  expect(tool.opens()).toEqual([])
  expect(lastSent(kit).gallery).toEqual({ count: 1, url: GAL_URL, rows: [{ ...row, url: GAL_URL }] })
})

test('gallery T26e 보내는 모양 · 받는 모양 — 순수 부분', () => {
  expect(MIRROR_ACTS).toBeGreaterThanOrEqual(MIRROR_ACTS_GALLERY)
  expect(MIRROR_ACTS_GALLERY).toBe(5)
  expect(parseAct('{"do":"galleryOpen","path":"/x"}')).toEqual({ do: 'galleryOpen' })
  expect(actLabel({ do: 'galleryOpen' })).toBe('갤러리 페이지 올리기')
  const item = galPicture('a_chart')
  // what is sent of a shelf: the count of everything, the current page's https address, and a row for each gallery
  const wireOf = (now: Gallery) => galleryWire({ now, closed: [] })
  const rowOf = (url: string | null, name = 'SCV 갤러리') => ({ name, kind: 'now', state: '지금 쌓이는 곳', url })
  expect(wireOf({ items: [item, galPicture('b_chart')] })).toEqual({ count: 2, url: null, rows: [rowOf(null)] })
  expect(wireOf({ items: [item], url: 'https://claude.ai/artifact/x', name: 'n1' })).toEqual({ count: 1, url: 'https://claude.ai/artifact/x', rows: [rowOf('https://claude.ai/artifact/x', 'n1')] })
  expect(wireOf({ items: [item], url: 'http://claude.ai/artifact/x' })).toEqual({ count: 1, url: null, rows: [rowOf(null)] })
  expect(Object.keys(wireOf({ items: [item], url: 'https://claude.ai/artifact/x' })).sort()).toEqual(['count', 'rows', 'url'])
  expect(galleryWire(NO_SHELF)).toEqual({ count: 0, url: null, rows: [] })
  expect(JSON.stringify(wireOf({ items: [item], name: 'n1' }))).not.toContain('a_chart')

  // what a viewer takes: a wire from before the rows has none; a wrong row is dropped, a wrong address is no address
  expect(takeGalleryWire({ count: 5, url: 'https://claude.ai/artifact/x' })).toEqual({ count: 5, url: 'https://claude.ai/artifact/x', rows: [] })
  expect(takeGalleryWire({ count: 0, url: null })).toEqual({ count: 0, url: null, rows: [] })
  expect(takeGalleryWire({ count: 2, url: 'http://claude.ai/artifact/x' })).toEqual({ count: 2, url: null, rows: [] })
  expect(takeGalleryWire({ count: 2, url: 'javascript:alert(1)' })).toEqual({ count: 2, url: null, rows: [] })
  expect(takeGalleryWire({ count: 2, url: null, rows: [{ name: 'n2', kind: 'full', state: '아무 글', url: 'javascript:alert(1)' }, { name: '', kind: 'now', url: null }, { name: 'n3', kind: 'gone', url: null }, 7] })).toEqual({
    count: 2,
    url: null,
    rows: [{ name: 'n2', kind: 'full', state: '가득 참', url: null }],
  })
  expect(takeGalleryWire({ count: 2, url: null, rows: 'x' })).toEqual({ count: 2, url: null, rows: [] })
  for (const wrong of [null, undefined, 'x', 7, [], { url: null }, { count: -1, url: null }, { count: 1.5, url: null }, { count: '3', url: null }, { count: 3 }, { count: 3, url: 4 }]) expect(takeGalleryWire(wrong)).toBeNull()
})

test('gallery T27 영어 · 일본어를 고르면 앱에서 열지 못한 줄에도 한글이 남지 않는다', () => {
  const en = toLang(PACKS.english ?? null)
  const ja = toLang(PACKS.japanese ?? null)
  expect(en('앱에서 열지 못함 — {0}'.replace('{0}', 'x'))).toBe('Not opened in the app — x')
  expect(ja('앱에서 열지 못함 — x')).toBe('アプリで開けませんでした — x')
  expect(en('갤러리 페이지 올리기')).toBe('Publish the gallery page')
  expect(ja('갤러리 페이지 올리기')).toBe('ギャラリーページを公開')
})

test('gallery T14 /scv-panel 은 없고 /scv-gallery 가 있다 — /scv-dashboard 는 그대로 창을 연다', async ($, on) => {
  const kit = engine(on, {})
  await start($)
  // nothing answers the command that is gone; the gallery's answers with its line
  const gone = await $.command.run({ command: 'scv-panel', args: '' } as never).then(
    () => 'ran',
    () => 'none',
  )
  expect(gone).toBe('none')
  expect(JSON.stringify(await $.command.run({ command: 'scv-gallery', args: '' } as never))).toContain('아직 모인 자료가 없습니다')
  await $.command.run({ command: 'scv-dashboard', args: '' } as never)
  expect(kit.opened).toEqual(['scv-dashboard', 'scv-dashboard'])
})

test('gallery T17 영어 · 일본어를 고르면 갤러리 칸과 명령의 답에 한글이 남지 않는다', async ($, on) => {
  const kit = nowEngine(on)
  withProject(kit, { settings: EN })
  writesBy(on)
  aftersBy(on)
  submittedBy(on)
  artifactBy(on, true)
  await start($)
  kit.outputs['/work/out/a.mp4'] = { text: 'x', size: 1000, mtimeMs: 1 }
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  await $.tool.call({ tool: SEND_TOOL, files: ['out/a.mp4'] } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await drawnText($)
  for (const text of ['Gallery · 2', 'View large']) expect(drawn).toContain(`"${text}"`)
  expect(koreanLeft(drawn).filter(one => /갤러리|크게 보기|그림|영상|소리/.test(one))).toEqual([])
  await ui.unmount()
  const ran = await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  expect(JSON.stringify(ran)).toContain(`Gallery page is up (2 items) — ${GAL_URL}`)
  // the day words and the lines of both languages
  const en = toLang(PACKS.english ?? null)
  const ja = toLang(PACKS.japanese ?? null)
  expect(['어제', '12월 1일', '2025년 12월 1일', '소리'].map(en)).toEqual(['yesterday', '12/1', '2025-12-1', 'Audio'])
  expect(['갤러리 · 14', '어제', '12월 1일', '크게 보기', '그림', '영상', '소리'].map(ja)).toEqual(['ギャラリー · 14', '昨日', '12月1日', '大きく表示', '画像', '動画', '音声'])
  expect(en('아직 모인 자료가 없습니다 — Claude 가 그림을 그리거나 영상 · 소리 · 그림 파일을 보내면 여기에 모입니다.')).toContain('Nothing gathered yet')
})

test('gallery T19 처음에는 턴이 끝날 때, 링크가 생긴 뒤에는 새 자료가 쌓이면 창이 스스로 올린다 — Claude 에게 묻지 않고, 새 자료가 없으면 조용하다', async ($, on) => {
  const kit = engine(on, {})
  turnEngine(on)
  const submitted = submittedBy(on)
  const writes = writesBy(on)
  const afters = aftersBy(on)
  const tool = artifactBy(on)
  await start($)
  // no link yet: nothing goes up while the turn runs — when it ends the page goes up by itself, with no press
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  await settle()
  expect(tool.calls).toEqual([])
  expect(Object.keys(writes)).toEqual([])
  expect(afters).toEqual([])
  await endTurn($)
  await settle()
  expect(tool.publishes()).toHaveLength(1)
  expect(galleryIn(kit).url).toBe(GAL_URL)
  expect(galleryStale(galleryIn(kit))).toBe(false)

  // another picture is drawn: a moment later the page goes up again by itself, to the same page — the turn still runs
  await $.turn.start({ text: 'more', turnId: 't1' })
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('b_chart') } as never)
  await settle()
  expect(afters).toEqual([GALLERY_SETTLE_MS])
  expect(tool.publishes()).toHaveLength(2)
  expect(tool.publishes()[1]?.slug).toBe('slug-1')
  expect(Object.keys(tool.pages)).toEqual(['slug-1'])
  expect(writes['/work/scv/.gallery/index.html']).toContain('자료 2개')
  expect(galleryStale(galleryIn(kit))).toBe(false)

  // the turn ends, then a turn with nothing new: nothing more goes up
  await endTurn($)
  await $.turn.start({ text: 'talk', turnId: 't1' })
  await endTurn($)
  await settle()
  expect(tool.publishes()).toHaveLength(2)

  // a publish that failed is tried once more when the turn ends — the net
  tool.state.fail = 'offline'
  await $.turn.start({ text: 'again', turnId: 't1' })
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('c_chart') } as never)
  await settle()
  expect(tool.publishes()).toHaveLength(3)
  expect(galleryStale(galleryIn(kit))).toBe(true)
  tool.state.fail = null
  await endTurn($)
  await settle()
  expect(tool.publishes()).toHaveLength(4)
  expect(galleryStale(galleryIn(kit))).toBe(false)
  expect(writes['/work/scv/.gallery/index.html']).toContain('자료 3개')
  // not one prompt went to Claude
  expect(submitted).toEqual([])
})

test('gallery T20 새 자료가 있는지는 올린 때의 가장 새 자료와 견준다 — 링크가 없으면 언제나 아님', () => {
  const one = galleryOf(galPicture('a', 10))
  const linked = galleryWithUrl(one, 'https://claude.ai/artifact/x')
  expect(galleryStale(one)).toBe(false)
  expect(galleryStale(NO_GALLERY)).toBe(false)
  // a link from before this version carries no mark: what is gathered goes up once
  expect(galleryStale(linked)).toBe(true)
  const marked = galleryMarked(linked)
  expect(typeof marked.up).toBe('string')
  expect(galleryStale(marked)).toBe(false)
  // another item — one made at the very same moment too — or the same picture drawn again later makes it stale;
  // the mark and the link survive both
  const grown = keepGallery(marked, [galPicture('b', 10)])
  expect(grown.url).toBe('https://claude.ai/artifact/x')
  expect(grown.up).toBe(marked.up)
  expect(galleryStale(grown)).toBe(true)
  expect(galleryStale(keepGallery(marked, [galPicture('a', 30)]))).toBe(true)
  // the store's value keeps the mark; a wrong one is dropped
  expect(parseGallery(JSON.parse(JSON.stringify(marked))).up).toBe(marked.up)
  expect(parseGallery({ ...marked, up: 3 }).up).toBeUndefined()
})

test('gallery T18 자리 — 계획이 있으면 단계 흐름과 낱말 사전 사이', async ($, on) => {
  const at = (drawn: string, part: string) => {
    expect(drawn).toContain(part)

    return drawn.indexOf(part)
  }
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE, tests: ['T1 하나'] }) })
  withProject(kit)
  kit.extra['scv/words/WORDS.tsv'] = WORDS_TSV
  on('tool.call', () => ({ result: {} }) as never)
  await start($)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  const drawn = await drawnText($)
  // above it: the top cards and the plan with its steps; under it: the dictionary and the rest
  for (const above of ['결정마다 물어보기', '저장해 둔 일(기어) 3', '단계 흐름', '단계를 누르면 자세히']) expect(at(drawn, above)).toBeLessThan(at(drawn, '갤러리 · 1'))
  for (const under of ['낱말 사전 3', '"key":"more-toggle"']) expect(at(drawn, '갤러리 · 1')).toBeLessThan(at(drawn, under))
  expect(drawn.split('갤러리 · 1')).toHaveLength(2)
})

test('gallery T18b 자리 — 계획이 없으면 안내 두 줄과 낱말 사전 사이', async ($, on) => {
  const at = (drawn: string, part: string) => {
    expect(drawn).toContain(part)

    return drawn.indexOf(part)
  }
  wordsKit(on)
  on('tool.call', () => ({ result: {} }) as never)
  await start($)
  await $.tool.call({ tool: VISUAL_TOOL, ...widget('a_chart') } as never)
  const none = await drawnText($)
  expect(at(none, '저장해 둔 일(기어) 3')).toBeLessThan(at(none, '갤러리 · 1'))
  expect(at(none, '확인한 곳: /work/scv/promote')).toBeLessThan(at(none, '갤러리 · 1'))
  expect(at(none, '갤러리 · 1')).toBeLessThan(at(none, '▸ 낱말 사전 3'))
  expect(none.split('갤러리 · 1')).toHaveLength(2)
})

// ── variants cards (시안 N개 만들어 고르기) ─────────────────────────────────────

import { parseVariants, variantsProgress, variantsView, askSwitchView } from './model'

const VARIANTS_SH = '#!/usr/bin/env bash\n'
// what the pane's two cards say, as drawn: the two lines and the buttons of each card
const variantsKit = (on: Parameters<typeof engine>[0], settings: string, opts: { isOld?: boolean } = {}) => {
  const kit = engine(on, {})
  withProject(kit, { settings })
  if (!opts.isOld) kit.extra['scripts/variants.sh'] = VARIANTS_SH
  return kit
}
const labelsOf = async (ui: Parameters<typeof labelOf>[0], keys: string[]) => Promise.all(keys.map(key => labelOf(ui, key)))

test('variants T11a 순수함수 — 설정 글을 읽고 칸의 글과 버튼을 낸다', () => {
  expect(parseVariants(null)).toEqual({ isOn: false, count: 3 })
  expect(parseVariants('{}')).toEqual({ isOn: false, count: 3 })
  expect(parseVariants('{"SCV_VARIANTS":"on"}')).toEqual({ isOn: true, count: 3 })
  expect(parseVariants('{"SCV_VARIANTS":" ON ","SCV_VARIANT_COUNT":"5"}')).toEqual({ isOn: true, count: 5 })
  expect(parseVariants('{"SCV_VARIANTS":"off","SCV_VARIANT_COUNT":5}')).toEqual({ isOn: false, count: 5 })
  expect(parseVariants('{"SCV_VARIANTS":"yes"}').isOn).toBe(false)
  expect(parseVariants('{"SCV_VARIANT_COUNT":"99"}').count).toBe(10)
  expect(parseVariants('{"SCV_VARIANT_COUNT":"1"}').count).toBe(3)
  expect(parseVariants('{"SCV_VARIANT_COUNT":"셋"}').count).toBe(3)
  expect(parseVariants('{"SCV_VARIANT_COUNT":"4.5"}').count).toBe(3)
  expect(parseVariants('not json')).toEqual({ isOn: false, count: 3 })
  expect(askSwitchView('ends')).toEqual({ line: '결정마다 물어보기  끔', label: '켜기', next: 'all' })
  expect(askSwitchView('all')).toEqual({ line: '결정마다 물어보기  켬', label: '끄기', next: 'ends' })
  const off = variantsView({ isOn: false, count: 3 }, true)
  expect(off.line).toBe('시안 3개 만들어 고르기  끔')
  expect(off.buttons.map(one => [one.label, one.args])).toEqual([['켜기', ['on']]])
  const on = variantsView({ isOn: true, count: 3 }, true)
  expect(on.line).toBe('시안 3개 만들어 고르기  켬 · 토큰 약 3배')
  expect(on.buttons.map(one => [one.label, one.args, one.isDisabled])).toEqual([['−', ['count', '2'], false], ['+', ['count', '4'], false], ['끄기', ['off'], false]])
  expect(variantsView({ isOn: true, count: 2 }, true).buttons[0]?.isDisabled).toBe(true)
  expect(variantsView({ isOn: true, count: 10 }, true).buttons[1]?.isDisabled).toBe(true)
  expect(variantsView({ isOn: true, count: 10 }, true).buttons[0]?.isDisabled).toBe(false)
  expect(variantsView({ isOn: true, count: 4 }, false).buttons).toEqual([])
})

test('variants T11b 순수함수 — 거른 결과 줄에서 시안 수 · 통과 · 확인 실패를 센다', () => {
  const row = (name: string, rc: number) => `${name}\x1f접근\x1f${rc}\x1f까닭\x1f증거`
  expect(variantsProgress(null)).toBeNull()
  expect(variantsProgress('')).toBeNull()
  expect(variantsProgress('\n\n')).toBeNull()
  expect(variantsProgress([row('v1', 0), row('v2', 0), row('v3', 1)].join('\n'))?.line).toBe('시안 3개 · 통과 2 · 확인 실패 1')
  expect(variantsProgress(`${row('v1', 0)}\n${row('v2', 124)}\n`)).toEqual({ total: 2, passed: 1, failed: 1, line: '시안 2개 · 통과 1 · 확인 실패 1' })
  expect(variantsProgress(`v1\x1fa\x1f0`)?.passed).toBe(1)
})

const T11_CASES: [string, string, string, string[], string[]][] = [
    ['{"SCV_ASK_MODE":"ends"}', '결정마다 물어보기  끔', '시안 3개 만들어 고르기  끔', ['켜기', '켜기'], ['ask-mode-switch', 'variants-switch']],
    ['{"SCV_ASK_MODE":"all","SCV_VARIANTS":"on"}', '결정마다 물어보기  켬', '시안 3개 만들어 고르기  켬 · 토큰 약 3배', ['끄기', '−', '+', '끄기'], ['ask-mode-switch', 'variants-down', 'variants-up', 'variants-switch']],
    ['{"SCV_ASK_MODE":"ends","SCV_VARIANTS":"on","SCV_VARIANT_COUNT":"5"}', '결정마다 물어보기  끔', '시안 5개 만들어 고르기  켬 · 토큰 약 5배', ['켜기', '−', '+', '끄기'], ['ask-mode-switch', 'variants-down', 'variants-up', 'variants-switch']],
    ['{"SCV_VARIANTS":"off","SCV_VARIANT_COUNT":"3"}', '결정마다 물어보기  켬', '시안 3개 만들어 고르기  끔', ['끄기', '켜기'], ['ask-mode-switch', 'variants-switch']],
  ]

T11_CASES.forEach(([settings, ask, variants, labels, keys], n) => {
  test(`variants T11 창의 두 칸이 스위치 문장으로 나온다 (${n + 1}/4) — 글 · 버튼 · 한 줄 · 설명 줄 0 · "판" 없음`, async ($, on) => {
    const kit = variantsKit(on, settings)
    await start($)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const drawn = await drawnText($)

    expect(await text(ui, /^결정마다 물어보기 /)).toBe(ask)
    expect(await text(ui, /^시안 [0-9]+개 만들어 고르기 /)).toBe(variants)
    expect(await labelsOf(ui, keys)).toEqual(labels)
    // each card is one line: the sentence is one text, and no dim description line follows it
    expect(drawn.split(ask)).toHaveLength(2)
    expect(drawn.split(variants)).toHaveLength(2)
    expect(drawn).not.toMatch(/"dimColor":true[^}]*"children":\["[^"]*(켜 |켜면|끄면|처음 · 끝|결정이 나올 때마다|나란히)/)
    expect(drawn.indexOf(ask)).toBeLessThan(drawn.indexOf(variants))
    // one group: no card border between the two lines
    expect(drawn.slice(drawn.indexOf(ask), drawn.indexOf(variants))).not.toContain('borderStyle')
    expect(drawn.indexOf(variants)).toBeLessThan(drawn.indexOf('저장해 둔 일(기어) 3'))
    // the word 판 alone is not in the pane's text
    expect(drawn).not.toMatch(/(^|[^가-힣])판([^가-힣]|$)/)
    expect(kit.runs.filter(one => one.argv[1]?.endsWith('/variants.sh'))).toHaveLength(0)
    await ui.unmount()
  })
})

test('variants T11c 묻기 방식 버튼을 눌렀을 때 하는 일은 전과 같다 — ends ↔ all', async ($, on) => {
  const kit = variantsKit(on, '{"SCV_ASK_MODE":"ends"}')
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'ask-mode-switch' })
  const ran = kit.runs.filter(one => one.argv[1]?.endsWith('/ask-mode.sh'))

  expect(ran.map(one => one.argv)).toEqual([['bash', `${CORE_DIR}/scripts/ask-mode.sh`, 'all']])
  // what the press said sits inside the switches' own card: after the two lines, with no card border between, and
  // before the gears card — a switch never speaks in the gears card (seen in the real pane, 0.17.0)
  const drawn = await drawnText($)
  const said = '결정마다 물어보기를 켬 — 다음 메시지부터'
  const lineAt = drawn.indexOf('시안 3개 만들어 고르기')
  expect(drawn.split(said)).toHaveLength(2)
  expect(drawn.indexOf(said)).toBeGreaterThan(lineAt)
  expect(drawn.slice(lineAt, drawn.indexOf(said))).not.toContain('borderStyle')
  expect(drawn.indexOf(said)).toBeLessThan(drawn.indexOf('저장해 둔 일(기어)'))
  expect(drawn).not.toContain('묻기 방식을 바꿈')
  await ui.unmount()
})

test('variants T12 창에서 누르면 설정이 바뀐다 — 켜기 · + · + · − · 끄기가 on · count 4 · 5 · 4 · off, 줄은 다시 읽은 값', async ($, on) => {
  const kit = variantsKit(on, '{"SCV_ASK_MODE":"ends"}')
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const calls = () => kit.runs.filter(one => one.argv[1]?.endsWith('/variants.sh')).map(one => one.argv.slice(2).join(' '))
  const press = async (key: string, expectLine: RegExp) => {
    const before = calls().length
    await ui.press({ key })
    const added = kit.runs.filter(one => one.argv[1]?.endsWith('/variants.sh')).slice(before)
    expect(added).toHaveLength(1)
    expect(added[0]?.cwd).toBe('/work')
    expect(await text(ui, expectLine)).toBeDefined()
  }

  await press('variants-switch', /^시안 3개 만들어 고르기 {2}켬 · 토큰 약 3배$/)
  await press('variants-up', /^시안 4개 만들어 고르기 {2}켬 · 토큰 약 4배$/)
  await press('variants-up', /^시안 5개 만들어 고르기 {2}켬 · 토큰 약 5배$/)
  await press('variants-down', /^시안 4개 만들어 고르기 {2}켬 · 토큰 약 4배$/)
  await press('variants-switch', /^시안 4개 만들어 고르기 {2}끔$/)
  expect(calls()).toEqual(['on', 'count 4', 'count 5', 'count 4', 'off'])
  expect(kit.runs.filter(one => one.argv[1]?.endsWith('/variants.sh')).every(one => one.argv[0] === 'bash' && one.argv[1] === `${CORE_DIR}/scripts/variants.sh`)).toBe(true)
  await ui.unmount()
})

for (const [count, key] of [['2', 'variants-down'], ['10', 'variants-up']] as const) {
  test(`variants T12b 개수는 2 아래 · 10 위로 가지 않는다 — ${count} 에서 ${key} 를 눌러도 스크립트를 부르지 않는다`, async ($, on) => {
    const kit = variantsKit(on, `{"SCV_VARIANTS":"on","SCV_VARIANT_COUNT":"${count}"}`)
    await start($)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key })

    expect(kit.runs.filter(one => one.argv[1]?.endsWith('/variants.sh'))).toHaveLength(0)
    await ui.unmount()
  })
}

test('variants T12c 옛 본체(variants.sh 없음)는 값만 보이고 버튼이 없고 스크립트를 한 번도 부르지 않는다', async ($, on) => {
  const kit = variantsKit(on, '{"SCV_VARIANTS":"on","SCV_VARIANT_COUNT":"4"}', { isOld: true })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^시안 4개 만들어 고르기 /)).toBe('시안 4개 만들어 고르기  켬 · 토큰 약 4배')
  expect(await labelsOf(ui, ['variants-switch', 'variants-down', 'variants-up'])).toEqual([undefined, undefined, undefined])
  expect(await labelOf(ui, 'ask-mode-switch')).toBe('끄기')
  expect(kit.runs.filter(one => one.argv[1]?.endsWith('/variants.sh'))).toHaveLength(0)
  await ui.unmount()
})

test('variants T12d 스크립트가 실패하면 칸 아래에 한 줄로 알린다', async ($, on) => {
  const kit = variantsKit(on, '{}')
  kit.procEnd.exitCode = 1
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'variants-switch' })

  expect(await text(ui, /^설정을 바꾸지 못함/)).toBe('설정을 바꾸지 못함')
  expect(await text(ui, /^시안 3개 만들어 고르기 {2}끔$/)).toBeDefined()
  await ui.unmount()
})

const FAN_ROW = (name: string, rc: number) => `${name}\x1f접근\x1f${rc}\x1f까닭\x1f`

test('variants T13 일하는 동안의 줄 — 거른 결과가 있으면 한 줄과 버튼, 누르면 화면 파일이 열린다', async ($, on) => {
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE, tests: ['T1 하나'] }) })
  withProject(kit)
  kit.extra['scripts/variants.sh'] = VARIANTS_SH
  kit.extra['promote/a/fan-out/fan-out.rows'] = [FAN_ROW('v1', 0), FAN_ROW('v2', 0), FAN_ROW('v3', 1)].join('\n')
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await drawnText($)

  expect(await text(ui, /^시안 3개 · 통과/)).toBe('시안 3개 · 통과 2 · 확인 실패 1')
  expect(drawn.split('시안 3개 · 통과 2 · 확인 실패 1')).toHaveLength(2)
  expect(drawn.indexOf('단계 흐름')).toBeLessThan(drawn.indexOf('시안 3개 · 통과 2'))
  expect(await labelOf(ui, 'variants-board')).toBe('고르는 화면 열기')
  await ui.press({ key: 'variants-board' })
  const opened = kit.processes.filter(argv => argv[0] === 'xdg-open' || argv[0] === 'open')
  expect(opened.map(argv => argv[1])).toContain('/work/scv/promote/a/fan-out/board.html')
  await ui.unmount()
})

test('variants T13b 거른 결과가 없으면 줄도 버튼도 없다', async ($, on) => {
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE, tests: ['T1 하나'] }) })
  withProject(kit)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^시안 [0-9]+개 · 통과/)).toBeUndefined()
  expect(await labelOf(ui, 'variants-board')).toBeUndefined()
  await ui.unmount()
})

// ── after pane 0.19.0: the gear card made clean — the confirmation switch · no info lines · the switch row under the title ─────────
import { cutLine, gearOutLines, gearSetConfirmArgv, gearSwitchOf } from './model'

const SWITCH_DOES = '지금 작업 폴더를 서버에 올리고 주소가 열리는지 확인한 뒤 결과를 알려 주는 일'
const SWITCH_INDEX = [
  `deploy-site\tgear\toutward\ttext\ttext\t${SWITCH_DOES}\t배포\t\t`,
  `deploy-quiet\tgear\toutward\ttext\ttext\t${SWITCH_DOES}\t조용히 배포\t\tconfirm=none`,
  `tidy-up\tgear\teffect\ttext\ttext\t${SWITCH_DOES}\t정리\t`,
  FLOW_INDEX,
].join('\n')
const QUIET_INDEX = SWITCH_INDEX.replace('deploy-site\tgear\toutward\ttext\ttext\t' + SWITCH_DOES + '\t배포\t\t', 'deploy-site\tgear\toutward\ttext\ttext\t' + SWITCH_DOES + '\t배포\t\tconfirm=none')
const SWITCH_ASKS = 'GEAR_CONFIRM_SET: deploy-site ask\n'
const SWITCH_QUIET = 'GEAR_CONFIRM_SET: deploy-site none\n'
// the kit's gear card as it draws, with a project of outward gears
const switchKit = (on: On, opts: { isNewCore?: boolean; settings?: string; gearSh?: string } = {}) => {
  const kit = flowKit(on, { index: SWITCH_INDEX, ...(opts.settings ? { settings: opts.settings } : {}) })
  for (const name of ['deploy-site', 'deploy-quiet', 'tidy-up']) kit.extra[`scv/gears/${name}/GEAR.md`] = 'flow: build | swap | check-url\n\n# gear\n'
  if (opts.gearSh) kit.extra[`${CORE_DIR}/scripts/gear.sh`] = opts.gearSh

  return kit
}
const NO_SWITCH_SH = NEW_GEAR_SH.split('\n').filter(line => !line.includes('set-confirm')).join('\n')
const indexOf = (drawn: string, piece: string) => drawn.indexOf(piece)

test('gear-switch T4 펼친 기어에는 정보 줄이 없고 설명 줄과 단계 그림은 있다', async ($, on) => {
  const kit = switchKit(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gears-all' })
  for (const name of ['deploy-site', 'tidy-up', 'sample-deploy']) {
    await ui.press({ key: `gear-open-${name}` })
    const opened = await drawnText($)
    for (const gone of ['이름 ', '받는 값', '정할 값', '이럴 때', '밖으로 나감 —', '이 컴퓨터에 영향', '밖으로 영향 없음']) expect(opened).not.toContain(gone)
    await ui.press({ key: `gear-open-${name}` })
  }
  await ui.press({ key: 'gear-open-deploy-site' })
  const drawn = await drawnText($)
  expect(drawn.split(SWITCH_DOES).length - 1).toBe(1)
  expect((await drawnFlow($)).cells.length).toBe(3)
  expect(kit.gearCalls).toHaveLength(0)
  await ui.unmount()
})

test('gear-switch T5 스위치 줄 — 이름 줄 다음 · 설명 줄 앞, 글과 단추, 오른쪽에 지우기. 접힌 줄의 꼬리표는 묻지 않음', async ($, on) => {
  expect(gearSetConfirmArgv(CORE_DIR, 'deploy-site', 'none')).toEqual(['bash', GEAR_SH, 'set-confirm', 'deploy-site', 'none'])
  expect(gearSetConfirmArgv(CORE_DIR, 'deploy-site', 'ask')).toEqual(['bash', GEAR_SH, 'set-confirm', 'deploy-site', 'ask'])
  expect(gearSetConfirmArgv(CORE_DIR, '../x', 'none')).toBeNull()
  expect(gearSetConfirmArgv(CORE_DIR, 'a b', 'ask')).toBeNull()
  expect(gearActsOf(NEW_GEAR_SH)).toEqual(['drop', 'remove', 'set-confirm'])
  expect(gearActsOf(NO_SWITCH_SH)).toEqual(['drop', 'remove'])
  const kit = switchKit(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const folded = await drawnText($)
  expect(folded.split(' · 묻지 않음').length - 1).toBe(1)
  expect(folded).not.toContain('확인 없이')
  expect(await has(ui, 'gear-switch-btn-deploy-site')).toBe(false)

  await ui.press({ key: 'gear-open-deploy-site' })
  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBe('밖으로 나갈 때 물어보기  켬')
  expect(await labelOf(ui, 'gear-switch-btn-deploy-site')).toBe('끄기')
  expect(await labelOf(ui, 'gear-remove-deploy-site')).toBe('지우기')
  expect(await labelOf(ui, 'gear-run-deploy-site')).toBe('실행')
  const drawn = await drawnText($)
  const at = (piece: string) => indexOf(drawn, piece)
  // the title line (with its 실행) → the switch row → the description → the flow picture
  expect(at('"gear-open-deploy-site"')).toBeLessThan(at('"gear-run-deploy-site"'))
  expect(at('"gear-run-deploy-site"')).toBeLessThan(at('밖으로 나갈 때 물어보기  켬'))
  expect(at('밖으로 나갈 때 물어보기  켬')).toBeLessThan(at('"gear-switch-btn-deploy-site"'))
  expect(at('"gear-switch-btn-deploy-site"')).toBeLessThan(at('"gear-remove-deploy-site"'))
  expect(at('"gear-remove-deploy-site"')).toBeLessThan(at(`"${SWITCH_DOES}"`, ))
  expect(at(`"${SWITCH_DOES}"`)).toBeLessThan(at('"gear-flow-deploy-site-0"'))
  await ui.press({ key: 'gear-open-deploy-site' })
  await ui.press({ key: 'gear-open-deploy-quiet' })
  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBe('밖으로 나갈 때 물어보기  끔')
  expect(await labelOf(ui, 'gear-switch-btn-deploy-quiet')).toBe('켜기')
  expect(await labelOf(ui, 'gear-remove-deploy-quiet')).toBe('지우기')
  expect(kit.gearCalls).toHaveLength(0)
  await ui.unmount()
})

test('gear-switch T6 끄기를 누르면 본체 명령이 한 번 돌고 줄이 바뀐다 — 켜기를 누르면 처음으로. 한 번 더 묻지 않는다', async ($, on) => {
  const kit = switchKit(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-deploy-site' })
  // SCV puts the line into the gear's text and writes the index again
  kit.proc.stdout = SWITCH_QUIET
  kit.extra['scv/gears/INDEX.tsv'] = QUIET_INDEX
  await ui.press({ key: 'gear-switch-btn-deploy-site' })
  await settle()
  expect(kit.gearCalls).toEqual(['run set-confirm deploy-site none'])
  expect(kit.runs.find(one => one.argv[2] === 'set-confirm')?.cwd).toBe('/work')
  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBe('밖으로 나갈 때 물어보기  끔')
  expect(await labelOf(ui, 'gear-switch-btn-deploy-site')).toBe('켜기')
  expect(await labelOf(ui, 'gear-open-deploy-site')).toBe(`▾ ${cutLine(SWITCH_DOES, 34)}`)
  expect((await drawnText($)).split(' · 묻지 않음').length - 1).toBe(2)
  expect(await drawnText($)).not.toContain('물어보기를')

  kit.proc.stdout = SWITCH_ASKS
  kit.extra['scv/gears/INDEX.tsv'] = SWITCH_INDEX
  await ui.press({ key: 'gear-switch-btn-deploy-site' })
  await settle()
  expect(kit.gearCalls).toEqual(['run set-confirm deploy-site none', 'run set-confirm deploy-site ask'])
  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBe('밖으로 나갈 때 물어보기  켬')
  expect(await labelOf(ui, 'gear-switch-btn-deploy-site')).toBe('끄기')
  expect((await drawnText($)).split(' · 묻지 않음').length - 1).toBe(1)
  await ui.unmount()
})

test('gear-switch T7 스위치가 없거나 글만 있는 경우 — 밖으로 나가지 않는 기어 · 명령이 없는 본체 · 돌고 있는 기어 · 보는 세션', async ($, on) => {
  const base = { isOutward: true, isConfirmOff: false, hasCommand: true, isBusy: false }
  expect(gearSwitchOf(base)).toEqual({ kind: 'button', line: '밖으로 나갈 때 물어보기  켬', label: '끄기', to: 'none' })
  expect(gearSwitchOf({ ...base, isConfirmOff: true })).toEqual({ kind: 'button', line: '밖으로 나갈 때 물어보기  끔', label: '켜기', to: 'ask' })
  expect(gearSwitchOf({ ...base, isOutward: false })).toEqual({ kind: 'none' })
  expect(gearSwitchOf({ ...base, hasCommand: false })).toEqual({ kind: 'text', line: '밖으로 나갈 때 물어보기  켬' })
  expect(gearSwitchOf({ ...base, hasCommand: false, isConfirmOff: true })).toEqual({ kind: 'text', line: '밖으로 나갈 때 물어보기  끔' })
  expect(gearSwitchOf({ ...base, isBusy: true })).toEqual({ kind: 'none' })

  // (가) a gear that does not reach outside: no switch, its row has 지우기 alone
  const kit = switchKit(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gears-all' })
  await ui.press({ key: 'gear-open-tidy-up' })
  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBeUndefined()
  expect(await has(ui, 'gear-switch-btn-tidy-up')).toBe(false)
  expect(await labelOf(ui, 'gear-remove-tidy-up')).toBe('지우기')
  await ui.press({ key: 'gear-open-tidy-up' })

  // (다) running: no switch row, no 지우기, the line of the run and nothing to press
  runFolder(kit, 'cccc0003', { name: 'deploy-site\n', steps: 'tooth\tbuild\ntooth\tswap\ntooth\tcheck-url\n', at: '2' })
  await ui.unmount()
  await start($)
  const ui2 = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui2.press({ key: 'gear-open-deploy-site' })
  expect(await text(ui2, /^지금:/)).toBe('지금: 2/3 swap — 서버의 판을 바꾼다')
  expect(await text(ui2, /^밖으로 나갈 때 물어보기/)).toBeUndefined()
  expect(await has(ui2, 'gear-switch-btn-deploy-site')).toBe(false)
  expect(await has(ui2, 'gear-remove-deploy-site')).toBe(false)
  await ui2.unmount()
  expect(kit.gearCalls).toHaveLength(0)
})

test('gear-switch T7b 명령이 없는 본체 — 글은 있고 단추는 없다', async ($, on) => {
  const kit = switchKit(on, { gearSh: NO_SWITCH_SH })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-deploy-site' })
  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBe('밖으로 나갈 때 물어보기  켬')
  expect(await has(ui, 'gear-switch-btn-deploy-site')).toBe(false)
  expect(await labelOf(ui, 'gear-remove-deploy-site')).toBe('지우기')
  await ui.press({ key: 'gear-open-deploy-site' })
  await ui.press({ key: 'gear-open-deploy-quiet' })
  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBe('밖으로 나갈 때 물어보기  끔')
  expect(kit.gearCalls).toHaveLength(0)
  await ui.unmount()
})

test('gear-switch T7c 보는 세션(묻기 바꾸기를 받지 않는 옛 작업 세션) — 글은 보이고 단추도 ACT 도 없다', async ($, on) => {
  const env = await startViewer($, on)
  await hostSends($, FLOW_HOST({ acts: MIRROR_ACTS_SWITCHES - 1 }, { gearsText: SWITCH_INDEX, gearActs: ['drop', 'remove', 'set-confirm'], gearFlows: { 'deploy-site': 'build | swap | check-url', 'deploy-quiet': 'build | swap' } }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-deploy-site' })
  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBe('밖으로 나갈 때 물어보기  켬')
  expect(await has(ui, 'gear-switch-btn-deploy-site')).toBe(false)
  await ui.press({ key: 'gear-open-deploy-site' })
  await ui.press({ key: 'gear-open-deploy-quiet' })
  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBe('밖으로 나갈 때 물어보기  끔')
  expect(await has(ui, 'gear-switch-btn-deploy-quiet')).toBe(false)
  expect(actsOf(env)).toHaveLength(0)
  expect(env.gearCalls).toHaveLength(0)
  await ui.unmount()
})

test('gear-switch T8 본체가 거절하면 까닭 한 줄이 나오고 스위치는 그대로다', async ($, on) => {
  const kit = switchKit(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-deploy-site' })
  kit.procEnd.exitCode = 1
  kit.procEnd.stderr = 'GEAR_ERROR: 돌고 있는 기어다\n'
  await ui.press({ key: 'gear-switch-btn-deploy-site' })
  await settle()
  expect(kit.gearCalls).toEqual(['run set-confirm deploy-site none'])
  expect(await ui.findAll({ type: 'Text', text: /^바꾸지 못함/ })).toHaveLength(1)
  expect(await text(ui, /^바꾸지 못함/)).toBe('바꾸지 못함 — 돌고 있는 기어다')
  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBe('밖으로 나갈 때 물어보기  켬')
  expect(await labelOf(ui, 'gear-switch-btn-deploy-site')).toBe('끄기')
  await ui.unmount()
})

test('gear-switch T9 도는 중의 겹치는 줄 — 표시 줄과 SCV 의 GEAR_NO_CONFIRM 줄은 없고, 오류 마지막 다섯 줄과 돌려준 값은 그대로', async ($, on) => {
  const teeth = gearFlowOf(FLOW_INDEX, DEPLOY_GEAR, 'sample-deploy', parseRunSteps(DEPLOY_STEPS))
  const running = flowStates(teeth, gearRunRows([fileOf('aaaa0001', { name: 'sample-deploy\n', steps: DEPLOY_STEPS, at: '2' }, { atMs: FLOW_NOW - 12_000 })])[0]!, null)
  expect(flowNowLine(running, { elapsedMs: 12_000, ended: null })?.note).toBeNull()
  expect(flowNowLine(running, { elapsedMs: 12_000, ended: null })?.text).toBe('지금: 2/5 verify — 결과물을 검사한다 · 12초')
  const lines = ['실행 중', 'GEAR_NO_CONFIRM: 3/4 swap — 새 서버로 교체', 'https://sample.test/']
  expect(gearOutLines(lines, { hasNow: false, isEndedWithRow: false, isFailed: false })).toEqual(['실행 중', 'https://sample.test/'])
  expect(gearOutLines(lines, { hasNow: true, isEndedWithRow: false, isFailed: false })).toEqual(['https://sample.test/'])
  expect(gearOutLines(lines, { hasNow: true, isEndedWithRow: true, isFailed: false })).toEqual([])
  const failed = ['실행 중', 'GEAR_NO_CONFIRM: 3/4 swap — 새 서버로 교체', 'GEAR_ERROR: 3단계 swap — 종료 코드 1', 'e1', 'e2', 'e3', 'e4', 'e5', 'e6']
  expect(gearOutLines(failed, { hasNow: true, isEndedWithRow: false, isFailed: true })).toEqual(['e2', 'e3', 'e4', 'e5', 'e6'])
  // the judgment step keeps its note
  const judging = flowStates(teeth, gearRunRows([fileOf('aaaa0001', { name: 'sample-deploy\n', steps: DEPLOY_STEPS, at: '3' }, { atMs: FLOW_NOW - 400 })])[0]!, null)
  expect(flowNowLine(judging, { elapsedMs: 400, ended: null })?.note).toBe('Claude 가 앞 단계 결과를 읽는 중')

  // the pane's own run: SCV's line is not drawn, what the run gave back is
  const kit = switchKit(on)
  kit.spawnPlans.push({ pieces: ['GEAR_NO_CONFIRM: 3/3 check-url — 주소 확인\n', 'https://sample.test/\n'], code: 0 })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-run-pre-release' })
  await settle()
  const drawn = await drawnText($)
  expect(drawn).not.toContain('GEAR_NO_CONFIRM')
  expect(drawn).not.toContain('표시:')
  expect(drawn).toContain('돌려준 값:')
  expect(drawn).toContain('│ https://sample.test/')
  await ui.unmount()
})

const switchIn = async ($: Engine, on: On, settings: string, want: readonly string[]) => {
  switchKit(on, { settings })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-deploy-site' })
  const drawn = await drawnText($)
  for (const piece of want) expect(drawn).toContain(JSON.stringify(piece))
  await ui.unmount()
}

test('gear-switch T10 영어로 볼 때 스위치 줄 · 단추 · 꼬리표의 글이 영어로 나온다', async ($, on) => {
  await switchIn($, on, EN, ['Ask before reaching outside  on', 'Turn off', ' · not asked'])
})

test('gear-switch T10b 일본어로 볼 때 스위치 줄 · 단추 · 꼬리표의 글이 일본어로 나온다', async ($, on) => {
  await switchIn($, on, JA, ['外に出る前に聞く  オン', 'オフにする', ' · 聞かない'])
})

// ── after pane 0.19.0: step signals settle — 확인 기다림 · behind work that ended · quiet open steps · follow by name ─────────
import {
  QUIET_OPEN_MS,
  applySignal as applySignalBy,
  behindEndNoticeText,
  countLine as countLineOf,
  endedBehindSteps,
  nextBehindMemory,
  progressMarks,
  quietOpenSteps,
  rematchAll,
  rematchSignals,
  reviewLookLine,
  reviewNoticeText,
  reviewStepsOf,
  signalAnswer as signalAnswerOf,
} from './model'
import type { StepSignal } from '../types'

const SIX = ['a — `fa`', 'b — `fb`', 'c — `fc`', 'd — `fd`', 'e — `fe`', 'f — `ff`']
const sg = (step: number, state: StepSignal['state'], at: number, more: Partial<StepSignal> = {}): StepSignal => ({ plan: 'a', step, state, note: '', at, ...more })
const marksOf = (steps: string[], signals: StepSignal[]) => {
  const parsed = parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps }) })

  return mergeMarks(parsed, rematchSignals(parsed, signals)).steps.map(step => step.mark)
}

test('step-settle T1 확인 기다림 신호 — 메모가 있으면 받고, 없거나 끝난 단계면 거절한다', async ($, on) => {
  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  await signal($, 1, 'done')
  await signal($, 3, 'doing')
  expect((await signal($, 3, 'review', '설정 화면 영상 보냄')).deny).toBeUndefined()
  expect((await signal($, 3, 'review')).deny).toBe('확인 기다림에는 무엇을 볼지(note)가 필요합니다')
  expect((await signal($, 1, 'review', '영상 보냄')).deny).toContain('1단계는 이미 끝났습니다')
  const saved = (store.get('signals:/work') as { step: number; state: string; note: string }[]).find(one => one.step === 3)
  expect(saved).toMatchObject({ state: 'review', note: '설정 화면 영상 보냄' })
  expect(checkSignal({ plan: 'a', step: 3, state: 'review', note: ' ' }, [parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps: FIVE }) })], [])).toEqual({ isOk: false, reason: '확인 기다림에는 무엇을 볼지(note)가 필요합니다' })
})

test('step-settle T2 확인 기다림 단계는 확인 필요로 빠지지 않고, 제 모습과 한 줄 요약에 따로 선다', async ($, on) => {
  const HOUR = 60 * 60_000
  const parsed = parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  const reviewed = [sg(3, 'review', 0, { note: '설정 화면 영상 보냄' }), sg(4, 'doing', 2 * HOUR)]
  const stale = (signals: StepSignal[]) => staleStepsOf({ plan: mergeMarks(parsed, signals), signals, notes: new Map(), now: 4 * HOUR, offsetMinutes: 0, behind: [] }).map(one => one.step)
  expect(stale(reviewed)).toEqual([])
  // the same place with the step only started: the step to confirm, as before
  expect(stale([sg(3, 'doing', 0), sg(4, 'doing', 2 * HOUR)])).toEqual([3])
  const stages = deriveStages(mergeMarks(parsed, reviewed)).stages
  expect(stages.map(stage => stage.state)).toEqual(['waiting', 'waiting', 'review', 'doing', 'waiting'])
  expect(stages[2]?.note).toBe('설정 화면 영상 보냄')
  const line = countLineOf(stages, [])
  expect(line).toBe('완료 0 · 진행 1 · 확인 기다림 1 · 막힘 0 · 대기 3 — 단계를 누르면 자세히')
  expect(line).not.toContain('확인 필요')
  expect(reviewLookLine('설정 화면 영상 보냄')).toBe('볼 것: 설정 화면 영상 보냄')
  expect(reviewLookLine('')).toBe('')

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  await start($)
  await signal($, 1, 'done')
  await signal($, 2, 'done')
  await signal($, 3, 'doing')
  await signal($, 3, 'review', '설정 화면 영상 보냄')
  await signal($, 4, 'doing')
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  expect(await text(ui, /^완료 \d/)).toBe('완료 2 · 진행 1 · 확인 기다림 1 · 막힘 0 · 대기 1 — 단계를 누르면 자세히')
  expect(await text(ui, /^볼 것:/)).toBe('볼 것: 설정 화면 영상 보냄')
  expect(await text(ui, /^확인 기다림/)).toBe('확인 기다림')
  await ui.unmount()
})

test('step-settle T3 확인 기다림의 글 — 일하는 도중에는 묻지 말고 계속, 계획의 끝에서는 끝 질문 한 번에. 5개까지만 이름을 댄다', async ($, on) => {
  const step = (n: number) => ({ step: n, name: `단계 ${n}` })
  const twoAndSix = [
    { slug: 'a', steps: [1, 2].map(step), remaining: 3 },
    { slug: 'b', steps: [1, 2, 3, 4, 5, 6].map(step), remaining: 1 },
  ]
  const mid = reviewNoticeText(twoAndSix)
  expect(mid).toContain('a 1단계 · a 2단계 · b 1단계 · b 2단계 · b 3단계 외 3개')
  expect(mid).toContain('묻지 말고 계속')
  expect(mid).toContain('이 메시지가 그 단계를 말할 때만')
  expect(mid).toContain('done 또는 doing')
  for (const asking of ['물어', '물으', '확인받']) expect(mid).not.toContain(asking)
  const end = reviewNoticeText(twoAndSix.map(one => ({ ...one, remaining: 0 })))
  expect(end).toContain('끝 질문에서 한 번에 확인받고')
  expect(end).toContain('외 3개')
  expect(end).not.toContain('묻지 말고')
  expect(reviewNoticeText([{ slug: 'a', steps: [], remaining: 2 }])).toBeNull()
  expect(reviewNoticeText([])).toBeNull()
  expect(signalAnswerOf({ plan: 'a', step: 3, state: 'review' }, undefined)).toContain('다음 단계로 계속')
  expect(signalAnswerOf({ plan: 'a', step: 3, state: 'doing' }, undefined)).not.toContain('계속')

  // what the message gets, from the plan's stages: a plan with steps left, then one at its end
  const parsed = parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps: ['a', 'b', 'c'] }) })
  const found = (signals: StepSignal[]) => reviewStepsOf(parsed, deriveStages(mergeMarks(parsed, signals)).stages)
  expect(found([sg(1, 'done', 0), sg(2, 'review', 1, { note: '영상' })])).toEqual({ slug: 'a', steps: [{ step: 2, name: 'b' }], remaining: 1 })
  expect(found([sg(1, 'done', 0), sg(2, 'review', 1, { note: '영상' }), sg(3, 'done', 2)]).remaining).toBe(0)

  engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'base', scope: 'shared' as const }] }))
  await start($)
  await signal($, 1, 'done')
  expect((await $.prompt.compose(COMPOSE)).sections.map(section => section.id)).not.toContain('scv-dashboard:steps-in-review')
  await signal($, 2, 'review', '영상 보냄')
  const added = (await $.prompt.compose(COMPOSE)).sections.find(section => section.id === 'scv-dashboard:steps-in-review')
  expect(added?.scope).toBe('session')
  expect(added?.text).toContain('a 2단계')
  expect(added?.text).toContain('묻지 말고 계속')
})

test('step-settle T4 뒤 일이 끝난 단계 — 끝났는데 아직 진행 중일 때만 한 줄이 실린다', () => {
  const at4 = { plan: 'a', step: 4 }
  const doing = [sg(4, 'doing', 0, { background: true })]
  expect(endedBehindSteps([at4], [], doing)).toEqual([at4])
  expect(endedBehindSteps([at4], [at4], doing)).toEqual([])
  for (const state of ['done', 'blocked', 'review'] as const) expect(endedBehindSteps([at4], [], [...doing, sg(4, state, 1, { note: '메모' })])).toEqual([])
  expect(endedBehindSteps([at4, at4], [], doing)).toEqual([at4])
  // the memory keeps an ended step until it is reported, and takes up the steps owning work now
  expect(nextBehindMemory([at4], [], doing)).toEqual([at4])
  expect(nextBehindMemory([at4], [{ plan: 'a', step: 5 }], [...doing, sg(5, 'doing', 0, { background: true })])).toEqual([{ plan: 'a', step: 5 }, at4])
  expect(nextBehindMemory([at4], [], [...doing, sg(4, 'done', 1)])).toEqual([])
  const text = behindEndNoticeText([at4])
  expect(text).toContain('a 4단계')
  expect(text).toContain('뒤 일이 끝났으면 결과를 읽고')
  expect(text).toContain('done · blocked · review')
  expect(behindEndNoticeText([])).toBeNull()
})

test('step-settle T5 신호의 답에 소식 없는 열린 단계가 실린다 — 30분 넘은 이 세션의 것만, 신호는 언제나 받는다', async ($, on) => {
  const MIN = 60_000
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: SIX }) })
  await start($)
  kit.clock.at = 1_000_000
  await signal($, 2, 'doing')
  // another session's step and a step behind the conversation stay out of the answer
  const stored = kit.store.get('signals:/work') as StepSignal[]
  kit.store.set('signals:/work', [...stored, sg(3, 'doing', 1_000_000 - 90 * MIN, { by: 'other-session' }), sg(6, 'doing', 1_000_000 - 60 * MIN, { by: 'local-id', background: true })])
  await start($)
  kit.clock.at = 1_000_000 + 31 * MIN
  const late = await signal($, 5, 'doing')
  expect(late.deny).toBeUndefined()
  expect(String(late.result)).toContain('소식 없는 열린 단계: 2단계가 31분 전 시작 뒤 소식 없음')
  expect(String(late.result)).toContain('끝났으면 done · 사람을 기다리면 review · 못 가면 blocked · 같이 하는 중이면 그대로')
  expect(String(late.result)).not.toContain('3단계가')
  expect(String(late.result)).not.toContain('6단계가')
  kit.clock.at = 1_000_000 + 29 * MIN
  kit.store.set('signals:/work', (kit.store.get('signals:/work') as StepSignal[]).filter(one => one.step !== 5))
  await start($)
  const early = await signal($, 5, 'doing')
  expect(String(early.result)).not.toContain('소식 없는')
  expect(quietOpenSteps([sg(2, 'doing', 0, { by: 's' })], 's', QUIET_OPEN_MS)).toEqual([{ plan: 'a', step: 2, ageMs: QUIET_OPEN_MS }])
  expect(quietOpenSteps([sg(2, 'doing', 0, { by: 's' })], 's', QUIET_OPEN_MS - 1)).toEqual([])
  expect(quietOpenSteps([sg(2, 'doing', 0, { by: 's' })], null, QUIET_OPEN_MS)).toEqual([])
  expect(quietOpenSteps([sg(2, 'doing', 0, { by: 's' }), sg(2, 'done', 1, { by: 's' })], 's', QUIET_OPEN_MS * 3)).toEqual([])
})

test('step-settle T6 여러 단계를 나란히 시작해도 거절하지 않는다 — 소식 없는 앞 단계가 있어도', async ($, on) => {
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: SIX }) })
  await start($)
  kit.clock.at = 1_000_000
  await signal($, 2, 'doing')
  kit.clock.at = 1_000_000 + 60 * 60_000
  for (const step of [3, 4, 5]) expect((await signal($, step, 'doing')).deny).toBeUndefined()
  const open = (kit.store.get('signals:/work') as StepSignal[]).filter(one => one.state === 'doing').map(one => one.step)
  expect(open.sort()).toEqual([2, 3, 4, 5])
})

test('step-settle T7 계획 가운데에 단계를 넣거나 지워도 신호가 제 단계에 붙는다', () => {
  const signals = [sg(2, 'done', 0, { name: 'B', total: 4 }), sg(3, 'doing', 1, { name: 'C', total: 4 })]
  // (가) a step put between A and B
  expect(marksOf(['A', 'X', 'B', 'C', 'D'], signals)).toEqual([undefined, undefined, 'done', 'doing', undefined])
  // (나) B removed: its signal sticks to no step, C's follows
  expect(marksOf(['A', 'C', 'D'], signals)).toEqual([undefined, 'doing', undefined])
  // (다) C only reworded, the count unchanged: the number is kept
  expect(marksOf(['A', 'B', "C'", 'D'], signals)).toEqual([undefined, 'done', 'doing', undefined])
  const parsed = (steps: string[]) => parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps }) })
  for (const steps of [['A', 'X', 'B', 'C', 'D'], ['A', 'C', 'D'], ['A', 'B', "C'", 'D']]) expect(rematchSignals(parsed(steps), signals)).toHaveLength(2)
  expect(rematchSignals(parsed(['A', 'C', 'D']), signals).map(one => one.step)).toEqual([0, 2])
  // another plan's signals are left alone, and every plan of a list is followed
  const other = { ...sg(2, 'done', 0, { name: 'B', total: 4 }), plan: 'z' }
  expect(rematchSignals(parsed(['A', 'X', 'B', 'C', 'D']), [other])).toEqual([other])
  expect(rematchAll([parsed(['A', 'X', 'B', 'C', 'D'])], signals).map(one => one.step)).toEqual([3, 4])
})

test('step-settle T8 단계 이름이 없는 옛 신호는 지금처럼 번호로 붙는다', () => {
  const old = [sg(2, 'done', 0), sg(3, 'doing', 1)]
  expect(marksOf(['A', 'X', 'B', 'C', 'D'], old)).toEqual([undefined, 'done', 'doing', undefined, undefined])
  const parsed = parsePlan({ slug: 'a', ...plan({ title: 'p', status: 'in_progress', steps: ['A', 'B', 'C'] }) })
  expect(rematchSignals(parsed, old)).toEqual(old)
})

test('step-settle T9 새 신호에는 단계 이름과 단계 수가 적힌다 — 열린 단계의 시작 시각은 이어진다', async ($, on) => {
  const first = applySignalBy([], { plan: 'a', step: 2, state: 'doing', name: 'B', total: 5 }, 10)
  const second = applySignalBy(first, { plan: 'a', step: 2, state: 'done', name: 'B', total: 5 }, 20)
  expect(first[0]).toMatchObject({ name: 'B', total: 5, at: 10 })
  expect(second[0]).toMatchObject({ name: 'B', total: 5, at: 20, startedAt: 10 })
  expect(applySignalBy([], { plan: 'a', step: 2, state: 'doing' }, 10)[0]).toEqual({ plan: 'a', step: 2, state: 'doing', note: '', at: 10 })

  const { store } = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: SIX }) })
  await start($)
  await signal($, 2, 'doing')
  expect(store.get('signals:/work')).toEqual([{ plan: 'a', step: 2, state: 'doing', note: '', at: 1_000_000, by: 'local-id', name: 'b', total: 6 }])
})

test('step-settle T10 계획의 진행 줄 "확인 기다림"도 같은 상태로 읽는다 — 옛 줄은 그대로', async ($, on) => {
  const planText = [
    '---', 'title: a', 'status: in_progress', '---', '',
    '## Suggested path', '', '1. 하나', '2. 둘', '3. 셋', '4. 넷', '',
    '## 변경 이력', '',
    '- **2026-11-09 진행** — 1단계 시작: a',
    '- **2026-11-09 진행** — 1단계 끝: a',
    '- **2026-11-09 진행** — 3단계 확인 기다림: 영상 보냄',
    '- **2026-11-09 진행** — 4단계 시작: 측정',
    '',
    '## Links', '',
  ].join('\n')
  expect([...progressMarks(planText)]).toEqual([[1, 'done'], [3, 'review'], [4, 'doing']])
  expect(progressNotes(planText).get(3)).toEqual({ mark: 'review', day: '11-09', note: '영상 보냄' })
  const [parsed] = parsePlans([{ slug: 'p', planText, testsText: '' }])
  expect(parsed!.steps.map(step => step.mark)).toEqual(['done', undefined, 'review', 'doing'])
  const found = staleStepsOf({ plan: parsed!, signals: [], notes: progressNotes(planText), now: Date.UTC(2026, 11, 3), offsetMinutes: 0, behind: [] })
  // the review step is never one to confirm; the last step has no later one that moved on
  expect(found).toEqual([])
  expect(deriveStages(parsed!, [3]).stages.map(stage => stage.state)).toEqual(['done', 'waiting', 'review', 'doing'])

  engine(on, { p: { planText, testsText: '' } })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: ROWS })
  expect(await text(ui, /^볼 것:/)).toBe('볼 것: 영상 보냄')
  expect(await text(ui, /^완료 \d/)).toContain('확인 기다림 1')
  await ui.unmount()
})

// ── after pane 0.19.0: '컨텍스트 초기화' (the auto-clear's new name) · the context compaction row under it ────────
import {
  COMPACT_KEY,
  COMPACT_MIN,
  COMPACT_STEP,
  MIRROR_ACTS_COMPACT,
  compactBeforeClear,
  compactEnvValue,
  compactOf,
  compactRowOf,
  compactSaveArgv,
  compactSourceWord,
  compactStep,
  compactWishFromSettings,
  tokensWord,
} from './model'

const MILLION = 1_000_000
const BUFFER = 33_000
const QUIET_LIMITS = [
  { kind: 'five_hour', percentUsed: 42 },
  { kind: 'seven_day', percentUsed: 18 },
]
// what the engine answers a plain usage read with, and one that asked for the window by category: the compaction
// window, who settled it, and the buffer row among the categories (none: an engine that lists no such row)
const PLAIN_USAGE = { startedAt: 1_000_000, rateLimits: QUIET_LIMITS, context: { window: MILLION, tokens: 310_000, percent: 31 } }
const brokenDown = (mark: number, source: string, buffer: number | null = BUFFER) => ({
  ...PLAIN_USAGE,
  context: {
    ...PLAIN_USAGE.context,
    breakdown: {
      rawMaxTokens: mark,
      maxTokens: mark,
      autocompactSource: source,
      isAutoCompactEnabled: true,
      categories: [
        { name: 'Messages', kind: 'used', tokens: 250_000 },
        ...(buffer === null ? [] : [{ name: 'Autocompact buffer', kind: 'buffer', tokens: buffer }]),
        { name: 'Free space', kind: 'free', tokens: 1 },
      ],
    },
  },
})
// the /config rows: the one that switches auto-compaction among others
const configRows = (isOn: boolean, isLocked = false) => [
  { key: 'theme', label: 'Theme', kind: 'choice', value: 'dark', isLocked: false },
  { key: 'autoCompact', label: 'Auto-compact', kind: 'toggle', value: isOn, isLocked },
  { key: 'idleCompaction', label: 'Idle compaction', kind: 'toggle', value: true, isLocked: false },
]
const CLEAR_60 = '{"SCV_LANG":"korean","SCV_CLEAR_PERCENT":"60","SCV_CLEAR_AUTO":"on"}'
const withWish = (tokens: number, lang = 'korean') => JSON.stringify({ SCV_LANG: lang, SCV_CLEAR_PERCENT: '60', SCV_CLEAR_AUTO: 'on', SCV_COMPACT_WINDOW: String(tokens) })

type CompactOpts = { mark?: number; source?: string; isOn?: boolean; isLocked?: boolean; deny?: string; env?: string; canRead?: boolean }
// The engine's side of the compaction row, for a kit: the window as the environment variable settles it (else as
// Claude Code does), the /config row, and every write the pane made — in the order they happened (`order`: an
// environment write notes what the settings file held by then, a read by category is 'read').
const withCompact = (on: On, kit: { env: Record<string, string | undefined>; extra: Record<string, string> }, opts: CompactOpts = {}) => {
  if (opts.env !== undefined) kit.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = opts.env
  const seen = { reads: 0, plain: 0, sets: [] as { key: string; value: unknown }[], envs: [] as (string | undefined)[], order: [] as string[] }
  const config = { isOn: opts.isOn ?? true }
  on('session.usage', (_, e) => {
    if (!(e as { breakdown?: string } | undefined)?.breakdown) {
      seen.plain += 1

      return { value: PLAIN_USAGE } as never
    }
    seen.reads += 1
    seen.order.push('read')
    if (opts.canRead === false) return { value: PLAIN_USAGE } as never
    const own = kit.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW

    return { value: own ? brokenDown(Number(own), 'env') : brokenDown(opts.mark ?? 400_000, opts.source ?? 'model-default') } as never
  })
  on('config.list', () => ({ value: configRows(config.isOn, opts.isLocked) }) as never)
  on('config.set', (_, e) => {
    seen.sets.push({ key: e.key, value: e.value })
    if (opts.deny) return { deny: opts.deny } as never
    config.isOn = e.value === true

    return { value: e.value } as never
  })
  on('env.set', (_, e) => {
    seen.envs.push(e.value)
    seen.order.push(`env ${e.value ?? '지움'} · 저장 ${settingsOf(kit).SCV_COMPACT_WINDOW ?? '없음'}`)
    kit.env[e.name] = e.value

    return { value: {} } as never
  })

  return seen
}
// a project that clears at 60% (as the approved picture has it), with the engine's side of the compaction row
const compactKit = (on: On, opts: CompactOpts & { settings?: string; index?: string } = {}) => {
  const kit = engine(on, {})
  withProject(kit, { settings: opts.settings ?? CLEAR_60, ...(opts.index === undefined ? {} : { index: opts.index }) })

  return { kit, seen: withCompact(on, kit, opts) }
}
// the session started, its first read of the compaction window over, and the pane mounted
const compactPane = async ($: Engine) => {
  await start($)
  await settle()

  return $.ui.mount({ ...PANE, surface: 'desktop' })
}
type ContextCardNode = string | { type?: string; props?: { label?: string; alt?: string }; children?: ContextCardNode[] } | null
// The top card from its context row down to (not with) the language row, as a person reads it: each text, each
// button's label and each picture's words, in the order drawn.
const contextCard = async ($: Engine): Promise<string[]> => {
  const walk = (node: ContextCardNode): string[] =>
    !node || typeof node === 'string'
      ? []
      : node.type === 'Text'
        ? [`글  ${(node.children ?? []).filter((one): one is string => typeof one === 'string').join('')}`]
        : node.type === 'Button'
          ? [`단추  ${node.props?.label ?? ''}`]
          : node.type === 'Svg'
            ? [`그림  ${node.props?.alt ?? ''}`]
            : (node.children ?? []).flatMap(walk)
  const lines = walk((await $.ui.render({ ...PANE, surface: 'desktop' } as never)) as ContextCardNode)
  const from = lines.findIndex(line => /^글  (컨텍스트|Context|コンテキスト)$/.test(line))
  const to = lines.findIndex(line => /^글  (언어|Language|言語)$/.test(line))

  return from < 0 ? [] : lines.slice(from, to < 0 ? undefined : to)
}
const compactKeys = async (ui: Parameters<typeof has>[0]) => {
  const shown: string[] = []
  for (const key of ['compact-toggle', 'compact-down', 'compact-up', 'compact-reset']) if (await has(ui, key)) shown.push(key)

  return shown
}
const ON_400 = { window: MILLION, mark: 400_000, buffer: BUFFER, source: 'model-default', isOn: true, isLocked: false }
// the card above the compaction row, the same in every state below: context · usage limits · the context reset and its bar
const CARD_HEAD = ['글  컨텍스트', '글  31% · 31만 / 100만 토큰', '글  사용 한도', '글  5시간 42% · 7일 18%', '글  컨텍스트 초기화', '글  60% 넘으면', '단추  끄기', '단추  ◀', '그림  초기화 기준 60% · 지금 31%', '단추  ▶']
const HERE = { hasControls: true, hasSettings: true, language: 'korean' }

test('compact T1 이름이 바뀌었다 — 칸 · 알림 줄 · 지금 상태 글에 "컨텍스트 초기화" · "초기화 기준"이 있고 옛 이름은 없다', async ($, on) => {
  compactKit(on)
  const ui = await compactPane($)
  expect(await text(ui, /^컨텍스트 초기화$/)).toBe('컨텍스트 초기화')
  expect(await text(ui, /넘으면$/)).toBe('60% 넘으면')
  const drawn = await drawnText($)
  expect(drawn).toContain('"alt":"초기화 기준 60% · 지금 31%"')
  // the lines a press from a mirror leaves in the working session's pane
  expect(actLabel({ do: 'lightSwitch', isOn: false })).toBe('컨텍스트 초기화 → 끔')
  expect(actLabel({ do: 'lightMark', percent: 65 })).toBe('초기화 기준 → 65%')
  expect(fromMirrorLine({ do: 'lightMark', percent: 65 }, Date.parse('2026-10-23T08:40:00Z'), KST)).toBe('거울에서: 초기화 기준 → 65% · 17:40')
  // the state as text
  const said = (await $.command.run({ command: 'scv-now', args: '' } as never)).text ?? ''
  expect(said).toContain('컨텍스트  31% · 31만 / 100만 토큰 · 컨텍스트 초기화 60% 넘으면 · 컨텍스트 압축 40만 토큰 기준')
  expect(nowText({ version: null, plan: null, context: '31%', light: '60% 넘으면', compact: '꺼짐', folder: null, branch: null })).toBe('SCV 지금 상태\n계획  진행 중인 계획 없음\n컨텍스트  31% · 컨텍스트 초기화 60% 넘으면 · 컨텍스트 압축 꺼짐')
  expect(nowText({ version: null, plan: null, context: '31%', light: null, compact: null, folder: null, branch: null })).toBe('SCV 지금 상태\n계획  진행 중인 계획 없음\n컨텍스트  31%')
  for (const old of ['자동 비우기', '비우기 기준']) {
    expect(drawn).not.toContain(old)
    expect(said).not.toContain(old)
    expect(`${actLabel({ do: 'lightSwitch', isOn: true })} ${actLabel({ do: 'lightMark', percent: 50 })}`).not.toContain(old)
  }
  await ui.unmount()
})

test('compact T2 옛 설정이 그대로 읽힌다 — 열쇠 SCV_CLEAR_PERCENT · SCV_CLEAR_AUTO 의 이름은 그대로다', async ($, on) => {
  expect(lightFromSettings(CLEAR_60)).toEqual({ isOn: true, percent: 60 })
  expect([LIGHT_PERCENT_KEY, LIGHT_AUTO_KEY]).toEqual(['SCV_CLEAR_PERCENT', 'SCV_CLEAR_AUTO'])
  const { kit } = compactKit(on)
  const ui = await compactPane($)
  expect(await text(ui, /넘으면$/)).toBe('60% 넘으면')
  await ui.press({ key: 'light-up' })
  await settle()
  await ui.press({ key: 'light-toggle' })
  await settle()
  expect(settingsRuns(kit).map(one => one.argv[2])).toEqual(['SCV_CLEAR_PERCENT=65', 'SCV_CLEAR_AUTO=off'])
  expect(settingsOf(kit)).toEqual({ SCV_LANG: 'korean', SCV_CLEAR_PERCENT: '65', SCV_CLEAR_AUTO: 'off' })
  await ui.unmount()
})

test('compact T3 읽은 값을 압축 상태로 바꾼다 — 사용량 넷 × 설정 줄 셋, 범주가 없으면 없음', () => {
  const usages = [
    { usage: brokenDown(400_000, 'model-default'), mark: 400_000, source: 'model-default' },
    { usage: brokenDown(300_000, 'env'), mark: 300_000, source: 'env' },
    { usage: brokenDown(400_000, 'settings'), mark: 400_000, source: 'settings' },
    { usage: PLAIN_USAGE, mark: null, source: null },
  ]
  const rows = [
    { rows: configRows(true), isOn: true, isLocked: false },
    { rows: configRows(false), isOn: false, isLocked: false },
    { rows: configRows(true, true), isOn: true, isLocked: true },
  ]
  let count = 0
  for (const one of usages) {
    for (const row of rows) {
      const want = one.mark === null ? null : { window: MILLION, mark: one.mark, buffer: BUFFER, source: one.source, isOn: row.isOn, isLocked: row.isLocked }
      expect(compactOf(one.usage, row.rows)).toEqual(want)
      // the same values in, the same answer out
      expect(compactOf(one.usage, row.rows)).toEqual(compactOf(one.usage, row.rows))
      count += 1
    }
  }
  expect(count).toBe(12)
  // no buffer row: the mark alone — the buffer is never a number written in the code
  expect(compactOf(brokenDown(400_000, 'auto', null), configRows(true))).toEqual({ ...ON_400, buffer: null, source: 'auto' })
  expect(compactOf(brokenDown(400_000, 'auto', 3_000), configRows(true))?.buffer).toBe(3_000)
  // no /config row to switch it (the rows were not read): on as the engine says, and nothing to press
  expect(compactOf(brokenDown(400_000, 'model-default'), undefined)).toEqual({ ...ON_400, isLocked: true })
  for (const bad of [undefined, null, {}, { context: {} }, { context: { window: MILLION, breakdown: {} } }, { context: { breakdown: { rawMaxTokens: 400_000 } } }]) expect(compactOf(bad, configRows(true))).toBeNull()
})

test('compact T4 토큰 수와 정한 쪽을 글로 바꾼다 — 한국어 · 영어 · 일본어, 정한 쪽 일곱 가지', () => {
  const tokens = [100_000, 367_000, 400_000, MILLION]
  expect(tokens.map(one => tokensWord(one, 'korean'))).toEqual(['10만', '37만', '40만', '100만'])
  expect(tokens.map(one => tokensWord(one, 'english'))).toEqual(['100K', '367K', '400K', '1M'])
  expect(tokens.map(one => tokensWord(one, 'japanese'))).toEqual(['10万', '37万', '40万', '100万'])
  // no language named: Korean, as the pane draws; a language the pane carries no table for: as English
  expect(tokensWord(400_000, null)).toBe('40만')
  expect(tokensWord(400_000, 'french')).toBe('400K')
  expect([1_500_000, 2_000_000, 950_000].map(one => tokensWord(one, 'english'))).toEqual(['1.5M', '2M', '950K'])
  const sources = ['env', 'settings', 'clientdata', 'experiment', 'model-default', 'unknown-model', 'auto']
  // a saved mark the variable holds: the pane's own; any other value of the variable: the person's
  expect(sources.map(one => compactSourceWord(one, 500_000, 500_000))).toEqual(['SCV 창에서 정함', 'Claude Code 설정에서 정함', 'Claude Code 기본값', 'Claude Code 기본값', 'Claude Code 기본값', 'Claude Code 기본값', 'Claude Code 기본값'])
  expect(sources.map(one => compactSourceWord(one, null, 500_000))).toEqual(['환경 변수가 정함', 'Claude Code 설정에서 정함', 'Claude Code 기본값', 'Claude Code 기본값', 'Claude Code 기본값', 'Claude Code 기본값', 'Claude Code 기본값'])
  expect(compactSourceWord('env', 500_000, 300_000)).toBe('환경 변수가 정함')
})

test('compact T5 압축 줄의 글과 자리 — 컨텍스트 → 사용 한도 → 컨텍스트 초기화 → 컨텍스트 압축, 상태마다 글과 단추', async ($, on) => {
  // the row decided from values alone
  expect(compactRowOf(ON_400, { isOn: true, percent: 60 }, null, HERE)).toEqual({
    label: '40만 토큰 기준',
    source: 'Claude Code 기본값',
    toggle: '끄기',
    step: '40만',
    hasReset: false,
    notice: '약 37만 토큰에서 압축됨 — 초기화(60만)보다 먼저 옴',
  })
  expect(compactRowOf({ ...ON_400, isOn: false }, { isOn: true, percent: 60 }, 500_000, HERE)).toEqual({ label: '꺼짐', source: null, toggle: '켜기', step: null, hasReset: false, notice: null })
  expect(compactRowOf({ ...ON_400, mark: 300_000, source: 'env' }, { isOn: true, percent: 60 }, null, HERE)).toMatchObject({ label: '30만 토큰 기준', source: '환경 변수가 정함', toggle: '끄기', step: null, hasReset: false })
  expect(compactRowOf({ ...ON_400, source: 'settings' }, { isOn: true, percent: 60 }, null, HERE)).toMatchObject({ label: '40만 토큰 기준', source: 'Claude Code 설정에서 정함', toggle: '끄기', step: '40만', hasReset: false })
  expect(compactRowOf({ ...ON_400, mark: 500_000, source: 'env' }, { isOn: true, percent: 60 }, 500_000, HERE)).toMatchObject({ label: '50만 토큰 기준', source: 'SCV 창에서 정함', toggle: '끄기', step: '50만', hasReset: true, notice: '약 47만 토큰에서 압축됨 — 초기화(60만)보다 먼저 옴' })
  // a locked row: the words and the mark's buttons, no switch; locked and off: nothing to press
  expect(compactRowOf({ ...ON_400, isLocked: true }, { isOn: true, percent: 60 }, null, HERE)).toMatchObject({ label: '40만 토큰 기준', source: 'Claude Code 기본값', toggle: null, step: '40만' })
  expect(compactRowOf({ ...ON_400, isOn: false, isLocked: true }, { isOn: true, percent: 60 }, null, HERE)).toMatchObject({ label: '꺼짐', source: null, toggle: null, step: null })
  expect(compactRowOf(null, { isOn: true, percent: 60 }, 500_000, HERE)).toEqual({ label: '읽지 못함', source: null, toggle: null, step: null, hasReset: false, notice: null })
  // a session that only looks: the words, nothing to press; a project with no settings file to keep a mark in: the switch alone
  expect(compactRowOf({ ...ON_400, mark: 500_000, source: 'env' }, { isOn: true, percent: 60 }, 500_000, { ...HERE, hasControls: false })).toMatchObject({ label: '50만 토큰 기준', source: 'SCV 창에서 정함', toggle: null, step: null, hasReset: false, notice: '약 47만 토큰에서 압축됨 — 초기화(60만)보다 먼저 옴' })
  expect(compactRowOf(ON_400, { isOn: true, percent: 60 }, null, { ...HERE, hasSettings: false })).toMatchObject({ toggle: '끄기', step: null, hasReset: false })
  // no buffer row read: the mark only
  expect(compactRowOf({ ...ON_400, buffer: null }, { isOn: true, percent: 60 }, null, HERE).notice).toBeNull()

  // (a) on · 400,000 · Claude Code's own · the reset on at 60%
  compactKit(on)
  const ui = await compactPane($)
  expect(await contextCard($)).toEqual([
    ...CARD_HEAD,
    '글  컨텍스트 압축',
    '글  40만 토큰 기준',
    '글  Claude Code 기본값',
    '단추  끄기',
    '단추  ◀',
    '글  40만',
    '단추  ▶',
    '글  약 37만 토큰에서 압축됨 — 초기화(60만)보다 먼저 옴',
  ])
  expect(await compactKeys(ui)).toEqual(['compact-toggle', 'compact-down', 'compact-up'])
  expect(await labelOf(ui, 'compact-toggle')).toBe('끄기')
  await ui.unmount()
})

const COMPACT_TAIL = (lines: string[]) => lines.slice(lines.indexOf('글  컨텍스트 압축'))

test('compact T5b 꺼짐 — "꺼짐"과 단추 "켜기" 하나', async ($, on) => {
  compactKit(on, { isOn: false })
  const ui = await compactPane($)
  expect(await contextCard($)).toEqual([...CARD_HEAD, '글  컨텍스트 압축', '글  꺼짐', '단추  켜기'])
  expect(await compactKeys(ui)).toEqual(['compact-toggle'])
  await ui.unmount()
})

test('compact T5c 사용자가 둔 환경 변수 30만(저장된 기준 없음) — "환경 변수가 정함", ◀ ▶ 와 기본값으로 없음', async ($, on) => {
  const { seen } = compactKit(on, { env: '300000' })
  const ui = await compactPane($)
  expect(await contextCard($)).toEqual([...CARD_HEAD, '글  컨텍스트 압축', '글  30만 토큰 기준', '글  환경 변수가 정함', '단추  끄기', '글  약 27만 토큰에서 압축됨 — 초기화(60만)보다 먼저 옴'])
  expect(await compactKeys(ui)).toEqual(['compact-toggle'])
  expect(seen.envs).toEqual([])
  await ui.unmount()
})

test('compact T5d 읽지 못함 — 범주를 주지 않는 Claude Code 에서는 "읽지 못함"만, 단추 없음 · 초기화 줄은 그대로', async ($, on) => {
  const { kit } = compactKit(on, { canRead: false })
  const ui = await compactPane($)
  expect(await contextCard($)).toEqual([...CARD_HEAD, '글  컨텍스트 압축', '글  읽지 못함'])
  expect(await compactKeys(ui)).toEqual([])
  await ui.press({ key: 'light-up' })
  await settle()
  expect(settingsOf(kit).SCV_CLEAR_PERCENT).toBe('65')
  await ui.unmount()
})

test('compact T5e 창이 저장한 기준 50만 — "SCV 창에서 정함", ◀ 50만 ▶ 와 기본값으로', async ($, on) => {
  const { seen } = compactKit(on, { settings: withWish(500_000), env: '500000' })
  const ui = await compactPane($)
  expect(await contextCard($)).toEqual([
    ...CARD_HEAD,
    '글  컨텍스트 압축',
    '글  50만 토큰 기준',
    '글  SCV 창에서 정함',
    '단추  끄기',
    '단추  ◀',
    '글  50만',
    '단추  ▶',
    '단추  기본값으로',
    '글  약 47만 토큰에서 압축됨 — 초기화(60만)보다 먼저 옴',
  ])
  expect(await compactKeys(ui)).toEqual(['compact-toggle', 'compact-down', 'compact-up', 'compact-reset'])
  expect(seen.envs).toEqual([])
  await ui.unmount()
})

test('compact T5g 알림 줄의 색 — 압축이 초기화보다 먼저 오면 노란색, 아니면 흐린 글', async ($, on) => {
  type Node = string | { type?: string; props?: { color?: string; dimColor?: boolean }; children?: Node[] } | null
  const noticeOf = (node: Node): { text: string; color: string | null; isDim: boolean }[] =>
    !node || typeof node === 'string'
      ? []
      : node.type === 'Text'
        ? [{ text: (node.children ?? []).filter((one): one is string => typeof one === 'string').join(''), color: node.props?.color ?? null, isDim: node.props?.dimColor === true }].filter(one => one.text.includes('압축됨'))
        : (node.children ?? []).flatMap(noticeOf)

  compactKit(on)
  const ui = await compactPane($)
  expect(noticeOf((await $.ui.render({ ...PANE, surface: 'desktop' } as never)) as Node)).toEqual([{ text: '약 37만 토큰에서 압축됨 — 초기화(60만)보다 먼저 옴', color: '#e3b341', isDim: false }])
  await ui.unmount()
})

test('compact T5h 알림 줄의 색 — 압축이 초기화보다 뒤에 오면(기준 90만) 흐린 글', async ($, on) => {
  type Node = string | { type?: string; props?: { color?: string; dimColor?: boolean }; children?: Node[] } | null
  const noticeOf = (node: Node): { text: string; color: string | null; isDim: boolean }[] =>
    !node || typeof node === 'string'
      ? []
      : node.type === 'Text'
        ? [{ text: (node.children ?? []).filter((one): one is string => typeof one === 'string').join(''), color: node.props?.color ?? null, isDim: node.props?.dimColor === true }].filter(one => one.text.includes('압축됨'))
        : (node.children ?? []).flatMap(noticeOf)

  compactKit(on, { mark: 900_000 })
  const ui = await compactPane($)
  expect(noticeOf((await $.ui.render({ ...PANE, surface: 'desktop' } as never)) as Node)).toEqual([{ text: '약 87만 토큰에서 압축됨', color: null, isDim: true }])
  await ui.unmount()
})

test('compact T5f 범주를 세는 읽기는 세션 시작 · 턴 끝 · 누른 뒤에만 한다 — 새로고침마다 하지 않는다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const kit = engine(on, {}, undefined, {}, true)
  withProject(kit, { settings: CLEAR_60 })
  const seen = withCompact(on, kit)
  on('turn.complete', () => ({ text: '', reason: 'answer' as const }))
  await start($)
  await settle()
  expect(seen.reads).toBe(1)
  const plainBefore = seen.plain
  await clock.advance(3000)
  await settle()
  await clock.advance(3000)
  await settle()
  expect(seen.plain).toBeGreaterThan(plainBefore)
  expect(seen.reads).toBe(1)
  await endTurn($)
  await settle()
  expect(seen.reads).toBe(2)
})

test('compact T6 압축이 초기화보다 먼저 오면 알린다 — 기준 40만일 때만', async ($, on) => {
  const at60 = { isOn: true, percent: 60 }
  expect(compactBeforeClear(ON_400, at60, 'korean')).toBe('초기화(60만)보다 먼저 옴')
  expect(compactBeforeClear({ ...ON_400, mark: MILLION }, at60, 'korean')).toBeNull()
  expect(compactBeforeClear({ ...ON_400, isOn: false }, at60, 'korean')).toBeNull()
  expect(compactBeforeClear(ON_400, { isOn: false, percent: 60 }, 'korean')).toBeNull()
  expect(compactBeforeClear(null, at60, 'korean')).toBeNull()
  // measured where it really fires (the mark less the buffer) against the reset's mark (the model window's percent)
  expect(compactBeforeClear({ ...ON_400, mark: 620_000 }, at60, 'korean')).toBe('초기화(60만)보다 먼저 옴')
  expect(compactBeforeClear({ ...ON_400, mark: 640_000 }, at60, 'korean')).toBeNull()
  expect(compactBeforeClear(ON_400, at60, 'english')).toBe('초기화(600K)보다 먼저 옴')

  const notices = async (opts: CompactOpts & { settings?: string }) => {
    compactKit(on, opts)
    await start($)
    await settle()

    return (await contextCard($)).filter(line => line.includes('먼저 옴'))
  }
  expect(await notices({})).toEqual(['글  약 37만 토큰에서 압축됨 — 초기화(60만)보다 먼저 옴'])
})

test('compact T6b 기준 100만 · 압축 끔 · 초기화 끔이면 "먼저 옴"이 없다', async ($, on) => {
  compactKit(on, { mark: MILLION })
  await start($)
  await settle()
  expect(COMPACT_TAIL(await contextCard($)).at(-1)).toBe('글  약 97만 토큰에서 압축됨')
})

test('compact T6c 초기화가 꺼져 있으면 "먼저 옴"이 없다', async ($, on) => {
  compactKit(on, { settings: '{"SCV_LANG":"korean","SCV_CLEAR_PERCENT":"60","SCV_CLEAR_AUTO":"off"}' })
  await start($)
  await settle()
  const lines = await contextCard($)
  expect(lines.at(-1)).toBe('글  약 37만 토큰에서 압축됨')
  expect(lines.filter(line => line.includes('먼저 옴'))).toEqual([])
})

test('compact T7 끄기 — autoCompact 를 false 로 바꾸는 호출 한 번, 글은 "꺼짐", 알림 줄 "컨텍스트 압축 → 끔"', async ($, on) => {
  const { seen, kit } = compactKit(on)
  const ui = await compactPane($)
  const readsBefore = seen.reads
  await ui.press({ key: 'compact-toggle' })
  await settle()
  expect(seen.sets).toEqual([{ key: 'autoCompact', value: false }])
  expect(seen.reads).toBe(readsBefore + 1)
  expect(COMPACT_TAIL(await contextCard($))).toEqual(['글  컨텍스트 압축', '글  꺼짐', '단추  켜기', '글  컨텍스트 압축 → 끔'])
  // nothing of Claude Code's own files or the environment was written for a switch
  expect(seen.envs).toEqual([])
  expect(settingsRuns(kit)).toEqual([])
  await ui.press({ key: 'compact-toggle' })
  await settle()
  expect(seen.sets.at(-1)).toEqual({ key: 'autoCompact', value: true })
  // switched on again the row is as the picture has it: its words, its buttons and the one notice line
  expect(COMPACT_TAIL(await contextCard($))).toEqual(['글  컨텍스트 압축', '글  40만 토큰 기준', '글  Claude Code 기본값', '단추  끄기', '단추  ◀', '글  40만', '단추  ▶', '글  약 37만 토큰에서 압축됨 — 초기화(60만)보다 먼저 옴'])
  await ui.unmount()
})

test('compact T7b 거절되면 글은 그대로이고 까닭이 한 줄로 보인다', async ($, on) => {
  const { seen } = compactKit(on, { deny: 'managed by your organization' })
  const ui = await compactPane($)
  await ui.press({ key: 'compact-toggle' })
  await settle()
  expect(seen.sets).toEqual([{ key: 'autoCompact', value: false }])
  const lines = COMPACT_TAIL(await contextCard($))
  expect(lines.slice(0, 4)).toEqual(['글  컨텍스트 압축', '글  40만 토큰 기준', '글  Claude Code 기본값', '단추  끄기'])
  expect(lines.filter(line => line.includes('managed by your organization'))).toEqual(['글  바꾸지 못함 — managed by your organization'])
  await ui.unmount()
})

test('compact T7c 잠긴 설정이면 끄기 · 켜기 단추가 없다', async ($, on) => {
  const { seen } = compactKit(on, { isLocked: true })
  const ui = await compactPane($)
  expect(await compactKeys(ui)).toEqual(['compact-down', 'compact-up'])
  expect(seen.sets).toEqual([])
  await ui.unmount()
})

test('compact T8 ▶ 한 번 — 저장 → 환경 변수 → 다시 읽기의 순서, 글은 "50만 토큰 기준" · "SCV 창에서 정함"; ◀ 여섯 번 — 10만에서 멈춘다', async ($, on) => {
  const { seen, kit } = compactKit(on)
  const ui = await compactPane($)
  seen.order.length = 0
  await ui.press({ key: 'compact-up' })
  await settle()
  expect(settingsRuns(kit).map(one => one.argv)).toEqual([['bash', `${CORE_DIR}/scripts/settings-set.sh`, 'SCV_COMPACT_WINDOW=500000']])
  expect(settingsRuns(kit)[0]?.cwd).toBe('/work')
  // the variable was written after the settings file held the mark, and the read came last
  expect(seen.order).toEqual(['env 500000 · 저장 500000', 'read'])
  expect(COMPACT_TAIL(await contextCard($))).toEqual([
    '글  컨텍스트 압축',
    '글  50만 토큰 기준',
    '글  SCV 창에서 정함',
    '단추  끄기',
    '단추  ◀',
    '글  50만',
    '단추  ▶',
    '단추  기본값으로',
    '글  약 47만 토큰에서 압축됨 — 초기화(60만)보다 먼저 옴',
  ])
  for (let i = 0; i < 6; i += 1) {
    await ui.press({ key: 'compact-down' })
    await settle()
  }
  const saved = settingsRuns(kit).map(one => one.argv[2])
  expect(saved).toEqual(['SCV_COMPACT_WINDOW=500000', 'SCV_COMPACT_WINDOW=400000', 'SCV_COMPACT_WINDOW=300000', 'SCV_COMPACT_WINDOW=200000', 'SCV_COMPACT_WINDOW=100000'])
  expect(seen.envs).toEqual(['500000', '400000', '300000', '200000', '100000'])
  expect(saved.map(one => Number(one?.split('=')[1])).filter(one => one < COMPACT_MIN)).toEqual([])
  expect(settingsOf(kit).SCV_COMPACT_WINDOW).toBe('100000')
  for (const part of ['"10만 토큰 기준"', '"SCV 창에서 정함"']) expect(await drawnText($)).toContain(part)
  // the other keys are as they were, and the switch of Claude Code's was not touched
  expect(settingsOf(kit).SCV_CLEAR_PERCENT).toBe('60')
  expect(seen.sets).toEqual([])
  await ui.unmount()
})

test('compact T8b 저장 명령이 실패하면 까닭 한 줄 — 환경 변수는 쓰지 않는다', async ($, on) => {
  const { seen, kit } = compactKit(on)
  const ui = await compactPane($)
  kit.procEnd.exitCode = 1
  await ui.press({ key: 'compact-up' })
  await settle()
  expect(settingsRuns(kit)).toHaveLength(1)
  expect(seen.envs).toEqual([])
  const lines = COMPACT_TAIL(await contextCard($))
  expect(lines.slice(1, 4)).toEqual(['글  40만 토큰 기준', '글  Claude Code 기본값', '단추  끄기'])
  expect(lines.at(-1)).toBe('글  설정 파일에 저장하지 못함 — 다시 눌러 주세요')
  await ui.unmount()
})

test('compact T8c 모델 창 크기에서 ▶ — 글 그대로, 쓰지 않는다', async ($, on) => {
  const { seen, kit } = compactKit(on, { mark: MILLION })
  const ui = await compactPane($)
  await ui.press({ key: 'compact-up' })
  await settle()
  expect(settingsRuns(kit)).toEqual([])
  expect(seen.envs).toEqual([])
  for (const part of ['"100만 토큰 기준"', '"Claude Code 기본값"']) expect(await drawnText($)).toContain(part)
  await ui.unmount()
})

test('compact T9 기준의 끝 — 10만 아래로, 모델 창 위로 가지 않고, 답은 늘 10만 단위다', () => {
  expect(COMPACT_STEP).toBe(100_000)
  expect(COMPACT_MIN).toBe(100_000)
  expect(compactStep(370_000, COMPACT_STEP, MILLION)).toBe(400_000)
  expect(compactStep(370_000, -COMPACT_STEP, MILLION)).toBe(300_000)
  expect(compactStep(100_000, -COMPACT_STEP, MILLION)).toBe(100_000)
  expect(compactStep(100_000, COMPACT_STEP, MILLION)).toBe(200_000)
  expect(compactStep(950_000, COMPACT_STEP, MILLION)).toBe(MILLION)
  expect(compactStep(950_000, -COMPACT_STEP, MILLION)).toBe(900_000)
  expect(compactStep(MILLION, COMPACT_STEP, MILLION)).toBe(MILLION)
  expect(compactStep(MILLION, -COMPACT_STEP, MILLION)).toBe(900_000)
  for (const window of [MILLION, 200_000]) {
    for (const mark of [100_000, 950_000, MILLION, 370_000]) {
      for (const by of [COMPACT_STEP, -COMPACT_STEP]) {
        const next = compactStep(mark, by, window)
        expect(next >= COMPACT_MIN && next <= window).toBe(true)
        expect(next % COMPACT_STEP === 0 || next === window).toBe(true)
      }
    }
  }
  // a model window that is no whole step: the window itself is the top
  expect(compactStep(200_000, COMPACT_STEP, 250_000)).toBe(250_000)
  expect(compactStep(250_000, -COMPACT_STEP, 250_000)).toBe(200_000)
})

test('compact T10 기본값으로 — 열쇠를 지우는 명령 → 환경 변수 지움 → 다시 읽기, 글이 Claude Code 의 기준으로 돌아간다', async ($, on) => {
  expect(COMPACT_KEY).toBe('SCV_COMPACT_WINDOW')
  expect(compactSaveArgv('/core', 500_000)).toEqual(['bash', '/core/scripts/settings-set.sh', 'SCV_COMPACT_WINDOW=500000'])
  expect(compactSaveArgv('/core', null)).toEqual(['bash', '/core/scripts/settings-set.sh', '--unset', 'SCV_COMPACT_WINDOW'])
  expect(compactWishFromSettings(withWish(500_000))).toBe(500_000)
  expect(compactWishFromSettings('{"SCV_COMPACT_WINDOW":500000}')).toBe(500_000)
  for (const none of [CLEAR_60, '{"SCV_COMPACT_WINDOW":"abc"}', '{"SCV_COMPACT_WINDOW":"50000"}', '{"SCV_COMPACT_WINDOW":""}', '{"SCV_COMPACT_WINDOW":"400000.5"}', null, undefined, '', 'not json', '[]']) expect(compactWishFromSettings(none)).toBeNull()

  const { seen, kit } = compactKit(on, { settings: withWish(500_000), env: '500000' })
  const ui = await compactPane($)
  seen.order.length = 0
  await ui.press({ key: 'compact-reset' })
  await settle()
  expect(settingsRuns(kit).map(one => one.argv)).toEqual([['bash', `${CORE_DIR}/scripts/settings-set.sh`, '--unset', 'SCV_COMPACT_WINDOW']])
  expect(seen.envs).toEqual([undefined])
  expect(seen.order).toEqual(['env 지움 · 저장 없음', 'read'])
  expect('SCV_COMPACT_WINDOW' in settingsOf(kit)).toBe(false)
  expect(kit.extra['scv/scv_settings.json']).not.toContain('SCV_COMPACT_WINDOW')
  expect(COMPACT_TAIL(await contextCard($))).toEqual([
    '글  컨텍스트 압축',
    '글  40만 토큰 기준',
    '글  Claude Code 기본값',
    '단추  끄기',
    '단추  ◀',
    '글  40만',
    '단추  ▶',
    '글  약 37만 토큰에서 압축됨 — 초기화(60만)보다 먼저 옴',
  ])
  expect(await has(ui, 'compact-reset')).toBe(false)
  await ui.unmount()
})

test('compact T11 세션을 시작할 때 — 저장된 기준이 있고 환경 변수가 비어 있을 때만 쓴다 (순수 부분)', () => {
  expect(compactEnvValue(500_000, undefined)).toEqual({ do: 'set', value: '500000' })
  expect(compactEnvValue(500_000, '')).toEqual({ do: 'set', value: '500000' })
  expect(compactEnvValue(500_000, '500000')).toEqual({ do: 'keep' })
  expect(compactEnvValue(null, '300000')).toEqual({ do: 'keep' })
  expect(compactEnvValue(500_000, '300000')).toEqual({ do: 'keep' })
  expect(compactEnvValue(null, undefined)).toEqual({ do: 'keep' })
  // after a press: the variable still holds the mark saved before it, so it is the pane's own to move or take away
  expect(compactEnvValue(600_000, '500000', 500_000)).toEqual({ do: 'set', value: '600000' })
  expect(compactEnvValue(null, '500000', 500_000)).toEqual({ do: 'unset' })
  expect(compactEnvValue(null, '300000', 500_000)).toEqual({ do: 'keep' })
  expect(compactEnvValue(600_000, '300000', 500_000)).toEqual({ do: 'keep' })
})

const startedWith = async ($: Engine, on: On, opts: { wish: number | null; env?: string }) => {
  const { seen } = compactKit(on, { ...(opts.wish === null ? {} : { settings: withWish(opts.wish) }), ...(opts.env === undefined ? {} : { env: opts.env }) })
  const ui = await compactPane($)
  // the row's words, and — right under the mark — the line that says who settled it
  const lines = COMPACT_TAIL(await contextCard($))
  const shown = { envs: seen.envs, keys: await compactKeys(ui), text: lines[1], source: lines[2] }
  await ui.unmount()

  return shown
}

test('compact T11a 저장된 기준 50만 · 환경 변수 없음 — 500000 을 한 번 쓴다', async ($, on) => {
  expect(await startedWith($, on, { wish: 500_000 })).toEqual({ envs: ['500000'], keys: ['compact-toggle', 'compact-down', 'compact-up', 'compact-reset'], text: '글  50만 토큰 기준', source: '글  SCV 창에서 정함' })
})

test('compact T11b 저장된 기준 50만 · 환경 변수 500000 — 그대로 둔다', async ($, on) => {
  expect(await startedWith($, on, { wish: 500_000, env: '500000' })).toEqual({ envs: [], keys: ['compact-toggle', 'compact-down', 'compact-up', 'compact-reset'], text: '글  50만 토큰 기준', source: '글  SCV 창에서 정함' })
})

test('compact T11c 저장된 기준 없음 · 환경 변수 300000 — 사용자가 둔 값이라 건드리지 않고, ◀ ▶ 가 없다', async ($, on) => {
  expect(await startedWith($, on, { wish: null, env: '300000' })).toEqual({ envs: [], keys: ['compact-toggle'], text: '글  30만 토큰 기준', source: '글  환경 변수가 정함' })
})

test('compact T11d 저장된 기준 50만 · 환경 변수 300000 — 사용자가 둔 값이라 건드리지 않고, ◀ ▶ 와 기본값으로가 없다', async ($, on) => {
  expect(await startedWith($, on, { wish: 500_000, env: '300000' })).toEqual({ envs: [], keys: ['compact-toggle'], text: '글  30만 토큰 기준', source: '글  환경 변수가 정함' })
})

const HOST_COMPACT = { compact: ON_400, contextSize: { tokens: 310_000, window: MILLION }, contextFill: 31, light: { isOn: true, percent: 60 } }

test('compact T12 거울 창의 ▶ 와 끄기는 작업 세션으로 간다 — 거울 쪽에서는 설정 · 환경 변수 · 저장을 쓰지 않는다', async ($, on) => {
  expect(MIRROR_ACTS).toBeGreaterThanOrEqual(MIRROR_ACTS_COMPACT)
  const writes: string[] = []
  on('config.set', (_, e) => {
    writes.push(`config ${e.key}`)

    return { value: e.value } as never
  })
  on('env.set', (_, e) => {
    writes.push(`env ${e.name}`)

    return { value: {} } as never
  })
  const env = await startPresser($, on, HOST_COMPACT)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(COMPACT_TAIL(await contextCard($)).slice(0, 4)).toEqual(['글  컨텍스트 압축', '글  40만 토큰 기준', '글  Claude Code 기본값', '단추  끄기'])
  expect(await compactKeys(ui)).toEqual(['compact-toggle', 'compact-down', 'compact-up'])
  await ui.press({ key: 'compact-up' })
  await settle()
  await ui.press({ key: 'compact-toggle' })
  await settle()
  expect(actsOf(env)).toEqual(['{"do":"compactMark","tokens":500000}', '{"do":"compactSwitch","isOn":false}'])
  expect(await text(ui, /^작업 세션에 보냄/)).toBe(WAITING)
  expect(writes).toEqual([])
  expect(settingsRuns(env)).toEqual([])
  // the working session's answer is drawn as it stands there: the mark the pane saved, and its reset button
  await hostSends($, HOST_STATE({ ...HOST_COMPACT, compact: { ...ON_400, mark: 500_000, source: 'env' } }, { settingsText: withWish(500_000) }))
  for (const part of ['"50만 토큰 기준"', '"SCV 창에서 정함"']) expect(await drawnText($)).toContain(part)
  await ui.press({ key: 'compact-reset' })
  await settle()
  expect(actsOf(env).at(-1)).toBe('{"do":"compactMark","tokens":null}')
  // the mark at the model window: a press would change nothing there, so nothing is sent
  await hostSends($, HOST_STATE({ ...HOST_COMPACT, compact: { ...ON_400, mark: MILLION } }))
  await ui.press({ key: 'compact-up' })
  await settle()
  expect(actsOf(env)).toHaveLength(3)
  expect(writes).toEqual([])
  await ui.unmount()
})

test('compact T12b 보는 세션(누름을 받지 않는 작업 세션) · 압축 누름을 모르는 옛 작업 세션 — 글만 있고 단추가 없다', async ($, on) => {
  await startPresser($, on, { ...HOST_COMPACT, acts: 0 })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const lines = COMPACT_TAIL(await contextCard($))
  expect(lines.slice(0, 3)).toEqual(['글  컨텍스트 압축', '글  40만 토큰 기준', '글  Claude Code 기본값'])
  expect(lines.filter(line => line.startsWith('단추'))).toEqual([])
  expect(lines.filter(line => line.includes('토큰에서 압축됨'))).toHaveLength(1)
  expect(await compactKeys(ui)).toEqual([])
  // a working session of the version before: it presses the reset's buttons, and sends no compaction state
  await hostSends($, HOST_STATE({ acts: MIRROR_ACTS_COMPACT - 1, light: { isOn: true, percent: 60 } }))
  expect(await has(ui, 'light-up')).toBe(true)
  expect(await compactKeys(ui)).toEqual([])
  expect(COMPACT_TAIL(await contextCard($))).toEqual(['글  컨텍스트 압축', '글  읽지 못함'])
  // one that takes the presses but whose row is the person's own variable: the switch alone
  await hostSends($, HOST_STATE({ ...HOST_COMPACT, compact: { ...ON_400, mark: 300_000, source: 'env' } }))
  expect(await compactKeys(ui)).toEqual(['compact-toggle'])
  await ui.unmount()
})

test('compact T12c 작업 세션은 거울의 누름을 제 단추와 같은 길로 한다 — 저장 → 환경 변수, 설정 줄, 그리고 제 칸에 한 줄', async ($, on) => {
  expect(parseAct('{"do":"compactSwitch","isOn":false,"x":1}')).toEqual({ do: 'compactSwitch', isOn: false })
  expect(parseAct('{"do":"compactSwitch","isOn":"no"}')).toBeNull()
  expect(parseAct('{"do":"compactMark","tokens":500000}')).toEqual({ do: 'compactMark', tokens: 500_000 })
  expect(parseAct('{"do":"compactMark","tokens":null}')).toEqual({ do: 'compactMark', tokens: null })
  for (const bad of ['{"do":"compactMark","tokens":"500000"}', '{"do":"compactMark","tokens":50000}', '{"do":"compactMark","tokens":500000.5}', '{"do":"compactMark","tokens":99000000000}', '{"do":"compactMark"}']) expect(parseAct(bad)).toBeNull()
  expect(actLabel({ do: 'compactSwitch', isOn: false })).toBe('컨텍스트 압축 → 끔')
  expect(actLabel({ do: 'compactMark', tokens: 500_000 })).toBe('압축 기준 → 50만 토큰')
  expect(actLabel({ do: 'compactMark', tokens: null })).toBe('압축 기준 → 기본값')
  expect(actLabel({ do: 'compactMark', tokens: 500_000 }, 'english')).toBe('압축 기준 → 500K 토큰')

  const kit = directKit(on)
  kit.extra['scv/scv_settings.json'] = CLEAR_60
  const seen = withCompact(on, kit)
  await start($)
  await settle()
  await $.session.receive(hello())
  expect(lastSent(kit).acts).toBe(MIRROR_ACTS)
  expect(lastSent(kit).compact).toEqual(ON_400)
  expect(lastSent(kit).contextSize).toEqual({ tokens: 310_000, window: MILLION })
  seen.order.length = 0
  await actFrom($, { do: 'compactMark', tokens: 500_000 })
  await settle()
  expect(settingsOf(kit).SCV_COMPACT_WINDOW).toBe('500000')
  expect(seen.order).toEqual(['env 500000 · 저장 500000', 'read'])
  expect(lastSent(kit).compact).toEqual({ ...ON_400, mark: 500_000, source: 'env' })
  expect(await drawnText($)).toContain('거울에서: 압축 기준 → 50만 토큰')
  // the same act again changes nothing more
  await actFrom($, { do: 'compactMark', tokens: 500_000 })
  await settle()
  expect(seen.envs).toEqual(['500000'])
  await actFrom($, { do: 'compactMark', tokens: null })
  await settle()
  expect('SCV_COMPACT_WINDOW' in settingsOf(kit)).toBe(false)
  expect(seen.envs).toEqual(['500000', undefined])
  expect(lastSent(kit).compact).toEqual(ON_400)
  expect(await drawnText($)).toContain('거울에서: 압축 기준 → 기본값')
  await actFrom($, { do: 'compactSwitch', isOn: false })
  await settle()
  expect(seen.sets).toEqual([{ key: 'autoCompact', value: false }])
  expect(lastSent(kit).compact.isOn).toBe(false)
  expect(await drawnText($)).toContain('거울에서: 컨텍스트 압축 → 끔')
  await actFrom($, { do: 'compactSwitch', isOn: false })
  await settle()
  expect(seen.sets).toHaveLength(1)
  // switched off, the row has no mark to move: an act for one writes nothing
  await actFrom($, { do: 'compactMark', tokens: 600_000 })
  await settle()
  expect('SCV_COMPACT_WINDOW' in settingsOf(kit)).toBe(false)
  expect(seen.envs).toEqual(['500000', undefined])
})

test('compact T12d 영어 · 일본어 — 새 문구에 한글이 남지 않는다', async ($, on) => {
  const en = toLang(PACKS.english ?? null)
  const ja = toLang(PACKS.japanese ?? null)
  const rowIn = (language: string, state = ON_400, wish: number | null = null) => compactRowOf(state, { isOn: true, percent: 60 }, wish, { ...HERE, language })
  const texts = (language: string) => [
    '컨텍스트 초기화',
    '컨텍스트 압축',
    '기본값으로',
    '읽지 못함',
    `초기화 기준 60% · 지금 31%`,
    contextLine(31, 310_000, MILLION, language) ?? '',
    rowIn(language).label,
    rowIn(language).source ?? '',
    rowIn(language).notice ?? '',
    rowIn(language, { ...ON_400, mark: 500_000, source: 'env' }, 500_000).source ?? '',
    rowIn(language, { ...ON_400, mark: 300_000, source: 'env' }).source ?? '',
    rowIn(language, { ...ON_400, source: 'settings' }).source ?? '',
    rowIn(language, { ...ON_400, mark: MILLION }).notice ?? '',
    '바꾸지 못함 — managed by your organization',
    '설정 파일에 저장하지 못함 — 다시 눌러 주세요',
    actLabel({ do: 'compactSwitch', isOn: false }, language),
    actLabel({ do: 'compactSwitch', isOn: true }, language),
    actLabel({ do: 'compactMark', tokens: null }, language),
    fromMirrorLine({ do: 'compactMark', tokens: 500_000 }, Date.parse('2026-10-23T08:40:00Z'), KST, language),
    fromMirrorLine({ do: 'lightSwitch', isOn: false }, Date.parse('2026-10-23T08:40:00Z'), KST, language),
    fromMirrorLine({ do: 'lightMark', percent: 65 }, Date.parse('2026-10-23T08:40:00Z'), KST, language),
  ]
  for (const text of texts('english')) expect(/[가-힣]/.test(en(text)) ? `en: ${text} → ${en(text)}` : '').toBe('')
  for (const text of texts('japanese')) expect(/[가-힣]/.test(ja(text)) ? `ja: ${text} → ${ja(text)}` : '').toBe('')
  expect(en('컨텍스트 초기화')).toBe('Context reset')
  expect(en('컨텍스트 압축')).toBe('Context compaction')
  expect([rowIn('english').label, rowIn('english').source ?? ''].map(en)).toEqual(['400K-token window', 'Claude Code default'])
  expect(en(rowIn('english').notice ?? '')).toBe('compacts at about 367K tokens — before the reset (600K)')
  expect(en(contextLine(31, 310_000, MILLION, 'english') ?? '')).toBe('31% · 310K / 1M tokens')
  expect([rowIn('japanese').label, rowIn('japanese').source ?? ''].map(ja)).toEqual(['40万 トークン基準', 'Claude Code の既定値'])
  expect(en(fromMirrorLine({ do: 'compactMark', tokens: 500_000 }, Date.parse('2026-10-23T08:40:00Z'), KST, 'english'))).toBe('From a mirror: Compaction window → 500K tokens · 17:40')

  // the pane itself, drawn in English and (below) in Japanese
  compactKit(on, { settings: withWish(500_000, 'english'), env: '500000', index: EN_INDEX })
  const ui = await compactPane($)
  const drawn = await drawnText($)
  for (const label of ['Context reset', 'Context compaction', '500K-token window', 'set in the SCV pane', 'Back to default', '500K', '31% · 310K / 1M tokens']) expect(drawn).toContain(`"${label}"`)
  expect(koreanLeft(drawn, ['"한국어"'])).toEqual([])
  await ui.press({ key: 'compact-toggle' })
  await settle()
  expect(koreanLeft(await drawnText($), ['"한국어"'])).toEqual([])
  expect(await drawnText($)).toContain('"Context compaction → off"')
  await ui.unmount()
})

test('compact T12e 일본어로 그린 칸에도 한글이 남지 않는다', async ($, on) => {
  compactKit(on, { settings: withWish(500_000, 'japanese'), env: '500000', index: EN_INDEX })
  const ui = await compactPane($)
  const drawn = await drawnText($)
  for (const label of ['コンテキスト初期化', 'コンテキスト圧縮', '50万 トークン基準', 'SCV パネルで設定', '50万']) expect(drawn).toContain(`"${label}"`)
  expect(koreanLeft(drawn, ['"한국어"'])).toEqual([])
  await ui.unmount()
})

test('compact 컨텍스트 줄 — 토큰 수와 모델 창 크기를 알면 같이 보이고, 모르면 % 만 보인다', () => {
  expect(contextLine(31, 310_000, MILLION)).toBe('31% · 31만 / 100만 토큰')
  expect(contextLine(33.6, 67_000, 200_000)).toBe('34% · 7만 / 20만 토큰')
  expect(contextLine(31, 310_000, MILLION, 'english')).toBe('31% · 310K / 1M 토큰')
  expect(contextLine(31, 310_000, MILLION, 'japanese')).toBe('31% · 31万 / 100万 토큰')
  expect(contextLine(31)).toBe('31%')
  expect(contextLine(31, null, MILLION)).toBe('31%')
  expect(contextLine(31, 310_000, null)).toBe('31%')
  expect(contextLine(null, 310_000, MILLION)).toBeNull()
})

// ── after pane 0.20.2: the mirror has the variants buttons, a gear's confirmation switch and the version row ──
import { MIRROR_ACTS_SWITCHES, takeVersionWire, variantsAct, variantsArgs, versionWire } from './model'

// what a working session sends of its version row: its versions as read there, and what its update button is doing
const HOST_VERSION = (scvLatest = '0.116.0', run: Record<string, unknown> = { state: 'idle', note: null }) => ({
  versions: versionsOf({ now: '0.116.0', latest: scvLatest }, { now: '0.20.2', latest: '0.20.2' }, 1),
  run,
})
const SWITCH_SHOT = { gearsText: SWITCH_INDEX, gearActs: ['drop', 'remove', 'set-confirm'], gearFlows: { 'deploy-site': 'build | swap | check-url', 'deploy-quiet': 'build | swap' } }

test('mirror-more T1 새 일 셋을 읽고, 틀린 모양은 버린다', () => {
  const ok = (act: unknown) => parseAct(JSON.stringify(act))
  const good = [
    { do: 'variants', to: 'on' },
    { do: 'variants', to: 'off' },
    { do: 'variants', to: 3 },
    { do: 'gearAsk', name: 'tidy', to: 'ask' },
    { do: 'gearAsk', name: 'tidy', to: 'none' },
    { do: 'version', press: 'check' },
    { do: 'version', press: 'update' },
    { do: 'version', press: 'reload' },
  ]
  for (const act of good) expect(ok(act)).toEqual(act as never)
  const bad = [
    { do: 'variants', to: 1 },
    { do: 'variants', to: 11 },
    { do: 'variants', to: 2.5 },
    { do: 'variants', to: '3' },
    { do: 'gearAsk', name: 'a b; rm', to: 'ask' },
    { do: 'gearAsk', name: 'tidy', to: 'maybe' },
    { do: 'version', press: 'boom' },
    { do: 'version' },
  ]
  for (const act of bad) expect(ok(act)).toBeNull()
  // only the fields of the act go on
  expect(ok({ do: 'version', press: 'reload', x: 1 })).toEqual({ do: 'version', press: 'reload' })
  expect(MIRROR_ACTS_SWITCHES).toBe(7)
  expect(MIRROR_ACTS).toBeGreaterThanOrEqual(MIRROR_ACTS_SWITCHES)
})

test('mirror-more T2 작업 세션의 창에 적을 글', () => {
  expect(actLabel({ do: 'variants', to: 'on' })).toBe('시안 고르기 → 켬')
  expect(actLabel({ do: 'variants', to: 'off' })).toBe('시안 고르기 → 끔')
  expect(actLabel({ do: 'variants', to: 4 })).toBe('시안 개수 → 4개')
  expect(actLabel({ do: 'gearAsk', name: 'tidy', to: 'ask' })).toBe('기어 묻기 → 켬 — tidy')
  expect(actLabel({ do: 'gearAsk', name: 'tidy', to: 'none' })).toBe('기어 묻기 → 끔 — tidy')
  expect(actLabel({ do: 'version', press: 'check' })).toBe('버전 — 새 판 확인')
  expect(actLabel({ do: 'version', press: 'update' })).toBe('버전 — 업데이트')
  expect(actLabel({ do: 'version', press: 'reload' })).toBe('버전 — 새로고침')
})

test('mirror-more T3 시안 단추의 인자와 일이 서로 바뀐다', () => {
  expect(variantsAct(['on'])).toEqual({ do: 'variants', to: 'on' })
  expect(variantsAct(['off'])).toEqual({ do: 'variants', to: 'off' })
  expect(variantsAct(['count', '4'])).toEqual({ do: 'variants', to: 4 })
  for (const bad of [['count', 'x'], ['count', '1'], ['count', '11'], ['count'], [], ['on', 'x'], ['boom']]) expect(variantsAct(bad)).toBeNull()
  expect(variantsArgs('on')).toEqual(['on'])
  expect(variantsArgs('off')).toEqual(['off'])
  expect(variantsArgs(4)).toEqual(['count', '4'])
})

test('mirror-more T4 받은 버전 값의 모양을 확인한다', () => {
  const versions = versionsOf({ now: '0.116.0', latest: '0.117.0' }, { now: '0.20.2', latest: null }, 5)
  const run = { state: 'updated' as const, note: '올림: scv 0.116.0 → 0.117.0' }
  expect(takeVersionWire(JSON.parse(JSON.stringify(versionWire(versions, run))))).toEqual({ versions, run })
  expect(takeVersionWire(JSON.parse(JSON.stringify(versionWire(versions, NO_UPDATE_RUN))))).toEqual({ versions, run: NO_UPDATE_RUN })
  const wire = versionWire(versions, run)
  for (const bad of [undefined, null, 'x', {}, { versions }, { ...wire, run: { state: 'boom', note: null } }, { ...wire, run: { state: 'idle', note: 3 } }, { ...wire, versions: { ...versions, scv: { now: 116, latest: null } } }, { ...wire, versions: { ...versions, panel: 'x' } }, { ...wire, versions: { ...versions, scv: { now: 'x'.repeat(200), latest: null } } }])
    expect(takeVersionWire(bad)).toBeNull()
})

test('mirror-more T5 거울의 시안 줄에 단추가 있고, 누르면 작업 세션으로 일이 간다', async ($, on) => {
  const env = await startViewer($, on)
  await hostSends($, HOST_STATE({}, { hasVariants: true }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const ranBefore = env.runs.length

  expect(await text(ui, /^시안 3개 만들어 고르기 /)).toBe('시안 3개 만들어 고르기  끔')
  expect(await labelOf(ui, 'variants-switch')).toBe('켜기')
  await ui.press({ key: 'variants-switch' })
  expect(actsOf(env)).toEqual(['{"do":"variants","to":"on"}'])
  expect(await text(ui, /^작업 세션에 보냄/)).toBe(WAITING)
  // the working session's answer: its settings as they then stand
  await hostSends($, HOST_STATE({}, { hasVariants: true, settingsText: '{"SCV_ASK_MODE":"all","SCV_VARIANTS":"on"}' }))
  expect(await labelsOf(ui, ['variants-down', 'variants-up', 'variants-switch'])).toEqual(['−', '+', '끄기'])
  await ui.press({ key: 'variants-up' })
  expect(actsOf(env).at(-1)).toBe('{"do":"variants","to":4}')
  await ui.press({ key: 'variants-switch' })
  expect(actsOf(env).at(-1)).toBe('{"do":"variants","to":"off"}')
  // no command ran in this session (only its own address was looked up)
  expect(env.runs.slice(ranBefore).every(one => one.argv[0] === 'sh')).toBe(true)
  await ui.unmount()
})

test('mirror-more T6 거울의 펼친 기어에 밖으로 나갈 때 물어보기 단추가 있고, 누르면 일이 간다', async ($, on) => {
  const env = await startViewer($, on)
  await hostSends($, FLOW_HOST({}, SWITCH_SHOT))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'gear-open-deploy-site' })

  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBe('밖으로 나갈 때 물어보기  켬')
  expect(await labelOf(ui, 'gear-switch-btn-deploy-site')).toBe('끄기')
  await ui.press({ key: 'gear-switch-btn-deploy-site' })
  expect(actsOf(env)).toEqual(['{"do":"gearAsk","name":"deploy-site","to":"none"}'])
  await ui.press({ key: 'gear-open-deploy-site' })
  await ui.press({ key: 'gear-open-deploy-quiet' })
  expect(await labelOf(ui, 'gear-switch-btn-deploy-quiet')).toBe('켜기')
  await ui.press({ key: 'gear-switch-btn-deploy-quiet' })
  expect(actsOf(env).at(-1)).toBe('{"do":"gearAsk","name":"deploy-quiet","to":"ask"}')
  expect(env.gearCalls).toHaveLength(0)
  await ui.unmount()
})

test('mirror-more T7 거울에 작업 세션의 버전 줄이 있고, 단추 둘이 일을 보낸다', async ($, on) => {
  const env = await startViewer($, on)
  await hostSends($, HOST_STATE({ version: HOST_VERSION() }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const ranBefore = env.runs.length
  const drawn = await drawnText($)

  expect(drawn).toContain(VERSION_LABEL)
  expect(drawn).toContain('scv 0.116.0 · panel 0.20.2')
  expect(drawn.indexOf(VERSION_LABEL)).toBeLessThan(drawn.indexOf('["폴더"]'))
  expect(await labelsOf(ui, ['version-update', 'version-reload'])).toEqual(['업데이트', '↻'])
  // nothing newer: the dimmed button looks the newest versions up, there
  await ui.press({ key: 'version-update' })
  await ui.press({ key: 'version-reload' })
  expect(actsOf(env)).toEqual(['{"do":"version","press":"check"}', '{"do":"version","press":"reload"}'])
  // a newer release there: the button updates the working session
  await hostSends($, HOST_STATE({ version: HOST_VERSION('0.117.0') }))
  expect(await drawnText($)).toContain('scv 0.116.0 → 0.117.0 · panel 0.20.2')
  await ui.press({ key: 'version-update' })
  expect(actsOf(env).at(-1)).toBe('{"do":"version","press":"update"}')
  // while it runs there the button says so, and a press sends nothing
  await hostSends($, HOST_STATE({ version: HOST_VERSION('0.117.0', { state: 'updating', note: null }) }))
  expect(await labelOf(ui, 'version-update')).toBe('올리는 중…')
  await ui.press({ key: 'version-update' })
  expect(actsOf(env)).toHaveLength(3)
  // installed there and waiting for its reload: the button sends the reload
  await hostSends($, HOST_STATE({ version: HOST_VERSION('0.117.0', { state: 'updated', note: '올림: scv 0.116.0 → 0.117.0' }) }))
  expect(await text(ui, /^올림/)).toBe('올림: scv 0.116.0 → 0.117.0')
  await ui.press({ key: 'version-update' })
  expect(actsOf(env).at(-1)).toBe('{"do":"version","press":"reload"}')
  // no command ran in this session, and nothing went into its prompt box
  expect(env.runs.slice(ranBefore).every(one => one.argv[0] === 'sh')).toBe(true)
  await ui.unmount()
})

test('mirror-more T8 옛 작업 세션을 비추면 새 단추와 버전 줄이 없다', async ($, on) => {
  const env = await startViewer($, on)
  await hostSends($, FLOW_HOST({ acts: MIRROR_ACTS_SWITCHES - 1, version: HOST_VERSION('0.117.0') }, { ...SWITCH_SHOT, hasVariants: true }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await text(ui, /^시안 3개 만들어 고르기 /)).toBe('시안 3개 만들어 고르기  끔')
  expect(await labelsOf(ui, ['variants-switch', 'version-update', 'version-reload'])).toEqual([undefined, undefined, undefined])
  expect(await drawnText($)).not.toContain(VERSION_LABEL)
  await ui.press({ key: 'gear-open-deploy-site' })
  expect(await text(ui, /^밖으로 나갈 때 물어보기/)).toBe('밖으로 나갈 때 물어보기  켬')
  expect(await has(ui, 'gear-switch-btn-deploy-site')).toBe(false)
  // the controls of the versions before are there as before
  expect(await has(ui, 'ask-mode-switch')).toBe(true)
  expect(actsOf(env)).toHaveLength(0)
  await ui.unmount()
})

test('mirror-more T9a 작업 세션은 거울에서 온 시안 고르기를 제 단추와 같은 명령으로 한다', async ($, on) => {
  const kit = variantsKit(on, '{}')
  await start($)
  await $.session.receive(hello())
  const ran = () => kit.runs.filter(one => one.argv[1]?.endsWith('/variants.sh')).map(one => one.argv.slice(2))

  await actFrom($, { do: 'variants', to: 'on' })
  await settle()
  expect(ran()).toEqual([['on']])
  expect(await drawnText($)).toContain('거울에서: 시안 고르기 → 켬')
  await actFrom($, { do: 'variants', to: 4 })
  await settle()
  expect(ran()).toEqual([['on'], ['count', '4']])
  // a count no button could send is dropped before anything runs
  await actFrom($, { do: 'variants', to: 99 })
  await settle()
  expect(ran()).toHaveLength(2)
})

test('mirror-more T9b 작업 세션은 거울에서 온 기어의 묻기 바꾸기를 제 단추와 같은 명령으로 하고, 목록에 없는 기어는 하지 않는다', async ($, on) => {
  const kit = switchKit(on)
  await start($)
  await $.session.receive(hello())

  await actFrom($, { do: 'gearAsk', name: 'deploy-site', to: 'none' })
  await settle()
  expect(kit.gearCalls).toEqual(['run set-confirm deploy-site none'])
  expect(await drawnText($)).toContain('거울에서: 기어 묻기 → 끔 — deploy-site')
  await actFrom($, { do: 'gearAsk', name: 'not-a-gear-here', to: 'none' })
  await settle()
  expect(kit.gearCalls).toHaveLength(1)
})

test('mirror-more T9c · T10 작업 세션은 상태에 버전을 싣고, 거울에서 온 새 판 확인 · 새로고침 · 업데이트를 제 단추와 같은 길로 한다', async ($, on) => {
  const kit = versionKit(on, { scvLatest: '0.113.0', more: 'RESULT: scv updated 0.112.0 -> 0.113.0 [user]\n' })
  await start($)
  await settle()
  await $.session.receive(hello())
  expect(lastSent(kit).acts).toBe(MIRROR_ACTS)
  expect(lastSent(kit).version.versions.scv).toEqual({ now: '0.112.0', latest: '0.113.0' })
  expect(lastSent(kit).version.versions.panel).toEqual({ now: '0.12.0', latest: '0.12.0' })
  expect(lastSent(kit).version.run).toEqual({ state: 'idle', note: null })

  const checksBefore = kit.checks().length
  await actFrom($, { do: 'version', press: 'check' })
  await settle()
  expect(kit.checks().length).toBeGreaterThan(checksBefore)
  await actFrom($, { do: 'version', press: 'reload' })
  await settle()
  expect(kit.commands).toEqual(['reload-plugins'])
  expect(await drawnText($)).toContain('거울에서: 버전 — 새로고침')
  await actFrom($, { do: 'version', press: 'update' })
  await settle()
  expect(kit.updates().map(one => one.argv)).toEqual([updateArgv(CORE_DIR)])
  expect(kit.commands).toEqual(['reload-plugins', 'reload-plugins'])
  // what came of it reaches the viewer without waiting for the next timer pass
  expect(lastSent(kit).version.run.note).toBe('올림: scv 0.112.0 → 0.113.0')
  // an act of a press no button has is dropped
  await actFrom($, { do: 'version', press: 'boom' })
  await settle()
  expect(kit.updates()).toHaveLength(1)
})

// ── after pane 0.21.0: the plan the pane says is worked on is the one worked on; the picker in the order plans were made ──
import { createdAtOf, createdTimes, hasMovedPlan, pickerState, viewSlugOf, withWorkStatus } from './model'

const dated = (file: { planText: string; testsText: string }, day: string) => ({ ...file, planText: file.planText.replace('\nstatus:', `\ncreated_at: ${day}\nstatus:`) })
const INDEX_ROW = (at: string, title: string, verdict = 'adopted') => ['decision', 'key', 'scv/DECISIONS.md', '1', '2', at, `[${verdict}] ${title}`].join('\t')

test('current-plan T1 띠는 상태 글이 계획만인 계획의 신호도 센다 — 멈춤 · 끝남 · 없는 계획의 신호는 세지 않는다', () => {
  const plans = parsePlans([
    { slug: 'a', ...plan({ title: '진행 중인 일', status: 'in_progress', steps: ['x', 'y'] }) },
    { slug: 'p', ...plan({ title: '계획만인 일', status: 'planned', steps: ['x', 'y', 'z'] }) },
    { slug: 'd', ...plan({ title: '멈춘 일', status: 'paused', steps: ['x'] }) },
    { slug: 'f', ...plan({ title: '끝난 일', status: 'done', steps: ['x'] }) },
  ])
  expect(currentPlanOf(plans, [sig(1, 'doing', 100, '', 'a'), sig(1, 'done', 200, '', 'p'), sig(2, 'doing', 300, '', 'p')])).toEqual({ slug: 'p', title: '계획만인 일', step: 2, at: 300 })
  for (const slug of ['d', 'f', 'gone']) expect(currentPlanOf(plans, [sig(1, 'doing', 100, '', 'a'), sig(1, 'doing', 900, '', slug)])?.slug).toBe('a')
})

test('current-plan T2 진행된 계획만 계획은 진행 중으로 다룬다 — 파일의 글은 그대로다', () => {
  const plans = parsePlans([
    { slug: 'p1', ...plan({ title: '신호가 온 일', status: 'planned', steps: ['x', 'y'] }) },
    { slug: 'p2', ...plan({ title: '손대지 않은 일', status: 'planned', steps: ['x'] }) },
    { slug: 'p3', ...plan({ title: '표시가 있는 일', status: 'planned', steps: ['[x] x', 'y'] }) },
    { slug: 'd', ...plan({ title: '멈춘 일', status: 'paused', steps: ['x'] }) },
  ])
  const after = withWorkStatus(plans, [sig(1, 'doing', 100, '', 'p1'), sig(1, 'doing', 100, '', 'd')])
  expect(['p1', 'p2', 'p3', 'd'].map(slug => after.find(one => one.slug === slug)?.status)).toEqual(['in_progress', 'planned', 'in_progress', 'paused'])
  expect(plans.find(one => one.slug === 'p1')?.status).toBe('planned')
  expect(withWorkStatus(plans, [])).toHaveLength(4)
})

test('current-plan T3 화면에 볼 계획 — 고른 것, 없으면 작업 세션이 보는 것, 없으면 하는 계획. 하는 계획이 바뀌면 고른 것을 놓는다', () => {
  const none = { chosen: null, hostInView: null, current: null }
  expect(viewSlugOf({ ...none, current: 'c' })).toBe('c')
  expect(viewSlugOf({ ...none, chosen: 'x', current: 'c' })).toBe('x')
  expect(viewSlugOf({ ...none, chosen: 'x' })).toBe('x')
  // a mirror with no pick of its own shows what the working session has in view
  expect(viewSlugOf({ ...none, hostInView: 'h', current: 'c' })).toBe('h')
  expect(viewSlugOf({ ...none, chosen: 'x', hostInView: 'h', current: 'c' })).toBe('x')
  expect(viewSlugOf(none)).toBeNull()
  // the work moves to another plan: yes. The same plan again, or no plan after: no
  expect(hasMovedPlan('c', 'd')).toBe(true)
  expect(hasMovedPlan(null, 'c')).toBe(true)
  expect(hasMovedPlan('c', 'c')).toBe(false)
  expect(hasMovedPlan('c', null)).toBe(false)
  expect(hasMovedPlan(null, null)).toBe(false)
})

test('current-plan T4 만든 시점 — 승인 시각, 없으면 만든 날, 그것도 없으면 폴더 이름의 날', () => {
  const index = [INDEX_ROW('2026-12-03 15:08', '거울 단추'), INDEX_ROW('2026-12-03 16:00', '거울 단추'), INDEX_ROW('2026-12-03 09:10', '다른 일'), INDEX_ROW('2026-12-03 11:00', '버린 일', 'archived'), 'decision\tbroken', ''].join('\n')
  const times = createdTimes(index)
  expect([...times]).toEqual([
    ['거울 단추', '2026-12-03 15:08'],
    ['다른 일', '2026-12-03 09:10'],
  ])
  expect(createdTimes(null).size).toBe(0)
  const text = (title: string, day?: string) => `---\ntitle: ${title}\n${day ? `created_at: ${day}\n` : ''}status: planned\n---\n`
  expect(createdAtOf(text('거울 단추', '2026-12-03'), '20261203-x', times)).toBe('2026-12-03 15:08')
  expect(createdAtOf(text('표에 없는 일', '2026-12-03'), '20261203-y', times)).toBe('2026-12-03 00:00')
  expect(createdAtOf(text('날이 없는 일'), '20261201-z', times)).toBe('2026-12-01 00:00')
  expect(createdAtOf(text('아무것도 없는 일'), 'plain', times)).toBe('')
  // an approval of another day belongs to another plan of that title: the plan's own day stands
  expect(createdAtOf(text('다른 일', '2026-11-20'), '20261120-w', times)).toBe('2026-11-20 00:00')
})

test('current-plan T5 목록 — 열린 계획 위 · 끝난 계획 아래, 각각 새 것부터, 줄 맨 앞에 상태', () => {
  const file = (slug: string, title: string, status: string, createdAt: string) => ({ slug, ...plan({ title, status, steps: ['x'] }), createdAt })
  const plans = parsePlans([
    file('old', '오래된 일', 'in_progress', '2026-11-17 00:00'),
    file('fin', '끝난 일', 'done', '2026-11-30 00:00'),
    file('now', '지금 하는 일', 'in_progress', '2026-12-03 09:10'),
    file('wait', '계획만인 일', 'planned', '2026-12-02 00:00'),
    file('late', '늦게 만든 일', 'testing', '2026-12-03 15:08'),
    file('held', '멈춘 일', 'paused', '2026-12-01 00:00'),
  ])
  expect(pickerOptions(plans, 'now', 'now')).toEqual([
    { value: 'late', label: '[진행중] 12-03 · 늦게 만든 일' },
    { value: 'now', label: '[지금] 12-03 · 지금 하는 일' },
    { value: 'wait', label: '[대기] 12-02 · 계획만인 일' },
    { value: 'held', label: '[대기] 12-01 · 멈춘 일' },
    { value: 'old', label: '[진행중] 11-17 · 오래된 일' },
    { value: 'fin', label: '[완료] 11-30 · 끝난 일' },
  ])
  // with no plan being worked on the order is the same: nothing is lifted to the top
  expect(pickerOptions(plans, 'now', null).map(one => one.value)).toEqual(['late', 'now', 'wait', 'held', 'old', 'fin'])
  const byName = (slug: string) => plans.find(one => one.slug === slug) as (typeof plans)[number]
  expect(['now', 'late', 'wait', 'held', 'fin'].map(slug => pickerState(byName(slug), 'now'))).toEqual(['지금', '진행중', '대기', '대기', '완료'])
  // a plan with no day to read: its state and its name
  expect(pickerOptions(parsePlans([{ slug: 'plain', ...plan({ title: '날 없는 일', status: 'planned', steps: ['x'] }) }]), 'plain', null)).toEqual([{ value: 'plain', label: '[대기] 날 없는 일' }])
})

const CURRENT_FILES = (): Files => ({
  '20261202-other': dated(plan({ title: '어제 하던 일', status: 'in_progress', steps: ['x', 'y', 'z'] }), '2026-12-02'),
  '20261203-story': dated(plan({ title: '오늘 하는 일', status: 'planned', steps: ['a', 'b', 'c', 'd', 'e', 'f'] }), '2026-12-03'),
  '20261117-old': dated(plan({ title: '오래된 일', status: 'in_progress', steps: ['x'] }), '2026-11-17'),
})
// yesterday's plan was reported first; today's work is on the plan whose file still says planned
const workOnPlanned = async ($: Engine, kit: { clock: { at: number } }) => {
  await start($)
  await signal($, 1, 'doing', undefined, '20261202-other')
  kit.clock.at += 60_000
  await signal($, 4, 'done', undefined, '20261203-story')
  await signal($, 5, 'doing', undefined, '20261203-story')
}
const shownPlan = (nodes: readonly Drawn[]) => keyed(nodes, 'Select', 'plan')[0]?.props?.value

test('current-plan T6 · T9 상태 글이 계획만인 계획을 하고 있으면 띠 · 화면 · 상태 줄이 그 계획을 가리킨다', async ($, on) => {
  const kit = engine(on, CURRENT_FILES())
  await workOnPlanned($, kit)
  const drawn = await drawnNodes($)
  const texts = textsOf(drawn)

  expect(texts).toContain('지금 하는 계획 · 오늘 하는 일')
  expect(texts.filter(one => one.startsWith('5단계 · 마지막 신호'))).toHaveLength(1)
  expect(shownPlan(drawn)).toBe('20261203-story')
  expect(texts).toContain('상태: 만드는 중')
  expect(buttons(drawn, 'now-bar-go')).toEqual([])
  // no decision list in this project: the days alone order the list, and every plan has its line
  expect(optionsOf(drawn)).toEqual([
    { value: '20261203-story', label: '[지금] 12-03 · 오늘 하는 일' },
    { value: '20261202-other', label: '[진행중] 12-02 · 어제 하던 일' },
    { value: '20261117-old', label: '[진행중] 11-17 · 오래된 일' },
  ])
})

test('current-plan T7 고른 계획은 남고, 하는 계획이 바뀌면 화면이 따라간다', async ($, on) => {
  const kit = engine(on, CURRENT_FILES())
  await workOnPlanned($, kit)
  await drawnText($)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: '20261117-old' } as never)
  const picked = await drawnNodes($)
  expect(shownPlan(picked)).toBe('20261117-old')
  expect(buttons(picked, 'now-bar-go')).toEqual([['now-bar-go', '이 계획으로 가기']])
  // more work on the same plan: the pick stays
  kit.clock.at += 60_000
  await signal($, 5, 'done', undefined, '20261203-story')
  expect(shownPlan(await drawnNodes($))).toBe('20261117-old')
  // the work moves to another plan: the pane follows it
  kit.clock.at += 60_000
  await signal($, 2, 'doing', undefined, '20261202-other')
  const moved = await drawnNodes($)
  expect(shownPlan(moved)).toBe('20261202-other')
  expect(textsOf(moved)).toContain('지금 하는 계획 · 어제 하던 일')
})

test('current-plan T8 목록의 순서와 줄 — 같은 날은 승인 시각의 새 것부터, 끝난 계획은 아래', async ($, on) => {
  const kit = engine(on, {
    ...CURRENT_FILES(),
    '20261203-late': dated(plan({ title: '늦게 만든 일', status: 'testing', steps: ['x'] }), '2026-12-03'),
    '20261130-fin': dated(plan({ title: '끝난 일', status: 'done', steps: ['[x] x'] }), '2026-11-30'),
  })
  kit.extra['scv/INDEX.tsv'] = [INDEX_ROW('2026-12-03 09:10', '오늘 하는 일'), INDEX_ROW('2026-12-03 15:08', '늦게 만든 일')].join('\n')
  await workOnPlanned($, kit)

  expect(optionsOf(await drawnNodes($))).toEqual([
    { value: '20261203-late', label: '[진행중] 12-03 · 늦게 만든 일' },
    { value: '20261203-story', label: '[지금] 12-03 · 오늘 하는 일' },
    { value: '20261202-other', label: '[진행중] 12-02 · 어제 하던 일' },
    { value: '20261117-old', label: '[진행중] 11-17 · 오래된 일' },
    { value: '20261130-fin', label: '[완료] 11-30 · 끝난 일' },
  ])
})

// ── after pane 0.22.0: the version row follows an SCV update that restarts nothing in this mod ──
import { reloadNoteDone } from './model'

test('version T15 SCV 만 올리고 다시 시작이 없어도 다음 새로 고침에서 새 설치 폴더의 판을 읽는다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const kit = versionKit(on, { isClockMocked: true })
  await start($)
  await settle()
  expect(await drawnText($)).toContain('scv 0.112.0 · panel 0.12.0')
  // the list of installed plugins as it was: a refresh looks no version up again
  const checksBefore = kit.checks().length
  await clock.advance(3000)
  await settle()
  expect(kit.checks()).toHaveLength(checksBefore)

  // SCV alone is updated: the list names a new folder, the old one stays on disk with its old manifest — and nothing
  // starts this mod again (a reload leaves a plugin that did not change as it was)
  const newDir = CORE_DIR.replace('0.102.0', '0.113.0')
  const panelKey = '.claude-plugin/plugin.json'
  const panel = kit.extra[panelKey]!
  delete kit.extra[panelKey]
  kit.extra[`${newDir}/.claude-plugin/plugin.json`] = JSON.stringify({ name: 'scv', version: '0.113.0' })
  kit.extra[panelKey] = panel
  kit.extra['.claude/plugins/installed_plugins.json'] = JSON.stringify({ plugins: { 'scv@scv-claude-code': [{ scope: 'user', installPath: newDir }] } })
  kit.proc.stdout = checkOut('0.113.0', '0.12.0')
  await clock.advance(3000)
  await settle()
  const drawn = await drawnText($)

  expect(drawn).toContain('scv 0.113.0 · panel 0.12.0')
  expect(drawn).not.toContain('scv 0.112.0')
  // nothing newer than what is installed: the button is the dimmed one, and its press asks the new folder's engine
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'version-update' })
  await settle()
  expect(kit.updates()).toEqual([])
  expect(kit.runs.filter(one => one.argv[1]?.endsWith('/scripts/update.sh')).at(-1)?.argv[1]).toBe(`${newDir}/scripts/update.sh`)
  await ui.unmount()
})

test('version T16 입력 칸에 넣어 둔 다시 읽기 명령이 없어지면 알림 글이 지워진다', async ($, on) => {
  const filled = reloadFallback('').line
  // the pure step: only a note that ends with the fill line, and only once the box no longer holds the command
  expect(reloadNoteDone({ state: 'idle', note: filled }, '/reload-plugins')).toBeNull()
  expect(reloadNoteDone({ state: 'idle', note: filled }, '')).toEqual({ state: 'idle', note: null })
  expect(reloadNoteDone({ state: 'updated', note: `올림: scv 0.112.0 → 0.113.0 · ${filled}` }, '다른 글')).toEqual({ state: 'idle', note: '올림: scv 0.112.0 → 0.113.0' })
  expect(reloadNoteDone({ state: 'idle', note: '최신 판입니다 — 방금 확인함' }, '')).toBeNull()
  expect(reloadNoteDone({ state: 'idle', note: null }, '')).toBeNull()
  expect(reloadNoteDone({ state: 'reloading', note: filled }, '')).toBeNull()

  const clock = mock.clock(on, { now: 1_000_000 })
  const kit = versionKit(on, { isClockMocked: true })
  kit.reload.text = REFUSAL
  const box = { text: '' }
  on('prompt.read', () => ({ value: { text: box.text, cursor: box.text.length } }) as never)
  on('prompt.fill', (_, e) => {
    box.text = e.text
    return { isFilled: true } as never
  })
  await start($)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'version-reload' })
  await settle()
  expect(await text(ui, /^입력 칸에/)).toBe(filled)
  // the command is still in the box: the note stays
  await clock.advance(3000)
  await settle()
  expect(await text(ui, /^입력 칸에/)).toBe(filled)
  // the person pressed Enter: the box is empty, the reload ran, and nothing started this mod again
  box.text = ''
  await clock.advance(3000)
  await settle()
  expect(await text(ui, /^입력 칸에/)).toBeUndefined()
  await ui.unmount()
})

// ── after pane 0.22.1: a plan made after the last step signal shows in the band before its first signal ──
import { createdMsOf, freshPlanOf } from './model'

const LOCAL = (h: number, m: number) => new Date(2026, 11, 4, h, m).getTime()

test('fresh-plan T1 만든 시각 — 날만 있으면 시각을 모르고, 제목이 조금 달라도 앞부분과 날이 같으면 승인 시각을 쓴다', () => {
  expect(createdMsOf('2026-12-04 16:13')).toBe(LOCAL(16, 13))
  expect(createdMsOf('2026-12-04 00:00')).toBeNull()
  expect(createdMsOf('')).toBeNull()
  const times = createdTimes(INDEX_ROW('2026-12-04 16:13', '환불 버튼 — 금액 계산, 사유 고르기'))
  const text = (title: string, day: string) => `---\ntitle: ${title}\ncreated_at: ${day}\nstatus: planned\n---\n`
  expect(createdAtOf(text('환불 버튼 — 금액 계산, 사유와 알림 고르기', '2026-12-04'), '20261204-x', times)).toBe('2026-12-04 16:13')
  // another day, or another head: the plan's own day stands
  expect(createdAtOf(text('환불 버튼 — 다른 판', '2026-12-05'), '20261205-x', times)).toBe('2026-12-05 00:00')
  expect(createdAtOf(text('다른 일 — 금액 계산, 사유 고르기', '2026-12-04'), '20261204-y', times)).toBe('2026-12-04 00:00')
})

test('fresh-plan T2 마지막 신호보다 뒤에 만든 열린 계획이 신호 없이 있으면 그 계획이 지금 하는 계획이 된다', () => {
  const file = (slug: string, title: string, status: string, createdAt: string) => ({ slug, ...plan({ title, status, steps: ['x', 'y'] }), createdAt })
  const plans = parsePlans([
    file('old', '주문 목록 빠르게', 'paused', '2026-12-03 09:00'),
    file('new', '환불 버튼', 'planned', '2026-12-04 16:13'),
    file('blind', '시각 모르는 계획', 'planned', '2026-12-04 00:00'),
  ])
  const current = { slug: 'old', title: '주문 목록 빠르게', step: 22, at: LOCAL(16, 5) }
  const now = LOCAL(16, 20)
  expect(freshPlanOf(plans, current, [], now)).toEqual({ slug: 'new', title: '환불 버튼', step: 0, at: LOCAL(16, 13) })
  // made before the last signal, already reported, finished, too old or not yet made: none
  expect(freshPlanOf(plans, { ...current, at: LOCAL(16, 15) }, [], now)).toBeNull()
  expect(freshPlanOf(plans, current, [{ plan: 'new', step: 1, state: 'doing', at: LOCAL(16, 14) }] as never, now)).toBeNull()
  expect(freshPlanOf(parsePlans([file('new', '환불 버튼', 'done', '2026-12-04 16:13')]), current, [], now)).toBeNull()
  expect(freshPlanOf(plans, null, [], LOCAL(16, 13) + 13 * 60 * 60_000)).toBeNull()
  expect(freshPlanOf(plans, current, [], LOCAL(16, 10))).toBeNull()
  // no signal at all yet: a plan made in the last hours is the one
  expect(freshPlanOf(plans, null, [], now)?.slug).toBe('new')
  // the band's line says no signal has come yet
  expect(nowBarOf({ slug: 'new', title: '환불 버튼', step: 0, at: LOCAL(16, 13) }, 'x', now, -new Date(now).getTimezoneOffset())?.line).toBe(`막 만든 계획 — 아직 단계 신호 없음 · 만든 때 ${whenWords(LOCAL(16, 13), now, -new Date(now).getTimezoneOffset())}`)
})

test('fresh-plan T3 창 — 앞 계획의 신호 뒤에 새 계획을 만들면, 신호 전에도 띠 · 화면이 새 계획을 가리킨다', async ($, on) => {
  const files: Files = { '20261203-old': dated(plan({ title: '주문 목록 빠르게', status: 'in_progress', steps: ['a', 'b', 'c'] }), '2026-12-03') }
  const kit = engine(on, files, { at: LOCAL(16, 5) })
  kit.extra['scv/INDEX.tsv'] = [INDEX_ROW('2026-12-03 09:00', '주문 목록 빠르게'), INDEX_ROW('2026-12-04 16:13', '환불 버튼 — 사유 고르기')].join('\n')
  await start($)
  await signal($, 1, 'doing', undefined, '20261203-old')
  expect(textsOf(await drawnNodes($))).toContain('지금 하는 계획 · 주문 목록 빠르게')
  // the new plan is made at 16:13; the work moves to it and no signal has come yet
  files['20261204-new'] = dated(plan({ title: '환불 버튼 — 사유와 알림 고르기', status: 'planned', steps: ['x', 'y'] }), '2026-12-04')
  kit.clock.at = LOCAL(16, 20)
  await start($)
  const drawn = await drawnNodes($)
  expect(textsOf(drawn)).toContain('지금 하는 계획 · 환불 버튼 — 사유와 알림 고르기')
  expect(textsOf(drawn).filter(one => one.startsWith('막 만든 계획 — 아직 단계 신호 없음'))).toHaveLength(1)
  expect(shownPlan(drawn)).toBe('20261204-new')
  // its first signal: the band says the step as before
  await signal($, 1, 'doing', undefined, '20261204-new')
  expect(textsOf(await drawnNodes($)).filter(one => one.startsWith('1단계 · 마지막 신호'))).toHaveLength(1)
})

// ── review material (plan 20261206-wookiya1364-review-flow-replay-gallery): the setting row, and a gallery that ──
// ── gathers pages · evidence · links, publishes itself with the new tool, and rolls over instead of dropping ──
import {
  GALLERY_CODE_ROOM,
  GALLERY_LIMITS,
  GALLERY_TITLE,
  MIRROR_ACTS_REVIEW,
  REVIEW_KEY,
  evidenceFilesOf,
  galleryCanPublish,
  galleryDue,
  galleryFoundIn,
  galleryGetInput,
  galleryListInput,
  galleryName,
  galleryPageFile,
  galleryPrompt,
  galleryRehomed,
  galleryRoll,
  galleryRowsShown,
  galleryShelf,
  publishedName,
  reviewModeOf,
  reviewModeRow,
  reviewSaveArgv,
  saysNoTool,
  shelfCount,
  shelfDue,
  shelfNamed,
  shelfPublished,
  shelfStored,
  shelfTrimmed,
  toolAnswerText,
} from './model'

const REVIEW_KEYS = ['review-off', 'review-flow', 'review-replay']
const REVIEW_NOTES = { off: '검토 자료를 만들지 않습니다.', flow: '만들기 전 흐름 그림만 꼭 만듭니다.', replay: '만들기 전 흐름 그림과 만든 뒤 재생 화면을 둘 다 꼭 만듭니다.' }
// a project whose installed SCV has the review feature (its flow script is there)
const reviewKit = (on: On, settings = '{"SCV_LANG":"korean"}') => {
  const kit = engine(on, {})
  withProject(kit, { settings })
  kit.extra['scripts/flow.sh'] = '#!/usr/bin/env bash\n'

  return kit
}
type Found = { props?: Record<string, unknown> } | undefined
const pressedOf = async (ui: { find: (q: { type: 'Button'; key: string }) => Promise<unknown> }, keys: readonly string[]) =>
  Promise.all(keys.map(async key => ((await ui.find({ type: 'Button', key })) as Found)?.props?.variant === 'primary'))

test('review T15a 순수함수 — 설정 글에서 검토 자료의 값을 읽고, 세 단추와 고른 값의 한 줄을 낸다', () => {
  // absent, unknown and unreadable are all the default: replay
  for (const text of [null, undefined, '', '{}', 'x', '{"SCV_REVIEW_VISUAL":"always"}', '{"SCV_REVIEW_VISUAL":3}']) expect(reviewModeOf(text)).toBe('replay')
  expect(reviewModeOf('{"SCV_REVIEW_VISUAL":"flow"}')).toBe('flow')
  expect(reviewModeOf('{"SCV_REVIEW_VISUAL":" OFF "}')).toBe('off')
  expect(reviewModeOf('{"SCV_REVIEW_VISUAL":"replay"}')).toBe('replay')
  expect(REVIEW_KEY).toBe('SCV_REVIEW_VISUAL')

  const row = reviewModeRow('{"SCV_REVIEW_VISUAL":"flow"}')
  expect(row.title).toBe('검토 자료')
  expect(row.buttons.map(one => [one.key, one.label, one.isPressed])).toEqual([['review-off', '끔', false], ['review-flow', '흐름 그림', true], ['review-replay', '흐름 그림 + 재생', false]])
  expect(row.note).toBe(REVIEW_NOTES.flow)
  expect(reviewModeRow(null).buttons.filter(one => one.isPressed).map(one => one.to)).toEqual(['replay'])
  expect(reviewModeRow(null).note).toBe(REVIEW_NOTES.replay)
  expect(reviewModeRow('{"SCV_REVIEW_VISUAL":"off"}').note).toBe(REVIEW_NOTES.off)
  // the write is SCV's own settings command, one key
  expect(reviewSaveArgv('/core', 'off')).toEqual(['bash', '/core/scripts/settings-set.sh', 'SCV_REVIEW_VISUAL=off'])
  // the act a viewer sends, and what the working session writes of it
  expect(parseAct('{"do":"reviewMode","to":"flow","x":1}')).toEqual({ do: 'reviewMode', to: 'flow' })
  for (const bad of ['{"do":"reviewMode"}', '{"do":"reviewMode","to":"always"}', '{"do":"reviewMode","to":1}']) expect(parseAct(bad)).toBeNull()
  expect((['off', 'flow', 'replay'] as const).map(to => actLabel({ do: 'reviewMode', to }))).toEqual(['검토 자료 → 끔', '검토 자료 → 흐름 그림', '검토 자료 → 흐름 그림 + 재생'])
  expect(MIRROR_ACTS).toBeGreaterThanOrEqual(MIRROR_ACTS_REVIEW)
})

test('review T15b 설정 칸에 검토 자료의 세 단추가 있고 고른 값이 눌린 모양이다 — 누르면 본체의 설정 쓰기가 그 값으로 불리고 칸이 바뀐다', async ($, on) => {
  const kit = reviewKit(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // no value in the settings: 흐름 그림 + 재생 is the pressed one
  expect(await text(ui, /^검토 자료$/)).toBe('검토 자료')
  expect(await labelsOf(ui, REVIEW_KEYS)).toEqual(['끔', '흐름 그림', '흐름 그림 + 재생'])
  expect(await pressedOf(ui, REVIEW_KEYS)).toEqual([false, false, true])
  expect(await text(ui, /^만들기 전 /)).toBe(REVIEW_NOTES.replay)

  await ui.press({ key: 'review-flow' })
  expect(kit.runs.at(-1)?.argv).toEqual(['bash', `${CORE_DIR}/scripts/settings-set.sh`, 'SCV_REVIEW_VISUAL=flow'])
  expect(kit.runs.at(-1)?.cwd).toBe('/work')
  expect(await pressedOf(ui, REVIEW_KEYS)).toEqual([false, true, false])
  expect(await text(ui, /^만들기 전 /)).toBe(REVIEW_NOTES.flow)
  // a press on the value already chosen writes nothing
  const ranBefore = kit.runs.length
  await ui.press({ key: 'review-flow' })
  expect(kit.runs).toHaveLength(ranBefore)

  await ui.press({ key: 'review-off' })
  expect(kit.runs.at(-1)?.argv.at(-1)).toBe('SCV_REVIEW_VISUAL=off')
  expect(await pressedOf(ui, REVIEW_KEYS)).toEqual([true, false, false])
  expect(await text(ui, /^검토 자료를 /)).toBe(REVIEW_NOTES.off)

  // the command fails: the row stays as the file says, and one line says so
  kit.procEnd.exitCode = 1
  await ui.press({ key: 'review-replay' })
  expect(await pressedOf(ui, REVIEW_KEYS)).toEqual([true, false, false])
  expect(await text(ui, /^설정을 바꾸지 못함$/)).toBe('설정을 바꾸지 못함')
  await ui.unmount()
})

test('review T15c 설정 글이 flow · off 면 그 값이 눌려 있고, 검토 기능이 없는 SCV 에서는 줄이 없다', async ($, on) => {
  const kit = reviewKit(on, '{"SCV_REVIEW_VISUAL":"flow"}')
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await pressedOf(ui, REVIEW_KEYS)).toEqual([false, true, false])
  kit.extra['scv/scv_settings.json'] = '{"SCV_REVIEW_VISUAL":"off"}'
  await start($)
  expect(await pressedOf(ui, REVIEW_KEYS)).toEqual([true, false, false])
  // an SCV from before the review feature: no row at all, so no button that would do nothing
  delete kit.extra['scripts/flow.sh']
  await start($)
  expect(await text(ui, /^검토 자료$/)).toBeUndefined()
  expect(await has(ui, 'review-off')).toBe(false)
  await ui.unmount()
})

test('review T15d 보는 세션(거울)에도 같은 줄이 있고, 누르면 작업 세션으로 일이 간다 — 그 일을 받는다고 말한 작업 세션일 때만 단추가 있다', async ($, on) => {
  const env = await startViewer($, on)
  const shot = { hasReview: true, settingsText: '{"SCV_ASK_MODE":"all","SCV_REVIEW_VISUAL":"flow"}' }
  await hostSends($, HOST_STATE({}, shot))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const ranBefore = env.runs.length
  expect(await text(ui, /^검토 자료$/)).toBe('검토 자료')
  expect(await labelsOf(ui, REVIEW_KEYS)).toEqual(['끔', '흐름 그림', '흐름 그림 + 재생'])
  expect(await pressedOf(ui, REVIEW_KEYS)).toEqual([false, true, false])
  expect(await text(ui, /^만들기 전 /)).toBe(REVIEW_NOTES.flow)
  await ui.press({ key: 'review-replay' })
  expect(actsOf(env)).toEqual(['{"do":"reviewMode","to":"replay"}'])
  expect(await text(ui, /^작업 세션에 보냄/)).toBe(WAITING)
  // the value already chosen there sends nothing
  await ui.press({ key: 'review-flow' })
  expect(actsOf(env)).toHaveLength(1)
  // no settings command ran in this session
  expect(env.runs.slice(ranBefore).every(one => one.argv[0] === 'sh')).toBe(true)
  // the working session's answer: its settings as they then stand
  await hostSends($, HOST_STATE({}, { ...shot, settingsText: '{"SCV_ASK_MODE":"all","SCV_REVIEW_VISUAL":"replay"}' }))
  expect(await pressedOf(ui, REVIEW_KEYS)).toEqual([false, false, true])
  // a working session from before the act: the row says the value, with no button
  await hostSends($, HOST_STATE({ acts: MIRROR_ACTS_REVIEW - 1 }, shot))
  expect(await text(ui, /^검토 자료$/)).toBe('검토 자료')
  expect(await has(ui, 'review-flow')).toBe(false)
  expect(await text(ui, /^흐름 그림$/)).toBe('흐름 그림')
  await ui.unmount()
})

test('review T15e 작업 세션은 거울의 누름을 자기 단추와 같은 길로 한다 — 설정 쓰기가 그 값으로 불리고 바뀐 설정이 거울로 간다', async ($, on) => {
  const kit = reviewKit(on)
  await start($)
  await $.session.receive(hello())
  expect(lastSent(kit).acts).toBe(MIRROR_ACTS)
  expect(lastSent(kit).snapshot.hasReview).toBe(true)
  const got = await actFrom($, { do: 'reviewMode', to: 'off' })
  expect(got.consumed).toBe('scv mirror act')
  // the settings writes among what ran (the refresh after it runs other commands of its own)
  const saves = () => kit.runs.map(one => one.argv).filter(argv => String(argv[1]).endsWith('/scripts/settings-set.sh'))
  expect(saves()).toEqual([['bash', `${CORE_DIR}/scripts/settings-set.sh`, 'SCV_REVIEW_VISUAL=off']])
  expect(reviewModeOf(lastSent(kit).snapshot.settingsText)).toBe('off')
  // the same value again writes nothing
  await actFrom($, { do: 'reviewMode', to: 'off' })
  expect(saves()).toHaveLength(1)
})

test('review T15f 영어 · 일본어를 고르면 검토 자료 줄에 한글이 남지 않는다', async ($, on) => {
  reviewKit(on, '{"SCV_LANG":"english","SCV_REVIEW_VISUAL":"flow"}')
  await start($)
  const drawn = await drawnText($)
  for (const said of ['Review material', 'off', 'Flow chart', 'Flow chart + replay', 'Only the flow chart before building is always made.']) expect(drawn).toContain(`"${said}"`)
  expect(koreanLeft(drawn).filter(one => /검토|흐름|재생|끔|만들/.test(one))).toEqual([])
  const en = toLang(PACKS.english ?? null)
  const ja = toLang(PACKS.japanese ?? null)
  for (const note of Object.values(REVIEW_NOTES)) {
    expect(en(note)).not.toMatch(/[가-힣]/)
    expect(ja(note)).not.toMatch(/[가-힣]/)
  }
  expect(en('검토 자료 → 흐름 그림 + 재생')).toBe('Review material → Flow chart + replay')
  expect(ja('검토 자료 → 끔')).not.toMatch(/[가-힣]/)
  expect(['가득 참', '지금 쌓이는 곳', '옛 주소', 'SCV 갤러리-demo-20261206-v1'].map(en)).toEqual(['full', 'filling now', 'old address', 'SCV Gallery-demo-20261206-v1'])
  for (const said of ['가득 참', '지금 쌓이는 곳', '옛 주소', 'SCV 갤러리-demo-20261206-v1', '갤러리 페이지를 Claude 에게 올려 달라고 했습니다(자료 3개).', '이 세션에는 아티팩트를 올리는 도구가 없습니다.']) {
    expect(en(said)).not.toMatch(/[가-힣]/)
    expect(ja(said)).not.toMatch(/[가-힣]/)
  }
})

// ── T16: what the gallery gathers ──

const PAGE_SAID = (over: Record<string, unknown> = {}) => JSON.stringify({ slug: 'r-slug', version: '1796523513-2b58', url: 'https://claude.ai/artifact/r-1', title: '주간 보고서', read: 'owner', ...over })

test('review T16a 갤러리가 모으는 것 — 보낸 html 은 페이지, 단계 신호 · 질문 카드의 증거 파일, Claude 가 올린 아티팩트의 주소', () => {
  // (a) an html file sent to the person is a page
  expect(['flow.html', 'x/REPLAY.HTM', 'a.pdf'].map(mediaKindOf)).toEqual(['page', 'page', null])
  expect(galleryItemsOf(SEND_TOOL, { files: ['out/flow.html', 'a.png'], caption: '흐름' }, 5, '/demo').map(one => [one.kind, one.title, one.kind === 'picture' || one.kind === 'link' ? '' : one.path])).toEqual([
    ['page', '흐름 · flow.html', '/demo/out/flow.html'],
    ['image', '흐름 · a.png', '/demo/a.png'],
  ])
  // (b) evidence of a step signal and of a question card: pictures, videos and pages — a path is under the project,
  // the same file named twice is one item, and a file a person does not look at is none
  const step = galleryItemsOf(STEP_TOOL, { plan: 'p', step: 3, state: 'done', evidence: ['evidence/shot.png', 'evidence/replay.html', 'core/x.sh', 'evidence/shot.png', '/demo/run.mp4', 'report.pdf'], caption: '재생 화면을 만든다' }, 6, '/demo')
  expect(step.map(one => [one.kind, one.key, one.title])).toEqual([
    ['image', 'f:/demo/evidence/shot.png', '재생 화면을 만든다 · shot.png'],
    ['page', 'f:/demo/evidence/replay.html', '재생 화면을 만든다 · replay.html'],
    ['video', 'f:/demo/run.mp4', '재생 화면을 만든다 · run.mp4'],
  ])
  expect(galleryItemsOf(CARD_TOOL, { goal: '흐름을 확인받는다', evidence: ['evidence/flow.html'] }, 7, '/demo').map(one => [one.kind, one.key, one.title])).toEqual([['page', 'f:/demo/evidence/flow.html', 'flow.html']])
  expect(evidenceFilesOf('Bash', { evidence: ['a.png'] })).toEqual([])
  expect(galleryItemsOf(STEP_TOOL, { plan: 'p', step: 1, state: 'doing' }, 1, '/demo')).toEqual([])
  // the same file sent and named as evidence is one thing: the same key
  expect(galleryItemsOf(SEND_TOOL, { files: ['evidence/flow.html'] }, 8, '/demo')[0]?.key).toBe('f:/demo/evidence/flow.html')

  // (c) an artifact Claude itself published: its address, titled as the answer says
  const report = { files: [{ as: 'index.html', path: '/demo/report.html' }], title: '보고서' }
  expect(galleryItemsOf(PUBLISH_TOOL, report, 9, '/demo', PAGE_SAID())).toEqual([{ kind: 'link', key: 'l:https://claude.ai/artifact/r-1', title: '주간 보고서', at: 9, url: 'https://claude.ai/artifact/r-1' }])
  for (const tool of ['mcp__claude-artifacts__publish_version', 'mcp__claude-artifacts__edit_version']) expect(galleryItemsOf(tool, { slug: 'r-slug', base_version: 'v1' }, 9, '/demo', PAGE_SAID()).map(one => one.kind)).toEqual(['link'])
  // no title in the answer: the call's own, then the address
  expect(galleryItemsOf(PUBLISH_TOOL, report, 9, '/demo', PAGE_SAID({ title: undefined }))[0]?.title).toBe('보고서')
  expect(galleryItemsOf(PUBLISH_TOOL, { files: report.files }, 9, '/demo', PAGE_SAID({ title: undefined }))[0]?.title).toBe('https://claude.ai/artifact/r-1')
  // not a link: an answer with no address, a read of an artifact, any other tool — and the gallery's own page
  expect(galleryItemsOf(PUBLISH_TOOL, report, 9, '/demo', 'Conflict: base_version is not live')).toEqual([])
  expect(galleryItemsOf(PUBLISH_TOOL, report, 9, '/demo')).toEqual([])
  expect(galleryItemsOf(ARTIFACT_GET_TOOL, { slug: 'r-slug' }, 9, '/demo', PAGE_SAID())).toEqual([])
  expect(galleryItemsOf('Bash', { command: 'x' }, 9, '/demo', PAGE_SAID())).toEqual([])
  for (const page of ['/demo/scv/.gallery/index.html', '/demo/scv/.gallery/closed-2/index.html'])
    expect(galleryItemsOf(PUBLISH_TOOL, { files: [{ as: 'index.html', path: page }, { as: 'media/0-a.png', path: '/demo/a.png' }], title: 'SCV 갤러리-demo-20261206-v1' }, 9, '/demo', PAGE_SAID())).toEqual([])

  // the answer's shapes: its JSON as it is, inside a tool result's content blocks, inside other words; else a bare address
  const said = { slug: 'r-slug', version: '1796523513-2b58', url: 'https://claude.ai/artifact/r-1', title: '주간 보고서' }
  expect(artifactSaid(PAGE_SAID())).toEqual(said)
  expect(artifactSaid(JSON.stringify({ content: [{ type: 'text', text: PAGE_SAID() }], isError: false }))).toEqual(said)
  expect(artifactSaid(JSON.stringify([{ type: 'text', text: PAGE_SAID() }]))).toEqual(said)
  expect(artifactSaid(`Published. ${PAGE_SAID()} Done.`)).toEqual(said)
  expect(artifactSaid('Published at https://claude.ai/artifact/abc (Version 4)')).toEqual({ url: 'https://claude.ai/artifact/abc' })
  expect(artifactSaid('nothing here')).toEqual({})
  expect(artifactSaid(JSON.stringify({ url: 'http://claude.ai/artifact/x', slug: 's' }))).toEqual({ slug: 's' })

  // the same link published again is one item, the newest; a link that is one of the shelf's own pages is no item
  const where = { project: 'demo', offsetMinutes: 0 }
  const link = (at: number) => galleryItemsOf(PUBLISH_TOOL, report, at, '/demo', PAGE_SAID())
  const twice = galleryRoll(galleryRoll(NO_SHELF, link(10), 10, where), link(20), 20, where)
  expect(twice.now.items.map(one => [one.kind, one.at])).toEqual([['link', 20]])
  const own = galleryRoll({ now: { items: [], url: 'https://claude.ai/artifact/r-1' }, closed: [] }, link(30), 30, where)
  expect(own.now.items).toEqual([])
  // a stored link is read back; one with an address that is not https is dropped
  expect(parseGallery({ items: [...link(10), { kind: 'link', key: 'l:x', title: 't', at: 1, url: 'javascript:alert(1)' }, ...step] }).items.map(one => one.kind)).toEqual(['link', 'image', 'page', 'video'])
})

test('review T16b 갤러리 페이지 — 페이지 카드는 틀 안에 그 파일을 열고, 주소 카드는 그 주소로 가는 링크다. 있던 종류는 전과 같다', () => {
  const flow = sentFile('out/flow.html', GALLERY_NOW - GAL_HOUR, '흐름 그림')
  const film = sentFile('out/motion.mp4', GALLERY_NOW - 2 * GAL_HOUR, '창 움직임')
  const sound = sentFile('out/notice.wav', GALLERY_NOW - 3 * GAL_HOUR, '알림 소리')
  const shot = sentFile('out/shot.png', GALLERY_NOW - 4 * GAL_HOUR)
  const link = galleryItemsOf(PUBLISH_TOOL, { title: '보고서' }, GALLERY_NOW - 5 * GAL_HOUR, '/work', PAGE_SAID())[0] as GalleryItem
  const kept: Gallery = { ...galleryOf(link, shot, sound, film, flow, galPicture('step_pick', GALLERY_NOW)), name: 'SCV 갤러리-demo-20261202-v1' }
  const publish = galleryPublishFiles(kept, { '/work/out/flow.html': 10, '/work/out/motion.mp4': 10, '/work/out/notice.wav': 10, '/work/out/shot.png': 10 })
  const page = galleryPage(kept, publish, GALLERY_NOW, 0)

  // a whole document under the gallery's own name
  expect(page.startsWith('<!DOCTYPE html>\n')).toBe(true)
  expect(page).toContain('<title>SCV 갤러리-demo-20261202-v1</title>')
  expect(page).toContain('<h1>SCV 갤러리-demo-20261202-v1</h1>')
  expect(page).toContain('자료 6개')
  for (const chip of ['>전체<', '>그림 2<', '>영상 1<', '>소리 1<', '>페이지 1<', '>링크 1<']) expect(page).toContain(chip)
  expect(page.indexOf('>소리 1<')).toBeLessThan(page.indexOf('>페이지 1<'))
  expect(page.indexOf('>페이지 1<')).toBeLessThan(page.indexOf('>링크 1<'))
  expect(page.match(/class="card"/g)).toHaveLength(6)
  // a page goes up beside the gallery's page and is opened from its own file, in a frame that runs scripts only
  expect(publish.files).toMatchObject({ 'media/4-flow.html': '/work/out/flow.html' })
  expect(page).toContain('"k":"page","t":"흐름 그림","m":"페이지 · 09:02","s":"media/4-flow.html"')
  expect(page).toContain('<button type="button" class="card" data-group="page" data-i="1">')
  expect(page).toContain('el=document.createElement("iframe");el.className="page";el.setAttribute("sandbox","allow-scripts")')
  expect(page).toContain('el.src=it.s')
  // a link is a plain link to the address: nothing of it goes up as a file, and a press on it opens no viewer
  expect(page).toContain('<a class="card" data-group="link" href="https://claude.ai/artifact/r-1" rel="noopener noreferrer">')
  expect(page).toContain('<span class="meta">링크 · 05:02</span>')
  expect(Object.keys(publish.files).some(name => name.includes('artifact'))).toBe(false)
  expect(Object.keys(publish.skipped)).toEqual([])
  expect(page).toContain('if(card.hasAttribute("href"))return;')
  // each kind has its own colour, in both looks
  for (const token of ['--page:#1f6fb8', '--link:#a93a72', '--page:#7fb8ee', '--link:#ef9cc4', '.thumb.page{', '.thumb.link{']) expect(page).toContain(token)
  // the kinds from before are as they were
  expect(page).toContain('"s":"media/3-motion.mp4"')
  expect(page).toContain('<img src="media/1-shot.png"')
  expect(page).toContain('<span class="meta">영상 · 08:02</span>')
  expect(page).not.toContain('/work/')
  expect(page.slice(0, page.indexOf('<script'))).not.toMatch(/<\/?(html|head|body)[ >]/)
  // a page file that is gone says so on its card's view
  expect(galleryPage(galleryOf(flow), galleryPublishFiles(galleryOf(flow), {}), GALLERY_NOW, 0)).toContain('"k":"page","t":"흐름 그림","m":"페이지 · 09:02","x":"파일 없음')
})

test('review T16c 창 — 단계 신호 · 질문 카드의 증거와 Claude 가 올린 아티팩트의 주소가 갤러리에 쌓인다. 같은 파일은 한 번만 남는다', async ($, on) => {
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: MIXED }) })
  evidenceFiles(on, {
    '/work/shot.png': { base64: 'iVBORw0KGgo=', mtimeMs: 1_200_000 },
    '/work/evidence/replay.html': { text: '<h1>재생</h1>', mtimeMs: 1_200_000 },
    '/work/evidence/flow.html': { text: '<h1>흐름</h1>', mtimeMs: 1_200_000 },
    '/work/src/a.ts': { text: 'export {}', mtimeMs: 1_200_000 },
  })
  artifactBy(on)
  await start($)
  await doingWith($, 2)
  kit.clock.at = 1_300_000
  // a signal that is refused gathers nothing
  expect((await doneWith($, 2, { evidence: ['shot.png', 'src/a.ts'] })).deny).toBeDefined()
  expect(galleryIn(kit).items).toEqual([])
  expect((await doneWith($, 2, { evidence: ['shot.png', 'evidence/replay.html'], output: '통과 21 · 실패 0' })).deny).toBeUndefined()
  expect(galleryIn(kit).items.map(one => [one.kind, one.title, one.at])).toEqual([['image', '화면 그리기 · shot.png', 1_300_000], ['page', '화면 그리기 · replay.html', 1_300_000]])
  // the card tool: the files it took, not the one it left out
  kit.clock.at = 1_400_000
  await $.tool.call({ tool: CARD_TOOL, goal: '흐름을 확인받는다', evidence: ['evidence/flow.html', 'src/a.ts', 'shot.png'] } as never)
  expect(galleryIn(kit).items.map(one => [one.kind, one.title, one.at])).toEqual([
    ['page', '화면 그리기 · replay.html', 1_300_000],
    ['page', '흐름을 확인받는다 · flow.html', 1_400_000],
    ['image', '흐름을 확인받는다 · shot.png', 1_400_000],
  ])
  // an artifact Claude published: its address is kept, once — published again it is the newest
  kit.clock.at = 1_500_000
  await $.tool.call({ tool: PUBLISH_TOOL, files: [{ as: 'index.html', path: '/work/report.html' }], title: '주간 보고서' } as never)
  kit.clock.at = 1_600_000
  await $.tool.call({ tool: 'mcp__claude-artifacts__edit_version', slug: 'other-9', base_version: 'other-9@1', edits: [] } as never)
  const kept = galleryIn(kit)
  expect(kept.items.map(one => one.kind)).toEqual(['page', 'page', 'image', 'link'])
  expect(kept.items.at(-1)).toEqual({ kind: 'link', key: 'l:https://claude.ai/artifact/other-9', title: '보고서', at: 1_600_000, url: 'https://claude.ai/artifact/other-9' })
  expect(kept.url).toBeUndefined()
  expect(await drawnText($)).toContain('갤러리 · 4')
})

// ── T17: the mod publishes by itself with the new tool ──

const NAME_1 = 'SCV 갤러리-work-19700101-v1'
const publishKit = async ($: Engine, on: On) => {
  const kit = nowEngine(on)
  withProject(kit)
  const submitted = submittedBy(on)
  const writes = writesBy(on)
  const afters = aftersBy(on)
  const tool = artifactBy(on, true)

  return { kit, submitted, writes, afters, tool }
}
// one turn in which Claude draws a picture
const drawTurn = async ($: Engine, title: string, isEnded = true) => {
  await spoken($, '그려 줘')
  await $.tool.call({ tool: VISUAL_TOOL, ...widget(title) } as never)
  await settle()
  if (isEnded) await turnEnd($, 'answer', 1_000)
  await settle()
}

test('review T17a 올린 적 없는 갤러리 — 턴이 끝나면 사람이 누르지 않아도 창이 새 도구로 올린다(이름과 아이콘으로). 다음부터는 같은 주소에 판 번호를 붙여 올린다', async ($, on) => {
  const { kit, submitted, writes, tool } = await publishKit($, on)
  await start($)
  await drawTurn($, 'a_chart', false)
  // the turn still runs: a first publish waits for its end
  expect(tool.calls).toEqual([])
  await turnEnd($, 'answer', 1_000)
  await settle()
  expect(tool.names()).toEqual(['publish_files'])
  const first = tool.calls[0] ?? {}
  expect({ tool: first.tool, title: first.title, icon: first.icon }).toEqual({ tool: PUBLISH_TOOL, title: NAME_1, icon: 'gallery' })
  for (const none of ['slug', 'base_version', 'mode']) expect(first[none]).toBeUndefined()
  expect(sentFiles(first)).toEqual({ 'index.html': '/work/scv/.gallery/index.html' })
  expect(writes['/work/scv/.gallery/index.html']).toContain(`<title>${NAME_1}</title>`)
  expect(writes['/work/scv/.gallery/.gitignore']).toBe('*\n')
  const up = galleryIn(kit)
  expect({ url: up.url, slug: up.slug, version: up.version, name: up.name, upName: up.upName }).toEqual({ url: GAL_URL, slug: 'slug-1', version: 'slug-1@1', name: NAME_1, upName: NAME_1 })
  expect(galleryDue(up)).toBe(false)
  expect(await drawnText($)).not.toContain('올리지 못함')

  // something new while a turn runs: a moment later it goes up to the same page — slug and the live version, no title, no icon
  kit.outputs['/work/out/a.mp4'] = { text: 'x', size: 1000, mtimeMs: 1 }
  await spoken($, '영상도')
  await $.tool.call({ tool: SEND_TOOL, files: ['out/a.mp4'], caption: '영상' } as never)
  await settle()
  expect(tool.names()).toEqual(['publish_files', 'publish_files'])
  const second = tool.calls[1] ?? {}
  expect({ slug: second.slug, base_version: second.base_version, mode: second.mode }).toEqual({ slug: 'slug-1', base_version: 'slug-1@1', mode: 'replace' })
  for (const none of ['title', 'icon']) expect(second[none]).toBeUndefined()
  expect(sentFiles(second)).toEqual({ 'index.html': '/work/scv/.gallery/index.html', 'media/1-a.mp4': '/work/out/a.mp4' })
  expect(galleryIn(kit).version).toBe('slug-1@2')
  expect(galleryIn(kit).items.at(-1)).toMatchObject({ kind: 'video', size: 1000 })
  // the turn ends with nothing new: nothing more goes up, and Claude was asked nothing
  await turnEnd($, 'answer', 1_000)
  await settle()
  expect(tool.calls).toHaveLength(2)
  expect(submitted).toEqual([])
})

test('review T17b 판 번호가 어긋났다는 답이면 지금 판을 한 번 읽고 다시 올린다 — 그래도 어긋나면 한 줄로 알리고 다음 턴에 다시 해 본다', async ($, on) => {
  const { kit, submitted, tool } = await publishKit($, on)
  await start($)
  await drawTurn($, 'a_chart')
  expect(galleryIn(kit).version).toBe('slug-1@1')
  // another session published the page meanwhile
  tool.bump('slug-1')
  await drawTurn($, 'b_chart')
  expect(tool.names()).toEqual(['publish_files', 'publish_files', 'get_artifact', 'publish_files'])
  expect(tool.calls[1]?.base_version).toBe('slug-1@1')
  expect(inputOf(tool.calls[2])).toEqual({ tool: ARTIFACT_GET_TOOL, slug: 'slug-1' })
  expect(tool.calls[3]?.base_version).toBe('slug-1@2')
  expect(galleryIn(kit).version).toBe('slug-1@3')
  expect(galleryDue(galleryIn(kit))).toBe(false)
  expect(await drawnText($)).not.toContain('올리지 못함')
  expect(submitted).toEqual([])
  // pure: the answers
  expect(galleryPublishOutcome({ isError: true, result: {}, text: 'Conflict: base_version slug-1@1 is not the live version. The live version is slug-1@2.' })).toEqual({ kind: 'conflict' })
  expect(galleryPublishOutcome({ deny: 'conflict: the artifact changed since 1796523513-2b58' })).toEqual({ kind: 'conflict' })
  expect(galleryGetInput('slug-1')).toEqual({ tool: ARTIFACT_GET_TOOL, slug: 'slug-1' })
})

test('review T17c 도구가 없다는 답이면 실패 글 없이 Claude 에게 맡기는 글을 한 번 보낸다 — Claude 가 올리면 그 주소를 읽어 기억한다', async ($, on) => {
  const { kit, submitted, writes, tool } = await publishKit($, on)
  await start($)
  tool.state.noTool = true
  await drawTurn($, 'a_chart')
  // one try of the mod's own, then one prompt to Claude with the tool's input — the page file is written
  expect(tool.names()).toEqual(['publish_files'])
  expect(submitted).toHaveLength(1)
  expect(submitted[0]).toContain(PUBLISH_TOOL)
  expect(submitted[0]).toContain(`input: ${JSON.stringify({ files: [{ as: 'index.html', path: '/work/scv/.gallery/index.html' }], title: NAME_1, icon: 'gallery' })}`)
  expect(submitted[0]).toContain('처음 올리는 페이지입니다.')
  expect(writes['/work/scv/.gallery/index.html']).toContain('자료 1개')
  const drawn = await drawnText($)
  expect(drawn).not.toContain('올리지 못함')
  expect(drawn).toContain('갤러리 · 1')
  // a turn that ends with nothing new asks nothing again, and the mod does not try by itself again
  await spoken($, '고마워')
  await turnEnd($, 'answer', 1_000)
  await settle()
  expect(submitted).toHaveLength(1)
  expect(tool.names()).toEqual(['publish_files'])

  // Claude publishes it (the engine lets Claude's own call through): the address, slug and version are read from that call
  tool.state.noTool = false
  await spoken($, submitted[0] ?? '')
  await $.tool.call({ tool: PUBLISH_TOOL, files: [{ as: 'index.html', path: '/work/scv/.gallery/index.html' }], title: NAME_1, icon: 'gallery' } as never)
  await turnEnd($, 'answer', 1_000)
  await settle()
  const up = galleryIn(kit)
  expect({ url: up.url, slug: up.slug, version: up.version, upName: up.upName }).toEqual({ url: GAL_URL, slug: 'slug-1', version: 'slug-1@1', upName: NAME_1 })
  expect(galleryDue(up)).toBe(false)
  // the gallery's own page is no item of the gallery
  expect(up.items.map(one => one.kind)).toEqual(['picture'])
  expect(submitted).toHaveLength(1)

  // something new: when the turn ends Claude is asked once more — this time to replace the page, by slug and version
  tool.state.noTool = true
  await drawTurn($, 'b_chart')
  expect(submitted).toHaveLength(2)
  expect(submitted[1]).toContain(`"slug":"slug-1","base_version":"slug-1@1"`)
  expect(submitted[1]).toContain(ARTIFACT_GET_TOOL)
  // the mod made no call of its own this time: it knows the tool is not its to call
  expect(tool.names()).toEqual(['publish_files', 'publish_files'])
  expect(await drawnText($)).not.toContain('올리지 못함')
  // pure: which answers mean "the mod cannot call this tool"
  for (const said of [NO_TOOL_SAID, 'No such tool: mcp__claude-artifacts__publish_files', 'This tool is not available to a mod', 'tool not found', 'Calls from plugins are not allowed']) expect(galleryPublishOutcome({ deny: said })).toEqual({ kind: 'no-tool' })
  expect(galleryPublishOutcome({ isError: true, text: 'no tool named "x"' })).toEqual({ kind: 'no-tool' })
  expect(galleryPublishOutcome({ deny: 'The file is too large\nmore' })).toEqual({ kind: 'failed', why: 'The file is too large' })
  expect(galleryPrompt({ tool: PUBLISH_TOOL, files: [], title: 't', icon: 'gallery' })).toContain('input: {"files":[],"title":"t","icon":"gallery"}')
})

test('review T17d 올리기의 입력과 답 읽기 — 순수 부분', () => {
  // the input: a first publish by name and icon, a later one by slug and version (the title only to rename)
  expect(galleryPublishInput('/p/index.html', {}, { name: 'SCV 갤러리-demo-20261206-v1' })).toEqual({ tool: PUBLISH_TOOL, files: [{ as: 'index.html', path: '/p/index.html' }], title: 'SCV 갤러리-demo-20261206-v1', icon: 'gallery' })
  expect(galleryPublishInput('/p/index.html', { 'media/1-a.mp4': '/w/a.mp4' }, { name: 'n', slug: 's', version: 'v', upName: 'n' })).toEqual({
    tool: PUBLISH_TOOL,
    slug: 's',
    base_version: 'v',
    files: [{ as: 'index.html', path: '/p/index.html' }, { as: 'media/1-a.mp4', path: '/w/a.mp4' }],
    mode: 'replace',
  })
  expect(galleryPublishInput('/p/index.html', {}, { name: 'n', slug: 's', version: 'v', upName: 'SCV 갤러리' }).title).toBe('n')
  expect(galleryPublishInput('/p/index.html', {}, {}).title).toBe(GALLERY_TITLE)
  // a slug with no version known is a first publish's input: the caller reads the version first
  expect(galleryPublishInput('/p/index.html', {}, { name: 'n', slug: 's' }).icon).toBe('gallery')

  // the answer: up with what it names
  const said = { slug: 'r-slug', version: '1796523513-2b58', url: 'https://claude.ai/artifact/r-1', title: '주간 보고서' }
  expect(galleryPublishOutcome({ result: {}, text: PAGE_SAID() })).toEqual({ kind: 'up', said })
  expect(galleryPublishOutcome({ result: JSON.parse(PAGE_SAID()) })).toEqual({ kind: 'up', said })
  expect(galleryPublishOutcome({ result: { content: [{ type: 'text', text: PAGE_SAID() }] } })).toEqual({ kind: 'up', said })
  expect(galleryPublishOutcome({ isError: true, result: {}, text: 'Could not publish to https://claude.ai/artifact/abc' })).toEqual({ kind: 'failed', why: 'Could not publish to https://claude.ai/artifact/abc' })
  expect(galleryPublishOutcome(null)).toEqual({ kind: 'failed', why: '답이 없음' })
  expect(galleryPublishOutcome({ result: {} })).toEqual({ kind: 'failed', why: '답이 없음' })
  expect(galleryPublishOutcome({ deny: 'x'.repeat(200) })).toEqual({ kind: 'failed', why: 'x'.repeat(80) })

  // a seen publish of a gallery page: which gallery, by the page file it sent — and by slug or title before that
  const pageFile = (path: string) => ({ files: [{ as: 'index.html', path }, { as: 'media/0-a.png', path: '/demo/a.png' }] })
  expect(galleryPublishedOf(PUBLISH_TOOL, { ...pageFile('/demo/scv/.gallery/index.html'), title: 'n1' }, PAGE_SAID())).toEqual({ place: 'now', said, title: 'n1' })
  expect(galleryPublishedOf(PUBLISH_TOOL, { ...pageFile('/demo/scv/.gallery/closed-2/index.html'), slug: 's2' }, PAGE_SAID())).toEqual({ place: 2, said, slug: 's2' })
  expect(galleryPublishedOf(PUBLISH_TOOL, pageFile('/demo/report/index.html'), PAGE_SAID())).toBeNull()
  expect(galleryPublishedOf(PUBLISH_TOOL, pageFile('/demo/scv/.gallery/index.html'), 'refused')).toBeNull()
  expect(galleryPublishedOf('Artifact', pageFile('/demo/scv/.gallery/index.html'), PAGE_SAID())).toBeNull()
  expect([galleryPageFile('now'), galleryPageFile(2)]).toEqual(['scv/.gallery/index.html', 'scv/.gallery/closed-2/index.html'])
  const shelf: GalleryShelf = { now: { items: [], name: 'n3' }, closed: [{ items: [], name: 'n1', closed: 'full' }, { items: [], name: 'n2', slug: 's2', closed: 'full' }] }
  expect(publishedName(shelf, { place: 'now', said: { url: 'https://x' }, slug: 's2' })).toBe('n2')
  expect(publishedName(shelf, { place: 'now', said: { url: 'https://x' }, title: 'n1' })).toBe('n1')
  expect(publishedName(shelf, { place: 'now', said: { url: 'https://x' } })).toBe('n3')
  expect(publishedName(shelf, { place: 1, said: { url: 'https://x' } })).toBe('n2')
  expect(publishedName(shelf, { place: 7, said: { url: 'https://x' } })).toBeNull()
  // what a publish that went up leaves on its gallery: the address, slug, version, the title it is up under, the mark
  const asked: GalleryShelf = { now: { items: [galPicture('a', 5)], name: 'n3', asked: 'm-asked' }, closed: [] }
  expect(shelfPublished(asked, 'n3', { url: 'https://claude.ai/artifact/r-1', slug: 's', version: 'v' }, { title: 'n3' }).now).toEqual({ items: asked.now.items, name: 'n3', url: 'https://claude.ai/artifact/r-1', slug: 's', version: 'v', up: 'm-asked', upName: 'n3' })
  expect(shelfPublished(asked, 'n3', { url: 'https://claude.ai/artifact/r-1' }, { mark: 'm-sent' }).now.up).toBe('m-sent')
  expect(shelfPublished(asked, 'nobody', { url: 'https://claude.ai/artifact/r-1' }, {})).toEqual(asked)

  // a page from before the tool changed, found on the list by its address
  const list = JSON.stringify({ artifacts: [{ slug: 'a', title: 'SCV 갤러리', version: 'a@2', url: 'https://claude.ai/artifact/one' }, { slug: 'b', title: 'SCV 갤러리', version: 'b@7', url: 'https://claude.ai/artifact/two/' }] })
  expect(galleryFoundIn(list, 'https://claude.ai/artifact/two')).toEqual({ slug: 'b', title: 'SCV 갤러리', version: 'b@7', url: 'https://claude.ai/artifact/two/' })
  expect(galleryFoundIn(list, 'https://claude.ai/artifact/three')).toBeNull()
  expect(galleryFoundIn('not a list', 'https://claude.ai/artifact/two')).toBeNull()
  expect(galleryListInput()).toEqual({ tool: ARTIFACT_LIST_TOOL, query: 'SCV 갤러리', limit: 50 })

  // the two shapes an artifact tool's answer came in when a mod called it in the real app (2026-12-06): the tool
  // called by name answers { result: [blocks] } with no words, the server called directly { content: [blocks] } —
  // the text of the blocks is the tool's JSON either way, and a list entry carries no version
  const realList = JSON.stringify({ artifacts: [{ slug: 'a', title: 'SCV 갤러리', rel: 'mine', updated_at: '2026-12-01T00:00:00Z', url: 'https://claude.ai/artifact/one', kind: 'web page, not a Doc' }] })
  const byName = { result: [{ type: 'text', text: realList }] }
  const byServer = { content: [{ type: 'text', text: realList }] }
  expect(toolAnswerText(byName)).toBe(realList)
  expect(toolAnswerText(byServer)).toBe(realList)
  expect(toolAnswerText({ result: { content: [{ type: 'text', text: realList }] } })).toBe(realList)
  // words, when an answer has them, come first; several blocks are a line each; anything else is read as JSON
  expect(toolAnswerText({ text: 'said', result: [{ type: 'text', text: realList }] })).toBe('said')
  expect(toolAnswerText({ result: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] })).toBe('a\nb')
  expect(toolAnswerText({ result: { slug: 'a' } })).toBe('{"slug":"a"}')
  expect(toolAnswerText(null)).toBe('""')
  for (const answer of [byName, byServer]) {
    expect(galleryFoundIn(toolAnswerText(answer), 'https://claude.ai/artifact/one')).toEqual({ slug: 'a', title: 'SCV 갤러리', url: 'https://claude.ai/artifact/one' })
    expect(galleryFoundIn(toolAnswerText(answer), 'https://claude.ai/artifact/two')).toBeNull()
  }
  // a publish and a read of one page in the same two shapes: up with slug · version · address, and the live version
  for (const answer of [{ result: [{ type: 'text', text: PAGE_SAID() }] }, { content: [{ type: 'text', text: PAGE_SAID() }] }]) {
    expect(galleryPublishOutcome(answer)).toEqual({ kind: 'up', said })
    expect(artifactSaid(toolAnswerText(answer)).version).toBe('1796523513-2b58')
    // an answer that says it is an error is never "up", whatever address its words carry
    expect(galleryPublishOutcome({ isError: true, ...answer }).kind).toBe('failed')
  }
  // the version under another of its names, or as a number
  expect(artifactSaid(PAGE_SAID({ version: undefined, version_id: 'v-7' })).version).toBe('v-7')
  expect(artifactSaid(PAGE_SAID({ version: undefined, versionId: 12 })).version).toBe('12')
  expect(artifactSaid(PAGE_SAID({ version: '' })).version).toBeUndefined()
  expect(galleryPublishOutcome({ isError: true, result: [{ type: 'text', text: 'Conflict: base_version a@1 is not the live version.' }] })).toEqual({ kind: 'conflict' })
  expect(saysNoTool({ isError: true, content: [{ type: 'text', text: 'no tool named "x"' }] })).toBe(true)
  expect(saysNoTool(byName)).toBe(false)
  // whether the session can publish at all: a tool of the artifacts server is listed (an unread list says nothing)
  expect(galleryCanPublish([])).toBe(true)
  expect(galleryCanPublish(['Read', 'mcp__claude-artifacts__read_artifact'])).toBe(true)
  expect(galleryCanPublish(['Read', 'Bash'])).toBe(false)
})

test('review T17e 옛 도구로 올라가 있던 갤러리(주소만 있음) — 목록에서 찾으면 같은 주소에 이름을 붙여 다시 올린다', async ($, on) => {
  const { kit, tool } = await publishKit($, on)
  const legacy = 'https://claude.ai/artifact/legacy-1'
  kit.store.set('scv-dashboard:gallery:/work', { items: [galPicture('old_chart', 500_000)], url: legacy, up: 'old-mark' })
  tool.listed(legacy)
  await start($)
  await spoken($, '안녕')
  await turnEnd($, 'answer', 1_000)
  await settle()
  // the list names the page but not its live version: one read of the page gives it
  expect(tool.names()).toEqual(['list_artifacts', 'get_artifact', 'publish_files'])
  expect(inputOf(tool.calls[0])).toEqual({ tool: ARTIFACT_LIST_TOOL, query: 'SCV 갤러리', limit: 50 })
  expect(inputOf(tool.calls[1])).toEqual({ tool: ARTIFACT_GET_TOOL, slug: 'old-slug' })
  const sent = tool.calls[2] ?? {}
  // the page keeps its address and is renamed to the gallery's new name
  expect({ slug: sent.slug, base_version: sent.base_version, title: sent.title, mode: sent.mode }).toEqual({ slug: 'old-slug', base_version: 'old-slug@3', title: NAME_1, mode: 'replace' })
  const shelf = shelfIn(kit)
  expect({ url: shelf.now.url, slug: shelf.now.slug, version: shelf.now.version, name: shelf.now.name, upName: shelf.now.upName }).toEqual({ url: legacy, slug: 'old-slug', version: 'old-slug@4', name: NAME_1, upName: NAME_1 })
  expect(shelf.closed).toEqual([])
  expect(shelf.now.items).toHaveLength(1)
  // the next publish asks the list nothing
  await drawTurn($, 'b_chart')
  expect(tool.names()).toEqual(['list_artifacts', 'get_artifact', 'publish_files', 'publish_files'])
  expect(tool.calls[3]?.title).toBeUndefined()
})

test('review T17f 옛 갤러리를 목록에서 찾지 못하면 새로 올리고, 옛 주소는 갤러리 줄로 남는다', async ($, on) => {
  const { kit, tool } = await publishKit($, on)
  const legacy = 'https://claude.ai/artifact/legacy-1'
  kit.store.set('scv-dashboard:gallery:/work', { items: [galPicture('old_chart', 500_000)], url: legacy, up: 'old-mark' })
  await start($)
  await spoken($, '안녕')
  await turnEnd($, 'answer', 1_000)
  await settle()
  expect(tool.names()).toEqual(['list_artifacts', 'publish_files'])
  expect({ title: tool.calls[1]?.title, icon: tool.calls[1]?.icon, slug: tool.calls[1]?.slug }).toEqual({ title: NAME_1, icon: 'gallery', slug: undefined })
  const shelf = shelfIn(kit)
  expect(shelf.now.url).toBe(GAL_URL)
  expect(shelf.now.items).toHaveLength(1)
  expect(shelf.closed).toEqual([{ items: [], url: legacy, name: 'SCV 갤러리', closed: 'moved' }])
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })
  // two rows: the gallery that went up anew, and the old address under the name it was up with
  expect((await ui.find({ type: 'Link', text: NAME_1 }))?.props.href).toBe(GAL_URL)
  expect((await ui.find({ type: 'Link', text: /^SCV 갤러리$/ } as never))?.props.href).toBe(legacy)
  expect(await text(ui, /^옛 주소$/)).toBe('옛 주소')
  expect(await text(ui, /^갤러리 · 1$/)).toBe('갤러리 · 1')
  await ui.unmount()
  // pure: the address left behind stays as a closed row, and everything gathered stays in the current gallery
  const before: GalleryShelf = { now: { items: [galPicture('a', 5)], url: legacy, up: 'm', name: 'n1' }, closed: [] }
  expect(galleryRehomed(before)).toEqual({ now: { items: before.now.items, name: 'n1' }, closed: [{ items: [], url: legacy, name: 'SCV 갤러리', closed: 'moved' }] })
  expect(galleryRehomed(NO_SHELF)).toEqual(NO_SHELF)
})

test('review T17g 아티팩트 서버가 없는 세션(터미널 등)에서는 스스로 올리지도, Claude 에게 맡기지도 않는다 — 누르면 한 줄로 알린다', async ($, on) => {
  const { kit, submitted, tool } = await publishKit($, on)
  toolsBy(on, [{ name: 'Read', description: '', mcp: false }, { name: 'Bash', description: '', mcp: false }])
  await start($)
  await drawTurn($, 'a_chart')
  expect(tool.calls).toEqual([])
  expect(submitted).toEqual([])
  expect(await drawnText($)).not.toContain('올리지 못함')
  const ran = await $.command.run({ command: 'scv-gallery', args: '' } as never)
  expect(JSON.stringify(ran)).toContain('이 세션에는 아티팩트를 올리는 도구가 없습니다.')
  expect(tool.calls).toEqual([])
  expect(galleryIn(kit).items).toHaveLength(1)
})

// ── T18: a full gallery is closed as it is and a new one opens ──

const DEMO = { project: 'demo', offsetMinutes: 0 }
const DEC6 = Date.UTC(2026, 11, 6, 3)
const DEC9 = Date.UTC(2026, 11, 9, 3)
const filesAt = (prefix: string, count: number, at: number) => Array.from({ length: count }, (_, i) => sentFile(`${prefix}${i}.png`, at + i))
const keysOf = (shelf: GalleryShelf) => [...shelf.closed, shelf.now].flatMap(one => one.items.map(item => item.key))

test('review T18a 가득 차면 새 갤러리 — 첫 갤러리는 하나도 빠지지 않은 채 닫히고, 이름은 프로젝트 · 날 · 번호다', () => {
  expect(galleryName('demo', '20261206', 1)).toBe('SCV 갤러리-demo-20261206-v1')
  expect(galleryName('', '20261206', 2)).toBe('SCV 갤러리-20261206-v2')
  // a gallery at its limit, named for the day it opened
  const first = filesAt('f', GALLERY_ROOM, DEC6)
  const full = galleryRoll(NO_SHELF, first, DEC6, DEMO)
  expect(full.closed).toEqual([])
  expect(full.now.name).toBe('SCV 갤러리-demo-20261206-v1')
  expect(full.now.items).toHaveLength(GALLERY_ROOM)

  // one more: the first gallery is closed with everything in it, and v2 of the day opens
  const two = galleryRoll(full, [sentFile('next.png', DEC6 + 100)], DEC6 + 100, DEMO)
  expect(two.closed).toHaveLength(1)
  expect(two.closed[0]).toEqual({ ...full.now, closed: 'full' })
  expect(two.now).toEqual({ items: [sentFile('next.png', DEC6 + 100)], name: 'SCV 갤러리-demo-20261206-v2' })
  // the same day once more
  const three = galleryRoll(two, filesAt('g', GALLERY_ROOM, DEC6 + 200), DEC6 + 300, DEMO)
  expect([...three.closed.map(one => one.name), three.now.name]).toEqual(['SCV 갤러리-demo-20261206-v1', 'SCV 갤러리-demo-20261206-v2', 'SCV 갤러리-demo-20261206-v3'])
  // the day changed: the next one is the first of its day
  const later = galleryRoll(three, filesAt('h', GALLERY_ROOM, DEC9), DEC9, DEMO)
  expect(later.now.name).toBe('SCV 갤러리-demo-20261209-v1')
  expect(later.closed.map(one => [one.name, one.items.length, one.closed])).toEqual([
    ['SCV 갤러리-demo-20261206-v1', GALLERY_ROOM, 'full'],
    ['SCV 갤러리-demo-20261206-v2', GALLERY_ROOM, 'full'],
    ['SCV 갤러리-demo-20261206-v3', GALLERY_ROOM, 'full'],
  ])
  // nothing was dropped: every thing gathered is in one gallery, once
  const all = [...first, sentFile('next.png', DEC6 + 100), ...filesAt('g', GALLERY_ROOM, DEC6 + 200), ...filesAt('h', GALLERY_ROOM, DEC9)].map(one => one.key)
  expect(shelfCount(later)).toBe(3 * GALLERY_ROOM + 1)
  expect(keysOf(later).sort()).toEqual([...all].sort())
  expect(all.filter(key => !keysOf(later).includes(key))).toEqual([])

  // the rows of the card, newest first: the current one and the closed ones
  expect(galleryShelf(later).map(row => [row.name, row.state, row.url])).toEqual([
    ['SCV 갤러리-demo-20261209-v1', '지금 쌓이는 곳', null],
    ['SCV 갤러리-demo-20261206-v3', '가득 참', null],
    ['SCV 갤러리-demo-20261206-v2', '가득 참', null],
    ['SCV 갤러리-demo-20261206-v1', '가득 참', null],
  ])
  expect(galleryShelf(NO_SHELF)).toEqual([])
  expect(galleryRowsShown(galleryShelf(later), 3)).toEqual({ rows: galleryShelf(later).slice(0, 3), more: 1 })

  // the store's value goes there and back with nothing lost
  expect(parseShelf(JSON.parse(JSON.stringify(shelfStored(later))))).toEqual(later)
  // and the current gallery is what a version from before the shelf reads
  expect(parseGallery(shelfStored(later)).items).toEqual(later.now.items)
})

test('review T18b 넘기는 한도는 개수 · 그림 코드 글자 수 · 파일 크기 합이다 — 같은 것은 지금 갤러리에 한 번만 남고, 혼자서 한도를 넘는 것도 버리지 않는다', () => {
  const limits = { room: 3, codeRoom: 100, totalLimit: 1000 }
  const sized = (name: string, at: number, size: number): GalleryItem => ({ ...sentFile(name, at), size } as GalleryItem)
  // picture code: the picture that would pass the room opens a new gallery
  const code = galleryRoll(NO_SHELF, [galPicture('one', DEC6, 'x'.repeat(60)), galPicture('two', DEC6 + 1, 'y'.repeat(60))], DEC6 + 1, DEMO, limits)
  expect([code.closed.map(one => one.items.map(item => item.title)), code.now.items.map(item => item.title)]).toEqual([[['one']], ['two']])
  // file bytes, as measured when each was gathered
  const bytes = galleryRoll(NO_SHELF, [sized('a.mp4', DEC6, 600), sized('b.mp4', DEC6 + 1, 300), sized('c.mp4', DEC6 + 2, 200)], DEC6 + 2, DEMO, limits)
  expect([bytes.closed.map(one => one.items.map(item => item.title)), bytes.now.items.map(item => item.title)]).toEqual([[['a.mp4', 'b.mp4']], ['c.mp4']])
  // one thing larger than a whole gallery's room is kept all the same, in a gallery of its own
  const huge = galleryRoll(NO_SHELF, [galPicture('huge', DEC6, 'z'.repeat(500)), galPicture('small', DEC6 + 1, 'q')], DEC6 + 1, DEMO, limits)
  expect([huge.closed.map(one => one.items.map(item => item.title)), huge.now.items.map(item => item.title)]).toEqual([[['huge']], ['small']])
  // the same thing again is kept once, as its newest, and takes no new room
  const same = galleryRoll(galleryRoll(NO_SHELF, filesAt('f', 3, DEC6), DEC6, DEMO, limits), [sentFile('f1.png', DEC6 + 50)], DEC6 + 50, DEMO, limits)
  expect(same.closed).toEqual([])
  expect(same.now.items.map(item => [item.title, item.at])).toEqual([['f0.png', DEC6], ['f2.png', DEC6 + 2], ['f1.png', DEC6 + 50]])
  // nothing gathered: the shelf as it is
  expect(galleryRoll(same, [], DEC9, DEMO, limits)).toBe(same)
  expect(GALLERY_LIMITS).toEqual({ room: GALLERY_ROOM, codeRoom: GALLERY_CODE_ROOM, totalLimit: 60 * 1024 * 1024 })
})

test('review T18c 이름 없이 올라가 있던 옛 갤러리는 가장 오래된 자료의 날로 이름이 붙는다 — 저장된 옛 값은 하나도 잃지 않고 읽힌다', () => {
  const old = { items: [galPicture('b', DEC9), galPicture('a', DEC6)], url: 'https://claude.ai/artifact/x', up: 'mark-1' }
  const read = parseShelf(JSON.parse(JSON.stringify(old)))
  expect(read).toEqual({ now: old, closed: [] })
  const named = shelfNamed(read, DEC9 + 5, DEMO)
  expect(named.now).toEqual({ ...old, name: 'SCV 갤러리-demo-20261206-v1' })
  // the person's own clock decides the day
  expect(shelfNamed(read, DEC9, { project: 'demo', offsetMinutes: -9 * 60 }).now.name).toBe('SCV 갤러리-demo-20261205-v1')
  // nothing in it yet: today
  expect(shelfNamed(NO_SHELF, DEC9, DEMO).now.name).toBe('SCV 갤러리-demo-20261209-v1')
  // a name is given once
  expect(shelfNamed(named, DEC9 + 99, { project: 'other', offsetMinutes: 0 })).toBe(named)
  // adding to it names it too, and keeps the address and the mark
  const grown = galleryRoll(read, [galPicture('c', DEC9 + 1)], DEC9 + 1, DEMO)
  expect({ name: grown.now.name, url: grown.now.url, up: grown.now.up, count: grown.now.items.length }).toEqual({ name: 'SCV 갤러리-demo-20261206-v1', url: old.url, up: 'mark-1', count: 3 })
  // values of another shape
  expect(parseShelf(null)).toEqual(NO_SHELF)
  expect(parseShelf('갤러리')).toEqual(NO_SHELF)
  expect(parseShelf({ items: [], closed: 'x' })).toEqual(NO_SHELF)
  expect(parseShelf({ items: [], closed: [{ items: [galPicture('a')], name: 'n', url: 3 }, 7] })).toEqual({ now: { items: [] }, closed: [{ items: [galPicture('a')], name: 'n', closed: 'full' }, { items: [], closed: 'full' }] })
})

// the shelf of a project with two full galleries whose pages are up, and a current one
const upGallery = (name: string, items: GalleryItem[], n: number): Gallery => galleryMarked({ items, name, url: `https://claude.ai/artifact/up-${n}`, slug: `up-${n}`, version: `up-${n}@1`, upName: name })
const threeShelf = (): GalleryShelf => ({
  closed: [{ ...upGallery('SCV 갤러리-work-20261206-v1', filesAt('f', 2, DEC6), 1), closed: 'full' }, { ...upGallery('SCV 갤러리-work-20261206-v2', filesAt('g', 2, DEC6 + 10), 2), closed: 'full' }],
  now: upGallery('SCV 갤러리-work-20261209-v1', filesAt('h', 1, DEC9), 3),
})

test('review T18d 갤러리 칸에 갤러리 이름이 줄로 보인다 — 닫힌 것은 "가득 참", 지금 것은 "지금 쌓이는 곳"이고 누르면 그 갤러리가 열린다. 닫힌 갤러리는 다시 올리지 않는다', async ($, on) => {
  const { kit, tool } = await publishKit($, on)
  kit.store.set('scv-dashboard:gallery:/work', shelfStored(threeShelf()))
  for (const n of [1, 2, 3]) tool.pages[`up-${n}`] = { url: `https://claude.ai/artifact/up-${n}`, title: '', seq: 1 }
  await start($)
  // a remote surface: each name is a link to its own page
  const remote = await $.ui.mount({ ...PANE, surface: 'mobile' })
  expect(await text(remote, /^갤러리 · 5$/)).toBe('갤러리 · 5')
  for (const [name, n] of [['SCV 갤러리-work-20261209-v1', 3], ['SCV 갤러리-work-20261206-v2', 2], ['SCV 갤러리-work-20261206-v1', 1]] as const)
    expect((await remote.find({ type: 'Link', text: name }))?.props.href).toBe(`https://claude.ai/artifact/up-${n}`)
  expect((await remote.find({ type: 'Link', text: '크게 보기' }))?.props.href).toBe('https://claude.ai/artifact/up-3')
  await remote.unmount()
  // the rows as drawn, newest first, each with its state
  const texts = textsOf(await drawnNodes($))
  const rowTexts = texts.filter(one => one === '가득 참' || one === '지금 쌓이는 곳')
  expect(rowTexts).toEqual(['지금 쌓이는 곳', '가득 참', '가득 참'])
  // on the desktop a name is a button that opens that gallery inside the app, as "크게 보기" does the current one
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await labelsOf(ui, ['gallery-row-0', 'gallery-row-1', 'gallery-row-2'])).toEqual(['SCV 갤러리-work-20261209-v1', 'SCV 갤러리-work-20261206-v2', 'SCV 갤러리-work-20261206-v1'])
  await ui.press({ key: 'gallery-row-2' })
  await settle()
  expect(tool.opens().map(({ url }) => url)).toEqual(['https://claude.ai/artifact/up-1'])
  await ui.unmount()

  // something new, and the turn ends: only the current gallery goes up — a closed one never again
  await drawTurn($, 'a_chart')
  expect(tool.publishes().map(one => one.slug)).toEqual(['up-3'])
  // the closed ones keep their name and page; the things the page holds have left the store
  expect(shelfIn(kit).closed).toEqual(threeShelf().closed.map(one => ({ ...one, items: [], gone: 2 })))
  expect(shelfDue(shelfIn(kit), true)).toEqual([])
})

test('review T18g 저장 한도 — 페이지가 올라간 닫힌 갤러리의 것은 저장에서 나가고 이름 · 주소 · 개수는 남는다. 올라가지 않은 것은 새것부터 남는다', () => {
  const shelf = threeShelf()
  const trimmed = shelfTrimmed(shelf)
  expect(trimmed.now).toBe(shelf.now)
  expect(trimmed.closed).toEqual(shelf.closed.map(one => ({ ...one, items: [], gone: 2 })))
  // what the pane draws is the same: the count, the rows, their addresses — also after the store gave it back
  expect(galleryWire(trimmed)).toEqual(galleryWire(shelf))
  expect(parseShelf(JSON.parse(JSON.stringify(shelfStored(trimmed))))).toEqual(trimmed)
  expect(shelfDue(trimmed, true)).toEqual([])
  // nothing more to let go: the very same shelf, so nothing is written
  expect(shelfTrimmed(trimmed)).toBe(trimmed)
  expect(shelfTrimmed(NO_SHELF)).toBe(NO_SHELF)

  // a page that misses something, and galleries with no page: kept, the newest always, the older while they fit
  const full = (name: string, more: Partial<Gallery> = {}): Gallery => ({ items: [galPicture(name, DEC6, 'x'.repeat(1_000))], name, closed: 'full', ...more })
  const unsent: GalleryShelf = { now: NO_GALLERY, closed: [full('n1'), full('n2'), full('n3', { url: 'https://claude.ai/artifact/n-3', up: 'an-older-mark' })] }
  expect(shelfTrimmed(unsent)).toBe(unsent)
  expect(shelfTrimmed(unsent, 2_500).closed.map(one => one.items.length)).toEqual([0, 1, 1])
  expect(shelfTrimmed(unsent, 10).closed.map(one => [one.name, one.items.length, one.gone])).toEqual([['n1', 0, undefined], ['n2', 0, undefined], ['n3', 1, undefined]])
  expect(shelfTrimmed(shelfTrimmed(unsent, 10), 10).closed.map(one => one.items.length)).toEqual([0, 0, 1])
  // a count of another shape is dropped
  expect(parseGallery({ items: [], gone: -1 })).toEqual({ items: [] })
  expect(parseGallery({ items: [], gone: '3' })).toEqual({ items: [] })
})

test('review T18h 저장 한도 — 새것이 없으면 갤러리를 저장에 쓰지 않고, 새것이 생길 때 한 번에 덜어낸다. 창의 줄과 개수는 그대로다', async ($, on) => {
  const { kit, tool } = await publishKit($, on)
  const key = 'scv-dashboard:gallery:/work'
  const before = shelfStored(threeShelf())
  kit.store.set(key, before)
  for (const n of [1, 2, 3]) tool.pages[`up-${n}`] = { url: `https://claude.ai/artifact/up-${n}`, title: '', seq: 1 }
  await start($)
  await spoken($, '고마워')
  await turnEnd($, 'answer', 1_000)
  await settle()
  // a turn that made nothing: the very value that was there
  expect(kit.store.get(key)).toBe(before)
  expect(textsOf(await drawnNodes($))).toContain('갤러리 · 5')

  await drawTurn($, 'a_chart')
  expect(shelfIn(kit).closed.map(one => [one.items.length, one.gone, one.url])).toEqual([[0, 2, 'https://claude.ai/artifact/up-1'], [0, 2, 'https://claude.ai/artifact/up-2']])
  const texts = textsOf(await drawnNodes($))
  expect(texts).toContain('갤러리 · 6')
  expect(texts.filter(one => one === '가득 참')).toHaveLength(2)
  // and then it rests
  const after = kit.store.get(key)
  await spoken($, '고마워')
  await turnEnd($, 'answer', 2_000)
  await settle()
  expect(kit.store.get(key)).toBe(after)
})

test('review T18e 줄은 새것부터 다섯까지 보이고 나머지는 "외 N개"다 — 창에서 한도를 넘기면 새 갤러리가 열리고 둘 다 올라간다', async ($, on) => {
  const { kit, tool } = await publishKit($, on)
  const many: GalleryShelf = { closed: Array.from({ length: 6 }, (_, i) => ({ ...upGallery(`SCV 갤러리-work-20261201-v${i + 1}`, filesAt(`c${i}-`, 1, DEC6 + i), i + 1), closed: 'full' as const })), now: upGallery('SCV 갤러리-work-20261202-v1', filesAt('n', 1, DEC9), 9) }
  kit.store.set('scv-dashboard:gallery:/work', shelfStored(many))
  await start($)
  const texts = textsOf(await drawnNodes($))
  expect(texts.filter(one => one === '가득 참')).toHaveLength(4)
  expect(texts).toContain('외 2개')
  expect(texts).toContain('갤러리 · 7')

  // the current gallery is at its limit: the next thing closes it — with what it holds going up once more — and opens a new one
  const atLimit: GalleryShelf = { closed: [], now: upGallery('SCV 갤러리-work-19700101-v1', filesAt('f', GALLERY_ROOM, 500), 1) }
  kit.store.set('scv-dashboard:gallery:/work', shelfStored({ ...atLimit, now: { ...atLimit.now, up: 'an-older-mark' } }))
  tool.pages['up-1'] = { url: 'https://claude.ai/artifact/up-1', title: 'SCV 갤러리-work-19700101-v1', seq: 1 }
  await start($)
  await drawTurn($, 'one_more')
  const shelf = shelfIn(kit)
  // (once its page holds everything, its things leave the store and their count stays)
  expect([shelf.closed.map(one => [one.name, one.items.length, one.gone, one.closed]), [shelf.now.name, shelf.now.items.length]]).toEqual([[['SCV 갤러리-work-19700101-v1', 0, GALLERY_ROOM, 'full']], ['SCV 갤러리-work-19700101-v2', 1]])
  // the closed one's last things went up to its own page (its own page file), then the new one as a first publish
  const sent = tool.publishes()
  expect(sent.map(one => [one.slug ?? one.title, sentFiles(one)['index.html']])).toEqual([
    ['up-1', '/work/scv/.gallery/closed-0/index.html'],
    ['SCV 갤러리-work-19700101-v2', '/work/scv/.gallery/index.html'],
  ])
  expect(shelfDue(shelf, true)).toEqual([])
  // the next turn end sends nothing: the closed gallery does not go up again
  await spoken($, '고마워')
  await turnEnd($, 'answer', 1_000)
  await settle()
  expect(tool.publishes()).toHaveLength(2)
})

test('review T18f 거울 — 작업 세션은 갤러리의 줄(이름 · 상태 · 주소)을 보내고, 보는 세션은 그 줄을 그린다', async ($, on) => {
  const wire = galleryWire(threeShelf())
  expect(wire).toEqual({
    count: 5,
    url: 'https://claude.ai/artifact/up-3',
    rows: [
      { name: 'SCV 갤러리-work-20261209-v1', kind: 'now', state: '지금 쌓이는 곳', url: 'https://claude.ai/artifact/up-3' },
      { name: 'SCV 갤러리-work-20261206-v2', kind: 'full', state: '가득 참', url: 'https://claude.ai/artifact/up-2' },
      { name: 'SCV 갤러리-work-20261206-v1', kind: 'full', state: '가득 참', url: 'https://claude.ai/artifact/up-1' },
    ],
  })
  // no item, no file path, no slug goes on the wire
  expect(JSON.stringify(wire)).not.toMatch(/f0\.png|\/work\/|up-1@1|"slug"/)
  expect(takeGalleryWire(JSON.parse(JSON.stringify(wire)))).toEqual(wire)
  // a row of another shape is dropped; an address that is not https is no address; an older host sends no rows
  expect(takeGalleryWire({ count: 2, url: null, rows: [{ name: 'n', kind: 'full', url: 'javascript:alert(1)' }, { name: '', kind: 'now', url: null }, { name: 'x', kind: 'gone', url: null }, 7] })).toEqual({ count: 2, url: null, rows: [{ name: 'n', kind: 'full', state: '가득 참', url: null }] })
  expect(takeGalleryWire({ count: 2, url: null })).toEqual({ count: 2, url: null, rows: [] })

  await startViewer($, on)
  await hostSends($, galleryHost(wire))
  const remote = await $.ui.mount({ ...PANE, surface: 'mobile' })
  expect(await text(remote, /^갤러리 · 5$/)).toBe('갤러리 · 5')
  expect((await remote.find({ type: 'Link', text: 'SCV 갤러리-work-20261206-v1' }))?.props.href).toBe('https://claude.ai/artifact/up-1')
  expect(textsOf(await drawnNodes($)).filter(one => one === '가득 참' || one === '지금 쌓이는 곳')).toEqual(['지금 쌓이는 곳', '가득 참', '가득 참'])
  await remote.unmount()
})

// ── after pane 0.23.0: the review card over the plan (the core's flow picture, the real log replayed on it), ──
// ── and every card folds — a title line that is one button, a summary that stays, kept per project ──
import {
  DEFAULT_FOLDS,
  FOLD_IDS,
  REVIEW_PLAY_MS,
  REVIEW_SVG_LIMIT,
  foldFits,
  foldOf,
  foldSummary,
  foldToggled,
  reviewCountLine,
  reviewDataOf,
  reviewIdsOf,
  reviewLabelsOf,
  reviewLogCard,
  reviewMove,
  reviewPaint,
  reviewRunsOf,
  reviewSummary,
  reviewSvgOf,
  reviewView,
  reviewWire,
  reviewWireMark,
  takeReviewWire,
} from './model'

// A flow picture as the core draws one: an arrow is a group 'e-<from>--<to>' with a line and a head, a box a group
// 'n-<id>' with a shape and its words. Four boxes; box d is on a branch no recorded run goes through.
const flowEdge = (from: string, to: string, label = '') => `<g class="edge" id="e-${from}--${to}"><polyline class="ln" points="10,10 10,40"/><polygon class="hd" points="6,33 14,33 10,40"/>${label ? `<text x="18" y="24" text-anchor="start">${label}</text>` : ''}</g>`
const flowNode = (id: string, kind: string, words: string) => `<g class="node k-${kind}" id="n-${id}"><rect class="shape" x="28" y="38" width="148" height="48" rx="6"/><text x="102" y="66">${words}</text></g>`
const FLOW_SVG = `<svg viewBox="0 0 200 320" role="img" aria-label="demo 흐름">\n${[flowEdge('a', 'b'), flowEdge('b', 'c', '예'), flowEdge('b', 'd', '아니오'), flowNode('a', 'start', '시작'), flowNode('b', 'decision', '가르기'), flowNode('c', 'step', '만들기'), flowNode('d', 'step', '거절')].join('\n')}\n</svg>`
const FLOW_HTML = `<!DOCTYPE html>\n<html lang="ko"><head><title>흐름 그림</title><style>.node .shape{fill:var(--panel)}</style></head>\n<body><main><div class="fig">${FLOW_SVG}</div></main><script>var at = 0</script></body></html>`
const FLOW_BOXES = JSON.stringify({
  title: 'demo 흐름',
  nodes: [{ id: 'a', label: '시작', kind: 'start' }, { id: 'b', label: '가르기', kind: 'decision' }, { id: 'c', label: '만들기', kind: 'step' }, { id: 'd', label: '거절', kind: 'step' }],
  edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c', label: '예' }, { from: 'b', to: 'd', label: '아니오' }],
})
// Three recorded runs, with a line that is no JSON and one that names no boxes between them.
const FLOW_TRACE = [
  JSON.stringify({ at: '2026-12-06T11:59:26+0900', label: 'S1 첫 걸음', cmd: 'bash tests/one.sh', exit: 0, nodes: ['a', 'b'], ok: true, out: 'ok S1 첫 걸음', cut: false }),
  '{ not json',
  JSON.stringify({ label: 'S2 갈래', cmd: 'bash tests/two.sh', exit: 1, nodes: ['b', 'c'], ok: false, out: 'bad S2 갈래\n둘째 줄' }),
  JSON.stringify({ label: '칸이 없는 줄', cmd: 'true' }),
  '',
  JSON.stringify({ label: 'S3 끝', cmd: 'bash tests/three.sh', exit: 0, nodes: ['c'], out: '' }),
].join('\n')
const FLOW_IDS = { nodes: ['a', 'b', 'c', 'd'], edges: ['a--b', 'b--c', 'b--d'] }

// A project whose plan 'a' has the review files (trace: none before anything was run).
const reviewPlanKit = (on: On, opts: { trace?: string; settings?: string; hasBoxes?: boolean; isClockMocked?: boolean } = {}) => {
  const kit = engine(on, { a: plan({ title: '검토 자료 계획', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) }, { at: 1_000_000 }, {}, opts.isClockMocked ?? false)
  withProject(kit, { settings: opts.settings ?? '{"SCV_LANG":"korean"}' })
  if (opts.hasBoxes !== false) kit.extra['scv/promote/a/FLOW.json'] = FLOW_BOXES
  kit.extra['scv/promote/a/evidence/flow.html'] = FLOW_HTML
  if (opts.trace) kit.extra['scv/promote/a/TRACE.jsonl'] = opts.trace

  return kit
}
const reviewPicture = (nodes: readonly Drawn[]) => nodes.find(node => node.type === 'Svg' && String(node.props?.alt).startsWith('흐름 그림'))
const stepCount = (ui: Parameters<typeof text>[0]) => text(ui, /^\d+ \/ \d+$/)

test('pane-review R1 순수함수 — 본체의 페이지에서 그림을 꺼내고, 기록을 읽고(깨진 줄은 건너뜀), 칸의 글을 읽는다', () => {
  // the picture: the page's one svg element, as written
  expect(reviewSvgOf(FLOW_HTML)).toBe(FLOW_SVG)
  expect(reviewSvgOf('<html><body>그림 없음</body></html>')).toBeNull()
  expect(reviewSvgOf(null)).toBeNull()
  expect(reviewSvgOf('<svg viewBox="0 0 1 1"><rect/>')).toBeNull()
  // the recorded runs: a line that is no JSON, or names no boxes, is skipped — the rest still replay
  const runs = reviewRunsOf(FLOW_TRACE)
  expect(runs).toEqual([
    { label: 'S1 첫 걸음', ok: true, cmd: 'bash tests/one.sh', nodes: ['a', 'b'], out: 'ok S1 첫 걸음' },
    { label: 'S2 갈래', ok: false, cmd: 'bash tests/two.sh', nodes: ['b', 'c'], out: 'bad S2 갈래\n둘째 줄' },
    // no word of its own on passing: the command's exit code says it
    { label: 'S3 끝', ok: true, cmd: 'bash tests/three.sh', nodes: ['c'], out: '' },
  ])
  expect(reviewRunsOf('')).toEqual([])
  expect(reviewRunsOf(null)).toEqual([])
  expect(reviewRunsOf('[1,2]\n"글"\n{"nodes":"a"}')).toEqual([])
  // the boxes' words, and the names the picture itself draws
  expect(reviewLabelsOf(FLOW_BOXES)).toEqual({ a: '시작', b: '가르기', c: '만들기', d: '거절' })
  expect(reviewLabelsOf('{ not json')).toBeNull()
  expect(reviewLabelsOf('{"title":"x"}')).toBeNull()
  expect(reviewIdsOf(FLOW_SVG)).toEqual(FLOW_IDS)
  expect(reviewIdsOf('<svg><g class="node k-step" id="n-x{}"></g><g class="node k-step" id="n-ok_1"></g></svg>').nodes).toEqual(['ok_1'])
  // what the card is drawn from: nothing without the boxes file, nothing without a picture
  expect(reviewDataOf(FLOW_HTML, FLOW_TRACE, FLOW_BOXES)).toEqual({ svg: FLOW_SVG, steps: runs, labels: { a: '시작', b: '가르기', c: '만들기', d: '거절' } })
  expect(reviewDataOf(FLOW_HTML, null, FLOW_BOXES)?.steps).toEqual([])
  expect(reviewDataOf(FLOW_HTML, FLOW_TRACE, null)).toBeNull()
  expect(reviewDataOf('<p>그림 없음</p>', FLOW_TRACE, FLOW_BOXES)).toBeNull()
})

test('pane-review R2 순수함수 — 한 단계가 칠하는 것과 색 넣기: 지금 · 지난 칸과 화살표의 규칙이 style 에 있고, 본체의 그림은 그대로다', () => {
  const runs = reviewRunsOf(FLOW_TRACE)
  // the second step: its boxes and the arrow between them are now; what the first step painted and this one does not is seen
  const second = reviewView(runs, 1, FLOW_IDS)
  expect(second).toEqual({ at: 1, count: 3, now: ['n-b', 'n-c', 'e-b--c'], seen: ['n-a', 'e-a--b'], visited: 3, total: 4, isLast: false, untried: 1 })
  expect(reviewView(runs, 0, FLOW_IDS)).toMatchObject({ now: ['n-a', 'n-b', 'e-a--b'], seen: [], visited: 2 })
  expect(reviewView(runs, 2, FLOW_IDS)).toMatchObject({ now: ['n-c'], seen: ['n-a', 'n-b', 'e-a--b', 'e-b--c'], visited: 3, isLast: true, untried: 1 })
  // a step past either end is the nearest one; a box or an arrow the picture does not draw is left out
  expect(reviewView(runs, 9, FLOW_IDS).at).toBe(2)
  expect(reviewView(runs, -3, FLOW_IDS).at).toBe(0)
  expect(reviewView([{ label: 'x', ok: true, cmd: '', nodes: ['c', 'a', 'zz'], out: '' }], 0, FLOW_IDS).now).toEqual(['n-c', 'n-a'])
  expect(reviewView([], 0, FLOW_IDS)).toEqual({ at: 0, count: 0, now: [], seen: [], visited: 0, total: 4, isLast: false, untried: 4 })

  const painted = reviewPaint(FLOW_SVG, second.now, second.seen, 'dark')
  const style = painted.match(/<style>(.*?)<\/style>/)?.[1] ?? ''
  // the step in view: blue boxes with dark bold words, a thicker blue arrow
  expect(style).toContain('#n-b .shape,#n-c .shape{fill:#4f8cff;stroke:#4f8cff}')
  expect(style).toContain('#n-b text,#n-c text{fill:#06121f;font-weight:600}')
  expect(style).toContain('#e-b--c .ln{stroke:#4f8cff;stroke-width:2.5}')
  expect(style).toContain('#e-b--c .hd{fill:#4f8cff}')
  // what a step before went through: green
  expect(style).toContain('#n-a .shape{fill:#153326;stroke:#3fb950}')
  expect(style).toContain('#e-a--b .ln{stroke:#3fb950}')
  // the colours as drawn, and — while the log replays — what no step went through yet is dimmed
  expect(style).toContain('.node .shape{fill:#161b22;stroke:#6e7681;stroke-width:1.5}')
  expect(style).toContain('.node .shape{stroke:#3d444d}.node text{fill:#8b949e}')
  expect(style).not.toContain('#n-d')
  // the core's picture is as written: one style element after the opening tag, which gets the svg namespace and a size
  expect(painted.match(/<style>/g)).toHaveLength(1)
  expect(painted.startsWith('<svg viewBox="0 0 200 320" role="img" aria-label="demo 흐름" xmlns="http://www.w3.org/2000/svg" width="200" height="320"><style>')).toBe(true)
  expect(painted.endsWith(FLOW_SVG.slice(FLOW_SVG.indexOf('>') + 1))).toBe(true)
  expect(painted.replace(/<style>.*?<\/style>/, '').replace(' xmlns="http://www.w3.org/2000/svg" width="200" height="320"', '')).toBe(FLOW_SVG)
  // a wider picture is drawn 300 wide, its height in step; a size the picture has is kept
  expect(reviewPaint('<svg viewBox="0 0 380 892"><g/></svg>', [], [], 'dark')).toContain('width="300" height="704"')
  expect(reviewPaint('<svg xmlns="http://www.w3.org/2000/svg" width="90" height="40" viewBox="0 0 380 892"><g/></svg>', [], [], 'dark').startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="90" height="40" viewBox="0 0 380 892"><style>')).toBe(true)
  // before anything was run: the colours as drawn only — no step colour, nothing dimmed
  const before = reviewPaint(FLOW_SVG, [], [], 'dark', false)
  expect(before).not.toContain('#3d444d')
  expect(before).not.toContain('#n-')
  // both looks: the light values alone, or (auto) the dark ones with the light ones under the surface's own choice
  expect(reviewPaint(FLOW_SVG, second.now, second.seen, 'light')).toContain('#n-b .shape,#n-c .shape{fill:#0b6bcb;stroke:#0b6bcb}')
  expect(reviewPaint(FLOW_SVG, second.now, second.seen, 'light')).not.toContain('#4f8cff')
  const auto = reviewPaint(FLOW_SVG, second.now, second.seen)
  expect(auto).toContain('#n-b .shape,#n-c .shape{fill:#4f8cff;stroke:#4f8cff}')
  expect(auto).toContain('@media (prefers-color-scheme:light){')
  expect(auto.slice(auto.indexOf('@media'))).toContain('#n-b .shape,#n-c .shape{fill:#0b6bcb;stroke:#0b6bcb}')
  // and last the rules that follow the app's own text colour, for an app whose look differs from the system's
  expect(auto.slice(auto.indexOf('@supports'))).toContain('#n-b .shape,#n-c .shape{fill:rgb(from currentColor ')
  // a name a style rule cannot carry safely makes no rule; a text that is no svg comes back as it is
  expect(reviewPaint(FLOW_SVG, ['n-a}*{display:none', 'n-b'], [], 'dark')).not.toContain('display:none')
  expect(reviewPaint('<p>그림 아님</p>', ['n-a'], [])).toBe('<p>그림 아님</p>')
})

test('pane-review R3 순수함수 — 단계 넘김은 양 끝에서 멈추고, 로그 한 장과 지난 칸의 줄을 만든다', () => {
  expect([reviewMove(0, 'prev', 3), reviewMove(0, 'next', 3), reviewMove(1, 'next', 3), reviewMove(2, 'next', 3), reviewMove(2, 'prev', 3), reviewMove(2, 'first', 3)]).toEqual([0, 1, 2, 2, 1, 0])
  expect([reviewMove(0, 'next', 0), reviewMove(0, 'prev', 0), reviewMove(5, 'next', 1), reviewMove(Number.NaN, 'next', 3)]).toEqual([0, 0, 0, 1])

  const runs = reviewRunsOf(FLOW_TRACE)
  const labels = reviewLabelsOf(FLOW_BOXES) ?? {}
  expect(reviewLogCard(runs[1] as never, 1, labels)).toEqual({ title: '2. S2 갈래', isOk: false, result: '실패', last: '→ 만들기', cmd: '$ bash tests/two.sh', out: 'bad S2 갈래\n둘째 줄' })
  expect(reviewLogCard(runs[0] as never, 0, labels)).toMatchObject({ title: '1. S1 첫 걸음', isOk: true, result: '통과', last: '→ 가르기' })
  // nothing written, no command, a last box the boxes file does not name: those lines are left out
  expect(reviewLogCard({ label: '', ok: true, cmd: '', nodes: ['zz'], out: ' \n' }, 4, labels)).toEqual({ title: '5. 이름 없는 단계', isOk: true, result: '통과', last: null, cmd: null, out: null })
  // a long output: its end only
  const long = reviewLogCard({ label: 'x', ok: true, cmd: 'c', nodes: [], out: `${'앞'.repeat(900)}끝` }, 0, labels).out ?? ''
  expect(long).toHaveLength(601)
  expect(long.startsWith('…')).toBe(true)
  expect(long.endsWith('끝')).toBe(true)

  // how many boxes were gone through; at the last step, how many no run went through
  expect(reviewCountLine(reviewView(runs, 1, FLOW_IDS))).toBe('칸 4개 중 3개를 지남')
  expect(reviewCountLine(reviewView(runs, 2, FLOW_IDS))).toBe('칸 4개 중 3개를 지남 · 돌려 보지 않은 갈래 1개')
  expect(reviewCountLine(reviewView(runs, 2, { nodes: ['a', 'b', 'c'], edges: [] }))).toBe('칸 3개 중 3개를 지남 · 돌려 보지 않은 갈래 없음')
  // the folded card's one line
  expect(reviewSummary(reviewView(runs, 1, FLOW_IDS))).toBe('2 / 3 단계 · 칸 4개 중 3개 지남')
  expect(reviewSummary(reviewView([], 0, FLOW_IDS))).toBe('만들기 전 — 흐름 그림')
})

test('pane-review R4 창 — 기록이 없는 계획: 검토 칸이 위 카드 아래 · 계획 위에 있고, 색 없는 그림과 칸 · 화살표 수, 안내 줄이 보인다', async ($, on) => {
  reviewPlanKit(on)
  await start($)
  const nodes = await drawnNodes($)
  const texts = textsOf(nodes)
  for (const said of ['검토', '만들기 전 — 흐름 그림', '칸 4 · 화살표 3', '아직 돌린 기록이 없습니다. 만든 뒤에는 이 그림 위에서 실제 로그가 재생됩니다.']) expect(texts).toContain(said)
  const picture = reviewPicture(nodes)
  expect(picture?.props?.alt).toBe('흐름 그림')
  const source = String(picture?.props?.source)
  expect(source).toContain('<style>.node .shape{fill:#161b22')
  expect(source).not.toContain('#n-')
  expect(source).not.toContain('#3d444d')
  expect(source.endsWith(FLOW_SVG.slice(FLOW_SVG.indexOf('>') + 1))).toBe(true)
  // the picture takes its own width (up to the pane's): no width is forced on the element
  expect(picture?.props?.width).toBeUndefined()
  // nothing to step through, and no page up to open: no button but the card's own title line
  expect(keyed(nodes, 'Button', 'review-')).toEqual([])
  for (const none of ['지금 단계', '실제 로그 재생']) expect(texts).not.toContain(none)
  // the place: under the top cards, over the plan
  const drawn = await drawnText($)
  const at = (part: string) => {
    expect(drawn).toContain(part)

    return drawn.indexOf(part)
  }
  expect(at('저장해 둔 일(기어)')).toBeLessThan(at('만들기 전 — 흐름 그림'))
  expect(at('만들기 전 — 흐름 그림')).toBeLessThan(at('"key":"fold-plan"'))
  expect(at('"key":"fold-plan"')).toBeLessThan(at('단계 흐름'))
})

test('pane-review R5 창 — 기록이 있는 계획: 이전 · 다음으로 단계를 넘기면 그림의 색 · 로그 한 장 · 지난 칸의 줄이 그 단계의 것이 되고, 양 끝에서 멈춘다', async ($, on) => {
  // the replay's beat waits on the clock: the test's own clock holds it
  mock.clock(on, { now: 1_000_000 })
  reviewPlanKit(on, { trace: FLOW_TRACE, isClockMocked: true })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await stepCount(ui)).toBe('1 / 3')
  expect(await labelsOf(ui, ['review-prev', 'review-next', 'review-play'])).toEqual(['이전', '다음', '재생'])
  // no gallery page is up: no button for the large screen
  expect(await has(ui, 'review-big')).toBe(false)
  const first = textsOf(await drawnNodes($))
  for (const said of ['실제 로그 재생', '1. S1 첫 걸음', '통과', '→ 가르기', '$ bash tests/one.sh', 'ok S1 첫 걸음', '칸 4개 중 2개를 지남', '지금 단계', '앞에서 지난 칸', '아직 안 지난 칸', '끝까지 넘겨도 색이 없는 칸 = 돌려 보지 않은 갈래']) expect(first).toContain(said)

  await ui.press({ key: 'review-next' })
  expect(await stepCount(ui)).toBe('2 / 3')
  const nodes = await drawnNodes($)
  const picture = reviewPicture(nodes)
  expect(picture?.props?.alt).toBe('흐름 그림 2 / 3')
  const source = String(picture?.props?.source)
  expect(source).toContain('#n-b .shape,#n-c .shape{fill:#4f8cff;stroke:#4f8cff}')
  expect(source).toContain('#n-a .shape{fill:#153326;stroke:#3fb950}')
  expect(source.length).toBeLessThanOrEqual(REVIEW_SVG_LIMIT)
  const second = textsOf(nodes)
  for (const said of ['2. S2 갈래', '실패', '→ 만들기', '$ bash tests/two.sh', 'bad S2 갈래\n둘째 줄', '칸 4개 중 3개를 지남']) expect(second).toContain(said)
  expect(second).not.toContain('1. S1 첫 걸음')

  // the last step says how many boxes no run went through, and a press past it stays there
  await ui.press({ key: 'review-next' })
  await ui.press({ key: 'review-next' })
  expect(await stepCount(ui)).toBe('3 / 3')
  expect(textsOf(await drawnNodes($))).toContain('칸 4개 중 3개를 지남 · 돌려 보지 않은 갈래 1개')
  for (let press = 0; press < 4; press += 1) await ui.press({ key: 'review-prev' })
  expect(await stepCount(ui)).toBe('1 / 3')

  // 재생: the button says 멈춤 while the replay runs — from the first step here — and a press stops it
  await ui.press({ key: 'review-play' })
  expect(await labelOf(ui, 'review-play')).toBe('멈춤')
  await ui.press({ key: 'review-play' })
  expect(await labelOf(ui, 'review-play')).toBe('재생')
  // a press on 이전 · 다음 stops a replay too
  await ui.press({ key: 'review-play' })
  await ui.press({ key: 'review-next' })
  expect(await labelOf(ui, 'review-play')).toBe('재생')
  expect(await stepCount(ui)).toBe('2 / 3')
  await ui.unmount()
})

test('pane-review R5b 창 — 재생은 박자마다 다음 단계로 넘어가 끝에서 멈추고, 끝에서 누르면 처음부터 다시 돈다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  reviewPlanKit(on, { trace: FLOW_TRACE, isClockMocked: true })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'review-play' })
  expect(await stepCount(ui)).toBe('1 / 3')
  expect(await labelOf(ui, 'review-play')).toBe('멈춤')
  // short of a beat nothing moves; each beat is one step on
  await clock.advance(REVIEW_PLAY_MS - 100)
  expect(await stepCount(ui)).toBe('1 / 3')
  await clock.advance(100)
  expect(await stepCount(ui)).toBe('2 / 3')
  expect(await labelOf(ui, 'review-play')).toBe('멈춤')
  // the second beat is the last of the three steps: the replay stops by itself, and no later beat moves anything
  await clock.advance(REVIEW_PLAY_MS)
  expect(await stepCount(ui)).toBe('3 / 3')
  expect(await labelOf(ui, 'review-play')).toBe('재생')
  await clock.advance(REVIEW_PLAY_MS * 3)
  expect(await stepCount(ui)).toBe('3 / 3')
  // pressed at the end: from the first step again
  await ui.press({ key: 'review-play' })
  expect(await stepCount(ui)).toBe('1 / 3')
  expect(await labelOf(ui, 'review-play')).toBe('멈춤')
  await ui.press({ key: 'review-play' })
  expect(await labelOf(ui, 'review-play')).toBe('재생')
  await clock.advance(REVIEW_PLAY_MS * 2)
  expect(await stepCount(ui)).toBe('1 / 3')
  await ui.unmount()
})

test('pane-review R5c 창 — 갤러리 페이지가 올라가 있으면 "큰 화면"이 그 페이지를 앱 안에서 열고(크게 보기와 같은 길), 그림이 한도를 넘으면 그림 대신 한 줄이다', async ($, on) => {
  const a = await galleryPressKit($, on)
  await $.command.run({ command: 'scv-gallery', args: '' } as never)
  await settle()
  expect(a.tool.publishes()).toHaveLength(1)
  // the plan's review files: read with the project at the next start
  a.kit.extra['scv/promote/a/FLOW.json'] = FLOW_BOXES
  a.kit.extra['scv/promote/a/evidence/flow.html'] = FLOW_HTML
  a.kit.extra['scv/promote/a/TRACE.jsonl'] = FLOW_TRACE
  await start($)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await labelOf(ui, 'review-big')).toBe('큰 화면')
  await ui.press({ key: 'review-big' })
  await settle()
  expect(a.tool.opens().map(({ tool, action, url }) => ({ tool, action, url }))).toEqual([{ tool: 'Artifact', action: 'open', url: GAL_URL }])
  await ui.unmount()
  // before anything was run the same control reads 큰 화면으로 보기
  delete a.kit.extra['scv/promote/a/TRACE.jsonl']
  await start($)
  await settle()
  expect(keyed(await drawnNodes($), 'Button', 'review-big').map(button => button.props?.label)).toEqual(['큰 화면으로 보기'])
  // a picture over what the pane can carry: one line in its place, the rest of the card as it is
  a.kit.extra['scv/promote/a/evidence/flow.html'] = FLOW_HTML.replace('</svg>', `<!--${'x'.repeat(REVIEW_SVG_LIMIT)}--></svg>`)
  await start($)
  await settle()
  const big = await drawnNodes($)
  expect(reviewPicture(big)).toBeUndefined()
  expect(textsOf(big)).toContain('그림이 너무 커서 창에 싣지 못합니다 — 큰 화면에서 보세요.')
  expect(textsOf(big)).toContain('칸 4 · 화살표 3')
})

test('pane-review R6 창 — 검토 자료가 끔이거나, 흐름 자료가 없는 계획이거나, 계획이 없으면 검토 칸이 없다', async ($, on) => {
  const kit = reviewPlanKit(on, { trace: FLOW_TRACE, settings: '{"SCV_REVIEW_VISUAL":"off"}' })
  await start($)
  const off = await drawnNodes($)
  expect(textsOf(off)).not.toContain('검토')
  expect(reviewPicture(off)).toBeUndefined()
  // switched on again: the card is there at the next refresh
  kit.extra['scv/scv_settings.json'] = '{"SCV_REVIEW_VISUAL":"flow"}'
  await start($)
  expect(textsOf(await drawnNodes($))).toContain('검토')
  // the boxes file is gone: no card, whatever else the folder holds
  delete kit.extra['scv/promote/a/FLOW.json']
  await start($)
  const bare = await drawnNodes($)
  expect(textsOf(bare)).not.toContain('검토')
  expect(reviewPicture(bare)).toBeUndefined()
})

test('pane-review R6b 창 — 계획이 없는 화면에는 검토 칸을 두지 않는다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  kit.extra['scv/promote/a/FLOW.json'] = FLOW_BOXES
  kit.extra['scv/promote/a/evidence/flow.html'] = FLOW_HTML
  await start($)
  const nodes = await drawnNodes($)
  expect(textsOf(nodes)).not.toContain('검토')
  expect(reviewPicture(nodes)).toBeUndefined()
})

test('pane-review R7 원격 창 — 작업 세션이 보낸 그림과 기록으로 같은 칸을 그리고, 단계 번호는 보는 쪽 것이다. 옛 판 작업 세션이면 칸이 없다', async ($, on) => {
  const data = reviewDataOf(FLOW_HTML, FLOW_TRACE, FLOW_BOXES)
  if (!data) throw new Error('fixture')
  const wire = reviewWire(data)
  if (!wire) throw new Error('fixture')
  // pure: what is sent — the picture, the runs with each output's end, the boxes' words, under a mark of the whole
  expect(Object.keys(wire).sort()).toEqual(['labels', 'mark', 'steps', 'svg'])
  expect({ svg: wire.svg, steps: wire.steps, labels: wire.labels }).toEqual(data)
  expect(reviewWire(null)).toBeNull()
  expect(reviewWireMark(wire)).toEqual({ mark: wire.mark })
  expect(reviewWireMark(null)).toBeNull()
  const long = { ...data, steps: data.steps.map(step => ({ ...step, out: `${'x'.repeat(1000)}끝` })) }
  expect(reviewWire(long)?.steps.map(step => step.out.length)).toEqual([300, 300, 300])
  expect(reviewWire(long)?.steps[0]?.out.endsWith('끝')).toBe(true)
  expect(reviewWire(long)?.mark).not.toBe(wire.mark)
  // over the room: the outputs are left out; still over it: nothing is sent
  const bare = JSON.stringify({ svg: data.svg, steps: data.steps.map(step => ({ ...step, out: '' })), labels: data.labels }).length
  expect(reviewWire(long, bare + 20)?.steps.map(step => step.out)).toEqual(['', '', ''])
  expect(reviewWire(long, bare - 1)).toBeNull()
  // pure: what a viewer takes — the whole, or (a mark alone) what it holds under that mark; anything else is no card
  expect(takeReviewWire(JSON.parse(JSON.stringify(wire)), null)).toEqual(wire)
  expect(takeReviewWire({ mark: wire.mark }, wire)).toEqual(wire)
  expect(takeReviewWire({ mark: wire.mark }, null)).toBeNull()
  expect(takeReviewWire({ mark: 'another' }, wire)).toBeNull()
  for (const wrong of [undefined, null, 'x', {}, { svg: FLOW_SVG }, { mark: 'm', svg: FLOW_SVG, steps: 'x', labels: {} }, { mark: 'm', svg: 'x'.repeat(REVIEW_SVG_LIMIT + 1), steps: [], labels: {} }]) expect(takeReviewWire(wrong, wire)).toBeNull()
  expect(takeReviewWire({ mark: 'm', svg: FLOW_SVG, steps: [{ label: 'ok', ok: true, cmd: 'c', nodes: ['a'], out: 'o' }, { label: 'no nodes' }, 7], labels: { a: '시작', b: 3 } }, null)).toEqual({
    mark: 'm',
    svg: FLOW_SVG,
    steps: [{ label: 'ok', ok: true, cmd: 'c', nodes: ['a'], out: 'o' }],
    labels: { a: '시작' },
  })

  const env = await startViewer($, on)
  await hostSends($, HOST_STATE({ review: wire, inView: 'p' }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await stepCount(ui)).toBe('1 / 3')
  expect(reviewPicture(await drawnNodes($))?.props?.alt).toBe('흐름 그림 1 / 3')
  // a press moves this pane's own step, and sends the working session nothing
  await ui.press({ key: 'review-next' })
  expect(await stepCount(ui)).toBe('2 / 3')
  expect(actsOf(env)).toEqual([])
  // a later state carries the mark alone: the card stays, at the step this viewer left it
  await hostSends($, HOST_STATE({ review: { mark: wire.mark }, inView: 'p' }))
  expect(await stepCount(ui)).toBe('2 / 3')
  expect(textsOf(await drawnNodes($))).toContain('2. S2 갈래')
  // the working session looks at another plan than this pane: its picture is not drawn over this one
  await hostSends($, HOST_STATE({ review: { mark: wire.mark }, inView: 'another-plan' }))
  expect(await stepCount(ui)).toBeUndefined()
  // a working session of a version before the card sends none: no card
  await hostSends($, HOST_STATE({ inView: 'p' }))
  expect(textsOf(await drawnNodes($))).not.toContain('검토')
  expect(reviewPicture(await drawnNodes($))).toBeUndefined()
  await ui.unmount()
})

test('pane-review R8 작업 세션 — 그림과 기록을 한 번 보내고, 같은 것이면 다음부터는 표시만 보낸다', async ($, on) => {
  const kit = reviewPlanKit(on, { trace: FLOW_TRACE })
  await start($)
  await $.session.receive(hello())
  const first = lastSent(kit).review as { mark: string; svg?: string; steps?: unknown[]; labels?: unknown }
  expect(first.svg).toBe(FLOW_SVG)
  expect(first.steps).toHaveLength(3)
  expect(first.labels).toEqual({ a: '시작', b: '가르기', c: '만들기', d: '거절' })
  // the state goes again (the answer to a press): the picture and the log are the same — the mark alone
  await actFrom($, { do: 'galleryOpen' })
  await settle()
  expect(lastSent(kit).review).toEqual({ mark: first.mark })
  // a viewer that asks anew is sent the whole again
  await $.session.receive(hello())
  expect((lastSent(kit).review as { svg?: string }).svg).toBe(FLOW_SVG)
  // the log grew: the whole goes again, under another mark
  kit.extra['scv/promote/a/TRACE.jsonl'] = `${FLOW_TRACE}\n${JSON.stringify({ label: 'S4 더', cmd: 'bash tests/four.sh', exit: 0, nodes: ['b', 'd'], ok: true, out: '' })}`
  await start($)
  await $.session.receive(hello())
  const grown = lastSent(kit).review as { mark: string; steps?: unknown[] }
  expect(grown.steps).toHaveLength(4)
  expect(grown.mark).not.toBe(first.mark)
})

// ── after pane 0.24.0: a plan made without a flow picture is said so, where the review card would be ──
// (a plan written without SCV's plan action has no picture; the pane used to pass it over in silence)
import { REVIEW_NONE_LINE, reviewMissingLine, reviewNoneOf } from './model'

test('pane-review R9 순수함수 — 흐름 그림 없는 계획의 한 줄: 검토 자료가 켜져 있고 본체가 만들 줄 알 때, 읽어서 없음을 확인한 계획에만', () => {
  // which plan may be said so: the one found without a picture — not when switched off, not without the script
  expect(reviewNoneOf('replay', true, 'a')).toBe('a')
  expect(reviewNoneOf('flow', true, 'a')).toBe('a')
  expect(reviewNoneOf('off', true, 'a')).toBeNull()
  expect(reviewNoneOf('replay', false, 'a')).toBeNull()
  expect(reviewNoneOf('replay', true, null)).toBeNull()
  // the line: for the plan in view alone, and never beside a picture
  expect(reviewMissingLine('a', 'a', false)).toBe(REVIEW_NONE_LINE)
  expect(reviewMissingLine('a', 'a', true)).toBeNull()
  expect(reviewMissingLine('a', 'b', false)).toBeNull()
  expect(reviewMissingLine(null, 'a', false)).toBeNull()
  expect(reviewMissingLine('a', null, false)).toBeNull()
  expect(REVIEW_NONE_LINE).toBe('검토 자료 없음 — 이 계획은 흐름 그림 없이 만들어졌음')
})

test('pane-review R10 창 — 흐름 자료가 없는 계획은 검토 칸 자리에 한 줄이 보이고, 그림이 있거나 검토 자료가 끔이거나 계획이 없으면 줄이 없다', async ($, on) => {
  const kit = reviewPlanKit(on, { hasBoxes: false })
  // the SCV installed here makes no review material (an older one): nothing is said
  await start($)
  expect(textsOf(await drawnNodes($))).not.toContain(REVIEW_NONE_LINE)
  kit.extra['scripts/flow.sh'] = '#!/usr/bin/env bash\n'
  await start($)
  const bare = await drawnNodes($)
  expect(textsOf(bare)).toContain(REVIEW_NONE_LINE)
  expect(textsOf(bare)).not.toContain('검토')
  expect(reviewPicture(bare)).toBeUndefined()
  // the place: where the card would be — under the top cards, over the plan
  const drawn = await drawnText($)
  expect(drawn.indexOf('저장해 둔 일(기어)')).toBeLessThan(drawn.indexOf(REVIEW_NONE_LINE))
  expect(drawn.indexOf(REVIEW_NONE_LINE)).toBeLessThan(drawn.indexOf('"key":"fold-plan"'))
  // the picture is made: the card is there, and the line is gone
  kit.extra['scv/promote/a/FLOW.json'] = FLOW_BOXES
  await start($)
  const made = await drawnNodes($)
  expect(textsOf(made)).toContain('검토')
  expect(textsOf(made)).not.toContain(REVIEW_NONE_LINE)
  // the picture is gone again, and review material is switched off: neither card nor line
  delete kit.extra['scv/promote/a/FLOW.json']
  kit.extra['scv/scv_settings.json'] = '{"SCV_REVIEW_VISUAL":"off"}'
  await start($)
  const off = await drawnNodes($)
  expect(textsOf(off)).not.toContain(REVIEW_NONE_LINE)
  expect(textsOf(off)).not.toContain('검토')
})

test('pane-review R10b 창 — 계획이 없는 화면에는 그 줄도 없다', async ($, on) => {
  const kit = engine(on, {})
  withProject(kit)
  await start($)
  expect(textsOf(await drawnNodes($))).not.toContain(REVIEW_NONE_LINE)
})

test('pane-review R11 원격 창 — 작업 세션이 흐름 그림 없는 계획이라고 알리면 같은 줄이 보이고, 다른 계획을 보거나 옛 판 작업 세션이면 줄이 없다', async ($, on) => {
  await startViewer($, on)
  await hostSends($, HOST_STATE({ inView: 'p', reviewNone: 'p' }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(textsOf(await drawnNodes($))).toContain(REVIEW_NONE_LINE)
  // the working session looks at another plan than this pane: nothing is said of this one
  await hostSends($, HOST_STATE({ inView: 'another-plan', reviewNone: 'another-plan' }))
  expect(textsOf(await drawnNodes($))).not.toContain(REVIEW_NONE_LINE)
  // a working session of a version before the line sends none; anything but a name is none
  await hostSends($, HOST_STATE({ inView: 'p' }))
  expect(textsOf(await drawnNodes($))).not.toContain(REVIEW_NONE_LINE)
  await hostSends($, HOST_STATE({ inView: 'p', reviewNone: 7 }))
  expect(textsOf(await drawnNodes($))).not.toContain(REVIEW_NONE_LINE)
  await ui.unmount()
})

test('pane-review R12 작업 세션 — 흐름 그림 없는 계획의 이름을 보내고, 그림이 있거나 검토 자료가 끔이면 보내지 않는다', async ($, on) => {
  const kit = reviewPlanKit(on, { hasBoxes: false })
  kit.extra['scripts/flow.sh'] = '#!/usr/bin/env bash\n'
  await start($)
  await $.session.receive(hello())
  expect(lastSent(kit).reviewNone).toBe('a')
  expect(lastSent(kit).review).toBeNull()
  kit.extra['scv/promote/a/FLOW.json'] = FLOW_BOXES
  await start($)
  await $.session.receive(hello())
  expect(lastSent(kit).reviewNone).toBeNull()
  delete kit.extra['scv/promote/a/FLOW.json']
  kit.extra['scv/scv_settings.json'] = '{"SCV_REVIEW_VISUAL":"off"}'
  await start($)
  await $.session.receive(hello())
  expect(lastSent(kit).reviewNone).toBeNull()
})

test('pane-review R13 영어 · 일본어를 고르면 그 줄에 한글이 남지 않는다', () => {
  expect(toLang(PACKS.english ?? null)(REVIEW_NONE_LINE)).toBe('No review material — this plan was made without a flow chart')
  expect(toLang(PACKS.japanese ?? null)(REVIEW_NONE_LINE)).toBe('レビュー資料なし — この計画はフロー図なしで作られました')
})

test('fold F1 순수함수 — 접은 칸의 기억을 읽고(옛 더 보기 값을 이어받음), 뒤집고, 접은 줄의 요약을 만든다', () => {
  // as the pane was before cards folded: all open — but the plugins' order, the word dictionary and 더 보기, folded at first
  expect(foldOf(undefined)).toEqual(DEFAULT_FOLDS)
  expect(FOLD_IDS.filter(id => DEFAULT_FOLDS[id])).toEqual(['order', 'words', 'more'])
  // nothing kept yet: 더 보기 takes over what the older key said of it
  expect(foldOf(undefined, true).more).toBe(false)
  expect(foldOf(undefined, false).more).toBe(true)
  expect(foldOf(null, true)).toEqual({ ...DEFAULT_FOLDS, more: false })
  // a kept value wins over the older key; a card it does not name, or names wrongly, keeps its default
  expect(foldOf({ plan: true, more: true }, true)).toEqual({ ...DEFAULT_FOLDS, plan: true, more: true })
  expect(foldOf({ plan: 'yes', limits: true, other: true })).toEqual({ ...DEFAULT_FOLDS, limits: true })
  expect(foldOf('x')).toEqual(DEFAULT_FOLDS)
  // a press on a title line
  const once = foldToggled(DEFAULT_FOLDS, 'plan')
  expect(once).toEqual({ ...DEFAULT_FOLDS, plan: true })
  expect(foldToggled(once, 'plan')).toEqual(DEFAULT_FOLDS)
  expect(DEFAULT_FOLDS.plan).toBe(false)

  // the one line a folded card keeps
  expect(foldSummary('limits', { version: '0.24.0', contextPercent: 41.4 })).toBe('버전 0.24.0 · 컨텍스트 41%')
  expect(foldSummary('limits', { version: null, contextPercent: 12 })).toBe('컨텍스트 12%')
  expect(foldSummary('limits', {})).toBe('')
  expect(foldSummary('switch', { isAskAll: false, review: '흐름 + 재생' })).toBe('끝에서만 물음 · 검토: 흐름 + 재생')
  expect(foldSummary('switch', { isAskAll: true, review: null })).toBe('결정마다 물음')
  expect(foldSummary('gears', { gears: 3 })).toBe('3')
  expect(foldSummary('review', { reviewLine: '6 / 10 단계 · 칸 11개 중 7개 지남' })).toBe('6 / 10 단계 · 칸 11개 중 7개 지남')
  expect(foldSummary('plan', { planTitle: '검토 자료 — 만들기 전 흐름 그림, 만든 뒤 재생 화면', stepsDone: 11, stepsTotal: 18 })).toBe('검토 자료 — 만들기 전 흐름 … · 11/18')
  expect(foldSummary('plan', { planTitle: '짧은 계획', stepsDone: 0, stepsTotal: 3 })).toBe('짧은 계획 · 0/3')
  expect(foldSummary('lead', { leadLine: '에이전트 1명 · 끝난 일 3개' })).toBe('에이전트 1명 · 끝난 일 3개')
  expect(foldSummary('lead', {})).toBe('')
  expect(foldSummary('agents', { agentsWorking: 1 })).toBe('1 일하는 중')
  expect(foldSummary('agents', { agentsWorking: 0 })).toBe('')
  expect(foldSummary('gallery', { gallery: 12 })).toBe('12')
  expect(foldSummary('words', { words: 3 })).toBe('3')
  expect(foldSummary('more', {})).toBe('요약 · 진행률 · 시험 결과')
})

const FOLD_STORE = 'scv-dashboard:folds:/work'
const foldLine = async ($: Engine, key: string) => rowText(keyed(await drawnNodes($), 'Button', key)[0])

test('fold F2 창 — 칸마다 제목 줄이 단추다: 누르면 접히고 요약이 남으며, 접은 상태를 프로젝트마다 기억해 새 세션에서도 그대로다', async ($, on) => {
  const kit = reviewPlanKit(on, { trace: FLOW_TRACE })
  kit.extra['scv/words/WORDS.tsv'] = WORDS_TSV
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // at first every card is open, as the pane was (더 보기 as the older key says: open in this kit)
  expect(await foldLine($, 'fold-switch')).toBe('[▾ 설정]')
  expect(await foldLine($, 'fold-review')).toBe('[▾ 검토 실제 로그 재생]')
  expect(await foldLine($, 'fold-plan')).toBe('[▾ 계획]')
  expect(await foldLine($, 'more-toggle')).toBe('[▾ 더 보기]')
  expect(textsOf(await drawnNodes($))).toContain('진행률')
  expect(kit.store.get(FOLD_STORE)).toBeUndefined()

  // the plan card folded: its band, picker, status and step flow are gone — one line with the title and the steps done
  await ui.press({ key: 'fold-plan' })
  expect(await foldLine($, 'fold-plan')).toBe('[▸ 계획 검토 자료 계획 · 1/3]')
  const folded = await drawnText($)
  for (const gone of ['단계 흐름', '상태: ']) expect(folded).not.toContain(gone)
  expect(kit.store.get(FOLD_STORE)).toMatchObject({ plan: true, review: false, more: false })
  // the review card and the settings card, each with its own line
  await ui.press({ key: 'fold-review' })
  expect(await foldLine($, 'fold-review')).toBe('[▸ 검토 1 / 3 단계 · 칸 4개 중 2개 지남]')
  expect(reviewPicture(await drawnNodes($))).toBeUndefined()
  await ui.press({ key: 'fold-switch' })
  expect(await foldLine($, 'fold-switch')).toBe('[▸ 설정 결정마다 물음]')
  expect(await drawnText($)).not.toContain('결정마다 물어보기')
  // 더 보기 folds like every card, and the older key follows it
  await ui.press({ key: 'more-toggle' })
  expect(await foldLine($, 'more-toggle')).toBe('[▸ 더 보기 요약 · 진행률 · 시험 결과]')
  expect(textsOf(await drawnNodes($))).not.toContain('진행률')
  expect(kit.store.get('scv-dashboard:more')).toBe(false)
  expect(kit.store.get(FOLD_STORE)).toEqual({ ...DEFAULT_FOLDS, plan: true, review: true, switch: true, more: true })
  await ui.unmount()

  // a new session of the project: the cards are as they were left
  await start($)
  expect(await foldLine($, 'fold-plan')).toBe('[▸ 계획 검토 자료 계획 · 1/3]')
  expect(await foldLine($, 'fold-review')).toBe('[▸ 검토 1 / 3 단계 · 칸 4개 중 2개 지남]')
  expect(await foldLine($, 'more-toggle')).toBe('[▸ 더 보기 요약 · 진행률 · 시험 결과]')
  // … and a press opens one again
  const again = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await again.press({ key: 'fold-plan' })
  expect(await foldLine($, 'fold-plan')).toBe('[▾ 계획]')
  expect(await drawnText($)).toContain('단계 흐름')
  expect(kit.store.get(FOLD_STORE)).toMatchObject({ plan: false, review: true })
  await again.unmount()
})

test('fold F2b 창 — 접은 상태 · 에이전트 · 갤러리 칸의 줄: 창의 버전과 컨텍스트 채움 · 사용 한도, 일하는 에이전트 수, 모은 것의 수', async ($, on) => {
  const kit = versionKit(on)
  agentEngine(on)
  on('session.usage', () => ({ value: { rateLimits: LIMITS, context: { percent: 41.2 } } }) as never)
  kit.store.set('scv-dashboard:gallery:/work', shelfStored(threeShelf()))
  await start($)
  await settle()
  await spawnMore($, '테스트 조사')
  const open = await drawnText($)
  for (const shown of ['"폴더"', '[Explore] [haiku] [뒤에서]', '가득 참']) expect(open).toContain(shown)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (const key of ['fold-limits', 'fold-agents', 'fold-gallery']) await ui.press({ key })
  expect([await foldLine($, 'fold-limits'), await foldLine($, 'fold-agents'), await foldLine($, 'fold-gallery')]).toEqual(['[▸ 상태 버전 0.12.0 · 컨텍스트 41% · 사용 한도 5시간 72% · 7일 31%]', '[▸ 에이전트 1 일하는 중]', '[▸ 갤러리 5]'])
  const folded = await drawnText($)
  for (const gone of ['"폴더"', '[Explore] [haiku] [뒤에서]', '가득 참']) expect(folded).not.toContain(gone)
  await ui.unmount()
})

test('fold F3 창 — 기어 칸과 낱말 사전은 제 제목 줄로 접히고(단추가 두 겹이 아니다), 그 상태도 같은 곳에 기억된다', async ($, on) => {
  const kit = reviewPlanKit(on)
  kit.extra['scv/words/WORDS.tsv'] = WORDS_TSV
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // one title line each, their own: no second one from the folds
  for (const none of ['fold-gears', 'fold-words']) expect(await has(ui, none)).toBe(false)
  for (const own of ['gears-toggle', 'words-toggle']) expect(await has(ui, own)).toBe(true)
  await ui.press({ key: 'gears-toggle' })
  await ui.press({ key: 'words-toggle' })
  expect(kit.store.get(FOLD_STORE)).toMatchObject({ gears: true, words: false })
  await ui.unmount()
  // a new session: the gears card folded, the dictionary open — as left
  await start($)
  const nodes = await drawnNodes($)
  expect(keyed(nodes, 'Button', 'gears-fold').map(button => button.props?.label)).toEqual(['펼치기'])
  expect(await drawnText($)).toContain('▾ 낱말 사전 3')
})

test('fold F4 창 — 계획 칸을 접어도 막힌 작업 카드와 답을 기다리는 질문 카드는 보인다', async ($, on) => {
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) })
  kit.store.set(FOLD_STORE, { plan: true })
  const held = dialog(on)
  await start($)
  await signal($, 1, 'done')
  await signal($, 2, 'blocked', '시험 실패 — T3')
  const blocked = await drawnNodes($)
  expect(textsOf(blocked)).toContain('막힌 작업 1')
  expect(textsOf(blocked)).toContain('b — 시험 실패 — T3')
  expect(textsOf(blocked)).not.toContain('단계 흐름')
  // the blocked-work card has no title line of the folds: it is never folded away (its own details fold as before)
  expect(keyed(blocked, 'Button', 'blocks-toggle')).toHaveLength(1)
  expect(keyed(blocked, 'Button', 'fold-blocks')).toEqual([])
  // open, the plan card holds it where it always was: once, not twice
  const asked = $.tool.call(ASK3) as Asked
  await settle()
  const nodes = await drawnNodes($)
  expect(textsOf(nodes)).toContain(CARD_TITLE)
  expect(textsOf(nodes)).toContain(Q3)
  expect(nodes.find(node => node.props?.borderStyle !== undefined)?.props?.key).toBe('turn-card')
  held.end?.({ result: { answers: {} } })
  await asked
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'fold-plan' })
  expect(textsOf(await drawnNodes($)).filter(one => one === '막힌 작업 1')).toHaveLength(1)
  expect(await drawnText($)).toContain('단계 흐름')
  await ui.unmount()
})

test('fold F5 영어 · 일본어를 고르면 제목 줄 · 접은 줄 · 검토 칸에 한글이 남지 않는다', async ($, on) => {
  const kit = reviewPlanKit(on, { trace: FLOW_TRACE, settings: EN })
  kit.store.set(FOLD_STORE, { switch: true, more: true })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'review-next' })
  await ui.press({ key: 'review-next' })
  const drawn = await drawnText($)
  for (const said of ['Review', 'Replay of the real log', 'Back', 'Next', 'Play', '3 / 3', 'this step', 'passed before', 'not passed yet', '3 of 4 boxes passed · 1 branches never run', 'asks at every decision', 'summary · progress · test results', 'Settings', 'More'])
    expect(drawn).toContain(`"${said}"`)
  // what the project itself wrote (the plan's title, a run's name and output, a box's words, a gear's own line)
  // stays as written
  expect(koreanLeft(drawn).filter(one => !/검토 자료 계획|S\d|만들기|가르기|시작|거절|흐름|묶음|만듦|돌림/.test(one))).toEqual([])
  await ui.unmount()
  const ja = toLang(PACKS.japanese ?? null)
  expect(['상태', '검토', '에이전트', '만들기 전 — 흐름 그림', '6 / 10 단계 · 칸 11개 중 7개 지남', '1 일하는 중', '큰 화면으로 보기'].map(ja)).toEqual(['状態', 'レビュー', 'エージェント', '作る前 — フロー図', 'ステップ 6 / 10 · 11 個中 7 個通過', '1 作業中', '大きな画面で見る'])
})

// ── the folded status line's usage limits ──

// the folded status line on a surface, in a pane this many cells wide
const statusLineOn = async ($: Engine, surface = 'desktop', bodyColumns = 60) =>
  rowText(keyed(flatNodes(JSON.parse(JSON.stringify(await $.ui.render({ ...PANE, surface, props: { ...PANE.props, bodyColumns } } as never)))), 'Button', 'fold-limits')[0])

test('fold F6 순수함수 — 접은 상태 줄은 컨텍스트 뒤에 5시간 · 7일 사용 한도를 쓴 비율로 보이고, 좁은 창에서는 뒤가 잘리지 않게 앞을 줄인다', () => {
  const used = (five: number, week: number) => [{ kind: 'five_hour', percentUsed: five }, { kind: 'seven_day', percentUsed: week }]
  const now = { version: '0.44.0', contextPercent: 38 }
  // the 5-hour window first, in whatever order the engine has them, and the percent used as the open card says it
  expect(foldSummary('limits', { ...now, limits: LIMITS })).toBe('버전 0.44.0 · 컨텍스트 38% · 사용 한도 5시간 72% · 7일 31%')
  expect(usageLine(LIMITS, KST)).toBe('5시간 72% · 17:40 초기화 · 7일 31%')
  expect(foldSummary('limits', { ...now, limits: used(12.4, 30.5) })).toBe('버전 0.44.0 · 컨텍스트 38% · 사용 한도 5시간 12% · 7일 31%')
  expect(foldSummary('limits', { ...now, limits: used(0, 100) })).toBe('버전 0.44.0 · 컨텍스트 38% · 사용 한도 5시간 0% · 7일 100%')
  // a window without a reading is left out, and one of another kind is the open card's alone; with neither (an API
  // key, or no answer yet) the line is as it was
  expect(foldSummary('limits', { ...now, limits: used(12, 31).slice(1) })).toBe('버전 0.44.0 · 컨텍스트 38% · 사용 한도 7일 31%')
  expect(foldSummary('limits', { ...now, limits: [...used(12, 31).slice(0, 1), { kind: 'spend_limit', percentUsed: 5 }] })).toBe('버전 0.44.0 · 컨텍스트 38% · 사용 한도 5시간 12%')
  expect(foldSummary('limits', { ...now, limits: [{ kind: 'spend_limit', percentUsed: 5 }] })).toBe('버전 0.44.0 · 컨텍스트 38%')
  expect(foldSummary('limits', { ...now, limits: [] })).toBe('버전 0.44.0 · 컨텍스트 38%')
  expect(foldSummary('limits', { limits: used(12, 31) })).toBe('사용 한도 5시간 12% · 7일 31%')

  // a narrow pane gives up the words '사용 한도', then the version — never a number of the two windows
  const at = (columns: number, five = 12, week = 31) => foldSummary('limits', { ...now, limits: used(five, week), fits: line => foldFits(`▸ 상태 ${line}`, columns) })
  expect([82, 55, 54, 48, 47, 20].map(columns => at(columns))).toEqual([
    '버전 0.44.0 · 컨텍스트 38% · 사용 한도 5시간 12% · 7일 31%',
    '버전 0.44.0 · 컨텍스트 38% · 사용 한도 5시간 12% · 7일 31%',
    '버전 0.44.0 · 컨텍스트 38% · 5시간 12% · 7일 31%',
    '버전 0.44.0 · 컨텍스트 38% · 5시간 12% · 7일 31%',
    '컨텍스트 38% · 5시간 12% · 7일 31%',
    '컨텍스트 38% · 5시간 12% · 7일 31%',
  ])
  // … and which words are left is the pane's width alone: a number that grows a digit does not change them
  const words = (line: string) => line.replace(/\d+%/g, '%')
  for (let columns = 20; columns <= 90; columns += 1) expect(words(at(columns, 100, 100))).toBe(words(at(columns, 1, 9)))
})

test('fold F7 창 — 접은 상태 줄의 사용 한도는 데스크톱과 폰에서 같고, 좁은 창에서는 짧은 줄이 된다', async ($, on) => {
  const kit = versionKit(on)
  on('session.usage', () => ({ value: { rateLimits: LIMITS, context: { percent: 41.2 } } }) as never)
  await start($)
  await settle()
  // open, the card says them in its own row: the title line alone is as it was
  expect(await statusLineOn($)).toBe('[▾ 상태]')
  expect(await drawnText($)).toMatch(/"5시간 72% · \d\d:40 초기화 · 7일 31%"/)
  kit.store.set(FOLD_STORE, { limits: true })
  await start($)
  await settle()
  const whole = '[▸ 상태 버전 0.12.0 · 컨텍스트 41% · 사용 한도 5시간 72% · 7일 31%]'
  for (const surface of ['desktop', 'mobile', 'vscode', 'terminal']) expect(await statusLineOn($, surface)).toBe(whole)
  for (const surface of ['desktop', 'mobile']) {
    expect(await statusLineOn($, surface, 50)).toBe('[▸ 상태 버전 0.12.0 · 컨텍스트 41% · 5시간 72% · 7일 31%]')
    expect(await statusLineOn($, surface, 40)).toBe('[▸ 상태 컨텍스트 41% · 5시간 72% · 7일 31%]')
  }
})

test('fold F8 거울 창 — 접은 상태 줄의 사용 한도는 작업 세션이 보낸 값이다: 보는 세션 자신의 값이 아니다', async ($, on) => {
  on('session.usage', () => ({ value: { rateLimits: [{ kind: 'five_hour', percentUsed: 99 }], context: { percent: 3 } } }) as never)
  await startPresser($, on, { limits: LIMITS })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'fold-limits' })
  for (const surface of ['desktop', 'mobile']) expect(await statusLineOn($, surface)).toBe('[▸ 상태 컨텍스트 40% · 사용 한도 5시간 72% · 7일 31%]')
  // the working session used more: the next state it sends says so
  await hostSends($, HOST_STATE({ limits: [{ kind: 'five_hour', percentUsed: 80 }, { kind: 'seven_day', percentUsed: 32 }] }))
  expect(await statusLineOn($)).toBe('[▸ 상태 컨텍스트 40% · 사용 한도 5시간 80% · 7일 32%]')
  // one that has no reading (or an older one that sends none): the line is as it was, never this session's own 99%
  await hostSends($, HOST_STATE())
  expect(await statusLineOn($)).toBe('[▸ 상태 컨텍스트 40%]')
  await ui.unmount()
})

test('fold F8b 작업 세션은 사용 한도를 거울 창에 그대로 보낸다', async ($, on) => {
  const kit = versionKit(on)
  on('session.usage', () => ({ value: { rateLimits: LIMITS, context: { percent: 41.2 } } }) as never)
  await start($)
  await $.session.receive(hello())
  expect([lastSent(kit).limits, lastSent(kit).contextFill]).toEqual([LIMITS, 41.2])
})

test('fold F9 사용 한도 숫자만 바뀌면 접은 상태 줄의 글만 바뀐다 — 창의 그림은 하나도 바뀌지 않아 앱이 다시 열지 않는다', async ($, on) => {
  const kit = engine(on, LEAD_PLANS())
  kit.extra[LEAD_AT] = `${LEAD_RUNNING.join('\n')}\n`
  kit.store.set(FOLD_STORE, { limits: true })
  let five = 72
  on('session.usage', () => ({ value: { rateLimits: [{ kind: 'five_hour', percentUsed: five }, { kind: 'seven_day', percentUsed: 31 }], context: { percent: 41.2 } } }) as never)
  // the whole pane as drawn, but for the number the engine gives each button anew at every drawing
  const drawnAs = async (surface: string) => (await drawnText($, surface)).replace(/"handle":\d+/g, '"handle":0')
  for (const surface of ['desktop', 'mobile']) {
    five = 72
    await start($)
    const was = await drawnAs(surface)
    five = 73
    await start($)
    const now = await drawnAs(surface)
    const pictures = (drawn: string) => flatNodes(JSON.parse(drawn)).filter(node => node.type === 'Svg').map(node => node.props)
    // the pictures that move are on the screen, the lead session's among them — and are the same to the letter
    expect(pictures(was).some(one => one?.isInteractive === true && /id="lead(-motion)?"/.test(String(one.source)))).toBe(true)
    expect(pictures(now)).toEqual(pictures(was))
    // the one thing that differs in the whole pane is the line's number, and no picture has it
    expect(now).not.toBe(was)
    expect(now.replaceAll('사용 한도 5시간 73%', '사용 한도 5시간 72%')).toBe(was)
    expect(JSON.stringify(pictures(now))).not.toContain('5시간')
  }
})

test('fold F10 영어 · 일본어를 고르면 접은 상태 줄의 사용 한도에도 한글이 남지 않는다', async ($, on) => {
  const [en, ja] = [toLang(PACKS.english ?? null), toLang(PACKS.japanese ?? null)]
  const full = foldSummary('limits', { version: '0.44.0', contextPercent: 38, limits: LIMITS })
  const short = foldSummary('limits', { version: '0.44.0', contextPercent: 38, limits: LIMITS, fits: () => false })
  const week = foldSummary('limits', { contextPercent: 38, limits: LIMITS.slice(0, 1) })
  expect([full, short, week].map(en)).toEqual(['version 0.44.0 · context 38% · usage limit 5h 72% · 7d 31%', 'context 38% · 5h 72% · 7d 31%', 'context 38% · usage limit 7d 31%'])
  expect([full, short, week].map(ja)).toEqual(['バージョン 0.44.0 · コンテキスト 38% · 使用上限 5時間 72% · 7日 31%', 'コンテキスト 38% · 5時間 72% · 7日 31%', 'コンテキスト 38% · 使用上限 7日 31%'])

  // the room is measured in the language that is drawn: the same pane has fewer words of a longer language
  const kit = versionKit(on)
  kit.extra['scv/scv_settings.json'] = EN
  kit.store.set(FOLD_STORE, { limits: true })
  on('session.usage', () => ({ value: { rateLimits: LIMITS, context: { percent: 41.2 } } }) as never)
  await start($)
  await settle()
  expect(await statusLineOn($, 'desktop', 82)).toBe('[▸ Status version 0.12.0 · context 41% · usage limit 5h 72% · 7d 31%]')
  expect(await statusLineOn($, 'desktop', 56)).toBe('[▸ Status version 0.12.0 · context 41% · 5h 72% · 7d 31%]')
})

// ── how old the usage limits are: a session hears them with its own answers alone ──

const WEEK_RESET = '2027-01-02T03:00:00Z'
const week = (percentUsed: number, resetsAt = WEEK_RESET) => [{ kind: 'seven_day', percentUsed, resetsAt }]
const NOON = Date.parse('2026-12-28T10:00:00Z')
const MIN = 60_000

test('usage-age T1 순수함수 — 값이 바뀌거나 답을 받으면 새 값이고, 쉬는 동안은 들은 때가 그대로다', () => {
  const first = heardUsage(null, week(48), { now: NOON, startedAt: NOON - MIN })
  expect(first.at).toBe(NOON)
  expect(heardUsage(first, week(48), { now: NOON + 120 * MIN, repliedAt: NOON })).toBe(first)
  expect(heardUsage(first, week(48), { now: NOON + 120 * MIN, repliedAt: NOON + 119 * MIN }).at).toBe(NOON + 119 * MIN)
  expect(heardUsage(first, week(49), { now: NOON + 30 * MIN }).at).toBe(NOON + 30 * MIN)
  // already there at the first look of a session that began long ago: nobody knows when it was heard, until an answer
  const unknown = heardUsage(null, week(48), { now: NOON, startedAt: NOON - 44 * 60 * MIN })
  expect(unknown.at).toBeNull()
  expect(heardUsage(unknown, week(48), { now: NOON + MIN, repliedAt: NOON + MIN }).at).toBe(NOON + MIN)
  expect([null, NOON - 9 * MIN, NOON - 35 * MIN, NOON - 200 * MIN, NOON - 50 * 60 * MIN].map(at => usageAge(at, NOON))).toEqual(['이전 값', '', '35분 전 확인', '3시간 전 확인', '2일 전 확인'])
})

test('usage-age T2 순수함수 — 다른 세션의 더 새 값은 같은 계정의 같은 한도일 때만 쓴다', () => {
  const heard = (at: number | null) => ({ key: '', at })
  const shared = (percent: number, at = NOON - MIN, resetsAt = WEEK_RESET) => ({ at, limits: week(percent, resetsAt) })
  expect(usageToShow(week(48), heard(NOON - 600 * MIN), shared(59), NOON)).toEqual({ limits: week(59), at: NOON - MIN })
  expect(usageToShow(week(60), heard(NOON), shared(59), NOON).limits).toEqual(week(60))
  // a limit that was reset by hand goes down: the newer reading still counts
  expect(usageToShow(week(48), heard(NOON - 600 * MIN), shared(3), NOON).limits).toEqual(week(3))
  // of unknown age: the fuller one is the newer
  expect(usageToShow(week(48), heard(null), shared(59), NOON).limits).toEqual(week(59))
  expect(usageToShow(week(48), heard(null), shared(40), NOON)).toEqual({ limits: week(48), at: null })
  // another account's week, or a session with no limits at all
  expect(usageToShow(week(48), heard(NOON - 600 * MIN), shared(59, NOON, '2026-12-31T09:00:00Z'), NOON).limits).toEqual(week(48))
  expect(usageToShow([], heard(NOON - 600 * MIN), shared(59), NOON).limits).toEqual([])
  expect([undefined, 'x', { at: 'x', limits: [] }].map(sharedUsageOf)).toEqual([null, null, null])
})

test('usage-age T3 창 — 48% 에서 쉬던 세션은 다른 세션이 들은 59% 를 보이고, 없으면 48% 가 언제 값인지 말한다', async ($, on) => {
  const clock = { at: NOON }
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) }, clock)
  kit.store.set(FOLD_STORE, { limits: true })
  on('session.usage', () => ({ value: { startedAt: NOON - MIN, rateLimits: week(48), context: { percent: 34 } } }) as never)
  await start($)
  expect(await statusLineOn($)).toContain('컨텍스트 34% · 사용 한도 7일 48%]')
  expect(kit.store.get('usageShared')).toEqual({ at: NOON, limits: week(48) })

  clock.at = NOON + 35 * MIN
  await start($)
  expect(await statusLineOn($)).toContain('사용 한도 7일 48% · 35분 전 확인]')

  kit.store.set('usageShared', { at: NOON + 34 * MIN, limits: week(59) })
  clock.at = NOON + 36 * MIN
  await start($)
  expect(await statusLineOn($)).toContain('컨텍스트 34% · 사용 한도 7일 59%]')
  // the older reading of this session does not go over the newer one
  expect(kit.store.get('usageShared')).toEqual({ at: NOON + 34 * MIN, limits: week(59) })
})

test('usage-age T4 창 — 답이 끝나면 이 세션의 값이 새 값이 되고 다른 세션에게 적힌다', async ($, on) => {
  const clock = { at: NOON }
  const kit = engine(on, { a: plan({ title: 'p', status: 'in_progress', steps: FIVE }) }, clock)
  kit.store.set(FOLD_STORE, { limits: true })
  let percent = 48
  on('turn.complete', () => ({ text: '', reason: 'answer' as const }))
  on('session.usage', () => ({ value: { startedAt: NOON - 44 * 60 * MIN, rateLimits: week(percent), context: { percent: 34 } } }) as never)
  await start($)
  expect(await statusLineOn($)).toContain('사용 한도 7일 48% · 이전 값]')
  expect(kit.store.get('usageShared')).toBeUndefined()
  await settle()

  percent = 60
  clock.at = NOON + MIN
  await $.turn.complete({ turnId: 't', answer: '끝', reason: 'answer', durationMs: 1000 } as never)
  expect(kit.store.get('usageShared')).toEqual({ at: NOON + MIN, limits: week(60) })
  expect(await statusLineOn($)).toContain('사용 한도 7일 60%]')
})

test('usage-age T5 거울 창 · 영어 · 일본어도 낡은 값의 때를 말한다', async ($, on) => {
  const line = foldSummary('limits', { contextPercent: 34, limits: week(48), limitsAge: '3시간 전 확인' })
  expect(line).toBe('컨텍스트 34% · 사용 한도 7일 48% · 3시간 전 확인')
  expect(toLang(PACKS.english ?? null)(line)).toBe('context 34% · usage limit 7d 48% · as of 3h ago')
  expect(toLang(PACKS.japanese ?? null)(line)).toBe('コンテキスト 34% · 使用上限 7日 48% · 3時間前の値')
  // the narrowest line keeps the age; with no limit there is no age to say
  expect(foldSummary('limits', { version: '1', contextPercent: 34, limits: week(48), limitsAge: '이전 값', fits: () => false })).toBe('컨텍스트 34% · 7일 48% · 이전 값')
  expect(foldSummary('limits', { contextPercent: 34, limits: [], limitsAge: '이전 값' })).toBe('컨텍스트 34%')

  await startPresser($, on, { limits: week(48), limitsHeard: { at: null } })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'fold-limits' })
  expect(await statusLineOn($)).toBe('[▸ 상태 컨텍스트 40% · 사용 한도 7일 48% · 이전 값]')
  await ui.unmount()
})

// ── the wheel box: a long step flow and a tall review picture scroll inside a box of a fixed height ──

// Forty steps: the ones before `at` are done, the step `at` is in progress (0: no marks at all).
const LONG = (count = 40, at = 21, word = '단계') => Array.from({ length: count }, (_, i) => `${at > 0 && i + 1 < at ? '[x] ' : i + 1 === at ? '[~] ' : ''}${word} ${i + 1} — \`f${i + 1}\``)
const longPlan = (over: { title?: string; steps?: string[] } = {}) => ({ a: plan({ title: over.title ?? '긴 계획', status: 'in_progress', steps: over.steps ?? LONG() }) })
const wheelBoxes = (nodes: readonly Drawn[]) => nodes.filter(node => node.type === 'Svg' && String(node.props?.alt ?? '').startsWith('단계 흐름 상자'))
const boxSource = (nodes: readonly Drawn[]) => String(wheelBoxes(nodes)[0]?.props?.source ?? '')
const wheelLabels = (nodes: readonly Drawn[], prefix: string) => buttons(nodes, prefix).map(([, label]) => label)

// The card's lines in a step flow picture, as one text.
const cardWords = (source: string) => [...source.matchAll(/<text class="k-[a-z]+"[^>]*>([^<]*)<\/text>/g)].map(found => (found[1] ?? '').trim()).join(' ')
// What can be pressed under the step flow's heading, outside the picture.
const boxButtons = (nodes: readonly Drawn[]) => flatNodes(keyed(nodes, 'Box', 'step-box')[0]).filter(node => node.type === 'Button')

test('wheel T7 긴 계획은 데스크톱 앱에서 그림 하나로 그려진다 — 창의 절반 높이의 창 안에서 도는 목록과 그 아래의 단계 칸. 창에는 줄 단추도 원래 단계 칸도 없다', async ($, on) => {
  engine(on, longPlan())
  await start($)
  const nodes = await drawnNodes($)
  const box = wheelBoxes(nodes)
  expect(box).toHaveLength(1)
  expect(box[0]?.props?.alt).toBe('단계 흐름 상자 — 40단계')
  expect([box[0]?.props?.isInteractive, box[0]?.props?.width]).toEqual([true, 4096])
  // the list is inside the picture: every step's line, and the document starts one row above the step in progress
  const source = boxSource(nodes)
  for (const at of [1, 21, 40]) expect(source).toContain(`>${at}. 단계 ${at}`)
  expect(source).toContain('overflow-y:auto!important')
  // the picture: of the pane's sixty lines it has forty at most (800). The card's room is a third of those lines
  // at most (260) — the plan's tallest card here — and the list's window is the rest: the window, the gap and the
  // card's room are the whole picture
  const height = Number(box[0]?.props?.height)
  const [, window = ''] = /html\{timeline-scope:--cd;--w:(\d+)px;--c:(\d+)px\}/.exec(source) ?? []
  const most = height - 8 - Number(window)
  expect(height).toBeLessThanOrEqual(800)
  expect(most).toBeGreaterThanOrEqual(40)
  expect(most).toBeLessThanOrEqual(260)
  // the window has one height: no pressed step sets it
  expect((source.match(/--w:/g) ?? []).length).toBe(1)
  expect(source).toContain(`</style><clipPath id="lw"><rect x="0" y="0" width="100%" height="${window}"/></clipPath><g clip-path="url(#lw)"><g id="all">`)
  // the document is taller than the picture by what the list (40 rows of 44 px) has more than its window. The
  // picture is held to the frame; the list's rows are tied to the document's scroll, a card's lines to the scroll
  // of the place over the card
  expect(source).toContain(`body{height:calc(${height}px + max(0px,1760px - var(--w)))!important}`)
  expect(source).toContain(`body>svg{position:fixed!important;left:0!important;top:0!important;width:100%!important;height:${height}px!important}`)
  expect(source).toContain('@keyframes roll{to{transform:translateY(min(0px,var(--w) - 1760px))}}')
  expect((source.match(/animation-timeline/g) ?? []).length).toBe(3)
  expect(source).not.toContain('pin')
  expect(source).toContain('top:836px;')
  // one press rule a row and one a card: a pressed row shows its step in the card, and opens nothing in the list
  expect((source.match(/<set /g) ?? []).length).toBe(80)
  expect((source.match(/<g class="cd[^"]*" id="c\d+">/g) ?? []).length).toBe(40)
  expect(source).not.toMatch(/~\.row\{transform/)
  // every card has the one place: from under the window and the gap to where the picture ends, whatever it says
  const edges = [...source.matchAll(/<rect class="bg" rx="8" y="(\d+)\.5" height="(\d+)" /g)].map(found => `${found[1]} ${found[2]}`)
  expect(edges).toHaveLength(40)
  expect([...new Set(edges)]).toEqual([`${Number(window) + 8} ${most - 1}`])
  // with no row pressed the card is the step work stands at: its title says the step and its state, its lines
  // what the step does
  expect(source).toContain('<g class="cd now" id="c21">')
  expect(source).toContain('<text class="tt s-doing" x="12" y="18">21. 단계 21 — 진행 중</text>')
  expect(source).toMatch(/id="c21">(?:(?!id="c22").)*<text class="k-head" x="12" y="38">하는 일<\/text><text class="k-text" x="12" y="58">• f21/)
  expect(source.length).toBeLessThan(131_072)
  // no row of its own outside the picture, and no step picture of the old look
  expect(buttons(nodes, 'step-')).toEqual([])
  expect(nodes.filter(node => node.type === 'Svg' && /^\d+단계 /.test(String(node.props?.alt ?? '')))).toEqual([])
  // the pane's own step card is not drawn: the card is the one in the picture
  expect(keyed(nodes, 'Box', 'step-detail')).toEqual([])
  // no finished step has a proof file and no step names where its progress shows: nothing stands under the picture
  expect(buttons(nodes, 'proof-')).toEqual([])
  expect(keyed(nodes, 'Box', 'step-live')).toEqual([])
  // the lines that change by themselves stay outside the box
  expect(textsOf(nodes).some(line => line.startsWith('완료 20 · '))).toBe(true)
})

test('wheel T34 단계를 고르는 것은 그림 안의 줄 누름뿐이다 — 창에는 단계를 고르는 단추가 하나도 없다(번호 줄 · 이전 · 다음 없음)', async ($, on) => {
  engine(on, longPlan())
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const nodes = await drawnNodes($)
  expect(wheelBoxes(nodes)).toHaveLength(1)
  // under the step flow's heading nothing can be pressed but the picture itself
  expect(boxButtons(nodes)).toEqual([])
  expect(textsOf(nodes).filter(said => said.includes('아래 칸에 볼 단계'))).toEqual([])
  for (const gone of ['pick-', 'step-pick', 'proof-prev', 'proof-next']) expect(buttons(nodes, gone)).toEqual([])
  // no button of the pane is named by a step's number alone
  expect(nodes.filter(node => node.type === 'Button' && /^\d+$/.test(String(node.props?.label ?? '').trim()))).toEqual([])
  // every step has its row to press and the card that press shows, in the picture
  const source = boxSource(nodes)
  for (let step = 1; step <= 40; step += 1) {
    expect(source).toContain(`id="r${step}"><rect class="hit" `)
    expect(source).toContain(` on" begin="r${step}.click" end="all.click"/>`)
  }
  // …and the card itself is not pressed: the rows' press rules are the only ones, and no word asks for a press
  expect((source.match(/<set /g) ?? []).length).toBe(80)
  for (const gone of ['누르면 크게', '누르면 작게', 'class="mo"', 'class="le"']) expect(source).not.toContain(gone)
  await ui.unmount()
})

test('wheel T8 짧은 계획도 데스크톱에서는 상자다 — 데스크톱이 아닌 화면만 줄마다 누르는 단추', async ($, on) => {
  engine(on, { a: plan({ title: '짧은 계획', status: 'in_progress', steps: LONG(5, 3) }), b: plan({ title: '긴 계획', status: 'in_progress', steps: LONG() }) })
  await start($)
  await drawnText($)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  const short = await drawnNodes($)
  expect(wheelBoxes(short)).toHaveLength(1)
  expect(buttons(short, 'step-')).toEqual([])
  expect(short.filter(node => node.type === 'Svg' && /^\d+단계 /.test(String(node.props?.alt ?? '')))).toEqual([])
  // the same short plan where the pane has no picture part of this kind: a button for each row, as before
  const shortTerminal = flatNodes(JSON.parse(JSON.stringify(await $.ui.render({ ...PANE, surface: 'terminal' } as never))))
  expect(wheelBoxes(shortTerminal)).toEqual([])
  expect(buttons(shortTerminal, 'step-')).toHaveLength(5)
  expect(buttons(shortTerminal, 'proof-')).toEqual([])
  // the long plan where the pane has no picture part of this kind: the terminal
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'b', surface: 'desktop' } as never)
  const terminal = flatNodes(JSON.parse(JSON.stringify(await $.ui.render({ ...PANE, surface: 'terminal' } as never))))
  expect(wheelBoxes(terminal)).toEqual([])
  expect(buttons(terminal, 'step-')).toHaveLength(40)
  expect(buttons(terminal, 'proof-')).toEqual([])
  // and on the desktop the same plan is a box
  expect(wheelBoxes(await drawnNodes($))).toHaveLength(1)
})

test('wheel T8b 상자보다 짧은 목록도 상자다 — 큰 창에서는 상자의 목록 칸이 목록 높이만큼만 선다', async ($, on) => {
  engine(on, longPlan({ steps: LONG(12, 3) }))
  await start($)
  const drawAt = async (bodyRows: number) => flatNodes(JSON.parse(JSON.stringify(await $.ui.render({ ...PANE, surface: 'desktop', props: { ...PANE.props, scroll: { offset: 0, bodyRows } } } as never))))
  // twelve rows are 528 px: under the room of a pane of sixty lines — still a box, its list window 528 high
  // (no blank room under the last row), and no button per row
  const big = await drawAt(60)
  expect(wheelBoxes(big)).toHaveLength(1)
  expect(buttons(big, 'step-')).toEqual([])
  expect(String(wheelBoxes(big)[0]?.props?.source)).toContain('<clipPath id="lw"><rect x="0" y="0" width="100%" height="528"/>')
  const small = wheelBoxes(await drawAt(30))
  expect(small).toHaveLength(1)
  // the picture has twenty of the pane's thirty lines at most (400): the list's window, a gap and the card's room
  expect(String(small[0]?.props?.source)).toContain('<clipPath id="lw"><rect x="0" y="0" width="100%" height="')
  expect(Number(small[0]?.props?.height)).toBeGreaterThanOrEqual(168)
  expect(Number(small[0]?.props?.height)).toBeLessThanOrEqual(400)
  expect(String(small[0]?.props?.source)).toContain('@keyframes roll{to{transform:translateY(min(0px,var(--w) - 528px))}}')
})

test('wheel T48 그림 글이 한도를 넘는 긴 계획(201단계)도 그려진다 — 상자 대신 줄마다 단추, 빠지는 단계 없음', async ($, on) => {
  engine(on, { a: plan({ title: '긴 계획', status: 'in_progress', steps: [...Array.from({ length: 200 }, (_, i) => `[x] 일감 ${i + 1}.`), '[~] 남은 일'] }) })
  await start($)
  const nodes = await drawnNodes($)
  expect(textsOf(nodes)).not.toContain('대시보드를 그리지 못함')
  expect(wheelBoxes(nodes)).toEqual([])
  expect(buttons(nodes, 'step-')).toHaveLength(201)
})

test('wheel T9 다시 그려도 상자의 그림 글이 글자까지 같다 — 시간이 흘러도 그대로, 단계의 상태가 바뀌면 달라진다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  engine(on, longPlan(), undefined, {}, true)
  await start($)
  await doingWith($, 21)
  const first = boxSource(await drawnNodes($))
  expect(first.length).toBeGreaterThan(1000)
  const later: string[] = []
  for (const ms of [3_000, 30_000, 120_000]) {
    await clock.advance(ms)
    later.push(boxSource(await drawnNodes($)))
  }
  expect(later.filter(source => source !== first)).toEqual([])
  await signal($, 21, 'done')
  const moved = boxSource(await drawnNodes($))
  expect(moved).not.toBe(first)
  expect(moved.length).toBeGreaterThan(1000)
})

test('wheel T36 그림에 담을 수 없는 것은 그림 아래에 — 증거 사진 · 파일 여는 단추는 한 줄을 눌러 펴고, 펴고 닫아도 그림 글은 그대로다. 이전 · 다음 · 원래 단계 칸은 없다', async ($, on) => {
  const { clock } = engine(on, longPlan({ steps: LONG(40, 0).map((step, i) => (i < 2 ? `[x] ${step}` : step)) }))
  evidenceFiles(on, { '/work/shot.png': { base64: 'AA', mtimeMs: 1_500_000 }, '/work/page.html': { text: '<p>글</p>', mtimeMs: 1_500_000 } })
  await start($)
  await doingWith($, 3)
  clock.at = 2_000_000
  expect((await doneWith($, 3, { evidence: ['shot.png', 'page.html'] })).deny).toBeUndefined()
  await doingWith($, 21)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const closed = await drawnNodes($)
  const source = boxSource(closed)
  // closed at first: one line that says how many proof files there are — the only button under the picture
  // (above it, the line that opens the photos' own buttons — closed too, T45)
  expect(boxButtons(closed).map(button => [button.props?.key, button.props?.label])).toEqual([
    ['photo-toggle', '▸ 증거 열기 — 사진 1개'],
    ['proof-toggle', '▸ 증거 사진 · 파일 열기 — 2개'],
  ])
  expect(keyed(closed, 'Box', 'step-detail')).toEqual([])
  // the picture's card of that step says its proof files by name, and where the photo opens
  expect(cardWords(source)).toContain('증거 ▸ shot.png ↓ 아래 "증거 열기"의 3번 단추로 열기 ▸ page.html')
  // open: the step's name, then each file's button (a photo is drawn, with its button to see it large)
  await ui.press({ key: 'proof-toggle' })
  const opened = await drawnNodes($)
  expect(wheelLabels(opened, 'proof-toggle')).toEqual(['▾ 증거 사진 · 파일 열기 — 2개'])
  expect(textsOf(flatNodes(keyed(opened, 'Box', 'proof-drawer')[0]))).toContain('3. 단계 3')
  expect(buttons(opened, 'proof-open-')).toEqual([
    ['proof-open-3-0', '▸ shot.png 열기'],
    ['proof-open-3-1', '▸ page.html 열기'],
  ])
  expect(buttons(opened, 'proof-big-').map(([key]) => key)).toEqual(['proof-big-3-0'])
  expect(opened.filter(node => node.type === 'Svg' && node.props?.alt === '증거 그림 shot.png')).toHaveLength(1)
  for (const gone of ['proof-prev', 'proof-next']) expect(buttons(opened, gone)).toEqual([])
  expect(keyed(opened, 'Box', 'step-detail')).toEqual([])
  // nothing of this changed the picture: the same document stays, with its place and its pressed row
  expect(boxSource(opened)).toBe(source)
  // the photo's button shows it large in place of the pane; back, the picture is the same
  await ui.press({ key: 'proof-big-3-0' })
  expect(textsOf(await drawnNodes($))).toContain('증거 크게 보기 — 3. 단계 3')
  await ui.press({ key: 'big-close' })
  expect(boxSource(await drawnNodes($))).toBe(source)
  // the line closes it again
  await ui.press({ key: 'proof-toggle' })
  const again = await drawnNodes($)
  expect(buttons(again, 'proof-open-')).toEqual([])
  expect(boxSource(again)).toBe(source)
  await ui.unmount()
})

test('wheel T45 상자 바로 아래에 사진 증거를 여는 단추 줄 — 처음에는 접힌 한 줄이고, 누르면 단추들이 나오며, 단추를 누르면 그 파일이 열린다. 다시 누르면 접힌다. 사진이 아닌 증거(SVG · 문서)는 단추가 없고, 사진 증거가 없으면 줄도 없다', async ($, on) => {
  const { clock, processes } = engine(on, longPlan({ steps: LONG(40, 0).map((step, i) => (i < 2 ? `[x] ${step}` : step)) }))
  evidenceFiles(on, {
    '/work/page.html': { text: '<p>글</p>', mtimeMs: 1_500_000 },
    '/work/shot.png': { base64: 'AA', mtimeMs: 2_100_000 },
    '/work/draw.svg': { text: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>', mtimeMs: 2_100_000 },
    '/work/evidence/pic.jpg': { base64: 'AA', mtimeMs: 2_100_000 },
  })
  await start($)
  await doingWith($, 3)
  clock.at = 2_000_000
  expect((await doneWith($, 3, { evidence: ['page.html'] })).deny).toBeUndefined()
  // a finished step whose proof is a page alone: no photo, so no row of buttons
  const none = await drawnNodes($)
  expect(buttons(none, 'photo-open-')).toEqual([])
  expect(buttons(none, 'photo-toggle')).toEqual([])
  expect(keyed(none, 'Box', 'photo-opens')).toEqual([])
  expect(cardWords(boxSource(none))).not.toContain('단추로 열기')
  await doingWith($, 4)
  clock.at = 2_200_000
  expect((await doneWith($, 4, { evidence: ['shot.png', 'draw.svg', 'evidence/pic.jpg'] })).deny).toBeUndefined()
  await doingWith($, 21)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const nodes = await drawnNodes($)
  const source = boxSource(nodes)
  // closed at first: one line right under the picture that says how many photos open there — no button of a photo
  // yet. It stands above the line that opens the rest, which is closed too
  expect(boxButtons(nodes).map(button => [button.props?.key, button.props?.label])).toEqual([
    ['photo-toggle', '▸ 증거 열기 — 사진 2개'],
    ['proof-toggle', '▸ 증거 사진 · 파일 열기 — 4개'],
  ])
  expect(buttons(nodes, 'photo-open-')).toEqual([])
  // the card of that step says under each photo's path where it opens — the same words whether the line is open
  // or closed, so a press on the line never changes the picture
  expect(cardWords(source)).toContain('증거 ▸ shot.png ↓ 아래 "증거 열기"의 4번 단추로 열기 ▸ draw.svg ▸ evidence/pic.jpg ↓ 아래 "증거 열기"의 4번 단추로 열기')
  // open: one button for each photo — the step's number and the file's name; the SVG and the page have none
  await ui.press({ key: 'photo-toggle' })
  const opened = await drawnNodes($)
  expect(boxButtons(opened).map(button => [button.props?.key, button.props?.label])).toEqual([
    ['photo-toggle', '▾ 증거 열기 — 사진 2개'],
    ['photo-open-4-0', '4 ▸ shot.png'],
    ['photo-open-4-2', '4 ▸ pic.jpg'],
    ['proof-toggle', '▸ 증거 사진 · 파일 열기 — 4개'],
  ])
  expect(buttons(opened, 'proof-open-')).toEqual([])
  expect(boxSource(opened)).toBe(source)
  // a press opens that file, and the picture stays the same document
  expect(processes.some(argv => argv.includes('/work/evidence/pic.jpg'))).toBe(false)
  await ui.press({ key: 'photo-open-4-2' })
  expect(processes.some(argv => (argv[0] === 'open' || argv[0] === 'xdg-open') && argv[1] === '/work/evidence/pic.jpg')).toBe(true)
  expect(processes.some(argv => argv.includes('/work/shot.png') && (argv[0] === 'open' || argv[0] === 'xdg-open'))).toBe(false)
  expect(boxSource(await drawnNodes($))).toBe(source)
  // the line closes it again; the other line opens and closes by itself
  await ui.press({ key: 'photo-toggle' })
  const again = await drawnNodes($)
  expect(buttons(again, 'photo-toggle')).toEqual([['photo-toggle', '▸ 증거 열기 — 사진 2개']])
  expect(buttons(again, 'photo-open-')).toEqual([])
  expect(boxSource(again)).toBe(source)
  await ui.press({ key: 'proof-toggle' })
  const rest = await drawnNodes($)
  expect(buttons(rest, 'photo-open-')).toEqual([])
  expect(buttons(rest, 'proof-open-').map(([key]) => key)).toEqual(['proof-open-3-0', 'proof-open-4-0', 'proof-open-4-1', 'proof-open-4-2'])
  await ui.unmount()
})

test('wheel T45b 영어를 고르면 사진 여는 단추 줄과 칸의 안내 줄에 한글이 남지 않는다', async ($, on) => {
  const kit = engine(on, longPlan({ title: 'Long plan', steps: LONG(40, 0, 'step').map((step, i) => (i < 2 ? `[x] ${step}` : step)) }))
  withProject(kit, { settings: '{"SCV_LANG":"english"}', index: EN_INDEX })
  evidenceFiles(on, { '/work/shot.png': { base64: 'AA', mtimeMs: 1_500_000 } })
  await start($)
  await doingWith($, 3)
  kit.clock.at = 2_000_000
  expect((await doneWith($, 3, { evidence: ['shot.png'] })).deny).toBeUndefined()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const en = toLang(PACKS.english ?? null)
  const closed = await drawnNodes($)
  expect(buttons(closed, 'photo-toggle')).toEqual([['photo-toggle', en('▸ 증거 열기 — 사진 1개')]])
  expect(en('▸ 증거 열기 — 사진 1개')).not.toMatch(/[가-힣]/)
  await ui.press({ key: 'photo-toggle' })
  const nodes = await drawnNodes($)
  expect(buttons(nodes, 'photo-toggle')).toEqual([['photo-toggle', en('▾ 증거 열기 — 사진 1개')]])
  expect(buttons(nodes, 'photo-open-')).toEqual([['photo-open-3-0', '3 ▸ shot.png']])
  expect(textsOf(flatNodes(keyed(nodes, 'Box', 'photo-opens')[0])).join(' ')).not.toMatch(/[가-힣]/)
  const english = nodes.filter(node => node.type === 'Svg' && String(node.props?.alt ?? '').startsWith('Step flow box'))
  expect(String(english[0]?.props?.source).match(/[가-힣]+/g)).toBeNull()
  // (the card cuts a long line to its width: the words are read back joined)
  expect(cardWords(String(english[0]?.props?.source))).toContain(en('↓ 아래 "증거 열기"의 3번 단추로 열기'))
  await ui.unmount()
  for (const said of ['▸ 증거 열기 — 사진 1개', '▾ 증거 열기 — 사진 1개', '↓ 아래 "증거 열기"의 3번 단추로 열기']) {
    expect(toLang(PACKS.english ?? null)(said)).not.toMatch(/[가-힣]/)
    expect(toLang(PACKS.japanese ?? null)(said)).not.toMatch(/[가-힣]/)
  }
})

test('wheel T36b 진행 표시를 알린 지금 단계 — 그림 아래에 "지금 진행" 칸이 서고, 그 글은 그림 글에 들어가지 않는다', async ($, on) => {
  engine(on, longPlan())
  await start($)
  await doingWith($, 21, { background: true, url: 'http://localhost:4000/progress' })
  const nodes = await drawnNodes($)
  expect(wheelBoxes(nodes)).toHaveLength(1)
  const live = keyed(nodes, 'Box', 'step-live')
  expect(live).toHaveLength(1)
  expect(textsOf(flatNodes(live[0]))).toContain('지금 진행 — 21. 단계 21')
  expect(boxSource(nodes)).not.toContain('localhost')
  expect(keyed(nodes, 'Box', 'step-detail')).toEqual([])
})

test('wheel T10b 그림 안의 단계 칸에 그 단계의 글이 있다 — 함수와 그 쓰임, 끝난 단계에는 이 단계에서 한 일(새로 만듦과 가져다 씀이 따로). 진행 중인 단계에는 한 일이 없다', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const files = { a: STEP_PLAN(['[x] ', '[~] ', '']) }
  engine(on, files, undefined, {}, true, { 'INDEX.md': INDEX_MD, 'compare.md': COMPARE_MD })
  on('tool.call', () => ({ result: {} }))
  await start($)
  await signal($, 2, 'doing')
  await $.tool.call({ tool: 'Write', file_path: '/work/core/scripts/lib/step.sh', content: MADE_SH })
  // a pane of twelve lines: the box is 120 px, three rows are more
  const sourceNow = async () => boxSource(flatNodes(JSON.parse(JSON.stringify(await $.ui.render({ ...PANE, surface: 'desktop', props: { ...PANE.props, scroll: { offset: 0, bodyRows: 12 } } } as never)))))
  const wordsOf = async () => cardWords(await sourceNow())
  const cardOf = (source: string, step: number) => cardWords(source.slice(source.indexOf(`id="c${step}">`), source.includes(`id="c${step + 1}">`) ? source.indexOf(`id="c${step + 1}">`) : source.length))
  const doing = await wordsOf()
  expect(doing).toContain('하는 일 • scv_step_active_plan (고르기) 구현 중인 계획 이름 하나를 고른다')
  expect(doing).not.toContain('새로 만듦')
  // the step in progress made a function already: its card says nothing of it until the step ends
  expect(cardOf(await sourceNow(), 2)).not.toContain('이 단계에서 한 일')
  expect(cardOf(await sourceNow(), 1)).toContain('이 단계에서 한 일')

  files.a = STEP_PLAN(['[x] ', '[x] ', '[~] '])
  await clock.advance(3000)
  await signal($, 2, 'done')
  await signal($, 3, 'doing')
  await $.tool.call({ tool: 'Edit', file_path: '/work/core/hooks/on-turn.sh', old_string: 'x', new_string: 'line="$(scv_step_line "$(scv_step_active_plan "$p")" "$t")"\nscv_ver_lt "$a" "$b"' })
  const done = await wordsOf()
  // the two lists are kept apart: what the step made stands under 새로 만듦, and the empty list says so
  expect(done).toContain('이 단계에서 한 일 새로 만듦 2 • scv_step_active_plan')
  expect(done).toContain('• scv_step_line')
  expect(done).toMatch(/• scv_step_line(?: [^•]*?)? 가져다 씀 0 없음/)
  // the step in progress used three functions: its row says nothing of it until it ends, so its text stays still
  expect(done).not.toContain('가져다 씀 3')
})

test('wheel T19 끝난 단계의 SVG 증거 그림은 그림 안의 단계 칸에 그려진다 — 큰 파일 · 못 읽는 그림 · 사진은 그림 아래의 증거 줄에만 있다', async ($, on) => {
  const { clock } = engine(on, longPlan({ steps: LONG(40, 0).map((step, i) => (i < 2 ? `[x] ${step}` : step)) }))
  const chart = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100"><style>text{fill:#111}</style><rect id="bar" width="300" height="16"/><text x="8" y="60">새로 더한 글 2</text></svg>'
  evidenceFiles(on, {
    '/work/chart.svg': { text: chart, mtimeMs: 1_500_000 },
    '/work/big.svg': { text: chart, mtimeMs: 1_500_000, size: 30_000 },
    '/work/broken.svg': { text: '<svg viewBox="0 0 10 10"><g><rect/></svg>', mtimeMs: 1_500_000 },
    '/work/shot.png': { base64: 'AA', mtimeMs: 1_500_000 },
  })
  await start($)
  await doingWith($, 3)
  clock.at = 2_000_000
  expect((await doneWith($, 3, { evidence: ['chart.svg', 'big.svg', 'broken.svg', 'shot.png'] })).deny).toBeUndefined()
  await doingWith($, 21)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const nodes = await drawnNodes($)
  const source = boxSource(nodes)
  // one picture, the chart: nested in the third step's card with the mark of its step, its names and rules kept to itself
  expect(source.match(/<svg class="proof /g)).toHaveLength(1)
  expect(source).toMatch(/<svg class="proof p3-0" viewBox="0 0 400 100" preserveAspectRatio="xMinYMin meet" x="12" y="\d+" width="\d+" height="\d+"><style>\.p3-0\{text\{fill:#111\}\}<\/style><rect id="p3-0-bar" width="300" height="16"\/>/)
  expect(source).toContain('새로 더한 글 2')
  expect(source).toMatch(/<g class="cd[^"]*" id="c3">(?:(?!id="c4").)*<svg class="proof p3-0"/)
  // the card says every proof file by name, a line each; the list's row holds no picture
  expect(cardWords(source)).toContain('증거 ▸ chart.svg ▸ big.svg ▸ broken.svg ▸ shot.png')
  expect(source).toMatch(/<g class="row" id="r3"><rect class="hit"/)
  // nothing the app takes out of a picture
  for (const gone of ['<image', 'base64', '<foreignObject', '<script']) expect(source).not.toContain(gone)
  expect(wheelBoxes(nodes)).toHaveLength(1)
  // a redraw gives the same text to the letter: the document keeps its place and its open row
  expect(boxSource(await drawnNodes($))).toBe(source)
  // the proof line under the picture has every file's button
  expect(wheelLabels(nodes, 'proof-toggle')).toEqual(['▸ 증거 사진 · 파일 열기 — 4개'])
  await ui.press({ key: 'proof-toggle' })
  const third = await drawnNodes($)
  expect(wheelLabels(third, 'proof-open-')).toEqual(['▸ chart.svg 열기', '▸ big.svg 열기', '▸ broken.svg 열기', '▸ shot.png 열기'])
  expect(boxSource(third)).toBe(source)
  await ui.unmount()
})

test('wheel T11 매달린 조각은 상자 아래에 그려지고, 상자 안의 그 줄에는 멈춘 상태 글이 있다', async ($, on) => {
  const paused = withNote(withHead(plan({ title: '긴 계획', status: 'paused', steps: LONG() }), { paused_by: 'b', resume_at: '21' }), PAUSE_NOTE.replace('3단계부터', '21단계부터'))
  engine(on, { a: paused, b: REFUND_FIRST() })
  await start($)
  await drawnText($)
  await $.ui.select({ plugin: 'scv-dashboard', key: 'plan', value: 'a' } as never)
  const nodes = await drawnNodes($)
  expect(wheelBoxes(nodes)).toHaveLength(1)
  expect(boxSource(nodes)).toContain('멈춤 — 먼저 하는 계획이 끝나면 여기서 재개')
  // the box of the plan done first: as it is drawn today, after the wheel box
  const hung = keyed(nodes, 'Box', 'detour-box')
  expect(hung).toHaveLength(1)
  expect(buttons(flatNodes(hung[0]), 'detour-').map(([key]) => key)).toEqual(['detour-plan', 'detour-step-1', 'detour-step-2', 'detour-step-3'])
  expect(nodes.indexOf(hung[0] as Drawn)).toBeGreaterThan(nodes.indexOf(wheelBoxes(nodes)[0] as Drawn))
})

const tallNode = (i: number) =>
  i % 5 === 1
    ? `<g class="node k-decision" id="n-s${i}"><polygon class="shape" points="102,${40 + i * 110} 184,${74 + i * 110} 102,${108 + i * 110} 20,${74 + i * 110}"/><text x="102" y="${78 + i * 110}">칸 ${i}?</text></g>`
    : `<g class="node k-step" id="n-s${i}"><rect class="shape" x="28" y="${40 + i * 110}" width="148" height="48" rx="6"/><text x="102" y="${68 + i * 110}">칸 ${i}</text></g>`
const TALL_SVG = `<svg viewBox="0 0 600 2400" role="img" aria-label="긴 흐름">\n${Array.from({ length: 20 }, (_, i) => tallNode(i)).join('\n')}\n</svg>`
const TALL_BOXES = JSON.stringify({ title: '긴 흐름', nodes: Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, label: `칸 ${i}`, kind: i % 5 === 1 ? 'decision' : 'step' })), edges: [] })
const TALL_TRACE = [0, 6, 12, 18].map((box, i) => JSON.stringify({ label: `S${i + 1}`, cmd: 'true', exit: 0, nodes: [`s${box}`], ok: true, out: '' })).join('\n')

test('wheel T12 검토 그림 — 길면 높이가 정해진 휠 상자이고 지금 칸의 자리에서 시작한다. 짧으면 지금 모양이다', async ($, on) => {
  const kit = reviewPlanKit(on, { trace: TALL_TRACE })
  kit.extra['scv/promote/a/evidence/flow.html'] = FLOW_HTML.replace(FLOW_SVG, TALL_SVG)
  kit.extra['scv/promote/a/FLOW.json'] = TALL_BOXES
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const first = reviewPicture(await drawnNodes($))
  expect(first?.props?.alt).toBe('흐름 그림 1 / 4')
  expect([first?.props?.isInteractive, first?.props?.height, first?.props?.width]).toEqual([true, 600, 4096])
  const source = String(first?.props?.source)
  expect(source).toContain('overflow-y:auto!important')
  // drawn as wide as the pane's room: (60 − 6) cells of 8.6 px
  expect(source).toContain('body>svg{width:464px!important;max-width:100%!important;height:auto!important')
  expect(source).toContain('#n-s0 .shape')
  // the first box stands at the very top: the document starts there
  expect(source).toContain('top:0.00%;')
  await ui.press({ key: 'review-next' })
  expect(String(reviewPicture(await drawnNodes($))?.props?.source)).toContain('top:27.17%;')
  await ui.press({ key: 'review-next' })
  await ui.press({ key: 'review-next' })
  const last = reviewPicture(await drawnNodes($))
  expect(last?.props?.alt).toBe('흐름 그림 4 / 4')
  expect(String(last?.props?.source)).toContain('top:82.17%;')
  expect(last?.props?.height).toBe(600)
  // the buttons of the card are as they were
  expect(buttons(await drawnNodes($), 'review-').map(([key]) => key)).toEqual(expect.arrayContaining(['review-prev', 'review-next', 'review-play']))
  await ui.unmount()
})

test('wheel T12b 짧은 검토 그림과 터미널의 검토 칸은 지금 모양 그대로다', async ($, on) => {
  reviewPlanKit(on, { trace: FLOW_TRACE })
  await start($)
  const picture = reviewPicture(await drawnNodes($))
  expect(picture?.props?.alt).toBe('흐름 그림 1 / 3')
  expect([picture?.props?.isInteractive, picture?.props?.height, picture?.props?.width]).toEqual([undefined, undefined, undefined])
  expect(String(picture?.props?.source)).not.toContain('overflow-y')
})

test('wheel T13 기어 칸은 그대로다 — 긴 계획이 상자로 그려지는 창에서도 기어는 줄마다 단추이고 상자가 없다', async ($, on) => {
  const kit = engine(on, longPlan())
  withProject(kit)
  await start($)
  const nodes = await drawnNodes($)
  expect(wheelBoxes(nodes)).toHaveLength(1)
  expect(buttons(nodes, 'gear-open-').map(([key]) => key)).toEqual(['gear-open-group-subjects', 'gear-open-make-list', 'gear-open-release-ci'])
  expect(nodes.filter(node => node.type === 'Svg' && node.props?.isInteractive === true && node.props?.height !== undefined)).toHaveLength(1)
})

test('wheel T14 영어 · 일본어를 고르면 새 단추와 상자 안의 글에 한글이 남지 않는다 — 단계 이름은 적힌 그대로', async ($, on) => {
  const kit = engine(on, longPlan({ title: 'Long plan', steps: LONG(40, 21, 'step') }))
  withProject(kit, { settings: '{"SCV_LANG":"english"}', index: EN_INDEX })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const nodes = await drawnNodes($)
  expect(wheelBoxes(nodes)).toEqual([])
  const english = nodes.filter(node => node.type === 'Svg' && String(node.props?.alt ?? '').startsWith('Step flow box'))
  expect(english).toHaveLength(1)
  expect(english[0]?.props?.alt).toBe('Step flow box — 40 steps')
  const source = String(english[0]?.props?.source)
  expect(source).toContain('>21. step 21')
  expect(source.match(/[가-힣]+/g)).toBeNull()
  const en = toLang(PACKS.english ?? null)
  const ja = toLang(PACKS.japanese ?? null)
  for (const said of ['>Done<', '>Waiting<', `>${en('하는 일')}<`, '>21. step 21 — In progress<']) expect(source).toContain(said)
  expect(boxButtons(nodes)).toEqual([])
  await ui.unmount()
  for (const said of [
    '단계 흐름 상자 — 40단계',
    '하는 일',
    '순수함수 없음',
    '메모',
    '증거',
    '이 단계에서 한 일',
    '새로 만듦 2',
    '가져다 씀 1',
    '없음',
    '기록 없음 — Claude가 이 세션에서 단계 시작을 알린 뒤의 작업만 셉니다',
    '▸ 증거 사진 · 파일 열기 — 2개',
    '▾ 증거 사진 · 파일 열기 — 2개',
    '지금 진행 — 21. step 21',
  ]) {
    expect(en(said)).not.toMatch(/[가-힣]/)
    expect(ja(said)).not.toMatch(/[가-힣]/)
  }
})

// ── after pane 0.32.0: an update that reaches every open session by itself is not followed by a reload ──

import { LIVE_ON_NOTE, applyOutcome, liveArgv, liveRow } from './model'

// The row's label as the drawn tree carries it, and what SCV's fixed-folder engine answers.
const LIVE_LABEL = '["자동 적용"]'
const LIVE_OFF = 'LIVE: scv-dashboard off\n'
const LIVE_ON = 'LIVE: scv-dashboard on /home/u/.claude/scv-live/scv-dashboard\nNEXT: 세션을 한 번 새로 열면 그때부터 듣는다\n'
const liveRuns = (kit: { runs: { argv: string[] }[] }, op: string) => kit.runs.filter(one => one.argv[1]?.endsWith('/scripts/live.sh') && one.argv[2] === op)

test('live-folder T7 업데이트 뒤 — 올라간 SCV 가 넘김으로 바로 적용되면 다시 불러오지 않고, 버전 줄이 새 판을 읽는다', async ($, on) => {
  const kit = versionKit(on, { scvLatest: '0.113.0', more: 'RESULT: scv updated 0.112.0 -> 0.113.0 [user]\nRESULT: scv-dashboard up-to-date 0.12.0\nRELAY: same\n' })
  const { fills } = promptEngine(on)
  await start($)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  let open = () => undefined as void
  kit.procGate.wait = new Promise<void>(done => (open = done))
  const held = ui.press({ key: 'version-update' })
  await settle()
  // the update installs the new version into a folder of its own while it runs
  const newDir = CORE_DIR.replace('0.102.0', '0.113.0')
  const panelKey = '.claude-plugin/plugin.json'
  const panel = kit.extra[panelKey]!
  delete kit.extra[panelKey]
  kit.extra[`${newDir}/.claude-plugin/plugin.json`] = JSON.stringify({ name: 'scv', version: '0.113.0' })
  kit.extra[panelKey] = panel
  kit.extra['.claude/plugins/installed_plugins.json'] = JSON.stringify({ plugins: { 'scv@scv-claude-code': [{ scope: 'user', installPath: newDir }] } })
  open()
  await held
  await settle()

  expect(kit.updates()).toHaveLength(1)
  expect(kit.commands).toEqual([])
  expect(fills).toEqual([])
  expect(await text(ui, /^올림/)).toBe('올림: scv 0.112.0 → 0.113.0 · 열린 세션 모두에 적용됨')
  const drawn = await drawnText($)
  expect(drawn).toContain('scv 0.113.0 · panel 0.12.0')
  expect(drawn).not.toContain('scv 0.112.0 → 0.113.0 · panel')
  expect(applyOutcome(kit.proc.stdout, false)).toBe('applied')
  await ui.unmount()
})

test('live-folder T8 업데이트 뒤 — 넘김이 바뀌었거나 그 줄이 없으면 지금처럼 다시 불러오기로 이어진다', async ($, on) => {
  const kit = versionKit(on, { scvLatest: '0.113.0', more: 'RESULT: scv updated 0.112.0 -> 0.113.0 [user]\nRELAY: changed\n' })
  kit.reload.text = REFUSAL
  const { fills } = promptEngine(on)
  await start($)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'version-update' })
  await settle()

  expect(kit.commands).toEqual(['reload-plugins'])
  expect(fills).toEqual([{ text: '/reload-plugins', mode: 'replace' }])
  expect(await text(ui, /^올림/)).toBe('올림: scv 0.112.0 → 0.113.0 · 입력 칸에 /reload-plugins 를 넣었습니다 — Enter 를 누르면 갱신됩니다')
  // a mod written into the fixed folder reaches only a session that reads its mods from there — this one does not
  expect(applyOutcome('RESULT: scv-dashboard updated 0.12.0 -> 0.13.0\nLIVE: scv-dashboard synced 0.13.0\n', false)).toBe('reload')
  await ui.unmount()
})

test('live-folder T9 자동 적용 줄 — 꺼져 있으면 버전 줄 아래에 단추와 함께 서고, 누르면 엔진이 한 번 켠다', async ($, on) => {
  // the test answers the clock itself, so the start looks the versions up once — and asks the engine once with it
  mock.clock(on, { now: 1_000_000 })
  const kit = versionKit(on, { isClockMocked: true })
  kit.proc.live = LIVE_OFF
  await start($)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await drawnText($)

  expect(kit.checks()).toHaveLength(2)
  expect(liveRuns(kit, 'status').map(one => one.argv)).toEqual([liveArgv(CORE_DIR, 'status')])
  expect(drawn.indexOf(VERSION_LABEL)).toBeLessThan(drawn.indexOf(LIVE_LABEL))
  expect(drawn.indexOf(LIVE_LABEL)).toBeLessThan(drawn.indexOf('["폴더"]'))
  expect(drawn).toContain('"꺼짐"')
  expect(await labelOf(ui, 'live-on')).toBe('켜기')
  expect(await text(ui, /^켜면 업데이트가/)).toBe('켜면 업데이트가 열린 세션 모두에 입력 없이 적용됨 — 설정 파일에 두 줄을 더함')
  kit.proc.live = LIVE_ON
  await ui.press({ key: 'live-on' })
  await settle()

  expect(liveRuns(kit, 'on').map(one => one.argv)).toEqual([liveArgv(CORE_DIR, 'on')])
  expect(await drawnText($)).toContain('"새 세션부터"')
  expect(await labelOf(ui, 'live-on')).toBeUndefined()
  expect(await text(ui, /^켰습니다/)).toBe('켰습니다 — 세션을 한 번 새로 열면 그때부터 적용됩니다')
  await ui.unmount()
})

test('live-folder T10 자동 적용 줄 — 켜지 못하면 꺼짐으로 남고 엔진이 알려 준 할 일을 보인다', async ($, on) => {
  const kit = versionKit(on)
  kit.proc.live = LIVE_OFF
  await start($)
  await settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  kit.proc.live = 'LIVE: scv-dashboard failed settings-unreadable\nNEXT: 설정 파일의 꼴을 읽지 못해 손대지 않았다 — 두 줄을 직접 더한다\n'
  await ui.press({ key: 'live-on' })
  await settle()

  expect(liveRuns(kit, 'on')).toHaveLength(1)
  expect(await labelOf(ui, 'live-on')).toBe('켜기')
  expect(await text(ui, /^설정 파일의 꼴/)).toBe('설정 파일의 꼴을 읽지 못해 손대지 않았다 — 두 줄을 직접 더한다')
  await ui.unmount()
})

test('live-folder T11 자동 적용 줄 — 엔진이 없는 옛 SCV 에는 줄이 없다', async ($, on) => {
  // an SCV without the engine answers with no line of its own (here: the other commands' text)
  const old = versionKit(on)
  await start($)
  await settle()
  const drawn = await drawnText($)

  expect(drawn).toContain(VERSION_LABEL)
  expect(drawn).not.toContain(LIVE_LABEL)
  expect(liveRuns(old, 'status').length).toBeGreaterThan(0)
})

test('live-folder T11b 버전을 읽지 못한 세션은 엔진에 묻지도 않는다', async ($, on) => {
  const kit = versionKit(on, { isRead: false })
  kit.proc.live = LIVE_OFF
  await start($)
  await settle()

  expect(await drawnText($)).not.toContain(LIVE_LABEL)
  expect(liveRuns(kit, 'status')).toHaveLength(0)
})

test('live-folder T12 거울(보는 세션)에는 자동 적용 줄이 없다 — 일하는 세션의 창에서만 켠다', async ($, on) => {
  const env = await startViewer($, on)
  env.proc.live = LIVE_OFF
  await hostSends($, HOST_STATE({ version: HOST_VERSION() }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await drawnText($)

  expect(drawn).toContain(VERSION_LABEL)
  expect(drawn).not.toContain(LIVE_LABEL)
  expect(await labelOf(ui, 'live-on')).toBeUndefined()
  await ui.unmount()
})

test('live-folder T13 영어 · 일본어를 고르면 자동 적용 줄의 글에 한글이 남지 않는다', () => {
  const en = toLang(PACKS.english ?? null)
  const ja = toLang(PACKS.japanese ?? null)
  for (const row of [liveRow('off', false), liveRow('on', false), liveRow('none', true)]) {
    for (const said of ['자동 적용', row?.word ?? '', row?.button ?? '', row?.hint ?? '', LIVE_ON_NOTE, '켜지 못함 — 명령이 돌지 않음']) {
      expect(en(said)).not.toMatch(/[가-힣]/)
      expect(ja(said)).not.toMatch(/[가-힣]/)
    }
  }
})

// The pane's rows as one text each: a button in [ ] (● before a pressed one), a link with its address, a picture by
// what it says and how long its source is.
function rowText(node: unknown): string {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(rowText).filter(one => one !== '').join(' ')
  if (!node || typeof node !== 'object') return ''
  const one = node as Drawn
  const kids = rowText(one.children ?? [])
  const label = typeof one.props?.label === 'string' && kids === '' ? one.props.label : kids
  if (one.type === 'Button') return `[${one.props?.variant === 'primary' ? '●' : ''}${label.replace(/\s+/g, ' ').trim()}]`
  if (one.type === 'Link') return `<${label} → ${String(one.props?.href)}>`
  if (one.type === 'Svg') return `(그림: ${String(one.props?.alt ?? '')})`

  return kids
}

// ── the lead picture: the workers a lead session runs (T33) ─────────────────

// A lead ledger as SCV core's lead.sh writes it: nine columns with a tab between, one row a line. The kit's clock
// stands at 1 000 000 ms, so a row at 900 s is 100 s old.
const leadLine = (kind: string, at: number, agent: string, plan: string, what = '-', note = '-', session = 'local-id') => [kind, String(at), session, agent, plan, '1-3', what, '-', note].join('\t')
import { leadWire } from './model'
const LEAD_AT = 'scv/journal/.lead-ledger'
const LEAD_PLANS = () => ({
  six: plan({ title: '여섯 줄 — 글 파일을 만든다', status: 'in_progress', steps: ['[x] 첫 글 파일 만들기', '[~] 둘째 글 파일 만들기', '임시 글 파일 만들기'] }),
  cards: plan({ title: '색 카드 — 카드 파일을 만든다', status: 'in_progress', steps: ['[x] 첫 카드 만들기', '[~] 둘째 카드 만들기', '셋째 카드 만들기'] }),
})
const LEAD_RUNNING = [leadLine('launch', 900, 'w-six', 'six'), leadLine('launch', 901, 'w-cards', 'cards'), leadLine('forward', 990, 'w-six', 'six', 'delete', 'b.txt 는 필요 없어. 지워 줘.')]
// the picture with the words, and what moves under it ('' when nothing does)
const leadPicture = async ($: Engine) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const pictures = await ui.findAll({ type: 'Svg' })
  const found = pictures.find(one => String(one.props.alt ?? '').startsWith('에이전트 그림') || String(one.props.source ?? '').includes('id="lead"'))
  const under = pictures.find(one => String(one.props.source ?? '').includes('id="lead-motion"'))
  await ui.unmount()

  return found ? { alt: String(found.props.alt ?? ''), source: String(found.props.source ?? ''), isInteractive: found.props.isInteractive === true, motion: under?.props.isInteractive === true ? String(under.props.source ?? '') : '' } : null
}

test('lead T33 지휘 기록이 없으면 에이전트 그림이 없고, 다른 세션의 기록만 있어도 없다', async ($, on) => {
  const kit = engine(on, LEAD_PLANS())
  await start($)
  expect(await leadPicture($)).toBe(null)
  expect(await drawnText($)).not.toContain('지휘 세션')

  kit.extra[LEAD_AT] = `${leadLine('launch', 900, 'w-other', 'six', '-', '-', 'another-session')}\n`
  await $.command.run({ command: 'scv-dashboard', args: '' } as never)
  expect(await leadPicture($)).toBe(null)
})

test('lead T33 에이전트가 도는 동안 그림이 보인다 — 넘긴 말은 그 에이전트의 줄로, 다른 에이전트는 전달 0개', async ($, on) => {
  const kit = engine(on, LEAD_PLANS())
  kit.extra[LEAD_AT] = `${LEAD_RUNNING.join('\n')}\n`
  await start($)
  const picture = await leadPicture($)

  expect(picture?.alt).toBe('에이전트 그림 — 에이전트 2명')
  // the words stand in a still picture; the dot and the lights move in one of their own under it
  expect([picture?.isInteractive, picture?.motion.includes('class="go go0"')]).toEqual([false, true])
  const source = picture?.source ?? ''
  for (const text of ['사람이 방금 보낸 말', 'b.txt 는 필요 없어. 지워 줘.', '호스트 세션', '삭제 → 에이전트에게만 넘김 · 여섯 줄', '에이전트 · 여섯 줄', '에이전트 · 색 카드', '삭제 전달 · 방금', '전달 0개 · 안 멈춤', '잠시 내려놓음', '첫 글 파일 만들기', '둘째 카드 만들기']) expect(source).toContain(text)
  expect(source.split('class="way open"').length - 1).toBe(1)
  expect(source.split('class="way none"').length - 1).toBe(1)
  expect(source).not.toContain('Bash')
  const drawn = await drawnText($)
  expect(drawn).toContain('지휘 세션')
  expect(drawn).toContain('에이전트 2명')
})

test('lead T102 분이 지나면 글자만 바뀐다 — 움직이는 그림은 그대로라 앱이 다시 열지 않는다', async ($, on) => {
  const kit = engine(on, LEAD_PLANS())
  kit.extra[LEAD_AT] = `${LEAD_RUNNING.join('\n')}\n`
  await start($)
  const look = async (surface = 'desktop') => {
    const nodes = await drawnNodes($, surface)
    const lead = nodes.filter(node => node.type === 'Svg' && /id="lead(-motion)?"/.test(String(node.props?.source ?? '')))

    return { all: lead.map(node => node.props), box: keyed(nodes, 'Box', 'lead-still-')[0]?.props }
  }
  const was = await look()
  kit.clock.at += 5 * 60_000
  await start($)
  const now = await look()

  // two pictures: what moves lies first, and the words are laid over it, at its top left
  expect(was.all.map(one => [String(one?.source).includes('id="lead-motion"'), one?.isInteractive === true])).toEqual([[true, true], [false, false]])
  expect([was.box?.position, was.box?.top, was.box?.left]).toEqual(['absolute', 0, 0])
  // five minutes later the words say so, and what moves is the same to the letter: text, size and alt
  expect(now.all[1]?.source).not.toBe(was.all[1]?.source)
  expect(now.all[0]).toEqual(was.all[0])
  expect(was.all[0]?.alt).toBe('')

  // a phone lays nothing over a picture: one picture, with what moves in it
  const phone = await look('mobile')
  expect(phone.all.map(one => [String(one?.source).includes('@keyframes go0'), one?.isInteractive === true])).toEqual([[true, true]])
  expect(phone.box?.position).toBe(undefined)
})

test('lead T38 지휘 그림이 있으면 아래 에이전트 칸은 없다 — 같은 에이전트를 두 번 보이지 않는다', async ($, on) => {
  const kit = engine(on, LEAD_PLANS())
  agentEngine(on)
  kit.extra[LEAD_AT] = `${LEAD_RUNNING.join('\n')}\n`
  await start($)
  await spawn($, 'A')
  const drawn = await drawnText($)
  expect(drawn).toContain('지휘 세션')
  expect(drawn).not.toContain('서브에이전트 1개')
})

test('lead T33 모두 닫히면 에이전트 상자 없이 끝난 일만 남고, 그림은 움직이지 않는다', async ($, on) => {
  const kit = engine(on, LEAD_PLANS())
  kit.extra[LEAD_AT] = `${[...LEAD_RUNNING, leadLine('close', 960, 'w-cards', 'cards'), leadLine('close', 995, 'w-six', 'six')].join('\n')}\n`
  await start($)
  const picture = await leadPicture($)

  expect(picture?.alt).toBe('에이전트 그림 — 끝난 일 2개')
  expect([picture?.isInteractive, picture?.motion]).toEqual([false, ''])
  const source = picture?.source ?? ''
  expect(source).toContain('아직 안 끝난 계획의 끝난 일')
  expect(source).toContain('✓ 여섯 줄 1–3단계 · 1분 35초 걸림')
  expect(source).toContain('✓ 색 카드 1–3단계 · 59초 걸림')
  expect(source).not.toContain('에이전트 · ')
  expect(source).not.toContain('class="way')
})

test('lead T49 거울 창도 같은 에이전트 그림을 그린다 — 작업 세션이 보낸 장부 줄로, 옛 판 작업 세션이면 그림이 없다', async ($, on) => {
  // pure: what is sent — this session's rows only, as written
  const text = `${[...LEAD_RUNNING, leadLine('launch', 902, 'w-other', 'six', '-', '-', 'another-session'), 'not a row'].join('\n')}\n`
  expect(leadWire(text, ['local-id'])).toBe(LEAD_RUNNING.join('\n'))
  expect(leadWire(text, [])).toBe('')
  expect(leadWire('', ['local-id'])).toBe('')

  // the viewer's own project has a ledger too: it is drawn until the session mirrors another
  const kit = engine(on, LEAD_PLANS())
  kit.extra[LEAD_AT] = `${LEAD_RUNNING.join('\n')}\n`
  kit.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  expect((await leadPicture($))?.alt).toBe('에이전트 그림 — 에이전트 2명')

  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const shot = { plans: Object.entries(LEAD_PLANS()).map(([slug, one]) => ({ slug, isArchived: false, ...one })), cwd: '/host', root: '/host' }
  // a working session of a version before this sends no rows: no picture, and never the viewer's own
  await hostSends($, { snapshot: shot })
  expect(await drawnText($)).toContain('거울: session_host')
  expect(await leadPicture($)).toBe(null)

  // the working session's rows: its one agent, drawn as its own pane draws it
  const there = `${[leadLine('launch', 900, 'w-cards', 'cards', '-', '-', 'host-id'), leadLine('forward', 990, 'w-cards', 'cards', 'add', '카드 한 장 더', 'host-id')].join('\n')}\n`
  await hostSends($, { snapshot: shot, sessionsSeen: { own: ['host-id'], known: [] }, lead: leadWire(there, ['host-id']) })
  const mirrored = await leadPicture($)
  expect(mirrored?.alt).toBe('에이전트 그림 — 에이전트 1명')
  for (const part of ['호스트 세션', '에이전트 · 색 카드', '카드 한 장 더', '추가 전달']) expect(mirrored?.source ?? '').toContain(part)
  expect(mirrored?.source ?? '').not.toContain('에이전트 · 여섯 줄')
  expect(await drawnText($)).toContain('지휘 세션')

  // the rows are gone there: the picture goes here too
  await hostSends($, { snapshot: shot, sessionsSeen: { own: ['host-id'], known: [] }, lead: '' })
  expect(await leadPicture($)).toBe(null)
})

test('lead T75 지휘 칸은 제목 줄로 접히고 펴진다 — 접어도 몇 명이 일하는지는 남고, 새 세션에서도 접힌 채다', async ($, on) => {
  const kit = engine(on, LEAD_PLANS())
  kit.extra[LEAD_AT] = `${LEAD_RUNNING.join('\n')}\n`
  // a value kept before this card folded names no such card: open
  kit.store.set(FOLD_STORE, { plan: false, words: true })
  await start($)
  expect(await foldLine($, 'fold-lead')).toBe('[▾ 지휘 세션 에이전트 2명]')
  expect(await leadPicture($)).not.toBe(null)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'fold-lead' })
  expect(await foldLine($, 'fold-lead')).toBe('[▸ 지휘 세션 에이전트 2명]')
  expect(kit.store.get(FOLD_STORE)).toMatchObject({ lead: true, plan: false })
  await ui.unmount()
  expect(await leadPicture($)).toBe(null)

  await start($)
  expect(await foldLine($, 'fold-lead')).toBe('[▸ 지휘 세션 에이전트 2명]')
  const again = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await again.press({ key: 'fold-lead' })
  expect(await foldLine($, 'fold-lead')).toBe('[▾ 지휘 세션 에이전트 2명]')
  await again.unmount()
  expect(await leadPicture($)).not.toBe(null)
})

test('lead T76 완료된 계획의 끝난 일은 사라지고, 남은 것이 없으면 칸도 없다', async ($, on) => {
  const kit = engine(on, {
    six: plan({ title: '여섯 줄 — 글 파일을 만든다', status: 'in_progress', steps: ['[x] 첫 글 — `fa`', '[~] 둘째 글 — `fb`', '셋째 글 — `fc`'] }),
    whole: plan({ title: '단계를 다 한 계획', status: 'testing', steps: ['[x] 하나', '[x] 둘'] }),
    said: plan({ title: '완료라고 적은 계획', status: 'done', steps: ['[x] 하나', '둘'] }),
  })
  const ended = (agent: string, slug: string) => [leadLine('launch', 900, agent, slug), leadLine('close', 960, agent, slug)]
  kit.extra[LEAD_AT] = `${[...ended('w-1', 'whole'), ...ended('w-2', 'said'), ...ended('w-3', 'six'), ...ended('w-4', 'six')].join('\n')}\n`
  await start($)
  const picture = await leadPicture($)
  expect(picture?.alt).toBe('에이전트 그림 — 끝난 일 2개')
  expect(picture?.source).toContain('✓ 여섯 줄 · 맡긴 일 2개 끝')
  for (const gone of ['단계를 다 한 계획', '완료라고 적은 계획']) expect(picture?.source).not.toContain(gone)

  // the last steps are reported done: the plan is over, and nothing is left to show
  for (const step of [2, 3]) expect((await signal($, step, 'done', undefined, 'six')).deny).toBeUndefined()
  expect(await leadPicture($)).toBe(null)
  expect(await drawnText($)).not.toContain('지휘 세션')
})

test('lead T52 끝난 지 하루가 지난 일과 완료된 계획의 일은 창에서도 거울 창에서도 내려간다', async ($, on) => {
  const HOUR = 3600
  const now = 30 * HOUR
  const ended = (agent: string, slug: string, hoursAgo: number, session = 'local-id') => [leadLine('launch', now - hoursAgo * HOUR - 60, agent, slug, '-', '-', session), leadLine('close', now - hoursAgo * HOUR, agent, slug, '-', '-', session)]
  const rows = (session?: string) => [...ended('w-old', 'six', 25, session), ...ended('w-gone', 'shelved', 1, session), ...ended('w-new', 'cards', 1, session)]
  const kit = engine(on, LEAD_PLANS(), { at: now * 1000 }, { shelved: plan({ title: '보관된 일', status: 'done', steps: ['[x] 하나'] }) })
  kit.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  kit.extra[LEAD_AT] = `${rows().join('\n')}\n`
  await start($)
  const picture = await leadPicture($)
  expect(picture?.alt).toBe('에이전트 그림 — 끝난 일 1개')
  expect(picture?.source).toContain('✓ 색 카드')
  expect(picture?.source).not.toContain('여섯 줄')
  expect(picture?.source).not.toContain('shelved')

  // the viewer lets the same ones go: the working session says which plans are archived there
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const shot = { plans: Object.entries(LEAD_PLANS()).map(([slug, one]) => ({ slug, isArchived: false, ...one })), cwd: '/host', root: '/host' }
  const there = { snapshot: shot, sessionsSeen: { own: ['host-id'], known: [] }, lead: rows('host-id').join('\n') }
  await hostSends($, { ...there, leadArchived: ['shelved'] })
  expect((await leadPicture($))?.alt).toBe('에이전트 그림 — 끝난 일 1개')
  // a working session that does not say it (an older version): time alone
  await hostSends($, there)
  expect((await leadPicture($))?.alt).toBe('에이전트 그림 — 끝난 일 2개')

  // nothing left to show: no picture at all
  await hostSends($, { ...there, lead: ended('w-old', 'six', 25, 'host-id').join('\n') })
  expect(await leadPicture($)).toBe(null)
})

test('lead T59 창과 거울 창은 앱이 실제로 돌리는 에이전트만 하는 중으로 보인다', async ($, on) => {
  const IDS = ['a0000000000000001', 'a0000000000000002'] as const
  const rows = (session?: string) => [leadLine('launch', 900, IDS[0], 'six', '-', '-', session), leadLine('launch', 901, IDS[1], 'cards', '-', '-', session)]
  const asked = { times: 0 }
  const running = { ids: [IDS[1]] as readonly string[] }
  on('agent.list', () => {
    asked.times += 1

    return { value: IDS.map(id => ({ id, description: id, type: 'x', status: running.ids.includes(id) ? 'running' : 'idle' })) } as never
  })
  const kit = engine(on, LEAD_PLANS())
  kit.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  // no ledger: the app is not asked
  expect(asked.times).toBe(0)

  kit.extra[LEAD_AT] = `${rows().join('\n')}\n`
  await $.command.run({ command: 'scv-dashboard', args: '' } as never)
  const picture = await leadPicture($)
  expect(picture?.alt).toBe('에이전트 그림 — 에이전트 1명')
  expect((picture?.source ?? '').split('>하는 중<').length - 1).toBe(1)
  expect([picture?.source.includes('>끝 기록 없음<'), picture?.source.includes('끝내지 못함')]).toEqual([true, false])

  // the last one ends and no row says so
  running.ids = []
  await $.command.run({ command: 'scv-dashboard', args: '' } as never)
  const still = await leadPicture($)
  expect([still?.alt, still?.motion, (still?.source ?? '').includes('>하는 중<')]).toEqual(['에이전트 그림 — 지금 도는 에이전트 없음', '', false])

  // the viewer draws the same from what the working session sends; an older one sends nothing: its ledger's word
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const shot = { plans: Object.entries(LEAD_PLANS()).map(([slug, one]) => ({ slug, isArchived: false, ...one })), cwd: '/host', root: '/host' }
  const there = { snapshot: shot, sessionsSeen: { own: ['host-id'], known: [] }, lead: rows('host-id').join('\n') }
  await hostSends($, { ...there, leadSeen: { agents: [{ id: IDS[0], status: 'idle' }, { id: IDS[1], status: 'running' }], sessions: [] } })
  const mirrored = await leadPicture($)
  expect([mirrored?.alt, mirrored?.source.includes('>끝 기록 없음<'), mirrored?.source.includes('끝내지 못함')]).toEqual(['에이전트 그림 — 에이전트 1명', true, false])
  await hostSends($, there)
  expect((await leadPicture($))?.alt).toBe('에이전트 그림 — 에이전트 2명')
})

test('lead T62 창은 단계가 다 끝난 에이전트를 닫음 줄이 없어도 끝난 일로 보이고, 남은 것은 끝내지 못함으로 둔다', async ($, on) => {
  const [DONE, LEFT] = ['a0000000000000001', 'a0000000000000002'] as const
  const running = { ids: [DONE] as readonly string[] }
  on('agent.list', () => ({ value: [DONE, LEFT].map(id => ({ id, description: id, type: 'x', status: running.ids.includes(id) ? 'running' : 'completed' })) }) as never)
  const kit = engine(on, { ...LEAD_PLANS(), six: plan({ title: '여섯 줄 — 글 파일을 만든다', status: 'in_progress', steps: ['[x] 첫 글 파일 만들기', '[x] 둘째 글 파일 만들기', '[x] 임시 글 파일 만들기', '글 올리기'] }) })
  kit.extra[LEAD_AT] = `${[leadLine('launch', 900, DONE, 'six', '-', 'auto'), leadLine('launch', 901, LEFT, 'cards', '-', 'auto')].join('\n')}\n`
  await start($)
  // its steps are over and it still runs: a box at work, not a finished line
  expect((await leadPicture($))?.alt).toBe('에이전트 그림 — 에이전트 1명')

  // it ended and no row says so: the app does
  running.ids = []
  await $.command.run({ command: 'scv-dashboard', args: '' } as never)
  const picture = await leadPicture($)
  expect(picture?.alt).toBe('에이전트 그림 — 지금 도는 에이전트 없음 · 끝난 일 1개')
  expect((picture?.source ?? '').split('>끝내지 못함<').length - 1).toBe(1)
})

test('lead T74 계획 없이 띄운 에이전트는 창과 거울 창에서 임시 계획 상자 하나로 보이고, 띠도 그 임시 계획을 가리킨다', async ($, on) => {
  const IDS = ['a0000000000000001', 'a0000000000000002', 'a0000000000000003'] as const
  const TEMP = 'temp-20261216-1'
  const WHAT = ['카드 뒷판 바꾸기', '재도전 규칙', '기록에 없는 일']
  const list = { value: [] as { id: string; description: string; type: string; status: string; parentId?: string }[] }
  on('agent.list', () => ({ value: list.value }) as never)
  const at = (running: readonly number[]) => IDS.map((id, n) => ({ id, description: WHAT[n] ?? '', type: 'x', status: running.includes(n) ? 'running' : 'completed' }))
  const launch = (n: number, session?: string) => leadLine('launch', 900 + n, IDS[n] ?? '', TEMP, '-', 'auto', session).split('\t').map((cell, i) => (i === 6 ? (WHAT[n] ?? '') : i === 5 ? '-' : cell)).join('\t')
  const rows = (session?: string) => [launch(0, session), launch(1, session)].join('\n')
  const clock = { at: 1_000_000 }
  const kit = engine(on, LEAD_PLANS(), clock)
  kit.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  kit.extra[LEAD_AT] = `${rows()}\n`
  list.value = [...at([0, 1]).slice(0, 2), { id: 'a0000000000000009', description: '아래 일', type: 'x', status: 'running', parentId: IDS[0] }]
  await start($)
  const picture = await leadPicture($)
  expect(picture?.alt).toBe('에이전트 그림 — 에이전트 2명')
  for (const part of ['에이전트 2명이 일하는 중', '임시 계획 · 12-16 (1)', '2명 하는 중', '계획 없이 맡긴 일 2개', '카드 뒷판 바꾸기', '재도전 규칙']) expect(picture?.source ?? '').toContain(part)
  expect(picture?.source ?? '').not.toContain('기록에 없는')
  expect(textsOf(await drawnNodes($))).toContain('지금 하는 계획 · 임시 계획 · 12-16 (1)')
  expect(buttons(await drawnNodes($), 'now-bar-go')).toEqual([])

  // one at work that no row names: counted, and never "no agent at work"
  list.value = at([2])
  await $.command.run({ command: 'scv-dashboard', args: '' } as never)
  const just = await leadPicture($)
  expect(just?.alt).toBe('에이전트 그림 — 에이전트 1명')
  for (const part of ['기록에 없는 에이전트 1명', '기록에 없는 일', '끝 · 기록 남기는 중']) expect(just?.source ?? '').toContain(part)
  // the temp plan whose works are all done is over: gone, once it was seen that their ends were not written down
  clock.at += 11 * 60_000
  await $.command.run({ command: 'scv-dashboard', args: '' } as never)
  const stray = await leadPicture($)
  expect(stray?.alt).toBe('에이전트 그림 — 에이전트 1명')
  expect(stray?.source ?? '').toContain('기록에 없는 에이전트 1명')
  expect(stray?.source ?? '').not.toContain('임시 계획')

  // the viewer draws the same from what the working session sends
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const shot = { plans: Object.entries(LEAD_PLANS()).map(([slug, one]) => ({ slug, isArchived: false, ...one })), cwd: '/host', root: '/host' }
  await hostSends($, { snapshot: shot, sessionsSeen: { own: ['host-id'], known: [] }, lead: rows('host-id'), leadSeen: { agents: at([2]).map(one => ({ id: one.id, status: one.status, what: one.description })), sessions: [] } })
  const there = await leadPicture($)
  expect([there?.alt, there?.source]).toEqual([stray?.alt, stray?.source])
})

test('lead T83 본 세션이 뒤로 보낸 명령은 지휘 칸 맨 위에 보이고, 끝 알림이 오면 사라진다 — 거울 창도 같다', async ($, on) => {
  const kit = nowEngine(on)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  kit.proc.stdout = JSON.stringify({ sessionId: 'local-id', bridgeSessionId: 'session_viewer' })
  await start($)
  await spoken($, '올리고 설치까지 해 줘')
  const behind = async (what: string) => await $.tool.call({ tool: 'Bash', command: 'x', description: what, run_in_background: true } as never)
  await behind('합치기부터 이 맥 설치까지')
  // no lead ledger: no lead card, whatever runs
  expect(await leadPicture($)).toBe(null)
  expect(await drawnText($)).not.toContain('지휘 세션')
  // another session's ledger is none of this one's
  const launched = (session: string) => leadLine('launch', 900, 'w-1', 'a', '-', 'auto', session)
  kit.extra[LEAD_AT] = `${launched('another-session')}\n`
  await $.command.run({ command: 'scv-dashboard', args: '' } as never)
  expect(await leadPicture($)).toBe(null)

  const LINE = '뒤에서 도는 명령 1개 · 하는 중 · 합치기부터 이 맥 설치까지'
  // the picture's texts as one, however many lines a long name took
  const wordsOf = (source = '') => [...source.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(found => (found[1] ?? '').trim()).join(' ')
  const gone = leadLine('close', 960, 'w-1', 'a')
  kit.extra[LEAD_AT] = `${[launched('local-id'), gone].join('\n')}\n`
  await $.command.run({ command: 'scv-dashboard', args: '' } as never)
  const picture = await leadPicture($)
  expect([picture?.alt, picture?.motion.includes('blink'), wordsOf(picture?.source).startsWith(LINE)]).toEqual(['에이전트 그림 — 뒤의 명령 1개 · 끝난 일 1개', true, true])

  await behind('전체 시험')
  const two = await leadPicture($)
  expect(wordsOf(two?.source)).toContain('뒤에서 도는 명령 2개 · 하는 중 · 합치기부터 이 맥 설치까지 외 1개')
  expect(await foldLine($, 'fold-lead')).toBe('[▾ 지휘 세션 뒤의 명령 2개 · 끝난 일 1개]')

  // their ends come: the line is gone, and the rest of the picture stays
  for (const id of ['bg1', 'bg2']) await $.prompt.submit({ text: NOTICE(id, 'completed', 'done (exit code 0)'), wait: false, origin: { kind: 'task-notification' }, turnId: 't1' } as never)
  const after = await leadPicture($)
  expect([after?.alt, after?.motion, (after?.source ?? '').includes('뒤에서 도는 명령')]).toEqual(['에이전트 그림 — 끝난 일 1개', '', false])

  // the viewer draws the same line from what the working session sends — and none without a ledger there
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const shot = { plans: [{ slug: 'a', isArchived: false, ...plan({ title: 'p', status: 'in_progress', steps: ['[x] a', 'b', 'c'] }) }], cwd: '/host', root: '/host' }
  const there = { snapshot: shot, sessionsSeen: { own: ['host-id'], known: [] }, jobs: { jobs: [{ id: 'bg1', title: '합치기부터 이 맥 설치까지', kind: 'command', startedAt: 900_000, changedAt: 900_000 }], extra: 0 } }
  await hostSends($, { ...there, lead: [launched('host-id'), leadLine('close', 960, 'w-1', 'a', '-', '-', 'host-id')].join('\n') })
  const far = await leadPicture($)
  expect([far?.alt, wordsOf(far?.source).startsWith(LINE)]).toEqual(['에이전트 그림 — 뒤의 명령 1개 · 끝난 일 1개', true])
  await hostSends($, { ...there, lead: '' })
  expect(await leadPicture($)).toBe(null)
})

test('lead T84 보관된 계획의 끝난 일은 창에 끝내지 못함으로 남지 않고, 이어 시킨 말은 세어진다', async ($, on) => {
  const IDS = ['a0000000000000001', 'a0000000000000002'] as const
  const kit = engine(on, LEAD_PLANS(), { at: 1_000_000 }, { shelved: plan({ title: '보관된 일', status: 'done', steps: ['[x] 하나'] }) })
  const loose = (kind: string, at: number, what: string, note: string) => [kind, String(at), 'local-id', IDS[1], 'temp-20261216-1', '-', what, '-', note].join('\t')
  kit.extra[LEAD_AT] = `${[
    leadLine('launch', 100, IDS[0], 'shelved', '-', 'auto'),
    leadLine('end', 200, IDS[0], 'shelved', 'auto', '보관을 마쳤습니다.'),
    loose('launch', 210, '원인과 초안', 'auto'),
    ['made', '300', 'local-id', IDS[1], 'cards', '-', '-', '-', '-'].join('\t'),
    loose('end', 310, 'auto', '초안을 냈습니다.'),
    loose('resume', 400, 'resumed', '계획 승인'),
    loose('end', 510, 'auto', '만들었습니다.'),
  ].join('\n')}\n`
  await start($)
  const picture = await leadPicture($)
  expect(picture?.alt).toBe('에이전트 그림 — 끝난 일 1개')
  expect(picture?.source).toContain('✓ 원인과 초안 · 끝남 · 5분 · 전달 1개')
  expect(picture?.source).toContain('새 계획: 색 카드')
  for (const gone of ['끝내지 못함', '다시 맡겨야 함', '보관된 일']) expect(picture?.source).not.toContain(gone)
})

test('lead T96 상자 안의 초록 줄이 진짜 단추다 — 누르면 끝난 일의 이름이 보이고, 다시 누르면 접힌다', async ($, on) => {
  const kit = engine(on, LEAD_PLANS())
  kit.extra[LEAD_AT] = `${LEAD_RUNNING.join('\n')}\n`
  await start($)
  const DONE = '첫 글 파일 만들기'
  const look = async () => {
    const nodes = await drawnNodes($)
    const line = keyed(nodes, 'Button', 'lead-done-w-')

    return {
      labels: line.map(one => one.props?.label),
      all: textsOf(nodes).filter(text => /^끝난 일 \d+개 (모두 )?(펼치기|접기)$/.test(text)),
      source: String(nodes.find(node => node.type === 'Svg' && String(node.props?.source ?? '').includes('id="lead"'))?.props?.source ?? ''),
    }
  }
  const [SIX, CARDS] = ['lead-done-w-six six', 'lead-done-w-cards cards']

  const folded = await look()
  expect(folded.labels).toEqual(['▸ 끝난 일 1개', '▸ 끝난 일 1개'])
  expect(folded.all).toEqual(['끝난 일 2개 펼치기'])
  // the picture under it does not draw the same line: what looks like a button is the button
  expect(folded.source).not.toMatch(/[▸▾]/)
  expect(folded.source).not.toContain('>끝난 일 1개<')
  expect(folded.source).not.toContain(`>${DONE}<`)

  // the box that was pressed opens, the other one stays as it was
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: SIX })
  const one = await look()
  expect(one.labels).toEqual(['▾ 끝난 일 1개', '▸ 끝난 일 1개'])
  expect(one.source).toContain(`>${DONE}<`)
  expect(one.source).not.toContain('>첫 카드 만들기<')
  // with one of two open the line under the picture opens the rest
  expect(one.all).toEqual(['끝난 일 2개 모두 펼치기'])
  await ui.press({ key: 'lead-done-toggle' })
  const open = await look()
  expect(open.labels).toEqual(['▾ 끝난 일 1개', '▾ 끝난 일 1개'])
  expect(open.source).toContain('>첫 카드 만들기<')
  expect(open.all).toEqual(['끝난 일 2개 접기'])
  await ui.press({ key: SIX })
  expect((await look()).labels).toEqual(['▸ 끝난 일 1개', '▾ 끝난 일 1개'])
  await ui.press({ key: CARDS })
  expect(await look()).toEqual(folded)
  await ui.press({ key: 'lead-done-toggle' })
  expect(await look()).toEqual(open)
  await ui.press({ key: 'lead-done-toggle' })
  expect(await look()).toEqual(folded)
  await ui.unmount()

  // a phone lays no button over the picture: the picture's line has no arrow, and the button under it opens the boxes
  const phone = await drawnNodes($, 'mobile')
  const source = String(phone.find(node => node.type === 'Svg' && String(node.props?.source ?? '').includes('id="lead"'))?.props?.source ?? '')
  expect(keyed(phone, 'Button', 'lead-done-w-')).toEqual([])
  expect(source).toContain('>끝난 일 1개<')
  expect(source).not.toMatch(/[▸▾]/)
  expect(keyed(phone, 'Button', 'lead-done-toggle').length).toBe(1)

  // the pane that mirrors another session: the same line, pressed there
  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  const plans = Object.entries(LEAD_PLANS()).map(([slug, one]) => ({ slug, isArchived: false, ...one }))
  await hostSends($, { snapshot: { plans, cwd: '/host', root: '/host' }, sessionsSeen: { own: ['host-id'], known: [] }, lead: [leadLine('launch', 900, 'w-six', 'six', '-', '-', 'host-id'), leadLine('launch', 901, 'w-cards', 'cards', '-', '-', 'host-id')].join('\n') })
  expect((await look()).labels).toEqual(['▸ 끝난 일 1개', '▸ 끝난 일 1개'])
  const far = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await far.press({ key: SIX })
  expect((await look()).labels).toEqual(['▾ 끝난 일 1개', '▸ 끝난 일 1개'])
  expect((await look()).all).toEqual(['끝난 일 2개 모두 펼치기'])
  expect((await look()).source).toContain(`>${DONE}<`)
  await far.unmount()
})

test('lead T95 끝난 일이 수백 줄이어도 펼친 창과 거울 창이 그려진다 — 그림은 나뉘고 줄은 모두 남는다', async ($, on) => {
  const COUNT = 200
  // A short plan is the one on screen, so the long one is drawn in the lead picture alone. With the long one on screen its
  // 201 steps were 201 rows more in each of the two dozen drawings here, and the test took 5.1–5.3 s on a slow Linux
  // runner, over the kit's 5 s (2026-12-25). A long plan on screen is wheel T48's.
  const files = {
    top: plan({ title: '짧은 계획', status: 'in_progress', steps: ['[~] 하나'] }),
    six: plan({ title: '긴 계획', status: 'in_progress', steps: [...Array.from({ length: COUNT }, (_, i) => `[x] 일감 ${i + 1}.`), '[~] 남은 일'] }),
  }
  const row = (session: string) => leadLine('launch', 900, 'w-six', 'six', '-', '-', session).replace('1-3', '1-100,101-201')
  const kit = engine(on, files)
  kit.extra[LEAD_AT] = `${row('local-id')}\n`
  await start($)
  const leadPictures = (nodes: readonly Drawn[]) => nodes.filter(node => node.type === 'Svg' && String(node.props?.source ?? '').includes('id="lead"'))
  const isWhole = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key: 'lead-done-w-six six' })
    const nodes = await drawnNodes($)
    expect(keyed(nodes, 'Select', 'plan')[0]?.props?.value).toBe('top')
    expect(textsOf(nodes)).not.toContain('대시보드를 그리지 못함')
    const pictures = leadPictures(nodes)
    expect(pictures.length).toBeGreaterThan(1)
    for (const one of pictures) expect(Number(one.props?.height)).toBeLessThanOrEqual(4096)
    const source = pictures.map(one => String(one.props?.source)).join('')
    for (let i = 1; i <= COUNT; i += 1) expect(source.split(`>일감 ${i}.<`).length - 1).toBe(1)
    await ui.press({ key: 'lead-done-w-six six' })
    expect(leadPictures(await drawnNodes($)).length).toBe(1)
    await ui.unmount()
  }
  await isWhole()

  await $.command.run({ command: 'scv-mirror', args: 'session_host' } as never)
  await hostSends($, { snapshot: { plans: Object.entries(files).map(([slug, one]) => ({ slug, isArchived: false, ...one })), cwd: '/host', root: '/host' }, sessionsSeen: { own: ['host-id'], known: [] }, lead: row('host-id') })
  await isWhole()
})

test('lead T98 옛 판이 남긴 "전부 펼침"을 만나도 그려지고, 둘째 조각에 있는 줄도 제 상자만 접는다', async ($, on) => {
  const COUNT = 99
  const steps = (name: string) => [...Array.from({ length: COUNT }, (_, i) => `[x] ${name} ${i + 1}.`), '[~] 남은 일']
  const kit = engine(on, { six: plan({ title: '긴 계획', status: 'in_progress', steps: steps('일감') }), cards: plan({ title: '긴 카드', status: 'in_progress', steps: steps('카드') }) })
  kit.extra[LEAD_AT] = `${[leadLine('launch', 900, 'w-six', 'six'), leadLine('launch', 901, 'w-cards', 'cards')].join('\n').replaceAll('1-3', '1-100')}\n`
  const kept = { value: true as unknown, version: 1 }
  on('state.get' as never, ((_: unknown, e: { key: string }, next: (e: unknown) => unknown) => (e.key === 'leadDoneOpen' ? { value: { ...kept } } : next(e))) as never)
  on('state.set' as never, ((_: unknown, e: { key: string; value: unknown }, next: (e: unknown) => unknown) => {
    if (e.key !== 'leadDoneOpen') return next(e)
    Object.assign(kept, { value: e.value, version: kept.version + 1 })

    return { value: { isSet: true, version: kept.version } }
  }) as never)
  await start($)
  const look = async () => {
    const nodes = await drawnNodes($)
    const piecesOf = (key: string) => nodes.flatMap(node => (String(node.props?.key ?? '').startsWith('lead-piece-') && JSON.stringify(node).includes(`"${key}"`) ? [String(node.props?.key)] : []))
    const source = nodes.filter(node => node.type === 'Svg' && String(node.props?.source ?? '').includes('id="lead"')).map(node => String(node.props?.source)).join('')

    return { labels: keyed(nodes, 'Button', 'lead-done-w-').map(one => one.props?.label), six: source.split('>일감 ').length - 1, cards: source.split('>카드 ').length - 1, at: piecesOf('lead-done-w-cards cards') }
  }
  // kept true: every box is open, as it was in that version
  const was = await look()
  expect([was.labels, was.six, was.cards]).toEqual([[`▾ 끝난 일 ${COUNT}개`, `▾ 끝난 일 ${COUNT}개`], COUNT, COUNT])
  // the line of the second box stands in a later piece, and folds its own box alone
  expect(was.at.length).toBe(1)
  expect(was.at).not.toEqual(['lead-piece-0'])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'lead-done-w-cards cards' })
  expect(kept.value).toEqual(['w-six six'])
  expect(await look()).toMatchObject({ labels: [`▾ 끝난 일 ${COUNT}개`, `▸ 끝난 일 ${COUNT}개`], six: COUNT, cards: 0 })
  // kept false: every box is folded, and the first press opens one
  Object.assign(kept, { value: false, version: kept.version + 1 })
  await ui.press({ key: 'lead-done-w-cards cards' })
  expect(kept.value).toEqual(['w-cards cards'])
  await ui.unmount()
})

test('lead T33 영어를 고르면 에이전트 그림 칸의 글에 한글이 남지 않는다— 계획 이름과 사람의 말만 그대로', async ($, on) => {
  const kit = engine(on, LEAD_PLANS())
  withProject(kit, { settings: EN })
  kit.extra[LEAD_AT] = `${LEAD_RUNNING.join('\n')}\n`
  await start($)
  const picture = await leadPicture($)

  expect(picture?.alt).toBe('Agents — 2 agents')
  const texts = [...(picture?.source ?? '').matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(found => found[1] ?? '')
  const own = ['여섯 줄', '색 카드', 'b.txt 는 필요 없어. 지워 줘.', '첫 글 파일 만들기', '둘째 글 파일 만들기', '임시 글 파일 만들기', '첫 카드 만들기', '둘째 카드 만들기', '셋째 카드 만들기']
  expect(texts.map(text => own.reduce((left, one) => left.split(one).join(''), text)).filter(text => /[가-힣]/.test(text))).toEqual([])
  expect(texts).toContain('Host session')
})

// ── 끝 알림이 붙어 와도 · 안 와도, 엔진의 "도는 일 목록"으로 끝난 명령이 목록에서 빠진다 ──────────────────
import { jobsEndedByFlight } from './model'

test('flight-end T1 목록에 없는 명령은 끝났다 — 방금 시작한 것 · 목록을 못 받은 때 · 이름을 모르는 것은 그대로', () => {
  const board = { jobs: [job({ id: 'a', title: 'A', startedAt: 100 }), job({ id: 'b', title: 'B', startedAt: 100 }), job({ id: 'n', title: '막 시작', startedAt: 500 }), job({ id: 'bash-9', title: '이름 모름', startedAt: 100 }), job({ id: 'tab:c1', title: '탭', kind: 'terminal', startedAt: 100 })], extra: 0 }
  const got = jobsEndedByFlight(board, [{ id: 'b', type: 'shell' }], 500)
  expect(got.ended.map(one => one.id)).toEqual(['a'])
  expect(got.board.jobs.map(one => one.id)).toEqual(['b', 'n', 'bash-9', 'tab:c1'])
  expect(jobsEndedByFlight(board, undefined, 500).ended).toEqual([])
  expect(jobsEndedByFlight(board, 'x', 500).board).toEqual(board)
})

const fixedStop = async ($: Engine, tasks?: unknown[]) => {
  await turnEnd($, 'answer', 1_000)

  return stop($, tasks)
}

test('flight-end T2 붙어 온 앞 알림이 turnId 없이 와도 다음 턴 끝에서 그 명령이 빠진다', async ($, on) => {
  const env = nowEngine(on)
  on('classic.Stop', () => ({}) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await startTwo($)
  await $.prompt.submit({ text: NOTICE('bg1', 'completed', 'x (exit code 0)'), wait: false, origin: { kind: 'task-notification' } } as never)
  env.clock.at += 10_000
  await $.turn.start({ text: NOTICE('bg2', 'completed', 'y (exit code 0)'), turnId: 't1' })
  await fixedStop($, [])
  const drawn = await drawnText($)
  expect(drawn).toContain('시험 서버 5175 다시 빌드 끝')
  expect(drawn).not.toContain('뒤에서 도는 일을 기다리는 중')
})

test('flight-end T3 끝 알림이 아예 오지 않아도 목록에 없으면 빠진다 — 도는 것은 남는다', async ($, on) => {
  const env = nowEngine(on)
  on('classic.Stop', () => ({}) as never)
  await startTwo($)
  env.clock.at += 10_000
  await fixedStop($, [{ id: 'bg2', type: 'shell', status: 'running', description: 'b' }])
  const drawn = await drawnText($)
  expect(drawn).toContain('시험 서버 5175 다시 빌드 끝')
  expect(drawn).not.toContain('메달 기준 그림 찾기 끝')
  expect(drawn).toContain('메달 기준 그림 찾기')
})

test('flight-end T4 목록을 못 받은 턴 끝은 아무것도 빼지 않는다', async ($, on) => {
  const env = nowEngine(on)
  on('classic.Stop', () => ({}) as never)
  await startTwo($)
  env.clock.at += 10_000
  await fixedStop($)
  const drawn = await drawnText($)
  expect(drawn).not.toContain('시험 서버 5175 다시 빌드 끝')
  expect(drawn).not.toContain('메달 기준 그림 찾기 끝')
})

// The case seen in a real session: two subagents sent behind, their turn ends never reached the mod, and the card said
// "서브에이전트 2개 일하는 중" for fourteen hours. The engine's two lists tell the stop they are over.
const twoBehind = async ($: Engine, on: On, listed: { ids: readonly string[] | null }) => {
  const env = nowEngine(on)
  on('classic.Stop', () => ({}) as never)
  on('agent.list', () => {
    if (listed.ids === null) throw new Error('no list')

    return { value: listed.ids.map(id => ({ id, description: id, type: 'general-purpose', status: 'running' })) } as never
  })
  await start($)
  await spoken($, '둘 돌려')
  await spawnBehind($, '문서 고치기')
  await spawnBehind($, '시험 정리')
  await turnEnd($, 'answer', 5_000)

  return env
}

test('agents-end T3 끝 사건을 놓친 서브에이전트 둘은 메인 턴이 멈출 때 두 목록에 없으면 끝으로 닫힌다', async ($, on) => {
  const listed = { ids: ['ag-문서 고치기', 'ag-시험 정리'] as readonly string[] | null }
  const env = await twoBehind($, on, listed)
  env.clock.at += 10_000
  // both still in flight: nothing changes
  await stop($, [{ id: 'ag-문서 고치기', type: 'subagent', status: 'running' }, { id: 'ag-시험 정리', type: 'subagent', status: 'running' }])
  expect(await drawnText($)).toContain('서브에이전트 2개 일하는 중')
  // they finish; no subagent turn end comes. The next stop: the engine's list is empty and its agent list names one
  listed.ids = ['ag-시험 정리']
  env.clock.at += 60_000
  await fixedStop($, [])
  expect(await drawnText($)).toContain('서브에이전트 1개 일하는 중')
  // one more stop: the agent list names neither — the card no longer says anyone is at work
  listed.ids = []
  env.clock.at += 60_000
  await fixedStop($, [])
  const drawn = await drawnText($)
  expect(drawn).not.toContain('일하는 중')
  expect(drawn).toContain('서브에이전트 일 끝')
})

test('agents-end T4 엔진 목록이 없거나 에이전트 목록을 못 읽은 멈춤은 에이전트를 닫지 않는다', async ($, on) => {
  const listed = { ids: null as readonly string[] | null }
  const env = await twoBehind($, on, listed)
  env.clock.at += 10_000
  await fixedStop($, [])
  expect(await drawnText($)).toContain('서브에이전트 2개 일하는 중')
  listed.ids = []
  await fixedStop($)
  expect(await drawnText($)).toContain('서브에이전트 2개 일하는 중')
})

const startTwo = async ($: Engine) => {
  await start($)
  await spoken($, '돌려')
  await $.tool.call({ tool: 'Bash', command: 'a', description: '시험 서버 5175 다시 빌드', run_in_background: true } as never)
  await $.tool.call({ tool: 'Bash', command: 'b', description: '메달 기준 그림 찾기', run_in_background: true } as never)
  await turnEnd($, 'answer', 5_000)
}
