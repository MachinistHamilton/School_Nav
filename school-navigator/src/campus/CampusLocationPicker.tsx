import { useEffect, useId, useRef, useState } from 'react'
import { searchCampusLocations, type CampusLocationChoice } from './campusLocations'
import { searchCampus } from './barrieCampus'

interface Props {
  label: 'From' | 'To'
  value: CampusLocationChoice | null
  onSelect: (location: CampusLocationChoice) => void
  onClear: () => void
  onOpen: () => void
}

export default function CampusLocationPicker({ label, value, onSelect, onClear, onOpen }: Props) {
  const id = useId()
  const container = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(-1)
  const matches = searchCampusLocations(query).filter((item) => label === 'From' || !item.startId)
  const visible = query.trim() ? matches.slice(0, 40) : matches
  const suggestion = matches.length ? null : searchCampus(query).suggestion
  function close() { setOpen(false); setEditing(false); setActive(-1) }
  function select(location: CampusLocationChoice) {
    onSelect(location); close()
    if (window.matchMedia('(pointer: coarse)').matches) input.current?.blur()
  }
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !container.current?.contains(event.target)) close() }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  useEffect(() => {
    if (active >= 0) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, id])
  return <div className="campus-location-picker" ref={container} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) close()
  }}>
    <label htmlFor={id}>{label}</label>
    <input id={id} ref={input} role="combobox" aria-label={label === 'From' ? 'Current location' : 'Destination'}
      aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-options`}
      aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
      autoComplete="off" placeholder={label === 'From' ? 'Where are you starting?' : 'Where to? Room, building or service'}
      value={editing ? query : value?.label ?? ''} onFocus={() => {
        setEditing(true); setQuery(''); setOpen(true); setActive(-1); onOpen()
      }} onClick={() => {
        if (!editing) { setEditing(true); setQuery(''); setOpen(true); setActive(-1); onOpen() }
      }} onChange={(event) => {
        setEditing(true); setQuery(event.target.value); setActive(-1); setOpen(true)
        if (value) onClear()
      }} onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); close() }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          if (!open) { setOpen(true); setEditing(true); setQuery(''); setActive(0); return }
          if (!visible.length) { setActive(-1); return }
          setActive((current) => event.key === 'ArrowDown' ? Math.min(current + 1, visible.length - 1) : Math.max(current - 1, 0))
        }
        if (event.key === 'Enter' && open) {
          event.preventDefault()
          const choice = visible[active] ?? (matches.length === 1 ? matches[0] : undefined)
          if (choice) select(choice)
        }
      }} />
    {value && !editing ? <button type="button" className="location-picker-action" aria-label={`Clear ${label}`}
      onClick={() => { onClear(); input.current?.focus() }}>x</button>
      : <button type="button" className="location-picker-action" aria-label={`Choose ${label}`} onMouseDown={(event) => event.preventDefault()}
        onClick={() => { if (open) close(); else { input.current?.focus(); setEditing(true); setQuery(''); setOpen(true); onOpen() } }}><span className="picker-chevron" aria-hidden="true" /></button>}
    {open && <div className="campus-location-options">
      <div id={`${id}-options`} role="listbox" aria-label={`${label} locations`}>
      {visible.map((location, index) => <button key={location.id} id={`${id}-${index}`} type="button" role="option"
        aria-selected={index === active} tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onClick={() => select(location)}>
        <strong>{location.label}</strong><small>{location.detail}</small>
      </button>)}
      {!visible.length && <p role="status">No matching location. Try a room number, parking lot or service name.</p>}
      {matches.length > visible.length && <p>Keep typing to narrow {matches.length} locations.</p>}
      </div>
      {suggestion && <button type="button" className="location-suggestion" onMouseDown={(event) => event.preventDefault()} onClick={() => {
        input.current?.focus(); setQuery(suggestion); setEditing(true); setActive(-1)
      }}>Did you mean {suggestion}?</button>}
    </div>}
  </div>
}
