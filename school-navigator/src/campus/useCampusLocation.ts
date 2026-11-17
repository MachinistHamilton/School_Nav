import { useEffect, useRef, useState } from 'react'
import { locationMaxAge, locationProblem, type LocationFix } from './campusGeography'

export function useCampusLocation() {
  const [fix, setFix] = useState<LocationFix | null>(null)
  const [status, setStatus] = useState<'idle' | 'locating' | 'tracking' | 'error'>('idle')
  const [error, setError] = useState('')
  const watch = useRef<number | null>(null)
  const expiry = useRef<ReturnType<typeof setTimeout> | null>(null)
  const generation = useRef(0)

  function clear() {
    generation.current++
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current)
    if (expiry.current !== null) clearTimeout(expiry.current)
    watch.current = null
    expiry.current = null
  }

  useEffect(() => () => {
    generation.current++
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current)
    if (expiry.current !== null) clearTimeout(expiry.current)
  }, [])

  function stop() {
    clear()
    setFix(null)
    setError('')
    setStatus('idle')
  }

  function start() {
    clear()
    setFix(null)
    setError('')
    const current = generation.current
    function fail(message: string) {
      if (generation.current !== current) return
      clear()
      setFix(null)
      setError(message)
      setStatus('error')
    }
    if (!window.isSecureContext) {
      fail('Location needs HTTPS on your phone. An ordinary HTTP network address will not work.')
      return
    }
    if (!navigator.geolocation) {
      fail('This browser does not support location. You can still search the campus map.')
      return
    }
    setStatus('locating')
    try {
      const id = navigator.geolocation.watchPosition((position) => {
        if (generation.current !== current) return
        const next = { longitude: position.coords.longitude, latitude: position.coords.latitude, accuracy: position.coords.accuracy, timestamp: position.timestamp }
        const problem = locationProblem(next)
        if (problem) { fail(problem); return }
        setFix(next)
        setStatus('tracking')
        if (expiry.current !== null) clearTimeout(expiry.current)
        expiry.current = setTimeout(() => fail('Location updates stopped. Request a fresh location before relying on the blue dot.'), Math.max(0, locationMaxAge - (Date.now() - next.timestamp)))
      }, (cause) => {
        fail(cause.code === 1 ? 'Location permission was denied. Allow location in your browser settings, then try again.'
          : cause.code === 3 ? 'Location timed out. Try again outdoors with location services enabled.'
            : 'Your device could not determine its location. Check location services and try again outdoors.')
      }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 })
      if (generation.current === current) watch.current = id
      else navigator.geolocation.clearWatch(id)
    } catch (cause) {
      fail(cause instanceof Error ? `Location could not start: ${cause.message}` : 'Location could not start in this browser.')
    }
  }

  return { fix, status, error, start, stop }
}
