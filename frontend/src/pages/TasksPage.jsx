import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getApiErrorMessage } from '../api/client.js'
import AppHeader from '../components/AppHeader.jsx'
import BackButton from '../components/BackButton.jsx'
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  ClockIcon,
  EyeIcon,
  LockIcon,
  RefreshIcon,
  ScanIcon,
  TargetIcon,
} from '../components/icons.jsx'

const HERO_WORDS = ['Четыре', 'направления', 'практики']

const TRAINING_BLOCKS = [
  {
    id: 'recon',
    index: '01',
    title: 'Сетевой разведчик',
    subtitle: 'Основы сканирования',
    icon: ScanIcon,
    available: true,
    goal: 'Научиться собирать информацию о сети и находить уязвимости до перехода к активным действиям.',
    steps: [
      {
        title: 'Сканирование портов',
        tool: 'Nmap',
        summary: 'Найдите открытые TCP-порты учебного узла и сохраните результат.',
        slug: 'port-scan',
      },
      {
        title: 'Определение версий сервисов',
        tool: 'Nmap -sV',
        summary: 'Определите версии SSH и MySQL по баннерам сетевых сервисов.',
        slug: 'service-banners',
      },
      {
        title: 'Поиск скрытых директорий',
        tool: 'Dirb / Gobuster',
        summary: 'Разберите robots.txt и получите флаг из скрытого пути.',
        slug: 'hidden-path',
      },
      {
        title: 'Анализ HTTP-заголовков',
        tool: 'curl',
        summary:
          'Изучите ответ учебного веб-сервера и найдите служебный заголовок X-SecureLab-Lesson.',
        slug: 'http-headers',
        optional: true,
      },
      {
        title: 'Настройка базового Firewall',
        tool: 'iptables',
        team: 'Blue Team',
        summary: 'Закройте лишние порты правилами iptables, чтобы скрыть сервисы.',
      },
    ],
  },
  {
    id: 'attacks',
    index: '02',
    title: 'Сетевые атаки',
    subtitle: 'Red Team',
    icon: BoltIcon,
  },
  {
    id: 'web',
    index: '03',
    title: 'Веб-безопасность',
    subtitle: 'Уязвимости приложений',
    icon: EyeIcon,
  },
  {
    id: 'crypto',
    index: '04',
    title: 'Криптография и защита данных',
    subtitle: 'Blue Team',
    icon: LockIcon,
  },
]

function actionLabel(scenario) {
  if (scenario.solved) return 'Повторить'
  if (scenario.attempts > 0) return 'Продолжить'
  return 'Начать'
}

export default function TasksPage() {
  const [scenarios, setScenarios] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/scenarios')
      setScenarios(data.scenarios)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Не удалось загрузить задания.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const scenariosBySlug = useMemo(
    () => Object.fromEntries(scenarios.map((scenario) => [scenario.slug, scenario])),
    [scenarios],
  )

  const solvedCount = scenarios.filter((scenario) => scenario.solved).length
  const totalPoints = scenarios.reduce((sum, scenario) => sum + scenario.best_score, 0)
  const maxPoints = scenarios.reduce((sum, scenario) => sum + scenario.points, 0)
  const progress = scenarios.length ? Math.round((solvedCount / scenarios.length) * 100) : 0

  return (
    <div className="dashboard tasks-page">
      <AppHeader />

      <main className="dashboard__main">
        <BackButton to="/" label="На главную" />

        <section className="hero tasks-hero">
          <div className="hero__text">
            <h1 className="tasks-hero__title">
              {HERO_WORDS.map((word, index) => (
                <span
                  key={word}
                  className="tasks-hero__word"
                  style={{ animationDelay: `${index * 0.1}s` }}
                >
                  {word}
                </span>
              ))}
            </h1>
            <p>
              От разведки сети до защиты данных. Первый блок уже доступен —
              начните с него, остальные появятся позже.
            </p>
          </div>

          <div className="tasks-progress">
            <div className="tasks-progress__ring" style={{ '--progress': `${progress}%` }}>
              <strong>{progress}%</strong>
            </div>
            <div className="tasks-progress__text">
              <strong>
                {solvedCount} из {scenarios.length || '—'} решено
              </strong>
              <em>
                {totalPoints} / {maxPoints} баллов
              </em>
            </div>
            <button
              type="button"
              className="icon-button tasks-refresh"
              onClick={load}
              disabled={loading}
              aria-label="Обновить задания"
              title="Обновить задания"
            >
              <RefreshIcon />
            </button>
          </div>
        </section>

        {error ? (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="training-blocks">
          {TRAINING_BLOCKS.map((block) => {
            const BlockIcon = block.icon

            return (
              <article
                className={`training-block ${
                  block.available ? 'training-block--available' : 'training-block--soon'
                }`}
                key={block.id}
              >
                <header className="training-block__header">
                  <span className="training-block__icon">
                    <BlockIcon />
                  </span>
                  <div className="training-block__heading">
                    <span className="training-block__index">{block.index}</span>
                    <h2>{block.title}</h2>
                    <p>{block.subtitle}</p>
                  </div>
                  {block.available ? (
                    <span className="tag tag--success">Доступен</span>
                  ) : (
                    <span className="tag tag--muted">Скоро</span>
                  )}
                </header>

                {block.available ? (
                  <>
                    <p className="training-block__goal">
                      <TargetIcon />
                      <span>{block.goal}</span>
                    </p>

                    <ol className="training-steps">
                      {block.steps.map((step, stepIndex) => {
                        const scenario = step.slug ? scenariosBySlug[step.slug] : null

                        return (
                          <li
                            className={`training-step ${
                              scenario?.solved ? 'training-step--solved' : ''
                            }`}
                            key={step.title}
                          >
                            <span className="training-step__index">
                              {String(stepIndex + 1).padStart(2, '0')}
                            </span>
                            <div className="training-step__body">
                              <div className="training-step__head">
                                <h3>{step.title}</h3>
                                {step.team ? (
                                  <span className="tag tag--muted">{step.team}</span>
                                ) : null}
                                {step.optional ? (
                                  <span className="tag tag--muted">Дополнительно</span>
                                ) : null}
                                {scenario?.solved ? (
                                  <span className="tag tag--success">
                                    <CheckIcon /> Решено
                                  </span>
                                ) : null}
                              </div>
                              <p>{step.summary}</p>
                              <div className="training-step__meta">
                                <span>{step.tool}</span>
                                {scenario ? (
                                  <>
                                    <span>
                                      <ClockIcon /> {scenario.estimated_minutes} мин
                                    </span>
                                    <span>
                                      <BoltIcon /> {scenario.points} баллов
                                    </span>
                                  </>
                                ) : null}
                              </div>
                            </div>
                            {scenario ? (
                              <Link
                                className="btn btn--primary btn--small"
                                to={`/tasks/${scenario.slug}`}
                              >
                                {actionLabel(scenario)}
                                <ArrowRightIcon />
                              </Link>
                            ) : (
                              <span className="tag tag--muted training-step__soon">Скоро</span>
                            )}
                          </li>
                        )
                      })}
                    </ol>
                  </>
                ) : (
                  <>
                    <div className="training-block__placeholder" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                    <p className="training-block__note">Задания блока появятся позже.</p>
                  </>
                )}
              </article>
            )
          })}
        </div>
      </main>
    </div>
  )
}
