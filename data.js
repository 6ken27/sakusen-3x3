'use strict';
// =====================================================================
//  データの保存と引き継ぎ（バックアップ・復元・作戦の共有リンク・CSV）
//  記録はすべて端末内（localStorage）。ファイルやリンクはユーザーが自分で渡す
// =====================================================================
const BK_KEYS={my:'sakusen3x3.v1.my',games:'sakusen3x3.v1.games',scouts:'sakusen3x3.v1.scouts'};
const BK_NAME={my:'作戦',games:'試合',scouts:'スカウト'};
const ymd=()=>{const d=new Date();return d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0')};
const safeName=s=>String(s).replace(/[\\/:*?"<>|\s]+/g,'_').slice(0,60);
function dlFile(name,text,type){const b=new Blob([text],{type});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
const bkRead=k=>{try{return JSON.parse(localStorage.getItem(BK_KEYS[k]))||[]}catch(e){return []}};

// ---------------- 受け取ったデータの検査 ----------------
// 共有リンクや他人のファイルから読み込む作戦は、項目を1つずつ作り直してから保存する（画面に入る値を数値と決まった記号だけにする）
const OK3=/^O[1-3]$/;
const numIn=(v,lo,hi)=>{v=Number(v);return Number.isFinite(v)?Math.min(hi,Math.max(lo,Math.round(v*100)/100)):null};
const ptIn=a=>Array.isArray(a)&&a.length>=2?(()=>{const x=numIn(a[0],-7.5,7.5),y=numIn(a[1],0,11);return x==null||y==null?null:[x,y]})():null;
function sanitizePlay(p){if(!p||typeof p!=='object'||!p.start||typeof p.start!=='object'||!Array.isArray(p.phases))return null;
  const start={};for(const k of ['O1','O2','O3']){const q=ptIn(p.start[k]);if(!q)return null;start[k]=q}
  const phases=p.phases.slice(0,12).filter(ph=>ph&&typeof ph==='object').map(ph=>{const o={t:String(ph.t||'').slice(0,200),mv:{},dec:ph.dec?1:0};
    if(ph.mv&&typeof ph.mv==='object')for(const k in ph.mv){if(!OK3.test(k))continue;const m=ph.mv[k];if(!m||!Array.isArray(m.p))continue;
      const pts=m.p.slice(0,7).map(ptIn).filter(Boolean);if(!pts.length)continue;const mm={p:pts,k:['run','drib','scr'].includes(m.k)?m.k:'run'};
      if(m.d!=null){const d=numIn(m.d,0,10);if(d!=null)mm.d=d}if(m.s!=null){const s=numIn(m.s,0,10);if(s!=null)mm.s=s}o.mv[k]=mm}
    if(Array.isArray(ph.pass)&&OK3.test(ph.pass[0])&&OK3.test(ph.pass[1])&&ph.pass[0]!==ph.pass[1])o.pass=[ph.pass[0],ph.pass[1]];
    if(ph.ho)o.ho=1;return o});
  if(!phases.length)return null;
  return {id:typeof p.id==='string'&&/^[a-z0-9]{1,20}$/i.test(p.id)?p.id:'u'+Date.now().toString(36),name:String(p.name||'').slice(0,40),memo:String(p.memo||'').slice(0,300),
    start,ball:OK3.test(p.ball)?p.ball:'O1',phases,updated:+p.updated||Date.now()}}
const gameOK=g=>g&&typeof g.id==='string'&&Array.isArray(g.teams)&&g.teams.length===2&&g.teams.every(t=>t&&Array.isArray(t.players)&&t.players.length===4)&&Array.isArray(g.ev);
const scoutOK=s=>s&&typeof s.id==='string'&&Array.isArray(s.ev);

// ブラウザに、空き容量が足りない時もデータを消さないよう頼む（対応ブラウザのみ）
function askPersist(){try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist()}catch(e){}}

function bkExport(){const data={};let n=0;for(const k in BK_KEYS){data[k]=bkRead(k);n+=data[k].length}
  if(!n){snack('書き出す記録がありません');return}
  dlFile('sakusen3x3_backup_'+ymd()+'.json',JSON.stringify({app:'sakusen-3x3',ver:1,at:new Date().toISOString(),data}),'application/json');
  try{localStorage.setItem('sakusen3x3.v1.bkat',String(Date.now()))}catch(e){}
  setTimeout(renderData,300)}

// 読み込み：同じIDは更新日時が新しい方を残し、ない記録は追加する（今の記録は消さない）
function bkImport(text){let j;try{j=JSON.parse(text)}catch(e){snack('ファイルを読み込めませんでした');return}
  if(!j||j.app!=='sakusen-3x3'||!j.data){snack('このアプリのバックアップファイルではありません');return}
  const plan={};let add=0,upd=0,skip=0;
  for(const k in BK_KEYS){const cur=bkRead(k),raw=Array.isArray(j.data[k])?j.data[k]:[];const inc=k==='my'?raw.map(sanitizePlay).filter(Boolean):raw.filter(k==='games'?gameOK:scoutOK);skip+=raw.length-inc.length;const map=new Map(cur.map(x=>[x.id,x]));let a=0,u=0;
    for(const x of inc){const c=map.get(x.id);if(!c){map.set(x.id,x);a++}else if((x.updated||0)>(c.updated||0)){map.set(x.id,x);u++}}
    plan[k]={list:[...map.values()].sort((p,q)=>(q.updated||0)-(p.updated||0)),a,u};add+=a;upd+=u}
  if(!add&&!upd){snack(skip?'読み込める記録がありませんでした（形式が合わない記録'+skip+'件）':'新しい記録はありませんでした');return}
  const msg=Object.keys(plan).filter(k=>plan[k].a||plan[k].u).map(k=>BK_NAME[k]+'：追加'+plan[k].a+'件・更新'+plan[k].u+'件').join('\n');
  if(!confirm('次の記録を読み込みます。同じ記録は新しい方に置き換え、それ以外の記録はそのまま残します。\n\n'+msg+(skip?'\n\n形式が合わない記録'+skip+'件は読み込みません。':'')))return;
  try{for(const k in plan)localStorage.setItem(BK_KEYS[k],JSON.stringify(plan[k].list))}catch(e){snack('保存できませんでした（空き容量が足りない可能性があります）');return}
  askPersist();snack('読み込みました');renderMy()}

function renderData(){const el=$('databox');if(!el)return;const c=Object.keys(BK_KEYS).map(k=>BK_NAME[k]+' '+bkRead(k).length+'件').join('・');
  const at=+localStorage.getItem('sakusen3x3.v1.bkat')||0;const d=at?new Date(at):null;
  el.innerHTML=`<h3>データの保存と引き継ぎ<small>${esc(c)}</small></h3>
  <p class="mini" style="margin-top:0">作戦・試合・スカウトの記録は、この端末のブラウザにだけ保存されています。機種変更やブラウザのデータ削除に備えて、ファイルに書き出しておけます。書き出したファイルを別の端末で読み込むと、記録を引き継げます。</p>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn sm fill" id="bkout"><svg class="ic"><use href="#i-save"/></svg>ファイルに書き出す</button><button class="btn sm" id="bkin"><svg class="ic"><use href="#i-copy"/></svg>ファイルから読み込む</button><input type="file" id="bkfile" accept=".json,application/json" hidden></div>
  <p class="mini">${d?'最後に書き出した日：'+(d.getMonth()+1)+'月'+d.getDate()+'日':'まだ書き出していません。'}</p>`;
  $('bkout').onclick=bkExport;$('bkin').onclick=()=>$('bkfile').click();
  $('bkfile').onchange=e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>bkImport(r.result);r.readAsText(f);e.target.value=''}}

// ---------------- 作戦の共有リンク ----------------
const b64e=s=>btoa(unescape(encodeURIComponent(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const b64d=s=>decodeURIComponent(escape(atob(s.replace(/-/g,'+').replace(/_/g,'/'))));
async function sharePlay(p){const o=JSON.parse(JSON.stringify(p));delete o.id;delete o.updated;
  const url=location.origin+location.pathname+'#/import/'+b64e(JSON.stringify(o));const name=o.name||'作戦';
  if(navigator.share){try{await navigator.share({title:name+'｜うごく作戦ボード 3x3',text:'作戦「'+name+'」を共有します。開くとマイ作戦に追加できます（メモも含みます）。',url});return}catch(e){if(e&&e.name==='AbortError')return}}
  try{await navigator.clipboard.writeText(url);snack('共有リンクをコピーしました（メモも含みます）')}catch(e){prompt('このリンクをコピーして送ってください',url)}}
function importPlay(code){let p=null;try{p=sanitizePlay(JSON.parse(b64d(code)))}catch(e){}
  if(!p){snack('共有リンクを読み込めませんでした');history.replaceState(null,'',location.pathname+'#/my');return route()}
  const l=myLoad();const same=l.find(x=>x.name===p.name&&JSON.stringify(x.phases)===JSON.stringify(p.phases)&&JSON.stringify(x.start)===JSON.stringify(p.start));
  if(same)snack('この作戦はマイ作戦に追加済みです');
  else if(confirm('共有された作戦「'+(p.name||'名前なし')+'」をマイ作戦に追加しますか？')){p.id='u'+Date.now().toString(36);p.updated=Date.now();l.unshift(p);mySave(l);askPersist();snack('マイ作戦に追加しました')}
  history.replaceState(null,'',location.pathname+'#/my');route()}

// ---------------- 個人成績のCSV（Excelで開ける形） ----------------
function gameCSV(g){const st=gState(g);const q=v=>{v=String(v==null?'':v);if(/^[=+\-@\t\r]/.test(v)&&!/^[-+]?\d+(\.\d+)?$/.test(v))v="'"+v;return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const rows=[['大会名',g.comp],['日付',g.date],['試合番号',g.no],['コート',g.court],['スコア',(g.teams[0].name||'Aチーム')+' '+scoreTxt(g,st)+' '+(g.teams[1].name||'Bチーム')],[],
    ['チーム','背番号','氏名','得点','1P成功','1P試投','2P成功','2P試投','FT成功','FT試投','OR','DR','AS','TOV','ファウル','U','D','プラスマイナス','出場(分)']];const LS=lineupStats(g);
  [0,1].forEach(ti=>{const t=g.teams[ti];t.players.forEach((p,i)=>{if(p.no===''&&!p.name)return;const P=st.pl[ti][i];
    rows.push([t.name||(ti?'Bチーム':'Aチーム'),p.no,p.name,P.pts,P.fg1[0],P.fg1[1],P.fg2[0],P.fg2[1],P.ft[0],P.ft[1],P.or,P.dr,P.as,P.tov,P.f,P.u,P.d,LS[ti][i].pm,(LS[ti][i].ms/60000).toFixed(1)])});
    rows.push([(t.name||(ti?'Bチーム':'Aチーム'))+' 合計','','',st.pts[ti],'','','','','','','','','','','チームファウル '+st.tf[ti],'','','',''])});
  dlFile(safeName('3x3_'+(g.date||ymd())+'_'+(g.teams[0].name||'A')+'_'+(g.teams[1].name||'B'))+'.csv','﻿'+rows.map(r=>r.map(q).join(',')).join('\r\n'),'text/csv')}

// ---------------- 前の試合からチームを呼び出す ----------------
function pastTeams(exceptId){const seen=new Set(),out=[];
  for(const g of gLoad().filter(x=>x&&x.id!==exceptId&&Array.isArray(x.teams)).sort((a,b)=>(b.updated||0)-(a.updated||0)))for(const t of g.teams){if(!t||!Array.isArray(t.players))continue;const nm=String(t.name||'').trim();
    if(!nm||seen.has(nm)||!t.players.some(p=>p.no!==''||p.name))continue;seen.add(nm);out.push({name:nm,players:t.players.map(p=>({no:p.no,name:p.name}))})}
  return out}
askPersist();

// ---------------- シュートチャート・通算成績 ----------------
function shotChart(list){const sh=list.filter(e=>e.x!=null&&/^[12]x?$/.test(e.k));if(!sh.length)return '';
  const m=sh.filter(e=>!/x$/.test(e.k));const z=k=>{const a=sh.filter(e=>e.k[0]===k),b=a.filter(e=>!/x$/.test(e.k));return a.length?b.length+'/'+a.length+'（'+Math.round(b.length/a.length*100)+'%）':'-'};
  return `<div class="chart" style="max-width:420px"><svg viewBox="-0.4 -0.4 15.8 11.8">${courtSVG()}${sh.map(e=>/x$/.test(e.k)?`<path d="M${BX(e.x-0.22)} ${r2(e.y-0.22)}L${BX(e.x+0.22)} ${r2(e.y+0.22)}M${BX(e.x+0.22)} ${r2(e.y-0.22)}L${BX(e.x-0.22)} ${r2(e.y+0.22)}" stroke="${C.warn}" stroke-width="0.08"/>`:`<circle cx="${BX(e.x)}" cy="${r2(e.y)}" r="0.28" fill="${C.go}" stroke="#fff" stroke-width="0.06"/>`).join('')}</svg></div>
  <div class="mixl"><span><i style="background:${C.go}"></i>成功</span><span><i style="background:${C.warn}"></i>失敗</span><span>位置の記録 ${sh.length}本</span></div>${zoneTable(sh)}`}

let stTeam='',stPl='',stComp='';
function gStats(){const games=gLoad().filter(gameOK).map(gFix);const names=[];games.forEach(g=>g.teams.forEach(t=>{const n=String(t.name||'').trim();if(n&&!names.includes(n))names.push(n)}));
  if(!names.includes(stTeam))stTeam=names[0]||'';
  const comps=[...new Set(games.filter(g=>g.teams.some(t=>String(t.name||'').trim()===stTeam)).map(g=>String(g.comp||'').trim()).filter(Boolean))];if(!comps.includes(stComp))stComp='';
  let body='';
  if(!stTeam)body='<div class="empty">チーム名を入れた試合を記録すると、ここに通算成績が出ます。</div>';
  else{const rows={},shots=[];let gp=0,w=0,pf=0,pa=0,np=0,live=0;
    for(const g of games){const ti=g.teams.findIndex(t=>String(t.name||'').trim()===stTeam);if(ti<0)continue;if(stComp&&String(g.comp||'').trim()!==stComp)continue;const st=gState(g);const LS=lineupStats(g);
      const fin=g.over||g.locked||g.forf!=null||g.dflt!=null;if(!fin){if(g.ev.length)live++;continue}gp++;
      const win=g.forf!=null?g.forf!==ti:g.dflt!=null?g.dflt!==ti:st.pts[ti]>st.pts[1-ti];if(win)w++;
      if(g.forf==null){np++;pf+=st.pts[ti];pa+=st.pts[1-ti]}
      g.teams[ti].players.forEach((p,i)=>{if(p.no===''&&!p.name)return;const key=p.no+'|'+p.name;const P=st.pl[ti][i];const r=rows[key]=rows[key]||{no:p.no,name:p.name,g:0,pts:0,fg1:[0,0],fg2:[0,0],ft:[0,0],f:0,rb:0,as:0,tov:0,pm:0,ms:0};
        const played=g.ev.some(e=>e.team===ti&&(e.p===i||(e.k==='SUB'&&e.out===i)))||(g.oc&&g.oc[ti]&&g.oc[ti].includes(i));if(played)r.g++;
        r.pts+=P.pts;r.f+=P.f;r.rb+=P.or+P.dr;r.as+=P.as;r.tov+=P.tov;r.pm+=LS[ti][i].pm;r.ms+=LS[ti][i].ms;['fg1','fg2','ft'].forEach(k=>{r[k][0]+=P[k][0];r[k][1]+=P[k][1]})});
      g.ev.forEach(e=>{if(e.team!==ti||e.x==null)return;const p=g.teams[ti].players[e.p];if(p)shots.push(Object.assign({key:p.no+'|'+p.name},e))})}
    const list=Object.values(rows).sort((a,b)=>b.pts-a.pts);const pc=a=>a[1]?a[0]+'/'+a[1]+'<small> '+Math.round(a[0]/a[1]*100)+'%</small>':'-';
    if(!list.some(r=>r.no+'|'+r.name===stPl))stPl='';
    body=`<div class="kpi"><div><b>${w}勝${gp-w}敗</b><small>終了した試合</small></div><div><b>${np?(pf/np).toFixed(1):'-'}</b><small>平均得点（失点 ${np?(pa/np).toFixed(1):'-'}）</small></div><div><b>${np?((pf-pa)>0?'+':'')+(pf-pa):'-'}</b><small>得失点差</small></div></div>${live?`<p class="mini">記録中の試合${live}件は集計に入れていません。</p>`:''}
    <div class="scrollx" style="margin-top:12px"><table class="stt"><tr><th>#</th><th>氏名</th><th>試合</th><th>得点</th><th>平均</th><th>1P</th><th>2P</th><th>FT</th><th>RB</th><th>AS</th><th>TOV</th><th>ファウル</th><th>＋／−</th><th>平均出場</th></tr>
    ${list.map(r=>`<tr><td>${esc(r.no)}</td><td>${esc(r.name)}</td><td>${r.g}</td><td>${r.pts}</td><td>${r.g?(r.pts/r.g).toFixed(1):'-'}</td><td>${pc(r.fg1)}</td><td>${pc(r.fg2)}</td><td>${pc(r.ft)}</td><td>${r.rb}</td><td>${r.as}</td><td>${r.tov}</td><td>${r.f}</td><td>${fmtPM(r.pm)}</td><td>${r.g?fmtMin(r.ms/r.g):'-'}</td></tr>`).join('')}</table></div>
    <div class="cap">シュートチャート</div><select class="inp" id="stpl" style="max-width:260px;margin-bottom:8px"><option value="">チーム全体</option>${list.map(r=>`<option value="${esc(r.no+'|'+r.name)}"${stPl===r.no+'|'+r.name?' selected':''}>#${esc(r.no)} ${esc(r.name)}</option>`).join('')}</select>
    ${shotChart(stPl?shots.filter(e=>e.key===stPl):shots)||'<p class="mini" style="margin-top:0">位置を記録したシュートはまだありません。試合の設定で「シュートの位置も記録する」をオンにすると、ここに出ます。</p>'}
    <div style="margin-top:14px"><button class="btn sm" id="stcsv"><svg class="ic"><use href="#i-save"/></svg>CSVで書き出す</button></div>`;
    window.__stRows=list}
  $('game').innerHTML=`<div class="gtop">${backBtn('gback')}<h1>通算成績</h1>${names.length?`<select class="inp" id="stteam" style="max-width:200px">${names.map(n=>`<option${n===stTeam?' selected':''}>${esc(n)}</option>`).join('')}</select>`:''}</div>${comps.length?`<select class="inp" id="stcomp" style="max-width:260px;margin-bottom:10px"><option value="">すべての大会・試合</option>${comps.map(c=>`<option value="${esc(c)}"${c===stComp?' selected':''}>${esc(c)}</option>`).join('')}</select>`:''}${body}
    <p class="mini">チーム名が同じ試合をまとめて集計します。選手は背番号と氏名が同じものを同じ選手として扱います。終了した試合（確定・没収・途中終了を含む）だけを集計します。平均得点と得失点差には没収試合を入れません。選手の試合数は、記録か出場があった試合の数です。</p>`;
  $('gback').onclick=()=>go('/game');if($('stteam'))$('stteam').onchange=e=>{stTeam=e.target.value;stPl='';gStats()};if($('stcomp'))$('stcomp').onchange=e=>{stComp=e.target.value;gStats()};if($('stpl'))$('stpl').onchange=e=>{stPl=e.target.value;gStats()};
  if($('stcsv'))$('stcsv').onclick=()=>{const q=v=>{v=String(v==null?'':v);if(/^[=+\-@\t\r]/.test(v)&&!/^[-+]?\d+(\.\d+)?$/.test(v))v="'"+v;return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
    const rows=[['チーム',stTeam],['大会',stComp||'すべて'],[],['背番号','氏名','試合','得点','平均','1P成功','1P試投','2P成功','2P試投','FT成功','FT試投','RB','AS','TOV','ファウル','プラスマイナス','平均出場(分)']].concat(window.__stRows.map(r=>[r.no,r.name,r.g,r.pts,r.g?(r.pts/r.g).toFixed(1):'',r.fg1[0],r.fg1[1],r.fg2[0],r.fg2[1],r.ft[0],r.ft[1],r.rb,r.as,r.tov,r.f,r.pm,r.g?(r.ms/r.g/60000).toFixed(1):'']));
    dlFile(safeName('3x3_通算成績_'+stTeam+(stComp?'_'+stComp:'')+'_'+ymd())+'.csv','﻿'+rows.map(r=>r.map(q).join(',')).join('\r\n'),'text/csv')}}

// ---------------- 出場時間と＋／−（交代の記録から計算。延長は時間に含めない） ----------------
const fmtPM=v=>v>0?'+'+v:String(v);
const fmtMin=ms=>{const s=Math.round(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
function lineupStats(g){const full=(+g.gmin||10)*60000;const res=[0,1].map(ti=>g.teams[ti].players.map(()=>({pm:0,ms:0})));
  const oc=[0,1].map(ti=>{const ps=g.teams[ti].players;let c=ps.map((p,i)=>p.start&&(p.no!==''||p.name)?i:-1).filter(i=>i>=0);if(!c.length)c=ps.map((p,i)=>p.no!==''||p.name?i:-1).filter(i=>i>=0);return c.slice(0,3)});
  const inAt=[0,1].map(ti=>{const m={};oc[ti].forEach(i=>m[i]=full);return m});
  for(const e of g.ev){const ti=e.team;if(ti!==0&&ti!==1)continue;
    if(e.k==='SUB'){const c=e.ot?0:Math.max(0,+e.clk||0);if(inAt[ti][e.out]!=null&&res[ti][e.out]){res[ti][e.out].ms+=Math.max(0,inAt[ti][e.out]-c);delete inAt[ti][e.out]}
      oc[ti]=oc[ti].map(i=>i===e.out?e.p:i);if(res[ti][e.p])inAt[ti][e.p]=c}
    else if(e.k==='1'||e.k==='2'||e.k==='F'){const v=e.k==='2'?2:1;oc[ti].forEach(i=>{if(res[ti][i])res[ti][i].pm+=v});oc[1-ti].forEach(i=>{if(res[1-ti][i])res[1-ti][i].pm-=v})}}
  const end=g.ot?0:Math.max(0,+g.rem||0);[0,1].forEach(ti=>{for(const i in inAt[ti])if(res[ti][i])res[ti][i].ms+=Math.max(0,inAt[ti][i]-end)});
  return res}

// シュートのエリア（3x3：ゴール下とアーク外の2Pが効率のよい場所）
function shotZone(e){const p=V(+e.x,+e.y);if(is3(p))return Math.abs(p.x)>=6.6&&p.y<=2.99?'2Pコーナー':'2Pトップ・ウイング';return dist(p,HOOP)<2?'ゴール下':'ミドル（1P）'}
function zoneTable(sh){const Z=['ゴール下','ミドル（1P）','2Pトップ・ウイング','2Pコーナー'];const by={};sh.forEach(e=>{const z=shotZone(e);const r=by[z]=by[z]||{a:0,m:0,p:0};r.a++;if(!/x$/.test(e.k)){r.m++;r.p+=e.k[0]==='2'?2:1}});
  const rows=Z.filter(z=>by[z]);if(!rows.length)return '';
  return `<div class="scrollx"><table class="stt" style="margin-top:8px"><tr><th>エリア</th><th>成功／試投</th><th>成功率</th><th>1本あたり</th></tr>${rows.map(z=>{const r=by[z];return `<tr><td>${z}</td><td>${r.m}/${r.a}</td><td>${Math.round(r.m/r.a*100)}%</td><td>${(r.p/r.a).toFixed(2)}点</td></tr>`}).join('')}</table></div>`}
