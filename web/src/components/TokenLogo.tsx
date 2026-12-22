import type { CSSProperties } from 'react'

interface TokenLogoProps {
  symbol: string
  className?: string
  tone?: 'default' | 'marquee'
}

export interface TokenBrand {
  symbol: string
  name: string
  pillBg: string
  badgeBg: string
  iconColor?: string
}

export const TOKEN_BRANDS: Record<string, TokenBrand> = {
  AMZN: {
    symbol: 'AMZN',
    name: 'Amazon',
    pillBg: '#232F3E',
    badgeBg: '#FF9900',
    iconColor: '#111827',
  },
  TSLA: {
    symbol: 'TSLA',
    name: 'Tesla',
    pillBg: '#CC0000',
    badgeBg: '#990000',
  },
  AMD: {
    symbol: 'AMD',
    name: 'AMD',
    pillBg: '#007A4D',
    badgeBg: '#005A38',
  },
  PLTR: {
    symbol: 'PLTR',
    name: 'Palantir',
    pillBg: '#16181D',
    badgeBg: '#2A2E39',
  },
  NFLX: {
    symbol: 'NFLX',
    name: 'Netflix',
    pillBg: '#E50914',
    badgeBg: '#B20710',
  },
  SPY: {
    symbol: 'SPY',
    name: 'S&P 500',
    pillBg: '#0A58A8',
    badgeBg: '#073F7A',
  },
  WETH: {
    symbol: 'WETH',
    name: 'Ether',
    pillBg: '#627EEA',
    badgeBg: '#465EC2',
  },
  USDC: {
    symbol: 'USDC',
    name: 'USD Coin',
    pillBg: '#2775CA',
    badgeBg: '#1B589E',
  },
  USDG: {
    symbol: 'USDG',
    name: 'Global Dollar',
    pillBg: '#0D9488',
    badgeBg: '#0A7067',
  },
}

export const TRADABLE_PILLS: TokenBrand[] = [
  TOKEN_BRANDS.AMZN,
  TOKEN_BRANDS.TSLA,
  TOKEN_BRANDS.AMD,
  TOKEN_BRANDS.PLTR,
  TOKEN_BRANDS.NFLX,
  TOKEN_BRANDS.SPY,
  TOKEN_BRANDS.WETH,
  TOKEN_BRANDS.USDC,
]

export function TokenLogo({ symbol, className = 'size-5', tone = 'default' }: TokenLogoProps) {
  const sym = symbol.toUpperCase()
  const toneClass =
    tone === 'marquee'
      ? 'bg-white/12 text-white ring-1 ring-white/20'
      : 'bg-neutral-900 text-white ring-1 ring-black/10 dark:bg-neutral-800 dark:text-neutral-100 dark:ring-white/15'

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full ${toneClass} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="size-[64%]" fill="none">
        {sym === 'TSLA' && (
          <path
            d="M4.5 7.5c5-1.5 10-1.5 15 0M12 8.5v10.5M8.2 8.2 12 10.2l3.8-2"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {sym === 'AMZN' && (
          <path
            d="M6 13.5c3.5 2.7 8.2 2.7 11.8 0M16 12l2.4 1.4-1 2.4M8.5 10.5l3.5-5 3.5 5"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {sym === 'AMD' && (
          <path
            d="M6.5 6.5h11v11L13.8 13.8v-3.6h-3.6L6.5 6.5Zm0 11 3.7-3.7h3.6l-3.7 3.7H6.5Z"
            fill="currentColor"
          />
        )}
        {sym === 'PLTR' && (
          <>
            <circle cx="12" cy="9.5" r="4.2" stroke="currentColor" strokeWidth="2.2" />
            <path
              d="M7.5 18.5 12 16l4.5 2.5"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}
        {sym === 'NFLX' && (
          <path
            d="M7.5 18.5V5.5l9 13V5.5"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {sym === 'SPY' && (
          <path
            d="M5 16l4.5-4.5 3.5 3 6-6.5M15 8h4v4"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {sym === 'WETH' && (
          <path
            d="M12 4 6.5 12.2 12 15.5l5.5-3.3L12 4Zm0 13.2L6.5 14 12 20l5.5-6-5.5 3.2Z"
            fill="currentColor"
          />
        )}
        {(sym === 'USDC' || sym === 'USDG') && (
          <path
            d="M12 5.5v13M15 8.5c0-1.2-1.3-2-3-2s-3 .8-3 2 1.2 1.8 3 2.2c1.8.4 3 1 3 2.3s-1.3 2-3 2-3-.8-3-2"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        )}
      </svg>
    </span>
  )
}

export function TokenMarqueeRow({
  shift,
  seconds,
  reverse = false,
}: {
  shift: number
  seconds: number
  reverse?: boolean
}) {
  const pills = [...TRADABLE_PILLS, ...TRADABLE_PILLS].map(
    (_, i) => TRADABLE_PILLS[(i + shift) % TRADABLE_PILLS.length],
  )
  return (
    <div
      data-glass-marquee
      className="flex w-max"
      style={
        {
          '--glass-marquee-duration': `${seconds}s`,
          animationDirection: reverse ? 'reverse' : undefined,
        } as CSSProperties
      }
    >
      {[0, 1].map((half) => (
        <div key={half} className="flex gap-3 pr-3">
          {pills.map((item, i) => (
            <span
              key={i}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-black/15 bg-neutral-900 pr-4 pl-2 text-xs font-semibold text-white shadow-none dark:border-white/15 dark:bg-neutral-800/95 dark:text-neutral-100"
            >
              <TokenLogo symbol={item.symbol} tone="marquee" className="size-6" />
              <span>{item.symbol}</span>
              <span aria-hidden className="text-white/60">
                ·
              </span>
              <span className="font-normal text-white/90">{item.name}</span>
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}
