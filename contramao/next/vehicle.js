// Veículo do protótipo: corpo rígido 3D e suspensão por raycast (Rapier), com o motor,
// o câmbio e as ajudas herdados do physics.js da versão principal.
export const GEARS = [3.25, 2.1, 1.52, 1.16, .93, .77], FINAL = 3.6, IDLE = 900, REDLINE = 7300;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// curva de torque de um seis cilindros aspirado: sobe até ~6200 rpm e cai perto do corte
export const torqueAt = (rpm) => { const x = clamp(rpm / REDLINE, 0, 1.05); return clamp(.52 + 1.25 * x - 1.05 * x * x + (x > .93 ? -(x - .93) * 4 : 0), 0, 1); };

export function createVehicle(R, world, o) {
  const mass = o.mass || 1450, rw = o.radius || .34, REST = .32, K = 24;
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(o.pos.x, o.pos.y, o.pos.z).setRotation({ x: 0, y: Math.sin(o.yaw / 2), z: 0, w: Math.cos(o.yaw / 2) }).setCanSleep(false).setCcdEnabled(true));
  // massa e inércia declaradas à mão: centro de gravidade baixo, como num esportivo
  body.setAdditionalMassProperties(mass, { x: 0, y: .43, z: .05 }, { x: 2300, y: 2650, z: 620 }, { x: 0, y: 0, z: 0, w: 1 });
  const col = world.createCollider(R.ColliderDesc.cuboid(.86, .27, 2.05).setTranslation(0, .62, 0).setDensity(0).setFriction(.35).setRestitution(.1), body);
  const vc = world.createVehicleController(body), sag = 9.81 / (4 * K);
  o.wheels.forEach((w, i) => {
    vc.addWheel({ x: w.x, y: rw + REST - sag, z: w.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, rw);
    vc.setWheelSuspensionStiffness(i, K); vc.setWheelMaxSuspensionTravel(i, .16); vc.setWheelSuspensionCompression(i, 2.6); vc.setWheelSuspensionRelaxation(i, 4.2); vc.setWheelMaxSuspensionForce(i, mass * 9.81 * 1.6);
    vc.setWheelFrictionSlip(i, w.front ? 1.32 : 1.42); vc.setWheelSideFrictionStiffness(i, 1);
  });
  const peak = o.peak || 520; // N·m
  return { R, world, body, col, vc, mass, rw, peak, wheels: o.wheels, sag, rest: REST, gear: 1, rpm: IDLE, shiftT: 0, steer: 0, speed: 0, slip: 0, stopT: 0, reverse: false, spin: [0, 0, 0, 0], susp: [0, 0, 0, 0], contact: [true, true, true, true] };
}

// inp: { steer (+ = esquerda), gas 0..1, brake 0..1, hb, drift }
export function stepVehicle(c, inp, dt) {
  const { body, vc } = c, v = body.linvel(), q = body.rotation();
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
  if (!c.reverse && c.shiftT <= 0) { if (wRpm > REDLINE - 250 && c.gear < 6) { c.gear++; c.shiftT = .16; } else if (c.gear > 1 && wr * GEARS[c.gear - 2] * FINAL * 9.549 < 4300 - gas * 900) { c.gear--; c.shiftT = .12; } }
  if (c.reverse) c.gear = 1;
  const rpm = clamp(Math.max(wRpm, IDLE + gas * 2600 * clamp(1 - wRpm / 3200, 0, 1)), IDLE, REDLINE + 200); c.rpm += (rpm - c.rpm) * Math.min(1, dt * 14);
  let T = 0; if (c.shiftT <= 0) T = gas > 0 && wRpm < REDLINE ? c.peak * torqueAt(rpm) * gas : -c.peak * .07 * rpm / REDLINE * (Math.abs(u) > 1 ? 1 : 0);
  let drive = T * ratio * .9 / c.rw; if (c.reverse) drive = u > -9 ? -drive : 0;
  // controle de tração: corta a força quando a traseira já está de lado (fora do modo drift)
  if (!inp.drift && !c.reverse && Math.abs(c.slip) > .1) drive *= clamp(1 - (Math.abs(c.slip) - .1) * 4, .35, 1);
  // volante sensível à velocidade, partindo da direção em que o carro anda (contraesterço natural)
  const dMax = .58 / (1 + sp * .045 + sp * sp * .0005), target = clamp((u > 5 ? c.slip * .7 : 0) + (inp.steer || 0) * Math.min(dMax, .5), -.6, .6);
  c.steer += clamp(target - c.steer, -4.5 * dt, 4.5 * dt);
  const bF = brake * c.mass * 9.81 * 1.05, hb = inp.hb ? 1 : 0;
  for (let i = 0; i < 4; i++) {
    const front = c.wheels[i].front;
    vc.setWheelSteering(i, front ? c.steer : 0);
    vc.setWheelEngineForce(i, front ? 0 : -drive / 2); // tração traseira
    vc.setWheelBrake(i, (front ? bF * .43 : bF * .25) * dt + (!front && hb ? 60 : 0));
    // drift: a traseira perde aderência lateral com o freio de mão ou com o modo ligado
    vc.setWheelFrictionSlip(i, front ? 1.32 : hb ? .6 : inp.drift ? 1.0 : 1.42);
  }
  // arrasto e apoio aerodinâmicos
  body.resetForces(true); const k = .42 * sp; body.addForce({ x: -v.x * k, y: -sp * sp * .55, z: -v.z * k }, true);
  vc.updateVehicle(dt, undefined, undefined, (cl) => cl.handle !== c.col.handle);
  for (let i = 0; i < 4; i++) { c.contact[i] = vc.wheelIsInContact(i); c.susp[i] = (vc.wheelSuspensionLength(i) ?? c.rest) - (c.rest - c.sag); c.spin[i] = vc.wheelRotation(i) || 0; }
}
