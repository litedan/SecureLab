import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { getApiErrorMessage } from '../api/client.js'
import FormField from '../components/FormField.jsx'
import { ArrowRightIcon, LockIcon, MailIcon } from '../components/icons.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import AuthLayout from '../layouts/AuthLayout.jsx'

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const redirectTo = location.state?.from?.pathname || '/'

  function updateField(field) {
    return (event) => {
      setForm((prev) => ({ ...prev, [field]: event.target.value }))
      if (error) setError('')
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      await login({ email: form.email.trim(), password: form.password })
      navigate(redirectTo, { replace: true })
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Не удалось выполнить вход. Попробуйте ещё раз.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <div className="auth-card">
        <header className="auth-card__header">
          <span className="eyebrow">Вход в систему</span>
          <h2>Рады видеть снова</h2>
          <p>Войдите, чтобы продолжить практику в SecureLab.</p>
        </header>

        {error ? (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        ) : null}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <FormField
            id="email"
            label="Email"
            icon={MailIcon}
            type="email"
            placeholder="student@example.com"
            autoComplete="email"
            autoFocus
            required
            value={form.email}
            onChange={updateField('email')}
          />

          <FormField
            id="password"
            label="Пароль"
            icon={LockIcon}
            type="password"
            placeholder="Введите пароль"
            autoComplete="current-password"
            required
            value={form.password}
            onChange={updateField('password')}
          />

          <button className="btn btn--primary btn--block" type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <span className="spinner" /> Входим…
              </>
            ) : (
              <>
                Войти <ArrowRightIcon />
              </>
            )}
          </button>
        </form>

        <div className="auth-card__switch">
          <span>Ещё нет аккаунта?</span>
          <Link to="/register">Зарегистрироваться</Link>
        </div>

        <div className="auth-card__security">
          <LockIcon />
          <span>Сессия защищена JWT. Пароль хранится только в виде хеша.</span>
        </div>
      </div>
    </AuthLayout>
  )
}
