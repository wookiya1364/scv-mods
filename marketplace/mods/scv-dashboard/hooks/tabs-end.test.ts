import { expect, test } from 'claude-code/testing'

import { jobsEndedByFlight, jobsEndedByTabs } from './model'

const job = (id: string, kind: 'command' | 'terminal', title: string) => ({ id, title, kind, startedAt: 100, changedAt: 100 })

const board = { jobs: [job('tab:t1', 'terminal', '멈춘 탭 명령'), job('tab:t2', 'terminal', '도는 탭 명령'), job('b1', 'command', '셸 명령')], extra: 0 }

test('tabs-end T1 멈춘 탭의 명령만 끝난다 — 도는 탭 · 셸 명령은 그대로', () => {
  const got = jobsEndedByTabs(board, [
    { id: 't1', isRunning: false },
    { id: 't2', isRunning: true },
  ])
  expect(got.ended.map(one => one.id)).toEqual(['tab:t1'])
  expect(got.board.jobs.map(one => one.id)).toEqual(['tab:t2', 'b1'])
})

test('tabs-end T2 목록이 비었거나 탭을 모르거나 도는지 모르면 그대로', () => {
  expect(jobsEndedByTabs(board, []).board).toEqual(board)
  expect(jobsEndedByTabs(board, [{ id: 't9', isRunning: false }]).ended).toEqual([])
  expect(jobsEndedByTabs(board, [{ id: 't1', isRunning: null }]).ended).toEqual([])
})

test('tabs-end T3 엔진 목록 정리는 탭 명령을 여전히 건드리지 않는다', () => {
  expect(jobsEndedByFlight(board, [], 500).ended.map(one => one.id)).toEqual(['b1'])
})
