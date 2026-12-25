import { expect, test } from 'claude-code/testing'

import {
  WHEEL_SOURCE_LIMIT,
  proofStepOf,
  reviewBoxSource,
  reviewHeightOf,
  reviewNodeTop,
  reviewPaint,
  PROOF_PICTURE_BYTES,
  isBoxPicture,
  photoOpeners,
  proofPictureOf,
  proofPicturesWithin,
  stepBoxHeight,
  stepBoxLean,
  stepBoxPlain,
  stepBoxRows,
  stepBoxSource,
  stepBoxTries,
  stepCardLines,
  stepFrameOf,
  wheelBoxFit,
  wheelPictureFit,
  wheelRoomOf,
  wrapToCells,
} from './model'
import type { StepBoxStep, StepCardInput, StepCardLine, StepCardLook } from './model'
import type { Stage } from '../types'

// The wheel box: a long step flow (or review picture) drawn as one picture of a fixed height that scrolls inside
// itself. These are its pure parts — what the pane draws with them is tested with the pane.

const cellsOf = (line: string) => [...line].reduce((sum, letter) => sum + (/[가-힣]/.test(letter) ? 2 : 1), 0)
const line = (text: string, look: StepCardLook = 'text'): StepCardLine => ({ text, look })
const NO_RECORD = '기록 없음 — Claude가 이 세션에서 단계 시작을 알린 뒤의 작업만 셉니다'

// Four steps with the lines of their cards as the pane hands them over: what the step does, its note, its proof
// files — and, after the proof pictures, what it did.
const STEPS: StepBoxStep[] = [
  {
    name: '틀을 만든다',
    shown: 'done',
    word: '끝남',
    look: '',
    state: '끝남',
    card: [line('하는 일', 'head'), line('• wheelRoomOf'), line('• wrapToCells'), line(''), line('증거', 'head'), line('▸ evidence/a.png'), line('▸ evidence/b.png')],
    cardAfter: [line(''), line('이 단계에서 한 일', 'head'), line('기록 없음', 'dim')],
  },
  {
    name: '줄들을 그림 글로 만든다 휠과 누르면 펼침과 시작 자리까지',
    shown: 'doing',
    word: '진행 중  ◀ 지금 여기',
    look: '',
    state: '진행 중',
    card: [line('하는 일', 'head'), line('• stepBoxSource'), line(''), line('메모', 'head'), line('그림 글 만드는 중')],
  },
  { name: '화면을 본다 <b> & 확인', shown: 'review', word: '확인 기다림', look: '볼 것: 상자의 높이', state: '확인 기다림', card: [line('하는 일', 'head'), line('순수함수 없음'), line('    화면을 본다', 'dim')] },
  { name: '실제 창에서 본다', shown: 'waiting', word: '기다림', look: '', state: '기다림', card: [line('하는 일', 'head'), line('순수함수 없음'), line('    실제 창에서 본다', 'dim')] },
]

test('wheel T1 상자 높이는 창의 보이는 줄 수의 절반이다 — 가장 작게는 여섯 줄', () => {
  expect([60, 31, 4, 0].map(wheelRoomOf)).toEqual([600, 300, 120, 120])
})

test('wheel T2 긴 글을 칸 수에 맞춰 나눈다 — 낱말 사이에서 먼저, 띄어쓰기가 없으면 글자에서', () => {
  const hangul = '가나다라마바사아자차카타파하거너더러머버'
  expect(wrapToCells(hangul, 10)).toEqual(['가나다라마', '바사아자차', '카타파하거', '너더러머버'])
  expect(wrapToCells('one two three four', 9)).toEqual(['one two', 'three', 'four'])
  expect(wrapToCells('3. 휠 상자의 그림 글을 만든다 — stepBoxSource', 20)).toEqual(['3. 휠 상자의 그림', '글을 만든다 —', 'stepBoxSource'])
  expect(wrapToCells('abcdefghijklmnopqrstuvwxyz', 10)).toEqual(['abcdefghij', 'klmnopqrst', 'uvwxyz'])
  expect(wrapToCells('', 10)).toEqual([''])
  // a width too small to hold anything still ends: one letter a line at least
  expect(wrapToCells('가나', 1)).toEqual(['가', '나'])
  const cases: [string, number][] = [[hangul, 10], ['one two three four', 9], ['3. 휠 상자의 그림 글을 만든다 — stepBoxSource', 20], ['섞인 mixed 글 with 낱말들 and words', 12]]
  for (const [said, cells] of cases) {
    const lines = wrapToCells(said, cells)
    expect(lines.filter(one => cellsOf(one) > cells)).toEqual([])
    expect(lines.join('').replace(/ /g, '')).toBe(said.replace(/ /g, ''))
  }
})

test('wheel T3 단계를 상자의 줄로 바꾼다 — 번호 · 이름 줄들 · 상태 글 · 단계 칸의 제목과 줄들, 높이는 줄 높이의 합', () => {
  const rows = stepBoxRows(STEPS, 40)
  expect(rows).toHaveLength(4)
  expect(rows.map(row => row.step)).toEqual([1, 2, 3, 4])
  expect(rows.map(row => row.tone)).toEqual(['done', 'doing', 'review', 'waiting'])
  expect(rows[0]?.lines).toEqual(['1. 틀을 만든다'])
  // a long name is cut into lines that fit the width
  expect(rows[1]?.lines).toEqual(['2. 줄들을 그림 글로 만든다 휠과 누르면', '펼침과 시작 자리까지'])
  expect(rows.map(row => row.word)).toEqual(['끝남', '진행 중  ◀ 지금 여기', '확인 기다림', '기다림'])
  expect(rows.map(row => row.look)).toEqual([[], [], ['볼 것: 상자의 높이'], []])
  // the step's card: its title (number, name and state), then the card's lines as they were handed over — the lines
  // above the proof pictures first, then the lines under them. Every line keeps its look.
  expect(rows[0]?.title).toEqual(['1. 틀을 만든다 — 끝남'])
  expect(rows[1]?.title).toEqual(wrapToCells('2. 줄들을 그림 글로 만든다 휠과 누르면 펼침과 시작 자리까지 — 진행 중', 38))
  expect(rows[1]?.title.length).toBe(2)
  expect(rows[0]?.detail).toEqual([...(STEPS[0]?.card ?? []), ...(STEPS[0]?.cardAfter ?? [])])
  expect(rows[0]?.picturesAt).toBe(7)
  expect(rows[1]?.detail).toEqual([line('하는 일', 'head'), line('• stepBoxSource'), line(''), line('메모', 'head'), line('그림 글 만드는 중')])
  expect(rows[3]?.detail).toEqual([line('하는 일', 'head'), line('순수함수 없음'), line('    실제 창에서 본다', 'dim')])
  // how tall the card's content is: a line is 20 px, 12 px around
  expect(rows.map(row => row.detailPx)).toEqual(rows.map(row => (row.title.length + row.detail.length) * 20 + 12))
  expect(rows[0]?.detailPx).toBe(232)
  // the line to the next step takes the colour of the step it leaves: each row knows its neighbours
  expect(rows.map(row => [row.prev, row.next])).toEqual([[null, 'doing'], ['done', 'review'], ['doing', 'waiting'], ['review', null]])
  // one name line and a state line: 44. One more line (a second name line, a line of what to look at): 64.
  expect(rows.map(row => row.height)).toEqual([44, 64, 64, 44])
  expect(stepBoxHeight(rows)).toBe(216)
  // a step with no card lines has a card with its title only
  expect(stepBoxRows([{ name: '이름', shown: 'waiting', word: '기다림', look: '', state: '기다림' }], 40)[0]?.detail).toEqual([])
  expect(stepBoxRows([], 40)).toEqual([])
})

test('wheel T3b 단계 칸의 긴 줄 — 칸의 너비에 맞춰 나뉘고, 나뉜 줄마다 들여쓰기와 모양이 남는다. 줄은 목록의 높이를 바꾸지 않는다', () => {
  const long: StepBoxStep = { ...(STEPS[0] as StepBoxStep), card: [line('하는 일', 'head'), line('• wheelRoomOf'), line('    창의 줄 수로 상자의 높이를 정하고 가장 작게는 여섯 줄로 둔다', 'dim')], cardAfter: [] }
  const [row] = stepBoxRows([long], 40)
  expect(row?.detail).toEqual([line('하는 일', 'head'), line('• wheelRoomOf'), line('    창의 줄 수로 상자의 높이를 정하고', 'dim'), line('    가장 작게는 여섯 줄로 둔다', 'dim')])
  // the row itself is no taller: these lines stand in the card under the list
  expect(row?.height).toBe(44)
  expect(row?.detailPx).toBe((1 + 4) * 20 + 12)
  const source = stepBoxSource(stepBoxRows([long, ...STEPS.slice(1)], 40), { startAt: null, room: 120, card: 80, isMoving: false })
  // the indent is drawn (the card's text keeps its spaces) and the look is the line's class
  expect(source).toContain('<text class="k-dim" x="12" y="78">    창의 줄 수로 상자의 높이를 정하고</text><text class="k-dim" x="12" y="98">    가장 작게는 여섯 줄로 둔다</text>')
  expect(source).toContain('white-space:pre')
  // a pressed row pushes no row: the list keeps its height
  expect(source).not.toMatch(/~\.row\{transform/)
})

test('wheel T4 그림 글 — 스스로 도는 문서 · 창 안에서 도는 목록 · 목록 창 아래의 단계 칸 · 줄을 누르면 그 칸이 그 단계로 · 시작 자리 · 진행 중의 움직임, 앱이 지우는 것은 없다', () => {
  const rows = stepBoxRows(STEPS, 40)
  const source = stepBoxSource(rows, { startAt: 2, room: 120, card: 80, isMoving: true })
  // its words follow the app's own text colour, not only the system's choice
  expect(source.slice(source.indexOf('@supports'))).toContain('{fill:rgb(from currentColor ')
  // (1) the frame's own document scrolls. It is taller than the picture (the list's window, a gap, the card: 208)
  // by what the list (216) has more than its window — the window's height is one value (--w).
  // The picture itself is held to the frame: the document scrolls under it
  expect(source).toContain('overflow-y:auto!important')
  expect(source).toContain('body{height:calc(208px + max(0px,216px - var(--w)))!important}')
  expect(source).toContain('body>svg{position:fixed!important;left:0!important;top:0!important;width:100%!important;height:208px!important}')
  expect(source.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="208"><style>')).toBe(true)
  // (2) the list rolls inside its window: its rows move up as far as the document has scrolled
  expect(source).toContain('</style><clipPath id="lw"><rect x="0" y="0" width="100%" height="120"/></clipPath><g clip-path="url(#lw)"><g id="all">')
  expect(source).toContain('#lw>rect{height:var(--w)}')
  expect(source).toContain('#all{animation:roll linear both;animation-timeline:scroll(root)}')
  expect(source).toContain('@keyframes roll{to{transform:translateY(min(0px,var(--w) - 216px))}}')
  // the window has one height; the whole height of what the shown card says is set by that card: the step work
  // stands at first, then the pressed row's
  expect(source).toContain('html{timeline-scope:--cd;--w:120px;--c:160px}')
  expect(source).toContain('html:has(#c1.on){--c:240px}html:has(#c2.on){--c:160px}html:has(#c3.on){--c:120px}html:has(#c4.on){--c:100px}')
  // (3) one press rule a row: a press marks the row, a press anywhere in the list takes the mark off. A pressed row
  // opens nothing inside the list and pushes no row
  expect((source.match(/ to="row( now)? open" /g) ?? []).length).toBe(4)
  for (const row of rows) expect(source).toContain(`begin="r${row.step}.click" end="all.click"`)
  expect(source).not.toContain('class="detail"')
  expect(source).not.toMatch(/~\.row\{transform/)
  expect(source).not.toMatch(/body>svg:has\(/)
  // (4) the card: one for each step. A press on a row shows that step's card; with no row pressed the card is the
  // step work stands at
  expect((source.match(/<g class="cd[^"]*" id="c\d+">/g) ?? []).length).toBe(4)
  for (const row of rows) expect(source).toMatch(new RegExp(`<g class="cd[^"]*" id="c${row.step}"><set attributeName="class" to="cd[^"]* on" begin="r${row.step}\\.click" end="all\\.click"/>`))
  expect(source).toContain('<g class="cd now" id="c2">')
  expect(source).toContain('<g class="row now" id="r2">')
  expect((source.match(/class="(cd|row) now"/g) ?? []).length).toBe(2)
  expect(source).toContain('#card>.cd{display:none}#card>.on,#card:not(:has(>.on))>.now{display:inline}')
  // the card says the step's title and lines, each line with its look
  expect(source).toContain('>2. 줄들을 그림 글로 만든다 휠과 누르면<')
  expect(source).toContain('<text class="k-head" x="12" y="58">하는 일</text>')
  expect(source).toContain('<text class="k-text" x="12" y="78">• stepBoxSource</text>')
  expect(source).toContain('<text class="k-head" x="12" y="118">메모</text>')
  expect(source).toContain('>그림 글 만드는 중<')
  // (5) the document starts where the step in progress is: one row of what came before stays in view
  expect(source).toContain('scroll-initial-target:nearest')
  expect(source).toContain('top:0px;')
  expect(stepBoxSource(rows, { startAt: 3, room: 160, card: 80, isMoving: true })).toContain('top:44px;')
  // a window too small for the row before and the step together (64 + 64 over 120): the document starts at the
  // step itself — here as far as the list rolls (96) — so the step is not cut at the window's end
  expect(stepBoxSource(rows, { startAt: 3, room: 120, card: 80, isMoving: true })).toContain('top:96px;')
  const top = stepBoxSource(rows, { startAt: null, room: 120, card: 80, isMoving: true })
  expect(top).not.toContain('scroll-initial-target')
  // with no step to start at, the card is the first step's
  expect(top).toContain('<g class="cd now" id="c1">')
  // (6) the step in progress moves
  expect(source).toContain('animation:spread')
  // nothing the app takes out of a picture, and a name's own marks are written as text
  for (const gone of ['<script', '<foreignObject', '<image', '<a ', 'href=', 'javascript:']) expect(source).not.toContain(gone)
  expect(source.match(/\son[a-z]+=/g)).toBeNull()
  expect(source).toContain('3. 화면을 본다 &lt;b&gt; &amp; 확인')
  expect(source).not.toContain('<b>')
  expect(source.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
  expect(source.length).toBeLessThan(WHEEL_SOURCE_LIMIT)
})

test('wheel T35 단계 칸은 목록 창의 아래에 선다 — 어느 단계의 칸도 창의 끝과 틈(8) 뒤의 같은 자리에서 시작해 그림의 끝에서 끝나고, 목록 창 안에는 칸의 글이 없다', () => {
  const rows = stepBoxRows(STEPS, 40)
  // the cards say 240 · 160 · 120 · 100 with their edges' room: each stands in the one room (160) at the one place
  for (const room of [120, 300, 420]) {
    const source = stepBoxSource(rows, { startAt: 2, room, card: 160, isMoving: false })
    const top = room + 8
    expect(source.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${top + 160}">`)).toBe(true)
    expect(source).toContain(`html{timeline-scope:--cd;--w:${room}px;`)
    for (const row of rows) {
      // the card's edge and the window of its lines begin under the list's window and end where the picture ends
      expect(source).toMatch(new RegExp(`id="c${row.step}"><set [^>]*/><rect class="bg" rx="8" y="${top}\\.5" height="159" [^>]*/><svg class="vp" x="0" y="${top + 4}" height="152"><g class="in">`))
    }
    expect((source.match(/<rect class="bg" /g) ?? []).length).toBe(4)
    // the window holds the rows only: the cards come after it closes, and no card line is inside it
    const windowText = source.slice(source.indexOf('<g clip-path="url(#lw)">'), source.indexOf('<g id="card">'))
    expect(windowText).toContain('<g class="row now" id="r2">')
    expect(windowText).not.toContain('class="cd')
    expect(windowText).not.toContain('하는 일')
    expect(source.indexOf('<g id="card">')).toBeGreaterThan(source.indexOf('<g id="all">'))
  }
  // a row can be pressed for every step, and each press has the card it shows
  const source = stepBoxSource(rows, { startAt: 2, room: 120, card: 160, isMoving: false })
  for (const row of rows) {
    expect(source).toContain(`<g class="row${row.step === 2 ? ' now' : ''}" id="r${row.step}"><rect class="hit" `)
    expect(source).toContain(` on" begin="r${row.step}.click" end="all.click"/>`)
  }
  // with no room for a card the picture is the list alone
  const bare = stepBoxSource(rows, { startAt: 2, room: 120, card: 0, isMoving: false })
  expect(bare).toContain('<g id="card"></g>')
  expect(bare).toContain('body{height:calc(120px + max(0px,216px - 120px))!important}')
  expect(bare).toContain('width:100%!important;height:120px!important}')
  expect(bare).toContain('@keyframes roll{to{transform:translateY(min(0px,120px - 216px))}}')
  for (const gone of ['body::after', '--w', '--c', 'timeline-scope']) expect(bare).not.toContain(gone)
})

// Rows with only what the frame reads: each card's content height, and the list's height on the first row.
const sized = (cards: readonly number[], list: number) => cards.map((detailPx, i) => ({ detailPx, height: i === 0 ? list : 0 }))

test('wheel T25 그림의 높이 — 그림은 창의 보이는 줄의 2/3 까지(가장 작게는 열두 줄). 칸의 자리는 그 줄 수의 1/3 이고(가장 긴 칸까지만), 목록 창은 그 나머지다', () => {
  expect([
    // 42 lines: the picture has 28 lines (560), a card's room 9 of them (180), the list's window the rest (372)
    stepFrameOf(42, sized([492, 92], 900)),
    stepFrameOf(42, sized([192, 92], 900)),
    // no card is longer than 100: the room is that tall, and the window has the rest of 40 lines
    stepFrameOf(60, sized([92], 2000)),
    stepFrameOf(30, sized([992, 60], 400)),
    stepFrameOf(4, sized([2], 500)),
    stepFrameOf(0, []),
    stepFrameOf(Number.NaN, sized([92], 500)),
  ]).toEqual([
    { room: 560, list: 372, card: 180 },
    { room: 560, list: 372, card: 180 },
    { room: 800, list: 692, card: 100 },
    { room: 400, list: 272, card: 120 },
    { room: 240, list: 192, card: 40 },
    { room: 68, list: 20, card: 40 },
    { room: 240, list: 152, card: 80 },
  ])
})

test('wheel T41 그림에 칸도 목록도 아닌 자리가 없다 — 목록 창과 틈과 칸의 자리가 그림을 다 채우고, 목록은 제 창보다 짧지 않다', () => {
  // a list shorter than what the card's room leaves: the window is as tall as the list, and the picture shorter
  expect(stepFrameOf(30, sized([992, 60], 200))).toEqual({ room: 328, list: 200, card: 120 })
  const more = Array.from({ length: 30 }, (_, i) => line(`    fn${i} 쓰임 ${i}`, 'dim'))
  const many = Array.from({ length: 12 }, (_, i) => ({ ...(STEPS[i % 4] as StepBoxStep), ...(i === 5 ? { card: [...(STEPS[0]?.card ?? []), ...more] } : {}) }))
  for (const steps of [STEPS, many]) {
    const rows = stepBoxRows(steps, 40)
    const total = stepBoxHeight(rows)
    for (const bodyRows of [12, 30, 42, 60]) {
      const frame = stepFrameOf(bodyRows, rows)
      // the picture is never taller than two thirds of the pane's lines (twelve lines at least)
      expect(frame.room).toBeLessThanOrEqual(Math.max(12, Math.floor((bodyRows * 2) / 3)) * 20)
      expect(frame.room).toBe(frame.list + 8 + frame.card)
      // the list has rows for all of its window
      expect(total).toBeGreaterThanOrEqual(frame.list)
      const source = stepBoxSource(rows, { startAt: 2, room: frame.list, card: frame.card, isMoving: false })
      expect(source.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${frame.room}">`)).toBe(true)
      expect(source).toContain(`</style><clipPath id="lw"><rect x="0" y="0" width="100%" height="${frame.list}"/></clipPath>`)
      // the window, the gap and the card's room are the whole picture, whichever card shows
      for (const row of rows) expect(source).toMatch(new RegExp(`id="c${row.step}"><set [^>]*/><rect class="bg" rx="8" y="${frame.list + 8}\\.5" height="${frame.card - 1}" `))
    }
  }
})

test('wheel T46 그림을 나누는 법 — 칸의 자리는 그림 줄 수의 1/3(가장 긴 칸까지만)이고, 목록 창은 그 나머지다(목록 전체까지만)', () => {
  // 45 lines: the picture has 30 lines (600); a card's room is 10 of them (200), the list's window is the rest
  expect(stepFrameOf(45, sized([72, 792], 2000))).toEqual({ room: 600, list: 392, card: 200 })
  // every card is short: the room is as tall as the tallest card, and the window has what that leaves
  expect(stepFrameOf(45, sized([52, 52], 2000))).toEqual({ room: 600, list: 532, card: 60 })
  // a list shorter than what is left: the window is as tall as the list
  expect(stepFrameOf(45, sized([792], 300))).toEqual({ room: 508, list: 300, card: 200 })
})

test('wheel T47 칸은 늘 같은 자리에 선다 — 어느 단계의 칸이든 테두리의 위쪽과 높이가 같고, 목록 창의 높이는 누른 단계에 따라 바뀌지 않는다', () => {
  const more = Array.from({ length: 30 }, (_, i) => line(`    fn${i} 쓰임 ${i}`, 'dim'))
  const rows = stepBoxRows([{ ...(STEPS[0] as StepBoxStep), card: [...(STEPS[0]?.card ?? []), ...more] }, ...STEPS.slice(1)], 40)
  for (const bodyRows of [12, 30, 45, 60]) {
    const frame = stepFrameOf(bodyRows, rows)
    // the card that shows first: a long one (step 1), a short one (step 4)
    const sources = [1, 4].map(startAt => stepBoxSource(rows, { startAt, room: frame.list, card: frame.card, isMoving: false }))
    for (const source of sources) {
      // every card's edge has the same top and the same height: the whole of the card's room, under the window
      const edges = [...source.matchAll(/id="c\d+"><set [^>]*\/><rect class="bg" rx="8" y="([\d.]+)" height="(\d+)" /g)].map(found => `${found[1]} ${found[2]}`)
      expect(edges.length).toBe(rows.length)
      expect([...new Set(edges)]).toEqual([`${frame.list + 8}.5 ${frame.card - 1}`])
      // the window has one height and the list's bar one length: set once, never by the pressed step
      expect((source.match(/--w:/g) ?? []).length).toBe(1)
      expect(source).toContain(`--w:${frame.list}px`)
      expect((source.match(/--t:/g) ?? []).length).toBe(1)
      // what a step still sets is how much its card says — how far a wheel turns it inside the room
      for (const row of rows) expect(source).toContain(`html:has(#c${row.step}.on){--c:${row.detailPx + 8}px}`)
    }
  }
})

test('wheel T26 단계 칸의 크기 — 테두리는 칸의 자리 전체를 두르고, 글은 그 자리만큼 높은 창 안에 선다', () => {
  const more = Array.from({ length: 9 }, (_, i) => line(`    fn${i} 쓰임 ${i}`, 'dim'))
  const rows = stepBoxRows([{ ...(STEPS[0] as StepBoxStep), card: [...(STEPS[0]?.card ?? []), ...more] }, ...STEPS.slice(1)], 40)
  // step 1 says 19 lines and its title (412 px, 420 with its edge's room): more than the card's room here
  expect(rows[0]?.detailPx).toBe(412)
  const frame = stepFrameOf(40, rows)
  expect(frame).toEqual({ room: 384, list: 216, card: 160 })
  const source = stepBoxSource(rows, { startAt: 2, room: frame.list, card: frame.card, isMoving: false })
  // a card longer than the room, one as long as the room and a shorter one (420 · 160 · 100): the same edge and the
  // same window for the lines, under the list's window — a shorter card does not stand lower
  expect(rows[1]?.detailPx).toBe(152)
  expect(rows[3]?.detailPx).toBe(92)
  for (const step of [1, 2, 4]) {
    expect(source).toMatch(new RegExp(`id="c${step}">.*?<rect class="bg" rx="8" y="224\\.5" height="159" stroke="[^"]+"/><svg class="vp" x="0" y="228" height="152"><g class="in">`))
  }
  expect(source).toContain('html{timeline-scope:--cd;--w:216px;--c:160px}')
  expect(source).toContain('html:has(#c1.on){--c:420px}')
  expect(source).toContain('html:has(#c4.on){--c:100px}')
})

test('wheel T39 단계 칸은 누르는 것이 아니다 — 칸을 크게 · 작게 하는 누름 규칙도 안내 글도 없고, 누름 규칙은 줄의 것뿐이다', () => {
  const more = Array.from({ length: 30 }, (_, i) => line(`    fn${i} 쓰임 ${i}`, 'dim'))
  const rows = stepBoxRows([{ ...(STEPS[0] as StepBoxStep), card: [...(STEPS[0]?.card ?? []), ...more] }, ...STEPS.slice(1)], 40)
  for (const bodyRows of [12, 42, 60]) {
    const frame = stepFrameOf(bodyRows, rows)
    const source = stepBoxSource(rows, { startAt: 2, room: frame.list, card: frame.card, isMoving: false })
    // the press rules: one that marks the row and one that shows its card, for each step — and no other
    expect((source.match(/<set /g) ?? []).length).toBe(rows.length * 2)
    expect((source.match(/ begin="r\d+\.click" end="all\.click"\/>/g) ?? []).length).toBe(rows.length * 2)
    // nothing of the card is pressed: no press place, no word that asks for a press, no large card
    for (const gone of ['누르면 크게', '누르면 작게', '▾', '▴', 'class="mo"', 'class="le"', 'class="ht"', ' big', '.big', ' cut', '.cut', 'class="sz"']) expect(source).not.toContain(gone)
    expect(source).not.toMatch(/#card[^{}]*\{[^{}]*cursor:pointer/)
    // the list is never put away
    expect(source).not.toContain('>.lw{display:none}')
  }
})

test('wheel T40 휠은 제 자리의 것만 움직인다 — 목록 위의 휠은 목록의 줄을, 자리보다 긴 칸 위의 휠은 그 칸의 글을. 그림은 틀에 붙박여 있어 칸의 테두리와 목록 창은 휠로 움직이지 않는다', () => {
  const more = Array.from({ length: 30 }, (_, i) => line(`    fn${i} 쓰임 ${i}`, 'dim'))
  const rows = stepBoxRows([{ ...(STEPS[0] as StepBoxStep), card: [...(STEPS[0]?.card ?? []), ...more] }, ...STEPS.slice(1)], 40)
  for (const bodyRows of [12, 42, 60]) {
    const frame = stepFrameOf(bodyRows, rows)
    for (const isMoving of [true, false]) {
      const source = stepBoxSource(rows, { startAt: 2, room: frame.list, card: frame.card, isMoving })
      const rules = source.slice(source.indexOf('<style>') + 7, source.indexOf('</style>'))
      // three moves tied to a wheel, each to its own scroll: the list's rows and the list's bar to the document's, a
      // card's lines to the scroll of the place laid over the card
      expect((rules.match(/animation-timeline/g) ?? []).length).toBe(3)
      expect(rules).toContain('#all{animation:roll linear both;animation-timeline:scroll(root)}')
      expect(rules).toContain('#card>.cd>.vp>.in{animation:turn linear both;animation-timeline:--cd}')
      expect(rules).toContain(`@keyframes turn{to{transform:translateY(min(0px,${frame.room - 8}px - var(--w) - var(--c)))}}`)
      // that place: over the card's room, as tall as the room, with the card's whole height to scroll through. It
      // has a scroll only when the card is longer than its room
      expect(rules).toContain(
        `body::after{content:"x";color:transparent;font-size:1px;user-select:none;position:fixed;left:0;top:calc(var(--w) + 8px);width:100%;height:calc(${frame.room - 8}px - var(--w));line-height:var(--c);overflow-x:hidden;overflow-y:auto;scrollbar-width:thin;scroll-timeline:--cd block}`,
      )
      // a press on a row puts that place away for the time of the press: the next card begins at its top
      expect(rules).toContain('html:has(#all>.row:active) body::after{display:none}')
      // the picture does not scroll with its document: it is held to the frame, as tall as the frame
      expect(rules).toContain(`body>svg{position:fixed!important;left:0!important;top:0!important;width:100%!important;height:${frame.room}px!important}`)
      // nothing moves a part back into place: no such part, no such rule, no move downwards
      for (const gone of ['id="pin"', '#pin', 'keyframes pin']) expect(source).not.toContain(gone)
      // (the list's bar is the one part that goes down as the list goes up)
      expect(rules.replace(/@keyframes bar\{[^{}]*\{[^{}]*\}\}/, '')).not.toMatch(/translateY\((?!min\(0px,)/)
      expect(rules).not.toMatch(/(#card>\.cd|#card>\.cd>\.vp|#card>\.cd>\.bg|#lw>rect|body>svg)\{[^{}]*(animation|transform)/)
      // the list's window and the card are the picture's own parts, side by side
      expect(source).toMatch(/<\/style><clipPath id="lw"><rect [^>]*\/><\/clipPath><g clip-path="url\(#lw\)"><g id="all">/)
      expect(source).toContain('</g></g><g id="card">')
    }
  }
})

const CARD_LOCK = 'html:has(body:hover):not(:has(svg:hover)){overflow-y:hidden!important}'

test('wheel T42 칸은 목록과 다른 스크롤 구역이다 — 포인터가 칸 자리 위에 있으면 문서가 구르지 않는다는 규칙이 칸이 있는 그림에 늘 하나 있고, 어느 단계의 칸이 보이는지를 따지지 않는다', () => {
  const countOf = (source: string, part: string) => source.split(part).length - 1
  // every card fits its room (steps 3 and 4: 120 and 100 at most): the rule is there all the same — a wheel over
  // such a card moves nothing in the picture and goes on to the pane, never to the list
  const short = stepBoxRows(STEPS.slice(2), 40)
  for (const startAt of [null, 1, 2]) {
    const source = stepBoxSource(short, { startAt, room: 120, card: 120, isMoving: false })
    expect(countOf(source, CARD_LOCK)).toBe(1)
    expect(countOf(source, 'overflow-y:hidden')).toBe(1)
    expect(countOf(source, 'scrollbar-gutter')).toBe(0)
    expect(source).not.toContain('html:is(')
  }
  // a card longer than its room (step 1 says more than 180): the same one rule, with no step named in it —
  // the wheel there turns the card's lines by the scroll of the place laid over the card
  const more = Array.from({ length: 30 }, (_, i) => line(`    fn${i} 쓰임 ${i}`, 'dim'))
  const long = stepBoxRows([{ ...(STEPS[0] as StepBoxStep), card: [...(STEPS[0]?.card ?? []), ...more] }, ...STEPS.slice(1)], 40)
  const frame = stepFrameOf(42, long)
  expect(frame.card).toBe(180)
  const ruleOf = (startAt: number) => /html:has\(body:hover\)[^{}]*\{overflow-y:hidden!important\}/.exec(stepBoxSource(long, { startAt, room: frame.list, card: frame.card, isMoving: false }))?.[0]
  expect(ruleOf(2)).toBe(CARD_LOCK)
  expect(ruleOf(3)).toBe(CARD_LOCK)
  for (const startAt of [2, 3]) {
    const source = stepBoxSource(long, { startAt, room: frame.list, card: frame.card, isMoving: false })
    expect(countOf(source, 'overflow-y:hidden')).toBe(1)
    expect(countOf(source, 'animation-timeline')).toBe(3)
    expect(source).not.toContain('html:is(')
  }
  // a box with no card (the list alone): no such rule, no place laid over a card, no room kept for a scroll bar
  for (const rows of [short, long]) {
    const bare = stepBoxSource(rows, { startAt: 2, room: 120, card: 0, isMoving: false })
    for (const gone of ['overflow-y:hidden', 'body::after', 'scrollbar-gutter', 'body:hover']) expect(bare).not.toContain(gone)
  }
})

test('wheel T43 목록의 스크롤 막대는 목록 창 옆에만 있다 — 문서의 막대는 숨기고, 목록이 구른 만큼 내려가는 막대를 목록 창의 오른쪽에 그린다. 막대는 칸 옆까지 내려오지 않는다', () => {
  const more = Array.from({ length: 30 }, (_, i) => line(`    fn${i} 쓰임 ${i}`, 'dim'))
  const rows = stepBoxRows(Array.from({ length: 12 }, (_, i) => ({ ...(STEPS[i % 4] as StepBoxStep), ...(i === 5 ? { card: [...(STEPS[0]?.card ?? []), ...more] } : {}) })), 40)
  const total = stepBoxHeight(rows)
  for (const bodyRows of [12, 42]) {
    const frame = stepFrameOf(bodyRows, rows)
    expect(total).toBeGreaterThan(frame.list)
    const source = stepBoxSource(rows, { startAt: 2, room: frame.list, card: frame.card, isMoving: false })
    // the document's own bar runs the whole picture, the card's side too: it is not shown
    expect(source).toContain('html{scrollbar-width:none}')
    // the drawn bar: one part at the window's right edge, from the window's top, that takes no press
    expect(source.split('<rect id="bar"').length - 1).toBe(1)
    expect(source).toContain('<g transform="translate(-6 0)"><rect id="bar" x="100%" y="0" width="4" rx="2"/></g></svg>')
    expect(source).toContain('#bar{height:var(--t);fill:#8b949e;fill-opacity:.5;pointer-events:none;animation:bar linear both;animation-timeline:scroll(root)}')
    // it goes down by what the window has more than the bar while the list goes through its whole scroll: its end
    // never passes the window's end
    expect(source).toContain('@keyframes bar{to{transform:translateY(calc(var(--w) - var(--t)))}}')
    // its length: the window's share of the list (24 at least) — one length, as the window has one height
    // whichever card shows
    expect(source).not.toMatch(/html:has\(#c\d+\.on\)\{--t:/)
    expect(source).toContain(`html{scrollbar-width:none}html{--t:${Math.min(frame.list, Math.max(24, Math.round((frame.list * frame.list) / total)))}px}`)
  }
  // a box with no card: the list is the whole picture and the document's own bar stays
  const bare = stepBoxSource(rows, { startAt: 2, room: 120, card: 0, isMoving: false })
  for (const gone of ['id="bar"', '#bar', '--t:', 'scrollbar-width:none']) expect(bare).not.toContain(gone)
})

test('wheel T5 같은 값이면 글자까지 같은 그림 글이고, 값이 바뀌면 다른 글이다 — 움직임을 끄면 움직임 꾸밈이 없다', () => {
  const draw = (steps: readonly StepBoxStep[], isMoving = true) => stepBoxSource(stepBoxRows(steps, 40), { startAt: 2, room: 120, card: 80, isMoving })
  expect(draw(STEPS)).toBe(draw(STEPS.map(step => ({ ...step, card: (step.card ?? []).map(one => ({ ...one })) }))))
  expect(draw(STEPS.map((step, i) => (i === 3 ? { ...step, shown: 'doing' as const } : step)))).not.toBe(draw(STEPS))
  const still = draw(STEPS, false)
  expect(still).not.toContain('animation:spread')
  expect(still).not.toBe(draw(STEPS))
})

const USED = [{ name: 'wrapToCells', detail: '긴 글을 칸 수에 맞춰 나눈다' }]
const FULL: StepCardInput = {
  builds: [
    { name: 'stepBoxRows', kind: '순수', role: '단계를 상자의 줄로 바꾼다 — 번호와 이름을 줄로 자른다' },
    { name: 'stepBoxHeight', kind: '', role: '' },
  ],
  fallback: '틀을 만든다',
  note: '그림 글 만드는 중',
  proof: { files: ['evidence/a.png', 'evidence/b.svg'], note: '화면 두 장', isMissing: false, output: '\n  647 pass\n0 fail' },
  done: {
    made: [
      { name: 'stepBoxRows', detail: '단계를 상자의 줄로 바꾼다' },
      { name: 'stepBoxHeight', detail: '' },
    ],
    used: USED,
  },
}
const extra = (text: string, look: StepCardLook = 'text'): StepCardLine => ({ text, look, isExtra: true })

test('wheel T21 단계 칸의 줄 — 하는 일(함수마다 한 줄과 그 쓰임) · 메모 · 증거(파일) · 증거의 말 · 이 단계에서 한 일(새로 만듦과 가져다 씀이 따로, 빈 목록은 없음)', () => {
  const full = stepCardLines(FULL)
  // above the proof pictures: what the step does, its note, its proof files
  expect(full.before).toEqual([
    line('하는 일', 'head'),
    line('• stepBoxRows (순수)'),
    extra('    단계를 상자의 줄로 바꾼다', 'dim'),
    line('• stepBoxHeight'),
    line(''),
    line('메모', 'head'),
    line('그림 글 만드는 중'),
    line(''),
    line('증거', 'head'),
    line('▸ evidence/a.png'),
    line('▸ evidence/b.svg'),
  ])
  // under them: what the proof says, the first line of its output, then the two lists — each under its own title
  expect(full.after).toEqual([
    line('화면 두 장'),
    extra('647 pass', 'dim'),
    extra(''),
    extra('이 단계에서 한 일', 'head'),
    extra('새로 만듦 2', 'made'),
    extra('  • stepBoxRows'),
    extra('      단계를 상자의 줄로 바꾼다', 'dim'),
    extra('  • stepBoxHeight'),
    extra('가져다 씀 1', 'used'),
    extra('  • wrapToCells'),
    extra('      긴 글을 칸 수에 맞춰 나눈다', 'dim'),
  ])
  // a step that names no function says what it does; one not finished has no proof part; nothing recorded says so
  const bare = stepCardLines({ builds: [], fallback: '실제 창에서 본다', note: '', proof: null, done: null })
  expect(bare.before).toEqual([line('하는 일', 'head'), line('순수함수 없음'), line('    실제 창에서 본다', 'dim')])
  expect(bare.after).toEqual([line(''), line('이 단계에서 한 일', 'head'), line(NO_RECORD, 'dim')])
  expect(stepCardLines({ ...FULL, done: { made: [], used: [] } }).after.slice(-1)).toEqual([line(NO_RECORD, 'dim')])
  // a step not finished says nothing of what it did: its lists grow while it runs, and a text that changes would
  // open the picture again at its start
  expect(stepCardLines({ builds: [], fallback: '실제 창에서 본다', note: '', proof: null, done: 'later' }).after).toEqual([])
  expect(stepCardLines({ ...FULL, done: 'later' }).after).toEqual([line('화면 두 장'), extra('647 pass', 'dim')])
  // a list with nothing says so; a step finished without proof says it as a warning
  const odd = stepCardLines({ ...FULL, proof: { files: [], note: '증거 없이 끝남', isMissing: true, output: '' }, done: { made: [], used: USED } })
  expect(odd.before.slice(-2)).toEqual([line(''), line('증거', 'head')])
  expect(odd.after).toEqual([line('증거 없이 끝남', 'warn'), extra(''), extra('이 단계에서 한 일', 'head'), extra('새로 만듦 0', 'made'), extra('  없음', 'dim'), extra('가져다 씀 1', 'used'), extra('  • wrapToCells'), extra('      긴 글을 칸 수에 맞춰 나눈다', 'dim')])
  // the pane's language reaches the titles and the empty word, never a function's name or a file's path
  const words: Record<string, string> = { '하는 일': 'Does', 메모: 'Note', 증거: 'Proof', '이 단계에서 한 일': 'Done in this step', '새로 만듦 2': 'New 2', '가져다 씀 1': 'Reused 1' }
  const english = stepCardLines(FULL, text => words[text] ?? text)
  expect(english.before.filter(one => one.look === 'head').map(one => one.text)).toEqual(['Does', 'Note', 'Proof'])
  expect(english.after.filter(one => one.look !== 'text' && one.look !== 'dim').map(one => one.text)).toEqual(['Done in this step', 'New 2', 'Reused 1'])
  expect(english.before[1]?.text).toBe('• stepBoxRows (순수)')
})

test('wheel T3c 그림 글이 한도를 넘을 때 쓰는 줄 — 없어도 되는 줄(함수의 쓰임 · 출력 · 한 일의 목록)과 그림만 빠지고, 목록의 줄 높이는 같다', () => {
  const made = stepCardLines(FULL)
  const step: StepBoxStep = { ...(STEPS[0] as StepBoxStep), card: made.before, cardAfter: made.after }
  const lean = stepBoxLean(step)
  expect(lean.card).toEqual(made.before.filter(one => one.isExtra !== true))
  expect(lean.card).toHaveLength(10)
  expect(lean.cardAfter).toEqual([line('화면 두 장')])
  expect(lean.pictures).toEqual([])
  const full = stepBoxRows([step, ...STEPS.slice(1)], 40)
  const short = stepBoxRows([step, ...STEPS.slice(1)].map(stepBoxLean), 40)
  expect(short.map(row => row.height)).toEqual(full.map(row => row.height))
  expect(short[0]?.detail).toHaveLength(11)
  const sourceOf = (rows: typeof full) => stepBoxSource(rows, { startAt: null, room: 120, card: 80, isMoving: false }).length
  expect(sourceOf(short)).toBeLessThan(sourceOf(full))
})

test('wheel T3d 그림 글이 한도를 넘을 때 그려 보는 순서 — 전부, 사진 뺀 것, 없어도 되는 줄까지 뺀 것. 뺄 것이 없는 순서는 같은 글이라 다시 그리지 않는다', () => {
  const plain: StepBoxStep = { name: '일감', shown: 'done', word: '끝', look: '', state: '끝', card: [line('하는 일')], cardAfter: [line('기록 없음', 'dim')], pictures: [] }
  const drawn: StepBoxStep = { ...plain, pictures: [{ head: '', inner: '<rect/>', ratio: 1 }] }
  const wordy: StepBoxStep = { ...plain, cardAfter: [{ text: '출력', look: 'dim', isExtra: true }] }
  // hundreds of steps with nothing to leave out: one try, the steps themselves
  const long = Array.from({ length: 200 }, () => plain)
  expect(stepBoxTries(long)).toEqual([long])
  expect(stepBoxTries(long)[0]).toBe(long)
  expect(stepBoxTries([])).toEqual([[]])
  expect(stepBoxTries([plain, drawn])).toEqual([[plain, drawn], [plain, drawn].map(stepBoxPlain)])
  expect(stepBoxTries([plain, wordy])).toEqual([[plain, wordy], [plain, wordy].map(stepBoxLean)])
  expect(stepBoxTries([drawn, wordy])).toEqual([[drawn, wordy], [drawn, wordy].map(stepBoxPlain), [drawn, wordy].map(stepBoxLean)])
  // a try that is left out would have been the one before it, letter for letter
  const sourceOf = (steps: readonly StepBoxStep[]) => stepBoxSource(stepBoxRows(steps, 40), { startAt: null, room: 120, card: 80, isMoving: false })
  expect(sourceOf(long.map(stepBoxLean))).toBe(sourceOf(long))
  expect(sourceOf([plain, wordy].map(stepBoxPlain))).toBe(sourceOf([plain, wordy]))
  expect(sourceOf([plain, drawn].map(stepBoxLean))).toBe(sourceOf([plain, drawn].map(stepBoxPlain)))
})

// A chart as a tool writes it: a declaration and a note in front, its own class, style rules, names (id) and uses of them.
const CHART = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<!-- a chart -->',
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100" class="chart" font-family="sans-serif">',
  '<style>text{fill:#111}.bar{fill:url(#fade)}#top{stroke:#abc}</style>',
  '<defs><linearGradient id="fade"><stop offset="0" stop-color="#2a78d6"/></linearGradient><clipPath id="abc"><rect width="10" height="10"/></clipPath></defs>',
  '<rect id="top" class="bar" width="300" height="16" clip-path="url(#abc)"/>',
  '<use href="#top" y="20"/>',
  '<text x="8" y="60">새로 더한 글 2</text>',
  '</svg>',
].join('\n')

test('wheel T16 SVG 증거 파일을 상자 안에 넣을 그림으로 다듬는다 — 크기를 읽고, 이름과 꾸밈 규칙을 그 그림 안에 가둔다. 넣을 수 없는 파일은 그림이 되지 않는다', () => {
  const picture = proofPictureOf(CHART, 'p3-0')
  expect(picture).not.toBeNull()
  // its outer tag without place and size: the mark's class first, the picture kept whole from its top left
  expect(picture?.head).toBe('class="proof p3-0 chart" viewBox="0 0 400 100" preserveAspectRatio="xMinYMin meet" font-family="sans-serif"')
  expect(picture?.ratio).toBe(0.25)
  // every name and every use of one carries the mark: two pictures of one box never share a name, nor with the box
  expect(picture?.inner).toContain('<linearGradient id="p3-0-fade">')
  expect(picture?.inner).toContain('<clipPath id="p3-0-abc">')
  expect(picture?.inner).toContain('<rect id="p3-0-top" class="bar" width="300" height="16" clip-path="url(#p3-0-abc)"/>')
  expect(picture?.inner).toContain('<use href="#p3-0-top" y="20"/>')
  // its style rules reach only itself; a colour that reads like a name (#abc) stays a colour
  expect(picture?.inner).toContain('<style>.p3-0{text{fill:#111}.bar{fill:url(#p3-0-fade)}#p3-0-top{stroke:#abc}}</style>')
  expect(picture?.inner).not.toContain('<?xml')
  expect(picture?.inner).not.toContain('a chart')
  expect(picture?.inner).toContain('새로 더한 글 2')
  // no viewBox: the size is the width and the height
  expect(proofPictureOf('<svg width="200px" height="50"><rect/></svg>', 'm')).toEqual({ head: 'class="proof m" viewBox="0 0 200 50" preserveAspectRatio="xMinYMin meet"', inner: '<rect/>', ratio: 0.25 })
  // what cannot be a picture in the box: the app would draw it empty, or it would break the box around it
  for (const bad of [
    '',
    '<p>글</p>',
    '<svg><rect/></svg>',
    '<svg width="100%" height="50"><rect/></svg>',
    '<svg viewBox="0 0 0 10"><rect/></svg>',
    '<svg viewBox="0 0 10 10"><image href="a.png"/></svg>',
    '<svg viewBox="0 0 10 10"><foreignObject><div/></foreignObject></svg>',
    '<svg viewBox="0 0 10 10"><g><rect/></svg>',
    '<svg viewBox="0 0 10 10"></g><g></svg>',
    '<svg viewBox="0 0 10 10"></svg><svg viewBox="0 0 10 10"></svg>',
    '<svg viewBox="0 0 10 10"><style>a{b{c}</style></svg>',
    '<svg viewBox="0 0 10 10"><style>a{}</style><rect/><style></svg><svg></style></svg>',
  ])
    expect(proofPictureOf(bad, 'm')).toBeNull()
  // a picture inside a picture is fine when it closes
  expect(proofPictureOf('<svg viewBox="0 0 10 10"><g><svg viewBox="0 0 1 1"><rect/></svg><svg/></g></svg>', 'm')).not.toBeNull()
})

test('wheel T17 그림이 있는 단계의 칸 — 증거 줄 바로 아래에 그림, 그 뒤의 줄은 그림 높이만큼 내려가고, 칸의 내용 높이에 그림이 더해진다', () => {
  const wide = proofPictureOf(CHART, 'p1-0') as NonNullable<ReturnType<typeof proofPictureOf>>
  const tall = { head: 'class="proof p1-1" viewBox="0 0 10 20" preserveAspectRatio="xMinYMin meet"', inner: '<rect width="10" height="20"/>', ratio: 2 }
  const step: StepBoxStep = { ...(STEPS[0] as StepBoxStep), pictures: [wide, tall] }
  const rows = stepBoxRows([step, ...STEPS.slice(1)], 40)
  const row = rows[0]
  // a wide picture is as wide as the card's lines; a tall one stops at the cap and is drawn narrower, whole
  expect(row?.pictures.map(one => Math.round(one.width * one.ratio) === one.height)).toEqual([true, true])
  expect(row?.pictures[1]?.height).toBe(220)
  expect(row?.pictures[1]?.width).toBe(110)
  expect((row?.pictures[0]?.width ?? 0) > 110).toBe(true)
  // the pictures stand after the proof files (seven lines), before what the step did (three lines)
  expect(row?.picturesAt).toBe(7)
  expect(row?.detail).toHaveLength(10)
  const picturesPx = (row?.pictures[0]?.height ?? 0) + 8 + 220 + 8
  expect(row?.detailPx).toBe((1 + 10) * 20 + 12 + picturesPx)
  // the row is as tall as without pictures
  expect(rows.map(one => one.height)).toEqual(stepBoxRows(STEPS, 40).map(one => one.height))
  const source = stepBoxSource(rows, { startAt: null, room: 300, card: 160, isMoving: false })
  // drawn inside the step's card: under the title and the seven lines, the second under the first
  const firstTop = 6 + (1 + 7) * 20
  expect(source).toContain(`<svg ${wide.head} x="12" y="${firstTop}" width="${row?.pictures[0]?.width}" height="${row?.pictures[0]?.height}">`)
  expect(source).toContain(`<svg ${tall.head} x="12" y="${firstTop + (row?.pictures[0]?.height ?? 0) + 8}" width="110" height="220">`)
  expect(source).toContain(`<text class="k-head" x="12" y="${18 + (1 + 8) * 20 + picturesPx}">이 단계에서 한 일</text>`)
  // the list's row holds no picture and pushes no row
  expect(source).toContain('<g class="row now" id="r1">')
  expect(source).toContain('<set attributeName="class" to="row now open" begin="r1.click" end="all.click"/>')
  expect(source).not.toMatch(/~\.row\{transform/)
  // the list (216) is shorter than its window here: the document is the picture — the window, the gap, the card
  expect(source).toContain('body{height:calc(468px + max(0px,216px - var(--w)))!important}')
  expect(source).toContain('width:100%!important;height:468px!important}')
  // the box's own rules name its rows and its card from the top down, so none of them reaches into a picture
  const boxRules = source.slice(source.indexOf('<style>') + 7, source.indexOf('</style>'))
  expect(boxRules).not.toMatch(/(^|[},])(text|\.\w[\w-]*)\{/)
  expect(boxRules).toContain('#all>.row>text{font:13px')
  expect(boxRules).toContain('#card>.cd>.vp>.in>text{font:13px')
  // still nothing the app takes out, and within the limit
  for (const gone of ['<script', '<foreignObject', '<image', '<a ', 'javascript:']) expect(source).not.toContain(gone)
  expect([...source.matchAll(/href="([^"]*)"/g)].every(found => (found[1] ?? '').startsWith('#'))).toBe(true)
  expect(source.length).toBeLessThan(WHEEL_SOURCE_LIMIT)
  // over the limit the box first drops the pictures: the lines stay
  const plain = stepBoxRows([step, ...STEPS.slice(1)].map(stepBoxPlain), 40)
  expect(plain[0]?.pictures).toEqual([])
  expect(plain[0]?.detail).toEqual(row?.detail)
  expect(plain[0]?.detailPx).toBe((1 + 10) * 20 + 12)
  expect(stepBoxRows([step].map(stepBoxLean), 40)[0]?.pictures).toEqual([])
})

test('wheel T18 상자가 담는 그림 — 작은 SVG 파일만, 모두 합쳐 정한 크기까지. 넘는 그림은 빠지고 그 뒤의 그림은 들어간다', () => {
  expect(
    [
      { path: 'evidence/a.svg', size: 900 },
      { path: 'evidence/A.SVG', size: PROOF_PICTURE_BYTES },
      { path: 'evidence/big.svg', size: PROOF_PICTURE_BYTES + 1 },
      { path: 'evidence/a.png', size: 900 },
      { path: 'evidence/a.svg.html', size: 900 },
    ].map(isBoxPicture),
  ).toEqual([true, true, false, false, false])
  const sized = (letters: number) => ({ head: 'h'.repeat(10), inner: 'i'.repeat(letters - 10), ratio: 1 })
  const [small, large, last] = [sized(40), sized(80), sized(60)]
  const kept = proofPicturesWithin(
    [
      { step: 1, picture: small },
      { step: 1, picture: large },
      { step: 3, picture: last },
    ],
    100,
  )
  expect([...kept.keys()]).toEqual([1, 3])
  expect(kept.get(1)).toEqual([small])
  expect(kept.get(3)).toEqual([last])
  expect(proofPicturesWithin([], 100).size).toBe(0)
  expect(proofPicturesWithin([{ step: 2, picture: small }, { step: 2, picture: last }], 100).get(2)).toEqual([small, last])
})

test('wheel T6 상자를 쓸지 — 데스크톱 앱이고, 내용이 상자보다 길고, 그림 글이 한도 안일 때만', () => {
  const fit = (over: Partial<Parameters<typeof wheelBoxFit>[0]>) => wheelBoxFit({ surface: 'desktop', hasSvg: true, contentPx: 1760, roomPx: 600, sourceLength: 30_000, ...over })
  expect([fit({}), fit({ contentPx: 220 }), fit({ surface: 'terminal' }), fit({ surface: 'mobile' }), fit({ hasSvg: false }), fit({ sourceLength: WHEEL_SOURCE_LIMIT + 1 })]).toEqual([true, false, false, false, false, false])
  // a list exactly as tall as the box needs no box; the editor's pane draws a picture as an image, so none there
  expect([fit({ contentPx: 600 }), fit({ contentPx: 601 }), fit({ surface: 'vscode' }), fit({ sourceLength: WHEEL_SOURCE_LIMIT })]).toEqual([false, true, false, true])
})

test('wheel T6b 단계 흐름은 단계가 적어도 휠 상자 — 높이는 보지 않고 그릴 수 있는 곳 · 글 한도만', () => {
  const fit = (over: Partial<Parameters<typeof wheelPictureFit>[0]>) => wheelPictureFit({ surface: 'desktop', hasSvg: true, sourceLength: 3_000, ...over })
  expect([fit({}), fit({ surface: 'terminal' }), fit({ surface: 'mobile' }), fit({ surface: 'vscode' }), fit({ hasSvg: false })]).toEqual([true, false, false, false, false])
  expect([fit({ sourceLength: WHEEL_SOURCE_LIMIT }), fit({ sourceLength: WHEEL_SOURCE_LIMIT + 1 })]).toEqual([true, false])
  // a short list's box is as tall as the list: no blank room under the last row
  const rows = [{ detailPx: 60, height: 44 }, { detailPx: 60, height: 44 }]
  expect(stepFrameOf(40, rows).list).toBe(88)
})

test('wheel T10a 그림 아래에 보일 단계 — 고른 단계, 없으면 지금 단계, 그것도 없으면 끝나지 않은 첫 단계', () => {
  const stage = (state: Stage['state']): Stage => ({ name: 's', state, refs: [] })
  const atWork = [stage('done'), stage('done'), stage('doing'), stage('waiting')]
  expect(proofStepOf(null, atWork)).toBe(2)
  expect(proofStepOf(0, atWork)).toBe(0)
  // a step that is no longer there is not shown: the step work stands at is
  expect(proofStepOf(9, atWork)).toBe(2)
  expect(proofStepOf(null, [stage('done'), stage('blocked'), stage('waiting')])).toBe(1)
  // nothing in progress: the first step not done yet; all done: the last one
  expect(proofStepOf(null, [stage('done'), stage('waiting'), stage('waiting')])).toBe(1)
  expect(proofStepOf(null, [stage('done'), stage('done')])).toBe(1)
  expect(proofStepOf(null, [])).toBeNull()
})

const node = (id: string, y: number) => `<g class="node k-step" id="n-${id}"><rect class="shape" x="28" y="${y}" width="148" height="48" rx="6"/><text x="102" y="${y + 28}">${id}</text></g>`
const diamond = (id: string, y: number) => `<g class="node k-decision" id="n-${id}"><polygon class="shape" points="102,${y} 184,${y + 34} 102,${y + 68} 20,${y + 34}"/><text x="102" y="${y + 38}">${id}?</text></g>`
const TALL_FLOW = `<svg viewBox="0 0 600 2400" role="img" aria-label="긴 흐름">\n${Array.from({ length: 20 }, (_, i) => (i % 5 === 1 ? diamond(`s${i}`, 40 + i * 110) : node(`s${i}`, 40 + i * 110))).join('\n')}\n</svg>`

test('wheel T12a 검토 그림 — 지금 칸의 위쪽 자리를 읽고, 그 자리에서 시작하는 스스로 도는 그림 글로 만든다', () => {
  // a box: its shape's y. A diamond: the highest of its points. A name the picture does not hold: none.
  // the names are the picture's own: a box is 'n-<id>', an arrow 'e-<from>--<to>' (an arrow is never where it starts)
  expect(reviewNodeTop(TALL_FLOW, ['n-s0'])).toBe(40)
  expect(reviewNodeTop(TALL_FLOW, ['n-s6'])).toBe(700)
  expect(reviewNodeTop(TALL_FLOW, ['e-s11--s12', 'n-s12', 'n-s13'])).toBe(1360)
  expect(reviewNodeTop(TALL_FLOW, ['n-nope'])).toBeNull()
  expect(reviewNodeTop(TALL_FLOW, [])).toBeNull()
  const painted = reviewPaint(TALL_FLOW, ['n-s12'], ['n-s0'], 'auto', true)
  // as the pane draws it today: 300 wide, so 1200 tall
  expect(reviewHeightOf(painted)).toBe(1200)
  expect(reviewHeightOf('<svg viewBox="0 0 10 10"><rect/></svg>')).toBeNull()
  const boxed = reviewBoxSource(painted, { top: reviewNodeTop(TALL_FLOW, ['n-s12']), width: 460, room: 600 })
  expect(boxed).not.toBeNull()
  // drawn as wide as the pane lets it (never wider than the picture was drawn for), and the box is the room's height
  expect(boxed?.height).toBe(600)
  expect(boxed?.source).toContain('overflow-y:auto!important')
  expect(boxed?.source).toContain('body>svg{width:460px!important;max-width:100%!important;height:auto!important')
  // it starts a little above the box in view: (1360 - 48) / 2400 of the way down
  expect(boxed?.source).toContain('scroll-initial-target:nearest')
  expect(boxed?.source).toContain('top:54.67%;')
  // the colours the pane put in are kept, and it is still one picture
  expect(boxed?.source).toContain('#n-s12 .shape')
  expect((boxed?.source.match(/<style>/g) ?? []).length).toBe(1)
  expect(boxed?.source.startsWith('<svg viewBox="0 0 600 2400"')).toBe(true)
  // no box in view yet (before anything was run): it starts at the top
  expect(reviewBoxSource(painted, { top: null, width: 460, room: 600 })?.source).not.toContain('scroll-initial-target')
  // a picture wider than the pane is drawn as wide as the picture's own size allows
  expect(reviewBoxSource(painted, { top: null, width: 900, room: 600 })?.source).toContain('body>svg{width:600px!important')
  // a picture the pane could not size is left alone
  expect(reviewBoxSource('<svg><rect/></svg>', { top: null, width: 460, room: 600 })).toBeNull()
})

test('wheel T44 상자 아래의 사진 여는 단추 — 끝난 단계의 사진 증거(PNG · JPG)마다 "단계 번호 ▸ 파일 이름" 하나, SVG · 영상 · 문서는 빠진다. 칸의 사진 경로 아래에는 그 단추를 가리키는 줄이 선다', () => {
  // a photo cannot be drawn in the box's picture and a press there opens nothing, so each photo has a button under
  // the box: the step's number and the file's name; index is the file's place among the step's proof files
  expect(
    photoOpeners([
      { step: 3, files: [{ path: 'shot.png' }, { path: 'page.html' }] },
      { step: 13, files: [{ path: 'evidence/step-13.svg' }, { path: 'evidence/Step-13.JPG' }, { path: '/abs/dir/photo.jpeg' }] },
      { step: 18, files: [{ path: 'clip.mp4' }, { path: 'paper.pdf' }] },
    ]),
  ).toEqual([
    { step: 3, index: 0, path: 'shot.png', label: '3 ▸ shot.png' },
    { step: 13, index: 1, path: 'evidence/Step-13.JPG', label: '13 ▸ Step-13.JPG' },
    { step: 13, index: 2, path: '/abs/dir/photo.jpeg', label: '13 ▸ photo.jpeg' },
  ])
  expect(photoOpeners([])).toEqual([])
  expect(photoOpeners([{ step: 2, files: [{ path: 'only.svg' }] }])).toEqual([])
  // the card: under a photo's path, the line that says where it opens; an SVG file (drawn in the card) has none
  const proof = { files: ['evidence/a.png', 'evidence/b.svg', 'c.jpg'], note: '', isMissing: false, output: '' }
  const hinted = stepCardLines({ ...FULL, proof: { ...proof, openAt: 13 } })
  expect(hinted.before.slice(-6)).toEqual([
    line('증거', 'head'),
    line('▸ evidence/a.png'),
    line('    ↓ 아래 "증거 열기"의 13번 단추로 열기', 'dim'),
    line('▸ evidence/b.svg'),
    line('▸ c.jpg'),
    line('    ↓ 아래 "증거 열기"의 13번 단추로 열기', 'dim'),
  ])
  // the line stays when the card is cut to the lines it cannot do without: it is the only way to the photo
  expect(hinted.before.filter(one => one.isExtra !== true).filter(one => one.text.includes('단추로 열기'))).toHaveLength(2)
  // a card that is not told of buttons (no box under which they stand) says the paths alone, as before
  expect(stepCardLines({ ...FULL, proof }).before.slice(-4)).toEqual([line('증거', 'head'), line('▸ evidence/a.png'), line('▸ evidence/b.svg'), line('▸ c.jpg')])
  // the pane's language reaches the line; the path stays as written
  const english = stepCardLines({ ...FULL, proof: { ...proof, openAt: 13 } }, text => (text === '↓ 아래 "증거 열기"의 13번 단추로 열기' ? '↓ open with button 13 below' : text))
  expect(english.before.slice(-2)).toEqual([line('▸ c.jpg'), line('    ↓ open with button 13 below', 'dim')])
})
