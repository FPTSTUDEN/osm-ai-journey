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
  chat: 'M5 5h14v10H10l-5 4z',
  lock: 'M13 15V8c0-2.8-2.2-5-5-5S3 5.2 3 8v7H2v5h14v-5zM7 8c0-1.7 1.3-3 3-3s3 1.3 3 3v7H7z',
  check: 'M20 6l-8 8-4-4-1.5 1.5 5.5 5.5L22 12z',
  sun: 'M12 3c1.5 0 3 0.8 3.6 2l1.6-1.2c-1-1.3-2.6-2-4.2-2-3.3 0-6 2.7-6 6s2.7 6 6 6c1.6 0 3.2-0.7 4.2-2l-1.6-1.2c-0.6-1.2-2.1-2-3.6-2-3.3 0-6-2.7-6-6s2.7-6 6-6zM12 16.5c-2.5 0-4.5-2-4.5-4.5S9.5 7.5 12 7.5 16.5 9.5 16.5 12 14.5 16.5 12 16.5z',
  cloud: 'M19.3 5c0-2.8-2.3-5-5-5-1.4 0-2.7 0.6-3.6 1.5l-1-1c-0.7-0.7-1.8-1-2.8-1-3.3 0-6 2.7-6 6s2.7 6 6 6c1.4 0 2.7-0.5 3.6-1.3l1 1c0.7 0.7 1.8 1 2.8 1 3.3 0 6-2.7 6-6 0-1.2-0.4-2.3-1-3.2z',
  snowflake: 'M12 2l-1 4h-4l2 3-3 1 3 1 2-3h-4l-1 4 4-1-3-2-3 2-4-1 1-4-4 1-1-4h4l-2-3 3-1-3-1-2 3h4l1-4z',
  leaf: 'M3 12c0-3.9 2.1-7.2 5.2-8.8l2.6 2.6c-1.6 3.1-1 7 1.3 9.6l3.7 3.7c2.6-2.3 6.5-2.9 9.6-1.3l2.6-2.6c-1.6-3.1-4.9-5.2-8.8-5.2z',
  more: 'M12 16c0.6 0 1 0.4 1 1s-0.4 1-1 1-1-0.4-1-1 0.4-1 1-1zM12 8c0.6 0 1 0.4 1 1s-0.4 1-1 1-1-0.4-1-1 0.4-1 1-1zM12 4c0.6 0 1 0.4 1 1s-0.4 1-1 1-1-0.4-1-1 0.4-1 1-1z',
  pin: 'M12 2c-4 0-7.5 3.4-7.5 7.6 0 3.2 3.4 6.8 7.2 8.5 0.4 0.2 0.9 0.2 1.3 0 3.8-1.7 7.2-5.3 7.2-8.5 0-4.2-3.5-7.6-7.5-7.6zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`icon ${className ?? ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  )
}
