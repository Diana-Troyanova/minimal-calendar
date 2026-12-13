window.PulseBackground = (() => {
  'use strict';
  const TOKEN_KEY = 'pulse_push_device_token_v1';
  const CONNECTED_KEY = 'pulse_push_connected_v1';
  let registration, subscription, enabled = false, callback, getEvents, getHidden, timer;
  const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
  const notify = detail => callback?.({ enabled, supported: supported(), ...detail });
  function token() {
    let value = localStorage.getItem(TOKEN_KEY);
    if (!value) {
      value = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(TOKEN_KEY, value);
    }
    return value;
  }
  async function request(route, options = {}) {
    if (!window.PULSE_API_BASE) throw new Error('Сервер уведомлений ещё не подключён');
    const response = await fetch(`${window.PULSE_API_BASE}${route}`, {
      ...options, signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}`, ...options.headers },
    });
    if (!response.ok) throw new Error((await response.json()).error || `Ошибка сервера ${response.status}`);
    return response.json();
  }
  async function sync() {
    if (!enabled || !subscription) return;
    try {
      await request('/api/device', { method: 'PUT', body: JSON.stringify({ subscription: subscription.toJSON(), events: getEvents(), hidden: getHidden(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }) });
      localStorage.setItem(CONNECTED_KEY, 'true');
      notify({});
    } catch (error) { notify({ error: `Не удалось обновить напоминания на сервере: ${error.message}` }); throw error; }
  }
  async function init(options) {
    callback = options.onStatus; getEvents = options.getEvents; getHidden = options.getHidden;
    if (!supported()) { notify({}); return; }
    try {
      registration = await navigator.serviceWorker.register('./sw.js');
      await navigator.serviceWorker.ready;
      subscription = await registration.pushManager.getSubscription();
      enabled = !!subscription && localStorage.getItem(CONNECTED_KEY) === 'true';
      notify({});
      if (enabled) await sync();
    } catch (error) { notify({ error: error.message }); }
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data?.type === 'refresh-feed') options.onRefresh();
    });
  }
  async function enable() {
    if (!supported()) throw new Error('Нужен браузер с поддержкой Web Push. На iPhone установите календарь на экран «Домой».');
    // Permission must be requested directly from the user's click, before a network roundtrip.
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Разрешите уведомления для календаря в настройках браузера');
    registration ||= await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    const { publicKey } = await request('/api/config');
    const padded = publicKey.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(padded + '='.repeat((4 - padded.length % 4) % 4)), char => char.charCodeAt(0));
    subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    enabled = true;
    try { await sync(); } catch (error) { enabled = false; notify({ error: error.message }); throw error; }
    notify({});
    await request('/api/test', { method: 'POST' });
  }
  async function disable() {
    await request('/api/device', { method: 'DELETE' });
    await subscription?.unsubscribe();
    subscription = null; enabled = false;
    localStorage.removeItem(CONNECTED_KEY); notify({});
  }
  return {
    init, enable, disable, isEnabled: () => enabled,
    test: () => request('/api/test', { method: 'POST' }),
    scheduleSync() { clearTimeout(timer); timer = setTimeout(() => sync().catch(() => {}), 800); },
  };
})();
