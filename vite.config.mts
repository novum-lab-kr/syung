// 웹 빌드 — web/ → dist/web/(git 무시). 배포는 이 결과를 올린다(CI 가 빌드해 web-dist 브랜치에 · deploy/deploy.sh 가 꺼낸다)
//   npm run build        # 한 번
//   npm run dev          # 고칠 때마다 다시 빌드 + 로컬 서버(deploy/dev_server.py --dist)
// 원칙: 빌드 전과 같은 파일 · 같은 주소 · 같은 요청 차례(AGENTS.md "속도 기준" — 정적 import 깊이가 첫 화면 시간을 정한다)
// - 모듈 하나 = 파일 하나(preserveModules) · 이름 그대로(.mts → .mjs) — 묶지 않는다. 묶기는 따로 재고 정한다
// - HTML · CSS · 그림 · 자료 · vendor/ 는 손대지 않고 그대로 복사(index.html 의 역 데이터 · 첫 그리기 전 스크립트 · modulepreload 그대로)
// - vendor/(maplibre · three · lottie)는 묶지 않는다: maplibre 는 제 옆의 maplibre-gl-worker.mjs 를 import.meta.url 로 찾는다
// - 줄이기(minify) 안 함 — 주석만 빠진다(첫 화면 JS gzip 이 줄어든다). 줄이기는 속도를 재고 따로
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { build, defineConfig } from 'vite'
import type { Plugin } from 'vite'
import { writeShareMetaPages } from './tools/share_meta.mjs'

const root = path.join(import.meta.dirname, 'web')
const vendor = path.join(root, 'vendor')
const outDir = path.join(import.meta.dirname, 'dist', 'web')
// 빌드가 만드는 코드(그대로 복사하지 않는다)
const CODE = /\.(mjs|mts|ts|tsx)$/

// 모듈이 아닌 파일(HTML · CSS · 그림 · JSON · vendor/ 전부)을 결과 폴더의 같은 자리로 그대로 복사한다
function staticFiles(dir: string = root): string[] {
  const files: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue   // .DS_Store · 도구 상태 폴더(git 에 점 파일은 없다)
    if (/\.d\.m?ts$/.test(entry.name)) continue   // 타입만(vendor/three.module.d.ts · maplibre-gl.d.mts) — 결과에 싣지 않는다

    const from = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...staticFiles(from))
    else if (from.startsWith(vendor + path.sep) || !CODE.test(entry.name)) files.push(from)
  }
  return files
}

function copyStatic(): Plugin {
  return {
    name: 'syung-copy-static',
    apply: 'build',
    // npm run dev(빌드 감시): HTML · CSS 를 고쳐도 다시 빌드되게
    buildStart() {
      if (this.meta.watchMode) for (const file of staticFiles()) this.addWatchFile(file)
    },
    closeBundle() {
      for (const from of staticFiles()) {
        const to = path.join(outDir, path.relative(root, from))
        fs.mkdirSync(path.dirname(to), { recursive: true })
        fs.copyFileSync(from, to)
      }
      // 공유 링크 미리보기 언어판 share-<코드>.html(D8 — 보낸 사람 폰 언어 · tools/share_meta.mjs)
      writeShareMetaPages(root, outDir)
    },
  }
}

// vendor/ 를 부르는 import 는 그대로 둔다(결과에서도 같은 상대 경로 — 폴더 모양이 같다)
function isVendor(id: string, importer: string | undefined): boolean {
  const absolute = importer && id.startsWith('.') ? path.resolve(path.dirname(importer), id) : id
  return absolute.startsWith(vendor + path.sep)
}

// 결과 파일 이름: web/ 밖(node_modules/<패키지>/…)에서 온 모듈은 npm/<패키지>/… 로
// (node_modules 가 링크면 이름 앞에 실제 경로가 붙는다 — 마지막 node_modules/ 뒤만 본다)
const npmPath = (name: string) => name.replace(/^(?:.*\/)?node_modules\//, 'npm/')

// 모드 코드 다시 받기 묶음 mode_kit_again.mjs(web/modes/kit_again.mts — 왜 필요한지는 그 파일 머리): 모드 코드를 한 파일로 묶는다.
// 원본이 아니라 방금 나온 결과 파일을 묶는다 — 결과 파일은 안 쓰는 export 가 빠져 있어, 원본을 다시 묶으면 첫 화면 파일과 이름이 어긋난다.
// 첫 화면 모듈은 이미 받아 실행된 것이라 묶지 않고 원래 주소로 부른다(같은 것을 쓴다). 평소 파일 · 요청 차례는 그대로다
const KIT_AGAIN = 'mode_kit_again.mjs'
const kitEntry = path.join(root, 'modes', 'kit_again.mts')
function modeKitAgain(): Plugin {
  const files = new Map<string, string>()   // 원본 모듈 → 결과 파일 이름
  const firstScreen = new Set<string>()     // 그중 첫 화면(본체에서 정적 import 로 닿는 것)의 결과 파일 이름
  const kitFiles: Plugin = {
    name: 'syung-mode-kit-files',
    enforce: 'pre',
    resolveId(id, importer, options) {
      if (!importer) return null
      const target = path.resolve(path.dirname(importer), id)
      const file = importer === kitEntry ? files.get(target) : path.relative(outDir, target).replaceAll(path.sep, '/')
      if (!file) throw new Error(`${KIT_AGAIN}: ${id} 의 결과 파일이 없다`)
      // 모드 코드가 나중에 부르는 것(문화유산 구역 · 3D 석탑)은 지금처럼 필요할 때 원래 주소로 받는다.
      // 문화유산 그리기(city/monuments)만 같이 묶는다 — 모드 코드(city/zoom_gate)를 정적으로 부른다
      const later = options.kind === 'dynamic-import' && file !== 'city/monuments.mjs'
      return later || firstScreen.has(file) ? { id: `./${file}`, external: true } : path.join(outDir, file)
    },
    // 묶은 파일은 자리가 달라진다: 제 옆 파일(도시 건물 Worker)을 찾는 주소는 원래 파일 자리로 셈한다
    transform(code, id) {
      if (!id.startsWith(outDir + path.sep) || !code.includes('import.meta.url')) return null
      return { code: code.replaceAll('import.meta.url', `kitFileUrl(${JSON.stringify(path.relative(outDir, id).replaceAll(path.sep, '/'))})`), map: null }
    },
  }
  return {
    name: 'syung-mode-kit-again',
    apply: 'build',
    buildStart() { this.addWatchFile(kitEntry) },
    generateBundle(_options, bundle) {
      files.clear()
      firstScreen.clear()
      for (const chunk of Object.values(bundle)) if (chunk.type === 'chunk' && chunk.facadeModuleId) files.set(chunk.facadeModuleId, chunk.fileName)
      const queue = ['maplibre_runtime.mjs']
      for (let file = queue.pop(); file; file = queue.pop()) {
        const chunk = bundle[file]
        if (chunk?.type !== 'chunk' || firstScreen.has(file)) continue
        firstScreen.add(file)
        queue.push(...chunk.imports)
      }
    },
    async closeBundle() {
      if (!firstScreen.size) return   // 앞 단계가 실패한 빌드
      const built = await build({
        configFile: false, root, base: './', publicDir: false, logLevel: 'warn',
        plugins: [kitFiles],
        build: {
          outDir, emptyOutDir: false, target: 'es2022', minify: false, reportCompressedSize: false,
          lib: { entry: kitEntry, formats: ['es'] },   // 결과 파일에는 Vite 의 미리 받기 도우미가 이미 붙어 있다 — lib 은 또 붙이지 않는다
          rollupOptions: {
            treeshake: false,
            output: { format: 'es', codeSplitting: false, entryFileNames: KIT_AGAIN, intro: 'const kitFileUrl = file => new URL(file, import.meta.url).href;' },
          },
        },
      })
      // 첫 화면 밖 파일을 정적으로 부르면 그 파일의 실패가 또 기억된다 — 한 파일로 다시 받는 뜻이 없어지니 빌드를 멈춘다
      for (const result of [built].flat()) for (const chunk of 'output' in result ? result.output : []) {
        const outside = chunk.type === 'chunk' ? chunk.imports.filter(name => !firstScreen.has(name.replace(/^\.\//, ''))) : []
        if (outside.length) throw new Error(`${KIT_AGAIN}: 첫 화면에 없는 파일을 정적으로 부른다 — ${outside.join(' · ')}`)
      }
    },
  }
}

// 웹 판: 버그 신고에 같이 보내는 값(web/user/bug_report.mts) — 빌드한 소스 커밋 앞 12자. git 밖에서 빌드하면 빈칸(신고에서 빠진다)
function webVersion(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: import.meta.dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

export default defineConfig({
  root,
  base: './',
  publicDir: false,
  define: { __SYUNG_WEB_VERSION__: JSON.stringify(webVersion()) },
  plugins: [copyStatic(), modeKitAgain()],
  // 화면 조각(.tsx — Preact): JSX 는 preact/jsx-runtime 으로(tsconfig 의 jsxImportSource 와 같다)
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  // city/worker.mts(도시 건물 Worker) — new Worker(new URL(…), { type: 'module' }) 그대로 모듈 Worker
  worker: { format: 'es' },
  build: {
    outDir,
    emptyOutDir: true,
    target: 'es2022',
    minify: false,
    // index.html 은 빌드하지 않으므로 Vite 가 미리 싣기 링크를 넣을 곳도 없다 — 동적 import 에도 붙이지 않는다
    modulePreload: false,
    // 본체의 MODE_KIT_DEPS 미리 받기 import(`./${n}.mjs`) 를 그대로 둔다(바꾸면 빈 목록이 되어 미리 받기가 사라진다)
    dynamicImportVarsOptions: { exclude: [/maplibre_runtime\.m[jt]s$/] },
    reportCompressedSize: false,
    rollupOptions: {
      // 페이지가 직접 부르는 모듈: index.html 의 <script type="module" src="./maplibre_runtime.mjs">(원본 maplibre_runtime.mts — 빌드가 .mjs 로 낸다)
      // 관리 화면은 novum-web 레포(syung-admin-src/)로 옮겨 가 syung.novum-lab.com/admin 에서 따로 빌드 · 배포한다(2026-10-30)
      // 위치 공유 받는 화면(share.html 의 <script type="module" src="/share_page.mjs">)은 지도 앱과 따로 — 받는 화면 모듈만 부른다(2026-12-08)
      input: { maplibre_runtime: path.join(root, 'maplibre_runtime.mts'), share_page: path.join(root, 'share_page.mts') },
      preserveEntrySignatures: 'strict',
      treeshake: false,
      external: isVendor,
      output: {
        format: 'es',
        preserveModules: true,
        preserveModulesRoot: root,
        // npm 패키지(preact)는 node_modules/… 대신 npm/… 로 낸다 — 결과(운영 주소)에 node_modules 폴더가 생기지 않게(.gitignore · 검색 도구가 빼고 보는 이름이라 헷갈린다)
        entryFileNames: chunk => `${npmPath(chunk.name)}.mjs`,
        chunkFileNames: chunk => `${npmPath(chunk.name)}.mjs`,
      },
    },
  },
})
