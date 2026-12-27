import { K } from "./monument_parts.mjs";
import { body, bowl, cup, ellipsoid, loft, rotate, torus, tube } from "./monument_curves.mjs";
// web/city/monuments_statues.mts
function slab(w, center, half, kind, pose) {
	const P = (x, y, z) => {
		const p = rotate([
			x * half[0],
			y * half[1],
			z * half[2]
		], pose);
		return [
			center[0] + p[0],
			center[1] + p[1],
			center[2] + p[2]
		];
	};
	const N = (x, y, z) => rotate([
		x,
		y,
		z
	], pose);
	for (const [axis, sign] of [
		[0, -1],
		[0, 1],
		[1, -1],
		[1, 1],
		[2, -1],
		[2, 1]
	]) {
		const u = (axis + 1) % 3, v = (axis + 2) % 3, at = (a, b) => {
			const c = [
				0,
				0,
				0
			];
			c[axis] = sign;
			c[u] = a;
			c[v] = b;
			return P(c[0], c[1], c[2]);
		};
		const n = [
			0,
			0,
			0
		];
		n[axis] = sign;
		w.quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), kind, N(n[0], n[1], n[2]));
	}
}
var YI = {
	shaftTop: 10.5,
	plinth: .5,
	block: 2.2
};
function buildYiSunsin(w) {
	const z0 = YI.shaftTop, zk = YI.block;
	w.box(-5.2, 5.2, -5.2, 5.2, 0, .3, K.stone, { bottom: true });
	w.box(-4.2, 4.2, -4.2, 4.2, .3, YI.plinth, K.stone, { bottom: true });
	const shaftZ0 = YI.plinth, shaftZ1 = z0 - .3;
	const ring = (z, front) => {
		const t = (z - shaftZ0) / (shaftZ1 - shaftZ0), hx = 1.9 - .3 * t, back = 1.55 - .2 * t;
		return [
			[
				-hx,
				front,
				z
			],
			[
				hx,
				front,
				z
			],
			[
				hx,
				back,
				z
			],
			[
				-hx,
				back,
				z
			]
		];
	};
	const courses = [
		[
			shaftZ0,
			-3.7,
			zk,
			-3.7
		],
		[
			zk,
			-2.3,
			zk + .5,
			-1.85
		],
		[
			zk + .5,
			-1.85,
			zk + 1.3,
			-1.6
		],
		[
			zk + 1.3,
			-1.6,
			shaftZ1,
			-1.35
		]
	];
	const FLARE_TILT = .3;
	const frontNormal = (z, front) => {
		if (front === -3.7) return [
			0,
			-1,
			0
		];
		const slopes = courses.filter(([lowZ, lowFront, highZ]) => lowFront !== -3.7 && (lowZ === z || highZ === z)).map(([lowZ, lowFront, highZ, highFront]) => (highFront - lowFront) / (highZ - lowZ));
		const lean = FLARE_TILT * slopes.reduce((sum, slope) => sum + slope, 0) / slopes.length, len = Math.hypot(1, lean);
		return [
			0,
			-1 / len,
			lean / len
		];
	};
	for (const [za, fa, zb, fb] of courses) {
		const low = ring(za, fa), high = ring(zb, fb);
		const na = frontNormal(za, fa), nb = frontNormal(zb, fb);
		w.triN(low[0], low[1], high[1], na, na, nb, K.stone);
		w.triN(low[0], high[1], high[0], na, nb, nb, K.stone);
		w.quad(low[2], low[3], high[3], high[2], K.stone, [
			0,
			1,
			0
		]);
		w.quad(low[3], low[0], high[0], high[3], K.stone, [
			-1,
			0,
			0
		]);
		w.quad(low[1], low[2], high[2], high[1], K.stone, [
			1,
			0,
			0
		]);
		if (za === shaftZ0) w.quad(high[0], high[1], high[2], high[3], K.stone, [
			0,
			0,
			1
		]);
	}
	w.box(-1.8, 1.8, -1.5, 1.5, z0 - .3, z0, K.stone, { bottom: true });
	const sy = -3, sz = zk;
	w.frustum(0, sy, .34, .8, sz, .52, .98, sz + .32, K.bronze, { bottom: true });
	w.frustum(0, sy, .5, .92, sz + .32, .3, .6, sz + .68, K.bronze, { bottom: true });
	tube(w, [[
		0,
		sy,
		sz + .66,
		.04,
		.04
	], [
		0,
		sy,
		sz + 1,
		.03,
		.03
	]], K.bronze, {
		sides: 6,
		steps: 2,
		cap: 1
	});
	tube(w, [
		[
			0,
			-3.95,
			sz + .3,
			.09,
			.09
		],
		[
			0,
			-4.12,
			sz + .46,
			.09,
			.09
		],
		[
			0,
			-4.24,
			sz + .6,
			.1,
			.12
		]
	], K.bronze, {
		sides: 8,
		cap: 2
	});
	for (const x of [-3.4, 3.4]) {
		const dy = -3, dz = YI.plinth;
		w.box(x - .5, x + .5, -3.18, -2.82, dz, dz + .22, K.stone, { bottom: true });
		tube(w, [
			[
				x - .42,
				dy,
				dz + .72,
				.34,
				.34
			],
			[
				x,
				dy,
				dz + .72,
				.46,
				.46
			],
			[
				x + .42,
				dy,
				dz + .72,
				.34,
				.34
			]
		], K.bronze, {
			sides: 16,
			steps: 8,
			cap: 0
		});
		for (const side of [-1, 1]) tube(w, [[
			x + side * .44,
			dy,
			dz + .72,
			.35,
			.35
		], [
			x + side * .48,
			dy,
			dz + .72,
			.35,
			.35
		]], K.trim, {
			sides: 16,
			steps: 1,
			cap: 0
		});
	}
	w.dz = z0;
	const fold = (v, u) => {
		const tier = v * 4 % 1 * .07 * (1 - v), groove = -.09 * Math.exp(-(((u - .75) / .028) ** 2)) * (1 - v * .6), panel = .035 * Math.sin(u * Math.PI * 2 * 5) * (1 - v) ** 1.2;
		return v < .62 ? tier + groove + panel : 0;
	};
	body(w, [
		[
			0,
			0,
			.22,
			1.4,
			.98
		],
		[
			0,
			0,
			1,
			1.22,
			.86
		],
		[
			0,
			0,
			2,
			.94,
			.66
		],
		[
			0,
			0,
			2.75,
			.68,
			.52
		],
		[
			0,
			0,
			3.08,
			.62,
			.48
		],
		[
			0,
			0,
			3.6,
			.8,
			.52
		],
		[
			0,
			0,
			4.15,
			.98,
			.55
		],
		[
			0,
			0,
			4.5,
			.8,
			.46
		],
		[
			0,
			0,
			4.72,
			.3,
			.28
		]
	], K.bronze, {
		cols: 32,
		rows: 36,
		fold
	});
	body(w, [[
		0,
		0,
		2.9,
		.7,
		.56
	], [
		0,
		0,
		3.1,
		.7,
		.56
	]], K.bronze, {
		cols: 28,
		rows: 2
	});
	body(w, [
		[
			0,
			.42,
			2,
			.6,
			.32
		],
		[
			0,
			.38,
			3,
			.66,
			.4
		],
		[
			0,
			.2,
			4.2,
			.76,
			.42
		]
	], K.bronze, {
		cols: 20,
		rows: 8
	});
	for (const x of [-.62, .62]) ellipsoid(w, [
		x,
		-.72,
		.13
	], [
		.3,
		.62,
		.18
	], K.bronze, { yaw: x * .35 }, [6, 10]);
	for (const side of [-1, 1]) ellipsoid(w, [
		side * 1.04,
		0,
		4.4
	], [
		.56,
		.46,
		.28
	], K.bronze, { roll: side * .45 }, [8, 14]);
	ellipsoid(w, [
		0,
		-.04,
		4.66
	], [
		.44,
		.36,
		.13
	], K.bronze, {}, [6, 12]);
	const tip = [
		-.98,
		-.72,
		.08
	], pommel = [
		-1.8,
		-.86,
		5.34
	];
	const on = (t, rx, ry) => [
		tip[0] + (pommel[0] - tip[0]) * t,
		tip[1] + (pommel[1] - tip[1]) * t,
		tip[2] + (pommel[2] - tip[2]) * t,
		rx,
		ry
	];
	tube(w, [
		on(0, .07, .12),
		on(.08, .085, .15),
		on(.6, .09, .16),
		on(.8, .085, .14)
	], K.bronze, {
		sides: 10,
		steps: 10,
		cap: 1
	});
	tube(w, [
		on(.83, .07, .07),
		on(.92, .085, .085),
		on(.985, .075, .075)
	], K.bronze, {
		sides: 10,
		steps: 4,
		cap: 2
	});
	ellipsoid(w, [
		on(.815, 0, 0)[0],
		on(.815, 0, 0)[1],
		on(.815, 0, 0)[2]
	], [
		.34,
		.14,
		.07
	], K.bronze, { roll: -.15 }, [6, 12]);
	ellipsoid(w, [
		pommel[0],
		pommel[1],
		pommel[2]
	], [
		.1,
		.1,
		.09
	], K.bronze, {}, [6, 8]);
	const grip = on(.715, 0, 0);
	tube(w, [
		[
			-1,
			0,
			4.28,
			.34,
			.34
		],
		[
			-1.48,
			.02,
			3.82,
			.32,
			.32
		],
		[
			-1.66,
			-.12,
			3.5,
			.3,
			.29
		],
		[
			-1.62,
			-.5,
			3.68,
			.23,
			.22
		],
		[
			grip[0],
			grip[1] + .1,
			grip[2],
			.17,
			.17
		]
	], K.bronze, { sides: 12 });
	ellipsoid(w, [
		grip[0],
		grip[1],
		grip[2]
	], [
		.22,
		.21,
		.2
	], K.bronze, {}, [6, 10]);
	tube(w, [
		[
			1,
			0,
			4.28,
			.34,
			.34
		],
		[
			1.55,
			.04,
			4.02,
			.32,
			.32
		],
		[
			1.86,
			.04,
			3.72,
			.3,
			.3
		],
		[
			1.45,
			-.16,
			3.38,
			.24,
			.23
		],
		[
			.88,
			-.3,
			3.2,
			.17,
			.17
		]
	], K.bronze, { sides: 12 });
	ellipsoid(w, [
		.8,
		-.32,
		3.18
	], [
		.2,
		.18,
		.17
	], K.bronze, {}, [6, 10]);
	ellipsoid(w, [
		0,
		-.1,
		5.1
	], [
		.33,
		.32,
		.4
	], K.bronze, {}, [10, 14]);
	ellipsoid(w, [
		0,
		-.4,
		5.1
	], [
		.05,
		.07,
		.11
	], K.bronze, { pitch: .15 }, [5, 8]);
	tube(w, [
		[
			0,
			-.3,
			4.86,
			.17,
			.07
		],
		[
			0,
			-.38,
			4.66,
			.11,
			.05
		],
		[
			0,
			-.42,
			4.5,
			.04,
			.03
		]
	], K.bronze, {
		sides: 8,
		steps: 6,
		cap: 1
	});
	body(w, [
		[
			0,
			.02,
			5.3,
			.5,
			.5
		],
		[
			0,
			.02,
			5.4,
			.44,
			.46
		],
		[
			0,
			.02,
			5.68,
			.39,
			.41
		],
		[
			0,
			.02,
			5.9,
			.26,
			.28
		],
		[
			0,
			.02,
			6.04,
			.1,
			.1
		]
	], K.bronze, {
		cols: 20,
		rows: 14
	});
	ellipsoid(w, [
		0,
		.02,
		6.05
	], [
		.1,
		.1,
		.07
	], K.bronze, {}, [4, 8]);
	tube(w, [
		[
			0,
			.02,
			6.02,
			.045,
			.045
		],
		[
			0,
			.02,
			6.26,
			.035,
			.035
		],
		[
			0,
			.02,
			6.47,
			.02,
			.02
		]
	], K.bronze, {
		sides: 6,
		steps: 4,
		cap: 1
	});
	for (const side of [-1, 1]) tube(w, [
		[
			0,
			.02,
			6.12,
			.03,
			.03
		],
		[
			side * .12,
			.02,
			6.2,
			.028,
			.028
		],
		[
			side * .13,
			.02,
			6.38,
			.018,
			.018
		]
	], K.bronze, {
		sides: 6,
		steps: 4,
		cap: 1
	});
	loft(w, 6, 12, (v, u) => {
		const theta = u * Math.PI, flare = 1 + (1 - v) ** 1.4 * .85;
		return [
			Math.cos(theta) * .46 * flare,
			Math.sin(theta) * .44 * (1 + (1 - v) * .45) + .02,
			4.62 + v * .74
		];
	}, K.bronze, { closed: false });
	w.dz = 0;
}
var SEJONG = {
	baseTop: 4.2,
	total: 10.4
};
function buildSejong(w) {
	const zb = SEJONG.baseTop, G = K.gilt;
	w.frustum(0, 0, 4.25, 3.1, 0, 2.7, 2.1, zb, K.stone, { bottom: true });
	for (const [x, kind] of [
		[-3.2, 0],
		[0, 1],
		[3.2, 2]
	]) {
		const y = -5.4;
		w.box(x - .55, x + .55, -5.95, -4.8500000000000005, 0, .85, K.stone, { bottom: true });
		if (kind === 0) {
			bowl(w, [
				x,
				y,
				1.45
			], .55, .07, G, [6, 20]);
			tube(w, [
				[
					x - .02,
					-5.1000000000000005,
					1.42,
					.025,
					.025
				],
				[
					x - .02,
					-5.42,
					1.07,
					.025,
					.025
				],
				[
					x - .02,
					-5.7,
					1,
					.025,
					.025
				]
			], G, {
				sides: 6,
				steps: 4,
				cap: 1
			});
		} else if (kind === 1) cup(w, [
			x,
			y,
			.85
		], .27, .045, .7, G, 20);
		else {
			ellipsoid(w, [
				x,
				y,
				1.5
			], [
				.14,
				.14,
				.14
			], G, {}, [6, 10]);
			torus(w, [
				x,
				y,
				1.5
			], .46, .028, G, {}, [4, 24]);
			torus(w, [
				x,
				y,
				1.5
			], .42, .028, G, { pitch: Math.PI / 2 }, [4, 24]);
			torus(w, [
				x,
				y,
				1.5
			], .38, .028, G, {
				pitch: Math.PI / 2,
				yaw: Math.PI / 2
			}, [4, 24]);
			torus(w, [
				x,
				y,
				1.5
			], .5, .03, G, { roll: .6 }, [4, 24]);
		}
	}
	w.dz = zb;
	w.box(-1.45, 1.45, -2.25, -1.1, 0, .8, G, { bottom: true });
	for (const x of [
		-1.05,
		-.35,
		.35,
		1.05
	]) w.box(x - .29, x + .29, -2.3, -2.25, .12, .68, G, {});
	w.box(-2.15, 2.15, -1.1, 1.4, 0, 2.15, G, { bottom: true });
	w.box(-2.2, 2.2, -1.15, 1.4, 2.15, 2.3, G, { bottom: true });
	for (const side of [-1, 1]) {
		w.box(Math.min(side * 1.72, side * 2.1), Math.max(side * 1.72, side * 2.1), -1.05, 1.4, 2.3, 3.4, G, {});
		w.box(Math.min(side * 1.66, side * 2.16), Math.max(side * 1.66, side * 2.16), -1.12, 1.4, 3.4, 3.55, G, { bottom: true });
		tube(w, [
			[
				side * 1.98,
				-1.05,
				3.5,
				.1,
				.1
			],
			[
				side * 2.12,
				-1.3,
				3.54,
				.1,
				.1
			],
			[
				side * 2.2,
				-1.46,
				3.5,
				.12,
				.12
			]
		], G, {
			sides: 8,
			cap: 2
		});
		ellipsoid(w, [
			side * 2.21,
			-1.56,
			3.5
		], [
			.15,
			.21,
			.14
		], G, { yaw: side * .4 }, [6, 10]);
	}
	w.box(-2.1, 2.1, 1, 1.4, 2.3, 3.55, G, {});
	w.frustum(0, 1.2, 2.1, .2, 3.55, 1.5, .2, 3.82, G, {});
	const drape = (v, u) => .04 * Math.sin(u * Math.PI * 2 * 11 + v * 1.5) * (1 - v) ** 1.2 - .05 * Math.exp(-(((u - .75) / .02) ** 2)) * (1 - v);
	body(w, [
		[
			0,
			-1.08,
			.8,
			1.7,
			1.14
		],
		[
			0,
			-1.08,
			1.5,
			1.64,
			1.1
		],
		[
			0,
			-1.02,
			2.3,
			1.45,
			1.02
		],
		[
			0,
			-.9,
			2.8,
			1.28,
			.95
		],
		[
			0,
			-.78,
			3.02,
			1,
			.8
		]
	], G, {
		cols: 40,
		rows: 20,
		fold: drape
	});
	for (const x of [-.95, .95]) ellipsoid(w, [
		x,
		-2.02,
		.92
	], [
		.24,
		.3,
		.15
	], G, {}, [5, 10]);
	body(w, [
		[
			0,
			.05,
			2.3,
			1.3,
			.9
		],
		[
			0,
			.05,
			2.9,
			1.08,
			.76
		],
		[
			0,
			.05,
			3.36,
			.98,
			.66
		],
		[
			0,
			.05,
			3.9,
			1.06,
			.62
		],
		[
			0,
			.05,
			4.36,
			1.02,
			.52
		],
		[
			0,
			.05,
			4.6,
			.6,
			.4
		],
		[
			0,
			.05,
			4.74,
			.3,
			.28
		]
	], G, {
		cols: 36,
		rows: 22
	});
	body(w, [[
		0,
		.03,
		3.28,
		1.03,
		.7
	], [
		0,
		.03,
		3.46,
		1.03,
		.7
	]], G, {
		cols: 32,
		rows: 2
	});
	ellipsoid(w, [
		0,
		-.25,
		4.62
	], [
		.5,
		.22,
		.16
	], G, {}, [6, 14]);
	tube(w, [
		[
			-.9,
			.02,
			4.22,
			.32,
			.33
		],
		[
			-1.4,
			-.22,
			3.9,
			.35,
			.4
		],
		[
			-1.56,
			-.62,
			3.66,
			.34,
			.44
		]
	], G, { sides: 14 });
	tube(w, [
		[
			-1.56,
			-.55,
			3.52,
			.3,
			.52
		],
		[
			-1.5,
			-1.15,
			3.66,
			.25,
			.54
		],
		[
			-1.44,
			-1.62,
			3.9,
			.17,
			.46
		]
	], G, {
		sides: 12,
		steps: 8
	});
	tube(w, [[
		-1.44,
		-1.6,
		4.2,
		.13,
		.13
	], [
		-1.4,
		-1.86,
		4.36,
		.11,
		.11
	]], G, {
		sides: 8,
		steps: 2,
		cap: 1
	});
	ellipsoid(w, [
		-1.38,
		-1.97,
		4.5
	], [
		.21,
		.08,
		.22
	], G, { pitch: -.45 }, [6, 12]);
	for (const fx of [
		-.15,
		-.05,
		.05,
		.15
	]) tube(w, [[
		-1.38 + fx,
		-2.05,
		4.64,
		.045,
		.045
	], [
		-1.38 + fx * 1.25,
		-2.14,
		4.84 - Math.abs(fx) * .3,
		.035,
		.035
	]], G, {
		sides: 6,
		steps: 2,
		cap: 1
	});
	tube(w, [[
		-1.56,
		-1.95,
		4.46,
		.05,
		.05
	], [
		-1.68,
		-2.02,
		4.6,
		.04,
		.04
	]], G, {
		sides: 6,
		steps: 2,
		cap: 1
	});
	tube(w, [
		[
			.9,
			.02,
			4.22,
			.32,
			.33
		],
		[
			1.43,
			-.15,
			3.85,
			.35,
			.4
		],
		[
			1.58,
			-.5,
			3.4,
			.34,
			.42
		],
		[
			1.4,
			-.95,
			3.22,
			.22,
			.3
		]
	], G, { sides: 14 });
	ellipsoid(w, [
		1.52,
		-.62,
		2.92
	], [
		.34,
		.4,
		.5
	], G, { roll: .1 }, [8, 12]);
	ellipsoid(w, [
		1.2,
		-1.12,
		3.24
	], [
		.2,
		.16,
		.1
	], G, {}, [5, 10]);
	for (const [center, half, pose] of [[
		[
			.9,
			-1.34,
			3.36
		],
		[
			.68,
			.6,
			.11
		],
		{
			roll: -.5,
			yaw: .08
		}
	], [
		[
			1.82,
			-1.3,
			3.66
		],
		[
			.4,
			.6,
			.09
		],
		{
			roll: .16,
			yaw: .08
		}
	]]) {
		slab(w, center, half, G, pose);
		const lift = rotate([
			0,
			0,
			half[2] + .015
		], pose);
		slab(w, [
			center[0] + lift[0],
			center[1] + lift[1],
			center[2] + lift[2]
		], [
			half[0] - .05,
			half[1] - .05,
			.015
		], K.cream, pose);
	}
	tube(w, [[
		0,
		.02,
		4.6,
		.26,
		.25
	], [
		0,
		0,
		4.86,
		.25,
		.24
	]], G, {
		sides: 12,
		cap: 1
	});
	ellipsoid(w, [
		0,
		-.05,
		5.2
	], [
		.39,
		.41,
		.43
	], G, {}, [10, 16]);
	ellipsoid(w, [
		0,
		-.45,
		5.2
	], [
		.07,
		.1,
		.14
	], G, { pitch: .15 }, [5, 8]);
	for (const side of [-1, 1]) {
		ellipsoid(w, [
			side * .17,
			-.39,
			5.37
		], [
			.12,
			.05,
			.035
		], G, {}, [4, 6]);
		ellipsoid(w, [
			side * .17,
			-.4,
			5.29
		], [
			.075,
			.04,
			.03
		], G, {}, [4, 6]);
		tube(w, [[
			side * .03,
			-.45,
			5.06,
			.04,
			.03
		], [
			side * .21,
			-.38,
			4.99,
			.025,
			.02
		]], G, {
			sides: 6,
			steps: 2,
			cap: 1
		});
		ellipsoid(w, [
			side * .39,
			0,
			5.2
		], [
			.05,
			.08,
			.14
		], G, {}, [5, 8]);
	}
	tube(w, [
		[
			0,
			-.33,
			4.93,
			.2,
			.1
		],
		[
			0,
			-.4,
			4.78,
			.14,
			.08
		],
		[
			0,
			-.44,
			4.55,
			.04,
			.03
		]
	], G, {
		sides: 8,
		steps: 6,
		cap: 1
	});
	body(w, [
		[
			0,
			-.02,
			5.46,
			.41,
			.45
		],
		[
			0,
			-.02,
			5.7,
			.4,
			.44
		],
		[
			0,
			0,
			5.86,
			.32,
			.36
		],
		[
			0,
			.02,
			5.95,
			.16,
			.2
		]
	], G, {
		cols: 22,
		rows: 8
	});
	body(w, [
		[
			0,
			.16,
			5.6,
			.36,
			.3
		],
		[
			0,
			.16,
			5.92,
			.34,
			.28
		],
		[
			0,
			.16,
			6.06,
			.26,
			.2
		],
		[
			0,
			.16,
			6.1,
			.12,
			.1
		]
	], G, {
		cols: 18,
		rows: 8
	});
	for (const side of [-1, 1]) ellipsoid(w, [
		side * .11,
		.3,
		6.07
	], [
		.075,
		.04,
		.13
	], G, { pitch: .2 }, [6, 8]);
	w.dz = 0;
}
export { buildSejong, buildYiSunsin };
