// Keep registry paths origin-relative for validation and Node's fixture tests.
export function asset(path: string) {
  return (import.meta.env?.BASE_URL || '/') + path.replace(/^\//, '')
}
