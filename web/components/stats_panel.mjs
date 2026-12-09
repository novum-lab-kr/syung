import { locale, tr } from "../i18n/index.mjs";
import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/components/stats_panel.tsx
var FARE_REASONS = {
	route: tr("고른 경로가 없는 승차권"),
	distance: tr("공식 거리 자료가 없는 노선"),
	outside: tr("수도권 밖 구간"),
	extra: tr("추가 운임 노선(신분당선 · 의정부경전철 · 공항철도 영종 구간)"),
	bus: tr("요금 · 거리 자료가 없는 버스"),
	none: tr("전철 · 버스를 타지 않는 승차권")
};
var won = (count) => tr("{won}원", { won: count.toLocaleString(locale()) });
var StatCell = ({ value, label }) => /* @__PURE__ */ a("div", {
	class: "st-cell",
	children: [/* @__PURE__ */ a("b", { children: value }), /* @__PURE__ */ a("small", { children: label })]
});
function StatsPanel({ stats }) {
	const most = Math.max(1, ...stats.daily.map((day) => day.open + day.route + day.ticket)), fare = stats.fare, [, month] = fare.month.split("-").map(Number);
	const why = Object.entries(fare.reasons).map(([key, count]) => `${FARE_REASONS[key] || key} ${tr("{n}장", { n: count })}`).join(" · ");
	return /* @__PURE__ */ a(M, { children: [
		/* @__PURE__ */ a("div", {
			class: "st-grid",
			children: [
				/* @__PURE__ */ a(StatCell, {
					value: tr("{n}일", { n: stats.daysTogether }),
					label: tr("함께한 날")
				}),
				/* @__PURE__ */ a(StatCell, {
					value: tr("{n}장", { n: stats.tickets }),
					label: tr("승차권")
				}),
				/* @__PURE__ */ a(StatCell, {
					value: tr("{n}일", { n: stats.recent.openDays }),
					label: tr("최근 {days}일 슝 연 날", { days: stats.recent.days })
				}),
				/* @__PURE__ */ a(StatCell, {
					value: tr("{n}번", { n: stats.recent.route }),
					label: tr("최근 {days}일 길찾기", { days: stats.recent.days })
				})
			]
		}),
		/* @__PURE__ */ a("div", {
			class: "st-bars",
			role: "img",
			"aria-label": tr("최근 {days}일 날짜별 사용 횟수", { days: stats.recent.days }),
			children: stats.daily.map((day) => {
				const count = day.open + day.route + day.ticket, [, dayMonth, date] = day.day.split("-").map(Number);
				return /* @__PURE__ */ a("i", {
					style: `height:${count ? Math.max(8, Math.round(count / most * 100)) : 0}%`,
					title: tr("{month}월 {day}일 · {n}번", {
						month: dayMonth ?? "",
						day: date ?? "",
						n: count
					})
				});
			})
		}),
		/* @__PURE__ */ a("p", {
			class: "st-note",
			children: tr("한 주에 타는 횟수 {rides}번 · 승차권 본 횟수 {seen}번(최근 {days}일)", {
				rides: stats.weeklyRides,
				seen: stats.recent.ticket,
				days: stats.recent.days
			})
		}),
		stats.tickets ? /* @__PURE__ */ a("div", {
			class: "st-fare",
			children: [
				/* @__PURE__ */ a("div", {
					class: "st-fare-top",
					children: [/* @__PURE__ */ a("span", { children: tr("{month}월 예상 교통비", { month: month ?? "" }) }), /* @__PURE__ */ a("b", { children: won(fare.total) })]
				}),
				/* @__PURE__ */ a("p", {
					class: "st-note",
					children: tr("승차권대로 다 탄다고 가정한 예상이에요")
				}),
				fare.tickets.length > 0 && /* @__PURE__ */ a("ul", {
					class: "st-fare-list",
					children: fare.tickets.map((ticket) => /* @__PURE__ */ a("li", { children: [
						/* @__PURE__ */ a("span", { children: ticket.name }),
						/* @__PURE__ */ a("small", { children: `${won(ticket.fare)} × ${tr("{n}번", { n: ticket.rides })}` }),
						/* @__PURE__ */ a("b", { children: won(ticket.monthly) })
					] }))
				}),
				fare.skipped ? /* @__PURE__ */ a("p", {
					class: "st-skip",
					children: `${tr("{n}장 계산 못 함", { n: fare.skipped })}${why ? ` — ${why}` : ""}`
				}) : null,
				/* @__PURE__ */ a("p", {
					class: "st-note",
					children: tr("교통카드 어른 요금 · 고른 경로 거리 기준이에요. 갈아타는 시간 · 정기권 · 공휴일은 넣지 않았어요.")
				})
			]
		}) : null
	] });
}
export { StatCell, StatsPanel };
