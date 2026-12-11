/* eslint-disable react-refresh/only-export-components */
import { useEffect, useState } from 'react'

export function getInitials(user) {
  const source = (user?.full_name || user?.email || 'SL').trim()
  const parts = source.split(/\s+/)
  if (parts.length > 1) {
    return (parts[0][0] + parts[1][0]).toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

// Аватар из API или аккуратный fallback с инициалами.
// `version` позволяет принудительно перезагрузить картинку после обновления.
export default function UserAvatar({
  user,
  className = 'avatar',
  version,
  alt,
  style,
  ...rest
}) {
  const [failed, setFailed] = useState(false)
  const avatarUrl = user?.avatar_url
  const avatarVersion = user?.avatar_version || version || ''
  const cacheKey = `${avatarUrl || ''}::${avatarVersion}`
  // Если сервер уже сообщил, что аватара нет, не делаем лишний запрос за 404.
  const knownMissing = user?.avatar_version === null && !version

  useEffect(() => {
    setFailed(false)
  }, [cacheKey])

  const classes = ['user-avatar', className]

  if (!avatarUrl || knownMissing || failed) {
    return (
      <span className={classes.join(' ')} style={style} {...rest}>
        {getInitials(user)}
      </span>
    )
  }

  return (
    <span className={`${classes.join(' ')} user-avatar--image`} style={style} {...rest}>
      <img
        key={cacheKey}
        src={`${avatarUrl}?v=${encodeURIComponent(avatarVersion)}`}
        alt={alt ?? ''}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    </span>
  )
}
