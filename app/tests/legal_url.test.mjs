// 약관 주소의 언어 — 계약 「약관 언어」(계획서 plans/feature/20261209-슝-다국어-영어-일본어-중국어.md): 앱이 약관을 열 때 ?lang=<앱 LANG>.
// 기기 언어를 홍콩 중국어(zh-HK)로 두고 실제 i18n/legal.ts · t.ts 를 읽어 번체(zh-Hant)가 붙는지 본다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'zh-HK' }];",   // 홍콩 중국어 기기
  'expo-secure-store': 'export const getItem = () => null;',   // 설정에서 고른 언어 없음(자동)
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true };
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const typed = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(typed))) return { url: typed.href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
    return nextLoad(url, context);
  },
});

const { legalUrl } = await import('../src/i18n/legal.ts');
const { SERVER_ORIGIN } = await import('../src/config.ts');

test('약관 세 곳 주소에 앱 언어(zh-HK → zh-Hant)가 ?lang 으로 붙는다', () => {
  for (const path of ['/privacy.html', '/terms.html', '/location-terms.html']) {
    assert.equal(legalUrl(path), `${SERVER_ORIGIN}${path}?lang=zh-Hant`);
  }
});
