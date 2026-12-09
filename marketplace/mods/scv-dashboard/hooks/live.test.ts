import { expect, test } from 'claude-code/testing'

import { APPLIED_LINE, LIVE_IMPORT_KEY, applyOutcome, importPlan, isLiveRoot, liveArgv, liveRow, liveStoreDir, parseLive, storeFileOf } from './model'

// The fixed folder: the pane read from a folder the engine watches, so that an update reaches every open session
// with no reload. These are its pure parts — what the pane does with them is tested with the pane.

const ran = (stdout: string, exitCode = 0) => ({ exitCode, stdout, stderr: '' })

test('live-folder T1 고정 폴더에서 도는지는 창이 놓인 자리로 안다', () => {
  expect(isLiveRoot('/home/u/.claude/scv-live/scv-dashboard')).toBe(true)
  expect(isLiveRoot('C:\\Users\\u\\.claude\\scv-live\\scv-dashboard')).toBe(true)
  expect(isLiveRoot('/home/u/.claude/plugins/cache/scv-mods/scv-dashboard/0.32.0')).toBe(false)
  expect(isLiveRoot('')).toBe(false)
})

test('live-folder T2 엔진에 묻는 명령 — 상태와 켜기', () => {
  expect(liveArgv('/core', 'status')).toEqual(['bash', '/core/scripts/live.sh', 'status', 'scv-dashboard'])
  expect(liveArgv('/core', 'on')).toEqual(['bash', '/core/scripts/live.sh', 'on', 'scv-dashboard'])
})

test('live-folder T3 엔진의 답 읽기 — 켜짐 · 꺼짐 · 실패 · 엔진 없음', () => {
  expect(parseLive(ran('LIVE: scv-dashboard on /home/u/.claude/scv-live/scv-dashboard\nNEXT: 세션을 한 번 새로 열면 그때부터 듣는다\n'))).toEqual({ state: 'on', line: null })
  expect(parseLive(ran('LIVE: scv-dashboard off\n'))).toEqual({ state: 'off', line: null })
  // a failure leaves it off, and says what the engine said to do next (else its reason)
  expect(parseLive(ran('LIVE: scv-dashboard failed settings-unreadable\nNEXT: 두 줄을 직접 더한다\n', 1))).toEqual({ state: 'off', line: '두 줄을 직접 더한다' })
  expect(parseLive(ran('LIVE: scv-dashboard failed not-installed\n', 1))).toEqual({ state: 'off', line: 'not-installed' })
  // another mod's line is not this pane's
  expect(parseLive(ran('LIVE: other-mod on /x\n'))).toEqual({ state: 'none', line: null })
  // an SCV without that engine: the command fails with no line of its own
  expect(parseLive(ran('', 127))).toEqual({ state: 'none', line: null })
  expect(parseLive(undefined)).toEqual({ state: 'none', line: null })
})

test('live-folder T4 자동 적용 줄 — 꺼짐일 때만 단추가 있다', () => {
  expect(liveRow('none', false)).toBeNull()
  expect(liveRow('off', false)).toEqual({ word: '꺼짐', button: '켜기', hint: '켜면 업데이트가 열린 세션 모두에 입력 없이 적용됨 — 설정 파일에 두 줄을 더함' })
  expect(liveRow('on', false)).toEqual({ word: '새 세션부터', button: null, hint: '이 세션은 켜기 전에 열려 지금은 다시 불러와야 함' })
  // a session whose pane runs from the fixed folder asks the engine nothing: whatever was read before, it is on
  for (const state of ['none', 'off', 'on'] as const) expect(liveRow(state, true)).toEqual({ word: '켜짐', button: null, hint: null })
})

test('live-folder T5 업데이트 뒤 — 올라간 것이 모두 스스로 적용되면 다시 불러오지 않는다', () => {
  const scv = 'RESULT: scv updated 0.112.0 -> 0.113.0 [user]\n'
  const panel = 'RESULT: scv-dashboard updated 0.12.0 -> 0.13.0\n'
  const synced = 'LIVE: scv-dashboard synced 0.13.0\n'
  expect(APPLIED_LINE).toBe('열린 세션 모두에 적용됨')
  // SCV itself: only when its hooks and command texts are relays that stayed the same
  expect(applyOutcome(`${scv}RELAY: same\n`, false)).toBe('applied')
  expect(applyOutcome(`${scv}RELAY: changed\n`, true)).toBe('reload')
  expect(applyOutcome(`${scv}RELAY: none\n`, true)).toBe('reload')
  expect(applyOutcome(scv, true)).toBe('reload')
  // a mod: written into the fixed folder, and this session reads it from there
  expect(applyOutcome(`${panel}${synced}`, true)).toBe('applied')
  expect(applyOutcome(`${panel}${synced}`, false)).toBe('reload')
  expect(applyOutcome(`${panel}LIVE: scv-dashboard unchanged\n`, true)).toBe('reload')
  expect(applyOutcome(panel, true)).toBe('reload')
  expect(applyOutcome(`${panel}LIVE: other-mod synced 1.0.0\n`, true)).toBe('reload')
  // both went up: every one of them must pass
  expect(applyOutcome(`${scv}${panel}${synced}RELAY: same\n`, true)).toBe('applied')
  expect(applyOutcome(`${scv}${panel}${synced}`, true)).toBe('reload')
  expect(applyOutcome(`${scv}${panel}RELAY: same\n`, true)).toBe('reload')
  // nothing went up: nothing was applied
  expect(applyOutcome('RESULT: scv up-to-date 0.112.0\nRELAY: same\n', true)).toBe('reload')
  expect(applyOutcome('', true)).toBe('reload')
})

test('live-folder T6 저장 값 옮김 — 설치본의 저장 파일을 찾고, 없는 키만 옮긴다', () => {
  expect(liveStoreDir('/home/u/.claude/scv-live/scv-dashboard')).toBe('/home/u/.claude/plugins/store')
  expect(liveStoreDir('/home/u/.claude/scv-live/scv-dashboard/')).toBe('/home/u/.claude/plugins/store')
  expect(liveStoreDir('C:\\Users\\u\\.claude\\scv-live\\scv-dashboard')).toBe('C:/Users/u/.claude/plugins/store')
  expect(liveStoreDir('/home/u/.claude/plugins/cache/scv-mods/scv-dashboard/0.32.0')).toBeNull()
  // the installed copy's file: not the fixed folder's own, the usual marketplace first
  expect(storeFileOf(['other_x-1.json', 'scv-dashboard_inline-aa11.json', 'scv-dashboard_zz-22.json', 'scv-dashboard_scv-mods-33.json'])).toBe('scv-dashboard_scv-mods-33.json')
  expect(storeFileOf(['scv-dashboard_zz-22.json', 'scv-dashboard_aa-11.json', 'scv-dashboard_inline-aa11.json'])).toBe('scv-dashboard_aa-11.json')
  expect(storeFileOf(['scv-dashboard_inline-aa11.json', 'scv-dashboard_scv-mods-33.txt', 'scv-dashboard-extra_scv-mods-1.json'])).toBeNull()
  expect(storeFileOf([])).toBeNull()
  // only the keys the new store does not have yet, and never the mark of the move itself
  expect(LIVE_IMPORT_KEY).toBe('live-import')
  expect(importPlan({ a: 1, b: [2], c: null, [LIVE_IMPORT_KEY]: 9 }, ['b'])).toEqual([
    ['a', 1],
    ['c', null],
  ])
  expect(importPlan({ a: 1 }, ['a'])).toEqual([])
  for (const bad of [null, undefined, 'text', 3, [1, 2]]) expect(importPlan(bad, [])).toEqual([])
})
