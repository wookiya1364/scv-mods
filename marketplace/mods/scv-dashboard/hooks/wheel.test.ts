import { expect, test } from 'claude-code/testing'

import { WHEEL_SOURCE_LIMIT, proofStepOf, reviewBoxSource, reviewHeightOf, reviewNodeTop, reviewPaint, stepBoxHeight, stepBoxRows, stepBoxSource, wheelBoxFit, wheelRoomOf, wrapToCells } from './model'
import type { StepBoxStep } from './model'
import type { Stage } from '../types'

// The wheel box: a long step flow (or review picture) drawn as one picture of a fixed height that scrolls inside
// itself. These are its pure parts — what the pane draws with them is tested with the pane.

const cellsOf = (line: string) => [...line].reduce((sum, letter) => sum + (/[가-힣]/.test(letter) ? 2 : 1), 0)

const STEPS: StepBoxStep[] = [
  { name: '틀을 만든다', shown: 'done', word: '끝남', look: '' },
  { name: '줄들을 그림 글로 만든다 휠과 누르면 펼침과 시작 자리까지', shown: 'doing', word: '진행 중  ◀ 지금 여기', look: '' },
  { name: '화면을 본다 <b> & 확인', shown: 'review', word: '확인 기다림', look: '볼 것: 상자의 높이' },
  { name: '실제 창에서 본다', shown: 'waiting', word: '기다림', look: '' },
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
    expect(lines.filter(line => cellsOf(line) > cells)).toEqual([])
    expect(lines.join('').replace(/ /g, '')).toBe(said.replace(/ /g, ''))
  }
})

test('wheel T3 단계를 상자의 줄로 바꾼다 — 번호 · 이름 줄들 · 상태 글 · 볼 것, 높이는 줄 높이의 합. 단계의 자세히는 줄에 없다', () => {
  const rows = stepBoxRows(STEPS, 40)
  expect(rows).toHaveLength(4)
  expect(rows.map(row => row.step)).toEqual([1, 2, 3, 4])
  expect(rows.map(row => row.tone)).toEqual(['done', 'doing', 'review', 'waiting'])
  expect(rows[0]?.lines).toEqual(['1. 틀을 만든다'])
  // a long name is cut into lines that fit the width
  expect(rows[1]?.lines).toEqual(['2. 줄들을 그림 글로 만든다 휠과 누르면', '펼침과 시작 자리까지'])
  expect(rows.map(row => row.word)).toEqual(['끝남', '진행 중  ◀ 지금 여기', '확인 기다림', '기다림'])
  expect(rows.map(row => row.look)).toEqual([[], [], ['볼 것: 상자의 높이'], []])
  // the line to the next step takes the colour of the step it leaves: each row knows its neighbours
  expect(rows.map(row => [row.prev, row.next])).toEqual([[null, 'doing'], ['done', 'review'], ['doing', 'waiting'], ['review', null]])
  // one name line and a state line: 44. One more line (a second name line, a line of what to look at): 64.
  expect(rows.map(row => row.height)).toEqual([44, 64, 64, 44])
  expect(stepBoxHeight(rows)).toBe(216)
  // a row is the list's line and nothing more: what the step does, its proof and what it did stand in the step
  // card under the box, which the pane draws
  expect(Object.keys(rows[0] ?? {}).sort()).toEqual(['height', 'lines', 'look', 'next', 'prev', 'step', 'tone', 'word'])
  // a step can say its own number (a list that is a part of the plan)
  expect(stepBoxRows([{ ...(STEPS[0] as StepBoxStep), step: 7 }], 40)[0]?.lines).toEqual(['7. 틀을 만든다'])
  expect(stepBoxRows([], 40)).toEqual([])
})

test('wheel T4 그림 글 — 스스로 도는 문서 · 목록만 · 시작 자리 · 지금 단계의 표시 · 진행 중의 움직임, 앱이 지우는 것은 없다', () => {
  const rows = stepBoxRows(STEPS, 40)
  const source = stepBoxSource(rows, { startAt: 2, room: 120, isMoving: true })
  // (1) the frame's own document scrolls, and is as tall as the list
  expect(source).toContain('overflow-y:auto!important')
  expect(source).toContain('body>svg{width:100%!important;height:216px!important}')
  // a list shorter than the box: the document is as tall as the box
  expect(stepBoxSource(rows, { startAt: null, room: 400, isMoving: false })).toContain('body>svg{width:100%!important;height:400px!important}')
  // (2) every step's row, in order
  expect([...source.matchAll(/<g class="row[^"]*" id="r(\d+)">/g)].map(found => found[1])).toEqual(['1', '2', '3', '4'])
  expect(source).toContain('>2. 줄들을 그림 글로 만든다 휠과 누르면<')
  expect(source).toContain('>진행 중  ◀ 지금 여기<')
  expect(source).toContain('>볼 것: 상자의 높이<')
  // (3) the step work stands at is marked, one row only
  expect(source).toContain('<g class="row now" id="r2"><rect class="hit" x="0" y="44" width="100%" height="64"/>')
  expect((source.match(/class="row now"/g) ?? []).length).toBe(1)
  expect((source.match(/class="hit"/g) ?? []).length).toBe(1)
  // (4) the document starts where the step in progress is: one row of what came before stays in view
  expect(source).toContain('scroll-initial-target:nearest')
  expect(source).toContain('top:0px;')
  expect(stepBoxSource(rows, { startAt: 3, room: 120, isMoving: true })).toContain('top:44px;')
  const top = stepBoxSource(rows, { startAt: null, room: 120, isMoving: true })
  expect(top).not.toContain('scroll-initial-target')
  expect(top).not.toContain('class="row now"')
  // (5) the step in progress moves
  expect(source).toContain('animation:spread')
  // nothing the app takes out of a picture, and a name's own marks are written as text
  for (const gone of ['<script', '<foreignObject', '<image', '<a ', 'href=', 'javascript:']) expect(source).not.toContain(gone)
  expect(source.match(/\son[a-z]+=/g)).toBeNull()
  expect(source).toContain('3. 화면을 본다 &lt;b&gt; &amp; 확인')
  expect(source).not.toContain('<b>')
  expect(source.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
  expect(source.length).toBeLessThan(WHEEL_SOURCE_LIMIT)
})

// The guard of a correction (2026-12-08): the step's detail belongs to the step card under the box, the one the app
// draws. A press inside the picture cannot reach the pane, so the picture must not look as if it answered one.
test('wheel T30 상자의 그림 글에는 단계 칸도 누름 규칙도 없다 — 단계의 자세히는 상자 밖 아래의 단계 칸이 보인다', () => {
  const source = stepBoxSource(stepBoxRows(STEPS, 40), { startAt: 2, room: 120, isMoving: true })
  // no card of a step inside the picture, in any form it had
  for (const gone of ['id="card"', 'class="cd', 'class="detail"', 'class="vp"', 'animation-timeline', '@keyframes pin']) expect(source).not.toContain(gone)
  // no press rule and nothing that says a row can be pressed
  for (const gone of ['<set ', '.click', 'cursor:pointer', ':hover', 'open']) expect(source).not.toContain(gone)
  // the only parts are the style and the list
  expect(source.replace(/<style>[\s\S]*?<\/style>/, '')).toMatch(/^<svg [^>]*><g id="all">[\s\S]*<\/g><\/svg>$/)
  expect((source.match(/<g id="/g) ?? []).length).toBe(1)
})

test('wheel T5 같은 값이면 글자까지 같은 그림 글이고, 값이 바뀌면 다른 글이다 — 움직임을 끄면 움직임 꾸밈이 없다', () => {
  const draw = (steps: readonly StepBoxStep[], isMoving = true) => stepBoxSource(stepBoxRows(steps, 40), { startAt: 2, room: 120, isMoving })
  expect(draw(STEPS)).toBe(draw(STEPS.map(step => ({ ...step }))))
  expect(draw(STEPS.map((step, i) => (i === 3 ? { ...step, shown: 'doing' as const } : step)))).not.toBe(draw(STEPS))
  const still = draw(STEPS, false)
  expect(still).not.toContain('animation:spread')
  expect(still).not.toBe(draw(STEPS))
})

test('wheel T6 상자를 쓸지 — 데스크톱 앱이고, 내용이 상자보다 길고, 그림 글이 한도 안일 때만', () => {
  const fit = (over: Partial<Parameters<typeof wheelBoxFit>[0]>) => wheelBoxFit({ surface: 'desktop', hasSvg: true, contentPx: 1760, roomPx: 600, sourceLength: 30_000, ...over })
  expect([fit({}), fit({ contentPx: 220 }), fit({ surface: 'terminal' }), fit({ surface: 'mobile' }), fit({ hasSvg: false }), fit({ sourceLength: WHEEL_SOURCE_LIMIT + 1 })]).toEqual([true, false, false, false, false, false])
  // a list exactly as tall as the box needs no box; the editor's pane draws a picture as an image, so none there
  expect([fit({ contentPx: 600 }), fit({ contentPx: 601 }), fit({ surface: 'vscode' }), fit({ sourceLength: WHEEL_SOURCE_LIMIT })]).toEqual([false, true, false, true])
})

test('wheel T10a 상자가 처음 보일 단계 — 고른 단계, 없으면 지금 단계, 없으면 아직 안 끝난 첫 단계', () => {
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
