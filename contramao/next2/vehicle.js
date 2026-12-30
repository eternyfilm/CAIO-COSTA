// Veículo da fase 02: o mesmo corpo rígido com suspensão por raycast da fase 01, agora com perfis de dirigibilidade.
// A física de peso, tração e frenagem é a mesma nos três perfis: o que muda é a aderência lateral, a rapidez
// do volante e o quanto o jogo ajuda a segurar o carro de lado.
export const PROFILES = {
  arcade: { name: 'Arcade', gripF: 2.25, gripR: 2.5, sens: 1.15, resp: .8, smooth: .25, drift: 1, tcs: 1, counter: .9, highSpeed: .75 },
  sport: { name: 'Sport', gripF: 2.05, gripR: 2.3, sens: 1, resp: .6, smooth: .4, drift: .55, tcs: .7, counter: .7, highSpeed: 1 },
  realista: { name: 'Realista', gripF: 1.72, gripR: 1.92, sens: .9, resp: .35, smooth: .55, drift: 0, tcs: .25, counter: .35, highSpeed: 1.2 },
};
export const GEARS = [3.25, 2.1, 1.52, 1.16, .93, .77], FINAL = 3.6, IDLE = 900, REDLINE = 7300;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// curva de torque de um seis cilindros aspirado: sobe até ~6200 rpm e cai perto do corte
export const torqueAt = (rpm) => { const x = clamp(rpm / REDLINE, 0, 1.05); return clamp(.52 + 1.25 * x - 1.05 * x * x + (x > .93 ? -(x - .93) * 4 : 0), 0, 1); };

export function createVehicle(R, world, o) {
  const mass = o.mass || 1450, rw = o.radius || .34, REST = .32, K = 36;
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(o.pos.x, o.pos.y, o.pos.z).setRotation({ x: 0, y: Math.sin(o.yaw / 2), z: 0, w: Math.cos(o.yaw / 2) }).setCanSleep(false).setCcdEnabled(true));
  // massa e inércia declaradas à mão: centro de gravidade baixo, como num esportivo
  body.setAdditionalMassProperties(mass, { x: 0, y: .43, z: .05 }, { x: 2300, y: 2650, z: 620 }, { x: 0, y: 0, z: 0, w: 1 });
  const col = world.createCollider(R.ColliderDesc.cuboid(.86, .27, 2.05).setTranslation(0, .62, 0).setDensity(0).setFriction(.35).setRestitution(.1), body);
  const vc = world.createVehicleController(body), sag = 9.81 / (4 * K);
  o.wheels.forEach((w, i) => {
    vc.addWheel({ x: w.x, y: rw + REST - sag, z: w.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, rw);
    vc.setWheelSuspensionStiffness(i, K); vc.setWheelMaxSuspensionTravel(i, .11); vc.setWheelSuspensionCompression(i, 3.6); vc.setWheelSuspensionRelaxation(i, 5.2); vc.setWheelMaxSuspensionForce(i, mass * 9.81 * 1.6);
    vc.setWheelFrictionSlip(i, w.front ? 1.32 : 1.42); vc.setWheelSideFrictionStiffness(i, 1);
  });
  const peak = o.peak || 520; // N·m
  // ficha do carro: velocidade máxima (m/s), aderência relativa (0,95 = neutro) e facilidade de drift (0,5 = neutro: acima disso a traseira solta mais)
  const vmax = o.vmax ? o.vmax / 3.6 : 0, gripK = o.grip ? clamp(o.grip / .95, .8, 1.08) : 1, driftK = o.drift !== undefined ? clamp(1 - (o.drift - .5) * .14, .9, 1.07) : 1;
  return { R, world, body, col, vc, mass, rw, peak, vmax, gripK, driftK, wheels: o.wheels, sag, rest: REST, tune: { ...PROFILES.sport }, driftT: 0, nos: .5, boost: false, gear: 1, rpm: IDLE, shiftT: 0, steer: 0, speed: 0, slip: 0, stopT: 0, reverse: false, spin: [0, 0, 0, 0], susp: [0, 0, 0, 0], contact: [true, true, true, true] };
}

// inp: { steer (+ = esquerda), gas 0..1, brake 0..1, hb, drift }
export function stepVehicle(c, inp, dt) {
  const { body, vc } = c, P = c.tune, v = body.linvel(), q = body.rotation();
  // eixos do carro no mundo (a frente do modelo é -z)
  const fx = -2 * (q.x * q.z + q.w * q.y), fy = -2 * (q.y * q.z - q.w * q.x), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
  const rx = 1 - 2 * (q.y * q.y + q.z * q.z), ry = 2 * (q.x * q.y + q.w * q.z), rz = 2 * (q.x * q.z - q.w * q.y);
  const u = v.x * fx + v.y * fy + v.z * fz, lat = v.x * rx + v.y * ry + v.z * rz, sp = Math.hypot(v.x, v.z);
  c.speed = sp; c.fwd = u; c.slip = sp > 3 ? Math.atan2(lat, Math.abs(u)) : 0;
  let gas = clamp(inp.gas || 0, 0, 1), brake = clamp(inp.brake || 0, 0, 1);
  // ré: só depois de meio segundo parado segurando o freio
  c.stopT = brake && Math.abs(u) < .6 ? c.stopT + dt : brake && u < -.6 ? c.stopT : 0;
  c.reverse = brake > 0 && !gas && u < .6 && c.stopT > .45; if (c.reverse) { gas = brake; brake = 0; } else if (u < -.5 && gas) { brake = 1; gas = 0; }
  // câmbio automático
  const wr = Math.abs(u) / c.rw, ratio = (c.reverse ? 3.4 : GEARS[c.gear - 1]) * FINAL, wRpm = wr * ratio * 9.549;
  c.shiftT = Math.max(0, c.shiftT - dt);
  if (c.manual && !c.reverse && c.shiftT <= 0 && c.gear > 1 && wRpm < 1100) { c.gear--; c.shiftT = .12; } /* no manual só reduz sozinho para o motor não morrer */
  if (!c.manual && !c.reverse && c.shiftT <= 0) { if (wRpm > REDLINE - 250 && c.gear < 6) { c.gear++; c.shiftT = .16; } else if (c.gear > 1 && wr * GEARS[c.gear - 2] * FINAL * 9.549 < 4300 - gas * 900) { c.gear--; c.shiftT = .12; } }
  if (c.reverse) c.gear = 1;
  const rpm = clamp(Math.max(wRpm, IDLE + gas * 2600 * clamp(1 - wRpm / 3200, 0, 1)), IDLE, REDLINE + 200); c.rpm += (rpm - c.rpm) * Math.min(1, dt * 14);
  let T = 0; if (c.shiftT <= 0) T = gas > 0 && wRpm < REDLINE ? c.peak * torqueAt(rpm) * gas : -c.peak * .07 * rpm / REDLINE * (Math.abs(u) > 1 ? 1 : 0);
  let drive = T * ratio * .9 / c.rw; if (c.reverse) drive = u > -9 ? -drive : 0;
  if (!(gas > 0) || T < 0) drive = -Math.abs(drive) * Math.sign(u); // freio motor sempre contra o movimento (antes empurrava para trás até de ré)
  // controle de tração: corta a força quando a traseira já está de lado (fora do modo drift)
  // Com assistência de drift, quem está de lado e acelerando quer continuar de lado: a tração não corta, o jogo segura o ângulo.
  const aS = Math.abs(c.slip), sliding = inp.hb || inp.drift || (P.drift > 0 && aS > .2 && gas > .4 && !!inp.steer); c.driftT = sliding ? .5 : Math.max(0, c.driftT - dt); const inDrift = c.driftT > 0;
  if (!inDrift && !c.reverse && aS > .1) drive *= clamp(1 - (aS - .1) * 4 * P.tcs, .35, 1);
  // volante sensível à velocidade, partindo da direção em que o carro anda (contraesterço natural)
  c.lift = (c.lift || 0) + ((gas > .15 ? 0 : 1) - (c.lift || 0)) * Math.min(1, dt * 6); /* pé fora do acelerador: o peso vai para a frente e o carro aceita mais volante */
  const dMax = Math.min(.74 / (1 + (sp * .03 + sp * sp * .00025) * P.highSpeed * (1 - .75 * c.lift)), inDrift ? 1 : 210 * (1 + 2.3 * c.lift) / Math.max(sp * sp, 60)), /* não vira além do que o pneu aguenta */ target = clamp((u > 5 ? c.slip * P.counter * (inDrift ? .5 : 1) : 0) + (inp.steer || 0) * Math.min(dMax, .64) * P.sens, -.72, .72);
  const rate = 3 + 7.5 * P.resp; c.steer += clamp(target - c.steer, -rate * dt, rate * dt);
  // assistência: amortece a guinada quando o ângulo passa do limite (evita o rodopio) e ajuda o carro a assentar ao soltar o volante
  if (P.drift > 0 && sp > 5) { const w = body.angvel(), lim = .64, over = clamp((aS - lim * .75) / (lim * .25), 0, 1), settle = !inp.steer && !inp.hb ? .5 : 0;
    body.applyTorqueImpulse({ x: 0, y: -w.y * 2650 * (over * 6 + settle) * P.drift * dt, z: 0 }, true); }
  if (c.vmax && u > c.vmax * (c.boost ? 1.3 : 1) && drive > 0) drive = 0; /* velocidade máxima da ficha do carro; com nitro, 30% acima */
  if ((brake > 0 || inp.hb) && !c.reverse) drive = 0; /* freio de mão puxado também corta o motor: antes dava para segurar o acelerador e deslizar para sempre */ /* com força de motor na roda o freio dela é ignorado: freando, o motor sai de cena e as quatro rodas freiam */
  const bF = brake * c.mass * 9.81 * 1.6, hb = inp.hb ? 1 : 0;
  for (let i = 0; i < 4; i++) {
    const front = c.wheels[i].front;
    vc.setWheelSteering(i, front ? c.steer : 0);
    vc.setWheelEngineForce(i, front ? 0 : -drive / 2); // tração traseira
    vc.setWheelBrake(i, (front ? bF * .43 : bF * .25) * dt + (!front && hb ? 60 : 0));
    // drift: a traseira perde aderência lateral com o freio de mão ou com o modo ligado
    vc.setWheelFrictionSlip(i, c.gripK * (c.wetK || 1) * (front ? P.gripF * (1 + .22 * (c.lift || 0)) : c.driftK * (hb ? P.gripR * .6 : inp.drift ? P.gripR * .7 : inDrift && P.drift > 0 ? P.gripR * (1 - .36 * P.drift) : P.gripR)));
  }  // Giro extra com o pé fora do acelerador: o pneu já está no limite, então mais volante sozinho não vira mais. O carro e a velocidade giram juntos, para a trajetória fechar sem rodar.
  if (c.lift > .05 && inp.steer && !hb && !c.reverse && u > 8 && c.contact[0] + c.contact[1] + c.contact[2] + c.contact[3] >= 3) {
    const a = .27 * c.lift * clamp(inp.steer, -1, 1) * clamp((u - 8) / 14, 0, 1) * dt, co = Math.cos(a), si = Math.sin(a), v = c.body.linvel(), q = c.body.rotation(), k = Math.cos(a / 2), n = Math.sin(a / 2);
    c.body.setLinvel({ x: v.x * co + v.z * si, y: v.y, z: v.z * co - v.x * si }, true);
    c.body.setRotation({ x: k * q.x + n * q.z, y: k * q.y + n * q.w, z: k * q.z - n * q.x, w: k * q.w - n * q.y }, true);
  }

  // arrasto e apoio aerodinâmicos
  // Nitro: tanque de 0 a 1. Cheio dura 4 s (no drift gasta 60% mais rápido); enche devagar andando e bem mais rápido derrapando. Não funciona de ré nem parado.
  if (c.nos <= 0) c.nosTrava = true; else if (c.nos >= .3) c.nosTrava = false; /* esvaziou: só volta a funcionar com 30% do tanque */
  c.boost = !!inp.nitro && c.nos > 0 && !c.nosTrava && !c.reverse && u > 3 && !(brake > 0) && !inp.hb;
  if (c.boost) c.nos = Math.max(0, c.nos - dt / 4 * (inDrift ? 1.6 : 1)); else c.nos = Math.min(1, c.nos + dt * (inDrift && sp > 12 ? .11 : sp > 11 ? .03 : 0));
  body.resetForces(true); const k = .42 * sp; if (c.boost && sp < (c.vmax ? c.vmax * 1.3 : 100)) { const f = c.mass * 6.5 * c.contact.filter(Boolean).length / 4; body.addForce({ x: fx * f, y: 0, z: fz * f }, true); } body.addForce({ x: -v.x * k, y: -sp * sp * .55, z: -v.z * k }, true);
  // Freio que continua freando em curva. O pneu só tem uma aderência para dividir entre virar e frear: com o volante virado, o freio da roda caía para 0,8 g
  // (100 km/h parava em 47 m em vez de 20). Esta parcela age no carro inteiro, contra o movimento, e cresce com o volante; em linha reta é pequena.
  // O freio de mão ganha a sua também: antes ele só soltava a traseira e o carro seguia deslizando sem perder velocidade.
  { const chao = (c.contact[0] + c.contact[1] + c.contact[2] + c.contact[3]) / 4, st = clamp(Math.abs(c.steer) / .12, 0, 1), g = (brake > 0 && !c.reverse ? brake * (.5 + .55 * st + Math.min(.3, sp / 70 * .3)) : 0) /* freio forte em linha reta, como nos jogos de corrida arcade: medido em 3 g com .8 de base (parede); com .5 fica perto de 2,5 g, e mais em alta velocidade */ + (inp.hb ? .5 : 0);
    if (g > 0 && sp > .8) { const f = c.mass * 9.81 * g * chao * Math.min(1, sp / 3) / sp; body.addForce({ x: -v.x * f, y: 0, z: -v.z * f }, true); } }
  // drift assistido: de lado os pneus freiam o carro; um empurrão na direção do movimento mantém a velocidade enquanto houver gás
  if (inDrift && P.drift > 0 && gas > 0 && !inp.hb && sp > 6 && sp < 45 && !c.reverse) { const f = c.mass * 7.5 * P.drift * gas * clamp((aS - .15) / .25, 0, 1) / sp; body.addForce({ x: v.x * f, y: 0, z: v.z * f }, true); }
  vc.updateVehicle(dt, undefined, undefined, (cl) => cl.handle !== c.col.handle && (cl.collisionGroups() >>> 16) !== 2); /* grupo 2 = obstáculo (mureta, prédio, outro carro): a carroceria bate nele, mas a roda não o trata como chão */
  for (let i = 0; i < 4; i++) { c.contact[i] = vc.wheelIsInContact(i); c.susp[i] = (vc.wheelSuspensionLength(i) ?? c.rest) - (c.rest - c.sag); c.spin[i] = vc.wheelRotation(i) || 0; }
}
