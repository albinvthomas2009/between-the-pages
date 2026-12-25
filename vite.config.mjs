import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const preview = mode === 'preview'
  const env = loadEnv(mode, process.cwd(), 'VITE_SUPABASE_')
  const url = env.VITE_SUPABASE_URL || ''
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || ''
  if (!preview && (url || key)) {
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) ||
        !/^sb_publishable_[\w-]+$/.test(key) || key.includes('REPLACE_ME')) {
      throw Error('Set both the Supabase project URL and a public sb_publishable_ key, or omit both for a locked build.')
    }
  }
  return {
    base: '/between-the-pages/',
    define: {
      'import.meta.env.VITE_LOCAL_PREVIEW': JSON.stringify(String(preview)),
    },
  }
})
