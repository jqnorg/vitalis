/* ---------- banderas y dibujitos (el dueño, 1/12/2026: "manteniendo la estética agregar íconos, banderas y todo lo que te parezca ocurrente") ----------
   Las banderas son SVG propios y simplificados: Windows no dibuja los emojis de banderas (muestra "CO"). Los íconos son los de trazo de body.html. */
const flStar=(x,y,r,c)=>{let p='';for(let i=0;i<10;i++){const a=Math.PI/5*i-Math.PI/2,rr=i%2?r*.42:r;p+=(i?'L':'M')+(x+rr*Math.cos(a)).toFixed(2)+' '+(y+rr*Math.sin(a)).toFixed(2)}return `<path d="${p}Z" fill="${c}"/>`};
const FLAGS={
  Colombia:'<rect width="30" height="10" fill="#FCD116"/><rect y="10" width="30" height="5" fill="#003893"/><rect y="15" width="30" height="5" fill="#CE1126"/>',
  'México':'<rect width="10" height="20" fill="#006847"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#CE1126"/><circle cx="15" cy="9.6" r="2.4" fill="#8C5A2B"/><path d="M12.3 11.4q2.7 2.4 5.4 0" stroke="#006847" stroke-width="1" fill="none"/>',
  Chile:'<rect width="30" height="20" fill="#fff"/><rect y="10" width="30" height="10" fill="#D52B1E"/><rect width="10" height="10" fill="#0039A6"/>'+flStar(5,5,3,'#fff'),
  'Panamá':'<rect width="30" height="20" fill="#fff"/><rect x="15" width="15" height="10" fill="#D21034"/><rect y="10" width="15" height="10" fill="#005293"/>'+flStar(7.5,5,2.7,'#005293')+flStar(22.5,15,2.7,'#D21034'),
  Guatemala:'<rect width="10" height="20" fill="#4997D0"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#4997D0"/><circle cx="15" cy="10" r="2.5" fill="none" stroke="#4a8b3c" stroke-width="1.2"/>',
  'Costa Rica':'<rect width="30" height="20" fill="#002B7F"/><rect y="3.33" width="30" height="13.34" fill="#fff"/><rect y="6.67" width="30" height="6.66" fill="#CE1126"/>',
  'Perú':'<rect width="10" height="20" fill="#D91023"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#D91023"/>',
  Brasil:'<rect width="30" height="20" fill="#009C3B"/><path d="M15 2.6 27.4 10 15 17.4 2.6 10Z" fill="#FFDF00"/><circle cx="15" cy="10" r="4.3" fill="#002776"/><path d="M10.9 9.3q4.1-1.3 8.3 1" stroke="#fff" stroke-width=".8" fill="none"/>',
};
const flKey=p=>{const n=norm(p||'').trim();if(n==='brazil')return 'Brasil';for(const k in FLAGS)if(norm(k)===n)return k;return ''};
// la bandera del país (o un mundito si no la tenemos: "otro país")
function bandera(p){const k=flKey(p);return k?`<svg class="fl" viewBox="0 0 30 20" aria-hidden="true">${FLAGS[k]}</svg>`:'<svg class="ic fl-x" aria-hidden="true"><use href="#i-globe"/></svg>'}
const ico=(n,c='')=>`<svg class="ic${c?' '+c:''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
// "en Colombia son las 17:45": la hora del cliente apenas se elige el país (cliTime, de ahora.js)
function allaHora(p){const t=flKey(p)&&cliTime(p);return t?`<span class="tz-pill" title="La hora del cliente">${bandera(p)}en ${esc(p)} son las <b class="num">${t}</b></span>`:''}
