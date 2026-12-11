import { Link } from 'react-router-dom'
import AppHeader from '../components/AppHeader.jsx'
import NetworkBackdrop from '../components/NetworkBackdrop.jsx'
import TypewriterText from '../components/TypewriterText.jsx'
import {
  ArrowRightIcon,
  CheckIcon,
  ScanIcon,
  ShieldIcon,
  TargetIcon,
  TerminalIcon,
} from '../components/icons.jsx'

const HERO_SEGMENTS = [
  { text: 'Осваивайте ' },
  { text: 'сетевую безопасность', className: 'text-gradient' },
  { text: ' на практике' },
]

const HERO_CARDS = [
  {
    index: '01',
    icon: ScanIcon,
    title: 'Сетевой разведчик',
    text: 'Сканирование портов, версии сервисов и скрытые директории на учебном узле.',
    action: 'К заданиям',
    to: '/tasks',
  },
  {
    index: '02',
    icon: TerminalIcon,
    title: 'Песочница',
    text: 'Настоящий терминал и узел target в изолированной Docker-сети без выхода в интернет.',
    action: 'Запустить',
    to: '/tasks',
  },
  {
    index: '03',
    icon: TargetIcon,
    title: 'Прогресс',
    text: 'Баллы, история попыток и статистика по каждому сценарию в личном кабинете.',
    action: 'В кабинет',
    to: '/profile',
  },
]

const features = [
  {
    icon: ShieldIcon,
    title: 'Изолированная песочница',
    text: 'Отдельная Docker-сеть без выхода в интернет. Экспериментируйте без риска для реальной инфраструктуры.',
  },
  {
    icon: TerminalIcon,
    title: 'Терминал в браузере',
    text: 'Настоящий bash через xterm.js и WebSocket. nmap, curl и nc — как на учебном стенде.',
  },
  {
    icon: CheckIcon,
    title: 'Автопроверка заданий',
    text: 'Bash-скрипт внутри контейнера сверяет ответ и сохраняет результат в базе.',
  },
  {
    icon: TargetIcon,
    title: 'Четыре сценария',
    text: 'Сканирование портов, HTTP-заголовки, скрытые пути и баннеры сервисов — от простого к сложному.',
  },
]

const steps = [
  {
    number: '01',
    title: 'Выберите задание',
    text: 'В разделе «Задания» собраны все сценарии с кратким описанием и сложностью.',
  },
  {
    number: '02',
    title: 'Запустите песочницу',
    text: 'Один клик — и во внутренней сети появляются контейнер и учебный узел target.',
  },
  {
    number: '03',
    title: 'Решите и проверьте',
    text: 'Работайте в терминале, запишите ответ в файл и нажмите «Проверить задание».',
  },
]

export default function HomePage() {
  return (
    <div className="dashboard home-page">
      <AppHeader />

      <section className="home-hero-full">
        <NetworkBackdrop />

        <div className="home-hero-full__inner">
          <h1 className="home-hero-full__title" aria-label="SecureLab">
            <span className="home-hero-full__secure">SECURE</span>
            <span className="home-hero-full__lab text-gradient">LAB</span>
          </h1>

          <p
            className="home-hero-full__typed"
            aria-label="Осваивайте сетевую безопасность на практике"
          >
            <TypewriterText segments={HERO_SEGMENTS} />
          </p>

          <div className="home-hero-full__actions">
            <Link className="btn btn--primary btn--large" to="/tasks">
              Перейти к заданиям <ArrowRightIcon />
            </Link>
            <Link className="btn btn--ghost btn--large" to="/profile">
              Личный кабинет
            </Link>
          </div>
        </div>

        <div className="home-hero-full__cards">
          {HERO_CARDS.map(({ index, icon: Icon, title, text, action, to }) => (
            <Link className="hero-glass-card" to={to} key={title}>
              <span className="hero-glass-card__top">
                <span className="hero-glass-card__icon">
                  <Icon />
                </span>
                <span className="hero-glass-card__index">{index}</span>
              </span>
              <h2>{title}</h2>
              <p>{text}</p>
              <span className="hero-glass-card__action">
                {action} <ArrowRightIcon />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <main className="dashboard__main home-content">
        <section className="home-section">
          <header className="home-section__header">
            <h2>Всё для практики — в одном месте</h2>
            <p>
              Не нужно поднимать виртуальные машины и настраивать VPN. Песочница
              создаётся автоматически и живёт только на время занятия.
            </p>
          </header>

          <div className="feature-grid">
            {features.map(({ icon: Icon, title, text }) => (
              <article className="feature-card" key={title}>
                <span className="feature-card__icon">
                  <Icon />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="home-section">
          <header className="home-section__header">
            <h2>Три шага до первого результата</h2>
          </header>

          <ol className="home-steps">
            {steps.map((step) => (
              <li className="home-step" key={step.number}>
                <span className="home-step__number">{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="home-cta">
          <div>
            <h2>Готовы открыть первое задание?</h2>
            <p>
              Все сценарии доступны сразу. Прогресс, баллы и история попыток
              сохраняются в личном кабинете.
            </p>
          </div>
          <div className="home-cta__actions">
            <Link className="btn btn--primary btn--large" to="/tasks">
              Список заданий <ArrowRightIcon />
            </Link>
            <Link className="btn btn--ghost btn--large" to="/profile">
              Мой прогресс
            </Link>
          </div>
        </section>
      </main>
    </div>
  )
}
