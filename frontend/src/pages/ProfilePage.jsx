import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, getApiErrorMessage, getApiFieldErrors } from '../api/client.js'
import AppHeader from '../components/AppHeader.jsx'
import BackButton from '../components/BackButton.jsx'
import FormField from '../components/FormField.jsx'
import UserAvatar from '../components/UserAvatar.jsx'
import {
  ArrowRightIcon,
  CameraIcon,
  CheckIcon,
  ClockIcon,
  LayersIcon,
  LockIcon,
  LogOutIcon,
  ShieldIcon,
  TargetIcon,
  TrashIcon,
  UserIcon,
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

const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
const AVATAR_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp']
const AVATAR_MAX_BYTES = 4 * 1024 * 1024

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

const EMPTY_PASSWORDS = {
  current_password: '',
  new_password: '',
  confirm_password: '',
}

export default function ProfilePage() {
  const { user: authUser, logout, updateUser } = useAuth()
  const navigate = useNavigate()

  const [profile, setProfile] = useState(null)
  const [scenarios, setScenarios] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)

  const [name, setName] = useState('')
  const [nameError, setNameError] = useState('')
  const [nameNotice, setNameNotice] = useState('')
  const [savingName, setSavingName] = useState(false)

  const [passwords, setPasswords] = useState(EMPTY_PASSWORDS)
  const [passwordErrors, setPasswordErrors] = useState({})
  const [passwordError, setPasswordError] = useState('')
  const [passwordNotice, setPasswordNotice] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  const [avatarFile, setAvatarFile] = useState(null)
  const [avatarPreview, setAvatarPreview] = useState('')
  const [avatarError, setAvatarError] = useState('')
  const [avatarNotice, setAvatarNotice] = useState('')
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [avatarVersion, setAvatarVersion] = useState('')
  const fileInputRef = useRef(null)
  const previewUrlRef = useRef('')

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

  const user = profile?.user || authUser

  useEffect(() => {
    setName(user?.full_name || '')
  }, [user?.full_name])

  function clearPreview() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = ''
    }
    setAvatarPreview('')
  }

  async function handleLogout() {
    setLoggingOut(true)
    await logout()
    navigate('/login', { replace: true })
  }

  function applyUser(nextUser) {
    setProfile((current) => (current ? { ...current, user: nextUser } : current))
    updateUser(nextUser)
  }

  function openFilePicker() {
    setAvatarError('')
    setAvatarNotice('')
    fileInputRef.current?.click()
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setAvatarError('')
    setAvatarNotice('')

    const extension = file.name.split('.').pop()?.toLowerCase()
    const typeIsValid =
      AVATAR_TYPES.includes(file.type) ||
      (!file.type && AVATAR_EXTENSIONS.includes(extension))

    if (!typeIsValid) {
      setAvatarError('Поддерживаются PNG, JPEG, GIF и WebP.')
      return
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setAvatarError('Аватар должен быть не больше 4 МБ.')
      return
    }

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
    }
    const previewUrl = URL.createObjectURL(file)
    previewUrlRef.current = previewUrl
    setAvatarFile(file)
    setAvatarPreview(previewUrl)
  }

  function cancelAvatar() {
    setAvatarFile(null)
    setAvatarError('')
    clearPreview()
  }

  async function saveAvatar() {
    if (!avatarFile) return
    setAvatarBusy(true)
    setAvatarError('')
    setAvatarNotice('')

    try {
      const form = new FormData()
      form.append('avatar', avatarFile)
      const { data } = await api.post('/profile/avatar', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      applyUser(data.user)
      setAvatarVersion(String(Date.now()))
      setAvatarNotice('Аватар обновлён.')
      setAvatarFile(null)
      clearPreview()
    } catch (requestError) {
      setAvatarError(getApiErrorMessage(requestError, 'Не удалось загрузить аватар.'))
    } finally {
      setAvatarBusy(false)
    }
  }

  async function deleteAvatar() {
    setAvatarBusy(true)
    setAvatarError('')
    setAvatarNotice('')

    try {
      const { data } = await api.delete('/profile/avatar')
      applyUser(data.user)
      setAvatarVersion('')
      setAvatarNotice('Аватар удалён.')
    } catch (requestError) {
      setAvatarError(getApiErrorMessage(requestError, 'Не удалось удалить аватар.'))
    } finally {
      setAvatarBusy(false)
    }
  }

  async function handleNameSubmit(event) {
    event.preventDefault()
    setNameError('')
    setNameNotice('')

    const fullName = name.trim()
    if (fullName.length > 120) {
      setNameError('Имя не должно быть длиннее 120 символов.')
      return
    }

    setSavingName(true)
    try {
      const { data } = await api.patch('/profile', { full_name: fullName })
      applyUser(data.user)
      setNameNotice('Имя сохранено.')
    } catch (requestError) {
      const fields = getApiFieldErrors(requestError)
      setNameError(
        fields.full_name || getApiErrorMessage(requestError, 'Не удалось сохранить имя.'),
      )
    } finally {
      setSavingName(false)
    }
  }

  function updatePasswordField(field, value) {
    setPasswords((current) => ({ ...current, [field]: value }))
    setPasswordErrors((current) => ({ ...current, [field]: '' }))
    setPasswordError('')
    setPasswordNotice('')
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault()
    setPasswordErrors({})
    setPasswordError('')
    setPasswordNotice('')

    const errors = {}
    if (!passwords.current_password) {
      errors.current_password = 'Введите текущий пароль.'
    }
    if (!passwords.new_password) {
      errors.new_password = 'Введите новый пароль.'
    } else if (passwords.new_password.length < 8) {
      errors.new_password = 'Пароль должен содержать минимум 8 символов.'
    } else if (
      !/[A-Za-zА-Яа-яЁё]/.test(passwords.new_password) ||
      !/\d/.test(passwords.new_password)
    ) {
      errors.new_password = 'Пароль должен содержать хотя бы одну букву и одну цифру.'
    } else if (passwords.new_password === passwords.current_password) {
      errors.new_password = 'Новый пароль должен отличаться от текущего.'
    }
    if (passwords.confirm_password !== passwords.new_password) {
      errors.confirm_password = 'Пароли не совпадают.'
    }

    if (Object.keys(errors).length) {
      setPasswordErrors(errors)
      return
    }

    setSavingPassword(true)
    try {
      await api.post('/profile/password', {
        current_password: passwords.current_password,
        new_password: passwords.new_password,
      })
      setPasswords(EMPTY_PASSWORDS)
      setPasswordNotice('Пароль обновлён.')
    } catch (requestError) {
      const fields = getApiFieldErrors(requestError)
      if (Object.keys(fields).length) {
        setPasswordErrors(fields)
      } else {
        setPasswordError(
          getApiErrorMessage(requestError, 'Не удалось изменить пароль.'),
        )
      }
    } finally {
      setSavingPassword(false)
    }
  }

  const stats = profile?.stats
  const sandbox = profile?.sandbox || { status: 'loading' }
  const sandboxLabel = sandboxLabels[sandbox.status] || sandboxLabels.loading
  const progress = stats?.total_scenarios
    ? Math.round((stats.solved_scenarios / stats.total_scenarios) * 100)
    : 0
  const hasAvatar = Boolean(user?.avatar_version)

  return (
    <div className="dashboard profile-page">
      <AppHeader />

      <main className="dashboard__main">
        <BackButton />

        <section className="profile-hero">
          <div className="profile-hero__identity">
            <UserAvatar
              user={user}
              className="profile-avatar"
              version={avatarVersion}
              alt="Аватар"
            />
            <div>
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

        <section className="settings-grid" aria-label="Настройки профиля">
          <section className="panel settings-panel">
            <header className="panel__header">
              <div>
                <h2>Профиль</h2>
                <p className="panel__subtitle">Аватар и отображаемое имя</p>
              </div>
            </header>

            <div className="avatar-editor">
              <UserAvatar
                user={user}
                className="profile-avatar profile-avatar--editor"
                version={avatarVersion}
                alt="Аватар"
              />
              <div className="avatar-editor__body">
                <strong>Фото профиля</strong>
                <p>PNG, JPEG, GIF или WebP. Максимум 4 МБ.</p>
                <div className="avatar-editor__actions">
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    onClick={openFilePicker}
                    disabled={avatarBusy}
                  >
                    <CameraIcon /> {hasAvatar ? 'Заменить фото' : 'Загрузить фото'}
                  </button>
                  {hasAvatar ? (
                    <button
                      type="button"
                      className="btn btn--danger btn--small"
                      onClick={deleteAvatar}
                      disabled={avatarBusy || Boolean(avatarFile)}
                    >
                      <TrashIcon /> Удалить
                    </button>
                  ) : null}
                </div>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept={AVATAR_TYPES.join(',')}
                className="visually-hidden"
                onChange={handleFileChange}
                tabIndex={-1}
              />
            </div>

            {avatarPreview ? (
              <div className="avatar-preview">
                <img src={avatarPreview} alt="Предпросмотр аватара" />
                <div className="avatar-preview__body">
                  <strong>{avatarFile?.name}</strong>
                  <em>
                    {Math.round((avatarFile?.size || 0) / 1024)} КБ · ещё не сохранено
                  </em>
                  <div className="avatar-preview__actions">
                    <button
                      type="button"
                      className="btn btn--primary btn--small"
                      onClick={saveAvatar}
                      disabled={avatarBusy}
                    >
                      {avatarBusy ? 'Сохраняем…' : 'Сохранить'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--small"
                      onClick={cancelAvatar}
                      disabled={avatarBusy}
                    >
                      Отмена
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {avatarError ? (
              <p className="settings-message settings-message--error" role="alert">
                {avatarError}
              </p>
            ) : null}
            {avatarNotice ? (
              <p className="settings-message settings-message--success">{avatarNotice}</p>
            ) : null}

            <form className="settings-form" onSubmit={handleNameSubmit}>
              <FormField
                id="profile-name"
                label="Имя"
                icon={UserIcon}
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  setNameError('')
                  setNameNotice('')
                }}
                placeholder="Как к вам обращаться"
                maxLength={120}
                autoComplete="name"
                error={nameError}
              />
              <div className="settings-form__actions">
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={savingName || name.trim() === (user.full_name || '')}
                >
                  {savingName ? 'Сохраняем…' : 'Сохранить имя'}
                </button>
                {nameNotice ? (
                  <span className="settings-inline-notice">{nameNotice}</span>
                ) : null}
              </div>
            </form>
          </section>

          <section className="panel settings-panel">
            <header className="panel__header">
              <div>
                <h2>Безопасность</h2>
                <p className="panel__subtitle">Смена пароля от аккаунта</p>
              </div>
            </header>

            <form className="settings-form" onSubmit={handlePasswordSubmit}>
              <FormField
                id="current-password"
                label="Текущий пароль"
                type="password"
                icon={LockIcon}
                value={passwords.current_password}
                onChange={(event) =>
                  updatePasswordField('current_password', event.target.value)
                }
                placeholder="Введите текущий пароль"
                autoComplete="current-password"
                error={passwordErrors.current_password}
              />
              <FormField
                id="new-password"
                label="Новый пароль"
                type="password"
                icon={LockIcon}
                value={passwords.new_password}
                onChange={(event) =>
                  updatePasswordField('new_password', event.target.value)
                }
                placeholder="Минимум 8 символов"
                autoComplete="new-password"
                hint="Минимум 8 символов, хотя бы одна буква и одна цифра."
                error={passwordErrors.new_password}
              />
              <FormField
                id="confirm-password"
                label="Повторите новый пароль"
                type="password"
                icon={LockIcon}
                value={passwords.confirm_password}
                onChange={(event) =>
                  updatePasswordField('confirm_password', event.target.value)
                }
                placeholder="Повторите пароль"
                autoComplete="new-password"
                error={passwordErrors.confirm_password}
              />

              {passwordError ? (
                <p className="settings-message settings-message--error" role="alert">
                  {passwordError}
                </p>
              ) : null}

              <div className="settings-form__actions">
                <button type="submit" className="btn btn--primary" disabled={savingPassword}>
                  {savingPassword ? 'Обновляем…' : 'Сменить пароль'}
                </button>
                {passwordNotice ? (
                  <span className="settings-inline-notice settings-inline-notice--success">
                    {passwordNotice}
                  </span>
                ) : null}
              </div>
            </form>
          </section>
        </section>

        <div className="profile-grid">
          <section className="panel">
            <header className="panel__header">
              <div>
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
      </main>
    </div>
  )
}
