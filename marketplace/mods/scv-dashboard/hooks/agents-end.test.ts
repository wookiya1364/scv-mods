import { expect, test } from 'claude-code/testing'

import { agentsEndedByFlight } from './model'

const agent = (id: string, more: Record<string, unknown> = {}) => ({ id, name: id, tool: 'Bash', target: 'x', at: 100, startedAt: 100, outcome: null, endedAt: null, ...more })

const team = [agent('gone'), agent('flying'), agent('listed'), agent('new', { startedAt: 500, at: 500 }), agent('idle', { outcome: 'idle' as const, endedAt: 200 }), agent('', {})]

test('agents-end T1 두 목록 어디에도 없는 일하는 에이전트만 끝 — 날고 있는 것 · 엔진이 아는 것 · 막 시작한 것 · 쉬는 것은 그대로', () => {
  const got = agentsEndedByFlight(team, [{ id: 'flying', type: 'subagent', status: 'running' }], ['listed', 'idle'], 500)
  expect(got.ended.map(one => one.id)).toEqual(['gone'])
  expect(got.agents.map(one => [one.id, one.outcome ?? null])).toEqual([
    ['gone', 'done'],
    ['flying', null],
    ['listed', null],
    ['new', null],
    ['idle', 'idle'],
    ['', null],
  ])
  expect(got.agents[0]).toMatchObject({ endedAt: 500, tool: '', target: '' })
})

test('agents-end T2 엔진 목록을 못 받았거나 에이전트 목록을 못 읽으면 아무것도 닫지 않는다', () => {
  expect(agentsEndedByFlight(team, undefined, [], 500)).toEqual({ agents: team, ended: [] })
  expect(agentsEndedByFlight(team, 'x', [], 500).ended).toEqual([])
  expect(agentsEndedByFlight(team, [], null, 500)).toEqual({ agents: team, ended: [] })
})
