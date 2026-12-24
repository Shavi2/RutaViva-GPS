/* Capa 3D de la ciudad para MapLibre: fachadas con ventanas, tejados, sombras en el suelo y árboles.
   La geometría sale de las mismas teselas que ya ha bajado el mapa y se construye en un hilo aparte (ciudad-obrero.js). */
import { mul, invert, apply, translation, scaling, clamp, smooth, mercX, mercY, mercPerMeter, latOf } from './mate.js';
import { SUP, REJ } from './ciudad-malla.js';

const Z = 14, N14 = 2 ** Z, BYTES = 24;
const COMUN = `#version 300 es
precision highp float; precision highp int;`;
/* luz y niebla, compartidas por edificios y árboles */
const LUZ = `
uniform vec3 uCam,uSol,uSolC,uCieloC,uSueloC,uNiebla,uHor,uCen,uFarola; uniform vec2 uLejos; uniform float uNoche; uniform vec4 uVeh;
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 cielo(vec3 d){ return mix(uHor,uCen,pow(clamp(d.z,0.,1.),.6)); }
vec3 conNiebla(vec3 c,float d){ float f=smoothstep(uLejos.x,uLejos.y,d); return mix(c,uNiebla,f*f*(3.-2.*f)*.96); }
/* edificios transparentes donde estorban: los que tapan tu vehículo y los que tapan la calle por la que vas a pasar.
   Es un tramado que se abre hacia el centro (sin ordenar triángulos ni mezclar capas). A propósito sin enteros, «break» ni «return»:
   la primera versión los usaba y hacía cerrarse a un Android 14 con un controlador gráfico antiguo */
uniform vec4 uSeg[6]; uniform vec2 uSegW[6]; uniform float uNSeg; uniform float uRad;
void ventana(){
  float a=step(.5,uVeh.z)*step(1.,gl_FragCoord.w*uVeh.w)*(1.-smoothstep(.45,1.,length((gl_FragCoord.xy-uVeh.xy)/(max(uVeh.z,1.)*vec2(1.,1.2)))));
  if(uNSeg>0.) for(int i=0;i<6;i++){ vec2 d=uSeg[i].zw-uSeg[i].xy,q=gl_FragCoord.xy-uSeg[i].xy; float t=clamp(dot(q,d)/max(dot(d,d),1.),0.,1.),w=mix(uSegW[i].x,uSegW[i].y,t); a=max(a,step(float(i)+.5,uNSeg)*step(w*1.012,gl_FragCoord.w)*(1.-smoothstep(.55,1.15,length(q-d*t)/max(uRad*w,1e-4)))); }
  vec2 p=mod(floor(gl_FragCoord.xy),4.),h=floor(p*.5),l=p-2.*h; if(1.-a<(8.*abs(l.x-l.y)+4.*l.y+2.*abs(h.x-h.y)+h.y+.5)/16.) discard;
}`;
const VS = COMUN + `
layout(location=0) in vec4 a0; layout(location=1) in vec2 a1; layout(location=2) in vec4 a2; layout(location=3) in vec4 a3; layout(location=4) in vec4 a4;
uniform mat4 uM; uniform vec2 uEsc; out vec3 vP; out vec2 vUV; flat out vec2 vH; flat out vec3 vN; flat out vec4 vC; flat out ivec2 vT;
void main(){ float z=a0.z*.1; gl_Position=uM*vec4(a0.xy,z*uEsc.y,1.); vP=vec3(a0.x*uEsc.x,-a0.y*uEsc.x,z*uEsc.y); vUV=vec2(a0.w/64.,z); vH=a1*.1; vN=a2.xyz; vC=vec4(a3.rgb*a3.rgb,a3.a); vT=ivec2(a4.xy+.5); }`;
const FS = COMUN + LUZ + `
in vec3 vP; in vec2 vUV; flat in vec2 vH; flat in vec3 vN; flat in vec4 vC; flat in ivec2 vT; out vec4 o; uniform float uDet;
float rect(vec2 f,vec2 w,float x0,float x1,float y0,float y1){ return clamp((f.x-x0)/w.x+.5,0.,1.)*clamp((x1-f.x)/w.x+.5,0.,1.)*clamp((f.y-y0)/w.y+.5,0.,1.)*clamp((y1-f.y)/w.y+.5,0.,1.); }
vec3 toldo(float r){ return r<.2?vec3(.42,.05,.05):r<.4?vec3(.04,.16,.09):r<.6?vec3(.05,.11,.30):r<.8?vec3(.55,.42,.20):vec3(.62,.60,.55); }
void main(){
  ventana();
  vec3 N=normalize(vN),V=uCam-vP; float dist=length(V); V/=dist; vec3 b=vC.rgb,em=vec3(0.); float vid=0.,s=vC.a*255.,ao=1.; int t=vT.x; vec3 R=reflect(-V,N);
  if(t<10){ /* ---- paredes ---- */
    float H=vH.x-vH.y,z=vUV.y-vH.y,sr=h11(s+.5),sg=h11(s+7.3);
    float alt=t==${SUP.cristal}?3.8:t==${SUP.oficinas}?3.5:t==${SUP.nave}?max(4.,H):3.05,n=max(1.,floor(H/alt+.4)),v=z*n/max(H,.1); vec2 c=vec2(floor(vUV.x),floor(v)),f=vec2(fract(vUV.x),fract(v)),w=max(fwidth(vec2(vUV.x,v)),1e-4);
    float det=uDet*(1.-smoothstep(.38,.95,max(w.x*.75,w.y))),r=h21(c+vec2(s*3.1,s*1.7)),r2=h21(c.yx+vec2(s,9.+s)); bool calle=vH.y<1.5&&c.y<.5&&H>6.4;
    float win=0.,cob=.2; vec3 pared=b,vidrio=vec3(.030,.042,.058),extra=b;
    if(t==${SUP.ciega}){ if(vT.y!=9){ pared*=.93+.10*h21(vec2(floor(vUV.x*2.),s)); win=r<.10?rect(f,w,.36,.64,.34,.74):0.; } cob=.02; }
    else if(t==${SUP.caja}){ pared*=.96; cob=0.; }
    else if(t==${SUP.nave}){ pared*=.955+.045*sin(vUV.x*42.)*det; float ph=6.*fwidth(z); win=smoothstep(H-2.3-ph,H-2.3+ph,z)*(1.-smoothstep(H-1.2-ph,H-1.2+ph,z))*step(.12,f.x)*step(f.x,.88); if(vH.y<1.&&mod(c.x+floor(s),5.)<1.){ float g=rect(vec2(f.x,z/4.2),vec2(w.x,fwidth(z)/4.2),.08,.92,0.,1.); pared=mix(pared,b*(.55+.10*step(.5,fract(z*2.2))),g*det); } cob=.10; }
    else if(t==${SUP.cristal}){ win=rect(f,w,.03,.97,.05,.965); vidrio=b*.16; pared=b*.42; cob=.90; if(f.y<.24) vidrio=b*.30; }
    else if(t==${SUP.oficinas}){ win=rect(f,w,.035,.965,.30,.86); cob=.52; pared=mix(b,b*.88,step(.93,f.y)*det); }
    else { float x0=mix(.335,.27,sr),y0=t==${SUP.balcones}?.075:.30,y1=.80; if(t==${SUP.casa}){ x0=.34; y0=.32; y1=.72; }
      win=rect(f,w,x0,1.-x0,y0,y1); cob=(1.-2.*x0)*(y1-y0);
      float marco=rect(f,w,x0-.055,1.055-x0,y0-.03,y1+.045); extra=t==${SUP.ladrillo}?mix(b,vec3(.62,.58,.52),.55):min(b*1.22+.03,1.); pared=mix(pared,extra,marco*det*(t==${SUP.casa}?.35:.8));
      if(t==${SUP.ladrillo}) pared*=1.-.07*det*step(.5,fract(z*3.4));
      if(t==${SUP.casa}){ vec3 cc=sg<.35?vec3(.05,.13,.08):sg<.65?vec3(.20,.10,.05):vec3(.07,.13,.22); float ct=rect(f,w,.215,.335,.30,.74)+rect(f,w,.665,.785,.30,.74); if(sg<.8) pared=mix(pared,cc,ct*det); if(c.y<.5&&vH.y<1.&&mod(c.x*3.+floor(s),4.)<1.){ win=0.; float p=rect(vec2(f.x,z/2.3),vec2(w.x,fwidth(z)/2.3),.34,.66,0.,1.); pared=mix(b,cc*.9+.02,p*det); } }
      pared=mix(pared,extra*.92,(1.-smoothstep(.045-w.y,.045+w.y,f.y))*det*.55*step(.5,c.y)); /* línea de forjado */
      if(calle){ win=rect(f,w,.07,.93,.09,.70); cob=.55; pared=mix(b*.72,b*.80,sr); if(r2<.6){ float a=rect(f,w,.03,.97,.70,.86); pared=mix(pared,toldo(h11(c.x+s*2.3))*(.82+.18*step(.5,fract(vUV.x*6.))),a*det); } }
    }
    /* persiana a medio bajar */
    float per=(t<3||t==${SUP.casa})&&!calle?rect(f,w,.2,.8,.80-.52*r2*step(.45,r),.81):0.;
    vec3 cr=mix(vidrio,vec3(.30,.28,.24),step(.72,r)*.35*(1.-uNoche)); float fr=.05+.95*pow(1.-max(dot(N,V),0.),4.); vec3 rf=cielo(R); vid=t==${SUP.cristal}?.72:.42;
    vec3 cw=mix(cr,rf,clamp(vid*(fr+.22),0.,.92)); cw=mix(cw,extra*.62,per*(t==${SUP.cristal}?0.:1.));
    vec3 med=mix(pared,mix(vidrio,rf,vid*.35),cob); b=mix(med,mix(pared,cw,win),det); vid*=mix(cob,win,det);
    /* balcones: losa y barandilla */
    if(t==${SUP.balcones}&&c.y>.5&&H>5.){ float ba=rect(f,w,.13,.87,.035,.335),bj=.42+.40*step(.5,fract(f.x*13.)); b=mix(b,vec3(.035,.038,.044),ba*bj*det*(1.-smoothstep(.02,.07,w.x))); b=mix(b,extra,rect(f,w,.11,.89,-.02,.05)*det); b=mix(b,vec3(.05),ba*.30*det*smoothstep(.02,.07,w.x)); }
    /* cornisa y zócalo */
    if(t!=${SUP.cristal}&&t!=${SUP.caja}){ float dz=vH.x-vUV.y,q=fwidth(vUV.y); b=mix(b,min(vC.rgb*1.18+.02,1.),(1.-smoothstep(.42-q,.42+q,dz))*.9); b*=1.-.28*smoothstep(.42-q,.42+q,dz)*(1.-smoothstep(.75,1.25,dz)); if(vH.y<1.) b*=mix(.78,1.,smoothstep(.5-q,.5+q,z)); }
    ao=mix(.55,1.,smoothstep(0.,9.,vP.z))*mix(.86,1.,smoothstep(0.,2.4,z));
    if(uNoche>0.){ /* ventanas encendidas: cada edificio con más o menos gente en casa */
      float oc=t==${SUP.cristal}?.26:t==${SUP.oficinas}?.20:t==${SUP.nave}?.16:.13+.27*sg; if(calle) oc=.60; if(t==${SUP.ciega}||t==${SUP.caja}) oc=.04;
      float on=step(r2*.999,oc); vec3 lc=mix(vec3(1.,.50,.17),vec3(1.,.70,.38),h21(c+s*5.)); if(t==${SUP.oficinas}||t==${SUP.cristal}) lc=mix(lc,vec3(.74,.86,1.),.5); if(r>.95) lc=vec3(.35,.55,1.); if(calle) lc=mix(vec3(1.,.62,.30),vec3(1.,.84,.64),sr);
      float in_=(.30+.62*r)*(calle?1.3:1.)*(1.-per*.75)*(.75+.45*f.y); em=mix(lc*cob*oc*.62,lc*on*win*in_,det)*uNoche; }
  } else { /* ---- tejados ---- */
    float dn=.5+.5*sin(vP.x*.71+s)*sin(vP.y*.63+s*2.);
    if(t==${SUP.pretil}){ float k=vUV.x,q=fwidth(k); vec3 bo=min(b*1.12+.03,1.); b=mix(b,b*.62,smoothstep(.30-q,.30+q,k)*(1.-k)*1.2); b=mix(bo,b,smoothstep(.30-q,.30+q,k)*uDet); }
    else if(t==${SUP.teja}){ float q=fwidth(vUV.x*2.6),l=abs(fract(vUV.x*2.6)-.5)*2.; b*=mix(1.,.80+.34*l,1.-smoothstep(.25,.8,q)); b*=.90+.20*h21(floor(vec2(vUV.x*1.3,vUV.y*2.4+s))); }
    else if(t==${SUP.solar}){ vec2 g=fract(vec2(vUV.x*1.18,vUV.y*3.)),q=fwidth(vec2(vUV.x*1.18,vUV.y*3.)); float l=max(step(g.x,.05+q.x),step(g.y,.08+q.y)); b=mix(b,vec3(.35,.38,.42),l*.7); b=mix(b,cielo(R),.25); vid=.8; }
    else if(t==${SUP.cubiertaNave}){ float q=fwidth(vUV.x); float ne=1.-smoothstep(.25,.7,q); b*=1.-.10*ne*step(.86,fract(vUV.x*.8)); float cl=fract(vUV.x/13.),ew=fwidth(vUV.x/13.); float lu=smoothstep(.44-ew,.44+ew,cl)*(1.-smoothstep(.54-ew,.54+ew,cl)); b=mix(b,vec3(.42,.56,.68),lu*.8); em=vec3(.55,.70,1.)*lu*.10*uNoche; }
    else { b*=.93+.10*dn; vec2 g=abs(fract(vP.xy/3.2)-.5),q=fwidth(vP.xy/3.2); b*=1.-.07*uDet*(1.-smoothstep(.1,.5,max(q.x,q.y)))*step(.47,max(g.x,g.y)); }
  }
  /* ---- luz ---- */
  float nl=max(dot(N,uSol),0.),ci=.5+.5*N.z; vec3 c=b*(mix(uSueloC,uCieloC,ci)*ao+uSolC*nl);
  c+=uSolC*pow(max(dot(R,uSol),0.),90.)*vid*1.6; /* destello del sol en los cristales */
  if(uNoche>0.){ c+=vC.rgb*uFarola*(exp(-vP.z/5.5)*.46*(1.-abs(N.z))+.020)*uNoche; c+=em*em*.35+em*.95; }
  o=vec4(sqrt(clamp(conNiebla(c,dist),0.,1.)),1.);
}`;
/* sombras: la misma geometría aplastada contra el suelo en la dirección del sol */
const VSS = COMUN + `
layout(location=0) in vec4 a0; uniform mat4 uM; uniform vec2 uEsc; uniform vec2 uDir; out vec2 vS; void main(){ float z=a0.z*.1*uEsc.y; vec2 p=a0.xy+uDir*z; vS=vec2(p.x*uEsc.x,-p.y*uEsc.x); gl_Position=uM*vec4(p,0.,1.); }`;
const FSS = COMUN + `
in vec2 vS; out vec4 o; uniform vec3 uCam; uniform vec2 uLejos; void main(){ o=vec4(1.-smoothstep(uLejos.x*.8,uLejos.y*.9,length(vec3(vS,0.)-uCam))); }`;
const VSC = COMUN + `
out vec2 vQ; void main(){ vQ=vec2(gl_VertexID&1,gl_VertexID>>1)*2.; gl_Position=vec4(vQ*2.-1.,0.,1.); }`;
const FSC = COMUN + `
in vec2 vQ; out vec4 o; uniform sampler2D uS; uniform vec2 uPx; uniform vec4 uCol;
void main(){ float a=texture(uS,vQ).r*.25; for(int i=0;i<4;i++){ vec2 d=vec2(i<2?-1.:1.,(i&1)==0?-1.:1.); a+=texture(uS,vQ+d*uPx*.9).r*.11+texture(uS,vQ+vec2(d.x*(i==0||i==3?1.:0.),d.y*(i==0||i==3?0.:1.))*uPx*1.7).r*.0775; } a*=uCol.a; o=vec4(uCol.rgb*a,a); }`;
/* árboles: una malla repetida por cada posición */
const VSA = COMUN + `
layout(location=0) in vec4 a0; layout(location=1) in vec3 a1; layout(location=5) in vec4 i0; uniform mat4 uM; uniform vec2 uEsc; uniform vec2 uDir; uniform float uPlano; out vec3 vP; out vec3 vN; out vec2 vK; out vec2 vS;
void main(){ float k=i0.z*.01*uEsc.y,g=i0.w*.6; mat2 r=mat2(cos(g),sin(g),-sin(g),cos(g)); vec3 p=vec3(r*a0.xy,a0.z)*k; vec2 q=i0.xy+vec2(p.x,-p.y)/uEsc.x; vP=vec3(q.x*uEsc.x,-q.y*uEsc.x,p.z); vN=vec3(r*a1.xy,a1.z); vK=vec2(a0.w,i0.w); if(uPlano>.5){ q+=uDir*p.z; p.z=0.; } vS=vec2(q.x*uEsc.x,-q.y*uEsc.x); gl_Position=uM*vec4(q,p.z,1.); }`;
const FSA = COMUN + LUZ + `
in vec3 vP; in vec3 vN; in vec2 vK; out vec4 o; void main(){ ventana(); vec3 N=normalize(vN); float h=vK.y/255.,d=length(uCam-vP); vec3 b=vK.x<.5?vec3(.115,.075,.05):vK.x<1.5?mix(vec3(.075,.17,.045),vec3(.20,.29,.075),h):mix(vec3(.035,.105,.05),vec3(.06,.14,.05),h);
  float nl=max(dot(N,uSol)*.78+.22,0.); vec3 c=b*(mix(uSueloC,uCieloC,.5+.5*N.z)*mix(.55,1.05,smoothstep(1.5,7.5,vP.z))+uSolC*nl*1.05); if(uNoche>0.) c+=b*uFarola*exp(-vP.z/4.)*.8*uNoche; o=vec4(sqrt(clamp(conNiebla(c,d),0.,1.)),1.); }`;

/* sin transparencias: para los trozos que quedan más allá de tu vehículo y de la ruta (la GPU descarta antes lo que no se ve) */
const FS0 = FS.replace('  ventana();\n', '');
const MEMORIA = { alta: 190, media: 110, baja: 60 }, TOLERANCIA = { alta: .3, media: .5, baja: .9 }; // MB de geometría y metros de detalle que se pierden en los contornos

function programa(gl, vs, fs, n) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('sombreador ' + n + ': ' + gl.getShaderInfoLog(h)); gl.attachShader(p, h); gl.deleteShader(h); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('programa ' + n + ': ' + gl.getProgramInfoLog(p));
  const u = {}, k = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; for (let i = 0; i < k; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}
const lin = c => c.map(x => x * x);

/* malla de los árboles: [x, y, z, material] + normal. Copa redonda y ciprés, cada uno de cerca y de lejos (muchos menos triángulos) */
function mallaArbol() {
  const v = [], idx = [], rangos = [];
  const bola = (cx, cy, cz, rx, rz, m, nu, nv, g = 0) => { const b = v.length / 7; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = i / nu * 2 * Math.PI, t = (j / nv - .5) * Math.PI, k = Math.cos(t), w = 1 + g * Math.sin(a * 3 + j * 2.1) * k; v.push(cx + rx * w * Math.cos(a) * k, cy + rx * w * Math.sin(a) * k, cz + rz * Math.sin(t), m, Math.cos(a) * k, Math.sin(a) * k, Math.sin(t)); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i, c = a + nu + 1; idx.push(a, a + 1, c + 1, a, c + 1, c); } };
  const tronco = (r, h, n = 5) => { const b = v.length / 7; for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI, x = Math.cos(a), y = Math.sin(a); v.push(x * r, y * r, 0, 0, x, y, 0, x * r * .7, y * r * .7, h, 0, x, y, 0); } for (let i = 0; i < n; i++) { const a = b + i * 2; idx.push(a, a + 2, a + 3, a, a + 3, a + 1); } };
  const especie = f => { const i0 = idx.length; f(); rangos.push([i0, idx.length - i0]); };
  especie(() => { tronco(.26, 3.2); bola(0, 0, 5.3, 2.7, 2.5, 1, 9, 6, .07); bola(1.15, .5, 6.5, 1.75, 1.6, 1, 8, 5, .06); bola(-.95, -.75, 6.1, 1.85, 1.6, 1, 8, 5, .06); });
  especie(() => { tronco(.18, 1.6); bola(0, 0, 5.2, 1.12, 4.5, 2, 8, 7, .04); });
  especie(() => { tronco(.28, 3.2, 3); bola(0, 0, 5.6, 2.95, 2.75, 1, 5, 3, .05); });
  especie(() => bola(0, 0, 5, 1.2, 4.6, 2, 4, 3));
  return { v: new Float32Array(v), idx: new Uint16Array(idx), rangos };
}

export class Ciudad {
  /* luz: ambiente(...) de luz.js; nivel: 'alta' | 'media' | 'baja'; teselas(): [{ x, y, datos }] de zoom 14 a la vista (por defecto, las del mapa) */
  constructor({ luz, nivel = 'alta', teselas, obreros } = {}) {
    this.id = 'rv-ciudad'; this.type = 'custom'; this.renderingMode = '3d'; this.luz = luz; this.nivel = nivel; this.teselas = teselas || (() => this.delMapa()); this.nObreros = obreros;
    this.T = new Map(); this.cola = []; this.enVuelo = 0; this.sec = 0; this.veh = null; this.camino = null; this.seg = null; this.recorte = 1; this.fallo = null; this.antes = null; this.cuadros = 0;
  }
  onAdd(map, gl) {
    this.map = map; if (this.pE && this.gl === gl) return; // al cambiar de estilo MapLibre la quita y la vuelve a poner: todo sigue en la tarjeta gráfica
    this.gl = gl; if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) { this.fallo = new Error('sin WebGL 2'); return; }
    try {
      this.pE = programa(gl, VS, FS, 'edificios'); this.p0 = programa(gl, VS, FS0, 'edificios lejanos'); this.pS = programa(gl, VSS, FSS, 'sombra'); this.pC = programa(gl, VSC, FSC, 'mezcla'); this.pA = programa(gl, VSA, FSA, 'árboles');
      const a = mallaArbol(); this.arb = a; this.aV = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.aV); gl.bufferData(gl.ARRAY_BUFFER, a.v, gl.STATIC_DRAW); this.vacio = gl.createVertexArray();
      this.aI = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.aI); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a.idx, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      this.fb = gl.createFramebuffer(); this.tx = gl.createTexture(); this.fw = this.fh = 0;
      if (!this.obreros) { const n = this.nObreros || ((navigator.hardwareConcurrency || 2) >= 6 ? 2 : 1); this.obreros = []; for (let i = 0; i < n; i++) { const w = new Worker(new URL('./ciudad-obrero.js', import.meta.url), { type: 'module' }); w.onmessage = e => this.hecho(e.data); w.onerror = e => { e.preventDefault(); this.fallo = this.fallo || new Error('obrero: ' + (e.message || 'no arranca')); map.triggerRepaint(); }; this.obreros.push(w); } }
    } catch (e) { this.fallo = e; console.error(e); }
  }
  onRemove() { this.lista = []; }
  /* libera la geometría (mapa plano) */
  vaciar() { for (const t of this.T.values()) this.soltar(t); this.T.clear(); this.cola = []; this.lista = []; }
  /* el sistema ha reiniciado la tarjeta gráfica: lo que había ya no existe */
  perder() { this.T.clear(); this.cola = []; this.lista = []; this.pE = null; this.fallo = null; }
  /* teselas de zoom 14 que MapLibre tiene a la vista, con sus datos ya descargados */
  delMapa() {
    const sc = this.map.style && this.map.style.sourceCaches && this.map.style.sourceCaches.openmaptiles, out = []; if (!sc) return out;
    for (const id of sc.getVisibleCoordinates()) { const c = id.canonical; if (c.z !== Z || out.some(o => o.x === c.x && o.y === c.y)) continue; const t = sc.getTileByID(id.key); if (t && t.latestRawTileData) out.push({ x: c.x, y: c.y, datos: t.latestRawTileData }); }
    return out;
  }
  hecho({ id, g, error }) {
    this.enVuelo--; const t = this.T.get(id); if (error) console.error('ciudad ' + id + ': ' + error);
    if (t && t.vao) { /* repetida */ } else if (t && g && this.pE) { this.subir(t, g); t.listo = true; t.t0 = performance.now(); } else if (t) { t.listo = true; t.vacia = true; }
    this.siguiente(); if (this.map) this.map.triggerRepaint();
  }
  siguiente() {
    while (this.obreros && this.cola.length && this.enVuelo < this.obreros.length) {
      this.cola.sort((a, b) => a.d - b.d); const t = this.cola.shift(); if (!this.T.has(t.id)) continue;
      this.enVuelo++; const b = t.datos.slice(0); t.datos = null; const w = this.obreros[this.sec++ % this.obreros.length];
      w.postMessage({ id: t.id, datos: b, t: { z: Z, x: t.x, y: t.y }, op: { detalle: this.nivel !== 'baja', tol: TOLERANCIA[this.nivel], arboles: this.nivel === 'alta' ? 2600 : this.nivel === 'media' ? 1200 : 0 } }, [b]);
    }
  }
  subir(t, g) {
    const gl = this.gl; t.vao = gl.createVertexArray(); t.bv = gl.createBuffer(); t.bi = gl.createBuffer(); gl.bindVertexArray(t.vao); gl.bindBuffer(gl.ARRAY_BUFFER, t.bv); gl.bufferData(gl.ARRAY_BUFFER, g.vert, gl.STATIC_DRAW);
    const at = (i, n, tipo, norma, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, tipo, norma, BYTES, off); };
    at(0, 4, gl.SHORT, false, 0); at(1, 2, gl.SHORT, false, 8); at(2, 4, gl.BYTE, true, 12); at(3, 4, gl.UNSIGNED_BYTE, true, 16); at(4, 4, gl.UNSIGNED_BYTE, false, 20);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, t.bi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW); gl.bindVertexArray(null);
    t.rangos = g.rangos; t.mu = g.mu; t.E = g.E; t.n = g.idx.length; t.peso = (g.vert.byteLength + g.idx.byteLength + g.arb.byteLength) / 1048576; t.nArb = g.nArb; t.celArb = g.celArb; t.nEdif = g.nEdif;
    if (g.nArb[0] + g.nArb[1]) { t.ba = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, t.ba); gl.bufferData(gl.ARRAY_BUFFER, g.arb, gl.STATIC_DRAW); t.va = gl.createVertexArray(); gl.bindVertexArray(t.va); gl.bindBuffer(gl.ARRAY_BUFFER, this.aV); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16); gl.enableVertexAttribArray(5); gl.vertexAttribDivisor(5, 1); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.aI); gl.bindVertexArray(null); }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
  soltar(t) { const gl = this.gl; if (t.vao) { gl.deleteVertexArray(t.vao); gl.deleteBuffer(t.bv); gl.deleteBuffer(t.bi); t.vao = null; } if (t.va) { gl.deleteVertexArray(t.va); gl.deleteBuffer(t.ba); t.va = null; } }
  /* rehace la geometría (al cambiar la calidad) */
  rehacer() { this.vaciar(); this.fw = 0; if (this.map) this.map.triggerRepaint(); }

  /* prepara el cuadro: cámara, teselas necesarias y trozos visibles */
  preparar(m) {
    const map = this.map, zoom = map.getZoom(); this.lista = []; if (!this.pE || this.fallo || zoom < 14.2) return;
    const inv = invert(m); if (!inv) return; const q = apply(inv, 0, 0, 1, 0).map((v, i) => v - inv[12 + i]), cam = [q[0] / q[3], q[1] / q[3], q[2] / q[3]], c = map.getCenter(), cx = mercX(c.lng), cy = mercY(c.lat), pm = mercPerMeter(c.lat);
    const D = Math.hypot(cam[0] - cx, cam[1] - cy, cam[2]) / pm, alc = this.recorte * clamp(D * (this.nivel === 'baja' ? 2.1 : 3.1), 700, this.nivel === 'alta' ? 3400 : this.nivel === 'media' ? 2500 : 1600);
    this.lejos = [alc * .55, alc]; this.crece = smooth(14.2, 15.2, zoom); const ahora = performance.now(), camM = [cam[0], cam[1]];
    /* las del mapa más las ya construidas (al cambiar de estilo el mapa tarda en volver a tener las suyas) */
    const todas = new Map(); for (const t of this.T.values()) todas.set(t.id, t); for (const o of this.teselas()) if (!todas.has(o.x + '/' + o.y)) todas.set(o.x + '/' + o.y, o);
    for (const o of todas.values()) {
      const id = o.x + '/' + o.y, tx = o.x / N14, ty = o.y / N14, l = 1 / N14, dx = Math.max(tx - camM[0], 0, camM[0] - tx - l), dy = Math.max(ty - camM[1], 0, camM[1] - ty - l), d = Math.hypot(dx, dy) / pm; if (d > alc) continue;
      let t = this.T.get(id);
      if (!t) { t = { id, x: o.x, y: o.y, datos: o.datos, d: Math.hypot(tx + l / 2 - cx, ty + l / 2 - cy) }; this.T.set(id, t); this.cola.push(t); }
      t.uso = ahora; if (!t.vao) continue;
      const lat = latOf((o.y + .5) / N14), pmT = mercPerMeter(lat), e = 1 / (N14 * t.E * 4), al = smooth(0, 1, (ahora - t.t0) / 550), k = Math.max(.02, this.crece * al); if (al < 1) this.map.triggerRepaint();
      const M = mul(m, mul(translation(tx, ty, 0), scaling(e, e, pmT))), mq = t.mu / 4, cm = [(cam[0] - tx) / e * mq, -(cam[1] - ty) / e * mq, cam[2] / pmT];
      const vis = []; for (let i = 0; i < REJ * REJ; i++) { const r = t.rangos[i]; if (r[1] + r[3] === 0) continue; const w = t.E * 4 / REJ, x0 = i % REJ * w, y0 = Math.floor(i / REJ) * w, mg = 60 / mq; const cerca = visible(M, x0 - mg, y0 - mg, x0 + w + mg, y0 + w + mg, r[4] * k); if (cerca !== null) { const px = clamp(cm[0], x0 * mq, (x0 + w) * mq) - cm[0], py = clamp(-cm[1], y0 * mq, (y0 + w) * mq) + cm[1], ds = Math.hypot(px, py); if (ds < alc) vis.push([i, ds, cerca]); } }
      vis.sort((a, b) => a[1] - b[1]); this.lista.push({ t, M: new Float32Array(M), cm, k, mq, vis, d });
    }
    this.lista.sort((a, b) => a.d - b.d); this.siguiente();
    /* memoria: primero se sueltan las teselas que hace más que no se ven; si las visibles ya no caben, se acorta la distancia */
    let suma = 0, enUso = 0; const tope = MEMORIA[this.nivel]; for (const t of this.T.values()) { suma += t.peso || 0; if (t.uso === ahora) enUso += t.peso || 0; }
    if (suma > tope || this.T.size > 24) for (const t of [...this.T.values()].filter(t => t.uso < ahora - 1500 && t.listo).sort((a, b) => a.uso - b.uso)) { if (suma <= tope * .8 && this.T.size <= 18) break; suma -= t.peso || 0; this.soltar(t); this.T.delete(t.id); }
    if (enUso > tope) this.recorte = Math.max(.4, this.recorte * .93); else if (enUso < tope * .6 && this.recorte < 1) this.recorte = Math.min(1, this.recorte * 1.004);
  }
  get sombras() { return this.nivel !== 'baja' && this.luz.sombra[3] > 0; }

  prerender(gl, m) {
    try {
      if (this.antes) this.antes(m); this.preparar(m); this.seg = this.corredor(m); if (!this.lista.length || !this.sombras) return;
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, f = this.nivel === 'alta' ? .6 : .4, w = Math.max(1, Math.round(W * f)), h = Math.max(1, Math.round(H * f));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tx);
      if (w !== this.fw || h !== this.fh) { this.fw = w; this.fh = h; gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tx, 0);
      gl.viewport(0, 0, w, h); gl.colorMask(true, true, true, true); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      const s = this.luz.sol, u = this.pS.u; gl.useProgram(this.pS.p);
      for (const l of this.lista) { this.vista(u, l); gl.uniform2f(u.uDir, -s[0] / s[2] / l.mq, s[1] / s[2] / l.mq); gl.bindVertexArray(l.t.vao); this.trozos(l, false, v => v[1] < this.lejos[1] * .88); }
      if (this.nivel === 'alta') this.dibujaArboles(true);
      gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    } catch (e) { this.fallo = this.fallo || e; console.error(e); }
  }
  /* tramo de ruta que viene, en píxeles del lienzo: los edificios que lo tapan se vuelven transparentes */
  corredor(m) {
    const c = this.camino; if (!c || c.length < 2 || this.nivel === 'baja') return null; const gl = this.gl, W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, n = Math.min(c.length - 1, this.nivel === 'alta' ? 6 : 4), a = new Float32Array(24), w = new Float32Array(12); let k = 0, q = null;
    for (let i = 0; i <= n; i++) { const p = apply(m, c[i][0], c[i][1], 0), r = p[3] > 1e-3 ? [(p[0] / p[3] * .5 + .5) * W, (p[1] / p[3] * .5 + .5) * H, 1 / p[3]] : null; if (q && r) { a.set([q[0], q[1], r[0], r[1]], k * 4); w.set([q[2], r[2]], k * 2); k++; } q = r; }
    return k ? { a, w, k, r: 8.5 * mercPerMeter(latOf(c[0][1])) * Math.hypot(m[0], m[4]) * W / 2 } : null;
  }
  vista(u, l) { const gl = this.gl; gl.uniformMatrix4fv(u.uM, false, l.M); gl.uniform2f(u.uEsc, l.mq, l.k); gl.uniform3f(u.uCam, l.cm[0], l.cm[1], l.cm[2]); gl.uniform2f(u.uLejos, this.lejos[0], this.lejos[1]); }
  ambiente(u) {
    const gl = this.gl, a = this.luz, v = (n, c) => gl.uniform3f(u[n], c[0], c[1], c[2]); v('uSol', a.sol); v('uSolC', a.solC); v('uCieloC', a.cieloC); v('uSueloC', a.sueloC); v('uNiebla', lin(a.niebla)); v('uHor', lin(a.horizonte)); v('uCen', lin(a.cenit)); v('uFarola', lin(a.farola)); gl.uniform1f(u.uNoche, a.noche);
    const q = this.veh; gl.uniform4f(u.uVeh, q ? q[0] : 0, q ? q[1] : 0, q ? q[2] : 0, q ? q[3] : 0);
    const g = this.seg; gl.uniform1f(u.uNSeg, g ? g.k : 0); if (g) { gl.uniform4fv(u['uSeg[0]'], g.a); gl.uniform2fv(u['uSegW[0]'], g.w); gl.uniform1f(u.uRad, g.r); }
  }
  /* dibuja los trozos visibles juntando los que van seguidos. que(trozo) → ¿toca ahora? */
  trozos(l, detalles, que) {
    const gl = this.gl, cerca = this.nivel === 'alta' ? .55 : .3, r = []; for (const v of l.vis) { const [i, d] = v; if (que && !que(v)) continue; const g = l.t.rangos[i], x = detalles && d < this.lejos[1] * cerca; if (g[1] + (x ? g[3] : 0)) r.push([g[0], g[1] + (x ? g[3] : 0)]); }
    r.sort((a, b) => a[0] - b[0]); for (let i = 0; i < r.length;) { let a = r[i][0], n = r[i][1]; i++; while (i < r.length && r[i][0] === a + n) { n += r[i][1]; i++; } gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, a * 4); }
  }
  dibujaArboles(sombra) {
    const gl = this.gl, u = this.pA.u, s = this.luz.sol; let hay = false; for (const l of this.lista) hay = hay || !!l.t.va; if (!hay) return; gl.useProgram(this.pA.p); if (!sombra) this.ambiente(u); else { gl.uniform4f(u.uVeh, 0, 0, 0, 0); gl.uniform1f(u.uNSeg, 0); }
    gl.uniform1f(u.uPlano, sombra ? 1 : 0); const cerca = this.nivel === 'alta' ? 380 : 200, tope = this.lejos[1] * (sombra ? .6 : .97);
    for (const l of this.lista) if (l.t.va) {
      this.vista(u, l); gl.uniform2f(u.uDir, -s[0] / s[2] / l.mq, s[1] / s[2] / l.mq); gl.bindVertexArray(l.t.va); gl.bindBuffer(gl.ARRAY_BUFFER, l.t.ba);
      for (let k = 0; k < 2; k++) for (const lejos of sombra ? [1] : [0, 1]) {
        /* trozos visibles de esta especie, con la malla de cerca o de lejos, juntando los que van seguidos */
        const r = l.vis.filter(v => v[1] < tope && (sombra || (v[1] < cerca ? 0 : 1) === lejos)).map(v => l.t.celArb[k][v[0]]).filter(c => c && c[1]).sort((a, b) => a[0] - b[0]), g = this.arb.rangos[k + lejos * 2];
        for (let i = 0; i < r.length;) { let [a, n] = r[i++]; while (i < r.length && r[i][0] === a + n) n += r[i++][1]; gl.vertexAttribPointer(5, 4, gl.SHORT, false, 8, a * 8); gl.drawElementsInstanced(gl.TRIANGLES, g[1], gl.UNSIGNED_SHORT, g[0] * 2, n); }
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
  render(gl, m) {
    if (!this.lista || !this.lista.length || this.fallo) return;
    try {
      gl.disable(gl.STENCIL_TEST);
      if (this.sombras) { // sombras sobre el suelo ya dibujado
        const c = this.luz.sombra, u = this.pC.u; gl.useProgram(this.pC.p); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tx); gl.uniform1i(u.uS, 0);
        gl.uniform2f(u.uPx, 1 / this.fw, 1 / this.fh); gl.uniform4f(u.uCol, c[0], c[1], c[2], c[3] * this.crece); gl.bindVertexArray(this.vacio); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CW);
      let w = this.veh ? this.veh[3] : 0; if (this.seg) for (let i = 0; i < this.seg.k * 2; i++) w = Math.max(w, 1 / this.seg.w[i]); // hasta aquí puede haber que abrir hueco
      for (const [pr, que] of w > 0 ? [[this.pE, v => v[2] < w], [this.p0, v => v[2] >= w]] : [[this.p0, null]]) {
        const u = pr.u; gl.useProgram(pr.p); this.ambiente(u); gl.uniform1f(u.uDet, this.nivel === 'baja' ? .75 : 1);
        for (const l of this.lista) if (!que || l.vis.some(que)) { this.vista(u, l); gl.bindVertexArray(l.t.vao); this.trozos(l, this.nivel !== 'baja', que); }
      }
      gl.disable(gl.CULL_FACE); if (this.nivel !== 'baja') this.dibujaArboles(false);
      gl.bindVertexArray(null); this.cuadros++;
    } catch (e) { this.fallo = e; console.error(e); }
  }
  /* ¿está todo lo visible construido? (para las capturas y las pruebas) */
  get lista100() { return this.enVuelo === 0 && this.cola.length === 0 && [...this.T.values()].every(t => t.listo && (!t.t0 || performance.now() - t.t0 > 700)); }
}
/* caja en unidades de tesela·4 y metros: null si queda fuera de la pantalla; si no, la distancia de su punto más cercano */
function visible(M, x0, y0, x1, y1, h) {
  let a = 0, b = 0, c = 0, d = 0, e = 0, m = Infinity; for (let i = 0; i < 8; i++) { const p = apply(M, i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? h : 0), w = p[3]; if (p[0] < -w) a++; if (p[0] > w) b++; if (p[1] < -w) c++; if (p[1] > w) d++; if (w <= 0) e++; if (w < m) m = w; }
  return a === 8 || b === 8 || c === 8 || d === 8 || e === 8 ? null : m;
}
