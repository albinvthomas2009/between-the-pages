export const routes = {
  Home: '#/home',
  Library: '#/library',
  'Reading Room': '#/reading-room',
  'Our Shelf': '#/our-shelf',
  Settings: '#/settings',
} as const

export function pageFor(hash: string): keyof typeof routes {
  return (Object.keys(routes) as (keyof typeof routes)[])
    .find((page) => routes[page] === hash) ?? 'Home'
}
