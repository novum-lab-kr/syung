// 내 정보 쪽 틀 스토리: 프로필 + 통계 + 약관 줄 · 로그아웃 단추 · 맨 아래 탈퇴하기 글 단추 + 탈퇴 확인. 지금 화면에 없는 상태는 만들지 않는다(통계는 받기 전엔 칸이 숨어 있다)
import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { AccountPage } from './account_page.tsx';
import { ProfileCard } from './profile_card.tsx';
import { StatsPanel } from './stats_panel.tsx';
import type { Stats } from './stats_panel.tsx';
import { DrawerStage } from './story_drawer.tsx';

const meta:Meta = { title: '컴포넌트/내 정보 · 로그인/내 정보 쪽' };
export default meta;

const STATS:Stats = {
  daysTogether: 128, tickets: 2, weeklyRides: 10, recent: { days: 30, openDays: 21, route: 14, ticket: 40 },
  daily: ['01', '02', '03', '04', '05', '06', '07'].map((date, index) => ({ day: `2026-10-${date}`, open: index, route: index % 3, ticket: 1 })),
  fare: { month: '2026-10', total: 62400, skipped: 0, reasons: {}, tickets: [{ name: '출근권', fare: 1550, rides: 20, monthly: 31000 }] },
};
const FACE = { photo: false, image: 'url("./brand/faces/builder-240.png")' };

function Page({ stats = true, confirm = false }) {
  const [confirmOpen, setConfirmOpen] = useState(confirm);
  return <DrawerStage title="내 정보" back><section class="menu-page account-page"><AccountPage profile={<ProfileCard name="슝이" provider="카카오" look={FACE} />}
    statsShown={stats} stats={stats && <StatsPanel stats={STATS} />}
    confirmOpen={confirmOpen} onDeleteAsk={() => setConfirmOpen(true)} onDeleteNo={() => setConfirmOpen(false)} onDeleteYes={() => setConfirmOpen(false)} /></section></DrawerStage>;
}
export const 기본:StoryObj = { render: () => <Page /> };
export const 받기_전:StoryObj = { name: '통계 받기 전', render: () => <Page stats={false} /> };
export const 탈퇴_확인:StoryObj = { name: '탈퇴 확인', render: () => <Page stats={false} confirm /> };

