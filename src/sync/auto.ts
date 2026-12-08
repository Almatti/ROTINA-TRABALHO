// Sincronização automática: ao abrir, a cada 30 s, ao voltar a internet, ao voltar para
// a janela e alguns segundos depois de cada alteração local.
import { getSyncStatus, refreshStatus, syncNow } from './engine';
import { onLocalChange } from './tracking';
import { supabaseRemote } from './supabase';

let started = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function soon(ms = 3000) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    run();
  }, ms);
}
function run() {
  if (!getSyncStatus().connected) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  void syncNow(supabaseRemote);
}

export async function startAutoSync() {
  if (started) return;
  started = true;
  await refreshStatus();
  run();
  setInterval(run, 30_000);
  window.addEventListener('online', () => soon(500));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') soon(500);
  });
  onLocalChange(() => soon());
}
