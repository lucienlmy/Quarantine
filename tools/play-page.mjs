// A stand-in for Patch's play page, for trying online play on this PC: it frames a game served by Patch's own game
// host run here (which only gives a game `window.patch` when it is framed), and answers what the game's page script
// asks the play page: who is playing (nobody is signed in here, so each browser is a guest), the room it was opened
// with (`?room=CODE`, as an invite link has), and an invite link for a room.
//   node tools/play-page.mjs [port 5553] [game host's port 8793]
// http://localhost:<port>/<site>/ frames the game http://<site>.games.localhost:<game host's port>/.
// The game host must let this page frame it: run it with FRAME_ANCESTORS=http://localhost:<port>.
// Then open http://localhost:<port>/<site>/ in two browsers (or two profiles); anything else in the query goes on to the game.
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 5553), host = Number(process.argv[3] ?? 8793);
const pageOf = (site) => `<!doctype html><meta charset="utf-8"><title>Play (stand-in)</title>
<style>html, body { margin: 0; height: 100%; background: #17243a; } iframe { display: block; width: 100%; height: 100%; border: 0; }</style>
<iframe id="game" allow="fullscreen; gamepad; autoplay; clipboard-write" allowfullscreen></iframe>
<script>
  const q = new URLSearchParams(location.search), room = (q.get('room') || '').toUpperCase() || null, game = new URL(${JSON.stringify(`http://${site}.games.localhost:${host}/`)});
  q.delete('room'); game.search = q.toString();
  const frame = document.getElementById('game');
  addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || !e.data) return;
    const say = (m) => frame.contentWindow.postMessage(m, game.origin);
    if (e.data.type === 'patch:hello' || e.data.type === 'patch:token' || e.data.type === 'patch:sign-in') say({ type: 'patch:player', player: null, launch: { room } });
    else if (e.data.type === 'patch:call') {
      if (e.data.call === 'rooms.invite') say({ type: 'patch:result', id: e.data.id, ok: true, value: { link: location.origin + location.pathname + '?room=' + e.data.args.code, copied: false } });
      else say({ type: 'patch:result', id: e.data.id, ok: false, error: { code: 'not_here', message: 'The stand-in play page cannot do that' } });
    }
  });
  frame.src = game.href;
  frame.addEventListener('load', () => frame.focus());
</script>`;
createServer((req, res) => {
  const site = /^\/([a-z0-9]{1,32})\//.exec(req.url ?? '')?.[1];
  if (!site) { res.writeHead(404).end('http://localhost:' + port + '/<site>/'); return; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(pageOf(site));
}).listen(port, '127.0.0.1', () => console.log(`stand-in play page on http://localhost:${port}/<site>/ framing the game host on ${host}`));
