import Theory from '../components/Theory.jsx'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, getApiErrorMessage } from '../api/client.js'
import AppHeader from '../components/AppHeader.jsx'
import FullScreenLoader from '../components/FullScreenLoader.jsx'
import LoadChart from '../components/LoadChart.jsx'
import TerminalPanel from '../components/TerminalPanel.jsx'
import {
  AlertIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  PlayIcon,
  RefreshIcon,
  ShieldIcon,
  StopIcon,
  TerminalIcon,
} from '../components/icons.jsx'

const sandboxStatusMap = {
  loading: { label: 'проверка…', className: 'tag--muted' },
  stopped: { label: 'остановлена', className: 'tag--muted' },
  running: { label: 'запущена', className: 'tag--success' },
  unavailable: { label: 'Docker недоступен', className: 'tag--danger' },
}

function difficultyTone(value) {
  const normalized = (value || '').toLowerCase()
  if (normalized.includes('начал') || normalized.includes('легк')) {
    return 'task-difficulty--easy'
  }
  if (normalized.includes('средн')) {
    return 'task-difficulty--medium'
  }
  return 'task-difficulty--hard'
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
  if (slug === 'basic-firewall') {
    return (
      <>
        Запишите правила в <code>/home/student/firewall_rules.txt</code>.
        Оставьте <code>8080</code>, закройте <code>2222</code> и <code>3306</code>.
      </>
    )
  }
  if (slug === 'sqli-login') {
    return (
      <>
        Отправьте форму <code>POST http://target:8080/login</code> с инъекцией
        в поле <code>username</code> и сохраните флаг в{' '}
        <code>/home/student/sqli.txt</code>.
      </>
    )
  }
  if (slug === 'command-injection') {
    return (
      <>
        Добавьте команду к параметру <code>host</code> маршрута{' '}
        <code>/diag</code> и сохраните флаг в{' '}
        <code>/home/student/cmdinj.txt</code>.
      </>
    )
  }
  if (slug === 'web-bruteforce') {
    return (
      <>
        Переберите словарь <code>/opt/securelab/wordlists/passwords.txt</code>{' '}
        через <code>POST /admin-login</code> и запишите найденный пароль в{' '}
        <code>/home/student/bruteforce.txt</code>.
      </>
    )
  }
  if (slug === 'idor-access') {
    return (
      <>
        Запросите <code>http://target:8080/api/profile?id=2</code> и сохраните
        флаг в <code>/home/student/idor.txt</code>.
      </>
    )
  }
  if (slug === 'cookie-tampering') {
    return (
      <>
        Откройте <code>http://target:8080/cabinet</code> с заголовком{' '}
        <code>Cookie: role=admin</code> и сохраните флаг в{' '}
        <code>/home/student/cookie.txt</code>.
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
  const parts = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date)
  const pick = (type) => parts.find((part) => part.type === type)?.value || ''
  return `${pick('day')} ${pick('month')} ${pick('year')} в ${pick('hour')}:${pick('minute')}`
}

function answerPreview(answer) {
  if (!answer) return '—'
  const singleLine = answer.replace(/\s+/g, ' ').trim()
  if (!singleLine) return '—'
  return singleLine.length > 80 ? `${singleLine.slice(0, 80)}…` : singleLine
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
  const parts = text.split(/```/g)

  return parts.map((part, index) => {
    if (index % 2 === 1) {
      const body = part.replace(/^\s*[a-z]*\n?/, '').replace(/\n$/, '')
      return (
        <pre className="task-code" key={index}>
          <code>{body}</code>
        </pre>
      )
    }

    return (
      <div className="task-instructions" key={index}>
        {part.split('\n').map((line, lineIndex) => {
          if (!line.trim()) {
            return <div className="task-instructions__spacer" key={lineIndex} />
          }
          const isHint = line.trim().startsWith('Подсказка')
          return (
            <p
              className={isHint ? 'task-instructions__hint' : undefined}
              key={lineIndex}
            >
              {renderInline(line)}
            </p>
          )
        })}
      </div>
    )
  })
}

function SubmissionDetail({ submission, onBack }) {
  const passed = submission.passed

  return (
    <div className="submission">
      <button type="button" className="submission__back" onClick={onBack}>
        <ArrowLeftIcon /> Список попыток
      </button>

      <div className="submission__head">
        <span className={`submission__status ${passed ? 'submission__status--pass' : ''}`}>
          {passed ? <CheckIcon /> : <AlertIcon />}
          {passed ? 'Решено верно' : 'Не верно'}
        </span>
      </div>

      <p className="submission__meta">{formatDateTime(submission.created_at)}</p>

      <section className="submission__block">
        <h3 className="submission__title">{passed ? 'Решение' : 'Ваш ответ'}</h3>
        <pre className="submission__code">
          {submission.answer || 'Ответ не сохранён.'}
        </pre>
      </section>

      <section className="submission__block">
        <h3 className="submission__title">
          {passed ? 'Протокол проверки' : 'Причина неудачи'}
        </h3>
        <pre className="submission__output">
          {submission.output || 'Проверка не вернула вывода.'}
        </pre>
      </section>
    </div>
  )
}

export default function TaskPage() {
  const { slug } = useParams()

  const [scenario, setScenario] = useState(null)
  const [sandbox, setSandbox] = useState({ status: 'loading' })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [action, setAction] = useState(null)
  const [actionError, setActionError] = useState('')
  const [activeTab, setActiveTab] = useState('description')
  const [result, setResult] = useState(null)
  const [terminalKey, setTerminalKey] = useState(0)
  const [activeSubmissionId, setActiveSubmissionId] = useState(null)

  useEffect(() => {
    let active = true
    setActiveSubmissionId(null)

    async function load() {
      try {
        const [scenarioResponse, sandboxResponse] = await Promise.all([
          api.get(`/scenarios/${slug}`),
          api.get('/sandbox'),
        ])
        if (!active) return
        const loadedScenario = scenarioResponse.data.scenario
        setScenario(loadedScenario)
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
      setResult(null)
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
      setResult(null)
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
      setActiveSubmissionId(null)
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
  const submissions = scenario.submissions || []
  const activeSubmission = submissions.find(
    (submission) => submission.id === activeSubmissionId,
  )

  return (
    <div className="dashboard">
      <AppHeader />

      <main className="dashboard__main task-page">
        <nav className="task-page__nav" aria-label="Навигация">
          <Link className="task-page__back" to="/tasks">
            <ArrowLeftIcon />
            Все задания
          </Link>
        </nav>

        <div className="task-grid">
          <section className="panel task-grid__brief">
            <div className="task-tabs" role="tablist" aria-label="Задание">
              <button
                type="button"
                role="tab"
                id="task-tab-description"
                aria-selected={activeTab === 'description'}
                aria-controls="task-panel-description"
                className={`task-tab ${
                  activeTab === 'description' ? 'task-tab--active' : ''
                }`}
                onClick={() => setActiveTab('description')}
              >
                Описание
              </button>
              <button
                type="button"
                role="tab"
                id="task-tab-results"
                aria-selected={activeTab === 'results'}
                aria-controls="task-panel-results"
                className={`task-tab ${activeTab === 'results' ? 'task-tab--active' : ''}`}
                onClick={() => setActiveTab('results')}
              >
                Мои результаты
              </button>
            </div>

            {activeTab === 'description' ? (
              <div
                className="task-brief"
                id="task-panel-description"
                role="tabpanel"
                aria-labelledby="task-tab-description"
              >
                <div className="task-brief__head">
                  <div className="task-brief__title">
                    <h1>{scenario.title}</h1>
                    <span
                      className={`task-difficulty ${difficultyTone(scenario.difficulty)}`}
                    >
                      {scenario.difficulty}
                    </span>
                  </div>
                  <Theory key={slug} scenario={scenario} running={isRunning} />
                </div>
                <p className="task-brief__summary">{scenario.summary}</p>
                <TaskDescription text={scenario.description} />
              </div>
            ) : (
              <div
                className="task-results"
                id="task-panel-results"
                role="tabpanel"
                aria-labelledby="task-tab-results"
              >
                {activeSubmission ? (
                  <SubmissionDetail
                    submission={activeSubmission}
                    onBack={() => setActiveSubmissionId(null)}
                  />
                ) : submissions.length > 0 ? (
                  <div className="results-table-wrap">
                    <table className="results-table">
                      <thead>
                        <tr>
                          <th>Статус</th>
                          <th>Ответ</th>
                          <th>Попытка</th>
                        </tr>
                      </thead>
                      <tbody>
                        {submissions.map((submission) => (
                          <tr
                            key={submission.id}
                            className="results-table__row"
                            role="button"
                            tabIndex={0}
                            onClick={() => setActiveSubmissionId(submission.id)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault()
                                setActiveSubmissionId(submission.id)
                              }
                            }}
                          >
                            <td>
                              <span
                                className={`results-status ${
                                  submission.passed ? 'results-status--pass' : ''
                                }`}
                              >
                                {submission.passed ? 'Решено верно' : 'Не верно'}
                              </span>
                              <span className="results-date">
                                {formatDateTime(submission.created_at)}
                              </span>
                            </td>
                            <td className="results-answer">
                              {answerPreview(submission.answer)}
                            </td>
                            <td className="results-id">#{submission.id}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="task-results__empty">Попыток пока нет.</p>
                )}
              </div>
            )}
          </section>

          <section className="panel task-grid__sandbox" id="sandbox">
            <header className="panel__header">
              <div>
                <h2>Терминал</h2>
                <p className="panel__subtitle task-sandbox__target">
                  Цель: <code>{sandbox.target_host || scenario.target_host}</code>
                </p>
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
                    onClick={checkTask}
                    disabled={busy}
                  >
                    <ShieldIcon />
                    {action === 'check' ? 'Проверяем…' : 'Проверить'}
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost"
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
                <TerminalPanel key={terminalKey} />

                {scenario.slug === 'web-bruteforce' ? <LoadChart slug={scenario.slug} /> : null}

                <p className="panel__hint">
                  <TerminalIcon />
                  <span className="panel__hint-text">
                    <SandboxHint slug={scenario.slug} />
                  </span>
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
              </div>
            )}

            <div className="task-result">
              <div className="task-result__head">
                <span className="task-result__title">Результат последней проверки</span>
              </div>

              {result ? (
                <div
                  className={`check-result ${
                    result.passed ? 'check-result--passed' : 'check-result--failed'
                  }`}
                >
                  <div className="check-result__header">
                    <span className="check-result__icon">
                      {result.passed ? <CheckIcon /> : <AlertIcon />}
                    </span>
                    <div>
                      <strong>{result.passed ? 'Решено верно' : 'Не верно'}</strong>
                    </div>
                  </div>
                  <pre className="check-result__output">
                    {result.output || 'Проверка не вернула вывода.'}
                  </pre>
                </div>
              ) : (
                <div className="task-check__empty">
                  <TerminalIcon />
                  <span>
                    {isRunning
                      ? 'Нажмите «Проверить», чтобы запустить проверочный скрипт.'
                      : 'Сначала запустите песочницу.'}
                  </span>
                </div>
              )}
            </div>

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
