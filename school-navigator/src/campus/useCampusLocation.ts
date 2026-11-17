import { useCallback, useEffect, useRef, useState } from 'react'
import { campusLocationZone, locationMaxAge, locationProblem, type CampusLocationZone, type LocationFix } from './campusGeography'

export function useCampusLocation() {
  const [fix, setFix] = useState<LocationFix | null>(null)
  const [status, setStatus] = useState<'idle' | 'locating' | 'tracking' | 'error'>('idle')
  const [error, setError] = useState('')
  const [zone, setZone] = useState<CampusLocationZone | null>(null)
  const watch = useRef<number | null>(null)
  const expiry = useRef<ReturnType<typeof setTimeout> | null>(null)
  const generation = useRef(0)
  const resumeOnReturn = useRef(false)
  const lastUpdate = useRef(0)

  const clear = useCallback(() => {
    generation.current++
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current)
    if (expiry.current !== null) clearTimeout(expiry.current)
    watch.current = null
    expiry.current = null
  }, [])

  useEffect(() => () => {
    generation.current++
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current)
    if (expiry.current !== null) clearTimeout(expiry.current)
  }, [])

  const stop = useCallback(() => {
    resumeOnReturn.current = false
    clear()
    setFix(null)
    setError('')
    setStatus('idle')
  }, [clear])

  const start = useCallback(() => {
    clear()
    setFix(null)
    setError('')
    const current = generation.current
    function fail(message: string, resumable = true) {
      if (generation.current !== current) return
      if (!resumable) resumeOnReturn.current = false
      clear()
      setFix(null)
      setError(message)
      setStatus('error')
    }
    if (!window.isSecureContext) {
      fail('Location needs HTTPS on your phone. An ordinary HTTP network address will not work.', false)
      return
    }
    if (!navigator.geolocation) {
      fail('This browser does not support location. You can still search the campus map.', false)
      return
    }
    resumeOnReturn.current = true
    lastUpdate.current = Date.now()
    setStatus('locating')
    try {
      const id = navigator.geolocation.watchPosition((position) => {
        if (generation.current !== current) return
        const next = { longitude: position.coords.longitude, latitude: position.coords.latitude, accuracy: position.coords.accuracy, timestamp: position.timestamp }
        const problem = locationProblem(next)
        if (problem) { fail(problem); return }
        const nextZone = campusLocationZone(next)
        if (nextZone) setZone(nextZone)
        lastUpdate.current = next.timestamp
        setFix(next)
        setStatus('tracking')
        if (expiry.current !== null) clearTimeout(expiry.current)
        expiry.current = setTimeout(() => fail('Location updates stopped. Request a fresh location before relying on the blue dot.'), Math.max(0, locationMaxAge - (Date.now() - next.timestamp)))
      }, (cause) => {
        fail(cause.code === 1 ? 'Location permission was denied. Allow location in your browser settings, then try again.'
          : cause.code === 3 ? 'Location timed out. Try again outdoors with location services enabled.'
            : 'Your device could not determine its location. Check location services and try again outdoors.', cause.code !== 1)
      }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 })
      if (generation.current === current) watch.current = id
      else navigator.geolocation.clearWatch(id)
    } catch (cause) {
      fail(cause instanceof Error ? `Location could not start: ${cause.message}` : 'Location could not start in this browser.')
    }
  }, [clear])

  useEffect(() => {
    const resume = () => {
      if (document.visibilityState === 'visible' && resumeOnReturn.current
        && (watch.current === null || Date.now() - lastUpdate.current > locationMaxAge)) start()
    }
    document.addEventListener('visibilitychange', resume)
    return () => document.removeEventListener('visibilitychange', resume)
  }, [start])

  useEffect(() => {
    if (!window.isSecureContext || !navigator.geolocation || !navigator.permissions) return
    let cancelled = false
    const current = generation.current
    void navigator.permissions.query({ name: 'geolocation' }).then((permission) => {
      if (cancelled || generation.current !== current) return
      if (permission.state === 'granted' && watch.current === null) start()
      if (permission.state === 'denied') {
        setError('Location permission was denied. Allow location in your browser settings, then try again.')
        setStatus('error')
      }
    }).catch((cause: unknown) => {
      if (!cancelled && generation.current === current) setError(cause instanceof Error
        ? `Automatic location could not start: ${cause.message}. Use Enable location to try manually.`
        : 'Automatic location could not start. Use Enable location to try manually.')
    })
    return () => { cancelled = true }
  }, [start])

  return { fix, status, error, zone, start, stop }
}

export type CampusLocation = ReturnType<typeof useCampusLocation>
