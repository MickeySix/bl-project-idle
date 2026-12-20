// BL PROJECT IDLE · v762 (Mickey): cartas (aprimoramentos) da Torre dentro da partida.
// Os dois times seguem as mesmas regras, cada um com as cartas dele (opts.cards = [[{id, lv}], [{id, lv}]]).
// Os efeitos vêm de C.TCARDS[].fx (config.js). Ganchos no engine.js: cmul, drain, chute, duelo, desarme, gol, intervalo, passo.
window.BL = window.BL || {};
(function () {
  const C = BL.CONFIG, BY = {};
  // v765 (Mickey): na Torre as habilidades viram cartas (rara = Ouro, épica = Prismática, lendária = Lendária); Nv 1/2/3 da carta = Nv 1/5/10 da habilidade. Os dois times podem pegar
  if (C.SKILL_DEF && C.TCARDS && !C.TCARDS.some((c) => c.skill)) { const TT = { raro: "ouro", epico: "prisma", lendario: "lenda" };
    Object.keys(C.SKILL_DEF).forEach((id) => { const d = C.SKILL_DEF[id]; C.TCARDS.push({ id: "sk-" + id, t: TT[d.rar] || "ouro", n: d.name, d: `Habilidade do time (Nv X): ${d.desc || ""}`, v: (C.TOWER.skLv || [1, 5, 10]).map(String), skill: id, fx: {} }); }); }
  (C.TCARDS || []).forEach((c) => (BY[c.id] = c)); BL.TCARD = BY;
  const NOSCALE = new Set(["shield", "cancel", "law", "blackout", "slots", "luck", "nemesis", "retry", "noDrainLast", "share"]);
  const val = (a, lv) => (Array.isArray(a) ? a[Math.max(0, Math.min(a.length - 1, lv - 1))] : a);
  const M = {
    crdInit(cards) {
      this.crd = [(cards && cards[0]) || [], (cards && cards[1]) || []];
      this.crdOff = [{}, {}]; this.crdBuf = [[], []]; this.crdStk = [{}, {}]; this.crdDA = [0, 0]; this.crdFS = [{}, {}]; this.crdShareT = 0; this.crdGoals = [0, 0];
      this.crdA = [null, null]; this.crdBuild(0); this.crdBuild(1);
      this.crdLeft = [0, 1].map((t) => ({ shield: this.crdN(t, "shield"), cancel: this.crdN(t, "cancel"), law: this.crdN(t, "law") }));
      [0, 1].forEach((t) => { const f = this.field(t); let top = null; f.forEach((e) => { if (!top || e.p.level > top.p.level) top = e; }); f.forEach((e) => (e.crdTop = e === top)); });
      [0, 1].forEach((t) => { const s = this.crdN(t, "blackout"); if (s) this.crdBlack(1 - t, s); });
    },
    crdList(t) { return (this.crd[t] || []).filter((c) => BY[c.id] && BY[c.id].fx && !this.crdOff[t][c.id]); },
    crdBuild(t) {
      const L = this.crdList(t), F = this.crdList(1 - t), sc = { prata: 0, ouro: 0, prisma: 0 };
      L.forEach((c) => { const s = BY[c.id].fx.scale; if (s) sc[s[0]] += val(s[1], c.lv); });
      let foeCut = 0; F.forEach((c) => { const f = BY[c.id].fx.foeScale; if (f) foeCut += val(f, c.lv); });
      let topBoost = 0, topId = null; L.forEach((c) => { const f = BY[c.id].fx.top; if (f) topBoost += val(f, c.lv); });
      if (topBoost) { let best = null; L.forEach((c) => { if (!BY[c.id].fx.top && (!best || c.lv > best.lv)) best = c; }); topId = best && best.id; }
      const list = L.slice(); L.forEach((c) => { if (BY[c.id].fx.coringa) { let best = null; L.forEach((o) => { if (BY[o.id].t === "ouro" && (!best || o.lv > best.lv)) best = o; }); if (best) list.push({ id: best.id, lv: c.lv }); } });
      const A = { st: [], foe: [], n: {}, floor: [], ev: { tackle: [], goal: [], concede: [] } };
      const coll = new Set(L.map((c) => c.id)).size;
      list.forEach((c) => { const d = BY[c.id], fx = d.fx, k = (1 + (sc[d.t] || 0)) * (c.id === topId ? 1 + topBoost : 1) * Math.max(0, 1 - foeCut), lv = c.lv;
        (fx.st || []).forEach(([s, v, cond]) => A.st.push([s, val(v, lv) * k, cond]));
        (fx.foe || []).forEach(([s, v, cond]) => A.foe.push([s, val(v, lv) * k, cond]));
        if (fx.floor) A.floor.push([val(fx.floor[0], lv), fx.floor[1]]);
        if (fx.coll) A.st.push(["all", val(fx.coll, lv) * k * coll, null]);
        [["onTackle", "tackle"], ["onGoal", "goal"], ["onConcede", "concede"]].forEach(([a, b]) => { const o = fx[a]; if (o) A.ev[b].push({ o, lv, k }); });
        Object.keys(fx).forEach((x) => { const v = fx[x]; if (typeof v === "number" || (Array.isArray(v) && typeof v[0] === "number")) A.n[x] = (A.n[x] || 0) + val(v, lv) * (NOSCALE.has(x) ? 1 : k); }); });
      this.crdA[t] = A;
    },
    crdN(t, k) { const A = this.crdA[t]; return (A && A.n[k]) || 0; },
    crdCond(c, e, t) { if (!c) return true; const sc = this.score, me = sc[t], fo = sc[1 - t], late = this.clock >= this.halfSec - 15;
      switch (c) {
        case "losing": return me < fo; case "winning": return me > fo; case "down2": return fo - me >= 2; case "golden": return !!this.golden;
        case "last15": return this.half === 2 && late && !this.golden; case "lastEach15": return late && !this.golden; case "start10": return this.clock < 10 && !this.golden;
        case "half1": return this.half === 1; case "h2late": return (this.half === 2 && this.clock >= 30) || !!this.golden; case "owner": return !!e && this.ball.owner === e;
        case "x1": return !!this.x1(); case "top": return !!e && e.crdTop; case "notTop": return !!e && !e.crdTop;
        case "ownThird": return !!e && (this.dir(t) > 0 ? e.x < BL.FIELD.W / 3 : e.x > (BL.FIELD.W * 2) / 3);
        default: return true; } },
    crdK(e, k) { if (!e || e.gk || !this.crdA) return 1; const t = e.team; let m = 1;
      const A = this.crdA[t], F = this.crdA[1 - t];
      if (A) for (const [s, v, c] of A.st) if ((s === k || s === "all") && this.crdCond(c, e, t)) m *= 1 + v;
      if (F) for (const [s, v, c] of F.foe) if ((s === k || s === "all") && this.crdCond(c, e, t)) m *= 1 + v;
      const S = this.crdStk[t]; for (const id in S) { const x = S[id]; if (x.k === k || x.k === "all") m *= 1 + x.v * x.n; }
      for (const b of this.crdBuf[t]) if ((b.k === k || b.k === "all") && (!b.who || b.who === e) && b.until > this.time) m *= 1 + b.v;
      const P = e.crdS; if (P) m *= (1 + (P[k] || 0)) * (1 + (P.all || 0));
      return Math.max(0.3, m); },
    crdDrain(e, v) { const t = e.team; let k = (1 - Math.min(0.8, this.crdN(t, "drain"))) * (1 + this.crdN(1 - t, "foeDrain"));
      const nd = this.crdN(t, "noDrainLast"); if (nd && this.half === 2 && !this.golden && this.halfSec - this.clock <= nd) k = 0; return v * k; },
    crdFloor(e) { const A = this.crdA[e.team]; if (!A || !A.floor.length) return; let f = 0; for (const [v, c] of A.floor) if (this.crdCond(c, e, e.team)) f = Math.max(f, v); if (f && e.energy < f) e.energy = f; },
    crdShot(e, ch) { const t = e.team, far = this.shotEff(e) > 160; let m = 1 + this.crdN(t, "shot");
      m *= far ? (1 + this.crdN(t, "shotFar")) * (1 + this.crdN(1 - t, "foeShotFar")) : 1 + this.crdN(t, "shotBox");
      const fs = this.crdN(t, "shotFirst"); if (fs && !this.crdFS[t][this.half]) { this.crdFS[t][this.half] = 1; m *= 1 + fs; }
      return ch * Math.max(0.3, m); },
    crdDuelP(c, e, p) { const ct = c.team, et = e.team, att = this.dir(et) > 0 ? e.x > BL.FIELD.W / 2 : e.x < BL.FIELD.W / 2;
      p *= 1 + this.crdN(ct, "duel"); const tf = this.crdN(et, "tackle") + this.crdN(et, "duel") + (att ? this.crdN(et, "tackleAtt") : 0);
      return Math.min(0.98, Math.max(0.02, 1 - (1 - p) * (1 + tf))); },
    crdDuelWon(c, e, won) { if (won) return true; const t = c.team, L = this.crdLeft[t];
      const dg = this.crdN(t, "dodge"); if (dg && Math.random() < dg) { this.fx.push({ kind: "text", x: c.x, y: c.y - 30, text: "ESQUIVOU!", t: 0.8, color: "#9dff6a" }); return true; }
      if (L.shield > 0) { L.shield--; this.fx.push({ kind: "text", x: c.x, y: c.y - 30, text: "ESCUDO!", t: 0.8, color: "#7ef0ff" }); return true; }
      return false; },
    crdDribStun(c, e) { const s = this.crdN(c.team, "dstun"); if (s) e.stun += s; },
    crdEvRun(t, kind, e) { const A = this.crdA[t]; if (!A) return;
      for (const { o, lv, k } of A.ev[kind]) { if (o.cond && !this.crdCond(o.cond, e, t)) continue;
        if (o.en && e) e.energy = Math.min(100, e.energy + val(o.en, lv) * k);
        if (o.heal) this.field(t).forEach((x) => (x.energy = Math.min(100, x.energy + val(o.heal, lv) * k)));
        if (o.buf) { const [s, v, dur, who] = o.buf; this.crdBuf[t].push({ k: s, v: val(v, lv) * k, until: this.time + val(dur, lv), who: who === "me" ? e : null }); }
        if (o.stack) { const [s, v, max] = o.stack, key = s + max + v[0]; const x = this.crdStk[t][key] || (this.crdStk[t][key] = { k: s, v: 0, n: 0 }); x.v = val(v, lv) * k; x.n = Math.min(max, x.n + 1); } } },
    crdEv(kind, e) { if (kind === "tackle" && e) this.crdEvRun(e.team, "tackle", e); },
    crdGoal(team, gv) { const sh = this.ball.shot, sc = sh && sh.shooter && sh.shooter.team === team ? sh.shooter : null, L = this.crdLeft[1 - team];
      if (L.cancel > 0) { L.cancel--; this.score[team] -= gv; this.fx.push({ kind: "text", x: BL.FIELD.W / 2, y: BL.FIELD.H / 2 - 40, text: "GOL ANULADO PELA CARTA!", t: 1.8, color: "#7ef0ff" }); return; }
      const dbl = this.crdN(team, "double") + this.crdDA[team]; if (gv === 1 && dbl && Math.random() < dbl) { this.score[team] += 1; this.fx.push({ kind: "text", x: BL.FIELD.W / 2, y: BL.FIELD.H / 2 - 40, text: "GOL VALE 2!", t: 1.6, color: "#ffd23f" }); }
      this.crdDA[team] += this.crdN(team, "dStack"); this.crdGoals[team]++;
      if (sc) { const P = sc.crdS || (sc.crdS = {}); sc.crdG = (sc.crdG || 0) + 1;
        const op = this.crdN(team, "open"); if (op && this.crdGoals[team] === 1) P.chute = (P.chute || 0) + op;
        const zo = this.crdN(team, "zona"); if (zo && sc.crdG === 2) { P.all = (P.all || 0) + zo; this.fx.push({ kind: "text", x: sc.x, y: sc.y - 40, text: "NA ZONA!", t: 1.2, color: "#b48cff" }); }
        const eg = this.crdN(team, "ego"); if (eg) P.chute = (P.chute || 0) + eg; }
      this.crdEvRun(team, "goal", sc); this.crdEvRun(1 - team, "concede", null);
      if (this.crdLeft[team].law > 0) { const on = this.crdList(1 - team); if (on.length) { this.crdLeft[team].law--; const c = on[Math.floor(Math.random() * on.length)]; this.crdOff[1 - team][c.id] = 1e9; this.crdBuild(0); this.crdBuild(1); this.onEvent("log", { team, text: `Carta ${BY[c.id].n} do adversário foi desligada.` }); } } },
    crdBlack(t, secs) { const on = this.crdList(t); if (!on.length) return; const c = on[Math.floor(Math.random() * on.length)]; this.crdOff[t][c.id] = this.time + secs; this.crdBuild(0); this.crdBuild(1); this.onEvent("log", { team: 1 - t, text: `Apagão: a carta ${BY[c.id].n} ficou desligada por ${secs} s.` }); },
    crdHalf() { [0, 1].forEach((t) => { const h = this.crdN(t, "half"); if (h) this.field(t).forEach((e) => (e.energy = Math.min(100, e.energy + h))); }); },
    crdStep() { let re = false;
      [0, 1].forEach((t) => { const O = this.crdOff[t]; for (const id in O) if (O[id] < 1e9 && O[id] <= this.time) { delete O[id]; re = true; } this.crdBuf[t] = this.crdBuf[t].filter((b) => b.until > this.time); });
      if (re) { this.crdBuild(0); this.crdBuild(1); }
      if (this.time - this.crdShareT >= 15) { this.crdShareT = this.time; [0, 1].forEach((t) => { const v = this.crdN(t, "share"); if (!v) return; const f = this.field(t); if (f.length < 2) return; f.sort((a, b) => b.energy - a.energy); const a = f[0], b = f[f.length - 1], m = Math.min(v, Math.max(0, (a.energy - b.energy) / 2)); a.energy -= m; b.energy += m; }); } },
  };
  Object.assign(BL.Match.prototype, M);
})();
