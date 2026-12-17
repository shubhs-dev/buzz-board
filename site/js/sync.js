// Realtime: AppSync Events over WebSocket when config.js has a key, otherwise BroadcastChannel between tabs
// (local test mode). Both sides only see send() and close(); messages arrive through onMsg, and onStatus gets one
// of the keys of STATUS.
import { uid, b64url } from './util.js';

export const STATUS = {
  local: 'Local test mode',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
  live: 'Live',
  error: 'Connection problem',
};

export function connect(room, onMsg, onStatus) {
  const cfg = window.QUIZ_CONFIG;
  if (!cfg || !cfg.apiKey || !cfg.realtimeDomain || !cfg.httpDomain) {
    const bc = new BroadcastChannel('buzz-board-' + room);
    bc.onmessage = (e) => onMsg(e.data);
    setTimeout(() => onStatus('local'), 0);
    return {
      send: (m) => {
        bc.postMessage(m);
        return true;
      },
      close: () => bc.close(),
    };
  }

  const channel = '/' + (cfg.namespace || 'quiz') + '/' + room;
  const auth = { host: cfg.httpDomain, 'x-api-key': cfg.apiKey };
  let ws = null,
    ready = false,
    closed = false,
    retry = 0,
    kaTimer = 0,
    kaMs = 300000,
    queue = [];
  // AppSync sends keep-alives; if one is overdue, drop the socket and reconnect.
  const bumpKa = (ms) => {
    if (ms) kaMs = ms;
    clearTimeout(kaTimer);
    kaTimer = setTimeout(() => {
      try {
        ws.close();
      } catch {}
    }, kaMs + 15000);
  };

  function open() {
    ready = false;
    onStatus(retry ? 'reconnecting' : 'connecting');
    try {
      ws = new WebSocket('wss://' + cfg.realtimeDomain + '/event/realtime', [
        'aws-appsync-event-ws',
        'header-' + b64url(auth),
      ]);
    } catch {
      onStatus('error');
      return setTimeout(open, 3000);
    }
    ws.onopen = () => ws.send(JSON.stringify({ type: 'connection_init' }));
    ws.onmessage = (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.type === 'connection_ack') {
        retry = 0;
        bumpKa(m.connectionTimeoutMs);
        ws.send(JSON.stringify({ type: 'subscribe', id: uid(), channel, authorization: auth }));
      } else if (m.type === 'subscribe_success') {
        ready = true;
        onStatus('live');
        const q = queue;
        queue = [];
        q.forEach(send);
      } else if (m.type === 'ka') bumpKa();
      else if (m.type === 'data') {
        for (const e of Array.isArray(m.event) ? m.event : [m.event]) {
          try {
            let o = typeof e === 'string' ? JSON.parse(e) : e;
            if (typeof o === 'string') o = JSON.parse(o);
            onMsg(o);
          } catch {}
        }
      } else if (/error/.test(m.type || '')) {
        console.warn('AppSync', m);
        if (m.type !== 'publish_error') onStatus('error');
      }
    };
    ws.onclose = () => {
      ready = false;
      clearTimeout(kaTimer);
      if (closed) return;
      onStatus('reconnecting');
      setTimeout(open, Math.min(10000, 600 * 2 ** retry++));
    };
  }

  function send(obj) {
    // A buzz is only worth anything right now, so it is never held for later.
    if (!ready || !ws || ws.readyState !== 1) {
      if (obj.k === 'buzz') return false;
      queue.push(obj);
      if (queue.length > 20) queue.shift();
      return false;
    }
    ws.send(
      JSON.stringify({ type: 'publish', id: uid(), channel, events: [JSON.stringify(obj)], authorization: auth }),
    );
    return true;
  }

  open();
  return {
    send,
    close: () => {
      closed = true;
      try {
        ws.close();
      } catch {}
    },
  };
}
