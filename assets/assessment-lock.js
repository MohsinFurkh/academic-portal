/* Gate the companion in this portal's browser profile. No identities, answers,
   attempt metadata or authentication APIs are read. The assessment only reports
   whether a work screen is visible. Different origins cannot share this signal. */
(() => {
  "use strict";
  const script = document.currentScript;
  const scope = new URL("../", script.src).pathname;
  const key = "portal-study:assessment:" + scope;
  const mode = script.dataset.assessment;
  let locks, channel;
  try { locks = navigator.locks; } catch {}
  try { channel = new BroadcastChannel(key); } catch {}
  // Where Web Locks are unavailable, expire anonymous, per-tab leases after
  // crashes. A shared Web Lock lasts until the work view or its tab closes.
  if (mode) {
    const ids = {exam:["readyView","examView","rescueView"],assignment:["workView"],viva:[]}[mode];
    if (!ids) return;
    const screens = ids.map(id => document.getElementById(id)).filter(Boolean);
    const lease = key + ":" + Math.random().toString(36).slice(2);
    let active = false, release, timer, away = false;
    function renew() {
      try { localStorage.setItem(lease, String(Date.now() + 180000)); } catch {}
    }
    function notify() { channel?.postMessage("check"); }
    function change() {
      const on = !away && (mode === "viva" || screens.some(el => !el.classList.contains("hidden")));
      if (active === on) return;
      active = on;
      if (on && locks?.query) {
        const untilClosed = new Promise(resolve => { release = resolve; });
        locks.request(key, {mode:"shared"}, () => {
          notify();
          return untilClosed;
        }).then(notify, () => { if (active) fallback(); });
      } else if (on) fallback();
      else {
        release?.();
        if (timer) {
          clearInterval(timer);
          timer = null;
          try { localStorage.removeItem(lease); } catch {}
        }
        notify();
      }
    }
    function fallback() {
      renew();
      timer = setInterval(renew, 45000);
      notify();
    }
    for (const el of screens) new MutationObserver(change).observe(el,{attributes:true,attributeFilter:["class"]});
    window.addEventListener("pagehide", () => { away = true; change(); });
    window.addEventListener("pageshow", () => { away = false; change(); });
    change();
    return;
  }

  async function blocked() {
    try {
      if (locks?.query) {
        const state = await locks.query();
        if ([...state.held,...state.pending].some(lock => lock.name === key)) return true;
      }
      for (let i = 0; i < localStorage.length; i++) {
        const name = localStorage.key(i);
        if (name?.startsWith(key + ":") && Number(localStorage.getItem(name)) > Date.now()) return true;
      }
      return false;
    } catch { return true; }
  }
  window.portalAssessment = {
    blocked,
    watch(refresh) {
      channel?.addEventListener("message", refresh);
      window.addEventListener("storage", e => { if (!e.key || e.key.startsWith(key)) refresh(); });
      window.addEventListener("pageshow", refresh);
      document.addEventListener("visibilitychange", refresh);
      // Also detect abruptly closed tabs and browsers without broadcast events.
      setInterval(refresh, 2000);
      refresh();
    }
  };
})();
