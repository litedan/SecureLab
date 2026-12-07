import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, getApiErrorMessage } from '../api/client.js'
import AppHeader from '../components/AppHeader.jsx'
import FullScreenLoader from '../components/FullScreenLoader.jsx'
import TerminalPanel from '../components/TerminalPanel.jsx'
import {
  AlertIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  FlagIcon,
  PlayIcon,
  RefreshIcon,
  ShieldIcon,
  StopIcon,
  TargetIcon,
  TerminalIcon,
} from '../components/icons.jsx'
import { useAuth } from '../context/AuthContext.jsx'

const sandboxStatusMap = {
  loading: { label: 'проверка…', className: 'tag--muted' },
  stopped: { label: 'остановлена', className: 'tag--muted' },
  running: { label: 'запущена', className: 'tag--success' },
  unavailable: { label: 'Docker недоступен', className: 'tag--danger' },
}

function SandboxHint({ slug }) {
  if (slug === 'http-headers') {
    return (
      <>
        Выполните <code>curl -I http://target:8080</code> и запишите значение
        заголовка <code>X-SecureLab-Lesson</code> в{' '}
        <code>/home/student/http_headers.txt</code>.
      </>
    )
  }
  if (slug === 'hidden-path') {
    return (
      <>
        Изучите <code>http://target:8080/robots.txt</code>, откройте скрытый путь
        и сохраните флаг из ответа в{' '}
        <code>/home/student/hidden_path.txt</code>.
      </>
    )
  }
  if (slug === 'service-banners') {
    return (
      <>
        Подключитесь к <code>target:2222</code> и <code>target:3306</code> (например,
        через <code>nc</code>), затем запишите версии сервисов в{' '}
        <code>/home/student/banners.txt</code>.
      </>
    )
  }
  return (
    <>
      Введите <code>nmap -sT target</code>, затем сохраните открытые порты
      в <code>/home/student/answer.txt</code>.
    </>
  )
}

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function renderInline(text) {
  return text.split(/(`[^`]+`)/g).filter(Boolean).map((chunk, index) => {
    if (chunk.startsWith('`') && chunk.endsWith('`')) {
      return <code key={index}>{chunk.slice(1, -1)}</code>
    }
    return <span key={index}>{chunk}</span>
  })
}

function TaskDescription({ text }) {
  const lines = text.split('\n')

  return (
    <div className="task-instructions">
      {lines.map((line, index) => {
        if (!line.trim()) {
          return <div className="task-instructions__spacer" key={index} />
        }
        const isHint = line.trim().startsWith('Подсказка')
        return (
          <p
            className={isHint ? 'task-instructions__hint' : undefined}
            key={index}
          >
            {renderInline(line)}
          </p>
        )
      })}
    </div>
  )
}

export default function TaskPage() {
  const { slug } = useParams()
  const { user } = useAuth()

  const [scenario, setScenario] = useState(null)
  const [sandbox, setSandbox] = useState({ status: 'loading' })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [action, setAction] = useState(null)
  const [actionError, setActionError] = useState('')
  const [result, setResult] = useState(null)
  const [terminalKey, setTerminalKey] = useState(0)

  useEffect(() => {
    let active = true

    async function load() {
      try {
        const [scenarioResponse, sandboxResponse] = await Promise.all([
          api.get(`/scenarios/${slug}`),
          api.get('/sandbox'),
        ])
        if (!active) return
        setScenario(scenarioResponse.data.scenario)
        setSandbox(sandboxResponse.data.sandbox)
      } catch (error) {
        if (active) {
          setLoadError(getApiErrorMessage(error, 'Не удалось загрузить задание.'))
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    load()
    return () => {
      active = false
    }
  }, [slug])

  async function startSandbox() {
    setAction('start')
    setActionError('')
    try {
      const { data } = await api.post('/sandbox/start')
      setSandbox(data.sandbox)
      setTerminalKey((value) => value + 1)
    } catch (error) {
      setActionError(getApiErrorMessage(error, 'Не удалось запустить песочницу.'))
    } finally {
      setAction(null)
    }
  }

  async function stopSandbox() {
    setAction('stop')
    setActionError('')
    try {
      await api.post('/sandbox/stop')
      setSandbox({ status: 'stopped' })
    } catch (error) {
      setActionError(getApiErrorMessage(error, 'Не удалось остановить песочницу.'))
    } finally {
      setAction(null)
    }
  }

  async function checkTask() {
    setAction('check')
    setActionError('')
    try {
      const { data } = await api.post(`/scenarios/${slug}/check`)
      setResult(data)
      setScenario(data.scenario)
    } catch (error) {
      setActionError(getApiErrorMessage(error, 'Не удалось запустить проверку.'))
    } finally {
      setAction(null)
    }
  }

  if (loading) {
    return <FullScreenLoader label="Загружаем задание…" />
  }

  if (loadError || !scenario) {
    return (
      <div className="dashboard">
        <AppHeader />
        <main className="dashboard__main">
          <div className="panel panel--message">
            <AlertIcon />
            <h1>Задание недоступно</h1>
            <p>{loadError || 'Сценарий не найден.'}</p>
            <Link className="btn btn--ghost" to="/tasks">
              <ArrowLeftIcon /> Вернуться к заданиям
            </Link>
          </div>
        </main>
      </div>
    )
  }

  const status = sandboxStatusMap[sandbox.status] || sandboxStatusMap.loading
  const isRunning = sandbox.status === 'running'
  const isUnavailable = sandbox.status === 'unavailable'
  const busy = Boolean(action)

  return (
    <div className="dashboard">
      <AppHeader />

      <main className="dashboard__main task-page">
        <div className="task-page__nav">
          <Link className="task-page__nav-item" to="/">
            <ArrowLeftIcon /> На главную
          </Link>
          <span className="task-page__nav-separator">|</span>
          <Link className="task-page__nav-item" to="/tasks">
            <ArrowRightIcon /> К списку заданий
          </Link>
        </div>

        <section className="task-hero">
          <div className="task-hero__text">
            <span className="eyebrow">
              <TargetIcon />
              {scenario.category}
            </span>
            <h1>{scenario.title}</h1>
            <p>{scenario.summary}</p>
            <ul className="task-meta">
              <li>
                <FlagIcon /> {scenario.difficulty}
              </li>
              <li>
                <ClockIcon /> {scenario.estimated_minutes} мин
              </li>
              <li>
                <ShieldIcon /> {scenario.points} баллов
              </li>
              <li>
                <TerminalIcon /> {scenario.target_host}
              </li>
            </ul>
          </div>

          <div className={`task-score ${scenario.solved ? 'task-score--done' : ''}`}>
            <span className="task-score__state">
              {scenario.solved ? (
                <>
                  <CheckIcon /> Выполнено
                </>
              ) : (
                'Не выполнено'
              )}
            </span>
            <div className="task-score__row">
              <span>Лучший результат</span>
              <strong>
                {scenario.best_score} / {scenario.points}
              </strong>
            </div>
            <div className="task-score__row">
              <span>Попыток</span>
              <strong>{scenario.attempts}</strong>
            </div>
            <div className="task-score__row">
              <span>Ученик</span>
              <strong>{user.full_name || user.email}</strong>
            </div>
          </div>
        </section>

        <div className="task-grid">
          <section className="panel task-grid__brief">
            <header className="panel__header">
              <div>
                <span className="panel__eyebrow">Инструкция</span>
                <h2>Что нужно сделать</h2>
              </div>
            </header>

            <TaskDescription text={scenario.description} />

            <p className="panel__hint">
              <ShieldIcon />
              Учебный узел доступен только внутри изолированной сети песочницы.
              Доступа в интернет у контейнеров нет.
            </p>
          </section>

          <section className="panel task-grid__sandbox" id="sandbox">
            <header className="panel__header">
              <div>
                <span className="panel__eyebrow">Изолированный Docker-контейнер</span>
                <h2>Песочница и терминал</h2>
              </div>
              <span className={`tag ${status.className}`}>
                <span className="status-dot" />
                {status.label}
              </span>
            </header>

            {isUnavailable ? (
              <div className="alert alert--error" role="alert">
                {sandbox.message || 'Docker недоступен.'}
              </div>
            ) : null}

            <div className="sandbox-actions">
              {isRunning ? (
                <>
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={startSandbox}
                    disabled={busy}
                  >
                    <RefreshIcon /> {action === 'start' ? 'Перезапускаем…' : 'Перезапустить'}
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={stopSandbox}
                    disabled={busy}
                  >
                    <StopIcon /> {action === 'stop' ? 'Останавливаем…' : 'Остановить'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={startSandbox}
                  disabled={busy || isUnavailable}
                >
                  <PlayIcon /> {action === 'start' ? 'Запускаем контейнер…' : 'Запустить песочницу'}
                </button>
              )}
            </div>

            {actionError ? (
              <div className="alert alert--error" role="alert">
                {actionError}
              </div>
            ) : null}

            {isRunning ? (
              <>
                <div className="sandbox-target">
                  <TargetIcon />
                  <span>
                    Цель: <code>{sandbox.target_host || scenario.target_host}</code>
                  </span>
                  <span className="sandbox-target__hint">терминал готов к работе</span>
                </div>

                <TerminalPanel key={terminalKey} />

                <p className="panel__hint">
                  <TerminalIcon />
                  <SandboxHint slug={scenario.slug} />
                </p>
              </>
            ) : (
              <div className="sandbox-idle">
                <div className="sandbox-idle__screen">
                  <div className="sandbox-idle__bar">
                    <span />
                    <span />
                    <span />
                    <em>securelab sandbox</em>
                  </div>
                  <div className="sandbox-idle__body">
                    <p>
                      <span className="sandbox-screen__prompt">student@securelab</span>
                      <span className="sandbox-screen__path">:~$</span>
                      <span className="sandbox-screen__cursor" />
                    </p>
                    <em>
                      {isUnavailable
                        ? 'Ожидание Docker'
                        : 'Контейнер будет создан во внутренней сети'}
                    </em>
                  </div>
                </div>
                <p className="panel__hint">
                  <ShieldIcon />
                  При запуске создаётся отдельная сеть без выхода в интернет,
                  контейнер инструментов и учебный узел <code>target</code>.
                </p>
              </div>
            )}
          </section>

          <section className="panel task-grid__check">
            <header className="panel__header">
              <div>
                <span className="panel__eyebrow">Автоматическая проверка</span>
                <h2>Результат</h2>
              </div>
              <button
                type="button"
                className="btn btn--primary"
                onClick={checkTask}
                disabled={!isRunning || busy}
              >
                <ShieldIcon />
                {action === 'check' ? 'Проверяем…' : 'Проверить задание'}
              </button>
            </header>

            <p className="task-check__description">
              Bash-скрипт запускается внутри вашего контейнера, читает файл ответа
              и сверяет его с эталоном сценария. Каждая попытка сохраняется в БД.
            </p>

            {!isRunning ? (
              <div className="task-check__empty">
                <TerminalIcon />
                <span>Сначала запустите песочницу — проверка выполняется внутри контейнера.</span>
              </div>
            ) : null}

            {result ? (
              <div className={`check-result ${result.passed ? 'check-result--passed' : 'check-result--failed'}`}>
                <div className="check-result__header">
                  <span className="check-result__icon">
                    {result.passed ? <CheckIcon /> : <AlertIcon />}
                  </span>
                  <div>
                    <strong>{result.passed ? 'Задание выполнено' : 'Пока не получилось'}</strong>
                    <em>
                      {result.score} / {scenario.points} баллов · сохранено в базе
                    </em>
                  </div>
                  <span className={`tag ${result.passed ? 'tag--success' : 'tag--danger'}`}>
                    {result.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
                <pre className="check-result__output">{result.output}</pre>
              </div>
            ) : null}

            {scenario.submissions.length > 0 ? (
              <div className="attempts">
                <span className="attempts__title">Последние попытки</span>
                <ul className="attempts__list">
                  {scenario.submissions.map((submission) => (
                    <li key={submission.id}>
                      <span
                        className={`attempts__marker ${
                          submission.passed ? 'attempts__marker--pass' : ''
                        }`}
                      >
                        {submission.passed ? <CheckIcon /> : '×'}
                      </span>
                      <span>{formatDateTime(submission.created_at)}</span>
                      <strong>{submission.score} баллов</strong>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {scenario.solved ? (
              <Link className="task-check__next" to="/tasks">
                К списку заданий <ArrowRightIcon />
              </Link>
            ) : null}
          </section>
        </div>
      </main>
    </div>
  )
}
