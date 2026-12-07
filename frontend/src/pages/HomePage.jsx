import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import AppHeader from '../components/AppHeader.jsx'
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  ClockIcon,
  ShieldIcon,
  TargetIcon,
  TerminalIcon,
  UserIcon,
} from '../components/icons.jsx'
import { useAuth } from '../context/AuthContext.jsx'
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

const sandboxLabels = {
  loading: 'проверяем',
  stopped: 'остановлена',
  running: 'запущена',
  unavailable: 'Docker недоступен',
}

export default function HomePage() {
  const { user } = useAuth()
  const [profile, setProfile] = useState(null)
  const [scenarios, setScenarios] = useState([])

  useEffect(() => {
    let active = true

    async function load() {
      const [profileResult, scenariosResult] = await Promise.allSettled([
        api.get('/profile'),
        api.get('/scenarios'),
      ])
      if (!active) return
      if (profileResult.status === 'fulfilled') setProfile(profileResult.value.data)
      if (scenariosResult.status === 'fulfilled') {
        setScenarios(scenariosResult.value.data.scenarios)
      }
    }

    load()
    return () => {
      active = false
    }
  }, [])

  const displayName = user.full_name?.split(' ')[0] || 'студент'
  const stats = profile?.stats
  const sandboxStatus = profile?.sandbox?.status || 'loading'
  const nextScenario = scenarios.find((scenario) => !scenario.solved) || scenarios[0]

  return (
    <div className="dashboard home-page">
      <AppHeader />

      <main className="dashboard__main">
        <section className="home-hero">
          <div className="home-hero__copy">
            <span className="eyebrow">
              <span className="eyebrow__dot" />
              Учебный киберполигон
            </span>
            <h1>
              Осваивайте{' '}
              <span className="text-gradient">сетевую безопасность</span> на практике
            </h1>
            <p className="home-hero__lead">
              SecureLab — это интерактивный симулятор для студентов. Настоящие
              инструменты, изолированная Docker-песочница и автоматическая проверка
              заданий без риска для реальной сети.
            </p>

            <div className="home-hero__actions">
              <Link className="btn btn--primary btn--large" to="/tasks">
                Перейти к заданиям <ArrowRightIcon />
              </Link>
              <Link className="btn btn--ghost btn--large" to="/profile">
                <UserIcon /> Личный кабинет
              </Link>
            </div>

            <ul className="home-hero__stats">
              <li>
                <strong>
                  {stats ? `${stats.solved_scenarios}/${stats.total_scenarios}` : '—'}
                </strong>
                <span>решено заданий</span>
              </li>
              <li>
                <strong>{stats ? stats.points : '—'}</strong>
                <span>набрано баллов</span>
              </li>
              <li>
                <strong className={`home-hero__sandbox home-hero__sandbox--${sandboxStatus}`}>
                  <span className="status-dot" />
                  {sandboxLabels[sandboxStatus] || sandboxStatus}
                </strong>
                <span>песочница</span>
              </li>
            </ul>

            <p className="home-hero__hello">
              <BoltIcon /> Привет, {displayName}. Продолжите с задания
              {nextScenario ? ` «${nextScenario.title}»` : ''} или начните с любого
              другого сценария.
            </p>
          </div>

          <div className="home-visual" aria-hidden="true">
            <div className="radar">
              <span className="radar__ring radar__ring--1" />
              <span className="radar__ring radar__ring--2" />
              <span className="radar__ring radar__ring--3" />
              <span className="radar__cross radar__cross--x" />
              <span className="radar__cross radar__cross--y" />
              <span className="radar__sweep" />
              <span className="radar__blip radar__blip--1" />
              <span className="radar__blip radar__blip--2" />
              <span className="radar__blip radar__blip--3" />
              <span className="radar__core">target</span>
            </div>

            <div className="home-visual__terminal">
              <div className="home-visual__bar">
                <span />
                <span />
                <span />
                <em>student@securelab:~</em>
              </div>
              <pre>
                <code>
                  <span className="home-visual__prompt">$</span> nmap -sT target{'\n'}
                  <span className="home-visual__dim">PORT     STATE  SERVICE</span>
                  {'\n'}
                  <span className="home-visual__ok">2222/tcp open   ssh</span>
                  {'\n'}
                  <span className="home-visual__ok">8080/tcp open   http</span>
                  {'\n'}
                  <span className="home-visual__ok">3306/tcp open   mysql</span>
                  {'\n\n'}
                  <span className="home-visual__prompt">$</span>{' '}
                  <span className="home-visual__cursor" />
                </code>
              </pre>
            </div>

            <span className="home-visual__badge">
              <ShieldIcon /> internal network · no internet
            </span>
          </div>
        </section>

        <section className="home-section">
          <header className="home-section__header">
            <span className="panel__eyebrow">Что внутри</span>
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
            <span className="panel__eyebrow">Как начать</span>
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
            <span className="home-cta__eyebrow">
              <ClockIcon /> Практика начинается здесь
            </span>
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

        <footer className="dashboard__footer">
          SecureLab · изолированные песочницы, веб-терминал и автопроверка заданий
        </footer>
      </main>
    </div>
  )
}
