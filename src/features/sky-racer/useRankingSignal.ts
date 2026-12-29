import { useEffect, useRef, useState } from 'react'

// Must match the topic and event in supabase/migrations/20261230100000_sky_racer.sql.
const TOPIC = 'sky-racer-ranking'
const EVENT = 'ranking_changed'

// Calls `onChange` when the ranking changed. The signal has no data in it: scores are only
// read through /api/game/ranking, so tables stay closed to the browser.
export function useRankingSignal(onChange: () => void) {
  const [live, setLive] = useState(false)
  const latest = useRef(onChange)

  useEffect(() => {
    latest.current = onChange
  }, [onChange])

  useEffect(() => {
    let timer = 0
    let closed = false
    let leave = () => {}
    // Loaded here so the other pages do not download the Supabase client.
    void import('@/services/supabase/client').then(({ supabase }) => {
      if (closed || !supabase) return
      const channel = supabase
        .channel(TOPIC)
        .on('broadcast', { event: EVENT }, () => {
          // Many scores at once cause a single reload.
          window.clearTimeout(timer)
          timer = window.setTimeout(() => latest.current(), 300)
        })
        .subscribe((status) => {
          if (closed) return
          setLive(status === 'SUBSCRIBED')
          // Catch anything that changed before the connection was ready.
          if (status === 'SUBSCRIBED') latest.current()
        })
      leave = () => void supabase.removeChannel(channel)
    }).catch(() => {
      // The ranking page still refreshes on its own timer.
    })
    return () => {
      closed = true
      window.clearTimeout(timer)
      leave()
    }
  }, [])

  return live
}
