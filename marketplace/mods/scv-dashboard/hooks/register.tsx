import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren } from 'claude-code'

import type { ActNote, AgentState, BigProof, CardExtra, DoneEntry, Evidence, Expanded, GearAsks, GearForm, GearRun, GearRunFile, GearWait, GearsView, JobBoard, Live, Mirror, OrderCard, OrderMode, Permit, Plan, PlanFile, PowerWord, Since, Snapshot, StageState, StepFunctions, StepSignal, Stopped, TestRun, UsageLimit, ViewPicks, Viewers, WordsView, WorkEntry, OpenQuestion } from '../types'
import type { FileFact, KnownSession, MirrorAct, StepRef, UpdateRun, Versions } from './model'
import { LANG_OPTIONS, cleanLang, langChoice, langFromSettings, langSaveArgv, packFile, packFor, packRequest, parsePack, sayElements, toLang } from './lang'
import {
  NO_VERSIONS,
  isUnread,
  NO_UPDATE_RUN,
  VERSION_CHECK_MS,
  UPDATE_TIMEOUT_MS,
  VERSION_READ_TIMEOUT_MS,
  RELOAD_COMMAND,
  reloadNoteDone,
  RELOAD_FILL,
  manifestVersion,
  parseUpdateCheck,
  latestTagVersion,
  versionsOf,
  versionRow,
  versionText,
  newVersionNotice,
  updateCheckArgv,
  updateArgv,
  panelTagsArgv,
  parseUpdateResult,
  reloadOutcome,
  reloadFallback,
  nowPlanOf,
  nowText,
  isNowAsk,
  STEP_TOOL,
  CARD_TOOL,
  joinViewOf,
  lanesOf,
  detourOf,
  originOf,
  detourWords,
  planJump,
  stateLine,
  isHeldStep,
  behindClaims,
  behindOwners,
  liveBehind,
  countLine,
  HELD_LOOK,
  nowWords,
  paneOrder,
  cardTitle,
  choiceRecordOf,
  dotSvg,
  iconSvg,
  isRedoOpen,
  nowCardOf,
  tagSvg,
  withoutAsked,
  answerOf,
  buildCardPrompt,
  cardAnswer,
  cardExtraFromWire,
  cardOf,
  judgeCard,
  openQuestionOf,
  questionFromWire,
  isMirrorDue,
  isOwnAddress,
  isViewerOf,
  hostLabel,
  mirrorAddress,
  sessionName,
  mirrorText,
  parseMirror,
  agentCard,
  agentsAtWork,
  agentEnded,
  agentStartToast,
  agentEndToast,
  agentBatchToast,
  toastGate,
  outcomeOf,
  pruneAgents,
  stepAtSpawnIn,
  AGENT_TOAST_WINDOW_MS,
  ancestorsOf,
  applyAgentEvent,
  applyBlocks,
  applySignal,
  applyTurn,
  isBackgroundStart,
  turnStateOf,
  applyTaskEvent,
  barColor,
  buildAlertText,
  buildStepPrompt,
  checkSignal,
  BIG_HEIGHT,
  BIG_WIDTH,
  bigIndexOf,
  IMAGE_DRAW_BYTES,
  imageSvg,
  isDrawable,
  turnPicture,
  judgeEvidence,
  lastSignalOf,
  liveOf,
  classifyTurnEnd,
  countStages,
  motionOf,
  justDoneOf,
  stepPictureOf,
  pressFocus,
  focusSubject,
  lineColorOf,
  railPieceSvg,
  titlePadOf,
  cellsOf,
  RAIL_CELLS,
  RAIL_PIECE_HEIGHT,
  deriveStages,
  describeTool,
  estimateEta,
  eventsSince,
  findBlocks,
  formatReset,
  formatDuration,
  headline,
  LOOK_WORDS,
  lookRows,
  isMainLoop,
  isTestCommand,
  logWork,
  mergeMarks,
  signalAnswer,
  behindEndNoticeText,
  endedBehindSteps,
  nextBehindMemory,
  quietOpenSteps,
  rematchAll,
  reviewLookLine,
  reviewNoticeText,
  reviewStepsOf,
  backgroundSteps,
  doingWord,
  proofView,
  mergeTests,
  nextAction,
  parsePlans,
  parseTestOutput,
  permissionWaitOf,
  pickPlan,
  planPromptFill,
  recordStepTimes,
  runFor,
  definedFromCatalog,
  extractMarked,
  parseCatalog,
  recordFunctions,
  stepFunctionView,
  firstClause,
  functionBullet,
  usedNames,
  isParenCallPath,
  writtenCode,
  archivedAtOf,
  nextStarted,
  statusWords,
  titleOf,
  returnLine,
  originLine,
  planLineage,
  lineageText,
  leadArchived,
  leadBehind,
  leadKept,
  leadPlanOver,
  leadPlanSlug,
  leadSessions,
  leadTrue,
  leadRealRows,
  leadTemp,
  leadTempNow,
  leadUnknown,
  leadAtWork,
  isPlanNow,
  parseLeadSeen,
  type LeadSeen,
  suggestNext,
  summarizeAway,
  usageAlerts,
  heardUsage,
  isUsageToShare,
  sharedUsageOf,
  usageAge,
  usageToShow,
  type SharedUsage,
  type UsageHeard,
  usageLine,
  contextLine,
  estimateFromDurations,
  stepDurationsFromSignals,
  pickerPlans,
  pickerOptions,
  progressNotes,
  staleStepsOf,
  stepNowLine,
  addedSplitOf,
  splitWords,
  currentPlanOf,
  createdAtOf,
  createdTimes,
  viewSlugOf,
  hasMovedPlan,
  freshPlanOf,
  withWorkStatus,
  hasOthers,
  knownSessions,
  otherRows,
  othersAtWork,
  ownSignals,
  nowBarOf,
  nowDotSvg,
  NOW_DOT_PX,
  SPLIT_RULE,
  staleNoticeText,
  needsReread,
  rangeHint,
  applyDone,
  applyJobEvent,
  doneLine,
  findJob,
  jobEndOf,
  jobStartOf,
  newlyDone,
  nowBlock,
  nowLine,
  progressOf,
  tailOf,
  isMirrorAskDue,
  mirrorLineText,
  askModeView,
  askSwitchSaid,
  askSwitchView,
  parseVariants,
  variantsView,
  variantsProgress,
  gearCatalog,
  gearCommand,
  gearMatch,
  gearRows,
  gearRunArgv,
  hintLine,
  hintNote,
  argChoices,
  confirmLines,
  confirmStop,
  cutLine,
  gearConfirmArgv,
  gearLaunchArgv,
  gearPaste,
  gearResumeArgv,
  isGearName,
  FLOW_COLOR,
  MIRROR_ACTS_RUNS,
  RUN_KEEP_MS,
  failedOf,
  flowFrame,
  flowLineOf,
  flowLines,
  flowMoves,
  flowNowLine,
  flowStates,
  freshRuns,
  gearActsOf,
  gearDropArgv,
  gearFlowOf,
  gearFoldLine,
  gearRemoveArgv,
  gearRunOf,
  gearRunRows,
  gearOutLines,
  gearSaid,
  gearSetConfirmArgv,
  gearSwitchOf,
  gearUsers,
  goOnLines,
  parseRunSteps,
  removeAsk,
  stopOfRun,
  waitNoticeLines,
  waitRows,
  outwardSteps,
  parseAsk,
  runPlan,
  runView,
  stopLines,
  lastTurns,
  lightDue,
  lightMessages,
  lightNote,
  lightWay,
  wasCleared,
  parseClearKept,
  clearKeptOf,
  jobsBrief,
  afterClearBrief,
  afterClearPrompt,
  listToolOf,
  repinBrief,
  repinOf,
  repinOpen,
  isListClosed,
  WRAP_TOOL,
  keepTalk,
  keepVisual,
  talkWith,
  visualOf,
  visualsToShow,
  visualBrief,
  hasVisuals,
  NO_GALLERY_WIRE,
  GALLERY_COMMAND,
  GALLERY_DIR,
  GALLERY_TITLE,
  galleryKey,
  galleryItemsOf,
  galleryMark,
  galleryPublishFiles,
  galleryPage,
  galleryPageFile,
  ARTIFACT_TOOL,
  PUBLISH_TOOL,
  ARTIFACT_GET_TOOL,
  ARTIFACT_LIST_TOOL,
  artifactSaid,
  galleryPublishInput,
  galleryPublishOutcome,
  galleryPublishedOf,
  galleryGetInput,
  galleryListInput,
  galleryFoundIn,
  galleryPrompt,
  galleryCanPublish,
  galleryRehomed,
  galleryUnpublished,
  saysNoTool,
  isToolRefusal,
  galleryRoll,
  galleryRowsShown,
  parseShelf,
  publishedName,
  shelfCount,
  shelfDue,
  shelfNamed,
  shelfPublished,
  shelfStored,
  shelfTrimmed,
  shelfWith,
  toolAnswerText,
  GALLERY_SETTLE_MS,
  galleryOpenInput,
  galleryOpenOutcome,
  galleryShowInput,
  galleryCanOpen,
  galleryControl,
  galleryWire,
  takeGalleryWire,
  MIRROR_ACTS_GALLERY,
  MIRROR_ACTS_SWITCHES,
  MIRROR_ACTS_REVIEW,
  reviewModeOf,
  reviewModeRow,
  reviewSaveArgv,
  REVIEW_BOXES_FILE,
  REVIEW_FLOW_FILE,
  REVIEW_PLAY_MS,
  REVIEW_SHORT,
  REVIEW_SVG_LIMIT,
  REVIEW_TRACE_FILE,
  reviewCountLine,
  reviewDataOf,
  reviewIdsOf,
  reviewLogCard,
  reviewMissingLine,
  reviewMove,
  reviewNoneOf,
  reviewPaint,
  reviewSummary,
  reviewView,
  reviewWire,
  reviewWireMark,
  takeReviewWire,
  DEFAULT_FOLDS,
  FOLD_TITLE,
  foldFits,
  foldOf,
  foldSummary,
  foldToggled,
  takeVersionWire,
  variantsAct,
  variantsArgs,
  versionWire,
  talkPage,
  storedTalkPage,
  typedBy,
  isEchoOf,
  isTalkOutput,
  swapOutput,
  NO_TALK,
  TALK_COMMAND,
  TALK_STORED,
  agentJobs,
  flightOf,
  jobsEndedByFlight,
  jobsEndedByTabs,
  agentsEndedByFlight,
  tabsOf,
  stillRunning,
  paneSections,
  parseLight,
  moveLight,
  lightFromSettings,
  lightSaveArgv,
  lightLabel,
  lightSaidParts,
  lightBarSvg,
  LIGHT_STEP,
  NO_PLACE,
  branchOfHead,
  gitDirOf,
  parseBranches,
  shortPath,
  switchNote,
  recordTail,
  resumeBrief,
  DEFAULT_LIGHT,
  parseAskMode,
  parseGears,
  pluginRoot,
  submitWithGear,
  usedGear,
  MIRROR_ACTS,
  MIRROR_ACTS_COMPACT,
  MIRROR_ACTS_LANG,
  MIRROR_ACTS_MIN,
  MIRROR_ACTS_ORDER,
  COMPACT_ROW,
  COMPACT_STEP,
  actLabel,
  compactBeforeClear,
  compactEnvValue,
  compactOf,
  compactRowOf,
  compactSaveArgv,
  compactStep,
  compactWishFromSettings,
  parseCompact,
  fromMirrorLine,
  isActText,
  parseAct,
  wireTail,
  checkWord,
  formsLine,
  parseWords,
  wordLine,
  wordsAddArgv,
  wordsCommand,
  wordsFold,
  wordsFormKind,
  wordsRemoveArgv,
  wordsRemoveCommand,
  wordsSaid,
  proofStepOf,
  pxOfCells,
  reviewBoxSource,
  reviewHeightOf,
  reviewNodeTop,
  stepBoxTries,
  stepCardLines,
  stepFrameOf,
  isBoxPicture,
  proofPictureOf,
  photoOpeners,
  proofPicturesWithin,
  stepBoxRows,
  stepBoxSource,
  WHEEL_SOURCE_LIMIT,
  wheelBoxFit,
  wheelPictureFit,
  wheelRoomOf,
} from './model'
import type { StepBoxStep } from './model'
import { APPLIED_LINE, LIVE_IMPORT_KEY, LIVE_ON_NOTE, applyOutcome, importPlan, isLiveRoot, liveArgv, liveRow, liveStoreDir, parseLive, storeFileOf } from './model'
import type { LiveState } from './model'
import { drawOutcome, failureLine, isPassDue, openAnswer, planForPane, planStamp, sameValue } from './model'
import type { PaneDraws } from './model'
import { LEAD_COLOR, leadAllLine, leadAllPressed, leadBoxPressed, leadFoldLabel, leadFoldRows, leadLedgerEnd, leadMoves, leadPieces, leadRows, leadSeenKept, leadSettle, leadView, leadWire, leadWorkers, linesOfPx, svgPx } from './model'
import { lineWords, moveName, orderFoldLine, parseOrderCard } from './order'
import { forgetOrderNote, keepCaller, orderNow, refreshOrder, registerOrder, setOrderMode, setOrderNames, stopInOrder, submitInOrder } from './order-run'
import { SCV_OFF_ANSWER, isScvOn, powerWire, scvSwitchSaid, scvSwitchView, takePower } from './power'
import { beginTurn, forgetOffTurns, hasOffTurns, holdPower, isHeldAs, isMessageOut, isScvQuiet, isTurnOff, messageIn, offerTools, powerNow, readPower, setPower } from './power-run'
import type { AskMode, BranchNow, ClearKept, CompactState, Talk, Visual, Gallery, GalleryItem, GalleryOpened, GalleryPublished, GalleryRow, GalleryShelf, GalleryWire, ReviewMode, ReviewData, ReviewWire, FoldFacts, FoldId, Folds, VersionWire, ConfirmStop, Flight, FlowEnd, FlowScene, GearRunRow, IconName, JobEnd, JumpTarget, LaneFocus, LightSettings, PaneSection, Place, RunPlan, StepFunctionView, TabSeen, TagTone, WordDraft } from './model'

const PANE = 'scv-dashboard'
const TITLE = 'SCV'
const REFRESH_MS = 3000
// A working session sends a changed state no sooner than this after its last send; an unchanged one is not sent.
// Each send is a row in the viewer's app (the app draws one per delivery from another computer, consumed or not).
const MIRROR_GAP_MS = 10_000
const MIRROR_MISSES = 3

// Writes a value of the pane's state only when the change gives another one: each write draws the pane again, and a
// refresh reads mostly what it read three seconds before. (The atom stays named at the read and at the write: the
// engine lists a module's values from its source.)
const put = async <T,>(was: T, change: (value: T) => T, write: (change: (value: T) => T) => Promise<T>): Promise<T> => (sameValue(was, change(was)) ? was : write(change))

const snapshot = atom({ plugin: 'scv-dashboard', key: 'snapshot' } as const, { plans: [], cwd: '', root: '' } as Snapshot)
const chosen = atom({ plugin: 'scv-dashboard', key: 'chosen' } as const, null as string | null)
// The plan the working session has in view, for a viewer that has not picked one itself.
const hostInView = atom({ plugin: 'scv-dashboard', key: 'host-in-view' } as const, null as string | null)

// The ids this session has had: its id changes when its conversation is cleared, and this module lives on.
const ownIds: string[] = []
// What tells this session's step signals from another session's: its ids, and the sessions the host knows (read only
// while another session's signal is there). A viewer session gets the working session's.
type SessionsSeen = { own: string[]; known: KnownSession[] }
const sessionsSeen = atom({ plugin: 'scv-dashboard', key: 'sessions-seen' } as const, { own: [], known: [] } as SessionsSeen)
const KNOWN_GAP_MS = 30_000
// The lead ledger's text (scv/journal/.lead-ledger, written by SCV core's lead.sh): which workers a lead session
// started, what it passed to which of them, and which are over. Read at every refresh; '' where there is none.
const leadLedger = atom({ plugin: 'scv-dashboard', key: 'lead-ledger' } as const, '' as string)
// The plans it names that stand in the archive, as its rows write them.
const leadArchivedPlans = atom({ plugin: 'scv-dashboard', key: 'lead-archived' } as const, [] as string[])
// what the app says is at work now: it tells a box at work from one at rest
const leadSeenNow = atom({ plugin: 'scv-dashboard', key: 'lead-seen' } as const, null as LeadSeen | null)
const setLeadSeen = async ($: Api, next: LeadSeen | null) => put(await read($, leadSeenNow), () => next, change => update($, leadSeenNow, change))
const setLeadArchived = async ($: Api, names: string[]) => put(await read($, leadArchivedPlans), () => names, change => update($, leadArchivedPlans, change))
// Only the ledger's end is kept, with the launch of every agent it names (leadLedgerEnd): the rows of the workers at
// work now are its newest ones.
const LEAD_LEDGER_KEEP = 65_536
const knownRead = { at: 0, list: [] as KnownSession[] }
const expanded = atom({ plugin: 'scv-dashboard', key: 'expanded' } as const, { steps: false, tests: false, blocks: true } as Expanded)
const runs = atom({ plugin: 'scv-dashboard', key: 'runs' } as const, [])
const waiting = atom({ plugin: 'scv-dashboard', key: 'waiting' } as const, null as string | null)
// The work turns left running (a command in the background, a watch, a terminal tab's command) until its end is heard.
const jobs = atom({ plugin: 'scv-dashboard', key: 'jobs' } as const, { jobs: [], extra: 0 } as JobBoard)
// What finished lately: a job that ended, a task of the task list that was completed.
const doneLog = atom({ plugin: 'scv-dashboard', key: 'doneLog' } as const, [] as DoneEntry[])
const live = atom({ plugin: 'scv-dashboard', key: 'live' } as const, { isWorking: false, turnStartedAt: 0, tool: null } as Live)
const tasks = atom({ plugin: 'scv-dashboard', key: 'tasks' } as const, [])
const history = atom({ plugin: 'scv-dashboard', key: 'history' } as const, [])
const now = atom({ plugin: 'scv-dashboard', key: 'now' } as const, 0)
const note = atom({ plugin: 'scv-dashboard', key: 'note' } as const, null as string | null)
// What the ask-mode and gear cards say after a press.
const paneNote = atom({ plugin: 'scv-dashboard', key: 'paneNote' } as const, null as string | null)
// What the two switches (ask at every decision · build drafts and pick) say after a press. Its own value: it is shown
// inside their card, never in the gears card, where the pane note sits.
const toggleNote = atom({ plugin: 'scv-dashboard', key: 'toggleNote' } as const, null as string | null)
// The gears run from the pane itself, by gear name: each one's run (under way or ended), the block open under it
// (values to set, or the question before a gear that reaches outside), and what SCV said each gear needs set.
const gearRuns = atom({ plugin: 'scv-dashboard', key: 'gearRuns' } as const, {} as Record<string, GearRun>)
const gearForms = atom({ plugin: 'scv-dashboard', key: 'gearForms' } as const, {} as Record<string, GearForm>)
const gearAsks = atom({ plugin: 'scv-dashboard', key: 'gearAsks' } as const, { index: null, byName: {} } as GearAsks)
// The fold of the cards under '더 보기' is kept across sessions, by this key in the mod's store.
const MORE_KEY = 'scv-dashboard:more'
// The switch of the moving flow (step pictures that move) is kept across sessions too; absent, it is on.
const MOTION_KEY = 'scv-dashboard:motion'
const motion = atom({ plugin: 'scv-dashboard', key: 'motion' } as const, true)
// A run from the pane that took this long is a long one: its end is announced.
const GEAR_RUN_MS = 30_000
// The gear that fits what is being typed (its name), and the one the person turned down for this text.
const gearHint = atom({ plugin: 'scv-dashboard', key: 'gearHint' } as const, null as string | null)
const gearDismissed = atom({ plugin: 'scv-dashboard', key: 'gearDismissed' } as const, null as string | null)
// The gear card: which gear's line is open, whether all are listed, and the gears used lately (newest first).
const gearOpen = atom({ plugin: 'scv-dashboard', key: 'gearOpen' } as const, null as string | null)
const gearsAll = atom({ plugin: 'scv-dashboard', key: 'gearsAll' } as const, false)
const gearRecent = atom({ plugin: 'scv-dashboard', key: 'gearRecent' } as const, [] as string[])
// The gear card as the person left it in this session: folded to its title line or not (unfolded at first), and
// the gear asked about before it is removed. A viewer session keeps its own, and sends nothing for it.
const NO_GEARS_VIEW: GearsView = { isFolded: false, asking: null, refusal: null }
const gearsView = atom({ plugin: 'scv-dashboard', key: 'gearsView' } as const, NO_GEARS_VIEW)
// The beat of a gear's flow while one of its teeth runs: it goes up twice a second while such a row is on screen
// (and the moving flow is switched on), and stands still otherwise — so a pane with nothing running redraws no more.
const flowTick = atom({ plugin: 'scv-dashboard', key: 'flowTick' } as const, 0)
const FLOW_TICK_MS = 500
// The agent card's signs: at work and finished well, waiting, failed, stopped.
const AGENT_COLOR = { working: '#3fb950', done: '#3fb950', idle: '#8b949e', failed: '#f85149', stopped: '#d29922' } as const
const flowTimer = { cancel: null as (() => void) | null }
// Each gear's `flow:` line as last read, kept while the gear index reads the same (the open gear's is read anew
// each time), and the sub-commands of the installed SCV's gear script, read once per install folder.
const flowsKept = { index: null as string | null, cwd: '', flows: {} as Record<string, string> }
const actsKept = { core: null as string | null, acts: [] as string[] }
const recentKey = (project: string) => `scv-dashboard:gear-recent:${project}`
// The gear whose line this session really drew above the prompt box: only then is a sent text given its line
// (a surface that draws no such band must not have its text changed by a hint nobody saw).
const drawnHint = { name: null as string | null }

// A long conversation made light: the switch and its mark (kept across sessions), what the last pass came to, and
// the pass under way (pending: this mod asked for it; kind: how a compaction was answered; lastAt: when the last one
// ended; isClearing: the clear command of this mod is out; isCleared: a clear was seen while it was).
const light = atom({ plugin: 'scv-dashboard', key: 'light' } as const, DEFAULT_LIGHT as LightSettings)
const lightSaid = atom({ plugin: 'scv-dashboard', key: 'lightSaid' } as const, null as string | null)
// The last exchanges of the main conversation, whole: shown again to the person right after a clear of this mod's.
// talkRun.typed: what the turn now running began with (null between turns).
// shownTalk: the page of them the conversation shows now, in the output row of this mod's own command.
// storedTalk: the trimmed page the conversation stores for that row, which other screens and the model read.
// talkRow.isNext: that command's echo was just stored, so the output row comes next.
const talks = atom({ plugin: 'scv-dashboard', key: 'talks' } as const, [] as Talk[])
// turnVisuals: the pictures the turn now running drew with the drawing tool, in order — kept in the session's state, so
// reading the plugins again does not lose them. They join the turn's exchange when it ends.
const turnVisuals = atom({ plugin: 'scv-dashboard', key: 'turnVisuals' } as const, [] as Visual[])
// gallery: what the pane's gallery card draws of the project's galleries — how many things, the current page's
// address, a row for each gallery. The things themselves stay in the store. (Its key is another one than before the
// shelf: a value kept over a reload from the older shape is not read as this one.)
const gallery = atom({ plugin: 'scv-dashboard', key: 'galleryShown' } as const, NO_GALLERY_WIRE as GalleryWire)
// galleryFail: why the last publish of the gallery's page did not go up — null once one did.
const galleryFail = atom({ plugin: 'scv-dashboard', key: 'galleryFail' } as const, null as string | null)
// galleryOpenFail: why the app refused to show the gallery's page inside itself — null until it did. Once set, the
// card keeps its link for the rest of the session.
const galleryOpenFail = atom({ plugin: 'scv-dashboard', key: 'galleryOpenFail' } as const, null as string | null)
// galleryOpenTool: whether this session has the tool that shows a page inside the app. True until the session's
// tools say otherwise (a session reached from another device has none) — then the card draws its link from the start.
const galleryOpenTool = atom({ plugin: 'scv-dashboard', key: 'galleryOpenTool' } as const, true as boolean)
// The review card. flowReview: the flow picture and recorded runs of the plan in view, as read from its folder (null:
// the plan has none). reviewAt: the step in view, per plan — this session's own, never sent. reviewPlaying: the
// replay moves on by itself. hostReview: what the working session sent of its own, in a session that mirrors it.
const flowReview = atom({ plugin: 'scv-dashboard', key: 'review' } as const, null as (ReviewData & { plan: string }) | null)
const reviewAt = atom({ plugin: 'scv-dashboard', key: 'reviewAt' } as const, {} as Record<string, number>)
const reviewPlaying = atom({ plugin: 'scv-dashboard', key: 'reviewPlaying' } as const, false as boolean)
// leadDoneOpen: the boxes of the lead picture whose finished lines are shown (every other box folds them into one line at
// its foot). A version before kept true (every box) or false (none) here, and both are still read. This session's own,
// never sent: a session that mirrors another folds its own.
const leadDoneOpen = atom({ plugin: 'scv-dashboard', key: 'leadDoneOpen' } as const, [] as boolean | string[])
const hostReview = atom({ plugin: 'scv-dashboard', key: 'hostReview' } as const, null as ReviewWire | null)
// reviewNone: the plan in view that was read and found without a flow picture (null: it has one, or no plan).
// hostReviewNone: the plan the working session says that about, in a session that mirrors it.
const reviewNone = atom({ plugin: 'scv-dashboard', key: 'reviewNone' } as const, null as string | null)
const hostReviewNone = atom({ plugin: 'scv-dashboard', key: 'hostReviewNone' } as const, null as string | null)
// folds: which cards are folded — kept per project in the store, and this session's own (a viewer folds its own).
const folds = atom({ plugin: 'scv-dashboard', key: 'folds' } as const, DEFAULT_FOLDS as Folds)
const foldsKey = (project: string) => `scv-dashboard:folds:${project}`
// hostGallery: a viewer session's copy of what the working session said of its gallery (how many things, the address
// of the page that is up) — null when it said nothing (an older version).
const hostGallery = atom({ plugin: 'scv-dashboard', key: 'hostGallery' } as const, null as GalleryWire | null)
// hostVersion: a viewer session's copy of the working session's version row (its versions and what its update
// button is doing). The viewer's own versions stay in their own value: they are another install's.
const hostVersion = atom({ plugin: 'scv-dashboard', key: 'hostVersion' } as const, null as VersionWire | null)
const shownTalk = atom({ plugin: 'scv-dashboard', key: 'shownTalk' } as const, '' as string)
const storedTalk = atom({ plugin: 'scv-dashboard', key: 'storedTalk' } as const, '' as string)
const talkRun = { typed: null as string | null }
const talkRow = { isNext: false }
const LIGHT_KEY = 'scv-dashboard:light'
// The switch and its mark being written to the project's settings file: pending — writes asked for and not yet
// over; gen — goes up with each one, so a reading of the file begun before a write is not taken for the newest;
// tail — the writes in a row, each after the one before it.
const lightWrite = { pending: 0, gen: 0, tail: Promise.resolve() as Promise<unknown> }
const LIGHT_UNSAVED = '설정 파일에 저장하지 못함 — 다시 눌러 주세요'
// The pane's language (after 0.6.2). langPack: the saved table of a language the pane carries none for, as its
// project file reads (key: the project and language it was read for). langPick: the language row open — its list,
// or the box for another language's name. langNote: what the last pick came to. langTyped: the name being typed.
// langSaid: the step that says a text in the language, built once per language and saved table. langWrite: the
// writes of the setting, one after another.
const langPack = atom({ plugin: 'scv-dashboard', key: 'langPack' } as const, { key: '', text: null } as { key: string; text: string | null })
const langPick = atom({ plugin: 'scv-dashboard', key: 'langPick' } as const, null as 'list' | 'other' | null)
const langNote = atom({ plugin: 'scv-dashboard', key: 'langNote' } as const, null as string | null)
const langTyped = { name: '' }
const langSaid = { key: '\u0000', say: (text: string) => text }
const langWrite = { tail: Promise.resolve() as Promise<unknown> }
// Where the session works: the person's home folder (to write a folder as '~/…') and the branch checked out.
const place = atom({ plugin: 'scv-dashboard', key: 'place' } as const, NO_PLACE as Place)
// The branches to pick from, while the person has the branch line open; and what the last change came to.
const branchPick = atom({ plugin: 'scv-dashboard', key: 'branchPick' } as const, null as string[] | null)
const placeNote = atom({ plugin: 'scv-dashboard', key: 'placeNote' } as const, null as string | null)

// SCV's and the pane's versions (the ones running, and the newest released), and what the update button is doing.
const versions = atom({ plugin: 'scv-dashboard', key: 'versions' } as const, NO_VERSIONS as Versions)
const updateRun = atom({ plugin: 'scv-dashboard', key: 'updateRun' } as const, NO_UPDATE_RUN as UpdateRun)
// The fixed folder (updates reach every open session with no reload): what SCV's engine said of it, the line under
// its row, and whether its button is running.
const liveFolder = atom({ plugin: 'scv-dashboard', key: 'liveFolder' } as const, { state: 'none', note: null, isBusy: false } as { state: LiveState; note: string | null; isBusy: boolean })
// The mark of the newer release the person was last told of, kept across sessions: a release is announced once.
const NOTICE_KEY = 'scv-dashboard:versionNotice'
const lightRun = { pending: false, kind: 'summary' as 'records' | 'summary', lastAt: 0, isClearing: false, isCleared: false }
// The background work the engine named as in flight at the main conversation's stops, as this copy of the module
// heard it: what tells an end nobody heard, before a clear.
const flightRun = { seen: null as Flight | null }
// The terminal's own list of its tabs, which says whether a command runs in each; and what it answered when the
// main conversation's last turn ended (none: the board held no tab's command then, or there was no answer).
const TABS_TOOL = 'mcp__terminal__list_terminal_tabs'
const tabsRun = { seen: [] as TabSeen[] }
// What a clear of this mod's keeps for the conversation after it, by the folder the session runs in: the store
// outlasts the session, which goes on under another id (whether this session's state does is not known).
const clearKey = (cwd: string) => `scv-dashboard:clear:${cwd}`
// What the summarizer is told when the records cannot stand in (no conversation record in this project).
const LIGHT_INSTRUCTIONS =
  '진행 중인 SCV 계획과 그 단계, 사용자가 정한 것, 아직 남은 일, 바꾼 파일과 돌린 명령의 결과, 기록 파일(scv/conversations)의 자리를 남겨라. 사용자의 요청 문장은 그대로 남겨라.'

// The newest conversation record of the project (SCV writes one per conversation, a turn at a time), or null. Null too
// where SCV was off for a part of this conversation: what was said then is in no record, so none can stand in for it.
const newestRecord = async ($: Api, cwd: string) => {
  if (await hasOffTurns($)) return null
  const dir = `${cwd ? `${cwd}/` : ''}scv/conversations`
  const files = (await $.fs.list(dir).catch(() => []))
    .filter(one => one.kind === 'file' && one.name.endsWith('.md'))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
  const first = files[0]
  if (!first) return null
  const text = await readText($, `${dir}/${first.name}`)

  return text ? { path: `${dir}/${first.name}`, text } : null
}

const percentNow = async ($: Api) => {
  const usage = await $.session.usage().catch(() => undefined)

  return typeof usage?.context?.percent === 'number' ? usage.context.percent : null
}

// The clear this mod asked for was seen: the pass is over, and the pane says so with how full the conversation
// was and is. Called where the clear is first seen and again once the command returns (the figure is newer then).
const sayCleared = async ($: Api, before: number | null, at: number) => {
  const endedAt = await $.clock.now()
  const after = await percentNow($)
  lightRun.pending = false
  lightRun.lastAt = endedAt
  await update($, lightSaid, () => lightNote({ kind: 'cleared', before, after, ms: endedAt - at }))
}

// A conversation starts after a clear. When this mod kept values for it (its own clear, moments ago): the clear is
// taken as seen, the pane says so, and the work the turns left running comes back as the text to hand the new
// conversation — null when no work was left, and for a clear this mod kept nothing for (the person's own).
// The tool the task list was last made with, when it sends the whole list at once (the list is shown again with it
// after a clear). The module's own: a reload starts it over, and the next call of such a tool sets it again.
// isWrapped: the model called the app's wrap-up tool after the list last changed — the app then checked the list off.
const listRun = { tool: null as string | null, isWrapped: false }

const afterClear = async ($: Api): Promise<string | null> => {
  const key = clearKey(await $.session.cwd().catch(() => ''))
  const kept = parseClearKept(await $.store.get(key).catch(() => undefined), await $.clock.now())
  if (!kept) return null
  await $.store.delete(key).catch(() => undefined)
  lightRun.isCleared = lightRun.isClearing
  await sayCleared($, kept.before, kept.at)

  return afterClearBrief(jobsBrief(kept.board), repinBrief(kept.repin), visualBrief(kept.visuals))
}

// Asks the terminal for its tabs when the board holds a tab's command, as a turn of the main conversation ends —
// while the turn's own hook runs, where the mod's call is let through without a dialog. No such tool, a refusal or
// a failure: no tabs are known.
const readTabs = async ($: Api) => {
  const hasTab = !(await read($, mirror)) && (await read($, jobs)).jobs.some(job => job.kind === 'terminal')
  tabsRun.seen = hasTab ? tabsOf(await $.tool.call({ tool: TABS_TOOL } as never).catch(() => ({}))) : []
}

// The work still running, for the conversation after a clear: the board's jobs and the subagents, without the ones
// known to have ended — by the engine's in-flight list, and for a terminal tab's command by the terminal's tabs as
// read when the turn ended. The board itself is not changed.
const runningBoard = async ($: Api): Promise<JobBoard> => {
  const board = await read($, jobs)

  return stillRunning({ jobs: [...board.jobs, ...agentJobs(agentsAtWork(await read($, agents)))], extra: board.extra }, { flight: flightRun.seen, tabs: tabsRun.seen })
}

// Shows the last exchanges in the emptied conversation, for the person to read: the mod runs its own command, whose
// output row every surface draws (a notice row is stored, and the desktop app does not draw it), and that row is
// drawn with the page in place of its words. No hook of a mod answers a command the mod itself runs, so the row the
// engine stores holds its own line for an unanswered command: the session.append hook replaces those words with the
// trimmed page (one plain line, then each exchange's first and last part), which other screens and the model read. No turn starts. No exchange, a refusal or a failure: nothing is shown.
const showTalk = async ($: Api, page: string, stored: string) => {
  if (page === '') return
  await update($, shownTalk, () => page)
  await update($, storedTalk, () => stored)
  await $.command.run({ command: TALK_COMMAND }).catch(() => undefined)
}

// The store's key for this project's gallery: the project the session started in, so a shell left in a subfolder
// does not start a second gallery.
const galleryStoreKey = async ($: Api) => galleryKey((await read($, snapshot)).cwd || (await $.session.cwd().catch(() => '')))

// The project's folder: where the galleries' names and their page files come from.
const galleryRoot = async ($: Api) => (await read($, snapshot)).cwd || (await $.session.cwd().catch(() => ''))

// Where a gallery's name comes from: the project's folder name, and the person's clock at that moment.
const galleryWhere = async ($: Api, at: number) => ({ project: (await galleryRoot($)).split('/').filter(Boolean).pop() ?? '', offsetMinutes: offsetAt(at) })

const readShelf = async ($: Api, key: string): Promise<GalleryShelf> => parseShelf(await $.store.get(key).catch(() => null))

// What the card draws of a shelf, put before the pane when it differs from what the pane shows.
const showShelf = async ($: Api, shelf: GalleryShelf) => {
  const next = galleryWire(shelf)
  await put(await read($, gallery), () => next, change => update($, gallery, change))
}

// The project's galleries as the store holds them now, put before the pane (another session of the project may
// have added to them, and a cleared conversation may have lost the pane's own).
const syncGallery = async ($: Api): Promise<GalleryShelf> => {
  const kept = await readShelf($, await galleryStoreKey($))
  await showShelf($, kept)

  return kept
}

// One change of the stored galleries at a time: each reads the store as the one before it left it, so what a tool
// call gathered and what a publish that ended meanwhile learned never write over each other. What the
// store need not keep any more leaves with the same write (shelfTrimmed).
const shelfWrite: { tail: Promise<unknown> } = { tail: Promise.resolve() }
const changeShelf = ($: Api, change: (shelf: GalleryShelf) => GalleryShelf): Promise<GalleryShelf> => {
  const run = shelfWrite.tail.then(async () => {
    const key = await galleryStoreKey($)
    const was = await readShelf($, key)
    const next = shelfTrimmed(change(was))
    if (next !== was) await $.store.set(key, shelfStored(next)).catch(() => undefined)
    await showShelf($, next)

    return next
  })
  shelfWrite.tail = run.catch(() => undefined)

  return run
}

// Puts what a tool call made into the project's galleries. A file is measured first (the room for files is
// counted in bytes; one that is not there to measure counts for nothing). A gallery that is full is closed as it
// is, and the thing opens a new one.
const rememberGallery = async ($: Api, items: readonly GalleryItem[], at: number) => {
  if (items.length === 0) return
  const sized = await Promise.all(
    items.map(async (one): Promise<GalleryItem> => {
      if (one.kind === 'picture' || one.kind === 'link' || one.size !== undefined) return one
      const size = await $.fs.stat(one.path).then(
        found => (found.kind === 'file' ? found.size : null),
        () => null,
      )

      return size === null ? one : { ...one, size }
    }),
  )
  const where = await galleryWhere($, at)
  await changeShelf($, shelf => galleryRoll(shelf, sized, at, where))
}

// What a tool call made is gathered, and — where a page is up already — goes up by itself a moment later, so
// things made right after each other go up together. Not in a session that only mirrors another, nor with SCV off.
const gatherGallery = async ($: Api, items: readonly GalleryItem[], at: number) => {
  if (items.length === 0 || (await isScvQuiet($))) return
  await rememberGallery($, items, at).catch(() => undefined)
  if ((await read($, gallery)).rows.some(row => row.url !== null) && !(await read($, mirror)))
    void Promise.resolve($.clock.after(GALLERY_SETTLE_MS, () => void refreshGallery($, false).catch(() => undefined))).catch(() => undefined)
}

// A publish of a gallery's own page seen in a tool call — Claude's, when the mod asked it to publish: the gallery
// it belongs to keeps the address, the slug and the version the call answered with.
const sawGalleryPublish = async ($: Api, seen: NonNullable<ReturnType<typeof galleryPublishedOf>>) => {
  await changeShelf($, shelf => {
    const name = publishedName(shelf, seen)

    return name ? shelfPublished(shelf, name, seen.said, seen.title ? { title: seen.title } : {}) : shelf
  })
}

// How the mod publishes in this session. isDirect: it calls the publishing tool itself — until a call says the tool
// is not the mod's to call; from then on Claude is asked instead (a session's start tries the tool anew).
// canPublish: the session has the artifacts server at all (read from its tools; a session without it — a terminal
// — publishes nothing and asks nobody).
const galleryRoute = { isDirect: true, canPublish: true }

// A prompt sent once the hook that asked for it has ended. The engine refuses a prompt submitted inside a command's
// hook (the turn that runs the command would wait on itself), so it goes out from a timer; one that is refused is
// tried again, each time later, and given up after the last wait.
const ASK_LATER_WAITS_MS: readonly number[] = [0, 300, 1500]
const askLater = ($: Api, text: string, waits: readonly number[] = ASK_LATER_WAITS_MS) => {
  const [wait, ...rest] = waits
  if (wait === undefined) return
  void Promise.resolve($.clock.after(wait, () => void $.prompt.submit({ text }).catch(() => askLater($, text, rest)))).catch(() => undefined)
}

type ToolAnswer = { deny?: unknown; text?: unknown; result?: unknown; isError?: unknown }
// A call of an artifact tool by the mod itself: its answer, a throw (no tool of that name) turned into a refusal.
const callArtifact = ($: Api, input: Record<string, unknown>): Promise<ToolAnswer> =>
  $.tool.call(input as never).then(
    answer => (answer ?? {}) as ToolAnswer,
    thrown => ({ deny: String(thrown instanceof Error ? thrown.message : thrown) }),
  )

// How one run for a gallery ended: what the publishing tool answered, or asked — Claude was asked to publish it
// (isNew false: it had been asked for exactly this already, and is not asked twice).
type GalleryRunEnd = GalleryPublished | { kind: 'asked'; isNew: boolean }
const READ_FAILED = '올린 판을 읽지 못했습니다'
const whyNotUp = (ended: GalleryPublished): string | null => (ended.kind === 'up' || ended.kind === 'no-tool' ? null : ended.kind === 'failed' ? ended.why : READ_FAILED)

// Publishes one gallery's page (place: where it is on the shelf — its page file comes from that). The page is
// written into the project's own gallery folder (which keeps itself out of git) and sent with the publishing tool,
// called by the mod itself: no prompt, no turn of Claude's. A first publish goes up under the gallery's name; a
// later one names the page and its live version — a version that is no longer the live one is read once and the
// page sent once more. A page from before the tool changed (an address and nothing else) is looked up on the list
// of artifacts; one that is not there is left where it is, its address kept as a row, and the gallery goes up anew.
// Where the tool is not the mod's to call, Claude is asked with one prompt (canAsk; not while a turn runs) and the
// address is read from Claude's own call. What went up is marked in the store; what was gathered meanwhile stays
// unmarked, so it goes up next.
const publishOne = async ($: Api, place: 'now' | number, kept: Gallery, canAsk: boolean): Promise<GalleryRunEnd> => {
  const name = kept.name ?? GALLERY_TITLE
  const mark = galleryMark(kept)
  const sizes: Record<string, number | null> = {}
  for (const one of kept.items)
    if (one.kind !== 'picture' && one.kind !== 'link')
      sizes[one.path] = await $.fs.stat(one.path).then(
        found => (found.kind === 'file' ? found.size : null),
        () => null,
      )
  const publish = galleryPublishFiles(kept, sizes)
  const at = await $.clock.now()
  const root = await galleryRoot($)
  const under = (path: string) => `${root ? `${root}/` : ''}${path}`
  const pagePath = under(galleryPageFile(place))
  await $.fs.write(under(`${GALLERY_DIR}/.gitignore`), '*\n')
  await $.fs.write(pagePath, galleryPage(kept, publish, at, offsetAt(at)))
  const inputOf = (one: Gallery) => galleryPublishInput(pagePath, publish.files, one)
  const fail = async (ended: GalleryPublished): Promise<GalleryPublished> => {
    await update($, galleryFail, () => whyNotUp(ended))

    return ended
  }
  const ask = async (one: Gallery): Promise<GalleryRunEnd> => {
    if (!canAsk) return { kind: 'no-tool' }
    if (kept.asked === mark) return { kind: 'asked', isNew: false }
    await changeShelf($, shelf => shelfWith(shelf, name, gallery => ({ ...gallery, asked: mark })))
    askLater($, galleryPrompt(inputOf(one)))

    return { kind: 'asked', isNew: true }
  }
  // the address left behind: it stays on the shelf as a row, and the gallery goes up as a new page
  const leaveAddress = async (): Promise<Gallery> => {
    await changeShelf($, shelf => galleryRehomed(shelf, name))

    return galleryUnpublished(kept)
  }
  // the version that is up, read from the tool; null when it could not be read
  const liveVersion = async (slug: string): Promise<string | null> => {
    const got = await callArtifact($, galleryGetInput(slug))
    if (saysNoTool(got)) galleryRoute.isDirect = false

    return isToolRefusal(got) ? null : (artifactSaid(toolAnswerText(got)).version ?? null)
  }

  let sent = kept
  if (kept.url && !kept.slug) {
    // a page from before the tool changed: found on the list by its address, it keeps that address
    const listed = galleryRoute.isDirect ? await callArtifact($, galleryListInput()) : null
    if (listed && saysNoTool(listed)) galleryRoute.isDirect = false
    if (listed && galleryRoute.isDirect && isToolRefusal(listed)) return fail({ kind: 'failed', why: READ_FAILED })
    const found = listed && galleryRoute.isDirect ? galleryFoundIn(toolAnswerText(listed), kept.url) : null
    if (found) {
      const known = { slug: found.slug, ...(found.version ? { version: found.version } : {}), upName: found.title ?? GALLERY_TITLE }
      await changeShelf($, shelf => shelfWith(shelf, name, gallery => ({ ...gallery, ...known })))
      sent = { ...kept, ...known }
    } else sent = await leaveAddress()
  }
  if (!galleryRoute.isDirect) return ask(sent)
  if (sent.slug && !sent.version) {
    const version = await liveVersion(sent.slug)
    if (!galleryRoute.isDirect) return ask(sent)
    if (!version) return fail({ kind: 'failed', why: READ_FAILED })
    sent = { ...sent, version }
  }
  const send = (one: Gallery): Promise<GalleryPublished> => callArtifact($, inputOf(one)).then(galleryPublishOutcome)
  let ended = await send(sent)
  if (ended.kind === 'conflict' && sent.slug) {
    const version = await liveVersion(sent.slug)
    if (version) {
      sent = { ...sent, version }
      ended = await send(sent)
    }
  }
  if (ended.kind === 'no-tool') {
    galleryRoute.isDirect = false

    return ask(sent)
  }
  if (ended.kind === 'up') {
    const said = ended.said
    const title = inputOf(sent).title
    await changeShelf($, shelf => shelfPublished(shelf, name, said, { mark, ...(typeof title === 'string' ? { title } : {}) }))
  }

  return fail(ended)
}

// One publish of the galleries' pages at a time; again: something asked for another while one was going up.
const galleryRun = { busy: false, again: false }

// Publishes every gallery whose page is due, oldest first, one publish at a time: asked again while one goes up,
// the pages go up once more after it if they then miss something. isTurnEnd false (a moment after something was
// gathered, the turn still going): only pages that are up already, and Claude is asked nothing. 'busy' answers the
// one that asked meanwhile; null: nothing was due. The answer is the last gallery's — the current one's.
const runGallery = async ($: Api, isTurnEnd: boolean, isAsked = false): Promise<GalleryRunEnd | 'busy' | null> => {
  if (galleryRun.busy) {
    galleryRun.again = true

    return 'busy'
  }
  galleryRun.busy = true
  try {
    const pass = async (isForced: boolean): Promise<GalleryRunEnd | null> => {
      const at = await $.clock.now()
      const where = await galleryWhere($, at)
      // a gallery from before names is named before it goes up: its page goes up under that name
      const shelf = await changeShelf($, was => (was.now.name || was.now.items.length === 0 ? was : shelfNamed(was, at, where)))
      const due = shelfDue(shelf, isTurnEnd)
      // the person's own ask (the command, the button) sends the current gallery's page even when nothing is new
      const all = isForced && shelf.now.items.length > 0 && !due.some(one => one.place === 'now') ? [...due, { place: 'now' as const, gallery: shelf.now }] : due
      let last: GalleryRunEnd | null = null
      for (const one of all) last = await publishOne($, one.place, one.gallery, isTurnEnd)

      return last
    }
    const rest = async (ended: GalleryRunEnd | null): Promise<GalleryRunEnd | null> => {
      if (ended?.kind !== 'up' || !galleryRun.again) return ended
      galleryRun.again = false

      return rest((await pass(false)) ?? ended)
    }

    return await rest(await pass(isAsked))
  } finally {
    galleryRun.busy = false
    galleryRun.again = false
  }
}

// Opens the gallery — the command, or a press in the card while no page is up: the page is written and published,
// by the mod itself. Nothing is written or published with nothing gathered. The answer is the one line shown.
const openGallery = async ($: Api): Promise<string> => {
  const kept = await syncGallery($)
  const count = shelfCount(kept)
  if (count === 0) return '아직 모인 자료가 없습니다 — Claude 가 그림을 그리거나 영상 · 소리 · 그림 파일을 보내면 여기에 모입니다.'
  if (!galleryRoute.canPublish) return '이 세션에는 아티팩트를 올리는 도구가 없습니다.'
  const ended = await runGallery($, true, true)
  if (ended === 'busy') return '이미 올리는 중입니다.'
  // the current gallery holds nothing (everything is in closed ones): there is nothing to send
  if (ended === null) return '아직 모인 자료가 없습니다 — Claude 가 그림을 그리거나 영상 · 소리 · 그림 파일을 보내면 여기에 모입니다.'
  if (ended.kind === 'asked' || ended.kind === 'no-tool') return `갤러리 페이지를 Claude 에게 올려 달라고 했습니다(자료 ${count}개).`

  return ended.kind === 'up' ? `갤러리 페이지를 올렸습니다(자료 ${count}개) — ${ended.said.url}` : `갤러리 페이지를 올리지 못했습니다 — ${whyNotUp(ended) ?? READ_FAILED}`
}

// A gallery's page goes up by itself: a moment after something was gathered — only a page that is up already — and
// when a turn ends, where a first publish goes up too (a page starts private to its owner) and a publish that
// failed is tried once more. Nothing in a session that has no artifacts server, nor with SCV off.
const refreshGallery = async ($: Api, isTurnEnd: boolean) => {
  if (!galleryRoute.canPublish || (await isScvQuiet($))) return
  // Claude is asked only when a turn ends: while one runs, a session that cannot publish itself waits for its end
  if (!isTurnEnd && !galleryRoute.isDirect) return
  if (shelfDue(await syncGallery($), isTurnEnd).length > 0) await runGallery($, isTurnEnd)
}

// Reads from the session's tools whether a page can be shown inside the app, and keeps the answer for the card:
// at the session's start and when a turn ends (the tools of a session reached from another device change after
// its start). A list that could not be read changes nothing. A call that was refused for want of the tool counts
// for more than the list: until the session starts again the card stays a link, so the two never take turns.
// The same list says whether the session can publish at all.
const galleryToolSeen = { isMissing: false }
const checkGalleryTool = async ($: Api) => {
  const names = await Promise.resolve($.tool.list()).then(
    list => (Array.isArray(list) ? list.map(one => one.name) : []),
    () => [] as string[],
  )
  galleryRoute.canPublish = galleryCanPublish(names)
  const can = galleryCanOpen(names) && !galleryToolSeen.isMissing
  if (names.length > 0 && can !== (await read($, galleryOpenTool))) await update($, galleryOpenTool, () => can)
}

// A failure kept from before an update that only said the session has no such tool is not one to show: a reload
// keeps the session's values, so at the session's start that line is dropped and the card stays a link — a real
// call said the tool is missing, which counts for more than the list.
const dropKeptMissingTool = async ($: Api) => {
  const kept = await read($, galleryOpenFail)
  if (kept === null || galleryOpenOutcome({ deny: kept }).kind !== 'missing') return
  galleryToolSeen.isMissing = true
  await update($, galleryOpenTool, () => false)
  await update($, galleryOpenFail, () => null)
}

// Shows the gallery's page inside the app: the tool's open action, then the pane that shows artifacts. A refusal (denied, thrown, or an error
// answer) is remembered with its reason, so the card turns into a link; an open that went through clears it. A
// session without the tool is not a failure to tell the person of: the card turns into its link and says nothing.
const openGalleryInApp = async ($: Api, url: string): Promise<GalleryOpened> => {
  const ended = await $.tool.call(galleryOpenInput(url) as never).then(
    answer => galleryOpenOutcome(answer as never),
    thrown => galleryOpenOutcome({ deny: String(thrown instanceof Error ? thrown.message : thrown) }),
  )
  if (ended.kind === 'missing') {
    galleryToolSeen.isMissing = true
    await update($, galleryOpenTool, () => false)
  }
  await update($, galleryOpenFail, () => (ended.kind === 'failed' ? ended.why : null))
  // the pane that shows it, brought into view; a refusal of this one (an app without the tool) is not a failed open
  if (ended.kind === 'opened') await Promise.resolve($.tool.call(galleryShowInput() as never)).catch(() => undefined)

  return ended
}

// A press of the gallery card's button on the working session: with a page up, the page is shown inside the app;
// with none, it is published as the command does (its line as a toast) and, on the desktop, shown right after.
// Only the desktop opens: any other surface draws a link, and an open there would show the page on this computer.
const pressGallery = async ($: Api, surface: string) => {
  const up = (await syncGallery($)).now.url
  if (up) {
    await openGalleryInApp($, up)

    return
  }
  await Promise.resolve($.ui.toast((await sayOf($))(await openGallery($)))).catch(() => undefined)
  const url = (await read($, gallery)).url
  if (surface === 'desktop' && url) await openGalleryInApp($, url)
}

// Clears the conversation as the person's /clear would. The last exchanges, read before it, are shown again in the
// emptied conversation once the clear was seen. What the new conversation and the pane's line need goes to
// the store first. True only when a clear was really seen — the command having returned is no proof, and a command
// that was refused, failed or changed nothing is false (the caller then goes the other way).
const clearNow = async ($: Api, before: number | null, at: number, recordPath: string | null): Promise<boolean> => {
  const key = clearKey(await $.session.cwd().catch(() => ''))
  const idBefore = await $.session.id().catch(() => null)
  const remembered = await read($, talks)
  const page = talkPage(remembered, recordPath)
  const stored = storedTalkPage(remembered)
  const board = await runningBoard($)
  const repin = repinOf(await read($, tasks), listRun.tool, isListClosed(listRun.isWrapped, board))
  const pictures = visualsToShow(remembered)
  const hasPictures = hasVisuals(pictures)
  const kept: ClearKept = clearKeptOf({ before, at, board, repin, pictures })
  await $.store.set(key, kept).catch(() => undefined)
  lightRun.isClearing = true
  lightRun.isCleared = false
  await $.command.run({ command: 'clear' }).catch(() => undefined)
  const isCleared = wasCleared({ isEndSeen: lightRun.isCleared, idBefore, idAfter: await $.session.id().catch(() => null) })
  lightRun.isClearing = false
  lightRun.isCleared = false
  await $.store.delete(key).catch(() => undefined)
  if (isCleared) await sayCleared($, before, at)
  if (isCleared) await showTalk($, page, stored)
  // The list from before the clear is shown again by the model, in a turn this prompt starts (the app draws the list
  // only for a call the model makes in a turn). In that turn the model goes on with the steps that were left. Not awaited: the call resolves when that turn starts, and this runs
  // while the turn before it is still ending.
  // Pictures drawn before the clear are drawn again in that same turn, after the list; with pictures and no list the
  // prompt asks for the pictures alone.
  if (isCleared && (repin || hasPictures))
    void $.prompt.submit({ text: afterClearPrompt(repinOpen(repin), hasPictures, Boolean(repin)) }).catch(() => undefined)

  return isCleared
}

// When a turn ends: at or over the mark the conversation is made light. With a conversation record in the project
// it is cleared (the new conversation starts from the record's end, which SCV's own session-start hook carries).
// When the clear does not happen, or there is no record, the mod runs the compact command as the person would (a
// compaction this mod raised itself would skip its own hook), and the session.compact hook below answers it from
// SCV's own record — no model; with no record the engine's summary runs. Never while a turn runs, nor with SCV off.
const maybeLighten = async ($: Api) => {
  if (lightRun.pending || (await read($, mirror)) || (await isScvQuiet($))) return
  const before = await percentNow($)
  const at = await $.clock.now()
  const isDue = lightDue(await read($, light), before, (await read($, live)).isWorking, lightRun.lastAt, at)
  const record = isDue ? await newestRecord($, (await read($, snapshot)).cwd).catch(() => null) : null
  const way = lightWay(isDue, recordTail(record?.text) !== '')
  if (way === 'none') return
  lightRun.pending = true
  const isClearFailed = way === 'clear' && !(await clearNow($, before, at, record?.path ?? null))
  if (way === 'clear' && !isClearFailed) return void (await refresh($).catch(() => undefined))
  lightRun.kind = 'summary'
  const ran = await $.command
    .run({ command: 'compact', args: LIGHT_INSTRUCTIONS })
    .then(() => true)
    .catch(() => false)
  const stood = ran || (await $.session.compact({ instructions: LIGHT_INSTRUCTIONS }).then(done => 'messages' in done && !!done.messages).catch(() => false))
  const endedAt = await $.clock.now()
  lightRun.pending = false
  lightRun.lastAt = endedAt
  const after = stood ? await percentNow($) : null
  await update($, lightSaid, () => lightNote({ kind: stood ? lightRun.kind : 'skipped', before, after, ms: endedAt - at, isClearFailed }))
  await refresh($).catch(() => undefined)
}

// One more use of a gear: to the front of the lately-used list, kept per project across sessions.
const noteGearUse = async ($: Api, name: string) => {
  const list = await update($, gearRecent, recent => usedGear(recent, name))
  const project = (await read($, snapshot)).cwd
  await $.store.set(recentKey(project), list).catch(() => undefined)
}

// The gear that fits the prompt box's text as it stands, if one does. An emptied box forgets a turned-down gear.
const fitGear = async ($: Api, text: string) => {
  if ((await read($, mirror)) || !isScvOn(await powerNow($))) return
  const fit = gearMatch(text, parseGears((await read($, snapshot)).gearsText))
  if (text.trim() === '' && (await read($, gearDismissed)) !== null) await update($, gearDismissed, () => null)
  const name = fit?.gear.name ?? null
  if ((await read($, gearHint)) !== name) await update($, gearHint, () => name)
}
const focusStep = atom({ plugin: 'scv-dashboard', key: 'focusStep' } as const, null as number | null)
// A step of the other of two jobs, pressed in its column: the detail under the flow shows it instead of the plan's own step.
const focusLane = atom({ plugin: 'scv-dashboard', key: 'focusLane' } as const, null as LaneFocus | null)
// The proof picture a person pressed to see large; while it stands, the pane draws that picture alone.
const bigProof = atom({ plugin: 'scv-dashboard', key: 'bigProof' } as const, null as BigProof | null)
// The person's turn as a card: the question open now, what Claude sent for the next question's card, the line
// under the card's field, and the card picture shown large.
const openQuestion = atom({ plugin: 'scv-dashboard', key: 'question' } as const, null as OpenQuestion | null)
const cardExtra = atom({ plugin: 'scv-dashboard', key: 'cardExtra' } as const, null as CardExtra | null)
const cardNote = atom({ plugin: 'scv-dashboard', key: 'cardNote' } as const, null as string | null)
const cardBig = atom({ plugin: 'scv-dashboard', key: 'cardBig' } as const, null as number | null)
// The way an answer given in the pane reaches the open question's call, and what is typed in the card's field.
const cardGate: { resolve: ((answer: string) => void) | null } = { resolve: null }
const stepLog = atom({ plugin: 'scv-dashboard', key: 'stepLog' } as const, {} as Record<string, WorkEntry[]>)
// The functions each step made and called, by `<plan>#<step index>`; kept per project like the step signals.
const stepFunctions = atom({ plugin: 'scv-dashboard', key: 'stepFunctions' } as const, {} as Record<string, StepFunctions>)
// Whether a step's tool calls show under its functions (folded by default).
const showCalls = atom({ plugin: 'scv-dashboard', key: 'showCalls' } as const, false)
// Whether the proof files under the step flow's picture are open — the photos and the buttons that open a file,
// which the picture cannot hold (closed by default).
const proofOpen = atom({ plugin: 'scv-dashboard', key: 'proofOpen' } as const, false)
// Whether the row of buttons that open the photo proofs, right under the step flow's picture, is open (closed by
// default: a plan with many photos would make the pane long).
const photoOpen = atom({ plugin: 'scv-dashboard', key: 'photoOpen' } as const, false)
// The steps this session said it started (scv_step doing) and has not yet said are done or blocked, oldest first;
// its work goes to the last one. Steps worked on at the same time are all here.
// The steps seen owning work behind the conversation (and not yet reported once it ended): the pane's memory for the
// line that asks Claude to settle a step whose work has ended. Kept for the session only.
const behindMemory = atom({ plugin: 'scv-dashboard', key: 'behindMemory' } as const, [] as StepRef[])
const startedSteps = atom({ plugin: 'scv-dashboard', key: 'startedSteps' } as const, [] as { plan: string; step: number }[])
const signals = atom({ plugin: 'scv-dashboard', key: 'signals' } as const, [] as StepSignal[])
const permit = atom({ plugin: 'scv-dashboard', key: 'permit' } as const, null as Permit | null)
const stopped = atom({ plugin: 'scv-dashboard', key: 'stopped' } as const, null as Stopped | null)
const agents = atom({ plugin: 'scv-dashboard', key: 'agents' } as const, [] as AgentState[])
const since = atom({ plugin: 'scv-dashboard', key: 'since' } as const, null as Since | null)
const limits = atom({ plugin: 'scv-dashboard', key: 'limits' } as const, [] as UsageLimit[])
// When the limits on screen were heard (at null: nobody knows; the whole null: nothing to say, as from a working
// session of an older version), and this session's own reading.
const limitsHeard = atom({ plugin: 'scv-dashboard', key: 'limitsHeard' } as const, null as { at: number | null } | null)
const usageHeard = atom({ plugin: 'scv-dashboard', key: 'usageHeard' } as const, null as UsageHeard | null)
// How full the context window is, 0 to 100, from the same free usage read; null before the first reply.
const contextFill = atom({ plugin: 'scv-dashboard', key: 'contextFill' } as const, null as number | null)
// The tokens in the context window and the window's own size, from that same read; null while either is unknown.
const contextSize = atom({ plugin: 'scv-dashboard', key: 'contextSize' } as const, null as { tokens: number; window: number } | null)
// Claude Code's own compaction as last read (null: not read yet, or an engine that gives no breakdown), and what
// the last press in its row came to. compactWrite.tail: the presses of the row, each after the one before it.
const compact = atom({ plugin: 'scv-dashboard', key: 'compact' } as const, null as CompactState | null)
const compactNote = atom({ plugin: 'scv-dashboard', key: 'compactNote' } as const, null as string | null)
const compactWrite = { tail: Promise.resolve() as Promise<unknown> }
const mirror = atom({ plugin: 'scv-dashboard', key: 'mirror' } as const, null as Mirror | null)
const viewers = atom({ plugin: 'scv-dashboard', key: 'viewers' } as const, {} as Viewers)
// The word dictionary card: what SCV's command said after the last save or removal, and how the person left the card.
const wordsNote = atom({ plugin: 'scv-dashboard', key: 'wordsNote' } as const, null as string | null)
const NO_WORDS_VIEW: WordsView = { isOpen: false, edit: null, asking: null, isAll: false, gen: 0 }
const wordsView = atom({ plugin: 'scv-dashboard', key: 'wordsView' } as const, NO_WORDS_VIEW)
// What the person typed into the dictionary form. Kept outside the drawn state, so a keystroke redraws nothing.
const wordsTyped: { avoid?: string; use?: string; forms?: string } = {}
const clearWordsTyped = () => {
  delete wordsTyped.avoid
  delete wordsTyped.use
  delete wordsTyped.forms
}
// A viewer session: the acts its working session says it takes, the gear runs under way there, the values picked
// here for a gear's block (they travel when the block is submitted), and the line after a press sent there.
const hostActs = atom({ plugin: 'scv-dashboard', key: 'hostActs' } as const, 0)
const hostLive = atom({ plugin: 'scv-dashboard', key: 'hostLive' } as const, [] as string[])
const viewPicks = atom({ plugin: 'scv-dashboard', key: 'viewPicks' } as const, {} as ViewPicks)
const actNote = atom({ plugin: 'scv-dashboard', key: 'actNote' } as const, null as ActNote | null)
// … and the plugins' order and SCV's switch as they stand there (null: an older one, which sends none).
const hostOrder = atom({ plugin: 'scv-dashboard', key: 'hostOrder' } as const, null as OrderCard | null)
const hostPower = atom({ plugin: 'scv-dashboard', key: 'hostPower' } as const, null as boolean | null)
// The gear line the working session had open in the state taken last: its line opens here only when that changes,
// so a line the viewer opened or folded stays as the viewer left it.
const hostGear = { open: undefined as string | null | undefined }
// A working session: what a mirror last had it do, as its own pane says it.
const fromMirror = atom({ plugin: 'scv-dashboard', key: 'fromMirror' } as const, null as string | null)

const STATE_LABEL: Record<StageState, string> = { done: '완료', doing: '진행 중', blocked: '막힘', waiting: '대기', yourTurn: '사용자 차례', unsure: '확인 필요', review: '확인 기다림' }
const STATE_MARK: Record<StageState, string> = { done: '●', doing: '◉', blocked: '●', waiting: '○', yourTurn: '◉', unsure: '?', review: '◐' }
const STATE_COLOR: Record<StageState, string> = { done: '#3fb950', doing: '#e3b341', blocked: '#f85149', waiting: '#8b949e', yourTurn: '#a371f7', unsure: '#8b949e', review: '#58a6ff' }
// The blue of work under way (a job's sign after a join, the state of its redo) and the grey of a note.
const ACCENT = '#4f8cff'
const NOTE_COLOR = '#8b949e'
const RESULT_LABEL = { pass: '통과', fail: '실패', none: '결과 없음' } as const
const RESULT_COLOR = { pass: '#3fb950', fail: '#f85149', none: '#8b949e' } as const

type Api = EngineInterface

const readText = async ($: Api, path: string) => {
  try {
    return await $.fs.read(path)
  } catch {
    return null
  }
}

// The SVG proof files already read for the wheel box, by path and size: a redraw does not read them again, and the
// box's text stays the same to the letter (a changed text opens the box's document anew).
const boxPictureTexts = new Map<string, string>()
const boxPictureText = async ($: Api, full: string, size: number) => {
  const key = `${full}#${size}`
  const kept = boxPictureTexts.get(key)
  if (kept !== undefined) return kept
  const text = await readText($, full)
  if (typeof text === 'string') boxPictureTexts.set(key, text)

  return typeof text === 'string' ? text : null
}

// The plan folders read last, by path: a folder whose files have the time and size they had (planStamp) is not read
// again. What is kept is of one listed folder at a time, so a plan that is gone (or another project) leaves nothing.
const plansRead = new Map<string, Map<string, { stamp: string; file: PlanFile }>>()

const readPlans = async ($: Api, dir: string, isArchived: boolean, times: ReadonlyMap<string, string>): Promise<PlanFile[]> => {
  const entries = await $.fs.list(dir).catch(() => [])
  const plans: PlanFile[] = []
  const at = await $.clock.now()
  const was = plansRead.get(dir)
  const seen = new Map<string, { stamp: string; file: PlanFile }>()
  if (plansRead.size > 3) plansRead.clear()
  plansRead.set(dir, seen)
  for (const entry of entries.filter(one => one.kind === 'dir')) {
    // the listing comes before the reads: a file written in between has a newer time at the next refresh
    const stamp = planStamp(await $.fs.list(`${dir}/${entry.name}`).catch(() => []), at)
    const kept = was?.get(entry.name)
    if (kept && stamp !== null && kept.stamp === stamp) {
      const file = { ...kept.file, createdAt: createdAtOf(kept.file.planText, entry.name, times) }
      seen.set(entry.name, { stamp, file })
      plans.push(file)
      continue
    }
    const wholeText = await readText($, `${dir}/${entry.name}/PLAN.md`)
    if (!wholeText) continue
    const planText = planForPane(wholeText)
    const testsText = (await readText($, `${dir}/${entry.name}/TESTS.md`)) ?? ''
    const archivedAt = isArchived ? archivedAtOf(await readText($, `${dir}/${entry.name}/ARCHIVED_AT.md`)) : ''
    const file = { slug: entry.name, planText, testsText, isArchived, ...(archivedAt ? { archivedAt } : {}), createdAt: createdAtOf(planText, entry.name, times) }
    if (stamp !== null) seen.set(entry.name, { stamp, file })
    plans.push(file)
  }

  return plans
}

// The project the pane follows: the nearest folder at or above the working folder that holds an scv folder,
// as SCV itself finds it — so a session that moved into a subfolder still sees its plans. Else the folder itself.
const projectOf = async ($: Api, cwd: string) => {
  if (!cwd.startsWith('/')) return cwd
  for (const dir of ancestorsOf(cwd)) {
    const entries = await $.fs.list(dir).catch(() => [])
    if (entries.some(entry => entry.name === 'scv' && entry.kind === 'dir')) return dir
  }

  return cwd
}

// The entry of the pipeline: the session's SCV files, read and never written.
// With no plan in progress, the plans already archived stand in, newest first.
const readSources = async ($: Api, cwd: string, at: number): Promise<Omit<Snapshot, 'root'>> => {
  const scv = cwd ? `${cwd}/scv` : 'scv'
  // when each plan was approved, from the project's decision list: the time of day a plan's day alone does not give
  const times = createdTimes(await readText($, `${scv}/INDEX.tsv`))
  const active = await readPlans($, `${scv}/promote`, false, times)
  const plans = active.length > 0 ? active : (await readPlans($, `${scv}/archive`, true, times)).sort((a, b) => b.slug.localeCompare(a.slug))
  const gearsText = await readText($, `${scv}/gears/INDEX.tsv`)
  const gearRunFiles = await readGearRuns($, `${scv}/journal/.gear-run`)

  return {
    plans,
    cwd,
    catalog: await readCatalog($, `${scv}/core/catalog/pure`),
    settingsText: await readText($, `${scv}/scv_settings.json`),
    gearsText,
    wordsText: await readText($, `${scv}/words/WORDS.tsv`),
    // the count alone is what a viewer of a version before the run lines draws
    gearWaits: waitRows(gearRunRows(gearRunFiles), at).length,
    gearRunFiles,
    gearFlows: await readGearFlows($, cwd, gearsText),
  }
}

// Every gear run's state folder, as its files read — all of them (a count taken from the first few was wrong
// when a waiting run came after them). Only a running run's step file is looked at for when it changed.
const readGearRuns = async ($: Api, dir: string): Promise<GearRunFile[]> => {
  const runs = (await $.fs.list(dir).catch(() => [])).filter(one => one.kind === 'dir')

  return Promise.all(
    runs.map(async one => {
      const fileOf = (file: string) => readText($, `${dir}/${one.name}/${file}`)
      const [name, steps, at, kind, wait, since] = await Promise.all([fileOf('name'), fileOf('steps'), fileOf('at'), fileOf('kind'), fileOf('wait'), fileOf('since')])
      const atMs = at !== null && kind === null ? ((await $.fs.stat(`${dir}/${one.name}/at`).catch(() => undefined))?.mtimeMs ?? null) : null

      return { token: one.name, name, steps, at, kind, wait, since, atMs, dirMs: one.mtimeMs }
    }),
  )
}

// Each gear's `flow:` line, from its own file. Read again when the gear index reads differently (or another
// project is read); in between only the open gear's file is read, so a flow just edited shows when its gear is opened.
const readGearFlows = async ($: Api, cwd: string, gearsText: string | null, isFresh = false): Promise<Record<string, string>> => {
  const names = parseGears(gearsText).map(gear => gear.name).filter(isGearName)
  const flowOf = async (name: string) => flowLineOf(await readText($, `${cwd ? `${cwd}/` : ''}scv/gears/${name}/GEAR.md`))
  if (isFresh || flowsKept.index !== gearsText || flowsKept.cwd !== cwd) {
    const flows = await Promise.all(names.map(async name => [name, await flowOf(name)] as const))
    flowsKept.index = gearsText
    flowsKept.cwd = cwd
    flowsKept.flows = Object.fromEntries(flows)
  } else {
    const open = await read($, gearOpen)
    if (open && names.includes(open)) flowsKept.flows = { ...flowsKept.flows, [open]: await flowOf(open) }
  }

  return flowsKept.flows
}

// The gear sub-commands the installed SCV has, of those only a newer one has: read from its gear script's own
// usage lines, once per install folder.
const readGearActs = async ($: Api, core: string | null | undefined): Promise<string[]> => {
  if (!core) return []
  if (actsKept.core !== core) {
    actsKept.acts = gearActsOf(await readText($, `${core}/scripts/gear.sh`))
    actsKept.core = core
  }

  return actsKept.acts
}

// Whether the installed SCV has the variants switch command: its script is there. Read at each refresh (a small file).
const hasVariantsScript = async ($: Api, core: string | null | undefined): Promise<boolean> => (core ? (await readText($, `${core}/scripts/variants.sh`)) !== null : false)

// Whether the installed SCV makes review material (a flow picture before, a replay screen after): its flow script
// is there. Once found under an install it is not read again (an update installs under another folder); one not
// found is looked for at each refresh.
const reviewSeen: { core: string | null } = { core: null }
const hasReviewScript = async ($: Api, core: string | null | undefined): Promise<boolean> => {
  if (!core) return false
  if (reviewSeen.core === core) return true
  const isThere = (await readText($, `${core}/scripts/flow.sh`)) !== null
  reviewSeen.core = isThere ? core : null

  return isThere
}

// How long a caption of a gathered evidence file may be: the step's name or the card's goal, cut to one short line.
const EVIDENCE_CAPTION_ROOM = 60

// The run folders alone, read again: after a press that changes them, at a run's end, and on each beat of a
// moving flow — so the row does not wait for the next full reading of the project.
const syncRuns = async ($: Api) => {
  if (await read($, mirror)) return
  const shot = await read($, snapshot)
  const at = await $.clock.now()
  const gearRunFiles = await readGearRuns($, gearStateDir(shot.cwd))
  if (JSON.stringify(gearRunFiles) === JSON.stringify(shot.gearRunFiles ?? [])) return
  await update($, snapshot, value => ({ ...value, gearRunFiles, gearWaits: waitRows(gearRunRows(gearRunFiles), at).length }))
}

// Whether a gear's row has a tooth that runs now: its run in the state folders (one started in the conversation
// too), a judgment step only while it is new (Claude reads it; an old one stands still).
const JUDGE_MOVE_MS = 10 * 60_000
const VIEWER_MOVE_MS = 30_000
const isRowMoving = (row: GearRunRow | null, at: number) =>
  row !== null &&
  (row.kind === 'run' ? row.at !== null && (row.stepAt === null || at - row.stepAt < RUN_KEEP_MS) : row.kind === 'handoff' && row.since !== null && at - row.since < JUDGE_MOVE_MS)

// The runs to draw, from their state folders: the stopped ones past a day left out, and so is the folder of a run
// this pane held that ended, was stopped or was lost — SCV deletes a run's folder at its end, but a run whose
// process was cut (the person's 멈춤, a reload) leaves it behind, still saying the step it was at.
const drawnRuns = (shot: Snapshot, kept: Readonly<Record<string, GearRun>>, isHeldRun: (name: string) => boolean, at: number) => {
  const cut = new Set(Object.entries(kept).flatMap(([name, run]) => (run.token && (run.isStopped || run.exitCode !== null || !isHeldRun(name)) ? [run.token] : [])))

  return freshRuns(gearRunRows(shot.gearRunFiles), at).filter(row => !(row.kind === 'run' && cut.has(row.token)))
}

// move: the open gear's row has a tooth that runs — each beat is drawn. watch: the pane holds that gear's run
// and its folder names no step yet — the folders are read on each beat, and nothing is drawn anew. none: no beat.
const flowBeatOf = async ($: Api): Promise<'move' | 'watch' | 'none'> => {
  const name = await read($, gearOpen)
  if (!name || !(await read($, motion)) || (await read($, gearsView)).isFolded || !(await isShownOn($))) return 'none'
  const at = await $.clock.now()
  // a viewer draws what it was sent: its row moves only while a state came lately
  const mirrored = await read($, mirror)
  if (mirrored && at - mirrored.at >= VIEWER_MOVE_MS) return 'none'
  const liveThere = mirrored ? await read($, hostLive) : []
  const isHeldRun = (gear: string) => (mirrored ? liveThere.includes(gear) : liveRuns.has(gear))
  if (isRowMoving(gearRunOf(drawnRuns(await read($, snapshot), await read($, gearRuns), isHeldRun, at), name), at)) return 'move'

  return isHeldRun(name) ? 'watch' : 'none'
}

// A run the pane holds keeps its own step list and the step it is at, as its state folder last said: SCV deletes
// the folder at the run's end, and the row of an ended run is drawn from these.
const noteRunSteps = async ($: Api) => {
  if (liveRuns.size === 0) return
  const rows = gearRunRows((await read($, snapshot)).gearRunFiles)
  for (const [name, liveRun] of liveRuns) {
    const token = liveRun.dir?.split('/').pop() ?? null
    const row = token ? rows.find(one => one.token === token) : gearRunOf(rows.filter(one => one.gear === name && !liveRun.before.includes(one.token)), name)
    if (!row || row.gear !== name) continue
    const steps = row.steps.map(step => `${step.kind}\t${step.name}`).join('\n')
    const at = row.kind === 'run' ? row.at : (row.wait ?? row.at)
    await update($, gearRuns, all => {
      const run = all[name]

      return run && run.exitCode === null && !run.isStopped && (run.token !== row.token || run.steps !== steps || run.at !== at) ? { ...all, [name]: { ...run, token: row.token, steps, at } } : all
    })
  }
}

// One beat: the run folders are read again and the beat goes up — or, with nothing running on screen, the timer ends.
const beatFlow = async ($: Api) => {
  await syncRuns($).catch(() => undefined)
  await noteRunSteps($).catch(() => undefined)
  const beat = await flowBeatOf($)
  if (beat === 'none') {
    flowTimer.cancel?.()
    flowTimer.cancel = null

    return
  }
  if (beat === 'move') await update($, flowTick, value => (value + 1) % 3600)
}

// Starts the beat when a row has come to move (looked at with each reading of the project, and at a run's start).
const syncFlowBeat = async ($: Api) => {
  if (flowTimer.cancel || (await flowBeatOf($)) === 'none') return
  const timer = $.clock.every(FLOW_TICK_MS, () => void beatFlow($).catch(() => undefined))
  flowTimer.cancel = () => timer.cancel()
}

// Where the SCV plugin is installed, read from Claude's list of installed plugins; null when it is not found.
const findCore = async ($: Api, project: string) => {
  const home = await $.env.get('HOME').catch(() => undefined)
  if (!home) return null

  return pluginRoot(await readText($, `${home}/.claude/plugins/installed_plugins.json`), project)
}

// The project's pure-function dictionary, every kind file in it; none yet (no build) is an empty one.
const readCatalog = async ($: Api, dir: string) => {
  const entries = await $.fs.list(dir).catch(() => [])
  const texts: string[] = []
  // effects.md · notes.md (a dictionary that is the source, core 0.98.0+) are not pure-function kinds.
  for (const entry of entries.filter(one => one.kind === 'file' && one.name.endsWith('.md') && one.name !== 'effects.md' && one.name !== 'notes.md')) {
    const text = await readText($, `${dir}/${entry.name}`)
    if (text) texts.push(text)
  }

  return parseCatalog(texts)
}

// Test runs and step signals are kept in the mod's own store, per project folder, so a new session
// (or another session on this computer) still shows them.
const runsKey = (cwd: string) => `runs:${cwd}`
const signalsKey = (cwd: string) => `signals:${cwd}`
const functionsKey = (cwd: string) => `functions:${cwd}`

const loadSignals = async ($: Api, cwd: string) => {
  const kept = await $.store.get(signalsKey(cwd)).catch(() => undefined)
  if (Array.isArray(kept)) await put(await read($, signals), () => kept as StepSignal[], change => update($, signals, change))
  const functions = await $.store.get(functionsKey(cwd)).catch(() => undefined)
  if (functions && typeof functions === 'object' && !Array.isArray(functions)) await put(await read($, stepFunctions), () => functions as Record<string, StepFunctions>, change => update($, stepFunctions, change))
  await seeSessions($)
}

// What the pane reads of the plans now: the plans (one whose steps moved counts as in progress), the step signals
// matched to them, the sessions seen, the plan this session works on (its own newest signal's), and the plan to
// show — the person's pick, else the plan being worked on (a pick is let go when the work moves to another plan).
// shot: the project as the caller has just read it; none — as the state holds it.
const viewNow = async ($: Api, shot?: Snapshot) => {
  const parsed = parsePlans((shot ?? (await read($, snapshot))).plans)
  const reported = rematchAll(parsed, await read($, signals))
  const plans = withWorkStatus(parsed, reported)
  const seen = await read($, sessionsSeen)
  // a plan made after the last signal and not reported yet stands for the work until its first signal comes
  // a plan that came out of the plan being worked on (came_from) hangs under it: it does not take its place
  const signalled = currentPlanOf(plans, ownSignals(reported, seen.own), true)
  const current = freshPlanOf(plans, signalled, reported, await $.clock.now()) ?? signalled
  const slug = viewSlugOf({ chosen: await read($, chosen), hostInView: await read($, hostInView), current: current?.slug ?? null })

  return { plans, reported, seen, current, slug, plan: pickPlan(plans, slug) }
}

// The plan on screen (or the one named) with Claude's step signals merged into its marks.
const planInView = async ($: Api, slug?: string, shot?: Snapshot): Promise<Plan | undefined> => {
  const view = await viewNow($, shot)
  const plan = slug === undefined ? view.plan : pickPlan(view.plans, slug)

  return plan && mergeMarks(plan, view.reported)
}

// The session's root does not move with a shell `cd`, only with /cd or the host; the project is looked up again then.
const sessionRoot = async ($: Api, fallback: string) => (await $.session.root().catch(() => '')) || fallback

const loadRuns = async ($: Api, project: string) => {
  const kept = await $.store.get(runsKey(project)).catch(() => undefined)
  await update($, runs, () => (Array.isArray(kept) ? (kept as TestRun[]) : []))
}

// The branch checked out where the session works, read from the repository's own HEAD file (no command run):
// the nearest folder at or above the session's that holds one; a worktree's '.git' file is followed.
const readBranch = async ($: Api, root: string): Promise<BranchNow | null> => {
  if (!root.startsWith('/')) return null
  for (const dir of ancestorsOf(root)) {
    const head = await readText($, `${dir}/.git/HEAD`)
    if (head) return branchOfHead(head)
    const linked = gitDirOf(await readText($, `${dir}/.git`), dir)
    if (linked) return branchOfHead(await readText($, `${linked}/HEAD`))
  }

  return null
}

const readPlace = async ($: Api, root: string) => {
  const home = (await read($, place)).home ?? (await $.env.get('HOME').catch(() => undefined)) ?? null
  const branch = await readBranch($, root)
  await put(await read($, place), () => ({ home, branch }), change => update($, place, change))
}

// A press on the branch line: the local branches are listed to pick from; a second press folds the list.
const listBranches = async ($: Api) => {
  const root = (await read($, snapshot)).root
  const ran = await $.process.run(['git', 'branch', '--format=%(refname:short)'], { ...(root ? { cwd: root } : {}), timeoutMs: 15_000 }).catch(() => undefined)

  return ran?.exitCode === 0 ? parseBranches(ran.stdout) : []
}

const openBranches = async ($: Api) => {
  if (await read($, branchPick)) return void (await update($, branchPick, () => null))
  const names = await listBranches($)
  if (names.length === 0) return void (await update($, placeNote, () => '브랜치 목록을 읽지 못함'))
  await update($, placeNote, () => null)
  await update($, branchPick, () => names)
}

// A branch picked: git changes to it (git itself refuses when a file not yet committed would be lost). Never
// while a turn runs — the work under way was started on the branch it found.
const switchBranch = async ($: Api, to: string) => {
  const from = (await read($, place)).branch?.name ?? null
  await update($, branchPick, () => null)
  if (to === from) return
  if ((await read($, live)).isWorking) return void (await update($, placeNote, () => '턴이 도는 중에는 브랜치를 바꾸지 않음 — 턴이 끝난 뒤 다시 눌러 주세요'))
  const root = (await read($, snapshot)).root
  const ran = await $.process.run(['git', 'switch', to], { ...(root ? { cwd: root } : {}), timeoutMs: 30_000 }).catch(() => undefined)
  await refresh($).catch(() => undefined)
  await update($, placeNote, () => switchNote({ from, to, exitCode: ran ? ran.exitCode : null, stderr: ran?.stderr ?? '' }))
}

// Which steps own the work still running behind the conversation (see behindOwners): the jobs on the board, and
// one untimed job for each thing that runs with no start time of its own.
const ownersOf = (reported: readonly StepSignal[], board: JobBoard, agentCount: number, isBackground: boolean) =>
  behindOwners(
    behindClaims(reported),
    board.jobs.map(job => job.startedAt),
    board.extra + agentCount + (isBackground && board.jobs.length === 0 ? 1 : 0),
  )

// The line that asks Claude to settle the steps to confirm, over every plan being worked on; null when none is.
const staleTextOf = async ($: Api, shot: Snapshot, plans: readonly Plan[]) => {
  const reported = rematchAll(plans, await read($, signals))
  if (reported.length === 0) return null
  const at = await $.clock.now()
  const owners = ownersOf(reported, await read($, jobs), agentsAtWork(await read($, agents)).length, (await read($, live)).background === true)

  return staleNoticeText(
    plans
      .filter(plan => !plan.isArchived && (plan.status === 'in_progress' || plan.status === 'testing'))
      .map(plan => ({
        slug: plan.slug,
        steps: staleStepsOf({
          plan: mergeMarks(plan, reported),
          signals: reported,
          notes: progressNotes(shot.plans.find(file => file.slug === plan.slug)?.planText ?? ''),
          now: at,
          offsetMinutes: offsetAt(at),
          behind: liveBehind(owners, plan.slug),
        }),
      })),
  )
}

// The plans being worked on, as steps with their stages after the signals — for what is said to Claude.
const worked = (plans: readonly Plan[]) => plans.filter(plan => !plan.isArchived && (plan.status === 'in_progress' || plan.status === 'testing'))

// The line that tells Claude which steps await a person's look; null when none does.
const reviewTextOf = async ($: Api, plans: readonly Plan[]) => {
  const reported = rematchAll(plans, await read($, signals))

  return reviewNoticeText(worked(plans).map(plan => reviewStepsOf(plan, deriveStages(mergeMarks(plan, reported)).stages)))
}

// The steps that own work behind the conversation now (see ownersOf), from the board as it stands.
const ownersNow = async ($: Api, reported: readonly StepSignal[]) =>
  ownersOf(reported, await read($, jobs), agentsAtWork(await read($, agents)).length, (await read($, live)).background === true)

// Remembers the steps that own work behind the conversation now, and keeps those whose work ended and are not reported
// yet. Called where the board changes — before a job is taken off it — so an end is never missed between two messages.
const rememberBehind = async ($: Api) => {
  const reported = rematchAll(parsePlans((await read($, snapshot)).plans), await read($, signals))
  const owners = await ownersNow($, reported)
  await update($, behindMemory, was => nextBehindMemory(was, owners, reported))
}

// The line that tells Claude which steps' work behind the conversation has ended and are not reported; null when none.
const behindEndTextOf = async ($: Api, plans: readonly Plan[]) => {
  const reported = rematchAll(plans, await read($, signals))

  return behindEndNoticeText(endedBehindSteps(await read($, behindMemory), await ownersNow($, reported), reported))
}

// Everything the pane tells the model while a plan is open: how a step is reported, which steps wait for a word, and
// the card beside a question.
const paneTexts = async ($: Api): Promise<{ id: string; text: string }[]> => {
  const shot = await read($, snapshot)
  const open = parsePlans(shot.plans)
  const signal = buildStepPrompt(open)
  const texts: [string, string | null][] = [
    ['step-signal', signal],
    ['steps-to-confirm', signal ? await staleTextOf($, shot, open) : null],
    ['steps-in-review', signal ? await reviewTextOf($, open) : null],
    ['behind-ended', signal ? await behindEndTextOf($, open) : null],
    ['turn-card', buildCardPrompt(open)],
  ]

  return texts.flatMap(([id, text]) => (text ? [{ id: `scv-dashboard:${id}`, text }] : []))
}

// ── version row · update · reload ────────────────────────────────────────────

// The module's own: an update running (a second press starts none), and the engine's refusal of the reload command
// run by a mod, seen once in this load (the next press goes straight to the prompt box, with no second refusal line
// in the conversation). A reload starts both over.
const updateBusy = { isOn: false }
const reloadSeen = { isRefused: false }

// The versions running now, from the two manifests on disk (no command runs): SCV's where it is installed, the
// pane's own. A newest version looked up before is kept while the running one is the same.
const readVersionsNow = async ($: Api) => {
  const core = (await read($, snapshot)).core
  const scvNow = core ? manifestVersion(await readText($, `${core}/.claude-plugin/plugin.json`)) : null
  const panelNow = manifestVersion(await readText($, `${$.plugin.root}/.claude-plugin/plugin.json`))
  await put(await read($, versions), was => ({
    scv: { now: scvNow, latest: was.scv.now === scvNow ? was.scv.latest : null },
    panel: { now: panelNow, latest: was.panel.now === panelNow ? was.panel.latest : null },
    checkedAt: was.checkedAt,
  }), change => update($, versions, change))
}

// The newest released versions: SCV's from its update engine's diagnosis, the pane's from its release tags. Only in
// a session that read a running version — else there is no row to show them in, and no command runs. One that
// could not be read (no network) keeps what was read before. A newer release not said yet is announced once.
const checkLatest = async ($: Api) => {
  const was = await read($, versions)
  if (isUnread(was)) return was
  const core = (await read($, snapshot)).core
  // the row under the version row is read at the same times, and only where there is a version row
  void readLive($).catch(() => undefined)
  const [scvRan, panelRan] = await Promise.all([
    was.scv.now && core ? $.process.run(updateCheckArgv(core), { timeoutMs: VERSION_READ_TIMEOUT_MS }).catch(() => undefined) : undefined,
    was.panel.now ? $.process.run(panelTagsArgv(), { timeoutMs: VERSION_READ_TIMEOUT_MS }).catch(() => undefined) : undefined,
  ])
  const scvLatest = scvRan?.exitCode === 0 ? (parseUpdateCheck(scvRan.stdout)?.latest ?? null) : null
  const panelLatest = panelRan?.exitCode === 0 ? latestTagVersion(panelRan.stdout) : null
  const at = await $.clock.now()
  const next = await update($, versions, one => versionsOf({ now: one.scv.now, latest: scvLatest ?? one.scv.latest }, { now: one.panel.now, latest: panelLatest ?? one.panel.latest }, at))
  // with SCV off nothing is announced: the version row still says it, and the notice waits for SCV to be on again
  if (await isScvQuiet($)) return next
  const kept = await $.store.get(NOTICE_KEY).catch(() => undefined)
  const notice = newVersionNotice(next, typeof kept === 'string' ? kept : null)
  if (notice) {
    await $.store.set(NOTICE_KEY, notice.key).catch(() => undefined)
    $.ui.toast((await sayOf($))(notice.text))
  }

  return next
}

// A session that read no running version — its start could not read the manifests, or its values started over with
// no start after (a cleared conversation fires none) — reads them again at the next refresh: two files, no command.
// Once one is read, the newest versions are looked up as a start does.
const rereadVersions = async ($: Api) => {
  if (!isUnread(await read($, versions))) return
  await readVersionsNow($)
  if (!isUnread(await read($, versions))) await checkLatest($)
}

// The note about the reload command put into the prompt box goes once the box no longer holds it: the person's Enter
// reloads the plugins, and a reload that leaves this mod as it was starts nothing here that could take the note away.
// The command must have been seen in the box first: a surface whose box cannot be read answers nothing (or an empty
// text), and the note then stays as before rather than going at once.
const reloadBox = { isSeen: false }
const settleReloadNote = async ($: Api) => {
  const run = await read($, updateRun)
  if (updateBusy.isOn || reloadNoteDone(run, '') === null) return void (reloadBox.isSeen = false)
  const box = await $.prompt.read().catch(() => null)
  if (!box) return
  if (reloadNoteDone(run, box.text) === null) return void (reloadBox.isSeen = true)
  if (!reloadBox.isSeen) return
  reloadBox.isSeen = false
  const next = reloadNoteDone(run, box.text)
  if (next) await update($, updateRun, () => next)
}

// The dimmed update button: looks the newest versions up now, and says what it found.
const pressCheck = async ($: Api) => {
  if (updateBusy.isOn) return
  updateBusy.isOn = true
  try {
    await update($, updateRun, () => ({ state: 'checking' as const, note: null }))
    const next = await checkLatest($)
    const isRead = Boolean((next.scv.now && next.scv.latest) || (next.panel.now && next.panel.latest))
    await update($, updateRun, () => ({ state: 'idle' as const, note: versionRow(next, NO_UPDATE_RUN)?.isOn ? null : isRead ? '최신 판입니다 — 방금 확인함' : '새 판을 확인하지 못함 — 네트워크를 확인하세요' }))
  } finally {
    updateBusy.isOn = false
  }
}

// Reads the installed plugins again. The engine runs the reload command for a person, and may refuse it to a mod:
// the command is run first, and only where its answer does not say it reloaded does the command go into an empty
// prompt box for the person's Enter (a draft there is left alone). lead: what an update just did, said first.
// After an update the row stays 'updated' until the reload happens: the update button does not light again for the
// version already installed.
const reloadNow = async ($: Api, lead: string | null = null) => {
  const said = (line: string) => (lead ? `${lead} · ${line}` : line)
  const rest = lead !== null || (await read($, updateRun)).state === 'updated' ? ('updated' as const) : ('idle' as const)
  await update($, updateRun, one => ({ ...one, state: 'reloading' as const }))
  const ran = reloadSeen.isRefused ? undefined : await $.command.run({ command: RELOAD_COMMAND }).catch(() => undefined)
  if (reloadOutcome(ran?.text) === 'reloaded') return void (await update($, updateRun, () => ({ state: 'idle' as const, note: lead })))
  reloadSeen.isRefused = true
  const box = await $.prompt.read().catch(() => ({ text: '', cursor: 0 }))
  const how = reloadFallback(box.text)
  const filled = how.isFill ? await $.prompt.fill({ text: RELOAD_FILL, mode: 'replace' }).catch(() => ({ isFilled: false })) : { isFilled: false }
  const line = how.isFill && !filled.isFilled ? `입력 칸에 넣지 못함 — ${RELOAD_FILL} 를 직접 치세요` : how.line
  await update($, updateRun, () => ({ state: rest, note: said(line) }))
  $.ui.toast((await sayOf($))(`SCV: ${line}`))
}

// The reload button.
const pressReload = async ($: Api) => {
  if (updateBusy.isOn) return
  updateBusy.isOn = true
  try {
    await reloadNow($)
  } finally {
    updateBusy.isOn = false
  }
}

// The update button: SCV's own update engine brings SCV and every installed mod up to date (what /scv:update runs);
// when something moved to a newer version, the reload follows. A second press while it runs starts nothing.
const pressUpdate = async ($: Api) => {
  if (updateBusy.isOn) return
  updateBusy.isOn = true
  try {
    const core = (await read($, snapshot)).core
    if (!core) return void (await update($, updateRun, () => ({ state: 'idle' as const, note: 'SCV 가 설치된 곳을 찾지 못해 올리지 못함 — /scv:update 를 치세요' })))
    await update($, updateRun, () => ({ state: 'updating' as const, note: null }))
    const ran = await $.process.run(updateArgv(core), { timeoutMs: UPDATE_TIMEOUT_MS }).catch(() => undefined)
    const result = parseUpdateResult(ran)
    await update($, updateRun, () => ({ state: 'idle' as const, note: result.line }))
    if (!result.isChanged) return
    // Every part that went up reaches the open sessions by itself (a relay, the fixed folder): nothing to reload.
    if (applyOutcome(ran?.stdout ?? '', isLiveRoot($.plugin.root)) !== 'applied') return void (await reloadNow($, result.line))
    await update($, updateRun, () => ({ state: 'idle' as const, note: `${result.line} · ${APPLIED_LINE}` }))
    // no reload starts this mod again: the refresh finds where SCV is installed now, and the row reads that version
    await refresh($).catch(() => undefined)
  } finally {
    updateBusy.isOn = false
  }
}

// The fixed folder's state, as SCV's engine reads it from the settings file — looked up whenever the newest versions
// are (the session's start, then each check). A session whose pane already runs from that folder asks nothing (it is
// on), and so does one with no SCV found.
const readLive = async ($: Api) => {
  const core = (await read($, snapshot)).core
  if (!core || isLiveRoot($.plugin.root)) return
  const said = parseLive(await $.process.run(liveArgv(core, 'status'), { timeoutMs: VERSION_READ_TIMEOUT_MS }).catch(() => undefined))
  await update($, liveFolder, one => ({ ...one, state: said.state }))
}

// The row's button: SCV's engine makes the fixed folder and adds its two lines to the settings file. A second press
// while it runs starts nothing.
const pressLiveOn = async ($: Api) => {
  const core = (await read($, snapshot)).core
  if (!core || (await read($, liveFolder)).isBusy) return
  await update($, liveFolder, one => ({ ...one, isBusy: true }))
  const said = parseLive(await $.process.run(liveArgv(core, 'on'), { timeoutMs: UPDATE_TIMEOUT_MS }).catch(() => undefined))
  await update($, liveFolder, one => ({ state: said.state === 'none' ? one.state : said.state, note: said.state === 'on' ? LIVE_ON_NOTE : (said.line ?? '켜지 못함 — 명령이 돌지 않음'), isBusy: false }))
}

// The values the installed copy kept, carried into the fixed folder's own store once (the engine keeps a store file
// per place a mod is read from). A step that fails writes no mark, so the next start tries again; no file to carry
// from is a finished move.
const importStore = async ($: Api) => {
  const dir = liveStoreDir($.plugin.root)
  if (!dir) return
  const have = await $.store.keys()
  if (have.includes(LIVE_IMPORT_KEY)) return
  const file = storeFileOf((await $.fs.list(dir)).filter(one => one.kind === 'file').map(one => one.name))
  if (file) for (const [key, value] of importPlan(JSON.parse(await $.fs.read(`${dir}/${file}`)) as unknown, have)) await $.store.set(key, value)
  await $.store.set(LIVE_IMPORT_KEY, await $.clock.now())
}

// ── the agent card's toasts ───────────────────────────────────────────────────

// The module's own: when the last start (and end) toasts were said one by one, how many are held for the window's
// one line, and the timer that says it. A reload starts both over.
type ToastLane = { saidAts: number[]; held: number; cancel: (() => void) | null }
const agentToasts: Record<'start' | 'end', ToastLane> = { start: { saidAts: [], held: 0, cancel: null }, end: { saidAts: [], held: 0, cancel: null } }

// Says a subagent's start or end: the first few inside a window one by one, the rest of that window as one line
// when it closes. A viewer session says none, nor does one with SCV off.
const sayAgent = async ($: Api, kind: 'start' | 'end', line: string, at: number) => {
  if ((await read($, mirror)) || (await isScvQuiet($))) return
  const lane = agentToasts[kind]
  lane.saidAts = lane.saidAts.filter(one => at - one < AGENT_TOAST_WINDOW_MS)
  if (toastGate(lane.saidAts, at) === 'single') {
    lane.saidAts.push(at)
    $.ui.toast((await sayOf($))(line))

    return
  }
  lane.held += 1
  if (lane.cancel) return
  const timer = $.clock.every(AGENT_TOAST_WINDOW_MS, () => {
    lane.cancel?.()
    lane.cancel = null
    const count = lane.held
    lane.held = 0
    if (count > 0) void sayOf($).then(say => $.ui.toast(say(agentBatchToast(kind, count)))).catch(() => undefined)
  })
  lane.cancel = () => timer?.cancel?.()
}

// The ids of the subagents the engine lists now; null when it cannot be asked.
const agentIds = async ($: Api): Promise<string[] | null> => {
  try {
    return (await $.agent.list()).map(one => one.id)
  } catch {
    return null
  }
}

// Where the engine says a subagent's loop stands; undefined where it lists none (or cannot be asked).
const agentStatus = async ($: Api, id: string): Promise<string | undefined> => {
  try {
    return (await $.agent.list()).find(one => one.id === id)?.status
  } catch {
    return undefined
  }
}

// Whether SCV is on in the project this pane shows: its own, or — mirroring — the working session's.
const isShownOn = async ($: Api) => ((await read($, mirror)) ? ((await read($, hostPower)) ?? true) : isScvOn(await powerNow($)))

// The pane's state as text: what the text-state command answers, and what a prompt that is only that command gets.
// With SCV off it says so, and leaves out what SCV then does not do (the plan, the clear at the mark).
const nowAnswer = async ($: Api) => {
  const isOn = await isShownOn($)
  const shot = await read($, snapshot)
  const where = await read($, place)
  const size = await read($, contextSize)
  const context = contextLine((await read($, contextFill)) ?? null, size?.tokens ?? null, size?.window ?? null)
  const compactNow = await read($, compact)

  return nowText({
    isScvOff: !isOn,
    version: versionText(await read($, versions)),
    plan: await viewNow($).then(view => nowPlanOf(view.plans, view.plan?.slug ?? null, ownSignals(view.reported, view.seen.own))),
    context,
    light: context && isOn ? lightLabel(await read($, light)) : null,
    compact: compactNow ? compactRowOf(compactNow, await read($, light), null, { hasControls: false, hasSettings: false, language: null }).label : null,
    folder: shot.root ? shortPath(shot.root, where.home) : null,
    branch: where.branch?.name ?? null,
  })
}

// Reads the review card's files for the plan in view alone: the boxes file first — a plan without it has no card
// and nothing more is read — then the picture's page and the recorded runs. Where the files' times can be read and
// none changed, they are not read again. The card's value is written only when what was read differs.
const reviewFiles = { stamp: '', said: '' }
const readReview = async ($: Api, project: string, shot?: Snapshot) => {
  const plan = await planInView($, undefined, shot)
  // none: the plan found without a picture (written only when it differs, so the pane is not drawn again for nothing)
  const sayNone = async (none: string | null) => {
    if ((await read($, reviewNone)) !== none) await update($, reviewNone, () => none)
  }
  const drop = async (none: string | null = null) => {
    reviewFiles.stamp = ''
    reviewFiles.said = ''
    if ((await read($, flowReview)) !== null) await update($, flowReview, () => null)
    await sayNone(none)
  }
  if (!plan) return drop()
  const dir = `${project ? `${project}/` : ''}scv/${plan.isArchived ? 'archive' : 'promote'}/${plan.slug}`
  const paths = [REVIEW_BOXES_FILE, REVIEW_FLOW_FILE, REVIEW_TRACE_FILE].map(name => `${dir}/${name}`)
  const times = await Promise.all(paths.map(path => $.fs.stat(path).then(found => `${found.mtimeMs}:${found.size}`, () => null)))
  const stamp = times[0] !== null && times[1] !== null ? `${dir}|${times.join('|')}` : ''
  if (stamp !== '' && stamp === reviewFiles.stamp) return
  const boxes = await readText($, paths[0] as string)
  if (boxes === null) return drop(plan.slug)
  const data = reviewDataOf(await readText($, paths[1] as string), await readText($, paths[2] as string), boxes)
  if (!data) return drop(plan.slug)
  await sayNone(null)
  const said = JSON.stringify([plan.slug, data])
  reviewFiles.stamp = stamp
  if (said === reviewFiles.said && (await read($, flowReview)) !== null) return
  reviewFiles.said = said
  await update($, flowReview, () => ({ ...data, plan: plan.slug }))
}

// The replay of the review card moves on by itself: one step every beat, stopped at the last step, by the person
// (the button, 이전 · 다음) and at a session's start. One timer at a time; the button shows it only for its own plan.
const reviewTimer = { cancel: null as (() => void) | null, plan: null as string | null }
const stopReview = async ($: Api) => {
  reviewTimer.cancel?.()
  reviewTimer.cancel = null
  reviewTimer.plan = null
  if (await read($, reviewPlaying)) await update($, reviewPlaying, () => false)
}
const beatReview = async ($: Api, slug: string, count: number) => {
  const at = (await read($, reviewAt))[slug] ?? 0
  const next = reviewMove(at, 'next', count)
  if (next !== at) await update($, reviewAt, all => ({ ...all, [slug]: next }))
  if (next >= count - 1) await stopReview($)
}
const playReview = async ($: Api, slug: string, count: number) => {
  await stopReview($)
  if (count < 2) return
  // from the last step a replay starts over
  if (((await read($, reviewAt))[slug] ?? 0) >= count - 1) await update($, reviewAt, all => ({ ...all, [slug]: reviewMove(0, 'first', count) }))
  const timer = $.clock.every(REVIEW_PLAY_MS, () => void beatReview($, slug, count).catch(() => undefined))
  reviewTimer.cancel = () => timer.cancel()
  reviewTimer.plan = slug
  // last: the pane draws again on this, and the button reads the timer's plan
  await update($, reviewPlaying, () => true)
}

// A card folds or opens (isFolded absent: the other way), and the store keeps it for the project this session
// started in — a session that mirrors another folds its own cards, under its own project.
const foldsHome = { project: '' }
const setFold = async ($: Api, id: FoldId, isFolded?: boolean): Promise<Folds> => {
  const next = await update($, folds, value => (isFolded === undefined ? foldToggled(value, id) : value[id] === isFolded ? value : { ...value, [id]: isFolded }))
  await $.store.set(foldsKey(foldsHome.project), next).catch(() => undefined)

  return next
}

// Reads the project's lead ledger (its end, from a whole row on) into the pane's state; written only when it changed,
// so a pane with no lead session never redraws for it. The archive's folder names are listed only where there is a
// ledger: which of the plans it names are archived.
const loadLead = async ($: Api, cwd: string) => {
  const whole = String(await $.fs.read(`${cwd ? `${cwd}/` : ''}scv/journal/.lead-ledger`).catch(() => ''))
  const text = leadLedgerEnd(whole, LEAD_LEDGER_KEEP)
  await put(await read($, leadLedger), was => (was === text ? was : text), change => update($, leadLedger, change))
  const archive = text === '' ? [] : await $.fs.list(`${cwd ? `${cwd}/` : ''}scv/archive`).catch(() => [])
  await setLeadArchived($, leadArchived(text, archive.filter(one => one.kind === 'dir').map(one => one.name)))
}

// Asks the app what is at work, only where the lead ledger has a row of this session: its agents always (one no row
// names is shown too), the session files only for an open box that is a dedicated session. An app that cannot say
// leaves null.
const loadLeadSeen = async ($: Api) => {
  const rows = leadRows(await read($, leadLedger), [...new Set([...ownIds, ...(await read($, sessionsSeen)).own])])
  const agents = rows.length === 0 ? null : await $.agent.list().catch(() => null)
  const sessions = agents && leadWorkers(rows).workers.some(one => one.isSession) ? leadSessions(await sessionFiles($)) : []
  const seen = (one: { id: string; name?: string; status: string; description?: string; parentId?: string; spawnedBy?: string }) => ({
    id: one.id,
    ...(one.name ? { name: one.name } : {}),
    status: one.status,
    what: one.description ?? '',
    ...(one.parentId || one.spawnedBy ? { isChild: true } : {}),
  })
  await setLeadSeen($, leadSeenKept(await read($, leadSeenNow), Array.isArray(agents) ? { agents: agents.map(seen), sessions } : null, await $.clock.now()))
}

// The session's turns go by SCV's switch as it was last seen, and the pane's own tools stand in the session's list
// only while it is on. isAnew: a session starts, and none stand there yet.
const followPower = async ($: Api, isAnew = false) => offerTools($, await holdPower($), [STEP_TOOL_SPEC, CARD_TOOL_SPEC], isAnew)
// Whether a turn runs or is about to: it ends as it began, so a press on the switch waits for the next message.
const isTurnGoing = async ($: Api) => isMessageOut() || (await read($, live)).isWorking

// The refresh the timer started and that has not ended: the timer starts no other beside it (isPassDue). A refresh
// after a person's press is not held back by it.
const timedPass = { running: null as { startedAt: number } | null }
const startTimedPass = async ($: Api) => {
  const pass = { startedAt: await $.clock.now() }
  if (!isPassDue(timedPass.running?.startedAt ?? null, pass.startedAt)) return
  timedPass.running = pass
  await refresh($)
    .then(() => readJobTails($))
    .then(() => flushRuns($))
    .finally(() => {
      if (timedPass.running === pass) timedPass.running = null
    })
  // a send to a viewer may take long and has its own queue: the next refresh does not wait for it
  await pushMirror($)
}

const refresh = async ($: Api) => {
  const at = await $.clock.now()
  // The agent card lets go of the agents that ended a while ago (only when one leaves is the list written).
  const team = await read($, agents)
  const staying = pruneAgents(team, at)
  if (staying !== team) await update($, agents, () => [...staying])
  // A viewer session draws the working session's state, so its own files are not read; only its clock moves.
  const mirrored = await read($, mirror)
  if (mirrored) {
    await update($, now, () => at)
    // A viewer does not ask again because nothing came for a while: each ask is a row in the working session's
    // conversation, and a resting session has nothing to send. The person asks with the mirror line's button.
    // A session's Remote Control address is written down a little after it starts, so its first ask may carry the
    // local one, which another computer cannot reach. While nothing has come, a newer address asks again.
    if (!mirrored.at && isMirrorAskDue(mirrored, (await ownAddress($)).address)) await askMirror($, mirrored.host)
    await syncFlowBeat($)

    return
  }
  const current = await read($, snapshot)
  const root = await sessionRoot($, current.root)
  const project = root === current.root && current.cwd ? current.cwd : await projectOf($, root)
  if (current.cwd && project !== current.cwd) await loadRuns($, project)
  // Where SCV is installed is found again at every refresh, not only at a start. A reload starts this mod again
  // only when the mod itself changed: after an update of SCV alone nothing starts here, and the folder kept from
  // the last start would go on naming the old version — the row then offers an update that is already installed.
  const installed = await findCore($, project).catch(() => null)
  const core = installed ?? (project === current.cwd ? current.core : null)
  const gen = lightWrite.gen
  const next = { ...(await readSources($, project, at)), root, core, gearActs: await readGearActs($, core), hasVariants: await hasVariantsScript($, core), hasReview: await hasReviewScript($, core) }
  // told from what this refresh began with: the value holds every plan's text, and each read of it copies them all
  await put(current, () => next, change => update($, snapshot, change))
  // with SCV off only the state, the settings and the plugins' order are drawn: what the other cards show is not read
  const isOn = isScvOn(await readPower($, core, project, at).catch(() => powerNow($)))
  // a turn that runs goes on as it began; at rest the switch counts at once, for the next message
  if (!(await isHeldAs($, isOn)) && !(await isTurnGoing($))) await followPower($).catch(() => undefined)
  await refreshOrder($).catch(() => undefined)
  if (isOn) await readReview($, project, next).catch(() => undefined)
  // SCV moved to another folder under this session (an update): the row reads that folder's version now.
  if (current.core && core && core !== current.core && project === current.cwd) {
    await readVersionsNow($).catch(() => undefined)
    void checkLatest($).catch(() => undefined)
  }
  await syncFlowBeat($)
  await syncLangPack($, next)
  await syncLight($, current, next, gen)
  await update($, now, () => at)
  if (isOn) {
    await loadSignals($, next.cwd)
    await loadLead($, next.cwd)
    await loadLeadSeen($)
  }
  await readPlace($, root)
  await checkUsage($, at)
  const plan = isOn ? await planInView($, undefined, next) : null
  if (plan) {
    const done = countStages(deriveStages(plan).stages).done
    await put(await read($, history), list => recordStepTimes(list, plan.slug, done, at), change => update($, history, change))
  }
}

// Notes the next-action buttons leave (copied, put in the prompt box) show under them; others are errors.
const isActionNote = (message: string) => message.startsWith('복사') || message.startsWith('입력창')

// The person's minutes ahead of UTC, so a reset time reads in their own clock.
const offsetAt = (at: number) => -new Date(at).getTimezoneOffset()

// The reading the sessions of this computer share, and how often a session looks it up (the store is one large file).
const USAGE_SHARED_KEY = 'usageShared'
const USAGE_SHARED_MS = 15_000
// The module's own: when this session last got an answer from the model (its main conversation or a subagent), and
// the shared reading as last looked up. No atom holds these: a look that finds nothing new must not draw the pane again.
const usageRun = { repliedAt: null as number | null, readAt: null as number | null, shared: null as SharedUsage | null }

// Draws the newest reading there is — this session's, or a newer one another session wrote down — with when it was
// heard, and writes this session's down for the others.
const showUsage = async ($: Api, windows: UsageLimit[], at: number, startedAt?: number) => {
  const was = await read($, usageHeard)
  const heard = heardUsage(was, windows, { now: at, startedAt, repliedAt: usageRun.repliedAt })
  if (heard !== was) await update($, usageHeard, () => heard)
  if (usageRun.readAt === null || Math.abs(at - usageRun.readAt) >= USAGE_SHARED_MS || isUsageToShare(windows, heard, usageRun.shared)) {
    const value = sharedUsageOf(await $.store.get(USAGE_SHARED_KEY).catch(() => undefined))
    const isMine = isUsageToShare(windows, heard, value) && heard.at !== null
    const next = isMine ? { at: heard.at as number, limits: windows } : value
    if (isMine) await $.store.set(USAGE_SHARED_KEY, next).catch(() => undefined)
    usageRun.readAt = at
    usageRun.shared = next
  }
  const shown = usageToShow(windows, heard, usageRun.shared, at)
  await put(await read($, limits), () => [...shown.limits], change => update($, limits, change))
  await put(await read($, limitsHeard), () => ({ at: shown.at }), change => update($, limitsHeard, change))
}

// The usage windows, read each refresh (free without a breakdown); a window past 90% is announced once.
const checkUsage = async ($: Api, at: number) => {
  const usage = await $.session.usage().catch(() => undefined)
  const windows: UsageLimit[] = (usage?.rateLimits ?? []).map(limit => ({ kind: limit.kind, percentUsed: limit.percentUsed, ...(limit.resetsAt ? { resetsAt: limit.resetsAt } : {}) }))
  await showUsage($, windows, at, usage?.startedAt)
  await put(await read($, contextFill), () => (typeof usage?.context?.percent === 'number' ? usage.context.percent : null), change => update($, contextFill, change))
  const size = typeof usage?.context?.tokens === 'number' && typeof usage.context.window === 'number' ? { tokens: usage.context.tokens, window: usage.context.window } : null
  await put(await read($, contextSize), was => (was?.tokens === size?.tokens && was?.window === size?.window ? was : size), change => update($, contextSize, change))
  if (!windows.some(limit => limit.percentUsed >= 90) || (await isScvQuiet($))) return
  const kept = await $.store.get('usageAlerted').catch(() => undefined)
  const due = usageAlerts(windows, Array.isArray(kept) ? (kept as string[]) : [], offsetAt(at))
  if (due.texts.length === 0) return
  await $.store.set('usageAlerted', due.alerted).catch(() => undefined)
  for (const text of due.texts) await alert($, text)
}

// What the person can do next on the plan in view, as the pane says it.
const actionInView = async ($: Api, slug?: string) => {
  const plan = await planInView($, slug)
  if (!plan || (slug && plan.slug !== slug)) return null
  const derived = deriveStages(plan)
  const run = runFor(plan, await read($, runs))
  const blocks = findBlocks(derived.stages, run, await read($, waiting), await read($, permit), await read($, stopped))

  return nextAction(plan.slug, plan.status, applyBlocks(derived.stages, blocks), blocks)
}

// Puts a command in this session's prompt box, keeping what the person typed; whether the box took it.
const fillPrompt = async ($: Api, command: string) => {
  const box = await $.prompt.read().catch(() => ({ text: '', cursor: 0 }))
  const filled = await $.prompt.fill(planPromptFill(command, box.text)).catch(() => ({ isFilled: false }))

  return filled.isFilled
}

// ── the pane's language (after 0.6.2) ──────────────────────────────────────────────

const packKeyOf = (shot: Pick<Snapshot, 'cwd' | 'settingsText'>) => {
  const lang = langFromSettings(shot.settingsText)

  return lang && langChoice(lang).pick === 'other' ? { lang, key: `${shot.cwd}\n${lang}` } : null
}

// The saved table of the project's language, read with the project: only for a language the pane carries no
// table for. A language it carries (or none) keeps nothing.
const syncLangPack = async ($: Api, shot: Snapshot) => {
  const own = packKeyOf(shot)
  const text = own ? await readText($, `${shot.cwd ? `${shot.cwd}/` : ''}${packFile(own.lang)}`) : null
  await put(await read($, langPack), one => (one.key === (own?.key ?? '') && one.text === text ? one : { key: own?.key ?? '', text }), change => update($, langPack, change))
}

// The step that says a drawn text in the project's language. A viewer draws its working session's language, with
// no saved table (it reads no file), so a language the pane carries none for is English there.
const sayOf = async ($: Api) => {
  const shot = await read($, snapshot)
  const lang = langFromSettings(shot.settingsText)
  const own = packKeyOf(shot)
  const kept = await read($, langPack)
  const saved = own && kept.key === own.key ? kept.text : null
  const key = `${lang ?? ''}\n${saved ?? ''}`
  if (langSaid.key !== key) {
    langSaid.key = key
    langSaid.say = toLang(packFor(lang, parsePack(saved)))
  }

  return langSaid.say
}

// The session is asked, once per press, to translate the pane's table into a language it carries none for and to
// write it where the pane reads it. Where the message cannot be sent it goes into the prompt box.
const askPack = async ($: Api, lang: string) => {
  const text = packRequest({ lang, file: packFile(lang), source: `${$.plugin.root}/hooks/words.ts` })
  const isSent = await $.prompt.submit({ text, asUser: true }).then(
    () => true,
    () => false,
  )
  if (isSent) return void (await update($, langNote, () => `${lang} 번역을 Claude 에게 요청함 — 생길 때까지 영어로 보임`))
  const isFilled = await fillPrompt($, text)
  await update($, langNote, () => (isFilled ? '번역 요청을 보내지 못함 — 입력창에 넣음' : '번역 요청을 보내지 못함'))
}

// A pick of the language row: the project's SCV language, written through SCV's own settings command (one key,
// the writes one after another). The pane then reads the project again and draws in it; Claude answers in it from
// the next message. A language the pane carries no table for, with none saved yet, is asked for once here.
const setLang = async ($: Api, typed: string) => {
  const lang = cleanLang(typed)
  if (!lang) return void (await update($, langNote, () => '언어 이름으로 쓸 수 없는 글 — 글자와 숫자, 띄어쓰기만'))
  await update($, langPick, () => null)
  const job = langWrite.tail.then(async () => {
    const shot = await read($, snapshot)
    const was = langFromSettings(shot.settingsText)
    if (!shot.core || was === null || was === lang) return
    const ran = await $.process.run(langSaveArgv(shot.core, lang), { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined)
    if (ran?.exitCode !== 0) return void (await update($, langNote, () => '언어를 바꾸지 못함 — 다시 눌러 주세요'))
    await refresh($)
    if (langChoice(lang).pick === 'other' && !(await read($, langPack)).text) return askPack($, lang)
    await update($, langNote, () => `언어를 바꿈 — 다음 메시지부터 ${langChoice(lang).name}`)
  })
  langWrite.tail = job.catch(() => undefined)
  await langWrite.tail
}

// A press switches the ask mode through SCV's own settings command, so the next message already follows it.
// Where the plugin is not found (or the command fails), the command goes into the prompt box instead.
const switchAskMode = async ($: Api, next: AskMode) => {
  const shot = await read($, snapshot)
  const ran = shot.core
    ? await $.process.run(['bash', `${shot.core}/scripts/ask-mode.sh`, next], { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined)
    : undefined
  if (ran?.exitCode === 0) {
    await refresh($)
    const forced = /^ENV_VALUE: (.+)$/m.exec(ran.stdout)?.[1]

    return void (await update($, toggleNote, () => (forced ? `설정은 바꿨지만 환경 변수가 먼저임: ${forced}` : askSwitchSaid(next))))
  }
  const command = `/scv:ask-mode ${next}`
  const filled = await fillPrompt($, command)
  await update($, toggleNote, () => (filled ? `바로 바꾸지 못해 입력창에 넣음: ${command}` : `바꾸지 못함 — 입력창에 ${command} 를 넣어 보내 주세요`))
}

// A press on SCV's own switch: SCV's script changes the value, and the project is read again — the row draws what the
// script said, never the value that was pressed. A turn that runs ends as it began, so the card then says from when.
const switchPower = async ($: Api, to: PowerWord) => {
  const shot = await read($, snapshot)
  const why = await setPower($, shot.core, shot.cwd, to)
  if (why !== null) return void (await update($, toggleNote, () => (why ? `SCV 를 바꾸지 못함 — ${why}` : '설정을 바꾸지 못함')))
  if (to === 'off') await update($, gearHint, () => null)
  const isGoing = await isTurnGoing($)
  await update($, toggleNote, () => (isGoing ? scvSwitchSaid(to) : null))
  await refresh($)
}

// A press on the variants card runs SCV's own `variants.sh` (on | off | count N) and then reads the settings file
// again — the card draws what the file says, never the value that was pressed. Never called where the installed
// SCV has no such script (the card has no buttons there).
const switchVariants = async ($: Api, args: readonly string[]) => {
  const shot = await read($, snapshot)
  const ran =
    shot.core && shot.hasVariants
      ? await $.process.run(['bash', `${shot.core}/scripts/variants.sh`, ...args], { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined)
      : undefined
  if (ran?.exitCode === 0) {
    await update($, toggleNote, () => null)

    return void (await refresh($))
  }
  await update($, toggleNote, () => '설정을 바꾸지 못함')
}

// A press on the review row writes the value through SCV's own settings command (one key) and then reads the
// settings file again — the row draws what the file says, never the value that was pressed. Never called where the
// installed SCV has no review feature (the row is not drawn there).
const switchReview = async ($: Api, to: ReviewMode) => {
  const shot = await read($, snapshot)
  const ran = shot.core && shot.hasReview ? await $.process.run(reviewSaveArgv(shot.core, to), { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined) : undefined
  if (ran?.exitCode === 0) {
    await update($, toggleNote, () => null)

    return void (await refresh($))
  }
  await update($, toggleNote, () => '설정을 바꾸지 못함')
}

// Whether this project keeps the switch and its mark in its own settings file: it has one, and SCV's settings
// command is there to write it. Elsewhere they stay in the store, as before 0.6.2.
const lightInFile = (shot: Pick<Snapshot, 'core' | 'settingsText'>) => (shot.core ? lightFromSettings(shot.settingsText) : null)

// The switch and its mark follow the project's settings file each time the project is read — after a clear and
// in a new session too. Not while a write is out or when one began after this reading did (the file read is the
// older one). A project that keeps none, come to from one that did, takes the store's.
const syncLight = async ($: Api, was: Snapshot, next: Snapshot, gen: number) => {
  if (lightWrite.pending > 0 || lightWrite.gen !== gen) return
  const kept = lightInFile(next)
  if (kept) return void (await update($, light, one => (one.isOn === kept.isOn && one.percent === kept.percent ? one : kept)))
  if (!lightInFile(was)) return
  const stored = await $.store.get(LIGHT_KEY).catch(() => undefined)
  await update($, light, () => parseLight(stored))
}

// The auto-clear switch and its mark, changed and kept: in the project's settings file through SCV's own settings
// command (the writes go one after another, each with the value the pane shows by then, so presses in a row end
// with the last one in the file), or in the store where the project keeps no settings file.
const setLight = async ($: Api, change: (one: LightSettings) => LightSettings) => {
  const was = await read($, light)
  const next = await update($, light, change)
  const shot = await read($, snapshot)
  const core = shot.core
  if (!core || !lightInFile(shot)) return void (await $.store.set(LIGHT_KEY, next).catch(() => undefined))
  lightWrite.pending += 1
  lightWrite.gen += 1
  const job = lightWrite.tail.then(async () => {
    for (const argv of lightSaveArgv(core, was, await read($, light))) {
      const ran = await $.process.run(argv, { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined)
      if (ran?.exitCode !== 0) return void (await update($, lightSaid, () => LIGHT_UNSAVED))
    }
  })
  lightWrite.tail = job.catch(() => undefined)
  await lightWrite.tail
  lightWrite.pending -= 1
}

// ── context compaction (after 0.19.0): Claude Code's own auto-compact, read, switched and moved ──────────────

// The environment variable that settles the compaction window for the running session, read and written here only
// (its name is spelled at each call, as the engine asks). An engine with no such call answers nothing.
const compactEnvNow = async ($: Api) => (async () => $.env.get('CLAUDE_CODE_AUTO_COMPACT_WINDOW'))().catch(() => undefined)
const setCompactEnv = async ($: Api, value: string | undefined): Promise<{ deny?: string }> =>
  (async () => $.env.set('CLAUDE_CODE_AUTO_COMPACT_WINDOW', value))().catch((error: unknown) => ({ deny: String(error) }))

// Reads Claude Code's compaction as it stands: the window by category (the engine counts it on this machine, which
// is not free — so only at a session's start, when a turn ends and after a press in the row, never on the refresh
// timer) and the /config rows. An engine that gives neither leaves the row at '읽지 못함'. A viewer session keeps
// what its working session sent.
const readCompact = async ($: Api) => {
  if (await read($, mirror)) return
  const usage = await (async () => $.session.usage({ breakdown: 'summary' }))().catch(() => undefined)
  const rows = await (async () => $.config.list())().catch(() => undefined)
  const next = compactOf(usage, rows)
  await update($, compact, was => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
}

// The mark the pane saved for this project — only where the project keeps its settings in a file SCV's command writes.
const compactWish = (shot: Pick<Snapshot, 'core' | 'settingsText'>) => (lightInFile(shot) ? compactWishFromSettings(shot.settingsText) : null)

// At a session's start the saved mark goes back into the environment — only while the variable is empty: a value
// already there is the pane's own from before, or the person's, and is left as it is. Then the first read.
const startCompact = async ($: Api) => {
  if (await read($, mirror)) return
  await update($, compactNote, () => null)
  const to = compactEnvValue(compactWish(await read($, snapshot)), await compactEnvNow($))
  if (to.do === 'set') await setCompactEnv($, to.value)
  await readCompact($)
}

// One press of the row after another: each begins when the one before it is over, with the state as it then stands.
const inCompactTurn = async (press: () => Promise<void>) => {
  const job = compactWrite.tail.then(press)
  compactWrite.tail = job.catch(() => undefined)
  await compactWrite.tail
}

// 끄기 · 켜기: Claude Code's own /config row, changed as its menu would change it (no settings file is written
// here). A refusal leaves the row as it was and its reason shows on one line; switched off, one line says so (the
// row then shows no more than '꺼짐'). Then the row is read again.
const switchCompact = ($: Api, isOn: boolean) =>
  inCompactTurn(async () => {
    const now = await read($, compact)
    if (!now || now.isLocked || now.isOn === isOn) return
    const set = await (async () => $.config.set({ key: COMPACT_ROW, value: isOn }))().catch((error: unknown) => ({ deny: String(error) }))
    await update($, compactNote, () => (typeof set.deny === 'string' ? `바꾸지 못함 — ${cutLine(set.deny, 160)}` : isOn ? null : actLabel({ do: 'compactSwitch', isOn })))
    await readCompact($)
  })

// ◀ ▶ · 기본값으로 (to: the mark to end at from the state as it stands; null: the saved mark forgotten). The project's
// SCV settings first, then the running session's environment variable, then a fresh read — in that order, so a mark
// that could not be saved never reaches the session. Nothing is written where the row has no ◀ ▶ (the person's own
// variable settled the mark, compaction is off, the project keeps no settings file) or the press changes nothing.
const moveCompact = ($: Api, to: (now: CompactState) => number | null) =>
  inCompactTurn(async () => {
    const now = await read($, compact)
    const shot = await read($, snapshot)
    const core = shot.core
    const was = compactWish(shot)
    if (!now || !core || compactRowOf(now, await read($, light), was, { hasControls: true, hasSettings: lightInFile(shot) !== null, language: null }).step === null) return
    const next = to(now)
    if (next === null ? was === null : next === now.mark) return
    const ran = await $.process.run(compactSaveArgv(core, next), { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined)
    if (ran?.exitCode !== 0) return void (await update($, compactNote, () => LIGHT_UNSAVED))
    const env = compactEnvValue(next, await compactEnvNow($), was)
    const set: { deny?: string } = env.do === 'keep' ? {} : await setCompactEnv($, env.do === 'set' ? env.value : undefined)
    await update($, compactNote, () => (typeof set.deny === 'string' ? `바꾸지 못함 — ${cutLine(set.deny, 160)}` : null))
    await refresh($)
    await readCompact($)
  })

// ── the word dictionary (after 0.5.0) ──────────────────────────────────────────────

const runWords = ($: Api, shot: Snapshot, argv: string[]) =>
  $.process.run(argv, { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined)

// 저장: the entry goes in through SCV's own dictionary command, each typed text one word of the command (never a
// shell text), in the project folder; the card then says what the command said. An entry opened with 고치기 keeps
// its note, and when its avoided word was changed the old entry goes once the new one is in. Where SCV is not
// found or has no such command, the slash command goes into the prompt box instead. Whether the entry was saved.
const saveWord = async ($: Api, draft: WordDraft, was: string | null): Promise<boolean> => {
  const checked = checkWord(draft)
  if (!checked.isOk) {
    await update($, wordsNote, () => checked.reason)

    return false
  }
  const word = checked.word
  const shot = await read($, snapshot)
  const entries = parseWords(shot.wordsText)
  const note = entries.find(one => one.avoid === (was ?? word.avoid))?.note ?? ''
  const said = wordsSaid(shot.core ? await runWords($, shot, wordsAddArgv(shot.core, word, note)) : undefined)
  if (said.kind === 'none') {
    const command = wordsCommand(word)
    const filled = await fillPrompt($, command)
    await update($, wordsNote, () => (filled ? `바로 저장하지 못해 입력창에 넣음: ${command}` : `저장하지 못함 — 입력창에 ${command} 를 넣어 보내 주세요`))

    return false
  }
  if (said.kind === 'done' && shot.core && was && was !== word.avoid && entries.some(one => one.avoid === was)) {
    await runWords($, shot, wordsRemoveArgv(shot.core, was))
  }
  await refresh($).catch(() => undefined)
  await update($, wordsNote, () => said.line)

  return said.kind === 'done'
}

// 지우기, after its question: only an entry the dictionary holds, through SCV's own command; else the slash command.
const removeWord = async ($: Api, avoid: string) => {
  const shot = await read($, snapshot)
  if (!parseWords(shot.wordsText).some(one => one.avoid === avoid)) return void (await update($, wordsNote, () => `지우지 않음 — 사전에 없는 말: ${avoid}`))
  const said = wordsSaid(shot.core ? await runWords($, shot, wordsRemoveArgv(shot.core, avoid)) : undefined)
  if (said.kind === 'none') {
    const command = wordsRemoveCommand(avoid)
    const filled = await fillPrompt($, command)

    return void (await update($, wordsNote, () => (filled ? `바로 지우지 못해 입력창에 넣음: ${command}` : `지우지 못함 — 입력창에 ${command} 를 넣어 보내 주세요`)))
  }
  await refresh($).catch(() => undefined)
  await update($, wordsNote, () => said.line)
}

// Opens a file or page the way the system opens it (a picture viewer, the browser); the note says when it could not.
const openThing = async ($: Api, target: string) => {
  for (const opener of ['xdg-open', 'open']) {
    const opened = await $.process.run([opener, target]).catch(() => undefined)
    if (opened?.exitCode === 0) return void update($, note, () => null)
  }
  await update($, note, () => `열지 못했습니다: ${target}`)
}

// The last part of a running step's log, read each time the pane is drawn (a large file by its end alone).
const logTail = async ($: Api, full: string) => {
  const stat = await $.fs.stat(full).catch(() => undefined)
  if (!stat || stat.kind !== 'file') return null
  return stat.size <= WHOLE_READ_BYTES
    ? tailOf((await readText($, full)) ?? '')
    : ((await $.process.run(['tail', '-c', '4000', full]).catch(() => undefined))?.stdout ?? '')
}

// A picture sent as evidence, drawn when small enough; null leaves it to the open button.
const evidencePicture = async ($: Api, full: string, size: number, width?: number, height?: number) => {
  if (size > IMAGE_DRAW_BYTES) return null
  const bytes = (await $.fs.read(full, { as: 'bytes' }).catch(() => undefined)) as { base64?: string } | undefined

  return bytes?.base64 ? imageSvg(bytes.base64, full, width, height) : null
}

// What a step's writing made and called, kept with the step: functions under a marker are made; known functions (the
// dictionary's, and those the plan's other steps made) it calls are used — the file's name says how its language calls.
const noteFunctions = async ($: Api, slug: string, step: number, code: string, path: string) => {
  const marked = extractMarked(code)
  if (marked.length === 0 && !code.trim()) return
  const shot = await read($, snapshot)
  const made = marked.length > 0 ? marked : definedFromCatalog(code, shot.catalog ?? {})
  const log = await read($, stepFunctions)
  const earlier = Object.entries(log)
    .filter(([key]) => key.startsWith(`${slug}#`) && key !== `${slug}#${step}`)
    .flatMap(([, found]) => found.made.map(one => one.name))
  const known = [...Object.keys(shot.catalog ?? {}), ...earlier]
  const used = usedNames(code, known, made.map(one => one.name), shot.catalog ?? {}, isParenCallPath(path))
  if (made.length === 0 && used.length === 0) return
  const next = recordFunctions(log, `${slug}#${step}`, { made, used })
  await update($, stepFunctions, () => next)
  await $.store.set(functionsKey(shot.cwd), next).catch(() => undefined)
}

// What the file system says of each path a step sent: found, inside the project (where it really lands), last change.
const fileFacts = async ($: Api, cwd: string, paths: readonly string[]): Promise<FileFact[]> =>
  Promise.all(
    paths.map(async path => {
      const full = path.startsWith('/') ? path : `${cwd}/${path}`
      const stat = await $.fs.stat(full, { resolve: true }).catch(() => undefined)
      const root = (await $.fs.stat(cwd, { resolve: true }).catch(() => undefined))?.realPath ?? cwd
      const real = stat?.realPath ?? full
      const isInside = real === root || real.startsWith(`${root}/`)

      return { path, isFound: stat !== undefined && stat.kind === 'file', isInside, mtimeMs: stat?.mtimeMs ?? 0, size: stat?.size ?? 0 }
    }),
  )

// The mod's own tool is not among the tool names the types know, so its hooks match it by pattern.
const STEP_TOOL_NAME = new RegExp(`^${STEP_TOOL}$`)

const STEP_TOOL_SPEC = {
  name: 'scv_step',
  description:
    "Report a step of an SCV plan's Suggested path so the SCV pane shows real progress: state doing (started), done (finished), blocked (cannot go on — give the reason in note) or review (the work is done and only a person's look is awaited — give what to look at in note; the pane shows 확인 기다림, the work goes on to the next step at once, and the person is not asked mid-work: awaiting steps are settled together at the plan's end question; refused on a step already done). done needs proof a person can look at: evidence, project files this step made or changed that show the result — a picture (png, jpg, jpeg, gif, webp, svg), a video (mp4, webm, mov) or a page to open (html, pdf). Any other file (source code, text, settings, a script) is refused, and so is a file outside the project or older than the step's start. A step whose plan line names pure functions (— `fn`, `fn`) may be done with no file: that function list is its proof and stays in the pane. A step that names none must send a file. output (an excerpt of a command's output) is shown beside the proof but passes nothing by itself. doing takes background: true for work that runs behind the conversation, and may name log (a project file the running work writes) and url (a page that shows its progress) — the pane then says 진행 중(백그라운드), shows the log's last lines and a button for the page; a doing with log or url counts as background work too. Steps worked on at the same time are each reported doing; the answer names every step now in progress, those in the background apart. Changes no file.",
  inputSchema: {
    type: 'object',
    properties: {
      plan: { type: 'string', description: 'The plan folder name under scv/promote' },
      step: { type: 'integer', minimum: 1, description: "The step's number in the plan's Suggested path, starting at 1" },
      state: { type: 'string', enum: ['doing', 'done', 'blocked', 'review'] },
      note: { type: 'string', description: 'One line; the reason when state is blocked; what the person is to look at when state is review (required)' },
      evidence: { type: 'array', items: { type: 'string' }, description: 'done: project files this step made or changed that a person can look at — picture, video, html or pdf — relative to the project or absolute; source code and text files are refused' },
      output: { type: 'string', description: "done: an excerpt of a command's output that shows the result (e.g. the test summary); shown, but not enough by itself" },
      background: { type: 'boolean', description: 'doing: true when the work runs behind the conversation (a background command, a long job); the pane says 진행 중(백그라운드)' },
      log: { type: 'string', description: 'doing: a project file the running work writes, read for its last lines and progress' },
      url: { type: 'string', description: 'doing: a page that shows the progress (opened by a button, never read)' },
    },
    required: ['plan', 'step', 'state'],
    additionalProperties: false,
  },
}

// One alert per event: the host's notification, else the system's own (the desktop app has no terminal to ring),
// then Claude's own notification tool, which reaches the phone while Remote Control is connected and skips itself
// when the person is at the screen, and a toast. A way that fails leaves the others to go. None with SCV off.
const alert = async ($: Api, text: string) => {
  if (await isScvQuiet($)) return
  const line = buildAlertText([(await sayOf($))(text)])
  const sent = await $.ui.notify(line, { title: 'SCV' }).catch(() => undefined)
  if (!sent?.isSent) {
    for (const argv of [
      ['osascript', '-e', `display notification ${JSON.stringify(line)} with title "SCV"`],
      ['notify-send', 'SCV', line],
    ]) {
      const ran = await $.process.run(argv).catch(() => undefined)
      if (ran?.exitCode === 0) break
    }
  }
  try {
    await $.tool.call({ tool: 'PushNotification', message: buildAlertText([`SCV: ${line}`]), status: 'proactive' })
  } catch {
    // no such tool in this session, or it declined: the computer has been told
  }
  try {
    await $.ui.toast(`SCV: ${line}`)
  } catch {
    // a toast is a courtesy; the alert has been raised
  }
}

// Calls the mod makes itself (its phone notification) are not the work it watches.
const OWN_TOOLS = new Set<string>([STEP_TOOL, CARD_TOOL, 'PushNotification'])

// The card tool, declared and matched as the step tool is.
const CARD_TOOL_NAME = new RegExp(`^${CARD_TOOL}$`)

const CARD_TOOL_SPEC = {
  name: 'scv_card',
  description:
    "Send what the next question's card in the SCV pane shows beside the question, right before you ask with AskUserQuestion. For a question that confirms requirements: goal, not_doing and check — one short line each, what you understood. For a question that confirms a result: evidence — project files a person can look at (png, jpg, jpeg, gif, webp, svg, mp4, webm, mov, html, pdf); any other file, a missing one or one outside the project is left out and named in the answer. It belongs to the next question only. Changes no file.",
  inputSchema: {
    type: 'object',
    properties: {
      goal: { type: 'string', description: 'One short line: the goal as you understood it' },
      not_doing: { type: 'string', description: 'One short line: what will not be done' },
      check: { type: 'string', description: 'One short line: how the result will be checked' },
      evidence: { type: 'array', items: { type: 'string' }, description: 'Project files a person can look at — picture, video, html or pdf — relative to the project or absolute' },
    },
    additionalProperties: false,
  },
}

// The open question is answered by whichever comes first: the conversation's own dialog (below), or the pane's card.
// An answer from the card is returned while the dialog still waits; the engine then ends the dialog.
const askedOrCard = async <R,>($: Api, input: Record<string, unknown>, below: Promise<R>): Promise<R> => {
  const fromCard = new Promise<string>(resolve => {
    cardGate.resolve = resolve
  })
  const fromBelow = below.then(result => ({ result }))
  const won = await Promise.race([fromBelow, fromCard.then(answer => ({ answer }))])
  cardGate.resolve = null
  if ('result' in won) return won.result
  // The dialog that still waits is cut by the engine once this returns: whatever it comes to is not an answer.
  void fromBelow.catch(() => undefined)
  const first = (await read($, openQuestion))?.questions[0]?.question ?? ''
  // SCV's own record of a choice hears only the dialog's answers: tell it of this one before the answer goes back.
  await recordChoice($, input.questions, first, won.answer)

  return { result: { questions: input.questions, answers: { [first]: won.answer } } } as R
}

// Tells SCV of a question answered from the card, the way the host tells it of one answered in the dialog. A failure
// costs only that record: the answer still goes back.
const recordChoice = async ($: Api, questions: unknown, question: string, answer: string) => {
  const shot = await read($, snapshot)
  const record = choiceRecordOf(shot.core, await $.session.id().catch(() => null), questions, question, answer)
  if (!record) return
  await $.process.run(record.argv, { ...(shot.cwd ? { cwd: shot.cwd } : {}), stdin: record.stdin, timeoutMs: 15_000 }).catch(() => undefined)
}


// Takes a job off the board when its end is heard, and writes the line it leaves in 'recently finished'.
const endJob = async ($: Api, end: JobEnd | null) => {
  if (!end) return
  await rememberBehind($).catch(() => undefined)
  const board = await read($, jobs)
  const ended = findJob(board, end.id)
  await update($, jobs, value => applyJobEvent(value, { kind: 'end', id: end.id }))
  if (!ended) return
  const at = await $.clock.now()
  await update($, doneLog, list => applyDone(list, doneLine(ended, end.how, at)))
}

// An output file up to this size is read whole and cut; a larger one is read by its end alone.
const WHOLE_READ_BYTES = 256 * 1024
// When each job's output file last changed, as this copy of the module saw it: an unchanged file is not read again.
const outputSeen = new Map<string, number>()

// Reads the last line of each running job's output, when the file changed since it was last read.
const readJobTails = async ($: Api) => {
  if (await read($, mirror)) return
  for (const job of (await read($, jobs)).jobs) {
    if (!job.output) continue
    const stat = await $.fs.stat(job.output).catch(() => undefined)
    if (!stat || outputSeen.get(job.id) === stat.mtimeMs) continue
    outputSeen.set(job.id, stat.mtimeMs)
    const tail =
      stat.size <= WHOLE_READ_BYTES
        ? tailOf((await readText($, job.output)) ?? '')
        : ((await $.process.run(['tail', '-c', '4000', job.output]).catch(() => undefined))?.stdout ?? '')
    const progress = progressOf(tail)
    if (!progress.line) continue
    const at = await $.clock.now()
    await update($, jobs, board => applyJobEvent(board, { kind: 'progress', id: job.id, at, ...progress }))
  }
}

const isOwnCall = (origin: { plugin: string }) => origin.plugin === 'scv-dashboard' || origin.plugin.startsWith('scv-dashboard@')

const openPane = ($: Api) => $.ui.open({ id: PANE, title: TITLE })

// The pane's drawings, counted where they are made. Kept here and not in the state: a drawing may write no state.
const paneDraws: PaneDraws = { asked: 0, done: 0, failed: 0, failure: null }

// Opens the pane and has it drawn anew. An open that finds the pane open only writes its title: a screen that lost
// its picture (the app loaded its window again) would keep an empty pane.
const redrawPane = async ($: Api) => {
  const before = { ...paneDraws }
  const opened = await openPane($)
  $.ui.invalidate('ui.render')

  return { before, opened }
}

// Waits until the pane asked for is drawn or has failed, a short while at most, and says which it was.
const DRAW_WAIT_MS = 3000
const DRAW_LOOK_MS = 100
const seeDrawn = async ($: Api, before: PaneDraws, isPlaced: boolean) => {
  const now = () => drawOutcome({ isPlaced, before, after: paneDraws })
  for (let waited = 0; waited < DRAW_WAIT_MS && (now() === 'waiting' || now() === 'unasked'); waited += DRAW_LOOK_MS) await $.clock.sleep(DRAW_LOOK_MS)

  return now()
}

// Where other sessions reach this one, read from the session files Claude Code keeps for each running session.
const sessionFiles = async ($: Api) =>
  (
    await $.process
      .run(['sh', '-c', 'for f in "${CLAUDE_CONFIG_DIR:-$HOME/.claude}"/sessions/*.json; do cat "$f"; echo; done'])
      .catch(() => undefined)
  )?.stdout ?? ''

const ownAddress = async ($: Api) => mirrorAddress(await sessionFiles($), await $.session.id())

// Notes this session's id and — only while another session has reported a step in this project, and at most once in
// KNOWN_GAP_MS — reads the sessions the host knows, so the band is this session's plan and the lines under it name
// the others. A viewer session keeps what the working session sent.
const seeSessions = async ($: Api) => {
  const id = await $.session.id().catch(() => null)
  if (id && !ownIds.includes(id)) ownIds.push(id)
  if (await read($, mirror)) return
  const own = [...ownIds]
  const at = await $.clock.now()
  if (!hasOthers(await read($, signals), own)) knownRead.list = []
  else if (knownRead.at === 0 || at - knownRead.at >= KNOWN_GAP_MS) {
    knownRead.at = at
    knownRead.list = knownSessions(await sessionFiles($))
  }
  const next: SessionsSeen = { own, known: knownRead.list }
  await put(await read($, sessionsSeen), was => (JSON.stringify(was) === JSON.stringify(next) ? was : next), change => update($, sessionsSeen, change))
}

// The working session's state a viewer session draws from; the viewer's own choices and clock stay its own.
const mirrorState = async ($: Api) => ({
  snapshot: await read($, snapshot),
  runs: await read($, runs),
  waiting: await read($, waiting),
  live: await read($, live),
  // A viewer draws the same jobs; where an output file sits on this computer is not its business.
  jobs: await read($, jobs).then(board => ({ jobs: board.jobs.map(({ output: _output, ...job }) => job), extra: board.extra })),
  doneLog: await read($, doneLog),
  tasks: await read($, tasks),
  history: await read($, history),
  stepLog: await read($, stepLog),
  stepFunctions: await read($, stepFunctions),
  signals: await read($, signals),
  sessionsSeen: await read($, sessionsSeen),
  permit: await read($, permit),
  stopped: await read($, stopped),
  agents: await read($, agents),
  since: await read($, since),
  limits: await read($, limits),
  // After 0.46.0: when those limits were heard, so a viewer says an old number's age too.
  limitsHeard: await read($, limitsHeard),
  contextFill: await read($, contextFill),
  // After 0.19.0: the tokens beside the fill, and Claude Code's compaction as read here with what the last press came to.
  contextSize: await read($, contextSize),
  compact: await read($, compact),
  compactNote: await read($, compactNote),
  place: await read($, place),
  hostName: sessionName(await sessionFiles($), await $.session.id()),
  inView: (await planInView($))?.slug ?? null,
  // After 0.5.0: what a viewer needs to draw the controls it may press, and what came of a press. acts: the acts this
  // session takes. A run's output goes as the lines a card shows; what SCV said each gear needs goes without the
  // gear index it was read under (the snapshot has that text already).
  acts: MIRROR_ACTS,
  light: await read($, light),
  lightSaid: await read($, lightSaid),
  branchPick: await read($, branchPick),
  placeNote: await read($, placeNote),
  paneNote: await read($, paneNote),
  toggleNote: await read($, toggleNote),
  wordsNote: await read($, wordsNote),
  // After 0.17.1: only how many things are gathered and the address of the page that is up — no item, no file path.
  // After 0.23.0: a row for each gallery too (its name, its state, its page's address).
  gallery: await read($, gallery),
  // After 0.23.0: the review card of the plan in view here — the flow picture, the recorded runs, the boxes' words —
  // under a mark of the whole; a viewer that was sent this mark gets the mark alone (pushPass).
  review: reviewWire(await read($, flowReview)),
  // After 0.24.0: the plan in view here that was made without a flow picture (null: none, or review material is off
  // or not made by the SCV installed here) — a viewer says so where the card would be.
  reviewNone: await read($, snapshot).then(async shot => reviewNoneOf(reviewModeOf(shot?.settingsText), shot?.hasReview === true, await read($, reviewNone))),
  // After 0.20.2: the version row as it stands here — a viewer draws it and its buttons act on this session.
  version: versionWire(await read($, versions), await read($, updateRun)),
  gearRuns: await read($, gearRuns).then(all => Object.fromEntries(Object.entries(all).map(([name, run]) => [name, { ...run, tail: wireTail(run.tail) }]))),
  gearForms: await read($, gearForms),
  gearOpen: await read($, gearOpen),
  gearAsks: await read($, gearAsks).then(async kept => (kept.index === ((await read($, snapshot)).gearsText ?? null) ? kept.byName : {})),
  gearRecent: await read($, gearRecent),
  gearLive: [...liveRuns.keys()],
  // After 0.35.0: this session's rows of the lead ledger — a viewer draws the same lead picture from them, with the
  // plans, the step signals and the session list above.
  lead: leadWire(await read($, leadLedger), (await read($, sessionsSeen)).own),
  // After 0.35.0: the plans those rows name that are archived here — the viewer lets the same finished scopes go.
  leadArchived: leadArchived(leadWire(await read($, leadLedger), (await read($, sessionsSeen)).own), await read($, leadArchivedPlans)),
  // After 0.36.0: what the app here says is at work — the viewer marks the same boxes as at work, and no other.
  leadSeen: await read($, leadSeenNow),
  // After 0.44.0: the plugins' order as its card stands here, and SCV's switch (null: none to press) — a viewer draws
  // them and their buttons act on this session.
  order: await orderNow($, isScvOn(await powerNow($))),
  power: powerWire(await powerNow($)),
  // After 0.7.2: the question open here with what was sent for its card — a viewer shows the card, with no button.
  ...((await read($, openQuestion)) ? { question: await read($, openQuestion), cardExtra: await read($, cardExtra) } : {}),
})

// sentAt: the working session's clock when it sent; a version before it sends none.
type MirrorState = Awaited<ReturnType<typeof mirrorState>> & { sentAt?: number }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const textOrNull = (value: unknown) => (typeof value === 'string' ? value : null)

// What a working session that takes presses sends with its state, taken as it stands there: the switches and notes
// of its cards, its gear runs and the blocks open under its gears. A state without the mark (an older working
// session) changes none of these — and this viewer then shows no control to press.
const takeControls = async ($: Api, state: Partial<MirrorState>) => {
  const acts = typeof state.acts === 'number' ? state.acts : 0
  await update($, hostActs, () => acts)
  await update($, hostGallery, () => takeGalleryWire(state.gallery))
  // the review card as the working session has it; a mark alone means "what you hold" (an older one sends none)
  await update($, hostReview, held => takeReviewWire(state.review, held))
  await update($, hostReviewNone, () => textOrNull(state.reviewNone))
  await update($, hostVersion, () => (acts >= MIRROR_ACTS_SWITCHES ? takeVersionWire(state.version) : null))
  await update($, hostOrder, () => (acts >= MIRROR_ACTS_ORDER ? parseOrderCard(state.order) : null))
  await update($, hostPower, () => (acts >= MIRROR_ACTS_ORDER ? takePower(state.power) : null))
  if (acts < MIRROR_ACTS_MIN) return
  await update($, light, () => parseLight(state.light))
  await update($, lightSaid, () => textOrNull(state.lightSaid))
  await update($, branchPick, () => (Array.isArray(state.branchPick) ? state.branchPick.filter((one): one is string => typeof one === 'string') : null))
  await update($, placeNote, () => textOrNull(state.placeNote))
  await update($, paneNote, () => textOrNull(state.paneNote))
  await update($, toggleNote, () => textOrNull(state.toggleNote))
  await update($, wordsNote, () => textOrNull(state.wordsNote))
  await update($, compactNote, () => textOrNull(state.compactNote))
  await update($, gearRuns, () => (isRecord(state.gearRuns) ? (state.gearRuns as Record<string, GearRun>) : {}))
  await update($, gearForms, () => (isRecord(state.gearForms) ? (state.gearForms as Record<string, GearForm>) : {}))
  await update($, gearAsks, () => ({ index: state.snapshot?.gearsText ?? null, byName: isRecord(state.gearAsks) ? (state.gearAsks as Record<string, string>) : {} }))
  await update($, gearRecent, () => (Array.isArray(state.gearRecent) ? state.gearRecent.filter((one): one is string => typeof one === 'string') : []))
  await update($, hostLive, () => (Array.isArray(state.gearLive) ? state.gearLive.filter((one): one is string => typeof one === 'string') : []))
  const open = textOrNull(state.gearOpen)
  if (hostGear.open !== open) {
    hostGear.open = open
    await update($, gearOpen, () => open)
  }
  // a block that is gone there (run, answered, closed) takes the values picked for it here with it
  const blocks = await read($, gearForms)
  await update($, viewPicks, picks => (Object.keys(picks).every(name => blocks[name]?.kind === 'values') ? picks : Object.fromEntries(Object.entries(picks).filter(([name]) => blocks[name]?.kind === 'values'))))
}

// A viewer session lets go of what it drew of a working session's cards: before another session's state is asked
// for, and when the mirror is switched off (then its own switch and gear list come back from its store).
const dropControls = async ($: Api, isOwnAgain: boolean) => {
  hostGear.open = undefined
  await update($, hostActs, () => 0)
  await update($, hostGallery, () => null)
  await update($, hostReview, () => null)
  await update($, hostReviewNone, () => null)
  await update($, hostVersion, () => null)
  await update($, hostOrder, () => null)
  await update($, hostPower, () => null)
  await update($, hostLive, () => [])
  await update($, viewPicks, () => ({}))
  await update($, actNote, () => null)
  await update($, gearRuns, () => ({}))
  await update($, gearForms, () => ({}))
  await update($, gearOpen, () => null)
  await update($, gearAsks, () => ({ index: null, byName: {} }))
  await update($, branchPick, () => null)
  await update($, placeNote, () => null)
  await update($, paneNote, () => null)
  await update($, toggleNote, () => null)
  await update($, wordsNote, () => null)
  await update($, lightSaid, () => null)
  await update($, compact, () => null)
  await update($, compactNote, () => null)
  // the two cards' own state is let go; whether each is folded stays as this session's folds say
  const foldsNow = await read($, folds)
  await update($, wordsView, () => ({ ...NO_WORDS_VIEW, isOpen: !foldsNow.words }))
  await update($, gearsView, () => ({ ...NO_GEARS_VIEW, isFolded: foldsNow.gears }))
  clearWordsTyped()
  typedValues.clear()
  if (!isOwnAgain) return
  const keptLight = await $.store.get(LIGHT_KEY).catch(() => undefined)
  const inFile = lightInFile(await read($, snapshot))
  await update($, light, () => inFile ?? parseLight(keptLight))
  await readCompact($)
}

// Takes a state another session sent, while this session is mirroring; anything else is dropped.
// A state sent before the newest one taken (one held up on the way) is dropped too, so it cannot draw an older plan.
const takeMirror = async ($: Api, body: string) => {
  const mirrored = await read($, mirror)
  if (!mirrored) return
  let state: MirrorState
  try {
    state = JSON.parse(body) as MirrorState
  } catch {
    return
  }
  if (!Array.isArray(state?.snapshot?.plans)) return
  const sentAt = typeof state.sentAt === 'number' ? state.sentAt : undefined
  if (sentAt !== undefined && mirrored.hostAt !== undefined && sentAt < mirrored.hostAt) return
  const workedOn = (await viewNow($)).current?.slug ?? null
  await update($, snapshot, () => state.snapshot)
  await update($, runs, () => state.runs ?? [])
  await update($, waiting, () => state.waiting ?? null)
  const openThere = questionFromWire(state.question)
  await update($, openQuestion, () => openThere)
  await update($, cardExtra, () => (openThere ? cardExtraFromWire(state.cardExtra) : null))
  await update($, live, () => state.live ?? { isWorking: false, turnStartedAt: 0, tool: null })
  await update($, jobs, () => (Array.isArray(state.jobs?.jobs) ? { jobs: state.jobs.jobs, extra: Number(state.jobs.extra) || 0 } : { jobs: [], extra: 0 }))
  await update($, doneLog, () => (Array.isArray(state.doneLog) ? state.doneLog : []))
  await update($, tasks, () => state.tasks ?? [])
  await update($, history, () => state.history ?? [])
  await update($, stepLog, () => state.stepLog ?? {})
  await update($, stepFunctions, () => state.stepFunctions ?? {})
  await update($, signals, () => state.signals ?? [])
  await update($, sessionsSeen, () => state.sessionsSeen ?? { own: [], known: [] })
  await update($, permit, () => state.permit ?? null)
  await update($, stopped, () => state.stopped ?? null)
  await update($, agents, () => state.agents ?? [])
  await update($, since, () => state.since ?? null)
  await update($, limits, () => state.limits ?? [])
  const limitsAt = isRecord(state.limitsHeard) ? state.limitsHeard.at : undefined
  await update($, limitsHeard, () => (typeof limitsAt === 'number' || limitsAt === null ? { at: limitsAt } : null))
  await update($, contextFill, () => (typeof state.contextFill === 'number' ? state.contextFill : null))
  const size = state.contextSize
  await update($, contextSize, () => (isRecord(size) && typeof size.tokens === 'number' && typeof size.window === 'number' ? { tokens: size.tokens, window: size.window } : null))
  await update($, compact, () => parseCompact(state.compact))
  await update($, place, () => (state.place && typeof state.place === 'object' ? state.place : NO_PLACE))
  await update($, hostInView, () => (typeof state.inView === 'string' ? state.inView : null))
  // the working session's lead rows (a version before 0.35.0 sends none: no lead picture here)
  const leadThere = typeof state.lead === 'string' ? state.lead : ''
  await update($, leadLedger, was => (was === leadThere ? was : leadThere))
  await setLeadArchived($, Array.isArray(state.leadArchived) ? state.leadArchived.filter((one: unknown): one is string => typeof one === 'string') : [])
  await setLeadSeen($, parseLeadSeen(state.leadSeen))
  await takeControls($, state)
  // the work there moved to another plan: a plan picked here to look at is let go, so this pane follows the work
  if (mirrored.at !== 0 && hasMovedPlan(workedOn, (await viewNow($)).current?.slug ?? null)) await update($, chosen, () => null)
  // the answer to a press sent from here has come (or a newer state has): the line that waited for it goes
  await update($, actNote, () => null)
  const at = await $.clock.now()
  const name = typeof state.hostName === 'string' ? state.hostName : (mirrored.name ?? null)
  if (mirrored.at === 0) $.ui.toast((await sayOf($))(`SCV: ${hostLabel(mirrored.host, name)} 의 상태를 받았습니다`))
  await update($, mirror, value => (value ? { ...value, at, name, ...(sentAt !== undefined ? { hostAt: sentAt } : {}) } : value))
}

// One pass: the state to each viewer when it changed and the gap passed (isMirrorDue); a viewer that keeps failing
// is let go. answerTo: a viewer whose press was just done here — it is sent the state now, changed or not and
// whatever the gap, so its pane shows what came of the press.
const pushPass = async ($: Api, answerTo?: string) => {
  const state = await mirrorState($)
  // The review card's picture and log are large and change seldom: what is compared, and what goes to a viewer that
  // was sent them already, carries their mark alone — so a state that changed elsewhere does not send them again.
  const light = { ...state, review: reviewWireMark(state.review) }
  const body = JSON.stringify(light)
  const at = await $.clock.now()
  // The send time rides along but is not compared, so an unchanged state is still not sent again.
  const wireOf = (isHeld: boolean) => JSON.stringify({ ...(isHeld ? light : state), sentAt: at })
  for (const [address, last] of Object.entries(await read($, viewers))) {
    if (address !== answerTo && !isMirrorDue(last, body, at, MIRROR_GAP_MS)) continue
    const sent = await $.session
      .send({ to: { sessionId: address }, text: mirrorText({ kind: 'state', body: wireOf(state.review !== null && last.review === state.review.mark) }) })
      .catch((error: unknown) => ({ isDelivered: false as const, reason: String(error) }))
    await update($, viewers, value => {
      const { [address]: current, ...rest } = value
      if (!current) return value
      if (sent.isDelivered) return { ...rest, [address]: { sent: body, at, misses: 0, ...(state.review ? { review: state.review.mark } : {}) } }

      return current.misses + 1 >= MIRROR_MISSES ? rest : { ...rest, [address]: { ...current, misses: current.misses + 1 } }
    })
  }
}

// Sends the state to the viewers, one pass at a time: a call made while a pass runs waits for it and then makes its
// own, so a viewer that just asked (or just pressed) is never left out because the timer's pass was under way.
// While a pass already waits its turn, a call that carries no answer adds none — that pass sends what is due.
// The viewers live in the session's state, so a reload of the mod keeps sending to them.
let pushChain: Promise<unknown> = Promise.resolve()
let pushesWaiting = 0

const pushMirror = ($: Api, answerTo?: string): Promise<void> => {
  if (pushesWaiting > 0 && !answerTo) return pushChain.then(() => undefined)
  pushesWaiting += 1
  const pass = pushChain.then(async () => {
    pushesWaiting -= 1
    if (Object.keys(await read($, viewers)).length > 0) await pushPass($, answerTo)
  })
  pushChain = pass.catch(() => undefined)

  return pass
}

// What a viewer pressed, done on this side with the functions this session's own buttons call. Every name is one
// this session lists itself (a gear of its index, a branch of its repository, an entry of its dictionary); a value
// only ever becomes a value — the value part of one command word, a field after its flag, or standard input.
const doAct = async ($: Api, act: Exclude<MirrorAct, { do: 'fill' }>, address: string) => {
  const shot = await read($, snapshot)
  const isListed = (name: string) => parseGears(shot.gearsText).some(one => one.name === name)
  switch (act.do) {
    case 'askMode':
      return parseAskMode(shot.settingsText) === act.to ? undefined : switchAskMode($, act.to)
    case 'lightSwitch':
      return setLight($, one => ({ ...one, isOn: act.isOn }))
    case 'lightMark':
      return setLight($, one => moveLight(one, act.percent))
    case 'compactSwitch':
      return switchCompact($, act.isOn)
    case 'compactMark': {
      const tokens = act.tokens

      return moveCompact($, now => (tokens === null ? null : compactStep(tokens, 0, now.window)))
    }
    case 'gearPress':
      return isListed(act.name) ? pressRun($, act.name, act.canType) : undefined
    case 'gearSubmit':
      return isListed(act.name) ? submitValues($, act.name, { values: act.values, input: act.input }) : undefined
    case 'gearConfirm':
      return isListed(act.name) ? answerConfirm($, act.name, act.isYes) : undefined
    case 'gearStop':
      return isListed(act.name) ? stopGear($, act.name) : undefined
    // a stopped run is named by its token: only one this session's own state folders hold is touched
    case 'gearGoOn':
      return goOnRun($, act.token)
    case 'gearDrop':
      return gearRunRows(shot.gearRunFiles).some(one => one.token === act.token) ? dropRun($, act.token) : undefined
    case 'gearRemove':
      return isListed(act.name) ? removeGear($, act.name, true) : undefined
    case 'branchList':
      return Boolean(await read($, branchPick)) === act.isOpen ? undefined : openBranches($)
    case 'branchPick': {
      const names = (await read($, branchPick)) ?? (await listBranches($))
      if (!names.includes(act.to)) return void (await update($, placeNote, () => `브랜치를 바꾸지 않음 — 이 저장소에 없는 이름: ${act.to}`))

      return switchBranch($, act.to)
    }
    case 'wordsSave':
      return void (await saveWord($, { avoid: act.avoid, use: act.use, forms: act.forms }, act.was))
    case 'wordsRemove':
      return removeWord($, act.avoid)
    case 'lang':
      return setLang($, act.to)
    // only publishes the page: the app that shows it is the viewer's own
    case 'galleryOpen':
      return void (await runGallery($, true, true))
    case 'reviewMode':
      return shot.hasReview && reviewModeOf(shot.settingsText) !== act.to ? switchReview($, act.to) : undefined
    case 'orderMode':
      return setOrderMode($, act.to)
    case 'orderNames': {
      const shown = ((await orderNow($))?.order ?? []).map(one => one.id)

      return setOrderNames(
        $,
        act.names.filter(name => shown.includes(name)),
      )
    }
    case 'power':
      return isScvOn(await powerNow($)) === (act.to === 'on') ? undefined : switchPower($, act.to)
    case 'variants':
      return shot.hasVariants ? switchVariants($, variantsArgs(act.to)) : undefined
    case 'gearAsk':
      return isListed(act.name) ? switchGearConfirm($, act.name, act.to) : undefined
    // The version row's buttons can each take a while (the network, the update engine), so the press is answered at
    // once with the state as it stands, and what came of it is sent to that viewer when it ends.
    case 'version': {
      const run = act.press === 'update' ? pressUpdate($) : act.press === 'reload' ? pressReload($) : pressCheck($)
      void run
        .catch(() => undefined)
        .then(() => pushMirror($, address))
        .catch(() => undefined)

      return undefined
    }
  }
}

// Does what a viewer pressed, on this side: only for a viewer this session sends to. For the next command the
// message names the plan, never the command — this session works the command out for that plan itself. Any other
// act is done by doAct, noted in this session's own pane, and answered at once with the state as it then stands.
// A session that itself mirrors another draws that session's cards, so nothing there is its own to change.
const takeAct = async ($: Api, address: string, act: MirrorAct) => {
  if (!(address in (await read($, viewers)))) return
  if (act.do === 'fill') {
    const command = (await actionInView($, act.slug))?.command
    if (!command) return
    const isFilled = await fillPrompt($, command)

    return void (await update($, note, () => (isFilled ? `입력창에 넣음 (거울에서): ${command}` : `입력창에 못 넣음 — ${command}`)))
  }
  if (await read($, mirror)) return
  await doAct($, act, address).catch(() => undefined)
  const at = await $.clock.now()
  const language = langFromSettings((await read($, snapshot)).settingsText)
  await update($, fromMirror, () => fromMirrorLine(act, at, offsetAt(at), language))
  await pushMirror($, address)
}

// Asks the working session to send its state here; `previous` is the mirror as it stood, for a failed ask to put back.
// A fresh ask (the person typed /scv-mirror) starts over: what was drawn before is not shown as the host's state.
const askMirror = async ($: Api, host: string, isFresh = false) => {
  const own = await ownAddress($)
  const previous = await read($, mirror)
  const at = await $.clock.now()
  const isSame = !isFresh && previous?.host === host
  // A pick made for another session's plans, or an earlier one, would hide the plan the host is working in.
  if (!isSame) {
    await update($, chosen, () => null)
    await update($, hostInView, () => null)
    await dropControls($, false)
  }
  await update($, mirror, value => (isSame && value ? { ...value, askedAt: at, from: own.address } : { host, at: 0, askedAt: at, from: own.address }))
  const sent = await $.session.send({ to: { sessionId: host }, text: mirrorText({ kind: 'hello', address: own.address }) })

  return { own, sent, previous }
}

// Sent from a Remote Control viewer, the answer is the only part that reaches it, so it says how to see the pane there.
// A closed pane stays closed until one of these two commands opens it.
const openByCommand = async ($: Api) => {
  const { before, opened } = await redrawPane($)
  const outcome = await seeDrawn($, before, opened.isPlaced)
  const { head, lines } = openAnswer(outcome, { failure: paneDraws.failure, reason: opened.isPlaced ? undefined : opened.reason })
  const say = await sayOf($)
  const own = await ownAddress($)
  const reach = own.isRemote ? '' : ' (Remote Control이 꺼져 있어 이 컴퓨터 안에서만 닿습니다)'

  return {
    text: `${[head, ...lines.map(line => `${say(line)}.`)].join(' ')} 이 세션을 다른 기기 앱에서 보려면, 그 기기에서 연 다른 세션에서: /scv-mirror ${own.address}${reach}`,
  }
}

// ── a gear run from the pane, with no model (0.4.0) ──────────────────────────

// What the person typed into a gear's fields, by gear then by field (an argument's name, or DATA_FIELD for the data
// that goes in on standard input). Kept outside the drawn state, so a keystroke redraws nothing.
const DATA_FIELD = '<data>'
const typedValues = new Map<string, Record<string, string>>()
const noteTyped = (name: string, field: string, value: string) => void typedValues.set(name, { ...typedValues.get(name), [field]: value })

// A run under way, as this copy of the module holds it: how to end it (ending the stream ends the child), what it
// wrote so far (out: standard output alone; all: with its error lines), and what of it was last copied to the drawn state.
// SCV hands a step's output on only when the step ends, so while a step runs its last line is read from the run's
// own state folder (dir; found as the folder that was not there before the start: before), an unchanged file not
// read again (fileAt: when the file read last had changed; fileTail: its end).
type LiveRun = {
  end: (() => void) | null
  out: string
  all: string
  isStopped: boolean
  flushedAt: number
  flushedLine: string
  before: string[]
  dir: string | null
  fileAt: number
  fileTail: string
}
const liveRuns = new Map<string, LiveRun>()
const KEEP_CHARS = 64 * 1024
// Where SCV keeps a run's state while it runs: a folder per run, the running step's output in `next` and `err`.
const gearStateDir = (cwd: string) => `${cwd ? `${cwd}/` : ''}scv/journal/.gear-run`

type GearFrom = 'card' | 'band'
// One run to start or go on with. first: the command to start (null when it goes on from a stop). wait: the stopped
// step the person just said yes to. teeth: the steps named in the text that yes was given on.
type GearGo = { name: string; from: GearFrom; startedAt: number; first: { argv: string[]; input: string } | null; wait: GearWait | null; teeth: string[] }

const closeForm = ($: Api, name: string) => update($, gearForms, ({ [name]: _closed, ...rest }) => rest)
const openForm = ($: Api, name: string, form: GearForm) => update($, gearForms, all => ({ ...all, [name]: form }))

// What a gear needs set, read once through SCV's own `ask` and kept while the gear index reads the same.
const readGearAsk = async ($: Api, shot: Snapshot, name: string) => {
  if (!shot.core || !isGearName(name)) return null
  const index = shot.gearsText ?? null
  const kept = await read($, gearAsks)
  const known = kept.index === index ? kept.byName[name] : undefined
  if (known !== undefined) return parseAsk(known)
  const ran = await $.process
    .run(['bash', `${shot.core}/scripts/gear.sh`, 'ask', name], { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 })
    .catch(() => undefined)
  // the command could not be started (or did not end in time): nothing is kept, the next press tries again
  if (!ran) return null
  const asked = ran.exitCode === 0 ? parseAsk(ran.stdout) : null
  const isRead = asked !== null && asked.name === name
  // an answer that is not the gear's values (an older SCV has no `ask`) is kept as empty: the gear's line then
  // offers the conversation instead of a run
  await update($, gearAsks, value => ({ index, byName: { ...(value.index === index ? value.byName : {}), [name]: isRead ? ran.stdout : '' } }))

  return isRead ? asked : null
}

// Copies a run's last line into the drawn state: when it changed, and a second apart at most (the refresh timer
// brings the rest), so a command that writes fast does not redraw the pane for every piece.
const flushRun = async ($: Api, name: string, liveRun: LiveRun) => {
  const tail = liveRun.all.trim() ? tailOf(liveRun.all) : liveRun.fileTail
  const line = progressOf(tail).line
  if (line === liveRun.flushedLine) return
  const at = await $.clock.now()
  if (liveRun.flushedAt !== 0 && at - liveRun.flushedAt < 1000) return
  liveRun.flushedLine = line
  liveRun.flushedAt = at
  await update($, gearRuns, all => {
    const run = all[name]

    return run && run.exitCode === null && !run.isStopped ? { ...all, [name]: { ...run, tail } } : all
  })
}

// The end of the running step's output, from the run's state folder: the one of its two files (output, errors) that
// changed last. The folder is the one that appeared after the start (when SCV wrote the gear's name in it, that
// name must be this gear's). Read only when the file changed since the last look, and a large one by its end alone.
const readRunFile = async ($: Api, name: string, liveRun: LiveRun) => {
  const state = gearStateDir((await read($, snapshot)).cwd)
  if (!liveRun.dir) {
    const fresh = (await $.fs.list(state).catch(() => []))
      .filter(one => one.kind === 'dir' && !liveRun.before.includes(one.name))
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
    for (const one of fresh) {
      const owner = await readText($, `${state}/${one.name}/name`)
      if (owner !== null && owner.trim() !== name) continue
      liveRun.dir = `${state}/${one.name}`
      break
    }
  }
  if (!liveRun.dir) return
  const files = await Promise.all(['next', 'err'].map(async file => ({ full: `${liveRun.dir}/${file}`, stat: await $.fs.stat(`${liveRun.dir}/${file}`).catch(() => undefined) })))
  const newest = files.filter(one => one.stat?.kind === 'file' && one.stat.size > 0).sort((a, b) => (b.stat?.mtimeMs ?? 0) - (a.stat?.mtimeMs ?? 0))[0]
  if (!newest?.stat || newest.stat.mtimeMs === liveRun.fileAt) return
  liveRun.fileAt = newest.stat.mtimeMs
  liveRun.fileTail =
    newest.stat.size <= WHOLE_READ_BYTES
      ? tailOf((await readText($, newest.full)) ?? '')
      : ((await $.process.run(['tail', '-c', '4000', newest.full]).catch(() => undefined))?.stdout ?? '')
}

// Each refresh: the runs under way are looked at again — the running step's last line, then the drawn state.
const flushRuns = async ($: Api) => {
  await noteRunSteps($).catch(() => undefined)
  for (const [name, liveRun] of liveRuns) {
    if (liveRun.isStopped) continue
    await readRunFile($, name, liveRun).catch(() => undefined)
    await flushRun($, name, liveRun)
  }
}

// Runs one command of a gear run to its end: its exit code and what it wrote. The child lives as long as this loop
// reads it — a stop ends the stream, which ends the child, and the fixed launcher takes down what the child started;
// the module unloading (the session's end) ends it the same way. What the person typed is in `input` or is the
// value part of one word of `argv`, never anything else.
const runToEnd = async ($: Api, name: string, liveRun: LiveRun, argv: readonly string[], input: string, cwd: string | undefined, dir: string | null) => {
  liveRun.out = ''
  liveRun.all = ''
  liveRun.fileTail = ''
  liveRun.fileAt = 0
  liveRun.dir = dir
  liveRun.before = dir ? [] : (await $.fs.list(gearStateDir(cwd ?? '')).catch(() => [])).map(one => one.name)
  if (liveRun.isStopped) return { code: null, out: '', all: '' }
  try {
    const stream = $.process.spawn({ argv: gearLaunchArgv(argv), ...(cwd ? { cwd } : {}), input })
    liveRun.end = () => void Promise.resolve(stream.return({ code: null, signal: 'SIGTERM' })).catch(() => undefined)
    let step = await stream.next()
    while (!step.done && !liveRun.isStopped) {
      const piece = step.value
      if (piece.stream === 'stdout') liveRun.out = `${liveRun.out}${piece.text}`.slice(-KEEP_CHARS)
      liveRun.all = `${liveRun.all}${piece.text}`.slice(-KEEP_CHARS)
      await flushRun($, name, liveRun)
      step = await stream.next()
    }

    return { code: step.done ? step.value.code : null, out: liveRun.out, all: liveRun.all }
  } catch (error) {
    return { code: 1, out: liveRun.out, all: `${liveRun.all}\n시작하지 못했거나 끊김 — ${String(error)}` }
  } finally {
    liveRun.end = null
  }
}

// The step list and the step a run was at, as last noted: they stay with the run when it ends.
const keptSteps = (run: GearRun | undefined) => (run?.token ? { token: run.token, steps: run.steps ?? null, at: run.at ?? null } : {})

// A run's end: its result stays on the gear's card. A long run is announced once; a short one started from the band
// above the prompt box (the pane may be out of sight) says so in a toast.
const endRun = async ($: Api, go: GearGo, how: { code: number; tail: string }) => {
  const at = await $.clock.now()
  await noteRunSteps($).catch(() => undefined)
  await update($, gearRuns, all => ({ ...all, [go.name]: { ...keptSteps(all[go.name]), startedAt: go.startedAt, endedAt: at, tail: tailOf(how.tail), exitCode: how.code, isStopped: false } }))
  await syncRuns($).catch(() => undefined)
  const took = at - go.startedAt
  const gear = parseGears((await read($, snapshot)).gearsText).find(one => one.name === go.name)
  const said = buildAlertText([
    `기어 ${how.code === 0 ? '끝남' : `실패(종료 코드 ${how.code})`} — ${cutLine(gear?.does || go.name, 34)}`,
    took >= 1000 ? formatDuration(took) : null,
  ])
  if (took >= GEAR_RUN_MS) return alert($, said)
  if (go.from === 'band') await Promise.resolve($.ui.toast((await sayOf($))(`SCV: ${said}`))).catch(() => undefined)
}

// A run that stands before a step the person has not said yes to: the card asks, with that step's own lines.
const waitAt = async ($: Api, go: GearGo, stop: ConfirmStop) => {
  const at = await $.clock.now()
  await syncRuns($).catch(() => undefined)
  await noteRunSteps($).catch(() => undefined)
  await update($, gearRuns, all => ({ ...all, [go.name]: { ...keptSteps(all[go.name]), startedAt: go.startedAt, endedAt: at, tail: '', exitCode: 11, isStopped: false } }))
  await openForm($, go.name, {
    kind: 'confirm',
    from: go.from,
    picked: {},
    input: '',
    lines: stopLines(stop),
    teeth: [stop.tooth],
    wait: { token: stop.token, step: stop.step },
    startedAt: go.startedAt,
  })
}

// Follows a gear run to its end. A run that stops before a step that reaches outside (exit code 11) goes on only
// with the person's go-ahead for that step: the press just made counts once, and only when the text it was made on
// named the step (teeth) — then SCV's own confirm command writes the answer down and resume runs the step. For any
// other stop the card asks again. No other way leads past such a step.
const driveGear = async ($: Api, go: GearGo, liveRun: LiveRun) => {
  const shot = await read($, snapshot)
  const core = shot.core
  if (!core) return
  const cwd = shot.cwd || undefined
  await update($, gearRuns, all => ({ ...all, [go.name]: { startedAt: go.startedAt, endedAt: null, tail: '', exitCode: null, isStopped: false } }))
  await closeForm($, go.name)
  let next = go.first
  let said = go.wait
  let teeth = go.teeth
  // a run that goes on from a stop keeps its state folder, named by its token
  let dir: string | null = null
  for (;;) {
    if (said) {
      const confirm = gearConfirmArgv(core, said.token, said.step, true)
      const wrote = confirm ? await $.process.run(confirm, { ...(cwd ? { cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined) : undefined
      const resume = gearResumeArgv(core, said.token)
      if (!resume || !wrote?.stdout.includes(`GEAR_CONFIRMED: ${said.token}:${said.step}`)) {
        return endRun($, go, { code: 1, tail: '확인을 적지 못해 밖으로 나가는 단계를 돌리지 않음' })
      }
      next = { argv: resume, input: '' }
      dir = `${gearStateDir(cwd ?? '')}/${said.token}`
      said = null
    }
    if (!next) return
    const ended = await runToEnd($, go.name, liveRun, next.argv, next.input, cwd, dir)
    if (liveRun.isStopped) return
    const halted = ended.code === 11 ? confirmStop(ended.out) : null
    if (!halted) return endRun($, go, { code: ended.code ?? 1, tail: ended.code === 0 ? ended.out : ended.all })
    if (!teeth.includes(halted.tooth)) return waitAt($, go, halted)
    teeth = []
    said = { token: halted.token, step: halted.step }
  }
}

// Starts a run (or goes on with a stopped one) and leaves it running: the press that started it returns at once.
const beginRun = async ($: Api, go: Omit<GearGo, 'startedAt'> & { startedAt?: number }) => {
  const liveRun: LiveRun = { end: null, out: '', all: '', isStopped: false, flushedAt: 0, flushedLine: '', before: [], dir: null, fileAt: 0, fileTail: '' }
  liveRuns.set(go.name, liveRun)
  typedValues.delete(go.name)
  const startedAt = go.startedAt ?? (await $.clock.now())
  await noteGearUse($, go.name)
  await update($, gearOpen, () => go.name)
  void driveGear($, { ...go, startedAt }, liveRun)
    .catch(() => undefined)
    .finally(() => {
      if (liveRuns.get(go.name) === liveRun) liveRuns.delete(go.name)
    })
  await syncFlowBeat($).catch(() => undefined)
}

// The person's stop: the card says so at once, and the stream's end takes the child (and what it started) down.
const stopGear = async ($: Api, name: string) => {
  const liveRun = liveRuns.get(name)
  if (!liveRun || liveRun.isStopped) return
  liveRun.isStopped = true
  liveRun.end?.()
  liveRuns.delete(name)
  const at = await $.clock.now()
  await update($, gearRuns, all => {
    const run = all[name]

    return run ? { ...all, [name]: { ...run, endedAt: at, tail: liveRun.all.trim() ? tailOf(liveRun.all) : liveRun.fileTail, isStopped: true } } : all
  })
}

// The question before a gear that reaches outside is started: which of its steps go out, and with which values.
const openConfirm = async ($: Api, shot: Snapshot, name: string, from: GearFrom, picked: Record<string, string>, input: string) => {
  const steps = outwardSteps(await readText($, `${shot.cwd ? `${shot.cwd}/` : ''}scv/gears/${name}/GEAR.md`), shot.gearsText)
  const asked = await readGearAsk($, shot, name)
  const words = (shot.core ? gearRunArgv(shot.core, name, picked, asked?.args ?? []) : null)?.slice(4) ?? []
  const startedAt = await $.clock.now()
  await openForm($, name, { kind: 'confirm', from, picked, input, lines: confirmLines(steps, words), teeth: steps.map(step => step.name), wait: null, startedAt })
  await update($, gearOpen, () => name)
}

// A press on a gear's run button, or on 사용함 above the prompt box: what it leads to (runPlan), with the first step
// done — the gear started here, its values block opened, or its question opened. 'chat' is the caller's to hand on.
const pressGear = async ($: Api, name: string, from: GearFrom, canType: boolean): Promise<RunPlan> => {
  const shot = await read($, snapshot)
  const gear = parseGears(shot.gearsText).find(one => one.name === name)
  if (!gear || !shot.core || !isGearName(name) || (await read($, mirror))) return 'chat'
  if (liveRuns.has(name)) return 'run'
  // a gear with a judgment step is Claude's to run: nothing is read or started for it here
  if (gear.mark === 'judge') return 'chat'
  const asked = await readGearAsk($, shot, name)
  if (!asked) return 'chat'
  const plan = runPlan({ mark: gear.mark, isConfirmOff: gear.isConfirmOff, args: asked.args, hasInput: asked.hasInput, chosen: null, canType })
  if (plan === 'chat') return plan
  await update($, paneNote, () => null)
  // used: it moves to the front of the list, so its line (and the block opened under it) is among those shown
  await noteGearUse($, name)
  if (plan === 'run') {
    const argv = gearRunArgv(shot.core, name)
    if (argv) await beginRun($, { name, from, first: { argv, input: '' }, wait: null, teeth: [] })
  } else if (plan === 'confirm') {
    await openConfirm($, shot, name, from, {}, '')
  } else {
    typedValues.delete(name)
    const picked = Object.fromEntries(asked.args.flatMap(arg => (arg.isOpen && argChoices(arg.desc, arg.value).kind === 'buttons' ? [[arg.name, arg.value]] : [])))
    await openForm($, name, { kind: 'values', from, picked })
    await update($, gearOpen, () => name)
  }

  return plan
}

// 이 값으로 실행: the values as set — a button's pick, what was typed, else the value as it stood — then the run, or
// first the question when the gear reaches outside.
const submitValues = async ($: Api, name: string, given?: { values: Record<string, string>; input: string }) => {
  const form = (await read($, gearForms))[name]
  const shot = await read($, snapshot)
  const gear = parseGears(shot.gearsText).find(one => one.name === name)
  const asked = await readGearAsk($, shot, name)
  if (!form || form.kind !== 'values' || !gear || !asked || !shot.core || liveRuns.has(name)) return
  // given: the values set in a viewer session's pane (picked and typed there), sent with its press
  const typed = given ? given.values : (typedValues.get(name) ?? {})
  const chosen = Object.fromEntries(asked.args.filter(arg => arg.isOpen).map(arg => [arg.name, typed[arg.name] ?? form.picked[arg.name] ?? arg.value]))
  const input = asked.hasInput ? (given ? given.input : (typed[DATA_FIELD] ?? '')) : ''
  const plan = runPlan({ mark: gear.mark, isConfirmOff: gear.isConfirmOff, args: asked.args, hasInput: asked.hasInput, chosen, canType: true })
  if (plan === 'confirm') return openConfirm($, shot, name, form.from, chosen, input)
  const argv = plan === 'run' ? gearRunArgv(shot.core, name, chosen, asked.args) : null
  if (argv) await beginRun($, { name, from: form.from, first: { argv, input }, wait: null, teeth: [] })
}

// The answer to a gear's question. 실행: the run starts (or goes on from the step it waits at) — the go-ahead is
// then written down through SCV's own confirm command when the run reaches that step. 취소: nothing runs; a run
// that was waiting has the refusal written down the same way.
const answerConfirm = async ($: Api, name: string, isYes: boolean) => {
  const form = (await read($, gearForms))[name]
  const shot = await read($, snapshot)
  if (!form || form.kind !== 'confirm' || !shot.core || liveRuns.has(name)) return
  await closeForm($, name)
  if (!isYes) {
    const refuse = form.wait ? gearConfirmArgv(shot.core, form.wait.token, form.wait.step, false) : null
    if (refuse) await $.process.run(refuse, { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined)
    // a newer SCV ends the run at a refusal: its folder is gone, and with it the line that says it waits
    if (refuse) await syncRuns($).catch(() => undefined)

    return void (await update($, paneNote, () => (form.wait ? '실행하지 않음 — 밖으로 나가는 단계는 돌지 않았습니다' : '실행하지 않음 — 아무것도 돌지 않았습니다')))
  }
  if (form.wait) return beginRun($, { name, from: form.from, startedAt: form.startedAt, first: null, wait: form.wait, teeth: [] })
  const asked = await readGearAsk($, shot, name)
  const argv = gearRunArgv(shot.core, name, form.picked, asked?.args ?? [])
  if (argv) await beginRun($, { name, from: form.from, first: { argv, input: form.input }, wait: null, teeth: form.teeth })
}

// The runs that wait for the person now, read anew from their folders.
const waitsNow = async ($: Api) => {
  await syncRuns($).catch(() => undefined)
  const shot = await read($, snapshot)

  return { shot, waits: waitRows(gearRunRows(shot.gearRunFiles), await $.clock.now()) }
}

// 이어가기, on a waiting run's line: its gear opens with the question of that step — 실행 or 취소 — for the run as
// its folder names it (one started in the conversation too). Nothing runs by this press: the step runs only after
// 실행, through answerConfirm, as for a run this pane stopped itself.
const goOnRun = async ($: Api, token: string) => {
  const { shot, waits } = await waitsNow($)
  const row = waits.find(one => one.token === token)
  if (!row) return void (await update($, paneNote, () => '이어갈 수 없음 — 이미 끝났거나 버린 실행입니다'))
  const name = row.gear
  if (!shot.core || !parseGears(shot.gearsText).some(one => one.name === name)) return void (await update($, paneNote, () => `이어갈 수 없음 — 목록에 없는 기어: ${name}`))
  await update($, gearsView, one => ({ ...one, isFolded: false, asking: null, refusal: null }))
  if (liveRuns.has(name)) return void (await update($, gearOpen, () => name))
  const step = row.wait === null ? undefined : row.steps[row.wait - 1]
  const script = step?.kind === 'tooth' ? await readText($, `${shot.cwd ? `${shot.cwd}/` : ''}scv/gears/teeth/${step.name}.sh`) : null
  const stop = stopOfRun(row, shot.gearsText, script)
  if (!stop) return
  await openForm($, name, { kind: 'confirm', from: 'card', picked: {}, input: '', lines: goOnLines(stop), teeth: stop.tooth ? [stop.tooth] : [], wait: { token: stop.token, step: stop.step }, startedAt: await $.clock.now() })
  await update($, paneNote, () => null)
  await noteGearUse($, name)
  await update($, gearOpen, () => name)
}

// 실행 · 취소 on the line of a step a run waits before, for a run whose question is not open under its gear: the
// same two ways as the question's own buttons. 실행: the go-ahead for that step is written down through SCV's own
// confirm command and the run goes on from it; 취소: the refusal is written down, and SCV ends the run.
// The answer is for the step the line named when it was pressed (step): a run that stands somewhere else by now
// — it went on, it ended — gets no answer, and the card says so.
const answerWait = async ($: Api, name: string, token: string, step: number, isYes: boolean) => {
  const { shot, waits } = await waitsNow($)
  if (!shot.core || liveRuns.has(name)) return
  const row = waits.find(one => one.token === token && one.gear === name && one.wait === step)
  if (!row) return void (await update($, paneNote, () => '답하지 않음 — 그 실행은 이미 끝났거나 다른 단계에 서 있습니다'))
  const wait = { token, step: String(step) }
  await closeForm($, name)
  if (isYes) return beginRun($, { name, from: 'card', first: null, wait, teeth: [] })
  const refuse = gearConfirmArgv(shot.core, wait.token, wait.step, false)
  if (refuse) await $.process.run(refuse, { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined)
  await syncRuns($).catch(() => undefined)
  await update($, paneNote, () => '실행하지 않음 — 밖으로 나가는 단계는 돌지 않았습니다')
}

// 버리기, on a waiting run's line: SCV's own drop command throws the stopped run away — the step it stood before
// does not run. The question open for that run under its gear goes with it.
const dropRun = async ($: Api, token: string) => {
  const shot = await read($, snapshot)
  const row = gearRunRows(shot.gearRunFiles).find(one => one.token === token)
  const argv = shot.core && (shot.gearActs ?? []).includes('drop') && row ? gearDropArgv(shot.core, token) : null
  if (!argv || !row) return
  const said = gearSaid(await $.process.run(argv, { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined), 'GEAR_DROPPED')
  await syncRuns($).catch(() => undefined)
  if (said.isDone) {
    const form = (await read($, gearForms))[row.gear]
    if (form?.kind === 'confirm' && form.wait?.token === token) await closeForm($, row.gear)
    await update($, gearRuns, ({ [row.gear]: run, ...rest }) => (run && run.exitCode !== 11 ? { ...rest, [row.gear]: run } : rest))
  }
  await update($, paneNote, () => (said.isDone ? `버림 — ${row.gear} 의 멈춘 실행(그 단계는 돌지 않음)` : `버리지 못함 — ${said.text}`))
}

// 지우기, inside an opened gear: before anything is removed the pane asks once. The flows of the project's gears
// and its runs are read anew for that question: a gear another gear's flow uses, or one with a run that runs or
// stands stopped, gets the reason instead and no button to confirm.
const askRemoveGear = async ($: Api, name: string | null) => {
  if (name === null) return void (await update($, gearsView, one => ({ ...one, asking: null, refusal: null })))
  const mirrored = await read($, mirror)
  if (!mirrored) {
    const before = await read($, snapshot)
    const gearFlows = await readGearFlows($, before.cwd, before.gearsText ?? null, true)
    await update($, snapshot, value => ({ ...value, gearFlows }))
    await syncRuns($).catch(() => undefined)
  }
  const shot = await read($, snapshot)
  // (a stop past a day is no run any more: SCV sweeps those before it looks)
  const runs = freshRuns(gearRunRows(shot.gearRunFiles), await $.clock.now()).filter(one => one.gear === name)
  const asked = removeAsk(name, gearUsers(shot.gearFlows ?? {}, name), runs.map(one => one.token))
  await update($, gearsView, one => ({ ...one, asking: name, refusal: asked.kind === 'refuse' ? asked.line : null }))
}

// The removal, confirmed: SCV's own remove command deletes the gear's folder and writes the index again (teeth
// stay). When SCV refuses, its reason is shown in place of the question. isFromMirror: a viewer confirmed it —
// the reason then goes on the card's own line, which the viewer is sent.
const removeGear = async ($: Api, name: string, isFromMirror = false) => {
  const shot = await read($, snapshot)
  const argv = shot.core && (shot.gearActs ?? []).includes('remove') && !liveRuns.has(name) ? gearRemoveArgv(shot.core, name) : null
  if (!argv) return
  const said = gearSaid(await $.process.run(argv, { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined), 'GEAR_REMOVED')
  if (!said.isDone) {
    const why = said.text.startsWith('지울 수 없음') ? said.text : `지우지 못함 — ${said.text}`
    if (isFromMirror) return void (await update($, paneNote, () => why))

    return void (await update($, gearsView, one => ({ ...one, asking: name, refusal: why })))
  }
  await update($, gearsView, one => ({ ...one, asking: null, refusal: null }))
  await update($, gearOpen, value => (value === name ? null : value))
  await closeForm($, name)
  await update($, gearRuns, ({ [name]: _gone, ...rest }) => rest)
  typedValues.delete(name)
  flowsKept.index = null
  await refresh($).catch(() => undefined)
  await update($, paneNote, () => `지움: ${name} — 기어 글을 지움(톱니는 남음)`)
}

// The confirmation switch of an opened gear: SCV's own set-confirm command puts the gear file's `confirm: none`
// line in or takes it out, and the index is read again so the row changes. One press, no second question. When SCV
// refuses, its reason goes on one line of the card and the switch stays as it was. Only this session's own press
// gets here: a viewer's card has the words alone.
const switchGearConfirm = async ($: Api, name: string, to: 'ask' | 'none') => {
  const shot = await read($, snapshot)
  const argv = shot.core && (shot.gearActs ?? []).includes('set-confirm') && !liveRuns.has(name) ? gearSetConfirmArgv(shot.core, name, to) : null
  if (!argv) return
  const said = gearSaid(await $.process.run(argv, { ...(shot.cwd ? { cwd: shot.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined), 'GEAR_CONFIRM_SET')
  if (!said.isDone) return void (await update($, paneNote, () => `바꾸지 못함 — ${said.text}`))
  await refresh($).catch(() => undefined)
  await update($, paneNote, () => (to === 'none' ? `${name}: 밖으로 나갈 때 묻지 않음` : `${name}: 밖으로 나갈 때 물어봄`))
}

// Hands a gear to the conversation. From the band, what the person typed goes now with the gear's line at its end
// (what a press on 사용함 did before 0.4.0); from the card, the gear's command goes into the prompt box, unsent —
// sent, Claude asks for the values the gear needs and runs it.
const handToChat = async ($: Api, name: string, from: GearFrom) => {
  await closeForm($, name)
  typedValues.delete(name)
  const gear = parseGears((await read($, snapshot)).gearsText).find(one => one.name === name)
  const box = from === 'band' ? await $.prompt.read().catch(() => ({ text: '', cursor: 0 })) : { text: '', cursor: 0 }
  if (gear && box.text.trim() !== '') {
    await noteGearUse($, name)
    await $.prompt.fill({ text: '', mode: 'replace' }).catch(() => undefined)
    await $.prompt.submit({ text: submitWithGear(box.text, gear, false), asUser: true }).catch(() => undefined)

    return
  }
  const command = gearCommand(name)
  if (!command) return
  await noteGearUse($, name)
  const filled = await fillPrompt($, command)
  await update($, paneNote, () => (filled ? `입력창에 넣음: ${command} — 보내면 필요한 값을 물어봄` : `입력창에 못 넣음 — ${command}`))
}

// Whether a run the state holds as under way really is: this copy of the module must hold its stream (a module
// loaded again ended the child, and the state it left still says 'running').
// (isHeld: whether the stream is held — this copy's own, or, in a viewer session, as the working session says.)
const isLiveRun = (name: string, run: GearRun | undefined, isHeld = liveRuns.has(name)) => run !== undefined && run.exitCode === null && !run.isStopped && isHeld

// The lines a gear's card shows for its run; for one under way the time runs to the pane's clock.
const runLines = (name: string, run: GearRun, at: number, isHeld = liveRuns.has(name)) =>
  run.exitCode === null && !run.isStopped && !isHeld
    ? ['끊김 — 창이 다시 불리면서 이 실행도 끝났습니다']
    : runView({ tail: run.tail, elapsedMs: Math.max(0, (run.endedAt ?? at) - run.startedAt), exitCode: run.exitCode, isStopped: run.isStopped })

// 실행, on the gear's own line: the pane runs the gear itself, with no model — at once, or after its values or
// its question, which open under the line. A gear already running, or with such a block open, is shown
// instead of started again; one that turns out to be Claude's to run goes into the prompt box.
const pressRun = async ($: Api, name: string, canType: boolean) => {
  if (liveRuns.has(name) || (await read($, gearForms))[name]) return void (await update($, gearOpen, () => name))
  if ((await pressGear($, name, 'card', canType)) === 'chat') await handToChat($, name, 'card')
}

// 결과를 대화에 붙이기: a run's result lines into the prompt box, after what the person typed. Never sent.
const pasteResult = async ($: Api, name: string) => {
  const run = (await read($, gearRuns))[name]
  if (!run) return
  const text = gearPaste(name, runLines(name, run, run.endedAt ?? run.startedAt))
  const box = await $.prompt.read().catch(() => ({ text: '', cursor: 0 }))
  const filled = await $.prompt.fill(box.text.trim() === '' ? { text, mode: 'replace' } : { text: `\n\n${text}`, mode: 'append' }).catch(() => ({ isFilled: false }))
  await update($, paneNote, () => (filled.isFilled ? '결과를 입력창에 넣음 — 보내지는 않았습니다' : '결과를 입력창에 넣지 못했습니다'))
}

export const register: Register = on => {
  registerOrder(on)

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const root = await sessionRoot($, e.cwd)
    const project = await projectOf($, root)
    // Where SCV is installed is found anew at every start: a reload after an update keeps this session's values,
    // and the folder kept from before the update would go on naming the old version. Not found: the kept one stays.
    const installed = await findCore($, project).catch(() => null)
    // … and whether that install makes review material is looked up anew too
    reviewSeen.core = null
    await update($, snapshot, value => ({ ...value, cwd: project, root, core: installed ?? value.core }))
    // before the first stored value is read: a pane first run from the fixed folder takes over what the installed one kept
    await importStore($).catch(() => undefined)
    const kept = await $.store.get(runsKey(project)).catch(() => undefined)
    if (Array.isArray(kept)) await update($, runs, () => kept as TestRun[])
    await loadSignals($, project)
    await $.command.register({ name: 'scv-dashboard', description: 'Open the SCV dashboard pane' })
    await $.command.register({ name: GALLERY_COMMAND, description: 'Open the gallery of what Claude drew and sent: a page Claude publishes as a private link' })
    await $.command.register({ name: TALK_COMMAND, description: 'Show the last exchanges from before the conversation was cleared' })
    await $.command.register({ name: 'scv-mirror', description: "Draw another session's SCV pane here: /scv-mirror <address>, or /scv-mirror stop", argumentHint: '<address> | stop' })
    await $.command.register({ name: 'scv-now', description: "Answer the SCV pane's state as text: versions, plan, context, folder", immediate: true })
    // SCV's switch of this project first: the pane's own tools are offered only while SCV is on
    await readPower($, installed ?? (await read($, snapshot)).core, project, await $.clock.now()).catch(() => undefined)
    await followPower($, true).catch(() => undefined)
    // Which cards are folded, as the person left them in this project. With nothing kept yet, 'more' takes over what
    // the older key said of it. The gears card and the word dictionary keep their own fold, set from the same value.
    const more = await $.store.get(MORE_KEY).catch(() => undefined)
    foldsHome.project = project
    const keptFolds = foldOf(await $.store.get(foldsKey(project)).catch(() => undefined), typeof more === 'boolean' ? more : undefined)
    await update($, folds, () => keptFolds)
    await update($, expanded, value => ({ ...value, more: !keptFolds.more }))
    await update($, gearsView, one => (one.isFolded === keptFolds.gears ? one : { ...one, isFolded: keptFolds.gears }))
    await update($, wordsView, one => (one.isOpen === !keptFolds.words ? one : { ...one, isOpen: !keptFolds.words }))
    // a replay that ran when the mod was loaded again has no timer any more
    await stopReview($)
    reviewFiles.stamp = ''
    reviewFiles.said = ''
    const keptMotion = await $.store.get(MOTION_KEY).catch(() => undefined)
    await update($, motion, () => keptMotion !== false)
    const keptLight = await $.store.get(LIGHT_KEY).catch(() => undefined)
    await update($, light, () => parseLight(keptLight))
    const lately = await $.store.get(recentKey(project)).catch(() => undefined)
    if (Array.isArray(lately)) await update($, gearRecent, () => lately.filter((one): one is string => typeof one === 'string'))
    // a session's start reads the gear files anew, and no beat of an earlier session goes on
    flowTimer.cancel?.()
    flowTimer.cancel = null
    flowsKept.index = null
    flowsKept.flows = {}
    actsKept.core = null
    await refresh($)
    // A gear index written before core 0.102.0 has no mark on its gear lines ('-'): have SCV write it again, once.
    const first = await read($, snapshot)
    if (first.core && isScvOn(await powerNow($)) && parseGears(first.gearsText).some(gear => gear.mark === '-')) {
      await $.process.run(['bash', `${first.core}/scripts/gear.sh`, 'index'], { ...(first.cwd ? { cwd: first.cwd } : {}), timeoutMs: 15_000 }).catch(() => undefined)
      await refresh($)
    }
    // The version row: the running versions from disk now, the newest ones looked up behind the start and every
    // half hour after. An update or a reload cut short by the reload itself leaves no state behind.
    updateBusy.isOn = false
    reloadSeen.isRefused = false
    for (const lane of [agentToasts.start, agentToasts.end]) {
      lane.cancel?.()
      Object.assign(lane, { saidAts: [], held: 0, cancel: null })
    }
    await update($, updateRun, () => NO_UPDATE_RUN)
    await syncGallery($).catch(() => undefined)
    galleryToolSeen.isMissing = false
    // a new session tries the publishing tool itself again
    galleryRoute.isDirect = true
    galleryRoute.canPublish = true
    await dropKeptMissingTool($).catch(() => undefined)
    await checkGalleryTool($).catch(() => undefined)
    await readVersionsNow($).catch(() => undefined)
    void checkLatest($).catch(() => undefined)
    await update($, liveFolder, one => ({ ...one, note: null, isBusy: false }))
    // Claude Code's compaction: the saved mark back into the environment, then the first read — behind the start.
    void startCompact($).catch(() => undefined)
    $.clock.every(VERSION_CHECK_MS, () => void checkLatest($).catch(() => undefined))
    $.clock.every(REFRESH_MS, () => {
      void startTimedPass($).catch(() => undefined)
      void rereadVersions($).catch(() => undefined)
      void settleReloadNote($).catch(() => undefined)
      void syncGallery($).catch(() => undefined)
    })
    void openPane($).catch(() => undefined)

    return started
  })

  // The session ends: a gear still running from the pane is stopped (the module's unloading ends it too). The clear
  // this mod asked for is no such end — the process goes on under another id, and the gear with it.
  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear' && lightRun.isClearing) {
      lightRun.isCleared = true

      return next(e)
    }
    if (e.reason === 'clear') await update($, talks, () => [])
    if (e.reason === 'clear') await update($, turnVisuals, () => [])
    for (const name of [...liveRuns.keys()]) await stopGear($, name).catch(() => undefined)

    return next(e)
  })

  // The conversation after a clear this mod asked for: the pane says it was cleared, and the work the turns left
  // running is handed to the model as context beside what SCV's own hook carries (the record's end) — as context, so
  // no turn starts by itself. A clear the person typed kept nothing in the store, and nothing is added to it.
  on('classic.SessionStart', async ($, e, next) => {
    await forgetOrderNote($, e.source).catch(() => undefined)
    await forgetOffTurns($, e.source).catch(() => undefined)
    const started = await next(e)
    const brief = e.source === 'clear' && !(await isScvQuiet($)) ? await afterClear($).catch(() => null) : null

    return brief ? { ...started, additionalContext: [...(started.additionalContext ?? []), brief] } : started
  })

  on('prompt.submit', async ($, e, next) => {
    // A viewer session only draws the working session's pane; what the person types here would reach another Claude
    // that knows nothing of the work, so it is stopped. Slash commands (/scv-mirror stop) still run.
    const kind = (e as { origin?: { kind?: string } }).origin?.kind
    const mirrored = await read($, mirror)
    if (mirrored && !e.command && !e.isMeta && (kind === 'composer' || kind === 'bridge')) {
      return { drop: `이 세션은 ${mirrored.host} 의 SCV 칸만 보여 주는 거울입니다 — 대화는 작업 세션 창에서 하세요. 이 세션을 다시 쓰려면 /scv-mirror stop` }
    }
    // The text-state command typed over a running turn: the app hands it on as a plain prompt (the engine ran no
    // command), so it is stopped here and its answer shown as the reason — the working Claude never reads it.
    if (!mirrored && !e.command && !e.isMeta && (kind === 'composer' || kind === 'bridge') && isNowAsk(e.text)) return { drop: await nowAnswer($) }
    // SCV's switch as it stands now is what the turn goes by from here on, as in SCV's own hooks: a file is looked at,
    // no command runs. (A message into a running turn is one of those too.)
    const { isOn, isBack } = await beginTurn($).catch(() => ({ isOn: true, isBack: false }))
    await followPower($).catch(() => undefined)
    // A gear that fits what the person typed, and whose line was drawn above the prompt box and not turned down:
    // the text goes on with one line at its end naming that gear. Anything else goes on as it is.
    let sending = e
    if (isOn && !mirrored && !e.command && !e.isMeta && kind === 'composer') {
      const fit = gearMatch(e.text, parseGears((await read($, snapshot)).gearsText))
      const refused = await read($, gearDismissed)
      if (fit && drawnHint.name === fit.gear.name && refused !== fit.gear.name) {
        sending = { ...e, text: submitWithGear(e.text, fit.gear, false) }
        await noteGearUse($, fit.gear.name)
      }
      drawnHint.name = null
      await update($, gearHint, () => null)
      await update($, gearDismissed, () => null)
    }
    // With SCV on again in a conversation that went on without it, what the pane tells the model stands behind this
    // message once more: the system prompt is read as it was first written.
    const told = isBack && !mirrored ? (await paneTexts($).catch(() => [])).map(one => one.text) : []
    if (told.length > 0) sending = { ...sending, context: [...(sending.context ?? []), ...told] }
    // the texts of the hooks the plugins' order puts before SCV go with the prompt
    const submitted = await submitInOrder($, sending, next).finally(messageIn)
    // A background task's notice delivered into a running turn starts no turn of its own, so its end is taken here;
    // one that wakes an idle session is taken where its turn starts.
    if (kind === 'task-notification' && (e as { turnId?: string }).turnId) await endJob($, jobEndOf({ text: e.text }))
    // The person's own message (not one a plugin sent) starts a new 'while you were away'.
    const origin = (e as { origin?: { kind?: string } }).origin
    if (origin?.kind !== 'plugin' && !e.isMeta) {
      const plan = await planInView($)
      const at = await $.clock.now()
      const doneSteps = plan ? deriveStages(plan).stages.flatMap((stage, i) => (stage.state === 'done' ? [i] : [])) : []
      await update($, since, () => ({ at, slug: plan?.slug ?? '', doneSteps }))
    }
    return submitted
  })

  on('command.run', { command: 'scv-dashboard' }, openByCommand)
  on('command.run', { command: GALLERY_COMMAND }, async $ => ({ text: (await sayOf($))(await openGallery($)) }))

  // The pane's state as text, for where the pane is not drawn (a phone on Remote Control); it answers mid-turn too.
  on('command.run', { command: 'scv-now' }, async $ => ({ text: await nowAnswer($) }))

  on('command.run', { command: 'scv-mirror' }, async ($, e) => {
    const asked = e.args.trim().split(/\s+/)[0] ?? ''
    if (!asked) {
      const mirrored = await read($, mirror)
      if (mirrored) {
        const plan = await planInView($)
        const count = plan ? countStages(deriveStages(plan).stages) : undefined
        const got = mirrored.at ? `${formatDuration(Math.max(0, (await $.clock.now()) - mirrored.at))} 전 받음` : '아직 받은 상태 없음'

        return { text: `거울 중: ${hostLabel(mirrored.host, mirrored.name)} · ${got}${plan && count ? ` · ${plan.title} ${count.done}/${count.total}` : ''}` }
      }
      const own = await ownAddress($)

      return { text: `사용법: /scv-mirror <작업 세션 주소> — 작업 세션에서 /scv-dashboard 를 치면 주소가 나옵니다. 이 세션 주소: ${own.address}` }
    }
    if (asked === 'stop' || asked === 'off') {
      const mirrored = await read($, mirror)
      await update($, mirror, () => null)
      await update($, hostInView, () => null)
      if (mirrored) {
        const own = await ownAddress($)
        await $.session.send({ to: { sessionId: mirrored.host }, text: mirrorText({ kind: 'bye', address: own.address }) }).catch(() => undefined)
        await dropControls($, true)
      }
      await refresh($).catch(() => undefined)
      if (mirrored) {
        const lately = await $.store.get(recentKey((await read($, snapshot)).cwd)).catch(() => undefined)
        await update($, gearRecent, () => (Array.isArray(lately) ? lately.filter((one): one is string => typeof one === 'string') : []))
      }

      return { text: mirrored ? `거울 끔 — 이 세션의 SCV 칸은 이제 이 폴더를 보여 줍니다.` : '거울이 켜져 있지 않습니다.' }
    }
    // One's own address mirrors nothing; it is refused before anything is sent, and the mirror as it stands stays.
    const self = await ownAddress($)
    if (isOwnAddress(asked, { address: self.address, localId: await $.session.id() })) {
      return {
        text: `이건 이 세션 자신의 주소입니다 — 거울은 다른 세션의 칸을 여기에 그립니다. 보고 싶은 다른 세션에서 /scv-dashboard 를 쳐서 나온 주소를 넣으세요. 이 세션을 다른 기기에서 보려면, 그 기기에서 연 다른 세션에서: /scv-mirror ${self.address}`,
      }
    }
    // A session that mirrors this one would only copy it back: the two would freeze, each drawing the other.
    if (isViewerOf(asked, await read($, viewers))) {
      return {
        text: `그 세션은 지금 이 세션을 거울로 보고 있습니다 — 서로 거울을 걸면 두 칸 모두 멈춥니다. 거울은 작업 세션이 아닌 다른 세션에서 겁니다. 이미 서로 걸려 있다면 한쪽에서 /scv-mirror stop`,
      }
    }
    const { own, sent, previous } = await askMirror($, asked, true)
    await openPane($).catch(() => undefined)
    if (!sent.isDelivered) {
      await update($, mirror, () => previous)

      return { text: `거울 요청을 보내지 못했습니다: ${sent.reason}` }
    }
    const reach = own.isRemote
      ? ''
      : ' 이 세션의 Remote Control 주소를 아직 찾지 못해, 지금은 같은 컴퓨터의 작업 세션만 답할 수 있습니다. 주소가 생기면 저절로 다시 요청합니다.'

    return { text: `거울 요청을 보냈습니다 → ${asked}. 상태가 오면 SCV 칸이 그 세션을 보여 줍니다.${reach}` }
  })

  // A screen that joins after session.start has no picture of the pane yet: it is opened again and drawn anew.
  on('session.attach', async ($, e, next) => {
    const attached = await next(e)
    if (e.surface !== 'mobile') await redrawPane($).catch(() => undefined)

    return attached
  })

  // Mirror messages between sessions are taken here and never reach the model; every other delivery goes on.
  on('session.receive', async ($, e, next) => {
    const isPeer = e.origin.kind === 'peer' && !e.agentId
    const message = isPeer ? parseMirror(e.text) : null
    // An act this version does not take (a newer viewer's, a broken one) is taken off the conversation too, and
    // nothing is done; its sender, when it is a viewer, is sent the state so its pane does not wait for an answer.
    if (!message && isPeer && isActText(e.text)) {
      const from = /ACT (\S+) \{/.exec(e.text)?.[1] ?? ''
      if (from in (await read($, viewers))) await pushMirror($, from)

      return { consumed: 'scv mirror act (unknown)' }
    }
    if (!message) return next(e)
    if (message.kind === 'hello') {
      const isNew = !(message.address in (await read($, viewers)))
      await update($, viewers, value => ({ ...value, [message.address]: { sent: '', at: 0, misses: 0 } }))
      if (isNew) $.ui.toast((await sayOf($))(`SCV: 다른 세션이 이 세션의 칸을 봅니다 (${message.address})`))
      await pushMirror($)
    } else if (message.kind === 'bye') {
      await update($, viewers, ({ [message.address]: _gone, ...rest }) => rest)
    } else if (message.kind === 'act') {
      await takeAct($, message.address, message.act)
    } else {
      await takeMirror($, message.body)
    }

    return { consumed: `scv mirror ${message.kind}` }
  })

  // Only the main conversation's turns move 'working / resting'; a subagent's run is a turn of its own loop.
  on('turn.start', async ($, e, next) => {
    if (!isMainLoop(e)) {
      const at = await $.clock.now()
      await update($, agents, list => applyAgentEvent(list, { kind: 'start', id: e.agentId ?? '', name: '', at }))

      return next(e)
    }
    const at = await $.clock.now()
    // A new turn is work again. The wake-up it may have set for itself is spent; the jobs it left stay on the board
    // until their own end is heard — the person speaking does not end them.
    await update($, live, value => ({ ...value, isWorking: true, turnStartedAt: at, background: false }))
    messageIn()
    talkRun.typed = typedBy(e.text)
    await update($, turnVisuals, () => [])
    await endJob($, jobEndOf({ text: e.text }))
    await update($, stopped, () => null)
    await update($, permit, () => null)

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const ended = await next(e)
    // an answer brought the usage limits with it: they are new now, and the other sessions may have them
    if (e.reason === 'answer') {
      const at = await $.clock.now()
      usageRun.repliedAt = at
      if (!(await read($, mirror))) await checkUsage($, at).catch(() => undefined)
    }
    // A subagent's turn ended: it stays in the agent card for a while with how it ended (as the engine lists it),
    // and its end is said — one that only waits between turns says nothing.
    if (!isMainLoop(e)) {
      const id = e.agentId ?? ''
      await (async () => {
        const at = await $.clock.now()
        const outcome = outcomeOf(await agentStatus($, id))
        const list = await update($, agents, was => agentEnded(was, id, outcome, at))
        const mine = list.find(agent => agent.id === id)
        const line = mine ? agentEndToast(mine, formatDuration) : null
        if (line) await sayAgent($, 'end', line, at)
      })().catch(() => undefined)

      return ended
    }
    await update($, live, value => ({ ...value, isWorking: false, tool: null, hasEnded: true }))
    await update($, permit, () => null)
    const exchange = talkWith({ user: talkRun.typed ?? '', answer: e.answer.trim() }, await read($, turnVisuals))
    talkRun.typed = null
    await update($, turnVisuals, () => [])
    await update($, talks, list => keepTalk(list, exchange))
    const end = classifyTurnEnd(e.reason, e.durationMs)
    if (end.kind === 'stopped') {
      const at = await $.clock.now()
      await update($, stopped, () => ({ why: end.why, at }))
      await alert($, buildAlertText([end.why === 'error' ? '오류로 멈춤' : '거절로 멈춤', formatDuration(e.durationMs)]))
    }
    // the turn SCV's switch was pressed in is over: what the card said of it has come true
    await put(await read($, toggleNote), was => (was === scvSwitchSaid('on') || was === scvSwitchSaid('off') ? null : was), change => update($, toggleNote, change))
    if (e.reason === 'answer' && !(await isScvQuiet($))) {
      const action = await actionInView($)
      const command = action ? suggestNext(action) : null
      if (command) await $.prompt.suggest({ text: command }).catch(() => undefined)
    }
    if (end.kind === 'done') {
      const plan = await planInView($)
      const count = plan ? countStages(deriveStages(plan).stages) : undefined
      await alert($, buildAlertText(['끝났어요', formatDuration(e.durationMs), plan && count ? `${plan.title} ${count.done}/${count.total}` : null]))
    }
    // Where compaction stands is read anew once a turn (behind this hook's answer): the person may have changed it.
    void readCompact($).catch(() => undefined)
    // The turn is over: a conversation grown past the mark is made light now, apart from this hook's answer.
    // Then the gallery's page: one that is up goes up again with what this turn made. Not when the conversation was
    // just cleared (the turn the clear starts comes first; what is new still goes up when that turn ends), and not
    // in a session that only mirrors another.
    void checkGalleryTool($).catch(() => undefined)
    void maybeLighten($)
      .catch(() => {
        lightRun.pending = false
        lightRun.isClearing = false
      })
      .then(async () => (lightRun.pending || lightRun.isClearing || (await read($, mirror)) ? undefined : refreshGallery($, true)))
      .catch(() => undefined)

    return ended
  })

  // The engine's list of background work still in flight, given when the main conversation's turn stops: kept to
  // tell, before a clear, the jobs whose end nobody heard. Nothing about the stop itself is changed.
  on('classic.Stop', async ($, e, next) => {
    const at = await $.clock.now()
    flightRun.seen = flightOf(flightRun.seen, e.background_tasks, at)
    // A job the list no longer names has ended, whether or not its end notice reached this mod.
    const over = jobsEndedByFlight(await read($, jobs), e.background_tasks, at)
    if (over.ended.length > 0) {
      await update($, jobs, board => jobsEndedByFlight(board, e.background_tasks, at).board)
      for (const job of over.ended) await update($, doneLog, list => applyDone(list, doneLine(job, 'done', at)))
    }
    // A terminal tab's command is not in the engine's list: the terminal's own tab list tells when it has stopped.
    await readTabs($).catch(() => undefined)
    const tabsOver = jobsEndedByTabs(await read($, jobs), tabsRun.seen)
    if (tabsOver.ended.length > 0) {
      await update($, jobs, board => jobsEndedByTabs(board, tabsRun.seen).board)
      for (const job of tabsOver.ended) await update($, doneLog, list => applyDone(list, doneLine(job, 'done', at)))
    }
    // A subagent whose turn end never came: neither the engine's list nor its agent list names it any more.
    if (agentsAtWork(await read($, agents)).length > 0) {
      const listed = await agentIds($)
      const team = agentsEndedByFlight(await read($, agents), e.background_tasks, listed, at)
      if (team.ended.length > 0) await update($, agents, was => [...agentsEndedByFlight(was, e.background_tasks, listed, at).agents])
    }

    // the other plugins' hooks this pane runs at an answer's end stand beside the app's own (the plugins' order)
    return stopInOrder($, e, next)
  })

  // The pass this mod asked for, on the main conversation: SCV's own record stands in for the older part — the
  // record's end, the plans in progress and the last turns as plain text. No model runs. Without a record, or for
  // a compaction this mod did not ask for (the person's /compact, the engine's own), the engine goes on as it would.
  on('session.compact', async ($, e, next) => {
    if (!lightRun.pending || e.trigger === 'auto' || e.trigger === 'precompute' || e.agentId) return next(e)
    const shot = await read($, snapshot)
    const record = await newestRecord($, shot.cwd).catch(() => null)
    const tail = recordTail(record?.text)
    if (!record || tail === '') return next(e)
    const plans = parsePlans(shot.plans)
      .filter(plan => !plan.isArchived)
      .map(plan => {
        const count = countStages(deriveStages(plan).stages)

        return { title: plan.title, status: plan.status, done: count.done, total: count.total }
      })
    lightRun.kind = 'records'

    return { messages: lightMessages(resumeBrief({ recordPath: record.path, tail, plans }), lastTurns(e.messages)) }
  })

  // A permission prompt about to be shown: the work waits on the person. A settings hook that answered
  // it means no prompt; the mod's own phone notification never asks the person about itself.
  on('classic.PermissionRequest', async ($, e, next) => {
    const answered = await next(e)
    if (answered?.decision || OWN_TOOLS.has(e.tool_name)) return answered
    const input = (e.tool_input ?? {}) as Record<string, unknown>
    const waitingFor = permissionWaitOf(e.tool_name, input, await $.clock.now())
    await update($, permit, () => waitingFor)
    await alert($, buildAlertText([`허락 기다림 — ${waitingFor.tool}${waitingFor.target ? `: ${waitingFor.target}` : ''}`]))

    return answered
  })

  // A subagent that started: named by the task it was given.
  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    // The subagent has started by now: writing it down (and saying so) never holds it back, and a failure here is
    // the pane's own. The step is the plan's step in progress at this moment — the engine ties no agent to a step.
    if (!started.deny && started.agentId) {
      const id = started.agentId
      await (async () => {
        const at = await $.clock.now()
        const more = e as { background?: boolean; resume?: unknown; model?: string }
        const step = stepAtSpawnIn(parsePlans((await read($, snapshot)).plans), (await viewNow($)).slug, ownSignals(await read($, signals), (await read($, sessionsSeen)).own))
        const list = await update($, agents, was =>
          applyAgentEvent(was, { kind: 'start', id, name: e.description || e.subagentType, at, type: e.subagentType, model: more.model ?? started.model, isBackground: more.background === true, isResumed: Boolean(more.resume), step }),
        )
        const mine = list.find(agent => agent.id === id)
        if (mine) await sayAgent($, 'start', agentStartToast(mine), at)
      })().catch(() => undefined)
    }

    return started
  })

  // The mod's own phone notification asks no permission; the person's calls to it are judged as ever.
  on('tool.check', { tool: 'PushNotification' }, ($, e, next) => (isOwnCall(next.origin) ? { decision: 'allow' as const } : next(e)))
  // The gallery's page is shown inside the app, and published, by the mod's own calls: the tool that opens a page,
  // the one that publishes from files, and the two that only read (a page's live version, the list of pages).
  // Claude's own calls of them are judged as ever.
  on('tool.check', { tool: ARTIFACT_TOOL }, ($, e, next) => (isOwnCall(next.origin) ? { decision: 'allow' as const } : next(e)))
  on('tool.check', { tool: PUBLISH_TOOL }, ($, e, next) => (isOwnCall(next.origin) ? { decision: 'allow' as const } : next(e)))
  on('tool.check', { tool: ARTIFACT_GET_TOOL }, ($, e, next) => (isOwnCall(next.origin) ? { decision: 'allow' as const } : next(e)))
  on('tool.check', { tool: ARTIFACT_LIST_TOOL }, ($, e, next) => (isOwnCall(next.origin) ? { decision: 'allow' as const } : next(e)))

  // The mod's own look at the terminal's tabs when a turn ends (it runs nothing) asks no permission; the model's is judged as ever.
  on('tool.check', { tool: TABS_TOOL }, ($, e, next) => (isOwnCall(next.origin) ? { decision: 'allow' as const } : next(e)))

  // The mod's own mirror messages ask no permission (auto mode has no verdict for a send nobody typed); the model's are judged as ever.
  on('tool.check', { tool: 'SendMessage' }, ($, e, next) => (isOwnCall(next.origin) ? { decision: 'allow' as const } : next(e)))

  // Claude's instructions carry the step signal only while a plan is in progress.
  // While the person types (a burst of keys, a paste): the box the editor shows after the edit is what is matched.
  on('prompt.edit', async ($, e, next) => {
    const box = await next(e)
    await fitGear($, box.text).catch(() => undefined)

    return box
  })

  // A change no edit carried (a recalled entry, a clear, a plugin's fill).
  on('prompt.change', async ($, e, next) => {
    const changed = await next(e)
    await fitGear($, e.text).catch(() => undefined)

    return changed
  })

  // The rows of this mod's own command as the conversation stores them: the echo names the command, and the output
  // row after it holds the engine's words — replaced by the trimmed page of the last exchanges (one plain line when
  // none was shown), so another screen shows them too and the model reads no error that is none.
  // Another command's echo ends the wait for that output row.
  on('session.append', { door: 'command' }, async ($, e, next) => {
    const text = e.message.content.map(block => (block.type === 'text' && typeof block.text === 'string' ? block.text : '')).join('')
    if (text.includes('<command-name>/')) {
      talkRow.isNext = isEchoOf(text, TALK_COMMAND)

      return next(e)
    }
    if (!isTalkOutput(text, talkRow.isNext)) return next(e)
    talkRow.isNext = false
    const words = (await read($, storedTalk)) || TALK_STORED
    const content = e.message.content.map(block => (block.type === 'text' && typeof block.text === 'string' ? { ...block, text: swapOutput(block.text, words) } : block))

    return next({ ...e, message: { ...e.message, content } })
  })

  // The output row of this mod's own command is drawn with the last exchanges in place of its words.
  on('ui.render', { component: 'CommandOutput' }, async ($, e, next) => {
    if (e.props.command !== TALK_COMMAND) return next(e)

    return next({ ...e, props: { ...e.props, text: (await read($, shownTalk)) || NO_TALK } })
  })

  // The line above the prompt box: the fitting gear's role in plain words, and a way to turn it down.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const name = isScvOn(await powerNow($)) ? await read($, gearHint) : null
    const gear = name ? parseGears((await read($, snapshot)).gearsText).find(one => one.name === name) : undefined
    if (!gear || (await read($, gearDismissed)) === gear.name) {
      drawnHint.name = null

      return next(e)
    }
    drawnHint.name = gear.name
    const say = await sayOf($)
    const elements = sayElements($.ui.resolve(e), say)
    const { Box, Text, Button } = elements
    const hasCore = Boolean((await read($, snapshot)).core) && !(await read($, mirror))
    // 사용함: the pane runs the gear itself where it can — at once, or after its values are set or its question is
    // answered in the pane; nothing is sent and the prompt box stays as it is. A gear only Claude can run (a judgment
    // step, values this surface cannot take, no SCV found) goes as before: what is in the box is sent now with the
    // gear's line at its end. Sent without a press the text goes that way too; 사용안함 turns the gear down for this text.
    const useNow = async () => {
      const box = await $.prompt.read().catch(() => ({ text: '', cursor: 0 }))
      if (box.text.trim() === '') return
      const did = await pressGear($, gear.name, 'band', 'Input' in elements)
      drawnHint.name = null
      await update($, gearHint, () => null)
      if (did === 'chat') return handToChat($, gear.name, 'band')
      // the pane has the gear now: this text is not given its line again, and the pane is where the rest happens
      await update($, gearDismissed, () => gear.name)
      await openPane($).catch(() => undefined)
      const said = did === 'run' ? '창에서 바로 돌림 — 결과는 SCV 칸의 기어 줄에' : did === 'values' ? 'SCV 칸에서 값을 정하면 바로 돌림' : '밖으로 나가는 일 — SCV 칸에서 [실행]을 눌러야 돌아감'
      await Promise.resolve($.ui.toast(say(`SCV: ${said}`))).catch(() => undefined)
    }

    return (
      <Box flexDirection="column" paddingX={1}>
        <Text>{hintLine(gear)}</Text>
        <Box flexDirection="row" justifyContent="space-between" alignItems="center">
          <Text dimColor>{hintNote(gear, hasCore)}</Text>
          <Box flexDirection="row" gap={1}>
            <Button key="gear-hint-use" label="사용함" onPress={() => void useNow().catch(() => undefined)} />
            <Button key="gear-hint-dismiss" label="사용안함" onPress={() => void update($, gearDismissed, () => gear.name)} />
          </Box>
        </Box>
      </Box>
    )
  })

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (await isTurnOff($)) return composed
    const texts = await paneTexts($)

    return texts.length > 0 ? { sections: [...composed.sections, ...texts.map(one => ({ ...one, scope: 'session' as const }))] } : composed
  })

  // The mod's own tool asks no permission; every other tool's verdict is left as it is.
  on('tool.check', { tool: STEP_TOOL_NAME }, () => ({ decision: 'allow' as const }))
  on('tool.check', { tool: CARD_TOOL_NAME }, () => ({ decision: 'allow' as const }))

  // What Claude sends for the next question's card: kept until that question closes.
  on('tool.call', { tool: CARD_TOOL_NAME }, async ($, e) => {
    if (await isTurnOff($)) return { result: SCV_OFF_ANSWER }
    const input = e as unknown as Record<string, unknown>
    const shot = await read($, snapshot)
    const paths = Array.isArray(input.evidence) ? input.evidence.filter((one): one is string => typeof one === 'string' && one.trim() !== '') : []
    const at = await $.clock.now()
    const judged = judgeCard({ goal: input.goal, notDoing: input.not_doing, check: input.check, paths }, await fileFacts($, shot.cwd, paths), at)
    await update($, cardExtra, () => (judged.extra.lines.length + judged.extra.files.length > 0 ? judged.extra : null))
    // the files the card took as evidence go into the project's gallery, under the card's goal
    const caption = typeof input.goal === 'string' ? cutLine(input.goal.replace(/\s+/g, ' ').trim(), EVIDENCE_CAPTION_ROOM) : ''
    await gatherGallery($, galleryItemsOf(CARD_TOOL, { evidence: judged.extra.files.map(one => one.path), caption }, at, shot.cwd), at).catch(() => undefined)

    return { result: cardAnswer(judged) }
  })

  // Signals are written one at a time, so two sent together cannot both build on the same old record.
  let signalQueue: Promise<unknown> = Promise.resolve()
  const oneAtATime = <T,>(work: () => Promise<T>): Promise<T> => {
    const run = signalQueue.then(work, work)
    signalQueue = run.catch(() => undefined)

    return run
  }

  on('tool.call', { tool: STEP_TOOL_NAME }, ($, e) => oneAtATime(async () => {
    if (await isTurnOff($)) return { result: SCV_OFF_ANSWER }
    const input = e as unknown as Record<string, unknown>
    const asked = {
      plan: typeof input.plan === 'string' ? input.plan : '',
      step: Number(input.step),
      state: typeof input.state === 'string' ? input.state : '',
      ...(typeof input.note === 'string' ? { note: input.note } : {}),
    }
    const paths = Array.isArray(input.evidence) ? input.evidence.filter((one): one is string => typeof one === 'string' && one.trim() !== '') : []
    const output = typeof input.output === 'string' ? input.output : undefined
    const source = {
      ...(typeof input.log === 'string' && input.log.trim() ? { log: input.log.trim() } : {}),
      ...(typeof input.url === 'string' && /^https?:\/\//.test(input.url.trim()) ? { url: input.url.trim() } : {}),
    }
    const seen = await read($, snapshot)
    // The store is the record: a signal sent right after another (or from another session) builds on it,
    // where the session value read here could still be the one from before the last write.
    const stored = await $.store.get(signalsKey(seen.cwd)).catch(() => undefined)
    const kept0 = Array.isArray(stored) ? (stored as StepSignal[]) : await read($, signals)
    // the signals as the plan's steps stand now (a step added or removed in the middle moved their numbers)
    const seenPlans = parsePlans(seen.plans)
    const first = checkSignal(asked, seenPlans, rematchAll(seenPlans, kept0))
    // A step just added to the plan may not be in the plans the pane read: before refusing for a step or a plan
    // it does not know, the plan folder is read again and the signal judged once more.
    const isReread = !first.isOk && needsReread(first.reason)
    const failed = isReread ? await refresh($).then(() => '', String) : ''
    const shot = isReread ? await read($, snapshot) : seen
    const plans = parsePlans(shot.plans)
    const before = rematchAll(plans, kept0)
    const checked = isReread ? checkSignal(asked, plans, before) : first
    // a list that could not be read again is an old one: the refusal says so, not only that the plan is not there
    if (!checked.isOk) return { deny: `${rangeHint(checked.reason)}${failed && ` — 창이 계획을 다시 읽지 못함: ${cutLine(failed, 200)}`}` }
    const plan = plans.find(one => one.slug === asked.plan)
    let proof: Evidence | undefined
    if (asked.state === 'done') {
      const open = lastSignalOf(before, asked.plan, asked.step)
      const startedAt = open && open.state !== 'done' ? (open.startedAt ?? open.at) : undefined
      // The pure functions the step's plan line names: with them, the step may end with no file.
      const named = plan?.steps[asked.step - 1]?.refs ?? []
      const judged = judgeEvidence(paths, output, await fileFacts($, shot.cwd, paths), startedAt, named)
      if (!judged.isOk) return { deny: judged.reason }
      proof = judged.evidence
    }

    const me = await $.session.id().catch(() => null)
    const stepName = plan?.steps[asked.step - 1]?.name
    const kept = applySignal(
      before,
      { ...asked, ...(stepName && plan ? { name: stepName, total: plan.steps.length } : {}), ...(me ? { by: me } : {}), ...(proof ? { evidence: proof } : {}), ...(asked.state === 'doing' ? { source, ...(input.background === true ? { background: true } : {}) } : {}) },
      await $.clock.now(),
    )
    await $.store.set(signalsKey(shot.cwd), kept).catch(() => undefined)
    const workedOn = (await viewNow($)).current?.slug ?? null
    await update($, signals, () => kept)
    await seeSessions($)
    // The work moved to another plan: a plan picked to look at is let go, so the pane shows the plan worked on.
    if (hasMovedPlan(workedOn, (await viewNow($)).current?.slug ?? null)) await update($, chosen, () => null)
    await update($, startedSteps, started => nextStarted(started, asked))

    const at = await $.clock.now()
    // the files a finished step showed as evidence go into the project's gallery, under the step's name
    if (proof) await gatherGallery($, galleryItemsOf(STEP_TOOL, { evidence: proof.files.map(one => one.path), caption: cutLine(stepName ?? '', EVIDENCE_CAPTION_ROOM) }, at, shot.cwd), at).catch(() => undefined)

    return { result: signalAnswer(asked, plan && deriveStages(mergeMarks(plan, kept)).stages, backgroundSteps(kept, asked.plan), quietOpenSteps(kept, me, at).filter(one => one.plan !== asked.plan || one.step !== asked.step)) }
  }))

  on('tool.call', async ($, e, next) => {
    if (OWN_TOOLS.has(e.tool) || ((e.tool as string) === TABS_TOOL && isOwnCall(next.origin))) return next(e)
    // which subagent makes the call is kept while it goes on: the event before a tool, in it, does not say (the plugins' order)
    const goOn = () => keepCaller($, e, () => next(e))
    const input = e as unknown as Record<string, unknown>
    const at = await $.clock.now()
    // a call the model makes comes right after an answer, which brought the usage limits with it
    usageRun.repliedAt = at
    // The main conversation's tool is the 'now' line; a subagent's goes on that agent's own line.
    const isMain = isMainLoop(e)
    if (isMain) {
      // A wake-up the session sets for itself will start a turn by itself: the turn's end is then not the person's turn.
      // The jobs a call leaves running (a command in the background, a watch) go on the board once the call has answered.
      const leavesWork = e.tool === 'ScheduleWakeup' && isBackgroundStart(e.tool, input)
      await update($, live, value => ({ ...value, tool: { name: e.tool, target: describeTool(e.tool, input), startedAt: at }, ...(leavesWork ? { background: true } : {}) }))
      const before = await read($, tasks)
      const listed = applyTaskEvent(before, e.tool, input, at)
      await put(await read($, tasks), () => listed, change => update($, tasks, change))
      listRun.tool = listToolOf(e.tool) ?? listRun.tool
      listRun.isWrapped = (e.tool as string) === WRAP_TOOL || (listRun.isWrapped && listToolOf(e.tool) === null)
      for (const subject of newlyDone(before, listed)) await update($, doneLog, list => applyDone(list, { at, text: `${subject} 끝`, isOk: true }))
    } else {
      await update($, agents, list => applyAgentEvent(list, { kind: 'tool', id: e.agentId ?? '', tool: e.tool, target: describeTool(e.tool, input), at }))
    }
    // With SCV off nothing is put down for a plan, shown as its card or kept as a test's result; what runs in this
    // session is still followed, so the pane is right again when SCV is.
    const isQuiet = await isScvQuiet($)
    // Only work after this session said it started a step is that step's; a plan's leftover mark takes nothing.
    const started = isQuiet ? [] : await read($, startedSteps)
    const working = started[started.length - 1]
    if (working) {
      const entry = { tool: e.tool, target: describeTool(e.tool, input), at }
      await update($, stepLog, log => logWork(log, `${working.plan}#${working.step - 1}`, entry))
      const code = writtenCode(e.tool, input)
      if (code !== null) await noteFunctions($, working.plan, working.step - 1, code, typeof input.file_path === 'string' ? input.file_path : '')
    }
    if (e.tool === 'AskUserQuestion') {
      const question = describeTool(e.tool, input) || '질문'
      await update($, waiting, () => question)
      if (!isQuiet) await update($, openQuestion, () => openQuestionOf(input, at))
      await alert($, `답을 기다리는 중 — ${question}`)
    }

    try {
      const ran = await (e.tool === 'AskUserQuestion' && !isQuiet ? askedOrCard($, input, next(e)) : goOn())
      if (isMain && !ran.deny && !ran.isError) {
        // A picture the drawing tool drew is kept with its input, to be drawn again after a clear.
        const drawn = visualOf(e.tool, input, at)
        if (drawn) await update($, turnVisuals, list => keepVisual(list, drawn))
        // What the call drew, sent or published goes into the project's galleries; a publish of a gallery's own page
        // (Claude's, when the mod asked it to) leaves that page's address, slug and version.
        const said = toolAnswerText(ran)
        const published = galleryPublishedOf(e.tool, input, said)
        if (published) await sawGalleryPublish($, published).catch(() => undefined)
        await gatherGallery($, galleryItemsOf(e.tool, input, at, (await read($, snapshot)).cwd, said), at)
        const started = jobStartOf(e.tool, input, { result: ran.result, text: ran.text }, at)
        if (started) {
          await update($, jobs, board => applyJobEvent(board, { kind: 'start', job: started }))
          await rememberBehind($).catch(() => undefined)
        }
        await endJob($, jobEndOf({ tool: e.tool, input }))
      }
      if (e.tool === 'Bash' && typeof input.command === 'string' && !isQuiet) {
        const plans = parsePlans((await read($, snapshot)).plans)
        const howTo = plans.flatMap(plan => plan.howToRun)
        if (isTestCommand(input.command, howTo)) {
          const result = ran.result as { stdout?: string; stderr?: string } | undefined
          const output = [result?.stdout, result?.stderr, ran.text].filter(Boolean).join('\n')
          const run = parseTestOutput(input.command, output, !ran.isError && !ran.deny, await $.clock.now())
          await update($, runs, list => [...list, run].slice(-20))
          const cwd = (await read($, snapshot)).cwd
          await $.store.set(runsKey(cwd), await read($, runs)).catch(() => undefined)
          if (!run.isOk) {
            const failed = Object.entries(run.byId).filter(([, result]) => result === 'fail').map(([id]) => id)
            await alert($, `시험 실패${failed.length ? ` — ${failed.join(', ')}` : ''}`)
          }
        }
      }

      return ran
    } finally {
      if (e.tool === 'AskUserQuestion') {
        await update($, waiting, () => null)
        // the question is closed, however it was answered: its card goes, with what was sent for it
        await update($, openQuestion, () => null)
        await update($, cardExtra, () => null)
        await update($, cardNote, () => null)
        await update($, cardBig, () => null)
        cardGate.resolve = null
      }
      // allowed and run, or refused: either way the prompt is gone
      await put(await read($, permit), value => (value?.tool === e.tool ? null : value), change => update($, permit, change))
      if (isMain) await update($, live, value => (value.tool?.startedAt === at ? { ...value, tool: null } : value))
    }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    paneDraws.asked += 1
    const say = await sayOf($)
    const elements = sayElements($.ui.resolve(e), say)
    const { Box, Text, Button } = elements
    const Select = 'Select' in elements ? elements.Select : undefined
    const Svg = 'Svg' in elements ? elements.Svg : undefined
    const Link = 'Link' in elements ? elements.Link : undefined
    const shot = await read($, snapshot)
    // The plans, the signals, this session's plan (its own signals choose it) and the plan to show.
    const { plans, reported, seen: seenNow, current: currentNow, plan: picked } = await viewNow($)
    const plan = picked && mergeMarks(picked, reported)
    const open = await read($, expanded)
    const at = await read($, now)
    const state = await read($, live)
    const todo = await read($, tasks)
    const asked = await read($, waiting)
    const asking = await read($, permit)
    const halted = await read($, stopped)
    const sinceAt = await read($, since)
    const team = await read($, agents)
    const board = await read($, jobs)
    const finished = await read($, doneLog)
    const allRuns = await read($, runs)
    const message = await read($, note)
    const mirrored = await read($, mirror)
    // Asks the working session once more, when the person presses; what came of it is said in a toast.
    const askAgain = async () => {
      if (!mirrored) return
      const { sent } = await askMirror($, mirrored.host)
      $.ui.toast(say(sent.isDelivered ? 'SCV: 작업 세션에 다시 요청했습니다' : `SCV: 다시 요청을 보내지 못했습니다 — ${sent.reason}`))
    }
    // The controls of the cards (ask mode, the summary switch, gears, branch, words): this session's own — or,
    // mirroring, the working session's, pressed from here, when its state says it takes such presses.
    const canAct = Boolean(mirrored) && (await read($, hostActs)) >= MIRROR_ACTS_MIN
    const canActLang = Boolean(mirrored) && (await read($, hostActs)) >= MIRROR_ACTS_LANG
    // the variants buttons, a gear's confirmation switch and the version row: only where the working session takes them
    const canActSwitches = Boolean(mirrored) && (await read($, hostActs)) >= MIRROR_ACTS_SWITCHES
    const hasControls = !mirrored || canAct
    const liveThere = await read($, hostLive)
    const isHeld = (name: string) => (mirrored ? liveThere.includes(name) : liveRuns.has(name))
    const sentLine = await read($, actNote)
    const picksHere = await read($, viewPicks)
    const cameFrom = await read($, fromMirror)
    // SCV's switch in the project this pane shows — its own, or the working session's. null: none to press there.
    const powerHere = mirrored ? await read($, hostPower) : takePower(powerWire(await powerNow($)))
    const isOnHere = powerHere ?? true
    const mirrorLine = mirrored ? (
      <Box flexDirection="column">
        <Box flexDirection="row" justifyContent="space-between" alignItems="center">
          <Text color="#4f8cff">{mirrorLineText({ host: mirrored.host, name: mirrored.name, receivedAt: mirrored.at, at, formatDuration })}</Text>
          <Button key="mirror-ask" label="다시 요청" onPress={() => void askAgain().catch(() => undefined)} />
        </Box>
        {canAct && mirrored.at ? [<Text key="mirror-press-hint" dimColor>여기서 누르면 작업 세션에 메시지 한 줄이 남습니다.</Text>] : []}
      </Box>
    ) : null

    const toggle = (key: keyof Expanded) => () => void update($, expanded, value => ({ ...value, [key]: !value[key] }))

    // Mirroring, a press goes to the working session, which does it on its own side; the note says where it went.
    const sendAct = async (act: MirrorAct, sentNote: string | null) => {
      if (!mirrored) return
      const own = await ownAddress($)
      const sent = await $.session
        .send({ to: { sessionId: mirrored.host }, text: mirrorText({ kind: 'act', address: own.address, act }) })
        .catch((error: unknown) => ({ isDelivered: false as const, reason: String(error) }))
      await update($, note, () => (sent.isDelivered ? sentNote : `작업 세션에 못 보냄: ${sent.reason}`))
    }

    // Mirroring, a press on a card's control goes to the working session, which does it with its own functions and
    // answers with its state; until that comes, the card says the press was sent (or that it could not be). The act
    // is read back the way the working session will read it: one it would drop is not sent. Whether it was sent.
    const pressAct = async (where: ActNote['where'], act: MirrorAct) => {
      if (!mirrored) return false
      const checked = parseAct(JSON.stringify(act))
      if (!checked) {
        await update($, actNote, () => ({ where, text: '보내지 않음 — 값이 너무 길거나 보낼 수 없는 글자가 있습니다' }))

        return false
      }
      const own = await ownAddress($)
      const sent = await $.session
        .send({ to: { sessionId: mirrored.host }, text: mirrorText({ kind: 'act', address: own.address, act: checked }) })
        .catch((error: unknown) => ({ isDelivered: false as const, reason: String(error) }))
      await update($, actNote, () => ({ where, text: sent.isDelivered ? '작업 세션에 보냄 — 반영을 기다림' : `작업 세션에 못 보냄: ${sent.reason}` }))

      return sent.isDelivered
    }
    const sentNote = (where: ActNote['where']) => (sentLine?.where === where ? [<Text key={`act-note-${where}`} dimColor>{sentLine.text}</Text>] : [])

    // The next command into the prompt box, keeping what the person typed; where the box will not take it, copied.
    const fillNext = async (command: string) => {
      if (mirrored) return plan && sendAct({ do: 'fill', slug: plan.slug }, `입력창(작업 세션)에 넣으라고 보냄: ${command}`)
      if (await fillPrompt($, command)) return void (await update($, note, () => `입력창에 넣음: ${command}`))
      const copied = await $.ui.copy({ text: command, surface: e.surface }).catch(() => ({ isCopied: false }))
      await update($, note, () => (copied.isCopied ? `입력창에 못 넣어 복사함: ${command}` : `입력창에 못 넣음 — ${command}`))
    }

    const card = (children: RenderChildren, color = '#30363d') => (
      <Box flexDirection="column" borderStyle="round" borderColor={color} paddingX={1} marginBottom={1}>
        {children}
      </Box>
    )

    // The agent card, in the working session's own pane: over the step flow, or under the top cards where no plan
    // is on screen. The working one's sign blinks as the pane redraws. A row is one value to a line — name and time,
    // step, plan (when not the one on screen), tags, tool — so each reads at a glance in a narrow pane.
    // Every card folds. Its title line is one button — the sign, the title in bold and, dimmed, the one line the card
    // keeps when folded (open: openLine, mostly none) — and a press folds or opens it; the project's store keeps
    // which. foldFacts: what the folded lines are made from, filled in as this drawing learns it (the cards are
    // built last, when all of it is known). The gears card and the word dictionary fold with their own title lines.
    const foldsNow = await read($, folds)
    const foldFacts: FoldFacts = {}
    const foldCard = (id: FoldId, body: RenderChildren | null, color?: string, openLine = '', key = `fold-${id}`, titleColor?: string) => {
      if (body === null) return null
      const isFolded = foldsNow[id]
      const line = isFolded ? foldSummary(id, foldFacts) : openLine

      const head = (
        <Button key={key} plain onPress={() => void (id === 'more' ? toggleMore() : setFold($, id)).catch(() => undefined)}>
          {[isFolded ? '▸ ' : '▾ ', <Text key={`${key}-title`} bold {...(titleColor ? { color: titleColor } : {})}>{FOLD_TITLE[id]}</Text>, ...(line ? [' ', <Text key={`${key}-line`} dimColor>{line}</Text>] : [])]}
        </Button>
      )

      return card(isFolded ? head : [head, body], color)
    }

    const agentBox = mirrored ? null : agentCard(team, at, formatDuration, Math.floor(at / REFRESH_MS), picked?.slug ?? null)
    foldFacts.agentsWorking = agentsAtWork(team).length
    const agentCardEl = agentBox
          ? foldCard(
              'agents',
              <Box key="agent-card" flexDirection="column">
                <Box flexDirection="row" justifyContent="space-between">
                  <Text bold color="#4f8cff">
                    {agentBox.title}
                  </Text>
                  {agentBox.ended ? <Text dimColor>{agentBox.ended}</Text> : null}
                </Box>
                {agentBox.rows.map(row => (
                  <Box key={`agent-${row.id}`} flexDirection="column">
                    <Box flexDirection="row" justifyContent="space-between">
                      <Box flexDirection="row" gap={1}>
                        <Text color={AGENT_COLOR[row.state]}>{row.sign}</Text>
                        <Text bold>{row.name}</Text>
                      </Box>
                      <Text dimColor>{row.time}</Text>
                    </Box>
                    <Text color="#4f8cff">{`  ${row.step}`}</Text>
                    {row.plan ? <Text color="#4f8cff">{`  ${row.plan}`}</Text> : null}
                    {row.tagLine ? <Text dimColor>{`  ${row.tagLine}`}</Text> : null}
                    {row.tool ? <Text dimColor>{`  ${row.tool}`}</Text> : null}
                  </Box>
                ))}
                {agentBox.more ? <Text dimColor>{agentBox.more}</Text> : null}
              </Box>,
              '#4f8cff',
            )
          : null

    // The jobs still running (with their progress) and what finished lately; a step's own live view is in its detail.
    const nowCard = (step: { number: number; name: string } | null) => {
      const view = nowBlock({
        now: nowLine({ tasks: todo, step, tool: state.tool, jobs: board.jobs, extra: board.extra, isWorking: state.isWorking, turnStartedAt: state.turnStartedAt }),
        board,
        done: finished,
        at,
        offsetMinutes: offsetAt(at),
        formatDuration,
      })
      // Only what is useful stays: the jobs left running (with their progress) and what finished lately.
      if (view.jobs.length === 0 && view.done.length === 0) return null

      return card(
        <Box flexDirection="column">
          {view.jobs.length > 0 ? <Text bold>{`뒤에서 도는 일 ${board.jobs.length + board.extra}`}</Text> : null}
          <Box flexDirection="column">
            {view.jobs.map((row, i) => (
              <Box key={`job-${i}`} flexDirection="column">
                {row.isStale ? <Text dimColor>{`· ${row.text}`}</Text> : <Text>{`· ${row.text}`}</Text>}
                {row.ratio !== null ? (
                  <Box width="100%" height={1} backgroundColor="#21262d">
                    <Box width={`${Math.round(row.ratio * 100)}%`} height={1} backgroundColor="#4f8cff" />
                  </Box>
                ) : null}
              </Box>
            ))}
          </Box>
          {view.done.length > 0 ? <Text dimColor>최근 끝난 일</Text> : null}
          <Box flexDirection="column">
            {view.done.map((line, i) => (
              <Text key={`done-${i}`} dimColor>
                {line}
              </Text>
            ))}
          </Box>
        </Box>,
        '#4f8cff',
      )
    }

    const windowsNow = await read($, limits)
    const windowsHeard = await read($, limitsHeard)
    const windowsAge = windowsHeard ? usageAge(windowsHeard.at, at) : ''
    const usedNow = usageLine(windowsNow, offsetAt(at))
    const usage = usedNow && windowsAge ? `${usedNow} · ${windowsAge}` : usedNow
    // The language counts of tokens are written in: the project's own (a viewer draws its working session's).
    const paneLang = langFromSettings(shot.settingsText)
    const sizeNow = await read($, contextSize)
    const context = contextLine(await read($, contextFill), sizeNow?.tokens ?? null, sizeNow?.window ?? null, paneLang)
    const Input = 'Input' in elements ? elements.Input : undefined
    const askView = askModeView(parseAskMode(shot.settingsText))
    const openGear = await read($, gearOpen)
    const gearView = gearCatalog(parseGears(shot.gearsText), await read($, gearRecent), await read($, gearsAll))
    const gearList = gearRows(gearView.shown, Boolean(shot.core) && hasControls)
    const gearRan = await read($, gearRuns)
    const gearBlocks = await read($, gearForms)
    const asksKept = await read($, gearAsks)
    const askOf = (name: string) => (asksKept.index === (shot.gearsText ?? null) ? parseAsk(asksKept.byName[name]) : null)
    const paneMessage = await read($, paneNote)
    const switchMessage = await read($, toggleNote)
    // The gear card's own: its fold, the gear asked about before removal, the runs as their state folders say
    // (the stopped ones past a day left out), and the beat of a row that moves.
    const gearFold = await read($, gearsView)
    const flowBeat = await read($, flowTick)
    const flowMotion = await read($, motion)
    const runRows = drawnRuns(shot, gearRan, isHeld, at)
    const waitLines = waitNoticeLines(waitRows(runRows, at), at)
    // a state from a session that reads no run folder (an older working session's) carries the count alone
    const waitCount = shot.gearRunFiles ? waitLines.length : (shot.gearWaits ?? 0)
    const listedGears = parseGears(shot.gearsText)
    // 이어가기 · 버리기 · 지우기: where the other controls are, for an installed SCV that has the command — and,
    // mirroring, only when the working session says it takes these presses
    const canActRuns = hasControls && Boolean(shot.core) && (!mirrored || (await read($, hostActs)) >= MIRROR_ACTS_RUNS)
    const canDrop = canActRuns && (shot.gearActs ?? []).includes('drop')
    const canRemove = canActRuns && (shot.gearActs ?? []).includes('remove')
    const canSwitch = hasControls && Boolean(shot.core) && (!mirrored || canActSwitches) && (shot.gearActs ?? []).includes('set-confirm')
    const foldLine = gearFoldLine(listedGears.length, waitCount, gearFold.isFolded)
    // How many cells wide the pane is (60 where the surface does not say), and what of it a step flow has.
    const paneColumns = (e.props as { bodyColumns?: number } | undefined)?.bodyColumns ?? 60
    const flowRoom = Math.max(20, paneColumns - 6)
    // How many lines of the pane are in view (0: the surface does not say): a wheel box takes half of them.
    const paneRows = (e.props as { scroll?: { bodyRows?: number } } | undefined)?.scroll?.bodyRows ?? 0

    // The lead picture, in the working session's own pane, over the agent card: the workers this session's lead
    // ledger names — what the host passed to which worker, each worker's steps as a flow, the scopes that are over.
    // Nothing is drawn without a ledger row of this session, where no picture can be drawn, or in a viewer's pane.
    // a row written before its plan's folder existed names the plan without the date and the author
    const planSlugs = plans.map(one => one.slug)
    const leadStagesOf = (slug: string) => {
      const one = plans.find(each => each.slug === slug)

      return one ? deriveStages(mergeMarks(one, reported)).stages : []
    }
    const leadArchivedNames = await read($, leadArchivedPlans)
    const isLeadPlanOver = (slug: string) => {
      const one = plans.find(each => each.slug === slug)

      return leadArchivedNames.includes(slug) || leadPlanOver(one && mergeMarks(one, reported))
    }
    // the ledger says who was given what, the app says who is at work now; a scope that is over is a finished one even
    // when nobody closed it. A finished scope leaves when its plan is over, or a day after it ended. Agents started
    // with no plan named stand together in a temp plan, and the ones at work that no row names are counted
    const leadAppSays = await read($, leadSeenNow)
    const leadRowsNow = leadRows(await read($, leadLedger), seenNow.own).map(row => ({ ...row, plan: leadPlanSlug(planSlugs, row.plan) }))
    const leadState = leadUnknown(
      leadKept(
        leadSettle(leadTemp(leadTrue(leadWorkers(leadRealRows(leadRowsNow)), { seen: leadAppSays, now: at, own: seenNow.own, signals: reported }), { seen: leadAppSays, now: at }), {
          stagesOf: leadStagesOf,
          signals: reported,
          now: at,
          isOver: isLeadPlanOver,
        }),
        { now: at, isOver: isLeadPlanOver },
      ),
      { seen: leadAppSays, now: at },
    )
    // the commands this session left running stand over the picture — only where a lead ledger names this session
    const leadBehindLine = leadRowsNow.length > 0 ? leadBehind(board) : ''
    const leadOpened = await read($, leadDoneOpen)
    const leadLook =
      Svg && (leadBehindLine !== '' || leadState.workers.length > 0 || leadState.finished.length > 0 || (leadState.unknown ?? []).length > 0)
        ? leadView(leadState, {
            behind: leadBehindLine,
            now: at,
            titleOf: slug => titleOf(plans, slug),
            stagesOf: leadStagesOf,
            signals: reported,
            say,
            doneLine: leadOpened === true ? 'open' : leadOpened === false ? 'folded' : leadOpened,
          })
        : null
    // A picture takes no press. On the desktop the green line of each box is a real button laid over the picture, in the
    // room the picture leaves for it; elsewhere the picture draws the line and the button under it is the one to press.
    // The line of a box folds and opens that box alone; the button under the picture does it for every box.
    const leadBoxes = leadLook ? leadLook.cards.flatMap(one => (one.fold ? [one.fold.box] : [])) : []
    const toggleLeadBox = (box: string) => void update($, leadDoneOpen, was => leadBoxPressed(was, box, leadBoxes)).catch(() => undefined)
    const toggleLeadDone = () => void update($, leadDoneOpen, was => leadAllPressed(was, leadBoxes)).catch(() => undefined)
    const isLeadPressed = e.surface === 'desktop'
    const leadOver = leadLook ? leadLook.cards.reduce((sum, one) => sum + (one.fold?.count ?? 0), 0) : 0
    const leadAll = leadAllLine(leadOpened, leadBoxes, leadOver)
    // a picture higher than the engine takes is drawn in pieces, one under the other: every line stays
    const leadDrawn = leadLook ? leadPieces(leadLook, pxOfCells(flowRoom), isLeadPressed ? 'buttons' : 'picture') : []
    // how many workers are at work and how many scopes are over: the card's top line, and the picture's other words.
    // Only a worker at work is counted: one that ended, waits or rests has its box in the picture, which says so.
    const leadGoing = leadAtWork(leadState)
    const isLeadQuiet = leadState.workers.length > 0 && leadGoing.agents + leadGoing.sessions === 0
    const leadCounts = [
      leadBehindLine !== '' ? `뒤의 명령 ${board.jobs.length + board.extra}개` : '',
      isLeadQuiet ? '지금 도는 에이전트 없음' : '',
      leadGoing.agents > 0 ? `에이전트 ${leadGoing.agents}명` : '',
      leadGoing.sessions > 0 ? `전용 세션 ${leadGoing.sessions}개` : '',
      leadState.finished.length > 0 ? `끝난 일 ${leadState.finished.length}개` : '',
    ]
      .filter(Boolean)
      .join(' · ')
    // the same line stands beside the title, open or folded: who is at work is seen either way
    foldFacts.leadLine = leadCounts
    const leadCardEl =
      Svg && leadLook && leadDrawn.length > 0 && leadDrawn.every(piece => Math.max(piece.source.length, piece.motion.length) <= WHEEL_SOURCE_LIMIT)
        ? foldCard(
            'lead',
            [
              <Box key="lead-pictures" flexDirection="column" alignSelf="flex-start">
                {leadDrawn.map((piece, n) => (
                  <Box key={`lead-piece-${n}`} flexDirection="column" alignSelf="flex-start">
                    {/* what moves lies under the picture; its alt says nothing and stays, so the app keeps its document */}
                    {piece.motion !== '' ? <Svg key={`lead-motion-${n}`} source={piece.motion} alt="" width={piece.width} height={piece.height} isInteractive /> : null}
                    <Box key={`lead-still-${n}`} {...(piece.motion !== '' ? { position: 'absolute' as const, top: 0, left: 0, right: 0 } : {})}>
                      <Svg
                        key={`lead-picture-${n}`}
                        source={piece.source}
                        alt={`에이전트 그림 — ${[leadCounts, ...(leadDrawn.length > 1 ? [`${n + 1}/${leadDrawn.length}`] : [])].join(' · ')}`}
                        width={piece.width}
                        height={piece.height}
                        {...(!isLeadPressed && leadMoves(leadLook) ? { isInteractive: true } : {})}
                      />
                    </Box>
                    {leadFoldRows(piece.spots).map(row => (
                      <Box key={`lead-done-at-${row.top}`} position="absolute" top={linesOfPx(row.top)} left={0} right={0} height={1} flexDirection="row">
                        {row.cells.flatMap(({ gap, spot }) => [
                          <Box key={`lead-done-gap-${spot.box}`} width={0} flexGrow={gap} />,
                          <Box key={`lead-done-room-${spot.box}`} width={0} flexGrow={spot.wide} height={1} overflow="hidden" flexDirection="row" alignItems="flex-start">
                            <Button key={`lead-done-${spot.box}`} label={spot.head} plain onPress={() => toggleLeadBox(spot.box)}>
                              <Text wrap="clip">{leadFoldLabel(spot.head, spot.wide)}</Text>
                            </Button>
                          </Box>,
                        ])}
                        <Box width={0} flexGrow={row.rest} />
                      </Box>
                    ))}
                  </Box>
                ))}
              </Box>,
              ...(leadOver > 0
                ? [
                    <Button key="lead-done-toggle" plain onPress={toggleLeadDone}>
                      {[leadAll.sign, <Text key="lead-done-toggle-text" dimColor>{say(leadAll.text)}</Text>]}
                    </Button>,
                  ]
                : []),
            ],
            LEAD_COLOR.passed,
            leadCounts,
            'fold-lead',
            LEAD_COLOR.passed,
          )
        : null

    // 대화로 · Claude 에게 시키기: the gear's command into the prompt box — sent, Claude asks for the values the
    // gear needs and runs it.
    const useGear = (name: string) => handToChat($, name, 'card')
    // SCV was asked for this gear's values and did not print them (an older SCV): the gear goes to the conversation.
    const isUnread = (name: string) => asksKept.index === (shot.gearsText ?? null) && asksKept.byName[name] === ''

    // 실행, on the gear's own line. Mirroring, the press goes to the working session — unless the gear already runs
    // there or has its block open under its line: then the line is only opened here, and nothing is sent.
    const pressRunHere = async (name: string) => {
      if (!mirrored) return pressRun($, name, Boolean(Input))
      await update($, gearOpen, () => name)
      if (!isHeld(name) && !gearBlocks[name]) await pressAct('gears', { do: 'gearPress', name, canType: Boolean(Input) })
    }

    // 이 값으로 실행. Mirroring, what was picked and typed here travels with this one press, never per keystroke.
    const submitHere = async (name: string) => {
      if (!mirrored) return submitValues($, name)
      const { [DATA_FIELD]: data, ...typedArgs } = typedValues.get(name) ?? {}
      if (await pressAct('gears', { do: 'gearSubmit', name, values: { ...picksHere[name], ...typedArgs }, input: data ?? '' })) typedValues.delete(name)
    }

    const answerHere = async (name: string, isYes: boolean) => (mirrored ? void (await pressAct('gears', { do: 'gearConfirm', name, isYes })) : answerConfirm($, name, isYes))
    const stopHere = async (name: string) => (mirrored ? void (await pressAct('gears', { do: 'gearStop', name })) : stopGear($, name))
    // The card's title line: a press folds the card to that line, and unfolds it. Each session folds its own.
    const toggleGears = async () => {
      const one = await update($, gearsView, was => ({ ...was, isFolded: !was.isFolded, asking: null, refusal: null }))
      await setFold($, 'gears', one.isFolded)
    }
    const toggleWords = async () => {
      const one = await update($, wordsView, was => ({ ...was, isOpen: !was.isOpen }))
      await setFold($, 'words', !one.isOpen)
    }
    // A gear's line opened or folded; a question about its removal goes with the fold. A row that moves starts its beat.
    const openGearLine = async (name: string) => {
      await update($, gearsView, one => (one.asking ? { ...one, asking: null, refusal: null } : one))
      await update($, gearOpen, value => (value === name ? null : name))
      await syncFlowBeat($).catch(() => undefined)
    }
    // 이어가기 · 버리기 on a waiting run's line, and the removal of a gear once it was confirmed here.
    const goOnHere = async (token: string) => (mirrored ? void (await pressAct('gears', { do: 'gearGoOn', token })) : goOnRun($, token))
    const dropHere = async (token: string) => (mirrored ? void (await pressAct('gears', { do: 'gearDrop', token })) : dropRun($, token))
    const switchConfirmHere = async (name: string, to: 'ask' | 'none') => (mirrored ? void (await pressAct('gears', { do: 'gearAsk', name, to })) : switchGearConfirm($, name, to))
    const removeGearHere = async (name: string) => {
      if (!mirrored) return removeGear($, name)
      await askRemoveGear($, null)
      await pressAct('gears', { do: 'gearRemove', name })
    }

    // An opened gear's flow: its teeth in order with each one's state, the row for this beat, and the line under it.
    // The steps are the run's own while its folder exists (a run started in the conversation too), then those the
    // pane kept of its own run, else the gear's flow line. null: the flow cannot be read (nothing is made up).
    const flowOf = (name: string, run: GearRun | undefined, isHeldRun: boolean) => {
      const runRow = gearRunOf(runRows, name)
      const steps = runRow && runRow.steps.length > 0 ? runRow.steps : !runRow && run?.steps ? parseRunSteps(run.steps) : null
      const teeth = gearFlowOf(shot.gearsText, `flow: ${shot.gearFlows?.[name] ?? ''}`, name, steps)
      if (teeth.length === 0) return null
      const failed = run ? failedOf(run.tail) : null
      const ended: FlowEnd | null = run
        ? { exitCode: run.exitCode, isStopped: run.isStopped, isLost: run.exitCode === null && !run.isStopped && !isHeldRun, at: run.at ?? null, failedAt: failed?.step ?? null, failedCode: failed?.code ?? null, tookMs: Math.max(0, (run.endedAt ?? at) - run.startedAt) }
        : null
      const states = flowStates(teeth, runRow, ended)
      const isMovingNow = flowMotion && flowMoves(states) && (isHeldRun || isRowMoving(runRow, at))
      const elapsedMs =
        runRow?.kind === 'run' ? (runRow.stepAt !== null ? at - runRow.stepAt : run && run.exitCode === null ? at - run.startedAt : null) : runRow?.kind === 'handoff' && runRow.since !== null ? at - runRow.since : null

      return { runRow, scene: flowFrame(states, isMovingNow ? flowBeat : 0), now: flowNowLine(states, { elapsedMs: elapsedMs === null ? null : Math.max(0, elapsedMs), ended: runRow ? null : ended }) }
    }

    // The row: a cell a tooth — its glyph, name and mark in a frame of its state's colour — and between two cells
    // the line that joins them, green once the tooth before it is done, with the dot of the tooth that runs. A row
    // wider than the pane goes on in the next line.
    const FLOW_LIT = '#3a3426'
    const flowRow = (name: string, scene: FlowScene) => (
      <Box flexDirection="column">
        {flowLines(scene, flowRoom).map((line, at) => (
          <Box key={`gear-flow-${name}-${at}`} flexDirection="row" alignItems="center">
            {line.flatMap(({ cell, link }, i) => [
              <Box key={`gear-tooth-${name}-${at}-${i}`} flexDirection="column" alignItems="center" flexShrink={0} borderStyle="round" borderColor={cell.frame} paddingX={1} {...(cell.isLit ? { backgroundColor: FLOW_LIT } : {})}>
                <Text color={cell.color}>{cell.glyph}</Text>
                <Text color={cell.color}>{cell.name}</Text>
                <Text color={cell.color} dimColor>{cell.mark}</Text>
              </Box>,
              ...(link
                ? [
                    <Box key={`gear-link-${name}-${at}-${i}`} flexDirection="row" flexShrink={0}>
                      {link.parts.map((part, j) => (
                        <Text key={`part-${j}`} color={part.color}>{part.text}</Text>
                      ))}
                    </Box>,
                  ]
                : []),
            ])}
          </Box>
        ))}
      </Box>
    )

    // The line under the row. A run that waits before a step that reaches outside has 실행 · 취소 on that line
    // when its question is not open under the gear (then the question has them) — in this session only: mirroring,
    // 이어가기 has the working session open the question.
    const nowRow = (name: string, view: NonNullable<ReturnType<typeof flowOf>>, form: GearForm | undefined) => {
      const now = view.now
      if (!now) return null
      const wait = view.runRow?.kind === 'confirm' ? view.runRow : null
      const step = wait?.wait ?? null
      const hasButtons = now.kind === 'asking' && wait !== null && step !== null && !form && !mirrored && hasControls && Boolean(shot.core) && !isHeld(name)

      return (
        <Box flexDirection="column">
          <Box flexDirection="row" justifyContent="space-between" alignItems="center">
            <Box flexDirection="row" flexShrink={1}>
              <Text color={now.color}>{now.text}</Text>
            </Box>
            <Box flexDirection="row" gap={1}>
              {hasButtons && wait && step !== null
                ? [
                    <Button key={`gear-wait-yes-${name}`} label="실행" variant="primary" onPress={() => void answerWait($, name, wait.token, step, true).catch(() => undefined)} />,
                    <Button key={`gear-wait-no-${name}`} label="취소" onPress={() => void answerWait($, name, wait.token, step, false).catch(() => undefined)} />,
                  ]
                : []}
            </Box>
          </Box>
          {now.note ? [<Text key="gear-now-note" dimColor>{now.note}</Text>] : []}
        </Box>
      )
    }

    // 지우기, asked about: the question with 지우기 · 취소 — or why the gear cannot be removed, with nothing to confirm.
    const removeBlock = (name: string) => {
      const asked = removeAsk(name, [], [])

      return gearFold.refusal ? (
        <Text color="#f85149">{gearFold.refusal}</Text>
      ) : asked.kind === 'ask' ? (
        <Box flexDirection="column">
          <Text color="#f85149">{asked.lines[0] ?? ''}</Text>
          <Box flexDirection="row" justifyContent="space-between" alignItems="center" paddingLeft={2}>
            <Box flexDirection="row" flexShrink={1}>
              <Text dimColor>{asked.lines[1] ?? ''}</Text>
            </Box>
            <Box flexDirection="row" gap={1}>
              <Button key="gear-remove-yes" onPress={() => void removeGearHere(name).catch(() => undefined)}>
                <Text color="#f85149">지우기</Text>
              </Button>
              <Button key="gear-remove-no" label="취소" onPress={() => void askRemoveGear($, null)} />
            </Box>
          </Box>
        </Box>
      ) : null
    }

    // A choice button pressed: the block remembers it. Mirroring, the pick stays here until the block is submitted.
    const pickValue = (name: string, arg: string, value: string) =>
      mirrored
        ? update($, viewPicks, all => ({ ...all, [name]: { ...all[name], [arg]: value } }))
        : update($, gearForms, all => {
            const form = all[name]

            return form?.kind === 'values' ? { ...all, [name]: { ...form, picked: { ...form.picked, [arg]: value } } } : all
          })

    // The values of a gear, set here: a row of buttons where its description lists the choices (the value now is
    // the one picked), a field for a value to type and for the data it reads, then the run — or Claude.
    const valuesBlock = (name: string, form: Extract<GearForm, { kind: 'values' }>) => {
      const asked = askOf(name)
      if (!asked) return null
      const isTyped = asked.hasInput || asked.args.some(arg => arg.isOpen && argChoices(arg.desc, arg.value).kind === 'field')

      return (
        <Box flexDirection="column" marginTop={1}>
          <Text bold>값 정하기</Text>
          {asked.args.map(arg => {
            const how = argChoices(arg.desc, arg.value)
            if (!arg.isOpen) return <Text key={`gear-fixed-${name}-${arg.name}`} dimColor>{`${arg.name} = ${arg.value} — 기어가 정해 둠`}</Text>
            if (how.kind === 'buttons') {
              return (
                <Box key={`gear-arg-row-${name}-${arg.name}`} flexDirection="column">
                  <Text dimColor>{`${arg.name} — ${arg.desc}`}</Text>
                  <Box flexDirection="row" gap={1}>
                    {how.choices.map((choice, i) => (
                      <Button
                        key={`gear-pick-${name}-${arg.name}-${i}`}
                        label={`${(picksHere[name]?.[arg.name] ?? form.picked[arg.name] ?? arg.value) === choice ? '●' : '○'} ${choice}`}
                        onPress={() => void pickValue(name, arg.name, choice)}
                      />
                    ))}
                  </Box>
                </Box>
              )
            }

            return Input ? (
              <Input
                key={`gear-arg-${name}-${arg.name}`}
                label={arg.name}
                placeholder={arg.desc || '값을 적기'}
                value={arg.value}
                submitLabel="값 넣기"
                onInput={(value: string) => noteTyped(name, arg.name, value)}
                onSubmit={(value: string) => noteTyped(name, arg.name, value)}
              />
            ) : (
              <Text key={`gear-arg-${name}-${arg.name}`} dimColor>{`${arg.name} = ${arg.value} — ${arg.desc}`}</Text>
            )
          })}
          {asked.hasInput && Input
            ? [
                <Input
                  key={`gear-input-${name}`}
                  label="넣을 자료"
                  rows={3}
                  placeholder={`이 기어가 읽을 자료(${asked.inputKind ?? ''})를 적기`}
                  submitLabel="이 값으로 실행"
                  onInput={(value: string) => noteTyped(name, DATA_FIELD, value)}
                  onSubmit={(value: string) => {
                    noteTyped(name, DATA_FIELD, value)
                    void submitHere(name).catch(() => undefined)
                  }}
                />,
              ]
            : []}
          {isTyped && !Input
            ? [<Text key="no-field" dimColor>{mirrored ? '이 화면에는 입력 칸이 없어 값을 적을 수 없습니다.' : '이 화면에는 입력 칸이 없어 값을 적을 수 없습니다 — Claude 에게 맡기면 물어봅니다.'}</Text>]
            : []}
          <Box flexDirection="row" gap={1}>
            {isTyped && !Input ? [] : [<Button key={`gear-go-${name}`} label="이 값으로 실행" variant="primary" onPress={() => void submitHere(name).catch(() => undefined)} />]}
            {mirrored ? [] : [<Button key={`gear-chat-${name}`} label="Claude 에게 맡기기" onPress={() => void handToChat($, name, form.from).catch(() => undefined)} />]}
          </Box>
        </Box>
      )
    }

    // The question before a gear that reaches outside runs: what goes out, then 실행 or 취소.
    const confirmBlock = (name: string, form: Extract<GearForm, { kind: 'confirm' }>) => (
      <Box flexDirection="column" marginTop={1}>
        <Text bold color="#e3b341">밖으로 나가는 일 — 확인</Text>
        {form.lines.map((line, i) => (
          <Text key={`gear-ask-${name}-${i}`}>{line}</Text>
        ))}
        <Box flexDirection="row" gap={1}>
          <Button key={`gear-confirm-yes-${name}`} label="실행" variant="primary" onPress={() => void answerHere(name, true).catch(() => undefined)} />
          <Button key={`gear-confirm-no-${name}`} label="취소" onPress={() => void answerHere(name, false).catch(() => undefined)} />
        </Box>
      </Box>
    )

    // 'more' folds like every card; the older key is still written, so a version before the folds reads it as it was
    const toggleMore = async () => {
      const next = await setFold($, 'more')
      await update($, expanded, one => ({ ...one, more: !next.more }))
      await $.store.set(MORE_KEY, !next.more).catch(() => undefined)
    }

    const lightState = await read($, light)
    const lightLine = await read($, lightSaid)
    const said = lightLine && isOnHere ? lightSaidParts(lightLine) : null
    const fillNow = await read($, contextFill)
    // Mirroring, each of these goes to the working session, with the value to end at; a press that would change
    // nothing there (the mark at the end of its bar, the branch already checked out) sends nothing.
    const switchLight = async () => (mirrored ? void (await pressAct('limits', { do: 'lightSwitch', isOn: !lightState.isOn })) : setLight($, one => ({ ...one, isOn: !one.isOn })))
    // ◀ · ▶: the mark one step down or up the bar.
    const stepLight = async (by: number) => {
      if (!mirrored) return setLight($, one => moveLight(one, one.percent + by))
      const next = moveLight(lightState, lightState.percent + by).percent
      if (next !== lightState.percent) await pressAct('limits', { do: 'lightMark', percent: next })
    }
    // The compaction row under it: Claude Code's own auto-compact as last read. A viewer's presses go to the working
    // session, and only to one that says it takes them; a press that would change nothing there sends nothing.
    const compactNow = await read($, compact)
    const compactLine = await read($, compactNote)
    const canActCompact = hasControls && (!mirrored || (await read($, hostActs)) >= MIRROR_ACTS_COMPACT)
    // with SCV off no clear comes at the mark, whatever its own switch says
    const lightAtWork = isOnHere ? lightState : { ...lightState, isOn: false }
    const compactRow = compactRowOf(compactNow, lightAtWork, compactWish(shot), { hasControls: canActCompact, hasSettings: lightInFile(shot) !== null, language: paneLang })
    // the notice stands out (the pane's yellow) while compaction comes before the reset does
    const compactWarns = compactBeforeClear(compactNow, lightAtWork, paneLang) !== null
    const pressCompact = async () => {
      if (!compactNow) return
      if (!mirrored) return switchCompact($, !compactNow.isOn)
      await pressAct('limits', { do: 'compactSwitch', isOn: !compactNow.isOn })
    }
    // ◀ · ▶: the mark one step down or up, never under the smallest mark or over the model window.
    const stepCompact = async (by: number) => {
      if (!compactNow) return
      if (!mirrored) return moveCompact($, now => compactStep(now.mark, by, now.window))
      const next = compactStep(compactNow.mark, by, compactNow.window)
      if (next !== compactNow.mark) await pressAct('limits', { do: 'compactMark', tokens: next })
    }
    const resetCompact = async () => (mirrored ? void (await pressAct('limits', { do: 'compactMark', tokens: null })) : moveCompact($, () => null))
    const where = await read($, place)
    const picking = await read($, branchPick)
    const pressBranches = async () => (mirrored ? void (await pressAct('limits', { do: 'branchList', isOpen: !picking })) : openBranches($))
    const pickBranch = async (to: string) => {
      if (!mirrored) return switchBranch($, to)
      if (to !== where.branch?.name) await pressAct('limits', { do: 'branchPick', to })
    }
    const whereNote = await read($, placeNote)
    // The version row: this session's own, or (a viewer) the working session's as it sent it — the buttons then act
    // there. A working session that does not send it (an older one) leaves the viewer with no row.
    const hostVer = mirrored && canActSwitches ? await read($, hostVersion) : null
    const verRow = mirrored ? (hostVer ? versionRow(hostVer.versions, hostVer.run) : null) : versionRow(await read($, versions), await read($, updateRun))
    const pressVersion = async (press: 'check' | 'update' | 'reload') =>
      mirrored ? void (await pressAct('limits', { do: 'version', press })) : press === 'update' ? pressUpdate($) : press === 'reload' ? pressReload($) : pressCheck($)
    // The row under it: whether updates reach the open sessions by themselves. Only in the working session's own pane
    // (turning it on changes that computer's settings file, so a viewer is shown no row).
    const liveNow = await read($, liveFolder)
    const liveLine = mirrored || !verRow ? null : liveRow(liveNow.state, isLiveRoot($.plugin.root))
    // What the gallery card draws from: this session's own gallery, or (a viewer) what the working session sent of it.
    const shelf: GalleryWire = (mirrored ? await read($, hostGallery) : await read($, gallery)) ?? NO_GALLERY_WIRE
    const galleryCount = shelf.count
    const shelfUrl = shelf.url
    const shelfFail = mirrored ? null : await read($, galleryFail)
    const openFail = await read($, galleryOpenFail)
    // a viewer's publish press goes to the working session, and only to one that says it takes it
    const canActGallery = (await read($, hostActs)) >= MIRROR_ACTS_GALLERY
    // With a page up the control is, on the desktop, a button that shows it inside the app (in a session that has
    // the tool for it, and until the app refused once), and elsewhere a link the surface opens on the device it is
    // pressed on; Claude is asked nothing.
    const hasOpenTool = await read($, galleryOpenTool)
    const controlOf = (url: string | null, count: number) => galleryControl({ surface: e.surface, url, count, hasLink: Boolean(Link), hasControls, hasOpenTool, isOpenRefused: openFail !== null })
    const shelfControl = controlOf(shelfUrl, galleryCount)
    // The galleries by name, newest first — the newest few, then how many more. A name opens that gallery's page the
    // way "크게 보기" opens the current one's (a button that shows it inside the app, or a link); one whose page is
    // not up is its name alone.
    const shelfRows = galleryRowsShown(shelf.rows)
    const folder = shot.root ? shortPath(shot.root, where.home) : null
    const branchLabel = where.branch ? (where.branch.isBranch ? where.branch.name : `${where.branch.name} (브랜치 없음)`) : null
    // The language row (after 0.6.2), last in the card: the project's SCV language, picked from the languages the
    // pane carries or typed by name. Only where the project has a settings file; a viewer's press goes to the working
    // session, and only to one that takes it.
    const langNow = langFromSettings(shot.settingsText)
    const langView = langNow ? langChoice(langNow) : null
    const langOpen = await read($, langPick)
    const langLine = await read($, langNote)
    const canPickLang = hasControls && (mirrored ? canActLang : Boolean(shot.core))
    const isPackMissing = !mirrored && langView?.pick === 'other' && !parsePack((await read($, langPack)).text)
    const pickLang = async (to: string) => {
      if (to === 'other') return void (await update($, langPick, () => 'other' as const))
      if (!mirrored) return setLang($, to)
      await update($, langPick, () => null)
      const lang = cleanLang(to)
      if (!lang) return void (await update($, langNote, () => '언어 이름으로 쓸 수 없는 글 — 글자와 숫자, 띄어쓰기만'))
      if (lang !== langNow) await pressAct('limits', { do: 'lang', to: lang })
    }
    const langRows = () =>
      langView
        ? [
            <Box key="lang-row" flexDirection="row" gap={1} alignItems="center">
              <Text bold>언어</Text>
              {canPickLang ? (
                <Button
                  key="lang-open"
                  label={`${langView.name} ${langOpen ? '▴' : '▾'}`}
                  onPress={() => void Promise.all([update($, langPick, value => (value ? null : ('list' as const))), update($, langNote, () => null)]).catch(() => undefined)}
                />
              ) : (
                <Text dimColor>{langView.name}</Text>
              )}
            </Box>,
            ...(langOpen && canPickLang
              ? [
                  <Box key="lang-list" flexDirection="column">
                    {Select ? (
                      <Select key="lang-pick" label="언어 고르기" options={[...LANG_OPTIONS]} value={langOpen === 'other' ? 'other' : langView.pick} onSelect={(value: string) => void pickLang(value).catch(() => undefined)} />
                    ) : (
                      LANG_OPTIONS.map(one => <Button key={`lang-to-${one.value}`} label={one.label} onPress={() => void pickLang(one.value).catch(() => undefined)} />)
                    )}
                    {langOpen !== 'other' ? null : Input ? (
                      <Input
                        key="lang-name"
                        label="다른 언어"
                        placeholder="언어 이름 — 예: français"
                        value={langView.pick === 'other' ? langView.name : ''}
                        submitLabel="이 언어로"
                        onInput={(value: string) => void (langTyped.name = value)}
                        onSubmit={(value: string) => {
                          langTyped.name = value
                          void pickLang(cleanLang(value) ?? '').catch(() => undefined)
                        }}
                      />
                    ) : (
                      <Text dimColor>이 화면에는 입력 칸이 없어 값을 적을 수 없습니다.</Text>
                    )}
                  </Box>,
                ]
              : []),
            ...(langLine ? [<Text key="lang-note" dimColor>{langLine}</Text>] : []),
            ...(isPackMissing && !langLine
              ? [
                  <Box key="lang-missing" flexDirection="row" gap={1} alignItems="center">
                    <Text dimColor>{`${langView.name} 번역이 아직 없음 — 영어로 보임`}</Text>
                    {canPickLang ? <Button key="lang-ask" label="번역 요청" onPress={() => void askPack($, langView.name).catch(() => undefined)} /> : null}
                  </Box>,
                ]
              : []),
          ]
        : []

    // One gallery's row: its name — pressed, its page opens — and its state.
    const galleryRow = (row: GalleryRow, index: number) => {
      const control = row.url ? controlOf(row.url, 1) : { kind: 'none' as const }

      return (
        <Box key={`gallery-row-box-${index}`} flexDirection="row" gap={1} alignItems="center">
          {control.kind === 'open' ? (
            <Button key={`gallery-row-${index}`} label={row.name} onPress={() => void openGalleryInApp($, control.url).catch(() => undefined)} />
          ) : control.kind === 'link' && Link ? (
            <Link href={control.href} label={row.name} />
          ) : (
            <Text>{row.name}</Text>
          )}
          <Text dimColor>{row.state}</Text>
        </Box>
      )
    }

    // The gallery: how many things are gathered and the one control that opens its page — a link once the page is up,
    // before that a button that publishes it — then the galleries by name. No row per thing: the page shows them.
    // No card with nothing gathered.
    const galleryCard = () =>
      galleryCount > 0
        ? foldCard(
            'gallery',
            <Box flexDirection="column">
              <Box flexDirection="row" gap={1} alignItems="center">
                <Text bold>{`갤러리 · ${galleryCount}`}</Text>
                {shelfControl.kind === 'open' ? (
                  <Button key="gallery-open" label="크게 보기" onPress={() => void (mirrored ? openGalleryInApp($, shelfControl.url) : pressGallery($, e.surface)).catch(() => undefined)} />
                ) : shelfControl.kind === 'link' && Link ? (
                  <Link href={shelfControl.href} label="크게 보기" />
                ) : shelfControl.kind === 'publish' && (!mirrored || canActGallery) ? (
                  <Button key="gallery-open" label="크게 보기" onPress={() => void (mirrored ? pressAct('limits', { do: 'galleryOpen' }) : pressGallery($, e.surface)).catch(() => undefined)} />
                ) : null}
              </Box>
              {shelfRows.rows.map(galleryRow)}
              {shelfRows.more > 0 ? <Text dimColor>{`외 ${shelfRows.more}개`}</Text> : null}
              {shelfFail ? <Text dimColor>{`올리지 못함 — ${shelfFail}`}</Text> : null}
              {openFail ? <Text dimColor>{`앱에서 열지 못함 — ${openFail}`}</Text> : null}
            </Box>,
          )
        : null

    // The folder and branch the session works in, then context · usage; a row only for a value this session has.
    const limitsCard = () =>
      usage || context || folder || langView || verRow
        ? foldCard(
            'limits',
            <Box flexDirection="column">
              {verRow ? (
                <Box flexDirection="row" gap={1} alignItems="center">
                  <Text bold>버전</Text>
                  <Text dimColor>{verRow.text}</Text>
                  {hasControls
                    ? [
                        <Button
                          key="version-update"
                          label={verRow.label}
                          {...(verRow.isOn ? { variant: 'primary' as const } : { dimColor: true })}
                          onPress={() => void (verRow.isOn ? pressVersion('update') : verRow.isUpdated ? pressVersion('reload') : verRow.isBusy ? Promise.resolve() : pressVersion('check')).catch(() => undefined)}
                        />,
                        <Button key="version-reload" label="↻" onPress={() => void pressVersion('reload').catch(() => undefined)} />,
                      ]
                    : []}
                </Box>
              ) : null}
              {verRow?.note ? <Text dimColor>{verRow.note}</Text> : null}
              {liveLine ? (
                <Box flexDirection="row" gap={1} alignItems="center">
                  <Text bold>자동 적용</Text>
                  <Text dimColor>{liveLine.word}</Text>
                  {liveLine.button && hasControls ? [<Button key="live-on" label={liveLine.button} onPress={() => void pressLiveOn($).catch(() => undefined)} />] : []}
                </Box>
              ) : null}
              {liveLine && (liveNow.note ?? liveLine.hint) ? <Text dimColor>{liveNow.note ?? liveLine.hint}</Text> : null}
              {folder ? (
                <Box flexDirection="row" gap={1}>
                  <Text bold>폴더</Text>
                  <Text dimColor>{folder}</Text>
                </Box>
              ) : null}
              {branchLabel ? (
                <Box flexDirection="row" gap={1} alignItems="center">
                  <Text bold>브랜치</Text>
                  {hasControls ? <Button key="branch-open" label={`${branchLabel} ${picking ? '▴' : '▾'}`} onPress={() => void pressBranches().catch(() => undefined)} /> : <Text dimColor>{branchLabel}</Text>}
                </Box>
              ) : null}
              {picking && hasControls ? (
                <Box flexDirection="column">
                  {Select ? (
                    <Select
                      key="branch-pick"
                      label="바꿀 브랜치"
                      options={picking.map(value => ({ value }))}
                      {...(where.branch?.isBranch && picking.includes(where.branch.name) ? { value: where.branch.name } : {})}
                      onSelect={(value: string) => void pickBranch(value).catch(() => undefined)}
                    />
                  ) : (
                    picking.slice(0, 12).map((name, i) => <Button key={`branch-to-${i}`} label={name} onPress={() => void pickBranch(name).catch(() => undefined)} />)
                  )}
                </Box>
              ) : null}
              {whereNote ? <Text dimColor>{whereNote}</Text> : null}
              {context ? (
                <Box flexDirection="row" gap={1}>
                  <Text bold>컨텍스트</Text>
                  <Text dimColor>{context}</Text>
                </Box>
              ) : null}
              {usage ? (
                <Box flexDirection="row" gap={1}>
                  <Text bold>사용 한도</Text>
                  <Text dimColor>{usage}</Text>
                </Box>
              ) : null}
              {context && isOnHere ? (
                <Box flexDirection="row" justifyContent="space-between" alignItems="center">
                  <Box flexDirection="row" gap={1}>
                    <Text bold>컨텍스트 초기화</Text>
                    <Text dimColor>{lightLabel(lightState)}</Text>
                  </Box>
                  <Box flexDirection="row">
                    {hasControls ? [<Button key="light-toggle" label={lightState.isOn ? '끄기' : '켜기'} onPress={() => void switchLight().catch(() => undefined)} />] : []}
                  </Box>
                </Box>
              ) : null}
              {context && lightAtWork.isOn && hasControls ? (
                <Box flexDirection="row" gap={1} alignItems="center">
                  <Button key="light-down" label="◀" onPress={() => void stepLight(-LIGHT_STEP).catch(() => undefined)} />
                  {Svg ? <Svg source={lightBarSvg(lightState.percent, fillNow)} alt={`초기화 기준 ${lightState.percent}% · 지금 ${contextLine(fillNow ?? null)}`} /> : null}
                  <Button key="light-up" label="▶" onPress={() => void stepLight(LIGHT_STEP).catch(() => undefined)} />
                </Box>
              ) : null}
              {said?.name ? (
                <Box flexDirection="row" gap={1}>
                  <Text bold>{said.name}</Text>
                  <Text dimColor>{said.value}</Text>
                </Box>
              ) : said ? (
                <Text dimColor>{said.value}</Text>
              ) : null}
              {context ? (
                <Box flexDirection="row" justifyContent="space-between" alignItems="flex-start">
                  <Box flexDirection="row" gap={1}>
                    <Text bold>컨텍스트 압축</Text>
                    <Box flexDirection="column">
                      <Text dimColor>{compactRow.label}</Text>
                      {compactRow.source !== null ? <Text dimColor>{compactRow.source}</Text> : null}
                    </Box>
                  </Box>
                  <Box flexDirection="row">
                    {compactRow.toggle ? [<Button key="compact-toggle" label={compactRow.toggle} onPress={() => void pressCompact().catch(() => undefined)} />] : []}
                  </Box>
                </Box>
              ) : null}
              {context && compactRow.step !== null ? (
                <Box flexDirection="row" gap={1} alignItems="center">
                  <Button key="compact-down" label="◀" onPress={() => void stepCompact(-COMPACT_STEP).catch(() => undefined)} />
                  <Text>{compactRow.step}</Text>
                  <Button key="compact-up" label="▶" onPress={() => void stepCompact(COMPACT_STEP).catch(() => undefined)} />
                  {compactRow.hasReset ? [<Button key="compact-reset" label="기본값으로" onPress={() => void resetCompact().catch(() => undefined)} />] : []}
                </Box>
              ) : null}
              {context && compactRow.notice ? compactWarns ? <Text color="#e3b341">{compactRow.notice}</Text> : <Text dimColor>{compactRow.notice}</Text> : null}
              {context && compactLine ? <Text dimColor>{compactLine}</Text> : null}
              {langRows()}
              {sentNote('limits')}
            </Box>,
            '#4f8cff',
          )
        : null

    const pressAskMode = async () => (mirrored ? void (await pressAct('askMode', { do: 'askMode', to: askView.next })) : switchAskMode($, askView.next))
    // Two switch sentences, one line each: the ask mode (a press switches it as before) and the variants (a press runs
    // SCV's variants command; where the installed SCV has none, the line alone).
    const askSwitch = askSwitchView(parseAskMode(shot.settingsText))
    const variantsNow = variantsView(parseVariants(shot.settingsText), hasControls && (!mirrored || canActSwitches) && Boolean(shot.core) && Boolean(shot.hasVariants))
    const pressVariants = async (args: string[]) => {
      if (!mirrored) return switchVariants($, args)
      const act = variantsAct(args)
      if (act) await pressAct('askMode', act)
    }
    // The review row (검토 자료): which review material SCV makes — none, the flow picture before building, or that
    // and the replay screen after. Three buttons with the chosen one pressed, and one line that says what the chosen
    // value does. Only where the installed SCV makes review material; a viewer's press goes to the working session,
    // and only to one that takes it — elsewhere the row says the value with no button.
    const review = shot.hasReview ? reviewModeRow(shot.settingsText) : null
    const canPickReview = hasControls && Boolean(shot.core) && (!mirrored || (await read($, hostActs)) >= MIRROR_ACTS_REVIEW)
    const pressReview = async (to: ReviewMode) => {
      if (!review || to === review.mode) return
      if (!mirrored) return switchReview($, to)
      await pressAct('askMode', { do: 'reviewMode', to })
    }
    const reviewRows = () =>
      review
        ? [
            // in English the three buttons are wider than what the title leaves of a narrow pane: they go under it
            <Box key="review-row" flexDirection="row" flexWrap="wrap" justifyContent="space-between" alignItems="center">
              <Text>{review.title}</Text>
              <Box flexDirection="row" gap={1}>
                {canPickReview
                  ? review.buttons.map(one => (
                      <Button key={one.key} label={one.label} {...(one.isPressed ? { variant: 'primary' as const } : {})} onPress={() => void pressReview(one.to).catch(() => undefined)} />
                    ))
                  : [<Text key="review-value" dimColor>{review.label}</Text>]}
              </Box>
            </Box>,
            <Text key="review-note" dimColor>{review.note}</Text>,
          ]
        : []

    // SCV's own switch, for this project alone: the first row, only where the installed SCV has one. A viewer's press
    // goes to the working session.
    const power = scvSwitchView(isOnHere)
    const pressPower = async () => (mirrored ? void (await pressAct('askMode', { do: 'power', to: power.next })) : switchPower($, power.next))
    const powerRows = () =>
      powerHere === null
        ? []
        : [
            <Box key="scv-switch-row" flexDirection="row" justifyContent="space-between" alignItems="center">
              <Text>{power.line}</Text>
              <Box flexDirection="row">
                {hasControls ? [<Button key="scv-switch" label={power.label} onPress={() => void pressPower().catch(() => undefined)} />] : []}
              </Box>
            </Box>,
            ...(power.note ? [<Text key="scv-switch-note" dimColor>{power.note}</Text>] : []),
          ]
    const askRows = () => [
      <Box key="ask-mode-row" flexDirection="row" justifyContent="space-between" alignItems="center">
        <Text>{askSwitch.line}</Text>
        <Box flexDirection="row">
          {hasControls ? [<Button key="ask-mode-switch" label={askSwitch.label} onPress={() => void pressAskMode().catch(() => undefined)} />] : []}
        </Box>
      </Box>,
      <Box key="variants-row" flexDirection="row" justifyContent="space-between" alignItems="center">
        <Text>{variantsNow.line}</Text>
        <Box flexDirection="row" gap={1}>
          {variantsNow.buttons.map(one => (
            <Button key={one.key} label={one.label} {...(one.isDisabled ? { dimColor: true } : {})} onPress={() => void (one.isDisabled ? Promise.resolve() : pressVariants(one.args)).catch(() => undefined)} />
          ))}
        </Box>
      </Box>,
    ]

    // One card for the switches, a line each, and under them what the last press said: SCV's own first, and — while
    // it is off — no other. The gears card below has its own note: a switch never speaks there.
    const switchCard = () =>
      foldCard(
        'switch',
        <Box flexDirection="column">
          {powerRows()}
          {isOnHere ? askRows() : []}
          {isOnHere ? reviewRows() : []}
          {switchMessage ? <Text dimColor>{switchMessage}</Text> : null}
          {sentNote('askMode')}
        </Box>,
      )

    // The plugins' order, folded by itself: who runs at which moment, the last command one hook lost to another — or,
    // run in order, what each made of it — how they run, and the order itself, one for every project. A viewer draws
    // the working session's, and a press there goes to it.
    const orderFacts = mirrored ? await read($, hostOrder) : await orderNow($, isOnHere)
    foldFacts.orderLine = orderFacts ? orderFoldLine(orderFacts, say, isOnHere) : ''
    const orderIds = (orderFacts?.order ?? []).map(one => one.id)
    const pressOrderMode = async (to: OrderMode) => {
      if (to === orderFacts?.mode) return
      await (mirrored ? pressAct('order', { do: 'orderMode', to }) : setOrderMode($, to))
    }
    const pressOrderMove = async (id: string, by: -1 | 1) => {
      const names = moveName(orderIds, id, by)
      if (names.join('\n') === orderIds.join('\n')) return
      await (mirrored ? pressAct('order', { do: 'orderNames', names }) : setOrderNames($, names))
    }
    const orderRow = (key: string, label: string, value: string, isWarning = false) => (
      <Box key={key} flexDirection="row" gap={1} alignItems="flex-start">
        <Box width={10} flexShrink={0}>
          <Text {...(isWarning ? { color: STATE_COLOR.doing } : { bold: true })}>{label}</Text>
        </Box>
        <Box flexShrink={1}>
          <Text {...(isWarning ? { color: STATE_COLOR.doing } : { dimColor: true })}>{value}</Text>
        </Box>
      </Box>
    )
    // What became of the last command: a title line, and what it was at each place.
    const orderBlock = (key: string, title: string, rows: readonly { label: string; value: string }[], isWarning: boolean) => (
      <Box key={key} flexDirection="column">
        <Text {...(isWarning ? { color: STATE_COLOR.doing } : { bold: true })}>{title}</Text>
        {rows.map((row, i) => orderRow(`${key}-${i}`, row.label, row.value, isWarning))}
      </Box>
    )
    const orderList = () => (
      <Box key="order-list" flexDirection="column" gap={0.4}>
        {(orderFacts?.order ?? []).map((one, i, all) => (
          <Box key={`order-${one.id}`} flexDirection="row" justifyContent="space-between" alignItems="center">
            <Box flexDirection="row" gap={1}>
              <Box width={1} flexShrink={0}>
                <Text dimColor>{String(i + 1)}</Text>
              </Box>
              <Text>{one.name}</Text>
            </Box>
            <Box flexDirection="row" gap={1}>
              <Button key={`order-up-${one.id}`} label="▲" {...(i === 0 ? { dimColor: true } : {})} onPress={() => void pressOrderMove(one.id, -1).catch(() => undefined)} />
              <Button key={`order-down-${one.id}`} label="▼" {...(i === all.length - 1 ? { dimColor: true } : {})} onPress={() => void pressOrderMove(one.id, 1).catch(() => undefined)} />
            </Box>
          </Box>
        ))}
      </Box>
    )
    const orderCard = () => {
      if (!orderFacts) return null
      if (orderFacts.isUnheard) return foldCard('order', <Text dimColor>새 세션이나 상태 칸의 ↻ 뒤에 보임</Text>)
      if (orderFacts.fold.length === 0) return foldCard('order', <Text dimColor>SCV 말고 훅을 둔 플러그인이 없음</Text>)
      const { covered, passed, failed } = orderFacts

      return foldCard(
        'order',
        <Box flexDirection="column" gap={0.6}>
          <Box flexDirection="column">{orderFacts.rows.filter(row => row.value.length > 0).map((row, i) => orderRow(`order-at-${i}`, row.label, lineWords(row.value, say)))}</Box>
          {covered ? orderBlock('order-covered', `덮임 ${covered.count} · ${covered.label}`, covered.rows, true) : null}
          {passed ? orderBlock('order-passed', `이어짐 · ${passed.label}`, passed.rows, false) : null}
          {failed ? orderRow('order-failed', failed.who, `${failed.why === 'timeout' ? '시간 넘김' : '실패'} · ${failed.label}`, true) : null}
          {orderFacts.unordered.length > 0 ? <Text dimColor>{`순서를 못 정함: ${orderFacts.unordered.join(', ')}`}</Text> : null}
          {orderFacts.isDue ? <Text dimColor>새 세션이나 상태 칸의 ↻ 뒤부터 이 순서로 돎</Text> : null}
          {hasControls && orderIds.length > 0 ? (
            <Box flexDirection="row" justifyContent="space-between" alignItems="center">
              <Text>돌리는 방법</Text>
              <Box flexDirection="row" gap={1}>
                <Button key="order-together" label="함께" {...(orderFacts.mode === 'line' ? {} : { variant: 'primary' as const })} onPress={() => void pressOrderMode('together').catch(() => undefined)} />
                <Button key="order-line" label="순서대로" {...(orderFacts.mode === 'line' ? { variant: 'primary' as const } : {})} onPress={() => void pressOrderMode('line').catch(() => undefined)} />
              </Box>
            </Box>
          ) : null}
          {hasControls && orderFacts.mode === 'line' ? orderList() : null}
          {sentNote('order')}
        </Box>,
      )
    }

    // One line per gear — what it does, in plain words — and a press opens that gear alone: its name, the values to
    // set, the words a request for it would use. More than five: the lately-used ones first, the rest on a press.
    // A project with no gear and no run that waits has the card as it always was: its count and one line.
    const gearsCard = () =>
      gearView.total === 0 && waitCount === 0
        ? card(
            <Box flexDirection="column">
              <Text bold>{`저장해 둔 일(기어) ${gearView.total}`}</Text>
              <Text dimColor>이 프로젝트에 기어가 없습니다 — 되풀이하는 일을 기어로 만들어 달라고 하면 여기에 보입니다.</Text>
              {paneMessage ? <Text dimColor>{paneMessage}</Text> : null}
              {sentNote('gears')}
            </Box>,
          )
        : gearFold.isFolded
          ? card(
              <Box flexDirection="row" justifyContent="space-between" alignItems="center">
                <Box flexDirection="row" flexShrink={1}>
                  <Button key="gears-toggle" plain onPress={() => void toggleGears()}>
                    {foldLine.title}
                  </Button>
                  {foldLine.waits ? [<Text key="gears-waits" color="#e3b341">{foldLine.waits}</Text>] : []}
                </Box>
                <Button key="gears-fold" label="펼치기" onPress={() => void toggleGears()} />
              </Box>,
            )
          : gearsOpenCard()

    // The one row under an opened gear's title line: the confirmation switch (its words, and its button where this
    // session may press it) on the left, 지우기 on the right. A gear that runs, or has a block open, has no row.
    const gearActionRow = (row: (typeof gearList)[number], isRunning: boolean, isRunningSomewhere: boolean, hasForm: boolean, isAsked: boolean) => {
      const toggle = gearSwitchOf({ isOutward: row.isOutward, isConfirmOff: row.isConfirmOff, hasCommand: canSwitch, isBusy: isRunningSomewhere || hasForm })
      const hasRemove = canRemove && !isRunning && !isRunningSomewhere && !hasForm && !(isAsked && !gearFold.refusal)
      if (toggle.kind === 'none' && !hasRemove) return null

      return (
        <Box key={`gear-actions-${row.name}`} flexDirection="row" justifyContent="space-between" alignItems="center">
          <Box flexDirection="row" flexShrink={1} gap={1}>
            {toggle.kind === 'none' ? [] : [<Text key={`gear-switch-${row.name}`}>{toggle.line}</Text>]}
            {toggle.kind === 'button' ? [<Button key={`gear-switch-btn-${row.name}`} label={toggle.label} onPress={() => void switchConfirmHere(row.name, toggle.to).catch(() => undefined)} />] : []}
          </Box>
          {hasRemove
            ? [
                <Button key={`gear-remove-${row.name}`} onPress={() => void askRemoveGear($, row.name).catch(() => undefined)}>
                  <Text color="#f85149">지우기</Text>
                </Button>,
              ]
            : []}
        </Box>
      )
    }

    // Unfolded: the title line (a press folds the card), the runs that wait for the person — a line each, with
    // 이어가기 · 버리기 — then a line per gear.
    const gearsOpenCard = () =>
      card(
        <Box flexDirection="column">
          <Box flexDirection="row" justifyContent="space-between" alignItems="center">
            <Box flexDirection="row" flexShrink={1}>
              <Button key="gears-toggle" plain onPress={() => void toggleGears()}>
                {foldLine.title}
              </Button>
            </Box>
            <Button key="gears-fold" label="접기" onPress={() => void toggleGears()} />
          </Box>
          {gearView.total === 0 ? (
            <Text dimColor>이 프로젝트에 기어가 없습니다 — 되풀이하는 일을 기어로 만들어 달라고 하면 여기에 보입니다.</Text>
          ) : (
            <Text dimColor>하려는 일을 그냥 말해도 맞는 것을 씁니다</Text>
          )}
          {waitCount > 0 ? (
            <Text color="#e3b341">{shot.gearRunFiles ? `확인 기다림 ${waitCount}` : `확인 기다림 ${waitCount} — 밖으로 나가는 단계 앞에서 멈춘 기어 실행이 있습니다`}</Text>
          ) : null}
          {(shot.gearRunFiles ? waitLines : []).map(line => (
            <Box key={`gear-wait-${line.token}`} flexDirection="row" justifyContent="space-between" alignItems="center" paddingLeft={2}>
              <Box flexDirection="row" flexShrink={1}>
                <Text color="#e3b341">{line.text}</Text>
              </Box>
              <Box flexDirection="row" gap={1}>
                {canActRuns && line.step !== null && listedGears.some(gear => gear.name === line.gear)
                  ? [<Button key={`gear-goon-${line.token}`} label="이어가기" onPress={() => void goOnHere(line.token).catch(() => undefined)} />]
                  : []}
                {canDrop ? [<Button key={`gear-drop-${line.token}`} label="버리기" onPress={() => void dropHere(line.token).catch(() => undefined)} />] : []}
              </Box>
            </Box>
          ))}
          {gearList.map(row => {
            const isOpen = openGear === row.name
            const run = gearRan[row.name]
            const form = gearBlocks[row.name]
            const isRunning = isLiveRun(row.name, run, isHeld(row.name))
            const canRun = row.direct === 'run' && !isUnread(row.name)
            // a run started in the conversation shows on the gear's line too
            const isRunningSomewhere = isRunning || gearRunOf(runRows, row.name)?.kind === 'run'
            const view = isOpen ? flowOf(row.name, run, isHeld(row.name)) : null
            const said = run ? runLines(row.name, run, at, isHeld(row.name)) : []
            // with the line under the row saying how the run stands, the output lines follow it without their own
            // head line: what the run gave back — or, failed, the last five lines of its errors. A result kept
            // from an earlier run is not shown under another run's row.
            // (SCV's own line that names the failed step is left out: the line under the row says it.)
            const outLines = gearOutLines(said, { hasNow: Boolean(view?.now), isEndedWithRow: Boolean(view?.runRow && run && run.endedAt !== null), isFailed: view?.now?.kind === 'failed' })
            const isAsked = gearFold.asking === row.name
            // under the row's own line when there is one (what the run gave back belongs to it), else where they were
            const outBlock = [
              ...(view?.now?.kind === 'done' ? [<Text key="gear-gave" dimColor>{outLines.length > 0 ? '돌려준 값:' : '돌려준 값 없음'}</Text>] : []),
              ...outLines.map((line, i) => (
                <Text key={`gear-out-${row.name}-${i}`} dimColor>{`│ ${line}`}</Text>
              )),
            ]

            return (
              <Box key={`gear-${row.name}`} flexDirection="column">
                <Box flexDirection="row" justifyContent="space-between" alignItems="center">
                  <Box flexDirection="row" flexShrink={1}>
                    <Button key={`gear-open-${row.name}`} plain onPress={() => void openGearLine(row.name).catch(() => undefined)}>
                      {`${isOpen ? '▾' : '▸'} ${row.title}${isRunningSomewhere ? ' · 돌리는 중' : ''}`}
                    </Button>
                    {row.tag ? [<Text key={`gear-tag-${row.name}`} color="#d29922">{` · ${row.tag}`}</Text>] : []}
                  </Box>
                  <Box flexDirection="row">
                    {!hasControls
                      ? []
                      : !canRun
                        ? // a gear that goes to the conversation: that is the working session's own to start
                          mirrored
                          ? []
                          : [<Button key={`gear-use-${row.name}`} label="대화로" onPress={() => void useGear(row.name).catch(() => undefined)} />]
                        : isRunning || (form && isOpen)
                          ? // running: 멈춤 is under the line; a block open under the line has its own buttons
                            []
                          : [<Button key={`gear-run-${row.name}`} label="실행" onPress={() => void pressRunHere(row.name).catch(() => undefined)} />]}
                  </Box>
                </Box>
                {isOpen ? (
                  <Box flexDirection="column" paddingLeft={2} marginBottom={1}>
                    {gearActionRow(row, isRunning, isRunningSomewhere, Boolean(form), isAsked)}
                    {isAsked && canRemove ? removeBlock(row.name) : null}
                    {row.does && row.does !== row.title ? [<Text key="does">{row.does}</Text>] : []}
                    {view ? flowRow(row.name, view.scene) : null}
                    {view ? nowRow(row.name, view, form) : null}
                    {view?.now ? outBlock : []}
                    {canRun && !mirrored && !isRunning && !form
                      ? [<Button key={`gear-use-${row.name}`} label="Claude 에게 시키기" dimColor onPress={() => void useGear(row.name).catch(() => undefined)} />]
                      : []}
                    {form?.kind === 'values' ? valuesBlock(row.name, form) : null}
                    {form?.kind === 'confirm' ? confirmBlock(row.name, form) : null}
                    {view?.now ? [] : outBlock}
                    {isRunning && hasControls ? [<Button key={`gear-stop-${row.name}`} label="멈춤" onPress={() => void stopHere(row.name).catch(() => undefined)} />] : []}
                    {run && !isRunning && run.exitCode !== 11 && !mirrored
                      ? [<Button key={`gear-paste-${row.name}`} label="결과를 대화에 붙이기" onPress={() => void pasteResult($, row.name).catch(() => undefined)} />]
                      : []}
                  </Box>
                ) : null}
              </Box>
            )
          })}
          {gearView.hidden > 0 ? [<Button key="gears-all" label={`${gearView.total}개 모두 보기`} onPress={() => void update($, gearsAll, () => true)} />] : []}
          {paneMessage ? <Text dimColor>{paneMessage}</Text> : null}
          {sentNote('gears')}
        </Box>,
      )

    // The word dictionary: folded to one line until it is pressed (each session folds its own — a mirror sends
    // nothing for it). Unfolded: an entry a line — the word to avoid, the word to use, its forms dim under them —
    // then the form that adds one. Shown where the project is read, also when the dictionary is empty.
    const wordsOpen = await read($, wordsView)
    const wordsLine = await read($, wordsNote)
    const wordList = parseWords(shot.wordsText)
    const wordFold = wordsFold(wordList, wordsOpen.isAll)
    const editing = wordsOpen.edit ? wordList.find(one => one.avoid === wordsOpen.edit) : undefined
    // an emptied form: nothing typed is kept, and its fields are drawn anew
    const resetForm = () => {
      clearWordsTyped()

      return update($, wordsView, one => ({ ...one, edit: null, gen: one.gen + 1 }))
    }
    const editWord = (avoid: string) => {
      clearWordsTyped()

      return update($, wordsView, one => ({ ...one, edit: avoid, asking: null, gen: one.gen + 1 }))
    }
    // 저장: what the fields hold (for an entry being edited, its own words where nothing was typed). An edit that
    // changes nothing runs and sends nothing. Mirroring, the typed words travel with this one press.
    const saveHere = async () => {
      const draft = { avoid: wordsTyped.avoid ?? editing?.avoid ?? '', use: wordsTyped.use ?? editing?.use ?? '', forms: wordsTyped.forms ?? editing?.forms.join(', ') ?? '' }
      const was = editing?.avoid ?? null
      const checked = checkWord(draft)
      if (checked.isOk && editing && checked.word.avoid === editing.avoid && checked.word.use === editing.use && checked.word.forms === editing.forms.join(', ')) {
        if (mirrored) await update($, actNote, () => ({ where: 'words' as const, text: '바뀐 것이 없어 보내지 않음' }))
        else await update($, wordsNote, () => '바뀐 것이 없어 그대로 둠')

        return void (await resetForm())
      }
      if (!mirrored) return void ((await saveWord($, draft, was)) && (await resetForm()))
      if (!checked.isOk) return void (await update($, actNote, () => ({ where: 'words' as const, text: checked.reason })))
      if (await pressAct('words', { do: 'wordsSave', ...checked.word, was })) await resetForm()
    }
    const askRemove = (avoid: string | null) => update($, wordsView, one => ({ ...one, asking: avoid }))
    const removeHere = async (avoid: string) => {
      await askRemove(null)
      if (mirrored) return void (await pressAct('words', { do: 'wordsRemove', avoid }))
      await removeWord($, avoid)
    }
    // A command of the dictionary into this session's prompt box, unsent; the card says what sending it does.
    const fillWords = async (command: string, then: string) => {
      const filled = await fillPrompt($, command)
      await update($, wordsNote, () => (filled ? `입력창에 넣음: ${command.trim()} — ${then}` : `입력창에 못 넣음 — ${command.trim()}`))
    }
    const formKind = wordsFormKind({ controls: hasControls, input: Boolean(Input), isMirror: Boolean(mirrored) })
    const wordsForm = () =>
      formKind === 'hidden' ? null : formKind === 'form' && Input ? (
        <Box flexDirection="column" marginTop={1}>
          <Text bold>{editing ? `고치기 — ${wordLine(editing)}` : '낱말 추가'}</Text>
          <Input
            key={`words-avoid-${wordsOpen.gen}`}
            label="피할 말"
            placeholder="예: 재다"
            value={editing?.avoid ?? ''}
            submitLabel="값 넣기"
            onInput={(value: string) => void (wordsTyped.avoid = value)}
            onSubmit={(value: string) => void (wordsTyped.avoid = value)}
          />
          <Input
            key={`words-use-${wordsOpen.gen}`}
            label="바꿀 말"
            placeholder="예: 측정하다"
            value={editing?.use ?? ''}
            submitLabel="값 넣기"
            onInput={(value: string) => void (wordsTyped.use = value)}
            onSubmit={(value: string) => void (wordsTyped.use = value)}
          />
          <Input
            key={`words-forms-${wordsOpen.gen}`}
            label="변형(쉼표로)"
            placeholder="비워 두면 Claude 가 채움 — 예: 잰, 재서, 재 본"
            value={editing ? editing.forms.join(', ') : ''}
            submitLabel="저장"
            onInput={(value: string) => void (wordsTyped.forms = value)}
            onSubmit={(value: string) => {
              wordsTyped.forms = value
              void saveHere().catch(() => undefined)
            }}
          />
          <Box flexDirection="row" gap={1}>
            <Button key="words-save" label="저장" variant="primary" onPress={() => void saveHere().catch(() => undefined)} />
            {editing ? [<Button key="words-edit-cancel" label="취소" onPress={() => void resetForm()} />] : []}
          </Box>
        </Box>
      ) : formKind === 'none' ? (
        <Text dimColor>이 화면에는 입력 칸이 없어 낱말을 추가할 수 없습니다 — 지우기는 됩니다.</Text>
      ) : (
        <Box flexDirection="row">
          <Button key="words-add" label="낱말 추가 — 입력창에 /scv:words add" onPress={() => void fillWords('/scv:words add ', "뒤에 '피할 말 → 바꿀 말' 을 적어 보내 주세요").catch(() => undefined)} />
        </Box>
      )
    // What the folded title lines say of the cards above (the plan's, where one is on screen, is set further down).
    const versNow = mirrored ? (hostVer?.versions ?? null) : await read($, versions)
    foldFacts.version = versNow?.panel.now ?? null
    foldFacts.contextPercent = fillNow
    foldFacts.limits = windowsNow
    foldFacts.limitsAge = windowsAge
    foldFacts.fits = line => foldFits(`▸ ${say(FOLD_TITLE.limits)} ${say(line)}`, paneColumns)
    foldFacts.isAskAll = typeof shot.settingsText === 'string' ? parseAskMode(shot.settingsText) === 'all' : null
    foldFacts.review = shot.hasReview ? REVIEW_SHORT[reviewModeOf(shot.settingsText)] : null
    foldFacts.gears = gearView.total
    foldFacts.gallery = galleryCount
    foldFacts.words = wordList.length
    foldFacts.isScvOff = !isOnHere

    // SCV is off in this project: nothing is written any more, so what the plan, the lead session, the gears and the
    // others would show is an old picture. What stays is the state, the switch that turns it on, and the order of
    // the other plugins, which run on — and the gears while one the person started here still runs, to stop it.
    if (!isOnHere) {
      return (
        <Box flexDirection="column">
          {mirrorLine}
          {!mirrored && cameFrom ? <Text dimColor>{cameFrom}</Text> : null}
          {limitsCard()}
          {switchCard()}
          {orderCard()}
          {(mirrored ? liveThere.length : liveRuns.size) > 0 ? gearsCard() : null}
        </Box>
      )
    }

    // The review card, right over the plan: the plan's flow picture — the core's own svg, with only the colours of
    // the step in view put in — and, once something was run, the real log replayed on it a step at a time. From this
    // session's own files; or (a viewer) from what the working session sent, for the plan in view there. The step in
    // view and the replay are this session's own. No card: no plan on screen, review material switched off, or a
    // plan without the files.
    const reviewKept = mirrored ? ((await read($, hostInView)) === plan?.slug ? await read($, hostReview) : null) : await read($, flowReview).then(one => (one && one.plan === plan?.slug ? one : null))
    const reviewData: ReviewData | null = plan && reviewModeOf(shot.settingsText) !== 'off' ? reviewKept : null
    // No picture for the plan in view: one line where the card would be. Here: the plan this session read and found
    // without one; a viewer: the plan the working session said it about, while both look at the same plan.
    const reviewNoneSlug = mirrored
      ? (await read($, hostInView)) === plan?.slug
        ? await read($, hostReviewNone)
        : null
      : reviewNoneOf(reviewModeOf(shot.settingsText), shot.hasReview === true, await read($, reviewNone))
    const reviewNoneLine = reviewMissingLine(reviewNoneSlug, plan?.slug ?? null, reviewData !== null)
    const reviewIds = reviewData ? reviewIdsOf(reviewData.svg) : { nodes: [], edges: [] }
    const reviewNow = reviewData && plan ? reviewView(reviewData.steps, (await read($, reviewAt))[plan.slug] ?? 0, reviewIds) : null
    // read every time (not behind the other checks): the pane draws again when a value it read changes
    const isReplayOn = await read($, reviewPlaying)
    const isReviewPlaying = isReplayOn && reviewNow !== null && reviewNow.count > 1 && reviewTimer.plan === plan?.slug
    if (reviewNow) foldFacts.reviewLine = reviewSummary(reviewNow)
    const moveReview = async (how: 'prev' | 'next') => {
      if (!plan || !reviewNow) return
      await stopReview($)
      await update($, reviewAt, all => ({ ...all, [plan.slug]: reviewMove(reviewNow.at, how, reviewNow.count) }))
    }
    const pressReviewPlay = async () => {
      if (!plan || !reviewNow) return
      await (isReviewPlaying ? stopReview($) : playReview($, plan.slug, reviewNow.count))
    }
    // The large screen: the gallery's page (the replay screen's page is gathered there), opened the way the gallery
    // card opens it. No page up: no button.
    const reviewBig = (label: string) =>
      shelfControl.kind === 'open'
        ? [<Button key="review-big" label={label} onPress={() => void (mirrored ? openGalleryInApp($, shelfControl.url) : pressGallery($, e.surface)).catch(() => undefined)} />]
        : shelfControl.kind === 'link' && Link
          ? [<Link key="review-big" href={shelfControl.href} label={label} />]
          : []
    const reviewCard = () => {
      if (!reviewData || !reviewNow) return null
      const isBefore = reviewNow.count === 0
      const step = reviewData.steps[reviewNow.at]
      const log = step ? reviewLogCard(step, reviewNow.at, reviewData.labels) : null
      const painted = reviewPaint(reviewData.svg, reviewNow.now, reviewNow.seen, 'auto', !isBefore)
      // A picture taller than half the pane is a wheel box: it scrolls inside itself, is drawn as wide as the pane
      // lets it, and starts where the box of the step in view stands.
      const room = paneRows > 0 ? wheelRoomOf(paneRows) : null
      const tall = room === null ? null : reviewBoxSource(painted, { top: reviewNodeTop(reviewData.svg, reviewNow.now), width: pxOfCells(flowRoom), room })
      const boxed = tall && wheelBoxFit({ surface: e.surface, hasSvg: Boolean(Svg), contentPx: reviewHeightOf(painted) ?? 0, roomPx: room ?? 0, sourceLength: tall.source.length }) ? tall : null
      const pictureAlt = isBefore ? '흐름 그림' : `흐름 그림 ${reviewNow.at + 1} / ${reviewNow.count}`

      return foldCard(
        'review',
        <Box key="review-card" flexDirection="column">
          <Box key="review-buttons" flexDirection="row" justifyContent="space-between" alignItems="center">
            <Box flexDirection="row" gap={1}>
              {isBefore
                ? []
                : [
                    <Button key="review-prev" label="이전" onPress={() => void moveReview('prev').catch(() => undefined)} />,
                    <Button key="review-next" label="다음" onPress={() => void moveReview('next').catch(() => undefined)} />,
                    <Button key="review-play" label={isReviewPlaying ? '멈춤' : '재생'} variant="primary" onPress={() => void pressReviewPlay().catch(() => undefined)} />,
                  ]}
              {reviewBig(isBefore ? '큰 화면으로 보기' : '큰 화면')}
            </Box>
            <Text key="review-count" dimColor>{isBefore ? `칸 ${reviewIds.nodes.length} · 화살표 ${reviewIds.edges.length}` : `${reviewNow.at + 1} / ${reviewNow.count}`}</Text>
          </Box>
          {!Svg ? (
            <Text key="review-no-picture" dimColor>이 화면은 그림을 그리지 못합니다.</Text>
          ) : painted.length > REVIEW_SVG_LIMIT ? (
            <Text key="review-too-big" dimColor>그림이 너무 커서 창에 싣지 못합니다 — 큰 화면에서 보세요.</Text>
          ) : boxed ? (
            <Svg key="review-figure" source={boxed.source} alt={pictureAlt} isInteractive width={4096} height={boxed.height} />
          ) : (
            <Box key="review-figure" flexDirection="row" justifyContent="center">
              <Svg source={painted} alt={pictureAlt} />
            </Box>
          )}
          {isBefore
            ? []
            : [
                <Box key="review-legend" flexDirection="row" gap={1}>
                  <Text color="#4f8cff">■</Text>
                  <Text dimColor>지금 단계</Text>
                  <Text color="#3fb950">■</Text>
                  <Text dimColor>앞에서 지난 칸</Text>
                  <Text color="#6e7681">□</Text>
                  <Text dimColor>아직 안 지난 칸</Text>
                </Box>,
                <Text key="review-visited">{reviewCountLine(reviewNow)}</Text>,
              ]}
          {log
            ? [
                <Box key="review-log" flexDirection="column" borderStyle="round" borderColor="#4f8cff" paddingX={1}>
                  <Box flexDirection="row" gap={1}>
                    <Text bold>{log.title}</Text>
                    <Text color={log.isOk ? '#3fb950' : '#f85149'}>{log.result}</Text>
                  </Box>
                  {log.last ? <Text dimColor>{log.last}</Text> : null}
                  {log.cmd ? <Text>{log.cmd}</Text> : null}
                  {log.out ? <Text dimColor>{log.out}</Text> : null}
                </Box>,
              ]
            : []}
          <Text key="review-hint" dimColor>{isBefore ? '아직 돌린 기록이 없습니다. 만든 뒤에는 이 그림 위에서 실제 로그가 재생됩니다.' : '끝까지 넘겨도 색이 없는 칸 = 돌려 보지 않은 갈래'}</Text>
        </Box>,
        undefined,
        isBefore ? '만들기 전 — 흐름 그림' : '실제 로그 재생',
      )
    }

    const wordsCard = () =>
      card(
        <Box flexDirection="column">
          <Box flexDirection="row">
            <Button key="words-toggle" plain onPress={() => void toggleWords().catch(() => undefined)}>
              {`${wordsOpen.isOpen ? '▾' : '▸'} 낱말 사전 ${wordList.length}`}
            </Button>
          </Box>
          {wordsOpen.isOpen ? (
            <Box flexDirection="column">
              {wordList.length === 0 ? (
                <Text dimColor>피할 말과 바꿀 말을 적어 두면, Claude 가 그 말이나 그 변형을 쓰려 할 때 바꿀 말로 씁니다 — 예: 재다 → 측정하다 (잰 · 재 봤을 때 → 측정)</Text>
              ) : (
                <Text dimColor>Claude 가 왼쪽 말이나 그 변형을 쓰려 할 때 오른쪽 말로 바꿔 씁니다</Text>
              )}
              {wordFold.shown.map((entry, i) => {
                const forms = formsLine(entry)
                const isAsked = wordsOpen.asking === entry.avoid

                return (
                  <Box key={`word-${i}`} flexDirection="column">
                    <Box flexDirection="row" justifyContent="space-between" alignItems="center">
                      <Box flexDirection="row" flexShrink={1}>
                        <Text>{wordLine(entry)}</Text>
                      </Box>
                      <Box flexDirection="row" gap={1}>
                        {hasControls && !isAsked
                          ? [
                              ...(Input ? [<Button key={`words-edit-${i}`} label="고치기" onPress={() => void editWord(entry.avoid)} />] : []),
                              <Button key={`words-remove-${i}`} label="지우기" onPress={() => void askRemove(entry.avoid)} />,
                            ]
                          : []}
                      </Box>
                    </Box>
                    {forms ? (
                      <Box paddingLeft={2}>
                        <Text dimColor>{forms}</Text>
                      </Box>
                    ) : (
                      <Box flexDirection="row" paddingLeft={2} gap={1} alignItems="center">
                        <Text dimColor>변형 없음 — Claude 가 채움</Text>
                        {mirrored ? [] : [<Button key={`words-fill-${i}`} label="채우기" onPress={() => void fillWords('/scv:words fill', '보내면 Claude 가 빈 변형을 채웁니다').catch(() => undefined)} />]}
                      </Box>
                    )}
                    {isAsked && hasControls ? (
                      <Box flexDirection="row" paddingLeft={2} gap={1} alignItems="center">
                        <Text color="#e3b341">지울까요?</Text>
                        <Button key="words-remove-yes" label="지우기" onPress={() => void removeHere(entry.avoid).catch(() => undefined)} />
                        <Button key="words-remove-no" label="취소" onPress={() => void askRemove(null)} />
                      </Box>
                    ) : null}
                  </Box>
                )
              })}
              {wordFold.hidden > 0 ? [<Button key="words-all" label={`${wordFold.hidden}개 더 보기`} onPress={() => void update($, wordsView, one => ({ ...one, isAll: true }))} />] : []}
              {wordsForm()}
            </Box>
          ) : null}
          {wordsLine ? <Text dimColor>{wordsLine}</Text> : null}
          {sentNote('words')}
        </Box>,
      )

    // The small pictures of the card and of the two-jobs view: a tag, a sign, a dot. A surface that draws no
    // pictures writes the tag's label and the dot's mark.
    // The space over a state dot (8 px) that puts it in the middle of a text line (20 px), in a Box's vertical units.
    // The dot's own Box names its alignment: the desktop app centres a picture that sits straight in a row Box with
    // no alignItems, which put the dot between the lines of a name that wraps (seen in the real pane, 2026-11-28).
    const DOT_PAD = 0.6
    const tagEl = (label: string, tone: TagTone) => {
      const picture = tagSvg(say(label), tone)

      return Svg ? <Svg source={picture.source} alt={label} width={svgPx(picture.width)} height={picture.height} /> : <Text color={tone === 'away' ? STATE_COLOR.yourTurn : tone === 'idle' ? NOTE_COLOR : ACCENT}>{`[${label}]`}</Text>
    }
    const iconEl = (name: IconName, color: string, alt: string) => (Svg ? <Svg source={iconSvg(name, color)} alt={alt} width={16} height={16} /> : null)
    const dotEl = (state: StageState) => (Svg ? <Svg source={dotSvg(state)} alt={STATE_LABEL[state]} width={8} height={8} /> : <Text color={STATE_COLOR[state]}>{STATE_MARK[state]}</Text>)

    // The person's turn as a card: the question open now, with what Claude sent for it. A press or a typed text of
    // this pane answers the question; a pane that mirrors another session's only shows it.
    const turnCard = cardOf(await read($, openQuestion), await read($, cardExtra), { hasInput: Boolean(Input), isMirror: Boolean(mirrored) })
    const cardFull = (path: string) => (path.startsWith('/') ? path : `${shot.cwd}/${path}`)
    const cardPictures =
      turnCard && Svg && !mirrored ? await Promise.all(turnCard.files.map(file => (isDrawable(file) ? evidencePicture($, cardFull(file.path), file.size) : Promise.resolve(null)))) : []
    const cardSaid = await read($, cardNote)
    const answerCard = (pressed: number | null, typed: string | null) => {
      const answer = answerOf(turnCard, pressed, typed)
      if (answer === null) return void update($, cardNote, () => (typed !== null ? '빈 글은 보내지 않습니다 — 답을 적어 주세요' : null))
      cardGate.resolve?.(answer)
    }
    const turnCardEl = turnCard ? (
      <Box key="turn-card" flexDirection="column" borderStyle="round" borderColor={STATE_COLOR.yourTurn} paddingX={1} marginBottom={1}>
        <Box flexDirection="row" gap={1} alignItems="center">
          {tagEl('내 차례', 'away')}
          <Text bold>{cardTitle(turnCard)}</Text>
        </Box>
        {turnCard.lines.map(line => (
          <Box flexDirection="row" gap={1}>
            <Box width={10} flexShrink={0}>
              <Text dimColor>{line.label}</Text>
            </Box>
            <Text>{line.text}</Text>
          </Box>
        ))}
        {turnCard.questions.map(question => (
          <Text>{question}</Text>
        ))}
        {turnCard.files.map((file, i) => (
          <Box flexDirection="column">
            <Text dimColor>{`증거: ${file.path}`}</Text>
            {Svg && cardPictures[i] ? <Svg source={cardPictures[i] as string} alt={`증거 그림 ${file.path}`} width={320} height={200} /> : null}
            {mirrored ? null : Svg && cardPictures[i] ? (
              <Button key={`card-big-${i}`} label="⤢ 크게 보기" onPress={() => void update($, cardBig, () => i)} />
            ) : (
              <Button key={`card-open-${i}`} plain onPress={() => void openThing($, cardFull(file.path))}>
                {`▸ ${file.path} 열기`}
              </Button>
            )}
          </Box>
        ))}
        {turnCard.canPress ? (
          <Box flexDirection="row" gap={1}>
            {turnCard.options.map((label, i) => (
              <Button key={`card-answer-${i}`} label={label} onPress={() => answerCard(i, null)} />
            ))}
          </Box>
        ) : (
          <Text dimColor>{mirrored ? '작업 세션의 대화창에서 답합니다' : '대화창에서 답하세요'}</Text>
        )}
        {turnCard.canType && Input ? (
          <Input key="card-text" label="직접 쓰기" placeholder="보기에 없는 답" value="" submitLabel="보내기" onSubmit={(value: string) => answerCard(null, value)} />
        ) : null}
        {cardSaid ? <Text color="#f85149">{cardSaid}</Text> : null}
      </Box>
    ) : null
    // A picture of the card a person pressed to see large, drawn in place of the whole pane until they close it.
    const bigCardAt = turnCard && !mirrored ? await read($, cardBig) : null
    const bigCardFile = bigCardAt !== null ? turnCard?.files[bigCardAt] : undefined
    const bigCardPicture = Svg && bigCardFile && isDrawable(bigCardFile) ? await evidencePicture($, cardFull(bigCardFile.path), bigCardFile.size, BIG_WIDTH, BIG_HEIGHT) : null
    if (Svg && bigCardFile && bigCardPicture) {
      const closeBigCard = () => void update($, cardBig, () => null)

      return (
        <Box flexDirection="column">
          <Box flexDirection="row" justifyContent="space-between">
            <Text bold>{`증거 크게 보기 — ${bigCardFile.path}`}</Text>
            <Button key="card-big-close" label="✕ 닫기" onPress={closeBigCard} />
          </Box>
          <Svg source={bigCardPicture} alt={`증거 그림 크게 ${bigCardFile.path}`} />
          <Box flexDirection="row" gap={1}>
            <Button key="card-big-open" label="새 창으로 열기" onPress={() => void openThing($, cardFull(bigCardFile.path))} />
            <Button key="card-big-back" label="돌아가기" onPress={closeBigCard} />
          </Box>
        </Box>
      )
    }

    // Always on top: context · usage, then ask mode and gears where this session's project is read. The gallery and
    // the word dictionary are not among them: they sit right under the plan (under the two lines that say there is
    // none), the gallery first.
    const hasProject = shot.settingsText !== undefined
    const sectionsOf = (hasPlan: boolean, hasBlocks: boolean) => paneSections({ plan: hasPlan, blocks: hasBlocks, project: hasProject, words: shot.wordsText !== undefined })
    const topCards = (sections: readonly PaneSection[]) => (
      <Box flexDirection="column">
        {!mirrored && cameFrom ? <Text dimColor>{cameFrom}</Text> : null}
        {sections.includes('limits') ? limitsCard() : null}
        {sections.includes('askMode') ? switchCard() : null}
        {sections.includes('askMode') ? orderCard() : null}
        {sections.includes('gears') ? gearsCard() : null}
      </Box>
    )

    // Until the host's first state comes, what this session holds is its own folder or an older state: not shown.
    if (mirrored && !mirrored.at) {
      return (
        <Box flexDirection="column">
          {mirrorLine}
          <Text bold>SCV 대시보드</Text>
          <Text dimColor>작업 세션의 상태가 오면 여기에 그립니다.</Text>
        </Box>
      )
    }

    if (!plan) {
      const sections = sectionsOf(false, false)

      return (
        <Box flexDirection="column">
          {mirrorLine}
          {turnCardEl}
          <Text bold>SCV 대시보드</Text>
          {topCards(sections)}
          {leadCardEl}
          {leadCardEl ? null : agentCardEl}
          <Text dimColor>이 폴더에 진행 중인 SCV 계획이 없습니다. /scv:promote 로 계획을 만들면 여기에 보입니다.</Text>
          <Text dimColor>{`확인한 곳: ${shot.cwd || '(작업 폴더 모름)'}/scv/promote`}</Text>
          {galleryCard()}
          {sections.includes('words') ? wordsCard() : null}
          {nowCard(null)}
        </Box>
      )
    }

    // The steps running behind the conversation: such a step stays in progress when the turn ends, and says so.
    // A step that said so counts as running there only while work that is its own still runs.
    // Each job still running is given to one such step, of whichever plan: the others do not run there.
    const atWork = agentsAtWork(team).length
    const owners = ownersOf(reported, board, atWork, state.background === true)
    const behind = liveBehind(owners, plan.slug)
    // The steps to confirm: reported as started or blocked, then quiet while a later step moved on.
    const zone = offsetAt(at)
    const notes = progressNotes(shot.plans.find(file => file.slug === plan.slug)?.planText ?? '')
    const staleNow = staleStepsOf({ plan, signals: reported, notes, now: at, offsetMinutes: zone, behind })
    const derived = deriveStages(plan, staleNow.map(one => one.step))
    const isEstimated = derived.isEstimated
    const run = runFor(plan, allRuns)
    const rows = mergeTests(plan, run)
    const blocks = findBlocks(derived.stages, run, asked, asking, halted)
    const turn = turnStateOf({ isWorking: state.isWorking, hasEnded: state.hasEnded === true, blocks, agents: atWork, background: state.background === true, jobs: board.jobs.length + board.extra })
    const stages = applyTurn(applyBlocks(derived.stages, blocks), turn, behind)
    const wordOf = (state: StageState, i: number) => (state === 'doing' ? doingWord(behind.includes(i + 1)) : STATE_LABEL[state])
    // Under a step in progress: when its last signal came and what it said. Under a step to confirm: since when.
    const nowLineOf = (state: StageState, i: number) => {
      const said = reported.find(one => one.plan === plan.slug && one.step === i + 1 && one.state !== 'done')
      const line = notes.get(i + 1)

      return stepNowLine({ word: wordOf(state, i), state, note: said?.note || (said ? '' : (line?.note ?? '')), at: said ? said.at : null, day: said ? '' : (line?.day ?? ''), now: at, offsetMinutes: zone, stale: staleNow.find(one => one.step === i + 1) })
    }
    // The plan being worked on now (the newest step signal's), its band at the top, and — in a plan that grew —
    // where the plan as written ends and the steps added after it begin.
    // This session's plan: its own signals choose it; what the project's other sessions work on goes under the band.
    // A temp plan whose agents are at work is the one going on when it is newer than the newest signal.
    const barNow = nowBarOf(currentNow, plan.slug, at, zone, leadTempNow(leadState))
    const othersNow = otherRows(othersAtWork(plans, reported, seenNow.own, seenNow.known, at), at, zone)
    // The plan on screen with the plans it came out of and the plans that came out of it, oldest first.
    const lineageNow = planLineage(plans, plan.slug)
    // What a person has not looked at yet, of every finished plan, in one list.
    const lookNow = lookRows(plans)
    const splitNow = addedSplitOf(shot.plans.find(file => file.slug === plan.slug)?.planText ?? '', stages.length)
    // What the blocked-work card lists: the question shown as the card of the person's turn is not repeated there.
    const shownBlocks = withoutAsked(blocks, turnCard !== null)
    // The moving flow: whether the step pictures move now, and the step that has just finished (its light runs
    // once). The pane's clock is a few seconds behind a signal that has just come, so the newest signal's own
    // time counts as now too: the light starts the moment the step ends.
    const isMotionOn = await read($, motion)
    const isMoving = motionOf(isMotionOn, turn)
    const flowAt = reported.reduce((latest, one) => (one.plan === plan.slug && one.at > latest ? one.at : latest), at)
    const justDone = isMoving ? justDoneOf(reported, plan.slug, flowAt) : null
    // Two jobs at once: the two columns under the step the plan was split at, and after the join its record.
    const lanesNow = lanesOf(plans, plan.slug, one => (one.slug === plan.slug ? stages : deriveStages(mergeMarks(one, reported)).stages))
    // When the job done alongside ended: the last step of it this session heard was done ('' when it heard none).
    const partnerDoneAt = reported.reduce((latest, one) => (one.plan === plan.joinedWith && one.state === 'done' && one.at > latest ? one.at : latest), 0)
    const joinNow = joinViewOf(plan, plans, stages, partnerDoneAt > 0 ? formatReset(new Date(partnerDoneAt).toISOString(), offsetAt(partnerDoneAt), false) : '')
    // One plan first (a pause): the plan in view waits for another, or was made to be done before another. Two
    // jobs at once come first — a split plan draws its two columns, never this.
    const stagesFor = (one: Plan) => (one.slug === plan.slug ? stages : deriveStages(mergeMarks(one, reported)).stages)
    const detourNow = lanesNow ? null : detourOf(plans, plan.slug, stagesFor)
    const originNow = lanesNow ? null : originOf(plans, plan.slug, stagesFor)
    const waitNow = detourNow && detourNow.side === 'paused' ? detourNow : null
    // The step the box of the plan done first hangs under: the step the waiting plan resumes from.
    const waitUnder = waitNow ? Math.min(waitNow.at, stages.length) : 0
    // The steps of a plan that waits for another which stand still: the step it resumes from, and every step
    // marked as in progress for which no work runs behind the conversation.
    const heldAt = stages.map((stage, i) => isHeldStep({ isWaiting: waitNow !== null, state: stage.state, isResume: waitUnder === i + 1, isBehind: behind.includes(i + 1) }))
    const nowTop = nowCardOf(plan, plans, lanesNow, joinNow, detourNow)
    // Steps worked on at the same time are all 'here'; the one opened by default is the step this session's work
    // goes to (the last it said it started), else the first of them.
    const isHere = (state: StageState | undefined) => state === 'doing' || state === 'blocked' || state === 'yourTurn'
    const lastStarted = [...(await read($, startedSteps))].reverse().find(one => one.plan === plan.slug && isHere(stages[one.step - 1]?.state))
    const here = lastStarted ? lastStarted.step - 1 : stages.findIndex(stage => isHere(stage.state))
    // The step in focus, whose detail is drawn under the flow: a step of the plan in view, or — while two jobs
    // run — a step of the other job pressed in its column (subjectPlan: the plan that step belongs to).
    const ownFocus = await read($, focusStep)
    const otherFocus = await read($, focusLane)
    const partnerPlan = lanesNow ? plans.find(one => one.slug !== plan.slug && lanesNow.lanes.some(lane => lane.slug === one.slug)) : undefined
    const subject = focusSubject(ownFocus, otherFocus, plan.slug, here >= 0 ? here : null, partnerPlan?.slug ?? null)
    const isOther = subject !== null && partnerPlan !== undefined && subject.plan === partnerPlan.slug
    const subjectPlan = isOther && partnerPlan ? partnerPlan : plan
    const subjectStages = isOther && partnerPlan ? deriveStages(mergeMarks(partnerPlan, reported)).stages : stages
    const subjectLane = isOther ? lanesNow?.lanes.find(lane => lane.slug === subjectPlan.slug) : undefined
    const focused = subject ? subject.step : null
    const focusedStage = focused === null ? undefined : subjectStages[focused]
    // The open step stands still with its plan: its card says so, in the colour its node has.
    const isFocusHeld = !isOther && focused !== null && heldAt[focused] === true
    // The word for a step in progress follows the plan the step belongs to (its own background steps).
    const subjectBehind = isOther ? liveBehind(owners, subjectPlan.slug) : behind
    const subjectWord = (state: StageState, i: number) => (state === 'doing' ? doingWord(subjectBehind.includes(i + 1)) : STATE_LABEL[state])
    const pressStep = (pressed: LaneFocus) => () => {
      const next = pressFocus(ownFocus, otherFocus, plan.slug, pressed)
      void update($, focusLane, () => next.other)
      void update($, focusStep, () => next.own)
    }
    // A press on a plan's name or on a line that points at a step of it: the pane shows that plan, with that step open.
    const goPlan = (target: JumpTarget) => () => {
      const next = planJump(target)
      void update($, focusLane, () => next.other)
      void update($, focusStep, () => next.own)
      void update($, chosen, () => next.chosen)
    }
    // Where the flow draws its line as pictures, what hangs under a step stands beside that line (blockRow), so it
    // needs no indent of its own.
    const hangPad = Svg ? 0 : 4
    const lanesEl = lanesNow ? (
      <Box key="lanes" flexDirection="column" paddingLeft={hangPad} gap="xs" {...(Svg ? { flexGrow: 1, flexShrink: 1, minWidth: 0 } : {})}>
        <Box flexDirection="row" gap={1} alignItems="center">
          {iconEl('branch', NOTE_COLOR, '갈라짐')}
          <Text dimColor>{`갈라짐 ${lanesNow.when} · 확인 결과 저장함`}</Text>
        </Box>
        <Box key="lanes-row" flexDirection="row" gap={1}>
          {lanesNow.lanes.map(lane => (
            <Box key={`lane-${lane.slug}`} flexDirection="column" borderStyle="round" borderColor="#30363d" paddingX={1} width="50%" flexShrink={1} minWidth={0}>
              {tagEl(lane.label, lane.tone)}
              <Text bold>{lane.title}</Text>
              {lane.stages.map((stage, k) => {
                // A step of a column is pressed as a step of the flow is: its detail opens under the flow.
                const at = lane.from - 1 + k
                const isPicked = subject !== null && subject.plan === lane.slug && subject.step === at

                // The dot stays on the name's line; a name too long for the column is cut short (its detail shows
                // it whole), and a state that does not fit beside the name goes under it.
                return (
                  <Box flexDirection="row" backgroundColor={isPicked ? '#1f242c' : undefined}>
                    <Box flexShrink={0} alignItems="flex-start" {...(Svg ? { paddingTop: DOT_PAD } : {})}>
                      {dotEl(stage.state)}
                    </Box>
                    <Box flexDirection="row" flexWrap="wrap" flexShrink={1} alignItems="center" overflow="hidden">
                      <Button key={`lane-step-${lane.slug}-${at + 1}`} plain onPress={pressStep({ plan: lane.slug, step: at })}>
                        {stage.name}
                      </Button>
                      <Text color={STATE_COLOR[stage.state]}>{` · ${STATE_LABEL[stage.state]}`}</Text>
                    </Box>
                  </Box>
                )
              })}
            </Box>
          ))}
        </Box>
        <Box flexDirection="row" gap={1} alignItems="center">
          {iconEl('merge', NOTE_COLOR, '합침')}
          <Text dimColor>둘 다 끝나면 합치고 비교함</Text>
        </Box>
      </Box>
    ) : null
    const waitSay = waitNow ? detourWords(waitNow) : null
    const waitEl =
      waitNow && waitSay ? (
        <Box key="detour" flexDirection="column" paddingLeft={hangPad} gap="xs" {...(Svg ? { flexGrow: 1, flexShrink: 1, minWidth: 0 } : {})}>
          <Box flexDirection="row" gap={1} alignItems="center">
            {iconEl('branch', NOTE_COLOR, '나감')}
            <Text dimColor>{waitSay.left}</Text>
          </Box>
          <Box key="detour-box" flexDirection="column" borderStyle="round" borderColor="#30363d" paddingX={1} flexShrink={1} minWidth={0}>
            {tagEl('먼저 하는 계획', 'here')}
            <Button key="detour-plan" plain onPress={goPlan({ plan: waitNow.first.slug, step: null })}>
              {waitNow.first.title}
            </Button>
            {waitNow.stages.map((stage, k) => (
              <Box flexDirection="row">
                <Box flexShrink={0} alignItems="flex-start" {...(Svg ? { paddingTop: DOT_PAD } : {})}>
                  {dotEl(stage.state)}
                </Box>
                <Box flexDirection="row" flexWrap="wrap" flexShrink={1} alignItems="center" overflow="hidden">
                  <Button key={`detour-step-${k + 1}`} plain onPress={goPlan({ plan: waitNow.first.slug, step: k })}>
                    {`${k + 1}. ${stage.name}`}
                  </Button>
                  <Text color={STATE_COLOR[stage.state]}>{` · ${STATE_LABEL[stage.state]}`}</Text>
                </Box>
              </Box>
            ))}
          </Box>
          <Box flexDirection="row" gap={1} alignItems="center">
            {iconEl('back', NOTE_COLOR, '돌아옴')}
            <Button key="detour-back" plain onPress={goPlan({ plan: waitNow.paused.slug, step: waitNow.at - 1 })}>
              {waitSay.back}
            </Button>
          </Box>
        </Box>
      ) : null
    // The plan done first says where it came from over its steps and where the work returns under them.
    const originSay = originNow ? detourWords(originNow) : null
    const originEl =
      originNow && originSay ? (
        <Box key="origin" flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
          {iconEl('branch', NOTE_COLOR, '나온 곳')}
          {tagEl('나온 곳', 'idle')}
          <Button key="origin-plan" plain onPress={goPlan({ plan: originNow.paused.slug, step: originNow.at - 1 })}>
            {originSay.origin}
          </Button>
        </Box>
      ) : null
    const returnEl =
      originNow && originSay ? (
        <Box key="origin-return" flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
          {iconEl('back', NOTE_COLOR, '돌아감')}
          <Button key="origin-return-plan" plain onPress={goPlan({ plan: originNow.paused.slug, step: originNow.at - 1 })}>
            {originSay.ret}
          </Button>
        </Box>
      ) : null
    const redoAt = joinNow?.redo ? joinNow.redo.step - 1 : -1
    const joinEl = joinNow ? (
      <Box key="join" flexDirection="column" paddingLeft={hangPad} gap="xs" {...(Svg ? { flexGrow: 1, flexShrink: 1, minWidth: 0 } : {})}>
        <Box flexDirection="column">
          <Box flexDirection="row" gap={1} alignItems="center">
            {tagEl('함께 한 일', 'here')}
            <Text>{joinNow.partner}</Text>
          </Box>
          <Text color={STATE_COLOR.done}>{joinNow.partnerEnd ? `끝 ${joinNow.partnerEnd}` : '끝'}</Text>
        </Box>
        <Box flexDirection="column">
          <Box flexDirection="row" gap={1} alignItems="center">
            {iconEl('merge', ACCENT, '합침')}
            <Text>{`합침 ${joinNow.when} · 비교함`}</Text>
          </Box>
          <Text dimColor>같은 줄 충돌 없음</Text>
          {joinNow.changed.length > 0 ? <Text color={STATE_COLOR.doing}>{`달라진 결과 ${joinNow.changed.length}개: ${joinNow.changed.join(' · ')}`}</Text> : <Text dimColor>달라진 결과 없음</Text>}
        </Box>
        {joinNow.redo ? (
          <Box key="join-redo" flexDirection="column">
            <Box flexDirection="row" gap={1} alignItems="center">
              {iconEl('arrow', ACCENT, '다시 하기')}
              <Button key={`step-${joinNow.redo.step}`} plain onPress={pressStep({ plan: plan.slug, step: redoAt })}>
                {joinNow.redo.name}
              </Button>
            </Box>
            <Text color={joinNow.redo.state === 'doing' ? ACCENT : STATE_COLOR[joinNow.redo.state]}>{wordOf(joinNow.redo.state, redoAt)}</Text>
          </Box>
        ) : null}
      </Box>
    ) : null
    const toggleMotion = async () => {
      const value = await update($, motion, one => !one)
      await $.store.set(MOTION_KEY, value).catch(() => undefined)
    }
    const work = focused === null ? [] : ((await read($, stepLog))[`${subjectPlan.slug}#${focused}`] ?? [])
    const catalog = shot.catalog ?? {}
    const functionLog = await read($, stepFunctions)
    // Each step's functions: what it builds, what it made and used. Only the step in focus shows them, in its
    // detail under the flow — finished or not. A line of the flow is the step's sentence and its state, nothing more.
    const viewOf = (i: number) => stepFunctionView(i, subjectStages, subjectPlan.slug, subjectPlan.pipeline, catalog, functionLog)
    const focusedView = focused === null ? null : viewOf(focused)
    const did = focusedView?.did
    const builds = focusedView?.builds ?? []
    const callsOpen = await read($, showCalls)
    const focusedSignal = focused === null ? undefined : lastSignalOf(reported, subjectPlan.slug, focused + 1)
    const fullOf = (path: string) => (path.startsWith('/') ? path : `${shot.cwd}/${path}`)
    // While the plan's variants are filtered, core leaves the check results and the board in the plan's fan-out folder.
    const fanOutDir = !mirrored && shot.cwd ? `${shot.cwd}/scv/${subjectPlan.isArchived ? 'archive' : 'promote'}/${subjectPlan.slug}/fan-out` : null
    const variantsRun = fanOutDir ? variantsProgress(await readText($, `${fanOutDir}/fan-out.rows`)) : null
    // A finished step's proof: only what a person can look at. A picture is drawn; a video or a page gets a button.
    const proof = focusedStage?.state === 'done' ? proofView(focusedSignal?.evidence, focusedStage.refs) : null
    const pictures = proof ? await Promise.all(proof.files.map(file => (file.kind === 'image' ? evidencePicture($, fullOf(file.path), file.size) : Promise.resolve(null)))) : []
    // The picture a person pressed to see large, drawn in place of the whole pane until they close it.
    const bigAt = proof ? bigIndexOf(await read($, bigProof), subjectPlan.slug, focused, proof.files) : null
    const bigFile = proof && bigAt !== null ? proof.files[bigAt] : undefined
    const bigPicture = bigFile ? await evidencePicture($, fullOf(bigFile.path), bigFile.size, BIG_WIDTH, BIG_HEIGHT) : null
    const liveSource = focusedStage && isHere(focusedStage.state) && focusedSignal?.state !== 'done' ? focusedSignal?.source : undefined
    const liveView = liveSource?.log ? liveOf((await logTail($, fullOf(liveSource.log))) ?? '') : null
    const done = focusedView?.done ?? { made: [], used: [] }
    // A running step's progress: the bar when a line of its log says how far, the log's last lines, and the button
    // that opens the page showing it. Drawn the same in the step's card and under the step flow's picture.
    const livePart = (source: typeof liveSource, view: typeof liveView) => (
      <Box flexDirection="column">
        {view && view.lines.length > 0 ? (
          <Box flexDirection="column">
            {view.ratio !== null ? (
              <Box width="100%" height={1} backgroundColor="#21262d">
                <Box width={`${Math.round(view.ratio * 100)}%`} height={1} backgroundColor="#4f8cff" />
              </Box>
            ) : null}
            {view.lines.map(line => (
              <Text dimColor>{line}</Text>
            ))}
          </Box>
        ) : (
          <Text dimColor>{source?.log ? `로그가 아직 비어 있음 — ${source.log}` : '진행 출처 없음 — 단계 시작 때 로그 파일이나 주소를 알리지 않았습니다'}</Text>
        )}
        {source?.url ? (
          <Button key="live-url" plain onPress={() => void openThing($, source.url as string)}>
            {`▸ 진행 화면 열기 — ${source.url}`}
          </Button>
        ) : null}
      </Box>
    )
    // 하는 일: one bullet per function, with what it does. 이 단계에서 한 일: the two lists, each with its count.
    // Drawn the same in a step's detail and on a finished step's line.
    const buildsPart = (lines: StepFunctionView['builds']) =>
      lines.map(line => (
        <Box flexDirection="column">
          <Text>{functionBullet(line.name, line.kind)}</Text>
          {line.role ? (
            <Box paddingLeft={4}>
              <Text dimColor>{firstClause(line.role)}</Text>
            </Box>
          ) : null}
        </Box>
      ))
    // The two lists are kept apart to the eye: each title in its own colour, its functions set in under it, and a
    // list with nothing says so — so no function reads as belonging to the other list.
    const didPart = (lists: StepFunctionView['done']) =>
      (
        [
          ['새로 만듦', lists.made, '#3fb950'],
          ['가져다 씀', lists.used, '#4f8cff'],
        ] as const
      ).map(([title, list, color]) => (
        <Box flexDirection="column">
          <Text bold color={color}>{`${title} ${list.length}`}</Text>
          <Box flexDirection="column" paddingLeft={2}>
            {list.length === 0 ? <Text dimColor>없음</Text> : null}
            {list.map(one => (
              <Box flexDirection="column">
                <Text>{functionBullet(one.name)}</Text>
                {one.detail ? (
                  <Box paddingLeft={4}>
                    <Text dimColor>{one.detail}</Text>
                  </Box>
                ) : null}
              </Box>
            ))}
          </Box>
        </Box>
      ))
    const count = countStages(stages)
    // A finished plan that waits for a person's look is built to its last step: nothing is left to work on.
    const built = plan.look ? count.total : count.done
    const paneColor = plan.look ? STATE_COLOR.review : barColor(stages, blocks)
    // Step times from Claude's signals survive a new session; the times seen in this session are the fallback.
    const durations = stepDurationsFromSignals(reported, plan.slug)
    const eta =
      durations.length > 0
        ? estimateFromDurations(durations, count.total - built)
        : estimateEta(await read($, history), plan.slug, count.total - built)
    const action = nextAction(plan.slug, plan.status, stages, blocks, turn)
    const percent = count.total ? Math.round((built / count.total) * 100) : 0
    const current = here >= 0 ? stages[here] : undefined
    const doneTasks = todo.filter(task => task.status === 'completed').length
    const doingTask = todo.find(task => task.status === 'in_progress')
    const away = sinceAt
      ? summarizeAway(
          eventsSince({ slug: plan.slug, stages, runs: allRuns, waiting: asked, permit: asking, stopped: halted }, sinceAt),
          at - sinceAt.at,
          formatDuration,
        )
      : null

    if (Svg && proof && bigFile && bigPicture && bigAt !== null && focusedStage && focused !== null) {
      const shown = proof.files.filter(isDrawable)
      const closeBig = () => void update($, bigProof, () => null)
      const turn = (delta: 1 | -1) => () => void update($, bigProof, () => ({ plan: subjectPlan.slug, step: focused, index: turnPicture(bigAt, proof.files, delta) }))

      return (
        <Box flexDirection="column">
          <Box flexDirection="row" justifyContent="space-between">
            <Text bold>{`증거 크게 보기 — ${focused + 1}. ${focusedStage.name}`}</Text>
            <Button key="big-close" label="✕ 닫기" onPress={closeBig} />
          </Box>
          <Svg source={bigPicture} alt={`증거 그림 크게 ${bigFile.path}`} />
          <Text dimColor>{shown.length > 1 ? `${bigFile.path} (${shown.indexOf(bigFile) + 1}/${shown.length})` : bigFile.path}</Text>
          <Box flexDirection="row" gap={1}>
            {shown.length > 1 ? <Button key="big-prev" label="◀ 이전" onPress={turn(-1)} /> : null}
            {shown.length > 1 ? <Button key="big-next" label="다음 ▶" onPress={turn(1)} /> : null}
            <Button key="big-open" label="새 창으로 열기" onPress={() => void openThing($, fullOf(bigFile.path))} />
            <Button key="big-back" label="돌아가기" onPress={closeBig} />
          </Box>
        </Box>
      )
    }

    const sections = sectionsOf(true, shownBlocks.length > 0)
    const order = paneOrder(sections, turnCard !== null, nowTop !== null)
    const nowText = nowWords(
      turn,
      nowLine({ tasks: todo, step: current && here >= 0 ? { number: here + 1, name: current.name } : null, tool: state.tool, jobs: board.jobs, extra: board.extra, isWorking: state.isWorking, turnStartedAt: state.turnStartedAt }),
    )
    // What is being done now, as a card over the step flow: both jobs with their tags, the redo after a join, or —
    // while one plan waits for another — the two plans and the step the work returns to. A name or a place a
    // press can go to is a button. The plan done first has no words of its own here: the pane's line stands.
    // A button beside a tag or a label sits in a holder that shrinks to the room left, so a long name ends in an
    // ellipsis inside the card instead of running past its edge.
    const nowTopEl = nowTop ? (
      <Box key="now-card" flexDirection="column" borderStyle="round" borderColor="#30363d" paddingX={1} marginBottom={1}>
        <Box flexDirection="row" gap={1}>
          <Box width={9} flexShrink={0}>
            <Text dimColor>지금</Text>
          </Box>
          <Text>{nowTop.now || nowText.replace(/^지금: /, '')}</Text>
        </Box>
        {nowTop.jobs.map(job => (
          <Box flexDirection="row" gap={1} alignItems="center" paddingLeft={10}>
            {tagEl(job.label, job.tone)}
            {job.to ? (
              <Box flexShrink={1} minWidth={0}>
                <Button key={`now-job-${job.to.plan}`} plain onPress={goPlan(job.to)}>
                  {job.title}
                </Button>
              </Box>
            ) : (
              <Text>{job.title}</Text>
            )}
          </Box>
        ))}
        <Box flexDirection="row" gap={1}>
          <Box width={9} flexShrink={0}>
            <Text dimColor>돌아갈 곳</Text>
          </Box>
          {nowTop.backTo ? (
            <Box flexShrink={1} minWidth={0}>
              <Button key="now-back" plain onPress={goPlan(nowTop.backTo)}>
                {nowTop.back}
              </Button>
            </Box>
          ) : (
            <Text dimColor={nowTop.back === '없음'}>{nowTop.back}</Text>
          )}
        </Box>
      </Box>
    ) : null
    // What is being done now: a card over the step flow while two jobs run, a redo is open or one plan waits for
    // another, else one line under the steps.
    const isNowFirst = order.indexOf('now') < order.indexOf('steps')
    const nowEl = !order.includes('now') ? null : isNowFirst ? nowTopEl : <Text key="now-line">{nowText}</Text>
    // The steps the flow draws as rows of their own: a join's redo is drawn inside that join's record instead.
    // What each row shows: the step two jobs were split at says so while both run; the step a join's record hangs
    // under reads as being checked again while that join's redo is open.
    const flowRows = stages
      .map((stage, i) => ({ stage, i }))
      .filter(({ i }) => i !== redoAt)
      .map(({ stage, i }) => {
        const isSplitHere = lanesNow !== null && lanesNow.under === i + 1 && stage.state === 'doing'
        const isRecheck = joinNow !== null && joinNow.under === i + 1 && isRedoOpen(joinNow) && stage.state === 'done'
        // A step of a waiting plan that stands still is drawn so, whatever its last mark: the step the plan
        // resumes from, and a step in progress for which nothing runs.
        const isWaitHere = waitUnder === i + 1 && stage.state !== 'done'
        const isHeld = heldAt[i] === true
        const shown: StageState = isRecheck ? 'doing' : isHeld ? HELD_LOOK : stage.state

        return { stage, i, isSplitHere, isRecheck, isWaitHere, isHeld, shown }
      })
    // The wheel box: a step flow taller than half the pane is drawn as one picture which scrolls inside itself (the
    // desktop app only). The picture holds the list in a window and, under the window — where the flow's step card
    // always stood — the card of the step a person pressed in the list. A press inside the picture cannot reach the
    // pane, so the card that answers it is drawn in the picture too, and the pane's own step card is not drawn
    // meanwhile. The picture's text holds no clock time and does not follow the step in focus, so a redraw keeps the
    // same document — its place and the row a person pressed. What hangs under a step, and what a picture cannot
    // hold (photos, the buttons that open a file, the progress of a running step), stand under the picture.
    const wheelRoom = paneRows > 0 ? wheelRoomOf(paneRows) : null
    const canBox = e.surface === 'desktop' && Boolean(Svg) && wheelRoom !== null && flowRows.length > 0
    // The finished steps' SVG proof pictures, drawn in the step's card under its proof lines. A photo cannot stand
    // in the picture (the app draws no photo there): it stays under the picture, with the buttons.
    const boxPictureFiles = !canBox
      ? []
      : flowRows.flatMap(({ stage, i }) =>
          stage.state !== 'done' ? [] : proofView(lastSignalOf(reported, plan.slug, i + 1)?.evidence, stage.refs).files.filter(isBoxPicture).map((file, k) => ({ step: i + 1, k, file })),
        )
    const boxPicturesRead = await Promise.all(
      boxPictureFiles.map(async ({ step, k, file }) => {
        const text = await boxPictureText($, fullOf(file.path), file.size)
        const picture = text === null ? null : proofPictureOf(text, `p${step}-${k}`)

        return picture ? [{ step, picture }] : []
      }),
    )
    const boxPictures = proofPicturesWithin(boxPicturesRead.flat())
    const boxSteps: StepBoxStep[] = !canBox
      ? []
      : flowRows.map(({ stage, i, isSplitHere, isRecheck, isWaitHere, isHeld, shown }) => {
          const functions = stepFunctionView(i, stages, plan.slug, plan.pipeline, catalog, functionLog)
          const built = functions.builds
          const said = reported.find(one => one.plan === plan.slug && one.step === i + 1 && one.state !== 'done')
          // What the step's card says, part by part as the pane's own step card says it: what it does, its note,
          // a finished step's proof, and what the step made and used.
          const proofOf = stage.state === 'done' ? proofView(lastSignalOf(reported, plan.slug, i + 1)?.evidence, stage.refs) : null
          const note = stage.note || said?.note || notes.get(i + 1)?.note || ''
          const cardLines = stepCardLines(
            {
              builds: built,
              fallback: stage.role ?? stage.name,
              note,
              // openAt: the buttons under the box that open this step's photos carry its number
              proof: proofOf ? { files: proofOf.files.map(file => file.path), note: proofOf.note, isMissing: proofOf.isMissing, output: proofOf.output, openAt: i + 1 } : null,
              // a step whose work has ended (done, or waiting for a person's look) says what it did; one still to
              // run or running says it once it ends — its lists grow meanwhile
              done: stage.state !== 'done' && stage.state !== 'review' ? 'later' : functions.done.made.length + functions.done.used.length > 0 ? functions.done : null,
            },
            say,
          )
          const word = isSplitHere
            ? '두 일이 동시에 도는 중'
            : isRecheck
              ? '다시 확인 중'
              : isHeld && waitSay
                ? isWaitHere
                  ? waitSay.paused
                  : waitSay.held
                : stateLine(wordOf(stage.state, i), isHere(stage.state), waitNow !== null)

          return {
            step: i + 1,
            name: stage.name,
            shown,
            word: say(word),
            look: stage.state === 'review' ? say(reviewLookLine(note)) : '',
            state: say(isHeld ? '멈춘 단계' : wordOf(shown, i)),
            card: cardLines.before,
            cardAfter: cardLines.after,
            pictures: boxPictures.get(i + 1) ?? [],
          }
        })
    const boxRowsOf = (steps: readonly StepBoxStep[]) => stepBoxRows(steps, Math.max(10, flowRoom - 5))
    // The picture's sizes: one height for the list's window and one for the card's room under it, whichever step's
    // card shows. A short list is a picture too: its window is as tall as the list, so the box has no blank room.
    const boxFrameOf = (rows: ReturnType<typeof stepBoxRows>) => stepFrameOf(paneRows, rows)
    // The step the list shows first, and whose card stands under it until a person presses another row: the step
    // work stands at, else the first step not done yet.
    const boxStart = proofStepOf(here >= 0 ? here : null, stages)
    const boxSourceOf = (rows: ReturnType<typeof stepBoxRows>) => {
      const frame = boxFrameOf(rows)

      return canBox && rows.length > 0
        ? stepBoxSource(rows, { startAt: boxStart === null ? null : boxStart + 1, room: frame.list, card: frame.card, isMoving })
        : ''
    }
    // Over the app's limit: the picture stays. Its step card first drops the proof pictures, then the lines it can
    // do without.
    const [boxWhole, ...boxLess] = stepBoxTries(boxSteps)
    let boxRows = boxRowsOf(boxWhole)
    let boxText = boxSourceOf(boxRows)
    for (const steps of boxLess) {
      if (boxText.length <= WHEEL_SOURCE_LIMIT) break
      boxRows = boxRowsOf(steps)
      boxText = boxSourceOf(boxRows)
    }
    const boxFrame = boxFrameOf(boxRows)
    const isBoxed = boxText !== '' && wheelPictureFit({ surface: e.surface, hasSvg: Boolean(Svg), sourceLength: boxText.length })
    // What the picture cannot hold stands under it. The finished steps' proof files — photos and the buttons that
    // open a file — are behind one line a person opens; the files are read only while it is open.
    const boxProofs = !isBoxed
      ? []
      : flowRows.flatMap(({ stage, i }) => {
          const files = stage.state === 'done' ? proofView(lastSignalOf(reported, plan.slug, i + 1)?.evidence, stage.refs).files : []

          return files.length > 0 ? [{ i, name: stage.name, files }] : []
        })
    // A photo proof (PNG · JPG) cannot be drawn in the picture, and a press on its path there opens nothing: each
    // has a button right under the picture that opens the file. The buttons are behind one line a person opens
    // (closed at first: many photos would make the pane long).
    const photoOpens = photoOpeners(boxProofs.map(one => ({ step: one.i + 1, files: one.files })))
    const isPhotoOpen = photoOpens.length > 0 && (await read($, photoOpen))
    const isProofOpen = boxProofs.length > 0 && (await read($, proofOpen))
    const boxProofPictures = !isProofOpen
      ? []
      : await Promise.all(boxProofs.map(one => Promise.all(one.files.map(file => (file.kind === 'image' ? evidencePicture($, fullOf(file.path), file.size) : Promise.resolve(null))))))
    // The progress of the step work stands at, when that step named where its progress shows.
    const hereSignal = isBoxed && here >= 0 ? lastSignalOf(reported, plan.slug, here + 1) : undefined
    const hereSource = hereSignal && hereSignal.state !== 'done' && isHere(stages[here]?.state) ? hereSignal.source : undefined
    const hereLive = hereSource?.log ? liveOf((await logTail($, fullOf(hereSource.log))) ?? '') : null
    // The flow's line outside the step pictures. railFill: the piece that takes whatever height is left (a row
    // taller than its picture, what hangs under a step), in the colour of the line that leaves that step.
    // hangRow: what hangs under a step, beside the line that runs on to the next step (after: the step the line
    // leaves; null when no step follows, so there is no line and only the room for one).
    const railWidth = stepPictureOf(isMotionOn, false, 'waiting', null, false).width
    const railFill = (after: StageState) => <Box flexGrow={1} width={RAIL_CELLS} backgroundColor={lineColorOf(after)} />
    const hangRow = (hung: RenderChildren, after: StageState | null) =>
      Svg ? (
        <Box flexDirection="row" gap={1}>
          {after === null ? (
            <Box width={cellsOf(railWidth)} flexShrink={0} />
          ) : (
            <Box flexDirection="column" alignItems="center" flexShrink={0}>
              <Svg source={railPieceSvg(railWidth, lineColorOf(after))} alt="다음 단계로 이어지는 선" width={railWidth} height={RAIL_PIECE_HEIGHT} />
              {railFill(after)}
            </Box>
          )}
          {hung}
        </Box>
      ) : (
        hung
      )

    // The blocked-work card (it folds its own details). It is no part of what the plan card folds away: with the
    // plan card folded it is drawn right above it, so work that is stuck is never out of sight.
    const blocksEl =
      shownBlocks.length > 0
        ? card(
            <>
              <Box flexDirection="row" justifyContent="space-between">
                <Text bold color="#f85149">{`막힌 작업 ${shownBlocks.length}`}</Text>
                <Button key="blocks-toggle" label={open.blocks ? '접기' : '펼치기'} onPress={toggle('blocks')} />
              </Box>
              {shownBlocks.map(block => (
                <>
                  <Text color="#f85149">{block.title}</Text>
                  {open.blocks && <Text dimColor>{block.detail}</Text>}
                </>
              ))}
            </>,
            '#f85149',
          )
        : null
    foldFacts.planTitle = plan.title
    foldFacts.stepsDone = built
    foldFacts.stepsTotal = count.total

    const drawing = (
      <Box flexDirection="column">
        {mirrorLine}
        {order[0] === 'card' ? turnCardEl : null}
        {topCards(sections)}
        {leadCardEl}
        {leadCardEl ? null : agentCardEl}
        {reviewCard()}
        {reviewNoneLine ? <Text key="review-none" dimColor>{reviewNoneLine}</Text> : null}
        {foldsNow.plan ? blocksEl : null}
        {foldCard(
          'plan',
          <Box key="plan-fold" flexDirection="column">
        {barNow ? (
          <Box key="now-bar" flexDirection="row" gap={1} alignItems="center" borderStyle="round" borderColor={STATE_COLOR.doing} paddingX={1}>
            {Svg ? (
              <Svg source={nowDotSvg(isMoving)} alt={barNow.label} width={NOW_DOT_PX} height={NOW_DOT_PX} {...(isMoving ? { isInteractive: true } : {})} />
            ) : (
              <Text color={STATE_COLOR.doing}>●</Text>
            )}
            <Box flexDirection="column" flexGrow={1} flexShrink={1}>
              <Text bold>{`${barNow.label} · ${barNow.title}`}</Text>
              <Text dimColor>{barNow.line}</Text>
            </Box>
            {barNow.canJump ? <Button key="now-bar-go" label="이 계획으로 가기" onPress={goPlan({ plan: barNow.slug, step: null })} /> : null}
          </Box>
        ) : null}
        {othersNow.length > 0 ? (
          <Box key="others-at-work" flexDirection="column" paddingX={1}>
            {othersNow.flatMap(row => [
              <Text key={`other-${row.key}`} dimColor>{row.head}</Text>,
              ...(row.line ? [<Text key={`other-${row.key}-line`} dimColor>{`  ${row.line}`}</Text>] : []),
            ])}
          </Box>
        ) : null}
        {lineageNow.length > 0 ? (
          <Box key="plan-lineage" flexDirection="column" paddingX={1}>
            <Text dimColor>계획 관계</Text>
            {lineageNow.map(row => (
              <Button key={`lineage-${row.slug}`} plain onPress={goPlan({ plan: row.slug, step: null })}>
                {row.isHere ? <Text bold>{lineageText(row)}</Text> : <Text dimColor>{lineageText(row)}</Text>}
              </Button>
            ))}
          </Box>
        ) : null}
        {lookNow.total > 0 ? (
          <Box key="look-list" flexDirection="column" paddingX={1}>
            <Text bold color={STATE_COLOR.review}>{`직접 볼 것 — 계획 ${lookNow.total}개`}</Text>
            {lookNow.rows.flatMap(row => [
              <Button key={`look-${row.slug}`} plain onPress={goPlan({ plan: row.slug, step: row.step })}>
                {row.text}
              </Button>,
              ...(row.look ? [<Text key={`look-${row.slug}-note`} dimColor>{row.look}</Text>] : []),
            ])}
            {lookNow.more > 0 ? <Text dimColor>{`그 밖에 계획 ${lookNow.more}개 — 위의 것을 확인하면 이어서 나옴`}</Text> : null}
          </Box>
        ) : null}
        {plans.length > 1 && Select ? (
          <Select
            key="plan"
            label="계획"
            value={plan.slug}
            options={pickerOptions(plans, plan.slug, currentNow && isPlanNow(currentNow, at) ? currentNow.slug : null)}
            onSelect={(value: string) => void update($, chosen, () => value)}
          />
        ) : null}
        {plan.isArchived ? <Text dimColor>진행 중인 계획이 없어 최근 끝난 계획을 보여 줍니다.</Text> : null}
        {plans.length > 1 && Select ? null : <Text bold>{plan.title}</Text>}
        <Text dimColor>{`상태: ${statusWords(plan.status, stages, plan.pausedBy ? titleOf(plans, plan.pausedBy) : '')}`}</Text>
        {blocksEl}

        {isNowFirst ? nowEl : null}
        {card(
          <>
            <Box flexDirection="row" justifyContent="space-between">
              <Text bold>단계 흐름{isEstimated ? ' (추정)' : ''}</Text>
              {Svg ? <Button key="motion-toggle" label={isMotionOn ? '움직임 끄기' : '움직임 켜기'} onPress={() => void toggleMotion().catch(() => undefined)} /> : null}
            </Box>
            {originEl}
            {isBoxed && Svg ? (
              <Box key="step-box" flexDirection="column">
                <Svg source={boxText} alt={`단계 흐름 상자 — ${flowRows.length}단계`} isInteractive width={4096} height={boxFrame.room} />
                {photoOpens.length > 0 ? (
                  <Box key="photo-opens" flexDirection="column">
                    <Button key="photo-toggle" plain onPress={() => void update($, photoOpen, value => !value)}>
                      {`${isPhotoOpen ? '▾' : '▸'} 증거 열기 — 사진 ${photoOpens.length}개`}
                    </Button>
                    {isPhotoOpen ? (
                      <Box flexDirection="row" flexWrap="wrap" gap={1}>
                        {photoOpens.map(one => (
                          <Button key={`photo-open-${one.step}-${one.index}`} label={one.label} onPress={() => void openThing($, fullOf(one.path))} />
                        ))}
                      </Box>
                    ) : null}
                  </Box>
                ) : null}
                {lanesNow && lanesEl ? lanesEl : null}
                {joinNow && joinEl ? joinEl : null}
                {waitEl && waitUnder > 0 ? waitEl : null}
                {splitNow && splitNow.original < stages.length ? (
                  <Box key="added-split" flexDirection="column">
                    <Text dimColor>{SPLIT_RULE}</Text>
                    <Text dimColor>{splitWords(splitNow, stages)}</Text>
                  </Box>
                ) : null}
                {hereSource && here >= 0 ? (
                  <Box key="step-live" flexDirection="column">
                    <Text bold>{`지금 진행 — ${here + 1}. ${stages[here]?.name ?? ''}`}</Text>
                    {livePart(hereSource, hereLive)}
                  </Box>
                ) : null}
                {boxProofs.length > 0 ? (
                  <Box key="proof-drawer" flexDirection="column">
                    <Button key="proof-toggle" plain onPress={() => void update($, proofOpen, value => !value)}>
                      {`${isProofOpen ? '▾' : '▸'} 증거 사진 · 파일 열기 — ${boxProofs.reduce((sum, one) => sum + one.files.length, 0)}개`}
                    </Button>
                    {isProofOpen
                      ? boxProofs.map((one, at) => (
                          <Box key={`proof-${one.i + 1}`} flexDirection="column" paddingLeft={2}>
                            <Text bold color={STATE_COLOR.done}>{`${one.i + 1}. ${one.name}`}</Text>
                            {one.files.map((file, k) => {
                              const picture = boxProofPictures[at]?.[k]

                              return (
                                <Box flexDirection="column">
                                  {picture ? <Svg source={picture} alt={`증거 그림 ${file.path}`} width={320} height={200} /> : null}
                                  {picture ? (
                                    <Button
                                      key={`proof-big-${one.i + 1}-${k}`}
                                      label="⤢ 크게 보기"
                                      onPress={() => {
                                        void update($, focusLane, () => null)
                                        void update($, focusStep, () => one.i)
                                        void update($, bigProof, () => ({ plan: plan.slug, step: one.i, index: k }))
                                      }}
                                    />
                                  ) : null}
                                  <Button key={`proof-open-${one.i + 1}-${k}`} plain onPress={() => void openThing($, fullOf(file.path))}>
                                    {`▸ ${file.path} 열기`}
                                  </Button>
                                </Box>
                              )
                            })}
                          </Box>
                        ))
                      : null}
                  </Box>
                ) : null}
              </Box>
            ) : (
            <Box flexDirection="column">
              {lanesNow && lanesEl && lanesNow.under === 0 ? hangRow(lanesEl, null) : null}
              {joinNow && joinEl && joinNow.under === 0 ? hangRow(joinEl, null) : null}
              {flowRows.flatMap(({ stage, i, isSplitHere, isRecheck, isWaitHere, isHeld, shown }, at) => {
                // The line runs from each node to the next without a break: a step's picture draws the piece from
                // the step before and the piece below its node, and under the picture the line takes whatever
                // height the row has left. The title's line is level with the node.
                const after = flowRows[at + 1] ? shown : null
                const picture = stepPictureOf(isMotionOn, isMoving && !isHeld, shown, flowRows[at + 1]?.stage.state ?? null, justDone === i + 1, flowRows[at - 1]?.shown ?? null)
                const row = (
                  <Box flexDirection="row" gap={1} backgroundColor={!isOther && i === focused ? '#1f242c' : undefined}>
                    {Svg ? (
                      <Box flexDirection="column" alignItems="center" flexShrink={0}>
                        <Svg
                          source={picture.source}
                          alt={`${i + 1}단계 ${isHeld ? '멈춤' : wordOf(shown, i)}`}
                          width={picture.width}
                          height={44}
                          {...(picture.isInteractive ? { isInteractive: true } : {})}
                        />
                        {after === null ? null : railFill(after)}
                      </Box>
                    ) : (
                      <Text color={STATE_COLOR[shown]}>{STATE_MARK[shown]}</Text>
                    )}
                    <Box flexDirection="column" flexShrink={1} {...(Svg && titlePadOf(isMotionOn) > 0 ? { paddingTop: titlePadOf(isMotionOn) } : {})}>
                      <Button key={`step-${i + 1}`} plain onPress={pressStep({ plan: plan.slug, step: i })}>
                        {`${i + 1}. ${stage.name}`}
                      </Button>
                      <Text color={STATE_COLOR[shown]}>
                        {isSplitHere
                          ? '두 일이 동시에 도는 중'
                          : isRecheck
                            ? '다시 확인 중'
                            : isHeld && waitSay
                              ? isWaitHere
                                ? waitSay.paused
                                : waitSay.held
                              : stateLine(nowLineOf(stage.state, i), isHere(stage.state), waitNow !== null)}
                      </Text>
                      {stage.state === 'review' && reviewLookLine(stage.note || notes.get(i + 1)?.note || '') ? <Text dimColor>{reviewLookLine(stage.note || notes.get(i + 1)?.note || '')}</Text> : null}
                    </Box>
                  </Box>
                )

                return [
                  row,
                  ...(lanesNow && lanesEl && lanesNow.under === i + 1 ? [hangRow(lanesEl, after)] : []),
                  ...(joinNow && joinEl && joinNow.under === i + 1 ? [hangRow(joinEl, after)] : []),
                  ...(waitEl && waitUnder === i + 1 ? [hangRow(waitEl, after)] : []),
                  ...(splitNow && splitNow.original === i + 1 && after !== null ? [
                        hangRow(
                          <Box key="added-split" flexDirection="column">
                            <Text dimColor>{SPLIT_RULE}</Text>
                            <Text dimColor>{splitWords(splitNow, stages)}</Text>
                          </Box>,
                          after,
                        ),
                      ] : []),
                ]
              })}
            </Box>
            )}
            {returnEl}
            {isNowFirst ? null : nowEl}
            <Text dimColor>{countLine(stages, heldAt)}</Text>
            {focusedStage && focused !== null && (!isBoxed || isOther) ? (
              <Box key="step-detail" flexDirection="column" borderStyle="round" borderColor={STATE_COLOR[isFocusHeld ? HELD_LOOK : focusedStage.state]} paddingX={1} marginTop={1}>
                {subjectLane ? (
                  <Box flexDirection="row" gap={1} alignItems="center">
                    {tagEl(subjectLane.label, subjectLane.tone)}
                    <Text>{subjectPlan.title}</Text>
                  </Box>
                ) : null}
                <Text bold color={STATE_COLOR[isFocusHeld ? HELD_LOOK : focusedStage.state]}>{`${focused + 1}. ${focusedStage.name} — ${isFocusHeld ? '멈춘 단계' : subjectWord(focusedStage.state, focused)}`}</Text>
                <Text bold>하는 일</Text>
                {builds.length > 0 ? (
                  buildsPart(builds)
                ) : (
                  <Box flexDirection="column">
                    <Text>순수함수 없음</Text>
                    <Box paddingLeft={4}>
                      <Text dimColor>{focusedStage.role ?? focusedStage.name}</Text>
                    </Box>
                  </Box>
                )}
                {proof ? (
                  <Box flexDirection="column" marginTop={1}>
                    <Text bold>증거</Text>
                    {proof.files.map((file, i) => (
                      <Box flexDirection="column">
                        {Svg && pictures[i] ? <Svg source={pictures[i] as string} alt={`증거 그림 ${file.path}`} width={320} height={200} /> : null}
                        {Svg && pictures[i] && focused !== null ? (
                          <Button key={`evidence-big-${i}`} label="⤢ 크게 보기" onPress={() => void update($, bigProof, () => ({ plan: subjectPlan.slug, step: focused, index: i }))} />
                        ) : null}
                        <Button key={`evidence-${i}`} plain onPress={() => void openThing($, fullOf(file.path))}>
                          {`▸ ${file.path} 열기`}
                        </Button>
                      </Box>
                    ))}
                    {proof.note ? <Text color={proof.isMissing ? '#f85149' : undefined}>{proof.note}</Text> : null}
                    {proof.output ? <Text dimColor>{proof.output}</Text> : null}
                  </Box>
                ) : null}
                {focusedStage && isHere(focusedStage.state) ? (
                  <Box flexDirection="column" marginTop={1}>
                    <Text bold>지금 진행</Text>
                    {livePart(liveSource, liveView)}
                  </Box>
                ) : null}
                <Box marginTop={1}>
                  <Text bold>이 단계에서 한 일</Text>
                </Box>
                {did || work.length > 0 ? (
                  didPart(done)
                ) : (
                  <Text dimColor>기록 없음 — Claude가 이 세션에서 단계 시작을 알린 뒤의 작업만 셉니다</Text>
                )}
                {work.length > 0 ? (
                  <Button key="calls-toggle" plain onPress={() => void update($, showCalls, value => !value)}>
                    {`${callsOpen ? '▾' : '▸'} 도구 호출 ${work.length}건`}
                  </Button>
                ) : null}
                {callsOpen ? work.map(entry => <Text dimColor>{`${entry.tool}${entry.target ? `: ${entry.target}` : ''}`}</Text>) : null}
              </Box>
            ) : null}
            {message && !isActionNote(message) ? <Text color="#f85149">{message}</Text> : null}
          </>,
        )}

        {variantsRun && fanOutDir
          ? card(
              <Box flexDirection="row" justifyContent="space-between" alignItems="center">
                <Text>{variantsRun.line}</Text>
                <Button key="variants-board" label="고르는 화면 열기" variant="primary" onPress={() => void openThing($, `${fanOutDir}/board.html`)} />
              </Box>,
            )
          : null}
          </Box>,
        )}

        {galleryCard()}
        {sections.includes('words') ? wordsCard() : null}
        {foldCard(
          'more',
          <Box key="more-fold" flexDirection="column">
        {returnLine(plan, plans) ? <Text dimColor>{returnLine(plan, plans)}</Text> : null}
        {originLine(plan, plans) ? <Text dimColor>{originLine(plan, plans)}</Text> : null}
        {plan.history.length > 0 ? (
          <Box flexDirection="column">
            <Text dimColor>{`변경 이력 (최근 ${Math.min(3, plan.history.length)} / ${plan.history.length})`}</Text>
            {plan.history.slice(0, 3).map((entry, i) => (
              <Text key={`hist-${i}`} dimColor>{`· ${entry}`}</Text>
            ))}
          </Box>
        ) : null}
        {card(
          <>
            <Text bold>{headline(stages, blocks, eta, formatDuration, heldAt, plan.look !== undefined)}</Text>
            <Box flexDirection="row" justifyContent="space-between" alignItems="center">
              <Text color={action.command ? STATE_COLOR.doing : '#8b949e'}>{`다음: ${action.text}`}</Text>
              {action.command ? (
                <Box flexDirection="row" gap={1}>
                  <Button key="next-fill" label="입력창에 넣기" onPress={() => void fillNext(action.command ?? '')} />
                  <Button
                    key="next-copy"
                    label="명령 복사"
                    onPress={() =>
                      void $.ui.copy({ text: action.command ?? '', surface: e.surface }).then(copied =>
                        update($, note, () => (copied.isCopied ? `복사함: ${action.command}` : `복사 못 함 — ${action.command}`)),
                      )
                    }
                  />
                </Box>
              ) : null}
            </Box>
            {message && isActionNote(message) ? <Text dimColor>{message}</Text> : null}
          </>,
          paneColor,
        )}


        {away
          ? card(
              <>
                <Text bold>{away.title}</Text>
                {away.lines.map(line => (
                  <Text>{line}</Text>
                ))}
              </>,
            )
          : null}

        {card(
          <>
            <Box flexDirection="row" justifyContent="space-between">
              <Text bold>진행률</Text>
              <Text bold>{`${built}/${count.total}`}</Text>
            </Box>
            <Box width="100%" height={1} backgroundColor="#21262d">
              <Box width={`${percent}%`} height={1} backgroundColor={paneColor} />
            </Box>
            <Text dimColor>
              {eta.kind === 'done'
                ? plan.look ? LOOK_WORDS : '모든 단계 완료'
                : eta.kind === 'unknown'
                  ? '예상 완료 시간: 아직 추정 불가'
                  : `예상 완료 시간: 약 ${formatDuration(eta.ms)} 남음 (추정 · 단계 ${eta.basis}개 평균)`}
            </Text>
          </>,
        )}

        {card(
          <>
            <Box flexDirection="row" justifyContent="space-between">
              <Text bold>진행 중</Text>
              <Text color={halted ? STATE_COLOR.blocked : state.isWorking ? '#4f8cff' : '#8b949e'}>
                {halted
                  ? `멈춤 — ${halted.why === 'error' ? '오류' : '거절'}`
                  : state.isWorking
                    ? `일하는 중 · ${formatDuration(at - state.turnStartedAt)}`
                    : turn === 'background'
                      ? '뒤의 일을 기다리는 중'
                      : '쉬는 중'}
              </Text>
            </Box>
            <Text>{current && heldAt[here] !== true ? `단계: ${current.name}` : '진행 중인 단계 없음'}</Text>
            {state.tool ? (
              <Text dimColor>
                {`${state.tool.name}${state.tool.target ? `: ${state.tool.target}` : ''} · ${formatDuration(at - state.tool.startedAt)}`}
              </Text>
            ) : null}
            {todo.length > 0 ? (
              <Text dimColor>{`할 일 ${doneTasks}/${todo.length}${doingTask ? ` · ${doingTask.subject}` : ''}`}</Text>
            ) : null}
          </>,
          '#4f8cff',
        )}

        {nowCard(current && current.state === 'doing' ? { number: stages.indexOf(current) + 1, name: current.name } : null)}
        {card(
          <>
            <Box flexDirection="row" justifyContent="space-between">
              <Text bold>시험 결과</Text>
              <Button key="tests-toggle" label={open.tests ? '시험 접기' : '시험 펼치기'} onPress={toggle('tests')} />
            </Box>
            <Text dimColor>
              {run ? `마지막 실행: ${run.isOk ? '통과' : '실패'} · ${formatDuration(at - run.at)} 전` : '이 세션에서 돌린 시험 없음'}
            </Text>
            <Text dimColor>{`통과 ${rows.filter(row => row.result === 'pass').length} · 실패 ${rows.filter(row => row.result === 'fail').length} · 결과 없음 ${rows.filter(row => row.result === 'none').length}`}</Text>
            {open.tests &&
              rows.map(row => <Text color={RESULT_COLOR[row.result]}>{`${row.id} ${row.name} — ${RESULT_LABEL[row.result]}`}</Text>)}
          </>,
        )}
          </Box>,
          undefined,
          '',
          'more-toggle',
        )}
      </Box>
    )
    paneDraws.done += 1

    return drawing
  }).catch(($, e, next) => {
    // The drawing threw, gave what cannot be drawn, or ran out of time: without this the engine draws an empty pane.
    // Nothing is read here — what failed may be a read — so the words are in the language drawn last.
    paneDraws.failed += 1
    paneDraws.failure = { kind: next.error.kind, ...(next.error.message ? { message: next.error.message } : {}) }
    const { Box, Text, Button } = sayElements($.ui.resolve(e), langSaid.say)

    return (
      <Box flexDirection="column" borderStyle="round" borderColor={STATE_COLOR.blocked} paddingX={1}>
        <Text bold color={STATE_COLOR.blocked}>대시보드를 그리지 못함</Text>
        <Text>{failureLine(paneDraws.failure)}</Text>
        <Button key="pane-draw-again" label="다시 그리기" onPress={() => $.ui.invalidate('ui.render')} />
      </Box>
    )
  })
}
