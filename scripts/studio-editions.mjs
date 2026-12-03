import fs from 'node:fs';
const root=new URL('../public/receipts/central-november-open/',import.meta.url);
const parse=file=>{const source=fs.readFileSync(new URL(file,root),'utf8');return JSON.parse(source.slice(source.indexOf('=')+1).trim().replace(/;$/,''));};
const cards=parse('original-cards.js').cards,players=JSON.parse(fs.readFileSync(new URL('players.json',root),'utf8'));
const editions=players.map(p=>{const card=cards.find(c=>c.slug===p.slug);if(!card)throw Error('Missing original card '+p.slug);const photo=card.collectible.match(/<img class="lp-cut" src="([^"]+)"/)?.[1];return{...p,kind:/\bsingles\b/i.test(card.collectible)?'singles':'doubles',...(photo?{photo}: {})};});
fs.writeFileSync(new URL('editions.json',root),JSON.stringify(editions,null,2)+'\n');console.log(`${editions.length} original player editions indexed`);
