/* All match records and rally events come from the supplied public prototype.
   s = player point, x = opponent point, b/l = serve change, not a point. */
'use strict';
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lines = text => text.split('\n').map(s => s.trim()).filter(Boolean);
const scoreParts = text => (text.match(/(\d+)[–-](\d+)/) || []).slice(1).map(Number);
const stageName = meta => meta.replace(/ · Ct \d+/, '').trim();
const brandMark = '<span class="brand-mark" aria-hidden="true"></span>';
let activePlayer = null;
let searchText = '';
let activeFilter = 'All';
let replayTimer = null;
let replayIndex = 0;
let replayMatch = null;
let onlyPoints = false;
let toastTimer;
let cardObserver;
const embeddedCard=new URLSearchParams(location.search).get('embed')==='card';
if(embeddedCard)document.body.classList.add('embedded-card');
let claimStatusFrame=null;
let receiptSignOutRequest=null,receiptSignOutTimer;
function renderReceiptAccount(signedIn){
 if(embeddedCard)return;
 let account=$('.receipt-account');
 if(!signedIn){account?.remove();return;}
 if(account)return;
 let header=$('.site-header .header-right')||$('.site-header');
 if(!header){header=document.createElement('div');header.className='receipt-account-fallback';$('#app').prepend(header);}
 account=document.createElement('div');account.className='receipt-account';account.setAttribute('aria-label','Account actions');
 const button=document.createElement('button');button.type='button';button.textContent='Sign out';button.className='receipt-sign-out';
 const status=document.createElement('span');status.className='receipt-account-error';status.setAttribute('role','alert');
 button.addEventListener('click',()=>{
  if(button.disabled||!claimStatusFrame?.contentWindow)return;
  receiptSignOutRequest=crypto.randomUUID();button.disabled=true;button.textContent='Signing out…';status.textContent='';
  claimStatusFrame.contentWindow.postMessage({type:'rallyq-receipt-sign-out',requestId:receiptSignOutRequest},location.origin);
  clearTimeout(receiptSignOutTimer);receiptSignOutTimer=setTimeout(()=>{receiptSignOutRequest=null;button.disabled=false;button.textContent='Sign out';status.textContent='Could not sign out. Try again.';},15000);
 });
 account.append(button,status);header.append(account);
}
function bindReceiptAccount(playerId='account'){
 clearTimeout(receiptSignOutTimer);receiptSignOutRequest=null;
 claimStatusFrame?.remove();claimStatusFrame=document.createElement('iframe');claimStatusFrame.hidden=true;claimStatusFrame.title='Receipt account status';claimStatusFrame.src='../../#/claim-status/'+encodeURIComponent(playerId);$('#app').append(claimStatusFrame);
}
const receiptProfileLink=p=>{const found=window.RECEIPT_PLAYERS?.find(x=>x.slug===p.slug);return found?`<a class="secondary" target="_top" href="../../#/public-player/${encodeURIComponent(found.playerId)}">Player profile</a><a class="secondary" data-receipt-claim="${esc(found.playerId)}" target="_top" href="../../#/club-claim/p.${encodeURIComponent(found.playerId)}">Claim my profile</a>`:'';};
function bindReceiptClaim(p){
 const found=window.RECEIPT_PLAYERS?.find(x=>x.slug===p.slug);if(!found){bindReceiptAccount();return;}
 const actions=$$('.receipt-actions [data-receipt-claim]');
 actions.forEach(a=>a.addEventListener('click',()=>{try{sessionStorage.setItem('rq-profile-origin',JSON.stringify({playerId:a.dataset.profileId||found.playerId,href:location.pathname+location.hash,label:'Back to my Tournament Receipt'}));}catch{}}));
 bindReceiptAccount(found.playerId);
}
window.addEventListener('message',event=>{
 const data=event.data,found=activePlayer&&window.RECEIPT_PLAYERS?.find(x=>x.slug===activePlayer.slug);
 if(event.origin!==location.origin||event.source!==claimStatusFrame?.contentWindow)return;
 if(data?.type==='rallyq-receipt-account-status'&&typeof data.signedIn==='boolean'){renderReceiptAccount(data.signedIn);return;}
 if(data?.type==='rallyq-receipt-sign-out-result'&&receiptSignOutRequest&&data.requestId===receiptSignOutRequest&&typeof data.success==='boolean'){
  clearTimeout(receiptSignOutTimer);receiptSignOutRequest=null;
  if(data.success){location.assign(new URL('../../',location.href).href+'#/home');return;}
  const button=$('.receipt-sign-out');if(button){button.disabled=false;button.textContent='Sign out';}const status=$('.receipt-account-error');if(status)status.textContent='Could not sign out. Try again.';return;
 }
 if(event.origin!==location.origin||event.source!==claimStatusFrame?.contentWindow||data?.type!=='rallyq-receipt-claim-status'||!found||data.playerId!==found.playerId||!/^[0-9a-f-]{36}$/i.test(data.profileId||''))return;
 $$('.receipt-actions [data-receipt-claim]').forEach(a=>{a.dataset.profileId=data.profileId;a.textContent=data.mine?'Open My Studio':data.claimed?'Recover profile access':'Claim my profile';a.href=data.mine?'../../#/club-player-studio':'../../#/club-claim/profile.'+encodeURIComponent(data.profileId);});
});

function portraitFor(p) {
  return window.REFERENCE?.portraits?.[p.slug] || (p.name === 'Vineeth Reddy Anumula' ? window.REFERENCE?.portrait : '') || '';
}

function parseMatch(raw, index) {
  const l = lines(raw.text);
  const op = l.find(s => s.startsWith('v ')) || '';
  const opponent = op.replace(/^v /, '').replace(/SCORE CHECK PENDING.*$/, '').replace(/FROM \d+–\d+.*$/, '').replace(/\d+ IN A ROW.*$/, '').replace(/TITLE$/, '').trim();
  const time = /\d:\d/.test(l[0]) ? l[0] : '';
  const meta = time ? l[1] : l.slice(0,2).join(' ');
  const category = l.find(s => /^(Singles|Doubles)/.test(s)) || 'Singles';
  const score = l.find(s => /^\d+–\d+$/.test(s)) || '–';
  return {index, opponent, time, meta, stage:stageName(meta), category, score, won:l.at(-1)==='WON', events:raw.events, pending:op.includes('SCORE CHECK PENDING'), run:Number(op.match(/(\d+) IN A ROW/)?.[1] || 0)};
}

function normalize(raw, index) {
  const d = lines(raw.directory);
  const nameIndex = d.indexOf(raw.name.toUpperCase());
  const afterName = d.slice(nameIndex + 1);
  const recIndex = d.indexOf('RECORD');
  const memoryLine = afterName.find(s => /^The |^On the record/.test(s)) || '';
  const category = afterName[afterName.indexOf(memoryLine)+1] || '';
  const memory = lines(raw.text.split('MATCH MEMORY · PICKED FROM YOUR DAY\n')[1]?.split('MOMENTUM ·')[0] || '');
  const cardText = raw.text.split('YOUR LIVING PLAYER CARD\n')[1]?.split('YOUR PLAYER STUDIO')[0] || '';
  const p = {
    ...raw, index, slug:raw.text.match(/rallyq\.in\/p\/([a-z0-9-]+)/)?.[1] || raw.name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),
    initials:raw.name.split(/\s+/).slice(0,2).map(s=>s[0]).join(''),
    status:d[(d.findIndex(s=>/^\d+%$/.test(s)))-1],
    percent:d.find(s=>/^\d+%$/.test(s)), archetype:afterName.find(s=>s.startsWith('THE ')) || '',
    memoryLine, category, record:d[recIndex-1], best:Number(d[d.indexOf('BEST RUN')-1]), rallies:Number(d[d.indexOf('RALLIES')-1]),
    description:raw.text.match(/(?:^|\n)(Open [^\n]+all on record\.)/)?.[1] || '',
    close:raw.text.match(/\n([\d/–]+)\nClose games won/)?.[1] || '–',
    memoryMeta:memory[0] || '', memoryTitle:memory[1] || 'Your match.', memoryDescription:memory[2] || '',
    turningPoint:memory.find(s=>s.startsWith('At ')) || '',
    matches:raw.matches.map(parseMatch),
    cardPercent:cardText.match(/\n(\d+%)\nRALLIES WON/)?.[1],
    cardRecord:cardText.match(/\n(\d+–\d+)\nMATCHES/)?.[1],
    cardPoints:cardText.match(/\n(\d+–\d+)\nPOINTS/)?.[1],
    cardRallies:cardText.match(/\n(\d+)\nRALLIES/)?.[1]
  };
  p.highlight=p.matches.find(m=>p.memoryDescription.includes(m.opponent) && p.memoryDescription.includes(m.score)) || p.matches.find(m=>p.memoryDescription.includes(m.opponent)) || p.matches[0];
  p.initialReplay=p.highlight?.events ? p.highlight : p.matches.find(m=>m.events);
  p.points=p.matches.reduce((a,m)=>{const [x=0,y=0]=scoreParts(m.score);return[a[0]+x,a[1]+y]},[0,0]);
  return p;
}

document.body.insertAdjacentHTML('afterbegin','<svg width="0" height="0" style="position:absolute;pointer-events:none" aria-hidden="true"><defs>'+window.ORIGINAL_CARDS.logo+'</defs></svg>');
const players = (window.REFERENCE?.profiles || []).map(normalize);
const finalistNames = ['Mohd Aamir','Dikshith Reddy','Gautham Reddy','Zubair','Aravindh','William'];
const finalists = finalistNames.map(n=>players.find(p=>p.name===n)).filter(Boolean);
const logo = window.REFERENCE?.logo || '';
if (logo) $('#host-logo').src=logo;
if (window.REFERENCE?.court) document.documentElement.style.setProperty('--court',`url("${window.REFERENCE.court}")`);

function dna(events, compact=false, pointsOnly=false) {
  const names={s:'You scored',x:'Opponent scored',b:'You won serve back',l:'You lost serve'};
  const items=[...events].filter(c=>!pointsOnly || 'sx'.includes(c));
  return `<div class="dna ${compact?'compact':''}" role="img" aria-label="Match DNA: ${items.length} ${pointsOnly?'points':'rallies'}, in recorded order">${items.map((c,i)=>`<i class="${esc(c)}" style="--bar-index:${i}" title="Rally ${i+1}: ${names[c]}" aria-hidden="true"></i>`).join('')}</div>`;
}
function totals(values) {return `<div class="stats">${values.map(([v,l])=>`<div class="stat"><strong>${esc(v)}</strong><small>${esc(l)}</small></div>`).join('')}</div>`;}
function sectionRule(text){return `<div class="section-rule">${esc(text)}</div>`;}

function collectible(p) {
  const original=window.ORIGINAL_CARDS.cards.find(c=>c.slug===p.slug);
  return original.collectible.replace(/RallyQ Player Studio/g,'RallyQ Tournament Receipt').replace(/Your Player Studio/g,'Your Tournament Receipt').replace(/See it all at <b>rallyq\.in\/p\/[a-z0-9-]+<\/b>/g,'Keep your results with this Tournament Receipt.');
}

function renderFinalists(){
  return '<div class="prototype-cards"><div class="lrow">'+finalists.map(p=>collectible(p).replace(/<\/div>$/, '<a class="open-receipt" href="#'+p.slug+'">Open '+esc(p.name.split(' ')[0])+"'s receipt</a></div>")).join('')+'</div></div>';
}

function renderHome() {
  activePlayer=null;
  document.title='Tournament Receipt · Central November Open · RallyQ';
  const sample=players.find(p=>p.name==='Dikshith Reddy')?.matches.find(m=>m.stage==='Quarter-final'&&m.opponent==='Shiva / Vivek');
  $('#app').innerHTML=`<div class="event-hero"><div class="wrap"><div class="event-host"><img src="${logo}" alt="Pickleball Central"><span><small>Hosted by</small><strong>Pickleball Central</strong></span></div><span class="pill">Results · 28 Nov 2026 · Hyderabad</span><h1>CENTRAL<br>NOVEMBER OPEN</h1><p class="hero-description">42 players and 99 matches, every result confirmed by the referee, 91 of them tracked rally by rally. Every player has a Tournament Receipt.</p><label class="search-box"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg><input type="search" id="player-search" aria-label="Find your tournament receipt" placeholder="Find your tournament receipt" value="${esc(searchText)}" autocomplete="off"></label>${totals([['99','matches'],['3,077','rallies tracked'],['28','won from 3+ down']])}</div></div>
  <div class="wrap"><section class="dna-intro"><div class="eyebrow">Meet your Match DNA</div><h2>Every match has a score. Only your<br class="wide-br"> match has this DNA.</h2><p>Every rally, in order. Up, you scored. Down, they did.<br>Referee-scored, rally by rally, so nobody else has it.</p><div class="actions"><a class="primary" href="#players">Find your Match DNA</a></div>${dna(sample?.events||'')}<p class="dna-caption"><strong>Dikshith / Vaibhav 11–8</strong> v Shiva / Vivek · Quarter-final · won from 1–6 down</p></section>
  <section class="block"><div class="section-heading"><span class="eyebrow" style="color:var(--gold)">Finals · 28 Nov</span><h2>Champions and runners-up.</h2><p>Their whole run, rally by rally, on a living card. Tilt it, tap it.</p></div>${renderFinalists()}</section>
  <section class="block" id="players" style="scroll-margin-top:100px"><div class="section-heading"><span class="eyebrow">Tournament receipts</span><h2>Find yourself. Keep the receipt.</h2><p>Your results, your runs, your Match DNA. No sign-in needed.</p></div><div class="filters" aria-label="Filter players">${['All','Champions','Singles','Doubles'].map(f=>`<button class="filter" data-filter="${f}" aria-pressed="${f===activeFilter}">${f}${f==='All'?' 42':''}</button>`).join('')}</div><p class="small muted">Each card carries that player's Match DNA: one bar per rally. Up, they scored. Down, the opponent did.</p><div id="search-status" role="status" aria-live="polite" class="small muted" style="margin:15px 0"></div><div class="prototype-cards"><div class="wall" id="directory"></div></div></section></div>`;
  renderDirectory(); bindCards();
  $('#player-search').addEventListener('input',e=>{searchText=e.target.value;renderDirectory();});
  $('#player-search').addEventListener('keydown',e=>{if(e.key==='Enter')$('#players').scrollIntoView({behavior:'smooth'});});
  $$('[data-filter]').forEach(b=>b.addEventListener('click',()=>{activeFilter=b.dataset.filter;$$('[data-filter]').forEach(x=>x.setAttribute('aria-pressed',x===b));renderDirectory();}));
}

function renderDirectory() {
  $$('.pcard').forEach(card=>cardObserver?.unobserve(card));
  const list=players.filter(p=>p.name.toLowerCase().includes(searchText.toLowerCase()) && (activeFilter==='All'||activeFilter==='Champions'&&p.status==='Champion'||p.category.includes(activeFilter)));
  $('#search-status').textContent=list.length+' '+(list.length===1?'receipt':'receipts')+(searchText?' matching “'+searchText+'”':'');
  $('#directory').innerHTML=list.length?list.map(p=>window.ORIGINAL_CARDS.cards.find(c=>c.slug===p.slug).home).join(''):'<p class="empty-state">No players found. Try another name or filter.</p>';
  $$('.pcard').forEach(card=>card.addEventListener('click',()=>{location.hash=card.dataset.p;}));
  bindMotion();
}

function renderPlayer(p) {
  activePlayer=p;
  document.title=`${p.name} · Tournament Receipt · RallyQ`;
  const wins=p.matches.filter(m=>m.won).length;
  const losses=p.matches.length-wins;
  const categoryHint=p.category.includes('Singles')&&p.category.includes('Doubles')?'Combined record':p.category.includes('Doubles')?'Doubles record':'Singles record';
  const closestLoss=p.matches.filter(m=>!m.won).sort((a,b)=>{let [x,y]=scoreParts(a.score),[u,v]=scoreParts(b.score);return(y-x)-(v-u)})[0];
  const doubles=p.matches.filter(m=>m.category.startsWith('Doubles'));
  const partner=doubles[0]?.category.split(' with ')[1];
  const archetypeDescription=p.text.split(p.archetype+'\n')[1]?.split('\n')[0] || `${p.best} points in a row in one match`;
  $('#app').innerHTML=`<div class="wrap"><section class="profile-hero"><div class="profile-top"><span><span class="receipt-tag">Tournament Receipt</span><span class="public-note">Public · No sign-in needed</span></span><div class="event-stamp">${brandMark}CENTRAL OPEN<br>${esc(p.status.toUpperCase())}</div></div><div class="profile-badges"><span class="pill">✓ Referee-confirmed</span>${p.status!=='Central Open'?`<span class="pill" style="background:var(--gold);color:#182016">${esc(p.status)}</span>`:''}</div><h1>${esc(p.name)}</h1>${p.archetype?`<div class="archetype"><strong>${esc(p.archetype)}</strong><small>${esc(archetypeDescription)}</small></div>`:''}<p class="profile-description">${esc(p.description)}</p><div class="event-inline"><img src="${logo}" alt="Pickleball Central"><span>Pickleball Central November Open<small>Hyderabad · 28 Nov 2026</small></span></div>${totals([[p.record,'Record'],[p.close,'Close games won'],[p.best,'Best run']])}</section>
  ${sectionRule('Match memory · picked from your day')}<section class="memory-cover"><span class="pill">${esc(p.memoryMeta)}</span><h2>${esc(p.memoryTitle)}</h2><p>${esc(p.memoryDescription)}</p>${p.turningPoint?`<p class="muted">${esc(p.turningPoint)}</p>`:!p.highlight?.events?'<p class="muted">Final score only was recorded for this match.</p>':''}</section>
  ${p.highlight?.events?`<div class="memory-dna"><div class="dna-title-row"><span><span class="eyebrow">Match DNA</span><p class="small muted">Every rally, in order. Up, you scored. Down, they did.</p></span><span class="dna-score">${p.highlight.score}</span></div><div id="feature-dna">${dna(p.highlight.events)}</div><div class="legend"><span>You scored</span><span>They scored</span><span>You won serve back</span><span>You lost serve</span></div><button class="subtle" id="points-toggle" aria-pressed="false" style="margin-top:16px">Points only</button><p class="small muted" style="margin-top:12px">Referee scored · confirmed · on RallyQ</p></div>`:''}
  <section class="momentum" id="momentum" aria-label="Match replay"></section>
  <section class="living-card prototype-cards"><span class="eyebrow">Your living player card</span>${collectible(p)}<div class="receipt-actions"><button class="primary" data-share>Share receipt</button><button class="secondary" data-instagram-story>Instagram Story</button><button class="secondary" data-copy>Copy link</button><span class="local-url">One tournament. Your whole day. On the record.</span></div></section>
  ${sectionRule('Record · referee-confirmed results')}<section class="record-panel"><h2>Your Central Open.</h2><div class="record-metrics">${[[`${wins}–${losses}`,categoryHint],[`${Math.round(wins/p.matches.length*100)}%`,'Win rate, played matches'],[p.best,'Best run'],[p.percent,'Rallies won · tracked matches']].map(([v,l])=>`<div><strong>${v}</strong><small>${l}</small></div>`).join('')}</div><div class="record-form"><span class="form-caption">FORM · ALL ${p.matches.length}</span>${p.matches.map(m=>`<span class="form-badge ${m.won?'':'loss'}" title="v ${esc(m.opponent)} ${m.score}">${m.won?'W':'L'}</span>`).join('')}<span class="pill" style="margin-left:auto">${esc(p.status==='Central Open'?'Pool stage':p.status)}</span></div></section>
  ${sectionRule('Your tournament journey · tap a match to replay it')}<section class="journey">${p.matches.map(m=>`<details class="match-row ${m.won?'won':'lost'}"><summary><span class="match-meta"><strong>${esc(m.time||m.stage)}</strong>${esc(m.meta)}</span><span class="match-opponent"><strong>v ${esc(m.opponent)}</strong><small>${esc(m.category)}${m.pending?' · Score check pending':''}${m.run?' · '+m.run+' in a row':''}</small></span><span class="match-preview">${m.events?dna(m.events,true):'Final score only'}</span><span class="match-score">${m.score}<small>${m.won?'WON':'LOST'}</small></span></summary><div class="match-expanded">${m.events?`<p>${m.events.length} recorded rallies · ${esc(m.category)} · ${esc(m.stage)}</p>${dna(m.events)}<button class="primary" data-replay-match="${m.index}">Replay this match</button>`:'<p>Final score confirmed. Rally-by-rally tracking was not recorded for this match.</p>'}${m.pending?'<p class="preview-note">The reference prototype flags this match for a score check.</p>':''}</div></details>`).join('')}</section>
  ${sectionRule('Tournament DNA · your collectible')}<section class="tournament-dna"><span class="eyebrow">Central Open · 28 Nov 2026</span><h2>${p.status==='Champion'?'The road to gold.':p.status==='Runner-up'?'The road to the final.':'Your day. On the record.'}</h2><p>Every match of your day, together in one Tournament Receipt.</p>${totals([[p.matches.length,'Matches'],[wins,'Wins'],[p.points[0]+p.points[1],'Points played']])}<div class="dna-ledger">${p.matches.map(m=>`<div class="ledger-row"><span><small>${esc(m.stage)}</small><strong>v ${esc(m.opponent)}</strong></span><span>${m.events?dna(m.events,true):'<small>Final score only</small>'}</span><strong class="ledger-score">${m.score}</strong></div>`).join('')}</div></section>
  <div class="below-grid"><section class="head-to-head"><span class="eyebrow">${partner?'Doubles chemistry':'Head to head'}</span><h3>${partner?`${esc(p.name.split(' ')[0])} & ${esc(partner)}`:closestLoss?'The rematch to chase.':'Unbeaten on the day.'}</h3><div class="rematch-score">${partner?`${doubles.filter(m=>m.won).length}–${doubles.filter(m=>!m.won).length}`:closestLoss?closestLoss.score:`${wins}–0`}</div><p>${partner?`${doubles.length} matches together.`:closestLoss?'v '+esc(closestLoss.opponent):'Nobody took a match off you.'}</p></section><section class="passport"><span class="eyebrow">Court passport</span><p>This day is yours to keep. Your next tournament is another chapter.</p><div class="passport-stamps"><div class="stamp"><small>RALLYQ</small><strong>CENTRAL OPEN</strong><span>28 NOV 2026</span></div><div class="stamp empty">YOUR NEXT<br>TOURNAMENT</div></div></section></div><div class="back-link"><a href="#players">All tournament receipts</a></div></div>`;
  const portrait=portraitFor(p);
  if(portrait){
    const hero=$('.profile-hero');
    hero.classList.add('has-portrait');
    const image=document.createElement('img');
    image.className='profile-portrait';image.src=portrait;image.alt=p.name;image.draggable=false;
    hero.insertBefore(image,hero.children[1]);
  }
  bindCards(); bindActions();
  onlyPoints=false;
  $('#points-toggle')?.addEventListener('click',e=>{onlyPoints=!onlyPoints;e.currentTarget.setAttribute('aria-pressed',onlyPoints);$('#feature-dna').innerHTML=dna(p.highlight.events,false,onlyPoints);});
  $$('[data-replay-match]').forEach(b=>b.addEventListener('click',()=>{setupReplay(p.matches[Number(b.dataset.replayMatch)]);$('#momentum').scrollIntoView({behavior:'smooth',block:'center'});startReplay();}));
  setupReplay(p.initialReplay);

}

function scoreStates(m) {
  let a=0,b=0;
  return [[0,0],...[...m.events].map(c=>{if(c==='s')a++;if(c==='x')b++;return[a,b]})];
}
function setupReplay(m) {
  stopReplay(); replayMatch=m; replayIndex=0;
  if(!m){$('#momentum').innerHTML='<p>Final scores are available in your tournament journey below.</p>';return;}
  const states=scoreStates(m);
  let low=0,high=0,lowAt=0,highAt=0;
  states.forEach(([a,b],i)=>{if(a-b<low){low=a-b;lowAt=i}if(a-b>high){high=a-b;highAt=i}});
  $('#momentum').innerHTML=`<div class="momentum-header"><span><span class="eyebrow">Momentum · drag through the match</span><p>${esc(m.stage)} v ${esc(m.opponent)} · ${m.events.length} rallies</p></span><button class="secondary" id="replay-button">▶ Replay</button></div><div class="score-display"><strong id="score-you">0</strong><strong id="score-them">0</strong><small id="replay-caption">First serve</small></div><svg class="chart" id="replay-chart" viewBox="0 0 760 235" role="img" aria-label="Score lead, rally by rally"></svg><label class="sr-only" for="rally-scrub">Replay position</label><input class="scrub" id="rally-scrub" type="range" min="0" max="${m.events.length}" value="0"><div class="milestones">${[[lowAt,'Biggest deficit',states[lowAt].join('–')],[highAt,'Biggest lead','+'+high],[m.events.length,m.won?'Won it':'Final',m.score]].map(([i,l,v])=>`<button class="milestone" data-rally="${i}"><small>${l}</small><strong>${v}</strong></button>`).join('')}</div><div class="match-tabs">${activePlayer.matches.filter(x=>x.events).map(x=>`<button class="match-tab" data-tab-match="${x.index}" aria-pressed="${x.index===m.index}">${x.stage==='Pool'?'Pool':x.stage==='Quarter-final'?'QF':'SF'} v ${esc(x.opponent.split(' ')[0])} · ${x.score}</button>`).join('')}</div>${m.pending?'<p class="preview-note">Score check pending in the reference prototype.</p>':''}`;
  $('#replay-button').addEventListener('click',()=>replayTimer?stopReplay():startReplay());
  $('#rally-scrub').addEventListener('input',e=>{stopReplay();setReplay(Number(e.target.value));});
  $$('[data-rally]').forEach(b=>b.addEventListener('click',()=>{stopReplay();setReplay(Number(b.dataset.rally));}));
  $$('[data-tab-match]').forEach(b=>b.addEventListener('click',()=>setupReplay(activePlayer.matches[Number(b.dataset.tabMatch)])));
  setReplay(0);
}
function setReplay(index) {
  const m=replayMatch;if(!m)return;
  replayIndex=index;
  const states=scoreStates(m),current=states[index];
  $('#score-you').textContent=current[0];$('#score-them').textContent=current[1];
  $('#rally-scrub').value=index;
  const actualFinal=scoreParts(m.score);
  const consistent=actualFinal[0]===states.at(-1)[0]&&actualFinal[1]===states.at(-1)[1];
  $('#replay-caption').textContent=index===0?'First serve':index===m.events.length?(consistent?`Final · ${m.won?'won':'lost'} after ${index} rallies`:`Tracked rallies complete · confirmed result ${m.score}`):`After rally ${index} of ${m.events.length}`;
  const span=Math.max(3,...states.map(([a,b])=>Math.abs(a-b)))+1;
  const xy=([a,b],i)=>[15+i/Math.max(1,m.events.length)*730,117-(a-b)/span*83];
  const points=states.map(xy), path=points.map(([x,y],i)=>`${i?'L':'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const active=points.slice(0,index+1).map(([x,y],i)=>`${i?'L':'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [x,y]=points[index];
  $('#replay-chart').innerHTML=`<defs><linearGradient id="fill-chart" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#dcf658" stop-opacity=".16"/><stop offset="1" stop-color="#dcf658" stop-opacity="0"/></linearGradient></defs><text class="chart-label" x="15" y="15" fill="#dcf658">${esc(activePlayer.name.split(' ')[0].toUpperCase())} AHEAD</text><text class="chart-label" x="15" y="230" fill="#a3b39e">THEY'RE AHEAD</text><line x1="15" y1="117" x2="745" y2="117" stroke="#cad7bd33" stroke-dasharray="3 7"/><path d="${path} L745,117 L15,117Z" fill="url(#fill-chart)"/><path d="${path}" fill="none" stroke="#b2c5a52c" stroke-width="3"/><path d="${active}" fill="none" stroke="#eff3e7" stroke-width="3.5" stroke-linejoin="round"/><line x1="${x}" y1="27" x2="${x}" y2="212" stroke="#dcf658" opacity=".6"/><circle cx="${x}" cy="${y}" r="8" fill="#dcf658"/>`;
}
function startReplay(){if(!replayMatch)return;if(replayIndex>=replayMatch.events.length)setReplay(0);$('#replay-button').textContent='Ⅱ Pause';replayTimer=setInterval(()=>{setReplay(replayIndex+1);if(replayIndex>=replayMatch.events.length)stopReplay()},180);}
function stopReplay(){clearInterval(replayTimer);replayTimer=null;if($('#replay-button'))$('#replay-button').textContent='▶ Replay';}

function bindCards(){
  $$('.lp').forEach(card=>{
    card.setAttribute('aria-pressed','false');
    const flip=()=>{card.classList.toggle('flip');card.setAttribute('aria-pressed',String(card.classList.contains('flip')));};
    card.addEventListener('click',flip);
    card.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();flip();}});
  });
  $$('.lp-hint').forEach(button=>button.addEventListener('click',()=>button.parentElement.querySelector('.lp').click()));
  bindMotion();
}

function bindMotion(){
  cardObserver ||= new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{if(isIntersecting)target.classList.add('on');}),{threshold:.12});
  $$('.lp,.pcard').forEach(card=>{
    cardObserver.observe(card);
    if(card.dataset.motionReady)return;
    card.dataset.motionReady='true';
    let bounds,frame,x=.5,y=.5;
    const reset=()=>{cancelAnimationFrame(frame);frame=null;bounds=null;['--rx','--ry','--mx','--my'].forEach(p=>card.style.removeProperty(p));};
    card.addEventListener('pointerenter',event=>{if(event.pointerType==='touch'||matchMedia('(prefers-reduced-motion:reduce)').matches)return;bounds=card.getBoundingClientRect();});
    card.addEventListener('pointermove',event=>{
      if(!bounds)return;
      x=Math.max(0,Math.min(1,(event.clientX-bounds.left)/bounds.width));y=Math.max(0,Math.min(1,(event.clientY-bounds.top)/bounds.height));
      if(frame)return;
      frame=requestAnimationFrame(()=>{const strength=card.classList.contains('lp')?14:8;card.style.setProperty('--rx',(0.5-y)*strength+'deg');card.style.setProperty('--ry',(x-0.5)*strength+'deg');card.style.setProperty('--mx',x*100+'%');card.style.setProperty('--my',y*100+'%');frame=null;});
    });
    card.addEventListener('pointerleave',reset);card.addEventListener('pointercancel',reset);card.addEventListener('blur',reset);
  });
}

function notify(text){clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').classList.add('show');toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3200);}
function receiptURL(){return location.origin+location.pathname+'#'+activePlayer.slug;}
async function copyLink(){try{await navigator.clipboard.writeText(receiptURL());notify('Receipt link copied')}catch{openShare();$('#share-url').select();notify('Select and copy your receipt link');}}
function openShare(){
  if(!activePlayer)return;
  $('#share-url').value=receiptURL();
  $('#whatsapp').href='https://wa.me/?text='+encodeURIComponent(`My Tournament Receipt from the Pickleball Central November Open. Every match, on the record.\n${receiptURL()}`);
  $('#local-share-note').textContent=location.protocol==='file:'||['127.0.0.1','localhost'].includes(location.hostname)?'This is a local preview. Download a story to share now; receipt links will work for other people once hosted.':'';
  if(!$('#share-dialog').open)$('#share-dialog').showModal();
}
function bindActions(){$$('[data-share]').forEach(b=>b.addEventListener('click',openShare));$$('[data-copy]').forEach(b=>b.addEventListener('click',copyLink));$$('[data-instagram-story]').forEach(b=>b.addEventListener('click',embeddedCard?()=>{window.top.location.href=location.origin+location.pathname+'?story=1&return='+encodeURIComponent(window.top.location.origin===location.origin?window.top.location.hash:'#/club-player-studio')+'#'+activePlayer.slug;}:openInstagramStory));}
$('#close-share').addEventListener('click',()=>$('#share-dialog').close());
$('#share-dialog').addEventListener('click',e=>{if(e.target===$('#share-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
$('#dialog-copy').addEventListener('click',copyLink);
$('#dialog-download').addEventListener('click',()=>{ $('#share-dialog').close(); openInstagramStory(); });


let storyURL = '';
let storySlug = '';
let storyRequest = 0;

function clearStoryPreview() {
  storyRequest++;
  if(storyURL)URL.revokeObjectURL(storyURL);
  storyURL='';storySlug='';
  $('#story-preview').hidden=true;
  $('#story-preview').removeAttribute('src');
  $('#save-story').disabled=true;
  $('#retry-story').hidden=true;
}

async function playerCardStory(p) {
  await document.fonts.ready;
  const source=$('.living-card .lp');
  if(!source || activePlayer?.slug!==p.slug)throw new Error('Player changed');
  const width=source.offsetWidth,height=source.offsetHeight;
  const capture=document.createElement('div');
  capture.className='prototype-cards story-capture';
  capture.style.width=width+'px';
  capture.innerHTML=collectible(p).replace(/assets\/[a-zA-Z0-9._-]+\.(webp|png|jpg)/g,src=>window.CARD_EXPORT.images[src]||src);
  const card=$('.lp',capture);
  card.classList.add('on');
  card.style.cssText+=`;width:${width}px;height:${height}px;transform:none;transition:none;`;
  $('.lp-back',card).remove();
  $('.lp-hint',capture).remove();
  $('.lp-shine',card)?.remove();
  // Keep the original logo definition inside the exported subtree.
  const logoDefs=document.createElementNS('http://www.w3.org/2000/svg','svg');
  logoDefs.setAttribute('width','0');logoDefs.setAttribute('height','0');
  logoDefs.innerHTML='<defs>'+window.ORIGINAL_CARDS.logo.replace(/id="q"/g,'id="story-q"')+'</defs>';
  card.prepend(logoDefs);
  $$('use',card).forEach(use=>use.setAttribute('href','#story-q'));
  // SVG presentation attributes survive image serialization independently of scoped CSS.
  $$('.lp-q path',card).forEach(path=>{
    path.setAttribute('fill','none');path.setAttribute('stroke-width','6');
    path.setAttribute('stroke-linecap','round');
    path.setAttribute('stroke',path.classList.contains('lpq-a')?'#D9F24A':'rgba(241,244,234,.15)');
    if(path.classList.contains('lpq-a')){
      path.setAttribute('stroke-dasharray','300');
      path.setAttribute('stroke-dashoffset',card.style.getPropertyValue('--qoff')||'120');
    }
  });
  document.body.append(capture);
  try {
    await Promise.all($$('img',card).map(img=>img.decode().catch(()=>{})));
    const image=await window.htmlToImage.toCanvas(card,{
      width,height,pixelRatio:3,fontEmbedCSS:window.CARD_EXPORT.fontCSS,
      style:{transform:'none',boxShadow:'none'},
    });
    const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
    const c=canvas.getContext('2d');
    const gradient=c.createLinearGradient(0,0,1080,1920);
    gradient.addColorStop(0,'#183425');gradient.addColorStop(1,'#06140D');
    c.fillStyle=gradient;c.fillRect(0,0,1080,1920);
    c.textAlign='center';c.fillStyle='#F1F4EA';c.font='700 58px Fraunces';
    c.fillText('RallyQ',540,225);
    c.fillStyle='#D9F24A';c.font='700 27px "DM Sans"';
    c.fillText('MY TOURNAMENT RECEIPT',540,285);
    const scale=Math.min(864/width,1180/height);
    const cardWidth=width*scale,cardHeight=height*scale;
    c.drawImage(image,(1080-cardWidth)/2,Math.round((1920-cardHeight)/2),cardWidth,cardHeight);
    c.fillStyle='#DCE6DE';c.font='500 22px "DM Sans"';
    c.fillText('DNA: lime up = your point · grey down = opponent point',540,1615);
    c.fillText('Short bars = serve changes · Read left to right',540,1648);
    c.fillStyle='#F1F4EA';c.font='500 28px "DM Sans"';
    c.fillText('Central November Open · 28 Nov 2026',540,1710);
    c.fillStyle='#9FB4A6';c.font='500 26px "DM Sans"';
    c.fillText('Your game. On the record.',540,1758);
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Image export failed')),'image/png'));
  } finally { capture.remove(); }
}

async function openInstagramStory() {
  if(!activePlayer)return;
  clearStoryPreview();
  const request=storyRequest,p=activePlayer;
  $('#story-status').textContent='Preparing your player card…';
  if(!$('#story-dialog').open)$('#story-dialog').showModal();
  try {
    const blob=await playerCardStory(p);
    if(request!==storyRequest || activePlayer?.slug!==p.slug)return;
    storyURL=URL.createObjectURL(blob);storySlug=p.slug;
    $('#story-preview').src=storyURL;
    $('#story-preview').alt=`${p.name}'s living player card, ready for Instagram Stories`;
    $('#story-preview').hidden=false;
    $('#story-status').textContent='1080 × 1920 · Ready for your story';
    $('#save-story').disabled=false;
  } catch(error) {
    if(request!==storyRequest)return;
    $('#story-status').textContent='The story image could not be created. Please try again.';
    $('#retry-story').hidden=false;
    console.error('Player card export failed:',error);
  }
}
$('#close-story').addEventListener('click',()=>$('#story-dialog').close());
$('#retry-story').addEventListener('click',openInstagramStory);
$('#story-dialog').addEventListener('close',clearStoryPreview);
$('#save-story').addEventListener('click',()=>{
  if(!storyURL)return;
  const link=document.createElement('a');link.href=storyURL;
  link.download=`rallyq-${storySlug}-instagram-story.png`;link.click();
  notify('Saved. Add this image to your Instagram Story.');
});

function route(){
  if($('#story-dialog').open)$('#story-dialog').close();
  clearStoryPreview();
  stopReplay();
  cardObserver?.disconnect();
  const slug=decodeURIComponent(location.hash.slice(1));
  const p=players.find(x=>x.slug===slug);
  if(slug && slug!=='players' && !p){$('#app').innerHTML='<div class="wrap" style="padding:80px 0"><h1>Receipt not found.</h1><p style="margin:20px 0">Find your player in the tournament directory.</p><a class="primary" href="#players">All tournament receipts</a></div>';bindReceiptAccount();return;}
  if(p){renderPlayer(p);const actions=$('.receipt-actions');if(actions)actions.insertAdjacentHTML('beforeend',receiptProfileLink(p));if(embeddedCard){const card=$('.living-card');$('#app').replaceChildren(card);const update=()=>window.parent.postMessage({type:'rallyq-receipt-height',player:p.slug,height:Math.ceil($('#app').getBoundingClientRect().height)+2},location.origin);new ResizeObserver(update).observe($('#app'));document.fonts.ready.then(update);}bindReceiptClaim(p);window.scrollTo(0,0)}else{renderHome();bindReceiptAccount();if(slug==='players')requestAnimationFrame(()=>$('#players').scrollIntoView());else window.scrollTo(0,0);}
}
window.addEventListener('hashchange',route);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopReplay();});
if(players.length){route();if(new URLSearchParams(location.search).get('story')==='1'&&activePlayer){const back=document.createElement('a');back.className='secondary';const requested=new URLSearchParams(location.search).get('return')||'#/club-player-studio';const safeReturn=/^#\/(?:club-player-studio(?:\/[^?#]*)?|public-player\/[a-zA-Z0-9-]+)$/.test(requested)?requested:'#/club-player-studio';back.href='../../'+safeReturn;back.textContent=safeReturn.startsWith('#/public-player/')?'Back to player profile':'Back to My Studio';$('#story-dialog .actions').append(back);void openInstagramStory();}}else $('#app').innerHTML='<div class="wrap" style="padding:80px 0"><h1>Tournament Receipt</h1><p>The reference results have not loaded. Please refresh the page.</p></div>';

