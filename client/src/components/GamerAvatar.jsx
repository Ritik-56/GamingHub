export const DEFAULT_AVATAR_ID = 'cyber_knight';

export const GAMER_AVATARS = [
  { id: 'cyber_knight',   label: 'Cyber Knight',   bg: '#1c140d', ring: '#f97316', fg: '#fb923c', glyph: 'visor' },
  { id: 'neon_samurai',   label: 'Neon Samurai',   bg: '#1f1016', ring: '#f43f5e', fg: '#fda4af', glyph: 'samurai' },
  { id: 'phantom_sniper', label: 'Phantom Sniper', bg: '#0f1b24', ring: '#38bdf8', fg: '#7dd3fc', glyph: 'scope' },
  { id: 'arcade_bot',     label: 'Arcade Bot',     bg: '#161a26', ring: '#a78bfa', fg: '#c4b5fd', glyph: 'bot' },
  { id: 'flame_oni',      label: 'Flame Oni',      bg: '#24110b', ring: '#ef4444', fg: '#fca5a5', glyph: 'oni' },
  { id: 'stealth_ninja',  label: 'Stealth Ninja',  bg: '#14171a', ring: '#94a3b8', fg: '#e2e8f0', glyph: 'ninja' },
  { id: 'volt_striker',   label: 'Volt Striker',   bg: '#1d190b', ring: '#eab308', fg: '#fde047', glyph: 'bolt' },
  { id: 'apex_dragon',    label: 'Apex Dragon',    bg: '#1a1120', ring: '#f97316', fg: '#fdba74', glyph: 'dragon' },
  { id: 'chrono_mage',    label: 'Chrono Mage',    bg: '#121829', ring: '#60a5fa', fg: '#93c5fd', glyph: 'rune' },
  { id: 'titan_mech',     label: 'Titan Mech',     bg: '#18181b', ring: '#fb923c', fg: '#fed7aa', glyph: 'mech' },
  { id: 'shadow_wolf',    label: 'Shadow Wolf',    bg: '#111c19', ring: '#22c55e', fg: '#86efac', glyph: 'wolf' },
  { id: 'pixel_king',     label: 'Pixel King',     bg: '#21190c', ring: '#fbbf24', fg: '#fef08a', glyph: 'crown' },
];

function AvatarGlyph({ glyph, fg, ring }) {
  switch (glyph) {
    case 'visor':
      return (
        <>
          <path d="M18 38 C18 22 25 14 32 14 C39 14 46 22 46 38 L42 48 H22 Z" fill="none" stroke={fg} strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M21 29 H43 L40 35 H24 Z" fill={ring} />
          <path d="M32 14 V22" stroke={fg} strokeWidth="2.5" strokeLinecap="round" />
        </>
      );
    case 'samurai':
      return (
        <>
          <path d="M16 20 L26 26 L32 14 L38 26 L48 20" fill="none" stroke={ring} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M21 29 C21 24 43 24 43 29 V41 L32 49 L21 41 Z" fill="none" stroke={fg} strokeWidth="2.5" />
          <path d="M25 34 H39" stroke={ring} strokeWidth="2.5" strokeLinecap="round" />
        </>
      );
    case 'scope':
      return (
        <>
          <circle cx="32" cy="32" r="14" fill="none" stroke={fg} strokeWidth="2.5" />
          <circle cx="32" cy="32" r="6" fill="none" stroke={ring} strokeWidth="2.5" />
          <path d="M32 14 V22 M32 42 V50 M14 32 H22 M42 32 H50" stroke={fg} strokeWidth="2.5" strokeLinecap="round" />
        </>
      );
    case 'bot':
      return (
        <>
          <rect x="18" y="20" width="28" height="24" rx="6" fill="none" stroke={fg} strokeWidth="2.5" />
          <circle cx="26" cy="31" r="3" fill={ring} />
          <circle cx="38" cy="31" r="3" fill={ring} />
          <path d="M26 39 H38 M32 13 V20" stroke={fg} strokeWidth="2.5" strokeLinecap="round" />
        </>
      );
    case 'oni':
      return (
        <>
          <path d="M20 20 L25 27 M44 20 L39 27" stroke={ring} strokeWidth="3" strokeLinecap="round" />
          <path d="M20 28 C20 22 44 22 44 28 V40 L32 49 L20 40 Z" fill="none" stroke={fg} strokeWidth="2.5" />
          <path d="M25 32 L29 34 M39 32 L35 34 M27 41 H37" stroke={ring} strokeWidth="2.5" strokeLinecap="round" />
        </>
      );
    case 'ninja':
      return (
        <>
          <circle cx="32" cy="32" r="14" fill="none" stroke={fg} strokeWidth="2.5" />
          <rect x="20" y="26" width="24" height="9" rx="3" fill="#0d0d0d" stroke={ring} strokeWidth="2" />
          <circle cx="27" cy="30.5" r="2" fill={ring} />
          <circle cx="37" cy="30.5" r="2" fill={ring} />
        </>
      );
    case 'bolt':
      return (
        <path
          d="M35 14 L20 34 H31 L28 50 L44 29 H33 Z"
          fill={ring}
          stroke={fg}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      );
    case 'dragon':
      return (
        <>
          <path d="M18 44 L23 24 L32 16 L41 24 L46 44 L32 38 Z" fill="none" stroke={fg} strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M27 29 L32 34 L37 29" fill="none" stroke={ring} strokeWidth="2.5" strokeLinecap="round" />
        </>
      );
    case 'rune':
      return (
        <>
          <polygon points="32,14 48,32 32,50 16,32" fill="none" stroke={fg} strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="32" cy="32" r="5" fill={ring} />
        </>
      );
    case 'mech':
      return (
        <>
          <polygon points="22,18 42,18 47,30 40,46 24,46 17,30" fill="none" stroke={fg} strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M22 30 H42 M28 38 H36" stroke={ring} strokeWidth="2.8" strokeLinecap="round" />
        </>
      );
    case 'wolf':
      return (
        <>
          <path d="M19 18 L26 26 H38 L45 18 L44 37 L32 48 L20 37 Z" fill="none" stroke={fg} strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M25 31 L29 33 M39 31 L35 33" stroke={ring} strokeWidth="2.5" strokeLinecap="round" />
        </>
      );
    case 'crown':
    default:
      return (
        <>
          <path d="M17 42 L20 22 L28 31 L32 19 L36 31 L44 22 L47 42 Z" fill="none" stroke={fg} strokeWidth="2.5" strokeLinejoin="round" />
          <rect x="18" y="42" width="28" height="4" rx="2" fill={ring} />
        </>
      );
  }
}

export default function GamerAvatar({ avatarId, size = 48, className = '' }) {
  const cfg = GAMER_AVATARS.find((a) => a.id === avatarId) || GAMER_AVATARS[0];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`gamer-avatar-svg ${className}`}
      role="img"
      aria-label={cfg.label}
      style={{
        borderRadius: '50%',
        background: cfg.bg,
        border: `2px solid ${cfg.ring}`,
        flexShrink: 0,
        display: 'block',
      }}
    >
      <circle cx="32" cy="32" r="27" fill="none" stroke={cfg.ring} strokeOpacity="0.22" strokeWidth="1.5" />
      <AvatarGlyph glyph={cfg.glyph} fg={cfg.fg} ring={cfg.ring} />
    </svg>
  );
}
