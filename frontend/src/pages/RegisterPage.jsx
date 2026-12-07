import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getApiErrorMessage, getApiFieldErrors } from '../api/client.js'
import FormField from '../components/FormField.jsx'
import { ArrowRightIcon, LockIcon, MailIcon, UserIcon } from '../components/icons.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import AuthLayout from '../layouts/AuthLayout.jsx'

const initialForm = { full_name: '', email: '', password: '', confirmPassword: '' }

export default function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()

  const [form, setForm] = useState(initialForm)
  const [fieldErrors, setFieldErrors] = useState({})
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function updateField(field) {
    return (event) => {
      setForm((prev) => ({ ...prev, [field]: event.target.value }))
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }))
      if (error) setError('')
    }
  }

  function validate() {
    const next = {}

    if (!form.email.trim()) {
      next.email = 'Введите email'
    }

    if (form.password.length < 8) {
      next.password = 'Пароль должен содержать минимум 8 символов'
    } else if (!/[A-Za-zА-Яа-яЁё]/.test(form.password) || !/\d/.test(form.password)) {
      next.password = 'Используйте хотя бы одну букву и одну цифру'
    }

    if (!form.confirmPassword) {
      next.confirmPassword = 'Повторите пароль'
    } else if (form.password !== form.confirmPassword) {
      next.confirmPassword = 'Пароли не совпадают'
    }

    setFieldErrors(next)
    return Object.keys(next).length === 0
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (!validate()) return

    setSubmitting(true)
    try {
      await register({
        email: form.email.trim(),
        password: form.password,
        full_name: form.full_name.trim(),
      })
      navigate('/', { replace: true })
    } catch (requestError) {
      setFieldErrors(getApiFieldErrors(requestError))
      setError(
        getApiErrorMessage(requestError, 'Не удалось создать аккаунт. Попробуйте ещё раз.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <div className="auth-card">
        <header className="auth-card__header">
          <span className="eyebrow">Создание аккаунта</span>
          <h2>Начните практику</h2>
          <p>Зарегистрируйтесь как студент — доступ к песочнице появится в следующем модуле.</p>
        </header>

        {error ? (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        ) : null}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <FormField
            id="full_name"
            label="Имя (необязательно)"
            icon={UserIcon}
            type="text"
            placeholder="Иван Студентов"
            autoComplete="name"
            autoFocus
            maxLength={120}
            value={form.full_name}
            onChange={updateField('full_name')}
            error={fieldErrors.full_name}
          />

          <FormField
            id="email"
            label="Email"
            icon={MailIcon}
            type="email"
            placeholder="student@example.com"
            autoComplete="email"
            required
            value={form.email}
            onChange={updateField('email')}
            error={fieldErrors.email}
          />

          <FormField
            id="password"
            label="Пароль"
            icon={LockIcon}
            type="password"
            placeholder="Минимум 8 символов"
            autoComplete="new-password"
            required
            value={form.password}
            onChange={updateField('password')}
            error={fieldErrors.password}
            hint="Минимум 8 символов, хотя бы одна буква и цифра"
          />

          <FormField
            id="confirmPassword"
            label="Повторите пароль"
            icon={LockIcon}
            type="password"
            placeholder="Ещё раз"
            autoComplete="new-password"
            required
            value={form.confirmPassword}
            onChange={updateField('confirmPassword')}
            error={fieldErrors.confirmPassword}
          />

          <button className="btn btn--primary btn--block" type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <span className="spinner" /> Создаём аккаунт…
              </>
            ) : (
              <>
                Зарегистрироваться <ArrowRightIcon />
              </>
            )}
          </button>
        </form>

        <div className="auth-card__switch">
          <span>Уже есть аккаунт?</span>
          <Link to="/login">Войти</Link>
        </div>

        <p className="auth-card__terms">
          Регистрируясь, вы получаете роль «Студент». Аккаунты администраторов создаются
          администратором системы.
        </p>
      </div>
    </AuthLayout>
  )
}
