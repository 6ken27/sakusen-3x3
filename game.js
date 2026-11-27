'use strict';
// =====================================================================
//  試合（3x3 スコアシート）
//  FIBA 3x3 競技規則（2026年版。JBA「2026 3x3バスケットボール競技規則」）にもとづく
//  ・得点：アーク内1点／アーク外2点／FT1点
//  ・10分、規定時間内に21点以上で終了。同点なら1分のインターバルの後、延長は先に2点取った方が勝ち
//  ・ショットクロック12秒。チームファウル7〜9個目はFT2本、10個目以降はFT2本＋ポゼッション
//  ・テクニカル（T）はFT1本・チームファウル1個。アンスポーツマンライク（U）はFT2本・チームファウル2個、2個で失格
//  ・ディスクォリファイング（D）はFT2本＋ポゼッション・チームファウル2個
//  ・タイムアウトは各チーム1回（30秒）。FIBA 3x3公式大会、または主催者が採用した場合はTVタイムアウト（残り6:59と3:59の後の最初のデッドボール）
//  記録用紙は付録Bの記入方法（1点＝／、2点＝○、FT＝●、チームファウル＝×、U・Dは1枠空けて○つきの×）に合わせる
// =====================================================================
const GSTORE='sakusen3x3.v1.games';
const gLoad=()=>{try{return JSON.parse(localStorage.getItem(GSTORE))||[]}catch(e){return []}};
const gPut=l=>{try{localStorage.setItem(GSTORE,JSON.stringify(l))}catch(e){snack('保存できませんでした')}};
let G=null,gSel=null,gTab='log',gMode='list',gTick=null,gStep=null,gSub=null,gPen='';
const SC_MS=12000;
const STK={OR:'or',DR:'dr',AS:'as',TOV:'tov'};
const AK={OR:'オフェンスリバウンド',DR:'ディフェンスリバウンド',AS:'アシスト',TOV:'ターンオーバー','1':'1P成功','2':'2P成功','F':'FT成功','1x':'1P失敗','2x':'2P失敗','Fx':'FT失敗',P:'ファウル',PO:'オフェンスファウル',T:'テクニカルファウル',U:'アンスポーツマンライクファウル',D:'ディスクォリファイングファウル',TO:'タイムアウト',TV:'TVタイムアウト',SUB:'交代'};
const SIT={none:'シュート以外',in:'アーク内のシュート（失敗）',out:'アーク外のシュート（失敗）',and:'シュート成功'};
const TFV={P:1,PO:1,T:1,U:2,D:2};
function gToday(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
const hhmm=()=>{const d=new Date();return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const gBlank=()=>Array.from({length:4},(_,i)=>({no:'',name:'',start:i<3}));
function gNew(){return {id:'g'+Date.now().toString(36),comp:'',cat:'',no:'',date:gToday(),time:'',court:'',refs:{r1:'',r2:'',sup:''},tos:{sc:'',tm:'',sco:''},
  gmin:10,lim:21,tvto:false,first:null,forf:null,
  teams:[{name:'',players:gBlank()},{name:'',players:gBlank()}],
  rem:600000,runAt:0,scB:SC_MS,scAt:0,scOff:false,ot:false,over:false,brk:null,ev:[],seq:0,oc:null,locked:false,endTime:''}}
function gFix(g){if(g.loc==null)g.loc=true;g.refs=g.refs||{r1:'',r2:'',sup:''};g.tos=g.tos||{sc:'',tm:'',sco:''};if(g.scB==null)g.scB=SC_MS;if(!g.lim)g.lim=21;if(!g.gmin)g.gmin=10;return g}
function gSave(){if(!G)return;G.updated=Date.now();const l=gLoad();const i=l.findIndex(x=>x.id===G.id);if(i>=0)l[i]=G;else l.unshift(G);gPut(l)}
const tn=ti=>(G.teams[ti].name||(ti?'Bチーム':'Aチーム'));
const running=()=>!!G.runAt;
function clockNow(){if(G.ot)return 0;return G.runAt?Math.max(0,G.rem-(Date.now()-G.runAt)):G.rem}
function scNow(){return G.runAt?Math.max(0,G.scB-(Date.now()-G.scAt)):G.scB}
function fmtClock(ms){if(ms>0&&ms<60000)return (Math.floor(ms/100)/10).toFixed(1);const s=Math.ceil(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
const fmtSc=ms=>G.scOff?'—':String(Math.ceil(ms/1000));
function clockStop(){if(!G.runAt)return;G.rem=clockNow();G.scB=scNow();G.runAt=0}
function scReset(){G.scB=SC_MS;G.scAt=Date.now();G.scOff=!G.ot&&clockNow()<SC_MS}

// ---------------- 集計 ----------------
function gState(g){
  const st={pts:[0,0],ot:[0,0],reg:null,tf:[0,0],to:[0,0],tv:0,pl:[],run:[[],[]],tfl:[[],[]],after:{},pen:{}};
  g.teams.forEach((t,ti)=>{st.pl[ti]=t.players.map(()=>({pts:0,fg1:[0,0],fg2:[0,0],ft:[0,0],f:0,u:0,d:0,or:0,dr:0,as:0,tov:0}))});
  let regDone=false;
  for(const e of g.ev){const ti=e.team;const P=e.p>=0&&st.pl[ti]?st.pl[ti][e.p]:null;
    if(e.ot&&!regDone){regDone=true;st.reg=st.pts.slice()}
    if(e.k==='1'||e.k==='2'||e.k==='F'){const v=e.k==='2'?2:1;st.pts[ti]+=v;if(e.ot)st.ot[ti]+=v;
      if(P){P.pts+=v;const a=e.k==='1'?P.fg1:e.k==='2'?P.fg2:P.ft;a[0]++;a[1]++}
      st.run[ti].push({k:e.k,total:st.pts[ti],no:P?g.teams[ti].players[e.p].no:''})}
    else if(e.k==='1x'||e.k==='2x'||e.k==='Fx'){if(P){const a=e.k==='1x'?P.fg1:e.k==='2x'?P.fg2:P.ft;a[1]++}}
    else if(TFV[e.k]){const n=TFV[e.k];if(P){P.f++;if(e.k==='U')P.u++;if(e.k==='D')P.d++}
      if(n===2){st.tfl[ti].push('skip');st.tfl[ti].push('c')}else st.tfl[ti].push('x');
      st.tf[ti]+=n;st.pen[e.id]=penText(e,st.tf[ti],P)}
    else if(STK[e.k]){if(P)P[STK[e.k]]++}
    else if(e.k==='TO')st.to[ti]++;
    else if(e.k==='TV')st.tv++;
    st.after[e.id]=st.pts.slice()}
  if(g.ot&&!regDone)st.reg=st.pts.slice();
  return st}
// 失格・退場（アンスポーツマンライク2個、またはディスクォリファイング）
const outOf=P=>P&&(P.u>=2||P.d>=1);
// 罰則の案内（FIBA 3x3 第34条・第36〜38条・第41条）
function penText(e,tf,P){const pen7=tf>=7&&tf<=9,pen10=tf>=10;
  if(e.k==='PO')return 'オフェンスファウル：フリースローなし。相手のチェックボールで再開（チームファウルの罰則は適用しない）';
  if(e.k==='T')return 'テクニカル：相手にフリースロー1本。その後はボールをコントロールしていたチームのチェックボール';
  if(e.k==='D')return 'ディスクォリファイング：フリースロー2本＋ポゼッション。この選手は失格・退場';
  if(e.k==='U'){if(P&&P.u>=2)return 'アンスポーツマンライク2個目：フリースロー2本＋ポゼッション。この選手は失格・退場';
    return 'アンスポーツマンライク：フリースロー2本'+(pen10?'＋ポゼッション（チームファウル10個以上）':'')+'。シュートが入っていれば得点を認めて2本'}
  const s=e.sit||'none';
  if(pen10)return 'チームファウル'+tf+'個目：'+(s==='and'?'得点を認めてフリースロー2本＋ポゼッション':'フリースロー2本＋ポゼッション');
  if(pen7)return 'チームファウル'+tf+'個目：'+(s==='and'?'得点を認めてフリースロー2本':'フリースロー2本');
  if(s==='in')return 'アーク内のシュートへのファウル：フリースロー1本';
  if(s==='out')return 'アーク外のシュートへのファウル：フリースロー2本';
  if(s==='and')return 'シュート成功：得点を認めてフリースロー1本';
  return 'チームファウル'+tf+'個目：フリースローなし。相手のチェックボールで再開'+(tf===6?'（次の7個目からフリースロー2本）':'')}
const roster=ti=>G.teams[ti].players.map((p,i)=>({p,i})).filter(x=>x.p.no!==''||x.p.name);
function ensureCourtSet(){if(!G.oc){G.oc=[0,1].map(ti=>{let c=G.teams[ti].players.map((p,i)=>p.start&&(p.no!==''||p.name)?i:-1).filter(i=>i>=0);if(!c.length)c=roster(ti).slice(0,3).map(x=>x.i);return c.slice(0,3)})}}
// 試合の終わりを判定（21点・延長2点・時間切れ）
function checkEnd(st){if(G.forf!=null||G.dflt!=null)return;
  if(!G.ot&&clockNow()<=0){const was=G.over;G.over=st.pts[0]!==st.pts[1];if(G.over&&!was){clockStop();G.endTime=hhmm()}return}
  if(G.over)return;
  if(!G.ot){const w=st.pts.findIndex(v=>v>=G.lim);if(w>=0){clockStop();G.over=true;G.endTime=hhmm();snack(tn(w)+'が'+G.lim+'点に達したので試合終了です');return}}
  else{const w=st.ot.findIndex(v=>v>=2);if(w>=0){clockStop();G.over=true;G.endTime=hhmm();snack('延長で'+tn(w)+'が2点を取ったので試合終了です');return}}}

// ---------------- 画面の切り替え ----------------
function gameRoute(h){showView('game');let m;
  if(h==='/game/stats'){gMode='stats';return gStats()}
  if(h==='/game/new'){G=gNew();gSave();return go('/game/'+G.id+'/setup')}
  if((m=h.match(/^\/game\/([^/]+)(\/setup)?$/))){const g=gLoad().find(x=>x.id===m[1]);if(!g)return go('/game');G=gFix(g);gMode=m[2]?'setup':'rec';gSel=null;gStep=null;gSub=null;gPen=''}
  else gMode='list';
  gRender()}
function gRender(){if(gMode==='stats')return gStats();if(gMode==='list')return gList();if(gMode==='setup')return gSetup();gRec()}
const backBtn=id=>`<button id="${id}" aria-label="戻る" style="width:36px;height:36px;border-radius:10px;border:1px solid var(--line2);background:var(--bg2);display:grid;place-items:center;color:var(--sub);flex:none"><svg class="ic"><use href="#i-back"/></svg></button>`;
function scoreTxt(g,st){if(g.forf!=null)return g.forf===0?'0 - w':'w - 0';return st.pts[0]+' - '+st.pts[1]}

// ---------------- 一覧 ----------------
function gList(){const l=gLoad().map(gFix);
  $('game').innerHTML=`<div class="gtop"><h1>試合</h1><div style="display:flex;gap:6px"><button class="btn sm" id="gstats"><svg class="ic"><use href="#i-chart"/></svg>通算成績</button><button class="btn sm fill" id="gnew"><svg class="ic"><use href="#i-plus"/></svg>新しい試合</button></div></div>`+
  (l.length?`<div class="glist">${l.map(g=>{const st=gState(g);const a=g.teams[0].name||'Aチーム',b=g.teams[1].name||'Bチーム';
    return `<button class="grow" data-id="${esc(g.id)}"><div class="tx"><b>${esc(a)} 対 ${esc(b)}${g.locked?' <span style="font-size:11px;color:var(--go);font-weight:700">確定</span>':''}</b><small>${esc([g.date,g.comp,g.no?'第'+g.no+'試合':'',g.court?'コート'+g.court:''].filter(Boolean).join('・'))}</small></div><div class="sc">${scoreTxt(g,st)}</div><svg class="ic chev" style="color:var(--faint);width:16px"><use href="#i-chev"/></svg></button>`}).join('')}</div>`
  :`<div class="empty">記録した試合はありません。<br><button class="btn" id="gnew2"><svg class="ic"><use href="#i-plus"/></svg>新しい試合を記録する</button></div>`)+
  `<p class="note">FIBA 3x3競技規則（2026年版）にもとづくスコアシートです。得点（1点・2点・フリースロー）、ファウル、タイムアウト、交代を記録し、チームファウルの罰則、12秒のショットクロック、21点・延長の終了を自動で判定します。確定後はFIBA 3x3の公式スコアシートの記入方法に合わせたA4の記録用紙を印刷・PDF化できます。FIBA・JBAの公式・公認アプリではありません。記録はこの端末にだけ保存されます。</p>`;
  $('gstats').onclick=()=>go('/game/stats');const nw=()=>go('/game/new');if($('gnew'))$('gnew').onclick=nw;if($('gnew2'))$('gnew2').onclick=nw;
  $('game').querySelectorAll('.grow').forEach(b=>b.onclick=()=>go('/game/'+b.dataset.id))}

// ---------------- 設定 ----------------
function gSetup(){const g=G;const lk=g.locked?' disabled':'';const started=g.ev.length>0;const past=pastTeams(g.id);
  const f=(k,lbl,val,cls,typ)=>`<label class="${cls||''}"><small>${lbl}</small><input class="inp" data-f="${k}" type="${typ||'text'}" value="${esc(val)}"${lk}></label>`;
  const team=ti=>{const t=g.teams[ti];return `<div class="card"><h3>${ti?'チームB':'チームA'}</h3>
    <label><small style="display:block;font-size:11px;color:var(--sub);margin:0 0 4px 2px">チーム名</small><input class="inp" data-tn="${ti}" value="${esc(t.name)}" maxlength="30"${lk}></label>${!lk&&!started&&past.length?`<select class="inp" data-recall="${ti}" style="margin-top:8px"><option value="">前の試合からチームを呼び出す</option>${past.map((x,i)=>`<option value="${i}">${esc(x.name)}（${x.players.filter(p=>p.no!==''||p.name).length}人）</option>`).join('')}</select>`:''}
    <table class="ptable"><tr><th>背番号</th><th>氏名</th><th style="text-align:center">先発</th></tr>
    ${t.players.map((p,i)=>`<tr><td class="no"><input class="inp" inputmode="numeric" maxlength="2" data-pt="${ti}" data-pi="${i}" data-pk="no" value="${esc(p.no)}"${lk}></td><td><input class="inp" maxlength="30" data-pt="${ti}" data-pi="${i}" data-pk="name" value="${esc(p.name)}"${lk}></td><td class="st"><span class="ck${p.start?' on':''}" data-st="${ti}" data-si="${i}"></span></td></tr>`).join('')}</table>
    <p class="mini">登録は4人まで（コート3人＋交代1人）。先発は3人を選びます。</p></div>`};
  $('game').innerHTML=`<div class="gtop">${backBtn('gback')}<h1>試合の設定</h1><button class="btn sm fill" id="gok">記録へ</button></div>
   <div class="card"><h3>試合</h3><div class="form">
    ${f('comp','大会名',g.comp,'w2')}${f('cat','カテゴリー',g.cat)}${f('no','試合番号',g.no)}
    ${f('date','日付',g.date,'','date')}${f('time','開始時刻',g.time,'','time')}${f('court','コート',g.court)}
    <label><small>最初のポゼッション（コインフリップ）</small><select class="inp" id="gfirst"${lk}><option value="">未定</option><option value="0"${g.first===0?' selected':''}>チームA</option><option value="1"${g.first===1?' selected':''}>チームB</option></select></label>
    ${f('r1','審判1',g.refs.r1)}${f('r2','審判2',g.refs.r2)}${f('sup','スーパーバイザー',g.refs.sup,'w2')}
    ${f('sc','スコアラー',g.tos.sc)}${f('tm','タイマー',g.tos.tm)}${f('sco','ショットクロックオペレーター',g.tos.sco,'w2')}
   </div>
   <div class="form" style="margin-top:10px">
    <label><small>試合時間（分）</small><input class="inp" id="ggmin" type="number" min="1" max="30" value="${g.gmin}"${lk||(started?' disabled':'')}></label>
    <label><small>終了する得点</small><input class="inp" id="glim" type="number" min="5" max="50" value="${g.lim}"${lk||(started?' disabled':'')}></label>
    <label class="w2" style="display:flex;align-items:center;gap:8px;padding-top:18px"><span class="ck${g.tvto?' on':''}" id="gtv"></span><span style="font-size:13px">TVタイムアウトあり（FIBA 3x3公式大会、または主催者が採用した場合。残り6:59と3:59の後の最初のデッドボール）</span></label>
    <label class="w2" style="display:flex;align-items:center;gap:8px"><span class="ck${g.loc?' on':''}" id="gloc"></span><span style="font-size:13px">シュートの位置も記録する（記録の後にコートをタップ。シュートチャートと通算成績に使います）</span></label>
   </div>
   <p class="mini">規則は10分・21点です。ゲームクロックがない場合、主催者は時間と点数を変えられます（FIBAの推奨：10分／10点、15分／15点、21分／21点）。コインフリップに勝ったチームは、試合開始か延長の最初のポゼッションを選びます。</p>
   <div class="form" style="margin-top:6px"><label class="w2"><small>没収・途中終了（相手の勝ち）</small><select class="inp" id="gforf"${lk}><option value="">なし</option><option value="f0"${g.forf===0?' selected':''}>チームAの没収（スコアは0-w）</option><option value="f1"${g.forf===1?' selected':''}>チームBの没収（スコアはw-0）</option><option value="d0"${g.dflt===0?' selected':''}>チームAの途中終了（その時点のスコア）</option><option value="d1"${g.dflt===1?' selected':''}>チームBの途中終了（その時点のスコア）</option></select></label></div><p class="mini">途中終了の場合、勝者はその時点のスコアか、没収扱い（w-0）を選べます。</p><div></div></div>
   <div class="teams2">${team(0)}${team(1)}</div>
   ${g.locked?'':`<p class="mini" style="margin-top:14px"><button class="btn sm" id="gdel" style="color:var(--warn)"><svg class="ic"><use href="#i-trash"/></svg>この試合を削除</button></p>`}`;
  const root=$('game');
  root.querySelectorAll('[data-f]').forEach(el=>el.oninput=()=>{const k=el.dataset.f;if(k==='r1'||k==='r2'||k==='sup')g.refs[k]=el.value;else if(k==='sc'||k==='tm'||k==='sco')g.tos[k]=el.value;else g[k]=el.value;gSave()});
  root.querySelectorAll('[data-tn]').forEach(el=>el.oninput=()=>{g.teams[+el.dataset.tn].name=el.value;gSave()});
  root.querySelectorAll('[data-pt]').forEach(el=>el.oninput=()=>{const p=g.teams[+el.dataset.pt].players[+el.dataset.pi];p[el.dataset.pk]=el.dataset.pk==='no'?el.value.replace(/\D/g,'').slice(0,2):el.value;if(el.dataset.pk==='no')el.value=p.no;if(!started)g.oc=null;gSave()});
  root.querySelectorAll('[data-st]').forEach(el=>el.onclick=()=>{if(g.locked||started){if(started)snack('記録を始めた後は、交代で入れ替えてください');return}const t=g.teams[+el.dataset.st];const p=t.players[+el.dataset.si];
    if(!p.start&&t.players.filter(x=>x.start).length>=3){snack('先発は3人までです');return}p.start=!p.start;g.oc=null;gSave();gSetup()});
  root.querySelectorAll('[data-recall]').forEach(el=>el.onchange=()=>{const x=past[+el.value];if(!x)return;const t=g.teams[+el.dataset.recall];
    t.name=x.name;t.players=gBlank().map((b,i)=>{const p=x.players[i];return p?{no:p.no,name:p.name,start:b.start&&(p.no!==''||!!p.name)}:b});g.oc=null;gSave();gSetup();snack(x.name+'を呼び出しました')});
  if($('gloc'))$('gloc').onclick=()=>{if(g.locked)return;g.loc=!g.loc;gSave();gSetup()};
  if($('gtv'))$('gtv').onclick=()=>{if(g.locked)return;g.tvto=!g.tvto;gSave();gSetup()};
  $('gfirst').onchange=e=>{g.first=e.target.value===''?null:+e.target.value;gSave()};
  $('gforf').onchange=e=>{const v=e.target.value;g.forf=v[0]==='f'?+v[1]:null;g.dflt=v[0]==='d'?+v[1]:null;if(g.dflt!=null){clockStop();g.over=true;if(!g.endTime)g.endTime=hhmm()}gSave()};
  if($('ggmin'))$('ggmin').onchange=e=>{const v=clamp(Math.round(+e.target.value||10),1,30);g.gmin=v;if(!g.ev.length){g.rem=v*60000}gSave()};
  if($('glim'))$('glim').onchange=e=>{g.lim=clamp(Math.round(+e.target.value||21),5,50);gSave()};
  $('gback').onclick=()=>go('/game');
  $('gok').onclick=()=>{for(const ti of [0,1]){const nos=roster(ti).map(x=>x.p.no).filter(Boolean);if(new Set(nos).size!==nos.length){snack((ti?'チームB':'チームA')+'の背番号が重なっています');return}}go('/game/'+g.id)};
  if($('gdel'))$('gdel').onclick=()=>{if(!confirm('この試合の記録を削除します。元に戻せません。'))return;gPut(gLoad().filter(x=>x.id!==g.id));go('/game')}}

// ---------------- 記録 ----------------
function gRec(){ensureCourtSet();const st=gState(G);const L=G.locked||G.forf!=null||G.dflt!=null;const c=clockNow();
  const tinfo=ti=>{const tf=st.tf[ti];return `<div class="tinfo"><span>チームファウル <b class="num"${tf>=7?' style="color:var(--warn)"':''}>${tf}</b>${tf>=10?' <span class="bonus">FT2本＋ポゼッション</span>':tf===9?' <span class="bonus">次はFT2本＋ポゼッション</span>':tf>=7?' <span class="bonus">FT2本</span>':tf===6?' <span class="bonus">次からFT2本</span>':''}</span><span>TO 残り${Math.max(0,1-st.to[ti])}<span class="dots to"><i class="${st.to[ti]?'on':''}"></i></span></span></div>`};
  const pbtn=(ti,x,onC)=>{const P=st.pl[ti][x.i];const o=outOf(P);const sel=(gSel&&gSel.t===ti&&gSel.p===x.i)||(gSub&&gSub.t===ti&&gSub.out===x.i);
    return `<button class="pb${sel?' sel':''}${o?' out':''}" data-t="${ti}" data-p="${x.i}"><b>${esc(x.p.no||'-')}</b><small>${esc(x.p.name||'')}</small><span class="pp">${P.pts}</span><span class="fl">${[0,1].map(i=>`<i class="${i<P.u+P.d*2?'on':''}"></i>`).join('')}</span></button>`};
  const teamBlock=ti=>{const onIdx=G.oc[ti];const rs=roster(ti);const on=rs.filter(x=>onIdx.includes(x.i)),bench=rs.filter(x=>!onIdx.includes(x.i));const subMode=gSub&&gSub.t===ti;
    return `<div><div class="th3"><b>${esc(tn(ti))}</b><small>${L?'':`<button class="btn sm" data-subt="${ti}" style="height:28px">${subMode?'交代をやめる':'交代'}</button>`}</small></div>
      ${subMode?`<div class="howto" style="margin:6px 0 0"><b>${gSub.out==null?'下がる選手':'入る選手'}</b>をタップしてください</div>`:''}
      <div class="lbl" style="margin:8px 0 4px">コート上（${on.length}人）</div><div class="pg">${on.map(x=>pbtn(ti,x,true)).join('')}</div>
      <div class="lbl" style="margin:10px 0 4px">交代要員</div><div class="pg">${bench.map(x=>pbtn(ti,x,false)).join('')}<button class="pb team${gSel&&gSel.t===ti&&gSel.p===-1?' sel':''}" data-t="${ti}" data-p="-1">チーム<br>タイムアウト</button></div></div>`};
  const can=`<button id="gcan" style="color:var(--sub);font-size:12.5px">やめる</button>`;
  let bar='';
  if(L)bar=`<div class="who"><span><b>${G.forf!=null?'没収':G.dflt!=null?esc(tn(G.dflt))+'の途中終了':'試合終了'}</b>　${G.locked?'記録は確定しています'+(G.endTime?'（終了 '+esc(G.endTime)+'）':''):'設定で没収・途中終了を外すと記録に戻れます'}</span>${G.locked?`<button id="gunlock" style="color:var(--sub);font-size:12.5px">確定を取り消す</button>`:''}</div>`;
  else if(gStep&&gStep.k==='L'){const e=G.ev.find(x=>x.id===gStep.id);const pl=e?G.teams[e.team].players[e.p]:null;
    bar=`<div class="who"><span><b>${pl?esc(tn(e.team))+'　#'+esc(pl.no):''}</b>　${e?esc(AK[e.k]):''}の位置をタップ</span><button id="gnoloc" style="color:var(--sub);font-size:12.5px">位置なし</button></div>
     <div class="locwrap"><svg id="gloccourt" viewBox="-0.4 -0.4 15.8 11.8">${courtSVG()}</svg></div>`}
  else if(gStep&&gStep.k==='P'){const pl=G.teams[gStep.t].players[gStep.p];
    bar=`<div class="who"><span><b>${esc(tn(gStep.t))}　#${esc(pl.no)}</b>　ファウルの場面は？</span>${can}</div>
     <div class="g g4">${Object.keys(SIT).map(s=>`<button class="a f" data-sit="${s}" style="font-family:var(--sans);font-size:12px">${SIT[s].replace('（失敗）','')}${s==='in'||s==='out'?'<small>外れた</small>':''}</button>`).join('')}</div>`}
  else if(!gSel)bar=`<div class="who"><span>${gSub?'交代を選んでいます':'選手をタップして記録'}</span><button id="gundo" style="color:var(--sub);font-size:12.5px">1つ戻す</button></div>${gPen?`<div class="hint" style="color:var(--ink);font-weight:600">${esc(gPen)}</div>`:''}`;
  else if(gSel.p===-1){const left=1-st.to[gSel.t];
    bar=`<div class="who"><span><b>${esc(tn(gSel.t))}</b>　タイムアウト残り${Math.max(0,left)}回（30秒・デッドボールの時だけ）</span>${can}</div>
     <div class="g g4"><button class="a ok" data-k="TO">TO<small>タイムアウト</small></button></div>`}
  else{const pl=G.teams[gSel.t].players[gSel.p];const P=st.pl[gSel.t][gSel.p];
    bar=`<div class="who"><span><b>${esc(tn(gSel.t))}　#${esc(pl.no)} ${esc(pl.name)}</b>　${P.pts}点</span>${can}</div>
    <div class="g"><button class="a ok" data-k="1">1P<small>成功</small></button><button class="a ok" data-k="2">2P<small>成功</small></button><button class="a ok" data-k="F">FT<small>成功</small></button><button class="a ng" data-k="1x">1P<small>失敗</small></button><button class="a ng" data-k="2x">2P<small>失敗</small></button><button class="a ng" data-k="Fx">FT<small>失敗</small></button></div>
    <div class="g" style="grid-template-columns:repeat(5,1fr);margin-top:6px"><button class="a f" data-k="P">F<small>ファウル</small></button><button class="a f" data-k="PO">OF<small>オフェンス</small></button><button class="a f" data-k="T">T<small>テクニカル</small></button><button class="a f" data-k="U">U<small>アンスポーツ</small></button><button class="a f" data-k="D">D<small>ディスクォ</small></button></div>
    <div class="g" style="grid-template-columns:repeat(4,1fr);margin-top:6px"><button class="a f" data-k="OR">OR<small>攻撃リバウンド</small></button><button class="a f" data-k="DR">DR<small>守備リバウンド</small></button><button class="a f" data-k="AS">AS<small>アシスト</small></button><button class="a f" data-k="TOV">TOV<small>ターンオーバー</small></button></div>`}
  // TVタイムアウトの案内
  const tvDue=G.tvto&&!G.ot&&!L&&!G.over&&((st.tv<1&&c<=419000)||(st.tv<2&&c<=239000))&&!running();
  const brk=G.brk&&G.brk.end>Date.now();
  const firstOT=G.first==null?'':esc(tn(1-G.first));
  let mid;
  if(G.ot)mid=`<div class="pd">延長（先に2点）</div><div class="clk" style="font-size:20px">${st.ot[0]} - ${st.ot[1]}</div>`;
  else mid=`<div class="pd">${G.over?'試合終了':'残り時間'}</div><div class="clk ${running()?'run':'stop'}" id="gclk" title="タップして時間を直す">${fmtClock(c)}</div>`;
  mid+=`<div style="font-size:11px;color:var(--sub);margin-top:2px">ショットクロック <b class="num" id="gsc" style="font-size:20px;color:var(--ink)">${fmtSc(scNow())}</b></div>`;
  if(!L&&!G.over)mid+=`<div class="cb"><button class="${running()?'':'go'}" id="gcl">${running()?'止める':'開始'}</button><button id="gsr">12秒</button>${!G.ot&&c<=0&&st.pts[0]===st.pts[1]?'<button id="gotb">延長へ</button>':''}</div>`;
  if(brk)mid+=`<div style="font-size:12px;color:var(--acc);font-weight:700;margin-top:4px">${esc(G.brk.label)} <span id="gbrk" class="num">${Math.ceil((G.brk.end-Date.now())/1000)}</span>秒</div>`;
  if(tvDue)mid+=`<div class="cb"><button id="gtvb" style="border-color:var(--acc);color:var(--acc)">TVタイムアウト</button></div>`;
  $('game').innerHTML=`<div class="gtop">${backBtn('gback')}<h1>${esc(G.comp||(tn(0)+' 対 '+tn(1)))}</h1><button class="btn sm" id="gset">設定</button></div>
   <div class="sbd"><div class="tm"><div class="nm">${esc(tn(0))}</div><div class="pt">${G.forf===0?'0':G.forf===1?'w':st.pts[0]}</div>${tinfo(0)}</div>
     <div class="mid">${mid}</div>
     <div class="tm"><div class="nm">${esc(tn(1))}</div><div class="pt">${G.forf===1?'0':G.forf===0?'w':st.pts[1]}</div>${tinfo(1)}</div></div>
   ${G.ot&&firstOT&&!G.ev.some(e=>e.ot)?`<p class="howto" style="text-align:center">延長は<b>${firstOT}</b>のチェックボールで始めます（コインフリップの結果から）。</p>`:''}
   ${!G.ev.length&&G.first!=null?`<p class="howto" style="text-align:center">試合は<b>${esc(tn(G.first))}</b>のチェックボールで始めます。</p>`:''}
   <div class="teams2">${teamBlock(0)}${teamBlock(1)}</div>
   <div class="abar">${bar}</div>
   <div class="gtabs" id="gtabs"><button data-v="log">記録</button><button data-v="box">個人成績</button><button data-v="sheet">記録用紙</button></div>
   <div id="gpane"></div>
   ${G.locked||!(G.over||G.forf!=null||G.dflt!=null)?'':`<div style="margin-top:16px;text-align:center"><button class="btn fill" id="glock">記録を確定する</button></div>`}
   <p class="note">チームファウルは、ファウル・オフェンスファウル・テクニカルが1個、アンスポーツマンライクとディスクォリファイングが2個です。個人ファウルの数での退場はなく、アンスポーツマンライク2個かディスクォリファイングで失格・退場になります。交代はデッドボールの時だけ（チェックボールかフリースローの前）。得点の後はボールがライブのため、時計は止まらず、タイムアウトも取れません。</p>`;
  const root=$('game');
  $('gback').onclick=()=>go('/game');$('gset').onclick=()=>go('/game/'+G.id+'/setup');
  root.querySelectorAll('.pb').forEach(b=>b.onclick=()=>{if(L)return;const t=+b.dataset.t,p=+b.dataset.p;
    if(gSub){if(gSub.t!==t||p<0)return;const on=G.oc[t].includes(p);
      if(gSub.out==null){if(!on){snack('先に下がる選手を選んでください');return}gSub.out=p;return gRec()}
      if(on){gSub.out=p;return gRec()}
      if(outOf(st.pl[t][p])){snack('失格・退場の選手は入れません');return}
      const out=gSub.out;G.oc[t]=G.oc[t].map(i=>i===out?p:i);gAdd('SUB',t,p,{out});gSub=null;return gRec()}
    gStep=null;gSel=(gSel&&gSel.t===t&&gSel.p===p)?null:{t,p};gRec()});
  root.querySelectorAll('[data-subt]').forEach(b=>b.onclick=()=>{const t=+b.dataset.subt;if(gSub&&gSub.t===t){gSub=null;return gRec()}
    if(running()){snack('交代はデッドボールの時だけです。時計を止めてください');return}if(roster(t).length<4){snack('交代要員が登録されていません');return}gSel=null;gStep=null;gSub={t,out:null};gRec()});
  root.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{const k=b.dataset.k;const s=gSel;if(!s)return;
    if(k==='TO'){if(st.to[s.t]>=1){snack('タイムアウトは各チーム1回までです');return}if(running()){snack('タイムアウトはデッドボールの時だけです。時計を止めてください');return}
      gAdd('TO',s.t,-1);G.brk={label:'タイムアウト',end:Date.now()+30000};gSel=null;gPen='';return gRec()}
    if(k==='P'){gStep={k:'P',t:s.t,p:s.p};return gRec()}
    const n0=G.ev.length;gAdd(k,s.t,s.p);gSel=null;
    if(G.loc&&/^[12]x?$/.test(k)&&G.ev.length>n0)gStep={k:'L',id:G.ev[G.ev.length-1].id};gRec()});
  if($('gnoloc'))$('gnoloc').onclick=()=>{gStep=null;gRec()};
  if($('gloccourt'))$('gloccourt').onclick=ev=>{const sv=$('gloccourt');const pt=sv.createSVGPoint();pt.x=ev.clientX;pt.y=ev.clientY;const q=pt.matrixTransform(sv.getScreenCTM().inverse());
    const e=G.ev.find(x=>x.id===gStep.id);if(e){e.x=r2(clamp(q.x-7.5,-7.5,7.5));e.y=r2(clamp(q.y,0,11));const two=is3(V(e.x,e.y));
      if(/^2/.test(e.k)&&!two)snack('アークの内側です。1Pなら「1つ戻す」で直してください');else if(/^1/.test(e.k)&&two)snack('アークの外側です。2Pなら「1つ戻す」で直してください');gSave()}
    gStep=null;gRec()};
  root.querySelectorAll('[data-sit]').forEach(b=>b.onclick=()=>{const s=gStep;gStep=null;gSel=null;gAdd('P',s.t,s.p,{sit:b.dataset.sit});gRec()});
  if($('gcan'))$('gcan').onclick=()=>{gSel=null;gStep=null;gRec()};
  if($('gundo'))$('gundo').onclick=()=>{const e=G.ev[G.ev.length-1];if(!e){snack('取り消す記録はありません');return}gDel(e.id)};
  if($('gunlock'))$('gunlock').onclick=()=>{if(!confirm('確定を取り消して、記録を直せるようにします。'))return;G.locked=false;gSave();gRec()};
  if($('glock'))$('glock').onclick=()=>{if(!confirm('記録を確定します。確定後は記録を変更できません（取り消しは可能）。'))return;clockStop();G.locked=true;if(!G.endTime)G.endTime=hhmm();gSave();gTab='sheet';gRec()};
  if($('gcl'))$('gcl').onclick=gClockToggle;
  if($('gsr'))$('gsr').onclick=()=>{scReset();gSave();gRec()};
  if($('gotb'))$('gotb').onclick=()=>{if(!confirm('同点のため延長に入ります。1分のインターバルの後、先に2点を取ったチームの勝ちです。'))return;clockStop();G.ot=true;G.rem=0;G.scB=SC_MS;G.scOff=false;G.brk={label:'インターバル',end:Date.now()+60000};gSave();gRec()};
  if($('gtvb'))$('gtvb').onclick=()=>{gAdd('TV',-1,-1);G.brk={label:'TVタイムアウト',end:Date.now()+30000};gRec()};
  if($('gclk'))$('gclk').onclick=()=>{if(L||G.over)return;if(running()){snack('時計を止めてから直してください');return}const v=prompt('残り時間（例 5:32）',fmtClock(G.rem));if(!v)return;const m=v.trim().match(/^(\d{1,2})(?::(\d{1,2}(?:\.\d)?))?$/);if(!m){snack('「分:秒」で入力してください');return}
    const ms=Math.round(((+m[1])*60+(m[2]!=null?+m[2]:0))*1000);if(m[2]==null&&+m[1]>30){snack('「分:秒」で入力してください');return}G.rem=Math.min(ms,G.gmin*60000);gSave();gRec()};
  root.querySelectorAll('#gtabs button').forEach(b=>{b.classList.toggle('on',b.dataset.v===gTab);b.onclick=()=>{gTab=b.dataset.v;gPane(gState(G))}});
  gPane(st);
  clearInterval(gTick);
  if(running()||brk)gTick=setInterval(gTickFn,100)}
function gTickFn(){if(curView!=='game'||gMode!=='rec'||!G){clearInterval(gTick);return}
  if(G.brk){const el=$('gbrk');const left=G.brk.end-Date.now();if(left<=0){G.brk=null;gSave();snack('時間です');return gRec()}if(el)el.textContent=Math.ceil(left/1000)}
  if(!running()){if(!G.brk)clearInterval(gTick);return}
  const cn=clockNow(),sc=scNow();const el=$('gclk');if(el)el.textContent=fmtClock(cn);const se=$('gsc');if(se)se.textContent=fmtSc(sc);
  if(!G.ot&&cn<=0){clockStop();G.rem=0;const st=gState(G);if(st.pts[0]!==st.pts[1]){G.over=true;G.endTime=hhmm();snack('規定時間の終了。試合終了です')}else snack('規定時間の終了。同点です。「延長へ」を押してください');gSave();return gRec()}
  if(!G.scOff&&sc<=0){clockStop();G.scB=0;gSave();snack('ショットクロック 0秒（12秒以内にシュートしなかった場合は相手のチェックボール）');return gRec()}}
function gClockToggle(){if(G.runAt){clockStop()}else{if(!G.ot&&G.rem<=0){snack('規定時間は終わっています');return}if(G.brk&&G.brk.end>Date.now())G.brk=null;G.runAt=Date.now();G.scAt=Date.now();if(G.scB<=0)scReset();if(!G.time)G.time=hhmm()}gSave();gRec()}
function gDesc(e){if(e.k==='TV')return 'TVタイムアウト';const pl=e.p>=0?G.teams[e.team].players[e.p]:null;const who=esc(tn(e.team))+(pl?' #'+esc(pl.no)+' '+esc(pl.name):'');
  if(e.k==='SUB'){const o=G.teams[e.team].players[e.out];return who+' 入る（#'+esc(o?o.no:'')+' 下がる）'}
  return who+'　'+AK[e.k]+(e.k==='P'&&e.sit?'（'+SIT[e.sit]+'）':'')}
function gAdd(k,team,p,x){x=x||{};if(G.over&&k!=='SUB'&&!/x$/.test(k)&&k!=='F'&&k!=='Fx'&&!(TFV[k]&&!G.ot&&clockNow()<=0)){snack('試合は終了しています。記録を直す場合は「1つ戻す」を使ってください');return}
  const c=clockNow();const e=Object.assign({id:++G.seq,k,team,p,ot:G.ot,clk:c,sc:G.scOff?null:scNow(),at:hhmm()},x);G.ev.push(e);
  if(k==='1'||k==='2'){scReset();if(running())G.scAt=Date.now()}
  if(TFV[k]){clockStop();if(k!=='T')scReset()}
  if(k==='SUB'||k==='TO'||k==='TV')clockStop();
  const st=gState(G);gPen=st.pen[e.id]||'';
  if(k==='U'||k==='D'){const P=st.pl[team][p];if(outOf(P)&&G.oc[team].includes(p))snack('#'+G.teams[team].players[p].no+'は失格・退場です。交代してください')}
  checkEnd(st);gSave()}
function gDel(id){if(gStep&&gStep.id===id)gStep=null;const i=G.ev.findIndex(e=>e.id===id);if(i<0)return;const e=G.ev[i];
  if(e.k==='SUB'){const c=G.oc[e.team];const later=G.ev.slice(i+1).some(x=>x.k==='SUB'&&x.team===e.team);if(later){snack('後の交代から順に取り消してください');return}G.oc[e.team]=c.map(j=>j===e.p?e.out:j)}
  G.ev.splice(i,1);G.over=false;gPen='';const st=gState(G);checkEnd(st);if(!G.over)G.endTime='';gSave();gRec()}
function gPane(st){const el=$('gpane');document.querySelectorAll('#gtabs button').forEach(b=>b.classList.toggle('on',b.dataset.v===gTab));
  if(gTab==='log'){if(!G.ev.length){el.innerHTML='<div class="empty">まだ記録がありません</div>';return}
    el.innerHTML=`<ul class="glog">${G.ev.slice().reverse().map(e=>{const a=st.after[e.id]||[0,0];const pen=st.pen[e.id];
      return `<li><span class="t">${e.ot?'延長':fmtClock(e.clk||0)}</span><span class="x">${gDesc(e)}${pen?`<br><small style="color:var(--sub)">${esc(pen)}</small>`:''}</span><span class="s">${a[0]}-${a[1]}</span>${G.locked?'':`<button data-del="${e.id}" aria-label="削除"><svg class="ic"><use href="#i-trash"/></svg></button>`}</li>`}).join('')}</ul>`;
    el.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{if(confirm('この記録を削除します'))gDel(+b.dataset.del)});return}
  if(gTab==='box'){const pc=a=>a[1]?a[0]+'/'+a[1]:'-';const LS=lineupStats(G);
    el.innerHTML=`<div style="display:flex;justify-content:flex-end;margin-bottom:8px"><button class="btn sm" id="gcsv"><svg class="ic"><use href="#i-save"/></svg>CSVで書き出す</button></div>`+[0,1].map(ti=>{const rs=roster(ti);return `<div class="th3"><b>${esc(tn(ti))}</b><small>${st.pts[ti]}点</small></div><div class="scrollx"><table class="stt"><tr><th>#</th><th>氏名</th><th>得点</th><th>1P</th><th>2P</th><th>FT</th><th>RB</th><th>AS</th><th>TOV</th><th>ファウル</th><th>U</th><th>＋／−</th><th>出場</th></tr>
      ${rs.map(x=>{const P=st.pl[ti][x.i];return `<tr><td>${esc(x.p.no)}</td><td>${esc(x.p.name)}${outOf(P)?' <span class="bonus">退場</span>':''}</td><td>${P.pts}</td><td>${pc(P.fg1)}</td><td>${pc(P.fg2)}</td><td>${pc(P.ft)}</td><td>${P.or+P.dr}<small style="color:var(--faint)">${P.or?'（OR'+P.or+'）':''}</small></td><td>${P.as}</td><td>${P.tov}</td><td>${P.f}</td><td>${P.u}${P.d?'・D':''}</td><td>${fmtPM(LS[ti][x.i].pm)}</td><td>${fmtMin(LS[ti][x.i].ms)}</td></tr>`}).join('')}
      <tr class="tot"><td></td><td>チーム</td><td>${st.pts[ti]}</td><td colspan="6"></td><td>${st.tf[ti]}</td><td colspan="3"></td></tr></table></div>`}).join('')+`<p class="mini">1P＝アーク内のシュート、2P＝アーク外のシュート。チームのファウル欄はチームファウルの数（U・Dは2個）。RB＝リバウンド、AS＝アシスト、TOV＝ターンオーバー。＋／−はコートにいた間の得失点、出場は規定時間内の出場時間（延長は含みません）。CSVはExcelやGoogleスプレッドシートで開けます。</p>`+[0,1].map(ti=>{const c=shotChart(G.ev.filter(e=>e.team===ti));return c?`<div class="cap">${esc(tn(ti))}のシュートチャート</div>${c}`:''}).join('');$('gcsv').onclick=()=>gameCSV(G);return}
  el.innerHTML=`<div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:8px"><button class="btn sm fill" id="gprint"><svg class="ic"><use href="#i-print"/></svg>印刷・PDF</button></div><div class="sheetwrap">${sheetHTML(G,st)}</div>${G.locked?'':'<p class="mini">確定前の記録用紙です。試合が終わったら「記録を確定する」を押すと、使わなかった枠に線が入ります。</p>'}`;
  $('gprint').onclick=()=>{$('printsheet').innerHTML=sheetHTML(G,gState(G));setTimeout(()=>window.print(),50)}}

// ---------------- 記録用紙（FIBA 3x3 公式スコアシートの項目・記入方法） ----------------
function sheetHTML(g,st){const fin=g.locked;const fz=g.forf!=null;
  const team=ti=>{const t=g.teams[ti];const P=st.pl[ti];
    const rows=t.players.map((p,i)=>({p,i})).filter(x=>x.p.no!==''||x.p.name).sort((a,b)=>(+a.p.no||999)-(+b.p.no||999));
    while(rows.length<4)rows.push(null);
    // チームファウル：1〜9と10+。U・Dは1枠空けて○つきの×
    const fl=st.tfl[ti];const box=i=>{const v=fl[i];if(v==='x')return '<span class="box xx"></span>';if(v==='c')return '<span class="box xx xc"></span>';if(v==='skip')return '<span class="box"></span>';return `<span class="box${fin?' dl':''}"></span>`};
    const ten=fl.length>=10?`<span class="box" style="width:auto;padding:0 0.8mm">×${st.tf[ti]>10?' '+st.tf[ti]:''}</span>`:`<span class="box${fin?' dl':''}"></span>`;
    const tf=`${[0,1,2,3,4,5].map(box).join('')}<span style="margin:0 1mm">|</span>${[6,7,8].map(box).join('')}<span style="margin:0 1mm">|</span>10+ ${ten}`;
    const to=st.to[ti]?'<span class="box">x</span>':`<span class="box${fin?' dl':''}"></span>`;
    return `<table class="tb"><tr><td class="tn" colspan="4">${ti?'チームB':'チームA'}：${esc(t.name)}</td></tr>
     <tr><th style="width:24mm">タイムアウト</th><td>${to}</td><th style="width:22mm">チームファウル</th><td>${tf}</td></tr></table>
     <table class="pl tb"><tr><th style="width:10mm">背番号</th><th>氏名</th><th style="width:16mm">U 1</th><th style="width:16mm">U 2</th></tr>
     ${rows.map(x=>{if(!x)return `<tr><td class="xo"></td><td class="nm xo"></td><td class="xo"></td><td class="xo"></td></tr>`;const p=P[x.i];const m=[];for(let j=0;j<p.u;j++)m.push('U');if(p.d)m.push('D');
       return `<tr><td>${esc(x.p.no)}</td><td class="nm">${esc(x.p.name)}</td><td>${m[0]||''}</td><td>${m[1]||''}</td></tr>`}).join('')}</table>`};
  // ランニングスコア：1点のFG＝／、2点のFG＝○、FT＝●。横に得点者の背番号
  const N=Math.max(23,st.pts[0],st.pts[1]);
  const mk=ti=>{const m={};for(const r of st.run[ti])m[r.total]=r;return m};const M=[mk(0),mk(1)];
  const last=[st.pts[0],st.pts[1]];
  const cell=(ti,n)=>{const r=M[ti][n];const end=fin&&!fz&&n===last[ti]&&n>0?' fin':'';
    if(r){const cls=r.k==='1'?'m2':r.k==='2'?'circ':'m1';return [`<td class="${end}">${esc(r.no)}</td>`,`<td class="${cls}${end}">${r.k==='2'?`<span>${n}</span>`:n}</td>`]}
    const v=fin&&n>last[ti]?' void':'';const skip=!fin||n<=last[ti]?' p':'';return [`<td class="${v}${end}"></td>`,`<td class="${v||skip}${end}">${n}</td>`]};
  let rs='';const per=Math.ceil(N/2);
  for(let half=0;half<2;half++){rs+=`<table><tr><th>#</th><th>A</th><th>B</th><th>#</th></tr>`;
    for(let n=half*per+1;n<=Math.min(N,(half+1)*per);n++){const a=cell(0,n),b=cell(1,n);rs+=`<tr>${a[0]}${a[1]}${b[1]}${b[0]}</tr>`}rs+='</table>'}
  const reg=st.reg||st.pts;const hasOT=g.ot||st.reg!=null;
  const sc=(a,b)=>'A '+(fz?(g.forf===0?'0 − w':'w − 0'):a+' − '+b)+' B';
  return `<div class="sheet"><h2>3x3 スコアシート</h2>
   <table class="hd"><tr><th style="width:18mm">チームA</th><td colspan="3">${esc(g.teams[0].name)}</td><th style="width:18mm">チームB</th><td colspan="3">${esc(g.teams[1].name)}</td></tr>
   <tr><th>大会名</th><td colspan="3">${esc(g.comp)}</td><th>カテゴリー</th><td>${esc(g.cat)}</td><th style="width:16mm">試合番号</th><td>${esc(g.no)}</td></tr>
   <tr><th>日付</th><td>${esc(g.date)}</td><th style="width:14mm">時刻</th><td>${esc(g.time)}</td><th>コート</th><td>${esc(g.court)}</td><th>試合時間</th><td>${+g.gmin||10}分・${+g.lim||21}点</td></tr>
   <tr><th>審判1</th><td colspan="3">${esc(g.refs.r1)}</td><th>審判2</th><td colspan="3">${esc(g.refs.r2)}</td></tr>
   <tr><th>スーパーバイザー</th><td colspan="3">${esc(g.refs.sup)}</td><th colspan="2">最初のポゼッション<br>（コインフリップ）</th><td colspan="2">${g.first==null?'':g.first?'チームB':'チームA'}</td></tr></table>
   <div class="bd"><div>${team(0)}${team(1)}</div><div><div style="text-align:center;font-weight:700;font-size:8pt;margin-bottom:1mm">ランニングスコア</div><div class="rs" style="grid-template-columns:1fr 1fr">${rs}</div></div></div>
   <div class="ft"><div><table><tr><th style="width:34mm">スコア（規定時間）</th><td style="font-size:10pt;font-weight:700">${fin||fz?sc(reg[0],reg[1]):''}</td></tr>
     ${g.dflt!=null?`<tr><th>途中終了</th><td>${g.dflt?'チームB':'チームA'}</td></tr>`:''}<tr><th>スコア（延長）</th><td style="font-size:10pt;font-weight:700">${fin&&hasOT&&!fz?sc(st.pts[0],st.pts[1]):''}</td></tr>
     <tr><th>審判の署名</th><td style="height:7mm"></td></tr></table>
     <table style="margin-top:2mm"><tr><th style="width:34mm">抗議の申し立て</th><td><span class="box"></span> あり</td></tr><tr><th>チーム名</th><td style="height:6mm"></td></tr><tr><th>選手の署名</th><td style="height:6mm"></td></tr></table></div>
     <table class="sg"><tr><th>スコアラー</th><td>${esc(g.tos.sc)}</td></tr><tr><th>タイマー</th><td>${esc(g.tos.tm)}</td></tr><tr><th>ショットクロック<br>オペレーター</th><td>${esc(g.tos.sco)}</td></tr><tr><th>試合終了時刻</th><td>${esc(g.endTime)}</td></tr></table></div>
   <div class="note">記入方法（FIBA 3x3競技規則 付録B）：ランニングスコアは1点のフィールドゴール＝斜線、2点のフィールドゴール＝丸、フリースロー＝黒丸を累計の数字につけ、隣に得点者の背番号。試合終了時は最後の得点の下に二重線、使わなかった数字に斜線。チームファウルは1から順に×、アンスポーツマンライク（U）とディスクォリファイング（D）は2個として1枠空けて丸つきの×。タイムアウトは使ったらx。試合終了時、使わなかった枠に二重の横線。選手欄のU・Dはアンスポーツマンライク・ディスクォリファイングの記録。FIBA・JBAの公式記録用紙ではありません。大会で使う場合は、主催者の定める記録用紙・手順に従ってください。</div></div>`}
