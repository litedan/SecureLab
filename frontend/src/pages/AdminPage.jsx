import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, getApiErrorMessage, getApiFieldErrors } from '../api/client.js'
import AppHeader from '../components/AppHeader.jsx'
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  LayersIcon,
  PencilIcon,
  PlusIcon,
  RefreshIcon,
  ServerIcon,
  ShieldIcon,
  StopIcon,
  TargetIcon,
  TerminalIcon,
  TrashIcon,
  UserIcon,
} from '../components/icons.jsx'

const TABS = [
  { id: 'overview', label: 'Обзор' },
  { id: 'users', label: 'Пользователи' },
  { id: 'scenarios', label: 'Сценарии' },
  { id: 'sandboxes', label: 'Песочницы' },
]

const EMPTY_SCENARIO = {
  slug: '',
  title: '',
  summary: '',
  description: '',
  difficulty: 'Начальный',
  category: 'Сеть',
  estimated_minutes: 10,
  points: 100,
  target_host: 'target',
  check_script: '/opt/securelab/check.sh',
  order_index: 0,
  is_active: true,
}

const sandboxStatusLabels = {
  running: 'запущена',
  exited: 'остановлена',
  created: 'создана',
  paused: 'пауза',
  dead: 'ошибка',
  stopped: 'нет контейнера',
}

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) return '—'
  if (seconds < 60) return `${seconds} с`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} мин`
  const hours = Math.round(minutes / 60)
  return `${hours} ч`
}

function userLabel(user) {
  if (!user) return '—'
  return user.full_name ? `${user.full_name} · ${user.email}` : user.email
}

export default function AdminPage() {
  const [tab, setTab] = useState('overview')
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')

  const [stats, setStats] = useState(null)
  const [statsLoading, setStatsLoading] = useState(true)
  const [statsError, setStatsError] = useState('')

  const [users, setUsers] = useState([])
  const [usersLoading, setUsersLoading] = useState(true)
  const [usersError, setUsersError] = useState('')
  const [userSearch, setUserSearch] = useState('')
  const [userActionId, setUserActionId] = useState(null)

  const [scenarios, setScenarios] = useState([])
  const [scenariosLoading, setScenariosLoading] = useState(true)
  const [scenariosError, setScenariosError] = useState('')
  const [editingScenario, setEditingScenario] = useState(null)
  const [scenarioForm, setScenarioForm] = useState(null)
  const [scenarioFormErrors, setScenarioFormErrors] = useState({})
  const [scenarioSaving, setScenarioSaving] = useState(false)

  const [sandboxes, setSandboxes] = useState([])
  const [sandboxesLoading, setSandboxesLoading] = useState(true)
  const [sandboxesError, setSandboxesError] = useState('')
  const [dockerUnavailable, setDockerUnavailable] = useState('')
  const [sandboxActionId, setSandboxActionId] = useState(null)
  const [cleanupBusy, setCleanupBusy] = useState(false)
  const [cleanupResult, setCleanupResult] = useState(null)

  const loadStats = useCallback(async () => {
    setStatsLoading(true)
    setStatsError('')
    try {
      const { data } = await api.get('/admin/stats')
      setStats(data.stats)
    } catch (error) {
      setStatsError(getApiErrorMessage(error, 'Не удалось загрузить статистику.'))
    } finally {
      setStatsLoading(false)
    }
  }, [])

  const loadUsers = useCallback(async () => {
    setUsersLoading(true)
    setUsersError('')
    try {
      const { data } = await api.get('/admin/users')
      setUsers(data.users)
    } catch (error) {
      setUsersError(getApiErrorMessage(error, 'Не удалось загрузить пользователей.'))
    } finally {
      setUsersLoading(false)
    }
  }, [])

  const loadScenarios = useCallback(async () => {
    setScenariosLoading(true)
    setScenariosError('')
    try {
      const { data } = await api.get('/admin/scenarios')
      setScenarios(data.scenarios)
    } catch (error) {
      setScenariosError(getApiErrorMessage(error, 'Не удалось загрузить сценарии.'))
    } finally {
      setScenariosLoading(false)
    }
  }, [])

  const loadSandboxes = useCallback(async () => {
    setSandboxesLoading(true)
    setSandboxesError('')
    try {
      const { data } = await api.get('/admin/sandboxes')
      setSandboxes(data.sandboxes)
      setDockerUnavailable(data.docker_unavailable || '')
    } catch (error) {
      setSandboxesError(getApiErrorMessage(error, 'Не удалось загрузить песочницы.'))
    } finally {
      setSandboxesLoading(false)
    }
  }, [])

  useEffect(() => {
    loadStats()
    loadUsers()
    loadScenarios()
    loadSandboxes()
  }, [loadStats, loadUsers, loadScenarios, loadSandboxes])

  const filteredUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase()
    if (!query) return users
    return users.filter((user) => {
      const haystack = `${user.email} ${user.full_name || ''}`.toLowerCase()
      return haystack.includes(query)
    })
  }, [users, userSearch])

  const activeSandboxes = sandboxes.filter(
    (item) => item.session && item.session.is_active,
  ).length

  function showNotice(message) {
    setNotice(message)
    setActionError('')
  }

  function showError(error, fallback) {
    setActionError(getApiErrorMessage(error, fallback))
    setNotice('')
  }

  async function updateUser(user, patch, message) {
    setUserActionId(user.id)
    try {
      const { data } = await api.patch(`/admin/users/${user.id}`, patch)
      setUsers((current) =>
        current.map((item) => (item.id === data.user.id ? data.user : item)),
      )
      showNotice(message)
      loadStats()
    } catch (error) {
      showError(error, 'Не удалось обновить пользователя.')
    } finally {
      setUserActionId(null)
    }
  }

  function startCreateScenario() {
    setEditingScenario(null)
    setScenarioForm({ ...EMPTY_SCENARIO, order_index: scenarios.length + 1 })
    setScenarioFormErrors({})
    setActionError('')
  }

  function startEditScenario(scenario) {
    setEditingScenario(scenario)
    setScenarioForm({
      slug: scenario.slug,
      title: scenario.title,
      summary: scenario.summary,
      description: scenario.description,
      difficulty: scenario.difficulty,
      category: scenario.category,
      estimated_minutes: scenario.estimated_minutes,
      points: scenario.points,
      target_host: scenario.target_host,
      check_script: scenario.check_script,
      order_index: scenario.order_index,
      is_active: scenario.is_active,
    })
    setScenarioFormErrors({})
    setActionError('')
  }

  function closeScenarioForm() {
    setEditingScenario(null)
    setScenarioForm(null)
    setScenarioFormErrors({})
  }

  function updateScenarioField(field) {
    return (event) => {
      const value =
        event.target.type === 'checkbox' ? event.target.checked : event.target.value
      setScenarioForm((current) => ({ ...current, [field]: value }))
      setScenarioFormErrors((current) => ({ ...current, [field]: undefined }))
    }
  }

  async function saveScenario(event) {
    event.preventDefault()
    if (!scenarioForm) return

    setScenarioSaving(true)
    setScenarioFormErrors({})
    try {
      if (editingScenario) {
        const { data } = await api.patch(
          `/admin/scenarios/${editingScenario.id}`,
          scenarioForm,
        )
        setScenarios((current) =>
          current.map((item) => (item.id === data.scenario.id ? data.scenario : item)),
        )
        showNotice('Сценарий обновлён.')
      } else {
        const { data } = await api.post('/admin/scenarios', scenarioForm)
        setScenarios((current) => [...current, data.scenario])
        showNotice('Сценарий создан.')
      }
      closeScenarioForm()
      loadStats()
    } catch (error) {
      setScenarioFormErrors(getApiFieldErrors(error))
      showError(error, 'Не удалось сохранить сценарий.')
    } finally {
      setScenarioSaving(false)
    }
  }

  async function toggleScenario(scenario) {
    try {
      const { data } = await api.patch(`/admin/scenarios/${scenario.id}`, {
        is_active: !scenario.is_active,
      })
      setScenarios((current) =>
        current.map((item) => (item.id === data.scenario.id ? data.scenario : item)),
      )
      showNotice(
        data.scenario.is_active ? 'Сценарий включён.' : 'Сценарий выключен.',
      )
      loadStats()
    } catch (error) {
      showError(error, 'Не удалось изменить сценарий.')
    }
  }

  async function deleteScenario(scenario) {
    if (!window.confirm(`Удалить сценарий «${scenario.title}» и всю его историю?`)) {
      return
    }
    try {
      await api.delete(`/admin/scenarios/${scenario.id}`)
      setScenarios((current) => current.filter((item) => item.id !== scenario.id))
      showNotice('Сценарий удалён.')
      if (editingScenario?.id === scenario.id) closeScenarioForm()
      loadStats()
    } catch (error) {
      showError(error, 'Не удалось удалить сценарий.')
    }
  }

  async function stopSandbox(userId) {
    setSandboxActionId(userId)
    try {
      await api.post(`/admin/sandboxes/${userId}/stop`)
      showNotice('Песочница остановлена.')
      loadSandboxes()
      loadStats()
    } catch (error) {
      showError(error, 'Не удалось остановить песочницу.')
    } finally {
      setSandboxActionId(null)
    }
  }

  async function cleanupSandboxes(force) {
    setCleanupBusy(true)
    setCleanupResult(null)
    try {
      const { data } = await api.post('/admin/sandboxes/cleanup', { force })
      setCleanupResult(data)
      showNotice(
        force
          ? `Остановлено песочниц: ${data.cleaned.length}`
          : `Очистка простоя: проверено ${data.checked}, остановлено ${data.cleaned.length}`,
      )
      loadSandboxes()
      loadStats()
    } catch (error) {
      showError(error, 'Не удалось выполнить очистку.')
    } finally {
      setCleanupBusy(false)
    }
  }

  const totalSubmissions = stats?.submissions.total || 0
  const passedSubmissions = stats?.submissions.passed || 0
  const passRate = totalSubmissions
    ? Math.round((passedSubmissions / totalSubmissions) * 100)
    : 0

  return (
    <div className="dashboard admin-page">
      <AppHeader />

      <main className="dashboard__main">
        <section className="hero admin-hero">
          <div className="hero__text">
            <span className="eyebrow">
              <ShieldIcon />
              Панель администратора
            </span>
            <h1>Управление SecureLab</h1>
            <p>
              Пользователи, учебные сценарии и активные песочницы в одном месте.
              Очистка простаивающих контейнеров выполняется автоматически и вручную.
            </p>
          </div>

          <div className="api-status api-status--online">
            <span className="status-dot" />
            <div>
              <strong>Активных песочниц: {activeSandboxes}</strong>
              <em>сессии с активностью</em>
            </div>
          </div>
        </section>

        <nav className="admin-tabs" aria-label="Разделы админ-панели">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`admin-tabs__item ${tab === item.id ? 'admin-tabs__item--active' : ''}`}
              onClick={() => {
                setTab(item.id)
                setActionError('')
              }}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {notice ? (
          <div className="alert alert--success" role="status">
            <CheckIcon /> {notice}
          </div>
        ) : null}
        {actionError ? (
          <div className="alert alert--error" role="alert">
            <AlertIcon /> {actionError}
          </div>
        ) : null}

        {tab === 'overview' ? (
          <section className="admin-section">
            {statsError ? (
              <div className="alert alert--error" role="alert">
                {statsError}
              </div>
            ) : null}

            <div className="stat-grid">
              <article className="stat-card">
                <span className="stat-card__label">Пользователи</span>
                <strong className="stat-card__value">
                  {statsLoading ? '…' : stats?.users.total ?? 0}
                </strong>
                <em className="stat-card__hint">
                  из них администраторов: {stats?.users.admins ?? 0}
                </em>
              </article>
              <article className="stat-card">
                <span className="stat-card__label">Активные песочницы</span>
                <strong className="stat-card__value">
                  {statsLoading ? '…' : stats?.sandboxes.active_sessions ?? 0}
                </strong>
                <em className="stat-card__hint">
                  автоочистка через {formatDuration(stats?.sandboxes.idle_timeout_seconds)}
                </em>
              </article>
              <article className="stat-card">
                <span className="stat-card__label">Попытки</span>
                <strong className="stat-card__value">
                  {statsLoading ? '…' : totalSubmissions}
                </strong>
                <em className="stat-card__hint">
                  успешных: {passedSubmissions} · {passRate}%
                </em>
              </article>
              <article className="stat-card">
                <span className="stat-card__label">Сценарии</span>
                <strong className="stat-card__value">
                  {statsLoading ? '…' : stats?.scenarios.active ?? 0}
                </strong>
                <em className="stat-card__hint">
                  всего: {stats?.scenarios.total ?? 0}
                </em>
              </article>
            </div>

            <div className="content-grid">
              <section className="panel">
                <header className="panel__header">
                  <div>
                    <span className="panel__eyebrow">Последние события</span>
                    <h2>Проверки заданий</h2>
                  </div>
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    onClick={loadStats}
                    disabled={statsLoading}
                  >
                    <RefreshIcon /> Обновить
                  </button>
                </header>

                {statsLoading ? (
                  <p className="admin-muted">Загружаем статистику…</p>
                ) : stats?.recent_submissions.length ? (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Студент</th>
                          <th>Сценарий</th>
                          <th>Результат</th>
                          <th>Время</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.recent_submissions.map((submission) => (
                          <tr key={submission.id}>
                            <td>{submission.user_email}</td>
                            <td>{submission.scenario_title}</td>
                            <td>
                              <span
                                className={`tag ${
                                  submission.passed ? 'tag--success' : 'tag--danger'
                                }`}
                              >
                                {submission.passed ? 'PASS' : 'FAIL'} · {submission.score}
                              </span>
                            </td>
                            <td>{formatDateTime(submission.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="empty-state">
                    <LayersIcon />
                    <p>Пока нет ни одной проверки. Студенты ещё не отправляли ответы.</p>
                  </div>
                )}
              </section>

              <aside className="content-grid__side">
                <section className="panel">
                  <header className="panel__header">
                    <div>
                      <span className="panel__eyebrow">Фоновая очистка</span>
                      <h2>Параметры janitor</h2>
                    </div>
                  </header>
                  <dl className="details-list">
                    <div>
                      <dt>Статус</dt>
                      <dd>
                        <span
                          className={`tag ${
                            stats?.sandboxes.janitor_enabled ? 'tag--success' : 'tag--muted'
                          }`}
                        >
                          {stats?.sandboxes.janitor_enabled ? 'включена' : 'выключена'}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt>Таймаут простоя</dt>
                      <dd>{formatDuration(stats?.sandboxes.idle_timeout_seconds)}</dd>
                    </div>
                    <div>
                      <dt>Интервал проверки</dt>
                      <dd>{formatDuration(stats?.sandboxes.janitor_interval_seconds)}</dd>
                    </div>
                    <div>
                      <dt>Студентов</dt>
                      <dd>{stats?.users.students ?? 0}</dd>
                    </div>
                    <div>
                      <dt>Активных аккаунтов</dt>
                      <dd>{stats?.users.active ?? 0}</dd>
                    </div>
                  </dl>
                  <p className="panel__hint">
                    <ClockIcon />
                    Песочница без активности дольше таймаута останавливается
                    фоновым процессом. Открытие задания, терминал и проверка
                    продлевают сессию.
                  </p>
                </section>
              </aside>
            </div>
          </section>
        ) : null}

        {tab === 'users' ? (
          <section className="admin-section">
            <section className="panel">
              <header className="panel__header">
                <div>
                  <span className="panel__eyebrow">Аккаунты</span>
                  <h2>Пользователи</h2>
                </div>
                <div className="admin-toolbar">
                  <input
                    className="admin-search"
                    type="search"
                    placeholder="Поиск по email или имени"
                    value={userSearch}
                    onChange={(event) => setUserSearch(event.target.value)}
                    aria-label="Поиск пользователей"
                  />
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    onClick={loadUsers}
                    disabled={usersLoading}
                  >
                    <RefreshIcon /> Обновить
                  </button>
                </div>
              </header>

              {usersError ? (
                <div className="alert alert--error" role="alert">
                  {usersError}
                </div>
              ) : null}

              {usersLoading ? (
                <p className="admin-muted">Загружаем пользователей…</p>
              ) : filteredUsers.length === 0 ? (
                <div className="empty-state">
                  <UserIcon />
                  <p>Пользователи не найдены.</p>
                </div>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Пользователь</th>
                        <th>Роль</th>
                        <th>Статус</th>
                        <th>Прогресс</th>
                        <th>Песочница</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((user) => {
                        const session = user.sandbox
                        const sandboxActive = Boolean(session && session.is_active)
                        return (
                          <tr key={user.id}>
                            <td>
                              <strong>{user.full_name || 'Без имени'}</strong>
                              <em className="admin-table__sub">{user.email}</em>
                              <em className="admin-table__sub">
                                #{user.id} · {formatDateTime(user.created_at)}
                              </em>
                            </td>
                            <td>
                              <select
                                className="admin-select"
                                value={user.role}
                                disabled={userActionId === user.id}
                                onChange={(event) =>
                                  updateUser(
                                    user,
                                    { role: event.target.value },
                                    'Роль пользователя обновлена.',
                                  )
                                }
                                aria-label={`Роль ${user.email}`}
                              >
                                <option value="student">student</option>
                                <option value="admin">admin</option>
                              </select>
                            </td>
                            <td>
                              <span
                                className={`tag ${
                                  user.is_active ? 'tag--success' : 'tag--danger'
                                }`}
                              >
                                {user.is_active ? 'активен' : 'отключён'}
                              </span>
                            </td>
                            <td>
                              <strong>{user.solved}</strong> решено
                              <em className="admin-table__sub">
                                {user.attempts} попыток
                              </em>
                            </td>
                            <td>
                              <span
                                className={`tag ${
                                  sandboxActive ? 'tag--success' : 'tag--muted'
                                }`}
                              >
                                <span className="status-dot" />
                                {sandboxActive ? 'активна' : 'нет'}
                              </span>
                              {session?.last_activity_at ? (
                                <em className="admin-table__sub">
                                  {formatDateTime(session.last_activity_at)}
                                </em>
                              ) : null}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn--ghost btn--small"
                                onClick={() =>
                                  updateUser(
                                    user,
                                    { is_active: !user.is_active },
                                    user.is_active
                                      ? 'Пользователь отключён.'
                                      : 'Пользователь включён.',
                                  )
                                }
                                disabled={userActionId === user.id}
                              >
                                {user.is_active ? 'Отключить' : 'Включить'}
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </section>
        ) : null}

        {tab === 'scenarios' ? (
          <section className="admin-section">
            <section className="panel">
              <header className="panel__header">
                <div>
                  <span className="panel__eyebrow">Учебный контент</span>
                  <h2>Сценарии</h2>
                </div>
                <div className="admin-toolbar">
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    onClick={loadScenarios}
                    disabled={scenariosLoading}
                  >
                    <RefreshIcon /> Обновить
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary btn--small"
                    onClick={startCreateScenario}
                  >
                    <PlusIcon /> Новый сценарий
                  </button>
                </div>
              </header>

              {scenariosError ? (
                <div className="alert alert--error" role="alert">
                  {scenariosError}
                </div>
              ) : null}

              {scenarioForm ? (
                <form className="admin-form" onSubmit={saveScenario}>
                  <div className="admin-form__title">
                    <h3>
                      {editingScenario
                        ? `Редактирование: ${editingScenario.title}`
                        : 'Новый сценарий'}
                    </h3>
                    <button
                      type="button"
                      className="btn btn--ghost btn--small"
                      onClick={closeScenarioForm}
                    >
                      Отмена
                    </button>
                  </div>

                  <div className="admin-form__grid">
                    <label className="admin-field">
                      <span>Slug</span>
                      <input
                        className="admin-input"
                        value={scenarioForm.slug}
                        onChange={updateScenarioField('slug')}
                        placeholder="port-scan"
                      />
                      {scenarioFormErrors.slug ? (
                        <em>{scenarioFormErrors.slug}</em>
                      ) : null}
                    </label>
                    <label className="admin-field">
                      <span>Название</span>
                      <input
                        className="admin-input"
                        value={scenarioForm.title}
                        onChange={updateScenarioField('title')}
                      />
                      {scenarioFormErrors.title ? (
                        <em>{scenarioFormErrors.title}</em>
                      ) : null}
                    </label>
                    <label className="admin-field admin-field--wide">
                      <span>Краткое описание</span>
                      <input
                        className="admin-input"
                        value={scenarioForm.summary}
                        onChange={updateScenarioField('summary')}
                      />
                      {scenarioFormErrors.summary ? (
                        <em>{scenarioFormErrors.summary}</em>
                      ) : null}
                    </label>
                    <label className="admin-field admin-field--wide">
                      <span>Инструкция</span>
                      <textarea
                        className="admin-input admin-textarea"
                        rows={7}
                        value={scenarioForm.description}
                        onChange={updateScenarioField('description')}
                      />
                      {scenarioFormErrors.description ? (
                        <em>{scenarioFormErrors.description}</em>
                      ) : null}
                    </label>
                    <label className="admin-field">
                      <span>Сложность</span>
                      <input
                        className="admin-input"
                        value={scenarioForm.difficulty}
                        onChange={updateScenarioField('difficulty')}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Категория</span>
                      <input
                        className="admin-input"
                        value={scenarioForm.category}
                        onChange={updateScenarioField('category')}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Минут</span>
                      <input
                        className="admin-input"
                        type="number"
                        min="1"
                        value={scenarioForm.estimated_minutes}
                        onChange={updateScenarioField('estimated_minutes')}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Баллов</span>
                      <input
                        className="admin-input"
                        type="number"
                        min="0"
                        value={scenarioForm.points}
                        onChange={updateScenarioField('points')}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Target host</span>
                      <input
                        className="admin-input"
                        value={scenarioForm.target_host}
                        onChange={updateScenarioField('target_host')}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Check script</span>
                      <input
                        className="admin-input"
                        value={scenarioForm.check_script}
                        onChange={updateScenarioField('check_script')}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Порядок</span>
                      <input
                        className="admin-input"
                        type="number"
                        min="0"
                        value={scenarioForm.order_index}
                        onChange={updateScenarioField('order_index')}
                      />
                    </label>
                    <label className="admin-field admin-checkbox">
                      <input
                        type="checkbox"
                        checked={scenarioForm.is_active}
                        onChange={updateScenarioField('is_active')}
                      />
                      <span>Сценарий активен и виден студентам</span>
                    </label>
                  </div>

                  <div className="admin-form__actions">
                    <button
                      type="submit"
                      className="btn btn--primary"
                      disabled={scenarioSaving}
                    >
                      <CheckIcon />
                      {scenarioSaving ? 'Сохраняем…' : 'Сохранить сценарий'}
                    </button>
                  </div>
                </form>
              ) : null}

              {scenariosLoading ? (
                <p className="admin-muted">Загружаем сценарии…</p>
              ) : scenarios.length === 0 ? (
                <div className="empty-state">
                  <LayersIcon />
                  <p>Сценариев пока нет. Создайте первый.</p>
                </div>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Сценарий</th>
                        <th>Категория</th>
                        <th>Статус</th>
                        <th>Статистика</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {scenarios.map((scenario) => (
                        <tr key={scenario.id}>
                          <td>
                            <strong>{scenario.title}</strong>
                            <em className="admin-table__sub mono">{scenario.slug}</em>
                          </td>
                          <td>
                            {scenario.category}
                            <em className="admin-table__sub">
                              {scenario.difficulty} · {scenario.estimated_minutes} мин ·{' '}
                              {scenario.points} б.
                            </em>
                          </td>
                          <td>
                            <span
                              className={`tag ${
                                scenario.is_active ? 'tag--success' : 'tag--muted'
                              }`}
                            >
                              {scenario.is_active ? 'активен' : 'скрыт'}
                            </span>
                          </td>
                          <td>
                            {scenario.solved} решили
                            <em className="admin-table__sub">
                              {scenario.attempts} попыток
                            </em>
                          </td>
                          <td>
                            <div className="admin-row-actions">
                              <button
                                type="button"
                                className="btn btn--ghost btn--small"
                                onClick={() => startEditScenario(scenario)}
                              >
                                <PencilIcon /> Изменить
                              </button>
                              <button
                                type="button"
                                className="btn btn--ghost btn--small"
                                onClick={() => toggleScenario(scenario)}
                              >
                                {scenario.is_active ? 'Скрыть' : 'Включить'}
                              </button>
                              <button
                                type="button"
                                className="btn btn--ghost btn--small admin-btn-danger"
                                onClick={() => deleteScenario(scenario)}
                              >
                                <TrashIcon /> Удалить
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </section>
        ) : null}

        {tab === 'sandboxes' ? (
          <section className="admin-section">
            <section className="panel">
              <header className="panel__header">
                <div>
                  <span className="panel__eyebrow">Docker-ресурсы</span>
                  <h2>Песочницы</h2>
                </div>
                <div className="admin-toolbar">
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    onClick={loadSandboxes}
                    disabled={sandboxesLoading}
                  >
                    <RefreshIcon /> Обновить
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    onClick={() => cleanupSandboxes(false)}
                    disabled={cleanupBusy}
                  >
                    <ClockIcon /> Очистить простой
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--small admin-btn-danger"
                    onClick={() => {
                      if (window.confirm('Остановить все активные песочницы?')) {
                        cleanupSandboxes(true)
                      }
                    }}
                    disabled={cleanupBusy}
                  >
                    <StopIcon /> Остановить все
                  </button>
                </div>
              </header>

              {sandboxesError ? (
                <div className="alert alert--error" role="alert">
                  {sandboxesError}
                </div>
              ) : null}
              {dockerUnavailable ? (
                <div className="alert alert--error" role="alert">
                  Docker недоступен: {dockerUnavailable}. Показаны только сессии из БД.
                </div>
              ) : null}
              {cleanupResult ? (
                <div className="alert alert--success" role="status">
                  Проверено сессий: {cleanupResult.checked} · остановлено:{' '}
                  {cleanupResult.cleaned.length}
                  {cleanupResult.skipped ? ` · ${cleanupResult.skipped}` : ''}
                </div>
              ) : null}

              {sandboxesLoading ? (
                <p className="admin-muted">Загружаем состояние песочниц…</p>
              ) : sandboxes.length === 0 ? (
                <div className="empty-state">
                  <ServerIcon />
                  <p>Активных песочниц нет.</p>
                </div>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Пользователь</th>
                        <th>Docker</th>
                        <th>Сессия</th>
                        <th>Активность</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {sandboxes.map((item) => (
                        <tr key={item.user_id}>
                          <td>
                            <strong>{userLabel(item.user)}</strong>
                            {item.session?.sandbox_name ? (
                              <em className="admin-table__sub mono">
                                {item.session.sandbox_name}
                              </em>
                            ) : null}
                          </td>
                          <td>
                            <span
                              className={`tag ${
                                item.status === 'running' ? 'tag--success' : 'tag--muted'
                              }`}
                            >
                              <span className="status-dot" />
                              {sandboxStatusLabels[item.status] || item.status}
                            </span>
                            {item.container?.container_id ? (
                              <em className="admin-table__sub mono">
                                {item.container.container_id}
                              </em>
                            ) : null}
                          </td>
                          <td>
                            {item.session?.is_active ? (
                              <span className="tag tag--success">активна</span>
                            ) : (
                              <span className="tag tag--muted">нет</span>
                            )}
                            {item.session?.started_at ? (
                              <em className="admin-table__sub">
                                с {formatDateTime(item.session.started_at)}
                              </em>
                            ) : null}
                          </td>
                          <td>{formatDateTime(item.session?.last_activity_at)}</td>
                          <td>
                            <button
                              type="button"
                              className="btn btn--ghost btn--small admin-btn-danger"
                              onClick={() => stopSandbox(item.user_id)}
                              disabled={sandboxActionId === item.user_id}
                            >
                              <StopIcon />
                              {sandboxActionId === item.user_id
                                ? 'Останавливаем…'
                                : 'Остановить'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <p className="panel__hint">
                <ShieldIcon />
                Кнопка «Очистить простой» останавливает только песочницы, которые
                превысили таймаут. «Остановить все» принудительно завершает все
                активные сессии.
              </p>
            </section>
          </section>
        ) : null}

        <footer className="dashboard__footer">
          SecureLab Admin · управление пользователями, контентом и песочницами
        </footer>
      </main>
    </div>
  )
}
