import type { RunStats } from '@/features/sky-racer/rules'

export type RankingEntry = {
  rank: number
  name: string
  score: number
  section: number
  achievedAt: string
  isMe: boolean
}

export type Ranking = { entries: RankingEntry[]; me: RankingEntry | null }

export type SavedFlight = {
  score: number
  bestScore: number
  previousBest: number | null
  isRecord: boolean
  rank: number
}

export type GameResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string }

type ApiEntry = {
  rank: number
  name: string
  score: number
  section: number
  achieved_at: string
  is_me: boolean
}

type ApiPayload = {
  ok: boolean
  code: string
  run_id?: string
  score?: number
  best_score?: number
  previous_best?: number | null
  is_record?: boolean
  rank?: number
  entries?: ApiEntry[]
  me?: ApiEntry | null
}

const MESSAGES: Record<string, string> = {
  signed_out: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
  run_not_found: '이 비행 기록을 찾을 수 없습니다.',
  run_expired: '다른 창에서 새 비행을 시작했거나 시간이 지나 저장할 수 없습니다.',
  score_rejected: '비행 기록이 확인되지 않아 저장하지 않았습니다.',
  network: '네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
}

const messageOf = (code: string) =>
  MESSAGES[code] ?? '게임 기록 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.'

async function call<T>(path: string, body: unknown, pick: (payload: ApiPayload) => T): Promise<GameResult<T>> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    })
    const payload = (await response.json()) as ApiPayload
    if (payload.ok) return { ok: true, data: pick(payload) }
    return { ok: false, code: payload.code, message: messageOf(payload.code) }
  } catch {
    return { ok: false, code: 'network', message: messageOf('network') }
  }
}

const toEntry = (entry: ApiEntry): RankingEntry => ({
  rank: entry.rank,
  name: entry.name,
  score: entry.score,
  section: entry.section,
  achievedAt: entry.achieved_at,
  isMe: entry.is_me,
})

export const startFlight = () => call<string>('/api/game/start', {}, (payload) => payload.run_id ?? '')

export const finishFlight = (runId: string, stats: RunStats, score: number) =>
  call<SavedFlight>('/api/game/finish', {
    runId,
    score,
    playMs: stats.playMs,
    boostMs: stats.boostMs,
    dashMs: stats.dashMs,
    boosters: stats.boosters,
    rings: stats.rings,
    boostedRings: stats.boostedRings,
  }, (payload) => ({
    score: payload.score ?? 0,
    bestScore: payload.best_score ?? 0,
    previousBest: payload.previous_best ?? null,
    isRecord: payload.is_record === true,
    rank: payload.rank ?? 0,
  }))

export const fetchRanking = () =>
  call<Ranking>('/api/game/ranking', {}, (payload) => ({
    entries: (payload.entries ?? []).map(toEntry),
    me: payload.me ? toEntry(payload.me) : null,
  }))
