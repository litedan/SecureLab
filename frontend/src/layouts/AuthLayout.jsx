import Brand from '../components/Brand.jsx'
import { CheckIcon, ServerIcon, ShieldIcon, TerminalIcon } from '../components/icons.jsx'

const features = [
  {
    icon: ServerIcon,
    title: 'Изолированная песочница',
    text: 'Docker-контейнер без выхода в реальную сеть',
  },
  {
    icon: TerminalIcon,
    title: 'Терминал в браузере',
    text: 'xterm.js и WebSocket — как в настоящем SSH',
  },
  {
    icon: ShieldIcon,
    title: 'Автопроверка заданий',
    text: 'Скрипт внутри контейнера оценивает результат',
  },
]

export default function AuthLayout({ children }) {
  return (
    <div className="auth-page">
      <div className="auth-page__glow" aria-hidden="true" />
      <div className="auth-page__grid" aria-hidden="true" />

      <aside className="auth-showcase">
        <Brand className="auth-showcase__brand" />

        <div className="auth-showcase__body">
          <span className="eyebrow">
            <span className="eyebrow__dot" />
            Практика сетевой безопасности
          </span>
          <h1>
            Учитесь защищать сети — <span className="text-gradient">в безопасной песочнице</span>
          </h1>
          <p className="auth-showcase__lead">
            Реальные инструменты, изолированная среда и автоматическая проверка. Без риска для
            вашей сети и без сложной локальной настройки.
          </p>

          <ul className="feature-list">
            {features.map(({ icon: Icon, title, text }) => (
              <li key={title} className="feature-list__item">
                <span className="feature-list__icon">
                  <Icon />
                </span>
                <span>
                  <strong>{title}</strong>
                  <em>{text}</em>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="terminal-preview" aria-hidden="true">
          <div className="terminal-preview__bar">
            <span />
            <span />
            <span />
            <em>student@securelab:~</em>
          </div>
          <pre className="terminal-preview__body">
            <code>
              <span className="terminal-preview__prompt">$</span> nmap -sT 10.10.0.5{'\n'}
              <span className="terminal-preview__dim">Starting Nmap 7.94 ( https://nmap.org )</span>
              {'\n'}
              PORT     STATE  SERVICE{'\n'}
              <span className="terminal-preview__ok">22/tcp   open   ssh</span>
              {'\n'}
              <span className="terminal-preview__ok">80/tcp   open   http</span>
              {'\n'}
              <span className="terminal-preview__dim">443/tcp  closed https</span>
              {'\n\n'}
              <span className="terminal-preview__check">
                <CheckIcon /> Проверка: порт 80/tcp открыт
              </span>
            </code>
          </pre>
        </div>

        <p className="auth-showcase__footer">SecureLab MVP · учебная среда · v0.1</p>
      </aside>

      <main className="auth-panel">
        <div className="auth-panel__mobile-brand">
          <Brand />
        </div>
        <div className="auth-panel__inner">{children}</div>
        <p className="auth-panel__footer">
          Учебный проект. Не используйте реальные секреты в демонстрационных заданиях.
        </p>
      </main>
    </div>
  )
}
