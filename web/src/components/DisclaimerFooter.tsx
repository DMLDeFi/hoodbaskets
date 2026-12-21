interface DisclaimerFooterProps {
  compact?: boolean
}

export function DisclaimerFooter({ compact = false }: DisclaimerFooterProps) {
  return (
    <footer
      className={`border-t border-black/10 bg-white/80 text-center text-[11px] leading-relaxed text-neutral-500 backdrop-blur-md dark:border-white/10 dark:bg-[#0d1017]/80 dark:text-neutral-400 ${
        compact ? 'px-3 py-2' : 'mt-8 px-4 py-5'
      }`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <span>
          Independent open-source protocol built on Robinhood Chain Testnet (46630) — not affiliated
          with, endorsed by, or sponsored by Robinhood Markets, Inc.
        </span>
        <a
          href="https://github.com/DMLDeFi/hoodbaskets"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
        >
          GitHub · MIT Open Source
        </a>
      </div>
    </footer>
  )
}
