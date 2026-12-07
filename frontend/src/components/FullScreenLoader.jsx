import { ShieldIcon } from './icons.jsx'

export default function FullScreenLoader({ label = 'Загружаем SecureLab…' }) {
  return (
    <div className="app-loader" role="status" aria-live="polite">
      <div className="app-loader__mark">
        <ShieldIcon />
      </div>
      <div className="app-loader__bar">
        <span />
      </div>
      <p>{label}</p>
    </div>
  )
}
