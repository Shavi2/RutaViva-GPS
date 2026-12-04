/* voz, pantalla activa y compartir (sin DOM salvo speechSynthesis y navigator) */
import { settings } from './estado.js';
export const Cap = window.Capacitor, P = (Cap && Cap.Plugins) || {};
export const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());

/* voz: cola para que las indicaciones no se pisen; urgente = corta lo que suena */
const voiceQ = []; let talking = false, talkT;
export function esVoices() { try { return speechSynthesis.getVoices().filter(v => v.lang && v.lang.toLowerCase().startsWith('es')); } catch { return []; } }
try { speechSynthesis.onvoiceschanged = () => {}; } catch {}
export function speak(text, urgent) {
  if (!settings.voice || !text) return;
  if (urgent) { voiceQ.length = 0; stopVoice(); }
  if (voiceQ.includes(text)) return;
  voiceQ.push(text); if (!talking) nextVoice();
}
export function stopVoice() { talking = false; try { P.TextToSpeech ? P.TextToSpeech.stop().catch(() => {}) : speechSynthesis.cancel(); } catch {} }
function nextVoice() {
  const text = voiceQ.shift(); if (!text) { talking = false; return; }
  talking = true; clearTimeout(talkT);
  const done = () => { clearTimeout(talkT); talking = false; setTimeout(nextVoice, 150); };
  talkT = setTimeout(done, 9000);
  if (P.TextToSpeech) { P.TextToSpeech.speak({ text, lang: 'es-ES', rate: settings.rate, pitch: 1, volume: 1 }).then(done, done); return; }
  try {
    const u = new SpeechSynthesisUtterance(text); u.lang = 'es-ES'; u.rate = settings.rate;
    const vs = esVoices(); const v = vs.find(v => v.name === settings.voiceName) || vs.find(v => v.lang === 'es-ES') || vs[0]; if (v) u.voice = v;
    u.onend = done; u.onerror = done; speechSynthesis.speak(u);
  } catch { done(); }
}
let wake = null;
export async function keepAwake(on) {
  try {
    if (P.KeepAwake) { on ? await P.KeepAwake.keepAwake() : await P.KeepAwake.allowSleep(); return; }
    if (on && navigator.wakeLock) wake = await navigator.wakeLock.request('screen');
    if (!on && wake) { wake.release(); wake = null; }
  } catch {}
}
/* toast: función de aviso de la interfaz (se pasa para no importar ui.js) */
export async function shareText(title, text, url, toast) {
  try {
    if (isNative && P.Share) { await P.Share.share({ title, text, url }); return; }
    if (navigator.share) { await navigator.share({ title, text, url }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + ' ' + url); toast('Copiado al portapapeles'); } catch { toast(url, 6000); }
}
