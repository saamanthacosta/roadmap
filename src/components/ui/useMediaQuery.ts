import { useEffect, useState } from 'react'

/**
 * Subscribe to a CSS media query. The initial value is read synchronously so
 * dialogs render in the right mode on first paint.
 */
export function useMediaQuery(query: string): boolean {
  const getMatches = (): boolean => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false
    }
    try {
      return window.matchMedia(query).matches
    } catch {
      return false
    }
  }

  const [matches, setMatches] = useState(getMatches)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    let mediaQueryList: MediaQueryList
    try {
      mediaQueryList = window.matchMedia(query)
    } catch {
      return
    }
    const update = () => setMatches(mediaQueryList.matches)
    update()
    mediaQueryList.addEventListener('change', update)
    return () => mediaQueryList.removeEventListener('change', update)
  }, [query])

  return matches
}
