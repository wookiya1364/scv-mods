// yourTurn: the step in progress while Claude's turn has ended and the work waits for the person's next message.
// It exists on screen only — a plan's progress lines and Claude's step signals never carry it.
// unsure: reported started or blocked, then quiet while a later step moved on — the pane asks, it does not guess.
// review: the step's work is done and a person's look is awaited (shown as 확인 기다림) — the work goes on past it and
// it is never counted as 확인 필요. Not 'waiting': that is a step not started.
export type StageState = 'done' | 'doing' | 'blocked' | 'waiting' | 'yourTurn' | 'unsure' | 'review'

// Whose move it is: Claude is working, the person's message is awaited, or work Claude started in the background is.
export type TurnState = 'working' | 'yourTurn' | 'background'

// isReported: the mark came from a report of the step itself (a step signal, a progress line), not from a mark
// left in the plan's step list — only a reported step past the first open one shows as in progress.
export type StepMark = { name: string; mark: StageState | undefined; refs: string[]; role?: string; note?: string; isReported?: boolean }

export type PipelineStep = { name: string; role: string; io: string; kind: string }

// archivedAt: the date its archive record (ARCHIVED_AT.md) gives, for an archived plan.
// createdAt: when the plan was made ('YYYY-MM-DD HH:MM', '' when no day can be read), worked out where it is read.
export type PlanFile = { slug: string; planText: string; testsText: string; isArchived?: boolean; archivedAt?: string; createdAt?: string }

export type Plan = {
  slug: string
  title: string
  status: string
  steps: StepMark[]
  scenarios: { id: string; name: string }[]
  howToRun: string[]
  pipeline: PipelineStep[]
  isArchived: boolean
  archivedAt: string
  createdAt: string
  // A plan set aside for another (status: paused): the plan it waits for and the step it resumes from;
  // a plan made for such a detour: the plan to go back to. '' when absent.
  pausedBy: string
  resumeAt: string
  returnTo: string
  // A plan that came out of another plan which did not stop: that plan. '' when absent.
  cameFrom?: string
  // When and why it was set aside, from its newest 보류 entry: the day as 'MM-DD' and the reason. '' when absent.
  pausedOn?: string
  pausedWhy?: string
  // Two jobs at once (a split): the plan worked on alongside, when the two were split, and — on the plan whose work
  // went to a separate folder — the step it was split at and that folder. After the join: the plan it was joined
  // with, when, the step the record hangs under, and the results that changed (joined by ' · '). '' when absent.
  splitWith?: string
  splitOn?: string
  splitAt?: string
  splitDir?: string
  joinedWith?: string
  joinedOn?: string
  joinedAt?: string
  joinedChanged?: string
  // The step a join added to do the changed results again (its number in the plan); '' when it added none.
  joinedRedo?: string
  // The steps of a finished plan a person has not looked at yet (`look: 2,3` in a plan whose status is done): built,
  // not confirmed. Absent for every other plan.
  look?: number[]
  // The plan's `## 변경 이력` entries — headline only, newest first (step progress, added steps, pauses, choice answers).
  history: string[]
}

export type Stage = { name: string; state: StageState; refs: string[]; role?: string; note?: string }

// What Claude reported about one step of a plan's Suggested path, kept in the mod's own store.
// What a step reported as its proof when it was done: project files a person can look at (a picture, a video, a page
// to open) and/or a command's output. A step with no file stands on the pure functions its plan line names.
export type EvidenceFile = { path: string; size: number; kind: 'image' | 'video' | 'document' }
export type Evidence = { files: EvidenceFile[]; output?: string }
// A question the model opened with the question tool, kept while it is open: each question's text, its options'
// labels (to the letter) and whether several may be picked.
export type OpenQuestion = { questions: { question: string; options: string[]; isMulti: boolean }[]; at: number }
// What Claude sent with the card tool right before a question: what it understood (lines, each with its label) and
// proof a person can look at. It belongs to the next question only.
export type CardLine = { label: string; text: string }
export type CardExtra = { lines: CardLine[]; files: EvidenceFile[]; at: number }
// The proof picture a person asked to see large: the plan, the step's place in its flow (from 0) and the file's place
// among that step's proof files.
export type BigProof = { plan: string; step: number; index: number }

// Where a running step's real progress can be seen: a log file in the project and/or a page to open.
export type StepSource = { log?: string; url?: string }

export type StepSignal = {
  plan: string
  step: number
  state: 'doing' | 'done' | 'blocked' | 'review'
  note: string
  at: number
  startedAt?: number
  evidence?: Evidence
  source?: StepSource
  // The step said it runs behind the conversation (a step that names a log or a page is such work too).
  background?: boolean
  // The session that reported it (pane 0.15.0+). Signals of an older pane carry none.
  by?: string
  // The step's name and the plan's step count when it was reported: what lets a signal follow its step when steps
  // are added or removed in the middle of the plan. Signals of an older pane carry neither and stay by number.
  name?: string
  total?: number
}

export type WorkEntry = { tool: string; target: string; at: number }

// The project's pure-function dictionary (scv/core/catalog/pure/*.md), by function name: its role and kind, and the
// types its example calls it on ("Point::new" → Point), when it has any.
export type Catalog = Record<string, { role: string; kind: string; owners?: string[] }>

// A function a step wrote under an @pure / @deterministic marker, with what its comment says.
export type MadeFunction = { name: string; tier: 'pure' | 'deterministic'; role: string; kind: string }

// What a step did in functions: the ones it wrote under a marker, and the known ones its writing calls.
export type StepFunctions = { made: MadeFunction[]; used: string[] }

export type TestRun = {
  command: string
  isOk: boolean
  at: number
  byId: Record<string, 'pass' | 'fail'>
  failLines: string[]
}

export type TestRow = { id: string; name: string; result: 'pass' | 'fail' | 'none' }

export type Block = { kind: 'waiting' | 'permit' | 'stopped' | 'test' | 'stage'; title: string; detail: string }

// A permission prompt on screen: which tool asks, and since when.
export type Permit = { tool: string; target: string; at: number }

// The main turn ended without finishing its answer: an error, or a refusal.
export type Stopped = { why: 'error' | 'refusal'; at: number }

// A subagent at work: its name and the last tool it used, since when.
// How a subagent's run stands once its turn ended: finished, failed, stopped, or between turns (a teammate that waits).
export type AgentOutcome = 'done' | 'failed' | 'stopped' | 'idle'

// One subagent as the pane keeps it: what it is called and the tool it last used (at: when), and — since the agent
// card — its type and model, whether it runs behind the conversation, whether it was resumed, the plan step in
// progress when it started (null: none was), when it started, and how and when its run ended.
export type AgentState = {
  id: string
  name: string
  tool: string
  target: string
  at: number
  type?: string
  model?: string
  isBackground?: boolean
  isResumed?: boolean
  // plan · title: the plan the step belongs to (absent where the start named none).
  step?: { number: number; name: string; plan?: string; title?: string } | null
  startedAt?: number
  outcome?: AgentOutcome | null
  endedAt?: number | null
}

// The moment the person last sent a message, and which steps of the plan on screen were done then.
export type Since = { at: number; slug: string; doneSteps: number[] }

// One usage window as the session reports it: five_hour, seven_day or a gateway's spend_limit.
export type UsageLimit = { kind: string; percentUsed: number; resetsAt?: string }

// at: when the task became the one in progress (absent for a task that never was, or a list read before 0.2.26).
export type Task = { id: string; subject: string; status: 'pending' | 'in_progress' | 'completed'; at?: number }

// Work a turn left running after it ended: a command sent to the background, a watch, or a command started in a
// terminal tab. output: the file its output goes to (absent for a terminal tab); line, done, total: the last
// progress line read from it; changedAt: when that file last changed (the start, until it does).
// kind 'agent': a subagent still running — only in the list kept for the conversation after a clear (the board
// never holds one); its id is the agent's, which its end notice carries.
export type Job = {
  id: string
  title: string
  kind: 'command' | 'watch' | 'terminal' | 'agent'
  startedAt: number
  changedAt: number
  output?: string
  line?: string
  done?: number
  total?: number
}

// The jobs still running, at most eight remembered; extra: how many more started while eight were running.
export type JobBoard = { jobs: Job[]; extra: number }

// One line of 'recently finished': when, what, and whether it ended well.
export type DoneEntry = { at: number; text: string; isOk: boolean }

// cwd: the project folder the pane reads (the nearest holding scv/); root: the session root it was found from.
// catalog: the project's pure-function dictionary, read with the plans.
// settingsText · gearsText: the project's SCV settings and gear index as read (undefined in a viewer session, which reads no file).
// core: where the SCV plugin is installed (null: not found). gearWaits: gear runs waiting for the person's go-ahead.
// gearRunFiles: every gear run's state folder as read (undefined: a state from a session that does not read them).
// gearFlows: each gear's `flow:` line, by gear name. gearActs: the gear sub-commands the installed SCV has, of those
// only a newer one has ('drop' · 'remove').
// wordsText: the project's word dictionary (scv/words/WORDS.tsv) as read — null: no such file; undefined: a state
// from a working session that does not read it.
export type Snapshot = {
  plans: PlanFile[]
  cwd: string
  root: string
  catalog?: Catalog
  settingsText?: string | null
  gearsText?: string | null
  wordsText?: string | null
  core?: string | null
  gearWaits?: number
  gearRunFiles?: GearRunFile[]
  gearFlows?: Record<string, string>
  gearActs?: string[]
  // Whether the installed SCV has scripts/variants.sh (the variants switch command).
  hasVariants?: boolean
  // Whether the installed SCV has scripts/flow.sh (the review material: a flow picture before, a replay screen after).
  hasReview?: boolean
}

// One gear run's state folder as read (scv/journal/.gear-run/<token>/): the texts of its files — the gear's name,
// its steps (a line each), the step being run (`at`), and while it is stopped the kind of stop, the step it stopped
// at and when (`since`, epoch seconds). null: no such file (a run made by an older SCV has no `at` · `since`).
// atMs: when the step being run began (the `at` file's change time). dirMs: the folder's own change time.
export type GearRunFile = {
  token: string
  name: string | null
  steps: string | null
  at: string | null
  kind: string | null
  wait: string | null
  since: string | null
  atMs?: number | null
  dirMs?: number | null
}

// hasEnded: this session saw its own main turn end (a new session knows nothing of the turn before it).
// background: the turn that ended last started work that will wake the session by itself.
export type Live = {
  isWorking: boolean
  turnStartedAt: number
  tool: { name: string; target: string; startedAt: number } | null
  hasEnded?: boolean
  background?: boolean
}

// more: the cards under '더 보기' (progress, tests, history) are open
export type Expanded = { steps: boolean; tests: boolean; blocks: boolean; more?: boolean }

// A viewer session drawing another session's state: whose, when it last arrived (0: nothing yet) and when it was last asked for.
// hostAt: the working session's own clock on the newest state taken, so a state that arrives late is dropped.
// from: the address this session gave in its last ask; a newer one (Remote Control written down late) asks again.
export type Mirror = { host: string; at: number; askedAt: number; name?: string | null; hostAt?: number; from?: string }

// The viewer sessions a working session sends its state to, by address: what was sent last, when, and failed sends in a row.
// review: the mark of the review picture and log this viewer was last sent whole (it is sent the mark alone after).
export type Viewers = Record<string, { sent: string; at: number; misses: number; review?: string }>

// A gear run the pane started itself (no model): when it started and ended, the end of what it wrote, how it ended
// (exitCode null while it runs; 11: it stands before a step that reaches outside), and whether the person stopped it.
// token · steps · at: the run's own state folder (by its token), its step list and the step it was at, as last
// read from that folder (SCV deletes the folder when the run ends, so the flow of an ended run is drawn from these;
// a run whose process was cut leaves the folder behind, and the token tells that it is no run any more).
export type GearRun = { startedAt: number; endedAt: number | null; tail: string; exitCode: number | null; isStopped: boolean; token?: string | null; steps?: string | null; at?: number | null }

// A place where a gear run stopped before a step that reaches outside: the run's token and that step's number.
export type GearWait = { token: string; step: string }

// The block open under a gear in the pane. values: the values being set (picked: the choice buttons' values, by
// argument). confirm: the question before a gear that reaches outside runs — its lines, the steps those lines name,
// the values and data it will run with, and the place a started run waits at (null: nothing has run yet).
// from: where the press came from (the gear card, or the band above the prompt box).
export type GearForm =
  | { kind: 'values'; from: 'card' | 'band'; picked: Record<string, string> }
  | { kind: 'confirm'; from: 'card' | 'band'; picked: Record<string, string>; input: string; lines: string[]; teeth: string[]; wait: GearWait | null; startedAt: number }

// What SCV's `ask` printed for each gear, kept while the gear index reads the same (index: the index text it was read
// under). An empty text: the command ran and did not print values (an older SCV) — that gear goes to the conversation.
export type GearAsks = { index: string | null; byName: Record<string, string> }

// The word dictionary card as this session's person left it: whether it is unfolded (folded, it is one line), the
// entry open in the form (by its avoided word), the entry asked about before it is removed, whether every entry is
// listed, and how many times the form was emptied (a new form draws new fields, so a saved text does not stay in them).
export type WordsView = { isOpen: boolean; edit: string | null; asking: string | null; isAll: boolean; gen: number }

// The gear card as this session's person left it: whether it is folded to its title line (unfolded by default),
// the gear asked about before it is removed, and why that gear cannot be removed (then no button confirms it).
export type GearsView = { isFolded: boolean; asking: string | null; refusal: string | null }

// A viewer session's own line after a press that went to the working session: the card it was pressed in, and
// what came of the send. Gone when the next state arrives.
export type ActNote = { where: 'limits' | 'askMode' | 'order' | 'gears' | 'words'; text: string }

// A viewer session: the values picked here for a gear's block, by gear then by argument (they travel to the working
// session when the block is submitted). Its other values: hostActs — the acts its working session says it takes
// (0: none said); hostLive — the gear runs under way there. A working session: fromMirror — what a mirror last had it do.
export type ViewPicks = Record<string, Record<string, string>>

// ── the plugins' order: who runs at which moment, and the order the person set ──

// The moments the pane shows, by the name the app raises them under.
export type OrderEvent = 'SessionStart' | 'UserPromptSubmit' | 'PreToolUse' | 'PostToolUse' | 'Stop'

// One hook on one of the moments. isAble: the pane can run it as the app would. isTaken: the app left it to the pane
// when the plugin was loaded.
export type OrderHook = { event: OrderEvent; matcher: string; command: string; timeoutMs: number; isAble: boolean; isTaken: boolean }

// One plugin the app announced (id: `<name>@<marketplace>`), with its hooks on those moments.
export type HookOwner = { id: string; name: string; root: string; hooks: readonly OrderHook[] }

// together: the app starts them all at once, as it does by itself. line: one after another, in the order of the names.
export type OrderMode = 'together' | 'line'
export type StoredOrder = { mode: OrderMode; names: readonly string[] }

// What the pane keeps of the calls so far: the last command that was covered (what was lost, what ran) and how many
// were, the last one passed on in order (who changed it into what), and the last hook that did not end well.
export type OrderNote = {
  covered: { lost: string; ran: string; count: number } | null
  passed: { first: string; steps: readonly { who: string; text: string }[] } | null
  failed: { who: string; event: OrderEvent; why: 'fail' | 'timeout' } | null
}

// A line of names: its parts run one after another, the names inside one part at once.
export type NameLine = readonly (readonly string[])[]

// The order's card as plain data: a viewer session draws the same one from it. isUnheard: the app has announced no
// plugin to this pane yet. isDue: the order holds from the next load. order: empty where nothing can be put in order
// (then no button is drawn). unordered: who has a hook only the app can run.
export type OrderCard = {
  isUnheard: boolean
  mode: OrderMode
  rows: readonly { label: string; value: NameLine }[]
  fold: NameLine
  covered: { count: number; label: string; rows: readonly { label: string; value: string }[] } | null
  passed: { label: string; rows: readonly { label: string; value: string }[] } | null
  failed: { who: string; label: string; why: 'fail' | 'timeout' } | null
  unordered: readonly string[]
  isDue: boolean
  order: readonly { id: string; name: string }[]
}

// SCV's own switch for this project, as SCV said it. file: where SCV keeps it — the file is there while SCV is off.
export type PowerWord = 'on' | 'off'
export type Power = { isOn: boolean; file: string }
// What a conversation has missed of SCV — null: nothing, every message went out with SCV on; 'off': the last one did
// not; 'back': some did not, and SCV is on again.
export type PowerGap = null | 'off' | 'back'

// The fields every hook of a call gets beside the call itself, as the app gives them. A subagent's call carries its
// id: SCV holds what cannot be undone by it.
export type HookBase = {
  session_id: string
  transcript_path: string
  cwd: string
  prompt_id?: string
  permission_mode?: string
  agent_id?: string
  agent_type?: string
  effort?: { level: string }
  model?: string
  context_window?: { context_window_size: number }
}

declare module 'claude-code' {
  interface PluginState {
    'scv-dashboard': {
      snapshot: Snapshot
      chosen: string | null
      'host-in-view': string | null
      // This session's ids and the sessions the host knows: what tells its step signals from another session's.
      'sessions-seen': { own: string[]; known: { id: string; name: string | null }[] }
      // The end of the project's lead ledger (scv/journal/.lead-ledger): the workers a lead session runs. '' with none.
      'lead-ledger': string
      // The plans that ledger names that stand in the archive: a finished scope of theirs leaves the lead picture.
      'lead-archived': string[]
      // What the app says is at work now: its agents, and the sessions here when a box is a session's. null: not
      // asked (no open box), or the app cannot say — the ledger's word stands.
      'lead-seen': { agents: { id: string; name?: string; status: string }[]; sessions: { id: string; name?: string; status?: string }[] } | null
      expanded: Expanded
      runs: TestRun[]
      jobs: JobBoard
      doneLog: DoneEntry[]
      waiting: string | null
      live: Live
      tasks: Task[]
      history: { slug: string; done: number; at: number }[]
      now: number
      motion: boolean
      question: OpenQuestion | null
      cardExtra: CardExtra | null
      cardNote: string | null
      cardBig: number | null
      note: string | null
      paneNote: string | null
      toggleNote: string | null
      gearRuns: Record<string, GearRun>
      gearForms: Record<string, GearForm>
      gearAsks: GearAsks
      light: { isOn: boolean; percent: number }
      lightSaid: string | null
      langPack: { key: string; text: string | null }
      langPick: 'list' | 'other' | null
      langNote: string | null
      // the boxes of the lead picture whose finished lines are shown; a version before kept true (all) or false (none)
      leadDoneOpen: boolean | string[]
      talks: { user: string; answer: string; visuals?: { tool: string; input: { title: string; widget_code: string; loading_messages: string[] }; title: string; size: number; at: number }[] }[]
      turnVisuals: { tool: string; input: { title: string; widget_code: string; loading_messages: string[] }; title: string; size: number; at: number }[]
      // what the gallery card draws of the project's galleries: how many things, the current page's address, a row per gallery
      galleryShown: { count: number; url: string | null; rows: { name: string; kind: 'now' | 'full' | 'moved'; state: string; url: string | null }[] }
      // the review card: the plan's flow picture and recorded runs as read here (plan: whose), the step in view
      // per plan, whether the replay runs, what a working session sent of its own, and which cards are folded
      review: { plan: string; svg: string; steps: { label: string; ok: boolean; cmd: string; nodes: string[]; out: string }[]; labels: Record<string, string> } | null
      reviewAt: Record<string, number>
      reviewPlaying: boolean
      // the plan in view that was made without a flow picture, as read here and as a working session said of its own
      reviewNone: string | null
      hostReviewNone: string | null
      hostReview: { mark: string; svg: string; steps: { label: string; ok: boolean; cmd: string; nodes: string[]; out: string }[]; labels: Record<string, string> } | null
      folds: { limits: boolean; switch: boolean; order: boolean; gears: boolean; review: boolean; plan: boolean; lead: boolean; agents: boolean; gallery: boolean; words: boolean; more: boolean }
      galleryFail: string | null
      galleryOpenFail: string | null
      galleryOpenTool: boolean
      hostGallery: { count: number; url: string | null; rows: { name: string; kind: 'now' | 'full' | 'moved'; state: string; url: string | null }[] } | null
      hostVersion: {
        versions: { scv: { now: string | null; latest: string | null }; panel: { now: string | null; latest: string | null }; checkedAt: number }
        run: { state: 'idle' | 'checking' | 'updating' | 'reloading' | 'updated'; note: string | null }
      } | null
      versions: { scv: { now: string | null; latest: string | null }; panel: { now: string | null; latest: string | null }; checkedAt: number }
      updateRun: { state: 'idle' | 'checking' | 'updating' | 'reloading' | 'updated'; note: string | null }
      liveFolder: { state: 'none' | 'off' | 'on'; note: string | null; isBusy: boolean }
      shownTalk: string
      storedTalk: string
      place: { home: string | null; branch: { name: string; isBranch: boolean } | null }
      branchPick: string[] | null
      placeNote: string | null
      gearHint: string | null
      gearDismissed: string | null
      gearOpen: string | null
      gearsAll: boolean
      gearRecent: string[]
      focusStep: number | null
      focusLane: { plan: string; step: number } | null
      bigProof: BigProof | null
      stepLog: Record<string, WorkEntry[]>
      stepFunctions: Record<string, StepFunctions>
      showCalls: boolean
      // the proof files under the step flow's picture (photos, the buttons that open a file) are open
      proofOpen: boolean
      // the row of buttons that open the photo proofs, right under the step flow's picture, is open
      photoOpen: boolean
      startedSteps: { plan: string; step: number }[]
      // steps seen owning work behind the conversation whose end is not yet reported (this session only)
      behindMemory: { plan: string; step: number }[]
      signals: StepSignal[]
      permit: Permit | null
      stopped: Stopped | null
      agents: AgentState[]
      since: Since | null
      limits: UsageLimit[]
      // when the limits on screen were heard (at null: not known; the whole null: nothing to say)
      limitsHeard: { at: number | null } | null
      // this session's own reading and when an answer last said it
      usageHeard: { key: string; at: number | null } | null
      contextFill?: number | null
      // the tokens in the context window and the window's own size, read with the fill
      contextSize: { tokens: number; window: number } | null
      // Claude Code's own compaction as last read (window: the model's; mark: the compaction window; buffer: the
      // room kept under the mark; source: how the engine says the mark was settled), and what the last press came to
      compact: { window: number; mark: number; buffer: number | null; source: string; isOn: boolean; isLocked: boolean } | null
      compactNote: string | null
      mirror: Mirror | null
      viewers: Viewers
      wordsNote: string | null
      wordsView: WordsView
      gearsView: GearsView
      flowTick: number
      hostActs: number
      hostLive: string[]
      viewPicks: ViewPicks
      actNote: ActNote | null
      fromMirror: string | null
      // the plugins' order: every plugin with hooks as the app announced it (null: none announced to this pane yet),
      // the person's own hooks, the stored order as last read, what was noted of the calls so far, which subagent made
      // a call (by the call's id), what the app last gave a hook beside the call, and the card a working session sent
      orderOwners: HookOwner[] | null
      orderOwn: OrderHook[]
      orderStored: StoredOrder
      orderNote: OrderNote
      orderCallers: Record<string, string>
      orderLasting: Partial<HookBase>
      hostOrder: OrderCard | null
      // SCV's switch: as last seen here (null: the SCV installed has none), what this session's turn goes by (null: no
      // message yet), what this conversation has missed of SCV (kept with it), and — in a viewer — whether SCV is on in
      // its working session (null: that one has no switch)
      power: Power | null
      powerTurn: boolean | null
      powerGap: PowerGap
      hostPower: boolean | null
    }
  }
}
