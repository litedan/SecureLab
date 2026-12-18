import { Link } from 'react-router-dom'
import AppHeader from '../components/AppHeader.jsx'
import { ArrowRightIcon } from '../components/icons.jsx'

const features = [
  {
    title: 'Изолированная песочница',
    text: 'Отдельная Docker-сеть без выхода в интернет. Экспериментируйте без риска для реальной инфраструктуры.',
  },
  {
    title: 'Терминал в браузере',
    text: 'Настоящий bash через xterm.js и WebSocket. nmap, curl и nc — как на учебном стенде.',
  },
  {
    title: 'Автопроверка заданий',
    text: 'Bash-скрипт внутри контейнера сверяет ответ и сохраняет результат в базе.',
  },
  {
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

      <main className="dashboard__main home-content">
        <section className="home-hero">
          <h1 className="home-hero__title">Практика сетевой безопасности</h1>
          <p className="home-hero__lead">
            SecureLab — задания с реальным терминалом в изолированной песочнице:
            сканирование, HTTP-заголовки, скрытые пути и баннеры сервисов.
          </p>
          <div className="home-hero__actions">
            <Link className="btn btn--primary btn--large" to="/tasks">
              Перейти к заданиям <ArrowRightIcon />
            </Link>
          </div>
        </section>

        <section className="home-section">
          <header className="home-section__header">
            <h2>Всё для практики — в одном месте</h2>
            <p>
              Не нужно поднимать виртуальные машины и настраивать VPN. Песочница
              создаётся автоматически и живёт только на время занятия.
            </p>
          </header>

          <div className="feature-grid">
            {features.map(({ title, text }) => (
              <article className="feature-card" key={title}>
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
              Все сценарии доступны сразу. Прогресс и история попыток
              сохраняются в личном кабинете.
            </p>
          </div>
          <div className="home-cta__actions">
            <Link className="btn btn--primary btn--large" to="/tasks">
              Список заданий <ArrowRightIcon />
            </Link>
          </div>
        </section>
      </main>
    </div>
  )
}
