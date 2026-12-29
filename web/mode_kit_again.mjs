const kitFileUrl = (file) => new URL(file, import.meta.url).href;
import { sunPosition } from "./lib/sun.mjs";
import { SEOUL_CITY_STYLE } from "./modes/basic/city.mjs";
import { GATE_BASE_D, GATE_DECK_Z, GATE_YARDS, MONUMENTS, bcRing, beRing, cdgRing, cggRing, dsgRing, ghgRing, hgRing, hhmRing, jgRing, jmRing, jmjRing, mdRing, monumentsInView, palaceRing, s2Ring, sdRing, sjRing, tombRings, wgRing, withMonumentHides } from "./city/monuments_data.mjs";
import { passagePoints } from "./map/real_roads.mjs";
import { PUBLIC_KIND, PUBLIC_MARK_PX, SCHOOL_TRACKING, nbhdUse, publicKind, publicSignName, schoolSignName, useGroup, villaName } from "./map/building_use.mjs";
import { PAPER_GLSL, wirePaper } from "./lib/paper_grain.mjs";
import { cityFarFade, cityFarLimit, cityGrow, cityMinZoom, smoothstep } from "./city/zoom_gate.mjs";
import { buildingBaseM, buildingHeightM, isLargeUnknownHeight, squeezeHeight } from "./map/building_props.mjs";
import { PEN_LINES_GLSL } from "./lib/pen_lines.mjs";
import { __vitePreload } from "./_virtual/_vite/preload-helper.mjs";
import { compileProgram } from "./city/traffic.mjs";
import { lookEdges, shaderLook, styledShaders } from "./lib/shader_look.mjs";
import { MERC_ORIGIN, MU, toM } from "./city/life.mjs";
import { BULB_FS, BULB_PAL, BULB_TWINKLE, NEON, ORIGIN, RIBBON, RIBBON_FS, bulbSize, compile, hexRGB, lightsOff, lightsOn } from "./modes/coaster/night.mjs";
import { PARK_DEFAULTS } from "./modes/basic/park.mjs";
import { ridePalette } from "./modes/coaster/metrics.mjs";
import { UNIT_SHAPES } from "./modes/starcraft/unit_shapes.mjs";
import { shapeTriangles } from "./modes/starcraft/units.mjs";
import { lang } from "./i18n/index.mjs";
import { createTileReader, createTileStamp, joinStamps } from "./map/tile_stamp.mjs";
import { pickTag, splitPicked } from "./map/shops.mjs";
import { placeLookFor } from "./lib/station_signs.mjs";
// \0rolldown/runtime.js
var __defProp = Object.defineProperty;
var __esmMin = (fn, res, err) => () => {
	if (err) throw err[0];
	try {
		return fn && (res = fn(fn = 0)), res;
	} catch (e) {
		throw err = [e], e;
	}
};
var __exportAll = (all, no_symbols) => {
	let target = {};
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!no_symbols) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return target;
};
// dist/web/city/parts.mjs
var parts = /* @__PURE__ */ new Map();
function registerCityPart(key, impl) {
	if (parts.has(key) && parts.get(key).impl !== impl) throw new Error(`도시 부품 ${key}: 이미 다른 것이 등록됨`);
	if (!parts.has(key)) parts.set(key, {
		impl,
		part: Object.freeze({ ...impl })
	});
}
function cityPart(key) {
	const p = parts.get(key);
	if (!p) throw new Error(`도시 부품 ${key} 없음 — 그 콘텐츠 모듈을 먼저 불러야 한다`);
	return p.part;
}
// dist/web/city/village_skin.mjs
var VILLAGE_ROOF = {
	maxM: 9,
	ratio: .36
};
var villageRise = (heightM) => Math.min(VILLAGE_ROOF.maxM, heightM * VILLAGE_ROOF.ratio);
var VILLAGE_EAVE_M = 1.5;
var VILLAGE_TOP = {
	wood: 0,
	band: 1,
	flagRed: 2,
	flagBlue: 3,
	stone: 4
};
var num$2 = (value) => value.toFixed(4);
var linear = (hex) => `vec3(${[
	1,
	3,
	5
].map((at) => num$2((parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2)).join(",")})`;
var VILLAGE_GLSL = `
float villageRise(float H){return min(${num$2(VILLAGE_ROOF.maxM)},H*${num$2(VILLAGE_ROOF.ratio)});}
bool vIn(float x,float a,float b){return x>=a&&x<b;}
// 간판 그림(글자 없이 · q 는 -1~1): 하트 · 물약 · 동전 · 별 모양 십자. 5×5 칸 그림은 도트 하나보다 조금 큰 칸이라 뭉개졌다 → 도트 예닐곱 칸을 채우는 큰 도형 하나로
bool vShape(int i,vec2 q){
  if(i==0){vec2 p=vec2(abs(q.x),q.y);return length(p-vec2(0.45,0.35))<0.52||(p.y<0.35&&p.x<0.95+(p.y-0.2)*0.85);}
  if(i==1)return length(q-vec2(0.0,-0.3))<0.7||(abs(q.x)<0.26&&vIn(q.y,0.0,1.0));
  if(i==2)return length(q)<0.95&&!(abs(q.x)<0.2&&abs(q.y)<0.45);
  return (abs(q.x)<0.36||abs(q.y)<0.36)&&max(abs(q.x),abs(q.y))<0.95;
}
vec3 vCloth(float h){return h<0.34?${linear("#E43B44")}:h<0.67?${linear("#0099DB")}:${linear("#F77622")};}
vec3 vAwning(float h){return h<0.34?${linear("#F6757A")}:h<0.67?${linear("#FEAE34")}:${linear("#F77622")};}   // 차양은 벽과 밝기가 가까운 색만 — 얇은 띠라 어두우면 통째로 먹선이 된다
// 벽: 큰 창(위층은 14 m 에 한 줄 · 16 m 에 한 칸), 1층 문 · 가게 창 · 차양, 글자 없는 그림 간판.
// 먹선(pixel_palette)은 이웃보다 많이 어두운 칸에만 생긴다 — 위층 창은 짙은 테를 도트 한 칸 넘게 둘러 네 변이 고르게, 1층 창 · 차양은 밝은 색이라 먹선 없이
vec3 villageWall(vec3 wall,float u,float z,float H,float len,bool whole,bool blank,float seed,float face,bool night,vec3 light){
  const vec3 WOOD=${linear("#733E39")},CREAM=${linear("#EAD4AA")},GLASS=${linear("#0099DB")},PANE=${linear("#2CE8F5")},FRAME=${linear("#262B44")},LEAF=${linear("#3E8948")},LAMP=${linear("#FEAE34")};
  float du=fwidth(u),dz=fwidth(z),eave=H-villageRise(H);bool tall=eave>15.0;float G=tall?min(10.0,eave*0.5):eave;
  vec3 c=wall;bool glow=false;
  if(!blank&&len>3.5){
    float bay=tall?16.0:9.0,cells=max(1.0,floor(len/bay+0.5)),bw=whole?len/cells:bay,cell=floor(u/bw),x=u-(cell+0.5)*bw,ax=abs(x);
    float doorAt=whole?floor(hash(vec3(seed,face,3.0))*cells):cell-mod(cell,3.0);bool door=cell==doorAt;
    if(z<G){
      if(!tall){   // 낮은 집: 문 하나와 밝은 창 — 벽이 도트 서너 칸이라 먹선이 안 생기는 밝은 하늘색으로
        float low=eave*0.3,top=min(eave*0.8,low+5.0);
        if(door&&cells<1.5?vIn(x,-bw*0.3,-bw*0.3+2.6):door&&ax<1.5){if(z<min(eave-0.8,5.0))c=WOOD;}
        else if((cells<1.5?vIn(x,bw*0.05,bw*0.05+3.2):ax<1.8)&&vIn(z,low,top)){c=night?LAMP:PANE;glow=night;}
      }else{
        float sill=G*0.62,w=door?1.9:min(5.0,bw*0.34);
        if(ax<w&&vIn(z,door?0.0:1.4,sill)){c=door?WOOD:night?LAMP:PANE;glow=night&&!door;}
        if(ax<min(6.2,bw*0.42)&&vIn(z,sill,G*0.94))c=vAwning(hash(vec3(seed,face,5.0)));   // 차양
      }
    }else{
      float rows=max(1.0,floor((eave-G)/14.0+0.5)),rh=(eave-G)/rows,row=floor((z-G)/rh),y=z-G-(row+0.5)*rh;
      if(door&&row<0.5&&rh>10.0&&bw>13.0){   // 그림 간판
        vec2 half_=vec2(6.6,min(6.0,rh*0.46)),edge=half_-max(vec2(1.3),vec2(du,dz)*1.1);
        if(ax<half_.x&&abs(y)<half_.y)c=WOOD;
        if(ax<edge.x&&abs(y)<edge.y)c=vShape(int(hash(vec3(seed,face,9.0))*4.0),vec2(x,y)/(edge.y*0.92))?vCloth(hash(vec3(seed,face,13.0))):CREAM;
      }else{
        vec2 half_=vec2(min(4.4,bw*0.32),min(4.4,rh*0.38)),edge=half_-min(max(vec2(1.2),vec2(du,dz)*1.05),half_*0.45);
        if(ax<half_.x&&abs(y)<half_.y){
          c=FRAME;
          if(ax<edge.x&&abs(y)<edge.y){
            bool lit=night&&hash(vec3(cell,row,seed+face))<0.62;
            c=lit?LAMP:night?GLASS*0.25:GLASS;glow=lit;if(!night&&x-y<-edge.x*0.5)c=PANE;   // 안쪽 한 귀퉁이만 반짝임
          }
        }
        if(rh>11.0&&hash(vec3(cell,seed,face))<0.4&&ax<half_.x+0.8&&vIn(y,-half_.y-2.0,-half_.y))c=LEAF;   // 창가 화분
      }
    }
  }
  if(tall&&vIn(z,eave-min(2.4,eave*0.08),eave))c*=0.6;   // 처마 그늘
  return glow?c*1.1:c*light;
}
// 지붕: 엇갈린 기와 줄, 처마 끝 짙은 테, 밝은 용마루. 위를 보는 면은 옥상 마당
vec3 villageRoof(vec3 tile,vec3 n,float u,float z,float H,float foot,vec2 wm,float seed,vec3 light){   // foot: 처마 끝 높이(m)
  if(n.z>0.97){vec2 q=floor(wm/3.4);float h=hash(vec3(q,seed));return (mod(q.x+q.y,2.0)<0.5?tile*0.62:tile*0.72)*(h>0.93?0.75:1.0)*light;}
  float rise=villageRise(H),down=(H-z)/max(sqrt(1.0-n.z*n.z),0.25),P=5.0,far=1.0-smoothstep(0.35,0.7,max(fwidth(u),fwidth(down))/P);
  float row=floor(down/P),x=u/P+0.5*mod(row,2.0),fy=fract(down/P),fx=fract(x),h=hash(vec3(floor(x),row,seed));
  vec3 c=tile*(h>0.82?1.35:h<0.16?0.78:1.0);
  if(fy>0.62||(fx<0.3&&fy>0.25))c=tile*0.45;   // 기와 끝 그늘 — 둥근 비늘처럼 보인다
  c=mix(tile*0.8,c,far);
  if(H-z<min(1.3,rise*0.25))c=tile*1.7;   // 용마루
  if(z<foot+1.1)c=tile*0.22;             // 처마 끝
  return c*light;
}
vec3 villageTop(int slot,vec3 light){return (slot==1?${linear("#3E2731")}:slot==2?${linear("#FF0044")}:slot==3?${linear("#0099DB")}:slot==4?${linear("#C0CBDC")}:${linear("#B86F50")})*light;}
`;
var villageShader = (source) => source.replace("\n", "\n#define VILLAGE 1\n");
// dist/web/city/landmarks_data.mjs
var LANDMARKS = [{
	id: "lotte",
	name: "롯데월드타워",
	lngLat: [127.102655, 37.51254],
	hide: {
		radiusM: 48,
		minH: 140
	},
	seamDeg: 158,
	profile: [
		[
			0,
			45,
			.89
		],
		[
			147,
			43,
			.9
		],
		[
			183,
			41,
			.92
		],
		[
			290,
			32,
			.97
		],
		[
			392,
			22,
			1
		],
		[
			440,
			18.5,
			1
		],
		[
			500,
			15,
			1
		],
		[
			555,
			13,
			1
		]
	],
	roundness: 1.3,
	seam: {
		widthM: 2.6,
		depthM: 1.3
	},
	crown: {
		splitM: 465,
		gapTopM: 12,
		latticeFromM: 450
	},
	height: 555
}];
var STUPAS = [{
	id: "namsan-stupa",
	kind: "seokga",
	lngLat: [126.988216, 37.551259],
	height: 240,
	widthMul: .65,
	looks: ["wood-tower"],
	yawDeg: 0
}];
var mercX$3 = (lng) => (lng + 180) / 360;
var mercY$3 = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2;
var landmarkMerc = (L) => [mercX$3(L.lngLat[0]), mercY$3(L.lngLat[1])];
// dist/web/city/geom.mjs
function signedArea2(r) {
	let a = 0;
	for (let i = 0, n = r.length; i < n; i += 2) {
		const j = (i + 2) % n;
		a += r[i] * r[j + 1] - r[j] * r[i + 1];
	}
	return a;
}
var area = (r) => Math.abs(signedArea2(r)) / 2;
function bbox(r) {
	let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
	for (let i = 0; i < r.length; i += 2) {
		const x = r[i], y = r[i + 1];
		if (x < x0) x0 = x;
		if (x > x1) x1 = x;
		if (y < y0) y0 = y;
		if (y > y1) y1 = y;
	}
	return [
		x0,
		y0,
		x1,
		y1
	];
}
function perimeter(r) {
	let p = 0;
	for (let i = 0, n = r.length; i < n; i += 2) {
		const j = (i + 2) % n;
		p += Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
	}
	return p;
}
function centroid(r) {
	let a = 0, cx = 0, cy = 0;
	for (let i = 0, n = r.length; i < n; i += 2) {
		const j = (i + 2) % n, c = r[i] * r[j + 1] - r[j] * r[i + 1];
		a += c;
		cx += (r[i] + r[j]) * c;
		cy += (r[i + 1] + r[j + 1]) * c;
	}
	if (Math.abs(a) < 1e-12) {
		let x = 0, y = 0;
		for (let i = 0; i < r.length; i += 2) {
			x += r[i];
			y += r[i + 1];
		}
		return [x / (r.length / 2), y / (r.length / 2)];
	}
	return [cx / (3 * a), cy / (3 * a)];
}
function pointInRing$1(x, y, r) {
	let inside = false;
	for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) {
		const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
		if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}
var pointInPolygon = (x, y, outer, holes) => pointInRing$1(x, y, outer) && !(holes && holes.some((h) => pointInRing$1(x, y, h)));
function edgeDistance(x, y, rings) {
	let best = Infinity;
	for (const r of rings) for (let i = 0, n = r.length; i < n; i += 2) {
		const j = (i + 2) % n, ax = r[i], ay = r[i + 1], bx = r[j] - ax, by = r[j + 1] - ay, l2 = bx * bx + by * by;
		let t = l2 ? ((x - ax) * bx + (y - ay) * by) / l2 : 0;
		t = t < 0 ? 0 : t > 1 ? 1 : t;
		const dx = x - ax - bx * t, dy = y - ay - by * t, d = dx * dx + dy * dy;
		if (d < best) best = d;
	}
	return Math.sqrt(best);
}
function interiorPoint(outer, holes) {
	const [cx, cy] = centroid(outer);
	if (pointInPolygon(cx, cy, outer, holes)) return [cx, cy];
	const xs = [];
	for (const r of [outer, ...holes || []]) for (let i = 0, n = r.length; i < n; i += 2) {
		const j = (i + 2) % n, y0 = r[i + 1], y1 = r[j + 1];
		if (y0 > cy !== y1 > cy) xs.push(r[i] + (r[j] - r[i]) * (cy - y0) / (y1 - y0));
	}
	xs.sort((a, b) => a - b);
	let best = null, bw = -1;
	for (let i = 0; i + 1 < xs.length; i += 2) {
		const w = xs[i + 1] - xs[i];
		if (w > bw) {
			bw = w;
			best = (xs[i] + xs[i + 1]) / 2;
		}
	}
	return best == null ? [cx, cy] : [best, cy];
}
function simplifyRing(r, eps = 1e-9) {
	let pts = [];
	for (let i = 0; i < r.length; i += 2) {
		const x = r[i], y = r[i + 1], n = pts.length;
		if (n && Math.abs(pts[n - 2] - x) < eps && Math.abs(pts[n - 1] - y) < eps) continue;
		pts.push(x, y);
	}
	while (pts.length >= 4 && Math.abs(pts[0] - pts[pts.length - 2]) < eps && Math.abs(pts[1] - pts[pts.length - 1]) < eps) pts.length -= 2;
	for (let pass = 0, changed = true; changed && pass < 8 && pts.length >= 8; pass++) {
		changed = false;
		const out = [], n = pts.length / 2;
		for (let i = 0; i < n; i++) {
			const px = pts[(i + n - 1) % n * 2], py = pts[(i + n - 1) % n * 2 + 1], x = pts[i * 2], y = pts[i * 2 + 1], nx = pts[(i + 1) % n * 2], ny = pts[(i + 1) % n * 2 + 1];
			const cross = (x - px) * (ny - y) - (y - py) * (nx - x);
			if (Math.abs(cross) <= eps * (Math.hypot(x - px, y - py) + Math.hypot(nx - x, ny - y)) && out.length / 2 + (n - i - 1) >= 3) {
				changed = true;
				continue;
			}
			out.push(x, y);
		}
		pts = out;
	}
	return pts;
}
function classifyRings(rings) {
	const polys = [];
	let cur = null;
	for (let i = 0; i < rings.length; i++) {
		const r = rings[i];
		if (r.length < 6) continue;
		const a = signedArea2(r);
		if (a === 0) continue;
		if (a > 0) {
			cur = {
				outer: r,
				holes: [],
				area2: a,
				idx: i
			};
			polys.push(cur);
		} else if (cur) cur.holes.push(r);
	}
	return polys;
}
function clipRing(r, x0, y0, x1, y1) {
	let pts = r;
	for (let side = 0; side < 4 && pts.length; side++) {
		const out = [], n = pts.length;
		const inside = (x, y) => side === 0 ? x >= x0 : side === 1 ? x <= x1 : side === 2 ? y >= y0 : y <= y1;
		for (let i = 0; i < n; i += 2) {
			const j = (i + 2) % n, ax = pts[i], ay = pts[i + 1], bx = pts[j], by = pts[j + 1], ia = inside(ax, ay), ib = inside(bx, by);
			if (ia !== ib) {
				let t, px, py;
				if (side < 2) {
					const cx = side === 0 ? x0 : x1;
					t = (cx - ax) / (bx - ax);
					px = cx;
					py = ay + (by - ay) * t;
				} else {
					const cy = side === 2 ? y0 : y1;
					t = (cy - ay) / (by - ay);
					py = cy;
					px = ax + (bx - ax) * t;
				}
				out.push(px, py);
			}
			if (ib) out.push(bx, by);
		}
		pts = out;
	}
	return pts.length >= 6 ? simplifyRing(pts) : [];
}
var ringInBox = (r, x0, y0, x1, y1) => {
	for (let i = 0; i < r.length; i += 2) if (r[i] < x0 || r[i] > x1 || r[i + 1] < y0 || r[i + 1] > y1) return false;
	return true;
};
function insetRing(r, d, dir = 1) {
	const n = r.length / 2, out = new Array(r.length);
	const a2 = signedArea2(r), s = (a2 > 0 ? 1 : -1) * dir;
	for (let i = 0; i < n; i++) {
		const p = (i + n - 1) % n, q = (i + 1) % n;
		const x = r[i * 2], y = r[i * 2 + 1];
		let e0x = x - r[p * 2], e0y = y - r[p * 2 + 1], e1x = r[q * 2] - x, e1y = r[q * 2 + 1] - y;
		const l0 = Math.hypot(e0x, e0y) || 1, l1 = Math.hypot(e1x, e1y) || 1;
		e0x /= l0;
		e0y /= l0;
		e1x /= l1;
		e1y /= l1;
		const n0x = -e0y * s, n0y = e0x * s, n1x = -e1y * s, n1y = e1x * s;
		let mx = n0x + n1x, my = n0y + n1y;
		const ml = Math.hypot(mx, my);
		if (ml < 1e-9) {
			mx = n0x;
			my = n0y;
		} else {
			mx /= ml;
			my /= ml;
		}
		const k = d / Math.max(.25, mx * n0x + my * n0y);
		out[i * 2] = x + mx * k;
		out[i * 2 + 1] = y + my * k;
	}
	const b2 = signedArea2(out);
	if (b2 === 0 || b2 > 0 !== a2 > 0) return null;
	for (let i = 0; i < n; i++) {
		const q = (i + 1) % n, ox = r[q * 2] - r[i * 2], oy = r[q * 2 + 1] - r[i * 2 + 1], nx = out[q * 2] - out[i * 2], ny = out[q * 2 + 1] - out[i * 2 + 1];
		if (ox * nx + oy * ny <= 0) return null;
	}
	const expect = Math.abs(a2) / 2 - perimeter(r) * d;
	if (expect <= 0 || Math.abs(b2) / 2 < expect * .5) return null;
	return out;
}
function orientedBox(r) {
	const n = r.length / 2;
	let best = null;
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n, dx = r[j * 2] - r[i * 2], dy = r[j * 2 + 1] - r[i * 2 + 1], l = Math.hypot(dx, dy);
		if (l < 1e-9) continue;
		const ux = dx / l, uy = dy / l;
		let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
		for (let k = 0; k < n; k++) {
			const x = r[k * 2], y = r[k * 2 + 1], u = x * ux + y * uy, v = -x * uy + y * ux;
			if (u < u0) u0 = u;
			if (u > u1) u1 = u;
			if (v < v0) v0 = v;
			if (v > v1) v1 = v;
		}
		const a = (u1 - u0) * (v1 - v0);
		if (!best || a < best.a) best = {
			a,
			ux,
			uy,
			u0,
			u1,
			v0,
			v1
		};
	}
	if (!best) return null;
	let { ux, uy, u0, u1, v0, v1 } = best, hw = (u1 - u0) / 2, hh = (v1 - v0) / 2;
	const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, cx = cu * ux - cv * uy, cy = cu * uy + cv * ux;
	if (hh > hw) {
		[hw, hh] = [hh, hw];
		[ux, uy] = [-uy, ux];
	}
	return {
		cx,
		cy,
		hw,
		hh,
		ux,
		uy,
		ang: Math.atan2(uy, ux),
		area: best.a
	};
}
function deepestPoint(outer, holes, cells = 12) {
	const [x0, y0, x1, y1] = bbox(outer), rings = [outer, ...holes || []];
	let bx = NaN, by = NaN, bd = -1;
	const probe = (x, y) => {
		if (!pointInPolygon(x, y, outer, holes)) return;
		const d = edgeDistance(x, y, rings);
		if (d > bd) {
			bd = d;
			bx = x;
			by = y;
		}
	};
	const sx = (x1 - x0) / cells, sy = (y1 - y0) / cells;
	for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) probe(x0 + (i + .5) * sx, y0 + (j + .5) * sy);
	if (bd < 0) {
		const p = interiorPoint(outer, holes);
		return {
			x: p[0],
			y: p[1],
			d: edgeDistance(p[0], p[1], rings)
		};
	}
	for (let step = Math.max(sx, sy) / 2, it = 0; it < 3; it++, step /= 2) {
		const cx = bx, cy = by;
		for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (i || j) probe(cx + i * step, cy + j * step);
	}
	return {
		x: bx,
		y: by,
		d: bd
	};
}
function Node(i, x, y) {
	this.i = i;
	this.x = x;
	this.y = y;
	this.prev = null;
	this.next = null;
	this.steiner = false;
}
function insertNode(i, x, y, last) {
	const p = new Node(i, x, y);
	if (!last) {
		p.prev = p;
		p.next = p;
	} else {
		p.next = last.next;
		p.prev = last;
		last.next.prev = p;
		last.next = p;
	}
	return p;
}
function removeNode(p) {
	p.next.prev = p.prev;
	p.prev.next = p.next;
}
var eq = (a, b) => a.x === b.x && a.y === b.y;
var tarea = (p, q, r) => (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
function linkedList(data, start, end, clockwise) {
	let last = null, sum = 0;
	for (let i = start, j = end - 2; i < end; j = i, i += 2) sum += (data[j] - data[i]) * (data[i + 1] + data[j + 1]);
	let i;
	if (clockwise === sum > 0) for (i = start; i < end; i += 2) last = insertNode(i / 2, data[i], data[i + 1], last);
	else for (i = end - 2; i >= start; i -= 2) last = insertNode(i / 2, data[i], data[i + 1], last);
	if (last && eq(last, last.next)) {
		removeNode(last);
		last = last.next;
	}
	return last;
}
function filterPoints(start, end) {
	if (!start) return start;
	if (!end) end = start;
	let p = start, again;
	do {
		again = false;
		if (!p.steiner && (eq(p, p.next) || tarea(p.prev, p, p.next) === 0)) {
			removeNode(p);
			p = end = p.prev;
			if (p === p.next) break;
			again = true;
		} else p = p.next;
	} while (again || p !== end);
	return end;
}
function pointInTriangle(ax, ay, bx, by, cx, cy, px, py) {
	return (cx - px) * (ay - py) >= (ax - px) * (cy - py) && (ax - px) * (by - py) >= (bx - px) * (ay - py) && (bx - px) * (cy - py) >= (cx - px) * (by - py);
}
function isEar(ear) {
	const a = ear.prev, b = ear, c = ear.next;
	if (tarea(a, b, c) >= 0) return false;
	const x0 = Math.min(a.x, b.x, c.x), y0 = Math.min(a.y, b.y, c.y), x1 = Math.max(a.x, b.x, c.x), y1 = Math.max(a.y, b.y, c.y);
	let p = c.next;
	while (p !== a) {
		if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && pointInTriangle(a.x, a.y, b.x, b.y, c.x, c.y, p.x, p.y) && tarea(p.prev, p, p.next) >= 0) return false;
		p = p.next;
	}
	return true;
}
function intersects(p1, q1, p2, q2) {
	const sign = (v) => v > 0 ? 1 : v < 0 ? -1 : 0;
	const o1 = sign(tarea(p1, q1, p2)), o2 = sign(tarea(p1, q1, q2)), o3 = sign(tarea(p2, q2, p1)), o4 = sign(tarea(p2, q2, q1));
	if (o1 !== o2 && o3 !== o4) return true;
	const onSeg = (p, q, r) => q.x <= Math.max(p.x, r.x) && q.x >= Math.min(p.x, r.x) && q.y <= Math.max(p.y, r.y) && q.y >= Math.min(p.y, r.y);
	if (o1 === 0 && onSeg(p1, p2, q1)) return true;
	if (o2 === 0 && onSeg(p1, q2, q1)) return true;
	if (o3 === 0 && onSeg(p2, p1, q2)) return true;
	if (o4 === 0 && onSeg(p2, q1, q2)) return true;
	return false;
}
function intersectsPolygon(a, b) {
	let p = a;
	do {
		if (p.i !== a.i && p.next.i !== a.i && p.i !== b.i && p.next.i !== b.i && intersects(p, p.next, a, b)) return true;
		p = p.next;
	} while (p !== a);
	return false;
}
var locallyInside = (a, b) => tarea(a.prev, a, a.next) < 0 ? tarea(a, b, a.next) >= 0 && tarea(a, a.prev, b) >= 0 : tarea(a, b, a.prev) < 0 || tarea(a, a.next, b) < 0;
function middleInside(a, b) {
	let p = a, inside = false;
	const px = (a.x + b.x) / 2, py = (a.y + b.y) / 2;
	do {
		if (p.y > py !== p.next.y > py && p.next.y !== p.y && px < (p.next.x - p.x) * (py - p.y) / (p.next.y - p.y) + p.x) inside = !inside;
		p = p.next;
	} while (p !== a);
	return inside;
}
var isValidDiagonal = (a, b) => a.next.i !== b.i && a.prev.i !== b.i && !intersectsPolygon(a, b) && (locallyInside(a, b) && locallyInside(b, a) && middleInside(a, b) && (tarea(a.prev, a, b.prev) || tarea(a, b.prev, b)) || eq(a, b) && tarea(a.prev, a, a.next) > 0 && tarea(b.prev, b, b.next) > 0);
function splitPolygon(a, b) {
	const a2 = new Node(a.i, a.x, a.y), b2 = new Node(b.i, b.x, b.y), an = a.next, bp = b.prev;
	a.next = b;
	b.prev = a;
	a2.next = an;
	an.prev = a2;
	b2.next = a2;
	a2.prev = b2;
	bp.next = b2;
	b2.prev = bp;
	return b2;
}
function cureLocalIntersections(start, tris) {
	let p = start;
	do {
		const a = p.prev, b = p.next.next;
		if (!eq(a, b) && intersects(a, p, p.next, b) && locallyInside(a, b) && locallyInside(b, a)) {
			tris.push(a.i, p.i, b.i);
			removeNode(p);
			removeNode(p.next);
			p = start = b;
		}
		p = p.next;
	} while (p !== start);
	return filterPoints(p);
}
function splitEarcut(start, tris) {
	let a = start;
	do {
		let b = a.next.next;
		while (b !== a.prev) {
			if (a.i !== b.i && isValidDiagonal(a, b)) {
				let c = splitPolygon(a, b);
				a = filterPoints(a, a.next);
				c = filterPoints(c, c.next);
				earcutLinked(a, tris, 0);
				earcutLinked(c, tris, 0);
				return;
			}
			b = b.next;
		}
		a = a.next;
	} while (a !== start);
}
function earcutLinked(ear, tris, pass) {
	if (!ear) return;
	let stop = ear, prev, next;
	while (ear.prev !== ear.next) {
		prev = ear.prev;
		next = ear.next;
		if (isEar(ear)) {
			tris.push(prev.i, ear.i, next.i);
			removeNode(ear);
			ear = next.next;
			stop = next.next;
			continue;
		}
		ear = next;
		if (ear === stop) {
			if (!pass) earcutLinked(filterPoints(ear), tris, 1);
			else if (pass === 1) {
				ear = cureLocalIntersections(filterPoints(ear), tris);
				earcutLinked(ear, tris, 2);
			} else if (pass === 2) splitEarcut(ear, tris);
			break;
		}
	}
}
function getLeftmost(start) {
	let p = start, m = start;
	do {
		if (p.x < m.x || p.x === m.x && p.y < m.y) m = p;
		p = p.next;
	} while (p !== start);
	return m;
}
var sectorContainsSector = (m, p) => tarea(m.prev, m, p.prev) < 0 && tarea(p.next, m, m.next) < 0;
function findHoleBridge(hole, outerNode) {
	let p = outerNode, qx = -Infinity, m;
	const hx = hole.x, hy = hole.y;
	do {
		if (hy <= p.y && hy >= p.next.y && p.next.y !== p.y) {
			const x = p.x + (hy - p.y) * (p.next.x - p.x) / (p.next.y - p.y);
			if (x <= hx && x > qx) {
				qx = x;
				m = p.x < p.next.x ? p : p.next;
				if (x === hx) return m;
			}
		}
		p = p.next;
	} while (p !== outerNode);
	if (!m) return null;
	const stop = m, mx = m.x, my = m.y;
	let tanMin = Infinity, tan;
	p = m;
	do {
		if (hx >= p.x && p.x >= mx && hx !== p.x && pointInTriangle(hy < my ? hx : qx, hy, mx, my, hy < my ? qx : hx, hy, p.x, p.y)) {
			tan = Math.abs(hy - p.y) / (hx - p.x);
			if (locallyInside(p, hole) && (tan < tanMin || tan === tanMin && (p.x > m.x || p.x === m.x && sectorContainsSector(m, p)))) {
				m = p;
				tanMin = tan;
			}
		}
		p = p.next;
	} while (p !== stop);
	return m;
}
function eliminateHole(hole, outerNode) {
	const bridge = findHoleBridge(hole, outerNode);
	if (!bridge) return outerNode;
	const bridgeReverse = splitPolygon(bridge, hole);
	filterPoints(bridgeReverse, bridgeReverse.next);
	return filterPoints(bridge, bridge.next);
}
function triangulate(outer, holes) {
	const data = holes && holes.length ? outer.concat(...holes) : outer;
	const outerLen = outer.length, tris = [];
	let outerNode = linkedList(data, 0, outerLen, true);
	if (!outerNode || outerNode.next === outerNode.prev) return tris;
	if (holes && holes.length) {
		const queue = [];
		let start = outerLen;
		for (const h of holes) {
			const list = linkedList(data, start, start + h.length, false);
			if (list) {
				if (list === list.next) list.steiner = true;
				queue.push(getLeftmost(list));
			}
			start += h.length;
		}
		queue.sort((a, b) => a.x - b.x);
		for (const q of queue) outerNode = eliminateHole(q, outerNode);
	}
	earcutLinked(outerNode, tris, 0);
	return tris;
}
// dist/web/city/mesh.mjs
var HANOK_KIND = {
	ROOF: 8,
	WALL: 9,
	DAM: 10,
	THATCH: 11,
	STONE: 12
};
var EARTH$3 = 40075016.68557849;
var RAD = Math.PI / 180;
var PASSAGE_CLEAR_M = 6;
var PASSAGE_HITS = 3;
var CITY_LNG = 126.98;
var CITY_LAT = 37.53;
var G$1 = [CITY_LNG / 360 + .5, .5 - Math.log(Math.tan(Math.PI / 4 + CITY_LAT * RAD / 2)) / (2 * Math.PI)];
var S = EARTH$3 * Math.cos(CITY_LAT * RAD);
var TYPES = [
	"house",
	"apartment",
	"shop",
	"office",
	"industrial",
	"civic"
];
var PATTERNS = {
	punched: 0,
	"vertical-balconies": 1,
	"horizontal-bands": 2,
	"curtain-wall": 3,
	clerestory: 4,
	"regular-grid": 5
};
var KIND = {
	WALL: 0,
	ROOF: 1,
	PARAPET: 2,
	EQUIP: 3,
	PITCHED: 4,
	AWNING: 5,
	HALL: 6,
	SIGN: 7,
	GIWA: HANOK_KIND.ROOF,
	HANOK: HANOK_KIND.WALL,
	DAM: HANOK_KIND.DAM
};
var RAIL_Q = {
	base: 10,
	step: .25
};
var FLAG$1 = {
	ABS_U: 1,
	MERGED: 2,
	STOREFRONT: 4,
	NO_AO: 8
};
var OVERLAP = {
	touchShare: .1,
	nestedShare: .6,
	redundantShare: .9,
	insetM: .05,
	lowerM: .08
};
function storeyRows(H, floorM, groundM, floors) {
	if (floors > 0) {
		if (floors === 1) return {
			gEff: H,
			nUp: 0,
			fM: floorM
		};
		const gEff = Math.min(groundM, H / floors * 1.5, H), up = H - gEff, nUp = floors - 1;
		return {
			gEff,
			nUp,
			fM: up / nUp
		};
	}
	const gEff = Math.min(groundM, H), up = H - gEff, nUp = up < floorM * .6 ? 0 : Math.max(1, Math.round(up / floorM));
	return {
		gEff,
		nUp,
		fM: nUp ? up / nUp : floorM
	};
}
function boxRing(box, like) {
	const at = (u, v) => [box.cx + box.ux * u - box.uy * v, box.cy + box.uy * u + box.ux * v], [w, h] = [box.hw, box.hh];
	const corners = [
		at(-w, -h),
		at(w, -h),
		at(w, h),
		at(-w, h)
	];
	return (signedArea2(like) < 0 ? corners.reverse() : corners).flat();
}
var windowRows = (floors, perRow) => perRow > 1 && floors > 1 ? Math.max(2, Math.round(floors / perRow)) : floors;
var LANDUSE_ALIASES = {
	library: "civic",
	kindergarten: "school",
	government: "civic",
	townhall: "civic"
};
var SCHOOL_FRONT_MIN_M = 15;
var SCHOOL_FRONT_NEAR_M = 10;
var SCHOOL_FRONT_MIN_AREA_M2 = 200;
var SCHOOL_LAND = /* @__PURE__ */ new Set([
	"school",
	"college",
	"university"
]);
var FIELD_LAND = /* @__PURE__ */ new Set(["pitch", "track"]);
var mix32 = (a, b, c = 0, d = 0) => {
	let x = Math.imul(a ^ 2654435769, 2246822507) ^ Math.imul(b + 1799596469, 3266489909) ^ Math.imul(c + 668265263, 374761393) ^ Math.imul(d + 461845907, 3432918353);
	x ^= x >>> 15;
	x = Math.imul(x, 739982445);
	x ^= x >>> 12;
	x = Math.imul(x, 695872825);
	x ^= x >>> 15;
	return x >>> 0;
};
var unit = (h, k) => (mix32(h, k * 40503 + 17) >>> 8) / 16777216;
var pick$1 = (weights, r) => {
	let acc = 0;
	for (let i = 0; i < weights.length; i++) {
		acc += weights[i];
		if (r < acc) return i;
	}
	return weights.length - 1;
};
var hexRGB$1 = (h) => {
	h = String(h || "#888888");
	return [
		parseInt(h.slice(1, 3), 16) / 255,
		parseInt(h.slice(3, 5), 16) / 255,
		parseInt(h.slice(5, 7), 16) / 255
	];
};
var num$1 = (v, d) => Number.isFinite(+v) ? +v : d;
var COS_CORNER = Math.cos(20 * RAD);
function segX(ax, ay, bx, by, cx, cy, dx, dy) {
	const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
	if (Math.abs(den) < 1e-12) return -1;
	const qx = cx - ax, qy = cy - ay, t = (qx * sy - qy * sx) / den, s = (qx * ry - qy * rx) / den;
	return t >= 0 && t <= 1 && s >= 0 && s <= 1 ? t : -1;
}
function pathNear(px, py, G) {
	let d = Infinity, ux = 1, uy = 0;
	for (let s = 0; s < G.length; s += 4) {
		const ax = G[s], ay = G[s + 1], vx = G[s + 2] - ax, vy = G[s + 3] - ay, l2 = vx * vx + vy * vy, t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0, dd = Math.hypot(px - ax - vx * t, py - ay - vy * t);
		if (dd < d) {
			d = dd;
			const l = Math.sqrt(l2) || 1;
			ux = vx / l;
			uy = vy / l;
		}
	}
	return {
		d,
		ux,
		uy
	};
}
function realCorners(ring) {
	const n = ring.length / 2, out = new Array(n);
	for (let i = 0; i < n; i++) {
		const k = (i + n - 1) % n, j = (i + 1) % n, x = ring[i * 2], y = ring[i * 2 + 1], dx1 = x - ring[k * 2], dy1 = y - ring[k * 2 + 1], dx2 = ring[j * 2] - x, dy2 = ring[j * 2 + 1] - y, l1 = Math.hypot(dx1, dy1), l2 = Math.hypot(dx2, dy2);
		out[i] = l1 > 0 && l2 > 0 && (dx1 * dx2 + dy1 * dy2) / (l1 * l2) < COS_CORNER;
	}
	return out;
}
function resolvePack(pack) {
	const B = pack.buildings || {}, D = pack.buildingDefaults || {}, C = pack.classification || {}, L = pack.lighting || {}, M = pack.modes || {}, LOD = pack.lod || {};
	const TB = pack.throughBuildings || {}, FF = pack.facadeFaces || {}, FT = FF.byType || {}, mScale = num$1(FT.office?.masonry?.windowScale, 1);
	const types = TYPES.map((t) => {
		const b = B[t] || {}, gf = b.groundFloor || {}, n = b.night || {}, roof = b.roof || {};
		return {
			key: t,
			floorM: num$1(b.floorM, 3.2),
			bayM: num$1(b.bayM, 3),
			winW: num$1(b.windowRatio?.[0], .5) * num$1(FF.windowScale?.[t], 1),
			winH: num$1(b.windowRatio?.[1], .5),
			pattern: PATTERNS[b.pattern] ?? 5,
			minPier: num$1(FF.minPierM?.[t], 0),
			facePolicy: FT[t] || null,
			groundM: num$1(gf.heightM, 3.5),
			groundGlass: num$1(gf.glassRatio, .5),
			groundColor: gf.colors || null,
			storefront: gf.storefrontLanduse || null,
			litRatio: num$1(n.litRatio, .3),
			groundLit: num$1(n.groundFloorLitRatio, n.litRatio ?? .3),
			tempW: n.temperatureWeights || [
				.5,
				.4,
				.1
			],
			litByLanduse: n.landuseLitRatio || null,
			wall: b.wall || {
				light: ["#bbbbbb"],
				dark: ["#555555"]
			},
			roof: roof.flat || {
				light: "#888888",
				dark: "#333333"
			},
			parapetM: num$1(roof.parapetM, .5),
			pitched: roof.pitched || null,
			panel: roof.panel || null,
			glass: b.glass || null,
			mullionM: num$1(b.mullionM, .12),
			beltEvery: num$1(b.beltEveryFloors, 0),
			beltM: num$1(b.beltHeightM, .35),
			balconyEvery: num$1(b.balconyEveryBays, 0),
			balconyBright: num$1(b.balconyBrightness, 1.07),
			spandrelM: num$1(b.spandrelM, 0),
			ribM: num$1(b.ribSpacingM, 0),
			baysPerGroup: b.baysPerGroup || null,
			awning: b.awning || null,
			setback: b.setback || null,
			mix: b.materialMix || null,
			roofVariants: roof.variants || null,
			roofVariantW: roof.variantWeights || null,
			nightEmission: num$1(n.emission, NaN),
			nightGroundEmission: num$1(n.groundFloorEmission, NaN),
			nightFloorMul: n.floorProbabilityMultiplier || null,
			nightWin: n.windowRatio || null,
			tiers: n.brightnessTiers || null,
			maxContig: num$1(n.maxContiguousLitBays, 0),
			articulation: b.articulation || null,
			dayReflection: b.dayReflection || null
		};
	});
	const eq = D.equipment || {}, lit = D.litWindows || {}, wp = D.waterproofRoof || {};
	const fams = pack.materialFamilies || null, A = pack.materialAssignment || {}, materials = [], famIndex = {};
	const at = (arr, v) => arr && arr.length ? arr[v % arr.length] : null;
	if (fams) for (const [key, f] of Object.entries(fams)) {
		const n = Math.max(1, f.wall?.light?.length || 1), fac = f.facade || {};
		famIndex[key] = {
			base: materials.length,
			n,
			weights: f.variantWeights || [
				.5,
				.3,
				.2
			],
			hasRoof: !!f.roof
		};
		for (let v = 0; v < n; v++) materials.push({
			family: key,
			kind: f.kind || "",
			wall: {
				light: at(f.wall.light, v),
				dark: at(f.wall.dark || f.wall.light, v)
			},
			glass: f.glass ? {
				light: at(f.glass.light, v),
				dark: at(f.glass.dark || f.glass.light, v)
			} : null,
			roof: f.roof ? {
				light: at(f.roof.light, v),
				dark: at(f.roof.dark || f.roof.light, v)
			} : null,
			pattern: fac.pattern && fac.pattern !== "type-default" ? PATTERNS[fac.pattern] ?? -1 : -1,
			winW: num$1(fac.windowRatio?.[0], 0) * (f.kind === "glass" ? 1 : mScale),
			winH: num$1(fac.windowRatio?.[1], 0),
			refl: num$1(fac.reflectionScale, .1),
			bayM: num$1(fac.bayM, 0),
			glassKind: f.kind === "glass"
		});
	}
	const wallWeights = D.wallWeights || [
		.4,
		.3,
		.2,
		.1
	];
	for (const T of types) {
		T.mats = [];
		if (fams && T.mix) for (const m of T.mix) {
			const F = famIndex[m.family];
			if (!F) continue;
			for (let v = 0; v < F.n; v++) T.mats.push([F.base + v, num$1(m.weight, 0) * num$1(F.weights[v], 0)]);
		}
		if (!T.mats.length) {
			const base = materials.length, cols = T.wall.light || ["#999999"], dcols = T.wall.dark || cols;
			for (let v = 0; v < 4; v++) materials.push({
				family: "type-" + T.key,
				kind: "",
				wall: {
					light: cols[Math.min(v, cols.length - 1)],
					dark: dcols[Math.min(v, dcols.length - 1)]
				},
				glass: null,
				roof: null,
				pattern: -1,
				winW: 0,
				winH: 0,
				refl: T.key === "office" ? .85 : .1,
				bayM: 0,
				glassKind: T.key === "office" && T.pattern === 3
			});
			T.mats = wallWeights.map((w, v) => [base + v, w]);
		}
		const sum = T.mats.reduce((a, m) => a + m[1], 0) || 1;
		for (const m of T.mats) m[1] /= sum;
		T.famFacade = String(A.facadePolicyByType?.[T.key] || "").startsWith("use-family");
	}
	const pierBay = (bay, pattern, winW, pier) => pattern === 3 || pattern < 0 ? bay : Math.max(bay, pier / Math.max(.05, 1 - winW));
	for (const T of types) T.bayEff = pierBay(T.bayM, T.pattern, T.winW, T.minPier);
	const officeT = types.find((T) => T.key === "office") || types[0];
	for (const m of materials) m.bayEff = pierBay(m.bayM || officeT.bayM, m.pattern, m.winW || officeT.winW, officeT.minPier);
	const roofs = materials.map((m) => m.roof);
	for (const T of types) {
		T.roofVarBase = roofs.length;
		const rv = T.roofVariants;
		for (let v = 0; v < 4; v++) roofs.push(rv ? {
			light: at(rv.light, v),
			dark: at(rv.dark || rv.light, v)
		} : null);
	}
	const waterSlot = roofs.length;
	roofs.push(wp.colors || {
		light: "#7D9282",
		dark: "#3A5047"
	});
	for (const T of types) {
		T.legacyRoofSlot = roofs.length;
		roofs.push(T.roof);
	}
	const litLand = types.flatMap((T) => Object.values(T.litByLanduse || {})).map((v) => Math.round(v * 255)).find((v) => v > 0) ?? 0;
	return {
		materials,
		famIndex,
		roofs,
		waterSlot,
		useLook: pack.useLook === true,
		doors: pack.groundDoors === true,
		litLand,
		variantSalt: num$1(A.variantSeedSalt, 173),
		roofSalt: num$1(A.roofSeedSalt, 431),
		roofPriority: A.roofPriority || [
			"waterproof-subset",
			"type-roof-variants",
			"family-roof",
			"legacy-flat"
		],
		roofPriorityByType: A.roofPriorityByType || {},
		floorsPerRow: num$1(D.floorsPerWindowRow, 1),
		lodPx: [num$1(D.windowBandMinPx, .65), num$1(D.windowCellMinPx, 1.25)],
		pack,
		types,
		byKey: Object.fromEntries(types.map((t, i) => [t.key, i])),
		rules: C.rules || [],
		minH: num$1(C.minimumHeightM, 3),
		missingH: num$1(C.missingHeightM, 9),
		merged: C.mergedLowrise || {
			maxHeightM: 15,
			areaGreaterThanM2: 1200
		},
		equalAreaPriority: C.equalAreaPriority || [],
		landuseAliases: {
			...LANDUSE_ALIASES,
			...C.landuseAliases || {}
		},
		wallWeights,
		parapetT: num$1(D.parapetThicknessM, .18),
		edgeClear: num$1(D.roofEquipmentEdgeClearanceM, .6),
		glass: D.glass || {
			light: "#52696C",
			dark: "#1B2B33"
		},
		lit: {
			colors: (lit.colors || [
				"#FFD59A",
				"#FFE7BD",
				"#DDEAF0"
			]).map(hexRGB$1),
			emission: num$1(lit.emission, .7),
			groundEmission: num$1(lit.groundFloorEmission, .9),
			floorMul: lit.floorProbabilityMultiplier || [.65, 1.2]
		},
		equip: {
			minZoom: num$1(eq.minZoom, 16),
			minH: num$1(eq.minHeightM, 12),
			minA: num$1(eq.minAreaM2, 120),
			penthouseArea: eq.penthouseAreaRatio || [.04, .07],
			penthouseH: num$1(eq.penthouseHeightM, 1.8),
			hvacCount: eq.hvacCount || [1, 3],
			hvacSize: eq.hvacSizeM || [
				1.6,
				1,
				.9
			],
			colors: eq.colors || {
				light: "#A7ADA5",
				dark: "#4D5C59"
			}
		},
		signs: pack.signs || null,
		hanok: pack.hanok || null,
		race: pack.race || null,
		nation: pack.nation || null,
		waterproof: {
			maxH: num$1(wp.maxHeightM, 15),
			p: num$1(wp.probability, .35),
			colors: wp.colors || {
				light: "#7D9282",
				dark: "#3A5047"
			}
		},
		light: L.light || {
			ambient: .64,
			directional: .36,
			color: "#FFF1D8",
			maxSideDarken: .2,
			maxRoofBrighten: .08
		},
		dark: L.dark || {
			ambient: .72,
			directional: .28,
			color: "#BCD0D6"
		},
		ao: L.ao || {
			opacity: .1,
			widthM: .5
		},
		refSun: L.referenceSun || {
			azimuthDeg: 225,
			elevationDeg: 42
		},
		modes: M,
		lod: {
			equipment: LOD.roofEquipment || [16, 16.5],
			windows: LOD.windows || [15, 16]
		},
		faces: {
			gap: num$1(FF.neighbourGapM, 3),
			open: num$1(FF.openDistanceM, 8),
			minFace: num$1(FF.minFaceWidthM, 6),
			slab: num$1(FF.slabAspect, 1.5),
			primaryOnlyMaxA: num$1(FF.primaryOnlyMaxAreaM2, 600)
		},
		xray: (() => {
			const X = pack.xray || {};
			return {
				alpha: num$1(X.alpha, .3),
				edgeAlpha: num$1(X.edgeAlpha, .75),
				edgePx: num$1(X.edgePx, 1.5),
				featherPx: num$1(X.featherPx, 24),
				fadeMs: num$1(X.fadeMs, 200),
				maxTargets: Math.max(1, num$1(X.maxTargets, 48)),
				pieceM: Math.max(5, num$1(X.pieceM, 30)),
				platformMarginM: num$1(X.platformMarginM, 4),
				platformBelowM: num$1(X.platformBelowM, 2.5),
				platformAboveM: num$1(X.platformAboveM, 6),
				trainHalfWidthM: num$1(X.trainHalfWidthM, 3),
				trainBelowM: num$1(X.trainBelowM, 1),
				trainAboveM: num$1(X.trainAboveM, 4.5),
				trains: X.trains !== false,
				on: pack.xray !== null
			};
		})(),
		through: {
			railM: num$1(TB.railHeightM, num$1(pack.viaduct?.railHeightM, 11)),
			below: num$1(TB.bandBelowM, 2),
			above: num$1(TB.bandAboveM, 4.6),
			glass: TB.glass || {},
			frame: TB.frame || {},
			inside: TB.insideLight || {},
			mullEvery: Math.max(.3, num$1(TB.mullionEveryM, 1.5)),
			mull: num$1(TB.mullionM, .08),
			portalHalf: Math.max(1, num$1(TB.portalHalfM, 12)),
			near: Math.max(0, num$1(TB.alongsideM, 8)),
			skyMix: num$1(TB.skyMix, .4),
			insideMix: num$1(TB.insideMix, .3),
			nightEmission: num$1(TB.nightEmission, 1.7),
			depthOpen: TB.depthOpen !== false
		}
	};
}
function classifyBuilding(info, P) {
	const H = info.heightM, A = info.areaM2, L = info.landuse || "unknown";
	let type = "shop";
	for (const r of P.rules) {
		if (r.landuse && !r.landuse.includes(L)) continue;
		if (r.excludedLanduse && r.excludedLanduse.includes(L)) continue;
		if (r.minHeightM != null && H < r.minHeightM) continue;
		if (r.maxHeightM != null && H > r.maxHeightM) continue;
		if (r.minAreaM2 != null && A < r.minAreaM2) continue;
		if (r.maxAreaM2 != null && A > r.maxAreaM2) continue;
		type = r.type;
		break;
	}
	const m = P.merged, mergedLowrise = H <= num$1(m.maxHeightM, 15) && A > num$1(m.areaGreaterThanM2, 1200);
	return {
		type,
		mergedLowrise
	};
}
var DEPTH_CLASS = {
	PLAIN: 0,
	EQUIP: 1,
	AWNING: 2,
	SIGN: 3,
	LETTERS: 4,
	HALL: 5
};
var DEPTH_H_MAX = 8191;
function depthMesh(bytes, idx, chunks) {
	const W = 8, D = 5, U = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4), n = U.length / W;
	let out = new Uint32Array(n * D);
	const local = new Uint32Array(idx.length), base = [];
	let used = 0, wide = false;
	let bits = 4;
	while (1 << bits < n * 2) bits++;
	const table = new Int32Array(1 << bits), mask = table.length - 1, slots = [], map = new Int32Array(n).fill(-1), touched = [];
	for (const c of chunks) {
		const first = used;
		base.push(first);
		for (let i = c.i0; i < c.i1; i++) {
			const v = idx[i];
			let to = map[v];
			if (to < 0) {
				const o = v * W, b = v * 32, kind = bytes[b + 15], top = bytes[b + 31], H = Math.min(DEPTH_H_MAX, bytes[b + 30] + top % (top >= 128 ? 64 : 128) * 256);
				let cls = DEPTH_CLASS.PLAIN, cell = 0;
				if (kind === KIND.EQUIP || kind === KIND.AWNING) {
					cls = kind === KIND.EQUIP ? DEPTH_CLASS.EQUIP : DEPTH_CLASS.AWNING;
					cell = U[o + 4];
				} else if (kind === KIND.SIGN) {
					cls = bytes[b + 20] >= 5 ? DEPTH_CLASS.LETTERS : DEPTH_CLASS.SIGN;
					cell = bytes[b + 29];
				} else if (kind === KIND.HALL) {
					cls = DEPTH_CLASS.HALL;
					cell = bytes[b + 26] | bytes[b + 27] << 8;
				}
				const x = U[o], y = U[o + 1], z = U[o + 2], pack = (bytes[b + 24] | bytes[b + 25] << 8 | H << 16 | cls << 29) >>> 0;
				let h = Math.imul(x, 2654435761) ^ Math.imul(y, 2246822519) ^ Math.imul(z, 3266489917) ^ Math.imul(cell, 668265263) ^ Math.imul(pack, 374761393);
				h = Math.imul(h ^ h >>> 15, 739982445);
				h = (h ^ h >>> 13) & mask;
				for (;; h = h + 1 & mask) {
					const at = table[h] - 1;
					if (at < 0) {
						if ((used + 1) * D > out.length) {
							const more = new Uint32Array(out.length * 2 + D);
							more.set(out);
							out = more;
						}
						to = used++;
						table[h] = to + 1;
						slots.push(h);
						const q = to * D;
						out[q] = x;
						out[q + 1] = y;
						out[q + 2] = z;
						out[q + 3] = cell;
						out[q + 4] = pack;
						break;
					}
					const q = at * D;
					if (out[q] === x && out[q + 1] === y && out[q + 2] === z && out[q + 3] === cell && out[q + 4] === pack) {
						to = at;
						break;
					}
				}
				map[v] = to;
				touched.push(v);
			}
			local[i] = to - first;
		}
		if (used - first > 65535) wide = true;
		for (const h of slots) table[h] = 0;
		slots.length = 0;
		for (const v of touched) map[v] = -1;
		touched.length = 0;
	}
	return {
		verts: out.slice(0, used * D),
		idx: wide ? local : Uint16Array.from(local),
		base
	};
}
var INST_STRIDES = {
	skirt: 32,
	roof: 64,
	box: 40
};
var MODEL_REACH = 1.5;
function packModels(recs, side, mpu, top) {
	if (!recs || !recs.length) return null;
	const slot = (v) => Math.max(0, Math.min(15, Math.floor(v / side * 16))), cellAt = new Map(recs.map((r) => [r, slot(r[1]) + 16 * slot(r[2])]));
	recs.sort((a, b) => a[0] - b[0] || cellAt.get(a) - cellAt.get(b));
	const buf = /* @__PURE__ */ new ArrayBuffer(recs.length * 40), f = new Float32Array(buf), u8 = new Uint8Array(buf), groups = [], cells = [], ids = /* @__PURE__ */ new Map(), parts = [];
	recs.forEach((r, i) => {
		const o = i * 40;
		for (let k = 0; k < 8; k++) f[o / 4 + k] = r[1 + k];
		for (let k = 0; k < 8; k++) u8[o + 32 + k] = r[9 + k];
		if (!groups.length || groups[groups.length - 1][0] !== r[0]) {
			groups.push([
				r[0],
				i,
				0
			]);
			parts.push([]);
		}
		groups[groups.length - 1][2]++;
		const key = cellAt.get(r);
		let id = ids.get(key);
		if (id === void 0) {
			ids.set(key, id = cells.length);
			cells.push({
				a: 0,
				b: 0,
				x0: Infinity,
				y0: Infinity,
				x1: -Infinity,
				y1: -Infinity,
				zmax: 0
			});
		}
		const reach = (Math.hypot(r[6], r[7]) * MODEL_REACH + CELL_PAD_M) * mpu;
		growCell(cells[id], r[1] - reach, r[2] - reach, r[1] + reach, r[2] + reach, r[3] + top(r[0]) * r[8] + CELL_PAD_M);
		const part = parts[parts.length - 1];
		if (part.length && part[part.length - 3] === id) part[part.length - 1]++;
		else part.push(id, i, 1);
	});
	return {
		data: u8,
		groups,
		cells,
		parts
	};
}
var CELL_MIN = 300;
var CELL_PAD_M = 2;
function cellOrder(n, min, base, step, box, xy) {
	const side = n < min ? 1 : 4, kx = side / (box[2] - box[0] || 1), ky = side / (box[3] - box[1] || 1), top = side - 1;
	const slots = new Uint8Array(n), counts = new Uint32Array(side * side);
	if (side > 1) for (let i = 0; i < n; i++) {
		const x = Math.floor((xy[i * 2] - box[0]) * kx), y = Math.floor((xy[i * 2 + 1] - box[1]) * ky);
		counts[slots[i] = (x < 0 ? 0 : x > top ? top : x) + side * (y < 0 ? 0 : y > top ? top : y)]++;
	}
	else counts[0] = n;
	const starts = new Uint32Array(side * side), cells = [], bySlot = [];
	let q = 0;
	for (let k = 0; k < counts.length; k++) {
		const count = counts[k];
		starts[k] = q;
		if (!count) continue;
		const c = {
			a: base + q * step,
			b: base + (q += count) * step,
			x0: Infinity,
			y0: Infinity,
			x1: -Infinity,
			y1: -Infinity,
			zmax: 0
		};
		cells.push(c);
		bySlot[k] = c;
	}
	return {
		slots,
		starts,
		cells,
		bySlot
	};
}
function padCells(cells, pad) {
	for (const c of cells) {
		c.x0 -= pad;
		c.y0 -= pad;
		c.x1 += pad;
		c.y1 += pad;
		c.zmax += CELL_PAD_M;
	}
	return cells;
}
function growCell(c, x0, y0, x1, y1, z) {
	if (x0 < c.x0) c.x0 = x0;
	if (x1 > c.x1) c.x1 = x1;
	if (y0 < c.y0) c.y0 = y0;
	if (y1 > c.y1) c.y1 = y1;
	if (z > c.zmax) c.zmax = z;
}
var Writer = class {
	constructor() {
		this.cap = 32768;
		this.buf = /* @__PURE__ */ new ArrayBuffer(this.cap * 32);
		this.view();
		this.n = 0;
		this.kind = 0;
		this.nx = 0;
		this.ny = 0;
		this.nz = 1;
		this.w = [
			0,
			0,
			0,
			0
		];
		this.b = [
			0,
			0,
			0,
			0
		];
		this.m = [
			0,
			0,
			0,
			0
		];
		this.keepLow = 0;
	}
	view() {
		this.f = new Float32Array(this.buf);
		this.u8 = new Uint8Array(this.buf);
		this.i8 = new Int8Array(this.buf);
	}
	grow() {
		const nb = /* @__PURE__ */ new ArrayBuffer(this.cap * 2 * 32);
		new Uint8Array(nb).set(this.u8);
		this.buf = nb;
		this.cap *= 2;
		this.view();
	}
	normal(nx, ny, nz) {
		this.nx = nx;
		this.ny = ny;
		this.nz = nz;
	}
	v(x, y, z, u) {
		if (this.n >= this.cap) this.grow();
		const i = this.n++, f = i * 8, o = i * 32;
		this.f[f] = x;
		this.f[f + 1] = y;
		this.f[f + 2] = z;
		this.f[f + 4] = u;
		this.i8[o + 12] = Math.round(this.nx * 127);
		this.i8[o + 13] = Math.round(this.ny * 127);
		this.i8[o + 14] = Math.round(this.nz * 127);
		this.i8[o + 15] = this.kind;
		const u8 = this.u8;
		u8[o + 20] = this.w[0];
		u8[o + 21] = this.w[1];
		u8[o + 22] = this.w[2];
		u8[o + 23] = this.w[3];
		u8[o + 24] = this.b[0];
		u8[o + 25] = this.b[1];
		u8[o + 26] = this.b[2];
		u8[o + 27] = this.b[3];
		u8[o + 28] = this.m[0];
		u8[o + 29] = this.m[1];
		u8[o + 30] = this.m[2];
		u8[o + 31] = this.m[3] | this.keepLow;
		return i;
	}
	bytes() {
		return this.u8.subarray(0, this.n * 32);
	}
};
var insideRings = (x, y, rings) => rings.reduce((inside, ring) => inside !== pointInRing$1(x, y, ring), false);
function insideArea(px, py, area) {
	let inside = false;
	for (let i = 0, j = area.length - 2; i < area.length; j = i, i += 2) {
		const xi = area[i], yi = area[i + 1], xj = area[j], yj = area[j + 1];
		if (yi > py !== yj > py && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}
var TileBuilder = class {
	constructor(src, P, opts) {
		this.src = src;
		this.P = P;
		this.opts = opts;
		this.E = src.extent || 4096;
		this.through = opts.through || null;
		const n = 2 ** src.z, lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * src.y / n))) + Math.atan(Math.sinh(Math.PI * (1 - 2 * (src.y + 1) / n)))) / 2;
		this.unit = 1 / n / this.E;
		this.mpu = 1 / (EARTH$3 * Math.cos(lat));
		this.mPerUnit = this.unit / this.mpu;
		this.ox = src.x / n;
		this.oy = src.y / n;
		this.wox = (this.ox - G$1[0]) * S;
		this.woy = (this.oy - G$1[1]) * S;
		this.W = new Writer();
		this.chunks = [];
		for (let i = 0; i < 16; i++) this.chunks.push({
			lo: [],
			walls: [],
			hi: [],
			inst: {
				skirt: [],
				roof: [],
				box: []
			},
			instFar: {
				skirt: [],
				roof: [],
				box: []
			},
			reach: {
				skirt: [],
				roof: [],
				box: []
			},
			reachFar: {
				skirt: [],
				roof: [],
				box: []
			},
			x0: Infinity,
			y0: Infinity,
			x1: -Infinity,
			y1: -Infinity,
			zmax: 0,
			n: 0
		});
		this.zmax = 0;
		this.count = 0;
		this.fi = 0;
		this.polys = null;
		this.pi = 0;
		this.landuse = null;
		this.done = false;
		this.seen = /* @__PURE__ */ new Set();
		this.hasUse = false;
		this.names = [];
		this.schools = /* @__PURE__ */ new Map();
		this.schoolRings = /* @__PURE__ */ new Map();
		this.fronts = /* @__PURE__ */ new Map();
		this.items = [];
		this.blockers = [];
		this.ei = 0;
		this.grid = null;
		this.modelTops = null;
		this.models = null;
		this.marks = [...LANDMARKS, ...(P.pack?.landmarkHide || []).map((h) => ({
			lngLat: h.lngLat,
			hide: h
		}))].map((L) => {
			const [mx, my] = landmarkMerc(L);
			return {
				x: (mx - this.ox) / this.unit,
				y: (my - this.oy) / this.unit,
				r: L.hide.radiusM / this.mPerUnit,
				minH: L.hide.minH,
				area: L.hide.area?.flatMap(([lng, lat]) => {
					const [ax, ay] = landmarkMerc({ lngLat: [lng, lat] });
					return [(ax - this.ox) / this.unit, (ay - this.oy) / this.unit];
				}),
				keep: "keep" in L.hide ? L.hide.keep?.map(([lng, lat]) => {
					const [kx, ky] = landmarkMerc({ lngLat: [lng, lat] });
					return [(kx - this.ox) / this.unit, (ky - this.oy) / this.unit];
				}) : void 0
			};
		}).filter((m) => m.x > -m.r - this.E && m.x < 2 * this.E + m.r && m.y > -m.r - this.E && m.y < 2 * this.E + m.r);
	}
	landmarkPart(flat, H) {
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const a of flat) for (let i = 0; i < a.length; i += 2) {
			if (a[i] < x0) x0 = a[i];
			if (a[i] > x1) x1 = a[i];
			if (a[i + 1] < y0) y0 = a[i + 1];
			if (a[i + 1] > y1) y1 = a[i + 1];
		}
		const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
		return this.marks.some((m) => H >= m.minH && (m.area ? insideArea(cx, cy, m.area) && !m.keep?.some(([kx, ky]) => kx >= x0 && kx <= x1 && ky >= y0 && ky <= y1 && insideRings(kx, ky, flat)) : Math.hypot(cx - m.x, cy - m.y) < m.r && Math.max(x1 - x0, y1 - y0) < 2.5 * m.r));
	}
	overPassage(outer) {
		const pts = this.src.passages;
		if (!pts) return false;
		const [x0, y0, x1, y1] = bbox(outer);
		let hits = 0;
		for (let i = 0; i < pts.length; i += 2) {
			const x = pts[i], y = pts[i + 1];
			if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && pointInRing$1(x, y, outer) && ++hits >= PASSAGE_HITS) return true;
		}
		return false;
	}
	step(budget) {
		const t0 = performance.now(), bl = this.src.buildings;
		if (!this.landuse) this.landuse = this.readLanduse();
		if (!bl) {
			this.done = true;
			return true;
		}
		while (this.fi < bl.length) {
			if (!this.polys) {
				const f = bl.feature(this.fi), p = f.properties || {};
				if (p.hide_3d === true || p.hide_3d === "true") {
					this.fi++;
					continue;
				}
				let rings;
				try {
					rings = f.loadGeometry();
				} catch {
					this.fi++;
					continue;
				}
				const flat = rings.map((r) => {
					const a = new Array(r.length * 2);
					for (let i = 0; i < r.length; i++) {
						a[i * 2] = r[i].x;
						a[i * 2 + 1] = r[i].y;
					}
					return a;
				});
				if (this.marks.length && this.landmarkPart(flat, buildingHeightM(p) || 0)) {
					this.fi++;
					continue;
				}
				this.polys = classifyRings(flat);
				this.pi = 0;
				if (this.P.useLook && p.use != null && p.use !== "") this.hasUse = true;
				const id = f.id ?? 0;
				this.cur = {
					idLo: id >>> 0,
					idHi: Math.floor(id / 4294967296) >>> 0,
					H: buildingHeightM(p),
					minH: buildingBaseM(p),
					use: this.P.useLook ? useGroup(p.use, p.floors) : null,
					floors: Math.min(255, Math.max(0, Math.round(Number(p.floors) || 0))),
					name: this.P.useLook && typeof p.name === "string" && p.name ? p.name : null,
					nbhd: this.P.useLook && nbhdUse(p.use)
				};
			}
			while (this.pi < this.polys.length) {
				const poly = this.polys[this.pi++];
				if (this.marks.length && this.landmarkPart([poly.outer, ...poly.holes], num$1(this.cur.H, 0))) continue;
				try {
					this.prepare(poly);
				} catch (e) {
					this.warn(e);
				}
				if (performance.now() - t0 > budget) return false;
			}
			this.polys = null;
			this.fi++;
			if (performance.now() - t0 > budget) return false;
		}
		if (!this.grid) {
			this.resolveOverlaps();
			this.indexEdges();
			if (performance.now() - t0 > budget) return false;
		}
		while (this.ei < this.items.length) {
			const it = this.items[this.ei++];
			if (it.drop) continue;
			try {
				this.building(it);
			} catch (e) {
				this.warn(e);
			}
			if (performance.now() - t0 > budget) return this.ei >= this.items.length ? this.done = true : false;
		}
		this.done = true;
		return true;
	}
	warn(e) {
		if (!this.warned) {
			this.warned = true;
			console.warn("city-build: building failed", e);
		}
	}
	readLanduse() {
		const out = [], lu = this.src.landuse;
		if (!lu) return out;
		const A = this.P.landuseAliases;
		for (let i = 0; i < lu.length; i++) {
			const f = lu.feature(i), cls = A[f.properties?.class] || f.properties?.class;
			if (!cls) continue;
			let rings;
			try {
				rings = f.loadGeometry();
			} catch {
				continue;
			}
			for (const poly of classifyRings(rings.map((r) => {
				const a = [];
				for (const p of r) a.push(p.x, p.y);
				return a;
			}))) out.push({
				cls,
				outer: poly.outer,
				holes: poly.holes,
				bbox: bbox(poly.outer),
				area: poly.area2 / 2
			});
		}
		return out;
	}
	landuseAt(x, y) {
		let best = null;
		for (const l of this.landuse) {
			const b = l.bbox;
			if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
			if (!pointInPolygon(x, y, l.outer, l.holes)) continue;
			if (!best || l.area < best.area - 1e-6 || Math.abs(l.area - best.area) <= 1e-6 && this.priority(l.cls) < this.priority(best.cls)) best = l;
		}
		return best ? best.cls : "unknown";
	}
	priority(cls) {
		const i = this.P.equalAreaPriority.indexOf(cls);
		return i < 0 ? 99 : i;
	}
	seedOf(ring, clipped) {
		const E = this.E, bx = this.src.x * E, by = this.src.y * E;
		let kx = Infinity, ky = Infinity;
		for (let i = 0; i < ring.length; i += 2) {
			const x = ring[i], y = ring[i + 1];
			if (clipped && !(x <= 0 || x >= E || y <= 0 || y >= E)) continue;
			if (x < kx || x === kx && y < ky) {
				kx = x;
				ky = y;
			}
		}
		if (kx === Infinity) {
			kx = ring[0];
			ky = ring[1];
		}
		return mix32(this.cur.idLo, this.cur.idHi, Math.round((bx + kx) * 4), Math.round((by + ky) * 4));
	}
	prepare(poly) {
		const E = this.E, P = this.P, cur = this.cur;
		let outer = poly.outer, holes = poly.holes, clipped = false;
		const raw = poly.outer;
		const bb = bbox(outer);
		const school = schoolSignName(cur.name);
		if (school && raw.length >= 6) this.pickSchool(school, raw, this.canSign(raw, cur.H));
		if (bb[2] <= 0 || bb[0] >= E || bb[3] <= 0 || bb[1] >= E) {
			if (raw.length >= 6) this.blockers.push({
				ring: raw,
				item: -1
			});
			return;
		}
		if (!ringInBox(outer, 0, 0, E, E)) {
			outer = clipRing(outer, 0, 0, E, E);
			clipped = true;
			if (outer.length < 6) return;
			holes = holes.filter((h) => ringInBox(h, 0, 0, E, E));
		} else outer = simplifyRing(outer, .05);
		if (outer.length < 6) return;
		if (signedArea2(outer) < 0) return;
		holes = holes.map((h) => simplifyRing(h, .05)).filter((h) => h.length >= 6);
		const m2 = this.mPerUnit * this.mPerUnit, A = (Math.abs(signedArea2(outer)) / 2 - holes.reduce((s, h) => s + area(h), 0)) * m2;
		if (A < 4) return;
		const squeeze = P.pack?.village?.squeeze, H = squeezeHeight(Math.max(P.minH, Number.isFinite(cur.H) ? cur.H : P.missingH), squeeze);
		let minH = Math.min(squeezeHeight(cur.minH, squeeze), H - .5);
		if (P.pack?.passageLift && H >= PASSAGE_CLEAR_M + 3 && this.overPassage(outer)) minH = Math.max(minH, PASSAGE_CLEAR_M);
		const [ix, iy] = interiorPoint(outer, holes), landuse = this.landuseAt(ix, iy);
		const seed = this.seedOf(outer, clipped);
		const key = seed + ":" + H;
		if (this.seen.has(key)) return;
		this.seen.add(key);
		const item = this.items.length;
		this.items.push({
			item,
			outer,
			holes,
			clipped,
			A,
			H,
			minH,
			landuse,
			seed,
			ix,
			iy,
			idLo: cur.idLo,
			idHi: cur.idHi,
			use: cur.use,
			floors: cur.floors,
			name: cur.name,
			nbhd: cur.nbhd,
			unknownH: isLargeUnknownHeight(cur.H, area(raw) * m2),
			raw,
			rawHoles: poly.holes,
			fi: this.fi,
			ri: poly.idx
		});
		this.blockers.push({
			ring: raw,
			item
		});
	}
	schoolKey(raw) {
		const b = bbox(raw);
		return {
			area: Math.round(Math.abs(signedArea2(raw))),
			key: [b[0] + b[2], b[1] + b[3]]
		};
	}
	canSign(raw, h) {
		const S = this.P.signs, H = Math.max(this.P.minH, Number.isFinite(h) ? h : this.P.missingH);
		if (!S || H < num$1(S.minHeightM, 4) || H > num$1(S.maxHeightM, 32)) return false;
		return Math.abs(signedArea2(raw)) / 2 * this.mPerUnit * this.mPerUnit >= SCHOOL_FRONT_MIN_AREA_M2;
	}
	pickSchool(name, raw, sign) {
		const rings = this.schoolRings.get(name), one = {
			r: raw,
			sign
		};
		if (rings) rings.push(one);
		else this.schoolRings.set(name, [one]);
		const mine = this.schoolKey(raw), best = this.schools.get(name);
		if (!best || mine.area > best.area || mine.area === best.area && (mine.key[0] < best.key[0] || mine.key[0] === best.key[0] && mine.key[1] < best.key[1])) this.schools.set(name, mine);
	}
	resolveOverlaps() {
		const items = this.items, n = items.length, O = OVERLAP, mpu = this.mPerUnit;
		if (n < 2) return;
		const bb = items.map((it) => bbox(it.outer)), order = items.map((_, i) => i).sort((a, b) => bb[a][0] - bb[b][0]);
		const share = (s, g) => {
			const r = s.outer, m = r.length / 2, k = Math.max(1, Math.ceil(m / 16));
			let inn = 0, tot = 1;
			if (pointInPolygon(s.ix, s.iy, g.outer, g.holes)) inn++;
			for (let i = 0; i < m; i += k) {
				tot++;
				if (pointInPolygon(s.ix + (r[i * 2] - s.ix) * .8, s.iy + (r[i * 2 + 1] - s.iy) * .8, g.outer, g.holes)) inn++;
			}
			return inn / tot;
		};
		for (let oi = 0; oi < n; oi++) {
			const i = order[oi], A = bb[i];
			for (let oj = oi + 1; oj < n; oj++) {
				const j = order[oj], B = bb[j];
				if (B[0] >= A[2]) break;
				if (B[1] >= A[3] || B[3] <= A[1]) continue;
				const a = items[i], b = items[j];
				if (a.drop || b.drop) continue;
				const sa = a.A <= b.A, s = sa ? a : b, g = sa ? b : a, S = sa ? A : B, G = sa ? B : A;
				if ((Math.min(S[2], G[2]) - Math.max(S[0], G[0])) * (Math.min(S[3], G[3]) - Math.max(S[1], G[1])) < .1 * (S[2] - S[0]) * (S[3] - S[1])) continue;
				const sh2 = share(s, g);
				if (sh2 < O.touchShare) continue;
				const sameH = Math.abs(s.H - g.H) < .05 && Math.abs(s.minH - g.minH) < .05;
				if (sameH && sh2 >= O.redundantShare) {
					s.drop = true;
					continue;
				}
				if (sh2 >= O.nestedShare) {
					(s.containers ||= /* @__PURE__ */ new Set()).add(g.item);
					s.depth = (s.depth || 0) + 1;
				}
				if (sameH) s.lower = (s.lower || 0) + 1;
			}
		}
		for (const it of items) {
			if (it.drop || !(it.depth || it.lower)) continue;
			if (it.depth && !it.clipped) {
				const r = insetRing(it.outer, O.insetM * it.depth / mpu);
				if (r && r.length >= 6 && signedArea2(r) > 0) it.outer = r;
			}
			if (it.lower) {
				it.H = Math.max(this.P.minH * .5, it.H - O.lowerM * it.lower);
				it.minH = Math.min(it.minH, it.H - .5);
			}
		}
	}
	indexEdges() {
		const cell = this.cell = 8 / this.mPerUnit, g = this.grid = /* @__PURE__ */ new Map(), off = this.goff = this.E;
		for (const { ring, item } of this.blockers) {
			const n = ring.length / 2;
			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n, ax = ring[i * 2], ay = ring[i * 2 + 1], bx = ring[j * 2], by = ring[j * 2 + 1];
				if (ax === bx && ay === by) continue;
				const x0 = Math.floor((Math.min(ax, bx) + off) / cell), x1 = Math.floor((Math.max(ax, bx) + off) / cell), y0 = Math.floor((Math.min(ay, by) + off) / cell), y1 = Math.floor((Math.max(ay, by) + off) / cell);
				for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
					const k = cx * 65536 + cy;
					let a = g.get(k);
					if (!a) g.set(k, a = []);
					a.push(item, ax, ay, bx, by);
				}
			}
		}
		this.blockers = null;
	}
	faceOpen(item, ax, ay, bx, by, nx, ny, ignore = null) {
		const F = this.P.faces, mpu = this.mPerUnit, D = F.open / mpu, gap = F.gap / mpu, len = Math.hypot(bx - ax, by - ay), k = Math.max(1, Math.min(6, Math.ceil(len * mpu / 4)));
		const g = this.grid, cell = this.cell, off = this.goff, eps = .02 / mpu;
		let abut = 0, near = 0;
		const ds = [];
		for (let s = 0; s < k; s++) {
			const t = (s + .5) / k, px = ax + (bx - ax) * t + nx * eps, py = ay + (by - ay) * t + ny * eps, qx = px + nx * D, qy = py + ny * D;
			let best = Infinity;
			const x0 = Math.floor((Math.min(px, qx) + off) / cell), x1 = Math.floor((Math.max(px, qx) + off) / cell), y0 = Math.floor((Math.min(py, qy) + off) / cell), y1 = Math.floor((Math.max(py, qy) + off) / cell);
			for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
				const a = g.get(cx * 65536 + cy);
				if (!a) continue;
				for (let i = 0; i < a.length; i += 5) {
					if (a[i] === item || ignore && ignore.has(a[i])) continue;
					const ex = a[i + 3] - a[i + 1], ey = a[i + 4] - a[i + 2], den = nx * ey - ny * ex;
					if (Math.abs(den) < 1e-9) continue;
					const wx = a[i + 1] - px, wy = a[i + 2] - py, tt = (wx * ey - wy * ex) / den, ss = (wx * ny - wy * nx) / den;
					if (tt > 0 && tt < best && ss >= 0 && ss <= 1) best = tt;
				}
			}
			if (best <= gap) abut++;
			if (best <= D) near++;
			ds.push(best);
		}
		ds.sort((p, q) => p - q);
		return {
			abut: abut / k,
			near: near / k,
			dist: ds[ds.length >> 1] * mpu
		};
	}
	faceDensity(ctx, f, primary) {
		const F = this.P.faces;
		let pol = ctx.T.facePolicy;
		if (!pol) return "full";
		if (pol.glass !== void 0 || pol.masonry) {
			if (this.P.materials[ctx.mat].glassKind) return pol.glass || "full";
			pol = pol.masonry || pol;
		}
		if (f.abut >= .5) return pol.abutting || "blank";
		if (f.short && pol.shortFaces && pol.shortFaces !== "same") return pol.shortFaces;
		if (f.near >= .5) return pol.near || "full";
		if (pol.primaryOnly && ctx.A <= F.primaryOnlyMaxA && !primary) return "sparse";
		return pol.open || "full";
	}
	building(it) {
		if (this.P.hanok) return cityPart("hanok").building(this, it, unit);
		const E = this.E, P = this.P, { outer, holes, clipped, A, H, minH, landuse, seed, ix, iy } = it;
		const info = {
			heightM: H,
			areaM2: A,
			landuse,
			id: it.idLo + it.idHi * 4294967296,
			props: null
		};
		let est = classifyBuilding(info, P);
		if (this.opts.classify) {
			const t = this.opts.classify(info, est);
			if (t && P.byKey[t] != null) est = {
				...est,
				type: t
			};
		}
		const ti = P.byKey[est.type] ?? 2, T = P.types[ti];
		const mat = T.mats[pick$1(T.mats.map((m) => m[1]), unit(seed, P.variantSalt))][0];
		const W = this.W, storefront = T.storefront ? T.storefront.includes(landuse) : false;
		const litOverride = T.litByLanduse && T.litByLanduse[landuse] != null ? Math.round(T.litByLanduse[landuse] * 255) : 0;
		const litBit = litOverride && litOverride === P.litLand, storeys = litOverride && !litBit ? 0 : windowRows(it.floors, P.floorsPerRow);
		const Hq = Math.min(16383, Math.round(H * 10));
		const chunk = this.chunks[Math.min(3, Math.floor(ix / E * 4)) + 4 * Math.min(3, Math.floor(iy / E * 4))];
		const ctx = {
			outer,
			holes,
			A,
			H,
			minH,
			T,
			ti,
			seed,
			chunk,
			clipped,
			landuse,
			storefront,
			merged: est.mergedLowrise,
			mat,
			item: it.item,
			ignore: it.containers || null,
			floors: storeys,
			use: it.use,
			name: it.name,
			nbhd: it.nbhd,
			raw: it.raw
		};
		const obb = outer.length <= 400 ? orientedBox(outer) : null;
		ctx.slab = obb && obb.hh > 0 && obb.hw / obb.hh >= P.faces.slab ? {
			ux: obb.ux,
			uy: obb.uy
		} : null;
		ctx.roofSlot = this.roofSlotOf(ctx);
		const art = T.articulation;
		let crown = 0, crownInsets = null;
		if (art && !clipped && !holes.length && H >= num$1(art.minHeightM, 60)) {
			const r = unit(seed, 6), w = art.crownWeights || {
				flatBand: .5,
				insetCap: .3,
				steppedCap: .2
			};
			crown = r < num$1(w.flatBand, .5) ? 1 : r < num$1(w.flatBand, .5) + num$1(w.insetCap, .3) ? 2 : 3;
			const d = Math.min(1.2, num$1(art.maxInsetM, 1.2)) / this.mPerUnit;
			if (crown === 2) {
				const i1 = insetRing(outer, d) || insetRing(outer, d * .6);
				if (i1) crownInsets = [i1];
				else crown = 1;
			} else if (crown === 3) {
				const i1 = insetRing(outer, d * .5), i2 = i1 && insetRing(i1, d * .5);
				if (i2) crownInsets = [i1, i2];
				else crown = 1;
			}
		}
		let cwQ = 15;
		if (art && H >= num$1(art.minHeightM, 60)) {
			const corner = realCorners(outer), n = outer.length / 2;
			let per = 0, nc = 0;
			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n;
				per += Math.hypot(outer[j * 2] - outer[i * 2], outer[j * 2 + 1] - outer[i * 2 + 1]);
				if (corner[i]) nc++;
			}
			per *= this.mPerUnit;
			const arr = (v, d) => {
				const a = (Array.isArray(v) ? v : [v]).map((x) => num$1(x, NaN)).filter(Number.isFinite);
				return a.length ? a : [d];
			};
			const beLo = Math.min(...arr(art.beltEveryFloors, 6)), bhHi = Math.max(...arr(art.beltHeightM, .55)), cwHi = Math.max(...arr(art.cornerWidthM, .65));
			const budget = num$1(art.maxAccentFacadeAreaRatio, 1) - bhHi / (Math.max(1, beLo) * T.floorM), use = nc * cwHi / Math.max(per, 1);
			cwQ = Math.round(Math.max(0, Math.min(1, budget / Math.max(use, 1e-6))) * 15);
		}
		const th = this.throughLevel(it);
		ctx.th = th && th.segs ? {
			segs: th.segs,
			half: P.through.portalHalf,
			near: P.through.near / this.mPerUnit,
			rq: Math.max(0, Math.min(63, Math.round((th.railM - RAIL_Q.base) / RAIL_Q.step)))
		} : null;
		W.b = [
			seed & 255,
			seed >>> 8 & 255,
			ti | crown << 3 | (T.famFacade ? 32 : 0),
			(est.mergedLowrise ? FLAG$1.MERGED : 0) | (storefront ? FLAG$1.STOREFRONT : 0) | cwQ << 4
		];
		W.m = storeys ? [
			mat,
			storeys,
			Hq & 255,
			Hq >>> 8 | 128 | (litBit ? 64 : 0)
		] : [
			mat,
			litOverride,
			Hq & 255,
			Hq >>> 8
		];
		W.keepLow = it.unknownH ? 64 : 0;
		this.count++;
		chunk.n++;
		if (P.race && cityPart("race").building(this, ctx, unit)) return;
		if (P.nation && cityPart("nation").building(this, ctx, unit)) return;
		if (this.gable(ctx)) return;
		if (P.pack.village) {
			this.villageHip(ctx);
			return;
		}
		if (crownInsets) {
			const tz = art.topZoneHeightRatio || [.06, .1], r0 = num$1(tz[0], .06), r1 = num$1(tz[1], .1);
			this.crown(ctx, crownInsets, Math.min(H * (r0 + (r1 - r0) * ((seed & 65535) % 5) / 4), num$1(art.maxTopZoneHeightM, 4.5)));
			return;
		}
		if (!art && this.setback(ctx)) return;
		this.wallsOf(ctx, outer, minH, H, true);
		for (const h of holes) this.wallsOf(ctx, h, minH, H, false);
		this.flatRoof(ctx, outer, holes, H, true);
		this.cutWalls(ctx);
		this.plant(ctx);
		this.awning(ctx);
		this.signs(ctx);
	}
	throughLevel(it) {
		const TH = this.through;
		if (!TH) return 0;
		const hit = (list) => {
			if (!list.length) return 0;
			let segs = null;
			for (const e of list) {
				const s = this.pathSegs(e);
				if (s) segs = segs ? segs.concat(s) : s;
			}
			return {
				railM: num$1(list[0].railM, this.P.through.railM),
				segs
			};
		};
		const byRing = TH.byRing || null, byId = TH.byId || TH;
		if (!it.idLo && !it.idHi) {
			const ring = it.raw || it.outer, holes = it.raw ? it.rawHoles : it.holes;
			return hit((this.throughHere ??= this.throughInTile(byId, byRing)).filter((h) => pointInPolygon(h.x, h.y, ring, holes)).map((h) => h.entry));
		}
		if (byRing && byRing.size) {
			const a = byRing.get(`${this.src.z}/${this.src.x}/${this.src.y}/${it.fi}/${it.ri}`);
			if (a) return hit(Array.isArray(a) ? a : [a]);
		}
		const list = byId && byId.size ? byId.get(it.idLo + it.idHi * 4294967296) : null;
		if (!list) return 0;
		const n = 2 ** this.src.z, E = this.E, ring = it.raw || it.outer, inside = [], near = [];
		for (const e of list) {
			const x = ((e.lng / 360 + .5) * n - this.src.x) * E, y = ((.5 - Math.log(Math.tan(Math.PI / 4 + e.lat * RAD / 2)) / (2 * Math.PI)) * n - this.src.y) * E;
			if (pointInPolygon(x, y, ring, [])) inside.push(e);
			else {
				const b = bbox(ring), m = 2 / this.mPerUnit;
				if (x >= b[0] - m && x <= b[2] + m && y >= b[1] - m && y <= b[3] + m) near.push(e);
			}
		}
		return hit(inside.length ? inside : near);
	}
	throughInTile(byId, byRing) {
		const n = 2 ** this.src.z, E = this.E, seen = /* @__PURE__ */ new Set(), out = [];
		const add = (entry) => {
			if (seen.has(entry)) return;
			seen.add(entry);
			const x = ((entry.lng / 360 + .5) * n - this.src.x) * E, y = ((.5 - Math.log(Math.tan(Math.PI / 4 + entry.lat * RAD / 2)) / (2 * Math.PI)) * n - this.src.y) * E;
			if (x > -E * .1 && x < E * 1.1 && y > -E * .1 && y < E * 1.1) out.push({
				x,
				y,
				entry
			});
		};
		for (const list of byId?.values() ?? []) for (const entry of list) add(entry);
		for (const value of byRing?.values() ?? []) for (const entry of Array.isArray(value) ? value : [value]) add(entry);
		return out;
	}
	pathSegs(e) {
		const p = e.path;
		if (!Array.isArray(p) || p.length < 2) return null;
		const n = 2 ** this.src.z, E = this.E, out = [];
		let px = 0, py = 0;
		for (let i = 0; i < p.length; i++) {
			const x = ((+p[i][0] / 360 + .5) * n - this.src.x) * E, y = ((.5 - Math.log(Math.tan(Math.PI / 4 + +p[i][1] * RAD / 2)) / (2 * Math.PI)) * n - this.src.y) * E;
			if (i) out.push(px, py, x, y);
			px = x;
			py = y;
		}
		return out.length ? out : null;
	}
	cutEdge(ax, ay, bx, by) {
		const E = this.E;
		return ax === bx && (ax <= 0 || ax >= E) || ay === by && (ay <= 0 || ay >= E);
	}
	wallsOf(ctx, ring, z0, z1, isOuter, solid = false) {
		const W = this.W, E = this.E, u = this.unit, mpu = this.mPerUnit, T = ctx.T, ch = ctx.chunk, n = ring.length / 2, corner = realCorners(ring), F = this.P.faces;
		const mat = this.P.materials[ctx.mat], bayM = T.famFacade && mat.bayEff ? mat.bayEff : T.bayEff;
		const faces = new Array(n);
		let prim = -1, primScore = -1;
		if (!solid) for (let i = 0; i < n; i++) {
			const j = (i + 1) % n, ax = ring[i * 2], ay = ring[i * 2 + 1], bx = ring[j * 2], by = ring[j * 2 + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
			if (l < 1e-6 || this.cutEdge(ax, ay, bx, by)) continue;
			const f = this.faceOpen(ctx.item, ax, ay, bx, by, dy / l, -dx / l, ctx.ignore);
			f.short = ctx.slab ? Math.abs((dx * ctx.slab.ux + dy * ctx.slab.uy) / l) < .7071 : false;
			faces[i] = f;
			const score = (f.abut >= .5 ? 0 : f.near >= .5 ? 1 : 2) * 1e4 + l * mpu;
			if (score > primScore) {
				primScore = score;
				prim = i;
			}
		}
		W.kind = KIND.WALL;
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n, ax = ring[i * 2], ay = ring[i * 2 + 1], bx = ring[j * 2], by = ring[j * 2 + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
			if (l < 1e-6) continue;
			const len = l * mpu, nx = dy / l, ny = -dx / l;
			const aEdge = ax <= 0 || ax >= E || ay <= 0 || ay >= E, bEdge = bx <= 0 || bx >= E || by <= 0 || by >= E;
			if (aEdge && bEdge && this.cutEdge(ax, ay, bx, by)) {
				if (!solid) (ctx.cuts ||= []).push(ax, ay, bx, by, z0);
				continue;
			}
			const absU0 = aEdge || bEdge;
			let bays = solid ? 0 : Math.max(1, Math.round(len / bayM));
			if (len < bayM * .55) bays = 0;
			const dens = faces[i] ? this.faceDensity(ctx, faces[i], i === prim) : "full";
			let cls = 0;
			if (dens === "blank") bays = 0;
			else if (bays > 0 && len < F.minFace) {
				bays = (dens !== "sparse" || i === prim) && len >= bayM * .8 ? 1 : 0;
				cls = 2;
			} else if (dens === "sparse") cls = 1;
			else if (dens === "single") cls = 2;
			let pieces = null;
			if (ctx.th) {
				const G = ctx.th.segs, hw = ctx.th.half / len;
				let lo = 2, hi = -1;
				for (let s = 0; s < G.length; s += 4) {
					const t = segX(ax, ay, bx, by, G[s], G[s + 1], G[s + 2], G[s + 3]);
					if (t >= 0) {
						lo = Math.min(lo, t - hw);
						hi = Math.max(hi, t + hw);
					}
				}
				if (ctx.th.near > 0) {
					const k = Math.max(2, Math.min(24, Math.ceil(len / 2))), ex = dx / l, ey = dy / l;
					for (let q = 0; q <= k; q++) {
						const t = q / k, r = pathNear(ax + dx * t, ay + dy * t, G);
						if (r.d <= ctx.th.near && Math.abs(r.ux * ex + r.uy * ey) >= .7) {
							lo = Math.min(lo, t - .5 / k);
							hi = Math.max(hi, t + .5 / k);
						}
					}
				}
				if (hi > lo) {
					const t0 = Math.max(0, lo), t1 = Math.min(1, hi);
					if (t0 <= .02 && t1 >= .98) pieces = [[
						0,
						1,
						true
					]];
					else {
						pieces = [];
						if (t0 > .02) pieces.push([
							0,
							t0,
							false
						]);
						pieces.push([
							t0,
							t1,
							true
						]);
						if (t1 < .98) pieces.push([
							t1,
							1,
							false
						]);
					}
				}
			}
			const split = !!pieces && pieces.length > 1, absU = absU0 || !!pieces;
			const flags = W.b[3], bz = W.b[2];
			W.b[3] = flags & ~(FLAG$1.ABS_U | FLAG$1.NO_AO) | (absU ? FLAG$1.ABS_U | FLAG$1.NO_AO : 0);
			let U0 = 0;
			if (absU) {
				const ex = dx / l, ey = dy / l, wx = this.wox + ax * u * S, wy = this.woy + ay * u * S;
				U0 = wx * ex + wy * ey;
			}
			W.normal(nx, ny, 0);
			const cornerBits = (corner[i] ? 64 : 0) | (corner[j] ? 128 : 0), eseed = mix32(ctx.seed, i, 3) & 15;
			for (const [t0, t1, hall] of pieces || [[
				0,
				1,
				false
			]]) {
				const pl = len * (t1 - t0);
				if (pl < .02) continue;
				const pb = split ? bays > 0 ? Math.max(1, Math.round(pl / bayM)) : 0 : bays, lq = Math.min(65535, Math.round(pl * 20));
				W.kind = hall ? KIND.HALL : KIND.WALL;
				if (pieces) {
					const rq = hall ? ctx.th.rq : 0;
					W.b[2] = bz & 63 | rq >> 4 << 6;
					W.b[3] = W.b[3] & 15 | (rq & 15) << 4;
				}
				W.w = [
					Math.min(255, pb),
					lq & 255,
					lq >>> 8,
					eseed | cls << 4 | (t0 <= 0 ? cornerBits & 64 : 0) | (t1 >= 1 ? cornerBits & 128 : 0)
				];
				const u0 = absU ? U0 + len * t0 : 0, u1 = absU ? U0 + len * t1 : pl;
				const X0 = (ax + dx * t0) * u, Y0 = (ay + dy * t0) * u, X1 = (ax + dx * t1) * u, Y1 = (ay + dy * t1) * u;
				const a0 = W.v(X0, Y0, z0, u0), b0 = W.v(X1, Y1, z0, u1), b1 = W.v(X1, Y1, z1, u1), a1 = W.v(X0, Y0, z1, u0);
				ch.walls.push(a0, b0, b1, a0, b1, a1);
				this.extend(ch, X0, Y0, X1, Y1, z1);
			}
			W.kind = KIND.WALL;
			W.b[3] = flags;
			W.b[2] = bz;
		}
	}
	cutWalls(ctx) {
		const c = ctx.cuts;
		if (!c) return;
		const W = this.W, u = this.unit, ch = ctx.chunk, top = ctx.roofZ ?? ctx.H;
		W.kind = KIND.WALL;
		W.w = [
			0,
			0,
			0,
			0
		];
		const flags = W.b[3];
		W.b[3] = flags | FLAG$1.NO_AO;
		for (let i = 0; i < c.length; i += 5) {
			const ax = c[i], ay = c[i + 1], bx = c[i + 2], by = c[i + 3], z0 = c[i + 4], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
			if (l < 1e-6) continue;
			W.normal(dy / l, -dx / l, 0);
			const a0 = W.v(ax * u, ay * u, z0, 0), b0 = W.v(bx * u, by * u, z0, 0), b1 = W.v(bx * u, by * u, top, 0), a1 = W.v(ax * u, ay * u, top, 0);
			ch.walls.push(a0, b0, b1, a0, b1, a1);
		}
		W.b[3] = flags;
		ctx.cuts = null;
	}
	addInst(ch, kind, rec, far, x0, y0, x1, y1, z) {
		(far ? ch.instFar : ch.inst)[kind].push(rec);
		(far ? ch.reachFar : ch.reach)[kind].push(x0, y0, x1, y1, z);
		this.extend(ch, x0, y0, x1, y1, z);
	}
	extend(ch, x0, y0, x1, y1, z) {
		if (x0 < ch.x0) ch.x0 = x0;
		if (x0 > ch.x1) ch.x1 = x0;
		if (x1 < ch.x0) ch.x0 = x1;
		if (x1 > ch.x1) ch.x1 = x1;
		if (y0 < ch.y0) ch.y0 = y0;
		if (y0 > ch.y1) ch.y1 = y0;
		if (y1 < ch.y0) ch.y0 = y1;
		if (y1 > ch.y1) ch.y1 = y1;
		if (z > ch.zmax) ch.zmax = z;
		if (z > this.zmax) this.zmax = z;
	}
	cap(list, outer, holes, z, kind, colourPick, axisAngle) {
		const tris = triangulate(outer, holes);
		if (tris.length) this.capWith(list, outer, holes, tris, z, kind, colourPick, axisAngle);
	}
	capWith(list, outer, holes, tris, z, kind, colourPick, axisAngle) {
		const W = this.W, u = this.unit, data = holes.length ? outer.concat(...holes) : outer, base = W.n;
		W.kind = kind;
		W.normal(0, 0, 1);
		W.w = [
			0,
			0,
			0,
			0
		];
		const m0 = W.m[0];
		W.m[0] = colourPick;
		for (let i = 0; i < data.length; i += 2) W.v(data[i] * u, data[i + 1] * u, z, axisAngle);
		W.m[0] = m0;
		for (let t = 0; t < tris.length; t += 3) {
			const a = tris[t], b = tris[t + 1], c = tris[t + 2];
			if ((data[b * 2] - data[a * 2]) * (data[c * 2 + 1] - data[a * 2 + 1]) - (data[b * 2 + 1] - data[a * 2 + 1]) * (data[c * 2] - data[a * 2]) > 0) list.push(base + a, base + b, base + c);
			else list.push(base + a, base + c, base + b);
		}
	}
	strip(list, a, b, z, kind, skip) {
		const W = this.W, u = this.unit, n = a.length / 2;
		if (b.length !== a.length) return;
		W.kind = kind;
		W.normal(0, 0, 1);
		W.w = [
			0,
			0,
			0,
			0
		];
		const base = W.n;
		for (let i = 0; i < n; i++) {
			W.v(a[i * 2] * u, a[i * 2 + 1] * u, z, 0);
			W.v(b[i * 2] * u, b[i * 2 + 1] * u, z, 0);
		}
		for (let i = 0; i < n; i++) {
			if (skip && skip[i]) continue;
			const j = (i + 1) % n, o0 = base + i * 2, o1 = base + j * 2, i0 = o0 + 1, i1 = o1 + 1;
			if ((a[j * 2] - a[i * 2]) * (b[j * 2 + 1] - a[i * 2 + 1]) - (a[j * 2 + 1] - a[i * 2 + 1]) * (b[j * 2] - a[i * 2]) > 0) list.push(o0, o1, i1, o0, i1, i0);
			else list.push(o0, i1, o1, o0, i0, i1);
		}
	}
	roofSlotOf(ctx) {
		const P = this.P, T = ctx.T, m = P.materials[ctx.mat];
		for (const step of P.roofPriorityByType[T.key] || P.roofPriority) if (step === "waterproof-subset") {
			if (ctx.H <= P.waterproof.maxH && unit(ctx.seed, 5) < P.waterproof.p) return P.waterSlot;
		} else if (step === "type-roof-variants") {
			if (T.roofVariants) return T.roofVarBase + pick$1(T.roofVariantW || [
				.25,
				.25,
				.25,
				.25
			], unit(ctx.seed, P.roofSalt));
		} else if (step === "family-roof") {
			if (m.roof) {
				const F = P.famIndex[m.family];
				return F.base + pick$1(F.weights, unit(ctx.seed, P.roofSalt));
			}
		} else if (step === "legacy-flat") return T.legacyRoofSlot;
		return T.legacyRoofSlot;
	}
	flatRoof(ctx, outer, holes, H, withParapet) {
		const P = this.P, T = ctx.T, ch = ctx.chunk, pick = ctx.roofSlot;
		const obb = outer.length <= 400 ? orientedBox(outer) : null, ang = obb ? obb.ang : 0;
		const bbx = bbox(outer);
		this.extend(ch, bbx[0] * this.unit, bbx[1] * this.unit, bbx[2] * this.unit, bbx[3] * this.unit, H);
		const tris = triangulate(outer, holes);
		if (!tris.length) {
			ctx.roofZ = H;
			return;
		}
		const lo0 = ch.lo.length;
		this.capWith(ch.lo, outer, holes, tris, H, KIND.ROOF, pick, ang);
		const p = T.parapetM, d = P.parapetT / this.mPerUnit, inset = withParapet && !this.opts.phone && p > 0 ? insetRing(outer, d) : null;
		if (!inset) {
			for (let i = lo0; i < ch.lo.length; i++) ch.hi.push(ch.lo[i]);
			ctx.roofZ = H;
			return;
		}
		const n = outer.length / 2, E = this.E, cut = new Array(n);
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			cut[i] = this.cutEdge(outer[i * 2], outer[i * 2 + 1], outer[j * 2], outer[j * 2 + 1]);
		}
		for (let i = 0; i < n; i++) if (cut[i] || cut[(i + n - 1) % n]) {
			const x = outer[i * 2], y = outer[i * 2 + 1];
			if (x <= 0 || x >= E) inset[i * 2] = x;
			if (y <= 0 || y >= E) inset[i * 2 + 1] = y;
		}
		const innerHoles = holes.map((h) => insetRing(h, d, -1) || h);
		this.capWith(ch.hi, inset, innerHoles, tris, H - p, KIND.ROOF, pick, ang);
		ctx.roofZ = H - p;
		ctx.roofRing = inset;
		ctx.roofHoles = innerHoles;
		const W = this.W, u = this.unit;
		W.kind = KIND.PARAPET;
		W.w = [
			0,
			0,
			0,
			0
		];
		const flags = W.b[3];
		W.b[3] = flags | FLAG$1.NO_AO;
		const faces = (ring, skip) => {
			const n = ring.length / 2;
			for (let i = 0; i < n; i++) {
				if (skip && skip[i]) continue;
				const j = (i + 1) % n, ax = ring[i * 2], ay = ring[i * 2 + 1], bx = ring[j * 2], by = ring[j * 2 + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
				if (l < 1e-6) continue;
				W.normal(-dy / l, dx / l, 0);
				const a0 = W.v(ax * u, ay * u, H - p, 0), b0 = W.v(bx * u, by * u, H - p, 0), b1 = W.v(bx * u, by * u, H, 0), a1 = W.v(ax * u, ay * u, H, 0);
				ch.hi.push(a0, b1, b0, a0, a1, b1);
			}
		};
		faces(inset, cut);
		for (const h of innerHoles) faces(h);
		this.strip(ch.hi, outer, inset, H, KIND.PARAPET, cut);
		holes.forEach((h, i) => {
			if (innerHoles[i] !== h) this.strip(ch.hi, h, innerHoles[i], H, KIND.PARAPET);
		});
		W.b[3] = flags;
	}
	gable(ctx) {
		const g = ctx.T.pitched;
		if (!g || ctx.clipped || ctx.merged || ctx.holes.length) return false;
		const [a0, a1] = g.areaM2 || [45, 180];
		if (ctx.H > num$1(g.maxHeightM, 9) || ctx.A < a0 || ctx.A > a1) return false;
		if (unit(ctx.seed, 2) >= num$1(g.probability, .2)) return false;
		let r = simplifyRing(ctx.outer, .35 / this.mPerUnit);
		if (r.length !== 8 && !g.boxFit) return false;
		const obb = orientedBox(r);
		if (!obb || obb.area * this.mPerUnit * this.mPerUnit > ctx.A * (g.boxFit || 1.15)) return false;
		if (r.length !== 8) r = boxRing(obb, r);
		const len = (i) => Math.hypot(r[(i + 1) % 4 * 2] - r[i * 2], r[(i + 1) % 4 * 2 + 1] - r[i * 2 + 1]);
		const longFirst = len(0) + len(2) >= len(1) + len(3), L = longFirst ? [0, 2] : [1, 3], Sh = longFirst ? [1, 3] : [0, 2];
		const H = ctx.H, village = !!this.P.pack.village, rise = village ? villageRise(H) : Math.min(num$1(g.riseMaxM, 2.2), H * num$1(g.riseHeightRatio, .2)), eave = H - rise, u = this.unit, W = this.W, ch = ctx.chunk;
		if (village && eave < ctx.minH + .5) return false;
		const pt = (i) => [r[i % 4 * 2], r[i % 4 * 2 + 1]];
		const mid = (i) => {
			const a = pt(i), b = pt(i + 1);
			return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		};
		const R0 = mid(Sh[0]), R1 = mid(Sh[1]);
		this.wallsOf(ctx, r, ctx.minH, eave, true);
		W.kind = KIND.WALL;
		W.w = [
			0,
			0,
			0,
			0
		];
		const flags = W.b[3];
		W.b[3] = flags | FLAG$1.NO_AO;
		for (const si of Sh) {
			const a = pt(si), b = pt(si + 1), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ridge = mid(si);
			W.normal(dy / l, -dx / l, 0);
			const i0 = W.v(a[0] * u, a[1] * u, eave, 0), i1 = W.v(b[0] * u, b[1] * u, eave, 0), i2 = W.v(ridge[0] * u, ridge[1] * u, H, 0);
			ch.walls.push(i0, i1, i2);
		}
		W.b[3] = flags;
		if (village) {
			const half = Math.min(len(Sh[0]), len(Sh[1])) / 2, out = Math.min(VILLAGE_EAVE_M / this.mPerUnit, half * .4), wide = insetRing(r, out, -1);
			this.villageSlopes(ctx, wide || r, null, L, eave - (wide ? rise * out / half : 0), wide ? rise * out / half : 0);
			if (H > 24 && unit(ctx.seed, 9) < .6) this.villageFlag(ctx, (R0[0] + R1[0]) / 2, (R0[1] + R1[1]) / 2, H - .5);
			return true;
		}
		W.kind = KIND.PITCHED;
		W.m[0] = pick$1(g.weights || [
			.55,
			.3,
			.15
		], unit(ctx.seed, 6));
		for (const li of L) {
			const a = pt(li), b = pt(li + 1);
			const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
			const ra = d(a, R0) < d(a, R1) ? R0 : R1, rb = ra === R0 ? R1 : R0;
			const ex = b[0] - a[0], ey = b[1] - a[1], el = Math.hypot(ex, ey) || 1, inx = -ey / el, iny = ex / el;
			const run = Math.abs((ra[0] - a[0]) * inx + (ra[1] - a[1]) * iny) * this.mPerUnit || 1;
			let nx = -inx * rise, ny = -iny * rise, nz = run;
			const nl = Math.hypot(nx, ny, nz);
			nx /= nl;
			ny /= nl;
			nz /= nl;
			W.normal(nx, ny, nz);
			const i0 = W.v(a[0] * u, a[1] * u, eave, 0), i1 = W.v(b[0] * u, b[1] * u, eave, 0), i2 = W.v(rb[0] * u, rb[1] * u, H, 0), i3 = W.v(ra[0] * u, ra[1] * u, H, 0);
			ch.walls.push(i0, i1, i2, i0, i2, i3);
		}
		W.m[0] = ctx.mat;
		const bbx = bbox(r);
		this.extend(ch, bbx[0] * u, bbx[1] * u, bbx[2] * u, bbx[3] * u, H);
		return true;
	}
	villageSlopes(ctx, low, high, edges, foot, drop) {
		const W = this.W, u = this.unit, mpu = this.mPerUnit, ch = ctx.chunk, n = low.length / 2, H = ctx.H, near = (at) => [(low[at * 2] + low[(at + 1) % n * 2]) / 2, (low[at * 2 + 1] + low[(at + 1) % n * 2 + 1]) / 2];
		W.kind = KIND.PITCHED;
		W.m[0] = pick$1(ctx.T.pitched?.weights || [
			.55,
			.3,
			.15
		], unit(ctx.seed, 6));
		W.w = [
			Math.min(255, Math.round(drop * 20)),
			0,
			0,
			0
		];
		for (const i of edges) {
			const j = (i + 1) % n, ax = low[i * 2], ay = low[i * 2 + 1], bx = low[j * 2], by = low[j * 2 + 1], ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey);
			if (l < 1e-6) continue;
			const ta = high ? [high[i * 2], high[i * 2 + 1]] : near((i + n - 1) % n), tb = high ? [high[j * 2], high[j * 2 + 1]] : near(j);
			const inx = -ey / l, iny = ex / l, run = Math.max(.05, Math.abs((ta[0] - ax) * inx + (ta[1] - ay) * iny) * mpu), rise = H - foot, nl = Math.hypot(run, rise);
			W.normal(-inx * rise / nl, -iny * rise / nl, run / nl);
			const along = (p) => ((p[0] - ax) * ex + (p[1] - ay) * ey) / l * mpu;
			const i0 = W.v(ax * u, ay * u, foot, 0), i1 = W.v(bx * u, by * u, foot, l * mpu), i2 = W.v(tb[0] * u, tb[1] * u, H, along(tb)), i3 = W.v(ta[0] * u, ta[1] * u, H, along(ta));
			ch.walls.push(i0, i1, i2, i0, i2, i3);
		}
		W.m[0] = ctx.mat;
		const box = bbox(low);
		this.extend(ch, box[0] * u, box[1] * u, box[2] * u, box[3] * u, H);
	}
	villageHip(ctx) {
		const { outer, holes, H, minH } = ctx;
		ctx.chunk;
		const E = this.E, mpu = this.mPerUnit, rise = villageRise(H), eave = Math.max(minH + .5, H - rise), n = outer.length / 2;
		this.wallsOf(ctx, outer, minH, eave, true);
		for (const hole of holes) this.wallsOf(ctx, hole, minH, H, false);
		let high = null, runM = 0;
		for (const share of holes.length ? [.25] : [
			1,
			.6,
			.3,
			.12
		]) {
			runM = Math.max(.6, rise * share);
			high = insetRing(outer, runM / mpu);
			if (high) break;
		}
		if (!high) {
			this.wallsOf(ctx, outer, eave, H, true, true);
			this.flatRoof(ctx, outer, holes, H, false);
			this.cutWalls(ctx);
			return;
		}
		const out = Math.min(VILLAGE_EAVE_M, runM * .5), wide = insetRing(outer, out / mpu, -1), low = wide || outer.slice(), drop = wide ? (H - eave) * out / runM : 0, edges = [];
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			if (!this.cutEdge(outer[i * 2], outer[i * 2 + 1], outer[j * 2], outer[j * 2 + 1])) edges.push(i);
			const x = outer[i * 2], y = outer[i * 2 + 1];
			for (const ring of [low, high]) {
				if (x <= 0 || x >= E) ring[i * 2] = x;
				if (y <= 0 || y >= E) ring[i * 2 + 1] = y;
			}
		}
		this.villageSlopes(ctx, low, high, edges, eave - drop, drop);
		this.flatRoof(ctx, high, holes, H, false);
		ctx.roofZ = eave;
		this.cutWalls(ctx);
		if (ctx.clipped || holes.length || H < 18) return;
		const { x, y, d } = deepestPoint(high, holes), roomM = d * mpu, chance = unit(ctx.seed, 9);
		if (roomM > 4 && chance < .55) this.villageTank(ctx, x, y, Math.min(3.6, roomM * .5));
		else if (chance < .8) this.villageFlag(ctx, x, y, H);
	}
	villageTank(ctx, x, y, halfM) {
		const ch = ctx.chunk, H = ctx.H, half = halfM / this.mPerUnit;
		this.box(ch, x, y, 1, 0, half * .7, half * .7, H, H + 2, KIND.EQUIP, VILLAGE_TOP.stone, ch.hi);
		this.box(ch, x, y, 1, 0, half, half, H + 2, H + 7, KIND.EQUIP, VILLAGE_TOP.wood, ch.hi);
		this.box(ch, x, y, 1, 0, half * 1.15, half * 1.15, H + 7, H + 8.6, KIND.EQUIP, VILLAGE_TOP.band, ch.hi);
	}
	villageFlag(ctx, x, y, z) {
		const ch = ctx.chunk, m = 1 / this.mPerUnit;
		this.box(ch, x, y, 1, 0, .7 * m, .7 * m, z, z + 11, KIND.EQUIP, VILLAGE_TOP.band, ch.hi);
		this.box(ch, x + 3.7 * m, y, 1, 0, 3 * m, .5 * m, z + 6, z + 11, KIND.EQUIP, unit(ctx.seed, 11) < .5 ? VILLAGE_TOP.flagRed : VILLAGE_TOP.flagBlue, ch.hi);
	}
	setback(ctx) {
		const s = ctx.T.setback;
		if (!s || ctx.clipped || ctx.holes.length) return false;
		if (ctx.H < num$1(s.minHeightM, 80) || ctx.A < num$1(s.minAreaM2, 600) || unit(ctx.seed, 4) >= num$1(s.probability, .35)) return false;
		const inset = insetRing(ctx.outer, num$1(s.maxInsetM, 1.5) / this.mPerUnit) || insetRing(ctx.outer, 1 / this.mPerUnit);
		if (!inset) return false;
		const H = ctx.H, zs = H * (1 - num$1(s.topHeightRatio, .15)), ch = ctx.chunk;
		this.wallsOf(ctx, ctx.outer, ctx.minH, zs, true);
		this.cap(ch.lo, ctx.outer, [inset], zs, KIND.ROOF, ctx.roofSlot, 0);
		this.cap(ch.hi, ctx.outer, [inset], zs, KIND.ROOF, ctx.roofSlot, 0);
		this.wallsOf(ctx, inset, zs, H, true);
		this.flatRoof(ctx, inset, [], H, true);
		this.plant({
			...ctx,
			outer: inset,
			A: area(inset) * this.mPerUnit * this.mPerUnit
		});
		return true;
	}
	crown(ctx, insets, topH) {
		const H = ctx.H, ch = ctx.chunk, zs = H - topH, steps = insets.length, rs = ctx.roofSlot;
		let ring = ctx.outer, z = ctx.minH;
		for (let i = 0; i < steps; i++) {
			const zt = zs + topH * i / steps, inner = insets[i];
			this.wallsOf(ctx, ring, z, zt, true);
			this.cap(ch.lo, ring, [inner], zt, KIND.ROOF, rs, 0);
			this.cap(ch.hi, ring, [inner], zt, KIND.ROOF, rs, 0);
			ring = inner;
			z = zt;
		}
		this.wallsOf(ctx, ring, z, H, true);
		this.flatRoof(ctx, ring, [], H, true);
		this.plant({
			...ctx,
			outer: ring,
			A: area(ring) * this.mPerUnit * this.mPerUnit
		});
	}
	box(ch, cx, cy, ux, uy, hx, hy, z0, z1, kind, colourPick, list) {
		const W = this.W, u = this.unit, vx = -uy, vy = ux;
		W.kind = kind;
		W.w = [
			0,
			0,
			0,
			0
		];
		const m0 = W.m[0];
		W.m[0] = colourPick;
		const flags = W.b[3];
		W.b[3] = flags | FLAG$1.NO_AO;
		const c = (i, j) => [(cx + ux * hx * i + vx * hy * j) * u, (cy + uy * hx * i + vy * hy * j) * u];
		const side = (p, q, nx, ny) => {
			W.normal(nx, ny, 0);
			const a0 = W.v(p[0], p[1], z0, z0), b0 = W.v(q[0], q[1], z0, z0), b1 = W.v(q[0], q[1], z1, z0), a1 = W.v(p[0], p[1], z1, z0);
			list.push(a0, b0, b1, a0, b1, a1);
		};
		const p00 = c(-1, -1), p10 = c(1, -1), p11 = c(1, 1), p01 = c(-1, 1);
		side(p00, p10, -vx, -vy);
		side(p10, p11, ux, uy);
		side(p11, p01, vx, vy);
		side(p01, p00, -ux, -uy);
		W.normal(0, 0, 1);
		const t0 = W.v(p00[0], p00[1], z1, z0), t1 = W.v(p10[0], p10[1], z1, z0), t2 = W.v(p11[0], p11[1], z1, z0), t3 = W.v(p01[0], p01[1], z1, z0);
		if ((p10[0] - p00[0]) * (p11[1] - p00[1]) - (p10[1] - p00[1]) * (p11[0] - p00[0]) > 0) list.push(t0, t1, t2, t0, t2, t3);
		else list.push(t0, t2, t1, t0, t3, t2);
		W.m[0] = m0;
		W.b[3] = flags;
		for (const p of [
			p00,
			p10,
			p11,
			p01
		]) this.extend(ch, p[0], p[1], p[0], p[1], z1);
	}
	plant(ctx) {
		const P = this.P, eq = P.equip, ch = ctx.chunk, z = ctx.roofZ ?? ctx.H, mpu = this.mPerUnit;
		this.unit;
		const outer = ctx.roofRing || ctx.outer, holes = ctx.roofHoles || ctx.holes;
		if (ctx.merged) {
			if (ctx.A < 400) return;
			const bb = bbox(outer), step = 16 / mpu, want = Math.min(10, Math.floor(ctx.A / 350));
			let placed = 0;
			const sx = unit(ctx.seed, 7) * step, sy = unit(ctx.seed, 8) * step, cands = [];
			for (let x = bb[0] + sx; x < bb[2]; x += step) for (let y = bb[1] + sy; y < bb[3]; y += step) if (pointInPolygon(x, y, outer, holes) && edgeDistance(x, y, [outer, ...holes]) * mpu > 1.6) cands.push([x, y]);
			for (let i = 0; i < cands.length && placed < want; i++) {
				if (unit(ctx.seed, 20 + i) > .6) continue;
				const [x, y] = cands[i], a = unit(ctx.seed, 40 + i) * Math.PI;
				this.box(ch, x, y, Math.cos(a), Math.sin(a), .8 / mpu, .5 / mpu, z, z + .9, KIND.EQUIP, 0, ch.hi);
				placed++;
			}
			return;
		}
		if (ctx.H < eq.minH || ctx.A < eq.minA) return;
		const deep = deepestPoint(outer, holes, 8);
		if (!(deep.d > 0)) return;
		const clear = deep.d * mpu - P.edgeClear;
		if (clear < 1.2) return;
		const obb = outer.length <= 400 ? orientedBox(outer) : null, ux = obb ? obb.ux : 1, uy = obb ? obb.uy : 0;
		const pa = ctx.A * (eq.penthouseArea[0] + (eq.penthouseArea[1] - eq.penthouseArea[0]) * unit(ctx.seed, 9));
		let hx = Math.sqrt(pa * 1.3) / 2, hy = hx / 1.3;
		const halfDiag = Math.hypot(hx, hy);
		if (halfDiag > clear) {
			const k = clear / halfDiag;
			hx *= k;
			hy *= k;
		}
		if (hx < 1) return;
		this.box(ch, deep.x, deep.y, ux, uy, hx / mpu, hy / mpu, z, z + eq.penthouseH, KIND.EQUIP, 0, ch.hi);
		if (this.opts.phone) return;
		const n = eq.hvacCount[0] + Math.floor(unit(ctx.seed, 10) * (eq.hvacCount[1] - eq.hvacCount[0] + 1)), [sx, sy, sz] = eq.hvacSize;
		for (let i = 0, placed = 0; i < 6 && placed < n; i++) {
			const ang = unit(ctx.seed, 11 + i) * Math.PI * 2, dist = (hx + sx) * .5 + 1.2 + unit(ctx.seed, 30 + i) * 2.5;
			const px = deep.x + (Math.cos(ang) * ux - Math.sin(ang) * uy) * dist / mpu, py = deep.y + (Math.cos(ang) * uy + Math.sin(ang) * ux) * dist / mpu;
			if (!pointInPolygon(px, py, outer, holes) || edgeDistance(px, py, [outer, ...holes]) * mpu < P.edgeClear + Math.hypot(sx, sy) / 2) continue;
			const lx = ((px - deep.x) * ux + (py - deep.y) * uy) * mpu, ly = (-(px - deep.x) * uy + (py - deep.y) * ux) * mpu;
			if (Math.abs(lx) < hx + sx / 2 + .3 && Math.abs(ly) < hy + sy / 2 + .3) continue;
			this.box(ch, px, py, ux, uy, sx / 2 / mpu, sy / 2 / mpu, z, z + sz, KIND.EQUIP, 0, ch.hi);
			placed++;
		}
	}
	awning(ctx) {
		const a = ctx.T.awning;
		if (!a || this.opts.phone || !ctx.storefront || ctx.H < num$1(a.baseM, 3.1) + 1) return;
		if (!(a.landuse || []).includes(ctx.landuse) || unit(ctx.seed, 12) >= num$1(a.probability, .35)) return;
		const r = ctx.outer, n = r.length / 2, E = this.E, mpu = this.mPerUnit;
		let best = -1, bl = 0;
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], bx = r[j * 2], by = r[j * 2 + 1];
			if (ax <= 0 || ax >= E || ay <= 0 || ay >= E || bx <= 0 || bx >= E || by <= 0 || by >= E) continue;
			const l = Math.hypot(bx - ax, by - ay);
			if (l > bl) {
				bl = l;
				best = i;
			}
		}
		if (best < 0 || bl * mpu < 4) return;
		const j = (best + 1) % n, ax = r[best * 2], ay = r[best * 2 + 1], bx = r[j * 2], by = r[j * 2 + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), ex = dx / l, ey = dy / l, nx = ey, ny = -ex;
		const [f0, f1] = a.frontageRatio || [.5, .7], span = l * (f0 + (f1 - f0) * unit(ctx.seed, 13)), s0 = (l - span) / 2, depth = num$1(a.depthM, .8) / mpu, z0 = num$1(a.baseM, 3.1), z1 = z0 + num$1(a.heightM, .25);
		const cx = ax + ex * (s0 + span / 2) + nx * depth / 2, cy = ay + ey * (s0 + span / 2) + ny * depth / 2;
		this.box(ctx.chunk, cx, cy, ex, ey, span / 2, depth / 2, z0, z1, KIND.AWNING, pick$1(a.weights || [
			.45,
			.35,
			.2
		], unit(ctx.seed, 14)), ctx.chunk.hi);
	}
	signBox(ch, cx, cy, ux, uy, hx, hy, z0, z1, slot, axis, list) {
		const W = this.W, u = this.unit, mpu = this.mPerUnit, vx = -uy, vy = ux, m0 = W.m[0], m1 = W.m[1], flags = W.b[3];
		W.kind = KIND.SIGN;
		W.m[0] = slot;
		W.m[1] = Math.min(255, Math.round(z0 / .2));
		W.b[3] = flags | FLAG$1.NO_AO;
		const c = (i, j) => [(cx + ux * hx * i + vx * hy * j) * u, (cy + uy * hx * i + vy * hy * j) * u], hq = Math.min(255, Math.round((z1 - z0) / .05));
		const side = (p, q, nx, ny, len, text, ax = axis) => {
			const lq = Math.min(65535, Math.round(len / .05));
			W.w = [
				text ? ax : edge,
				lq & 255,
				lq >> 8,
				hq
			];
			W.normal(nx, ny, 0);
			const a0 = W.v(p[0], p[1], z0, 0), b0 = W.v(q[0], q[1], z0, len), b1 = W.v(q[0], q[1], z1, len), a1 = W.v(p[0], p[1], z1, 0);
			list.push(a0, b0, b1, a0, b1, a1);
		};
		const edge = axis === 3 ? 4 : 0;
		const L = 2 * hx * mpu, D = 2 * hy * mpu, p00 = c(-1, -1), p10 = c(1, -1), p11 = c(1, 1), p01 = c(-1, 1);
		const lite = !!this.opts.phone;
		if (axis === 5) {
			for (let s = 0; s <= 8; s++) {
				const j = -1 + 2 * s / 8, a = c(-1, j), b = c(1, j);
				side(a, b, -vx, -vy, L, true, s === 0 ? 5 : 6);
				side(b, a, vx, vy, L, true, s === 8 ? 5 : 6);
			}
			W.m[0] = m0;
			W.m[1] = m1;
			W.b[3] = flags;
			W.w = [
				0,
				0,
				0,
				0
			];
			for (const p of [
				p00,
				p10,
				p11,
				p01
			]) this.extend(ch, p[0], p[1], p[0], p[1], z1);
			return;
		}
		side(p00, p10, -vx, -vy, L, true);
		if (!lite) side(p10, p11, ux, uy, D, false);
		if (axis === 2) side(p11, p01, vx, vy, L, true);
		if (axis !== 2 && !lite) side(p01, p00, -ux, -uy, D, false);
		W.w = [
			edge,
			0,
			0,
			hq
		];
		const cz = (p10[0] - p00[0]) * (p11[1] - p00[1]) - (p10[1] - p00[1]) * (p11[0] - p00[0]);
		for (const [z, nz] of lite ? [] : [[z1, 1], [z0, -1]]) {
			W.normal(0, 0, nz);
			const t0 = W.v(p00[0], p00[1], z, 0), t1 = W.v(p10[0], p10[1], z, 0), t2 = W.v(p11[0], p11[1], z, 0), t3 = W.v(p01[0], p01[1], z, 0);
			if (cz > 0 === nz > 0) list.push(t0, t1, t2, t0, t2, t3);
			else list.push(t0, t2, t1, t0, t3, t2);
		}
		W.m[0] = m0;
		W.m[1] = m1;
		W.b[3] = flags;
		W.w = [
			0,
			0,
			0,
			0
		];
		for (const p of [
			p00,
			p10,
			p11,
			p01
		]) this.extend(ch, p[0], p[1], p[0], p[1], z1);
	}
	signs(ctx) {
		const S = this.P.signs, T = ctx.T;
		if (!S || ctx.H < num$1(S.minHeightM, 4) || ctx.H > num$1(S.maxHeightM, 32)) return;
		const school = schoolSignName(ctx.name);
		if (school) {
			this.roofSign(ctx, school);
			return;
		}
		const own = publicSignName(ctx.name);
		if (own) {
			this.nameSign(ctx, own);
			return;
		}
		if (!ctx.storefront && !(S.types || []).includes(T.key)) return;
		if (ctx.nbhd && villaName(ctx.name)) return;
		if (this.hasUse && ctx.use !== "shop") return;
		if (unit(ctx.seed, 20) >= num$1(S.probability, .8)) return;
		const r = ctx.outer, n = r.length / 2, E = this.E, mpu = this.mPerUnit, edges = [];
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], bx = r[j * 2], by = r[j * 2 + 1];
			if (ax <= 0 || ax >= E || ay <= 0 || ay >= E || bx <= 0 || bx >= E || by <= 0 || by >= E) continue;
			const l = Math.hypot(bx - ax, by - ay);
			if (l * mpu >= num$1(S.minWallM, 4)) edges.push([i, l]);
		}
		if (!edges.length) return;
		edges.sort((a, b) => b[1] - a[1]);
		const F = S.fascia || {}, U = S.upper || {}, B = S.blade || {}, wts = S.weights || [1], H = ctx.H;
		const { gEff, nUp, fM } = storeyRows(H, T.floorM, T.groundM, ctx.floors);
		let k = 0;
		const rnd = () => unit(ctx.seed, 21 + k++), col = () => pick$1(wts, rnd()), list = ctx.chunk.hi, ch = ctx.chunk;
		for (const [w, [i, l]] of edges.slice(0, num$1(S.maxWalls, 2)).entries()) {
			const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], ex = (r[j * 2] - ax) / l, ey = (r[j * 2 + 1] - ay) / l, nx = ey, ny = -ex, lm = l * mpu;
			const at = (a, out) => [ax + ex * a + nx * out, ay + ey * a + ny * out];
			let z1 = nUp ? gEff - num$1(F.belowM, .1) + num$1(F.heightM, .9) : H - .25, z0 = z1 - num$1(F.heightM, .9);
			if (z0 > 2.2) {
				const shops = Math.max(1, Math.min(num$1(F.maxShops, 3), Math.round(lm / num$1(F.shopM, 7)))), gap = num$1(F.gapM, .35) / mpu, seg = (l - gap * (shops + 1)) / shops, d = num$1(F.depthM, .22) / mpu;
				if (seg * mpu > 1.5) for (let s = 0; s < shops; s++) {
					const [cx, cy] = at(gap + seg / 2 + s * (seg + gap), d / 2);
					this.signBox(ch, cx, cy, ex, ey, seg / 2, d / 2, z0, z1, col(), 1, list);
				}
			}
			for (let f = 1; f <= (this.opts.phone || w ? 0 : Math.min(nUp, num$1(U.maxFloors, 3))); f++) {
				if (rnd() >= num$1(U.probability, .55)) continue;
				z0 = gEff + (f - 1) * fM + num$1(U.offsetM, .15);
				z1 = z0 + num$1(U.heightM, .8);
				if (z1 > H - .3) break;
				const [f0, f1] = U.frontage || [.45, .85], span = l * (f0 + (f1 - f0) * rnd()), a = (l - span) * rnd() + span / 2, d = num$1(U.depthM, .1) / mpu, [cx, cy] = at(a, d / 2);
				this.signBox(ch, cx, cy, ex, ey, span / 2, d / 2, z0, z1, col(), 1, list);
			}
			if (H >= num$1(B.minHeightM, 8) && rnd() < num$1(B.probability, .6)) {
				const [h0, h1] = B.heightM || [3, 9];
				z0 = gEff + num$1(B.baseAboveM, .6);
				z1 = Math.min(H - .4, z0 + h0 + (h1 - h0) * rnd());
				if (z1 - z0 >= 2) {
					const a = rnd() < .5 ? num$1(B.insetM, .5) / mpu : l - num$1(B.insetM, .5) / mpu, out = num$1(B.outM, 1) / mpu, [cx, cy] = at(a, out / 2 + .05 / mpu);
					this.signBox(ch, cx, cy, nx, ny, out / 2, num$1(B.widthM, .3) / 2 / mpu, z0, z1, col(), 2, list);
				}
			}
		}
	}
	ownWall(ctx) {
		const S = this.P.signs, r = ctx.clipped ? ctx.raw : ctx.outer, n = r.length / 2, E = this.E, mpu = this.mPerUnit, C = E * 5 / 256 - .5;
		let best = -1, bl = 0, bk = [];
		const onFrame = (p, q) => p <= -C && q <= -C || p >= E + C && q >= E + C;
		const before = (key, than) => {
			for (let m = 0; m < key.length; m++) if (key[m] !== than[m]) return key[m] < than[m];
			return false;
		};
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], bx = r[j * 2], by = r[j * 2 + 1];
			if (onFrame(ax, bx) || onFrame(ay, by)) continue;
			const l = Math.hypot(bx - ax, by - ay);
			if (l * mpu < num$1(S.minWallM, 4) || l < bl) continue;
			const key = [
				ax + bx,
				ay + by,
				Math.min(ax, bx),
				Math.min(ay, by)
			];
			if (l > bl || before(key, bk)) {
				best = i;
				bl = l;
				bk = key;
			}
		}
		if (best < 0) return null;
		const mx = (r[best * 2] + r[(best + 1) % n * 2]) / 2, my = (r[best * 2 + 1] + r[(best + 1) % n * 2 + 1]) / 2;
		if (mx < 0 || mx >= E || my < 0 || my >= E) return null;
		return {
			r,
			n,
			i: best,
			l: bl
		};
	}
	nameSign(ctx, name) {
		const S = this.P.signs, mpu = this.mPerUnit, wall = this.ownWall(ctx);
		if (!wall) return;
		const { r, n } = wall;
		let k = this.names.indexOf(name);
		if (k < 0) {
			if (this.names.length >= 31) return;
			k = this.names.push(name) - 1;
		}
		const F = S.fascia || {}, H = ctx.H, { gEff, nUp } = storeyRows(H, ctx.T.floorM, ctx.T.groundM, ctx.floors);
		const z1 = nUp ? gEff - num$1(F.belowM, .1) + num$1(F.heightM, .9) : H - .25, z0 = z1 - num$1(F.heightM, .9);
		if (z0 <= 2.2) return;
		const { i, l } = wall, j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], ex = (r[j * 2] - ax) / l, ey = (r[j * 2 + 1] - ay) / l, nx = ey, ny = -ex;
		const mark = PUBLIC_MARK_PX[publicKind(name)] / 32;
		const span = Math.min(l - 2 * num$1(F.gapM, .35) / mpu, (1.2 + .75 * ([...name].length + mark)) / mpu), d = num$1(F.depthM, .22) / mpu, a = l / 2;
		this.signBox(ctx.chunk, ax + ex * a + nx * d / 2, ay + ey * a + ny * d / 2, ex, ey, span / 2, d / 2, z0, z1, 7 | k << 3, 3, ctx.chunk.hi);
	}
	schoolFront(name) {
		if (this.fronts.has(name)) return this.fronts.get(name);
		const found = this.findFront(name);
		this.fronts.set(name, found);
		return found;
	}
	findFront(name) {
		const lands = this.landuse, rings = this.schoolRings.get(name), E = this.E, big = this.schools.get(name);
		if (!lands || !lands.length || !rings || !big) return null;
		const inTile = (r) => {
			for (let i = 0; i < r.length; i++) if (r[i] < 0 || r[i] > E) return false;
			return true;
		};
		if (!rings.every((one) => inTile(one.r))) return null;
		const main = rings.map((one) => one.r).find((r) => {
			const k = this.schoolKey(r);
			return k.area === big.area && k.key[0] === big.key[0] && k.key[1] === big.key[1];
		});
		if (!main) return null;
		const [bx, by] = interiorPoint(main, []);
		let campus = null, field = null;
		for (const l of lands) if (SCHOOL_LAND.has(l.cls) && (!campus || l.area < campus.area) && pointInPolygon(bx, by, l.outer, l.holes)) campus = l;
		if (!campus) return null;
		for (const l of lands) {
			if (!FIELD_LAND.has(l.cls) || field && l.area <= field.area) continue;
			const [fx, fy] = interiorPoint(l.outer, l.holes);
			if (pointInPolygon(fx, fy, campus.outer, campus.holes)) field = l;
		}
		if (!field) return null;
		const [px, py] = interiorPoint(field.outer, field.holes), minL = SCHOOL_FRONT_MIN_M / this.mPerUnit;
		const walls = [];
		for (const { r, sign } of rings) if (sign) for (let i = 0, n = r.length / 2; i < n; i++) {
			const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], ex = r[j * 2], ey = r[j * 2 + 1], l = Math.hypot(ex - ax, ey - ay);
			if (l < minL) continue;
			const mx = (ax + ex) / 2, my = (ay + ey) / 2, tx = px - mx, ty = py - my, td = Math.hypot(tx, ty);
			if (!td || ((ey - ay) * tx - (ex - ax) * ty) / (l * td) < .5) continue;
			walls.push({
				r,
				i,
				l,
				d: pointInPolygon(mx, my, field.outer, field.holes) ? 0 : edgeDistance(mx, my, [field.outer]),
				key: [mx, my]
			});
		}
		if (!walls.length) return null;
		const near = Math.min(...walls.map((w) => w.d)) + SCHOOL_FRONT_NEAR_M / this.mPerUnit;
		let best = null, bl = 0, bk = [];
		for (const w of walls) {
			if (w.d > near) continue;
			const l = Math.round(w.l * 100) / 100;
			if (l > bl || l === bl && (w.key[0] < bk[0] || w.key[0] === bk[0] && w.key[1] < bk[1])) {
				bl = l;
				bk = w.key;
				best = {
					...this.schoolKey(w.r),
					i: w.i,
					l: w.l
				};
			}
		}
		return best;
	}
	roofSign(ctx, name) {
		const mine = this.schoolKey(ctx.raw), front = this.schoolFront(name), best = front || this.schools.get(name);
		if (!best || best.area !== mine.area || best.key[0] !== mine.key[0] || best.key[1] !== mine.key[1]) return;
		const wall = front ? {
			r: ctx.raw,
			n: ctx.raw.length / 2,
			i: front.i,
			l: front.l
		} : this.ownWall(ctx);
		if (!wall) return;
		let k = this.names.indexOf(name);
		if (k < 0) {
			if (this.names.length >= 31) return;
			k = this.names.push(name) - 1;
		}
		const { r, n, i, l } = wall, mpu = this.mPerUnit, j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], ex = (r[j * 2] - ax) / l, ey = (r[j * 2 + 1] - ay) / l, nx = ey, ny = -ex;
		const chars = [...name].length * (1 + SCHOOL_TRACKING), wallM = l * mpu, hM = Math.min(4.5, Math.max(2.4, wallM * .95 / chars)), spanM = Math.min(wallM * .96, chars * hM + .4);
		const depthM = Math.min(.6, Math.max(.3, hM * .14));
		const inset = (.6 + depthM / 2) / mpu, cx = ax + ex * l / 2 - nx * inset, cy = ay + ey * l / 2 - ny * inset, z0 = ctx.H + .6, z1 = z0 + hM, ch = ctx.chunk;
		this.signBox(ch, cx, cy, ex, ey, spanM / 2 / mpu, depthM / 2 / mpu, z0, z1, 7 | k << 3, 5, ch.hi);
		const posts = Math.max(2, Math.round(spanM / 3));
		for (let p = 0; p < posts; p++) {
			const a = (-.5 + (p + .5) / posts) * spanM / mpu;
			this.box(ch, cx + ex * a, cy + ey * a, ex, ey, .05 / mpu, .05 / mpu, ctx.H - .1, z0 + .2, KIND.EQUIP, 0, ch.hi);
		}
	}
	result(depth = true) {
		const chunks = [], idx = new Uint32Array(this.chunks.reduce((n, c) => n + (c.n ? c.lo.length + c.walls.length + c.hi.length : 0), 0)), inst = {}, at = {};
		let off = 0;
		for (const [kind, stride] of Object.entries(INST_STRIDES)) {
			let n = 0;
			for (const c of this.chunks) n += c.instFar[kind].length + c.inst[kind].length;
			inst[kind] = new Uint8Array(n * stride);
			at[kind] = 0;
		}
		for (const c of this.chunks) {
			if (!c.n) continue;
			const i0 = off;
			const cells = [], pad = CELL_PAD_M * this.mpu, box = [
				c.x0,
				c.y0,
				c.x1,
				c.y1
			], F = this.W.f;
			const order = (list) => {
				const n = list.length / 3, xy = new Float64Array(n * 2);
				for (let i = 0; i < n; i++) {
					const f = list[i * 3] * 8;
					xy[i * 2] = F[f];
					xy[i * 2 + 1] = F[f + 1];
				}
				const { slots, starts, cells: found, bySlot } = cellOrder(n, CELL_MIN, off, 3, box, xy);
				for (let i = 0; i < n; i++) {
					const slot = slots[i], cell = bySlot[slot];
					let o = off + starts[slot]++ * 3;
					for (let e = 0; e < 3; e++) {
						const v = list[i * 3 + e], f = v * 8, x = F[f], y = F[f + 1];
						idx[o++] = v;
						growCell(cell, x, y, x, y, F[f + 2]);
					}
				}
				off += list.length;
				cells.push(...padCells(found, pad));
			};
			order(c.lo);
			const iLo = off;
			order(c.walls);
			const iW = off;
			order(c.hi);
			const k = {}, kc = {};
			for (const [kind, stride] of Object.entries(INST_STRIDES)) {
				const buf = inst[kind], k0 = at[kind];
				let q = k0;
				const pack = (list, reach) => {
					const n = list.length, xy = new Float64Array(n * 2);
					for (let i = 0; i < n; i++) {
						xy[i * 2] = (reach[i * 5] + reach[i * 5 + 2]) / 2;
						xy[i * 2 + 1] = (reach[i * 5 + 1] + reach[i * 5 + 3]) / 2;
					}
					const { slots, starts, cells: found, bySlot } = cellOrder(n, CELL_MIN / 10, q, 1, box, xy);
					for (let i = 0; i < n; i++) {
						const r = list[i], slot = slots[i], o = i * 5;
						growCell(bySlot[slot], reach[o], reach[o + 1], reach[o + 2], reach[o + 3], reach[o + 4]);
						buf.set(new Uint8Array(r.buffer, r.byteOffset, stride), (q + starts[slot]++) * stride);
					}
					q += n;
					(kc[kind] ||= []).push(...padCells(found, pad));
				};
				pack(c.instFar[kind], c.reachFar[kind]);
				const kF = q;
				pack(c.inst[kind], c.reach[kind]);
				at[kind] = q;
				k[kind] = [
					k0,
					kF,
					q
				];
			}
			chunks.push({
				i0,
				iLo,
				iW,
				i1: off,
				k,
				cells,
				kc,
				x0: c.x0,
				y0: c.y0,
				x1: c.x1,
				y1: c.y1,
				zmax: c.zmax
			});
		}
		const verts = this.W.bytes().slice();
		return {
			verts,
			idx,
			vBytes: verts.byteLength,
			depth: depth ? depthMesh(verts, idx, chunks) : null,
			inst,
			chunks,
			models: packModels(this.models, this.E * this.unit, this.mpu, (t) => this.modelTops?.[t] ?? 1),
			names: this.names,
			count: this.count,
			zmax: this.zmax,
			ox: this.ox,
			oy: this.oy,
			mpu: this.mpu,
			wox: this.wox,
			woy: this.woy,
			z: this.src.z,
			x: this.src.x,
			y: this.src.y
		};
	}
};
// dist/web/city/monuments_keep_data.mjs
var MONUMENT_KEEP = {
	bukchon: {
		points: [
			4016,
			12800,
			4060,
			12705,
			3864,
			11665,
			3957,
			11806,
			3987,
			11737,
			4114,
			12894,
			4321,
			12716,
			4517,
			12806,
			5360,
			12800,
			5262,
			12776,
			5381,
			12699,
			4169,
			12716,
			4140,
			12140,
			4460,
			12564,
			4567,
			12084,
			4261,
			11987,
			4046,
			11655,
			4087,
			11580,
			4107,
			11706,
			4307,
			11668,
			4347,
			11577,
			4391,
			11950,
			4645,
			11942,
			4400,
			11699,
			4650,
			11807,
			4853,
			12664,
			4715,
			12497,
			4730,
			12247,
			5330,
			12477,
			5231,
			12269,
			5205,
			12150,
			5240,
			12084,
			5295,
			12022,
			5278,
			11892,
			5217,
			11825,
			5339,
			11841,
			5367,
			11626,
			3928,
			11596,
			3999,
			11537,
			4052,
			11494,
			4130,
			11454,
			4078,
			11377,
			3908,
			10993,
			4093,
			10743,
			3928,
			10556,
			3956,
			10743,
			4018,
			10634,
			4015,
			10520,
			4080,
			10453,
			4054,
			10302,
			3938,
			10064,
			3987,
			10169,
			4076,
			10086,
			3901,
			9765,
			3998,
			9505,
			4206,
			11604,
			4131,
			11519,
			4239,
			11523,
			4210,
			11380,
			4397,
			11489,
			4320,
			11472,
			4541,
			11331,
			4533,
			11032,
			4210,
			10793,
			4456,
			10602,
			4606,
			10836,
			4754,
			10626,
			4870,
			11546,
			4778,
			11282,
			4903,
			11362,
			4905,
			11240,
			4870,
			11134,
			5222,
			11325,
			5243,
			11496,
			5572,
			11654,
			5417,
			11486,
			5277,
			11209,
			5293,
			11096,
			5251,
			10900,
			5437,
			10844,
			5254,
			10771,
			5283,
			10666,
			4262,
			10224,
			4133,
			10201,
			4224,
			10099,
			4389,
			10212,
			4515,
			10396,
			4603,
			9997,
			4337,
			9847,
			4147,
			9545,
			4204,
			9482,
			4359,
			9474,
			4438,
			9439,
			4609,
			9850,
			4527,
			9672,
			4734,
			9530,
			4749,
			10354,
			4780,
			10052,
			5210,
			10389,
			5370,
			10329,
			5177,
			10178,
			4732,
			9847,
			4875,
			9847,
			4863,
			9722,
			4848,
			9522,
			5513,
			9949,
			5397,
			12950,
			6176,
			12728,
			6512,
			12991,
			6572,
			12702,
			6779,
			12840,
			5634,
			12765,
			5860,
			12631,
			5623,
			12316,
			5659,
			12239,
			5968,
			12503,
			6222,
			12588,
			5507,
			11928,
			5659,
			12005,
			5918,
			11775,
			5869,
			12018,
			5901,
			11878,
			6268,
			12053,
			6023,
			11620,
			6287,
			12651,
			6658,
			12587,
			6563,
			12464,
			6685,
			12452,
			6669,
			12315,
			6778,
			12421,
			6267,
			12173,
			6142,
			11825,
			6195,
			11755,
			6437,
			11887,
			6538,
			12111,
			6689,
			12107,
			6580,
			12017,
			6716,
			11965,
			6583,
			11873,
			6691,
			11863,
			6671,
			11752,
			6496,
			11564,
			6661,
			11580,
			6933,
			12845,
			6997,
			12973,
			7319,
			12988,
			7428,
			13011,
			7365,
			12908,
			7882,
			13009,
			7693,
			12990,
			7812,
			12993,
			7766,
			12882,
			7846,
			12864,
			7990,
			12982,
			8063,
			12989,
			8061,
			12876,
			7943,
			12865,
			7933,
			12739,
			8230,
			12962,
			8049,
			12718,
			8249,
			12661,
			6913,
			12547,
			7011,
			12629,
			6927,
			12344,
			6982,
			12168,
			7089,
			12188,
			7522,
			12533,
			7190,
			12206,
			7169,
			12128,
			7310,
			12197,
			7482,
			12071,
			6901,
			12075,
			6997,
			12052,
			6914,
			11892,
			6927,
			11806,
			6871,
			11632,
			7307,
			11657,
			7325,
			11577,
			7780,
			12475,
			8007,
			12254,
			8069,
			12614,
			5549,
			11353,
			5443,
			11196,
			5986,
			11358,
			5613,
			11066,
			5736,
			10866,
			5495,
			10673,
			5728,
			10665,
			5988,
			10663,
			6305,
			11576,
			6492,
			11070,
			6675,
			11109,
			6837,
			11215,
			6204,
			10910,
			6645,
			10848,
			6625,
			11006,
			6603,
			10786,
			6719,
			10766,
			6453,
			10680,
			6624,
			10564,
			5884,
			10371,
			6006,
			10444,
			5804,
			10194,
			5956,
			10048,
			6218,
			9934,
			6171,
			10473,
			6171,
			10307,
			6367,
			10227,
			6402,
			10284,
			6297,
			10016,
			6540,
			10047,
			6505,
			10403,
			6695,
			10321,
			6642,
			10476,
			6643,
			10179,
			6441,
			9469,
			6608,
			9871,
			6597,
			9773,
			6806,
			9721,
			6617,
			9601,
			6610,
			9692,
			6838,
			9509,
			6977,
			11290,
			7099,
			11411,
			7363,
			11256,
			7202,
			11202,
			7524,
			11278,
			6836,
			10979,
			6949,
			10839,
			6842,
			10682,
			6852,
			10566,
			7099,
			10574,
			7114,
			10703,
			7111,
			10491,
			8193,
			11409,
			8223,
			11309,
			6870,
			10368,
			6885,
			10151,
			6842,
			9947,
			7338,
			10420,
			7287,
			10361,
			7094,
			10111,
			7249,
			10092,
			6829,
			9832,
			6982,
			9824,
			7113,
			9942,
			6981,
			9711,
			7110,
			9834,
			7225,
			9816,
			6838,
			9585,
			6982,
			9557,
			7118,
			9721,
			7110,
			9530,
			7257,
			9990,
			7231,
			9707,
			7351,
			9823,
			7350,
			9565,
			7476,
			9737,
			7481,
			9559,
			7508,
			10320,
			7573,
			10523,
			7659,
			10167,
			7566,
			10045,
			7737,
			9994,
			8001,
			10268,
			8027,
			9935,
			8029,
			10102,
			7477,
			9847,
			7882,
			9960,
			7605,
			9492,
			7578,
			9715,
			7823,
			9587,
			7813,
			9820,
			7978,
			9826,
			7980,
			9686,
			8125,
			9641,
			8062,
			9519,
			8348,
			12940,
			8226,
			12811,
			8496,
			12940,
			8512,
			12802,
			8655,
			12873,
			8655,
			12777,
			8632,
			12596,
			8774,
			12830,
			8389,
			12645,
			8219,
			12447,
			8282,
			12537,
			8481,
			12522,
			8526,
			12635,
			8556,
			12360,
			8365,
			12333,
			8387,
			12220,
			8465,
			12224,
			8756,
			12523,
			8699,
			12315,
			8657,
			12114,
			8606,
			12245,
			8646,
			12413,
			8352,
			12081,
			7933,
			11873,
			8442,
			12100,
			8397,
			11975,
			8518,
			11926,
			8510,
			12024,
			8405,
			11579,
			8415,
			11821,
			8575,
			11756,
			8447,
			11663,
			8740,
			12037,
			8021,
			11586,
			8419,
			11531,
			8332,
			11458,
			8335,
			11416,
			8615,
			11424,
			8459,
			11393,
			8503,
			11303,
			8265,
			11162,
			8413,
			11127,
			8443,
			10995,
			8407,
			11262,
			8502,
			11124,
			8592,
			11233,
			8627,
			11584,
			8637,
			11333,
			8284,
			11009,
			8302,
			10899,
			8440,
			10886,
			8418,
			10751,
			8538,
			10693,
			8565,
			10612,
			8652,
			10996,
			8633,
			10930,
			8639,
			10847,
			8635,
			10465,
			8205,
			10496,
			8366,
			10415,
			8271,
			10265,
			8422,
			10578,
			8281,
			10176,
			8307,
			10055,
			8417,
			10204,
			8431,
			10153,
			8598,
			10183,
			8228,
			9789,
			8299,
			9912,
			8481,
			9747,
			8545,
			9886,
			8308,
			9644,
			4043,
			9308,
			4221,
			9277,
			4486,
			9192,
			4599,
			9470,
			4850,
			9164,
			4834,
			9093,
			5876,
			9128,
			5675,
			9084,
			5670,
			9112,
			6026,
			9168,
			6235,
			9453,
			5994,
			9578,
			6203,
			9178,
			6340,
			9186,
			6615,
			9447,
			6619,
			9253,
			6843,
			9425,
			6588,
			9169,
			6840,
			9263,
			6988,
			9461,
			6989,
			9264,
			7082,
			9138,
			7220,
			9270,
			7098,
			9266,
			7229,
			9447,
			7350,
			9273,
			7483,
			9266,
			7841,
			9129,
			7881,
			9275,
			8414,
			9457,
			8427,
			9160,
			6619,
			9935,
			4055,
			9940,
			4135,
			9759,
			4928,
			11022,
			6909,
			12631,
			8130,
			11700,
			6735,
			11460,
			6440,
			9913,
			6884,
			9673,
			8268,
			9434,
			4048,
			9707,
			6598,
			9745,
			8247,
			9743,
			4253,
			8932,
			4733,
			8895,
			4775,
			8974,
			4575,
			8792,
			4915,
			8983,
			5420,
			8879,
			4967,
			8823,
			5947,
			8931,
			6016,
			8648,
			6277,
			8934,
			6529,
			8930,
			6454,
			8651,
			8436,
			8869,
			4125,
			9670,
			4344,
			8833,
			5403,
			8949,
			4869,
			9678,
			7013,
			9677,
			7142,
			9676,
			7501,
			9678,
			8247,
			8861
		],
		frames: [
			432721259,
			432721262,
			1118806960,
			1118806961,
			1119166835,
			1119166837,
			1214934037,
			1214934057,
			1225836715,
			1225836722,
			1552001955,
			1552005843
		]
	},
	myeongdong: {
		points: [
			6584,
			4211,
			6679,
			4266,
			7012,
			4163,
			6043,
			3955,
			5909,
			3708,
			6139,
			3628,
			6474,
			3953,
			6519,
			3815,
			6793,
			3677,
			6216,
			3439,
			6435,
			3521,
			6267,
			3318,
			6324,
			3220,
			6748,
			3434,
			6099,
			2792,
			6096,
			2452,
			6383,
			2776,
			6866,
			2868,
			6793,
			3163,
			6789,
			3344,
			7601,
			4144,
			7298,
			4180,
			7446,
			3727,
			7633,
			3440,
			7713,
			3214,
			7191,
			2326,
			7683,
			3092,
			7673,
			2974,
			7928,
			2712,
			7716,
			2479,
			7555,
			2172,
			7848,
			2186,
			8069,
			2401,
			8402,
			2266,
			8155,
			3185,
			8433,
			2740,
			8394,
			2464,
			6156,
			3836,
			6495,
			4003,
			6571,
			3853,
			7979,
			2701,
			7759,
			3116,
			7016,
			3885,
			6020,
			3374,
			7682,
			2334,
			8105,
			2311
		],
		frames: []
	},
	jogyesa: {
		points: [
			1442,
			3863,
			1372,
			3623,
			2152,
			3631,
			2359,
			3702,
			2736,
			3788
		],
		frames: [471351367]
	},
	seodaemun: {
		points: [
			6052,
			4969,
			5337,
			4024,
			6439,
			4563,
			6670,
			4637,
			7015,
			4703,
			6822,
			3714,
			7062,
			4535,
			6734,
			4602
		],
		frames: [196064789]
	},
	heonin: {
		points: [12362, 4368],
		frames: []
	}
};
// dist/web/city/watercolor_skin.mjs
var WATERCOLOR_GLSL = PEN_LINES_GLSL + `
float wcCell(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(hash(vec3(i,7.0)),hash(vec3(i+vec2(1.0,0.0),7.0)),f.x),mix(hash(vec3(i+vec2(0.0,1.0),7.0)),hash(vec3(i+vec2(1.0,1.0),7.0)),f.x),f.y);}
#ifdef WC_LINES
${PAPER_GLSL}
// 펜으로 그린 건물: 면은 빈 종이, 명암은 빗금(더 어두운 면은 겹빗금), 모서리 · 처마 · 발치는 굵고 강약 있는 선, 창 · 층은 가는 선
flat in float v_back;   // 1 = 등진 벽의 윗변 띠(정점 셰이더가 접은 것): 통째로 펜 선
vec3 watercolor(vec3 col,int kind,float H,float seed,bool night){
  bool wall=kind==0||kind==2;vec3 c=toSrgb(col),n=normalize(v_n);
  vec3 paper=night?vec3(0.150,0.165,0.195):vec3(0.995,0.992,0.982),ink=night?vec3(0.86,0.88,0.90):vec3(0.085,0.085,0.105);
  if(v_back>0.5)return pow(mix(paper,ink,night?0.62:0.94),vec3(2.2));
  vec2 p=(wall?vec2(v_u,v_z):v_wm)+seed*3.7;
  float metre=wall?max(fwidth(v_u),fwidth(v_z)):max(fwidth(v_wm.x),fwidth(v_wm.y)),tone=dot(c,vec3(0.3,0.59,0.11)),jump=fwidth(tone);
  bool lamp=night&&tone>0.45;   // 밤에 켜진 창은 색을 남긴다
  c=lamp?c:mix(paper,c,WC_TINT);
  float line=0.0,shake=(wcCell(p*0.6+31.0)-0.5)*1.5*(1.0-smoothstep(0.35,1.1,metre));
  if(kind==0){
    float len=(v_wall.y+v_wall.z*256.0)*0.05,w=mod(floor(v_wall.w/64.0),2.0);bool absU=(int(v_bld.w+0.5)&1)!=0,sharpL=w>0.5,sharpR=v_wall.w>=128.0;   // 타일 가장자리에서 잘린 벽은 세로선 없음
    float uw=max(fwidth(v_u),1e-4),zw=max(fwidth(v_z),1e-4),left=!absU&&sharpL?v_u/uw:99.0,right=!absU&&sharpR?(len-v_u)/uw:99.0,top=(H-v_z)/zw,foot=v_z/zw;
    // 빛을 해에서 40도 비껴 받게 해, 보이는 두 면이 같은 밝기로 비지 않게 한다
    vec2 sun=normalize(u_sun.xy+vec2(1e-4));sun=vec2(sun.x*0.77-sun.y*0.64,sun.x*0.64+sun.y*0.77);
    float dark=1.0-smoothstep(0.05,0.55,dot(n.xy,sun)),face=smoothstep(5.0,16.0,len/uw);
    // 빗금 자리: 평평한 벽은 벽을 따라, 둥근 벽(모서리 없이 이어진 조각)은 땅 자리로 재어 조각 사이에서 줄이 끊기지 않게
    float walk=sharpL&&sharpR?v_u:v_wm.x*0.86+v_wm.y*0.5,bend=0.22*wcCell(p*0.30),lay=0.72+0.28*wcCell(p*0.17+9.0);
    float one=walk*0.80+v_z*0.60+bend+1.1*wcCell(p*0.06+4.0),two=walk*0.74-v_z*0.67+bend,room=mix(0.55,1.0,max(face,1.0-step(1.5,float(sharpL)+float(sharpR))));
    float s1=length(vec2(dFdx(one),dFdy(one))),s2=length(vec2(dFdx(two),dFdy(two)));
    line=penLines(one,s1,7.0,1.0)*smoothstep(0.15,0.5,dark)*0.66*room*lay;
    line=max(line,penLines(two,s2,7.0,0.9)*smoothstep(0.93,1.0,dark)*0.62*room*smoothstep(0.50,0.66,wcCell(vec2(v_u*0.05,v_z*0.035)+seed)*0.7+0.55*(1.0-v_z/max(H,1.0))));   // 겹빗금: 가장 어두운 면, 아래쪽일수록
    // 층 선: 밝은 면에 끊어 그은 가는 가로 획
    float floorSlope=length(vec2(dFdx(v_z),dFdy(v_z))),dash=smoothstep(0.44,0.56,wcCell(vec2(v_u*0.16+seed,floor(v_z/3.4)*3.1)));
    line=max(line,penLines(v_z+0.10*wcCell(p*0.4),floorSlope,8.0,0.7)*dash*0.40*face*(1.0-smoothstep(0.1,0.5,dark))*smoothstep(4.0,9.0,min(min(left,right),min(top,foot))));
    // 바깥 윤곽: 눌렀다 뗀 굵은 선 + 안쪽에 한 번 더 스친 가는 선
    float press=wcCell(p*0.16+53.0),wide=WC_INKW*(0.72+0.62*press)*mix(0.62,1.0,smoothstep(12.0,60.0,len/uw)),side=min(left,right)-0.6+shake*0.6,cap=min(top,foot+0.3)-0.6+shake*0.6;
    line=max(line,max((1.0-smoothstep(wide-0.5,wide+0.5,side))*face,1.0-smoothstep(wide-0.5,wide+0.5,cap))*(0.84+0.16*press)*WC_INK);
    float again=min(min(left,right),top)-4.2+shake*1.9;
    line=max(line,(1.0-smoothstep(0.2,1.0,abs(again)))*0.52*face*smoothstep(0.42,0.6,wcCell(p*0.12+77.0)));
  }else if(!wall){   // 옥상: 군데군데 스친 빗금
    float way=v_wm.x*0.6+v_wm.y*0.8,slope=length(vec2(dFdx(way),dFdy(way)));
    line=penLines(way+0.2*wcCell(p*0.3),slope,8.0,0.7)*0.30*smoothstep(0.60,0.70,wcCell(p*0.06+seed));
  }
  // 창 · 지붕 가장자리: 색이 뛰는 자리에 가는 선(가까울 때만)
  line=max(line,(wall?0.50:0.6)*smoothstep(0.04,0.13,jump)*(1.0-smoothstep(0.2,0.55,metre)));
  line*=1.0-0.35*smoothstep(1.0,3.0,metre);   // 아주 멀면 조금 옅게(까맣게 뭉치지 않게)
  c=mix(c,ink,line*(night?0.66:1.0));
  c=paperOver(c,lamp?c:paper,p,night);   // 땅과 같은 도화지 결 · 요철에 덜 묻은 잉크(불 켠 창은 색을 지킨다)
  return pow(max(c,0.0),vec3(2.2));
}
#else
vec3 watercolor(vec3 col,int kind,float H,float seed,bool night){
  bool wall=kind==0||kind==2;
  vec2 p=(wall?vec2(v_u,v_z):v_wm)+seed*3.7;
  // 붓이 지나간 결: 벽은 세로로 긴 얼룩(위에서 아래로 칠한 붓), 지붕은 한쪽으로 쓸린 얼룩. 넓은 농담 하나 + 결 하나 + 종이 알갱이
  float wide=wcCell(p*0.045+seed),streak=wcCell(wall?vec2(p.x*0.42,p.y*0.05):vec2((p.x+p.y)*0.3,(p.x-p.y)*0.04)),fine=wcCell(p*0.45+11.0);
  float metre=wall?max(fwidth(v_u),fwidth(v_z)):max(fwidth(v_wm.x),fwidth(v_wm.y));   // 한 화소가 몇 m 인가
  float away=smoothstep(0.3,1.0,metre),spread=mix(wide*0.62+streak*0.38,wide,0.8*away);   // 멀면 세로 붓결을 뺀다 — 높은 벽이 커튼 주름처럼 보인다
  float grain=(wcCell(p*2.6+5.0)-0.5)*(1.0-smoothstep(0.25,0.9,metre));
  vec3 c=toSrgb(col),paper=night?c*0.92:vec3(0.975,0.965,0.93);
  float edgeTone=dot(c,vec3(0.3,0.59,0.11));
  c=mix(c,paper,WC_PALE);
  float tone=dot(c,vec3(0.3,0.59,0.11));c=mix(vec3(tone),c,1.0+0.35*(spread-0.35));   // 물감이 진한 자리는 색도 진하다
  c*=1.0+WC_BLOTCH*((spread-0.42)*1.3+grain*0.3)*(night?0.7:1.0);
  if(wall)c*=1.0-WC_BLOTCH*0.3*(1.0-smoothstep(0.0,1.0,v_z/max(H,1.0)+0.35*(wide-0.5)));   // 아래로 고인 물감: 발치가 조금 진하다
  if(!night)c=mix(c,paper,smoothstep(0.66,0.86,wcCell(p*0.11+41.0)+0.25*streak)*0.55*WC_BLOTCH/0.28);   // 붓이 안 닿아 종이가 남은 자리
  c=mix(c,c*vec3(0.95,0.99,1.05),smoothstep(0.55,0.75,wide)*0.6);   // 물이 고인 자리는 조금 차갑게
  if(wall)c=mix(c,night?vec3(0.16,0.21,0.20):vec3(0.60,0.68,0.55),WC_MOSS*(1.0-smoothstep(0.0,min(7.0,H*0.5),v_z+2.0*fine)));
  // 손 선: 선은 가장자리에서 조금 안쪽을 흔들리며 가고(손떨림), 눌렀다 뗐다 하며 군데군데 끊긴다(필압)
  float wobble=((wcCell(p*0.7+31.0)-0.5)*2.4+(wcCell(p*0.19+17.0)-0.5)*2.2)*(1.0-0.85*away),press=smoothstep(0.16,0.5,wcCell(p*0.23+53.0))*(0.6+0.4*wcCell(p*1.1+7.0)),line=0.0,pool=0.0;
  float iw=WC_INKW*(0.45+0.85*wcCell(p*0.13+71.0)),close=1.0-smoothstep(0.12,0.35,metre),mid=0.5*(1.0-smoothstep(0.35,0.95,metre))*(1.0-close);   // 선 굵기의 강약(눌렀다 뗐다) · close: 가까울 때만 그리는 작은 묘사 · mid: 동네가 한눈에 드는 거리(휴대폰 역 둘레)에서는 성기고 옅게
  if(kind==0){
    float len=(v_wall.y+v_wall.z*256.0)*0.05,w=mod(floor(v_wall.w/64.0),2.0);
    bool absU=(int(v_bld.w+0.5)&1)!=0;   // 지도 타일 가장자리에서 잘린 벽: v_u 가 벽 끝에서 잰 값이 아니라(len 보다 크다) 세로선을 긋지 않는다 — 그대로 재면 벽 전체가 먹으로 찬다
    float left=!absU&&w>0.5?v_u/max(fwidth(v_u),1e-4):99.0,right=!absU&&v_wall.w>=128.0?(len-v_u)/max(fwidth(v_u),1e-4):99.0,top=(H-v_z)/max(fwidth(v_z),1e-4),foot=v_z/max(fwidth(v_z),1e-4);
    float room=smoothstep(5.0,14.0,len/max(fwidth(v_u),1e-4));   // 몇 화소뿐인 벽 조각(발코니 꺾임 · 비낀 옆벽)은 세로선을 긋지 않는다 — 먹이 뭉친다
    float side=min(left,right)-1.0+wobble,cap=min(top,foot+0.4)-1.0+wobble;
    line=max((1.0-smoothstep(iw-0.5,iw+0.6,abs(side)))*room,1.0-smoothstep(iw-0.5,iw+0.6,abs(cap)));
    pool=(1.0-smoothstep(0.0,7.0,min(min(left,right),min(top,foot))+wobble*1.5))*room;   // 마르며 가장자리에 고인 물감 테
  }
  c*=1.0-WC_POOL*WC_BLOTCH*pool*(1.0-0.7*away);
  if(kind==0)c*=1.0-0.15*(close+mid)*(1.0-smoothstep(0.2,0.65+1.2*mid,H-v_z+0.25*(fine-0.5)));   // 처마 밑 그늘: 지붕 바로 아래 가는 띠
  if(!wall&&!night&&WC_INK>0.0){   // 옥상 결: 한 방향으로 그은 가는 연필 선, 군데군데만(펜 선이 없는 물감 모드는 긋지 않는다)
    float way=hash(vec3(seed,3.0,5.0))<0.5?v_wm.x:v_wm.y,turn=way/1.7+0.12*wcCell(p*0.3),gap=abs(fract(turn)-0.5)/max(fwidth(turn),1e-4);
    c*=1.0-0.13*close*(1.0-smoothstep(0.3,1.1,gap))*smoothstep(0.4,0.62,wcCell(p*0.17+3.0));
    float far=way/4.6+0.1*wcCell(p*0.12),farGap=abs(fract(far)-0.5)/max(fwidth(far),1e-4);
    c*=1.0-0.2*mid*(1.0-smoothstep(0.2,0.9,farGap))*smoothstep(0.38,0.6,wcCell(p*0.07+3.0));}
  float jump=fwidth(edgeTone);   // 창 · 층 띠의 경계: 색이 뛰는 자리에 가는 선
  line=max(line,0.62*smoothstep(0.05,0.16,jump)*(1.0-smoothstep(0.2,0.5,metre)));
  line*=1.0-0.6*smoothstep(0.7,2.2,metre);   // 멀면 선이 뭉쳐 까매지지 않게 옅게
  c=mix(c,night?vec3(0.66,0.69,0.70):vec3(0.31,0.29,0.28),line*press*WC_INK*(night?0.55:1.0));
  c*=1.0-WC_RIM*line*(0.55+0.45*press)*(night?0.6:1.0);   // 물감 모드: 먹 선 대신 같은 색이 진하게 고인 테
  return pow(max(c,0.0),vec3(2.2));
}
#endif
`;
var num = (value) => value.toFixed(3);
function watercolorShader(source, spec) {
	const defs = {
		...spec.lines ? {
			WC_LINES: "1",
			WC_FACING: "(-1.0)",
			WC_TINT: num(1 - spec.pale)
		} : {},
		WATERCOLOR: "1",
		WC_BLOTCH: num(spec.blotch),
		WC_PALE: num(spec.pale),
		WC_MOSS: num(spec.moss),
		WC_INK: num(spec.ink),
		WC_INKW: num(spec.inkWidth),
		WC_WIN: num(spec.windows),
		WC_POOL: num(spec.pool ?? .5),
		WC_RIM: num(spec.rim ?? 0)
	};
	return source.replace("\n", "\n" + Object.entries(defs).map(([name, value]) => `#define ${name} ${value}\n`).join(""));
}
// dist/web/city/sign_text.mjs
var SIGN_WORDS = {
	fascia: [
		"치킨",
		"편의점",
		"약국",
		"부동산",
		"미용실",
		"노래방",
		"PC방",
		"김밥",
		"분식",
		"세탁소",
		"안경원",
		"카페",
		"커피",
		"떡볶이",
		"국밥",
		"순대국",
		"삼겹살",
		"갈비",
		"횟집",
		"반점",
		"정육점",
		"마트",
		"슈퍼마켓",
		"꽃집",
		"빵집",
		"베이커리",
		"휴대폰",
		"철물점",
		"감자탕",
		"호프",
		"당구장",
		"사진관",
		"문구",
		"서점",
		"헤어",
		"네일",
		"족발 · 보쌈",
		"냉면",
		"칼국수",
		"부대찌개"
	],
	upper: [
		"수학학원",
		"영어학원",
		"태권도",
		"피아노",
		"치과",
		"내과",
		"소아과",
		"한의원",
		"정형외과",
		"피부과",
		"이비인후과",
		"공인중개사",
		"세무회계",
		"법무사",
		"필라테스",
		"헬스",
		"스터디카페",
		"독서실",
		"미술학원",
		"교회",
		"노래연습장",
		"당구클럽",
		"보습학원",
		"안과"
	],
	blade: [
		"치킨",
		"약국",
		"노래방",
		"호프",
		"당구장",
		"PC방",
		"미용실",
		"한의원",
		"치과",
		"내과",
		"학원",
		"태권도",
		"사우나",
		"감자탕",
		"국밥",
		"카페",
		"노래연습장",
		"부동산",
		"피아노",
		"헬스",
		"교회",
		"안경",
		"세탁",
		"분식"
	]
};
var SIGN_ATLAS = {
	size: 1024,
	hW: 256,
	hH: 40,
	hCols: 4,
	vW: 40,
	vH: 256,
	vY: 656
};
var FONT$1 = "\"Noto Sans KR\",\"Apple SD Gothic Neo\",\"Malgun Gothic\",\"Nanum Gothic\",sans-serif";
function buildSignAtlas() {
	const A = SIGN_ATLAS, doc = globalThis.document;
	if (!doc?.createElement) return null;
	const c = doc.createElement("canvas");
	c.width = c.height = A.size;
	const g = c.getContext("2d", { willReadFrequently: true });
	if (!g) return null;
	g.fillStyle = "#000";
	g.fillRect(0, 0, A.size, A.size);
	g.fillStyle = "#fff";
	g.textBaseline = "middle";
	g.textAlign = "left";
	const hWidth = /* @__PURE__ */ new Float32Array(64), vLen = /* @__PURE__ */ new Float32Array(24);
	[...SIGN_WORDS.fascia, ...SIGN_WORDS.upper].forEach((w, i) => {
		const x0 = i % A.hCols * A.hW, y0 = Math.floor(i / A.hCols) * A.hH, fs = Math.round(A.hH * .8);
		g.font = `900 ${fs}px ${FONT$1}`;
		const m = g.measureText(w).width, k = Math.min(1, (A.hW - 8) / m);
		g.save();
		g.translate(x0 + 4, y0 + A.hH / 2 + 1);
		g.scale(k, 1);
		g.fillText(w, 0, 0);
		g.restore();
		hWidth[i] = (Math.min(m, A.hW - 8) + 8) / A.hW;
	});
	SIGN_WORDS.blade.forEach((w, i) => {
		const chars = w.match(/[A-Za-z0-9]+|./g), x0 = i * A.vW, fs = Math.round(A.vW * .8), step = Math.min(fs * 1.08, (A.vH - 8) / chars.length);
		g.font = `900 ${fs}px ${FONT$1}`;
		g.textAlign = "center";
		chars.forEach((ch, j) => {
			const m = g.measureText(ch).width, k = Math.min(1, (A.vW - 4) / m);
			g.save();
			g.translate(x0 + A.vW / 2, A.vY + 4 + step * (j + .5));
			g.scale(k, Math.min(1, step / fs));
			g.fillText(ch, 0, 0);
			g.restore();
		});
		g.textAlign = "left";
		vLen[i] = (step * chars.length + 8) / A.vH;
	});
	const px = g.getImageData(0, 0, A.size, A.size).data, data = new Uint8Array(A.size * A.size);
	for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
	return {
		data,
		hWidth,
		vLen
	};
}
var NAME_ATLAS = {
	size: 1024,
	height: 2048,
	W: 512,
	H: 40,
	cols: 2,
	slots: 102
};
var PUBLIC_LOOK = [
	{
		body: "#0054A6",
		ink: "#F7F5EE",
		panel: "#0054A6",
		mark: "#FFCB05"
	},
	{
		body: "#EE2722",
		ink: "#F7F5EE",
		panel: "#F7F5EE",
		mark: "#EE2722"
	},
	{
		body: "#F7F5EE",
		ink: "#3E3A39",
		panel: "#F7F5EE",
		mark: "#C8372D"
	}
];
var nameCanvas;
function drawMark(g, kind, x0, w, H) {
	const cx = x0 + w / 2, cy = H / 2;
	g.save();
	g.fillStyle = "#fff";
	g.strokeStyle = "#fff";
	g.lineJoin = "round";
	if (kind === PUBLIC_KIND.police) {
		g.beginPath();
		g.moveTo(cx - 13, cy - 15);
		g.lineTo(cx + 13, cy - 15);
		g.lineTo(cx + 13, cy - 2);
		g.quadraticCurveTo(cx + 12, cy + 11, cx, cy + 17);
		g.quadraticCurveTo(cx - 12, cy + 11, cx - 13, cy - 2);
		g.closePath();
		g.fill();
		g.fillStyle = "#000";
		g.beginPath();
		for (let point = 0; point < 10; point++) {
			const radius = point % 2 ? 3.6 : 8.5, angle = -Math.PI / 2 + point * Math.PI / 5;
			g.lineTo(cx + radius * Math.cos(angle), cy - 1 + radius * Math.sin(angle));
		}
		g.closePath();
		g.fill();
	} else if (kind === PUBLIC_KIND.post) {
		g.lineWidth = 3.4;
		g.strokeRect(cx - 17, cy - 11, 34, 22);
		g.beginPath();
		g.moveTo(cx - 16, cy - 10);
		g.lineTo(cx, cy + 3);
		g.lineTo(cx + 16, cy - 10);
		g.stroke();
	} else if (kind === PUBLIC_KIND.fire) {
		g.font = `900 ${Math.round(H * .8)}px ${FONT$1}`;
		g.textAlign = "center";
		g.textBaseline = "middle";
		const m = g.measureText("119").width, k = Math.min(1, (w - 6) / m);
		g.translate(cx, cy + 1);
		g.scale(k, 1);
		g.fillText("119", 0, 0);
	}
	g.restore();
}
function drawNameCell(name, kind = 0, tracking = 0) {
	const A = NAME_ATLAS;
	if (nameCanvas === void 0) {
		const doc = globalThis.document, c = doc?.createElement ? doc.createElement("canvas") : null;
		if (c) {
			c.width = A.W;
			c.height = A.H;
		}
		const g = c ? c.getContext("2d", { willReadFrequently: true }) : null;
		nameCanvas = g ? { g } : null;
	}
	if (!nameCanvas) return null;
	const g = nameCanvas.g, fs = Math.round(A.H * .8), mark = PUBLIC_MARK_PX[kind] ?? 0, x0 = mark ? mark + 6 : 4;
	g.fillStyle = "#000";
	g.fillRect(0, 0, A.W, A.H);
	if (mark) drawMark(g, kind, 0, mark, A.H);
	g.fillStyle = "#fff";
	g.textBaseline = "middle";
	g.textAlign = "left";
	g.font = `900 ${fs}px ${FONT$1}`;
	const chars = [...name], gap = tracking * fs, m = g.measureText(name).width + gap * Math.max(0, chars.length - 1), k = Math.min(1, (A.W - x0 - 4) / m);
	g.save();
	g.translate(x0, A.H / 2 + 1);
	g.scale(k, 1);
	if (gap) {
		let at = 0;
		for (const ch of chars) {
			g.fillText(ch, at, 0);
			at += g.measureText(ch).width + gap;
		}
	} else g.fillText(name, 0, 0);
	g.restore();
	const px = g.getImageData(0, 0, A.W, A.H).data, data = new Uint8Array(A.W * A.H);
	for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
	return {
		data,
		width: (Math.min(m, A.W - x0 - 4) + x0 + 4) / A.W
	};
}
var NameSlots = class {
	slot = /* @__PURE__ */ new Map();
	name;
	used;
	turn = 0;
	constructor(count) {
		this.name = new Array(count).fill(null);
		this.used = new Int32Array(count).fill(-1);
	}
	next() {
		this.turn++;
	}
	take(name) {
		const had = this.slot.get(name);
		if (had !== void 0) {
			this.used[had] = this.turn;
			return {
				slot: had,
				fresh: false
			};
		}
		let best = -1;
		for (let i = 0; i < this.used.length; i++) if (this.used[i] < this.turn && (best < 0 || this.used[i] < this.used[best])) best = i;
		if (best < 0) return {
			slot: -1,
			fresh: false
		};
		const old = this.name[best];
		if (old != null) this.slot.delete(old);
		this.name[best] = name;
		this.slot.set(name, best);
		this.used[best] = this.turn;
		return {
			slot: best,
			fresh: true
		};
	}
};
// dist/web/city/through_buildings.mjs
var through_buildings_default = [
	{
		"id": 69165580,
		"lng": 126.971234,
		"lat": 37.300284,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13970/6359/3/3",
		"path": [
			[126.966791, 37.30078],
			[126.970599, 37.30038],
			[126.971771, 37.300234]
		]
	},
	{
		"id": 71281150,
		"lng": 126.922369,
		"lat": 37.402101,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13968/6354/16/0",
		"path": [
			[126.913639, 37.413274],
			[126.922148, 37.402368],
			[126.922856, 37.401491]
		]
	},
	{
		"id": 73070850,
		"lng": 126.970797,
		"lat": 37.554196,
		"line": "공항철도",
		"railM": 11.69,
		"ring": "14/13970/6345/33/26",
		"path": [
			[126.969862, 37.554101],
			[126.969862, 37.553463],
			[126.969836, 37.551905]
		]
	},
	{
		"id": 106470683,
		"lng": 127.009673,
		"lat": 37.567066,
		"line": "4호선",
		"railM": 18.39,
		"ring": "14/13972/6344/7/0",
		"path": [
			[127.009891, 37.569444],
			[127.009677, 37.567875],
			[127.009572, 37.567554],
			[127.008879, 37.566249],
			[127.007858, 37.56552]
		]
	},
	{
		"id": 173133980,
		"lng": 127.214765,
		"lat": 37.539811,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13981/6346/26/2",
		"path": [
			[127.213235, 37.539169],
			[127.213979, 37.539349],
			[127.216392, 37.54045]
		]
	},
	{
		"id": 173133980,
		"lng": 127.215495,
		"lat": 37.53992,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13981/6346/26/3",
		"path": [
			[127.213979, 37.539349],
			[127.216392, 37.54045],
			[127.217046, 37.540689]
		]
	},
	{
		"id": 200602403,
		"lng": 127.097893,
		"lat": 37.412305,
		"line": "신분당선",
		"railM": 11.84,
		"ring": "14/13976/6353/12/0",
		"path": [[127.098191, 37.411773], [127.096863, 37.412429]]
	},
	{
		"id": 202766330,
		"lng": 127.017955,
		"lat": 37.555752,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13972/6345/34/11",
		"path": [
			[127.01683, 37.557874],
			[127.017302, 37.556387],
			[127.017717, 37.555702],
			[127.018517, 37.5549]
		]
	},
	{
		"id": 202792270,
		"lng": 127.021305,
		"lat": 37.554098,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13972/6345/41/2",
		"path": [
			[127.020261, 37.55443],
			[127.020871, 37.554499],
			[127.020945, 37.554501],
			[127.021013, 37.554491],
			[127.021072, 37.554469],
			[127.021124, 37.554434],
			[127.021168, 37.554386],
			[127.021304, 37.554206],
			[127.02134, 37.554166],
			[127.021381, 37.554136],
			[127.021427, 37.554116],
			[127.021478, 37.554106],
			[127.021534, 37.554106],
			[127.021595, 37.554116],
			[127.022821, 37.55441]
		]
	},
	{
		"id": 204434710,
		"lng": 127.114305,
		"lat": 37.378383,
		"line": "수인분당선",
		"railM": 11.78,
		"ring": "14/13977/6355/34/2",
		"path": [
			[127.122737, 37.384519],
			[127.114786, 37.378764],
			[127.114239, 37.378374]
		]
	},
	{
		"id": 608391640,
		"lng": 126.988016,
		"lat": 37.572778,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13971/6344/41/0",
		"path": [
			[126.99053, 37.572554],
			[126.988988, 37.572516],
			[126.986401, 37.572606]
		]
	},
	{
		"id": 1419571750,
		"lng": 126.972261,
		"lat": 37.570408,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13970/6344/81/1",
		"path": [[126.972158, 37.570358], [126.972314, 37.570461]]
	},
	{
		"id": 1419571750,
		"lng": 126.973659,
		"lat": 37.57133,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13970/6344/81/8",
		"path": [
			[126.969189, 37.568337],
			[126.973417, 37.571225],
			[126.974454, 37.571638],
			[126.974488, 37.571649],
			[126.974521, 37.571652],
			[126.974553, 37.571649],
			[126.974583, 37.571638],
			[126.974613, 37.571621],
			[126.97478, 37.5715]
		]
	},
	{
		"id": 1682329540,
		"lng": 126.923595,
		"lat": 37.560657,
		"line": "경의중앙선",
		"railM": 11.63,
		"ring": "14/13968/6345/17/69",
		"path": [[126.92367, 37.560543], [126.92349, 37.560771]]
	},
	{
		"id": 1682329540,
		"lng": 126.923767,
		"lat": 37.560441,
		"line": "경의중앙선",
		"railM": 11.76,
		"ring": "14/13968/6345/17/66",
		"path": [[126.923813, 37.56036], [126.923742, 37.560451]]
	},
	{
		"id": 1822057200,
		"lng": 127.039287,
		"lat": 37.468336,
		"line": "신분당선",
		"railM": 11.84,
		"ring": "14/13973/6350/21/6",
		"path": [
			[127.038496, 37.469735],
			[127.038783, 37.469101],
			[127.03886, 37.46604]
		]
	},
	{
		"id": 1871828950,
		"lng": 127.042843,
		"lat": 37.56019,
		"line": "2호선",
		"railM": 11.33,
		"ring": "14/13973/6345/8/11",
		"path": [
			[127.04154, 37.561066],
			[127.042189, 37.560772],
			[127.042798, 37.56029],
			[127.043106, 37.55976],
			[127.043518, 37.556749]
		]
	},
	{
		"id": 1919473280,
		"lng": 126.781425,
		"lat": 37.48417,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13961/6349/26/3",
		"path": [
			[126.783056, 37.484037],
			[126.781478, 37.484282],
			[126.779834, 37.484479],
			[126.774187, 37.485164]
		]
	},
	{
		"id": 1919473280,
		"lng": 126.783214,
		"lat": 37.484024,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13962/6349/10/0",
		"path": [
			[126.783056, 37.484037],
			[126.784634, 37.483792],
			[126.791698, 37.482635]
		]
	},
	{
		"id": 1927029300,
		"lng": 127.085842,
		"lat": 37.483879,
		"line": "3호선",
		"railM": 11.36,
		"ring": "14/13975/6349/22/24",
		"path": [
			[127.084241, 37.484006],
			[127.085134, 37.484137],
			[127.085251, 37.484144],
			[127.085354, 37.48413],
			[127.085444, 37.484094],
			[127.085521, 37.484037],
			[127.085584, 37.483959],
			[127.085771, 37.483661],
			[127.085852, 37.48356],
			[127.085954, 37.48348],
			[127.086076, 37.483421],
			[127.086219, 37.483384],
			[127.088133, 37.483046]
		]
	},
	{
		"id": 1960643100,
		"lng": 126.973846,
		"lat": 37.57375,
		"line": "GTX-A",
		"railM": 18.57,
		"ring": "14/13970/6344/107/1",
		"path": [
			[126.971859, 37.57657],
			[126.973751, 37.573644],
			[126.975236, 37.571503]
		]
	},
	{
		"id": 1960708002,
		"lng": 126.972934,
		"lat": 37.570607,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13970/6344/119/0",
		"path": [
			[126.969189, 37.568337],
			[126.973417, 37.571225],
			[126.974454, 37.571638]
		]
	},
	{
		"id": 2103098060,
		"lng": 126.964628,
		"lat": 37.5298,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13970/6346/50/1",
		"path": [
			[126.967937, 37.532065],
			[126.965864, 37.530577],
			[126.964354, 37.529571],
			[126.964354, 37.529571]
		]
	},
	{
		"id": 2231584510,
		"lng": 126.978937,
		"lat": 37.564784,
		"line": "2호선",
		"railM": 17.11,
		"ring": "14/13970/6344/103/1",
		"path": [[126.978854, 37.564807], [126.979037, 37.564879]]
	},
	{
		"id": 2302824180,
		"lng": 127.002186,
		"lat": 37.500408,
		"line": "7호선",
		"railM": 11.53,
		"ring": "14/13972/6348/40/10",
		"path": [
			[127.002581, 37.501461],
			[127.002385, 37.500747],
			[127.001797, 37.495459]
		]
	},
	{
		"id": 2302824180,
		"lng": 127.007961,
		"lat": 37.5006,
		"line": "3호선",
		"railM": 11.36,
		"ring": "14/13972/6348/40/7",
		"path": [
			[127.01093, 37.49963],
			[127.0078, 37.500805],
			[127.007001, 37.501373],
			[127.006207, 37.502442]
		]
	},
	{
		"id": 2302824180,
		"lng": 127.008803,
		"lat": 37.500921,
		"line": "3호선",
		"railM": 11.36,
		"ring": "14/13972/6348/40/2",
		"path": [[127.008885, 37.500401], [127.008824, 37.500425]]
	},
	{
		"id": 2335936410,
		"lng": 126.977636,
		"lat": 37.564263,
		"line": "2호선",
		"railM": 18.33,
		"ring": "14/13970/6344/133/2",
		"path": [
			[126.976752, 37.564045],
			[126.976752, 37.564045],
			[126.979831, 37.565153]
		]
	},
	{
		"id": 2493536740,
		"lng": 127.101002,
		"lat": 37.32641,
		"line": "신분당선",
		"railM": 11.84,
		"ring": "14/13976/6358/6/11",
		"path": [
			[127.10221, 37.327241],
			[127.101588, 37.326695],
			[127.095499, 37.322934]
		]
	},
	{
		"id": 2493536740,
		"lng": 127.101554,
		"lat": 37.326838,
		"line": "신분당선",
		"railM": 11.84,
		"ring": "14/13976/6358/6/12",
		"path": [
			[127.102457, 37.327667],
			[127.10221, 37.327241],
			[127.101588, 37.326695],
			[127.095499, 37.322934]
		]
	},
	{
		"id": 2529280330,
		"lng": 126.8815,
		"lat": 37.5024,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13966/6348/5/0",
		"path": [
			[126.883973, 37.504521],
			[126.88205, 37.503082],
			[126.881167, 37.50245]
		]
	},
	{
		"id": 2569329400,
		"lng": 126.927398,
		"lat": 37.557079,
		"line": "공항철도",
		"railM": 18.69,
		"ring": "14/13968/6345/32/14",
		"path": [
			[126.926843, 37.557411],
			[126.926843, 37.557411],
			[126.928597, 37.556387]
		]
	},
	{
		"id": 2682312220,
		"lng": 126.998292,
		"lat": 37.559735,
		"line": "3호선",
		"railM": 11.36,
		"ring": "14/13971/6345/9/3",
		"path": [[126.998282, 37.559885], [126.998414, 37.559859]]
	},
	{
		"id": 2985309300,
		"lng": 126.923415,
		"lat": 37.560881,
		"line": "경의중앙선",
		"railM": 11.63,
		"ring": "14/13968/6345/12/91",
		"path": [[126.923418, 37.560863], [126.923382, 37.560909]]
	},
	{
		"id": 2985309300,
		"lng": 126.923673,
		"lat": 37.56056,
		"line": "경의중앙선",
		"railM": 11.63,
		"ring": "14/13968/6345/12/86",
		"path": [[126.92367, 37.560543], [126.92349, 37.560771]]
	},
	{
		"id": 2985309300,
		"lng": 126.923748,
		"lat": 37.56033,
		"line": "경의중앙선",
		"railM": 11.76,
		"ring": "14/13968/6345/12/88",
		"path": [[126.923813, 37.56036], [126.923742, 37.560451]]
	},
	{
		"id": 3165096610,
		"lng": 126.999931,
		"lat": 37.266352,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13971/6361/5/1",
		"path": [
			[126.999764, 37.266153],
			[126.999764, 37.266153],
			[127.00046, 37.265064],
			[127.002472, 37.261699]
		]
	},
	{
		"id": 3165096610,
		"lng": 127.000296,
		"lat": 37.264975,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13971/6362/2/1",
		"path": [
			[126.999764, 37.266153],
			[127.00046, 37.265064],
			[127.002472, 37.261699]
		]
	},
	{
		"id": 3284427550,
		"lng": 126.964898,
		"lat": 37.560307,
		"line": "2호선",
		"railM": 11.33,
		"ring": "14/13970/6345/93/0",
		"path": [
			[126.966862, 37.561253],
			[126.965226, 37.560518],
			[126.96418, 37.559655],
			[126.963682, 37.559343]
		]
	},
	{
		"id": 3287966960,
		"lng": 127.048329,
		"lat": 37.580554,
		"line": "경의중앙선",
		"railM": 11.63,
		"ring": "14/13974/6343/25/2",
		"path": [
			[127.048195, 37.580656],
			[127.048195, 37.580656],
			[127.048195, 37.580656],
			[127.048195, 37.580656],
			[127.048564, 37.581134],
			[127.052127, 37.585611]
		]
	},
	{
		"id": 3287966960,
		"lng": 127.057233,
		"lat": 37.589666,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13974/6343/25/4",
		"path": [
			[127.054886, 37.588068],
			[127.056315, 37.589482],
			[127.057506, 37.58961]
		]
	},
	{
		"id": 3576302192,
		"lng": 127.104207,
		"lat": 37.513736,
		"line": "8호선",
		"railM": 18.51,
		"ring": "14/13976/6347/27/0",
		"path": [
			[127.10328, 37.514349],
			[127.102545, 37.51293],
			[127.101563, 37.511249]
		]
	},
	{
		"id": 3604958372,
		"lng": 127.085319,
		"lat": 36.990899,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13975/6377/4/0",
		"path": [
			[127.075285, 37.001407],
			[127.084706, 36.991643],
			[127.085423, 36.990893]
		]
	},
	{
		"id": 3616555760,
		"lng": 127.12294,
		"lat": 37.384638,
		"line": "수인분당선",
		"railM": 11.78,
		"ring": "14/13977/6355/7/11",
		"path": [
			[127.123283, 37.384909],
			[127.122737, 37.384519],
			[127.114786, 37.378764]
		]
	},
	{
		"id": 3616555760,
		"lng": 127.123331,
		"lat": 37.384917,
		"line": "수인분당선",
		"railM": 11.78,
		"ring": "14/13977/6355/7/89",
		"path": [
			[127.127252, 37.387672],
			[127.123829, 37.385299],
			[127.123283, 37.384909],
			[127.123283, 37.384909]
		]
	},
	{
		"id": 3788868172,
		"lng": 126.950377,
		"lat": 37.389955,
		"line": "4호선",
		"railM": 11.39,
		"ring": "14/13969/6354/72/0",
		"path": [
			[126.950687, 37.389809],
			[126.949428, 37.389384],
			[126.948212, 37.388973]
		]
	},
	{
		"id": 3800734560,
		"lng": 126.923026,
		"lat": 37.401413,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13968/6354/5/0",
		"path": [
			[126.913639, 37.413274],
			[126.922148, 37.402368],
			[126.922856, 37.401491]
		]
	},
	{
		"id": 3811594500,
		"lng": 127.047741,
		"lat": 37.653194,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13974/6339/3/0",
		"path": [
			[127.047589, 37.653378],
			[127.048029, 37.652348],
			[127.050747, 37.64617]
		]
	},
	{
		"id": 3811594500,
		"lng": 127.063435,
		"lat": 37.656354,
		"line": "4호선",
		"railM": 11.39,
		"ring": "14/13974/6339/3/3",
		"path": [
			[127.066178, 37.656982],
			[127.064188, 37.656504],
			[127.063072, 37.656261]
		]
	},
	{
		"id": 3927127330,
		"lng": 127.101149,
		"lat": 37.326501,
		"line": "신분당선",
		"railM": 11.84,
		"ring": "14/13976/6358/4/5",
		"path": [
			[127.10221, 37.327241],
			[127.101588, 37.326695],
			[127.095499, 37.322934]
		]
	},
	{
		"id": 3952640212,
		"lng": 127.070167,
		"lat": 37.018783,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13975/6376/1/0",
		"path": [[127.070519, 37.018917], [127.070626, 37.017978]]
	},
	{
		"id": 4315891100,
		"lng": 127.011027,
		"lat": 37.505924,
		"line": "9호선",
		"railM": 12.5,
		"ring": "14/13972/6348/64/5",
		"path": [[127.010881, 37.505942], [127.01113, 37.505855]]
	},
	{
		"id": 4315891100,
		"lng": 127.011462,
		"lat": 37.50579,
		"line": "9호선",
		"railM": 11.62,
		"ring": "14/13972/6348/64/4",
		"path": [[127.011316, 37.505789], [127.011503, 37.505723]]
	},
	{
		"id": 4375567940,
		"lng": 127.106369,
		"lat": 37.378519,
		"line": "GTX-A",
		"railM": 11.57,
		"ring": "14/13976/6355/4/5",
		"path": [
			[127.108246, 37.379167],
			[127.106666, 37.377726],
			[127.105859, 37.376854]
		]
	},
	{
		"id": 4375567940,
		"lng": 127.106613,
		"lat": 37.378037,
		"line": "GTX-A",
		"railM": 11.57,
		"ring": "14/13976/6355/4/0",
		"path": [
			[127.108246, 37.379167],
			[127.106666, 37.377726],
			[127.105859, 37.376854]
		]
	},
	{
		"id": 4549936e3,
		"lng": 126.951431,
		"lat": 37.542859,
		"line": "공항철도",
		"railM": 18.69,
		"ring": "14/13969/6346/105/3",
		"path": [
			[126.945332, 37.545577],
			[126.950767, 37.543083],
			[126.951628, 37.542684],
			[126.952242, 37.542402]
		]
	},
	{
		"id": 4594750740,
		"lng": 127.024269,
		"lat": 37.602749,
		"line": "4호선",
		"railM": 11.39,
		"ring": "14/13973/6342/23/8",
		"path": [
			[127.025127, 37.603444],
			[127.024093, 37.602758],
			[127.021299, 37.596671]
		]
	},
	{
		"id": 4686049010,
		"lng": 126.921873,
		"lat": 37.402935,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13968/6354/6/0",
		"path": [
			[126.913639, 37.413274],
			[126.922148, 37.402368],
			[126.922856, 37.401491]
		]
	},
	{
		"id": 4686049010,
		"lng": 126.92223,
		"lat": 37.402513,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13968/6354/6/1",
		"path": [
			[126.913639, 37.413274],
			[126.922148, 37.402368],
			[126.922856, 37.401491]
		]
	},
	{
		"id": 4686089010,
		"lng": 126.957898,
		"lat": 37.492075,
		"line": "7호선",
		"railM": 11.48,
		"ring": "14/13970/6349/32/1",
		"path": [
			[126.965001, 37.488811],
			[126.95727, 37.492436],
			[126.956872, 37.492676]
		]
	},
	{
		"id": 4687079492,
		"lng": 126.933047,
		"lat": 37.358049,
		"line": "4호선",
		"railM": 11.39,
		"ring": "14/13968/6356/6/0",
		"path": [
			[126.945305, 37.364588],
			[126.93397, 37.358518],
			[126.932925, 37.35795]
		]
	},
	{
		"id": 4690577610,
		"lng": 126.808086,
		"lat": 37.560528,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13963/6345/27/1",
		"path": [
			[126.806234, 37.559632],
			[126.808978, 37.56105],
			[126.809655, 37.561286]
		]
	},
	{
		"id": 4693414120,
		"lng": 127.215972,
		"lat": 37.540345,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13981/6346/17/6",
		"path": [
			[127.213979, 37.539349],
			[127.216392, 37.54045],
			[127.217046, 37.540689]
		]
	},
	{
		"id": 4696840602,
		"lng": 126.897216,
		"lat": 37.653124,
		"line": "3호선",
		"railM": 11.36,
		"ring": "14/13967/6339/44/0",
		"path": [
			[126.90148, 37.651056],
			[126.896923, 37.653234],
			[126.895737, 37.653146]
		]
	},
	{
		"id": 4696884930,
		"lng": 126.894903,
		"lat": 37.653029,
		"line": "3호선",
		"railM": 11.36,
		"ring": "14/13967/6339/3/4",
		"path": [
			[126.893974, 37.653197],
			[126.894273, 37.65321],
			[126.894551, 37.653061],
			[126.895474, 37.653127],
			[126.895475, 37.653127]
		]
	},
	{
		"id": 4713029970,
		"lng": 127.202411,
		"lat": 37.550287,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13981/6345/9/43",
		"path": [
			[127.203148, 37.551299],
			[127.201717, 37.5498],
			[127.201303, 37.549067]
		]
	},
	{
		"id": 4713389090,
		"lng": 127.073415,
		"lat": 37.660701,
		"line": "4호선",
		"railM": 11.39,
		"ring": "14/13975/6339/2/1",
		"path": [
			[127.075188, 37.662336],
			[127.074097, 37.661407],
			[127.073367, 37.660673]
		]
	},
	{
		"id": 4724356200,
		"lng": 127.214116,
		"lat": 37.539269,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13981/6346/19/11",
		"path": [
			[127.212406, 37.539172],
			[127.213235, 37.539169],
			[127.213979, 37.539349],
			[127.216392, 37.54045]
		]
	},
	{
		"id": 4724865500,
		"lng": 126.635574,
		"lat": 37.644602,
		"line": "김포골드라인",
		"railM": 11.72,
		"ring": "14/13955/6340/6/1",
		"path": [
			[126.633949, 37.646078],
			[126.635897, 37.644067],
			[126.641115, 37.640855]
		]
	},
	{
		"id": 4728353010,
		"lng": 127.216162,
		"lat": 37.540345,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13981/6346/23/8",
		"path": [
			[127.213979, 37.539349],
			[127.216392, 37.54045],
			[127.217046, 37.540689]
		]
	},
	{
		"id": 4728353020,
		"lng": 127.216331,
		"lat": 37.54052,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13981/6346/22/13",
		"path": [
			[127.213979, 37.539349],
			[127.216392, 37.54045],
			[127.217046, 37.540689],
			[127.217489, 37.540777]
		]
	},
	{
		"id": 4729617272,
		"lng": 127.044737,
		"lat": 37.7742,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13973/6332/2/0",
		"path": [
			[127.044534, 37.770846],
			[127.044717, 37.773549],
			[127.044805, 37.77449]
		]
	},
	{
		"id": 4737821520,
		"lng": 127.216339,
		"lat": 37.540347,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13981/6346/9/42",
		"path": [
			[127.213979, 37.539349],
			[127.216392, 37.54045],
			[127.217046, 37.540689],
			[127.217489, 37.540777]
		]
	},
	{
		"id": 4816063820,
		"lng": 127.048149,
		"lat": 37.292581,
		"line": "신분당선",
		"railM": 11.84,
		"ring": "14/13974/6360/17/1",
		"path": [
			[127.048187, 37.291487],
			[127.048176, 37.292436],
			[127.048299, 37.293027],
			[127.048981, 37.29432]
		]
	},
	{
		"id": 4821792662,
		"lng": 126.925593,
		"lat": 37.350537,
		"line": "4호선",
		"railM": 11.39,
		"ring": "14/13968/6357/2/0",
		"path": [
			[126.926401, 37.353018],
			[126.925774, 37.351269],
			[126.925524, 37.350365]
		]
	},
	{
		"id": 4910307150,
		"lng": 127.009675,
		"lat": 37.500183,
		"line": "3호선",
		"railM": 11.36,
		"ring": "14/13972/6348/19/1",
		"path": [[127.009805, 37.500052], [127.009682, 37.500098]]
	},
	{
		"id": 5058848722,
		"lng": 127.056839,
		"lat": 37.589528,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13974/6343/28/0",
		"path": [
			[127.054886, 37.588068],
			[127.056315, 37.589482],
			[127.057506, 37.58961]
		]
	},
	{
		"id": 5302296150,
		"lng": 127.052971,
		"lat": 37.05708,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13974/6373/5/1",
		"path": [
			[127.0529, 37.057155],
			[127.052797, 37.056215],
			[127.05237, 37.051195]
		]
	},
	{
		"id": 5805214650,
		"lng": 127.023215,
		"lat": 37.600734,
		"line": "4호선",
		"railM": 11.39,
		"ring": "14/13972/6342/44/1",
		"path": [[127.023218, 37.600824], [127.023121, 37.600622]]
	},
	{
		"id": 5886190400,
		"lng": 126.830077,
		"lat": 37.490738,
		"line": "7호선",
		"railM": 11.48,
		"ring": "14/13964/6349/10/0",
		"path": [[126.829703, 37.490643], [126.829899, 37.490599]]
	},
	{
		"id": 6079283642,
		"lng": 126.825523,
		"lat": 37.631654,
		"line": "GTX-A",
		"railM": 11.57,
		"ring": "14/13963/6340/5/0",
		"path": [
			[126.827104, 37.631376],
			[126.82622, 37.63155],
			[126.821277, 37.632083]
		]
	},
	{
		"id": 6090809802,
		"lng": 127.103834,
		"lat": 37.520668,
		"line": "2호선",
		"railM": 11.33,
		"ring": "14/13976/6347/10/0",
		"path": [
			[127.103724, 37.520832],
			[127.104206, 37.519999],
			[127.104737, 37.518999]
		]
	},
	{
		"id": 6165160142,
		"lng": 126.67751,
		"lat": 37.561183,
		"line": "인천2호선",
		"railM": 11.99,
		"ring": "14/13957/6345/7/0",
		"path": [
			[126.677547, 37.564788],
			[126.677529, 37.561854],
			[126.677519, 37.561459],
			[126.677512, 37.561192]
		]
	},
	{
		"id": 6248518822,
		"lng": 126.907663,
		"lat": 37.515562,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13967/6347/10/0",
		"path": [
			[126.907194, 37.515692],
			[126.908742, 37.515602],
			[126.91005, 37.516635]
		]
	},
	{
		"id": 6285194030,
		"lng": 127.069277,
		"lat": 37.540364,
		"line": "2호선",
		"railM": 11.33,
		"ring": "14/13975/6346/5/0",
		"path": [
			[127.069115, 37.540437],
			[127.070469, 37.539978],
			[127.073041, 37.539127]
		]
	},
	{
		"id": 6285194030,
		"lng": 127.08618,
		"lat": 37.53714,
		"line": "2호선",
		"railM": 11.33,
		"ring": "14/13975/6346/5/3",
		"path": [
			[127.085966, 37.537082],
			[127.087079, 37.537361],
			[127.089724, 37.537994]
		]
	},
	{
		"id": 6522363990,
		"lng": 126.923509,
		"lat": 37.560766,
		"line": "경의중앙선",
		"railM": 11.63,
		"ring": "14/13968/6345/19/20",
		"path": [[126.92367, 37.560543], [126.92349, 37.560771]]
	},
	{
		"id": 6777962750,
		"lng": 127.116019,
		"lat": 37.515789,
		"line": "9호선",
		"railM": 11.54,
		"ring": "14/13977/6347/21/3",
		"path": [
			[127.114434, 37.513911],
			[127.115996, 37.51574],
			[127.116294, 37.516264],
			[127.116449, 37.516536]
		]
	},
	{
		"id": 6817959930,
		"lng": 126.915632,
		"lat": 37.517781,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13968/6347/35/12",
		"path": [
			[126.914475, 37.517738],
			[126.91513, 37.517925],
			[126.916217, 37.517543],
			[126.916217, 37.517543]
		]
	},
	{
		"id": 6818001270,
		"lng": 126.915481,
		"lat": 37.517889,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13968/6347/45/1",
		"path": [
			[126.914475, 37.517738],
			[126.91513, 37.517925],
			[126.916217, 37.517543],
			[126.916217, 37.517543]
		]
	},
	{
		"id": 6946289382,
		"lng": 127.084621,
		"lat": 37.484066,
		"line": "3호선",
		"railM": 11.36,
		"ring": "14/13975/6349/15/0",
		"path": [
			[127.084241, 37.484006],
			[127.085134, 37.484137],
			[127.085251, 37.484144],
			[127.085354, 37.48413],
			[127.085444, 37.484094],
			[127.085521, 37.484037],
			[127.085584, 37.483959],
			[127.085771, 37.483661],
			[127.085852, 37.48356]
		]
	},
	{
		"id": 7008703800,
		"lng": 127.060661,
		"lat": 37.48731,
		"line": "수인분당선",
		"railM": 11.78,
		"ring": "14/13974/6349/20/1",
		"path": [
			[127.059462, 37.48693],
			[127.060116, 37.487184],
			[127.061066, 37.487462],
			[127.062469, 37.487524]
		]
	},
	{
		"id": 7091747402,
		"lng": 127.043696,
		"lat": 37.72878,
		"line": "의정부선",
		"railM": 11.93,
		"ring": "14/13973/6335/42/0",
		"path": [
			[127.043702, 37.72873],
			[127.0437, 37.728892],
			[127.043647, 37.731069]
		]
	},
	{
		"id": 7708583702,
		"lng": 126.974466,
		"lat": 37.557859,
		"line": "4호선",
		"railM": 11.39,
		"ring": "14/13970/6345/127/0",
		"path": [
			[126.976873, 37.557779],
			[126.973828, 37.557944],
			[126.973659, 37.557943],
			[126.973515, 37.557919],
			[126.973396, 37.557875],
			[126.973301, 37.557808],
			[126.973231, 37.557719]
		]
	},
	{
		"id": 8053077930,
		"lng": 127.08306,
		"lat": 37.484217,
		"line": "3호선",
		"railM": 11.36,
		"ring": "14/13975/6349/16/8",
		"path": [
			[127.083157, 37.485195],
			[127.083064, 37.48412],
			[127.083065, 37.484044],
			[127.083081, 37.483982],
			[127.083113, 37.483934],
			[127.083161, 37.483901],
			[127.083225, 37.483881],
			[127.083304, 37.483875],
			[127.0834, 37.483883],
			[127.084241, 37.484006]
		]
	},
	{
		"id": 8238694332,
		"lng": 127.165074,
		"lat": 37.256357,
		"line": "에버라인선",
		"railM": 11.87,
		"ring": "14/13979/6362/15/0",
		"path": [
			[127.163538, 37.257532],
			[127.165125, 37.255563],
			[127.167672, 37.252875]
		]
	},
	{
		"id": 8406757400,
		"lng": 126.809132,
		"lat": 37.560964,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13963/6345/22/0",
		"path": [
			[126.806234, 37.559632],
			[126.808978, 37.56105],
			[126.809655, 37.561286],
			[126.810407, 37.56146]
		]
	},
	{
		"id": 8652531450,
		"lng": 127.018561,
		"lat": 37.554542,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13972/6345/42/9",
		"path": [
			[127.017717, 37.555702],
			[127.018517, 37.5549],
			[127.018971, 37.554479],
			[127.019071, 37.554405],
			[127.019184, 37.554357],
			[127.019308, 37.554334],
			[127.019445, 37.554337],
			[127.020113, 37.554413]
		]
	},
	{
		"id": 8652531450,
		"lng": 127.018628,
		"lat": 37.555072,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13972/6345/42/8",
		"path": [
			[127.017302, 37.556387],
			[127.017717, 37.555702],
			[127.018517, 37.5549],
			[127.018971, 37.554479],
			[127.019071, 37.554405],
			[127.019184, 37.554357],
			[127.019308, 37.554334],
			[127.019445, 37.554337],
			[127.020113, 37.554413]
		]
	},
	{
		"id": 8746639070,
		"lng": 127.021984,
		"lat": 37.554351,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13972/6345/47/3",
		"path": [
			[127.021013, 37.554491],
			[127.021072, 37.554469],
			[127.021124, 37.554434],
			[127.021168, 37.554386],
			[127.021304, 37.554206],
			[127.02134, 37.554166],
			[127.021381, 37.554136],
			[127.021427, 37.554116],
			[127.021478, 37.554106],
			[127.021534, 37.554106],
			[127.021595, 37.554116],
			[127.022821, 37.55441],
			[127.023476, 37.554569]
		]
	},
	{
		"id": 8746639070,
		"lng": 127.022762,
		"lat": 37.55427,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13972/6345/47/2",
		"path": [
			[127.021595, 37.554116],
			[127.022821, 37.55441],
			[127.023476, 37.554569],
			[127.024097, 37.554811]
		]
	},
	{
		"id": 8746639070,
		"lng": 127.023266,
		"lat": 37.554623,
		"line": "5호선",
		"railM": 11.42,
		"ring": "14/13972/6345/47/4",
		"path": [
			[127.021595, 37.554116],
			[127.022821, 37.55441],
			[127.023476, 37.554569],
			[127.024097, 37.554811],
			[127.026293, 37.555905]
		]
	},
	{
		"id": 8888075730,
		"lng": 126.960669,
		"lat": 37.490774,
		"line": "7호선",
		"railM": 11.48,
		"ring": "14/13970/6349/26/1",
		"path": [[126.96066, 37.490847], [126.960601, 37.490874]]
	},
	{
		"id": 8993598910,
		"lng": 127.076956,
		"lat": 37.496501,
		"line": "3호선",
		"railM": 11.36,
		"ring": "14/13975/6348/33/2",
		"path": [
			[127.074679, 37.497257],
			[127.07684, 37.496755],
			[127.077441, 37.496529],
			[127.077945, 37.496227]
		]
	},
	{
		"id": 9095852920,
		"lng": 127.047199,
		"lat": 37.569632,
		"line": "2호선",
		"railM": 11.33,
		"ring": "14/13974/6344/20/0",
		"path": [
			[127.047802, 37.568795],
			[127.047408, 37.569336],
			[127.047193, 37.5696]
		]
	},
	{
		"id": 9846707802,
		"lng": 127.060307,
		"lat": 37.48718,
		"line": "수인분당선",
		"railM": 11.78,
		"ring": "14/13974/6349/13/0",
		"path": [
			[127.059462, 37.48693],
			[127.060116, 37.487184],
			[127.061066, 37.487462],
			[127.062469, 37.487524]
		]
	},
	{
		"id": 10094890980,
		"lng": 127.085053,
		"lat": 36.990925,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13975/6377/3/2",
		"path": [
			[127.075285, 37.001407],
			[127.084706, 36.991643],
			[127.085423, 36.990893]
		]
	},
	{
		"id": 10094890990,
		"lng": 127.085778,
		"lat": 36.990445,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13975/6377/2/0",
		"path": [
			[127.085423, 36.990893],
			[127.08614, 36.990143],
			[127.09467, 36.981124]
		]
	},
	{
		"id": 10669463440,
		"lng": 127.046314,
		"lat": 37.579789,
		"line": "수인분당선",
		"railM": 18.78,
		"ring": "14/13974/6343/34/1",
		"path": [[127.047296, 37.580893], [127.045638, 37.577694]]
	},
	{
		"id": 10836923400,
		"lng": 126.91351,
		"lat": 37.517238,
		"line": "1호선",
		"railM": 11.3,
		"ring": "14/13967/6347/17/2",
		"path": [
			[126.911231, 37.516824],
			[126.912882, 37.51693],
			[126.914475, 37.517738]
		]
	},
	{
		"id": 11357771690,
		"lng": 126.95738,
		"lat": 37.492481,
		"line": "7호선",
		"railM": 11.48,
		"ring": "14/13969/6349/56/8",
		"path": [
			[126.965001, 37.488811],
			[126.95727, 37.492436],
			[126.956872, 37.492676],
			[126.956247, 37.493186]
		]
	},
	{
		"id": 12581035260,
		"lng": 127.042978,
		"lat": 37.560032,
		"line": "2호선",
		"railM": 11.33,
		"ring": "14/13973/6345/7/10",
		"path": [
			[127.042189, 37.560772],
			[127.042798, 37.56029],
			[127.043106, 37.55976],
			[127.043518, 37.556749]
		]
	},
	{
		"id": 12896330050,
		"lng": 126.913928,
		"lat": 37.619209,
		"line": "GTX-A",
		"railM": 15.92,
		"ring": "14/13968/6341/16/0",
		"path": [[126.914028, 37.619274], [126.913961, 37.619279]]
	},
	{
		"id": 13010782070,
		"lng": 126.975332,
		"lat": 37.398262,
		"line": "4호선",
		"railM": 11.39,
		"ring": "14/13970/6354/8/2",
		"path": [
			[126.976624, 37.39963],
			[126.976066, 37.398927],
			[126.975691, 37.398582],
			[126.974828, 37.397982],
			[126.974375, 37.397758]
		]
	},
	{
		"id": 14728374650,
		"lng": 127.027338,
		"lat": 37.605328,
		"line": "4호선",
		"railM": 11.39,
		"ring": "14/13973/6342/56/2",
		"path": [[127.027065, 37.605445], [127.027032, 37.605398]]
	}
];
// dist/web/city/buildings.mjs
var buildings_exports = /* @__PURE__ */ __exportAll({
	CityBuildings: () => CityBuildings,
	MAT_SLOTS: () => 44,
	MODEL_SKINS: () => MODEL_SKINS,
	ROOF_SLOTS: () => 76,
	TileBuilder: () => TileBuilder,
	XR_GH: () => 40,
	XR_GW: () => 32,
	classifyBuilding: () => classifyBuilding,
	farFirstDrops: () => farFirstDrops,
	readmitHeld: () => readmitHeld,
	sameBytes: () => sameBytes,
	xrayCells: () => xrayCells,
	xrayFeather: () => xrayFeather
});
var GLASS_PULL = 1 << 20;
var CELL_JOIN = 2e3;
var INST_JOIN = 12e3;
function seenRuns(part, seen, join) {
	const out = [];
	for (let k = 0; k < part.length; k += 3) {
		if (!seen[part[k]]) continue;
		const a = part[k + 1], b = a + part[k + 2], last = out[out.length - 1];
		if (last && a - last[1] <= join) last[1] = b;
		else out.push([a, b]);
	}
	return out;
}
function farFirstDrops(inView, maxBytes) {
	let bytes = 0;
	for (const e of inView) bytes += e.bytes || 0;
	if (bytes <= maxBytes) return [];
	const ready = inView.filter((e) => e.state === "ready").sort((a, b) => b.prio - a.prio), drops = [];
	for (const e of ready.slice(0, -1)) {
		if (bytes <= maxBytes) break;
		drops.push(e);
		bytes -= e.bytes || 0;
	}
	return drops;
}
function readmitHeld(held, over, inViewBytes, maxBytes) {
	if (inViewBytes == null) return [];
	let used = inViewBytes;
	const keys = [];
	for (const h of [...held].sort((a, b) => a.prio - b.prio)) {
		const size = over.get(h.key) ?? 0;
		if (used + size > maxBytes) break;
		used += size;
		keys.push(h.key);
	}
	return keys;
}
var liftPacks = /* @__PURE__ */ new WeakMap();
function withPassageLift(pack) {
	let out = liftPacks.get(pack);
	if (!out) {
		out = {
			...pack,
			passageLift: true
		};
		liftPacks.set(pack, out);
	}
	return out;
}
var VS$13 = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_xy;layout(location=1) in float a_z;layout(location=2) in vec4 a_nk;layout(location=3) in float a_u;
layout(location=4) in vec4 a_wall;layout(location=5) in vec4 a_bld;layout(location=6) in vec4 a_misc;
uniform mat4 u_matrix;uniform float u_mpu;uniform vec2 u_wo;uniform float u_S;uniform float u_grow;uniform vec2 u_detail;uniform float u_maxH;uniform vec2 u_low;
out vec3 v_n;out float v_z;out float v_u;out vec2 v_wm;flat out vec4 v_wall;flat out vec4 v_bld;flat out vec4 v_misc;flat out float v_kind;
#ifdef WC_LINES
uniform vec4 u_xv;flat out float v_back;
#endif
void main(){
  float kind=floor(a_nk.w*127.0+0.5),H=(a_misc.z+mod(a_misc.w,64.0)*256.0)*0.1,z=a_z;
  if(kind==3.0)z=a_u+(a_z-a_u)*u_detail.x;   // roof plant grows out of the roof as the view comes closer
  if(kind==5.0)z=a_u+(a_z-a_u)*u_detail.y;   // awnings likewise
  if(kind==7.0){float z0=a_misc.y*0.2;z=z0+(a_z-z0)*u_detail.y;}   // 간판도(밑면 z0 에서 자라난다)
  z*=u_grow;
  vec4 pos=u_matrix*vec4(a_xy,z*u_mpu,1.0);
  if(H>=u_maxH)pos=vec4(0.0,0.0,2.0,1.0);   // the towers that are rides on the coaster: not drawn
  bool lateLow=H<u_low.x&&!(a_misc.w>=64.0&&a_misc.w<128.0)&&(a_bld.x+a_bld.y*256.0)/65536.0>=u_low.y;   // a_misc.w 64 비트(층수 없을 때) = 높이를 모르는 큰 건물: 저층으로 치지 않는다(mesh.mts keepLow)
  if(lateLow)pos=vec4(0.0,0.0,2.0,1.0);   // 저층(높이 u_low.x 미만): 확대해야 보인다 — 건물 씨앗 차례로 u_low.y 비율만(set lowRise)
#ifdef WC_LINES
  // 펜 그림: 카메라를 등진 벽은 윗변만 남긴 가는 띠로 접어 지붕 위로 조금 올린다 — 지붕 뒤쪽 끝의 펜 선(벽 자체는 지붕 뒤라 안 보인다)
  v_back=0.0;
  if(kind==0.0){
    vec2 along=vec2(-a_nk.y,a_nk.x);vec4 top=u_matrix*vec4(a_xy,H*u_grow*u_mpu,1.0),run=u_matrix*vec4(along,0.0,0.0),up=u_matrix*vec4(0.0,0.0,1.0,0.0);
    if(dot(top.xyw,cross(run.xyw,up.xyw))*WC_FACING<0.0){
      v_back=1.0;vec2 px=2.0/u_xv.xy,way=(run.xy*top.w-top.xy*run.w)/px;float len=(a_wall.y+a_wall.z*256.0)*0.05,reach=max(length(way),1e-9),room=len*u_mpu*reach/(top.w*top.w);way/=reach;   // room: 화면에서 이 변의 길이(px) — 작은 집은 선이 가늘고 삐침이 짧다
      float corner=a_u>len*0.5?step(128.0,a_wall.w):-mod(floor(a_wall.w/64.0),2.0);if((int(a_bld.w+0.5)&1)!=0)corner=0.0;
      bool high=a_z>H-0.05;vec2 side=vec2(-way.y,way.x);if(side.y<0.0)side=-side;
      pos=top;pos.xy+=(side*(high?mix(0.8,1.7,smoothstep(12.0,60.0,room)):-0.3)+way*corner*min(4.0,room*0.05))*px*top.w;pos.z-=6e-5*top.w;if(top.w<1e-5||room>1e5)pos=top;   // 카메라 뒤로 넘어간 꼭짓점: 띠를 접어 없앤다(그대로 두면 화면을 덮는다)
      if(H>=u_maxH||lateLow||u_grow<0.02)pos=vec4(0.0,0.0,2.0,1.0);
    }
  }
#endif
  gl_Position=pos;
  v_n=a_nk.xyz;v_z=z;v_u=a_u;v_wm=u_wo+a_xy*u_S;v_wall=a_wall;v_bld=a_bld;v_misc=a_misc;v_kind=kind;
}`;
var VS_DEPTH = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec2 a_xy;layout(location=1) in float a_z;layout(location=2) in uvec2 a_d;
uniform mat4 u_matrix;uniform float u_mpu;uniform float u_grow;uniform vec2 u_detail;uniform float u_maxH;uniform vec2 u_low;
out float v_z;flat out vec4 v_wall;flat out vec4 v_bld;flat out float v_kind;
void main(){
  uint cls=a_d.y>>29;float H=float((a_d.y>>16)&8191u)*0.1,z=a_z,a_u=uintBitsToFloat(a_d.x);
  float kind=cls==1u?3.0:cls==2u?5.0:cls==3u||cls==4u?7.0:cls==5u?6.0:0.0;
  if(kind==3.0)z=a_u+(a_z-a_u)*u_detail.x;
  if(kind==5.0)z=a_u+(a_z-a_u)*u_detail.y;
  if(kind==7.0){float z0=float(a_d.x)*0.2;z=z0+(a_z-z0)*u_detail.y;}
  z*=u_grow;
  vec4 pos=u_matrix*vec4(a_xy,z*u_mpu,1.0);
  if(H>=u_maxH)pos=vec4(0.0,0.0,2.0,1.0);
  if(H<u_low.x&&float(a_d.y&65535u)/65536.0>=u_low.y)pos=vec4(0.0,0.0,2.0,1.0);
  gl_Position=pos;
  v_z=z;v_kind=kind;v_wall=vec4(cls==4u?5.0:0.0,0.0,0.0,0.0);v_bld=cls==5u?vec4(0.0,0.0,float(a_d.x&255u),float((a_d.x>>8)&255u)):vec4(0.0);
}`;
var VS_SKIRT = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_t;layout(location=1) in vec4 a_p;layout(location=2) in vec2 a_l;layout(location=3) in vec4 a_e;layout(location=4) in vec4 a_f;
uniform mat4 u_matrix;uniform float u_mpu;uniform vec2 u_wo;uniform float u_S;uniform float u_grow;uniform vec4 u_sk;   // 처마: 높이(벽 → 끝), 끝 들림(내밀기 ×), 끝 두께
out vec3 v_n;out float v_z;out float v_u;out vec2 v_wm;flat out vec4 v_wall;flat out vec4 v_bld;flat out vec4 v_misc;flat out float v_kind;
vec2 D,N;
vec3 at(float sc,float t){
  float L=a_l.x,o=a_f.z*0.01;
  vec2 w=D*(sc*L),e=mix(N*(a_e.x*0.01)-D*(a_e.y*0.01),D*L+N*(a_e.z*0.01)+D*(a_e.w*0.01),sc);
  float lift=sc<0.5?mix(a_f.x,0.0,sc*2.0):mix(0.0,a_f.y,sc*2.0-1.0);
  return vec3(mix(w,e,t),-u_sk.x*(1.6*t-0.6*t*t)+(u_sk.y*o+lift*0.01)*t*t);
}
void main(){
  D=vec2(cos(a_p.w),sin(a_p.w));N=vec2(D.y,-D.x);
  float sc=a_t.x,t=a_t.y;int part=int(a_t.z+0.5);
  vec3 q=at(sc,t),n;
  if(part==0){float hs=sc<0.75?0.05:-0.05,ht=t<0.75?0.05:-0.05;vec3 a=(at(sc+hs,t)-q)*sign(hs),b=(at(sc,t+ht)-q)*sign(ht);n=normalize(cross(a,b));if(n.z<0.0)n=-n;}
  else{n=vec3(N,0.0);if(part==2)q.z-=u_sk.z;}
  float z=(a_p.z+q.z)*u_grow;vec2 xy=a_p.xy+q.xy*u_mpu;
  gl_Position=u_matrix*vec4(xy,z*u_mpu,1.0);
  float L=a_l.x;
  v_n=n;v_z=z;v_u=mix(a_l.y+sc*L,mix(a_l.y-a_e.y*0.01,a_l.y+L+a_e.w*0.01,sc),t);v_wm=u_wo+xy*u_S;
  v_wall=vec4(0.0);v_bld=vec4(0.0);v_misc=vec4(a_f.w,0.0,255.0,255.0);v_kind=8.0;
}`;
var VS_ROOF = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_t;layout(location=1) in vec4 a_p;layout(location=2) in vec4 a_q;layout(location=3) in vec4 a_r;layout(location=4) in vec2 a_h;layout(location=5) in vec4 a_s;layout(location=6) in vec4 a_d;
uniform mat4 u_matrix;uniform float u_mpu;uniform vec2 u_wo;uniform float u_S;uniform float u_grow;uniform vec4 u_rf;uniform vec4 u_rd;   // u_rf: 팔작 tg, 맞배 끝 내밀기, 초가 끝 두께, 기와 처마 끝 두께; u_rd: 용마루 반폭 · 위 · 아래, 추녀마루 폭
out vec3 v_n;out float v_z;out float v_u;out vec2 v_wm;flat out vec4 v_wall;flat out vec4 v_bld;flat out vec4 v_misc;flat out float v_kind;
float A,B,O,ZE,RI,AR,LI,KI,T1,AE,BE,XG,TG;int STY;bool TH;
float prof(float t){return TH?1.0-(1.0-t)*(1.0-t)*0.9-0.1*(1.0-t):0.45*t+0.55*t*t;}
float zOf(float t){return ZE+RI*prof(t);}
float X(float t){return STY==0?mix(AE,AR,t):STY==1?(t<TG?mix(AE,XG,t/TG):XG):AE;}
vec3 face(int f,float s,float t){   // 면 f 위 s(처마 따라 0..1), t(처마 0 … 용마루 1)
  float u=1.0-t;
  if(f<2){float sy=f==0?1.0:-1.0,c=abs(2.0*s-1.0),cl=STY==2?0.4:1.0;return vec3(mix(-sy,sy,s)*(X(t)+KI*u),sy*(BE+KI*c)*u,zOf(t)+cl*LI*c*u*u);}
  float sx=f==2?1.0:-1.0;return vec3(sx*(X(t)+KI*u),mix(sx,-sx,s)*(BE+KI)*u,zOf(t)+LI*u*u);
}
float rowT(int f,float j){if(STY==1)return j<0.5?0.0:j<1.5?TG*0.5:j<2.5?TG:1.0;return j<0.5?0.0:j<1.5?T1*0.5:T1;}
void main(){
  A=a_p.w;B=a_q.x;O=a_q.y;ZE=a_q.z;RI=a_q.w;AR=a_r.x;LI=a_r.y;KI=a_r.z;T1=a_r.w;TG=u_rf.x;
  STY=int(a_s.x+0.5);TH=a_s.y>0.5;AE=STY==2?A+u_rf.y:A+O;BE=B+O;XG=max(0.35*AE,AE-BE*TG);
  int part=int(a_t.x+0.5);float i=a_t.y,j=a_t.z;
  vec3 p=vec3(0.0),n=vec3(0.0,0.0,1.0);float U=0.0,kind=TH?11.0:8.0,H=a_h.y,mx=a_s.z,my=clamp(floor(a_h.x*20.0+0.5),0.0,255.0);bool off=false;
  if(part<4){
    off=part>=2&&STY==2;
    float s=part<2?i*0.5:i,t=rowT(part,j);p=face(part,s,t);U=part<2?p.x:p.y;
    float h=0.02,s0=max(s-h,0.0),s1=min(s+h,1.0),tt=min(t,0.96),t0=max(tt-h,0.0),t1=tt+h;
    n=normalize(cross(face(part,s1,tt)-face(part,s0,tt),face(part,s,t1)-face(part,s,t0)));if(n.z<0.0)n=-n;
  }else if(part<6){   // 합각(팔작) · 박공벽(맞배): 회벽 삼각, 지붕 곡선을 따라
    off=STY==0;float sx=part==4?1.0:-1.0,x,t0,wk;
    if(STY==1){x=sx*(XG-0.3);t0=TG;wk=0.87;}else{x=sx*A;t0=max(0.0,1.0-B/BE);wk=1.0;}
    float ts=i<1.5?t0:i<3.5?(t0+1.0)*0.5:1.0,y=BE*(1.0-ts)*wk*(mod(i,2.0)<0.5?-1.0:1.0);
    p=vec3(x,i>3.5&&i<4.5?0.0:y,zOf(ts)-0.12);
    if(i>4.5){if(STY==2)p=vec3(x,i<5.5?-B:B,a_h.x);else p=vec3(x,BE*(1.0-t0)*wk*(i<5.5?-1.0:1.0),zOf(t0)-0.12);}
    n=vec3(sx,0.0,0.0);U=p.y;kind=10.0;
    float zA=zOf(1.0)-0.12,zB=STY==1?zOf(TG)-0.12:a_h.x;H=zA;mx=clamp(floor((zA-zB)*20.0+0.5),1.0,255.0);my=1.0;
  }else if(part==6){   // 용마루
    float R=STY==1?max(0.35*AE,AE-BE*0.5):STY==2?A+u_rf.y:AR,L=R+(STY==0?0.3:0.15),w=u_rd.x,zr=ZE+RI,z0=zr-u_rd.z,z1=zr+u_rd.y;
    off=T1<0.999||TH||R<=0.2;
    float q=floor(i/4.0),c=mod(i,4.0),x=(c==0.0||c==3.0)?-L:L;
    if(q<1.5){float sy=q<0.5?-1.0:1.0;p=vec3(x,sy*w,c<1.5?z0:z1);n=vec3(0.0,sy,0.0);}
    else{p=vec3(x,c<1.5?-w:w,z1);n=vec3(0.0,0.0,1.0);}
    U=x;
  }else if(part==7){   // 초가 끝 두께
    off=!TH;int f=int(i/4.0);float e=mod(floor(i/2.0),2.0);p=face(f,e,0.0);if(mod(i,2.0)>0.5)p.z-=u_rf.z;
    n=f<2?vec3(0.0,f==0?1.0:-1.0,0.0):vec3(f==2?1.0:-1.0,0.0,0.0);U=f<2?p.x:p.y;
  }else if(part<10){   // 가까이: 8 처마 밑면(벽 위 → 처마 끝 아래, 서까래는 FS), 9 기와 처마 끝 두께(와구토)
    float k=i;int f=0;float nn=3.0;
    if(k>=6.0){k-=6.0;f=1;if(k>=6.0){k-=6.0;f=2;nn=2.0;if(k>=4.0){k-=4.0;f=3;}}}
    bool second=k>=nn;float s=(second?k-nn:k)/(nn-1.0);
    off=(f>=2&&STY==2)||(part==9&&TH)||T1<0.999&&part==9;
    vec3 e0=face(f,s,0.0);float drop=TH?u_rf.z:u_rf.w;
    vec2 ow=f<2?vec2(0.0,f==0?1.0:-1.0):vec2(f==2?1.0:-1.0,0.0);
    if(part==8){
      vec2 w=f<2?vec2(mix(-1.0,1.0,f==0?s:1.0-s)*A,ow.y*B):vec2(ow.x*A,mix(1.0,-1.0,f==2?s:1.0-s)*B);
      p=second?vec3(e0.xy,e0.z-drop):vec3(w,a_h.x);n=normalize(vec3(ow*0.35,-1.0));
    }else{p=second?vec3(e0.xy,e0.z-drop):e0;n=vec3(ow,0.0);}
    U=f<2?p.x:p.y;
  }else if(part==11){   // 추녀마루: 네 귀의 사선 마루 — 귀에서 우진각은 용마루까지, 팔작은 합각 아래까지. 등이 솟은 띠
    int h=int(i/9.0);float q=floor(mod(i,9.0)/3.0),cc=mod(i,3.0);
    off=STY==2||TH;float tTop=STY==1?TG:T1,t=tTop*q*0.5,ss=(h==0||h==2)?0.0:1.0;int f=h<2?0:1;
    vec3 L0=face(f,ss,t),L1=face(f,ss,min(t+0.02,tTop)),L2=face(f,ss,max(t-0.02,0.0));vec2 dir=normalize((L1-L2).xy+vec2(1e-6));vec2 pp=vec2(-dir.y,dir.x);
    float w=u_rd.w*0.5;p=cc<0.5?L0+vec3(pp*w,0.02):cc<1.5?L0+vec3(0.0,0.0,u_rd.w*0.75):L0+vec3(-pp*w,0.02);
    n=normalize(cc<0.5?vec3(pp*0.7,1.0):cc<1.5?vec3(0.0,0.0,1.0):vec3(-pp*0.7,1.0));U=t*10.0;mx=4.0;
  }else{   // 10 망와: 용마루 양 끝에 선 막새
    float R=STY==1?max(0.35*AE,AE-BE*0.5):STY==2?A+u_rf.y:AR,L=R+(STY==0?0.3:0.15),w=u_rd.x+0.06,z1=ZE+RI+u_rd.y;
    off=T1<0.999||TH||R<=0.2;float e=i<3.5?-1.0:1.0,c=mod(i,4.0);
    p=vec3(e*L,(c==0.0||c==3.0)?-w:w,c<1.5?z1-0.08:z1+0.32);n=vec3(e,0.0,0.0);U=p.y;
  }
  float c=cos(a_p.z),sn=sin(a_p.z);mat2 R=mat2(c,sn,-sn,c);
  vec2 xy=a_p.xy+R*p.xy*u_mpu;float z=p.z*u_grow;
  gl_Position=off?vec4(0.0,0.0,2.0,1.0):u_matrix*vec4(xy,z*u_mpu,1.0);
  float Hq=min(65535.0,floor(H*10.0+0.5));
  v_n=vec3(R*n.xy,n.z);v_z=z;v_u=U;v_wm=u_wo+xy*u_S;v_wall=vec4(0.0);v_bld=vec4(a_d.x,a_d.y,0.0,0.0);v_misc=vec4(mx,my,mod(Hq,256.0),floor(Hq/256.0));v_kind=kind;
}`;
var VS_BOX = `#version 300 es
// (POSTS: city_hanok.mjs boxTemplate)
precision highp float;
layout(location=0) in vec3 a_t;layout(location=1) in vec4 a_p;layout(location=2) in vec4 a_q;layout(location=3) in vec4 a_w;layout(location=4) in vec4 a_d;
uniform mat4 u_matrix;uniform float u_mpu;uniform vec2 u_wo;uniform float u_S;uniform float u_grow;uniform float u_bay;uniform vec4 u_base;uniform vec4 u_post;   // u_base: 기단 높이(기와 · 초가), 기단이 벽 밖으로 나온 폭, 계단 폭; u_post: 기둥 폭 · 돌출, 받침목 폭 · 돌출
out vec3 v_n;out float v_z;out float v_u;out vec2 v_wm;flat out vec4 v_wall;flat out vec4 v_bld;flat out vec4 v_misc;flat out float v_kind;
void main(){
  int s=int(a_t.x+0.5);float e=a_t.y,A=a_p.w,B=a_q.x;bool off=false,solid=false;
  vec3 p,n;float l,U;float bh=a_w.x>0.5?u_base.y:u_base.x;
  if(s<4){
    vec2 C0=s==0?vec2(-A,-B):s==1?vec2(A,-B):s==2?vec2(A,B):vec2(-A,B),C1=s==0?vec2(A,-B):s==1?vec2(A,B):s==2?vec2(-A,B):vec2(-A,-B);
    l=length(C1-C0);vec2 d=(C1-C0)/l;p=vec3(mix(C0,C1,e),a_t.z>0.5?a_q.z:a_q.y);n=vec3(d.y,-d.x,0.0);U=e*l;
  }else{   // 가까이: 기단(집 둘레 돌 단)과 긴 면 하나의 돌계단 두 단 — 집(종류 0 · 1)의 바닥에만
    off=a_w.x>1.5||a_q.y>0.01;float pa=A+u_base.z,pb=B+u_base.z,k=e,c=mod(k,4.0);
    if(s==4){
      if(k<15.5){int q=int(k/4.0);vec2 C0=q==0?vec2(-pa,-pb):q==1?vec2(pa,-pb):q==2?vec2(pa,pb):vec2(-pa,pb),C1=q==0?vec2(pa,-pb):q==1?vec2(pa,pb):q==2?vec2(-pa,pb):vec2(-pa,-pb);
        l=length(C1-C0);vec2 d=(C1-C0)/l;float ee=(c==1.0||c==2.0)?1.0:0.0;p=vec3(mix(C0,C1,ee),c<1.5?0.0:bh);n=vec3(d.y,-d.x,0.0);U=ee*l;}
      else{p=vec3((c==0.0||c==3.0)?-pa:pa,c<1.5?-pb:pb,bh);n=vec3(0.0,0.0,1.0);U=p.x;l=2.0*pa;}
    }else if(s==5){
      float st=floor(k/16.0),fc=floor(mod(k,16.0)/4.0),sy=mod(a_w.w,2.0)<0.5?-1.0:1.0,hw=min(u_base.w,A)*0.5,z1=bh*(st+1.0)/3.0,y0=sy*pb,y1=sy*(pb+u_base.z*(2.0-st));
      off=off||A<1.2;
      if(fc<0.5){p=vec3((c==0.0||c==3.0)?-hw:hw,y1,c<1.5?0.0:z1);n=vec3(0.0,sy,0.0);}
      else if(fc<2.5){float x=fc<1.5?-hw:hw;p=vec3(x,(c==0.0||c==3.0)?y0:y1,c<1.5?0.0:z1);n=vec3(fc<1.5?-1.0:1.0,0.0,0.0);}
      else{p=vec3((c==0.0||c==3.0)?-hw:hw,(c<1.5)?y0:y1,z1);n=vec3(0.0,0.0,1.0);}
      U=p.x+hw;l=2.0*hw;
    }else{   // 기둥 · 받침목: 벽 한 면(s-6)의 칸 줄마다, 집(종류 0 · 1)과 위층(3)만
      int sd=s-6;float kk=e,c2=a_t.z;
      vec2 C0=sd==0?vec2(-A,-B):sd==1?vec2(A,-B):sd==2?vec2(A,B):vec2(-A,B),C1=sd==0?vec2(A,-B):sd==1?vec2(A,B):sd==2?vec2(-A,B):vec2(-A,-B);
      l=length(C1-C0);vec2 d=(C1-C0)/l,nn=vec2(d.y,-d.x);float bays=max(1.0,floor(l/u_bay+0.5));
      off=a_w.x>1.5&&a_w.x<2.5||kk>bays||bays>float(11);
      vec2 at=C0+d*(l*kk/bays);float zb=a_q.y+(a_w.x<1.5?bh:0.0),zt=a_q.z;
      float fc=floor(c2/4.0),cc=mod(c2,4.0),sx=(cc==0.0||cc==3.0)?-1.0:1.0,up=cc<1.5?0.0:1.0;
      float w=fc<3.0?u_post.x*0.5:u_post.z*0.5,po=fc<3.0?u_post.y:u_post.w,z0=fc<3.0?zb:zt-0.26,z1=fc<3.0?zt-0.05:zt-0.12;
      float fq=fc<3.0?fc:fc-3.0;
      if(fq<0.5){p=vec3(at+d*(sx*w)+nn*po,mix(z0,z1,up));n=vec3(nn,0.0);}
      else if(fq<2.5){float sg=fq<1.5?-1.0:1.0;p=vec3(at+d*(sg*w)+nn*(sx<0.0?0.0:po),mix(z0,z1,up));n=vec3(d*sg,0.0);}
      else{p=vec3(at+d*(sx*w)+nn*(up<0.5?0.0:po),z0);n=vec3(0.0,0.0,-1.0);}
      U=0.0;solid=true;
    }
  }
  float c=cos(a_p.z),sn=sin(a_p.z);mat2 R=mat2(c,sn,-sn,c);
  vec2 xy=a_p.xy+R*p.xy*u_mpu;float z=p.z*u_grow;
  gl_Position=off?vec4(0.0,0.0,2.0,1.0):u_matrix*vec4(xy,z*u_mpu,1.0);
  float lq=min(65535.0,floor(l*20.0+0.5)),w3=a_w.x>=2.0?clamp(floor(a_q.w*20.0+0.5),1.0,255.0):mod(float(s)*5.0+a_w.w,16.0),Hq=min(65535.0,floor(a_q.z*10.0+0.5));
  v_n=vec3(R*n.xy,n.z);v_z=z;v_u=U;v_wm=u_wo+xy*u_S;
  v_wall=vec4(max(1.0,floor(l/u_bay+0.5)),mod(lq,256.0),floor(lq/256.0),w3);float door=(s==(mod(a_w.w,2.0)<0.5?0:2)&&a_w.x<1.5&&a_q.y<0.01&&A>=1.2)?1.0:0.0;   // 계단 앞 칸은 문
  v_bld=vec4(a_d.x,a_d.y,a_w.x,solid?2.0:door);v_misc=vec4(a_w.y,a_w.z,mod(Hq,256.0),floor(Hq/256.0));v_kind=9.0;
}`;
var XR_N = 48;
var XR_UNIT = 13;
var XR_GLSL = `uniform vec4 u_xr[${XR_N}];uniform vec2 u_xd[${XR_N}];uniform int u_xn;uniform vec4 u_xv;uniform highp usampler2D u_xm;
float xray(){
  if(u_xn<=0)return 0.0;
  vec2 p=gl_FragCoord.xy/u_xv.xy*2.0-1.0,fe=u_xv.z*2.0/u_xv.xy;float f=0.0;
  ivec2 cell=ivec2(gl_FragCoord.xy/u_xv.xy*vec2(32.0,40.0));
  for(int k=0;k<${XR_N};k++){int i=int(texelFetch(u_xm,ivec2(cell.x,cell.y+k*40),0).r)-1;if(i<0)break;if(gl_FragCoord.z>=u_xd[i].x)continue;vec4 r=u_xr[i];
    vec2 a=smoothstep(r.xy-fe,r.xy,p)*(1.0-smoothstep(r.zw,r.zw+fe,p));f=max(f,a.x*a.y*u_xd[i].y);}
  return f;
}`;
var VS_MODEL = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_t;layout(location=1) in vec3 a_tn;layout(location=2) in float a_tb;layout(location=3) in float a_ks;
layout(location=4) in vec4 i_a;layout(location=5) in vec4 i_b;layout(location=6) in vec4 i_c;layout(location=7) in vec4 i_d;
uniform mat4 u_matrix;uniform float u_mpu;uniform vec2 u_wo;uniform float u_S;uniform float u_grow;uniform vec2 u_detail;uniform float u_ztop;   // u_ztop > 0: 가림 상자(깊이 패스) — 상자 높이를 그 템플릿 꼭대기로
out vec3 v_n;out float v_z;out float v_u;out vec2 v_wm;flat out vec4 v_wall;flat out vec4 v_bld;flat out vec4 v_misc;flat out float v_kind;
#ifdef SKIN
out vec3 v_mp;flat out vec3 v_mn;   // 면 무늬 자리: 모형 좌표(m) · 그 면의 방향
#endif
void main(){
  vec2 U=vec2(i_a.w,i_b.x),V=vec2(-U.y,U.x);float HX=i_b.y,HY=i_b.z,s=i_b.w;
  vec3 at=a_t;if(u_ztop>0.0)at.z*=u_ztop;
  float kind=floor(a_ks/16.0+0.001),slot=a_ks-kind*16.0,zb=i_a.z+a_tb*s,z=i_a.z+at.z*s;
  if(kind==3.0)z=zb+(z-zb)*u_detail.x;   // 작은 기계 · 테두리 · 빛은 보통 건물처럼 가까이서 자란다
  if(kind==5.0||kind==7.0)z=zb+(z-zb)*u_detail.y;
  z*=u_grow;
  vec2 xy=i_a.xy+(U*(at.x*HX)+V*(at.y*HY))*u_mpu;
  gl_Position=u_matrix*vec4(xy,z*u_mpu,1.0);
  vec3 n=normalize(vec3(a_tn.x/HX,a_tn.y/HY,a_tn.z/s));
  v_n=vec3(U*n.x+V*n.y,n.z);v_z=z;v_u=kind==1.0?0.0:zb;v_wm=u_wo+xy*u_S;v_wall=vec4(0.0);v_bld=i_d;
  v_misc=vec4(kind==0.0?i_c.x:kind==1.0?i_c.y:slot,kind==7.0?zb/0.2:0.0,i_c.z,i_c.w);v_kind=kind;
#ifdef SKIN
  v_mp=vec3(at.x*HX,at.y*HY,at.z*s);v_mn=n;
#endif
}`;
var MODEL_SKINS = {
	steel: 1,
	flesh: 2,
	gold: 3
};
var hanokShader = (src) => src.replace("\n", "\n#define HANOK 1\n");
var skinned = (src, skin) => skin ? src.replace("\n", `\n#define SKIN ${skin}\n`) : src;
var FS_DEPTH = `#version 300 es
precision highp float;in float v_z;flat in vec4 v_bld;flat in vec4 v_wall;flat in float v_kind;uniform vec4 u_through;uniform vec4 u_thBand;out vec4 o;
${XR_GLSL}
void main(){
  if(int(v_kind+0.5)==7&&int(v_wall.x+0.5)>=5)discard;   // 학교 옥상 글자(판 없음 · 앞면 5 · 옆면 6): 깊이를 안 쓴다 — 보이지 않는 판이 뒤 열차를 가리지 않게
  if(xray()>0.5)discard;   // a building hiding a station or a train: no depth there, so the train canvas draws them (the glass pass tints them after)
  if(u_through.w>0.5&&int(v_kind+0.5)==6){   // a wall piece the viaduct passes through (kind 6): its glass band writes no depth, so the deck and the trains show through it
    int rq=((int(v_bld.z+0.5)>>6)&3)*16+(int(v_bld.w+0.5)>>4);float rail=u_through.x+float(rq)*u_through.y;   // the deck's rail height there (6 bits)
    if(v_z>rail-u_thBand.x&&v_z<rail+u_thBand.y)discard;}
  o=vec4(0.0);
}`;
var FS$11 = `#version 300 es
precision highp float;
in vec3 v_n;in float v_z;in float v_u;in vec2 v_wm;flat in vec4 v_wall;flat in vec4 v_bld;flat in vec4 v_misc;flat in float v_kind;
uniform vec4 u_tA[6];uniform vec4 u_tB[6];uniform vec4 u_tC[6];uniform vec4 u_tD[6];uniform vec4 u_tE[6];uniform vec4 u_tF[6];uniform vec4 u_tG[6];
uniform vec3 u_mwall[44];uniform vec3 u_mglass[44];uniform vec4 u_mfac[44];uniform float u_mbay[44];uniform vec3 u_roofPal[76];
uniform vec3 u_hk[8];uniform vec3 u_hk2[7];uniform vec3 u_giwa[4];uniform vec4 u_hkP;uniform vec2 u_hkE;uniform vec4 u_hkG[2];   // 조선 모드: wood, plaster, paper, stone, 담장, the eave's underside, lit paper, ridge; 초가 ×3, 흙벽, 돌담 ×2, 고층 유리창; 기와 ×3; platform height, post width, 창호 share, lit share; lit paper's emission; 고층 처마 무리(city_hanok.mjs skirtGroups: 폭, 사이, 모서리 몫 · 최소 · 최대, 가운데 최소)
uniform vec4 u_ground[6];uniform vec3 u_pitched[3];uniform vec3 u_awning[3];uniform vec3 u_sign[8];uniform vec3 u_signInk[2];uniform float u_signNight;uniform sampler2D u_signText;uniform float u_signHW[64];uniform float u_signVL[24];uniform float u_signOn;uniform sampler2D u_nameText;uniform vec4 u_name[16];uniform vec3 u_pub[12];uniform vec3 u_equip;uniform vec3 u_lit[3];uniform vec3 u_litMean[6];
uniform vec3 u_sun;uniform vec3 u_lightCol;uniform vec4 u_shade;uniform vec4 u_nightUp;uniform vec4 u_nightK;uniform vec2 u_nightF;uniform vec2 u_ao;uniform vec4 u_refl;uniform vec4 u_reflB;uniform vec3 u_sky[2];uniform vec4 u_art;uniform vec3 u_artTop;uniform vec4 u_artBelt;uniform vec4 u_artDim;uniform vec4 u_artDL;uniform vec4 u_reflH;uniform vec4 u_reflD;uniform vec2 u_lodPx;uniform float u_debug;uniform float u_door;uniform float u_litLand;   // u_door: 1층 문(팩 groundDoors) — 0 끔(옛 1층 창) · 1 켬
${XR_GLSL}
uniform vec4 u_xa;   // the glass pass: opacity, outline opacity, outline width (px)
uniform vec4 u_through;uniform vec4 u_thBand;uniform vec3 u_thGlass;uniform vec3 u_thFrame;uniform vec3 u_thInside;uniform vec3 u_thMix;   // buildings the viaduct passes through: rail height code base/step (m) + depth-open flag; band below/above, post width/spacing; glass, posts, the lit hall by day; sky mix, hall mix by day, night brightness relative to the type's lit windows
out vec4 o;
#ifdef HANOK
#define LIT_ON true   // 조선은 밤 불빛 셈을 낮에도 둔다: 셰이더 구성이 바뀌면 처마 가장자리 화소가 달라진다(2026-12-27)
#else
#define LIT_ON night
#endif
float hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
// coverage of {fract(x) in [a,b]} box-filtered over a pixel w wide (cell units): windows never alias or moiré
float pint(float x,float a,float b){float f=floor(x),r=x-f;return f*(b-a)+clamp(r-a,0.0,b-a);}
float pulse(float x,float a,float b,float w){w=max(w,1e-4);return (pint(x+w*.5,a,b)-pint(x-w*.5,a,b))/w;}
// 되풀이 없는 한 구간 [a,b] 의 덮임(픽셀 폭 w 로 거른 값)
float seg(float x,float a,float b,float w){w=max(w,1e-4);return (clamp(x+w*.5,a,b)-clamp(x-w*.5,a,b))/w;}
vec3 toSrgb(vec3 c){return pow(max(c,0.0),vec3(1.0/2.2));}
float lum(vec3 c){return dot(c,vec3(0.2126,0.7152,0.0722));}
// CIE L* of a linear luminance, and the factor that moves a colour's L* by dL: the pack's ΔL* values land on the screen as written
float lstar(float Y){return Y>0.008856?116.0*pow(Y,1.0/3.0)-16.0:903.3*Y;}
float yOfL(float L){return L>8.0?pow((L+16.0)/116.0,3.0):L/903.3;}
float dlMul(float Y,float dL){Y=max(Y,1e-3);return clamp(yOfL(max(0.0,lstar(Y)+dL))/Y,0.25,4.0);}
#ifdef SKIN
// 스타크래프트 모형의 면 무늬(팩 race.skin — 1 강철 판 · 2 살 · 3 금판): 꼭짓점을 늘리지 않고 가까이서만 보인다. 선은 픽셀 폭으로 걸러 멀면 저절로 옅어진다
in vec3 v_mp;flat in vec3 v_mn;
float soft(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(vec3(i,3.0)),hash(vec3(i+vec2(1.0,0.0),3.0)),f.x),mix(hash(vec3(i+vec2(0.0,1.0),3.0)),hash(vec3(i+1.0,3.0)),f.x),f.y);}
vec3 skin(vec3 col,vec3 glow,float seed){
  bool up=abs(v_mn.z)>0.6;vec2 p=v_mp.xy,w=max(fwidth(v_mp.xy).xx+fwidth(v_mp.xy).yy,vec2(1e-4));float side=0.0,wz=max(fwidth(v_mp.z),1e-4);
  if(!up){p=vec2(dot(v_mp.xy,normalize(vec2(-v_mn.y,v_mn.x))),v_mp.z);w.y=wz;side=floor(atan(v_mn.y,v_mn.x)*2.0+0.5);}   // (위를 보는 면은 atan(0,0) — 셈하지 않는다)
#if SKIN == 1
  vec2 c=vec2(2.3,1.5);p.x+=0.5*c.x*mod(floor(p.y/c.y),2.0);vec2 q=p/c,g=w/c,id=floor(q),f=fract(q);
  float h=hash(vec3(id,seed+side)),h2=hash(vec3(id,seed+side+9.0)),near=1.0-smoothstep(0.35,0.9,max(g.x,g.y));
  float seam=max(pulse(q.x,0.0,0.06,g.x),pulse(q.y,0.0,0.09,g.y)),lip=max(pulse(q.x,0.06,0.11,g.x),pulse(q.y,0.09,0.17,g.y))*(1.0-seam);
  col*=1.0+near*(0.26*(h-0.5));
  float slat=h2>0.76?pulse(q.x,0.2,0.84,g.x)*pulse(q.y,0.26,0.84,g.y):0.0;
  if(up)col*=1.0-near*slat*(0.18+0.4*pulse(p.y/0.3,0.0,0.5,w.y/0.3));   // 윗면: 환기 살
  else{float win=slat*step(0.7,v_mp.z);col=mix(col,h<0.55?glow:col*0.3,near*win*0.9);}   // 옆면: 불 켜진 창 · 어두운 창
  col*=1.0-0.5*seam*near+0.16*lip*near;
  if(!up)col*=mix(0.76,1.0,smoothstep(0.0,1.3,v_mp.z));   // 발치 때
#elif SKIN == 2
  float near=1.0-smoothstep(0.25,0.8,max(w.x,w.y));vec2 q=p+0.55*vec2(soft(p*0.7+seed),soft(p*0.7+seed+7.0));
  float fold=abs(sin(q.x*2.1+1.3*sin(q.y*0.9+seed))),vein=1.0-smoothstep(0.0,0.3+1.5*w.x,fold),m=soft(q*1.5+side);
  col*=1.0+near*(0.5*(m-0.5)-0.4*vein+0.14*smoothstep(0.75,1.0,fold));
  vec2 s=q/1.9,id=floor(s),o=fract(s)-0.5-0.3*(vec2(hash(vec3(id,1.0)),hash(vec3(id,2.0)))-0.5);float d=length(o)*1.9,r=0.2+0.22*hash(vec3(id,4.0));
  if(hash(vec3(id,seed+side))>0.72){float e=w.x+0.05;col*=1.0-0.45*near*(1.0-smoothstep(r,r+0.14+e,d));col=mix(col,glow,0.8*near*(1.0-smoothstep(r-0.1-e,r-0.05+e,d)));}   // 빛나는 물집
  if(!up)col*=mix(0.66,1.06,smoothstep(0.0,2.2,v_mp.z));
#else
  vec2 c=vec2(2.8,2.0),q=p/c,g=w/c,id=floor(q),f=fract(q)-0.5;float near=1.0-smoothstep(0.35,0.9,max(g.x,g.y)),h=hash(vec3(id,seed+side));
  float line=max(pulse(q.x,0.0,0.05,g.x),pulse(q.y,0.0,0.07,g.y)),trim=max(pulse(q.x,0.05,0.13,g.x),pulse(q.y,0.07,0.18,g.y))*(1.0-line);
  col*=1.0+near*(0.16*(h-0.5)-0.46*line+0.3*trim);
  if(h>0.52){float d=abs(f.x-0.06)*1.25+abs(f.y-0.08),e=max(g.x,g.y);   // 마름모 새김 · 가운데 푸른 빛
    col*=1.0-0.36*near*(smoothstep(0.30-e,0.30,d)-smoothstep(0.36,0.36+e,d));col=mix(col,glow,0.9*near*(1.0-smoothstep(0.13-e*0.5,0.13+e*0.5,d)));}
  if(!up)col*=mix(0.8,1.05,smoothstep(0.0,1.8,v_mp.z));
#endif
  return col;
}
#endif
#ifdef VILLAGE${VILLAGE_GLSL}#endif
#ifdef WATERCOLOR${WATERCOLOR_GLSL}#endif
void shade(){
  int kind=int(v_kind+0.5),tv=int(v_bld.z+0.5),type=tv&7,crown=(tv>>3)&3,flags=int(v_bld.w+0.5),slot=int(v_misc.x+0.5);bool famFac=(tv&32)!=0;
  float seed=v_bld.x+v_bld.y*256.0,H=(v_misc.z+mod(v_misc.w,64.0)*256.0)*0.1,storeys=v_misc.w>=128.0?v_misc.y:0.0;   // storeys: 국토부 층수(a_misc.w 맨 윗 비트가 켜졌을 때 a_misc.y — mesh.mts storeyRows)
  bool night=u_shade.z>0.5;
  vec3 n=normalize(v_n);
  // light: a world direction; faces away from it at most u_shade.x darker (linear), roofs up to u_shade.y brighter
  float el=u_sun.z,horiz=max(0.3,sqrt(max(0.0,1.0-el*el))),k=clamp(max(0.0,dot(n,u_sun))/horiz,0.0,1.0);
  float shade=n.z>0.6?1.0+u_shade.y*max(0.0,el)*(0.3+0.7*n.z):1.0-u_shade.x*(1.0-k);
  vec3 light=u_lightCol*shade,col;
  if(kind==6){   // a wall piece the viaduct passes through (the portal the mesh cut around its path; its rail height in 6 bits): the floor it crosses is a glass hall — thin posts, the sky in the glass and the lit hall by day; by night lit like the type's windows, a little brighter
    float rail=u_through.x+float(((tv>>6)&3)*16+(flags>>4))*u_through.y;
    if(v_z>rail-u_thBand.x&&v_z<rail+u_thBand.y){
      float mu=v_u/u_thBand.w,mw=0.5*u_thBand.z/u_thBand.w,post=pulse(mu+0.5,0.5-mw,0.5+mw,fwidth(mu));
      vec3 g;
      if(night)g=u_litMean[type]*u_tE[type].x*u_thMix.z;
      else{g=mix(u_thGlass*mix(u_refl.x,u_refl.y,k),mix(u_sky[0],u_sky[1],0.5),u_thMix.x);g=mix(g,u_thInside,u_thMix.y);}
      col=mix(g,u_thFrame*light,post);
      o=vec4(toSrgb(col),1.0);return;
    }
  }
#ifdef VILLAGE
  if(kind==0||kind==1||kind==2||kind==3||kind==4||kind==6){   // 게임 마을(레트로): 벽 · 지붕 · 옥상 물건
    float span=(v_wall.y+v_wall.z*256.0)*0.05;
    if(kind==1)col=villageRoof(u_roofPal[slot],vec3(0.0,0.0,1.0),0.0,v_z,H,0.0,v_wm,seed,light)*u_nightF.y;
    else if(kind==4)col=villageRoof(u_pitched[slot],n,v_u,v_z,H,H-villageRise(H)-v_wall.x*0.05,v_wm,seed,light)*u_nightF.y;
    else if(kind==3)col=villageTop(slot,light)*u_nightF.y;
    else col=villageWall(u_mwall[slot],v_u,v_z,H,span,(flags&1)==0,kind==2||v_wall.x<0.5,seed,mod(v_wall.w,16.0),night,light);
    o=vec4(toSrgb(col),1.0);return;
  }
#endif
  if(kind==1){   // flat roof: its colour slot (family roof, the type's variants, the membrane or the plain roof); its axis angle in v_u
    vec3 mat=u_roofPal[slot];
    if((flags&2)!=0){vec2 c=floor(v_wm/10.0);mat*=0.965+0.07*hash(vec3(c,seed));}   // merged low-rise: roof panels
    if(type==4){float a=v_u;float p=dot(v_wm,vec2(cos(a),sin(a)))/4.0;mat*=1.0-0.08*pulse(p,0.0,0.5,fwidth(p));}   // industrial: panel lines
    col=mat*light*u_nightF.y;   // (u_nightF.y: 밤 불빛의 지붕 빛 — 끄면 1)
  }else if(kind==3){col=u_equip*light*u_nightF.y;}
  else if(kind==4){col=u_pitched[slot]*light*u_nightF.y;}
  else if(kind==5){col=u_awning[slot]*light;}
#ifdef HANOK
  else if(kind==8){   // 조선: 기와 — the joints between the tile rows down the slope (v_u: along the eave, m), the ridge dark; underneath, the eave's rafters. slot 3: the 목탑's golden 상륜
    if(slot==3)col=u_giwa[3]*u_lightCol*(0.7+0.45*clamp(dot(n,u_sun),0.0,1.0));
    else if(n.z<-0.2){float p=v_u/0.32;col=u_hk[5]*u_lightCol*(0.55+0.2*k)*mix(1.0,1.9,pulse(p,0.0,0.45,fwidth(p)));}   // 처마 밑: 어두운 바탕에 서까래 줄
    else if(abs(n.z)<0.3){   // 처마 끝 두께(고층 처마): 기와 끝의 와구토 — 어두운 바탕에 흰 점줄
      float p=v_u/0.3;col=mix(u_giwa[slot<3?slot:0]*0.7,u_hk[1]*0.85,0.38*pulse(p,0.12,0.5,fwidth(p)))*light;   // (Codex 3차: 흰 점이 빗살처럼 튀지 않게)
    }
    else{
      vec3 g=slot==4?u_hk[7]:u_giwa[slot<3?slot:0];float p=v_u/0.3;if(slot!=4)g*=1.0-0.08*pulse(p,0.0,0.38,fwidth(p));   // (Codex 2차: 골 명암 5~8 %; slot 4: 추녀마루)
      if(v_z>H-0.30)g=u_hk[7];   // 용마루 (H: its top; a skirt carries none)
      else if(v_z<v_misc.y*0.05-0.03)g=mix(g,u_hk[1],0.8);   // 와구토: the white line along the eave (below the wall's top: the eave's edge, thinning up the lifted corners)
      col=g*u_lightCol*(0.62+0.5*clamp(dot(n,u_sun),0.0,1.0));
    }
  }
  else if(kind==11){   // 조선: 초가 — straw streaks down the slope (fading out where they would shimmer), the thick cut edge darker, the 용마름 at the top
    vec3 g=u_hk2[slot<3?slot:0];float sw=0.14/max(fwidth(v_u),1e-4);
    g*=mix(1.0,0.94+0.1*hash(vec3(floor(v_u/0.14),seed,3.0)),smoothstep(1.0,3.0,sw));   // (Codex 3차: 줄무늬 대비 절반 — 나무판처럼 보이지 않게)
    if(n.z<0.3)g*=0.72;
    if(v_z>H-0.35)g*=0.8;
    col=g*u_lightCol*(0.62+0.5*clamp(dot(n,u_sun),0.0,1.0));
  }
  else if(kind==12){   // 조선: 돌담 — fieldstones of uneven size in staggered courses, dark joints (the top: stones seen from above)
    vec2 q=n.z>0.5?v_wm/vec2(0.5,0.4):vec2(v_u/0.5,v_z/0.32);float row=floor(q.y);q.x+=hash(vec3(row,seed,7.0));
    vec2 c=floor(q);float j=max(pulse(q.x,0.0,0.1,fwidth(q.x)),pulse(q.y,0.0,0.12,fwidth(q.y)));
    col=mix(u_hk2[4],u_hk2[5],hash(vec3(c,seed)))*(0.88+0.2*hash(vec3(c,seed+1.0)))*(1.0-0.35*j)*light;
  }
  else if(kind==9){   // 조선: 한옥 — the stone band at the foot (기단); above it 기둥 on the bay lines, 하인방 · 상인방, and 회벽 or 창호 between them; 창호 lit by night.
    // a_bld.z type: 0 a house, 1 a mud-walled 초가, 2 a tall body of storeys (a_wall.w: the storey, ×0.05 m), 3 one upper storey; H: the wall's top
    int wt=type;float st=v_wall.w*0.05;
    if((flags&2)!=0){col=u_hk[0]*light*(n.z<-0.5?0.62:1.0);}   // 입체 기둥 · 받침목(가까이)
    else if(n.z>0.5||(wt!=3&&v_z<u_hkP.x+0.01)){
      vec2 q=n.z>0.5?v_wm/vec2(0.9,0.45):vec2(v_u/0.9,v_z/0.28);q.x+=0.5*floor(q.y);
      float j=max(pulse(q.x,0.0,0.06,fwidth(q.x)),pulse(q.y,0.0,0.08,fwidth(q.y)));
      col=u_hk[3]*(0.92+0.1*hash(vec3(floor(q),seed)))*(1.0-0.2*j)*light;
    }else if(wt==2){
      // 한옥 고층 몸통 (Codex 검토 2026-10-10, 레퍼런스: 처마 지붕 무리 밑에 굵은 나무 틀의 큰 유리창, 무리 사이엔 회벽 판).
      // 지붕 무리는 city_hanok.mjs skirtGroups 와 같은 셈. 층마다 아래 보와 창방, 처마가 있는 층은 그 밑이 그늘
      float len=(v_wall.y+v_wall.z*256.0)*0.05,u=v_u,z0=v_misc.y*0.05,stepF=max(v_misc.x,1.0);
      float f=max(v_z-z0,0.0)/st,fl=floor(f),zr=fract(f),wz=fwidth(f),du=fwidth(u);
      float gw=u_hkG[0].x,gap=u_hkG[0].y,leg=clamp(u_hkG[0].z*len,u_hkG[0].w,u_hkG[1].x),g0=0.0,g1=len;bool inG=true;
      if(len>2.0*leg+gap){
        if(u<leg)g1=leg;else if(u>len-leg)g0=len-leg;
        else{inG=false;float sp=len-2.0*leg-2.0*gap;
          if(sp>=u_hkG[1].y){float nn=max(1.0,floor((sp+gap)/(gw+gap)+0.5)),w=(sp-(nn-1.0)*gap)/nn,x=u-leg-gap,i=floor(x/(w+gap));
            if(x>=0.0&&i<nn&&x-i*(w+gap)<w){inG=true;g0=leg+gap+i*(w+gap);g1=g0+w;}}
          if(!inG){g0=u;g1=u;}}
      }
      float zm=zr*st,dz=wz*st,beam=max(seg(zm,0.0,0.32,dz),seg(zm,st-0.42,st,dz));   // 아래 보 · 창방
      vec3 wood=u_hk[0],c;
      if(inG){
        float x=u-g0,W=g1-g0,post=max(seg(x,0.0,0.34,du),seg(x,W-0.34,W,du));
        float wx0=0.5,wx1=W-0.5,nu=max(1.0,floor((wx1-wx0)/1.7+0.5)),uw=(wx1-wx0)/nu,fx=x-wx0,fu=fract(fx/uw)*uw,wi=floor(fx/uw);
        bool win=x>wx0&&x<wx1&&zm>0.86&&zm<st-0.7;   // (Codex 2차: 창 45 · 회벽 35 · 나무 20 %, 잔 틀은 가늘게)
        float mull=win?max(seg(fu,0.0,0.05,du),seg(fu,uw-0.05,uw,du)):0.0,frame=win?max(mull,max(seg(zm,0.86,0.92,dz),seg(zm,st-0.76,st-0.7,dz))):0.0;
        float sash=win?seg(fu,uw*0.5-0.02,uw*0.5+0.02,du)*0.8:0.0;   // 미닫이 두 짝
        bool lit=night&&hash(vec3(seed,fl*13.0+wi,g0))<u_hkP.w;
        float gv=hash(vec3(seed,fl,g0+0.5));gv=gv<0.15?0.72:0.95+0.1*gv;   // 창 무리마다 밝기 조금씩, 몇은 어둡게(커튼)
        vec3 gc=lit?u_hk[6]*u_hkE.x:u_hk2[6]*gv*(0.85+0.3*zr)*light;
        c=win?mix(gc,wood*1.25*light,max(frame,sash)):mix(u_hk[1],wood,0.12)*light*0.94;   // 창 밑 · 옆 판벽은 회벽보다 조금 어둡게
        c=mix(c,wood*light,max(post,beam));
        float above=fl+1.0;   // 이 층 위에 처마가 있으면 그 밑 그늘(창 위쪽이 어둡다)
        if(mod(above,stepF)<0.5&&above>=stepF)c*=1.0-0.3*smoothstep(0.4,1.0,zr);
      }else{
        float mid=seg(zm,st*0.5-0.08,st*0.5+0.08,dz);   // 무리 사이: 회벽 판, 가운데 띠
        c=mix(u_hk[1]*light,wood*light,max(beam,mid));
      }
      col=c;
    }else{
      float len=(v_wall.y+v_wall.z*256.0)*0.05,bay=len/max(v_wall.x,1.0),tx=v_u/bay,bI=floor(tx),wx=fwidth(tx);
      float pw=0.5*u_hkP.y/bay*(wt==2?0.7:1.0),post=pulse(tx+0.5,0.5-pw,0.5+pw,wx);   // (a tall body: slimmer posts, so its walls read white)
      float hgt,zr,fl=0.0;
      if(wt==2){hgt=st;float f=max(v_z-u_hkP.x,0.0)/st;fl=floor(f);zr=fract(f);}
      else if(wt==3){hgt=st;zr=(v_z-(H-st))/st;}
      else{hgt=max(H-u_hkP.x,0.5);zr=(v_z-u_hkP.x)/hgt;}
      float wz=fwidth(zr),beam=wt==2?smoothstep(0.9-wz,0.9,zr):max(1.0-smoothstep(0.08,0.08+wz,zr),smoothstep(0.84-wz,0.84,zr));   // a tall body: one beam a floor, under its eave
      float face=wt>=2?fl*7.0+v_wall.x+len:v_wall.w;   // (types 2–3: a_wall.w is the storey; the face seed from the floor and the face's length)
      bool paper=hash(vec3(seed,bI,face))<u_hkP.z*(wt==1?0.6:1.0);
      // 창살: 칸을 문짝(약 0.75 m)으로 나누고 울거미(테두리) 안에 띠살(촘촘한 세로살 + 위 · 가운데 · 아래 가로살 띠) 또는
      // 용자살(가운데 세로살 하나 + 가로살 셋). 면마다 한 가지. 셰이더 무늬라 정점 · 메모리는 그대로 (2026-10-09 덕배: 네모로만 보임)
      float lat=0.0,shd=0.0;
      if(paper){
        float pwm=u_hkP.y*(wt==2?0.7:1.0),x0=0.5*pwm,x1=bay-0.5*pwm,z0=wt==2?0.0:0.08*hgt,lh=(wt==2?0.9:0.84)*hgt-z0;
        float xm=fract(tx)*bay,dx=fwidth(xm),dz=fwidth(zr)*hgt,nl=max(1.0,floor((x1-x0)/0.75+0.5)),lw=(x1-x0)/nl;
        float fx=fract((xm-x0)/lw)*lw,fz=zr*hgt-z0;
        float frame=max(max(seg(fx,0.0,0.05,dx),seg(fx,lw-0.05,lw,dx)),max(seg(fz,0.0,0.06,dz),seg(fz,lh-0.06,lh,dz)));
        float sal;
        if(hash(vec3(seed,face,5.0))<0.6){   // 띠살
          float v=pulse(fx/0.09,0.0,0.22,dx/0.09),hb=0.0;
          for(int i=0;i<3;i++){float c=lh*(0.17+0.33*float(i));hb=max(hb,seg(fz,c-0.07,c+0.07,dz)*pulse(fz/0.035,0.0,0.45,dz/0.035));}
          sal=max(v,hb);
        }else{   // 용자살
          float v=seg(fx,0.5*lw-0.015,0.5*lw+0.015,dx),hb=0.0;
          for(int i=1;i<4;i++){float c=lh*0.25*float(i);hb=max(hb,seg(fz,c-0.015,c+0.015,dz));}
          sal=max(v,hb);
        }
        lat=max(frame,0.75*sal);
        shd=max(seg(fz,lh-0.13,lh-0.06,dz),seg(fx,0.05,0.11,dx));   // 창호가 벽보다 들어간 깊이: 위 · 왼쪽 안 그림자 (Codex 3차)
      }
      // by night a few faces light one or two neighbouring bays, in the middle of the bay only (an oil lamp behind the paper, not a lit wall)
      float fh=hash(vec3(seed,face,11.0)),run=floor(fh*max(v_wall.x-1.0,1.0));
      bool lit=night&&paper&&fh<u_hkP.w&&bI>=run&&bI<=run+1.0&&fract(tx)>0.18&&fract(tx)<0.82&&zr>0.28&&zr<0.76;
      vec3 wallC=wt==1?u_hk2[3]:u_hk[1];
      vec3 pc=lit?u_hk[6]*u_hkE.x*(1.0-0.45*lat):mix(mix(paper?u_hk[2]:wallC,u_hk[0],0.55*lat),u_hk[0]*0.62,0.5*shd)*light;
      if((flags&1)!=0&&abs(v_u-len*0.5)<0.75&&zr>0.08&&zr<0.84){float dl=seg(v_u,len*0.5-0.03,len*0.5+0.03,fwidth(v_u))+seg(abs(v_u-len*0.5),0.69,0.75,fwidth(v_u));pc=mix(u_hk[0]*1.18,u_hk[0]*0.55,min(dl,1.0))*light;}   // 계단 앞 칸: 나무 두 짝 문
      col=mix(pc,u_hk[0]*light,max(post,beam));
      if(wt!=2)col*=1.0-0.38*smoothstep(0.62,1.0,zr);   // 처마 밑 그늘 (Codex 2026-10-10: 얇은 판이 아닌 목조로 읽히게)
    }
  }
  else if(kind==10&&int(v_misc.y+0.5)==1){   // 조선: 합각 · 박공벽 — 회벽보다 어둡고 따뜻하게, 발치에 보, 지붕 밑 위쪽은 그늘 (Codex 2차: 밝은 삼각이 지붕에 뚫린 구멍처럼 보였다)
    float h=max(v_misc.x*0.05,0.1),zb=H-h,dz=fwidth(v_z);
    vec3 c=mix(u_hk[4],u_hk[0],0.18)*0.85;
    c=mix(c,u_hk[0],seg(v_z,zb-0.1,zb+0.16,dz));
    col=c*light*(1.0-0.35*smoothstep(zb+0.4*h,H,v_z));
  }
  else if(kind==10){   // 조선: 담장 — stone below, plaster above
    vec3 c=u_hk[4];
    if(v_z<0.8){vec2 q=vec2(v_u/0.7,v_z/0.27);q.x+=0.5*floor(q.y);float j=max(pulse(q.x,0.0,0.07,fwidth(q.x)),pulse(q.y,0.0,0.09,fwidth(q.y)));c=u_hk[3]*(0.9+0.12*hash(vec3(floor(q),seed)))*(1.0-0.22*j);}
    col=c*light;
  }
#endif
  else if(kind==7){   // 간판: 바탕색, 긴 면엔 글자 무늬(axis 1 가로 글줄 · 2 세로 글줄)와 어두운 테두리. 밤에는 스스로 빛난다
    vec3 bg=u_sign[slot&7],inkC=lum(bg)>0.3?u_signInk[1]:u_signInk[0];int ax=int(v_wall.x+0.5);bool rs=ax==6,rf=ax==5||rs,nm=ax==3||rf,ne=ax==4;if(nm)ax=1;if(ne)ax=0;   // axis 3: 공공 시설 이름 간판(가로) — 글자는 이름 글자 그림에서 · 4: 그 간판의 글자 없는 면 · 5: 학교 옥상 입체 글자의 앞면(판 없이 글자만) · 6: 그 글자의 옆면(두께)
    if(ne){vec4 q=u_name[(slot>>3)>>1];int nk=int((((slot>>3)&1)==1?q.z:q.x)+0.5)/128;if(nk>0)bg=u_pub[(nk-1)*4];}   // 옆 · 위아래 면도 판 바탕색(공공 시설 종류가 있을 때)
    float len=(v_wall.y+v_wall.z*256.0)*0.05,h=max(v_wall.w*0.05,0.05),z0=v_misc.y*0.2,t=v_z-z0,ink=0.0,rim=0.0;
    if(ax>0&&u_signOn>0.5){   // 진짜 한글: 간판마다 업종 이름 하나(1층 가로 · 2층 창 · 세로 돌출 낱말 묶음에서), 간판 크기에 맞춰 가운데에(web/city/sign_text.mjs)
      float A=ax==1?v_u:t,Bv=ax==1?t:v_u,LA=ax==1?len:h,LB=ax==1?h:len;
      float hs=hash(vec3(seed+len*3.1+float(slot),z0,float(ax)));
      int wi=ax==1?(z0>4.5?40+min(23,int(hs*24.0)):min(39,int(hs*40.0))):min(23,int(hs*24.0));   // 2층부터는 학원 · 병원 · 사무실 이름
      float ww=ax==1?u_signHW[wi]:u_signVL[wi],aspect=ww*${SIGN_ATLAS.hW.toFixed(1)}/${SIGN_ATLAS.hH.toFixed(1)};   // 낱말 길이 ÷ 글자 높이
      int ns=-1,nk=0;if(nm){int k=slot>>3;vec4 q=u_name[k>>1];bool od=(k&1)==1;int rv=int((od?q.z:q.x)+0.5);ns=(rv&127)-1;nk=rv/128;ww=od?q.w:q.y;aspect=ww*${NAME_ATLAS.W.toFixed(1)}/${NAME_ATLAS.H.toFixed(1)};}   // 이름 칸(없으면 -1 — 글자 없이 바탕만) · 간판 종류(×NAME_KIND — 0 그 밖 · 1 경찰 · 2 우체국 · 3 소방) · 쓴 폭
      float gh=LB*(rf?0.98:0.68),gw=gh*aspect;if(gw>LA*0.98){gw=LA*0.98;gh=gw/aspect;}
      float uA=(A-(LA-gw)*0.5)/gw,vB=(Bv-(LB-gh)*0.5)/gh;bool band=uA>0.0&&uA<1.0&&vB>0.0&&vB<1.0;
      bool mk=false;if(nm&&!rf&&nk>0){float mp=nk==1?${PUBLIC_MARK_PX[1].toFixed(1)}:nk==2?${PUBLIC_MARK_PX[2].toFixed(1)}:${PUBLIC_MARK_PX[3].toFixed(1)};mk=(1.0-uA)*ww*${NAME_ATLAS.W.toFixed(1)}<mp;int pb=(nk-1)*4;bg=u_pub[mk?pb+2:pb];inkC=u_pub[mk?pb+3:pb+1];}   // 공공 시설 색(sign_text.mts PUBLIC_LOOK): 글 앞쪽 끝 ~ 표시 칸은 칸 바탕 · 표시 색, 그 뒤는 판 바탕 · 글자 색
      if(nm){band=band&&ns>=0;if(band){vec2 tc=vec2((float(ns%${NAME_ATLAS.cols})*${NAME_ATLAS.W.toFixed(1)}+(1.0-uA)*ww*${NAME_ATLAS.W.toFixed(1)})/${NAME_ATLAS.size.toFixed(1)},(float(ns/${NAME_ATLAS.cols})*${NAME_ATLAS.H.toFixed(1)}+(1.0-vB)*${NAME_ATLAS.H.toFixed(1)})/${NAME_ATLAS.height.toFixed(1)});ink=smoothstep(0.25,0.6,texture(u_nameText,tc).r);if(rs){vec2 o=vec2(1.6/${NAME_ATLAS.size.toFixed(1)},0.0),oy=vec2(0.0,1.6/${NAME_ATLAS.height.toFixed(1)});ink=max(ink,smoothstep(0.25,0.6,max(max(texture(u_nameText,tc+o).r,texture(u_nameText,tc-o).r),max(texture(u_nameText,tc+oy).r,texture(u_nameText,tc-oy).r))));}}}   // 옆면은 글자를 조금 굵게 — 앞면 둘레에 짙은 테두리가 남아 밝은 지붕에서도 글자가 떨어져 보인다
      else if(band){vec2 tc=ax==1?vec2((float(wi%${SIGN_ATLAS.hCols})*${SIGN_ATLAS.hW.toFixed(1)}+(1.0-uA)*ww*${SIGN_ATLAS.hW.toFixed(1)})/${SIGN_ATLAS.size.toFixed(1)},(float(wi/${SIGN_ATLAS.hCols})*${SIGN_ATLAS.hH.toFixed(1)}+(1.0-vB)*${SIGN_ATLAS.hH.toFixed(1)})/${SIGN_ATLAS.size.toFixed(1)})
        :vec2((float(wi)*${SIGN_ATLAS.vW.toFixed(1)}+(1.0-vB)*${SIGN_ATLAS.vW.toFixed(1)})/${SIGN_ATLAS.size.toFixed(1)},(${SIGN_ATLAS.vY.toFixed(1)}+(1.0-uA)*ww*${SIGN_ATLAS.vH.toFixed(1)})/${SIGN_ATLAS.size.toFixed(1)});
        ink=smoothstep(0.25,0.6,texture(u_signText,tc).r);}
      float px=gh/max(fwidth(A),1e-5);if(!rf)ink=mix(band?0.3:0.0,ink,smoothstep(3.0,7.0,px));   // 멀면 평균(물결무늬 없이) — 옥상 글자는 판이 없어 글자 모양 그대로
      float e=min(min(v_u,len-v_u),min(t,h-t));rim=rf?0.0:1.0-smoothstep(0.05,0.09,e);
    }
    else if(ax>0){
      float A=ax==1?v_u:t,Bv=ax==1?t:v_u,LA=ax==1?len:h,LB=ax==1?h:len;   // A: 글줄 방향, B: 그 가로(m)
      float gh=LB*0.56,gw=gh*0.92,pit=gw*1.2,nC=max(1.0,floor((LA-LB*0.6)/pit)),a0=(LA-nC*pit)*0.5+(pit-gw)*0.5;
      float ga=(A-a0)/pit,ci=floor(ga),gx=fract(ga)*pit/gw,gy=(Bv-(LB-gh)*0.5)/gh;
      bool band=ci>=0.0&&ci<nC&&gy>0.0&&gy<1.0;
      if(band&&gx<1.0){   // 글자 하나 = 한글처럼 획 몇 개: 왼쪽 자음(가로획 셋 · 세로획 둘 중 몇) + 오른쪽 모음(세로획, 곁가지)
        float g=seed+z0*13.0+float(slot)*7.0+len;bool b0=hash(vec3(g,ci,1.0))<0.6,b1=hash(vec3(g,ci,2.0))<0.5,b2=hash(vec3(g,ci,3.0))<0.6,b3=hash(vec3(g,ci,4.0))<0.55,b4=hash(vec3(g,ci,5.0))<0.4,b5=hash(vec3(g,ci,6.0))<0.5;
        float X=gx,Y=gy,w=0.14;bool L=X<0.6;
        bool on=L&&(b0&&Y>0.84-w&&Y<0.84+w*0.5||b1&&Y>0.5-w*0.5&&Y<0.5+w*0.5||b2&&Y>0.12-w*0.5&&Y<0.12+w||b3&&X>0.04&&X<0.04+w*1.1&&Y>0.1&&Y<0.9||b4&&X>0.46&&X<0.46+w*1.1&&Y>0.1&&Y<0.9);
        on=on&&(b0||b1||b2)||L&&b3&&X>0.04&&X<0.04+w*1.1&&Y>0.1&&Y<0.9;   // 가로획 없이 세로획만 남지 않게
        on=on||X>0.72&&X<0.72+w*1.1&&Y>0.04&&Y<0.96||b5&&X>0.72&&X<0.97&&Y>0.46&&Y<0.46+w;   // 모음: 세로획(ㅏ · ㅣ), 곁가지
        ink=on?1.0:0.0;}
      float px=gw/3.0/max(fwidth(A),1e-5);ink=mix(band?0.35:0.0,ink,smoothstep(1.2,3.0,px));   // 멀면 평균(물결무늬 없이)
      float e=min(min(v_u,len-v_u),min(t,h-t));rim=1.0-smoothstep(0.05,0.09,e);
    }
    vec3 c=mix(mix(bg,inkC,ink),bg*0.45,rim);if(ax==0)c=bg*0.8;
    if(rf){if(ink<0.5||u_art.z<${18 .toFixed(1)})discard;c=rs?vec3(0.3,0.33,0.4):vec3(0.97,0.97,0.95);}   // 줌 SCHOOL_SIGN_ZOOM 아래는 지붕 이름표가 이름을 맡아 글자를 숨긴다(u_art.z = 지금 줌) · 글자 밖은 비우고 흰 글자만(사용자 예시 사진)
    col=night?c*u_signNight*(ax>0?1.0:0.5):c*light;
  }
  else{   // walls (0) and the parapet's inner faces (2): the material slot's wall and glass
    vec4 tA=u_tA[type],tB=u_tB[type],tC=u_tC[type],tD=u_tD[type],tE=u_tE[type],tF=u_tF[type],tG=u_tG[type],F=u_mfac[slot];
    vec3 wall=u_mwall[slot],glass=u_mglass[slot];
    if(kind==2)wall*=0.96;
    int pattern=famFac&&F.x>=0.0?int(F.x+0.5):int(tC.x+0.5);   // offices take their material family's facade; the rest keep the type's
    float floorM=tA.x,bayM=famFac&&u_mbay[slot]>0.0?u_mbay[slot]:tA.y,winW=famFac&&F.y>0.0?F.y:tA.z,winH=famFac&&F.z>0.0?F.z:tA.w,gM=tB.x,litR=tB.z,gLit=tB.w;
    bool storefront=(flags&4)!=0,absU=(flags&1)!=0,noAO=(flags&8)!=0,merged=(flags&2)!=0,cA=mod(floor(v_wall.w/64.0),2.0)>0.5,cB=v_wall.w>=128.0;   // the wall's ends: a real corner of the outline (mesh flags) or just a vertex splitting a straight facade
    int fcls=int(mod(floor(v_wall.w/16.0),4.0)+0.5);   // the face's windows, decided by the mesh from what the wall looks onto: 0 every bay, 1 every other bay, 2 one narrow column in the middle (no windows at all = bays 0)
    // floors: the ground floor, then the rest fitted into the height so no window is cut by the roof
    float gEff=min(gM,H),up=H-gEff,nUp=up<floorM*0.6?0.0:max(1.0,floor(up/floorM+0.5)),fM=nUp>0.0?up/nUp:floorM;
    if(storeys>1.5){gEff=min(min(gM,H/storeys*1.5),H);up=H-gEff;nUp=storeys-1.0;fM=up/nUp;}else if(storeys>0.5){gEff=H;nUp=0.0;}   // 층수를 알면 창 줄 = 층수(mesh.mts storeyRows 와 같은 식)
    bool ground=v_z<gEff||nUp==0.0;
    float ty=ground?v_z/max(gEff,0.1):(v_z-gEff)/fM,fIdx=ground?0.0:1.0+floor(ty),fy=fract(ty),cellH=ground?gEff:fM;
    float bays=v_wall.x,len=(v_wall.y+v_wall.z*256.0)*0.05,bay=absU?bayM:(bays>0.0?len/bays:bayM);
    float tx=v_u/bay,bIdx=floor(tx),fx=fract(tx),wx=fwidth(tx),wy=fwidth(ty);
    bool solid=bays<0.5||kind==2;
    // the office's crown, belts and corners (QA1 articulation) from z16.5 on: every value a stable function of the seed
    bool art=u_art.x>0.0&&type==3&&H>=u_art.x;float artK=art?smoothstep(u_art.y-0.2,u_art.y+0.2,u_art.z):0.0;
    float beltEvery=tC.z,beltM=tC.w;if(art){float bi=floor(hash(vec3(seed,41.0,1.0))*u_artBelt.w);beltEvery=bi<0.5?u_artBelt.x:bi<1.5?u_artBelt.y:u_artBelt.z;beltM=mix(u_artDim.x,u_artDim.y,hash(vec3(seed,43.0,1.0)));}   // the pack's belt rhythms and thicknesses, one stable pick a building
    float wallMul=1.0,x0=0.5-winW*0.5,x1=0.5+winW*0.5,y0=0.5-winH*0.5,y1=0.5+winH*0.5;
    if(pattern==0){float grp=floor(tC.y+hash(vec3(seed,v_wall.w,1.0))*(tC.z-tC.y+1.0));if(bays>=4.0&&mod(bIdx,grp+1.0)==grp)solid=true;}
    else if(pattern==1){if(tC.y>0.0&&mod(bIdx,tC.y)==tC.y-1.0){wallMul=tC.z;x0=0.11;x1=0.89;y0=0.1;y1=0.78;}}
    else if(pattern==2){y0=max(y0,tC.y/cellH+0.06);if(fy*cellH<tC.y)wallMul=0.93;}
    else if(pattern==3){float mx=tC.y/bay*0.5,my=tC.y/cellH*0.5,mull=max(pulse(tx+0.5,0.5-mx,0.5+mx,wx),pulse(ty+0.5,0.5-my,0.5+my,wy));wallMul=mix(1.0,lum(wall)>0.45?0.74:0.86,mull);if(beltEvery>0.0&&mod(fIdx,beltEvery)==0.0&&fy*cellH<beltM){solid=true;wallMul=1.0;}}   // curtain wall: the glass keeps the family's window ratio (x0..y1 above); the mullion is one thin dark line on each cell boundary, the frame around the glass the wall (spandrel) colour
    else if(pattern==4){y1=0.86;y0=y1-winH;float rh=0.5*tC.y/bay;wallMul*=1.0-0.15*pulse(tx+0.5,0.5-rh,0.5+rh,wx);}   // clerestory: the type's window height under the eave; ribs centred on the bay boundaries
    if(fcls==1){if(mod(bIdx+floor(mod(v_wall.w,16.0)),2.0)>0.5)solid=true;}   // a side face: every other bay, the phase from the edge seed
    else if(fcls==2){if(bIdx!=floor(bays*0.5))solid=true;else{float hw=winW*0.3;x0=0.5-hw;x1=0.5+hw;}}   // a slab's end or a narrow face: one narrow column
    if(ground){
      if(storefront){x0=0.05;x1=0.95;y0=0.08;y1=0.88;}
      else if(tD.z>0.5){wall=u_ground[type].rgb;if(type==4)solid=true;}
      else if(pattern==3){float gy=clamp(tB.y/max(winW,0.05),0.0,0.94);y0=0.5-gy*0.5;y1=0.5+gy*0.5;}   // the lobby: the bays' glass width, as tall as the ground floor's glass share asks
    }
#ifdef WATERCOLOR
    // 수채화: 창을 다 그리지 않는다 — 몇 층 · 몇 칸만 남기고, 남긴 창은 작게, 자리와 크기를 조금씩 흔든다. 창 하나가 몇 화소뿐이면(멀면) 아예 안 그린다. 유리벽의 창살 격자도 뺀다
    float wcWin=1.0;
    if(pattern==3)wallMul=1.0;
    if(!(ground&&storefront)){
      float rowPick=hash(vec3(seed,fIdx,93.0)),pick=hash(vec3(seed,fIdx*17.0+bIdx,91.0));
      if(rowPick>0.25+WC_WIN||pick>WC_WIN+0.3*step(rowPick,0.3))solid=true;
      vec2 jit=vec2(hash(vec3(seed,bIdx*3.0+fIdx,95.0)),hash(vec3(seed,bIdx+fIdx*5.0,97.0)))-0.5;
      float sway=wcCell(vec2(v_u,v_z)*1.1+seed)-0.5,wide=min(x1-x0,0.52)*(0.85+0.3*jit.y),tall=min(y1-y0,0.5)*(0.85+0.3*jit.x),cx=0.5+jit.x*0.2+sway*0.07,cy=0.5+jit.y*0.16+sway*0.07;
      x0=cx-wide*0.5;x1=cx+wide*0.5;y0=cy-tall*0.5;y1=cy+tall*0.5;
      wcWin=1.0-smoothstep(0.2,0.42,max(wx,wy));
    }
#endif
    if(merged){float pIdx=floor(v_u/11.0+hash(vec3(seed,2.0,5.0)));wallMul*=0.96+0.08*hash(vec3(seed,pIdx,9.0));}
    if(artK>0.0){   // the top zone and the corners toned by the pack's ΔL* (lighter on dark walls, darker on light ones)
      float Yw=lum(wall*light)*wallMul,dir=lum(wall)>0.3?-1.0:1.0;
      bool inCrown=false;if(crown>0){float topH=min(H*mix(u_artTop.x,u_artTop.y,mod(seed,5.0)/4.0),u_artTop.z);inCrown=v_z>H-topH;}   // the same topH the mesh used
      if(inCrown){wallMul*=mix(1.0,dlMul(Yw,dir*mix(u_artDL.z,u_artDL.w,hash(vec3(seed,59.0,1.0)))),artK);if(artK>0.5)solid=true;}
      else if(!absU&&bays>0.0){   // corners, at the wall's real corners only: the pack's width × the building's budget share (a_bld.w high nibble, from the mesh)
        float cw=mix(u_artDim.z,u_artDim.w,hash(vec3(seed,47.0,1.0)))*float(flags>>4)/15.0;
        if((cA&&v_u<cw)||(cB&&len-v_u<cw))wallMul*=mix(1.0,dlMul(Yw,dir*mix(u_artDL.x,u_artDL.y,hash(vec3(seed,53.0,1.0)))),artK);
      }
    }
    // 1층 문(u_door): 층이 둘 이상이면 1층 창을 다 빼고, 트인 면(길 쪽 · fcls 0)마다 문 하나 — 긴 면은 약 20 m 마다 하나.
    // 단층은 창을 두고 문만 더한다. 문 크기(넓이 × 높이): 집 1.6 × 2.5 m · 아파트 공동현관 3.2 × 2.9 · 가게 · 사무실 · 공공 2.8 × 2.9 · 공장 셔터 4.5 × 3.8,
    // 멀리서는 더 크게(아래 far). 문 위에 차양 띠(집은 좁은 처마)
    float doorK=0.0,doorIn=0.0,doorDu=0.0,doorH=0.0,doorW=0.0,doorCell=0.0,canK=0.0;
    if(u_door>0.5&&kind==0&&ground){
      if(nUp>0.0)solid=true;
      float uw=max(fwidth(v_u),1e-4),zw=max(fwidth(v_z),1e-4);
      float far=smoothstep(0.12,0.4,uw);   // 멀리서(평소 확대 — 1 px 가 0.4 m 쯤): 문을 화면 18 px 폭 · 1층 높이의 8할까지 키운다(세 배까지)
      float dw0=type==4?4.5:type==0?1.6:type==1?3.2:2.8,dwFar=dw0*clamp(18.0*uw/dw0,1.0,3.0);
      doorH=min(mix(type==4?3.8:type==0?2.5:2.9,gEff*0.8,far),gEff-0.3);
      if(fcls==0&&bays>0.5&&doorH>1.5&&(absU||len>=dw0+1.2)){   // 문을 놓을 수 있는지는 원래 문 너비로(멀리서 키운 너비로 재면 줌을 낮출 때 문이 사라지고 벽만 남는다)
        float span=absU?20.0:len/max(1.0,floor(len/20.0+0.5)),cell=floor(v_u/span),cu=v_u-cell*span;
        float dw=max(dw0,min(dwFar,span-1.2));   // 키운 너비는 그 칸의 폭 안까지(모서리와 60 cm 씩)
        float cx=span*(0.5+(hash(vec3(seed,cell+mod(v_wall.w,16.0)*7.0,61.0))-0.5)*max(0.0,1.0-2.0*(dw+1.0)/span));   // 칸 안 어디쯤(모서리와 1 m 띄움)
        float du=abs(cu-cx),fr=max(0.18,1.5*uw);   // 틀 18 cm(멀면 1.5 px)
        doorK=(1.0-smoothstep(dw*0.5-uw,dw*0.5+uw,du))*(1.0-smoothstep(doorH-zw,doorH+zw,v_z));
        doorIn=(1.0-smoothstep(dw*0.5-fr-uw,dw*0.5-fr+uw,du))*(1.0-smoothstep(doorH-fr-zw,doorH-fr+zw,v_z));
        float cw=dw*0.5+(type==0?0.2:0.45),c0=doorH+0.06,c1=c0+(type==0?0.28:0.5);
        if(c1<gEff)canK=(1.0-smoothstep(cw-uw,cw+uw,du))*smoothstep(c0-zw,c0+zw,v_z)*(1.0-smoothstep(c1-zw,c1+zw,v_z));
        doorDu=du;doorW=dw;doorCell=cell;
      }
    }
    float cov=solid?0.0:pulse(tx,x0,x1,wx)*pulse(ty,y0,y1,wy);
#ifdef WATERCOLOR
    cov*=wcWin;
    // 가까울 때만: 남긴 창에 가는 창살 하나와 창턱 그늘 — 손으로 그린 창
    float wcNear=solid?0.0:1.0-smoothstep(0.12,0.35,max(fwidth(v_u),fwidth(v_z))),wcFx=fract(tx),wcFy=fract(ty);
    float wcFrame=wcNear*wcWin*max(0.3*(1.0-smoothstep(0.4,1.2,abs(wcFx-(x0+x1)*0.5)/max(wx,1e-4)))*pulse(wcFy,y0,y1,wy),0.26*pulse(wcFy,y0-0.08,y0-0.01,wy)*pulse(wcFx,x0-0.05,x1+0.05,wx));
#endif
    // ambient occlusion: the base, and the corners of fitted walls
    float ao=1.0;
    if(!noAO){ao-=u_ao.x*(1.0-smoothstep(0.0,u_ao.y,v_z));if(!absU&&bays>0.0){float d=min(cA?v_u:1e3,cB?len-v_u:1e3);ao-=0.6*u_ao.x*(1.0-smoothstep(0.0,u_ao.y*1.2,d));}}
    float stK=storefront?1.0:fcls==0&&bays>0.5?0.45:0.0;   // 밤: 길 불빛(가로등 · 가게)이 벽 아래를 데운다 — 가게 벽은 다, 트인 면(길 쪽)은 반쯤, 옆 · 뒤 · 맞붙은 면은 안, 높이 오를수록 옅게
    vec3 stUp=night?u_nightUp.rgb*(stK*exp(-v_z/max(u_nightUp.w,0.1))):vec3(0.0);
    vec3 wallC=wall*wallMul*(light+stUp)*ao;
    // glass by day: its own diffuse range (linear), the sky mixed in by height and face, one broad fixed band a face; by night dark
    vec3 glassC;
    if(night)glassC=glass*(0.85+0.15*k)*u_lightCol;
    else{
      glassC=glass*mix(u_refl.x,u_refl.y,k);
      float zr=clamp((v_z/max(H,1.0)-u_reflH.x)/max(u_reflH.y-u_reflH.x,0.01),0.0,1.0),fs=mix(u_reflH.z,u_reflH.w,hash(vec3(seed,v_wall.w,23.0)));   // the pack's height range and face strengths
      float mixAmt=min(u_reflB.x,mix(u_refl.z,u_refl.w,zr)*fs*F.w);
      glassC=mix(glassC,mix(u_sky[0],u_sky[1],zr),mixAmt);
      // one broad band a face, bandDeltaLStar brighter than the glass beside it on the screen (scaled by the family's reflection), fixed to the face
      if(!absU&&bays>0.0&&u_reflD.y>0.0){float bw=mix(u_reflB.y,u_reflB.z,hash(vec3(seed,v_wall.w,29.0))),bc=hash(vec3(seed,v_wall.w,31.0))*(1.0-bw)+bw*0.5;if(abs(v_u/max(len,0.1)-bc)<bw*0.5)glassC*=dlMul(lum(glassC),mix(u_reflD.x,u_reflD.y,hash(vec3(seed,v_wall.w,37.0)))*F.w);}
    }
    // night: the lit mask (the type's own ratios when it has them, never outside the day window), the floor's share,
    // runs of lit bays cut, brightness tiers; far away the lit share blends to its mean (no shimmer)
    vec3 litC=vec3(0.0);float covLit=0.0,litV=0.0,litMix=0.0,E=0.0;
    if(LIT_ON){   // 낮에는 건너뛴다 — 곱하는 몫(litV)이 0 이라 색이 같다(벽 셈의 약 1/5)
    float lx0=x0,lx1=x1,ly0=y0,ly1=y1;
    if(tF.x>0.0&&!(ground&&storefront)){lx0=max(x0,0.5-tF.x*0.5);lx1=min(x1,0.5+tF.x*0.5);ly0=max(y0,0.5-tF.y*0.5);ly1=min(y1,0.5+tF.y*0.5);}
    covLit=(solid||lx1<=lx0||ly1<=ly0)?0.0:pulse(tx,lx0,lx1,wx)*pulse(ty,ly0,ly1,wy);
    float litRatio=ground?gLit:litR;if(v_misc.y>0.5&&storeys<0.5)litRatio=v_misc.y/255.0;else if(storeys>0.5&&mod(v_misc.w,128.0)>=64.0)litRatio=u_litLand;   // 층수가 있으면 땅 쓰임 불빛 비율은 a_misc.w 의 64 비트 + 팩 값 하나(mesh.mts litLand)
    litRatio*=ground?u_nightK.z:u_nightK.x;   // 밤 불빛(팩 night.lights): 켜진 몫 ×
    float pr=min(litRatio*mix(tE.z,tE.w,hash(vec3(seed,fIdx,3.0))),ground?u_nightK.w:u_nightK.y);   // (층마다 곱한 뒤의 상한: 끄면 1)
    float isLit=hash(vec3(seed,fIdx*131.0+bIdx,7.0))<pr?1.0:0.0;
    if(isLit>0.5&&tF.z>0.0){float run=0.0;for(float j=1.0;j<=3.0;j+=1.0)run+=hash(vec3(seed,fIdx*131.0+bIdx-j,7.0))<pr?1.0:0.0;if(run>=tF.z)isLit=0.0;}
    float litPx=(ly1-ly0)*cellH/max(fwidth(v_z),1e-5);litMix=smoothstep(u_lodPx.x,u_lodPx.y,litPx);
    litV=night?mix(min(1.0,pr),isLit,litMix):0.0;
    float h2=hash(vec3(seed,bIdx*7.0+fIdx,11.0));litC=h2<tD.x?u_lit[0]:h2<tD.y?u_lit[1]:u_lit[2];litC=mix(u_litMean[type],litC,litMix);
    E=ground?tE.y:tE.x;float h3=hash(vec3(seed,bIdx*13.0+fIdx,17.0));
    E*=tG.w>0.0?(h3<tG.w?tG.x:h3<tF.w?tG.y:tG.z):mix(0.72,1.08,h3);   // three tiers when the type has them, else each window its own
    }
    col=mix(wallC,glassC,cov);
#ifdef WATERCOLOR
    col*=1.0-wcFrame;
#endif
    if(LIT_ON)col=mix(col,litC*E,min(1.0,covLit*litV*(1.0+u_nightF.x*(1.0-litMix))));   // (밤 불빛: 멀리서 창 평균으로 섞일 때 그 몫을 키운다 — 넓게 본 동네도 켜진 것처럼)
    if(doorK>0.0||canK>0.0){   // 문: 틀은 벽과 반대 밝기(밝은 벽엔 짙은 틀 · 어두운 벽엔 흰 틀), 안은 종류마다 — 집 칠한 철문(빨강 · 초록 · 남색 · 밤색, 손잡이 밝은 점) ·
      // 공장 밝은 은색 셔터(가로 줄) · 아파트 · 가게 · 사무실 · 공공 밝은 유리문(가운데 세로 틀, 밤엔 환히 켜짐). 차양: 집 짙은 처마(밤엔 문등) · 아파트 흰 콘크리트 · 가게 · 공공 천 색 · 공장 노랑 · 검정 빗금
      float hd=hash(vec3(seed,doorCell+mod(v_wall.w,16.0)*7.0,67.0)),uw=max(fwidth(v_u),1e-4);
      vec3 frameC=(lum(wall)<0.42?vec3(0.92,0.90,0.85):vec3(0.14,0.15,0.16))*light,inC,canC;
      if(type==0){inC=(hd<0.3?vec3(0.60,0.11,0.09):hd<0.55?vec3(0.09,0.35,0.22):hd<0.8?vec3(0.11,0.19,0.42):vec3(0.36,0.19,0.09))*light;
        inC=mix(inC,vec3(0.95,0.85,0.55)*light,(1.0-smoothstep(0.07,0.07+uw,abs(doorDu-doorW*0.3)))*(1.0-smoothstep(0.07,0.07+uw,abs(v_z-1.05))));}
      else if(type==4){inC=vec3(0.72,0.74,0.75)*light*(1.0-0.3*pulse(fract(v_z/0.25),0.0,0.22,fwidth(v_z/0.25)));}
      else{inC=night?litC*tE.y*1.4:mix(glassC,vec3(0.55,0.74,0.86)*light,0.6);inC=mix(inC,frameC,pulse(doorDu,0.0,0.06,uw));}
      if(type==0)canC=night?u_lit[0]*1.3:vec3(0.20,0.19,0.18)*light;
      else if(type==1)canC=vec3(0.95,0.95,0.93)*light;
      else if(type==4)canC=pulse(fract((v_u+v_z)/0.6),0.0,0.5,fwidth((v_u+v_z)/0.6))>0.5?vec3(0.95,0.76,0.10)*light:vec3(0.10,0.10,0.10)*light;
      else canC=(hd<0.3?vec3(0.78,0.16,0.13):hd<0.55?vec3(0.06,0.46,0.46):hd<0.8?vec3(0.12,0.24,0.52):vec3(0.90,0.50,0.12))*light;
      if(night&&type!=0)canC=mix(canC,u_lit[0],0.35);
      col=mix(col,mix(frameC,inC,doorIn),doorK);
      col=mix(col,canC,canK);
    }
  }
  if(u_debug>0.5){vec3 d=kind==0?vec3(0.6):kind==1?vec3(0.2,0.7,0.2):kind==2?vec3(0.9,0.1,0.1):kind==3?vec3(0.1,0.3,0.9):kind==4?vec3(1.0,0.6,0.1):vec3(0.9,0.1,0.9);col=d*(0.6+0.4*k);
    if(u_debug>1.5)col=vec3(max(0.0,-n.z),abs(n.x)*0.5+abs(n.y)*0.5,max(0.0,n.z));   // 2: the normal (blue up, green sideways, red down)
    if(u_debug>2.5)col=vec3(fract(v_z/10.0),v_z/max(H,1.0),H>0.0?1.0:0.0);   // 3: height
    if(u_debug>3.5)col=vec3(hash(vec3(float(slot),1.0,2.0)),hash(vec3(float(slot),3.0,4.0)),hash(vec3(float(slot),5.0,6.0)))*(0.6+0.4*k);}   // 4: the material / roof slot
#ifdef SKIN
  if(kind==4||kind==0||kind==1)col=mix(col,skin(col,u_sign[0]*(night?0.95:0.62),mod(seed,97.0)),kind==4&&slot==1?0.55:1.0);   // 밝은 조각(색 칸 1 — 흰 장갑 · 상아 · 뼈)은 옅게
#endif
#ifdef WATERCOLOR
  col=watercolor(col,kind,H,seed,night);
#endif
  o=vec4(toSrgb(col),1.0);
}
void main(){
  float wz=fwidth(v_z),wu=fwidth(v_u);
  if(u_xv.w<0.5){shade();return;}
  // the glass pass (train canvas): only where the building hides a station or a train — the building at u_xa.x over what the
  // train canvas drew there, its outline (corners, the roof line, the parapet) nearly solid so it keeps its shape
  float f=xray();if(f<0.01)discard;
  shade();
  int kind=int(v_kind+0.5);float a=u_xa.x;
  if(kind==0||kind==6){float H=(v_misc.z+mod(v_misc.w,64.0)*256.0)*0.1,len=(v_wall.y+v_wall.z*256.0)*0.05;bool absU=(int(v_bld.w+0.5)&1)!=0;
    float dz=(H-v_z)/max(wz,1e-4),du=absU?1e4:min(v_u,len-v_u)/max(wu,1e-4);a=mix(u_xa.y,a,smoothstep(u_xa.z,u_xa.z+1.0,min(dz,du)));}
  else if(kind==2)a=u_xa.y;
  a=mix(1.0,a,f);o=vec4(o.rgb*a,a);
}`;
function compile$1(gl, vs, fs) {
	const sh = (t, src) => {
		const x = gl.createShader(t);
		gl.shaderSource(x, src);
		gl.compileShader(x);
		if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error("city-build shader: " + gl.getShaderInfoLog(x));
		return x;
	};
	const p = gl.createProgram();
	const a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
	gl.attachShader(p, a);
	gl.attachShader(p, b);
	gl.linkProgram(p);
	gl.deleteShader(a);
	gl.deleteShader(b);
	if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error("city-build link: " + gl.getProgramInfoLog(p));
	wirePaper(gl, p);
	return {
		p,
		u: new Proxy({}, { get: (o, k) => k in o ? o[k] : o[k] = gl.getUniformLocation(p, k) })
	};
}
var meshBytes = (m) => m.verts.byteLength + m.idx.byteLength + (m.inst ? Object.values(m.inst).reduce((n, b) => n + b.byteLength, 0) : 0) + (m.models ? m.models.data.byteLength : 0);
function throughIndex(list) {
	const byId = /* @__PURE__ */ new Map(), byRing = /* @__PURE__ */ new Map();
	for (const e of list || []) {
		if (!e || !Number.isFinite(+e.lng) || !Number.isFinite(+e.lat)) continue;
		const r = {
			lng: +e.lng,
			lat: +e.lat,
			railM: Number.isFinite(+e.railM) ? +e.railM : 11,
			line: e.line || "",
			path: Array.isArray(e.path) && e.path.length >= 2 ? e.path : null
		};
		if (Number.isFinite(+e.id)) {
			let a = byId.get(+e.id);
			if (!a) byId.set(+e.id, a = []);
			a.push(r);
		}
		if (e.ring) {
			let a = byRing.get(String(e.ring));
			if (!a) byRing.set(String(e.ring), a = []);
			a.push(r);
		}
	}
	return {
		byId,
		byRing,
		size: byId.size + byRing.size
	};
}
var DETAIL_Z = 18;
var INST$5 = {
	skirt: {
		vs: VS_SKIRT,
		tpl: (P) => {
			const T = cityPart("hanok").skirtTemplate(P.hanok?.tall?.skirtGroup?.rows || [
				0,
				.55,
				1
			]);
			return {
				...T,
				far: T.lo,
				near: [T.grid[0], T.grid[1] + T.edge[1]],
				nearPhone: T.grid
			};
		},
		attrs: [
			[
				1,
				4,
				0,
				0
			],
			[
				2,
				2,
				0,
				16
			],
			[
				3,
				4,
				1,
				24
			],
			[
				4,
				4,
				1,
				28
			]
		]
	},
	roof: {
		vs: VS_ROOF,
		tpl: () => cityPart("hanok").roofTemplate(),
		attrs: [
			[
				1,
				4,
				0,
				0
			],
			[
				2,
				4,
				0,
				16
			],
			[
				3,
				4,
				0,
				32
			],
			[
				4,
				2,
				0,
				48
			],
			[
				5,
				4,
				1,
				56
			],
			[
				6,
				4,
				1,
				60
			]
		]
	},
	box: {
		vs: VS_BOX,
		tpl: () => cityPart("hanok").boxTemplate(),
		attrs: [
			[
				1,
				4,
				0,
				0
			],
			[
				2,
				4,
				0,
				16
			],
			[
				3,
				4,
				1,
				32
			],
			[
				4,
				4,
				1,
				36
			]
		]
	}
};
function xrayFeather(px, w, h, cssW) {
	const f = px * (w / Math.max(1, cssW || w));
	return [
		f * 2 / Math.max(1, w),
		f * 2 / Math.max(1, h),
		f
	];
}
function sameBytes(one, two) {
	const left = new Uint32Array(one.buffer, one.byteOffset, one.length >> 2), right = new Uint32Array(two.buffer, two.byteOffset, two.length >> 2);
	for (let at = 0; at < left.length; at++) if (left[at] !== right[at]) return false;
	return true;
}
function xrayCells(boxes, count, feather, w, h, cells) {
	const used = /* @__PURE__ */ new Uint8Array(1280), padX = feather[0] + 2 / w, padY = feather[1] + 2 / h;
	const at = (v, n) => Math.min(n - 1, Math.max(0, Math.floor((v * .5 + .5) * n)));
	cells.fill(0);
	let layers = 0;
	for (let i = 0; i < count; i++) {
		const left = boxes[i * 4] - padX, low = boxes[i * 4 + 1] - padY, right = boxes[i * 4 + 2] + padX, high = boxes[i * 4 + 3] + padY;
		if (right < -1 || left > 1 || high < -1 || low > 1) continue;
		const x1 = at(right, 32), y1 = at(high, 40);
		for (let y = at(low, 40); y <= y1; y++) for (let x = at(left, 32); x <= x1; x++) {
			const c = y * 32 + x, k = used[c]++;
			cells[k * 32 * 40 + c] = i + 1;
			if (k >= layers) layers = k + 1;
		}
	}
	return layers;
}
var CityBuildings = class {
	xrayOn = true;
	glassWait = false;
	xrTurn = 0;
	constructor(opts = {}) {
		this.id = "city-buildings";
		this.type = "custom";
		this.renderingMode = "3d";
		this.opts = opts;
		this.phone = !!opts.phone;
		this.basePack = opts.stylePack || SEOUL_CITY_STYLE;
		this.heritage = false;
		this.passageLift = false;
		this.P = resolvePack(this.basePack);
		this.on = false;
		this.tone = "simcity";
		this.theme = "light";
		this.maxHeight = Infinity;
		this.lowRise = null;
		this.tiles = /* @__PURE__ */ new Map();
		this.visible = [];
		this.ctx = /* @__PURE__ */ new Map();
		this.frame = 0;
		this.now = 0;
		this.timer = 0;
		this.growing = false;
		this.maxTiles = this.phone ? 18 : 40;
		this.maxBytes = this.phone ? 56e6 : Infinity;
		this.over = /* @__PURE__ */ new Map();
		this.palette = null;
		this.stats = {
			built: 0,
			buildMs: 0,
			verts: 0
		};
		this.useWorker = opts.worker !== false && typeof Worker !== "undefined" && !opts.classify;
		this.workers = null;
		this.debug = 0;
		this.lodHi = 16;
		this.cull = "cw";
		this.noCull = false;
		this.skipDraw = false;
		this.runs = [];
		this.M64 = /* @__PURE__ */ new Float64Array(16);
		this.M32 = /* @__PURE__ */ new Float32Array(16);
		this.through = throughIndex(opts.through || through_buildings_default);
	}
	onAdd(map, gl) {
		this.map = map;
		this.gl = gl;
	}
	onRemove(map, gl) {
		for (const [g, c] of this.ctx) {
			for (const t of this.tiles.values()) this.free(g, t);
			g.deleteProgram(c.color.p);
			if (c.village) g.deleteProgram(c.village.p);
			for (const prog of c.watercolor?.values() ?? []) g.deleteProgram(prog.p);
			g.deleteProgram(c.depth.p);
			if (c.depthSlim) g.deleteProgram(c.depthSlim.p);
		}
		this.ctx.clear();
		this.map = null;
	}
	set(o) {
		if (o.pack || o.heritage != null || o.passageLift != null) {
			if (o.pack) this.basePack = o.pack;
			if (o.heritage != null) this.heritage = o.heritage;
			if (o.passageLift != null) this.passageLift = o.passageLift;
			const kept = this.heritage ? withMonumentHides(this.basePack, MONUMENT_KEEP) : this.basePack, want = this.passageLift ? withPassageLift(kept) : kept;
			if (want !== this.P.pack) this.setPack(want);
		}
		if (o.on != null) this.on = o.on;
		if (o.xray != null) this.xrayOn = o.xray;
		if (o.tone) this.tone = o.tone;
		if (o.theme) this.theme = o.theme;
		if (o.maxHeight != null) this.maxHeight = o.maxHeight;
		if (o.night) this.night = o.night;
		if (o.lowRise !== void 0) this.lowRise = o.lowRise && o.lowRise.maxHeightM > 0 ? o.lowRise : null;
		this.palette = null;
		this.map?.triggerRepaint();
	}
	setPack(pack) {
		this.P = resolvePack(pack);
		this.palette = null;
		for (const e of this.tiles.values()) for (const gl of this.ctx.keys()) this.free(gl, e);
		this.tiles.clear();
		this.visible = [];
		this.over.clear();
		for (const w of this.workers || []) w.postMessage({
			type: "pack",
			pack,
			through: this.through
		});
	}
	get glassy() {
		return this.xrayOn && !!this.P.xray;
	}
	get wantDepth() {
		return !this.glassy && (this.on || this.phone);
	}
	shown() {
		return this.on && this.canShow();
	}
	canShow() {
		if (!this.map) return false;
		if (this.map.getZoom() < cityMinZoom(this.phone)) return false;
		return !this.map.getLayer("bm-bld") || this.map.getLayoutProperty("bm-bld", "visibility") !== "none";
	}
	prebuild(map) {
		if (this.on) return false;
		this.map = map;
		if (!this.canShow()) return false;
		this.frame++;
		this.collect();
		return true;
	}
	animating() {
		return this.growing;
	}
	progress() {
		let ready = 0, total = 0;
		for (const e of this.tiles.values()) if (e.used === this.frame) {
			total++;
			if (e.state === "ready") ready++;
		}
		return {
			ready,
			total
		};
	}
	context(gl) {
		let c = this.ctx.get(gl);
		if (!c) {
			c = {
				color: compile$1(gl, VS$13, FS$11),
				depth: compile$1(gl, VS$13, FS_DEPTH),
				inst: {},
				tpl: {}
			};
			this.ctx.set(gl, c);
		}
		return c;
	}
	colorProg(gl, C) {
		const paint = this.P.pack.watercolor;
		if (paint) {
			const made = C.watercolor ??= /* @__PURE__ */ new Map();
			let prog = made.get(paint);
			if (!prog) made.set(paint, prog = compile$1(gl, paint.lines ? watercolorShader(VS$13, paint) : VS$13, watercolorShader(FS$11, paint)));
			return prog;
		}
		return this.P.pack.village ? C.village ||= compile$1(gl, VS$13, villageShader(FS$11)) : this.P.pack.hanok ? C.hanok ||= compile$1(gl, VS$13, hanokShader(FS$11)) : C.color;
	}
	template(gl, C, kind) {
		const T = INST$5[kind].tpl(this.P), key = Array.from(T.verts).join(",");
		if (C.tpl[kind]?.key === key) return C.tpl[kind];
		if (C.tpl[kind]) {
			gl.deleteBuffer(C.tpl[kind].vbo);
			gl.deleteBuffer(C.tpl[kind].ibo);
		}
		const vbo = gl.createBuffer(), ibo = gl.createBuffer();
		gl.bindVertexArray(null);
		gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
		gl.bufferData(gl.ARRAY_BUFFER, T.verts, gl.STATIC_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, T.idx, gl.STATIC_DRAW);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
		return C.tpl[kind] = {
			key,
			vbo,
			ibo,
			far: T.far,
			near: T.near,
			nearPhone: T.nearPhone || T.near,
			detail: T.detail || T.near
		};
	}
	collect() {
		const map = this.map, tm = map.style?.tileManagers?.ofm, bm = map.style?.tileManagers?.bld;
		this.visible = [];
		if (!tm || !bm) return;
		if (bm !== this.bldTiles) {
			if (this.bldTiles) {
				for (const e of this.tiles.values()) for (const gl of this.ctx.keys()) this.free(gl, e);
				this.tiles.clear();
			}
			this.bldTiles = bm;
		}
		const bldByKey = /* @__PURE__ */ new Map();
		try {
			for (const id of bm.getRenderableIds()) {
				const tile = bm.getTileByID(id), cz = tile?.tileID.canonical;
				if (tile && cz) bldByKey.set(cz.z + "/" + cz.x + "/" + cz.y, tile);
			}
		} catch {
			return;
		}
		const maxz = map.getSource("ofm")?.maxzoom ?? 14, seen = /* @__PURE__ */ new Set(), c = map.getCenter(), cm = [c.lng / 360 + .5, .5 - Math.log(Math.tan(Math.PI / 4 + c.lat * RAD / 2)) / (2 * Math.PI)];
		const far = this.phone ? this.farLimit(map.getZoom())[1] / (EARTH$3 * Math.cos(c.lat * RAD)) : Infinity;
		let ids;
		try {
			ids = tm.getRenderableIds();
		} catch {
			return;
		}
		let queued = false;
		const held = [];
		for (const id of ids) {
			const tile = tm.getTileByID(id);
			if (!tile) continue;
			const cz = tile.tileID.canonical;
			if (cz.z !== maxz) continue;
			const key = cz.z + "/" + cz.x + "/" + cz.y;
			if (seen.has(key)) continue;
			seen.add(key);
			let e = this.tiles.get(key);
			const n = 2 ** cz.z, prio = Math.hypot((cz.x + .5) / n - cm[0], (cz.y + .5) / n - cm[1]);
			if (!e && this.over.has(key)) {
				held.push({
					key,
					prio
				});
				continue;
			}
			if (!e) {
				const btile = bldByKey.get(key);
				if (!tile.latestFeatureIndex?.rawTileData || !btile?.latestFeatureIndex?.rawTileData) continue;
				if (far < Infinity) {
					const n = 2 ** cz.z, dx = Math.max(cz.x / n - cm[0], 0, cm[0] - (cz.x + 1) / n), dy = Math.max(cz.y / n - cm[1], 0, cm[1] - (cz.y + 1) / n);
					if (Math.hypot(dx, dy) > far) continue;
				}
				e = {
					key,
					z: cz.z,
					x: cz.x,
					y: cz.y,
					state: "queued",
					tile,
					btile,
					builder: null,
					mesh: null,
					gpu: /* @__PURE__ */ new Map(),
					readyAt: 0,
					used: 0,
					prio: 0
				};
				this.tiles.set(key, e);
				queued = true;
			}
			e.used = this.frame;
			e.prio = prio;
			if (e.state === "ready") this.visible.push(e);
			else queued = true;
		}
		if (queued) this.schedule();
		let bytes = 0;
		for (const e of this.tiles.values()) bytes += e.bytes || 0;
		if (this.tiles.size > this.maxTiles || bytes > this.maxBytes) {
			const old = [...this.tiles.values()].filter((e) => e.used !== this.frame).sort((a, b) => a.used - b.used);
			for (const e of old) {
				if (this.tiles.size <= this.maxTiles && bytes <= this.maxBytes) break;
				for (const gl of this.ctx.keys()) this.free(gl, e);
				this.tiles.delete(e.key);
				bytes -= e.bytes || 0;
			}
		}
		for (const k of this.over.keys()) if (!seen.has(k)) this.over.delete(k);
		const inView = [...this.tiles.values()].filter((e) => e.used === this.frame), drops = farFirstDrops(inView, this.maxBytes);
		if (drops.length) {
			for (const e of drops) {
				for (const gl of this.ctx.keys()) this.free(gl, e);
				this.tiles.delete(e.key);
				this.over.set(e.key, e.bytes || 0);
			}
			const gone = new Set(drops);
			this.visible = this.visible.filter((e) => !gone.has(e));
		} else if (held.length) {
			const known = inView.every((e) => e.state === "ready") ? inView.reduce((sum, e) => sum + (e.bytes || 0), 0) : null;
			const back = readmitHeld(held, this.over, known, this.maxBytes);
			for (const k of back) this.over.delete(k);
			if (back.length) this.map?.triggerRepaint();
		}
	}
	schedule() {
		if (!this.timer) this.timer = setTimeout(() => this.work(), 1);
	}
	startWorkers() {
		if (this.workers) return this.workers.length > 0;
		this.workers = [];
		if (!this.useWorker) return false;
		const n = !this.phone && typeof navigator !== "undefined" && navigator.hardwareConcurrency >= 6 ? 2 : 1;
		try {
			for (let i = 0; i < n; i++) {
				const w = new Worker(new URL(
					/* @vite-ignore */
					new URL("../assets/worker-DcptNJBz.js", kitFileUrl("city/buildings.mjs")).href,
					"" + kitFileUrl("city/buildings.mjs")
				), { type: "module" });
				w.busy = null;
				w.onmessage = (ev) => this.onWorker(w, ev.data);
				w.onerror = (ev) => {
					console.warn("city-build: worker failed, building on the main thread", ev.message || ev);
					this.dropWorkers();
				};
				w.postMessage({
					type: "pack",
					pack: this.P.pack,
					through: this.through
				});
				this.workers.push(w);
			}
		} catch (e) {
			console.warn("city-build: no worker", e);
			this.dropWorkers();
		}
		return this.workers.length > 0;
	}
	dropWorkers() {
		for (const w of this.workers || []) {
			try {
				w.terminate();
			} catch {}
			if (w.busy && this.tiles.get(w.busy.key) === w.busy) this.tiles.delete(w.busy.key);
		}
		this.workers = [];
		this.useWorker = false;
		this.schedule();
	}
	onWorker(w, m) {
		const e = w.busy;
		w.busy = null;
		if (e && m.key === e.key && this.tiles.get(m.key) === e) {
			if (m.type === "done") {
				e.mesh = m.mesh;
				e.bytes = meshBytes(m.mesh);
				e.state = "ready";
				e.readyAt = performance.now();
				this.stats.built++;
				this.stats.buildMs += e.readyAt - e.t0;
				this.stats.verts += m.mesh.verts.byteLength / 32;
				if (this.on) this.map?.triggerRepaint();
			} else {
				console.warn("city-build: a tile failed in the worker", m.error);
				this.tiles.delete(e.key);
			}
		}
		this.schedule();
	}
	work() {
		this.timer = 0;
		const map = this.map;
		if (!map) return;
		const pending = [...this.tiles.values()].filter((e) => e.state !== "ready").sort((a, b) => a.prio - b.prio);
		if (this.startWorkers()) {
			for (const w of this.workers) while (!w.busy) {
				const e = pending.find((e) => e.state === "queued");
				if (!e) break;
				const raw = e.tile?.latestFeatureIndex?.rawTileData, braw = e.btile?.latestFeatureIndex?.rawTileData;
				if (!raw || !braw) {
					this.tiles.delete(e.key);
					pending.splice(pending.indexOf(e), 1);
					continue;
				}
				const pbf = raw.slice(0), bpbf = braw.slice(0);
				e.state = "building";
				e.t0 = performance.now();
				e.tile = null;
				e.btile = null;
				w.busy = e;
				w.postMessage({
					type: "build",
					key: e.key,
					z: e.z,
					x: e.x,
					y: e.y,
					pbf,
					bpbf,
					phone: this.phone,
					depth: this.wantDepth
				}, [pbf, bpbf]);
			}
			return;
		}
		const budget = map.isMoving() ? 2.5 : 7, t0 = performance.now();
		for (const e of pending) {
			if (performance.now() - t0 > budget) break;
			if (!e.builder) {
				const fi = e.tile?.latestFeatureIndex, bfi = e.btile?.latestFeatureIndex;
				let layers = null, blayers = null;
				try {
					layers = fi?.rawTileData ? fi.loadVTLayers() : null;
					blayers = bfi?.rawTileData ? bfi.loadVTLayers() : null;
				} catch {}
				if (!layers || !blayers) {
					this.tiles.delete(e.key);
					continue;
				}
				e.builder = new TileBuilder({
					z: e.z,
					x: e.x,
					y: e.y,
					extent: blayers.building?.extent || 4096,
					buildings: blayers.building || null,
					landuse: layers.landuse || null,
					passages: this.P.pack?.passageLift && fi?.rawTileData && bfi?.rawTileData ? passagePoints(new Uint8Array(fi.rawTileData), new Uint8Array(bfi.rawTileData), e) : null
				}, this.P, {
					phone: this.phone,
					classify: this.opts.classify,
					through: this.through
				});
				e.t0 = performance.now();
				e.tile = null;
				e.btile = null;
				e.state = "building";
			}
			const left = budget - (performance.now() - t0), ts = performance.now(), done = e.builder.step(Math.max(1, left));
			this.stats.mainBuildMs = (this.stats.mainBuildMs || 0) + performance.now() - ts;
			if (done) {
				e.mesh = e.builder.result(this.wantDepth);
				e.bytes = meshBytes(e.mesh);
				e.builder = null;
				e.state = "ready";
				e.readyAt = performance.now();
				this.stats.built++;
				this.stats.buildMs += e.readyAt - e.t0;
				this.stats.verts += e.mesh.verts.byteLength / 32;
				map.triggerRepaint();
			}
		}
		if ([...this.tiles.values()].some((e) => e.state !== "ready")) this.timer = setTimeout(() => this.work(), 6);
	}
	farLimit(zoom) {
		return cityFarLimit(zoom);
	}
	upload(gl, e, depth) {
		const t0 = performance.now(), m = e.mesh, D = depth ? m.depth : null, mesh = this.meshBuffers(gl, (D || m).verts.byteLength, (D || m).idx.byteLength);
		const vaos = D ? D.base.map((first) => this.depthVao(gl, mesh, first)) : [this.colorVao(gl, mesh)];
		const g = {
			...mesh,
			vaos,
			wide: !D || D.idx.BYTES_PER_ELEMENT === 4,
			depth: !!D
		};
		e.gpu.set(gl, g);
		g.inst = {};
		for (const kind of Object.keys(INST$5)) {
			const buf = m.inst?.[kind];
			if (!buf || !buf.byteLength) continue;
			const C = this.context(gl), tpl = this.template(gl, C, kind), vao = gl.createVertexArray(), vbo = gl.createBuffer();
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, tpl.vbo);
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
			gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
			gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
			for (const [loc] of INST$5[kind].attrs) {
				gl.enableVertexAttribArray(loc);
				gl.vertexAttribDivisor(loc, 1);
			}
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tpl.ibo);
			gl.bindVertexArray(null);
			gl.bindBuffer(gl.ARRAY_BUFFER, null);
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
			g.inst[kind] = {
				vao,
				vbo,
				tpl
			};
		}
		if (m.models?.data.byteLength) g.models = this.uploadModels(gl, this.context(gl), m.models);
		this.stats.uploadMs = (this.stats.uploadMs || 0) + performance.now() - t0;
		this.stats.uploads = (this.stats.uploads || 0) + 1;
		return g;
	}
	meshBuffers(gl, vSize, iSize) {
		const vbo = gl.createBuffer(), ibo = gl.createBuffer();
		gl.bindVertexArray(null);
		gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
		gl.bufferData(gl.ARRAY_BUFFER, vSize, gl.STATIC_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, iSize, gl.STATIC_DRAW);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
		return {
			vbo,
			ibo,
			vOff: 0,
			iOff: 0,
			done: false
		};
	}
	colorVao(gl, g) {
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo);
		const A = (i, n, type, norm, off) => {
			gl.enableVertexAttribArray(i);
			gl.vertexAttribPointer(i, n, type, norm, 32, off);
		};
		A(0, 2, gl.FLOAT, false, 0);
		A(1, 1, gl.FLOAT, false, 8);
		A(2, 4, gl.BYTE, true, 12);
		A(3, 1, gl.FLOAT, false, 16);
		A(4, 4, gl.UNSIGNED_BYTE, false, 20);
		A(5, 4, gl.UNSIGNED_BYTE, false, 24);
		A(6, 4, gl.UNSIGNED_BYTE, false, 28);
		return this.closeVao(gl, vao, g);
	}
	depthVao(gl, g, first) {
		const vao = gl.createVertexArray(), o = first * 20;
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo);
		for (const i of [
			0,
			1,
			2
		]) gl.enableVertexAttribArray(i);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, o);
		gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, o + 8);
		gl.vertexAttribIPointer(2, 2, gl.UNSIGNED_INT, 20, o + 12);
		return this.closeVao(gl, vao, g);
	}
	closeVao(gl, vao, g) {
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ibo);
		gl.bindVertexArray(null);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
		return vao;
	}
	feed(gl, g, m, budget) {
		const t0 = performance.now(), wide = m.idx.BYTES_PER_ELEMENT, V = new Uint8Array(m.verts.buffer, m.verts.byteOffset, m.verts.byteLength);
		let used = 0;
		if (g.vOff < V.length) {
			const n = Math.min(budget, V.length - g.vOff);
			gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo);
			gl.bufferSubData(gl.ARRAY_BUFFER, g.vOff, V, g.vOff, n);
			gl.bindBuffer(gl.ARRAY_BUFFER, null);
			g.vOff += n;
			used += n;
		}
		if (used < budget && g.vOff >= V.length && g.iOff < m.idx.length) {
			const n = Math.min(Math.max(1, Math.floor((budget - used) / wide)), m.idx.length - g.iOff);
			gl.bindVertexArray(null);
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ibo);
			gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, g.iOff * wide, m.idx, g.iOff, n);
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
			g.iOff += n;
			used += n * wide;
		}
		g.done = g.vOff >= V.length && g.iOff >= m.idx.length;
		const st = this.stats, dt = performance.now() - t0;
		st.uploadMs = (st.uploadMs || 0) + dt;
		st.feedMaxMs = Math.max(st.feedMaxMs || 0, dt);
		return used;
	}
	fullReady(gl, e, g, budget) {
		const m = e.mesh, src = this.gl && this.gl !== gl ? e.gpu.get(this.gl) : null;
		let G = g.full;
		if (!G) {
			if (!m.verts && !src?.done) {
				this.glassWait = true;
				return 0;
			}
			const iSize = m.chunks.reduce((n, c) => Math.max(n, c.i1), 0) * 4, vSize = m.vBytes;
			if (!vSize || !iSize) return 0;
			const mesh = this.meshBuffers(gl, vSize, iSize);
			G = g.full = {
				...mesh,
				vao: this.colorVao(gl, mesh),
				vSize,
				iSize
			};
		}
		let used = 0;
		if (m.verts && m.idx) {
			this.dropPull(G);
			used = this.feed(gl, G, {
				verts: m.verts,
				idx: m.idx
			}, budget);
		} else if (src?.done) used = this.glassPull(this.gl, src, gl, G);
		if (!G.done) {
			this.glassWait = true;
			return used;
		}
		for (const vao of g.vaos) gl.deleteVertexArray(vao);
		gl.deleteBuffer(g.vbo);
		gl.deleteBuffer(g.ibo);
		g.vbo = G.vbo;
		g.ibo = G.ibo;
		g.vaos = [G.vao];
		g.wide = true;
		g.depth = false;
		g.full = null;
		return used;
	}
	glassPull(from, src, gl, G) {
		let used = 0;
		const P = G.pull;
		if (P) {
			const state = from.clientWaitSync(P.sync, 0, 0);
			if (state === from.TIMEOUT_EXPIRED) return 0;
			if (state !== from.WAIT_FAILED) {
				const bytes = new Uint8Array(P.n);
				from.bindBuffer(from.COPY_READ_BUFFER, P.buf);
				from.getBufferSubData(from.COPY_READ_BUFFER, 0, bytes);
				from.bindBuffer(from.COPY_READ_BUFFER, null);
				const target = P.index ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
				gl.bindVertexArray(null);
				gl.bindBuffer(target, P.index ? G.ibo : G.vbo);
				gl.bufferSubData(target, P.at, bytes);
				gl.bindBuffer(target, null);
				if (P.index) G.iOff = (P.at + P.n) / 4;
				else G.vOff = P.at + P.n;
				used = P.n;
			}
			this.dropPull(G);
			G.done = G.vOff >= G.vSize && G.iOff * 4 >= G.iSize;
			if (G.done) return used;
		}
		const index = G.vOff >= G.vSize, at = index ? G.iOff * 4 : G.vOff, n = Math.min(GLASS_PULL, (index ? G.iSize : G.vSize) - at), buf = from.createBuffer();
		if (index) {
			const vao = from.getParameter(from.VERTEX_ARRAY_BINDING);
			from.bindVertexArray(null);
			const was = from.getParameter(from.ELEMENT_ARRAY_BUFFER_BINDING);
			from.bindBuffer(from.ELEMENT_ARRAY_BUFFER, buf);
			from.bindBuffer(from.ELEMENT_ARRAY_BUFFER, was);
			from.bindVertexArray(vao);
		}
		from.bindBuffer(from.COPY_WRITE_BUFFER, buf);
		from.bufferData(from.COPY_WRITE_BUFFER, n, from.STREAM_READ);
		from.bindBuffer(from.COPY_READ_BUFFER, index ? src.ibo : src.vbo);
		from.copyBufferSubData(from.COPY_READ_BUFFER, from.COPY_WRITE_BUFFER, at, 0, n);
		from.bindBuffer(from.COPY_READ_BUFFER, null);
		from.bindBuffer(from.COPY_WRITE_BUFFER, null);
		const sync = from.fenceSync(from.SYNC_GPU_COMMANDS_COMPLETE, 0);
		from.flush();
		if (sync) G.pull = {
			buf,
			sync,
			index,
			at,
			n
		};
		else from.deleteBuffer(buf);
		return used;
	}
	dropPull(G) {
		const P = G.pull;
		if (!P) return;
		this.gl?.deleteBuffer(P.buf);
		this.gl?.deleteSync(P.sync);
		G.pull = null;
	}
	freeFull(gl, g) {
		const G = g.full;
		if (!G) return;
		this.dropPull(G);
		gl.deleteVertexArray(G.vao);
		gl.deleteBuffer(G.vbo);
		gl.deleteBuffer(G.ibo);
		g.full = null;
	}
	release(e) {
		const m = e.mesh;
		m.depth = null;
		if (!this.phone || !m.verts || e.gpu.size < 2 || ![...e.gpu.values()].every((x) => x.done)) return;
		m.verts = null;
		m.idx = null;
		m.inst = null;
		m.models = m.models && {
			...m.models,
			data: { byteLength: m.models.data.byteLength }
		};
	}
	free(gl, e) {
		const g = e.gpu.get(gl);
		if (!g) return;
		this.freeFull(gl, g);
		for (const vao of g.vaos) gl.deleteVertexArray(vao);
		gl.deleteBuffer(g.vbo);
		gl.deleteBuffer(g.ibo);
		if (g.models) {
			gl.deleteVertexArray(g.models.vao);
			gl.deleteBuffer(g.models.vbo);
		}
		for (const I of Object.values(g.inst || {})) {
			gl.deleteVertexArray(I.vao);
			gl.deleteBuffer(I.vbo);
		}
		e.gpu.delete(gl);
	}
	signText(gl, u) {
		if (this.signAtlas === void 0) this.signAtlas = buildSignAtlas();
		const A = this.signAtlas, unit = 14;
		let T = (this.signTex ||= /* @__PURE__ */ new WeakMap()).get(gl);
		if (A && !T) {
			const t = gl.createTexture(), act = gl.getParameter(gl.ACTIVE_TEXTURE), fy = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), al = gl.getParameter(gl.UNPACK_ALIGNMENT), pm = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, t);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, SIGN_ATLAS.size, SIGN_ATLAS.size, 0, gl.RED, gl.UNSIGNED_BYTE, A.data);
			gl.generateMipmap(gl.TEXTURE_2D);
			for (const [k, v] of [
				[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
				[gl.TEXTURE_MAG_FILTER, gl.LINEAR],
				[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
				[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
			]) gl.texParameteri(gl.TEXTURE_2D, k, v);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, fy);
			gl.pixelStorei(gl.UNPACK_ALIGNMENT, al);
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pm);
			gl.activeTexture(act);
			this.signTex.set(gl, T = t);
		}
		if (T) {
			gl.uniform1fv(u.u_signHW, A.hWidth);
			gl.uniform1fv(u.u_signVL, A.vLen);
		}
		gl.uniform1i(u.u_signText, unit);
		gl.uniform1f(u.u_signOn, T ? 1 : 0);
	}
	nameAtlasOf() {
		if (this.nameAtlas === void 0) {
			const A = NAME_ATLAS;
			this.nameAtlas = typeof globalThis.document?.createElement === "function" ? {
				slots: new NameSlots(A.slots),
				width: new Float32Array(A.slots),
				ver: new Int32Array(A.slots),
				data: new Uint8Array(A.size * A.height)
			} : null;
		}
		return this.nameAtlas;
	}
	nameSlot(N, name) {
		const { slot, fresh } = N.slots.take(name);
		if (!fresh) return slot;
		const cell = drawNameCell(name, publicKind(name), schoolSignName(name) ? SCHOOL_TRACKING : 0), A = NAME_ATLAS, x0 = slot % A.cols * A.W, y0 = Math.floor(slot / A.cols) * A.H;
		for (let row = 0; row < A.H; row++) N.data.fill(0, (y0 + row) * A.size + x0, (y0 + row) * A.size + x0 + A.W);
		if (cell) for (let row = 0; row < A.H; row++) N.data.set(cell.data.subarray(row * A.W, (row + 1) * A.W), (y0 + row) * A.size + x0);
		N.width[slot] = cell ? cell.width : .5;
		N.ver[slot]++;
		return slot;
	}
	nameUniforms(gl, u, names) {
		const buf = this.nameBuf ||= /* @__PURE__ */ new Float32Array(64);
		buf.fill(0);
		const N = this.nameAtlasOf();
		if (!N) {
			names.forEach((name, k) => {
				if (k < 32) buf[k * 2] = publicKind(name) * 128;
			});
			gl.uniform4fv(u.u_name, buf);
			return;
		}
		N.slots.next();
		names.forEach((name, k) => {
			if (k >= 32) return;
			const s = this.nameSlot(N, name);
			buf[k * 2] = s + 1 + publicKind(name) * 128;
			buf[k * 2 + 1] = s >= 0 ? N.width[s] : .5;
		});
		const A = NAME_ATLAS, unit = 15;
		let T = (this.nameTex ||= /* @__PURE__ */ new WeakMap()).get(gl);
		let stale = !T;
		for (let i = 0; !stale && i < A.slots; i++) stale = T.ver[i] !== N.ver[i];
		if (!stale) {
			gl.uniform1i(u.u_nameText, unit);
			gl.uniform4fv(u.u_name, buf);
			return;
		}
		const act = gl.getParameter(gl.ACTIVE_TEXTURE);
		gl.activeTexture(gl.TEXTURE0 + unit);
		if (!T) {
			const t = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, t);
			gl.texStorage2D(gl.TEXTURE_2D, Math.log2(A.height) + 1, gl.R8, A.size, A.height);
			for (const [k, v] of [
				[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
				[gl.TEXTURE_MAG_FILTER, gl.LINEAR],
				[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
				[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
			]) gl.texParameteri(gl.TEXTURE_2D, k, v);
			this.nameTex.set(gl, T = {
				t,
				ver: new Int32Array(A.slots).fill(-1)
			});
		} else gl.bindTexture(gl.TEXTURE_2D, T.t);
		let changed = false;
		for (let i = 0; i < A.slots; i++) if (T.ver[i] !== N.ver[i]) {
			if (!changed) gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
			const x0 = i % A.cols * A.W, y0 = Math.floor(i / A.cols) * A.H;
			gl.pixelStorei(gl.UNPACK_ROW_LENGTH, A.size);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, A.W, A.H, gl.RED, gl.UNSIGNED_BYTE, N.data, y0 * A.size + x0);
			gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
			T.ver[i] = N.ver[i];
			changed = true;
		}
		if (changed) {
			gl.generateMipmap(gl.TEXTURE_2D);
			gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
		}
		gl.activeTexture(act);
		gl.uniform1i(u.u_nameText, unit);
		gl.uniform4fv(u.u_name, buf);
	}
	paletteFor() {
		const P = this.P, th = this.theme, mode = P.modes[this.tone] || P.modes.simcity || {}, sat = num$1(mode.saturation?.[th], 1), bri = num$1(mode.brightness?.[th], 1), lw = P.modes.colorMath?.lumaWeights || [
			.2126,
			.7152,
			.0722
		];
		const L = (h) => {
			const c = hexRGB$1(h).map((v) => v ** 2.2), Y = c[0] * lw[0] + c[1] * lw[1] + c[2] * lw[2];
			return c.map((v) => (Y + (v - Y) * sat) * bri);
		};
		const pick = (o) => o && (o[th] || o.light);
		const mwall = [], mglass = [], mfac = [], mbay = [], defGlass = pick(P.glass) || "#52696C";
		for (let i = 0; i < 44; i++) {
			const m = P.materials[i];
			if (!m) {
				mwall.push(0, 0, 0);
				mglass.push(0, 0, 0);
				mfac.push(-1, 0, 0, 0);
				mbay.push(0);
				continue;
			}
			mbay.push(m.bayEff || 0);
			mwall.push(...L(pick(m.wall) || "#999999"));
			let g = pick(m.glass);
			if (!g && m.family.startsWith("type-")) {
				const T = P.types[P.byKey[m.family.slice(5)]];
				g = T && pick(T.glass);
			}
			mglass.push(...L(g || defGlass));
			mfac.push(m.pattern, m.winW, m.winH, m.refl);
		}
		const roofPal = [];
		for (let i = 0; i < 76; i++) {
			const r = P.roofs[i];
			roofPal.push(...r ? L(pick(r) || "#888888") : [
				.3,
				.3,
				.3
			]);
		}
		const ground = [], tA = [], tB = [], tC = [], tD = [], tE = [], tF = [], tG = [], litMean = [];
		const NL = th === "dark" && this.night?.lights ? P.pack?.night?.lights : null;
		const litCols = P.lit.colors.map((c) => c.map((v) => v ** 2.2)), em = num$1(mode.windowEmission, 1), emK = NL ? num$1(NL.emissionMul, 1) : 1, gemK = NL ? num$1(NL.groundEmissionMul, 1) : 1;
		for (const T of P.types) {
			const gc = pick(T.groundColor);
			ground.push(...gc ? L(gc) : [
				0,
				0,
				0
			], gc ? 1 : 0);
			tA.push(T.floorM, T.bayEff, T.winW, T.winH);
			tB.push(T.groundM, T.groundGlass, T.litRatio, T.groundLit);
			const pat = T.pattern;
			let p1 = 0, p2 = 0, p3 = 0;
			if (pat === 0) {
				p1 = T.baysPerGroup?.[0] ?? 2;
				p2 = T.baysPerGroup?.[1] ?? 4;
			} else if (pat === 1) {
				p1 = T.balconyEvery;
				p2 = T.balconyBright;
			} else if (pat === 2) p1 = T.spandrelM;
			else if (pat === 3) {
				p1 = T.mullionM;
				p2 = T.beltEvery;
				p3 = T.beltM;
			} else if (pat === 4) p1 = T.ribM ? .15 : 0;
			tC.push(pat, p1, p2, p3);
			const w = T.tempW;
			tD.push(w[0], w[0] + w[1], gc ? 1 : 0, 0);
			litMean.push(...[
				0,
				1,
				2
			].map((i) => w[0] * litCols[0][i] + w[1] * litCols[1][i] + w[2] * litCols[2][i]));
			const fm = T.nightFloorMul || P.lit.floorMul;
			tE.push((Number.isFinite(T.nightEmission) ? T.nightEmission : P.lit.emission) * em * emK, (Number.isFinite(T.nightGroundEmission) ? T.nightGroundEmission : P.lit.groundEmission) * em * gemK, num$1(fm[0], .65), num$1(fm[1], 1.2));
			const tiers = T.tiers, tm = tiers?.multipliers || [
				1,
				1,
				1
			], tw = tiers?.weights || [
				0,
				0,
				0
			];
			tF.push(num$1(T.nightWin?.[0], 0), num$1(T.nightWin?.[1], 0), T.maxContig, tiers ? num$1(tw[0], 0) + num$1(tw[1], 0) : 0);
			tG.push(num$1(tm[0], 1), num$1(tm[1], 1), num$1(tm[2], 1), tiers ? num$1(tw[0], 0) : 0);
		}
		const house = P.types[0], shop = P.types[2], office = P.types[P.byKey.office] || P.types[3];
		const pitched = (pick(house.pitched?.colors) || [
			"#855B49",
			"#656F68",
			"#9D7658"
		]).flatMap(L);
		const awning = (pick(shop.awning?.colors) || [
			"#9C614D",
			"#667C6B",
			"#C2AC76"
		]).flatMap(L);
		const SG = P.signs || {}, sign = Array.from({ length: 8 }, (_, i) => L((SG.colors || ["#C8372D"])[i % (SG.colors || ["#C8372D"]).length])).flat(), signInk = [L(SG.ink?.light || "#F7F5EE"), L(SG.ink?.dark || "#1E2326")].flat(), pub = PUBLIC_LOOK.flatMap((look) => [
			look.body,
			look.ink,
			look.panel,
			look.mark
		].flatMap(L)), signNight = num$1(SG.nightEmission, .95) * (NL ? num$1(NL.signMul, 1) : 1);
		const light = th === "dark" ? P.dark : P.light, lc = hexRGB$1(light.color || "#ffffff").map((v) => v ** 2.2), mx = Math.max(...lc), MN = NL?.moon, mc = MN ? hexRGB$1(MN.color || "#ffffff").map((v) => v ** 2.2) : [
			1,
			1,
			1
		], mm = Math.max(...mc), lightCol = lc.map((v, i) => v / mx * (MN ? mc[i] / mm * num$1(MN.k, 1) : 1));
		const sideDark = th === "dark" ? num$1(light.maxSideDarken, .15) : num$1(light.maxSideDarken, .2), roofBright = num$1(light.maxRoofBrighten, th === "dark" ? .05 : .08);
		const R = office.dayReflection || {}, on = R.enabled !== false, pair = (v, a, b) => Array.isArray(v) ? [num$1(v[0], a), num$1(v[1] ?? v[0], b)] : v != null && Number.isFinite(+v) ? [+v, +v] : [a, b];
		const dr = pair(R.diffuseRangeLinear, .66, 1.04), mh = pair(R.mixByHeight, .06, .2), bw = pair(R.bandWidthRatio, .2, .35), hr = pair(R.heightRangeRatio, .15, .95), fsr = pair(R.faceStrengthRange, .65, 1), bd = pair(R.bandDeltaLStar, 4, 7);
		const refl = [
			dr[0],
			dr[1],
			mh[0],
			mh[1]
		], reflB = [
			on ? num$1(R.maxMix, .24) : 0,
			bw[0],
			bw[1],
			0
		], reflH = [
			hr[0],
			hr[1],
			fsr[0],
			fsr[1]
		], reflD = on ? [
			bd[0],
			bd[1],
			0,
			0
		] : [
			0,
			0,
			0,
			0
		];
		const sky = [...L(R.skyHorizon || "#EEF3F1"), ...L(R.skyZenith || "#C5E4F7")];
		const AR = office.articulation, be = AR?.beltEveryFloors, beArr = (Array.isArray(be) ? be : be != null ? [be] : [
			6,
			8,
			10
		]).map((v) => num$1(v, 6)), tz = pair(AR?.topZoneHeightRatio, .06, .1);
		const art = AR ? [
			num$1(AR.minHeightM, 60),
			num$1(AR.minDetailZoom, 16.5),
			0,
			0
		] : [
			0,
			99,
			0,
			0
		];
		const artTop = [
			tz[0],
			tz[1],
			num$1(AR?.maxTopZoneHeightM, 4.5)
		], artBelt = [
			beArr[0],
			beArr[1] ?? beArr[0],
			beArr[2] ?? beArr[beArr.length - 1],
			Math.min(3, beArr.length)
		];
		const bh = pair(AR?.beltHeightM, .35, .55), cw = pair(AR?.cornerWidthM, .35, .65), cd = pair(AR?.cornerDeltaLStar, 5, 9), kd = pair(AR?.crownDeltaLStar, 8, 14);
		const artDim = [
			bh[0],
			bh[1],
			cw[0],
			cw[1]
		], artDL = [
			cd[0],
			cd[1],
			kd[0],
			kd[1]
		];
		const TH = P.through, thGlass = L(pick(TH.glass) || "#A9CBD8"), thFrame = L(pick(TH.frame) || "#55626A"), thInside = L(typeof TH.inside === "string" ? TH.inside : pick(TH.inside) || "#F3ECDA");
		const through = [
			RAIL_Q.base,
			RAIL_Q.step,
			0,
			TH.depthOpen ? 1 : 0
		], thBand = [
			TH.below,
			TH.above,
			TH.mull,
			TH.mullEvery
		], thMix = [
			TH.skyMix,
			TH.insideMix,
			TH.nightEmission
		];
		const HK = P.hanok, hc = HK ? HK.colors?.[th] || HK.colors?.light : null;
		const hk = (hc ? [
			hc.wood,
			hc.plaster,
			hc.paper,
			hc.stone,
			hc.dam,
			hc.soffit,
			HK.night?.paper || "#FFC774",
			hc.ridge
		] : new Array(8).fill("#888888")).flatMap(L);
		const giwa = [
			0,
			1,
			2
		].flatMap((i) => L(hc ? hc.giwa[i % hc.giwa.length] : "#555555")).concat(L(hc?.spire || "#C99B3A"));
		const hk2 = (hc ? [
			...[
				0,
				1,
				2
			].map((i) => (hc.thatch || ["#C3A05E"])[i % (hc.thatch || [1]).length]),
			hc.mud || "#C4AA83",
			...[0, 1].map((i) => (hc.field || ["#9C978B"])[i % (hc.field || [1]).length]),
			hc.glass || "#718887"
		] : new Array(7).fill("#888888")).flatMap(L);
		const KG = HK?.tall?.skirtGroup || {}, hkG = [
			num$1(KG.widthM, 8),
			num$1(KG.gapM, 2.2),
			num$1(KG.cornerK, .2),
			num$1(KG.cornerM?.[0], 3.5),
			num$1(KG.cornerM?.[1], 6.5),
			num$1(KG.minM, 4.5),
			0,
			0
		];
		const hkP = HK ? [
			num$1(HK.baseM, .55),
			num$1(HK.postM, .24),
			num$1(HK.paperShare, .55),
			num$1(HK.night?.litShare, .6)
		] : [
			0,
			0,
			0,
			0
		], hkE = [HK ? num$1(HK.night?.emission, .85) : 0, 0];
		const ST = NL?.street;
		return {
			nightUp: [...ST ? hexRGB$1(ST.color || "#FF9F52").map((v) => v ** 2.2 * num$1(ST.strength, 0)) : [
				0,
				0,
				0
			], ST ? num$1(ST.heightM, 6) : 1],
			nightK: NL ? [
				num$1(NL.litRatioMul, 1),
				num$1(NL.litRatioMax, 1),
				num$1(NL.groundLitMul, 1),
				num$1(NL.groundLitMax, 1)
			] : [
				1,
				1e3,
				1,
				1e3
			],
			nightF: NL ? [num$1(NL.farGlow, 0), num$1(MN?.roofK, 1)] : [0, 1],
			hk,
			hk2,
			hkG,
			giwa,
			hkP,
			hkE,
			through,
			thBand,
			thGlass,
			thFrame,
			thInside,
			thMix,
			mwall,
			mglass,
			mfac,
			mbay,
			roofPal,
			ground,
			tA,
			tB,
			tC,
			tD,
			tE,
			tF,
			tG,
			litMean,
			pitched,
			awning,
			sign,
			signInk,
			pub,
			signNight,
			equip: L(pick(P.equip.colors)),
			lit: litCols.flat(),
			lightCol,
			shade: [
				sideDark,
				roofBright,
				th === "dark" ? 1 : 0,
				0
			],
			ao: [num$1(P.ao.opacity, .1), num$1(P.ao.widthM, .5)],
			refl,
			reflB,
			reflH,
			reflD,
			sky,
			art,
			artTop,
			artBelt,
			artDim,
			artDL,
			lodPx: P.lodPx
		};
	}
	sunDir() {
		let az, el;
		try {
			const s = sunPosition(window.__sunTime || /* @__PURE__ */ new Date());
			az = s.azimuth;
			el = s.elevation;
		} catch {
			el = -1;
		}
		if (!(el > 3) || this.theme === "dark") {
			az = num$1(this.P.refSun.azimuthDeg, 225);
			el = num$1(this.P.refSun.elevationDeg, 42);
		}
		const a = az * RAD, e = el * RAD;
		return [
			Math.sin(a) * Math.cos(e),
			-Math.cos(a) * Math.cos(e),
			Math.sin(e)
		];
	}
	render(gl, options) {
		this.frame++;
		this.now = performance.now();
		if (!this.shown()) {
			this.visible = [];
			return;
		}
		this.collect();
		this.draw(gl, options.defaultProjectionData.mainMatrix, false);
	}
	drawDepth(gl, M, erase = false, box = null) {
		if (!this.shown() || !this.visible.length) {
			this.xr = null;
			return false;
		}
		if (!box) this.xrayFrame(gl, M);
		return this.draw(gl, M, true, false, erase, box);
	}
	setXray(targets) {
		this.xrayIn = targets && targets.length ? targets : null;
	}
	xrayFrame(gl, M) {
		const X = this.P.xray;
		this.xr = null;
		if (!this.xrayIn || !X) {
			this.xrSeen?.clear();
			return;
		}
		const now = performance.now(), seen = this.xrSeen || (this.xrSeen = /* @__PURE__ */ new Map()), cand = [], live = /* @__PURE__ */ new Set(), c = [
			0,
			0,
			0,
			0
		];
		const proj = (x, y, z) => {
			c[3] = M[3] * x + M[7] * y + M[11] * z + M[15];
			c[0] = M[0] * x + M[4] * y + M[8] * z + M[12];
			c[1] = M[1] * x + M[5] * y + M[9] * z + M[13];
			c[2] = M[2] * x + M[6] * y + M[10] * z + M[14];
		};
		for (const t of this.xrayIn) {
			const dx = t.bx - t.ax, dy = t.by - t.ay, L = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(L / (X.pieceM * t.m))), ux = L > 0 ? dx / L : 1, uy = L > 0 ? dy / L : 0, px = -uy * t.w, py = ux * t.w;
			for (let k = 0; k < n; k++) {
				const s0 = L * k / n, s1 = L * (k + 1) / n;
				let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, zf = -Infinity, behind = false;
				for (let q = 0; q < 8; q++) {
					const s = q & 1 ? s1 : s0, sd = q & 2 ? 1 : -1;
					proj(t.ax + ux * s + px * sd, t.ay + uy * s + py * sd, q & 4 ? t.z1 : t.z0);
					if (c[3] <= 1e-9) {
						behind = true;
						break;
					}
					const nx = c[0] / c[3], ny = c[1] / c[3], nz = c[2] / c[3];
					if (nx < x0) x0 = nx;
					if (nx > x1) x1 = nx;
					if (ny < y0) y0 = ny;
					if (ny > y1) y1 = ny;
					if (nz > zf) zf = nz;
				}
				if (behind || x1 < -1.05 || x0 > 1.05 || y1 < -1.05 || y0 > 1.05 || zf > 1) continue;
				const id = t.id + "#" + k;
				live.add(id);
				if (!seen.has(id)) seen.set(id, now);
				cand.push({
					id,
					r: [
						x0,
						y0,
						x1,
						y1
					],
					d: Math.min(1, zf * .5 + .5),
					c: Math.hypot((x0 + x1) / 2, (y0 + y1) / 2)
				});
			}
		}
		for (const id of seen.keys()) if (!live.has(id)) seen.delete(id);
		if (!cand.length) return;
		cand.sort((a, b) => a.c - b.c);
		const n = Math.min(cand.length, X.maxTargets, XR_N), R = new Float32Array(XR_N * 4), D = new Float32Array(XR_N * 2);
		let fading = false;
		const U = [
			Infinity,
			Infinity,
			-Infinity,
			-Infinity
		];
		for (let i = 0; i < n; i++) {
			const t = cand[i], w = Math.min(1, (now - seen.get(t.id)) / Math.max(1, X.fadeMs));
			if (w < 1) fading = true;
			R.set(t.r, i * 4);
			D[i * 2] = t.d;
			D[i * 2 + 1] = w * w * (3 - 2 * w);
			U[0] = Math.min(U[0], t.r[0]);
			U[1] = Math.min(U[1], t.r[1]);
			U[2] = Math.max(U[2], t.r[2]);
			U[3] = Math.max(U[3], t.r[3]);
		}
		const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, [fx, fy] = xrayFeather(X.featherPx, w, h, gl.canvas.clientWidth);
		U[0] -= fx;
		U[1] -= fy;
		U[2] += fx;
		U[3] += fy;
		const cells = this.xrSpare ||= new Uint8Array(1280 * XR_N), layers = xrayCells(R, n, [fx, fy], w, h, cells);
		if (!this.xrCells || !sameBytes(cells, this.xrCells)) {
			this.xrSpare = this.xrCells;
			this.xrCells = cells;
			this.xrTurn++;
		}
		this.xr = {
			R,
			D,
			n,
			U,
			fading: fading || this.glassWait,
			layers
		};
	}
	xrayTexture(gl, xr) {
		let T = (this.xrTex ||= /* @__PURE__ */ new WeakMap()).get(gl);
		if (T && (!xr || T.turn === this.xrTurn)) return;
		const act = gl.getParameter(gl.ACTIVE_TEXTURE);
		gl.activeTexture(gl.TEXTURE0 + XR_UNIT);
		if (!T) {
			T = {
				t: gl.createTexture(),
				turn: -1,
				layers: 0
			};
			this.xrTex.set(gl, T);
			gl.bindTexture(gl.TEXTURE_2D, T.t);
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, 32, 40 * XR_N);
			for (const [k, v] of [
				[gl.TEXTURE_MIN_FILTER, gl.NEAREST],
				[gl.TEXTURE_MAG_FILTER, gl.NEAREST],
				[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
				[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
			]) gl.texParameteri(gl.TEXTURE_2D, k, v);
		}
		if (xr) {
			const fy = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), pm = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
			const rows = Math.min(XR_N, Math.max(xr.layers + 1, T.layers)) * 40;
			gl.bindTexture(gl.TEXTURE_2D, T.t);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 32, rows, gl.RED_INTEGER, gl.UNSIGNED_BYTE, this.xrCells);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, fy);
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pm);
			T.turn = this.xrTurn;
			T.layers = xr.layers;
		}
		gl.activeTexture(act);
	}
	xrayUniforms(gl, u, glass, reads) {
		const xr = this.xr, X = this.P.xray;
		this.xrayTexture(gl, reads && xr ? xr : null);
		gl.uniform1i(u.u_xm, XR_UNIT);
		if (!xr) {
			gl.uniform1i(u.u_xn, 0);
			if (this.P.pack.watercolor?.lines) gl.uniform4f(u.u_xv, gl.drawingBufferWidth, gl.drawingBufferHeight, 1, 0);
			else gl.uniform4f(u.u_xv, 1, 1, 1, 0);
			return;
		}
		gl.uniform4fv(u.u_xr, xr.R);
		gl.uniform2fv(u.u_xd, xr.D);
		gl.uniform1i(u.u_xn, xr.n);
		gl.uniform4f(u.u_xv, gl.drawingBufferWidth, gl.drawingBufferHeight, xrayFeather(X.featherPx, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.canvas.clientWidth)[2], glass ? 1 : 0);
		if (glass) gl.uniform4f(u.u_xa, X.alpha, X.edgeAlpha, X.edgePx * (gl.drawingBufferWidth / Math.max(1, gl.canvas.clientWidth || gl.drawingBufferWidth)), 0);
	}
	drawGlass(gl, M) {
		this.glassWait = false;
		if (!this.xr || !this.shown() || !this.visible.length) return false;
		return this.draw(gl, M, false, true);
	}
	uniforms(gl, u, depthOnly, glass, zoom) {
		const K = this.palette || (this.palette = this.paletteFor()), sm = smoothstep;
		gl.uniform4fv(u.u_through, K.through);
		gl.uniform4fv(u.u_thBand, K.thBand);
		if (!depthOnly) {
			gl.uniform3fv(u.u_thGlass, K.thGlass);
			gl.uniform3fv(u.u_thFrame, K.thFrame);
			gl.uniform3fv(u.u_thInside, K.thInside);
			gl.uniform3fv(u.u_thMix, K.thMix);
			gl.uniform4fv(u.u_tA, K.tA);
			gl.uniform4fv(u.u_tB, K.tB);
			gl.uniform4fv(u.u_tC, K.tC);
			gl.uniform4fv(u.u_tD, K.tD);
			gl.uniform4fv(u.u_tE, K.tE);
			gl.uniform4fv(u.u_tF, K.tF);
			gl.uniform4fv(u.u_tG, K.tG);
			gl.uniform3fv(u.u_mwall, K.mwall);
			gl.uniform3fv(u.u_mglass, K.mglass);
			gl.uniform4fv(u.u_mfac, K.mfac);
			gl.uniform1fv(u.u_mbay, K.mbay);
			gl.uniform3fv(u.u_roofPal, K.roofPal);
			gl.uniform3fv(u.u_hk, K.hk);
			gl.uniform3fv(u.u_hk2, K.hk2);
			gl.uniform3fv(u.u_giwa, K.giwa);
			gl.uniform4fv(u.u_hkP, K.hkP);
			gl.uniform2fv(u.u_hkE, K.hkE);
			gl.uniform4fv(u.u_hkG, K.hkG);
			this.signText(gl, u);
			gl.uniform4fv(u.u_ground, K.ground);
			gl.uniform3fv(u.u_pitched, K.pitched);
			gl.uniform3fv(u.u_awning, K.awning);
			gl.uniform3fv(u.u_sign, K.sign);
			gl.uniform3fv(u.u_signInk, K.signInk);
			gl.uniform3fv(u.u_pub, K.pub);
			gl.uniform1f(u.u_signNight, K.signNight);
			gl.uniform3fv(u.u_equip, K.equip);
			gl.uniform3fv(u.u_lit, K.lit);
			gl.uniform3fv(u.u_litMean, K.litMean);
			gl.uniform3fv(u.u_sun, this.sunDir());
			gl.uniform3fv(u.u_lightCol, K.lightCol);
			gl.uniform4fv(u.u_shade, K.shade);
			gl.uniform4fv(u.u_nightUp, K.nightUp);
			gl.uniform4fv(u.u_nightK, K.nightK);
			gl.uniform2fv(u.u_nightF, K.nightF);
			gl.uniform2fv(u.u_ao, K.ao);
			gl.uniform4fv(u.u_refl, K.refl);
			gl.uniform4fv(u.u_reflB, K.reflB);
			gl.uniform4fv(u.u_reflH, K.reflH);
			gl.uniform4fv(u.u_reflD, K.reflD);
			gl.uniform3fv(u.u_sky, K.sky);
			gl.uniform4f(u.u_art, K.art[0], K.art[1], zoom, K.art[3]);
			gl.uniform3fv(u.u_artTop, K.artTop);
			gl.uniform4fv(u.u_artBelt, K.artBelt);
			gl.uniform4fv(u.u_artDim, K.artDim);
			gl.uniform4fv(u.u_artDL, K.artDL);
			gl.uniform2fv(u.u_lodPx, K.lodPx);
		}
		const lodE = this.P.lod.equipment;
		gl.uniform2f(u.u_detail, sm(lodE[0], lodE[1], zoom), sm(lodE[1], lodE[1] + .5, zoom));
		gl.uniform1f(u.u_maxH, this.maxHeight);
		gl.uniform1f(u.u_S, S);
		const LR = this.lowRise;
		gl.uniform2f(u.u_low, LR ? LR.maxHeightM : 0, LR ? sm(LR.zoom[0], LR.zoom[1], zoom) : 1);
		if (!depthOnly) {
			gl.uniform1f(u.u_debug, this.debug);
			gl.uniform1f(u.u_door, this.P.doors ? 1 : 0);
			gl.uniform1f(u.u_litLand, this.P.litLand / 255);
		}
		this.xrayUniforms(gl, u, glass, depthOnly || glass);
	}
	draw(gl, M, depthOnly, glass = false, erase = false, box = null) {
		const t0 = performance.now(), map = this.map, C = this.context(gl), zoom = map.getZoom(), now = this.now || performance.now();
		let prog = depthOnly ? C.depth : this.colorProg(gl, C), u = prog.u;
		gl.useProgram(prog.p);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		gl.depthMask(true);
		if (this.cull === "none" || !depthOnly && this.P.pack.watercolor?.lines) gl.disable(gl.CULL_FACE);
		else {
			gl.enable(gl.CULL_FACE);
			gl.cullFace(gl.BACK);
			gl.frontFace(this.cull === "ccw" ? gl.CCW : gl.CW);
		}
		gl.disable(gl.BLEND);
		gl.disable(gl.STENCIL_TEST);
		if (!box) gl.disable(gl.SCISSOR_TEST);
		if (depthOnly) gl.colorMask(erase, erase, erase, erase);
		else gl.colorMask(true, true, true, true);
		this.uniforms(gl, u, depthOnly, glass, zoom);
		if (glass) {
			gl.depthMask(false);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
		}
		const hi = zoom >= this.lodHi, zoomGrow = cityGrow(this.phone, zoom);
		const M64 = this.M64, M32 = this.M32, skirts = [], models = [];
		let growing = false, drawn = false, draws = 0;
		const far = this.phone ? this.farLimit(zoom) : null, cc = map.getCenter(), cmx = cc.lng / 360 + .5, cmy = .5 - Math.log(Math.tan(Math.PI / 4 + cc.lat * RAD / 2)) / (2 * Math.PI);
		let budget = this.phone ? 15e5 : 3e6;
		for (const e of this.visible) {
			let g = e.gpu.get(gl);
			if (glass && g?.depth && !g.done) continue;
			if (!g || !g.done) {
				if (budget <= 0) {
					growing = true;
					continue;
				}
				if (!(g?.depth ? e.mesh.depth : e.mesh.verts)) {
					this.tiles.delete(e.key);
					for (const g2 of this.ctx.keys()) this.free(g2, e);
					this.schedule();
					continue;
				}
				if (!g) g = this.upload(gl, e, depthOnly && !this.glassy);
				budget -= this.feed(gl, g, g.depth ? e.mesh.depth : e.mesh, budget);
				if (!g.done) {
					growing = true;
					continue;
				}
			}
			if (depthOnly && (e.mesh.depth || this.phone && e.mesh.verts)) this.release(e);
			if (depthOnly && g.full && !this.glassy) this.freeFull(gl, g);
			const m = e.mesh;
			const t = Math.min(1, (now - e.readyAt) / 420), grow = zoomGrow * (t < 1 ? (growing = true, t * t * (3 - 2 * t)) : 1);
			if (grow <= 0) continue;
			const tox = cmx - m.ox, toy = cmy - m.oy;
			for (let i = 0; i < 16; i++) M64[i] = M[i];
			for (let r = 0; r < 4; r++) M64[12 + r] = M[r] * m.ox + M[4 + r] * m.oy + M[12 + r];
			M32.set(M64);
			if (depthOnly) {
				const next = g.depth ? C.depthSlim ||= compile$1(gl, VS_DEPTH, FS_DEPTH) : C.depth;
				if (next !== prog) {
					prog = next;
					u = prog.u;
					gl.useProgram(prog.p);
					this.uniforms(gl, u, true, false, zoom);
				}
			}
			gl.uniformMatrix4fv(u.u_matrix, false, M32);
			gl.uniform1f(u.u_mpu, m.mpu);
			gl.uniform2f(u.u_wo, m.wox, m.woy);
			gl.uniform1f(u.u_grow, grow);
			if (!depthOnly && m.names?.length) this.nameUniforms(gl, u, m.names);
			let ready = !glass;
			if (!g.depth) gl.bindVertexArray(g.vaos[0]);
			const sk = Object.keys(g.inst || {}).length ? {
				g,
				m,
				M: Float32Array.from(M32),
				chunks: []
			} : null;
			for (const [ci, c] of m.chunks.entries()) {
				if (!this.noCull && !this.inView(M64, c, m.mpu * grow)) continue;
				if (box && !this.hitsBox(M64, c, m.mpu * grow, box)) continue;
				if (glass && !this.hitsBox(M64, c, m.mpu * grow, this.xr.U)) continue;
				const a = hi ? c.iLo : c.i0, b = hi ? c.i1 : c.iW, nk = sk ? Object.values(c.k).some(([k0, kF, k1]) => (hi ? k1 : kF) > k0) : false;
				if (b <= a && !nk) continue;
				let f = 1;
				if (far) {
					const d = (Math.hypot((c.x0 + c.x1) / 2 - tox, (c.y0 + c.y1) / 2 - toy) - Math.hypot(c.x1 - c.x0, c.y1 - c.y0) / 2) / m.mpu;
					f = 1 - smoothstep(far[0], far[1], d);
					if (f <= 0) continue;
					gl.uniform1f(u.u_grow, grow * f);
				}
				if (nk) sk.chunks.push(c, grow * f);
				if (b > a) {
					if (!ready) {
						if (g.depth) {
							if (budget <= 0) {
								this.glassWait = true;
								break;
							}
							budget -= this.fullReady(gl, e, g, budget);
							if (g.depth) break;
						}
						ready = true;
						gl.bindVertexArray(g.vaos[0]);
					}
					if (g.depth) gl.bindVertexArray(g.vaos[ci]);
					const bytes = g.wide ? 4 : 2, type = g.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
					drawn = true;
					const runs = this.cellRuns(M64, c.cells, a, b, m.mpu * grow, CELL_JOIN * 3, box, glass);
					for (let k = 0; k < runs.length; k += 2) {
						const from = runs[k], to = runs[k + 1];
						if (!this.skipDraw) gl.drawElements(gl.TRIANGLES, to - from, type, from * bytes);
						draws++;
					}
				}
			}
			if (sk && sk.chunks.length) skirts.push(sk);
			if (g.models && !glass) models.push({
				g: g.models,
				m,
				M: Float32Array.from(M32),
				grow
			});
		}
		if (skirts.length) draws += this.drawInst(gl, C, depthOnly, glass, zoom, hi, skirts, box), drawn = true;
		if (models.length) draws += this.drawModels(gl, C, depthOnly, glass, zoom, models, box), drawn = true;
		gl.bindVertexArray(null);
		gl.colorMask(true, true, true, true);
		gl.disable(gl.CULL_FACE);
		gl.frontFace(gl.CCW);
		if (depthOnly) gl.depthFunc(gl.LESS);
		if (glass) {
			gl.disable(gl.BLEND);
			gl.depthMask(true);
			this.stats.glassDraws = draws;
			return drawn;
		}
		if (box) return drawn;
		this.growing = growing;
		if (growing && !depthOnly) map.triggerRepaint();
		const st = this.stats;
		st[depthOnly ? "depthMs" : "renderMs"] = (st[depthOnly ? "depthMs" : "renderMs"] || 0) + performance.now() - t0;
		st[depthOnly ? "depthFrames" : "frames"] = (st[depthOnly ? "depthFrames" : "frames"] || 0) + 1;
		st.draws = draws;
		return drawn;
	}
	modelTemplate(gl, C) {
		const T = cityPart("race").templates(this.phone ? {
			...this.P.race,
			lod: "low"
		} : this.P.race);
		if (C.model?.key === T.key) return C.model;
		if (C.model) {
			gl.deleteBuffer(C.model.vbo);
			gl.deleteBuffer(C.model.ibo);
		}
		const nb = T.verts.length / 8, bv = [], bi = [], P4 = [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1]
		];
		for (const z of [0, 1]) for (const [x, y] of P4) bv.push(x, y, z, 0, 0, 1, 0, 16);
		for (let k = 0; k < 4; k++) {
			const a = k, b = (k + 1) % 4;
			bi.push(a, b, b + 4, a, b + 4, a + 4);
		}
		bi.push(4, 5, 6, 4, 6, 7);
		const verts = new Float32Array(T.verts.length + bv.length), idx = new Uint32Array(T.idx.length + bi.length);
		verts.set(T.verts);
		verts.set(bv, T.verts.length);
		idx.set(T.idx);
		idx.set(bi.map((i) => i + nb), T.idx.length);
		const vbo = gl.createBuffer(), ibo = gl.createBuffer();
		gl.bindVertexArray(null);
		gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
		gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
		return C.model = {
			key: T.key,
			vbo,
			ibo,
			ranges: T.ranges,
			tops: T.tops,
			box: [T.idx.length, bi.length],
			bytes: verts.byteLength + idx.byteLength
		};
	}
	uploadModels(gl, C, mm) {
		const tpl = this.modelTemplate(gl, C), vao = gl.createVertexArray(), vbo = gl.createBuffer();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, tpl.vbo);
		for (const [loc, n, off] of [
			[
				0,
				3,
				0
			],
			[
				1,
				3,
				12
			],
			[
				2,
				1,
				24
			],
			[
				3,
				1,
				28
			]
		]) {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 32, off);
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
		gl.bufferData(gl.ARRAY_BUFFER, mm.data, gl.STATIC_DRAW);
		for (const loc of [
			4,
			5,
			6,
			7
		]) {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribDivisor(loc, 1);
		}
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tpl.ibo);
		gl.bindVertexArray(null);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
		return {
			vao,
			vbo,
			tpl,
			groups: mm.groups,
			cells: mm.cells,
			parts: mm.parts
		};
	}
	drawModels(gl, C, depthOnly, glass, zoom, list, box) {
		const skin = MODEL_SKINS[this.P.race?.skin ?? ""] ?? 0;
		const prog = depthOnly ? C.modelDepth ||= compile$1(gl, VS_MODEL, FS_DEPTH) : (C.modelColor ||= {})[skin] ||= compile$1(gl, skinned(VS_MODEL, skin), skinned(FS$11, skin)), u = prog.u;
		const cull = gl.isEnabled(gl.CULL_FACE);
		gl.disable(gl.CULL_FACE);
		gl.useProgram(prog.p);
		this.uniforms(gl, u, depthOnly, glass, zoom);
		gl.uniform1f(u.u_S, S);
		gl.uniform1f(u.u_ztop, 0);
		const boxDepth = depthOnly && !!list[0]?.g.tpl.box;
		let draws = 0;
		for (const { g, m, M, grow } of list) {
			gl.uniformMatrix4fv(u.u_matrix, false, M);
			gl.uniform1f(u.u_mpu, m.mpu);
			gl.uniform2f(u.u_wo, m.wox, m.woy);
			gl.uniform1f(u.u_grow, grow);
			gl.bindVertexArray(g.vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo);
			const seen = g.cells.map((c) => (this.noCull || this.inView(M, c, m.mpu * grow)) && (!box || this.hitsBox(M, c, m.mpu * grow, box)));
			for (let i = 0; i < g.groups.length; i++) {
				const t = g.groups[i][0], r = g.tpl.ranges[t];
				if (!r || !r[1]) continue;
				const [from, size] = boxDepth ? g.tpl.box : r, join = Math.floor(CELL_JOIN / (size / 3));
				if (boxDepth) gl.uniform1f(u.u_ztop, Math.max(.01, g.tpl.tops[t] || 1));
				for (const [a, b] of seenRuns(g.parts[i], seen, join)) {
					const o = a * 40;
					gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 40, o);
					gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 40, o + 16);
					gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, false, 40, o + 32);
					gl.vertexAttribPointer(7, 4, gl.UNSIGNED_BYTE, false, 40, o + 36);
					if (!this.skipDraw) gl.drawElementsInstanced(gl.TRIANGLES, size, gl.UNSIGNED_INT, from * 4, b - a);
					draws++;
				}
			}
		}
		gl.uniform1f(u.u_ztop, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.bindVertexArray(null);
		if (cull) gl.enable(gl.CULL_FACE);
		const P = depthOnly ? C.depth : this.colorProg(gl, C);
		gl.useProgram(P.p);
		this.stats.modelDraws = draws;
		return draws;
	}
	drawInst(gl, C, depthOnly, glass, zoom, hi, list, box) {
		const H = this.P.hanok || {}, T = H.tall || {}, G = T.skirtGroup || {}, R = H.ridge || {};
		const cull = gl.isEnabled(gl.CULL_FACE);
		gl.disable(gl.CULL_FACE);
		let draws = 0;
		for (const [kind, I] of Object.entries(INST$5)) {
			if (!list.some((t) => t.g.inst[kind])) continue;
			const C2 = C.inst[kind] || (C.inst[kind] = {}), prog = depthOnly ? C2.depth ||= compile$1(gl, I.vs, FS_DEPTH) : C2.color ||= compile$1(gl, I.vs, hanokShader(FS$11)), u = prog.u, stride = INST_STRIDES[kind];
			let used = false;
			for (const { g, m, M, chunks } of list) {
				const gi = g.inst[kind];
				if (!gi) continue;
				if (!used) {
					used = true;
					gl.useProgram(prog.p);
					this.uniforms(gl, u, depthOnly, glass, zoom);
					gl.uniform1f(u.u_S, S);
					gl.uniform4f(u.u_sk, num$1(T.skirtRiseM, 1), num$1(G.upK, .15), num$1(T.skirtEdgeM, .12), 0);
					gl.uniform4f(u.u_rf, .5, num$1(H.gableEndM, .6), num$1(H.thatch?.edgeM, .32), num$1(H.detail?.fasciaM, .16));
					gl.uniform4f(u.u_rd, num$1(R.halfWidthM, .11), num$1(R.upM, .18), num$1(R.downM, .08), num$1(H.detail?.hipRidgeM, .14));
					gl.uniform1f(u.u_bay, num$1(H.bayM, 2.4));
					gl.uniform4f(u.u_base, num$1(H.baseM, .55), num$1(H.thatch?.baseM, .3), num$1(H.detail?.platformOutM, .45), num$1(H.detail?.stepWidthM, 1.8));
					const D = H.detail || {};
					gl.uniform4f(u.u_post, num$1(D.postM, .22), num$1(D.postOutM, .1), num$1(D.bracketM, .14), num$1(D.bracketOutM, .32));
				}
				const tpl = gi.tpl, [i0, n] = !hi ? tpl.far : zoom >= DETAIL_Z ? tpl.detail : this.phone ? tpl.nearPhone : tpl.near;
				gl.uniformMatrix4fv(u.u_matrix, false, M);
				gl.uniform1f(u.u_mpu, m.mpu);
				gl.uniform2f(u.u_wo, m.wox, m.woy);
				gl.bindVertexArray(gi.vao);
				gl.bindBuffer(gl.ARRAY_BUFFER, gi.vbo);
				let run = null;
				const flush = () => {
					if (!run || run.b <= run.a) return;
					gl.uniform1f(u.u_grow, run.grow);
					const o = run.a * stride;
					for (const [loc, size, type, off] of I.attrs) gl.vertexAttribPointer(loc, size, type ? gl.UNSIGNED_BYTE : gl.FLOAT, false, stride, o + off);
					if (!this.skipDraw) gl.drawElementsInstanced(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, i0 * 2, run.b - run.a);
					draws++;
				};
				const join = Math.floor(INST_JOIN / (n / 3));
				for (let k = 0; k < chunks.length; k += 2) {
					const c = chunks[k], [k0, kF, k1] = c.k[kind], grow = chunks[k + 1];
					const runs = this.cellRuns(M, c.kc[kind], k0, hi ? k1 : kF, m.mpu * grow, join, box, glass);
					for (let q = 0; q < runs.length; q += 2) {
						const a = runs[q], b = runs[q + 1];
						if (run && run.b === a && run.grow === grow) {
							run.b = b;
							continue;
						}
						flush();
						run = {
							a,
							b,
							grow
						};
					}
				}
				flush();
			}
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.bindVertexArray(null);
		if (cull) gl.enable(gl.CULL_FACE);
		const P = depthOnly ? C.depth : this.colorProg(gl, C);
		gl.useProgram(P.p);
		return draws;
	}
	cellRuns(M, cells, a, b, zs, join, box, glass) {
		const out = this.runs;
		out.length = 0;
		if (b <= a) return out;
		if (this.noCull || !cells || cells.length < 2) {
			out.push(a, b);
			return out;
		}
		for (const c of cells) {
			if (c.a < a || c.b > b || !this.inView(M, c, zs) || box && !this.hitsBox(M, c, zs, box) || glass && !this.hitsBox(M, c, zs, this.xr.U)) continue;
			const last = out.length - 1;
			if (last > 0 && c.a - out[last] <= join) out[last] = c.b;
			else out.push(c.a, c.b);
		}
		return out;
	}
	hitsBox(M, c, zs, U) {
		const top = c.zmax * zs, u0 = U[0], v0 = U[1], u1 = U[2], v1 = U[3];
		const m0 = M[0], m1 = M[1], m3 = M[3], m4 = M[4], m5 = M[5], m7 = M[7], m8 = M[8], m9 = M[9], m11 = M[11], m12 = M[12], m13 = M[13], m15 = M[15];
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (let i = 0; i < 8; i++) {
			const x = i & 1 ? c.x1 : c.x0, y = i & 2 ? c.y1 : c.y0, z = i & 4 ? top : 0, w = m3 * x + m7 * y + m11 * z + m15;
			if (w <= 1e-9) return true;
			const nx = (m0 * x + m4 * y + m8 * z + m12) / w, ny = (m1 * x + m5 * y + m9 * z + m13) / w;
			if (nx < x0) x0 = nx;
			if (nx > x1) x1 = nx;
			if (ny < y0) y0 = ny;
			if (ny > y1) y1 = ny;
			if (!(x1 < u0 || x0 > u1 || y1 < v0 || y0 > v1)) return true;
		}
		return false;
	}
	inView(M, c, zs) {
		const top = c.zmax * zs, m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8], m9 = M[9], m10 = M[10], m11 = M[11], m12 = M[12], m13 = M[13], m14 = M[14], m15 = M[15];
		let out = 31, behind = 0;
		for (let i = 0; i < 8; i++) {
			const x = i & 1 ? c.x1 : c.x0, y = i & 2 ? c.y1 : c.y0, z = i & 4 ? top : 0, w = m3 * x + m7 * y + m11 * z + m15;
			if (w <= 0) {
				behind++;
				continue;
			}
			const cx = m0 * x + m4 * y + m8 * z + m12, cy = m1 * x + m5 * y + m9 * z + m13, cz = m2 * x + m6 * y + m10 * z + m14;
			let o = 0;
			if (cx < -w) o |= 1;
			if (cx > w) o |= 2;
			if (cy < -w) o |= 4;
			if (cy > w) o |= 8;
			if (cz > w) o |= 16;
			out &= o;
			if (out === 0) return true;
		}
		return behind > 0 && behind < 8;
	}
	info() {
		const t = [...this.tiles.values()];
		return {
			workers: this.workers ? this.workers.length : null,
			through: this.through.size,
			tiles: t.length,
			ready: t.filter((e) => e.state === "ready").length,
			visible: this.visible.length,
			buildings: t.reduce((s, e) => s + (e.mesh?.count || 0), 0),
			bytes: t.reduce((s, e) => s + (e.bytes || 0), 0),
			...this.stats
		};
	}
}, COLORS, hex$2;
var init_monument_parts = __esmMin((() => {
	COLORS = [
		"#E6E0D2",
		"#F4F1EA",
		"#A8362A",
		"#3B7C68",
		"#3A3836",
		"#4B5357",
		"#A9A79F",
		"#3E6B56",
		"#2F6A58",
		"#15110E",
		"#356B58",
		"#F1E3C0",
		"#2A2722",
		"#CFC8B8",
		"#D9D3C6",
		"#3B7C68",
		"#3F4E44",
		"#B9954C",
		"#CFC9BC",
		"#D6CBB0",
		"#D2C6A6",
		"#3F7F8E",
		"#B79A62",
		"#9A7A56",
		"#4F5659",
		"#8E4638",
		"#9FC3C4",
		"#2C3A44",
		"#2F7F80",
		"#E3D9BF",
		"#7A9250",
		"#A8A08E",
		"#8F8D88",
		"#3F7A63",
		"#9DB8BF",
		"#8A9291"
	];
	hex$2 = (value) => {
		const v = parseInt(value.slice(1), 16);
		return [
			(v >> 16 & 255) / 255,
			(v >> 8 & 255) / 255,
			(v & 255) / 255
		];
	};
}));
// dist/web/city/monument_cells.mjs
function splitPoints(at, lists) {
	const cells = /* @__PURE__ */ new Map();
	lists.forEach((points, kind) => {
		for (let i = 0; i < points.length; i += 2) {
			const wx = at[0] + points[i] / 10, wy = at[1] - points[i + 1] / 10, key = cellOf(wx, wy);
			let cell = cells.get(key);
			if (!cell) {
				cell = {
					rect: [
						Infinity,
						-Infinity,
						Infinity,
						-Infinity
					],
					items: lists.map(() => [])
				};
				cells.set(key, cell);
			}
			cell.items[kind].push(points[i], points[i + 1]);
			const r = cell.rect;
			r[0] = Math.min(r[0], wx - 3);
			r[1] = Math.max(r[1], wx + 3);
			r[2] = Math.min(r[2], wy - 3);
			r[3] = Math.max(r[3], wy + 3);
		}
	});
	return [...cells.values()];
}
function splitTriangles(data, stride, world) {
	const groups = /* @__PURE__ */ new Map(), size = stride * 3, owner = [];
	for (let i = 0; i < data.length; i += size) {
		const a = world(i), b = world(i + stride), c = world(i + stride * 2), key = cellOf((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3);
		let group = groups.get(key);
		if (!group) {
			group = {
				count: 0,
				at: 0,
				rect: [
					Infinity,
					-Infinity,
					Infinity,
					-Infinity
				],
				items: null
			};
			groups.set(key, group);
		}
		group.count++;
		owner.push(group);
		const r = group.rect;
		r[0] = Math.min(r[0], a[0], b[0], c[0]);
		r[1] = Math.max(r[1], a[0], b[0], c[0]);
		r[2] = Math.min(r[2], a[1], b[1], c[1]);
		r[3] = Math.max(r[3], a[1], b[1], c[1]);
	}
	owner.forEach((group, triangle) => {
		(group.items ??= new Float32Array(group.count * size)).set(data.subarray(triangle * size, (triangle + 1) * size), group.at);
		group.at += size;
	});
	return [...groups.values()].map((group) => ({
		rect: group.rect,
		items: group.items
	}));
}
function cellInView(MT, mu, rect, zTop) {
	let outside = 63, behind = true;
	for (let corner = 0; corner < 8; corner++) {
		const x = (corner & 1 ? rect[1] : rect[0]) * mu, y = (corner & 2 ? rect[3] : rect[2]) * mu, z = (corner & 4 ? zTop : 0) * mu;
		const cx = MT[0] * x + MT[4] * y + MT[8] * z + MT[12], cy = MT[1] * x + MT[5] * y + MT[9] * z + MT[13], cw = MT[3] * x + MT[7] * y + MT[11] * z + MT[15];
		if (cw > 0) behind = false;
		outside &= (cx < -cw ? 1 : 0) | (cx > cw ? 2 : 0) | (cy < -cw ? 4 : 0) | (cy > cw ? 8 : 0);
		if (!outside && !behind) return true;
	}
	return !(behind || outside);
}
function edgeMasks(data, stride, kindAt = -1) {
	const triangles = Math.floor(data.length / (stride * 3)), masks = new Uint8Array(triangles), ids = /* @__PURE__ */ new Map(), corner = new Int32Array(triangles * 3), normals = new Float32Array(triangles * 3);
	for (let vertex = 0; vertex < triangles * 3; vertex++) {
		const at = vertex * stride, key = `${Math.round(data[at] * 1e3)},${Math.round(data[at + 1] * 1e3)},${Math.round(data[at + 2] * 1e3)}`;
		let id = ids.get(key);
		if (id === void 0) {
			id = ids.size;
			ids.set(key, id);
		}
		corner[vertex] = id;
	}
	for (let tri = 0; tri < triangles; tri++) {
		const a = tri * 3 * stride, b = a + stride, c = b + stride;
		const ux = data[b] - data[a], uy = data[b + 1] - data[a + 1], uz = data[b + 2] - data[a + 2], vx = data[c] - data[a], vy = data[c + 1] - data[a + 1], vz = data[c + 2] - data[a + 2];
		const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, length = Math.hypot(nx, ny, nz) || 1;
		normals.set([
			nx / length,
			ny / length,
			nz / length
		], tri * 3);
	}
	const count = ids.size, first = /* @__PURE__ */ new Map();
	const sharp = (one, other) => Math.abs(normals[one * 3] * normals[other * 3] + normals[one * 3 + 1] * normals[other * 3 + 1] + normals[one * 3 + 2] * normals[other * 3 + 2]) < EDGE_COS || kindAt >= 0 && data[one * 3 * stride + kindAt] !== data[other * 3 * stride + kindAt];
	for (let tri = 0; tri < triangles; tri++) for (let edge = 0; edge < 3; edge++) {
		const from = corner[tri * 3 + (edge + 1) % 3], to = corner[tri * 3 + (edge + 2) % 3];
		if (from === to) continue;
		const key = Math.min(from, to) * count + Math.max(from, to), seen = first.get(key);
		masks[tri] |= 1 << edge;
		if (seen === void 0) {
			first.set(key, tri * 4 + edge);
			continue;
		}
		if (seen < 0) continue;
		const other = seen >> 2;
		if (!sharp(tri, other)) {
			masks[tri] &= ~(1 << edge);
			masks[other] &= ~(1 << (seen & 3));
		}
		first.set(key, -1);
	}
	return masks;
}
function withEdges(data, stride, kindAt = -1) {
	const masks = edgeMasks(data, stride, kindAt), vertices = masks.length * 3, out = new Float32Array(vertices * (stride + 1));
	for (let vertex = 0; vertex < vertices; vertex++) {
		for (let k = 0; k < stride; k++) out[vertex * (stride + 1) + k] = data[vertex * stride + k];
		out[vertex * (stride + 1) + stride] = masks[Math.floor(vertex / 3)];
	}
	return out;
}
var cellOf, EDGE_COS;
var init_monument_cells = __esmMin((() => {
	cellOf = (x, y) => `${Math.floor(x / 150)},${Math.floor(y / 150)}`;
	EDGE_COS = .8;
}));
// dist/web/city/monument_torches.mjs
function pushTri(data, a, b, c, kind, center) {
	const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
	let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
	const len = Math.hypot(nx, ny, nz);
	if (len < 1e-9) return;
	nx /= len;
	ny /= len;
	nz /= len;
	if (nx * (a[0] - center[0]) + ny * (a[1] - center[1]) + nz * (a[2] - center[2]) < 0) {
		nx = -nx;
		ny = -ny;
		nz = -nz;
	}
	for (const p of [
		a,
		b,
		c
	]) data.push(p[0], p[1], p[2], nx, ny, nz, kind);
}
function pushPost(data, z0, z1, half0, half1, kind) {
	const center = [
		0,
		0,
		(z0 + z1) / 2
	], lo = [
		[
			-half0,
			-half0,
			z0
		],
		[
			half0,
			-half0,
			z0
		],
		[
			half0,
			half0,
			z0
		],
		[
			-half0,
			half0,
			z0
		]
	], hi = [
		[
			-half1,
			-half1,
			z1
		],
		[
			half1,
			-half1,
			z1
		],
		[
			half1,
			half1,
			z1
		],
		[
			-half1,
			half1,
			z1
		]
	];
	for (let i = 0; i < 4; i++) {
		const j = (i + 1) % 4;
		pushTri(data, lo[i], lo[j], hi[j], kind, center);
		pushTri(data, lo[i], hi[j], hi[i], kind, center);
	}
	pushTri(data, hi[0], hi[1], hi[2], kind, center);
	pushTri(data, hi[0], hi[2], hi[3], kind, center);
}
function buildSolid() {
	const data = [];
	pushPost(data, 0, 1.75, .1, .08, 0);
	pushPost(data, 1.75, 2.05, .17, .3, 1);
	const tip = [
		0,
		0,
		2.72
	], base = [
		[
			.2,
			0,
			2
		],
		[
			0,
			.2,
			2
		],
		[
			-.2,
			0,
			2
		],
		[
			0,
			-.2,
			2
		]
	], mid = [
		[
			.16,
			.05,
			2.28
		],
		[
			-.05,
			.16,
			2.28
		],
		[
			-.16,
			-.05,
			2.28
		],
		[
			.05,
			-.16,
			2.28
		]
	];
	for (let i = 0; i < 4; i++) {
		const j = (i + 1) % 4;
		pushTri(data, base[i], base[j], mid[j], 2, [
			0,
			0,
			2.2
		]);
		pushTri(data, base[i], mid[j], mid[i], 2, [
			0,
			0,
			2.2
		]);
		pushTri(data, mid[i], mid[j], tip, 2, [
			0,
			0,
			2.2
		]);
	}
	return new Float32Array(data);
}
function buildPool() {
	const data = [], z = .14, r = POOL_RADIUS;
	for (const p of [
		[-r, -r],
		[r, -r],
		[r, r],
		[-r, -r],
		[r, r],
		[-r, r]
	]) data.push(p[0], p[1], z, 0, 0, 1, 3);
	return new Float32Array(data);
}
var TORCH_STRIDE, POOL_RADIUS, VS$12, FS$10, TORCH_TOP, PalaceTorches;
var init_monument_torches = __esmMin((() => {
	init_monument_cells();
	TORCH_STRIDE = 7;
	POOL_RADIUS = 4.6;
	VS$12 = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in float a_kind;
layout(location=3) in vec2 a_inst;   // 동 · 북 자리(m)
uniform mat4 u_matrix; uniform float u_mu, u_grow; uniform vec2 u_at;
out vec3 v_n; out float v_k; out vec3 v_p; out float v_ph;
void main(){
  v_n = vec3(a_nrm.x, -a_nrm.y, a_nrm.z); v_k = a_kind; v_p = a_pos;
  v_ph = fract(sin(dot(a_inst, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;   // 횃불마다 다른 흔들림 박자
  gl_Position = u_matrix * vec4((u_at + vec2(a_pos.x + a_inst.x, -(a_pos.y + a_inst.y))) * u_mu, a_pos.z * u_mu * u_grow, 1.);
}`;
	FS$10 = `#version 300 es
precision highp float; in vec3 v_n; in float v_k; in vec3 v_p; in float v_ph; uniform float u_time, u_grow; uniform vec3 u_col[3];
out vec4 o;
void main(){
  int k = int(v_k + .5);
  float flick = .86 + .1 * sin(u_time * 9. + v_ph) + .06 * sin(u_time * 23. + v_ph * 2.3);
  if (k == 3) {   // 땅에 번지는 따뜻한 빛: 가운데가 밝고 가장자리로 부드럽게
    float r = length(v_p.xy) / ${POOL_RADIUS.toFixed(1)}; float a = pow(max(1. - r, 0.), 2.2) * .55 * flick * u_grow;
    // 알파 = 가장 진한 채널. 알파 0 에 색만 두면 색 프로필을 바꾸는 화면(P3 맥 · 휴대폰)에서 브라우저가 색을 버려 빛이 뚝 잘리거나 사라진다.
    // 알파만큼 밑의 어두운 땅(약 .17)이 가려지는 몫을 색에 더해, 그냥 더한 것과 같은 밝기로 보인다
    o = vec4(vec3(1.2, .8, .46), 1.2) * a; return;
  }
  if (k == 2) { float t = clamp((v_p.z - 2.) / .72, 0., 1.); o = vec4(mix(vec3(1., .62, .18), vec3(1., .93, .6), t) * (.9 + .15 * flick), 1.); return; }
  vec3 n = normalize(v_n); float up = .3 + .7 * max(n.z, 0.), near = exp(-max(v_p.z - 1.7, 0.) * 2.2);
  o = vec4(u_col[k] * (.35 * up + vec3(1., .62, .3) * .9 * near), 1.);   // 기둥 · 불통: 달빛 아래 어둡고 불꽃 가까이만 따뜻하게
}`;
	TORCH_TOP = 4;
	PalaceTorches = class {
		parts = [];
		groves = [];
		init(gl) {
			this.gl = gl;
			this.program(gl);
			for (const data of [buildSolid(), buildPool()]) {
				const b = gl.createBuffer();
				gl.bindBuffer(gl.ARRAY_BUFFER, b);
				gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
				this.parts.push({
					va: null,
					b,
					n: data.length / TORCH_STRIDE
				});
			}
		}
		program(gl) {
			const { vs, fs } = styledShaders("torch", VS$12, FS$10);
			this.look = shaderLook();
			this.p = compileProgram(gl, vs, fs);
			wirePaper(gl, this.p);
			this.u = Object.fromEntries([
				"u_matrix",
				"u_mu",
				"u_grow",
				"u_at",
				"u_time",
				"u_col"
			].map((name) => [name, gl.getUniformLocation(this.p, name)]));
		}
		addGrove(zone, lngLat, points) {
			if (this.groves.some((each) => each.zone === zone)) return;
			const gl = this.gl, at = toM(lngLat[0], lngLat[1]), cells = [];
			for (const cell of splitPoints(at, [points])) {
				const list = cell.items[0], count = list.length / 2, inst = new Float32Array(count * 2);
				for (let i = 0; i < inst.length; i++) inst[i] = list[i] / 10;
				const ib = gl.createBuffer();
				gl.bindBuffer(gl.ARRAY_BUFFER, ib);
				gl.bufferData(gl.ARRAY_BUFFER, inst, gl.STATIC_DRAW);
				const vas = this.parts.map((part) => {
					const va = gl.createVertexArray();
					gl.bindVertexArray(va);
					gl.bindBuffer(gl.ARRAY_BUFFER, part.b);
					for (const [loc, size, off] of [
						[
							0,
							3,
							0
						],
						[
							1,
							3,
							3
						],
						[
							2,
							1,
							6
						]
					]) {
						gl.enableVertexAttribArray(loc);
						gl.vertexAttribPointer(loc, size, gl.FLOAT, false, TORCH_STRIDE * 4, off * 4);
					}
					gl.bindBuffer(gl.ARRAY_BUFFER, ib);
					gl.enableVertexAttribArray(3);
					gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 8, 0);
					gl.vertexAttribDivisor(3, 1);
					gl.bindVertexArray(null);
					return va;
				});
				const pad = 2;
				cells.push({
					rect: [
						cell.rect[0] - pad,
						cell.rect[1] + pad,
						cell.rect[2] - pad,
						cell.rect[3] + pad
					],
					inst: ib,
					count,
					vas
				});
			}
			this.groves.push({
				zone,
				at,
				cells
			});
		}
		render(gl, MT, { dark, grow }) {
			if (!dark || !this.groves.length) return;
			if (this.look !== shaderLook()) {
				gl.deleteProgram(this.p);
				this.program(gl);
			}
			const u = this.u;
			gl.useProgram(this.p);
			gl.uniformMatrix4fv(u.u_matrix, false, MT);
			gl.uniform1f(u.u_mu, MU);
			gl.uniform1f(u.u_time, performance.now() / 1e3 % 1e3);
			gl.uniform3fv(u.u_col, new Float32Array([
				.36,
				.25,
				.17,
				.2,
				.19,
				.18,
				0,
				0,
				0
			]));
			gl.enable(gl.DEPTH_TEST);
			gl.depthFunc(gl.LEQUAL);
			gl.disable(gl.CULL_FACE);
			for (const grove of this.groves) {
				gl.uniform2fv(u.u_at, grove.at);
				for (const cell of grove.cells) {
					const g = grow(grove.zone, cell.rect, TORCH_TOP);
					if (g <= 0 || !cell.count) continue;
					gl.uniform1f(u.u_grow, g);
					gl.disable(gl.BLEND);
					gl.depthMask(true);
					gl.bindVertexArray(cell.vas[0]);
					gl.drawArraysInstanced(gl.TRIANGLES, 0, this.parts[0].n, cell.count);
					gl.enable(gl.BLEND);
					gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
					gl.depthMask(false);
					gl.bindVertexArray(cell.vas[1]);
					gl.drawArraysInstanced(gl.TRIANGLES, 0, this.parts[1].n, cell.count);
				}
			}
			gl.depthMask(true);
			gl.disable(gl.BLEND);
			gl.bindVertexArray(null);
		}
		dispose() {
			const gl = this.gl;
			for (const grove of this.groves) for (const cell of grove.cells) {
				gl.deleteBuffer(cell.inst);
				for (const va of cell.vas) gl.deleteVertexArray(va);
			}
			for (const each of this.parts) gl.deleteBuffer(each.b);
			this.parts = [];
			this.groves = [];
			gl.deleteProgram(this.p);
		}
	};
}));
// dist/web/city/monument_trees.mjs
var TREE_COLORS, TC, toRgb, TREE_STRIDE, TreeWriter, buildTemplate, VS$11, FS$9, TREE_SCALE_MAX, TREE_TOP, SPECIES, PalaceTrees;
var init_monument_trees = __esmMin((() => {
	init_monument_cells();
	TREE_COLORS = [
		"#5B4A3A",
		"#3F5A40",
		"#5C8A44",
		"#7DA04E",
		"#4F7A3C",
		"#D9731F",
		"#8A5A3C"
	];
	TC = {
		trunk: 0,
		pine: 1,
		round: 2,
		wide: 3,
		persimmon: 4,
		fruit: 5,
		pineBark: 6
	};
	toRgb = (value) => {
		const v = parseInt(value.slice(1), 16);
		return [
			(v >> 16 & 255) / 255,
			(v >> 8 & 255) / 255,
			(v & 255) / 255
		];
	};
	TREE_STRIDE = 7;
	TreeWriter = class {
		data = [];
		tri(a, b, c, kind, center) {
			const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
			let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
			const len = Math.hypot(nx, ny, nz);
			if (len < 1e-9) return;
			nx /= len;
			ny /= len;
			nz /= len;
			if (nx * (a[0] - center[0]) + ny * (a[1] - center[1]) + nz * (a[2] - center[2]) < 0) {
				nx = -nx;
				ny = -ny;
				nz = -nz;
			}
			for (const p of [
				a,
				b,
				c
			]) this.data.push(p[0], p[1], p[2], nx, ny, nz, kind);
		}
		blob(cx, cy, cz, rx, rz, kind, sides = 7, rings = 3, twist = 0) {
			const center = [
				cx,
				cy,
				cz
			], ring = (level) => {
				const phi = Math.PI * level / rings - Math.PI / 2, rr = Math.cos(phi) * rx, zz = cz + Math.sin(phi) * rz;
				return Array.from({ length: sides }, (_, i) => {
					const t = 2 * Math.PI * (i + level % 2 * .5) / sides + twist;
					return [
						cx + Math.cos(t) * rr,
						cy + Math.sin(t) * rr,
						zz
					];
				});
			};
			const bottom = [
				cx,
				cy,
				cz - rz
			], top = [
				cx,
				cy,
				cz + rz
			];
			let prev = ring(1);
			for (let i = 0; i < sides; i++) this.tri(bottom, prev[i], prev[(i + 1) % sides], kind, center);
			for (let level = 2; level < rings; level++) {
				const next = ring(level);
				for (let i = 0; i < sides; i++) {
					const a = prev[i], b = prev[(i + 1) % sides], c = next[i], d = next[(i + 1) % sides];
					this.tri(a, c, b, kind, center);
					this.tri(b, c, d, kind, center);
				}
				prev = next;
			}
			for (let i = 0; i < sides; i++) this.tri(top, prev[(i + 1) % sides], prev[i], kind, center);
		}
		limb(x0, y0, z0, r0, x1, y1, z1, r1, kind) {
			const sides = 6, center = [
				(x0 + x1) / 2,
				(y0 + y1) / 2,
				(z0 + z1) / 2
			];
			for (let i = 0; i < sides; i++) {
				const t0 = 2 * Math.PI * i / sides, t1 = 2 * Math.PI * (i + 1) / sides;
				const a = [
					x0 + Math.cos(t0) * r0,
					y0 + Math.sin(t0) * r0,
					z0
				], b = [
					x0 + Math.cos(t1) * r0,
					y0 + Math.sin(t1) * r0,
					z0
				];
				const c = [
					x1 + Math.cos(t0) * r1,
					y1 + Math.sin(t0) * r1,
					z1
				], d = [
					x1 + Math.cos(t1) * r1,
					y1 + Math.sin(t1) * r1,
					z1
				];
				this.tri(a, b, c, kind, center);
				this.tri(b, d, c, kind, center);
			}
		}
	};
	buildTemplate = (species) => {
		const w = new TreeWriter();
		if (species === "pine") {
			w.limb(0, 0, 0, .34, .5, .1, 3.4, .28, TC.pineBark);
			w.limb(.5, .1, 3.4, .28, -.3, .2, 6.2, .2, TC.pineBark);
			w.limb(-.3, .2, 5.2, .1, -2.2, .4, 6.4, .06, TC.pineBark);
			w.blob(-.3, .2, 7.7, 2.1, .7, TC.pine, 7, 3, .2);
			w.blob(-2.4, .5, 6.7, 1.7, .55, TC.pine, 6, 3, .6);
			w.blob(1.4, -.4, 5.6, 2.3, .6, TC.pine, 7, 3, 1.1);
		} else if (species === "broad") {
			w.limb(0, 0, 0, .3, 0, 0, 3.2, .22, TC.trunk);
			w.blob(0, 0, 5.7, 3, 2.8, TC.round, 8, 4, .15);
		} else if (species === "wide") {
			w.limb(0, 0, 0, .32, .1, 0, 2.4, .24, TC.trunk);
			w.limb(.1, 0, 2.2, .18, -1.6, .3, 3.6, .1, TC.trunk);
			w.blob(.2, 0, 4.4, 3.6, 1.7, TC.wide, 8, 3, .3);
			w.blob(-3.1, .6, 3.9, 2.2, 1.2, TC.wide, 6, 3, .8);
			w.blob(2.9, -.8, 3.7, 2.1, 1.1, TC.wide, 6, 3, .1);
		} else {
			w.limb(0, 0, 0, .24, 0, 0, 2.2, .18, TC.trunk);
			w.limb(0, 0, 2, .12, 1.4, .2, 3.1, .08, TC.trunk);
			w.blob(0, 0, 3.7, 2.7, 1.4, TC.persimmon, 7, 3, .4);
			for (const [fx, fy, fz] of [
				[
					1.8,
					.5,
					3.1
				],
				[
					-1.5,
					1.1,
					3
				],
				[
					.4,
					-1.9,
					2.9
				],
				[
					-.8,
					-1.3,
					3.5
				],
				[
					1.2,
					1.4,
					3.3
				]
			]) w.blob(fx, fy, fz, .42, .4, TC.fruit, 5, 2);
		}
		return new Float32Array(w.data);
	};
	VS$11 = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in float a_kind;
layout(location=3) in vec4 a_inst;   // 동 · 북 자리(m) · 크기 · 돌림(라디안)
uniform mat4 u_matrix; uniform float u_mu, u_grow; uniform vec2 u_at;
out vec3 v_n; out float v_k; out float v_h;
void main(){
  float c = cos(a_inst.w), s = sin(a_inst.w);
  vec3 p = vec3(a_pos.xy * a_inst.z, a_pos.z * a_inst.z);
  vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + a_inst.xy;
  vec2 n2 = vec2(a_nrm.x * c - a_nrm.y * s, a_nrm.x * s + a_nrm.y * c);
  v_n = vec3(n2.x, -n2.y, a_nrm.z); v_k = a_kind;
  v_h = fract(sin(dot(a_inst.xy, vec2(12.9898, 78.233))) * 43758.5453);   // 나무마다 조금씩 다른 밝기
  gl_Position = u_matrix * vec4((u_at + vec2(q.x, -q.y)) * u_mu, p.z * u_mu * u_grow, 1.);
}`;
	FS$9 = `#version 300 es
precision highp float; in vec3 v_n; in float v_k; in float v_h; uniform vec3 u_light; uniform vec2 u_lit; uniform float u_night; uniform vec3 u_col[7];
out vec4 o;
void main(){
  vec3 n = normalize(v_n); float d = max(dot(n, u_light), 0.), sky = .5 + .5 * n.z;
  vec3 c = u_col[int(v_k + .5)] * (.9 + .2 * v_h);
  float lt = u_lit.x * (.72 + .28 * sky) + u_lit.y * d;
  if (u_night < .5) lt *= 1.32;
  vec3 col = c * lt; if (u_night > .5) col = c * lt * .42 + c * vec3(1., .78, .52) * .04;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;
	TREE_SCALE_MAX = 1.25;
	TREE_TOP = 20;
	SPECIES = [
		"pine",
		"broad",
		"wide",
		"persimmon"
	];
	PalaceTrees = class {
		templates = /* @__PURE__ */ new Map();
		groves = [];
		init(gl) {
			this.gl = gl;
			this.program(gl);
		}
		program(gl) {
			const { vs, fs } = styledShaders("grove", VS$11, FS$9);
			this.look = shaderLook();
			this.p = compileProgram(gl, vs, fs);
			wirePaper(gl, this.p);
			this.u = Object.fromEntries([
				"u_matrix",
				"u_mu",
				"u_grow",
				"u_at",
				"u_light",
				"u_lit",
				"u_night",
				"u_col"
			].map((name) => [name, gl.getUniformLocation(this.p, name)]));
		}
		addGrove(zone, lngLat, trees) {
			if (this.groves.some((each) => each.zone === zone)) return;
			const gl = this.gl, at = toM(lngLat[0], lngLat[1]), cells = [];
			for (const key of SPECIES) {
				if (this.templates.has(key)) continue;
				const data = buildTemplate(key), b = gl.createBuffer(), edge = gl.createBuffer(), masks = edgeMasks(data, TREE_STRIDE, 6);
				gl.bindBuffer(gl.ARRAY_BUFFER, b);
				gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
				gl.bindBuffer(gl.ARRAY_BUFFER, edge);
				gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: masks.length * 3 }, (_, vertex) => masks[Math.floor(vertex / 3)]), gl.STATIC_DRAW);
				let reach = 0;
				for (let i = 0; i < data.length; i += TREE_STRIDE) reach = Math.max(reach, Math.hypot(data[i], data[i + 1]));
				this.templates.set(key, {
					b,
					edge,
					n: data.length / TREE_STRIDE,
					reach: reach * TREE_SCALE_MAX
				});
			}
			const reach = Math.max(...[...this.templates.values()].map((each) => each.reach));
			for (const cell of splitPoints(at, SPECIES.map((key) => trees[key] ?? []))) {
				const r = cell.rect, pad = Math.max(0, reach - 3);
				r[0] -= pad;
				r[1] += pad;
				r[2] -= pad;
				r[3] += pad;
				const species = [];
				SPECIES.forEach((key, kind) => {
					const template = this.templates.get(key);
					const points = cell.items[kind], count = points.length / 2, inst = new Float32Array(count * 4);
					for (let i = 0; i < count; i++) {
						const x = points[i * 2] / 10, y = points[i * 2 + 1] / 10, h = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
						inst.set([
							x,
							y,
							.8 + .45 * h,
							h * 6.2832
						], i * 4);
					}
					const va = gl.createVertexArray(), ib = gl.createBuffer();
					gl.bindVertexArray(va);
					gl.bindBuffer(gl.ARRAY_BUFFER, template.b);
					for (const [loc, size, off] of [
						[
							0,
							3,
							0
						],
						[
							1,
							3,
							3
						],
						[
							2,
							1,
							6
						]
					]) {
						gl.enableVertexAttribArray(loc);
						gl.vertexAttribPointer(loc, size, gl.FLOAT, false, TREE_STRIDE * 4, off * 4);
					}
					gl.bindBuffer(gl.ARRAY_BUFFER, ib);
					gl.bufferData(gl.ARRAY_BUFFER, inst, gl.STATIC_DRAW);
					gl.enableVertexAttribArray(3);
					gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, 0);
					gl.vertexAttribDivisor(3, 1);
					gl.bindBuffer(gl.ARRAY_BUFFER, template.edge);
					gl.enableVertexAttribArray(4);
					gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 4, 0);
					gl.bindVertexArray(null);
					species.push({
						va,
						inst: ib,
						n: template.n,
						count
					});
				});
				cells.push({
					rect: cell.rect,
					species
				});
			}
			this.groves.push({
				zone,
				at,
				cells
			});
		}
		render(gl, MT, { light, lit, dark, grow }) {
			if (this.look !== shaderLook()) {
				gl.deleteProgram(this.p);
				this.program(gl);
			}
			const u = this.u;
			gl.useProgram(this.p);
			gl.uniformMatrix4fv(u.u_matrix, false, MT);
			gl.uniform1f(u.u_mu, MU);
			gl.uniform3fv(u.u_light, light);
			gl.uniform2fv(u.u_lit, lit);
			gl.uniform1f(u.u_night, dark ? 1 : 0);
			gl.uniform3fv(u.u_col, new Float32Array(TREE_COLORS.flatMap(toRgb)));
			gl.enable(gl.DEPTH_TEST);
			gl.depthFunc(gl.LEQUAL);
			gl.depthMask(true);
			gl.disable(gl.BLEND);
			gl.disable(gl.CULL_FACE);
			for (const grove of this.groves) {
				gl.uniform2fv(u.u_at, grove.at);
				for (const cell of grove.cells) {
					const g = grow(grove.zone, cell.rect, TREE_TOP);
					if (g <= 0) continue;
					gl.uniform1f(u.u_grow, g);
					for (const each of cell.species) {
						if (!each.count) continue;
						gl.bindVertexArray(each.va);
						gl.drawArraysInstanced(gl.TRIANGLES, 0, each.n, each.count);
					}
				}
			}
			gl.bindVertexArray(null);
		}
		dispose() {
			const gl = this.gl;
			for (const grove of this.groves) for (const cell of grove.cells) for (const each of cell.species) {
				gl.deleteBuffer(each.inst);
				gl.deleteVertexArray(each.va);
			}
			for (const template of this.templates.values()) {
				gl.deleteBuffer(template.b);
				gl.deleteBuffer(template.edge);
			}
			this.groves = [];
			this.templates.clear();
			gl.deleteProgram(this.p);
		}
	};
}));
// dist/web/city/monuments.mjs
var monuments_exports = /* @__PURE__ */ __exportAll({ Monuments: () => Monuments });
var ZONES, VS$10, FS$8, RING_PAD_M, Monuments;
var init_monuments = __esmMin((() => {
	init_monument_parts();
	init_monument_cells();
	init_monument_torches();
	init_monument_trees();
	ZONES = {
		gyeongbok: () => __vitePreload(() => import("./city/monuments_gyeongbok.mjs"), [], kitFileUrl("city/monuments.mjs")),
		changdeokgung: () => __vitePreload(() => import("./city/monuments_changdeokgung.mjs"), [], kitFileUrl("city/monuments.mjs")),
		deoksugung: () => __vitePreload(() => import("./city/monuments_deoksugung.mjs"), [], kitFileUrl("city/monuments.mjs")),
		changgyeonggung: () => __vitePreload(() => import("./city/monuments_changgyeonggung.mjs"), [], kitFileUrl("city/monuments.mjs")),
		gyeonghuigung: () => __vitePreload(() => import("./city/monuments_gyeonghuigung.mjs"), [], kitFileUrl("city/monuments.mjs")),
		unhyeongung: () => __vitePreload(() => import("./city/monuments_unhyeongung.mjs"), [], kitFileUrl("city/monuments.mjs")),
		jongmyo: () => __vitePreload(() => import("./city/monuments_jongmyo.mjs"), [], kitFileUrl("city/monuments.mjs")),
		sajik: () => __vitePreload(() => import("./city/monuments_sajik.mjs"), [], kitFileUrl("city/monuments.mjs")),
		hwangudan: () => __vitePreload(() => import("./city/monuments_hwangudan.mjs"), [], kitFileUrl("city/monuments.mjs")),
		sungnyemun: () => __vitePreload(() => import("./city/monuments_sungnyemun.mjs"), [], kitFileUrl("city/monuments.mjs")),
		heunginjimun: () => __vitePreload(() => import("./city/monuments_heunginjimun.mjs"), [], kitFileUrl("city/monuments.mjs")),
		wongaksa: () => __vitePreload(() => import("./city/monuments_wongaksa.mjs"), [], kitFileUrl("city/monuments.mjs")),
		myeongdong: () => __vitePreload(() => import("./city/monuments_myeongdong.mjs"), [], kitFileUrl("city/monuments.mjs")),
		seoul284: () => __vitePreload(() => import("./city/monuments_seoul284.mjs"), [], kitFileUrl("city/monuments.mjs")),
		seodaemun: () => __vitePreload(() => import("./city/monuments_seodaemun.mjs"), [], kitFileUrl("city/monuments.mjs")),
		jogyesa: () => __vitePreload(() => import("./city/monuments_jogyesa.mjs"), [], kitFileUrl("city/monuments.mjs")),
		bongeunsa: () => __vitePreload(() => import("./city/monuments_bongeunsa.mjs"), [], kitFileUrl("city/monuments.mjs")),
		sukjeongmun: () => __vitePreload(() => import("./city/monuments_sukjeongmun.mjs"), [], kitFileUrl("city/monuments.mjs")),
		changuimun: () => __vitePreload(() => import("./city/monuments_changuimun.mjs"), [], kitFileUrl("city/monuments.mjs")),
		bukchon: () => __vitePreload(() => import("./city/monuments_bukchon.mjs"), [], kitFileUrl("city/monuments.mjs")),
		seonjeong: () => __vitePreload(() => import("./city/monuments_seonjeong.mjs"), [], kitFileUrl("city/monuments.mjs")),
		jeongneung: () => __vitePreload(() => import("./city/monuments_jeongneung.mjs"), [], kitFileUrl("city/monuments.mjs")),
		uireung: () => __vitePreload(() => import("./city/monuments_uireung.mjs"), [], kitFileUrl("city/monuments.mjs")),
		heonin: () => __vitePreload(() => import("./city/monuments_heonin.mjs"), [], kitFileUrl("city/monuments.mjs")),
		taegang: () => __vitePreload(() => import("./city/monuments_taegang.mjs"), [], kitFileUrl("city/monuments.mjs")),
		seokchon: () => __vitePreload(() => import("./city/monuments_seokchon.mjs"), [], kitFileUrl("city/monuments.mjs")),
		pungnap: () => __vitePreload(() => import("./city/monuments_pungnap.mjs"), [], kitFileUrl("city/monuments.mjs")),
		mongchon: () => __vitePreload(() => import("./city/monuments_mongchon.mjs"), [], kitFileUrl("city/monuments.mjs"))
	};
	VS$10 = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in vec2 a_kind;
uniform mat4 u_matrix; uniform float u_mu, u_grow; uniform vec2 u_at, u_rot;   // u_grow: 줌 · 거리에 따른 높이 비율(도시 건물의 u_grow 와 같은 값)
out vec3 v_n, v_p; out vec2 v_k;
void main(){
  v_p = a_pos; v_k = a_kind;
  vec2 q = vec2(a_pos.x * u_rot.x - a_pos.y * u_rot.y, -(a_pos.x * u_rot.y + a_pos.y * u_rot.x));   // 모델(동 · 북) → 방향을 돌려 지역 미터(남쪽이 +y)
  v_n = vec3(a_nrm.x * u_rot.x - a_nrm.y * u_rot.y, -(a_nrm.x * u_rot.y + a_nrm.y * u_rot.x), a_nrm.z);
  gl_Position = u_matrix * vec4((u_at + q) * u_mu, a_pos.z * u_mu * u_grow, 1.);
}`;
	FS$8 = `#version 300 es
precision highp float; in vec3 v_n, v_p; in vec2 v_k; uniform vec3 u_light; uniform vec2 u_lit; uniform float u_night; uniform bool u_openingsOnly; uniform vec3 u_col[36];
out vec4 o;
float hash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float line(float x, float w){ float f = abs(fract(x) - .5) * 2.; return 1. - smoothstep(1. - w, 1., f); }
void main(){
  vec3 n = normalize(v_n); float d = max(dot(n, u_light), 0.), sky = .5 + .5 * n.z, side = 1. - abs(n.z);
  int k = int(v_k.x + .5); float s = v_k.y; vec3 c = u_col[k];
  float along = abs(n.y) > abs(n.x) ? v_p.x : v_p.y;   // 그 면을 따라 가는 가로 좌표
  if (k == 0) {   // 화강암 마름돌: 단(약 0.62 m) 줄눈 + 엇갈린 세로 줄눈, 돌마다 조금씩 다른 밝기
    float rows = v_p.z / .62, row = floor(rows), cols = (along + row * .83) / 1.6, cell = floor(cols);
    float jr = min(fract(rows), 1. - fract(rows)), jc = min(fract(cols), 1. - fract(cols)) * 1.6 / .62;
    float joint = (1. - smoothstep(0., .04, min(jr, jc))) * (1. - smoothstep(.3, .8, fwidth(rows)));
    if (side > .5) c *= (.94 + .09 * hash(vec2(cell, row))) * (1. - .22 * joint);
  } else if (k == 3) {   // 단청: 창방 띠(뇌록 바탕에 흰 점줄) · 공포(덩어리가 교대로 붉고 푸르게)
    float m = fract(along / 1.55), blk = step(.18, m) * step(m, .82), idx = floor(along / 1.55);
    vec3 blue = vec3(.17, .36, .56), white = vec3(.9, .88, .8), red = u_col[2];
    if (s < .3) c = mix(c, white, step(abs(fract(along / .5) - .5), .1) * .55);
    else if (s < .88) { vec3 head = mod(idx, 2.) < 1. ? red : blue; c = mix(c * .55, mix(c, head, .8), blk); c = mix(c, white, step(abs(s - .6), .03) * blk * .8); }
    else c = mix(c, white, step(abs(fract(along / .45) - .5), .13) * .6);
  } else if (k == 4) {   // 검은 띠: 일정한 간격의 연한 사각 무늬(화방)
    float m = fract(along / 3.2); float panel = step(.3, m) * step(m, .7) * step(.2, fract(v_p.z)) * step(fract(v_p.z), .8);
    c = mix(c, vec3(.82, .8, .74), panel * (side > .5 ? .8 : 0.));
  } else if (k == 5 || k == 21) {   // 기와(21 = 청기와): 내려가는 기와골, 마루는 밝은 골
    float g = line(s / .5, .45); c *= 1. - .17 * g; c *= .96 + .06 * hash(vec2(floor(s / .5), floor(v_p.z * 1.4)));
  } else if (k == 8) { c = mix(c, u_col[2], step(.5, fract(s / .4)) * .85); }   // 처마 끝: 서까래 머리(붉은 단청 점)
  else if (k == 10) { c = mix(c * .8, u_col[2], line(s / .36, .22) * .5); }
  else if (k == 7) { if (side > .5) c *= 1. - .3 * line(along / .34, .28); }
  else if (k == 9) {   // 현판: 검은 바탕 · 금빛 테두리 · (광화문만) 금빛 글자 덩어리 셋
    // s = 2 × 현판 폭(데시미터) + 위로 0…1. 폭 0 이면 광화문의 5 m. 도성문 현판은 글씨를 지어내지 않고 바탕 + 테두리까지만
    float wd = floor(s / 2.), v = s - 2. * wd, W = wd > 0. ? wd / 10. : 5.;
    float u = (v_p.x + W / 2.) / W; vec3 gold = vec3(.85, .65, .24);
    float eu = wd > 0. ? .09 / W : .035, ev = wd > 0. ? .05 : .09;
    float edge = step(u, eu) + step(1. - eu, u) + step(v, ev) + step(1. - ev, v);
    float glyph = wd > 0. ? 0. : (step(.12, u) * step(u, .3) + step(.42, u) * step(u, .58) + step(.7, u) * step(u, .88)) * step(.2, v) * step(v, .8) * step(.35, hash(floor(vec2(u * 18., v * 8.))));
    c = mix(c, gold, clamp(edge + glyph, 0., 1.));
  } else if (k == 14) {   // 궁장 벽돌: 작은 벽돌 줄(약 0.1 m 단)과 엇갈린 줄눈
    float rows = v_p.z / .11, row = floor(rows), cols = (along + row * .5 * .26) / .26;
    float jr = min(fract(rows), 1. - fract(rows)), jc = min(fract(cols), 1. - fract(cols)) * .26 / .11;
    float joint = (1. - smoothstep(0., .1, min(jr, jc))) * (1. - smoothstep(.3, .8, fwidth(rows)));
    c *= (.93 + .1 * hash(vec2(floor(cols), row))) * (1. - .2 * joint);
  } else if (k == 15) {   // 공포: 덩어리마다 붉고 푸르게(단청)
    c = mod(floor(along / 1.55 + .5), 2.) < 1. ? u_col[2] : vec3(.17, .36, .56);
  } else if (k == 25 || k == 32) {   // 붉은 · 회색 벽돌(서양식 건물 · 명동성당 · 서대문형무소): 작은 벽돌 줄 + 엇갈린 줄눈
    float rows = v_p.z / .09, row = floor(rows), cols = (along + row * .5 * .22) / .22;
    float jr = min(fract(rows), 1. - fract(rows)), jc = min(fract(cols), 1. - fract(cols)) * .22 / .09;
    float joint = (1. - smoothstep(0., .1, min(jr, jc))) * (1. - smoothstep(.3, .8, fwidth(rows)));
    c *= (.92 + .12 * hash(vec2(floor(cols), row))) * (1. - .22 * joint);
  } else if (k == 30) {   // 풀(봉분 · 토성 · 둔덕): 잔디가 얼룩덜룩 — 큰 얼룩 둘이 겹치고 비탈일수록 어둡게
    float blotch = hash(floor(v_p.xy * .45)) * .55 + hash(floor(v_p.xy * 1.7) + 7.) * .45;
    c *= .86 + .26 * blotch; c *= .88 + .12 * n.z;
  } else if (k == 31) {   // 적석(석촌동 고분): 크기가 들쭉날쭉한 돌 층 — 단(약 0.4 m)마다 엇갈린 줄눈, 윗면은 돌 얼룩
    if (side > .5) { float rows = v_p.z / .42, row = floor(rows), cols = (along + row * .37) / (.55 + .5 * hash(vec2(row, 1.))), cell = floor(cols);
      float joint = 1. - smoothstep(0., .06, min(min(fract(rows), 1. - fract(rows)), min(fract(cols), 1. - fract(cols)) * .8));
      c *= (.82 + .3 * hash(vec2(cell, row))) * (1. - .28 * joint); }
    else c *= .8 + .32 * hash(floor(v_p.xy * 1.6));
  } else if (k == 26 || k == 34) {   // 유리(대온실 · 보호각): 철골 살이 가늘게 비치는 옅은 청록
    c *= 1. - .22 * max(line(along / 1.4, .08), line(v_p.z / 1.4, .08));
  } else if (k == 27) {   // 서양식 유리창: 한지 격자 없이 어두운 유리 — 가운데 세로 문설주 하나만
    c *= 1. - .35 * line(along / 1.1, .06);
  } else if (k == 24) {   // 서양식 지붕 판(슬레이트 · 동판): 가는 세로 이음
    c *= 1. - .1 * line(s / .6, .1);
  } else if (k == 11) {   // 월대 바닥: 큰 판석
    c *= 1. - .1 * max(line(v_p.x / 1.8, .06), line(v_p.y / 1.8, .06));
  } else if (k == 35) {   // 평지붕: 방수 구획(5 m)마다 조금씩 다른 밝기 + 가는 이음
    c *= (.95 + .1 * hash(floor(v_p.xy / 5.))) * (1. - .1 * max(line(v_p.x / 5., .03), line(v_p.y / 5., .03)));
  } else if (k == 18) {   // 동상 받침: 큰 판석 줄눈이 아주 옅게
    if (side > .5) c *= 1. - .1 * max(line(v_p.z / 2.6, .035), line(along / 3.4, .035));
  } else if (k == 19) {   // 회벽: 기둥 사이 칸마다 아주 옅은 세로 결
    if (side > .5) c *= .96 + .06 * hash(vec2(floor(along / 2.4), 3.));
  } else if (k == 20) {   // 창호(한지 창): 가는 살 격자 — 낮에는 회벽과 거의 같은 색에 살만 옅게
    c *= 1. - .16 * max(line(along / .42, .14), line(v_p.z / .52, .14));
  } else if (k == 2) { c *= .9 + .1 * smoothstep(.0, 1., sky); }
  float lt = u_lit.x * (.72 + .28 * sky) + u_lit.y * d;
  if (u_night < .5) lt *= 1.32;   // 낮: 도시 조명이 모델을 지도보다 어둡게 만들어 사진의 밝은 돌 · 모래색이 눌린다 — 같은 정도로 올린다(밤은 따로)
  vec3 col = c * lt;
  if (u_night > .5) {   // 밤: 달빛에 어둡게, 아래에서 비추는 따뜻한 조명(문화재 야간 조명)이 위로 갈수록 옅게
    float up = exp(-v_p.z / 15.) * (.35 + .65 * side);
    col = c * lt * .42 + c * vec3(1., .78, .52) * (.5 * up + .05);
    if (u_openingsOnly) col = c * lt * .42;   // 도성문: 아래서 비추는 조명 · 처마 · 마루 불빛 없이 열린 곳(홍예 · 창호)만 빛난다
    if (k == 9 && !u_openingsOnly) col += vec3(.2, .15, .05) * step(.5, c.r);
    if (k == 16) col += vec3(.33, .3, .22) * (.35 + .65 * clamp(-n.y * .7 + side * .4 + (1. - n.z) * .2, 0., 1.));   // 청동 동상: 받침 아래에서 비추는 조명을 받는 듯 — 앞 · 옆면 윤곽이 어둠에 묻히지 않게(없는 기구를 짓지는 않는다)
    // 안에서 새어 나오는 등불(전각 · 문루): 문 안 · 벽 사이 회벽 · 판문 · 마루 · 처마 밑이 따뜻하게 — 낮 · 라이트에는 이 줄에 들어오지 않는다
    vec3 warm = vec3(1., .62, .28); float flick = .94 + .06 * hash(floor(v_p.xy * .5));
    if (k == 12) col = mix(col, warm * flick, .88);                            // 문 안 · 홍예: 등불이 켜진 속
    else if (k == 26) { if (side > .5) col = mix(col, warm * flick * .5, .22); }   // 유리 온실: 벽에만 안의 불빛이 아주 옅게(지붕은 근거 없어 켜지 않는다 — 사진 근사)
    else if (k == 27) col = mix(col, warm * flick * .5, .3);                       // 서양식 유리창: 안의 불빛이 은은히(격자 없음)
    else if (k == 20) { float lattice = max(line(along / .42, .14), line(v_p.z / .52, .14)); col = mix(col, warm * flick * (1. - .5 * lattice), .9); }   // 창호만 한지에 비친 등불(살은 어둡게)
    else if (k == 26) { if (side > .5) col = mix(col, warm * flick * .5, .22); }   // 유리 온실: 벽에만 안의 불빛이 아주 옅게(지붕은 근거 없어 켜지 않는다 — 사진 근사)
    else if (k == 27) col = mix(col, warm * flick * .5, .3);                       // 서양식 유리창: 안의 불빛이 은은히(격자 없음)
    else if (k == 19) col += warm * c * .05;                                    // 회벽 · 합각 · 막힌 벽: 켜지 않는다 — 아주 약한 반사광만
    else if (k == 2 && u_openingsOnly) col += warm * c.r * .32;                    // 도성문 문루 기둥: 열린 하층 안에서 비추는 등불이 기둥 안쪽을 드러낸다(판문에는 빛을 지어내지 않는다)
    else if (k == 7 && !u_openingsOnly) col += warm * (n.z > .5 ? .32 : .2) * c.g * 1.6;            // 판문 · 누마루 마루
    else if (k == 10 && !u_openingsOnly) col += warm * .2;                                         // 처마 밑: 아래 등불이 비춘다
  }
  o = vec4(clamp(col, 0., 1.), 1.);
}`;
	RING_PAD_M = .01;
	Monuments = class {
		trees = new PalaceTrees();
		torches = new PalaceTorches();
		program(gl) {
			const { vs, fs } = styledShaders("monument", VS$10, FS$8);
			this.look = shaderLook();
			this.p = compileProgram(gl, vs, fs);
			wirePaper(gl, this.p);
			this.u = Object.fromEntries([
				"u_matrix",
				"u_mu",
				"u_grow",
				"u_at",
				"u_rot",
				"u_light",
				"u_lit",
				"u_night",
				"u_col",
				"u_openingsOnly"
			].map((name) => [name, gl.getUniformLocation(this.p, name)]));
		}
		init(gl) {
			this.gl = gl;
			this.disposed = false;
			this.epoch++;
			this.program(gl);
			this.trees.init(gl);
			this.torches.init(gl);
			this.items = MONUMENTS.map((M) => {
				const [x, y] = toM(M.lngLat[0], M.lngLat[1]), a = M.yawDeg * Math.PI / 180;
				return {
					M,
					x,
					y,
					rot: [Math.cos(a), Math.sin(a)],
					mesh: null
				};
			});
		}
		epoch = 0;
		disposed = false;
		zones = /* @__PURE__ */ new Map();
		onLoad = null;
		builtThisFrame = false;
		deferred = false;
		palette = new Float32Array(COLORS.flatMap(hex$2));
		mesh(item) {
			const edges = lookEdges();
			if (item.mesh && (item.mesh.edges || !edges)) return item.mesh;
			if (this.disposed) return null;
			const zone = item.M.zone, got = this.zones.get(zone), epoch = this.epoch;
			if (!got || got instanceof Promise || got === "fail") {
				if (!got) this.zones.set(zone, ZONES[zone]().then((mod) => {
					if (epoch !== this.epoch) return;
					this.zones.set(zone, mod);
					if (mod.trees) this.trees.addGrove(zone, mod.trees.at, mod.trees.data);
					if (mod.torches) this.torches.addGrove(zone, mod.torches.at, mod.torches.data);
					this.onLoad?.();
				}).catch((error) => {
					if (epoch !== this.epoch) return;
					this.zones.set(zone, "fail");
					console.warn("기념물 구역 못 받음", zone, error);
				}));
				return item.mesh;
			}
			if (this.builtThisFrame) {
				this.deferred = true;
				return item.mesh;
			}
			this.builtThisFrame = true;
			const gl = this.gl, plain = got.buildMonument(item.M.id), stride = edges ? 9 : 8, data = edges ? withEdges(plain, 8, 6) : plain, [cos, sin] = item.rot, chunks = [];
			for (const piece of splitTriangles(data, stride, (index) => {
				const px = data[index], py = data[index + 1];
				return [item.x + px * cos - py * sin, item.y - (px * sin + py * cos)];
			})) {
				const va = gl.createVertexArray(), b = gl.createBuffer();
				gl.bindVertexArray(va);
				gl.bindBuffer(gl.ARRAY_BUFFER, b);
				gl.bufferData(gl.ARRAY_BUFFER, piece.items, gl.STATIC_DRAW);
				for (const [loc, size, off] of [
					[
						0,
						3,
						0
					],
					[
						1,
						3,
						3
					],
					[
						2,
						2,
						6
					]
				]) {
					gl.enableVertexAttribArray(loc);
					gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4);
				}
				if (edges) {
					gl.enableVertexAttribArray(3);
					gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride * 4, 32);
				}
				let top = 0;
				for (let z = 2; z < piece.items.length; z += stride) if (piece.items[z] > top) top = piece.items[z];
				gl.bindVertexArray(null);
				chunks.push({
					va,
					b,
					n: piece.items.length / stride,
					rect: piece.rect,
					top
				});
			}
			if (item.mesh) this.free(item.mesh);
			return item.mesh = {
				chunks,
				edges
			};
		}
		free(mesh) {
			for (const chunk of mesh.chunks) {
				this.gl.deleteBuffer(chunk.b);
				this.gl.deleteVertexArray(chunk.va);
			}
		}
		palaceM = null;
		gateM = null;
		inPalace = (x, y) => {
			if ((this.gateM ??= GATE_YARDS.map(({ lngLat: [lng, lat], radiusM }) => {
				const [gx, gy] = toM(lng, lat);
				return [
					gx,
					gy,
					radiusM
				];
			})).some(([gx, gy, radius]) => Math.hypot(x - gx, y - gy) < radius)) return true;
			return (this.palaceM ??= [
				palaceRing(),
				cdgRing(),
				dsgRing(),
				jmjRing(),
				cggRing(),
				ghgRing(),
				hhmRing(),
				jmRing(),
				sjRing(),
				hgRing(),
				wgRing(),
				mdRing(),
				s2Ring(),
				sdRing(),
				jgRing(),
				beRing(),
				bcRing(),
				...tombRings()
			].map((lngLats) => {
				const ring = lngLats.map(([lng, lat]) => toM(lng, lat)), xs = ring.map(([px]) => px), ys = ring.map(([, py]) => py);
				return {
					ring,
					box: [
						Math.min(...xs) - RING_PAD_M,
						Math.max(...xs) + RING_PAD_M,
						Math.min(...ys) - RING_PAD_M,
						Math.max(...ys) + RING_PAD_M
					]
				};
			})).some(({ ring, box }) => {
				if (x < box[0] || x > box[1] || y < box[2] || y > box[3]) return false;
				let inside = false;
				for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
					const [xi, yi] = ring[i], [xj, yj] = ring[j];
					if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
				}
				return inside;
			});
		};
		get deck() {
			const item = this.items.find((each) => each.M.id === "gwanghwamun");
			if (!item) return null;
			return {
				x: item.x,
				y: item.y,
				cos: item.rot[0],
				sin: item.rot[1],
				centerY: -GATE_BASE_D / 2 - 14.85,
				halfX: 24.35,
				halfY: 14.85,
				z: GATE_DECK_Z
			};
		}
		render(gl, MT, { light, lit, dark, zoom, phone, center, bounds }) {
			if (zoom < cityMinZoom(phone)) return;
			const grow = cityGrow(phone, zoom);
			if (grow <= 0) return;
			const [cx, cy] = toM(center[0], center[1]);
			const keep = (rect) => phone ? cityFarFade(Math.hypot(Math.max(rect[0] - cx, 0, cx - rect[1]), Math.max(rect[2] - cy, 0, cy - rect[3])), zoom) : 1;
			if (this.look !== shaderLook()) {
				gl.deleteProgram(this.p);
				this.program(gl);
			}
			const u = this.u, palette = this.palette;
			this.builtThisFrame = false;
			this.deferred = false;
			gl.useProgram(this.p);
			gl.uniformMatrix4fv(u.u_matrix, false, MT);
			gl.uniform1f(u.u_mu, MU);
			gl.uniform3fv(u.u_light, light);
			gl.uniform2fv(u.u_lit, lit);
			gl.uniform1f(u.u_night, dark ? 1 : 0);
			gl.uniform3fv(u.u_col, palette);
			gl.enable(gl.DEPTH_TEST);
			gl.depthFunc(gl.LEQUAL);
			gl.depthMask(true);
			gl.disable(gl.BLEND);
			gl.disable(gl.CULL_FACE);
			const zoneReady = /* @__PURE__ */ new Map();
			for (const item of this.items) {
				if (bounds && !monumentsInView(bounds, item.M.zone)) continue;
				const m = this.mesh(item);
				if (!m) {
					zoneReady.set(item.M.zone, false);
					continue;
				}
				if (!zoneReady.has(item.M.zone)) zoneReady.set(item.M.zone, true);
				gl.uniform1i(u.u_openingsOnly, item.M.openingsOnly ? 1 : 0);
				for (const chunk of m.chunks) {
					const g = grow * keep(chunk.rect);
					if (g <= 0 || !cellInView(MT, MU, chunk.rect, chunk.top)) continue;
					gl.uniform1f(u.u_grow, g);
					gl.uniform2f(u.u_at, item.x, item.y);
					gl.uniform2fv(u.u_rot, item.rot);
					gl.bindVertexArray(chunk.va);
					gl.drawArrays(gl.TRIANGLES, 0, chunk.n);
				}
			}
			gl.bindVertexArray(null);
			if (this.deferred) setTimeout(() => this.onLoad?.(), 0);
			const palaceGrow = (zone, rect, top) => zoneReady.get(zone) && cellInView(MT, MU, rect, top) ? grow * keep(rect) : 0;
			this.trees.render(gl, MT, {
				light,
				lit,
				dark,
				grow: palaceGrow
			});
			this.torches.render(gl, MT, {
				dark,
				grow: palaceGrow
			});
		}
		dispose() {
			const gl = this.gl;
			this.disposed = true;
			this.epoch++;
			this.zones.clear();
			for (const item of this.items) if (item.mesh) {
				this.free(item.mesh);
				item.mesh = null;
			}
			gl.deleteProgram(this.p);
			this.trees.dispose();
			this.torches.dispose();
		}
	};
}));
// dist/web/city/landmarks.mjs
var landmarks_exports = /* @__PURE__ */ __exportAll({
	CityLandmarks: () => CityLandmarks,
	buildStupa: () => buildStupa,
	buildTower: () => buildTower
});
var N = 56;
var STRIDE$1 = 9;
function profileAt(P, h) {
	if (h <= P[0][0]) return [P[0][1], P[0][2]];
	for (let i = 1; i < P.length; i++) if (h <= P[i][0]) {
		const a = P[i - 1], b = P[i], t = (h - a[0]) / (b[0] - a[0]), s = t * t * (3 - 2 * t);
		return [a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s];
	}
	const e = P[P.length - 1];
	return [e[1], e[2]];
}
function planPoint(L, r, k, phi) {
	const n = L.roundness, c = Math.cos(phi), s = Math.sin(phi), e = 2 / n;
	let u = r * Math.sign(c) * Math.abs(c) ** e, v = r * k * Math.sign(s) * Math.abs(s) ** e;
	const W = L.seam.widthM / 2, D = L.seam.depthM;
	if (Math.abs(v) < W && Math.abs(u) > r * .5) u -= Math.sign(u) * D * (1 - Math.abs(v) / W) ** .5;
	return [u, v];
}
function buildTower(L, { look = "tower" } = {}) {
	const wood = look === "wood-tower";
	const d = [], H = L.height, C = L.crown, P = L.profile;
	const push = (p, n, s, kind, w = 0) => d.push(p[0], p[1], p[2], n[0], n[1], n[2], s, kind, w);
	const quad = (a, b, c, e, n, s, kind) => {
		for (const [p, q] of [
			[a, s[0]],
			[b, s[1]],
			[c, s[2]],
			[a, s[0]],
			[c, s[2]],
			[e, s[3]]
		]) push(p, n, q, kind);
	};
	const hs = [];
	for (let h = 0; h < H; h += h < 300 ? 9 : 6) hs.push(h);
	hs.push(C.splitM);
	hs.push(H);
	hs.sort((a, b) => a - b);
	const levels = [...new Set(hs.map((h) => Math.round(h * 10) / 10))];
	const gapAt = (h) => h <= C.splitM ? 0 : C.gapTopM * ((h - C.splitM) / (H - C.splitM)) ** 1.2;
	const ring = (h, half) => {
		const [r0, k] = profileAt(P, h), g = gapAt(h) / 2, out = [], tt = Math.max(0, (h - C.splitM) / (H - C.splitM)), r = r0 * (1 - .3 * tt * tt);
		if (!half) {
			for (let i = 0; i < N; i++) {
				const phi = i / N * 2 * Math.PI;
				out.push([
					...planPoint(L, r, k, phi),
					h,
					i / N
				]);
			}
			return out;
		}
		const a0 = half > 0 ? 0 : Math.PI;
		for (let i = 0; i <= N / 2; i++) {
			const [u, v] = planPoint(L, r, k, a0 + i / (N / 2) * Math.PI);
			out.push([
				u,
				half > 0 ? Math.max(v, 0) + g : Math.min(v, 0) - g,
				h,
				(a0 + i / (N / 2) * Math.PI) / (2 * Math.PI)
			]);
		}
		return out;
	};
	const sideNormal = (a, b, a2) => {
		const tx = b[0] - a[0], ty = b[1] - a[1], ux = a2[0] - a[0], uy = a2[1] - a[1], uz = a2[2] - a[2];
		let nx = ty * uz - 0 * uy, ny = 0 * ux - tx * uz, nz = tx * uy - ty * ux;
		const l = Math.hypot(nx, ny, nz) || 1;
		return [
			nx / l,
			ny / l,
			nz / l
		];
	};
	const band = (lo, hi, closed, kind = 0) => {
		const m = lo.length;
		for (let i = 0; i < (closed ? m : m - 1); i++) {
			const j = (i + 1) % m, a = lo[i], b = lo[j], c = hi[j], e = hi[i];
			let n = sideNormal(a, b, e);
			if (n[0] * (a[0] + b[0]) + n[1] * (a[1] + b[1]) < 0) n = n.map((x) => -x);
			const sb = closed && j === 0 ? 1 : b[3];
			quad(a, b, c, e, n, [
				a[3],
				sb,
				sb,
				a[3]
			], kind);
		}
	};
	for (let li = 0; li + 1 < levels.length; li++) {
		const h0 = levels[li], h1 = levels[li + 1];
		if (h1 <= C.splitM) band(ring(h0, 0), ring(h1, 0), true);
		else for (const half of [1, -1]) {
			const lo = ring(h0, half), hi = ring(h1, half);
			band(lo, hi, false);
			const a = lo[lo.length - 1], b = lo[0], c = hi[0], e = hi[hi.length - 1];
			quad(a, b, c, e, [
				0,
				-half,
				0
			], [
				.25,
				.25,
				.25,
				.25
			], 1);
		}
	}
	for (const half of [1, -1]) {
		const top = ring(H, half), cx = top.reduce((s, p) => s + p[0], 0) / top.length, cy = top.reduce((s, p) => s + p[1], 0) / top.length;
		for (let i = 0; i < top.length; i++) {
			const a = top[i], b = top[(i + 1) % top.length];
			push([
				cx,
				cy,
				H
			], [
				0,
				0,
				1
			], 0, 2);
			push(a, [
				0,
				0,
				1
			], 0, 2);
			push(b, [
				0,
				0,
				1
			], 0, 2);
		}
	}
	if (wood) for (let h = 34; h < C.splitM - 20; h += 42) {
		const [r] = profileAt(P, h), out = Math.max(2.6, r * .15) * (1 - .4 * h / H), drop = out * .55, lo = ring(h, 0);
		const outer = lo.map((p) => {
			const l = Math.hypot(p[0], p[1]) || 1, corner = Math.abs(Math.cos(2 * p[3] * 2 * Math.PI)) ** 6;
			return [
				p[0] + p[0] / l * out * (1 + .6 * corner),
				p[1] + p[1] / l * out * (1 + .6 * corner),
				h - drop + corner * drop * 2.4,
				p[3]
			];
		});
		for (let i = 0; i < N; i++) {
			const j = (i + 1) % N, a = lo[i], b = lo[j], c = outer[j], e = outer[i], sb = j === 0 ? 1 : b[3];
			const n = (() => {
				const ax = b[0] - a[0], ay = b[1] - a[1], bx = e[0] - a[0], by = e[1] - a[1], bz = e[2] - a[2];
				let nx = ay * bz, ny = -ax * bz, nz = ax * by - ay * bx;
				const l = Math.hypot(nx, ny, nz) || 1;
				nx /= l;
				ny /= l;
				nz /= l;
				return nz < 0 ? [
					-nx,
					-ny,
					-nz
				] : [
					nx,
					ny,
					nz
				];
			})();
			for (const [p, q, w] of [
				[
					a,
					a[3],
					0
				],
				[
					b,
					sb,
					0
				],
				[
					c,
					sb,
					1
				],
				[
					a,
					a[3],
					0
				],
				[
					c,
					sb,
					1
				],
				[
					e,
					a[3],
					1
				]
			]) push(p, n, q, 3, w);
			for (const [p, q, w] of [
				[
					a,
					a[3],
					0
				],
				[
					c,
					sb,
					1
				],
				[
					b,
					sb,
					0
				],
				[
					a,
					a[3],
					0
				],
				[
					e,
					a[3],
					1
				],
				[
					c,
					sb,
					1
				]
			]) push(p, n.map((x) => -x), q, 3, w);
		}
	}
	if (wood) for (const half of [1, -1]) {
		const top = ring(H, half), cx = top.reduce((s, p) => s + p[0], 0) / top.length, cy = top.reduce((s, p) => s + p[1], 0) / top.length;
		const eave = top.map((p) => [
			cx + (p[0] - cx) * 1.35,
			cy + (p[1] - cy) * 1.35,
			H - 2.5,
			p[3]
		]), apex = [
			cx,
			cy,
			H + 9
		];
		for (let i = 0; i < eave.length; i++) {
			const a = eave[i], b = eave[(i + 1) % eave.length];
			const n = (() => {
				const ux = b[0] - a[0], uy = b[1] - a[1], vx = apex[0] - a[0], vy = apex[1] - a[1], vz = apex[2] - a[2];
				let nx = uy * vz, ny = -ux * vz, nz = ux * vy - uy * vx;
				const l = Math.hypot(nx, ny, nz) || 1;
				return nz < 0 ? [
					-nx / l,
					-ny / l,
					-nz / l
				] : [
					nx / l,
					ny / l,
					nz / l
				];
			})();
			push(a, n, a[3], 3, 1);
			push(b, n, b[3], 3, 1);
			push(apex, n, a[3], 3, 0);
			for (const p of [
				a,
				top[(i + 1) % top.length],
				b
			]) push(p, [
				0,
				0,
				-1
			], a[3], 3, 0);
			push(a, [
				0,
				0,
				-1
			], a[3], 3, 0);
			push(top[i], [
				0,
				0,
				-1
			], a[3], 3, 0);
			push(top[(i + 1) % top.length], [
				0,
				0,
				-1
			], a[3], 3, 0);
		}
		const R = 1.1;
		for (let k = 0; k < 8; k++) {
			const a0 = k / 8 * 2 * Math.PI, a1 = (k + 1) / 8 * 2 * Math.PI, A = [cx + R * Math.cos(a0), cy + R * Math.sin(a0)], B = [cx + R * Math.cos(a1), cy + R * Math.sin(a1)], n = [
				Math.cos((a0 + a1) / 2),
				Math.sin((a0 + a1) / 2),
				0
			];
			quad([...A, H + 7], [...B, H + 7], [...B, H + 24], [...A, H + 24], n, [
				0,
				0,
				0,
				0
			], 2);
		}
		for (const [z0, z1, r0, r1] of [
			[
				H + 12,
				H + 13.5,
				2.6,
				2.6
			],
			[
				H + 16,
				H + 17.5,
				2.2,
				2.2
			],
			[
				H + 20,
				H + 21.2,
				1.8,
				1.8
			],
			[
				H + 24,
				H + 26.5,
				1.6,
				2.2
			],
			[
				H + 26.5,
				H + 30,
				2.2,
				.3
			]
		]) for (let k = 0; k < 8; k++) {
			const a0 = k / 8 * 2 * Math.PI, a1 = (k + 1) / 8 * 2 * Math.PI, n = [
				Math.cos((a0 + a1) / 2),
				Math.sin((a0 + a1) / 2),
				.3
			];
			quad([
				cx + r0 * Math.cos(a0),
				cy + r0 * Math.sin(a0),
				z0
			], [
				cx + r0 * Math.cos(a1),
				cy + r0 * Math.sin(a1),
				z0
			], [
				cx + r1 * Math.cos(a1),
				cy + r1 * Math.sin(a1),
				z1
			], [
				cx + r1 * Math.cos(a0),
				cy + r1 * Math.sin(a0),
				z1
			], n, [
				0,
				0,
				0,
				0
			], 2);
		}
	}
	return new Float32Array(d);
}
var SQ = (h) => [
	[h, -h],
	[h, h],
	[-h, h],
	[-h, -h]
];
var AH = (h, n) => [
	[h, -h + n],
	[h, h - n],
	[h - n, h - n],
	[h - n, h],
	[-h + n, h],
	[-h + n, h - n],
	[-h, h - n],
	[-h, -h + n],
	[-h + n, -h + n],
	[-h + n, -h],
	[h - n, -h],
	[h - n, -h + n]
];
var OCT = (r) => Array.from({ length: 8 }, (_, i) => {
	const a = (i + .5) / 8 * 2 * Math.PI;
	return [r * Math.cos(a), r * Math.sin(a)];
});
function subdiv(poly, m) {
	const out = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i], b = poly[(i + 1) % poly.length];
		for (let k = 0; k < m; k++) {
			const t = k / m;
			out.push([
				a[0] + (b[0] - a[0]) * t,
				a[1] + (b[1] - a[1]) * t,
				Math.abs(2 * t - 1) ** 3
			]);
		}
	}
	return out;
}
function buildStupa(kind) {
	const d = [];
	const put = (p, n, k, t) => d.push(p[0], p[1], p[2], n[0], n[1], n[2], k, t[0], t[1], t[2]);
	const tri = (a, b, c, k, up = null, ta = [
		.5,
		1,
		0
	], tb = ta, tc = ta) => {
		const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
		let n = [
			uy * vz - uz * vy,
			uz * vx - ux * vz,
			ux * vy - uy * vx
		];
		const l = Math.hypot(...n) || 1;
		n = n.map((x) => x / l);
		if (up != null) {
			if (Math.sign(n[2] || up) !== up) n = n.map((x) => -x);
		} else {
			const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3;
			if (n[0] * cx + n[1] * cy < 0) n = n.map((x) => -x);
		}
		put(a, n, k, ta);
		put(b, n, k, tb);
		put(c, n, k, tc);
	};
	const loft = (lo, hi, k, { top = null, bottom = null, seg = 1 } = {}) => {
		const m = lo.length;
		for (let i = 0; i < m; i++) {
			const j = (i + 1) % m, u0 = i % seg / seg, u1 = u0 + 1 / seg, p0 = i / m, p1 = (i + 1) / m;
			tri(lo[i], lo[j], hi[j], k, null, [
				u0,
				0,
				p0
			], [
				u1,
				0,
				p1
			], [
				u1,
				1,
				p1
			]);
			tri(lo[i], hi[j], hi[i], k, null, [
				u0,
				0,
				p0
			], [
				u1,
				1,
				p1
			], [
				u0,
				1,
				p0
			]);
		}
		if (top != null) {
			const z = hi.reduce((s, p) => s + p[2], 0) / m;
			for (let i = 0; i < m; i++) tri([
				0,
				0,
				z
			], hi[i], hi[(i + 1) % m], top, 1, [
				.5,
				1,
				-1
			]);
		}
		if (bottom != null) {
			const z = lo.reduce((s, p) => s + p[2], 0) / m;
			for (let i = 0; i < m; i++) tri([
				0,
				0,
				z
			], lo[(i + 1) % m], lo[i], bottom, -1, [
				.5,
				0,
				-1
			]);
		}
	};
	const ring = (poly, z) => poly.map((p) => [
		p[0],
		p[1],
		z
	]);
	const prism = (poly, z0, z1, k, caps = { top: k }) => loft(ring(poly, z0), ring(poly, z1), k, caps);
	const roof = (poly, z, e, rise, topPoly, lift) => {
		const sd = subdiv(poly, 8), up = (q) => q[2] * lift;
		const lo = sd.map((q) => [
			q[0],
			q[1],
			z + up(q)
		]), hi = sd.map((q) => [
			q[0],
			q[1],
			z + e + up(q)
		]);
		loft(lo, hi, 5, {
			bottom: 2,
			seg: 8
		});
		const tq = subdiv(topPoly, 8), mid = sd.map((q, i) => {
			const t = tq[i];
			return [
				q[0] * .45 + t[0] * .55,
				q[1] * .45 + t[1] * .55,
				z + e + rise * .3 + up(q) * .35
			];
		});
		loft(hi, mid, 1, { seg: 8 });
		loft(mid, tq.map((q) => [
			q[0],
			q[1],
			z + e + rise
		]), 1, {
			top: 1,
			seg: 8
		});
	};
	let z = 0;
	if (kind === "wongaksa") {
		for (const [h, t, n] of [
			[
				2.7,
				.5,
				.55
			],
			[
				2.35,
				.5,
				.48
			],
			[
				2,
				.5,
				.42
			]
		]) {
			prism(AH(h, n), z, z + t, 4);
			z += t;
			prism(AH(h + .15, n), z, z + .12, 4, {
				top: 1,
				bottom: 2
			});
			z += .12;
		}
		for (let i = 0; i < 10; i++) {
			const b = 1.45 - i * .085, bh = .82 - i * .04, P = i < 3 ? ((r) => AH(r, r * .3)) : SQ;
			prism(P(b), z, z + bh, 0);
			z += bh;
			const nb = 1.45 - (i + 1) * .085;
			roof(P(b * 1.4), z, .14, .24, P(i < 9 ? nb * .95 : b * .7), .16 * b * 1.4);
			z += .38;
		}
		for (const [r, t] of [
			[.35, .25],
			[.25, .3],
			[.3, .08],
			[.16, .15],
			[.3, .08],
			[.16, .15],
			[.3, .08]
		]) {
			prism(OCT(r), z, z + t, 3);
			z += t;
		}
		loft(ring(OCT(.2), z), ring(OCT(.05), z + .4), 3, { top: 3 });
		z += .4;
	} else {
		prism(SQ(2.3), z, z + .9, 4);
		z += .9;
		loft(ring(SQ(2.45), z), ring(SQ(2.45), z + .15), 4, { bottom: 2 });
		loft(ring(SQ(2.45), z + .15), ring(SQ(1.95), z + .26), 1, { top: 1 });
		z += .26;
		prism(SQ(1.75), z, z + 1.25, 4);
		z += 1.25;
		loft(ring(SQ(1.9), z), ring(SQ(1.9), z + .15), 4, { bottom: 2 });
		loft(ring(SQ(1.9), z + .15), ring(SQ(1.25), z + .26), 1, { top: 1 });
		z += .26;
		const B = [
			[1.08, 1.3],
			[.95, .62],
			[.84, .55]
		];
		B.forEach(([b, bh], i) => {
			prism(SQ(b), z, z + bh, 0);
			z += bh;
			for (let k = 0; k < 4; k++) {
				const r = b * (1.06 + k * .12);
				prism(SQ(r), z, z + .07, 2, { bottom: 2 });
				z += .07;
			}
			const R = b * 1.62, nb = i < 2 ? B[i + 1][0] : b * .55;
			roof(SQ(R), z, .16, .45, SQ(nb * .95), .12 * R);
			z += .61;
		});
		prism(SQ(.42), z, z + .25, 3);
		z += .25;
		loft(ring(OCT(.38), z), ring(OCT(.3), z + .22), 3, { top: 3 });
		z += .22;
		loft(ring(OCT(.25), z), ring(OCT(.38), z + .2), 3, { top: 3 });
		z += .2;
		for (let k = 0; k < 3; k++) {
			prism(OCT(.3), z, z + .06, 3);
			z += .06;
			prism(OCT(.12), z, z + .14, 3);
			z += .14;
		}
		prism(OCT(.06), z, z + .6, 3);
		z += .6;
		loft(ring(OCT(.12), z), ring(OCT(.02), z + .25), 3, { top: 3 });
		z += .25;
	}
	return {
		data: new Float32Array(d),
		height: z
	};
}
var STUPA_VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in float a_kind; layout(location=3) in vec3 a_uv;
uniform mat4 u_matrix; uniform float u_mu, u_scale, u_wmul; uniform vec2 u_at, u_rot;
out vec3 v_n, v_uv, v_p; out float v_kind, v_h;
void main(){
  v_uv = a_uv; v_p = a_pos;
  vec3 p = vec3(a_pos.xy * u_scale * u_wmul, a_pos.z * u_scale); vec2 q = vec2(p.x * u_rot.x - p.y * u_rot.y, -(p.x * u_rot.y + p.y * u_rot.x));
  v_n = vec3(a_nrm.x * u_rot.x - a_nrm.y * u_rot.y, -(a_nrm.x * u_rot.y + a_nrm.y * u_rot.x), a_nrm.z); v_kind = a_kind; v_h = a_pos.z;
  gl_Position = u_matrix * vec4((u_at + q) * u_mu, p.z * u_mu, 1.);
}`;
var STUPA_FS = `#version 300 es
precision highp float; in vec3 v_n, v_uv, v_p; in float v_kind, v_h; uniform vec3 u_light, u_stone; uniform vec2 u_lit; uniform float u_night, u_H0, u_relief;
out vec4 o;
float hash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float line(float x, float at, float w){ return 1. - smoothstep(0., w, abs(x - at)); }
void main(){
  vec3 n = normalize(v_n); float d = max(dot(n, u_light), 0.), sky = .5 + .5 * n.z, side = 1. - abs(n.z);
  float k = v_kind, uf = v_uv.x, vv = v_uv.y, per = v_uv.z, aw = max(fwidth(uf), 1e-4), vw = max(fwidth(vv), 1e-4);
  vec3 c = u_stone * (k > 4.5 ? .9 : k > 3.5 ? .94 : k > 2.5 ? .84 : k > 1.5 ? .6 : k > .5 ? .86 : 1.);   // 지붕돌 옆 · 기단 · 상륜 · 지붕돌 밑(그늘) · 낙수면 · 몸돌
  // 돌결: 덩어리마다 조금씩 다른 밝기, 아래로 흘러내린 얼룩
  c *= .95 + .08 * hash(floor(v_p.xy * 1.7) + floor(v_p.z * 1.3) * 7.1);
  if ((k < .5 || (k > 3.5 && k < 4.5)) && side > .5) {
    // 우주(모서리 기둥) · 탱주(기단 가운데 기둥): 살짝 밝게 도드라지고 테두리는 홈
    float e = .085, pil = max(1. - smoothstep(e - aw, e, uf), smoothstep(1. - e, 1. - e + aw, uf));
    if (k > 3.5) pil = max(pil, 1. - smoothstep(.04 - aw, .04, abs(uf - .5)));
    c *= 1. + .07 * pil;
    float groove = max(line(uf, e, aw * 1.6), line(uf, 1. - e, aw * 1.6)); if (k > 3.5) groove = max(groove, max(line(uf, .46, aw * 1.6), line(uf, .54, aw * 1.6)));
    c *= 1. - .3 * groove;
    c *= 1. - .25 * max(line(vv, .02, vw * 1.5), line(vv, .98, vw * 1.5));   // 위아래 이음
    if (k < .5) {
      c *= mix(1., .62, smoothstep(.62, 1., vv));   // 지붕돌 밑 그늘
      // 원각사지 몸돌 부조(감실 안 부처 · 보살): 가운데 판을 오목하게, 둥근 감실 테두리와 앉은 형상 그림자
      if (u_relief > .5 && uf > .14 && uf < .86 && vv > .12 && vv < .82) {
        vec2 q = vec2((uf - .5) / .36, (vv - .12) / .7);
        float arch = q.y < .62 ? abs(q.x) : length(vec2(q.x, (q.y - .62) / .38 * .9));
        c *= mix(.86, 1., smoothstep(.96, 1.02, arch));                                // 오목한 감실
        c *= 1. - .3 * line(arch, .98, .05);                                            // 감실 테두리
        float fig = length(vec2(q.x * 1.6, (q.y - .3) * 1.2)), head = length(vec2(q.x * 3.2, (q.y - .7) * 3.));
        c *= 1. - .18 * (1. - smoothstep(.45, .6, fig)) - .16 * (1. - smoothstep(.4, .55, head));   // 앉은 몸 · 머리
      }
    }
  }
  if (k > .5 && k < 1.5 && per >= 0.) {   // 낙수면: 기와골(둘레 따라 촘촘히), 귀마루는 밝게, 처마 끝은 어두운 선
    float g = abs(fract(per * 96.) - .5) * 2., gw = max(fwidth(per * 96.), 1e-3) * 2.;
    c *= 1. - .16 * (1. - smoothstep(.35 - gw, .35 + gw, g));
    float ridge = 0.; for (int i = 0; i < 4; i++) ridge = max(ridge, line(per, float(i) * .25, max(fwidth(per), 1e-4) * 3.));
    c = mix(c, u_stone * 1.08, ridge * .7);
    c *= 1. - .3 * line(vv, 0., vw * 2.);
  }
  if (k > 4.5) c *= 1. - .35 * line(vv, .5, vw * 2.5);   // 처마 끝 두 겹(내민 판의 홈)
  if (k > 1.5 && k < 2.5) c *= .9 + .1 * hash(floor(v_p.xy * 4.));   // 층급받침 · 지붕돌 밑
  float lt = u_lit.x * (.72 + .28 * sky) + u_lit.y * d;
  vec3 col = c * lt;
  if (u_night > .5) {   // 밤: 달빛에 어둡게, 아래에서 비추는 따뜻한 조명(문화재 야간 조명)이 위로 갈수록 옅게
    float rel = clamp(v_h / u_H0, 0., 1.);
    col = c * lt * .45 + c * vec3(1., .8, .58) * (.55 * exp(-rel * 2.4) * (.35 + .65 * side) + (k > 1.5 && k < 2.5 ? .0 : .05));
  }
  o = vec4(clamp(col, 0., 1.), 1.);
}`;
var STONE = {
	wongaksa: {
		light: "#E6E3DB",
		dark: "#DCD7CC"
	},
	seokga: {
		light: "#CFC6B5",
		dark: "#C8BFAE"
	}
};
var VS$9 = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in vec3 a_m;
uniform mat4 u_matrix; uniform float u_mu; uniform vec2 u_at, u_rot;
out vec3 v_n; out vec3 v_p; out vec3 v_m;
void main(){
  // 탑 좌표(u 솔기 방향, v 그 왼쪽) → 동 · 북으로 돌리고, 지역 미터(y 남쪽)로 뒤집는다
  vec2 q = vec2(a_pos.x * u_rot.x - a_pos.y * u_rot.y, -(a_pos.x * u_rot.y + a_pos.y * u_rot.x));
  v_n = vec3(a_nrm.x * u_rot.x - a_nrm.y * u_rot.y, -(a_nrm.x * u_rot.y + a_nrm.y * u_rot.x), a_nrm.z); v_p = a_pos; v_m = a_m;
  gl_Position = u_matrix * vec4((u_at + q) * u_mu, a_pos.z * u_mu, 1.);
}`;
var FS$7 = `#version 300 es
precision highp float; in vec3 v_n; in vec3 v_p; in vec3 v_m; uniform vec3 u_light; uniform vec2 u_lit; uniform float u_night, u_woodTower, u_split, u_lattice, u_H;
uniform vec3 u_glass, u_frame, u_seamC, u_crownC, u_wood, u_plaster, u_giwa, u_gold, u_win, u_dan, u_green, u_blue, u_stoneB;
out vec4 o;
float pint(float x,float a,float b){float f=floor(x),r=x-f;return f*(b-a)+clamp(r-a,0.0,b-a);}
float pulse(float x,float a,float b,float w){w=max(w,1e-4);return (pint(x+w*.5,a,b)-pint(x-w*.5,a,b))/w;}
float hash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
void main(){
  vec3 n = normalize(v_n); float d = max(dot(n, u_light), 0.), light = u_lit.x + u_lit.y * (.5 + .5 * d);
  float s = v_m.x, kind = v_m.y, z = v_p.z, ws = fwidth(s), wz = fwidth(z);
  float seam = 1. - smoothstep(.006, .012 + ws, min(min(abs(s), abs(s - .5)), abs(s - 1.)));   // 솔기 모서리(둘레 몫 0 · .5)
  vec3 col;
  if (kind > 2.5) {   // 조선 기와 처마: 기와 골(둘레 방향), 끝은 흰 와구토
    float g = pulse(s * 220., 0., .35, ws * 220.);
    col = u_giwa * (1. - .25 * g) * light; if (v_m.z > .9) col = mix(col, vec3(.9, .88, .82) * light, .7);
  } else if (kind > 1.5) {   // 윗면
    col = (u_woodTower > .5 ? u_gold : u_frame * .9) * light;
  } else if (u_woodTower > .5) {   // 조선 몸: 붉은 기둥(주칠) · 층 보 · 회벽에 창호 살, 처마 밑 공포 · 단청 띠, 처마 위 난간, 돌 기단(2026-10-11 행님: 더 조선 건물답게)
    float zz = mod(z - 34., 42.), top = u_split - 18.;
    if (z < 12.) {   // 돌 기단: 다듬은 화강암 마름돌
      vec2 st = vec2(s * 120. + floor(z / 1.5) * .5, z / 1.5); float j = max(pulse(st.x, 0., .06, ws * 120.), pulse(st.y, 0., .08, wz / 1.5));
      col = u_stoneB * (.92 + .1 * hash(floor(st))) * light * (1. - .35 * j);
    } else if (z > 20. && zz > 35.2 && z < top) {   // 처마 밑: 아래 창방(녹색 띠에 단청 머리초) · 위 공포(층층이 내민 나무 블록)
      float t = (zz - 35.2) / 6.8;
      if (t < .38) { float m = fract(s * 48.); col = u_green * light; col = mix(col, u_blue * light, step(.38, abs(m - .5)) * .8); col = mix(col, u_dan * light, pulse(s * 48., .1, .16, ws * 48.)); col = mix(col, vec3(.92, .9, .84) * light, pulse(s * 192., .45, .55, ws * 192.) * step(.15, t) * step(t, .25)); }
      else { float blk = pulse(s * 144., 0., .55, ws * 144.), tier = pulse((t - .38) / .62 * 3., 0., .7, wz / 6.8 * 3. / .62); col = mix(u_green * .55, mix(u_green, u_dan, step(.5, fract(s * 72.))) * 1.05, blk * tier) * light; }
    } else if (z > 34. && zz < 2.6 && z < top + 6.) {   // 처마 위 난간: 붉은 난간동자 · 위 난간대
      float bal = pulse(s * 240., 0., .3, ws * 240.), rail = step(.78, zz / 2.6);
      col = mix(u_wood * .45 * light, u_dan * light, max(bal, rail));
    } else {   // 몸: 회벽 · 창호(살 무늬, 밤엔 몇 칸 창호지 불빛) · 붉은 기둥 · 짙은 보
      float post = pulse(s * 48., 0., .14, ws * 48.), beam = pulse(z / 4.2, 0., .12, wz / 4.2);
      vec2 cell = vec2(floor(s * 48.), floor(z / 4.2));
      bool lit = u_night > .5 && hash(cell) < .35;
      float lat = max(pulse(s * 48. * 4., 0., .12, ws * 192.), pulse(z / 4.2 * 3., 0., .12, wz / 1.4)) * step(.25, fract(z / 4.2)) * step(fract(z / 4.2), .9);   // 창호 살
      col = (lit ? u_win * 1.2 : u_plaster * light);
      col = mix(col, (lit ? u_win * .55 : u_wood * light), lat * .55);
      col = mix(col, u_wood * light, beam);
      col = mix(col, u_dan * light, post);
    }
    col = mix(col, u_wood * .6 * light, seam);
  } else {   // 심시티 몸: 은청색 유리, 흰 금속 세로줄(성기고 진하게), 옅은 층 줄, 솔기 홈은 어둡게
    float sky = .5 + .5 * n.z;
    col = u_glass * (light * .85 + .25 * sky);
    float mull = pulse(s * 64., 0., .16, ws * 64.), floorL = pulse(z / 4.3, 0., .08, wz / 4.3);
    if (u_night > .5) { vec2 cell = vec2(floor(s * 128.), floor(z / 4.3)); col = u_glass * .4 + (hash(cell) < .16 ? u_win * (.35 + .25 * hash(cell + 7.)) : vec3(0.)); }   // 밤: 몇 칸만 은은하게
    col = mix(col, u_frame * light * (u_night > .5 ? .35 : 1.), mull * .75);
    col = mix(col, col * .82, floorL);
    col = mix(col, u_seamC * light, seam * .55);
    // 왕관: 갈라지는 높이 아래부터 대각 격자, 그 사이 밝은 유리(밤엔 빛남)
    float cr = smoothstep(u_lattice - 60., u_lattice + 10., z) * .9;   // 몸통에서 왕관으로 서서히(뚝 끊기지 않게)
    if (cr > 0.) {
      float a = s * 40. + z / 9., b = s * 40. - z / 9.;
      float lat = max(pulse(a, 0., .18, fwidth(a)), pulse(b, 0., .18, fwidth(b)));
      vec3 c2 = mix(u_crownC * (u_night > .5 ? 1.4 : light), u_frame * light, lat);
      col = mix(col, c2, cr);
    }
  }
  if (kind > .5 && kind < 1.5) col = (u_woodTower > .5 ? u_wood * .5 : u_crownC * .55) * light * (u_night > .5 && u_woodTower < .5 ? 2.2 : 1.);   // 두 갈래 사이 안쪽 면
  o = vec4(clamp(col, 0., 1.), 1.);
}`;
var hex$1 = (h) => {
	const v = parseInt(h.slice(1), 16);
	return [
		(v >> 16 & 255) / 255,
		(v >> 8 & 255) / 255,
		(v & 255) / 255
	];
};
var LOOK$1 = {
	light: {
		glass: "#C4D3DD",
		frame: "#F4F6F6",
		seamC: "#2E3A44",
		crownC: "#EEF5F8",
		win: "#FFE9B8",
		wood: "#5A3E2B",
		plaster: "#ECE4D2",
		giwa: "#4A5459",
		gold: "#D9A43A",
		dan: "#9C3B2C",
		green: "#3E7A66",
		blue: "#2F5A86",
		stoneB: "#B9B2A4"
	},
	dark: {
		glass: "#3B4C5C",
		frame: "#C9D2D8",
		seamC: "#141B22",
		crownC: "#BFE3FF",
		win: "#FFD08A",
		wood: "#3E2A1E",
		plaster: "#8E897C",
		giwa: "#2C3336",
		gold: "#C08A2A",
		dan: "#6E2A20",
		green: "#2A5446",
		blue: "#203E5C",
		stoneB: "#6E6A62"
	}
};
var CityLandmarks = class {
	monGen = 0;
	constructor() {
		this.gl = null;
		this.items = null;
		this.broken = false;
		this.MT = /* @__PURE__ */ new Float32Array(16);
	}
	program(gl) {
		const { vs, fs } = styledShaders("landmark", VS$9, FS$7);
		this.look = shaderLook();
		this.p = compileProgram(gl, vs, fs);
		wirePaper(gl, this.p);
		this.u = Object.fromEntries([
			"u_matrix",
			"u_mu",
			"u_at",
			"u_rot",
			"u_light",
			"u_lit",
			"u_night",
			"u_woodTower",
			"u_split",
			"u_lattice",
			"u_H",
			"u_glass",
			"u_frame",
			"u_seamC",
			"u_crownC",
			"u_wood",
			"u_plaster",
			"u_giwa",
			"u_gold",
			"u_win",
			"u_dan",
			"u_green",
			"u_blue",
			"u_stoneB"
		].map((n) => [n, gl.getUniformLocation(this.p, n)]));
	}
	init(gl) {
		this.gl = gl;
		this.program(gl);
		this.items = LANDMARKS.map((L) => {
			const [x, y] = toM(L.lngLat[0], L.lngLat[1]), a = L.seamDeg * Math.PI / 180;
			return {
				L,
				x,
				y,
				rot: [Math.cos(a), Math.sin(a)],
				meshes: {}
			};
		});
		this.pS = compileProgram(gl, STUPA_VS, STUPA_FS);
		this.uS = Object.fromEntries([
			"u_matrix",
			"u_mu",
			"u_scale",
			"u_wmul",
			"u_at",
			"u_rot",
			"u_light",
			"u_stone",
			"u_lit",
			"u_night",
			"u_H0",
			"u_relief"
		].map((n) => [n, gl.getUniformLocation(this.pS, n)]));
		this.stupas = STUPAS.map((T) => {
			const [x, y] = toM(T.lngLat[0], T.lngLat[1]), a = (T.yawDeg || 0) * Math.PI / 180;
			return {
				T,
				x,
				y,
				lat: T.lngLat[1],
				rot: [Math.cos(a), Math.sin(a)],
				mesh: null
			};
		});
	}
	mesh(it, look) {
		const k = look;
		if (it.meshes[k]) return it.meshes[k];
		const gl = this.gl, data = buildTower(it.L, { look }), va = gl.createVertexArray(), b = gl.createBuffer();
		gl.bindVertexArray(va);
		gl.bindBuffer(gl.ARRAY_BUFFER, b);
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
		for (const [loc, n, off] of [
			[
				0,
				3,
				0
			],
			[
				1,
				3,
				3
			],
			[
				2,
				3,
				6
			]
		]) {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, n, gl.FLOAT, false, STRIDE$1 * 4, off * 4);
		}
		gl.bindVertexArray(null);
		return it.meshes[k] = {
			va,
			b,
			n: data.length / STRIDE$1
		};
	}
	render(gl, matrix, opts = {}) {
		if (this.broken) return;
		try {
			if (!this.gl) this.init(gl);
			this._render(gl, matrix, opts);
		} catch (e) {
			this.broken = true;
			console.error("city-landmarks: off —", e);
		}
	}
	releaseMonuments() {
		this.monGen++;
		this.monp = null;
		if (this.mon) {
			this.mon.dispose();
			this.mon = null;
		}
	}
	renderMonuments(gl, matrix, { zoom = 15, dark = false, sun = null, lit = [.64, .36], bounds, phone = false, center = [126.978, 37.5665] }) {
		if (this.monFail || zoom < cityMinZoom(phone) || !monumentsInView(bounds)) return;
		if (!this.mon) {
			if (!this.monp) {
				const gen = this.monGen;
				this.monp = __vitePreload(() => Promise.resolve().then(() => (init_monuments(), monuments_exports)).then((m) => {
					if (gen !== this.monGen) {
						this.monp = null;
						return;
					}
					const layer = new m.Monuments();
					layer.init(gl);
					layer.onLoad = repaint;
					this.mon = layer;
					this.monp = null;
					repaint();
				}), [], kitFileUrl("city/landmarks.mjs")).catch((e) => {
					this.monFail = true;
					console.warn("city-landmarks: 기념물 못 받음 —", e);
				});
			}
			return;
		}
		const MT = this.monMT ??= /* @__PURE__ */ new Float32Array(16);
		for (let i = 0; i < 16; i++) MT[i] = matrix[i];
		for (let r = 0; r < 4; r++) MT[12 + r] = matrix[r] * MERC_ORIGIN.x + matrix[4 + r] * MERC_ORIGIN.y + matrix[12 + r];
		const az = (sun?.azimuth ?? 225) * Math.PI / 180, el = Math.max(sun?.elevation ?? 42, 12) * Math.PI / 180;
		this.mon.render(gl, MT, {
			light: [
				Math.sin(az) * Math.cos(el),
				-Math.cos(az) * Math.cos(el),
				Math.sin(el)
			],
			lit,
			dark,
			zoom,
			phone,
			center,
			bounds
		});
		gl.bindVertexArray(null);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	}
	_render(gl, matrix, { zoom = 15, dark = false, look = "tower", sun = null, lit = [.64, .36], phone = false }) {
		const wood = look === "wood-tower";
		if (zoom < 11) return;
		const MT = this.MT;
		for (let i = 0; i < 16; i++) MT[i] = matrix[i];
		for (let r = 0; r < 4; r++) MT[12 + r] = matrix[r] * MERC_ORIGIN.x + matrix[4 + r] * MERC_ORIGIN.y + matrix[12 + r];
		const az = (sun?.azimuth ?? 225) * Math.PI / 180, el = Math.max(sun?.elevation ?? 42, 12) * Math.PI / 180, C = LOOK$1[dark ? "dark" : "light"];
		if (this.look !== shaderLook()) {
			gl.deleteProgram(this.p);
			this.program(gl);
		}
		const u = this.u;
		gl.useProgram(this.p);
		gl.uniformMatrix4fv(u.u_matrix, false, MT);
		gl.uniform1f(u.u_mu, MU);
		gl.uniform3f(u.u_light, Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el));
		gl.uniform2fv(u.u_lit, lit);
		gl.uniform1f(u.u_night, dark ? 1 : 0);
		gl.uniform1f(u.u_woodTower, wood ? 1 : 0);
		for (const k of [
			"glass",
			"frame",
			"seamC",
			"crownC",
			"win",
			"wood",
			"plaster",
			"giwa",
			"gold",
			"dan",
			"green",
			"blue",
			"stoneB"
		]) gl.uniform3fv(u["u_" + k], hex$1(C[k]));
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		gl.disable(gl.CULL_FACE);
		for (const it of this.items) {
			if (STUPAS.some((T) => T.replaces === it.L.id && T.looks.includes(look))) continue;
			const m = this.mesh(it, look), L = it.L;
			gl.uniform2f(u.u_at, it.x, it.y);
			gl.uniform2fv(u.u_rot, it.rot);
			gl.uniform1f(u.u_split, L.crown.splitM);
			gl.uniform1f(u.u_lattice, L.crown.latticeFromM);
			gl.uniform1f(u.u_H, L.height);
			gl.bindVertexArray(m.va);
			gl.drawArrays(gl.TRIANGLES, 0, m.n);
		}
		if (this.s3 && look !== "wood-tower") {
			this.s3.dispose();
			this.s3 = null;
			this.s3p = null;
		}
		const S0 = this.stupas.filter((it) => it.T.looks.includes(look)), use3 = !phone && !this.s3fail && S0.length > 0, three = [];
		if (use3 && !this.s3p) this.s3p = __vitePreload(() => import("./city/stupa3d.mjs").then((m) => {
			if (!this.gl) return;
			const s3 = new m.Stupa3D();
			s3.init(this.gl);
			this.s3 = s3;
			repaint();
		}), [], kitFileUrl("city/landmarks.mjs")).catch((e) => {
			this.s3fail = true;
			console.warn("city-landmarks: 3D 석탑 못 받음 —", e);
		});
		let built = false;
		const S = S0.filter((it) => {
			const mpp = 40075016.686 * Math.cos(it.lat * Math.PI / 180) / (512 * 2 ** zoom);
			it.H = Math.max(it.T.height, (it.T.minPx || 0) * mpp);
			const X = it.x * MU, Y = it.y * MU, Z = it.H * .5 * MU, w = MT[3] * X + MT[7] * Y + MT[11] * Z + MT[15];
			if (w <= 0) return false;
			const cx = (MT[0] * X + MT[4] * Y + MT[8] * Z + MT[12]) / w, cy = (MT[1] * X + MT[5] * Y + MT[9] * Z + MT[13]) / w;
			if (Math.abs(cx) > 2.5 || Math.abs(cy) > 2.5) return false;
			if (!use3 || !this.s3) return true;
			if (!this.s3.has(it.T.kind)) {
				if (!built) {
					built = true;
					try {
						this.s3.build(it.T.kind);
					} catch (e) {
						this.s3fail = true;
						console.warn("city-landmarks: 3D 석탑 짓기 실패 —", e);
					}
				}
				return true;
			}
			three.push(it);
			return false;
		});
		if (built) repaint();
		if (S.length) {
			const v = this.uS;
			gl.useProgram(this.pS);
			gl.uniformMatrix4fv(v.u_matrix, false, MT);
			gl.uniform1f(v.u_mu, MU);
			gl.uniform3f(v.u_light, Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el));
			gl.uniform2fv(v.u_lit, lit);
			gl.uniform1f(v.u_night, dark ? 1 : 0);
			for (const it of S) {
				if (!it.mesh) {
					const B = buildStupa(it.T.kind), va = gl.createVertexArray(), b = gl.createBuffer();
					gl.bindVertexArray(va);
					gl.bindBuffer(gl.ARRAY_BUFFER, b);
					gl.bufferData(gl.ARRAY_BUFFER, B.data, gl.STATIC_DRAW);
					for (const [loc, n, off] of [
						[
							0,
							3,
							0
						],
						[
							1,
							3,
							3
						],
						[
							2,
							1,
							6
						],
						[
							3,
							3,
							7
						]
					]) {
						gl.enableVertexAttribArray(loc);
						gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 40, off * 4);
					}
					gl.bindVertexArray(null);
					it.mesh = {
						va,
						b,
						n: B.data.length / 10,
						h: B.height
					};
				}
				gl.uniform1f(v.u_scale, it.H / it.mesh.h);
				gl.uniform1f(v.u_wmul, it.T.widthMul || 1);
				gl.uniform1f(v.u_relief, it.T.kind === "wongaksa" ? 1 : 0);
				gl.uniform1f(v.u_H0, it.mesh.h);
				gl.uniform2f(v.u_at, it.x, it.y);
				gl.uniform2fv(v.u_rot, it.rot);
				gl.uniform3fv(v.u_stone, hex$1(STONE[it.T.kind][dark ? "dark" : "light"]));
				gl.bindVertexArray(it.mesh.va);
				gl.drawArrays(gl.TRIANGLES, 0, it.mesh.n);
			}
		}
		if (three.length) {
			const items = three.map((it) => {
				const m = this.s3.models[it.T.kind], k = it.H / m.userData.height, w = it.T.widthMul || 1, c = it.rot[0], s = it.rot[1];
				const L = [
					c * w * k * MU,
					-s * w * k * MU,
					0,
					0,
					0,
					0,
					k * MU,
					0,
					s * w * k * MU,
					c * w * k * MU,
					0,
					0,
					it.x * MU,
					it.y * MU,
					0,
					1
				];
				return {
					kind: it.T.kind,
					M: mul4(MT, L)
				};
			});
			this.s3.render(gl, items, {
				light: [
					Math.sin(az) * Math.cos(el),
					Math.sin(el),
					-Math.cos(az) * Math.cos(el)
				],
				lit,
				dark
			});
			gl.enable(gl.DEPTH_TEST);
			gl.depthFunc(gl.LEQUAL);
			gl.depthMask(true);
			gl.disable(gl.CULL_FACE);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
			gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
		}
		gl.bindVertexArray(null);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	}
};
var repaint = () => globalThis.__subwayWebGL?.map?.triggerRepaint?.();
function mul4(a, b) {
	const o = /* @__PURE__ */ new Float32Array(16);
	for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
		let v = 0;
		for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k];
		o[c * 4 + r] = v;
	}
	return o;
}
// dist/web/modes/joseon/turtle_ship.mjs
var turtle_ship_exports = /* @__PURE__ */ __exportAll({
	FLAG: () => FLAG,
	POLE: () => POLE,
	TurtleShips: () => TurtleShips,
	buildBoat: () => buildBoat,
	buildFlag: () => buildFlag,
	buildShip: () => buildShip,
	default: () => TurtleShips,
	gunwale: () => gunwale,
	hullHalf: () => hullHalf,
	lineLabel: () => lineLabel
});
var SUN$4 = ((v) => {
	const l = Math.hypot(...v);
	return v.map((c) => c / l);
})([
	-.3,
	.46,
	.84
]);
var LOD_MID$1 = 9;
var LOD_HI$1 = 20;
var INST$4 = 20;
var fnv1a$3 = (s) => {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	return h >>> 0;
};
var norm$3 = (a) => {
	const l = Math.hypot(a[0], a[1], a[2]) || 1;
	return [
		a[0] / l,
		a[1] / l,
		a[2] / l
	];
};
var P_FLAT$1 = 0;
var P_HULL = 1;
var P_SHELL = 2;
var P_LINE$1 = 3;
var P_HEAD$1 = 4;
var P_BOW = 5;
var P_FLAG = 6;
var P_OAR = 7;
var P_DECK = 8;
var P_OPEN = 9;
var S_WOOD = 0;
var S_WOOD_DARK = 1;
var S_SHELL = 2;
var S_SHELL_EDGE = 3;
var S_SPIKE = 4;
var S_RED$1 = 5;
var S_GOLD = 6;
var S_WHITE = 7;
var S_INK = 8;
var S_OAR = 9;
var S_LAMP = 10;
var S_HEAD = 11;
var S_DECK$1 = 12;
var S_PATH = 13;
var PAL$1 = 14;
var POLE = {
	turtle: {
		t: .035,
		z: .37,
		h: 1.4
	},
	boat: {
		t: .07,
		z: .36,
		h: 1.35
	}
};
var FLAG = {
	w: 1,
	h: .65,
	flame: .07,
	n: [6, 3],
	nSmall: [3, 2],
	minPx: 22,
	maxScale: 1.6,
	amp: [.07, .02],
	droop: .04,
	period: 2.4
};
var LABELS = {
	"GTX-A": "A",
	"경강선": "경강",
	"경의중앙선": "경의",
	"경춘선": "경춘",
	"공항철도": "공항",
	"김포골드라인": "김포",
	"서해선": "서해",
	"수인분당선": "수인",
	"신림선": "신림",
	"신분당선": "신분",
	"에버라인선": "에버",
	"우이신설선": "우이",
	"의정부선": "의정",
	"인천1호선": "인1",
	"인천2호선": "인2"
};
var lineLabel = (line) => {
	const m = /^(\d+)호선$/.exec(line || "");
	return m ? m[1] : LABELS[line] || String(line || "").replace(/선$/, "").slice(0, 2);
};
var hullHalf = (t) => Math.max(.2, .5 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * t - 1), 3)), .38));
var gunwale = (t) => .3 + .1 * Math.pow(Math.abs(2 * t - 1), 2);
var SHELL_T = [.07, .93];
var shellRise = (t) => {
	const u = (t - SHELL_T[0]) / (SHELL_T[1] - SHELL_T[0]);
	return .42 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * u - 1), 4)), .5);
};
var OAR_PIVOT = {
	y: .45,
	z: .17
};
var Mesh$2 = class {
	constructor() {
		this.d = [];
		this.n = 0;
	}
	v(x, p, n, part, slot) {
		this.d.push(x, p[0], p[1], p[2], n[0], n[1], n[2], part, slot);
		this.n++;
	}
	tri(a, b, c, o) {
		const P = (q) => [
			q[0] * 4 + q[1][0],
			q[1][1],
			q[1][2]
		], A = P(a), B = P(b), C = P(c);
		const u = [
			B[0] - A[0],
			B[1] - A[1],
			B[2] - A[2]
		], w = [
			C[0] - A[0],
			C[1] - A[1],
			C[2] - A[2]
		];
		let n = norm$3([
			u[1] * w[2] - u[2] * w[1],
			u[2] * w[0] - u[0] * w[2],
			u[0] * w[1] - u[1] * w[0]
		]);
		if (o.out) {
			const c = [
				A[0] - o.out[0],
				A[1] - o.out[1],
				A[2] - o.out[2]
			];
			if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] < 0) n = n.map((v) => -v);
		}
		for (const q of [
			a,
			b,
			c
		]) this.v(q[0], q[1], n, o.part, o.slot);
	}
	quad(a, b, c, d, o) {
		this.tri(a, b, c, o);
		this.tri(a, c, d, o);
	}
	box(x, c, h, o) {
		const V = (i, j, k) => [x, [
			c[0] + i * h[0],
			c[1] + j * h[1],
			c[2] + k * h[2]
		]], q = (a, b, cc, d, n) => {
			for (const p of [
				a,
				b,
				cc,
				a,
				cc,
				d
			]) this.v(p[0], p[1], n, o.part, o.slot);
		};
		q(V(1, -1, -1), V(1, 1, -1), V(1, 1, 1), V(1, -1, 1), [
			1,
			0,
			0
		]);
		q(V(-1, 1, -1), V(-1, -1, -1), V(-1, -1, 1), V(-1, 1, 1), [
			-1,
			0,
			0
		]);
		q(V(-1, 1, -1), V(1, 1, -1), V(1, 1, 1), V(-1, 1, 1), [
			0,
			1,
			0
		]);
		q(V(1, -1, -1), V(-1, -1, -1), V(-1, -1, 1), V(1, -1, 1), [
			0,
			-1,
			0
		]);
		q(V(-1, -1, 1), V(1, -1, 1), V(1, 1, 1), V(-1, 1, 1), [
			0,
			0,
			1
		]);
		if (o.bottom) q(V(-1, 1, -1), V(1, 1, -1), V(1, -1, -1), V(-1, -1, -1), [
			0,
			0,
			-1
		]);
	}
	buffer() {
		return new Float32Array(this.d);
	}
};
function hull(M, rings, face = true) {
	const side = {
		part: P_HULL,
		slot: S_WOOD
	}, z0 = -.06, ts = Array.from({ length: rings + 1 }, (_, i) => i / rings);
	for (let i = 0; i < rings; i++) {
		const a = ts[i], b = ts[i + 1];
		for (const s of [-1, 1]) M.quad([a, [
			0,
			s * hullHalf(a) * .84,
			z0
		]], [b, [
			0,
			s * hullHalf(b) * .84,
			z0
		]], [b, [
			0,
			s * hullHalf(b),
			gunwale(b)
		]], [a, [
			0,
			s * hullHalf(a),
			gunwale(a)
		]], {
			...side,
			out: [
				a * 4,
				0,
				.1
			]
		});
	}
	const end = (t, part, slot, dir) => {
		const h = hullHalf(t), g = gunwale(t);
		M.quad([t, [
			0,
			-h * .84,
			z0
		]], [t, [
			0,
			h * .84,
			z0
		]], [t, [
			0,
			h,
			g
		]], [t, [
			0,
			-h,
			g
		]], {
			part,
			slot,
			out: [
				(t - dir * .1) * 4,
				0,
				.1
			]
		});
	};
	end(1, face ? P_BOW : P_HULL, face ? S_RED$1 : S_WOOD_DARK, 1);
	end(0, P_HULL, S_WOOD_DARK, -1);
	if (!face) return;
	const deck = {
		part: P_DECK,
		slot: S_WOOD_DARK
	};
	for (const [t0, t1] of [[0, SHELL_T[0]], [SHELL_T[1], 1]]) {
		const n = 2;
		for (let i = 0; i < n; i++) {
			const a = t0 + (t1 - t0) * i / n, b = t0 + (t1 - t0) * (i + 1) / n;
			M.quad([a, [
				0,
				-hullHalf(a),
				gunwale(a)
			]], [b, [
				0,
				-hullHalf(b),
				gunwale(b)
			]], [b, [
				0,
				hullHalf(b),
				gunwale(b)
			]], [a, [
				0,
				hullHalf(a),
				gunwale(a)
			]], {
				...deck,
				out: [
					0,
					0,
					-5
				]
			});
		}
	}
}
function shell(M, rings, arcs) {
	const o = {
		part: P_SHELL,
		slot: S_SHELL
	}, ridge = {
		part: P_LINE$1,
		slot: S_SHELL_EDGE
	};
	const at = (t, k) => {
		const h = hullHalf(t) * .97, g = gunwale(t), th = Math.PI * k / arcs, r = shellRise(t);
		return [t, [
			0,
			-Math.cos(th) * h,
			g + Math.pow(Math.sin(th), .7) * r
		]];
	};
	for (let i = 0; i < rings; i++) {
		const a = SHELL_T[0] + (SHELL_T[1] - SHELL_T[0]) * i / rings, b = SHELL_T[0] + (SHELL_T[1] - SHELL_T[0]) * (i + 1) / rings;
		for (let k = 0; k < arcs; k++) M.quad(at(a, k), at(b, k), at(b, k + 1), at(a, k + 1), {
			...o,
			out: [
				(a + b) * 2,
				0,
				-2
			]
		});
		const m = (a + b) / 2, rr = shellRise(m) + gunwale(m) + .012, w = .045;
		M.quad([a, [
			0,
			-.045,
			shellRise(a) + gunwale(a) + .012
		]], [b, [
			0,
			-.045,
			shellRise(b) + gunwale(b) + .012
		]], [b, [
			0,
			w,
			shellRise(b) + gunwale(b) + .012
		]], [a, [
			0,
			w,
			shellRise(a) + gunwale(a) + .012
		]], {
			...ridge,
			out: [
				m * 4,
				0,
				rr - 5
			]
		});
	}
}
function spikes(M, rows, arcs) {
	const o = {
		part: P_FLAT$1,
		slot: S_SPIKE
	}, dk = {
		part: P_FLAT$1,
		slot: S_SHELL_EDGE
	}, b = .0175, hgt = .095;
	for (let i = 0; i < rows; i++) {
		const t = SHELL_T[0] + (SHELL_T[1] - SHELL_T[0]) * (i + .5) / rows;
		if (Math.abs(t - .5) < .045) continue;
		const h = hullHalf(t) * .97, g = gunwale(t), r = shellRise(t);
		for (let k = 1; k < arcs; k++) {
			const th = Math.PI * k / arcs;
			if (Math.abs(th - Math.PI / 2) < .2) continue;
			const y = -Math.cos(th) * h, z = g + Math.pow(Math.sin(th), .7) * r;
			let ny = -Math.cos(th) / Math.max(h, .1), nz = Math.sin(th) / Math.max(r, .1);
			const l = Math.hypot(ny, nz);
			ny /= l;
			nz /= l;
			const ty = nz, tz = -ny, A = [t, [
				0,
				y + ny * hgt,
				z + nz * hgt
			]], out = [
				t * 4,
				y - ny * .2,
				z - nz * .2
			];
			const C = [
				[-.0175, -.0175],
				[b, -.0175],
				[b, b],
				[-.0175, b]
			].map(([dx, dt]) => [t, [
				dx,
				y + ty * dt,
				z + tz * dt
			]]);
			for (let q = 0; q < 4; q++) M.tri(C[q], C[(q + 1) % 4], A, {
				...q % 2 ? dk : o,
				out
			});
		}
	}
}
function dragon(M, lod) {
	const head = {
		part: P_HEAD$1,
		slot: S_HEAD,
		bottom: true
	}, gold = {
		part: P_FLAT$1,
		slot: S_GOLD,
		bottom: true
	}, white = {
		part: P_FLAT$1,
		slot: S_WHITE
	}, ink = {
		part: P_FLAT$1,
		slot: S_INK
	};
	M.box(1, [
		.12,
		0,
		.44
	], [
		.16,
		.17,
		.13
	], head);
	M.box(1, [
		.36,
		0,
		.58
	], [
		.14,
		.19,
		.14
	], head);
	M.box(1, [
		.76,
		0,
		.78
	], [
		.34,
		.3,
		.14
	], head);
	M.box(1, [
		1.06,
		0,
		.74
	], [
		.1,
		.24,
		.1
	], head);
	M.box(1, [
		.86,
		0,
		.4
	], [
		.28,
		.24,
		.055
	], {
		...head,
		slot: S_RED$1
	});
	M.box(1, [
		.88,
		0,
		.55
	], [
		.24,
		.22,
		.09
	], ink);
	for (const sd of [-1, 1]) {
		M.box(1, [
			.5,
			sd * .16,
			1.02
		], [
			.05,
			.045,
			.16
		], gold);
		M.box(1, [
			.66,
			sd * .302,
			.86
		], [
			.11,
			.014,
			.085
		], white);
		if (lod > 1) M.box(1, [
			.7,
			sd * .318,
			.86
		], [
			.045,
			.006,
			.045
		], ink);
		for (const k of [0, 1]) M.box(1, [
			1.1 - k * .12,
			sd * .17,
			.62
		], [
			.03,
			.03,
			.035
		], white);
	}
	M.box(1, [
		.66,
		0,
		.935
	], [
		.26,
		.2,
		.012
	], gold);
}
function buildFlag() {
	const M = new Mesh$2();
	M.box(0, [
		0,
		0,
		.5
	], [
		.028,
		.028,
		.5
	], {
		part: P_FLAT$1,
		slot: S_WOOD_DARK
	});
	M.box(0, [
		0,
		0,
		.955
	], [
		.06,
		.06,
		.045
	], {
		part: P_FLAT$1,
		slot: S_RED$1
	});
	M.box(0, [
		0,
		0,
		1.06
	], [
		.022,
		.022,
		.06
	], {
		part: P_FLAT$1,
		slot: S_GOLD
	});
	const nu = 12, nv = 4, q = (u, v) => M.v(0, [
		u,
		v,
		0
	], [
		0,
		1,
		0
	], P_FLAG, 0);
	for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
		const u0 = i / nu, u1 = (i + 1) / nu, v0 = j / nv, v1 = (j + 1) / nv;
		q(u0, v0);
		q(u1, v0);
		q(u1, v1);
		q(u0, v0);
		q(u1, v1);
		q(u0, v1);
	}
	return M.buffer();
}
function openDeck(M, lod) {
	const o = {
		part: P_OPEN,
		slot: S_DECK$1
	}, n = 6, t0 = .05;
	for (let i = 0; i < n; i++) {
		const a = t0 + .8999999999999999 * i / n, b = t0 + .8999999999999999 * (i + 1) / n, za = gunwale(a) - .07, zb = gunwale(b) - .07;
		M.quad([a, [
			0,
			-hullHalf(a) * .93,
			za
		]], [b, [
			0,
			-hullHalf(b) * .93,
			zb
		]], [b, [
			0,
			hullHalf(b) * .93,
			zb
		]], [a, [
			0,
			hullHalf(a) * .93,
			za
		]], {
			...o,
			out: [
				0,
				0,
				-5
			]
		});
	}
	if (lod) for (const t of [.33, .62]) M.box(t, [
		0,
		0,
		gunwale(t) - .03
	], [
		.035,
		hullHalf(t) * .9,
		.018
	], {
		part: P_FLAT$1,
		slot: S_WOOD_DARK
	});
}
function oars(M, n) {
	const o = {
		part: P_OAR,
		slot: S_OAR
	};
	for (let i = 0; i < n; i++) {
		const t = .24 + .52 * (i + .5) / n;
		for (const s of [-1, 1]) {
			const y0 = s * OAR_PIVOT.y, y1 = s * (OAR_PIVOT.y + .22), z0 = OAR_PIVOT.z, z1 = -.03, w = .022;
			M.quad([t, [
				-.022,
				y0,
				z0
			]], [t, [
				w,
				y0,
				z0
			]], [t, [
				w,
				y1,
				z1
			]], [t, [
				-.022,
				y1,
				z1
			]], {
				...o,
				out: [
					t * 4,
					0,
					-5
				]
			});
			M.quad([t, [
				-.0484,
				y1 - s * .09,
				-.0049999999999999975
			]], [t, [
				w * 2.2,
				y1 - s * .09,
				-.0049999999999999975
			]], [t, [
				w * 2.2,
				y1,
				z1
			]], [t, [
				-.0484,
				y1,
				z1
			]], {
				...o,
				out: [
					t * 4,
					0,
					-5
				]
			});
		}
	}
}
function buildShip(lod) {
	const M = new Mesh$2();
	hull(M, lod ? 12 : 6);
	shell(M, lod ? 10 : 5, lod > 1 ? 8 : lod ? 6 : 4);
	dragon(M, lod);
	if (lod) spikes(M, lod > 1 ? 15 : 9, lod > 1 ? 9 : 6);
	if (lod) oars(M, lod > 1 ? 8 : 5);
	return M.buffer();
}
function buildBoat(lod) {
	const M = new Mesh$2();
	hull(M, lod ? 10 : 6, false);
	openDeck(M, lod);
	if (lod) oars(M, lod > 1 ? 6 : 4);
	return M.buffer();
}
var VS$8 = `#version 300 es
precision highp float;
in float a_x;in vec3 a_p;in vec3 a_n;in float a_part;in float a_slot;
in vec3 i_o;in vec3 i_F;in vec3 i_R;in vec3 i_U;in vec2 i_LW;in vec3 i_rgb;in float i_flag;in float i_seed;in float i_label;
uniform mat4 u_matrix;uniform float u_unit,u_time,u_flagPass;
uniform vec3 u_pole[2];uniform vec4 u_flag,u_fl,u_fl2;   // 깃대 (t, 뿌리 z, 길이) 거북선 · 일반 배; 깃발 FLAG: (폭, 높이, 키움 상한, 천 높이 목표 px), (화염각, 주기, 끝 · 가운데 진폭), (처짐)
out vec3 v_loc;out vec3 v_n;out float v_fold;flat out vec3 v_rgb;flat out float v_part;flat out float v_slot;flat out vec2 v_LW;flat out float v_seed;flat out float v_label;
void main(){
  float L=i_LW.x,W=i_LW.y;vec3 p=a_p;vec3 nn=a_n;float x=a_x*L;
  bool moving=mod(floor(i_flag/4.),2.)>.5;
  v_rgb=i_rgb;v_part=a_part;v_slot=a_slot;v_LW=i_LW;v_seed=i_seed;v_label=i_label;v_fold=0.;
  if(u_flagPass>.5){   // 깃대 · 깃발: 배 종류의 깃대 자리에
    int kind=int(mod(floor(i_flag/64.),2.)+.5);vec3 po=u_pole[kind];
    float sf=clamp(u_flag.w/(u_flag.y*W),1.,u_flag.z),top=po.y+po.z*sf;   // 작을 때 깃발 · 깃대를 함께 키운다(천 높이 목표 px, 상한)
    if(a_part==${P_FLAG}.){   // 천: 깃대 꼭대기에 한 변, 배 뒤쪽으로 날리고 끝으로 갈수록 크게 펄럭 · 처짐 (가운데 번호 쪽은 거의 가만히)
      float fl=u_fl.x,X=p.x*(u_flag.x+fl),Y=p.y*(u_flag.y+2.*fl)-fl,ph=u_time*6.2832/u_fl.y+i_seed*20.,k=7.5,mv=moving?1.:.6;
      float amp=(u_fl.z*smoothstep(.5,1.,p.x)+u_fl.w*p.x)*mv,off=sin(X*k-ph)*amp,dOff=cos(X*k-ph)*k*amp,sag=u_fl2.x*p.x*p.x;
      vec3 loc=vec3(po.x*L-X*W*sf,off*W*sf,(top-.06-(Y+sag)*sf)*W);
      gl_Position=u_matrix*vec4(i_o+(i_F*loc.x+i_R*loc.y+i_U*loc.z)*u_unit,1.);
      vec2 tn=normalize(vec2(-dOff,-1.));v_n=i_F*tn.x+i_R*tn.y;
      v_fold=cos(X*k-ph)*smoothstep(.15,.7,p.x);   // 천의 접힘: 물결 골은 어둡고 마루는 밝게(Codex: 판처럼 보이지 않게)
      v_loc=vec3(X,Y,u_flag.y*W*sf);return;   // (z: 천 높이 px — 작으면 화염각을 줄인다)
    }
    vec3 loc=vec3(po.x*L+p.x*W*sf,p.y*W*sf,(po.y+p.z*po.z*sf)*W);
    gl_Position=u_matrix*vec4(i_o+(i_F*loc.x+i_R*loc.y+i_U*loc.z)*u_unit,1.);
    v_loc=vec3(po.x,p.y,po.y+p.z*po.z);v_n=i_F*nn.x+i_R*nn.y+i_U*nn.z;return;
  }
  if(a_part==${P_OAR}.){   // 노: 걸린 자리 둘레로 앞뒤로 젓고, 돌아올 때 물에서 든다(배가 멈춰 있으면 가만히)
    float s=sign(p.y),ph=u_time*2.6+i_seed*6.283,sw=moving?sin(ph)*.42:0.,lift=moving?max(0.,cos(ph))*.07:0.;
    vec2 d=vec2(p.x,p.y-s*${OAR_PIVOT.y});float c=cos(sw*s),sn=sin(sw*s);
    d=vec2(c*d.x-sn*d.y,sn*d.x+c*d.y);p.x=d.x;p.y=d.y+s*${OAR_PIVOT.y};p.z+=lift*abs(d.y)/.22;
  }
  vec3 loc=vec3(x+p.x*W,p.y*W,p.z*W);
  vec3 w=i_o+(i_F*loc.x+i_R*loc.y+i_U*loc.z)*u_unit;
  gl_Position=u_matrix*vec4(w,1.);
  v_loc=vec3(a_x,p.y,p.z);v_n=i_F*nn.x+i_R*nn.y+i_U*nn.z;
}`;
var FS$6 = `#version 300 es
precision highp float;
in vec3 v_loc;in vec3 v_n;in float v_fold;flat in vec3 v_rgb;flat in float v_part;flat in float v_slot;flat in vec2 v_LW;flat in float v_seed;flat in float v_label;
uniform float u_alpha,u_amb,u_dif,u_dark,u_rows;uniform vec3 u_pal[${PAL$1}];uniform vec3 u_light;uniform sampler2D u_atlas;uniform vec4 u_fl,u_fn;
out vec4 o;
float ink(float d){float a=max(.02,fwidth(d)*.7);return 1.-smoothstep(-a,a,d);}
void main(){
  int part=int(v_part+.5);float L=v_LW.x,W=v_LW.y,ax=v_loc.x*L/W;   // ax: 고물에서 앞으로, W 단위
  vec3 col=u_pal[int(v_slot+.5)];float glow=0.;
  float detail=smoothstep(7.,16.,W);
  if(part==${P_FLAG}){   // 천: 노선 색 바탕, 가운데 흰 번호, 위 · 아래 · 끝 세 변에 불꽃 모양 테(화염각: 짙은 적색, 붉은 노선이면 금색)
    float fw=u_fl.x,X=v_loc.x,Y=v_loc.y,FW=${FLAG.w.toFixed(3)},FH=${FLAG.h.toFixed(3)};bool small=v_loc.z<24.;
    float n=small?u_fn.z:u_fn.x,ne=small?u_fn.w:u_fn.y;
    bool field=X<=FW&&Y>=0.&&Y<=FH;
    if(!field){   // 화염각: 혀마다 가운데가 길고 끝이 뾰족
      float d,h;
      if(X>FW&&Y>=0.&&Y<=FH){float t=fract(Y/FH*ne);h=fw*(1.-abs(2.*t-1.));d=X-FW;}   // (Codex 2차: 가늘고 고른 세모 혀)
      else if(X<=FW){float t=fract(X/FW*n);h=fw*(1.-abs(2.*t-1.));d=Y<0.?-Y:Y-FH;}
      else discard;
      if(d>h)discard;
      vec3 fc=(v_rgb.r>.55&&v_rgb.g<.45)?u_pal[${S_GOLD}]:u_pal[${S_RED$1}]*.78;
      float nl=length(v_n),dd=nl>1e-6?abs(dot(v_n/nl,u_light)):0.;o=vec4(fc*(u_amb+u_dif*dd)*(1.+.14*v_fold),1.)*u_alpha;return;
    }
    vec2 uv=vec2(X/FW,Y/FH);if(gl_FrontFacing)uv.x=1.-uv.x;   // 어느 면에서 봐도 번호가 바로 읽히게(천은 깃대에서 배 뒤쪽으로 날린다: 앞면에서는 좌우를 뒤집어 읽는다)
    vec4 t=texture(u_atlas,vec2(uv.x,(v_label+uv.y)/u_rows));
    vec3 c=mix(v_rgb,t.rgb,t.a);float nl=length(v_n),dd=nl>1e-6?abs(dot(v_n/nl,u_light)):0.;
    o=vec4(c*(u_amb+.08+u_dif*dd)*(1.+.14*v_fold),1.)*u_alpha;return;
  }
  if(part==${P_HULL}){   // 몸통: 널판 줄, 뱃전 위 짙은 테, 그 밑 노선 색 띠, 그 밑 총통 구멍(거북선만: 일반 배는 slot 이 어두운 나무)
    float z=v_loc.z,g=.3+.1*pow(abs(2.*v_loc.x-1.),2.);
    col=mix(col,u_pal[${S_WOOD_DARK}],ink(abs(fract(z/.075)-.5)*.075-.006)*.55*detail);
    col=mix(col,u_pal[${S_WOOD_DARK}]*.8,ink(g-.028-z));
    col=mix(col,v_rgb,ink(abs(z-(g-.065))-.034));
    if(int(v_slot+.5)==${S_WOOD}){float cell=fract(ax/.36)-.5,port=ink(max(abs(cell)*.36-.045,abs(z-.17)-.035))*step(.12,v_loc.x)*step(v_loc.x,.88);
      col=mix(col,mix(u_pal[${S_INK}],u_pal[${S_LAMP}],u_dark),port*detail);glow=port*detail*u_dark;}
  }else if(part==${P_SHELL}){   // 등딱지: 육각 철갑, 이음마다 쇠못(가까이서), 가운데 가로 길(밝게; 세로 길은 용마루)
    vec2 q=vec2(ax,v_loc.y*1.15+v_loc.z*.6)/.16;
    vec2 r=vec2(1.,1.732),h=r*.5,a=mod(q,r)-h,b=mod(q-h,r)-h,gv=dot(a,a)<dot(b,b)?a:b;
    float e=max(abs(gv.x)*.866+abs(gv.y)*.5,abs(gv.y));   // 육각 칸 안에서 가장자리까지
    col=mix(col,u_pal[${S_SHELL_EDGE}],ink(.47-e)*.85*detail);
    col=mix(col,u_pal[${S_SPIKE}],ink(length(gv)-.13)*detail*smoothstep(12.,22.,W));
    col=mix(col,u_pal[${S_PATH}],ink(abs(ax-L/W*.5)-.045));
  }else if(part==${P_LINE$1})col=u_pal[${S_PATH}];   // 용마루(세로 길): 가로 길과 같은 밝은 길 — 노선은 깃발이 알린다(2026-10-10 행님)
  else if(part==${P_OPEN}){col=mix(col,u_pal[${S_WOOD_DARK}],ink(abs(fract(v_loc.y/.21+.5)-.5)*.21-.007)*.6*detail);}   // 일반 배 갑판: 앞뒤로 가는 널판 줄
  else if(part==${P_BOW}){   // 이물판의 귀면: 붉은 얼굴에 흰 눈 · 이빨
    vec2 f=vec2(v_loc.y,v_loc.z-.17);
    col=mix(col,u_pal[${S_WHITE}],ink(length(vec2(abs(f.x)-.08,f.y-.05))-.035)*detail);
    col=mix(col,u_pal[${S_INK}],ink(length(vec2(abs(f.x)-.08,f.y-.05))-.015)*detail);
    col=mix(col,u_pal[${S_WHITE}],ink(max(abs(f.x)-.1,abs(f.y+.05)-.018))*ink(abs(fract(f.x/.04)-.5)*.04-.012)*detail);
  }
  float nl=length(v_n),d=nl>1e-6?abs(dot(v_n/nl,u_light)):0.;
  col*=u_amb+u_dif*d;col=mix(col,u_pal[${S_LAMP}],glow*.8);
  o=vec4(col,1.)*u_alpha;
}`;
var DEFAULT_STYLE$1 = {
	wood: "#5A3E2B",
	woodDark: "#3B2A1E",
	shell: "#3E4A3B",
	shellEdge: "#263027",
	spike: "#C9C3B0",
	red: "#B23A2A",
	gold: "#D9A43A",
	white: "#F2EBDC",
	ink: "#17120E",
	oar: "#8A6A4A",
	lamp: "#FFC874",
	head: "#8A3324",
	deck: "#B08A5E",
	path: "#A99C7C"
};
var ATLAS = {
	w: 128,
	h: 64,
	rows: 32
};
var TurtleShips = class TurtleShips {
	static last = null;
	constructor(style) {
		const S = {
			...DEFAULT_STYLE$1,
			...style || {}
		};
		this.pal = new Float32Array(PAL$1 * 3);
		[
			S.wood,
			S.woodDark,
			S.shell,
			S.shellEdge,
			S.spike,
			S.red,
			S.gold,
			S.white,
			S.ink,
			S.oar,
			S.lamp,
			S.head,
			S.deck,
			S.path
		].forEach((h, i) => this.pal.set(hexRGB(h), i * 3));
		this.lists = {
			turtle: {
				inst: new Float32Array(INST$4 * 64),
				n: 0
			},
			boat: {
				inst: new Float32Array(INST$4 * 256),
				n: 0
			},
			flag: {
				inst: new Float32Array(INST$4 * 64),
				n: 0
			}
		};
		this.M = /* @__PURE__ */ new Float32Array(16);
		this.seeds = /* @__PURE__ */ new Map();
		this.rows = /* @__PURE__ */ new Map();
		this.atlasDirty = true;
	}
	init(gl) {
		if (this.p) return;
		this.p = compile(gl, VS$8, FS$6);
		const inst = [
			"i_o",
			"i_F",
			"i_R",
			"i_U",
			"i_LW",
			"i_rgb",
			"i_flag",
			"i_seed",
			"i_label"
		];
		this.attr = Object.fromEntries([
			"a_x",
			"a_p",
			"a_n",
			"a_part",
			"a_slot",
			...inst
		].map((n) => [n, gl.getAttribLocation(this.p, n)]));
		this.uni = Object.fromEntries([
			"u_matrix",
			"u_unit",
			"u_time",
			"u_alpha",
			"u_amb",
			"u_dif",
			"u_dark",
			"u_pal",
			"u_light",
			"u_flagPass",
			"u_pole",
			"u_flag",
			"u_fl",
			"u_fl2",
			"u_fn",
			"u_rows",
			"u_atlas"
		].map((n) => [n, gl.getUniformLocation(this.p, n)]));
		this.meshes = /* @__PURE__ */ new Map();
		const A = this.attr, ptrs = [
			[
				A.a_x,
				1,
				0
			],
			[
				A.a_p,
				3,
				4
			],
			[
				A.a_n,
				3,
				16
			],
			[
				A.a_part,
				1,
				28
			],
			[
				A.a_slot,
				1,
				32
			]
		];
		const add = (key, data) => {
			const b = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, b);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
			const va = gl.createVertexArray();
			gl.bindVertexArray(va);
			gl.bindBuffer(gl.ARRAY_BUFFER, b);
			for (const [loc, size, off] of ptrs) if (loc >= 0) {
				gl.enableVertexAttribArray(loc);
				gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 36, off);
			}
			gl.bindVertexArray(null);
			this.meshes.set(key, {
				b,
				va,
				n: data.length / 9
			});
		};
		for (const lod of [
			0,
			1,
			2
		]) {
			add("turtle" + lod, buildShip(lod));
			add("boat" + lod, buildBoat(lod));
		}
		add("flag", buildFlag());
		this.ib = gl.createBuffer();
		this.cap = 0;
		this.tex = gl.createTexture();
		if (typeof document !== "undefined" && document.fonts?.load) document.fonts.load("900 44px Jua").then(() => {
			this.atlasDirty = true;
		}).catch(() => {});
	}
	labelRow(line) {
		let r = this.rows.get(line);
		if (r == null) {
			r = this.rows.size % ATLAS.rows;
			this.rows.set(line, r);
			this.atlasDirty = true;
		}
		return r;
	}
	atlas(gl) {
		if (!this.atlasDirty || typeof document === "undefined") return;
		const c = this.canvas || (this.canvas = document.createElement("canvas"));
		c.width = ATLAS.w;
		c.height = ATLAS.h * ATLAS.rows;
		const g = c.getContext("2d");
		g.clearRect(0, 0, c.width, c.height);
		g.textAlign = "center";
		g.textBaseline = "middle";
		g.lineJoin = "round";
		for (const [line, r] of this.rows) {
			const t = lineLabel(line);
			g.font = `900 ${t.length > 1 ? 38 : 48}px Jua, "Noto Sans KR", sans-serif`;
			const y = r * ATLAS.h + ATLAS.h * .54;
			g.lineWidth = 4;
			g.strokeStyle = "rgba(20,16,12,.75)";
			g.strokeText(t, ATLAS.w / 2, y);
			g.fillStyle = "#FFFFFF";
			g.fillText(t, ATLAS.w / 2, y);
		}
		gl.bindTexture(gl.TEXTURE_2D, this.tex);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		this.atlasDirty = false;
	}
	begin(ox, oy) {
		this.ox = ox;
		this.oy = oy;
		for (const l of Object.values(this.lists)) l.n = 0;
	}
	push(list, fr, L, W, rgb, flag, seed, label) {
		if ((list.n + 1) * INST$4 > list.inst.length) {
			const g = new Float32Array(list.inst.length * 2);
			g.set(list.inst);
			list.inst = g;
		}
		const d = list.inst, i = list.n * INST$4;
		d[i] = fr[0] - this.ox;
		d[i + 1] = fr[1] - this.oy;
		d[i + 2] = fr[2];
		for (let k = 0; k < 9; k++) d[i + 3 + k] = fr[3 + k];
		d[i + 12] = L;
		d[i + 13] = W;
		d[i + 14] = rgb[0];
		d[i + 15] = rgb[1];
		d[i + 16] = rgb[2];
		d[i + 17] = flag;
		d[i + 18] = seed;
		d[i + 19] = label;
		list.n++;
	}
	ship(fr, L, W, rgb, moving, key, o = {}) {
		for (let k = 0; k < 12; k++) if (!Number.isFinite(fr[k])) return;
		let s = this.seeds.get(key);
		if (s == null) {
			s = fnv1a$3(String(key)) / 4294967296;
			if (this.seeds.size > 4096) this.seeds.clear();
			this.seeds.set(key, s);
		}
		const kind = o.kind === "boat" ? "boat" : "turtle";
		this.push(this.lists[kind], fr, L, W, rgb, moving ? 4 : 0, s, 0);
		if (o.flag) this.push(this.lists.flag, fr, L, W, rgb, (moving ? 4 : 0) + (kind === "boat" ? 64 : 0), s, this.labelRow(o.line));
	}
	draw(gl, M, ox, oy, o) {
		const T = this.lists, total = T.turtle.n + T.boat.n;
		if (!total || !this.p) {
			TurtleShips.last = { n: 0 };
			return;
		}
		const MT = this.M;
		MT.set(M);
		for (let r = 0; r < 4; r++) MT[12 + r] = M[r] * ox + M[4 + r] * oy + M[12 + r];
		const at = [];
		for (const l of [T.turtle, T.boat]) for (let k = 0; k < Math.min(l.n, 40); k++) at.push([
			l.inst[k * INST$4] + ox,
			l.inst[k * INST$4 + 1] + oy,
			l.inst[k * INST$4 + 2],
			l.inst[k * INST$4 + 17] >= 4 ? 1 : 0,
			Math.atan2(l.inst[k * INST$4 + 4], l.inst[k * INST$4 + 3])
		]);
		const W0 = (T.turtle.n ? T.turtle : T.boat).inst[13];
		TurtleShips.last = {
			atlas: this.canvas || null,
			n: total,
			turtles: T.turtle.n,
			boats: T.boat.n,
			flags: T.flag.n,
			lod: W0 < LOD_MID$1 ? 0 : W0 < LOD_HI$1 ? 1 : 2,
			W: W0,
			L: (T.turtle.n ? T.turtle : T.boat).inst[12],
			zoom: o.zoom,
			at
		};
		this.atlas(gl);
		const U = this.uni;
		gl.useProgram(this.p);
		gl.uniformMatrix4fv(U.u_matrix, false, MT);
		gl.uniform1f(U.u_unit, o.unit);
		gl.uniform1f(U.u_time, o.time ?? performance.now() / 1e3);
		gl.uniform1f(U.u_amb, o.dark ? .5 : .62);
		gl.uniform1f(U.u_dif, o.dark ? .22 : .42);
		gl.uniform1f(U.u_dark, o.dark ? 1 : 0);
		gl.uniform3fv(U.u_pal, this.pal);
		gl.uniform3fv(U.u_light, SUN$4);
		gl.uniform3fv(U.u_pole, [
			POLE.turtle.t,
			POLE.turtle.z,
			POLE.turtle.h,
			POLE.boat.t,
			POLE.boat.z,
			POLE.boat.h
		]);
		gl.uniform4f(U.u_flag, FLAG.w, FLAG.h, FLAG.maxScale, FLAG.minPx);
		gl.uniform4f(U.u_fl, FLAG.flame, FLAG.period, ...FLAG.amp);
		gl.uniform4f(U.u_fl2, FLAG.droop, ...FLAG.n, 0);
		gl.uniform4f(U.u_fn, ...FLAG.n, ...FLAG.nSmall);
		gl.uniform1f(U.u_rows, ATLAS.rows);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.tex);
		gl.uniform1i(U.u_atlas, 0);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.enable(gl.DEPTH_TEST);
		const need = (T.turtle.n + T.boat.n + T.flag.n) * INST$4;
		gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
		if (this.cap < need) {
			this.cap = Math.max(need, INST$4 * 256) * 2;
			gl.bufferData(gl.ARRAY_BUFFER, this.cap * 4, gl.DYNAMIC_DRAW);
		}
		let off = 0;
		const runs = [];
		for (const [key, l] of [
			["turtle", T.turtle],
			["boat", T.boat],
			["flag", T.flag]
		]) {
			if (!l.n) continue;
			gl.bufferSubData(gl.ARRAY_BUFFER, off * 4, l.inst, 0, l.n * INST$4);
			runs.push([
				key,
				l,
				off
			]);
			off += l.n * INST$4;
		}
		const names = [
			"i_o",
			"i_F",
			"i_R",
			"i_U",
			"i_LW",
			"i_rgb",
			"i_flag",
			"i_seed",
			"i_label"
		], sizes = [
			3,
			3,
			3,
			3,
			2,
			3,
			1,
			1,
			1
		];
		for (const [key, l, base] of runs) {
			const W = l.inst[13], lod = W < LOD_MID$1 ? 0 : W < LOD_HI$1 ? 1 : 2, m = this.meshes.get(key === "flag" ? "flag" : key + lod);
			gl.bindVertexArray(m.va);
			gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
			let at2 = 0;
			names.forEach((n, k) => {
				const loc = this.attr[n];
				if (loc >= 0) {
					gl.enableVertexAttribArray(loc);
					gl.vertexAttribPointer(loc, sizes[k], gl.FLOAT, false, INST$4 * 4, base * 4 + at2 * 4);
					gl.vertexAttribDivisor(loc, 1);
				}
				at2 += sizes[k];
			});
			gl.uniform1f(U.u_flagPass, key === "flag" ? 1 : 0);
			const pass = (alpha) => {
				gl.uniform1f(U.u_alpha, alpha);
				gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, l.n);
			};
			gl.depthMask(false);
			if (o.walls && o.occlude) {
				gl.depthFunc(gl.GREATER);
				pass(o.occlude);
			}
			gl.depthFunc(gl.LEQUAL);
			gl.depthMask(true);
			pass(1);
			gl.depthMask(false);
			for (const n of names) {
				const loc = this.attr[n];
				if (loc >= 0) gl.vertexAttribDivisor(loc, 0);
			}
		}
		gl.bindVertexArray(null);
		gl.depthFunc(gl.LEQUAL);
	}
	dispose(gl) {
		if (!this.p) return;
		for (const m of this.meshes.values()) {
			gl.deleteBuffer(m.b);
			gl.deleteVertexArray(m.va);
		}
		gl.deleteBuffer(this.ib);
		gl.deleteTexture(this.tex);
		gl.deleteProgram(this.p);
		this.p = null;
	}
};
// dist/web/modes/coaster/badges.mjs
var COASTER_BADGES = [
	{
		label: "",
		lines: []
	},
	...Array.from({ length: 9 }, (_, i) => ({
		label: String(i + 1),
		lines: [String(i + 1), `${i + 1}호선`]
	})),
	{
		label: "신",
		lines: ["신분당선", "신분당"]
	},
	{
		label: "경의",
		lines: ["경의중앙선", "경의중앙"]
	},
	{
		label: "공항",
		lines: ["공항철도", "공항선"]
	},
	{
		label: "수인",
		lines: ["수인분당선", "수인분당"]
	},
	{
		label: "경춘",
		lines: ["경춘선", "경춘"]
	},
	{
		label: "우이",
		lines: ["우이신설선", "우이신설"]
	},
	{
		label: "신림",
		lines: ["신림선", "신림"]
	},
	{
		label: "김포",
		lines: ["김포골드라인", "김포골드"]
	},
	{
		label: "서해",
		lines: ["서해선", "서해"]
	},
	{
		label: "GTX\nA",
		lines: ["GTX-A", "GTXA"]
	},
	{
		label: "인1",
		lines: [
			"인천1호선",
			"인천1",
			"인천1선"
		]
	},
	{
		label: "인2",
		lines: [
			"인천2호선",
			"인천2",
			"인천2선"
		]
	},
	{
		label: "의정",
		lines: [
			"의정부선",
			"의정부",
			"의정부경전철"
		]
	},
	{
		label: "에버",
		lines: [
			"에버라인선",
			"에버라인",
			"용인",
			"용인선",
			"용인경전철"
		]
	},
	{
		label: "경강",
		lines: ["경강선", "경강"]
	}
];
var normalize = (line) => String(line ?? "").replace(/\s/g, "").toUpperCase();
var ids = new Map(COASTER_BADGES.flatMap((b, i) => b.lines.map((line) => [normalize(line), i])));
var routeBadgeId = (line) => ids.get(normalize(line)) ?? 0;
var atlas;
function routeBadgeAtlas() {
	if (atlas) return atlas;
	const canvas = document.createElement("canvas");
	canvas.width = 1024;
	canvas.height = 512;
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = "#fff";
	ctx.strokeStyle = "#152026";
	ctx.lineJoin = "round";
	ctx.textAlign = "center";
	const font = (size) => `900 ${size}px "Noto Sans CJK KR", "Noto Sans KR", "Malgun Gothic", sans-serif`;
	const text = (label, x, y, w, h) => {
		ctx.font = font(100);
		const m = ctx.measureText(label), size = 100 * Math.min(w / Math.max(1, m.width), h / Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent));
		ctx.font = font(size);
		ctx.lineWidth = Math.max(2, size * .045);
		const b = ctx.measureText(label), baseline = y + (b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2;
		ctx.strokeText(label, x, baseline);
		ctx.fillText(label, x, baseline);
	};
	COASTER_BADGES.forEach(({ label }, i) => {
		if (!label) return;
		const x = (i % 8 + .5) * 128, y = (Math.floor(i / 8) + .5) * 128;
		if (label.includes("\n")) {
			const [top, bottom] = label.split("\n");
			text(top, x, y - 34, 88, 28);
			text(bottom, x, y + 18, 84, 62);
		} else text(label, x, y, label.length === 1 ? 88 : 108, label.length === 1 ? 94 : 78);
	});
	return atlas = canvas;
}
// dist/web/modes/coaster/train.mjs
var train_exports = /* @__PURE__ */ __exportAll({
	CoasterTrain: () => CoasterTrain,
	default: () => CoasterTrain
});
var SUN$3 = ((v) => {
	const l = Math.hypot(...v);
	return v.map((c) => c / l);
})([
	-.3,
	.46,
	.84
]);
var LINE_MIX = [15.2, 16.6];
var LOD_MID = 11;
var LOD_HI = 22;
var INST$3 = 20;
var fnv1a$2 = (s) => {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	return h >>> 0;
};
var TUB0 = .16;
var TUBH = .4;
var WALL$2 = .06;
var NOSE = .62;
var FLOOR = TUB0 + .02;
var P_FLAT = 0;
var P_SIDE = 1;
var P_PLATE = 2;
var P_TAIL = 3;
var P_LINE = 4;
var P_FOOT = 5;
var P_HEAD = 6;
var P_SHIRT = 8;
var P_ARM = 9;
var P_FACE = 10;
var P_HAIR = 11;
var S_CREAM = 0;
var S_RED = 1;
var S_TEAL = 3;
var S_SEAT = 4;
var S_BAR = 5;
var S_CHASSIS = 6;
var S_WHEEL = 7;
var S_DECK = 8;
var S_SKIN = 9;
var S_SHIRT = 10;
var SHIRTS = 7;
var S_HAIR = 17;
var HAIRS = 4;
var PAL = 24;
var SKIN = [
	.97,
	.82,
	.68
];
var HAIR = [
	[
		.16,
		.12,
		.1
	],
	[
		.3,
		.2,
		.12
	],
	[
		.1,
		.1,
		.12
	],
	[
		.45,
		.3,
		.18
	]
];
var SHIRTS_RGB = [
	[
		.95,
		.38,
		.35
	],
	[
		.3,
		.58,
		.92
	],
	[
		1,
		.8,
		.2
	],
	[
		.36,
		.74,
		.48
	],
	[
		.66,
		.5,
		.88
	],
	[
		.98,
		.62,
		.32
	],
	[
		.95,
		.95,
		.96
	]
];
var V_ALL = 0;
var V_LEAD = 1;
var V_TAIL = 3;
var norm$2 = (a) => {
	const l = Math.hypot(a[0], a[1], a[2]) || 1;
	return [
		a[0] / l,
		a[1] / l,
		a[2] / l
	];
};
var Mesh$1 = class {
	constructor() {
		this.d = [];
		this.n = 0;
	}
	v(x, p, n, part, slot, vis) {
		this.d.push(x, p[0], p[1], p[2], n[0], n[1], n[2], part, slot, vis);
		this.n++;
	}
	quad(x, A, B, C, D, o, n) {
		for (const p of [
			A,
			B,
			C,
			A,
			C,
			D
		]) this.v(x, p, n, o.part, o.slot, o.vis);
	}
	slab(x0, ex0, x1, ex1, y0, y1, z0, z1, o, faces = "XxYyZz") {
		const P = (x, ex, y, z) => [x, [
			ex,
			y,
			z
		]], q = (face, a, b, c, d, n) => {
			if (!faces.includes(face)) return;
			for (const [x, p] of [
				a,
				b,
				c,
				a,
				c,
				d
			]) this.v(x, p, n, o.part, o.slot, o.vis);
		};
		const A = (y, z) => P(x0, ex0, y, z), B = (y, z) => P(x1, ex1, y, z);
		q("X", B(y0, z0), B(y1, z0), B(y1, z1), B(y0, z1), [
			1,
			0,
			0
		]);
		q("x", A(y1, z0), A(y0, z0), A(y0, z1), A(y1, z1), [
			-1,
			0,
			0
		]);
		q("Y", A(y1, z0), B(y1, z0), B(y1, z1), A(y1, z1), [
			0,
			1,
			0
		]);
		q("y", B(y0, z0), A(y0, z0), A(y0, z1), B(y0, z1), [
			0,
			-1,
			0
		]);
		q("Z", A(y0, z1), B(y0, z1), B(y1, z1), A(y1, z1), [
			0,
			0,
			1
		]);
		q("z", A(y1, z0), B(y1, z0), B(y0, z0), A(y0, z0), [
			0,
			0,
			-1
		]);
	}
	box(x, c, h, o, faces = "XxYyZz") {
		this.slab(x, c[0] - h[0], x, c[0] + h[0], c[1] - h[1], c[1] + h[1], c[2] - h[2], c[2] + h[2], o, faces);
	}
	buffer() {
		return new Float32Array(this.d);
	}
};
function nose(M, rings) {
	const prof = (t) => ({
		w: .5 * Math.sqrt(Math.max(0, 1 - t * t)) + .06 * t,
		z: TUB0 + TUBH * (1 - .55 * Math.pow(t, 1.4)),
		x: NOSE * t
	});
	const side = {
		part: P_FLAT,
		slot: S_RED,
		vis: V_LEAD
	}, plate = {
		part: P_PLATE,
		slot: S_CREAM,
		vis: V_LEAD
	};
	for (let i = 0; i < rings; i++) {
		const a = prof(i / rings), b = prof((i + 1) / rings), dx = b.x - a.x, dw = a.w - b.w, dz = a.z - b.z;
		M.quad(1, [
			a.x,
			-a.w,
			TUB0
		], [
			a.x,
			-a.w,
			a.z
		], [
			b.x,
			-b.w,
			b.z
		], [
			b.x,
			-b.w,
			TUB0
		], side, norm$2([
			dw,
			-dx,
			0
		]));
		M.quad(1, [
			a.x,
			a.w,
			TUB0
		], [
			b.x,
			b.w,
			TUB0
		], [
			b.x,
			b.w,
			b.z
		], [
			a.x,
			a.w,
			a.z
		], side, norm$2([
			dw,
			dx,
			0
		]));
		M.quad(1, [
			a.x,
			-a.w,
			a.z
		], [
			a.x,
			a.w,
			a.z
		], [
			b.x,
			b.w,
			b.z
		], [
			b.x,
			-b.w,
			b.z
		], plate, norm$2([
			dz,
			0,
			dx
		]));
	}
	const t = prof(1);
	M.quad(1, [
		t.x,
		-t.w,
		TUB0
	], [
		t.x,
		-t.w,
		t.z
	], [
		t.x,
		t.w,
		t.z
	], [
		t.x,
		t.w,
		TUB0
	], side, [
		1,
		0,
		0
	]);
}
function headboard(M) {
	const o = {
		part: P_LINE,
		slot: S_TEAL,
		vis: V_LEAD
	}, z0 = TUB0 + TUBH, z1 = z0 + .17, lean = .11, hw = .34, nb = norm$2([
		-(z1 - z0),
		0,
		-.11
	]), nf = norm$2([
		z1 - z0,
		0,
		lean
	]);
	M.quad(1, [
		-.03,
		-.34,
		z0
	], [
		-.03,
		hw,
		z0
	], [
		-.14,
		hw,
		z1
	], [
		-.14,
		-.34,
		z1
	], o, nb);
	M.quad(1, [
		0,
		hw,
		z0
	], [
		0,
		-.34,
		z0
	], [
		-.11,
		-.34,
		z1
	], [
		-.11,
		hw,
		z1
	], o, nf);
	M.quad(1, [
		-.14,
		-.34,
		z1
	], [
		-.14,
		hw,
		z1
	], [
		-.11,
		hw,
		z1
	], [
		-.11,
		-.34,
		z1
	], o, [
		0,
		0,
		1
	]);
	for (const s of [-1, 1]) M.quad(1, [
		0,
		s * hw,
		z0
	], [
		-.11,
		s * hw,
		z1
	], [
		-.14,
		s * hw,
		z1
	], [
		-.03,
		s * hw,
		z0
	], o, [
		0,
		s,
		0
	]);
}
function tailboard(M) {
	M.slab(0, -.025, 0, 0, -.46, .46, TUB0 + .04, TUB0 + TUBH + .02, {
		part: P_TAIL,
		slot: S_CREAM,
		vis: V_TAIL
	}, "x");
	M.slab(0, -.025, 0, 0, -.46, .46, TUB0 + .04, TUB0 + TUBH + .02, {
		part: P_LINE,
		slot: S_TEAL,
		vis: V_TAIL
	}, "YyZ");
	for (const s of [-1, 1]) M.box(0, [
		-.03,
		s * .3,
		TUB0 + TUBH * .55
	], [
		.012,
		.06,
		.05
	], {
		part: P_FLAT,
		slot: S_RED,
		vis: V_TAIL
	}, "xYyZz");
}
function chassis(M, wheels) {
	M.slab(0, .02, 1, -.02, -.44, .44, .08, TUB0, {
		part: P_FLAT,
		slot: S_CHASSIS,
		vis: V_ALL
	}, "XxYyz");
	if (wheels) for (const x of [.14, .86]) for (const s of [-1, 1]) M.box(x, [
		0,
		s * .31,
		.075
	], [
		.075,
		.045,
		.075
	], {
		part: P_FLAT,
		slot: S_WHEEL,
		vis: V_ALL
	}, "XxYyz");
}
function footprint(M) {
	M.slab(0, -.12, 1, .12, -.62, .62, 0, 0, {
		part: P_FOOT,
		slot: 0,
		vis: V_ALL
	}, "Z");
}
function tub(M) {
	const outer = {
		part: P_SIDE,
		slot: S_CREAM,
		vis: V_ALL
	}, inner = {
		part: P_FLAT,
		slot: S_TEAL,
		vis: V_ALL
	}, deck = {
		part: P_FLAT,
		slot: S_DECK,
		vis: V_ALL
	}, z0 = TUB0, z1 = TUB0 + TUBH;
	for (const s of [-1, 1]) {
		const yo = s * .5, yi = s * (.5 - WALL$2);
		M.slab(0, WALL$2, 1, -WALL$2, Math.min(yo, yi), Math.max(yo, yi), z0, z1, outer, s > 0 ? "Y" : "y");
		M.slab(0, WALL$2, 1, -WALL$2, Math.min(yo, yi), Math.max(yo, yi), z0, z1, inner, (s > 0 ? "y" : "Y") + "Z");
	}
	M.slab(1, -WALL$2, 1, 0, -.5, .5, z0, z1, outer, "X");
	M.slab(1, -WALL$2, 1, 0, -.5, .5, z0, z1, inner, "xZ");
	M.slab(0, 0, 0, WALL$2, -.5, .5, z0, z1, outer, "x");
	M.slab(0, 0, 0, WALL$2, -.5, .5, z0, z1, inner, "XZ");
	M.slab(0, WALL$2, 1, -WALL$2, -.5 + WALL$2, .5 - WALL$2, FLOOR, FLOOR, deck, "Z");
}
function seats(M, rows, lod) {
	const seat = {
		part: P_FLAT,
		slot: S_SEAT,
		vis: V_ALL
	}, head = {
		part: P_HEAD,
		slot: S_SEAT,
		vis: V_ALL
	}, bar = {
		part: P_FLAT,
		slot: S_BAR,
		vis: V_ALL
	};
	const rs = lod === 0 ? 1.5 : lod === 1 ? 1.2 : 1, hs = lod === 0 ? 1.8 : lod === 1 ? 1.35 : 1, full = lod > 1;
	const bodyX = .05 * rs - .065, headX = Math.max(bodyX - .01, .052 * hs - .065);
	for (let i = 0; i < rows; i++) {
		const x = (i + .5) / rows;
		for (const s of [-1, 1]) {
			const y = s * .215, k = i * 2 + (s > 0 ? 1 : 0);
			M.box(x, [
				.03,
				y,
				FLOOR + .035
			], [
				.11,
				.095,
				.035
			], seat, "XxYyZ");
			M.box(x, [
				-.095,
				y,
				FLOOR + .07 + .13
			], [
				.025,
				.095,
				.13
			], seat, "XxYyZ");
			M.box(x, [
				-.095,
				y,
				FLOOR + .07 + .26 + .045
			], [
				.025,
				.075,
				.045
			], head, "XxYyZ");
			const shirt = {
				part: P_SHIRT,
				slot: k,
				vis: V_ALL
			}, face = {
				part: P_FACE,
				slot: k,
				vis: V_ALL
			}, hair = {
				part: P_HAIR,
				slot: k,
				vis: V_ALL
			}, arm = {
				part: P_ARM,
				slot: k,
				vis: V_ALL
			};
			const z0 = FLOOR + .07, hz = z0 + .2 * rs + .055 * hs + .005;
			M.box(x, [
				bodyX,
				y,
				z0 + .1 * rs
			], [
				.05 * rs,
				.07 * rs,
				.1 * rs
			], shirt, "XxYyZ");
			M.box(x, [
				headX,
				y,
				hz
			], [
				.045 * hs,
				.045 * hs,
				.055 * hs
			], face, "XxYy");
			M.box(x, [
				headX,
				y,
				hz + .055 * hs
			], [
				.052 * hs,
				.052 * hs,
				.02 * hs
			], hair, "XxYyZ");
			if (full) for (const t of [-1, 1]) M.box(x, [
				bodyX,
				y + t * .085,
				z0 + .19 + .13
			], [
				.02,
				.02,
				.13
			], arm, "XxYyZ");
		}
		if (full) M.box(x, [
			.1,
			0,
			FLOOR + .21
		], [
			.022,
			.5 - WALL$2,
			.022
		], bar, "XxZz");
	}
}
function buildCar(lod, rows) {
	const M = new Mesh$1();
	chassis(M, lod > 0);
	headboard(M);
	tailboard(M);
	nose(M, lod ? lod > 1 ? 10 : 6 : 3);
	tub(M);
	seats(M, rows, lod);
	return M.buffer();
}
function buildBulbs$1() {
	const d = [], zb = TUB0 + TUBH * .46;
	for (let i = 0; i < 5; i++) for (const s of [-1, 1]) d.push((i + .5) / 5, s * .53, zb, 0);
	d.push(1, 0, TUB0 + TUBH * .5, 1);
	for (const s of [-1, 1]) d.push(0, s * .3, TUB0 + TUBH * .55, 2);
	return new Float32Array(d);
}
var CAR_VS = `#version 300 es
precision highp float;
in float a_x;in vec3 a_p;in vec3 a_n;in float a_part;in float a_slot;in float a_vis;
in vec3 i_o;in vec3 i_F;in vec3 i_R;in vec3 i_U;in vec2 i_LW;in vec3 i_rgb;in float i_flag;in float i_seed;in float i_badge;
uniform mat4 u_matrix;uniform float u_unit,u_pass;uniform vec2 u_shadow;uniform vec3 u_pal[${PAL}];
out vec3 v_loc;out vec3 v_n;flat out vec3 v_rgb;flat out vec3 v_col;flat out float v_part;flat out float v_slot;flat out vec2 v_LW;flat out float v_badge;
float hash1(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){
  bool front=mod(i_flag,2.)>.5,back=mod(floor(i_flag/2.),2.)>.5,shadow=u_pass>.5;
  bool hide=(a_vis==1.&&!front)||(a_vis==2.&&front)||(a_vis==3.&&!back)||((a_part==5.)!=shadow);
  float mine=floor(i_flag/4.)-1.;   // 1인칭으로 탄 칸: 내 자리 번호(아니면 −1) — 내 자리 사람과 눈앞을 가리는 행선판은 그리지 않는다
  if(mine>-.5&&(abs(a_slot-mine)<.5&&a_part>7.5||a_part==4.&&a_vis==1.))hide=true;
  v_col=vec3(0.);
  if(a_part>7.5){   // a rider: 70–90 % of a car's seats are taken, fixed by the car's seed and the seat (nothing flickers or changes), each in their own shirt and hair; the arms only on a drop
    float seat=a_slot,occ=.7+.2*hash1(i_seed*5.3+.7),h=hash1(seat*7.31+i_seed*53.17+.5);
    if(h>occ)hide=true;
    if(a_part==9.&&i_F.z>-.22)hide=true;
    int part=int(a_part+.5);
    v_col=part==10?u_pal[${S_SKIN}]:part==11?u_pal[${S_HAIR}+int(floor(hash1(seat*3.3+i_seed*41.)*${HAIRS}.))]:u_pal[${S_SHIRT}+int(floor(hash1(seat*5.+i_seed*97.)*${SHIRTS}.))];
  }
  if(hide){gl_Position=vec4(2.,2.,2.,1.);return;}
  float L=i_LW.x,W=i_LW.y;
  vec3 loc=vec3(a_x*L+a_p.x*W,a_p.y*W,a_p.z*W);   // px in the car's frame: along, across, up
  vec3 w=i_o+(i_F*loc.x+i_R*loc.y+i_U*loc.z)*u_unit;
  if(shadow){w=i_o+(i_F*loc.x+i_R*loc.y)*u_unit;w.z=0.;w.xy+=u_shadow*u_unit;}   // on the ground under the car, offset as the sun throws it
  gl_Position=u_matrix*vec4(w,1.);
  v_loc=loc;v_n=i_F*a_n.x+i_R*a_n.y+i_U*a_n.z;v_rgb=i_rgb;v_part=a_part;v_slot=a_slot;v_LW=i_LW;v_badge=i_badge;
}`;
var CAR_FS = `#version 300 es
precision highp float;
in vec3 v_loc;in vec3 v_n;flat in vec3 v_rgb;flat in vec3 v_col;flat in float v_part;flat in float v_slot;flat in vec2 v_LW;flat in float v_badge;
uniform float u_pass,u_alpha,u_lineMix,u_headrest,u_amb,u_dif,u_riderLight;uniform vec3 u_pal[${PAL}];uniform vec3 u_light;
uniform sampler2D u_badges;uniform float u_badgeText;
out vec4 o;
float ink(float d){float a=max(.18,fwidth(d)*.65);return 1.-smoothstep(-a,a,d);}
void main(){
  float W=v_LW.y,L=v_LW.x;
  if(u_pass>.5){   // the ground shadow: the footprint, its edge softened as the trains' are
    float edge=max(abs(v_loc.y)-W*.5,max(-v_loc.x,v_loc.x-L));
    float a=(1.-smoothstep(-.4,2.4,edge))*.22*u_alpha;o=vec4(vec3(.09,.13,.16)*a,a);return;}
  int part=int(v_part+.5);vec3 col;vec2 badgeP=vec2(0.);float badgeR=0.;
  vec3 cream=u_pal[0],red=u_pal[1],gold=u_pal[2];
  vec3 skirt=mix(red,v_rgb,u_lineMix);   // zoomed out the skirt is the line's colour
  if(part==1){   // the body side: cream over the gold belt, the skirt under it (z up from the tub's floor)
    float z=v_loc.z-${TUB0}*W,H=${TUBH}*W,b0=H*.46,bh=max(.5,H*.05);
    col=cream;col=mix(col,skirt,ink(z-b0));col=mix(col,gold,ink(abs(z-b0)-bh));
  }else if(part==2){   // nose: a circular route badge, upright when viewed from the front; slope-corrected along the plate
    col=cream;badgeP=vec2(-v_loc.y,(v_loc.x-L-${NOSE * .48}*W)*1.07);badgeR=.285*W;   // mercator y points south: -R reads left-to-right from the nose
  }else if(part==3){   // tail: the opposite across-axis, upright when viewed from behind
    col=cream;badgeP=vec2(v_loc.y,${TUB0 + TUBH * .575}*W-v_loc.z);badgeR=.175*W;
  }else if(part==4)col=v_rgb;                                  // headboard, tail board edges: the line
  else if(part==6)col=u_headrest>.5?v_rgb:u_pal[4];            // headrests: the line's colour, or the seat's
  else if(part>=8)col=v_col;                                   // a rider
  else col=u_pal[int(v_slot+.5)];
  float nl=length(v_n),d=nl>1e-6?max(dot(v_n/nl,u_light),0.):0.;
  col*=part>=8?max(u_amb+u_dif*d,u_riderLight):u_amb+u_dif*d;   // riders keep a floor of light (at night their own car's festoon lights them)
  if(badgeR>0.){
    float mask=ink(length(badgeP)-badgeR);
    col=mix(col,v_rgb*max(.9,u_amb+u_dif*d),mask);   // retain route hue at night, below the white lettering
    vec2 uv=clamp(badgeP/(2.*badgeR)+.5,vec2(0.),vec2(1.));
    uv=(vec2(mod(v_badge,8.),floor(v_badge/8.))+uv)/vec2(8.,4.);
    vec4 glyph=texture(u_badges,uv)*(mask*u_badgeText);   // premultiplied white glyph with a thin dark keyline
    col=col*(1.-glyph.a)+glyph.rgb;
  }
  o=vec4(col,1.)*u_alpha;
}`;
var BULB_VS$1 = `#version 300 es
precision highp float;
in vec4 a_b;
in vec3 i_o;in vec3 i_F;in vec3 i_R;in vec3 i_U;in vec2 i_LW;in vec3 i_rgb;in float i_flag;
uniform mat4 u_matrix;uniform float u_unit,u_size,u_core;uniform vec3 u_warm,u_red;
out vec3 v_rgb;out vec2 v_mix;
void main(){
  bool front=mod(i_flag,2.)>.5,back=mod(floor(i_flag/2.),2.)>.5;
  if(a_b.w==1.&&!front||a_b.w==2.&&!back){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
  float L=i_LW.x,W=i_LW.y;
  vec3 loc=vec3(a_b.x*L+(a_b.w==1.?${NOSE}*W:0.),a_b.y*W,a_b.z*W);
  gl_Position=u_matrix*vec4(i_o+(i_F*loc.x+i_R*loc.y+i_U*loc.z)*u_unit,1.);
  gl_Position.z-=2.5e-4*gl_Position.w;   // a hair in front of the panel it hangs on
  gl_PointSize=u_size*(a_b.w==2.?1.15:1.);
  v_rgb=a_b.w==2.?u_red:u_warm;v_mix=vec2(u_core,.85);
}`;
var DEFAULT_STYLE = {
	bodyColors: {
		cream: "#F4E4BC",
		red: "#C94235",
		gold: "#E9AF32",
		teal: "#244D56"
	},
	seat: "#723C31",
	safetyBar: "#C5C4B2",
	chassis: "#293A3F",
	bulbColor: "#FFD27E",
	nightMinBodyLight: .55
};
var CoasterTrain = class CoasterTrain {
	static livery = "B";
	static last = null;
	static dropped = 0;
	static repaired = 0;
	constructor(style) {
		const S = {
			...DEFAULT_STYLE,
			...style || SEOUL_CITY_STYLE?.train?.coaster88 || {}
		}, C = {
			...DEFAULT_STYLE.bodyColors,
			...S.bodyColors || {}
		};
		const cream = hexRGB(C.cream), teal = hexRGB(C.teal), deck = cream.map((c, i) => c * .8 + teal[i] * .2);
		this.pal = new Float32Array(PAL * 3);
		this.pal.set([
			...cream,
			...hexRGB(C.red),
			...hexRGB(C.gold),
			...teal,
			...hexRGB(S.seat),
			...hexRGB(S.safetyBar),
			...hexRGB(S.chassis),
			...hexRGB("#1E2A2F"),
			...deck,
			...SKIN
		]);
		SHIRTS_RGB.forEach((c, i) => this.pal.set(c, (S_SHIRT + i) * 3));
		HAIR.forEach((c, i) => this.pal.set(c, (S_HAIR + i) * 3));
		this.bulb = hexRGB(S.bulbColor);
		this.minLight = S.nightMinBodyLight ?? .55;
		this.inst = new Float32Array(INST$3 * 512);
		this.n = 0;
		this.M = /* @__PURE__ */ new Float32Array(16);
		this.flip = 0;
		this.seeds = /* @__PURE__ */ new Map();
	}
	init(gl) {
		if (this.p) return;
		this.p = compile(gl, CAR_VS, CAR_FS);
		this.pb = compile(gl, BULB_VS$1, BULB_FS);
		const inst = [
			"i_o",
			"i_F",
			"i_R",
			"i_U",
			"i_LW",
			"i_rgb",
			"i_flag",
			"i_seed",
			"i_badge"
		];
		this.attr = Object.fromEntries([
			"a_x",
			"a_p",
			"a_n",
			"a_part",
			"a_slot",
			"a_vis",
			...inst
		].map((n) => [n, gl.getAttribLocation(this.p, n)]));
		this.attrB = Object.fromEntries(["a_b", ...inst].map((n) => [n, gl.getAttribLocation(this.pb, n)]));
		this.uni = Object.fromEntries([
			"u_matrix",
			"u_unit",
			"u_pass",
			"u_shadow",
			"u_alpha",
			"u_lineMix",
			"u_headrest",
			"u_amb",
			"u_dif",
			"u_riderLight",
			"u_pal",
			"u_light",
			"u_badges",
			"u_badgeText"
		].map((n) => [n, gl.getUniformLocation(this.p, n)]));
		this.uniB = Object.fromEntries([
			"u_matrix",
			"u_unit",
			"u_size",
			"u_core",
			"u_warm",
			"u_red",
			"u_wt"
		].map((n) => [n, gl.getUniformLocation(this.pb, n)]));
		const oldTex = gl.getParameter(gl.TEXTURE_BINDING_2D), oldPre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL), oldFlip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
		this.badges = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, this.badges);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, routeBadgeAtlas());
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, oldPre);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, oldFlip);
		gl.bindTexture(gl.TEXTURE_2D, oldTex);
		this.meshes = /* @__PURE__ */ new Map();
		const mesh = (key, data, stride, pointers) => {
			const b = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, b);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
			const va = gl.createVertexArray();
			gl.bindVertexArray(va);
			gl.bindBuffer(gl.ARRAY_BUFFER, b);
			for (const [loc, size, off] of pointers) if (loc >= 0) {
				gl.enableVertexAttribArray(loc);
				gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
			}
			gl.bindVertexArray(null);
			this.meshes.set(key, {
				b,
				va,
				n: data.length / (stride / 4)
			});
		};
		const A = this.attr, carPtrs = [
			[
				A.a_x,
				1,
				0
			],
			[
				A.a_p,
				3,
				4
			],
			[
				A.a_n,
				3,
				16
			],
			[
				A.a_part,
				1,
				28
			],
			[
				A.a_slot,
				1,
				32
			],
			[
				A.a_vis,
				1,
				36
			]
		];
		for (const lod of [
			0,
			1,
			2
		]) for (const rows of [
			2,
			3,
			4
		]) mesh(lod + ":" + rows, buildCar(lod, rows), 40, carPtrs);
		{
			const F = new Mesh$1();
			footprint(F);
			mesh("foot", F.buffer(), 40, carPtrs);
		}
		mesh("bulbs", buildBulbs$1(), 16, [[
			this.attrB.a_b,
			4,
			0
		]]);
		this.ib = [gl.createBuffer(), gl.createBuffer()];
		this.cap = 0;
	}
	begin(ox, oy) {
		this.ox = ox;
		this.oy = oy;
		this.n = 0;
	}
	car(fr, L, W, rgb, front, back, key, j = 0, line = "", seat = -1) {
		if ((this.n + 1) * INST$3 > this.inst.length) {
			const g = new Float32Array(this.inst.length * 2);
			g.set(this.inst);
			this.inst = g;
		}
		const d = this.inst, i = this.n * INST$3;
		for (let k = 0; k < 12; k++) if (!Number.isFinite(fr[k])) {
			CoasterTrain.dropped++;
			return;
		}
		d[i] = fr[0] - this.ox;
		d[i + 1] = fr[1] - this.oy;
		d[i + 2] = fr[2];
		for (let k = 0; k < 9; k++) d[i + 3 + k] = fr[3 + k];
		if (Math.hypot(fr[9], fr[10], fr[11]) < .5) {
			const F = [
				fr[3],
				fr[4],
				fr[5]
			];
			let R = [
				-F[1],
				F[0],
				0
			], l = Math.hypot(R[0], R[1]);
			if (l < 1e-6) {
				R = [
					1,
					0,
					0
				];
				l = 1;
			}
			R = [
				R[0] / l,
				R[1] / l,
				0
			];
			const U = [
				F[1] * R[2] - F[2] * R[1],
				F[2] * R[0] - F[0] * R[2],
				F[0] * R[1] - F[1] * R[0]
			];
			d[i + 6] = R[0];
			d[i + 7] = R[1];
			d[i + 8] = R[2];
			d[i + 9] = U[0];
			d[i + 10] = U[1];
			d[i + 11] = U[2];
			CoasterTrain.repaired++;
		}
		d[i + 12] = L;
		d[i + 13] = W;
		d[i + 14] = rgb[0];
		d[i + 15] = rgb[1];
		d[i + 16] = rgb[2];
		d[i + 17] = (front ? 1 : 0) + (back ? 2 : 0) + 4 * (seat + 1);
		let s = this.seeds.get(key);
		if (s == null) {
			s = fnv1a$2(String(key)) / 4294967296;
			if (this.seeds.size > 4096) this.seeds.clear();
			this.seeds.set(key, s);
		}
		d[i + 18] = (s + j * .6180339887) % 1;
		d[i + 19] = routeBadgeId(line);
		this.n++;
	}
	instancePointers(gl, A) {
		gl.bindBuffer(gl.ARRAY_BUFFER, this.ib[this.flip]);
		for (const [n, size, off] of [
			[
				"i_o",
				3,
				0
			],
			[
				"i_F",
				3,
				12
			],
			[
				"i_R",
				3,
				24
			],
			[
				"i_U",
				3,
				36
			],
			[
				"i_LW",
				2,
				48
			],
			[
				"i_rgb",
				3,
				56
			],
			[
				"i_flag",
				1,
				68
			],
			[
				"i_seed",
				1,
				72
			],
			[
				"i_badge",
				1,
				76
			]
		]) {
			const loc = A[n];
			if (loc < 0) continue;
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, size, gl.FLOAT, false, INST$3 * 4, off);
			gl.vertexAttribDivisor(loc, 1);
		}
	}
	draw(gl, M, ox, oy, o) {
		if (!this.n || !this.p) return;
		const MT = this.M;
		MT.set(M);
		for (let r = 0; r < 4; r++) MT[12 + r] = M[r] * ox + M[4 + r] * oy + M[12 + r];
		this.flip ^= 1;
		gl.bindBuffer(gl.ARRAY_BUFFER, this.ib[this.flip]);
		if (this.cap < this.inst.length) {
			gl.bufferData(gl.ARRAY_BUFFER, this.inst.byteLength, gl.DYNAMIC_DRAW);
			this.cap = this.inst.length;
			gl.bindBuffer(gl.ARRAY_BUFFER, this.ib[this.flip ^ 1]);
			gl.bufferData(gl.ARRAY_BUFFER, this.inst.byteLength, gl.DYNAMIC_DRAW);
			gl.bindBuffer(gl.ARRAY_BUFFER, this.ib[this.flip]);
		}
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.inst, 0, this.n * INST$3);
		const W = this.inst[13], L = this.inst[12], lod = o.lod ?? (W < LOD_MID ? 0 : W < LOD_HI ? 1 : 2), rows = Math.max(2, Math.min(4, Math.round(L / W * 1.3)));
		const m = this.meshes.get(lod + ":" + rows), livery = CoasterTrain.livery;
		CoasterTrain.last = {
			n: this.n,
			lod,
			rows,
			W,
			L,
			zoom: o.zoom,
			badgeText: o.zoom >= 16.5,
			dropped: CoasterTrain.dropped,
			repaired: CoasterTrain.repaired
		};
		const z = o.zoom, lineMix = livery === "C" ? 1 - Math.min(1, Math.max(0, (z - LINE_MIX[0]) / (LINE_MIX[1] - LINE_MIX[0]))) : 0;
		gl.useProgram(this.p);
		gl.bindVertexArray(m.va);
		this.instancePointers(gl, this.attr);
		const U = this.uni;
		gl.uniformMatrix4fv(U.u_matrix, false, MT);
		gl.uniform1f(U.u_unit, o.unit);
		gl.uniform2f(U.u_shadow, o.shadow[0], o.shadow[1]);
		gl.uniform1f(U.u_lineMix, lineMix * lineMix * (3 - 2 * lineMix));
		gl.uniform1f(U.u_headrest, livery === "A" ? 0 : 1);
		gl.uniform1f(U.u_amb, o.dark ? Math.max(this.minLight, .62) : .64);
		gl.uniform1f(U.u_dif, o.dark ? .26 : .36);
		gl.uniform1f(U.u_riderLight, o.dark ? .85 : .78);
		gl.uniform3fv(U.u_pal, this.pal);
		gl.uniform3fv(U.u_light, SUN$3);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.badges);
		gl.uniform1i(U.u_badges, 0);
		gl.uniform1f(U.u_badgeText, o.zoom >= 16.5 ? 1 : 0);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.enable(gl.DEPTH_TEST);
		const pass = (mesh, p, alpha) => {
			gl.uniform1f(U.u_pass, p);
			gl.uniform1f(U.u_alpha, alpha);
			gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, this.n);
		};
		gl.depthMask(false);
		if (o.walls && o.occlude && o.part !== "body") {
			gl.depthFunc(gl.GREATER);
			pass(m, 0, o.occlude);
		}
		gl.depthFunc(gl.LEQUAL);
		const foot = this.meshes.get("foot");
		if (o.part !== "body") {
			gl.bindVertexArray(foot.va);
			this.instancePointers(gl, this.attr);
			pass(foot, 1, 1);
		}
		if (o.part === "foot") {
			gl.bindVertexArray(null);
			gl.bindTexture(gl.TEXTURE_2D, null);
			return;
		}
		gl.bindVertexArray(m.va);
		this.instancePointers(gl, this.attr);
		gl.depthMask(true);
		pass(m, 0, 1);
		gl.depthMask(false);
		gl.bindVertexArray(null);
		gl.bindTexture(gl.TEXTURE_2D, null);
		if (o.dark && (W >= LOD_MID || lod)) {
			const b = this.meshes.get("bulbs"), s = bulbSize(z, o.pixelRatio || 1, .5), UB = this.uniB;
			gl.useProgram(this.pb);
			gl.bindVertexArray(b.va);
			this.instancePointers(gl, this.attrB);
			lightsOn(gl);
			gl.uniformMatrix4fv(UB.u_matrix, false, MT);
			gl.uniform1f(UB.u_unit, o.unit);
			gl.uniform1f(UB.u_size, s.point);
			gl.uniform1f(UB.u_core, s.coreFrac);
			gl.uniform3fv(UB.u_warm, this.bulb);
			gl.uniform3f(UB.u_red, 1, .32, .22);
			gl.uniform2f(UB.u_wt, 1, .55);
			gl.drawArraysInstanced(gl.POINTS, 0, b.n, this.n);
			gl.bindVertexArray(null);
			lightsOff(gl);
			gl.depthMask(false);
		}
		gl.depthFunc(gl.LEQUAL);
	}
	dispose(gl) {
		if (!this.p) return;
		for (const m of this.meshes.values()) {
			gl.deleteBuffer(m.b);
			gl.deleteVertexArray(m.va);
		}
		for (const b of this.ib) gl.deleteBuffer(b);
		gl.deleteTexture(this.badges);
		this.badges = null;
		gl.deleteProgram(this.p);
		gl.deleteProgram(this.pb);
		this.p = null;
	}
};
// dist/web/modes/coaster/ride_track.mjs
var ride_track_exports = /* @__PURE__ */ __exportAll({
	RideTrack: () => RideTrack,
	SLEEPER_M: () => SLEEPER_M,
	buildRideTrack: () => buildRideTrack
});
var SLEEPER_M = .6;
var STRIDE = 7;
var hex = (h) => [
	1,
	3,
	5
].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
var SUN$2 = ((v) => {
	const l = Math.hypot(...v);
	return v.map((c) => c / l);
})([
	-.3,
	.46,
	.84
]);
function buildRideTrack(frames, { mpu, origin, pack = PARK_DEFAULTS }) {
	const T = pack.rideTrack, out = new Float32Array(Math.max(1, frames.length) * 66 * STRIDE + STRIDE * 6);
	let o = 0;
	const g = T.gaugeM / 2, rw = T.railHeadM / 2, rTop = T.railTopM, rBot = T.sleeperTopM, sTop = T.sleeperTopM, sBot = T.sleeperBottomM, sl = T.sleeperLengthM / 2, sw = T.sleeperWidthM / 2;
	const at = (f, a, u, h) => [
		0,
		1,
		2
	].map((k) => f.p[k] + (f.R[k] * a + f.U[k] * h + f.F[k] * u) * mpu - (k < 2 ? origin[k] : 0));
	const lit = (f, n, rgb, k) => {
		const N = [
			0,
			1,
			2
		].map((i) => f.R[i] * n[0] + f.F[i] * n[1] + f.U[i] * n[2]), d = Math.max(0, N[0] * SUN$2[0] + N[1] * SUN$2[1] + N[2] * SUN$2[2]);
		return rgb.map((c) => c * k * (.64 + .36 * d));
	};
	const vtx = (p, c, fade) => {
		out[o++] = p[0];
		out[o++] = p[1];
		out[o++] = p[2];
		out[o++] = c[0];
		out[o++] = c[1];
		out[o++] = c[2];
		out[o++] = fade;
	};
	const quad = (a, b, c, d, col, fade) => {
		for (const p of [
			a,
			b,
			c,
			a,
			c,
			d
		]) vtx(p, col, fade);
	};
	const steel = hex(T.rail), head = hex(T.railHead), conc = hex(T.sleeper);
	const near = T.sleeperM ?? 1e9, every = Math.max(1, T.railEvery ?? 1);
	for (let i = 0; i < frames.length; i++) {
		const f = frames[i];
		if (f.d == null || f.d <= near) {
			const S = (a, u, h) => at(f, a, u, h);
			quad(S(-sl, -sw, sTop), S(sl, -sw, sTop), S(sl, sw, sTop), S(-sl, sw, sTop), lit(f, [
				0,
				0,
				1
			], conc, 1), 1);
			for (const e of [-1, 1]) {
				quad(S(-sl, e * sw, sBot), S(sl, e * sw, sBot), S(sl, e * sw, sTop), S(-sl, e * sw, sTop), lit(f, [
					0,
					e,
					0
				], conc, .9), 1);
				quad(S(e * sl, -sw, sBot), S(e * sl, sw, sBot), S(e * sl, sw, sTop), S(e * sl, -sw, sTop), lit(f, [
					e,
					0,
					0
				], conc, .85), 1);
			}
		}
		if (f.end || i % every && !frames[i + 1]?.end) continue;
		let j = i + 1;
		while (j < frames.length && j < i + every && !frames[j].end) j++;
		if (j >= frames.length) continue;
		const n = frames[j];
		for (const e of [-1, 1]) {
			const A = (a, h) => at(f, e * g + a, 0, h), B = (a, h) => at(n, e * g + a, 0, h);
			quad(A(-rw, rTop), B(-rw, rTop), B(rw, rTop), A(rw, rTop), lit(f, [
				0,
				0,
				1
			], head, 1), 0);
			for (const s of [-1, 1]) quad(A(s * rw, rBot), B(s * rw, rBot), B(s * rw, rTop), A(s * rw, rTop), lit(f, [
				s,
				0,
				0
			], steel, 1), 0);
		}
	}
	return out.subarray(0, o);
}
var VS$7 = `#version 300 es
in vec3 a_p;in vec3 a_c;in float a_f;uniform mat4 u_matrix;uniform vec3 u_eye;uniform float u_mpu;
out vec3 v_c;out float v_f,v_d;
void main(){gl_Position=u_matrix*vec4(a_p,1.);v_c=a_c;v_f=a_f;v_d=length(a_p-u_eye)/u_mpu;}`;
var FS$5 = `#version 300 es
precision highp float;in vec3 v_c;in float v_f,v_d;uniform vec2 u_fade;uniform float u_tint;out vec4 o;
void main(){float a=1.-v_f*smoothstep(u_fade.x,u_fade.y,v_d);if(a<.01)discard;o=vec4(v_c*u_tint*a,a);}`;
var RideTrack = class {
	constructor(pack = PARK_DEFAULTS) {
		this.pack = pack;
		this.n = 0;
		this.M = /* @__PURE__ */ new Float32Array(16);
	}
	init(gl) {
		const sh = (t, s) => {
			const x = gl.createShader(t);
			gl.shaderSource(x, s);
			gl.compileShader(x);
			if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
			return x;
		};
		const p = gl.createProgram();
		gl.attachShader(p, sh(gl.VERTEX_SHADER, VS$7));
		gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS$5));
		gl.linkProgram(p);
		if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
		this.p = p;
		this.u = Object.fromEntries([
			"u_matrix",
			"u_eye",
			"u_mpu",
			"u_fade",
			"u_tint"
		].map((k) => [k, gl.getUniformLocation(p, k)]));
		this.buf = gl.createBuffer();
		this.va = gl.createVertexArray();
		gl.bindVertexArray(this.va);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
		for (const [name, size, off] of [
			[
				"a_p",
				3,
				0
			],
			[
				"a_c",
				3,
				3
			],
			[
				"a_f",
				1,
				6
			]
		]) {
			const l = gl.getAttribLocation(p, name);
			gl.enableVertexAttribArray(l);
			gl.vertexAttribPointer(l, size, gl.FLOAT, false, STRIDE * 4, off * 4);
		}
		gl.bindVertexArray(null);
		this.gl = gl;
	}
	set(gl, frames, mpu, origin) {
		if (!this.p) this.init(gl);
		const d = buildRideTrack(frames, {
			mpu,
			origin,
			pack: this.pack
		});
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
		gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
		this.n = d.length / STRIDE;
		this.origin = origin;
		this.mpu = mpu;
	}
	clear() {
		this.n = 0;
	}
	draw(gl, M, eye, dark) {
		if (!this.n) return;
		const [ox, oy] = this.origin, MT = this.M;
		MT.set(M);
		for (let r = 0; r < 4; r++) MT[12 + r] = M[r] * ox + M[4 + r] * oy + M[12 + r];
		const T = this.pack.rideTrack;
		gl.useProgram(this.p);
		gl.bindVertexArray(this.va);
		gl.uniformMatrix4fv(this.u.u_matrix, false, MT);
		gl.uniform3f(this.u.u_eye, eye[0] - ox, eye[1] - oy, eye[2]);
		gl.uniform1f(this.u.u_mpu, this.mpu);
		gl.uniform2f(this.u.u_fade, T.sleeperFadeM[0], T.sleeperFadeM[1]);
		gl.uniform1f(this.u.u_tint, dark ? T.darkTint : 1);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		gl.depthMask(true);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.drawArrays(gl.TRIANGLES, 0, this.n);
		gl.bindVertexArray(null);
	}
	dispose(gl) {
		if (this.buf) gl.deleteBuffer(this.buf);
		if (this.va) gl.deleteVertexArray(this.va);
		if (this.p) gl.deleteProgram(this.p);
		this.p = null;
		this.n = 0;
	}
};
// dist/web/modes/coaster/ride_sites.mjs
var RIDE_SITE_RULES = Object.freeze({
	gapM: 24,
	sameKindM: {
		ferris: 600,
		drop: 380,
		swing: 350,
		saucer: 350
	},
	compactSameKindM: 140,
	moveM: 500,
	clearanceM: 6,
	buildingRoofM: 12,
	parkMoveM: 1e3,
	parkStepM: 25,
	parkInsetK: .8,
	parkMaxH: 110
});
function withRideKind(site, kind) {
	const H = site.height_m, D = site.wheelD ?? Math.min(Math.max(Math.min(.85 * H, 2.8 * site.R), 90), 170);
	return {
		...site,
		kind,
		sxy: kind === "ferris" ? D : site.r,
		sz: kind === "ferris" ? D : H,
		top: kind === "ferris" ? 1.12 * D : kind === "drop" ? 1.08 * H : H,
		wide: kind === "ferris" ? .57 * D : Math.max(1.2 * site.r, 2.6 * site.mastR),
		period: kind === "ferris" ? 75 : kind === "swing" ? 40 : kind === "saucer" ? 90 : 20
	};
}
function rideVolumes(s) {
	const eh = Math.min(s.lotte ? 1 : 2.4, s.maxExagH ?? 2.4), ev = Math.min(s.lotte ? 1 : 1.35, s.maxExagV ?? 1.35), H = s.height_m, base = s.base_m || 0;
	if (s.kind === "ferris") return [{
		radius: s.wide * eh,
		low: base + Math.min(-.045 * ev, .46 * ev - .51 * eh) * s.sz,
		high: base + Math.max(s.top * ev, (.58 * ev + .54 * eh) * s.sz)
	}];
	const v = [{
		radius: 2.6 * s.mastR * eh,
		low: 0,
		high: .025 * H * ev
	}, {
		radius: (s.kind === "drop" ? 1.9 : 1.25) * s.mastR * eh,
		low: 0,
		high: s.top * ev
	}];
	v.push({
		radius: 1.2 * s.r * eh,
		low: (s.kind === "drop" ? .115 : s.kind === "swing" ? .59 : .79) * H,
		high: (s.kind === "drop" ? .9 : 1) * H * ev
	});
	return v.map((v) => ({
		...v,
		low: v.low + base,
		high: v.high + base
	}));
}
var rideRadius = (s) => s.wide * Math.min(s.lotte ? 1 : 2.4, s.maxExagH ?? 2.4);
function ridePairClearance(a, b) {
	const physical = rideRadius(a) + rideRadius(b) + RIDE_SITE_RULES.gapM;
	if (a.kind !== b.kind) return physical;
	const same = (a.compact || b.compact) && ["swing", "saucer"].includes(a.kind) ? RIDE_SITE_RULES.compactSameKindM : RIDE_SITE_RULES.sameKindM[a.kind];
	return Math.max(physical, same);
}
function rideIntersectsBuildings(s, buildings) {
	const volumes = rideVolumes(s);
	for (const b of buildings) {
		const box = b.box || bbox(b.outer);
		for (const v of volumes) {
			if (b.height + RIDE_SITE_RULES.buildingRoofM <= v.low || (b.base || 0) >= v.high) continue;
			const r = (v.radius + RIDE_SITE_RULES.clearanceM) * s.mu;
			if (s.x < box[0] - r || s.x > box[2] + r || s.y < box[1] - r || s.y > box[3] + r) continue;
			if (pointInPolygon(s.x, s.y, b.outer, b.holes) || edgeDistance(s.x, s.y, [b.outer, ...b.holes || []]) <= r) return true;
		}
	}
	return false;
}
function rideIntersectsTracks(s, tracks) {
	const volumes = rideVolumes(s);
	for (const t of tracks) for (const v of volumes) {
		const pad = (t.radius || 0) + RIDE_SITE_RULES.clearanceM, lo = v.low - pad, hi = v.high + pad, dz = t.b[2] - t.a[2];
		let from = 0, to = 1;
		if (Math.abs(dz) < 1e-9) {
			if (t.a[2] < lo || t.a[2] > hi) continue;
		} else {
			const u = (lo - t.a[2]) / dz, w = (hi - t.a[2]) / dz;
			from = Math.max(0, Math.min(u, w));
			to = Math.min(1, Math.max(u, w));
			if (from > to) continue;
		}
		const dx = t.b[0] - t.a[0], dy = t.b[1] - t.a[1], l2 = dx * dx + dy * dy;
		const u = Math.max(from, Math.min(to, l2 ? ((s.x - t.a[0]) * dx + (s.y - t.a[1]) * dy) / l2 : from));
		if (Math.hypot(t.a[0] + u * dx - s.x, t.a[1] + u * dy - s.y) <= (v.radius + pad) * s.mu) return true;
	}
	return false;
}
function obstacleIndex(items, boxOf) {
	const cell = 128 / (40075016.68557849 * Math.cos(37.5 * Math.PI / 180)), bins = /* @__PURE__ */ new Map();
	for (const item of items) {
		const b = boxOf(item);
		for (let x = Math.floor(b[0] / cell); x <= Math.floor(b[2] / cell); x++) for (let y = Math.floor(b[1] / cell); y <= Math.floor(b[3] / cell); y++) {
			const k = x + "," + y;
			if (!bins.has(k)) bins.set(k, []);
			bins.get(k).push(item);
		}
	}
	return (s, r) => {
		const seen = /* @__PURE__ */ new Set(), d = r * s.mu;
		for (let x = Math.floor((s.x - d) / cell); x <= Math.floor((s.x + d) / cell); x++) for (let y = Math.floor((s.y - d) / cell); y <= Math.floor((s.y + d) / cell); y++) for (const b of bins.get(x + "," + y) || []) seen.add(b);
		return [...seen];
	};
}
var polygonBox = (b) => b.box || bbox(b.outer);
function circleHits(s, b, r) {
	const box = polygonBox(b), d = r * s.mu;
	return !(s.x < box[0] - d || s.x > box[2] + d || s.y < box[1] - d || s.y > box[3] + d) && (pointInPolygon(s.x, s.y, b.outer, b.holes) || edgeDistance(s.x, s.y, [b.outer, ...b.holes || []]) <= d);
}
var inAnyPark = (parks, p) => parks(p, 0).some((b) => pointInPolygon(p.x, p.y, b.outer, b.holes));
function trialPositions(source, parks) {
	const positions = [{
		x: source.x,
		y: source.y,
		d: 0,
		score: -Infinity
	}], angle = source.yaw || 0;
	for (let d = 50; d <= RIDE_SITE_RULES.moveM; d += 50) {
		const n = Math.ceil(2 * Math.PI * d / 55);
		for (let i = 0; i < n; i++) {
			const t = angle + i / n * Math.PI * 2, p = {
				x: source.x + Math.cos(t) * d * source.mu,
				y: source.y + Math.sin(t) * d * source.mu,
				d,
				mu: source.mu
			};
			p.score = d - (inAnyPark(parks, p) ? 180 : 0);
			positions.push(p);
		}
	}
	return positions.sort((a, b) => a.score - b.score || a.d - b.d || a.x - b.x || a.y - b.y);
}
function parkPositions(source, parks) {
	const R = RIDE_SITE_RULES.parkMoveM, mu = source.mu, step = RIDE_SITE_RULES.parkStepM / (40075016.68557849 * Math.cos(37.5 * Math.PI / 180)), seen = /* @__PURE__ */ new Set(), out = [];
	for (const b of parks(source, R)) {
		const box = b.box || bbox(b.outer);
		for (let i = Math.ceil(Math.max(box[0], source.x - R * mu) / step); i * step <= Math.min(box[2], source.x + R * mu); i++) for (let j = Math.ceil(Math.max(box[1], source.y - R * mu) / step); j * step <= Math.min(box[3], source.y + R * mu); j++) {
			const k = i + "," + j;
			if (seen.has(k)) continue;
			const x = i * step, y = j * step, d = Math.hypot(x - source.x, y - source.y) / mu;
			if (d > R || !pointInPolygon(x, y, b.outer, b.holes)) continue;
			seen.add(k);
			out.push({
				x,
				y,
				d,
				mu
			});
		}
	}
	return out.sort((a, b) => a.d - b.d || a.x - b.x || a.y - b.y);
}
function rideInPark(s, parks, coarse = false) {
	const rho = s.wide * RIDE_SITE_RULES.parkInsetK, near = typeof parks === "function" ? parks(s, s.wide) : parks, inside = (x, y) => near.some((b) => pointInPolygon(x, y, b.outer, b.holes));
	if (!inside(s.x, s.y)) return false;
	for (let r = rho; r > 1; r -= 4) {
		const n = coarse ? 8 : Math.max(8, Math.ceil(2 * Math.PI * r / 4));
		for (let i = 0; i < n; i++) {
			const t = i / n * Math.PI * 2;
			if (!inside(s.x + Math.cos(t) * r * s.mu, s.y + Math.sin(t) * r * s.mu)) return false;
		}
		if (coarse) break;
	}
	return true;
}
function parkSized(s) {
	if (s.compact || s.height_m <= RIDE_SITE_RULES.parkMaxH) return s;
	const H = RIDE_SITE_RULES.parkMaxH;
	return {
		...s,
		height_m: H,
		mastR: Math.min(Math.max(.025 * H, 5), 10),
		collar: Math.min(.25 * H, 35),
		wheelD: void 0
	};
}
function atPosition(source, p) {
	const lon = (p.x - .5) * 360, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * p.y))) * 180 / Math.PI;
	return {
		...source,
		x: p.x,
		y: p.y,
		lon,
		lat,
		mu: 1 / (40075016.68557849 * Math.cos(lat * Math.PI / 180)),
		sourceLon: source.lon,
		sourceLat: source.lat,
		sourceKind: source.kind,
		move_m: p.d,
		base_m: 0
	};
}
function selectRideSites(candidates, { blocked = () => false, buildings = [], tracks = [], parks = [], water = [], relocate = false, inPark = false } = {}) {
	const sites = [], omitted = [];
	const nearbyBuildings = obstacleIndex(buildings, polygonBox), nearbyWater = obstacleIndex(water, polygonBox), nearbyParks = obstacleIndex(parks, polygonBox);
	const mu = 1 / (40075016.68557849 * Math.cos(37.5 * Math.PI / 180));
	const nearbyTracks = obstacleIndex(tracks, (t) => {
		const r = (t.radius || 0) * mu;
		return [
			Math.min(t.a[0], t.b[0]) - r,
			Math.min(t.a[1], t.b[1]) - r,
			Math.max(t.a[0], t.b[0]) + r,
			Math.max(t.a[1], t.b[1]) + r
		];
	});
	const ordered = [...candidates].sort((a, b) => Number(b.lotte) - Number(a.lotte) || b.height_m - a.height_m || a.lon - b.lon || a.lat - b.lat);
	for (const source of ordered) {
		const smallKinds = [...source.kind === "ferris" ? ["ferris"] : [], ...source.q % 2 ? ["saucer", "swing"] : ["swing", "saucer"]];
		const stages = inPark ? [
			{ kinds: [source.kind] },
			{
				kinds: smallKinds,
				size: 1
			},
			{
				kinds: smallKinds.filter((k) => k !== "ferris"),
				size: 2
			}
		] : relocate ? [
			{ kinds: [source.kind] },
			{
				kinds: smallKinds,
				size: 1
			},
			{
				kinds: smallKinds.filter((k) => k !== "ferris"),
				size: 2
			},
			{
				kinds: smallKinds,
				size: 1,
				air: true
			},
			{
				kinds: smallKinds.filter((k) => k !== "ferris"),
				size: 2,
				air: true
			}
		] : [{ kinds: source.lotte ? ["drop"] : [source.kind, ...[
			"ferris",
			"swing",
			"saucer",
			"drop"
		].filter((k) => k !== source.kind)] }];
		const positions = inPark ? parkPositions(source, nearbyParks) : relocate ? trialPositions(source, nearbyParks) : [{
			x: source.x,
			y: source.y,
			d: 0
		}];
		let chosen = null;
		search: for (const stage of stages) for (const kind of stage.kinds) for (const p of positions) {
			let s = atPosition(source, p);
			if (stage.size) s = {
				...s,
				compact: true,
				lotte: false,
				height_m: stage.size === 1 ? 85 : 62,
				r: stage.size === 1 ? 16 : 11,
				mastR: stage.size === 1 ? 2.3 : 1.8,
				wheelD: 70,
				maxExagH: 1.6,
				maxExagV: 1.15,
				collar: 20,
				pole: 22
			};
			if (inPark) s = parkSized(s);
			s = withRideKind(s, kind);
			if (inPark && !s.compact) s.pole = Math.min(1.3 * (kind === "ferris" ? .5 * s.sxy : s.r), 65);
			const radius = rideRadius(s) + RIDE_SITE_RULES.clearanceM;
			if (sites.some((a) => Math.hypot(s.x - a.x, s.y - a.y) / Math.max(s.mu, a.mu) < ridePairClearance(s, a))) continue;
			if (nearbyWater(s, radius).some((b) => circleHits(s, b, radius))) continue;
			const bs = nearbyBuildings(s, radius);
			if (stage.air) {
				const roof = Math.max(0, ...bs.filter((b) => circleHits(s, b, radius)).map((b) => b.height));
				if (roof > 60) continue;
				s.base_m = Math.ceil((roof + RIDE_SITE_RULES.buildingRoofM + 12) / 5) * 5;
			}
			if (inPark && !rideInPark(s, nearbyParks, true)) continue;
			if (rideIntersectsBuildings(s, bs) || rideIntersectsTracks(s, nearbyTracks(s, radius)) || blocked(s)) continue;
			if (inPark && !rideInPark(s, nearbyParks)) continue;
			chosen = s;
			sites.push(s);
			break search;
		}
		if (!chosen) omitted.push(source);
	}
	return {
		sites,
		omitted
	};
}
// dist/web/modes/coaster/rides.mjs
var rides_exports = /* @__PURE__ */ __exportAll({
	RideLayer: () => RideLayer,
	default: () => RideLayer
});
var EARTH$2 = 40075016.68557849;
var mercX$2 = (lon) => lon / 360 + .5;
var mercY$2 = (lat) => .5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
var muOf = (lat) => 1 / (EARTH$2 * Math.cos(lat * Math.PI / 180));
var fnv1a$1 = (s) => {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	return h >>> 0;
};
var LOTTE = [127.102659, 37.512537];
var sub$1 = (a, b) => [
	a[0] - b[0],
	a[1] - b[1],
	a[2] - b[2]
];
var add = (a, b) => [
	a[0] + b[0],
	a[1] + b[1],
	a[2] + b[2]
];
var mul = (a, k) => [
	a[0] * k,
	a[1] * k,
	a[2] * k
];
var cross$1 = (a, b) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
var norm$1 = (a) => {
	const l = Math.hypot(a[0], a[1], a[2]) || 1;
	return [
		a[0] / l,
		a[1] / l,
		a[2] / l
	];
};
var STILL = { mode: 0 };
var SPIN = { mode: 1 };
var LIFT = { mode: 3 };
var wheel = (piv) => ({
	mode: 2,
	piv
});
var orbit = (piv, arm) => ({
	mode: 4,
	piv,
	arm
});
var Mesh = class {
	constructor() {
		this.d = [];
		this.tris = 0;
	}
	v(C, p, n, o) {
		let a, b;
		if (C.mode === 1) {
			a = p;
			b = [
				0,
				0,
				0
			];
		} else if (C.mode === 2) {
			a = sub$1(p, C.piv);
			b = C.piv;
		} else if (C.mode === 4) {
			a = C.arm;
			b = add(C.piv, p);
		} else {
			a = [
				0,
				0,
				0
			];
			b = p;
		}
		this.d.push(a[0], a[1], a[2], b[0], b[1], b[2], n[0], n[1], n[2], o.slot, C.mode, o.sel || 0, o.shade || 0);
	}
	tri(C, A, B, D, nA, nB, nD, o) {
		this.v(C, A, nA, o);
		this.v(C, B, nB, o);
		this.v(C, D, nD, o);
		this.tris++;
	}
	quad(C, A, B, D, E, nA, nB, nD, nE, o) {
		this.tri(C, A, B, D, nA, nB, nD, o);
		this.tri(C, A, D, E, nA, nD, nE, o);
	}
	fan(C, c, pts, n, o) {
		for (let i = 0; i < pts.length; i++) this.tri(C, c, pts[i], pts[(i + 1) % pts.length], n, n, n, o);
	}
	buffer() {
		return new Float32Array(this.d);
	}
};
function tube(M, C, p0, p1, rad, seg, o, cap0, cap1) {
	const u = norm$1(sub$1(p1, p0));
	const a = norm$1(cross$1(u, Math.abs(u[2]) < .9 ? [
		0,
		0,
		1
	] : [
		1,
		0,
		0
	])), b = cross$1(u, a), ring = [];
	for (let i = 0; i < seg; i++) {
		const t = i / seg * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t);
		ring.push(norm$1([
			a[0] * c + b[0] * s,
			a[1] * c + b[1] * s,
			a[2] * c + b[2] * s
		]));
	}
	for (let i = 0; i < seg; i++) {
		const n0 = ring[i], n1 = ring[(i + 1) % seg];
		M.quad(C, add(p0, mul(n0, rad)), add(p0, mul(n1, rad)), add(p1, mul(n1, rad)), add(p1, mul(n0, rad)), n0, n1, n1, n0, o);
	}
	if (cap0) M.fan(C, p0, ring.map((n) => add(p0, mul(n, rad))).reverse(), mul(u, -1), o);
	if (cap1) M.fan(C, p1, ring.map((n) => add(p1, mul(n, rad))), u, o);
}
function cone(M, C, z0, r0, z1, r1, seg, o, alt, blk = 8) {
	const dr = r1 - r0, dz = z1 - z0, nl = Math.hypot(dr, dz) || 1, nr = dz / nl, nz = -dr / nl;
	for (let i = 0; i < seg; i++) {
		const t0 = i / seg * 2 * Math.PI, t1 = (i + 1) / seg * 2 * Math.PI, oo = alt != null && Math.floor(i * blk / seg) % 2 ? {
			...o,
			slot: alt
		} : o;
		const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
		const n0 = [
			c0 * nr,
			s0 * nr,
			nz
		], n1 = [
			c1 * nr,
			s1 * nr,
			nz
		];
		if (r0 === 0) M.tri(C, [
			0,
			0,
			z0
		], [
			c1 * r1,
			s1 * r1,
			z1
		], [
			c0 * r1,
			s0 * r1,
			z1
		], n0, n1, n0, oo);
		else if (r1 === 0) M.tri(C, [
			c0 * r0,
			s0 * r0,
			z0
		], [
			c1 * r0,
			s1 * r0,
			z0
		], [
			0,
			0,
			z1
		], n0, n1, n0, oo);
		else M.quad(C, [
			c0 * r0,
			s0 * r0,
			z0
		], [
			c1 * r0,
			s1 * r0,
			z0
		], [
			c1 * r1,
			s1 * r1,
			z1
		], [
			c0 * r1,
			s0 * r1,
			z1
		], n0, n1, n1, n0, oo);
	}
}
function disc(M, C, z, rad, seg, o, dir = 1) {
	const n = [
		0,
		0,
		dir
	], pts = [];
	for (let i = 0; i < seg; i++) {
		const t = (dir > 0 ? i : seg - i) / seg * 2 * Math.PI;
		pts.push([
			Math.cos(t) * rad,
			Math.sin(t) * rad,
			z
		]);
	}
	M.fan(C, [
		0,
		0,
		z
	], pts, n, o);
}
function band$1(M, C, z0, z1, ri, ro, seg, o, alt, blk = 8) {
	for (let i = 0; i < seg; i++) {
		const t0 = i / seg * 2 * Math.PI, t1 = (i + 1) / seg * 2 * Math.PI, oo = alt != null && Math.floor(i * blk / seg) % 2 ? {
			...o,
			slot: alt
		} : o;
		const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
		const O0 = [c0 * ro, s0 * ro], O1 = [c1 * ro, s1 * ro], I0 = [c0 * ri, s0 * ri], I1 = [c1 * ri, s1 * ri];
		M.quad(C, [...I0, z1], [...I1, z1], [...O1, z1], [...O0, z1], [
			0,
			0,
			1
		], [
			0,
			0,
			1
		], [
			0,
			0,
			1
		], [
			0,
			0,
			1
		], oo);
		M.quad(C, [...O0, z0], [...O1, z0], [...I1, z0], [...I0, z0], [
			0,
			0,
			-1
		], [
			0,
			0,
			-1
		], [
			0,
			0,
			-1
		], [
			0,
			0,
			-1
		], oo);
		M.quad(C, [...O0, z0], [...O0, z1], [...O1, z1], [...O1, z0], [
			c0,
			s0,
			0
		], [
			c0,
			s0,
			0
		], [
			c1,
			s1,
			0
		], [
			c1,
			s1,
			0
		], oo);
		M.quad(C, [...I1, z0], [...I1, z1], [...I0, z1], [...I0, z0], [
			-c1,
			-s1,
			0
		], [
			-c1,
			-s1,
			0
		], [
			-c0,
			-s0,
			0
		], [
			-c0,
			-s0,
			0
		], oo);
	}
}
function box$2(M, C, c, hx, hy, hz, yaw, o) {
	const ca = Math.cos(yaw), sa = Math.sin(yaw);
	box3(M, C, c, [
		ca,
		sa,
		0
	], [
		-sa,
		ca,
		0
	], [
		0,
		0,
		1
	], hx, hy, hz, o);
}
function box3(M, C, c, X, Y, Z, hx, hy, hz, o) {
	const P = (i, j, k) => [
		0,
		1,
		2
	].map((d) => c[d] + X[d] * hx * i + Y[d] * hy * j + Z[d] * hz * k);
	const face = (n, a, b, d, e) => M.quad(C, a, b, d, e, n, n, n, n, o);
	face(X, P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1));
	face(mul(X, -1), P(-1, 1, -1), P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1));
	face(Y, P(1, 1, -1), P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1));
	face(mul(Y, -1), P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1));
	face(Z, P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1));
	face(mul(Z, -1), P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1), P(-1, -1, -1));
}
function truss(M, C, p0, p1, w, n, rad, o) {
	const u = norm$1(sub$1(p1, p0)), a = norm$1(cross$1(u, Math.abs(u[2]) < .9 ? [
		0,
		0,
		1
	] : [
		1,
		0,
		0
	])), b = cross$1(u, a);
	const off = (k) => {
		const t = k / 3 * 2 * Math.PI;
		return add(mul(a, Math.cos(t) * w), mul(b, Math.sin(t) * w));
	};
	const at = (k, f) => add(add(p0, mul(sub$1(p1, p0), f)), off(k));
	for (let k = 0; k < 3; k++) tube(M, C, at(k, 0), at(k, 1), rad, 4, o, false, false);
	for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) tube(M, C, at(k, i / n), at((k + 1) % 3, (i + 1) / n), rad * .55, 3, o, false, false);
}
function torusY(M, C, c, R, t, nMaj, nMin, o) {
	const pt = (i, j) => {
		const a = i / nMaj * 2 * Math.PI, b = j / nMin * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
		return [[
			c[0] + (R + t * cb) * ca,
			c[1] + t * sb,
			c[2] + (R + t * cb) * sa
		], [
			cb * ca,
			sb,
			cb * sa
		]];
	};
	for (let i = 0; i < nMaj; i++) for (let j = 0; j < nMin; j++) {
		const [a, na] = pt(i, j), [b, nb] = pt(i + 1, j), [d, nd] = pt(i + 1, j + 1), [e, ne] = pt(i, j + 1);
		M.quad(C, a, b, d, e, na, nb, nd, ne, o);
	}
}
var CREAM = { slot: 2 };
var SHADE = { slot: 3 };
var A$3 = { slot: 0 };
var B = { slot: 1 };
var RED = { slot: 4 };
var GOLD_TONE = { slot: 5 };
var CREAM_TONE = { slot: 6 };
var IVORY = { slot: 7 };
var TEAL = { slot: 8 };
var mast = (s) => ({
	...s,
	sel: 1
});
function mastDetail(M, top, seg, skip = [2, 2], decks = true) {
	const free = (z) => z < skip[0] - .03 || z > skip[1] + .03;
	for (let i = 1; i < 12; i++) {
		const z = i / 12 * top;
		if (free(z)) band$1(M, STILL, z - .002, z + .002, .9, 1.1, seg, mast(SHADE));
	}
	for (const f of [.3, .58]) {
		const z = f * top;
		if (!decks || !free(z)) continue;
		band$1(M, STILL, z - .0015, z + .0015, .9, 1.45, seg * 2, mast(SHADE));
		band$1(M, STILL, z + .0015, z + .008, 1.41, 1.45, seg * 2, mast(CREAM));
		for (let k = 0; k < 6; k++) {
			const t = (k + .5) / 6 * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t);
			tube(M, STILL, [
				c,
				s,
				z - .015
			], [
				c * 1.35,
				s * 1.35,
				z - .0015
			], .04, 3, mast(SHADE), false, false);
		}
	}
	if (decks) box$2(M, STILL, [
		-1.03,
		0,
		top / 2
	], .05, .1, top / 2, 0, mast(SHADE));
}
function spoke(M, C, d, ra, ha, rb, hb, z0, z1, oa, ob) {
	const e = [-d[1], d[0]], P = (r, h, z) => [
		d[0] * r + e[0] * h,
		d[1] * r + e[1] * h,
		z
	];
	const face = (n, q) => {
		for (const [i, j, k] of [[
			0,
			1,
			2
		], [
			0,
			2,
			3
		]]) for (const x of [
			i,
			j,
			k
		]) M.v(C, q[x][0], n, q[x][1]);
		M.tris += 2;
	};
	face([
		0,
		0,
		1
	], [
		[P(ra, -ha, z1), oa],
		[P(rb, -hb, z1), ob],
		[P(rb, hb, z1), ob],
		[P(ra, ha, z1), oa]
	]);
	face([
		0,
		0,
		-1
	], [
		[P(ra, ha, z0), oa],
		[P(rb, hb, z0), ob],
		[P(rb, -hb, z0), ob],
		[P(ra, -ha, z0), oa]
	]);
	face([
		e[0],
		e[1],
		0
	], [
		[P(ra, ha, z1), oa],
		[P(rb, hb, z1), ob],
		[P(rb, hb, z0), ob],
		[P(ra, ha, z0), oa]
	]);
	face([
		-e[0],
		-e[1],
		0
	], [
		[P(ra, -ha, z0), oa],
		[P(rb, -hb, z0), ob],
		[P(rb, -hb, z1), ob],
		[P(ra, -ha, z1), oa]
	]);
}
function buildDrop(lod) {
	const M = new Mesh(), seg = lod ? 12 : 7, rs = lod ? 24 : 12, seats = lod ? 16 : 8, nb = lod ? 8 : 4;
	for (let i = 0; i < nb; i++) tube(M, STILL, [
		0,
		0,
		i / nb
	], [
		0,
		0,
		(i + 1) / nb
	], 1, seg, mast(CREAM), false, false);
	cone(M, STILL, .004, 2.5, .022, 1.5, seg, mast(SHADE));
	disc(M, STILL, .022, 1.5, seg, mast(SHADE));
	if (lod) for (let i = 0; i < 3; i++) {
		const t = i / 3 * 2 * Math.PI;
		tube(M, STILL, [
			Math.cos(t) * 1.25,
			Math.sin(t) * 1.25,
			.02
		], [
			Math.cos(t) * 1.25,
			Math.sin(t) * 1.25,
			.93
		], .17, 4, mast(SHADE));
	}
	if (lod) mastDetail(M, .93, seg, [2, 2], false);
	cone(M, STILL, .925, 1.1, .94, 2.6, seg * 2, mast(SHADE));
	cone(M, STILL, .94, 2.6, .955, 2.6, seg * 2, mast(A$3), 1, 8);
	cone(M, STILL, .955, 2.6, .966, 2.6, seg * 2, mast(SHADE));
	cone(M, STILL, .966, 2.6, .975, 2.6, seg * 2, mast(B), 0, 8);
	cone(M, STILL, .975, 2.75, .985, 1.9, seg * 2, mast(SHADE));
	disc(M, STILL, .975, 2.75, seg * 2, mast(SHADE), -1);
	cone(M, STILL, .985, 1.9, 1, 1.8, seg, mast(SHADE));
	cone(M, STILL, 1, 1.8, 1.05, 0, seg, mast(GOLD_TONE));
	band$1(M, LIFT, -.006, .03, 1.5, 1.95, seg * 2, mast(SHADE));
	for (let i = 0, n = lod ? 8 : 4; i < n; i++) {
		const t = (i + .5) / n * 2 * Math.PI;
		spoke(M, LIFT, [Math.cos(t), Math.sin(t)], 1.9, .35, .66, .02, .006, .022, mast(SHADE), SHADE);
	}
	band$1(M, LIFT, 0, .026, .64, .7, rs, A$3, 1, 8);
	const wt = Math.PI * .8 / seats * .55;
	for (let i = 0; i < seats; i++) {
		const t = (i + .5) / seats * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t), col = i % 2 ? B : A$3;
		box$2(M, LIFT, [
			c * .79,
			s * .79,
			.002
		], .09, wt, .004, t, SHADE);
		box$2(M, LIFT, [
			c * .715,
			s * .715,
			.03
		], .016, wt, .03, t, col);
		if (!lod) continue;
		box$2(M, LIFT, [
			c * .77,
			s * .77,
			.056
		], .05, wt * .55, .005, t, GOLD_TONE);
		box$2(M, LIFT, [
			c * .815,
			s * .815,
			.036
		], .006, wt * .55, .018, t, GOLD_TONE);
		for (const k of [-1, 1]) box$2(M, LIFT, [
			c * .86 - s * k * wt * .35,
			s * .86 + c * k * wt * .35,
			-.016
		], .012, wt * .16, .016, t, SHADE);
	}
	return M;
}
function buildFerris(lod) {
	const M = new Mesh(), hub = [
		0,
		0,
		.58
	], maj = lod ? 32 : 16, min = lod ? 4 : 3, cab = lod ? 12 : 8, lg = lod ? 6 : 4, sp = lod ? 12 : 8;
	for (const y of [-.085, .085]) {
		for (const x of [-.34, .34]) lod ? truss(M, STILL, [
			x,
			y,
			0
		], [
			0,
			y,
			.575
		], .016, 14, .0045, TEAL) : tube(M, STILL, [
			x,
			y,
			0
		], [
			0,
			y,
			.575
		], .018, lg, TEAL, false, false);
		box$2(M, STILL, [
			0,
			y,
			.21
		], .19, .011, .011, 0, TEAL);
	}
	box$2(M, STILL, [
		0,
		0,
		.5
	], .014, .085, .014, 0, TEAL);
	tube(M, STILL, [
		0,
		-.105,
		.58
	], [
		0,
		.105,
		.58
	], .03, lod ? 10 : 6, SHADE, true, lod === 1);
	for (const y of lod ? [-.058, .058] : [0]) torusY(M, wheel(hub), [
		0,
		y,
		.58
	], .5, .005, maj, min, {
		...IVORY,
		sel: 2
	});
	if (lod) for (let i = 0; i < maj; i++) {
		const t0 = i / maj * 2 * Math.PI, t1 = (i + 1) / maj * 2 * Math.PI;
		tube(M, wheel(hub), [
			Math.cos(t0) * .5,
			-.058,
			.58 + Math.sin(t0) * .5
		], [
			Math.cos(t1) * .5,
			.058,
			.58 + Math.sin(t1) * .5
		], .0035, 3, {
			...IVORY,
			sel: 2
		}, false, false);
	}
	for (let i = 0; i < sp; i++) {
		const t = i / sp * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t);
		tube(M, wheel(hub), [
			0,
			0,
			.58
		], [
			c * .49,
			0,
			.58 + s * .49
		], lod ? .009 : .013, 4, CREAM, false, false);
		if (lod) for (const y of [-.058, .058]) tube(M, wheel(hub), [
			c * .2,
			y * .36,
			.58 + s * .2
		], [
			c * .49,
			y,
			.58 + s * .49
		], .006, 3, CREAM, false, false);
	}
	for (let i = 0; i < cab; i++) {
		const t = i / cab * 2 * Math.PI, C = orbit(hub, [
			Math.cos(t) * .5,
			0,
			Math.sin(t) * .5
		]);
		const col = i / cab < .5 ? CREAM_TONE : i / cab < 10 / 12 ? RED : GOLD_TONE;
		if (!lod) box$2(M, C, [
			0,
			0,
			-.072
		], .0275, .0325, .04, 0, col);
		else {
			box$2(M, C, [
				0,
				0,
				-.094
			], .0275, .0325, .018, 0, col);
			box$2(M, C, [
				0,
				0,
				-.06
			], .0255, .0305, .016, 0, SHADE);
			for (const [x, y] of [
				[-1, -1],
				[1, -1],
				[1, 1],
				[-1, 1]
			]) box$2(M, C, [
				x * .0262,
				y * .0312,
				-.06
			], .0018, .0018, .016, 0, col);
			box$2(M, C, [
				0,
				0,
				-.042
			], .029, .034, .0025, 0, col);
			cone(M, C, -.0395, .044, -.026, 0, 4, col);
			box$2(M, C, [
				0,
				0,
				-.018
			], .007, .007, .012, 0, SHADE);
			box$2(M, C, [
				0,
				0,
				-.115
			], .024, .03, .004, 0, SHADE);
		}
	}
	return M;
}
function buildSwing(lod) {
	const M = new Mesh(), seg = lod ? 10 : 6, cs = PARK_DEFAULTS.rides.swingSides, n = lod ? 12 : 8;
	tube(M, STILL, [
		0,
		0,
		0
	], [
		0,
		0,
		.9
	], 1, seg, mast(CREAM), false, false);
	cone(M, STILL, .004, 2.4, .02, 1.4, seg, mast(SHADE));
	disc(M, STILL, .02, 1.4, seg, mast(SHADE));
	cone(M, STILL, .9, 1.2, .93, 0, seg, mast(B));
	if (lod) mastDetail(M, .9, seg, [.63, .82]);
	cone(M, SPIN, .775, 1, .818, .13, cs, A$3, 1, cs);
	disc(M, SPIN, .818, .13, cs, CREAM_TONE);
	disc(M, SPIN, .772, 1, cs, SHADE, -1);
	cone(M, SPIN, .765, .98, .775, 1, cs, GOLD_TONE);
	if (lod) {
		const k = cs * 2;
		for (let i = 0; i < k; i++) {
			const t0 = i / k * 2 * Math.PI, t1 = (i + 1) / k * 2 * Math.PI, tm = (t0 + t1) / 2, n0 = [
				Math.cos(tm),
				Math.sin(tm),
				0
			];
			M.tri(SPIN, [
				Math.cos(t0),
				Math.sin(t0),
				.765
			], [
				Math.cos(t1),
				Math.sin(t1),
				.765
			], [
				Math.cos(tm) * .995,
				Math.sin(tm) * .995,
				.712
			], n0, n0, n0, i % 2 ? A$3 : B);
			M.tri(SPIN, [
				Math.cos(t1) * .99,
				Math.sin(t1) * .99,
				.765
			], [
				Math.cos(t0) * .99,
				Math.sin(t0) * .99,
				.765
			], [
				Math.cos(tm) * .985,
				Math.sin(tm) * .985,
				.712
			], mul(n0, -1), mul(n0, -1), mul(n0, -1), SHADE);
		}
		cone(M, SPIN, .818, .16, .826, .12, cs, GOLD_TONE);
		cone(M, SPIN, .826, .12, .862, 0, cs, GOLD_TONE);
	}
	for (let i = 0; i < n; i++) {
		const t = i / n * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t), sx = -s, sy = c;
		if (lod) for (const e of [-1, 1]) tube(M, SPIN, [
			c * .9 + sx * e * .05,
			s * .9 + sy * e * .05,
			.768
		], [
			c * 1.06 + sx * e * .07,
			s * 1.06 + sy * e * .07,
			.636
		], .005, 3, TEAL, false, false);
		else tube(M, SPIN, [
			c * .9,
			s * .9,
			.768
		], [
			c * 1.06,
			s * 1.06,
			.636
		], .006, 4, TEAL, false, false);
		box$2(M, SPIN, [
			c * 1.06,
			s * 1.06,
			.618
		], .085, .075, .016, t, RED);
		box$2(M, SPIN, [
			c * 1.115,
			s * 1.115,
			.646
		], .014, .07, .03, t, RED);
		if (lod) for (const e of [-1, 1]) box$2(M, SPIN, [
			c * 1.065 + sx * e * .07,
			s * 1.065 + sy * e * .07,
			.632
		], .06, .006, .012, t, GOLD_TONE);
	}
	return M;
}
function buildSaucer(lod) {
	const M = new Mesh(), seg = lod ? 10 : 6, ds = lod ? 32 : 16, n = lod ? 24 : 12;
	tube(M, STILL, [
		0,
		0,
		0
	], [
		0,
		0,
		.95
	], 1, seg, mast(CREAM), false, false);
	cone(M, STILL, .004, 2.4, .02, 1.4, seg, mast(SHADE));
	disc(M, STILL, .02, 1.4, seg, mast(SHADE));
	if (lod) mastDetail(M, .95, seg, [.72, .95]);
	cone(M, STILL, .735, .1, .8, .96, ds, TEAL);
	if (lod) for (let i = 0; i < 8; i++) {
		const t = (i + .5) / 8 * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t);
		tube(M, STILL, [
			c * .12,
			s * .12,
			.733
		], [
			c * .95,
			s * .95,
			.7975
		], .012, 3, SHADE, false, false);
	}
	cone(M, STILL, .8, .96, .804, 1, ds, TEAL);
	cone(M, STILL, .804, 1, .84, 1, ds, SHADE);
	cone(M, STILL, .84, 1, .843, 1.01, ds, GOLD_TONE);
	cone(M, STILL, .843, 1.01, .848, .94, ds, A$3);
	cone(M, STILL, .848, .94, .862, .8, ds, CREAM_TONE);
	disc(M, STILL, .862, .8, ds, CREAM_TONE);
	if (lod) band$1(M, STILL, .862, .869, .74, .755, ds, GOLD_TONE);
	cone(M, STILL, .862, .55, .905, 0, lod ? 16 : 8, CREAM_TONE);
	for (let i = 0; i < n; i++) {
		const t = i / n * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t);
		box$2(M, SPIN, [
			c * 1.004,
			s * 1.004,
			.822
		], .006, .012, .018, t, CREAM_TONE);
	}
	return M;
}
var Bulbs = class {
	constructor() {
		this.d = [];
		this.n = 0;
	}
	at(C, p, col, tier, sel, param = 0, role = 0) {
		let a, b;
		if (C.mode === 1) {
			a = p;
			b = [
				0,
				0,
				0
			];
		} else if (C.mode === 2) {
			a = sub$1(p, C.piv);
			b = C.piv;
		} else if (C.mode === 4) {
			a = C.arm;
			b = add(C.piv, p);
		} else {
			a = [
				0,
				0,
				0
			];
			b = p;
		}
		this.d.push(a[0], a[1], a[2], b[0], b[1], b[2], col, C.mode, sel, tier, param, role);
		this.n++;
	}
	ring(C, n, rad, z, col0, tier, sel, role) {
		for (let i = 0; i < n; i++) {
			const t = i / n * 2 * Math.PI;
			this.at(C, [
				Math.cos(t) * rad,
				Math.sin(t) * rad,
				z
			], col0(i), tier, sel, i / n, role);
		}
	}
	buffer() {
		return new Float32Array(this.d);
	}
};
var bulbCol = (i) => i % 5 === 0 ? 1 : 0;
var GARLANDS = 4;
function buildBulbs(kind) {
	const B = new Bulbs(), hub = [
		0,
		0,
		.58
	];
	if (kind === "ferris") for (let i = 0; i < 64; i++) {
		const t = i / 64 * 2 * Math.PI;
		B.at(wheel(hub), [
			Math.cos(t) * .51,
			0,
			.58 + Math.sin(t) * .51
		], bulbCol(i), 0, 0, i / 64, 1);
	}
	else if (kind === "swing") B.ring(SPIN, 40, 1.01, .777, bulbCol, 0, 0, 1);
	else if (kind === "saucer") B.ring(STILL, 40, 1.01, .8275, bulbCol, 0, 0, 1);
	else B.ring(STILL, 24, 1.9, 1, bulbCol, 0, 1, 1);
	return B;
}
function buildWire() {
	const d = [];
	const put = (dir, t) => d.push(0, 0, 0, dir[0], dir[1], 0, 0, 0, 0, 2, t, 2);
	for (let g = 0; g < GARLANDS; g++) {
		const a = g / GARLANDS * 2 * Math.PI, dir = [Math.cos(a), Math.sin(a)];
		for (let j = 0; j < 12; j++) {
			put(dir, j / 12);
			put(dir, (j + 1) / 12);
		}
		d.push(0, 0, 0, dir[0], dir[1], 0, 0, 0, 0, 2, 1, 4);
		put(dir, 1);
	}
	return new Float32Array(d);
}
var RIDE_DIMENSIONS = `
vec3 rideDimensions(vec3 p,vec4 size,vec4 anim,float sel){
  if(anim.z>70.&&anim.z<80.&&sel>1.5){
    float k=clamp(size.x*.01,${PARK_DEFAULTS.rides.rimM[0]},${PARK_DEFAULTS.rides.rimM[1]})/(size.x*.01);
    vec2 d=vec2(p.x,p.z-size.y*.58);float r=length(d);
    d*=((r-size.x*.5)*k+size.x*.5)/max(r,1e-6);p.x=d.x;p.z=d.y+size.y*.58;
    float y=abs(p.y)>size.x*.03?sign(p.y)*size.x*.058:0.;p.y=y+(p.y-y)*k;
  }
  if(anim.z<21.&&p.z>size.y)p.z=size.y+(p.z-size.y)*min(size.y*${PARK_DEFAULTS.rides.crownHeightRatio},${PARK_DEFAULTS.rides.crownHeightM}.)/(size.y*.05);
  if(anim.z>89.&&sel<.5&&p.z>size.y*.8)p.z=size.y*.8+(p.z-size.y*.8)*clamp(size.y*${PARK_DEFAULTS.rides.saucerThicknessRatio},${PARK_DEFAULTS.rides.saucerThicknessM[0]}.,${PARK_DEFAULTS.rides.saucerThicknessM[1]}.)/(size.y*.055);
  return p;
}`;
var RIDE_POINT = `
${RIDE_DIMENSIONS}
vec3 ridePoint(vec3 av, vec3 aw, float m, float sel, float tt, vec4 iS, vec4 iA){
  float sxy = sel > .5 && sel < 1.5 ? iS.z : iS.x, sz = iS.y, p6 = 6.283185307;
  vec3 v = vec3(av.xy * sxy, av.z * sz), w = vec3(aw.xy * sxy, aw.z * sz), p;
  if (m < .5) p = v + w;
  else if (m < 1.5){ float g = p6 * fract(tt / iA.z), c = cos(g), s = sin(g);
    p = vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z) + w; }
  else if (m < 2.5){ float g = p6 * fract(tt / iA.z), c = cos(g), s = sin(g);
    p = vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c) + w; }
  else if (m < 3.5){ float u = fract(tt / 20.) * 20., f;
    if (u < 12.) f = smoothstep(0., 1., u / 12.);
    else if (u < 14.) f = 1.;
    else if (u < 18.){ float q = (u - 14.) * .25; f = 1. - q * q * (2. - q); }
    else f = 0.;
    p = v + w; p.z += (.15 + .67 * f) * sz; }
  else { float g = p6 * fract(tt / iA.z), c = cos(g), s = sin(g);
    p = vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c) + w; }
  p=rideDimensions(p,iS,iA,sel);
  float yc = cos(iA.w), ys = sin(iA.w);
  return vec3(p.x * yc - p.y * ys, p.x * ys + p.y * yc, p.z);
}`;
var Neon = class {
	constructor() {
		this.d = [];
		this.n = 0;
	}
	seg(C, p0, p1, { sel = 0, tier = 0, param = 0 } = {}) {
		const A = vw(C, p0), B = vw(C, p1);
		for (const [t, side] of [
			[0, -1],
			[0, 1],
			[1, 1],
			[0, -1],
			[1, 1],
			[1, -1]
		]) {
			this.d.push(A[0][0], A[0][1], A[0][2], A[1][0], A[1][1], A[1][2], B[0][0], B[0][1], B[0][2], B[1][0], B[1][1], B[1][2], param, C.mode, sel, tier, t, side);
			this.n++;
		}
	}
	loop(C, n, rad, z, o, plane) {
		for (let i = 0; i < n; i++) {
			const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, P = (t) => plane ? [
				Math.cos(t) * rad,
				0,
				z + Math.sin(t) * rad
			] : [
				Math.cos(t) * rad,
				Math.sin(t) * rad,
				z
			];
			this.seg(C, P(a), P(b), {
				...o,
				param: i / n
			});
		}
	}
	buffer() {
		return new Float32Array(this.d);
	}
};
function vw(C, p) {
	if (C.mode === 1) return [p, [
		0,
		0,
		0
	]];
	if (C.mode === 2) return [sub$1(p, C.piv), C.piv];
	if (C.mode === 4) return [C.arm, add(C.piv, p)];
	return [[
		0,
		0,
		0
	], p];
}
function buildNeon(kind) {
	const N = new Neon();
	if (kind === "drop") N.loop(STILL, 24, 1.9, 1, { sel: 1 }, false);
	else if (kind === "saucer") N.loop(STILL, 48, 1.02, .8275, {}, false);
	else if (kind === "swing") N.loop(SPIN, 8, 1.01, .777, {}, false);
	else N.loop(wheel([
		0,
		0,
		.58
	]), 48, .505, .58, {}, true);
	return N;
}
var KINDS = [
	"drop",
	"ferris",
	"swing",
	"saucer"
];
var INSTANCE_FLOATS = 19;
var INST$2 = [
	[4, 3],
	[5, 4],
	[6, 4],
	[7, 4],
	[8, 4]
];
var BUILD = {
	drop: buildDrop,
	ferris: buildFerris,
	swing: buildSwing,
	saucer: buildSaucer
};
var RIDE_PROJECT = `
vec4 rideProject(vec3 p){ return u_matrix * vec4(i_org + p * i_s.w, 1.); }
`;
var VS$6 = `#version 300 es
layout(location=0) in vec3 a_v;      // turned by the animation
layout(location=1) in vec3 a_w;      // not turned
layout(location=2) in vec3 a_n;
layout(location=3) in vec4 a_k;      // colour slot, rot mode, xy-scale pick, shade bias
layout(location=4) in vec3 i_org;    // mercator xyz, local xy origin taken off; z is the site's base altitude
layout(location=5) in vec4 i_s;      // Sxy, Sz, Smast (metres), mercator units a metre
layout(location=6) in vec4 i_a;      // phase s, rate (0 frozen), period s, yaw
layout(location=7) in vec4 i_c;      // palette index: ride A, ride B, structure, structure shade
uniform mat4 u_matrix; uniform float u_time; uniform vec3 u_pal[10]; uniform vec3 u_light; uniform vec2 u_lit;
out vec3 v_col; out vec3 v_n; out vec3 v_wp; out vec3 v_obj; flat out vec2 v_part;
${RIDE_PROJECT}
${RIDE_DIMENSIONS}
void main(){
  float sxy = a_k.z > .5 && a_k.z < 1.5 ? i_s.z : i_s.x, sz = i_s.y;
  vec3 v = vec3(a_v.xy*sxy, a_v.z*sz), w = vec3(a_w.xy*sxy, a_w.z*sz);
  vec3 n = vec3(a_n.xy/sxy, a_n.z/sz);                       // the inverse transpose of a diagonal scale
  float tt = u_time*i_a.y + i_a.x, m = a_k.y, p6 = 6.283185307;
  vec3 p;
  if(m < .5) p = v + w;
  else if(m < 1.5){ float g = p6*fract(tt/i_a.z), c = cos(g), s = sin(g);   // about the mast
    p = vec3(v.x*c - v.y*s, v.x*s + v.y*c, v.z) + w; n = vec3(n.x*c - n.y*s, n.x*s + n.y*c, n.z); }
  else if(m < 2.5){ float g = p6*fract(tt/i_a.z), c = cos(g), s = sin(g);   // about the wheel hub
    p = vec3(v.x*c + v.z*s, v.y, -v.x*s + v.z*c) + w; n = vec3(n.x*c + n.z*s, n.y, -n.x*s + n.z*c); }
  else if(m < 3.5){                                                         // the drop tower: 12 s up, 2, 4 s down, 2
    float u = fract(tt/20.)*20., f;
    if(u < 12.) f = smoothstep(0., 1., u/12.);
    else if(u < 14.) f = 1.;
    else if(u < 18.){ float t = (u - 14.)*.25; f = 1. - t*t*(2. - t); }
    else f = 0.;
    p = v + w; p.z += (.15 + .67*f)*sz; }
  else { float g = p6*fract(tt/i_a.z), c = cos(g), s = sin(g);              // orbits the hub, stays upright
    p = vec3(v.x*c + v.z*s, v.y, -v.x*s + v.z*c) + w; }
  p=rideDimensions(p,i_s,i_a,a_k.z);
  float yc = cos(i_a.w), ys = sin(i_a.w);
  p = vec3(p.x*yc - p.y*ys, p.x*ys + p.y*yc, p.z);
  n = vec3(n.x*yc - n.y*ys, n.x*ys + n.y*yc, n.z);
  gl_Position = rideProject(p);
  int ci = int(a_k.x >= 4. ? a_k.x - 4. : a_k.x < .5 ? i_c.x : a_k.x < 1.5 ? i_c.y : a_k.x < 2.5 ? i_c.z : i_c.w);
  float nl = length(n);
  v_n = nl > 1e-20 ? n / nl : vec3(0., 0., 1.);   // never normalize a zero: a NaN colour rasterizes differently every frame
  v_col = u_pal[ci] * (1. + a_k.w);
  v_wp = i_org + p * i_s.w;                       // 조각의 자리(메르카토르, 기준점 O 를 뺀 값): 보는 방향 계산용
  v_obj = v + w;                                  // 움직이기 전 미터 좌표: 무늬가 부품과 함께 돈다
  v_part = vec2(a_k.x < 1.5 || abs(a_k.x - 4.) < .5 || abs(a_k.x - 6.) < .5 ? 0. : 1., a_k.z);   // 0 칠한 판(놀이기구 색 · 빨강 · 크림) · 1 쇠 구조; 기둥(1) · 바퀴 테(2)
}`;
var FS$4 = `#version 300 es
precision highp float;
in vec3 v_col; in vec3 v_n; in vec3 v_wp; in vec3 v_obj; flat in vec2 v_part;
uniform vec3 u_light; uniform vec2 u_lit; uniform vec3 u_eye;
out vec4 o;
float seam(float x, float period, float width){ float f = abs(fract(x / period + .5) - .5) * period, w = fwidth(x); return 1. - smoothstep(width, width + w * 1.5, f); }
void main(){
  vec3 n = normalize(v_n);
  vec3 V = normalize(u_eye - v_wp), L = u_light, H = normalize(L + V);
  float metal = v_part.x, dif = max(dot(n, L), 0.), day = u_lit.y / .22;
  float sky = mix(.82, 1.06, n.z * .5 + .5);                                  // 위를 보는 면은 하늘빛, 아래는 땅 반사
  vec3 c = v_col * (u_lit.x * sky + u_lit.y * dif);
  float pat = 0.;
  if(v_part.y > .5 && v_part.y < 1.5){                                        // 기둥: 철판 이음매 · 볼트 줄
    float ang = atan(v_obj.y, v_obj.x) * 1.2732395;                            // 8쪽(한 바퀴 = 8)
    pat = max(seam(v_obj.z, 4., .06), seam(ang, 1., .012)) * .16;
    pat += seam(v_obj.z + 2., 4., .03) * seam(ang * 6., 1., .06) * .1;
    pat *= 1. - smoothstep(.15, .35, fwidth(v_obj.z) / 4.);                    // 이음매가 화면에서 6 px 아래로 촘촘해지면 흐리게(멀리서 벽돌처럼 보였다)
  }                                                                           // 칠한 판에는 무늬 없이(이음매를 넣으면 벽돌처럼 보였다)
  c *= 1. - pat;
  c *= mix(.72, 1., smoothstep(0., 5., v_obj.z));                             // 땅 가까이 그늘
  float sh = metal > .5 ? 48. : 22., ks = (metal > .5 ? .38 : .16) * day;      // 반짝임: 쇠는 좁고 세게, 칠한 판은 넓고 약하게
  c += vec3(1., .97, .9) * ks * pow(max(dot(n, H), 0.), sh) * step(0., dot(n, L));
  float fr = pow(1. - max(dot(n, V), 0.), 4.);                                 // 비스듬한 면에 비치는 하늘
  c = mix(c, vec3(.78, .86, .95) * (u_lit.x + u_lit.y), fr * (metal > .5 ? .22 : .1) * day);
  o = vec4(clamp(c, 0., 1.), 1.);
}`;
var BULB_VS = `#version 300 es
layout(location=0) in vec3 a_v;
layout(location=1) in vec3 a_w;
layout(location=2) in vec4 a_k;      // bulb colour 0-3, rot mode, xy-scale pick, tier
layout(location=3) in vec2 a_e;      // parameter, role (0 plain · 1 rim · 2 garland · 3 Lotte's extra strings · 4 garland pole foot)
layout(location=4) in vec3 i_org;
layout(location=5) in vec4 i_s;
layout(location=6) in vec4 i_a;
layout(location=8) in vec4 i_n;      // garlands on, collar height m, pole radius m, the ride's place in the accent colours
uniform mat4 u_matrix; uniform float u_time, u_size, u_core, u_tier, u_thin, u_anim, u_bright, u_neonOn;
uniform vec3 u_pal[8];
out vec3 v_rgb; out vec2 v_mix;
${RIDE_PROJECT}
${BULB_TWINKLE}
${RIDE_DIMENSIONS}
void kill(){ gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; }
void main(){
  float role = a_e.y, tier = a_k.w;
  if (tier < -.5) { if (u_neonOn > .5) { kill(); return; } tier = -tier - 1.; }   // a row the neon replaces
  if (tier > u_tier + .5) { kill(); return; }
  bool garland = role > 1.5 && role < 2.5 || role > 3.5;                  // the string, and the little pole at its end
  if (garland && i_n.x < .5) { kill(); return; }                          // Lotte has the spiral round it: no garlands
  if (role > 2.5 && role < 3.5 && i_n.x > .5) { kill(); return; }         // the two extra mast strings are Lotte's only
  if (u_thin > 1.5 && mod(float(gl_VertexID), u_thin) >= .5) { kill(); return; }
  float tt = u_time * i_a.y + i_a.x, p6 = 6.283185307;
  vec3 p;
  if (garland) {                                                           // worked straight in metres: a collar on the mast
    vec2 dir = a_v.xy + a_w.xy;                                            // down and out to a 6 m pole, with a sag in the middle
    float t = a_e.x;
    p = mix(vec3(0., 0., i_n.y), vec3(dir * i_n.z, 6.), t);
    if (role > 3.5) p.z = 0.;                                              // the pole's foot, on the ground under the string's end
    else p.z -= 16. * t * (1. - t);                                        // about 4 m of sag
  } else {
    float sxy = a_k.z > .5 ? i_s.z : i_s.x, sz = i_s.y, m = a_k.y;
    vec3 v = vec3(a_v.xy * sxy, a_v.z * sz), w = vec3(a_w.xy * sxy, a_w.z * sz);
    if (m < .5) p = v + w;
    else if (m < 1.5){ float g = p6 * fract(tt / i_a.z), c = cos(g), sn = sin(g);
      p = vec3(v.x * c - v.y * sn, v.x * sn + v.y * c, v.z) + w; }
    else if (m < 2.5){ float g = p6 * fract(tt / i_a.z), c = cos(g), sn = sin(g);
      p = vec3(v.x * c + v.z * sn, v.y, -v.x * sn + v.z * c) + w; }
    else if (m < 3.5){ float u = fract(tt / 20.) * 20., f;
      if (u < 12.) f = smoothstep(0., 1., u / 12.);
      else if (u < 14.) f = 1.;
      else if (u < 18.){ float q = (u - 14.) * .25; f = 1. - q * q * (2. - q); }
      else f = 0.;
      p = v + w; p.z += (.15 + .67 * f) * sz; }
    else { float g = p6 * fract(tt / i_a.z), c = cos(g), sn = sin(g);
      p = vec3(v.x * c + v.z * sn, v.y, -v.x * sn + v.z * c) + w; }
  }
  p=rideDimensions(p,i_s,i_a,a_k.z);
  float yc = cos(i_a.w), ys = sin(i_a.w);
  p = vec3(p.x * yc - p.y * ys, p.x * ys + p.y * yc, p.z);
  gl_Position = rideProject(p);
  gl_Position.z -= 3.5e-4 * gl_Position.w;                                 // a hair in front of the surface it is fixed to
  gl_PointSize = u_size;
  float b = u_bright;
  if (role > .5 && role < 1.5) b *= .70 + .30 * (.5 + .5 * cos(p6 * (a_e.x - u_time * u_anim / 12.)));   // one slow wave round the rim every 12 s
  b *= twinkle(hash1(float(gl_VertexID) * .19 + i_a.x * .77), u_time, u_anim);
  v_rgb = u_pal[a_k.x < .5 ? 0 : 1 + int(mod(a_k.x - 1. + i_n.w, 7.))];   // every ride starts the accents at its own place
  v_mix = vec2(u_core, b);
}`;
var NEON_VS = `#version 300 es
layout(location=0) in vec3 a_v;      // the segment's first end, turned / not turned
layout(location=1) in vec3 a_w;
layout(location=2) in vec3 a_v2;     // its second end
layout(location=3) in vec3 a_w2;
layout(location=9) in vec4 a_g;      // place round the loop, rot mode, xy-scale pick, tier
layout(location=10) in vec2 a_e;     // along the segment, across it
layout(location=4) in vec3 i_org;
layout(location=5) in vec4 i_s;
layout(location=6) in vec4 i_a;
uniform mat4 u_matrix; uniform float u_time, u_half, u_core, u_tier, u_chase, u_anim;
uniform vec2 u_vp; uniform vec3 u_neon;
out vec3 v_rgb; out vec3 v_mix;
${RIDE_PROJECT}
${RIDE_POINT}
${RIBBON}
void main(){
  if (a_g.w > u_tier + .5) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float tt = u_time * i_a.y + i_a.x;
  vec3 A = ridePoint(a_v, a_w, a_g.y, a_g.z, tt, i_s, i_a);
  vec3 B = ridePoint(a_v2, a_w2, a_g.y, a_g.z, tt, i_s, i_a);
  vec4 cA = rideProject(A);
  vec4 cB = rideProject(B);
  gl_Position = ribbon(cA, cB, a_e.x, a_e.y, u_half, u_vp);
  gl_Position.z -= 3.5e-4 * gl_Position.w;     // a hair in front of the surface it is fixed to
  float b = .80;
  if (u_chase > .5) b += .55 * smoothstep(.15, 0., fract(a_g.x - u_time * u_anim / 14.));   // one bright length, once round every 14 s
  v_rgb = u_neon; v_mix = vec3(a_e.y, u_core, b);
}`;
var WIRE_FS = `#version 300 es
precision highp float; uniform vec4 u_wire; out vec4 o;
void main(){ o = vec4(u_wire.rgb * u_wire.a, u_wire.a); }`;
var SUN$1 = norm$1([
	-.3,
	.46,
	.84
]);
function eyeOf(m) {
	const a = Array.from(m), inv = new Array(16);
	inv[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10];
	inv[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10];
	inv[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9];
	inv[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9];
	inv[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10];
	inv[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10];
	inv[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9];
	inv[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9];
	inv[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6];
	inv[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6];
	inv[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5];
	inv[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5];
	inv[3] = -a[1] * a[6] * a[11] + a[1] * a[7] * a[10] + a[5] * a[2] * a[11] - a[5] * a[3] * a[10] - a[9] * a[2] * a[7] + a[9] * a[3] * a[6];
	inv[7] = a[0] * a[6] * a[11] - a[0] * a[7] * a[10] - a[4] * a[2] * a[11] + a[4] * a[3] * a[10] + a[8] * a[2] * a[7] - a[8] * a[3] * a[6];
	inv[11] = -a[0] * a[5] * a[11] + a[0] * a[7] * a[9] + a[4] * a[1] * a[11] - a[4] * a[3] * a[9] - a[8] * a[1] * a[7] + a[8] * a[3] * a[5];
	inv[15] = a[0] * a[5] * a[10] - a[0] * a[6] * a[9] - a[4] * a[1] * a[10] + a[4] * a[2] * a[9] + a[8] * a[1] * a[6] - a[8] * a[2] * a[5];
	const w = inv[11];
	return w ? [
		inv[8] / w,
		inv[9] / w,
		inv[10] / w
	] : [
		0,
		0,
		1
	];
}
var RIDE_LIGHT = ridePalette(false);
var RIDE_DARK = ridePalette(true);
var GOLD = 8;
var RING = 9;
var STRUCT = 6;
var SHADE_I = 7;
var EXAG = [
	13.5,
	14.5,
	15.5
];
var EXAG_H = [
	2.4,
	1.6,
	1
];
var EXAG_V = [
	1.35,
	1.15,
	1
];
var atZoom = (z, v) => z <= EXAG[0] ? v[0] : z >= EXAG[2] ? v[2] : z <= EXAG[1] ? v[0] + (v[1] - v[0]) * (z - EXAG[0]) : v[1] + (v[2] - v[1]) * (z - EXAG[1]);
function landmarkSite(L, k) {
	const [lon, lat] = L.lngLat, D = L.diameterM, q = fnv1a$1("landmark" + k);
	return {
		i: -1 - k,
		lon,
		lat,
		x: mercX$2(lon),
		y: mercY$2(lat),
		mu: muOf(lat),
		radius_m: .3 * D,
		height_m: 1.1 * D,
		kind: "ferris",
		lotte: false,
		landmark: true,
		q,
		R: .3 * D,
		r: .3 * D,
		mastR: 10,
		colA: 0,
		colB: 1,
		struct: STRUCT,
		shade: SHADE_I,
		yaw: (L.yawDeg ?? 0) * Math.PI / 180,
		phase: 0,
		period: 150,
		sxy: D,
		sz: D,
		top: 1.1 * D,
		wide: .55 * D,
		collar: 35,
		pole: 65,
		hue: 2,
		maxExagH: 1.15,
		maxExagV: 1.15
	};
}
function withLandmarks(sites, landmarks) {
	if (!landmarks?.length) return sites;
	return [...sites.filter((s) => !s.landmark && landmarks.every((L) => Math.hypot((s.lon - L.lon) * 88200, (s.lat - L.lat) * 111e3) > L.wide + (s.wide || 60))), ...landmarks];
}
var RideLayer = class {
	constructor(towers, options = {}) {
		this.towers = towers || [];
		this.O = {
			x: mercX$2(126.978),
			y: mercY$2(37.5665)
		};
		this.M = /* @__PURE__ */ new Float32Array(16);
		this.candidates = this.towers.map(([lon, lat, fr, H], i) => {
			const R = .7 * fr, q = fnv1a$1(lon.toFixed(5) + "," + lat.toFixed(5));
			const lotte = Math.abs(lon - LOTTE[0]) < 1e-4 && Math.abs(lat - LOTTE[1]) < 1e-4;
			const r = Math.min(Math.max(.9 * R, .12 * H, 24), 55), mastR = Math.min(Math.max(.025 * H, 5), 10);
			const kind = lotte || H >= 300 ? "drop" : R >= 30 && q % 2 === 0 ? "ferris" : q % 2 === 0 ? "swing" : "saucer";
			const D = Math.min(Math.max(Math.min(.85 * H, 2.8 * R), 90), 170);
			const s = {
				i,
				lon,
				lat,
				x: mercX$2(lon),
				y: mercY$2(lat),
				mu: muOf(lat),
				radius_m: fr,
				height_m: H,
				kind,
				lotte,
				q,
				R,
				r,
				mastR,
				colA: 0,
				colB: 1,
				struct: STRUCT,
				shade: SHADE_I,
				yaw: (q >>> 8 & 1023) / 1024 * Math.PI * 2,
				phase: (q >>> 18 & 255) / 255 * 90,
				period: kind === "ferris" ? 75 : kind === "swing" ? 40 : kind === "saucer" ? 90 : 20
			};
			if (lotte) {
				s.mastR = 12;
				s.r = 28;
				s.colA = RING;
				s.colB = STRUCT;
				s.struct = GOLD;
				s.shade = STRUCT;
			}
			s.sxy = kind === "ferris" ? D : s.r;
			s.sz = kind === "ferris" ? D : H;
			s.top = kind === "ferris" ? 1.1 * D : kind === "drop" ? 1.08 * H : H;
			s.wide = kind === "ferris" ? .55 * D : Math.max(1.2 * s.r, 2.6 * s.mastR);
			s.collar = Math.min(.25 * H, 35);
			s.pole = Math.min(1.3 * (kind === "ferris" ? .5 * D : s.r), 65);
			s.hue = (q >>> 3) % 7;
			return s;
		});
		this.landmarks = (options.landmarks || []).map((L, k) => landmarkSite(L, k));
		this._sites = withLandmarks(options.deferPlacement ? [] : selectRideSites(this.candidates, options).sites, this.landmarks);
		this.stats = {
			tris: 0,
			rides: 0,
			ms: 0
		};
		this._moving = false;
		this.ping = 0;
	}
	sites() {
		return this._sites.map((s) => ({
			lon: s.lon,
			lat: s.lat,
			x: s.x,
			y: s.y,
			radius_m: s.radius_m,
			height_m: s.height_m,
			kind: s.kind
		}));
	}
	setSites(sites) {
		sites = withLandmarks(sites, this.landmarks);
		if (this.p && this.mc) for (const s of this.landmarks) {
			const m = this.mc.fromLngLat([s.lon, s.lat]);
			s.x = m.x;
			s.y = m.y;
			s.mu = m.meterInMercatorCoordinateUnits();
		}
		this._sites = sites;
		if (this.kind) for (const k of KINDS) {
			const K = this.kind[k];
			K.order = sites.filter((s) => s.kind === k);
			K.data = new Float32Array(K.order.length * INSTANCE_FLOATS);
		}
	}
	init(gl, maplibregl) {
		if (this.p) return;
		this.mc = maplibregl?.MercatorCoordinate;
		if (maplibregl?.MercatorCoordinate) {
			const O = maplibregl.MercatorCoordinate.fromLngLat([126.978, 37.5665]);
			this.O = {
				x: O.x,
				y: O.y
			};
			for (const s of this._sites) {
				const m = maplibregl.MercatorCoordinate.fromLngLat([s.lon, s.lat]);
				s.x = m.x;
				s.y = m.y;
				s.mu = m.meterInMercatorCoordinateUnits();
			}
		}
		this.p = compile(gl, VS$6, FS$4);
		this.uni = Object.fromEntries([
			"u_matrix",
			"u_time",
			"u_pal",
			"u_light",
			"u_lit",
			"u_eye"
		].map((n) => [n, gl.getUniformLocation(this.p, n)]));
		this.pB = compile(gl, BULB_VS, BULB_FS);
		this.uB = Object.fromEntries([
			"u_matrix",
			"u_time",
			"u_size",
			"u_core",
			"u_tier",
			"u_thin",
			"u_anim",
			"u_bright",
			"u_pal",
			"u_wt",
			"u_neonOn"
		].map((n) => [n, gl.getUniformLocation(this.pB, n)]));
		this.pW = compile(gl, BULB_VS, WIRE_FS);
		this.uW = Object.fromEntries([
			"u_matrix",
			"u_time",
			"u_size",
			"u_core",
			"u_tier",
			"u_thin",
			"u_anim",
			"u_bright",
			"u_pal",
			"u_wt",
			"u_neonOn",
			"u_wire"
		].map((n) => [n, gl.getUniformLocation(this.pW, n)]));
		this.bulbRGB = new Float32Array(BULB_PAL.flatMap(hexRGB));
		this.pN = compile(gl, NEON_VS, RIBBON_FS);
		this.uN = Object.fromEntries([
			"u_matrix",
			"u_time",
			"u_half",
			"u_core",
			"u_tier",
			"u_chase",
			"u_anim",
			"u_vp",
			"u_neon",
			"u_wt"
		].map((n) => [n, gl.getUniformLocation(this.pN, n)]));
		this.neonRGB = Object.fromEntries(Object.entries(NEON).map(([k, h]) => [k, new Float32Array(hexRGB(h))]));
		this.wireBuf = buildWire();
		this.kind = {};
		for (const k of KINDS) {
			const K = this.kind[k] = {
				order: [],
				inst: [gl.createBuffer(), gl.createBuffer()],
				data: null,
				lod: []
			};
			K.order = this._sites.filter((s) => s.kind === k);
			K.data = new Float32Array(K.order.length * INSTANCE_FLOATS);
			for (const b of K.inst) {
				gl.bindBuffer(gl.ARRAY_BUFFER, b);
				gl.bufferData(gl.ARRAY_BUFFER, K.data.byteLength, gl.DYNAMIC_DRAW);
			}
			for (const lod of [0, 1]) {
				const M = BUILD[k](lod), buf = M.buffer(), vb = gl.createBuffer();
				gl.bindBuffer(gl.ARRAY_BUFFER, vb);
				gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
				const va = gl.createVertexArray();
				gl.bindVertexArray(va);
				gl.bindBuffer(gl.ARRAY_BUFFER, vb);
				const S = 52;
				let o = 0;
				for (const [loc, n] of [
					[0, 3],
					[1, 3],
					[2, 3],
					[3, 4]
				]) {
					gl.enableVertexAttribArray(loc);
					gl.vertexAttribPointer(loc, n, gl.FLOAT, false, S, o);
					o += n * 4;
				}
				gl.bindVertexArray(null);
				K.lod[lod] = {
					va,
					vb,
					n: M.tris * 3,
					tris: M.tris
				};
			}
			const lit = (buf, count) => {
				const vb = gl.createBuffer();
				gl.bindBuffer(gl.ARRAY_BUFFER, vb);
				gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
				const va = gl.createVertexArray();
				gl.bindVertexArray(va);
				gl.bindBuffer(gl.ARRAY_BUFFER, vb);
				const S = 48;
				let o = 0;
				for (const [loc, n] of [
					[0, 3],
					[1, 3],
					[2, 4],
					[3, 2]
				]) {
					gl.enableVertexAttribArray(loc);
					gl.vertexAttribPointer(loc, n, gl.FLOAT, false, S, o);
					o += n * 4;
				}
				gl.bindVertexArray(null);
				return {
					va,
					vb,
					n: count
				};
			};
			const B = buildBulbs(k);
			K.bulb = lit(B.buffer(), B.n);
			{
				const N = buildNeon(k), buf = N.buffer();
				const vb = gl.createBuffer();
				gl.bindBuffer(gl.ARRAY_BUFFER, vb);
				gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
				const va = gl.createVertexArray();
				gl.bindVertexArray(va);
				gl.bindBuffer(gl.ARRAY_BUFFER, vb);
				let o = 0;
				for (const [loc, n] of [
					[0, 3],
					[1, 3],
					[2, 3],
					[3, 3],
					[9, 4],
					[10, 2]
				]) {
					gl.enableVertexAttribArray(loc);
					gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 72, o);
					o += n * 4;
				}
				gl.bindVertexArray(null);
				K.neon = {
					va,
					vb,
					n: N.n
				};
			}
			K.wire = lit(this.wireBuf, this.wireBuf.length / 12);
			K.tiers = [
				0,
				0,
				0
			];
			for (let i = 0; i < B.n; i++) K.tiers[B.d[i * 12 + 9]]++;
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		this.ready = true;
	}
	instPtr(gl, K) {
		gl.bindBuffer(gl.ARRAY_BUFFER, K.inst[this.ping]);
		const IS = INSTANCE_FLOATS * 4;
		let o = 0;
		for (const [loc, n] of INST$2) {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, n, gl.FLOAT, false, IS, o);
			gl.vertexAttribDivisor(loc, 1);
			o += n * 4;
		}
	}
	render(gl, matrix, opts = {}) {
		if (!this.ready) return;
		const t0 = performance.now();
		const { now = performance.now(), dark = false, zoom = 15, phone = false, reducedMotion = false, bounds, night = false, pixelRatio = 1 } = opts;
		const pal = opts.ridePalette || (dark ? RIDE_DARK : RIDE_LIGHT);
		if (this._palKey !== pal) {
			this._rgb = /* @__PURE__ */ new Float32Array(30);
			pal.forEach((h, i) => this._rgb.set(hexRGB(h), i * 3));
			this._palKey = pal;
		}
		const rgb = this._rgb;
		let x0 = -Infinity, y0 = -Infinity, x1 = Infinity, y1 = Infinity;
		if (bounds) {
			x0 = Math.min(bounds[0], bounds[2]);
			x1 = Math.max(bounds[0], bounds[2]);
			y0 = Math.min(bounds[1], bounds[3]);
			y1 = Math.max(bounds[1], bounds[3]);
		}
		const EH = atZoom(zoom, EXAG_H), EV = atZoom(zoom, EXAG_V);
		const vis = [];
		for (const s of this._sites) {
			const eh = Math.min(s.lotte ? 1 : EH, s.maxExagH ?? EXAG_H[0]), ev = Math.min(s.lotte ? 1 : EV, s.maxExagV ?? EXAG_V[0]);
			const pad = ((s.base_m ?? 0) + s.top * ev + s.wide * eh) * s.mu + (bounds ? (x1 - x0) * .15 : 0);
			if (s.x < x0 - pad || s.x > x1 + pad || s.y < y0 - pad || s.y > y1 + pad) continue;
			vis.push(s);
		}
		const split = PARK_DEFAULTS.rides.detailZoom, h = PARK_DEFAULTS.lod.hysteresis;
		const lod = this.lod = zoom >= split + h ? 1 : zoom < split - h ? 0 : this.lod ?? (zoom >= split ? 1 : 0), ts = now / 1e3;
		for (const k of KINDS) this.kind[k].n = 0;
		for (const s of vis) {
			const K = this.kind[s.kind], d = K.data, i = K.n * INSTANCE_FLOATS;
			const eh = Math.min(s.lotte ? 1 : EH, s.maxExagH ?? EXAG_H[0]), ev = Math.min(s.lotte ? 1 : EV, s.maxExagV ?? EXAG_V[0]);
			d[i] = s.x - this.O.x;
			d[i + 1] = s.y - this.O.y;
			d[i + 2] = (s.base_m ?? 0) * s.mu;
			d[i + 3] = s.sxy * eh;
			d[i + 4] = s.sz * ev;
			d[i + 5] = s.mastR * eh;
			d[i + 6] = s.mu;
			d[i + 7] = s.phase;
			d[i + 8] = reducedMotion ? 0 : 1;
			d[i + 9] = s.period;
			d[i + 10] = s.yaw;
			d[i + 11] = s.colA;
			d[i + 12] = s.colB;
			d[i + 13] = s.struct;
			d[i + 14] = s.shade;
			d[i + 15] = s.lotte ? 0 : 1;
			d[i + 16] = s.collar;
			d[i + 17] = s.pole;
			d[i + 18] = s.hue;
			K.n++;
		}
		const MT = this.M;
		MT.set(matrix);
		for (let r = 0; r < 4; r++) MT[12 + r] = matrix[r] * this.O.x + matrix[4 + r] * this.O.y + matrix[12 + r];
		gl.useProgram(this.p);
		gl.uniformMatrix4fv(this.uni.u_matrix, false, MT);
		gl.uniform1f(this.uni.u_time, ts);
		gl.uniform3fv(this.uni.u_pal, rgb);
		gl.uniform3fv(this.uni.u_light, SUN$1);
		gl.uniform3fv(this.uni.u_eye, eyeOf(MT));
		gl.uniform2fv(this.uni.u_lit, dark ? [PARK_DEFAULTS.night.rideAmbient, PARK_DEFAULTS.night.rideDirectional] : [.78, .22]);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		gl.disable(gl.CULL_FACE);
		const ping = this.ping = this.ping ^ 1;
		for (const k of KINDS) {
			const K = this.kind[k];
			if (!K.n) continue;
			gl.bindBuffer(gl.ARRAY_BUFFER, K.inst[ping]);
			gl.bufferData(gl.ARRAY_BUFFER, K.data.byteLength, gl.DYNAMIC_DRAW);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, K.data, 0, K.n * INSTANCE_FLOATS);
		}
		let tris = 0;
		for (const k of KINDS) {
			const K = this.kind[k];
			if (!K.n) continue;
			const L = K.lod[lod];
			gl.bindVertexArray(L.va);
			this.instPtr(gl, K);
			gl.drawArraysInstanced(gl.TRIANGLES, 0, L.n, K.n);
			tris += L.tris * K.n;
		}
		let bulbs = 0;
		if (night) {
			let tier = 0;
			const cap = (phone ? 2500 : 6e3) * .4;
			const count = (t) => KINDS.reduce((a, k) => a + this.kind[k].n * this.kind[k].tiers.slice(0, t + 1).reduce((x, y) => x + y, 0), 0);
			while (tier > 0 && count(tier) > cap) tier--;
			bulbs = count(tier);
			const thin = bulbs > cap ? Math.ceil(bulbs / cap) : 1;
			bulbs = Math.ceil(bulbs / thin);
			const sz = bulbSize(zoom, pixelRatio);
			gl.depthMask(false);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			const setUni = (u) => {
				gl.uniformMatrix4fv(u.u_matrix, false, MT);
				gl.uniform1f(u.u_time, ts);
				gl.uniform1f(u.u_size, sz.point);
				gl.uniform1f(u.u_core, sz.coreFrac);
				gl.uniform1f(u.u_tier, tier);
				gl.uniform1f(u.u_thin, thin);
				gl.uniform1f(u.u_anim, reducedMotion ? 0 : 1);
				gl.uniform1f(u.u_bright, PARK_DEFAULTS.night.rideEmission);
				gl.uniform3fv(u.u_pal, this.bulbRGB);
				gl.uniform2f(u.u_wt, .85, .12);
				gl.uniform1f(u.u_neonOn, neonOn);
			};
			const neonOn = zoom >= (phone ? 15 : 14) ? 1 : 0;
			if (neonOn) {
				const core = Math.min(1.8, Math.max(1.2, 1.2 + (zoom - 14) * .3));
				gl.useProgram(this.pN);
				gl.uniformMatrix4fv(this.uN.u_matrix, false, MT);
				gl.uniform1f(this.uN.u_time, ts);
				gl.uniform1f(this.uN.u_half, 1.4 * pixelRatio);
				gl.uniform1f(this.uN.u_core, core / 4);
				gl.uniform1f(this.uN.u_tier, zoom >= 14.5 ? 1 : 0);
				gl.uniform1f(this.uN.u_anim, reducedMotion ? 0 : 1);
				gl.uniform2f(this.uN.u_vp, gl.drawingBufferWidth, gl.drawingBufferHeight);
				gl.uniform2f(this.uN.u_wt, PARK_DEFAULTS.night.rideEmission, .12);
				for (const k of KINDS) {
					const K = this.kind[k];
					if (!K.n) continue;
					gl.uniform3fv(this.uN.u_neon, this.neonRGB[k]);
					gl.uniform1f(this.uN.u_chase, 0);
					gl.bindVertexArray(K.neon.va);
					this.instPtr(gl, K);
					gl.drawArraysInstanced(gl.TRIANGLES, 0, K.neon.n, K.n);
				}
			}
			if (tier >= 2) {
				gl.useProgram(this.pW);
				setUni(this.uW);
				gl.uniform1f(this.uW.u_thin, 1);
				gl.uniform4f(this.uW.u_wire, .459, .408, .325, .35);
				for (const k of KINDS) {
					const K = this.kind[k];
					if (K.n) {
						gl.bindVertexArray(K.wire.va);
						this.instPtr(gl, K);
						gl.drawArraysInstanced(gl.LINES, 0, K.wire.n, K.n);
					}
				}
			}
			gl.useProgram(this.pB);
			setUni(this.uB);
			for (const k of KINDS) {
				const K = this.kind[k];
				if (K.n) {
					gl.bindVertexArray(K.bulb.va);
					this.instPtr(gl, K);
					gl.drawArraysInstanced(gl.POINTS, 0, K.bulb.n, K.n);
				}
			}
		}
		gl.bindVertexArray(null);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.disable(gl.CULL_FACE);
		gl.depthFunc(gl.LEQUAL);
		gl.depthMask(true);
		this.stats = {
			tris,
			rides: vis.length,
			bulbs,
			moving: reducedMotion ? 0 : vis.length,
			ms: performance.now() - t0,
			lod
		};
		this._moving = !reducedMotion && vis.length > 0;
	}
	animating() {
		return !!this._moving;
	}
	dispose(gl) {
		if (!this.p) return;
		for (const k of KINDS) {
			const K = this.kind[k];
			for (const b of K.inst) gl.deleteBuffer(b);
			for (const L of [
				...K.lod,
				K.bulb,
				K.wire,
				K.neon
			]) {
				gl.deleteVertexArray(L.va);
				gl.deleteBuffer(L.vb);
			}
		}
		gl.deleteProgram(this.p);
		gl.deleteProgram(this.pB);
		gl.deleteProgram(this.pW);
		gl.deleteProgram(this.pN);
		this.p = null;
		this.kind = null;
		this.ready = false;
	}
};
// dist/web/city/mvt.mjs
var TD = typeof TextDecoder !== "undefined" ? new TextDecoder() : null;
var Pbf = class {
	constructor(buf) {
		this.b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
		this.pos = 0;
		this.dv = new DataView(this.b.buffer, this.b.byteOffset, this.b.byteLength);
	}
	varint() {
		const b = this.b;
		let v = b[this.pos++];
		if (v < 128) return v;
		v &= 127;
		let s = 7, c;
		do {
			c = b[this.pos++];
			if (s < 28) v |= (c & 127) << s;
			else v += (c & 127) * 2 ** s;
			s += 7;
		} while (c >= 128);
		return v;
	}
	svarint() {
		const v = this.varint();
		return v % 2 === 1 ? -(v + 1) / 2 : v / 2;
	}
	skip(type) {
		if (type === 0) while (this.b[this.pos++] >= 128);
		else if (type === 2) this.pos += this.varint();
		else if (type === 5) this.pos += 4;
		else if (type === 1) this.pos += 8;
		else throw Error("pbf: wire type " + type);
	}
	bytes() {
		const n = this.varint(), s = this.pos;
		this.pos += n;
		return [s, this.pos];
	}
	string() {
		const [s, e] = this.bytes();
		return TD ? TD.decode(this.b.subarray(s, e)) : String.fromCharCode(...this.b.subarray(s, e));
	}
};
function readValue(p, end) {
	let v = null;
	while (p.pos < end) {
		const tag = p.varint(), f = tag >> 3, t = tag & 7;
		if (f === 1) v = p.string();
		else if (f === 2) {
			v = p.dv.getFloat32(p.pos, true);
			p.pos += 4;
		} else if (f === 3) {
			v = p.dv.getFloat64(p.pos, true);
			p.pos += 8;
		} else if (f === 4 || f === 5) v = p.varint();
		else if (f === 6) v = p.svarint();
		else if (f === 7) v = !!p.varint();
		else p.skip(t);
	}
	return v;
}
var Feature = class {
	constructor(layer, s, e) {
		this.layer = layer;
		this.s = s;
		this.e = e;
		this.id = void 0;
		this.type = 0;
		this.properties = {};
		this.g = null;
		const p = new Pbf(layer.buf);
		p.pos = s;
		while (p.pos < e) {
			const tag = p.varint(), f = tag >> 3, t = tag & 7;
			if (f === 1) this.id = p.varint();
			else if (f === 2) {
				const [a, b] = p.bytes();
				const q = new Pbf(layer.buf);
				q.pos = a;
				while (q.pos < b) {
					const k = layer.keys[q.varint()], v = layer.values[q.varint()];
					this.properties[k] = v;
				}
			} else if (f === 3) this.type = p.varint();
			else if (f === 4) this.g = p.bytes();
			else p.skip(t);
		}
	}
	loadGeometry() {
		const out = [];
		if (!this.g) return out;
		const p = new Pbf(this.layer.buf);
		p.pos = this.g[0];
		const end = this.g[1];
		let x = 0, y = 0, cmd = 0, len = 0, line = null;
		while (p.pos < end) {
			if (len <= 0) {
				const c = p.varint();
				cmd = c & 7;
				len = c >> 3;
			}
			len--;
			if (cmd === 1 || cmd === 2) {
				x += p.svarint();
				y += p.svarint();
				if (cmd === 1) {
					if (line) out.push(line);
					line = [];
				}
				line.push({
					x,
					y
				});
			} else if (cmd === 7) {
				if (line && line.length) line.push({
					x: line[0].x,
					y: line[0].y
				});
			} else throw Error("mvt: command " + cmd);
		}
		if (line) out.push(line);
		return out;
	}
};
var Layer = class {
	constructor(buf, s, e) {
		this.buf = buf;
		this.name = "";
		this.extent = 4096;
		this.version = 1;
		this.keys = [];
		this.values = [];
		this.f = [];
		const p = new Pbf(buf);
		p.pos = s;
		while (p.pos < e) {
			const tag = p.varint(), f = tag >> 3, t = tag & 7;
			if (f === 15) this.version = p.varint();
			else if (f === 1) this.name = p.string();
			else if (f === 2) this.f.push(p.bytes());
			else if (f === 3) this.keys.push(p.string());
			else if (f === 4) {
				const [a, b] = p.bytes();
				const q = new Pbf(buf);
				q.pos = a;
				this.values.push(readValue(q, b));
			} else if (f === 5) this.extent = p.varint();
			else p.skip(t);
		}
		this.length = this.f.length;
	}
	feature(i) {
		const [s, e] = this.f[i];
		return new Feature(this, s, e);
	}
};
function decodeTile(buffer, wanted) {
	const buf = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer), p = new Pbf(buf), out = {};
	while (p.pos < buf.length) {
		const tag = p.varint(), f = tag >> 3, t = tag & 7;
		if (f === 3) {
			const [s, e] = p.bytes();
			const L = new Layer(buf, s, e);
			if (!wanted || wanted.has(L.name)) out[L.name] = L;
		} else p.skip(t);
	}
	return out;
}
// dist/web/modes/coaster/ride_placement.mjs
var ride_placement_exports = /* @__PURE__ */ __exportAll({
	CoasterRidePlacement: () => CoasterRidePlacement,
	rideBuildingObstacles: () => rideBuildingObstacles,
	rideTileObstacles: () => rideTileObstacles,
	sampleRideTracks: () => sampleRideTracks
});
var EARTH$1 = 40075016.68557849;
var TILE_Z$1 = 14;
var railCache = /* @__PURE__ */ new WeakMap();
function sampleRideTracks(track, bounds, options) {
	if (!track.edges) throw Error("coaster placement: rail sampler is not ready");
	const waiting = track.ready();
	if (waiting) return waiting.then(() => sampleRideTracks(track, bounds, options));
	const { geometry, offset, bodyPx, lanePx, heart } = options;
	let cache = railCache.get(track);
	if (!cache) {
		cache = /* @__PURE__ */ new Map();
		railCache.set(track, cache);
	}
	const out = [];
	for (const c of track.pieces()) {
		const mu = geometry(c.e).pts[0].meterInMercatorCoordinateUnits();
		const metresPerPx = 1 / (512 * 2 ** 14 * mu), radius = (Math.abs(offset(c.e)) + lanePx + bodyPx * (.3 + 2 * heart) + 3) * metresPerPx + 8, r = radius * mu;
		if (c.box[2] + r < bounds[0] || c.box[0] - r > bounds[2] || c.box[3] + r < bounds[1] || c.box[1] - r > bounds[3]) continue;
		let segments = cache.get(c.id);
		if (!segments) {
			segments = [];
			const at = track.sampler(c.e), n = Math.max(1, Math.ceil((c.s1 - c.s0) / (8 * mu)));
			let q = at(c.s0), a = [
				q.x,
				q.y,
				q.h / mu
			];
			for (let i = 1; i <= n; i++) {
				q = at(c.s0 + (c.s1 - c.s0) * i / n);
				const b = [
					q.x,
					q.y,
					q.h / mu
				];
				segments.push({
					a,
					b,
					radius
				});
				a = b;
			}
			cache.set(c.id, segments);
		}
		for (const s of segments) if (Math.max(s.a[0], s.b[0]) + r >= bounds[0] && Math.min(s.a[0], s.b[0]) - r <= bounds[2] && Math.max(s.a[1], s.b[1]) + r >= bounds[1] && Math.min(s.a[1], s.b[1]) - r <= bounds[3]) out.push(s);
	}
	return out;
}
function buildingObstacles(layer, { x, y, z = TILE_Z$1, minH = 3, missingH = 9, maxH = Infinity } = {}) {
	const out = [];
	if (!layer) return out;
	const n = 2 ** z, E = layer.extent, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / n))), mu = 1 / (EARTH$1 * Math.cos(lat));
	const world = (r) => r.map((v, i) => (v / E + (i % 2 ? y : x)) / n);
	for (let i = 0; i < layer.length; i++) {
		const f = layer.feature(i), p = f.properties || {};
		if (p.hide_3d === true || p.hide_3d === "true") continue;
		const H = Math.max(minH, Number.isFinite(+p.render_height) ? +p.render_height : missingH);
		if (H >= maxH) continue;
		const base = Math.min(Math.max(0, +p.render_min_height || 0), H - .5);
		const polys = classifyRings(f.loadGeometry().map((r) => r.flatMap((p) => [p.x, p.y])));
		for (const poly of polys) {
			if (poly.area2 / 2 / (n * E * mu) ** 2 < 4) continue;
			const outer = world(poly.outer), holes = poly.holes.map(world);
			out.push({
				outer,
				holes,
				box: bbox(outer),
				base,
				height: H
			});
		}
	}
	return out;
}
function rideBuildingObstacles(raw, options = {}) {
	return buildingObstacles(decodeTile(raw, /* @__PURE__ */ new Set(["building"])).building, options);
}
function rideTileObstacles(raw, options = {}) {
	const layers = decodeTile(raw, /* @__PURE__ */ new Set([
		"building",
		"landuse",
		"landcover",
		"water"
	])), { x, y, z = TILE_Z$1 } = options, n = 2 ** z;
	const parks = [], water = [], parkKinds = /* @__PURE__ */ new Set([
		"park",
		"recreation_ground",
		"village_green",
		"theme_park",
		"zoo"
	]);
	for (const name of [
		"landuse",
		"landcover",
		"water"
	]) {
		const layer = layers[name];
		if (!layer) continue;
		const world = (r) => r.map((v, i) => (v / layer.extent + (i % 2 ? y : x)) / n);
		for (let i = 0; i < layer.length; i++) {
			const f = layer.feature(i), p = f.properties || {};
			if (f.type !== 3 || name !== "water" && !parkKinds.has(p.class) && !parkKinds.has(p.subclass)) continue;
			for (const poly of classifyRings(f.loadGeometry().map((r) => r.flatMap((p) => [p.x, p.y])))) {
				const outer = world(poly.outer), holes = poly.holes.map(world);
				(name === "water" ? water : parks).push({
					outer,
					holes,
					box: bbox(outer)
				});
			}
		}
	}
	return {
		buildings: buildingObstacles(layers.building, options),
		parks,
		water
	};
}
function neighbourhoods(candidates, moveM) {
	const remaining = new Set(candidates), groups = [];
	for (const seed of candidates) {
		if (!remaining.delete(seed)) continue;
		const sites = [seed];
		for (let i = 0; i < sites.length; i++) for (const s of remaining) {
			const a = sites[i];
			if (Math.hypot(a.x - s.x, a.y - s.y) < (2 * moveM + 650) * Math.max(a.mu, s.mu)) {
				remaining.delete(s);
				sites.push(s);
			}
		}
		const box = [
			Infinity,
			Infinity,
			-Infinity,
			-Infinity
		], tiles = /* @__PURE__ */ new Map(), n = 2 ** TILE_Z$1;
		for (const s of sites) {
			const r = (moveM + Math.max(...[
				"drop",
				"ferris",
				"swing",
				"saucer"
			].map((k) => withRideKind(s, k).wide)) * (s.lotte ? 1 : 2.4) + RIDE_SITE_RULES.clearanceM + 4) * s.mu;
			box[0] = Math.min(box[0], s.x - r);
			box[1] = Math.min(box[1], s.y - r);
			box[2] = Math.max(box[2], s.x + r);
			box[3] = Math.max(box[3], s.y + r);
			for (let x = Math.floor((s.x - r) * n); x <= Math.floor((s.x + r) * n); x++) for (let y = Math.floor((s.y - r) * n); y <= Math.floor((s.y + r) * n); y++) tiles.set(x + "," + y, {
				x,
				y
			});
		}
		groups.push({
			candidates: sites,
			box,
			tiles: [...tiles.values()],
			state: "waiting",
			sites: [],
			omitted: []
		});
	}
	return groups;
}
var CoasterRidePlacement = class {
	constructor(candidates, { map, readTile, getTracks = () => [], onChange = () => {}, minH = 3, missingH = 9, maxH = Infinity, inPark = true } = {}) {
		this.inPark = inPark;
		this.map = map;
		this.groups = neighbourhoods(candidates, inPark ? RIDE_SITE_RULES.parkMoveM : RIDE_SITE_RULES.moveM);
		this.tiles = /* @__PURE__ */ new Map();
		this.sites = [];
		this.revision = 0;
		this.getTracks = getTracks;
		this.onChange = onChange;
		this.heightPolicy = {
			minH,
			missingH,
			maxH
		};
		this.readTile = readTile || ((tile) => this.mapTile(tile));
		this.stats = {
			accepted: 0,
			omitted: 0,
			pending: 0,
			failed: 0,
			groups: this.groups.length
		};
	}
	async mapTile({ x, y, z, key }) {
		const manager = this.map.style?.tileManagers?.ofm;
		for (const id of manager?.getRenderableIds() || []) {
			const tile = manager.getTileByID(id), c = tile?.tileID?.canonical;
			if (c?.x === x && c.y === y && c.z === z && tile.latestFeatureIndex?.rawTileData) return rideTileObstacles(tile.latestFeatureIndex.rawTileData, {
				x,
				y,
				z,
				...this.heightPolicy
			});
		}
		const template = this.map.getSource("ofm")?.tiles?.[0];
		if (!template) throw Error("coaster placement: building tile source is not ready");
		const url = template.replace("{z}", z).replace("{x}", x).replace("{y}", y);
		const response = await fetch(url);
		if (!response.ok) throw Error(`coaster placement: ${key} HTTP ${response.status}`);
		return rideTileObstacles(await response.arrayBuffer(), {
			x,
			y,
			z,
			...this.heightPolicy
		});
	}
	tile(x, y) {
		const z = TILE_Z$1, key = `${z}/${x}/${y}`;
		if (!this.tiles.has(key)) this.tiles.set(key, Promise.resolve().then(() => this.readTile({
			x,
			y,
			z,
			key
		})).catch((e) => {
			this.tiles.delete(key);
			throw e;
		}));
		return this.tiles.get(key);
	}
	async load(g) {
		g.state = "loading";
		this.count();
		try {
			const buildings = [], parks = [], water = [];
			for (let i = 0; i < g.tiles.length; i += 4) {
				const batch = await Promise.all(g.tiles.slice(i, i + 4).map(({ x, y }) => this.tile(x, y)));
				for (const tile of batch) {
					buildings.push(...Array.isArray(tile) ? tile : tile.buildings);
					parks.push(...tile.parks || []);
					water.push(...tile.water || []);
				}
			}
			const tracks = await this.getTracks(g.box);
			const result = selectRideSites(g.candidates, {
				buildings,
				tracks,
				parks,
				water,
				relocate: true,
				inPark: this.inPark
			});
			g.sites = result.sites;
			g.omitted = result.omitted;
			g.state = "ready";
			delete g.error;
			for (const { x, y } of g.tiles) this.tiles.delete(`${TILE_Z$1}/${x}/${y}`);
			this.sites = this.groups.flatMap((g) => g.sites).sort((a, b) => a.lon - b.lon || a.lat - b.lat);
			this.revision++;
			this.count();
			this.onChange(this.sites);
		} catch (e) {
			g.state = "failed";
			g.error = String(e);
			g.retryAt = Date.now() + 15e3;
			this.count();
		}
	}
	count() {
		this.stats = {
			accepted: this.sites.length,
			moved: this.sites.filter((s) => s.move_m > 0).length,
			compact: this.sites.filter((s) => s.compact).length,
			elevated: this.sites.filter((s) => s.base_m > 0).length,
			omitted: this.groups.reduce((n, g) => n + g.omitted.length, 0),
			pending: this.groups.filter((g) => g.state === "loading").length,
			failed: this.groups.filter((g) => g.state === "failed").length,
			groups: this.groups.length,
			tiles: this.tiles.size,
			revision: this.revision
		};
	}
	update(bounds) {
		const jobs = [];
		for (const g of this.groups) {
			if (g.state === "loading" || g.state === "ready" || g.state === "failed" && Date.now() < g.retryAt) continue;
			const pad = Math.max(...g.candidates.map((s) => s.top * 1.35 * s.mu));
			if (g.box[2] + pad < bounds[0] || g.box[0] - pad > bounds[2] || g.box[3] + pad < bounds[1] || g.box[1] - pad > bounds[3]) continue;
			jobs.push(this.load(g));
		}
		if (jobs.length) return Promise.all(jobs);
	}
};
// dist/web/modes/joseon/hanok.mjs
var hanok_exports = /* @__PURE__ */ __exportAll({
	BOX_INST: () => 40,
	HANOK_KIND: () => HANOK_KIND,
	POSTS: () => 12,
	ROOF_INST: () => 64,
	boxInst: () => boxInst,
	boxTemplate: () => boxTemplate,
	bufferCut: () => bufferCut,
	districtNoise: () => districtNoise,
	hanokBuilding: () => hanokBuilding,
	hanokLayout: () => hanokLayout,
	hanokType: () => hanokType,
	houseWings: () => houseWings,
	roofInst: () => roofInst,
	roofTemplate: () => roofTemplate,
	skirtGroups: () => skirtGroups,
	skirtInst: () => skirtInst,
	skirtTemplate: () => skirtTemplate
});
var clamp = (v, a, b) => Math.max(a, Math.min(b, v));
var lerp = (a, b, t) => a + (b - a) * t;
var smooth = (t) => t * t * (3 - 2 * t);
var CIVIC = /* @__PURE__ */ new Set([
	"school",
	"university",
	"college",
	"hospital",
	"civic",
	"public"
]);
function bufferCut(r, E) {
	const n = r.length / 2, b = E / 64;
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], bx = r[j * 2], by = r[j * 2 + 1];
		if (ax === bx && ay !== by && (ax <= -b || ax >= E + b) || ay === by && ax !== bx && (ay <= -b || ay >= E + b)) return true;
	}
	return false;
}
function hash2(x, y) {
	let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
	h = Math.imul(h ^ h >>> 13, 1274126177);
	return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
function districtNoise(xm, ym, cell) {
	const x = xm / cell, y = ym / cell, ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
	return lerp(lerp(hash2(ix, iy), hash2(ix + 1, iy), fx), lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), fx), fy);
}
function hanokType(H, A, aspect, landuse, district, K, r) {
	const T = K.tall;
	if (H >= T.pagodaMinH && aspect <= T.pagodaMaxAspect && r(1) < T.pagodaShare) return {
		kind: "pagoda",
		thatch: false,
		H
	};
	if (H >= T.towerMinH) return {
		kind: "tower",
		thatch: false,
		H
	};
	if (H >= T.hallMinH && A >= T.hallMinAreaM2 && r(2) < (landuse === "residential" ? T.hallShareResidential : T.hallShare)) return {
		kind: "hall",
		thatch: false
	};
	const base = CIVIC.has(landuse) ? 0 : K.thatch.byLanduse[landuse] ?? K.thatch.byLanduse.unknown;
	const p = A > K.thatch.maxAreaM2 || H >= T.towerMinH ? 0 : clamp(base * (.2 + 1.6 * smooth(clamp((district - .25) / .5, 0, 1))), 0, .95);
	return {
		kind: "house",
		thatch: r(3) < p
	};
}
function houseWings(L, S, K, rnd, thatch) {
	const m = K.eaveOutM * .5, a = L / 2 - m, b = S / 2 - m;
	if (a < 1.6 || b < 1.4) return [{
		x: 0,
		y: 0,
		hl: Math.max(1.2, a),
		hd: Math.max(1.2, b),
		turn: false
	}];
	const d = clamp(Math.min(L, S) * .42, 4.2, thatch ? 5.2 : 6.6), sb = rnd(4) < .5 ? 1 : -1, sx = rnd(5) < .5 ? 1 : -1;
	const fitsL = 2 * b >= d + 3.5 && 2 * a >= 2 * d, fitsU = fitsL && 2 * a >= 2 * d + 3, fitsO = 2 * a >= 2 * d + 4 && 2 * b >= 2 * d + 4;
	const w = thatch ? K.plans.thatch : K.plans.giwa, u = rnd(6);
	let plan = u < w[0] ? "ㅡ" : u < w[0] + w[1] ? "ㄱ" : u < w[0] + w[1] + w[2] ? "ㄷ" : "ㅁ";
	if (plan === "ㅁ" && !fitsO) plan = "ㄷ";
	if (plan === "ㄷ" && !fitsU) plan = "ㄱ";
	if (plan === "ㄱ" && !fitsL) plan = "ㅡ";
	const back = {
		x: 0,
		y: sb * (b - d / 2),
		hl: a,
		hd: d / 2,
		turn: false
	};
	if (plan === "ㅡ") return 2 * b > d * 1.5 ? [back] : [{
		x: 0,
		y: 0,
		hl: a,
		hd: b,
		turn: false
	}];
	const side = (s) => {
		const y0 = sb * (b - d / 2), y1 = plan === "ㅁ" ? -y0 : -sb * b;
		return {
			x: s * (a - d / 2),
			y: (y0 + y1) / 2,
			hl: Math.abs(y0 - y1) / 2,
			hd: d / 2,
			turn: true
		};
	};
	if (plan === "ㄱ") return [back, side(sx)];
	if (plan === "ㄷ") return [
		back,
		side(1),
		side(-1)
	];
	return [
		back,
		{
			x: 0,
			y: -back.y,
			hl: a,
			hd: d / 2,
			turn: false
		},
		side(1),
		side(-1)
	];
}
function hanokLayout(L, S, K, rnd = () => .5, type = {
	kind: "house",
	thatch: false
}) {
	const eave = K.eaveOutM, one = K.single, C = K.compound, thatch = !!type.thatch, gate = rnd(9) < .5 ? 1 : -1;
	const court = (h, stone) => ({
		hx: L / 2 - C.insetM,
		hy: S / 2 - C.insetM,
		stone,
		gate
	});
	const T = K.tall;
	if (type.kind === "tower") {
		const a = Math.max(2.5, L / 2 - .3 - T.podiumOutM), b = Math.max(2.5, S / 2 - .3 - T.podiumOutM), [ma, mb] = T.towerMaxHalfM;
		if (a <= ma && b <= mb) return {
			houses: [{
				x: 0,
				y: 0,
				hl: a,
				hd: b,
				turn: false,
				thatch: false,
				kind: "tower",
				H: type.H
			}],
			wall: null
		};
		const ta = Math.min(a, ma), houses = [{
			x: 0,
			y: 0,
			hl: ta,
			hd: Math.min(b, mb),
			turn: false,
			thatch: false,
			kind: "tower",
			H: type.H
		}], side = L / 2 - ta - T.podiumOutM - 4;
		if (side >= 9) for (const sx of [-1, 1]) houses.push({
			x: sx * (L / 2 - side / 2 - 1.5),
			y: 0,
			hl: Math.min(side / 2 - 1, T.hallHalfM[0]),
			hd: clamp(S / 2 - 6, 3.5, T.hallHalfM[1]),
			turn: false,
			thatch: false,
			kind: "hall"
		});
		return {
			houses,
			wall: court(0, false)
		};
	}
	if (type.kind === "pagoda") {
		const s = Math.max(3, Math.min(L, S) / 2 - T.pagodaEaveM - .5), walled = L * S >= C.minAreaM2 && Math.min(L, S) / 2 - s > 4;
		return {
			houses: [{
				x: 0,
				y: 0,
				hl: s,
				hd: s,
				turn: false,
				thatch: false,
				kind: "pagoda",
				H: type.H
			}],
			wall: walled ? court(0, false) : null
		};
	}
	if (type.kind === "hall") return {
		houses: [{
			x: 0,
			y: 0,
			hl: clamp(L / 2 - 4, 4, T.hallHalfM[0]),
			hd: clamp(S / 2 - 4, 3.5, T.hallHalfM[1]),
			turn: false,
			thatch: false,
			kind: "hall"
		}],
		wall: L * S >= C.minAreaM2 ? court(0, false) : null
	};
	if (L <= one.maxLengthM && S <= one.maxDepthM) {
		const P = K.lot;
		if (L * S >= P.minAreaM2 && rnd(1) < (thatch ? P.thatchShare : P.giwaShare)) {
			const mx = C.insetM + P.wallThickM + .8, li = L - 2 * mx, si = S - 2 * mx - P.yardM;
			if (li >= 5 && si >= 4) return {
				houses: houseWings(li, si, K, rnd, thatch).map((h) => ({
					...h,
					y: h.y - gate * P.yardM / 2,
					thatch,
					kind: "house"
				})),
				wall: court(0, thatch || rnd(2) < P.stoneShareGiwa)
			};
		}
		return {
			houses: houseWings(L, S, K, rnd, thatch).map((h) => ({
				...h,
				thatch,
				kind: "house"
			})),
			wall: null
		};
	}
	const walled = L * S >= C.minAreaM2, edge = walled ? C.insetM + C.wallThickM + eave + 1 : eave * .5;
	const Li = Math.max(4, L - 2 * edge), Si = Math.max(4, S - 2 * edge), [d0, d1] = K.houseDepthM;
	let nR = Math.max(1, Math.floor((Si + K.yardM) / (d1 + K.yardM))), nC = Math.max(1, Math.round((Li + K.gapM) / (K.houseLengthM + K.gapM)));
	while (nR * nC > K.maxHouses) if (nC >= nR) nC--;
	else nR--;
	const D = clamp((Si - (nR - 1) * K.yardM) / nR, Math.min(d0, Si), d1), Lc = Math.min(K.maxLengthM, (Li - (nC - 1) * K.gapM) / nC);
	const pitchL = Lc + K.gapM, x0 = -(nC * Lc + (nC - 1) * K.gapM) / 2 + Lc / 2, pitchS = nR > 1 ? (Si - D) / (nR - 1) : 0, houses = [];
	for (let r = 0; r < nR; r++) for (let c = 0; c < nC; c++) {
		const k = r * 97 + c;
		if (nR * nC >= 3 && rnd(k) < K.emptyShare) continue;
		const fl = .72 + .28 * rnd(k + 41), fd = .8 + .2 * rnd(k + 53);
		houses.push({
			x: x0 + pitchL * c,
			y: nR > 1 ? -Si / 2 + D / 2 + pitchS * r : 0,
			hl: Math.max(1.2, Lc / 2 * fl),
			hd: Math.max(1.2, D / 2 * fd),
			turn: false,
			thatch: thatch && rnd(k + 67) < .85,
			kind: "house"
		});
	}
	if (!houses.length) houses.push({
		x: 0,
		y: 0,
		hl: Math.max(1.2, Lc / 2),
		hd: D / 2,
		turn: false,
		thatch,
		kind: "house"
	});
	return {
		houses,
		wall: walled ? court(0, thatch || rnd(2) < C.stoneShare) : null
	};
}
function hanokBuilding(tb, it, unit) {
	const K = tb.P.hanok, E = tb.E, mpu = tb.mPerUnit;
	if (it.depth) return;
	const cut = it.clipped && bufferCut(it.raw, E), ring0 = !it.clipped || cut ? it.outer : it.raw;
	const box = orientedBox(ring0.length > 160 ? simplifyRing(ring0, .5 / mpu) : ring0);
	if (!box) return;
	const A = it.clipped && !cut ? area(it.raw) * mpu * mpu : it.A;
	const k = clamp(Math.sqrt(A / Math.max(box.hw * box.hh * 4 * mpu * mpu, 1e-6)), .55, 1) * K.fitK, L = box.hw * 2 * mpu * k, S = box.hh * 2 * mpu * k;
	const rnd = (i) => unit(it.seed, 101 + i), n = 2 ** tb.src.z, cm = 40075016.68557849 * Math.cos(37.55 * Math.PI / 180);
	const district = districtNoise((tb.src.x + box.cx / E) / n * cm, (tb.src.y + box.cy / E) / n * cm, K.thatch.districtM);
	const lay = hanokLayout(L, S, K, rnd, hanokType(it.H, A, L / Math.max(S, .1), it.landuse, district, K, (i) => unit(it.seed, 211 + i)));
	const ux = box.ux, uy = box.uy, vx = -uy, vy = ux;
	const at = (x, y) => [box.cx + (x * ux + y * vx) / mpu, box.cy + (x * uy + y * vy) / mpu];
	const sx = tb.src.x, sy = tb.src.y, q = (v) => Math.round(v * 1024) / 1024;
	const mine = (p) => Math.floor(q(sx * E + p[0]) / E) === sx && Math.floor(q(sy * E + p[1]) / E) === sy;
	const W = tb.W, seed = it.seed >>> 0;
	W.b = [
		seed & 255,
		seed >>> 8 & 255,
		0,
		0
	];
	let drawn = 0;
	lay.houses.forEach((h, i) => {
		const c = at(h.x, h.y);
		if (!mine(c)) return;
		const F = h.turn ? frame(tb, c, vx, vy) : frame(tb, c, ux, uy), r = (j) => unit(it.seed, 7 + i * 13 + j);
		if (h.kind === "tower") tower(tb, F, h.hl, h.hd, h.H, K, r);
		else if (h.kind === "pagoda") pagoda(tb, F, h.hl, h.H, K, r);
		else if (h.kind === "hall") hall(tb, F, h.hl, h.hd, K, r);
		else if (h.thatch) thatchHouse(tb, F, h.hl, h.hd, K, r);
		else giwaHouse(tb, F, h.hl, h.hd, K, r);
		drawn++;
	});
	if (lay.wall) drawn += walls(tb, at, mine, ux, uy, lay.wall, K);
	if (drawn) tb.count++;
}
function skirtGroups(len, G) {
	const leg = clamp(G.cornerK * len, G.cornerM[0], G.cornerM[1]);
	if (len <= 2 * leg + G.gapM) return [[0, len]];
	const span = len - 2 * leg - 2 * G.gapM, out = [[0, leg]];
	if (span >= G.minM) {
		const n = Math.max(1, Math.round((span + G.gapM) / (G.widthM + G.gapM))), w = (span - (n - 1) * G.gapM) / n;
		for (let i = 0; i < n; i++) {
			const x = leg + G.gapM + i * (w + G.gapM);
			out.push([x, x + w]);
		}
	}
	out.push([len - leg, len]);
	return out;
}
function skirtInst(xy, z, angle, L, u0, ends, l0, l1, o, slot) {
	const f = /* @__PURE__ */ new Float32Array(8), b = new Uint8Array(f.buffer), q = (v) => clamp(Math.round(v * 100), 0, 255);
	f[0] = xy[0];
	f[1] = xy[1];
	f[2] = z;
	f[3] = angle;
	f[4] = L;
	f[5] = u0;
	b[24] = q(ends[0]);
	b[25] = q(ends[1]);
	b[26] = q(ends[2]);
	b[27] = q(ends[3]);
	b[28] = q(l0);
	b[29] = q(l1);
	b[30] = q(o);
	b[31] = slot;
	return f;
}
function skirtTemplate(rows) {
	const v = [], idx = [], R = rows.length;
	for (const t of rows) for (const sc of [
		0,
		.5,
		1
	]) v.push(sc, t, 0);
	for (const sc of [
		0,
		.5,
		1
	]) v.push(sc, 1, 1, sc, 1, 2);
	const last = R * 3 - 1;
	idx.push(0, 2, last, 0, last, last - 2);
	for (let ti = 0; ti < R - 1; ti++) for (let si = 0; si < 2; si++) {
		const q = ti * 3 + si;
		idx.push(q, q + 1, q + 4, q, q + 4, q + 3);
	}
	const e = R * 3;
	for (let i = 0; i < 2; i++) {
		const a = e + 2 * i, b = a + 2;
		idx.push(a, b, b + 1, a, b + 1, a + 1);
	}
	return {
		verts: new Float32Array(v),
		idx: new Uint16Array(idx),
		lo: [0, 6],
		grid: [6, (R - 1) * 12],
		edge: [6 + (R - 1) * 12, 12]
	};
}
function roofInst(xy, angle, v, sty, seed) {
	const f = /* @__PURE__ */ new Float32Array(16), b = new Uint8Array(f.buffer);
	f[0] = xy[0];
	f[1] = xy[1];
	f[2] = angle;
	f.set(v, 3);
	b[56] = sty[0];
	b[57] = sty[1];
	b[58] = sty[2];
	b[60] = seed[0];
	b[61] = seed[1];
	return f;
}
function boxInst(xy, angle, a, b, z0, zt, storey, w, seed) {
	const f = /* @__PURE__ */ new Float32Array(10), u = new Uint8Array(f.buffer);
	f[0] = xy[0];
	f[1] = xy[1];
	f[2] = angle;
	f[3] = a;
	f[4] = b;
	f[5] = z0;
	f[6] = zt;
	f[7] = storey;
	u[32] = w[0];
	u[33] = w[1];
	u[34] = w[2];
	u[35] = w[3];
	u[36] = seed[0];
	u[37] = seed[1];
	return f;
}
function roofTemplate() {
	const v = [], P = [];
	const add = (part, n, f) => {
		const b = v.length / 3;
		P[part] = b;
		for (let k = 0; k < n; k++) {
			const [i, j] = f(k);
			v.push(part, i, j);
		}
	};
	for (const part of [0, 1]) add(part, 12, (k) => [k % 3, Math.floor(k / 3)]);
	for (const part of [2, 3]) add(part, 6, (k) => [k % 2, Math.floor(k / 2)]);
	for (const part of [4, 5]) add(part, 7, (k) => [k, 0]);
	add(6, 12, (k) => [k, 0]);
	add(7, 16, (k) => [k, 0]);
	add(8, 20, (k) => [k, 0]);
	add(9, 20, (k) => [k, 0]);
	add(10, 8, (k) => [k, 0]);
	add(11, 36, (k) => [k, 0]);
	const far = [], near = [], detail = [], gable = [
		5,
		6,
		1,
		5,
		1,
		0,
		0,
		1,
		3,
		0,
		3,
		2,
		2,
		3,
		4
	];
	for (const part of [0, 1]) {
		const b = P[part];
		far.push(b, b + 2, b + 11, b, b + 11, b + 9);
		for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) {
			const q = b + j * 3 + i;
			near.push(q, q + 1, q + 4, q, q + 4, q + 3);
		}
	}
	for (const part of [2, 3]) {
		const b = P[part];
		far.push(b, b + 1, b + 5, b, b + 5, b + 4);
		for (let j = 0; j < 2; j++) {
			const q = b + j * 2;
			near.push(q, q + 1, q + 3, q, q + 3, q + 2);
		}
	}
	for (const part of [4, 5]) for (const i of gable) {
		far.push(P[part] + i);
		near.push(P[part] + i);
	}
	for (let q = 0; q < 3; q++) {
		const b = P[6] + q * 4;
		near.push(b, b + 1, b + 2, b, b + 2, b + 3);
	}
	for (let f = 0; f < 4; f++) {
		const b = P[7] + f * 4;
		near.push(b + 1, b + 3, b + 2, b + 1, b + 2, b);
	}
	for (const part of [8, 9]) for (let f = 0, b = P[part]; f < 4; f++) {
		const n = f < 2 ? 3 : 2;
		for (let i = 0; i < n - 1; i++) detail.push(b + i, b + i + 1, b + n + i + 1, b + i, b + n + i + 1, b + n + i);
		b += 2 * n;
	}
	for (const e of [0, 4]) {
		const b = P[10] + e;
		detail.push(b, b + 1, b + 2, b, b + 2, b + 3);
	}
	for (let h = 0; h < 4; h++) for (let q = 0; q < 2; q++) for (let c = 0; c < 2; c++) {
		const a = P[11] + h * 9 + q * 3 + c, b = a + 3;
		detail.push(a, a + 1, b + 1, a, b + 1, b);
	}
	return {
		verts: new Float32Array(v),
		idx: new Uint16Array([
			...far,
			...near,
			...detail
		]),
		far: [0, far.length],
		near: [far.length, near.length],
		detail: [far.length, near.length + detail.length]
	};
}
function boxTemplate() {
	const v = [], idx = [];
	for (let s = 0; s < 4; s++) {
		for (const [e, t] of [
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 1]
		]) v.push(s, e, t);
		const b = s * 4;
		idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
	}
	const b4 = v.length / 3;
	for (let i = 0; i < 20; i++) v.push(4, i, 0);
	const b5 = v.length / 3;
	for (let i = 0; i < 32; i++) v.push(5, i, 0);
	for (let q = 0; q < 5; q++) {
		const b = b4 + q * 4;
		idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
	}
	for (let q = 0; q < 8; q++) {
		const b = b5 + q * 4;
		idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
	}
	for (let sd = 0; sd < 4; sd++) for (let k = 0; k < 12; k++) {
		const b = v.length / 3;
		for (let c = 0; c < 28; c++) v.push(6 + sd, k, c);
		for (let q = 0; q < 7; q++) idx.push(b + q * 4, b + q * 4 + 1, b + q * 4 + 2, b + q * 4, b + q * 4 + 2, b + q * 4 + 3);
	}
	return {
		verts: new Float32Array(v),
		idx: new Uint16Array(idx),
		far: [0, 24],
		near: [0, 24],
		detail: [0, idx.length]
	};
}
function frame(tb, c, ux, uy) {
	const W = tb.W, mpu = tb.mPerUnit, u = tb.unit, vx = -uy, vy = ux, E = tb.E, CH = Math.sqrt(tb.chunks.length);
	const ch = tb.chunks[clamp(Math.floor(c[0] / E * CH), 0, CH - 1) + CH * clamp(Math.floor(c[1] / E * CH), 0, CH - 1)];
	ch.n++;
	const F = {
		ch,
		W,
		v(p, n, uu) {
			W.normal(n[0] * ux + n[1] * vx, n[0] * uy + n[1] * vy, n[2]);
			const x = (c[0] + (p[0] * ux + p[1] * vx) / mpu) * u, y = (c[1] + (p[0] * uy + p[1] * vy) / mpu) * u;
			tb.extend(ch, x, y, x, y, p[2]);
			return W.v(x, y, p[2], uu);
		},
		quad(P, n, U = [
			0,
			0,
			0,
			0
		], list = "walls") {
			const i = P.map((p, j) => F.v(p, n, U[j]));
			push(ch[list], i, P, n);
		},
		mesh(P, N, U, lists, out) {
			const i = P.map((p, j) => F.v(p, N[j], U[j]));
			for (const [list, tris] of Object.entries(lists)) for (let t = 0; t < tris.length; t += 3) tri(ch[list], i, P, tris[t], tris[t + 1], tris[t + 2], out);
		},
		shift(dx, dy) {
			return frame(tb, [c[0] + (dx * ux + dy * vx) / mpu, c[1] + (dx * uy + dy * vy) / mpu], ux, uy);
		},
		at(p) {
			return [(c[0] + (p[0] * ux + p[1] * vx) / mpu) * u, (c[1] + (p[0] * uy + p[1] * vy) / mpu) * u];
		},
		angle(d) {
			return Math.atan2(d[0] * uy + d[1] * vy, d[0] * ux + d[1] * vx);
		},
		inst(kind, rec, far, pts) {
			let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z = 0;
			for (const p of pts) {
				const x = (c[0] + (p[0] * ux + p[1] * vx) / mpu) * u, y = (c[1] + (p[0] * uy + p[1] * vy) / mpu) * u;
				if (x < x0) x0 = x;
				if (y < y0) y0 = y;
				if (x > x1) x1 = x;
				if (y > y1) y1 = y;
				if (p[2] > z) z = p[2];
			}
			tb.addInst(ch, kind, rec, far, x0, y0, x1, y1, z);
		}
	};
	return F;
}
var sub = (a, b) => [
	a[0] - b[0],
	a[1] - b[1],
	a[2] - b[2]
];
var cross = (a, b) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
var norm = (a) => {
	const l = Math.hypot(a[0], a[1], a[2]) || 1;
	return [
		a[0] / l,
		a[1] / l,
		a[2] / l
	];
};
function tri(list, i, P, a, b, c, out) {
	const n = cross(sub(P[b], P[a]), sub(P[c], P[a]));
	if (Math.hypot(n[0], n[1], n[2]) < 1e-9) return;
	if (dot(n, typeof out === "function" ? out(P[a], P[b], P[c]) : out) >= 0) list.push(i[a], i[b], i[c]);
	else list.push(i[a], i[c], i[b]);
}
function push(list, i, P, n) {
	tri(list, i, P, 0, 1, 2, n);
	tri(list, i, P, 0, 2, 3, n);
}
function box$1(F, a, b, z0, z1, top, wallU, list = "walls") {
	const C = [
		[-a, -b],
		[a, -b],
		[a, b],
		[-a, b]
	];
	for (let s = 0; s < 4; s++) {
		const p = C[s], q = C[(s + 1) % 4], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), n = [
			dy / l,
			-dx / l,
			0
		];
		const nOut = dot([
			n[0],
			n[1],
			0
		], [
			(p[0] + q[0]) / 2,
			(p[1] + q[1]) / 2,
			0
		]) >= 0 ? n : [
			-n[0],
			-n[1],
			0
		];
		if (wallU) wallU(l, s);
		F.quad([
			[
				p[0],
				p[1],
				z0
			],
			[
				q[0],
				q[1],
				z0
			],
			[
				q[0],
				q[1],
				z1
			],
			[
				p[0],
				p[1],
				z1
			]
		], nOut, [
			0,
			l,
			l,
			0
		], list);
	}
	if (top) F.quad(C.map(([x, y]) => [
		x,
		y,
		z1
	]), [
		0,
		0,
		1
	], void 0, list);
}
var WALL$1 = {
	HOUSE: 0,
	MUD: 1,
	STOREYS: 2,
	STOREY: 3
};
function houseWalls(tb, F, a, b, z0, zt, type, K, r, storey = 0, mx = [0, 0]) {
	const s = tb.W.b;
	F.inst("box", boxInst(F.at([0, 0]), F.angle([1, 0]), a, b, z0, zt, storey, [
		type,
		mx[0],
		mx[1],
		Math.floor(r * 16)
	], s), true, [
		[
			-a,
			-b,
			zt
		],
		[
			a,
			b,
			zt
		],
		[
			a,
			-b,
			z0
		],
		[
			-a,
			b,
			z0
		]
	]);
}
var giwaProf = (t) => .45 * t + .55 * t * t;
var ROOF_STYLE = {
	hip: 0,
	paljak: 1,
	gable: 2
};
function roof(tb, F, a, b, o, ze, rise, ar, { thatch = false, lift = 0, kick = 0, t1 = 1, style = "hip", zt, H, slot }) {
	const s = tb.W.b, k = kick, top = H < 6e3 ? H : ze + rise;
	F.inst("roof", roofInst(F.at([0, 0]), F.angle([1, 0]), [
		a,
		b,
		o,
		ze,
		rise,
		ar,
		lift,
		k,
		t1,
		zt,
		H
	], [
		ROOF_STYLE[style],
		thatch ? 1 : 0,
		slot
	], s), true, [
		[
			-(a + o + k + .7),
			-(b + o + k),
			ze
		],
		[
			a + o + k + .7,
			b + o + k,
			top
		],
		[
			a + o + k + .7,
			-(b + o + k),
			ze
		],
		[
			-(a + o + k + .7),
			b + o + k,
			ze
		]
	]);
}
function giwaRoof(tb, F, a, b, zt, K, slot, opts = {}) {
	const o = opts.eave ?? K.eaveOutM, be = b + o, ae = a + o, ze = zt - .15, rise = clamp(K.riseK * be, K.riseM[0], K.riseM[1]);
	const R = K.ridge, ar = opts.pyramid ? 0 : Math.max(.3 * ae, ae - K.hipK * be), zr = ze + rise, top = opts.t1 ? ze + rise * giwaProf(opts.t1) : zr + R.upM;
	const style = opts.t1 || opts.pyramid ? "hip" : opts.style || "hip";
	roof(tb, F, a, b, o, ze, rise, ar, {
		lift: K.cornerLiftM,
		kick: K.cornerKickM * .7,
		t1: opts.t1 ?? 1,
		style,
		zt,
		H: opts.t1 ? 6553.5 : top,
		slot
	});
	return {
		ze,
		rise,
		zr,
		top
	};
}
function roofStyle(b, K, u) {
	const S = K.roofStyles, w = b <= S.narrowHalfM ? S.narrow : S.wide;
	return u < w[0] ? "paljak" : u < w[0] + w[1] ? "gable" : "hip";
}
function giwaHouse(tb, F, a, b, K, r) {
	const zt = K.baseM + lerp(K.wallM[0], K.wallM[1], clamp((b * 2 - 5) / 5, 0, 1)) * (.92 + .16 * r(1));
	houseWalls(tb, F, a, b, 0, zt, WALL$1.HOUSE, K, r(2));
	giwaRoof(tb, F, a, b, zt, K, Math.floor(r(3) * 3) % 3, { style: roofStyle(b, K, r(5)) });
}
function thatchHouse(tb, F, a, b, K, r) {
	const T = K.thatch, zt = T.baseM + T.wallM * (.93 + .14 * r(1)), o = T.eaveOutM, be = b + o, ae = a + o;
	const ze = zt + .05, rise = clamp(T.riseK * be, T.riseM[0], T.riseM[1]), ar = Math.max(.12 * ae, ae - T.hipK * be);
	houseWalls(tb, F, a, b, 0, zt, WALL$1.MUD, K, r(2));
	roof(tb, F, a, b, o, ze, rise, ar, {
		thatch: true,
		zt,
		H: ze + rise,
		slot: Math.floor(r(3) * 3) % 3
	});
}
function hall(tb, F, a, b, K, r) {
	const T = K.tall, slot = Math.floor(r(3) * 3) % 3, z1 = K.baseM + T.hallStoreyM[0], set = T.hallSetM, a2 = a - set, b2 = b - set;
	houseWalls(tb, F, a, b, 0, z1, WALL$1.HOUSE, K, r(2));
	const be = b + K.eaveOutM, skirt = giwaRoof(tb, F, a, b, z1, K, slot, { t1: clamp(1 - (b2 - .3) / be, .3, .8) });
	const z2 = skirt.top - .3 + T.hallStoreyM[1];
	houseWalls(tb, F, a2, b2, skirt.top - .3, z2, WALL$1.STOREY, K, r(4), T.hallStoreyM[1]);
	giwaRoof(tb, F, a2, b2, z2, K, slot, { style: "paljak" });
}
function pagoda(tb, F, s, H, K, r) {
	const T = K.tall, slot = Math.floor(r(3) * 3) % 3, spire = Math.min(T.spireM, H * .12), body = Math.max(12, H - spire - 2);
	const floors = clamp(Math.round(body / Math.max(T.pagodaStoreyMinM, body / 13)), 3, 13), st = body / (floors + .35);
	let z = 0, h = s;
	for (let f = 0; f < floors; f++) {
		const storey = f ? st : st * 1.35, zt = z + storey, last = f === floors - 1, next = h * (1 - T.pagodaShrink);
		houseWalls(tb, F, h, h, z, zt, f ? WALL$1.STOREY : WALL$1.HOUSE, K, r(10 + f), storey);
		if (last) {
			const R = giwaRoof(tb, F, h, h, zt, K, slot, {
				pyramid: true,
				eave: T.pagodaEaveM
			});
			tb.W.kind = HANOK_KIND.ROOF;
			tb.W.w = [
				0,
				0,
				0,
				0
			];
			tb.W.m = [
				3,
				0,
				255,
				255
			];
			box$1(F, .25, .25, R.zr - .3, R.zr + spire, true);
		} else {
			const be = h + T.pagodaEaveM, t1 = clamp(1 - (next - .2) / be, .25, .85);
			z = giwaRoof(tb, F, h, h, zt, K, slot, {
				t1,
				eave: T.pagodaEaveM
			}).top - .25;
		}
		h = next;
	}
}
function tower(tb, F, a, b, H, K, r) {
	const T = K.tall, slot = Math.floor(r(3) * 3) % 3, top = Math.max(T.podiumM + 2 * T.storeyM, H - 2.5);
	const floors = Math.max(2, Math.round((top - T.podiumM) / T.storeyM)), st = (top - T.podiumM) / floors;
	houseWalls(tb, F, a, b, 0, top, WALL$1.STOREYS, K, r(2), st, [T.skirtStep.find(([n]) => floors <= n)[1], Math.round(T.podiumM * 20)]);
	const pa = a + T.podiumOutM, pb = b + T.podiumOutM;
	houseWalls(tb, F, pa, pb, 0, T.podiumM, WALL$1.HOUSE, K, r(4));
	const be = pb + K.eaveOutM, t1 = clamp(1 - (b - .2) / be, .2, .7);
	giwaRoof(tb, F, pa, pb, T.podiumM, K, slot, { t1 });
	const G = T.skirtGroup, step = T.skirtStep.find(([n]) => floors <= n)[1], k = K.cornerKickM * .7, rise = T.skirtRiseM;
	const C = [
		[-a, -b],
		[a, -b],
		[a, b],
		[-a, b]
	], sides = C.map((p, s) => {
		const q = C[(s + 1) % 4], len = Math.hypot(q[0] - p[0], q[1] - p[1]), d = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
		return {
			p,
			d,
			n: [d[1], -d[0]],
			len,
			groups: skirtGroups(len, G)
		};
	});
	for (let f = step; f < floors; f += step) {
		const zi = T.podiumM + f * st + .15, far = f / step % 3 === 0;
		for (const { p, d, n, len, groups } of sides) for (const [x0, x1] of groups) {
			const c0 = x0 <= 1e-6, c1 = x1 >= len - 1e-6, o = c0 || c1 ? G.cornerOutM : G.outM, ck = o + k;
			const on0 = c0 ? ck : o, al0 = c0 ? ck : G.flareM, on1 = c1 ? ck : o, al1 = c1 ? ck : G.flareM;
			const w0 = [
				p[0] + d[0] * x0,
				p[1] + d[1] * x0,
				zi
			], w1 = [
				p[0] + d[0] * x1,
				p[1] + d[1] * x1,
				zi
			];
			const e0 = [
				w0[0] + n[0] * on0 - d[0] * al0,
				w0[1] + n[1] * on0 - d[1] * al0,
				zi - rise
			], e1 = [
				w1[0] + n[0] * on1 + d[0] * al1,
				w1[1] + n[1] * on1 + d[1] * al1,
				zi - rise
			];
			F.inst("skirt", skirtInst(F.at(w0), zi, F.angle(d), x1 - x0, x0, [
				on0,
				al0,
				on1,
				al1
			], c0 ? G.liftM[0] : G.liftM[1], c1 ? G.liftM[0] : G.liftM[1], o, slot), far, [
				w0,
				w1,
				e0,
				e1
			]);
		}
	}
	if (a / b >= T.triRoofAspect) {
		const leg = clamp(G.cornerK * 2 * a, G.cornerM[0], G.cornerM[1]), ae = Math.max(2, leg / 2), xe = a - ae, am = Math.max(2, Math.min(a * .34, xe - ae - 1));
		giwaRoof(tb, F.shift(-xe, 0), ae, b, top, K, slot, { style: "paljak" });
		giwaRoof(tb, F.shift(xe, 0), ae, b, top, K, slot, { style: "paljak" });
		houseWalls(tb, F, am, b * .92, top - .2, top + 2.2, WALL$1.STOREY, K, r(6), 2.4);
		giwaRoof(tb, F, am, b * .92, top + 2.2, K, slot, { style: "paljak" });
	} else giwaRoof(tb, F, a, b, top, K, slot, { style: "paljak" });
}
function walls(tb, at, mine, ux, uy, w, K) {
	const C = K.compound, W = tb.W, stone = w.stone, t = (stone ? K.lot.wallThickM : C.wallThickM) / 2, z = stone ? K.lot.stoneWallM : C.wallM;
	const { hx, hy } = w, gate = Math.min(C.gateM, hx) / 2, g = w.gate;
	const segs = [
		[[-hx, -g * hy], [hx, -g * hy]],
		[[hx, -hy], [hx, hy]],
		[[-hx, hy], [-hx, -hy]],
		[[-hx, g * hy], [-gate, g * hy]],
		[[gate, g * hy], [hx, g * hy]]
	];
	let n = 0;
	for (const [p, q] of segs) {
		const m = at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
		if (!mine(m)) continue;
		const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
		if (l < .3) continue;
		const F = frame(tb, m, ux, uy), ex = (q[0] - p[0]) / l, ey = (q[1] - p[1]) / l, nx = -ey, ny = ex;
		const P = (s, d, zz) => {
			const x = (s - .5) * l, y = d;
			return [
				x * ex + y * nx,
				x * ey + y * ny,
				zz
			];
		};
		W.m = [
			0,
			0,
			Math.min(255, Math.round((z + .35) * 10)),
			0
		];
		W.kind = stone ? HANOK_KIND.STONE : HANOK_KIND.DAM;
		const lq = Math.min(65535, Math.round(l * 20));
		W.w = [
			0,
			lq & 255,
			lq >>> 8,
			0
		];
		const tz = stone ? z - .15 : z;
		F.quad([
			P(0, t, 0),
			P(1, t, 0),
			P(1, t * (stone ? .75 : 1), tz),
			P(0, t * (stone ? .75 : 1), tz)
		], [
			nx,
			ny,
			0
		], [
			0,
			l,
			l,
			0
		], "hi");
		F.quad([
			P(1, -t, 0),
			P(0, -t, 0),
			P(0, -t * (stone ? .75 : 1), tz),
			P(1, -t * (stone ? .75 : 1), tz)
		], [
			-nx,
			-ny,
			0
		], [
			l,
			0,
			0,
			l
		], "hi");
		F.quad([
			P(0, -t, 0),
			P(0, t, 0),
			P(0, t, z),
			P(0, -t, z)
		], [
			-ex,
			-ey,
			0
		], void 0, "hi");
		F.quad([
			P(1, t, 0),
			P(1, -t, 0),
			P(1, -t, z),
			P(1, t, z)
		], [
			ex,
			ey,
			0
		], void 0, "hi");
		if (stone) {
			F.quad([
				P(0, t * .75, tz),
				P(1, t * .75, tz),
				P(1, 0, z),
				P(0, 0, z)
			], norm([
				nx,
				ny,
				1.2
			]), [
				0,
				l,
				l,
				0
			], "hi");
			F.quad([
				P(1, -t * .75, tz),
				P(0, -t * .75, tz),
				P(0, 0, z),
				P(1, 0, z)
			], norm([
				-nx,
				-ny,
				1.2
			]), [
				l,
				0,
				0,
				l
			], "hi");
		} else {
			W.kind = HANOK_KIND.ROOF;
			W.m[0] = 0;
			const c = t + .16, zc = z + .35, zo = z - .05;
			F.quad([
				P(0, c, zo),
				P(1, c, zo),
				P(1, 0, zc),
				P(0, 0, zc)
			], norm([
				nx * .35,
				ny * .35,
				c
			]), [
				0,
				l,
				l,
				0
			], "hi");
			F.quad([
				P(1, -c, zo),
				P(0, -c, zo),
				P(0, 0, zc),
				P(1, 0, zc)
			], norm([
				-nx * .35,
				-ny * .35,
				c
			]), [
				l,
				0,
				0,
				l
			], "hi");
		}
		n++;
	}
	const gm = at(0, g * hy);
	if (!stone && mine(gm)) {
		const G = C.gateRoof, F = frame(tb, gm, ux, uy), hw = G.widthM / 2, hd = G.depthM / 2, zt = G.heightM, Hq = Math.min(65535, Math.round((zt + 1) * 10));
		W.kind = HANOK_KIND.WALL;
		W.b[2] = 0;
		W.w = [
			0,
			0,
			0,
			0
		];
		W.m = [
			0,
			0,
			Hq & 255,
			Hq >>> 8
		];
		for (const x of [-gate, gate]) box$1(F.shift(x, 0), .14, .14, 0, zt, false, null, "hi");
		W.kind = HANOK_KIND.ROOF;
		W.m = [
			0,
			0,
			Hq & 255,
			Hq >>> 8
		];
		for (const sd of [-1, 1]) F.quad([
			[
				-hw,
				sd * hd,
				zt
			],
			[
				hw,
				sd * hd,
				zt
			],
			[
				hw,
				0,
				zt + .8
			],
			[
				-hw,
				0,
				zt + .8
			]
		], norm([
			0,
			sd * .8,
			hd
		]), [
			-hw,
			hw,
			hw,
			-hw
		], "hi");
		n++;
	}
	return n;
}
registerCityPart("hanok", {
	building: hanokBuilding,
	skirtTemplate,
	roofTemplate,
	boxTemplate
});
// dist/web/modes/coaster/festoon.mjs
var festoon_exports = /* @__PURE__ */ __exportAll({
	FESTOON: () => FESTOON,
	FestoonLayer: () => FestoonLayer,
	default: () => FestoonLayer,
	festoonBulbs: () => festoonBulbs,
	keepAt: () => keepAt,
	survivors: () => survivors
});
var EARTH = 40075016.68557849;
var TILE_Z = 14;
var FESTOON = Object.freeze({
	minH: 20,
	share: .3,
	towerH: 80,
	towerShare: .15,
	roofM: 6,
	vertM: 8,
	roofMax: 64,
	vertMax: 32,
	aboveM: .8,
	minPx: 5,
	palette: [
		"#FFE6B8",
		"#FF9FC8",
		"#C7A6FF"
	],
	weights: [
		.45,
		.3,
		.25
	],
	zoomOn: 14,
	zoomKeep: [
		[14, 1 / 3],
		[15, 2 / 3],
		[16, 1]
	],
	vertZoom: 16,
	cap: {
		phone: 1600,
		desk: 3200
	},
	vertShare: .3,
	twinkleShare: .33,
	twinkleAmp: .4,
	twinkleS: [4, 8],
	bright: 1,
	wt: [1, .28],
	scale: 1.15,
	cacheTiles: 18
});
var mercX$1 = (lon) => lon / 360 + .5;
var mercY$1 = (lat) => .5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
var O = {
	x: mercX$1(ORIGIN[0]),
	y: mercY$1(ORIGIN[1])
};
var hash01 = (id, salt) => {
	let h = (Math.imul(id >>> 0 ^ 2654435769, 2246822507) ^ Math.imul(salt + 1, 3266489909)) >>> 0;
	h ^= h >>> 15;
	h = Math.imul(h, 739982445) >>> 0;
	h ^= h >>> 12;
	h = Math.imul(h, 695872825) >>> 0;
	h ^= h >>> 15;
	return (h >>> 0) / 4294967296;
};
var pick = (u, w) => {
	let a = 0;
	for (let i = 0; i < w.length; i++) {
		a += w[i];
		if (u < a) return i;
	}
	return w.length - 1;
};
function keepAt(zoom, F = FESTOON) {
	const k = F.zoomKeep;
	if (zoom < F.zoomOn) return 0;
	if (zoom <= k[0][0]) return k[0][1];
	for (let i = 1; i < k.length; i++) if (zoom <= k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * (zoom - k[i - 1][0]) / (k[i][0] - k[i - 1][0]);
	return k[k.length - 1][1];
}
function festoonBulbs(layer, { x, y, z = TILE_Z }, F = FESTOON) {
	const out = [], roofs = [], verts = [];
	if (!layer) return {
		data: /* @__PURE__ */ new Float32Array(0),
		roofs,
		verts
	};
	const n = 2 ** z, E = layer.extent, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / n))), mu = 1 / (EARTH * Math.cos(lat));
	const marks = LANDMARKS.map((L) => {
		const [mx, my] = landmarkMerc(L);
		return {
			x: (mx * n - x) * E,
			y: (my * n - y) * E,
			r: L.hide.radiusM * mu * n * E,
			minH: L.hide.minH
		};
	});
	const wx = (v) => (v / E + x) / n, wy = (v) => (v / E + y) / n, inTile = (u, v) => u >= 0 && u < E && v >= 0 && v < E;
	for (let i = 0; i < layer.length; i++) {
		const f = layer.feature(i), p = f.properties || {};
		if (p.hide_3d === true || p.hide_3d === "true") continue;
		const H = +p.render_height;
		if (!(H >= F.minH)) continue;
		let flat;
		try {
			flat = f.loadGeometry().map((r) => r.flatMap((q) => [q.x, q.y]));
		} catch {
			continue;
		}
		{
			let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
			for (const a of flat) for (let k = 0; k < a.length; k += 2) {
				x0 = Math.min(x0, a[k]);
				x1 = Math.max(x1, a[k]);
				y0 = Math.min(y0, a[k + 1]);
				y1 = Math.max(y1, a[k + 1]);
			}
			const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
			if (marks.some((m) => H >= m.minH && Math.hypot(cx - m.x, cy - m.y) < m.r && Math.max(x1 - x0, y1 - y0) < 2.5 * m.r)) continue;
		}
		const base = Math.max(0, +p.render_min_height || 0), zTop = (H + F.aboveM) * mu;
		for (const poly of classifyRings(flat)) {
			const ring = poly.outer, m = ring.length / 2;
			if (m < 3) continue;
			let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
			for (let k = 0; k < ring.length; k += 2) {
				x0 = Math.min(x0, ring[k]);
				x1 = Math.max(x1, ring[k]);
				y0 = Math.min(y0, ring[k + 1]);
				y1 = Math.max(y1, ring[k + 1]);
			}
			const key = (Math.round(wx((x0 + x1) / 2) * 2 ** 25) ^ Math.imul(Math.round(wy((y0 + y1) / 2) * 2 ** 25), 668265261)) >>> 0;
			const rank = hash01(key, 1), tower = H >= F.towerH && hash01(key, 2) < F.towerShare, roof = rank < F.share;
			if (!roof && !tower) continue;
			const col = pick(hash01(key, 3), F.weights);
			let per = 0;
			for (let k = 0; k < m; k++) {
				const b = (k + 1) % m;
				per += Math.hypot(ring[2 * b] - ring[2 * k], ring[2 * b + 1] - ring[2 * k + 1]);
			}
			const perM = per / (n * E) / mu;
			if (perM < 8) continue;
			if (roof) {
				const r = rank / F.share, cnt = Math.min(F.roofMax, Math.max(4, Math.round(perM / F.roofM))), step = per / cnt;
				let s = 0, idx = 0, next = 0, kept = 0;
				for (let k = 0; k < m && idx < cnt; k++) {
					const ax = ring[2 * k], ay = ring[2 * k + 1], b = (k + 1) % m, bx = ring[2 * b], by = ring[2 * b + 1], L = Math.hypot(bx - ax, by - ay);
					while (next <= s + L && idx < cnt) {
						const u = L ? (next - s) / L : 0, px = ax + (bx - ax) * u, py = ay + (by - ay) * u;
						if (inTile(px, py)) {
							out.push(wx(px) - O.x, wy(py) - O.y, zTop, r, idx, col, hash01(key + idx * 7919, 4));
							kept++;
						}
						idx++;
						next += step;
					}
					s += L;
				}
				if (kept) roofs.push([r, kept]);
			}
			if (tower) {
				const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
				let a = 0, best = -1;
				for (let k = 0; k < m; k++) {
					const d = Math.hypot(ring[2 * k] - cx, ring[2 * k + 1] - cy);
					if (d > best) {
						best = d;
						a = k;
					}
				}
				let b = a;
				best = -1;
				for (let k = 0; k < m; k++) {
					const d = Math.hypot(ring[2 * k] - ring[2 * a], ring[2 * k + 1] - ring[2 * a + 1]);
					if (d > best) {
						best = d;
						b = k;
					}
				}
				const cnt = Math.min(F.vertMax, Math.max(2, Math.floor((H - base) / F.vertM))), rv = hash01(key, 2) / F.towerShare;
				for (const k of a === b ? [a] : [a, b]) {
					if (!inTile(ring[2 * k], ring[2 * k + 1])) continue;
					for (let j = 1; j <= cnt; j++) out.push(wx(ring[2 * k]) - O.x, wy(ring[2 * k + 1]) - O.y, (base + (H - base) * j / cnt) * mu, rv, cnt - j, col + 4, hash01(key + k * 31 + j * 7919, 5));
					verts.push([rv, cnt]);
				}
			}
		}
	}
	return {
		data: new Float32Array(out),
		roofs,
		verts
	};
}
function survivors(T, k, kv, stride, part = "all") {
	let c = 0;
	if (part !== "vert") {
		for (const [r, n] of T.roofs) if (r < k) c += Math.ceil(n / stride);
	}
	if (part !== "roof" && kv > 0) {
		for (const [r, n] of T.verts) if (r < kv) c += Math.ceil(n / stride);
	}
	return c;
}
var f = (v) => Number(v).toFixed(4);
var VS$5 = `#version 300 es
layout(location=0) in vec3 a_p;    // 메르카토르(ORIGIN 뺌), z 도 메르카토르 단위
layout(location=1) in vec4 a_d;    // rank(0..1, 작을수록 먼저 켠다), 줄 안 차례, 색 + 4 × 세로, 반짝임 해시
uniform mat4 u_matrix; uniform float u_size, u_core, u_keep, u_vert, u_stride, u_time, u_anim, u_bright;
uniform vec3 u_pal[3];
out vec3 v_rgb; out vec2 v_mix;
void main(){
  float vert = step(3.5, a_d.z), keep = mix(u_keep, u_vert, vert);
  float fade = 1. - smoothstep(keep - .06, keep, a_d.x);   // 몫이 바뀌는 자리에서 서서히
  if (fade <= .01 || mod(a_d.y, u_stride) >= .5) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
  gl_Position = u_matrix * vec4(a_p, 1.);
  gl_Position.z -= 2e-4 * gl_Position.w;   // 지붕 · 모서리 벽보다 한 터럭 앞
  gl_PointSize = u_size;
  float h = a_d.w, tw = 1.;
  if (u_anim > .5 && h < ${f(FESTOON.twinkleShare)}) tw = 1. + ${f(FESTOON.twinkleAmp)} * sin(6.283185 * (u_time / (${f(FESTOON.twinkleS[0])} + h * ${f((FESTOON.twinkleS[1] - FESTOON.twinkleS[0]) / FESTOON.twinkleShare)}) + h * 61.));
  v_rgb = u_pal[int(mod(a_d.z, 4.))];
  v_mix = vec2(u_core, u_bright * fade * tw);
}`;
var FestoonLayer = class {
	constructor(F = FESTOON) {
		this.F = F;
		this.tiles = /* @__PURE__ */ new Map();
		this.want = /* @__PURE__ */ new Set();
		this.M = /* @__PURE__ */ new Float32Array(16);
		this.stats = {
			tiles: 0,
			bulbs: 0,
			drawn: 0,
			keep: 0,
			ms: 0
		};
		this.queue = [];
	}
	init(gl) {
		if (this.p || this.broken) return;
		try {
			this.p = compile(gl, VS$5, BULB_FS);
		} catch (e) {
			this.broken = true;
			console.error("coaster festoon: off —", e);
			return;
		}
		this.u = Object.fromEntries([
			"u_matrix",
			"u_size",
			"u_core",
			"u_keep",
			"u_vert",
			"u_stride",
			"u_time",
			"u_anim",
			"u_bright",
			"u_pal",
			"u_wt"
		].map((n) => [n, gl.getUniformLocation(this.p, n)]));
		this.pal = new Float32Array(this.F.palette.flatMap(hexRGB));
		this.gl = gl;
	}
	update(map) {
		if (!this.p) return;
		const now = performance.now();
		if (now - (this.looked || 0) < 300) return;
		this.looked = now;
		const man = map.style?.tileManagers?.ofm;
		if (!man) return;
		const c = map.getCenter(), n = 2 ** TILE_Z, cx = (c.lng + 180) / 360 * n, cy = (1 - Math.log(Math.tan(Math.PI / 4 + c.lat * Math.PI / 360)) / Math.PI) / 2 * n, all = [];
		for (const id of man.getRenderableIds?.() || []) {
			const t = man.getTileByID(id), q = t?.tileID?.canonical;
			if (!q || q.z !== TILE_Z || !t.latestFeatureIndex?.rawTileData) continue;
			all.push({
				k: `${q.x}/${q.y}`,
				x: q.x,
				y: q.y,
				raw: t.latestFeatureIndex.rawTileData,
				d: Math.hypot(q.x + .5 - cx, q.y + .5 - cy)
			});
		}
		all.sort((a, b) => a.d - b.d || a.x - b.x || a.y - b.y);
		const near = all.slice(0, this.F.cacheTiles);
		this.want = new Set(near.map((w) => w.k));
		for (const w of near) {
			const T = this.tiles.get(w.k);
			if (T) T.seen = now;
		}
		this.queue = near.filter((w) => !this.tiles.has(w.k));
	}
	buildOne() {
		const q = this.queue.shift();
		if (!q || !this.gl) return false;
		if (this.tiles.size >= this.F.cacheTiles && !this.evict(1)) {
			this.queue.unshift(q);
			return false;
		}
		const t0 = performance.now(), gl = this.gl;
		let B;
		try {
			B = festoonBulbs(decodeTile(q.raw, /* @__PURE__ */ new Set(["building"])).building, {
				x: q.x,
				y: q.y
			}, this.F);
		} catch (e) {
			console.error("coaster festoon: tile", q.k, e);
			B = {
				data: /* @__PURE__ */ new Float32Array(0),
				roofs: [],
				verts: []
			};
		}
		const data = B.data, T = {
			n: data.length / 7,
			seen: performance.now(),
			box: null,
			roofs: B.roofs,
			verts: B.verts,
			d: q.k
		};
		if (T.n) {
			let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
			for (let i = 0; i < data.length; i += 7) {
				x0 = Math.min(x0, data[i]);
				x1 = Math.max(x1, data[i]);
				y0 = Math.min(y0, data[i + 1]);
				y1 = Math.max(y1, data[i + 1]);
			}
			T.box = [
				x0 + O.x,
				y0 + O.y,
				x1 + O.x,
				y1 + O.y
			];
			T.b = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, T.b);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
			T.va = gl.createVertexArray();
			gl.bindVertexArray(T.va);
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
			gl.enableVertexAttribArray(1);
			gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
			gl.bindVertexArray(null);
			gl.bindBuffer(gl.ARRAY_BUFFER, null);
		}
		this.tiles.set(q.k, T);
		this.stats.ms = performance.now() - t0;
		return true;
	}
	evict(need) {
		const old = [...this.tiles].filter(([k]) => !this.want.has(k)).sort((a, b) => a[1].seen - b[1].seen);
		let done = 0;
		while (done < need && old.length) {
			const [k, T] = old.shift();
			this.drop(T);
			this.tiles.delete(k);
			done++;
		}
		return done >= need;
	}
	pump(map, repaint) {
		if (this.idle || !this.queue.length) return;
		const run = () => {
			this.idle = 0;
			if (!this.gl) return;
			if (map.isMoving()) {
				this.pump(map, repaint);
				return;
			}
			if (this.buildOne()) repaint();
		};
		this.idle = typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 600 }) : setTimeout(run, 60);
	}
	pending() {
		return this.queue.length > 0;
	}
	render(gl, matrix, opts = {}) {
		if (!this.p) return;
		const { zoom = 15, phone = false, reducedMotion = false, bounds, pixelRatio = 1, now = performance.now() } = opts, F = this.F;
		const grow = cityGrow(phone, zoom);
		let keep = keepAt(zoom, F) * grow;
		this.stats.keep = keep;
		this.stats.drawn = 0;
		if (keep <= 0) return;
		let x0 = -Infinity, y0 = -Infinity, x1 = Infinity, y1 = Infinity;
		if (bounds) {
			x0 = Math.min(bounds[0], bounds[2]);
			x1 = Math.max(bounds[0], bounds[2]);
			y0 = Math.min(bounds[1], bounds[3]);
			y1 = Math.max(bounds[1], bounds[3]);
		}
		const vis = [];
		for (const T of this.tiles.values()) if (T.n && !(T.box[2] < x0 || T.box[0] > x1 || T.box[3] < y0 || T.box[1] > y1)) vis.push(T);
		if (!vis.length) return;
		const mpp = EARTH * Math.cos(ORIGIN[1] * Math.PI / 180) / (512 * 2 ** zoom), stride = Math.max(1, Math.ceil(F.minPx * mpp / F.roofM));
		const cap = phone ? F.cap.phone : F.cap.desk, count = (k, kv, part) => vis.reduce((s, T) => s + survivors(T, k, kv, stride, part), 0);
		let vert = zoom >= F.vertZoom ? Math.min(1, zoom - F.vertZoom + .3) * grow : 0;
		const memo = `${stride}|${keep.toFixed(3)}|${vert.toFixed(2)}|${cap}|${vis.map((T) => T.d).join()}`;
		if (this.capMemo?.k === memo) ({keep, vert} = this.capMemo);
		else {
			while (vert > 0 && count(0, vert, "vert") > cap * F.vertShare) vert = Math.max(0, vert - .1);
			const rest = cap - count(0, vert, "vert");
			while (keep > 0 && count(keep, 0, "roof") > rest) keep = Math.max(0, keep - .05);
			this.capMemo = {
				k: memo,
				keep,
				vert,
				drawn: count(keep, vert)
			};
		}
		this.stats.drawn = this.capMemo.drawn;
		if (keep <= 0) return;
		const MT = this.M;
		MT.set(matrix);
		for (let r = 0; r < 4; r++) MT[12 + r] = matrix[r] * O.x + matrix[4 + r] * O.y + matrix[12 + r];
		const sz = bulbSize(zoom, pixelRatio, F.scale);
		lightsOn(gl);
		gl.useProgram(this.p);
		gl.uniformMatrix4fv(this.u.u_matrix, false, MT);
		gl.uniform1f(this.u.u_size, sz.point);
		gl.uniform1f(this.u.u_core, sz.coreFrac);
		gl.uniform1f(this.u.u_keep, keep);
		gl.uniform1f(this.u.u_vert, vert);
		gl.uniform1f(this.u.u_stride, stride);
		gl.uniform1f(this.u.u_time, now / 1e3);
		gl.uniform1f(this.u.u_anim, reducedMotion ? 0 : 1);
		gl.uniform1f(this.u.u_bright, F.bright);
		gl.uniform3fv(this.u.u_pal, this.pal);
		gl.uniform2f(this.u.u_wt, F.wt[0], F.wt[1]);
		for (const T of vis) {
			gl.bindVertexArray(T.va);
			gl.drawArrays(gl.POINTS, 0, T.n);
		}
		gl.bindVertexArray(null);
		lightsOff(gl);
		this.stats.tiles = this.tiles.size;
		this.stats.bulbs = vis.reduce((s, T) => s + T.n, 0);
		this.stats.keepCapped = keep;
		this.stats.vert = vert;
	}
	animating() {
		return this.stats.drawn > 0;
	}
	drop(T) {
		const gl = this.gl;
		if (gl && T.b) {
			gl.deleteBuffer(T.b);
			gl.deleteVertexArray(T.va);
		}
	}
	dispose(gl) {
		for (const T of this.tiles.values()) this.drop(T);
		this.tiles.clear();
		this.queue = [];
		this.want = /* @__PURE__ */ new Set();
		this.looked = 0;
		if (this.idle) {
			(typeof cancelIdleCallback === "function" ? cancelIdleCallback : clearTimeout)(this.idle);
			this.idle = 0;
		}
		if (this.p) gl.deleteProgram(this.p);
		this.p = null;
		this.gl = null;
	}
};
// dist/web/city/bloom.mjs
var bloom_exports = /* @__PURE__ */ __exportAll({ NightBloom: () => NightBloom });
var VS$4 = `#version 300 es
out vec2 v_uv;
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v_uv = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
var FS_PRE = `#version 300 es
precision highp float;
in vec2 v_uv; uniform sampler2D u_src; uniform vec3 u_th; uniform vec3 u_tint; out vec4 o;
vec3 pass(vec3 c){
  float warm = smoothstep(-.05, .25, c.r - c.b), b = max(dot(c, vec3(.2126, .7152, .0722)) * mix(.85, 1.15, warm), .85 * max(c.r, max(c.g, c.b)));   // 따뜻한 불빛은 더, 차가운 회청색(바탕 글자)은 덜
  return c * smoothstep(u_th.x - u_th.y, u_th.x + u_th.y, b);   // 문턱을 넘은 픽셀은 색 그대로(초과분만 쓰면 겨우 넘는 작은 창이 0 에 가까웠다)
}
void main(){
  ivec2 sz = textureSize(u_src, 0), p0 = ivec2(gl_FragCoord.xy) * 4; vec3 c = vec3(0.);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) c += pass(texelFetch(u_src, min(p0 + ivec2(x, y), sz - 1), 0).rgb);
  o = vec4(c / 16. * u_tint, 1.);
}`;
var FS_DOWN = `#version 300 es
precision highp float;
in vec2 v_uv; uniform sampler2D u_src; uniform vec2 u_texel; out vec4 o;
void main(){
  vec2 d = u_texel;
  vec3 c = texture(u_src, v_uv).rgb * 4.;
  c += texture(u_src, v_uv - d).rgb + texture(u_src, v_uv + d).rgb + texture(u_src, v_uv + vec2(d.x, -d.y)).rgb + texture(u_src, v_uv - vec2(d.x, -d.y)).rgb;
  o = vec4(c / 8., 1.);
}`;
var FS_UP = `#version 300 es
precision highp float;
in vec2 v_uv; uniform sampler2D u_src; uniform vec2 u_texel; uniform float u_k; out vec4 o;
void main(){
  vec2 d = u_texel;
  vec3 c = texture(u_src, v_uv + vec2(-2. * d.x, 0.)).rgb + texture(u_src, v_uv + vec2(2. * d.x, 0.)).rgb
         + texture(u_src, v_uv + vec2(0., -2. * d.y)).rgb + texture(u_src, v_uv + vec2(0., 2. * d.y)).rgb;
  c += (texture(u_src, v_uv + vec2(-d.x, d.y)).rgb + texture(u_src, v_uv + vec2(d.x, d.y)).rgb
      + texture(u_src, v_uv + vec2(-d.x, -d.y)).rgb + texture(u_src, v_uv + vec2(d.x, -d.y)).rgb) * 2.;
  o = vec4(c / 12. * u_k, 1.);
}`;
var FS_OUT = `#version 300 es
precision highp float;
in vec2 v_uv; uniform sampler2D u_src; uniform float u_k; out vec4 o;
void main(){
  vec3 g = min(texture(u_src, v_uv).rgb * u_k, vec3(1.));
  float a = max(g.r, max(g.g, g.b));
  if (a < .002) discard;
  o = vec4(g, a);
}`;
var MAX_PX = 8294400;
function program(gl, fs) {
	const sh = (t, s) => {
		const x = gl.createShader(t);
		gl.shaderSource(x, s);
		gl.compileShader(x);
		if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) {
			const m = gl.getShaderInfoLog(x);
			gl.deleteShader(x);
			throw Error("night-bloom shader: " + m);
		}
		return x;
	};
	const p = gl.createProgram(), a = sh(gl.VERTEX_SHADER, VS$4), b = sh(gl.FRAGMENT_SHADER, fs);
	gl.attachShader(p, a);
	gl.attachShader(p, b);
	gl.linkProgram(p);
	gl.deleteShader(a);
	gl.deleteShader(b);
	if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
		const m = gl.getProgramInfoLog(p);
		gl.deleteProgram(p);
		throw Error("night-bloom link: " + m);
	}
	const u = {};
	for (const k of [
		"u_src",
		"u_texel",
		"u_th",
		"u_tint",
		"u_k"
	]) u[k] = gl.getUniformLocation(p, k);
	return {
		p,
		u
	};
}
var NightBloom = class {
	init(gl) {
		this.gl = gl;
		this.broken = false;
		try {
			this.pre = program(gl, FS_PRE);
			this.down = program(gl, FS_DOWN);
			this.up = program(gl, FS_UP);
			this.out = program(gl, FS_OUT);
		} catch (e) {
			console.warn("night-bloom: off", e);
			this.broken = true;
			for (const P of [
				this.pre,
				this.down,
				this.up,
				this.out
			]) if (P) gl.deleteProgram(P.p);
			this.pre = this.down = this.up = this.out = null;
			return;
		}
		this.vao = gl.createVertexArray();
		this.half = !!gl.getExtension("EXT_color_buffer_float");
		this.src = null;
		this.chain = [];
		this.w = 0;
		this.h = 0;
	}
	tex(gl, w, h, half) {
		const t = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, t);
		if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
		else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		for (const [k, v] of [
			[gl.TEXTURE_MIN_FILTER, gl.LINEAR],
			[gl.TEXTURE_MAG_FILTER, gl.LINEAR],
			[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
			[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
		]) gl.texParameteri(gl.TEXTURE_2D, k, v);
		return t;
	}
	resize(gl, w, h, levels) {
		if (w === this.w && h === this.h && levels === this.chain.length) return;
		this.free(gl);
		this.w = w;
		this.h = h;
		this.src = this.tex(gl, w, h, false);
		let cw = Math.ceil(w / 2), ch = Math.ceil(h / 2);
		for (let i = 0; i < levels; i++) {
			cw = Math.max(1, Math.ceil(cw / 2));
			ch = Math.max(1, Math.ceil(ch / 2));
			const t = this.tex(gl, cw, ch, this.half), fb = gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
			if (i === 0 && this.half && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);
				gl.deleteFramebuffer(fb);
				gl.deleteTexture(t);
				this.half = false;
				this.w = 0;
				this.resize(gl, w, h, levels);
				return;
			}
			this.chain.push({
				t,
				fb,
				w: cw,
				h: ch
			});
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}
	pass(gl, P, src, dst, texel) {
		gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : this.outFb);
		gl.viewport(0, 0, dst ? dst.w : this.w, dst ? dst.h : this.h);
		gl.useProgram(P.p);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, src);
		gl.uniform1i(P.u.u_src, 0);
		if (P.u.u_texel && texel) gl.uniform2f(P.u.u_texel, texel[0], texel[1]);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}
	render(gl, { strength = 1.2, threshold = .72, knee = .06, levels = 4, tint = [
		1,
		1,
		1
	], spread = 1 } = {}) {
		const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
		if (this.broken || W < 16 || H < 16 || W * H > MAX_PX) return;
		const saved = this.save(gl);
		gl.activeTexture(gl.TEXTURE0);
		levels = Math.max(2, Math.min(5, levels | 0));
		this.resize(gl, W, H, levels);
		gl.bindFramebuffer(gl.FRAMEBUFFER, saved.fb);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.src);
		gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.disable(gl.SCISSOR_TEST);
		gl.disable(gl.STENCIL_TEST);
		gl.depthMask(false);
		gl.colorMask(true, true, true, true);
		gl.disable(gl.BLEND);
		gl.blendEquation(gl.FUNC_ADD);
		gl.bindVertexArray(this.vao);
		const C = this.chain;
		this.outFb = saved.fb;
		gl.useProgram(this.pre.p);
		gl.uniform3f(this.pre.u.u_th, threshold, Math.max(.001, knee), 0);
		gl.uniform3fv(this.pre.u.u_tint, tint);
		this.pass(gl, this.pre, this.src, C[0], null);
		for (let i = 1; i < C.length; i++) this.pass(gl, this.down, C[i - 1].t, C[i], [.5 / C[i - 1].w, .5 / C[i - 1].h]);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		for (let i = C.length - 1; i > 0; i--) {
			gl.useProgram(this.up.p);
			gl.uniform1f(this.up.u.u_k, spread);
			this.pass(gl, this.up, C[i].t, C[i - 1], [.5 / C[i].w, .5 / C[i].h]);
		}
		gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.useProgram(this.out.p);
		gl.uniform1f(this.out.u.u_k, strength / (1 + spread * (C.length - 1) * .5));
		this.pass(gl, this.out, C[0].t, null, null);
		this.restore(gl, saved);
	}
	save(gl) {
		const g = (k) => gl.getParameter(k), on = (k) => gl.isEnabled(k);
		gl.activeTexture(gl.TEXTURE0);
		const tex0 = g(gl.TEXTURE_BINDING_2D);
		return {
			fb: g(gl.DRAW_FRAMEBUFFER_BINDING),
			rfb: g(gl.READ_FRAMEBUFFER_BINDING),
			tex0,
			vp: g(gl.VIEWPORT),
			prog: g(gl.CURRENT_PROGRAM),
			vao: g(gl.VERTEX_ARRAY_BINDING),
			unit: g(gl.ACTIVE_TEXTURE),
			cm: g(gl.COLOR_WRITEMASK),
			dm: g(gl.DEPTH_WRITEMASK),
			blend: on(gl.BLEND),
			depth: on(gl.DEPTH_TEST),
			cull: on(gl.CULL_FACE),
			scissor: on(gl.SCISSOR_TEST),
			stencil: on(gl.STENCIL_TEST),
			bf: [
				g(gl.BLEND_SRC_RGB),
				g(gl.BLEND_DST_RGB),
				g(gl.BLEND_SRC_ALPHA),
				g(gl.BLEND_DST_ALPHA)
			],
			be: [g(gl.BLEND_EQUATION_RGB), g(gl.BLEND_EQUATION_ALPHA)]
		};
	}
	restore(gl, s) {
		const set = (k, v) => v ? gl.enable(k) : gl.disable(k);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, s.fb);
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.rfb);
		gl.viewport(s.vp[0], s.vp[1], s.vp[2], s.vp[3]);
		gl.useProgram(s.prog);
		gl.bindVertexArray(s.vao);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, s.tex0);
		gl.activeTexture(s.unit);
		gl.colorMask(...s.cm);
		gl.depthMask(s.dm);
		gl.blendFuncSeparate(...s.bf);
		gl.blendEquationSeparate(...s.be);
		set(gl.BLEND, s.blend);
		set(gl.DEPTH_TEST, s.depth);
		set(gl.CULL_FACE, s.cull);
		set(gl.SCISSOR_TEST, s.scissor);
		set(gl.STENCIL_TEST, s.stencil);
	}
	free(gl) {
		if (this.src) gl.deleteTexture(this.src);
		for (const c of this.chain) {
			gl.deleteTexture(c.t);
			gl.deleteFramebuffer(c.fb);
		}
		this.src = null;
		this.chain = [];
		this.w = this.h = 0;
	}
	dispose(gl) {
		if (this.broken) {
			if (this.vao) gl.deleteVertexArray(this.vao);
			this.vao = null;
			return;
		}
		this.free(gl);
		for (const P of [
			this.pre,
			this.down,
			this.up,
			this.out
		]) if (P) gl.deleteProgram(P.p);
		if (this.vao) gl.deleteVertexArray(this.vao);
		this.pre = this.down = this.up = this.out = this.vao = null;
	}
};
// dist/web/modes/starcraft/convoy.mjs
var convoy_exports = /* @__PURE__ */ __exportAll({
	FLY_W: () => FLY_W,
	UnitConvoy: () => UnitConvoy,
	buildUnitMesh: () => buildUnitMesh,
	default: () => UnitConvoy,
	unitLength: () => unitLength
});
var SUN = ((v) => {
	const l = Math.hypot(...v);
	return v.map((c) => c / l);
})([
	-.3,
	.46,
	.84
]);
var FLY_W = 1.1;
var VERT$1 = 12;
var INST$1 = 18;
var fnv1a = (s) => {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	return h >>> 0;
};
function buildUnitMesh(key) {
	const shape = UNIT_SHAPES[key], pal = shape.palette.map(hexRGB), data = [];
	for (const t of shapeTriangles(shape)) data.push(...t.p, ...t.n, ...t.color === "line" ? [
		-1,
		-1,
		-1
	] : pal[t.color], t.leg, ...t.pivot);
	return new Float32Array(data);
}
var unitLength = (key) => UNIT_SHAPES[key]?.len ?? 1;
var VS$3 = `#version 300 es
precision highp float;
in vec3 a_p;in vec3 a_n;in vec3 a_c;in float a_leg;in vec2 a_pivot;
in vec3 i_o;in vec3 i_F;in vec3 i_R;in vec3 i_U;in vec2 i_LW;in vec3 i_rgb;in float i_go;
uniform mat4 u_matrix;uniform float u_unit,u_time,u_fly;   // u_fly: 나는 유닛이 고가 위로 뜨는 높이(폭 단위, 0 이면 땅 유닛)
out vec3 v_n;flat out vec3 v_c;
void main(){
  float L=i_LW.x,W=i_LW.y,go=mod(i_go,2.),seed=floor(i_go/2.)/997.;
  vec3 p=a_p,n=a_n;float ph=u_time*6.2832*1.6+seed*6.2832;
  if(abs(a_leg)>.5&&go>.5){   // 다리: 엉덩이 축으로 앞뒤로(A · B 반대 박자)
    float a=.5*sin(ph)*a_leg,c=cos(a),s=sin(a);vec2 d=vec2(p.x-a_pivot.x,p.z-a_pivot.y);
    p.x=a_pivot.x+c*d.x-s*d.y;p.z=a_pivot.y+s*d.x+c*d.y;n=vec3(c*n.x-s*n.z,n.y,s*n.x+c*n.z);
  }
  p.z+=go*.03*abs(sin(ph));
  if(u_fly>0.)p.z+=u_fly+.06*sin(u_time*1.9+seed*6.2832);   // 나는 유닛: 떠서 천천히 오르내린다(서 있어도)
  vec3 loc=vec3(L*.5+p.x*W,p.y*W,p.z*W);
  gl_Position=u_matrix*vec4(i_o+(i_F*loc.x+i_R*loc.y+i_U*loc.z)*u_unit,1.);
  v_n=i_F*n.x+i_R*n.y+i_U*n.z;v_c=a_c.r<0.?i_rgb:a_c;
}`;
var FS$3 = `#version 300 es
precision highp float;
in vec3 v_n;flat in vec3 v_c;uniform float u_alpha,u_amb,u_dif;uniform vec3 u_light;out vec4 o;
void main(){float l=length(v_n),d=l>1e-6?abs(dot(v_n/l,u_light)):0.;o=vec4(v_c*(u_amb+u_dif*d),1.)*u_alpha;}`;
var UnitConvoy = class UnitConvoy {
	static last = null;
	constructor() {
		this.lists = /* @__PURE__ */ new Map();
		this.M = /* @__PURE__ */ new Float32Array(16);
		this.seeds = /* @__PURE__ */ new Map();
	}
	init(gl) {
		if (this.p) return;
		this.p = compile(gl, VS$3, FS$3);
		const names = [
			"a_p",
			"a_n",
			"a_c",
			"a_leg",
			"a_pivot",
			"i_o",
			"i_F",
			"i_R",
			"i_U",
			"i_LW",
			"i_rgb",
			"i_go"
		];
		this.attr = Object.fromEntries(names.map((n) => [n, gl.getAttribLocation(this.p, n)]));
		this.uni = Object.fromEntries([
			"u_matrix",
			"u_unit",
			"u_time",
			"u_alpha",
			"u_amb",
			"u_dif",
			"u_light",
			"u_fly"
		].map((n) => [n, gl.getUniformLocation(this.p, n)]));
		this.meshes = /* @__PURE__ */ new Map();
		this.ib = gl.createBuffer();
		this.cap = 0;
	}
	mesh(gl, key) {
		let m = this.meshes.get(key);
		if (m) return m;
		const data = buildUnitMesh(key), b = gl.createBuffer(), va = gl.createVertexArray(), A = this.attr;
		gl.bindBuffer(gl.ARRAY_BUFFER, b);
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
		gl.bindVertexArray(va);
		gl.bindBuffer(gl.ARRAY_BUFFER, b);
		for (const [loc, size, off] of [
			[
				A.a_p,
				3,
				0
			],
			[
				A.a_n,
				3,
				3
			],
			[
				A.a_c,
				3,
				6
			],
			[
				A.a_leg,
				1,
				9
			],
			[
				A.a_pivot,
				2,
				10
			]
		]) if (loc >= 0) {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, size, gl.FLOAT, false, VERT$1 * 4, off * 4);
		}
		gl.bindVertexArray(null);
		m = {
			b,
			va,
			n: data.length / VERT$1
		};
		this.meshes.set(key, m);
		return m;
	}
	begin(ox, oy) {
		this.ox = ox;
		this.oy = oy;
		for (const l of this.lists.values()) l.n = 0;
	}
	unit(fr, L, W, kind, rgb, moving, key) {
		if (!UNIT_SHAPES[kind]) return;
		for (let k = 0; k < 12; k++) if (!Number.isFinite(fr[k])) return;
		let s = this.seeds.get(key);
		if (s == null) {
			s = fnv1a(String(key)) % 997;
			if (this.seeds.size > 4096) this.seeds.clear();
			this.seeds.set(key, s);
		}
		let l = this.lists.get(kind);
		if (!l) this.lists.set(kind, l = {
			inst: new Float32Array(INST$1 * 64),
			n: 0
		});
		if ((l.n + 1) * INST$1 > l.inst.length) {
			const g = new Float32Array(l.inst.length * 2);
			g.set(l.inst);
			l.inst = g;
		}
		const d = l.inst, i = l.n * INST$1;
		d[i] = fr[0] - this.ox;
		d[i + 1] = fr[1] - this.oy;
		d[i + 2] = fr[2];
		for (let k = 0; k < 9; k++) d[i + 3 + k] = fr[3 + k];
		d[i + 12] = L;
		d[i + 13] = W;
		d[i + 14] = rgb[0];
		d[i + 15] = rgb[1];
		d[i + 16] = rgb[2];
		d[i + 17] = s * 2 + (moving ? 1 : 0);
		l.n++;
	}
	draw(gl, M, ox, oy, o) {
		const runs = [...this.lists].filter(([, l]) => l.n), total = runs.reduce((a, [, l]) => a + l.n, 0);
		const at = [];
		for (const [, l] of runs) for (let k = 0; k < Math.min(l.n, 20); k++) at.push([
			l.inst[k * INST$1] + ox,
			l.inst[k * INST$1 + 1] + oy,
			l.inst[k * INST$1 + 2],
			l.inst[k * INST$1 + 17] % 2
		]);
		UnitConvoy.last = {
			n: total,
			kinds: Object.fromEntries(runs.map(([k, l]) => [k, l.n])),
			W: runs[0]?.[1].inst[13],
			at
		};
		if (!total || !this.p) return;
		const MT = this.M;
		MT.set(M);
		for (let r = 0; r < 4; r++) MT[12 + r] = M[r] * ox + M[4 + r] * oy + M[12 + r];
		const U = this.uni;
		gl.useProgram(this.p);
		gl.uniformMatrix4fv(U.u_matrix, false, MT);
		gl.uniform1f(U.u_unit, o.unit);
		gl.uniform1f(U.u_time, o.time ?? performance.now() / 1e3);
		gl.uniform1f(U.u_amb, o.dark ? .55 : .62);
		gl.uniform1f(U.u_dif, o.dark ? .25 : .42);
		gl.uniform3fv(U.u_light, SUN);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.enable(gl.DEPTH_TEST);
		const need = total * INST$1;
		gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
		if (this.cap < need) {
			this.cap = Math.max(need, INST$1 * 256) * 2;
			gl.bufferData(gl.ARRAY_BUFFER, this.cap * 4, gl.DYNAMIC_DRAW);
		}
		let off = 0;
		const parts = [];
		for (const [key, l] of runs) {
			gl.bufferSubData(gl.ARRAY_BUFFER, off * 4, l.inst, 0, l.n * INST$1);
			parts.push([
				key,
				l,
				off
			]);
			off += l.n * INST$1;
		}
		const names = [
			"i_o",
			"i_F",
			"i_R",
			"i_U",
			"i_LW",
			"i_rgb",
			"i_go"
		], sizes = [
			3,
			3,
			3,
			3,
			2,
			3,
			1
		];
		for (const [key, l, base] of parts) {
			const m = this.mesh(gl, key);
			gl.uniform1f(U.u_fly, UNIT_SHAPES[key]?.fly ? FLY_W : 0);
			gl.bindVertexArray(m.va);
			gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
			let a = 0;
			names.forEach((n, k) => {
				const loc = this.attr[n];
				if (loc >= 0) {
					gl.enableVertexAttribArray(loc);
					gl.vertexAttribPointer(loc, sizes[k], gl.FLOAT, false, INST$1 * 4, base * 4 + a * 4);
					gl.vertexAttribDivisor(loc, 1);
				}
				a += sizes[k];
			});
			const pass = (alpha) => {
				gl.uniform1f(U.u_alpha, alpha);
				gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, l.n);
			};
			gl.depthMask(false);
			if (o.walls && o.occlude) {
				gl.depthFunc(gl.GREATER);
				pass(o.occlude);
			}
			gl.depthFunc(gl.LEQUAL);
			gl.depthMask(true);
			pass(1);
			gl.depthMask(false);
			for (const n of names) {
				const loc = this.attr[n];
				if (loc >= 0) gl.vertexAttribDivisor(loc, 0);
			}
		}
		gl.bindVertexArray(null);
		gl.depthFunc(gl.LEQUAL);
	}
	dispose(gl) {
		if (!this.p) return;
		for (const m of this.meshes.values()) {
			gl.deleteBuffer(m.b);
			gl.deleteVertexArray(m.va);
		}
		this.meshes.clear();
		gl.deleteBuffer(this.ib);
		gl.deleteProgram(this.p);
		this.p = null;
	}
};
// dist/web/modes/starcraft/building_models.mjs
var A$2 = (slot) => ({
	look: "accent",
	slot
});
var G = (slot) => ({
	look: "glow",
	slot
});
var D = { look: "roof" };
var fit$1 = (minArea, maxAspect, weight) => ({
	minArea,
	maxArea: Infinity,
	maxAspect,
	tall: false,
	weight
});
var rect$1 = (x, y, hx, hy) => [
	[x - hx, y - hy],
	[x + hx, y - hy],
	[x + hx, y + hy],
	[x - hx, y + hy]
];
var ngon = (M, x, y, r, n = 8) => Array.from({ length: n }, (_, i) => [x + Math.cos(i * Math.PI * 2 / n) * r / M.aspect, y + Math.sin(i * Math.PI * 2 / n) * r]);
function box(M, x, y, hx, hy, z, h, slot = 0) {
	M.box(x, y, hx, hy, z, z + h, A$2(slot));
}
function bevel(M, x, y, hx, hy, z, h, slot = 0) {
	M.loft(rect$1(x, y, hx, hy), z, rect$1(x, y, hx * .77, hy * .77), z + h, {
		...A$2(slot),
		top: true
	});
}
function drum(M, x, y, r, z, h, slot = 0, r1 = r, n = 8) {
	M.frustum(x, y, r, r1, z, z + h, {
		n,
		...A$2(slot)
	});
}
function dome(M, x, y, r, z, h, slot = 0, light = false) {
	M.dome(x, y, r, z, h, {
		n: 8,
		rings: 3,
		...light ? G(slot) : A$2(slot)
	});
}
function sphere(M, x, y, r, z, h, slot = 0, light = true) {
	M.frustum(x, y, r * .32, r, z, z + h * .4, {
		n: 8,
		...light ? G(slot) : A$2(slot)
	});
	dome(M, x, y, r, z + h * .4, h * .6, slot, light);
}
function crystal(M, x, y, r, z, h, slot = 0) {
	M.frustum(x, y, r * .02, r, z, z + h * .43, {
		n: 6,
		...G(slot)
	});
	M.frustum(x, y, r, 0, z + h * .43, z + h, {
		n: 6,
		...G(slot)
	});
}
function bone(M, a, b, c, r = .09, slot = 1) {
	const p = ngon(M, a[0], a[1], r, 6), q = ngon(M, b[0], b[1], r * .55, 6), tip = q.map(() => [c[0], c[1]]);
	M.loft(p, a[2], q, b[2], {
		...A$2(slot),
		top: false
	});
	M.loft(q, b[2], tip, c[2], {
		...A$2(slot),
		top: false
	});
}
function strut(M, a, b, w = .055, slot = 1) {
	const lo = a[2] <= b[2] ? a : b, hi = a[2] <= b[2] ? b : a;
	M.loft(rect$1(lo[0], lo[1], w, w), lo[2], rect$1(hi[0], hi[1], w * .8, w * .8), Math.max(lo[2] + .02, hi[2]), {
		...A$2(slot),
		top: true
	});
}
function ring(M, x, y, r, z, width = .09, slot = 1, n = 8) {
	const a = ngon(M, x, y, r, n), b = ngon(M, x, y, r - width, n);
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n, p = [
			b[i],
			a[i],
			a[j],
			b[j]
		];
		M.loft(p, z, p, z + .045, {
			...A$2(slot),
			top: true
		});
	}
}
function slit(M, x, y, hx, hy, z, h = .08, slot = 1) {
	M.box(x, y, hx, hy, z, z + h, G(slot));
}
function grille(M, x, y, z, count = 4) {
	for (let i = 0; i < count; i++) M.box(x + (i - (count - 1) / 2) * .085, y, .018, .13, z, z + .035, D);
}
function legs(M) {
	for (const x of [-.57, .57]) for (const y of [-.57, .57]) {
		bevel(M, x, y, .16, .14, 0, .12, 1);
		strut(M, [
			x,
			y,
			.12
		], [
			x * .77,
			y * .77,
			.43
		], .075, 0);
	}
}
function tendrils(M, count = 6) {
	for (let i = 0; i < count; i++) {
		const a = i * Math.PI * 2 / count, x = Math.cos(a), y = Math.sin(a);
		M.loft(ngon(M, x * .48, y * .48, .13, 6), .04, ngon(M, x * .7, y * .7, .055, 6), .14, {
			...A$2(2),
			top: true
		});
	}
}
function maw(M, x, y, z, w = .23) {
	M.box(x, y, w, .035, z, z + .2, D);
	for (const s of [-1, 1]) bone(M, [
		x + s * w,
		y,
		.09 + z
	], [
		x + s * w * .85,
		y - .035,
		z + .27
	], [
		x + s * w * .48,
		y - .02,
		z + .37
	], .065);
}
var BUILDING_MODELS = {
	terran: [
		{
			id: "commandCenter",
			name: "커맨드 센터",
			fit: {
				...fit$1(220, 2.2, 3),
				big: true
			},
			build(M) {
				legs(M);
				drum(M, 0, 0, .85, .32, .25, 0, .66);
				drum(M, 0, 0, .66, .57, .44, 1);
				drum(M, 0, 0, .73, 1.01, .16, 0, .5);
				bevel(M, -.1, .07, .25, .25, 1.17, .25, 2);
				box(M, -.1, .07, .22, .22, 1.42, .16, 1);
				slit(M, -.1, -.155, .18, .018, 1.45, .07);
				box(M, -.1, .07, .11, .11, 1.58, .035, 0);
				drum(M, .31, .28, .13, 1.04, .3, 2);
				ring(M, .31, .28, .15, 1.34, .045, 1, 6);
				for (const x of [
					-.44,
					0,
					.44
				]) {
					bevel(M, x, -.56, .13, .14, .42, .28, 0);
					slit(M, x, -.71, .08, .02, .48, .06, 0);
				}
				grille(M, -.12, .15, 1.625, 3);
			}
		},
		{
			id: "barracks",
			name: "배럭",
			fit: {
				...fit$1(90, 3.8, 3),
				big: true
			},
			build(M) {
				legs(M);
				box(M, 0, 0, .72, .59, .33, .26, 2);
				for (const s of [-1, 1]) {
					box(M, s * .43, .07, .22, .51, .59, .49, 0);
					bevel(M, s * .43, .07, .24, .54, 1.08, .2, 1);
					box(M, s * .43, .39, .17, .17, 1.28, .21, 2);
					M.box(s * .43, .39, .11, .11, 1.49, 1.51, D);
					slit(M, s * .43, -.45, .17, .02, .79, .07, 0);
				}
				M.box(0, -.59, .23, .03, .4, .82, D);
				box(M, 0, -.65, .3, .1, .32, .08, 1);
				slit(M, 0, -.635, .19, .015, .82, .05);
				grille(M, 0, .25, .6, 4);
			}
		},
		{
			id: "supplyDepot",
			name: "서플라이 디팟",
			fit: {
				...fit$1(30, 3.8, 5),
				small: true
			},
			build(M) {
				bevel(M, 0, 0, .85, .73, 0, .16, 2);
				box(M, -.21, -.15, .48, .38, .16, .39, 0);
				bevel(M, -.21, -.15, .51, .41, .55, .16, 1);
				slit(M, -.23, -.57, .35, .02, .28, .15, 2);
				drum(M, -.18, .28, .34, .2, .48, 1);
				ring(M, -.18, .28, .32, .68, .075, 2, 8);
				drum(M, -.18, .28, .19, .68, .035, 2);
				for (const y of [
					-.4,
					0,
					.4
				]) {
					drum(M, .51, y, .17, .13, .27, 0);
					dome(M, .51, y, .17, .4, .14, 1);
					slit(M, .65, y, .025, .065, .26, .06, 0);
				}
				grille(M, -.22, -.12, .72, 4);
				box(M, -.61, .38, .07, .09, .3, .15, 2);
			}
		},
		{
			id: "factory",
			name: "팩토리",
			fit: {
				...fit$1(150, 4, 3),
				big: true
			},
			build(M) {
				bevel(M, 0, 0, .86, .73, 0, .17, 2);
				box(M, -.13, 0, .65, .58, .17, .58, 0);
				for (const x of [
					-.53,
					-.1,
					.33
				]) {
					M.loft(rect$1(x, 0, .19, .62), .75, rect$1(x, .09, .16, .4), 1.18, {
						...A$2(1),
						top: true
					});
					M.box(x, -.51, .12, .018, .73, 1.03, D);
					box(M, x, -.62, .16, .1, .17, .14, 1);
					slit(M, x, -.73, .1, .018, .24, .06, 0);
				}
				box(M, .68, .1, .16, .38, .17, .64, 2);
				slit(M, .845, .09, .018, .25, .55, .06, 0);
				for (const y of [-.11, .21]) drum(M, .63, y, .08, .81, .33, 1);
				grille(M, -.1, .12, 1.19, 4);
				box(M, -.55, .36, .09, .08, 1.16, .28, 2);
			}
		},
		{
			id: "starport",
			name: "스타포트",
			fit: {
				...fit$1(160, 3, 2),
				big: true
			},
			build(M) {
				legs(M);
				box(M, 0, 0, .58, .49, .3, .24, 0);
				drum(M, 0, .05, .75, .54, .12, 1);
				ring(M, 0, .05, .73, .66, .11, 2, 8);
				drum(M, 0, .05, .57, .65, .035, 2);
				for (const x of [-.4, .4]) {
					box(M, x, -.58, .1, .27, .3, .09, 1);
					slit(M, x, -.81, .07, .02, .39, .04, 0);
					strut(M, [
						x,
						.46,
						.57
					], [
						x,
						.62,
						1.03
					], .025, 2);
					slit(M, x, .62, .03, .03, 1.03, .05);
				}
				for (const x of [-.16, .16]) slit(M, x, .05, .025, .19, .69, .025);
				slit(M, 0, .05, .16, .025, .69, .025);
			}
		},
		{
			id: "engineeringBay",
			name: "엔지니어링 베이",
			fit: {
				...fit$1(100, 3.4, 2),
				big: true
			},
			build(M) {
				legs(M);
				bevel(M, 0, 0, .7, .63, .28, .32, 0);
				box(M, -.12, .07, .49, .42, .6, .28, 1);
				for (const x of [-.35, .11]) {
					drum(M, x, .07, .18, .88, .07, 2);
					ring(M, x, .07, .17, .95, .045, 1, 6);
				}
				for (const s of [-1, 1]) {
					drum(M, s * .62, -.1, .14, .36, .35, 2);
					dome(M, s * .62, -.1, .14, .71, .14, 0);
					slit(M, s * .62, -.25, .06, .02, .49, .07, 0);
				}
				M.box(0, -.6, .2, .025, .39, .62, D);
			}
		},
		{
			id: "bunker",
			name: "벙커",
			fit: {
				...fit$1(30, 2.6, 3),
				small: true
			},
			build(M) {
				drum(M, 0, 0, .86, 0, .15, 2, .73);
				drum(M, 0, 0, .73, .15, .29, 0, .62);
				dome(M, 0, 0, .61, .44, .37, 1);
				for (let i = 0; i < 4; i++) {
					const a = i * Math.PI / 2, x = Math.cos(a), y = Math.sin(a);
					const px = x * .66, py = y * .66;
					M.box(px, py, .075, .075, .3, .39, D);
					bevel(M, x * .64, y * .64, x ? .22 : .29, x ? .29 : .22, .025, .12, 1);
					slit(M, x * .76, y * .76, .03, .03, .17, .04, 0);
				}
				grille(M, 0, 0, .79, 3);
				box(M, 0, .18, .08, .08, .74, .13, 2);
			}
		},
		{
			id: "missileTurret",
			name: "미사일 터렛",
			fit: {
				...fit$1(30, 2.6, 2),
				small: true
			},
			build(M) {
				bevel(M, 0, 0, .63, .61, 0, .15, 1);
				drum(M, 0, 0, .36, .15, .2, 2);
				box(M, 0, 0, .14, .16, .35, .51, 0);
				drum(M, 0, 0, .29, .86, .1, 1);
				for (const s of [-1, 1]) {
					box(M, s * .26, 0, .18, .36, .96, .26, 0);
					bevel(M, s * .26, 0, .2, .38, 1.22, .1, 1);
					for (const x of [-.07, .07]) for (const z of [1.02, 1.14]) M.box(s * .26 + x, -.37, .04, .02, z, z + .045, D);
					slit(M, s * .26, .34, .12, .02, 1.04, .04, 0);
				}
				strut(M, [
					0,
					.17,
					.89
				], [
					0,
					.4,
					1.42
				], .03, 2);
				box(M, 0, .41, .17, .025, 1.36, .16, 1);
			}
		},
		{
			id: "academy",
			name: "아카데미",
			fit: {
				...fit$1(70, 3.4, 2),
				big: true
			},
			build(M) {
				bevel(M, 0, 0, .77, .71, 0, .15, 2);
				drum(M, -.37, -.18, .27, .15, .43, 0);
				ring(M, -.37, -.18, .28, .58, .075, 1, 8);
				drum(M, -.37, -.18, .18, .57, .035, 2);
				drum(M, .34, .2, .31, .15, .65, 0);
				ring(M, .34, .2, .3, .8, .075, 1, 6);
				drum(M, .34, .2, .2, .79, .035, 2);
				M.loft(rect$1(.03, -.19, .27, .28), .28, rect$1(.07, -.05, .23, .17), .69, {
					...A$2(1),
					top: true
				});
				slit(M, .03, -.48, .2, .02, .4, .13);
				for (const x of [
					-.39,
					-.17,
					.05
				]) {
					drum(M, x, .38, .08, .15, .9, 2, .065, 6);
					dome(M, x, .38, .065, 1.05, .09, 1);
				}
				for (const x of [
					-.48,
					-.21,
					.06,
					.33
				]) bevel(M, x, -.56, .08, .16, .02, .21, 1);
				box(M, -.1, -.39, .29, .055, .19, .08, 0);
				box(M, .3, .18, .11, .12, .84, .05, 1);
			}
		},
		{
			id: "refinery",
			name: "리파이너리",
			fit: {
				...fit$1(30, 2.8, 2),
				small: true
			},
			build(M) {
				bevel(M, 0, 0, .77, .72, 0, .14, 0);
				drum(M, 0, 0, .35, .14, .65, 2);
				drum(M, 0, 0, .25, .79, .39, 2);
				ring(M, 0, 0, .28, 1.18, .065, 1, 8);
				for (const x of [-.48, .48]) for (const y of [-.4, .4]) {
					drum(M, x, y, .18, .1, .45, 1);
					dome(M, x, y, .18, .55, .19, 1);
					strut(M, [
						x,
						y,
						.65
					], [
						x * .4,
						y * .4,
						.91
					], .055, 1);
					slit(M, x, y - .18, .07, .02, .24, .06, 0);
				}
				box(M, 0, -.58, .23, .14, .12, .3, 0);
				grille(M, 0, -.58, .43, 3);
			}
		},
		{
			id: "armory",
			name: "무기고",
			fit: {
				...fit$1(70, 3.2, 2),
				big: true
			},
			build(M) {
				bevel(M, 0, 0, .76, .69, 0, .14, 2);
				drum(M, 0, 0, .4, .14, .25, 0);
				ring(M, 0, 0, .36, .39, .08, 1, 6);
				for (const s of [-1, 1]) {
					box(M, s * .48, 0, .24, .1, .17, .14, 1);
					bevel(M, s * .69, 0, .1, .2, .04, .21, 0);
					drum(M, s * .52, .37, .07, .13, .83, 2, .05, 6);
					slit(M, s * .52, .37, .025, .025, .97, .06, 0);
				}
				drum(M, 0, .43, .1, .12, .91, 0, .07, 6);
				box(M, 0, -.47, .23, .19, .13, .29, 0);
				grille(M, 0, -.47, .43, 4);
				slit(M, 0, -.67, .15, .02, .24, .06);
				for (const x of [-.24, .24]) box(M, x, -.29, .07, .1, .08, .14, 2);
			}
		},
		{
			id: "comsatStation",
			name: "컴샛 스테이션",
			fit: {
				...fit$1(30, 3, 2),
				small: true
			},
			build(M) {
				bevel(M, 0, 0, .71, .64, 0, .13, 2);
				box(M, 0, .1, .47, .38, .13, .24, 0);
				drum(M, 0, .12, .17, .37, .25, 1, .12, 6);
				drum(M, 0, .12, .2, .62, .16, 2, .54);
				ring(M, 0, .12, .54, .78, .09, 1, 8);
				drum(M, 0, .12, .44, .77, .035, 2);
				strut(M, [
					0,
					.12,
					.8
				], [
					0,
					.12,
					1.1
				], .025, 1);
				slit(M, 0, .12, .04, .04, 1.1, .06);
				box(M, -.48, -.27, .18, .21, .13, .31, 0);
				grille(M, -.48, -.27, .45, 3);
				for (const x of [
					-.26,
					.08,
					.4
				]) slit(M, x, -.3, .07, .02, .23, .06, 0);
			}
		},
		{
			id: "machineShop",
			name: "머신샵",
			fit: {
				...fit$1(30, 3.8, 3),
				small: true
			},
			build(M) {
				bevel(M, 0, 0, .81, .66, 0, .13, 2);
				drum(M, .16, -.12, .49, .13, .2, 0);
				ring(M, .16, -.12, .46, .33, .085, 1, 8);
				drum(M, .16, -.12, .31, .32, .03, 2);
				box(M, -.43, .19, .23, .34, .13, .27, 0);
				for (const x of [-.54, -.32]) {
					drum(M, x, .37, .075, .4, .39, 1, .06, 6);
					drum(M, x, .37, .09, .79, .055, 2, .09, 6);
				}
				for (const x of [
					-.35,
					0,
					.35
				]) bevel(M, x, -.5, .12, .12, .13, .1, 1);
				grille(M, -.43, .1, .41, 3);
				slit(M, .12, -.58, .18, .02, .22, .06, 0);
				box(M, .52, .27, .16, .16, .13, .21, 2);
			}
		},
		{
			id: "controlTower",
			name: "컨트롤 타워",
			fit: {
				...fit$1(30, 3, 2),
				small: true
			},
			build(M) {
				bevel(M, 0, 0, .7, .65, 0, .14, 2);
				drum(M, -.15, -.06, .39, .14, .48, 0);
				drum(M, -.15, -.06, .43, .62, .12, 1);
				for (const x of [
					-.4,
					-.15,
					.1
				]) slit(M, x, -.42, .065, .02, .48, .08);
				for (const y of [-.18, .15]) {
					strut(M, [
						.44,
						y,
						.14
					], [
						.44,
						y,
						1.22
					], .035, 2);
					slit(M, .44, y, .035, .035, 1.22, .07, 0);
				}
				for (const z of [
					.38,
					.64,
					.9,
					1.15
				]) box(M, .44, -.015, .065, .2, z, .04, 1);
				box(M, -.16, -.06, .19, .15, .74, .16, 2);
				grille(M, -.16, -.06, .91, 3);
				box(M, .39, -.43, .19, .12, .13, .14, 0);
				slit(M, .39, -.56, .11, .015, .2, .04, 0);
			}
		},
		{
			id: "scienceFacility",
			name: "사이언스 퍼실리티",
			fit: {
				...fit$1(130, 2.8, 2),
				big: true
			},
			build(M) {
				legs(M);
				drum(M, 0, 0, .58, .3, .36, 0, .49);
				drum(M, 0, 0, .45, .66, .27, 1);
				drum(M, 0, 0, .5, .93, .11, 1, .47);
				dome(M, 0, 0, .43, 1.04, .16, 1);
				M.box(0, 0, .025, .31, 1.19, 1.23, D);
				for (const x of [-.46, .46]) for (const y of [-.39, .39]) {
					drum(M, x, y, .14, .35, .33, 0);
					dome(M, x, y, .14, .68, .12, 1);
					slit(M, x, y - .14, .045, .02, .43, .1, 2);
				}
				box(M, 0, -.57, .22, .12, .29, .18, 2);
				grille(M, 0, -.57, .48, 3);
			}
		},
		{
			id: "nuclearSilo",
			name: "뉴클리어 사일로",
			fit: {
				...fit$1(50, 3, 1),
				big: true
			},
			build(M) {
				bevel(M, 0, 0, .77, .71, 0, .13, 2);
				drum(M, .17, .08, .47, .13, .4, 0);
				ring(M, .17, .08, .45, .53, .085, 2, 8);
				dome(M, .17, .08, .36, .54, .13, 1);
				M.box(.17, .08, .02, .31, .665, .7, D);
				for (const y of [-.37, .28]) {
					drum(M, -.44, y, .19, .13, .28, 0);
					dome(M, -.44, y, .19, .41, .12, 1);
				}
				drum(M, -.49, .3, .055, .54, .52, 2, .035, 6);
				slit(M, -.49, .3, .035, .035, 1.06, .06, 0);
				grille(M, 0, -.47, .27, 4);
				for (const x of [
					-.15,
					.15,
					.45
				]) slit(M, x, -.39, .05, .025, .22, .055, 0);
			}
		},
		{
			id: "physicsLab",
			name: "피직스 랩",
			fit: {
				...fit$1(45, 3.8, 1),
				small: true
			},
			build(M) {
				bevel(M, 0, 0, .78, .69, 0, .14, 2);
				box(M, -.12, 0, .48, .43, .14, .23, 0);
				M.loft(ngon(M, -.18, -.14, .38, 8), .37, ngon(M, -.18, .03, .33, 8), .85, {
					...A$2(1),
					top: true
				});
				ring(M, -.18, .03, .32, .85, .07, 2, 8);
				drum(M, -.18, .03, .21, .85, .035, 1);
				for (const x of [.27, .53]) {
					box(M, x, .12, .095, .44, .23, .21, 0);
					bevel(M, x, .12, .11, .46, .44, .16, 1);
					slit(M, x, -.34, .06, .02, .33, .05, 0);
				}
				box(M, -.18, -.52, .2, .13, .13, .13, 2);
				grille(M, -.18, -.52, .27, 3);
				slit(M, -.56, .1, .02, .09, .31, .08);
			}
		},
		{
			id: "covertOps",
			name: "코버트 옵스",
			fit: {
				...fit$1(45, 3.8, 1),
				small: true
			},
			build(M) {
				bevel(M, 0, 0, .79, .69, 0, .12, 2);
				box(M, 0, .05, .61, .43, .12, .25, 0);
				for (const x of [-.24, .24]) {
					M.loft(rect$1(x, .03, .19, .5), .37, rect$1(x, .16, .14, .31), .71, {
						...A$2(1),
						top: true
					});
					M.box(x, -.39, .11, .025, .25, .51, D);
					grille(M, x, .13, .72, 3);
				}
				drum(M, -.54, .37, .12, .24, .43, 2, .09, 6);
				drum(M, -.54, .37, .1, .67, .12, 1, .24, 6);
				ring(M, -.54, .37, .24, .79, .06, 2, 6);
				for (const x of [
					-.44,
					0,
					.44
				]) slit(M, x, -.48, .065, .02, .21, .05, 0);
				box(M, .57, .4, .11, .12, .13, .16, 0);
			}
		}
	],
	zerg: [
		{
			id: "hatchery",
			name: "해처리",
			fit: {
				...fit$1(180, 2.8, 4),
				big: true
			},
			build(M) {
				tendrils(M);
				dome(M, 0, 0, .76, .03, .62, 0);
				dome(M, 0, .29, .34, .5, .51, 2);
				maw(M, 0, -.63, .18, .27);
				for (const s of [-1, 1]) for (const x of [-.45, .45]) bone(M, [
					x,
					s * .44,
					.2
				], [
					x * .8,
					s * .38,
					.65
				], [
					x * .57,
					s * .23,
					.97
				], .11);
				dome(M, 0, .29, .19, 1.01, .15, 0);
				slit(M, 0, -.67, .14, .018, .24, .1, 1);
			}
		},
		{
			id: "lair",
			name: "레어",
			fit: {
				...fit$1(220, 2.6, 2),
				big: true
			},
			build(M) {
				tendrils(M);
				dome(M, 0, 0, .76, .04, .64, 0);
				drum(M, 0, .2, .29, .52, .42, 2, .24);
				dome(M, 0, .2, .3, .94, .25, 0);
				maw(M, 0, -.64, .19, .28);
				for (const s of [-1, 1]) for (const x of [-.43, .43]) bone(M, [
					x,
					s * .47,
					.25
				], [
					x * 1.28,
					s * .57,
					1.11
				], [
					x * 1.1,
					s * .47,
					1.68
				], .13);
				for (const s of [-1, 1]) dome(M, s * .47, -.32, .18, .27, .2, 2);
			}
		},
		{
			id: "spawningPool",
			name: "스포닝 풀",
			fit: {
				...fit$1(50, 3.8, 3),
				big: true
			},
			build(M) {
				tendrils(M, 5);
				drum(M, -.13, -.02, .67, .02, .12, 2);
				drum(M, .46, .22, .3, .02, .14, 0);
				M.frustum(-.13, -.02, .56, .56, .14, .17, {
					n: 8,
					...G(0)
				});
				M.frustum(.46, .22, .22, .22, .16, .18, {
					n: 8,
					...G(2)
				});
				ring(M, -.13, -.02, .65, .16, .09, 2, 8);
				for (const s of [-1, 1]) bone(M, [
					s * .52,
					-.3,
					.14
				], [
					s * .64,
					-.24,
					.31
				], [
					s * .65,
					-.1,
					.43
				], .06);
				for (const x of [
					-.29,
					.08,
					.34
				]) dome(M, x, -.12, .065, .18, .065, 0, true);
			}
		},
		{
			id: "evolutionChamber",
			name: "에볼루션 챔버",
			fit: {
				...fit$1(40, 4, 3),
				big: true
			},
			build(M) {
				tendrils(M, 5);
				dome(M, -.16, .02, .48, .04, .61, 2);
				dome(M, .43, -.27, .27, .04, .44, 0);
				for (const s of [-1, 1]) {
					bone(M, [
						-.23,
						s * .25,
						.36
					], [
						-.39,
						s * .4,
						.91
					], [
						-.28,
						s * .47,
						1.26
					], .13, 2);
					bone(M, [
						.06,
						s * .22,
						.36
					], [
						.18,
						s * .32,
						.77
					], [
						.3,
						s * .36,
						1.06
					], .1, 2);
				}
				for (const x of [
					.26,
					.43,
					.6
				]) dome(M, x, -.3, .09, .37, .12, 0);
				maw(M, -.13, -.38, .13, .17);
			}
		},
		{
			id: "hydraliskDen",
			name: "히드라리스크 덴",
			fit: {
				...fit$1(60, 4, 3),
				big: true
			},
			build(M) {
				tendrils(M, 5);
				for (const s of [-1, 1]) {
					dome(M, s * .31, .06, .39, .08, .69, 0);
					for (let i = 0; i < 3; i++) bone(M, [
						s * .52,
						-.31 + i * .28,
						.35
					], [
						s * .58,
						-.24 + i * .28,
						.85
					], [
						s * .42,
						-.18 + i * .28,
						1.22 - i * .08
					], .085);
				}
				maw(M, 0, -.38, .17, .22);
				dome(M, 0, .4, .27, .24, .45, 2);
				dome(M, .26, -.5, .18, .05, .21, 0);
				slit(M, 0, -.42, .1, .018, .25, .07, 1);
			}
		},
		{
			id: "creepColony",
			name: "크립 콜로니",
			fit: {
				...fit$1(30, 3, 5),
				small: true
			},
			build(M) {
				tendrils(M, 6);
				dome(M, 0, 0, .52, .03, .47, 2);
				dome(M, 0, 0, .31, .46, .46, 0);
				for (let i = 0; i < 4; i++) {
					const a = i * Math.PI / 2, x = Math.cos(a), y = Math.sin(a);
					bone(M, [
						x * .4,
						y * .4,
						.2
					], [
						x * .59,
						y * .59,
						.49
					], [
						x * .66,
						y * .66,
						.64
					], .065);
				}
				for (const s of [-1, 1]) dome(M, s * .16, -.23, .095, .53, .14, 0);
			}
		},
		{
			id: "sunkenColony",
			name: "성큰 콜로니",
			fit: {
				...fit$1(30, 3, 3),
				small: true
			},
			build(M) {
				tendrils(M);
				dome(M, 0, 0, .55, .03, .4, 2);
				drum(M, 0, 0, .2, .4, .41, 0, .14, 6);
				bone(M, [
					0,
					0,
					.81
				], [
					.12,
					-.02,
					1.08
				], [
					.06,
					-.16,
					1.32
				], .14, 2);
				for (const s of [-1, 1]) for (const y of [-.32, .32]) bone(M, [
					s * .37,
					y,
					.14
				], [
					s * .56,
					y,
					.35
				], [
					s * .66,
					y - .06,
					.58
				], .09);
				for (const s of [-1, 1]) dome(M, s * .25, -.36, .09, .27, .12, 0);
			}
		},
		{
			id: "sporeColony",
			name: "스포어 콜로니",
			fit: {
				...fit$1(30, 3, 3),
				small: true
			},
			build(M) {
				tendrils(M);
				drum(M, 0, 0, .39, .05, .48, 2, .23);
				drum(M, 0, 0, .23, .53, .45, 0, .34);
				ring(M, 0, 0, .36, .98, .11, 2, 8);
				M.frustum(0, 0, .23, .23, .97, 1, {
					n: 8,
					...G(0)
				});
				for (const s of [-1, 1]) bone(M, [
					s * .3,
					0,
					.62
				], [
					s * .46,
					.02,
					.93
				], [
					s * .4,
					-.04,
					1.22
				], .08);
				dome(M, 0, .27, .16, .75, .24, 0);
			}
		},
		{
			id: "extractor",
			name: "익스트랙터",
			fit: {
				...fit$1(30, 2.8, 2),
				small: true
			},
			build(M) {
				tendrils(M, 5);
				dome(M, 0, .04, .56, .04, .54, 2);
				for (const s of [-1, 1]) {
					drum(M, s * .48, .07, .24, .05, .52, 2, .19);
					dome(M, s * .48, .07, .2, .57, .29, 0, true);
					bone(M, [
						s * .63,
						.08,
						.36
					], [
						s * .63,
						.13,
						1.1
					], [
						s * .42,
						.12,
						1.5
					], .13);
					bone(M, [
						s * .3,
						.34,
						.38
					], [
						s * .35,
						.4,
						1.07
					], [
						s * .16,
						.32,
						1.57
					], .1);
				}
				dome(M, 0, -.35, .24, .19, .51, 0);
				for (let i = 0; i < 4; i++) box(M, 0, -.57, .14, .025, .24 + i * .09, .035, 1);
			}
		},
		{
			id: "spire",
			name: "스파이어",
			fit: {
				...fit$1(40, 2.8, 2),
				big: true
			},
			build(M) {
				tendrils(M, 5);
				for (let i = 0; i < 6; i++) {
					const a = i * Math.PI / 3, x = Math.cos(a), y = Math.sin(a);
					strut(M, [
						x * .49,
						y * .49,
						.12
					], [
						x * .19,
						y * .19,
						1.24
					], .04, 2);
					box(M, x * .19, y * .19, .035, .035, 1.24, .12, 0);
				}
				drum(M, 0, 0, .24, 1.2, .18, 2, .54);
				dome(M, 0, 0, .54, 1.38, .32, 0);
				ring(M, 0, 0, .49, 1.39, .075, 2, 6);
				dome(M, 0, 0, .15, 1.69, .1, 2);
			}
		},
		{
			id: "hive",
			name: "하이브",
			fit: {
				...fit$1(230, 2.6, 2),
				big: true
			},
			build(M) {
				tendrils(M);
				dome(M, 0, 0, .77, .04, .65, 0);
				drum(M, 0, .17, .33, .57, .42, 2, .27);
				dome(M, 0, .17, .32, .99, .29, 0);
				for (let i = 0; i < 6; i++) {
					const a = i * Math.PI / 3, x = Math.cos(a), y = Math.sin(a);
					bone(M, [
						x * .51,
						y * .51,
						.24
					], [
						x * .64,
						y * .64,
						1.28
					], [
						x * .54,
						y * .54,
						1.94
					], .12);
				}
				maw(M, 0, -.64, .2, .29);
				dome(M, 0, -.19, .25, .54, .21, 2);
				slit(M, 0, -.68, .11, .02, .29, .09, 1);
			}
		},
		{
			id: "queensNest",
			name: "퀸즈 네스트",
			fit: {
				...fit$1(90, 3, 2),
				big: true
			},
			build(M) {
				tendrils(M);
				dome(M, 0, 0, .53, .1, .77, 0);
				dome(M, 0, .02, .32, .79, .29, 2);
				ring(M, 0, .02, .21, 1.04, .07, 2, 6);
				for (let i = 0; i < 6; i++) {
					const a = i * Math.PI / 3, x = Math.cos(a), y = Math.sin(a);
					bone(M, [
						x * .36,
						y * .36,
						.24
					], [
						x * .54,
						y * .54,
						.58
					], [
						x * .55,
						y * .55,
						.88
					], .07, 2);
				}
				maw(M, 0, -.45, .2, .19);
				for (const s of [-1, 1]) slit(M, s * .19, -.41, .035, .02, .56, .09, 1);
			}
		},
		{
			id: "ultraliskCavern",
			name: "울트라리스크 캐번",
			fit: {
				...fit$1(140, 3.5, 2),
				big: true
			},
			build(M) {
				tendrils(M);
				dome(M, 0, .2, .64, .05, .83, 2);
				dome(M, 0, .35, .4, .73, .31, 0);
				for (const s of [-1, 1]) {
					dome(M, s * .42, -.15, .27, .08, .56, 0);
					bone(M, [
						s * .38,
						-.44,
						.13
					], [
						s * .4,
						-.49,
						.64
					], [
						s * .22,
						-.49,
						.86
					], .12);
				}
				M.box(0, -.48, .27, .035, .13, .66, D);
				for (let i = 0; i < 4; i++) {
					const y = -.02 + i * .14;
					strut(M, [
						-.48,
						y,
						.28
					], [
						-.17,
						y,
						.83
					], .035, 1);
					strut(M, [
						.48,
						y,
						.28
					], [
						.17,
						y,
						.83
					], .035, 1);
				}
				dome(M, 0, .35, .12, 1.02, .1, 0);
			}
		},
		{
			id: "defilerMound",
			name: "디파일러 마운드",
			fit: {
				...fit$1(65, 4, 2),
				big: true
			},
			build(M) {
				tendrils(M, 4);
				for (const x of [
					-.42,
					0,
					.42
				]) dome(M, x, 0, .28, .03, .39, 2);
				for (let i = 0; i < 5; i++) bone(M, [
					-.45 + i * .21,
					.04,
					.33
				], [
					-.43 + i * .21,
					.1,
					.66
				], [
					-.49 + i * .21,
					.08,
					.87
				], .07, 2);
				for (const s of [-1, 1]) {
					ring(M, s * .39, s * .38, .2, .17, .065, 0, 6);
					maw(M, s * .57, -.16, .12, .12);
				}
			}
		},
		{
			id: "nydusCanal",
			name: "나이더스 커널",
			fit: {
				...fit$1(30, 2.8, 2),
				small: true
			},
			build(M) {
				tendrils(M);
				drum(M, 0, 0, .37, .05, .38, 2, .25);
				drum(M, 0, 0, .25, .43, .36, 0, .34);
				ring(M, 0, 0, .36, .79, .11, 0, 8);
				M.frustum(0, 0, .22, .22, .78, .8, {
					n: 8,
					look: "roof"
				});
				for (const s of [-1, 1]) bone(M, [
					s * .28,
					0,
					.63
				], [
					s * .4,
					.02,
					1.04
				], [
					s * .28,
					.12,
					1.19
				], .08);
				dome(M, 0, .31, .18, .47, .28, 0);
				slit(M, 0, -.31, .07, .02, .46, .09, 1);
			}
		},
		{
			id: "greaterSpire",
			name: "그레이터 스파이어",
			fit: {
				...fit$1(110, 2.8, 2),
				big: true
			},
			build(M) {
				tendrils(M);
				for (let i = 0; i < 4; i++) {
					const a = i * Math.PI / 2, x = Math.cos(a), y = Math.sin(a);
					strut(M, [
						x * .48,
						y * .48,
						.12
					], [
						x * .17,
						y * .17,
						.91
					], .07, 2);
					dome(M, x * .31, y * .31, .19, .87, .52, 0);
					bone(M, [
						x * .39,
						y * .39,
						1.12
					], [
						x * .43,
						y * .43,
						1.55
					], [
						x * .27,
						y * .27,
						1.76
					], .07, 2);
				}
				drum(M, 0, 0, .23, .84, .59, 2, .34);
				ring(M, 0, 0, .35, 1.43, .08, 0, 8);
				dome(M, 0, 0, .18, 1.45, .18, 2);
			}
		}
	],
	protoss: [
		{
			id: "nexus",
			name: "넥서스",
			fit: {
				...fit$1(200, 2.2, 4),
				big: true
			},
			build(M) {
				bevel(M, 0, 0, .82, .82, 0, .14, 2);
				M.loft(rect$1(0, 0, .7, .7), .14, rect$1(0, 0, .18, .18), .95, {
					...A$2(0),
					top: true
				});
				for (const x of [-.63, .63]) for (const y of [-.63, .63]) {
					bevel(M, x, y, .13, .13, .08, .15, 1);
					bone(M, [
						x,
						y,
						.23
					], [
						x * .93,
						y * .93,
						.83
					], [
						x * .91,
						y * .91,
						1.19
					], .065, 1);
				}
				for (let i = 0; i < 5; i++) {
					const t = (i - 2) * .135;
					strut(M, [
						t,
						-.67,
						.18
					], [
						t * .3,
						-.23,
						.87
					], .018, 1);
					strut(M, [
						.67,
						t,
						.18
					], [
						.23,
						t * .3,
						.87
					], .018, 1);
				}
				sphere(M, 0, 0, .13, .95, .25, 0);
				for (const s of [-1, 1]) bevel(M, 0, s * .74, .21, .16, .05, .15, 1);
			}
		},
		{
			id: "gateway",
			name: "게이트웨이",
			fit: {
				...fit$1(70, 3.8, 3),
				big: true
			},
			build(M) {
				for (const s of [-1, 1]) {
					bevel(M, s * .4, 0, .26, .67, 0, .17, 2);
					M.loft(rect$1(s * .43, 0, .19, .35), .17, rect$1(s * .2, .06, .14, .23), 1.16, {
						...A$2(0),
						top: true
					});
					M.loft(rect$1(s * .2, .06, .14, .23), 1.16, rect$1(s * .06, .1, .055, .11), 1.55, {
						...A$2(1),
						top: true
					});
					bevel(M, s * .58, .5, .21, .27, .1, .14, 1);
					strut(M, [
						s * .52,
						-.4,
						.2
					], [
						s * .21,
						-.19,
						1.12
					], .035, 2);
					slit(M, s * .49, -.36, .035, .035, .28, .12, 0);
				}
				M.box(0, .08, .035, .06, .21, 1.23, D);
				crystal(M, 0, -.15, .12, .88, .52, 0);
				for (const s of [-1, 1]) {
					box(M, s * .09, -.28, .035, .17, .12, .11, 1);
					slit(M, s * .09, -.28, .02, .12, .235, .035, 1);
				}
				bevel(M, 0, .65, .27, .19, .03, .18, 0);
				strut(M, [
					0,
					.65,
					.2
				], [
					0,
					.25,
					.44
				], .04, 1);
			}
		},
		{
			id: "pylon",
			name: "파일런",
			fit: {
				...fit$1(30, 2.8, 5),
				small: true
			},
			build(M) {
				drum(M, 0, 0, .43, 0, .11, 2, .35, 6);
				crystal(M, 0, 0, .38, .35, 1.62, 0);
				for (let i = 0; i < 3; i++) {
					const a = i * Math.PI * 2 / 3, x = Math.cos(a), y = Math.sin(a);
					bevel(M, x * .4, y * .4, .11, .11, .02, .13, 1);
					bone(M, [
						x * .43,
						y * .43,
						.12
					], [
						x * .46,
						y * .46,
						.72
					], [
						x * .29,
						y * .29,
						1.01
					], .085, 0);
					slit(M, x * .41, y * .41, .035, .035, .29, .09, 1);
					strut(M, [
						x * .27,
						y * .27,
						.13
					], [
						x * .36,
						y * .36,
						.3
					], .035, 2);
				}
				ring(M, 0, 0, .32, .16, .065, 1, 6);
			}
		},
		{
			id: "forge",
			name: "포지",
			fit: {
				...fit$1(50, 3.8, 3),
				big: true
			},
			build(M) {
				bevel(M, 0, 0, .79, .68, 0, .15, 2);
				drum(M, .25, .26, .33, .15, .34, 0, .29);
				dome(M, .25, .26, .3, .49, .38, 1);
				sphere(M, .25, .26, .1, .85, .12, 0);
				dome(M, .34, -.42, .24, .12, .3, 1);
				sphere(M, .34, -.42, .1, .41, .1, 0);
				bevel(M, -.4, -.14, .3, .29, .1, .36, 0);
				drum(M, -.6, -.23, .15, .25, .26, 2, .12, 6);
				for (const x of [-.3, -.08]) {
					drum(M, x, .18, .07, .2, .65, 1, .055, 6);
					bone(M, [
						x,
						.18,
						.85
					], [
						x,
						.18,
						1.02
					], [
						x - .025,
						.18,
						1.16
					], .055, 1);
				}
				for (let i = 0; i < 4; i++) strut(M, [
					-.32 + i * .14,
					-.4,
					.15
				], [
					-.23 + i * .14,
					-.1,
					.57
				], .022, 1);
				box(M, .12, 0, .19, .07, .2, .09, 2);
			}
		},
		{
			id: "cyberneticsCore",
			name: "사이버네틱스 코어",
			fit: {
				...fit$1(70, 2.6, 2),
				big: true
			},
			build(M) {
				drum(M, 0, 0, .62, .03, .21, 2, .54);
				drum(M, 0, .12, .38, .24, .45, 0, .34);
				ring(M, 0, .12, .4, .69, .08, 1, 8);
				M.frustum(0, .12, .29, .29, .69, .73, {
					n: 8,
					...G(1)
				});
				for (let i = 0; i < 4; i++) {
					const a = Math.PI + (i + 1) * Math.PI / 5, x = Math.cos(a) * .54, y = Math.sin(a) * .54;
					drum(M, x, y, .15, .1, .21, 1, .11, 6);
					sphere(M, x, y, .14, .31, .27, 0);
				}
				for (const x of [
					-.3,
					0,
					.3
				]) bone(M, [
					x,
					.48,
					.22
				], [
					x,
					.53,
					.67
				], [
					x,
					.43,
					.99
				], .075, 1);
			}
		},
		{
			id: "photonCannon",
			name: "포톤 캐논",
			fit: {
				...fit$1(30, 2.8, 3),
				small: true
			},
			build(M) {
				drum(M, 0, 0, .53, .02, .14, 2, .46);
				ring(M, 0, 0, .47, .16, .08, 1, 8);
				drum(M, 0, 0, .24, .17, .21, 0, .19, 6);
				sphere(M, 0, 0, .13, .38, .2, 0);
				for (const s of [-1, 1]) bone(M, [
					s * .14,
					0,
					.3
				], [
					s * .12,
					0,
					.65
				], [
					s * .075,
					0,
					.82
				], .045, 1);
				for (let i = 0; i < 4; i++) {
					const a = i * Math.PI / 2, x = Math.cos(a), y = Math.sin(a);
					bevel(M, x * .55, y * .55, .12, .12, .02, .12, 0);
					slit(M, x * .55, y * .55, .065, .065, .145, .035, 1);
				}
			}
		},
		{
			id: "stargate",
			name: "스타게이트",
			fit: {
				...fit$1(130, 4, 2),
				big: true
			},
			build(M) {
				for (const s of [-1, 1]) {
					const low = [
						[-.8, s * .22],
						[.48, s * .2],
						[.83, s * .52],
						[.48, s * .76],
						[-.54, s * .63]
					];
					const p = s > 0 ? low : [...low].reverse();
					const high = p.map(([x, y]) => [x * .84, y * .9]);
					M.loft(p, .11, high, .39, {
						...A$2(0),
						top: true
					});
					for (let i = 0; i < 4; i++) slit(M, -.55 + i * .2, s * .38, .065, .075, .395, .035, 1);
					M.loft(rect$1(.38, s * .53, .25, .15), .39, rect$1(.22, s * .49, .12, .1), 1.02, {
						...A$2(1),
						top: true
					});
					for (let i = 0; i < 3; i++) strut(M, [
						.29 + i * .1,
						s * .67,
						.43
					], [
						.16 + i * .05,
						s * .58,
						.83
					], .025, 2);
					bone(M, [
						-.62,
						s * .36,
						.25
					], [
						-.78,
						s * .44,
						.52
					], [
						-.6,
						s * .46,
						.69
					], .06, 1);
				}
				box(M, .54, 0, .12, .24, .08, .18, 2);
				sphere(M, .54, 0, .1, .26, .16, 0);
			}
		},
		{
			id: "assimilator",
			name: "어시밀레이터",
			fit: {
				...fit$1(30, 2.8, 2),
				small: true
			},
			build(M) {
				drum(M, 0, 0, .63, .02, .19, 2, .55);
				dome(M, 0, .02, .53, .21, .7, 0);
				sphere(M, 0, -.3, .32, .21, .47, 0);
				for (const x of [-.34, .34]) {
					drum(M, x, .36, .12, .05, .75, 1, .1, 6);
					drum(M, x, .36, .13, .8, .13, 2, .11, 6);
				}
				drum(M, .46, -.3, .13, .08, .59, 1, .1, 6);
				drum(M, .46, -.3, .14, .67, .12, 2, .12, 6);
				for (let i = 0; i < 5; i++) {
					const y = -.2 + i * .15;
					strut(M, [
						-.41,
						y,
						.24
					], [
						-.18,
						y,
						.82
					], .028, 1);
					strut(M, [
						.41,
						y,
						.24
					], [
						.18,
						y,
						.82
					], .028, 1);
				}
				slit(M, 0, -.59, .12, .02, .28, .06, 1);
			}
		},
		{
			id: "citadelOfAdun",
			name: "시타델 오브 아둔",
			fit: {
				...fit$1(100, 3.8, 2),
				big: true
			},
			build(M) {
				drum(M, 0, 0, .49, .03, .18, 2, .37);
				dome(M, 0, 0, .39, .21, .69, 0);
				sphere(M, 0, -.19, .18, .58, .28, 0);
				for (const s of [-1, 1]) {
					box(M, s * .4, .1, .24, .055, .32, .09, 1);
					const p = rect$1(s * .69, .1, .12, .32);
					M.loft(p, .2, rect$1(s * .64, .12, .075, .21), 1.08, {
						...A$2(1),
						top: true
					});
					slit(M, s * .69, -.225, .06, .02, .37, .23, 1);
					for (let i = 0; i < 3; i++) box(M, s * .69, -.16 + i * .14, .125, .022, .51 + i * .1, .03, 2);
					bone(M, [
						s * .2,
						.06,
						.52
					], [
						s * .2,
						.1,
						.96
					], [
						s * .12,
						.08,
						1.15
					], .065, 1);
				}
				bevel(M, 0, -.47, .24, .15, .05, .18, 1);
				slit(M, 0, -.47, .14, .08, .235, .035, 0);
			}
		},
		{
			id: "templarArchives",
			name: "템플러 아카이브",
			fit: {
				...fit$1(80, 3.5, 2),
				big: true
			},
			build(M) {
				drum(M, 0, 0, .69, .02, .15, 2, .6);
				dome(M, .12, 0, .49, .17, .57, 0);
				sphere(M, .12, 0, .27, .66, .2, 0);
				for (const s of [-1, 1]) bone(M, [
					-.44,
					s * .33,
					.16
				], [
					-.48,
					s * .34,
					.9
				], [
					-.39,
					s * .3,
					1.21
				], .1, 1);
				for (let i = 0; i < 6; i++) {
					const a = Math.PI * .12 + i * Math.PI * .15, x = Math.cos(a), y = Math.sin(a);
					strut(M, [
						x * .61,
						y * .61,
						.13
					], [
						x * .4 + .07,
						y * .38,
						.55
					], .022, 1);
				}
				bevel(M, .62, -.33, .18, .18, .06, .14, 1);
				sphere(M, .62, -.33, .11, .2, .11, 0);
				box(M, -.27, -.2, .13, .17, .17, .22, 2);
				for (const x of [
					-.15,
					.05,
					.25
				]) strut(M, [
					x,
					-.45,
					.14
				], [
					x,
					-.2,
					.54
				], .02, 1);
			}
		},
		{
			id: "roboticsFacility",
			name: "로보틱스 퍼실리티",
			fit: {
				...fit$1(110, 3.8, 3),
				big: true
			},
			build(M) {
				bevel(M, 0, 0, .79, .69, 0, .14, 2);
				M.loft(rect$1(0, .21, .5, .39), .14, rect$1(0, .31, .11, .14), 1.28, {
					...A$2(0),
					top: true
				});
				M.box(0, -.31, .54, .035, .14, .58, D);
				for (let i = 0; i < 7; i++) strut(M, [
					-.48 + i * .16,
					-.35,
					.16
				], [
					-.28 + i * .09,
					-.32,
					.62
				], .018, 1);
				for (const z of [
					.24,
					.37,
					.5
				]) box(M, 0, -.36, .5, .015, z, .025, 1);
				for (const s of [-1, 1]) {
					bevel(M, s * .59, -.14, .15, .34, .08, .23, 1);
					slit(M, s * .59, -.14, .07, .18, .315, .035, 0);
					bone(M, [
						s * .31,
						.33,
						.38
					], [
						s * .24,
						.35,
						1.05
					], [
						s * .09,
						.33,
						1.4
					], .07, 1);
				}
				crystal(M, 0, .13, .12, .84, .43, 0);
			}
		},
		{
			id: "observatory",
			name: "옵저버토리",
			fit: {
				...fit$1(45, 3, 2),
				small: true
			},
			build(M) {
				const p = [
					[-.66, -.48],
					[.66, -.48],
					[0, .66]
				];
				M.loft(p, .02, p, .13, {
					...A$2(2),
					top: true
				});
				const posts = [
					[
						-.55,
						-.38,
						.65
					],
					[
						.55,
						-.38,
						.81
					],
					[
						0,
						.54,
						1.08
					]
				];
				for (const [x, y, h] of posts) {
					drum(M, x, y, .12, .13, h - .13, 1, .08, 6);
					sphere(M, x, y, .1, h, .22, 0);
					for (const z of [.24, .39]) drum(M, x, y, .13, z, .04, 2, .13, 6);
				}
				for (let i = 0; i < 3; i++) {
					const a = posts[i], b = posts[(i + 1) % 3];
					strut(M, [
						a[0],
						a[1],
						.25
					], [
						b[0],
						b[1],
						.43
					], .025, 1);
				}
				sphere(M, 0, 0, .16, .14, .2, 1);
				box(M, 0, -.41, .2, .08, .13, .13, 0);
			}
		},
		{
			id: "roboticsSupportBay",
			name: "로보틱스 서포트 베이",
			fit: {
				...fit$1(100, 3.2, 2),
				big: true
			},
			build(M) {
				drum(M, 0, 0, .69, .03, .13, 2, .62);
				ring(M, 0, 0, .59, .16, .1, 1, 8);
				M.frustum(0, 0, .38, .38, .16, .2, {
					n: 8,
					...G(1)
				});
				for (let i = 0; i < 3; i++) {
					const a = Math.PI / 2 + i * Math.PI * 2 / 3, x = Math.cos(a), y = Math.sin(a);
					M.loft(ngon(M, x * .21, y * .21, .15, 6), .17, ngon(M, x * .51, y * .51, .105, 6), 1.03, {
						...A$2(1),
						top: true
					});
					sphere(M, x * .51, y * .51, .09, 1.03, .16, 0);
					bone(M, [
						x * .13,
						y * .13,
						.18
					], [
						x * .3,
						y * .3,
						.66
					], [
						x * .39,
						y * .39,
						.99
					], .045, 0);
					slit(M, x * .56, y * .56, .04, .04, .2, .05, 0);
				}
				crystal(M, 0, 0, .11, .21, .24, 0);
			}
		},
		{
			id: "fleetBeacon",
			name: "플릿 비콘",
			fit: {
				...fit$1(140, 3, 2),
				big: true
			},
			build(M) {
				drum(M, 0, 0, .49, .04, .23, 2, .36);
				sphere(M, 0, 0, .32, .43, .67, 0);
				for (let i = 0; i < 3; i++) {
					const a = -Math.PI / 2 + i * Math.PI * 2 / 3, x = Math.cos(a), y = Math.sin(a);
					M.loft(ngon(M, x * .24, y * .24, .18, 6), .13, ngon(M, x * .58, y * .58, .12, 6), .4, {
						...A$2(0),
						top: true
					});
					drum(M, x * .6, y * .6, .16, .33, .15, 1, .14, 6);
					sphere(M, x * .6, y * .6, .11, .48, .14, 1);
					bone(M, [
						x * .25,
						y * .25,
						.32
					], [
						x * .34,
						y * .34,
						.62
					], [
						x * .23,
						y * .23,
						.89
					], .06, 1);
				}
				ring(M, 0, 0, .4, .42, .06, 1, 6);
			}
		},
		{
			id: "arbiterTribunal",
			name: "아비터 트리뷰널",
			fit: {
				...fit$1(110, 3.2, 2),
				big: true
			},
			build(M) {
				bevel(M, 0, 0, .64, .59, .02, .16, 2);
				for (const x of [-.5, .5]) for (const y of [-.45, .45]) {
					bevel(M, x, y, .2, .18, .02, .18, 0);
					slit(M, x, y, .08, .065, .205, .045, 1);
				}
				drum(M, 0, 0, .32, .18, .23, 1, .28);
				sphere(M, 0, 0, .24, .41, .25, 0);
				for (const x of [
					-.4,
					0,
					.4
				]) {
					drum(M, x, .42, .09, .18, .64, 0, .065, 6);
					sphere(M, x, .42, .08, .82, .23, 1);
					strut(M, [
						x,
						.42,
						.25
					], [
						x * .47,
						.12,
						.53
					], .04, 1);
				}
				for (const s of [-1, 1]) bone(M, [
					s * .36,
					-.18,
					.19
				], [
					s * .36,
					-.28,
					.48
				], [
					s * .2,
					-.35,
					.67
				], .055, 1);
			}
		},
		{
			id: "shieldBattery",
			name: "실드 배터리",
			fit: {
				...fit$1(30, 2.8, 4),
				small: true
			},
			build(M) {
				drum(M, 0, 0, .32, .02, .13, 2, .23);
				sphere(M, 0, 0, .14, .15, .24, 0);
				for (let i = 0; i < 6; i++) {
					const a = i * Math.PI / 3, x = Math.cos(a), y = Math.sin(a);
					strut(M, [
						x * .2,
						y * .2,
						.12
					], [
						x * .53,
						y * .53,
						.26
					], .025, 0);
					bone(M, [
						x * .53,
						y * .53,
						.26
					], [
						x * .58,
						y * .58,
						.41
					], [
						x * .48,
						y * .48,
						.52
					], .035, 1);
					slit(M, x * .51, y * .51, .025, .025, .31, .065, 1);
				}
				crystal(M, 0, 0, .075, .39, .2, 0);
			}
		}
	]
};
// dist/web/modes/starcraft/race_buildings.mjs
var race_buildings_exports = /* @__PURE__ */ __exportAll({
	BUCKETS: () => BUCKETS,
	RACE_LIMITS: () => RACE_LIMITS,
	TINY: () => TINY,
	building: () => building$1,
	fitRect: () => fitRect,
	modelBuilder: () => modelBuilder,
	modelList: () => modelList,
	pickModel: () => pickModel,
	raceTemplates: () => raceTemplates,
	registerBuildingModels: () => registerBuildingModels,
	templateIndex: () => templateIndex
});
var NO_AO$1 = 8;
var LOOK = {
	wall: KIND.WALL,
	roof: KIND.ROOF,
	accent: KIND.PITCHED,
	glow: KIND.SIGN,
	metal: KIND.EQUIP,
	trim: KIND.AWNING
};
var RACE_LIMITS = {
	minAreaM2: 30,
	minHalfM: 2.5,
	baseM: .08,
	cellM: 16,
	cellMPhone: 26,
	smallHalfM: 7,
	bigHalfM: 11,
	emptyCell: .12,
	tinyHalfM: 6
};
var T0 = (slot) => ({
	look: "accent",
	slot
});
var TG = (slot) => ({
	look: "glow",
	slot
});
var TINY = {
	terran: [{
		id: "tinyDepot",
		build(M) {
			M.box(0, 0, .92, .87, 0, .12, T0(2));
			M.box(-.17, 0, .62, .7, .12, .55, T0(0));
			M.box(-.17, 0, .5, .55, .55, .74, T0(1));
			M.box(-.35, .15, .16, .22, .74, .94, T0(2));
			for (const y of [-.4, .4]) M.frustum(.68, y, .24, .2, .12, .6, {
				n: 6,
				...T0(1)
			});
			M.box(-.17, -.72, .4, .03, .3, .4, TG(0));
		}
	}, {
		id: "tinyBunker",
		build(M) {
			M.frustum(0, 0, .95, .72, 0, .42, {
				n: 6,
				sx: M.aspect,
				...T0(0)
			});
			M.frustum(0, 0, .74, .5, .42, .66, {
				n: 6,
				sx: M.aspect,
				...T0(1)
			});
			M.box(0, 0, .24, .26, .66, .9, T0(2));
			M.box(0, -.7, .3, .04, .2, .32, TG(0));
			M.box(0, .7, .3, .04, .2, .32, TG(0));
			M.box(.12, .1, .03, .04, .9, 1.35, T0(1));
		}
	}],
	zerg: [{
		id: "tinyMound",
		build(M) {
			M.frustum(0, 0, .95, .68, 0, .34, {
				n: 6,
				sx: M.aspect,
				...T0(2)
			});
			M.frustum(0, 0, .7, .34, .34, .78, {
				n: 6,
				sx: M.aspect,
				...T0(0)
			});
			M.frustum(0, 0, .26, .12, .78, .92, {
				n: 5,
				...TG(0)
			});
			for (const [x, y] of [
				[-.62, -.5],
				[.66, -.36],
				[.1, .68]
			]) M.frustum(x, y, .15, 0, .1, .98, {
				n: 4,
				...T0(1)
			});
		}
	}, {
		id: "tinyColony",
		build(M) {
			M.frustum(0, 0, .92, .66, 0, .26, {
				n: 6,
				sx: M.aspect,
				...T0(2)
			});
			M.frustum(-.12, 0, .46, .24, .26, .84, {
				n: 6,
				...T0(0)
			});
			M.frustum(-.12, 0, .3, 0, .84, 1.22, {
				n: 5,
				...T0(1)
			});
			M.frustum(.5, .3, .24, .1, .2, .56, {
				n: 5,
				...TG(0)
			});
			M.frustum(.48, -.36, .2, .08, .2, .48, {
				n: 5,
				...T0(0)
			});
			M.frustum(-.62, .4, .13, 0, .14, .8, {
				n: 4,
				...T0(1)
			});
		}
	}],
	protoss: [{
		id: "tinyPylon",
		build(M) {
			M.box(0, 0, .84, .8, 0, .16, T0(2));
			M.box(0, 0, .6, .56, .16, .34, T0(0));
			M.frustum(0, 0, .06, .34, .4, .78, {
				n: 4,
				rot: Math.PI / 4,
				...TG(0)
			});
			M.frustum(0, 0, .34, 0, .78, 1.42, {
				n: 4,
				rot: Math.PI / 4,
				...TG(0)
			});
			for (const [x, y] of [
				[-1, -1],
				[1, -1],
				[1, 1],
				[-1, 1]
			]) M.frustum(x * .72, y * .66, .12, .03, .16, .74, {
				n: 4,
				...T0(1)
			});
		}
	}, {
		id: "tinyShrine",
		build(M) {
			M.frustum(0, 0, .92, .74, 0, .28, {
				n: 6,
				sx: M.aspect,
				...T0(0)
			});
			M.frustum(0, 0, .76, .7, .28, .36, {
				n: 6,
				sx: M.aspect,
				...T0(1)
			});
			M.frustum(0, 0, .5, .26, .36, .68, {
				n: 6,
				...T0(0)
			});
			M.frustum(0, 0, .22, 0, .68, 1.16, {
				n: 4,
				...TG(1)
			});
			for (const x of [-.72, .72]) M.box(x, 0, .07, .3, .28, .72, T0(1));
		}
	}]
};
var RIM = [
	[-1, -1],
	[1, -1],
	[1, 1],
	[-1, 1],
	[0, -1],
	[0, 1],
	[-1, 0],
	[1, 0],
	[-.5, -1],
	[.5, -1],
	[-.5, 1],
	[.5, 1],
	[-1, -.5],
	[-1, .5],
	[1, -.5],
	[1, .5]
];
function fitRect(outer, holes) {
	const obb = orientedBox(outer);
	if (!obb) return null;
	const { ux, uy } = obb, vx = -uy, vy = ux;
	let lastOut = 0;
	const inside = (cx, cy, hx, hy) => {
		for (let n = 0; n < RIM.length; n++) {
			const at = (lastOut + n) % RIM.length, [a, b] = RIM[at];
			if (!pointInPolygon(cx + ux * hx * a + vx * hy * b, cy + uy * hx * a + vy * hy * b, outer, holes)) {
				lastOut = at;
				return false;
			}
		}
		return true;
	};
	let best = null;
	const loses = (fx, fy, k) => !!best && obb.hw * fx * k * (obb.hh * fy * k) <= best.a;
	const grow = (cx, cy, fx, fy) => {
		let lo = .05, hi = .98;
		if (loses(fx, fy, hi) || !inside(cx, cy, obb.hw * fx * .05, obb.hh * fy * .05)) return 0;
		for (let i = 0; i < 7; i++) {
			const k = (lo + hi) / 2;
			if (inside(cx, cy, obb.hw * fx * k, obb.hh * fy * k)) lo = k;
			else {
				hi = k;
				if (loses(fx, fy, hi)) return 0;
			}
		}
		return lo;
	};
	const take = (cx, cy, fx, fy) => {
		const k = grow(cx, cy, fx, fy);
		if (k <= 0) return;
		const hx = obb.hw * fx * k, hy = obb.hh * fy * k, a = hx * hy;
		if (!best || a > best.a) best = {
			cx,
			cy,
			hx,
			hy,
			a
		};
	};
	take(obb.cx, obb.cy, 1, 1);
	if (!best || best.hx < obb.hw * .8) {
		const dp = deepestPoint(outer, holes), C = [[dp.x, dp.y]];
		for (const a of [
			-.5,
			0,
			.5
		]) for (const b of [
			-.5,
			0,
			.5
		]) C.push([obb.cx + ux * obb.hw * a + vx * obb.hh * b, obb.cy + uy * obb.hw * a + vy * obb.hh * b]);
		for (const [cx, cy] of C) {
			if (!pointInPolygon(cx, cy, outer, holes)) continue;
			for (const [fx, fy] of [
				[1, 1],
				[1, .6],
				[1, .35],
				[.6, 1],
				[.35, 1]
			]) take(cx, cy, fx, fy);
		}
	}
	if (!best) return null;
	return best.hx >= best.hy ? {
		...best,
		ux,
		uy
	} : {
		cx: best.cx,
		cy: best.cy,
		hx: best.hy,
		hy: best.hx,
		a: best.a,
		ux: vx,
		uy: vy
	};
}
function modelBuilder(tb, ctx, unit, rect) {
	const mpu = tb.mPerUnit, W = tb.W, ch = ctx.chunk, u = tb.unit, keepM = W.m.slice(), keepB3 = W.b[3];
	const HX = rect.hx * mpu, HY = rect.hy * mpu, s = HY, z0 = ctx.minH + RACE_LIMITS.baseM;
	const toTile = (x, y) => {
		const mx = x * HX, my = y * HY;
		return [rect.cx + (rect.ux * mx - rect.uy * my) / mpu, rect.cy + (rect.uy * mx + rect.ux * my) / mpu];
	};
	const clamp = (v) => Math.max(-1, Math.min(1, v));
	const set = (look, slot, zb) => {
		const kind = LOOK[look] ?? KIND.PITCHED;
		W.kind = kind;
		W.w = [
			0,
			0,
			0,
			0
		];
		W.b[3] = keepB3 | NO_AO$1;
		W.m[0] = look === "wall" ? ctx.mat : look === "roof" ? ctx.roofSlot : Math.max(0, slot | 0);
		W.m[1] = kind === KIND.SIGN ? Math.max(0, Math.min(255, Math.round(zb / .2))) : keepM[1];
		return kind;
	};
	const normal = (a, b, c) => {
		const ax = (b[0] - a[0]) * mpu, ay = (b[1] - a[1]) * mpu, az = b[2] - a[2], bx = (c[0] - a[0]) * mpu, by = (c[1] - a[1]) * mpu, bz = c[2] - a[2];
		const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz);
		return l > 1e-9 ? [
			nx / l,
			ny / l,
			nz / l
		] : null;
	};
	let verts = 0;
	const face = (pts, o, look, slot, zb) => {
		let n = normal(pts[0], pts[1], pts[pts.length - 1]) || normal(pts[0], pts[1], pts[2]);
		if (!n) return;
		const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length - o[0], my = pts.reduce((a, p) => a + p[1], 0) / pts.length - o[1], mz = pts.reduce((a, p) => a + p[2], 0) / pts.length - o[2];
		if (n[0] * mx * mpu + n[1] * my * mpu + n[2] * mz < 0) n = n.map((v) => -v);
		set(look, slot, zb);
		W.normal(n[0], n[1], n[2]);
		const idx = pts.map((p) => W.v(p[0] * u, p[1] * u, p[2], zb));
		verts += idx.length;
		for (const p of pts) tb.extend(ch, p[0] * u, p[1] * u, p[0] * u, p[1] * u, p[2]);
		if (idx.length === 3) ch.walls.push(idx[0], idx[1], idx[2]);
		else ch.walls.push(idx[0], idx[1], idx[2], idx[0], idx[2], idx[3]);
	};
	const capPoly = (ring, z, look, slot, zb, up = 1) => {
		if (ring.length < 3) return;
		set(look, slot, zb);
		W.normal(0, 0, up);
		const base = ring.map((p) => W.v(p[0] * u, p[1] * u, z, zb));
		verts += base.length;
		for (let i = 1; i < ring.length - 1; i++) ch.walls.push(base[0], base[i], base[i + 1]);
	};
	const loft = (p0, zA, p1, zB, { look = "accent", slot = 0, top = true } = {}) => {
		const n = Math.min(p0.length, p1.length);
		if (n < 3 || !(zB >= zA)) return false;
		const a = p0.slice(0, n).map(([x, y]) => [...toTile(clamp(x), clamp(y)), z0 + zA * s]), b = p1.slice(0, n).map(([x, y]) => [...toTile(clamp(x), clamp(y)), z0 + zB * s]);
		const o = [...toTile(p0.reduce((t, p) => t + p[0], 0) / n, p0.reduce((t, p) => t + p[1], 0) / n), z0 + (zA + zB) / 2 * s], zb = z0 + zA * s;
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n, q = [
				a[i],
				a[j],
				b[j],
				b[i]
			];
			const degenTop = Math.hypot(b[j][0] - b[i][0], b[j][1] - b[i][1]) * mpu < 1e-4;
			face(degenTop ? [
				a[i],
				a[j],
				b[i]
			] : q, o, look, slot, zb);
		}
		if (top) capPoly(b, b[0][2], look, slot, zb);
		return true;
	};
	const fitR = (x, y, r, sx = 1) => Math.max(0, Math.min(r, (1 - Math.abs(x)) * HX / (s * sx), (1 - Math.abs(y)) * HY / s));
	const ngon = (x, y, r, n, rot, sx) => Array.from({ length: n }, (_, i) => {
		const a = rot + i * 2 * Math.PI / n;
		return [x + Math.cos(a) * r * sx * s / HX, y + Math.sin(a) * r * s / HY];
	});
	const M = {
		s,
		area: ctx.A,
		H: ctx.H,
		Hn: Math.max(0, ctx.H - ctx.minH) / s,
		aspect: HX / HY,
		half: [HX, HY],
		rand: (k) => unit(ctx.seed, 500 + k),
		loft,
		box(x, y, hx, hy, zA, zB, { rot = 0, look = "accent", slot = 0 } = {}) {
			const c = Math.cos(rot), sn = Math.sin(rot), pts = [
				[-1, -1],
				[1, -1],
				[1, 1],
				[-1, 1]
			].map(([i, j]) => {
				const px = hx * i * HX, py = hy * j * HY;
				return [x + (c * px - sn * py) / HX, y + (sn * px + c * py) / HY];
			});
			return loft(pts, zA, pts, zB, {
				look,
				slot,
				top: true
			});
		},
		frustum(x, y, r0, r1, zA, zB, { n = 8, rot = 0, sx = 1, look = "accent", slot = 0, top = true } = {}) {
			const big = Math.max(r0, r1), k = big > 0 ? fitR(x, y, big, sx) / big : 0;
			if (k <= 0) return false;
			r0 *= k;
			r1 *= k;
			const lo = ngon(x, y, r0, n, rot, sx), hi = r1 > 1e-4 ? ngon(x, y, r1, n, rot, sx) : lo.map(() => [x, y]);
			return loft(lo, zA, hi, zB, {
				look,
				slot,
				top: top && r1 > 1e-4
			});
		},
		dome(x, y, r, zA, h, { n = 10, rings = 4, sx = 1, rot = 0, look = "accent", slot = 0, squash = 1 } = {}) {
			let ok = false;
			const f = (t) => Math.pow(Math.max(0, 1 - t * t), .5 / squash);
			for (let i = 0; i < rings; i++) {
				const t0 = i / rings, t1 = (i + 1) / rings;
				ok = M.frustum(x, y, r * f(t0), i === rings - 1 ? 0 : r * f(t1), zA + h * t0, zA + h * t1, {
					n,
					rot,
					sx,
					look,
					slot,
					top: false
				}) || ok;
			}
			return ok;
		},
		get verts() {
			return verts;
		}
	};
	return M;
}
function pickModel(list, { area, aspect, tall, r }) {
	const ok = list.filter((m) => !!m.fit?.tall === tall && area >= (m.fit?.minArea ?? 0) && area <= (m.fit?.maxArea ?? Infinity) && aspect <= (m.fit?.maxAspect ?? Infinity));
	const pool = ok.length ? ok : list.filter((m) => !!m.fit?.tall === tall);
	if (!pool.length) return null;
	let t = r * pool.reduce((a, m) => a + (m.fit?.weight ?? 1), 0);
	for (const m of pool) {
		t -= m.fit?.weight ?? 1;
		if (t <= 0) return m;
	}
	return pool[pool.length - 1];
}
var MX$1 = (lng) => lng / 360 + .5;
var MY$1 = (lat) => .5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
function keeps$1(tb, R) {
	if (tb._raceKeep && tb._raceKeepOf === R.keep) return tb._raceKeep;
	const E = tb.E || 4096, out = [];
	for (const [lng, lat, rM] of R.keep || []) {
		const x = (MX$1(lng) - tb.ox) / tb.unit, y = (MY$1(lat) - tb.oy) / tb.unit, r = rM / tb.mPerUnit;
		if (x > -r - E && x < 2 * E + r && y > -r - E && y < 2 * E + r) out.push([
			x,
			y,
			r
		]);
	}
	tb._raceKeep = out;
	tb._raceKeepOf = R.keep;
	return out;
}
function building$1(tb, ctx, unit) {
	const R = tb.P.race, list = R && BUILDING_MODELS[R.kind];
	if (!list?.length) return false;
	if (ctx.clipped || ctx.th || ctx.A < RACE_LIMITS.minAreaM2) return false;
	if (keeps$1(tb, R).some(([x, y, r]) => pointInPolygon(x, y, ctx.outer, ctx.holes) || edgeDistance(x, y, [ctx.outer]) <= r)) return false;
	const rect = fitRect(ctx.outer, ctx.holes);
	if (!rect || rect.hy * tb.mPerUnit < RACE_LIMITS.minHalfM) return false;
	const mpu = tb.mPerUnit, u = tb.unit, T = raceTemplates(R), recs = tb.models || (tb.models = []);
	tb.modelTops = T.tops;
	const cellM = tb.opts?.phone ? RACE_LIMITS.cellMPhone : RACE_LIMITS.cellM;
	const HX = rect.hx * mpu, HY = rect.hy * mpu, thin = tb.opts?.phone && HY < RACE_LIMITS.tinyHalfM && TINY[R.kind]?.length;
	const nx = thin ? Math.max(1, Math.min(6, Math.round(HX / (HY * 1.6)))) : Math.max(1, Math.min(4, Math.round(HX / cellM))), ny = thin ? 1 : Math.max(1, Math.min(3, Math.round(HY / cellM)));
	const vx = -rect.uy, vy = rect.ux, gap = nx * ny > 1 ? .84 : 1;
	const b = tb.W.b, Hq = Math.min(65535, Math.round(ctx.H * 10));
	let built = 0;
	for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
		const seed = (ctx.seed ^ Math.imul(i + 1, 73856093) ^ Math.imul(j + 1, 19349663)) >>> 0;
		if (nx * ny > 2 && unit(seed, 97) < RACE_LIMITS.emptyCell) continue;
		const ox = (-1 + (2 * i + 1) / nx) * rect.hx, oy = (-1 + (2 * j + 1) / ny) * rect.hy;
		const cell = {
			cx: rect.cx + rect.ux * ox + vx * oy,
			cy: rect.cy + rect.uy * ox + vy * oy,
			hx: rect.hx / nx * gap,
			hy: rect.hy / ny * gap,
			ux: rect.ux,
			uy: rect.uy
		};
		if (cell.hy > cell.hx) Object.assign(cell, {
			hx: cell.hy,
			hy: cell.hx,
			ux: vx,
			uy: vy
		});
		const area = 4 * cell.hx * cell.hy * mpu * mpu, half = cell.hy * mpu, aspect = cell.hx / cell.hy;
		const pool = half < RACE_LIMITS.smallHalfM ? list.filter((m) => m.fit?.small) : nx * ny > 1 ? list.filter((m) => !m.fit?.big || half >= RACE_LIMITS.bigHalfM) : list;
		const tiny = tb.opts?.phone && half < RACE_LIMITS.tinyHalfM && TINY[R.kind]?.length;
		const model = tiny ? null : pickModel(pool.length ? pool : list, {
			area,
			aspect,
			tall: false,
			r: unit(seed, 499)
		});
		if (!tiny && !model) continue;
		const t = tiny ? templateIndex(list.length + Math.floor(unit(seed, 496) * TINY[R.kind].length), aspect) : templateIndex(list.indexOf(model), aspect), hx = cell.hx * mpu, hy = cell.hy * mpu;
		recs.push([
			t,
			cell.cx * u,
			cell.cy * u,
			ctx.minH,
			cell.ux,
			cell.uy,
			hx,
			hy,
			hy,
			ctx.mat,
			ctx.roofSlot,
			Hq & 255,
			Hq >>> 8,
			seed & 255,
			seed >>> 8 & 255,
			b[2],
			b[3] | NO_AO$1
		]);
		const top = ctx.minH + T.tops[t] * hy, c = (a, d) => [(cell.cx + cell.ux * cell.hx * a + vx * cell.hy * d) * u, (cell.cy + cell.uy * cell.hx * a + vy * cell.hy * d) * u];
		for (const [a, d] of [[-1, -1], [1, 1]]) {
			const p = c(a, d);
			tb.extend(ctx.chunk, p[0], p[1], p[0], p[1], top);
		}
		built++;
	}
	return built > 0;
}
var BUCKETS = [
	1,
	1.7,
	2.8
];
var TPL_S = 10;
var TEMPLATES = /* @__PURE__ */ new Map();
var EXTRA_MODELS = /* @__PURE__ */ new Map();
function registerBuildingModels(kind, list) {
	if (BUILDING_MODELS[kind]) throw new Error(`모형 ${kind}: 스타크래프트 종족 이름과 겹침`);
	EXTRA_MODELS.set(kind, list);
}
var modelList = (kind) => BUILDING_MODELS[kind] || EXTRA_MODELS.get(kind) || [];
var templateIndex = (mi, aspect) => {
	let bi = 0, bd = Infinity;
	BUCKETS.forEach((b, k) => {
		const d = Math.abs(Math.log(aspect / b));
		if (d < bd) {
			bd = d;
			bi = k;
		}
	});
	return mi * BUCKETS.length + bi;
};
var tplHash = (h, k) => (Math.imul(h ^ Math.imul(k + 1, 2654435761), 2246822507) >>> 8) / 16777216;
function raceTemplates(R) {
	const key = R.kind + "|" + JSON.stringify(R.pad || null) + "|" + (R.lod || "");
	let T = TEMPLATES.get(key);
	if (T) return T;
	const list = modelList(R.kind), verts = [], idx = [], ranges = [], tops = [];
	[...list, ...TINY[R.kind] || []].forEach((model, mi) => BUCKETS.forEach((bk, bi) => {
		const HX = bk * TPL_S, HY = TPL_S, V = [], nrm = [
			0,
			0,
			1
		];
		const W = {
			n: 0,
			kind: 0,
			w: [
				0,
				0,
				0,
				0
			],
			b: [
				0,
				0,
				0,
				0
			],
			m: [
				0,
				0,
				0,
				0
			],
			normal(x, y, z) {
				nrm[0] = x;
				nrm[1] = y;
				nrm[2] = z;
			},
			v(x, y, z, zb) {
				V.push([
					x,
					y,
					z,
					...nrm,
					zb,
					this.kind,
					this.m[0]
				]);
				return this.n++;
			}
		};
		const ch = {
			walls: [],
			lo: [],
			hi: []
		}, tb = {
			mPerUnit: 1,
			unit: 1,
			W,
			extend() {}
		};
		const ctx = {
			minH: -RACE_LIMITS.baseM,
			A: 4 * HX * HY,
			H: 10,
			seed: 1540483477 * (mi + 1) + bi * 977 >>> 0,
			chunk: ch,
			mat: 0,
			roofSlot: 0
		};
		const M = modelBuilder(tb, ctx, tplHash, {
			cx: 0,
			cy: 0,
			hx: HX,
			hy: HY,
			ux: 1,
			uy: 0
		});
		if (R.lod === "low") {
			M.low = true;
			const fr = M.frustum, dm = M.dome;
			M.frustum = (x, y, r0, r1, zA, zB, o = {}) => fr(x, y, r0, r1, zA, zB, {
				...o,
				n: Math.min(o.n || 8, 6)
			});
			M.dome = (x, y, r, zA, h, o = {}) => dm(x, y, r, zA, h, {
				...o,
				n: Math.min(o.n || 10, 6),
				rings: Math.min(o.rings || 4, 2)
			});
		}
		if (R.pad) padOf(M, R.pad, tplHash(ctx.seed, 498));
		try {
			model.build(M);
		} catch (e) {
			console.warn("race template", R.kind, model.id, e);
		}
		const base = verts.length / 8, i0 = idx.length;
		let zmax = 0;
		for (const [x, y, z, nx, ny, nz, zb, kind, slot] of V) {
			const nl = Math.hypot(nx * HX, ny * HY, nz * TPL_S) || 1;
			verts.push(x / HX, y / HY, z / TPL_S, nx * HX / nl, ny * HY / nl, nz * TPL_S / nl, zb / TPL_S, kind * 16 + Math.min(15, slot));
			zmax = Math.max(zmax, z);
		}
		for (const k of ch.walls) idx.push(base + k);
		ranges.push([i0, idx.length - i0]);
		tops.push(zmax / TPL_S);
	}));
	T = {
		verts: new Float32Array(verts),
		idx: new Uint32Array(idx),
		ranges,
		tops,
		key
	};
	TEMPLATES.set(key, T);
	return T;
}
function padOf(M, pad, r) {
	const z1 = -RACE_LIMITS.baseM + .06 / M.s, o = {
		look: pad.look || "accent",
		slot: pad.slot ?? 0
	};
	if (pad.shape === "blob") M.frustum(0, 0, 1.3, 1.2, -RACE_LIMITS.baseM / M.s, z1, {
		n: 12,
		sx: Math.min(1.8, M.aspect),
		rot: r * Math.PI,
		...o
	});
	else if (pad.shape === "octagon") M.frustum(0, 0, 1.25, 1.2, -RACE_LIMITS.baseM / M.s, z1, {
		n: 8,
		rot: Math.PI / 8,
		sx: Math.min(1.8, M.aspect),
		...o
	});
	else M.box(0, 0, .97, .97, -RACE_LIMITS.baseM / M.s, z1, o);
}
registerCityPart("race", {
	building: building$1,
	templates: raceTemplates
});
// dist/web/city/pixel_palette.mjs
var pixel_palette_exports = /* @__PURE__ */ __exportAll({
	PALETTES: () => PALETTES,
	PixelPalette: () => PixelPalette
});
var PALETTES = { endesga32: [
	"be4a2f",
	"d77643",
	"ead4aa",
	"e4a672",
	"b86f50",
	"733e39",
	"3e2731",
	"a22633",
	"e43b44",
	"f77622",
	"feae34",
	"63c74d",
	"3e8948",
	"265c42",
	"193c3e",
	"124e89",
	"0099db",
	"2ce8f5",
	"ffffff",
	"c0cbdc",
	"8b9bb4",
	"5a6988",
	"3a4466",
	"262b44",
	"181425",
	"ff0044",
	"68386c",
	"b55088",
	"f6757a",
	"e8b796",
	"c28569"
] };
var INK = [
	24 / 255,
	20 / 255,
	37 / 255
];
var MAX = 32;
var VS$2 = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
var FS$2 = `#version 300 es
precision highp float;
uniform sampler2D u_src; uniform vec3 u_pal[${MAX}]; uniform int u_n; uniform vec3 u_ink; uniform float u_outline, u_alpha, u_soft; out vec4 o;
vec4 at(ivec2 p) { ivec2 s = textureSize(u_src, 0); vec4 c = texelFetch(u_src, clamp(p, ivec2(0), s - 1), 0); if (u_alpha > .5 && c.a > 0.) c.rgb /= c.a; return c; }   // 미리 곱한 알파를 풀어 제 색으로
float lum(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = at(p);
  float a = u_alpha > .5 ? step(.5, c.a) : 1.;
  if (a < .5) { o = vec4(0.); return; }   // 투명 바탕은 그대로 비운다
  vec3 best = u_pal[0]; float bd = 1e9;
  for (int i = 0; i < ${MAX}; i++) { if (i >= u_n) break; vec3 q = c.rgb - u_pal[i]; float d = dot(q * q, vec3(.3, .59, .11)); if (d < bd) { bd = d; best = u_pal[i]; } }
  if (u_outline > .5) {   // 먹선: 이웃보다 많이 어두운 쪽(또는 투명 바탕과 맞닿은 가장자리)
    float l = lum(c.rgb), e = 0.; bool edge = false;
    for (int k = 0; k < 4; k++) { ivec2 d = k == 0 ? ivec2(1, 0) : k == 1 ? ivec2(-1, 0) : k == 2 ? ivec2(0, 1) : ivec2(0, -1); vec4 n = at(p + d);
      if (u_alpha > .5 && n.a < .5) edge = true; else e = max(e, lum(n.rgb) - l); }
    // u_soft: 가장자리 처리(antialias)를 끈 캔버스. 켰을 때는 경계 픽셀이 섞여 밝기 차가 문턱을 띄엄띄엄 넘었는데, 끄면 차가 문턱을 갓 넘는 지붕(잔디 위 빨강 · 파랑)도 둘레가 통째로 까맣다.
    // 그래서 켰을 때 먹선이 되던 비율(경계 자리가 고르게 흩어졌다고 보면 2 - 2 × 문턱 / 차)만큼만 섞는다. 다 지워지지 않게 .2 는 남긴다.
    if (edge || e > .3) best = edge || u_soft < .5 ? u_ink : mix(best, u_ink, clamp(2. - .6 / e, .2, 1.));
  }
  o = vec4(best * a, a);
}`;
var PixelPalette = class {
	init(gl) {
		this.gl = gl;
		this.broken = false;
		this.tex = null;
		this.w = this.h = 0;
		const sh = (t, s) => {
			const x = gl.createShader(t);
			gl.shaderSource(x, s);
			gl.compileShader(x);
			if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) {
				const m = gl.getShaderInfoLog(x);
				gl.deleteShader(x);
				throw Error("pixel-palette shader: " + m);
			}
			return x;
		};
		try {
			const p = gl.createProgram(), a = sh(gl.VERTEX_SHADER, VS$2), b = sh(gl.FRAGMENT_SHADER, FS$2);
			gl.attachShader(p, a);
			gl.attachShader(p, b);
			gl.linkProgram(p);
			gl.deleteShader(a);
			gl.deleteShader(b);
			if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
				const m = gl.getProgramInfoLog(p);
				gl.deleteProgram(p);
				throw Error("pixel-palette link: " + m);
			}
			this.p = p;
			this.u = {};
			for (const k of [
				"u_src",
				"u_pal",
				"u_n",
				"u_ink",
				"u_outline",
				"u_alpha",
				"u_soft"
			]) this.u[k] = gl.getUniformLocation(p, k);
		} catch (e) {
			console.warn("pixel-palette: off", e);
			this.broken = true;
			return;
		}
		this.vao = gl.createVertexArray();
		this.palKey = "";
	}
	render(gl, { palette = "endesga32", outline = true, alpha = false, soft = false } = {}) {
		const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, pal = PALETTES[palette];
		if (this.broken || !pal || W < 2 || H < 2) return;
		const s = this.save(gl);
		gl.activeTexture(gl.TEXTURE0);
		if (W !== this.w || H !== this.h) {
			if (this.tex) gl.deleteTexture(this.tex);
			this.tex = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, this.tex);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			for (const [k, v] of [
				[gl.TEXTURE_MIN_FILTER, gl.NEAREST],
				[gl.TEXTURE_MAG_FILTER, gl.NEAREST],
				[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
				[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
			]) gl.texParameteri(gl.TEXTURE_2D, k, v);
			this.w = W;
			this.h = H;
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
		gl.bindTexture(gl.TEXTURE_2D, this.tex);
		gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H);
		gl.viewport(0, 0, W, H);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.disable(gl.SCISSOR_TEST);
		gl.disable(gl.STENCIL_TEST);
		gl.disable(gl.BLEND);
		gl.colorMask(true, true, true, true);
		gl.useProgram(this.p);
		gl.bindVertexArray(this.vao);
		gl.uniform1i(this.u.u_src, 0);
		if (this.palKey !== palette) {
			this.palKey = palette;
			this.pal = new Float32Array(MAX * 3);
			pal.forEach((h, i) => {
				for (let j = 0; j < 3; j++) this.pal[i * 3 + j] = parseInt(h.slice(j * 2, j * 2 + 2), 16) / 255;
			});
		}
		gl.uniform3fv(this.u.u_pal, this.pal);
		gl.uniform1i(this.u.u_n, Math.min(MAX, pal.length));
		gl.uniform3fv(this.u.u_ink, INK);
		gl.uniform1f(this.u.u_outline, outline ? 1 : 0);
		gl.uniform1f(this.u.u_alpha, alpha ? 1 : 0);
		gl.uniform1f(this.u.u_soft, soft ? 1 : 0);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		this.restore(gl, s);
	}
	save(gl) {
		const g = (k) => gl.getParameter(k), on = (k) => gl.isEnabled(k);
		gl.activeTexture(gl.TEXTURE0);
		const tex0 = g(gl.TEXTURE_BINDING_2D);
		return {
			fb: g(gl.DRAW_FRAMEBUFFER_BINDING),
			rfb: g(gl.READ_FRAMEBUFFER_BINDING),
			tex0,
			vp: g(gl.VIEWPORT),
			prog: g(gl.CURRENT_PROGRAM),
			vao: g(gl.VERTEX_ARRAY_BINDING),
			unit: g(gl.ACTIVE_TEXTURE),
			blend: on(gl.BLEND),
			depth: on(gl.DEPTH_TEST),
			cull: on(gl.CULL_FACE),
			scissor: on(gl.SCISSOR_TEST),
			stencil: on(gl.STENCIL_TEST)
		};
	}
	restore(gl, s) {
		const set = (k, v) => v ? gl.enable(k) : gl.disable(k);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, s.fb);
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.rfb);
		gl.viewport(s.vp[0], s.vp[1], s.vp[2], s.vp[3]);
		gl.useProgram(s.prog);
		gl.bindVertexArray(s.vao);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, s.tex0);
		gl.activeTexture(s.unit);
		set(gl.BLEND, s.blend);
		set(gl.DEPTH_TEST, s.depth);
		set(gl.CULL_FACE, s.cull);
		set(gl.SCISSOR_TEST, s.scissor);
		set(gl.STENCIL_TEST, s.stencil);
	}
	dispose(gl) {
		if (this.tex) gl.deleteTexture(this.tex);
		if (this.p) gl.deleteProgram(this.p);
		if (this.vao) gl.deleteVertexArray(this.vao);
		this.tex = this.p = this.vao = null;
		this.w = this.h = 0;
	}
};
// dist/web/modes/nations/models.mjs
var A$1 = (slot) => ({
	look: "accent",
	slot
});
var rect = (x, y, hx, hy) => [
	[x - hx, y - hy],
	[x + hx, y - hy],
	[x + hx, y + hy],
	[x - hx, y + hy]
];
var WALL = { look: "wall" };
var ROOF = { look: "roof" };
var F = .32;
var fit = (weight, o = {}) => ({
	weight,
	tall: false,
	minArea: 0,
	maxArea: Infinity,
	maxAspect: Infinity,
	...o
});
function rim(M, z, h, o) {
	if (M.low) return;
	for (const [x, y, hx, hy] of [
		[
			0,
			-.985,
			1,
			.015
		],
		[
			0,
			.985,
			1,
			.015
		],
		[
			-.985,
			0,
			.015 / M.aspect,
			1
		],
		[
			.985,
			0,
			.015 / M.aspect,
			1
		]
	]) M.box(x, y, hx, hy, z, z + h, o);
}
var bays = (M, per) => Math.max(1, Math.round(M.aspect * per));
function facade(M, { zA = 0, zB, nL, nS, w = .5, rows = null, glass = A$1(2), wall = WALL, sides = [-1, 1], ends = [-1, 1], cap = true }) {
	if (M.low) {
		const side = (x, y, hx, hy, z0, z1, o) => {
			if (z1 - z0 > .002) M.loft(rect(x, y, hx, hy), z0, rect(x, y, hx, hy), z1, {
				...o,
				top: false
			});
		};
		const cx = .17 / M.aspect, cy = .3, mid = .07 / M.aspect;
		side(0, 0, 1 - .05 / M.aspect, .95, zA, zB, glass);
		for (const sx of [-1, 1]) for (const sy of [-1, 1]) side(sx * (1 - cx), sy * .7, cx, cy, zA, zB, wall);
		if (nL >= 2 && M.aspect > 1.25) for (const sy of [-1, 1]) side(0, sy * .975, mid, .025, zA, zB, wall);
		const R = rows || [[zA + (zB - zA) * .15, zB - (zB - zA) * .12]], cuts = [
			[zA, R[0][0]],
			...R.slice(0, -1).map((r, k) => [r[1], R[k + 1][0]]),
			[R[R.length - 1][1], zB]
		];
		for (const [z0, z1] of cuts) side(0, 0, 1, 1, z0, z1, wall);
		if (cap) M.box(0, 0, 1.006, 1.006, zB, zB + .015, ROOF);
		return;
	}
	const tL = .1, tS = .1 / M.aspect;
	M.box(0, 0, 1 - tS * .5, 1 - tL * .5, zA, zB, glass);
	const R = rows || [[zA, zB]], bands = [
		[zA, R[0][0]],
		...R.slice(0, -1).map((r, i) => [r[1], R[i + 1][0]]),
		[R[R.length - 1][1], zB]
	].filter(([a, b]) => b - a > .003);
	const face = (n, along, at, t, asp) => {
		const put = (c, h, z0, z1) => along === "x" ? M.box(c, at * (1 - t / 2), h, t / 2, z0, z1, wall) : M.box(at * (1 - t / 2), c, t / 2, h, z0, z1, wall);
		const hw = n ? w / n : 0, edges = [-1];
		for (let i = 0; i < n; i++) {
			const c = -1 + (2 * i + 1) / n;
			edges.push(c - hw, c + hw);
		}
		edges.push(1);
		for (let k = 0; k < edges.length; k += 2) {
			const a = edges[k], b = edges[k + 1];
			if (b - a > .002) for (const r of R) put((a + b) / 2, (b - a) / 2, r[0], r[1]);
		}
		for (const [z0, z1] of bands) put(0, 1, z0, z1);
	};
	for (const y of sides) face(nL, "x", y, tL);
	for (const x of ends) face(nS, "y", x, tS);
	M.box(0, 0, 1.006, 1.006, zB, zB + .015, ROOF);
}
var GREECE = [
	{
		id: "cube1",
		floors: 1,
		fit: fit(4),
		build(M) {
			const h = F * 1.15;
			facade(M, {
				zB: h,
				nL: bays(M, 2),
				nS: 1,
				w: .3,
				rows: [[.1, .22]],
				glass: A$1(0)
			});
			rim(M, h, .07, A$1(1));
		}
	},
	{
		id: "stair1",
		floors: 1,
		fit: fit(3),
		build(M) {
			const h = F * 1.1;
			facade(M, {
				zB: h,
				nL: bays(M, 1.5),
				nS: 1,
				w: .26,
				rows: [[.1, .22]],
				glass: A$1(0)
			});
			rim(M, h, .08, A$1(1));
			for (let k = 0; k < 6; k++) M.box(-.7 + k * .1, -1.06, .05, .06, 0, (k + 1) * h / 6, WALL);
		}
	},
	{
		id: "chapel",
		floors: 1,
		fit: fit(.5, { minArea: 80 }),
		build(M) {
			const h = F * 1.3;
			facade(M, {
				zB: h,
				nL: bays(M, 1.5),
				nS: 1,
				w: .3,
				rows: [[.12, .3]],
				glass: A$1(0)
			});
			rim(M, h, .05, A$1(1));
			const r = Math.min(.75, .75 / Math.max(1, M.aspect * .6));
			M.frustum(0, 0, r, r, h, h + .06, {
				n: 12,
				...A$1(1)
			});
			M.dome(0, 0, r, h + .06, .32, {
				n: 12,
				rings: 4,
				...A$1(0)
			});
			M.box(.8, 0, .06 / M.aspect, .45, h, h + .42, A$1(1));
			M.box(.8, 0, .07 / M.aspect, .14, h + .18, h + .3, A$1(0));
		}
	},
	{
		id: "cube2",
		floors: 2,
		fit: fit(3),
		build(M) {
			const h = F * 1.1;
			facade(M, {
				zB: h,
				nL: bays(M, 2),
				nS: 1,
				w: .28,
				rows: [[.1, .21]],
				glass: A$1(0)
			});
			M.box(-.35, .25, .6, .7, h, h + F, WALL);
			rim(M, h, .07, A$1(1));
			rim(M, h + F, .05, A$1(1));
		}
	},
	{
		id: "twin2",
		floors: 2,
		fit: fit(3),
		build(M) {
			const h = F * 2.1;
			facade(M, {
				zB: h,
				nL: bays(M, 2),
				nS: 1,
				w: .3,
				rows: [[.1, .22], [.1 + F, .22 + F]],
				glass: A$1(0)
			});
			rim(M, h, .06, A$1(1));
			M.box(.55, 0, .45, 1.01, 0, F * .7, A$1(1));
			M.box(.55, 0, .43, .99, F * .7, F * .78, WALL);
		}
	},
	{
		id: "terrace",
		floors: 2,
		fit: fit(2),
		build(M) {
			for (let k = 0; k < 3; k++) {
				const x0 = -1 + k * .62, z = F * (k + 1) * .85;
				M.box((x0 + 1) / 2, 0, (1 - x0) / 2, 1, 0, z, WALL);
				rim(M, z, .05, A$1(1));
			}
		}
	},
	{
		id: "tower3",
		floors: 3,
		fit: fit(2),
		build(M) {
			const h = F * 1.05;
			facade(M, {
				zB: h,
				nL: bays(M, 2),
				nS: 1,
				w: .3,
				rows: [[.1, .22]],
				glass: A$1(0)
			});
			M.box(.15, -.1, .75, .75, h, h + F, WALL);
			M.box(.3, -.2, .45, .45, h + F, h + 2 * F, WALL);
			M.box(.3, -.2, .47, .47, h + 2 * F, h + 2 * F + .04, A$1(0));
			rim(M, h, .06, A$1(1));
			rim(M, h + F, .05, A$1(1));
		}
	}
];
function dutch(gable, floors) {
	return {
		id: `${gable}${floors}`,
		floors,
		fit: fit(gable === "spout" ? 2 : 3),
		build(M) {
			const h = F * floors + .05, rise = .55;
			facade(M, {
				cap: false,
				zB: h,
				nL: bays(M, .8),
				nS: 2,
				w: .62,
				rows: Array.from({ length: floors }, (_, f) => [.06 + f * F, .06 + f * F + F * .62])
			});
			M.loft([
				[-1, -1],
				[1, -1],
				[1, 1],
				[-1, 1]
			], h, [
				[-.97, 0],
				[.97, 0],
				[.97, 0],
				[-.97, 0]
			], h + rise, {
				...ROOF,
				top: false
			});
			for (const sx of [-1, 1]) {
				const x = sx * .99, t = .02 / M.aspect;
				if (M.low) {
					M.loft([
						[x - t, -1],
						[x + t, -1],
						[x + t, 1],
						[x - t, 1]
					], h, gable === "spout" ? [
						[x - t, 0],
						[x + t, 0],
						[x + t, 0],
						[x - t, 0]
					] : [
						[x - t, -.4],
						[x + t, -.4],
						[x + t, .4],
						[x - t, .4]
					], h + rise * 1.05, {
						...WALL,
						top: gable !== "spout"
					});
					continue;
				}
				if (gable === "step") for (let k = 0; k < 4; k++) M.box(x, 0, t, 1 - k * .24, h + k * rise / 4, h + (k + 1) * rise / 4 + .03, WALL);
				else if (gable === "bell") for (let k = 0; k < 6; k++) M.box(x, 0, t, .58 + .38 * Math.cos(k / 5 * Math.PI / 2) - k * .07, h + k * rise / 6, h + (k + 1) * rise / 6 + .03, WALL);
				else if (gable === "neck") {
					M.box(x, 0, t, .95, h, h + rise * .35, WALL);
					M.box(x, 0, t, .4, h + rise * .35, h + rise * 1.08, WALL);
					M.box(x, 0, t * 1.4, .46, h + rise * 1.08, h + rise * 1.15, A$1(1));
				} else M.loft([
					[x - t, -1],
					[x + t, -1],
					[x + t, 1],
					[x - t, 1]
				], h, [
					[x - t, 0],
					[x + t, 0],
					[x + t, 0],
					[x - t, 0]
				], h + rise * 1.1, {
					...WALL,
					top: false
				});
				M.box(x, 0, t * 1.3, .07, h + rise * .55, h + rise * .55 + .05, A$1(1));
			}
		}
	};
}
var NETHERLANDS = [
	2,
	3,
	4,
	5
].flatMap((f) => [
	"step",
	"bell",
	"neck",
	"spout"
].map((g) => dutch(g, f)));
function band(M, z, h, out, o) {
	if (M.low) return;
	for (const y of [-1, 1]) M.box(0, y * (1 + out / 2), 1 + out / M.aspect, out / 2, z, z + h, o);
	for (const x of [-1, 1]) M.box(x * (1 + out / 2 / M.aspect), 0, out / 2 / M.aspect, 1, z, z + h, o);
}
function haussmann(floors, corner, style = "classic") {
	return {
		id: `haus${floors}${style}${corner ? "c" : ""}`,
		floors,
		fit: fit(corner ? .6 : 3, corner ? { minArea: 300 } : {}),
		build(M) {
			const h = F * floors + .12, rise = .36, k = .88;
			const sill = (f) => .42 + f * F, nW = bays(M, 1.8);
			facade(M, {
				cap: false,
				zB: h,
				nL: nW,
				nS: 2,
				w: .46,
				rows: [[.03, .3], ...Array.from({ length: floors - 1 }, (_, f) => [sill(f), sill(f) + .2])]
			});
			band(M, .34, .03, .03, WALL);
			if (style === "classic") {
				band(M, sill(0) - .025, .02, .05, A$1(1));
				band(M, sill(floors - 2) - .025, .02, .05, A$1(1));
			}
			if (style === "balcony") for (let f = 0; f < floors - 1; f++) band(M, sill(f) - .022, .016, .04, A$1(1));
			if (style === "plain") band(M, .42 + F - .1, .03, .02, WALL);
			band(M, h - .03, .045, .05, WALL);
			M.loft([
				[-1, -1],
				[1, -1],
				[1, 1],
				[-1, 1]
			], h + .015, [
				[-.88, -.88],
				[k, -.88],
				[k, k],
				[-.88, k]
			], h + rise, {
				...style === "plain" ? ROOF : A$1(0),
				top: true
			});
			for (let i = 0; i < (M.low ? Math.min(2, nW) : nW); i++) for (const y of M.low ? [-.955] : [-.955, .955]) M.box(-1 + (2 * i + 1) / nW, y, .2 / nW, .04, h + .08, h + .26, WALL);
			for (const x of M.low ? [.1] : [
				-.55,
				.1,
				.65
			]) M.box(x, 0, .04, .1, h + rise, h + rise + .16, ROOF);
			if (corner) {
				const r = .28;
				M.frustum(.8, -.72, r, r, h - F, h + .1, {
					n: 10,
					...WALL
				});
				M.dome(.8, -.72, r, h + .1, .3, {
					n: 10,
					rings: 3,
					...A$1(0)
				});
			}
		}
	};
}
var PARIS = [...[
	4,
	5,
	6,
	7
].flatMap((f) => [
	"classic",
	"balcony",
	"plain"
].map((st) => haussmann(f, false, st))), haussmann(6, true)];
function cairo(floors, extra) {
	return {
		id: `cairo${floors}${extra}`,
		floors,
		fit: fit(extra === "mosque" ? 1 : 3, extra === "mosque" ? { minArea: 160 } : {}),
		build(M) {
			const h = F * floors + .04;
			facade(M, {
				zB: h,
				nL: bays(M, 2),
				nS: 1,
				w: .3,
				rows: Array.from({ length: floors }, (_, f) => [.1 + f * F, .24 + f * F])
			});
			rim(M, h, .1, WALL);
			if (extra === "tanks" && M.low) M.frustum(-.5, .3, .1, .1, h, h + .13, {
				n: 8,
				...A$1(2)
			});
			else if (extra === "tanks") {
				M.frustum(-.5, .3, .1, .1, h, h + .13, {
					n: 8,
					...A$1(2)
				});
				M.frustum(-.15, .3, .1, .1, h, h + .13, {
					n: 8,
					...A$1(2)
				});
				M.dome(.5, -.4, .14, h + .06, .05, {
					n: 8,
					rings: 2,
					...A$1(1)
				});
				M.box(.5, -.4, .02, .03, h, h + .06, A$1(1));
			}
			if (extra === "plain" && !M.low) {
				M.box(-.3, 0, .5, .02, h + .12, h + .14, A$1(2));
				for (let k = 0; k < 3; k++) M.box(-.6 + k * .3, 0, .06, .03, h + .04, h + .12, [
					A$1(0),
					A$1(1),
					A$1(2)
				][k]);
			}
			if (extra === "rebar" && M.low) for (const [x, y] of [[-.8, -.8], [.8, .8]]) M.box(x, y, .015, .015, h, h + .25, A$1(2));
			else if (extra === "rebar") {
				for (const [x, y] of [
					[-.8, -.8],
					[.8, -.8],
					[-.8, .8],
					[.8, .8]
				]) M.box(x, y, .015, .015, h, h + .25, A$1(2));
				M.frustum(.3, .3, .1, .1, h, h + .13, {
					n: 8,
					...A$1(2)
				});
			}
			if (extra === "mosque") {
				const r = .55;
				M.frustum(0, 0, r, r, h, h + .06, {
					n: 12,
					...WALL
				});
				M.dome(0, 0, r, h + .06, .5, {
					n: 12,
					rings: 4,
					...A$1(0)
				});
				M.frustum(.85, .75, .1, .08, h, h + 1.2, {
					n: 8,
					...A$1(1)
				});
				M.dome(.85, .75, .09, h + 1.2, .14, {
					n: 8,
					rings: 2,
					...A$1(0)
				});
			}
		}
	};
}
var NATION_MODELS = {
	greece: GREECE,
	netherlands: NETHERLANDS,
	paris: PARIS,
	egypt: [
		...[
			2,
			3,
			4,
			5,
			6,
			7
		].flatMap((f) => [
			"tanks",
			"rebar",
			"plain"
		].map((x) => cairo(f, x))),
		cairo(3, "mosque"),
		cairo(4, "mosque")
	]
};
var NATION_CELLS = {
	greece: {
		halfM: 5.5,
		depthM: 6,
		maxH: 30,
		floors: [1, 3]
	},
	netherlands: {
		halfM: 3.6,
		depthM: 8,
		maxH: 30,
		floors: [2, 5]
	},
	paris: {
		halfM: 13,
		depthM: 9,
		maxH: 60,
		gap: .985,
		floors: [4, 7]
	},
	egypt: {
		halfM: 7,
		depthM: 7,
		maxH: 45,
		floors: [2, 7]
	}
};
// dist/web/modes/nations/parts.mjs
var parts_exports = /* @__PURE__ */ __exportAll({
	NATION_LIMITS: () => NATION_LIMITS,
	building: () => building
});
for (const [k, list] of Object.entries(NATION_MODELS)) registerBuildingModels(k, list);
var NATION_LIMITS = {
	minAreaM2: 40,
	phoneMinAreaM2: 120,
	minHalfM: 3
};
var A = (slot) => ({
	look: "accent",
	slot
});
var top = (M) => M.Hn - .3 / M.s;
var NATIONS = {
	greece: {
		pick(r, c, phone) {
			if (c.H - c.minH > 30) return null;
			if (r < .04 && c.A >= 120 && c.A <= 3e3) return "church";
			if (r < .07 && c.A >= 60) return "bell";
			if (r < .32 && c.H - c.minH < 16) return "cubes";
			return null;
		},
		build: {
			church(M) {
				const z = top(M), r = .62;
				M.frustum(0, 0, r, r, z, z + .28, {
					n: 10,
					...A(1)
				});
				M.dome(0, 0, r, z + .28, r * 1.05, {
					n: 10,
					rings: 4,
					...A(0)
				});
				M.box(0, 0, .03, .03, z + .28 + r * 1.05, z + .28 + r * 1.05 + .32, A(1));
				M.box(0, 0, .12, .03, z + .28 + r * 1.05 + .2, z + .28 + r * 1.05 + .25, A(1));
			},
			bell(M) {
				const z = top(M), x = .6, y = 0;
				M.box(x, y, .16, .3, z, z + .9, A(1));
				M.box(x, y, .1, .2, z + .45, z + .7, A(0));
				M.dome(x, y, .22, z + .9, .28, {
					n: 8,
					rings: 3,
					...A(0)
				});
			},
			cubes(M, c, phone) {
				const z = top(M), f = 3.1 / M.s, sx = M.rand(1) < .5 ? -1 : 1;
				M.box(sx * .28, -.12, .62, .6, z, z + f, { look: "wall" });
				if (M.rand(2) < .45) M.box(-sx * .3, .3, .45, .45, z + f, z + 2 * f, { look: "wall" });
				if (phone) return;
				if (M.rand(3) < .35) M.box(-sx * .55, -.4, .3, .3, z, z + .45 * f, A(0));
				for (const [x, y, hx, hy] of [
					[
						0,
						-.97,
						1,
						.03
					],
					[
						0,
						.97,
						1,
						.03
					],
					[
						-.97,
						0,
						.03,
						1
					],
					[
						.97,
						0,
						.03,
						1
					]
				]) M.box(x, y, hx, hy, z, z + .32 / M.s * 2, A(1));
			}
		}
	},
	netherlands: {
		pick(r, c, phone) {
			const h = c.H - c.minH;
			if (r < .006 && c.A >= 120 && h < 20) return "windmill";
			if (r < .016 && c.A >= 200 && h < 30) return "spire";
			if (h < 24 && c.A < 900) return "canal";
			return null;
		},
		build: {
			canal(M, c, phone) {
				const z = top(M), rise = Math.min(1.6, 5.5 / M.s), tile = M.rand(5) < .35 ? 2 : 0;
				M.loft([
					[-1, -1],
					[1, -1],
					[1, 1],
					[-1, 1]
				], z, [
					[-.96, 0],
					[.96, 0],
					[.96, 0],
					[-.96, 0]
				], z + rise, {
					...A(tile),
					top: false
				});
				const kind = phone ? 3 : Math.floor(M.rand(6) * 4), w = .97, t = .04;
				if (kind === 0) for (let k = 0; k < 4; k++) M.box(w, 0, t, 1 - k * .24, z + k * rise / 4, z + (k + 1) * rise / 4 + .02, { look: "wall" });
				else if (kind === 1) for (let k = 0; k < 6; k++) M.box(w, 0, t, .55 + .4 * Math.cos(k / 5 * Math.PI / 2) - k * .06, z + k * rise / 6, z + (k + 1) * rise / 6 + .02, { look: "wall" });
				else if (kind === 2) {
					M.box(w, 0, t, .95, z, z + rise * .35, { look: "wall" });
					M.box(w, 0, t, .4, z + rise * .35, z + rise * 1.05, { look: "wall" });
					M.box(w, 0, .05, .46, z + rise * 1.05, z + rise * 1.12, A(1));
				} else M.loft([
					[.9299999999999999, -1],
					[1.01, -1],
					[1.01, 1],
					[.9299999999999999, 1]
				], z, [
					[.9299999999999999, 0],
					[1.01, 0],
					[1.01, 0],
					[.9299999999999999, 0]
				], z + rise * 1.08, {
					look: "wall",
					top: false
				});
				if (!phone) M.box(.98, 0, t, .08, z + rise * .55, z + rise * .55 + .5 / M.s, A(1));
			},
			windmill(M) {
				const z = top(M), x = 0, H = 4.2;
				M.frustum(x, 0, .55, .38, z, z + H, {
					n: 8,
					...A(0)
				});
				M.frustum(x, 0, .42, 0, z + H, z + H + .55, {
					n: 8,
					...A(2)
				});
				const fz = z + H * .85, fx = .5;
				M.box(fx, 0, .03, .05, fz - 2.1, fz + 2.1, A(1));
				M.box(fx, 0, .03, .98, fz - .09, fz + .09, A(1));
			},
			spire(M) {
				const z = top(M);
				M.box(.5, 0, .2, .2, z, z + 1.6, { look: "wall" });
				M.frustum(.5, 0, .22, 0, z + 1.6, z + 3.6, {
					n: 8,
					...A(0)
				});
			}
		}
	},
	paris: {
		pick(r, c, phone) {
			const h = c.H - c.minH;
			if (r < .0015 && c.A >= 1500 && h < 25) return "eiffel";
			if (r < .012 && c.A >= 400 && h < 35) return "dome";
			if (h >= 8 && h < 45) return "mansard";
			return null;
		},
		build: {
			mansard(M, c, phone) {
				const z = top(M), f = 3.2 / M.s, rise = Math.min(1.2, 4.6 / M.s), k = .84;
				if (!phone) {
					for (const zb of [z - (M.Hn > 4 * f ? M.Hn - 2 * f : 1.5 * f), z - f]) if (zb > .2) for (const [x, y, hx, hy] of [
						[
							0,
							-1,
							1,
							.025
						],
						[
							0,
							1,
							1,
							.025
						],
						[
							-1,
							0,
							.025,
							1
						],
						[
							1,
							0,
							.025,
							1
						]
					]) M.box(x, y, hx, hy, zb, zb + .12 / M.s * 3, A(1));
				}
				M.loft([
					[-1, -1],
					[1, -1],
					[1, 1],
					[-1, 1]
				], z, [
					[-.84, -.84],
					[k, -.84],
					[k, k],
					[-.84, k]
				], z + rise, {
					...A(0),
					top: true
				});
				const n = phone ? 2 : Math.max(2, Math.min(7, Math.round(M.half[0] / 4.2)));
				for (let i = 0; i < n; i++) {
					const x = -.8 + 1.6 * (i + .5) / n;
					for (const y of [-.9, .9]) M.box(x, y, Math.min(.06, .5 / n), .07, z + rise * .2, z + rise * .75, { look: "wall" });
				}
				for (let i = 0; i < (phone ? 1 : 3); i++) if (M.rand(20 + i) < .7) M.box(-.6 + i * .6, 0, .05, .14, z + rise, z + rise + 1.1 / M.s * 2, A(2));
			},
			dome(M) {
				const z = top(M);
				M.frustum(0, 0, .6, .6, z, z + .5, {
					n: 12,
					look: "wall"
				});
				M.dome(0, 0, .6, z + .5, .7, {
					n: 12,
					rings: 4,
					...A(0)
				});
				M.frustum(0, 0, .1, .02, z + 1.2, z + 1.6, {
					n: 6,
					...A(1)
				});
			},
			eiffel(M) {
				const z = top(M), c = {
					n: 4,
					rot: Math.PI / 4,
					...A(1)
				};
				M.frustum(0, 0, .95, .45, z, z + 2.2, c);
				M.box(0, 0, .5, .5, z + 2.2, z + 2.35, A(1));
				M.frustum(0, 0, .4, .18, z + 2.35, z + 4.6, c);
				M.box(0, 0, .22, .22, z + 4.6, z + 4.72, A(1));
				M.frustum(0, 0, .16, .03, z + 4.72, z + 8.4, c);
			}
		}
	},
	egypt: {
		pick(r, c, phone) {
			const h = c.H - c.minH;
			if (r < .002 && c.A >= 1500 && h < 20) return "pyramid";
			if (r < .016 && c.A >= 250 && h < 30) return "mosque";
			if (h < 40 && (!phone || r < .5)) return "rooftop";
			return null;
		},
		build: {
			rooftop(M, c, phone) {
				const z = top(M), u = 1 / M.s;
				for (const [x, y, hx, hy] of [
					[
						0,
						-.98,
						1,
						.02
					],
					[
						0,
						.98,
						1,
						.02
					],
					[
						-.98,
						0,
						.02,
						1
					],
					[
						.98,
						0,
						.02,
						1
					]
				]) M.box(x, y, hx, hy, z, z + .9 * u, { look: "wall" });
				const nT = phone ? 1 : 1 + Math.floor(M.rand(30) * 3);
				for (let i = 0; i < nT; i++) {
					const x = -.6 + M.rand(31 + i) * 1.2, y = -.5 + M.rand(35 + i);
					M.frustum(x, y, .7 * u, .7 * u, z, z + 1.3 * u, {
						n: 8,
						...A(1)
					});
				}
				if (phone) return;
				if (M.rand(40) < .55) {
					const x = .5 - M.rand(41), y = -.6;
					M.box(x, y, .3 * u, .3 * u, z, z + .9 * u, A(1));
					M.dome(x, y, .9 * u, z + .9 * u, .35 * u, {
						n: 8,
						rings: 2,
						...A(2)
					});
				}
				if (M.rand(42) < .4) for (const [x, y] of [
					[-.85, -.85],
					[.85, -.85],
					[-.85, .85],
					[.85, .85]
				]) M.box(x, y, .08 * u, .08 * u, z, z + 2.2 * u, A(1));
				if (M.rand(43) < .2) M.frustum(.55, .5, 1.3 * u, .9 * u, z, z + 3.2 * u, {
					n: 8,
					look: "wall"
				});
				if (M.rand(44) < .3) M.box(-.35, .35, .45, .35, z + 2.4 * u, z + 2.55 * u, A(2));
			},
			mosque(M) {
				const z = top(M), r = .55;
				M.frustum(0, 0, r, r, z, z + .3, {
					n: 12,
					look: "wall"
				});
				M.dome(0, 0, r, z + .3, r * .95, {
					n: 12,
					rings: 4,
					...A(0)
				});
				const x = .78, y = .7;
				M.frustum(x, y, .13, .1, z, z + 3.2, {
					n: 8,
					...A(2)
				});
				M.frustum(x, y, .16, .16, z + 2.4, z + 2.55, {
					n: 8,
					...A(2)
				});
				M.dome(x, y, .1, z + 3.2, .2, {
					n: 8,
					rings: 2,
					...A(0)
				});
			},
			pyramid(M) {
				const z = top(M);
				M.frustum(0, 0, .97, 0, z, z + 1.9, {
					n: 4,
					rot: Math.PI / 4,
					look: "wall"
				});
			}
		}
	}
};
var NO_AO = 8;
var MX = (lng) => lng / 360 + .5;
var MY = (lat) => .5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
function keeps(tb, R) {
	if (tb._natKeep && tb._natKeepOf === R.keep) return tb._natKeep;
	const E = tb.E || 4096, out = [];
	for (const [lng, lat, rM] of R.keep || []) {
		const x = (MX(lng) - tb.ox) / tb.unit, y = (MY(lat) - tb.oy) / tb.unit, r = rM / tb.mPerUnit;
		if (x > -r - E && x < 2 * E + r && y > -r - E && y < 2 * E + r) out.push([
			x,
			y,
			r
		]);
	}
	tb._natKeep = out;
	tb._natKeepOf = R.keep;
	return out;
}
function modelBuilding(tb, ctx, unit) {
	const R = tb.P.race, list = R && modelList(R.kind), C = R && NATION_CELLS[R.kind];
	if (!list?.length || !C) return false;
	if (ctx.clipped || ctx.th || ctx.A < NATION_LIMITS.minAreaM2 || ctx.H - ctx.minH > C.maxH) return false;
	if (keeps(tb, R).some(([x, y, r]) => pointInPolygon(x, y, ctx.outer, ctx.holes) || edgeDistance(x, y, [ctx.outer]) <= r)) return false;
	const rect = fitRect(ctx.outer, ctx.holes), mpu = tb.mPerUnit;
	if (!rect || rect.hy * mpu < NATION_LIMITS.minHalfM) return false;
	const u = tb.unit, T = raceTemplates(R), recs = tb.models || (tb.models = []), b = tb.W.b, Hq = Math.min(65535, Math.round(ctx.H * 10));
	tb.modelTops = T.tops;
	const cs = tb.opts?.phone ? 1.7 : 1;
	const nx = Math.max(1, Math.min(8, Math.round(rect.hx * mpu / (C.halfM * cs)))), ny = Math.max(1, Math.min(3, Math.round(rect.hy * mpu / (C.depthM * cs)))), vx = -rect.uy, vy = rect.ux, gap = C.gap ?? .9;
	let built = 0;
	for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
		const seed = (ctx.seed ^ Math.imul(i + 1, 73856093) ^ Math.imul(j + 1, 19349663)) >>> 0;
		const ox = (-1 + (2 * i + 1) / nx) * rect.hx, oy = (-1 + (2 * j + 1) / ny) * rect.hy;
		const cell = {
			cx: rect.cx + rect.ux * ox + vx * oy,
			cy: rect.cy + rect.uy * ox + vy * oy,
			hx: rect.hx / nx * gap,
			hy: rect.hy / ny * gap,
			ux: rect.ux,
			uy: rect.uy
		};
		if (cell.hy > cell.hx) Object.assign(cell, {
			hx: cell.hy,
			hy: cell.hx,
			ux: vx,
			uy: vy
		});
		const area = 4 * cell.hx * cell.hy * mpu * mpu, aspect = cell.hx / cell.hy;
		const [f0, f1] = C.floors || [1, 9], want = Math.max(f0, Math.min(f1, Math.round((ctx.H - ctx.minH) / 3.2 + (unit(seed, 612) - .5) * 2.2)));
		const near = Math.min(...list.map((m) => Math.abs((m.floors ?? want) - want)));
		const model = pickModel(list.filter((m) => Math.abs((m.floors ?? want) - want) === near), {
			area,
			aspect,
			tall: false,
			r: unit(seed, 611)
		});
		if (!model) continue;
		const t = templateIndex(list.indexOf(model), aspect), s = 10;
		recs.push([
			t,
			cell.cx * u,
			cell.cy * u,
			ctx.minH,
			cell.ux,
			cell.uy,
			cell.hx * mpu,
			cell.hy * mpu,
			s,
			ctx.mat,
			ctx.roofSlot,
			Hq & 255,
			Hq >>> 8,
			seed & 255,
			seed >>> 8 & 255,
			b[2],
			b[3] | NO_AO
		]);
		const top = ctx.minH + T.tops[t] * s, c = (a, d) => [(cell.cx + cell.ux * cell.hx * a + vx * cell.hy * d) * u, (cell.cy + cell.uy * cell.hx * a + vy * cell.hy * d) * u];
		for (const [a, d] of [[-1, -1], [1, 1]]) {
			const p = c(a, d);
			tb.extend(ctx.chunk, p[0], p[1], p[0], p[1], top);
		}
		built++;
	}
	return built > 0;
}
function building(tb, ctx, unit) {
	if (modelBuilding(tb, ctx, unit)) return true;
	const P = tb.P.nation, N = P && NATIONS[P.kind];
	if (!N) return false;
	const phone = !!tb.opts?.phone;
	if (ctx.clipped || ctx.th || ctx.A < (phone ? NATION_LIMITS.phoneMinAreaM2 : NATION_LIMITS.minAreaM2)) return false;
	const kind = N.pick(unit(ctx.seed, 610), ctx, phone);
	if (!kind) return false;
	const rect = fitRect(ctx.outer, ctx.holes);
	if (!rect || rect.hy * tb.mPerUnit < NATION_LIMITS.minHalfM) return false;
	const W = tb.W, keepM = W.m.slice(), keepB3 = W.b[3];
	tb.wallsOf(ctx, ctx.outer, ctx.minH, ctx.H, true);
	for (const h of ctx.holes) tb.wallsOf(ctx, h, ctx.minH, ctx.H, false);
	tb.flatRoof(ctx, ctx.outer, ctx.holes, ctx.H, true);
	W.m = keepM.slice();
	W.b[3] = keepB3;
	N.build[kind](modelBuilder(tb, ctx, unit, rect), ctx, phone);
	W.m = keepM;
	W.b[3] = keepB3;
	W.kind = KIND.WALL;
	W.w = [
		0,
		0,
		0,
		0
	];
	return true;
}
registerCityPart("nation", { building });
// dist/web/modes/starcraft/life_units.mjs
var life_units_exports = /* @__PURE__ */ __exportAll({
	LifeUnits: () => LifeUnits,
	TINY_PX: () => TINY_PX,
	default: () => LifeUnits
});
var VERT = 12;
var INST = 8;
var VS$1 = `#version 300 es
in vec3 a_p;in vec3 a_n;in vec3 a_c;in float a_leg;in vec2 a_pivot;
in vec4 i_a;in vec4 i_b;
uniform mat4 u_matrix;uniform float u_mu,u_time,u_fly;uniform vec3 u_line;
out vec3 v_n;flat out vec3 v_c;
void main(){
  float s=i_a.w;if(s<=.002){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 p=a_p,n=a_n;float go=i_b.x,ph=u_time*6.2832*1.8+i_b.y*6.2832;
  if(abs(a_leg)>.5&&go>.5){float a=.5*sin(ph)*a_leg,c=cos(a),sn=sin(a);vec2 d=vec2(p.x-a_pivot.x,p.z-a_pivot.y);p.x=a_pivot.x+c*d.x-sn*d.y;p.z=a_pivot.y+sn*d.x+c*d.y;n=vec3(c*n.x-sn*n.z,n.y,sn*n.x+c*n.z);}
  p.z+=go*.03*abs(sin(ph));if(u_fly>0.)p.z+=u_fly+.05*sin(u_time*2.+i_b.y*6.2832);
  p*=s;float c=cos(i_a.z),sn=sin(i_a.z);p.xy=vec2(p.x*c-p.y*sn,p.x*sn+p.y*c);n=vec3(n.x*c-n.y*sn,n.x*sn+n.y*c,n.z);
  gl_Position=u_matrix*vec4((i_a.xy+p.xy)*u_mu,p.z*u_mu,1.);
  v_n=n;v_c=a_c.r<0.?u_line:a_c;
}`;
var FS$1 = `#version 300 es
precision highp float;in vec3 v_n;flat in vec3 v_c;uniform vec3 u_light;uniform vec2 u_lit;out vec4 o;
void main(){float l=length(v_n),d=l>1e-6?max(dot(v_n/l,u_light),0.):0.;o=vec4(clamp(v_c*(u_lit.x+u_lit.y*(.35+.65*d)),0.,1.),1.);}`;
var TINY_PX = {
	person: 7,
	car: 15
};
var BOX = "#box";
function boxTriangles(shape, top, low, out) {
	const x = shape.len / 2 * .85, y = .38, z = 1.05, zm = z * .45;
	const f = (a, b, c, d, n, rgb) => {
		for (const p of [
			a,
			b,
			c,
			a,
			c,
			d
		]) out.push(...p, ...n, ...rgb, 0, 0, 0);
	};
	for (const [z0, z1, rgb] of [[
		0,
		zm,
		low
	], [
		zm,
		z,
		top
	]]) {
		f([
			-x,
			-.38,
			z0
		], [
			x,
			-.38,
			z0
		], [
			x,
			-.38,
			z1
		], [
			-x,
			-.38,
			z1
		], [
			0,
			-1,
			0
		], rgb);
		f([
			x,
			y,
			z0
		], [
			-x,
			y,
			z0
		], [
			-x,
			y,
			z1
		], [
			x,
			y,
			z1
		], [
			0,
			1,
			0
		], rgb);
		f([
			x,
			-.38,
			z0
		], [
			x,
			y,
			z0
		], [
			x,
			y,
			z1
		], [
			x,
			-.38,
			z1
		], [
			1,
			0,
			0
		], rgb);
		f([
			-x,
			y,
			z0
		], [
			-x,
			-.38,
			z0
		], [
			-x,
			-.38,
			z1
		], [
			-x,
			y,
			z1
		], [
			-1,
			0,
			0
		], rgb);
	}
	f([
		-x,
		-.38,
		z
	], [
		x,
		-.38,
		z
	], [
		x,
		y,
		z
	], [
		-x,
		y,
		z
	], [
		0,
		0,
		1
	], top);
}
var LifeUnits = class {
	init(gl) {
		if (this.p) return;
		this.p = compile(gl, VS$1, FS$1);
		this.attr = Object.fromEntries([
			"a_p",
			"a_n",
			"a_c",
			"a_leg",
			"a_pivot",
			"i_a",
			"i_b"
		].map((n) => [n, gl.getAttribLocation(this.p, n)]));
		this.uni = Object.fromEntries([
			"u_matrix",
			"u_mu",
			"u_time",
			"u_fly",
			"u_line",
			"u_light",
			"u_lit"
		].map((n) => [n, gl.getUniformLocation(this.p, n)]));
		this.meshes = /* @__PURE__ */ new Map();
		this.ib = gl.createBuffer();
		this.cap = 0;
		this.lists = /* @__PURE__ */ new Map();
	}
	mesh(gl, key) {
		let m = this.meshes.get(key);
		if (m) return m;
		const box = key.endsWith(BOX), shape = UNIT_SHAPES[box ? key.slice(0, -BOX.length) : key], pal = shape.palette.map(hexRGB), data = [];
		if (box) boxTriangles(shape, pal[0], pal[1] || pal[0], data);
		else for (const t of shapeTriangles(shape)) data.push(...t.p, ...t.n, ...t.color === "line" ? [
			-1,
			-1,
			-1
		] : pal[t.color], t.leg, ...t.pivot);
		const f = new Float32Array(data), b = gl.createBuffer(), va = gl.createVertexArray(), A = this.attr;
		gl.bindBuffer(gl.ARRAY_BUFFER, b);
		gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW);
		gl.bindVertexArray(va);
		gl.bindBuffer(gl.ARRAY_BUFFER, b);
		for (const [loc, size, off] of [
			[
				A.a_p,
				3,
				0
			],
			[
				A.a_n,
				3,
				3
			],
			[
				A.a_c,
				3,
				6
			],
			[
				A.a_leg,
				1,
				9
			],
			[
				A.a_pivot,
				2,
				10
			]
		]) if (loc >= 0) {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, size, gl.FLOAT, false, VERT * 4, off * 4);
		}
		gl.bindVertexArray(null);
		m = {
			b,
			va,
			n: f.length / VERT
		};
		this.meshes.set(key, m);
		return m;
	}
	push(key, x, y, yaw, s, go, seed) {
		if (!UNIT_SHAPES[key.endsWith(BOX) ? key.slice(0, -BOX.length) : key]) return;
		let l = this.lists.get(key);
		if (!l) this.lists.set(key, l = {
			inst: new Float32Array(INST * 64),
			n: 0
		});
		if ((l.n + 1) * INST > l.inst.length) {
			const g = new Float32Array(l.inst.length * 2);
			g.set(l.inst);
			l.inst = g;
		}
		l.inst.set([
			x,
			y,
			yaw,
			s,
			go,
			seed,
			0,
			0
		], l.n++ * INST);
	}
	draw(gl, MT, mu, { people, peopleN = 0, cars, carsN = 0, carList = null, units: U, personH = 1.7, carLenM = 4.3, mpp = 0, now = 0, light = [
		-.5,
		.5,
		.7
	], lit = [.64, .36], line = [
		.5,
		.5,
		.5
	] }) {
		this.init(gl);
		for (const l of this.lists.values()) l.n = 0;
		const P = U.people || [], C = U.cars || [];
		if (P.length) for (let i = 0; i < peopleN; i++) {
			const o = i * 14, k = P[Math.abs(Math.round(people[o + 10] * 7 + people[o + 6] * 3)) % P.length];
			if (!UNIT_SHAPES[k]) continue;
			const s = people[o + 7] * personH * (U.personScale ?? 1) / 1.25;
			const d = people[o + 11] || 1;
			this.push(mpp && s * 1.25 / mpp < TINY_PX.person ? k + BOX : k, people[o], people[o + 1], Math.atan2(people[o + 5] * d, people[o + 4] * d), s, people[o + 3], i * .618 % 1);
		}
		if (C.length) for (let i = 0; i < carsN; i++) {
			const o = i * 10, seed = carList?.[i]?.seed ?? i * .618 % 1, k = C[Math.min(C.length - 1, Math.floor(seed * C.length))], sh = UNIT_SHAPES[k];
			if (!sh) continue;
			const s = cars[o + 7] * carLenM * (U.carScale ?? 1) / sh.len;
			this.push(mpp && s * sh.len / mpp < TINY_PX.car ? k + BOX : k, cars[o], cars[o + 1], cars[o + 2], s, 1, i * .618 % 1);
		}
		const runs = [...this.lists].filter(([, l]) => l.n);
		if (!runs.length) return 0;
		const Uu = this.uni;
		gl.useProgram(this.p);
		gl.uniformMatrix4fv(Uu.u_matrix, false, MT);
		gl.uniform1f(Uu.u_mu, mu);
		gl.uniform1f(Uu.u_time, now / 1e3);
		gl.uniform3fv(Uu.u_line, line);
		gl.uniform3fv(Uu.u_light, light);
		gl.uniform2fv(Uu.u_lit, lit);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		const total = runs.reduce((a, [, l]) => a + l.n, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
		if (this.cap < total * INST) {
			this.cap = Math.max(total * INST, INST * 256) * 2;
			gl.bufferData(gl.ARRAY_BUFFER, this.cap * 4, gl.DYNAMIC_DRAW);
		}
		let off = 0, drawn = 0;
		for (const [key, l] of runs) {
			gl.bufferSubData(gl.ARRAY_BUFFER, off * 4, l.inst, 0, l.n * INST);
			const m = this.mesh(gl, key);
			gl.bindVertexArray(m.va);
			gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
			for (const [n, k] of [["i_a", 0], ["i_b", 4]]) {
				const loc = this.attr[n];
				if (loc >= 0) {
					gl.enableVertexAttribArray(loc);
					gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, INST * 4, (off + k) * 4);
					gl.vertexAttribDivisor(loc, 1);
				}
			}
			gl.uniform1f(Uu.u_fly, UNIT_SHAPES[key.endsWith(BOX) ? key.slice(0, -BOX.length) : key].fly ? .9 : 0);
			gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, l.n);
			drawn += l.n;
			off += l.n * INST;
			for (const n of ["i_a", "i_b"]) {
				const loc = this.attr[n];
				if (loc >= 0) gl.vertexAttribDivisor(loc, 0);
			}
		}
		gl.bindVertexArray(null);
		gl.enable(gl.BLEND);
		return drawn;
	}
	dispose(gl) {
		if (!this.p) return;
		for (const m of this.meshes.values()) {
			gl.deleteBuffer(m.b);
			gl.deleteVertexArray(m.va);
		}
		this.meshes.clear();
		gl.deleteBuffer(this.ib);
		gl.deleteProgram(this.p);
		this.p = null;
	}
};
// dist/web/modes/starcraft/sky_units.mjs
var sky_units_exports = /* @__PURE__ */ __exportAll({
	SKY_BIG_PX: () => 170,
	SKY_MIN_PX: () => 26,
	SKY_SCALE: () => SKY_SCALE,
	SkyUnits: () => SkyUnits,
	default: () => SkyUnits,
	skyWidth: () => skyWidth
});
var SKY_SCALE = {
	battlecruiser: 1.5,
	scienceVessel: 1.7,
	valkyrie: 1.15,
	carrier: 1.5,
	arbiter: 1.2
};
function skyWidth(key, sizeM, pxPerM) {
	const base = Math.max(sizeM * pxPerM, 26);
	return Math.max(base, Math.min(base * (SKY_SCALE[key] ?? 1), 170 / UNIT_SHAPES[key].len));
}
var SkyUnits = class SkyUnits {
	constructor({ random = Math.random } = {}) {
		this.flights = [];
		this.next = 0;
		this.seq = 0;
		this.random = random;
		this.r = new UnitConvoy();
	}
	spawn(now, sky, view, mpm) {
		const keys = (sky.units || []).filter((k) => UNIT_SHAPES[k]);
		if (!keys.length) return;
		const R = this.random, cx = (view[0] + view[2]) / 2, cy = (view[1] + view[3]) / 2, rad = Math.hypot(view[2] - view[0], view[3] - view[1]) * .75;
		const a = R() * 2 * Math.PI, sx = cx + Math.cos(a) * rad, sy = cy + Math.sin(a) * rad;
		const tx = cx + (R() - .5) * rad * .6, ty = cy + (R() - .5) * rad * .6, dx = tx - sx, dy = ty - sy, d = Math.hypot(dx, dy) || 1;
		const speed = (sky.speedMps ?? 45) * (.75 + R() * .5) * mpm, len = rad * 2.2;
		this.flights.push({
			key: keys[Math.floor(R() * keys.length)],
			x: sx,
			y: sy,
			fx: dx / d,
			fy: dy / d,
			v: speed,
			t0: now,
			dur: len / speed,
			alt: (sky.altM ?? 90) * (.8 + R() * .5),
			id: ++this.seq
		});
	}
	frame(gl, M, ox, oy, { sky, now, view, mpm, unit, dark = false }) {
		const t = now / 1e3;
		this.flights = this.flights.filter((f) => t - f.t0 < f.dur && sky.units.includes(f.key));
		if (!this.next) this.next = t + (sky.firstS ?? 3);
		if (t >= this.next) {
			if (this.flights.length < (sky.maxN ?? 3)) this.spawn(t, sky, view, mpm);
			this.next = t + (sky.everyS ?? 12) * (.5 + this.random());
		}
		if (!this.flights.length) {
			SkyUnits.last = {
				n: 0,
				at: []
			};
			return 0;
		}
		this.r.init(gl);
		this.r.begin(ox, oy);
		for (const f of this.flights) {
			const s = (t - f.t0) * f.v, x = f.x + f.fx * s, y = f.y + f.fy * s, shape = UNIT_SHAPES[f.key];
			const W = skyWidth(f.key, sky.sizeM ?? 28, mpm / unit), L = W * shape.len;
			const ox2 = x - f.fx * L / 2 * unit, oy2 = y - f.fy * L / 2 * unit;
			this.r.unit([
				ox2,
				oy2,
				f.alt * mpm,
				f.fx,
				f.fy,
				0,
				-f.fy,
				f.fx,
				0,
				0,
				0,
				1
			], L, W, f.key, [
				.5,
				.5,
				.5
			], true, "sky" + f.id);
		}
		const keep = UnitConvoy.last;
		this.r.draw(gl, M, ox, oy, {
			unit,
			dark,
			time: t
		});
		UnitConvoy.last = keep;
		SkyUnits.last = {
			n: this.flights.length,
			at: this.flights.map((f) => [
				f.key,
				f.x + f.fx * (t - f.t0) * f.v,
				f.y + f.fy * (t - f.t0) * f.v
			])
		};
		return this.flights.length;
	}
	dispose(gl) {
		this.r.dispose(gl);
		this.flights = [];
		this.next = 0;
		SkyUnits.last = null;
	}
};
SkyUnits.last = null;
// dist/web/city/roof_label_gl.mjs
var SHEET_W = 1024;
var SHEET_H = 4096;
var SHEET_MAX = 8192;
var FLOATS = 8;
var BOARD_H = 256;
var AHEAD = 12;
var Shelves = class {
	constructor(width, height) {
		this.width = width;
		this.height = height;
		this.rows = [];
	}
	place(key, width, height, used = 0) {
		if (width > this.width) return null;
		const endOf = ({ slots }) => {
			const last = slots.at(-1);
			return last ? last.x + last.width : 0;
		};
		let row = this.rows.find((one) => fits(one, height) && endOf(one) + width <= this.width);
		if (!row) {
			const end = this.rows.at(-1), y = end ? end.y + end.height : 0;
			if (y + height > this.height) return null;
			this.rows.push(row = {
				y,
				height,
				slots: []
			});
		}
		const slot = {
			key,
			x: endOf(row),
			y: row.y,
			width,
			height,
			used
		};
		row.slots.push(slot);
		return slot;
	}
	replace(key, width, height, now, gone) {
		if (width > this.width) return null;
		for (const near of [true, false]) {
			let best = null;
			for (const row of this.rows) {
				if (near ? !fits(row, height) : row.height < height) continue;
				const { slots } = row;
				for (let from = 0; from <= slots.length; from++) {
					const before = slots[from - 1], x = before ? before.x + before.width : 0;
					for (let to = from, used = -1; to <= slots.length; to++) {
						if ((slots[to]?.x ?? this.width) - x >= width) {
							if (!best || used < best.used) best = {
								row,
								from,
								to,
								x,
								used
							};
							break;
						}
						const next = slots[to];
						if (!next || next.used >= now) break;
						used = Math.max(used, next.used);
					}
				}
			}
			if (!best) continue;
			const slot = {
				key,
				x: best.x,
				y: best.row.y,
				width,
				height,
				used: now
			};
			for (const old of best.row.slots.splice(best.from, best.to - best.from, slot)) gone(old.key);
			return slot;
		}
		return null;
	}
};
var fits = (row, height) => row.height >= height && row.height <= height * 1.25;
var VS = `#version 300 es
layout(location=0) in vec4 a_at; layout(location=1) in vec4 a_cell;   // 화면 자리 · 배율 · 진하기 / 텍스처 칸
uniform vec2 u_screen, u_sheet; out vec2 v_uv; out float v_alpha;
void main(){ vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * a_cell.zw; v_uv = (a_cell.xy + at) / u_sheet; v_alpha = a_at.w; vec2 p = (a_at.xy + at * a_at.z) / u_screen * 2. - 1.; gl_Position = vec4(p.x, -p.y, 0., 1.); }`;
var FS = `#version 300 es
precision mediump float; precision highp sampler2D;
uniform sampler2D u_tex; in highp vec2 v_uv; in float v_alpha; out vec4 o;
void main(){ o = texture(u_tex, v_uv) * v_alpha; }`;
var RoofLabelGL = class {
	constructor(gl) {
		this.gl = gl;
		this.broken = false;
		this.pen = null;
		this.waiting = [];
		this.data = /* @__PURE__ */ new Float32Array(0);
		this.style = "";
		this.last = [];
		this.now = 0;
		this.slots = /* @__PURE__ */ new Map();
		this.shelves = new Shelves(SHEET_W, SHEET_H);
		this.program = null;
		this.vao = null;
		this.buffer = null;
		this.texture = null;
		this.screenAt = null;
		this.sheetAt = null;
		gl.canvas.addEventListener("webglcontextlost", () => {
			this.program = null;
			this.vao = null;
			this.buffer = null;
			this.texture = null;
			this.slots.clear();
		});
	}
	draw(sprites, style) {
		if (style !== this.style) {
			this.style = style;
			this.reset();
		}
		this.last = sprites;
		this.redraw();
	}
	redraw() {
		const { gl, last } = this;
		if (!last.length || this.broken || gl.isContextLost() || !this.ready()) return;
		const program = gl.getParameter(gl.CURRENT_PROGRAM), vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING), unit = gl.getParameter(gl.ACTIVE_TEXTURE);
		const tests = [
			gl.BLEND,
			gl.DEPTH_TEST,
			gl.STENCIL_TEST,
			gl.SCISSOR_TEST,
			gl.CULL_FACE
		].map((test) => [test, gl.isEnabled(test)]);
		gl.activeTexture(gl.TEXTURE0);
		const texture = gl.getParameter(gl.TEXTURE_BINDING_2D);
		this.fill();
		const most = last.reduce((sum, { pieces }) => sum + pieces.length, 0) * FLOATS;
		if (this.data.length < most) this.data = new Float32Array(most * 1.5);
		const { data } = this;
		let at = 0;
		for (let index = last.length - 1; index >= 0; index--) {
			const { pieces, x, y, scale, alpha } = last[index], baseX = Math.round(x), baseY = Math.round(y);
			for (let turn = pieces.length - 1; turn >= 0; turn--) {
				const piece = pieces[turn], slot = this.slots.get(piece.image.key);
				if (!slot) continue;
				data[at++] = baseX + (piece.x + piece.image.left + 1) * scale;
				data[at++] = baseY + (piece.y + piece.image.top + 1) * scale;
				data[at++] = scale;
				data[at++] = alpha;
				data[at++] = slot.x + 1;
				data[at++] = slot.y + 1;
				data[at++] = slot.width - 2;
				data[at++] = slot.height - 2;
			}
		}
		gl.useProgram(this.program);
		gl.bindVertexArray(this.vao);
		gl.bindTexture(gl.TEXTURE_2D, this.texture);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW, 0, at);
		gl.uniform2f(this.screenAt, gl.canvas.width, gl.canvas.height);
		gl.uniform2f(this.sheetAt, SHEET_W, this.shelves.height);
		for (const [test] of tests) if (test === gl.BLEND) gl.enable(test);
		else gl.disable(test);
		gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, at / FLOATS);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		for (const [test, on] of tests) if (on) gl.enable(test);
		else gl.disable(test);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.activeTexture(unit);
		gl.bindVertexArray(vao);
		gl.useProgram(program);
	}
	fill() {
		this.now++;
		const fresh = [];
		let packed = false;
		for (const { pieces } of this.last) for (const { image } of pieces) {
			const slot = this.slots.get(image.key);
			if (slot) slot.used = this.now;
		}
		next: for (const { pieces } of this.last) for (const { image } of pieces) {
			if (image.width > SHEET_W || this.slots.has(image.key)) continue;
			while (!this.take(image)) {
				if (!this.repack(packed)) break next;
				packed = true;
			}
			fresh.push(image);
		}
		while (fresh.length < AHEAD && this.waiting.length) {
			const image = this.waiting.pop();
			if (this.slots.has(image.key)) continue;
			const slot = this.shelves.place(image.key, image.width, image.height, this.now - 1);
			if (!slot) {
				this.waiting = [];
				break;
			}
			this.slots.set(image.key, slot);
			fresh.push(image);
		}
		this.paint(fresh);
	}
	repack(packed) {
		const gl = this.gl, old = this.texture, { height } = this.shelves, max = Math.min(SHEET_MAX, gl.getParameter(gl.MAX_TEXTURE_SIZE));
		if (packed && height >= max) return false;
		const seen = [...this.slots.values()].filter(({ used }) => used >= this.now).sort((one, two) => two.height - one.height), area = seen.reduce((sum, slot) => sum + slot.width * slot.height, 0);
		const tall = height < max && (packed || area > SHEET_W * height / 2) ? height * 2 : height;
		const before = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), frame = gl.createFramebuffer();
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame);
		gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, old, 0);
		this.shelves = new Shelves(SHEET_W, tall);
		this.slots.clear();
		this.sheet(tall);
		for (const { key, x, y, width, height: high, used } of seen) {
			const slot = this.shelves.place(key, width, high, used);
			gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, slot.x, slot.y, x, y, width, high);
			this.slots.set(key, slot);
		}
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before);
		gl.deleteFramebuffer(frame);
		gl.deleteTexture(old);
		return true;
	}
	take({ key, width, height }) {
		const slot = this.shelves.place(key, width, height, this.now) ?? this.shelves.replace(key, width, height, this.now, (old) => this.slots.delete(old));
		if (slot) this.slots.set(key, slot);
		return !!slot;
	}
	paint(fresh) {
		const gl = this.gl;
		if (!fresh.length) return;
		fresh.sort((one, two) => two.height - one.height);
		gl.bindTexture(gl.TEXTURE_2D, this.texture);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
		gl.pixelStorei(gl.UNPACK_ROW_LENGTH, SHEET_W);
		for (let from = 0; from < fresh.length;) from = this.paintBoard(fresh, from);
		for (const name of [
			gl.UNPACK_ROW_LENGTH,
			gl.UNPACK_SKIP_PIXELS,
			gl.UNPACK_SKIP_ROWS
		]) gl.pixelStorei(name, 0);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
	}
	paintBoard(fresh, from) {
		const gl = this.gl, pen = this.pen ??= this.board(), { canvas } = pen, spots = [];
		const tallest = Math.max(BOARD_H, fresh[from].height);
		let x = 0, y = 0, tall = 0, next = from;
		if (canvas.height < tallest) canvas.height = tallest;
		pen.setTransform(1, 0, 0, 1, 0, 0);
		pen.globalAlpha = 1;
		pen.clearRect(0, 0, SHEET_W, canvas.height);
		for (; next < fresh.length; next++) {
			const image = fresh[next];
			if (x + image.width > SHEET_W) {
				x = 0;
				y += tall;
				tall = 0;
			}
			if (y + image.height > canvas.height) break;
			pen.save();
			pen.setTransform(1, 0, 0, 1, x - image.left, y - image.top);
			image.paint(pen);
			pen.restore();
			spots.push([
				image,
				x,
				y
			]);
			x += image.width;
			tall = Math.max(tall, image.height);
		}
		const { data } = pen.getImageData(0, 0, SHEET_W, y + tall);
		for (const [{ key, width, height }, left, top] of spots) {
			const slot = this.slots.get(key);
			gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, left);
			gl.pixelStorei(gl.UNPACK_SKIP_ROWS, top);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, slot.x, slot.y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
		}
		return next;
	}
	board() {
		const canvas = document.createElement("canvas");
		canvas.width = SHEET_W;
		canvas.height = BOARD_H;
		canvas.style.display = "none";
		this.gl.canvas.parentNode?.append(canvas);
		return canvas.getContext("2d", { willReadFrequently: true });
	}
	reset() {
		this.slots.clear();
		this.waiting = [];
		this.shelves = new Shelves(SHEET_W, this.shelves.height);
	}
	sheet(height) {
		const gl = this.gl;
		this.texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, this.texture);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SHEET_W, height);
		for (const [name, value] of [
			[gl.TEXTURE_MIN_FILTER, gl.LINEAR],
			[gl.TEXTURE_MAG_FILTER, gl.LINEAR],
			[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
			[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
		]) gl.texParameteri(gl.TEXTURE_2D, name, value);
	}
	ready() {
		if (this.program) {
			if (!this.texture) this.keepTexture(() => this.sheet(this.shelves.height));
			return true;
		}
		const gl = this.gl, program = gl.createProgram();
		for (const [type, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
			const shader = gl.createShader(type);
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			console.error("roof-labels: shader —", gl.getProgramInfoLog(program));
			this.broken = true;
			return false;
		}
		this.program = program;
		this.screenAt = gl.getUniformLocation(program, "u_screen");
		this.sheetAt = gl.getUniformLocation(program, "u_sheet");
		const before = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
		this.vao = gl.createVertexArray();
		this.buffer = gl.createBuffer();
		gl.bindVertexArray(this.vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		for (const [index, size, offset] of [[
			0,
			4,
			0
		], [
			1,
			4,
			4
		]]) {
			gl.enableVertexAttribArray(index);
			gl.vertexAttribPointer(index, size, gl.FLOAT, false, 32, offset * 4);
			gl.vertexAttribDivisor(index, 1);
		}
		gl.bindVertexArray(before);
		this.reset();
		this.keepTexture(() => this.sheet(this.shelves.height));
		return true;
	}
	keepTexture(run) {
		const gl = this.gl, before = gl.getParameter(gl.TEXTURE_BINDING_2D);
		run();
		gl.bindTexture(gl.TEXTURE_2D, before);
	}
	clear() {
		this.last = [];
		this.reset();
		this.shelves.height = SHEET_H;
		if (this.texture) {
			this.gl.deleteTexture(this.texture);
			this.texture = null;
		}
	}
	stats() {
		return {
			count: this.slots.size,
			bytes: this.texture ? SHEET_W * this.shelves.height * 4 : 0
		};
	}
};
// dist/web/city/roof_labels.mjs
var roof_labels_exports = /* @__PURE__ */ __exportAll({
	BuildingGrid: () => BuildingGrid,
	KIND_ORDER: () => KIND_ORDER,
	RoofLabels: () => RoofLabels,
	entryT: () => entryT,
	labelOrder: () => labelOrder,
	mercPerMeter: () => mercPerMeter,
	mercX: () => mercX,
	mercY: () => mercY,
	nearby: () => nearby,
	placeBoxes: () => placeBoxes,
	pointInRing: () => pointInRing,
	snapSchools: () => snapSchools,
	wrapText: () => wrapText
});
var EARTH_M = 40075016.686;
var mercX = (lng) => (180 + lng) / 360;
var mercY = (lat) => (180 - 180 / Math.PI * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360;
var mercPerMeter = (lat) => 1 / (EARTH_M * Math.cos(lat * Math.PI / 180));
var packFootprints = (features) => {
	const found = [];
	for (const { geometry, properties } of features) {
		const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
		const raw = buildingHeightM(properties);
		for (const polygon of polygons) {
			const outer = polygon[0];
			if (!outer || outer.length < 3) continue;
			const ring = new Float64Array(outer.length * 2);
			let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
			outer.forEach((point, index) => {
				const x = mercX(point[0]), y = mercY(point[1]);
				ring[index * 2] = x;
				ring[index * 2 + 1] = y;
				if (x < x0) x0 = x;
				if (x > x1) x1 = x;
				if (y < y0) y0 = y;
				if (y > y1) y1 = y;
			});
			found.push({
				ring,
				x0,
				y0,
				x1,
				y1,
				raw
			});
		}
	}
	return found;
};
function ringArea(ring) {
	let twice = 0;
	const ox = ring[0], oy = ring[1];
	for (let index = 0, prev = ring.length - 2; index < ring.length; prev = index, index += 2) twice += (ring[prev] - ox) * (ring[index + 1] - oy) - (ring[index] - ox) * (ring[prev + 1] - oy);
	return Math.abs(twice) / 2;
}
function pointInRing(ring, x, y) {
	let inside = false;
	for (let index = 0, prev = ring.length - 2; index < ring.length; prev = index, index += 2) {
		const ax = ring[prev], ay = ring[prev + 1], bx = ring[index], by = ring[index + 1];
		if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
	}
	return inside;
}
function entryT(ring, x, y, dx, dy, tMin, tMax) {
	let best = Infinity;
	for (let index = 0, prev = ring.length - 2; index < ring.length; prev = index, index += 2) {
		const ax = ring[prev], ay = ring[prev + 1], ex = ring[index] - ax, ey = ring[index + 1] - ay, denom = dx * ey - dy * ex;
		if (denom === 0) continue;
		const qx = ax - x, qy = ay - y, t = (qx * ey - qy * ex) / denom, along = (qx * dy - qy * dx) / denom;
		if (along >= 0 && along <= 1 && t >= tMin && t <= tMax && t < best) best = t;
	}
	return best === Infinity ? null : best;
}
var BuildingGrid = class {
	constructor(cell) {
		this.cell = cell;
		this.cells = /* @__PURE__ */ new Map();
		this.maxH = 0;
		this.count = 0;
	}
	key(ix, iy) {
		return ix * 1048576 + iy;
	}
	add(footprint) {
		const C = this.cell;
		for (let ix = Math.floor(footprint.x0 / C); ix <= Math.floor(footprint.x1 / C); ix++) for (let iy = Math.floor(footprint.y0 / C); iy <= Math.floor(footprint.y1 / C); iy++) {
			const key = this.key(ix, iy), list = this.cells.get(key);
			if (list) list.push(footprint);
			else this.cells.set(key, [footprint]);
		}
		if (footprint.h > this.maxH) this.maxH = footprint.h;
		this.count++;
	}
	roofAt(x, y, scale) {
		let best = null, bestH = 0;
		for (const footprint of this.cells.get(this.key(Math.floor(x / this.cell), Math.floor(y / this.cell))) ?? []) {
			if (x < footprint.x0 || x > footprint.x1 || y < footprint.y0 || y > footprint.y1) continue;
			const h = footprint.h * scale(footprint);
			if (h > bestH && pointInRing(footprint.ring, x, y)) {
				best = footprint;
				bestH = h;
			}
		}
		return best;
	}
	blocked(x, y, zM, cx, cy, czM, mpu, scale) {
		const dx = cx - x, dy = cy - y, distM = Math.hypot(dx, dy) / mpu, rise = czM - zM;
		if (!(distM > 0) || rise <= 0 || zM >= this.maxH) return false;
		const tEnd = Math.min(1, (this.maxH - zM) / rise), tMin = .05 / distM;
		const C = this.cell, stepX = Math.sign(dx), stepY = Math.sign(dy), seen = /* @__PURE__ */ new Set();
		let ix = Math.floor(x / C), iy = Math.floor(y / C);
		const lastX = Math.floor((x + dx * tEnd) / C), lastY = Math.floor((y + dy * tEnd) / C);
		const deltaX = stepX ? C / Math.abs(dx) : Infinity, deltaY = stepY ? C / Math.abs(dy) : Infinity;
		let tx = stepX ? ((ix + (stepX > 0 ? 1 : 0)) * C - x) / dx : Infinity, ty = stepY ? ((iy + (stepY > 0 ? 1 : 0)) * C - y) / dy : Infinity;
		for (;;) {
			for (const footprint of this.cells.get(this.key(ix, iy)) ?? []) {
				if (seen.has(footprint)) continue;
				seen.add(footprint);
				const h = footprint.h * scale(footprint);
				if (h <= zM) continue;
				const t = entryT(footprint.ring, x, y, dx, dy, tMin, tEnd);
				if (t !== null && zM + rise * t < h) return true;
			}
			if (ix === lastX && iy === lastY) return false;
			if (tx < ty) {
				if (tx > tEnd) return false;
				ix += stepX;
				tx += deltaX;
			} else {
				if (ty > tEnd) return false;
				iy += stepY;
				ty += deltaY;
			}
		}
	}
};
function placeBoxes(boxes, avoid = [], cellPx = 64, skip) {
	const cells = /* @__PURE__ */ new Map(), placed = [];
	const span = (box, visit) => {
		for (let ix = Math.floor(box.left / cellPx); ix <= Math.floor(box.right / cellPx); ix++) for (let iy = Math.floor(box.top / cellPx); iy <= Math.floor(box.bottom / cellPx); iy++) if (visit(ix * 65536 + iy)) return true;
		return false;
	};
	const hits = (one, two) => one.left < two.right && two.left < one.right && one.top < two.bottom && two.top < one.bottom;
	const put = (box) => {
		span(box, (key) => {
			const list = cells.get(key);
			if (list) list.push(box);
			else cells.set(key, [box]);
		});
	};
	for (const box of avoid) put(box);
	boxes.forEach((box, index) => {
		if (span(box, (key) => cells.get(key)?.some((other) => hits(box, other)))) return;
		if (skip?.(index, placed)) return;
		put(box);
		placed.push(index);
	});
	return placed;
}
function wrapText(text, maxPx, measure) {
	const words = text.split(" ").filter(Boolean), lines = [];
	let line = "";
	for (const word of words) {
		const next = line ? `${line} ${word}` : word;
		if (line && measure(next) > maxPx) {
			lines.push(line);
			line = word;
		} else line = next;
	}
	if (line) lines.push(line);
	return lines;
}
var KIND_ORDER = {
	poi: 0,
	shop: 1,
	bld: 2
};
function labelOrder(shown) {
	return (one, two) => KIND_ORDER[one.kind] - KIND_ORDER[two.kind] || Number(shown.has(two.id)) - Number(shown.has(one.id)) || one.rank - two.rank || (one.id < two.id ? -1 : one.id > two.id ? 1 : 0);
}
function snapSchools(list, near) {
	const byText = /* @__PURE__ */ new Map(), drop = /* @__PURE__ */ new Set();
	list.forEach((spot, index) => {
		if (spot.kind !== "bld") return;
		const found = byText.get(spot.text);
		if (found) found.push(index);
		else byText.set(spot.text, [index]);
	});
	for (const spot of list) {
		if (spot.kind === "bld" || !spot.school) continue;
		const x = spot.x, y = spot.y, same = (byText.get(spot.text) ?? []).filter((index) => !drop.has(index) && Math.hypot(list[index].x - x, list[index].y - y) <= near);
		if (!same.length) continue;
		let best = same[0];
		for (const index of same) if (Math.hypot(list[index].x - x, list[index].y - y) < Math.hypot(list[best].x - x, list[best].y - y)) best = index;
		spot.x = list[best].x;
		spot.y = list[best].y;
		spot.signed = true;
		for (const index of same) drop.add(index);
	}
	const schoolBld = list.map((spot, index) => index).filter((index) => !drop.has(index) && list[index].kind === "bld" && schoolSignName(list[index].text)).sort((one, two) => (list[one].rank ?? 0) - (list[two].rank ?? 0) || one - two);
	for (const index of schoolBld) {
		if (drop.has(index)) continue;
		const spot = list[index];
		spot.signed = true;
		for (const other of byText.get(spot.text)) if (other !== index && !drop.has(other) && Math.hypot(list[other].x - spot.x, list[other].y - spot.y) <= near) drop.add(other);
	}
	return drop;
}
var LAYERS = {
	poi: "bm-label-poi",
	shop: "bm-label-shop",
	bld: "bm-label-bld"
};
var SOURCES = [
	["poi", "bm-label-poi"],
	["shop", "bm-label-shop"],
	["shop", "bm-label-shop-kr"],
	["bld", "bm-label-bld"]
];
var PAD = {
	poi: 2,
	shop: 2,
	bld: 4
};
var KEEP = "roof-keep-";
var SCHOOL = /* @__PURE__ */ new Set(["school", "college"]);
var SCHOOL_NEAR_M = 300;
var TWIN_M = 500;
var LIFT_M = .5;
var FADE_MS = 200;
var PLACE_MS = 120;
var TURN_PLACE_MS = 400;
var FONT = "\"Noto Sans KR\",\"Apple SD Gothic Neo\",\"Malgun Gothic\",sans-serif";
var APART = /^[\p{Script=Latin}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}가-힣ㄱ-ㆎ\p{N}\p{P}\p{Sc}\p{Sm}\p{Zs}]*$/u;
var PHASES = 2;
var SOON_READ = 12;
var COLLECT_WAIT_MS = 400;
function nearby(lists, { west, east, north, south, mpu }) {
	const candidates = [], seen = /* @__PURE__ */ new Set();
	for (const points of lists) for (const point of points) {
		if (point.x < west || point.x > east || point.y < north || point.y > south || seen.has(point.id)) continue;
		seen.add(point.id);
		candidates.push({ ...point });
	}
	const drop = snapSchools(candidates, SCHOOL_NEAR_M * mpu);
	return drop.size ? candidates.filter((_, index) => !drop.has(index)) : candidates;
}
var RoofLabels = class {
	constructor(deps) {
		this.deps = deps;
		this.on = false;
		this.grid = new BuildingGrid(1);
		this.candidates = [];
		this.dirty = false;
		this.timer = 0;
		this.lastM = null;
		this.placedAt = 0;
		this.placed = [];
		this.alpha = /* @__PURE__ */ new Map();
		this.fading = false;
		this.frameAt = 0;
		this.leaving = /* @__PURE__ */ new Map();
		this.measures = /* @__PURE__ */ new Map();
		this.icons = /* @__PURE__ */ new Map();
		this.shown = false;
		this.lookKey = "";
		this.pixel = null;
		this.pr = 1;
		this.sweep = false;
		this.glass = null;
		this.texts = /* @__PURE__ */ new Map();
		this.images = /* @__PURE__ */ new Map();
		this.soon = [];
		this.soonKey = "";
		this.soonOf = null;
		this.style = "";
		this.stampOf = createTileStamp(deps.map);
		this.readTiles = createTileReader(deps.map);
		this.gridDone = null;
		this.pointsDone = null;
		this.read = /* @__PURE__ */ new Map();
		this.stat = {
			on: false,
			candidates: 0,
			buildings: 0,
			onScreen: 0,
			hidden: 0,
			placed: 0,
			collectMs: 0,
			placeMs: 0
		};
		this.canvas = document.createElement("canvas");
		this.canvas.className = "roof-labels";
		this.canvas.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;visibility:hidden";
		deps.before.before(this.canvas);
		this.pen = this.canvas.getContext("2d");
		const soon = () => {
			if (this.on && !this.timer) this.timer = setTimeout(() => {
				this.timer = 0;
				this.collect();
			}, COLLECT_WAIT_MS);
		};
		deps.map.on("moveend", () => {
			if (!this.on) return;
			if (!deps.turning()) {
				this.dirty = true;
				deps.map.triggerRepaint();
			}
			soon();
		});
		deps.map.on("sourcedata", (event) => {
			if (event.isSourceLoaded && [
				"bld",
				"ofm",
				"bm-bld-name",
				"bm-poi-latin",
				"shops",
				"bm-shop-latin"
			].includes(event.sourceId)) soon();
		});
	}
	stats() {
		return {
			...this.stat,
			on: this.on,
			placed: this.placed.length,
			...this.pixel ? { sprites: this.pixel.stats() } : {}
		};
	}
	set(on) {
		if (on === this.on) {
			if (on) {
				this.hideLayers();
				this.dirty = true;
				this.deps.map.triggerRepaint();
			}
			return;
		}
		this.on = on;
		for (const [, id] of SOURCES) if (this.deps.map.getLayer(id)) this.deps.map.setLayoutProperty(id, "visibility", on ? "none" : "visible");
		if (on) this.collect();
		else {
			this.pixel?.clear();
			this.glass?.clear();
			this.dropKeep();
			this.candidates = [];
			this.placed = [];
			this.alpha.clear();
			this.leaving.clear();
			this.lastM = null;
			this.grid = new BuildingGrid(1);
			this.gridDone = null;
			this.pointsDone = null;
			this.read.clear();
			this.readTiles = createTileReader(this.deps.map);
			this.show(false);
		}
		this.deps.map.triggerRepaint();
	}
	hideLayers() {
		const map = this.deps.map;
		for (const [, id] of SOURCES) {
			const layer = map.getLayer(id);
			if (!layer) continue;
			if (map.getLayoutProperty(id, "visibility") !== "none") map.setLayoutProperty(id, "visibility", "none");
			const keep = KEEP + id, sourceLayer = layer.sourceLayer, filter = map.getFilter(id);
			if (!map.getLayer(keep)) map.addLayer({
				id: keep,
				type: "circle",
				source: layer.source,
				...sourceLayer ? { "source-layer": sourceLayer } : {},
				minzoom: layer.minzoom,
				...filter ? { filter } : {},
				paint: {
					"circle-opacity": 0,
					"circle-stroke-opacity": 0
				}
			});
		}
	}
	dropKeep() {
		for (const [, id] of SOURCES) if (this.deps.map.getLayer(KEEP + id)) this.deps.map.removeLayer(KEEP + id);
	}
	show(on) {
		if (on !== this.shown) {
			this.shown = on;
			this.canvas.style.visibility = on ? "" : "hidden";
		}
	}
	collect() {
		if (!this.on) return;
		if (this.deps.away()) {
			if (!this.timer) this.timer = setTimeout(() => {
				this.timer = 0;
				this.collect();
			}, COLLECT_WAIT_MS);
			return;
		}
		this.hideLayers();
		const t0 = performance.now(), map = this.deps.map, bounds = map.getBounds();
		const padLng = (bounds.getEast() - bounds.getWest()) / 2, padLat = (bounds.getNorth() - bounds.getSouth()) / 2;
		const area = {
			west: mercX(bounds.getWest() - padLng),
			east: mercX(bounds.getEast() + padLng),
			north: mercY(bounds.getNorth() + padLat),
			south: mercY(bounds.getSouth() - padLat),
			mpu: mercPerMeter(map.getCenter().lat)
		}, areaKey = Object.values(area).join();
		const { minH, missingH, squeeze } = this.deps.heights(), lowMax = this.deps.lowRise()?.maxHeightM ?? null;
		const gridKey = joinStamps(this.stampOf("bld"), areaKey, minH, missingH, lowMax ?? "none", squeeze ? `${squeeze.aboveM}x${squeeze.ratio}` : "flat");
		if (gridKey === null || gridKey !== this.gridDone) {
			this.grid = this.readGrid(area, minH, missingH, lowMax, squeeze);
			this.gridDone = gridKey;
		}
		const layers = this.readPoints(), pointsKey = joinStamps(areaKey, ...layers.map((layer) => layer.key));
		if (pointsKey === null || pointsKey !== this.pointsDone) {
			this.candidates = nearby(layers.map((layer) => layer.points), area);
			this.pointsDone = pointsKey;
		}
		this.dirty = true;
		this.sweep = true;
		this.stat.candidates = this.candidates.length;
		this.stat.buildings = this.grid.count;
		this.stat.collectMs = Math.round((performance.now() - t0) * 10) / 10;
		map.triggerRepaint();
	}
	readGrid({ west, east, north, south, mpu }, minH, missingH, lowMax, squeeze) {
		const grid = new BuildingGrid(24 * mpu);
		for (const part of this.readTiles("grid", "bld", { sourceLayer: "building" }, "", packFootprints)) for (const { ring, x0, y0, x1, y1, raw } of part) {
			if (x1 < west || x0 > east || y1 < north || y0 > south) continue;
			const h = squeezeHeight(Math.max(minH, Number.isFinite(raw) ? raw : missingH), squeeze);
			grid.add({
				ring,
				x0,
				y0,
				x1,
				y1,
				h,
				low: lowMax !== null && h < lowMax && !isLargeUnknownHeight(raw, ringArea(ring) / (mpu * mpu))
			});
		}
		return grid;
	}
	readPoints() {
		const map = this.deps.map, zoom = map.getZoom(), found = [];
		for (const [kind, layerId] of SOURCES) {
			const layer = map.getLayer(layerId);
			if (!layer || zoom < layer.minzoom) {
				this.read.delete(layerId);
				continue;
			}
			const filter = map.getFilter(layerId), sourceLayer = layer.sourceLayer;
			const key = joinStamps(layerId, layer.source, sourceLayer ?? "", this.stampOf(layer.source), lang(), JSON.stringify(filter ?? null)), before = this.read.get(layerId);
			if (key !== null && before?.key === key) {
				found.push(before);
				continue;
			}
			const { base, keeps } = splitPicked(filter);
			const points = this.readTiles(layerId, layer.source, {
				...sourceLayer ? { sourceLayer } : {},
				...base ? { filter: base } : {}
			}, lang(), (features) => {
				const list = [];
				for (const feature of features) {
					if (feature.geometry.type !== "Point") continue;
					const [lng, lat] = feature.geometry.coordinates;
					const props = feature.properties, text = kind === "bld" ? typeof props.label === "string" ? props.label : null : this.deps.poiText(props);
					if (!text) continue;
					const id = `${kind}|${text}|${lng.toFixed(5)},${lat.toFixed(5)}`;
					list.push({
						tag: kind === "shop" ? pickTag(props, feature.id) : null,
						point: {
							kind,
							id,
							x: mercX(lng),
							y: mercY(lat),
							text,
							rank: Number(props.rank) || 0,
							icon: kind === "shop" || kind === "poi" && props.class === "hospital" ? this.deps.poiKind(props) : null,
							school: kind !== "bld" && SCHOOL.has(String(props.class))
						}
					});
				}
				return list;
			}).flat().filter(({ tag }) => !keeps || !tag || keeps(tag)).map(({ point }) => point);
			if (key === null) this.read.delete(layerId);
			else this.read.set(layerId, {
				key,
				points
			});
			found.push({
				key,
				points
			});
		}
		return found;
	}
	scaleNow(zoom) {
		const map = this.deps.map, grow = cityGrow(this.deps.phone, zoom), low = this.deps.lowRise(), lowK = low ? smoothstep(low.zoom[0], low.zoom[1], zoom) : 1;
		const centre = map.getCenter(), cx = mercX(centre.lng), cy = mercY(centre.lat), mpu = mercPerMeter(centre.lat), phone = this.deps.phone;
		return (footprint) => grow * (footprint.low ? lowK : 1) * (phone ? cityFarFade(Math.hypot((footprint.x0 + footprint.x1) / 2 - cx, (footprint.y0 + footprint.y1) / 2 - cy) / mpu, zoom) : 1);
	}
	look(kind) {
		const map = this.deps.map, id = LAYERS[kind];
		const color = map.getPaintProperty(id, "text-color"), halo = map.getPaintProperty(id, "text-halo-color"), width = map.getPaintProperty(id, "text-halo-width"), opacity = map.getPaintProperty(id, "text-opacity");
		return {
			color: typeof color === "string" ? color : "#8a7f6d",
			halo: typeof halo === "string" ? halo : "rgba(255,255,255,.9)",
			haloWidth: typeof width === "number" ? width : 1.4,
			opacity: typeof opacity === "number" ? opacity : 1
		};
	}
	textSize(kind, zoom) {
		return kind === "bld" ? 9 + 1.5 * Math.max(0, Math.min(1, (zoom - 17) / 2)) : 11;
	}
	measure(text, size, kind) {
		if (this.pixel) return this.pixel.measure(text, size, kind === "shop" ? 8 : 7, this.pr, wrapText);
		const key = `${size}|${kind}|${text}`;
		let found = this.measures.get(key);
		if (!found) {
			if (this.measures.size > 3e3) this.measures.clear();
			this.pen.font = `${size}px ${FONT}`;
			const lines = wrapText(text, (kind === "shop" ? 8 : 7) * size, (part) => this.pen.measureText(part).width);
			found = {
				lines,
				width: Math.max(...lines.map((line) => this.pen.measureText(line).width))
			};
			this.measures.set(key, found);
		}
		return found;
	}
	lineH(size) {
		return this.pixel ? this.pixel.lineHeight(size, this.pr) : size * 1.2;
	}
	icon(kind) {
		if (this.icons.has(kind)) return this.icons.get(kind);
		const image = this.deps.map.getImage(`poi-${kind}`);
		let canvas = null;
		if (image) {
			const { width, height, data } = image.data;
			canvas = document.createElement("canvas");
			canvas.width = width;
			canvas.height = height;
			canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
		}
		if (canvas && this.pixel) canvas = this.pixel.icon(canvas);
		this.icons.set(kind, canvas);
		return canvas;
	}
	draw(M, avoid, gl = null) {
		if (!this.on) return;
		if (this.deps.away()) {
			this.show(false);
			this.lastM = null;
			return;
		}
		const pixel = placeLookFor(this.canvas);
		if (pixel !== this.pixel) {
			this.pixel?.clear();
			this.pixel = pixel;
			this.icons.clear();
			this.dirty = true;
		}
		const map = this.deps.map, view = map.getCanvas(), W = view.clientWidth, H = view.clientHeight, now = performance.now();
		const moved = !this.lastM || this.lastM.some((value, index) => value !== M[index]);
		const looks = new Map(Object.keys(LAYERS).map((kind) => [kind, this.look(kind)])), lookKey = JSON.stringify([...looks.values()]);
		const restyled = lookKey !== this.lookKey;
		this.lookKey = lookKey;
		const ratio = Math.min(globalThis.devicePixelRatio || 1, this.deps.phone ? 2 : 3), onGlass = !!gl && !pixel && Math.abs(gl.canvas.width - W * ratio) <= 1 && Math.abs(gl.canvas.height - H * ratio) <= 1 && !gl.isContextLost() && !this.glass?.broken;
		const swapped = onGlass === !this.glass?.last.length && this.placed.length > 0;
		if (!moved && !this.dirty && !this.fading && !restyled && !swapped) {
			if (onGlass && this.glass) this.glass.redraw();
			return;
		}
		const zoom = map.getZoom(), pr = ratio, CW = Math.round(W * pr), CH = Math.round(H * pr);
		this.pr = pr;
		const boardW = onGlass ? 1 : CW, boardH = onGlass ? 1 : CH;
		if (this.canvas.width !== boardW || this.canvas.height !== boardH) {
			this.canvas.width = boardW;
			this.canvas.height = boardH;
		}
		this.canvas.style.width = view.style.width;
		this.canvas.style.height = view.style.height;
		const scale = this.scaleNow(zoom), mpu = mercPerMeter(map.getCenter().lat);
		const project = (candidate) => {
			const roof = this.grid.roofAt(candidate.x, candidate.y, scale), zM = (roof ? roof.h * scale(roof) : 0) + LIFT_M, z = zM * mpu, { x, y } = candidate;
			const cx = M[0] * x + M[4] * y + M[8] * z + M[12], cy = M[1] * x + M[5] * y + M[9] * z + M[13], cw = M[3] * x + M[7] * y + M[11] * z + M[15];
			if (!(cw > 0)) return null;
			return {
				sx: (cx / cw * .5 + .5) * W,
				sy: (.5 - cy / cw * .5) * H,
				zM
			};
		};
		if (this.dirty || moved && now - this.placedAt > (this.deps.turning() ? TURN_PLACE_MS : PLACE_MS)) {
			const t0 = performance.now(), eye = map.painter.transform, camera = eye.getCameraLngLat(), camX = mercX(camera.lng), camY = mercY(camera.lat), camZ = eye.getCameraAltitude();
			const shownBefore = new Set(this.placed.map((item) => item.c.id)), order = [...this.candidates].sort(labelOrder(shownBefore)), items = [];
			let onScreen = 0, hidden = 0;
			for (const candidate of order) {
				const layer = map.getLayer(LAYERS[candidate.kind]);
				if (!layer || zoom < layer.minzoom) continue;
				if (candidate.signed && zoom >= 18) continue;
				const at = project(candidate);
				if (!at) continue;
				if (at.sx < -40 || at.sx > W + 40 || at.sy < -40 || at.sy > H + 40) continue;
				onScreen++;
				if (this.grid.blocked(candidate.x, candidate.y, at.zM, camX, camY, camZ, mpu, scale)) {
					hidden++;
					continue;
				}
				items.push(this.layout(candidate, at.sx, at.sy, zoom));
			}
			const twin = (index, placed) => placed.some((other) => {
				const one = items[index].c, two = items[other].c;
				return one.text === two.text && Math.hypot(one.x - two.x, one.y - two.y) < TWIN_M * mpu;
			});
			this.placed = placeBoxes(items.map((item) => item.box), avoid(), 64, pixel ? twin : void 0).map((index) => items[index]);
			this.placedAt = now;
			this.dirty = false;
			this.stat.onScreen = onScreen;
			this.stat.hidden = hidden;
			this.stat.placeMs = Math.round((performance.now() - t0) * 10) / 10;
		} else this.placed = this.placed.flatMap((item) => {
			const at = project(item.c);
			return at ? [this.layout(item.c, at.sx, at.sy, zoom)] : [];
		});
		this.lastM = Array.from(M);
		const step = (this.frameAt ? Math.min(100, now - this.frameAt) : FADE_MS) / FADE_MS, live = new Map(this.placed.map((item) => [item.c.id, item]));
		this.frameAt = now;
		this.fading = false;
		const drawn = [];
		for (const item of this.placed) if (!this.alpha.has(item.c.id)) this.alpha.set(item.c.id, 0);
		for (const [id, value] of this.alpha) {
			const target = live.has(id) ? 1 : 0, next = target ? Math.min(1, value + step) : Math.max(0, value - step);
			let item = live.get(id);
			if (!item) {
				const old = this.leaving.get(id), at = old && project(old.c);
				item = at ? this.layout(old.c, at.sx, at.sy, zoom) : void 0;
			}
			if (!item || next <= 0 && !target) {
				this.alpha.delete(id);
				this.leaving.delete(id);
				continue;
			}
			this.alpha.set(id, next);
			this.leaving.set(id, item);
			if (next !== target) this.fading = true;
			drawn.push([item, next]);
		}
		if (pixel && this.sweep && !this.fading) {
			this.sweep = false;
			pixel.keepOnly(drawn.map(([item]) => item.lines));
		}
		if (onGlass) {
			this.show(false);
			drawn.sort((one, two) => one[0].sy - two[0].sy);
			const style = JSON.stringify([pr, ...[...looks.values()].map(({ color, halo, haloWidth, opacity }) => [
				color,
				halo,
				haloWidth,
				opacity
			])]);
			if (style !== this.style) {
				this.style = style;
				this.texts.clear();
				this.images.clear();
			}
			const glass = this.glass ??= new RoofLabelGL(gl);
			glass.draw(drawn.map(([item, value]) => this.sprite(item, looks.get(item.c.kind), value, pr)), style);
			this.prepare(glass, looks, zoom, pr);
			if (this.fading) map.triggerRepaint();
			return;
		}
		if (this.glass) {
			if (pixel) {
				if (this.glass.texture) this.glass.clear();
			} else this.glass.last = [];
		}
		const pen = this.pen;
		pen.setTransform(1, 0, 0, 1, 0, 0);
		pen.clearRect(0, 0, CW, CH);
		this.show(drawn.length > 0);
		if (!drawn.length) return;
		pen.setTransform(pr, 0, 0, pr, 0, 0);
		pen.textAlign = "center";
		pen.textBaseline = "top";
		pen.lineJoin = "round";
		drawn.sort((one, two) => one[0].sy - two[0].sy);
		for (const [item, value] of drawn) {
			const look = looks.get(item.c.kind);
			pen.globalAlpha = value * look.opacity;
			if (item.c.icon) {
				const icon = this.icon(item.c.icon);
				if (icon) {
					const snap = (px) => pixel ? Math.round(px * pr) / pr : px;
					pen.imageSmoothingEnabled = !pixel || !!pixel.smooth;
					pen.drawImage(icon, snap(item.sx - 8), snap(item.sy - 8), 16, 16);
				}
			}
			if (pixel) {
				pixel.draw(pen, item.lines, item.sx, this.textTop(item.c.kind, item.sy, item.size, item.lines.length), item.size, pr);
				continue;
			}
			pen.font = `${item.size}px ${FONT}`;
			pen.lineWidth = look.haloWidth * 2;
			pen.strokeStyle = look.halo;
			pen.fillStyle = look.color;
			const lineH = item.size * 1.2, top = this.textTop(item.c.kind, item.sy, item.size, item.lines.length);
			item.lines.forEach((line, index) => {
				pen.strokeText(line, item.sx, top + index * lineH);
				pen.fillText(line, item.sx, top + index * lineH);
			});
		}
		pen.globalAlpha = 1;
		if (this.fading) map.triggerRepaint();
	}
	sprite({ c, lines, size, sx, sy }, look, value, pr) {
		const step = Math.round(size * 4) / 4;
		return {
			pieces: this.pieces(c, lines, step, look, pr),
			x: sx * pr,
			y: sy * pr,
			scale: size / step,
			alpha: value
		};
	}
	pieces({ kind, icon: iconKind }, lines, size, look, pr) {
		const key = `${kind}|${size}|${iconKind ?? ""}|${lines.join("\n")}`, known = this.texts.get(key);
		if (known) return known;
		if (this.texts.size > 3e3) {
			this.texts.clear();
			this.images.clear();
		}
		const icon = iconKind ? this.icon(iconKind) : null, first = this.textTop(kind, 0, size, lines.length), found = [];
		if (icon) {
			const edge = Math.ceil(8 * pr) + 1;
			found.push({
				x: 0,
				y: 0,
				image: {
					key: `${kind}|icon|${iconKind}`,
					left: -edge,
					top: -edge,
					width: edge * 2,
					height: edge * 2,
					paint: (pen) => {
						pen.scale(pr, pr);
						pen.globalAlpha = look.opacity;
						pen.imageSmoothingEnabled = true;
						pen.drawImage(icon, -8, -8, 16, 16);
					}
				}
			});
		}
		lines.forEach((line, index) => {
			const y = Math.round((first + index * size * 1.2) * pr), marks = this.marks(line, size, pr);
			for (const halo of [true, false]) for (const { text, width, x, phase } of marks) found.push({
				x,
				y,
				image: this.image(text, width, size, phase, halo, look, pr)
			});
		});
		this.texts.set(key, found);
		return found;
	}
	marks(line, size, pr) {
		const { pen } = this;
		pen.font = `${size}px ${FONT}`;
		const widthOf = (text) => pen.measureText(text).width, start = -widthOf(line) / 2;
		let before = "";
		return (APART.test(line) ? [...line] : [line]).flatMap((text) => {
			before += text;
			if (!text.trim()) return [];
			const width = widthOf(text), at = Math.round((start + widthOf(before) - width) * pr * PHASES), x = Math.floor(at / PHASES);
			return [{
				text,
				width,
				x,
				phase: at - x * PHASES
			}];
		});
	}
	image(text, width, size, phase, halo, look, pr) {
		const key = `${halo ? `halo|${look.halo}|${look.haloWidth}` : `text|${look.color}`}|${look.opacity}|${size}|${phase}|${text}`, known = this.images.get(key);
		if (known) return known;
		const edge = (halo ? look.haloWidth : 0) + 1.5, shift = phase / PHASES, left = -Math.ceil(edge * pr), top = left;
		const image = {
			key,
			left,
			top,
			width: Math.ceil(shift + (width + edge) * pr) - left,
			height: Math.ceil((size * 1.2 + edge) * pr) - top,
			paint: (pen) => {
				pen.translate(shift, 0);
				pen.scale(pr, pr);
				pen.globalAlpha = look.opacity;
				pen.textAlign = "left";
				pen.textBaseline = "top";
				pen.lineJoin = "round";
				pen.font = `${size}px ${FONT}`;
				if (halo) {
					pen.lineWidth = look.haloWidth * 2;
					pen.strokeStyle = look.halo;
					pen.strokeText(text, 0, 0);
				} else {
					pen.fillStyle = look.color;
					pen.fillText(text, 0, 0);
				}
			}
		};
		this.images.set(key, image);
		return image;
	}
	prepare(glass, looks, zoom, pr) {
		const step = (kind) => Math.round(this.textSize(kind, zoom) * 4) / 4, kinds = [...looks.keys()].filter((kind) => zoom >= (this.deps.map.getLayer(LAYERS[kind])?.minzoom ?? Infinity)), key = `${this.style}|${kinds.map((kind) => kind + step(kind)).join()}`;
		if (this.soonOf !== this.candidates || this.soonKey !== key) {
			this.soonOf = this.candidates;
			this.soonKey = key;
			this.soon = this.candidates.filter(({ kind }) => kinds.includes(kind));
			glass.waiting = [];
		}
		if (glass.waiting.length) return;
		for (const candidate of this.soon.splice(-SOON_READ)) {
			const size = step(candidate.kind);
			for (const { image } of this.pieces(candidate, this.measure(candidate.text, size, candidate.kind).lines, size, looks.get(candidate.kind), pr)) if (!glass.slots.has(image.key)) glass.waiting.push(image);
		}
	}
	textTop(kind, sy, size, lines) {
		if (kind === "bld") return sy - lines * this.lineH(size) / 2;
		return sy + (kind === "shop" ? .75 : .3) * size;
	}
	layout(candidate, sx, sy, zoom) {
		const size = this.textSize(candidate.kind, zoom), { lines, width } = this.measure(candidate.text, size, candidate.kind), pad = PAD[candidate.kind];
		const top = this.textTop(candidate.kind, sy, size, lines.length), bottom = top + lines.length * this.lineH(size);
		const box = {
			left: sx - width / 2 - pad,
			right: sx + width / 2 + pad,
			top: Math.min(top, candidate.icon ? sy - 8 : top) - pad,
			bottom: bottom + pad
		};
		if (candidate.icon) {
			box.left = Math.min(box.left, sx - 8 - pad);
			box.right = Math.max(box.right, sx + 8 + pad);
		}
		return {
			c: candidate,
			sx,
			sy,
			size,
			lines,
			width,
			box
		};
	}
};
// web/modes/kit_again.mts
var kit = [
	buildings_exports,
	landmarks_exports,
	turtle_ship_exports,
	train_exports,
	ride_track_exports,
	rides_exports,
	ride_placement_exports,
	hanok_exports,
	festoon_exports,
	bloom_exports,
	convoy_exports,
	race_buildings_exports,
	pixel_palette_exports,
	parts_exports,
	life_units_exports,
	sky_units_exports,
	roof_labels_exports
];
export { kit };
