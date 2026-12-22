// BL PROJECT IDLE · PvP ao vivo com convite, v775 (Mickey: "eu quero jogar contra meu amigo, aí ele aceita o pedido lá na conta dele")
// Convite: funções duelo_* no Supabase (migration 011). Partida: canal Realtime "duelo:<id>".
// Quem desafia (anfitrião, "h") simula a partida de verdade; quem aceita (convidado, "g") recebe o estado 12× por segundo e desenha espelhado,
// para cada um ver o próprio time atacando para a direita. As regras são as mesmas para os dois times. Sem prêmio.
(function () {
  "use strict";
  const BL = window.BL, G = BL.Game, C = BL.CONFIG, W = 1079, HZ = 12, DELAY = 170, now = () => performance.now();
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const toast = (t, c) => BL.UI && BL.UI.toast(t, c);
  const r1 = (v) => Math.round((v || 0) * 10) / 10, r3 = (v) => Math.round((v || 0) * 1000) / 1000;
  const L = { wait: null, inv: null, S: null }; // wait = desafio que mandei; inv = convite na tela; S = sessão da partida
  const me = () => (G.state && !G.demo && BL.Online && BL.Online.on && BL.Online.user()) || null;
  // tudo que chega do outro jogador passa por aqui: texto sem marcação e curto
  function clean(v, d = 0) { if (d > 8) return null; if (typeof v === "string") return v.replace(/[<>"&`]/g, "").slice(0, 160); if (typeof v === "number") return Number.isFinite(v) ? v : 0;
    if (Array.isArray(v)) return v.slice(0, 200).map((x) => clean(x, d + 1)); if (v && typeof v === "object") { const o = {}; Object.keys(v).slice(0, 80).forEach((k) => { if (k !== "__proto__") o[k] = clean(v[k], d + 1); }); return o; } return v; }

  // ---------- canal (Supabase Realtime, protocolo Phoenix) ----------
  function wire(id, onMsg, onDead) {
    const topic = "realtime:duelo:" + id; let ws = null, ref = 1, ok = false, hb = 0, tries = 0, shut = false;
    const put = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
    async function open() { if (shut) return; const tk = await BL.Online.token().catch(() => null); if (shut) return;
      const u = `${C.ONLINE.url.replace(/^http/, "ws")}/realtime/v1/websocket?vsn=1.0.0&apikey=${C.ONLINE.key}`; ok = false;
      try { ws = new WebSocket(u); } catch (e) { return retry(); }
      ws.onopen = () => { ref++; put({ topic, event: "phx_join", ref: "1", join_ref: "1", payload: { config: { broadcast: { ack: false, self: false }, presence: { key: "" }, postgres_changes: [], private: false }, access_token: tk } }); clearInterval(hb); hb = setInterval(() => put({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(++ref) }), 25000); };
      ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m.topic !== topic) return;
        if (m.event === "phx_reply" && m.ref === "1" && m.payload && m.payload.status === "ok") { ok = true; tries = 0; } else if (m.event === "broadcast" && m.payload) onMsg(m.payload.event, m.payload.payload); };
      ws.onclose = () => { clearInterval(hb); ok = false; retry(); }; ws.onerror = () => {}; }
    function retry() { if (shut) return; if (++tries > 6) return onDead(); setTimeout(open, 700 * tries); }
    open();
    return { send(event, payload) { if (ok) put({ topic, event: "broadcast", ref: String(++ref), join_ref: "1", payload: { type: "broadcast", event, payload } }); return ok; },
      close() { shut = true; clearInterval(hb); if (ws) { ws.onclose = null; try { ws.close(); } catch (e) { /* já fechou */ } } } };
  }
  // relógio que não para com a aba escondida (o navegador congela o desenho, mas não um Worker)
  function ticker(fn, ms) { try { const u = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: "text/javascript" })), w = new Worker(u); w.onmessage = fn; URL.revokeObjectURL(u); return () => w.terminate(); } catch (e) { const t = setInterval(fn, ms); return () => clearInterval(t); } }

  // ---------- os dois times ----------
  function mySide(size) { const old = G.pvpFight; G.pvpFight = { live: "x", size }; // com o tamanho do desafio, não o do mapa em que estou
    try { const t = G.activePlayers(); return { team: JSON.parse(JSON.stringify(t.slice(0, size))), tac: G.tactic().id, atk: G.myAtk(), sk: G.teamSkills(), cf: G.coachFx(), mf: G.mgrFx(), lv: G.state.account.level, name: String((G.mkName ? G.mkName() : G.teamName()) || "Treinador").slice(0, 24) }; }
    finally { G.pvpFight = old; } }
  function theirSide(d, size) { d = clean(d) || {}; const num = (v, a, b, z) => (Number.isFinite(+v) ? Math.max(a, Math.min(b, +v)) : z), fx = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
    const team = (Array.isArray(d.team) ? d.team : []).filter((p) => p && BL.CHAR_BY_ID[p.charId] && p.stats).slice(0, size).map((p, i) => { const ch = BL.CHAR_BY_ID[p.charId], it = {}, ev = {}, st = {};
      Object.entries(fx(p.items)).forEach(([k, id]) => { it[k] = id && BL.ITEM_BY_ID[id] ? id : null; });
      C.STATS.forEach((k) => { st[k] = Math.round(num(p.stats[k], 1, C.STAT_MAX, 1)); const e = num(fx(p.ev)[k], 0, C.EV_MAX_STAT, 0); if (e) ev[k] = e; });
      return { uid: "pv" + String(p.uid || i), temp: true, charId: p.charId, name: ch.name, short: ch.short, initials: ch.initials, position: ch.position && C.LINEUP_POS.includes(p.position) ? p.position : ch.position, rarity: C.RARITIES.some((r) => r.id === p.rarity) ? p.rarity : "comum", shiny: !!p.shiny, stats: st, ev, nature: p.nature, level: Math.round(num(p.level, 1, C.PLAYER_MAX_LEVEL, 1)), xp: 0, items: { chuteira: null, caneleira: null, camisa: null, ...it }, skills: [] }; });
    if (team.length < size) return null; const T = C.TACTICS[size] || C.TACTICS[1];
    return { team, tac: T.some((t) => t.id === d.tac) ? d.tac : T[0].id, atk: C.ATK_PRESETS.some((p) => p.id === d.atk) ? d.atk : "rot", sk: (Array.isArray(d.sk) ? d.sk : []).filter((x) => x && C.SKILL_DEF[x.id]).slice(0, C.SKILL_SLOTS).map((x) => ({ id: x.id, lv: num(x.lv, 1, C.SKILL_LV.max, 1) })), cf: fx(d.cf), mf: fx(d.mf), lv: num(d.lv, 1, 9999, 1), name: String(d.name || "Treinador").slice(0, 24) }; }

  // ---------- começo, meio e fim da sessão ----------
  const busy = () => (!G.state ? "Carregando..." : G.state.training ? "Saia do treino primeiro." : G.towerFight ? "Você está na Torre: termine ou saia dela primeiro." : G.gymFight || G.clanFight || G.pvpFight || L.S ? "Termine a partida em que você está primeiro." : "");
  function join(id, role, size, foeUser) {
    const S = (L.S = { id, role, size, foeUser, mine: mySide(size), t0: Date.now(), rx: 0, buf: [], off: null, last: null, full: 0, seen: new WeakSet(), ev: [], sent: {}, kf: 0 });
    S.w = wire(id, (e, p) => L.S === S && onMsg(S, e, p), () => L.S === S && drop(S, "A conexão com a partida caiu."));
    S.iv = setInterval(() => beat(S), 1000); badge();
  }
  function onMsg(S, e, p) { S.rx = Date.now();
    if (e === "oi" && S.role === "h") { if (!S.on && !S.over) { S.their = theirSide(p, S.size); if (!S.their) { S.w.send("tchau", {}); return drop(S, "O time do seu amigo veio incompleto."); } S.pitch = G.pitchId(); go(S); } S.w.send("ini", { ...S.mine, pitch: S.pitch }); }
    else if (e === "ini" && S.role === "g" && !S.on && !S.over) { S.their = theirSide(p, S.size); if (!S.their) { S.w.send("tchau", {}); return drop(S, "O time do seu amigo veio incompleto."); } S.pitch = C.PITCHES.some((x) => x.id === p.pitch) ? p.pitch : "estadio"; go(S); }
    else if (e === "s" && S.role === "g" && S.on) { const s = clean(p); if (!s || !Array.isArray(s.e)) return; const d = now() - s.w; S.off = S.off == null ? d : Math.min(S.off, d); S.buf.push(s); if (S.buf.length > 60) S.buf.shift(); }
    else if (e === "tchau" && !S.over) drop(S, "Seu amigo saiu da partida."); }
  function beat(S) { if (L.S !== S) return clearInterval(S.iv); if (!me()) return drop(S, "", true); const t = Date.now();
    if (!S.on) { if (S.role === "g") S.w.send("oi", S.mine); if (t - S.t0 > 30000) drop(S, "Seu amigo não entrou na partida. Tente de novo."); return; }
    if (S.over) return; if (++S.n0 % 3 === 0) S.w.send("hb", {}); if (t - S.rx > 15000) drop(S, "Seu amigo saiu da partida."); }
  function go(S) { S.on = true; S.n0 = 0; S.rx = Date.now(); const T = S.their;
    clearTimeout(G.nextT); clearTimeout(G.pmT); clearTimeout(G.vestT); G.vest = null; G.prematch = null; G.emit("vestiario"); G.emit("prematch");
    G.pvpFight = { kind: "amistoso", live: S.role, size: S.size, name: `Ao vivo · ${T.name}`, foe: T.name, team: T.team, my: S.mine, their: T, pitch: S.pitch };
    if (BL.PvP) { BL.PvP.close(); BL.PvP.friend(S.foeUser); } const x = $("modal"); if (x && !x.hidden) $("modalClose").click();
    G.startMatch(); toast(`Ao vivo contra ${T.name}: a partida começou!`, "good"); badge(); }
  function shut(S) { clearInterval(S.iv); if (S.tk) S.tk(); if (S.w) S.w.close(); if (L.S === S) L.S = null; badge(); }
  function drop(S, msg, quiet) { if (L.S !== S) return; const was = S.on && !S.over; shut(S); if (msg) toast(msg, "bad");
    if (was && G.pvpFight && G.pvpFight.live) { G.pvpFight = null; G.rec = null; clearTimeout(G.nextT); if (G.match) G.match.live = null; if (!quiet && G.state) G.startMatch(); } }
  function quit() { const S = L.S; if (!S) return; S.w.send("tchau", {}); setTimeout(() => S.w.close(), 0); drop(S, "Você saiu da partida ao vivo."); }
  function done(S) { if (S.over) return; S.over = true; setTimeout(() => shut(S), 4000); badge(); } // segura o canal uns segundos para o resultado chegar

  // ---------- G.startMatch chama aqui assim que a partida existe ----------
  function bind(m) { const S = L.S; if (!S || !S.on) return; m.live = S.role; Object.defineProperty(m, "paused", { get: () => false, set() {}, configurable: true }); // ninguém pausa a partida do outro
    S.m = m; S.role === "h" ? host(S, m) : guest(S, m);
    let t = now(); S.tk = ticker(() => { const n = now(), dt = (n - t) / 1000; t = n; if (!document.hidden || G.match !== m) return; for (let k = Math.min(dt, 1.5); k > 0; k -= 0.1) m.update(Math.min(0.1, k)); }, 50); }

  const KE = ["stun", "burst", "energy", "hold", "slide", "slideA", "slideT", "celebT", "dribT", "tackT", "kickT", "kickKind", "missT", "saveT", "saveKind", "volley", "skNinja", "skDrib"];
  const refOf = (e) => (e ? e.team * 10 + (e.gk ? 9 : e.slot) : -1);

  // ---------- anfitrião: joga e transmite ----------
  function host(S, m) {
    const base = m.update.bind(m), emit = m.emit.bind(m), foot = m.footFx.bind(m), shake = m.shake.bind(m), kick = m.kickoff.bind(m), oe = m.onEvent; let inFoot = false, acc = 0, ends = 0, endT = 0;
    const isE = (v) => v && typeof v === "object" && "team" in v && "stun" in v;
    const pack = (f) => { const o = {}; for (const k in f) { const v = f[k]; if (isE(v)) o[k] = { $e: refOf(v) }; else if (typeof v === "number") o[k] = r3(v); else if (v == null || typeof v !== "object" || Array.isArray(v)) o[k] = v; } return o; };
    m.emit = (n, x, y, o) => { if (!inFoot) S.ev.push(["em", n, r1(x), r1(y), o]); emit(n, x, y, o); };
    m.footFx = (e, dt) => { inFoot = true; try { foot(e, dt); } finally { inFoot = false; } };
    m.shake = (a, t) => { S.ev.push(["sh", a, t]); shake(a, t); };
    m.kickoff = (t) => { S.kf++; kick(t); };
    m.onEvent = (t, d) => { if (t !== "mast" && t !== "end") { const { match, ...q } = d || {}; S.ev.push(["ev", t, q]); } return oe(t, d); };
    const fresh = (L0, k) => (L0 || []).forEach((f) => { if (!S.seen.has(f)) { S.seen.add(f); S.ev.push([k, pack(f)]); } });
    function snap() { const b = m.ball, full = S.full++ % HZ === 0, sh = b.shot, ps = b.pass, T = m.skTm || [{}, {}];
      const ent = m.ents.map((e) => { const o = {}, id = refOf(e), was = full ? {} : S.sent[id] || {}, cur = {}; let n = 0;
        KE.forEach((k) => { let v = e[k]; if (v === undefined) return; if (typeof v === "number") v = k === "energy" ? r1(v) : r3(v); cur[k] = v; if (was[k] !== v) { o[k] = v; n++; } });
        const q = e.skSpd && e.skSpd.until > m.time ? { until: r3(e.skSpd.until), col: e.skSpd.col, reta: !!e.skSpd.reta, k: 1 } : null, qs = q ? q.until : 0; cur._q = qs; if ((was._q || 0) !== qs || full) { o.skSpd = q; n++; }
        S.sent[id] = cur; const a = [id, r1(e.x), r1(e.y), Math.round(e.vx || 0), Math.round(e.vy || 0)]; if (n) a.push(o); return a; });
      const s = { w: r1(now()), t: r3(m.time), st: m.state, half: m.half, ck: r3(m.clock), g: m.golden ? 1 : 0, gt: m.goldenT, sc: m.score, pa: m.passes, po: m.poss.map(r1), sh: m.shots, pt: m.passTry, sl: m.steals, sk: m.stack || null, kf: S.kf, e: ent,
        fl: m.flash ? { team: m.flash.team, t: m.flash.t, name: m.flash.name } : null,
        b: { x: r1(b.x), y: r1(b.y), vx: Math.round(b.vx), vy: Math.round(b.vy), o: refOf(b.owner), lift: r3(Math.max(0, b.lift || 0)), c: b.skCol || null, i: b.skId || null, s: sh ? { team: sh.team, ty: sh.ty == null ? null : r1(sh.ty), blade: sh.blade ? 1 : 0 } : null, p: ps ? { lob: ps.lob ? { x: r1(ps.lob.x), y: r1(ps.lob.y), len: r1(ps.lob.len), h: ps.lob.h } : null, air: ps.air ? 1 : 0, blade: ps.blade ? 1 : 0, bladeTo: ps.bladeTo ? 1 : 0 } : null },
        sm: T.map((q) => ({ visao: r3(q.visao), energia: r3(q.energia), wall: q.wall ? r3(q.wall.until) : 0 })), cd: [0, 1].map((t) => m.skTeamL(t).map((q) => r1(q.cd))) };
      if (S.ev.length) { s.ev = S.ev.splice(0, 80); } if (m.state === "ended") s.res = m.result; return s; }
    m.update = (dt) => { if (m.state !== "ended") base(dt); else { m.stepParts(dt); m.fx = m.fx.filter((f) => (f.t -= dt) > 0); }
      fresh(m.fx, "fx"); fresh(m.skFx, "sx"); fresh(m.skQ, "sq"); fresh(m.chemQ, "cq");
      acc += dt; if (m.state === "ended") { if (!endT) { endT = 1; ends = 1; S.w.send("s", snap()); [400, 1200, 2400].forEach((ms) => setTimeout(() => S.w.send("s", snap()), ms)); done(S); } return; }
      if (acc >= 1 / HZ) { acc = Math.min(acc - 1 / HZ, 1 / HZ); const s = snap(); if (!S.w.send("s", s) && s.ev) S.ev = s.ev.concat(S.ev).slice(-60); } };
  }

  // ---------- convidado: não simula nada, só desenha o que chega, espelhado ----------
  const swapC = (c) => (Array.isArray(c) ? c.map(swapC) : c === "38,217,255" ? "255,79,139" : c === "255,79,139" ? "38,217,255" : c);
  const flip = (r) => (r == null || r < 0 ? -1 : r >= 10 ? r - 10 : r + 10), rev = (a) => (Array.isArray(a) ? [a[1], a[0]] : a);
  const uidF = (u, team) => (typeof u !== "string" ? u : team === 1 ? "pv" + u : u.replace(/^pv/, "")); // team = lado na tela do anfitrião trocado
  function guest(S, m) {
    const by = {}; m.ents.forEach((e) => { by[refOf(e)] = e; }); let kf = -1, gT = 0, sT = 0, nT = 0;
    const unpack = (f) => { const o = { ...f }; for (const k in o) if (o[k] && typeof o[k] === "object" && "$e" in o[k]) o[k] = by[flip(o[k].$e)] || null; if (typeof o.x === "number") o.x = W - o.x; if (typeof o.d === "number") o.d = -o.d; if (typeof o.team === "number") o.team = 1 - o.team; if (o.col) o.col = swapC(o.col); if (Array.isArray(o.parts)) o.parts = o.parts.map((p) => ({ ...p, vx: -p.vx })); return o; };
    function fire(q) { const k = q[0];
      if (k === "em") { const o = { ...(q[4] || {}) }; if (o.a != null) o.a = Math.PI - o.a; else o.a = Math.PI; if (o.col) o.col = swapC(o.col); m.emit(Math.min(80, q[1] | 0), W - q[2], q[3], o); }
      else if (k === "sh") m.shake(Math.min(14, q[1]), Math.min(1, q[2])); else if (k === "fx") m.fx.push(unpack(q[1])); else if (k === "sx") (m.skFx || (m.skFx = [])).push(unpack(q[1]));
      else if (k === "sq" || k === "cq") { const n = k === "sq" ? "skQ" : "chemQ", A = m[n] || (m[n] = []); A.push(unpack(q[1])); if (A.length > 3) A.shift(); }
      else if (k === "ev") { const d = { ...(q[2] || {}) }; if (typeof d.team === "number") d.team = 1 - d.team; if (Array.isArray(d.score)) d.score = rev(d.score); if (d.uid) d.uid = uidF(d.uid, d.team); G.onMatchEvent(q[1], q[1] === "halftime" ? { match: m } : d); } }
    function apply(s) { // o que não se interpola
      ["score:sc", "passes:pa", "poss:po", "shots:sh", "passTry:pt", "steals:sl"].forEach((x) => { const [a, b] = x.split(":"); if (Array.isArray(s[b])) m[a] = rev(s[b]); }); if (s.sk) m.stack = rev(s.sk);
      if (s.st !== "ended") m.state = s.st; m.half = s.half; m.clock = s.ck; m.golden = !!s.g; m.goldenT = s.gt; m.flash = s.fl ? { ...s.fl, team: 1 - s.fl.team } : m.flash;
      if (s.kf !== kf) { kf = s.kf; m.trail = []; m.ents.forEach((e) => { e.ghost = []; }); }
      s.e.forEach((a) => { const e = by[flip(a[0])], o = a[5]; if (!e) return; e.vx = -a[3]; e.vy = a[4]; if (o) { KE.forEach((k) => { if (k in o) e[k] = k === "slideA" ? Math.PI - o[k] : o[k]; }); if ("skSpd" in o) e.skSpd = o.skSpd; } });
      const b = m.ball, q = s.b; b.vx = -q.vx; b.vy = q.vy; b.owner = by[flip(q.o)] || null; b.lift = q.lift; b.skCol = q.c; b.skId = q.i; b.shot = q.s ? { team: 1 - q.s.team, ty: q.s.ty, blade: !!q.s.blade } : null;
      b.pass = q.p ? { ...q.p, lob: q.p.lob ? { ...q.p.lob, x: W - q.p.lob.x } : null } : null;
      if (Array.isArray(s.sm)) rev(s.sm).forEach((x, t) => { const T = m.skT(t); T.visao = x.visao; T.energia = x.energia; T.wall = x.wall ? { until: x.wall } : null; });
      if (Array.isArray(s.cd)) rev(s.cd).forEach((x, t) => m.skTeamL(t).forEach((k, i) => { if (x && x[i] != null) k.cd = x[i]; }));
      (s.ev || []).forEach((q) => { try { fire(q); } catch (e) { /* um efeito com defeito não para a partida */ } }); }
    function place(a, b, k) { const same = b && a.kf === b.kf, mix = (x, y) => (same && Math.abs(y - x) < 260 ? x + (y - x) * k : x), B = {}; if (b) b.e.forEach((q) => { B[q[0]] = q; });
      m.time = b ? a.t + (b.t - a.t) * k : a.t;
      a.e.forEach((q) => { const e = by[flip(q[0])], z = B[q[0]] || q; if (!e) return; e.x = W - mix(q[1], z[1]); e.y = mix(q[2], z[2]); });
      m.ball.x = W - mix(a.b.x, b ? b.b.x : a.b.x); m.ball.y = mix(a.b.y, b ? b.b.y : a.b.y); }
    m.update = (dt) => { const B = S.buf, rt = S.off == null ? -1 : now() - S.off - DELAY;
      while (B.length && B[0].w <= rt) { const s = B.shift(); apply(s); S.last = s;
        if (s.st === "ended" && s.res && m.state !== "ended") { m.state = "ended"; const R = s.res, r = { ...R }; ["score", "passes", "poss", "shots"].forEach((k) => { r[k] = rev(R[k]); }); r.win = r.score[0] > r.score[1]; r.rates = (R.rates || []).map((x) => ({ ...x, team: 1 - x.team, uid: uidF(x.uid, 1 - x.team) })); m.result = r; done(S); G.onMatchEvent("end", r); } }
      const a = S.last, b = B[0]; if (a) place(a, b, b ? Math.max(0, Math.min(1, (rt - a.w) / Math.max(1, b.w - a.w))) : 0);
      const live = m.state === "play", bl = m.ball; // efeitos contínuos, que nascem do movimento
      if (live) { m.trail.push({ x: bl.x, y: bl.y }); if (m.trail.length > 14) m.trail.shift();
        m.ents.forEach((e) => { if (!e.gk && !(e.stun > 0)) m.footFx(e, dt); });
        if ((gT -= dt) <= 0) { gT = 0.035; m.ents.forEach((e) => { if (e.gk) return; (e.ghost = e.ghost || []).push({ x: e.x, y: e.y }); if (e.ghost.length > 5) e.ghost.shift(); }); } }
      if (bl.skCol && !bl.owner) { if (m.skBTid !== bl.skId || m.skBTfade != null) m.skBT = []; m.skBTfade = null; m.skBTc = bl.skCol; m.skBTid = bl.skId; (m.skBT || (m.skBT = [])).push({ x: bl.x, y: bl.y }); if (m.skBT.length > 26) m.skBT.shift(); }
      else if (m.skBT && m.skBT.length) { m.skBTfade = Math.max(0, (m.skBTfade == null ? 1 : m.skBTfade) - dt * 2.5); if (m.skBTfade <= 0) m.skBT = []; }
      if ((sT -= dt) <= 0) { sT = 0.03; m.ents.forEach((e) => { if (e.skSpd && e.skSpd.until > m.time) { (e.skTr = e.skTr || []).push({ x: e.x, y: e.y }); if (e.skTr.length > 9) e.skTr.shift(); } else e.skTr = null; }); }
      if ((nT -= dt) <= 0) { nT = 0.07; m.ents.forEach((e) => { if (e.skNinja > m.time) { (e.skNjTr = e.skNjTr || []).push({ x: e.x, y: e.y }); if (e.skNjTr.length > 5) e.skNjTr.shift(); } else e.skNjTr = null; }); }
      if (m.skFx) m.skFx = m.skFx.filter((f) => m.time - f.t0 < f.life || f.hold > m.time);
      m.fx = m.fx.filter((f) => (f.t -= dt) > 0); m.stepParts(dt); if (bl.lift > 0) bl.lift -= dt; m.shakeT = Math.max(0, (m.shakeT || 0) - dt); };
  }

  // ---------- convites ----------
  let pollT = 0, flying = false;
  async function poll() { clearTimeout(pollT); if (me() && !flying) { flying = true; const d = await BL.Online.rpc("duelo_ver", {}).catch(() => null); flying = false; if (d && d.ok && me()) seen(d); }
    clearTimeout(pollT); pollT = setTimeout(poll, L.wait ? 2000 : 8000); }
  function seen(d) { const o = d.out, w = L.wait;
    if (w && o && o.id === w.id) {
      if (o.status === "aceito") { L.wait = null; redraw(); if (busy()) toast(busy(), "bad"); else join(o.id, "h", o.size, o.nome); }
      else if (o.status !== "pendente") { L.wait = null; redraw(); if (o.status !== "cancelado") toast(o.status === "recusado" ? `${o.nome} recusou o desafio.` : `${o.nome} não respondeu a tempo.`, "bad"); } }
    else if (!w && o && o.status === "pendente" && !L.S) { L.wait = { id: o.id, nome: o.nome, size: o.size }; redraw(); } // F5 no meio da espera
    const i = d.in; if (i && !L.S && !(G.pvpFight && G.pvpFight.live)) popup(i); else unpop(); }
  async function challenge(u) { const why = busy(); if (why) return toast(why, "bad"); if (!me()) return toast("O desafio ao vivo precisa de conta online.", "bad"); if (L.wait || L.sending) return;
    const n = G.map.size; if (mySide(n).team.length < n) return toast(`Escale ${n} jogador${n > 1 ? "es" : ""}.`, "bad");
    L.sending = true; redraw(); const d = await BL.Online.rpc("duelo_criar", { p_user: u, p_size: n }).catch(() => null); L.sending = false;
    if (!d || !d.ok) toast(((d && d.msg) || "Não deu para enviar o desafio. Tente de novo.") + (d && d.off ? " Peça para seu amigo abrir o jogo, ou jogue contra o time salvo." : ""), "bad");
    else { L.wait = { id: d.id, nome: d.nome, size: d.size }; toast(`Desafio enviado para ${d.nome}!`, "good"); poll(); } redraw(); }
  function cancelWait() { const w = L.wait; if (!w) return; L.wait = null; redraw(); BL.Online.rpc("duelo_cancelar", { p_id: w.id }).catch(() => {}); }
  const redraw = () => { if (BL.PvP && BL.PvP.redraw) BL.PvP.redraw(); };
  function unpop() { if (!L.inv) return; L.inv = null; clearInterval(L.piv); if (L.title) document.title = L.title; L.title = null; const e = $("lvInv"); if (e) e.remove(); }
  function popup(i) { if (L.inv === i.id || L.gone === i.id) return; unpop(); L.inv = i.id; const end = Date.now() + i.s * 1000, el = document.createElement("div"); el.id = "lvInv"; el.className = "lv-inv"; el.setAttribute("role", "alertdialog"); el.setAttribute("aria-label", "Desafio de amigo");
    el.innerHTML = `<div class="lv-ic">⚔️</div><div class="lv-tx"><small>Desafio ao vivo · ${i.size | 0}×${i.size | 0}</small><b>${esc(i.nome)} quer jogar contra você</b><span id="lvSec"></span></div><div class="lv-bt"><button type="button" class="pv-b go" data-lv="ok">Aceitar</button><button type="button" class="pv-b" data-lv="no">Recusar</button></div>`;
    document.body.appendChild(el); L.title = document.title;
    el.addEventListener("click", async (ev) => { const b = ev.target.closest("[data-lv]"); if (!b) return; const ok = b.dataset.lv === "ok"; if (ok) { const why = busy(); if (why) return toast(why, "bad"); if (mySide(i.size).team.length < i.size) return toast(`Você precisa de ${i.size} jogadores livres para este desafio.`, "bad"); }
      el.querySelectorAll("button").forEach((x) => { x.disabled = true; }); const d = await BL.Online.rpc("duelo_resp", { p_id: i.id, p_ok: ok }).catch(() => null); L.gone = i.id; unpop();
      if (!d || !d.ok) return ok && toast((d && d.msg) || "Não deu para aceitar agora.", "bad"); if (ok) { if (L.wait) cancelWait(); toast("Desafio aceito! Entrando na partida...", "good"); join(d.id, "g", d.size, d.nome); } });
    const tick = () => { const s = Math.ceil((end - Date.now()) / 1000); if (s <= 0) return unpop(); const q = $("lvSec"); if (q) q.textContent = `Responda em ${s} s`; document.title = s % 2 ? `⚔️ ${i.nome} te desafiou!` : L.title; }; L.piv = setInterval(tick, 1000); tick(); }

  // ---------- faixa no campo ----------
  let ask = 0;
  function badge() { const S = L.S; let b = $("lvBadge"); document.body.classList.toggle("lv-on", !!(S && S.on && !S.over)); if (!S || S.over) { if (b) b.remove(); ask = 0; return; } const w = $("pitchWrap"); if (!w) return;
    if (!b) { b = document.createElement("div"); b.id = "lvBadge"; b.className = "tw-badge lv-badge"; w.appendChild(b); b.addEventListener("click", (e) => { if (!e.target.closest("[data-lv-quit]")) return; if (ask) return quit(); ask = 1; badge(); setTimeout(() => { ask = 0; badge(); }, 3000); }); }
    b.innerHTML = `<i class="lv-dot"></i><b>Ao vivo</b><span>${S.on ? "contra " + esc(S.their.name) : "Conectando com " + esc(S.foeUser) + "..."}</span><button type="button" class="tw-quit" data-lv-quit>${ask ? "Confirmar saída" : "Sair"}</button>`; }
  window.addEventListener("pagehide", () => { if (L.S && !L.S.over) L.S.w.send("tchau", {}); });
  BL.Live = { bind, challenge, cancelWait, get wait() { return L.wait; }, get sending() { return !!L.sending; }, get session() { return L.S; }, poll, busy };
  setTimeout(poll, 4000);
})();
