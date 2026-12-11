import { useEffect, useState } from 'react'

const DEFAULT_SPEED = 38

export default function TypewriterText({
  segments,
  speed = DEFAULT_SPEED,
  startDelay = 420,
}) {
  const fullText = segments.map((segment) => segment.text).join('')
  const reduceMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const [visibleCount, setVisibleCount] = useState(() =>
    reduceMotion ? fullText.length : 0,
  )
  const [done, setDone] = useState(() => Boolean(reduceMotion))
  const [caretHidden, setCaretHidden] = useState(() => Boolean(reduceMotion))

  useEffect(() => {
    if (reduceMotion) {
      setVisibleCount(fullText.length)
      setDone(true)
      setCaretHidden(true)
      return undefined
    }

    setVisibleCount(0)
    setDone(false)
    setCaretHidden(false)

    let index = 0
    let interval
    const start = window.setTimeout(() => {
      interval = window.setInterval(() => {
        index += 1
        setVisibleCount(index)
        if (index >= fullText.length) {
          window.clearInterval(interval)
          setDone(true)
        }
      }, speed)
    }, startDelay)

    return () => {
      window.clearTimeout(start)
      window.clearInterval(interval)
    }
  }, [fullText, reduceMotion, speed, startDelay])

  useEffect(() => {
    if (!done) return undefined
    const timer = window.setTimeout(() => setCaretHidden(true), 1400)
    return () => window.clearTimeout(timer)
  }, [done])

  function renderSegments(amount) {
    let offset = 0
    return segments.map((segment, position) => {
      const start = offset
      offset += segment.text.length
      const visible = Math.min(Math.max(amount - start, 0), segment.text.length)
      if (!visible) return null
      return (
        <span className={segment.className} key={`${segment.text}-${position}`}>
          {segment.text.slice(0, visible)}
        </span>
      )
    })
  }

  return (
    <span className="typewriter" aria-hidden="true">
      <span className="typewriter__ghost">{renderSegments(fullText.length)}</span>
      <span className="typewriter__live">
        {renderSegments(visibleCount)}
        {caretHidden ? null : <span className="typewriter__caret" />}
      </span>
    </span>
  )
}
