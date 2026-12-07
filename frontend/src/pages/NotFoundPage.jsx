import { Link } from 'react-router-dom'
import Brand from '../components/Brand.jsx'
import { ArrowRightIcon } from '../components/icons.jsx'

export default function NotFoundPage() {
  return (
    <div className="not-found">
      <div className="not-found__glow" aria-hidden="true" />
      <Brand />
      <div className="not-found__code">404</div>
      <h1>Страница не найдена</h1>
      <p>Проверьте адрес или вернитесь в личный кабинет.</p>
      <Link className="btn btn--primary" to="/">
        На главную <ArrowRightIcon />
      </Link>
    </div>
  )
}
