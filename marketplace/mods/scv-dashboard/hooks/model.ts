// Pure steps of the SCV dashboard: text in, values out, nothing read or written.
// The hooks module reads the files and watches the session; these only shape what it saw.

import type {
  AgentOutcome,
  AgentState,
  BigProof,
  Block,
  CardExtra,
  CardLine,
  OpenQuestion,
  Catalog,
  DoneEntry,
  Evidence,
  EvidenceFile,
  GearRunFile,
  Job,
  JobBoard,
  Live,
  MadeFunction,
  OrderMode,
  Permit,
  PipelineStep,
  PlanFile,
  Plan,
  PowerWord,
  Since,
  Stage,
  StageState,
  StepFunctions,
  StepMark,
  StepSignal,
  StepSource,
  Stopped,
  Task,
  TestRow,
  TestRun,
  TurnState,
  UsageLimit,
  WorkEntry,
} from '../types'
import { cleanLang, langChoice } from './lang'

const STATUS_ORDER = ['in_progress', 'paused', 'testing', 'planned', 'done', 'archived']

const MARKS: readonly [RegExp, StageState][] = [
  [/^\[x\]\s*|^✅\s*/i, 'done'],
  [/^\[~\]\s*|^🔄\s*/, 'doing'],
  [/^\[!\]\s*|^⛔\s*/, 'blocked'],
]

const frontmatter = (text: string, key: string) =>
  text.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'))?.[1]?.trim().replace(/^["']|["']$/g, '')

const section = (text: string, names: readonly string[]) => {
  const lines = text.split('\n')
  const heads = names.map(name => `## ${name}`.toLowerCase())
  // only a heading line is lower-cased: a plan has hundreds of others, and this runs several times for each plan
  const start = lines.findIndex(line => line.includes('## ') && heads.includes(line.trim().toLowerCase()))
  if (start < 0) return []
  const end = lines.findIndex((line, i) => i > start && /^## /.test(line))

  return lines.slice(start + 1, end < 0 ? undefined : end)
}

const STEP_HEADS = ['Suggested path', 'Steps']
const PIPELINE_HEADS = ['순수함수 · 파이프라인 (Pure functions & pipeline)', '순수함수 · 파이프라인', 'Pure functions & pipeline']
const LOG_HEADS = ['변경 이력']

// The part of a plan's text the pane reads: what stands before the first section, the steps, the pipeline and, of the
// change log, each entry's first line and its reason. The engine refuses a state value over 4,194,304 characters, and
// the pane holds every plan at once: whole logs of a long project went past it, and the pane then knew no plan at all.
export const planForPane = (planText: string): string =>
  [
    planText.split(/^## /m, 1)[0] ?? '',
    ...[STEP_HEADS, PIPELINE_HEADS].flatMap(heads => [`## ${heads[0]}`, ...section(planText, heads)]),
    `## ${LOG_HEADS[0]}`,
    ...section(planText, LOG_HEADS).filter(line => /^- |^\s+- 이유:/.test(line)),
  ].join('\n')

// A step line may name the pipeline steps it builds after a dash: "화면 그리기 — `render`",
// or, when it builds none, say what it does in plain words: "녹음 — 고객 말을 녹음한다".
const splitRefs = (text: string): { name: string; refs: string[]; role?: string } => {
  const [, head = text, tail = ''] = text.match(/^(.*?)\s+—\s+(.*)$/) ?? []
  if (!tail) return { name: text.trim(), refs: [] }
  if (!tail.startsWith('`')) return { name: head.trim(), refs: [], role: tail.trim() }

  return { name: head.trim(), refs: [...tail.matchAll(/`([^`]+)`/g)].map(([, ref = '']) => ref.trim()) }
}

const parseStep = (raw: string): StepMark => {
  for (const [pattern, state] of MARKS) {
    if (pattern.test(raw)) return { ...splitRefs(raw.replace(pattern, '')), mark: state }
  }

  return { ...splitRefs(raw), mark: undefined }
}

const cell = (text: string) => text.trim().replace(/^`|`$/g, '')

const howToRun = (testsText: string) =>
  section(testsText, ['How to run', '실행 방법'])
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('```') && !line.startsWith('<!--') && !line.startsWith('#'))

// The plan's pipeline table, read by its header: 단계 (name), 하는 일 (role), 받는 값 → 돌려주는 값, 순수/부수효과.
const parsePipeline = (planText: string): PipelineStep[] => {
  const rows = section(planText, PIPELINE_HEADS)
    .filter(line => line.trim().startsWith('|'))
    .map(line => line.split('|').slice(1, -1).map(cell))
  const header = rows[0] ?? []
  const column = (test: (title: string) => boolean) => header.findIndex(test)
  const at = {
    name: column(title => title === '단계' || /^step$/i.test(title)),
    role: column(title => title.includes('하는 일') || title.includes('역할')),
    io: column(title => title.includes('→')),
    kind: column(title => title.includes('순수')),
  }
  const pick = (cells: string[], index: number) => (index >= 0 ? (cells[index] ?? '') : '')

  return rows
    .filter(cells => /^\d+$/.test(cells[0] ?? ''))
    .map(cells => ({ name: pick(cells, at.name), role: pick(cells, at.role), io: pick(cells, at.io), kind: pick(cells, at.kind) }))
}

// `## 변경 이력` entries, newest first: each "- **…**" headline without its leading "- " and bold marks.
export const historyOf = (planText: string): string[] =>
  section(planText, ['변경 이력'])
    .filter(line => line.startsWith('- **'))
    .map(line => line.slice(2).replace(/\*\*/g, ''))
    .reverse()

// When and why a plan was set aside, from the newest "- **<day> 보류** — …" entry of its `## 변경 이력`: the day as
// 'MM-DD' and the text of its "  - 이유: …" line. '' for what the entry does not hold, and for a plan with no such
// entry. The entry carries a day only, so no clock time can be shown.
export const pauseNoteOf = (planText: string): { day: string; why: string } => {
  const lines = section(planText, ['변경 이력'])
  const head = (line: string) => line.match(/^- \*\*(\S+) 보류\*\*/)
  const at = lines.reduce((last, line, i) => (head(line) ? i : last), -1)
  if (at < 0) return { day: '', why: '' }
  const stamp = head(lines[at] ?? '')?.[1] ?? ''
  const rest = lines.slice(at + 1)
  const end = rest.findIndex(line => line.startsWith('- '))
  const why = (end < 0 ? rest : rest.slice(0, end)).map(line => line.match(/^\s+- 이유:\s*(.+)$/)?.[1]).find(Boolean) ?? ''

  return { day: stamp.match(/(\d{2})-(\d{2})$/)?.[0] ?? stamp, why: why.trim() }
}

// Step marks from the plan's own progress lines ("- **<day> 진행** — <n>단계 시작|끝|막힘|확인 기다림: …"), oldest first so the
// latest line for a step wins. A step the plan already marks keeps that mark; the mod's own step signals still apply
// on top (mergeMarks). This is what keeps the pane right when a step report was missed, and without the step tool.
const PROGRESS_STATE: Record<string, 'doing' | 'done' | 'blocked' | 'review'> = { 시작: 'doing', 끝: 'done', 막힘: 'blocked', '확인 기다림': 'review' }
export const progressMarks = (planText: string): Map<number, 'doing' | 'done' | 'blocked' | 'review'> => {
  const marks = new Map<number, 'doing' | 'done' | 'blocked' | 'review'>()
  for (const line of section(planText, ['변경 이력'])) {
    const hit = line.match(/^- \*\*\S+ 진행\*\* — (\d+)단계 (시작|끝|막힘|확인 기다림):/)
    if (hit) marks.set(Number(hit[1]), PROGRESS_STATE[hit[2] ?? '끝'] ?? 'done')
  }

  return marks
}

const withProgress = (steps: StepMark[], planText: string): StepMark[] => {
  const marks = progressMarks(planText)

  return steps.map((step, i) => (step.mark || !marks.has(i + 1) ? step : { ...step, mark: marks.get(i + 1), isReported: true }))
}

// The steps a person has not looked at yet: the `look:` line of a plan whose status is done. Core writes it when only
// the person's look is left, and takes it away once the person has answered. Any other plan has none.
const withLook = (plan: Plan, planText: string): Plan => {
  if (plan.status !== 'done') return plan
  const named = [...(frontmatter(planText, 'look') ?? '').matchAll(/\d+/g)].map(([n]) => Number(n))
  const look = plan.steps.flatMap((_, i) => (named.includes(i + 1) ? [i + 1] : []))

  return look.length > 0 ? { ...plan, look } : plan
}

export const parsePlan = (file: PlanFile): Plan => withLook(withRedo({
  slug: file.slug,
  title: frontmatter(file.planText, 'title') ?? file.slug,
  status: file.isArchived ? 'archived' : (frontmatter(file.planText, 'status') ?? 'planned'),
  steps: withProgress(
    section(file.planText, STEP_HEADS)
      .map(line => line.match(/^\s*\d+[a-z]?\.\s+(.+)$/)?.[1])
      .filter((step): step is string => Boolean(step))
      .map(parseStep),
    file.planText,
  ),
  scenarios: [...file.testsText.matchAll(/^###\s+(T\d+)\.\s*(.+)$/gm)].map(([, id = '', name = '']) => ({ id, name: name.trim() })),
  howToRun: howToRun(file.testsText),
  pipeline: parsePipeline(file.planText),
  isArchived: file.isArchived === true,
  archivedAt: file.archivedAt ?? '',
  createdAt: file.createdAt ?? createdAtOf(file.planText, file.slug, NO_TIMES),
  pausedBy: frontmatter(file.planText, 'paused_by') ?? '',
  resumeAt: frontmatter(file.planText, 'resume_at') ?? '',
  returnTo: frontmatter(file.planText, 'return_to') ?? '',
  cameFrom: frontmatter(file.planText, 'came_from') ?? '',
  pausedOn: pauseNoteOf(file.planText).day,
  pausedWhy: pauseNoteOf(file.planText).why,
  splitWith: frontmatter(file.planText, 'split_with') ?? '',
  splitOn: frontmatter(file.planText, 'split_on') ?? '',
  splitAt: frontmatter(file.planText, 'split_at') ?? '',
  splitDir: frontmatter(file.planText, 'split_dir') ?? '',
  joinedWith: frontmatter(file.planText, 'joined_with') ?? '',
  joinedOn: frontmatter(file.planText, 'joined_on') ?? '',
  joinedAt: frontmatter(file.planText, 'joined_at') ?? '',
  joinedChanged: frontmatter(file.planText, 'joined_changed') ?? '',
  joinedRedo: frontmatter(file.planText, 'joined_redo') ?? '',
  history: historyOf(file.planText),
}), file.planText)

// The plans parsed last, one per folder: parsing is most of what a refresh and a drawing cost, and a plan's text
// seldom changes between two of them. A file that reads the same, to the letter, gives the very plan it gave before.
const parsedPlans = new Map<string, { file: PlanFile; plan: Plan }>()
const PARSED_KEEP = 400
const isSameFile = (a: PlanFile, b: PlanFile) =>
  a === b ||
  (a.planText === b.planText && a.testsText === b.testsText && (a.isArchived === true) === (b.isArchived === true) && (a.archivedAt ?? '') === (b.archivedAt ?? '') && a.createdAt === b.createdAt)

export const parsePlanOnce = (file: PlanFile): Plan => {
  const kept = parsedPlans.get(file.slug)
  if (kept && isSameFile(kept.file, file)) return kept.plan
  const plan = parsePlan(file)
  if (parsedPlans.size >= PARSED_KEEP) parsedPlans.clear()
  parsedPlans.set(file.slug, { file, plan })

  return plan
}

// What tells that a plan folder's files stand as they stood when read last: the time and size of the files the pane
// reads, as its listing gives them. null — read them: no time is given, the folder has no plan, or a file was written
// less than two seconds ago (a disk that keeps whole seconds could hold a second write under the same time).
const PLAN_FILES = ['PLAN.md', 'TESTS.md', 'ARCHIVED_AT.md']
const STAMP_SETTLE_MS = 2000

export const planStamp = (entries: readonly { name: string; size?: number; mtimeMs?: number }[], now: number): string | null => {
  const files = PLAN_FILES.map(name => entries.find(entry => entry.name === name))
  if (!files[0]) return null
  if (files.some(file => file && (!file.mtimeMs || file.size === undefined || now - file.mtimeMs < STAMP_SETTLE_MS))) return null

  return files.map(file => (file ? `${file.mtimeMs}:${file.size}` : '-')).join('|')
}

// Whether two values say the same: plain data, compared part by part; a part that is absent and one that is
// undefined are the same. What the pane's state holds already is not written again (each write draws the pane anew).
export const sameValue = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((one, i) => sameValue(one, b[i]))
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>]

  return Object.keys(left).every(key => sameValue(left[key], right[key])) && Object.keys(right).every(key => key in left || right[key] === undefined)
}

// Whether the timer starts a refresh now: not while the one before it runs — unless that one has run so long that it
// is taken as stuck. startedAt: when the running one started, null when none runs.
export const PASS_STUCK_MS = 30_000
export const isPassDue = (startedAt: number | null, now: number): boolean => startedAt === null || now - startedAt >= PASS_STUCK_MS

// ── whether the pane was drawn ──────────────────────────────────────────────

// The pane's drawings so far: asked for, finished, failed, and what the last failure was.
export type DrawFailure = { kind: 'throw' | 'timeout'; message?: string }
export type PaneDraws = { asked: number; done: number; failed: number; failure: DrawFailure | null }

// What came of asking for the pane: from the counts before and after. 'waiting' — neither drawn nor failed yet.
export type DrawOutcome = 'unplaced' | 'drawn' | 'failed' | 'waiting' | 'unasked'
export const drawOutcome = (input: { isPlaced: boolean; before: PaneDraws; after: PaneDraws }): DrawOutcome => {
  const { isPlaced, before, after } = input
  if (!isPlaced) return 'unplaced'
  if (after.failed > before.failed) return 'failed'
  if (after.done > before.done) return 'drawn'

  return after.asked > before.asked ? 'waiting' : 'unasked'
}

// A failure in one short line, with no folder of this computer in it.
const FAILURE_ROOM = 120
export const failureLine = (failure: DrawFailure | null): string => {
  if (failure?.kind === 'timeout') return '그리는 데 너무 오래 걸림'
  const text = (failure?.message ?? '').split('\n')[0]?.replace(/(?:file:\/\/)?(?:~|[A-Za-z]:)?(?:[/\\]+[^\s/\\:'"`]+){2,}/g, '…').trim() ?? ''

  return text ? `오류: ${text.length > FAILURE_ROOM ? `${text.slice(0, FAILURE_ROOM - 1)}…` : text}` : '이유를 알 수 없음'
}

// What the command answers after it asked for the pane: 'is open' only when the pane was drawn. Else what went wrong
// and what to do. Each line is one the pane's word table carries.
export const openAnswer = (outcome: DrawOutcome, facts: { failure: DrawFailure | null; reason?: string | undefined }): { head: string; lines: string[] } => {
  switch (outcome) {
    case 'drawn':
      return { head: 'SCV dashboard is open.', lines: [] }
    case 'unplaced':
      return { head: `SCV dashboard is not drawn here${facts.reason ? ` (${facts.reason})` : ''}.`, lines: [] }
    case 'failed':
      return { head: 'SCV dashboard could not be drawn.', lines: [failureLine(facts.failure), "창의 '다시 그리기'를 눌러 보세요"] }
    case 'waiting':
      return { head: 'SCV dashboard is still being drawn.', lines: ['3초 안에 다 그리지 못함', '잠시 뒤에도 창이 비어 있으면 /scv-dashboard 를 다시 치세요'] }
    case 'unasked':
      return { head: 'SCV dashboard has a place but is not drawn yet.', lines: ['앱이 아직 그림을 받아 가지 않음', '창이 비어 있으면 창을 닫고 /scv-dashboard 를 다시 치세요'] }
  }
}

// When each plan was approved, from the project's decision list (scv/INDEX.tsv: kind · key · file · offset · length ·
// time · title, tab-separated): the time of the first `[adopted] <plan title>` row of each title.
export const createdTimes = (indexText: string | null | undefined): Map<string, string> => {
  const times = new Map<string, string>()
  for (const line of (indexText ?? '').split('\n')) {
    const fields = line.split('\t')
    const title = fields[6]?.match(/^\[adopted\] (.+)$/)?.[1]?.trim()
    const at = fields[5]?.trim() ?? ''
    if (fields[0] !== 'decision' || !title || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(at)) continue
    const kept = times.get(title)
    if (kept === undefined || at < kept) times.set(title, at)
  }

  return times
}
const NO_TIMES: ReadonlyMap<string, string> = new Map()
const slugDay = (slug: string) => {
  const found = slug.match(/^(\d{4})(\d{2})(\d{2})-/)

  return found ? `${found[1]}-${found[2]}-${found[3]}` : ''
}

// When a plan was made, as 'YYYY-MM-DD HH:MM': the day its file says (created_at), else the day in its folder's
// name; the time of day is its approval's when that fell on the same day, else 00:00. '' when no day can be read.
export const createdAtOf = (planText: string, slug: string, times: ReadonlyMap<string, string>): string => {
  const day = frontmatter(planText, 'created_at')?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? slugDay(slug)
  const title = frontmatter(planText, 'title') ?? ''
  // A title changed a little after its approval (a word added at its end): the head before " — " and the same day name it.
  const head = (text: string) => text.split(' — ')[0]?.trim() ?? ''
  const approved = times.get(title) ?? [...times].find(([named, at]) => head(named) !== '' && head(named) === head(title) && at.startsWith(day))?.[1]
  if (!day) return ''

  return approved?.startsWith(day) ? approved : `${day} 00:00`
}

// A plan whose file still says planned but whose steps have moved (a mark in its text, or a step signal) is being
// made: the pane treats it as in progress. The file is not touched.
export const withWorkStatus = (plans: readonly Plan[], signals: readonly StepSignal[]): Plan[] =>
  plans.map(plan =>
    plan.status === 'planned' && !plan.isArchived && (plan.steps.some(step => step.mark !== undefined && step.mark !== 'waiting') || signals.some(signal => signal.plan === plan.slug)) ? { ...plan, status: 'in_progress' } : plan,
  )

// The plan the pane shows: the one the person picked; else the plan the working session has in view (a mirror);
// else the plan being worked on. null: the first of the list.
export const viewSlugOf = (input: { chosen: string | null; hostInView: string | null; current: string | null }): string | null => input.chosen ?? input.hostInView ?? input.current

// Whether the work moved to another plan: the plan being worked on after a signal is not the one before it. A pick
// is let go then, so the pane follows the work; while the work stays on one plan (or there is none) a pick holds.
export const hasMovedPlan = (was: string | null, now: string | null): boolean => now !== null && now !== was

// A joined plan's redo step: the one its record names, else the first step past the split whose name says so.
const withRedo = (plan: Plan): Plan => {
  if (plan.joinedRedo || !plan.joinedWith) return plan
  const under = Number(plan.joinedAt) || 0
  const at = plan.steps.findIndex((step, i) => i >= under && step.name.startsWith(JOIN_REDO))

  return at < 0 ? plan : { ...plan, joinedRedo: String(at + 1) }
}

// A plan's title from its folder name; the folder name itself when that plan is not in the list.
export const titleOf = (plans: readonly Plan[], slug: string) => plans.find(plan => plan.slug === slug)?.title ?? slug

// The line under the status for a plan made for another plan's detour: where the work goes when it ends.
export const returnLine = (plan: Plan, plans: readonly Plan[]) =>
  plan.returnTo ? `끝나면 돌아갈 계획: ${titleOf(plans, plan.returnTo)}` : ''

// The line under the status for a plan that came out of another plan which did not stop: where it came from.
export const originLine = (plan: Plan, plans: readonly Plan[]) => (plan.cameFrom ? `나온 곳: ${titleOf(plans, plan.cameFrom)}` : '')

// The plan a plan hangs under: the plan it came out of (which goes on), else the plan it goes back to (which waits).
const parentOf = (plan: Plan) => plan.cameFrom || plan.returnTo || ''

// The open plans that came out of a plan while it went on, in the list's order.
export const offshootsOf = (plans: readonly Plan[], slug: string): Plan[] => plans.filter(plan => !plan.isArchived && plan.cameFrom === slug)

// A plan's family as rows, the oldest plan first: the plans it came out of, itself, and the plans that came out of
// it, each one step deeper than the plan it hangs under. link — how a row hangs under the row above it: offshoot
// (the plan above goes on), detour (the plan above waits), root (nothing above). Empty when the plan stands alone.
export type LineageRow = { slug: string; title: string; depth: number; status: string; link: 'root' | 'offshoot' | 'detour'; isHere: boolean }

const LINEAGE_DEPTH_MAX = 8

export const planLineage = (plans: readonly Plan[], slug: string): LineageRow[] => {
  const find = (name: string) => plans.find(plan => plan.slug === name)
  const here = find(slug)
  if (!here) return []
  const up = (plan: Plan, seen: readonly string[]): Plan => {
    const above = find(parentOf(plan))

    return above && !seen.includes(above.slug) && seen.length < LINEAGE_DEPTH_MAX ? up(above, [...seen, above.slug]) : plan
  }
  const down = (plan: Plan, depth: number, seen: readonly string[]): LineageRow[] => [
    { slug: plan.slug, title: plan.title, depth, status: plan.look ? 'look' : plan.status, link: depth === 0 ? 'root' : plan.cameFrom ? 'offshoot' : 'detour', isHere: plan.slug === slug },
    ...(depth < LINEAGE_DEPTH_MAX ? plans.filter(one => parentOf(one) === plan.slug && !seen.includes(one.slug)).flatMap(one => down(one, depth + 1, [...seen, one.slug])) : []),
  ]
  const top = up(here, [here.slug])
  const rows = down(top, 0, [top.slug])

  return rows.length > 1 ? rows : []
}

// A family row as the pane writes it: what the plan is doing, then its name — a long name is cut at its end, and the
// state is what the row is read for; a plan that came out of a plan which goes on says so.
export const LINEAGE_STATUS: Record<string, string> = { paused: '멈춰 둠', in_progress: '하는 중', testing: '하는 중', planned: '시작 전', archived: '끝남', done: '끝남', look: '사람 확인 전' }

export const lineageText = (row: LineageRow) =>
  `${'  '.repeat(Math.max(0, row.depth - 1))}${row.depth > 0 ? '└ ' : ''}${LINEAGE_STATUS[row.status] ?? row.status}${row.link === 'offshoot' ? ' · 갈라져 나옴' : ''} · ${row.title}`

// Plans by status; archived ones the most recently archived first (a plan with no record date last), then by name.
export const parsePlans = (files: readonly PlanFile[]): Plan[] =>
  files
    .map(parsePlanOnce)
    .sort((a, b) => rank(a.status) - rank(b.status) || b.archivedAt.localeCompare(a.archivedAt) || b.slug.localeCompare(a.slug))

// The date an archive record (ARCHIVED_AT.md) gives in its archived_at line; '' when it has none.
export const archivedAtOf = (text: string | null) => text?.match(/^archived_at:\s*(\S+)/m)?.[1] ?? ''

const rank = (status: string) => {
  const at = STATUS_ORDER.indexOf(status)

  return at < 0 ? STATUS_ORDER.length : at
}

export const pickPlan = (plans: readonly Plan[], chosen: string | null): Plan | undefined =>
  plans.find(plan => plan.slug === chosen) ?? plans[0]

// The engine draws a Select of 1 to 64 options, so the plan list keeps the first ones in order (plans in progress, then
// the most recently archived), the plan on screen always among them.
export const PICKER_MAX = 64

export const pickerPlans = (plans: readonly Plan[], shown: string): Plan[] => {
  const first = plans.slice(0, PICKER_MAX)
  const own = plans.find(plan => plan.slug === shown)

  return own && !first.includes(own) ? [...first.slice(0, PICKER_MAX - 1), own] : first
}

export const deriveStages = (plan: Plan, stale: readonly number[] = []): { stages: Stage[]; isEstimated: boolean } => {
  const isMarked = plan.steps.some(step => step.mark)
  const isFinished = plan.status === 'done' || plan.status === 'archived'
  const isStarted = plan.status === 'in_progress' || plan.status === 'testing'

  // (a finished plan's steps are all done, but for those a person has not looked at yet)
  if (isFinished) return { stages: plan.steps.map((step, i) => ({ name: step.name, refs: step.refs, ...(step.role ? { role: step.role } : {}), state: plan.look?.includes(i + 1) ? 'review' : 'done' })), isEstimated: !isMarked }

  // A step reported as started or blocked (a step signal, a progress line) is so wherever it stands: steps worked on
  // at the same time are all in progress. With no such report, work stands at one place — the first step not done —
  // and only that step may be doing or blocked: a mark left by hand on a later step says nothing, it is still waiting.
  // After a join that added a step to do changed results again, work stands at that step until it is done.
  const redoAt = (Number(plan.joinedRedo) || 0) - 1
  // (a step that awaits a person's look is past its work: the work stands at the next step)
  const current = redoAt >= 0 && plan.steps[redoAt] && plan.steps[redoAt]?.mark !== 'done' ? redoAt : plan.steps.findIndex(step => step.mark !== 'done' && step.mark !== 'review')
  const isReportedOpen = (step: StepMark) => step.isReported === true && (step.mark === 'doing' || step.mark === 'blocked')
  const hasReportedOpen = plan.steps.some(isReportedOpen)
  const stages: Stage[] = plan.steps.map((step, i) => {
    const state: StageState =
      step.mark === 'done'
        ? 'done'
        : step.mark === 'review' && step.isReported === true
          ? 'review'
        : isReportedOpen(step) && stale.includes(i + 1)
          ? 'unsure'
          : isReportedOpen(step)
            ? (step.mark ?? 'doing')
          : i !== current
            ? 'waiting'
            : step.mark === 'blocked'
              ? 'blocked'
              : step.mark === 'doing' || (isStarted && !hasReportedOpen)
                ? 'doing'
                : 'waiting'

    const stage: Stage = { name: step.name, refs: step.refs, ...(step.role ? { role: step.role } : {}), state }

    return step.note ? { ...stage, note: step.note } : stage
  })

  return { stages, isEstimated: !isMarked }
}

export const countStages = (stages: readonly Stage[]) => ({
  done: stages.filter(stage => stage.state === 'done').length,
  doing: stages.filter(stage => stage.state === 'doing' || stage.state === 'yourTurn').length,
  blocked: stages.filter(stage => stage.state === 'blocked').length,
  waiting: stages.filter(stage => stage.state === 'waiting').length,
  unsure: stages.filter(stage => stage.state === 'unsure').length,
  review: stages.filter(stage => stage.state === 'review').length,
  total: stages.length,
})

const TEST_WORDS = /\b(test|tests|pytest|vitest|jest|playwright|mocha|run-plan-tests)\b/

export const isTestCommand = (command: string, howTo: readonly string[]) =>
  howTo.some(line => line.length > 3 && command.includes(line.replace(/^cd\s+\S+\s*&&\s*/, ''))) ||
  TEST_WORDS.test(command)

export const parseTestOutput = (command: string, output: string, isOk: boolean, at: number): TestRun => {
  const byId: Record<string, 'pass' | 'fail'> = {}
  const failLines: string[] = []
  for (const line of output.split('\n')) {
    const isFail = /\b(fail|failed|error)\b|✗|✘|×|실패/i.test(line)
    const isPass = /\b(pass|passed|ok)\b|✓|✔|통과/i.test(line)
    if (isFail && failLines.length < 5 && line.trim()) failLines.push(line.trim().slice(0, 160))
    for (const [, id = ''] of line.matchAll(/\b(T\d+)\b/g)) {
      if (isFail) byId[id] = 'fail'
      else if (isPass && byId[id] !== 'fail') byId[id] = 'pass'
    }
  }

  return { command, isOk, at, byId, failLines }
}

export const runFor = (plan: Plan, runs: readonly TestRun[]): TestRun | undefined => {
  const own = [...runs].reverse().find(run => isTestCommand(run.command, plan.howToRun) && plan.howToRun.some(line => run.command.includes(line.replace(/^cd\s+\S+\s*&&\s*/, ''))))

  return own ?? runs[runs.length - 1]
}

export const mergeTests = (plan: Plan, run: TestRun | undefined): TestRow[] =>
  plan.scenarios.map(scenario => ({ ...scenario, result: run?.byId[scenario.id] ?? 'none' }))

export const findBlocks = (
  stages: readonly Stage[],
  run: TestRun | undefined,
  waiting: string | null,
  permit: Permit | null = null,
  stopped: Stopped | null = null,
): Block[] => [
  ...(stopped
    ? [{ kind: 'stopped' as const, title: `멈춤 — ${stopped.why === 'error' ? '오류' : '거절'}`, detail: '대화창에서 다시 시키면 이어집니다' }]
    : []),
  ...(permit
    ? [{ kind: 'permit' as const, title: `허락 기다림 — ${permit.tool}${permit.target ? `: ${permit.target}` : ''}`, detail: '대화창에서 허락하거나 거절하면 사라집니다' }]
    : []),
  ...(waiting ? [{ kind: 'waiting' as const, title: '답을 기다리는 중', detail: waiting }] : []),
  ...(run && !run.isOk
    ? [{
        kind: 'test' as const,
        title: '시험 실패',
        detail: [Object.entries(run.byId).filter(([, result]) => result === 'fail').map(([id]) => id).join(', '), ...run.failLines]
          .filter(Boolean)
          .join('\n') || run.command,
      }]
    : []),
  ...stages
    .filter(stage => stage.state === 'blocked')
    .map(stage => ({ kind: 'stage' as const, title: '막힌 단계', detail: stage.note ? `${stage.name} — ${stage.note}` : stage.name })),
]

// A live block (an unanswered question, a failed test run) stops the step in progress.
export const applyBlocks = (stages: readonly Stage[], blocks: readonly Block[]): Stage[] =>
  blocks.some(block => block.kind !== 'stage')
    ? stages.map(stage => (stage.state === 'doing' ? { ...stage, state: 'blocked' } : stage))
    : [...stages]

// ── whose move: Claude's, the person's, or background work's ──

// A tool call that leaves work running after the turn and wakes the session when it is done:
// a command sent to the background, a watch, or a wake-up the session set for itself.
export const isBackgroundStart = (tool: string, input: Record<string, unknown>) =>
  (tool === 'Bash' && input.run_in_background === true) || tool === 'Monitor' || (tool === 'ScheduleWakeup' && input.stop !== true)

// The person's turn: this session saw its main turn end, nothing live holds the work (an error, a permission
// prompt and an open question show red on their own), and nothing the turn started still runs.
// Work that will wake the session by itself is not the person's turn.
// jobs: how many jobs the session left running and has not heard the end of; they outlast a turn the person starts.
export const turnStateOf = (input: { isWorking: boolean; hasEnded: boolean; blocks: readonly Block[]; agents: number; background: boolean; jobs?: number }): TurnState => {
  if (input.isWorking || !input.hasEnded) return 'working'
  if (input.blocks.some(block => block.kind === 'stopped' || block.kind === 'permit' || block.kind === 'waiting')) return 'working'
  if (input.agents > 0 || input.background || (input.jobs ?? 0) > 0) return 'background'

  return 'yourTurn'
}

// On the person's turn the step in progress says so; a blocked step and every other step stay as they are.
// background: the steps (by number) that run behind the conversation — such a step is still at work when the turn
// ends, so it stays in progress and is not handed to the person.
export const applyTurn = (stages: readonly Stage[], turn: TurnState, background: readonly number[] = []): Stage[] =>
  turn === 'yourTurn' ? stages.map((stage, i) => (stage.state === 'doing' && !background.includes(i + 1) ? { ...stage, state: 'yourTurn' } : stage)) : [...stages]

// What a step builds, said as the plan's pipeline: the rows it names, else the rows its words mention.
export const stageRole = (stage: Stage, pipeline: readonly PipelineStep[]): PipelineStep[] => {
  const named = pipeline.filter(step => stage.refs.includes(step.name))

  return named.length > 0 ? named : pipeline.filter(step => step.name.length > 1 && stage.name.includes(step.name))
}

// What a pipeline step does, in plain words: the plan's 하는 일, else what it takes and gives back.
export const describeRole = (step: PipelineStep) => {
  if (step.role) return step.role
  const [input = '', output = ''] = step.io.split('→').map(part => part.trim())

  return output ? `받음: ${input} · 내놓음: ${output}` : step.io || step.name
}

// ── step functions: what a step builds and did, said with the project's pure-function dictionary ──
// The rules are SCV core's (contracts/purity.md, scripts/lib/pure-catalog.sh), so the pane and the dictionary agree.

const patternText = (name: string) => name.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')

// The types a dictionary example calls a function on: "Point::new(1, 2)" and "List.of(1)" give Point and List. A lower-case
// lead (a module: "text::tidy(…)") is no owner — such a function is also called bare after an import.
export const ownersInExample = (example: string, name: string): string[] => [
  ...new Set([...example.matchAll(new RegExp(`(^|[^A-Za-z0-9_])([A-Z][A-Za-z0-9_]*)\\s*(?:::|\\.)\\s*${patternText(name)}(?![A-Za-z0-9_])`, 'g'))].map(found => found[2] ?? '')),
]

// The dictionary files (scv/core/catalog/pure/<kind>.md) as one table: each "### name" with its "- 역할:" line, and the
// kind from the file's title "# <kind> — …". The contents file (INDEX.md) has no entries and adds nothing. A name whose
// example calls it on a type keeps that type as its owner; entries of one name gather their owners.
export const parseCatalog = (texts: readonly string[]): Catalog => {
  const catalog: Catalog = {}
  for (const text of texts) {
    const kind = text.match(/^#\s+(.+?)\s+—/m)?.[1]?.trim() ?? ''
    let name = ''
    for (const line of text.split('\n')) {
      const head = line.match(/^###\s+(\S+)/)?.[1]
      if (head) {
        name = head
        const owners = catalog[name]?.owners
        catalog[name] = { role: '', kind, ...(owners ? { owners } : {}) }
        continue
      }
      const role = line.match(/^-\s*역할:\s*(.+)$/)?.[1]?.trim()
      const entry = catalog[name]
      if (role && entry) catalog[name] = { ...entry, role }
      const example = line.match(/^-\s*예:\s*(.+)$/)?.[1]
      const shown = catalog[name]
      const owners = example && shown ? [...new Set([...(shown.owners ?? []), ...ownersInExample(example, name)])] : []
      if (owners.length > 0 && shown) catalog[name] = { ...shown, owners }
    }
  }

  return catalog
}

// A comment line's text without its lead (# // /// /* * */ -- ; % '), as the dictionary reads any language; else null.
const commentBody = (line: string) => {
  const lead = line.match(/^\s*(\/\/\/?|\/\*+|\*\/|\*|#+|--|;+|%+|')/)

  return lead ? line.slice(lead[0].length).trim() : null
}

const commentField = (body: string, key: string) => (body.startsWith(`${key}:`) ? body.slice(key.length + 1).trim() : '')

// The functions a piece of writing defines under an @pure / @deterministic marker, with the role and kind its comment
// gives. The name is the marker's own ("@pure add"), or for shell the "name() {" line under the comment.
export const extractMarked = (text: string): MadeFunction[] => {
  const made: MadeFunction[] = []
  let tier: MadeFunction['tier'] | '' = ''
  let name = ''
  let role = ''
  let kind = ''
  const reset = () => {
    tier = ''
    name = ''
    role = ''
    kind = ''
  }
  const emit = (found: string) => {
    if (tier) made.push({ name: found, tier, role, kind })
  }
  for (const line of text.split('\n')) {
    const body = commentBody(line)
    if (body !== null) {
      const marker = body.match(/^@(pure|deterministic)(?:\s+([A-Za-z_][A-Za-z0-9_.:$-]*))?$/)
      if (marker) {
        if (tier && name) emit(name)
        reset()
        tier = marker[1] === 'pure' ? 'pure' : 'deterministic'
        name = marker[2] ?? ''
        continue
      }
      role = commentField(body, '역할') || role
      kind = commentField(body, '종류') || kind
      continue
    }
    if (!line.trim()) {
      if (!tier) reset()
      continue
    }
    if (tier && name) {
      emit(name)
      reset()
      continue
    }
    const shell = tier ? line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\(\)\s*\{/)?.[1] : undefined
    if (shell) emit(shell)
    reset()
  }
  if (tier && name) emit(name)

  return made
}

// A project whose dictionary is the source (core 0.98.0+, no comments in code): the functions a piece of writing defines
// are the dictionary's names it declares — "fn name", "function name", "def name", "const name =", "name() {".
export const definedFromCatalog = (text: string, catalog: Catalog): MadeFunction[] =>
  Object.entries(catalog)
    .filter(([name]) => {
      const n = name.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')
      return new RegExp(`(^|\\n)[^\\n]*\\b(fn|function|def|const|let|var|func)\\s+${n}\\b|(^|\\n)\\s*${n}\\s*\\(\\)\\s*\\{`).test(text)
    })
    .map(([name, entry]) => ({ name, tier: 'pure' as const, role: entry.role, kind: entry.kind }))

const wordPattern = (name: string) => new RegExp(`(^|[^A-Za-z0-9_])${name.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}($|[^A-Za-z0-9_])`)

// Names a language itself writes all the time ("new Map()", "import … from"): as a function's name they count only when called.
const LANGUAGE_WORDS = new Set(
  'new from of in as is type get set use with match move ref default static end then not and or do let var fn def mod self super yield await async delete void try case loop where impl dyn pub'.split(' '),
)

// Whether a file's language calls a function as "name(…)". Only languages known to do so: in any other file (a shell
// script, a file with no ending) a call has no parenthesis, so a name there counts as a whole word.
export const isParenCallPath = (path: string): boolean => /\.(ts|tsx|js|jsx|mjs|cjs|rs|py|go|java|kt|swift|c|h|cc|cpp|hpp|cs|php|dart|scala|lua|zig|vue|svelte)$/i.test(path)

// A call's opening after the name: an optional type list ("name<T>(", "name::<T>("), then the parenthesis.
const CALL_OPEN = '\\s*(?:(?:::)?<[^<>()]*>)?\\s*\\('

// Whether a piece of writing calls a known function. One the dictionary shows on a type ("Point::new") is called only
// with one of its types, so "Vec::new()" is not it. A name the language writes itself is called only as "name(", not as
// another thing's member. In a file whose language calls with a parenthesis, any other name is called only as "name(" —
// a field, a variable or an import of the same name is not a call. Elsewhere a name is called where it stands as a
// whole word: a shell call has no parenthesis.
export const callsKnown = (text: string, name: string, owners: readonly string[], isParenCall = false): boolean => {
  const n = patternText(name)
  if (owners.length > 0) return owners.some(owner => new RegExp(`(^|[^A-Za-z0-9_])${patternText(owner)}\\s*(?:::|\\.)\\s*${n}(?![A-Za-z0-9_])`).test(text))
  if (LANGUAGE_WORDS.has(name)) return new RegExp(`(^|[^A-Za-z0-9_.:])${n}${CALL_OPEN}`).test(text)
  if (isParenCall) return new RegExp(`(^|[^A-Za-z0-9_])${n}${CALL_OPEN}`).test(text)

  return wordPattern(name).test(text)
}

// The known functions a piece of writing calls (callsKnown), other than those it defines.
export const usedNames = (text: string, known: readonly string[], defined: readonly string[], catalog: Catalog = {}, isParenCall = false) =>
  [...new Set(known)].filter(name => name && !defined.includes(name) && callsKnown(text, name, catalog[name]?.owners ?? [], isParenCall))

// A step's functions with one more piece of writing taken in: a function written again keeps its newest comment,
// and one this step made is not also counted as used.
export const recordFunctions = (log: Readonly<Record<string, StepFunctions>>, key: string, found: StepFunctions): Record<string, StepFunctions> => {
  const was = log[key] ?? { made: [], used: [] }
  const made = [...was.made.filter(old => !found.made.some(one => one.name === old.name)), ...found.made]
  const used = [...new Set([...was.used, ...found.used])].filter(name => !made.some(one => one.name === name))

  return { ...log, [key]: { made, used } }
}

export type FunctionLine = { name: string; kind: string; role: string }

// What a step builds, one line per function its line names (else the plan's table rows it matches): the dictionary's
// role first, then the comment of one made in this session but not yet in the dictionary, then the plan's 하는 일.
export const stageFunctions = (stage: Stage, pipeline: readonly PipelineStep[], catalog: Catalog, made: readonly MadeFunction[]): FunctionLine[] => {
  const names = stage.refs.length > 0 ? stage.refs : stageRole(stage, pipeline).map(step => step.name)

  return names.map(name => {
    const entry = catalog[name]
    const own = made.find(one => one.name === name)
    const row = pipeline.find(step => step.name === name)

    return { name, kind: entry?.kind || own?.kind || '', role: entry?.role || own?.role || (row ? describeRole(row) : '') }
  })
}

// A function's one-line description: its role up to the first ' — ' (the rest is detail for the dictionary).
export const firstClause = (role: string) => role.split(' — ')[0]?.trim() ?? ''

// The bullet a function stands on: its name, and its kind when known.
export const functionBullet = (name: string, kind = '') => `• ${name}${kind ? ` (${kind})` : ''}`

export type DoneFunction = { name: string; detail: string }

// What a step did, as two lists under '새로 만듦 N' and '가져다 씀 N': a function the step's 하는 일 already shows
// is named only; another gets its one-line description (the dictionary's role, else the comment it was made with).
export const doneFunctions = (
  found: StepFunctions | undefined,
  shown: readonly string[],
  catalog: Catalog,
  earlier: readonly { step: number; made: readonly MadeFunction[] }[],
): { made: DoneFunction[]; used: DoneFunction[] } => {
  const detail = (name: string, own?: MadeFunction) => {
    if (shown.includes(name)) return ''
    const role = catalog[name]?.role || own?.role || earlier.flatMap(one => one.made).find(fn => fn.name === name)?.role || ''

    return firstClause(role)
  }

  return {
    made: (found?.made ?? []).map(one => ({ name: one.name, detail: detail(one.name, one) })),
    used: (found?.used ?? []).map(name => ({ name, detail: detail(name) })),
  }
}

export type StepFunctionView = { builds: FunctionLine[]; did: StepFunctions | undefined; done: { made: DoneFunction[]; used: DoneFunction[] } }

// One step's functions as the pane shows them in the step's detail: what it builds (하는 일), and what it made and
// used. A finished step keeps them — pressed, its detail shows the same lists. log: what each step wrote, by
// '<plan>#<index>'.
export const stepFunctionView = (
  index: number,
  stages: readonly Stage[],
  slug: string,
  pipeline: readonly PipelineStep[],
  catalog: Catalog,
  log: Readonly<Record<string, StepFunctions>>,
): StepFunctionView => {
  const stage = stages[index]
  const did = log[`${slug}#${index}`]
  // The plan's other steps that made functions, so a call to one is described by the step that made it.
  const earlier = stages.flatMap((_, i) => {
    const found = i === index ? undefined : log[`${slug}#${i}`]

    return found && found.made.length > 0 ? [{ step: i + 1, made: found.made }] : []
  })
  const builds = stage ? stageFunctions(stage, pipeline, catalog, earlier.flatMap(one => one.made).concat(did?.made ?? [])) : []

  return { builds, did, done: doneFunctions(did, builds.map(line => line.name), catalog, earlier) }
}

// The code a tool call writes: Write's content, Edit's new_string, MultiEdit's new_strings. Files under the project's
// scv folder (plans, the dictionary, records) only name functions, they do not call them, so they are left out.
export const writtenCode = (tool: string, input: Record<string, unknown>): string | null => {
  const path = typeof input.file_path === 'string' ? input.file_path : ''
  if (!path || /(^|\/)scv\//.test(path)) return null
  if (tool === 'Write' && typeof input.content === 'string') return input.content
  if (tool === 'Edit' && typeof input.new_string === 'string') return input.new_string
  if (tool === 'MultiEdit' && Array.isArray(input.edits)) {
    return (input.edits as { new_string?: unknown }[]).map(edit => (typeof edit.new_string === 'string' ? edit.new_string : '')).join('\n')
  }

  return null
}


export const logWork = (log: Readonly<Record<string, WorkEntry[]>>, key: string, entry: WorkEntry): Record<string, WorkEntry[]> => {
  const last = log[key]?.[log[key].length - 1]
  if (last?.tool === entry.tool && last.target === entry.target) return { ...log }

  return { ...log, [key]: [...(log[key] ?? []), entry].slice(-8) }
}

const shorten = (text: string, room: number) => (text.length > room ? `${text.slice(0, room - 1)}…` : text)

const baseName = (path: string) => path.split('/').filter(Boolean).pop() ?? path

export const describeTool = (tool: string, input: Record<string, unknown>): string => {
  const text = (key: string) => (typeof input[key] === 'string' ? (input[key] as string) : '')
  if (tool === 'Bash') return text('description') || shorten(text('command'), 60)
  if (text('file_path') || text('notebook_path')) return baseName(text('file_path') || text('notebook_path'))
  if (tool === 'AskUserQuestion') {
    const questions = input.questions as { question?: string }[] | undefined

    return shorten(questions?.[0]?.question ?? '', 80)
  }

  return shorten(text('description') || text('pattern') || text('query') || text('url') || text('skill') || text('path'), 60)
}

// The desktop app's own task list tool: the whole list (items), the next step (advance), or steps by number (done, start).
export const PLAN_TOOL = 'mcp__ccd_turn__update_plan'

const TASK_STATES = ['pending', 'in_progress', 'completed']

// A task that became the one in progress carries the time; one that already was keeps its own.
const stamped = (before: readonly Task[], after: Task[], at?: number): Task[] =>
  after.map(task => {
    if (task.status !== 'in_progress') return task
    const was = before.find(one => one.id === task.id && one.subject === task.subject)
    const since = was?.status === 'in_progress' ? was.at : at

    return since === undefined ? task : { ...task, at: since }
  })

const applyPlanTool = (tasks: readonly Task[], input: Record<string, unknown>): Task[] | null => {
  if (input.items !== undefined) {
    if (!Array.isArray(input.items)) return null
    const items = input.items as { content?: unknown; status?: unknown }[]
    if (!items.every(item => typeof item?.content === 'string' && TASK_STATES.includes(String(item.status)))) return null

    return items.map((item, i) => ({ id: String(i + 1), subject: String(item.content), status: item.status as Task['status'] }))
  }
  if (input.advance === true) {
    const doing = tasks.findIndex(task => task.status === 'in_progress')
    const next = tasks.findIndex((task, i) => i > doing && task.status === 'pending')

    return tasks.map((task, i) => (i === doing ? { ...task, status: 'completed' as const } : i === next ? { ...task, status: 'in_progress' as const } : task))
  }
  const done = Array.isArray(input.done) ? (input.done as unknown[]).filter((n): n is number => typeof n === 'number') : []
  const start = typeof input.start === 'number' ? input.start : null
  if (done.length === 0 && start === null) return null

  return tasks.map((task, i) =>
    done.includes(i + 1) ? { ...task, status: 'completed' as const } : i + 1 === start ? { ...task, status: 'in_progress' as const } : task,
  )
}

// at: the time of the call, kept on the task it puts in progress (the 'now' line says since when).
export const applyTaskEvent = (tasks: readonly Task[], tool: string, input: Record<string, unknown>, at?: number): Task[] => {
  if (tool === PLAN_TOOL) {
    const next = applyPlanTool(tasks, input)

    return next ? stamped(tasks, next, at) : [...tasks]
  }
  if (tool === 'TodoWrite' && Array.isArray(input.todos)) {
    return (input.todos as { content: string; status: Task['status']; activeForm?: string }[]).map((todo, i) => ({
      id: String(i + 1),
      subject: todo.status === 'in_progress' && todo.activeForm ? todo.activeForm : todo.content,
      status: todo.status,
    }))
  }
  if (tool === 'TaskCreate') {
    return [...tasks, { id: String(tasks.length + 1), subject: String(input.activeForm ?? input.subject ?? ''), status: 'pending' }]
  }
  if (tool === 'TaskUpdate') {
    if (input.status === 'deleted') return tasks.filter(task => task.id !== input.taskId)

    return tasks.map(task =>
      task.id === input.taskId
        ? {
            ...task,
            subject: String(input.activeForm ?? input.subject ?? task.subject),
            status: (input.status as Task['status'] | undefined) ?? task.status,
          }
        : task,
    )
  }

  return [...tasks]
}

export type StepTime = { slug: string; done: number; at: number }

export const recordStepTimes = (history: readonly StepTime[], slug: string, done: number, at: number): StepTime[] => {
  const last = [...history].reverse().find(entry => entry.slug === slug)

  return last?.done === done ? [...history] : [...history, { slug, done, at }].slice(-200)
}

export const estimateEta = (history: readonly StepTime[], slug: string, remaining: number) => {
  const own = history.filter(entry => entry.slug === slug)
  const perStep = own
    .slice(1)
    .map((entry, i) => {
      const before = own[i] ?? entry

      return { steps: entry.done - before.done, ms: entry.at - before.at }
    })
    .filter(gap => gap.steps > 0)
  if (remaining <= 0) return { kind: 'done' as const }
  if (perStep.length === 0) return { kind: 'unknown' as const }
  const average = perStep.reduce((sum, gap) => sum + gap.ms / gap.steps, 0) / perStep.length

  return { kind: 'estimate' as const, ms: Math.round(average * remaining), basis: perStep.length }
}

// The folders from `dir` up to the root, nearest first: where to look for the project's scv folder.
export const ancestorsOf = (dir: string): string[] => {
  const parts = dir.split('/').filter(Boolean)

  return [...parts.map((_, i) => `/${parts.slice(0, parts.length - i).join('/')}`), '/']
}

// ── step signals: Claude reports a step of the Suggested path; the mod keeps it in its own store ──

export const STEP_TOOL = 'mcp__scv-dashboard__scv_step'

const SIGNAL_STATES = ['doing', 'done', 'blocked', 'review'] as const

// name · total: the step's name and the plan's step count as the plan has them now (kept on the signal, so it can follow its step).
export type SignalInput = { plan: string; step: number; state: string; note?: string; evidence?: Evidence; source?: StepSource; background?: boolean; by?: string; name?: string; total?: number }

export type SignalCheck = { isOk: true } | { isOk: false; reason: string }

// Plan marks and signals as one: a step either side calls done is done; otherwise the latest signal speaks,
// and the step is marked as reported — which is what lets a step past the first open one show as in progress.
export const mergeMarks = (plan: Plan, signals: readonly StepSignal[]): Plan => {
  const own = signals.filter(signal => signal.plan === plan.slug)
  if (own.length === 0) return plan

  return {
    ...plan,
    steps: plan.steps.map((step, i) => {
      const signal = own.find(one => one.step === i + 1)
      if (!signal || step.mark === 'done') return step

      return signal.note ? { ...step, mark: signal.state, note: signal.note, isReported: true } : { ...step, mark: signal.state, isReported: true }
    }),
  }
}

// A signal must name a plan in progress and a step it has; doing and blocked go to any step not yet done, so steps
// worked on at the same time can each be reported — only a step already done takes neither.
export const checkSignal = (input: SignalInput, plans: readonly Plan[], signals: readonly StepSignal[]): SignalCheck => {
  const open = plans.filter(plan => !plan.isArchived && plan.status !== 'done')
  const plan = open.find(one => one.slug === input.plan)
  if (!plan) return { isOk: false, reason: `그런 진행 중 계획이 없습니다: ${input.plan || '(빈 이름)'} — 진행 중: ${open.map(one => one.slug).join(', ') || '없음'}` }
  if (!Number.isInteger(input.step) || input.step < 1 || input.step > plan.steps.length) {
    return { isOk: false, reason: `단계는 1~${plan.steps.length} 입니다 (받은 값: ${String(input.step)})` }
  }
  if (!(SIGNAL_STATES as readonly string[]).includes(input.state)) return { isOk: false, reason: 'state 는 doing · done · blocked · review 중 하나입니다' }
  if (input.state === 'blocked' && !input.note?.trim()) return { isOk: false, reason: '막힘에는 이유(note)가 필요합니다' }
  if (input.state === 'review' && !input.note?.trim()) return { isOk: false, reason: '확인 기다림에는 무엇을 볼지(note)가 필요합니다' }
  if (input.state !== 'done') {
    const steps = mergeMarks(plan, signals).steps
    if (steps.every(step => step.mark === 'done')) return { isOk: false, reason: '모든 단계가 이미 끝났습니다' }
    if (steps[input.step - 1]?.mark === 'done') {
      return { isOk: false, reason: `${input.step}단계는 이미 끝났습니다 — ${input.state === 'blocked' ? '막힘' : input.state === 'review' ? '확인 기다림' : '진행'}은 끝나지 않은 단계에만 보낼 수 있습니다` }
    }
  }

  return { isOk: true }
}

// The steps this session said it started and has not yet said are done or blocked, oldest first: the session's work
// goes to the last one. A step started again moves to the end; a plan file's own "in progress" mark is not enough —
// it can be left from another day.
export const nextStarted = (started: readonly { plan: string; step: number }[], signal: { plan: string; step: number; state: string }) => {
  const others = started.filter(one => one.plan !== signal.plan || one.step !== signal.step)

  return signal.state === 'doing' ? [...others, { plan: signal.plan, step: signal.step }] : others
}

const SIGNAL_WORD: Record<string, string> = { doing: '시작', done: '끝', blocked: '막힘', review: '확인 기다림' }

// What a step in progress is called: work that runs behind the conversation says so.
export const doingWord = (isBackground: boolean) => (isBackground ? '진행 중(백그라운드)' : '진행 중')

// A step in progress runs behind the conversation when its start said so (background), or named a log or a page
// to watch it by.
export const isBackgroundSignal = (signal: StepSignal | undefined): boolean =>
  signal?.state === 'doing' && (signal.background === true || Boolean(signal.source?.log) || Boolean(signal.source?.url))

// The steps of a plan now running behind the conversation, by number: each step is judged by its own newest signal.
export const backgroundSteps = (signals: readonly StepSignal[], plan: string): number[] =>
  [...new Set(signals.filter(signal => signal.plan === plan).map(signal => signal.step))]
    .filter(step => isBackgroundSignal(lastSignalOf(signals, plan, step)))
    .sort((a, b) => a - b)

// What a taken signal answers: the step and its new state, how many steps are done, and every step now in
// progress — so a sender that named the wrong step sees it at once. stages: the plan's stages after the signal.
// background: the steps running behind the conversation, named apart from those worked on in it.
// quiet: this session's open steps with no word for long (see quietOpenSteps), named with how to settle them — the
// answer only says so; the signal was taken. A review signal says to go on to the next step: nobody is asked now.
export const signalAnswer = (signal: { plan: string; step: number; state: string }, stages: readonly Stage[] | undefined, background: readonly number[] = [], quiet: readonly QuietStep[] = []) => {
  const said = `기록함: ${signal.plan} ${signal.step}단계 ${SIGNAL_WORD[signal.state] ?? signal.state}`
  const tail = [
    ...(signal.state === 'review' ? ['확인 기다림은 일을 세우지 않음 — 다음 단계로 계속(사람에게 묻지 말 것, 계획의 끝 질문에서 한 번에 확인받음)'] : []),
    ...(quiet.length > 0
      ? [`소식 없는 열린 단계: ${quiet.map(one => `${one.plan === signal.plan ? '' : `${one.plan} `}${one.step}단계가 ${stoppedAgo(one.ageMs)} 시작 뒤 소식 없음`).join(' · ')} — 끝났으면 done · 사람을 기다리면 review · 못 가면 blocked · 같이 하는 중이면 그대로 둠`]
      : []),
  ]
  const rest = tail.length > 0 ? `\n${tail.join('\n')}` : ''
  if (!stages) return `${said}${rest}`
  const doing = stages.flatMap((stage, i) => (stage.state === 'doing' ? [i + 1] : []))
  const groups = [doing.filter(step => !background.includes(step)), doing.filter(step => background.includes(step))]
  const where = groups.map((steps, i) => (steps.length > 0 ? ` · ${doingWord(i === 1)}: ${stepRanges(steps)}단계` : '')).join('')

  return `${said} — 진행 ${stages.filter(stage => stage.state === 'done').length}/${stages.length}${where}${rest}`
}

// An open step of this session with no word for this long is named in the answer to its next signal.
export const QUIET_OPEN_MS = 30 * 60_000

export type QuietStep = { plan: string; step: number; ageMs: number }

// The steps this session started (its newest signal for the step is a start, with its own session's mark) and has not
// reported since for QUIET_OPEN_MS: not another session's, not one that runs behind the conversation. The oldest first.
// Only said back in an answer — it refuses nothing, so steps worked on side by side are never held up.
export const quietOpenSteps = (signals: readonly StepSignal[], session: string | null, now: number): QuietStep[] =>
  session === null
    ? []
    : signals
        .filter(signal => signal.state === 'doing' && signal.by === session && !isBackgroundSignal(signal) && lastSignalOf(signals, signal.plan, signal.step) === signal && now - signal.at >= QUIET_OPEN_MS)
        .map(signal => ({ plan: signal.plan, step: signal.step, ageMs: now - signal.at }))
        .sort((a, b) => b.ageMs - a.ageMs || a.plan.localeCompare(b.plan) || a.step - b.step)

// The newest signal for a step replaces the one before it; a step still open keeps the time it started.
export const applySignal = (signals: readonly StepSignal[], input: SignalInput, at: number): StepSignal[] => {
  const before = signals.find(signal => signal.plan === input.plan && signal.step === input.step)
  const startedAt = before && before.state !== 'done' ? (before.startedAt ?? before.at) : undefined

  return [
    ...signals.filter(signal => signal !== before),
    {
      plan: input.plan,
      step: input.step,
      state: input.state as StepSignal['state'],
      note: input.note?.trim() ?? '',
      at,
      ...(startedAt !== undefined ? { startedAt } : {}),
      ...(input.state === 'done' && input.evidence ? { evidence: input.evidence } : {}),
      ...(input.state === 'doing' && input.source && (input.source.log || input.source.url) ? { source: input.source } : {}),
      ...(input.state === 'doing' && input.background === true ? { background: true } : {}),
      ...(input.by ? { by: input.by } : {}),
      ...(input.name ? { name: input.name } : {}),
      ...(Number.isInteger(input.total) && (input.total ?? 0) > 0 ? { total: input.total } : {}),
    },
  ].slice(-300)
}

// A plan's signals put on the plan's steps by the step's name. A signal that carries a name goes to the step that has
// it now (the nearest to its old number when two have it); when no step has it, a plan whose step count is the same
// was only reworded and the number is kept, and one whose count changed lost the step: the signal goes to step 0,
// which is no step's — it stays in the record and shows on nothing. A signal with no name (an older pane's) keeps its
// number. No signal is dropped or changed but in its step number.
export const rematchSignals = (plan: Plan, signals: readonly StepSignal[]): StepSignal[] => {
  const names = plan.steps.map(step => step.name)

  return signals.map(signal => {
    if (signal.plan !== plan.slug || !signal.name) return signal
    const at = names.flatMap((name, i) => (name === signal.name ? [i + 1] : []))
    if (at.length > 0) {
      const step = at.includes(signal.step) ? signal.step : at.reduce((best, one) => (Math.abs(one - signal.step) < Math.abs(best - signal.step) ? one : best))

      return step === signal.step ? signal : { ...signal, step }
    }
    if (signal.total === undefined || signal.total === plan.steps.length) return signal

    return signal.step === 0 ? signal : { ...signal, step: 0 }
  })
}

// rematchSignals for every plan of a list.
export const rematchAll = (plans: readonly Plan[], signals: readonly StepSignal[]): StepSignal[] => plans.reduce<StepSignal[]>((kept, plan) => rematchSignals(plan, kept), [...signals])

// What the file system says of one path a step sent as evidence or as its log: found, inside the project, when it last changed.
export type FileFact = { path: string; isFound: boolean; isInside: boolean; mtimeMs: number; size: number }

export type EvidenceCheck = { isOk: true; evidence: Evidence } | { isOk: false; reason: string }

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg)$/i
const VIDEO_EXT = /\.(mp4|webm|mov)$/i
const DOCUMENT_EXT = /\.(html|pdf)$/i

// The kind a piece of evidence is shown as, by its name: a picture is drawn; a video or a page (html, pdf) is opened.
// null: nothing a person looks at — code, text, settings, a script — so it is not evidence.
export const evidenceKind = (path: string): EvidenceFile['kind'] | null =>
  IMAGE_EXT.test(path) ? 'image' : VIDEO_EXT.test(path) ? 'video' : DOCUMENT_EXT.test(path) ? 'document' : null

// A photo: a picture file that is not an SVG. The step flow's box cannot draw one (the app lets its picture load no
// image) and a press inside the box opens nothing, so each photo proof gets a button of its own under the box.
const PHOTO_EXT = /\.(png|jpe?g|gif|webp)$/i
export type PhotoOpener = { step: number; index: number; path: string; label: string }
// The buttons under the step flow's box that open a finished step's photo proofs, in the steps' order. step: the
// step's number. index: the file's place among that step's proof files. label: the number and the file's name.
export const photoOpeners = (proofs: readonly { step: number; files: readonly { path: string }[] }[]): PhotoOpener[] =>
  proofs.flatMap(one =>
    one.files.flatMap((file, index) => (PHOTO_EXT.test(file.path) ? [{ step: one.step, index, path: file.path, label: `${one.step} ▸ ${file.path.split('/').pop() ?? file.path}` }] : [])),
  )

// A command output is kept to this many characters: enough to see the result, not the whole log.
const OUTPUT_ROOM = 1200

// Whether a step's "done" carries proof a person can look at. A file that is not a picture, a video or a page is
// refused, whatever else comes with it. Then either a file is sent, or the step's plan line names pure functions
// (functions) and that list is its proof; a command's output is kept and shown, but passes nothing by itself.
// A missing file, a file outside the project, or one older than the step's start is refused with what to send.
export const judgeEvidence = (
  paths: readonly string[],
  output: string | undefined,
  facts: readonly FileFact[],
  startedAt?: number,
  functions: readonly string[] = [],
): EvidenceCheck => {
  const text = (output ?? '').trim()
  const unseen = paths.find(path => evidenceKind(path) === null)
  if (unseen !== undefined) {
    return {
      isOk: false,
      reason: `증거는 눈으로 볼 수 있는 것만 받습니다 — 화면 사진 · 영상 · 차트(이미지 · html)를 붙이세요. 소스코드와 글 파일은 증거가 아닙니다: ${unseen} (받는 파일: png · jpg · jpeg · gif · webp · svg · mp4 · webm · mov · html · pdf)`,
    }
  }
  if (paths.length === 0 && functions.length === 0) {
    return {
      isOk: false,
      reason: '이 단계는 보여 줄 화면이 필요합니다 — 화면 사진 · 영상 · 차트를 evidence 로 붙이세요. 계획의 이 단계 줄에 순수 함수 이름이 없어 함수 목록은 증거가 되지 못하고, output 만으로는 끝낼 수 없습니다',
    }
  }
  const files: EvidenceFile[] = []
  for (const path of paths) {
    const fact = facts.find(one => one.path === path)
    if (!fact || !fact.isFound) return { isOk: false, reason: `증거 파일이 없습니다: ${path}` }
    if (!fact.isInside) return { isOk: false, reason: `프로젝트 밖 파일은 증거로 받지 않습니다: ${path}` }
    if (startedAt !== undefined && fact.mtimeMs < startedAt) {
      return { isOk: false, reason: `단계 시작 전에 생긴 파일입니다(옛 파일): ${path} — 이 단계에서 만들거나 바꾼 결과를 보내세요` }
    }
    files.push({ path, size: fact.size, kind: evidenceKind(path) ?? 'image' })
  }

  return { isOk: true, evidence: { files, ...(text ? { output: text.slice(-OUTPUT_ROOM) } : {}) } }
}

export type ProofView = { files: EvidenceFile[]; output: string; note: string; isMissing: boolean }

// What a finished step shows as its proof: the files a person can look at (a record kept by an older version may
// name a source file — that one is left out, so no button opens code), the command output, and one line when no
// file stands — the step's pure functions are its proof (functions: the names its plan line gives), or it has none
// (isMissing).
export const proofView = (evidence: Evidence | undefined, functions: readonly string[]): ProofView => {
  const files = (evidence?.files ?? []).flatMap(file => {
    const kind = evidenceKind(file.path)

    return kind ? [{ ...file, kind }] : []
  })
  const isMissing = files.length === 0 && functions.length === 0
  const note =
    files.length > 0
      ? ''
      : isMissing
        ? '증거 없음 — 이 단계는 끝 보고에 볼 수 있는 증거가 붙지 않았습니다'
        : `화면이 없는 단계 — 순수 함수 ${functions.length}개가 증거입니다: ${functions.join(' · ')}`

  return { files, output: evidence?.output ?? '', note, isMissing }
}

// A running step's live view: the last lines of its log as a person would see them, and how far along it is when a
// line says so ('3/10', '45%').
export const liveOf = (tail: string, lineCount = 5): { lines: string[]; ratio: number | null; line: string } => {
  const lines = tail
    .split('\n')
    .map(raw => raw.replace(/\r+$/, '').split('\r').pop() ?? '')
    // eslint-disable-next-line no-control-regex
    .map(shown => shown.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim())
    .filter(Boolean)
  const progress = progressOf(tail)
  const ratio = progress.done !== undefined && progress.total ? Math.min(1, progress.done / progress.total) : null

  return { lines: lines.slice(-lineCount).map(line => shorten(line, LINE_ROOM)), ratio, line: progress.line }
}

// The newest signal a plan's step sent: where its evidence or its live source is.
export const lastSignalOf = (signals: readonly StepSignal[], plan: string, step: number): StepSignal | undefined =>
  [...signals].reverse().find(signal => signal.plan === plan && signal.step === step)

// A picture small enough to draw inside the pane (an SVG holds at most 131072 characters); a larger one is opened.
export const IMAGE_DRAW_BYTES = 90 * 1024

// The SVG that draws a picture sent as evidence, from its bytes.
export const imageSvg = (base64: string, path: string, width = 320, height = 200) => {
  const ext = (path.match(/\.([a-z]+)$/i)?.[1] ?? 'png').toLowerCase()
  const mime = ext === 'jpg' ? 'jpeg' : ext === 'svg' ? 'svg+xml' : ext

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image href="data:image/${mime};base64,${base64}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"/></svg>`
}

// The box a proof picture is drawn in when a person asks to see it large: wider than a pane, so the surface draws
// it at the pane's whole width.
export const BIG_WIDTH = 1280
export const BIG_HEIGHT = 800

// A proof file the pane can draw itself: a picture small enough.
export const isDrawable = (file: EvidenceFile) => file.kind === 'image' && file.size <= IMAGE_DRAW_BYTES

// The place (among a step's proof files) of the picture shown large now — null when nothing was asked, another plan
// or step is in view, or that place holds nothing the pane can draw.
export const bigIndexOf = (big: BigProof | null, slug: string, step: number | null, files: readonly EvidenceFile[]): number | null => {
  if (!big || step === null || big.plan !== slug || big.step !== step) return null
  const file = files[big.index]

  return file && isDrawable(file) ? big.index : null
}

// The next (1) or the one before (-1) among the pictures the pane can draw, going round; the same place when it is
// the only one.
export const turnPicture = (index: number, files: readonly EvidenceFile[], delta: 1 | -1): number => {
  const places = files.flatMap((file, i) => (isDrawable(file) ? [i] : []))
  const at = places.indexOf(index)
  if (at < 0 || places.length === 0) return index

  return places[(at + delta + places.length) % places.length] as number
}

// Steps reported done within this of each other were reported together; the gap says nothing of the work.
const TOGETHER_MS = 30_000

// How long each finished step took: from its start when one was reported, else from the step finished
// before it — unless the two were reported together.
export const stepDurationsFromSignals = (signals: readonly StepSignal[], slug: string): number[] => {
  const done = signals.filter(signal => signal.plan === slug && signal.state === 'done').sort((a, b) => a.at - b.at)

  return done.flatMap((signal, i) => {
    if (signal.startedAt !== undefined) return signal.at > signal.startedAt ? [signal.at - signal.startedAt] : []
    const before = done[i - 1]

    return before && signal.at - before.at >= TOGETHER_MS ? [signal.at - before.at] : []
  })
}

export const estimateFromDurations = (durations: readonly number[], remaining: number): ReturnType<typeof estimateEta> => {
  if (remaining <= 0) return { kind: 'done' }
  if (durations.length === 0) return { kind: 'unknown' }
  const average = durations.reduce((sum, ms) => sum + ms, 0) / durations.length

  return { kind: 'estimate', ms: Math.round(average * remaining), basis: durations.length }
}

// The few lines added to Claude's instructions, only while a plan is in progress.
export const buildStepPrompt = (plans: readonly Plan[], tool = STEP_TOOL): string | null => {
  const open = plans.filter(plan => !plan.isArchived && plan.status !== 'done')
  if (open.length === 0) return null

  return [
    `SCV step signal (scv-dashboard mod): while you implement one of this project's SCV plans, report each step of its Suggested path with the ${tool} tool`,
    '— state "doing" when you start a step, "done" when you finish it, "blocked" with a one-line reason in note when you cannot go on, "review" with a one-line note of what to look at when the work is done and only a person\'s look is awaited (the pane shows 확인 기다림; go on to the next step at once and do not ask the person mid-work — the awaiting steps are settled together at the plan\'s end question).',
    'A "done" needs proof a person can look at: evidence — project files this step made or changed that show the result (a screenshot, a video, a chart as an image or html: png jpg jpeg gif webp svg, mp4 webm mov, html pdf). Any other file (source code, text, settings, a script) is refused.',
    'A step whose plan line names pure functions (— `fn`, `fn`) may finish with no file: that list is its proof and stays in the pane. A step that names none needs a file. output (the command output excerpt that shows the result) is shown beside the proof but passes nothing by itself.',
    'A "doing" for work that runs behind the conversation sets background: true and names log (the project file it writes) and url (a page showing its progress), so the pane says 진행 중(백그라운드) and shows its real progress.',
    "Steps are numbered as in the plan's Suggested path, starting at 1. It only updates the SCV pane and changes no file.",
    'If the tool is listed as deferred, load it with ToolSearch first.',
    `Open plans (scv/promote): ${open.map(plan => `${plan.slug} (${plan.steps.length} steps)`).join(', ')}.`,
  ].join(' ')
}

// ── what the pane shows against what is really going on ──

// The newest progress line of each step: its mark, the day it was written (month-day) and what it says.
export type ProgressNote = { mark: 'doing' | 'done' | 'blocked' | 'review'; day: string; note: string }

export const progressNotes = (planText: string): Map<number, ProgressNote> => {
  const notes = new Map<number, ProgressNote>()
  for (const line of section(planText, ['변경 이력'])) {
    const hit = line.match(/^- \*\*(\S+) 진행\*\* — (\d+)단계 (시작|끝|막힘|확인 기다림):\s*(.*)$/)
    if (hit) notes.set(Number(hit[2]), { mark: PROGRESS_STATE[hit[3] ?? '끝'] ?? 'done', day: (hit[1] ?? '').replace(/^\d{4}-/, ''), note: (hit[4] ?? '').trim() })
  }

  return notes
}

// How long a step may stay open with no word of it, once a later step has moved on, before the pane asks.
export const QUIET_MS = 60 * 60_000

// The person's month and day at a moment, as a plan's progress line writes a day.
export const localDay = (at: number, offsetMinutes: number): string => {
  const local = new Date(at + offsetMinutes * 60_000)

  return `${String(local.getUTCMonth() + 1).padStart(2, '0')}-${String(local.getUTCDate()).padStart(2, '0')}`
}

// A step reported as started or blocked that then went quiet while a later step moved on. at: when its last signal
// came (null when only a progress line of the plan says so — then day is all that is known).
export type StaleStep = { step: number; mark: 'doing' | 'blocked'; at: number | null; day: string; isLaterDone: boolean }

export type StaleInput = { plan: Plan; signals: readonly StepSignal[]; notes: ReadonlyMap<number, ProgressNote>; now: number; offsetMinutes: number; behind: readonly number[] }

// The steps to confirm. A step is one when it was reported open, no work of its own runs behind the conversation,
// its last signal is older than QUIET_MS and a later step was reported after it. Out-of-order work is not: a later
// step reported before this one started says nothing. With only a progress line, the days are compared.
export const staleStepsOf = ({ plan, signals, notes, now, offsetMinutes, behind }: StaleInput): StaleStep[] => {
  const own = signals.filter(signal => signal.plan === plan.slug)
  const today = localDay(now, offsetMinutes)

  return plan.steps.flatMap((step, i): StaleStep[] => {
    const n = i + 1
    if (step.isReported !== true || (step.mark !== 'doing' && step.mark !== 'blocked') || behind.includes(n)) return []
    const isLaterDone = plan.steps.slice(n).some(one => one.mark === 'done')
    const signal = own.find(one => one.step === n && one.state !== 'done')
    if (signal) {
      const hasMovedOn = own.some(one => one.step > n && one.at > signal.at)

      return now - signal.at >= QUIET_MS && hasMovedOn ? [{ step: n, mark: step.mark, at: signal.at, day: localDay(signal.at, offsetMinutes), isLaterDone }] : []
    }
    const day = notes.get(n)?.day ?? ''
    const hasMovedOn =
      day !== '' && day < today && (own.some(one => one.step > n && localDay(one.at, offsetMinutes) > day) || [...notes].some(([later, note]) => later > n && note.day > day))

    return hasMovedOn ? [{ step: n, mark: step.mark, at: null, day, isLaterDone }] : []
  })
}

// When a signal came, as the person reads it: the time alone for today, 어제 for the day before, else month-day.
export const whenWords = (at: number, now: number, offsetMinutes: number): string => {
  const day = localDay(at, offsetMinutes)
  const time = formatReset(new Date(at).toISOString(), offsetMinutes, false)
  if (day === localDay(now, offsetMinutes)) return time

  return day === localDay(now - 24 * 60 * 60_000, offsetMinutes) ? `어제 ${time}` : `${day} ${time}`
}

// How long ago, said only from an hour on ('' before that).
export const agoWords = (ms: number): string => {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 60) return ''
  const hours = Math.floor(minutes / 60)
  if (hours >= 48) return `${Math.floor(hours / 24)}일 전`

  return minutes % 60 === 0 ? `${hours}시간 전` : `${hours}시간 ${minutes % 60}분 전`
}

// A signal that came this long ago or less is 'just now': its time is not written out.
export const SIGNAL_FRESH_MS = 60_000

export type NowLineInput = { word: string; state: StageState; note: string; at: number | null; day: string; now: number; offsetMinutes: number; stale?: StaleStep | undefined }

// The line under a step awaiting review: what the person is to look at, from the signal's note ('' when it said none).
export const reviewLookLine = (note: string): string => (note.trim() ? `볼 것: ${note.trim()}` : '')

// What stands under a step's name. A step in progress says when its last signal came and what it said; a step to
// confirm says which signal it has been quiet since. Any other step keeps its word.
export const stepNowLine = ({ word, state, note, at, day, now, offsetMinutes, stale }: NowLineInput): string => {
  if (state === 'unsure' && stale) {
    const when = stale.at !== null ? whenWords(stale.at, now, offsetMinutes) : stale.day

    return stale.mark === 'blocked' ? `확인 필요 — ${when} 막힘 신호 뒤 소식 없음${stale.isLaterDone ? ' · 뒤 단계는 끝남' : ''}` : `확인 필요 — ${when} 시작 신호 뒤 끝 신호 없음`
  }
  if (state === 'review') return [word, at !== null && now - at >= SIGNAL_FRESH_MS ? whenWords(at, now, offsetMinutes) : at === null ? day : ''].filter(part => part !== '').join(' · ')
  if (state !== 'doing') return word
  const when = at !== null ? (now - at >= SIGNAL_FRESH_MS ? whenWords(at, now, offsetMinutes) : '') : day

  return [word, when, note].filter(part => part !== '').join(' · ')
}

// A plan whose last steps were added after it was written: how many steps it had, and how many were added at its end.
export type AddedSplit = { original: number; added: number }

const tailRun = (afters: readonly number[], at: number): number => {
  const found = afters.indexOf(at)

  return at >= 1 && found >= 0 ? 1 + tailRun(afters.filter((_, i) => i !== found), at - 1) : 0
}

// From the plan's own record of added steps ("- **<day> 추가** — N단계 뒤에 새 단계"): the steps added one after another
// at the end. A step put in the middle is part of the plan as written, and says nothing here.
export const addedSplitOf = (planText: string, total: number): AddedSplit | null => {
  const afters = section(planText, ['변경 이력']).flatMap(line => {
    const hit = line.match(/^- \*\*\S+ 추가\*\* — (\d+)단계 뒤에 새 단계/)

    return hit ? [Number(hit[1])] : []
  })
  const added = tailRun(afters, total - 1)

  return added > 0 && total - added >= 1 ? { original: total - added, added } : null
}

// The dashed rule drawn over those words, where the plan as written ends.
export const SPLIT_RULE = '┄'.repeat(16)

export const splitWords = (split: AddedSplit, stages: readonly Stage[]): string =>
  `여기까지 원래 계획 (${split.original}단계 중 ${stages.slice(0, split.original).filter(stage => stage.state === 'done').length} 끝) · 아래는 뒤에 붙은 일 ${split.added}개`

// When a plan was made as a moment, from its 'YYYY-MM-DD HH:MM' (local time); null where only the day is known (00:00).
export const createdMsOf = (createdAt: string): number | null => {
  const found = createdAt.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/)
  if (!found || (found[4] === '00' && found[5] === '00')) return null

  return new Date(Number(found[1]), Number(found[2]) - 1, Number(found[3]), Number(found[4]), Number(found[5])).getTime()
}

// A plan made in the last hours counts as the one worked on before its first step signal, never longer.
export const FRESH_WINDOW_MS = 12 * 60 * 60 * 1000

// A plan made after the newest step signal and not reported yet: the work has moved to it before any signal came (a
// new plan is written, then built). Of several, the newest. step 0 says no step was reported. null: none.
export const freshPlanOf = (plans: readonly Plan[], current: CurrentPlan | null, signals: readonly StepSignal[], now: number): CurrentPlan | null => {
  const fresh = plans
    .filter(plan => !plan.isArchived && (plan.status === 'in_progress' || plan.status === 'testing' || plan.status === 'planned') && !signals.some(signal => signal.plan === plan.slug))
    .map(plan => ({ plan, at: createdMsOf(plan.createdAt) }))
    .filter((one): one is { plan: Plan; at: number } => one.at !== null && one.at <= now && now - one.at <= FRESH_WINDOW_MS && (current === null || one.at > current.at))
    .sort((a, b) => b.at - a.at)[0]

  return fresh ? { slug: fresh.plan.slug, title: fresh.plan.title, step: 0, at: fresh.at } : null
}

// The plan being worked on now: the open plan the newest step signal belongs to — a plan whose file still says
// planned counts (a signal is newer than that word); one set aside or finished does not. step: the step it last
// said it started, else the step of that newest signal.
export type CurrentPlan = { slug: string; title: string; step: number; at: number }

const newestOf = (signals: readonly StepSignal[]): StepSignal | null => signals.reduce<StepSignal | null>((best, one) => (best === null || one.at >= best.at ? one : best), null)

// isTrunk: a plan that came out of an open plan (came_from) does not take its place — the plan it came out of stays
// the one being worked on, and the newer plan hangs under it. That plan's own newest signal gives the step and the
// time; when it has none here (another session reports its steps), the step is 0 and the time is the newer plan's.
const trunkOf = (open: readonly Plan[], slug: string, seen: readonly string[] = []): string => {
  const from = open.find(plan => plan.slug === slug)?.cameFrom ?? ''

  return from !== '' && !seen.includes(from) && open.some(plan => plan.slug === from) ? trunkOf(open, from, [...seen, slug]) : slug
}

export const currentPlanOf = (plans: readonly Plan[], signals: readonly StepSignal[], isTrunk = false): CurrentPlan | null => {
  const open = plans.filter(plan => !plan.isArchived && (plan.status === 'in_progress' || plan.status === 'testing' || plan.status === 'planned'))
  const newestOpen = newestOf(signals.filter(signal => open.some(plan => plan.slug === signal.plan)))
  if (!newestOpen) return null
  const slug = isTrunk ? trunkOf(open, newestOpen.plan) : newestOpen.plan
  const newest = newestOf(signals.filter(signal => signal.plan === slug)) ?? newestOpen
  const started = newestOf(signals.filter(signal => signal.plan === slug && signal.state === 'doing'))

  return { slug, title: titleOf(open, slug), step: newest.plan === slug ? (started ?? newest).step : 0, at: newest.at }
}

// The signals this session reported: those whose `by` is one of its ids (a session's id changes when its conversation
// is cleared, so it may have several). When it has reported none, the signals that name no session (an older pane
// wrote them) stand in — a project with one session reads as it did before.
export const ownSignals = (signals: readonly StepSignal[], ids: readonly string[]): StepSignal[] => {
  const mine = signals.filter(signal => signal.by !== undefined && ids.includes(signal.by))

  return mine.length > 0 ? mine : signals.filter(signal => signal.by === undefined)
}

// Whether another session reported a step in this project: only then is the host's session list worth reading.
export const hasOthers = (signals: readonly StepSignal[], ids: readonly string[]) => signals.some(signal => signal.by !== undefined && !ids.includes(signal.by))

export type KnownSession = { id: string; name: string | null }

// The sessions the host knows on this computer, from its session files (a JSON line each): id and the name it shows.
export const knownSessions = (files: string): KnownSession[] =>
  files.split('\n').flatMap(line => {
    try {
      const entry = JSON.parse(line) as { sessionId?: unknown; name?: unknown }

      return typeof entry.sessionId === 'string' && entry.sessionId ? [{ id: entry.sessionId, name: typeof entry.name === 'string' && entry.name ? entry.name : null }] : []
    } catch {
      return []
    }
  })

export const OTHERS_WINDOW_MS = 12 * 60 * 60 * 1000

export type OtherWork = { by: string; name: string | null; slug: string; title: string; step: number; at: number }

// What the other sessions of this project are working on: for each session that is not this one, the open plan its
// newest signal belongs to. Left out: a session whose newest signal is older than the window, and — when the host's
// session list was read (known is not empty) — a session that list does not hold (it has ended). Newest first.
export const othersAtWork = (plans: readonly Plan[], signals: readonly StepSignal[], ids: readonly string[], known: readonly KnownSession[], now: number): OtherWork[] =>
  [...new Set(signals.flatMap(signal => (signal.by !== undefined && !ids.includes(signal.by) ? [signal.by] : [])))]
    .flatMap(by => {
      const session = known.find(one => one.id === by)
      if (known.length > 0 && !session) return []
      const current = currentPlanOf(plans, signals.filter(signal => signal.by === by))
      if (!current || now - current.at > OTHERS_WINDOW_MS) return []

      return [{ by, name: session?.name ?? null, slug: current.slug, title: current.title, step: current.step, at: current.at }]
    })
    .sort((one, two) => two.at - one.at)

const OTHER_ROWS_MAX = 3
const OTHER_TITLE_MAX = 34

export type OtherRow = { key: string; head: string; line: string | null }

// The lines under the band, one value a line: for each other session its name, then its plan, step and when it last
// reported. Three sessions at most; the rest are counted in one closing line.
export const otherRows = (others: readonly OtherWork[], now: number, offsetMinutes: number): OtherRow[] => [
  ...others.slice(0, OTHER_ROWS_MAX).map(other => ({
    key: other.by,
    head: other.name ? `다른 세션 · ${other.name}` : '다른 세션 · 이름 없는 세션',
    line: `계획 ${cutLine(other.title, OTHER_TITLE_MAX)} · ${other.step}단계 · 마지막 신호 ${whenWords(other.at, now, offsetMinutes)}`,
  })),
  ...(others.length > OTHER_ROWS_MAX ? [{ key: 'more', head: `다른 세션 ${others.length - OTHER_ROWS_MAX}개 더`, line: null }] : []),
]

// The band at the top of the pane: the plan being worked on, where it stands and — when another plan is in view —
// that a press goes to it. label: whether it is being worked on now or was the last one (isPlanNow).
export type NowBar = { slug: string; label: string; title: string; line: string; canJump: boolean }

// Whether a plan is being worked on now: its newest signal is no older than the window of the other sessions' work.
// An older one is the last plan that was worked on.
export const isPlanNow = (current: CurrentPlan | null, now: number): boolean => current !== null && now - current.at <= OTHERS_WINDOW_MS

// temp: the temp plan whose works go on (leadTempNow). Newer than the plan's newest signal, it is what goes on now;
// it has no folder, so there is nothing to press.
export const nowBarOf = (current: CurrentPlan | null, shown: string, now: number, offsetMinutes: number, temp: { plan: string; at: number; count: number } | null = null): NowBar | null => {
  if (temp && (!current || temp.at > current.at)) return { slug: temp.plan, label: '지금 하는 계획', title: `임시 계획 · ${leadTempDay(temp.plan) ?? ''}`, line: `에이전트 ${temp.count}명이 일하는 중`, canJump: false }
  if (!current) return null
  const ago = agoWords(now - current.at)
  const label = isPlanNow(current, now) ? '지금 하는 계획' : '마지막으로 하던 계획'

  if (current.step === 0) return { slug: current.slug, label, title: current.title, line: `막 만든 계획 — 아직 단계 신호 없음 · 만든 때 ${whenWords(current.at, now, offsetMinutes)}`, canJump: current.slug !== shown }

  return { slug: current.slug, label, title: current.title, line: `${current.step}단계 · 마지막 신호 ${whenWords(current.at, now, offsetMinutes)}${ago ? ` (${ago})` : ''}`, canJump: current.slug !== shown }
}

const PICK_STATE: Record<string, string> = { in_progress: '진행중', testing: '진행중', planned: '대기', paused: '대기', done: '완료', archived: '완료' }
const isFinished = (plan: Plan) => plan.isArchived || plan.status === 'done' || plan.status === 'archived'

// The state a picker line starts with: the plan being worked on, one being made (testing included), one that waits
// (only planned, or set aside), one finished.
export const pickerState = (plan: Plan, current: string | null): string => (plan.slug === current ? '지금' : plan.isArchived ? '완료' : plan.look ? '확인 전' :(PICK_STATE[plan.status] ?? '대기'))

// What the plan picker offers, in the order the plans were made: the plans not finished first, the finished ones
// under them, each group the newest first (plans made at the same time keep the order of the list). The plan being
// worked on is not lifted to the top: its line says so. Each line starts with the plan's state, then the day it was
// made, then its name.
export const pickerOptions = (plans: readonly Plan[], shown: string, current: string | null): { value: string; label: string }[] =>
  pickerPlans(
    plans
      .map((plan, i) => ({ plan, i }))
      .sort((a, b) => Number(isFinished(a.plan)) - Number(isFinished(b.plan)) || b.plan.createdAt.localeCompare(a.plan.createdAt) || a.i - b.i)
      .map(one => one.plan),
    shown,
  ).map(plan => ({ value: plan.slug, label: `[${pickerState(plan, current)}] ${plan.createdAt ? `${plan.createdAt.slice(5, 10)} · ` : ''}${plan.title}` }))

// The dot on the band of the plan being worked on: it glows while the work goes on, and stands still otherwise.
export const NOW_DOT_PX = 12

export const nowDotSvg = (isMoving: boolean): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${NOW_DOT_PX}" height="${NOW_DOT_PX}" viewBox="0 0 12 12">${
    isMoving ? '<style>@keyframes glow{0%,100%{opacity:1}50%{opacity:.35}}.glow{animation:glow 1.6s ease-in-out infinite}@media (prefers-reduced-motion:reduce){.glow{animation:none}}</style>' : ''
  }<circle class="glow" cx="6" cy="6" r="5" fill="${NODE_COLOR.doing}"/></svg>`

// The one line that asks Claude to settle the steps to confirm; null when there is none.
export const STALE_NOTICE_MAX = 5

export const staleNoticeText = (found: readonly { slug: string; steps: readonly StaleStep[] }[], tool = STEP_TOOL): string | null => {
  const all = found.flatMap(one => one.steps.map(step => `${one.slug} step ${step.step} (last said: ${step.mark === 'blocked' ? 'blocked' : 'doing'})`))
  if (all.length === 0) return null
  const more = all.length > STALE_NOTICE_MAX ? ` and ${all.length - STALE_NOTICE_MAX} more` : ''

  return `SCV steps to confirm (scv-dashboard mod): the pane shows these steps as 확인 필요 — each was reported started or blocked, then later steps moved on with no word of it: ${all.slice(0, STALE_NOTICE_MAX).join(', ')}${more}. For each, send ${tool} once: done (with its proof) if it is finished, doing if it is still going, blocked with the reason if it still cannot go on.`
}

// ── steps awaiting review · work behind the conversation that ended ──

// A plan's steps that await a person's look, from its stages: each with its name, and how many steps of the plan are
// still to work on (neither done nor awaiting) — when none is, the plan has come to its end question.
export type ReviewFound = { slug: string; steps: readonly { step: number; name: string }[]; remaining: number }

export const reviewStepsOf = (plan: Plan, stages: readonly Stage[]): ReviewFound => ({
  slug: plan.slug,
  steps: stages.flatMap((stage, i) => (stage.state === 'review' ? [{ step: i + 1, name: stage.name }] : [])),
  remaining: stages.filter(stage => stage.state !== 'done' && stage.state !== 'review').length,
})

// The one line added to the person's message for steps awaiting review; null when there is none. Mid-work (a plan
// still has steps to work on) it says to go on and not to ask; the awaiting steps are settled only when the
// message itself names one. When every plan is at its end it says to settle them once, at the end question, with one
// answer for all. It never tells Claude to ask the person while work remains.
export const reviewNoticeText = (found: readonly ReviewFound[], tool = STEP_TOOL): string | null => {
  const all = found.flatMap(one => one.steps.map(step => `${one.slug} ${step.step}단계`))
  if (all.length === 0) return null
  const more = all.length > STALE_NOTICE_MAX ? ` 외 ${all.length - STALE_NOTICE_MAX}개` : ''
  const list = `${all.slice(0, STALE_NOTICE_MAX).join(' · ')}${more}`
  const isMidWork = found.some(one => one.steps.length > 0 && one.remaining > 0)

  return isMidWork
    ? `[SCV] 확인 기다림: ${list} — 묻지 말고 계속. 이 메시지가 그 단계를 말할 때만 ${tool} 로 done 또는 doing 을 보낼 것`
    : `[SCV] 확인 기다림: ${list} — 남은 단계가 없음. 끝 질문에서 한 번에 확인받고 ${tool} 로 done (고칠 것을 말한 단계만 doing)`
}

// The one list of what a person has not looked at yet: the finished plans that say so, the newest first, each with its
// steps and what to look at in the first of them (its newest 확인 기다림 line). Worked out when the pane is drawn and
// kept nowhere; of many plans the first LOOK_MAX are named and the rest counted.
export const LOOK_WORDS = '만들기 끝 · 사람 확인 전'
export const LOOK_MAX = 5
const LOOK_TITLE_MAX = 40
const LOOK_NOTE_MAX = 60
export type LookRow = { slug: string; step: number; text: string; look: string }

const lookNoteOf = (plan: Plan, step: number): string =>
  plan.history.map(line => line.match(/^\S+ 진행 — (\d+)단계 확인 기다림:\s*(.*)$/)).find(hit => Number(hit?.[1]) === step)?.[2] ?? ''

export const lookRows = (plans: readonly Plan[]): { total: number; rows: LookRow[]; more: number } => {
  const open = plans.filter(plan => plan.look).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.slug.localeCompare(a.slug))

  return {
    total: open.length,
    rows: open.slice(0, LOOK_MAX).map(plan => {
      const steps = plan.look ?? []
      const first = steps[0] ?? 1

      return { slug: plan.slug, step: first - 1, text: `${cutLine(plan.title, LOOK_TITLE_MAX)} — 확인할 단계 ${stepRanges(steps)}`, look: reviewLookLine(cutLine(lookNoteOf(plan, first), LOOK_NOTE_MAX)) }
    }),
    more: Math.max(0, open.length - LOOK_MAX),
  }
}

// A step of a plan, with nothing else of it.
export type StepRef = { plan: string; step: number }

const sameStep = (a: StepRef, b: StepRef) => a.plan === b.plan && a.step === b.step

// The steps that owned work behind the conversation and no longer do, whose newest signal still says started: the
// job ended and nobody reported the step. was: steps seen owning such work. now: those owning it now.
export const endedBehindSteps = (was: readonly StepRef[], now: readonly StepRef[], signals: readonly StepSignal[]): StepRef[] =>
  was.filter((one, i) => was.findIndex(other => sameStep(other, one)) === i && !now.some(other => sameStep(other, one)) && lastSignalOf(signals, one.plan, one.step)?.state === 'doing')

// What the pane remembers of such steps from one look to the next: those owning work now, and those whose work ended
// and are not reported yet (so the line keeps coming until the step is settled).
export const nextBehindMemory = (was: readonly StepRef[], now: readonly StepRef[], signals: readonly StepSignal[]): StepRef[] => [
  ...now.map(one => ({ plan: one.plan, step: one.step })),
  ...endedBehindSteps(was, now, signals),
]

// The line added to the person's message for steps whose work behind the conversation ended; null when none.
export const behindEndNoticeText = (ended: readonly StepRef[], tool = STEP_TOOL): string | null => {
  if (ended.length === 0) return null
  const all = ended.map(one => `${one.plan} ${one.step}단계`)
  const more = all.length > STALE_NOTICE_MAX ? ` 외 ${all.length - STALE_NOTICE_MAX}개` : ''

  return `[SCV] 뒤 일이 끝남: ${all.slice(0, STALE_NOTICE_MAX).join(' · ')}${more} — 뒤 일이 끝났으면 결과를 읽고 ${tool} 로 done · blocked · review 중 하나로 정리할 것`
}

// A refused signal whose reason may only be that the plans the pane read are old: the plan folder is read again and
// the signal judged once more.
export const needsReread = (reason: string): boolean => reason.startsWith('단계는 1~') || reason.startsWith('그런 진행 중 계획이 없습니다')

// A step number past the plan's last step, after the plan was read again: the step is not in the plan yet.
export const rangeHint = (reason: string): string => (reason.startsWith('단계는 1~') ? `${reason} — 방금 붙인 단계라면 계획에 단계를 먼저 붙인 뒤 보내세요` : reason)

// ── two jobs at once ──

// The clock part of a time written as 'date time' ('2026-11-09 11:09' → '11:09'); the text itself when it has none.
const clockPart = (when: string) => when.trim().split(' ').pop() ?? ''

// A tag's tone: the job that went to a separate folder (the person's own turn wears it too), or the job that stayed
// in the original folder (and the job done alongside, and the plan done first while another waits), or — idle — a
// plan that waits and the place a plan came from.
export type TagTone = 'away' | 'here' | 'idle'

// One of the two jobs that run at once, as a column: where it is worked on, its plan, and its steps from `from` on.
export type Lane = { label: string; tone: TagTone; slug: string; title: string; from: number; stages: Stage[] }
// under: the step of the plan in view the two columns hang under (0: above its first step).
export type Lanes = { under: number; when: string; lanes: Lane[] }

// The two jobs that run at once, for the plan in view: the plan whose work went to a separate folder shows its steps
// from the one it was split at, the plan that stayed in the original folder shows all of its own. Seen from the plan
// that was split, the columns hang under that step; seen from the other, above its first step.
// null: the plan is not split, its partner is not among the plans, or neither names a separate folder.
export const lanesOf = (plans: readonly Plan[], slug: string, stagesOf: (plan: Plan) => readonly Stage[]): Lanes | null => {
  const plan = plans.find(one => one.slug === slug)
  const other = plan?.splitWith ? plans.find(one => one.slug === plan.splitWith) : undefined
  if (!plan || !other) return null
  const away = plan.splitDir ? plan : other.splitDir ? other : null
  if (!away) return null
  const here = away === plan ? other : plan
  const at = Math.max(1, Number(away.splitAt) || 1)
  const lane = (one: Plan, label: string, tone: TagTone, from: number): Lane => ({ label, tone, slug: one.slug, title: one.title, from, stages: stagesOf(one).slice(from - 1) })

  // The tags name where each job is worked on: 분기 (the separate folder, on its own branch) and 원본 (the original
  // folder). 2026-11-28: they read '따로 만든 폴더' · '원래 폴더' — the person found those awkward as names.
  return { under: plan === away ? at : 0, when: clockPart(plan.splitOn ?? ''), lanes: [lane(away, '분기', 'away', at), lane(here, '원본', 'here', 1)] }
}

// ── one plan first (a pause) ──

// A plan set aside for another, seen from either of the two: the plan that waits, the plan done first, the step
// the waiting plan resumes from (at, counted from 1) with that step's name, the day and the reason it was set
// aside ('' when its record holds none), and the steps of the plan done first.
// side: which of the two is in view — 'paused' (the plan that waits) or 'first' (the plan done first).
export type Detour = {
  side: 'paused' | 'first'
  paused: { slug: string; title: string }
  first: { slug: string; title: string }
  at: number
  stepName: string
  day: string
  why: string
  stages: Stage[]
}

const detourBetween = (side: Detour['side'], paused: Plan, first: Plan, stagesOf: (plan: Plan) => readonly Stage[]): Detour => {
  const at = Math.max(1, Number(paused.resumeAt) || 1)

  return {
    side,
    paused: { slug: paused.slug, title: paused.title },
    first: { slug: first.slug, title: first.title },
    at,
    stepName: paused.steps[at - 1]?.name ?? '',
    day: paused.pausedOn ?? '',
    why: paused.pausedWhy ?? '',
    stages: [...stagesOf(first)],
  }
}

const isSetAside = (plan: Plan) => plan.status === 'paused' && Boolean(plan.pausedBy)

// The plan in view as the plan that waits: it is set aside, and the plan it waits for is among the plans.
// null: it is not set aside, the plan it waits for is not there, or it is one of two jobs that run at once.
export const waitingOf = (plans: readonly Plan[], slug: string, stagesOf: (plan: Plan) => readonly Stage[]): Detour | null => {
  const plan = plans.find(one => one.slug === slug)
  if (!plan || plan.splitWith || !isSetAside(plan)) return null
  const first = plans.find(one => one.slug === plan.pausedBy)

  return first ? detourBetween('paused', plan, first, stagesOf) : null
}

// The plan in view as the plan done first: the plan it goes back to is among the plans and still waits for it.
// null: it names no plan to go back to, that plan is not there, was resumed, or waits for another plan.
export const originOf = (plans: readonly Plan[], slug: string, stagesOf: (plan: Plan) => readonly Stage[]): Detour | null => {
  const plan = plans.find(one => one.slug === slug)
  if (!plan || plan.splitWith || !plan.returnTo) return null
  const paused = plans.find(one => one.slug === plan.returnTo)

  return paused && isSetAside(paused) && paused.pausedBy === plan.slug ? detourBetween('first', paused, plan, stagesOf) : null
}

// The pause the plan in view is part of. A plan that both waits and was made for another plan's pause (a pause
// inside a pause) is shown as the plan that waits; where it came from is originOf's to say.
export const detourOf = (plans: readonly Plan[], slug: string, stagesOf: (plan: Plan) => readonly Stage[]): Detour | null =>
  waitingOf(plans, slug, stagesOf) ?? originOf(plans, slug, stagesOf)

// What the pane says about a pause. paused: under the step that waits. left: when and why the work left that step.
// back: where the work returns, said from the plan that waits. origin: where the plan done first came from (its
// tag stands before it). ret: where the work returns, said from the plan done first. In both, and in the card's
// way back, the step number stands before the plan's name: a long name is cut at its end, the number is not.
// held: what any other step of that plan says while it stands still.
export type DetourWords = { paused: string; held: string; left: string; back: string; origin: string; ret: string }

export const detourWords = (detour: Detour): DetourWords => ({
  paused: '멈춤 — 먼저 하는 계획이 끝나면 여기서 재개',
  held: '멈춤 — 먼저 하는 계획이 끝나면 이어서 함',
  left: `${['나감', detour.day].filter(Boolean).join(' ')}${detour.why ? ` · ${detour.why}` : ''}`,
  back: `끝나면 ${detour.at}단계로 돌아옴`,
  origin: `${detour.at}단계에서 멈추고 나옴${detour.day ? ` ${detour.day}` : ''} · ${detour.paused.title}`,
  ret: `끝나면 ${detour.at}단계로 돌아감 · ${detour.paused.title}`,
})

// What stands under a step's name: the word of its state, and the mark of where the work is only on a step the
// work is at. A plan that waits for another has no such step: the work is in the plan done first.
export const stateLine = (word: string, isAt: boolean, isWaiting: boolean): string => (isAt && !isWaiting ? `${word}  ◀ 지금 여기` : word)

// A step that said it runs behind the conversation, and when it said so.
export type BehindStep = { plan: string; step: number; at: number }

// How far a job's start may lie from the moment a step said it runs behind the conversation for the job to be
// that step's: ten minutes either way.
export const BEHIND_WINDOW_MS = 10 * 60_000

// The steps, of any plan, whose newest signal says they run behind the conversation.
export const behindClaims = (signals: readonly StepSignal[]): BehindStep[] => signals.filter(isBackgroundSignal).map(signal => ({ plan: signal.plan, step: signal.step, at: signal.at }))

// Which steps own the work still running behind the conversation. A job belongs to one step: of the steps that
// said they run there within the window of the job's start, the nearest one no earlier job has taken (the later
// one on a tie) — so two jobs started beside two such steps are one each; when every such step is taken the job
// shares the nearest, and with none inside the window it belongs to no step. Work with no start time (an agent, a
// wake-up the session set, a job past the eight that are remembered) belongs to the step that said so last.
// starts: when each running job began. untimed: how many pieces of such work have no start time. Each owner is
// named once, in the order the steps said so.
export const behindOwners = (claims: readonly BehindStep[], starts: readonly number[], untimed: number): BehindStep[] => {
  const near = (start: number) =>
    claims
      .filter(claim => Math.abs(claim.at - start) <= BEHIND_WINDOW_MS)
      .sort((a, b) => Math.abs(a.at - start) - Math.abs(b.at - start) || b.at - a.at || claims.indexOf(b) - claims.indexOf(a))
  const timed = [...starts]
    .sort((a, b) => a - b)
    .reduce<BehindStep[]>((owned, start) => {
      const options = near(start)
      const owner = options.find(claim => !owned.includes(claim)) ?? options[0]

      return owner && !owned.includes(owner) ? [...owned, owner] : owned
    }, [])
  const last = untimed > 0 ? claims.reduce<BehindStep | null>((best, claim) => (best === null || claim.at >= best.at ? claim : best), null) : null
  const owners = last ? [...timed, last] : timed

  return claims.filter(claim => owners.includes(claim))
}

// The steps of one plan really running behind the conversation, by number: those that own work still running.
// Any other step that said it runs there reads as any step in progress: the work of the turn while one runs, the
// person's turn once the turn has ended — until it is reported done.
export const liveBehind = (owners: readonly BehindStep[], plan: string): number[] => owners.filter(owner => owner.plan === plan).map(owner => owner.step).sort((a, b) => a - b)

// Whether a step of a plan stands still because the plan waits for another. The step the plan resumes from does,
// whatever its mark, unless it is done. So does a step marked as in progress for which nothing runs: while another
// plan is done first, only work behind the conversation can go on (isBehind: the step really runs there — see
// liveBehind). Done, waiting and blocked steps keep their own state.
export const isHeldStep = (input: { isWaiting: boolean; state: StageState; isResume: boolean; isBehind: boolean }): boolean =>
  input.isWaiting && ((input.isResume && input.state !== 'done') || ((input.state === 'doing' || input.state === 'yourTurn') && !input.isBehind))

// How a step that stands still is drawn: the purple node of the person's turn, never moving — the work waits for
// something outside the step, and nothing in it runs.
export const HELD_LOOK: StageState = 'yourTurn'

// The line under the flow that counts the steps. held[i]: step i + 1 stands still — such steps are counted apart,
// and the line names them only in a plan that has one.
export const countLine = (stages: readonly Stage[], held: readonly boolean[]): string => {
  const count = countStages(stages.filter((_, i) => held[i] !== true))
  const still = stages.filter((_, i) => held[i] === true).length
  const middle = still > 0 ? ` · 멈춤 ${still}` : ''

  const review = count.review > 0 ? ` · 확인 기다림 ${count.review}` : ''
  const unsure = count.unsure > 0 ? ` · 확인 필요 ${count.unsure}` : ''

  return `완료 ${count.done} · 진행 ${count.doing}${middle}${review}${unsure} · 막힘 ${count.blocked} · 대기 ${count.waiting} — 단계를 누르면 자세히`
}

// Where a press takes the pane: a plan, and the step of it to open (0 = its first step; null: the step it is at).
export type JumpTarget = { plan: string; step: number | null }

// What a press on a plan's name or on a line that points at one of its steps sets: the plan the pane shows, the
// step whose detail opens (null: the step the plan is at), and no step of another job's column.
export const planJump = (target: JumpTarget): { chosen: string; own: number | null; other: null } => ({ chosen: target.plan, own: target.step, other: null })

// ── a step pressed in one of the two columns ──

// A step of one of the two jobs: its plan, and the step's place in that plan (0 = the first step).
export type LaneFocus = { plan: string; step: number }

// What is in focus after a step is pressed (own: the step of the plan in view, null = the step work stands at;
// other: a step of the other job, pressed in its column). A step of the plan in view toggles as a row of the flow
// does and lets go of the other job's step; a step of the other job toggles that step and leaves own as it was.
export const pressFocus = (own: number | null, other: LaneFocus | null, viewSlug: string, pressed: LaneFocus): { own: number | null; other: LaneFocus | null } =>
  pressed.plan === viewSlug
    ? { own: own === pressed.step ? null : pressed.step, other: null }
    : { own, other: other !== null && other.plan === pressed.plan && other.step === pressed.step ? null : pressed }

// Whose step the detail under the flow shows: the other job's step when one is in focus and that job still runs
// beside the plan in view (partner: its plan, null when no job does), else the plan's own step in focus — the
// step work stands at (here) when none was pressed. null: nothing to show.
export const focusSubject = (own: number | null, other: LaneFocus | null, viewSlug: string, here: number | null, partner: string | null): LaneFocus | null => {
  if (other !== null && partner !== null && other.plan === partner) return other
  const step = own ?? here

  return step === null ? null : { plan: viewSlug, step }
}

// The step a join added to do the changed results again: its number, its name without the leading words, its state.
export type Redo = { step: number; name: string; state: StageState }
// under: the step of the plan in view the record hangs under (0: above its first step). partnerEnd: the clock time
// the job done alongside ended ('' when not known). changed: the results that differ from the ones kept at the split.
export type JoinView = { under: number; partner: string; partnerEnd: string; when: string; changed: string[]; redo: Redo | null }

const REDO_WORDS = '다시 하기: '
const JOIN_REDO = '다시 하기: 달라진 결과'

// What a plan's record of a join says, for the flow to show under the step the two were split at: the job done
// alongside, when the two were joined, the results that changed, and the step added to do them again — the one the
// record names, else the first step past the split whose name says so. null: the plan was not joined.
export const joinViewOf = (plan: Plan, plans: readonly Plan[], stages: readonly Stage[] = [], partnerEnd = ''): JoinView | null => {
  if (!plan.joinedWith) return null
  const under = Number(plan.joinedAt) || 0
  const changed = (plan.joinedChanged ?? '')
    .split(' · ')
    .map(one => one.trim())
    .filter(Boolean)
  const named = Number(plan.joinedRedo) || 0
  const at = named > 0 ? named - 1 : stages.findIndex((stage, i) => i >= under && stage.name.startsWith(JOIN_REDO))
  const stage = stages[at]
  const redo: Redo | null = stage ? { step: at + 1, name: stage.name.startsWith(REDO_WORDS) ? stage.name.slice(REDO_WORDS.length) : stage.name, state: stage.state } : null

  return { under, partner: titleOf(plans, plan.joinedWith), partnerEnd, when: clockPart(plan.joinedOn ?? ''), changed, redo }
}

// Whether a join's redo is still to be done: the step its record hangs under then reads as being checked again.
export const isRedoOpen = (join: JoinView | null): boolean => Boolean(join?.redo && join.redo.state !== 'done')

// The card over the step flow while two jobs run at once, or while a join's redo is open: what is being done now —
// both jobs, each with its tag, or the redo — and the plan the work goes back to. null: neither is the case.
// While one plan waits for another (a pause), the card says so from either side: from the plan that waits, both
// plans with their tags and the step the work returns to; from the plan done first, the plan and step it goes
// back to (now: '' — the pane's own line of what is being done stands there). to · backTo: where a press goes.
export type NowCard = { now: string; jobs: { label: string; tone: TagTone; title: string; to?: JumpTarget }[]; back: string; backTo?: JumpTarget }

export const nowCardOf = (plan: Plan, plans: readonly Plan[], lanes: Lanes | null, join: JoinView | null, detour: Detour | null = null): NowCard | null => {
  const back = plan.returnTo ? titleOf(plans, plan.returnTo) : '없음'
  if (lanes) return { now: '두 일을 동시에', jobs: lanes.lanes.map(lane => ({ label: lane.label, tone: lane.tone, title: lane.title })), back }
  if (join?.redo && isRedoOpen(join)) return { now: join.redo.name, jobs: [], back }
  if (!detour) return null
  const backTo: JumpTarget = { plan: detour.paused.slug, step: detour.at - 1 }
  if (detour.side === 'first') return { now: '', jobs: [], back: `${detour.at}단계 · ${detour.paused.title}`, backTo }

  return {
    now: '다른 계획을 먼저 하는 중',
    jobs: [
      { label: '먼저 하는 계획', tone: 'here', title: detour.first.title, to: { plan: detour.first.slug, step: null } },
      { label: '멈춘 계획', tone: 'idle', title: detour.paused.title },
    ],
    back: detour.stepName ? `${detour.at}단계 · ${detour.stepName}` : `${detour.at}단계`,
    backTo,
  }
}

export type PanePart = PaneSection | 'card' | 'now'

// The order the pane's parts are drawn in. The card of the person's turn comes first of all while a question is
// open. What is being done now comes right under the step flow, as one line — above it, as a card of its own, while
// two jobs run at once or a join's redo is open.
export const paneOrder = (sections: readonly PaneSection[], hasCard: boolean, isNowOnTop: boolean): PanePart[] => {
  const parts = sections.flatMap((section): PanePart[] => (section === 'steps' ? (isNowOnTop ? ['now', 'steps'] : ['steps', 'now']) : [section]))

  return hasCard ? ['card', ...parts] : parts
}

// The one line that says what is being done now: on the person's turn, that nothing moves; else what Claude is doing.
export const nowWords = (turn: TurnState, now: { text: string }): string =>
  turn === 'yourTurn' ? '지금: 기다리는 중 — 아무것도 움직이지 않음' : `지금: ${now.text}`

// ── the small pictures of the two-jobs view and the card: tags, signs, dots ──

const isWideLetter = (letter: string) => {
  const code = letter.codePointAt(0) ?? 0

  return (code >= 0x1100 && code <= 0x11ff) || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xff00 && code <= 0xffef)
}

// About how wide a text is drawn at a font size, in pixels: a wide letter (Hangul, kana, a CJK ideograph, a
// full-width form) takes one em, a space a third of one, any other letter a little over half.
export const textWidth = (text: string, size: number): number =>
  Math.ceil([...text].reduce((sum, letter) => sum + (letter === ' ' ? 0.32 : isWideLetter(letter) ? 1 : 0.58), 0) * size)

export type Picture = { source: string; width: number; height: number }

const TAG_COLOR: Record<TagTone, { fill: string; text: string }> = {
  away: { fill: '#3c3489', text: '#cecbf6' },
  here: { fill: '#0c447c', text: '#b5d4f4' },
  idle: { fill: '#30363d', text: '#c9d1d9' },
}
const TAG_FONT = 11
const TAG_HEIGHT = 18
const PICTURE_FONT = "-apple-system, 'Apple SD Gothic Neo', 'Segoe UI', sans-serif"
const xmlText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// A tag: a short label on a rounded ground of its tone's colour, as wide as the label needs.
export const tagSvg = (label: string, tone: TagTone): Picture => {
  const width = textWidth(label, TAG_FONT) + 16
  const color = TAG_COLOR[tone]

  return {
    width,
    height: TAG_HEIGHT,
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${TAG_HEIGHT}" viewBox="0 0 ${width} ${TAG_HEIGHT}"><rect width="${width}" height="${TAG_HEIGHT}" rx="8" fill="${color.fill}"/><text x="${width / 2}" y="13" text-anchor="middle" font-family="${PICTURE_FONT}" font-size="${TAG_FONT}" fill="${color.text}">${xmlText(label)}</text></svg>`,
  }
}

export type IconName = 'branch' | 'merge' | 'arrow' | 'back'

const ICON_SHAPES: Record<IconName, string> = {
  branch: '<circle cx="7" cy="6" r="2.2"/><circle cx="7" cy="18" r="2.2"/><circle cx="17" cy="7" r="2.2"/><path d="M7 8.2v7.6"/><path d="M17 9.2c0 3.6-3.6 4.4-10 4.8"/>',
  merge: '<circle cx="7" cy="6" r="2.2"/><circle cx="7" cy="18" r="2.2"/><circle cx="17" cy="12" r="2.2"/><path d="M7 8.2v7.6"/><path d="M7.5 8.1c1 2.6 3.4 3.9 7.3 3.9"/>',
  arrow: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
  back: '<path d="M9 14l-4-4 4-4"/><path d="M5 10h11a4 4 0 1 1 0 8h-1"/>',
}

// A small sign in one colour: two lines parting (a split), two lines meeting (a join), an arrow (what comes next),
// an arrow turning back (where the work returns).
export const iconSvg = (name: IconName, color: string, size = 16): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON_SHAPES[name]}</svg>`

// A step's state as a small dot: a ring for a step that waits, a filled dot of the state's colour for any other.
export const dotSvg = (state: StageState, size = 8): string => {
  const half = size / 2
  const shape = state === 'waiting' ? `<circle cx="${half}" cy="${half}" r="${half - 1}" fill="none" stroke="${NODE_COLOR.waiting}" stroke-width="1.5"/>` : `<circle cx="${half}" cy="${half}" r="${half}" fill="${NODE_COLOR[state]}"/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${shape}</svg>`
}

// ── the person's turn as a card ──

// This mod's own tool that carries what the card shows beside a question.
export const CARD_TOOL = 'mcp__scv-dashboard__scv_card'

// The card of the person's turn. options: the one question's options as buttons (empty when the pane cannot answer
// it); canPress: a button of the pane answers it; canType: a text typed in the pane does too.
export type TurnCard = { questions: string[]; options: string[]; canPress: boolean; canType: boolean; lines: CardLine[]; files: EvidenceFile[] }

// The question tool's input as the pane keeps it while the question is open. null: no question in it to show.
export const openQuestionOf = (input: Record<string, unknown>, at: number): OpenQuestion | null => {
  const questions = (Array.isArray(input.questions) ? input.questions : []).flatMap(one => {
    if (!one || typeof one !== 'object') return []
    const item = one as Record<string, unknown>
    if (typeof item.question !== 'string' || item.question.trim() === '') return []
    const options = (Array.isArray(item.options) ? item.options : []).flatMap(option => {
      const label = option && typeof option === 'object' ? (option as { label?: unknown }).label : undefined

      return typeof label === 'string' && label !== '' ? [label] : []
    })

    return [{ question: item.question, options, isMulti: item.multiSelect === true }]
  })

  return questions.length > 0 ? { questions, at } : null
}

// The card for the open question, with what Claude sent for it. A pane answers only one question that takes one
// option; several questions in one call, a question that takes several options, and a pane that mirrors another
// session's show the question and leave the answer to the conversation. null: no question is open.
export const cardOf = (open: OpenQuestion | null, extra: CardExtra | null, surface: { hasInput: boolean; isMirror: boolean }): TurnCard | null => {
  if (!open) return null
  const only = open.questions.length === 1 ? open.questions[0] : undefined
  const canPress = only !== undefined && !only.isMulti && only.options.length > 0 && !surface.isMirror

  return {
    questions: open.questions.map(one => one.question),
    options: canPress && only ? only.options : [],
    canPress,
    canType: canPress && surface.hasInput,
    lines: extra?.lines ?? [],
    files: extra?.files ?? [],
  }
}

// The answer a press or a typed text gives the card's question: the pressed option's label to the letter, or the
// typed text (trimmed). null: nothing to send — no card the pane answers, no such option, an empty text, or a pane
// with no field to type in.
export const answerOf = (card: TurnCard | null, pressed: number | null, typed: string | null): string | null => {
  if (!card || !card.canPress) return null
  if (pressed !== null) return card.options[pressed] ?? null
  const text = (typed ?? '').trim()

  return card.canType && text !== '' ? text : null
}

// The labels of the three lines a question that confirms requirements carries, in the order they are shown.
export const CARD_LINE_LABELS = { goal: '목표', notDoing: '안 하는 것', check: '확인 방법' } as const
const CARD_LINE_ROOM = 200

export type CardCheck = { extra: CardExtra; refused: string[] }

// What the card tool sent, as the card will show it: the lines that were given (trimmed, shortened), and the files
// a person can look at that are found inside the project. Any other file is left out and named in refused with
// why — the same rule a step's proof stands under.
export const judgeCard = (sent: { goal?: unknown; notDoing?: unknown; check?: unknown; paths: readonly string[] }, facts: readonly FileFact[], at: number): CardCheck => {
  const lines = (['goal', 'notDoing', 'check'] as const).flatMap(key => {
    const value = sent[key]
    const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''

    return text ? [{ label: CARD_LINE_LABELS[key], text: shorten(text, CARD_LINE_ROOM) }] : []
  })
  const files: EvidenceFile[] = []
  const refused: string[] = []
  for (const path of sent.paths) {
    const kind = evidenceKind(path)
    const fact = facts.find(one => one.path === path)
    if (kind === null) refused.push(`${path} — 눈으로 볼 수 있는 파일이 아님(소스코드 · 글 파일)`)
    else if (!fact || !fact.isFound) refused.push(`${path} — 파일이 없음`)
    else if (!fact.isInside) refused.push(`${path} — 프로젝트 밖 파일`)
    else files.push({ path, size: fact.size, kind })
  }

  return { extra: { lines, files, at }, refused }
}

// What the card tool answers: what the next question's card will show, and each file it did not take, with why.
export const cardAnswer = (judged: CardCheck): string => {
  const took = judged.extra.lines.length + judged.extra.files.length
  const left = judged.refused.length > 0 ? ` 받지 않은 파일: ${judged.refused.join(' / ')}` : ''
  if (took === 0) return `받은 것이 없습니다 — 다음 질문의 카드에는 질문과 보기만 보입니다.${left}`

  return `받음: 세 줄 ${judged.extra.lines.length}개 · 증거 ${judged.extra.files.length}개 — 다음 질문의 카드에 보입니다.${left}`
}

// A question and what was sent for its card as another session's state carries them, read back with care: a shape
// that is not one is dropped (null), and a file that is not something to look at is left out.
export const questionFromWire = (value: unknown): OpenQuestion | null => {
  if (!value || typeof value !== 'object') return null
  const sent = value as { questions?: unknown; at?: unknown }
  const questions = (Array.isArray(sent.questions) ? sent.questions : []).flatMap(one => {
    if (!one || typeof one !== 'object') return []
    const item = one as { question?: unknown; options?: unknown; isMulti?: unknown }
    if (typeof item.question !== 'string' || item.question === '') return []
    const options = (Array.isArray(item.options) ? item.options : []).filter((option): option is string => typeof option === 'string')

    return [{ question: item.question, options, isMulti: item.isMulti === true }]
  })

  return questions.length > 0 ? { questions, at: Number(sent.at) || 0 } : null
}

export const cardExtraFromWire = (value: unknown): CardExtra | null => {
  if (!value || typeof value !== 'object') return null
  const sent = value as { lines?: unknown; files?: unknown; at?: unknown }
  const lines = (Array.isArray(sent.lines) ? sent.lines : []).flatMap(one => {
    const line = one as { label?: unknown; text?: unknown } | null

    return line && typeof line.label === 'string' && typeof line.text === 'string' ? [{ label: line.label, text: line.text }] : []
  })
  const files = (Array.isArray(sent.files) ? sent.files : []).flatMap(one => {
    const file = one as { path?: unknown; size?: unknown } | null
    const kind = file && typeof file.path === 'string' ? evidenceKind(file.path) : null

    return file && typeof file.path === 'string' && kind ? [{ path: file.path, size: Number(file.size) || 0, kind }] : []
  })

  return lines.length + files.length > 0 ? { lines, files, at: Number(sent.at) || 0 } : null
}

// The few lines added to Claude's instructions for the card tool, only while a plan is in progress.
export const buildCardPrompt = (plans: readonly Plan[], tool = CARD_TOOL): string | null => {
  if (!plans.some(plan => !plan.isArchived && plan.status !== 'done')) return null

  return [
    `SCV turn card (scv-dashboard mod): right before you ask the person with AskUserQuestion, you may call the ${tool} tool once, so the question's card in the SCV pane carries what they need to answer at a glance.`,
    'Before a question that confirms requirements, send goal, not_doing and check: one short line each, what you understood.',
    'Before a question that confirms a result, send evidence: project files a person can look at (a picture, a video, an html or pdf page); any other file is left out and named in the answer.',
    'What you send belongs to the next question only and changes no file. If the tool is listed as deferred, load it with ToolSearch first.',
  ].join(' ')
}

// The words over a card: what kind of question it is, by what Claude sent with it. A question with nothing sent
// says what the blocked-work list used to say of it: an answer is awaited.
export const cardTitle = (card: Pick<TurnCard, 'lines' | 'files'>): string =>
  card.lines.length > 0 ? '이렇게 이해했음 — 맞나요?' : card.files.length > 0 ? '확인할 것 — 결과가 맞나요?' : '답을 기다리는 중'

// With the question shown as the card of the person's turn, the blocked-work list does not repeat it: the wait for
// the answer and the wait for the question tool's permission both go.
export const withoutAsked = (blocks: readonly Block[], hasCard: boolean): Block[] =>
  hasCard ? blocks.filter(block => block.kind !== 'waiting' && !(block.kind === 'permit' && block.title.includes('AskUserQuestion'))) : [...blocks]

// The run that tells SCV a question was answered from the pane's card: SCV's own hook for a choice answer, given
// what the host would have given it — whose turn it is, the questions, and the answer. An answer from the card never
// reaches that hook otherwise, so the plan's history would miss the choice. null: SCV is not installed here.
export type ChoiceRecord = { argv: string[]; stdin: string }

export const choiceRecordOf = (core: string | null | undefined, sessionId: string | null, questions: unknown, question: string, answer: string): ChoiceRecord | null =>
  core
    ? {
        argv: ['bash', `${core}/vendor/scv-core/core/template/hooks/on-choice-answer.sh`],
        stdin: JSON.stringify({ ...(sessionId ? { session_id: sessionId } : {}), tool_name: 'AskUserQuestion', tool_input: { questions }, tool_response: { answers: { [question]: answer } } }),
      }
    : null

// ── alerts: the moments worth calling the person back for ──

export const ALERT_AFTER_MS = 2 * 60_000

// A subagent's or teammate's turn carries its loop's id; the main conversation's carries none.
export const isMainLoop = (e: { agentId?: string }) => !e.agentId

export type TurnEnd = { kind: 'none' } | { kind: 'done' } | { kind: 'stopped'; why: Stopped['why'] }

// A long answer that finished is worth a call back, and so is a turn an error or a refusal stopped;
// an interrupt is the person's own doing.
export const classifyTurnEnd = (reason: string, durationMs: number, afterMs = ALERT_AFTER_MS): TurnEnd => {
  if (reason === 'error' || reason === 'refusal') return { kind: 'stopped', why: reason }
  if (reason === 'answer' && durationMs >= afterMs) return { kind: 'done' }

  return { kind: 'none' }
}

export const permissionWaitOf = (tool: string, input: Record<string, unknown>, at: number): Permit => ({ tool, target: describeTool(tool, input), at })

// One line of at most 200 characters, the most a phone notification shows.
export const buildAlertText = (parts: readonly (string | null | undefined | false)[]) =>
  shorten(parts.filter(Boolean).join(' · ').replace(/\s+/g, ' ').trim(), 200)

// ── while the person was away: what happened since their last message, and who is working now ──

export type AwayInput = {
  slug: string
  stages: readonly Stage[]
  runs: readonly TestRun[]
  waiting: string | null
  permit: Permit | null
  stopped: Stopped | null
}

export type AwayEvents = { steps: string[]; runs: TestRun[]; waits: string[] }

// What happened after the last message: steps finished since (the plan on screen then), test runs since,
// and whatever waits on the person now.
export const eventsSince = (input: AwayInput, since: Since): AwayEvents => ({
  steps:
    input.slug === since.slug ? input.stages.filter((stage, i) => stage.state === 'done' && !since.doneSteps.includes(i)).map(stage => stage.name) : [],
  runs: input.runs.filter(run => run.at > since.at),
  waits: [
    ...(input.stopped ? [input.stopped.why === 'error' ? '오류로 멈춤' : '거절로 멈춤'] : []),
    ...(input.permit ? [`허락 기다림 — ${input.permit.tool}`] : []),
    ...(input.waiting ? ['질문 1개 기다림'] : []),
  ],
})

const describeRuns = (runs: readonly TestRun[]) => {
  const failed = runs.filter(run => !run.isOk).length
  if (failed === 0) return '모두 통과'
  if (runs[runs.length - 1]?.isOk) return `실패 ${failed}번 뒤 통과`

  return failed === runs.length ? '모두 실패' : `실패 ${failed}번 · 마지막 실패`
}

// At most three lines in plain words; nothing at all when nothing happened.
export const summarizeAway = (events: AwayEvents, elapsedMs: number, format: (ms: number) => string): { title: string; lines: string[] } | null => {
  const lines = [
    events.steps.length > 0 ? shorten(`단계 ${events.steps.length}개 끝 — ${events.steps.join(', ')}`, 80) : null,
    events.runs.length > 0 ? `시험 ${events.runs.length}번 — ${describeRuns(events.runs)}` : null,
    events.waits.length > 0 ? events.waits.join(' · ') : null,
  ].filter((line): line is string => line !== null)

  return lines.length > 0 ? { title: `그 사이 · ${format(elapsedMs)}`, lines } : null
}

// What a start tells beside the name: the agent's type and model, whether it runs behind the conversation, whether
// the run resumes an earlier one, and the plan step in progress then.
export type AgentStartMore = { type?: string; model?: string; isBackground?: boolean; isResumed?: boolean; step?: { number: number; name: string; plan?: string; title?: string } | null }

export type AgentEvent =
  | ({ kind: 'start'; id: string; name: string; at: number } & AgentStartMore)
  | { kind: 'tool'; id: string; tool: string; target: string; at: number }
  | { kind: 'end'; id: string }

const agentNamed = (agents: readonly AgentState[], id: string, name: string, at: number): AgentState => ({
  id,
  name: shorten(name, 24) || `에이전트 ${agents.length + 1}`,
  tool: '',
  target: '',
  at,
})

// What a start adds to an agent's record: only the values the start named.
const startMore = (event: AgentStartMore): Partial<AgentState> => ({
  ...(event.type ? { type: event.type } : {}),
  ...(event.model ? { model: shortModel(event.model) } : {}),
  ...(event.isBackground ? { isBackground: true } : {}),
  ...(event.isResumed ? { isResumed: true } : {}),
})

// A model's id as the card says it: without the family prefix.
export const shortModel = (model: string): string => model.replace(/^claude-/, '')

// An agent appears when it starts (or first uses a tool) and moves with each tool it uses; 'end' takes it away (the
// pane itself keeps an ended one for a while: agentEnded). A start under a known id is that run going on again
// (a resume): it works again, and the step it first started in stays. An agent written down with no step takes the
// step a later start names: in the app a subagent's own turn starts (and writes it down) before its spawn is told.
export const applyAgentEvent = (agents: readonly AgentState[], event: AgentEvent): AgentState[] => {
  if (event.kind === 'end') return agents.filter(agent => agent.id !== event.id)
  const known = agents.find(agent => agent.id === event.id)
  if (event.kind === 'start') {
    if (!known) return [...agents, { ...agentNamed(agents, event.id, event.name, event.at), ...startMore(event), step: event.step ?? null, startedAt: event.at, outcome: null, endedAt: null }]
    const again = known.outcome ? { outcome: null, endedAt: null, tool: '', target: '', startedAt: event.at, at: event.at } : {}

    return agents.map(agent =>
      agent.id === event.id ? { ...agent, ...(event.name ? { name: shorten(event.name, 24) } : {}), ...startMore(event), ...(agent.step == null && event.step ? { step: event.step } : {}), ...again } : agent,
    )
  }
  const moved = { ...(known ?? agentNamed(agents, event.id, '', event.at)), tool: event.tool, target: event.target, at: event.at, ...(known?.outcome ? { outcome: null, endedAt: null } : {}) }

  return known ? agents.map(agent => (agent.id === event.id ? moved : agent)) : [...agents, moved]
}

// ── the agent card: which step, how it ended, what stays, what is drawn and said ──

// How long an ended agent stays in the card, how many ended ones stay, and how long one that waits between turns does.
export const AGENT_ENDED_KEEP_MS = 60_000
export const AGENT_ENDED_KEEP = 3
export const AGENT_IDLE_KEEP_MS = 600_000
// The rows the card draws; the rest are counted.
export const AGENT_ROWS = 5
// Start (or end) toasts said one by one inside a window; past these the rest of the window is said as one.
export const AGENT_TOAST_MAX = 3
export const AGENT_TOAST_WINDOW_MS = 10_000

// The plan step in progress when an agent starts: the one Claude last reported as started when several are, null
// when none is (the engine ties no agent to a step, so this is the pane's best reading).
export const stepAtSpawn = (plan: Plan | undefined | null, signals: readonly StepSignal[]): { number: number; name: string } | null => {
  if (!plan) return null
  const stages = deriveStages(mergeMarks(plan, signals)).stages
  const doing = stages.flatMap((stage, i) => (stage.state === 'doing' ? [i] : []))
  if (doing.length === 0) return null
  const lastSaid = (i: number) => Math.max(0, ...signals.filter(signal => signal.plan === plan.slug && signal.step === i + 1 && signal.state === 'doing').map(signal => signal.at))
  const at = doing.reduce((best, i) => (lastSaid(i) > lastSaid(best) ? i : best), doing[0] ?? 0)

  return { number: at + 1, name: stages[at]?.name ?? '' }
}

// The step an agent starts in, across the plans: the step in progress of the plan being worked on now (the open plan
// the newest step signal belongs to), else of the plan on screen — with the plan it belongs to, so the card can say
// so when that plan is not the one on screen. null when neither has a step in progress.
export const stepAtSpawnIn = (plans: readonly Plan[], chosen: string | null, signals: readonly StepSignal[]): { number: number; name: string; plan: string; title: string } | null => {
  const current = currentPlanOf(plans, signals)
  const worked = current ? plans.find(plan => plan.slug === current.slug) : undefined
  const from = [worked, pickPlan(plans, chosen)].find(plan => plan && stepAtSpawn(plan, signals) !== null)
  const step = from ? stepAtSpawn(from, signals) : null

  return from && step ? { ...step, plan: from.slug, title: from.title } : null
}

// The engine's word for where an agent's loop stands, as the card says it: a status it does not give reads as done.
export const outcomeOf = (status: string | null | undefined): AgentOutcome =>
  status === 'failed' ? 'failed' : status === 'killed' ? 'stopped' : status === 'idle' || status === 'waiting' ? 'idle' : 'done'

// An agent whose turn ended stays, with how it ended and when; one the pane never saw start is not made up.
export const agentEnded = (agents: readonly AgentState[], id: string, outcome: AgentOutcome, at: number): AgentState[] =>
  agents.map(agent => (agent.id === id ? { ...agent, outcome, endedAt: at, tool: '', target: '' } : agent))

const isOver = (agent: AgentState) => agent.outcome === 'done' || agent.outcome === 'failed' || agent.outcome === 'stopped'

// The agents at work now: what counts as running work (whose turn it is, a step's own work, the work a clear carries
// over). One kept in the card after its turn ended is not among them.
export const agentsAtWork = (agents: readonly AgentState[]): AgentState[] => agents.filter(agent => !agent.outcome)

// What stays in the card: agents at work, the newest few that ended within the last minute, and waiting ones for
// ten minutes. The same list comes back when nothing leaves.
export const pruneAgents = (agents: readonly AgentState[], now: number): readonly AgentState[] => {
  const fresh = agents.filter(agent => isOver(agent) && now - (agent.endedAt ?? now) <= AGENT_ENDED_KEEP_MS)
  const kept = new Set([...fresh].sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0)).slice(0, AGENT_ENDED_KEEP).map(agent => agent.id))
  const next = agents.filter(agent => (isOver(agent) ? kept.has(agent.id) : agent.outcome === 'idle' ? now - (agent.endedAt ?? now) <= AGENT_IDLE_KEEP_MS : true))

  return next.length === agents.length ? agents : next
}

// A row is drawn one value to a line: name and time, step, plan (only when it is not the one on screen), tags, tool.
export type AgentRow = { id: string; sign: string; state: 'working' | 'idle' | AgentOutcome; name: string; tags: string[]; time: string; step: string; plan: string | null; tagLine: string | null; tool: string | null }
export type AgentCard = { title: string; ended: string | null; rows: AgentRow[]; more: string | null }

const AGENT_SIGN: Record<AgentOutcome, string> = { done: '✓', failed: '✗', stopped: '■', idle: '◌' }
const AGENT_END_WORD: Record<AgentOutcome, string> = { done: '끝', failed: '실패', stopped: '멈춤', idle: '쉬는 중' }

// The characters of a step's (or a plan's) name a row's line holds, so the line stays one line in the pane.
export const AGENT_LINE_ROOM = 28

// The step line, and the plan line under it: the plan's name, only when that plan is not the one on screen.
const stepWords = (agent: AgentState): string => (agent.step ? `${agent.step.number}단계 · ${shorten(agent.step.name, AGENT_LINE_ROOM)}` : '단계 밖')
const planWords = (agent: AgentState, shown: string | null): string | null =>
  agent.step?.plan && agent.step.title && shown !== null && agent.step.plan !== shown ? `계획: ${shorten(agent.step.title, AGENT_LINE_ROOM)}` : null

// The card over the step flow: its title, and a row for each agent — those at work first, then the waiting, then the
// ended — with its sign (the working one's blinks with the beat), tags, time, step and tool. null: no agent to show.
export const agentCard = (agents: readonly AgentState[], now: number, format: (ms: number) => string, beat = 0, shown: string | null = null): AgentCard | null => {
  if (agents.length === 0) return null
  const working = agents.filter(agent => !agent.outcome)
  const idle = agents.filter(agent => agent.outcome === 'idle')
  const over = agents.filter(isOver)
  const rows = [...working, ...idle, ...over].slice(0, AGENT_ROWS).map((agent): AgentRow => {
    const started = agent.startedAt ?? agent.at
    const tags = [agent.type, agent.model, agent.isBackground ? '뒤에서' : null, agent.isResumed ? '재개' : null].filter((one): one is string => Boolean(one))
    const tool = agent.outcome ? null : agent.tool ? `${agent.tool}${agent.target ? `: ${agent.target}` : ''}` : '준비 중'

    return {
      id: agent.id,
      sign: agent.outcome ? AGENT_SIGN[agent.outcome] : beat % 2 === 0 ? '●' : '○',
      state: agent.outcome ? agent.outcome : 'working',
      name: agent.name,
      tags,
      time: !agent.outcome ? format(now - started) : agent.outcome === 'idle' ? AGENT_END_WORD.idle : `${AGENT_END_WORD[agent.outcome]} · ${format((agent.endedAt ?? now) - started)}`,
      step: stepWords(agent),
      plan: planWords(agent, shown),
      tagLine: tags.map(tag => `[${tag}]`).join(' ') || null,
      tool,
    }
  })

  return {
    title: working.length > 0 ? `서브에이전트 ${working.length}개 일하는 중` : idle.length > 0 ? `서브에이전트 ${idle.length}개 쉬는 중` : '서브에이전트 일 끝',
    ended: over.length > 0 ? `끝 ${over.length}` : null,
    rows,
    more: agents.length > AGENT_ROWS ? `+${agents.length - AGENT_ROWS}개 더` : null,
  }
}

// The toast for an agent's start: its name, type, model and step — never its prompt.
export const agentStartToast = (agent: AgentState): string =>
  `SCV: 서브에이전트 ${agent.isResumed ? '재개' : '시작'} — ${[agent.name, agent.type, agent.model, agent.step ? `${agent.step.number}단계` : null].filter(Boolean).join(' · ')}`

// The toast for an agent's end: how it ended and how long it ran; null for one that only waits between turns.
export const agentEndToast = (agent: AgentState, format: (ms: number) => string): string | null =>
  !agent.outcome || agent.outcome === 'idle' ? null : `SCV: 서브에이전트 ${AGENT_END_WORD[agent.outcome]} — ${agent.name} · ${format((agent.endedAt ?? 0) - (agent.startedAt ?? agent.at))}`

// Several starts (or ends) held back inside one window, said as one.
export const agentBatchToast = (kind: 'start' | 'end', count: number): string => `SCV: 서브에이전트 ${count}개 ${kind === 'start' ? '시작' : '끝'}`

// Whether a toast is said now or held for the window's one line: the first few inside a window go one by one.
export const toastGate = (saidAts: readonly number[], now: number, max = AGENT_TOAST_MAX, windowMs = AGENT_TOAST_WINDOW_MS): 'single' | 'hold' =>
  saidAts.filter(at => now - at < windowMs).length < max ? 'single' : 'hold'

// One line per agent, five at most, the rest counted.
export const agentLines = (agents: readonly AgentState[], now: number, format: (ms: number) => string, max = 5): string[] => {
  const lines = agents
    .slice(0, max)
    .map(agent => `${agent.name} · ${agent.tool ? `${agent.tool}${agent.target ? `: ${agent.target}` : ''}` : '준비 중'} · ${format(now - agent.at)}`)

  return agents.length > max ? [...lines, `+${agents.length - max}개 더`] : lines
}

// ── the next command into the prompt box, and the usage limits ──

export type PromptFill = { text: string; mode: 'replace' | 'append' }

// An empty box takes the command; what the person already typed stays, the command after it.
export const planPromptFill = (command: string, draft: string): PromptFill =>
  draft.trim() === '' ? { text: command, mode: 'replace' } : { text: `${/\s$/.test(draft) ? '' : ' '}${command}`, mode: 'append' }

// The dim suggestion after a turn: only when the next thing to do is a command.
export const suggestNext = (action: NextAction): string | null => action.command

const LIMIT_LABEL: Record<string, string> = { five_hour: '5시간', seven_day: '7일', spend_limit: '지출 한도' }

const LIMIT_ORDER = ['five_hour', 'seven_day', 'spend_limit']

// A reset time in the person's own clock: 'HH:MM', or 'M/D HH:MM' when it is days away.
export const formatReset = (iso: string, offsetMinutes: number, withDate: boolean) => {
  const local = new Date(Date.parse(iso) + offsetMinutes * 60_000)
  const time = `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`

  return withDate ? `${local.getUTCMonth() + 1}/${local.getUTCDate()} ${time}` : time
}

const percentOf = (limit: UsageLimit) => `${Math.round(limit.percentUsed * 10) / 10}%`

// '5시간 72% · 17:40 초기화 · 7일 31%': the 5-hour reset always, a longer window's when it is nearly used up.
// The context window's fill as the card shows it: '31% · 31만 / 100만 토큰' when the tokens in it and the window's
// size are known, else the percent alone; nothing before the first reply has a reading.
export const contextLine = (percent: number | null, tokens: number | null = null, window: number | null = null, language: string | null = null): string | null =>
  percent === null ? null : tokens !== null && window !== null ? `${Math.round(percent)}% · ${tokensWord(tokens, language)} / ${tokensWord(window, language)} 토큰` : `${Math.round(percent)}%`

export const usageLine = (limits: readonly UsageLimit[], offsetMinutes: number, nearlyAt = 90): string | null => {
  if (limits.length === 0) return null
  const ordered = [...limits].sort((a, b) => rankOf(a.kind) - rankOf(b.kind))

  return ordered
    .map(limit => {
      const label = `${LIMIT_LABEL[limit.kind] ?? limit.kind} ${percentOf(limit)}`
      const showReset = limit.resetsAt && (limit.kind === 'five_hour' || limit.percentUsed >= nearlyAt)

      return showReset && limit.resetsAt ? `${label} · ${formatReset(limit.resetsAt, offsetMinutes, limit.kind !== 'five_hour')} 초기화` : label
    })
    .join(' · ')
}

const rankOf = (kind: string) => {
  const at = LIMIT_ORDER.indexOf(kind)

  return at < 0 ? LIMIT_ORDER.length : at
}

// ── how old the usage limits are ──
//
// The engine takes a session's usage windows from the answers that session itself gets, and nothing else: a session
// that rests keeps the number of its last answer while the others go on using the account. So the pane keeps when its
// own number was heard, takes a newer one another session on this computer wrote down, and says the age of an old one.

// A number heard this long ago or less is drawn as it is; an older one says when it was heard.
export const USAGE_FRESH_MS = 10 * 60_000
// The time of a number that stays the same moves on in steps of this much, so a long turn does not write each call.
const USAGE_STEP_MS = 5 * 60_000

// key: the reading itself; at: when an answer last said it (null: from before this pane looked, nobody knows when).
export type UsageHeard = { key: string; at: number | null }
export type SharedUsage = { at: number; limits: UsageLimit[] }

const usageKey = (limits: readonly UsageLimit[]) => limits.map(one => `${one.kind}:${one.percentUsed}:${one.resetsAt ?? ''}`).join('|')

// When this session's reading was heard. A reading that changed came just now; the same one is as new as the
// session's last answer (repliedAt). One already there at the first look of a session that began a while ago has no known time.
export const heardUsage = (was: UsageHeard | null, limits: readonly UsageLimit[], facts: { now: number; startedAt?: number; repliedAt?: number | null }): UsageHeard => {
  const key = usageKey(limits)
  const replied = facts.repliedAt ?? null
  if (was && was.key === key) return replied !== null && (was.at === null || replied - was.at >= USAGE_STEP_MS) ? { key, at: replied } : was
  if (!was && replied === null && key !== '' && facts.startedAt !== undefined && facts.now - facts.startedAt > USAGE_FRESH_MS) return { key, at: null }

  return { key, at: facts.now }
}

// What the store keeps of another session's reading; null for anything of another shape.
export const sharedUsageOf = (value: unknown): SharedUsage | null => {
  if (!isRecord(value) || typeof value.at !== 'number' || !Array.isArray(value.limits)) return null
  const limits = value.limits.filter((one): one is UsageLimit => isRecord(one) && typeof one.kind === 'string' && typeof one.percentUsed === 'number' && (one.resetsAt === undefined || typeof one.resetsAt === 'string'))

  return { at: value.at, limits }
}

// The same window of the same account: one kind, resetting at one moment.
const isSameWindow = (a: UsageLimit, b: UsageLimit) => a.kind === b.kind && !!a.resetsAt && !!b.resetsAt && Math.abs(Date.parse(a.resetsAt) - Date.parse(b.resetsAt)) < 60_000

// The reading to draw and when it was heard: the session's own, or a newer one another session wrote down — only
// when a window of both is the same one, so another account's number (or an API key's none) is never drawn. A window
// only fills up, so against an own reading of unknown age the fuller one is the newer.
export const usageToShow = (own: readonly UsageLimit[], heard: UsageHeard, shared: SharedUsage | null, now: number): { limits: readonly UsageLimit[]; at: number | null } => {
  const pairs = own.flatMap(one => (shared?.limits ?? []).filter(other => isSameWindow(one, other)).map(other => ({ one, other })))
  const isNewer = shared !== null && pairs.length > 0 && (heard.at === null ? pairs.every(({ one, other }) => other.percentUsed >= one.percentUsed) : shared.at > heard.at)

  return isNewer ? { limits: shared.limits.filter(one => !one.resetsAt || Date.parse(one.resetsAt) > now), at: shared.at } : { limits: own, at: heard.at }
}

// Whether this session's reading is worth writing down for the others: newer than the kept one, and another number
// or the same one a while later.
export const isUsageToShare = (own: readonly UsageLimit[], heard: UsageHeard, shared: SharedUsage | null): boolean =>
  own.length > 0 && heard.at !== null && (shared === null || (heard.at > shared.at && (usageKey(own) !== usageKey(shared.limits) || heard.at - shared.at >= USAGE_STEP_MS)))

// The words beside an old number ('' for a new one): '35분 전 확인', or '이전 값' when nobody knows when it was heard.
export const usageAge = (at: number | null, now: number): string => {
  if (at === null) return '이전 값'
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < USAGE_FRESH_MS / 60_000) return ''
  if (minutes < 60) return `${minutes}분 전 확인`
  const hours = Math.floor(minutes / 60)

  return hours < 48 ? `${hours}시간 전 확인` : `${Math.floor(hours / 24)}일 전 확인`
}

// Each window over the line is announced once until it resets: its kind and reset time are its name.
export const usageAlerts = (
  limits: readonly UsageLimit[],
  alerted: readonly string[],
  offsetMinutes: number,
  threshold = 90,
): { texts: string[]; alerted: string[] } => {
  const due = limits.filter(limit => limit.percentUsed >= threshold && !alerted.includes(`${limit.kind}:${limit.resetsAt ?? ''}`))

  return {
    texts: due.map(
      limit =>
        `${LIMIT_LABEL[limit.kind] ?? limit.kind} 사용 한도 ${percentOf(limit)}${limit.resetsAt ? ` — ${formatReset(limit.resetsAt, offsetMinutes, limit.kind !== 'five_hour')} 초기화` : ''}`,
    ),
    alerted: [...alerted, ...due.map(limit => `${limit.kind}:${limit.resetsAt ?? ''}`)].slice(-20),
  }
}

export const formatDuration = (ms: number) => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}초`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}분 ${seconds % 60}초`

  return `${Math.floor(minutes / 60)}시간 ${minutes % 60}분`
}

export const NODE_COLOR: Record<StageState, string> = { done: '#3fb950', doing: '#e3b341', blocked: '#f85149', waiting: '#6e7681', yourTurn: '#a371f7', unsure: '#8b949e', review: '#58a6ff' }

// ── the line from one step to the next ──

// The colour of the line that leaves a step: green after a finished step, grey after any other. In the moving
// flow the line is solid along its whole length, so the piece a step's picture draws and the piece that stretches
// beside it read as one. (The still picture of before the moving flow keeps its dashes: it is not changed.)
export const lineColorOf = (state: StageState): string => (state === 'done' ? NODE_COLOR.done : NODE_COLOR.waiting)

// A Box counts its width in cells. In the desktop pane a cell is the width of the digit 0 in its text: about
// 8.6 px (measured on a capture of the real pane, 2026-11-28). cellsOf: a width in pixels as cells.
const CELL_PX = 8.6

export const cellsOf = (px: number): number => Math.round((px / CELL_PX) * 100) / 100

// How thick the line is: in a picture's pixels, and — for the piece a Box draws — in cells.
const RAIL_STROKE = 2.5
export const RAIL_CELLS = cellsOf(RAIL_STROKE)

// The line inside one step's picture of the moving flow: the piece that comes down into the node from the step
// before (none for the first step) and the piece that goes on to the picture's bottom edge (none for the last
// step). Each stops a pixel short of the node's rim. The piece from above takes the colour of the step it comes from.
const railLines =(x: number, y: number, height: number, state: StageState, next: StageState | null, prev: StageState | null): string => {
  const piece = (from: number, to: number, color: string) => `<line x1="${x}" y1="${from}" x2="${x}" y2="${to}" stroke="${color}" stroke-width="${RAIL_STROKE}"/>`

  return `${prev === null ? '' : piece(0, y - 9, lineColorOf(prev))}${next === null ? '' : piece(y + 9, height, lineColorOf(state))}`
}

// The top of the line beside what hangs under a step (two jobs side by side, a join's record): a short picture as
// wide as the step pictures, so the line that stretches under it stands exactly under theirs. Without a colour it
// draws no line (nothing follows the step) and only keeps the width.
export const RAIL_PIECE_HEIGHT = 2

export const railPieceSvg = (width: number, color: string | null, height = RAIL_PIECE_HEIGHT): string => {
  const x = width / 2
  const line = color === null ? '' : `<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="${color}" stroke-width="${RAIL_STROKE}"/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${line}</svg>`
}

// One step's node as a small picture: a traffic-light circle, and below it the line to the next step
// (solid after a finished step, dashed after any other; none after the last).
export const nodeIconSvg = (state: StageState, next: StageState | null, height = 44) => {
  const color = NODE_COLOR[state]
  const fill = state === 'waiting' ? 'none' : color
  const ring = state === 'doing' || state === 'blocked' || state === 'yourTurn' ? `<circle cx="11" cy="11" r="10" fill="none" stroke="${color}" stroke-width="1.5" opacity="0.5"/>` : ''
  const line =
    next === null
      ? ''
      : `<line x1="11" y1="20" x2="11" y2="${height}" stroke="${state === 'done' ? NODE_COLOR.done : NODE_COLOR.waiting}" stroke-width="2.5"${state === 'done' ? '' : ' stroke-dasharray="3 3"'}/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="${height}" viewBox="0 0 22 ${height}">${line}${ring}<circle cx="11" cy="11" r="7" fill="${fill}" stroke="${color}" stroke-width="2"/></svg>`
}

// ── the moving flow: one movement per meaning ──

// Whether the step pictures move now: the switch is on and it is not the person's turn. While the person is
// awaited nothing moves, so a still pane says "your move".
export const motionOf = (isOn: boolean, turn: TurnState): boolean => isOn && turn !== 'yourTurn'

// The step of a plan that finished within `windowMs` before `at`: the one that finished last, or null.
// A step whose newest signal is not "done" (it went back to work) has not just finished.
export const justDoneOf = (signals: readonly StepSignal[], plan: string, at: number, windowMs = 5000): number | null => {
  const newest = new Map<number, StepSignal>()
  for (const signal of signals) if (signal.plan === plan) newest.set(signal.step, signal)
  const fresh = [...newest.values()].filter(signal => signal.state === 'done' && at >= signal.at && at - signal.at <= windowMs)
  if (fresh.length === 0) return null

  return fresh.reduce((last, signal) => (signal.at >= last.at ? signal : last)).step
}

// The width every picture of the moving flow is drawn at, and how far down its node sits: room for the ring to
// spread around the node without being cut at the picture's edge.
export const MOTION_WIDTH = 32
const MOTION_NODE_Y = 14

// Whether a step's picture has something that moves: a step in progress (its ring spreads), or a step that has
// just finished and has a next step (a light runs down the line to it, once).
export const hasMotion = (state: StageState, next: StageState | null, isJustDone: boolean): boolean =>
  state === 'doing' || (state === 'done' && isJustDone && next !== null)

// One step's node for the moving flow: the still picture's node and line on the wider canvas, and over them the
// one movement that says what the step is doing. The movement is CSS: a move of position written as SMIL was not
// drawn in the real pane (2026-11-27), and CSS is turned off by a device that asks for less motion.
// A picture with nothing to move holds no animation at all, so it can be drawn as a plain image.
// isMoving false: nothing moves now (the person's turn) — every step, one in progress too, is the still picture on
// the same canvas, with the ring the still picture of before gives a step in progress.
export const nodeMotionSvg = (state: StageState, next: StageState | null, isJustDone: boolean, height = 44, isMoving = true, prev: StageState | null = null): string => {
  const color = NODE_COLOR[state]
  const x = MOTION_WIDTH / 2
  const y = MOTION_NODE_Y
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${MOTION_WIDTH}" height="${height}" viewBox="0 0 ${MOTION_WIDTH} ${height}">`
  const line = railLines(x, y, height, state, next, prev)
  const node = `<circle cx="${x}" cy="${y}" r="7" fill="${state === 'waiting' ? 'none' : color}" stroke="${color}" stroke-width="2"/>`
  if (!isMoving || !hasMotion(state, next, isJustDone)) {
    const ring =
      state === 'doing' || state === 'blocked' || state === 'yourTurn' ? `<circle cx="${x}" cy="${y}" r="10" fill="none" stroke="${color}" stroke-width="1.5" opacity="0.5"/>` : ''

    return `${open}${line}${ring}${node}</svg>`
  }
  if (state === 'doing') {
    const style =
      '<style>@keyframes spread{from{transform:scale(1);opacity:.8}to{transform:scale(2);opacity:0}}.spread{transform-box:fill-box;transform-origin:center;animation:spread 1.6s ease-out infinite}@media (prefers-reduced-motion:reduce){.spread{animation:none;transform:scale(1.4);opacity:.5}}</style>'

    return `${open}${style}${line}<circle class="spread" cx="${x}" cy="${y}" r="7" fill="none" stroke="${color}" stroke-width="2"/>${node}</svg>`
  }
  const style = `<style>@keyframes run{from{transform:translateY(0);opacity:1}to{transform:translateY(${height - y}px);opacity:0}}.run{animation:run .9s ease-in 1 forwards}@media (prefers-reduced-motion:reduce){.run{animation:none;opacity:0}}</style>`

  // The light is paler than the green line it runs down, inside a soft green halo: a green dot on that line is not seen.
  const light = `<g class="run"><circle cx="${x}" cy="${y}" r="6" fill="${NODE_COLOR.done}" opacity="0.4"/><circle cx="${x}" cy="${y}" r="3" fill="#dafbe1"/></g>`

  return `${open}${style}${line}${node}${light}</svg>`
}

// One step's picture as the pane draws it: its source, the width it is drawn at, and whether it needs the frame
// that lets a picture move (only a picture with something moving in it does).
// Switch off: the still picture of before the moving flow, to the letter. Switch on: the moving flow's picture at
// one width whether anything moves now or not, so the names beside the pictures do not jump when the turn
// changes hands.
export type StepPicture = { source: string; width: number; isInteractive: boolean }

export const stepPictureOf = (isOn: boolean, isMoving: boolean, state: StageState, next: StageState | null, isJustDone: boolean, prev: StageState | null = null): StepPicture =>
  isOn
    ? { source: nodeMotionSvg(state, next, isJustDone, 44, isMoving, prev), width: MOTION_WIDTH, isInteractive: isMoving && hasMotion(state, next, isJustDone) }
    : { source: nodeIconSvg(state, next), width: 22, isInteractive: false }

// The desktop pane's text line is 20 px tall (the app's body text: read from its drawing rules and measured on a
// capture of the real pane, 2026-11-28), and a Box counts its vertical spacing in halves of that line.
const TEXT_LINE_PX = 20
// The most px a picture may say it is wide or high: past it the engine refuses the whole pane, not the picture alone.
export const SVG_MAX_PX = 4096
export const svgPx = (px: number): number => Math.min(SVG_MAX_PX, Math.max(1, px))
// px as whole lines of the pane, the measure a box's top takes.
export const linesOfPx = (px: number): number => Math.round(px / TEXT_LINE_PX)

// The space over a step's title, in a Box's vertical units, that puts the middle of the title's line level with
// the step's node in the moving flow: its node sits lower in its picture than half a text line. With the switch
// off there is none: the still picture's node is within a pixel of the title's line, and that layout stays as it
// was before the moving flow (the plan's promise for a pane with the switch off).
export const titlePadOf = (isOn: boolean): number => (isOn ? (MOTION_NODE_Y - TEXT_LINE_PX / 2) / (TEXT_LINE_PX / 2) : 0)

// The plan's status in plain words, read together with its steps so the two never disagree.
// A paused plan names the plan it waits for (its title, given by the caller) when there is one.
export const statusWords = (status: string, stages: readonly Stage[], waitsFor = '') => {
  const isAllDone = stages.length > 0 && stages.every(stage => stage.state === 'done')
  if (status === 'paused') return waitsFor ? `보류 · ${waitsFor} 끝나면 재개` : '보류'
  if (status === 'archived') return '보관됨'
  if (status === 'done') return stages.some(stage => stage.state === 'review') ? LOOK_WORDS : '끝남'
  if (status === 'planned') return '시작 전'
  if (status === 'testing') return isAllDone ? '단계 끝 · 시험 확인 중' : '시험 중'
  if (status === 'in_progress') return isAllDone ? '단계 끝 · 마무리 중' : '만드는 중'

  return status
}

export type NextAction = { text: string; command: string | null }

// What the person can do next, and the command for it when there is one.
export const nextAction = (slug: string, status: string, stages: readonly Stage[], blocks: readonly Block[], turn: TurnState = 'working'): NextAction => {
  const isAllDone = stages.length > 0 && stages.every(stage => stage.state === 'done')
  if (blocks.some(block => block.kind === 'stopped')) return { text: '멈췄어요 — 대화창에서 다시 시키기', command: null }
  if (blocks.some(block => block.kind === 'permit')) return { text: 'Claude가 허락을 기다려요 — 대화창에서 허락하기', command: null }
  if (blocks.some(block => block.kind === 'waiting')) return { text: 'Claude가 묻고 있어요 — 대화창에서 답하기', command: null }
  if (blocks.some(block => block.kind === 'test')) return { text: '시험 실패 — 고쳐서 다시 시험하기', command: `/scv:work ${slug}` }
  if (status === 'done' && stages.some(stage => stage.state === 'review')) return { text: '결과를 보고 대화창에서 맞는지, 고칠 것이 있는지 말하기', command: null }
  if (status === 'archived' || status === 'done') return { text: '끝난 계획 — 할 일 없음', command: null }
  if (status === 'paused') return { text: '보류 중 — 먼저 할 계획이 끝나면 이어서 함', command: null }
  if (status === 'planned') return { text: '시작하기', command: `/scv:work ${slug}` }
  if (isAllDone) return { text: '모든 단계 끝 — 보관하기', command: `/scv:work ${slug} --archive` }
  if (stages.some(stage => stage.state === 'yourTurn')) return { text: '사용자 차례 — 대화창에서 이어서 하라고 말해 주세요', command: null }
  if (turn === 'background') return { text: '배경 작업을 기다리는 중 — 끝나면 스스로 이어집니다', command: null }

  return { text: '진행 중 — 기다리면 됩니다', command: null }
}

// Step numbers in plain words: three or more in a row become a range ('2 · 4~6').
export const stepRanges = (steps: readonly number[]): string => {
  const runs = [...steps]
    .sort((a, b) => a - b)
    .reduce<number[][]>((found, step) => {
      const last = found[found.length - 1]

      return last && step === (last[last.length - 1] ?? step) + 1 ? [...found.slice(0, -1), [...last, step]] : [...found, [step]]
    }, [])

  return runs.flatMap(run => (run.length >= 3 ? [`${run[0]}~${run[run.length - 1]}`] : run.map(String))).join(' · ')
}

const ACTIVE_STATES = ['blocked', 'yourTurn', 'doing'] as const
const ACTIVE_WORD: Record<(typeof ACTIVE_STATES)[number], string> = { blocked: '막힘', yourTurn: '사용자 차례', doing: '진행 중' }

// The steps the work stands on, by state — blocked first, then the person's turn, then in progress — each with its
// step numbers; a state no step is in is left out. Steps worked on at the same time are all here.
export const activeSteps = (stages: readonly Stage[]): { state: (typeof ACTIVE_STATES)[number]; steps: number[] }[] =>
  ACTIVE_STATES.map(state => ({ state, steps: stages.flatMap((stage, i) => (stage.state === state ? [i + 1] : [])) })).filter(group => group.steps.length > 0)

// The one line at the top: where the work stands, whether anything is stuck, and the time left.
// held[i]: step i + 1 stands still because its plan waits for another — said as on hold, not as active.
export const headline = (stages: readonly Stage[], blocks: readonly Block[], eta: ReturnType<typeof estimateEta>, format: (ms: number) => string, held: readonly boolean[] = [], isLook = false) => {
  if (isLook) return LOOK_WORDS
  const active = activeSteps(stages.map((stage, i) => (held[i] === true ? { ...stage, state: 'waiting' as const } : stage)))
  const still = stages.flatMap((_, i) => (held[i] === true ? [i + 1] : []))
  const done = stages.filter(stage => stage.state === 'done').length
  const parts = [...active.map(group => `${stepRanges(group.steps)}단계 ${ACTIVE_WORD[group.state]}`), ...(still.length > 0 ? [`${stepRanges(still)}단계 멈춤`] : [])]
  const where =
    parts.length > 0
      ? parts.join(' · ')
      : stages.length > 0 && done === stages.length
        ? '모든 단계 끝'
        : '시작 전'
  const stuck = blocks.length > 0 ? `막힘 ${blocks.length}` : '막힘 없음'
  const left = eta.kind === 'estimate' ? `약 ${format(eta.ms)} 남음(추정)` : eta.kind === 'done' ? '남은 단계 없음' : '남은 시간 추정 불가'

  return `${where} · ${stuck} · ${left}`
}

export const barColor = (stages: readonly Stage[], blocks: readonly Block[]) =>
  blocks.length > 0 || stages.some(stage => stage.state === 'blocked')
    ? NODE_COLOR.blocked
    : stages.length > 0 && stages.every(stage => stage.state === 'done')
      ? NODE_COLOR.done
      : stages.some(stage => stage.state === 'yourTurn')
        ? NODE_COLOR.yourTurn
        : NODE_COLOR.doing

// ── mirror: another session's pane fed by this one ──────────────────────────
// A Remote Control viewer cannot draw a pane, so a session the viewer's own app runs (a 'viewer session') asks the
// working session for its state and draws that. The messages go between sessions and never reach either model.

export const MIRROR_MARK = 'SCV-MIRROR'

// What a viewer's press asks the working session to do on its own side, with the same functions its own buttons
// call. A message names what to do and with which values, never a command: the working session works every command
// out from its own state. fill: the plan's next command into its prompt box. askMode · lightSwitch · lightMark ·
// compactSwitch · compactMark (tokens null: the saved mark forgotten): the value to end at (so one delivered twice
// changes nothing more). gearPress: a press on a gear's run button
// (canType: the viewer's surface draws a field). gearSubmit: the values block's run, with what was picked and typed
// in the viewer. gearConfirm: the answer before a step that reaches outside. branchList: the branch list open or
// folded. wordsSave: a dictionary entry (was: the entry being edited, by its key). wordsRemove: one entry gone.
// gearGoOn: the question of a stopped run opened under its gear (nothing runs by it). gearDrop: a stopped run
// thrown away, by its token. gearRemove: one gear gone (asked about in the viewer first). orderMode · orderNames: how
// the plugins' hooks run, and every name shown in the order to end at. power: SCV itself, on or off in that project.
export type MirrorAct =
  | { do: 'fill'; slug: string }
  | { do: 'askMode'; to: AskMode }
  | { do: 'lightSwitch'; isOn: boolean }
  | { do: 'lightMark'; percent: number }
  | { do: 'compactSwitch'; isOn: boolean }
  | { do: 'compactMark'; tokens: number | null }
  | { do: 'gearPress'; name: string; canType: boolean }
  | { do: 'gearSubmit'; name: string; values: Record<string, string>; input: string }
  | { do: 'gearConfirm'; name: string; isYes: boolean }
  | { do: 'gearStop'; name: string }
  | { do: 'gearGoOn'; token: string }
  | { do: 'gearDrop'; token: string }
  | { do: 'gearRemove'; name: string }
  | { do: 'branchList'; isOpen: boolean }
  | { do: 'branchPick'; to: string }
  | { do: 'wordsSave'; avoid: string; use: string; forms: string; was: string | null }
  | { do: 'wordsRemove'; avoid: string }
  | { do: 'lang'; to: string }
  | { do: 'galleryOpen' }
  | { do: 'variants'; to: 'on' | 'off' | number }
  | { do: 'gearAsk'; name: string; to: 'ask' | 'none' }
  | { do: 'version'; press: 'check' | 'update' | 'reload' }
  | { do: 'reviewMode'; to: ReviewMode }
  | { do: 'orderMode'; to: OrderMode }
  | { do: 'orderNames'; names: string[] }
  | { do: 'power'; to: PowerWord }

// The acts a working session of this version takes; it says so in its state (`acts`). A viewer shows its controls
// only for a host that says at least MIRROR_ACTS_MIN (1 would be the fill act alone — a host that takes only that
// one says nothing), the language row's only for one that says at least MIRROR_ACTS_LANG, and those of a stopped
// run and of a gear's removal (이어가기 · 버리기 · 지우기) only for one that says at least MIRROR_ACTS_RUNS, and the
// gallery card's button that asks it to publish the page (galleryOpen) only for one that says at least
// MIRROR_ACTS_GALLERY, and the buttons of the compaction row (compactSwitch · compactMark) only for one that says at
// least MIRROR_ACTS_COMPACT.
// The variants buttons, a gear's confirmation switch and the version row with its two buttons (variants · gearAsk ·
// version) only for one that says at least MIRROR_ACTS_SWITCHES, and the three buttons of the review row (reviewMode)
// only for one that says at least MIRROR_ACTS_REVIEW, and those of the plugins' order and of SCV's own switch
// (orderMode · orderNames · power) only for one that says at least MIRROR_ACTS_ORDER.
export const MIRROR_ACTS = 9
export const MIRROR_ACTS_MIN = 2
export const MIRROR_ACTS_LANG = 3
export const MIRROR_ACTS_RUNS = 4
export const MIRROR_ACTS_GALLERY = 5
export const MIRROR_ACTS_COMPACT = 6
export const MIRROR_ACTS_SWITCHES = 7
export const MIRROR_ACTS_REVIEW = 8
export const MIRROR_ACTS_ORDER = 9

export type MirrorMessage =
  | { kind: 'hello'; address: string }
  | { kind: 'bye'; address: string }
  | { kind: 'state'; body: string }
  | { kind: 'act'; address: string; act: MirrorAct }

const escapeTags = (body: string) => body.replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')

// The state travels as JSON inside the delivery's envelope; <, > and & are escaped so the envelope's own tags stay whole.
export const mirrorText = (message: MirrorMessage) =>
  message.kind === 'state'
    ? `${MIRROR_MARK} STATE ${escapeTags(message.body)}`
    : message.kind === 'act'
      ? `${MIRROR_MARK} ACT ${message.address} ${escapeTags(JSON.stringify(message.act))}`
      : `${MIRROR_MARK} ${message.kind.toUpperCase()} ${message.address}`

const ACT_VALUE_MAX = 2000
const ACT_INPUT_MAX = 64 * 1024
const ACT_VALUES_MAX = 32
// a branch name as git prints it: one word, no control character, never an option
const BRANCH_NAME = /^(?!-)[^\s\u0000-\u001f\u007f]{1,255}$/
// the plugins' names in an order: at most this many, each one a word as short as a branch name
const ORDER_NAMES_MAX = 64

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

// The values a viewer set for a gear: argument names of the shape SCV gives them, each with a text (no NUL — a value
// becomes the value part of one command word).
const actValues = (value: unknown): Record<string, string> | null => {
  if (!isRecord(value)) return null
  const entries = Object.entries(value)
  if (entries.length > ACT_VALUES_MAX) return null
  const isFine = entries.every(([name, text]) => ARG_NAME.test(name) && typeof text === 'string' && text.length <= ACT_VALUE_MAX && !text.includes('\u0000'))

  return isFine ? Object.fromEntries(entries as [string, string][]) : null
}

// An act this version knows with every field of the shape it must have, else null: an unknown act, a missing or
// mistyped field, a name that is not a gear's, a word that could not be a dictionary entry — all dropped. The fields
// are copied one by one, so nothing else a message carried goes on.
export const parseAct = (json: string): MirrorAct | null => {
  let act: unknown
  try {
    act = JSON.parse(json)
  } catch {
    return null
  }
  if (!isRecord(act)) return null
  const gear = typeof act.name === 'string' && GEAR_NAME.test(act.name) ? act.name : null
  switch (act.do) {
    case 'fill':
      return typeof act.slug === 'string' && act.slug ? { do: 'fill', slug: act.slug } : null
    case 'askMode':
      return act.to === 'all' || act.to === 'ends' ? { do: 'askMode', to: act.to } : null
    case 'lightSwitch':
      return typeof act.isOn === 'boolean' ? { do: 'lightSwitch', isOn: act.isOn } : null
    case 'lightMark':
      return typeof act.percent === 'number' && Number.isFinite(act.percent) && act.percent >= LIGHT_MIN && act.percent <= LIGHT_MAX
        ? { do: 'lightMark', percent: act.percent }
        : null
    case 'compactSwitch':
      return typeof act.isOn === 'boolean' ? { do: 'compactSwitch', isOn: act.isOn } : null
    case 'compactMark':
      return act.tokens === null || (typeof act.tokens === 'number' && Number.isInteger(act.tokens) && act.tokens >= COMPACT_MIN && act.tokens <= COMPACT_ACT_MAX)
        ? { do: 'compactMark', tokens: act.tokens }
        : null
    case 'gearPress':
      return gear && typeof act.canType === 'boolean' ? { do: 'gearPress', name: gear, canType: act.canType } : null
    case 'gearSubmit': {
      const values = actValues(act.values)

      return gear && values && typeof act.input === 'string' && act.input.length <= ACT_INPUT_MAX && !act.input.includes('\u0000')
        ? { do: 'gearSubmit', name: gear, values, input: act.input }
        : null
    }
    case 'gearConfirm':
      return gear && typeof act.isYes === 'boolean' ? { do: 'gearConfirm', name: gear, isYes: act.isYes } : null
    case 'gearStop':
      return gear ? { do: 'gearStop', name: gear } : null
    case 'gearGoOn':
      return typeof act.token === 'string' && RUN_TOKEN.test(act.token) ? { do: 'gearGoOn', token: act.token } : null
    case 'gearDrop':
      return typeof act.token === 'string' && RUN_TOKEN.test(act.token) ? { do: 'gearDrop', token: act.token } : null
    case 'gearRemove':
      return gear ? { do: 'gearRemove', name: gear } : null
    case 'branchList':
      return typeof act.isOpen === 'boolean' ? { do: 'branchList', isOpen: act.isOpen } : null
    case 'branchPick':
      return typeof act.to === 'string' && BRANCH_NAME.test(act.to) ? { do: 'branchPick', to: act.to } : null
    case 'wordsSave': {
      const checked = checkWord({ avoid: act.avoid, use: act.use, forms: act.forms })
      const was = act.was === null || act.was === undefined ? null : typeof act.was === 'string' && isWordText(act.was) ? act.was : undefined

      return checked.isOk && was !== undefined ? { do: 'wordsSave', ...checked.word, was } : null
    }
    case 'wordsRemove':
      return typeof act.avoid === 'string' && isWordText(act.avoid) ? { do: 'wordsRemove', avoid: act.avoid } : null
    case 'lang':
      return typeof act.to === 'string' && cleanLang(act.to) === act.to ? { do: 'lang', to: act.to } : null
    case 'galleryOpen':
      return { do: 'galleryOpen' }
    case 'variants':
      if (act.to === 'on' || act.to === 'off') return { do: 'variants', to: act.to }

      return typeof act.to === 'number' && Number.isInteger(act.to) && act.to >= VARIANT_MIN && act.to <= VARIANT_MAX ? { do: 'variants', to: act.to } : null
    case 'gearAsk':
      return gear && (act.to === 'ask' || act.to === 'none') ? { do: 'gearAsk', name: gear, to: act.to } : null
    case 'version':
      return act.press === 'check' || act.press === 'update' || act.press === 'reload' ? { do: 'version', press: act.press } : null
    case 'reviewMode':
      return isReviewMode(act.to) ? { do: 'reviewMode', to: act.to } : null
    case 'orderMode':
      return act.to === 'together' || act.to === 'line' ? { do: 'orderMode', to: act.to } : null
    case 'orderNames': {
      const names = Array.isArray(act.names) ? act.names.filter((one): one is string => typeof one === 'string' && BRANCH_NAME.test(one)) : []

      return Array.isArray(act.names) && names.length > 0 && names.length === act.names.length && names.length <= ORDER_NAMES_MAX && new Set(names).size === names.length ? { do: 'orderNames', names } : null
    }
    case 'power':
      return act.to === 'on' || act.to === 'off' ? { do: 'power', to: act.to } : null
    default:
      return null
  }
}

// A delivery that carries the mark of an act but none this version takes (a newer viewer's, a broken one): it is
// taken off the conversation like any mirror message, and nothing is done.
export const isActText = (text: string) => new RegExp(`${MIRROR_MARK} ACT \\S+ \\{`).test(text)

// What the working session writes in its own pane after an act from a mirror: what was pressed there, in plain words
// (language: the one a count of tokens is written in).
export const actLabel = (act: MirrorAct, language: string | null = null): string => {
  switch (act.do) {
    case 'fill':
      return `입력창에 다음 명령 넣기 — ${act.slug}`
    case 'askMode':
      return `묻기 방식 → ${askModeView(act.to).name}`
    case 'lightSwitch':
      return `컨텍스트 초기화 → ${act.isOn ? '켬' : '끔'}`
    case 'lightMark':
      return `초기화 기준 → ${moveLight(DEFAULT_LIGHT, act.percent).percent}%`
    case 'compactSwitch':
      return `컨텍스트 압축 → ${act.isOn ? '켬' : '끔'}`
    case 'compactMark':
      return act.tokens === null ? '압축 기준 → 기본값' : `압축 기준 → ${tokensWord(act.tokens, language)} 토큰`
    case 'gearPress':
      return `기어 실행 — ${act.name}`
    case 'gearSubmit':
      return `기어 값 정해 실행 — ${act.name}`
    case 'gearConfirm':
      return `기어 확인 — ${act.name}: ${act.isYes ? '실행' : '취소'}`
    case 'gearStop':
      return `기어 멈춤 — ${act.name}`
    case 'gearGoOn':
      return `멈춘 기어 실행 이어가기 — ${act.token}`
    case 'gearDrop':
      return `멈춘 기어 실행 버리기 — ${act.token}`
    case 'gearRemove':
      return `기어 지우기 — ${act.name}`
    case 'branchList':
      return `브랜치 목록 ${act.isOpen ? '열기' : '접기'}`
    case 'branchPick':
      return `브랜치 → ${act.to}`
    case 'wordsSave':
      return `낱말 저장 — ${act.avoid} → ${act.use}`
    case 'wordsRemove':
      return `낱말 지우기 — ${act.avoid}`
    case 'lang':
      return `언어 → ${langChoice(act.to).name}`
    case 'galleryOpen':
      return '갤러리 페이지 올리기'
    case 'variants':
      return typeof act.to === 'number' ? `시안 개수 → ${act.to}개` : `시안 고르기 → ${act.to === 'on' ? '켬' : '끔'}`
    case 'gearAsk':
      return `기어 묻기 → ${act.to === 'ask' ? '켬' : '끔'} — ${act.name}`
    case 'version':
      return act.press === 'check' ? '버전 — 새 판 확인' : act.press === 'update' ? '버전 — 업데이트' : '버전 — 새로고침'
    case 'reviewMode':
      return `검토 자료 → ${reviewModeRow(JSON.stringify({ [REVIEW_KEY]: act.to })).label}`
    case 'orderMode':
      return `플러그인 돌리는 방법 → ${act.to === 'line' ? '순서대로' : '함께'}`
    case 'orderNames':
      return '플러그인 순서 바꾸기'
    case 'power':
      return `SCV → ${act.to === 'on' ? '켬' : '끔'}`
  }
}

// A delivery that carries a mirror message, else null; the envelope around it (a cross-session tag) is left out.
export const parseMirror = (text: string): MirrorMessage | null => {
  const found = text.match(new RegExp(`${MIRROR_MARK} (HELLO|BYE|STATE|ACT) ([^\\n]*)`))
  if (!found?.[1] || !found[2]) return null
  const body = found[2].trim()
  if (found[1] === 'STATE') return { kind: 'state', body }

  if (!body) return null
  if (found[1] === 'ACT') {
    const gap = body.indexOf(' ')
    const act = gap > 0 ? parseAct(body.slice(gap + 1)) : null

    return act ? { kind: 'act', address: body.slice(0, gap), act } : null
  }

  return found[1] === 'HELLO' ? { kind: 'hello', address: body } : { kind: 'bye', address: body }
}

// Whether the working session sends its state to a viewer now: only when it changed, and not sooner than `gap` after
// the last send — each send is a row in the viewer's app, so an idle session sends none and a busy one a few a minute.
export const isMirrorDue = (last: { sent: string; at: number }, body: string, at: number, gap: number) =>
  body !== last.sent && (last.at === 0 || at - last.at >= gap)

// Whether a viewer asks again by itself: only while no state has come yet and its own address is no longer the
// one it gave (Remote Control written down late). It never asks again just because nothing came for a while —
// each ask is a row in the working session's conversation.
export const isMirrorAskDue = (mirrored: { at: number; from?: string }, ownAddress: string) => !mirrored.at && ownAddress !== mirrored.from

const MIRROR_QUIET_MS = 10 * 60_000

// The mirror line: whose pane this is and how long ago its state came; quiet for over ten minutes, it says so
// (the working session rests, or the link is gone — the pane cannot tell which).
export const mirrorLineText = (input: { host: string; name?: string | null; receivedAt: number; at: number; formatDuration: (ms: number) => string }) => {
  const since = Math.max(0, input.at - input.receivedAt)
  const heard = input.receivedAt ? `${input.formatDuration(since)} 전 받음` : '상태를 기다리는 중'
  const quiet = input.receivedAt && since > MIRROR_QUIET_MS ? ' · 10분 넘게 소식 없음(쉬는 중이거나 끊김)' : ''

  return `거울: ${hostLabel(input.host, input.name)} · ${heard}${quiet}`
}

// Whether an address the person typed is this session's own: its Remote Control id or its local id, `bridge:` or not.
export const isOwnAddress = (asked: string, own: { address: string; localId: string }) => {
  const bare = asked.trim().replace(/^bridge:/, '')

  return bare === own.address || bare === own.localId
}

// Whether an address the person typed is a session mirroring this one (one of its viewers), `bridge:` or not.
export const isViewerOf = (asked: string, viewers: Readonly<Record<string, unknown>>) =>
  Object.hasOwn(viewers, asked.trim().replace(/^bridge:/, ''))

// Where other sessions reach this one: its Remote Control id when Remote Control is on (other computers reach that),
// else its own id (this computer only). `files` is the session files' text, one JSON object per line.
export const mirrorAddress = (files: string, sessionId: string) => {
  for (const line of files.split('\n')) {
    try {
      const entry = JSON.parse(line) as { sessionId?: unknown; bridgeSessionId?: unknown }
      if (entry.sessionId === sessionId && typeof entry.bridgeSessionId === 'string') return { address: entry.bridgeSessionId, isRemote: true }
    } catch {
      // a file being written, or not one of the session files
    }
  }

  return { address: sessionId, isRemote: false }
}

// The name the app shows for this session (its sidebar title), from the same session files; null when it has none.
export const sessionName = (files: string, sessionId: string) => {
  for (const line of files.split('\n')) {
    try {
      const entry = JSON.parse(line) as { sessionId?: unknown; name?: unknown }
      if (entry.sessionId === sessionId) return typeof entry.name === 'string' && entry.name ? entry.name : null
    } catch {
      // a file being written, or not one of the session files
    }
  }

  return null
}

// How a viewer names the session it mirrors: its name and address together, or the address alone.
export const hostLabel = (host: string, name?: string | null) => (name ? `${name} (${host})` : host)

// The line a working session's pane keeps after an act from a mirror: what was pressed there, and when (the
// person's own clock) — so a line left from hours ago does not read as something that just happened.
export const fromMirrorLine = (act: MirrorAct, at: number, offsetMinutes: number, language: string | null = null) => `거울에서: ${actLabel(act, language)} · ${clockOf(at, offsetMinutes)}`

// ── now view: what is being done now, what runs in the background, what just finished ──

const JOB_ROOM = 8
const DONE_ROOM = 5
const LINE_ROOM = 120
const TAIL_ROOM = 4000
const STALE_MS = 5 * 60_000

const textOf = (input: Record<string, unknown>, key: string) => (typeof input[key] === 'string' ? (input[key] as string) : '')

// The work a tool call left running, read from the call and what it answered: a command sent to the background (asked
// for, or moved there by its time limit), a watch, or a command started in a terminal tab. null: nothing was left.
export const jobStartOf = (tool: string, input: Record<string, unknown>, ran: { result?: unknown; text?: string }, at: number): Job | null => {
  const result = (ran.result ?? {}) as Record<string, unknown>
  const said = ran.text ?? ''
  const output = (textOf(result, 'backgroundOutputPath') || (said.match(/written to:\s*(\S+)/)?.[1] ?? '')).replace(/[.,;]+$/, '')
  const title = textOf(input, 'description') || textOf(input, 'title') || shorten(textOf(input, 'command'), 60)
  const withOutput = (job: Job): Job => (output ? { ...job, output } : job)
  if (tool === 'Bash') {
    const id = textOf(result, 'backgroundTaskId') || (said.match(/running in background with ID:\s*([\w-]+)/)?.[1] ?? '')
    if (!id && input.run_in_background !== true) return null

    return withOutput({ id: id || `bash-${at}`, title: title || '명령', kind: 'command', startedAt: at, changedAt: at })
  }
  if (tool === 'Monitor') {
    const id = said.match(/ID:\s*([\w-]+)/)?.[1]

    return withOutput({ id: id ?? `watch-${at}`, title: title || '지켜보기', kind: 'watch', startedAt: at, changedAt: at })
  }
  if (tool.endsWith('run_in_terminal')) {
    const tab = textOf(result, 'tab_id') || (said.match(/"tab_id"\s*:\s*"([^"]+)"/)?.[1] ?? '')

    return { id: `tab:${tab || at}`, title: title || '터미널 명령', kind: 'terminal', startedAt: at, changedAt: at }
  }

  return null
}

export type JobEnd = { id: string | null; how: 'done' | 'failed' | 'stopped' }

// Which job ended and how, read from a task notification's text, or from a call that stops a task or a terminal tab.
// id null: the notice names no task. null: this is not an end.
export const jobEndOf = (source: { text: string } | { tool: string; input: Record<string, unknown> }): JobEnd | null => {
  if ('text' in source) {
    if (!source.text.includes('<task-notification>')) return null
    const status = source.text.match(/<status>([^<]*)<\/status>/)?.[1]?.trim() ?? 'completed'
    const code = Number(source.text.match(/exit code (\d+)/)?.[1] ?? '0')
    const how = /kill|stop|cancel/.test(status) ? 'stopped' : status === 'completed' && code === 0 ? 'done' : 'failed'

    return { id: source.text.match(/<task-id>([^<]+)<\/task-id>/)?.[1]?.trim() ?? null, how }
  }
  const { tool, input } = source
  if (tool === 'TaskStop' || tool === 'KillShell' || tool === 'KillBash') {
    const id = textOf(input, 'task_id') || textOf(input, 'shell_id')

    return id ? { id, how: 'stopped' } : null
  }
  if (tool.endsWith('stop_terminal_tab')) return textOf(input, 'tab_id') ? { id: `tab:${textOf(input, 'tab_id')}`, how: 'stopped' } : null

  return null
}

// The job an end names: by its id; a notice that names none ends the command that has run longest.
export const findJob = (board: JobBoard, id: string | null): Job | undefined =>
  id === null ? board.jobs.find(job => job.kind !== 'terminal') : board.jobs.find(job => job.id === id)

export type JobEvent =
  | { kind: 'start'; job: Job }
  | { kind: 'progress'; id: string; line: string; done?: number; total?: number; at: number }
  | { kind: 'end'; id: string | null }

// The board after a job started, said how far it is, or ended. Eight jobs are remembered; a ninth is only counted,
// and an end that names none of the eight takes one off that count.
export const applyJobEvent = (board: JobBoard, event: JobEvent): JobBoard => {
  if (event.kind === 'start') {
    if (board.jobs.some(job => job.id === event.job.id)) return { jobs: [...board.jobs], extra: board.extra }

    return board.jobs.length >= JOB_ROOM ? { jobs: [...board.jobs], extra: board.extra + 1 } : { jobs: [...board.jobs, event.job], extra: board.extra }
  }
  if (event.kind === 'progress') {
    return {
      jobs: board.jobs.map(job => {
        if (job.id !== event.id) return job
        const { done: _done, total: _total, ...rest } = job

        return { ...rest, line: event.line, changedAt: event.at, ...(event.done !== undefined && event.total !== undefined ? { done: event.done, total: event.total } : {}) }
      }),
      extra: board.extra,
    }
  }
  const ended = findJob(board, event.id)
  if (!ended) return { jobs: [...board.jobs], extra: Math.max(0, board.extra - 1) }

  return { jobs: board.jobs.filter(job => job.id !== ended.id), extra: board.extra }
}

// The line a finished job leaves in 'recently finished'.
export const doneLine = (job: Job, how: JobEnd['how'], at: number): DoneEntry => ({
  at,
  text: `${job.title} ${how === 'done' ? '끝' : how === 'failed' ? '실패' : '멈춤'}`,
  isOk: how === 'done',
})

// The subjects of the tasks that became completed between two task lists.
export const newlyDone = (before: readonly Task[], after: readonly Task[]): string[] =>
  after.flatMap(task => (task.status === 'completed' && before.some(one => one.id === task.id && one.subject === task.subject && one.status !== 'completed') ? [task.subject] : []))

export const applyDone = (done: readonly DoneEntry[], entry: DoneEntry): DoneEntry[] => [...done, entry].slice(-DONE_ROOM)

// The end of an output, which is all the progress line needs.
export const tailOf = (text: string) => text.slice(-TAIL_ROOM)

// The last line of an output as a person would see it: what the terminal shows after carriage returns, no colour
// codes or control characters, one line of at most 120 characters. done / total: read from '10 / 64', '[4/7]' or '45%'.
export const progressOf = (tail: string): { line: string; done?: number; total?: number } => {
  const lines = tail
    .split('\n')
    .map(raw => raw.replace(/\r+$/, '').split('\r').pop() ?? '')
    // eslint-disable-next-line no-control-regex
    .map(shown => shown.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim())
    .filter(Boolean)
  const line = shorten(lines.pop() ?? '', LINE_ROOM)
  const ratio = line.match(/(\d+)\s*\/\s*(\d+)/)
  const percent = ratio ? null : line.match(/(\d+(?:\.\d+)?)\s*%/)
  const done = ratio ? Number(ratio[1]) : percent ? Number(percent[1]) : null
  const total = ratio ? Number(ratio[2]) : percent ? 100 : null

  return done !== null && total !== null && total > 0 && done <= total ? { line, done, total } : { line }
}

// What is being done now, in one plain line, and since when. While a turn runs: the task in progress, else the plan's
// step in progress, else the tool that is running, else a default. After the turn: the jobs it left, else waiting.
export const nowLine = (input: {
  tasks: readonly Task[]
  step: { number: number; name: string } | null
  tool: Live['tool']
  jobs: readonly Job[]
  extra: number
  isWorking: boolean
  turnStartedAt: number
}): { text: string; since: number | null } => {
  if (!input.isWorking) {
    const first = input.jobs[0]
    const more = input.jobs.length - 1 + input.extra
    if (first) return { text: `뒤에서 도는 일을 기다리는 중 — ${first.title}${more > 0 ? ` 외 ${more}개` : ''}`, since: first.startedAt }

    return { text: '사용자의 말을 기다리는 중', since: null }
  }
  const task = input.tasks.find(one => one.status === 'in_progress')
  if (task) return { text: task.subject, since: task.at ?? input.turnStartedAt }
  if (input.step) return { text: `${input.step.number}단계 — ${input.step.name}`, since: input.turnStartedAt }
  if (input.tool) return { text: input.tool.target || input.tool.name, since: input.tool.startedAt }

  return { text: '결과를 읽거나 다음을 정하는 중', since: input.turnStartedAt }
}

// 'HH:MM' in the person's own clock.
const clockOf = (at: number, offsetMinutes: number) => formatReset(new Date(at).toISOString(), offsetMinutes, false)

// The three parts of the now view as lines: the now line with its start time, one row per running job (its name,
// how long it has run, its last progress line; ratio for a bar; isStale when its output has not changed for five
// minutes and nobody said it ended), and the recently finished with their times.
export const nowBlock = (input: {
  now: { text: string; since: number | null }
  board: JobBoard
  done: readonly DoneEntry[]
  at: number
  offsetMinutes: number
  formatDuration: (ms: number) => string
}): { now: string; jobs: { text: string; ratio: number | null; isStale: boolean }[]; done: string[] } => ({
  now: `${input.now.text}${input.now.since ? ` (${clockOf(input.now.since, input.offsetMinutes)}부터)` : ''}`,
  jobs: [
    ...input.board.jobs.map(job => {
      const isStale = job.output !== undefined && input.at - job.changedAt > STALE_MS
      const parts = [job.title, input.formatDuration(input.at - job.startedAt), job.line, job.kind === 'terminal' ? '터미널 탭' : '', isStale ? '끝난 듯' : '']

      return { text: parts.filter(Boolean).join(' · '), ratio: job.done !== undefined && job.total ? job.done / job.total : null, isStale }
    }),
    ...(input.board.extra > 0 ? [{ text: `외 ${input.board.extra}개`, ratio: null, isStale: false }] : []),
  ],
  done: input.done.map(entry => `${clockOf(entry.at, input.offsetMinutes)} ${entry.text}`),
})

// ── ask mode · gears (pane 0.3.0) ────────────────────────────────────────────

export type AskMode = 'all' | 'ends'

// The project's ask mode from its settings text: 'ends' only when the file says so, else 'all' (the default).
export const parseAskMode = (settingsText: string | null | undefined): AskMode => {
  if (!settingsText) return 'all'
  try {
    const value = (JSON.parse(settingsText) as Record<string, unknown>)?.SCV_ASK_MODE

    return typeof value === 'string' && value.trim().toLowerCase() === 'ends' ? 'ends' : 'all'
  } catch {
    return 'all'
  }
}

const ASK_MODE_TEXT: Record<AskMode, { name: string; meaning: string }> = {
  all: { name: '전부 묻기', meaning: '결정이 나올 때마다 선택 창으로 물음' },
  ends: { name: '처음 · 끝에만 묻기', meaning: '처음(요구 · 계획) · 끝(검증) · 되돌릴 수 없는 일만 물음. 나머지는 추천대로 하고 끝 보고에 적음' },
}

// What the ask-mode card says and what a press switches to.
export const askModeView = (mode: AskMode) => {
  const next: AskMode = mode === 'all' ? 'ends' : 'all'

  return { ...ASK_MODE_TEXT[mode], next, nextLabel: `${ASK_MODE_TEXT[next].name}로 바꾸기` }
}

// The ask-mode card as a switch sentence: 'ends' (ask only at the start and the end) reads as off, 'all' as on.
// What a press does is the same as before: it switches to `next`.
// What the pane says after the ask switch was pressed, in the switch sentence's own words.
export const askSwitchSaid = (next: AskMode) => (next === 'all' ? '결정마다 물어보기를 켬 — 다음 메시지부터' : '결정마다 물어보기를 끔 — 다음 메시지부터')

export const askSwitchView = (mode: AskMode) => ({
  line: `결정마다 물어보기  ${mode === 'all' ? '켬' : '끔'}`,
  label: mode === 'all' ? '끄기' : '켜기',
  next: (mode === 'all' ? 'ends' : 'all') as AskMode,
})

// ── variants (시안 N개 만들어 고르기) ─────────────────────────────────────────

export const VARIANT_MIN = 2
export const VARIANT_MAX = 10
export const VARIANT_DEFAULT = 3

// The project's variants switch and count from its settings text: SCV_VARIANTS is on only when it says "on";
// SCV_VARIANT_COUNT is a whole number 2–10 (above 10 reads as 10; missing or anything else reads as 3).
export const parseVariants = (settingsText: string | null | undefined): { isOn: boolean; count: number } => {
  const none = { isOn: false, count: VARIANT_DEFAULT }
  if (!settingsText) return none
  try {
    const file = JSON.parse(settingsText) as Record<string, unknown> | null
    const on = file?.SCV_VARIANTS
    const raw = file?.SCV_VARIANT_COUNT
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\s*[0-9]+\s*$/.test(raw) ? Number(raw) : Number.NaN
    const count = Number.isInteger(n) && n >= VARIANT_MIN ? Math.min(n, VARIANT_MAX) : VARIANT_DEFAULT

    return { isOn: typeof on === 'string' && on.trim().toLowerCase() === 'on', count }
  } catch {
    return none
  }
}

export type VariantsButton = { key: string; label: string; isDisabled: boolean; args: string[] }

// The variants card: its one line and its buttons. Each button carries the arguments of `variants.sh` it runs.
// canPress false (an older SCV with no variants.sh, or a viewer): the line alone.
export const variantsView = (state: { isOn: boolean; count: number }, canPress: boolean): { line: string; buttons: VariantsButton[] } => {
  const name = `시안 ${state.count}개 만들어 고르기`
  if (!state.isOn) return { line: `${name}  끔`, buttons: canPress ? [{ key: 'variants-switch', label: '켜기', isDisabled: false, args: ['on'] }] : [] }

  return {
    line: `${name}  켬 · 토큰 약 ${state.count}배`,
    buttons: canPress
      ? [
          { key: 'variants-down', label: '−', isDisabled: state.count <= VARIANT_MIN, args: ['count', String(state.count - 1)] },
          { key: 'variants-up', label: '+', isDisabled: state.count >= VARIANT_MAX, args: ['count', String(state.count + 1)] },
          { key: 'variants-switch', label: '끄기', isDisabled: false, args: ['off'] },
        ]
      : [],
  }
}

// A variants button's arguments as the act a viewer sends for it, and that act's value back as the arguments the
// working session runs: on · off · a count within the range the buttons can reach. Anything else is no act.
export const variantsAct = (args: readonly string[]): Extract<MirrorAct, { do: 'variants' }> | null => {
  const [first, second] = args
  if (args.length === 1 && (first === 'on' || first === 'off')) return { do: 'variants', to: first }
  const count = args.length === 2 && first === 'count' && /^[0-9]{1,2}$/.test(second ?? '') ? Number(second) : null

  return count !== null && count >= VARIANT_MIN && count <= VARIANT_MAX ? { do: 'variants', to: count } : null
}
export const variantsArgs = (to: 'on' | 'off' | number): string[] => (typeof to === 'number' ? ['count', String(to)] : [to])

// ── review material (검토 자료: 만들기 전 흐름 그림 · 만든 뒤 재생 화면) ─────────────

export const REVIEW_KEY = 'SCV_REVIEW_VISUAL'
export type ReviewMode = 'off' | 'flow' | 'replay'
export const REVIEW_MODES: readonly ReviewMode[] = ['off', 'flow', 'replay']
const REVIEW_TEXT: Record<ReviewMode, { label: string; note: string }> = {
  off: { label: '끔', note: '검토 자료를 만들지 않습니다.' },
  flow: { label: '흐름 그림', note: '만들기 전 흐름 그림만 꼭 만듭니다.' },
  replay: { label: '흐름 그림 + 재생', note: '만들기 전 흐름 그림과 만든 뒤 재생 화면을 둘 다 꼭 만듭니다.' },
}

// Whether a value is one of the three review modes.
export const isReviewMode = (value: unknown): value is ReviewMode => value === 'off' || value === 'flow' || value === 'replay'

// The project's review mode from its settings text: off · flow · replay. A key that is missing, a value SCV does not
// know and a text that cannot be read are all replay — the default, as SCV itself reads it.
export const reviewModeOf = (settingsText: string | null | undefined): ReviewMode => {
  if (!settingsText) return 'replay'
  try {
    const value = (JSON.parse(settingsText) as Record<string, unknown> | null)?.[REVIEW_KEY]
    const word = typeof value === 'string' ? value.trim().toLowerCase() : ''

    return isReviewMode(word) ? word : 'replay'
  } catch {
    return 'replay'
  }
}

export type ReviewButton = { key: string; to: ReviewMode; label: string; isPressed: boolean }

// The review row of the settings card: its title, the three values as buttons with the chosen one pressed, and the
// one line that says what the chosen value makes SCV do.
export const reviewModeRow = (settingsText: string | null | undefined): { title: string; mode: ReviewMode; label: string; buttons: ReviewButton[]; note: string } => {
  const mode = reviewModeOf(settingsText)

  return {
    title: '검토 자료',
    mode,
    label: REVIEW_TEXT[mode].label,
    buttons: REVIEW_MODES.map(to => ({ key: `review-${to}`, to, label: REVIEW_TEXT[to].label, isPressed: to === mode })),
    note: REVIEW_TEXT[mode].note,
  }
}

// The command that writes the review mode into the project's settings: SCV's own settings command, one key.
export const reviewSaveArgv = (core: string, to: ReviewMode): string[] => ['bash', `${core}/scripts/settings-set.sh`, `${REVIEW_KEY}=${to}`]

// One check-result line of a plan's fan-out/fan-out.rows, as core writes it: fields split by \x1f — name · approach ·
// exit code · reason · … (more fields only when present). A line with no name is skipped; exit code 0 passes.
const parseVariantRows = (rowsText: string): { isPass: boolean }[] =>
  rowsText
    .split('\n')
    .map(line => line.split('\x1f'))
    .filter(fields => (fields[0] ?? '').trim() !== '')
    .map(fields => ({ isPass: (fields[2] ?? '').trim() === '0' }))

// The line under the step flow while a plan's variants are filtered: how many, how many passed, how many failed
// the check. null when there is no result (no file, or nothing in it).
export const variantsProgress = (rowsText: string | null | undefined): { total: number; passed: number; failed: number; line: string } | null => {
  if (!rowsText) return null
  const rows = parseVariantRows(rowsText)
  if (rows.length === 0) return null
  const passed = rows.filter(row => row.isPass).length
  const failed = rows.length - passed

  return { total: rows.length, passed, failed, line: `시안 ${rows.length}개 · 통과 ${passed} · 확인 실패 ${failed}` }
}

export type Gear = { name: string; mark: string; takes: string; gives: string; does: string; args: string[]; words: string[]; isConfirmOff: boolean }

// Whether a gear's index line says its confirmation is switched off: the gear's own file carries `confirm: none`,
// and core (0.113.0+) then ends that line with a ninth column, `confirm=none`. Any other line: false.
export const gearConfirmOff = (cols: readonly string[]) => cols[8] === 'confirm=none'

// The gears of a project's gear index (a tab-separated line each: name · kind · mark · in · out · does · words · arguments).
// Teeth are left out. The mark is the strongest one in the gear's whole flow (core 0.102.0+; '-' in an older index).
export const parseGears = (indexText: string | null | undefined): Gear[] =>
  (indexText ?? '')
    .split('\n')
    .map(line => line.split('\t'))
    .filter(cols => cols[1] === 'gear' && Boolean(cols[0]))
    .map(cols => ({
      name: cols[0] ?? '',
      mark: cols[2] ?? '-',
      takes: cols[3] ?? '*',
      gives: cols[4] ?? '*',
      does: cols[5] ?? '',
      args: (cols[7] ?? '')
        .split(';')
        .map(one => one.trim())
        .filter(Boolean),
      words: (cols[6] ?? '').split(/\s+/).filter(Boolean),
      isConfirmOff: gearConfirmOff(cols),
    }))

const GEAR_TITLE_MAX = 34

// A line cut to at most max characters, the cut marked with an ellipsis.
export const cutLine = (text: string, max: number) => (text.length > max ? `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…` : text)

export type GearRow = {
  name: string
  // what the folded line says: the gear's role in plain words, cut short (its name when it has no role line)
  title: string
  does: string
  // 묻지 않음: the gear reaches outside and its confirmation is switched off — said on the folded line too
  tag: string | null
  // whether the gear has a step that reaches outside, and whether its confirmation is switched off (its switch row's facts)
  isOutward: boolean
  isConfirmOff: boolean
  // run: the pane handles the gear itself — its line's button runs it (at once, or after its values or its
  // question: runPlan's to say); null: the gear goes to the conversation, and its line's button says so
  direct: 'run' | null
}

const NO_CONFIRM_TAG = '묻지 않음'

const RUN_MARKS = new Set(['pure', 'effect', 'outward'])

// One line per gear with what its button does: the pane runs a gear marked pure, effect or outward, where the SCV
// plugin was found. A gear with a judgment step, or of an older index (no mark), goes to the conversation.
export const gearRows = (gears: readonly Gear[], hasCore: boolean): GearRow[] =>
  gears.map(gear => ({
    name: gear.name,
    title: cutLine(gear.does || gear.name, GEAR_TITLE_MAX),
    does: gear.does,
    tag: gear.mark === 'outward' && gear.isConfirmOff ? NO_CONFIRM_TAG : null,
    isOutward: gear.mark === 'outward',
    isConfirmOff: gear.mark === 'outward' && gear.isConfirmOff,
    direct: hasCore && RUN_MARKS.has(gear.mark) ? 'run' : null,
  }))

const GEAR_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/

// The command the prompt box gets: the gear alone, so Claude asks for the values it needs (core 0.102.0+).
export const gearCommand = (name: string) => (GEAR_NAME.test(name) ? `/scv:gear run ${name}` : null)

// Whether a name has the shape of a gear's (it goes into a path and a command word, so nothing else passes).
export const isGearName = (name: string) => GEAR_NAME.test(name)

// ── a gear run from the pane, with no model (pane 0.4.0) ─────────────────────

export type AskArg = { name: string; value: string; isOpen: boolean; desc: string }

// What a gear needs set before it runs: its arguments (isOpen: the person may set it; else the gear's own file
// fixed it) and whether it reads data on standard input (inputKind: the name of that value).
export type GearAsk = { name: string; args: AskArg[]; hasInput: boolean; inputKind: string | null }

// The values to set, from what SCV's own `ask` printed: a `GEAR_ASK: <name>` line, then a tab-separated line per
// value (arg · name · value now · open|fixed · description, or input · kind, or none). null when the text is not
// that (an older SCV, a failed command) — the caller then hands the gear to the conversation.
export const parseAsk = (text: string | null | undefined): GearAsk | null => {
  const lines = (text ?? '').split('\n').map(line => line.replace(/\r$/, ''))
  const at = lines.findIndex(line => line.startsWith('GEAR_ASK: '))
  if (at < 0) return null
  const rows = lines.slice(at + 1).map(line => line.split('\t'))
  const inputKind = rows.find(cols => cols[0] === 'input' && Boolean(cols[1]))?.[1] ?? null

  return {
    name: (lines[at] ?? '').slice('GEAR_ASK: '.length).trim(),
    args: rows
      .filter(cols => cols[0] === 'arg' && Boolean(cols[1]))
      .map(cols => ({ name: cols[1] ?? '', value: cols[2] ?? '', isOpen: cols[3] !== 'fixed', desc: cols.slice(4).join('\t').trim() })),
    hasInput: inputKind !== null,
    inputKind,
  }
}

export type ArgChoices = { kind: 'buttons'; choices: string[]; picked: string } | { kind: 'field' }

// How an argument is set: buttons when its description lists the choices after a colon, split on ' · ', there are
// two or more and the value now is one of them (it is the one picked at first); a field to type in otherwise.
export const argChoices = (desc: string, value: string): ArgChoices => {
  const colon = desc.indexOf(':')
  const choices = colon < 0 ? [] : desc.slice(colon + 1).split(/\s+·\s+/).map(one => one.trim()).filter(Boolean)

  return choices.length >= 2 && choices.includes(value) ? { kind: 'buttons', choices: [...new Set(choices)], picked: value } : { kind: 'field' }
}

export type RunPlan = 'run' | 'values' | 'confirm' | 'chat'

// What a press on a gear leads to. A gear with a judgment step (or a mark this pane does not know) goes to the
// conversation. Values still to set (chosen: null) open the values block — or go to the conversation when one must
// be typed and this surface draws no field. With the values set: a gear that reaches outside asks first — unless its
// confirmation is switched off (isConfirmOff) — else it runs.
export const runPlan = (input: {
  mark: string
  isConfirmOff?: boolean
  args: readonly AskArg[]
  hasInput: boolean
  chosen: Readonly<Record<string, string>> | null
  canType: boolean
}): RunPlan => {
  if (input.mark !== 'pure' && input.mark !== 'effect' && input.mark !== 'outward') return 'chat'
  const open = input.args.filter(arg => arg.isOpen)
  if (input.chosen === null && (open.length > 0 || input.hasInput)) {
    const isTyped = input.hasInput || open.some(arg => argChoices(arg.desc, arg.value).kind === 'field')

    return isTyped && !input.canType ? 'chat' : 'values'
  }

  return input.mark === 'outward' && !input.isConfirmOff ? 'confirm' : 'run'
}

const ARG_NAME = /^[a-z][0-9a-z_]{0,31}$/

// The command a direct run starts, one word each: the gear's name, then a `name=value` word for every value the
// person changed — only for the open arguments `ask` listed. What was typed is the value part of one word, never
// more words and never a shell text.
export const gearRunArgv = (core: string, name: string, chosen: Readonly<Record<string, string>> = {}, args: readonly AskArg[] = []) =>
  GEAR_NAME.test(name)
    ? [
        'bash',
        `${core}/scripts/gear.sh`,
        'run',
        name,
        ...args
          .filter(arg => arg.isOpen && ARG_NAME.test(arg.name) && Object.hasOwn(chosen, arg.name) && chosen[arg.name] !== arg.value)
          .map(arg => `${arg.name}=${chosen[arg.name]}`),
      ]
    : null

const RUN_TOKEN = /^[0-9a-f]{8}$/
const RUN_STEP = /^[0-9]{1,4}$/

// The command that goes on with a run stopped before a step that reaches outside (it takes no values: those given
// at the start stay in force).
export const gearResumeArgv = (core: string, token: string) => (RUN_TOKEN.test(token) ? ['bash', `${core}/scripts/gear.sh`, 'resume', token] : null)

// The command that writes down the person's answer for one stopped step, as SCV's own answer hook does: the
// question carries the run's tag, the answer is the word SCV reads as a go-ahead or a refusal.
export const gearConfirmArgv = (core: string, token: string, step: string, isYes: boolean) =>
  RUN_TOKEN.test(token) && RUN_STEP.test(step)
    ? ['bash', `${core}/scripts/gear.sh`, 'confirm', '--question', `SCV 창에서 받은 답 [기어 확인 ${token}:${step}]`, '--answer', isYes ? '실행' : '실행하지 않음']
    : null

// The fixed script a direct run starts under: the command (its own words, "$@") runs in a process group of its own,
// so a stop takes down everything it started; its output and exit code pass through. Nothing typed is in this text.
const GEAR_LAUNCH = [
  'set -m',
  'exec 3>&2 2>/dev/null',
  'if { : 4<&0; } 2>/dev/null; then "$@" <&0 2>&3 3>&- & else "$@" </dev/null 2>&3 3>&- & fi',
  'pid=$!',
  `trap 'kill -TERM -- "-$pid"; sleep 1; kill -KILL -- "-$pid"; exit 143' TERM INT HUP`,
  'wait "$pid"',
  'exit $?',
].join('\n')

// A command as the pane starts it: under the fixed script, its own words after it.
export const gearLaunchArgv = (argv: readonly string[]) => ['bash', '-c', GEAR_LAUNCH, 'scv-gear', ...argv]

const RUN_LINES = 12

// An output's lines as a person would see them: what the terminal shows after carriage returns, no colour codes or
// control characters, no empty lines, each at most 120 characters.
const shownLines = (text: string) =>
  text
    .split('\n')
    .map(raw => raw.replace(/\r+$/, '').split('\r').pop() ?? '')
    // eslint-disable-next-line no-control-regex
    .map(shown => shown.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').trimEnd())
    .filter(line => line.trim() !== '')
    .map(line => shorten(line, LINE_ROOM))

// The lines a gear's card shows for a run started here. Running (exitCode null): that it runs, for how long, and
// the last line it wrote. Stopped by the person: that, and the last line. Ended: how (the exit code when it failed;
// 11: it stands before a step that reaches outside) and its last lines. A time under a second is not said.
export const runView = (input: { tail: string; elapsedMs: number; exitCode: number | null; isStopped: boolean }): string[] => {
  const took = input.elapsedMs >= 1000 ? ` · ${formatDuration(input.elapsedMs)}` : ''
  const lines = shownLines(input.tail)
  if (input.isStopped) return [`멈춤 — 누른 대로 멈춤${took}`, ...lines.slice(-1)]
  if (input.exitCode === null) return [`돌리는 중${took}`, lines.at(-1) ?? '아직 출력 없음']
  if (input.exitCode === 11) return ['밖으로 나가는 단계 앞에서 멈춤 — 그 단계는 돌지 않음']
  const last = lines.slice(-RUN_LINES)
  const cut = lines.length > last.length ? [`… 앞 ${lines.length - last.length}줄 줄임`] : []
  if (input.exitCode === 10) return ['끝까지 못 돌림 — Claude 가 판단하는 단계에서 멈춤. [Claude 에게 시키기]로 대화에서 돌려 주세요', ...cut, ...last]
  if (input.exitCode !== 0) return [`실패 — 종료 코드 ${input.exitCode}${took}`, ...cut, ...last]

  return lines.length === 0 ? [`끝남 — 출력 없음${took}`] : [`끝남${took}`, ...cut, ...last]
}

export type OutwardStep = { name: string; does: string }

// The steps of a gear's flow that reach outside, from the gear's own file (the `flow:` line at its top) and the
// index: each step the index marks outward, with what it does. Empty when the flow cannot be read.
export const outwardSteps = (gearText: string | null | undefined, indexText: string | null | undefined): OutwardStep[] => {
  const front = (gearText ?? '').split(/\n\s*\n/)[0] ?? ''
  const flow = /^flow:[ \t]*(.+)$/m.exec(front)?.[1] ?? ''
  const rows = (indexText ?? '').split('\n').map(line => line.split('\t'))

  return flow
    .split('|')
    .map(step => step.trim())
    .filter(step => step !== '' && step !== '@')
    .flatMap(step => {
      const row = rows.find(cols => cols[0] === step)

      return row && row[2] === 'outward' ? [{ name: step, does: row[5] ?? '' }] : []
    })
}

// What the pane says before a gear that reaches outside is started: the steps that go out and the values it would
// run with. Nothing has run when this is shown.
export const confirmLines = (steps: readonly OutwardStep[], words: readonly string[]): string[] => [
  steps.length > 0
    ? `밖으로 나가는 단계 ${steps.length}개 — [실행]을 누르기 전에는 아무것도 돌지 않음`
    : '밖으로 나가는 단계가 있음(올리기 · 네트워크 · 지우기 같은 일) — [실행]을 누르기 전에는 아무것도 돌지 않음',
  ...steps.map(step => `· ${step.name}${step.does ? ` — ${step.does}` : ''}`),
  ...(words.length > 0 ? [`값: ${words.join(' · ')}`] : []),
]

export type ConfirmStop = { token: string; step: string; tooth: string; label: string; script: string[] }

// Where a run stopped before a step that reaches outside, from what SCV printed (exit code 11): the run's token,
// the step's number (from the tag `[기어 확인 <token>:<step>]`), the step's name and line, and the script it would run.
export const confirmStop = (stdout: string): ConfirmStop | null => {
  const token = /^GEAR_CONFIRM: ([0-9a-f]{8})$/m.exec(stdout)?.[1]
  if (!token) return null
  const step = new RegExp(`\\[기어 확인 ${token}:([0-9]{1,4})\\]`).exec(stdout)?.[1]
  if (!step) return null
  const label = /^GEAR_STEP: (.+)$/m.exec(stdout)?.[1]?.trim() ?? ''
  const script = /^=== 이 단계가 돌릴 글 ===\n([\s\S]*?)(?:\n=== |$(?![\s\S]))/m.exec(stdout)?.[1] ?? ''

  return { token, step, tooth: /^[0-9]+\/[0-9]+ (\S+)/.exec(label)?.[1] ?? '', label, script: shownLines(script) }
}

const STOP_SCRIPT_LINES = 6

// What the pane says when a run stands before a further step that reaches outside: that step's own line and the
// start of the script it would run.
export const stopLines = (stop: ConfirmStop): string[] => [
  `다음 단계도 밖으로 나감 — ${stop.label || stop.tooth}`,
  ...stop.script.slice(0, STOP_SCRIPT_LINES).map(line => `  ${line}`),
  ...(stop.script.length > STOP_SCRIPT_LINES ? [`  … 외 ${stop.script.length - STOP_SCRIPT_LINES}줄`] : []),
]

// A run's output as it goes to a viewer: the lines a card can show and no more (the card shows the last twelve).
export const wireTail = (tail: string) => shownLines(tail).slice(-RUN_LINES).join('\n')

// What goes into the prompt box when the person asks for a run's result there: which gear, and its result lines.
export const gearPaste = (name: string, lines: readonly string[]) => [`기어 ${name} 를 SCV 창에서 돌린 결과:`, ...lines].join('\n')

// Where the SCV plugin is installed, from Claude's own list of installed plugins: the install made for this
// project when there is one, else the person's own. null when the list has none (then presses fall back to the prompt box).
export const pluginRoot = (installedText: string | null | undefined, project: string): string | null => {
  if (!installedText) return null
  try {
    const plugins = (JSON.parse(installedText) as { plugins?: Record<string, unknown> }).plugins ?? {}
    const entries = Object.entries(plugins)
      .filter(([key]) => key === 'scv' || key.startsWith('scv@'))
      .flatMap(([, list]) => (Array.isArray(list) ? (list as { scope?: string; installPath?: string; projectPath?: string }[]) : []))
      .filter(one => typeof one.installPath === 'string' && one.installPath !== '')
    const own = entries.find(one => one.projectPath && one.projectPath === project)

    return (own ?? entries.find(one => one.scope === 'user') ?? entries[0])?.installPath ?? null
  } catch {
    return null
  }
}

export type PaneSection = 'limits' | 'askMode' | 'gears' | 'words' | 'blocks' | 'steps' | 'more'

// The cards always shown, top to bottom; the rest sits under 'more'. Blocked work shows only when there is some,
// the steps only with a plan, and ask mode · gears only where this session reads the project itself. The word
// dictionary comes right under the plan — after the steps and before 'more', or last where there is no plan —
// where the project's dictionary was looked for (words: a state from a working session that does not read it has none).
export const paneSections = (has: { plan: boolean; blocks: boolean; project: boolean; words?: boolean }): PaneSection[] => [
  'limits',
  ...(has.project ? (['askMode', 'gears'] as const) : []),
  ...(has.plan && has.blocks ? (['blocks'] as const) : []),
  ...(has.plan ? (['steps'] as const) : []),
  ...(has.project && has.words ? (['words'] as const) : []),
  ...(has.plan ? (['more'] as const) : []),
]

// ── a gear for what the person is typing (pane 0.3.1) ────────────────────────

// The words of a text: lower case, split at anything that is not a letter or a digit, two characters or more.
export const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word.length >= 2)

export type GearMatch = { gear: Gear; hits: string[] }

const MATCH_MIN_HITS = 2
const MATCH_MIN_CHARS = 6

// The gear that fits what the person typed: the one whose own words (and name parts) the text hits most, when it
// hits two or more. A typed word hits a gear word when one starts with the other, so '릴리스를' hits '릴리스' and a
// half-typed word hits too. Commands (a leading '/') and very short texts fit nothing; a tie goes to the first by name.
export const gearMatch = (text: string, gears: readonly Gear[]): GearMatch | null => {
  const typed = text.trim()
  if (typed.startsWith('/') || typed.length < MATCH_MIN_CHARS) return null
  const tokens = wordsOf(typed)
  const scored = gears
    .map(gear => {
      const own = [...new Set(wordsOf([...gear.words, ...gear.name.split('-')].join(' ')))]

      return { gear, hits: own.filter(word => tokens.some(token => token.startsWith(word) || word.startsWith(token))) }
    })
    .filter(one => one.hits.length >= MATCH_MIN_HITS)
    .sort((a, b) => b.hits.length - a.hits.length || a.gear.name.localeCompare(b.gear.name))

  return scored[0] ?? null
}

// The line drawn above the prompt box while a gear fits what is being typed: the gear's whole role line, never cut
// (the band wraps it) — a cut line hid what the gear does (seen in the app, 2026-11-24).
export const hintLine = (gear: Gear) => `저장해 둔 방법이 있음: ${gear.does || gear.name}`

// The small line under it: what a press on 사용함 does for this gear — it runs in the pane where the pane can run
// it, else the text is sent with the gear's line as before.
export const hintNote = (gear: Gear, hasCore: boolean) =>
  hasCore && (gear.mark === 'pure' || gear.mark === 'effect' || gear.mark === 'outward')
    ? '사용함: 창에서 바로 돌림 · 그대로 보내도 이 방법으로 합니다'
    : '그대로 보내도 이 방법으로 합니다'

// What is sent: the person's own text, with one line at its end that names the gear when one fits and was not
// turned down. The gear's name goes in only when it has the shape of one.
const GEAR_LINE_HEAD = '[SCV 기어] 이 요청에 맞는 저장해 둔 방법이 있음:'

export const submitWithGear = (text: string, gear: Gear | null, isDismissed: boolean): string =>
  !gear || isDismissed || !GEAR_NAME.test(gear.name) || text.includes(GEAR_LINE_HEAD)
    ? text
    : `${text}\n\n${GEAR_LINE_HEAD} ${gear.name} — 이 기어로 해 주세요(/scv:gear run ${gear.name}). 값은 위 요청에서 읽고, 없는 값은 물어 주세요.`

const CATALOG_MAX = 5

// The gears a pane lists: those used lately first (newest first), then the rest by name; five unless all are asked for.
export const gearCatalog = (gears: readonly Gear[], recent: readonly string[], isAll: boolean, max = CATALOG_MAX) => {
  const byName = [...gears].sort((a, b) => a.name.localeCompare(b.name))
  const used = recent.flatMap(name => byName.filter(gear => gear.name === name))
  const ordered = [...new Set([...used, ...byName])]
  const shown = isAll ? ordered : ordered.slice(0, max)

  return { shown, hidden: ordered.length - shown.length, total: ordered.length }
}

// The lately-used list with one more use at its front (no repeats, the ten newest kept).
export const usedGear = (recent: readonly string[], name: string) => [name, ...recent.filter(one => one !== name)].slice(0, 10)


// ── the gear card: stopped runs · a gear's flow as it runs · removal · the fold (after pane 0.10.0) ──────────────

// A run stopped longer ago than this is no longer counted or drawn (SCV itself removes it at its next gear command).
export const RUN_KEEP_MS = 24 * 60 * 60_000

export type RunStep = { kind: 'tooth' | 'text'; name: string }

// One gear run as its state folder says. kind: confirm — it waits for the person before a step that reaches
// outside; handoff — it stopped at a judgment step; run — it is running. wait: the step it stopped at. at: the
// step being run (null: a run of an older SCV, which writes none). since: when it stopped. stepAt: when the step
// being run began. seenAt: when its folder last changed (what tells an old run that wrote no `since`).
export type GearRunRow = {
  token: string
  gear: string
  kind: 'confirm' | 'handoff' | 'run'
  wait: number | null
  at: number | null
  steps: RunStep[]
  since: number | null
  stepAt: number | null
  seenAt: number | null
}

const stepNumber = (text: string | null | undefined) => (RUN_STEP.test((text ?? '').trim()) && Number((text ?? '').trim()) > 0 ? Number((text ?? '').trim()) : null)
const clockMs = (value: number | null | undefined) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null)

// A run's steps from its `steps` file: a line each, `tooth<TAB><tooth>` or `text<TAB><gear>` (a judgment step).
export const parseRunSteps = (text: string | null | undefined): RunStep[] =>
  (text ?? '').split('\n').flatMap(line => {
    const [kind, name] = line.replace(/\r$/, '').split('\t')

    return (kind === 'tooth' || kind === 'text') && name && GEAR_NAME.test(name) ? [{ kind, name }] : []
  })

const gearOfRun = (file: GearRunFile) => (file.name ?? '').split('\n')[0]?.trim() ?? ''
const isStopKind = (kind: string | null | undefined) => (kind ?? '').trim() === 'confirm' || (kind ?? '').trim() === 'handoff'

// The runs of a project from their state folders as read, in the order of their tokens: every folder, however
// many. A folder whose name is not a token is no run, nor is one that names something no gear could be called.
// A folder that names no gear at all is a run only while it says it is stopped (an older SCV wrote no name; an
// empty folder is nothing): its gear is ''.
export const gearRunRows = (files: readonly GearRunFile[] | null | undefined): GearRunRow[] =>
  [...(files ?? [])]
    .filter(file => RUN_TOKEN.test(file.token) && (GEAR_NAME.test(gearOfRun(file)) || (gearOfRun(file) === '' && isStopKind(file.kind))))
    .sort((a, b) => a.token.localeCompare(b.token))
    .map(file => {
      const kind = (file.kind ?? '').trim()
      const since = /^[0-9]{1,12}$/.test((file.since ?? '').trim()) ? Number((file.since ?? '').trim()) * 1000 : null

      return {
        token: file.token,
        gear: gearOfRun(file),
        kind: kind === 'confirm' || kind === 'handoff' ? kind : 'run',
        wait: stepNumber(file.wait),
        at: stepNumber(file.at),
        steps: parseRunSteps(file.steps),
        since: since !== null && since > 0 ? since : null,
        stepAt: clockMs(file.atMs),
        seenAt: clockMs(file.dirMs),
      }
    })

// Whether a stopped run is past the limit: by when it stopped, or — for one that wrote no such time (an older
// SCV's) — by when its folder last changed. A run whose time is not known at all is kept.
const isOldRun = (row: GearRunRow, now: number, limitMs: number) => {
  const stoppedAt = row.since ?? row.seenAt

  return row.kind !== 'run' && stoppedAt !== null && now - stoppedAt >= limitMs
}

// The runs still worth drawing: every running one, and the stopped ones younger than the limit.
export const freshRuns = (rows: readonly GearRunRow[], now: number, limitMs = RUN_KEEP_MS): GearRunRow[] => rows.filter(row => !isOldRun(row, now, limitMs))

// The runs that wait for the person's go-ahead before a step that reaches outside, the ones stopped longer ago
// than the limit left out — the newest stop first, one with no time last.
export const waitRows = (rows: readonly GearRunRow[], now: number, limitMs = RUN_KEEP_MS): GearRunRow[] =>
  freshRuns(rows, now, limitMs)
    .filter(row => row.kind === 'confirm')
    .sort((a, b) => (b.since ?? 0) - (a.since ?? 0) || a.token.localeCompare(b.token))

// How long ago, for a stop: minutes under an hour, then hours (and minutes), then days.
export const stoppedAgo = (ms: number): string => {
  const minutes = Math.floor(Math.max(0, ms) / 60_000)
  if (minutes < 1) return '방금'

  return minutes < 60 ? `${minutes}분 전` : agoWords(ms)
}

export type WaitNotice = { token: string; gear: string; step: number | null; text: string }

// One line per waiting run: which gear, the step it stands before, and how long ago it stopped. What a run's
// folder does not say is left out (an older SCV's run wrote no time; one older still, no gear name).
export const waitNoticeLines = (rows: readonly GearRunRow[], now: number): WaitNotice[] =>
  rows.map(row => ({
    token: row.token,
    gear: row.gear,
    step: row.wait,
    text: [row.gear || '이름 없는 기어', ...(row.wait === null ? [] : [`${row.wait}단계 앞`]), ...(row.since === null ? [] : [stoppedAgo(now - row.since)])].join(' · '),
  }))

// The run of a gear to draw, when it has several: the running one, else the one that waits for the person, else
// the one stopped at a judgment step — the newest of a kind.
export const gearRunOf = (rows: readonly GearRunRow[], gear: string): GearRunRow | null => {
  const rank = { run: 0, confirm: 1, handoff: 2 } as const
  const own = rows.filter(row => row.gear === gear).sort((a, b) => rank[a.kind] - rank[b.kind] || (b.since ?? b.stepAt ?? 0) - (a.since ?? a.stepAt ?? 0))

  return own[0] ?? null
}

// The command that throws a stopped run away (the step it stood before does not run), and the one that removes a gear.
export const gearDropArgv = (core: string, token: string) => (RUN_TOKEN.test(token) ? ['bash', `${core}/scripts/gear.sh`, 'drop', token] : null)
export const gearRemoveArgv = (core: string, name: string) => (GEAR_NAME.test(name) ? ['bash', `${core}/scripts/gear.sh`, 'remove', name] : null)

// The command the confirmation switch of a gear runs: SCV's own set-confirm, to ask (the line leaves the gear's
// file) or none (the line goes in). null for a name that is no gear's.
export const gearSetConfirmArgv = (core: string, name: string, to: 'ask' | 'none') => (GEAR_NAME.test(name) ? ['bash', `${core}/scripts/gear.sh`, 'set-confirm', name, to] : null)

export type GearSwitch = { kind: 'none' } | { kind: 'text'; line: string } | { kind: 'button'; line: string; label: string; to: 'ask' | 'none' }

// The switch row of an opened gear: none for a gear with no step that reaches outside (nothing to ask) and for a
// gear that runs or has a question open (its setting does not change meanwhile); its words alone where the command
// is not there to press (an SCV that lacks it, or a viewer whose working session does not take the press); else the
// words with the button that flips them — same spacing as the ask-mode switch.
export const gearSwitchOf = (input: { isOutward: boolean; isConfirmOff: boolean; hasCommand: boolean; isBusy: boolean }): GearSwitch => {
  if (!input.isOutward || input.isBusy) return { kind: 'none' }
  const line = `밖으로 나갈 때 물어보기  ${input.isConfirmOff ? '끔' : '켬'}`
  if (!input.hasCommand) return { kind: 'text', line }

  return { kind: 'button', line, label: input.isConfirmOff ? '켜기' : '끄기', to: input.isConfirmOff ? 'ask' : 'none' }
}

// The lines of a run the card shows. Without the row's own line: all of them. With it: none once the run's folder
// is gone and it ended; for a failed run the last five of its error lines (SCV's line that names the failed step is
// said by the row's line); else all after the first. SCV's own unconfirmed-step lines never show: the row's line says them.
export const gearOutLines = (said: readonly string[], input: { hasNow: boolean; isEndedWithRow: boolean; isFailed: boolean }): string[] => {
  const own = said.filter(line => !/^GEAR_NO_CONFIRM: /.test(line))
  if (!input.hasNow) return own
  if (input.isEndedWithRow) return []
  const rest = said.slice(1).filter(line => !/^GEAR_NO_CONFIRM: /.test(line))

  return input.isFailed ? rest.filter(line => !/^GEAR_ERROR: [0-9]+단계 /.test(line)).slice(-5) : rest
}

// The gear sub-commands only a newer SCV has, of those the pane's buttons call: read from the usage lines at the
// top of the installed gear.sh (`#   gear.sh drop <…>`). An older SCV, or a file that cannot be read, has none.
export const gearActsOf = (gearScript: string | null | undefined): string[] => {
  const head = (gearScript ?? '').split('\n').slice(0, 80)

  return ['drop', 'remove', 'set-confirm'].filter(act => head.some(line => new RegExp(`^#\\s+gear\\.sh ${act}(\\s|$)`).test(line)))
}

// What SCV said after a drop or a removal: its own line when it did it, else the reason it gave (its error line).
export const gearSaid = (ran: { exitCode: number | null; stdout: string; stderr: string } | null | undefined, done: string): { isDone: boolean; text: string } => {
  if (!ran) return { isDone: false, text: '명령을 돌리지 못했습니다' }
  const isDone = ran.exitCode === 0 && new RegExp(`^${done}: `, 'm').test(ran.stdout)
  const why = /^GEAR_ERROR: (.+)$/m.exec(ran.stderr)?.[1]?.trim() ?? ''

  return { isDone, text: isDone ? '' : why || (ran.exitCode === 0 ? '이 SCV 는 이 명령을 모릅니다' : `종료 코드 ${ran.exitCode ?? '없음'}`) }
}

// ── a gear's flow: its teeth in a row ──

export type FlowTooth = { name: string; mark: string; does: string }

const TOOTH_MARK: Record<string, string> = { pure: '순수', effect: '파일 바꿈', outward: '밖으로', judge: '판단' }
const NO_MARK = '표시 없음'
const JUDGE_NAME = '@ 판단'
const JUDGE_DOES = 'Claude 가 앞 단계 결과를 읽고 정함'

// A gear's `flow:` line, from the top of its own file ('' when there is none).
export const flowLineOf = (gearText: string | null | undefined): string => /^flow:[ \t]*(.+)$/m.exec((gearText ?? '').split(/\n\s*\n/)[0] ?? '')?.[1]?.trim() ?? ''

// The gears whose flow uses a gear (by its name as a step), from each gear's flow line.
export const gearUsers = (flows: Readonly<Record<string, string>>, name: string): string[] =>
  Object.entries(flows)
    .filter(([gear, flow]) => gear !== name && flow.split('|').some(step => step.trim() === name))
    .map(([gear]) => gear)
    .sort()

// A gear's flow as a row of teeth, each with its name, its mark in a word (순수 · 파일 바꿈 · 밖으로 · 판단) and
// what it does. While a run exists the steps are the run's own (steps); else they are the gear's `flow:` line —
// a gear named there stays one cell, with the mark the index gives it. `@` is the gear's judgment step. Only what
// the flow names is drawn; a name the index does not hold keeps its name and says it has no mark.
export const gearFlowOf = (indexText: string | null | undefined, gearText: string | null | undefined, name: string, steps: readonly RunStep[] | null = null): FlowTooth[] => {
  const rows = (indexText ?? '').split('\n').map(line => line.split('\t'))
  const judge = (gear: string): FlowTooth => ({ name: gear === name ? JUDGE_NAME : `@${gear}`, mark: TOOTH_MARK.judge ?? '', does: JUDGE_DOES })
  const listed = (step: string): FlowTooth => {
    const row = rows.find(cols => cols[0] === step)

    return { name: step, mark: TOOTH_MARK[row?.[2] ?? ''] ?? NO_MARK, does: row?.[5] ?? '' }
  }
  if (steps && steps.length > 0) return steps.map(step => (step.kind === 'text' ? judge(step.name) : listed(step.name)))

  return flowLineOf(gearText)
    .split('|')
    .map(step => step.trim())
    .filter(Boolean)
    .map(step => (step === '@' ? judge(name) : listed(step)))
}

export type FlowState = 'waiting' | 'running' | 'done' | 'asking' | 'failed'
export type FlowStep = FlowTooth & { state: FlowState }

// A run the pane started itself, as it stands or ended: how (exitCode null: under way; isStopped: the person
// stopped it; isLost: the pane was loaded again under it), the step it was at when last seen, the step its error
// line names, and how long it took.
export type FlowEnd = { exitCode: number | null; isStopped: boolean; isLost: boolean; at: number | null; failedAt: number | null; failedCode?: number | null; tookMs: number }

// The step a failed run's output names and the exit code of that step's tooth (SCV writes
// `GEAR_ERROR: <n>단계 <tooth> — 종료 코드 <code>`), or null when the output names none.
export const failedOf = (tail: string | null | undefined): { step: number; code: number | null } | null => {
  const found = /^GEAR_ERROR: ([0-9]{1,4})단계 [^\n]*?(?: — 종료 코드 ([0-9]{1,3}))?$/m.exec(tail ?? '')

  return found?.[1] ? { step: Number(found[1]), code: found[2] ? Number(found[2]) : null } : null
}

const withStates = (teeth: readonly FlowTooth[], stateOf: (step: number) => FlowState): FlowStep[] => teeth.map((tooth, i) => ({ ...tooth, state: stateOf(i + 1) }))

// Each tooth's state. A run that exists says it: the steps before the one it is at are done, that one runs — or
// waits for the person's yes (a stop before a step that reaches outside); a judgment step it stopped at is the
// one being worked on (Claude reads) unless it is where the pane's own run gave up. A run of an older SCV names
// no step: every tooth waits. With no run, the
// pane's own ended run says it: all done after exit code 0, the failed step and nothing after it otherwise.
export const flowStates = (teeth: readonly FlowTooth[], row: GearRunRow | null, ended: FlowEnd | null): FlowStep[] => {
  if (row) {
    const here = row.kind === 'run' ? row.at : (row.wait ?? row.at)
    if (here === null) return withStates(teeth, () => 'waiting')

    // a judgment step the pane's own run ended at (exit code 10) is not being read by anyone: it waits. A later
    // judgment step of that run (it was gone on with in the conversation) is being read.
    const isUnread = row.kind === 'handoff' && ended?.exitCode === 10 && (ended.at === null || ended.at === here)

    return withStates(teeth, step => (step < here ? 'done' : step > here || isUnread ? 'waiting' : row.kind === 'confirm' ? 'asking' : 'running'))
  }
  if (!ended) return withStates(teeth, () => 'waiting')
  if (ended.exitCode === 0) return withStates(teeth, () => 'done')
  const isFailed = ended.exitCode !== null && ended.exitCode !== 10 && ended.exitCode !== 11 && !ended.isStopped && !ended.isLost
  const here = Math.min(teeth.length, (isFailed ? ended.failedAt : null) ?? ended.at ?? 0)
  if (here < 1) return withStates(teeth, () => 'waiting')

  return withStates(teeth, step => (step < here ? 'done' : step === here && isFailed ? 'failed' : 'waiting'))
}

export const FLOW_GLYPH: Record<FlowState, string> = { waiting: '○', running: '◉', done: '●', asking: '◆', failed: '✕' }
export const FLOW_COLOR: Record<FlowState, string> = { waiting: '#8b949e', running: '#e3b341', done: '#3fb950', asking: '#a371f7', failed: '#f85149' }
// (the mock's own: a line not yet passed, and the frame of a tooth that waits)
const FLOW_LINE_COLOR = '#3a3d42'
const FLOW_FRAME_COLOR = '#555a62'
const FLOW_NAME_MAX = 16
const LINK_CELLS = 4

export type FlowPart = { text: string; color: string }
// One tooth's cell: its glyph, name and mark word, the colour of its state (frame: its frame's — a waiting
// tooth's frame is quieter than its text), and whether it is lit now (the running tooth, every other tick).
export type FlowCell = { glyph: string; name: string; mark: string; state: FlowState; color: string; frame: string; isLit: boolean }
// The line from one tooth to the next: its letters with their colours (green once the tooth before it is done),
// and where the dot is on it now (null: no dot).
export type FlowLink = { parts: FlowPart[]; dot: number | null }
export type FlowScene = { cells: FlowCell[]; links: FlowLink[]; isMoving: boolean }

// Whether a row has something that moves: a tooth that runs.
export const flowMoves = (steps: readonly FlowStep[]): boolean => steps.some(step => step.state === 'running')

// The row for one tick. While a tooth runs, each tick differs from the one before: the running tooth is lit on
// every other tick, and a dot moves one place along the line to the next tooth (to the tooth itself when it is the
// last one: the dot then runs on the line that leads to it). With no tooth running the row is the same for every tick.
export const flowFrame = (steps: readonly FlowStep[], tick: number): FlowScene => {
  const isMoving = flowMoves(steps)
  const beat = isMoving ? Math.max(0, Math.floor(tick)) : 0
  const running = steps.findIndex(step => step.state === 'running')
  const dotLink = running < 0 ? -1 : running < steps.length - 1 ? running : running - 1

  return {
    isMoving,
    cells: steps.map(step => ({
      glyph: FLOW_GLYPH[step.state],
      name: cutLine(step.name, FLOW_NAME_MAX),
      mark: step.mark,
      state: step.state,
      color: FLOW_COLOR[step.state],
      frame: step.state === 'waiting' ? FLOW_FRAME_COLOR : FLOW_COLOR[step.state],
      isLit: step.state === 'running' && beat % 2 === 0,
    })),
    links: steps.slice(0, -1).map((step, i) => {
      const color = step.state === 'done' ? FLOW_COLOR.done : FLOW_LINE_COLOR
      const dot = i === dotLink ? beat % LINK_CELLS : null
      const parts = Array.from({ length: LINK_CELLS }, (_, at) => (at === dot ? { text: '●', color: FLOW_COLOR.running } : { text: '─', color }))

      return { dot, parts: parts.reduce<FlowPart[]>((joined, part) => (joined.at(-1)?.color === part.color ? [...joined.slice(0, -1), { text: `${joined.at(-1)?.text ?? ''}${part.text}`, color: part.color }] : [...joined, part]), []) }
    }),
  }
}

// How many columns a text takes where every letter is one cell and a wide letter (Hangul, kana, …) two.
const columnsOf = (text: string) => [...text].reduce((sum, letter) => sum + (isWideLetter(letter) ? 2 : 1), 0)

// The row cut into lines that fit a width (in columns): as many teeth on a line as fit, each with the line that
// leaves it — so a line that wraps ends with the piece that leads on. A cell takes its longest text and its frame.
export const flowLines = (scene: FlowScene, columns: number): { cell: FlowCell; link: FlowLink | null }[][] => {
  const lines: { cell: FlowCell; link: FlowLink | null }[][] = [[]]
  let used = 0
  scene.cells.forEach((cell, i) => {
    const link = scene.links[i] ?? null
    const width = Math.max(columnsOf(cell.name), columnsOf(cell.mark), 1) + 4 + (link ? LINK_CELLS : 0)
    const line = lines[lines.length - 1] ?? []
    if (line.length > 0 && used + width > Math.max(columns, 1)) {
      lines.push([{ cell, link }])
      used = width
    } else {
      line.push({ cell, link })
      used += width
    }
  })

  return lines.filter(line => line.length > 0)
}

// A scene as plain text, for a reader with no picture: a line of glyphs and connectors, a line of names, a line of marks.
export const flowText = (scene: FlowScene): string[] => {
  const widths = scene.cells.map(cell => Math.max(columnsOf(cell.name), columnsOf(cell.mark), 1))
  const pad = (text: string, width: number) => {
    const room = Math.max(0, width - columnsOf(text))

    return `${' '.repeat(Math.floor(room / 2))}${text}${' '.repeat(room - Math.floor(room / 2))}`
  }
  const row = (pick: (cell: FlowCell, i: number) => string, between: (i: number) => string) =>
    scene.cells.map((cell, i) => `${pad(pick(cell, i), widths[i] ?? 1)}${i < scene.cells.length - 1 ? between(i) : ''}`).join('').trimEnd()

  return [
    row(cell => (cell.isLit ? `[${cell.glyph}]` : cell.glyph), i => ` ${(scene.links[i]?.parts ?? []).map(part => part.text).join('')} `),
    row(cell => cell.name, () => ' '.repeat(LINK_CELLS + 2)),
    row(cell => cell.mark, () => ' '.repeat(LINK_CELLS + 2)),
  ]
}

export type FlowNow = { kind: 'running' | 'asking' | 'done' | 'failed' | 'stopped'; text: string; note: string | null; color: string }

// The line under the row. Running: which step of how many, the tooth, what it does and for how long. Waiting for
// a yes: that step, and that it runs only after 실행. Ended: that it ended, in how many steps and how long (what it
// gave back follows); failed: the step and the exit code; stopped: where. null when nothing ran (every tooth waits).
export const flowNowLine = (steps: readonly FlowStep[], input: { elapsedMs: number | null; ended: FlowEnd | null }): FlowNow | null => {
  const place = (i: number) => {
    const step = steps[i]

    return step ? `${i + 1}/${steps.length} ${step.name}${step.does ? ` — ${step.does}` : ''}` : ''
  }
  const took = (ms: number | null) => (ms !== null && ms >= 1000 ? ` · ${formatDuration(ms)}` : '')
  const asking = steps.findIndex(step => step.state === 'asking')
  if (asking >= 0) return { kind: 'asking', text: `확인 기다림: ${place(asking)}`, note: '밖으로 나가는 단계 — 실행이라고 답해야 돕니다', color: FLOW_COLOR.asking }
  const running = steps.findIndex(step => step.state === 'running')
  if (running >= 0) {
    const isJudge = steps[running]?.mark === TOOTH_MARK.judge

    return { kind: 'running', text: `지금: ${place(running)}${took(input.elapsedMs)}`, note: isJudge ? 'Claude 가 앞 단계 결과를 읽는 중' : null, color: FLOW_COLOR.running }
  }
  const ended = input.ended
  if (!ended || steps.length === 0) return null
  const failed = steps.findIndex(step => step.state === 'failed')
  if (failed >= 0) return { kind: 'failed', text: `실패: ${place(failed).split(' — ')[0] ?? ''} — 종료 코드 ${ended.failedCode ?? ended.exitCode ?? 1}`, note: null, color: FLOW_COLOR.failed }
  if (ended.exitCode === 0) return { kind: 'done', text: `끝남 · ${steps.length}단계${took(ended.tookMs)}`, note: null, color: FLOW_COLOR.done }
  if (ended.exitCode !== null && ended.exitCode !== 10 && ended.exitCode !== 11 && !ended.isStopped && !ended.isLost) {
    return { kind: 'failed', text: `실패 — 종료 코드 ${ended.exitCode}`, note: null, color: FLOW_COLOR.failed }
  }
  if (!ended.isStopped && !ended.isLost) return null
  const here = Math.min(steps.length, ended.at ?? 0)

  return { kind: 'stopped', text: here >= 1 ? `멈춤: ${place(here - 1).split(' — ')[0] ?? ''} — ${ended.isLost ? '창이 다시 불리면서 끊김' : '누른 대로 멈춤'}` : ended.isLost ? '창이 다시 불리면서 끊김' : '멈춤 — 누른 대로 멈춤', note: null, color: FLOW_COLOR.waiting }
}

// ── the card's title line and a gear's removal ──

// The gear card's title line: unfolded, the count; folded to that one line, the count and — when a run waits for
// the person — how many do.
export const gearFoldLine = (gears: number, waits: number, isFolded: boolean): { title: string; waits: string; line: string } => {
  const title = `${isFolded ? '▸' : '▾'} 저장해 둔 일(기어) ${gears}`
  const waiting = isFolded && waits > 0 ? ` · 확인 기다림 ${waits}` : ''

  return { title, waits: waiting, line: `${title}${waiting}` }
}

export type RemoveAsk = { kind: 'ask'; lines: string[] } | { kind: 'refuse'; line: string }

// What a press on a gear's 지우기 shows: the question (what goes, what stays, how it comes back) — or, for a gear
// another gear's flow uses, or one with a run that runs or stands stopped, why it cannot be removed (then nothing confirms).
export const removeAsk = (name: string, users: readonly string[], liveRuns: readonly string[]): RemoveAsk => {
  if (users.length > 0) return { kind: 'refuse', line: `지울 수 없음 — ${users.join(' · ')} 의 흐름이 이 기어를 씁니다` }
  if (liveRuns.length > 0) return { kind: 'refuse', line: `지울 수 없음 — 돌고 있거나 멈춰 있는 실행이 있습니다(${liveRuns.join(' · ')})` }

  return { kind: 'ask', lines: [`${name} 를 지울까요? 기어 글이 지워집니다(톱니는 남음)`, '되돌리기: 저장소 기록에서 되살림(올리지 않은 기어는 되살릴 수 없음)'] }
}

// Where a waiting run stands, from its state folder — for a run this pane did not start, what SCV's own stop text
// says for one it did: the run's token, the step's number, name and line, and the script the step would run
// (the tooth's own file, as read). null for a run that does not wait before a step.
export const stopOfRun = (row: GearRunRow, indexText: string | null | undefined, script: string | null | undefined): ConfirmStop | null => {
  if (row.kind !== 'confirm' || row.wait === null) return null
  const tooth = gearFlowOf(indexText, null, row.gear, row.steps)[row.wait - 1]
  const count = row.steps.length > 0 ? `${row.wait}/${row.steps.length}` : `${row.wait}단계`

  return { token: row.token, step: String(row.wait), tooth: tooth?.name ?? '', label: `${count}${tooth ? ` ${tooth.name}${tooth.does ? ` — ${tooth.does}` : ''}` : ''}`, script: shownLines(script ?? '') }
}

// The lines the question of a stopped run shows when it is opened from the notice: the step it stands before and
// the start of the script that step would run. Nothing runs when this is shown.
export const goOnLines = (stop: ConfirmStop): string[] => [`이 단계 앞에서 멈춰 있음 — ${stop.label || stop.tooth}`, ...stopLines(stop).slice(1)]


// ── a long conversation made light (pane 0.3.3) ──────────────────────────────

export type LightSettings = { isOn: boolean; percent: number }

export const DEFAULT_LIGHT: LightSettings = { isOn: true, percent: 50 }

// The ends of the bar the mark moves on, and how far one press moves it.
export const LIGHT_MIN = 10
export const LIGHT_MAX = 95
export const LIGHT_STEP = 5

// What the store kept, read back: anything of another shape is the default (on, at 50%).
export const parseLight = (kept: unknown): LightSettings => {
  const one = (kept ?? {}) as { isOn?: unknown; percent?: unknown }
  const percent = typeof one.percent === 'number' && one.percent >= LIGHT_MIN && one.percent <= LIGHT_MAX ? Math.round(one.percent) : DEFAULT_LIGHT.percent

  return { isOn: typeof one.isOn === 'boolean' ? one.isOn : DEFAULT_LIGHT.isOn, percent }
}

// The mark put at another place on the bar: on a whole step, never past the bar's ends.
export const moveLight = (settings: LightSettings, percent: number): LightSettings => ({
  ...settings,
  percent: Math.min(LIGHT_MAX, Math.max(LIGHT_MIN, Math.round(percent / LIGHT_STEP) * LIGHT_STEP)),
})

// After 0.6.1 the switch and its mark are a project's own: two keys of its SCV settings file, read again each
// time the pane reads the project, so a cleared conversation and a new session find what the person set.
export const LIGHT_PERCENT_KEY = 'SCV_CLEAR_PERCENT'
export const LIGHT_AUTO_KEY = 'SCV_CLEAR_AUTO'

// The switch and its mark as the settings text holds them. A key that is missing or of another shape is the
// default (on, at 50%). null: there is no settings text to read (not an SCV project), so the store's value stands.
export const lightFromSettings = (settingsText: string | null | undefined): LightSettings | null => {
  if (!settingsText) return null
  try {
    const one = JSON.parse(settingsText) as Record<string, unknown> | null
    if (!one || typeof one !== 'object' || Array.isArray(one)) return null
    const mark = one[LIGHT_PERCENT_KEY]
    const auto = one[LIGHT_AUTO_KEY]

    return parseLight({
      isOn: !(typeof auto === 'string' && auto.trim().toLowerCase() === 'off'),
      percent: typeof mark === 'number' ? mark : typeof mark === 'string' && mark.trim() !== '' ? Number(mark) : Number.NaN,
    })
  } catch {
    return null
  }
}

// SCV's own settings command for each of the two values that changed, the mark first: nothing when neither did.
export const lightSaveArgv = (core: string, was: LightSettings, next: LightSettings): string[][] => [
  ...(was.percent !== next.percent ? [['bash', `${core}/scripts/settings-set.sh`, `${LIGHT_PERCENT_KEY}=${next.percent}`]] : []),
  ...(was.isOn !== next.isOn ? [['bash', `${core}/scripts/settings-set.sh`, `${LIGHT_AUTO_KEY}=${next.isOn ? 'on' : 'off'}`]] : []),
]

// What the pane says beside '컨텍스트 초기화': where the mark stands, or that the switch is off.
export const lightLabel = (settings: LightSettings) => (settings.isOn ? `${settings.percent}% 넘으면` : '꺼짐')

// The bar as a picture: the filled part is how full the conversation is now (red once it is at the mark), the
// knob is where the mark stands.
export const lightBarSvg = (mark: number, fill: number | null, width = 180, height = 18): string => {
  const pad = 8
  const span = width - pad * 2
  const xOf = (percent: number) => (pad + (span * Math.min(100, Math.max(0, percent))) / 100).toFixed(1)
  const mid = height / 2
  const track = `<rect x="${pad}" y="${mid - 2}" width="${span}" height="4" rx="2" fill="#8b949e" fill-opacity="0.4"/>`
  const full = fill === null ? '' : `<rect x="${pad}" y="${mid - 2}" width="${(Number(xOf(fill)) - pad).toFixed(1)}" height="4" rx="2" fill="${fill >= mark ? '#f85149' : '#4f8cff'}"/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${track}${full}<circle cx="${xOf(mark)}" cy="${mid}" r="6" fill="#e3b341" stroke="#ffffff" stroke-width="1.5"/></svg>`
}

// ── context compaction: Claude Code's own auto-compact, shown and set from the pane (after 0.19.0) ─────────────
// Claude Code compacts a conversation by itself when it comes near its compaction window. The pane shows where that
// window stands and who settled it, switches compaction on and off (the /config row), and moves the window by a step:
// the mark is kept in the project's SCV settings and reaches the running session through an environment variable.

// window: the model's context window. mark: the compaction window. buffer: the room the engine keeps under the mark
// — compaction fires at mark − buffer (null: the engine listed no such row). source: how the engine says the mark was
// settled. isOn · isLocked: the /config row that switches it (locked: a managed setting owns it, or there is no row).
export type CompactState = { window: number; mark: number; buffer: number | null; source: string; isOn: boolean; isLocked: boolean }

export const COMPACT_KEY = 'SCV_COMPACT_WINDOW'
export const COMPACT_ROW = 'autoCompact'
// The smallest mark the pane saves, and how far one press moves it (tokens).
export const COMPACT_MIN = 100_000
export const COMPACT_STEP = 100_000
// No model's window is this large: a mark from a mirror above it is no mark.
const COMPACT_ACT_MAX = 100_000_000

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0

// The compaction state out of a usage read that asked for the window by category, and the /config rows. null: the
// read carried no breakdown (an older Claude Code), so there is nothing to show. Without the row that switches it,
// it is on as the breakdown says and nothing can be pressed.
export const compactOf = (usage: unknown, rows: unknown): CompactState | null => {
  const context = isRecord(usage) && isRecord(usage.context) ? usage.context : null
  const breakdown = context && isRecord(context.breakdown) ? context.breakdown : null
  if (!context || !breakdown || !isCount(context.window) || !isCount(breakdown.rawMaxTokens)) return null
  const buffer = (Array.isArray(breakdown.categories) ? (breakdown.categories as unknown[]) : []).find(one => isRecord(one) && one.kind === 'buffer')
  const row = (Array.isArray(rows) ? (rows as unknown[]) : []).find(one => isRecord(one) && one.key === COMPACT_ROW)

  return {
    window: context.window,
    mark: breakdown.rawMaxTokens,
    buffer: isRecord(buffer) && typeof buffer.tokens === 'number' && buffer.tokens >= 0 ? buffer.tokens : null,
    source: typeof breakdown.autocompactSource === 'string' ? breakdown.autocompactSource : 'auto',
    isOn: isRecord(row) ? row.value === true : breakdown.isAutoCompactEnabled !== false,
    isLocked: isRecord(row) ? row.isLocked === true : true,
  }
}

// A compaction state a working session sent, read back: anything of another shape is no state.
export const parseCompact = (kept: unknown): CompactState | null => {
  if (!isRecord(kept) || !isCount(kept.window) || !isCount(kept.mark) || typeof kept.source !== 'string' || typeof kept.isOn !== 'boolean' || typeof kept.isLocked !== 'boolean') return null

  return { window: kept.window, mark: kept.mark, buffer: typeof kept.buffer === 'number' && kept.buffer >= 0 ? kept.buffer : null, source: kept.source, isOn: kept.isOn, isLocked: kept.isLocked }
}

// The mark the pane saved, as the project's settings text holds it. null: no settings text, no such key, or a value
// that is no whole count of tokens at or over the smallest mark.
export const compactWishFromSettings = (settingsText: string | null | undefined): number | null => {
  if (!settingsText) return null
  try {
    const one = JSON.parse(settingsText) as unknown
    if (!isRecord(one)) return null
    const kept = one[COMPACT_KEY]
    const tokens = typeof kept === 'number' ? kept : typeof kept === 'string' && /^[0-9]+$/.test(kept.trim()) ? Number(kept.trim()) : Number.NaN

    return Number.isInteger(tokens) && tokens >= COMPACT_MIN ? tokens : null
  } catch {
    return null
  }
}

// A count of tokens as a person reads it: '40만' in Korean (no language named is Korean, as the pane draws),
// '40万' in Japanese, '400K' · '1M' in any other language.
export const tokensWord = (tokens: number, language: string | null | undefined): string => {
  if (!language || language === 'korean') return `${Math.round(tokens / 10_000)}만`
  if (language === 'japanese') return `${Math.round(tokens / 10_000)}万`

  return tokens >= 1_000_000 && tokens % 100_000 === 0 ? `${tokens / 1_000_000}M` : `${Math.round(tokens / 1000)}K`
}

// Who settled the mark, in the pane's words. The environment variable holding the very mark the pane saved is the
// pane's own doing; holding any other value it is the person's.
export const compactSourceWord = (source: string, wish: number | null, mark: number): string =>
  source === 'env' ? (wish !== null && wish === mark ? 'SCV 창에서 정함' : '환경 변수가 정함') : source === 'settings' ? 'Claude Code 설정에서 정함' : 'Claude Code 기본값'

// Whether compaction comes before the context reset does: both on, and the place compaction fires at (the mark less
// the buffer) under the reset's mark (its percent of the model window). The words that say so, else null.
export const compactBeforeClear = (state: CompactState | null, light: LightSettings, language: string | null = null): string | null => {
  if (!state || !state.isOn || !light.isOn) return null
  const clearAt = (state.window * light.percent) / 100

  return state.mark - (state.buffer ?? 0) < clearAt ? `초기화(${tokensWord(clearAt, language)})보다 먼저 옴` : null
}

// How the pane stands toward the row: whether its buttons are drawn at all (a viewer whose working session takes no
// such press draws none), whether the project has a settings file to keep a mark in, and the language counts are in.
export type CompactView = { hasControls: boolean; hasSettings: boolean; language: string | null }
// label: the mark, '꺼짐' or '읽지 못함'. source: who settled the mark, a line of its own right under the mark (null: off, or
// nothing read). toggle: the switch button's label (null: none). step: the word between ◀ and ▶ (null: no such
// line). hasReset: the '기본값으로' button. notice: where compaction really fires, and that it comes before the reset
// when it does.
export type CompactRow = { label: string; source: string | null; toggle: '끄기' | '켜기' | null; step: string | null; hasReset: boolean; notice: string | null }

// The row's look, decided from the state, the reset's settings, the saved mark and the pane's standing. Off: '꺼짐'
// and the switch alone. A locked row: no switch. A mark the person's own environment variable settled: no ◀ ▶ and
// no way back to the default — the pane never writes over it. Nothing read: the words alone.
export const compactRowOf = (state: CompactState | null, light: LightSettings, wish: number | null, view: CompactView): CompactRow => {
  if (!state) return { label: '읽지 못함', source: null, toggle: null, step: null, hasReset: false, notice: null }
  const hasSwitch = view.hasControls && !state.isLocked
  if (!state.isOn) return { label: '꺼짐', source: null, toggle: hasSwitch ? '켜기' : null, step: null, hasReset: false, notice: null }
  const isPersons = state.source === 'env' && wish !== state.mark
  const hasStep = view.hasControls && view.hasSettings && !isPersons
  const fires = state.buffer === null ? null : `약 ${tokensWord(state.mark - state.buffer, view.language)} 토큰에서 압축됨`
  const before = compactBeforeClear(state, light, view.language)

  return {
    label: `${tokensWord(state.mark, view.language)} 토큰 기준`,
    source: compactSourceWord(state.source, wish, state.mark),
    toggle: hasSwitch ? '끄기' : null,
    step: hasStep ? tokensWord(state.mark, view.language) : null,
    hasReset: hasStep && wish !== null,
    notice: fires === null ? null : before ? `${fires} — ${before}` : fires,
  }
}

// The mark one press away (by: plus or minus a step; 0: the mark itself, put on a step): always a whole step, never
// under the smallest mark and never over the model window — a window that is no whole step is itself the top.
export const compactStep = (mark: number, by: number, window: number): number => {
  const next = by >= 0 ? Math.floor((mark + by) / COMPACT_STEP) * COMPACT_STEP : Math.ceil((mark + by) / COMPACT_STEP) * COMPACT_STEP

  return Math.max(COMPACT_MIN, Math.min(Math.max(window, COMPACT_MIN), next))
}

// SCV's own settings command that keeps the mark for the project, or (null) forgets it.
export const compactSaveArgv = (core: string, tokens: number | null): string[] =>
  tokens === null ? ['bash', `${core}/scripts/settings-set.sh`, '--unset', COMPACT_KEY] : ['bash', `${core}/scripts/settings-set.sh`, `${COMPACT_KEY}=${tokens}`]

// What to do with the environment variable that settles the mark, from the saved mark (wish) and what the variable
// holds now. The pane writes it only while it is empty or still holds the mark saved before (was: its own earlier
// write); any other value is the person's own and is kept. set: write the saved mark. unset: the saved mark is gone,
// so the pane's own write goes too.
export type CompactEnv = { do: 'set'; value: string } | { do: 'unset' } | { do: 'keep' }

export const compactEnvValue = (wish: number | null, envNow: string | null | undefined, was: number | null = null): CompactEnv => {
  const now = (envNow ?? '').trim()
  const isOwn = now === '' || (was !== null && now === String(was))
  if (!isOwn || now === (wish === null ? '' : String(wish))) return { do: 'keep' }

  return wish === null ? { do: 'unset' } : { do: 'set', value: String(wish) }
}

// ── where the session works: its folder and branch (pane 0.5.0) ──────────────────

// isBranch: false for a commit checked out with no branch (its first seven letters stand as the name).
export type BranchNow = { name: string; isBranch: boolean }
export type Place = { home: string | null; branch: BranchNow | null }

export const NO_PLACE: Place = { home: null, branch: null }

// The branch a repository's HEAD file names ('ref: refs/heads/<name>'), or the commit it holds with no branch.
export const branchOfHead = (text: string | null | undefined): BranchNow | null => {
  const line = ((text ?? '').trim().split('\n')[0] ?? '').trim()
  const named = /^ref: refs\/heads\/(.+)$/.exec(line)?.[1]
  if (named) return { name: named, isBranch: true }

  return /^[0-9a-f]{7,64}$/.test(line) ? { name: line.slice(0, 7), isBranch: false } : null
}

// Where a '.git' file points ('gitdir: <path>', as a worktree has), read against the folder that holds it.
export const gitDirOf = (text: string | null | undefined, dir: string): string | null => {
  const path = /^gitdir: (.+)$/m.exec(text ?? '')?.[1]?.trim()
  if (!path) return null

  return path.startsWith('/') ? path : `${dir}/${path}`
}

// The local branches `git branch --format=%(refname:short)` printed, one a line (the line for no branch left out).
export const parseBranches = (stdout: string): string[] => [
  ...new Set(
    stdout
      .split('\n')
      .map(line => line.trim())
      .filter(line => line !== '' && !line.startsWith('(')),
  ),
]

// A folder as a person reads it: the home folder is '~'.
export const shortPath = (path: string, home: string | null | undefined): string => (home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path)

// The line the pane shows after a press to change the branch: done, or git's own first reason for refusing.
export const switchNote = (input: { from: string | null; to: string; exitCode: number | null; stderr: string }) => {
  if (input.exitCode === 0) return `브랜치를 바꿈: ${input.from ?? '(없음)'} → ${input.to}`
  const why = input.stderr.split('\n').map(line => line.trim()).find(line => line !== '') ?? ''

  return `브랜치를 바꾸지 못함${why ? ` — ${cutLine(why, 160)}` : ''}`
}

const LIGHT_GAP_MS = 5 * 60_000

// Whether the conversation is made light now: switched on, at or over the mark, no turn running, and not within
// five minutes of the last time (a pass that did not bring it under the mark is not tried again at once).
export const lightDue = (settings: LightSettings, percent: number | null, isWorking: boolean, lastAt: number, at: number) =>
  settings.isOn && percent !== null && percent >= settings.percent && !isWorking && (lastAt === 0 || at - lastAt >= LIGHT_GAP_MS)

// How a conversation that is due is made light: cleared when SCV has a record the new conversation starts from,
// the engine's own summary when it has none (a clear would leave nothing), nothing when it is not due.
export type LightWay = 'clear' | 'summary' | 'none'

export const lightWay = (isDue: boolean, hasRecord: boolean): LightWay => (!isDue ? 'none' : hasRecord ? 'clear' : 'summary')

// Whether a clear really happened: the session was seen to end as a clear, or it goes on under another id. The
// command having returned is no proof by itself.
export const wasCleared = (seen: { isEndSeen: boolean; idBefore: string | null; idAfter: string | null }) =>
  seen.isEndSeen || (seen.idBefore !== null && seen.idAfter !== null && seen.idBefore !== seen.idAfter)

// What is kept in the store before a clear, for the conversation that starts after it: how full the conversation
// was, when the clear was asked for, and the work the turns left running.
// The tools that send the whole task list in one call: the desktop app's and the terminal's. A list built an item at
// a time (TaskCreate) is not sent again.
const LIST_TOOLS: readonly string[] = [PLAN_TOOL, 'TodoWrite']
const REPIN_ROOM = 50
const REPIN_WIDTH = 300

// The tool a call made the task list with, when it is one that sends the whole list at once; null for any other.
export const listToolOf = (tool: string): string | null => (LIST_TOOLS.includes(tool) ? tool : null)

// The task list to show again after a clear: the tool it was made with, and its items in order.
export type Repin = { tool: string; items: { content: string; status: Task['status'] }[] }

// The desktop app's wrap-up tool: the app checks every step of its task list off when the model calls it.
export const WRAP_TOOL = 'mcp__ccd_turn__wrap_up'

// A list is closed when the turn was wrapped up after the list last changed and no work is left running: the app
// then showed every step as done, whatever state the model had last sent. With work left running the list stands.
export const isListClosed = (isWrapped: boolean, board: JobBoard): boolean => isWrapped && board.jobs.length === 0 && board.extra === 0

// What is shown again after a clear: the list as it stands with the tool that made it — a list all done as well, so
// the person sees what was finished beside what is in progress and what is left. A closed list goes as all done.
// Null with no such tool or an empty list — then no turn is spent.
export const repinOf = (tasks: readonly Task[], tool: string | null, isClosed = false): Repin | null =>
  tool === null || tasks.length === 0
    ? null
    : { tool, items: tasks.slice(0, REPIN_ROOM).map(task => ({ content: cutLine(task.subject, REPIN_WIDTH), status: isClosed ? ('completed' as const) : task.status })) }

// A kept list read back: null for anything of another shape (a value an older version kept has none).
const parseRepin = (kept: unknown): Repin | null => {
  const one = (kept ?? {}) as { tool?: unknown; items?: unknown }
  if (typeof one.tool !== 'string' || listToolOf(one.tool) === null || !Array.isArray(one.items) || one.items.length === 0) return null
  const items = one.items as { content?: unknown; status?: unknown }[]
  if (!items.every(item => typeof item?.content === 'string' && TASK_STATES.includes(String(item.status)))) return null

  return { tool: one.tool, items: items.map(item => ({ content: String(item.content), status: item.status as Task['status'] })) }
}

export type ClearKept = { before: number | null; at: number; board: JobBoard; repin?: Repin; visuals?: VisualPick }

// What is kept right before a clear, from its parts: a list or pictures only when there are any, so a clear with
// neither keeps the very value it kept before pictures were carried.
export const clearKeptOf = (parts: { before: number | null; at: number; board: JobBoard; repin: Repin | null; pictures: VisualPick }): ClearKept => ({
  before: parts.before,
  at: parts.at,
  board: parts.board,
  ...(parts.repin ? { repin: parts.repin } : {}),
  ...(hasVisuals(parts.pictures) ? { visuals: parts.pictures } : {}),
})

const CLEAR_KEPT_MS = 2 * 60_000
const JOB_KINDS: readonly string[] = ['command', 'watch', 'terminal', 'agent']

// The kept values read back at `at`: null for anything of another shape, and for values kept longer ago than a
// clear takes (left by a clear that never came — not this conversation's).
export const parseClearKept = (kept: unknown, at: number): ClearKept | null => {
  const one = (kept ?? {}) as { before?: unknown; at?: unknown; board?: { jobs?: unknown; extra?: unknown } }
  if (typeof one.at !== 'number' || at - one.at > CLEAR_KEPT_MS || at < one.at) return null
  const jobs = (Array.isArray(one.board?.jobs) ? one.board.jobs : []).filter(
    (job): job is Job => typeof job?.id === 'string' && typeof job?.title === 'string' && JOB_KINDS.includes(job?.kind),
  )

  const repin = parseRepin((kept as { repin?: unknown } | null | undefined)?.repin)
  const visuals = parseVisualPick((kept as { visuals?: unknown } | null | undefined)?.visuals)

  return {
    before: typeof one.before === 'number' ? one.before : null,
    at: one.at,
    board: { jobs, extra: typeof one.board?.extra === 'number' ? one.board.extra : 0 },
    ...(repin ? { repin } : {}),
    ...(visuals ? { visuals } : {}),
  }
}

// How many steps of the list from before a clear are not finished.
export const repinOpen = (repin: Repin | null | undefined): number => (repin ? repin.items.filter(item => item.status !== 'completed').length : 0)

// What the model does once the list is shown again (the person's decision of 2026-12-01: a clear is no reason to stop
// or to ask again). With steps left: go on with them, a release included when it is one of them. With none left: read
// the last turn the record carries and say the next step in one line. Never a job the list did not hold.
const REPIN_GO =
  '끝나지 않은 단계를 묻지 않고 이어서 하세요. 방금까지의 대화는 이 대화 첫머리의 "[SCV resume]" 글에 있습니다 — 그 마지막 턴에서 이어 갑니다. 비웠다는 이유로 멈추거나 다시 묻지 마세요: 릴리스처럼 되돌릴 수 없는 단계도 남은 단계면 합니다. 목록에 없던 일을 새로 시작하지는 마세요.'
const REPIN_REST =
  '이 대화 첫머리의 "[SCV resume]" 글에서 마지막 턴을 읽고, 지금 상태와 다음 할 일을 한 줄로 알린 뒤 끝내세요. 목록에 없던 일을 새로 시작하지는 마세요.'

// The task list from before a clear, for the model alone: the tool to call and the very input to send it, one line,
// and what comes after the list is up. Null when there is no list to show again.
export const repinBrief = (repin: Repin | null | undefined): string | null => {
  if (!repin) return null
  const input =
    repin.tool === 'TodoWrite'
      ? { todos: repin.items.map(item => ({ content: item.content, status: item.status, activeForm: item.content })) }
      : { items: repin.items, scope: 'continuation' }

  return [
    `[SCV 비우기 전 할 일 목록] 대화를 비우기 전에 떠 있던 할 일 목록입니다. 대시보드가 곧 "<${REPIN_TAG}>" 로 감싼 글을 보내면, 첫 도구 호출로 ${repin.tool} 에 아래 값을 그대로 보내 목록을 다시 띄우세요. 그 뒤에는 ${repinOpen(repin) > 0 ? REPIN_GO : REPIN_REST}`,
    JSON.stringify(input),
  ].join('\n')
}

// What the model is handed after a clear, as one text: each part that is there, a blank line between. Null with none.
export const afterClearBrief = (...parts: (string | null)[]): string | null => {
  const there = parts.filter((part): part is string => part !== null && part !== '')

  return there.length === 0 ? null : there.join('\n\n')
}

// The prompt this mod sends right after its clear, so a turn starts: the model shows the list again and, with steps
// left, goes on with them (`open` is how many are not finished). One tag around it: SCV reads a prompt that is such a
// block alone as a machine's, not the person's. The list itself is in the brief above, not here.
export const REPIN_TAG = 'scv-dashboard'
// With pictures to draw again (`hasPictures`), they come right after the list and before anything else; with pictures
// and no list (`hasList` false), the pictures alone, then the state in one line.
const VISUAL_AGAIN = '이 대화 첫머리의 "[SCV 비우기 전 그림]" 안내대로 그림을 다시 그리세요. 그 다음에는 '
const VISUAL_REST =
  '이 대화 첫머리의 "[SCV resume]" 글에서 마지막 턴을 읽고, 지금 상태와 다음 할 일을 한 줄로 알린 뒤 끝내세요. 새 일을 시작하지는 마세요.'
export const afterClearPrompt = (open: number, hasPictures = false, hasList = true): string =>
  hasList
    ? `<${REPIN_TAG}>\n비우기 전 할 일 목록을 다시 띄우세요 — 목록과 방법은 이 대화 첫머리의 "[SCV 비우기 전 할 일 목록]" 안내에 있습니다. 첫 도구 호출로 띄운 뒤, ${hasPictures ? VISUAL_AGAIN : ''}${open > 0 ? REPIN_GO : REPIN_REST}\n</${REPIN_TAG}>`
    : `<${REPIN_TAG}>\n비우기 전에 그렸던 그림을 다시 그리세요 — 그림과 방법은 이 대화 첫머리의 "[SCV 비우기 전 그림]" 안내에 있습니다. 다시 그린 뒤, ${VISUAL_REST}\n</${REPIN_TAG}>`

const JOB_KIND_WORD: Record<Job['kind'], string> = { command: '명령', watch: '감시', terminal: '터미널 탭의 명령', agent: '하위 작업' }

// The subagents still running, as jobs for the list kept before a clear: each named by the task it was given, under
// the agent's id (the id its end notice names).
export const agentJobs = (agents: readonly AgentState[]): Job[] =>
  agents.map(agent => ({ id: agent.id, title: agent.name, kind: 'agent', startedAt: agent.at, changedAt: agent.at }))

// The background work the engine named as still in flight when a turn stopped: `now` at the last stop (at `at`),
// `ever` at any stop so far.
export type Flight = { ever: string[]; now: string[]; at: number }

const FLIGHT_ROOM = 200

// The flight after a turn stopped at `at`, from the list of in-flight work the engine gave with the stop. A stop
// that gave no list says nothing: the flight stays as it was.
export const flightOf = (before: Flight | null, tasks: unknown, at: number): Flight | null => {
  if (!Array.isArray(tasks)) return before
  const now = [...new Set(tasks.flatMap(task => (typeof task?.id === 'string' ? [task.id as string] : [])))]

  return { ever: [...(before?.ever ?? []).filter(id => !now.includes(id)), ...now].slice(-FLIGHT_ROOM), now, at }
}

// One terminal tab as the tab list tells it: isRunning null when the list could not tell.
export type TabSeen = { id: string; isRunning: boolean | null }

const jsonOf = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// The terminal's tabs, read from what the tab list tool answered (rows of tab_id · is_running_command, as the
// result itself or as JSON in its text). None for an answer of any other shape.
export const tabsOf = (ran: { result?: unknown; text?: string }): TabSeen[] => {
  const blocks = Array.isArray(ran.result) ? ran.result.map(block => (typeof block?.text === 'string' ? jsonOf(block.text) : null)) : []
  const rows = [ran.result, jsonOf(ran.text ?? ''), ...blocks].flatMap(value => (Array.isArray(value) ? value : []))

  return rows.flatMap(row => (typeof row?.tab_id === 'string' ? [{ id: row.tab_id as string, isRunning: typeof row.is_running_command === 'boolean' ? (row.is_running_command as boolean) : null }] : []))
}

// What can be told, before a clear, about ends nobody heard: the engine's in-flight list (null: it never gave one)
// and the terminal's tabs (none: not asked, or no answer).
export type EndFacts = { flight: Flight | null; tabs: readonly TabSeen[] }

// Whether a job is known to have ended. A terminal tab's command: the tab is listed with no command running in it.
// Any other job: the engine named it in flight at an earlier stop and no longer at the last one, and the job has
// not moved since that stop. Anything else is not known — a guess takes no job off the list.
export const hasEnded = (job: Job, facts: EndFacts): boolean =>
  job.kind === 'terminal'
    ? facts.tabs.some(tab => `tab:${tab.id}` === job.id && tab.isRunning === false)
    : facts.flight !== null && facts.flight.ever.includes(job.id) && !facts.flight.now.includes(job.id) && job.changedAt <= facts.flight.at

// The board without the jobs known to have ended: what the conversation after a clear is told of.
export const stillRunning = (board: JobBoard, facts: EndFacts): JobBoard => ({ jobs: board.jobs.filter(job => !hasEnded(job, facts)), extra: board.extra })

// The jobs a turn's stop shows to be over: the engine's list of work in flight, given with the stop, does not name
// them, and they started before the stop. This is how a job ends whose end notice never reached the mod (two
// notices that arrive together: the first has no turn of its own). A stop that gave no list says nothing. A job
// whose id the mod made up (the engine told it none), a terminal tab's command and a job started at or after the
// stop are not judged here.
export const jobsEndedByFlight = (board: JobBoard, tasks: unknown, at: number): { board: JobBoard; ended: Job[] } => {
  if (!Array.isArray(tasks)) return { board, ended: [] }
  const named = new Set(tasks.flatMap(task => (typeof task?.id === 'string' ? [task.id as string] : [])))
  const isOver = (job: Job) => job.kind !== 'terminal' && !/^(bash|watch)-\d+$/.test(job.id) && job.startedAt < at && !named.has(job.id)
  const ended = board.jobs.filter(isOver)

  return ended.length === 0 ? { board, ended } : { board: { jobs: board.jobs.filter(job => !isOver(job)), extra: board.extra }, ended }
}

// The jobs a turn's stop shows to be over by the terminal's tab list: a terminal tab's command whose tab is listed with
// no command running in it. A tab still running, a tab the list does not name, no list at all, and every job that is
// not a terminal tab's command stay as they are.
export const jobsEndedByTabs = (board: JobBoard, tabs: readonly TabSeen[]): { board: JobBoard; ended: Job[] } => {
  const isOver = (job: Job) => hasEnded(job, { flight: null, tabs }) && job.kind === 'terminal'
  const ended = board.jobs.filter(isOver)

  return ended.length === 0 ? { board, ended } : { board: { jobs: board.jobs.filter(job => !isOver(job)), extra: board.extra }, ended }
}

// The subagents a turn's stop shows to be over: still at work in the card, started before the stop, and named neither
// in the engine's list of work in flight given with the stop nor in the engine's own agent list (`listed`: the ids
// it lists, null when it could not be asked). This is how an agent ends whose turn end never reached the mod — the
// card said "at work" for hours. A stop that gave no list and an agent list that could not be read say nothing; an
// agent that ended or waits between turns is left as it is. The ones over end as done, at the stop.
export const agentsEndedByFlight = (agents: readonly AgentState[], tasks: unknown, listed: readonly string[] | null, at: number): { agents: readonly AgentState[]; ended: AgentState[] } => {
  if (!Array.isArray(tasks) || listed === null) return { agents, ended: [] }
  const named = new Set([...tasks.flatMap(task => (typeof task?.id === 'string' ? [task.id as string] : [])), ...listed])
  const isOver = (agent: AgentState) => !agent.outcome && agent.id !== '' && (agent.startedAt ?? agent.at) < at && !named.has(agent.id)
  const ended = agents.filter(isOver)

  return ended.length === 0 ? { agents, ended } : { agents: agents.map(agent => (isOver(agent) ? { ...agent, outcome: 'done' as const, endedAt: at, tool: '', target: '' } : agent)), ended }
}

// The work the turns left running, a line each for a conversation that knows nothing of it: what kind it is, its
// name, the file its output goes to when it has one, and for a subagent the id its end notice names.
export const jobLines = (board: JobBoard): string[] => [
  ...board.jobs.map(job => `- ${JOB_KIND_WORD[job.kind]}: ${cutLine(job.title, 200)}${job.output ? ` — 출력 파일 ${job.output}` : ''}${job.kind === 'agent' ? ` — 알림의 task-id ${job.id}` : ''}`),
  ...(board.extra > 0 ? [`- 그 밖에 ${board.extra}개 — 이름을 적어 두지 못함`] : []),
]

// Those lines under a heading, as the first text of the conversation after a clear; null when no work was left
// (then nothing is carried).
export const jobsBrief = (board: JobBoard): string | null => {
  const lines = jobLines(board)
  if (lines.length === 0) return null

  return [
    '[SCV 뒤에서 도는 일] 대화를 비우기 전의 턴이 남기고 간 일입니다. 아직 돌고 있을 수 있고, 끝났다는 알림이 이 대화로 올 수 있습니다 — 알림이 오면 아래의 일로 읽으세요. 이 목록만 보고 새 일을 시작하지는 마세요.',
    ...lines,
  ].join('\n')
}

type Said = { role: 'user' | 'assistant'; text: string; toolResults?: readonly unknown[] }

// The last few turns as plain text: what the person wrote and the last thing Claude said in that turn, each cut
// short. Tool calls and their results are left out — the record holds what was done.
export const lastTurns = (messages: readonly Said[], turns = 3, max = 1500): { role: 'user' | 'assistant'; text: string }[] => {
  const all: { user: string; answer: string }[] = []
  for (const one of messages) {
    const text = one.text.trim()
    if (one.role === 'user' && text !== '' && (one.toolResults?.length ?? 0) === 0) all.push({ user: text, answer: '' })
    else if (one.role === 'assistant' && text !== '' && all.length > 0) all[all.length - 1]!.answer = text
  }

  return all.slice(-turns).flatMap(turn => [
    { role: 'user' as const, text: cutLine(turn.user, max) },
    { role: 'assistant' as const, text: cutLine(turn.answer || '(이 턴의 답은 기록에 있음)', max) },
  ])
}

// One exchange of the main conversation: what the person wrote and the last thing Claude said in that turn, whole.
// user is empty for a turn the person did not start (the notice that a job ended, say).
// visuals: the pictures Claude drew in that turn with the drawing tool, in the order drawn — absent when none.
export type Talk = { user: string; answer: string; visuals?: Visual[] }

const TALK_ROOM = 3
const TALK_SIDE = 150
const NOT_TYPED = '(입력 없이 시작한 턴 — 일이 끝났다는 알림 등)'
const NO_ANSWER = '(답 글 없음)'
const MACHINE_TEXT = /^<[a-z][a-z-]*>/

// What a turn began with, as the person's own words: none when nothing was typed, or when a machine wrote the text
// (such a text opens with a tag).
export const typedBy = (text: string): string => (MACHINE_TEXT.test(text.trim()) ? '' : text.trim())

// The exchanges remembered with one more at the end, the newest few only. An exchange with neither side and no
// picture is not one.
export const keepTalk = (talks: readonly Talk[], talk: Talk, room = TALK_ROOM): Talk[] =>
  talk.user === '' && talk.answer === '' && (talk.visuals ?? []).length === 0 ? [...talks] : [...talks, talk].slice(-room)

// A picture Claude drew in the conversation with the drawing tool: the tool, the very input it was sent (whole, never
// cut or reworded), its title, how many characters that input takes written out, and when it was drawn.
export type Visual = { tool: string; input: { title: string; widget_code: string; loading_messages: string[] }; title: string; size: number; at: number }

// What is drawn again after a clear: the pictures to draw, in the order they were drawn, and the titles of the ones
// that could not be carried whole.
export type VisualPick = { shown: Visual[]; left: string[] }

// The drawing tool: the one tool whose call puts a picture in the conversation.
export const VISUAL_TOOL = 'mcp__visualize__show_widget'
// How many pictures are drawn again after a clear (the person's choice of 2026-12-01: the newest two).
export const VISUAL_ROOM = 2
// The largest input one picture may have to be carried: 20,000 characters of context after a clear arrived whole
// when measured (2026-12-01), and two pictures of this size stay under it.
export const VISUAL_LIMIT = 9_000
const VISUAL_TURN_ROOM = 12

// A tool call as a picture: one only for the drawing tool with picture code in it. The input keeps the three values
// the tool takes, as they were sent.
export const visualOf = (tool: string, input: Record<string, unknown>, at: number): Visual | null => {
  if (tool !== VISUAL_TOOL || typeof input.widget_code !== 'string' || input.widget_code === '') return null
  const title = typeof input.title === 'string' ? input.title : ''
  const sent = {
    title,
    widget_code: input.widget_code,
    loading_messages: Array.isArray(input.loading_messages) ? input.loading_messages.filter((line): line is string => typeof line === 'string') : [],
  }

  return { tool, input: sent, title, size: JSON.stringify(sent).length, at }
}

// The pictures of the turn now running with one more at the end, the newest few only.
export const keepVisual = (visuals: readonly Visual[], visual: Visual, room = VISUAL_TURN_ROOM): Visual[] => [...visuals, visual].slice(-room)

// An exchange with the pictures of its turn: the exchange as it is when the turn drew none.
export const talkWith = (talk: Talk, visuals: readonly Visual[]): Talk => (visuals.length === 0 ? talk : { ...talk, visuals: [...visuals] })

// The pictures to draw again, from the remembered exchanges: the newest `room` that can be carried whole, in the order
// they were drawn. A picture over `limit` is never cut — it is left out and its title kept, as long as a place was
// still open when it was met. Pictures older than the ones chosen are left out without a word.
export const visualsToShow = (talks: readonly Talk[], room = VISUAL_ROOM, limit = VISUAL_LIMIT): VisualPick =>
  talks
    .flatMap(talk => talk.visuals ?? [])
    .reduceRight<VisualPick>(
      (pick, visual) =>
        pick.shown.length >= room
          ? pick
          : visual.size > limit
            ? { shown: pick.shown, left: [visual.title, ...pick.left] }
            : { shown: [visual, ...pick.shown], left: pick.left },
      { shown: [], left: [] },
    )

// True when there is a picture to draw again or one to name.
export const hasVisuals = (pick: VisualPick | null | undefined): boolean => Boolean(pick) && (pick?.shown.length ?? 0) + (pick?.left.length ?? 0) > 0

const isVisual = (one: unknown): one is Visual => {
  const visual = (one ?? {}) as { tool?: unknown; input?: { title?: unknown; widget_code?: unknown; loading_messages?: unknown }; title?: unknown; size?: unknown; at?: unknown }

  return (
    visual.tool === VISUAL_TOOL &&
    typeof visual.title === 'string' &&
    typeof visual.size === 'number' &&
    typeof visual.at === 'number' &&
    typeof visual.input?.title === 'string' &&
    typeof visual.input?.widget_code === 'string' &&
    visual.input.widget_code !== '' &&
    Array.isArray(visual.input?.loading_messages) &&
    visual.input.loading_messages.every(line => typeof line === 'string')
  )
}

// Kept pictures read back: null for anything of another shape (a value an older version kept has none), and when
// nothing is left to draw or to name. One picture of a wrong shape takes the whole value with it — a part of it is
// not drawn.
export const parseVisualPick = (kept: unknown): VisualPick | null => {
  const one = (kept ?? {}) as { shown?: unknown; left?: unknown }
  if (!Array.isArray(one.shown) || !Array.isArray(one.left)) return null
  if (!one.shown.every(isVisual) || !one.left.every(title => typeof title === 'string')) return null
  const pick = { shown: one.shown as Visual[], left: one.left as string[] }

  return hasVisuals(pick) ? pick : null
}

// The pictures from before a clear, for the model alone: the tool to call and, a line each, the very input to send
// it — in the order to draw them — then the titles of the ones that were too large to carry. Null with neither.
export const visualBrief = (pick: VisualPick | null | undefined): string | null => {
  if (!pick || !hasVisuals(pick)) return null
  const head =
    pick.shown.length > 0
      ? `[SCV 비우기 전 그림] 대화를 비우기 전에 대화창에 그렸던 그림 ${pick.shown.length}개입니다. 대시보드가 곧 "<${REPIN_TAG}>" 로 감싼 글을 보내면, 아래 한 줄마다 ${VISUAL_TOOL} 을 한 번씩, 적힌 차례대로 부르세요 — 줄의 값을 글자 하나 바꾸지 않고 그대로 보냅니다. 새로 그리거나 고쳐 그리지 마세요.`
      : '[SCV 비우기 전 그림] 대화를 비우기 전에 대화창에 그렸던 그림이 있었지만 다시 그릴 수 있는 것이 없습니다.'
  const left = pick.left.length > 0 ? [`너무 커서 다시 그리지 못하는 그림(제목): ${pick.left.join(', ')} — 다시 그리지 못했다고 한 줄로 알리세요.`] : []

  return [head, ...pick.shown.map(visual => JSON.stringify(visual.input)), ...left].join('\n')
}

// What the person reads in the conversation right after a clear, a notice each: a heading, then every remembered
// exchange whole, oldest first. None when no exchange is remembered.
export const talkNotices = (talks: readonly Talk[], recordPath: string | null): string[] =>
  talks.length === 0
    ? []
    : [
        `[SCV] 대화를 비웠습니다. 비우기 전 마지막 대화 ${talks.length}개를 아래에 다시 보입니다 — Claude 는 이 글을 읽지 않고, 기록을 따로 받았습니다.${recordPath ? ` 전체 기록: ${recordPath}` : ''}`,
        ...talks.map((talk, index) =>
          [`── 직전 대화 ${index + 1} / ${talks.length} ──`, `나: ${talk.user || NOT_TYPED}`, '', `Claude: ${talk.answer || NO_ANSWER}`].join('\n'),
        ),
      ]

// The command this mod runs for itself right after its clear: every surface draws a command's output row, and that
// row is where the person reads the last exchanges. The words the conversation stores for the row, in place of the
// engine's own: one plain line, the only part of it the model reads.
export const TALK_COMMAND = 'scv-last-talk'
export const TALK_STORED = '[SCV] 비우기 전 마지막 대화를 화면에 다시 보였습니다 — 표시용 줄이며 할 일이 아닙니다.'
export const NO_TALK = '[SCV] 다시 보일 직전 대화가 없습니다.'

// A long text with its middle left out: the first and the last `room` characters, an ellipsis line between. A text of
// up to twice the room is whole.
export const trimTalk = (text: string, room = TALK_SIDE): string => {
  const letters = Array.from(text)

  return letters.length <= room * 2 ? text : `${letters.slice(0, room).join('')}\n…\n${letters.slice(-room).join('')}`
}

// What the conversation stores for the output row of this mod's command, the part every other screen and the model
// read: one plain line that says it is for show, then every remembered exchange with each side trimmed. The one
// plain line alone when no exchange is remembered.
export const storedTalkPage = (talks: readonly Talk[]): string =>
  talks.length === 0
    ? TALK_STORED
    : [
        `[SCV] 비우기 전 마지막 대화 ${talks.length}개의 앞뒤를 화면에 다시 보였습니다 — 표시용 줄이며 할 일이 아닙니다.`,
        ...talks.map((talk, index) =>
          [`── 직전 대화 ${index + 1} / ${talks.length} ──`, `나: ${trimTalk(talk.user) || NOT_TYPED}`, '', `Claude: ${trimTalk(talk.answer) || NO_ANSWER}`].join('\n'),
        ),
      ].join('\n\n')

// The last exchanges as one page for the conversation, markdown: the notices with a blank line between. '' when none.
export const talkPage = (talks: readonly Talk[], recordPath: string | null): string => talkNotices(talks, recordPath).join('\n\n')

const OUTPUT_OPEN = '<local-command-stdout>'
const OUTPUT_CLOSE = '</local-command-stdout>'

// Whether a stored row is the echo of a command (the row that names it, before its output).
export const isEchoOf = (text: string, command: string): boolean => text.includes(`<command-name>/${command}</command-name>`)

// Whether a stored row is the output row of this mod's own command: an output row that follows the command's echo,
// or one whose words name the command (the engine's line for a command no hook answered).
export const isTalkOutput = (text: string, isAfterEcho: boolean): boolean => text.includes(OUTPUT_OPEN) && (isAfterEcho || text.includes(`/${TALK_COMMAND} `))

// A stored output row with its words replaced: the tags around them stay. A text without the tags is replaced whole.
export const swapOutput = (text: string, words: string): string => {
  const from = text.indexOf(OUTPUT_OPEN)
  const to = text.lastIndexOf(OUTPUT_CLOSE)

  return from < 0 || to < from ? words : `${text.slice(0, from + OUTPUT_OPEN.length)}${words}${text.slice(to)}`
}

// The end of the conversation record, starting at a turn heading when one falls inside the part kept.
export const recordTail = (text: string | null | undefined, max = 12_000): string => {
  const whole = (text ?? '').trim()
  if (whole.length <= max) return whole
  const cut = whole.slice(-max)
  const at = cut.indexOf('\n## ')

  return (at >= 0 ? cut.slice(at + 1) : cut).trim()
}

// What stands in place of the older conversation: where the full record is, the plans in progress, and the
// record's last part. Written by SCV from its own files — no model summary.
export const resumeBrief = (input: { recordPath: string; tail: string; plans: readonly { title: string; status: string; done: number; total: number }[] }) =>
  [
    '[SCV 이어 하기] 대화가 길어져 SCV 가 앞부분을 기록으로 바꿔 끼웠습니다(모델이 쓴 요약이 아니라 SCV 가 매 턴 적어 둔 기록입니다).',
    `- 전체 기록: ${input.recordPath} — 더 앞의 내용이 필요하면 이 파일을 읽으세요.`,
    ...(input.plans.length > 0
      ? ['- 진행 중인 계획:', ...input.plans.map(plan => `  - ${plan.title} (${plan.status}, 단계 ${plan.done}/${plan.total})`)]
      : ['- 진행 중인 계획: 없음']),
    '- 아래 기록의 끝부분과 그 뒤의 최근 대화를 이어서 일하세요. 모르는 것은 추측하지 말고 기록 파일을 읽으세요.',
    '',
    '## 기록의 끝부분',
    input.tail,
  ].join('\n')

// The conversation as it reads afterwards: the brief, a word that it was read, then the last turns — a person's
// message and Claude's by turns, ending on Claude's.
export const lightMessages = (brief: string, turns: readonly { role: 'user' | 'assistant'; text: string }[]) =>
  [{ role: 'user' as const, text: brief }, { role: 'assistant' as const, text: '기록을 읽었음. 이어서 진행함.' }, ...turns].map(one => ({ ...one, toolUses: [] }))

// The names a pass's line starts with: a clear, and a pass that put a record or a summary in the older part's place.
export const LIGHT_SAID_NAMES = ['마지막 비우기', '마지막 줄이기'] as const

// The line the pane shows after a pass: how it was done, how full the conversation was and is, and how long it took.
// cleared: the conversation was cleared. records · summary: SCV's record or the engine's summary stands in for the
// older part — with isClearFailed, after a clear that was tried and did not happen, which the line says first.
export const lightNote = (input: {
  kind: 'cleared' | 'records' | 'summary' | 'skipped'
  before: number | null
  after: number | null
  ms: number
  isClearFailed?: boolean
}) => {
  if (input.kind === 'skipped') return input.isClearFailed ? '비우지 못했고 기록으로 바꿔 끼우지도 못함 — 다음 턴 끝에 다시 봄' : '가볍게 하지 못함 — 다음 턴 끝에 다시 봄'
  const size =
    input.before === null
      ? null
      : input.after !== null && input.after < input.before
        ? `${Math.round(input.before)}% → ${Math.round(input.after)}%`
        : input.kind === 'cleared'
          ? `${Math.round(input.before)}% 일 때`
          : `${Math.round(input.before)}%`
  const took = `${Math.max(1, Math.round(input.ms / 1000))}초 걸림`
  const how = input.kind === 'cleared' ? null : `${input.isClearFailed ? '비우지 못해 ' : ''}${input.kind === 'records' ? '기록으로 바꿈' : '요약함'}`

  return `${input.kind === 'cleared' ? LIGHT_SAID_NAMES[0] : LIGHT_SAID_NAMES[1]} ${[size, took, how].filter(one => one !== null).join(' · ')}`
}

// A pass's line as the pane draws it: its name (drawn as the other rows' names are) and the rest. A line with no
// such name — a pass that did not happen, a line from a session on an older pane — is all value.
export const lightSaidParts = (text: string): { name: string | null; value: string } => {
  const name = LIGHT_SAID_NAMES.find(one => text.startsWith(`${one} `))

  return name ? { name, value: text.slice(name.length + 1) } : { name: null, value: text }
}

// ── the word dictionary (after pane 0.5.0) ─────────────────────────────────────────
// A project's own words: when Claude is about to use the avoided word or a form of it, it says the other word.
// The file is scv/words/WORDS.tsv — a line per entry, four tab-separated fields: avoid · use · forms · note.

export type WordEntry = { avoid: string; use: string; forms: string[]; note: string }

// The forms of a word as written in one field: a comma-separated list, the empty ones left out.
const splitForms = (text: string) =>
  text
    .split(',')
    .map(one => one.trim())
    .filter(Boolean)

// The entries of the dictionary file: comment lines ('#') and empty lines are skipped, and so is a line without
// both words. The avoided word is the key: a later line with the same one replaces the earlier.
export const parseWords = (text: string | null | undefined): WordEntry[] => {
  const byAvoid = new Map<string, WordEntry>()
  for (const raw of (text ?? '').split('\n')) {
    const line = raw.replace(/\r$/, '')
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue
    const cols = line.split('\t')
    const avoid = (cols[0] ?? '').trim()
    const use = (cols[1] ?? '').trim()
    if (!avoid || !use) continue
    byAvoid.set(avoid, { avoid, use, forms: splitForms(cols[2] ?? ''), note: (cols[3] ?? '').trim() })
  }

  return [...byAvoid.values()]
}

// What the card writes for an entry: the two words on one line, its forms under it (null: none written yet).
export const wordLine = (entry: { avoid: string; use: string }) => `${entry.avoid} → ${entry.use}`
export const formsLine = (entry: { forms: readonly string[] }) => (entry.forms.length > 0 ? entry.forms.join(' · ') : null)

const WORDS_SHOWN = 8

// The entries a card lists: eight, the rest on a press.
export const wordsFold = (entries: readonly WordEntry[], isAll: boolean, max = WORDS_SHOWN) => {
  const shown = isAll ? [...entries] : entries.slice(0, max)

  return { shown, hidden: entries.length - shown.length }
}

// How the card takes a new entry: its own form where the surface draws a field; where it draws none, a button that
// puts the slash command into this session's prompt box — or, in a viewer session (whose prompt box is not the
// working session's), a line that says so. hidden: a viewer whose working session takes no presses.
export type WordsFormKind = 'form' | 'command' | 'none' | 'hidden'

export const wordsFormKind = (has: { controls: boolean; input: boolean; isMirror: boolean }): WordsFormKind =>
  !has.controls ? 'hidden' : has.input ? 'form' : has.isMirror ? 'none' : 'command'

const WORD_MAX = 80
const FORMS_MAX = 400

// Whether a text can be a field of the dictionary file: one line, no tab or other control character, not too long.
export const isWordText = (text: string, max = WORD_MAX) => text.length > 0 && text.length <= max && !/[\u0000-\u001f\u007f]/.test(text)

export type WordDraft = { avoid: string; use: string; forms: string }
export type WordCheck = { isOk: true; word: WordDraft } | { isOk: false; reason: string }

// What the person typed into the form, as an entry to save: both words there, each a single line the file can
// hold, the two not the same; the forms as a ', ' list. Else the reason, as the card says it. Nothing is run for
// a draft that does not pass.
export const checkWord = (draft: { avoid: unknown; use: unknown; forms?: unknown }): WordCheck => {
  if (typeof draft.avoid !== 'string' || typeof draft.use !== 'string' || (draft.forms !== undefined && typeof draft.forms !== 'string')) {
    return { isOk: false, reason: '저장하지 않음 — 글이 아닌 값' }
  }
  const avoid = draft.avoid.trim()
  const use = draft.use.trim()
  const formsText = typeof draft.forms === 'string' ? draft.forms : ''
  if (!avoid || !use) return { isOk: false, reason: '저장하지 않음 — 피할 말과 바꿀 말을 모두 적어 주세요' }
  if (/[\u0000-\u001f\u007f]/.test(`${avoid}${use}${formsText.trim()}`)) return { isOk: false, reason: '저장하지 않음 — 탭이나 줄바꿈은 넣을 수 없습니다' }
  if (avoid.length > WORD_MAX || use.length > WORD_MAX) return { isOk: false, reason: `저장하지 않음 — 낱말은 ${WORD_MAX}자까지` }
  if (avoid === use) return { isOk: false, reason: '저장하지 않음 — 피할 말과 바꿀 말이 같습니다' }
  const forms = splitForms(formsText).join(', ')
  if (forms.length > FORMS_MAX) return { isOk: false, reason: `저장하지 않음 — 변형은 모두 합쳐 ${FORMS_MAX}자까지` }

  return { isOk: true, word: { avoid, use, forms } }
}

// The command that saves an entry, one word each: SCV's own dictionary command, then every typed text as the value
// after its own flag — never part of a shell text. note: the note the entry being replaced had, kept.
export const wordsAddArgv = (core: string, word: WordDraft, note = '') => [
  'bash',
  `${core}/scripts/words.sh`,
  'add',
  '--avoid',
  word.avoid,
  '--use',
  word.use,
  ...(word.forms ? ['--forms', word.forms] : []),
  ...(note ? ['--note', note] : []),
]

// The command that takes an entry out, by its avoided word.
export const wordsRemoveArgv = (core: string, avoid: string) => ['bash', `${core}/scripts/words.sh`, 'remove', avoid]

// What goes into the prompt box where the pane cannot run SCV's command itself (no SCV found, or an older one).
export const wordsCommand = (word: { avoid: string; use: string }) => `/scv:words add ${word.avoid} → ${word.use}`
export const wordsRemoveCommand = (avoid: string) => `/scv:words remove ${avoid}`

export type WordsSaid = { kind: 'done'; line: string } | { kind: 'error'; line: string } | { kind: 'none' }

// What SCV's dictionary command said, as the card's one line: the entry it saved or removed, or its own reason for
// refusing. none: the command did not run, or wrote neither (an SCV without this command) — the caller then hands
// the work to the prompt box.
export const wordsSaid = (ran: { exitCode: number | null; stdout: string; stderr: string } | undefined): WordsSaid => {
  if (!ran) return { kind: 'none' }
  const said = `${ran.stdout}\n${ran.stderr}`
  const error = /^WORDS_ERROR:[ \t]*(.*)$/m.exec(said)
  if (error) return { kind: 'error', line: `사전을 바꾸지 못함 — ${error[1]?.trim() || '이유 없음'}` }
  const done = ran.exitCode === 0 ? /^WORDS_(SAVED|REMOVED):[ \t]*(.+)$/m.exec(ran.stdout) : null
  if (!done) return { kind: 'none' }

  return { kind: 'done', line: `${done[1] === 'SAVED' ? '저장함' : '지움'}: ${done[2]?.trim()}` }
}

// ── version row · update · reload ─────────────────────────────────────────────

// One installed part's version: the one running now and the newest released one; null where it was not read.
export type VersionPair = { now: string | null; latest: string | null }

// SCV's and the pane's versions, and when the newest ones were last looked up (0: never).
export type Versions = { scv: VersionPair; panel: VersionPair; checkedAt: number }

// What the update button is doing, and the one line under the version row (null: none). updated: a newer version
// was installed and the reload that starts it has not happened yet (the engine left it to the person's Enter).
export type UpdateRun = { state: 'idle' | 'checking' | 'updating' | 'reloading' | 'updated'; note: string | null }

export const NO_VERSIONS: Versions = { scv: { now: null, latest: null }, panel: { now: null, latest: null }, checkedAt: 0 }
export const NO_UPDATE_RUN: UpdateRun = { state: 'idle', note: null }

// How often the newest versions are looked up, and how long SCV's update may run before it is given up.
export const VERSION_CHECK_MS = 30 * 60 * 1000
export const UPDATE_TIMEOUT_MS = 180_000
export const VERSION_READ_TIMEOUT_MS = 15_000

// Where the pane's releases are tagged, and how its tags are named.
export const PANEL_REPO = 'https://github.com/wookiya1364/scv-mods.git'
export const PANEL_TAG_PREFIX = 'scv-dashboard--v'

// The built-in command that reads the installed plugins again, and what goes into the prompt box where the engine
// does not let a mod run it.
export const RELOAD_COMMAND = 'reload-plugins'
export const RELOAD_FILL = '/reload-plugins'

// The command that answers the pane's state as text (the pane is not drawn on a phone).
export const NOW_COMMAND = 'scv-now'

const VERSION_SHAPE = /^\d+\.\d+\.\d+$/

// A version of the shape x.y.z, else null.
export const cleanVersion = (value: unknown): string | null => (typeof value === 'string' && VERSION_SHAPE.test(value.trim()) ? value.trim() : null)

// Which of two versions is higher, by number (0.9.2 is below 0.10.0): negative, zero or positive.
export const compareVersions = (a: string, b: string): number => {
  const [x, y] = [a, b].map(one => one.split('.').map(Number))
  const at = [0, 1, 2].find(i => (x?.[i] ?? 0) !== (y?.[i] ?? 0))

  return at === undefined ? 0 : (x?.[at] ?? 0) - (y?.[at] ?? 0)
}

// The version a plugin's manifest (plugin.json) names; null for a text that is no manifest or names none.
export const manifestVersion = (text: string | null | undefined): string | null => {
  try {
    return cleanVersion((JSON.parse(text ?? '') as { version?: unknown } | null)?.version)
  } catch {
    return null
  }
}

// What SCV's update engine printed as its diagnosis: the installed version and the newest one (null where it
// could not read it). null: the text carries no installed version.
export const parseUpdateCheck = (text: string): VersionPair | null => {
  const now = cleanVersion(/^INSTALLED_VERSION:[ \t]*(\S+)/m.exec(text)?.[1])

  return now ? { now, latest: cleanVersion(/^LATEST_VERSION:[ \t]*(\S+)/m.exec(text)?.[1]) } : null
}

// The highest version among the pane's release tags, from `git ls-remote --tags` lines (or bare tag names); null
// when none of the lines is one of its tags.
export const latestTagVersion = (lines: string, prefix = PANEL_TAG_PREFIX): string | null =>
  lines.split('\n').reduce<string | null>((best, line) => {
    const tag = line.trim().split(/\s+/).at(-1)?.replace(/^refs\/tags\//, '') ?? ''
    const found = tag.startsWith(prefix) ? cleanVersion(tag.slice(prefix.length)) : null

    return found && (!best || compareVersions(found, best) > 0) ? found : best
  }, null)

// Both parts as one value.
export const versionsOf = (scv: VersionPair | null, panel: VersionPair | null, checkedAt: number): Versions => ({
  scv: scv ?? NO_VERSIONS.scv,
  panel: panel ?? NO_VERSIONS.panel,
  checkedAt,
})

// No running version was read, of SCV or of the pane: there is no row to draw, and nothing to look up for it.
export const isUnread = (versions: Versions): boolean => !versions.scv.now && !versions.panel.now

// A part has a newer release than the one running.
export const isNewer = (pair: VersionPair): boolean => Boolean(pair.now && pair.latest && compareVersions(pair.latest, pair.now) > 0)

// Either part has a newer release: the update button is on.
export const hasNewer = (versions: Versions): boolean => isNewer(versions.scv) || isNewer(versions.panel)

const pairWords = (name: string, pair: VersionPair): string | null => (pair.now ? `${name} ${pair.now}${isNewer(pair) ? ` → ${pair.latest}` : ''}` : null)

// The version row's text — 'scv 0.112.0 · panel 0.12.0', a newer release after an arrow — with only the parts that
// were read; null when neither was.
export const versionText = (versions: Versions): string | null => {
  const parts = [pairWords('scv', versions.scv), pairWords('panel', versions.panel)].filter((one): one is string => one !== null)

  return parts.length > 0 ? parts.join(' · ') : null
}

export type VersionRow = { text: string; isOn: boolean; isBusy: boolean; isUpdated: boolean; label: string; note: string | null }

// The version row as the pane draws it: its text, whether the update button is on (a newer release, nothing
// running, and not one already installed that only waits for the reload), the button's word, and the line under
// it. null: no version was read — no row.
export const versionRow = (versions: Versions, run: UpdateRun): VersionRow | null => {
  const text = versionText(versions)
  if (!text) return null
  const isUpdated = run.state === 'updated'
  const isBusy = run.state !== 'idle' && !isUpdated

  return { text, isOn: hasNewer(versions) && run.state === 'idle', isBusy, isUpdated, label: run.state === 'updating' ? '올리는 중…' : run.state === 'checking' ? '확인 중…' : '업데이트', note: run.note }
}

// What a working session sends of its version row, and that value as a viewer takes it: the versions read there and
// what its update button is doing, each field of the shape it must have (a version is a short text or null) — else
// null, and the viewer draws no row.
export type VersionWire = { versions: Versions; run: UpdateRun }
export const versionWire = (versions: Versions, run: UpdateRun): VersionWire => ({ versions, run })
const VERSION_TEXT_MAX = 40
const RUN_NOTE_MAX = 500
const RUN_STATES: readonly UpdateRun['state'][] = ['idle', 'checking', 'updating', 'reloading', 'updated']
const isVersionText = (value: unknown): value is string | null => value === null || (typeof value === 'string' && value.length <= VERSION_TEXT_MAX)
const pairOf = (value: unknown): VersionPair | null => (isRecord(value) && isVersionText(value.now) && isVersionText(value.latest) ? { now: value.now, latest: value.latest } : null)
export const takeVersionWire = (value: unknown): VersionWire | null => {
  if (!isRecord(value) || !isRecord(value.versions) || !isRecord(value.run)) return null
  const scv = pairOf(value.versions.scv)
  const panel = pairOf(value.versions.panel)
  const state = RUN_STATES.find(one => one === (value.run as Record<string, unknown>).state)
  const note = value.run.note
  if (!scv || !panel || !state || !(note === null || (typeof note === 'string' && note.length <= RUN_NOTE_MAX))) return null
  const checkedAt = typeof value.versions.checkedAt === 'number' && Number.isFinite(value.versions.checkedAt) ? value.versions.checkedAt : 0

  return { versions: { scv, panel, checkedAt }, run: { state, note } }
}

// The newer releases as one mark, so a release is announced once: '' when there is none.
export const noticeKey = (versions: Versions): string =>
  [isNewer(versions.scv) ? `scv@${versions.scv.latest}` : null, isNewer(versions.panel) ? `panel@${versions.panel.latest}` : null].filter(Boolean).join('|')

// The toast for a newer release not announced yet, with its mark to keep; null when there is none, or it was said.
export const newVersionNotice = (versions: Versions, saidKey: string | null | undefined): { text: string; key: string } | null => {
  const key = noticeKey(versions)
  if (!key || key === saidKey) return null
  const parts = [isNewer(versions.scv) ? pairWords('scv', versions.scv) : null, isNewer(versions.panel) ? pairWords('panel', versions.panel) : null].filter(Boolean)

  return { key, text: `SCV: 새 판이 나왔습니다 — ${parts.join(' · ')} · SCV 창의 업데이트 버튼을 누르세요` }
}

// SCV's update engine: its diagnosis (changes nothing), and the update itself (SCV, then every installed mod).
export const updateCheckArgv = (core: string) => ['bash', `${core}/scripts/update.sh`]
export const updateArgv = (core: string) => ['bash', `${core}/scripts/update.sh`, 'apply']

// The pane's release tags, read with git.
export const panelTagsArgv = (repo = PANEL_REPO) => ['git', 'ls-remote', '--tags', '--refs', repo]

export type UpdateResult = { isChanged: boolean; isFailed: boolean; line: string }

// What SCV's update engine did, from its RESULT lines and how it ended: whether anything moved to a newer version,
// whether a part failed, and the one line the pane shows.
export const parseUpdateResult = (ran: { exitCode: number | null; stdout: string; stderr: string } | undefined): UpdateResult => {
  if (!ran) return { isChanged: false, isFailed: true, line: '업데이트 실패 — 명령이 돌지 않았거나 3분 안에 끝나지 않음' }
  const results = ran.stdout.split('\n').flatMap(line => /^RESULT:[ \t]*(.+)$/.exec(line)?.[1]?.trim() ?? [])
  const moved = results.flatMap(one => {
    const found = /^(\S+) updated (\S+) -> (\S+)/.exec(one)

    return found ? [`${found[1]} ${found[2]} → ${found[3]}`] : []
  })
  const failed = results.find(one => /^\S+ failed\b/.test(one))
  const isFailed = ran.exitCode !== 0 || failed !== undefined
  const detail = /^DETAIL:[ \t]*(.+)$/m.exec(ran.stdout)?.[1]?.trim()
  if (isFailed) return { isChanged: moved.length > 0, isFailed, line: `업데이트 실패 — ${failed ?? detail ?? (ran.stderr.trim().split('\n')[0] || '이유를 읽지 못함')}${moved.length > 0 ? ` (올린 것: ${moved.join(' · ')})` : ''}` }

  return moved.length > 0 ? { isChanged: true, isFailed: false, line: `올림: ${moved.join(' · ')}` } : { isChanged: false, isFailed: false, line: '이미 최신 — 올릴 것이 없음' }
}

// What the engine answered to the reload command run by the pane: it reloaded only when it says so; any other
// answer (its refusal to a mod, in whatever words) is a refusal.
export const reloadOutcome = (text: string | null | undefined): 'reloaded' | 'refused' => (/^\s*Reloaded\b/.test(text ?? '') ? 'reloaded' : 'refused')

// The note that says the reload command was put into the prompt box is true only while the command is there. Once
// the box no longer holds it (the person pressed Enter, or took it out) the note goes: what an update said before it
// stays, and the row is idle again. null: nothing to change (another note, the command still there, a reload under way).
export const reloadNoteDone = (run: UpdateRun, boxText: string): UpdateRun | null => {
  const filled = reloadFallback('').line
  if (run.state === 'reloading' || !run.note?.endsWith(filled) || boxText.trim() === RELOAD_FILL) return null
  const lead = run.note.slice(0, -filled.length).replace(/ · $/, '')

  return { state: 'idle', note: lead || null }
}

// Where the engine refused: the command goes into an empty prompt box for the person's Enter; a draft is left alone.
export const reloadFallback = (draft: string): { isFill: boolean; line: string } =>
  draft.trim() === ''
    ? { isFill: true, line: `입력 칸에 ${RELOAD_FILL} 를 넣었습니다 — Enter 를 누르면 갱신됩니다` }
    : { isFill: false, line: `입력 칸에 쓰던 글이 있어 넣지 않았습니다 — 비운 뒤 ↻ 를 다시 누르거나 ${RELOAD_FILL} 를 치세요` }

// ── the fixed folder: an update reaches every open session with no reload ─────

// The mod's name in the fixed folder's engine, and the folder every fixed folder stands under.
const LIVE_MOD = 'scv-dashboard'
const LIVE_MARK = '/scv-live/'
const slashed = (path: string): string => path.replace(/\\/g, '/')

// Whether the pane runs from the fixed folder: the engine watches that folder, so a file an update writes there is
// read again by every open session with no command. An installed copy waits for a reload instead.
export const isLiveRoot = (root: string): boolean => slashed(root).includes(LIVE_MARK)

// SCV's engine for the fixed folder (beside its update engine): its state, or turning it on.
export const liveArgv = (core: string, op: 'status' | 'on'): string[] => ['bash', `${core}/scripts/live.sh`, op, LIVE_MOD]

export type LiveState = 'none' | 'off' | 'on'

// What that engine said of this pane's fixed folder: on (the settings name it), off, or none (an SCV without that
// engine: the command fails with no line of its own). A failure leaves it off, with what the engine says to do next
// (else its reason) as the line to show.
export const parseLive = (ran: { exitCode: number | null; stdout: string; stderr: string } | undefined): { state: LiveState; line: string | null } => {
  const stdout = ran?.stdout ?? ''
  const said = stdout.split('\n').flatMap(line => {
    const found = /^LIVE:[ \t]*(\S+)[ \t]+(\S+)[ \t]*(.*)$/.exec(line)

    return found && found[1] === LIVE_MOD ? [{ word: found[2] ?? '', rest: (found[3] ?? '').trim() }] : []
  })[0]
  if (!said || (said.word !== 'on' && said.word !== 'off' && said.word !== 'failed')) return { state: 'none', line: null }
  if (said.word !== 'failed') return { state: said.word, line: null }
  const next = /^NEXT:[ \t]*(.+)$/m.exec(stdout)?.[1]?.trim()

  return { state: 'off', line: next || said.rest || null }
}

export type LiveRow = { word: string; button: string | null; hint: string | null }

// The row under the version row: whether updates reach the open sessions by themselves. Only an off one has a button
// (turning it on adds two lines to the settings file, so it is the person's press). A session that already runs the
// pane from the fixed folder is on whatever was read; one opened before it was turned on still needs its reload.
// null: no row (an SCV without the engine).
export const liveRow = (state: LiveState, isHere: boolean): LiveRow | null => {
  if (isHere) return { word: '켜짐', button: null, hint: null }
  if (state === 'none') return null

  return state === 'on'
    ? { word: '새 세션부터', button: null, hint: '이 세션은 켜기 전에 열려 지금은 다시 불러와야 함' }
    : { word: '꺼짐', button: '켜기', hint: '켜면 업데이트가 열린 세션 모두에 입력 없이 적용됨 — 설정 파일에 두 줄을 더함' }
}

export const LIVE_ON_NOTE = '켰습니다 — 세션을 한 번 새로 열면 그때부터 적용됩니다'
export const APPLIED_LINE = '열린 세션 모두에 적용됨'

// What an update left to do for the sessions that are open. Each part that went up either reaches them by itself or
// waits for a reload: SCV reaches them when its hooks and command texts are relays that stayed the same (the engine
// says `RELAY: same`), a mod when its new files were written into the fixed folder (`LIVE: <mod> synced`) and this
// session reads its mods from there. 'applied': every part that went up reaches them — nothing to reload. Anything
// else, or nothing gone up: 'reload', as before.
export const applyOutcome = (stdout: string, isLive: boolean): 'applied' | 'reload' => {
  const lines = stdout.split('\n')
  const moved = lines.flatMap(line => /^RESULT:[ \t]*(\S+) updated /.exec(line)?.[1] ?? [])
  const isRelayed = lines.some(line => /^RELAY:[ \t]*same[ \t]*$/.test(line))
  const synced = new Set(lines.flatMap(line => /^LIVE:[ \t]*(\S+)[ \t]+synced\b/.exec(line)?.[1] ?? []))

  return moved.length > 0 && moved.every(name => (name === 'scv' ? isRelayed : isLive && synced.has(name))) ? 'applied' : 'reload'
}

// The fixed folder's copy keeps its values in a store file of its own, so what the installed copy kept (test runs,
// galleries, signals) is carried over once. Where the store files are, seen from the fixed folder: its settings
// folder's plugins/store. null: not a fixed folder.
export const liveStoreDir = (root: string): string | null => {
  const path = slashed(root).replace(/\/+$/, '')
  const at = path.lastIndexOf(LIVE_MARK)

  return at < 0 ? null : `${path.slice(0, at)}/plugins/store`
}

// The installed copy's store file among that folder's names: this mod's, not the fixed folder's own; the usual
// marketplace's first, else the first by name. null: none (the installed copy never kept a value).
export const storeFileOf = (names: readonly string[]): string | null => {
  const own = names.filter(name => name.startsWith(`${LIVE_MOD}_`) && name.endsWith('.json') && !name.startsWith(`${LIVE_MOD}_inline-`)).sort()

  return own.find(name => name.startsWith(`${LIVE_MOD}_scv-mods-`)) ?? own[0] ?? null
}

// The mark that the values were carried over (kept in the fixed folder's own store), and what to carry: each value
// of the old file whose key the new store does not have yet — a value written since is never overwritten.
export const LIVE_IMPORT_KEY = 'live-import'
export const importPlan = (old: unknown, have: readonly string[]): [string, unknown][] => {
  if (!isRecord(old)) return []
  const kept = new Set([...have, LIVE_IMPORT_KEY])

  return Object.entries(old).filter(([key]) => !kept.has(key))
}

// The plan the text state names: the one picked in the pane, else the first being worked on, else the first open.
// Its finished steps are counted as the pane counts them: the plan file's marks with Claude's step signals merged.
export const nowPlanOf = (plans: readonly Plan[], chosen: string | null, signals: readonly StepSignal[] = []): { title: string; done: number; total: number } | null => {
  const open = plans.filter(one => !one.isArchived)
  const picked = open.find(one => one.slug === chosen) ?? open.find(one => one.status === 'in_progress' || one.status === 'testing') ?? open[0]
  const plan = picked && mergeMarks(picked, signals)

  return plan ? { title: plan.title || plan.slug, done: plan.steps.filter(step => step.mark === 'done').length, total: plan.steps.length } : null
}

// isScvOff: SCV is turned off in this project — then that is said, and no plan.
export type NowView = { isScvOff?: boolean; version: string | null; plan: { title: string; done: number; total: number } | null; context: string | null; light: string | null; compact?: string | null; folder: string | null; branch: string | null }

// The first line of the text state: the app writes the mod's name before an answer's first line, so the values
// start on the second and line up.
export const NOW_TITLE = 'SCV 지금 상태'

// Whether a typed text is the text-state command and nothing else. The engine runs the command typed while it is
// idle; typed over a running turn in the desktop app it arrives as a plain prompt, which the pane then answers.
export const isNowAsk = (text: string): boolean => text.trim() === `/${NOW_COMMAND}`

// The pane's state as text, for where the pane is not drawn (a phone): a title, then one line for each value it has.
export const nowText = (view: NowView): string =>
  [
    NOW_TITLE,
    view.isScvOff ? 'SCV  끔' : null,
    view.version ? `버전  ${view.version}` : null,
    view.isScvOff ? null : view.plan ? `계획  ${view.plan.title} — ${view.plan.done}/${view.plan.total} 단계` : '계획  진행 중인 계획 없음',
    view.context ? `컨텍스트  ${view.context}${view.light ? ` · 컨텍스트 초기화 ${view.light}` : ''}${view.compact ? ` · 컨텍스트 압축 ${view.compact}` : ''}` : null,
    view.folder ? `폴더  ${view.folder}${view.branch ? ` · 브랜치 ${view.branch}` : ''}` : null,
  ]
    .filter((one): one is string => one !== null)
    .join('\n')

// ── gallery: what Claude drew and sent, kept for the project ─────────────────────
// The pictures drawn with the drawing tool and the picture, video and sound files sent to the person leave the screen
// when the conversation is cleared. The pane keeps them by project, shows the newest in a row of its own, and builds a
// page of them that Claude publishes as a private link — the phone draws no pane, and opens that link.
// page: an html file (a flow picture, a replay screen) shown in a frame from beside the gallery's page.
export type GalleryFileKind = 'image' | 'video' | 'audio' | 'page'
// link: an artifact Claude itself published — only its address is kept.
export type GalleryKind = 'picture' | GalleryFileKind | 'link'
// key: what makes two items one thing — a picture's title and code, a file's full path, a link's address.
// size: a file's size in bytes as it was when gathered, where the file was there to measure.
export type GalleryItem =
  | { kind: 'picture'; key: string; title: string; at: number; code: string }
  | { kind: GalleryFileKind; key: string; title: string; at: number; path: string; size?: number }
  | { kind: 'link'; key: string; title: string; at: number; url: string }
// url: where the gallery's page went up. up: the mark of what it went up with — a gallery with another mark holds
// something the page that is up does not. name: the gallery's own name, the title its page goes up under. slug ·
// version: what the publishing tool calls the page and the version of it that is up — the next publish names both.
// upName: the title the page is up under (another one than `name` is sent with the next publish). asked: the mark
// of what Claude was last asked to publish, where the mod cannot publish itself. closed: a gallery nothing is added
// to any more — full, or (moved) an address from before the tool changed, kept so the link is not lost.
// gone: how many things of a closed gallery left the store because the page that is up holds them (shelfTrimmed).
export type Gallery = { items: GalleryItem[]; url?: string; up?: string; name?: string; slug?: string; version?: string; upName?: string; asked?: string; closed?: 'full' | 'moved'; gone?: number }
export const NO_GALLERY: Gallery = { items: [] }
// The project's galleries: the one things are added to now, and the closed ones, oldest first, kept as they are.
export type GalleryShelf = { now: Gallery; closed: Gallery[] }
export const NO_SHELF: GalleryShelf = { now: NO_GALLERY, closed: [] }
export const GALLERY_ROOM = 60
export const GALLERY_CODE_ROOM = 1_500_000
// How many characters the closed galleries that are not up may take in the store together (shelfTrimmed).
export const GALLERY_UNSENT_ROOM = 500_000
export const GALLERY_FILE_LIMIT = 15 * 1024 * 1024
export const GALLERY_TOTAL_LIMIT = 60 * 1024 * 1024
export const GALLERY_COMMAND = 'scv-gallery'
export const GALLERY_DIR = 'scv/.gallery'
export const GALLERY_PAGE = `${GALLERY_DIR}/index.html`
export const GALLERY_TITLE = 'SCV 갤러리'
export const SEND_TOOL = 'SendUserFile'
// The tool that showed a page inside the app before the publishing tools changed (2026-12-06): only its open
// action is still asked for, and a session without it draws a link instead.
export const ARTIFACT_TOOL = 'Artifact'
// The tools that publish and read artifacts since then.
export const PUBLISH_TOOL = 'mcp__claude-artifacts__publish_files'
export const ARTIFACT_GET_TOOL = 'mcp__claude-artifacts__get_artifact'
export const ARTIFACT_LIST_TOOL = 'mcp__claude-artifacts__list_artifacts'
const ARTIFACT_SERVER = 'mcp__claude-artifacts__'
const ARTIFACT_WRITE_TOOLS: readonly string[] = [PUBLISH_TOOL, `${ARTIFACT_SERVER}publish_version`, `${ARTIFACT_SERVER}edit_version`]
export const galleryKey = (cwd: string) => `scv-dashboard:gallery:${cwd}`

const MEDIA_KINDS: Record<string, GalleryFileKind> = {
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image',
  mp4: 'video', webm: 'video', mov: 'video', m4v: 'video',
  mp3: 'audio', wav: 'audio', m4a: 'audio', ogg: 'audio', aac: 'audio', flac: 'audio',
  html: 'page', htm: 'page',
}
const galleryBaseName = (path: string) => path.split('/').pop() ?? path

// The kind of a file by the ending of its name; null for a file the gallery does not keep.
export const mediaKindOf = (name: string): GalleryFileKind | null => {
  const base = galleryBaseName(name)
  const dot = base.lastIndexOf('.')

  return dot <= 0 ? null : (MEDIA_KINDS[base.slice(dot + 1).toLowerCase()] ?? null)
}

// The files a send-file call carried, each with the words sent along; none for any other tool.
export const sentFilesOf = (tool: string, input: Record<string, unknown>): { path: string; caption: string }[] => {
  if (tool !== SEND_TOOL && !tool.endsWith(`__${SEND_TOOL}`)) return []
  const caption = typeof input.caption === 'string' ? input.caption.trim() : ''
  const files = Array.isArray(input.files) ? input.files : []

  return files.filter((one): one is string => typeof one === 'string' && one.trim() !== '').map(path => ({ path: path.trim(), caption }))
}

// A short mark of a text: equal texts get equal marks.
const markOf = (text: string): string => {
  let mark = 5381
  for (let i = 0; i < text.length; i += 1) mark = ((mark << 5) + mark + text.charCodeAt(i)) >>> 0

  return mark.toString(36)
}

// The files a step signal or a question card carried as evidence, each with the words sent along (`caption`: the
// step's name or the card's goal, where the caller put one in); none for any other tool.
export const evidenceFilesOf = (tool: string, input: Record<string, unknown>): { path: string; caption: string }[] => {
  if (tool !== STEP_TOOL && tool !== CARD_TOOL) return []
  const caption = typeof input.caption === 'string' ? input.caption.trim() : ''
  const files = Array.isArray(input.evidence) ? input.evidence : []

  return files.filter((one): one is string => typeof one === 'string' && one.trim() !== '').map(path => ({ path: path.trim(), caption }))
}

const ARTIFACT_URL = /https:\/\/claude\.ai\/[^\s"'<>)\\]*artifact[^\s"'<>)\\]*/

// What an artifact tool's answer says of the page: its address, and what the tool calls it (slug), the version that
// is up and its title, where the answer names them.
export type ArtifactSaid = { url?: string; slug?: string; version?: string; title?: string }
// The version an answer names: under `version`, else `version_id` or `versionId` (the tool's own words call it a
// "version id"; which key a publish answers with was not seen when this was written) — a text, or a number as text.
const artifactVersion = (one: Record<string, unknown>): string | null => {
  const found = [one.version, one.version_id, one.versionId].find(value => (typeof value === 'string' && value !== '') || typeof value === 'number')

  return found === undefined ? null : String(found)
}
const artifactFields = (one: Record<string, unknown>): ArtifactSaid => ({
  ...(typeof one.url === 'string' && one.url.startsWith('https://') ? { url: one.url } : {}),
  ...(typeof one.slug === 'string' && one.slug !== '' ? { slug: one.slug } : {}),
  ...(artifactVersion(one) === null ? {} : { version: artifactVersion(one) as string }),
  ...(typeof one.title === 'string' && one.title.trim() !== '' ? { title: one.title.trim() } : {}),
})
// Every record of an answer that names a page (by its address or its slug): the answer's own JSON, JSON kept as a
// text inside it (a tool result's content blocks), and lists of either.
const artifactRecords = (value: unknown, depth = 0): Record<string, unknown>[] => {
  if (depth > 5) return []
  if (typeof value === 'string') {
    const text = value.trim()
    if (!/^[[{]/.test(text)) return []
    try {
      return artifactRecords(JSON.parse(text) as unknown, depth + 1)
    } catch {
      return []
    }
  }
  if (Array.isArray(value)) return value.flatMap(one => artifactRecords(one, depth + 1))
  if (!isRecord(value)) return []
  if (typeof value.url === 'string' || typeof value.slug === 'string') return [value]

  return Object.values(value).flatMap(one => artifactRecords(one, depth + 1))
}
// An answer's text as records: the whole of it as JSON, else the JSON inside other words.
const artifactAnswer = (answer: string): Record<string, unknown>[] => {
  const whole = artifactRecords(answer)
  if (whole.length > 0) return whole
  const from = answer.search(/[[{]/)
  const to = Math.max(answer.lastIndexOf('}'), answer.lastIndexOf(']'))

  return from >= 0 && to > from ? artifactRecords(answer.slice(from, to + 1)) : []
}
// What a publish, an edit or a read of one artifact answered: the first page its JSON names, else an address found
// in its words alone; nothing for an answer that names no page.
export const artifactSaid = (answer: string): ArtifactSaid => {
  const found = artifactAnswer(answer)[0]
  if (found) return artifactFields(found)
  const url = answer.match(ARTIFACT_URL)?.[0]

  return url ? { url } : {}
}

// The page file of a gallery inside the project's gallery folder: the current one's, or a closed one's by its place
// among the closed (each has a file of its own, so two that go up after each other never share one).
export const galleryPageFile = (place: 'now' | number): string => (place === 'now' ? GALLERY_PAGE : `${GALLERY_DIR}/closed-${place}/index.html`)
const GALLERY_PAGE_FILE = /(?:^|\/)scv\/\.gallery\/(?:closed-(\d+)\/)?index\.html$/

// A publish of a gallery's own page — the mod's call, or Claude's when the mod asked it to: which gallery (the
// current one, or a closed one by its place), what the answer says of the page, and the title the call sent. null
// for any other call, and for an answer with no address.
export type GalleryPublishSeen = { place: 'now' | number; said: ArtifactSaid & { url: string }; slug?: string; title?: string }
export const galleryPublishedOf = (tool: string, input: Record<string, unknown>, answer: string): GalleryPublishSeen | null => {
  if (tool !== PUBLISH_TOOL) return null
  const files = Array.isArray(input.files) ? input.files : []
  const page = files.flatMap(one => (isRecord(one) && one.as === 'index.html' && typeof one.path === 'string' ? [one.path.match(GALLERY_PAGE_FILE)] : [])).find(found => found !== null)
  if (!page) return null
  const said = artifactSaid(answer)
  if (!said.url) return null

  return {
    place: page[1] === undefined ? 'now' : Number(page[1]),
    said: { ...said, url: said.url },
    ...(typeof input.slug === 'string' && input.slug !== '' ? { slug: input.slug } : {}),
    ...(typeof input.title === 'string' && input.title !== '' ? { title: input.title } : {}),
  }
}

// The name of the gallery a seen publish belongs to: the one the call named by its slug, else by its title (a
// first publish goes up under the gallery's name), else the one whose page file it sent. null: none of the shelf's.
export const publishedName = (shelf: GalleryShelf, seen: GalleryPublishSeen): string | null => {
  const all = [shelf.now, ...shelf.closed]
  const bySlug = seen.slug ? all.find(one => one.slug === seen.slug) : undefined
  const byTitle = seen.title ? all.find(one => one.name === seen.title) : undefined
  const byPlace = seen.place === 'now' ? shelf.now : shelf.closed[seen.place]

  return (bySlug ?? byTitle ?? byPlace)?.name ?? null
}

// The shelf after a publish of one gallery's page was seen to go up: that gallery keeps the page's address, what
// the tool calls it and the version that is up, the title it is up under, and — as what is up — the mark of what
// was sent (`mark`; absent: the mark of what Claude was asked to publish).
export const shelfPublished = (shelf: GalleryShelf, name: string, said: ArtifactSaid & { url: string }, sent: { mark?: string; title?: string }): GalleryShelf =>
  shelfWith(shelf, name, gallery => {
    const { asked, ...rest } = gallery
    const up = sent.mark ?? asked ?? gallery.up
    const upName = sent.title ?? said.title ?? gallery.upName

    return { ...rest, url: said.url, ...(said.slug ? { slug: said.slug } : {}), ...(said.version ? { version: said.version } : {}), ...(up ? { up } : {}), ...(upName ? { upName } : {}) }
  })

// An artifact Claude itself put up, as a gallery item: a publish or an edit whose answer names the page's address
// (titled as the answer says, else as the call did). null for any other call, for a publish of a gallery's own
// page, and for an answer with no address.
const artifactLinkOf = (tool: string, input: Record<string, unknown>, answer: string, at: number): GalleryItem | null => {
  if (!ARTIFACT_WRITE_TOOLS.includes(tool)) return null
  const files = Array.isArray(input.files) ? input.files : []
  if (files.some(one => isRecord(one) && typeof one.path === 'string' && GALLERY_PAGE_FILE.test(one.path))) return null
  const said = artifactSaid(answer)
  if (!said.url) return null

  return { kind: 'link', key: `l:${said.url}`, title: said.title ?? (typeof input.title === 'string' && input.title.trim() !== '' ? input.title.trim() : said.url), at, url: said.url }
}

// One tool call as gallery items: a picture the drawing tool drew; the picture, video, sound and page files a
// send-file call carried, or a step signal or a question card named as evidence (a path not from the root is under
// `cwd`; the same file named twice is one item); or the address of an artifact Claude published (`answer`: what the
// tool answered). Any other call, and any other file: none.
export const galleryItemsOf = (tool: string, input: Record<string, unknown>, at: number, cwd: string, answer = ''): GalleryItem[] => {
  const drawn = visualOf(tool, input, at)
  if (drawn) return [{ kind: 'picture', key: `p:${drawn.title}:${markOf(drawn.input.widget_code)}`, title: drawn.title.replace(/_/g, ' '), at, code: drawn.input.widget_code }]
  const link = artifactLinkOf(tool, input, answer, at)
  if (link) return [link]
  const kept = [...sentFilesOf(tool, input), ...evidenceFilesOf(tool, input)].flatMap(one => {
    const kind = mediaKindOf(one.path)

    return kind ? [{ ...one, kind }] : []
  })
  const items = kept.map((one): GalleryItem => {
    const full = one.path.startsWith('/') ? one.path : `${cwd ? `${cwd}/` : ''}${one.path}`
    const name = galleryBaseName(one.path)

    return { kind: one.kind, key: `f:${full}`, title: one.caption === '' ? name : kept.length > 1 ? `${one.caption} · ${name}` : one.caption, at, path: full }
  })

  return [...new Map(items.map(one => [one.key, one])).values()]
}

// The gallery with new items in: the same thing is kept once, as its newest; over the room the oldest leave, and over
// the room for picture code the oldest pictures leave.
export const keepGallery = (gallery: Gallery, items: readonly GalleryItem[], room = GALLERY_ROOM, codeRoom = GALLERY_CODE_ROOM): Gallery => {
  if (items.length === 0) return gallery
  const fresh = [...new Map(items.map(one => [one.key, one])).values()]
  const keys = new Set(fresh.map(one => one.key))
  const all = [...gallery.items.filter(one => !keys.has(one.key)), ...fresh].slice(-room)
  const fit = all.reduceRight<{ kept: GalleryItem[]; code: number }>(
    (acc, one) => {
      const size = one.kind === 'picture' ? one.code.length : 0

      return size > 0 && acc.code + size > codeRoom ? acc : { kept: [one, ...acc.kept], code: acc.code + size }
    },
    { kept: [], code: 0 },
  )

  return { ...gallery, items: fit.kept }
}

const isGalleryItem = (one: unknown): one is GalleryItem => {
  const item = (one ?? {}) as Record<string, unknown>
  if (typeof item.key !== 'string' || typeof item.title !== 'string' || typeof item.at !== 'number') return false
  if (item.kind === 'picture') return typeof item.code === 'string' && item.code !== ''
  if (item.kind === 'link') return typeof item.url === 'string' && item.url.startsWith('https://')

  return (item.kind === 'image' || item.kind === 'video' || item.kind === 'audio' || item.kind === 'page') && typeof item.path === 'string' && item.path !== ''
}

const GALLERY_TEXT_FIELDS = ['url', 'up', 'name', 'slug', 'version', 'upName', 'asked'] as const

// What the store holds, as one gallery: items of another shape are left out, a field of another shape is dropped,
// and anything else is an empty gallery.
export const parseGallery = (kept: unknown): Gallery => {
  const one = (kept ?? {}) as Record<string, unknown>
  const items = Array.isArray(one.items) ? one.items.filter(isGalleryItem) : []
  const texts = Object.fromEntries(GALLERY_TEXT_FIELDS.flatMap(field => (typeof one[field] === 'string' && one[field] !== '' ? [[field, one[field]]] : []))) as Partial<Record<(typeof GALLERY_TEXT_FIELDS)[number], string>>

  const gone = typeof one.gone === 'number' && Number.isInteger(one.gone) && one.gone > 0 ? { gone: one.gone } : {}

  return { items, ...texts, ...(one.closed === 'full' || one.closed === 'moved' ? { closed: one.closed } : {}), ...gone }
}

// What the store holds, as the project's galleries. The value is the current gallery itself with the closed ones
// under `closed` — so a value from before there was a shelf (one gallery, nothing closed) reads as a shelf of one
// with nothing lost.
export const parseShelf = (kept: unknown): GalleryShelf => {
  const closed = isRecord(kept) && Array.isArray(kept.closed) ? kept.closed.map(parseGallery).map(one => ({ ...one, closed: one.closed ?? ('full' as const) })) : []
  const { closed: _closed, ...now } = parseGallery(kept)

  return { now, closed }
}

// The project's galleries as the store keeps them (what parseShelf reads back).
export const shelfStored = (shelf: GalleryShelf): Omit<Gallery, 'closed'> & { closed: Gallery[] } => ({ ...shelf.now, closed: shelf.closed })

// How many things the project's galleries hold together, those only a gallery's page still holds included.
export const shelfCount = (shelf: GalleryShelf): number => [shelf.now, ...shelf.closed].reduce((sum, one) => sum + one.items.length + (one.gone ?? 0), 0)

// The mark of what a gallery holds: one text for its things and when each was made, so the same picture drawn again
// later changes it too.
export const galleryMark = (gallery: Gallery): string => markOf(gallery.items.map(one => `${one.key}@${one.at}`).join('|'))

// Whether the page that is up misses something: it went up once (there is a link), and the gallery holds something
// other than what it went up with. With no link nothing is up, so nothing is missed.
export const galleryStale = (gallery: Gallery): boolean => Boolean(gallery.url) && gallery.items.length > 0 && gallery.up !== galleryMark(gallery)

// Whether a gallery's page is to go up when a turn ends: it holds something the page that is up does not — or no
// page is up yet (the first publish is the mod's own too; a page starts private to its owner).
export const galleryDue = (gallery: Gallery): boolean => gallery.items.length > 0 && gallery.up !== galleryMark(gallery)

// The shelf without what the store need not keep. The engine keeps one store for all projects and refuses every
// write that would take it past 4,194,304 characters, so galleries must not pile up in it without end.
// - A closed gallery whose page is up with everything it holds is never sent again: its things leave the store.
//   Its name, its page's address and how many things it held stay.
// - A closed one that is not up is the only place its things are gathered. The newest of those always stays, the
//   older ones as long as they fit in `room` characters together; past that the oldest are emptied.
// The current gallery is never touched, and no row leaves: a closed gallery's place names its page file.
// Nothing to let go: the very same shelf, so that nothing is written.
export const shelfTrimmed = (shelf: GalleryShelf, room = GALLERY_UNSENT_ROOM): GalleryShelf => {
  const kept = shelf.closed.reduceRight<{ closed: Gallery[]; unsent: number; isTrimmed: boolean }>(
    (acc, one) => {
      const asIs = { ...acc, closed: [one, ...acc.closed] }
      if (one.items.length === 0) return asIs
      if (one.url && !galleryDue(one)) return { ...acc, closed: [{ ...one, items: [], gone: (one.gone ?? 0) + one.items.length }, ...acc.closed], isTrimmed: true }
      const unsent = acc.unsent + JSON.stringify(one.items).length

      return acc.unsent === 0 || unsent <= room ? { ...asIs, unsent } : { closed: [{ ...one, items: [] }, ...acc.closed], unsent, isTrimmed: true }
    },
    { closed: [], unsent: 0, isTrimmed: false },
  )

  return kept.isTrimmed ? { ...shelf, closed: kept.closed } : shelf
}

// The gallery marked as going up with everything it holds now.
export const galleryMarked = (gallery: Gallery): Gallery => ({ ...gallery, up: galleryMark(gallery) })

// ── the shelf: a full gallery is closed as it is and a new one opens ──────────────────────────────────────────

// A gallery's name: the title its page goes up under — the project's folder, the day it opened, its number that day.
export const galleryName = (project: string, yyyymmdd: string, n: number): string => `${GALLERY_TITLE}-${project ? `${project}-` : ''}${yyyymmdd}-v${n}`

// Where a name comes from: the project's folder name, and the person's clock (minutes ahead of UTC) for the day.
export type GalleryWhere = { project: string; offsetMinutes: number }
export type GalleryLimits = { room: number; codeRoom: number; totalLimit: number }
export const GALLERY_LIMITS: GalleryLimits = { room: GALLERY_ROOM, codeRoom: GALLERY_CODE_ROOM, totalLimit: GALLERY_TOTAL_LIMIT }

const galleryStamp = (at: number, offsetMinutes: number): string => new Date(at + offsetMinutes * 60_000).toISOString().slice(0, 10).replace(/-/g, '')

// The next free number for a day among the shelf's names: the first of a day is 1.
const nextGalleryNumber = (shelf: GalleryShelf, project: string, day: string): number => {
  const head = galleryName(project, day, 0).slice(0, -1)
  const used = [shelf.now, ...shelf.closed].flatMap(one => (one.name?.startsWith(head) && /^[0-9]+$/.test(one.name.slice(head.length)) ? [Number(one.name.slice(head.length))] : []))

  return Math.max(0, ...used) + 1
}

// The shelf with its current gallery named: one that has no name yet (the first one, or one from before galleries
// had names) is named by the day of its oldest thing — today with nothing in it — and the next free number of that day.
export const shelfNamed = (shelf: GalleryShelf, now: number, where: GalleryWhere): GalleryShelf => {
  if (shelf.now.name) return shelf
  const oldest = shelf.now.items.reduce((first, one) => Math.min(first, one.at), now)
  const day = galleryStamp(oldest, where.offsetMinutes)

  return { ...shelf, now: { ...shelf.now, name: galleryName(where.project, day, nextGalleryNumber(shelf, where.project, day)) } }
}

const itemCode = (one: GalleryItem): number => (one.kind === 'picture' ? one.code.length : 0)
const itemBytes = (one: GalleryItem): number => (one.kind === 'picture' || one.kind === 'link' ? 0 : (one.size ?? 0))

// Whether a gallery has room for one more thing: its count, the code of its pictures and the bytes of its files all
// stay within their limits with the thing in (a thing it already holds is counted once, as its newest).
const galleryFits = (gallery: Gallery, item: GalleryItem, limits: GalleryLimits): boolean => {
  const rest = gallery.items.filter(one => one.key !== item.key)
  const total = (size: (one: GalleryItem) => number) => rest.reduce((sum, one) => sum + size(one), size(item))

  return rest.length + 1 <= limits.room && total(itemCode) <= limits.codeRoom && total(itemBytes) <= limits.totalLimit
}

// The shelf with new items in. The same thing is kept once in the current gallery, as its newest. When a thing
// would take the current gallery past a limit (count, picture code, file bytes), that gallery is closed as it is —
// nothing leaves it — and a new one opens, named with today's date and the next number of that date; a gallery
// with nothing in it takes the thing whatever its size. An address that is one of the shelf's own pages is no item.
export const galleryRoll = (shelf: GalleryShelf, items: readonly GalleryItem[], now: number, where: GalleryWhere, limits: GalleryLimits = GALLERY_LIMITS): GalleryShelf => {
  const own = new Set([shelf.now, ...shelf.closed].flatMap(one => (one.url ? [one.url] : [])))
  const fresh = [...new Map(items.filter(one => one.kind !== 'link' || !own.has(one.url)).map(one => [one.key, one])).values()]

  return fresh.reduce((acc, item) => {
    const named = shelfNamed(acc, now, where)
    const put = (gallery: Gallery): Gallery => ({ ...gallery, items: [...gallery.items.filter(one => one.key !== item.key), item] })
    if (named.now.items.length === 0 || galleryFits(named.now, item, limits)) return { ...named, now: put(named.now) }
    const closed: Gallery[] = [...named.closed, { ...named.now, closed: 'full' }]
    const day = galleryStamp(now, where.offsetMinutes)

    return { closed, now: { items: [item], name: galleryName(where.project, day, nextGalleryNumber({ now: NO_GALLERY, closed }, where.project, day)) } }
  }, shelf)
}

// A gallery without the page it was up at: what it holds and its name stay, the address and all that went with it go.
export const galleryUnpublished = (gallery: Gallery): Gallery => {
  const { url: _url, up: _up, slug: _slug, version: _version, upName: _upName, asked: _asked, ...rest } = gallery

  return rest
}

// The shelf after a gallery's address was left behind (a page put up before the tool changed, which the new tool
// cannot find): the address stays on the shelf as a closed row of its own, last among the closed, and the gallery
// — with everything it holds — goes up anew as a page of its own. `name`: the gallery (absent: the current one).
// A gallery with no address, and a name the shelf does not hold: the shelf as it is.
export const galleryRehomed = (shelf: GalleryShelf, name: string | undefined = shelf.now.name): GalleryShelf => {
  const url = (shelf.now.name === name ? shelf.now : shelf.closed.find(one => one.name === name))?.url
  if (!url) return shelf
  const left: Gallery = { items: [], url, name: GALLERY_TITLE, closed: 'moved' }
  if (shelf.now.name === name) return { now: galleryUnpublished(shelf.now), closed: [...shelf.closed, left] }

  return { ...shelf, closed: [...shelf.closed.map(one => (one.name === name && one.closed !== 'moved' ? galleryUnpublished(one) : one)), left] }
}

// The rows of the gallery card, newest first: each gallery's name, what state it is in — the current one "지금
// 쌓이는 곳", a full one "가득 참", an address left behind "옛 주소" — and the https address of its page (null: not up).
export type GalleryRow = { name: string; kind: 'now' | 'full' | 'moved'; state: string; url: string | null }
const GALLERY_STATE: Record<GalleryRow['kind'], string> = { now: '지금 쌓이는 곳', full: '가득 참', moved: '옛 주소' }
export const galleryRowOf = (name: string, kind: GalleryRow['kind'], url: string | null): GalleryRow => ({ name, kind, state: GALLERY_STATE[kind], url })
export const galleryShelf = (shelf: GalleryShelf): GalleryRow[] => [
  ...(shelf.now.items.length > 0 || shelf.now.url ? [galleryRowOf(shelf.now.name ?? GALLERY_TITLE, 'now', galleryLink(shelf.now.url))] : []),
  ...[...shelf.closed].reverse().map(one => galleryRowOf(one.name ?? GALLERY_TITLE, one.closed === 'moved' ? 'moved' : 'full', galleryLink(one.url))),
]

// The galleries whose page is to go up, oldest first, each with its place on the shelf: a closed one that holds
// something its page does not (it goes up once more, and never after — nothing is added to it), then the current
// one. isTurnEnd false (a moment after something was gathered, the turn still going): only a page that is up
// already — a first publish waits for the turn's end.
export const shelfDue = (shelf: GalleryShelf, isTurnEnd: boolean): { place: 'now' | number; gallery: Gallery }[] => [
  ...shelf.closed.flatMap((gallery, place) => (gallery.closed !== 'moved' && galleryDue(gallery) && (isTurnEnd || gallery.url) ? [{ place, gallery }] : [])),
  ...(galleryDue(shelf.now) && (isTurnEnd || shelf.now.url) ? [{ place: 'now' as const, gallery: shelf.now }] : []),
]

// The shelf with one of its galleries changed, by its name (a name is given once and never to two galleries; a
// gallery's place changes when it is closed, its name does not). No gallery of that name: the shelf as it is.
export const shelfWith = (shelf: GalleryShelf, name: string, change: (gallery: Gallery) => Gallery): GalleryShelf =>
  shelf.now.name === name ? { ...shelf, now: change(shelf.now) } : { ...shelf, closed: shelf.closed.map(one => (one.name === name ? change(one) : one)) }

export const GALLERY_KIND_WORD: Record<GalleryKind, string> = { picture: '그림', image: '그림', video: '영상', audio: '소리', page: '페이지', link: '링크' }
type GalleryGroup = 'picture' | 'video' | 'audio' | 'page' | 'link'
const GALLERY_GROUPS: readonly GalleryGroup[] = ['picture', 'video', 'audio', 'page', 'link']
// The filter an item answers to: a drawn picture and a picture file are both pictures.
const galleryGroup = (kind: GalleryKind): GalleryGroup => (kind === 'image' ? 'picture' : kind)
const two = (value: number) => String(value).padStart(2, '0')
const galleryLocal = (at: number, offsetMinutes: number) => new Date(at + offsetMinutes * 60_000)
const galleryDay = (at: number, offsetMinutes: number) => galleryLocal(at, offsetMinutes).toISOString().slice(0, 10)
const galleryClock = (at: number, offsetMinutes: number) => `${two(galleryLocal(at, offsetMinutes).getUTCHours())}:${two(galleryLocal(at, offsetMinutes).getUTCMinutes())}`
// The date as a person writes it; with the year when it is not this year's.
const galleryDate = (at: number, offsetMinutes: number, now = at) => {
  const local = galleryLocal(at, offsetMinutes)
  const year = local.getUTCFullYear() === galleryLocal(now, offsetMinutes).getUTCFullYear() ? '' : `${local.getUTCFullYear()}년 `

  return `${year}${local.getUTCMonth() + 1}월 ${local.getUTCDate()}일`
}
// 오늘 · 어제, or the date for a day before that — in the person's own clock.
const galleryDayWord = (at: number, now: number, offsetMinutes: number): string =>
  galleryDay(at, offsetMinutes) === galleryDay(now, offsetMinutes) ? '오늘' : galleryDay(at, offsetMinutes) === galleryDay(now - 86_400_000, offsetMinutes) ? '어제' : galleryDate(at, offsetMinutes, now)
const newestFirst = (gallery: Gallery): GalleryItem[] => [...gallery.items].reverse().sort((a, b) => b.at - a.at)

// What goes up beside the page: for each file that can go, the path it is served at → where it is. A file that is not
// there, one over the size for one file, and one that would take the whole past its room are left out, each with the
// reason its card shows. The newest files take the room first.
export type GalleryPublish = { files: Record<string, string>; served: Record<string, string>; skipped: Record<string, string> }
const megabytes = (bytes: number) => `${Math.round(bytes / (1024 * 1024))}MB`
export const galleryPublishFiles = (
  gallery: Gallery,
  sizes: Readonly<Record<string, number | null | undefined>>,
  fileLimit = GALLERY_FILE_LIMIT,
  totalLimit = GALLERY_TOTAL_LIMIT,
): GalleryPublish => {
  const fit = gallery.items
    .map((item, index) => ({ item, index }))
    .reverse()
    .reduce<GalleryPublish & { total: number }>(
      (acc, { item, index }) => {
        if (item.kind === 'picture' || item.kind === 'link') return acc
        const size = sizes[item.path]
        const skip = (why: string) => ({ ...acc, skipped: { ...acc.skipped, [item.key]: why } })
        if (size === null || size === undefined) return skip('파일 없음 — 지워졌거나 옮겨졌습니다')
        if (size > fileLimit) return skip(`너무 큼 — ${megabytes(fileLimit)} 를 넘는 파일은 올리지 않습니다`)
        if (acc.total + size > totalLimit) return skip(`자리 없음 — 올리는 파일의 합계가 ${megabytes(totalLimit)} 를 넘습니다`)
        const name = `media/${index}-${galleryBaseName(item.path).replace(/[^A-Za-z0-9._-]/g, '_')}`

        return { ...acc, total: acc.total + size, files: { ...acc.files, [name]: item.path }, served: { ...acc.served, [item.key]: name } }
      },
      { files: {}, served: {}, skipped: {}, total: 0 },
    )

  return { files: fit.files, served: fit.served, skipped: fit.skipped }
}

const galleryEscape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// JSON that can sit inside a script element: no '<' (so nothing closes the element) and no line separators.
const galleryJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

const GALLERY_ICON: Record<GalleryGroup, string> = {
  page: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M3.5 9h17"/><path d="M7 13h6"/><path d="M7 16h9"/></svg>',
  link: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  picture: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M7 15.5l3.2-4 2.8 3 2-2.2 2 3.2"/><circle cx="8.6" cy="8.8" r="1.2"/></svg>',
  video: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M10.3 8.6l5 3.4-5 3.4z"/></svg>',
  audio: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 10v4h3l4 3.2V6.8L7.5 10z"/><path d="M15 9.2a4 4 0 0 1 0 5.6"/><path d="M17.6 6.8a7.4 7.4 0 0 1 0 10.4"/></svg>',
}

// The look of the page: every color is a token with a light and a dark value, and the viewer's own choice wins.
const GALLERY_LIGHT =
  '--bg:#f5f4ef;--panel:#ffffff;--fg:#1c1b19;--muted:#6a6862;--line:#dcd9cf;--chip:#ebe9e1;--on:#1c1b19;--on-fg:#ffffff;--picture:#5b43c9;--picture-soft:#ebe7fb;--video:#0a7f79;--video-soft:#dcf1ef;--audio:#b85c09;--audio-soft:#fae8d6;--page:#1f6fb8;--page-soft:#deebf8;--link:#a93a72;--link-soft:#f8e3ee'
const GALLERY_DARK =
  '--bg:#161614;--panel:#201f1d;--fg:#eeece6;--muted:#a09d95;--line:#35332f;--chip:#2a2926;--on:#eeece6;--on-fg:#161614;--picture:#b3a4f5;--picture-soft:#2c2650;--video:#6fd3cc;--video-soft:#10393a;--audio:#f0aa66;--audio-soft:#40280f;--page:#7fb8ee;--page-soft:#122c44;--link:#ef9cc4;--link-soft:#431a2f'
const GALLERY_STYLE = [
  `:root{${GALLERY_LIGHT};--font:"Inter",system-ui,-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif}`,
  `@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${GALLERY_DARK};color-scheme:dark}}`,
  `:root[data-theme="dark"]{${GALLERY_DARK};color-scheme:dark}`,
  'body{background:var(--bg);color:var(--fg);font-family:var(--font);font-size:15px;line-height:1.5}',
  '.wrap{max-width:880px;margin:0 auto;padding-block:20px 48px;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));display:flex;flex-direction:column;gap:16px}',
  '.head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}',
  '.head h1{font-size:22px;font-weight:600;margin:0;letter-spacing:-0.01em}',
  '.count{font-size:13px;color:var(--muted);font-variant-numeric:tabular-nums}',
  '#list{display:flex;flex-direction:column;gap:18px}',
  '.filters{display:flex;flex-wrap:wrap;gap:8px}',
  '.chip{font:inherit;font-size:13px;padding:6px 14px;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--fg);cursor:pointer;font-variant-numeric:tabular-nums}',
  '.chip.on{background:var(--on);color:var(--on-fg);border-color:var(--on)}',
  '.day{display:flex;flex-direction:column;gap:10px}',
  '.day h2{font-size:13px;font-weight:500;color:var(--muted);margin:0}',
  '.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}',
  '.card{font:inherit;text-align:left;display:flex;flex-direction:column;min-width:0;padding:0;border:1px solid var(--line);border-radius:14px;background:var(--panel);color:var(--fg);overflow:hidden;cursor:pointer;text-decoration:none}',
  '.card:hover{border-color:var(--muted)}',
  '.chip:focus-visible,.card:focus-visible,.back:focus-visible{outline:2px solid var(--picture);outline-offset:2px}',
  '.thumb{display:flex;align-items:center;justify-content:center;height:84px}',
  '.thumb.picture{background:var(--picture-soft);color:var(--picture)}',
  '.thumb.video{background:var(--video-soft);color:var(--video)}',
  '.thumb.audio{background:var(--audio-soft);color:var(--audio)}',
  '.thumb.page{background:var(--page-soft);color:var(--page)}',
  '.thumb.link{background:var(--link-soft);color:var(--link)}',
  '.thumb img{width:100%;height:84px;object-fit:cover;display:block}',
  '.name{font-size:14px;font-weight:500;padding:8px 10px 0;overflow-wrap:anywhere}',
  '.meta{font-size:12px;color:var(--muted);padding:2px 10px 10px;font-variant-numeric:tabular-nums}',
  '.empty{color:var(--muted);font-size:14px;margin:0}',
  '#viewer{display:flex;flex-direction:column;gap:10px}',
  '.back{font:inherit;font-size:14px;align-self:flex-start;padding:7px 14px;border-radius:999px;border:1px solid var(--line);background:var(--panel);color:var(--fg);cursor:pointer}',
  '#v-title{font-size:18px;font-weight:600;margin:0;overflow-wrap:anywhere}',
  '#v-meta{font-size:13px;color:var(--muted);margin:0}',
  '#v-body{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:10px;min-width:0}',
  '.stage{overflow-x:hidden;overflow-y:hidden}',
  '.stage.full{overflow-x:auto}',
  '#v-body .stage iframe{width:680px;height:320px;border:0;display:block;transform-origin:0 0}',
  '#v-body iframe.page{width:100%;height:78vh;min-height:360px;border:0;display:block;border-radius:8px;background:#ffffff}',
  '.tools{display:flex;gap:8px;flex-wrap:wrap}',
  '#v-body img,#v-body video{max-width:100%;display:block;margin:0 auto;border-radius:8px}',
  '#v-body audio{width:100%}',
  '.note{color:var(--muted);font-size:14px;margin:6px}',
].join('\n')

// What a drawn picture finds around it in its frame: the names its code uses for colors, type and spacing, with a
// light and a dark set, the classes its drawings use, and a plain look for its buttons.
const FRAME_LIGHT =
  ':root{--surface-0:#f1efe8;--surface-1:#faf9f5;--surface-2:#ffffff;--bg-neutral:#f1efe8;--bg-accent:#e6f1fb;--bg-danger:#fcebeb;--bg-success:#eaf3de;--bg-warning:#faeeda;--text-primary:#1c1b19;--text-secondary:#5f5e5a;--text-muted:#888780;--text-accent:#185fa5;--text-danger:#a32d2d;--text-success:#3b6d11;--text-warning:#854f0b;--border:#dedbd2;--border-strong:#c4c1b7;--border-stronger:#888780;--border-accent:#85b7eb;--border-danger:#f09595;--border-success:#97c459;--border-warning:#ef9f27;--fill-ghost-hover:rgba(0,0,0,.05)}'
const FRAME_DARK =
  ':root{color-scheme:dark;--surface-0:#161614;--surface-1:#1c1b19;--surface-2:#242321;--bg-neutral:#2c2c2a;--bg-accent:#0c447c;--bg-danger:#501313;--bg-success:#173404;--bg-warning:#412402;--text-primary:#eeece6;--text-secondary:#b4b2a9;--text-muted:#888780;--text-accent:#85b7eb;--text-danger:#f09595;--text-success:#97c459;--text-warning:#ef9f27;--border:#35332f;--border-strong:#4a4844;--border-stronger:#888780;--border-accent:#185fa5;--border-danger:#a32d2d;--border-success:#3b6d11;--border-warning:#854f0b;--fill-ghost-hover:rgba(255,255,255,.07)}'
const FRAME_RAMPS: Record<string, [string, string, string, string, string, string]> = {
  purple: ['#EEEDFE', '#534AB7', '#3C3489', '#3C3489', '#AFA9EC', '#CECBF6'],
  teal: ['#E1F5EE', '#0F6E56', '#085041', '#085041', '#5DCAA5', '#9FE1CB'],
  coral: ['#FAECE7', '#993C1D', '#712B13', '#712B13', '#F0997B', '#F5C4B3'],
  pink: ['#FBEAF0', '#993556', '#72243E', '#72243E', '#ED93B1', '#F4C0D1'],
  gray: ['#F1EFE8', '#5F5E5A', '#444441', '#444441', '#B4B2A9', '#D3D1C7'],
  blue: ['#E6F1FB', '#185FA5', '#0C447C', '#0C447C', '#85B7EB', '#B5D4F4'],
  green: ['#EAF3DE', '#3B6D11', '#27500A', '#27500A', '#97C459', '#C0DD97'],
  amber: ['#FAEEDA', '#854F0B', '#633806', '#633806', '#EF9F27', '#FAC775'],
  red: ['#FCEBEB', '#A32D2D', '#791F1F', '#791F1F', '#F09595', '#F7C1C1'],
}
const frameRamps = (isDark: boolean) =>
  Object.entries(FRAME_RAMPS)
    .map(([name, [fill, line, ink, darkFill, darkLine, darkInk]]) => {
      const [f, l, i] = isDark ? [darkFill, darkLine, darkInk] : [fill, line, ink]

      return `.c-${name} rect,.c-${name} circle,.c-${name} ellipse,rect.c-${name},circle.c-${name},ellipse.c-${name}{fill:${f};stroke:${l}}.c-${name} text{fill:${i}}`
    })
    .join('')
const FRAME_BASE =
  ':root{--font-sans:system-ui,-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;--font-mono:ui-monospace,Menlo,monospace;--font-voice:Georgia,serif;--radius:8px;--pad-sm:6px;--pad-md:10px;--pad-lg:16px;--pad-xl:24px;--gap-xs:4px;--gap-sm:8px;--gap-md:12px;--gap-lg:16px;--gap-xl:24px}' +
  'body{margin:0;padding:6px;background:var(--surface-1);color:var(--text-primary);font-family:var(--font-sans);font-size:16px;line-height:1.7}' +
  'h1,h2,h3{font-weight:500;color:var(--text-primary)}h1{font-size:22px}h2{font-size:18px}h3{font-size:16px}' +
  '.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
  'button{font:inherit;font-size:14px;height:36px;padding:0 14px;border-radius:var(--radius);border:.5px solid var(--border-strong);background:transparent;color:var(--text-primary)}' +
  'input,select,textarea{font:inherit;color:var(--text-primary);background:var(--surface-2);border:.5px solid var(--border-strong);border-radius:var(--radius)}' +
  'svg{max-width:100%;height:auto}svg text{font-family:var(--font-sans)}' +
  'svg text.t{fill:var(--text-primary);font-size:14px}svg text.ts{fill:var(--text-secondary);font-size:12px}svg text.th{fill:var(--text-primary);font-size:14px;font-weight:500}'
// Inside the frame: the two calls a picture may make do nothing here, and the frame says how tall its picture is.
const FRAME_SCRIPT =
  'window.sendPrompt=function(){};window.openLink=function(){};(function(){function say(){parent.postMessage({scvHeight:Math.ceil(document.documentElement.scrollHeight)},"*")}' +
  'window.addEventListener("load",say);if(window.ResizeObserver)new ResizeObserver(say).observe(document.documentElement);setTimeout(say,300)})()'

// The page's own script: the filter, and the viewer that takes the list's place when a card is pressed.
const GALLERY_SCRIPT = [
  '(function(){',
  'var data=JSON.parse(document.getElementById("gallery-data").textContent);',
  'var frames=JSON.parse(document.getElementById("gallery-frame").textContent);',
  'var list=document.getElementById("list"),viewer=document.getElementById("viewer"),body=document.getElementById("v-body"),zoom=document.getElementById("v-zoom"),full=false,tall=320;',
  'function fit(){var f=body.querySelector(".stage iframe");if(!f)return;var st=f.parentNode,s=full?1:Math.min(1,st.clientWidth/680);f.style.transform="scale("+s+")";st.style.height=Math.ceil(tall*s)+"px";st.classList.toggle("full",full);zoom.textContent=full?"화면에 맞춤":"원래 크기로"}',
  'function isDark(){var t=document.documentElement.getAttribute("data-theme");return t?t==="dark":!!(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)}',
  'function frameDoc(code){var open="<scr"+"ipt>",close="</scr"+"ipt>";return "<!doctype html><meta charset=\\"utf-8\\"><style>"+(isDark()?frames.dark:frames.light)+frames.base+"</style><body>"+code+open+frames.script+close}',
  'function show(i){var it=data[i];if(!it)return;document.getElementById("v-title").textContent=it.t;document.getElementById("v-meta").textContent=it.m;body.textContent="";var el;',
  'if(it.x){el=document.createElement("p");el.className="note";el.textContent=it.x}',
  'else if(it.k==="picture"){var fr=document.createElement("iframe");fr.setAttribute("sandbox","allow-scripts");fr.setAttribute("title",it.t);fr.srcdoc=frameDoc(it.c);el=document.createElement("div");el.className="stage";el.appendChild(fr)}',
  'else if(it.k==="page"){el=document.createElement("iframe");el.className="page";el.setAttribute("sandbox","allow-scripts");el.setAttribute("title",it.t);el.src=it.s}',
  'else if(it.k==="image"){el=document.createElement("img");el.src=it.s;el.alt=it.t}',
  'else if(it.k==="video"){el=document.createElement("video");el.controls=true;el.setAttribute("playsinline","");el.src=it.s}',
  'else{el=document.createElement("audio");el.controls=true;el.src=it.s}',
  'body.appendChild(el);full=false;tall=320;zoom.hidden=!(it.k==="picture"&&!it.x);list.hidden=true;viewer.hidden=false;fit();window.scrollTo(0,0)}',
  'function back(){body.textContent="";viewer.hidden=true;list.hidden=false}',
  'function filter(kind){var chips=document.querySelectorAll(".chip");for(var i=0;i<chips.length;i++){var on=chips[i].getAttribute("data-filter")===kind;chips[i].classList.toggle("on",on);chips[i].setAttribute("aria-pressed",on?"true":"false")}',
  'var days=document.querySelectorAll(".day");for(var d=0;d<days.length;d++){var cards=days[d].querySelectorAll(".card"),shown=0;for(var c=0;c<cards.length;c++){var hide=kind!=="all"&&cards[c].getAttribute("data-group")!==kind;cards[c].hidden=hide;if(!hide)shown++}days[d].hidden=shown===0}}',
  'window.addEventListener("message",function(e){var f=body.querySelector(".stage iframe");if(f&&e.source===f.contentWindow&&e.data&&typeof e.data.scvHeight==="number"){tall=Math.min(Math.max(e.data.scvHeight,120),6000);f.style.height=tall+"px";fit()}});',
  'window.addEventListener("resize",fit);',
  'document.addEventListener("click",function(e){var t=e.target;if(!t||!t.closest)return;var card=t.closest(".card");if(card){if(card.hasAttribute("href"))return;show(Number(card.getAttribute("data-i")));return}var chip=t.closest(".chip");if(chip){filter(chip.getAttribute("data-filter"));return}if(t.closest("#v-zoom")){full=!full;fit();return}if(t.closest(".back"))back()});',
  '})();',
].join('\n')

// The gallery page: the count, a filter by kind, the items by day with the newest first, a card for each, and a viewer
// a pressed card opens — a picture drawn in a frame of its own, a file shown or played from beside the page, a page
// (html) opened in a frame from its own file beside the page. A link's card is the link itself: it goes to the
// address. The page names no folder of the person's machine: a file is known by its served path alone.
export const galleryPage = (gallery: Gallery, publish: GalleryPublish, now: number, offsetMinutes: number): string => {
  const items = newestFirst(gallery)
  const title = galleryEscape(gallery.name ?? GALLERY_TITLE)
  const counts = items.reduce<Record<string, number>>((acc, one) => ({ ...acc, [galleryGroup(one.kind)]: (acc[galleryGroup(one.kind)] ?? 0) + 1 }), {})
  const metaOf = (one: GalleryItem) => `${GALLERY_KIND_WORD[one.kind]} · ${galleryDayWord(one.at, now, offsetMinutes) === '오늘' ? '' : `${galleryDate(one.at, offsetMinutes, now)} `}${galleryClock(one.at, offsetMinutes)}`
  const data = items.map(one => ({
    k: one.kind,
    t: one.title,
    m: metaOf(one),
    ...(one.kind === 'picture'
      ? { c: one.code }
      : one.kind === 'link'
        ? { u: one.url }
        : publish.served[one.key]
          ? { s: publish.served[one.key] }
          : { x: publish.skipped[one.key] ?? '파일 없음 — 지워졌거나 옮겨졌습니다' }),
  }))
  const chips = [
    '<button type="button" class="chip on" data-filter="all" aria-pressed="true">전체</button>',
    ...GALLERY_GROUPS.filter(group => (counts[group] ?? 0) > 0).map(group => `<button type="button" class="chip" data-filter="${group}" aria-pressed="false">${GALLERY_KIND_WORD[group]} ${counts[group]}</button>`),
  ]
  const cardOf = (one: GalleryItem, index: number) => {
    const group = galleryGroup(one.kind)
    const served = one.kind === 'image' ? publish.served[one.key] : undefined
    const thumb = served ? `<span class="thumb ${group}"><img src="${galleryEscape(served)}" alt="" loading="lazy"></span>` : `<span class="thumb ${group}">${GALLERY_ICON[group]}</span>`
    const inside = `${thumb}<span class="name">${galleryEscape(one.title)}</span><span class="meta">${galleryEscape(metaOf(one))}</span>`

    return one.kind === 'link'
      ? `<a class="card" data-group="${group}" href="${galleryEscape(one.url)}" rel="noopener noreferrer">${inside}</a>`
      : `<button type="button" class="card" data-group="${group}" data-i="${index}">${inside}</button>`
  }
  const days = items.reduce<{ day: string; label: string; cards: string[] }[]>((acc, one, index) => {
    const day = galleryDay(one.at, offsetMinutes)
    const word = galleryDayWord(one.at, now, offsetMinutes)
    const label = word === '오늘' || word === '어제' ? `${word} · ${galleryDate(one.at, offsetMinutes, now)}` : word
    const last = acc[acc.length - 1]

    return last && last.day === day ? [...acc.slice(0, -1), { ...last, cards: [...last.cards, cardOf(one, index)] }] : [...acc, { day, label, cards: [cardOf(one, index)] }]
  }, [])
  const frames = { light: FRAME_LIGHT + frameRamps(false), dark: FRAME_DARK + frameRamps(true), base: FRAME_BASE, script: FRAME_SCRIPT }

  return [
    // the publishing tool takes a page only as a whole HTML document: the doctype says it is one
    '<!DOCTYPE html>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${title}</title>`,
    '<meta name="claude:viewport-fit-sides" content="cover">',
    `<style>\n${GALLERY_STYLE}\n</style>`,
    '<div class="wrap">',
    `<header class="head"><h1>${title}</h1><span class="count">자료 ${items.length}개</span></header>`,
    '<div id="list">',
    `<div class="filters" role="group" aria-label="종류로 걸러 보기">${chips.join('')}</div>`,
    ...(items.length === 0 ? ['<p class="empty">아직 모인 자료가 없습니다.</p>'] : days.map(one => `<section class="day"><h2>${galleryEscape(one.label)}</h2><div class="grid">${one.cards.join('')}</div></section>`)),
    '</div>',
    '<div id="viewer" hidden><div class="tools"><button type="button" class="back">← 목록으로</button><button type="button" class="back" id="v-zoom" hidden>원래 크기로</button></div><h2 id="v-title"></h2><p id="v-meta"></p><div id="v-body"></div></div>',
    '</div>',
    `<script type="application/json" id="gallery-data">${galleryJson(data)}</script>`,
    `<script type="application/json" id="gallery-frame">${galleryJson(frames)}</script>`,
    `<script>\n${GALLERY_SCRIPT}\n</script>`,
    '',
  ].join('\n')
}

// What the mod itself sends the publishing tool for one gallery: the page as index.html and the files beside it,
// each with the path it is served at. A first publish goes up under the gallery's name with the gallery icon; a
// later one names the page (slug) and the version that is up (base_version), takes away the files it no longer
// names, and carries the title only when the page is up under another one. No turn of Claude's is part of it.
export const galleryPublishInput = (pagePath: string, files: Readonly<Record<string, string>>, gallery: Pick<Gallery, 'name' | 'slug' | 'version' | 'upName'>): Record<string, unknown> => {
  const sent = [{ as: 'index.html', path: pagePath }, ...Object.entries(files).map(([as, path]) => ({ as, path }))]
  const title = gallery.name ?? GALLERY_TITLE

  return gallery.slug && gallery.version
    ? { tool: PUBLISH_TOOL, slug: gallery.slug, base_version: gallery.version, files: sent, mode: 'replace', ...(gallery.upName === title ? {} : { title }) }
    : { tool: PUBLISH_TOOL, files: sent, title, icon: 'gallery' }
}

// What the mod sends to read a page's live version, and to find a page by the title it went up under.
export const galleryGetInput = (slug: string): Record<string, unknown> => ({ tool: ARTIFACT_GET_TOOL, slug })
export const galleryListInput = (title: string = GALLERY_TITLE): Record<string, unknown> => ({ tool: ARTIFACT_LIST_TOOL, query: title, limit: 50 })

// The page a list of artifacts holds at an address: what the tool calls it, with its version and title where the
// list names them. null: the list holds no page at that address (or could not be read).
export const galleryFoundIn = (answer: string, url: string): ArtifactSaid & { slug: string } | null => {
  const clean = (one: string) => one.replace(/\/+$/, '')
  const found = artifactAnswer(answer)
    .map(artifactFields)
    .find(one => one.slug !== undefined && one.url !== undefined && clean(one.url) === clean(url))

  return found?.slug ? { ...found, slug: found.slug } : null
}

// A tool call's answer as one text: its words, else its result as JSON. An artifact tool called by the mod answers
// with no words: its result is a list of content blocks whose text is the tool's JSON (seen in the real app,
// 2026-12-06) — and the same blocks come under `content` when the server is called directly. artifactSaid and
// galleryFoundIn read the JSON inside either.
export const toolAnswerText = (answer: { text?: unknown; result?: unknown; content?: unknown } | null | undefined): string => {
  if (typeof answer?.text === 'string' && answer.text !== '') return answer.text
  const body = answer?.result ?? answer?.content ?? ''

  return blockTexts(body) ?? (isRecord(body) ? blockTexts(body.content) : null) ?? JSON.stringify(body)
}
// The texts of a list of content blocks, a line each; null for anything else.
const blockTexts = (value: unknown): string | null =>
  Array.isArray(value) && value.length > 0 && value.every(one => isRecord(one) && typeof one.text === 'string') ? value.map(one => (one as { text: string }).text).join('\n') : null

// Whether an answer says the mod cannot call the tool at all (a refusal, or an answer that says it is an error).
export const saysNoTool = (answer: { deny?: unknown; text?: unknown; result?: unknown; content?: unknown; isError?: unknown } | null | undefined): boolean =>
  typeof answer?.deny === 'string' ? NO_PUBLISH_TOOL.test(answer.deny) : answer?.isError === true && NO_PUBLISH_TOOL.test(toolAnswerText(answer))

// Whether an answer is a refusal or says it is an error — the tool did not do what was asked.
export const isToolRefusal = (answer: { deny?: unknown; isError?: unknown } | null | undefined): boolean => typeof answer?.deny === 'string' || answer?.isError === true

const GALLERY_WHY_ROOM = 80
const firstLine = (text: string) => (text.split('\n').find(line => line.trim() !== '') ?? '').trim().slice(0, GALLERY_WHY_ROOM)
// A refusal that says the version sent as the one that is up is not: someone published since.
const PUBLISH_CONFLICT = /conflict|base_version|no longer (the )?live|not the live version/i
// A refusal that says the mod cannot call the tool at all: this session has none of that name, or a mod is not let to.
const NO_PUBLISH_TOOL = /no tool named|no such tool|unknown tool|tool (was |is )?not found|not available|unavailable|not (allowed|permitted|enabled)|is disabled|permission denied|blocked/i

// How a publish ended, read from the tool's answer: up (with the page's address, and its slug and version where the
// answer names them), conflict (the version sent is no longer the live one), no-tool (the mod cannot call the tool:
// Claude is asked instead), or failed with the reason's first line.
export type GalleryPublished = { kind: 'up'; said: ArtifactSaid & { url: string } } | { kind: 'conflict' } | { kind: 'no-tool' } | { kind: 'failed'; why: string }
export const galleryPublishOutcome = (answer: { deny?: unknown; text?: unknown; result?: unknown; content?: unknown; isError?: unknown } | null | undefined): GalleryPublished => {
  const deny = typeof answer?.deny === 'string' ? answer.deny : null
  const words = deny ?? toolAnswerText(answer)
  const said = deny === null && answer?.isError !== true ? artifactSaid(words) : {}
  if (said.url) return { kind: 'up', said: { ...said, url: said.url } }
  if (PUBLISH_CONFLICT.test(words)) return { kind: 'conflict' }
  if (NO_PUBLISH_TOOL.test(words)) return { kind: 'no-tool' }

  return { kind: 'failed', why: firstLine(words.replace(/^""$/, '').replace(/^\{\}$/, '')) || (deny === null ? '답이 없음' : '거절됨') }
}

// What Claude is asked when the mod cannot call the publishing tool itself: call it once with the input given, as
// it is, and answer with the link alone. The mod reads the address from that call's answer, not from Claude's words.
export const galleryPrompt = (input: Record<string, unknown>): string => {
  const { tool, ...rest } = input

  return [
    `<${REPIN_TAG}>`,
    `[SCV 갤러리] SCV 창이 갤러리 페이지를 스스로 올리지 못해 대신 부탁합니다. ${String(tool)} 도구를 아래 입력 그대로 한 번 불러 페이지를 올리고(비공개 그대로), 올린 링크만 한 줄로 답하세요. 페이지 파일은 고치지 말고, 다른 일은 하지 마세요.`,
    `input: ${JSON.stringify(rest)}`,
    typeof rest.slug === 'string'
      ? `전에 올린 페이지를 새 내용으로 바꾸는 일입니다. base_version 이 지금 판과 다르다고 거절되면 ${ARTIFACT_GET_TOOL} 로 지금 판을 읽어 base_version 만 바꿔 한 번 더 부르세요.`
      : '처음 올리는 페이지입니다.',
    `</${REPIN_TAG}>`,
  ].join('\n')
}

// Whether this session can publish at all: a tool of the artifacts server is among its tools. A list that could not
// be read (empty) says nothing, and a publish is tried.
export const galleryCanPublish = (names: readonly string[]): boolean => names.length === 0 || names.some(name => name.startsWith(ARTIFACT_SERVER))

// What the mod itself sends the publishing tool to show a page that is up inside the app, in place of the web browser.
export const galleryOpenInput = (url: string): Record<string, unknown> => ({ tool: ARTIFACT_TOOL, action: 'open', url })

// What the mod sends the desktop app right after an open that went through: the pane that shows artifacts, brought
// into view. The open tells the app which page; in the real app the page came before the person only after this
// call (seen with two sessions side by side, 2026-12-03). An app without the tool refuses it, and nothing is lost.
export const SHOW_PANE_TOOL = 'mcp__ccd_view__show_pane'
export const galleryShowInput = (): Record<string, unknown> => ({ tool: SHOW_PANE_TOOL, pane: 'artifact' })

// How an open ended, read from the tool's answer: opened, missing (this session has no tool of that name — the
// engine's own words for it), or failed with the reason's first line (a refusal, a throw the caller turned into a
// refusal, or an answer that says it is an error).
export type GalleryOpened = { kind: 'opened' } | { kind: 'missing' } | { kind: 'failed'; why: string }
const NO_TOOL = /no tool named/i
export const galleryOpenOutcome = (answer: { deny?: unknown; text?: unknown; result?: unknown; isError?: unknown } | null | undefined): GalleryOpened => {
  if (typeof answer?.deny === 'string') return NO_TOOL.test(answer.deny) ? { kind: 'missing' } : { kind: 'failed', why: firstLine(answer.deny) || '거절됨' }
  if (answer?.isError !== true) return { kind: 'opened' }
  const said = typeof answer.text === 'string' && answer.text !== '' ? answer.text : JSON.stringify(answer.result ?? '')

  return NO_TOOL.test(said) ? { kind: 'missing' } : { kind: 'failed', why: firstLine(said.replace(/^""$/, '')) || '답이 없음' }
}

// How long the mod waits after something new was gathered before it publishes: things made right after each other
// go up together.
export const GALLERY_SETTLE_MS = 1500

// The gallery with the address its page went up at.
export const galleryWithUrl = (gallery: Gallery, url: string): Gallery => ({ ...gallery, url })

// The address a press in the gallery card opens: the page that is up. Null with no page up, and for an address that
// is not https — a remote surface opens nothing else.
export const galleryLink = (url: string | undefined): string | null => (url && url.startsWith('https://') ? url : null)

// The address that hands the page over to the Claude desktop app on the device it is pressed on: the web page that
// starts the app at this page ("Claude Desktop is starting", with a link to the browser's page for a device without
// the app — seen in a browser, 2026-12-03). The page's own address with the open_in_app mark is not it: that one
// hands over in one browser on one system only. Only an address of the page's own shape is turned — any other https
// address is left as it is, and one that is not https is null.
const ARTIFACT_PAGE = /^https:\/\/claude\.ai\/artifact\/([A-Za-z0-9_-]+)$/
export const galleryHandoff = (url: string | undefined | null): string | null => {
  const href = galleryLink(url ?? undefined)
  const page = href?.match(ARTIFACT_PAGE)?.[1]

  return page ? `https://claude.ai/desktop/artifact/${page}` : href
}

// Whether this session can show a page inside the app: the tool that opens it is among the session's tools. A
// session reached from another device has that tool replaced by a server's tools, none of which opens a page. A
// list that could not be read (empty) says nothing, and the open is tried as before.
export const galleryCanOpen = (names: readonly string[]): boolean => names.length === 0 || names.includes(ARTIFACT_TOOL)

// The one control of the gallery card, from what the drawing surface can do. open: a button that shows the page
// inside the app — only on the desktop, where the app that is pressed is the app that draws, only in a session that
// has the tool that opens it, and only until the app refused once. link: a link the surface opens on the device it
// is pressed on — on the desktop it hands the page over to the Claude app there (galleryHandoff), elsewhere it is
// the page's own address. publish: a button that puts the page up first. none: nothing to press (no Link on this
// surface and nothing to open, or nothing gathered).
export type GalleryControl = { kind: 'open'; url: string } | { kind: 'link'; href: string } | { kind: 'publish' } | { kind: 'none' }
export const galleryControl = (input: { surface: string; url: string | undefined | null; count: number; hasLink: boolean; hasControls: boolean; hasOpenTool: boolean; isOpenRefused: boolean }): GalleryControl => {
  if (input.count === 0) return { kind: 'none' }
  const href = galleryLink(input.url ?? undefined)
  if (href) {
    const isDesktop = input.surface === 'desktop'
    const canOpen = isDesktop && input.hasControls && input.hasOpenTool && !input.isOpenRefused
    if (canOpen) return { kind: 'open', url: href }

    return input.hasLink ? { kind: 'link', href: isDesktop ? (galleryHandoff(href) ?? href) : href } : { kind: 'none' }
  }

  return input.hasControls ? { kind: 'publish' } : { kind: 'none' }
}

// What the pane draws of the project's galleries, and what the working session tells a viewer of them: how many
// things are gathered in all, the https address of the current gallery's page, and a row for each gallery (its
// name, its state, its page's address) — never what the things are or where their files sit. A viewer reads it
// back with takeGalleryWire; one sent by a version from before the rows has none.
export type GalleryWire = { count: number; url: string | null; rows: GalleryRow[] }
export const NO_GALLERY_WIRE: GalleryWire = { count: 0, url: null, rows: [] }
export const GALLERY_ROWS_SHOWN = 5
const GALLERY_ROWS_MAX = 50
const GALLERY_NAME_MAX = 200
export const galleryWire = (shelf: GalleryShelf): GalleryWire => ({ count: shelfCount(shelf), url: galleryLink(shelf.now.url), rows: galleryShelf(shelf).slice(0, GALLERY_ROWS_MAX) })
const takeGalleryRow = (value: unknown): GalleryRow[] => {
  if (!isRecord(value) || typeof value.name !== 'string' || value.name === '' || value.name.length > GALLERY_NAME_MAX) return []
  if (value.kind !== 'now' && value.kind !== 'full' && value.kind !== 'moved') return []

  return [galleryRowOf(value.name, value.kind, typeof value.url === 'string' ? galleryLink(value.url) : null)]
}
export const takeGalleryWire = (value: unknown): GalleryWire | null => {
  if (!isRecord(value)) return null
  const { count, url, rows } = value
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) return null
  if (url !== null && typeof url !== 'string') return null

  return { count, url: typeof url === 'string' ? galleryLink(url) : null, rows: Array.isArray(rows) ? rows.slice(0, GALLERY_ROWS_MAX).flatMap(takeGalleryRow) : [] }
}

// The rows the gallery card shows: the newest few, and how many more there are.
export const galleryRowsShown = (rows: readonly GalleryRow[], room = GALLERY_ROWS_SHOWN): { rows: GalleryRow[]; more: number } => ({ rows: rows.slice(0, room), more: Math.max(0, rows.length - room) })

// ── the review card: the plan's flow picture over the plan, and the real log replayed on it ───────────────
// SCV's core makes three files in a plan's folder: evidence/flow.html (a page with the flow picture), FLOW.json
// (the picture's boxes) and TRACE.jsonl (one line per thing that was really run, with the boxes it went through).
// The pane draws the same picture — the core's own svg, with only the colours of the step in view put in.

// One recorded run: its name, whether it passed, the command, the boxes it went through in order, and its output.
export type ReviewStep = { label: string; ok: boolean; cmd: string; nodes: string[]; out: string }
// What the card is drawn from: the picture, the recorded runs (none before anything was run) and each box's words.
export type ReviewData = { svg: string; steps: ReviewStep[]; labels: Record<string, string> }

export const REVIEW_FLOW_FILE = 'evidence/flow.html'
export const REVIEW_TRACE_FILE = 'TRACE.jsonl'
export const REVIEW_BOXES_FILE = 'FLOW.json'
export const REVIEW_SVG_LIMIT = 131072
export const REVIEW_WIDTH = 300
export const REVIEW_PLAY_MS = 1600
const REVIEW_OUT_ROOM = 600
const REVIEW_STEPS_MAX = 400

// The flow picture inside the core's page: its one svg element, as written. null: the page holds none.
export const reviewSvgOf = (html: string | null | undefined): string | null => {
  const from = (html ?? '').search(/<svg[\s>]/)
  const to = (html ?? '').indexOf('</svg>', Math.max(0, from))

  return from >= 0 && to > from ? (html ?? '').slice(from, to + '</svg>'.length) : null
}

// The recorded runs of a trace text: one JSON object a line. A line that is not one, or names no boxes list, is
// skipped — the rest still replay. (The plan calls this one reviewStepsOf; that name is taken here by the steps
// that await a person's look, so this is the runs' reader.)
export const reviewRunsOf = (traceText: string | null | undefined): ReviewStep[] =>
  (traceText ?? '')
    .split('\n')
    .flatMap((line): ReviewStep[] => {
      if (line.trim() === '') return []
      try {
        const one = JSON.parse(line) as unknown
        if (!isRecord(one) || !Array.isArray(one.nodes)) return []

        return [
          {
            label: typeof one.label === 'string' ? one.label : '',
            ok: one.ok === true || (one.ok === undefined && one.exit === 0),
            cmd: typeof one.cmd === 'string' ? one.cmd : '',
            nodes: one.nodes.filter((node): node is string => typeof node === 'string'),
            out: typeof one.out === 'string' ? one.out : '',
          },
        ]
      } catch {
        return []
      }
    })
    .slice(0, REVIEW_STEPS_MAX)

// Each box's words from the boxes file (id → label); none for a text that is not such a file.
export const reviewLabelsOf = (boxesText: string | null | undefined): Record<string, string> | null => {
  try {
    const one = JSON.parse(boxesText ?? '') as unknown
    if (!isRecord(one) || !Array.isArray(one.nodes)) return null

    return Object.fromEntries(one.nodes.flatMap(node => (isRecord(node) && typeof node.id === 'string' && typeof node.label === 'string' ? [[node.id, node.label] as const] : [])))
  } catch {
    return null
  }
}

// What the card is drawn from, out of the three files' texts. null: no boxes file or no picture — then no card.
export const reviewDataOf = (flowHtml: string | null | undefined, traceText: string | null | undefined, boxesText: string | null | undefined): ReviewData | null => {
  const svg = reviewSvgOf(flowHtml)
  const labels = reviewLabelsOf(boxesText)

  return svg && labels ? { svg, steps: reviewRunsOf(traceText), labels } : null
}

// The boxes and arrows the picture itself draws, by the names the core gave them (a box 'n-<id>', an arrow
// 'e-<from>--<to>'): only a name a style rule can safely carry.
const REVIEW_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/
export const reviewIdsOf = (svg: string): { nodes: string[]; edges: string[] } => {
  const named = (kind: string, prefix: string) => [...svg.matchAll(new RegExp(`<g class="${kind}[^"]*" id="${prefix}-([^"]+)"`, 'g'))].map(found => found[1] ?? '').filter(name => REVIEW_NAME.test(name))

  return { nodes: named('node', 'n'), edges: named('edge', 'e') }
}

// What one step of the replay looks like on the picture. now: the boxes the step in view went through and the
// arrows between neighbours among them; seen: what the steps before it painted and this one does not; visited ·
// total: how many of the picture's boxes were gone through so far; isLast: the last step is in view; untried: the
// boxes no step went through (said only at the end). Names are the picture's own ('n-…', 'e-…').
export type ReviewView = { at: number; count: number; now: string[]; seen: string[]; visited: number; total: number; isLast: boolean; untried: number }
export const reviewView = (steps: readonly ReviewStep[], at: number, ids: { nodes: readonly string[]; edges: readonly string[] }): ReviewView => {
  const shown = Math.max(0, Math.min(at, steps.length - 1))
  const paintOf = (step: ReviewStep): string[] => [
    ...step.nodes.filter(node => ids.nodes.includes(node)).map(node => `n-${node}`),
    ...step.nodes.flatMap((node, i) => (i > 0 && ids.edges.includes(`${step.nodes[i - 1]}--${node}`) ? [`e-${step.nodes[i - 1]}--${node}`] : [])),
  ]
  const now = steps[shown] ? [...new Set(paintOf(steps[shown] as ReviewStep))] : []
  const before = [...new Set(steps.slice(0, shown).flatMap(paintOf))]
  const visited = new Set([...before, ...now].filter(name => name.startsWith('n-'))).size

  return { at: shown, count: steps.length, now, seen: before.filter(name => !now.includes(name)), visited, total: ids.nodes.length, isLast: steps.length > 0 && shown === steps.length - 1, untried: ids.nodes.length - visited }
}

// The step in view after a press: one back, one on (never past either end), or the first.
export const reviewMove = (at: number, how: 'prev' | 'next' | 'first', count: number): number => {
  const last = Math.max(0, count - 1)
  if (how === 'first') return 0

  return Math.max(0, Math.min(last, (Number.isInteger(at) ? at : 0) + (how === 'next' ? 1 : -1)))
}

// A picture's colour that follows the app's own look. The app writes its text colour on the svg tag (color="…"), so
// currentColor is dark on a light app and light on a dark one; the red part of it decides which of the two is used.
// The system's choice (prefers-color-scheme) can differ from the app's — then pale words stood on a white pane.
export const inkPick = (light: string, dark: string): string => {
  const parts = (hex: string) => [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16))
  const from = parts(light)
  const to = parts(dark)

  return `rgb(from currentColor ${from.map((value, i) => (value === to[i] ? `${value}` : `calc(${value} + ${(to[i] ?? 0) - value}*clamp(0,r - 128,1))`)).join(' ')})`
}
// Rules made with inkPick, put after a picture's other rules: a drawer that cannot read such a colour keeps those,
// and a picture whose tag carries no colour goes by the system's choice, as before.
export const inkRules = (rules: string): string =>
  `@supports (color:rgb(from currentColor r g b)){${rules}}:root:not([color]){color:#fff}@media (prefers-color-scheme:light){:root:not([color]){color:#000}}`

// The colours of the picture, dark and light: a box and an arrow as drawn, one no step went through yet while the
// log replays (dim), one a step before went through (seen), and the step in view (now).
type ReviewTone = { box: string; line: string; text: string; label: string; dimLine: string; dimText: string; seenFill: string; seenLine: string; seenText: string; nowFill: string; nowText: string }
const REVIEW_DARK: ReviewTone = { box: '#161b22', line: '#6e7681', text: '#c9d1d9', label: '#8b949e', dimLine: '#3d444d', dimText: '#8b949e', seenFill: '#153326', seenLine: '#3fb950', seenText: '#e6edf3', nowFill: '#4f8cff', nowText: '#06121f' }
const REVIEW_LIGHT: ReviewTone = { box: '#ffffff', line: '#5d6b79', text: '#17222d', label: '#5d6b79', dimLine: '#cfd8e0', dimText: '#5d6b79', seenFill: '#e3f4ec', seenLine: '#1f8a5b', seenText: '#17222d', nowFill: '#0b6bcb', nowText: '#ffffff' }
// Both looks in one: every colour follows the app's own.
const REVIEW_INK = Object.fromEntries((Object.keys(REVIEW_DARK) as (keyof ReviewTone)[]).map(part => [part, inkPick(REVIEW_LIGHT[part], REVIEW_DARK[part])])) as ReviewTone
const REVIEW_FONT = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif'
const reviewRules = (tone: ReviewTone, now: readonly string[], seen: readonly string[], isReplay: boolean): string => {
  const pick = (names: readonly string[], prefix: string, part: string) => names.filter(name => name.startsWith(prefix) && REVIEW_NAME.test(name)).map(name => `#${name} ${part}`).join(',')
  const rule = (selector: string, body: string) => (selector === '' ? '' : `${selector}{${body}}`)

  return [
    `.node .shape{fill:${tone.box};stroke:${tone.line};stroke-width:1.5}`,
    `.node text{fill:${tone.text};font-family:${REVIEW_FONT};font-size:12px;text-anchor:middle}`,
    `.edge .ln{fill:none;stroke:${tone.line};stroke-width:1.5}.edge .hd{fill:${tone.line}}`,
    `.edge text{fill:${tone.label};font-family:${REVIEW_FONT};font-size:11px}`,
    ...(isReplay ? [`.node .shape{stroke:${tone.dimLine}}.node text{fill:${tone.dimText}}.edge .ln{stroke:${tone.dimLine}}.edge .hd{fill:${tone.dimLine}}`] : []),
    rule(pick(seen, 'n-', '.shape'), `fill:${tone.seenFill};stroke:${tone.seenLine}`),
    rule(pick(seen, 'n-', 'text'), `fill:${tone.seenText}`),
    rule(pick(seen, 'e-', '.ln'), `stroke:${tone.seenLine}`),
    rule(pick(seen, 'e-', '.hd'), `fill:${tone.seenLine}`),
    rule(pick(now, 'n-', '.shape'), `fill:${tone.nowFill};stroke:${tone.nowFill}`),
    rule(pick(now, 'n-', 'text'), `fill:${tone.nowText};font-weight:600`),
    rule(pick(now, 'e-', '.ln'), `stroke:${tone.nowFill};stroke-width:2.5`),
    rule(pick(now, 'e-', '.hd'), `fill:${tone.nowFill}`),
  ].join('')
}

// The picture with its colours put in. The pane draws an svg as an image, which the page's own styles do not
// reach: one style element goes right after the opening tag — the colours as drawn, then a rule for each box and
// arrow of the step in view (now) and of the steps before it (seen). isReplay false: before anything was run, the
// picture has no step colours and nothing is dimmed. theme 'auto' carries both looks and goes by the
// app's own text colour (inkRules). The opening tag also gets what an image needs (the svg namespace) and the width the pane draws it
// at (it shrinks with a narrower pane). Everything after the opening tag is the core's picture as written.
export const reviewPaint = (svg: string, now: readonly string[], seen: readonly string[], theme: 'dark' | 'light' | 'auto' = 'auto', isReplay = true): string => {
  const open = svg.match(/^<svg\b[^>]*>/)?.[0]
  if (!open) return svg
  const box = open.match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/)
  const width = box ? Math.min(REVIEW_WIDTH, Math.round(Number(box[1]))) : REVIEW_WIDTH
  const height = box && Number(box[1]) > 0 ? Math.round((width * Number(box[2])) / Number(box[1])) : null
  const sized = [
    /\sxmlns=/.test(open) ? '' : ' xmlns="http://www.w3.org/2000/svg"',
    /\swidth=/.test(open) ? '' : ` width="${width}"`,
    /\sheight=/.test(open) || height === null ? '' : ` height="${height}"`,
  ].join('')
  const rules =
    theme === 'auto'
      ? `${reviewRules(REVIEW_DARK, now, seen, isReplay)}@media (prefers-color-scheme:light){${reviewRules(REVIEW_LIGHT, now, seen, isReplay)}}${inkRules(reviewRules(REVIEW_INK, now, seen, isReplay))}`
      : reviewRules(theme === 'light' ? REVIEW_LIGHT : REVIEW_DARK, now, seen, isReplay)

  return `${open.slice(0, -1)}${sized}><style>${rules}</style>${svg.slice(open.length)}`
}

// The one log card under the picture: the step's number and name, whether it passed, the words of the last box it
// went through, its command, and the end of its output.
export type ReviewLogCard = { title: string; isOk: boolean; result: string; last: string | null; cmd: string | null; out: string | null }
export const reviewLogCard = (step: ReviewStep, index: number, labels: Readonly<Record<string, string>>): ReviewLogCard => {
  const lastNode = step.nodes[step.nodes.length - 1]
  const out = step.out.trim()

  return {
    title: `${index + 1}. ${step.label || '이름 없는 단계'}`,
    isOk: step.ok,
    result: step.ok ? '통과' : '실패',
    last: lastNode !== undefined && labels[lastNode] ? `→ ${labels[lastNode]}` : null,
    cmd: step.cmd ? `$ ${step.cmd}` : null,
    out: out === '' ? null : out.length > REVIEW_OUT_ROOM ? `…${out.slice(-REVIEW_OUT_ROOM)}` : out,
  }
}

// The card's own lines. Before anything was run: how many boxes and arrows the picture has. Replaying: where the
// step in view stands ('6 / 10'), how many boxes were gone through — with, at the last step, how many no run went
// through — and the folded card's one line.
export const reviewCountLine = (view: ReviewView): string =>
  `칸 ${view.total}개 중 ${view.visited}개를 지남${view.isLast ? (view.untried > 0 ? ` · 돌려 보지 않은 갈래 ${view.untried}개` : ' · 돌려 보지 않은 갈래 없음') : ''}`
export const reviewSummary = (view: ReviewView): string => (view.count === 0 ? '만들기 전 — 흐름 그림' : `${view.at + 1} / ${view.count} 단계 · 칸 ${view.total}개 중 ${view.visited}개 지남`)

// A plan made without a flow picture is not passed over in silence: where the review card would be, one line says
// so. A plan written without SCV's plan action carries no picture (a real session, 2026-12-06: every plan of a
// project had none, and the pane said nothing).
// reviewNoneOf: the plan this session may say it about — the one it read and found without a picture — when review
// material is switched on and the installed SCV makes it (null: say nothing).
// reviewMissingLine: the line for the plan in view (null: that plan has a picture, or nothing is known of it).
export const REVIEW_NONE_LINE = '검토 자료 없음 — 이 계획은 흐름 그림 없이 만들어졌음'
export const reviewNoneOf = (mode: ReviewMode, hasScript: boolean, found: string | null): string | null => (mode !== 'off' && hasScript ? found : null)
export const reviewMissingLine = (none: string | null, inView: string | null, hasFlow: boolean): string | null =>
  none !== null && none === inView && !hasFlow ? REVIEW_NONE_LINE : null

// What the working session tells a viewer of the review card: the picture, the runs (each output's end only) and
// the boxes' words, under a mark of the whole — a viewer that holds the mark is sent the mark alone. Over the
// room, the outputs are left out; still over it, nothing is sent (null) and the viewer draws no card.
export type ReviewWire = ReviewData & { mark: string }
export const REVIEW_WIRE_ROOM = 60_000
const REVIEW_WIRE_OUT = 300
export const reviewWire = (data: ReviewData | null, room = REVIEW_WIRE_ROOM): ReviewWire | null => {
  if (!data) return null
  const withOut = (keep: number): ReviewData => ({ svg: data.svg, steps: data.steps.map(step => ({ ...step, out: keep > 0 ? step.out.slice(-keep) : '' })), labels: data.labels })
  const fit = [withOut(REVIEW_WIRE_OUT), withOut(0)].find(one => JSON.stringify(one).length <= room)

  return fit ? { ...fit, mark: markOf(JSON.stringify(fit)) } : null
}
// The same with the mark alone: what goes to a viewer that was already sent this very picture and log.
export const reviewWireMark = (wire: ReviewWire | null): { mark: string } | null => (wire ? { mark: wire.mark } : null)

// What a viewer takes of it. A whole wire: that; a mark alone that the viewer holds: what it holds; anything else
// (an older working session sends none): null — no card.
export const takeReviewWire = (value: unknown, held: ReviewWire | null): ReviewWire | null => {
  if (!isRecord(value) || typeof value.mark !== 'string' || value.mark === '') return null
  if (typeof value.svg !== 'string') return held && held.mark === value.mark ? held : null
  if (value.svg.length > REVIEW_SVG_LIMIT || !Array.isArray(value.steps) || !isRecord(value.labels)) return null
  const steps = reviewRunsOf(value.steps.map(step => JSON.stringify(step)).join('\n'))
  const labels = Object.fromEntries(Object.entries(value.labels).filter((pair): pair is [string, string] => typeof pair[1] === 'string'))

  return { mark: value.mark, svg: value.svg, steps, labels }
}

// ── every card folds: a title line that is one button, a summary that stays when folded, kept per project ─────
export type FoldId = 'limits' | 'switch' | 'order' | 'gears' | 'review' | 'plan' | 'lead' | 'agents' | 'gallery' | 'words' | 'more'
export const FOLD_IDS: readonly FoldId[] = ['limits', 'switch', 'order', 'gears', 'review', 'plan', 'lead', 'agents', 'gallery', 'words', 'more']
export const FOLD_TITLE: Record<FoldId, string> = { limits: '상태', switch: '설정', order: '플러그인 순서', gears: '기어', review: '검토', plan: '계획', lead: '지휘 세션', agents: '에이전트', gallery: '갤러리', words: '낱말 사전', more: '더 보기' }
// Which cards are folded (true: folded).
export type Folds = Record<FoldId, boolean>
// As the pane was before cards folded: everything open — but 'more', folded until the person opens it, the word
// dictionary, which was always folded at first, and the plugins' order, whose one line says what matters.
export const DEFAULT_FOLDS: Folds = { limits: false, switch: false, order: true, gears: false, review: false, plan: false, lead: false, agents: false, gallery: false, words: true, more: true }

// The folds the store kept for a project, read back: a card the value does not name keeps its default. With no
// value kept, 'more' takes over what the older key said of it (isMoreOpen: true · false, or undefined: never set).
export const foldOf = (kept: unknown, isMoreOpen?: boolean): Folds => {
  const one = isRecord(kept) ? kept : {}
  const base: Folds = isRecord(kept) || isMoreOpen === undefined ? DEFAULT_FOLDS : { ...DEFAULT_FOLDS, more: !isMoreOpen }

  return Object.fromEntries(FOLD_IDS.map(id => [id, typeof one[id] === 'boolean' ? one[id] : base[id]])) as Folds
}

// The folds after a press on one card's title line.
export const foldToggled = (folds: Folds, id: FoldId): Folds => ({ ...folds, [id]: !folds[id] })

// The one line a folded card keeps beside its title, from what the pane knows (a value it does not know is left
// out; '' when nothing is known).
export type FoldFacts = {
  version?: string | null
  contextPercent?: number | null
  limits?: readonly UsageLimit[]
  // the words that say how old the limits are ('' or not given: they are new)
  limitsAge?: string
  // whether the status card's title line fits the pane with these words; not given, the fullest line is taken
  fits?: (line: string) => boolean
  // SCV is turned off in this project: the settings card's title line says that alone
  isScvOff?: boolean
  isAskAll?: boolean | null
  review?: string | null
  orderLine?: string
  gears?: number | null
  reviewLine?: string | null
  planTitle?: string | null
  stepsDone?: number
  stepsTotal?: number
  leadLine?: string
  agentsWorking?: number
  gallery?: number
  words?: number
}
// a plan's title in the folded line: this many letters, then " …" (the pane is narrow)
const FOLD_TITLE_ROOM = 16
const joined = (parts: readonly (string | null | undefined | false)[]) => parts.filter((part): part is string => typeof part === 'string' && part !== '').join(' · ')

// The status card's folded line, the fullest first: '버전 0.44.0 · 컨텍스트 38% · 사용 한도 5시간 12% · 7일 31%'. The two
// windows say how much is used, as the open card does, in whole numbers; one without a reading is left out. The app
// cuts a line that is too long at its end, where the 7-day window is, so a narrow pane (a phone's) gives up the words
// '사용 한도' first and the version next: the open card has both. An old number's age stays in every one of them.
export const statusLines = (facts: FoldFacts): string[] => {
  const version = facts.version && `버전 ${facts.version}`
  const context = typeof facts.contextPercent === 'number' && `컨텍스트 ${Math.round(facts.contextPercent)}%`
  const windows = joined(
    ['five_hour', 'seven_day'].map(kind => {
      const limit = facts.limits?.find(one => one.kind === kind)

      return limit && `${LIMIT_LABEL[kind]} ${Math.round(limit.percentUsed)}%`
    }),
  )
  const used = windows && joined([windows, facts.limitsAge])

  return used ? [joined([version, context, `사용 한도 ${used}`]), joined([version, context, used]), joined([context, used])] : [joined([version, context])]
}

// Whether a folded card's title line fits a pane this many cells wide, the card's own frame (four cells) taken off.
// Every percent counts as 100%, so a number that grows never changes which words the line has. At 13 textWidth says a
// little more than the desktop app's letters take (measured with the app's own font, 2026-12-25).
export const foldFits = (line: string, columns: number): boolean => textWidth(line.replace(/\d+%/g, '100%'), 13) <= pxOfCells(columns - 4)

export const foldSummary = (id: FoldId, facts: FoldFacts): string => {
  const count = (value: number | null | undefined) => (typeof value === 'number' ? String(value) : '')
  if (id === 'limits') {
    const lines = statusLines(facts)

    return lines.find(line => facts.fits?.(line) ?? true) ?? lines[lines.length - 1] ?? ''
  }
  if (id === 'switch' && facts.isScvOff) return 'SCV 끔'
  if (id === 'switch') return joined([facts.isAskAll === true ? '결정마다 물음' : facts.isAskAll === false ? '끝에서만 물음' : null, facts.review && `검토: ${facts.review}`])
  if (id === 'order') return facts.orderLine ?? ''
  if (id === 'gears') return count(facts.gears)
  if (id === 'review') return facts.reviewLine ?? ''
  if (id === 'plan') {
    const title = (facts.planTitle ?? '').trim()

    return joined([title.length > FOLD_TITLE_ROOM ? `${title.slice(0, FOLD_TITLE_ROOM).trimEnd()} …` : title, facts.stepsTotal ? `${facts.stepsDone ?? 0}/${facts.stepsTotal}` : null])
  }
  if (id === 'lead') return facts.leadLine ?? ''
  if (id === 'agents') return facts.agentsWorking ? `${facts.agentsWorking} 일하는 중` : ''
  if (id === 'gallery') return count(facts.gallery)
  if (id === 'words') return count(facts.words)

  return '요약 · 진행률 · 시험 결과'
}
// The short word for a review mode in the settings card's folded line.
export const REVIEW_SHORT: Record<ReviewMode, string> = { off: '끔', flow: '흐름 그림', replay: '흐름 + 재생' }

// ── the wheel box: a long list drawn as one picture of a fixed height that scrolls inside itself ──
//
// The desktop app draws a picture that can be touched (Svg isInteractive) in a small document of its own. A style
// inside the picture makes that document as tall as the list, so the document scrolls by itself — wheel, trackpad,
// its scrollbar — and the pane does not move. The same picture text keeps the same document (its place, its open
// row); a changed text opens a new one. So nothing that changes by itself (a clock time, a light that runs once)
// goes into the text.

// The longest picture text the app takes.
export const WHEEL_SOURCE_LIMIT = 131072
const WHEEL_LINE_PX = 20
const WHEEL_MIN_LINES = 6
const WHEEL_ROW_PX = 44

// The box's height: half of the lines the pane shows (a line is 20 px), six lines at least.
export const wheelRoomOf = (bodyRows: number): number => svgPx(Math.max(WHEEL_MIN_LINES, Math.floor((Number.isFinite(bodyRows) ? bodyRows : 0) / 2)) * WHEEL_LINE_PX)

const STEP_CARD_GAP_PX = 8
const STEP_CARD_PAD_PX = 8
// How tall one step's card is with its edge's room: what it says (detailPx) and the pad, two lines at least.
const stepCardPx = (row: { detailPx: number }): number => Math.max(WHEEL_LINE_PX * 2, Math.ceil(Number.isFinite(row.detailPx) ? row.detailPx : 0) + STEP_CARD_PAD_PX)

// The step flow's picture: the list in a window and, under that window, the card of the pressed step — the place
// the step card always had, under the flow. The picture has one height whatever row is pressed (a press inside a
// picture cannot reach the pane, so the pane cannot make the picture taller or shorter): two thirds of the lines
// the pane shows at most, twelve lines at least. Inside it the card's room and the list's window have one height
// each, whatever row is pressed: the card stands at one place and never comes up over the list. card: the card's
// room — a third of the picture's lines, no more than the plan's tallest card; a longer card turns inside that
// room, a shorter one leaves the room's end empty. list: the window — what the picture has left above the card and
// the gap, no more than the list itself. room: the whole picture — the window, a gap, the card's room.
export const stepFrameOf = (bodyRows: number, rows: readonly { detailPx: number; height: number }[]): { room: number; list: number; card: number } => {
  const lines = Math.max(WHEEL_MIN_LINES * 2, Math.floor(((Number.isFinite(bodyRows) ? bodyRows : 0) * 2) / 3))
  const tallest = rows.map(stepCardPx).reduce((most, one) => Math.max(most, one), WHEEL_LINE_PX * 2)
  const content = rows.reduce((sum, row) => sum + row.height, 0)
  const card = Math.min(tallest, Math.floor(lines / 3) * WHEEL_LINE_PX)
  const list = Math.max(WHEEL_LINE_PX, Math.min(lines * WHEEL_LINE_PX - STEP_CARD_GAP_PX - card, content))

  return { room: list + STEP_CARD_GAP_PX + card, list, card }
}

// One word cut into pieces that fit a width, a letter at least on each.
const cutToCells = (word: string, cells: number): string[] => {
  const parts: string[] = []
  let line = ''
  let used = 0
  for (const letter of word) {
    const wide = isWideLetter(letter) ? 2 : 1
    if (line !== '' && used + wide > cells) {
      parts.push(line)
      line = ''
      used = 0
    }
    line += letter
    used += wide
  }

  return line === '' ? parts : [...parts, line]
}

// A text cut into lines that fit a width in cells (a wide letter — Hangul, kana — is two): between words first,
// inside a word only when the word alone is too long. A picture's text does not wrap by itself.
export const wrapToCells = (text: string, cells: number): string[] => {
  const room = Math.max(1, Math.floor(cells))
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(one => one !== '')) {
    const joined = line === '' ? word : `${line} ${word}`
    if (columnsOf(joined) <= room) {
      line = joined
      continue
    }
    if (line !== '') lines.push(line)
    const parts = cutToCells(word, room)
    lines.push(...parts.slice(0, -1))
    line = parts[parts.length - 1] ?? ''
  }

  return line === '' ? (lines.length === 0 ? [''] : lines) : [...lines, line]
}

// A step as the box draws it. word: the state line as the flow says it. look: what a person is to look at ('' for
// none). state: the state as the card's title says it. step: its number when it is not its place in the list.
// card · cardAfter: the lines of the step's card under the list, shown when the row is pressed — before and after
// the proof pictures. pictures: the SVG proof pictures.
export type StepBoxStep = {
  name: string
  shown: StageState
  word: string
  look: string
  state: string
  step?: number
  card?: readonly StepCardLine[]
  cardAfter?: readonly StepCardLine[]
  pictures?: readonly ProofPicture[]
}

// One line of a step's card. look: how it is drawn — a part's title (head), plain text, a dim line, the title of
// what the step made (made) or used (used), a warning (warn). The leading spaces are the line's indent and stay.
// isExtra: a line the card drops first when the picture's text is over the app's limit.
export type StepCardLook = 'head' | 'text' | 'dim' | 'made' | 'used' | 'warn'
export type StepCardLine = { text: string; look: StepCardLook; isExtra?: true }
// What a step's card says. builds: the functions the step's line names. fallback: what the step does when it names
// none. proof: a finished step's proof — its files, what it says, its output; null for a step not finished.
// done: what the step made and used; null when nothing was recorded; 'later' for a step not finished — its lists
// grow while it runs, and a picture whose text changes opens again at its start, so they show once it has ended.
export type StepCardInput = {
  builds: readonly FunctionLine[]
  fallback: string
  note: string
  // openAt: the step's number when buttons under the box open its photos — the card then says so under each photo
  proof: { files: readonly string[]; note: string; isMissing: boolean; output: string; openAt?: number } | null
  done: { made: readonly DoneFunction[]; used: readonly DoneFunction[] } | null | 'later'
}

// A step's card as lines, part by part as the step card under the flow always showed them: what it does (a bullet
// per function with what the function is for under it), its note, its proof (the files, what the proof says), and
// what it did — the functions it made and the functions it used, each list under its own title, a list with
// nothing saying so. before: the lines above the proof pictures. after: the lines under them. say: the pane's
// translation.
export const stepCardLines = (one: StepCardInput, say: (text: string) => string = text => text): { before: StepCardLine[]; after: StepCardLine[] } => {
  const gap: StepCardLine = { text: '', look: 'text' }
  const does: StepCardLine[] = [
    { text: say('하는 일'), look: 'head' },
    ...(one.builds.length > 0
      ? one.builds.flatMap((line): StepCardLine[] => [
          { text: functionBullet(line.name, line.kind), look: 'text' },
          ...(line.role ? [{ text: `    ${firstClause(line.role)}`, look: 'dim', isExtra: true } as const] : []),
        ])
      : ([
          { text: say('순수함수 없음'), look: 'text' },
          { text: `    ${one.fallback}`, look: 'dim' },
        ] as const)),
  ]
  const note: StepCardLine[] = one.note === '' ? [] : [gap, { text: say('메모'), look: 'head' }, { text: one.note, look: 'text' }]
  // a photo cannot be drawn or pressed in the card: the line under its path says which button under the box opens
  // it — by the name of the line that holds the buttons, the same words whether that line is open or closed
  const openAt = one.proof?.openAt
  const proof: StepCardLine[] =
    one.proof === null
      ? []
      : [
          gap,
          { text: say('증거'), look: 'head' },
          ...one.proof.files.flatMap((path): StepCardLine[] => [
            { text: `▸ ${path}`, look: 'text' },
            ...(openAt !== undefined && PHOTO_EXT.test(path) ? [{ text: `    ${say(`↓ 아래 "증거 열기"의 ${openAt}번 단추로 열기`)}`, look: 'dim' } as const] : []),
          ]),
        ]
  const firstOutput = one.proof?.output.split('\n').find(line => line.trim() !== '')?.trim() ?? ''
  const said: StepCardLine[] =
    one.proof === null
      ? []
      : [
          ...(one.proof.note ? [{ text: say(one.proof.note), look: one.proof.isMissing ? 'warn' : 'text' } as const] : []),
          ...(firstOutput ? [{ text: firstOutput, look: 'dim', isExtra: true } as const] : []),
        ]
  const list = (title: string, look: 'made' | 'used', found: readonly DoneFunction[]): StepCardLine[] => [
    { text: say(`${title} ${found.length}`), look, isExtra: true },
    ...(found.length === 0
      ? [{ text: `  ${say('없음')}`, look: 'dim', isExtra: true } as const]
      : found.flatMap((fn): StepCardLine[] => [
          { text: `  ${functionBullet(fn.name)}`, look: 'text', isExtra: true },
          ...(fn.detail ? [{ text: `      ${fn.detail}`, look: 'dim', isExtra: true } as const] : []),
        ])),
  ]
  // the two lists are lines the card can do without, and their title goes with them
  const did: StepCardLine[] =
    one.done === 'later'
      ? []
      : one.done === null || one.done.made.length + one.done.used.length === 0
      ? [gap, { text: say('이 단계에서 한 일'), look: 'head' }, { text: say('기록 없음 — Claude가 이 세션에서 단계 시작을 알린 뒤의 작업만 셉니다'), look: 'dim' }]
      : [{ ...gap, isExtra: true }, { text: say('이 단계에서 한 일'), look: 'head', isExtra: true }, ...list('새로 만듦', 'made', one.done.made), ...list('가져다 씀', 'used', one.done.used)]

  return { before: [...does, ...note, ...proof], after: [...said, ...did] }
}

// A line cut to a width with its indent (leading spaces) kept on every piece.
const wrapIndented = (line: string, cells: number): string[] => {
  const indent = line.match(/^ */)?.[0] ?? ''

  return wrapToCells(line.slice(indent.length), Math.max(1, cells - indent.length)).map(piece => `${indent}${piece}`)
}
// A proof picture as the box draws it: an SVG file's own shapes, nested in the box's picture. head: the attributes of
// its outer tag but for place and size. ratio: height over width.
export type ProofPicture = { head: string; inner: string; ratio: number }
// title · detail: the lines of the step's card — its title (number, name, state), then what it does, its note, its
// proof and what it did, each cut to the card's width with its look. pictures: the proof pictures drawn after the
// first picturesAt lines of the detail, each with the size it is drawn at. detailPx: how tall the card's content is.
export type StepBoxRow = {
  step: number
  lines: string[]
  tone: StageState
  word: string
  look: string[]
  title: string[]
  detail: { text: string; look: StepCardLook }[]
  pictures: (ProofPicture & { width: number; height: number })[]
  picturesAt: number
  detailPx: number
  prev: StageState | null
  next: StageState | null
  height: number
}

// The steps as the rows of the box: the number and the name cut into lines, the state line, and the lines of the
// step's card. A row with one name line is as tall as a row of the flow today (44 px); every line more adds a line's
// height. The card's title says the state, so the card's lines do not say it again.
export const stepBoxRows = (steps: readonly StepBoxStep[], cells: number): StepBoxRow[] =>
  steps.map((step, i) => {
    const number = step.step ?? i + 1
    const lines = wrapToCells(`${number}. ${step.name}`, cells)
    const look = step.look === '' ? [] : wrapToCells(step.look, cells)
    const cut = (list: readonly StepCardLine[]) => list.flatMap(line => wrapIndented(line.text, Math.max(1, cells - 2)).map(text => ({ text, look: line.look })))
    const title = wrapToCells(`${number}. ${step.name} — ${step.state}`, Math.max(1, cells - 2))
    const before = cut(step.card ?? [])
    const detail = [...before, ...cut(step.cardAfter ?? [])]
    // A picture is as wide as the detail's lines and as tall as its own shape asks, up to a cap: past the cap it
    // is drawn narrower, whole.
    const room = Math.max(80, pxOfCells(cells) - 24)
    const pictures = (step.pictures ?? []).map(one => {
      const height = Math.max(24, Math.min(PROOF_PICTURE_PX, Math.round(room * one.ratio)))

      return { ...one, width: Math.min(room, Math.max(1, Math.round(height / one.ratio))), height }
    })

    return {
      step: number,
      lines,
      tone: step.shown,
      word: step.word,
      look,
      title,
      detail,
      pictures,
      picturesAt: before.length,
      detailPx: wheelDetailPx(title.length + detail.length) + pictures.reduce((sum, one) => sum + one.height + PROOF_GAP_PX, 0),
      prev: steps[i - 1]?.shown ?? null,
      next: steps[i + 1]?.shown ?? null,
      height: Math.max(WHEEL_ROW_PX, WHEEL_LINE_PX * (lines.length + 1 + look.length) + 4),
    }
  })

// A step without the lines its card can do without: what the box draws when the picture text with those lines is
// over the app's limit — the box stays, the card is shorter.
export const stepBoxLean = (step: StepBoxStep): StepBoxStep => ({
  ...step,
  card: (step.card ?? []).filter(line => line.isExtra !== true),
  cardAfter: (step.cardAfter ?? []).filter(line => line.isExtra !== true),
  pictures: [],
})

// A step without its proof pictures: what the box tries first when the picture text is over the limit.
export const stepBoxPlain = (step: StepBoxStep): StepBoxStep => ({ ...step, pictures: [] })

// The steps as the box tries them while its picture text is over the limit, the fullest first: whole, then without the
// proof pictures, then without the lines a card can do without. A try that would leave nothing out is not in the list:
// it says the same letter for letter, and a plan of hundreds of steps was drawn three times over for it.
export const stepBoxTries = (steps: readonly StepBoxStep[]): [readonly StepBoxStep[], ...(readonly StepBoxStep[])[]] => {
  const hasPictures = steps.some(step => (step.pictures ?? []).length > 0)
  const hasExtra = steps.some(step => [...(step.card ?? []), ...(step.cardAfter ?? [])].some(line => line.isExtra === true))

  return [steps, ...(hasPictures ? [steps.map(stepBoxPlain)] : []), ...(hasExtra ? [steps.map(stepBoxLean)] : [])]
}

// A proof picture the box holds: one SVG file no larger than this, and all of a box's pictures together no larger
// than the room — the rest of the picture text's limit is for the rows.
export const PROOF_PICTURE_BYTES = 24 * 1024
export const PROOF_PICTURES_ROOM = 72 * 1024
const PROOF_PICTURE_PX = 220
const PROOF_GAP_PX = 8

// Whether a proof file can be a picture inside the box: an SVG file, and a small one.
export const isBoxPicture = (file: { path: string; size: number }): boolean => /\.svg$/i.test(file.path) && file.size <= PROOF_PICTURE_BYTES

// The pictures the box holds, by step: in the order given, each one while the text of all of them fits the room. One
// that does not fit is left out (it stays in the card under the box) and the ones after it still get their turn.
export const proofPicturesWithin = (found: readonly { step: number; picture: ProofPicture }[], room: number = PROOF_PICTURES_ROOM): Map<number, ProofPicture[]> =>
  found.reduce(
    (kept, one) => {
      const size = one.picture.head.length + one.picture.inner.length
      if (size > kept.left) return kept

      return { left: kept.left - size, bySteps: new Map([...kept.bySteps, [one.step, [...(kept.bySteps.get(one.step) ?? []), one.picture]]]) }
    },
    { left: room, bySteps: new Map<number, ProofPicture[]>() },
  ).bySteps

const isBalanced = (css: string): boolean => [...css].reduce((depth, letter) => (depth < 0 ? depth : letter === '{' ? depth + 1 : letter === '}' ? depth - 1 : depth), 0) === 0
// Whether every <tag> in the markup closes, in order: no close before its open, none left open.
const closesWell = (markup: string, tag: string): boolean =>
  [...markup.matchAll(new RegExp(`<${tag}\\b(?:[^>"']|"[^"]*"|'[^']*')*?(/?)>|</${tag}\\s*>`, 'gi'))].reduce(
    (depth, found) => (depth < 0 ? depth : found[0].startsWith('</') ? depth - 1 : found[1] === '/' ? depth : depth + 1),
    0,
  ) === 0

// An SVG file as a picture nested in the box's own picture, or null when it cannot be: not one whole SVG, no size
// to read, a photo or a page inside it (the app takes those out, so it would be drawn empty), or marks that do not
// close. What the file brings is kept to itself: every name (id) and every use of one gets the mark in front, and
// its style rules are put inside the mark's own class, so they reach nothing of the box. mark: a class name no
// other picture of the box has.
export const proofPictureOf = (text: string, mark: string): ProofPicture | null => {
  const clean = text
    .replace(/^\uFEFF/, '')
    .replace(/<\?xml[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim()
  const root = clean.match(/^<svg\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*)<\/svg>$/i)
  if (!root) return null
  const [, attrText = '', body = ''] = root
  if (/<(image|foreignObject)\b/i.test(body)) return null
  if (!closesWell(body, 'svg') || !closesWell(body, 'g')) return null
  const attrs = [...attrText.matchAll(/([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(found => [found[1] ?? '', found[2] ?? found[3] ?? ''] as const)
  const valueOf = (name: string) => attrs.find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] ?? ''
  const lengthOf = (name: string) => Number(valueOf(name).match(/^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/)?.[1] ?? Number.NaN)
  const [minX = 0, minY = 0, boxWidth = Number.NaN, boxHeight = Number.NaN] = valueOf('viewBox').trim() === '' ? [0, 0, lengthOf('width'), lengthOf('height')] : valueOf('viewBox').trim().split(/[\s,]+/).map(Number)
  if (![minX, minY, boxWidth, boxHeight].every(Number.isFinite) || boxWidth <= 0 || boxHeight <= 0) return null
  const sheets = [...body.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(found => found[1] ?? '')
  if (sheets.some(css => !isBalanced(css.replace(/<!\[CDATA\[|\]\]>/g, '')) || /<(?!!\[CDATA\[)/.test(css))) return null
  const ids = [...clean.matchAll(/\sid\s*=\s*(?:"([^"]+)"|'([^']+)')/g)].map(found => found[1] ?? found[2] ?? '')
  // a name that reads as a colour (#abc) is left alone in the style rules: there it may be the colour
  const ruleIds = ids.filter(id => !/^[0-9a-f]{3,8}$/i.test(id))
  const renamed = (markup: string) =>
    markup
      .replace(/(\sid\s*=\s*["'])([^"']+)(["'])/g, `$1${mark}-$2$3`)
      .replace(/url\(\s*["']?#([^)"'\s]+)["']?\s*\)/g, `url(#${mark}-$1)`)
      .replace(/((?:xlink:)?href\s*=\s*["'])#([^"']+)(["'])/g, `$1#${mark}-$2$3`)
  const scoped = (css: string) =>
    `.${mark}{${ruleIds.reduce((rules, id) => rules.replace(new RegExp(`(?<!url\\(\\s*["']?)#${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g'), `#${mark}-${id}`), css.replace(/<!\[CDATA\[|\]\]>/g, ''))}}`
  const inner = renamed(body.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '\u0000')).split('\u0000').reduce((whole, part, i) => (i === 0 ? part : `${whole}<style>${renamed(scoped(sheets[i - 1] ?? ''))}</style>${part}`), '')
  const gone = new Set(['width', 'height', 'x', 'y', 'viewbox', 'preserveaspectratio', 'class', 'id', 'version', 'baseprofile'])
  const kept = attrs.filter(([key]) => !gone.has(key.toLowerCase()) && !key.toLowerCase().startsWith('xmlns')).map(([key, value]) => `${key}="${value.replace(/"/g, '&quot;')}"`)
  const head = [`class="${['proof', mark, valueOf('class')].filter(Boolean).join(' ')}"`, `viewBox="${minX} ${minY} ${boxWidth} ${boxHeight}"`, 'preserveAspectRatio="xMinYMin meet"', ...kept].join(' ')

  return { head: renamed(` ${head}`).trim(), inner, ratio: boxHeight / boxWidth }
}

// How tall the list is with every row closed.
export const stepBoxHeight = (rows: readonly StepBoxRow[]): number => rows.reduce((sum, row) => sum + row.height, 0)

// The rules that make the picture's own document scroll: the document is as tall as its content, not the frame.
const WHEEL_FRAME = 'html{height:auto!important;overflow-x:hidden!important;overflow-y:auto!important;scrollbar-width:thin}body{height:auto!important;overflow:visible!important;position:relative!important}'
// Where the document stands when it opens: a mark of the box's height at that place.
const wheelStart = (top: string, height: string) => `body::before{content:"";position:absolute;left:0;top:${top};width:1px;height:${height};scroll-initial-target:nearest}`

const WHEEL_NODE_X = 16
const WHEEL_NODE_Y = 14
const WHEEL_TEXT_X = 40
const WHEEL_BASELINE = 18
const WHEEL_LIGHT: Record<StageState, string> = { done: '#1a7f37', doing: '#9a6700', blocked: '#cf222e', waiting: '#6e7781', yourTurn: '#8250df', unsure: '#6e7781', review: '#0969da' }
const WHEEL_STATES: readonly StageState[] = ['done', 'doing', 'blocked', 'waiting', 'yourTurn', 'unsure', 'review']
const wheelDetailPx = (lines: number) => lines * WHEEL_LINE_PX + 12

// One row of the box: the line from the step before, the node, the line to the next step, the name and the state
// line. The press rule: a press on the row puts 'open' on it, a press anywhere in the list takes it off — so a press
// on another row moves the mark there. The row opens nothing inside the list: its step shows in the card under the
// list. isNow: the step whose card shows while no row is pressed.
const stepBoxRow = (row: StepBoxRow, top: number, isMoving: boolean, isNow: boolean): string => {
  const color = NODE_COLOR[row.tone]
  const y = top + WHEEL_NODE_Y
  const piece = (from: number, to: number, tone: StageState) => `<line x1="${WHEEL_NODE_X}" y1="${from}" x2="${WHEEL_NODE_X}" y2="${to}" stroke="${lineColorOf(tone)}" stroke-width="${RAIL_STROKE}"/>`
  const hasRing = row.tone === 'doing' || row.tone === 'blocked' || row.tone === 'yourTurn'
  const ring = !hasRing
    ? ''
    : isMoving && row.tone === 'doing'
      ? `<circle class="spread" cx="${WHEEL_NODE_X}" cy="${y}" r="7" fill="none" stroke="${color}" stroke-width="2"/>`
      : `<circle cx="${WHEEL_NODE_X}" cy="${y}" r="10" fill="none" stroke="${color}" stroke-width="1.5" opacity=".5"/>`
  const bottom = top + row.height
  const words = [
    ...row.lines.map((line, i) => `<text class="nm" x="${WHEEL_TEXT_X}" y="${top + WHEEL_BASELINE + WHEEL_LINE_PX * i}">${xmlText(line)}</text>`),
    `<text class="st s-${row.tone}" x="${WHEEL_TEXT_X}" y="${top + WHEEL_BASELINE + WHEEL_LINE_PX * row.lines.length}">${xmlText(row.word)}</text>`,
    ...row.look.map((line, i) => `<text class="lk" x="${WHEEL_TEXT_X}" y="${top + WHEEL_BASELINE + WHEEL_LINE_PX * (row.lines.length + 1 + i)}">${xmlText(line)}</text>`),
  ]
  const name = isNow ? 'row now' : 'row'

  return [
    `<g class="${name}" id="r${row.step}">`,
    `<rect class="hit" x="0" y="${top}" width="100%" height="${row.height}"/>`,
    row.prev === null ? '' : piece(top, y - 9, row.prev),
    row.next === null ? '' : piece(y + 9, bottom, row.tone),
    ring,
    `<circle cx="${WHEEL_NODE_X}" cy="${y}" r="7" fill="${row.tone === 'waiting' ? 'none' : color}" stroke="${color}" stroke-width="2"/>`,
    ...words,
    `<set attributeName="class" to="${name} open" begin="r${row.step}.click" end="all.click"/>`,
    '</g>',
  ].join('')
}

// Where one step's card stands in the picture. top: where the card begins — under the list's window and a gap.
// card: the room it takes, down to the picture's end. window: how tall the list's window is while this card shows.
// whole: how tall the card is with all it says.
type StepCardPlace = { card: number; top: number }
const STEP_CARD_TEXT_X = 12

// One step's card: its title and lines (and proof pictures) in a window as tall as the card's room. The card of
// step N shows while row N is pressed (the row's press puts 'on' on it, a press anywhere in the list takes it off).
// The card itself is not pressed: nothing on it changes its size. Its lines are one part (in) inside the window:
// the part a wheel turns when the card says more than its room holds.
const stepBoxCard = (row: StepBoxRow, place: StepCardPlace, isNow: boolean): string => {
  const picturesPx = row.pictures.reduce((sum, one) => sum + one.height + PROOF_GAP_PX, 0)
  const pictureTops = row.pictures.reduce<number[]>(
    (list, _, k) => [...list, k === 0 ? 6 + WHEEL_LINE_PX * (row.title.length + row.picturesAt) : (list[k - 1] ?? 0) + (row.pictures[k - 1]?.height ?? 0) + PROOF_GAP_PX],
    [],
  )
  const name = isNow ? 'cd now' : 'cd'

  return [
    `<g class="${name}" id="c${row.step}">`,
    `<set attributeName="class" to="${name} on" begin="r${row.step}.click" end="all.click"/>`,
    // the card's edge goes round the whole of the card's room, however much the card says: every card has one place
    `<rect class="bg" rx="8" y="${place.top + 0.5}" height="${Math.max(1, place.card - 1)}" stroke="${NODE_COLOR[row.tone]}"/>`,
    `<svg class="vp" x="0" y="${place.top + 4}" height="${Math.max(1, place.card - STEP_CARD_PAD_PX)}"><g class="in">`,
    ...row.title.map((line, i) => `<text class="tt s-${row.tone}" x="${STEP_CARD_TEXT_X}" y="${WHEEL_BASELINE + WHEEL_LINE_PX * i}">${xmlText(line)}</text>`),
    ...row.detail.map(
      (line, i) =>
        `<text class="k-${line.look}" x="${STEP_CARD_TEXT_X}" y="${WHEEL_BASELINE + WHEEL_LINE_PX * (row.title.length + i) + (i >= row.picturesAt ? picturesPx : 0)}">${xmlText(line.text)}</text>`,
    ),
    ...row.pictures.map((one, k) => `<svg ${one.head} x="${STEP_CARD_TEXT_X}" y="${pictureTops[k] ?? 0}" width="${one.width}" height="${one.height}">${one.inner}</svg>`),
    '</g></svg>',
    '</g>',
  ].join('')
}

// The rows as one picture text: the list in a window and, under the window, the card of one step — where the step
// card of the flow always stood. A press on a row shows that step in the card; with no row pressed the card is the
// step work stands at. The press and the card are in one picture because a press inside a picture cannot reach the
// pane around it.
// The document is taller than the picture by what the list has more than its window, so it scrolls by itself. The
// picture is held to the frame — the document scrolls under it and the picture does not move — and what is tied to
// the document's scroll place is the rows inside the window, which go up by as much. (Letting the picture scroll
// and moving the window and the card back into place made the card jump for single frames: two moves that the
// screen did not draw together.)
// The picture has one height, and so have the list's window and the card's room under it: whichever row is
// pressed, the card stands at one place — it never comes up over the list. The card's edge goes round the whole
// room; a card that says less leaves the room's end empty. The window's height is one value (--w); the whole
// height of what the shown card says is a value that card sets (--c): the step work stands at first, then the
// pressed row's.
// A card that says more than its room holds turns inside the room: a place laid over the room scrolls by itself,
// and the card's lines go up by as much. So each wheel turns what it is on — the list's rows over the list, the
// card's lines over such a card — and neither moves the other. The card is a scroll section of its own: while the
// pointer is on a card, long or short, the document does not scroll. A wheel over a card that fits its room moves
// nothing in the picture, and at a long card's end the wheel goes on to the pane, not to the list. A press on a
// row puts that place away for the time of the press, so the next card begins at its top.
// The list's scroll bar stands by the list alone. The document's own bar is not shown — it would run the whole
// picture, down the card's side too, and the two sections would read as one. A drawn bar at the window's right
// edge goes down as the list goes up, as long as the window's share of the list; it takes no press.
// startAt: the step (its number) the list shows first — one row of what came before stays in view — and whose
// card shows first; null: the top and the first step. room: the height of the list's window. card: the height of
// the card's room under it (0: no card, the list alone) — stepFrameOf gives both. isMoving: whether the step in
// progress moves.
// The text holds nothing the app takes out of a picture (no script, no link, no image) and nothing that changes
// by itself, so the same rows give the same text, letter for letter.
export const stepBoxSource = (rows: readonly StepBoxRow[], opts: { startAt: number | null; room: number; card: number; isMoving: boolean }): string => {
  const tops = rows.reduce<number[]>((list, row, i) => [...list, i === 0 ? 0 : (list[i - 1] ?? 0) + (rows[i - 1]?.height ?? 0)], [])
  const total = Math.max(1, stepBoxHeight(rows))
  const least = Math.max(1, opts.room)
  const most = Math.max(0, opts.card)
  const hasCard = most > 0
  const frame = least + (hasCard ? STEP_CARD_GAP_PX + most : 0)
  // every card stands at one place, as tall as the card's room: under the window and the gap
  const place: StepCardPlace = { card: most, top: least + STEP_CARD_GAP_PX }
  const wholes = rows.map(stepCardPx)
  const startRow = opts.startAt === null ? -1 : rows.findIndex(row => row.step === opts.startAt)
  const nowAt = Math.max(0, startRow)
  const nowStep = rows[nowAt]?.step ?? null
  // the list's window: one height, whichever card shows
  const window = least
  const roll = Math.max(0, total - window)
  // one row of what came before stays in view — unless the window cannot hold that row and the step together
  const hasLead = startRow > 0 && (rows[startRow - 1]?.height ?? 0) + (rows[startRow]?.height ?? 0) <= window
  const startTop = startRow < 0 ? null : Math.min(roll, tops[hasLead ? startRow - 1 : startRow] ?? 0)
  const windowPx = hasCard ? 'var(--w)' : `${least}px`
  // the length of the list's bar in a window: the window's share of the list, 24 at least — nothing when the list
  // does not roll in that window
  const barOf = (one: number) => (total > one ? Math.min(one, Math.max(24, Math.round((one * one) / total))) : 0)
  const moves = opts.isMoving && rows.some(row => row.tone === 'doing')
  const ROW = '#all>.row'
  const SIZE = '#card>.cd'
  const INNER = `${SIZE}>.vp>.in`
  const MONO = 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace'
  const stateFill = (state: StageState) => (NODE_COLOR[state] === NODE_COLOR.waiting ? '#8b949e' : NODE_COLOR[state])
  const style = [
    WHEEL_FRAME,
    // the list's window, and the whole height of the card that shows
    hasCard ? `html{timeline-scope:--cd;--w:${window}px;--c:${wholes[nowAt] ?? 0}px}${rows.map((row, i) => `html:has(#c${row.step}.on){--c:${wholes[i] ?? 0}px}`).join('')}` : '',
    // the document has the height to scroll through; the picture is held to the frame and does not scroll with it
    `body{height:calc(${frame}px + max(0px,${total}px - ${windowPx}))!important}`,
    `body>svg{position:fixed!important;left:0!important;top:0!important;width:100%!important;height:${frame}px!important}`,
    startTop === null ? '' : wheelStart(`${startTop}px`, `${frame}px`),
    // the rows roll inside the window as the document scrolls
    hasCard ? '#lw>rect{height:var(--w)}' : '',
    '#all{animation:roll linear both;animation-timeline:scroll(root)}',
    `@keyframes roll{to{transform:translateY(min(0px,${windowPx} - ${total}px))}}`,
    // the place over the card's room, with a scroll of its own while the card says more than the room holds; the
    // card's lines go up as far as it has scrolled
    hasCard
      ? [
          `body::after{content:"x";color:transparent;font-size:1px;user-select:none;position:fixed;left:0;top:calc(var(--w) + ${STEP_CARD_GAP_PX}px);width:100%;height:calc(${frame - STEP_CARD_GAP_PX}px - var(--w));line-height:var(--c);overflow-x:hidden;overflow-y:auto;scrollbar-width:thin;scroll-timeline:--cd block}`,
          'html:has(#all>.row:active) body::after{display:none}',
          `${INNER}{animation:turn linear both;animation-timeline:--cd}`,
          `@keyframes turn{to{transform:translateY(min(0px,${frame - STEP_CARD_GAP_PX}px - var(--w) - var(--c)))}}`,
          // the card is a scroll section of its own: while the pointer is on that place the document does not
          // scroll, whichever card shows — a wheel there turns a card longer than its room and never the list
          'html:has(body:hover):not(:has(svg:hover)){overflow-y:hidden!important}',
          // the list's bar stands by the list alone: the document's own bar would run the whole picture, down the
          // card's side too, so it is not shown; a drawn bar at the window's right edge goes down as the list goes up
          `html{scrollbar-width:none}html{--t:${barOf(window)}px}`,
          '#bar{height:var(--t);fill:#8b949e;fill-opacity:.5;pointer-events:none;animation:bar linear both;animation-timeline:scroll(root)}',
          '@keyframes bar{to{transform:translateY(calc(var(--w) - var(--t)))}}',
        ].join('')
      : '',
    // every rule names the picture's own parts from the top down (#all>.row>…, #card>.cd>…): a proof picture nested
    // in a card keeps its own letters and colours
    `${ROW}>text{font:13px ${MONO};fill:#c9d1d9}`,
    `${ROW}{cursor:pointer}${ROW}>.hit{fill:#8b949e;fill-opacity:0}${ROW}:hover>.hit{fill-opacity:.1}#all:not(:has(>.open))>.now>.hit{fill-opacity:.12}#all>.open>.hit{fill-opacity:.18}`,
    WHEEL_STATES.map(state => `${ROW}>.s-${state}{fill:${stateFill(state)}}`).join(''),
    `${ROW}>.lk{fill:#8b949e}`,
    // one card shows at a time: the pressed row's, else the card of the step work stands at
    '#card>.cd{display:none}#card>.on,#card:not(:has(>.on))>.now{display:inline}',
    // the card's edge, as the step card under the flow has it: a round line in the step's colour, nothing behind
    `${SIZE}>.bg{fill:none;stroke-width:1;x:.5px;width:calc(100% - 1px)}`,
    `${INNER}>text{font:13px ${MONO};fill:#c9d1d9;white-space:pre}${INNER}>.tt,${INNER}>.k-head,${INNER}>.k-made,${INNER}>.k-used{font-weight:600}`,
    `${INNER}>.k-dim{fill:#8b949e}${INNER}>.k-made{fill:#3fb950}${INNER}>.k-used{fill:#4f8cff}${INNER}>.k-warn{fill:#f85149}`,
    WHEEL_STATES.map(state => `${INNER}>.s-${state}{fill:${stateFill(state)}}`).join(''),
    moves
      ? `@keyframes spread{from{transform:scale(1);opacity:.8}to{transform:scale(2);opacity:0}}${ROW}>.spread{transform-box:fill-box;transform-origin:center;animation:spread 1.6s ease-out infinite}@media (prefers-reduced-motion:reduce){${ROW}>.spread{animation:none;transform:scale(1.4);opacity:.5}}`
      : '',
    `@media (prefers-color-scheme:light){${ROW}>text,${INNER}>text{fill:#24292f}${ROW}>.lk,${INNER}>.k-dim{fill:#57606a}${INNER}>.k-made{fill:#1a7f37}${INNER}>.k-used{fill:#0969da}${INNER}>.k-warn{fill:#cf222e}${WHEEL_STATES.map(state => `${ROW}>.s-${state},${INNER}>.s-${state}{fill:${WHEEL_LIGHT[state]}}`).join('')}}`,
    inkRules(`${ROW}>text,${INNER}>text{fill:${inkPick('#24292f', '#c9d1d9')}}${ROW}>.lk,${INNER}>.k-dim{fill:${inkPick('#57606a', '#8b949e')}}${INNER}>.k-made{fill:${inkPick('#1a7f37', '#3fb950')}}${INNER}>.k-used{fill:${inkPick('#0969da', '#4f8cff')}}${INNER}>.k-warn{fill:${inkPick('#cf222e', '#f85149')}}${WHEEL_STATES.map(state => `${ROW}>.s-${state},${INNER}>.s-${state}{fill:${inkPick(WHEEL_LIGHT[state], stateFill(state))}}`).join('')}`),
  ].join('')
  const list = rows.map((row, i) => stepBoxRow(row, tops[i] ?? 0, opts.isMoving, row.step === nowStep)).join('')
  const cards = hasCard ? rows.map(row => stepBoxCard(row, place, row.step === nowStep)).join('') : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${frame}"><style>${style}</style><clipPath id="lw"><rect x="0" y="0" width="100%" height="${window}"/></clipPath><g clip-path="url(#lw)"><g id="all">${list}</g></g><g id="card">${cards}</g>${hasCard ? '<g transform="translate(-6 0)"><rect id="bar" x="100%" y="0" width="4" rx="2"/></g>' : ''}</svg>`
}

// Whether a list can be drawn as a wheel box at all: only in the desktop app (the terminal has no picture part,
// the editor and the phone draw a picture as an image), and only while the picture text is one the app takes.
// The step flow asks only this: a short list is a wheel box too, its box as tall as the list.
export const wheelPictureFit = (one: { surface: string; hasSvg: boolean; sourceLength: number }): boolean =>
  one.surface === 'desktop' && one.hasSvg && one.sourceLength <= WHEEL_SOURCE_LIMIT

// Whether the review picture is drawn as a wheel box: where one can be drawn, and only when the content is taller
// than the box.
export const wheelBoxFit = (one: { surface: string; hasSvg: boolean; contentPx: number; roomPx: number; sourceLength: number }): boolean =>
  wheelPictureFit(one) && one.contentPx > one.roomPx

// The step whose card stands under the box: the one a person went to, else the step work stands at, else the first
// step not done yet, else the last. Counted from 0; null for a plan without steps.
export const proofStepOf = (picked: number | null, stages: readonly Stage[]): number | null => {
  if (stages.length === 0) return null
  if (picked !== null && Number.isInteger(picked) && picked >= 0 && picked < stages.length) return picked
  const here = stages.findIndex(stage => stage.state === 'doing' || stage.state === 'blocked' || stage.state === 'yourTurn')
  if (here >= 0) return here
  const open = stages.findIndex(stage => stage.state !== 'done')

  return open >= 0 ? open : stages.length - 1
}

// Where a box of the review picture stands: the top of the first named box the picture holds (a rectangle's y, the
// highest point of a diamond), in the picture's own units. An arrow's name is never where the picture starts.
export const reviewNodeTop = (svg: string, names: readonly string[]): number | null => {
  for (const name of names) {
    if (!name.startsWith('n-') || !REVIEW_NAME.test(name)) continue
    const at = svg.indexOf(`id="${name}"`)
    if (at < 0) continue
    const end = svg.indexOf('</g>', at)
    const shape = svg.slice(at, end < 0 ? undefined : end).match(/<(rect|polygon)\b[^>]*class="shape"[^>]*>/)
    if (!shape) continue
    const y = shape[0].match(/\sy="([-\d.]+)"/)
    if (shape[1] === 'rect' && y) return Number(y[1])
    const points = (shape[0].match(/\spoints="([^"]*)"/)?.[1] ?? '').trim().split(/\s+/).map(pair => Number(pair.split(',')[1])).filter(value => Number.isFinite(value))
    if (points.length > 0) return Math.min(...points)
  }

  return null
}

// How tall the pane draws a painted review picture: the height reviewPaint wrote (null when it could not size it).
export const reviewHeightOf = (painted: string): number | null => {
  const height = painted.match(/^<svg\b[^>]*>/)?.[0].match(/\sheight="([\d.]+)"/)?.[1]

  return height === undefined ? null : Number(height)
}

// A width in cells as pixels, rounded down: how wide the pane's room is for a picture.
export const pxOfCells = (cells: number): number => Math.floor(cells * CELL_PX)

// How far above the box in view the document starts, in the picture's own units.
const REVIEW_LEAD = 48

// A painted review picture as a wheel box: its own document scrolls, the picture is drawn as wide as the pane lets
// it (never wider than it was drawn for), and the document starts a little above the box in view (top: from
// reviewNodeTop; null: the top). The colours the pane put in stay. null for a picture without a size.
export const reviewBoxSource = (painted: string, opts: { top: number | null; width: number; room: number }): { source: string; height: number } | null => {
  const open = painted.match(/^<svg\b[^>]*>/)?.[0]
  const box = open?.match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/)
  if (!open || !box || !(Number(box[1]) > 0) || !(Number(box[2]) > 0)) return null
  const drawn = Math.max(1, Math.min(Math.floor(opts.width), Math.round(Number(box[1]))))
  const from = opts.top === null ? null : (Math.max(0, opts.top - REVIEW_LEAD) / Number(box[2])) * 100
  const rules = [
    WHEEL_FRAME,
    `body>svg{width:${drawn}px!important;max-width:100%!important;height:auto!important;display:block;margin:0 auto!important}`,
    from === null ? '' : wheelStart(`${from.toFixed(2)}%`, `min(${opts.room}px,${(100 - from).toFixed(2)}%)`),
  ].join('')
  const source = painted.includes('<style>') ? painted.replace('<style>', `<style>${rules}`) : `${open}<style>${rules}</style>${painted.slice(open.length)}`

  return { source, height: opts.room }
}

// ── the lead picture: the workers a lead session runs, read from the lead ledger and drawn as one picture ──
//
// A lead session takes the person's words and passes the plan's steps to workers (subagents) that run behind it.
// SCV core's lead.sh writes what happened to the lead ledger (scv/journal/.lead-ledger): one row a line, nine
// columns with a tab between — kind, time (seconds), session, worker, plan, steps, what, evidence, note; '-' is an
// empty column. The picture says what a tool line cannot: which words the host passed to which worker, what each
// worker's steps are and where it stands in them, and which scopes are over.

export type LeadRow = { kind: string; at: number; session: string; agent: string; plan: string; steps: string; what: string; evidence: string; note: string }

// The ledger's rows of these sessions, in the order written; the time in milliseconds. A line that is not a row
// (too few columns, no time) is left out. With no session named nothing is read: another session's workers are
// never shown as this one's.
export const leadRows = (text: string, sessions: readonly string[]): LeadRow[] =>
  text
    .split('\n')
    .map(line => line.split('\t'))
    .filter(cells => cells.length >= 9 && /^\d+$/.test(cells[1] ?? '') && sessions.includes(cells[2] ?? ''))
    .map(cells => {
      const cell = (value: string | undefined) => (value === undefined || value === '-' ? '' : value)

      return { kind: cell(cells[0]), at: Number(cells[1]) * 1000, session: cell(cells[2]), agent: cell(cells[3]), plan: cell(cells[4]), steps: cell(cells[5]), what: cell(cells[6]), evidence: cell(cells[7]), note: cell(cells.slice(8).join('\t')) }
    })

// The end of the ledger's text, from a whole row on, about this long — and before it, of each agent the end names
// without its launch, the last launch and what it wrote since (its made rows): an agent started days ago and still
// woken is a worker of the ledger, never "an agent no row names".
export const leadLedgerEnd = (whole: string, keep: number): string => {
  if (whole.length <= keep) return whole
  const from = whole.indexOf('\n', whole.length - keep) + 1
  const end = whole.slice(from)
  const cellsOf = (line: string) => line.split('\t')
  const rows = end.split('\n').map(cellsOf)
  const launched = new Set(rows.filter(cells => cells[0] === 'launch').map(cells => cells[3]))
  const missing = new Set(rows.map(cells => cells[3] ?? '').filter(agent => agent !== '' && agent !== '-' && !launched.has(agent)))
  if (missing.size === 0) return end
  const before = whole.slice(0, from).split('\n').filter(line => missing.has(cellsOf(line)[3] ?? '') && (line.startsWith('launch\t') || line.startsWith('made\t')))
  const launchAt = (agent: string | undefined) => before.reduce((last, line, i) => (cellsOf(line)[0] === 'launch' && cellsOf(line)[3] === agent ? i : last), -1)
  const kept = before.filter((line, i) => i >= launchAt(cellsOf(line)[3]) && launchAt(cellsOf(line)[3]) >= 0)

  return kept.length === 0 ? end : `${kept.join('\n')}\n${end}`
}

// What the host passes to a worker at work: something more (add), something else (change), something to take out.
// more: a word the host sent on to it (the ledger's resume row, written by core's hook when the host sends an agent a
// message) — its note is the message's title, and the agent's next end is its end.
export type LeadKind = 'add' | 'change' | 'delete' | 'more'
const LEAD_KINDS: readonly string[] = ['add', 'change', 'delete']
// doneAt: when the worker said that passed work was over (the ledger's finish row); null while it is open.
// by · isAtRest: in a temp plan's box, whose words they are and whether that agent is not at work (leadTemp) — one box
// holds many agents, and a word is only as far as the agent it was sent to. isEarlier: a word of the same go as a newer
// one (leadGoWords). isName: the newest word of an agent that is not at work and is past what it was launched for
// (leadNamed): what the agent was doing goes by this word, so its line carries the agent's own state.
export type LeadForward = { kind: LeadKind; at: number; note: string; doneAt: number | null; by?: string; isAtRest?: boolean; isEarlier?: boolean; isName?: boolean }
// status: running — at work; reported — it said its steps are over and the host has not closed it yet; stopped —
// it stopped before something that needs the person's yes; ended — the agent ended with no report (the ledger's end
// row, written by core's hook when a subagent stops): its scope is not over, so it keeps its box — the same box, at
// rest — until an agent is launched for those steps again or the host closes it. It is never a finished scope.
// Four more are never read from the ledger — leadTrue sets them from what the app says is at work: starting — given
// a moment ago, not at work yet; waiting — its turn is over while a command it left behind goes on; resting — a
// session that is between turns; unknown — a session nobody here can see. Only 'running' is at work.
// tries: how many agents were given this scope, this one included (set from the second on). endNote: what the agent
// said last, when the end row carries it. isSession: the scope was given to a dedicated session, not to an agent
// that runs behind this one (the launch row's note is 'session') — the same box, named as a session. note: what the
// launch row said the worker is to do (the host's words), when it says so. aliases: the other ids the ledger names
// this worker by. told: what the agent tool was told the agent is to do (core's hook writes it into the launch row's
// what column) — the box's words when the host wrote none. plans: the other plans of a worker that was given work
// with no step numbers across several plans (one agent, one box). made: the plans this worker itself wrote while at
// work (the ledger's made rows, written by core's write hook) — told apart from plans, the ones it was given: a made
// plan is never part of its scope. endedAt: when its own end row came. isTaken: after the agent's own last words the
// host wrote an end row too — it took the result (and did not say the work stopped short). isBlocked: a tool call the
// agent needed was refused to it (core's block row) — kept only for work with no step numbers, where no step says so.
// firstEndAt: when it first ended — what it was launched for is over by then, and the words sent on since are its work.
// isUnrecorded: the app says it finished ('completed') and no row says so — only the record is missing.
// isEndUnknown: it is not at work, and neither a row nor the app says how it ended: nothing is said of it but that.
// said: how its last words leave its work, when core wrote that into the end row (LeadSaid).
export type LeadWorker = {
  agent: string
  plan: string
  steps: string
  startedAt: number
  status: 'running' | 'reported' | 'stopped' | 'ended' | 'starting' | 'waiting' | 'resting' | 'unknown'
  forwards: LeadForward[]
  tries?: number
  endNote?: string
  said?: LeadSaid
  isSession?: boolean
  note?: string
  aliases?: string[]
  told?: string
  plans?: string[]
  made?: string[]
  // the plan and the code did not match when the agent ended (the ledger's unmatched row): 'unmatched' — they differ
  // after the turn-backs; 'unknown' — the check could not compare. A later matched row takes either away
  mismatch?: 'unmatched' | 'unknown'
  endedAt?: number
  isTaken?: boolean | undefined
  isBlocked?: boolean
  firstEndAt?: number
  isUnrecorded?: boolean
  isEndUnknown?: boolean
  tasks?: LeadTask[]
}
// One work of a temp plan (leadTemp): an agent started with no plan named, and how far it is. short: it ended before
// its work was over; lost: nobody says how it ended (isEndUnknown); asking · waits: its last words ask the person, or
// say it goes on when something has come (LeadSaid) — the app does not say it waits, as it does of 'waiting'. endNote: the agent's own last words. made: the
// plans it wrote. passed: how many words were sent on to it. word: the newest word sent on since it first ended — what
// it did last goes by it. goAt: when the work it has in hand was given (leadGoAt).
export type LeadTask = { agent: string; name: string; state: 'running' | 'starting' | 'waiting' | 'stopped' | 'short' | 'lost' | 'asking' | 'waits' | 'done'; startedAt: number; endedAt: number; endNote?: string; made?: string[]; passed?: number; isUnrecorded?: boolean; isPastFirst?: boolean; word?: string; goAt?: number }
// The host's words for work that stopped short: such an end row does not finish anything.
const LEAD_SHORT_END = /멈춤|멈췄|막힘|막혀|막혔|못 ?끝|끝내지 못|못 ?받|찾지 못|끊겨|끊김|실패|stopped|blocked|unfinished|not finished|failed/i
// How long an agent's own last words wait for the host to read them.
export const LEAD_READ_MS = 10 * 60_000
// An agent that ended with a result in its own words, which the host has not answered (isTaken not set yet), and
// nothing on the way stopped it. Its own words say whether they are a result (leadSaid): work it waits for, a question
// or a part left is none. One that finished with only its record missing (isUnrecorded) has no words, and is one too.
const isLeadUnread = (worker: LeadWorker): boolean =>
  worker.status === 'ended' && !worker.isSession && worker.endedAt !== undefined && worker.isTaken === undefined && !worker.isBlocked && (worker.isUnrecorded === true || saidOf(worker) === 'done')
// Whether an agent's own words say it stopped short: the note is it or ends with it, or its first sentence — what the
// note is about — ends with a stop or a "could not". A stop in a later sentence is about something on the way.
const isShortNote = (note: string): boolean => {
  const first = note.match(/^.*?[.!?…](?=\s)/)?.[0] ?? note

  return LEAD_TASK_SHORT.test(note) || LEAD_TASK_SHORT.test(first) || /(지 못했(습니다|음|다)|못 ?[가-힣]{1,5}(음|함|냄|김|됨|습니다))[\s.!…]*$/.test(first)
}
// How an agent's last words leave its work: 'done' — over; 'wait' — it goes on when something behind it, or an hour, has
// come; 'ask' — it waits for the person's answer, choice or yes; 'left' — a part is left, or it stopped short.
export type LeadSaid = 'done' | 'wait' | 'ask' | 'left'
const LEAD_WAITS =
  /기다리(는 중|고 있|겠|며)|기다립니다|기다린 (뒤|후)|[^인] 기다림|(^|[^가-힣])[가-힣]{1,6}는 중(입니다|이고|이라|이며|임|[^\p{L}\p{N}]*$)|(돌|돌리|받|만들|찍|뽑|굽|올리|확인하)고 있(습니다|고|음|어)|뒤에서 (시작|돌|도는)|(끝나면|오면|되면|뜨면|풀리면|알리면) .*(겠습니다|겠음)[^\p{L}\p{N}]*$|(끝나면|오면) .*(알림|알려|알립|마무리|보고|이어|넘어|시작|검토|만듭|넣습)|\d+시( ?\d+분)?(부터|쯤|에) .*(받습니다|시작합니다|겠습니다)[^\p{L}\p{N}]*$|분?부터입니다|(오면|끝나면|풀리면|되는 대로|지는 대로) .*(받|이어|잇|올리)[^.]{0,8}(습니다|니다|음)|(풀릴|끝날|올) 때까지 .*(없습니다|기다)|waiting (for|until)|still running|running in the background|I.ll (continue|check|resume|go on)/iu
const LEAD_ASKS =
  /(골라|정해|답해|결정해|허락해|허가해) ?(주세요|주시면|주셔야|야 (합|함|할))|(하나|어느|할지|되는지)[^.?!]*(골라|알려) ?(주세요|주시면)|(허가|허락|결정|답)(이|가|을|를)? ?(하나씩 ?)?(더 ?)?(있어야|필요|기다|받아야|주시면|오면)|(사용자|사람)가 (정할|고를|답할) (차례|때)|(needs?|waiting for) (your|a) (answer|decision|approval|yes)|([?？]|까요)[^\p{L}\p{N}]*$/iu
const LEAD_STOPS = /절반만|나머지[^.]*아직|(멈췄|막혔)(습니다|음|다)[^\p{L}\p{N}]*$|안 됐(습니다|음|다)|만 남(았|음)|끝난 것이 아|끝나지 않/iu
const LEAD_LEAVES =
  /멈췄|멈춥|멈춤|멈추고|막혔(습|고|음|어|다)|막혀|막힘|막아서|못 ?끝|못 ?했|못했|못함|못 ?받|절반|중간까지|일부만|남기고|남았|남음|남아 있(습|고|음|어)|남은 (것|일)(은|이) |나머지는|아직|unfinished|not finished|stopped|blocked|remain/iu
// What an agent often says it did not do without its work being unfinished — a check, a test, a commit, a release — and
// a stop it tells of that is over: "fixed what was stuck", "went another way".
const LEAD_ASIDE = /커밋|배포|확인|시험|서버[^.]*(올리|올려|반영|적용|켜|시작)|실제|눈으로|귀로|보지|들어 ?보|기록|지시|commit|deploy|막힘을|막혔던|못 받던|멈춤 없이|다른 (길|방법)(로|으로)/iu
// Said outright that something is left, the work is not over, whatever it is — a check, a test or a release too.
const LEAD_REMAINS =
  /남았([^던]|$)|남음|남습니다|남아 ?있(습|고|음|어|다|네|으)|남은 ?(건|게|(것|일|거|단계|작업|부분)(은|는|이|가|:| :))( |$)|아직(입니다|이다|임|이에요|이고|이며|[^\p{L}\p{N}]*$)|(is|are) left|still pending|still remain|remains? to|not finished|unfinished/iu
// A record or a result file that stays behind is no work left.
const LEAD_KEPT = /(기록|로그|결과|파일|사진|흔적)(은|는|이|가|도|만)? ([가-힣/]+에 |그대로 |계속 )?(남았|남음|남아 ?있)|막힘을|막혔던|못 받던/u
// "Nothing is left" says no part is left: such words are taken out before the rest is read. Not in a sentence with a
// condition — "until the build ends there is nothing left to do" waits, "nothing left but the sound" has a part left.
const LEAD_CONDITION = /때까지|동안|말고|빼고|외에|밖에|제외|(^|[^화장측전정표도단])면[ ,]|(뒤|후)(에|에는)?,? (더 |이제 )?(남은|할)/u
const LEAD_NOTHING =
  /((아직|더|더는|이제|따로|현재) )*((남은|남아 있는|남겨 둔|더 할|안 끝난|끝나지 않은|못 ?끝낸|못 ?받은|못 ?한|막힌|멈춘|미룬|기다리는( 중인)?|기다릴|(뒤에서 )?(도는|돌고 있는)|(답|허락|허가|결정|선택)(이|을|를)? ?(필요한|기다리는|받아야 할|받을)|(정|결정|선택)(할|해야 할)|고를|골라야 할|물을) (것|거|건|게|일|곳|문제|작업|단계|부분|시험|명령|에이전트)|막힘|멈춤|기다림)(은|는|이|가|도)?( (하나도|더는?|이제|따로|전혀))* 없(습니다|었습니다|었음|음|다(?!고|면|는)|고|으며|네요|어요|이)|(nothing|no (work|tasks?|steps?|items?|parts?))( else)?( is| are)?( left)? ?(remains?|remaining|left|blocked|unfinished)|no remaining [a-z]+/giu
const leadDenied = (sentence: string): string => (LEAD_CONDITION.test(sentence) ? sentence : sentence.replace(LEAD_NOTHING, ''))
// The words of an end row whose agent did not say which (core writes it into the row's evidence column: 'said:wait'),
// by the first three sentences of its note. Core's scv_lead_said_kind reads the whole message with the same words.
// Words can be missed, so it leans to "not over": a doubt keeps the box.
export const leadSaid = (note: string): LeadSaid => {
  const head = note
    .replace(/([.?!])["”)*]*\s+/gu, '$1\n')
    .split('\n')
    .filter(one => one.trim() !== '')
    .slice(0, 3)
    .map(leadDenied)
  if (head.some(one => LEAD_WAITS.test(one) && !/고쳤|바꿨|없앴/.test(one))) return 'wait'
  if (head.some(one => LEAD_ASKS.test(one) && !/훅이? ?(막|거절)/.test(one))) return 'ask'

  return isShortNote(note) || head.some(one => (LEAD_STOPS.test(one) && !/기록|지시|plan-link/.test(one)) || (LEAD_LEAVES.test(one) && !LEAD_ASIDE.test(one)) || (LEAD_REMAINS.test(one) && !LEAD_KEPT.test(one))) ? 'left' : 'done'
}
// How an ended agent's last words leave its work; undefined: it is not at rest, the host took its result, or it said nothing.
const saidOf = (worker: LeadWorker): LeadSaid | undefined =>
  worker.status !== 'ended' || worker.isSession || worker.isTaken !== undefined ? undefined : (worker.said ?? (worker.endNote === undefined ? undefined : leadSaid(worker.endNote)))
// It waits for the person's answer, and only the host's next word to it says it got one: it is never settled by time.
const isAsking = (worker: LeadWorker): boolean => saidOf(worker) === 'ask'
// note · plans: what a scope with no step numbers was, kept so its finished line still says it. made: the plans the
// worker wrote while at work. isSession: a dedicated session's scope. tasks: the works of a temp plan (leadTemp).
// maker: of a temp plan, the one work that wrote a plan still open — what its finished line tells of (leadKept).
export type LeadDone = { agent: string; plan: string; steps: string; startedAt: number; endedAt: number; note?: string; plans?: string[]; made?: string[]; isSession?: boolean; tasks?: LeadTask[]; maker?: LeadTask; aliases?: string[]; firstEndAt?: number }
// unknown: the agents the app says are at work and no row names (leadUnknown): what each was told to do, '' when the
// list cannot say which of them it is.
export type LeadState = { workers: LeadWorker[]; finished: LeadDone[]; unknown?: { agent: string; name: string }[] }

// A temp plan's name, as core's hook writes it for an agent started with no plan named: the day and a number (the
// next number when the day changes or ten works are in it). It has no folder; it stands in the ledger alone.
const LEAD_TEMP = /^temp-\d{4}(\d{2})(\d{2})-(\d+)$/
const leadTempDay = (plan: string): string | null => {
  const found = plan.match(LEAD_TEMP)

  return found ? `${found[1]}-${found[2]} (${found[3]})` : null
}

// The rows with the launches of a temp plan that turned out to be a plan's work put right. The hook writes a launch
// the moment the agent starts, from the words given to it alone; the host may write the plan and the steps a moment
// later — under the agent's id, then the temp row goes; or under a name of its own, then the temp row takes that
// plan and those steps. Names and agents are paired in the order written, and only when as many names as agents wait:
// one name for two agents could be either's, so both stay where they are.
export const leadRealRows = (rows: readonly LeadRow[]): LeadRow[] => {
  const isLaunch = (row: LeadRow) => row.kind === 'launch' && row.agent !== ''
  const isTemp = (row: LeadRow) => isLaunch(row) && LEAD_TEMP.test(row.plan)
  if (!rows.some(isTemp)) return [...rows]
  const isSoon = (from: LeadRow, row: LeadRow) => row.at - from.at >= 0 && row.at - from.at <= LEAD_START_MS
  const kept = rows.filter((row, i) => !(isTemp(row) && rows.slice(i + 1).some(one => isLaunch(one) && !LEAD_TEMP.test(one.plan) && one.agent === row.agent)))
  const isNamed = (row: LeadRow) =>
    isLaunch(row) && row.plan !== '' && !LEAD_TEMP.test(row.plan) && row.note !== 'session' && row.note !== 'auto' && !LEAD_ENGINE_ID.test(row.agent) &&
    !kept.some(one => isLaunch(one) && one.plan === row.plan && LEAD_ENGINE_ID.test(one.agent) && isSoon(one, row))
  const names = kept.filter(isNamed)
  const pairs = names.reduce<Map<LeadRow, LeadRow>>((taken, name) => {
    const wait = kept.filter(one => isTemp(one) && !taken.has(one) && isSoon(one, name))
    const last = wait[wait.length - 1]
    const first = wait[0]
    const left = last ? names.filter(one => ![...taken.values()].includes(one) && isSoon(last, one)) : []

    return first && left.length === wait.length ? taken.set(first, name) : taken
  }, new Map())

  return kept.map(row => {
    const name = pairs.get(row)

    return name ? { ...row, plan: name.plan, steps: name.steps } : row
  })
}

// The rows as the workers still open (launched, not closed), each with what was passed to it, and the scopes that
// are over (closed), oldest first. A finish row closes the oldest open passed work of its kind; a row for a worker
// that was never launched says nothing. A launch takes the place of the ended agents of the same plan whose steps it
// shares: one scope has one box, and the new one counts the tries. A word sent on to an agent (a resume row) sets it
// to work again, a scope that was closed too; a word the route command has written already ('routed') is not counted a
// second time.
const overBy = (forwards: readonly LeadForward[], at: number): LeadForward[] => forwards.map(one => (one.kind === 'more' && one.doneAt === null ? { ...one, doneAt: at } : one))
export const leadWorkers = (rows: readonly LeadRow[]): LeadState =>
  rows.reduce<LeadState>(
    (state, row) => {
      if (row.agent === '') return state
      if (row.kind === 'launch') {
        const numbers = leadStepNumbers(row.steps)
        const isRetried = (one: LeadWorker) => one.agent !== row.agent && one.status === 'ended' && one.plan === row.plan && leadStepNumbers(one.steps).some(step => numbers.includes(step))
        const tries = state.workers.filter(isRetried).reduce((sum, one) => sum + (one.tries ?? 1), 1)
        // the box of a scope given again keeps the plans the earlier tries wrote
        const made = [...new Set(state.workers.filter(isRetried).flatMap(one => one.made ?? []))]
        const isSession = row.note === 'session'
        const note = isSession || row.note === 'auto' ? '' : row.note
        const told = isSession ? '' : row.what
        const words = (one: LeadWorker) => ({ ...(one.note || note === '' ? {} : { note }), ...(one.told || told === '' ? {} : { told }) })
        // work with no step numbers, given to a worker that is open with none, on another plan: the same worker over
        // one plan more — never a second box, never the first plan lost
        const own =
          numbers.length === 0 && row.plan !== ''
            ? state.workers.find(one => (one.agent === row.agent || (one.aliases ?? []).includes(row.agent)) && one.status !== 'ended' && leadStepNumbers(one.steps).length === 0 && one.plan !== '' && one.plan !== row.plan)
            : undefined
        if (own)
          return {
            ...state,
            workers: state.workers.map(one =>
              one === own ? { ...one, ...((one.plans ?? []).includes(row.plan) ? {} : { plans: [...(one.plans ?? []), row.plan] }), ...words(one) } : one,
            ),
          }
        // the hook guesses the steps from the words given to the agent; the host's row, a moment later under a name of
        // its own, says them. One agent of this plan waits for its name: it is that one, and the host's steps hold
        const guesses =
          isSession || row.note === 'auto' || LEAD_ENGINE_ID.test(row.agent)
            ? []
            : state.workers.filter(one => one.plan === row.plan && one.status !== 'ended' && !one.isSession && LEAD_ENGINE_ID.test(one.agent) && one.aliases === undefined && row.at - one.startedAt <= LEAD_START_MS)
        const guess = guesses.length === 1 && numbers.length > 0 && leadStepNumbers(guesses[0]?.steps ?? '').join(',') !== numbers.join(',') ? guesses[0] : undefined
        if (guess) {
          const { tries: _, ...rest } = guess

          return {
            ...state,
            workers: state.workers
              .filter(one => one === guess || !isRetried(one))
              .map(one => (one === guess ? { ...rest, steps: row.steps, ...(tries > 1 ? { tries } : {}), aliases: [row.agent], ...words(one) } : one)),
          }
        }
        // one scope written twice while its worker is open — by core's hook under the agent's id and by the host
        // under the name it gave the agent — is one worker: the first row's box stays, the second id is another
        // name for it, and rows under either id are that worker's. A temp plan's agents are each their own work
        const same = LEAD_TEMP.test(row.plan) ? undefined : state.workers.find(
          one => one.agent !== row.agent && one.status !== 'ended' && Boolean(one.isSession) === isSession && one.plan === row.plan && leadStepNumbers(one.steps).join(',') === numbers.join(','),
        )
        if (same)
          return {
            ...state,
            workers: state.workers.map(one => (one === same ? { ...one, aliases: [...(one.aliases ?? []), row.agent], ...words(one) } : one)),
          }

        return {
          ...state,
          workers: [
            ...state.workers.filter(one => one.agent !== row.agent && !isRetried(one)),
            { agent: row.agent, plan: row.plan, steps: row.steps, startedAt: row.at, status: 'running', forwards: [], ...(tries > 1 ? { tries } : {}), ...(made.length > 0 ? { made } : {}), ...(isSession ? { isSession: true } : {}), ...(note !== '' ? { note } : {}), ...(told !== '' ? { told } : {}) },
          ],
        }
      }
      const worker = state.workers.find(one => one.agent === row.agent || (one.aliases ?? []).includes(row.agent))
      const sentOn: LeadForward[] = row.kind === 'resume' && row.what !== 'routed' ? [{ kind: 'more', at: row.at, note: row.note, doneAt: null }] : []
      if (!worker) {
        const closed = row.kind === 'resume' ? state.finished.filter(one => one.agent === row.agent || (one.aliases ?? []).includes(row.agent)).pop() : undefined
        if (!closed) return state
        const { endedAt, ...scope } = closed

        return { workers: [...state.workers, { ...scope, status: 'running', forwards: sentOn, firstEndAt: scope.firstEndAt ?? endedAt }], finished: state.finished.filter(one => one !== closed) }
      }
      const put = (next: LeadWorker): LeadState => ({ ...state, workers: state.workers.map(one => (one === worker ? next : one)) })
      if (row.kind === 'resume') {
        // what it said at its last end is no word about this round
        const { endNote: _note, said: _said, endedAt: _endedAt, isTaken: _isTaken, mismatch, ...rest } = worker
        // 'resumed': the agent had ended and this word woke it. The words before it are over, whether or not their end
        // was written down (the hook that writes it can be cut off). A check that could not compare is made again at
        // the next end; one that did not match still says so
        const isWoken = row.what === 'resumed'

        return put({
          ...rest,
          ...(mismatch === 'unmatched' ? { mismatch } : {}),
          ...(isWoken ? { firstEndAt: worker.firstEndAt ?? row.at } : {}),
          status: 'running',
          forwards: [...(isWoken ? overBy(worker.forwards, row.at) : worker.forwards), ...sentOn],
        })
      }
      // an end is the end of every word sent on to the agent before it
      const passedBy = overBy(worker.forwards, row.at)
      if (row.kind === 'forward' && LEAD_KINDS.includes(row.what)) return put({ ...worker, forwards: [...worker.forwards, { kind: row.what as LeadKind, at: row.at, note: row.note, doneAt: null }] })
      if (row.kind === 'finish') {
        const open = worker.forwards.findIndex(one => one.doneAt === null && one.kind === row.what)

        return open < 0 ? state : put({ ...worker, forwards: worker.forwards.map((one, i) => (i === open ? { ...one, doneAt: row.at } : one)) })
      }
      if (row.kind === 'made') return row.plan === '' || (worker.made ?? []).includes(row.plan) ? state : put({ ...worker, made: [...(worker.made ?? []), row.plan] })
      // a check that could not compare says nothing about a mismatch found before it: that one stays until it is mended
      if (row.kind === 'unmatched') return put({ ...worker, mismatch: row.what === 'unknown' && worker.mismatch !== 'unmatched' ? 'unknown' : 'unmatched' })
      // the plan and the code agree again (core compares the files of the mismatch too before it writes this row)
      if (row.kind === 'matched') {
        const { mismatch: _mismatch, ...rest } = worker

        return put(rest)
      }
      if (row.kind === 'report') return put({ ...worker, status: 'reported' })
      if (row.kind === 'stop') return put({ ...worker, status: 'stopped' })
      if (row.kind === 'end' && worker.status === 'reported') return put({ ...worker, endedAt: row.at, forwards: passedBy })
      if (row.kind === 'permit' || row.kind === 'refuse') return put({ ...worker, status: 'running' })
      // work outside a plan has no scope for the host to close: the agent's end is its finish
      if (row.kind === 'end' && !worker.isSession && leadStepNumbers(worker.steps).length === 0 && worker.plan === '' && (worker.plans ?? []).length === 0)
        return {
          workers: state.workers.filter(one => one !== worker),
          finished: [...state.finished, { agent: worker.agent, plan: worker.plan, steps: worker.steps, startedAt: worker.startedAt, endedAt: row.at, ...leadLooseFacts(worker), ...(worker.made ? { made: worker.made } : {}) }],
        }
      if (row.kind === 'block' && leadStepNumbers(worker.steps).length === 0) return put({ ...worker, isBlocked: true })
      if (row.kind === 'end') {
        // a second end row, with nothing passed since the first, is the host's: the agent's own last words stay — unless
        // core's hook wrote it ('auto' in its what column): the agent woke by itself and ended once more
        const endedAt = worker.status === 'ended' ? worker.endedAt : undefined
        if (row.what !== 'auto' && endedAt !== undefined && worker.endNote !== undefined && !worker.forwards.some(one => one.kind !== 'more' && one.at >= endedAt))
          return put({ ...worker, isTaken: !(LEAD_TEMP.test(worker.plan) ? LEAD_TASK_SHORT : LEAD_SHORT_END).test(row.note) })

        const { said: _said, ...rest } = worker
        const said = row.evidence.match(/^said:(wait|ask|left)$/)?.[1] as LeadSaid | undefined

        return put({ ...rest, status: 'ended', endedAt: row.at, firstEndAt: worker.firstEndAt ?? row.at, isTaken: undefined, forwards: passedBy, ...(said ? { said } : {}), ...(row.note !== '' && row.note !== 'auto' ? { endNote: row.note } : {}) })
      }
      if (row.kind === 'close')
        return {
          workers: state.workers.filter(one => one !== worker),
          finished: [...state.finished, { agent: worker.agent, plan: worker.plan, steps: worker.steps, startedAt: worker.startedAt, endedAt: row.at, ...leadLooseFacts(worker), ...(worker.made ? { made: worker.made } : {}), ...(worker.isSession ? { isSession: true } : {}) }],
        }

      return state
    },
    { workers: [], finished: [] },
  )

// What the app says about the agents and the sessions at this moment. agents: the engine's own list (id, the name the
// host gave it, where its loop stands; what: the few words it was started with; isChild: another agent or a plugin
// started it, not this session); sessions: the sessions running on this computer (id, name, 'busy' or 'idle').
// overAt: when this pane first saw it over (leadSeenKept).
export type LeadSeen = { agents: { id: string; name?: string; status: string; what?: string; isChild?: boolean; overAt?: number }[]; sessions: { id: string; name?: string; status?: string }[] }
// A row written before its agent exists: how long it may say 'starting'.
export const LEAD_START_MS = 60_000
// The id the engine gives an agent, as core's hook writes it.
const LEAD_ENGINE_ID = /^a[0-9a-f]{16}$/

// What the app says now, with what it said last about the agents it no longer lists: the engine drops an agent some
// time after it is over, and whether it finished or was stopped is asked for long after that. was: the last answer kept.
const LEAD_SEEN_OVER: readonly string[] = ['completed', 'failed', 'killed']
const LEAD_SEEN_KEEP = 200
export const leadSeenKept = (was: LeadSeen | null, now: LeadSeen | null, at: number): LeadSeen | null => {
  if (now === null) return null
  const isOver = (one: { status: string }) => LEAD_SEEN_OVER.includes(one.status)
  const old = (was?.agents ?? []).filter(isOver)
  const agents = now.agents.map(one => (isOver(one) ? { ...one, overAt: old.find(each => each.id === one.id && each.status === one.status)?.overAt ?? at } : one))
  const gone = old.filter(one => !agents.some(each => each.id === one.id)).slice(-LEAD_SEEN_KEEP)

  return { ...now, agents: [...gone, ...agents] }
}

// The sessions in the host's session files (a JSON line each), with whether each is busy now.
export const leadSessions = (files: string): LeadSeen['sessions'] =>
  files.split('\n').flatMap(line => {
    try {
      const entry = JSON.parse(line) as { sessionId?: unknown; name?: unknown; status?: unknown }

      return typeof entry.sessionId === 'string' && entry.sessionId
        ? [{ id: entry.sessionId, ...(typeof entry.name === 'string' && entry.name ? { name: entry.name } : {}), ...(typeof entry.status === 'string' ? { status: entry.status } : {}) }]
        : []
    } catch {
      return []
    }
  })

// What a working session sent over the mirror; anything else (an older version sends nothing) is null.
export const parseLeadSeen = (value: unknown): LeadSeen | null => {
  const listOf = (list: unknown) =>
    (Array.isArray(list) ? list : []).flatMap((one: { id?: unknown; name?: unknown; status?: unknown; what?: unknown; isChild?: unknown; overAt?: unknown } | null) =>
      typeof one?.id === 'string'
        ? [{ id: one.id, ...(typeof one.name === 'string' ? { name: one.name } : {}), status: typeof one.status === 'string' ? one.status : '', ...(typeof one.what === 'string' ? { what: one.what } : {}), ...(one.isChild === true ? { isChild: true } : {}), ...(typeof one.overAt === 'number' ? { overAt: one.overAt } : {}) }]
        : [],
    )
  const seen = value as { agents?: unknown; sessions?: unknown } | null | undefined

  return seen && typeof seen === 'object' && Array.isArray(seen.agents) ? { agents: listOf(seen.agents), sessions: listOf(seen.sessions) } : null
}

// The state with every box's status put right by what is really at work: the ledger says who was given what, the app
// says who works now. A box says 'running' only while its agent's turn (or its session's) is going on — an end nobody
// wrote down (stopped by hand, the app closed) puts it at rest, and an agent that was sent more work after its end is
// at work again. A box the ledger names only in the host's own words may be an agent the list calls otherwise: the
// newest such boxes keep the ledger's word, one for each agent at work that no box claims. A box that has the
// engine's own id is never guessed at: the list has that id, or its agent is not there.
// seen null: the app could not be asked (or an older working session sent nothing) — the ledger's word stands.
export const leadTrue = (state: LeadState, facts: { seen: LeadSeen | null; now: number; own: readonly string[]; signals: readonly StepSignal[] }): LeadState => {
  const { seen, now } = facts
  if (seen === null) return state
  const names = (worker: LeadWorker) => [worker.agent, ...(worker.aliases ?? [])]
  const isIts = (worker: LeadWorker, one: { id: string; name?: string }) => names(worker).includes(one.id) || (one.name !== undefined && names(worker).includes(one.name))
  const strays = seen.agents.filter(one => isLive(one) && !one.isChild && !state.workers.some(worker => isIts(worker, one))).length
  const unnamed = state.workers
    .filter(worker => !worker.isSession && worker.status === 'running' && !names(worker).some(name => LEAD_ENGINE_ID.test(name)) && !seen.agents.some(one => isIts(worker, one)))
    .sort((a, b) => b.startedAt - a.startedAt)
  const guessed = unnamed.slice(0, strays)
  const agentOf = (worker: LeadWorker): LeadWorker => {
    const mine = seen.agents.filter(one => isIts(worker, one))
    const hasOpen = worker.forwards.some(one => one.doneAt === null)
    if (mine.some(one => one.status === 'running' || one.status === 'pending')) {
      if (worker.status !== 'ended' && !(worker.status === 'reported' && hasOpen)) return worker

      // sent more work after its end: at work again since that was passed
      return { ...worker, status: 'running', startedAt: Math.max(worker.startedAt, ...worker.forwards.map(one => one.at)) }
    }
    if (mine.some(one => one.status === 'waiting')) return worker.status === 'running' || worker.status === 'ended' ? { ...worker, status: 'waiting' } : worker
    if (worker.status !== 'running' || guessed.includes(worker)) return worker
    // given its work, or sent a word on, a moment ago: the list may not have it yet
    const givenAt = Math.max(worker.startedAt, ...worker.forwards.filter(one => one.kind === 'more').map(one => one.at))
    const over = mine.find(one => one.status === 'completed')
    const isOldEnd = over?.overAt !== undefined && over.overAt < givenAt
    if ((mine.length === 0 || isOldEnd) && now - givenAt < LEAD_START_MS) return { ...worker, status: 'starting' }
    // the app says it finished, and no row does: only the record is missing, and its words are over. An agent that
    // failed or was stopped, and one the app says nothing about, keep their words open: nothing says those are done.
    // Of the last one nothing is known at all, so it is not said to have stopped short
    if (!over || isOldEnd) return { ...worker, status: 'ended', ...(mine.some(one => one.status === 'failed' || one.status === 'killed') ? {} : { isEndUnknown: true }) }
    const endedAt = Math.max(over.overAt ?? 0, givenAt)

    return { ...worker, status: 'ended', isUnrecorded: true, endedAt, firstEndAt: worker.firstEndAt ?? endedAt, forwards: overBy(worker.forwards, endedAt) }
  }
  // a session is named in the ledger by a name the host made up: the session that reports its steps is the one
  const sessionOf = (worker: LeadWorker): LeadWorker => {
    if (worker.status !== 'running') return worker
    const numbers = leadStepNumbers(worker.steps)
    const by = facts.signals
      .filter(one => one.plan === worker.plan && numbers.includes(one.step) && one.at >= worker.startedAt && one.by !== undefined && !facts.own.includes(one.by))
      .reduce<StepSignal | null>((latest, one) => (latest === null || one.at >= latest.at ? one : latest), null)?.by
    const mine = seen.sessions.find(one => one.id === by || isIts(worker, one))
    if (mine) return mine.status === 'busy' ? worker : { ...worker, status: 'resting' }

    // it reported before and no such session runs now: it was closed
    return { ...worker, status: by === undefined ? 'unknown' : 'resting' }
  }

  return { ...state, workers: state.workers.map(worker => (worker.isSession ? sessionOf(worker) : agentOf(worker))) }
}

// Whether the app says an agent is not over: at work, about to start, or waiting for a command it left behind.
const isLive = (one: { status: string }) => one.status === 'running' || one.status === 'pending' || one.status === 'waiting'

// The last words of a temp plan's work that say it stopped short: they are it, open with it and a stop ("멈춤. …"), or
// end with it. A word inside a sentence tells nothing — "fixed what was stuck", "went on from where it stopped" and
// "0 failed" are finished work.
const LEAD_TASK_SHORT =
  /^[^\p{L}\p{N}]*(멈춤|중단|막힘|끝내지 못함|stopped|blocked|unfinished|not finished)\s*([.:,·—–(-]|$)|(멈춤|멈췄음|멈췄습니다|멈췄다|중단함|중단됨|중단했습니다|못 ?끝냄|끝내지 못함|끝내지 못했습니다|실패함|실패했습니다|막힘|전용 세션 필요)[\s.!…]*(\([^)]*\))?[\s.!…]*$/iu

// The state with the works of each temp plan put together: one temp plan is one box, however many agents are in it,
// and one finished line when all of them are over. A work is over when its agent ended with a result, or the host took
// it; it stopped short when the app says the agent failed or was stopped, when its last words say so, or when it ended
// with no word at all; one whose last words wait or ask (LeadSaid) is not over either. A box with a work that stopped short stays, at rest. Asked after leadTrue, so the works are at
// work only when their agents are.
// A work whose record alone is missing (isUnrecorded) is over too, but its line stays for LEAD_READ_MS so it is seen
// (now: the clock; without it the line goes at once).
export const leadTemp = (state: LeadState, facts: { seen: LeadSeen | null; now?: number }): LeadState => {
  const isTemp = (one: { plan: string }) => LEAD_TEMP.test(one.plan)
  if (!state.workers.some(isTemp) && !state.finished.some(isTemp)) return state
  const appSays = (worker: LeadWorker, ...words: string[]) => facts.seen !== null && facts.seen.agents.some(one => one.id === worker.agent && words.includes(one.status))
  const isShort = (worker: LeadWorker) =>
    worker.isTaken !== undefined ? !worker.isTaken : appSays(worker, 'failed', 'killed') || (saidOf(worker) === undefined ? worker.endNote === undefined && !appSays(worker, 'completed') : saidOf(worker) === 'left')
  const stateOf = (worker: LeadWorker): LeadTask['state'] => {
    if (worker.status === 'running' || worker.status === 'starting' || worker.status === 'waiting' || worker.status === 'stopped') return worker.status
    if (worker.isEndUnknown) return 'lost'
    const said = saidOf(worker)
    if (said === 'ask') return 'asking'
    if (said === 'wait' && !appSays(worker, 'failed', 'killed')) return 'waits'

    return worker.status === 'reported' || !isShort(worker) ? 'done' : 'short'
  }
  const madeOf = (one: { made?: string[] }) => (one.made ? { made: one.made } : {})
  const taskOf = (worker: LeadWorker): LeadTask => ({
    agent: worker.agent,
    name: leadWords(worker) || worker.agent,
    state: stateOf(worker),
    startedAt: worker.startedAt,
    endedAt: worker.endedAt ?? Math.max(worker.startedAt, ...worker.forwards.map(one => one.at)),
    ...(worker.endNote !== undefined ? { endNote: worker.endNote } : {}),
    ...madeOf(worker),
    ...(worker.forwards.length > 0 ? { passed: worker.forwards.length } : {}),
    ...(isJustUnrecorded(worker) ? { isUnrecorded: true } : {}),
    ...(isPastFirst(worker) ? { isPastFirst: true, goAt: leadGoAt(worker) } : {}),
    ...(leadLastWord(worker) ? { word: leadLastWord(worker)?.note ?? '' } : {}),
  })
  const isJustUnrecorded = (worker: LeadWorker) => worker.isUnrecorded === true && facts.now !== undefined && facts.now - (worker.endedAt ?? facts.now) < LEAD_READ_MS
  const closedOf = (one: LeadDone): LeadTask => ({ agent: one.agent, name: one.note || one.agent, state: 'done', startedAt: one.startedAt, endedAt: one.endedAt, ...madeOf(one) })
  const loose = state.workers.filter(isTemp)
  const closed = state.finished.filter(isTemp)
  const plans = [...new Set([...loose, ...closed].sort((a, b) => a.startedAt - b.startedAt).map(one => one.plan))]
  const boxes = plans.map(plan => {
    const mine = loose.filter(one => one.plan === plan)
    const tasks = [...mine.map(taskOf), ...closed.filter(one => one.plan === plan).map(closedOf)].sort((a, b) => a.startedAt - b.startedAt)
    const made = [...new Set([...mine, ...closed.filter(one => one.plan === plan)].flatMap(one => one.made ?? []))]
    const status = (['running', 'waiting', 'starting', 'stopped'] as const).find(word => tasks.some(one => one.state === word)) ?? 'ended'

    return {
      isOver: tasks.every(one => one.state === 'done' && !one.isUnrecorded),
      status,
      // each word with whose it is, and whether that agent is at work: the box is, when any of its agents is
      forwards: mine.flatMap(one => leadNamed(one).forwards.map(each => ({ ...each, by: one.agent, ...(one.status === 'running' ? {} : { isAtRest: true }) }))).sort((a, b) => a.at - b.at),
      facts: { agent: plan, plan, steps: '', startedAt: Math.min(...tasks.map(one => one.startedAt)), endedAt: Math.max(...tasks.map(one => one.endedAt)), tasks, ...(made.length > 0 ? { made } : {}) },
    }
  })

  return {
    ...state,
    workers: [...state.workers.filter(one => !isTemp(one)), ...boxes.filter(one => !one.isOver).map(one => ({ ...one.facts, status: one.status, forwards: one.forwards }))],
    finished: [...state.finished.filter(one => !isTemp(one)), ...boxes.filter(one => one.isOver).map(one => one.facts)].sort((a, b) => a.endedAt - b.endedAt),
  }
}

// The state with the agents the app says are at work and no row names: the picture never says that no agent is at
// work while one is. Left out: an agent another agent or a plugin started (its starter is the one to show), one whose
// scope was closed a moment ago, and as many as there are boxes named only in the host's own words, which the list
// cannot tell from these. A list with no words for its agents (an older working session's) says nothing here.
export const leadUnknown = (state: LeadState, facts: { seen: LeadSeen | null; now: number }): LeadState => {
  const agents = facts.seen?.agents ?? []
  const idsOf = (one: { agent: string; aliases?: string[]; tasks?: LeadTask[] }) => [one.agent, ...(one.aliases ?? []), ...(one.tasks ?? []).map(task => task.agent)]
  const named = [...state.workers.flatMap(idsOf), ...state.finished.filter(one => facts.now - one.endedAt < LEAD_START_MS).flatMap(idsOf)]
  const isNamed = (one: { id: string; name?: string }) => named.includes(one.id) || (one.name !== undefined && named.includes(one.name))
  const strays = agents.filter(one => isLive(one) && one.what !== undefined && !one.isChild && !isNamed(one))
  const guessed = state.workers.filter(one => !one.isSession && !one.tasks && one.status === 'running' && !agents.some(agent => idsOf(one).includes(agent.id) || (agent.name !== undefined && idsOf(one).includes(agent.name)))).length
  const left = strays.slice(guessed)

  return left.length === 0 ? state : { ...state, unknown: left.map(one => ({ agent: one.id, name: guessed > 0 ? '' : (one.what ?? '') })) }
}

// How many are at work: the agents (a temp plan's works and the ones no row names too) and the dedicated sessions.
export const leadAtWork = (state: LeadState): { agents: number; sessions: number } => ({
  agents: state.workers.reduce((sum, one) => sum + (one.tasks ? one.tasks.filter(task => task.state === 'running').length : one.status === 'running' && !one.isSession ? 1 : 0), (state.unknown ?? []).length),
  sessions: state.workers.filter(one => one.status === 'running' && one.isSession).length,
})

// The temp plan whose works go on now (the newest one), for the band at the top: when its newest work was given, and
// how many of its agents are at work. null: none.
export const leadTempNow = (state: LeadState): { plan: string; at: number; count: number } | null => {
  const box = state.workers.filter(one => one.tasks?.some(task => task.state === 'running')).pop()

  return box ? { plan: box.plan, at: Math.max(...(box.tasks ?? []).map(task => (task.state === 'running' ? (task.goAt ?? task.startedAt) : task.startedAt))), count: (box.tasks ?? []).filter(task => task.state === 'running').length } : null
}

// The step numbers a bundle names: '1-3' → 1 2 3, '4,5,7' → 4 5 7.
export const leadStepNumbers = (steps: string): number[] =>
  steps
    .split(',')
    .map(part => part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/))
    .flatMap(found => {
      if (!found) return []
      const from = Number(found[1])
      const to = Math.max(from, Math.min(Number(found[2] ?? found[1]), from + 99))

      return Array.from({ length: to - from + 1 }, (_, i) => from + i)
    })

// The newest word sent on to a worker since it first ended: what it does, or did last. undefined: none was.
const leadLastWord = (worker: LeadWorker): LeadForward | undefined => {
  const { firstEndAt } = worker

  return firstEndAt === undefined ? undefined : worker.forwards.filter(one => one.at >= firstEndAt).pop()
}
// Whether a worker is past what it was launched for: it ended once, and a word sent on since is in its hands — or was,
// when it is not at work now.
const isPastFirst = (worker: LeadWorker): boolean =>
  worker.firstEndAt !== undefined && (worker.status === 'running' ? worker.forwards.some(one => one.doneAt === null) : leadLastWord(worker) !== undefined)
// When the work a worker has in hand was given: its launch, or — past that — the first word of this go still open.
const leadGoAt = (worker: LeadWorker): number =>
  worker.status === 'running' && isPastFirst(worker) ? Math.max(worker.startedAt, Math.min(...worker.forwards.filter(one => one.doneAt === null).map(one => one.at))) : worker.startedAt
// The worker with the word it goes by marked (isName), when it is not at work and past what it was launched for.
const leadNamed = (worker: LeadWorker): LeadWorker => {
  const name = worker.status !== 'running' && isPastFirst(worker) ? leadLastWord(worker) : undefined

  return name ? { ...worker, forwards: worker.forwards.map(one => (one === name ? { ...one, isName: true } : one)) } : worker
}

// The words passed to a worker, for its lines: of the words sent on in one go of an agent, the newest is what it does;
// the ones before it are one line that tells how many. They are open too — nothing says which are done until the
// agent ends — but they are one piece of work, not many.
export const leadGoWords = (worker: LeadWorker): LeadWorker => {
  const isOpen = (one: LeadForward) => one.kind === 'more' && one.doneAt === null && !one.isAtRest
  if (worker.status !== 'running') return worker
  const newest = (one: LeadForward) => worker.forwards.filter(each => isOpen(each) && each.by === one.by).pop()
  const isEarlier = (one: LeadForward) => isOpen(one) && newest(one) !== one
  const forwards = worker.forwards.flatMap((one, i): LeadForward[] => {
    if (!isEarlier(one)) return [one]
    const mine = worker.forwards.filter(each => isEarlier(each) && each.by === one.by)

    return mine[0] === one ? [mine.length === 1 ? { ...one, isEarlier: true } : { ...one, note: `앞서 넘긴 말 ${mine.length}개`, isEarlier: true }] : []
  })

  return { ...worker, forwards }
}

// One line of a worker's flow. held: the step it had in hand when the host passed a change or a delete — set down
// until that is over.
export type LeadFlowState = 'done' | 'review' | 'doing' | 'held' | 'waiting' | 'blocked'
// tag: what kind of passed work the line is (null: a step of the plan, with its number). isName · by: of a word its
// agent goes by (LeadForward).
export type LeadFlowRow = { tag: LeadKind | null; step: number | null; name: string; state: LeadFlowState; isEarlier?: boolean; isName?: boolean; by?: string }

// A step's name as the picture says it: the sentence of its plan line, the code marks (`) around names taken off —
// the picture is read as plain words. ('`notes/a.txt` 에 한 줄을 쓴다 — …' → 'notes/a.txt 에 한 줄을 쓴다')
export const leadStepName = (stage: Stage | undefined) => ((stage?.name ?? '').split(' — ')[0] ?? '').replace(/`/g, '').trim()
// How core names the step it adds to a plan when a finished one is done once more (plan-link --redo).
const LEAD_REDO = '다시 하기: '

// A worker's flow: the steps of its bundle, each with its name and state, and what the host passed to it as lines
// of their own between them. A change or a delete stands before the step the worker had in hand when it came (that
// step is set down until it is over); something more stands after that step and waits for it. The step in hand at
// a time is the first one not over by then — a step over with no signal counts as over before anything came.
// Only a worker at work has something in hand: the step (or the passed work) another one left waits, and one that
// stopped for the person's yes has set its step down.
// stages: the plan's steps as the pane has them (name and state), signals: the step signals (for when a step ended).
export const leadFlow = (worker: LeadWorker, stages: readonly Stage[], signals: readonly StepSignal[]): LeadFlowRow[] => {
  const numbers = leadStepNumbers(worker.steps).filter(step => stages[step - 1] !== undefined)
  const isOverNow = (step: number) => stages[step - 1]?.state === 'done' || stages[step - 1]?.state === 'review'
  const overAt = (step: number) => signals.find(one => one.plan === worker.plan && one.step === step && (one.state === 'done' || one.state === 'review'))?.at ?? 0
  // steps all over that this worker, now at work, was given again are in its hands: each was over before the launch,
  // or the plan has a step that does it once more and is still open
  const isGivenAgain = (step: number) => (overAt(step) > 0 && overAt(step) < worker.startedAt) || stages.some(one => leadStepName(one) === `${LEAD_REDO}${leadStepName(stages[step - 1])}` && one.state !== 'done' && one.state !== 'review')
  const isAgain = worker.status === 'running' && numbers.length > 0 && numbers.every(step => isOverNow(step) && isGivenAgain(step))
  const stateOf = (step: number) => (isAgain ? 'doing' : stages[step - 1]?.state)
  const isOver = (step: number) => !isAgain && isOverNow(step)
  const standAt = (at: number) => numbers.find(step => !isOver(step) || overAt(step) > at) ?? null
  const isAtWork = worker.status === 'running'
  const isHeld = worker.forwards.some(one => one.doneAt === null && one.kind !== 'add')
  const passed = worker.forwards.map(one => ({ one, stand: standAt(one.at) }))
  const passedRow = ({ one, stand }: { one: LeadForward; stand: number | null }): LeadFlowRow => ({
    tag: one.kind,
    step: null,
    name: one.note,
    ...(one.isEarlier ? { isEarlier: true } : {}),
    ...(one.isName ? { isName: true, ...(one.by === undefined ? {} : { by: one.by }) } : {}),
    state: one.doneAt !== null ? 'done' : isAtWork && !one.isAtRest && !one.isEarlier && (one.kind !== 'add' || stand === null || isOver(stand)) ? 'doing' : 'waiting',
  })
  const stepRow = (step: number): LeadFlowRow => {
    const state = stateOf(step)

    return {
      tag: null,
      step,
      name: leadStepName(stages[step - 1]),
      state: state === 'done' ? 'done' : state === 'review' ? 'review' : state === 'blocked' ? 'blocked' : state === 'doing' ? (worker.status === 'stopped' ? 'held' : !isAtWork ? 'waiting' : isHeld ? 'held' : 'doing') : 'waiting',
    }
  }

  return [
    ...numbers.flatMap(step => [
      ...passed.filter(one => one.stand === step && one.one.kind !== 'add').map(passedRow),
      stepRow(step),
      ...passed.filter(one => one.stand === step && one.one.kind === 'add').map(passedRow),
    ]),
    ...passed.filter(one => one.stand === null).map(passedRow),
  ]
}

// What the launch said the worker is to do: the host's words, else what the agent tool was told.
const leadWords = (worker: { note?: string; told?: string }): string => worker.note ?? worker.told ?? ''

// The ledger rows a viewer session is sent: the lines of these sessions, as written — another session's rows, and a
// line that is no row, stay on this computer. The viewer reads them like a ledger of its own (leadRows).
export const leadWire = (text: string, sessions: readonly string[]): string =>
  text
    .split('\n')
    .filter(line => {
      const cells = line.split('\t')

      return cells.length >= 9 && /^\d+$/.test(cells[1] ?? '') && sessions.includes(cells[2] ?? '')
    })
    .join('\n')

// What a scope with no step numbers keeps when it is over: its words and its other plans.
// aliases: the other names its rows come under — a word sent on under one of them opens it again.
const leadLooseFacts = (worker: LeadWorker): { note?: string; plans?: string[]; aliases?: string[] } => ({
  ...(leadStepNumbers(worker.steps).length > 0 ? {} : { ...(leadWords(worker) !== '' ? { note: leadWords(worker) } : {}), ...(worker.plans ? { plans: worker.plans } : {}) }),
  ...(worker.aliases ? { aliases: worker.aliases } : {}),
})

// The lines of a worker that was given work with no step numbers: it has no step to show, so its box says what it is
// doing another way. Across several plans, one line a plan; on one plan the pane has, the launch's words (what the
// worker is to do). A worker the box already names by those words (no plan, or a plan the pane does not have) has no
// line of its own. What the host passed to it follows, as in a flow. The line's state is the worker's own — but once it
// ended and was woken by a new word, what it was launched for is over: the new word is what it does, and once it is at
// rest again the state stands on that word.
// titleOf: a plan's title (the folder name itself when the pane does not have the plan).
export const leadLoose = (worker: LeadWorker, titleOf: (plan: string) => string): LeadFlowRow[] => {
  const isPast = isPastFirst(worker)
  const state: LeadFlowState = worker.isUnrecorded ? 'done' : worker.status === 'running' ? 'doing' : worker.status === 'reported' ? 'done' : worker.status === 'stopped' ? 'held' : 'waiting'
  const plans = [worker.plan, ...(worker.plans ?? [])].filter(plan => plan !== '')
  const names = plans.length > 1 ? plans.map(plan => leadShort(titleOf(plan))) : leadWords(worker) !== '' && plans.length === 1 && titleOf(worker.plan) !== worker.plan ? [leadWords(worker)] : []

  return [
    ...names.map((name): LeadFlowRow => ({ tag: null, step: null, name, state: isPast ? 'done' : state })),
    ...leadFlow({ ...leadNamed(worker), steps: '' }, [], []).map(row => (row.isName ? { ...row, state } : row)),
  ]
}

// A scope that is over without the host having closed it is a finished scope, not a box that says it must be given
// again. Its passed work is all over, and one of these holds:
// - its steps are all done, and its agent ended. A dedicated session needs no end: it is another session, and no hook of
//   this one writes its end row. A step that waits for a person's look is not done: the box stays and says so — for a
//   day, as a finished scope does (the plan's own line keeps saying it after that).
// - it has no step numbers to look at, and the host took the result after its agent's own end (isTaken), with no tool
//   call refused to the agent on the way — or the host said nothing about that result for LEAD_READ_MS (now: the
//   clock; without it only the host's word counts).
// It ended when its agent did; with no end row, when the last of its steps ended — at its start, when nothing says
// when. Asked after leadTrue, so an agent that is at work again is never settled.
// An agent with no step numbers that stopped short is over too when a dedicated session took its plan after that and
// is over: nothing is left to give again. While that session is open the box stays.
// When every plan it was given is over — archived, or said to be done — nothing of its scope is left either, whatever
// its steps say (an archived plan has none the pane could look at): its agent ended, so it is over.
// stagesOf: a plan's steps as the pane has them, signals: the step signals (for when a step ended), isOver: whether a
// plan is over (nothing is said without it).
export const leadSettle = (state: LeadState, facts: { stagesOf: (plan: string) => readonly Stage[]; signals: readonly StepSignal[]; now?: number; isOver?: (plan: string) => boolean }): LeadState => {
  const isLeft = (worker: LeadWorker) => isLeadUnread(worker) && !isAsking(worker) && facts.now !== undefined && facts.now - (worker.endedAt ?? facts.now) >= LEAD_READ_MS
  const isPlanGone = (worker: LeadWorker) => {
    const plans = [worker.plan, ...(worker.plans ?? [])].filter(plan => plan !== '')

    return plans.length > 0 && facts.isOver !== undefined && plans.every(facts.isOver)
  }
  const endOf = (worker: LeadWorker): number | null => {
    const hasLeft = worker.isSession ? worker.status === 'resting' || worker.status === 'unknown' || worker.status === 'ended' : worker.status === 'ended' || (worker.status === 'reported' && worker.endedAt !== undefined)
    if (hasLeft && isPlanGone(worker)) return worker.endedAt ?? worker.startedAt
    const isAtRest = worker.isSession ? worker.status !== 'stopped' && worker.status !== 'reported' : worker.status === 'ended'
    if (!isAtRest || worker.forwards.some(one => one.doneAt === null)) return null
    const stages = facts.stagesOf(worker.plan)
    const numbers = leadStepNumbers(worker.steps)
    const isOver = (step: number) => stages[step - 1]?.state === 'done' || stages[step - 1]?.state === 'review'
    if (numbers.length === 0) return (worker.isTaken && !worker.isBlocked) || isLeft(worker) ? (worker.endedAt ?? null) : null
    if (!numbers.every(isOver)) return null
    const overAt = (step: number) => facts.signals.find(one => one.plan === worker.plan && one.step === step && (one.state === 'done' || one.state === 'review'))?.at ?? 0
    const at = worker.endedAt ?? Math.max(worker.startedAt, ...numbers.map(overAt), ...worker.forwards.map(one => one.doneAt ?? 0))
    const isLooked = numbers.every(step => stages[step - 1]?.state === 'done')

    return isLooked || (facts.now !== undefined && facts.now - at >= LEAD_DONE_KEEP_MS) ? at : null
  }
  const ends = state.workers.map(worker => ({ worker, endedAt: endOf(worker) }))
  const doneOf = (worker: LeadWorker, endedAt: number): LeadDone => ({ agent: worker.agent, plan: worker.plan, steps: worker.steps, startedAt: worker.startedAt, endedAt, ...leadLooseFacts(worker), ...(worker.made ? { made: worker.made } : {}), ...(worker.isSession ? { isSession: true } : {}) })
  const over = ends.flatMap(({ worker, endedAt }) => (endedAt === null ? [] : [doneOf(worker, endedAt)]))
  const left = ends.filter(one => one.endedAt === null).map(one => one.worker)
  // when the dedicated session that took this agent's plan after its end was over; null: none did, or one is open
  const takenAt = (worker: LeadWorker): number | null => {
    if (worker.isSession || worker.tasks || worker.status !== 'ended' || worker.plan === '' || leadStepNumbers(worker.steps).length > 0) return null
    if (left.some(one => one.isSession && one.plan === worker.plan)) return null

    return [...state.finished, ...over].filter(one => one.isSession && one.plan === worker.plan && one.startedAt >= (worker.endedAt ?? worker.startedAt)).pop()?.endedAt ?? null
  }
  const taken = left.map(worker => ({ worker, at: takenAt(worker) }))
  const done = [...over, ...taken.flatMap(({ worker, at }) => (at === null ? [] : [doneOf(worker, at)]))]

  return done.length === 0 ? state : { ...state, workers: taken.filter(one => one.at === null).map(one => one.worker), finished: [...state.finished, ...done].sort((a, b) => a.endedAt - b.endedAt) }
}

// How long a finished scope stays in the picture.
export const LEAD_DONE_KEEP_MS = 24 * 60 * 60 * 1000

// Whether a plan is over: archived, said to be done, or every step of it done. A step that waits for a person's look
// is not over yet. plan: with the step signals merged in (mergeMarks); undefined — the pane does not have it: not known.
export const leadPlanOver = (plan: Plan | undefined): boolean =>
  plan !== undefined && (isFinished(plan) || (plan.steps.length > 0 && plan.steps.every(step => step.mark === 'done')))

// The state with the finished scopes still worth showing: one leaves when every plan it was given is over, or a day
// after it ended (a scope with no plan leaves by time alone). A temp plan whose works are all done is over by that —
// but when one of its works wrote a plan that is still open, its line stays, for a day at most: it tells of that work
// (maker) and of the open plans it wrote. Of several such works, the newest.
// Open boxes are never touched — but a temp plan whose works are all over, some of them short, leaves a day after the
// last one too, and so does work with no step numbers that ended with words of its own: nobody closes them. The ledger keeps every row. isOver: whether a plan is over or stands in the
// project's archive — of a plan the pane does not know nothing is said, so only the time counts.
export const leadKept = (state: LeadState, facts: { now: number; isOver: (plan: string) => boolean }): LeadState => {
  const openOf = (task: LeadTask) => (task.made ?? []).filter(plan => !facts.isOver(plan))
  const tempShown = (one: LeadDone, tasks: readonly LeadTask[]): LeadDone[] => {
    const maker = tasks.filter(task => openOf(task).length > 0 && facts.now - task.endedAt < LEAD_DONE_KEEP_MS).reduce<LeadTask | null>((newest, task) => (newest === null || task.endedAt >= newest.endedAt ? task : newest), null)

    return maker ? [{ ...one, maker, made: openOf(maker) }] : []
  }
  const isShown = (one: LeadDone) => {
    const plans = [one.plan, ...(one.plans ?? [])].filter(plan => plan !== '')

    return facts.now - one.endedAt < LEAD_DONE_KEEP_MS && !(plans.length > 0 && plans.every(facts.isOver))
  }
  const finished = state.finished.flatMap(one => (one.tasks ? tempShown(one, one.tasks) : isShown(one) ? [one] : []))
  const isLoose = (one: LeadWorker) => one.tasks !== undefined || (!one.isSession && one.endNote !== undefined && leadStepNumbers(one.steps).length === 0)
  const workers = state.workers.filter(one => !(isLoose(one) && one.status === 'ended' && facts.now - (one.endedAt ?? one.startedAt) >= LEAD_DONE_KEEP_MS))

  return finished.length === state.finished.length && finished.every((one, i) => one === state.finished[i]) && workers.length === state.workers.length ? state : { ...state, workers, finished }
}

// The finished scopes by the plans they were given, the plan with the newest one first. last: its newest scope, count:
// how many it has. Work with no plan has nothing to stand under: each is its own.
export const leadDoneByPlan = (finished: readonly LeadDone[]): { last: LeadDone; count: number }[] => {
  const keyOf = (one: LeadDone) => [one.plan, ...(one.plans ?? [])].filter(plan => plan !== '').join(' ')

  return [...finished].reverse().reduce<{ last: LeadDone; count: number }[]>((list, one) => {
    const at = keyOf(one) === '' ? -1 : list.findIndex(each => keyOf(each.last) === keyOf(one))

    return at < 0 ? [...list, { last: one, count: 1 }] : list.map((each, i) => (i === at ? { ...each, count: each.count + 1 } : each))
  }, [])
}

// The plans the ledger's rows name that stand in the archive, as the rows write them (a name without the date and
// the author too), each once. archived: the archive's folder names.
export const leadArchived = (text: string, archived: readonly string[]): string[] =>
  [...new Set(text.split('\n').map(line => line.split('\t')[4] ?? ''))].filter(name => name !== '' && name !== '-' && archived.includes(leadPlanSlug(archived, name)))

// The picture's words, ready to draw. link: the way from the host to a worker — open: a worker at work has passed
// work open (purple, a dot moves along it); past: passed work that is over, or waits with a worker at rest (purple,
// still); none: nothing was passed (grey, dashed).
export type LeadLink = { tone: 'open' | 'past' | 'none'; text: string }
// isTask: a work of a temp plan — its words start at the box's edge (it has no number), and once over it is grey with
// only its state word in colour, so the works going on stand out. sub: why this one line stands so, right under it.
// foot: the same of the whole box, under its lines.
export type LeadCard = { name: string; time: string; scope: string; isBusy: boolean; link: LeadLink; rows: (LeadFlowRow & { label: string; tagText: string; isTask?: boolean; warn?: 'bad' | 'ask'; sub?: string })[]; foot: string; fold?: LeadFold }
// What a box says of its finished lines folded into one: head — the green line ('▸ 끝난 일 21개'), sub — under it, the
// one that ended newest.
// box: which box it is, the same from one drawing to the next.
export type LeadFold = { box: string; head: string; sub: string; count: number }
// The boxes whose finished lines are shown. A version before this kept one answer for all of them: true — every box,
// false — none; it is read as that until a press writes the boxes by name.
export type LeadOpened = boolean | readonly string[]
export const leadIsOpen = (opened: LeadOpened, box: string): boolean => (typeof opened === 'boolean' ? opened : opened.includes(box))
// A press on one box's line: that box opens or folds, every other one stays as it is. boxes: the ones in the picture.
export const leadBoxPressed = (opened: LeadOpened, box: string, boxes: readonly string[]): string[] => boxes.filter(one => leadIsOpen(opened, one) !== (one === box))
// The line under the picture is for every box: all — each is open, and a press folds them all; some · none — a press
// opens the ones still folded.
export const leadOpenCount = (opened: LeadOpened, boxes: readonly string[]): 'all' | 'some' | 'none' => {
  const open = boxes.filter(one => leadIsOpen(opened, one)).length

  return open === 0 ? 'none' : open === boxes.length ? 'all' : 'some'
}
export const leadAllPressed = (opened: LeadOpened, boxes: readonly string[]): string[] => (leadOpenCount(opened, boxes) === 'all' ? [] : [...boxes])
export const leadAllLine = (opened: LeadOpened, boxes: readonly string[], count: number): { sign: string; text: string } => {
  const now = leadOpenCount(opened, boxes)

  return now === 'all' ? { sign: '▾ ', text: `끝난 일 ${count}개 접기` } : { sign: '▸ ', text: now === 'some' ? `끝난 일 ${count}개 모두 펼치기` : `끝난 일 ${count}개 펼치기` }
}
export type LeadTwoLines ={ head: string; text: string }
// behind: the line over the whole picture — the commands the host left running (leadBehind); '' when there is none.
export type LeadView = { behind: string; said: LeadTwoLines | null; hostTitle: string; host: string; cards: LeadCard[]; doneTitle: string; done: LeadTwoLines[]; legend: readonly string[] }

export const LEAD_TAG: Record<LeadKind, string> = { add: '추가', change: '변경', delete: '삭제', more: '이어서' }
export const LEAD_STATE: Record<LeadFlowState, string> = { done: '끝', review: '끝 · 확인 기다림', doing: '하는 중', held: '잠시 내려놓음', waiting: '대기', blocked: '막힘' }
// How a work of a temp plan stands, in words.
const LEAD_TASK_WORD: Record<LeadTask['state'], string> = { running: '하는 중', starting: '시작을 기다림', waiting: '뒤에서 돌린 일을 기다림', stopped: '멈춤 · 허가를 기다림', short: '끝내지 못함', lost: '끝 기록 없음', asking: '답을 기다림', waits: '아직 기다리는 중', done: '끝' }
// Every step of a scope is over, and one of them waits for a person's look.
const LEAD_LOOK = '확인 기다림'
// The app says the agent finished, and its end was not written down.
const LEAD_UNRECORDED = '끝 · 기록 못 남김'
// For this long after that the hook may still be at its check (its limit is 10 s): the record is on its way.
const LEAD_RECORD_MS = 15_000
const LEAD_RECORDING = '끝 · 기록 남기는 중'
// A word of the same go as a newer one (leadGoWords): open with it, over with it.
const LEAD_EARLIER = '같은 차례'
export const LEAD_LEGEND: readonly string[] = ['지금 하는 중 (깜빡임)', '호스트가 넘긴 말', '끝남', '대기 · 잠시 내려놓음']
// the two more colours of a plan-record check, in the legend only while a box shows one: red — the plan and the code do not
// match; light red — the check could not compare
export const LEAD_LEGEND_WARN: readonly string[] = ['안 맞음 (코드와 다름)', '확인 못 함']

// A plan's short name: its title up to the ' — ', or — for a plan the pane does not have — its folder name without
// the date and the author.
// The plan folder a ledger row means: the name as written when a plan has it, else the one plan whose folder name
// ends with it (a row written before the plan's folder existed holds the name without the date and the author),
// else the name as written.
export const leadPlanSlug = (slugs: readonly string[], name: string): string => {
  if (name === '' || slugs.includes(name)) return name
  const ends = slugs.filter(slug => slug.endsWith(`-${name}`))

  return ends.length === 1 ? (ends[0] ?? name) : name
}

const leadShort = (title: string) => (title.split(' — ')[0] ?? title).trim().replace(/^\d{8}-[^-]+-/, '')
// How long ago, to the minute: a picture that can move is a new document whenever its text changes, so nothing in
// it counts seconds.
const leadMinutes = (ms: number) => Math.max(0, Math.floor(ms / 60000))
const leadSpan = (minutes: number) => (minutes < 60 ? `${minutes}분` : `${Math.floor(minutes / 60)}시간 ${minutes % 60}분`)

// The commands the host left running behind the conversation, as one line: how many, and the one that has run longest.
// '' when none runs.
export const leadBehind = (board: JobBoard): string => {
  const count = board.jobs.length + board.extra
  const name = board.jobs[0]?.title ?? ''

  return count === 0 ? '' : [`뒤에서 도는 명령 ${count}개`, '하는 중', name === '' ? '' : `${name}${count > 1 ? ` 외 ${count - 1}개` : ''}`].filter(part => part !== '').join(' · ')
}

// The picture's words from the workers' state. now: the clock; titleOf: a plan's title; stagesOf: a plan's steps as
// the pane has them; signals: the step signals; behind: the line of the commands left running (leadBehind); say: the
// pane's language (the Korean text as it is by default).
export const leadView = (
  state: LeadState,
  facts: { now: number; titleOf: (plan: string) => string; stagesOf: (plan: string) => readonly Stage[]; signals: readonly StepSignal[]; behind?: string; say?: (text: string) => string; doneLine?: 'folded' | 'open' | readonly string[] },
): LeadView => {
  // a box is its worker on its plan; a second one of the same two is told apart by its place among them
  const boxes = state.workers.map((worker, i) => {
    const isSame = (one: LeadWorker) => one.agent === worker.agent && one.plan === worker.plan
    const before = state.workers.slice(0, i).filter(isSame).length

    return `${worker.agent} ${worker.plan}${before > 0 ? ` ${before + 1}` : ''}`
  })
  const boxOf = (worker: LeadWorker) => boxes[state.workers.indexOf(worker)] ?? ''
  const isBoxOpen = (box: string) => facts.doneLine !== undefined && leadIsOpen(facts.doneLine === 'open' || (facts.doneLine !== 'folded' && facts.doneLine), box)
  // every text is put together in Korean and said once, whole: the language table reads a whole text and its parts
  const say = facts.say ?? ((text: string) => text)
  const ago = (at: number) => (leadMinutes(facts.now - at) < 1 ? '방금' : `${leadSpan(leadMinutes(facts.now - at))} 전`)
  const stepsText = (steps: string) => `${steps.replace(/-/g, '–')}단계`
  const hasSteps = (steps: string) => leadStepNumbers(steps).length > 0
  const plansOf = (worker: { plan: string; plans?: string[] }) => [worker.plan, ...(worker.plans ?? [])].filter(plan => plan !== '')
  // the kind stands first: a long plan name is cut at its end, and the kind is what tells two boxes apart. A plan the
  // pane does not have is named by what the launch said the worker is to do.
  const kindOf = (worker: { isSession?: boolean }) => (worker.isSession ? '전용 세션' : '에이전트')
  // … and so is work across several plans: no one plan names it.
  const planOf = (worker: { plan: string; note?: string; told?: string; plans?: string[] }) =>
    leadTempDay(worker.plan) !== null
      ? `임시 계획 · ${leadTempDay(worker.plan)}`
      : (facts.titleOf(worker.plan) === worker.plan || (worker.plans ?? []).length > 0) && leadWords(worker) !== '' ? leadWords(worker) : leadShort(facts.titleOf(worker.plan))
  const nameOf = (worker: { plan: string; isSession?: boolean; note?: string; told?: string; plans?: string[] }) => `${kindOf(worker)} · ${planOf(worker)}`
  const last = state.workers
    .flatMap(worker => worker.forwards.map(one => ({ worker, one })))
    .reduce<{ worker: LeadWorker; one: LeadForward } | null>((latest, next) => (latest === null || next.one.at >= latest.one.at ? next : latest), null)
  // an auto plan (slug '<day>-auto-<agent>') was written by the check, not by a person: it says so
  const madeRows = (worker: LeadWorker) => [
    ...(worker.made ?? []).map(plan => ({ tag: null, step: null, name: say(/^\d+-auto-/.test(plan) ? `자동 계획 만듦 · ${leadShort(facts.titleOf(plan))}` : `새 계획 만듦 · ${leadShort(facts.titleOf(plan))}`), state: 'done' as const, label: '', tagText: '' })),
    ...(worker.mismatch ? [{ tag: null, step: null, name: say(worker.mismatch === 'unknown' ? '확인 못 함 · 코드와 견주지 못함' : '안 맞음 · 계획 기록과 코드가 다름'), state: 'waiting' as const, label: '', tagText: '', warn: worker.mismatch === 'unknown' ? ('ask' as const) : ('bad' as const) }] : []),
  ]
  // doneLine: the lines that are over stand as one green line at the foot of the box — 'folded': they leave the box,
  // and the newest that ended is named under the line; 'open': they stay, and the line only tells how many (a press on
  // it folds them again); a list: the boxes that are open, the others are folded. The lines that still want a look (at
  // work, waiting, stopped, a check that did not match) stay either way. last: the one that ended newest (else the last
  // of them). Nothing over: no line. No doneLine: the box is drawn as it was.
  const doneLined = <Row extends { state: string; name: string }>(box: string, rows: Row[], last?: string): { rows: Row[]; fold?: LeadFold } => {
    const over = rows.filter(row => row.state === 'done')
    if (facts.doneLine === undefined || over.length === 0) return { rows }
    const isOpen = isBoxOpen(box)

    return {
      rows: isOpen ? rows : rows.filter(row => row.state !== 'done'),
      fold: { box, count: over.length, head: say(`${isOpen ? '▾' : '▸'} 끝난 일 ${over.length}개`), sub: isOpen ? '' : say(`방금 끝남: ${last ?? over[over.length - 1]?.name ?? ''}`) },
    }
  }
  const linkOf = (worker: LeadWorker): LeadLink => {
    const open = worker.forwards.filter(one => one.doneAt === null)
    const newest = open[open.length - 1]
    if (newest) return worker.status === 'running' ? { tone: 'open', text: say(`${LEAD_TAG[newest.kind]} 전달 · ${ago(newest.at)}`) } : { tone: 'past', text: say(`${LEAD_TAG[newest.kind]} 전달 · 대기`) }
    if (worker.forwards.length > 0) return { tone: 'past', text: say(`전달 ${worker.forwards.length}개 · 모두 끝`) }

    return { tone: 'none', text: worker.status === 'running' || worker.status === 'reported' ? say('전달 0개 · 안 멈춤') : say('전달 0개') }
  }
  const unrecorded = (endedAt: number) => (facts.now - endedAt < LEAD_RECORD_MS ? LEAD_RECORDING : LEAD_UNRECORDED)
  const hasStepLeft = (worker: LeadWorker) => {
    const stages = facts.stagesOf(worker.plan)

    return leadStepNumbers(worker.steps).some(step => stages[step - 1] !== undefined && stages[step - 1]?.state !== 'done' && stages[step - 1]?.state !== 'review')
  }
  const isAllOver = (worker: LeadWorker) => {
    const states = leadStepNumbers(worker.steps).map(step => facts.stagesOf(worker.plan)[step - 1]?.state)

    return states.includes('review') && states.every(one => one === 'done' || one === 'review')
  }
  // the lines that are over folded: the words of one go are folded too; opened, every word stands
  const roundOf = (worker: LeadWorker) => (facts.doneLine !== undefined && !isBoxOpen(boxOf(worker)) ? leadGoWords(worker) : worker)
  const flowRow = (row: LeadFlowRow) => ({ ...row, name: row.isEarlier ? say(row.name) : row.name, label: say(row.isEarlier ? LEAD_EARLIER : LEAD_STATE[row.state]), tagText: row.tag ? say(LEAD_TAG[row.tag]) : '' })
  // a temp plan's box: one line a work, the ones going on first, then the ones that stopped short, then the ones over
  const tempCard = (worker: LeadWorker, tasks: readonly LeadTask[]): LeadCard => {
    // what an agent woken by a new word was launched for is over: that word, under it, is what it does
    const isOver = (one: LeadTask) => (one.state === 'done' && !one.isUnrecorded) || one.isPastFirst === true
    const rankOf = (one: LeadTask) => (isOver(one) ? 2 : one.state === 'short' || one.state === 'lost' || one.state === 'asking' || one.state === 'waits' || one.isUnrecorded ? 1 : 0)
    const going = tasks.filter(one => one.state === 'running').length
    const short = tasks.filter(one => one.state === 'short')
    const lost = tasks.filter(one => one.state === 'lost')
    const asking = tasks.filter(one => one.state === 'asking')
    const waits = tasks.filter(one => one.state === 'waits')
    const open = [...short, ...asking, ...waits]
    const lone = open.length === 1 ? open[0] : undefined
    // a work's state in words, and — under the one that stopped short, asks or waits — what its agent said last
    const stands = (one: LeadTask) => ({
      state: one.isUnrecorded ? ('review' as const) : one.state === 'done' ? ('done' as const) : one.state === 'running' ? ('doing' as const) : ('waiting' as const),
      label: say(one.isUnrecorded ? unrecorded(one.endedAt) : LEAD_TASK_WORD[one.state]),
      ...(one === lone ? { sub: one.endNote ? say(`에이전트의 마지막 말: ${one.endNote}`) : say('끝 보고 없이 끝남') } : {}),
    })
    const rowOf = (one: LeadTask) => ({
      tag: null,
      step: null,
      name: one.name,
      ...(one.isPastFirst ? { state: 'done' as const, label: say(LEAD_TASK_WORD.done) } : stands(one)),
      tagText: '',
      isTask: true,
    })
    // the word an agent at rest goes by carries that agent's state
    const wordRow = (row: LeadFlowRow) => {
      const mine = row.isName ? tasks.find(one => one.agent === row.by) : undefined

      return mine ? { ...flowRow(row), ...stands(mine) } : flowRow(row)
    }

    const newest = tasks.filter(one => one.state === 'done' && !one.isUnrecorded).reduce<LeadTask | null>((best, one) => (best === null || one.endedAt >= best.endedAt ? one : best), null)
    const listed = doneLined(
      boxOf(worker),
      [...[...tasks].sort((a, b) => rankOf(a) - rankOf(b) || a.startedAt - b.startedAt).map(rowOf), ...leadFlow({ ...roundOf(worker), steps: '' }, [], []).map(wordRow)],
      newest?.word ?? newest?.name,
    )

    return {
      name: say(planOf(worker)),
      time: going > 0 ? say(`${going}명 하는 중`) : worker.status === 'ended' ? (short.length > 0 ? say(`${short.length}개 끝내지 못함`) : lost.length > 0 ? say(`${lost.length}개 끝 기록 없음`) : asking.length > 0 ? say(LEAD_TASK_WORD.asking) : waits.length > 0 ? say(LEAD_TASK_WORD.waits) : say(unrecorded(Math.max(...tasks.map(one => one.endedAt))))) : say(LEAD_TASK_WORD[worker.status === 'waiting' || worker.status === 'starting' ? worker.status : 'stopped']),
      scope: say(`계획 없이 맡긴 일 ${tasks.length}개`),
      isBusy: going > 0,
      link: linkOf(worker),
      rows: [...listed.rows, ...madeRows(worker)],
      foot: '',
      ...(listed.fold ? { fold: listed.fold } : {}),
    }
  }
  const planCards = state.workers.map((worker): LeadCard => {
    if (worker.tasks) return tempCard(worker, worker.tasks)
    const minutes = leadMinutes(facts.now - leadGoAt(worker))
    // its agent said its result a moment ago: not "not finished" until the host has had time to read it
    // (one that said nothing and left a step open is not finished, whatever the app says of its agent)
    const isUnread = isLeadUnread(worker) && facts.now - (worker.endedAt ?? 0) < LEAD_READ_MS && !(worker.isUnrecorded && hasStepLeft(worker))
    // its last words ask, or wait for something; or its steps are over and one of them waits for a person's look
    const isLook = ['ended', 'resting', 'unknown'].includes(worker.status) && isAllOver(worker)
    const open = isAsking(worker) ? LEAD_TASK_WORD.asking : isLook ? LEAD_LOOK : saidOf(worker) === 'wait' ? LEAD_TASK_WORD.waits : ''
    const isLost = isUnread && worker.isUnrecorded === true
    const listed = doneLined(boxOf(worker), (hasSteps(worker.steps) ? leadFlow(roundOf(worker), facts.stagesOf(worker.plan), facts.signals) : leadLoose(roundOf(worker), facts.titleOf)).map(flowRow))
    // why the box is as it is. Of an end nobody wrote down nothing more is said
    const foot =
      worker.status === 'ended'
        ? [
            (worker.tries ?? 1) > 1 ? say(`${worker.tries ?? 1}번째 시도`) : '',
            isUnread || open !== '' || worker.isEndUnknown ? '' : say('다시 맡겨야 함'),
            worker.endNote ? say(`${worker.isSession ? '세션' : '에이전트'}의 마지막 말: ${worker.endNote}`) : isLost || worker.isEndUnknown ? '' : say('끝 보고 없이 끝남'),
          ]
            .filter(one => one !== '')
            .join(' · ')
        : worker.forwards.length === 0 && (worker.status === 'running' || worker.status === 'reported')
          ? say('받은 전달 0개 · 멈춘 적 없음')
          : ''
    // a plan it wrote stands under its work: the words about the work stay with the work, not under that plan
    const made = madeRows(worker)
    const isUnderWork = worker.status === 'ended' && foot !== '' && made.length > 0 && listed.rows.length > 0

    return {
      name: say(nameOf(worker)),
      time:
        open !== '' || isLost
          ? say(open !== '' ? open : unrecorded(worker.endedAt ?? 0))
          : worker.status === 'reported' || isUnread
          ? say('끝 보고함 · 호스트가 확인 중')
          : worker.status === 'stopped'
            ? say('멈춤 · 허가를 기다림')
            : worker.status === 'ended'
              ? say(worker.isEndUnknown ? LEAD_TASK_WORD.lost : '끝내지 못함')
              : worker.status === 'starting'
                ? say('시작을 기다림')
                : worker.status === 'waiting'
                  ? say('뒤에서 돌린 일을 기다림')
                  : worker.status === 'resting'
                    ? say('쉬는 중')
                    : worker.status === 'unknown'
                      ? say('상태를 알 수 없음')
                      : minutes < 1
                        ? say('방금 시작')
                        : say(`${leadSpan(minutes)}째`),
      // work with no step numbers says so: 'steps' with no number tells nothing
      scope: hasSteps(worker.steps)
        ? say(`맡은 범위: ${stepsText(worker.steps)}`)
        : plansOf(worker).length > 1
          ? say(`맡은 범위: 계획 ${plansOf(worker).length}개 · 단계 번호 없이 맡긴 일`)
          : plansOf(worker).length === 1
            ? say('맡은 범위: 단계 번호 없이 맡긴 일')
            : say('맡은 범위: 계획 밖의 일'),
      isBusy: worker.status === 'running',
      link: linkOf(worker),
      rows: [
        ...listed.rows.map((row, i) => (isUnderWork && i === listed.rows.length - 1 ? { ...row, sub: foot } : row)),
        // a plan it wrote: the writing is over, the plan is not — so the line carries no state word
        ...made,
      ],
      foot: isUnderWork ? '' : foot,
      ...(listed.fold ? { fold: listed.fold } : {}),
    }
  })
  // agents at work that no row names: a box of their own, with what each was told when the app says it
  const unknown = state.unknown ?? []
  const cards: LeadCard[] =
    unknown.length === 0
      ? planCards
      : [
          ...planCards,
          {
            name: say(`기록에 없는 에이전트 ${unknown.length}명`),
            time: say('하는 중'),
            scope: say('앱의 에이전트 목록에서 봄'),
            isBusy: true,
            link: { tone: 'none', text: say('전달 0개 · 안 멈춤') },
            rows: unknown.filter(one => one.name !== '').map(one => ({ tag: null, step: null, name: one.name, state: 'doing' as const, label: say(LEAD_STATE.doing), tagText: '', isTask: true })),
            foot: '',
          },
        ]
  const { agents: atWork, sessions: sessionsAtWork } = leadAtWork(state)
  // work outside a plan is not "given steps": the host's line says how many work
  const isLoose = unknown.length > 0 || state.workers.some(one => one.tasks?.some(task => task.state === 'running'))
  const given = isLoose
    ? say(sessionsAtWork > 0 ? `에이전트 ${atWork}명 · 전용 세션 ${sessionsAtWork}개가 일하는 중` : `에이전트 ${atWork}명이 일하는 중`)
    : atWork > 0 && sessionsAtWork > 0
      ? say(`에이전트 ${atWork}명 · 전용 세션 ${sessionsAtWork}개에 단계를 맡김`)
      : sessionsAtWork > 0
        ? say(`전용 세션 ${sessionsAtWork}개에 단계를 맡김`)
        : atWork > 0
          ? say(`에이전트 ${atWork}명에게 단계를 맡김`)
          : ''
  const newPlans = (made: readonly string[]) => (made.length > 0 ? say(`새 계획: ${made.map(plan => leadShort(facts.titleOf(plan))).join(', ')}`) : '')
  const done = leadDoneByPlan(state.finished)
    .map(({ last: one, count }): LeadTwoLines => {
      // a temp plan's line tells of the work that wrote the new plan: from its launch to its last end, and how many
      // words were sent on to it
      if (one.maker) {
        const { name, startedAt, endedAt, passed } = one.maker

        return { head: say([`✓ ${name}`, '끝남', leadSpan(leadMinutes(endedAt - startedAt)), passed ? `전달 ${passed}개` : ''].filter(part => part !== '').join(' · ')), text: newPlans(one.made ?? []) }
      }
      const names = leadStepNumbers(one.steps)
        .map(step => leadStepName(facts.stagesOf(one.plan)[step - 1]))
        .filter(name => name !== '')

      return {
        // several scopes of one plan are one box: how many, and under it what the newest one was. One alone says its
        // steps and its time — a scope with no known end (a session settled with no signal) says no time
        head: count > 1 ? say(`✓ ${planOf(one)} · 맡긴 일 ${count}개 끝`) : say(`✓ ${planOf(one)}${hasSteps(one.steps) ? ` ${stepsText(one.steps)}` : ''}${one.endedAt > one.startedAt ? ` · ${formatDuration(one.endedAt - one.startedAt)} 걸림` : ''}`),
        // the plans it wrote stand first: the line is cut at its end. Then a scope with no step numbers: its plans when
        // it ran across several, else its words — unless the head says them
        text: [
          newPlans(one.made ?? []),
          names.length > 1
            ? say(`${names[0] ?? ''} 외 ${names.length - 1}단계`)
            : names.length === 1 || hasSteps(one.steps)
              ? (names[0] ?? '')
              : plansOf(one).length > 1
                ? plansOf(one).map(plan => leadShort(facts.titleOf(plan))).join(' · ')
                : one.note && planOf(one) !== one.note
                  ? one.note
                  : '',
        ]
          .filter(part => part !== '')
          .join(' · '),
      }
    })

  // a word sent on is the host's own to the agent, not the person's as it was said
  const saidHead = (one: LeadForward) => (one.kind === 'more' ? say(`이어 시킨 말 · ${ago(one.at)}`) : leadMinutes(facts.now - one.at) < 1 ? say('사람이 방금 보낸 말') : say(`사람이 보낸 말 · ${ago(one.at)}`))

  return {
    behind: facts.behind ? say(facts.behind) : '',
    said: last ? { head: saidHead(last.one), text: last.one.note } : null,
    hostTitle: say('호스트 세션'),
    host: last ? say(`${LEAD_TAG[last.one.kind]} → ${kindOf(last.worker)}${last.worker.isSession ? '에만' : '에게만'} 넘김 · ${planOf(last.worker)}`) : given !== '' ? given : cards.length > 0 ? say('지금 도는 에이전트 없음') : '',
    cards,
    doneTitle: say('아직 안 끝난 계획의 끝난 일'),
    done,
    legend: (cards.some(card => card.rows.some(row => row.warn)) ? [...LEAD_LEGEND, ...LEAD_LEGEND_WARN] : LEAD_LEGEND).map(say),
  }
}

// The picture's colours: passed work, the step in hand, what is over, what waits.
export const LEAD_COLOR = { passed: '#7F77DD', doing: '#EF9F27', done: '#639922', waiting: '#888780', bad: '#E24B4A' } as const
const LEAD_CH = 7.8
const LEAD_SMALL_CH = 6.6
const LEAD_ROW_PX = 24
const LEAD_ROW_GAP = 3
// the green line of a box: as high as the button on it, one line of the pane, so no part of it is dead to a press
const LEAD_FOLD_PX = TEXT_LINE_PX
const LEAD_LINE_PX = 17
const LEAD_FOOT_PX = 15
const LEAD_BOX_PX = 46
// From this width on — with two workers or more — the boxes stand side by side, two a line. It is also the widest a
// picture one box wide is drawn: wider, its lines run too far from their states to read across.
export const LEAD_WIDE_PX = 560
// The widest the picture is drawn (two boxes side by side).
export const LEAD_WIDTH_MAX = 760
export const LEAD_WIDTH_MIN = 260
// Side by side: the room between the two boxes (the ways to the lines below run down it), from the host down to the
// first line of boxes, and between two lines of boxes.
const LEAD_GAP_PX = 28
const LEAD_ZONE_PX = 54
const LEAD_BAND_PX = 40
// The line of the commands left running, over the whole picture, and the room under it.
const LEAD_BEHIND_PX = 26
const LEAD_BEHIND_GAP = 10

// A text cut to a width in pixels (ch: one narrow letter's width), with … where it was cut.
const leadFit = (text: string, px: number, ch = LEAD_CH): string => {
  const cells = Math.max(2, Math.floor(px / ch))

  return columnsOf(text) <= cells ? text : `${cutToCells(text, cells - 1)[0] ?? ''}…`
}

// A row's sentence as the lines it is drawn on: one when it fits the width, else two — the second cut with '…' when
// there is still more. A row never takes more than two lines, so a box of long sentences stays short.
export const leadLines = (name: string, px: number, ch = LEAD_CH): string[] => {
  const cells = Math.max(2, Math.floor(px / ch))
  const lines = wrapToCells(name, cells)
  if (lines.length <= 2) return lines.length === 0 ? [''] : lines

  return [lines[0] ?? '', leadFit(lines.slice(1).join(' '), px, ch)]
}

// The line of the commands left running, as the lines it is drawn on in a picture of a width (after its dot).
const leadBehindLines = (behind: string, width: number): string[] => leadLines(behind, width - 37)

// How high a row is for its lines: a second line adds one line's height.
const leadRowHigh = (lines: readonly string[]): number => LEAD_ROW_PX + (lines.length > 1 ? LEAD_LINE_PX : 0)

// Whether a lead picture has nothing to draw: no box, nothing over, no command left running.
const isLeadEmpty = (view: LeadView): boolean => view.cards.length === 0 && view.done.length === 0 && view.behind === ''

// Whether a lead picture has something that moves (a command left running, a worker at work, a line in hand, open passed work): only then
// does it need the frame that lets a picture move.
export const leadMoves = (view: LeadView): boolean => view.behind !== '' || view.cards.some(card => card.isBusy || card.link.tone === 'open' || card.rows.some(row => row.state === 'doing'))

// Where a line's words start in its box: after its tag, after its number, or at the edge (a temp plan's work).
const leadNameX = (row: { tag: LeadKind | null; isTask?: boolean } | undefined): number => (row?.tag ? 58 : row?.isTask ? 16 : 36)

// A worker's box at a width: every row's sentence as its lines and where the row stands, the lines under the steps
// (one, or two when it says why an agent ended — its last words can be long), and how high the box is. A sentence too
// long for its line takes a second one, so what the work is stays readable.
// top: where the box starts down the picture. The words of the green line are a button, and a button stands only at a
// whole line of the pane (20 px): the line moves down, by less than one line, until its words do.
const leadCardLines = (card: LeadCard, cardW: number, top: number): { rows: { at: number; lines: string[]; sub: string[] }[]; rowsHigh: number; foot: string[]; foldAt: number; high: number } => {
  // a row with the words under it, when it has any
  const highOf = (one: { lines: string[]; sub: string[] }) => leadRowHigh(one.lines) + LEAD_ROW_GAP + (one.sub.length > 0 ? one.sub.length * LEAD_FOOT_PX + 5 : 0)
  const rows = card.rows.reduce<{ at: number; lines: string[]; sub: string[] }[]>((list, row) => {
    const last = list[list.length - 1]
    const room = cardW - leadNameX(row) - 16 - Math.ceil(columnsOf(row.label) * LEAD_SMALL_CH) - 10

    return [...list, { at: last ? last.at + highOf(last) : 0, lines: leadLines(row.name, room), sub: row.sub ? leadLines(row.sub, cardW - 32, LEAD_SMALL_CH) : [] }]
  }, [])
  const rowsHigh = rows.reduce((sum, one) => sum + highOf(one), 0)
  const foot = card.foot ? leadLines(card.foot, cardW - 24, LEAD_SMALL_CH) : []

  // the folded line stands at the foot of the box, under the foot lines: a green line and, under it, the newest one over
  const footHigh = foot.length > 0 ? 20 + (foot.length - 1) * LEAD_FOOT_PX : 0
  const foldHigh = card.fold ? LEAD_FOLD_PX + (card.fold.sub !== '' ? LEAD_FOOT_PX : 0) + 2 : 0

  const wordsAt = top + 52 + rowsHigh + footHigh
  const foldAt = rowsHigh + footHigh + (card.fold ? Math.ceil(wordsAt / TEXT_LINE_PX) * TEXT_LINE_PX - wordsAt : 0)

  return { rows, rowsHigh, foot, foldAt, high: 52 + foldAt + foldHigh + 8 }
}

// The lane of a worker's way down the left edge, in a picture one box wide.
const leadLane = (i: number): number => 7 + 6 * Math.min(i, 4)

// How wide a box in the middle is: as wide as its two lines need, never wider than the room.
const leadBoxWide = (lines: LeadTwoLines, room: number, headCh: number): number =>
  Math.min(room, Math.max(180, Math.ceil(Math.max(columnsOf(lines.head) * headCh, columnsOf(lines.text) * LEAD_CH)) + 28))

type LeadPoint = readonly [number, number]
const leadRound = (value: number): number => Math.round(value * 10) / 10

// Points along a curve of four points (its start left out), for a dot that moves along it.
const leadCurve = (a: LeadPoint, b: LeadPoint, c: LeadPoint, d: LeadPoint, steps = 6): LeadPoint[] =>
  Array.from({ length: steps }, (_, n) => {
    const t = (n + 1) / steps
    const u = 1 - t
    const at = (k: 0 | 1) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]

    return [leadRound(at(0)), leadRound(at(1))] as const
  })

// A way's points as the stops of a dot that moves along it at an even speed.
const leadStops = (points: readonly LeadPoint[]): string => {
  const sums = points.reduce<number[]>((list, point, n) => {
    const before = points[n - 1]

    return [...list, (list[n - 1] ?? 0) + (before ? Math.hypot(point[0] - before[0], point[1] - before[1]) : 0)]
  }, [])
  const total = Math.max(1, sums[sums.length - 1] ?? 0)

  return points.map((point, n) => `${leadRound(((sums[n] ?? 0) / total) * 100)}%{transform:translate(${point[0]}px,${point[1]}px)}`).join('')
}

// Where a thing of the lead picture stands.
export type LeadBox = { x: number; y: number; w: number; h: number }
// The way from the host to a worker's box: its line (d), the points a dot moves along, and its arrow head (tip).
export type LeadWay = { d: string; points: LeadPoint[]; tip: string }
// A worker's box, its way, and where the words of its way stand (end: they end at x; else they start there).
export type LeadSpot = LeadBox & { way: LeadWay; label: { x: number; y: number; end: boolean; room: number } }
// Where everything of the lead picture stands. columns: 2 — boxes side by side, two a line; 1 — one a line.
// done: the room of what is over (its title and its boxes). legend: its top and how many colours stand on a line.
// behind: the line of the commands left running, over everything else (null: none runs).
export type LeadPlace = { width: number; height: number; columns: 1 | 2; behind: LeadBox | null; said: LeadBox | null; host: LeadBox | null; cards: LeadSpot[]; done: LeadBox | null; legend: { y: number; perLine: 2 | 4 } | null }

// Where everything of the lead picture stands, for a width — the shape of the approved mock. What the person said
// and the host stand in the middle, at the top. Wide enough and with two workers or more, the boxes stand side by
// side, two a line, and more workers make more lines: a curved way runs from the host down to the top of each box of
// the first line, and to a later line down the room between the boxes; what is over stands under the box that ends
// first; the four colours stand on one line when they fit. Narrower (or with one worker), the boxes stand one a line:
// each way curves from the host to its lane at the left edge and turns in at the worker's name.
export const leadPlace = (view: LeadView, width: number): LeadPlace => {
  const count = view.cards.length
  if (isLeadEmpty(view)) return { width: 0, height: 0, columns: 1, behind: null, said: null, host: null, cards: [], done: null, legend: null }
  const room = Math.max(LEAD_WIDTH_MIN, Math.min(LEAD_WIDTH_MAX, Math.floor(width)))
  const columns = count >= 2 && room >= LEAD_WIDE_PX ? 2 : 1
  const W = columns === 2 ? room : Math.min(room, LEAD_WIDE_PX)
  const mid = Math.round(W / 2)
  const middle = (w: number, y: number): LeadBox => ({ x: mid - Math.round(w / 2), y, w, h: LEAD_BOX_PX })
  const behind: LeadBox | null = view.behind === '' ? null : { x: 0, y: 0, w: W, h: LEAD_BEHIND_PX + (leadBehindLines(view.behind, W).length > 1 ? LEAD_LINE_PX : 0) }
  const start = behind === null ? 0 : behind.h + (count > 0 || view.done.length > 0 ? LEAD_BEHIND_GAP : 0)
  const said = count > 0 && view.said ? middle(leadBoxWide(view.said, W, LEAD_SMALL_CH), start) : null
  const host = count > 0 ? middle(leadBoxWide({ head: view.hostTitle, text: view.host }, W, LEAD_CH), start + (said ? LEAD_BOX_PX + 16 : 0)) : null
  const y0 = host ? host.y + host.h : start
  const bottomOf = (box: LeadBox | undefined): number => (box ? box.y + box.h : 0)

  const cardX = count === 0 ? 0 : leadLane(count - 1) + 14
  const colW = Math.floor((W - LEAD_GAP_PX) / 2)
  const lines = Math.ceil(count / 2)
  const oneALine = (list: LeadSpot[], card: LeadCard, i: number): LeadSpot[] => {
    const last = list[list.length - 1]
    // under the host the ways bend to their lanes (30 px); the words of the first way start below that bend
    const top = (last ? bottomOf(last) : y0 + 24) + 36
    const w = W - cardX
    const lane = leadLane(i)
    const headY = top + 17
    const from = host ? Math.min(host.x + 18 + 10 * Math.min(i, 4), mid) : lane
    const way: LeadWay = {
      d: `M${from} ${y0}C${from} ${y0 + 24} ${lane} ${y0 + 6} ${lane} ${y0 + 30}V${headY - 8}Q${lane} ${headY} ${lane + 6} ${headY}H${cardX - 7}`,
      points: [[from, y0], ...leadCurve([from, y0], [from, y0 + 24], [lane, y0 + 6], [lane, y0 + 30]), [lane, headY - 8], [lane + 6, headY], [cardX - 8, headY]],
      tip: `M${cardX - 8} ${headY - 4}l7 4l-7 4z`,
    }

    return [...list, { x: cardX, y: top, w, h: leadCardLines(card, w, top).high, way, label: { x: cardX, y: top - 26, end: false, room: w } }]
  }
  const twoALine = (list: LeadSpot[], card: LeadCard, i: number): LeadSpot[] => {
    const line = Math.floor(i / 2)
    const right = i % 2 === 1
    const top = right ? (list[i - 1]?.y ?? 0) : line === 0 ? y0 + LEAD_ZONE_PX : Math.max(bottomOf(list[i - 1]), bottomOf(list[i - 2])) + LEAD_BAND_PX
    const x = right ? W - colW : 0
    const to = x + Math.round(colW / 2)
    const end = top - 7
    const side = right ? 1 : -1
    // the first line: straight from the host; a later line: down the room between the boxes, the later the nearer
    // the middle, so no way crosses another
    const from = line === 0 ? mid + side * Math.min(40, Math.round((host?.w ?? 0) / 2) - 12) : mid + side * (4 + 4 * Math.min(lines - 1 - line, 2))
    const turn = line === 0 ? y0 : top - LEAD_BAND_PX + 6
    const fall = end - turn
    const bend: [LeadPoint, LeadPoint, LeadPoint, LeadPoint] = [[from, turn], [from, leadRound(turn + fall * 0.62)], [to, leadRound(turn + fall * 0.3)], [to, end]]
    const way: LeadWay = {
      d: `M${from} ${y0}${line === 0 ? '' : `V${turn}`}C${bend[1][0]} ${bend[1][1]} ${bend[2][0]} ${bend[2][1]} ${to} ${end}`,
      points: [[from, y0], ...(line === 0 ? [] : [[from, turn] as const]), ...leadCurve(...bend)],
      tip: `M${to - 4} ${end}h8l-4 7z`,
    }
    // the words of the way stand at its outer side, beside its last stretch
    const label = right ? { x: to + 10, y: top - 30, end: false, room: W - to - 10 } : { x: to - 10, y: top - 30, end: true, room: to - 10 }

    return [...list, { x, y: top, w: colW, h: leadCardLines(card, colW, top).high, way, label }]
  }
  const cards = view.cards.reduce<LeadSpot[]>(columns === 2 ? twoALine : oneALine, [])

  const leftEnd = columns === 2 ? Math.max(start, ...cards.filter((_, i) => i % 2 === 0).map(bottomOf)) : Math.max(start, ...cards.map(bottomOf))
  const rightEnd = columns === 2 ? Math.max(start, ...cards.filter((_, i) => i % 2 === 1).map(bottomOf)) : leftEnd
  const doneHigh = 20 + view.done.length * (LEAD_BOX_PX + 6)
  const done: LeadBox | null =
    view.done.length === 0
      ? null
      : columns === 2
        ? { x: rightEnd <= leftEnd ? W - colW : 0, y: Math.min(leftEnd, rightEnd) + 14, w: colW, h: doneHigh }
        : { x: 0, y: leftEnd + (count > 0 ? 14 : 0), w: W, h: doneHigh }
  const end = Math.max(leftEnd, rightEnd, bottomOf(done ?? undefined))
  const perLine = view.legend.every(one => columnsOf(one) * LEAD_SMALL_CH <= W / 4 - 22) ? 4 : 2
  const legend = count > 0 ? { y: end + 8, perLine } as const : null

  return { width: W, height: Math.ceil(legend ? legend.y + 4 + Math.ceil(view.legend.length / perLine) * 20 : end), columns, behind, said, host, cards, done, legend }
}

// Where each box's green line stands in the picture, for the button laid over it: top in px (always a whole line of the
// pane); left, wide and right — the room before it, its own and the room after it — as shares of the picture's width
// (shares hold at any width of the pane, and need no letter width, which differs from screen to screen). card: which
// box of the picture it is, from 0; box: its name.
export type LeadFoldSpot = { card: number; box: string; head: string; top: number; left: number; wide: number; right: number }
// The words of that button, with blanks that do not break after them: a button is only as wide as its words, and the
// whole green line is to take the press. There are more blanks than any line needs; what is over is cut off.
export const leadFoldLabel = (head: string, width: number): string => `${head}${'\u00a0'.repeat(Math.ceil(width / 2))}`
export const leadFoldSpots = (view: LeadView, width: number): LeadFoldSpot[] => {
  const laid = leadPlace(view, width)

  return view.cards.flatMap((card, i) => {
    const spot = laid.cards[i]
    if (!spot || !card.fold) return []
    const top = spot.y + 52 + leadCardLines(card, spot.w, spot.y).foldAt

    return [{ card: i, box: card.fold.box, head: card.fold.head, top, left: spot.x + 8, wide: spot.w - 16, right: laid.width - spot.x - spot.w + 8 }]
  })
}
// The buttons that stand side by side go in one row, each after the room before it (gap): a row of its own for each would
// lie over the ones beside it and take their press. rest: the room after the last one.
export type LeadFoldRow = { top: number; cells: { gap: number; spot: LeadFoldSpot }[]; rest: number }
export const leadFoldRows = (spots: readonly LeadFoldSpot[]): LeadFoldRow[] =>
  [...new Set(spots.map(spot => spot.top))].map(top => {
    const row = spots.filter(spot => spot.top === top).sort((a, b) => a.left - b.left)
    const cells = row.map((spot, i) => {
      const before = row[i - 1]

      return { gap: spot.left - (before ? before.left + before.wide : 0), spot }
    })

    return { top, cells, rest: row[row.length - 1]?.right ?? 0 }
  })

// The lead picture as picture text, and its size. From the top: the commands the host left running behind the
// conversation, as one line that blinks like a step in hand (only while one runs); what was said last (when something was
// passed), the host session and what it did with it, a way from the host to every worker (purple with a moving dot
// while passed work is open, purple and still when it is all over, grey and dashed when nothing was passed), each
// worker as a box of its steps (the line in hand blinks amber, a line that is over is green, passed work carries a
// purple tag), the scopes that are over, and what the four colours say. A worker that is over has no box; one that
// ended before it was over keeps its box, at rest, with why in the line under its steps.
// Where each of these stands is leadPlace's: side by side in a wide picture, one a line in a narrow one.
// The text holds no script, link or image and nothing that changes by itself: the same view gives the same text.
// '' (height 0) with no worker, nothing over and no command left running.
// foldLines: who draws the green line of the finished lines. A picture takes no press (the app draws it as an image or in
// a closed frame), so an arrow stands only where a button really is — 'buttons': the picture draws the
// green alone and the buttons at leadFoldSpots are its words; 'picture': the picture draws the words too, with no arrow.
export const leadSvg = (view: LeadView, width: number, foldLines: 'picture' | 'buttons' = 'picture'): { source: string; width: number; height: number } => {
  if (isLeadEmpty(view)) return { source: '', width: 0, height: 0 }
  const drawn = leadInk(view, width, foldLines)

  return { source: leadSource(drawn, 0, drawn.height), width: drawn.width, height: drawn.height }
}

// A layer of the lead picture. whole: everything in one picture. still and motion: the same picture in two, the still one
// laid over the moving one — together they look as the whole does.
type LeadLayer = 'whole' | 'still' | 'motion'
// The lead picture's parts, before they are one text: every shape and word, top to bottom, and the style of each layer.
type LeadInk = { width: number; height: number; styles: Record<LeadLayer, string>; parts: string[] }
const leadSource = (ink: LeadInk, top: number, height: number, parts: readonly string[] = ink.parts, layer: LeadLayer = 'whole'): string =>
  `<svg id="${layer === 'motion' ? 'lead-motion' : 'lead'}" xmlns="http://www.w3.org/2000/svg" width="${ink.width}" height="${height}" viewBox="0 ${top} ${ink.width} ${height}"><style>${ink.styles[layer]}</style>${parts.join('')}</svg>`

// What moves by itself: a dot that runs along a way, and a light that blinks (a line in hand, a worker at work). Each is
// a part of its own, with no word in it.
const isLeadRunner = (part: string): boolean => part.startsWith('<circle class="go ')
const isLeadMoving = (part: string): boolean => isLeadRunner(part) || /^<(?:rect|circle) class="[^"]* (?:blink|beat)"/.test(part)

// From where to where a part stands, down the picture; null for one that says no place of its own that can be read
// (a way, a moving dot): it is drawn in every piece.
export const leadPartSpan = (part: string): { top: number; bottom: number } | null => {
  if (part.includes('<path') || part.includes('class="go')) return null
  const numberOf = (tag: string, name: string) => Number(new RegExp(` ${name}="(-?[\\d.]+)"`).exec(tag)?.[1] ?? NaN)
  const ends = [...part.matchAll(/<(rect|circle|text)\b[^>]*>/g)].flatMap(([tag, kind]) => {
    if (kind === 'rect') return [numberOf(tag, 'y'), numberOf(tag, 'y') + numberOf(tag, 'height')]
    if (kind === 'circle') return [numberOf(tag, 'cy') - numberOf(tag, 'r'), numberOf(tag, 'cy') + numberOf(tag, 'r')]

    return [numberOf(tag, 'y') - 14, numberOf(tag, 'y') + 5]
  })

  return ends.length === 0 || ends.some(one => !Number.isFinite(one)) ? null : { top: Math.min(...ends), bottom: Math.max(...ends) }
}

// Where a picture is cut so no piece is higher than limit: each cut as low as it can be without going through a line
// (a span no higher than half a piece — a box around many lines may be cut), and as low as it can where every place does.
// A cut is at a whole line of the pane, so what stands at one in the picture stands at one in its piece.
export const leadCuts = (height: number, spans: readonly { top: number; bottom: number }[], limit: number): number[] => {
  const lines = spans.filter(one => one.bottom - one.top <= limit / 2)
  const step = Math.floor(limit / TEXT_LINE_PX) * TEXT_LINE_PX
  const isFree = (y: number) => !lines.some(one => one.top < y && one.bottom > y)
  const cuts: number[] = []
  for (let from = 0; height - from > limit; from = cuts[cuts.length - 1] ?? height) {
    const places = Array.from({ length: Math.ceil(step / TEXT_LINE_PX / 2) }, (_, n) => from + step - n * TEXT_LINE_PX)
    cuts.push(places.find(isFree) ?? from + step)
  }

  return cuts
}

// The lead picture in pieces, top to bottom, none higher than limit: put one under the other they are the whole
// picture, with every line in it. A picture that fits is one piece, the same as leadSvg's. spots: the buttons that
// stand on a piece, counted from its top.
// motion: what moves in the piece, as a picture to lay under source; '' when nothing in it does, or when source holds it.
// A picture that can move is a document of its own, and the app shows a document whose text changed as nothing until it
// is loaded: with the words in it, every minute that turned over made the whole picture go black. So where parts can lie
// over the picture ('buttons') the words stand in a still picture, and only a change of place opens a new document.
export type LeadPiece = { source: string; motion: string; width: number; height: number; top: number; spots: LeadFoldSpot[] }
export const leadPieces = (view: LeadView, width: number, foldLines: 'picture' | 'buttons' = 'picture', limit = SVG_MAX_PX): LeadPiece[] => {
  if (isLeadEmpty(view)) return []
  const ink = leadInk(view, width, foldLines)
  const isLayered = foldLines === 'buttons'
  const spots = isLayered ? leadFoldSpots(view, width) : []
  const placed = ink.parts.map(part => ({ part, span: leadPartSpan(part) }))
  const cuts = leadCuts(ink.height, placed.flatMap(one => (one.span ? [one.span] : [])), limit)

  return [0, ...cuts].map((top, i) => {
    const bottom = cuts[i] ?? ink.height
    const parts = placed.filter(one => one.span === null || (one.span.bottom > top && one.span.top < bottom)).map(one => one.part)
    const moving = isLayered ? parts.filter(isLeadMoving) : []

    return {
      source: isLayered ? leadSource(ink, top, bottom - top, parts.filter(part => !isLeadRunner(part)), 'still') : leadSource(ink, top, bottom - top, parts),
      motion: moving.length > 0 ? leadSource(ink, top, bottom - top, moving, 'motion') : '',
      width: ink.width,
      height: bottom - top,
      top,
      spots: spots.filter(one => one.top >= top && one.top < bottom).map(one => ({ ...one, top: one.top - top })),
    }
  })
}

const leadInk = (view: LeadView, width: number, foldLines: 'picture' | 'buttons'): LeadInk => {
  const laid = leadPlace(view, width)
  const W = laid.width
  const parts: string[] = []
  const runs: { name: string; stops: string; rest: LeadPoint }[] = []
  const text = (x: number, y: number, body: string, cls = '', anchor = '') => `<text x="${x}" y="${y}"${cls ? ` class="${cls}"` : ''}${anchor ? ` text-anchor="${anchor}"` : ''}>${xmlText(body)}</text>`
  // a box of two lines; in the middle of the picture its words stand in the middle too
  const twoLines = (box: LeadBox, lines: LeadTwoLines, cls: string, headCls: string, centred: boolean) => {
    const x = centred ? box.x + box.w / 2 : box.x + 10
    const anchor = centred ? 'middle' : ''

    return `<rect class="${cls}" x="${box.x + 0.5}" y="${box.y + 0.5}" width="${box.w - 1}" height="${LEAD_BOX_PX - 1}" rx="8"/>${text(x, box.y + 18, leadFit(lines.head, box.w - 20, headCls.includes('sm') ? LEAD_SMALL_CH : LEAD_CH), headCls, anchor)}${text(x, box.y + 36, leadFit(lines.text, box.w - 20), '', anchor)}`
  }
  if (laid.behind) {
    const { x, y, w, h } = laid.behind
    parts.push(
      `<rect class="rw am blink" x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/>`,
      `<circle class="dot beat" cx="${x + 14}" cy="${y + LEAD_BEHIND_PX / 2}" r="5"/>`,
      ...leadBehindLines(view.behind, w).map((line, n) => text(x + 27, y + 18 + n * LEAD_LINE_PX, line)),
    )
  }
  if (laid.said && view.said) {
    const x = laid.said.x + laid.said.w / 2
    const y = laid.said.y + laid.said.h
    parts.push(twoLines(laid.said, view.said, 'bx', 'sm dim', true), `<circle class="hd" cx="${x}" cy="${y}" r="3.5"/><path class="ln" d="M${x} ${y}V${y + 10}"/><path class="hd" d="M${x - 4} ${y + 9}h8l-4 6z"/>`)
  }
  if (laid.host) parts.push(twoLines(laid.host, { head: view.hostTitle, text: view.host }, 'bx', 'b', true))
  view.cards.forEach((card, i) => {
    const spot = laid.cards[i]
    if (!spot) return
    const { x: cardX, w: cardW, y: top, label, way } = spot
    // what was passed along this way, beside it
    const linkText = leadFit(card.link.text, label.room - (card.link.tone === 'none' ? 4 : 22), LEAD_SMALL_CH)
    const linkWide = Math.ceil(columnsOf(linkText) * LEAD_SMALL_CH) + 18
    const linkX = label.end ? label.x - linkWide : label.x
    parts.push(
      card.link.tone === 'none'
        ? text(label.end ? label.x - 2 : label.x + 2, label.y + 14, linkText, 'sm dim', label.end ? 'end' : '')
        : `<rect class="${card.link.tone === 'open' ? 'pill' : 'pill past'}" x="${linkX}" y="${label.y}" width="${linkWide}" height="20" rx="10"/>${text(linkX + linkWide / 2, label.y + 14, linkText, card.link.tone === 'open' ? 'sm wh' : 'sm pu', 'middle')}`,
    )
    const headY = top + 17
    const rowsTop = top + 52
    const lines = leadCardLines(card, cardW, top)
    const placed = lines.rows.map((one, at) => ({ ...one, nameX: cardX + leadNameX(card.rows[at]) }))
    const rowsHigh = lines.rowsHigh
    const footLines = lines.foot
    const high = lines.high
    parts.push(
      `<path class="way ${card.link.tone}" d="${way.d}"/><path class="tip ${card.link.tone}" d="${way.tip}"/>`,
      `<rect class="bx" x="${cardX + 0.5}" y="${top + 0.5}" width="${cardW - 1}" height="${high - 1}" rx="8"/>`,
      `<circle class="${card.isBusy ? 'dot beat' : 'dot'}" cx="${cardX + 15}" cy="${headY}" r="5"/>`,
      text(cardX + cardW - 10, headY + 4, card.time, 'sm dim', 'end'),
      text(cardX + 27, headY + 4, leadFit(card.name, cardW - 27 - 16 - columnsOf(card.time) * LEAD_SMALL_CH), 'b'),
      text(cardX + 12, top + 40, leadFit(card.scope, cardW - 24, LEAD_SMALL_CH), 'sm dim'),
    )
    card.rows.forEach((row, at) => {
      const place = placed[at]
      if (!place) return
      const rowY = rowsTop + place.at
      const isQuiet = row.isTask === true && row.state === 'done'
      const tone = row.warn ? `rw ${row.warn}` : isQuiet ? 'rw' : row.state === 'done' || row.state === 'review' ? 'rw gn' : row.state === 'doing' ? 'rw am blink' : 'rw'
      // a step's sentence starts right after its number; a passed line's, after its tag
      parts.push(
        `<rect class="${tone}" x="${cardX + 8}" y="${rowY}" width="${cardW - 16}" height="${leadRowHigh(place.lines)}" rx="4"/>`,
        row.tag
          ? `<rect class="pill" x="${cardX + 12}" y="${rowY + 3}" width="38" height="18" rx="9"/>${text(cardX + 31, rowY + 16, row.tagText, 'sm wh', 'middle')}`
          : row.isTask
            ? ''
            : text(cardX + 22, rowY + 17, String(row.step ?? ''), 'dim', 'middle'),
        ...place.lines.map((line, n) => text(place.nameX, rowY + 17 + n * LEAD_LINE_PX, line, isQuiet ? 'dim' : '')),
        text(cardX + cardW - 16, rowY + 16, row.label, isQuiet ? 'sm ov' : row.state === 'waiting' || row.state === 'held' ? 'sm dim' : 'sm', 'end'),
        ...place.sub.map((line, n) => text(cardX + 16, rowY + leadRowHigh(place.lines) + 12 + n * LEAD_FOOT_PX, line, 'sm dim')),
      )
    })
    footLines.forEach((line, n) => parts.push(text(cardX + 12, rowsTop + rowsHigh + 13 + n * LEAD_FOOT_PX, line, 'sm dim')))
    if (card.fold) {
      const foldY = rowsTop + lines.foldAt
      const words = foldLines === 'picture' ? text(cardX + 16, foldY + 15, leadFit(card.fold.head.replace(/^[▸▾] /, ''), cardW - 32), '') : ''
      parts.push(`<rect class="rw gn" x="${cardX + 8}" y="${foldY}" width="${cardW - 16}" height="${LEAD_FOLD_PX}" rx="4"/>${words}`)
      if (card.fold.sub !== '') parts.push(text(cardX + 16, foldY + LEAD_FOLD_PX + 12, leadFit(card.fold.sub, cardW - 32, LEAD_SMALL_CH), 'sm dim'))
    }
    if (card.link.tone === 'open') {
      // a dot moves along the way; at rest it stands at the way's end
      runs.push({ name: `go${i}`, stops: leadStops(way.points), rest: way.points[way.points.length - 1] ?? [0, 0] })
      parts.push(`<circle class="go go${i}" r="4.5"/>`)
    }
  })
  const over = laid.done
  if (over) {
    parts.push(text(over.x + 2, over.y + 12, view.doneTitle, 'sm dim'))
    view.done.forEach((one, n) => parts.push(twoLines({ x: over.x, y: over.y + 20 + n * (LEAD_BOX_PX + 6), w: over.w, h: LEAD_BOX_PX }, one, 'gn', 'b', false)))
  }
  const legend = laid.legend
  if (legend) {
    const cell = Math.floor(W / legend.perLine)
    ;(['am', 'pill', 'gn2', 'wt', 'bad', 'ask'] as const).slice(0, view.legend.length).forEach((cls, i) => {
      const x = (i % legend.perLine) * cell
      const rowY = legend.y + Math.floor(i / legend.perLine) * 20
      parts.push(`<circle class="lg ${cls}" cx="${x + 7}" cy="${rowY + 8}" r="5"/>${text(x + 18, rowY + 12, leadFit(view.legend[i] ?? '', cell - 22, LEAD_SMALL_CH), 'sm dim')}`)
    })
  }
  const H = laid.height
  // how the dots run, in the picture of that name
  const running = (id: string) =>
    runs.map(({ name, stops, rest }) => `@keyframes ${name}{${stops}}#${id} .${name}{transform:translate(${rest[0]}px,${rest[1]}px);animation:${name} 2.4s linear infinite}`).join('')
  const colours = [
    `#lead text{font:13px ${REVIEW_FONT};fill:#c9d1d9}#lead .sm{font-size:11px}#lead .dim{fill:#8b949e}#lead .b{font-weight:600}#lead .wh{fill:#fff}#lead .pu{fill:#a8a2ee}#lead .ov{fill:#8fc455}`,
    `#lead .bx{fill:none;stroke:${LEAD_COLOR.waiting};stroke-opacity:.7}#lead .ln{fill:none;stroke:${LEAD_COLOR.passed}}#lead .hd{fill:${LEAD_COLOR.passed}}`,
    `#lead .rw{fill:none}#lead .gn{fill:${LEAD_COLOR.done};fill-opacity:.34}#lead .am{fill:${LEAD_COLOR.doing};fill-opacity:.4}#lead .bad{fill:${LEAD_COLOR.bad};fill-opacity:.5}#lead .ask{fill:${LEAD_COLOR.bad};fill-opacity:.2}`,
    `#lead .pill{fill:${LEAD_COLOR.passed}}#lead .past{fill:none;stroke:${LEAD_COLOR.passed}}`,
    `#lead .way{fill:none;stroke:${LEAD_COLOR.waiting};stroke-dasharray:4 4}#lead .way.open{stroke:${LEAD_COLOR.passed};stroke-width:2;stroke-dasharray:none}#lead .way.past{stroke:${LEAD_COLOR.passed};stroke-opacity:.7;stroke-dasharray:none}`,
    `#lead .tip{fill:${LEAD_COLOR.waiting}}#lead .tip.open,#lead .tip.past{fill:${LEAD_COLOR.passed}}`,
    `#lead .dot{fill:${LEAD_COLOR.waiting}}#lead .beat{fill:${LEAD_COLOR.doing}}#lead .go{fill:${LEAD_COLOR.passed}}`,
    `#lead .lg.am{fill:${LEAD_COLOR.doing};fill-opacity:1}#lead .lg.gn2{fill:${LEAD_COLOR.done}}#lead .lg.wt{fill:${LEAD_COLOR.waiting}}#lead .lg.bad{fill:${LEAD_COLOR.bad}}#lead .lg.ask{fill:${LEAD_COLOR.bad};fill-opacity:.35}`,
  ].join('')
  const inks = [
    // a light app: black words (grey ones a little softer); white stays on the purple tags alone
    '@media (prefers-color-scheme:light){#lead text,#lead .pu,#lead .ov{fill:#000000}#lead .dim{fill:#3d444d}#lead .wh{fill:#ffffff}}',
    inkRules(`#lead text{fill:${inkPick('#000000', '#c9d1d9')}}#lead .dim{fill:${inkPick('#3d444d', '#8b949e')}}#lead .pu{fill:${inkPick('#000000', '#a8a2ee')}}#lead .ov{fill:${inkPick('#000000', '#8fc455')}}#lead .wh{fill:#ffffff}`),
  ].join('')
  const styles = {
    whole: [
      colours,
      '@keyframes blink{0%,100%{opacity:1}50%{opacity:.3}}#lead .blink,#lead .beat{animation:blink 1.2s ease-in-out infinite}',
      running('lead'),
      '@media (prefers-reduced-motion:reduce){#lead .blink,#lead .beat,#lead .go{animation:none}}',
      inks,
    ].join(''),
    // in two layers a light stands at its lowest (.3) in the still picture, and the moving one under it adds the rest:
    // amber .4 is .12 here and .318 of what is left there. A new document under it dims a light, never takes it away.
    still: `${colours}#lead .blink,#lead .beat{opacity:.3}${inks}`,
    motion: [
      `#lead-motion .am{fill:${LEAD_COLOR.doing};fill-opacity:.318}#lead-motion .beat{fill:${LEAD_COLOR.doing}}#lead-motion .go{fill:${LEAD_COLOR.passed}}`,
      '@keyframes blink{0%,100%{opacity:1}50%{opacity:0}}#lead-motion .blink,#lead-motion .beat{animation:blink 1.2s ease-in-out infinite}',
      running('lead-motion'),
      '@media (prefers-reduced-motion:reduce){#lead-motion .blink,#lead-motion .beat,#lead-motion .go{animation:none}}',
    ].join(''),
  }

  return { width: W, height: H, styles, parts }
}
