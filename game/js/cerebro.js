// BL PROJECT IDLE · v770 (Mickey: "quero os jogadores mais inteligentes possíveis pra gameplay fazer sentido").
// Cérebro dos jogadores do 2×2 ao 4×4: ajusta os pesos das escolhas do portador (decide) lendo o lance.
// Vale para os dois times (mesmas regras), nunca para o goleiro e nunca no 1×1 (que tem o X1.smart).
// Números em C.BRAIN (config.js). Gancho no engine.js: decide(), logo antes do sorteio.
window.BL = window.BL || {};
(function () {
  const C = BL.CONFIG, U = BL.util, hyp = Math.hypot;
  const M = {
    brainOn(t) { return !!C.BRAIN && this.smartOn(t); },
    brainDecide(e, opts, o, distO, distGoal) {
      const B = C.BRAIN, t = e.team; if (!B || e.gk || !this.brainOn(t)) return;
      const W = BL.FIELD.W, H = BL.FIELD.H, d = this.dir(t), gx = this.goalX(t), og = this.ownGoalX(t);
      const opps = this.field(1 - t).filter((x) => !x.gk), mates = this.field(t).filter((m) => m !== e && !m.gk && m.stun <= 0);
      const ahead = (m) => (m.x - e.x) * d, isBack = (op) => op.v === "back" || (op.v && op.v.pass && !op.v.long && !op.v.thru && (op.v.pass.gk || ahead(op.v.pass) < -40));
      const pass = (op) => op.v && op.v.pass, iv = (k) => this.iv(e, k);
      const near = (m, r) => opps.some((x) => x.stun <= 0 && hyp(x.x - m.x, x.y - m.y) < r);
      const front = o && (o.x - e.x) * d > -12;
      // 1 · ler a pressão: colado = toca rápido; com espaço = conduz para a frente
      const P = B.press; if (P) {
        if (o && distO < P.tight && front) opts.forEach((op) => { if (pass(op) && !this.laneBlocked(e, op.v.pass)) op.w *= P.passK; else if (op.v === "carry") op.w *= P.carryK * (0.6 + iv("drible") / 50); });
        else if (!o || distO > P.free) opts.forEach((op) => { if (op.v === "carry") op.w *= P.freeCarry; else if (isBack(op)) op.w *= P.freeBack; });
      }
      // 2 · pensar no lance seguinte: passe vale mais para quem pode chutar, avançar ou virar o jogo
      const N = B.next; if (N) opts.forEach((op) => { const m = pass(op); if (!m || m.gk) return;
        let k = 1; const gd = hyp(gx - m.x, H / 2 - m.y);
        if (gd < N.shotR && this.x1Lane(m)) k += N.shot;
        if (ahead(m) > 20 && !opps.some((x) => (x.x - m.x) * d > 0 && (x.x - m.x) * d < N.runR && Math.abs(x.y - m.y) < N.runW)) k += N.run;
        if (near(m, N.tight)) k *= op.v.ot || op.v.chain ? 1 : N.marked; // G4 · não passa para quem está com marcador colado (só de primeira)
        op.w *= k; });
      // 3 · placar e tempo: ganhando no fim segura; perdendo arrisca
      const S = B.score; if (S && this.halfSec) { const left = this.half === 2 ? 1 - this.clock / this.halfSec : 1, diff = this.score[t] - this.score[1 - t];
        if (left < S.late && diff > 0) opts.forEach((op) => { if (op.v === "shoot" && distGoal > S.longD) op.w *= S.leadLong; else if (pass(op) && !op.v.long) op.w *= S.leadPass; else if (op.v === "carry") op.w *= S.leadCarry; });
        else if (left < S.late && diff < 0) opts.forEach((op) => { if (op.v === "shoot") op.w *= S.loseShot; else if (pass(op) && (op.v.long || op.v.thru || ahead(op.v.pass) > 80)) op.w *= S.loseFwd; else if (isBack(op)) op.w *= S.loseBack; }); }
      // 4 · contra-ataque: roubou com gente lá na frente = acelera, não recua
      const K = B.counter; if (K && this.time - (e.recoverT ?? -9) < K.t) { const ballX = e.x, mine = mates.filter((m) => (m.x - ballX) * d > 0).length + 1, theirs = opps.filter((x) => (x.x - ballX) * d > 0).length;
        if (mine >= theirs) opts.forEach((op) => { if (isBack(op)) op.w *= K.back; else if (pass(op) && ahead(op.v.pass) > 40) op.w *= K.fwd; else if (op.v === "carry") op.w *= K.carry; }); }
      // 6 · energia: cansado dribla menos e toca mais
      const EN = B.energy; if (EN && e.energy < EN.low) { const k = 1 - e.energy / EN.low; opts.forEach((op) => { if (op.v === "carry" || op.v === "chapeu4" || op.v === "vaca4") op.w *= 1 - EN.carry * k; else if (pass(op)) op.w *= 1 + EN.pass * k; }); }
      // 15 · estilo do jogador: o IV mais alto puxa a escolha
      const SY = B.style; if (SY) { const f = (k) => 1 + SY.k * (iv(k) - 16) / 15; opts.forEach((op) => { if (op.v === "shoot") op.w *= f("chute"); else if (op.v === "carry" || op.v === "chapeu4" || op.v === "vaca4") op.w *= f("drible"); else if (pass(op)) op.w *= f("passe"); }); }
      // 10 · virar o jogo: lado da bola cheio, outro lado vazio
      const V = B.sw; if (V && opps.filter((x) => hyp(x.x - e.x, x.y - e.y) < V.r).length >= V.crowd) opts.forEach((op) => { const m = pass(op); if (m && !m.gk && Math.abs(m.y - e.y) > V.dy && ahead(m) > -60 && !this.laneBlocked(e, m) && !near(m, V.free)) op.w *= V.k; });
      // G3 · proteger a bola: marcador nas costas, nenhum passe bom = segura com o corpo (conduz devagar, sem drible arriscado)
      const PR = B.shield; if (PR && o && distO < PR.r && (o.x - e.x) * d < 0 && !mates.some((m) => !this.laneBlocked(e, m) && !near(m, PR.free))) opts.forEach((op) => { if (op.v === "chapeu4" || op.v === "vaca4" || op.v === "wall") op.w *= PR.trick; else if (op.v === "carry") op.w *= PR.carry; });
      // 7 · passe no espaço (todas as formações; a 1-1-3 já tinha o dela): na frente de quem corre, onde o marcador não chega
      const TH = B.thru; if (TH && this.styleKey[t] !== "blitz" && distGoal > TH.minGoal) for (const m of mates) {
        if (ahead(m) < -20 || (m.vx || 0) * d < TH.runV) continue;
        const sx = U.clamp(m.x + d * TH.lead, 60, W - 60), sy = U.clamp(m.y + (m.vy || 0) * 0.3, 50, H - 50); if ((gx - sx) * d < 100) continue;
        const rd = hyp(m.x - sx, m.y - sy); if ([...opps, this.gks[1 - t]].some((x) => x && hyp(x.x - sx, x.y - sy) < rd + 25) || this.laneBlocked(e, { x: sx, y: sy })) continue;
        opts.push({ v: { pass: m, thru: { x: sx, y: sy } }, w: TH.w * (0.5 + iv("passe") / 31) }); }
      // 9 · atrair e soltar: puxou 2 marcadores, toca para quem ficou livre
      const AT = B.attract; if (AT && opps.filter((x) => x.stun <= 0 && hyp(x.x - e.x, x.y - e.y) < AT.r).length >= 2) opts.forEach((op) => { const m = pass(op); if (m && !m.gk && !near(m, AT.free) && !this.laneBlocked(e, m)) op.w *= AT.k; });
      // 8 · fingir o passe: o marcador está na linha do melhor passe = corta para o outro lado
      const FK = B.fake; if (FK && o && distO < FK.r && front) { const best = mates.filter((m) => ahead(m) > 0).sort((a, b) => this.openness(b) - this.openness(a))[0];
        if (best && this.laneBlocked(e, best)) opts.forEach((op) => { if (op.v === "carry") op.w *= FK.carry; }); }
      // Bola no pé · B4 paciência: sem passe para a frente nem chute, gira a bola de lado
      const PT = B.patience; if (PT && this.atk[t] === "pe" && !opts.some((op) => (op.v === "shoot" && op.w > PT.shotW) || (pass(op) && ahead(op.v.pass) > 40 && !this.laneBlocked(e, op.v.pass) && !near(op.v.pass, 50)))) opts.forEach((op) => { const m = pass(op); if (m && !m.gk && Math.abs(ahead(m)) <= 40 && !this.laneBlocked(e, m)) op.w *= PT.side; else if (op.v === "carry") op.w *= PT.carry; });
      // Equilibrado · E2 atacar o lado fraco: toca para quem está no lado com menos defensores
      const WK = B.weak; if (WK && this.atk[t] === "rot") { const top = opps.filter((x) => x.y < H / 2).length, bot = opps.length - top;
        if (Math.abs(top - bot) >= 1) { const weakTop = top < bot; opts.forEach((op) => { const m = pass(op); if (m && !m.gk && (m.y < H / 2) === weakTop && ahead(m) > -40) op.w *= WK.k; }); } }
      // 5 · aprender na partida: drible que falhou 2× contra o mesmo marcador = toca mais contra ele
      const L = B.learn; if (L && o && e.dribFail && (e.dribFail[o.p.uid || o.p.id] || 0) >= L.n) opts.forEach((op) => { if (op.v === "carry" || op.v === "chapeu4" || op.v === "vaca4") op.w *= L.drib; else if (pass(op)) op.w *= L.pass; });
    },
    // 11 · bote na hora certa (+ 2-2 empurra para a lateral, 1-3 pressão com gatilho, 3-1 espera mais no próprio campo)
    brainPress(e, c, ang, off, hold, dt) {
      const B = C.BRAIN, J = B && B.jockey, t = e.team; if (!J || hold || c.virt || c.gk || !this.brainOn(t)) return null;
      const H = BL.FIELD.H, sk = this.styleKey[t], og = this.ownGoalX(t), d = this.dir(t);
      if (e.bjOf !== c || e.duelCd > 0) { e.bjOf = e.duelCd > 0 ? null : c; e.bjT = 0; e.bjMax = U.rand(J.t[0], J.t[1]) * (sk === "blitz" ? J.blitzK : sk === "muralha" && Math.abs(c.x - og) < BL.FIELD.W / 2 ? J.muralhaK : 1); }
      e.bjT += dt;
      const cd = Math.hypot(og - c.x, H / 2 - c.y), back = (c.vx || 0) * this.dir(c.team) < -J.backV, wall = Math.min(c.y, H - c.y) < J.wall;
      const trig = this.time - (c.recvT ?? -9) < J.recv || back || wall || cd < J.goal || e.bjT > e.bjMax || (c.energy ?? 100) < J.tired;
      let o2 = trig ? off : Math.max(off, J.gap), sp = 1;
      if (e.lowT === this.time && B.contain) o2 = Math.max(off, B.contain.gap); // bloco baixo: acompanha a uns passos, fechando o caminho, sem dar o bote
      if (sk === "blitz" && trig && (c.x - og) * d > BL.FIELD.W * 0.5) sp = J.blitzSp; // A2: gatilho = pressão forte no campo deles
      let x = c.x + Math.cos(ang) * o2, y = c.y + Math.sin(ang) * o2;
      if (sk === "toque" && J.inside) y += Math.sign(H / 2 - c.y || 1) * J.inside; // Q1: fecha o meio, empurra para a lateral
      return { x, y, sp };
    },
    // defesa sem a bola por formação (chamado em smartPos, defendendo)
    brainDef(e, tx, ty, own) {
      const B = C.BRAIN, F = B && B.form, t = e.team; if (!F || !this.brainOn(t)) return null;
      const H = BL.FIELD.H, W = BL.FIELD.W, sk = this.styleKey[t];
      const GD = B.guard; if (GD) { const g = this.brainGuard(t, own); if (g && g.e === e) { e.mode = "guard"; return { ret: true, x: g.x, y: g.y }; } } // ninguém fecha o caminho do gol: o mais perto livre fecha
      if (sk === "toque" && F.trap && Math.min(own.y, H - own.y) < F.trap.wall) { // Q2: armadilha na ala (2 contra 1)
        const mates = this.field(t).filter((m) => !m.gk && m.stun <= 0 && m.mode !== "press");
        const me = mates.filter((m) => m.mode !== "outlet").sort((a, b) => Math.hypot(a.x - own.x, a.y - own.y) - Math.hypot(b.x - own.x, b.y - own.y))[0];
        if (me === e && Math.hypot(e.x - own.x, e.y - own.y) < F.trap.r) { const a = Math.atan2(H / 2 - own.y, this.ownGoalX(t) - own.x); e.mode = "trap"; return { ret: true, x: own.x + Math.cos(a) * F.trap.gap + (H / 2 - own.y) * 0.08, y: own.y + Math.sin(a) * F.trap.gap + Math.sign(H / 2 - own.y) * F.trap.gap * 0.6 }; } }
      if (sk === "muralha" && F.slide && e.role === "def") ty += (own.y - ty) * F.slide; // M1: a linha de 3 escorrega para o lado da bola
      return { x: tx, y: ty };
    },
    // G8 · ocupar a área: bola na ala perto do gol = primeiro pau, segundo pau e entrada da área (chamado em smartPos, atacando)
    brainAtk(e, tx, ty, own) {
      const B = C.BRAIN, A = B && B.box, t = e.team; if (!A || !this.brainOn(t) || e.role === "def") return null;
      const W = BL.FIELD.W, H = BL.FIELD.H, gx = this.goalX(t), d = this.dir(t);
      if (Math.abs(gx - own.x) > A.x || Math.abs(own.y - H / 2) < A.y) return null;
      const side = Math.sign(own.y - H / 2) || 1, spots = [[gx - d * A.near, H / 2 + side * A.post], [gx - d * A.near, H / 2 - side * A.post], [gx - d * A.edge, H / 2]];
      const runners = this.field(t).filter((m) => m !== own && !m.gk && m.role !== "def" && m.stun <= 0).sort((a, b) => Math.abs(gx - a.x) - Math.abs(gx - b.x));
      const i = runners.indexOf(e); if (i < 0 || i >= spots.length) return null;
      return { x: U.clamp(tx + (spots[i][0] - tx) * A.k, 40, W - 40), y: U.clamp(ty + (spots[i][1] - ty) * A.k, 40, H - 40) };
    },
    brainGuard(t, own) { // um por quadro por time
      const GD = C.BRAIN.guard, G = (this.bGuard ||= [{}, {}])[t]; if (G.T === this.time) return G.r; G.T = this.time; G.r = null;
      const W = BL.FIELD.W, H = BL.FIELD.H, gx = this.ownGoalX(t), dc = Math.abs(gx - own.x); if (dc > W * GD.zone) return null;
      const D = this.field(t).filter((m) => !m.gk && m.stun <= 0), onLine = (m) => Math.abs(gx - m.x) < dc && Math.abs(m.y - (own.y + (H / 2 - own.y) * (Math.abs(own.x - m.x) / Math.max(1, dc)))) < GD.lane;
      if (D.some(onLine)) return null;
      const px = own.x + (gx - own.x) * GD.k, py = own.y + (H / 2 - own.y) * GD.k;
      const busy = ["press", "close", "chase", "runTo", "slide", "double", "go", "diag", "tri", "combo", "last", "fixoDuel", "alaFixo", "recov", "box", "boxCover", "carry", "cort", "parede", "outlet"], c = D.filter((m) => !busy.includes(m.mode)).sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0];
      if (c) G.r = { e: c, x: px, y: py }; return G.r;
    },
    brainDribFail(e, o) { if (!e || !o || !C.BRAIN || !C.BRAIN.learn) return; const k = o.p.uid || o.p.id; e.dribFail = e.dribFail || {}; e.dribFail[k] = (e.dribFail[k] || 0) + 1; },
  };
  Object.assign(BL.Match.prototype, M);
})();
