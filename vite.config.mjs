import { pagesAssets } from './scripts/pages-assets.mjs'
import { localPilot } from './pilot/preview.mjs'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const pilot = mode === 'pilot'
  const preview = mode === 'preview' || pilot
  const env = loadEnv(mode, process.cwd(), 'VITE_SUPABASE_')
  const url = env.VITE_SUPABASE_URL || ''
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || ''
  if (process.env.GITHUB_ACTIONS === 'true' && (preview || !url || !key)) {
    throw Error('Pages requires the configured production reader. Check both Supabase Actions secrets.')
  }
  if (!preview && (url || key)) {
    if (url.replace(/\/$/, '') !== 'https://emxueadnatxjtpnliaxb.supabase.co' ||
        !/^sb_publishable_[\w-]+$/.test(key) || key.includes('REPLACE_ME')) {
      throw Error('Set both the Supabase project URL and a public sb_publishable_ key, or omit both for a locked build.')
    }
  }
  return {
    plugins: pilot ? [localPilot()] : preview ? [] : [pagesAssets()],
    build: {copyPublicDir: preview},
    server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.pilot/**'] } },
    base: '/between-the-pages/',
    define: {
      'import.meta.env.VITE_LOCAL_PREVIEW': JSON.stringify(String(preview)),
    },
  }
})
