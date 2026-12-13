/*
 * Stand-in for @hermes/plugin-sdk, so the real page mounts in a plain browser. It implements only
 * what the plugin imports, with the same contracts as the app.
 */
import { useStore } from '@nanostores/react'
import { QueryClient, useQuery } from '@tanstack/react-query'
import { atom } from 'nanostores'
import { cloneElement } from 'react'

export { atom, useQuery, useStore as useValue }

export const ROUTES_AREA = 'routes'
export const SIDEBAR_NAV_AREA = 'sidebar.nav'
export const PALETTE_AREA = 'palette'

export const queryClient = new QueryClient()

export function Codicon({ name, spinning, className = '', ...props }) {
  const spin = spinning ? 'codicon-modifier-spin' : ''
  return <i aria-hidden="true" className={`codicon codicon-${name} ${spin} ${className}`} {...props} />
}

export function Tip({ label, children }) {
  return cloneElement(children, { title: label })
}

export const host = {
  navigate: path => console.log('[host.navigate]', path),
  notify: message => console.log('[host.notify]', JSON.stringify(message))
}

/** A colour per profile name, and none for the default profile, as in the app's rail. */
export function profileColor(name) {
  if (!name || name === 'default') return null
  const hue = [...name].reduce((hash, letter) => (hash * 31 + letter.charCodeAt(0)) % 360, 7)
  return `hsl(${hue} 62% 58%)`
}
