// One identity per tab, so you can play several people in several tabs.
// Storage can be blocked, so every call is allowed to fail quietly.
export const store = {
  get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* blocked */ } },
  del(k) { try { sessionStorage.removeItem(k); } catch { /* blocked */ } },
};
