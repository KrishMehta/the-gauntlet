import { defineConfig } from 'vite'

export default defineConfig(({mode})=>({
  base: mode==='website'?'/assets/fourth-wing/':'/fourth-wing/',
  build: {
    outDir: mode==='website'?'.work/release':'dist',
    target: 'es2022',
    assetsDir: 'build',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    cssCodeSplit: false,
    rolldownOptions: {output: {
      codeSplitting: {groups:[{name:'engine',test:/node_modules\/(?:three|meshoptimizer)\//}]},
      entryFileNames: 'build/[name]-[hash].'+(mode==='website'?'mjs':'js'),
      chunkFileNames: 'build/[name]-[hash].'+(mode==='website'?'mjs':'js')
    }}
  },
  server: {host:'127.0.0.1'},
}))
