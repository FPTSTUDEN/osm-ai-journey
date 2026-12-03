import { solarTimes } from './mapLook'

export const WAIT_TARGETS = ['dawn', 'morning', 'sunset', 'night'] as const
export type WaitTarget = (typeof WAIT_TARGETS)[number]

export const WAIT_TARGET_LABELS: Record<WaitTarget, string> = {
  dawn: 'dawn',
  morning: 'morning',
  sunset: 'sunset',
  night: 'night',
}

const DAY_MS = 24 * 60 * 60 * 1000
const FIXED_HOURS: Record<WaitTarget, number> = { dawn: 5, morning: 8, sunset: 17, night: 20 }

/** Returns the positive elapsed time to the next requested point in the story day. */
export function storyClockWaitDuration(now: Date, currentOffsetMs: number, target: WaitTarget, coordinates?: [number, number] | null): number {
  const offset = Number.isFinite(currentOffsetMs) && currentOffsetMs > 0 ? currentOffsetMs : 0
  const storyNow = now.getTime() + offset

  if (coordinates) {
    const storyDate = new Date(storyNow)
    const todayUtc = Date.UTC(storyDate.getUTCFullYear(), storyDate.getUTCMonth(), storyDate.getUTCDate())
    for (let day = 0; day < 3; day += 1) {
      const date = new Date(todayUtc + day * DAY_MS)
      const times = solarTimes(date, coordinates)
      if (!times) continue
      const targetMinutes = target === 'dawn' ? times.sunrise - 30
        : target === 'morning' ? times.sunrise + 61
          : target === 'sunset' ? times.sunset
            : times.sunset + 91
      const targetTime = todayUtc + day * DAY_MS + targetMinutes * 60_000
      if (targetTime > storyNow) return targetTime - storyNow
    }
  }

  const localNow = new Date(storyNow)
  const next = new Date(localNow)
  next.setHours(FIXED_HOURS[target], 0, 0, 0)
  if (next.getTime() <= storyNow) next.setDate(next.getDate() + 1)
  return next.getTime() - storyNow
}

export function normalizeStoryClockOffset(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}
