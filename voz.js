/* voz, pantalla activa y compartir (sin DOM salvo speechSynthesis y navigator) */
import { settings } from './estado.js';
export const Cap = window.Capacitor, P = (Cap && Cap.Plugins) || {};
export const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
/* plugin nativo de Capacitor por nombre (o null en web / si no está instalado) */
export const plugin = name => (Cap && Cap.Plugins && Cap.Plugins[name]) || (Cap && Cap.isPluginAvailable && Cap.isPluginAvailable(name) && Cap.registerPlugin ? Cap.registerPlugin(name) : null);

/* voz: cola para que las indicaciones no se pisen; urgente = corta lo que suena.
   Cada frase lleva un token: un aviso de fin tardío o repetido de una frase vieja se ignora */
const voiceQ = []; let talking = false, talkT, token = 0;
export function esVoices() { try { return speechSynthesis.getVoices().filter(v => v.lang && v.lang.toLowerCase().startsWith('es')); } catch { return []; } }
try { speechSynthesis.onvoiceschanged = () => {}; } catch {}
/* keep: aviso de seguridad (exceso de velocidad, límite, aviso de carretera) que una frase urgente no descarta: se dice justo después */
const keepSet = new Set(); let playing = null, playingKeep = false; // frase que suena y si era un aviso de seguridad
export function speak(text, urgent, keep) {
  if (!settings.voice || !text) return;
  if (keep) keepSet.add(text);
  if (urgent) {
    const kept = voiceQ.filter(t => keepSet.has(t));
    if (talking && playingKeep && playing !== text && !kept.includes(playing)) kept.unshift(playing); // el aviso cortado se repite una vez
    playingKeep = false; voiceQ.length = 0; stopVoice(); voiceQ.push(text, ...kept);
  }
  else { if (voiceQ.includes(text)) return; voiceQ.push(text); }
  if (!talking) nextVoice();
}
export function stopVoice() {
  token++; clearTimeout(talkT);
  if (!talking) return; // nada sonando: no hace falta cortar
  talking = false;
  try { const tts = plugin('TextToSpeech'); tts ? tts.stop().catch(() => {}) : speechSynthesis.cancel(); } catch {}
}
function nextVoice() {
  const text = voiceQ.shift(); if (!text) { talking = false; return; }
  playingKeep = keepSet.delete(text); playing = text;
  talking = true; clearTimeout(talkT);
  const my = ++token, rate = settings.rate || 1;
  const done = () => { if (my !== token) return; token++; clearTimeout(talkT); talking = false; setTimeout(() => { if (!talking) nextVoice(); }, 150); };
  talkT = setTimeout(done, Math.max(9000, 80 * text.length / rate));
  const tts = plugin('TextToSpeech');
  if (tts) { tts.speak({ text, lang: 'es-ES', rate, pitch: 1, volume: 1 }).then(done, done); return; }
  try {
    const u = new SpeechSynthesisUtterance(text); u.lang = 'es-ES'; u.rate = rate;
    const vs = esVoices(); const v = vs.find(v => v.name === settings.voiceName) || vs.find(v => v.lang === 'es-ES') || vs[0]; if (v) u.voice = v;
    u.onend = done; u.onerror = done; speechSynthesis.speak(u);
  } catch { done(); }
}
/* pantalla activa. El navegador suelta el bloqueo al ocultar la página: resumeAwake() lo vuelve a pedir */
let wake = null, wantAwake = false;
export async function keepAwake(on) {
  wantAwake = on;
  try {
    const ka = plugin('KeepAwake');
    if (ka) { on ? await ka.keepAwake() : await ka.allowSleep(); return; }
    if (on && navigator.wakeLock && !wake) {
      const w = wake = await navigator.wakeLock.request('screen');
      if (w.addEventListener) w.addEventListener('release', () => { if (wake === w) wake = null; });
    }
    if (!on && wake) { const w = wake; wake = null; w.release(); }
  } catch {}
}
/* gancho para visibilitychange (app.js): oculta → el bloqueo ya no vale; visible → se pide otra vez si hace falta */
export function resumeAwake(visible) {
  if (!visible) { wake = null; return; }
  if (wantAwake && !wake) keepAwake(true);
}
/* toast: función de aviso de la interfaz (se pasa para no importar ui.js) */
export async function shareText(title, text, url, toast) {
  try {
    const sh = plugin('Share');
    if (isNative && sh) { await sh.share({ title, text, url }); return; }
    if (navigator.share) { await navigator.share({ title, text, url }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + ' ' + url); toast('Copiado al portapapeles'); } catch { toast(url, 6000); }
}
