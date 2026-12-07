import { Link } from 'react-router-dom'
import { ShieldIcon } from './icons.jsx'

export default function Brand({ compact = false, to = '/', className = '' }) {
  return (
    <Link to={to} className={`brand ${compact ? 'brand--compact' : ''} ${className}`.trim()}>
      <span className="brand__mark">
        <ShieldIcon />
      </span>
      <span className="brand__name">
        Secure<span>Lab</span>
      </span>
    </Link>
  )
}
