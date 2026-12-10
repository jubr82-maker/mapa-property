// Lancement (10 dec. 2026) : largeur du menu du haut, libelle par libelle,
// avec les metriques reelles d'Archivo (public/fonts, instances 400 et 600 ;
// graisse 500 = moyenne, l'axe wght de la police variable etant lineaire
// entre ses instances). Lecture seule, sans reseau.
// Usage : node scripts/mesure-menu.cjs <taille px> <interlettrage em> <marge par libelle px> <ecart entre libelles px>
// Variables : BLOC (langue + jour/nuit), LOGO (hauteur), PADLOGO, GG (ecart de grille), MARGE (marge laterale).
const fk = require(process.cwd()+'/node_modules/.pnpm/fontkit@2.0.4/node_modules/fontkit');
const r400 = fk.openSync(process.cwd()+'/public/fonts/Archivo-Regular.ttf');
const r600 = fk.openSync(process.cwd()+'/public/fonts/Archivo-SemiBold.ttf');
const mono = fk.openSync(process.cwd()+'/public/fonts/JetBrainsMono-Regular.ttf');
function adv(font, txt){ const run=font.layout(txt); let a=0; for(const p of run.positions) a+=p.xAdvance; return a/font.unitsPerEm; }
// graisse 500 : moyenne des instances 400 et 600 (interpolation lineaire de l'axe wght)
const w500=(t)=> (adv(r400,t)+adv(r600,t))/2;
const msgs={fr:require(process.cwd()+'/messages/fr.json').nav,en:require(process.cwd()+'/messages/en.json').nav,de:require(process.cwd()+'/messages/de.json').nav};
const [size,track,pad,gap]=process.argv.slice(2).map(Number);
for (const l of ['fr','en','de']){
  const m=msgs[l]; const U=s=>s.toLocaleUpperCase(l);
  const item=(s,chev)=>{const t=U(s);return w500(t)*size+track*size*t.length+2*pad+(chev?4+10:0)};
  const left=[item(m.buy,1),item(m.sell,1),item(m.rent,1)];
  const right=[item(m.off_market,0),item(m.services,1),item(m.agency,1)];
  const L=left.reduce((a,b)=>a+b)+gap*2, R=right.reduce((a,b)=>a+b)+gap*2;
  console.log(l, 'gauche', left.map(x=>x.toFixed(1)).join(' + '),'=',L.toFixed(1),'| droite', right.map(x=>x.toFixed(1)).join(' + '),'=',R.toFixed(1));
}
console.log('FR mono 11px 0.2em :', (adv(mono,'FR')*11+0.2*11*2).toFixed(1));
// total = 2*max(gauche, droite+8+bloc) + logo + padLogo + 2*gapGrille + 2*margeLaterale
const bloc=Number(process.env.BLOC||108.6), logoH=Number(process.env.LOGO||76), padLogo=Number(process.env.PADLOGO||32), gg=Number(process.env.GG||16), marge=Number(process.env.MARGE||24);
for (const l of ['fr','en','de']){
  const m=msgs[l]; const U=s=>s.toLocaleUpperCase(l);
  const item=(s,chev)=>{const t=U(s);return w500(t)*size+track*size*t.length+2*pad+(chev?4+10:0)};
  const L=[item(m.buy,1),item(m.sell,1),item(m.rent,1)].reduce((a,b)=>a+b)+gap*2;
  const R=[item(m.off_market,0),item(m.services,1),item(m.agency,1)].reduce((a,b)=>a+b)+gap*2+8+bloc;
  const logo=Math.round(logoH*1600/336);
  console.log('TOTAL',l,'G',L.toFixed(0),'D',R.toFixed(0),'logo',logo,'=>',(2*Math.max(L,R)+logo+padLogo+2*gg+2*marge).toFixed(0));
}
