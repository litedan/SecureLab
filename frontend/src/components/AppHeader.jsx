import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import Brand from './Brand.jsx'
import { LogOutIcon } from './icons.jsx'

const roleLabels = {
  student: 'Студент',
  admin: 'Администратор',
}

function getInitials(user) {
  const source = (user.full_name || user.email || 'SL').trim()
  const parts = source.split(/\s+/)
  if (parts.length > 1) {
    return (parts[0][0] + parts[1][0]).toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

const navItems = [
  { to: '/', label: 'Главная', end: true },
  { to: '/tasks', label: 'Задания' },
  { to: '/profile', label: 'Кабинет' },
]

export default function AppHeader() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLoggingOut(true)
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <Brand compact />

        <nav className="topbar__nav" aria-label="Разделы">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `topbar__nav-item ${isActive ? 'topbar__nav-item--active' : ''}`
              }
            >
              {item.label}
            </NavLink>
          ))}
          {user.role === 'admin' ? (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `topbar__nav-item ${isActive ? 'topbar__nav-item--active' : ''}`
              }
            >
              Админка
            </NavLink>
          ) : null}
        </nav>

        <div className="topbar__user">
          <Link to="/profile" className="topbar__identity" title="Личный кабинет">
            <span className="avatar">{getInitials(user)}</span>
            <span className="topbar__identity-text">
              <strong>{user.full_name || 'Студент'}</strong>
              <em>{roleLabels[user.role] || user.role}</em>
            </span>
          </Link>
          <button
            type="button"
            className="icon-button"
            onClick={handleLogout}
            disabled={loggingOut}
            title="Выйти из аккаунта"
            aria-label="Выйти из аккаунта"
          >
            <LogOutIcon />
          </button>
        </div>
      </div>
    </header>
  )
}
