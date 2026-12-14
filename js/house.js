/* ==== Deadline Garden · Our house ====
   A little house you decorate TOGETHER with the character (one shared house, four rooms).
   Isometric (2.5D) rooms drawn in code. Furniture is bought with 🪙 gold; whoever buys it owns it.
   Moving the other one's things works at once but leaves a note; you can talk each other round.
   The character only takes part when an API is set up, at most WEEK_MAX visits a week, and never in a locked room.
   State: localStorage + cloud field `house`. Merge: items/rooms by their own edit time, everything else unioned. */
(function(){
'use strict';
const KEY='deadline-garden-house-v1',N=8,WH=4.5,TW=64,TH=32,WT=.3,SLAB=.35,WEEK_MAX=2,SESSION_MAX=2,LISTING_MAX=30,FULL=.5;
const zh=()=>typeof uiLanguage!=='undefined'&&uiLanguage==='zh';
const L=(en,cn)=>zh()?cn:en;
const esc=s=>String(s??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const say=(en,cn)=>{try{toast(L(en,cn))}catch{}};
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2);
const clone=o=>JSON.parse(JSON.stringify(o));
const r1=n=>Math.round((Number(n)||0)*10)/10;
const fmt=n=>{n=r1(n);return Number.isInteger(n)?String(n):n.toFixed(1)};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const cname=()=>{try{return Char.name()}catch{return L('Character','角色')}};
const cemoji=()=>{try{return Char.emoji()}catch{return '✨'}};
const uname=()=>{try{return Char.userName()}catch{return L('you','你')}};
const charActive=()=>{try{return !!(window.Char&&Char.mode()&&Char.hasAI())}catch{return false}};
const GD=()=>window.DeadlineGarden;
const gold=w=>{try{return GD().wallet.gold(w)}catch{return 0}};
const spend=(w,n)=>{try{return GD().wallet.spend(w,n)}catch{return false}};
const addGold=(w,n)=>{try{GD().wallet.add(w,n)}catch{}};
const RATE=10,checks=w=>{try{return Math.floor(GD().wallet.checks(w))}catch{return 0}};
const funds=w=>gold(w)+checks(w)*RATE; // gold plus what their ✓ would turn into
const needChecks=(w,price)=>Math.max(0,Math.ceil((price-gold(w))/RATE));
/* short of gold? turn just enough ✓ into gold (1 ✓ = 10 🪙) */
function cover(w,price){if(gold(w)+1e-9>=price)return true;const n=needChecks(w,price);if(n>checks(w))return false;try{return GD().wallet.toGold(w,n)&&gold(w)+1e-9>=price}catch{return false}}
function shade(c,a){if(!/^#[0-9a-f]{6}$/i.test(c))return c;const n=parseInt(c.slice(1),16),t=a<0?0:255,p=Math.abs(a),f=x=>Math.round(x+(t-x)*p);return '#'+[(n>>16)&255,(n>>8)&255,n&255].map(f).map(x=>x.toString(16).padStart(2,'0')).join('')}

/* ---------- isometric drawing ----------
   world: x runs along the RIGHT back wall, y along the LEFT back wall, z up; 1 unit = 1 floor cell.
   (0,0) is the back corner. Screen: x → down-right, y → down-left. */
const P=(x,y,z=0)=>[(x-y)*TW/2,(x+y)*TH/2-z*TH];
const pts=a=>a.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
const poly=(a,f,extra='')=>`<polygon points="${pts(a)}" fill="${f}"${extra}/>`;
const unproj=(sx,sy,z=0)=>{const a=sx/(TW/2),b=(sy+z*TH)/(TH/2);return [(a+b)/2,(b-a)/2]};
function boxSVG(x0,y0,z0,x1,y1,z1,c){
  const hex=/^#/.test(c),st=hex?` stroke="${shade(c,-.3)}" stroke-width=".7" stroke-linejoin="round"`:' stroke="rgba(255,255,255,.55)" stroke-width=".7"';
  return poly([P(x0,y1,z0),P(x1,y1,z0),P(x1,y1,z1),P(x0,y1,z1)],c,st)+poly([P(x1,y0,z0),P(x1,y1,z0),P(x1,y1,z1),P(x1,y0,z1)],hex?shade(c,-.14):c,st)+poly([P(x0,y0,z1),P(x1,y0,z1),P(x1,y1,z1),P(x0,y1,z1)],hex?shade(c,.16):c,st);
}
function cylSVG(cx,cy,z,r,h,c,top){
  const rx=r*TW/Math.SQRT2,ry=rx/2,[bx,by]=P(cx,cy,z),[tx,ty]=P(cx,cy,z+h),st=` stroke="${shade(c,-.3)}" stroke-width=".7"`,f=n=>n.toFixed(1);
  return `<path d="M${f(tx-rx)} ${f(ty)} L${f(bx-rx)} ${f(by)} A${f(rx)} ${f(ry)} 0 0 0 ${f(bx+rx)} ${f(by)} L${f(tx+rx)} ${f(ty)}Z" fill="${shade(c,-.06)}"${st}/><ellipse cx="${f(tx)}" cy="${f(ty)}" rx="${f(rx)}" ry="${f(ry)}" fill="${top||shade(c,.14)}"${st}/>`;
}
/* parts, in the piece's own frame: u along its width, v along its depth (front = v max), z up */
const B=(u0,v0,z0,u1,v1,z1,c,d)=>({k:'b',u0,v0,z0,u1,v1,z1,c,d:d||[]});
const C=(u,v,z,r,h,c,top)=>({k:'c',u,v,z,r,h,c,top});
const SP=(u,v,z,r,c)=>({k:'s',u,v,z,r,c});
const legs=(u0,v0,u1,v1,h,s,c)=>[[u0,v0],[u1-s,v0],[u0,v1-s],[u1-s,v1-s]].map(([u,v])=>B(u,v,0,u+s,v+s,h,c));
function panels(cols,rows,c,knob='#e6d2a2',face='f'){const d=[],pw=1/cols,ph=1/rows;for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){const s0=i*pw+.035,s1=(i+1)*pw-.035,t0=j*ph+.06,t1=(j+1)*ph-.06,m=(s0+s1)/2,tm=(t0+t1)/2;d.push([face,s0,t0,s1,t1,c]);d.push(rows>1?[face,m-.06,tm-.04,m+.06,tm+.04,knob]:[face,i?s0+.03:s1-.05,tm-.08,i?s0+.05:s1-.03,tm+.08,knob])}return d}
const WOOD='#c89a6a',DWOOD='#8a5f3e',WHITE='#f6f3ec',METAL='#a9b2b6',DARK='#3a3e42';
const FAB=['#8fcfb8','#ef9fb3','#9fb4ea','#e9c37a','#a9abb0','#c4a3e3','#f1ece2'];
const WOODS=['#c89a6a','#8a5f3e','#efe8dc','#6d7378','#e9b9c5','#a7d3c4'];
const APPL=['#f6f3ec','#a7d8cb','#f2bccb','#c9ccd1','#f3d27a','#9fb4ea'];
const BOOKC=['#d9534f','#4a90d9','#f2c14e','#5fa86f','#9b7fd1','#e07a5f','#3d5a80','#f4a6c0'];
function books(rows,s0=.1,s1=.88){const d=[];rows.forEach(([a,b],r)=>{let s=s0,i=r*3;while(s<s1-.05){const w=.05+((i*7)%4)*.014,h=(b-a)*(1-((i*5)%3)*.12);d.push(['f',s,a,Math.min(s1,s+w),a+h,BOOKC[i%BOOKC.length]]);s+=w+.012;i++}});return d}

/* ---------- wall & rug art (flat SVG in the piece's own units; y down) ---------- */
const W=w=>w.toFixed(2);
const winArt=(w,h)=>`<rect x="0" y="0" width="${W(w)}" height="${W(h)}" rx=".06" fill="#fbfaf6"/><rect x=".12" y=".12" width="${W(w-.24)}" height="${W(h-.24)}" fill="#cfe9f7"/><path d="M.3 ${W(h*.7)} L${W(w*.55)} .3" stroke="#fff" stroke-width=".16" opacity=".6"/><rect x="${W(w/2-.05)}" y=".12" width=".1" height="${W(h-.24)}" fill="#fbfaf6"/><rect x=".12" y="${W(h/2-.05)}" width="${W(w-.24)}" height=".1" fill="#fbfaf6"/><rect x="-.08" y="${W(h-.05)}" width="${W(w+.16)}" height=".16" fill="#e3ded4"/>`;
const ART={
  window:(w,h)=>winArt(w,h),
  curtain:(w,h,t)=>`<g transform="translate(0 .3)">${winArt(w,h-.35)}</g><rect x="-.12" y=".14" width="${W(w+.24)}" height=".09" rx=".04" fill="#c9a24a"/><path d="M-.08 .2 h.6 c-.08 ${W(h*.45)} .14 ${W(h*.7)} -.06 ${W(h-.15)} h-.54z" fill="${t}"/><path d="M${W(w+.08)} .2 h-.6 c.08 ${W(h*.45)} -.14 ${W(h*.7)} .06 ${W(h-.15)} h.54z" fill="${t}"/><path d="M.12 .25 v${W(h-.5)} M${W(w-.12)} .25 v${W(h-.5)}" stroke="${shade(t,-.15)}" stroke-width=".05"/>`,
  painting:(w,h,t)=>`<rect width="${W(w)}" height="${W(h)}" fill="#e7c98f"/><rect x=".09" y=".09" width="${W(w-.18)}" height="${W(h-.18)}" fill="#fbf6ec"/><circle cx="${W(w*.36)}" cy="${W(h*.42)}" r="${W(h*.2)}" fill="${t}"/><path d="M.09 ${W(h-.12)} Q${W(w*.4)} ${W(h*.45)} ${W(w-.09)} ${W(h*.62)} V${W(h-.09)} H.09Z" fill="${shade(t,-.2)}"/>`,
  painting2:(w,h,t)=>`<rect width="${W(w)}" height="${W(h)}" fill="#fbfaf6"/><rect x=".08" y=".08" width="${W(w-.16)}" height="${W(h-.16)}" fill="${shade(t,.35)}"/>${[0,1,2].map(i=>`<path d="M${W(w*.18+i*.12)} ${W(h-.08)} a${W(.42-i*.12)} ${W(.42-i*.12)} 0 0 1 ${W(.84-i*.24)} 0" fill="none" stroke="${i%2?'#fff':t}" stroke-width=".1"/>`).join('')}<circle cx="${W(w*.78)}" cy="${W(h*.35)}" r=".16" fill="${shade(t,-.2)}"/>`,
  clock:(w,h,t)=>`<circle cx="${W(w/2)}" cy="${W(h/2)}" r=".42" fill="${t}"/><circle cx="${W(w/2)}" cy="${W(h/2)}" r=".34" fill="#fffdf8"/>${[0,1,2,3].map(i=>{const a=i*Math.PI/2;return `<rect x="${W(w/2+Math.cos(a)*.27-.02)}" y="${W(h/2+Math.sin(a)*.27-.02)}" width=".04" height=".04" fill="#6d6257"/>`}).join('')}<path d="M${W(w/2)} ${W(h/2)} L${W(w/2)} ${W(h/2-.22)} M${W(w/2)} ${W(h/2)} L${W(w/2+.15)} ${W(h/2+.06)}" stroke="#4a4038" stroke-width=".04" stroke-linecap="round"/>`,
  shelf:(w,h,t)=>{let s=`<path d="M.25 ${W(h-.1)} v.28 M${W(w-.25)} ${W(h-.1)} v.28" stroke="${shade(t,-.3)}" stroke-width=".07"/><rect x="0" y="${W(h-.14)}" width="${W(w)}" height=".11" rx=".02" fill="${t}"/>`;let x=.15,i=0;while(x<w*.55){const bw=.09+(i%3)*.03,bh=.38+(i%4)*.08;s+=`<rect x="${W(x)}" y="${W(h-.14-bh)}" width="${W(bw)}" height="${W(bh)}" fill="${BOOKC[i%BOOKC.length]}"/>`;x+=bw+.02;i++}return s+`<rect x="${W(w*.66)}" y="${W(h-.42)}" width=".32" height=".28" rx=".06" fill="#e7a07a"/><path d="M${W(w*.66+.16)} ${W(h-.42)} c-.12 -.25 .02 -.38 .14 -.42 M${W(w*.66+.16)} ${W(h-.42)} c.05 -.2 .2 -.25 .28 -.2" stroke="#6aa85c" stroke-width=".07" fill="none"/>`},
  mirror:(w,h,t)=>`<ellipse cx="${W(w/2)}" cy="${W(h/2)}" rx="${W(w/2-.04)}" ry="${W(h/2-.04)}" fill="${t}"/><ellipse cx="${W(w/2)}" cy="${W(h/2)}" rx="${W(w/2-.12)}" ry="${W(h/2-.12)}" fill="#e4f1f6"/><path d="M${W(w*.32)} ${W(h*.6)} L${W(w*.62)} ${W(h*.25)}" stroke="#fff" stroke-width=".07" opacity=".8"/>`,
  sconce:(w,h,t)=>`<rect x="${W(w/2-.07)}" y="${W(h*.5)}" width=".14" height=".26" rx=".04" fill="${t}"/><path d="M${W(w/2)} ${W(h*.6)} q.2 -.05 .2 -.25" stroke="${t}" stroke-width=".05" fill="none"/><circle cx="${W(w/2+.2)}" cy="${W(h*.3)}" r=".17" fill="#fff3c4"/><circle cx="${W(w/2+.2)}" cy="${W(h*.3)}" r=".28" fill="#fff3c4" opacity=".35"/>`,
  towel:(w,h,t)=>`<rect x=".1" y=".18" width="${W(w-.2)}" height=".06" rx=".03" fill="${METAL}"/><rect x=".25" y=".2" width="${W(w-.5)}" height="${W(h-.35)}" rx=".05" fill="${t}"/><rect x=".25" y="${W(h*.62)}" width="${W(w-.5)}" height=".08" fill="#fff" opacity=".7"/>`,
  poster:(w,h,t)=>`<rect width="${W(w)}" height="${W(h)}" fill="${t}"/><circle cx="${W(w/2)}" cy="${W(h*.38)}" r="${W(w*.26)}" fill="#fff" opacity=".85"/><rect x=".15" y="${W(h*.72)}" width="${W(w-.3)}" height=".08" fill="#fff" opacity=".9"/><rect x=".15" y="${W(h*.82)}" width="${W(w*.5)}" height=".06" fill="#fff" opacity=".7"/>`,
  door:(w,h,t)=>`<rect x="-.05" y="-.06" width="${W(w+.1)}" height="${W(h+.06)}" fill="#f4efe5"/><rect width="${W(w)}" height="${W(h)}" fill="${t}"/><rect x=".14" y=".18" width="${W(w-.28)}" height="${W(h*.36)}" fill="${shade(t,-.1)}"/><rect x=".14" y="${W(h*.52)}" width="${W(w-.28)}" height="${W(h*.4)}" fill="${shade(t,-.1)}"/><circle cx="${W(w-.16)}" cy="${W(h*.5)}" r=".055" fill="#c9a24a"/>`,
  rug:(w,d,t)=>`<rect x=".12" y=".12" width="${W(w-.24)}" height="${W(d-.24)}" rx=".18" fill="${t}"/><rect x=".32" y=".32" width="${W(w-.64)}" height="${W(d-.64)}" rx=".12" fill="none" stroke="${shade(t,.4)}" stroke-width=".07"/><rect x=".5" y=".5" width="${W(w-1)}" height="${W(d-1)}" rx=".08" fill="none" stroke="${shade(t,-.15)}" stroke-width=".05"/>`,
  roundrug:(w,d,t)=>`<ellipse cx="${W(w/2)}" cy="${W(d/2)}" rx="${W(w/2-.1)}" ry="${W(d/2-.1)}" fill="${t}"/><ellipse cx="${W(w/2)}" cy="${W(d/2)}" rx="${W(w/2-.38)}" ry="${W(d/2-.38)}" fill="none" stroke="${shade(t,.4)}" stroke-width=".08"/>`,
  mat:(w,d,t)=>`<rect x=".12" y=".18" width="${W(w-.24)}" height="${W(d-.36)}" rx=".12" fill="${t}"/>${[.35,.5,.65].map(f=>`<rect x=".2" y="${W(d*f-.02)}" width="${W(w-.4)}" height=".05" fill="#fff" opacity=".6"/>`).join('')}`,
};

/* ---------- catalog (prices in 🪙 gold) ---------- */
const F=[
 /* living room */
 {id:'sofa',cat:'living',en:'Sofa',cn:'沙发',p:60,w:2,d:1,tints:FAB,parts:t=>[...legs(.1,.4,1.9,.95,.15,.08,DWOOD),B(0,.35,.15,2,1,.5,t),B(0,0,.15,2,.35,1.35,t),B(0,.35,.5,.28,1,.92,t),B(1.72,.35,.5,2,1,.92,t),B(.28,.35,.5,1,1,.72,shade(t,.1)),B(1,.35,.5,1.72,1,.72,shade(t,.1)),B(.34,.36,.72,.64,.52,1.02,'#f7ead8')]},
 {id:'armchair',cat:'living',en:'Armchair',cn:'单人沙发',p:35,w:1,d:1,tints:FAB,parts:t=>[...legs(.14,.4,.86,.92,.15,.07,DWOOD),B(.08,.32,.15,.92,1,.5,t),B(.08,.04,.15,.92,.32,1.3,t),B(.08,.32,.5,.24,1,.88,t),B(.76,.32,.5,.92,1,.88,t),B(.24,.32,.5,.76,1,.7,shade(t,.1))]},
 {id:'coffeetable',cat:'living',en:'Coffee table',cn:'茶几',p:30,w:2,d:1,surf:.62,tints:WOODS,parts:t=>[...legs(.2,.25,1.8,.8,.52,.08,shade(t,-.15)),B(.3,.35,.16,1.7,.7,.22,shade(t,-.08)),B(.12,.18,.52,1.88,.88,.62,t)]},
 {id:'sidetable',cat:'living',en:'Round side table',cn:'圆边几',p:18,w:1,d:1,surf:.66,tints:WOODS,parts:t=>[C(.5,.5,0,.2,.04,shade(t,-.2)),C(.5,.5,.04,.05,.56,shade(t,-.2)),C(.5,.5,.6,.36,.06,t)]},
 {id:'tvunit',cat:'living',en:'TV & cabinet',cn:'电视柜',p:70,w:2,d:1,tints:WOODS,parts:t=>[B(0,.42,0,2,1,.6,t,panels(2,1,shade(t,-.1))),B(.9,.55,.6,1.1,.72,.66,DARK),B(.3,.58,.66,1.7,.68,1.55,'#2b2f33',[['f',.03,.06,.97,.95,'#4f6b85'],['f',.08,.5,.5,.9,'#5d7d99']])]},
 {id:'bookshelf',cat:'living',en:'Bookshelf',cn:'书架',p:45,w:1,d:1,tints:WOODS,parts:t=>[B(0,.45,0,1,1,2.6,t,[['f',.07,.03,.93,.97,shade(t,-.42)],...books([[.06,.29],[.39,.62],[.72,.94]]),['f',.07,.33,.93,.36,t],['f',.07,.66,.93,.69,t]])]},
 {id:'floorlamp',cat:'living',en:'Floor lamp',cn:'落地灯',p:25,w:1,d:1,tints:['#f6e7c8','#f4c7d0','#cfe6dc','#d6dbf2'],parts:t=>[C(.5,.5,0,.2,.05,DARK),C(.5,.5,.05,.035,2.1,DARK),C(.5,.5,2.1,.3,.42,t,'#fff6d8')]},
 {id:'fireplace',cat:'living',en:'Fireplace',cn:'壁炉',p:90,w:2,d:1,tints:['#b86b55','#e7e1d8','#8b8f94'],parts:t=>[B(0,.45,0,2,1,1.85,t,[['f',.25,0,.75,.58,'#3a2a25'],['f',.33,.02,.67,.34,'#f0903c'],['f',.42,.02,.58,.22,'#ffd36b'],['f',.05,.72,.2,.76,shade(t,-.12)],['f',.8,.4,.95,.44,shade(t,-.12)],['f',.08,.25,.2,.29,shade(t,-.12)]]),B(0,.35,1.85,2,1,2,'#f1ebe2')]},
 {id:'piano',cat:'living',en:'Upright piano',cn:'立式钢琴',p:120,w:2,d:1,tints:['#2d2a2a','#f3efe6','#8a5f3e'],parts:t=>[B(0,.08,0,2,.6,1.75,t,[['f',.08,.05,.92,.4,shade(t,.06)]]),B(.03,.88,0,.13,.98,.85,t),B(1.87,.88,0,1.97,.98,.85,t),B(.03,.6,.85,1.97,.98,.96,t,[['t',.02,.05,.98,.75,'#f7f4ee'],...Array.from({length:14},(_,i)=>i%7===2||i%7===6?null:['t',.05+i*.066,.05,.09+i*.066,.45,'#222']).filter(Boolean)])]},
 {id:'sideboard',cat:'living',en:'Sideboard',cn:'矮柜',p:40,w:2,d:1,surf:1.1,tints:WOODS,parts:t=>[...legs(.06,.45,1.94,.98,.15,.06,shade(t,-.25)),B(0,.4,.15,2,1,1.1,t,panels(3,1,shade(t,-.08)))]},
 {id:'pouf',cat:'living',en:'Pouf',cn:'坐墩',p:15,w:1,d:1,surf:.55,tints:FAB,parts:t=>[C(.5,.5,0,.32,.55,t)]},
 {id:'bigplant',cat:'living',en:'Potted tree',cn:'大盆栽',p:22,w:1,d:1,tints:['#d0855a','#f3efe6','#6d7378'],parts:t=>[C(.5,.5,0,.26,.55,t),SP(.48,.5,.95,.3,'#5fa86f'),SP(.32,.62,1.25,.22,'#4f9a4f'),SP(.62,.4,1.38,.24,'#6cb35d'),SP(.5,.52,1.62,.2,'#5aa34f')]},
 /* bedroom */
 {id:'bed',cat:'bedroom',en:'Single bed',cn:'单人床',p:50,w:1,d:2,tints:FAB,parts:t=>[B(0,.12,0,1,2,.4,WOOD),B(0,0,0,1,.12,1.4,WOOD),B(.04,.14,.4,.96,1.96,.62,'#fbf8f2'),B(.04,.85,.62,.96,1.96,.7,t),B(.15,.22,.62,.85,.6,.8,'#ffffff')]},
 {id:'doublebed',cat:'bedroom',en:'Double bed',cn:'双人床',p:90,w:2,d:2,tints:FAB,parts:t=>[B(0,.12,0,2,2,.4,WOOD),B(0,0,0,2,.12,1.5,WOOD,[['f',.05,.4,.95,.9,shade(WOOD,.1)]]),B(.05,.14,.4,1.95,1.96,.64,'#fbf8f2'),B(.05,.85,.64,1.95,1.96,.72,t,[['t',.1,.2,.9,.26,shade(t,.25)]]),B(.15,.22,.64,.9,.6,.82,'#ffffff'),B(1.1,.22,.64,1.85,.6,.82,'#ffffff')]},
 {id:'nightstand',cat:'bedroom',en:'Nightstand',cn:'床头柜',p:20,w:1,d:1,surf:.75,tints:WOODS,parts:t=>[B(.15,.35,0,.85,.95,.75,t,panels(1,2,shade(t,-.1)))]},
 {id:'wardrobe',cat:'bedroom',en:'Wardrobe',cn:'衣柜',p:70,w:2,d:1,tints:WOODS,parts:t=>[B(0,.35,0,2,1,3.1,t,panels(2,1,shade(t,-.07)))]},
 {id:'dresser',cat:'bedroom',en:'Dresser',cn:'五斗柜',p:50,w:2,d:1,surf:1.3,tints:WOODS,parts:t=>[B(0,.4,0,2,1,1.3,t,panels(2,3,shade(t,-.08)))]},
 {id:'desk',cat:'bedroom',en:'Desk',cn:'书桌',p:40,w:2,d:1,surf:1.05,tints:WOODS,parts:t=>[B(.05,.3,0,.15,.95,.95,shade(t,-.1)),B(1.4,.3,0,1.95,.95,.95,t,panels(1,3,shade(t,-.1))),B(0,.25,.95,2,1,1.05,t)]},
 {id:'chair',cat:'bedroom',en:'Chair',cn:'椅子',p:18,w:1,d:1,tints:[...WOODS,...FAB.slice(0,3)],parts:t=>[...legs(.22,.22,.78,.78,.62,.07,shade(t,-.2)),B(.18,.2,.62,.82,.82,.72,t),B(.18,.1,.72,.82,.2,1.55,t)]},
 {id:'beanbag',cat:'bedroom',en:'Bean bag',cn:'懒人沙发',p:25,w:1,d:1,tints:FAB,parts:t=>[SP(.5,.55,.3,.38,t),SP(.5,.3,.62,.28,shade(t,-.06))]},
 /* kitchen */
 {id:'fridge',cat:'kitchen',en:'Fridge',cn:'冰箱',p:70,w:1,d:1,tints:APPL,parts:t=>[B(.06,.2,0,.94,1,3,t,[['f',.03,.64,.97,.98,shade(t,.06)],['f',.03,.62,.97,.64,shade(t,-.25)],['f',.08,.68,.12,.86,METAL],['f',.08,.3,.12,.56,METAL]])]},
 {id:'stove',cat:'kitchen',en:'Stove & oven',cn:'灶台烤箱',p:60,w:1,d:1,surf:1.5,tints:APPL,parts:t=>[B(0,.2,0,1,1,1.5,t,[['f',.12,.1,.88,.62,DARK],['f',.18,.16,.82,.56,'#5d6b74'],['f',.1,.72,.9,.78,METAL],['t',.12,.12,.44,.44,'#2b2f33','o'],['t',.56,.12,.88,.44,'#2b2f33','o'],['t',.12,.56,.44,.88,'#2b2f33','o'],['t',.56,.56,.88,.88,'#2b2f33','o']])]},
 {id:'counter',cat:'kitchen',en:'Counter',cn:'橱柜台面',p:25,w:1,d:1,surf:1.5,tints:APPL,parts:t=>[B(0,.2,0,1,1,1.4,t,panels(1,1,shade(t,-.06))),B(0,.15,1.4,1,1,1.5,'#e8e4dc')]},
 {id:'sinkcounter',cat:'kitchen',en:'Sink counter',cn:'水槽柜',p:35,w:1,d:1,tints:APPL,parts:t=>[B(0,.2,0,1,1,1.4,t,panels(2,1,shade(t,-.06))),B(0,.15,1.4,1,1,1.5,'#e8e4dc',[['t',.18,.3,.82,.82,'#b8c4c9']]),B(.45,.17,1.5,.55,.27,1.78,METAL)]},
 {id:'diningtable',cat:'kitchen',en:'Dining table',cn:'餐桌',p:50,w:2,d:2,surf:1.27,tints:WOODS,parts:t=>[...legs(.2,.2,1.8,1.8,1.15,.1,shade(t,-.15)),B(.1,.1,1.15,1.9,1.9,1.27,t)]},
 {id:'pantry',cat:'kitchen',en:'Tall cabinet',cn:'高柜',p:40,w:1,d:1,tints:APPL,parts:t=>[B(.05,.4,0,.95,1,3,t,panels(1,2,shade(t,-.06)))]},
 {id:'stool',cat:'kitchen',en:'Bar stool',cn:'高脚凳',p:14,w:1,d:1,tints:WOODS,parts:t=>[C(.5,.5,0,.2,.04,METAL),C(.5,.5,.04,.04,1,METAL),C(.5,.5,1.04,.26,.1,t)]},
 /* bathroom */
 {id:'bathtub',cat:'bath',en:'Bathtub',cn:'浴缸',p:80,w:2,d:1,tints:['#f7f7f4','#f2c3cf','#a8d8cf','#2f3438'],parts:t=>[...legs(.12,.2,1.88,.95,.14,.1,'#c9a24a'),B(0,.12,.14,2,1,1,t,[['t',.06,.12,.94,.88,'#9fd0e0','o'],['t',.12,.22,.4,.6,'#c8e7f1','o']]),B(1.84,.14,1,1.92,.22,1.3,METAL)]},
 {id:'toilet',cat:'bath',en:'Toilet',cn:'马桶',p:40,w:1,d:1,tints:['#fbfbf8','#f2c3cf','#a8d8cf'],parts:t=>[B(.25,.1,.5,.75,.34,1.3,'#fbfbf8',[['t',.4,.3,.6,.6,METAL]]),C(.5,.66,0,.17,.36,'#fbfbf8'),C(.5,.66,.36,.27,.3,'#fbfbf8'),C(.5,.66,.66,.29,.07,t)]},
 {id:'vanity',cat:'bath',en:'Wash basin',cn:'洗手台',p:40,w:1,d:1,tints:WOODS,parts:t=>[B(.08,.35,0,.92,1,1.3,t,panels(2,1,shade(t,-.08))),B(.05,.3,1.3,.95,1,1.4,'#fbfbf8',[['t',.2,.25,.8,.8,'#c4d4da','o']]),B(.45,.31,1.4,.55,.41,1.62,METAL)]},
 {id:'shower',cat:'bath',en:'Shower',cn:'淋浴间',p:70,w:1,d:1,tints:['#eef1f2'],parts:t=>[B(0,0,0,1,1,.12,t),B(.45,.05,.12,.55,.12,3.1,METAL),B(.3,.05,2.85,.7,.42,2.95,METAL),B(0,.95,.12,.95,1,3.1,'rgba(170,215,235,.35)'),B(.95,0,.12,1,1,3.1,'rgba(170,215,235,.35)')]},
 {id:'washer',cat:'bath',en:'Washing machine',cn:'洗衣机',p:60,w:1,d:1,surf:1.5,tints:APPL,parts:t=>[B(.06,.15,0,.94,1,1.5,t,[['f',.18,.1,.82,.72,'#9aa3a8','o'],['f',.26,.18,.74,.64,'#bfe0ef','o'],['f',.06,.82,.4,.92,'#c9ccd1'],['f',.75,.82,.85,.92,'#5fa86f']])]},
 /* rugs */
 {id:'rug',cat:'rug',layer:'rug',en:'Rug',cn:'地毯',p:30,w:3,d:2,tints:['#e9b3a8','#9fc7b8','#b7bfe6','#ecd28f','#cfcac2','#c7a7d9'],art:ART.rug},
 {id:'bigrug',cat:'rug',layer:'rug',en:'Big rug',cn:'大地毯',p:45,w:4,d:3,tints:['#e9b3a8','#9fc7b8','#b7bfe6','#ecd28f','#cfcac2','#c7a7d9'],art:ART.rug},
 {id:'roundrug',cat:'rug',layer:'rug',en:'Round rug',cn:'圆地毯',p:25,w:2,d:2,tints:['#f2c1c9','#a8d8cf','#c9d3f0','#f3dc9a'],art:ART.roundrug},
 {id:'mat',cat:'rug',layer:'rug',en:'Bath mat',cn:'脚垫',p:12,w:1,d:1,tints:['#a8d8cf','#f2c1c9','#c9d3f0'],art:ART.mat},
 /* on the walls */
 {id:'window',cat:'wall',layer:'wall',en:'Window',cn:'窗户',p:30,w:2,h:2,z:1.2,art:ART.window},
 {id:'curtain',cat:'wall',layer:'wall',en:'Window with curtains',cn:'带窗帘的窗',p:45,w:2,h:2.5,z:1,tints:['#e9a8b6','#9fc7b8','#b7bfe6','#ecd28f','#f3efe6'],art:ART.curtain},
 {id:'painting',cat:'wall',layer:'wall',en:'Painting',cn:'小画',p:20,w:1,h:1,z:2,tints:['#e57373','#64b5a5','#7986cb','#f0b65a'],art:ART.painting},
 {id:'painting2',cat:'wall',layer:'wall',en:'Wide painting',cn:'横幅画',p:35,w:2,h:1,z:2,tints:['#e88aa0','#6fbfa8','#8ea2e6','#e9b85c'],art:ART.painting2},
 {id:'clock',cat:'wall',layer:'wall',en:'Wall clock',cn:'挂钟',p:18,w:1,h:1,z:2.5,tints:['#e9c37a','#ef9fb3','#8fcfb8','#6d7378'],art:ART.clock},
 {id:'wallshelf',cat:'wall',layer:'wall',en:'Wall shelf',cn:'墙上置物架',p:22,w:2,h:1,z:2,tints:WOODS,art:ART.shelf},
 {id:'mirror',cat:'wall',layer:'wall',en:'Mirror',cn:'镜子',p:25,w:1,h:1.5,z:1.5,tints:['#e9c37a','#f3efe6','#6d7378'],art:ART.mirror},
 {id:'sconce',cat:'wall',layer:'wall',en:'Wall lamp',cn:'壁灯',p:15,w:1,h:1,z:2.5,tints:['#c9a24a','#6d7378','#f3efe6'],art:ART.sconce},
 {id:'towelrack',cat:'wall',layer:'wall',en:'Towel rack',cn:'毛巾架',p:12,w:1,h:1,z:1.5,tints:['#a8d8cf','#f2c1c9','#f3efe6','#c9d3f0'],art:ART.towel},
 {id:'poster',cat:'wall',layer:'wall',en:'Poster',cn:'海报',p:12,w:1,h:1.5,z:1.5,tints:['#f4a6c0','#7fc8b6','#8ea2e6','#f2c14e'],art:ART.poster},
 {id:'door',cat:'wall',layer:'wall',floorOnly:true,en:'Door',cn:'门',p:30,w:1,h:3,z:0,tints:['#c89a6a','#f3efe6','#9fc7b8','#e9b3a8'],art:ART.door},
 /* small things — on the floor or on top of a table, counter, shelf… */
 {id:'tablelamp',cat:'small',layer:'small',en:'Table lamp',cn:'台灯',p:12,tints:['#f6e7c8','#f4c7d0','#cfe6dc','#d6dbf2'],parts:t=>[C(.5,.5,0,.13,.04,DARK),C(.5,.5,.04,.025,.36,DARK),C(.5,.5,.4,.19,.3,t,'#fff6d8')]},
 {id:'microwave',cat:'small',layer:'small',en:'Microwave',cn:'微波炉',p:25,tints:APPL,parts:t=>[B(.12,.28,0,.88,.82,.48,t,[['f',.06,.15,.66,.85,DARK],['f',.74,.2,.92,.8,'#bfc3c6']])]},
 {id:'toaster',cat:'small',layer:'small',en:'Toaster',cn:'烤面包机',p:15,tints:APPL,parts:t=>[B(.25,.35,0,.75,.7,.36,t,[['t',.2,.22,.8,.4,DARK],['t',.2,.6,.8,.78,DARK]])]},
 {id:'laptop',cat:'small',layer:'small',en:'Laptop',cn:'笔记本电脑',p:40,tints:['#c9ccd1','#f2c3cf','#3a3e42'],parts:t=>[B(.2,.3,0,.8,.78,.04,t),B(.2,.28,.04,.8,.32,.46,t,[['f',.06,.08,.94,.92,'#5d7a96']])]},
];
const EMO=[['moai','🗿',18,'Moai','复活节岛石像',1.25],['candle','🕯️',6,'Candle','蜡烛',.8],['lantern','🏮',10,'Lantern','灯笼',1],['coffee','☕',6,'Coffee','咖啡',.75],['teapot','🫖',10,'Teapot','茶壶',.85],['hotpot','🍲',12,'Hot pot','火锅',.9],['books','📚',8,'Books','一摞书',.85],['basket','🧺',10,'Laundry basket','脏衣篮',1],['bucket','🪣',6,'Bucket','水桶',.9],['bin','🗑️',6,'Bin','垃圾桶',.95],['box','📦',6,'Box','纸箱',.95]];
for(const [id,e,p,en,cn,s] of EMO)F.push({id,cat:'small',layer:'small',emoji:e,s,p,en,cn});
for(const f of F){f.layer=f.layer||'floor';if(f.layer==='small'){f.w=1;f.d=1}if(!f.tints)f.tints=['#ffffff']}
const FMAP=Object.fromEntries(F.map(f=>[f.id,f]));
const WALLS={cream:{c:'#f3e8d6',en:'Cream',cn:'奶油色',p:0},pink:{c:'#f5d5d9',en:'Blush pink',cn:'樱花粉',p:0},butter:{c:'#f6e6b4',en:'Butter',cn:'奶黄',p:0},sky:{c:'#d2e6f1',en:'Sky blue',cn:'天空蓝',p:0},
  mint:{c:'#cbe9dc',en:'Mint',cn:'薄荷绿',p:25},lavender:{c:'#e0d6f0',en:'Lavender',cn:'薰衣草紫',p:25},sage:{c:'#d2dbc2',en:'Sage',cn:'灰绿',p:25},peach:{c:'#f7d9c4',en:'Peach',cn:'蜜桃',p:25},
  stripe:{c:'#d7ece3',k:'stripe',en:'Mint stripes',cn:'薄荷条纹',p:35},rose:{c:'#f3d3dc',k:'stripe',en:'Pink stripes',cn:'粉色条纹',p:35},panel:{c:'#f1e6d3',k:'panel',en:'Wood panelling',cn:'木墙裙',p:40},bluepanel:{c:'#d6e3ef',k:'panel',en:'Blue panelling',cn:'蓝色墙裙',p:40}};
const FLOORS={oak:{a:'#dcb68c',b:'#d3ab80',k:'plank',en:'Oak',cn:'橡木地板',p:0},check:{a:'#f4f0e7',b:'#d9dfe3',k:'check',en:'Checker tiles',cn:'格子瓷砖',p:0},tile:{a:'#e6eef1',b:'#dbe6ea',k:'check',en:'Pale tiles',cn:'浅色瓷砖',p:0},
  light:{a:'#ecd8bd',b:'#e4cfb1',k:'plank',en:'Light wood',cn:'浅木地板',p:30},walnut:{a:'#a57856',b:'#9b6f4d',k:'plank',en:'Walnut',cn:'胡桃木地板',p:30},pinkcarpet:{a:'#f2cdd3',b:'#efc6cd',k:'plain',en:'Pink carpet',cn:'粉色地毯',p:30},
  bluecarpet:{a:'#cfdcf0',b:'#c8d6ec',k:'plain',en:'Blue carpet',cn:'蓝色地毯',p:30},mintcheck:{a:'#f3f7f4',b:'#bfe2d3',k:'check',en:'Mint checker',cn:'薄荷格子砖',p:30},gray:{a:'#cfd3d6',b:'#c6cacd',k:'check',en:'Gray tiles',cn:'灰色瓷砖',p:30}};
const ROOMS=[{id:'living',en:'Living room',cn:'客厅',e:'🛋',wall:'cream',floor:'oak'},{id:'bedroom',en:'Bedroom',cn:'卧室',e:'🛏',wall:'pink',floor:'oak'},{id:'kitchen',en:'Kitchen',cn:'厨房',e:'🍳',wall:'butter',floor:'check'},{id:'bath',en:'Bathroom',cn:'浴室',e:'🛁',wall:'sky',floor:'tile'}];
const roomName=id=>{const r=ROOMS.find(x=>x.id===id);return r?L(r.en,r.cn):id};
const SHOP_TABS=[['living','Living room','客厅'],['bedroom','Bedroom','卧室'],['kitchen','Kitchen','厨房'],['bath','Bathroom','浴室'],['wall','On the wall','墙上'],['small','Small things','小摆件'],['rug','Rugs','地毯'],['style','Walls & floors','墙纸地板'],['custom','Listed by you','上架']];
const CUSTOM_KINDS={f1:{layer:'floor',w:1,d:1,en:'Floor · 1×1',cn:'地上 · 1×1'},f2:{layer:'floor',w:2,d:1,en:'Floor · 2×1',cn:'地上 · 2×1'},f4:{layer:'floor',w:2,d:2,en:'Floor · 2×2',cn:'地上 · 2×2'},w1:{layer:'wall',w:1,en:'Wall · 1 wide',cn:'墙上 · 1 格宽'},w2:{layer:'wall',w:2,en:'Wall · 2 wide',cn:'墙上 · 2 格宽'},s:{layer:'small',w:1,d:1,en:'Small (fits on tables)',cn:'小摆件（可放桌上）'},r4:{layer:'rug',w:2,d:2,en:'Rug · 2×2',cn:'地毯 · 2×2'},r6:{layer:'rug',w:3,d:2,en:'Rug · 3×2',cn:'地毯 · 3×2'}};

/* ---------- state ---------- */
function blank(){return {version:1,rooms:Object.fromEntries(ROOMS.map(r=>[r.id,{wall:r.wall,floor:r.floor,lock:false,at:0}])),styles:[],items:{},listings:[],notes:[],loans:[],charLog:[],lastTry:0,news:null,updatedAt:0}}
function norm(h){
  const b=blank();if(!h||typeof h!=='object')return b;
  for(const r of ROOMS){const x=h.rooms&&h.rooms[r.id];if(x&&typeof x==='object')b.rooms[r.id]={wall:WALLS[x.wall]?x.wall:r.wall,floor:FLOORS[x.floor]?x.floor:r.floor,lock:!!x.lock,at:Number(x.at)||0}}
  b.styles=Array.isArray(h.styles)?[...new Set(h.styles.map(String))]:[];
  if(h.items&&typeof h.items==='object')for(const [id,i] of Object.entries(h.items)){if(!i||!i.kind)continue;b.items[id]={id,kind:String(i.kind),room:ROOMS.some(r=>r.id===i.room)?i.room:'',x:i.x|0,y:i.y|0,z:Number(i.z)||0,rot:(i.rot|0)&3,wall:i.wall==='L'||i.wall==='R'?i.wall:'',on:String(i.on||''),tint:i.tint|0,owner:i.owner==='char'?'char':'me',paidBy:i.paidBy==='char'||i.paidBy==='me'?i.paidBy:'',at:Number(i.at)||0}}
  b.listings=Array.isArray(h.listings)?h.listings.filter(l=>l&&l.id&&typeof l.img==='string'&&l.img.startsWith('data:image/')&&CUSTOM_KINDS[l.kind]).map(l=>({id:String(l.id),name:String(l.name||'').slice(0,30),img:l.img,kind:l.kind,ar:Math.max(.2,Math.min(4,Number(l.ar)||1)),price:Math.max(1,Math.floor(Number(l.price)||1)),stock:Math.max(0,Math.floor(Number(l.stock)||0)),sold:Math.max(0,Math.floor(Number(l.sold)||0)),by:l.by==='char'?'char':'me',gone:!!l.gone,at:Number(l.at)||0})):[];
  b.notes=Array.isArray(h.notes)?h.notes.filter(n=>n&&n.id).map(n=>({...n,id:String(n.id),msgs:Array.isArray(n.msgs)?n.msgs.filter(m=>m&&m.id):[],status:n.status==='done'?'done':'open',seen:!!n.seen,at:Number(n.at)||0})).slice(-120):[];
  b.loans=Array.isArray(h.loans)?h.loans.filter(l=>l&&l.id).map(l=>({id:String(l.id),at:Number(l.at)||0,dir:l.dir==='out'?'out':'in',amount:Math.max(0,Math.floor(Number(l.amount)||0)),repaid:Math.max(0,Math.floor(Number(l.repaid)||0)),why:String(l.why||'')})):[];
  b.charLog=Array.isArray(h.charLog)?h.charLog.filter(x=>x&&x.id).map(x=>({id:String(x.id),at:Number(x.at)||0,room:String(x.room||''),n:x.n|0})).slice(-60):[];
  b.lastTry=Number(h.lastTry)||0;
  b.news=h.news&&typeof h.news==='object'&&(h.news.text||h.news.note)?{text:String(h.news.text||''),note:String(h.news.note||''),at:Number(h.news.at)||0,seen:!!h.news.seen}:null;
  b.updatedAt=Number(h.updatedAt)||0;
  return b;
}
const hasContent=h=>!!(Object.keys(h.items).length||h.listings.length||h.styles.length||h.notes.length||h.loans.length||h.charLog.length||ROOMS.some(r=>h.rooms[r.id].at));
function merge(a,b){
  const A=norm(a),B2=norm(b),o=blank();
  for(const r of ROOMS)o.rooms[r.id]=(B2.rooms[r.id].at>A.rooms[r.id].at?B2:A).rooms[r.id];
  o.styles=[...new Set([...A.styles,...B2.styles])];
  for(const S of [A,B2])for(const [id,i] of Object.entries(S.items))if(!o.items[id]||i.at>o.items[id].at)o.items[id]=i;
  const lm=new Map();for(const l of [...A.listings,...B2.listings]){const p=lm.get(l.id);lm.set(l.id,p?{...(l.at>p.at?l:p),sold:Math.max(p.sold,l.sold),gone:p.gone||l.gone}:l)}o.listings=[...lm.values()];
  const nm=new Map();for(const n of [...A.notes,...B2.notes]){const p=nm.get(n.id);if(!p){nm.set(n.id,n);continue}const mm=new Map();for(const m of [...p.msgs,...n.msgs])mm.set(m.id,m);nm.set(n.id,{...(n.at2>p.at2?n:p),msgs:[...mm.values()].sort((x,y)=>x.at-y.at),status:p.status==='done'||n.status==='done'?'done':'open',seen:p.seen||n.seen,result:p.result||n.result||''})}
  o.notes=[...nm.values()].sort((x,y)=>x.at-y.at).slice(-120);
  const loan=new Map();for(const l of [...A.loans,...B2.loans]){const p=loan.get(l.id);loan.set(l.id,p?{...p,repaid:Math.max(p.repaid,l.repaid)}:l)}o.loans=[...loan.values()].sort((x,y)=>x.at-y.at);
  const cl=new Map();for(const x of [...A.charLog,...B2.charLog])cl.set(x.id,x);o.charLog=[...cl.values()].sort((x,y)=>x.at-y.at).slice(-60);
  o.lastTry=Math.max(A.lastTry,B2.lastTry);
  o.news=!A.news?B2.news:!B2.news?A.news:(B2.news.at>A.news.at?B2.news:B2.news.at===A.news.at?{...A.news,seen:A.news.seen||B2.news.seen}:A.news);
  o.updatedAt=Math.max(A.updatedAt,B2.updatedAt);
  return o;
}
const sig=h=>{const n=norm(h);n.updatedAt=0;return JSON.stringify(n)};
let H=blank();try{H=norm(JSON.parse(localStorage.getItem(KEY)||'null'))}catch{}
function save(sync=true){H.updatedAt=Date.now();try{localStorage.setItem(KEY,JSON.stringify(H))}catch{say('Storage is full — try removing a listed image.','存储空间满了，请删掉一些上架的图片。')}if(sync)try{queueCloudSync()}catch{}}

/* ---------- lookups & geometry ---------- */
function def(kind){
  if(FMAP[kind])return FMAP[kind];
  if(String(kind).startsWith('L:')){const l=H.listings.find(x=>x.id===kind.slice(2));if(!l)return null;const k=CUSTOM_KINDS[l.kind];
    const w=k.w,hh=k.layer==='wall'?clamp(Math.round(w*l.ar*2)/2,.5,3):1;
    return {id:kind,custom:true,listing:l,layer:k.layer,cat:'custom',en:l.name,cn:l.name,p:l.price,w,d:k.d||1,h:hh,z:1.5,img:l.img,ar:l.ar,tints:['#fff']}}
  return null;
}
const nm=d=>d?L(d.en,d.cn):'?';
const tint=(it,d)=>d.tints[(it.tint||0)%d.tints.length];
const fp=(it,d)=>d.layer==='small'?[1,1]:d.layer==='wall'?[d.w,1]:((it.rot||0)%2?[d.d,d.w]:[d.w,d.d]);
const placed=room=>Object.values(H.items).filter(i=>i.room===room&&def(i.kind));
const bagItems=()=>Object.values(H.items).filter(i=>!i.room&&def(i.kind)).sort((a,b)=>b.at-a.at);
const covers=(o,od,x,y)=>{const [w,d]=fp(o,od);return x>=o.x&&y>=o.y&&x<o.x+w&&y<o.y+d};
function check(c,d,ignore){
  const others=placed(c.room).filter(i=>i.id!==ignore);
  if(d.layer==='wall'){
    if(c.wall!=='L'&&c.wall!=='R')return null;if(c.x<0||c.x+d.w>N||c.z<0||c.z+d.h>WH+1e-9)return null;if(d.floorOnly&&c.z!==0)return null;
    for(const o of others){const od=def(o.kind);if(od.layer!=='wall'||o.wall!==c.wall)continue;if(c.x<o.x+od.w&&o.x<c.x+d.w&&c.z<o.z+od.h-1e-9&&o.z<c.z+d.h-1e-9)return null}
    return {z:c.z,on:''};
  }
  if(d.layer==='small'){
    if(c.x<0||c.y<0||c.x>=N||c.y>=N)return null;
    if(others.some(o=>def(o.kind).layer==='small'&&o.x===c.x&&o.y===c.y))return null;
    const f=others.find(o=>{const od=def(o.kind);return od.layer==='floor'&&covers(o,od,c.x,c.y)});
    if(f){const s=def(f.kind).surf;return s?{z:s,on:f.id}:null}
    return {z:0,on:''};
  }
  const [w,dd]=(c.rot||0)%2?[d.d,d.w]:[d.w,d.d];
  if(c.x<0||c.y<0||c.x+w>N||c.y+dd>N)return null;
  for(const o of others){const od=def(o.kind);if(od.layer==='wall')continue;const [ow,oh]=fp(o,od),ov=c.x<o.x+ow&&o.x<c.x+w&&c.y<o.y+oh&&o.y<c.y+dd;
    if(d.layer==='rug'){if(od.layer==='rug'&&ov)return null;continue}
    if(od.layer==='floor'&&ov)return null;
    if(od.layer==='small'&&!o.on&&ov)return null;}
  return {z:0,on:''};
}
/* nearest place that works (used for AI moves and putting things back) */
function findSpot(room,d,pref,ignore){
  const tries=[];
  if(d.layer==='wall'){for(const wall of ['L','R'])for(let x=0;x<=N-d.w;x++)for(let z=d.floorOnly?0:0;z<=WH-d.h+1e-9;z+=d.floorOnly?99:.5)tries.push({room,wall,x,y:0,z,rot:0})}
  else for(const rot of d.layer==='floor'||d.layer==='rug'?[pref?.rot||0,((pref?.rot||0)+1)%4]:[0])for(let x=0;x<N;x++)for(let y=0;y<N;y++)tries.push({room,x,y,rot,z:0});
  const dist=c=>pref?(Math.abs(c.x-(pref.x||0))+Math.abs(c.y-(pref.y||0))+(c.wall&&pref.wall&&c.wall!==pref.wall?6:0)+Math.abs((c.z||0)-(pref.z||0))+((c.rot||0)!==(pref.rot||0)?.5:0)):0;
  tries.sort((a,b)=>dist(a)-dist(b));
  for(const c of tries){const r=check(c,d,ignore);if(r)return {...c,...r}}
  return null;
}
const posOf=it=>({room:it.room,x:it.x,y:it.y,z:it.z||0,rot:it.rot||0,wall:it.wall||'',on:it.on||''});
/* move an item (and whatever sits on top of it) */
function setPos(it,c){
  const d=def(it.kind),now=Date.now();
  if(d.layer==='floor'&&it.room){
    const kids=placed(it.room).filter(s=>s.on===it.id),dx=c.room===it.room?c.x-it.x:0,dy=c.room===it.room?c.y-it.y:0,turned=(c.rot||0)!==(it.rot||0);
    for(const k of kids){if(!c.room||turned||c.room!==it.room){k.room='';k.on='';k.at=now}else{k.x+=dx;k.y+=dy;k.at=now}}
  }
  Object.assign(it,{room:c.room||'',x:c.x|0,y:c.y|0,z:c.z||0,rot:(c.rot||0)&3,wall:c.wall||'',on:c.on||'',at:now});
}

/* ---------- scene ---------- */
function primsOf(it,d,op){
  const out=[],id=it.id,wrap=s=>`<g class="hs-it${sel&&sel.id===id?' sel':''}" data-id="${esc(id)}"${op?` opacity="${op}"`:''}>${s}</g>`;
  const z0=it.z||0;
  if(d.custom){
    const [w,dd]=fp(it,d),small=d.layer==='small',sw=(w+dd)*TW/2*(small?.62:.95),sh=sw*(d.ar||1),[cx,cy]=P(it.x+w/2,it.y+dd/2,z0),by=cy+(w+dd)*TH/8;
    const zh=Math.max(.4,sh/TH-(w+dd)/4);
    out.push({a:small?[it.x+.2,it.y+.2,z0,it.x+.8,it.y+.8,z0+zh]:[it.x,it.y,0,it.x+w,it.y+dd,zh],svg:wrap(`<image href="${esc(d.img)}" x="${(cx-sw/2).toFixed(1)}" y="${(by-sh).toFixed(1)}" width="${sw.toFixed(1)}" height="${sh.toFixed(1)}" preserveAspectRatio="xMidYMax meet"/>`)});return out;
  }
  if(d.emoji){const fs=30*(d.s||1),[sx,sy]=P(it.x+.5,it.y+.5,z0);out.push({a:[it.x+.25,it.y+.25,z0,it.x+.75,it.y+.75,z0+.4+.4*(d.s||1)],svg:wrap(`<text x="${sx.toFixed(1)}" y="${(sy+fs*.22).toFixed(1)}" font-size="${fs.toFixed(0)}" text-anchor="middle">${d.emoji}</text>`)});return out}
  const Wd=d.w,Dd=d.d,rot=d.layer==='small'?0:(it.rot||0),px=it.x,py=it.y;
  const tw=(u,v)=>rot===1?[px+v,py+(Wd-u)]:rot===2?[px+(Wd-u),py+(Dd-v)]:rot===3?[px+(Dd-v),py+u]:[px+u,py+v];
  const nrm=(a,b)=>rot===1?[b,-a]:rot===2?[-a,-b]:rot===3?[-b,a]:[a,b];
  for(const p of d.parts(tint(it,d))){
    if(p.k==='b'){
      const a=tw(p.u0,p.v0),b=tw(p.u1,p.v1),x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]),zz0=z0+p.z0,zz1=z0+p.z1;
      let s=boxSVG(x0,y0,zz0,x1,y1,zz1,p.c);
      for(const dd of p.d){
        const [f,s0,t0,s1,t1,col,sh]=dd,lu=s=>p.u0+s*(p.u1-p.u0),lv=s=>p.v0+s*(p.v1-p.v0),lz=t=>zz0+t*(zz1-zz0);
        let n=null,pt;
        if(f==='t')pt=(s,t)=>{const [x,y]=tw(lu(s),lv(t));return P(x,y,zz1)};
        else if(f==='f'){n=nrm(0,1);pt=(s,t)=>{const [x,y]=tw(lu(s),p.v1);return P(x,y,lz(t))}}
        else if(f==='b'){n=nrm(0,-1);pt=(s,t)=>{const [x,y]=tw(lu(1-s),p.v0);return P(x,y,lz(t))}}
        else if(f==='r'){n=nrm(1,0);pt=(s,t)=>{const [x,y]=tw(p.u1,lv(1-s));return P(x,y,lz(t))}}
        else{n=nrm(-1,0);pt=(s,t)=>{const [x,y]=tw(p.u0,lv(s));return P(x,y,lz(t))}}
        if(n&&!(n[0]>0||n[1]>0))continue;
        const c=n&&n[0]>0?shade(col,-.12):col;
        if(sh==='o'){const ar=[];for(let i=0;i<22;i++){const th=i/22*Math.PI*2;ar.push(pt((s0+s1)/2+Math.cos(th)*(s1-s0)/2,(t0+t1)/2+Math.sin(th)*(t1-t0)/2))}s+=poly(ar,c)}
        else s+=poly([pt(s0,t0),pt(s1,t0),pt(s1,t1),pt(s0,t1)],c);
      }
      out.push({a:[x0,y0,zz0,x1,y1,zz1],svg:wrap(s)});
    }else if(p.k==='c'){const [cx,cy]=tw(p.u,p.v);out.push({a:[cx-p.r,cy-p.r,z0+p.z,cx+p.r,cy+p.r,z0+p.z+p.h],svg:wrap(cylSVG(cx,cy,z0+p.z,p.r,p.h,p.c,p.top))})}
    else if(p.k==='s'){const [cx,cy]=tw(p.u,p.v),[sx,sy]=P(cx,cy,z0+p.z),R=p.r*TW*.7;out.push({a:[cx-p.r,cy-p.r,z0+p.z-p.r,cx+p.r,cy+p.r,z0+p.z+p.r],svg:wrap(`<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${R.toFixed(1)}" fill="${p.c}" stroke="${shade(p.c,-.25)}" stroke-width=".7"/><circle cx="${(sx-R*.3).toFixed(1)}" cy="${(sy-R*.35).toFixed(1)}" r="${(R*.35).toFixed(1)}" fill="${shade(p.c,.25)}"/>`)})}
  }
  return out;
}
/* painter's order for axis-aligned boxes that don't intersect: A goes first when it is wholly behind B */
function sortPrims(ps){
  const n=ps.length,E=1e-6,before=(A,B)=>{const a=A.a,b=B.a;if(a[3]<=b[0]+E||a[4]<=b[1]+E)return true;return a[0]<b[3]-E&&b[0]<a[3]-E&&a[1]<b[4]-E&&b[1]<a[4]-E&&a[5]<=b[2]+E};
  const indeg=new Array(n).fill(0),adj=ps.map(()=>[]);
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const ab=before(ps[i],ps[j]),ba=before(ps[j],ps[i]);if(ab&&!ba){adj[i].push(j);indeg[j]++}else if(ba&&!ab){adj[j].push(i);indeg[i]++}}
  const key=p=>p.a[0]+p.a[3]+p.a[1]+p.a[4]+(p.a[2]+p.a[5])*.4,done=new Array(n).fill(false),out=[];
  for(let k=0;k<n;k++){let best=-1;for(let i=0;i<n;i++)if(!done[i]&&indeg[i]<=0&&(best<0||key(ps[i])<key(ps[best])))best=i;if(best<0)for(let i=0;i<n;i++)if(!done[i]&&(best<0||key(ps[i])<key(ps[best])))best=i;done[best]=true;out.push(ps[best]);for(const j of adj[best])indeg[j]--}
  return out;
}
function wallMatrix(wall,u,w,top){if(wall==='R'){const [ex,ey]=P(u,0,top);return [TW/2,TH/2,0,TH,ex,ey]}const [ex,ey]=P(0,u+w,top);return [TW/2,-TH/2,0,TH,ex,ey]}
const mat=m=>`matrix(${m.map(n=>+n.toFixed(2)).join(' ')})`;
function wallItemSVG(it,d,op){
  const m=wallMatrix(it.wall,it.x,d.w,(it.z||0)+d.h);
  const art=d.custom?`<image href="${esc(d.img)}" x="0" y="0" width="${d.w}" height="${d.h}" preserveAspectRatio="xMidYMid meet"/>`:d.art(d.w,d.h,tint(it,d));
  return `<g class="hs-it${sel&&sel.id===it.id?' sel':''}" data-id="${esc(it.id)}" transform="${mat(m)}"${op?` opacity="${op}"`:''}><rect x="0" y="0" width="${d.w}" height="${d.h}" fill="transparent"/>${art}</g>`;
}
function rugSVG(it,d,op){
  const [w,dd]=fp(it,d),[ex,ey]=P(it.x,it.y,0),m=[TW/2,TH/2,-TW/2,TH/2,ex,ey];
  const art=d.custom?`<image href="${esc(d.img)}" x="0" y="0" width="${w}" height="${dd}" preserveAspectRatio="none"/>`:d.art(w,dd,tint(it,d));
  return `<g class="hs-it${sel&&sel.id===it.id?' sel':''}" data-id="${esc(it.id)}" transform="${mat(m)}"${op?` opacity="${op}"`:''}>${art}</g>`;
}
const VB=(()=>{const x0=P(-WT,N)[0]-6,x1=P(N,-WT)[0]+6,y0=P(-WT,-WT,WH)[1]-6,y1=P(N,N,-SLAB)[1]+6;return [x0,y0,x1-x0,y1-y0]})();
function footprint(c,d,fill){
  if(d.layer==='wall'){const m=wallMatrix(c.wall,c.x,d.w,(c.z||0)+d.h);return `<rect x="0" y="0" width="${d.w}" height="${d.h}" transform="${mat(m)}" fill="${fill}" stroke="#fff" stroke-width=".06"/>`}
  const [w,dd]=d.layer==='small'?[1,1]:((c.rot||0)%2?[d.d,d.w]:[d.w,d.d]),z=c.z||0;
  return poly([P(c.x,c.y,z),P(c.x+w,c.y,z),P(c.x+w,c.y+dd,z),P(c.x,c.y+dd,z)],fill,' stroke="#fff" stroke-width="1.4"');
}
function sceneSVG(room,opt={}){
  const R=H.rooms[room],wl=WALLS[R.wall]||WALLS.cream,fl=FLOORS[R.floor]||FLOORS.oak,ghost=opt.ghost;
  let s=boxSVG(-WT,-WT,-SLAB,N,N,0,shade(fl.a,-.3));
  for(let x=0;x<N;x++)for(let y=0;y<N;y++){const c=fl.k==='check'?((x+y)%2?fl.b:fl.a):fl.k==='plank'?(x%2?fl.b:fl.a):fl.a;s+=poly([P(x,y),P(x+1,y),P(x+1,y+1),P(x,y+1)],c,` stroke="rgba(80,60,40,${opt.grid?.22:.07})" stroke-width="${opt.grid?1:.6}"`)}
  if(fl.k==='plank')for(let x=0;x<N;x++)for(let y=0;y<N;y++)if((x*3+y)%4===1)s+=`<line x1="${P(x,y+.5)[0].toFixed(1)}" y1="${P(x,y+.5)[1].toFixed(1)}" x2="${P(x+1,y+.5)[0].toFixed(1)}" y2="${P(x+1,y+.5)[1].toFixed(1)}" stroke="rgba(80,50,30,.12)" stroke-width=".7"/>`;
  const c=wl.c,cap='#fbf7f0',st=' stroke="rgba(0,0,0,.07)" stroke-width=".7"';
  s+=poly([P(-WT,0,0),P(N,0,0),P(N,0,WH),P(-WT,0,WH)],c,st)+poly([P(N,-WT,0),P(N,0,0),P(N,0,WH),P(N,-WT,WH)],shade(c,-.2),st)+poly([P(-WT,-WT,WH),P(N,-WT,WH),P(N,0,WH),P(-WT,0,WH)],cap,st);
  s+=poly([P(0,0,0),P(0,N,0),P(0,N,WH),P(0,0,WH)],shade(c,-.07),st)+poly([P(-WT,N,0),P(0,N,0),P(0,N,WH),P(-WT,N,WH)],shade(c,-.22),st)+poly([P(-WT,0,WH),P(0,0,WH),P(0,N,WH),P(-WT,N,WH)],cap,st);
  if(wl.k==='stripe')for(let u=0;u<N*2;u+=2){s+=poly([P(u/2,0,0),P(u/2+.5,0,0),P(u/2+.5,0,WH),P(u/2,0,WH)],shade(c,.25));s+=poly([P(0,u/2,0),P(0,u/2+.5,0),P(0,u/2+.5,WH),P(0,u/2,WH)],shade(c,.18))}
  if(wl.k==='panel'){const pc=wl.c==='#f1e6d3'?'#c9a27a':shade(c,-.18);s+=poly([P(0,0,0),P(N,0,0),P(N,0,1.4),P(0,0,1.4)],pc)+poly([P(0,0,0),P(0,N,0),P(0,N,1.4),P(0,0,1.4)],shade(pc,-.07));s+=poly([P(0,0,1.4),P(N,0,1.4),P(N,0,1.5),P(0,0,1.5)],shade(pc,.3))+poly([P(0,0,1.4),P(0,N,1.4),P(0,N,1.5),P(0,0,1.5)],shade(pc,.22))}
  s+=poly([P(0,0,0),P(N,0,0),P(N,0,.16),P(0,0,.16)],'#fffdf8')+poly([P(0,0,0),P(0,N,0),P(0,N,.16),P(0,0,.16)],'#f4f0e8');
  const all=placed(room),gid=ghost&&ghost.it.id,list=all.filter(i=>!(ghost&&ghost.ok&&i.id===gid));
  if(ghost&&ghost.ok)list.push({...ghost.it,...ghost.c,_ghost:1});
  for(const it of list.filter(i=>def(i.kind).layer==='wall'))s+=wallItemSVG(it,def(it.kind),it._ghost?.75:0);
  for(const it of list.filter(i=>def(i.kind).layer==='rug'))s+=rugSVG(it,def(it.kind),it._ghost?.75:0);
  if(opt.selC)s+=footprint(opt.selC.c,opt.selC.d,'rgba(255,255,255,.35)');
  let prims=[];for(const it of list){const d=def(it.kind);if(d.layer==='floor'||d.layer==='small')prims.push(...primsOf(it,d,it._ghost?.78:0))}
  s+=sortPrims(prims).map(p=>p.svg).join('');
  if(ghost)s+=`<g pointer-events="none">${footprint(ghost.c,def(ghost.it.kind),ghost.ok?'rgba(120,200,140,.35)':'rgba(230,90,90,.4)')}</g>`;
  return `<svg class="hs-room" viewBox="${VB.map(n=>n.toFixed(0)).join(' ')}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(roomName(room))}">${s}</svg>`;
}
/* a single piece on its own, for the shop and the bag */
const thumbCache=new Map();
function thumb(kind,t=0,rot=0){
  const k=`${kind}|${t}|${rot}`;if(thumbCache.has(k))return thumbCache.get(k);
  const d=def(kind);if(!d)return '';
  const it={id:'_t',kind,x:0,y:0,z:0,rot,tint:t,wall:'R'};let s='',bb;
  if(d.layer==='wall'){if(d.custom)s=`<image href="${esc(d.img)}" width="${d.w}" height="${d.h}" preserveAspectRatio="xMidYMid meet"/>`;else s=d.art(d.w,d.h,tint(it,d));const pad=.25;bb=[-pad,-pad,d.w+pad*2,d.h+pad*2]}
  else if(d.layer==='rug'){s=rugSVG(it,d).replace(/class="hs-it[^"]*" data-id="_t"/,'');const [w,dd]=fp(it,d);bb=[-dd*TW/2-4,-4,(w+dd)*TW/2+8,(w+dd)*TH/2+8]}
  else{const ps=sortPrims(primsOf(it,d));s=ps.map(p=>p.svg).join('').replace(/ class="hs-it[^"]*" data-id="_t"/g,'');let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of ps){const a=p.a;for(const [x,y,z] of [[a[0],a[1],a[2]],[a[3],a[1],a[2]],[a[0],a[4],a[2]],[a[3],a[4],a[2]],[a[0],a[1],a[5]],[a[3],a[1],a[5]],[a[0],a[4],a[5]],[a[3],a[4],a[5]]]){const [sx,sy]=P(x,y,z);x0=Math.min(x0,sx);y0=Math.min(y0,sy);x1=Math.max(x1,sx);y1=Math.max(y1,sy)}}
    if(d.emoji||d.custom){y0-=18;x0-=6;x1+=6}const pad=6;bb=[x0-pad,y0-pad,x1-x0+pad*2,y1-y0+pad*2]}
  const w=Math.max(bb[2],bb[3]),cx=bb[0]+bb[2]/2,cy=bb[1]+bb[3]/2;
  const out=`<svg viewBox="${(cx-w/2).toFixed(2)} ${(cy-w/2).toFixed(2)} ${w.toFixed(2)} ${w.toFixed(2)}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${s}</svg>`;
  thumbCache.set(k,out);return out;
}

/* ---------- UI ---------- */
let root,room='living',sel=null,sheet='',shopTab='living',busy='',bubble=null,fromWhere='',listDraft=null,msgFor='',noteDraft={};
function ensureRoot(){
  if(root)return root;
  root=document.createElement('div');root.id='houseRoot';root.className='hs-root hidden';root.setAttribute('aria-hidden','true');
  root.innerHTML=`<div class="hs-shell">
    <header class="hs-head">
      <button class="hs-btn hs-back" type="button" data-hs="back"><span aria-hidden="true">‹</span> ${L('Back','返回')}</button>
      <div class="hs-title"><div class="hs-label">${L('OUR HOUSE','我们的小屋')}</div><strong>🏠 ${L('House','小屋')}</strong></div>
      <div class="hs-wallet" id="hsWallet"></div>
      <button class="hs-btn hs-quick" type="button" data-hs="garden" title="${L('Back yard (garden)','后院（花园）')}">🌳 <span>${L('Back yard','后院')}</span></button>
      <button class="hs-btn hs-btn-primary" type="button" data-hs="shop">🛋 <span>${L('Furniture','家具店')}</span></button>
    </header>
    <nav class="hs-rooms" id="hsRooms" role="tablist"></nav>
    <div class="hs-bar" id="hsBar"></div>
    <div class="hs-say hidden" id="hsSay" aria-live="polite"></div>
    <div class="hs-stage" id="hsStage"></div>
    <div class="hs-actions hidden" id="hsActions"></div>
    <section class="hs-bag" id="hsBag"></section>
  </div><div class="hs-sheet hidden" id="hsSheet" role="dialog"></div>`;
  document.body.appendChild(root);
  root.addEventListener('click',onClick);root.addEventListener('change',onChange);root.addEventListener('input',onInput);
  root.addEventListener('pointerdown',onDown);
  return root;
}
const isOpen=()=>root&&!root.classList.contains('hidden')&&!root.classList.contains('closing');
let closeT=null;
function open(opts={}){
  fromWhere=opts.from||'';const fm=!!opts.fromMenu;openOpts={fromMenu:fm};
  if(root&&root.dataset.lang!==(zh()?'zh':'en')&&!isOpen()){root.remove();root=null} // interface language changed
  ensureRoot();root.dataset.lang=zh()?'zh':'en';clearTimeout(closeT);sel=null;tick();
  if(H.news&&!H.news.seen){bubble={text:H.news.text,note:H.news.note};H.news.seen=true;save(false)}
  root.classList.remove('hidden','closing');root.setAttribute('aria-hidden','false');document.body.classList.add('hs-open');
  render();void root.offsetWidth;root.classList.add('show');
}
let openOpts={};
function close(toWhere){
  if(!isOpen())return;closeSheet();
  root.classList.remove('show');root.classList.add('closing');root.setAttribute('aria-hidden','true');document.body.classList.remove('hs-open');
  clearTimeout(closeT);closeT=setTimeout(()=>{root.classList.add('hidden');root.classList.remove('closing')},220);
  if(toWhere==='garden')setTimeout(()=>{try{GD().open('mine',{fromMenu:openOpts.fromMenu})}catch{}},140);
  else if(toWhere==='menu')setTimeout(()=>{try{openSidebar()}catch{}},120);
}
function back(){close(fromWhere==='garden'?'garden':openOpts.fromMenu?'menu':'')}
function render(){if(!isOpen())return;if(drag&&drag.active)return renderStage();renderHead();renderRooms();renderBar();renderSay();renderStage();renderActions();renderBag();if(sheet)renderSheet()}
const owed=dir=>H.loans.reduce((s,l)=>s+(l.dir===dir?Math.max(0,l.amount-l.repaid):0),0);
function renderHead(){
  const w=root.querySelector('#hsWallet'),o=owed('in'),oc=owed('out');
  w.innerHTML=`<span class="hs-coin">🪙 ${fmt(gold('me'))}</span>${o?`<small>${esc(L(`you owe ${cname()} 🪙${o}`,`欠${cname()} 🪙${o}`))} · <button type="button" class="hs-link" data-hs="repay">${L('pay back','还')}</button></small>`:oc?`<small>${esc(L(`${cname()} owes you 🪙${oc}`,`${cname()}欠你 🪙${oc}`))}</small>`:''}`;
}
function renderRooms(){
  root.querySelector('#hsRooms').innerHTML=ROOMS.map(r=>`<button type="button" role="tab" class="${room===r.id?'on':''}" data-hs="room" data-id="${r.id}">${r.e} ${L(r.en,r.cn)}${H.rooms[r.id].lock?' 🔒':''}</button>`).join('');
}
const weekKey=(t=Date.now())=>{const d=new Date(t),m=new Date(d.getFullYear(),d.getMonth(),d.getDate());m.setDate(m.getDate()-((m.getDay()+6)%7));return m.toDateString()};
const weekCount=()=>{const k=weekKey();return H.charLog.filter(x=>weekKey(x.at)===k).length};
const lastSession=()=>H.charLog.reduce((m,x)=>Math.max(m,x.at),0);
const needsMe=n=>n.status==='open'&&(n.from==='char'||(n.msgs.length&&n.msgs[n.msgs.length-1].role==='char'));
function renderBar(){
  const R=H.rooms[room],act=charActive(),nm=esc(cname()),left=Math.max(0,WEEK_MAX-weekCount()),badge=H.notes.filter(needsMe).length;
  root.querySelector('#hsBar').innerHTML=`<label class="hs-chipcheck${R.lock?' on':''}"><input type="checkbox" data-hs-lock ${R.lock?'checked':''}><span>${R.lock?'🔒':'🔓'} ${L(`Lock this room's decor`,`锁住这个房间的装修`)}<small>${act?(R.lock?esc(L(`${cname()} won't change anything here`,`${cname()}不会再动这个房间`)):esc(L(`${cname()} may redecorate · ${left} of ${WEEK_MAX} visits left this week`,`${cname()}可以来布置 · 本周还剩 ${left}/${WEEK_MAX} 次`))):L('No API set up — only you decorate','没配 API：只有你自己布置')}</small></span></label>
  <button type="button" class="hs-btn" data-hs="style">🎨 ${L('Walls & floor','墙纸地板')}</button>
  ${act||H.notes.length?`<button type="button" class="hs-btn${badge?' hs-has':''}" data-hs="notes">📬 ${L('Notes','留言')}${badge?`<i class="hs-badge">${badge}</i>`:''}</button>`:''}`;
}
function renderSay(){
  const el=root.querySelector('#hsSay');
  if(busy){el.classList.remove('hidden');el.innerHTML=`<span class="hs-ava">${esc(cemoji())}</span><div><strong>${esc(cname())}</strong><p class="hs-typing">${esc(busy)}<i></i><i></i><i></i></p></div>`;return}
  if(!bubble){el.classList.add('hidden');el.innerHTML='';return}
  el.classList.remove('hidden');el.innerHTML=`<span class="hs-ava">${esc(cemoji())}</span><div><strong>${esc(cname())}</strong>${bubble.text?`<p>${esc(bubble.text)}</p>`:''}${bubble.note?`<small>${esc(bubble.note)}</small>`:''}</div><button type="button" class="hs-icon hs-x" data-hs="sayClose" aria-label="${L('Dismiss','关闭')}">×</button>`;
}
function renderStage(){
  const st=root.querySelector('#hsStage');let opt={grid:!!(sel||drag)};
  if(drag&&drag.active&&drag.c)opt.ghost={it:drag.it,c:drag.c,ok:!!drag.ok};
  else if(sel&&sel.id&&H.items[sel.id]&&H.items[sel.id].room===room){const it=H.items[sel.id];opt.selC={c:posOf(it),d:def(it.kind)}}
  st.innerHTML=sceneSVG(room,opt);
  st.classList.toggle('placing',!!(sel&&sel.bag));
}
function ownerTxt(it){return it.owner==='char'?L(`${cname()}'s`,`${cname()}的`):L('yours','你的')}
function renderActions(){
  const bar=root.querySelector('#hsActions'),it=sel&&H.items[sel.id],d=it&&def(it.kind);
  if(!it||!d){bar.classList.add('hidden');bar.innerHTML='';return}
  bar.classList.remove('hidden');
  const canRot=d.layer==='floor'||(d.layer==='rug'&&d.w!==d.d),canTint=d.tints&&d.tints.length>1;
  const hint=!it.room?L(`Tap the floor${d.layer==='wall'?' or a wall':''} to put it in the ${roomName(room)}`,`点${d.layer==='wall'?'墙面':'地板'}，把它放进${roomName(room)}`):d.layer==='wall'?L('Tap another spot on a wall, or drag it','点墙上别的位置，或直接拖动'):L('Tap another spot, or drag it','点别的格子，或直接拖动');
  bar.innerHTML=`<span class="hs-act-art">${thumb(it.kind,it.tint,it.rot)}</span><div class="hs-act-txt"><strong>${esc(nm(d))}</strong><small>${esc(ownerTxt(it))}${it.paidBy&&it.paidBy!==it.owner?` · ${esc(L(`paid by ${it.paidBy==='char'?cname():'you'}`,`${it.paidBy==='char'?cname():'你'}付的钱`))}`:''} · ${esc(hint)}</small></div>
  ${canRot&&it.room?`<button type="button" class="hs-btn" data-hs="rotate">↻ ${L('Turn','旋转')}</button>`:''}${canTint?`<button type="button" class="hs-btn" data-hs="tint">🎨 ${L('Colour','换色')}</button>`:''}${it.room?`<button type="button" class="hs-btn" data-hs="store">${L('Put away','收进储物间')}</button>`:''}<button type="button" class="hs-icon" data-hs="deselect" aria-label="${L('Done','完成')}">✓</button>`;
}
function renderBag(){
  const list=bagItems();
  root.querySelector('#hsBag').innerHTML=`<div class="hs-bag-head"><span class="hs-label">${L('STORAGE','储物间')}</span><small>${list.length?L('Tap a piece, then tap the floor or a wall. Or drag it into the room.','先点物品，再点地板或墙面；也可以直接拖进房间。'):L('Empty — buy furniture in the shop.','空空的——去家具店看看吧。')}</small></div>
  <div class="hs-bag-items">${list.map(it=>`<button type="button" class="hs-chip${sel&&sel.id===it.id?' selected':''}" data-bag="${esc(it.id)}" title="${esc(nm(def(it.kind)))}"><span class="hs-chip-art">${thumb(it.kind,it.tint)}</span>${it.owner==='char'?`<i class="hs-own">${esc(cemoji())}</i>`:''}</button>`).join('')}</div>`;
}

/* ---------- user actions ---------- */
function select(id,bag){sel=id?{id,bag:!!bag}:null;render()}
/* every change to the character's things leaves a note (when the character takes part) */
function noteMine(it,before,kind){
  if(it.owner!=='char'||!charActive())return null;
  let n=H.notes.find(x=>x.status==='open'&&x.from==='me'&&x.item===it.id&&x.kind!=='ask');
  if(n){n.b=posOf(it);n.kind=kind;n.at2=Date.now();n.seen=false}
  else{n={id:uid(),at:Date.now(),at2:Date.now(),from:'me',kind,item:it.id,a:before,b:posOf(it),msgs:[],status:'open',seen:false};H.notes.push(n)}
  H.notes=H.notes.slice(-120);return n;
}
function commitMove(it,c){
  const d=def(it.kind),r=check(c,d,it.id);if(!r){say(`That spot doesn't work.`,'这里放不下。');return false}
  const before=posOf(it);setPos(it,{...c,...r});
  const n=before.room?noteMine(it,before,'move'):null;
  save();sel={id:it.id,bag:false};render();
  if(n){msgFor=n.id;openSheet('msg')}
  return true;
}
function store(it){
  const before=posOf(it);setPos(it,{room:'',x:0,y:0});const n=noteMine(it,before,'store');save();sel=null;render();
  if(n){msgFor=n.id;openSheet('msg')}
}
function rotate(it){
  const d=def(it.kind);for(let k=1;k<4;k++){const c={...posOf(it),rot:((it.rot||0)+k)%4};const r=check(c,d,it.id);if(r){const before=posOf(it);setPos(it,{...c,...r});const n=noteMine(it,before,'move');save();render();if(n){msgFor=n.id;openSheet('msg')}return}}
  say('No room to turn it here.','这里转不开。');
}
function placeFromBag(it,c){const d=def(it.kind),r=check(c,d,it.id);if(!r){say(`That spot doesn't work.`,'这里放不下。');return}const before=posOf(it);setPos(it,{...c,...r});const n=noteMine(it,before,'move');save();sel={id:it.id,bag:false};render();if(n){msgFor=n.id;openSheet('msg')}}

/* ---------- pointer: tap / drag on the room, drag from storage ---------- */
let drag=null;
function svgXY(cx,cy){const svg=root.querySelector('.hs-room');if(!svg)return null;const m=svg.getScreenCTM();if(!m)return null;const p=svg.createSVGPoint();p.x=cx;p.y=cy;const r=p.matrixTransform(m.inverse());return [r.x,r.y]}
function candAt(it,d,sx,sy){
  if(d.layer==='wall'){const wall=sx<0?'L':'R',along=Math.abs(sx)/(TW/2),zz=(along*TH/2-sy)/TH;const x=clamp(Math.round(along-d.w/2),0,N-d.w);let z=d.floorOnly?0:clamp(Math.round((zz-d.h/2)*2)/2,0,WH-d.h);return {room,wall,x,y:0,z,rot:0}}
  if(d.layer==='small'){let [x,y]=unproj(sx,sy,0),cx=Math.floor(x),cy=Math.floor(y);
    for(const f of placed(room)){const fd=def(f.kind);if(f.id===it.id||fd.layer!=='floor'||!fd.surf)continue;const [x2,y2]=unproj(sx,sy,fd.surf),a=Math.floor(x2),b=Math.floor(y2);if(covers(f,fd,a,b)){cx=a;cy=b;break}}
    return {room,x:clamp(cx,0,N-1),y:clamp(cy,0,N-1),rot:0}}
  const rot=it.room===room?it.rot||0:it.rot||0,[w,dd]=rot%2?[d.d,d.w]:[d.w,d.d],[x,y]=unproj(sx,sy,0);
  return {room,x:clamp(Math.round(x-w/2),0,N-w),y:clamp(Math.round(y-dd/2),0,N-dd),rot};
}
function onDown(e){
  if(e.button>0||drag||busy)return;
  const g=e.target.closest('.hs-room [data-id]'),chip=e.target.closest('[data-bag]');
  if(!g&&!chip)return;
  const id=g?g.dataset.id:chip.dataset.bag,it=H.items[id];if(!it)return;
  if(e.pointerType==='mouse')e.preventDefault();
  drag={id,it,from:chip?'bag':'room',x:e.clientX,y:e.clientY,pid:e.pointerId,active:false,c:null,ok:false};
  window.addEventListener('pointermove',onMove,{passive:false});window.addEventListener('pointerup',onUp);window.addEventListener('pointercancel',onCancel);
}
function onMove(e){
  if(!drag||e.pointerId!==drag.pid)return;
  if(!drag.active){if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<7)return;drag.active=true;root.classList.add('hs-dragging');sel={id:drag.id,bag:drag.from==='bag'}}
  e.preventDefault();
  const p=svgXY(e.clientX,e.clientY),st=root.querySelector('#hsStage').getBoundingClientRect();
  const inside=e.clientX>=st.left&&e.clientX<=st.right&&e.clientY>=st.top&&e.clientY<=st.bottom;
  if(!p||!inside){drag.c=null;drag.ok=false;renderStage();return}
  const d=def(drag.it.kind);drag.c=candAt(drag.it,d,p[0],p[1]);const r=check(drag.c,d,drag.id);drag.ok=!!r;if(r)Object.assign(drag.c,r);
  renderStage();
}
function endDrag(){window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',onUp);window.removeEventListener('pointercancel',onCancel);root.classList.remove('hs-dragging')}
function onCancel(){endDrag();drag=null;render()}
function onUp(e){
  if(!drag||e.pointerId!==drag.pid)return;const d=drag;endDrag();drag=null;
  if(!d.active){
    if(d.from==='bag')return select(sel&&sel.id===d.id?null:d.id,true);
    if(sel&&sel.id===d.id)return select(null);
    const cur=sel&&H.items[sel.id];
    /* holding a small thing (or something from storage) and tapping a piece of furniture = put it there */
    if(cur&&(sel.bag||def(cur.kind).layer==='small'))return stageTap(e);
    return select(d.id,false);
  }
  if(d.c&&d.ok){if(d.it.room)commitMove(d.it,d.c);else placeFromBag(d.it,d.c)}
  else{if(d.c)say(`That spot doesn't work.`,'这里放不下。');render()}
}
function stageTap(e){
  const p=svgXY(e.clientX,e.clientY);if(!p)return;
  const it=sel&&H.items[sel.id];if(!it){return}
  const d=def(it.kind),c=candAt(it,d,p[0],p[1]);
  if(!it.room)placeFromBag(it,c);else if(it.room===room)commitMove(it,c);
}

/* ---------- clicks ---------- */
function onClick(e){
  const a=e.target.closest('[data-hs]');
  if(!a){
    if(e.target.closest('.hs-room')&&!e.target.closest('[data-id]')){if(sel)stageTap(e);return}
    if(e.target.id==='hsSheet')closeSheet();
    return;
  }
  if(a.disabled)return;const act=a.dataset.hs;
  const it=sel&&H.items[sel.id];
  switch(act){
    case 'back':return back();
    case 'garden':return close('garden');
    case 'shop':shopTab=room;return openSheet('shop');
    case 'style':shopTab='style';return openSheet('shop');
    case 'notes':return openSheet('notes');
    case 'room':room=a.dataset.id;if(sel&&!sel.bag)sel=null;return render();
    case 'sayClose':bubble=null;return renderSay();
    case 'deselect':sel=null;return render();
    case 'rotate':if(it)rotate(it);return;
    case 'tint':if(it){const d=def(it.kind);it.tint=((it.tint||0)+1)%d.tints.length;it.at=Date.now();noteMine(it,posOf(it),'tint');save();render()}return;
    case 'store':if(it)store(it);return;
    case 'close':return closeSheet();
    case 'tab':shopTab=a.dataset.tab;return renderSheet();
    case 'buy':return buy(a.dataset.id);
    case 'useChecks':{const d=def(a.dataset.id);if(d&&cover('me',d.p))buy(a.dataset.id);return}
    case 'payFor':return askChar('pay',a.dataset.id);
    case 'borrow':return askChar('borrow',a.dataset.id);
    case 'styleBuy':return buyStyle(a.dataset.k,a.dataset.id);
    case 'repay':return repay();
    case 'listNew':listDraft={img:'',name:'',price:20,stock:0,kind:'f1',ar:1};return renderSheet();
    case 'listCancel':listDraft=null;return renderSheet();
    case 'listSave':return saveListing();
    case 'listDel':return delListing(a.dataset.id);
    case 'msgSend':return sendNoteMsg(a.dataset.id,true);
    case 'msgSkip':closeSheet();return;
    case 'noteOk':return resolveNote(a.dataset.id,'kept');
    case 'noteBack':return resolveNote(a.dataset.id,'back');
    case 'noteReply':return sendNoteMsg(a.dataset.id,false);
    case 'askYes':return answerAsk(a.dataset.id,true);
    case 'askNo':return answerAsk(a.dataset.id,false);
  }
}
function onChange(e){
  if(e.target.matches('[data-hs-lock]')){const R=H.rooms[room];R.lock=e.target.checked;R.at=Date.now();save();render();say(R.lock?`Locked. ${cname()} will leave the ${roomName(room)} alone.`:`${cname()} may redecorate the ${roomName(room)} now and then.`,R.lock?`锁好了，${cname()}不会再动${roomName(room)}。`:`${cname()}偶尔会来布置${roomName(room)}。`);return}
  if(e.target.id==='hsFile'){
    const f=e.target.files&&e.target.files[0];if(!f)return;if(!f.type.startsWith('image/'))return say('Please choose an image.','请选择图片文件。');
    const url=URL.createObjectURL(f),img=new Image();
    img.onload=()=>{const max=220,k=Math.min(1,max/Math.max(img.width,img.height)),w=Math.max(1,Math.round(img.width*k)),h=Math.max(1,Math.round(img.height*k));const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);let data=c.toDataURL('image/webp',.86);if(!data.startsWith('data:image/webp'))data=c.toDataURL('image/png');URL.revokeObjectURL(url);
      listDraft={...(listDraft||{}),img:data,ar:h/w,name:listDraft?.name||(f.name||'').replace(/\.[^.]+$/,'').slice(0,30)};renderSheet()};
    img.onerror=()=>{URL.revokeObjectURL(url);say('That image could not be read.','无法读取这张图片。')};img.src=url;return;
  }
  if(e.target.id==='hsLKind'&&listDraft){listDraft.kind=e.target.value;return}
}
function onInput(e){
  if(e.target.id&&e.target.id.startsWith('hsR_')){noteDraft[e.target.id.slice(4)]=e.target.value;return}
  if(!listDraft)return;
  if(e.target.id==='hsLName')listDraft.name=e.target.value.slice(0,30);
  if(e.target.id==='hsLPrice')listDraft.price=Math.max(1,Math.min(999,Math.floor(Number(e.target.value)||1)));
  if(e.target.id==='hsLStock')listDraft.stock=Math.max(0,Math.min(99,Math.floor(Number(e.target.value)||0)));
}

/* ---------- shop & money ---------- */
const stockLeft=l=>l.stock?Math.max(0,l.stock-l.sold):Infinity;
function newItem(kind,owner,paidBy){const id='h_'+uid();H.items[id]={id,kind,room:'',x:0,y:0,z:0,rot:0,wall:'',on:'',tint:0,owner,paidBy:paidBy||owner,at:Date.now()};return H.items[id]}
function buy(kind,payer='me'){
  const d=def(kind);if(!d)return;
  if(d.listing&&stockLeft(d.listing)<1)return say('Sold out.','卖完了。');
  if(!spend(payer,d.p)){say(`You need 🪙${fmt(d.p-gold('me'))} more.`,`还差 🪙${fmt(d.p-gold('me'))}。`);return}
  if(d.listing){d.listing.sold++;d.listing.at=Date.now()}
  const it=newItem(kind,'me',payer);save();try{confetti()}catch{}
  closeSheet();sel={id:it.id,bag:true};render();
  say(`${nm(d)} is in storage — tap the ${d.layer==='wall'?'wall':'floor'} to place it.`,`${nm(d)}放进储物间了，点${d.layer==='wall'?'墙面':'地板'}就能摆上去。`);
}
function buyStyle(k,id){
  const S=k==='wall'?WALLS:FLOORS,s=S[id];if(!s)return;const key=k+':'+id,own=!s.p||H.styles.includes(key);
  if(!own){if(!spend('me',s.p))return say(`You need 🪙${fmt(s.p-gold('me'))} more.`,`还差 🪙${fmt(s.p-gold('me'))}。`);H.styles.push(key)}
  const R=H.rooms[room];R[k]=id;R.at=Date.now();save();render();
}
function repay(){const n=Math.min(Math.floor(gold('me')),owed('in'));if(n<=0)return say('Not enough 🪙 to pay back yet.','🪙 还不够还。');let left=n;for(const l of H.loans){if(l.dir!=='in'||left<=0)continue;const x=Math.min(left,l.amount-l.repaid);if(x>0){l.repaid+=x;left-=x}}spend('me',n);addGold('char',n);save();render();say(`Paid ${cname()} back 🪙${n}.`,`还给${cname()} 🪙${n}。`)}
/* the character pays back what they borrowed from you whenever they have the gold */
function tick(){
  let ch=false;for(const l of H.loans){if(l.dir!=='out')continue;const rem=l.amount-l.repaid;if(rem>0&&gold('char')>=rem&&spend('char',rem)){addGold('me',rem);l.repaid=l.amount;ch=true;H.news={text:'',note:L(`${cname()} paid you back 🪙${rem}.`,`${cname()}还了你 🪙${rem}。`),at:Date.now(),seen:false}}}
  if(ch)save();
}
async function askChar(kind,kindId){
  const d=def(kindId);if(!d||busy)return;if(!charActive())return say('Set up an API for the character first.','先给角色配置 API。');
  const short=Math.ceil(d.p-gold('me')),cg=Math.floor(funds('char'));
  closeSheet();busy=L('thinking','正在想');render();
  const nmc=cname(),me=uname();let res={agree:false,amount:0,reply:''};
  if(cg<(kind==='pay'?d.p:short)){res={agree:false,amount:0,reply:(()=>{try{return Char.LR('I don’t have enough gold myself.','我自己的金币也不够。')}catch{return L('Not enough gold.','金币不够。')}})()}}
  else try{
    const loanTxt=H.loans.filter(l=>l.amount>l.repaid).map(l=>l.dir==='in'?`${me} still owes you 🪙${l.amount-l.repaid}`:`you still owe ${me} 🪙${l.amount-l.repaid}`).join('; ');
    const q=kind==='pay'?`${me} wants a ${d.en} (🪙${d.p}) for the house you share and asks YOU to pay for it. It would stay ${me}'s piece.`:`${me} wants a ${d.en} (🪙${d.p}) for the house you share but is 🪙${short} short, and asks to BORROW 🪙${short} from you.`;
    const j=await Char.askJSON(Char.personaSystem(),`${q}\nYour gold (counting your ✓ at 1 ✓ = ${RATE} 🪙): 🪙${cg}. ${me}'s gold: 🪙${fmt(gold('me'))}. ${loanTxt||'No open loans between you.'}\nDecide in character.\nJSON shape: {"agree":true,"reply":"what you say, 1-2 sentences"}`,{maxTokens:400});
    res={agree:!!j.agree,amount:short,reply:String(j.reply||'').trim().slice(0,300)};
  }catch(e){busy='';bubble={text:L(`(Couldn't reach ${nmc}: ${e.message})`,`（联系不上${nmc}：${e.message}）`)};return render()}
  busy='';
  if(res.agree&&kind==='pay'&&cover('char',d.p)&&spend('char',d.p)){if(d.listing)d.listing.sold++;const it=newItem(kindId,'me','char');sel={id:it.id,bag:true};save();try{confetti()}catch{};bubble={text:res.reply,note:L(`${nmc} paid 🪙${d.p} for your ${d.en}. It's in storage.`,`${nmc}帮你付了 🪙${d.p}，${d.cn}放进储物间了。`)}}
  else if(res.agree&&kind==='borrow'&&cover('char',short)&&spend('char',short)){addGold('me',short);H.loans.push({id:uid(),at:Date.now(),dir:'in',amount:short,repaid:0,why:d.id});save();bubble={text:res.reply,note:L(`Borrowed 🪙${short} from ${nmc}.`,`向${nmc}借了 🪙${short}。`)};render();return buy(kindId)}
  else bubble={text:res.reply||L('No.','不行。'),note:L('Declined.','没答应。')};
  render();
}

/* ---------- listings (request a new item into the shop) ---------- */
function saveListing(){
  const d=listDraft;if(!d||!d.img)return say('Choose a PNG first.','请先选择一张 PNG。');
  if(H.listings.filter(l=>!l.gone).length>=LISTING_MAX)return say(`Up to ${LISTING_MAX} listings.`,`最多上架 ${LISTING_MAX} 件。`);
  const name=(d.name||'').trim()||L('My thing','我的小物');
  H.listings.push({id:uid(),name,img:d.img,kind:d.kind,ar:d.ar||1,price:d.price||20,stock:d.stock||0,sold:0,by:'me',gone:false,at:Date.now()});
  listDraft=null;thumbCache.clear();save();renderSheet();say(`${name} is in the shop now.`,`${name} 上架了。`);
}
function delListing(id){const l=H.listings.find(x=>x.id===id);if(!l)return;if(!confirm(L(`Take “${l.name}” off the shelf? Pieces already bought stay.`,`把「${l.name}」下架？已经买了的会保留。`)))return;l.gone=true;l.at=Date.now();save();renderSheet()}

/* ---------- sheets ---------- */
function openSheet(k){sheet=k;const s=root.querySelector('#hsSheet');s.classList.remove('hidden');requestAnimationFrame(()=>s.classList.add('open'));renderSheet()}
function closeSheet(){sheet='';listDraft=null;const s=root&&root.querySelector('#hsSheet');if(!s)return;s.classList.remove('open');setTimeout(()=>{if(!sheet)s.classList.add('hidden')},200)}
const head=(label,title)=>`<div class="hs-sheet-head"><div><div class="hs-label">${label}</div><strong>${title}</strong></div><span class="hs-coin">🪙 ${fmt(gold('me'))}</span><button type="button" class="hs-icon" data-hs="close" aria-label="${L('Close','关闭')}">×</button></div>`;
function posTxt(p){if(!p||!p.room)return L('storage','储物间');const r=roomName(p.room);if(p.wall)return L(`${r}, ${p.wall==='L'?'left':'right'} wall, spot ${p.x+1}`,`${r}${p.wall==='L'?'左':'右'}墙第 ${p.x+1} 格`);return L(`${r}, spot ${p.x+1}·${p.y+1}`,`${r}第 ${p.x+1}·${p.y+1} 格`)}
function card(kind,extra=''){
  const d=def(kind),poor=gold('me')<d.p,act=charActive(),sold=d.listing&&stockLeft(d.listing)<1;
  const own=Object.values(H.items).filter(i=>i.kind===kind).length;
  const size=d.layer==='wall'?L(`${d.w} wide · wall`,`${d.w} 格宽 · 墙上`):d.layer==='small'?L('small · fits on tables','小件 · 可放桌上'):`${d.w}×${d.d}${d.surf?L(' · things fit on top',' · 上面能放东西'):''}`;
  return `<div class="hs-card"><div class="hs-card-art">${thumb(kind)}</div><div class="hs-card-name">${esc(nm(d))}</div><div class="hs-card-meta">${esc(size)}${own?` · ${L('owned','已有')} ${own}`:''}${d.listing&&d.listing.stock?` · ${L('left','剩')} ${stockLeft(d.listing)}`:''}</div>
  ${sold?`<button type="button" class="hs-buy" disabled>${L('Sold out','已售罄')}</button>`:`<button type="button" class="hs-buy${poor?' poor':''}" data-hs="buy" data-id="${esc(kind)}">🪙 ${d.p}</button>`}
  ${!sold&&poor&&funds('me')>=d.p?`<button type="button" class="hs-mini hs-wide" data-hs="useChecks" data-id="${esc(kind)}">${L(`Use ✓${needChecks('me',d.p)} to make up 🪙${Math.ceil(d.p-gold('me'))}`,`用 ✓${needChecks('me',d.p)} 补上 🪙${Math.ceil(d.p-gold('me'))}`)}</button>`:''}
  ${!sold&&poor&&act?`<div class="hs-card-row"><button type="button" class="hs-mini" data-hs="payFor" data-id="${esc(kind)}">${esc(L(`Ask ${cname()} to pay`,`请${cname()}代付`))}</button><button type="button" class="hs-mini" data-hs="borrow" data-id="${esc(kind)}">${L(`Borrow 🪙${Math.ceil(d.p-gold('me'))}`,`借 🪙${Math.ceil(d.p-gold('me'))}`)}</button></div>`:''}${extra}</div>`;
}
function renderSheet(){
  const s=root.querySelector('#hsSheet');let body='';
  if(sheet==='shop'){
    if(shopTab==='style'){
      const R=H.rooms[room],sw=(k,id,o)=>{const own=!o.p||H.styles.includes(k+':'+id),cur=R[k]===id;return `<button type="button" class="hs-swatch${cur?' on':''}" data-hs="styleBuy" data-k="${k}" data-id="${id}"><i style="background:${k==='wall'?(o.k==='stripe'?`repeating-linear-gradient(90deg,${o.c} 0 8px,${shade(o.c,.25)} 8px 16px)`:o.k==='panel'?`linear-gradient(${o.c} 55%,${o.c==='#f1e6d3'?'#c9a27a':shade(o.c,-.18)} 55%)`:o.c):(o.k==='check'?`repeating-conic-gradient(${o.a} 0 25%,${o.b} 0 50%) 0 0/16px 16px`:o.a)}"></i><span>${esc(L(o.en,o.cn))}</span><small>${cur?L('In use','使用中'):own?L('Use','使用'):`🪙 ${o.p}`}</small></button>`};
      body=`<p class="hs-note">${esc(L(`For the ${roomName(room)}. Once bought, a style can be used in every room.`,`用于${roomName(room)}。买过的样式所有房间都能用。`))}</p><div class="hs-label">${L('WALLS','墙纸')}</div><div class="hs-swatches">${Object.entries(WALLS).map(([id,o])=>sw('wall',id,o)).join('')}</div><div class="hs-label">${L('FLOOR','地板')}</div><div class="hs-swatches">${Object.entries(FLOORS).map(([id,o])=>sw('floor',id,o)).join('')}</div>`;
    }else if(shopTab==='custom'){
      const ls=H.listings.filter(l=>!l.gone);
      if(listDraft){const d=listDraft;body=`<div class="hs-form">
        <label class="hs-drop${d.img?' has':''}" for="hsFile">${d.img?`<img src="${esc(d.img)}" alt="">`:`<span>＋</span><small>${L('Choose a PNG (transparent background looks best)','选一张 PNG（透明底效果最好）')}</small>`}</label><input id="hsFile" type="file" accept="image/png,image/webp,image/*" hidden>
        <label>${L('Name','名称')}<input id="hsLName" type="text" maxlength="30" value="${esc(d.name)}" placeholder="${L('e.g. Cat tower','例如：猫爬架')}"></label>
        <div class="hs-row2"><label>${L('Price 🪙','价格 🪙')}<input id="hsLPrice" type="number" min="1" max="999" value="${d.price}"></label><label>${L('Stock (0 = unlimited)','库存（0 = 不限）')}<input id="hsLStock" type="number" min="0" max="99" value="${d.stock}"></label></div>
        <label>${L('Where it goes','放在哪')}<select id="hsLKind">${Object.entries(CUSTOM_KINDS).map(([k,o])=>`<option value="${k}"${d.kind===k?' selected':''}>${L(o.en,o.cn)}</option>`).join('')}</select></label>
        <p class="hs-note">${esc(L(`Listing is free. Then anyone — you or ${cname()} — can buy it at this price until it sells out.`,`上架免费。之后你和${cname()}都能按这个价格买，卖完为止。`))}</p>
        <div class="hs-row2"><button type="button" class="hs-buy" data-hs="listSave"${d.img?'':' disabled'}>${L('List it','上架')}</button><button type="button" class="hs-btn" data-hs="listCancel">${L('Cancel','取消')}</button></div></div>`}
      else body=`<div class="hs-row2 hs-top"><p class="hs-note">${L('Want something the shop doesn’t have? Upload a PNG, set a name, price and stock, and it goes on the shelf.','店里没有想要的？上传 PNG，填好名字、价格和库存，它就会上架。')}</p><button type="button" class="hs-buy" data-hs="listNew">＋ ${L('Request a new item','上架新东西')}</button></div>${ls.length?`<div class="hs-cards">${ls.map(l=>card('L:'+l.id,l.by==='me'?`<button type="button" class="hs-del" data-hs="listDel" data-id="${esc(l.id)}" aria-label="${L('Take off the shelf','下架')}" title="${L('Take off the shelf','下架')}">🗑</button>`:'')).join('')}</div>`:''}`;
    }else{
      body=`<div class="hs-cards">${F.filter(f=>f.cat===shopTab).map(f=>card(f.id)).join('')}</div>`;
      if(shopTab==='small')body=`<p class="hs-note">${L('Small things go on the floor or on top of tables, counters, dressers, shelves…','小摆件可以放地上，也可以放在桌子、台面、柜子上面。')}</p>`+body;
    }
    s.innerHTML=`<div class="hs-panel">${head(L('FURNITURE SHOP','家具店'),L('Pay with 🪙 gold from your garden','用花园里赚的 🪙 金币买'))}<nav class="hs-tabs">${SHOP_TABS.map(([id,en,cn])=>`<button type="button" class="${shopTab===id?'on':''}" data-hs="tab" data-tab="${id}">${L(en,cn)}</button>`).join('')}</nav><div class="hs-sheet-body">${body}</div></div>`;
    return;
  }
  if(sheet==='msg'){
    const n=H.notes.find(x=>x.id===msgFor),it=n&&H.items[n.item],d=it&&def(it.kind);if(!n||!d){closeSheet();return}
    s.innerHTML=`<div class="hs-panel hs-small">${head(L('NOTE','留言'),esc(L(`You ${n.kind==='store'?'put away':n.kind==='tint'?'recoloured':'moved'} ${cname()}'s ${d.en}`,`你${n.kind==='store'?'收起了':n.kind==='tint'?'换了颜色：':'挪了'}${cname()}的${d.cn}`)))}<div class="hs-sheet-body hs-form"><p class="hs-note">${esc(L(`${cname()} will see it. Want to say why?`,`${cname()}会看到。要说说为什么吗？`))}</p><textarea id="hsMsg" rows="2" maxlength="200" placeholder="${L('e.g. It blocks the window here.','比如：放这里挡住窗户了。')}"></textarea><div class="hs-row2"><button type="button" class="hs-buy" data-hs="msgSend" data-id="${esc(n.id)}"${busy?' disabled':''}>${L('Send','发送')}</button><button type="button" class="hs-btn" data-hs="msgSkip">${L('No note','不留言')}</button></div></div></div>`;
    setTimeout(()=>s.querySelector('#hsMsg')?.focus(),60);return;
  }
  if(sheet==='notes'){
    const open=H.notes.filter(n=>n.status==='open'&&!(n.from==='me'&&!n.msgs.length)).reverse(),done=H.notes.filter(n=>!open.includes(n)).slice(-12).reverse();
    s.innerHTML=`<div class="hs-panel">${head(L('NOTES','留言'),esc(L(`You and ${cname()}`,`你和${cname()}`)))}<div class="hs-sheet-body">${open.length?open.map(noteHtml).join(''):`<p class="hs-note">${esc(L(`Nothing to sort out. When one of you moves the other's things, it shows up here.`,`没有要处理的。你们谁动了对方的东西，都会在这里留言。`))}</p>`}${done.length?`<div class="hs-label hs-mt">${L('EARLIER','之前')}</div>${done.map(noteHtml).join('')}`:''}</div></div>`;
    for(const n of H.notes)if(n.from==='char'&&!n.seen){n.seen=true}save(false);return;
  }
}
function noteHtml(n){
  const it=H.items[n.item],kind=it?it.kind:n.what,d=kind&&def(kind),nmc=esc(cname()),name=esc(d?nm(d):'?'),openN=n.status==='open',dis=busy?' disabled':'';
  let title='';
  if(n.kind==='ask')title=n.ask==='pay'?L(`${nmc} asks you to pay for a ${name} (🪙${n.price})`,`${nmc}想请你代付：${name}（🪙${n.price}）`):L(`${nmc} wants to borrow 🪙${n.amount} for a ${name}`,`${nmc}想借 🪙${n.amount} 买${name}`);
  else if(n.from==='char')title=n.kind==='store'?L(`${nmc} put your ${name} away`,`${nmc}把你的${name}收进了储物间`):n.kind==='tint'?L(`${nmc} recoloured your ${name}`,`${nmc}给你的${name}换了颜色`):L(`${nmc} moved your ${name}: ${esc(posTxt(n.a))} → ${esc(posTxt(n.b))}`,`${nmc}挪了你的${name}：${esc(posTxt(n.a))} → ${esc(posTxt(n.b))}`);
  else title=n.kind==='store'?L(`You put ${nmc}'s ${name} away`,`你收起了${nmc}的${name}`):L(`You moved ${nmc}'s ${name}: ${esc(posTxt(n.a))} → ${esc(posTxt(n.b))}`,`你挪了${nmc}的${name}：${esc(posTxt(n.a))} → ${esc(posTxt(n.b))}`);
  const msgs=n.msgs.map(m=>`<div class="hs-msg ${m.role==='user'?'me':'them'}"><p>${esc(m.text)}</p></div>`).join('');
  let btns='';
  if(openN){
    if(n.kind==='ask')btns=`<button type="button" class="hs-buy" data-hs="askYes" data-id="${esc(n.id)}"${dis}>${n.ask==='pay'?L(`Pay 🪙${n.price}`,`帮他付 🪙${n.price}`):L(`Lend 🪙${n.amount}`,`借他 🪙${n.amount}`)}</button><button type="button" class="hs-btn" data-hs="askNo" data-id="${esc(n.id)}"${dis}>${L('Not this time','这次不了')}</button>`;
    else{const theirs=n.from==='char';
      btns=`<button type="button" class="hs-btn" data-hs="noteOk" data-id="${esc(n.id)}"${dis}>${theirs?L('Fine, keep it','好，就这样'):L('Keep it my way','就这样吧')}</button><button type="button" class="hs-btn" data-hs="noteBack" data-id="${esc(n.id)}"${dis}>${theirs?L('Put it back','摆回去'):esc(L(`Fine, put it back`,`好吧，摆回原处`))}</button>
      <div class="hs-reply"><input type="text" id="hsR_${esc(n.id)}" maxlength="200" placeholder="${esc(L(`Talk ${cname()} round…`,`说服${cname()}…`))}" value="${esc(noteDraft[n.id]||'')}"><button type="button" class="hs-buy" data-hs="noteReply" data-id="${esc(n.id)}"${dis}>${L('Send','发送')}</button></div>`}
  }
  const res=n.result==='back'?L('put back','已摆回'):n.result==='kept'?L('kept','保持'):n.result==='yes'?L('agreed','答应了'):n.result==='no'?L('declined','没答应'):'';
  return `<div class="hs-noteitem${openN?' open':''}"><div class="hs-note-top">${d?`<span class="hs-note-art">${thumb(kind,it?it.tint:0,it?it.rot:0)}</span>`:''}<div><strong>${title}</strong><small>${new Date(n.at).toLocaleDateString(typeof uiLocale==='function'?uiLocale():undefined,{month:'short',day:'numeric'})}${res?` · ${res}`:''}</small></div></div>${msgs}${btns?`<div class="hs-note-btns">${btns}</div>`:''}</div>`;
}
/* put a thing back where it was (or the nearest free spot) */
function restore(it,p){
  const d=def(it.kind);if(!p||!p.room){setPos(it,{room:''});return true}
  const r=check(p,d,it.id);if(r){setPos(it,{...p,...r});return true}
  const s=findSpot(p.room,d,p,it.id);if(s){setPos(it,s);return true}
  setPos(it,{room:''});return false;
}
function resolveNote(id,how){
  const n=H.notes.find(x=>x.id===id),it=n&&H.items[n.item];if(!n)return;
  if(how==='back'&&it)restore(it,n.a);
  n.status='done';n.result=how;n.at2=Date.now();save();render();
}
async function sendNoteMsg(id,fromPrompt){
  const n=H.notes.find(x=>x.id===id);if(!n||busy)return;
  const inp=root.querySelector(fromPrompt?'#hsMsg':`#hsR_${CSS.escape(id)}`),text=(inp?.value||'').trim();
  if(!text){if(fromPrompt)closeSheet();return}
  delete noteDraft[id];
  n.msgs.push({id:uid(),role:'user',text,at:Date.now()});n.at2=Date.now();save();
  if(fromPrompt)closeSheet();
  busy=L('reading your note','正在看你的留言');render();
  const it=H.items[n.item],d=it&&def(it.kind),me=uname();
  let res;
  try{
    const story=n.from==='char'?`Earlier YOU moved ${me}'s ${d?d.en:'thing'} from ${posTxt(n.a)} to ${posTxt(n.b)} in the house you share. ${me} would rather have it back where it was.`:`${me} just ${n.kind==='store'?'put away':'moved'} YOUR ${d?d.en:'thing'} in the house you share: it was at ${posTxt(n.a)}, now it's at ${posTxt(n.b)}.`;
    const conv=n.msgs.map(m=>`${m.role==='user'?me:cname()}: ${m.text}`).join('\n');
    const j=await Char.askJSON(Char.personaSystem(),`${story}\nConversation about it:\n${conv}\nReply in character (1-2 sentences). Are you convinced to let ${me} have it ${n.from==='char'?'back in its old spot':'where they put it'}? Be honest to your persona — you may stand your ground or give in.\nJSON shape: {"reply":"...","convinced":true}`,{maxTokens:400});
    res={reply:String(j.reply||'').trim().slice(0,300)||'…',convinced:!!j.convinced};
  }catch(e){busy='';n.msgs.push({id:uid(),role:'char',text:L(`(Couldn't reach ${cname()}: ${e.message})`,`（联系不上${cname()}：${e.message}）`),at:Date.now()});save();return render()}
  busy='';n.msgs.push({id:uid(),role:'char',text:res.reply,at:Date.now()});n.at2=Date.now();
  if(res.convinced){if(n.from==='char'&&it)restore(it,n.a);n.status='done';n.result=n.from==='char'?'back':'kept'}
  bubble={text:res.reply,note:res.convinced?(n.from==='char'?L(`${cname()} put it back.`,`${cname()}同意了，东西摆回去了。`):L(`${cname()} is fine with it.`,`${cname()}被说服了。`)):L('Not convinced yet — see 📬 Notes.','还没被说服——见 📬 留言。')};
  save();render();if(sheet==='notes')renderSheet();
}
function answerAsk(id,yes){
  const n=H.notes.find(x=>x.id===id);if(!n||n.status!=='open')return;const d=def(n.what);
  if(yes){
    if(n.ask==='pay'){if(!d)return;if(!spend('me',d.p))return say(`You need 🪙${fmt(d.p-gold('me'))} more.`,`还差 🪙${fmt(d.p-gold('me'))}。`);if(d.listing)d.listing.sold++;const it=newItem(n.what,'char','me');placeFor(it,n.want);n.item=it.id}
    else{const amt=n.amount;if(!spend('me',amt))return say(`You need 🪙${fmt(amt-gold('me'))} more.`,`还差 🪙${fmt(amt-gold('me'))}。`);addGold('char',amt);H.loans.push({id:uid(),at:Date.now(),dir:'out',amount:amt,repaid:0,why:n.what});
      if(d&&cover('char',d.p)&&spend('char',d.p)){if(d.listing)d.listing.sold++;const it=newItem(n.what,'char','char');placeFor(it,n.want);n.item=it.id}}
    try{confetti()}catch{}
  }
  n.status='done';n.result=yes?'yes':'no';n.at2=Date.now();save();render();
}
function placeFor(it,want){const d=def(it.kind);if(!want||!want.room)return;const r=check(want,d,it.id);if(r)setPos(it,{...want,...r});else{const s=findSpot(want.room,d,want,it.id);if(s)setPos(it,s)}}

/* ---------- the character decorates (only with an API, only unlocked rooms, ≤ WEEK_MAX visits a week) ---------- */
let running=false;
const LETTERS='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function roomCtx(rm){
  const items=placed(rm),refs={},lines=[],me=uname();
  items.forEach((it,i)=>{refs['#'+(i+1)]=it.id});
  const grid=Array.from({length:N},()=>Array(N).fill('.'));
  items.forEach((it,i)=>{const d=def(it.kind);if(d.layer==='rug'){const [w,dd]=fp(it,d);for(let a=0;a<w;a++)for(let b=0;b<dd;b++)if(grid[it.y+b][it.x+a]==='.')grid[it.y+b][it.x+a]='~'}});
  items.forEach((it,i)=>{const d=def(it.kind);if(d.layer==='floor'){const [w,dd]=fp(it,d);for(let a=0;a<w;a++)for(let b=0;b<dd;b++)grid[it.y+b][it.x+a]=LETTERS[i%26]}});
  items.forEach((it,i)=>{const d=def(it.kind);if(d.layer==='small')grid[it.y][it.x]=LETTERS[i%26].toLowerCase()});
  const desc=(it,i)=>{const d=def(it.kind),who=it.owner==='char'?'yours':`${me}'s`;if(d.layer==='wall')return `#${i+1} ${d.en} (${who}) — ${it.wall==='L'?'left':'right'} wall, pos ${it.x+1}, ${it.z<1?'low':it.z<2.2?'mid':'high'}`;const [w,dd]=fp(it,d);return `#${i+1} [${LETTERS[i%26]}] ${d.en} (${who}) at ${it.x+1},${it.y+1}${d.layer==='floor'?` size ${w}×${dd}, rot ${it.rot||0}`:''}${d.layer==='small'&&it.on?' (on top of furniture)':''}${d.layer==='rug'?' (rug)':''}`};
  items.forEach((it,i)=>lines.push(desc(it,i)));
  const used=grid.flat().filter(c=>c!=='.'&&c!=='~').length;
  return {items,refs,grid:grid.map(r=>r.join(' ')).join('\n'),lines,full:used/(N*N)>=FULL};
}
function shopList(rm){
  const g=gold('char'),cats=[rm,'wall','small','rug'];
  const fl=F.filter(f=>cats.includes(f.cat)).map(f=>`${f.id} | ${f.en} | ${f.p} | ${f.layer==='wall'?`wall ${f.w} wide`:f.layer==='small'?'small':`${f.w}×${f.d}${f.surf?' (things can go on top)':''}`}${f.layer==='rug'?' rug':''}`);
  const cu=H.listings.filter(l=>!l.gone&&stockLeft(l)>0).map(l=>`L:${l.id} | ${l.name} | ${l.price} | ${CUSTOM_KINDS[l.kind].en}`);
  return {g,text:[...fl,...cu].join('\n')};
}
function parseAt(s){const m=/(\d+)\D+(\d+)/.exec(String(s||''));return m?[+m[1]-1,+m[2]-1]:null}
const hz=h=>h==='low'?.5:h==='high'?2.5:1.5;
function candFrom(a,d,rm){
  if(d.layer==='wall'){const wall=/left|l/i.test(String(a.wall||''))?'L':'R',pos=Math.max(0,(parseInt(a.pos||a.at,10)||1)-1),z=d.floorOnly?0:clamp(hz(String(a.height||'mid')),0,WH-d.h);return {room:rm,wall,x:clamp(pos,0,N-d.w),y:0,z,rot:0}}
  const xy=parseAt(a.at);if(!xy)return null;return {room:rm,x:xy[0],y:xy[1],rot:(a.rot|0)&3,z:0};
}
function applyActions(rm,j,ctx){
  const acts=Array.isArray(j.actions)?j.actions:[],notes=j.notes&&typeof j.notes==='object'?j.notes:{};let n=0,asked=false;
  const sayTxt=String(j.say||'').trim().slice(0,300);
  for(const a of acts){
    if(!a||typeof a!=='object')continue;const kind=String(a.do||'');
    if(kind==='ask'){if(asked)continue;const d=def(String(a.id||''));if(!d||funds('char')>=d.p)continue;const ask=a.kind==='borrow'?'borrow':'pay',want=candFrom(a,d,rm);
      H.notes.push({id:uid(),at:Date.now(),at2:Date.now(),from:'char',kind:'ask',ask,what:d.id,price:d.p,amount:ask==='borrow'?Math.max(1,Math.min(d.p,Math.ceil(d.p-funds('char')))):0,want,msgs:sayTxt?[{id:uid(),role:'char',text:sayTxt,at:Date.now()}]:[],status:'open',seen:false});asked=true;continue}
    if(n>=SESSION_MAX)continue;
    if(kind==='buy'){
      if(ctx.full)continue;const d=def(String(a.id||''));if(!d||(d.listing&&stockLeft(d.listing)<1))continue;if(funds('char')<d.p)continue;
      const c=candFrom(a,d,rm);const spot=c&&check(c,d,null)?{...c,...check(c,d,null)}:findSpot(rm,d,c,null);if(!spot)continue;
      if(!cover('char',d.p)||!spend('char',d.p))continue;if(d.listing)d.listing.sold++;const it=newItem(d.id,'char','char');setPos(it,spot);n++;continue;
    }
    const id=ctx.refs[String(a.item||'').trim()]||ctx.refs['#'+String(a.item||'').replace(/\D/g,'')];const it=id&&H.items[id];if(!it)continue;const d=def(it.kind);
    const before=posOf(it);
    if(kind==='store'){setPos(it,{room:''})}
    else if(kind==='move'){const c=candFrom(a,d,rm);if(!c)continue;if(d.layer!=='floor'&&d.layer!=='rug')c.rot=0;const r=check(c,d,it.id);const spot=r?{...c,...r}:findSpot(rm,d,c,it.id);if(!spot)continue;setPos(it,spot)}
    else continue;
    n++;
    if(it.owner==='me'){const ref=Object.keys(ctx.refs).find(k=>ctx.refs[k]===it.id),txt=String(notes[ref]||'').trim().slice(0,240)||sayTxt;H.notes.push({id:uid(),at:Date.now(),at2:Date.now(),from:'char',kind:kind==='store'?'store':'move',item:it.id,a:before,b:posOf(it),msgs:txt?[{id:uid(),role:'char',text:txt,at:Date.now()}]:[],status:'open',seen:false})}
  }
  return n;
}
async function charSession(force=false){
  if(running||busy||!charActive())return 0;
  const open=ROOMS.filter(r=>!H.rooms[r.id].lock);if(!open.length)return 0;
  if(!force){if(weekCount()>=WEEK_MAX)return 0;const last=lastSession();if(last&&Date.now()-last<2*864e5)return 0;if(new Date().getHours()<10)return 0;if(Date.now()-(H.lastTry||0)<3*3600e3)return 0}
  H.lastTry=Date.now();save(false);
  const rm=open[Math.floor(Math.random()*open.length)].id,ctx=roomCtx(rm),shop=shopList(rm),me=uname(),R=H.rooms[rm];
  const mine=H.notes.filter(x=>x.from==='me'&&x.status==='open'&&x.kind!=='ask'&&!x.msgs.length).map(x=>{const it=H.items[x.item],d=it&&def(it.kind);return d?`- ${me} ${x.kind==='store'?'put away':'moved'} your ${d.en}: ${posTxt(x.a)} → ${posTxt(x.b)}`:''}).filter(Boolean);
  running=true;
  try{
    const prompt=`You and ${me} share a little house in Deadline Garden and decorate it together. Each piece belongs to whoever bought it. Today you drop by the ${roomName(rm)} (in English: ${ROOMS.find(r=>r.id===rm).en}).
Floor: ${N}×${N} cells. Cell "a,b": a = 1–${N} counted along the RIGHT back wall from the back corner, b = 1–${N} counted along the LEFT back wall. 1,1 is the back corner; ${N},${N} is the front corner nearest the viewer. A piece bigger than one cell is placed by its cell nearest the back corner. "rot" 0–3 turns it (0 and 1 face the room, 2 and 3 face the walls).
Floor map (row = b, column = a; "." empty, "~" rug only, capital letters = furniture, lowercase = small things):
${ctx.grid}
In the room:
${ctx.lines.join('\n')||'nothing yet'}
Walls: ${WALLS[R.wall].en}; floor: ${FLOORS[R.floor].en}. Wall pieces go on the "left" or "right" wall at "pos" 1–${N} (from the back corner) and "height" low/mid/high.
Your gold: 🪙${fmt(shop.g)}, plus ${checks('char')} ✓ that turn into gold automatically when you buy (1 ✓ = ${RATE} 🪙) — so you can spend up to 🪙${fmt(funds('char'))}. ${me}'s gold: 🪙${fmt(gold('me'))}.
Shop (id | name | price 🪙 | size):
${shop.text}
${mine.length?`Since your last visit:\n${mine.join('\n')}\n`:''}${ctx.full?'The room is already fairly full: do NOT buy anything new. Only move, turn, or put things away to make it nicer.':'You may buy at most one new piece, and only if the room really needs it.'}
Make at most ${SESSION_MAX} changes that you genuinely want — or none if you like it as it is. You may move ${me}'s things too, but they will see it and may move them back; if you do, leave them a short note. If you really want something you can't afford even with your ✓, you may "ask" ${me} to pay for it or lend you gold.
JSON shape: {"actions":[{"do":"buy","id":"armchair","at":"3,1","rot":0},{"do":"buy","id":"painting","wall":"left","pos":3,"height":"mid"},{"do":"move","item":"#2","at":"5,4","rot":1},{"do":"store","item":"#3"},{"do":"ask","kind":"pay","id":"bookshelf","at":"1,2"}],"notes":{"#2":"note to ${me} about their piece you moved"},"say":"one or two sentences in character about the room"}`;
    const j=await Char.askJSON(Char.personaSystem(),prompt,{maxTokens:900,temperature:1});
    const n=applyActions(rm,j,ctx);
    for(const x of H.notes)if(x.from==='me'&&x.status==='open'&&x.kind!=='ask'&&!x.msgs.length){x.status='done';x.result='seen'}
    H.charLog.push({id:uid(),at:Date.now(),room:rm,n});
    const say2=String(j.say||'').trim().slice(0,300);
    if(n||say2)H.news={text:say2,note:n?L(`${cname()} redecorated the ${roomName(rm)} · ${n} change${n>1?'s':''}`,`${cname()}布置了${roomName(rm)} · ${n} 处改动`):L(`${cname()} looked around the ${roomName(rm)} and left it as it is.`,`${cname()}在${roomName(rm)}转了一圈，没有改动。`),at:Date.now(),seen:false};
    save();
    if(isOpen()){if(H.news&&!H.news.seen){bubble={text:H.news.text,note:H.news.note};H.news.seen=true}room=rm;render()}
    return n;
  }catch(e){console.warn('house visit failed',e);return 0}
  finally{running=false}
}

/* ---------- hooks ---------- */
document.addEventListener('keydown',e=>{if(e.key!=='Escape'||!isOpen())return;if(drag){onCancel();return}if(sheet)closeSheet();else if(sel){sel=null;render()}else back()});
document.addEventListener('dragstart',e=>{if(root&&root.contains(e.target))e.preventDefault()});
try{const _c=collectGardenState;collectGardenState=async function(){const s=await _c.apply(this,arguments);s.house=H;return s}}catch{}
try{const _a=applyCloudState;applyCloudState=async function(state){
  let push=false;
  if(state&&typeof state==='object'){
    if(state.house&&typeof state.house==='object'){const m=merge(H,state.house);if(hasContent(H)&&sig(m)!==sig(H))try{localStorage.setItem(KEY+'-backup',JSON.stringify(H))}catch{}if(sig(m)!==sig(state.house))push=true;H=m;save(false)}
    else if(hasContent(H))push=true;
  }
  await _a.apply(this,arguments);
  thumbCache.clear();if(isOpen())render();
  if(push)setTimeout(()=>{try{uploadGardenState().catch(()=>{})}catch{}},700);
}}catch{}
function injectMenu(){
  const body=document.querySelector('#sidebarBody');if(!body||body.querySelector('#sbHouse'))return;
  const b=document.createElement('button');b.id='sbHouse';b.type='button';b.className='soft-btn sidebar-item sidebar-house';
  const n=H.notes.filter(needsMe).length;
  b.innerHTML=`<span>🏠 ${L('House','小屋')}</span>${n?`<small>📬 ${n}</small>`:''}`;
  b.onclick=()=>{try{closeSidebar()}catch{}open({fromMenu:true})};
  const g=body.querySelector('#sbGarden');if(g)g.after(b);else body.prepend(b);
}
try{const _o=openSidebar;openSidebar=function(){_o.apply(this,arguments);injectMenu()};const sb=document.querySelector('#sidebarBtn');if(sb)sb.onclick=openSidebar}catch{}
setTimeout(()=>{try{tick()}catch{}},6000);
setTimeout(()=>{charSession().catch(()=>{})},20000);
setInterval(()=>{if(!document.hidden){try{tick()}catch{}charSession().catch(()=>{})}},30*60000);
window.House={open,close:()=>close(''),refresh:()=>render(),
  _visit:()=>charSession(true),_state:()=>H,_catalog:F};
})();
