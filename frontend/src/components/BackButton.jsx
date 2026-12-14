import { useNavigate } from 'react-router-dom'
import { ArrowLeftIcon } from './icons.jsx'

// Возвращает пользователя туда, откуда он пришёл. Если истории нет
// (например, страницу открыли по прямой ссылке), ведёт на fallback.
// Проп to задаёт предсказуемый переход в конкретный раздел.
export default function BackButton({ to, fallback = '/', label = 'Назад' }) {
  const navigate = useNavigate()

  function handleClick() {
    if (to) {
      navigate(to)
      return
    }

    const index = window.history.state?.idx
    if (typeof index === 'number' && index > 0) {
      navigate(-1)
      return
    }
    navigate(fallback, { replace: true })
  }

  return (
    <button
      type="button"
      className="page-back"
      onClick={handleClick}
      aria-label={to ? label : 'Вернуться назад'}
    >
      <ArrowLeftIcon />
      {label}
    </button>
  )
}
