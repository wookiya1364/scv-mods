# scv-mods

Claude Code mods for the SCV workflow.

## Mods

- **scv-dashboard** — the SCV dashboard: an "SCV" pane beside the chat in the Claude desktop app. It shows where the plan stands, what Claude is doing now, and what waits on you, without reading the conversation.

<p align="center"><img src="assets/dashboard.png" width="380" alt="Top of the SCV pane: versions, folder, branch, context, usage limits, context reset, language, the ask and drafts switches, gears, the plan in progress" /> <img src="assets/dashboard-plan.png" width="380" alt="Lower SCV pane: the plan's step flow, the gallery, the word dictionary" /></p>

<p align="center"><sub>A real session, shown in Korean — the pane also speaks English and Japanese.</sub></p>

## scv-dashboard: what the pane shows

It opens when a session starts. If you close it, it reopens on your next message, or type `/scv-dashboard`. Typing it also draws the pane again, and the answer says what happened: drawn, or why not and what to do. If drawing fails, the pane shows the reason and a Draw again button instead of staying empty.

The project is the nearest folder at or above the session's folder that holds `scv/`. The pane reads that folder's plans (`scv/promote/*/PLAN.md` and `TESTS.md`); with no plan in progress, the newest archived plans stand in.

**Always on top**

- the versions of SCV and of the pane, with an [Update] button that lights up when a newer version is out, and a reload button
- the folder and the branch — press the branch name to switch branch (git refuses a switch that would lose uncommitted work; no switch while Claude is working)
- context used and the usage limits (5-hour and 7-day windows, and when the 5-hour one resets)
- SCV itself, on or off in this project (on unless you turn it off; SCV 0.138.0 or later) — while it is off the pane keeps three cards: the status, this switch, and the plugins' order
- in the same card two more switches: ask at every decision (on, or only at the start and the end), and build several drafts to pick from (off by default; when on, the line says how many drafts and about how many times the tokens, e.g. 3 drafts, about 3×)
- the plugins' order, folded at first: whose hooks run beside SCV's at each moment, a command that one plugin overwrote for another, and how they run — together or one after another
- context reset: on or off, and the threshold (%) on a slider
- context compaction: where Claude Code's own auto-compact stands (in tokens) and who set it, on or off, and ◀ ▶ to move it
- the language of the pane: 한국어, English, 日本語, or type another language's name
- the gears of the project, each with a [Run] button
- the word dictionary: add, edit, delete

**The plan**

- a one-line summary: where the work stands, anything stuck, time left (an estimate, marked as one)
- the next thing to do, with a button that puts its command in the prompt box
- the plan this session is working on, as a band on top: its name, the step it stands at, when its last step signal came — and, while another plan is in view, a button that goes to it
- under the band, what the other sessions of the same project are working on: each session's name, its plan, step and last signal
- the step flow as connected nodes: done, doing, doing in the background, blocked, waiting, on hold, to confirm
- a step to confirm: one that was reported started or blocked and then went quiet while a later step moved on — the pane asks, and tells Claude to settle it; it never marks a step done by itself
- under a step in progress, when its last signal came and what it said
- in a plan that grew: a line where the plan as written ends and the steps added later begin
- motion that carries one meaning each: the step in progress pulses, a light runs to the next step when one finishes, and nothing moves while it is your turn (a button turns motion off)
- two jobs running at once: under the step they were split at, two columns (branch · original) with each job's steps; after the join, what changed and what to redo
- one plan set aside for another: under the step that waits, the plan done first with its steps; on that plan, where it came from and where the work returns — each a button that shows the other plan
- press a step — in the flow or in a column — to see what it does, what was done during it, and its evidence (pictures, videos, pages to open); a picture opens full size
- plans that came out of one another, as rows over the plan picker: the first plan on top, each later one under the plan it came out of, with its state in front (set aside, in progress, not started, done) — press a row to go to that plan; the plan you were on stays the current plan while a plan that came out of it is worked on
- a plan picker when there are several plans: the plan being worked on first, then in progress, in testing, on hold, planned only — each with its state in words

**The work**

- what Claude is doing now: the step, the tool and its file or command, elapsed time, the task list
- the lead picture, when this session passes the plan's steps to background agents (SCV 0.124.0): your message → the host session → one box per agent or dedicated session, each with its steps (the one in progress blinks yellow, finished ones are green), and what the host passed on to an agent (add · change · delete) in purple; side by side in a wide pane, one under another in a narrow one; the same agent written under two names is one box; finished work stays, one box a plan, until its plan is complete. What the host sent on to an agent afterwards is counted and listed (SCV 0.130.0), and the host's own background commands show on top. The card folds with a press on its title line. While this picture is drawn, the subagent card below is not
- the subagents, as a card over the step flow, one value to a line: name and elapsed time, the plan step it started in (an estimate), type · model · background · resumed, the tool in use; an ended one stays about a minute with how it ended
- background work, with the last line of its log
- test results per `TESTS.md` scenario, kept per project so a new session still shows them
- what happened since your last message

**What waits on you**

- an open question as a card on top: Claude's reading of the request (goal · not doing · check) or the evidence of the result, with buttons that answer it
- cards: waiting for your permission, a turn stopped by an error or a refusal, a failed test run
- alerts for the same, for a turn of 2 minutes or more that finished, for a subagent's start and end, for a newer version, and for a usage window past 90%; they also reach your phone while Remote Control is connected

Sections you do not need now fold under "more"; a blocked card never folds.

## scv-dashboard: what the pane does

| You press | What happens |
|---|---|
| [Run] on a gear | the pane runs it — no model call |
| [Run] on a gear that takes values | value fields open first |
| [Run] on a gear that reaches outside | it shows the step and waits for [Run] · [Cancel] |
| [Run] on a gear whose file says `confirm: none` | it runs with no question — its line says 확인 없이 |
| [Stop] | the running gear stops |
| the SCV switch | from the next message SCV adds nothing, checks nothing and records nothing in this project, and the pane does nothing by itself; pressed again, all of it is back |
| another switch in that card | it takes effect from the next message; the note under the switches says so |
| Together · In order in the plugin order card | all hooks at once, as Claude Code does it — or each one gets what the one before it left |
| ▲ ▼ on a plugin in that card | it moves one place, from the next tool call on, in every project of this computer |
| the context reset switch · slider | saved in the project's settings |
| the context compaction switch | Claude Code's auto-compact goes on or off |
| ◀ ▶ under context compaction | its window moves by 100,000 tokens — saved in the project's settings, applied at once |
| a language | the pane's text and Claude's answers follow it |
| the branch name | a branch list; pick one to switch |
| the next-step button | its command goes into the prompt box |
| an answer on the question card | the open question gets that answer |
| the motion button | the step pictures stop or move again |
| a plan's name or a return line of a pause | the pane shows that plan |
| [Update] | SCV and the pane are brought up to date |
| the reload button | `/reload-plugins` goes into the prompt box |

**Context reset.** When a turn ends with the context past the threshold, the pane clears the conversation instead of summarizing it; the new conversation starts from the end of the SCV record. Right after, it shows the last three exchanges again (`/scv-last-talk`) and has Claude bring the task list and the two newest pictures back. The settings are `SCV_CLEAR_AUTO` and `SCV_CLEAR_PERCENT` in `scv/scv_settings.json` (default: on, 50%). A project with no SCV record is summarized as before.

**Context compaction.** The row under the context reset shows the token count at which Claude Code compacts the conversation by itself, and who set it (Claude Code, the pane, an environment variable, or Claude Code's settings). ◀ ▶ move that window by 100,000 tokens: the pane keeps it as `SCV_COMPACT_WINDOW` in `scv/scv_settings.json`, applies it to the running session, and applies it again when a session starts. A window you set yourself with an environment variable is shown and left alone. When compaction would come before the context reset does, one line says so.

**SCV on or off.** The switch belongs to one project on this computer: it is kept inside the repository's `.git`, so it is never committed, and the repository's other worktrees share it. A turn that is running goes on the way it began, but once SCV is off it no longer holds that turn at its end. In a conversation that is already open, what SCV told Claude before cannot be taken back, so the first message after switching off carries one line that says it no longer holds (one more comes if the conversation is compacted while SCV is off). The plugins' order goes on working while SCV is off, for the other plugins.

**Plugin order.** Claude Code starts all hooks of a moment at once; when two of them change the same command, the last to finish wins and the other's change is lost without a word. The card says when that happened. In order, the pane runs the plugins' hooks one after another in the order you set, each with the result of the one before it. When you send a message and when an answer ends there is no result to hand on: they run together, and what they tell Claude stands in your order. SCV looks at a dangerous command twice: as it was written, and once more when a plugin changed it. A hook that is not a shell command, that has a condition of its own, or that runs in the background cannot be put in order: it runs as always, and the card names it. Hooks you put in your own Claude Code settings run together with SCV's when you send a message and when an answer ends.

**Language.** The choice is `SCV_LANG` in `scv/scv_settings.json`, the same setting that decides the language Claude answers in. For a language other than the three built in, Claude translates the pane's text once and saves it under `scv/dashboard-lang/`.

**Gallery.** What Claude drew and the picture, video and audio files it sent are gathered per project and stay after a clear. The gallery card shows how many there are and one control that opens the gallery page. `/scv-gallery` (or the card's button) publishes that page as a private link — the pane calls the publishing tool itself, with no turn of Claude's. Once the page is up, the control in the desktop app opens it inside the app, beside the pane; on a phone it is a link that opens on that device. New things go up to the same link by themselves. A viewer session (`/scv-mirror`) shows the card too. See [0.16.0](docs/releases/scv-dashboard/0.16.0.md), [0.16.4](docs/releases/scv-dashboard/0.16.4.md) and [0.18.0](docs/releases/scv-dashboard/0.18.0.md).

**Review.** For a plan that has a flow picture (SCV 0.120.0+), a review card sits above the plan card. It shows the flow picture made before the work, and after the work it replays the real log on it: Previous, Next and Play move through the steps, the boxes a step went through are coloured, and one log card shows that step's command and output. The setting row "검토 자료" chooses off, flow picture only, or flow picture and replay (`SCV_REVIEW_VISUAL`). A plan made without a flow picture shows one dim line in that place instead ("검토 자료 없음 — 이 계획은 흐름 그림 없이 만들어졌음"), so a missing review card is never silent.

**Wheel box.** In the desktop app a step flow taller than half the visible pane is drawn as one box of that height: the wheel scrolls inside the box and the pane stays where it is. The box opens at the current step. Press a row and its detail opens right under it — what the step does, its state, its note and its proof file names, what a finished step made and used, and a finished step's SVG proof pictures (charts, tables) drawn in place. Photos and buttons cannot stand inside the box, so one row under it (previous · step name · next) opens the step's card with the pictures and the open buttons. A long review picture gets the same box. A short plan and the terminal, editor and mobile views are unchanged. See [0.26.0](docs/releases/scv-dashboard/0.26.0.md).

**Folding.** Every card has a title line that is a button: press it to fold or open the card. A folded card keeps one summary line; the status card's says the version, the context used and how much of the 5-hour and 7-day usage limits is used. The pane remembers the folded cards per project. The question card and the blocked-work card do not fold.

**State as text.** `/scv-now` answers the versions, the plan, the step, the context and the folder as text in the conversation — for where the pane is not drawn. It answers while Claude is working too.

**Not drawn everywhere.** The pane is drawn only in a session opened in the desktop app. The terminal has no pane, and a Remote Control viewer (the desktop app on another computer, claude.ai, the phone) cannot draw it. To see it on another computer, mirror it — see [Mirror: the pane on another computer](#mirror-the-pane-on-another-computer).

## Mirror: the pane on another computer

1. In the working session on computer A, type `/scv-dashboard`. It prints the session's address (its Remote Control id while Remote Control is on).
2. On computer B, open a session in that computer's own desktop app and type `/scv-mirror <address>`.
3. B's SCV pane now shows A's state, sent between the two sessions and never read by either model.
4. The buttons work on B too: a press is sent to A's session, which does it (scv-dashboard 0.6.0 or later).
5. `/scv-mirror` alone says what it mirrors; `/scv-mirror stop` ends it.

```mermaid
%%{init: {'theme':'base', 'themeVariables': {'primaryColor':'#1e1e1e','primaryTextColor':'#fff','primaryBorderColor':'#9096a8','lineColor':'#e7e9f0','secondaryColor':'#2d2d2d','tertiaryColor':'#1e1e1e','background':'#171922','edgeLabelBackground':'#171922'}}}%%
sequenceDiagram
  actor You
  participant A as Computer A (working session)
  participant B as Computer B (its own desktop app)
  You->>A: /scv-dashboard
  A-->>You: address (the Remote Control id while Remote Control is on)
  You->>B: /scv-mirror address
  loop while mirroring
    A->>B: session state, session to session (no model reads it)
    B->>B: the SCV pane draws A's state
  end
  You->>B: /scv-mirror stop
```

![Mirror: computer B's SCV pane shows computer A's session](assets/mirror.gif)

Pitfalls:

- `/scv-mirror` typed in the working session itself fails: it is itself, so there is nowhere to send.
- A Remote Control viewer (claude.ai, the phone, another computer's remote view) cannot draw the pane. Open a session in computer B's own desktop app.
- Both computers need scv-dashboard 0.2.0 or later.

## Versions

Each mod has a version number, shown by `/scv:mods` and `claude plugin list`. What each version holds is in its release notes, one file per version, and on the repository's Releases page:

- scv-dashboard — [docs/releases/scv-dashboard](docs/releases/scv-dashboard/)

## Install

With SCV installed, type `/scv:mods-install` and pick `scv-dashboard`. Without it, at the prompt of a terminal session:

```
/plugin install scv-dashboard --marketplace wookiya1364/scv-mods
```

From a shell:

```
claude plugin install scv-dashboard --marketplace wookiya1364/scv-mods
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `wookiya1364/scv-mods`, then Add plugin.

This repository is public, so anyone can install the mods with the lines above; no GitHub sign-in is needed.

## Update

`/scv:update` updates SCV and every installed mod; `/scv:mods` (SCV 0.70.0 or later) updates only the mods and lists them with their versions. From a shell instead:

```
claude plugin marketplace update scv-mods
claude plugin update scv-dashboard@scv-mods
```

Then run `/reload-plugins` in an open session. A mod updates only when its version changes, that is, with a release; commits between releases do not reach installed copies.

scv-dashboard was called scv-hello before its first release. On a machine that had scv-hello, install scv-dashboard once from a shell, then run `/reload-plugins`:

```
claude plugin install scv-dashboard@scv-mods
```

That command refreshes the marketplace before it looks the mod up, so it works on a machine whose copy of the marketplace still lists scv-hello.

The marketplace keeps a `renames` entry from the old name to the new one: once the marketplace is refreshed, Claude Code switches the setting to scv-dashboard and drops the scv-hello install by itself, so there is nothing to uninstall.

With SCV 0.70.0, `/scv:mods-install` lists only what the machine's copy of the marketplace already holds and does not refresh it first, so on such a machine it shows no mod to install, and `/scv:mods` stops on scv-hello with "not found".

## Releasing

Work goes on a feature branch and reaches `main`, which the marketplace serves, through a pull request. A release is cut on `main` with one command, `scripts/release.sh <mod> <version> --push`, and [docs/RELEASING.md](docs/RELEASING.md) has the steps.
