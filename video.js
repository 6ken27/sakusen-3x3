'use strict';
// =====================================================================
//  作戦の動画書き出し（端末内で録画。LINE・SNSに送れる縦長 1080×1350）
//  再生と同じ描画をSVG→canvasに描き、MediaRecorderで録る。外部には送信しない
// =====================================================================
const VW=1080,VH=1350,VB_Y=250,VB_H=Math.round(1080*11.8/15.8);
function vMime(){if(!window.MediaRecorder)return null;for(const m of ['video/mp4;codecs=avc1.640028','video/mp4','video/webm;codecs=vp9','video/webm'])if(MediaRecorder.isTypeSupported(m))return m;return null}
function vWrap(ctx,text,x,y,maxW,lh,maxLines){const out=[];let line='';for(const ch of text){if(ctx.measureText(line+ch).width>maxW&&line){out.push(line);line=ch}else line+=ch}if(line)out.push(line);
  out.slice(0,maxLines).forEach((l,i)=>ctx.fillText(i===maxLines-1&&out.length>maxLines?l.slice(0,-1)+'…':l,x,y+i*lh))}
function vRound(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}

let vBusy=false,vCancel=false,vWhy='';
async function exportVideo(){if(vBusy||!PB.res||!PB.play)return;const mime=vMime();
  const cv=document.createElement('canvas');cv.width=VW;cv.height=VH;
  if(!mime||!cv.captureStream){alert('このブラウザは動画の書き出しに対応していません。最新のChrome・Safari・Edgeでお試しください。');return}
  vBusy=true;vCancel=false;vWhy='';pbPause();
  const ov=document.createElement('div');ov.className='vov';ov.innerHTML='<div class="vexp"><b id="vttl">動画を作っています</b><div class="vbar"><i id="vfill"></i></div><small id="vpct">0%　画面を開いたまま待ってください</small><button class="btn sm" id="vstop">中止</button></div>';document.body.appendChild(ov);
  $('vstop').onclick=()=>{vCancel=true};
  const onHide=()=>{if(document.hidden){vCancel=true;vWhy='画面が切り替わったため、動画の書き出しを中止しました。画面を開いたまま待ってください'}};document.addEventListener('visibilitychange',onHide);
  const res=PB.res,play=PB.play,ctx=cv.getContext('2d');const font=getComputedStyle(document.body).fontFamily;
  const defs=(document.getElementById('wood')||{}).parentNode;const DEFS=defs?defs.outerHTML:'';
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','-0.4 -0.4 15.8 11.8');
  const cond=(res.log.find(l=>/^守備：/.test(l.msg))||{}).msg||'';
  const hold=1.2,total=res.dur+hold;const chunks=[];let stream=null,rec=null,blob=null;const img=new Image();
  const frame=async t=>{const idx=frameIdx(res,Math.min(res.dur,t));svg._court=false;renderBoard(svg,res,idx,{playing:true});
    const s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.4 -0.4 15.8 11.8" width="${VW}" height="${VB_H}"><style>.tk{font-family:${font.replace(/"/g,"'")}}</style>${DEFS}${svg.innerHTML}</svg>`;
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(s);try{await img.decode()}catch(e){}
    ctx.fillStyle='#F6F3EE';ctx.fillRect(0,0,VW,VH);ctx.textAlign='left';ctx.textBaseline='alphabetic';
    ctx.fillStyle='#E8742A';ctx.font=`700 30px ${font}`;ctx.fillText(CATN[play.cat]||'',56,82);
    ctx.fillStyle='#26211C';ctx.font=`800 64px ${font}`;vWrap(ctx,play.name||'',56,156,VW-112,70,1);
    ctx.fillStyle='#6E665D';ctx.font=`500 28px ${font}`;vWrap(ctx,play.sub||'',56,206,VW-112,34,1);
    ctx.drawImage(img,0,VB_Y,VW,VB_H);
    // その時点の判断・守備の動き
    let cap=null;for(const l of res.log){if(l.t>t+0.05)break;if(l.lv>=1)cap=l}
    const cy=VB_Y+VB_H+30;ctx.fillStyle='#FFFFFF';vRound(ctx,40,cy,VW-80,160,22);ctx.fill();
    ctx.fillStyle=cap&&cap.lv===2?'#E8742A':'#2F6DB5';ctx.fillRect(40,cy+24,8,112);
    ctx.fillStyle='#A0968B';ctx.font=`600 24px ${font}`;ctx.fillText((cap?cap.t.toFixed(1):'0.0')+'秒',76,cy+46);
    ctx.fillStyle='#26211C';ctx.font=`700 34px ${font}`;vWrap(ctx,cap?cap.msg:cond,76,cy+94,VW-160,42,2);
    // 進行バーと名前
    const by=cy+160+26;ctx.fillStyle='#E6DED3';ctx.fillRect(56,by,VW-112,6);ctx.fillStyle='#E8742A';ctx.fillRect(56,by,(VW-112)*Math.min(1,t/res.dur),6);
    ctx.fillStyle='#26211C';ctx.font=`800 30px ${font}`;ctx.fillText('うごく作戦ボード 3x3',56,VH-40);
    ctx.fillStyle='#A0968B';ctx.font=`500 24px ${font}`;ctx.textAlign='right';ctx.fillText(cond.replace(/^守備：/,'守備 '),VW-56,VH-42);ctx.textAlign='left'};
  try{stream=cv.captureStream(30);rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:6e6});
    rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};const stopped=new Promise(r=>rec.onstop=r);
    await frame(0);rec.start(250);const t0=performance.now();
    // 時刻は実際の経過時間で決める（描画が遅い端末でも動きの速さは同じ。遅れたコマは飛ばす）
    while(!vCancel){const el=(performance.now()-t0)/1000;await frame(Math.min(el,total));
      const p=Math.min(100,Math.round(el/total*100));$('vfill').style.width=p+'%';$('vpct').textContent=p+'%　画面を開いたまま待ってください';
      if(el>=total)break;await new Promise(r=>setTimeout(r,Math.max(0,1000/30-(performance.now()-t0-el*1000))))}
    rec.stop();await stopped;
    if(!vCancel&&chunks.length)blob=new Blob(chunks,{type:mime.split(';')[0]})}
  catch(e){vCancel=true;vWhy=vWhy||'動画を作れませんでした。別のブラウザでお試しください';try{if(rec&&rec.state!=='inactive')rec.stop()}catch(_){}}
  finally{document.removeEventListener('visibilitychange',onHide);if(stream)stream.getTracks().forEach(t=>t.stop());vBusy=false}
  if(!blob){ov.remove();if(vWhy)snack(vWhy);return}
  // 完成：共有シートはボタンを押した時に開く（ブラウザの決まりで、録画の後に自動では開けないため）
  const ext=mime.includes('mp4')?'mp4':'webm';const name=safeName((play.name||'作戦')+'_3x3')+'.'+ext;const file=new File([blob],name,{type:blob.type});
  const canShare=!!(navigator.canShare&&navigator.canShare({files:[file]}));const url=URL.createObjectURL(blob);
  ov.innerHTML=`<div class="vexp"><b>動画ができました</b><small>${(blob.size/1048576).toFixed(1)}MB・${Math.round(total)}秒${ext==='webm'?'<br>WebM形式です。iPhoneでは再生できない場合があります':''}</small>
    <div class="vbtns">${canShare?'<button class="btn sm fill" id="vshare">共有する</button>':''}<button class="btn sm${canShare?'':' fill'}" id="vsave">保存する</button><button class="btn sm" id="vclose">閉じる</button></div></div>`;
  const close=()=>{ov.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)};
  if($('vshare'))$('vshare').onclick=async()=>{try{await navigator.share({files:[file],title:play.name})}catch(e){}};
  $('vsave').onclick=()=>{const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();snack('動画を保存しました')};
  $('vclose').onclick=close}
$('pvideo').onclick=exportVideo;
