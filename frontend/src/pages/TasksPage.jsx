import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getApiErrorMessage } from '../api/client.js'
import AppHeader from '../components/AppHeader.jsx'
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  ClockIcon,
  LayersIcon,
  RefreshIcon,
} from '../components/icons.jsx'
import ScenarioIcon from '../components/ScenarioIcon.jsx'

const FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'solved', label: 'Решённые' },
  { id: 'open', label: 'В работе' },
  { id: 'new', label: 'Не начатые' },
]

function filterScenario(scenario, filter) {
  if (filter === 'solved') return scenario.solved
  if (filter === 'open') return !scenario.solved && scenario.attempts > 0
  if (filter === 'new') return scenario.attempts === 0
  return true
}

export default function TasksPage() {
  const [scenarios, setScenarios] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')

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

  const solvedCount = scenarios.filter((scenario) => scenario.solved).length
  const totalPoints = scenarios.reduce((sum, scenario) => sum + scenario.best_score, 0)
  const maxPoints = scenarios.reduce((sum, scenario) => sum + scenario.points, 0)
  const progress = scenarios.length ? Math.round((solvedCount / scenarios.length) * 100) : 0

  const visible = useMemo(
    () => scenarios.filter((scenario) => filterScenario(scenario, filter)),
    [scenarios, filter],
  )

  return (
    <div className="dashboard tasks-page">
      <AppHeader />

      <main className="dashboard__main">
        <section className="hero tasks-hero">
          <div className="hero__text">
            <span className="eyebrow">
              <span className="eyebrow__dot" />
              Учебные задания
            </span>
            <h1>Все сценарии списком</h1>
            <p>
              Выберите задание, запустите песочницу и работайте в браузерном
              терминале. Проверка выполняется автоматически внутри контейнера.
            </p>
          </div>

          <div className="tasks-progress">
            <div className="tasks-progress__ring" style={{ '--progress': `${progress}%` }}>
              <strong>{progress}%</strong>
            </div>
            <div>
              <strong>
                {solvedCount} из {scenarios.length || '—'} решено
              </strong>
              <em>
                {totalPoints} / {maxPoints} баллов
              </em>
            </div>
          </div>
        </section>

        <div className="tasks-toolbar">
          <div className="tasks-filters" role="tablist" aria-label="Фильтр заданий">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`tasks-filter ${filter === item.id ? 'tasks-filter--active' : ''}`}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={load}
            disabled={loading}
          >
            <RefreshIcon /> Обновить
          </button>
        </div>

        {error ? (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="task-list">
            {[0, 1, 2].map((item) => (
              <div className="task-row task-row--skeleton" key={item}>
                <span />
                <div>
                  <span />
                  <span />
                </div>
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="empty-state empty-state--panel">
            <LayersIcon />
            <p>В этой группе пока нет заданий. Переключите фильтр или обновите список.</p>
          </div>
        ) : (
          <div className="task-list">
            {visible.map((scenario, index) => (
              <article className={`task-row ${scenario.solved ? 'task-row--solved' : ''}`} key={scenario.id}>
                <span className="task-row__index">{String(index + 1).padStart(2, '0')}</span>
                <span className="task-row__icon">
                  <ScenarioIcon slug={scenario.slug} />
                </span>
                <div className="task-row__main">
                  <div className="task-row__title">
                    <h2>{scenario.title}</h2>
                    <span className="tag tag--muted">{scenario.difficulty}</span>
                    {scenario.solved ? (
                      <span className="tag tag--success">
                        <CheckIcon /> Решено
                      </span>
                    ) : null}
                  </div>
                  <p>{scenario.summary}</p>
                  <ul className="task-row__meta">
                    <li>{scenario.category}</li>
                    <li>
                      <ClockIcon /> {scenario.estimated_minutes} мин
                    </li>
                    <li>
                      <BoltIcon /> {scenario.points} баллов
                    </li>
                    <li>{scenario.attempts} попыток</li>
                  </ul>
                </div>
                <div className="task-row__score">
                  <strong>{scenario.best_score}</strong>
                  <span>из {scenario.points}</span>
                </div>
                <Link className="btn btn--primary" to={`/tasks/${scenario.slug}`}>
                  {scenario.solved ? 'Повторить' : scenario.attempts ? 'Продолжить' : 'Начать'}
                  <ArrowRightIcon />
                </Link>
              </article>
            ))}
          </div>
        )}

        <footer className="dashboard__footer">
          SecureLab · {scenarios.length} учебных сценариев · прогресс сохраняется автоматически
        </footer>
      </main>
    </div>
  )
}
