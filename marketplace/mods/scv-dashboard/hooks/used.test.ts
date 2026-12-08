import { expect, test } from 'claude-code/testing'

import { callsKnown, isParenCallPath, ownersInExample, parseCatalog, usedNames } from './model'

const BUILD_MD = `# 만들기 — 값을 새로 만든다

> 생성물 — 원본은 각 함수 위 주석(역할 · 종류 · 예). 5개.

### new
- 역할: 좌표 둘로 점을 만듦
- 위치: core/src/point.rs · @pure · rs
- 예: \`Point::new(1, 2).x → 1\`

### new
- 역할: 점 둘로 선을 만듦
- 위치: core/src/line.rs · @pure · rs
- 예: \`Line::new(a, b).len() → 5\`

### from
- 역할: 값을 상자에 담음
- 위치: core/src/wrap.rs · @pure · rs
- 예: \`Wrap::from(vec![1]).len() → 1\`

### tidy
- 역할: 빈 줄을 지움
- 위치: core/src/text.rs · @pure · rs
- 예: \`text::tidy("a\\n\\n") → "a"\`

### of
- 역할: 값 하나로 목록을 만듦
- 위치: web/src/list.ts · @pure · ts
- 예: \`of(1) → [1]\`
`

test('used T23 사전의 예에서 주인 형을 읽는다 — 같은 이름의 항목은 주인을 모으고, 주인이 없으면 전과 같은 모양', () => {
  expect(ownersInExample('`Point::new(1, 2).x → 1`', 'new')).toEqual(['Point'])
  expect(ownersInExample('`List.of(1) → [1] / Bag.of(2) → {2}`', 'of')).toEqual(['List', 'Bag'])
  // a module path (lower case) is not an owner: the function is also called bare after an import
  expect(ownersInExample('`text::tidy("a\\n\\n") → "a"`', 'tidy')).toEqual([])
  expect(ownersInExample('`model.tidy("a") → "a"`', 'tidy')).toEqual([])
  expect(ownersInExample('`of(1) → [1]`', 'of')).toEqual([])
  // another function's call in the same example is not this one's owner
  expect(ownersInExample('`Point::origin() → Point::new(0, 0)`', 'origin')).toEqual(['Point'])
  expect(ownersInExample('`renew(Point::newer(1)) → 2`', 'new')).toEqual([])

  const catalog = parseCatalog([BUILD_MD])
  expect(catalog.new).toEqual({ role: '점 둘로 선을 만듦', kind: '만들기', owners: ['Point', 'Line'] })
  expect(catalog.from).toEqual({ role: '값을 상자에 담음', kind: '만들기', owners: ['Wrap'] })
  expect(catalog.tidy).toStrictEqual({ role: '빈 줄을 지움', kind: '만들기' })
  expect(catalog.of).toStrictEqual({ role: '값 하나로 목록을 만듦', kind: '만들기' })
})

test('used T22 가져다 씀 — 부르지 않은 함수는 세지 않는다: 주인이 있으면 주인과 함께, 코드에 늘 나오는 말은 이름 뒤 괄호', () => {
  const catalog = parseCatalog([BUILD_MD])
  const known = Object.keys(catalog)
  const noise = 'import { a } from "./a"\nconst m = new Map()\nlet v = Vec::new();\nlet s = String::from("a");\nfor (const x of xs) {}\nconst l = Array.of(1)\n'
  expect(usedNames(noise, known, [], catalog)).toEqual([])

  expect(usedNames(`${noise}let p = Point::new(1, 2);\n`, known, [], catalog)).toEqual(['new'])
  expect(usedNames(`${noise}let l = Line :: new(a, b);\n`, known, [], catalog)).toEqual(['new'])
  expect(usedNames(`${noise}let w = xs.map(Wrap::from);\n`, known, [], catalog)).toEqual(['from'])
  expect(usedNames(`${noise}const one = of(1)\nlet t = tidy(s);\n`, known, [], catalog)).toEqual(['tidy', 'of'])
  // a longer name that only holds the owner or the name is another function
  expect(usedNames('let p = MyPoint::new(1); let q = Point::newer(2); let r = Wrap::from_raw(3);', known, [], catalog)).toEqual([])
  // what the same writing defines is not also used
  expect(usedNames('let p = Point::new(1, 2);', known, ['new'], catalog)).toEqual([])

  // a name with no owner that is not a word of the language: as before, a whole word — a shell call has no parenthesis
  const shell = 'line="$(scv_step_line "$tool")"\nscv_step_linex\nmy_scv_ver_lt'
  expect(usedNames(shell, ['scv_step_line', 'scv_ver_lt'], [])).toEqual(['scv_step_line'])
  expect(usedNames(shell, ['scv_step_line', 'scv_ver_lt'], [], catalog)).toEqual(['scv_step_line'])

  // with no dictionary at hand (a function an earlier step of the plan made): the words of a language still need a call
  expect(usedNames(noise, ['new', 'from', 'of'], [])).toEqual([])
  expect(usedNames('const w = from(1)\nconst n = of (2)', ['new', 'from', 'of'], [])).toEqual(['from', 'of'])

  expect(callsKnown('Point::new(1)', 'new', ['Point'])).toBe(true)
  expect(callsKnown('Vec::new()', 'new', ['Point'])).toBe(false)
  expect(callsKnown('new Map()', 'new', [])).toBe(false)
  expect(callsKnown('tidy', 'tidy', [])).toBe(true)
})

test('used T24 괄호로 부르는 언어의 파일에서는 이름 뒤에 괄호가 있을 때만 센다 — 값의 이름표 · 변수 · 가져오기는 부른 것이 아니다. 셸은 전과 같다', () => {
  for (const path of ['/p/a.ts', '/p/a.test.tsx', 'core/src/point.rs', 'tool.py', 'x.go', 'App.vue']) expect(isParenCallPath(path)).toBe(true)
  for (const path of ['/p/hooks/x.sh', 'bin/tool', 'Makefile', 'x.rb', 'notes.md', '']) expect(isParenCallPath(path)).toBe(false)

  const names = ['tidy', 'wrap']
  const notCalled = 'import { tidy } from "./t"\nconst state = { tidy: 0, wrap }\nlet wrap: Wrap\n// tidy the wrap\n'
  expect(usedNames(notCalled, names, [], {}, true)).toEqual([])
  // the same writing in a file whose language is not known to call with a parenthesis: a whole word, as before
  expect(usedNames(notCalled, names, [], {}, false)).toEqual(['tidy', 'wrap'])
  expect(usedNames(notCalled, names, [])).toEqual(['tidy', 'wrap'])

  expect(usedNames('const t = tidy(s)', names, [], {}, true)).toEqual(['tidy'])
  expect(usedNames('const t = model.tidy<string>(s)\nlet w = text::wrap::<u8>(s);', names, [], {}, true)).toEqual(['tidy', 'wrap'])
  expect(usedNames('const t = tidy (s)', names, [], {}, true)).toEqual(['tidy'])
  // a longer name is another function; a function handed over by name is not counted here (no parenthesis after it)
  expect(usedNames('const t = untidy(s) + tidyAll(s)', names, [], {}, true)).toEqual([])
  expect(usedNames('const all = rows.map(tidy)', names, [], {}, true)).toEqual([])

  // a shell file: a call has no parenthesis
  expect(usedNames('line="$(scv_step_line "$tool")"', ['scv_step_line'], [], {}, isParenCallPath('/p/core/hooks/x.sh'))).toEqual(['scv_step_line'])
  // a type's function keeps its rule in any file
  expect(callsKnown('let p = Point::new(1);', 'new', ['Point'], true)).toBe(true)
  expect(callsKnown('let p = Point::new(1);', 'new', ['Point'], false)).toBe(true)
})
