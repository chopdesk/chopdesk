'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Check, MessageCircle, Sparkles, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { getSession } from '@/lib/auth'
import { naira, type Insights } from '@/lib/insights'

const KEEP_MS = 3 * 60 * 60 * 1000 // stays inside the free AI limit

type Props = { data: Insights; cacheKey: string; days: number; autoOpen: boolean; onOpened: () => void }

export default function AiSummary({ data, cacheKey, days, autoOpen, onOpened }: Props) {
  const [text, setText] = useState('')
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(autoOpen)
  const [count, setCount] = useState(0)
  const [copied, setCopied] = useState(false)
  const [chatNote, setChatNote] = useState(false)

  useEffect(() => {
    onOpened()
    const key = cacheKey + '_v3'
    async function run() {
      try {
        const saved = JSON.parse(localStorage.getItem(key) || 'null')
        if (saved && Date.now() - saved.at < KEEP_MS) return setText(saved.text)
      } catch {}
      const { findings, byDay, ...totals } = data
      const { data: reply, error } = await supabase.functions.invoke('insights-summary', {
        body: { days, ...totals, findings, byDay: days > 1 ? byDay : undefined },
      })
      if (error || !reply?.text) return setFailed(true)
      setText(reply.text)
      try {
        localStorage.setItem(key, JSON.stringify({ at: Date.now(), text: reply.text }))
      } catch {}
    }
    run()
    // Runs once: the page remounts this when the period changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Split into headline, story and actions, without any markdown symbols
  const lines = text.replace(/[*#]/g, '').split('\n').map((l) => l.trim()).filter(Boolean)
  const headline = lines.length > 1 && lines[0].length <= 70 ? lines[0] : 'Your business at a glance'
  const rest = headline === lines[0] ? lines.slice(1) : lines
  const isAction = (l: string) => /^([-\u2022]|\d+\.)\s/.test(l)
  const story = rest.filter((l) => !isAction(l)).join(' ')
  const actions = rest.filter(isAction).map((l) => l.replace(/^([-\u2022]|\d+\.)\s+/, ''))
  const total = [headline, story, ...actions].join(' ').split(' ').length

  useEffect(() => {
    if (!open || !text || count >= total) return
    const timer = setTimeout(() => setCount((n) => n + 1), 80)
    return () => clearTimeout(timer)
  }, [open, text, count, total])

  const period = days === 1 ? 'Today' : `Last ${days} days`

  const copy = async () => {
    const report = [
      `${getSession()?.org_name || 'Chopdesk'}: ${period}`,
      `Sales: ${naira(data.sales)} | Orders: ${data.orders} | Expenses: ${naira(data.expenses)}`,
      '', headline, '', story,
      ...(actions.length ? ['', 'What to do next:', ...actions.map((a, i) => `${i + 1}. ${a}`)] : []),
    ].join('\n')
    try {
      await navigator.clipboard.writeText(report)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  // Each new word arrives in a bright gradient, then settles to black
  const body = (live: boolean) => {
    let used = 0
    const words = (line: string) =>
      line.split(' ').map((word, i) => {
        const index = used++
        if (live && index >= count) return null
        return <span key={i} className={live ? 'ai-word' : ''}>{word} </span>
      })
    const title = words(headline)
    const para = words(story)
    return (
      <div className="space-y-3 text-text-primary">
        <h3 className="text-2xl font-extrabold leading-tight">{title}</h3>
        <p className="text-lg font-semibold leading-relaxed">{para}</p>
        {actions.map((action, i) => {
          const visible = !live || used < count
          const content = words(action)
          return visible && (
            <div key={i} className="flex gap-3 rounded-lg bg-primary-light p-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-white">{i + 1}</span>
              <p className="text-base font-bold leading-snug">{content}</p>
            </div>
          )
        })}
      </div>
    )
  }

  const waiting = <p className="animate-pulse text-lg font-semibold text-text-secondary">{failed ? 'The AI summary is not available right now.' : 'Reading your numbers...'}</p>

  const buttons = text && (
    <div className="mt-4 space-y-2">
      <div className="flex gap-2">
        <button onClick={copy} className="btn-secondary flex flex-1 items-center justify-center gap-2">
          {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? 'Copied' : 'Copy'}
        </button>
        <button onClick={() => setChatNote(true)} className="press flex flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-pink-600 py-3 font-semibold text-white">
          <MessageCircle size={18} /> Chat with AI
        </button>
      </div>
      {chatNote && (
        <p className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
          <b>Coming soon.</b> Chatting with the AI about your business will need an upgraded subscription plan.
        </p>
      )}
    </div>
  )

  const heading = <h2 className="flex items-center gap-2 font-bold text-primary"><Sparkles size={18} /> AI summary: {period}</h2>

  return (
    <section className="rounded-lg border border-border bg-white p-4">
      <style>{`
        @keyframes ai-slide { from { transform: translateY(100%); } }
        @keyframes ai-ink { 0%, 35% { color: transparent; } }
        .ai-sheet { animation: ai-slide .35s ease-out; }
        .ai-word { background: linear-gradient(90deg,#7c3aed,#db2777,#f59e0b); -webkit-background-clip: text; background-clip: text; animation: ai-ink .9s ease-out; }
        @media (prefers-reduced-motion: reduce) { .ai-sheet, .ai-word { animation: none; } }
      `}</style>
      <div className="mb-3">{heading}</div>
      {text ? body(false) : waiting}
      {buttons}
      {text && (
        <button onClick={() => { setCount(0); setOpen(true) }} className="mt-3 w-full text-sm font-semibold text-primary">Play again</button>
      )}

      {open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50" onClick={() => setOpen(false)}>
          <div className="ai-sheet max-h-[88%] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-8" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              {heading}
              <button onClick={() => setOpen(false)} aria-label="Close" className="press p-2"><X size={22} /></button>
            </div>
            <div onClick={() => setCount(total)}>{text ? body(true) : waiting}</div>
            {count >= total && buttons}
          </div>
        </div>,
        document.body
      )}
    </section>
  )
}
