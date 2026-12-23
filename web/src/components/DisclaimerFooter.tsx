import { useState } from 'react'

export const PROJECT_CA = '0xc77f2dca3ea36764fd35903441a8f9585739cdfc'

interface ProjectCaPillProps {
  compact?: boolean
}

export function ProjectCaPill({ compact = false }: ProjectCaPillProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(PROJECT_CA)
    } catch {
      const el = document.createElement('textarea')
      el.value = PROJECT_CA
      el.setAttribute('readonly', '')
      el.style.position = 'absolute'
      el.style.left = '-9999px'
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label="Copy project contract address"
      className={`inline-flex max-w-full cursor-pointer flex-wrap items-center justify-center gap-2 rounded-full border border-black/10 bg-black/[0.03] transition-colors duration-200 hover:border-black/25 hover:bg-black/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-white/25 dark:hover:bg-white/[0.07] ${
        compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
      }`}
    >
      <span className="font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
        CA
      </span>
      <code className="break-all font-mono text-neutral-900 dark:text-neutral-100">
        {PROJECT_CA}
      </code>
      <span
        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
          copied
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'bg-black/6 text-neutral-600 dark:bg-white/10 dark:text-neutral-300'
        }`}
      >
        {copied ? 'Copied' : 'Copy'}
      </span>
    </button>
  )
}

interface DisclaimerFooterProps {
  compact?: boolean
}

export function DisclaimerFooter({ compact = false }: DisclaimerFooterProps) {
  return (
    <footer
      className={`border-t border-black/10 bg-white/80 text-center text-[11px] leading-relaxed text-neutral-500 backdrop-blur-md dark:border-white/10 dark:bg-[#0c0c0f]/80 dark:text-neutral-400 ${
        compact ? 'px-3 py-2' : 'mt-8 px-4 py-5'
      }`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-3 gap-y-2">
        <ProjectCaPill compact={compact} />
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
