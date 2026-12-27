// Física do carro do jogador: corpo rígido no plano (avanço, lateral, guinada) com quatro pneus,
// transferência de peso, motor com curva de torque, câmbio, arrasto, ABS, controle de tração e freio de mão.
// A trajetória sai das forças nos pneus. Roda em passo fixo de 1/120 s, independente do FPS.
const G = 9.81, H = 1 / 120, RHO = 1.2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const GEARS = [3.55, 2.15, 1.5, 1.14, .9, .74], FINAL = 3.45, REV = 3.4, IDLE = 950, REDLINE = 7200;
// Curva de torque normalizada (1 = pico), de motor turbo: enche até 3500 e cai perto do corte.
const CURVE = [[0, .35], [1000, .5], [2000, .72], [3500, 1], [5500, .97], [6500, .86], [7200, .7], [7600, 0]];
export function torqueAt(rpm) { for (let i = 1; i < CURVE.length; i++) if (rpm <= CURVE[i][0]) { const a = CURVE[i - 1], b = CURVE[i]; return a[1] + (b[1] - a[1]) * (rpm - a[0]) / (b[0] - a[0]); } return 0; }
// Pneu: força lateral cresce com o ângulo de deriva, tem pico por volta de 9 graus e depois cai aos poucos.
const tyre = (a) => Math.sin(1.45 * Math.atan(11 * a));

export function makeVehicle(def, stats) {
  const L = def.L * .565, a = L * .51, b = L - a, mass = def.mass || 1500, peak = 520 * stats.acc / 20;
  const power = peak * .97 * 5500 * Math.PI / 30 * .9;
  return {
    mass, iz: mass * 1.75, a, b, L, track: def.W * .92, h: .47, rw: def.rw, drive: def.drive || 'rwd',
    mu: 1.12 * stats.grip / 3.7, peak, brakeF: mass * G * 1.2 * stats.brake / 34, cda: 2 * power / (RHO * stats.vmax ** 3),
    // estado
    u: 0, v: 0, w: 0, ax: 0, ay: 0, stopT: 0, gear: 1, rpm: IDLE, shiftT: 0, steer: 0, acc: 0,
    roll: 0, rollV: 0, pitch: 0, pitchV: 0, heave: 0, heaveV: 0,
    spin: [0, 0, 0, 0], slipAmt: [0, 0, 0, 0], load: [0, 0, 0, 0], skid: 0, wheelspin: 0, abs: false, tcs: false,
  };
}

// in: { steer (-1..1, + = esquerda), gas, brake, hb, manual, gear, tcs, driftMode, mu (pista), drag (grama) }
export function stepVehicle(c, p, inp, dt) {
  c.acc = Math.min(c.acc + dt, .1); let n = 0;
  while (c.acc >= H && n++ < 12) { c.acc -= H; sub(c, p, inp); }
}

function sub(c, p, inp) {
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), fx = -sy, fz = -cy, rx = cy, rz = -sy;
  // velocidade no referencial do carro: u para a frente, v para a direita; w = guinada para a direita
  let u = p.vx * fx + p.vz * fz, v = p.vx * rx + p.vz * rz, w = c.w;
  const speed = Math.hypot(u, v);

  // direção sensível à velocidade, com tempo de resposta do volante
  const dMax = .56 / (1 + Math.abs(u) * .05 + u * u * .0006), aF = u > 4 ? Math.atan2(v + w * c.a, u) * Math.min(1, (u - 4) / 6) : 0, target = clamp(aF * .75 - inp.steer * Math.min(dMax, .5), -.62, .62);
  c.steer += clamp(target - c.steer, -4.5 * H, 4.5 * H); const d = c.steer, sd = Math.sin(d), cd = Math.cos(d);

  // câmbio
  let reverse = false, gas = typeof inp.gas === 'number' ? inp.gas : inp.gas ? 1 : 0, brake = inp.brake ? 1 : 0;
  if (inp.manual) { if (inp.gear < 0 && u < 2) reverse = true; else if (inp.gear > 0) c.gear = inp.gear; }
  else {
    // automático: freio com o carro parado engata a ré
    c.stopT = brake && Math.abs(u) < .6 ? (c.stopT || 0) + H : u < -.6 && brake ? c.stopT : 0;
    if (brake && u < .6 && !gas && !inp.hold && c.stopT > .45) { reverse = true; gas = 1; brake = 0; } else if (u < -.5 && gas) { brake = 1; gas = 0; }
  }
  const ratio = reverse ? REV : GEARS[c.gear - 1], total = ratio * FINAL, wheelRpm = Math.abs(u) / c.rw * total * 30 / Math.PI;
  if (!inp.manual && !reverse && c.shiftT <= 0) {
    if (wheelRpm > 6700 && c.gear < 6) { c.gear++; c.shiftT = .16; }
    else if (c.gear > 1 && Math.abs(u) / c.rw * GEARS[c.gear - 2] * FINAL * 30 / Math.PI < (gas ? 4300 : 2600)) { c.gear--; c.shiftT = .12; }
  }
  if (c.shiftT > 0) c.shiftT -= H;
  // embreagem patinando na saída: o motor não cai abaixo da rotação de arrancada
  const rpm = clamp(Math.max(wheelRpm, IDLE + gas * 2300 * clamp(1 - wheelRpm / 3200, 0, 1)), IDLE, 7600);
  c.rpm += (rpm - c.rpm) * Math.min(1, 14 * H);
  let engT = 0;
  if (c.shiftT <= 0) { if (gas && wheelRpm < REDLINE) engT = c.peak * torqueAt(rpm) * gas; else engT = -c.peak * .06 * rpm / REDLINE * (Math.abs(u) > 1 ? 1 : 0); }
  if (reverse && u < -9) engT = 0;
  let drive = engT * total * .9 / c.rw * (reverse ? -1 : 1); if (!gas && u < 0 && !reverse) drive = -drive; if (!gas && reverse) drive = Math.abs(drive) * (u < 0 ? 1 : 0);

  // carga em cada roda: peso estático, transferência longitudinal e lateral, um pouco de pressão aerodinâmica
  const W = c.mass * G + .5 * RHO * c.cda * .35 * u * u, dLong = c.mass * c.ax * c.h / c.L, dLat = c.mass * c.ay * c.h / c.track;
  const zf = (W * c.b / c.L - dLong) / 2, zr = (W * c.a / c.L + dLong) / 2;
  // ordem: 0 dianteira esquerda, 1 dianteira direita, 2 traseira esquerda, 3 traseira direita
  const Fz = [zf + dLat * .56, zf - dLat * .56, zr + dLat * .44, zr - dLat * .44];
  const X = [c.a, c.a, -c.b, -c.b], Y = [-c.track / 2, c.track / 2, -c.track / 2, c.track / 2];
  const fDrive = c.drive === 'fwd' ? 1 : c.drive === 'awd' ? .4 : 0, z0 = c.mass * G / 4;
  let FX = 0, FY = 0, MZ = 0, skid = 0, spinAmt = 0; c.abs = c.tcs = false;
  for (let i = 0; i < 4; i++) {
    const front = i < 2, fzw = Math.max(0, Fz[i]); c.load[i] = fzw / z0;
    const vxw = u - w * Y[i], vyw = v + w * X[i], s = front ? sd : 0, k = front ? cd : 1;
    const vl = vxw * k + vyw * s, vt = -vxw * s + vyw * k, vmag = Math.hypot(vl, vt);
    // aderência cai um pouco com a carga (é isso que dá o equilíbrio do carro em curva)
    const mu = c.mu * inp.mu * (1 - .07 * (fzw / z0 - 1)) * (front ? 1 : inp.driftMode ? .86 : 1.07), Fmax = mu * fzw;
    let fl = 0, ft = 0, slip = 0, omega = vl / c.rw;
    const locked = (!front && inp.hb) || false;
    if (locked) {
      // roda travada: o atrito aponta contra o movimento, sem distinção entre frente e lado
      const kin = Fmax * .82, sc = Math.min(1, vmag / .6); if (vmag > 1e-4) { fl = -vl / vmag * kin * sc; ft = -vt / vmag * kin * sc; }
      slip = Math.min(1, vmag / 6); omega = 0;
    } else {
      let req = drive * (front ? fDrive : 1 - fDrive) / 2;
      const bf = brake ? c.brakeF * (front ? .62 : .38) / 2 : 0;
      if (bf && Math.abs(vl) > .15) { let bq = bf; if (bq > Fmax * .96) { bq = Fmax * .96; c.abs = true; } req -= Math.sign(vl) * bq; }
      else if (bf) req = -vl * c.mass * 4;
      let use = Math.abs(req) / Math.max(Fmax, 1);
      if (inp.tcs && !inp.driftMode && use > .8 && !bf) { req *= .8 / use; use = .8; c.tcs = true; }
      fl = clamp(req, -Fmax, Fmax);
      const over = Math.max(0, use - 1), u2 = Math.min(1, use), latCap = Math.sqrt(1 - (.87 * u2) ** 2) / (1 + over * .25);
      const alpha = Math.atan2(vt, Math.max(Math.abs(vl), 2.2));
      ft = -Fmax * latCap * tyre(alpha) * Math.min(1, vmag / 1.2);
      slip = clamp(Math.max(Math.abs(alpha) - .16, 0) * 3.2 * Math.min(1, vmag / 6) + over * .9, 0, 1);
      if (over > 0 && !bf) { omega += Math.sign(req) * Math.min(over, 2.5) * 22; spinAmt = Math.max(spinAmt, Math.min(1, over)); }
    }
    c.spin[i] += omega * H; c.slipAmt[i] = slip; skid = Math.max(skid, slip);
    const bx = fl * k - ft * s, by = fl * s + ft * k; FX += bx; FY += by; MZ += X[i] * by - Y[i] * bx;
  }
  // controle de estabilidade: quando a traseira passa do ponto, um momento corretivo ajuda a alinhar.
  // No modo drift ele só entra em ângulos grandes, para o carro não rodar sozinho.
  if (speed > 2 && u > 0) { const ramp = Math.min(1, (speed - 2) / 4), beta = Math.atan2(v, u), idle = inp.driftMode && !inp.gas && Math.abs(inp.steer) < .15, lim = idle ? .08 : inp.driftMode ? .62 : inp.hb ? .5 : .1, ex = Math.abs(beta) - lim; if (ex > 0) MZ += ramp * (Math.sign(beta) * ex * c.iz * (inp.driftMode ? 9 : 7) - w * c.iz * (inp.driftMode ? 1.2 : 1.6)); }
  // arrasto do ar e resistência de rolagem (maior na grama)
  FX -= .5 * RHO * c.cda * u * Math.abs(u) + (Math.abs(u) > .2 ? Math.sign(u) : u * 5) * c.mass * G * (.014 + inp.drag);
  FY -= v * c.mass * inp.drag * 6;
  const ax = FX / c.mass, ay = FY / c.mass;
  u += (ax + w * v) * H; v += (ay - w * u) * H; w += MZ / c.iz * H;
  if (!gas && !brake && speed < .35 && !reverse) { u *= .9; v *= .8; w *= .8; }
  c.ax += (ax - c.ax) * .12; c.ay += (ay - c.ay) * .12; c.skid = skid; c.wheelspin = spinAmt;

  // carroceria sobre molas e amortecedores: rola na curva, mergulha na freada, senta na arrancada
  const sp = (x, vel, tgt, k, cdamp) => { const acc = (tgt - x) * k - vel * cdamp; return acc; };
  c.rollV += sp(c.roll, c.rollV, c.ay * .0068, 95, 9.5) * H; c.roll += c.rollV * H;
  c.pitchV += sp(c.pitch, c.pitchV, c.ax * .0042, 80, 8.5) * H; c.pitch += c.pitchV * H;
  c.heaveV += sp(c.heave, c.heaveV, -Math.min(.03, u * u * .000006), 120, 11) * H; c.heave += c.heaveV * H;

  c.u = u; c.v = v; c.w = w;
  p.yaw -= w * H; const sy2 = Math.sin(p.yaw), cy2 = Math.cos(p.yaw);
  p.vx = -sy2 * u + cy2 * v; p.vz = -cy2 * u - sy2 * v; p.x += p.vx * H; p.z += p.vz * H;
}

// Batida: tira a velocidade contra a superfície, guarda um pouco de quique e gira o carro conforme o ponto de impacto.
export function impact(c, p, nx, nz, rest = .22) {
  const vn = p.vx * nx + p.vz * nz; if (vn >= 0) return 0;
  p.vx -= vn * nx * (1 + rest); p.vz -= vn * nz * (1 + rest);
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  // ponto de contato: o canto do carro mais enterrado na superfície
  const cx = (fx * nx + fz * nz) < 0 ? c.a + .9 : -(c.b + .9), cyy = (rx * nx + rz * nz) < 0 ? c.track / 2 : -c.track / 2;
  const jx = -vn * (fx * nx + fz * nz), jy = -vn * (rx * nx + rz * nz);
  c.w += clamp((cx * jy - cyy * jx) * c.mass / c.iz * .35, -2.5, 2.5);
  // atrito de raspar na parede
  const tx = -nz, tz = nx, vt = p.vx * tx + p.vz * tz, loss = Math.min(Math.abs(vt), -vn * .35); p.vx -= Math.sign(vt) * loss * tx; p.vz -= Math.sign(vt) * loss * tz;
  return -vn;
}
