// 열차 예측: 실시간 기록(마지막 사건과 그 시각)마다 앞으로의 주행 단계(phases)를 세운다. plans · 시계 · 시간표와 학습 자료의 주인.
// 다른 화면 파일을 import 하지 않는다: 선로 · 역 · 자세 함수와 지금 모드는 본체가 넘긴다.
import { serverUrl } from '../lib/server_url.mts';   // 앱 지도 모드면 운영 서비스 주소로
import type { Catchup } from '../lib/train_catchup.mts';
import type { AlightNews } from '../lib/ride-along.mts';
import type { FeedTrain, TrainRoute } from '../lib/routing.mts';
import type { DestinationLeg } from './live_feed.mts';
import type { LiveTrain, MapStation, Merc, Phase, TrackGeom, TrainPlan } from './types.mts';

// 노선마다 배운 실시간 시간(live-timing.json · pipeline/build_live_timing.py): 이 파일이 읽는 칸
interface LineTiming { pace:number; zone:number; approach:number; rushPace?:number; stand?:number;
  stops?:Record<string,number>; waits?:Record<string,number>; runs?:Record<string,number>; dayZone?:number }
interface LiveTiming { lines:Record<string,Partial<LineTiming>>; default:LineTiming;
  holidays?:unknown }   // 공휴일 ["2027-01-01", …](한국 날짜). 옛 파일에는 없다 — 배열일 때만 쓴다
export interface TrainPlannerDeps {
  stations:MapStation[]; stationByLine:Map<string,MapStation>; key:(v:unknown)=>string; normStatus:(v:unknown)=>string;
  route:(t:FeedTrain, s:MapStation)=>TrainRoute; merc:(s:MapStation)=>Merc; realGeom:(line:string, a:number, b:number)=>TrackGeom;
  geom:(line:string, a:number, b:number)=>TrackGeom; trainPose:(plan:TrainPlan)=>{ dist:number }; mercStop:(line:string, s:MapStation)=>Merc;
  catchup:(gap:number, v0?:number)=>Catchup; catchupAt:(c:Catchup, t:number)=>{ v:number }; predictStops:()=>number; isRide:()=>unknown;   // isRide: 탄 열차(있으면 참)
  getTrains:()=>LiveTrain[];
  rawPose?:(plan:TrainPlan)=>{ dist:number }; near?:(plan:TrainPlan, dist:number)=>boolean;   // 모드를 바꿀 때만: 간격 맞추기 없이 이 열차 하나의 자리 · 화면 근처인가(없으면 trainPose · 모두)
}
// 역 하나의 서기 · 떠나기 셈(planTrain 과 화면 재현 채점 pipeline/replay_score.mjs 가 같이 쓴다). zone = 피드 도착→출발(승강장 구간에 든 때 → 나간 때).
// 피드 도착 뒤 brake 초 감속해 서고, stand 초 서 있다가, 도착 뒤 dwell 초에 떠난다 — 피드 출발보다 pullOut(= zone − dwell) 초 먼저
export function stopTiming(tm:{ zone:number; stand?:number }):{ dwell:number; stand:number; brake:number; pullOut:number }{
  const dwell=Math.max(15,tm.zone-20),stand=Math.min(dwell,Math.max(20,Math.min(tm.stand||30,dwell-20)));
  return {dwell,stand,brake:dwell-stand,pullOut:tm.zone-dwell};
}
export function createTrainPlanner({stations,stationByLine,key,normStatus,route,merc,realGeom,geom,trainPose,mercStop,catchup,catchupAt,predictStops,isRide,getTrains,rawPose=trainPose,near=()=>true}:TrainPlannerDeps){
  // 시각 글자 → ms. 열차마다 프레임에 몇 번씩 같은 글자를 묻는다: 글자만으로 정해지는 값이라 기억해 두고, 새 시각이 계속 오니 KST_MAX 개에서 비운다
  const KST_MAX=2000,kstSeen=new Map<string,number>();
  function kstMs(v:unknown):number{
    if(typeof v!=='string')return parseKst(v);
    let ms=kstSeen.get(v);if(ms!==undefined)return ms;
    if(kstSeen.size>=KST_MAX)kstSeen.clear();
    ms=parseKst(v);kstSeen.set(v,ms);return ms;
  }
  function parseKst(v:unknown):number{const m=String(v||'').match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);return m?Date.UTC(+m[1]!,+m[2]!-1,+m[3]!,+m[4]!-9,+m[5]!,+m[6]!):NaN}
  function now():number{return clock()===frameClock?frameEpoch:Date.now()}   // 열차 자리를 셈하는 지금(ms)
  function age(v:unknown,at=now()):number{const t=kstMs(v);return t===t?Math.max(0,(at-t)/1000):0}   // at: 열차 여럿을 한꺼번에 셈할 때 한 번 잰 지금
  // 열차 위치를 정하는 시계. 1인칭으로 탈 때는 그 화면 프레임의 시각(rAF): 부르는 순간의 시각을 쓰면 프레임마다 몇 ms 씩 들쭉날쭉하고,
  // 120 Hz 화면에서는 10 ms 묶음(trainPose) 때문에 두 프레임에 한 번만 움직였다(탈 때 끊겨 보인다 — 2026-10-06 덕배). 프레임이 멈추면(250 ms — 역에 서 있을 때 등) 지금 시각.
  let frameClock=-1e9,frameEpoch=0;
  function clock():number{const t=performance.now();return isRide()&&t-frameClock<250?frameClock:t}
  // Run time between adjacent stations: the GTFS timetable's median (edge_times.json, built by
  // build_edge_times.py); failing that, track length at the timetable's typical 12.4 m/s.
  let edgeTimes:Record<string,number>={},lineDwell:Record<string,number>={};
  // Per-line timing learned from the live feed (live-timing.json, built by build_live_timing.py):
  // pace = observed ÷ timetable over several stations; zone = 도착→출발 (the feed marks a train
  // entering and leaving the station section, not stopping and starting); approach = 진입→도착.
  // stops = a station's own zone, runs = an edge's own 출발→도착 seconds per direction (planTrain).
  let liveTiming:LiveTiming={lines:{},default:{pace:1,zone:62,approach:40}};
  fetch(serverUrl('./live-timing.json'),{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(d=>{if(d&&d.lines){liveTiming=d;replacePlans(getTrains().map(planTrain).filter(Boolean) as TrainPlan[])}}).catch(()=>{});
  // weekday rush hours (KST minutes of the day; pipeline/build_live_timing.py RUSH): lines that run
  // slower then have their own pace (rushPace)
  const RUSH:['am'|'pm',number,number][]=[['am',420,570],['pm',1050,1200]];
  // 평일 공휴일은 주말처럼 종일 출퇴근 밖이다(build_live_timing.py rush 와 같은 규칙)
  const isHoliday=(date:string)=>Array.isArray(liveTiming.holidays)&&liveTiming.holidays.includes(date);
  const rushHalf=()=>{const k=new Date(Date.now()+9*3600e3),d=k.getUTCDay(),m=k.getUTCHours()*60+k.getUTCMinutes();return d>0&&d<6&&!isHoliday(k.toISOString().slice(0,10))?RUSH.find(([,a,b])=>m>=a&&m<b)?.[0]:undefined};   // 지금이 아침(am) · 저녁(pm) 출퇴근인가, 아니면 undefined
  const timingFor=(line:string):LineTiming=>{const tm={...liveTiming.default,...liveTiming.lines[line]};if(tm.rushPace&&rushHalf())tm.pace=tm.rushPace;return tm};
  fetch(serverUrl('./edge_times.json'),{cache:'no-cache'}).then(r=>r.ok?r.json():{}).then((d:{edges?:Record<string,number>,dwell?:Record<string,number>})=>{edgeTimes=d.edges||{};lineDwell=d.dwell||{};plans=getTrains().map(planTrain).filter(Boolean) as TrainPlan[]}).catch(()=>{});
  function segmentSeconds(a:MapStation,b:MapStation,line?:string):number{
    const sched=line&&edgeTimes[`${line}:${Math.min(a.id,b.id)}:${Math.max(a.id,b.id)}`];if(sched)return sched;
    const A=merc(a),B=merc(b),chord=Math.hypot(B.x-A.x,B.y-A.y),track=line?realGeom(line,a.id,b.id).total:chord,metres=Math.max(chord,track)/A.meterInMercatorCoordinateUnits();
    return Math.max(30,Math.min(180,metres/12.4));
  }
  // Dead reckoning: the API only reports the last event (진입/도착/출발/전역출발) and when it happened.
  // Roll the train forward from that moment: approach → dwell → run → dwell … along its route,
  // so a train that "arrived 90s ago" is drawn already heading to the next stop.
  const EXPRESS_LINES=new Set(stations.flatMap(s=>s.express||[]));   // lines whose express stops the GTFS lists
  // Typical consist per line: [cars, metres per car]. Drawn at true length along the track.
  const CONSIST:Record<string,[number,number]>={'1호선':[10,20],'2호선':[10,20],'3호선':[10,20],'4호선':[10,20],'5호선':[8,20],'6호선':[8,20],'7호선':[8,20],'8호선':[6,18],'9호선':[6,19.5],'GTX-A':[8,23.5],'경강선':[4,20],'경의중앙선':[8,20],'경춘선':[8,20],'공항철도':[6,22],'김포골드라인':[2,13],'서해선':[4,20],'수인분당선':[6,20],'신림선':[3,13],'신분당선':[6,19.5],'에버라인선':[1,12],'우이신설선':[2,13],'의정부선':[2,13],'인천1호선':[8,18],'인천2호선':[2,18]};
  function planTrain(t:LiveTrain):TrainPlan|null{
    const s=stationByLine.get(`${t.line}:${key(t.station)}`);if(!s)return null;
    // Only move as far as the feed implies: the reported station may be left (after its dwell),
    // but the next station is only reached, never departed, until fresh data says so.
    // Express trains (1·9호선, whose express stops are in the GTFS) only stop at express stations and run
    // straight through the others; "the next station" for them means the next express stop.
    const expressLine=t.express&&EXPRESS_LINES.has(t.line),dest=stationByLine.get(`${t.line}:${key(t.destination)}`);
    const stops=(st:MapStation)=>!expressLine||(st.express||[]).includes(t.line)||st===dest;
    const r=route(t,s) as {previous:MapStation|undefined,ahead:MapStation[]},previous=r.previous,status=normStatus(t.status),phases:Phase[]=[];   // 역 자료 그대로라 좌표가 있다
    // Roll on through predictStops() stops (모드 설정 trains.predictStops — 기본 3, 롤코 99) (dwelling at each) before waiting for data: waiting at the
    // very next stop left trains standing there while they had long left; replacePlans keeps an
    // over-prediction from jumping back.
    let upto=r.ahead.length-1;for(let j=1,n=0;j<r.ahead.length;j++)if(stops(r.ahead[j]!)&&++n===predictStops()){upto=j;break}
    const ahead=r.ahead.slice(0,Math.max(1,upto)+1);
    // Stop to stop takes pace × (timetable run + 30 s dwell). The feed's 도착→출발 (the station section,
    // zone ~64 s) is not all standing: 도착 comes as the train enters the section and brakes along the
    // platform, it stands ~STAND s, and pulls out ~20 s before 출발. Standing the whole zone − 10 s had
    // trains stop early and leave late (7071 하행 면목·사가정·어린이대공원, 2026-09-30 ride). So a
    // predicted stop stands STAND and the run takes the rest; at the station of a 도착 record the train
    // brakes in over the last stretch (BRAKE s) and leaves zone − 20 s after the record. The times the
    // feed's next events are expected at are unchanged (build_live_timing.evaluate).
    // 감속(BRAKE)은 20초 이상, 정차는 20초 이상: 정차 30초에서 남는 만큼만 감속하면 구간 시간이 짧은 노선(7호선 zone 60)은
    // 감속이 10초뿐이라 실제보다 일찍 섰다(7호선 중곡 약 10초 빨리 도착, 2026-10-12 덕배 탑승). 출발 시각은 그대로다.
    const tm=timingFor(t.line),{dwell:DWELL,stand:STAND,brake:BRAKE}=stopTiming(tm);
    // busy stations stand longer than the line (live-timing stops: 2호선 강남 83 s against 75): the difference goes on the standing
    // 완행은 급행을 보내려고 서는 역(대피)이 방향 · 출퇴근마다 따로 있다(live-timing waits — 9호선 가양 · 동작 · 샛강 · 사평 · 송파나루 약 200초).
    // 역 하나로 섞어 배운 70~90초만 서면 대피 중인 열차를 2~3분 먼저 떠나보내 세 역 앞까지 갔다(화면 재현 9호선, 2026-10-22)
    // 출퇴근 밖(주말은 종일)은 정차가 짧다(live-timing dayZone — 2호선 −3 s): waits 를 쓰지 않는 역에만 더한다(build_live_timing.py stand 와 같은 규칙).
    // 하루 통틀어 배운 stops 는 출퇴근 쪽으로 기울어 한낮 열차가 늦게 떠났다(화면 재현 2호선 13시 출발 +11, 2026-11-25)
    const half=rushHalf(),period=half?'rush':'day',dayZone=period==='day'?tm.dayZone??0:0;
    // 출퇴근은 아침 · 저녁에 대피하는 역이 달라 am · pm 열쇠가 있으면(지금 9호선) 먼저 읽는다: am|pm → rush → stops → zone
    const waitAt=(st:MapStation,when:string|undefined)=>when&&tm.waits?.[`${st.id}:${t.direction}:${when}`];
    const zoneAt=(st:MapStation)=>(t.express?null:waitAt(st,half)||waitAt(st,period)||null)??(tm.stops?.[st.id]??tm.zone)+dayZone;
    const more=(st:MapStation)=>zoneAt(st)-tm.zone,stand=(st:MapStation)=>Math.max(5,STAND+more(st));
    // 구간마다 배운 출발→도착 초(live-timing runs, 방향별): 출발은 달리기 시작 15 s 뒤, 도착은 서기 BRAKE s 전이라 달리는 시간은 그만큼 더 길다. 없으면 시간표 × pace
    const paced=(from:MapStation,to:MapStation)=>{const D=tm.runs?.[`${from.id}:${to.id}`];if(D!=null)return Math.max(10,D+15+BRAKE);const R=segmentSeconds(from,to,t.line);return Math.max(.5*R,tm.pace*(R+30)-STAND)};
    // ease: slow at a stop, full speed through a station the train passes
    const run=(from:MapStation,to:MapStation,k0=0,k1=1,dur=paced(from,to))=>{const a=k0===0&&stops(from),b=k1===1&&stops(to);
      phases.push({from,to,k0,k1,dur:dur*(a&&b?1:a||b?.9:.8),ease:a&&b?'both':a?'in':b?'out':'none'})};
    const dwell=(at:MapStation,i:number,dur=STAND)=>{const nx=ahead[i+1];phases.push(nx?{from:at,to:nx,k0:0,k1:0,dur}:{from:previous&&i===0?previous:ahead[i-1]||at,to:at,k0:1,k1:1,dur})};
    // the reported station: 진입 → the approach (the line's 진입→도착 time) → 도착 → braking to the
    // platform (BRAKE) → standing; it leaves DWELL after 도착 as before
    const brakes=previous&&BRAKE>0&&(status==='진입'||status==='도착');
    if(status==='진입'&&previous)run(previous,s,.75,brakes?.85:1,tm.approach);
    if(status==='전역출발'&&previous)run(previous,s);
    if(brakes)phases.push({from:previous!,to:s,k0:.85,k1:1,dur:BRAKE,ease:'out'});
    // a train standing at the terminus it starts from, minutes before leaving (proxy: departsAt)
    const wait=t.departsAt?(kstMs(t.departsAt)-kstMs(t.receivedAt))/1000:0;
    if(status!=='출발'&&(stops(s)||status==='도착'))dwell(s,0,Math.max((brakes?STAND:DWELL)+more(s),wait||0));
    for(let i=0;i<ahead.length-1;i++){run(ahead[i]!,ahead[i+1]!);if(i+1<ahead.length-1&&stops(ahead[i+1]!))dwell(ahead[i+1]!,i+1,stand(ahead[i+1]!))}
    // Hold at the last station we are willing to predict (destination or MAX hops) until fresh data arrives.
    const last=ahead[ahead.length-1]!,before=ahead.length>1?ahead[ahead.length-2]:previous;
    phases.push(before?{from:before,to:last,k0:1,k1:1,dur:Infinity}:{from:last,to:last,k0:0,k1:0,dur:Infinity});
    // Stations the train runs through, in travel order; every phase goes from seq[i] to seq[i+1].
    // The geometry runs past where motion stops so a train held at a station keeps its full length.
    const seq=previous?[previous,...r.ahead]:[...r.ahead],cum=[0];
    for(let i=1;i<seq.length;i++)cum.push(cum[i-1]!+geom(t.line,seq[i-1]!.id,seq[i]!.id).total);
    let [cars,carMetres]=CONSIST[t.line]||[8,20];
    // 2호선 branches run short trains: 성수지선 4 cars, 신정지선 6 cars (Seoul Metro)
    if(t.line==='2호선'){const where=`${t.station} ${t.destination}`;if(/신설동|용두|신답|용답|성수지선/.test(where))cars=4;else if(/까치산|신정네거리|양천구청|도림천|신도림지선/.test(where))cars=6}
    // 출발 is sent as the train leaves the station section, ~15 s into its run
    return {t,id:`${t.line}:${t.trainNo}`,phases,seq,cum,cars,carMetres,lead:status==='출발'?15:0};
  }
  interface PlanSpot{a:number;b:number;f:number;len:number;v0:number}
  let plans:TrainPlan[]=[];
  // Swap in plans from fresh data, carrying each train's drawn position over so it moves on continuously.
  // 앞으로의 보정은 원래 주행 위에 최대 CATCHUP_MPS 를 더해 메워요(질주하지 않게). 따라잡는 도중 새 자료가 오면 그때 더하던 속도에서 이어 가요.
  const GLIDE_MAX_M=1000,HOLD_MAX_M=3000,STOP_M=40,NEAR_PLATFORM_M=150,CREEP_MPS=4;   // STOP_M: 앞선 열차가 서는 거리(약 4초) · NEAR_PLATFORM_M: 이만큼 안이면 승강장까지 가서 선다   // bigger corrections than these still jump (GLIDE_MAX_M: 상한 속도로 1 km 를 메우는 데 약 110초 — 그보다 멀면 바로 옮겨요)
  // 지금 그리는 자리: a → b 역 사이의 몫 f(선로 길이가 모드마다 달라 거리로는 옮기지 못한다) · 그 구간 길이 · 따라잡는 중이면 더하던 속도
  function spotOf(o:TrainPlan):PlanSpot{
    const d=trainPose(o).dist;let i=0;while(i<o.seq.length-2&&o.cum[i+1]!<d)i++;
    const len=o.cum[i+1]!-o.cum[i]!;
    return {a:o.seq[i]!.id,b:o.seq[i+1]!.id,f:(d-o.cum[i]!)/(len||1),len,v0:o.glide?catchupAt(o.glide.c,(clock()-o.glide.at)/1000).v:0};
  }
  const KEEP_WAIT_S=30;   // 모드를 바꿀 때: 예측이 이만큼 안에 그 자리까지 오면 기다리고, 더 걸리면 새 자리로(롤코 배속 · 끝없는 예측에서 나올 때 한참 앞선 채 서 있지 않게)
  // 새 예측이 a → b 의 f 자리에 오기까지 초(그 길이 예측에 없으면 Infinity)
  function secondsUntil(p:TrainPlan,{a,b,f}:PlanSpot):number{
    let at=-(age(p.t.receivedAt)+p.lead);
    for(const x of p.phases){
      if(x.from.id===a&&x.to.id===b&&x.k1>x.k0&&f<=x.k1+1e-9)return at+x.dur*Math.max(0,f-x.k0)/(x.k1-x.k0);
      at+=x.dur;
    }
    return Infinity;
  }
  // 화면 근처 열차만 적는다: 멀리 있는 열차는 옮겨도 보이지 않는데, 잇는 셈이 그 구간의 롤코 길까지 지어 바꾸는 순간이 길게 멈췄다(기본 → 롤코 0.5 → 2.4초, 2026-12-25)
  function keep():Map<string,PlanSpot>{return new Map(plans.filter(p=>p.seq.length>1&&near(p,trainPose(p).dist)).map(p=>[p.id,spotOf(p)]))}
  // 모드 · 선로가 바뀌면 처음부터 다시. kept(바꾸기 전에 keep 으로 적어 둔 자리)를 주면 거기서 이어 달려 새 예측에 맞춰진다
  function rebuild(kept?:Map<string,PlanSpot>):void{
    const next=getTrains().map(planTrain).filter(Boolean) as TrainPlan[];
    if(kept)carry(next,p=>kept.get(p.id),true);
    plans=next;
  }
  function replacePlans(next:TrainPlan[]):void{
    const old=new Map(plans.map(p=>[p.id,p]));
    carry(next,p=>{const o=old.get(p.id);return o&&o.seq.length>1?spotOf(o):undefined},false);
    plans=next;
  }
  // 열차마다 보이던 자리(spot)를 새 계획에 옮긴다. switched: 모드를 바꾼 것(같은 자료 — 1 m 안은 그대로, KEEP_WAIT_S 넘게 앞서면 새 자리 · trainPose 는 모든 열차를 셈하니 rawPose 로 이 열차만)
  function carry(next:TrainPlan[],spot:(p:TrainPlan)=>PlanSpot|undefined,switched:boolean):void{
    for(const p of next){
      const s0=spot(p);if(!s0)continue;const {a,b,f,len,v0}=s0;
      // the same stretch of track in the new route, or else the station it was heading to
      let from:number;const j=p.seq.findIndex((s,k)=>s.id===a&&p.seq[k+1]?.id===b);
      if(j>=0)from=p.cum[j]!+(p.cum[j+1]!-p.cum[j]!)*f;
      else{const k=p.seq.findIndex(s=>s.id===b);if(k<0)continue;from=Math.max(0,p.cum[k]!-(1-f)*len)}   // different route: nothing to carry over
      const to=(switched?rawPose:trainPose)(p).dist,m=mercStop(p.t.line,p.seq[0]!).meterInMercatorCoordinateUnits();
      if(switched&&(Math.abs(from-to)/m<=1||from>to&&secondsUntil(p,s0)>KEEP_WAIT_S))continue;
      if(from>to){if((from-to)/m<HOLD_MAX_M){
        // 자료보다 앞서 있으면 그 자리에서 부드럽게 서서(STOP_M 안) 예측이 지나가길 기다린다. 승강장에 거의 다 왔으면(NEAR_PLATFORM_M) 승강장에 선다.
        // 다음 역까지 달려가 기다리던 것은 실제 열차보다 한 역 앞서 갔다(7277 천왕 → 온수 1 km, 7호선 강남구청 → 청담, 2026-10-08).
        // 이미 서 있던 열차는 더 가지 않고, 서는 중이던 열차는 남은 만큼만 간다.
        // 역 사이에서 서지 않고 다음 역까지 느리게(CREEP_MPS) 가다가 예측이 따라오면 예측을 탄다(rawPose: 더 앞선 쪽) — 역 사이 멈춤이
        // 출퇴근 열차 한 시간에 3 ~ 8번, 한 번 약 20초였다(화면 재현 replay_score, 2026-10-19 덕배 · Codex). 느리게 가니 한 역 앞서 가지는 않는다.
        const k=p.cum.findIndex(c=>c>=from-1e-9),next=k>=0?p.cum[k]!:from;
        p.hold=next;if(next>from)p.creep={from,at:clock(),ms:Math.max(2000,(next-from)/m/CREEP_MPS*1000),linear:true};
      }}
      else if((to-from)/m>1&&(to-from)/m<GLIDE_MAX_M){p.glide={c:catchup((to-from)/m,v0),at:clock()}}
    }
  }
  // 이 기록이 행선지와 얼마나 가까운가(지도에서 끝난 열차를 빼는 기준 — live_feed staleLimit). 구간 시간은 시간표(edge_times)만 쓴다: 없으면 null
  function destinationLeg(t:LiveTrain):DestinationLeg{
    const s=stationByLine.get(`${t.line}:${key(t.station)}`),dest=stationByLine.get(`${t.line}:${key(t.destination)}`);
    if(!s||!dest)return {atDestination:false,lastLegSeconds:null};
    if(s.id===dest.id)return {atDestination:true,lastLegSeconds:null};
    if(route(t,s).ahead[1]?.id!==dest.id)return {atDestination:false,lastLegSeconds:null};
    return {atDestination:false,lastLegSeconds:edgeTimes[`${t.line}:${Math.min(s.id,dest.id)}:${Math.max(s.id,dest.id)}`]??null};
  }
  // 타고 가기의 내릴 역 시각 셈 재료(lib/ride-along alightMs — 서버 journey_graph _stand · _hop 과 같은 값: 노선 pace 는 하루치, 출퇴근 값을 쓰지 않는다)
  const dayTiming=(line:string):LineTiming=>({...liveTiming.default,...liveTiming.lines[line]});
  function alightNews({t}:TrainPlan):AlightNews|null{
    const s=stationByLine.get(`${t.line}:${key(t.station)}`);
    return s?{station:s.id,status:normStatus(t.status),atMs:kstMs(t.receivedAt),express:!!t.express,standS:Math.max(15,dayTiming(t.line).zone-10),departsAtMs:t.departsAt?kstMs(t.departsAt):null}:null;
  }
  // a 를 떠나 다음 역 b 를 떠날 때까지 초 · 시간표에 없는 칸(아직 못 받음 포함)은 null
  function hopSeconds(line:string,a:number,b:number):number|null{
    const run=edgeTimes[`${line}:${Math.min(a,b)}:${Math.max(a,b)}`];
    return run?Math.round(dayTiming(line).pace*(run+30)):null;
  }
  return {planTrain,replacePlans,keep,rebuild,age,now,clock,destinationLeg,timingFor,alightNews,hopSeconds,get plans(){return plans},get frameClock(){return frameClock},
    clear(){plans=[]},
    setFrame(ts:number){frameClock=ts;frameEpoch=Date.now()-(performance.now()-ts)}};   // 1인칭: 이 화면 프레임의 시각
}
