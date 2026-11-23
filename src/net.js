// Playing with other people, on Patch. Patch's rooms bring players together (by an invite link, or a quick match of
// whoever else is looking) and pass their messages on. This file is only that: who is in the room, what the room
// agrees on, and messages out and in. It knows nothing of the game (coop.js does).
//
// What a room agrees on is its data, which the host sets and everyone who comes is given:
//   { v, stage: 'lobby' or 'play', n: which run this is (it goes up each time one is begun), quick }
//
// Everything else is said in one kind of message, at most twenty a second from each page (a room takes thirty):
//   { p: where this page's player is and what they are doing,
//     e: [what has happened since the last one: shots, doors, going down ...],
//     s: how the creatures stand (only the host says it, every other time) }
// and now and then a message to one page alone ({ c: ... }: what someone who has just come needs to be told).
//
// `window.patch` is only there when the game is played on Patch (or at a test link, or in tools/rig.mjs here):
// anywhere else there is nobody to play with, and none of this does anything.
const MOST = 4; // players in a room
const SLOT = 0.05; // seconds between one message and the next

export function createNet({ onChange = () => {}, onStage = () => {}, onMessage = () => {}, onPrivate = () => {}, onJoin = () => {}, onLeave = () => {}, onHost = () => {} } = {}) {
  const patch = globalThis.patch?.rooms ? globalThis.patch : null;
  // what the page is told of it: off (no Patch), idle, joining, lobby, play
  const state = { phase: patch ? 'idle' : 'off', code: null, why: null, host: false, quick: false, n: 0, players: [], me: null, hostName: '' };
  let room = null, data = null, mode = null, auto = null, key;
  let queue = [], due = 0, said = 0;

  const now = () => performance.now() / 1000;
  const others = () => (room ? room.players.filter((p) => p.id !== room.me.id) : []);
  const first = () => ({ v: 1, stage: 'lobby', n: 0, quick: mode === 'quick' });
  function tell() {
    if (!room) {
      Object.assign(state, { phase: patch ? 'idle' : 'off', code: null, host: false, players: [], me: null, hostName: '' });
      onChange(state);
      return;
    }
    const d = data ?? first();
    Object.assign(state, {
      phase: d.stage === 'play' ? 'play' : 'lobby', code: room.code, host: room.isHost, quick: Boolean(d.quick), n: d.n ?? 0, me: room.me.id,
      // (in the order they came: the first of them is unit 1)
      players: room.players.map((p, i) => ({ id: p.id, name: p.name || `GUEST ${i + 1}`, host: p.id === room.host, me: p.id === room.me.id })),
      hostName: room.players.find((p) => p.id === room.host)?.name ?? '',
    });
    onChange(state);
  }
  function set(next) {
    data = { v: 1, ...data, ...next };
    try { room.setData(data); } catch { /* (not the host's to say any more: whoever is will) */ }
    took(data);
  }
  function took(d) {
    data = d;
    const stage = d?.stage === 'play' ? 'play' : 'lobby', k = `${stage}:${d?.n ?? 0}`;
    tell();
    if (k !== key) {
      key = k;
      onStage(stage, { n: d?.n ?? 0, host: room.isHost });
    }
    clearTimeout(auto);
    auto = null;
    // (strangers brought together need nobody to say go: it begins a few seconds after the second of them comes)
    if (room.isHost && d?.quick && stage === 'lobby' && room.players.length > 1) auto = setTimeout(() => { if (room?.isHost && data?.stage !== 'play') api.start(); }, 5000);
  }
  function end(why) {
    const r = room;
    room = null; data = null; key = undefined; queue = [];
    clearTimeout(auto);
    try { r?.leave(); } catch { /* gone already */ }
    state.why = why ?? null;
    tell();
    onStage('none', {});
  }
  function enter(joined, how) {
    room = joined; mode = how; key = undefined; state.why = null; queue = [];
    room.on('message', (m, from) => {
      if (!m || typeof m !== 'object' || !room) return;
      if (m.c !== undefined) onPrivate(m.c, from);
      else onMessage(m, from, from === room.host);
    });
    room.on('data', (d) => took(d));
    room.on('join', (p) => { if (room.isHost) set(data ?? first()); else tell(); onJoin(p.id); });
    room.on('leave', (p) => { if (room.isHost) set(data ?? first()); else tell(); onLeave(p.id); });
    room.on('host', () => {
      // (the page that was running it has gone, or been put away: if it is this one's now, this one carries on)
      if (room.isHost) set(data ?? first()); else tell();
      onHost(room.isHost);
    });
    room.on('close', (why) => { if (room === joined) end(why?.code === 'left' ? null : 'lost'); });
    room.on('error', (e) => { state.errors = (state.errors ?? 0) + 1; state.lastError = e?.code ?? String(e); });
    if (room.isHost) set(room.data ?? first());
    else if (room.data) took(room.data);
    else tell();
  }
  const attempt = async (how, make) => {
    if (!patch || room) return;
    state.phase = 'joining';
    state.why = null;
    onChange(state);
    try { enter(await make(), how); } catch (e) {
      state.phase = 'idle';
      state.why = e?.code ?? 'failed';
      onChange(state);
    }
  };

  const api = {
    state,
    get available() { return Boolean(patch); },
    get room() { return room; },
    get isHost() { return Boolean(room?.isHost); },
    get me() { return room?.me.id ?? null; },
    get hostId() { return room?.host ?? null; },
    /** The room an invite link opened the game with, if any. */
    async launched() { try { return patch ? (await patch.getLaunch()).room : null; } catch { return null; } },
    /** A room of your own, for friends to be sent the link to. */
    friend: () => attempt('friend', () => patch.rooms.create({ max: MOST })),
    /** Whoever else is looking for a game, or a room to wait in until someone is. */
    quick: () => attempt('quick', () => patch.rooms.quickMatch({ max: MOST })),
    join: (code) => attempt('friend', () => patch.rooms.join(code)),
    /** The link to send a friend (Patch copies it, where it can): { link, copied }. */
    invite: async () => { try { return room ? await room.invite() : null; } catch { return null; } },
    leave: () => end(null),
    /** A run begins (the host's to say): everyone in the room is in it. */
    start() { if (room?.isHost) set({ ...(data ?? first()), stage: 'play', n: (data?.n ?? 0) + 1 }); },
    /** Back to the room (the host's to say). */
    toLobby() { if (room?.isHost) set({ ...(data ?? first()), stage: 'lobby' }); },

    /** Something that has happened, to be told to everyone else with the next message. */
    event(e) { if (room) queue.push(e); },
    /**
     * Once a frame. When a message is due it is made by `make(events)` (which gives what else goes in it: p, and s
     * from the host) and sent to everyone else. Nothing is sent to an empty room.
     */
    frame(make) {
      if (!room) return;
      const t = now();
      if (t < due) return;
      due = Math.max(t, due + SLOT);
      if (due < t - 0.2) due = t + SLOT;
      if (!others().length) { queue = []; return; }
      const m = make(), events = queue;
      queue = [];
      if (events.length) m.e = events;
      // (too big or too fast: where things are, the next one says again; what has happened is kept for it)
      try { room.send(m); said++; } catch { queue = events.concat(queue); }
    },
    /** To one page alone (what someone who has just come needs to be told). */
    tellOne(id, c) { try { room?.send({ c }, { to: id }); } catch { /* (gone already) */ } },
    get said() { return said; },
  };
  return api;
}
