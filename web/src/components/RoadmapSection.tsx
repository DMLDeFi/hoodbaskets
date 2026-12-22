interface RoadmapPhase {
  phase: string
  status: string
  title: string
  items: string[]
  cardClass: string
  phaseClass: string
  badgeClass: string
  spanClass?: string
  listClass?: string
}

const ROADMAP_PHASES: RoadmapPhase[] = [
  {
    phase: 'Phase 1',
    status: 'Active',
    title: 'Foundation (Testnet polish)',
    items: [
      'Public roadmap page and docs',
      'Faucet and onboarding improvements',
      'Contract audit prep, plus a public bug bounty',
      'More flagship baskets (e.g. Semis, Defensive, Dividend)',
    ],
    cardClass:
      'border-emerald-500/40 bg-emerald-500/[0.06] hover:border-emerald-500/60',
    phaseClass: 'text-emerald-700 dark:text-emerald-400',
    badgeClass: 'bg-emerald-600 text-white',
  },
  {
    phase: 'Phase 2',
    status: 'Next',
    title: 'Community Expansion',
    items: [
      'Promotional Collaborations: KOL and creator campaigns, testnet quests with points, leaderboards, giveaways, and a "Top Basket Creator" contest in Factory Studio.',
      'Mutual and B2B Collaborations: partnerships with other Robinhood Chain projects, cross-promos and co-hosted events, and integrations with wallets, dashboards and oracle providers.',
      'Ambassador program and a Discord/Telegram community hub',
    ],
    cardClass:
      'border-black/10 bg-black/[0.015] hover:border-black/25 dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-white/25',
    phaseClass: 'text-neutral-700 dark:text-neutral-300',
    badgeClass: 'bg-black/5 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
  },
  {
    phase: 'Phase 3',
    status: 'Planned',
    title: 'Mainnet Launch',
    items: [
      'Chainlink oracle and USDG settlement',
      'Security audit completed and published',
      'Mainnet launch with the three flagship vaults',
      'Fee dashboard and transparent treasury reporting',
    ],
    cardClass:
      'border-black/10 bg-black/[0.015] hover:border-black/25 dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-white/25',
    phaseClass: 'text-neutral-700 dark:text-neutral-300',
    badgeClass: 'bg-black/5 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
  },
  {
    phase: 'Phase 4',
    status: 'Planned',
    title: 'Product Growth',
    items: [
      'Creator revenue share, so basket builders earn from the vaults they deploy',
      'Basket leaderboard and performance analytics',
      'Automated rebalancing keepers or AI agents',
      'Mobile-friendly app and portfolio tracker',
    ],
    cardClass:
      'border-black/10 bg-black/[0.015] hover:border-black/25 dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-white/25',
    phaseClass: 'text-neutral-700 dark:text-neutral-300',
    badgeClass: 'bg-black/5 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
  },
  {
    phase: 'Phase 5',
    status: 'Future',
    title: 'Ecosystem',
    items: [
      'Baskets usable as collateral or in lending and DeFi integrations',
      'Governance token or community voting on new baskets and fees',
      'Public API and SDK for other apps to build on HoodBaskets',
      'Themed baskets (AI, energy, crypto-linked equities) as new Stock Tokens arrive',
    ],
    cardClass:
      'border-black/10 bg-black/[0.015] hover:border-black/25 dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-white/25',
    phaseClass: 'text-neutral-700 dark:text-neutral-300',
    badgeClass: 'bg-black/5 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
    spanClass: 'md:col-span-2 lg:col-span-2',
    listClass: 'grid gap-1.5 sm:grid-cols-2',
  },
]

export function RoadmapSection() {
  return (
    <section
      id="roadmap"
      className="scroll-mt-20 rounded-3xl border border-black/10 bg-white/80 p-6 shadow-none sm:p-8 dark:border-white/10 dark:bg-white/[0.03]"
    >
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight sm:text-xl">Roadmap</h2>
          <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
            Path from Robinhood Chain Testnet (46630) to full mainnet ecosystem
          </p>
        </div>
        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
          Phase 1 Active
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {ROADMAP_PHASES.map((entry) => (
          <div
            key={entry.phase}
            className={`rounded-2xl border p-4 shadow-none transition-all duration-300 ease-in hover:-translate-y-0.5 ${entry.cardClass} ${entry.spanClass ?? ''}`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider uppercase">
              <span className={entry.phaseClass}>{entry.phase}</span>
              <span className={`rounded px-1.5 py-0.5 text-[10px] ${entry.badgeClass}`}>
                {entry.status}
              </span>
            </div>
            <h3 className="mt-2 text-sm font-semibold">{entry.title}</h3>
            <ul
              className={`mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300 ${
                entry.listClass ?? 'space-y-1.5'
              }`}
            >
              {entry.items.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}

export function RoadmapView() {
  return (
    <main className="min-h-0 overflow-auto p-4">
      <div className="mx-auto max-w-6xl">
        <RoadmapSection />
      </div>
    </main>
  )
}
