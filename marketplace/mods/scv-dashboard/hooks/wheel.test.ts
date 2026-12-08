import { expect, test } from 'claude-code/testing'

import {
  WHEEL_SOURCE_LIMIT,
  proofStepOf,
  reviewBoxSource,
  reviewHeightOf,
  reviewNodeTop,
  reviewPaint,
  shiftStep,
  PROOF_PICTURE_BYTES,
  isBoxPicture,
  proofPictureOf,
  proofPicturesWithin,
  stepBoxHeight,
  stepBoxLean,
  stepBoxPlain,
  stepBoxRows,
  stepBoxSource,
  stepDidLines,
  stepFrameOf,
  wheelBoxFit,
  wheelRoomOf,
  wrapToCells,
} from './model'
import type { StepBoxStep } from './model'
import type { Stage } from '../types'

// The wheel box: a long step flow (or review picture) drawn as one picture of a fixed height that scrolls inside
// itself. These are its pure parts — what the pane draws with them is tested with the pane.

const cellsOf = (line: string) => [...line].reduce((sum, letter) => sum + (/[가-힣]/.test(letter) ? 2 : 1), 0)

const STEPS: StepBoxStep[] = [
  { name: '틀을 만든다', shown: 'done', word: '끝남', look: '', does: 'wheelRoomOf · wrapToCells', state: '끝남', note: '', proofs: ['evidence/a.png', 'evidence/b.png'] },
  { name: '줄들을 그림 글로 만든다 휠과 누르면 펼침과 시작 자리까지', shown: 'doing', word: '진행 중  ◀ 지금 여기', look: '', does: 'stepBoxSource', state: '진행 중', note: '그림 글 만드는 중', proofs: [] },
  { name: '화면을 본다 <b> & 확인', shown: 'review', word: '확인 기다림', look: '볼 것: 상자의 높이', does: '화면을 본다', state: '확인 기다림', note: '', proofs: [] },
  { name: '실제 창에서 본다', shown: 'waiting', word: '기다림', look: '', does: '실제 창에서 본다', state: '기다림', note: '', proofs: [] },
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
  // the step's card: its title (number, name and state), then what the step does, its note and its proof files —
  // each only when there is one. The state stands in the title, so the lines do not say it again.
  expect(rows[0]?.title).toEqual(['1. 틀을 만든다 — 끝남'])
  expect(rows[1]?.title).toEqual(wrapToCells('2. 줄들을 그림 글로 만든다 휠과 누르면 펼침과 시작 자리까지 — 진행 중', 38))
  expect(rows[1]?.title.length).toBe(2)
  expect(rows[0]?.detail).toEqual(['하는 일 — wheelRoomOf · wrapToCells', '증거 — evidence/a.png · evidence/b.png'])
  expect(rows[1]?.detail).toEqual(['하는 일 — stepBoxSource', '메모 — 그림 글 만드는 중'])
  expect(rows[3]?.detail).toEqual(['하는 일 — 실제 창에서 본다'])
  // how tall the card's content is: a line is 20 px, 12 px around
  expect(rows.map(row => row.detailPx)).toEqual(rows.map(row => (row.title.length + row.detail.length) * 20 + 12))
  expect(rows[0]?.detailPx).toBe(72)
  // the line to the next step takes the colour of the step it leaves: each row knows its neighbours
  expect(rows.map(row => [row.prev, row.next])).toEqual([[null, 'doing'], ['done', 'review'], ['doing', 'waiting'], ['review', null]])
  // one name line and a state line: 44. One more line (a second name line, a line of what to look at): 64.
  expect(rows.map(row => row.height)).toEqual([44, 64, 64, 44])
  expect(stepBoxHeight(rows)).toBe(216)
  // the heads of the detail are said in the pane's language
  const said = stepBoxRows(STEPS, 40, { does: 'Does', note: 'Note', proof: 'Proof' })
  expect(said[1]?.detail).toEqual(['Does — stepBoxSource', 'Note — 그림 글 만드는 중'])
  expect(stepBoxRows([], 40)).toEqual([])
})

test('wheel T3b 단계 칸에 글이 더 붙는다 — 하는 일 아래에 함수의 쓰임, 증거 아래에 증거의 말, 끝에 이 단계에서 한 일. 들여쓴 줄은 나뉘어도 들여쓰기가 남는다', () => {
  const extra = {
    doesMore: ['  wheelRoomOf — 창의 줄 수로 상자의 높이를 정한다'],
    proofMore: ['  화면 두 장'],
    did: ['이 단계에서 한 일 — 새로 만듦 2 · 가져다 씀 1', '  • wrapToCells — 긴 글을 칸 수에 맞춰 나눈다', '  • lineColorOf — 단계의 상태에 맞는 선 색을 고르고 그 색을 줄과 점에 같이 쓴다'],
  }
  const [row] = stepBoxRows([{ ...(STEPS[0] as StepBoxStep), ...extra }], 40)
  expect(row?.detail).toEqual([
    '하는 일 — wheelRoomOf · wrapToCells',
    '  wheelRoomOf — 창의 줄 수로 상자의',
    '  높이를 정한다',
    '증거 — evidence/a.png · evidence/b.png',
    '  화면 두 장',
    '이 단계에서 한 일 — 새로 만듦 2 ·',
    '가져다 씀 1',
    '  • wrapToCells — 긴 글을 칸 수에 맞춰',
    '  나눈다',
    '  • lineColorOf — 단계의 상태에 맞는',
    '  선 색을 고르고 그 색을 줄과 점에',
    '  같이 쓴다',
  ])
  // the row itself is no taller: these lines stand in the card under the list
  expect(row?.height).toBe(44)
  expect(row?.detailPx).toBe((1 + 12) * 20 + 12)
  const source = stepBoxSource(stepBoxRows([{ ...(STEPS[0] as StepBoxStep), ...extra }, ...STEPS.slice(1)], 40), { startAt: null, room: 120, card: 80, isMoving: false })
  expect(source).toContain('>  나눈다<')
  expect(source).toContain('white-space:pre')
  // a pressed row pushes no row: the list keeps its height
  expect(source).not.toMatch(/~\.row\{transform/)
  // what the proof says shows only under a proof: a step with no proof file drops it
  expect(stepBoxRows([{ ...(STEPS[0] as StepBoxStep), proofs: [], proofMore: ['  화면 두 장'] }], 40)[0]?.detail).toEqual(['하는 일 — wheelRoomOf · wrapToCells'])
})

test('wheel T4 그림 글 — 스스로 도는 문서 · 목록 아래에 붙어 있는 단계 칸 · 줄을 누르면 그 칸이 그 단계로 · 시작 자리 · 진행 중의 움직임, 앱이 지우는 것은 없다', () => {
  const rows = stepBoxRows(STEPS, 40)
  const source = stepBoxSource(rows, { startAt: 2, room: 120, card: 80, isMoving: true })
  // (1) the frame's own document scrolls, and is as tall as the list and the card under it
  expect(source).toContain('overflow-y:auto!important')
  expect(source).toContain('body>svg{width:100%!important;height:296px!important}')
  // (2) one press rule a row: a press marks the row, a press anywhere in the list takes the mark off. A pressed row
  // opens nothing inside the list and pushes no row
  expect((source.match(/ to="row( now)? open" /g) ?? []).length).toBe(4)
  for (const row of rows) expect(source).toContain(`begin="r${row.step}.click" end="all.click"`)
  expect(source).not.toContain('class="detail"')
  expect(source).not.toMatch(/~\.row\{transform/)
  expect(source).not.toMatch(/body>svg:has\(/)
  // (3) the card: one for each step, under the list. It follows the scroll, so it stays at the box's lower edge
  expect((source.match(/<g class="cd[^"]*" id="c\d+">/g) ?? []).length).toBe(4)
  expect(source).toContain('#card{animation:pin linear both;animation-timeline:scroll(root)}')
  expect(source).toContain('@keyframes pin{to{transform:translateY(176px)}}')
  // a press on a row shows that step's card; with no row pressed the card is the step work stands at
  for (const row of rows) expect(source).toMatch(new RegExp(`<g class="cd[^"]*" id="c${row.step}"><set attributeName="class" to="cd[^"]* on" begin="r${row.step}\\.click" end="all\\.click"/>`))
  expect(source).toMatch(/<g class="cd now( cut)?" id="c2">/)
  expect(source).toContain('<g class="row now" id="r2">')
  expect((source.match(/class="(cd|row) now( cut)?"/g) ?? []).length).toBe(2)
  expect(source).toContain('#card>.cd{display:none}#card>.on,#card:not(:has(>.on))>.now{display:inline}')
  // the card says the step's title and lines
  expect(source).toContain('>2. 줄들을 그림 글로 만든다 휠과 누르면<')
  expect(source).toContain('>하는 일 — stepBoxSource<')
  expect(source).toContain('>메모 — 그림 글 만드는 중<')
  // (4) the document starts where the step in progress is: one row of what came before stays in view
  expect(source).toContain('scroll-initial-target:nearest')
  expect(source).toContain('top:0px;')
  expect(stepBoxSource(rows, { startAt: 3, room: 120, card: 80, isMoving: true })).toContain('top:44px;')
  const top = stepBoxSource(rows, { startAt: null, room: 120, card: 80, isMoving: true })
  expect(top).not.toContain('scroll-initial-target')
  // with no step to start at, the card is the first step's
  expect(top).toContain('<g class="cd now" id="c1">')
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

test('wheel T25 상자와 단계 칸의 높이 — 상자는 창의 보이는 줄의 3분의 2, 그 안의 단계 칸은 상자의 45%. 가장 작게는 열네 줄과 여덟 줄', () => {
  expect([54, 60, 30, 12, 0].map(stepFrameOf)).toEqual([
    { room: 720, card: 320 },
    { room: 800, card: 360 },
    { room: 400, card: 180 },
    { room: 280, card: 160 },
    { room: 280, card: 160 },
  ])
})

test('wheel T26 단계 칸의 자리와 크기 — 상자의 아래쪽. 글이 칸보다 길면 잘리고, 칸을 누르면 커졌다가 다시 누르면 돌아온다', () => {
  const long = { doesMore: Array.from({ length: 9 }, (_, i) => `  fn${i} — 쓰임 ${i}`) }
  const rows = stepBoxRows([{ ...(STEPS[0] as StepBoxStep), ...long }, ...STEPS.slice(1)], 40)
  const source = stepBoxSource(rows, { startAt: 2, room: 400, card: 160, isMoving: false })
  // the card stands in the box's last 160 px; pressed large, it leaves one row of the list in view
  expect(source).toContain('#card>.cd>.sz>.bg{x:1px;y:241px;width:calc(100% - 2px);height:158px}')
  expect(source).toContain('#card>.cd>.big>.bg{y:45px;height:354px}')
  // a card whose lines fit: its lines stand in a window as tall as the card, and it has no press of its own
  expect(source).toContain('<g class="cd now" id="c2">')
  expect(source).toMatch(/id="c2">.*?<svg class="vp" x="4" y="244" height="152">/)
  // step 1 has more lines than the card holds (12 lines, 252 px): it is cut and says so. A press on the card makes
  // it large, a press on the large card makes it small again — two press places, because a press that both opens and
  // closes leaves it open. A press on a row of the list makes it small too.
  expect(rows[0]?.detailPx).toBe(252)
  expect(source).toContain('<g class="cd cut" id="c1">')
  const press = 'begin="m1.click" end="l1.click;all.click"'
  expect(source).toContain(`<set attributeName="class" to="sz big" ${press}/>`)
  expect(source).toContain(`<svg class="vp" x="4" y="244" height="132"><set attributeName="y" to="48" ${press}/><set attributeName="height" to="328" ${press}/>`)
  expect(source).toContain('<g class="mo" id="m1"><rect class="ht" x="0" y="240" width="100%" height="160"/>')
  expect(source).toContain('<g class="le" id="l1"><rect class="ht" x="0" y="44" width="100%" height="356"/>')
  expect(source).toContain('>▾ 누르면 크게<')
  expect(source).toContain('>▴ 누르면 작게<')
  expect(source).toContain('#card>.cd>.sz>.le,#card>.cd>.big>.mo{display:none}#card>.cd>.big>.le{display:inline}')
  expect((source.match(/ to="sz big" /g) ?? []).length).toBe(1)
  expect((source.match(/ class="(mo|le)" /g) ?? []).length).toBe(2)
  // the words are the pane's
  const said = stepBoxSource(rows, { startAt: 2, room: 400, card: 160, isMoving: false, more: 'Press to enlarge', less: 'Press to shrink' })
  expect(said).toContain('>▾ Press to enlarge<')
  expect(said).toContain('>▴ Press to shrink<')
  expect(said).not.toContain('누르면 크게')
  expect(said).not.toContain('누르면 작게')
  // a box too low for a large card: the card keeps its size
  expect(stepBoxSource(rows, { startAt: 2, room: 180, card: 160, isMoving: false })).toContain('#card>.cd>.big>.bg{y:21px;height:158px}')
})

test('wheel T5 같은 값이면 글자까지 같은 그림 글이고, 값이 바뀌면 다른 글이다 — 움직임을 끄면 움직임 꾸밈이 없다', () => {
  const draw = (steps: readonly StepBoxStep[], isMoving = true) => stepBoxSource(stepBoxRows(steps, 40), { startAt: 2, room: 120, card: 80, isMoving })
  expect(draw(STEPS)).toBe(draw(STEPS.map(step => ({ ...step, proofs: [...step.proofs] }))))
  expect(draw(STEPS.map((step, i) => (i === 3 ? { ...step, shown: 'doing' as const } : step)))).not.toBe(draw(STEPS))
  const still = draw(STEPS, false)
  expect(still).not.toContain('animation:spread')
  expect(still).not.toBe(draw(STEPS))
})

test('wheel T3c 그림 글이 한도를 넘을 때 쓰는 줄 — 단계 칸이 더한 글만 빠지고 나머지 자세히와 줄 높이는 같다', () => {
  const more = { doesMore: ['  wheelRoomOf — 창의 줄 수로 상자의 높이를 정한다'], proofMore: ['  화면 두 장'], did: ['이 단계에서 한 일 — 새로 만듦 2 · 가져다 씀 1'] }
  const full = stepBoxRows(STEPS.map(step => ({ ...step, ...more })), 40)
  const lean = stepBoxRows(STEPS.map(step => stepBoxLean({ ...step, ...more })), 40)
  expect(lean).toEqual(stepBoxRows(STEPS, 40))
  expect(lean.map(row => row.height)).toEqual(full.map(row => row.height))
  const sourceOf = (rows: typeof full) => stepBoxSource(rows, { startAt: null, room: 120, card: 80, isMoving: false }).length
  expect(sourceOf(lean)).toBeLessThan(sourceOf(full))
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
  const step: StepBoxStep = { ...(STEPS[0] as StepBoxStep), did: ['한 일 — 새로 만듦 1'], pictures: [wide, tall] }
  const rows = stepBoxRows([step, ...STEPS.slice(1)], 40)
  const row = rows[0]
  // a wide picture is as wide as the detail's lines; a tall one stops at the cap and is drawn narrower, whole
  expect(row?.pictures.map(one => Math.round(one.width * one.ratio) === one.height)).toEqual([true, true])
  expect(row?.pictures[1]?.height).toBe(220)
  expect(row?.pictures[1]?.width).toBe(110)
  expect((row?.pictures[0]?.width ?? 0) > 110).toBe(true)
  // the pictures stand after the proof line (two lines), before what the step did
  expect(row?.picturesAt).toBe(2)
  expect(row?.detail).toHaveLength(3)
  const picturesPx = (row?.pictures[0]?.height ?? 0) + 8 + 220 + 8
  expect(row?.detailPx).toBe((1 + 3) * 20 + 12 + picturesPx)
  // the row is as tall as without pictures
  expect(rows.map(one => one.height)).toEqual(stepBoxRows(STEPS, 40).map(one => one.height))
  const source = stepBoxSource(rows, { startAt: null, room: 300, card: 160, isMoving: false })
  // drawn inside the step's card: under the title and the two lines, the second under the first
  const firstTop = 6 + (1 + 2) * 20
  expect(source).toContain(`<svg ${wide.head} x="10" y="${firstTop}" width="${row?.pictures[0]?.width}" height="${row?.pictures[0]?.height}">`)
  expect(source).toContain(`<svg ${tall.head} x="10" y="${firstTop + (row?.pictures[0]?.height ?? 0) + 8}" width="110" height="220">`)
  expect(source).toContain(`<text class="dl" x="10" y="${18 + (1 + 2) * 20 + picturesPx}">한 일 — 새로 만듦 1</text>`)
  // the list's row holds no picture and pushes no row
  expect(source).toContain('<g class="row now" id="r1">')
  expect(source).toContain('<set attributeName="class" to="row now open" begin="r1.click" end="all.click"/>')
  expect(source).not.toMatch(/~\.row\{transform/)
  expect(source).toContain(`body>svg{width:100%!important;height:${stepBoxHeight(rows) + 160}px!important}`)
  // the box's own rules name its rows and its card from the top down, so none of them reaches into a picture
  const boxRules = source.slice(source.indexOf('<style>') + 7, source.indexOf('</style>'))
  expect(boxRules).not.toMatch(/(^|[},])(text|\.\w[\w-]*)\{/)
  expect(boxRules).toContain('#all>.row>text{font:13px')
  expect(boxRules).toContain('#card>.cd>.sz>.vp>text{font:12px')
  // still nothing the app takes out, and within the limit
  for (const gone of ['<script', '<foreignObject', '<image', '<a ', 'javascript:']) expect(source).not.toContain(gone)
  expect([...source.matchAll(/href="([^"]*)"/g)].every(found => (found[1] ?? '').startsWith('#'))).toBe(true)
  expect(source.length).toBeLessThan(WHEEL_SOURCE_LIMIT)
  // a step with no proof draws no picture, whatever it was given
  expect(stepBoxRows([{ ...(STEPS[1] as StepBoxStep), pictures: [wide] }], 40)[0]?.pictures).toEqual([])
  // over the limit the box first drops the pictures: the lines stay
  const plain = stepBoxRows([step, ...STEPS.slice(1)].map(stepBoxPlain), 40)
  expect(plain[0]?.pictures).toEqual([])
  expect(plain[0]?.detail).toEqual(row?.detail)
  expect(plain[0]?.detailPx).toBe((1 + 3) * 20 + 12)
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

test('wheel T21 이 단계에서 한 일의 줄 — 새로 만든 함수는 새로 만듦 아래에, 가져다 쓴 함수는 가져다 씀 아래에 따로 선다. 빈 목록은 없음이라고 적는다', () => {
  const made = [{ name: 'stepBoxRows', detail: '단계를 상자의 줄로 바꾼다' }, { name: 'stepBoxHeight', detail: '' }]
  const used = [{ name: 'wrapToCells', detail: '긴 글을 칸 수에 맞춰 나눈다' }]
  expect(stepDidLines({ made, used })).toEqual([
    '이 단계에서 한 일',
    '  새로 만듦 2',
    '    • stepBoxRows — 단계를 상자의 줄로 바꾼다',
    '    • stepBoxHeight',
    '  가져다 씀 1',
    '    • wrapToCells — 긴 글을 칸 수에 맞춰 나눈다',
  ])
  // a list with nothing says so: the three functions below belong to 가져다 씀 and to nothing else
  expect(stepDidLines({ made: [], used: [...used, ...made] })).toEqual([
    '이 단계에서 한 일',
    '  새로 만듦 0',
    '    없음',
    '  가져다 씀 3',
    '    • wrapToCells — 긴 글을 칸 수에 맞춰 나눈다',
    '    • stepBoxRows — 단계를 상자의 줄로 바꾼다',
    '    • stepBoxHeight',
  ])
  expect(stepDidLines({ made, used: [] }).slice(-2)).toEqual(['  가져다 씀 0', '    없음'])
  // nothing made and nothing used: no line at all
  expect(stepDidLines({ made: [], used: [] })).toEqual([])
  // the pane's language reaches the titles and the empty word, never a function's name
  const english = stepDidLines({ made: [], used }, text => ({ '이 단계에서 한 일': 'Done in this step', '새로 만듦 0': 'New 0', '가져다 씀 1': 'Reused 1', 없음: 'None' })[text] ?? text)
  expect(english).toEqual(['Done in this step', '  New 0', '    None', '  Reused 1', '    • wrapToCells — 긴 글을 칸 수에 맞춰 나눈다'])
})

test('wheel T6 상자를 쓸지 — 데스크톱 앱이고, 내용이 상자보다 길고, 그림 글이 한도 안일 때만', () => {
  const fit = (over: Partial<Parameters<typeof wheelBoxFit>[0]>) => wheelBoxFit({ surface: 'desktop', hasSvg: true, contentPx: 1760, roomPx: 600, sourceLength: 30_000, ...over })
  expect([fit({}), fit({ contentPx: 220 }), fit({ surface: 'terminal' }), fit({ surface: 'mobile' }), fit({ hasSvg: false }), fit({ sourceLength: WHEEL_SOURCE_LIMIT + 1 })]).toEqual([true, false, false, false, false, false])
  // a list exactly as tall as the box needs no box; the editor's pane draws a picture as an image, so none there
  expect([fit({ contentPx: 600 }), fit({ contentPx: 601 }), fit({ surface: 'vscode' }), fit({ sourceLength: WHEEL_SOURCE_LIMIT })]).toEqual([false, true, false, true])
})

test('wheel T10a 증거 칸이 보일 단계 — 고른 단계, 없으면 지금 단계. 이전 · 다음은 처음과 끝에서 멈춘다', () => {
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
  expect([shiftStep(0, -1, 40), shiftStep(39, 1, 40), shiftStep(5, 1, 40), shiftStep(5, -1, 40), shiftStep(0, 1, 1)]).toEqual([0, 39, 6, 4, 0])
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
