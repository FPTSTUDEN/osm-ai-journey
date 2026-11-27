/**
 * Line icons drawn as inline SVG. They replace Unicode symbols (⌖ ✦ ◷ ⚙ ⌕ ↗) that rendered as empty boxes
 * on systems whose fonts lack those glyphs. Icons are decorative: the button around them carries the label.
 */
const PATHS = {
  map: 'M3 6.5 8.5 4l7 2.5L21 4v13.5L15.5 20l-7-2.5L3 20zM8.5 4v13.5M15.5 6.5V20',
  place: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  journal: 'M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17zM5 17a2.5 2.5 0 0 1 2.5-2.5H19M9 8.5h6',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13.5l1.6 1-2 3.4-1.8-.7a7.6 7.6 0 0 1-2.2 1.3L14.7 21h-4l-.3-2.5a7.6 7.6 0 0 1-2.2-1.3l-1.8.7-2-3.4 1.6-1a7.8 7.8 0 0 1 0-3l-1.6-1 2-3.4 1.8.7a7.6 7.6 0 0 1 2.2-1.3L10.7 3h4l.3 2.5a7.6 7.6 0 0 1 2.2 1.3l1.8-.7 2 3.4-1.6 1a7.8 7.8 0 0 1 0 3z',
  brand: 'M12 2.5l2.2 7.3 7.3 2.2-7.3 2.2-2.2 7.3-2.2-7.3-7.3-2.2 7.3-2.2z',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8',
  send: 'M5 12h13M12.5 6l6 6-6 6',
  stop: 'M7 7h10v10H7z',
  bookmark: 'M6.5 3.5h11v17L12 16.5l-5.5 4z',
  layers: 'M12 3.5 21 8l-9 4.5L3 8zM3 12l9 4.5 9-4.5M3 16l9 4.5 9-4.5',
  eye: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  door: 'M6 21V4h11v17M3 21h18M13 12h.01',
  seat: 'M6 12V5M6 12h12v3M8 15v5M16 15v5M18 12V9',
  walk: 'M13 4.5a1.8 1.8 0 1 0 0 .01zM10 21l2-6-2-3 1-4 3 2 2 3M8 12l2-4',
  footsteps: 'M8 3c1.7 0 2.6 1.9 2.4 4.2-.2 2-1 3.3-2.4 3.3S5.8 9.2 5.6 7.2C5.4 4.9 6.3 3 8 3zM6 12.5h4.2l-.3 2.2c-.2 1.2-1 1.8-1.9 1.8s-1.7-.6-1.9-1.8zM16 7c1.7 0 2.6 1.9 2.4 4.2-.2 2-1 3.3-2.4 3.3s-2.2-1.3-2.4-3.3C13.4 8.9 14.3 7 16 7zM14 16.5h4.2l-.3 2.2c-.2 1.2-1 1.8-1.9 1.8s-1.7-.6-1.9-1.8z',
  chat: 'M5 5h14v10H10l-5 4z',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  sun: 'M3 17h18M7 17a5 5 0 0 1 10 0M12 5v3M5.6 9.6l1.8 1.8M18.4 9.6l-1.8 1.8',
  cloud: 'M7 17h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.5A3.3 3.3 0 0 0 7 17zM9 20l-1 2M13 20l-1 2M17 20l-1 2',
  snowflake: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5',
  leaf: 'M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  pin: 'M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM12 12a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z',
  refresh: 'M20 11a8 8 0 0 0-14.3-4.5M4 13a8 8 0 0 0 14.3 4.5M5 3v4h4M19 21v-4h-4',
  eyeoff: 'M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a16 16 0 0 1-3 3.4M6.6 7.6C4.3 9.2 3 12 3 12s4 6 9 6a8.6 8.6 0 0 0 3.4-.7',
  close: 'M6 6l12 12M18 6 6 18',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`icon ${className ?? ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  )
}
