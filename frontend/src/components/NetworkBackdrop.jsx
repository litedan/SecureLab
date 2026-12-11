import { useEffect, useRef } from 'react'

const SERVICE_LABELS = [':22 ssh', ':80 http', ':443 https', ':3306 db', ':8080 http']

function makeRandom(seed) {
  let state = seed % 2147483647
  if (state <= 0) state += 2147483646
  return () => {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }
}

// Фоновая карта сети: узлы, связи, сканирующая линия и пакеты.
// Рисуется на canvas, чтобы не грузить DOM и не мешать вёрстке.
export default function NetworkBackdrop() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return undefined

    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let reducedMotion = media?.matches ?? false
    let nodes = []
    let edges = []
    let packets = []
    let flashes = []
    let width = 0
    let height = 0
    let frame = 0
    let running = true
    let lastTime = performance.now()
    const startedAt = performance.now()

    function createPacket() {
      return {
        edge: Math.floor(Math.random() * edges.length),
        progress: Math.random(),
        speed: 0.000055 + Math.random() * 0.00007,
        direction: Math.random() > 0.5 ? 1 : -1,
        hostile: Math.random() < 0.16,
      }
    }

    function build() {
      const random = makeRandom(1977)
      const count = Math.round(Math.min(56, Math.max(24, width / 26)))
      nodes = []

      for (let index = 0; index < count; index += 1) {
        const x = 24 + random() * (width - 48)
        const y = 24 + random() * (height - 48)
        nodes.push({
          baseX: x,
          baseY: y,
          x,
          y,
          phase: random() * Math.PI * 2,
          speed: 0.35 + random() * 0.65,
          ampX: 8 + random() * 22,
          ampY: 6 + random() * 16,
          radius: 1 + random() * 1.2,
          label: null,
          highlight: 0,
        })
      }

      // Разреженная стабильная топология: по два ближайших соседа.
      const seen = new Set()
      edges = []
      nodes.forEach((node, index) => {
        const nearest = nodes
          .map((other, otherIndex) => ({
            index: otherIndex,
            distance: Math.hypot(node.baseX - other.baseX, node.baseY - other.baseY),
          }))
          .filter((item) => item.index !== index)
          .sort((first, second) => first.distance - second.distance)
          .slice(0, 2)

        nearest.forEach(({ index: otherIndex }) => {
          const key =
            index < otherIndex ? `${index}-${otherIndex}` : `${otherIndex}-${index}`
          if (seen.has(key)) return
          seen.add(key)
          edges.push({ a: index, b: otherIndex })
        })
      })

      // Подписи сервисов оставляем только по краям — центр занят заголовком.
      if (width >= 760) {
        let labelIndex = 0
        nodes.forEach((node) => {
          if (labelIndex >= SERVICE_LABELS.length) return
          const outer = node.baseX < width * 0.24 || node.baseX > width * 0.76
          if (outer && random() > 0.45) {
            node.label = SERVICE_LABELS[labelIndex]
            labelIndex += 1
          }
        })
      }

      const packetCount = width < 720 ? 4 : 8
      packets = Array.from(
        { length: edges.length ? packetCount : 0 },
        createPacket,
      )
      flashes = []
    }

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect()
      width = Math.max(1, rect.width)
      height = Math.max(1, rect.height)
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)

      canvas.width = Math.round(width * pixelRatio)
      canvas.height = Math.round(height * pixelRatio)
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)

      build()
    }

    function draw(time, delta) {
      context.clearRect(0, 0, width, height)

      const drift = reducedMotion ? 0 : time - startedAt
      nodes.forEach((node) => {
        node.x =
          node.baseX + Math.sin(drift * 0.00035 * node.speed + node.phase) * node.ampX
        node.y =
          node.baseY + Math.cos(drift * 0.00027 * node.speed + node.phase) * node.ampY
      })

      let scanX = null
      if (!reducedMotion) {
        const period = 15000
        scanX = ((time % period) / period) * (width + 220) - 110

        const gradient = context.createLinearGradient(scanX - 90, 0, scanX + 20, 0)
        gradient.addColorStop(0, 'rgba(47, 123, 255, 0)')
        gradient.addColorStop(0.75, 'rgba(47, 123, 255, 0.035)')
        gradient.addColorStop(1, 'rgba(122, 167, 255, 0.12)')
        context.fillStyle = gradient
        context.fillRect(scanX - 90, 0, 110, height)

        context.strokeStyle = 'rgba(140, 190, 255, 0.09)'
        context.lineWidth = 1
        context.beginPath()
        context.moveTo(scanX, 0)
        context.lineTo(scanX, height)
        context.stroke()
      }

      edges.forEach(({ a, b }) => {
        const first = nodes[a]
        const second = nodes[b]
        if (!first || !second) return

        const length = Math.hypot(first.x - second.x, first.y - second.y)
        const alpha = Math.max(0.025, 0.11 - length / 6000)

        context.strokeStyle = `rgba(92, 146, 232, ${alpha})`
        context.lineWidth = 1
        context.beginPath()
        context.moveTo(first.x, first.y)
        context.lineTo(second.x, second.y)
        context.stroke()
      })

      nodes.forEach((node) => {
        if (scanX !== null) {
          const proximity = Math.max(0, 1 - Math.abs(node.x - scanX) / 64)
          node.highlight = Math.max(node.highlight * 0.9, proximity)
        } else {
          node.highlight *= 0.9
        }

        const alpha = 0.3 + node.highlight * 0.45
        context.beginPath()
        context.arc(node.x, node.y, node.radius + node.highlight * 1.6, 0, Math.PI * 2)
        context.fillStyle = `rgba(150, 196, 255, ${alpha})`
        context.fill()

        if (node.highlight > 0.12) {
          context.beginPath()
          context.arc(node.x, node.y, 6 + node.highlight * 12, 0, Math.PI * 2)
          context.strokeStyle = `rgba(122, 167, 255, ${node.highlight * 0.32})`
          context.lineWidth = 1
          context.stroke()
        }

        if (node.label) {
          context.font =
            '10px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace'
          context.fillStyle = 'rgba(132, 172, 232, 0.36)'
          context.fillText(node.label, node.x + 9, node.y - 8)
        }
      })

      if (!reducedMotion) {
        packets.forEach((packet) => {
          const edge = edges[packet.edge]
          if (!edge) return
          const first = nodes[edge.a]
          const second = nodes[edge.b]
          if (!first || !second) return

          packet.progress += packet.speed * delta

          if (packet.progress >= 1) {
            const target = packet.direction === 1 ? second : first
            if (packet.hostile) {
              flashes.push({ x: target.x, y: target.y, life: 1 })
            }
            packet.edge = Math.floor(Math.random() * edges.length)
            packet.progress = 0
            packet.direction = Math.random() > 0.5 ? 1 : -1
            packet.hostile = Math.random() < 0.16
            return
          }

          const position =
            packet.direction === 1 ? packet.progress : 1 - packet.progress
          const x = first.x + (second.x - first.x) * position
          const y = first.y + (second.y - first.y) * position

          const trailPosition =
            packet.direction === 1
              ? Math.max(0, position - 0.05)
              : Math.min(1, position + 0.05)
          const trailX = first.x + (second.x - first.x) * trailPosition
          const trailY = first.y + (second.y - first.y) * trailPosition

          context.strokeStyle = packet.hostile
            ? 'rgba(255, 104, 104, 0.35)'
            : 'rgba(120, 176, 255, 0.32)'
          context.lineWidth = 1.2
          context.beginPath()
          context.moveTo(trailX, trailY)
          context.lineTo(x, y)
          context.stroke()

          context.beginPath()
          context.arc(x, y, packet.hostile ? 2 : 1.5, 0, Math.PI * 2)
          context.fillStyle = packet.hostile
            ? 'rgba(255, 130, 130, 0.85)'
            : 'rgba(176, 214, 255, 0.9)'
          context.shadowColor = packet.hostile
            ? 'rgba(255, 90, 90, 0.8)'
            : 'rgba(78, 148, 255, 0.8)'
          context.shadowBlur = 7
          context.fill()
          context.shadowBlur = 0
        })

        flashes = flashes.filter((flash) => {
          flash.life -= delta / 650
          return flash.life > 0
        })
        flashes.forEach((flash) => {
          const radius = 4 + (1 - flash.life) * 20
          context.beginPath()
          context.arc(flash.x, flash.y, radius, 0, Math.PI * 2)
          context.strokeStyle = `rgba(255, 112, 112, ${flash.life * 0.32})`
          context.lineWidth = 1.2
          context.stroke()
        })
      }
    }

    function loop(now) {
      if (!running) return
      const delta = Math.min(64, now - lastTime)
      lastTime = now
      draw(now, delta)
      frame = window.requestAnimationFrame(loop)
    }

    function startLoop() {
      running = true
      lastTime = performance.now()
      frame = window.requestAnimationFrame(loop)
    }

    function stopLoop() {
      running = false
      window.cancelAnimationFrame(frame)
    }

    function handleVisibility() {
      if (document.hidden) {
        stopLoop()
      } else if (!reducedMotion) {
        startLoop()
      }
    }

    function handleMotionChange(event) {
      reducedMotion = event.matches
      stopLoop()
      if (reducedMotion) {
        draw(performance.now(), 0)
      } else {
        startLoop()
      }
    }

    function handleResize() {
      resize()
      if (reducedMotion) draw(performance.now(), 0)
    }

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null
    observer?.observe(canvas.parentElement)
    window.addEventListener('resize', handleResize)
    document.addEventListener('visibilitychange', handleVisibility)
    media?.addEventListener?.('change', handleMotionChange)

    resize()
    if (reducedMotion) {
      draw(performance.now(), 0)
    } else {
      startLoop()
    }

    return () => {
      stopLoop()
      observer?.disconnect()
      window.removeEventListener('resize', handleResize)
      document.removeEventListener('visibilitychange', handleVisibility)
      media?.removeEventListener?.('change', handleMotionChange)
    }
  }, [])

  return <canvas className="hero-network" ref={canvasRef} aria-hidden="true" />
}
