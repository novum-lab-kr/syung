// 타고 가기 정보 화면 목록의 긴 역 · 정류장 이름 맞추기(web/lib/ride-along.mts rideNameFit — 웹 syung.css .rg-list li.stop b 와 앱 RideList 가 같은 셈)
// 2026-12-21 사용자 캡처: 이번 정류장 「서울과학기술대입구교차로」가 34px 로 오른쪽에서 잘렸다
import test from 'node:test';
import assert from 'node:assert/strict';
import { rideNameEm, rideNameFit, rideTagPx, RIDE_FOCUS_NAME_PX, RIDE_NAME_PX } from '../web/lib/ride-along.mts';

const LONG = '서울과학기술대입구교차로';
const PHONE_ROOM = 393 - 74 - 12;   // 393pt 휴대폰 · 이름 자리 74 · 오른쪽 여유 12(앱 RideList)

test('짧은 이름은 원래 크기 그대로', () => {
  assert.deepEqual(rideNameFit('하계역', PHONE_ROOM, ...RIDE_FOCUS_NAME_PX), { size: 34, text: '하계역' });
  assert.deepEqual(rideNameFit('하계역', PHONE_ROOM, ...RIDE_NAME_PX), { size: 20, text: '하계역' });
});

test('이번 정류장 긴 이름은 줄여서 다 보인다', () => {
  const fit = rideNameFit(LONG, PHONE_ROOM, ...RIDE_FOCUS_NAME_PX);
  assert.equal(fit.text, LONG);
  assert.ok(fit.size < 34 && fit.size >= 20, `size ${fit.size}`);
  assert.ok(rideNameEm(LONG) * fit.size <= PHONE_ROOM);
});

test('옆 표(「여기서 내려요」) 몫을 빼고 맞춘다', () => {
  const name = '노원역5번출구.상계주공6단지';
  const fit = rideNameFit(name, PHONE_ROOM, ...RIDE_NAME_PX, '여기서 내려요');
  assert.equal(fit.text, name);
  assert.ok(rideNameEm(name) * fit.size + rideTagPx('여기서 내려요') <= PHONE_ROOM);
  assert.equal(rideTagPx(null), 0);
});

test('가장 작은 크기로도 넘치면 「…」로 자른다', () => {
  const fit = rideNameFit(LONG, 150, ...RIDE_FOCUS_NAME_PX);
  assert.equal(fit.size, 20);
  assert.ok(fit.text.endsWith('…') && fit.text.length < LONG.length);
  assert.ok((rideNameEm(fit.text.slice(0, -1)) + 1) * fit.size <= 150);
});
