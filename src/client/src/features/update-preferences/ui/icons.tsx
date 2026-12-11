// Icônes de Parametres-Telephone-Preferences, 16 px, trait 1,8.
const ICON = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  'aria-hidden': true,
} as const

export function SunIcon() {
  return (
    <svg {...ICON}>
      <circle cx="12" cy="12" r="3.8" />
      <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" />
    </svg>
  )
}

export function MoonIcon() {
  return (
    <svg {...ICON} strokeLinejoin="round">
      <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" />
    </svg>
  )
}

export function MonitorIcon() {
  return (
    <svg {...ICON} strokeLinejoin="round">
      <rect x="3" y="4.5" width="18" height="12" rx="2" />
      <path d="M9 20h6M12 16.5V20" />
    </svg>
  )
}

export function ComfortableIcon() {
  return (
    <svg {...ICON}>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  )
}

export function CompactIcon() {
  return (
    <svg {...ICON}>
      <path d="M4 5h16M4 9.7h16M4 14.3h16M4 19h16" />
    </svg>
  )
}
