import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, getApiErrorMessage } from '../api/client.js'
import AppHeader from '../components/AppHeader.jsx'
import {
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  LayersIcon,
  LogOutIcon,
  ShieldIcon,
  TargetIcon,
} from '../components/icons.jsx'
import ScenarioIcon from '../components/ScenarioIcon.jsx'
import { useAuth } from '../context/AuthContext.jsx'

const roleLabels = {
  student: 'Студент',
  admin: 'Администратор',
}

const sandboxLabels = {
  loading: { label: 'проверяем', className: 'tag--muted' },
  stopped: { label: 'остановлена', className: 'tag--muted' },
  running: { label: 'запущена', className: 'tag--success' },
  unavailable: { label: 'Docker недоступен', className: 'tag--danger' },
}

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function getInitials(user) {
  const source = (user?.full_name || user?.email || 'SL').trim()
  const parts = source.split(/\s+/)
  if (parts.length > 1) return (parts[0][0] + parts[1][0]).toUpperCase()
  return source.slice(0, 2).toUpperCase()
}

export default function ProfilePage() {
  const { user: authUser, logout } = useAuth()
  const navigate = useNavigate()

  const [profile, setProfile] = useState(null)
  const [scenarios, setScenarios] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)

  useEffect(() => {
    let active = true

    async function load() {
      const [profileResult, scenariosResult] = await Promise.allSettled([
        api.get('/profile'),
        api.get('/scenarios'),
      ])
      if (!active) return
      if (profileResult.status === 'fulfilled') {
        setProfile(profileResult.value.data)
      } else {
        setError(
          getApiErrorMessage(profileResult.reason, 'Не удалось загрузить личный кабинет.'),
        )
      }
      if (scenariosResult.status === 'fulfilled') {
        setScenarios(scenariosResult.value.data.scenarios)
      }
      setLoading(false)
    }

    load()
    return () => {
      active = false
    }
  }, [])

  async function handleLogout() {
    setLoggingOut(true)
    await logout()
    navigate('/login', { replace: true })
  }

  const user = profile?.user || authUser
  const stats = profile?.stats
  const sandbox = profile?.sandbox || { status: 'loading' }
  const sandboxLabel = sandboxLabels[sandbox.status] || sandboxLabels.loading
  const progress = stats?.total_scenarios
    ? Math.round((stats.solved_scenarios / stats.total_scenarios) * 100)
    : 0

  return (
    <div className="dashboard profile-page">
      <AppHeader />

      <main className="dashboard__main">
        <section className="profile-hero">
          <div className="profile-hero__identity">
            <span className="profile-avatar">{getInitials(user)}</span>
            <div>
              <span className="eyebrow">
                <span className="eyebrow__dot" />
                Личный кабинет
              </span>
              <h1>{user.full_name || 'Студент SecureLab'}</h1>
              <p>
                {user.email} ·{' '}
                <span className={`role role--${user.role}`}>
                  {roleLabels[user.role] || user.role}
                </span>
              </p>
            </div>
          </div>

          <div className="profile-hero__actions">
            <span className={`tag ${sandboxLabel.className}`}>
              <span className="status-dot" /> Песочница: {sandboxLabel.label}
            </span>
            {user.role === 'admin' ? (
              <Link className="btn btn--ghost" to="/admin">
                <ShieldIcon /> Админ-панель
              </Link>
            ) : null}
            <button
              type="button"
              className="btn btn--ghost"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              <LogOutIcon /> {loggingOut ? 'Выходим…' : 'Выйти'}
            </button>
          </div>
        </section>

        {error ? (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        ) : null}

        <section className="stat-grid" aria-label="Моя статистика">
          <article className="stat-card">
            <span className="stat-card__label">Решено</span>
            <strong className="stat-card__value">
              {loading ? '…' : `${stats?.solved_scenarios ?? 0} / ${stats?.total_scenarios ?? 0}`}
            </strong>
            <em className="stat-card__hint">учебных сценариев</em>
          </article>
          <article className="stat-card">
            <span className="stat-card__label">Баллы</span>
            <strong className="stat-card__value">{loading ? '…' : stats?.points ?? 0}</strong>
            <em className="stat-card__hint">из {stats?.max_points ?? 0} возможных</em>
          </article>
          <article className="stat-card">
            <span className="stat-card__label">Попытки</span>
            <strong className="stat-card__value">{loading ? '…' : stats?.total_attempts ?? 0}</strong>
            <em className="stat-card__hint">
              успешных: {stats?.passed_attempts ?? 0}
            </em>
          </article>
          <article className="stat-card">
            <span className="stat-card__label">Прогресс</span>
            <strong className="stat-card__value">{loading ? '…' : `${progress}%`}</strong>
            <em className="stat-card__hint">курс пройден</em>
          </article>
        </section>

        <div className="profile-grid">
          <section className="panel">
            <header className="panel__header">
              <div>
                <span className="panel__eyebrow">Мои задания</span>
                <h2>Прогресс по сценариям</h2>
              </div>
              <Link className="btn btn--ghost btn--small" to="/tasks">
                Все задания <ArrowRightIcon />
              </Link>
            </header>

            {loading ? (
              <p className="admin-muted">Загружаем прогресс…</p>
            ) : scenarios.length === 0 ? (
              <div className="empty-state">
                <LayersIcon />
                <p>Сценарии пока не загружены.</p>
              </div>
            ) : (
              <div className="profile-progress">
                {scenarios.map((scenario) => {
                  const filled = scenario.solved
                    ? 100
                    : Math.min(45, scenario.attempts * 15)
                  return (
                    <article className="profile-progress__row" key={scenario.id}>
                      <span className="profile-progress__icon">
                        <ScenarioIcon slug={scenario.slug} />
                      </span>
                      <div className="profile-progress__body">
                        <div className="profile-progress__title">
                          <Link to={`/tasks/${scenario.slug}`}>{scenario.title}</Link>
                          <span>
                            {scenario.best_score} / {scenario.points}
                          </span>
                        </div>
                        <div className="profile-progress__bar">
                          <span style={{ width: `${filled}%` }} />
                        </div>
                        <em>
                          {scenario.difficulty} · {scenario.attempts} попыток ·{' '}
                          {scenario.estimated_minutes} мин
                        </em>
                      </div>
                      {scenario.solved ? (
                        <span className="tag tag--success">
                          <CheckIcon /> Решено
                        </span>
                      ) : (
                        <Link className="btn btn--ghost btn--small" to={`/tasks/${scenario.slug}`}>
                          {scenario.attempts ? 'Продолжить' : 'Начать'}
                        </Link>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <aside className="profile-side">
            <section className="panel">
              <header className="panel__header">
                <div>
                  <span className="panel__eyebrow">Аккаунт</span>
                  <h2>Данные профиля</h2>
                </div>
              </header>
              <dl className="details-list">
                <div>
                  <dt>Email</dt>
                  <dd>{user.email}</dd>
                </div>
                <div>
                  <dt>Роль</dt>
                  <dd>
                    <span className={`role role--${user.role}`}>
                      {roleLabels[user.role] || user.role}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Регистрация</dt>
                  <dd>{formatDate(user.created_at)}</dd>
                </div>
                <div>
                  <dt>ID</dt>
                  <dd className="mono">#{user.id}</dd>
                </div>
                <div>
                  <dt>Песочница</dt>
                  <dd>
                    <span className={`tag ${sandboxLabel.className}`}>
                      {sandboxLabel.label}
                    </span>
                  </dd>
                </div>
              </dl>
              <div className="sandbox-target sandbox-target--compact">
                <TargetIcon />
                <span>
                  Учебный узел: <code>{sandbox.target_host || 'target'}</code>
                </span>
              </div>
            </section>

            <section className="panel">
              <header className="panel__header">
                <div>
                  <span className="panel__eyebrow">История</span>
                  <h2>Последние попытки</h2>
                </div>
                <ClockIcon className="profile-side__clock" />
              </header>

              {loading ? (
                <p className="admin-muted">Загружаем историю…</p>
              ) : profile?.recent_submissions?.length ? (
                <ul className="profile-history">
                  {profile.recent_submissions.map((submission) => (
                    <li className="profile-history__item" key={submission.id}>
                      <span
                        className={`profile-history__marker ${
                          submission.passed ? 'profile-history__marker--pass' : ''
                        }`}
                      />
                      <div>
                        <Link to={`/tasks/${submission.scenario_slug}`}>
                          {submission.scenario_title}
                        </Link>
                        <em>{formatDateTime(submission.created_at)}</em>
                      </div>
                      <span
                        className={`tag ${
                          submission.passed ? 'tag--success' : 'tag--danger'
                        }`}
                      >
                        {submission.passed ? 'PASS' : 'FAIL'} · {submission.score}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="empty-state">
                  <ClockIcon />
                  <p>Попыток ещё нет. Откройте первое задание, чтобы начать.</p>
                </div>
              )}
            </section>
          </aside>
        </div>

        <footer className="dashboard__footer">
          SecureLab · данные профиля и прогресс хранятся в PostgreSQL
        </footer>
      </main>
    </div>
  )
}
