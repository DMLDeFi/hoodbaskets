import { useMemo, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
  GlassDialogTrigger,
} from '@/components/liquid-glass/glass-dialog'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import type { CreateBasketPayload, TokenWithBalance } from '@/lib/api'
import { PlusIcon } from './Icons'
import { TokenLogo } from './TokenLogo'

export interface CreateBasketDialogProps {
  tokens: TokenWithBalance[]
  walletAddress?: string
  onCreateBasket: (payload: CreateBasketPayload) => Promise<void>
}

const FLAT_INPUT_OPTICS = { shadow: 0 } as const

export function CreateBasketDialog({
  tokens,
  walletAddress,
  onCreateBasket,
}: CreateBasketDialogProps) {
  const equities = useMemo(() => tokens.filter((t) => !t.is_settlement), [tokens])
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('Semis & AI')
  const [symbol, setSymbol] = useState('H-SEMI')
  const [weights, setWeights] = useState<Record<string, number>>({
    AMD: 5000,
    PLTR: 3000,
    AMZN: 2000,
  })
  const [busy, setBusy] = useState(false)

  const totalBps = Object.values(weights).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
  const activeCount = Object.values(weights).filter((w) => w > 0).length
  const canDeploy = name.trim().length >= 3 && symbol.trim().length >= 2 && totalBps === 10_000 && activeCount >= 2

  const toggleToken = (sym: string) => {
    setWeights((prev) => {
      const next = { ...prev }
      if (next[sym] && next[sym] > 0) {
        delete next[sym]
      } else {
        next[sym] = 2500
      }
      return next
    })
  }

  const handleCreate = async () => {
    if (!canDeploy) return
    setBusy(true)
    try {
      const targets = Object.entries(weights)
        .filter(([, bps]) => bps > 0)
        .map(([sym, bps]) => ({ symbol: sym, target_bps: bps }))
      await onCreateBasket({
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        description: 'Custom Stock Token index deployed via quick factory dialog.',
        targets,
        initial_seed_usd: 25_000,
        creator_wallet: walletAddress,
      })
      setOpen(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassDialog open={open} onOpenChange={setOpen}>
      <GlassDialogTrigger
        size="md"
        material="tinted"
        aria-label="New Basket"
        className="mx-auto w-fit bg-emerald-700 px-5 text-white shadow-none dark:bg-emerald-600 dark:text-white"
        icon={<PlusIcon />}
        iconPosition="start"
      >
        New Basket
      </GlassDialogTrigger>
      <GlassDialogContent>
        <GlassDialogTitle>Deploy Custom Stock Basket</GlassDialogTitle>
        <GlassDialogDescription>
          Pick 2–6 Robinhood Chain Stock Tokens summing to 10,000 bps (100%).
        </GlassDialogDescription>

        <div className="min-h-0 space-y-3 overflow-y-auto py-1">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <GlassInput
              size="md"
              aria-label="Basket Name"
              placeholder="Basket Name"
              value={name}
              onValueChange={setName}
              optics={FLAT_INPUT_OPTICS}
              className="w-full shadow-none"
            />
            <GlassInput
              size="md"
              aria-label="Basket Symbol"
              placeholder="Symbol (e.g. H-SEMI)"
              value={symbol}
              onValueChange={setSymbol}
              optics={FLAT_INPUT_OPTICS}
              className="w-full shadow-none"
            />
          </div>

          <div className="space-y-1.5">
            {equities.map((t) => {
              const bps = weights[t.symbol] ?? 0
              const enabled = bps > 0
              return (
                <div
                  key={t.symbol}
                  className="flex items-center justify-between gap-2 rounded-xl border border-black/8 bg-black/[0.03] px-3 py-1.5 text-xs dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <button
                    type="button"
                    aria-pressed={enabled}
                    onClick={() => toggleToken(t.symbol)}
                    className="flex cursor-pointer items-center gap-2 rounded-md text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    <TokenLogo
                      symbol={t.symbol}
                      className={`size-5 ${enabled ? 'opacity-100' : 'opacity-35'}`}
                    />
                    <span>{t.symbol}</span>
                  </button>
                  {enabled ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        aria-label={`${t.symbol} target weight in basis points`}
                        step="500"
                        min="500"
                        max="9500"
                        value={bps}
                        onChange={(e) =>
                          setWeights((prev) => ({
                            ...prev,
                            [t.symbol]: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                          }))
                        }
                        className="w-20 rounded-lg border border-black/15 bg-white/70 px-2 py-1 text-right font-mono text-xs shadow-none outline-none transition-colors duration-300 ease-in focus:border-emerald-500 dark:border-white/15 dark:bg-black/40 dark:focus:border-emerald-400"
                      />
                      <span className="text-[11px] opacity-60">bps</span>
                    </div>
                  ) : (
                    <span className="text-[11px] opacity-50">Excluded</span>
                  )}
                </div>
              )
            })}
          </div>

          <div className="flex items-center justify-between text-xs font-medium">
            <span>Total Allocation</span>
            <span
              className={
                totalBps === 10_000
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-neutral-500 dark:text-neutral-400'
              }
            >
              {totalBps.toLocaleString()} / 10,000 bps ({(totalBps / 100).toFixed(1)}%)
            </span>
          </div>
        </div>

        <GlassDialogFooter>
          <GlassDialogClose variant="quiet">Cancel</GlassDialogClose>
          <GlassButton
            size="lg"
            material="tinted"
            aria-label="Deploy Vault"
            className="bg-emerald-600 text-white shadow-none"
            disabled={!canDeploy || busy}
            onClick={handleCreate}
          >
            {busy ? 'Deploying…' : 'Deploy Vault'}
          </GlassButton>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  )
}
