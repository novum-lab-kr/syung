import { buildingBaseM, buildingHeightM, nearBox } from "../map/building_props.mjs";
import { createTileReader } from "../map/tile_stamp.mjs";
import { wirePaper } from "../lib/paper_grain.mjs";
import { shaderLook, styledShaders } from "../lib/shader_look.mjs";
// web/trains/draw.mts
var TRAIN_VS = `#version 300 es
in vec3 a_pos;in vec2 a_local;in vec4 a_info;in vec3 a_color;in float a_face;
uniform mat4 u_matrix;uniform vec2 u_offset;uniform float u_shadow;
out vec2 v_local;flat out vec4 v_info;flat out vec3 v_color;flat out float v_face;
void main(){v_local=a_local;v_info=a_info;v_color=a_color;v_face=a_face;
  bool beam=a_face>5.5;   // headlight beam and selection ripple keep their own height in the ground pass and ignore the sun offset
  gl_Position=u_matrix*vec4(a_pos.xy+(beam?vec2(0.):u_offset),beam||u_shadow<.5?a_pos.z:0.,1.);}`;
var TRAIN_FS = `#version 300 es
precision highp float;
in vec2 v_local;flat in vec4 v_info;flat in vec3 v_color;flat in float v_face;
uniform float u_shadow,u_glow,u_time,u_alpha;out vec4 outColor;
float box(vec2 p,vec2 b){vec2 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,q.y),0.);}
float ink(float d){float a=max(.18,fwidth(d)*.65);return 1.-smoothstep(-a,a,d);}
float rect(vec2 p,vec2 c,vec2 b){return ink(box(p-c,b));}
float stroke(float d,float w){return ink(abs(d)-w);}
void shade(){
  float L=v_info.x,W=v_info.y,kind=mod(v_info.z,4.),carPx=v_info.w,H=W*.68;
  bool front=mod(kind,2.)>.5,back=kind>1.5;
  vec2 p=v_local;vec3 col;float alpha=1.;
  float endX=min(back?p.x:1e5,front?L-p.x:1e5);
  bool lead=front&&L-p.x<=endX+.001;   // nearer the running end → the cab that leads
  float nose=W*.48,halfW=W*.5;
  float localL=carPx>0.?carPx:L;
  float detail=smoothstep(W*1.1,W*2.5,localL);
  // Rounded cab corners only: inter-car ends remain square. Signed distance in pixels.
  float radius=W*.36;
  vec2 cab=vec2(radius-endX,abs(p.y)-(halfW-radius));
  float rounded=length(max(cab,0.))+min(max(cab.x,cab.y),0.)-radius;
  float edge=max(max(-p.x,p.x-L),max(abs(p.y)-halfW,rounded));
  if(v_face>6.5){
    // selected train: one calm line-colour pulse, like the my-location pulse, under every train body
    if(u_shadow<.5)discard;
    float R=W*3.4,d=length(p),k=clamp(fract(u_time/2.4)/.75,0.,1.),r=mix(W*.7,R,1.-(1.-k)*(1.-k)),fade=1.-k;
    float a=(1.-smoothstep(r-1.5,r+.5,d))*fade*.36+ink(abs(d-r)-1.)*fade*.22;
    outColor=vec4(v_color*a,a);return;
  }
  if(v_face>5.5){
    // headlight beam on the ground ahead of the leading cab, drawn with the ground shadows
    if(u_shadow<.5)discard;
    // two cones, one from each headlight, spreading slightly outward
    float len=W*3.4,u=p.x/len,yc=W*.27*(1.+.8*u),hw=W*(.09+.5*u);
    float cone=max(1.-smoothstep(.35,1.,abs(p.y-yc)/hw),1.-smoothstep(.35,1.,abs(p.y+yc)/hw));
    float a=pow(1.-u,1.6)*cone*u_glow*(1.+.8*(1.-smoothstep(0.,.12,u)));   // brightest right at the lamps
    outColor=vec4(vec3(1.,.95,.78)*a,a*.8);return;
  }
  if(u_shadow>.5){if(v_face>.5)discard;float a=(1.-smoothstep(-.4,2.4,edge))*.22;outColor=vec4(vec3(.09,.13,.16)*a,a);return;}
  if(v_face<.5){
    alpha=ink(edge);if(alpha<=0.)discard;
    float ay=abs(p.y),x=carPx>0.?mod(p.x,carPx):p.x;
    col=mix(vec3(.88,.91,.92),vec3(.60,.66,.70),smoothstep(W*.24,halfW,ay));
    // Raised roof shoulder and a continuous line-colour cant rail remain legible from above.
    col=mix(col,vec3(.97,.98,.98),stroke(ay-(halfW-1.9),.20));
    col=mix(col,v_color,ink(abs(ay-(halfW-.95))-.70));
    // Roof-edge glimpses of the window/door rhythm, never a stretched bitmap.
    float pitch=localL/4.,door=abs(mod(x+pitch*.5,pitch)-pitch*.5);
    float rim=ink(abs(ay-(halfW-.26))-.25);
    col=mix(col,door<min(1.1,pitch*.16)?vec3(.72,.78,.80):vec3(.12,.23,.28),rim*detail);
    vec3 cleanRoof=col;
    if(detail>0.){
      // Two low-profile air-conditioning packs with end grilles and a circular fan.
      float cx=x<localL*.5?localL*.29:localL*.71;
      vec2 q=vec2(x-cx,p.y);vec2 size=vec2(min(5.7,localL*.105),W*.235);
      col=mix(col,vec3(.46,.53,.57),rect(q,vec2(.35,.4),size+vec2(.35)));
      col=mix(col,vec3(.75,.80,.82),rect(q,vec2(0),size));
      float unitMask=rect(q,vec2(0),size-vec2(.65));
      float grille=stroke(mod(q.x+30.,1.45)-.725,.17);
      col=mix(col,vec3(.43,.52,.57),unitMask*grille*.8);
      float fan=length(q-vec2(-size.x*.35,0.));
      col=mix(col,vec3(.61,.68,.71),ink(fan-W*.135));
      col=mix(col,vec3(.36,.44,.49),stroke(fan-W*.115,.2));
      col=mix(col,vec3(.35,.43,.47),ink(fan-.4));
      // Longitudinal ribs and central roof hatch.
      col=mix(col,vec3(.66,.72,.75),stroke(ay-W*.29,.17));
      col=mix(col,vec3(.66,.72,.75),rect(vec2(x,p.y),vec2(localL*.5,0),vec2(1.5,W*.18))*.75);
      if(v_info.z>3.5){
        vec2 q=vec2(x-localL*.5,p.y);float diamond=abs(q.x)/2.8+abs(q.y)/2.;
        col=mix(col,vec3(.23,.29,.32),stroke(diamond-1.,.16));
        col=mix(col,vec3(.19,.24,.27),rect(q,vec2(0),vec2(.4,W*.29)));
      }
    }
    col=mix(cleanRoof,col,detail);
    float hatch=smoothstep(W*.75,W*1.3,localL)*(1.-detail);
    col=mix(col,vec3(.68,.75,.78),rect(vec2(x,p.y),vec2(localL*.5,0),vec2(localL*.16,W*.16))*hatch*.55);
    // At icon scale seams stop at the shoulders; no transverse ladder rungs.
    if(carPx>0.&&p.x>nose+1.&&p.x<L-nose-1.){
      float joint=abs(mod(p.x+carPx*.5,carPx)-carPx*.5);
      float seams=smoothstep(W*.8,W*1.5,carPx);
      float shoulder=smoothstep(W*.22,W*.36,ay);
      col=mix(col,vec3(.40,.49,.53),ink(joint-.25)*seams*mix(shoulder,.55,detail));
    }
    if(endX<nose+.7){
      vec3 body=col;
      if(lead){
        // Leading cab: coloured nose apron, sloping dark glass, destination display, bright headlights.
        col=mix(v_color,vec3(.82,.88,.89),.10);
        float glass=rect(vec2(endX,p.y),vec2(nose*.66,0),vec2(nose*.24,W*.32));
        col=mix(col,vec3(.055,.13,.18),glass);
        col=mix(col,vec3(.30,.43,.49),glass*rect(vec2(endX,p.y),vec2(nose*.73,-W*.13),vec2(.28,W*.18)));
        col=mix(col,vec3(.12,.19,.23),stroke(p.y,.16)*glass*detail);
        col=mix(col,vec3(.96,.66,.20),rect(vec2(endX,p.y),vec2(nose*.89,0),vec2(.22,W*.12))*detail);
        col=mix(col,vec3(1.,.98,.82),rect(vec2(endX,abs(p.y)),vec2(nose*.22,W*.27),vec2(max(.5,nose*.12),W*.09)));
      }else{
        // Tail: plain stainless end, narrow rear window, large red tail lights.
        col=mix(body,vec3(.80,.85,.87),.35);
        col=mix(col,vec3(.14,.22,.27),rect(vec2(endX,p.y),vec2(nose*.62,0),vec2(nose*.14,W*.22)));
        col=mix(col,vec3(.95,.12,.10),rect(vec2(endX,abs(p.y)),vec2(nose*.22,W*.27),vec2(max(.5,nose*.12),W*.09)));
      }
      col=mix(body,col,1.-smoothstep(nose-.15,nose+.55,endX));
    }
    col=mix(col,vec3(.24,.32,.36),1.-ink(max(abs(p.y)-halfW,rounded)+.34));
  }else if(v_face<1.5){
    // Local x follows the rigid car, local y is actual height. Four double sliding doors.
    float z=p.y,localL=carPx>0.?carPx:L,x=carPx>0.?mod(p.x,carPx):p.x;
    col=mix(vec3(.51,.59,.63),vec3(.81,.85,.86),z/H);
    col=mix(col,vec3(.17,.23,.26),1.-smoothstep(1.,1.45,z));
    float pitch=localL/4.,cell=mod(x,pitch)-pitch*.5;
    float doorW=min(W*.45,localL*.083),door=abs(cell);
    float windowBand=rect(vec2(x,z),vec2(localL*.5,H*.69),vec2(localL*.5-.9,H*.165));
    col=mix(col,vec3(.12,.23,.29),windowBand);
    // Silver window pillars split the passenger glazing into individual panes.
    float pillar=ink(abs(abs(cell)-pitch*.34)-.32);
    col=mix(col,vec3(.68,.75,.78),windowBand*pillar);
    col=mix(col,vec3(.37,.51,.58),windowBand*ink(abs(z-H*.79)-.25)*.75);
    col=mix(col,v_color,ink(abs(z-H*.39)-H*.085));
    float doorMask=rect(vec2(cell,z),vec2(0,H*.52),vec2(doorW*.5,H*.37));
    col=mix(col,vec3(.43,.52,.56),doorMask);
    col=mix(col,vec3(.78,.83,.84),rect(vec2(cell,z),vec2(0,H*.52),vec2(max(.2,doorW*.5-.38),H*.37-.28)));
    col=mix(col,v_color,doorMask*ink(abs(z-H*.39)-H*.085));
    float doorGlass=rect(vec2(abs(cell),z),vec2(doorW*.25,H*.70),vec2(max(.15,doorW*.18),H*.12));
    col=mix(col,vec3(.09,.21,.27),doorGlass);
    col=mix(col,vec3(.34,.43,.47),doorMask*stroke(cell,.17));
    col=mix(col,vec3(.93,.95,.95),ink(abs(z-(H-.30))-.23));
    col=mix(col,vec3(.40,.49,.54),ink(abs(z-1.75)-.15));
    if(endX<nose+1.){
      if(lead){   // coloured cab sides only at the leading end
        col=mix(vec3(.67,.74,.77),v_color,ink(abs(z-H*.39)-H*.085));
        col=mix(col,v_color,.55*(1.-smoothstep(H*.55,H*.6,z)));
        col=mix(col,vec3(.08,.19,.25),rect(vec2(endX,z),vec2(nose*.9,H*.72),vec2(nose*.52,H*.16)));
      }else col=mix(col,vec3(.08,.19,.25),rect(vec2(endX,z),vec2(nose*.9,H*.72),vec2(nose*.3,H*.12)));
      if(z<1.4)col=vec3(.16,.22,.25);
    }
    vec3 simpleSide=mix(vec3(.65,.72,.75),v_color,ink(abs(z-H*.45)-H*.15));
    simpleSide=mix(simpleSide,vec3(.13,.24,.29),ink(abs(z-H*.74)-H*.13));
    col=mix(simpleSide,col,detail);
    if(carPx>0.)col=mix(col,vec3(.34,.42,.46),ink(min(x,carPx-x)-.25)*detail);
  }else if(v_face<3.5){
    // End wall under the raked windscreen: coloured mask, lights, coupler and anti-climber.
    float z=p.y;col=v_face<2.5?mix(v_color,vec3(.12,.20,.24),.14):vec3(.74,.80,.82);   // coloured mask at the front, stainless at the tail
    col=mix(col,vec3(.73,.79,.81),ink(abs(z-1.6)-.5));
    col=mix(col,vec3(.13,.19,.23),1.-smoothstep(.6,1.1,z));
    vec3 lamp=v_face<2.5?vec3(1.,.98,.80):vec3(1.,.12,.09);
    col=mix(col,vec3(.13,.20,.23),rect(vec2(abs(p.x),z),vec2(W*.31,H*.33),vec2(1.05,.85)));
    col=mix(col,lamp,rect(vec2(abs(p.x),z),vec2(W*.31,H*.33),vec2(.9,.6)));
    col=mix(col,vec3(.15,.21,.24),rect(p,vec2(0,.85),vec2(.9,.5)));
  }else if(v_face>4.5){
    col=vec3(.55,.63,.67);
    col=mix(col,vec3(.16,.22,.25),rect(p,vec2(0,H*.47),vec2(W*.30,H*.40)));
    col=mix(col,vec3(.34,.41,.44),stroke(abs(p.x)-W*.25,.2));
  }else{
    // Recessed rubber bellows; fine ribs distinguish the joint from an empty gap.
    col=mix(vec3(.17,.23,.26),vec3(.38,.44,.47),stroke(mod(p.x+30.,.85)-.425,.14));
  }
  outColor=vec4(col*alpha,alpha);
}
// u_alpha: a train behind a building shows through it like through the map's translucent buildings
void main(){shade();outColor*=u_alpha;}`;
var RIDE_RIPPLE_MS = 125;
var COVER_RUN_M = 75;
var NOSE_Z = .3;
function secondsToDist({ phases, seq, cum }, dist, elapsed, paced = false) {
	let at = -elapsed;
	for (const { from, to, k0, k1, dur, ease } of phases) {
		if (from !== to && k1 > k0) {
			const i = Math.max(0, seq.indexOf(from)), len = (cum[i + 1] ?? cum[i]) - cum[i], want = (dist - cum[i]) / (len || 1);
			if (want <= k1) {
				if (paced || want <= k0) return at;
				const share = (want - k0) / (k1 - k0), run = (u) => ease === "both" ? u * u * (3 - 2 * u) : ease === "in" ? u * u : ease === "out" ? 1 - (1 - u) * (1 - u) : u;
				let early = 0, late = 1;
				for (let n = 0; n < 24; n++) {
					const u = (early + late) / 2;
					if (run(u) < share) early = u;
					else late = u;
				}
				return at + late * dur;
			}
		}
		at += dur;
		if (at === Infinity) break;
	}
	return Infinity;
}
var ARRIVE_RETRY_MS = 1e3;
var ARRIVE_MOVING_MS = 250;
var ARRIVE_LATE_MS = 50;
var WARP_MAX = 20;
function trainLayerClass({ map, JOSEON_STYLE, planner, trainBodyPx, TRAIN_MIN_PX, TRAIN_ICON_RATIO, cityViaduct, laneOffsetPx, maplibregl, trainPose, trackPoint, trainMid, trainNear, mercStop, blendShift, lastPose, toRide, hexRGB, colors, fromRide, coasterCarFrame, smooth, sunPosition, followSoon, trainFrameSoon, TRAIN_FPS, live }) {
	class TrainLayer {
		constructor() {
			this.id = "webgl-trains";
			this.type = "custom";
			this.renderingMode = "3d";
			this.data = /* @__PURE__ */ new Float32Array(131072);
			this.matrix = /* @__PURE__ */ new Float32Array(16);
			this.rgb = /* @__PURE__ */ new Map();
			this.rideTrack = this.c88ride = this.c88 = this.ships = this.units = null;
		}
		kit(look) {
			if (!live.kitReady || !this.gl) return;
			const gl = this.gl;
			if (look === "coaster88" && !this.c88) {
				this.rideTrack = new live.RideTrack();
				this.c88ride = new live.CoasterTrain();
				this.c88 = new live.CoasterTrain();
				this.c88.init(gl);
				this.c88ride.init(gl);
			}
			if (look !== "coaster88" && this.c88) {
				this.c88.dispose(gl);
				this.c88ride.dispose(gl);
				this.rideTrack.dispose(gl);
				this.c88 = this.c88ride = this.rideTrack = null;
				live.CoasterTrain.last = null;
			}
			if (look === "fleet" && !this.ships) {
				this.ships = new live.TurtleShips(JOSEON_STYLE.train?.turtleShip);
				this.ships.init(gl);
			}
			if (look !== "fleet" && this.ships) {
				this.ships.dispose(gl);
				this.ships = null;
				live.TurtleShips.last = null;
			}
			if (look === "units" && !this.units) {
				this.units = new live.UnitConvoy();
				this.units.init(gl);
			}
			if (look !== "units" && this.units) {
				this.units.dispose(gl);
				this.units = null;
				live.UnitConvoy.last = null;
			}
		}
		program(gl) {
			const sh = (type, src) => {
				const s = gl.createShader(type);
				gl.shaderSource(s, src);
				gl.compileShader(s);
				if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
				return s;
			};
			const styled = styledShaders("train", TRAIN_VS, TRAIN_FS);
			this.shaderLook = shaderLook();
			this.p = gl.createProgram();
			const vs = sh(gl.VERTEX_SHADER, styled.vs), fs = sh(gl.FRAGMENT_SHADER, styled.fs);
			gl.attachShader(this.p, vs);
			gl.attachShader(this.p, fs);
			gl.linkProgram(this.p);
			gl.deleteShader(vs);
			gl.deleteShader(fs);
			if (!gl.getProgramParameter(this.p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(this.p));
			wirePaper(gl, this.p);
			this.attr = Object.fromEntries([
				"a_pos",
				"a_local",
				"a_info",
				"a_color",
				"a_face"
			].map((n) => [n, gl.getAttribLocation(this.p, n)]));
			this.uni = Object.fromEntries([
				"u_matrix",
				"u_offset",
				"u_shadow",
				"u_glow",
				"u_time",
				"u_alpha"
			].map((n) => [n, gl.getUniformLocation(this.p, n)]));
		}
		onAdd(map, gl) {
			this.map = map;
			this.program(gl);
			this.b = gl.createBuffer();
			this.gl = gl;
			this.kit(live.settings.trains.look);
		}
		vertex(x, y, z, u, v, face) {
			if (this.used + 13 > this.data.length) {
				const larger = new Float32Array(this.data.length * 2);
				larger.set(this.data);
				this.data = larger;
			}
			const d = this.data, i = this.used, c = this.color;
			this.used += 13;
			d[i] = x - this.ox;
			d[i + 1] = y - this.oy;
			d[i + 2] = z;
			d[i + 3] = u;
			d[i + 4] = v;
			d[i + 5] = this.length;
			d[i + 6] = this.width;
			d[i + 7] = this.kind;
			d[i + 8] = this.carPx;
			d[i + 9] = c[0];
			d[i + 10] = c[1];
			d[i + 11] = c[2];
			d[i + 12] = face;
		}
		corner(x, y, z, u, v, face) {
			const f = this.fr;
			if (f) {
				const X = x * this.unit, Y = y * this.unit, Z = z * this.unit;
				this.vertex(f[0] + f[3] * X + f[6] * Y + f[9] * Z, f[1] + f[4] * X + f[7] * Y + f[10] * Z, f[2] + f[5] * X + f[8] * Y + f[11] * Z, u, v, face);
				return;
			}
			this.vertex(this.cx + (this.tx * x - this.ty * y) * this.unit, this.cy + (this.ty * x + this.tx * y) * this.unit, z * this.unit + this.h0, u, v, face);
		}
		roof(a, b, za, zb, w, face = 0) {
			this.corner(a, -w, za, a, -w, face);
			this.corner(a, w, za, a, w, face);
			this.corner(b, w, zb, b, w, face);
			this.corner(a, -w, za, a, -w, face);
			this.corner(b, w, zb, b, w, face);
			this.corner(b, -w, zb, b, -w, face);
		}
		wall(a, b, za, zb, y, face = 1, yb = y) {
			this.corner(a, y, .65, a, .65, face);
			this.corner(b, yb, .65, b, .65, face);
			this.corner(b, yb, zb, b, zb, face);
			this.corner(a, y, .65, a, .65, face);
			this.corner(b, yb, zb, b, zb, face);
			this.corner(a, y, za, a, za, face);
		}
		cabWall(front, side, H, low = H * .44) {
			const W = this.width, r = W * .36, nose = W * .48;
			let x = 0, y = W * .5 - r, z = low;
			for (let i = 1; i <= 4; i++) {
				const t = i / 4, xx = r * (1 - Math.cos(t * Math.PI / 2)), yy = W * .5 - r + r * Math.sin(t * Math.PI / 2), zz = low + (H - low) * xx / nose;
				this.wall(front ? this.length - x : x, front ? this.length - xx : xx, z, zz, side * y, 1, side * yy);
				x = xx;
				y = yy;
				z = zz;
			}
			this.wall(front ? this.length - r : r, front ? this.length - nose : nose, z, H, side * W * .5);
		}
		ripple(x, y, R) {
			this.cx = x;
			this.cy = y;
			this.tx = 1;
			this.ty = 0;
			this.corner(-R, -R, .2, -R, -R, 7);
			this.corner(R, -R, .2, R, -R, 7);
			this.corner(R, R, .2, R, R, 7);
			this.corner(-R, -R, .2, -R, -R, 7);
			this.corner(R, R, .2, R, R, 7);
			this.corner(-R, R, .2, -R, R, 7);
		}
		beam(L, w) {
			const len = this.width * 3.4, w0 = w * .8, w1 = w * 2.3, zl = .3, zg = .3;
			this.corner(L, -w0, zl, 0, -w0, 6);
			this.corner(L, w0, zl, 0, w0, 6);
			this.corner(L + len, w1, zg, len, w1, 6);
			this.corner(L, -w0, zl, 0, -w0, 6);
			this.corner(L + len, w1, zg, len, w1, 6);
			this.corner(L + len, -w1, zg, len, -w1, 6);
		}
		end(x, w, z, face) {
			this.corner(x, -w, .65, -w, .65, face);
			this.corner(x, w, .65, w, .65, face);
			this.corner(x, w, z, w, z, face);
			this.corner(x, -w, .65, -w, .65, face);
			this.corner(x, w, z, w, z, face);
			this.corner(x, -w, z, -w, z, face);
		}
		render(gl, options) {
			this.kit(live.settings.trains.look);
			if (!live.myLocation && (!live.trainsEnabled || !planner.plans.length) && !(live.settings.sky?.units?.length && live.SkyUnits)) {
				if (this.sky && this.gl) {
					this.sky.dispose(this.gl);
					this.sky = null;
				}
				return;
			}
			const drawTrainsToo = live.trainsEnabled && !live.subwayOff;
			const S = live.settings, K = S.track.kind, look = S.trains.look, c88 = look === "coaster88";
			const icon = K === "ground" && look === "commuter";
			const zoom = map.getZoom(), unit = 1 / (512 * 2 ** zoom), bodyPx = trainBodyPx(zoom), MIN_PX = TRAIN_MIN_PX, MARGIN = 3;
			const CF = c88 && !live.rider.ride ? S.trains.carFit : null, wide = CF ? 1 - (1 - CF.ratio) * smooth(Math.max(0, Math.min(1, (zoom - CF.zoom[0]) / (CF.zoom[1] - CF.zoom[0])))) : 1;
			const lanePx = K !== "ground" ? cityViaduct.train(zoom, bodyPx).lanePx : laneOffsetPx(zoom, bodyPx);
			const band = CF ? cityViaduct.deck(zoom, bodyPx) : null, fit = band ? Math.min(wide, (band.body + 2 * cityViaduct.V.marginPx) / bodyPx) : wide;
			const carLanePx = band ? Math.min(band.lane, Math.max(0, band.lane + band.body * .5 + cityViaduct.V.marginPx - bodyPx * fit)) : lanePx;
			const view = map.getBounds(), lo = maplibregl.MercatorCoordinate.fromLngLat(view.getSouthWest()), hi = maplibregl.MercatorCoordinate.fromLngLat(view.getNorthEast()), pad = (hi.x - lo.x) * .1;
			const O = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()), ox = O.x, oy = O.y;
			this.ox = ox;
			this.oy = oy;
			this.unit = unit;
			this.width = bodyPx;
			this.used = 0;
			this.fr = null;
			this.h0 = 0;
			this.c88?.begin(ox, oy);
			this.c88ride?.begin(ox, oy);
			this.ships?.begin(ox, oy);
			this.units?.begin(ox, oy);
			const bearing = map.getBearing() * Math.PI / 180, camX = -Math.sin(bearing), camY = Math.cos(bearing), pitched = map.getPitch() > .1, H = bodyPx * .68;
			let animating = false, waiting = false, rippling = false;
			const reachOf = (plan, m) => pad + Math.max(plan.cars * plan.carMetres * m, MIN_PX * unit, icon ? bodyPx * TRAIN_ICON_RATIO * unit : 0) / 2 + lanePx * unit;
			const onView = (q, reach) => q.x >= lo.x - reach && q.x <= hi.x + reach && q.y <= lo.y + reach && q.y >= hi.y - reach;
			if (live.myLocation && map.getBounds().contains(live.myLocation)) {
				const q = maplibregl.MercatorCoordinate.fromLngLat(live.myLocation);
				this.color = [
					1,
					.83,
					0
				];
				this.width = 8;
				this.length = 0;
				this.kind = 0;
				this.carPx = 0;
				this.ripple(q.x, q.y, 27.2);
				this.width = bodyPx;
				rippling = true;
			}
			for (const plan of drawTrainsToo ? planner.plans : []) {
				const snap = live.riding(plan), pose = snap ? snap.pose : trainPose(plan);
				if (!snap && (!trainNear(plan, pose.dist) || !live.trainShown(plan, pose.dist))) continue;
				const mid = trainMid(plan, pose.dist), m = mercStop(plan.t.line, plan.seq[0]).meterInMercatorCoordinateUnits();
				this.h0 = K === "viaduct" ? mid.h : 0;
				let shiftX = 0, shiftY = 0;
				const shift = snap ? snap.shift : blendShift(plan, mid);
				if (shift) {
					shiftX = shift[0];
					shiftY = shift[1];
				}
				const previous = lastPose.get(plan.id);
				if (previous) {
					previous.x = mid.x + shiftX;
					previous.y = mid.y + shiftY;
				} else lastPose.set(plan.id, {
					x: mid.x + shiftX,
					y: mid.y + shiftY
				});
				const reach = reachOf(plan, m);
				if (!snap && !onView(mid, reach)) continue;
				const covered = live.coveredFrom !== null && !snap && map.project(new maplibregl.MercatorCoordinate(mid.x + shiftX, mid.y + shiftY).toLngLat()).x - (reach + COVER_RUN_M * m + Math.hypot(shiftX, shiftY)) / unit > live.coveredFrom;
				if (shift && !covered) animating = true;
				if ((pose.moving || snap && trainPose(plan).moving) && !covered) animating = true;
				else waiting = true;
				const n = plan.cars, real = n * plan.carMetres * m, total = icon ? bodyPx * TRAIN_ICON_RATIO * unit : Math.max(real, MIN_PX * unit, c88 ? n * bodyPx * 1.6 * unit : 0) * fit, car = total / n, tail = (K === "coaster" ? toRide(plan, pose.dist) : pose.dist) - total / 2;
				let color = this.rgb.get(plan.t.line);
				if (!color) {
					color = hexRGB(colors[plan.t.line]);
					this.rgb.set(plan.t.line, color);
				}
				this.color = color;
				const P = (d) => {
					const q = trackPoint(plan, K === "coaster" ? fromRide(plan, d) : d);
					q.x += shiftX;
					q.y += shiftY;
					return q;
				};
				if (look === "fleet") {
					const k = Math.max(1, Math.min(n, Math.round(total / unit / (bodyPx * 3.6)))), span = total / k;
					for (let j = 0; j < k; j++) {
						const c = coasterCarFrame(P, tail, span, j, k, unit, bodyPx, lanePx, span * .32);
						if (!c) continue;
						const lead = j === k - 1;
						this.ships?.ship(c.fr, lead ? c.L * 1.25 : c.L, lead ? bodyPx * 1.3 : bodyPx, color, pose.moving, plan.id, {
							kind: lead ? "turtle" : "boat",
							flag: lead,
							line: plan.t.line
						});
					}
					continue;
				}
				if (look === "units") {
					const U = S.trains.units, LW = bodyPx * unit, lead = live.unitLength(U.lead) * LW * 1.15, step = live.unitLength(U.rest) * LW * 1.25;
					const r = Math.max(0, Math.min(12, Math.floor((total - lead) / step))), span = r ? (total - lead) / r : 0, head = tail + total - Math.min(total, lead);
					const one = (d0, len, kind, j) => {
						const c = coasterCarFrame(P, d0, len, 0, 1, unit, bodyPx, lanePx, 0);
						if (c) this.units?.unit(c.fr, c.L, bodyPx, kind, color, pose.moving, plan.id + ":" + j);
					};
					one(head, Math.min(total, lead), U.lead, 0);
					for (let j = 0; j < r; j++) one(tail + j * span, span, U.rest, j + 1);
					continue;
				}
				const ratio = car / unit / bodyPx, separate = !icon && (c88 || ratio >= 1.5);
				const unfold = c88 ? 1 : smooth(Math.max(0, Math.min(1, (ratio - 1.5) / .9))), gap = 1.4 * unit * unfold;
				const far = c88 && !live.rider.ride ? S.trains.farCars : null, shown = far ? Math.min(n, Math.ceil(far.cars + (n - far.cars) * Math.max(0, Math.min(1, (zoom - far.zoom + far.ease) / far.ease)))) : n, skip = n - shown >> 1;
				const start = P(tail), finish = P(tail + total);
				const bends = K === "coaster" || icon ? 1 : Math.max(1, Math.min(n, Math.floor(total / unit / (bodyPx * .8))));
				if (separate) {
					const forward = mid.f[0] * camX + mid.f[1] * camY >= 0;
					for (let k = 0; k < n; k++) {
						const j = forward ? k : n - 1 - k;
						if (j < skip || j >= skip + shown) continue;
						if (c88) {
							const c = coasterCarFrame(P, tail, car, j, n, unit, bodyPx, carLanePx, gap);
							if (c) {
								this.fr = c.fr;
								(snap && snap.j === j ? this.c88ride : this.c88)?.car(c.fr, c.L, bodyPx * fit, color, j === skip + shown - 1, j === skip, plan.id, j, plan.t.line, snap && snap.j === j ? snap.k : -1);
							}
							continue;
						}
						const A = P(tail + j * car + (j ? gap / 2 : 0)), B = P(tail + (j + 1) * car - (j < n - 1 ? gap / 2 : 0));
						if (K === "viaduct") this.h0 = (A.h + B.h) / 2;
						const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy);
						if (len < unit * .1) continue;
						const gl2 = Math.hypot(dx, dy) || 1e-12, tx = dx / gl2, ty = dy / gl2, L = len / unit, off = ((A.off + B.off) / 2 + lanePx) * unit;
						this.cx = A.x - ty * off;
						this.cy = A.y + tx * off;
						this.tx = tx;
						this.ty = ty;
						this.length = L;
						this.carPx = 0;
						const side = -ty * camX + tx * camY >= 0 ? 1 : -1;
						const back = j === 0, front = j === n - 1, panto = /^(1호선|4호선|경의중앙선|수인분당선)$/.test(plan.t.line) && j % 3 === 1;
						this.kind = (front ? 1 : 0) + (back ? 2 : 0) + (panto ? 4 : 0);
						const w = bodyPx / 2, nose = bodyPx * .48, a = back ? nose : 0, b = front ? L - nose : L, low = H * .44;
						if (j && unfold > 0) {
							this.roof(-.7 * unfold, 0, H - .75, H - .75, w * .62, 4);
							if (pitched) this.wall(-.7 * unfold, 0, H - .75, H - .75, side * w * .62, 4);
						}
						if (j < n - 1 && unfold > 0) {
							this.roof(L, L + .7 * unfold, H - .75, H - .75, w * .62, 4);
							if (pitched) this.wall(L, L + .7 * unfold, H - .75, H - .75, side * w * .62, 4);
						}
						if (pitched) {
							const alongCamera = tx * camX + ty * camY;
							if (alongCamera < 0) this.end(0, back ? w - bodyPx * .36 : w, back ? low : H, back ? 3 : 5);
							if (alongCamera > 0 && !front) this.end(L, w, H, 5);
							this.wall(a, b, H, H, side * w);
							if (back) this.cabWall(false, side, H);
							if (front) this.cabWall(true, side, H, NOSE_Z);
						}
						this.roof(a, b, H, H, w);
						if (back) this.roof(0, a, low, H, w);
						if (front) {
							this.roof(b, L, H, NOSE_Z, w);
							this.beam(L, w);
						}
					}
				} else if (bends > 1) {
					const w = bodyPx / 2, nose = bodyPx * .48, low = H * .44, Wm = w + MARGIN, cut = [], dir = [];
					for (let i = 0; i <= bends; i++) {
						const q = P(tail + Math.round(i * n / bends) * car), o = (q.off + lanePx) * unit;
						q.x += q.r[0] * o;
						q.y += q.r[1] * o;
						cut.push(q);
					}
					for (let i = 0; i < bends; i++) {
						const dx = cut[i + 1].x - cut[i].x, dy = cut[i + 1].y - cut[i].y, len = Math.hypot(dx, dy) || 1e-30;
						dir.push([
							dx / len,
							dy / len,
							len
						]);
					}
					const slope = (t, u) => {
						const s = (-t[1] * u[0] + t[0] * u[1]) / (1 + t[0] * u[0] + t[1] * u[1]);
						return Math.max(-1.73, Math.min(1.73, s || 0));
					};
					const forward = mid.f[0] * camX + mid.f[1] * camY >= 0;
					for (let k = 0; k < bends; k++) {
						const j = forward ? k : bends - 1 - k, A = cut[j], [tx, ty, len] = dir[j];
						if (len < unit * .1) continue;
						if (K === "viaduct") this.h0 = (A.h + cut[j + 1].h) / 2;
						const back = j === 0, front = j === bends - 1, cars = Math.round((j + 1) * n / bends) - Math.round(j * n / bends), S = len / unit, carPx = S / cars;
						let sA = back ? 0 : slope(dir[j], dir[j - 1]), sB = front ? 0 : slope(dir[j], dir[j + 1]);
						const squeeze = Wm * (Math.abs(sA) + Math.abs(sB)) / (S * .9);
						if (squeeze > 1) {
							sA /= squeeze;
							sB /= squeeze;
						}
						const c = back ? 0 : carPx * Math.ceil((Math.max(Math.abs(sA) * Wm, nose + 1) + .01) / carPx), L = front ? c + S : c + S + Math.abs(sB) * Wm + nose + 2;
						this.cx = A.x - tx * c * unit;
						this.cy = A.y - ty * c * unit;
						this.tx = tx;
						this.ty = ty;
						this.kind = (front ? 1 : 0) + (back ? 2 : 0);
						this.length = L;
						this.carPx = carPx;
						const X0 = (y) => back ? nose : c - y * sA, X1 = (y) => front ? L - nose : c + S - y * sB, side = -ty * camX + tx * camY >= 0 ? 1 : -1;
						if (pitched) {
							if (back && tx * camX + ty * camY < 0) this.end(0, w - bodyPx * .36, low, 3);
							this.wall(X0(side * w), X1(side * w), H, H, side * w);
							if (back) this.cabWall(false, side, H);
							if (front) this.cabWall(true, side, H, NOSE_Z);
						}
						const a0 = X0(-Wm), a1 = X0(Wm), b0 = X1(-Wm), b1 = X1(Wm);
						this.corner(a0, -Wm, H, a0, -Wm, 0);
						this.corner(a1, Wm, H, a1, Wm, 0);
						this.corner(b1, Wm, H, b1, Wm, 0);
						this.corner(a0, -Wm, H, a0, -Wm, 0);
						this.corner(b1, Wm, H, b1, Wm, 0);
						this.corner(b0, -Wm, H, b0, -Wm, 0);
						if (back) {
							this.roof(0, nose, low, H, Wm);
							this.roof(-3, 0, low, low, Wm);
						}
						if (front) {
							this.roof(L - nose, L, H, NOSE_Z, Wm);
							this.roof(L, L + MARGIN, NOSE_Z, NOSE_Z, Wm);
							this.beam(L, w);
						}
					}
				} else {
					const dx = finish.x - start.x, dy = finish.y - start.y, len = Math.hypot(dx, dy);
					if (len < unit * .1) continue;
					const tx = dx / len, ty = dy / len, off = ((start.off + finish.off) / 2 + lanePx) * unit;
					this.cx = start.x - ty * off;
					this.cy = start.y + tx * off;
					this.tx = tx;
					this.ty = ty;
					this.kind = 3;
					this.length = len / unit;
					this.carPx = this.length / n;
					const L = this.length, w = bodyPx / 2, nose = Math.min(bodyPx * .48, L * .24), low = H * .44;
					const side = -ty * camX + tx * camY >= 0 ? 1 : -1;
					if (pitched) {
						if (tx * camX + ty * camY < 0) this.end(0, w - bodyPx * .36, low, 3);
						this.wall(nose, L - nose, H, H, side * w);
						this.cabWall(false, side, H);
						this.cabWall(true, side, H, NOSE_Z);
					}
					this.roof(nose, L - nose, H, H, w + MARGIN);
					this.roof(0, nose, low, H, w + MARGIN);
					this.roof(L - nose, L, H, NOSE_Z, w + MARGIN);
					this.roof(-3, 0, low, low, w + MARGIN);
					this.roof(L, L + MARGIN, NOSE_Z, NOSE_Z, w + MARGIN);
					this.beam(L, w);
				}
			}
			const c88o = this.c88o = {
				zoom,
				unit,
				walls: options.walls,
				occlude: options.occlude,
				dark: document.documentElement.dataset.theme === "dark",
				shadow: live.sunTrainShadow,
				pixelRatio: gl.drawingBufferWidth / Math.max(1, gl.canvas.clientWidth || 1),
				lod: live.rider.ride ? 2 : void 0
			};
			if (look === "fleet" && this.ships) this.ships.draw(gl, options.defaultProjectionData.mainMatrix, ox, oy, c88o);
			if (look === "units" && this.units) this.units.draw(gl, options.defaultProjectionData.mainMatrix, ox, oy, c88o);
			{
				const sky = S.sky;
				if (sky?.units?.length && live.SkyUnits && zoom >= 13) {
					this.sky ??= new live.SkyUnits();
					if (this.sky.frame(gl, options.defaultProjectionData.mainMatrix, ox, oy, {
						sky,
						now: performance.now(),
						view: [
							lo.x,
							hi.y,
							hi.x,
							lo.y
						],
						mpm: O.meterInMercatorCoordinateUnits(),
						unit,
						dark: c88o.dark
					})) animating = true;
					else waiting = true;
				} else if (this.sky) {
					this.sky.dispose(gl);
					this.sky = null;
				}
			}
			if (c88 && this.c88) {
				this.c88.draw(gl, options.defaultProjectionData.mainMatrix, ox, oy, c88o);
				this.c88ride.draw(gl, options.defaultProjectionData.mainMatrix, ox, oy, {
					...c88o,
					part: "foot"
				});
			}
			if (c88 && this.rideTrack && live.rider.ride?.rail?.frames.length && live.rider.ride.eye) {
				const r = live.rider.ride.rail;
				if (r.dirty) {
					this.rideTrack.set(gl, r.frames, r.mpu, [r.frames[0].p[0], r.frames[0].p[1]]);
					r.dirty = false;
				}
				this.rideTrack.draw(gl, options.defaultProjectionData.mainMatrix, live.rider.ride.eye, document.documentElement.dataset.theme === "dark");
			}
			if (this.used) {
				if (this.shaderLook !== shaderLook()) {
					gl.deleteProgram(this.p);
					this.program(gl);
				}
				gl.useProgram(this.p);
				const M = options.defaultProjectionData.mainMatrix, MT = this.matrix;
				MT.set(M);
				for (let r = 0; r < 4; r++) MT[12 + r] = M[r] * ox + M[4 + r] * oy + M[12 + r];
				gl.uniformMatrix4fv(this.uni.u_matrix, false, MT);
				gl.depthMask(false);
				gl.disable(gl.CULL_FACE);
				gl.enable(gl.BLEND);
				gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
				gl.bindBuffer(gl.ARRAY_BUFFER, this.b);
				if (this.gpuCapacity !== this.data.length) {
					gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
					this.gpuCapacity = this.data.length;
				}
				gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.used);
				const S = 52, ptr = (n, size, off) => {
					gl.enableVertexAttribArray(this.attr[n]);
					gl.vertexAttribPointer(this.attr[n], size, gl.FLOAT, false, S, off);
				};
				ptr("a_pos", 3, 0);
				ptr("a_local", 2, 12);
				ptr("a_info", 4, 20);
				ptr("a_color", 3, 36);
				ptr("a_face", 1, 48);
				gl.uniform1f(this.uni.u_glow, document.documentElement.dataset.theme === "dark" ? .62 : .3);
				gl.uniform1f(this.uni.u_time, performance.now() / 1e3);
				const SS = K === "viaduct" ? cityViaduct.shadowShift(sunPosition()) : [0, 0];
				const pass = (alpha) => {
					gl.uniform1f(this.uni.u_alpha, alpha);
					gl.uniform2f(this.uni.u_offset, live.sunTrainShadow[0] * unit + SS[0], live.sunTrainShadow[1] * unit + SS[1]);
					gl.uniform1f(this.uni.u_shadow, 1);
					gl.drawArrays(gl.TRIANGLES, 0, this.used / 13);
					gl.uniform2f(this.uni.u_offset, 0, 0);
					gl.uniform1f(this.uni.u_shadow, 0);
					gl.drawArrays(gl.TRIANGLES, 0, this.used / 13);
				};
				if (options.walls) {
					gl.enable(gl.DEPTH_TEST);
					gl.depthFunc(gl.LEQUAL);
					pass(1);
					if (options.occlude) {
						gl.depthFunc(gl.GREATER);
						pass(options.occlude);
					}
				} else {
					gl.disable(gl.DEPTH_TEST);
					pass(1);
				}
			}
			if (animating && (live.following || live.rider.ride || live.rideFollow) && !live.easing) followSoon();
			else if (animating) trainFrameSoon(1e3 / TRAIN_FPS);
			else if (rippling) trainFrameSoon(live.ridingAlong ? RIDE_RIPPLE_MS : 1e3 / TRAIN_FPS);
			else if (waiting) trainFrameSoon(1e3);
			else if (drawTrainsToo && planner.plans.length) {
				if (map.isMoving()) trainFrameSoon(ARRIVE_MOVING_MS);
				else {
					const now = performance.now(), view = `${lo.x},${lo.y},${hi.x},${hi.y},${K}`;
					let next = this.next;
					if (!next || next.plans !== planner.plans || next.view !== view || now - next.from >= 1e3 || now >= next.at) next = this.next = {
						plans: planner.plans,
						view,
						from: now,
						at: now + this.arrivesIn(lo, hi, reachOf, onView)
					};
					if (next.at < Infinity) trainFrameSoon(Math.max(0, next.at - now));
				}
			}
		}
		arrivesIn(lo, hi, reachOf, onView) {
			const { track, trains } = live.settings, warp = trains.timeWarp, paced = track.kind === "coaster";
			let soonest = Infinity;
			for (const plan of planner.plans) {
				const { seq, cum } = plan;
				if (seq.length < 2) continue;
				const line = plan.t.line, m = mercStop(line, seq[0]).meterInMercatorCoordinateUnits(), reach = reachOf(plan, m), here = trainPose(plan).dist, elapsed = planner.age(plan.t.receivedAt) + plan.lead;
				const step = Math.max(5 * m, Math.min(50 * m, (Math.min(hi.x - lo.x, lo.y - hi.y) / 2 + reach) / 2)), around = reach + 1e3 * m;
				const seen = (d) => onView(trackPoint(plan, d), reach) && live.trainShown(plan, d);
				const begun = warp ? secondsToDist(plan, here, elapsed, paced) : 0;
				const waitFor = (d) => {
					const seconds = secondsToDist(plan, d, elapsed, paced);
					if (warp) return seconds === Infinity ? Infinity : (seconds - begun) / WARP_MAX * 1e3;
					const { creep, hold } = plan, slow = creep && hold != null && d <= hold ? creep.at + creep.ms * (d - creep.from) / (hold - creep.from) - planner.clock() : Infinity;
					return Math.min(seconds * 1e3, slow);
				};
				for (let i = 0; i < seq.length - 1; i++) {
					if (cum[i + 1] <= here) continue;
					const first = Math.max(here, cum[i]);
					if (waitFor(first) >= soonest) break;
					const a = mercStop(line, seq[i]), b = mercStop(line, seq[i + 1]);
					if (Math.max(a.x, b.x) < lo.x - around || Math.min(a.x, b.x) > hi.x + around || Math.max(a.y, b.y) < hi.y - around || Math.min(a.y, b.y) > lo.y + around) continue;
					let out = first, found = -1;
					for (let d = Math.min(first + step, cum[i + 1]);; d = Math.min(d + step, cum[i + 1])) {
						if (seen(d)) {
							found = d;
							break;
						}
						out = d;
						if (d >= cum[i + 1]) break;
					}
					if (found < 0) continue;
					for (let n = 0; n < 8; n++) {
						const d = (out + found) / 2;
						if (seen(d)) found = d;
						else out = d;
					}
					const wait = waitFor(found);
					soonest = Math.min(soonest, wait > 0 ? wait + ARRIVE_LATE_MS : ARRIVE_RETRY_MS);
					break;
				}
			}
			return warp && soonest < Infinity ? Math.max(ARRIVE_RETRY_MS, soonest) : soonest;
		}
		onRemove(map, gl) {
			gl.deleteBuffer(this.b);
			gl.deleteProgram(this.p);
			this.c88?.dispose(gl);
			this.c88ride?.dispose(gl);
			this.ships?.dispose(gl);
			this.units?.dispose(gl);
			this.sky?.dispose(gl);
			this.rideTrack?.dispose(gl);
		}
	}
	return TrainLayer;
}
var BLD_VS = `#version 300 es
in vec3 a_pos;uniform mat4 u_matrix;uniform float u_h;
void main(){gl_Position=u_matrix*vec4(a_pos.xy,a_pos.z*u_h,1.);}`;
var BLD_FS = `#version 300 es
precision mediump float;out vec4 o;void main(){o=vec4(0.);}`;
function packWalls(features) {
	const xy = [], starts = [0], boxes = [], owner = [], heights = [];
	for (const { geometry: g, properties } of features) {
		const top = buildingHeightM(properties) || 10, base = buildingBaseM(properties);
		if (top <= base) continue;
		for (const poly of g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []) {
			const own = heights.length / 2;
			heights.push(top, base);
			for (const ring of poly) {
				if (!ring.length) continue;
				let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
				for (const point of ring) {
					const lng = point[0], lat = point[1];
					west = Math.min(west, lng);
					east = Math.max(east, lng);
					south = Math.min(south, lat);
					north = Math.max(north, lat);
					xy.push((lng + 180) / 360, (180 - 180 / Math.PI * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360);
				}
				boxes.push(west, south, east, north);
				owner.push(own);
				starts.push(xy.length / 2);
			}
		}
	}
	return {
		xy: new Float64Array(xy),
		starts: new Uint32Array(starts),
		boxes: new Float64Array(boxes),
		owner: new Uint32Array(owner),
		heights: new Float64Array(heights)
	};
}
function buildingDepthClass({ cityOn, map, PHONE, maplibregl, live, triangulate }) {
	class BuildingDepth {
		constructor(gl) {
			const sh = (t, src) => {
				const x = gl.createShader(t);
				gl.shaderSource(x, src);
				gl.compileShader(x);
				if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
				return x;
			};
			this.p = gl.createProgram();
			gl.attachShader(this.p, sh(gl.VERTEX_SHADER, BLD_VS));
			gl.attachShader(this.p, sh(gl.FRAGMENT_SHADER, BLD_FS));
			gl.linkProgram(this.p);
			this.a = gl.getAttribLocation(this.p, "a_pos");
			this.um = gl.getUniformLocation(this.p, "u_matrix");
			this.uh = gl.getUniformLocation(this.p, "u_h");
			this.b = gl.createBuffer();
			this.n = 0;
			this.gl = gl;
			this.M = /* @__PURE__ */ new Float32Array(16);
			this.walls = /* @__PURE__ */ new Float32Array(0);
			this.roofs = [];
			this.rb = null;
			this.readTiles = createTileReader(map);
		}
		shown() {
			if (cityOn()) return false;
			return map.getZoom() >= (PHONE ? 16 : 15) && map.getLayer("bm-bld3d") && map.getLayoutProperty("bm-bld3d", "visibility") !== "none";
		}
		rebuild() {
			this.n = 0;
			this.roofs = [];
			if (!this.shown()) return;
			const O = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()), mpu = O.meterInMercatorCoordinateUnits();
			this.ox = O.x;
			this.oy = O.y;
			const bb = map.getBounds(), near = nearBox({
				west: bb.getWest(),
				east: bb.getEast(),
				south: bb.getSouth(),
				north: bb.getNorth()
			}, 400);
			const tiles = this.readTiles("walls", "bld", { sourceLayer: "building" }, "", packWalls);
			const corners = [[0, 0], [0, 0]], picked = [];
			let size = 0;
			for (const tile of tiles) for (let r = 0; r + 1 < tile.starts.length; r++) {
				corners[0][0] = tile.boxes[r * 4];
				corners[0][1] = tile.boxes[r * 4 + 1];
				corners[1][0] = tile.boxes[r * 4 + 2];
				corners[1][1] = tile.boxes[r * 4 + 3];
				if (!near(corners)) continue;
				picked.push([tile, r]);
				size += (tile.starts[r + 1] - tile.starts[r] - 1) * 18;
			}
			const out = new Float32Array(size);
			let at = 0, roof = null, owner = -1, from = null;
			for (const [tile, r] of picked) {
				const own = tile.owner[r], top = tile.heights[own * 2] * mpu, base = tile.heights[own * 2 + 1] * mpu, xy = tile.xy;
				if (!roof || tile !== from || own !== owner) {
					roof = {
						top,
						rings: [],
						to: at,
						box: [
							Infinity,
							Infinity,
							-Infinity,
							-Infinity
						]
					};
					this.roofs.push(roof);
					owner = own;
					from = tile;
				}
				roof.rings.push(at);
				const box = roof.box;
				for (let i = tile.starts[r]; i + 1 < tile.starts[r + 1]; i++) {
					const x0 = xy[i * 2] - O.x, y0 = xy[i * 2 + 1] - O.y, x1 = xy[i * 2 + 2] - O.x, y1 = xy[i * 2 + 3] - O.y;
					box[0] = Math.min(box[0], x0);
					box[1] = Math.min(box[1], y0);
					box[2] = Math.max(box[2], x0);
					box[3] = Math.max(box[3], y0);
					out[at] = x0;
					out[at + 1] = y0;
					out[at + 2] = base;
					out[at + 3] = x1;
					out[at + 4] = y1;
					out[at + 5] = base;
					out[at + 6] = x1;
					out[at + 7] = y1;
					out[at + 8] = top;
					out[at + 9] = x0;
					out[at + 10] = y0;
					out[at + 11] = base;
					out[at + 12] = x1;
					out[at + 13] = y1;
					out[at + 14] = top;
					out[at + 15] = x0;
					out[at + 16] = y0;
					out[at + 17] = top;
					at += 18;
				}
				roof.to = at;
			}
			const gl = this.gl;
			gl.bindBuffer(gl.ARRAY_BUFFER, this.b);
			this.walls = out;
			gl.bufferData(gl.ARRAY_BUFFER, this.walls, gl.STATIC_DRAW);
			this.n = out.length / 3;
		}
		draw(M, around = null) {
			if (!this.n || !this.shown()) return false;
			const gl = this.gl, MT = this.M;
			MT.set(M);
			for (let r = 0; r < 4; r++) MT[12 + r] = M[r] * this.ox + M[4 + r] * this.oy + M[12 + r];
			gl.useProgram(this.p);
			gl.uniformMatrix4fv(this.um, false, MT);
			gl.uniform1f(this.uh, Math.max(0, Math.min(1, map.getZoom() - 15)));
			gl.bindBuffer(gl.ARRAY_BUFFER, this.b);
			gl.enableVertexAttribArray(this.a);
			gl.vertexAttribPointer(this.a, 3, gl.FLOAT, false, 12, 0);
			gl.enable(gl.DEPTH_TEST);
			gl.depthFunc(gl.LESS);
			gl.depthMask(true);
			gl.colorMask(false, false, false, false);
			gl.disable(gl.CULL_FACE);
			gl.drawArrays(gl.TRIANGLES, 0, this.n);
			if (around) this.drawRoofs(around[0] - this.ox, around[1] - this.oy, around[2]);
			gl.colorMask(true, true, true, true);
			gl.disableVertexAttribArray(this.a);
			return true;
		}
		drawRoofs(x, y, r) {
			const cut = triangulate();
			if (!cut) return;
			const w = this.walls, out = [];
			for (const roof of this.roofs) {
				const [x0, y0, x1, y1] = roof.box;
				if (x + r < x0 || x - r > x1 || y + r < y0 || y - r > y1) continue;
				if (!roof.tris) {
					const rings = roof.rings.map((from, k) => {
						const ring = [];
						for (let i = from; i < (roof.rings[k + 1] ?? roof.to); i += 18) ring.push(w[i], w[i + 1]);
						return ring;
					});
					const flat = rings.flat(), tris = [];
					for (const at of cut(rings[0], rings.slice(1))) tris.push(flat[at * 2], flat[at * 2 + 1], roof.top);
					roof.tris = tris;
				}
				for (const v of roof.tris) out.push(v);
			}
			if (!out.length) return;
			const gl = this.gl;
			this.rb ??= gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, this.rb);
			gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.DYNAMIC_DRAW);
			gl.vertexAttribPointer(this.a, 3, gl.FLOAT, false, 12, 0);
			gl.drawArrays(gl.TRIANGLES, 0, out.length / 3);
		}
	}
	return BuildingDepth;
}
export { buildingDepthClass, secondsToDist, trainLayerClass };
