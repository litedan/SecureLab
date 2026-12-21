import { useEffect, useRef, useState } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import { api, getApiErrorMessage } from '../api/client.js'
import { RefreshIcon, TerminalIcon } from './icons.jsx'
import '@xterm/xterm/css/xterm.css'

const terminalTheme = {
  background: '#05080f',
  foreground: '#d7e2f4',
  cursor: '#50e3a4',
  cursorAccent: '#05080f',
  selectionBackground: 'rgba(80, 227, 164, 0.26)',
  black: '#0b1220',
  red: '#f87171',
  green: '#50e3a4',
  yellow: '#fbbf24',
  blue: '#38bdf8',
  magenta: '#c084fc',
  cyan: '#67e8f9',
  white: '#e2e8f0',
  brightBlack: '#64748b',
  brightRed: '#fca5a5',
  brightGreen: '#86efac',
  brightYellow: '#fde68a',
  brightBlue: '#7dd3fc',
  brightMagenta: '#d8b4fe',
  brightCyan: '#a5f3fc',
  brightWhite: '#f8fafc',
}

const statusLabels = {
  connecting: 'подключение…',
  connected: 'подключено',
  closed: 'соединение закрыто',
  error: 'ошибка',
}

// В терминал может попасть скопированная со страницы HTML-разметка (например,
// таблица результатов другого сервиса). Это не команда: не пропускаем такой
// ввод в bash, чтобы он не засорял приглашение и не исполнялся как команда.
const HTML_TAG_PATTERN =
  /<\/?(?:section|table|thead|tbody|tr|th|td|div|span|html|body|script|style)\b[^>]*>/i

function looksLikeHtmlFragment(text) {
  if (!text || text.length < 120) return false
  const tags = text.match(/<\/?[a-z][^>]*>/gi)
  return Boolean(tags && tags.length >= 3 && HTML_TAG_PATTERN.test(text))
}

export default function TerminalPanel() {
  const viewportRef = useRef(null)
  const [status, setStatus] = useState('connecting')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let disposed = false
    let socket = null
    let term = null
    let observer = null

    setStatus('connecting')
    setError('')

    term = new Terminal({
      convertEol: true,
      cursorBlink: true,
      fontSize: 13,
      fontFamily:
        "'JetBrains Mono', 'Cascadia Code', ui-monospace, 'SFMono-Regular', Consolas, monospace",
      scrollback: 3000,
      theme: terminalTheme,
    })

    const fitAddon = new FitAddon()
    term.loadAddon(fitAddon)
    term.open(viewportRef.current)

    const container = viewportRef.current
    const handlePaste = (event) => {
      const text = event.clipboardData?.getData('text/plain') || ''
      if (looksLikeHtmlFragment(text)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    container.addEventListener('paste', handlePaste, true)

    const fit = () => {
      try {
        fitAddon.fit()
      } catch {
        // Контейнер может быть ещё не отрисован.
      }
    }

    // Сообщаем PTY реальный размер терминала, иначе bash считает экран
    // равным 80x24 и после заполнения вывода ввод уходит за видимую область.
    const sendSize = () => {
      if (!socket || socket.readyState !== WebSocket.OPEN) return
      socket.send(
        `\u0000${JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows })}`,
      )
    }

    requestAnimationFrame(fit)
    term.writeln('\x1b[90mПодключение к песочнице SecureLab…\x1b[0m')

    // Высота ячейки зависит от шрифта: после его загрузки пересчитываем сетку.
    if (document.fonts?.ready) {
      document.fonts.ready
        .then(() => {
          if (!disposed) fit()
        })
        .catch(() => {})
    }

    term.onResize(sendSize)

    async function connect() {
      try {
        fit()
        await api.post('/sandbox/terminal-token')
        if (disposed) return

        const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
        const params = new URLSearchParams({
          cols: String(term.cols),
          rows: String(term.rows),
        })
        socket = new WebSocket(
          `${protocol}://${window.location.host}/ws/terminal?${params.toString()}`,
        )

        socket.onopen = () => {
          if (disposed) return
          setStatus('connected')
          term.writeln('\x1b[32mСоединение установлено.\x1b[0m')
          fit()
          sendSize()
          term.focus()
        }

        socket.onmessage = (event) => {
          if (!disposed) term.write(event.data)
        }

        socket.onerror = () => {
          if (!disposed) {
            setStatus('error')
            setError('Не удалось установить WebSocket-соединение.')
          }
        }

        socket.onclose = () => {
          if (disposed) return
          setStatus((current) => (current === 'error' ? current : 'closed'))
          term.writeln('\r\n\x1b[33m[соединение с песочницей закрыто]\x1b[0m')
        }

        term.onData((input) => {
          if (looksLikeHtmlFragment(input)) return
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(input)
          }
        })
      } catch (requestError) {
        if (disposed) return
        setStatus('error')
        setError(getApiErrorMessage(requestError, 'Не удалось получить доступ к терминалу.'))
        term.writeln(
          `\r\n\x1b[31m${getApiErrorMessage(requestError, 'Терминал недоступен.')}\x1b[0m`,
        )
      }
    }

    connect()

    if (typeof ResizeObserver !== 'undefined' && viewportRef.current) {
      observer = new ResizeObserver(() => fit())
      observer.observe(viewportRef.current)
    }

    return () => {
      disposed = true
      if (container) container.removeEventListener('paste', handlePaste, true)
      if (observer) observer.disconnect()
      if (socket) {
        socket.onclose = null
        socket.close()
      }
      if (term) {
        term.dispose()
      }
    }
  }, [attempt])

  return (
    <div className="terminal">
      <div className="terminal__bar">
        <div className="terminal__dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <span className="terminal__title">
          <TerminalIcon /> bash · student@securelab
        </span>
        <span className={`terminal__status terminal__status--${status}`}>
          <span className="status-dot" />
          {statusLabels[status]}
        </span>
        <button
          type="button"
          className="terminal__reconnect"
          onClick={() => setAttempt((value) => value + 1)}
          title="Переподключить терминал"
        >
          <RefreshIcon />
        </button>
      </div>

      <div className="terminal__viewport" ref={viewportRef} />

      {error ? <p className="terminal__error">{error}</p> : null}
    </div>
  )
}
