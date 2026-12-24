// TEMPORAL: quita piezas de los gráficos nuevos para saber cuál cierra un Android con un simulador gráfico antiguo
const fs = require('fs'), [, , que, dir] = process.argv, cambia = (f, a, b) => { const p = `${dir}/${f}`, w = fs.readFileSync(p, 'utf8'); if (w.split(a).length !== 2) throw new Error(f + ': ' + a); fs.writeFileSync(p, w.replace(a, () => b)); };
const sinCiudad = () => cambia('escena.js', "if (!hay('rv-ciudad')) m.addLayer(ciudad, encima());", ';'), sinCoche = () => cambia('escena.js', 'if (!coche.fallo) {', 'if (0) {');
const fs1 = c => cambia('ciudad.js', 'const FS = COMUN + LUZ + `', 'const FS = COMUN + LUZ + `' + c + '`; const FS_ = `');
const ENT = '\nin vec3 vP; in vec2 vUV; flat in vec2 vH; flat in vec3 vN; flat in vec4 vC; flat in ivec2 vT; out vec4 o; uniform float uDet;\nvoid main(){\n';
({ 'sin-ciudad': sinCiudad, 'sin-coche': sinCoche, 'sin-nada': () => { sinCiudad(); sinCoche(); },
  'fachada-simple': () => fs1(ENT + '  ventana();\n  vec3 N=normalize(vN); o=vec4(sqrt(vC.rgb*(uCieloC+uSolC*max(dot(N,uSol),0.))),1.); }'),
  'fachada-lisa': () => fs1(ENT + '  o=vec4(sqrt(vC.rgb),1.); }'),
  'sin-bucle': () => { const p = `${dir}/ciudad.js`, w = fs.readFileSync(p, 'utf8'), i = w.indexOf('  if(uNSeg>0.) for('), j = w.indexOf('\n', i); if (i < 0) throw new Error('bucle'); fs.writeFileSync(p, w.slice(0, i) + w.slice(j + 1)); },
  'sin-descarte': () => cambia('ciudad.js', '+.5)/16.) discard;', '+.5)/16.) a=0.;'),
  'sin-hueco': () => cambia('ciudad.js', '  ventana();\n  vec3 N=normalize(vN),V=uCam-vP;', '  vec3 N=normalize(vN),V=uCam-vP;') }[que])();
console.log('variante ' + que);
