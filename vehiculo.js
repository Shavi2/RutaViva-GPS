/* Tu vehículo en 3D: colores, dibujo con WebGL 2 (lo usan el mapa y el garaje) y vista previa giratoria. */
import { mul, invert, apply, translation, scaling, rotZ, perspective, lookAt, hex, mix, clamp, mercX, mercY, mercPerMeter } from './mate.js';
import { construirVehiculo } from './vehiculo-malla.js';
import { TIPOS } from './vehiculo-op.js';

const VS = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aM; layout(location=3) in vec2 aT;
uniform mat4 uMVP; uniform mat3 uR; out vec3 vP; out vec3 vN; out vec3 vL; out vec2 vT; flat out int vM;
void main(){ vL=aP; vP=uR*aP; vN=uR*aN; vT=aT; vM=int(aM+.5); gl_Position=uMVP*vec4(aP,1.); }`;
const FS = `#version 300 es
precision highp float; precision highp int;
in vec3 vP; in vec3 vN; in vec3 vL; in vec2 vT; flat in int vM; out vec4 o;
uniform vec3 uCam,uSol,uSolC,uCieloC,uSueloC,uHor,uCen,uPint,uTecho,uFranja,uLlanta; uniform vec4 uLuz; uniform float uNoche,uEst,uMet,uBri,uPas; uniform sampler2D uPlaca;
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
/* lo que refleja la carrocería: cielo, horizonte y suelo; en el garaje, además, paneles de luz de estudio */
vec3 entorno(vec3 d){
  float t=clamp(d.z,0.,1.); vec3 c=mix(uHor,uCen,pow(t,.55));
  c=mix(c,uSueloC*.55,smoothstep(.03,-.10,d.z));
  if(uEst>.5){ float a=smoothstep(.50,.60,d.z)*smoothstep(.985,.93,d.z)*smoothstep(.62,.50,abs(d.y))*.9; float b=smoothstep(.12,.20,d.z)*smoothstep(.44,.34,d.z)*smoothstep(.75,.88,abs(d.y)); c+=vec3(1.)*a*1.5+vec3(.95,.97,1.)*b*.75; }
  else if(uNoche>.5){ float f=smoothstep(.10,.16,d.z)*smoothstep(.34,.24,d.z)*(.5+.5*sin(atan(d.y,d.x)*9.)); c+=vec3(1.,.68,.36)*f*f*.55; }
  return c;
}
void main(){
  vec3 N=normalize(vN), V=normalize(uCam-vP); if(dot(N,V)<0.) N=-N;
  vec3 b=vec3(.03); float met=0., bri=.35, f0=.04, rug=.5; vec3 emi=vec3(0.); int m=vM;
  if(m==0||m==9||m==10||m==14){ b=m==9?uTecho:m==10?uFranja:uPint; met=uMet; bri=uBri; rug=mix(.62,.10,uBri); if(uMet>.0) b*=.90+.22*h31(floor(vL*260.)); }
  else if(m==1){ b=vec3(.012,.017,.022); bri=1.; f0=.09; rug=.04; }
  else if(m==2){ b=vec3(.030,.032,.036); bri=.30; rug=.45; }
  else if(m==3){ b=vec3(.80,.82,.85); met=1.; bri=1.; rug=.10; }
  else if(m==4){ b=vec3(.62,.66,.72); bri=1.; f0=.12; rug=.06; emi=vec3(1.,.97,.90)*uLuz.x*(1.6+uNoche*1.6); }
  else if(m==5){ b=vec3(.42,.008,.012); bri=.9; f0=.08; rug=.10; emi=vec3(1.,.05,.035)*(uLuz.x*.42+uLuz.y*1.9); }
  else if(m==6||m==7){ b=vec3(.78,.30,.03); bri=.8; rug=.12; emi=vec3(1.,.50,.06)*(m==6?uLuz.z:uLuz.w)*3.2; }
  else if(m==8){ b=pow(texture(uPlaca,vT).rgb,vec3(2.2)); bri=.25; emi=b*uNoche*.35; }
  else if(m==11){ b=vec3(.018); bri=.10; rug=.75; }
  else if(m==12){ b=uLlanta; met=.85; bri=.85; rug=.22; }
  else if(m==13){ b=vec3(.045,.052,.066); bri=.05; rug=.9; }
  else if(m==15){ b=vec3(.62,.38,.26); bri=.10; rug=.7; }
  else if(m==16){ b=vec3(.006); bri=.0; }
  else if(m==17){ b=vec3(.92); bri=.45; rug=.3; }
  else if(m==18){ b=vec3(.32,.33,.35); met=.9; bri=.6; rug=.35; }
  else if(m==19){ b=vec3(.05,.055,.065); bri=1.; f0=.10; rug=.05; emi=vec3(1.,.96,.88)*uLuz.x*.10; }
  float nl=max(dot(N,uSol),0.), nv=max(dot(N,V),.001), cielo=.5+.5*N.z;
  float ao=mix(.42,1.,smoothstep(0.,.55,vL.z)); // el suelo tapa la luz en los bajos
  vec3 amb=(mix(uSueloC,uCieloC,cielo)+uNoche*(vec3(.10,.115,.16)+vec3(.34,.29,.22)*max(N.z,0.)))*ao, dif=b*(1.-met*.72)*(amb+uSolC*nl); // de noche lo alumbran las farolas: tiene que verse bien
  vec3 R=reflect(-V,N), H=normalize(V+uSol); float F=f0+(1.-f0)*pow(1.-nv,5.), nh=max(dot(N,H),0.);
  vec3 E=entorno(normalize(mix(R,N,rug*.6))), Fm=mix(vec3(F),b*(.85+.15*F)+F*.25,met);
  float e=mix(8.,900.,(1.-rug)*(1.-rug)); vec3 spec=(E*ao+uSolC*pow(nh,e)*(e*.012)*step(.001,nl))*Fm*bri;
  vec3 c=dif+spec+emi+uNoche*(b*.55+vec3(.03,.045,.08))*pow(1.-nv,2.5)*ao; c=c/(1.+max(max(c.r,c.g),c.b)*.16); // comprime solo las altas luces
  o=vec4(pow(max(c,0.),vec3(1./2.2)),1.);
}`;
/* suelo bajo el vehículo: sombra de contacto y, de noche, la luz de los faros */
const VS2 = `#version 300 es
layout(location=0) in vec2 aQ; uniform mat4 uMVP; uniform vec4 uCaja; out vec2 vQ; void main(){ vQ=mix(uCaja.xy,uCaja.zw,aQ); gl_Position=uMVP*vec4(vQ,.012,1.); }`;
const FS2 = `#version 300 es
precision highp float; in vec2 vQ; out vec4 o; uniform vec4 uDim; uniform vec4 uSomb; uniform vec4 uFaro; uniform int uQue; uniform float uTri;
void main(){
  if(uQue==0){ vec2 v=vQ-uDim.zw,q=uDim.xy-abs(v); if(uTri>.5) q.y=uDim.y*clamp((uDim.x-v.x)/(2.*uDim.x),0.,1.)-abs(v.y); vec2 s=smoothstep(vec2(-.62),vec2(.34),q); float a=s.x*s.y; o=vec4(uSomb.rgb,1.)*(a*a*uSomb.a); }
  else { vec3 c=vec3(0.); for(int s=-1;s<=1;s+=2){ if(uFaro.y<.01&&s<0) continue; vec2 p=vQ-vec2(uFaro.x,uFaro.y*float(s)); float x=p.x; if(x<=0.) continue; float w=.35+x*.30, y=p.y/w; float a=exp(-y*y*1.5)*smoothstep(0.,1.6,x)*exp(-x*uFaro.w)*1.5; c+=vec3(1.,.93,.78)*a*.5; } c*=uFaro.z; o=vec4(c,max(c.r,max(c.g,c.b))*.55); } // casi aditivo
}`;

function programa(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('sombreador del vehículo: ' + gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('programa del vehículo: ' + gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}
const lin = c => c.map(x => Math.pow(x, 2.2));

/* matrícula dibujada en un lienzo 2D (fuente del sistema) */
function placa(texto) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 54; const g = c.getContext('2d'); if (!g) return c;
  g.fillStyle = '#f4f5f7'; g.fillRect(0, 0, 256, 54); g.fillStyle = '#1238a8'; g.fillRect(0, 0, 26, 54); g.fillStyle = '#ffd53d'; g.beginPath(); g.arc(13, 18, 6, 0, 7); g.lineWidth = 2; g.strokeStyle = '#ffd53d'; g.stroke();
  g.fillStyle = '#15181d'; g.font = '700 38px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(texto || ' ', 141, 29, 214); g.strokeStyle = '#15181d'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, 253, 51); return c;
}

/* dibuja vehículos en un contexto WebGL 2 dado. poner(op) cambia el modelo; pintar(...) lo dibuja. */
export class Pintor {
  constructor(gl) {
    this.gl = gl; this.a = programa(gl, VS, FS); this.b = programa(gl, VS2, FS2); this.q = gl.createVertexArray(); this.qb = gl.createBuffer();
    gl.bindVertexArray(this.q); gl.bindBuffer(gl.ARRAY_BUFFER, this.qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.tex = gl.createTexture(); this.clave = ''; this.txt = null;
  }
  poner(op) {
    const gl = this.gl, clave = [op.modelo, op.llanta, op.franjas, op.aleron, op.baca, op.techoSolar].join();
    this.op = op;
    if (clave !== this.clave) {
      this.clave = clave; const g = construirVehiculo(op); this.g = g; this.soltarMalla();
      this.vao = gl.createVertexArray(); this.bufs = []; gl.bindVertexArray(this.vao);
      [[g.pos, 3], [g.nor, 3], [g.mat, 1], [g.uv, 2]].forEach(([d, n], i) => { const b = gl.createBuffer(); this.bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0); });
      const e = gl.createBuffer(); this.bufs.push(e); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW); gl.bindVertexArray(null); this.n = g.idx.length;
    }
    if (op.matricula !== this.txt) {
      this.txt = op.matricula; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, placa(op.matricula)); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    }
  }
  /* mvp: matriz modelo→pantalla; giro: radianes antihorarios desde el eje x; cam: cámara en metros del modelo, con el vehículo en el origen */
  pintar({ mvp, giro = 0, cam, luz, luces = [0, 0, 0, 0], estudio = 0 }) {
    const gl = this.gl, { p, u } = this.a, op = this.op, c = Math.cos(giro), s = Math.sin(giro); if (!this.vao) return;
    gl.useProgram(p); gl.uniformMatrix4fv(u.uMVP, false, new Float32Array(mvp)); gl.uniformMatrix3fv(u.uR, false, new Float32Array([c, s, 0, -s, c, 0, 0, 0, 1]));
    const v3 = (n, v) => gl.uniform3f(u[n], v[0], v[1], v[2]), col = hex(op.color), k = op.techo ? hex(op.techo) : col, claro = col[0] * .3 + col[1] * .59 + col[2] * .11 > .62;
    v3('uCam', cam); v3('uSol', luz.sol); v3('uSolC', luz.solC); v3('uCieloC', luz.cieloC); v3('uSueloC', luz.sueloC); v3('uHor', lin(luz.horizonte)); v3('uCen', lin(luz.cenit));
    v3('uPint', lin(col)); v3('uTecho', lin(k)); v3('uFranja', lin(claro ? hex('#15181d') : hex('#f4f6f8'))); v3('uLlanta', lin(hex(op.llanta === 'multi' ? '#4b5058' : '#c4c9d0')));
    gl.uniform4f(u.uLuz, luces[0], luces[1], luces[2], luces[3]); gl.uniform1f(u.uNoche, luz.noche); gl.uniform1f(u.uEst, estudio);
    gl.uniform1f(u.uMet, op.acabado === 'metal' ? .55 : 0); gl.uniform1f(u.uBri, op.acabado === 'mate' ? .12 : 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(u.uPlaca, 0);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
  }
  /* sombra de contacto (que = 0) o luz de los faros en el suelo (que = 1), con mezcla y sin escribir profundidad */
  suelo(que, mvp, luz, fuerza = 1, despl = [0, 0]) {
    const gl = this.gl, { p, u } = this.b, g = this.g; if (!g || que && !g.luces) return;
    gl.useProgram(p); gl.uniformMatrix4fv(u.uMVP, false, new Float32Array(mvp)); gl.uniform1i(u.uQue, que);
    const a = g.largo / 2, b = g.ancho / 2;
    if (!que) { gl.uniform4f(u.uCaja, -a - 1.2, -b - 1.2, a + 1.2, b + 1.2); gl.uniform4f(u.uDim, a, b, despl[0], despl[1]); gl.uniform4f(u.uSomb, 0, .01, .03, fuerza); gl.uniform1f(u.uTri, this.op.modelo === 'flecha' ? 1 : 0); }
    else { const l = g.luces; gl.uniform4f(u.uCaja, l.x, -9, l.x + 26, 9); gl.uniform4f(u.uFaro, l.x, l.y, fuerza, .14); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.q); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null); gl.depthMask(true);
  }
  soltarMalla() { const gl = this.gl; if (this.vao) { gl.deleteVertexArray(this.vao); this.bufs.forEach(b => gl.deleteBuffer(b)); this.vao = null; } }
  soltar() { const gl = this.gl; this.soltarMalla(); gl.deleteVertexArray(this.q); gl.deleteBuffer(this.qb); gl.deleteTexture(this.tex); gl.deleteProgram(this.a.p); gl.deleteProgram(this.b.p); }
}

/* luz de estudio del garaje */
export const ESTUDIO = { noche: 0, sol: [.42, .50, .76], solC: [.95, .93, .90], cieloC: [.62, .66, .74], sueloC: [.30, .31, .34], horizonte: [.62, .66, .72], cenit: [.40, .45, .54] };

/* encuadre de tres cuartos: devuelve { mvp, cam } para un lienzo de proporción `asp` */
const GIRO = m => m === 'flecha' ? 2.62 : .72, ALTO = m => m === 'flecha' ? .72 : .28; // la flecha se ve mejor desde atrás y desde arriba
export function encuadre(g, asp, giro, alt = .30, zoom = 1) {
  const r = Math.max(g.largo * .5, g.alto * .9), fov = .46, d = (r * 1.12 + .35) / Math.tan(fov / 2) / Math.min(1.9, asp) * 1.32 / zoom + r * .4, z = g.alto * .44;
  const eye = [Math.cos(alt) * d, 0, z + Math.sin(alt) * d], V = lookAt(eye, [0, 0, z], [0, 0, 1]), P = perspective(fov, asp, .3, 90);
  return { mvp: mul(mul(P, V), rotZ(giro)), cam: eye, base: mul(P, V) };
}

/* Un único contexto WebGL para el escaparate y las miniaturas. Se crea una vez y no se suelta nunca: en Android los contextos van juntos, y soltar uno
   con WEBGL_lose_context (o pasar del máximo) se lleva también el del mapa. Lo dibujado se copia a lienzos 2D corrientes. */
let est = null;
export function contextoEstudio() {
  if (!est) {
    const c = document.createElement('canvas'), gl = c.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true }); if (!gl) return null;
    est = { c, gl, p: null }; c.addEventListener('webglcontextlost', e => { e.preventDefault(); est.p = null; }); // cuando el sistema lo devuelva, el siguiente dibujo rehace los programas
  }
  return est.gl;
}
/* dibuja un vehículo a w × h píxeles y devuelve el lienzo (vale hasta el siguiente dibujo); null si ahora mismo no hay tarjeta gráfica */
function retrato(op, w, h, giro, zoom, sombra) {
  const gl = contextoEstudio(); if (!gl || gl.isContextLost()) return null; if (!est.p) est.p = new Pintor(gl);
  const { c, p } = est; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } p.poner(op);
  gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const e = encuadre(p.g, w / h, giro, ALTO(op.modelo), zoom); p.suelo(0, e.mvp, ESTUDIO, sombra); p.pintar({ mvp: e.mvp, giro, cam: e.cam, luz: ESTUDIO, luces: [.35, 0, 0, 0], estudio: 1 });
  return gl.isContextLost() ? null : c;
}

/* escaparate del garaje, en un lienzo 2D: gira solo despacio y se puede arrastrar */
export class Garaje {
  constructor(lienzo, op) {
    if (!contextoEstudio()) throw new Error('sin WebGL 2');
    this.c = lienzo; this.g = lienzo.getContext('2d'); this.op = op; this.giro = GIRO(op.modelo); this.vivo = true; this.quieto = false; this.falta = false;
    let x0 = null; const fin = () => { x0 = null; };
    lienzo.addEventListener('pointerdown', e => { x0 = e.clientX; this.quieto = true; try { lienzo.setPointerCapture(e.pointerId); } catch { /* puntero ya soltado */ } });
    lienzo.addEventListener('pointermove', e => { if (x0 == null) return; this.giro += (e.clientX - x0) * .012; x0 = e.clientX; this.dibujar(); });
    for (const t of ['pointerup', 'pointercancel']) lienzo.addEventListener(t, fin);
    this.lento = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const paso = t => { if (!this.vivo) return; if (!lienzo.isConnected) { this.soltar(); return; } const gira = !this.quieto && !this.lento; if (gira) this.giro += (this.t ? Math.min(60, t - this.t) : 16) * .00022; if (gira || this.falta) this.dibujar(); this.t = t; requestAnimationFrame(paso); };
    this.dibujar(); requestAnimationFrame(paso);
  }
  poner(op) { if ((op.modelo === 'flecha') !== (this.op.modelo === 'flecha')) this.giro = GIRO(op.modelo); this.op = op; this.dibujar(); }
  /* sin tarjeta gráfica se queda lo último dibujado y se repite en cuanto vuelva */
  dibujar() {
    const { c, g } = this, k = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(1, Math.round(c.clientWidth * k)), h = Math.max(1, Math.round(c.clientHeight * k)), r = retrato(this.op, w, h, this.giro, 1, .55); this.falta = !r; if (!r) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else g.clearRect(0, 0, w, h); g.drawImage(r, 0, 0);
  }
  soltar() { this.vivo = false; }
}

/* miniaturas de todos los modelos con el color elegido: { modelo: dataURL }; vacío si ahora mismo no se puede dibujar */
export function miniaturas(op, w = 168, h = 104) {
  const out = {};
  for (const m of TIPOS) { const c = retrato(Object.assign({}, op, { modelo: m, baca: false, franjas: false }), w, h, GIRO(m), 1.12, .5); if (!c) return {}; out[m] = c.toDataURL('image/png'); }
  return out;
}

/* largo en pantalla (píxeles) de cada modelo a tamaño normal */
const LARGO = { compacto: 60, berlina: 66, suv: 64, deportivo: 65, furgoneta: 72, pickup: 74, moto: 52, bici: 48, peaton: 30, flecha: 50 };
const difRumbo = (a, b) => ((b - a) % 360 + 540) % 360 - 180;

/* capa del mapa con tu vehículo: se desliza entre un punto del GPS y el siguiente, con faros, frenos e intermitentes */
export class CapaVehiculo {
  constructor({ op, luz }) { this.id = 'rv-vehiculo'; this.type = 'custom'; this.renderingMode = '3d'; this.op = op; this.luz = luz; this.de = null; this.a = null; this.t0 = 0; this.dur = 0; this.inter = null; this.freno = 0; this.fallo = null; this.p = null; this.visible = true; this.nav = false; }
  onAdd(map, gl) { this.map = map; if (this.p && this.gl === gl && !this.perdido) return; this.gl = gl; this.perdido = false; try { this.p = new Pintor(gl); this.p.poner(this.op); } catch (e) { this.p = null; this.fallo = e; console.error(e); } }
  onRemove() { /* se conserva para volver a añadirla al cambiar de estilo */ }
  repinta() { if (this.map) this.map.triggerRepaint(); }
  poner(op) { this.op = op; if (this.p) try { this.p.poner(op); } catch (e) { this.fallo = e; console.error(e); } this.repinta(); }
  /* nueva posición: llega a ella en `ms` (0 = salta). rumbo null = conserva el anterior */
  mover({ lng, lat, rumbo, vel = 0 }, ms = 0) {
    const ya = this.pose(performance.now()), r = rumbo == null || isNaN(rumbo) ? (ya ? ya.rumbo : 0) : rumbo;
    if (this.a) { const dv = vel - this.a.vel; if (dv < -.9 || vel < .4 && this.nav) this.freno = 1; else if (dv > .3 || vel > 1) this.freno = 0; }
    const lejos = ya && (Math.abs(ya.lat - lat) > .002 || Math.abs(ya.lng - lng) > .003); // salto grande: sin animación
    this.de = ya && !lejos ? ya : { lng, lat, rumbo: r }; this.a = { lng, lat, rumbo: this.de.rumbo + difRumbo(this.de.rumbo, r), vel }; this.t0 = performance.now(); this.dur = lejos || !ya ? 0 : ms; this.repinta();
  }
  pose(t) {
    if (!this.a) return null; const k = this.dur ? clamp((t - this.t0) / this.dur, 0, 1) : 1, d = this.de, a = this.a, g = this.dur ? clamp((t - this.t0) / Math.min(this.dur, 600), 0, 1) : 1;
    return { lng: mix(d.lng, a.lng, k), lat: mix(d.lat, a.lat, k), rumbo: mix(d.rumbo, a.rumbo, g * g * (3 - 2 * g)), quieto: k >= 1 };
  }
  intermitente(lado) { if (this.inter !== lado) { this.inter = lado; this.ti = performance.now(); this.repinta(); } }
  /* matrices de este cuadro; devuelve [x, y, radio, distancia] en píxeles del lienzo para abrir la ventana entre edificios */
  calcular(m) {
    const t = performance.now(), q = this.pose(t); this.f = null; if (!q || !this.p || !this.p.g || !this.visible) return null;
    const map = this.map, z = map.getZoom(), g = this.p.g, mpp = Math.cos(q.lat * Math.PI / 180) * 40075016.686 / (512 * 2 ** z), px = (LARGO[this.op.modelo] || 60) * (this.op.tam || 1) * mix(.78, 1, clamp((z - 12) / 3, 0, 1)), k = Math.max(1, px * mpp / g.largo), pm = mercPerMeter(q.lat);
    const giro = Math.PI / 2 - q.rumbo * Math.PI / 180, x = mercX(q.lng), y = mercY(q.lat), W = mul(translation(x, y, 0), scaling(pm * k, -pm * k, pm * k)), base = mul(m, W), mvp = mul(base, rotZ(giro)), inv = invert(m); if (!inv) return null;
    const c = apply(inv, 0, 0, 1, 0).map((v, i) => v - inv[12 + i]), cam = [(c[0] / c[3] - x) / (pm * k), -(c[1] / c[3] - y) / (pm * k), c[2] / c[3] / (pm * k)], p = apply(base, 0, 0, g.alto * .45), gl = this.gl, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; if (p[3] <= 0) return null;
    const dpr = w / Math.max(1, map.getContainer().clientWidth); this.f = { mvp, base, giro, cam, quieto: q.quieto, t };
    return [(p[0] / p[3] * .5 + .5) * w, (p[1] / p[3] * .5 + .5) * h, Math.max(38, px * 1.05) * dpr, p[3] * .997];
  }
  /* luz de los faros en el suelo. Va en su propia capa, debajo de los nombres y las señales, para no lavarles el color */
  faros(gl, m) {
    if (!this.p || this.fallo || !this.luz.noche) return; if (!this.f) this.calcular(m); const haz = .85 * clamp((this.map.getZoom() - 14) / 1.8, 0, 1); if (!this.f || haz < .02) return; // de lejos el haz taparía medio mapa
    gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); this.p.suelo(1, this.f.mvp, this.luz, haz);
  }
  render(gl, m) {
    if (!this.p || this.fallo) return; if (!this.f) this.calcular(m); const f = this.f; this.f = null; if (!f) return;
    try {
      const L = this.luz, noche = L.noche, on = this.inter && (f.t - this.ti) % 760 < 400 ? 1 : 0, ambos = this.inter === 'ambos', luces = [noche ? 1 : .30, this.freno, on * (this.inter === 'izq' || ambos ? 1 : 0), on * (this.inter === 'der' || ambos ? 1 : 0)];
      const s = L.sol, k = .9; // la sombra se desplaza un poco en contra del sol (en el sistema del vehículo)
      const sx = -s[0] / s[2] * k, sy = -s[1] / s[2] * k, c = Math.cos(-f.giro), n = Math.sin(-f.giro), h = this.p.g.alto * .28, d = [(sx * c - sy * n) * h, (sx * n + sy * c) * h];
      gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      this.p.suelo(0, f.mvp, L, noche ? .75 : .55, d);
      gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); this.p.pintar({ mvp: f.mvp, giro: f.giro, cam: f.cam, luz: L, luces });
      if (!f.quieto) this.repinta(); else if (this.inter) { clearTimeout(this.tp); this.tp = setTimeout(() => this.repinta(), 60); }
    } catch (e) { this.fallo = e; console.error(e); }
  }
}
