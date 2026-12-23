import { useEffect, useState } from 'react'
import { api } from '../api/client.js'

const POLL_INTERVAL_MS = 2000
const CHART_WIDTH = 420
const CHART_HEIGHT = 148
const PAD = { top: 12, right: 12, bottom: 22, left: 58 }

const LEGEND_ITEMS = [
  { tone: 'sandbox', label: 'Песочница (CPU)' },
  { tone: 'target', label: 'Target (CPU)' },
  { tone: 'rx', label: 'Target: приём (rx)' },
  { tone: 'tx', label: 'Target: передача (tx)' },
]

const numberFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })

function parseTs(value) {
  const timestamp = Date.parse(value || '')
  return Number.isNaN(timestamp) ? null : timestamp
}

function formatClock(timestamp) {
  return new Date(timestamp).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function formatCpu(value) {
  return `${numberFormatter.format(value)}%`
}

function formatRate(value) {
  if (value >= 1024 * 1024) {
    return `${numberFormatter.format(value / (1024 * 1024))} МБ/с`
  }
  if (value >= 1024) {
    return `${numberFormatter.format(value / 1024)} КБ/с`
  }
  return `${numberFormatter.format(value)} Б/с`
}

function niceMax(value) {
  if (!Number.isFinite(value) || value <= 1) return 1
  const exponent = Math.floor(Math.log10(value))
  const power = 10 ** exponent
  const fraction = value / power
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10
  return nice * power
}

function buildPoints(timedSamples, accessor, minTs, maxTs, maxValue) {
  const plotWidth = CHART_WIDTH - PAD.left - PAD.right
  const plotHeight = CHART_HEIGHT - PAD.top - PAD.bottom
  const span = maxTs - minTs

  return timedSamples.map((sample) => {
    const raw = accessor(sample)
    const value = Number.isFinite(raw) ? Math.max(0, raw) : 0
    const ratio = span > 0 ? (sample._ts - minTs) / span : 0.5
    const x = PAD.left + ratio * plotWidth
    const y = PAD.top + plotHeight - (value / maxValue) * plotHeight
    return { x, y, value }
  })
}

function LineChart({ title, ariaLabel, timedSamples, series, events, formatValue }) {
  const minTs = timedSamples.reduce(
    (current, sample) => Math.min(current, sample._ts),
    timedSamples[0]._ts,
  )
  const maxTs = timedSamples.reduce(
    (current, sample) => Math.max(current, sample._ts),
    timedSamples[0]._ts,
  )
  const maxValue = niceMax(
    Math.max(
      0,
      ...timedSamples.flatMap((sample) =>
        series.map((item) => {
          const value = Number(sample[item.role]?.[item.metric])
          return Number.isFinite(value) ? Math.max(0, value) : 0
        }),
      ),
    ),
  )

  const plotWidth = CHART_WIDTH - PAD.left - PAD.right
  const plotHeight = CHART_HEIGHT - PAD.top - PAD.bottom
  const plotBottom = PAD.top + plotHeight
  const plotRight = PAD.left + plotWidth
  const span = maxTs - minTs
  const ticks = [0, maxValue / 2, maxValue]

  const visibleEvents = events
    .map((event) => ({ ...event, _ts: parseTs(event?.ts) }))
    .filter((event) => event._ts !== null && event._ts >= minTs && event._ts <= maxTs)

  const eventX = (timestamp) =>
    PAD.left + (span > 0 ? ((timestamp - minTs) / span) * plotWidth : plotWidth / 2)

  return (
    <div className="load-chart__block">
      <h4 className="load-chart__subtitle">{title}</h4>
      <svg
        className="load-chart__svg"
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        role="img"
        aria-label={ariaLabel}
      >
        {ticks.map((tick) => {
          const y = PAD.top + plotHeight - (tick / maxValue) * plotHeight
          return (
            <g key={tick}>
              <line
                className="load-chart__grid"
                x1={PAD.left}
                y1={y}
                x2={plotRight}
                y2={y}
              />
              <text
                className="load-chart__label"
                x={PAD.left - 6}
                y={y + 3}
                textAnchor="end"
              >
                {formatValue(tick)}
              </text>
            </g>
          )
        })}

        {visibleEvents.map((event, index) => {
          const x = eventX(event._ts)
          return (
            <line
              key={`event-${index}`}
              className={`load-chart__event ${
                event.passed ? 'load-chart__event--pass' : ''
              }`}
              x1={x}
              y1={PAD.top}
              x2={x}
              y2={plotBottom}
            >
              <title>
                {event.passed ? 'Проверка: успешно' : 'Проверка: не успешно'}
              </title>
            </line>
          )
        })}

        {series.map((item) => {
          const points = buildPoints(
            timedSamples,
            (sample) => sample[item.role]?.[item.metric],
            minTs,
            maxTs,
            maxValue,
          )
          return (
            <g key={item.tone}>
              {points.length > 1 ? (
                <polyline
                  className={`load-chart__line load-chart__line--${item.tone}`}
                  points={points
                    .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
                    .join(' ')}
                />
              ) : null}
              {points.length <= 40
                ? points.map((point, index) => (
                    <circle
                      key={index}
                      className={`load-chart__dot load-chart__dot--${item.tone}`}
                      cx={point.x}
                      cy={point.y}
                      r="2.2"
                    />
                  ))
                : null}
            </g>
          )
        })}

        <text className="load-chart__label" x={PAD.left} y={CHART_HEIGHT - 5}>
          {formatClock(minTs)}
        </text>
        <text
          className="load-chart__label"
          x={plotRight}
          y={CHART_HEIGHT - 5}
          textAnchor="end"
        >
          {formatClock(maxTs)}
        </text>
      </svg>
    </div>
  )
}

export default function LoadChart({ slug }) {
  const [samples, setSamples] = useState([])
  const [events, setEvents] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    let disposed = false
    let timer = null
    let controller = null

    async function load() {
      controller = new AbortController()
      try {
        const { data } = await api.get('/sandbox/metrics', {
          params: { slug },
          signal: controller.signal,
        })
        if (disposed) return
        setSamples(Array.isArray(data.samples) ? data.samples : [])
        setEvents(Array.isArray(data.events) ? data.events : [])
        setError('')
      } catch (requestError) {
        if (
          disposed ||
          requestError.code === 'ERR_CANCELED' ||
          requestError.name === 'CanceledError'
        ) {
          return
        }
        setError('Не удалось получить метрики нагрузки.')
      }
    }

    async function poll() {
      if (disposed) return
      await load()
      if (!disposed) {
        timer = window.setTimeout(poll, POLL_INTERVAL_MS)
      }
    }

    poll()

    return () => {
      disposed = true
      if (timer) window.clearTimeout(timer)
      if (controller) controller.abort()
    }
  }, [slug])

  const timedSamples = samples
    .map((sample) => ({ ...sample, _ts: parseTs(sample?.ts) }))
    .filter((sample) => sample._ts !== null)

  return (
    <section className="load-chart" aria-label="Нагрузка песочницы">
      <div className="load-chart__head">
        <h3 className="load-chart__title">Нагрузка песочницы</h3>
        <span className="load-chart__hint">обновление каждые 2 с</span>
      </div>

      {error ? (
        <p className="load-chart__error" role="status">
          {error}
        </p>
      ) : null}

      {timedSamples.length === 0 ? (
        <p className="load-chart__empty">Нет данных — запустите песочницу.</p>
      ) : (
        <>
          <div className="load-chart__legend">
            {LEGEND_ITEMS.map((item) => (
              <span className="load-chart__legend-item" key={item.tone}>
                <span className={`load-chart__swatch load-chart__swatch--${item.tone}`} />
                {item.label}
              </span>
            ))}
            <span className="load-chart__legend-item">
              <span className="load-chart__swatch load-chart__swatch--check-pass" />
              Проверка: успешно
            </span>
            <span className="load-chart__legend-item">
              <span className="load-chart__swatch load-chart__swatch--check-fail" />
              Проверка: не успешно
            </span>
          </div>

          <LineChart
            title="CPU, %"
            ariaLabel="График CPU контейнеров песочницы и target"
            timedSamples={timedSamples}
            events={events}
            formatValue={formatCpu}
            series={[
              { role: 'sandbox', metric: 'cpu', tone: 'sandbox' },
              { role: 'target', metric: 'cpu', tone: 'target' },
            ]}
          />

          <LineChart
            title="Сеть target, Б/с"
            ariaLabel="График сетевого обмена target: приём и передача"
            timedSamples={timedSamples}
            events={events}
            formatValue={formatRate}
            series={[
              { role: 'target', metric: 'rx_bps', tone: 'rx' },
              { role: 'target', metric: 'tx_bps', tone: 'tx' },
            ]}
          />
        </>
      )}
    </section>
  )
}
