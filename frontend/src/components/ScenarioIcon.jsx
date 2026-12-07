import { FlagIcon, LayersIcon, ScanIcon, ServerIcon, TerminalIcon } from './icons.jsx'

const scenarioIcons = {
  'port-scan': ScanIcon,
  'http-headers': ServerIcon,
  'hidden-path': FlagIcon,
  'service-banners': TerminalIcon,
}

export default function ScenarioIcon({ slug, ...props }) {
  const Icon = scenarioIcons[slug] || LayersIcon
  return <Icon {...props} />
}
