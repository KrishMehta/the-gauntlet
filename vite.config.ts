import { defineConfig } from 'vite'

import {artPlugin,assembleArt} from './tools/art-pack.mjs'

export default defineConfig(({mode})=>{
 const art=mode==='website'?assembleArt():null
 return {
  publicDir:art?false:'public',
  plugins:art?[artPlugin(art)]:[],
  define:{__ART_PACKS__:JSON.stringify(art?.index??[])},
  base: mode==='website'?'/assets/fourth-wing/':'/fourth-wing/',
  build: {
    outDir: mode==='website'?'.work/release':'dist',
    target: 'es2022',
    assetsDir: 'build',
    assetsInlineLimit: 0,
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
 }
})
